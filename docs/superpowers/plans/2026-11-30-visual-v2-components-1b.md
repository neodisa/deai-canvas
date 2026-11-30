# Visual v2 — компоненти, партія 1b: розміщення, меню, тултіп, тост, діалог, палітра ⌘K, еталон вітрини — план виконання

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** оверлеї дизайн-системи `ds-*` — спільне розміщення, меню (APG menu button), тултіп із «теплою» групою, тост у живій області, нативний модальний діалог, палітра ⌘K (combobox + listbox) — у вітрині, з живими перевірками клавіатури, фокуса й часу та з еталоном вітрини, що ловить будь-яку зміну вигляду.

**Архітектура:** та сама, що в 1a (варіант А спеки компонентів): чистий будівник `xxxHTML` + контролер; логіка, яку можна тестувати без браузера, — окремими чистими функціями (`place`, `triggerKey`, `menuKey`, `tipDelay`, `toastClock`, `palMove`). Оверлеї — у верхньому шарі платформи: `popover` (меню, тултіп) і `<dialog>` + `showModal()` (діалог, палітра); поява — `@starting-style` + `transition-behavior: allow-discrete`, зсув множиться на `--ds-move`.

**Стек:** ES-модулі без збирача, CSS на `--ds-*`, `node --test`, Playwright (chromium) з підробленим годинником `page.clock`.

**Спека:** `docs/superpowers/specs/2026-11-30-visual-v2-components-design.md` (далі — «спека»), розділи 3.1 (меню, тултіп, тост, діалог, палітра), 4, 5, 7.

**Передумова:** партія 1a виконана повністю (план `docs/superpowers/plans/2026-11-30-visual-v2-components-1a.md`, сім комітів): є `app/ds.css` з розділами 1a, `app/ds-{tag,button,field,segment,gallery}.js`, `app/ds.html`, охоронці й живий тест вітрини.

---

## Спільні правила

Ті самі, що в 1a («Спільні правила» плану 1a) — коротко:

- **Гілка** — гілка кроку 0 з виконаною 1a. План 1b лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише новий файл плану, конфліктів немає):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
  Злиття в `main` — лише після злиття всього Флоу (рішення власника 29.11).
- **Нові файли** й правки лише файлів шару `ds-*` з карти нижче. Жодної правки `app/styles.css`, `app/app.js`, `app/index.html`, `app/tooltip.js`, `app/ask.js`, `app/shell-palette.js`, i18n, `serve.py`.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після кожного коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** будівники без власного тексту; вітрина англійською; коментарі українською. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Межа з Флоу і з наявним кодом

- Нові модулі не замінюють наявних: `app/tooltip.js` (`placeTip`, `mountTooltip`), `popPlace` в `app/ask.js`, розмітка `app/shell-palette.js` живуть далі, доки «перехід» (спека, 8) після Флоу не переведе їх на `ds-*`. Чисті `isTruncated` / `tipText` тут — нові версії поруч, не перенесення: старий файл не чіпаємо.
- `tipText` бере текст з `data-tip` або з власного тексту елемента з атрибутом `data-tip-overflow` (коли його обрізано) — замість сьогоднішнього жорсткого `.row-name`: перехід дерева сторінок поставить атрибут на назву рядка.
- Смуги портів: вітрина — `55100` (з 1a), еталон — `55200`. Флоу займає `56100`, `56500` (перевірено 30.11).

## Карта файлів

| Файл | Що | Завдання |
|---|---|---|
| `app/ds-place.js`, `tests/ds-place.test.mjs` | `place` (чиста) + `placeEl` (міряє й ставить) | 1 |
| `app/ds-menu.js`, `tests/ds-menu.test.mjs` | `menuHTML`, `triggerKey`, `menuKey`, `attachMenu` | 2 |
| `app/ds-tooltip.js`, `tests/ds-tooltip.test.mjs` | `tipHTML`, `tipText`, `isTruncated`, `tipDelay`, `mountTooltips` | 3 |
| `app/ds-toast.js`, `tests/ds-toast.test.mjs` | `toastHTML`, `toastHostHTML`, `toastClock`, `showToast` | 4 |
| `app/ds-dialog.js`, `tests/ds-dialog.test.mjs` | `dialogHTML`, `openDialog` | 5 |
| `app/ds-palette.js`, `tests/ds-palette.test.mjs` | `paletteHTML`, `paletteListHTML`, `palMove`, `attachPalette` | 6 |
| `app/ds.css` | дописати розділи «Меню», «Тултіп», «Тост», «Діалог», «Палітра» | 2–6 |
| `app/ds-gallery.js`, `app/ds.html`, `tests/ds-gallery.test.mjs` | замінити цілком: випадки оверлеїв, живий розділ | 7 |
| `tests/ds-css.test.mjs` | дописати зразок `@starting-style` / `@media` | 7 |
| `tests/live/_ds-static.mjs`, `tests/live/ds-gallery.test.mjs` | спільний статичний сервер; замінити тест цілком (+6 живих перевірок) | 8 |
| `tests/live/ds-ref.test.mjs`, `tests/_ds-ref/` | еталон: стилі (JSON) і знімки розділів у просторах 1 і 4 | 9 |

Спека (7) кладе чисті функції поведінки в один `tests/ds-behaviour.test.mjs`; тут вони — у файлах своїх компонентів, як і тести будівників у 1a: кожне завдання має свій червоний тест.

**Свідомі відхилення від API спеки (3.1):** `attachMenu(trigger, menu, opts)` і `openDialog(el)` — без `env`: їхній рух веде CSS (`@starting-style`), часу в JS немає. Причина вимкненого пункту меню — властивість `why` пункту (як у сегменті), а не окремий тип `'why'`: так зчитувач читає її разом із пунктом. Додано `toastHostHTML` (жива область мусить існувати до появи тоста, інакше зчитувач його не оголосить) і `tipHTML` (одна розмітка плашки для контролера й вітрини). Діалог без заголовка бере `label` (так зроблено діалог палітри); кожна дія діалогу мусить мати `value`.

---

## Завдання 1: розміщення поповерів

**Файли:**
- Створити: `tests/ds-place.test.mjs`, `app/ds-place.js`

- [ ] **Крок 0: передумова.** `node --test tests/ds-*.test.mjs` → `# pass 38`, `# fail 0` (20 тестів шару з 1a + 18 тестів кроку 0).

- [ ] **Крок 1: тест.** Створіть `tests/ds-place.test.mjs`:

<!-- file: tests/ds-place.test.mjs -->
```js
/* Розміщення поповерів (спека компонентів, 4): під якорем за початком або центром, зсув від країв, переворот угору. */
import assert from "node:assert/strict";
import test from "node:test";
import { place, PLACE_GAP, PLACE_PAD } from "../app/ds-place.js";

const VW = 1000, VH = 800;
const at = (left, top, w = 100, h = 32) => ({ left, top, right: left + w, bottom: top + h });

test("під якорем, вирівняно за початком; центр — за бажанням", () => {
  assert.deepEqual(place({ anchor: at(100, 100), w: 240, h: 200, vw: VW, vh: VH }), { left: 100, top: 132 + PLACE_GAP, side: "below" });
  assert.equal(place({ anchor: at(100, 100), w: 60, h: 28, vw: VW, vh: VH, align: "center" }).left, 120);
});

test("біля правого й лівого краю — зсув усередину, не ближче PLACE_PAD", () => {
  assert.equal(place({ anchor: at(900, 100), w: 240, h: 200, vw: VW, vh: VH }).left, VW - 240 - PLACE_PAD);
  assert.equal(place({ anchor: at(-50, 100), w: 240, h: 200, vw: VW, vh: VH }).left, PLACE_PAD);
  assert.equal(place({ anchor: at(10, 100, 20), w: 200, h: 28, vw: VW, vh: VH, align: "center" }).left, PLACE_PAD);
});

test("знизу не влазить, згори влазить — над якорем; ніде — притиснуто", () => {
  assert.deepEqual(place({ anchor: at(100, 700), w: 240, h: 200, vw: VW, vh: VH }), { left: 100, top: 700 - PLACE_GAP - 200, side: "above" });
  assert.equal(place({ anchor: at(100, 50), w: 240, h: 200, vw: VW, vh: VH, side: "above" }).side, "below");
  const huge = place({ anchor: at(100, 300), w: 240, h: 790, vw: VW, vh: VH });
  assert.equal(huge.top, PLACE_PAD);
});

test("невідомі сторона й вирівнювання — помилка", () => {
  assert.throws(() => place({ anchor: at(0, 0), w: 1, h: 1, vw: VW, vh: VH, side: "left" }), RangeError);
  assert.throws(() => place({ anchor: at(0, 0), w: 1, h: 1, vw: VW, vh: VH, align: "end" }), RangeError);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-place.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-place.js`.

- [ ] **Крок 3: розміщення.** Створіть `app/ds-place.js`:

<!-- file: app/ds-place.js -->
```js
/**
 * Розміщення поповерів дизайн-системи Visual v2 (спека компонентів, 4): меню, тултіп, будь-який поповер — одна функція
 * замість двох сьогоднішніх (`placeTip` у `tooltip.js`, `popPlace` в `ask.js`). Під якорем, вирівняно за його початком
 * (або центром); біля краю вікна — зсув усередину; не влазить знизу, а згори влазить — над якорем; ніде — притиснуто.
 * `place` — чиста функція (тест у node); `placeEl` — єдиний DOM-шар: міряє й ставить `left` / `top`.
 */
export const PLACE_GAP = 6;
export const PLACE_PAD = 8;

/** `anchor` — прямокутник якоря (`{ left, right, top, bottom }`), `w`×`h` — розмір поповера, `vw`×`vh` — вікно. */
export function place({ anchor, w, h, vw, vh, side = "below", align = "start", gap = PLACE_GAP, pad = PLACE_PAD }) {
  if (side !== "below" && side !== "above") throw new RangeError(`place side: ${side}`);
  if (align !== "start" && align !== "center") throw new RangeError(`place align: ${align}`);
  const x = align === "center" ? (anchor.left + anchor.right) / 2 - w / 2 : anchor.left;
  const left = Math.max(pad, Math.min(x, vw - w - pad));
  const below = anchor.bottom + gap;
  const above = anchor.top - gap - h;
  const fitsBelow = below + h <= vh - pad;
  const fitsAbove = above >= pad;
  let s = side;
  if (s === "below" && !fitsBelow && fitsAbove) s = "above";
  else if (s === "above" && !fitsAbove && fitsBelow) s = "below";
  const top = Math.max(pad, Math.min(s === "below" ? below : above, vh - h - pad));
  return { left: Math.round(left), top: Math.round(top), side: s };
}

/** Поставити видимий `el` (з `position: fixed`) біля `anchorEl`. Повертає результат `place`. */
export function placeEl(el, anchorEl, opts = {}) {
  const win = el.ownerDocument.defaultView;
  const r = place({ anchor: anchorEl.getBoundingClientRect(), w: el.offsetWidth, h: el.offsetHeight, vw: win.innerWidth, vh: win.innerHeight, ...opts });
  el.style.left = `${r.left}px`;
  el.style.top = `${r.top}px`;
  return r;
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-place.test.mjs` → `# pass 4`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/ds-place.test.mjs app/ds-place.js && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): розміщення поповерів — одна чиста place замість placeTip і popPlace" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-place.test.mjs app/ds-place.js
  ```

- [ ] **Крок 6: свідок** (без перевороту над якорем):
  ```bash
  perl -pi -e 's/!fitsBelow && fitsAbove/false/' app/ds-place.js && node --test tests/ds-place.test.mjs; git checkout -- app/ds-place.js && node --test tests/ds-place.test.mjs
  ```
  Перший прогін → FAIL «знизу не влазить, згори влазить…»; другий → `# fail 0`.

---

## Завдання 2: меню

**Файли:**
- Створити: `tests/ds-menu.test.mjs`, `app/ds-menu.js`
- Дописати: `app/ds.css` (розділ «Меню»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-menu.test.mjs`:

<!-- file: tests/ds-menu.test.mjs -->
```js
/* Меню (спека компонентів, 3.1 і 4): ролі APG, позначка, причина вимкненого, екранування; клавіші — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { menuHTML, triggerKey, menuKey } from "../app/ds-menu.js";
import { textOf } from "./_ds-html.mjs";

const ITEMS = [
  { type: "header", label: "Page" },
  { label: "Rename", icon: "pencil", kbd: "F2", attrs: 'data-value="rename"' },
  { type: "check", label: "Show grid", checked: true },
  { type: "check", label: "Snap", checked: false },
  { type: "sep" },
  { label: "Publish", disabled: true, why: "Nothing changed" },
  { label: "<Delete>", icon: "trash", danger: true },
];

test("меню: popover, role=menu з підписом, attrs на корінь; id і label обовʼязкові", () => {
  const html = menuHTML({ id: "m1", label: "Page actions", items: ITEMS, attrs: 'data-x="1"' });
  assert.match(html, /^<div class="ds-menu" id="m1" popover="auto" role="menu" aria-label="Page actions" data-x="1">/);
  assert.throws(() => menuHTML({ label: "A" }));
  assert.throws(() => menuHTML({ id: "m" }));
  assert.throws(() => menuHTML({ id: "m", label: "A", items: [{ type: "link", label: "x" }] }), RangeError);
});

test("меню: пункти — кнопки з roving tabindex, позначка — menuitemcheckbox, вимкнений — aria-disabled з причиною", () => {
  const html = menuHTML({ id: "m1", label: "Page actions", items: ITEMS });
  assert.equal((html.match(/role="menuitem"/g) || []).length, 3);
  assert.equal((html.match(/role="menuitemcheckbox"/g) || []).length, 2);
  assert.equal((html.match(/<button type="button" role="menuitem[^"]*" class="ds-menu__item[^"]*" tabindex="-1"/g) || []).length, 5);
  assert.match(html, /role="menuitemcheckbox" class="ds-menu__item" tabindex="-1" aria-checked="true"/);
  assert.match(html, /aria-checked="false"/);
  assert.match(html, /tabindex="-1" aria-disabled="true">/);
  assert.match(html, /class="ds-menu__item ds-menu__item--danger"/);
  assert.match(html, /data-value="rename">/);
  assert.match(html, /<div class="ds-menu__sep" role="separator"><\/div>/);
  assert.match(html, /<div class="ds-menu__head" role="presentation">Page<\/div>/);
  assert.equal(textOf(html), "PageRenameF2Show gridSnapPublishNothing changed&lt;Delete&gt;");
});

test("triggerKey: Enter / Space / ↓ — перший пункт, ↑ — останній, без пунктів чи інша клавіша — null", () => {
  assert.equal(triggerKey("Enter", 4), 0);
  assert.equal(triggerKey(" ", 4), 0);
  assert.equal(triggerKey("ArrowDown", 4), 0);
  assert.equal(triggerKey("ArrowUp", 4), 3);
  assert.equal(triggerKey("a", 4), null);
  assert.equal(triggerKey("ArrowDown", 0), null);
});

test("menuKey: ↑ ↓ по колу, Home / End, літера, Enter виконує лише живий пункт, Esc і Tab закривають", () => {
  const s = { labels: ["Rename", "Show grid", "Snap", "Publish"], disabled: [false, false, false, true], index: 0 };
  assert.deepEqual(menuKey(s, "ArrowDown"), { focus: 1 });
  assert.deepEqual(menuKey({ ...s, index: 3 }, "ArrowDown"), { focus: 0 });
  assert.deepEqual(menuKey(s, "ArrowUp"), { focus: 3 });
  assert.deepEqual(menuKey({ ...s, index: 2 }, "Home"), { focus: 0 });
  assert.deepEqual(menuKey(s, "End"), { focus: 3 });
  assert.deepEqual(menuKey(s, "s"), { focus: 1 });
  assert.deepEqual(menuKey({ ...s, index: 1 }, "S"), { focus: 2 }, "наступний на ту саму літеру");
  assert.deepEqual(menuKey(s, "z"), null);
  assert.deepEqual(menuKey(s, "Enter"), { run: 0 });
  assert.deepEqual(menuKey({ ...s, index: 3 }, " "), null, "вимкнений не виконується");
  assert.deepEqual(menuKey(s, "Escape"), { close: "esc" });
  assert.deepEqual(menuKey(s, "Tab"), { close: "tab" });
  assert.deepEqual(menuKey(s, "Shift"), null);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-menu.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-menu.js`.

- [ ] **Крок 3: меню.** Створіть `app/ds-menu.js`:

<!-- file: app/ds-menu.js -->
```js
/**
 * Меню дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): `popover="auto"` (верхній шар, легке закриття), патерн
 * WAI-ARIA APG «menu button». Будівник `menuHTML` — чистий; клавіші — чисті `triggerKey` і `menuKey`; `attachMenu`
 * зв'язує кнопку з меню. Вимкнений пункт отримує фокус (щоб прочитати причину `why`), але не виконується. Причина —
 * властивість пункту, а не окремий рядок: так зчитувач читає її разом із пунктом.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { placeEl } from "./ds-place.js";

export const MENU_TYPES = Object.freeze(["item", "check", "header", "sep"]);
const ITEMS = '[role="menuitem"],[role="menuitemcheckbox"]';

function itemHTML(it) {
  const type = it.type ?? "item";
  if (!MENU_TYPES.includes(type)) throw new RangeError(`menu item type: ${type}`);
  if (type === "sep") return '<div class="ds-menu__sep" role="separator"></div>';
  if (type === "header") return `<div class="ds-menu__head" role="presentation">${esc(it.label)}</div>`;
  const check = type === "check";
  return `<button type="button" role="${check ? "menuitemcheckbox" : "menuitem"}" class="ds-menu__item${it.danger ? " ds-menu__item--danger" : ""}" tabindex="-1"`
    + (check ? ` aria-checked="${it.checked ? "true" : "false"}"` : "")
    + (it.disabled ? ' aria-disabled="true"' : "")
    + (it.attrs ? ` ${it.attrs}` : "") + ">"
    + (check ? `<span class="ds-menu__check">${ico("check", 16)}</span>` : it.icon ? ico(it.icon, 16) : "")
    + `<span class="ds-menu__label">${esc(it.label)}${it.why ? `<span class="ds-menu__why">${esc(it.why)}</span>` : ""}</span>`
    + (it.kbd ? `<kbd class="ds-menu__kbd">${esc(it.kbd)}</kbd>` : "")
    + "</button>";
}

/** Меню. `id` потрібен для `aria-controls` кнопки; `label` стає `aria-label`. */
export function menuHTML({ id = "", label = "", items = [], attrs = "" } = {}) {
  if (!id) throw new Error("menu needs an id (aria-controls)");
  if (!label) throw new Error("menu needs a label (aria-label)");
  return `<div class="ds-menu" id="${esc(id)}" popover="auto" role="menu" aria-label="${esc(label)}"${attrs ? ` ${attrs}` : ""}>`
    + items.map(itemHTML).join("") + "</div>";
}

/** Клавіша на кнопці меню: Enter / Space / ↓ — відкрити на першому пункті, ↑ — на останньому; інше — `null`. */
export function triggerKey(key, count) {
  if (!count) return null;
  if (key === "Enter" || key === " " || key === "ArrowDown") return 0;
  if (key === "ArrowUp") return count - 1;
  return null;
}

/**
 * Клавіша у відкритому меню. `labels` — підписи пунктів, по яких ходить фокус (вимкнені — теж), `disabled` — їхні
 * прапорці, `index` — пункт у фокусі. Повертає `{ focus }`, `{ run }`, `{ close: "esc" | "tab" }` або `null`.
 * ↑ ↓ — по колу; Home / End; літера — наступний пункт, що з неї починається.
 */
export function menuKey({ labels = [], disabled = [], index = 0 }, key) {
  const n = labels.length;
  if (key === "Escape") return { close: "esc" };
  if (key === "Tab") return { close: "tab" };
  if (!n) return null;
  switch (key) {
    case "ArrowDown": return { focus: (index + 1) % n };
    case "ArrowUp": return { focus: (index - 1 + n) % n };
    case "Home": return { focus: 0 };
    case "End": return { focus: n - 1 };
    case "Enter": case " ": return disabled[index] ? null : { run: index };
    default: break;
  }
  if (key.length !== 1 || !key.trim()) return null;
  const k = key.toLocaleLowerCase();
  for (let s = 1; s <= n; s += 1) {
    const i = (index + s) % n;
    if (labels[i].toLocaleLowerCase().startsWith(k)) return { focus: i };
  }
  return null;
}

/**
 * Оживити меню: `trigger` — `<button>`, `menu` — елемент із `menuHTML`. Кнопка стає invoker-ом поповера
 * (`popovertarget`): клік і легке закриття веде браузер. `onSelect({ item, value, checked })` — після вибору пункту;
 * `value` — `data-value` пункту. Повертає `{ open(index), close(), destroy() }`.
 */
export function attachMenu(trigger, menu, { onSelect = () => {} } = {}) {
  const items = () => [...menu.querySelectorAll(ITEMS)];
  const isOpen = () => menu.matches(":popover-open");
  const labelOf = (b) => b.querySelector(".ds-menu__label")?.firstChild?.textContent ?? "";
  let pending = 0;
  trigger.setAttribute("popovertarget", menu.id);
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-expanded", "false");
  const open = (index = 0) => {
    pending = index;
    if (isOpen()) items()[index]?.focus();
    else menu.showPopover();
  };
  const close = (refocus) => {
    if (isOpen()) menu.hidePopover();
    if (refocus) trigger.focus();
  };
  const run = (b) => {
    if (b.getAttribute("aria-disabled") === "true") return;
    let checked = null;
    if (b.getAttribute("role") === "menuitemcheckbox") {
      checked = b.getAttribute("aria-checked") !== "true";
      b.setAttribute("aria-checked", String(checked));
    }
    close(true);
    onSelect({ item: b, value: b.dataset.value ?? null, checked });
  };
  /* `beforetoggle` — синхронно, тож `aria-expanded` не відстає від стану ні на мить; `toggle` (асинхронний) — коли меню
     вже видно і його можна поміряти. */
  const onBefore = (e) => trigger.setAttribute("aria-expanded", String(e.newState === "open"));
  const onToggle = (e) => {
    if (e.newState !== "open") return;
    placeEl(menu, trigger);
    items()[pending]?.focus();
    pending = 0;
  };
  const onTriggerKey = (e) => {
    if (e.key === "Enter" || e.key === " ") return;   // клік кнопки — invoker поповера
    const i = triggerKey(e.key, items().length);
    if (i == null) return;
    e.preventDefault();
    open(i);
  };
  const onMenuKey = (e) => {
    const list = items();
    const r = menuKey({ labels: list.map(labelOf), disabled: list.map((b) => b.getAttribute("aria-disabled") === "true"),
      index: list.indexOf(menu.ownerDocument.activeElement) }, e.key);
    if (!r) return;
    if (r.close === "tab") { close(false); return; }
    e.preventDefault();
    if ("focus" in r) list[r.focus].focus();
    else if ("run" in r) run(list[r.run]);
    else close(true);
  };
  const onClick = (e) => {
    const b = e.target.closest?.(ITEMS);
    if (b && menu.contains(b)) run(b);
  };
  const onMove = (e) => {
    const b = e.target.closest?.(ITEMS);
    if (b && menu.contains(b) && b !== menu.ownerDocument.activeElement) b.focus({ preventScroll: true });
  };
  menu.addEventListener("beforetoggle", onBefore);
  menu.addEventListener("toggle", onToggle);
  menu.addEventListener("keydown", onMenuKey);
  menu.addEventListener("click", onClick);
  menu.addEventListener("pointermove", onMove);
  trigger.addEventListener("keydown", onTriggerKey);
  return {
    open,
    close: () => close(false),
    destroy() {
      menu.removeEventListener("beforetoggle", onBefore);
      menu.removeEventListener("toggle", onToggle);
      menu.removeEventListener("keydown", onMenuKey);
      menu.removeEventListener("click", onClick);
      menu.removeEventListener("pointermove", onMove);
      trigger.removeEventListener("keydown", onTriggerKey);
      trigger.removeAttribute("popovertarget");
    },
  };
}
```

Чому так: кнопка — invoker поповера (`popovertarget`), тож клік, повторний клік і легке закриття веде браузер, без гонки «закрилось на `pointerdown` — відкрилось на `click`». `aria-expanded` ставиться в синхронному `beforetoggle`: у `toggle` (асинхронному) він на мить відставав від стану — це спіймав живий тест (завдання 8). Наведення мишею переводить фокус на пункт, тож підсвітка одна, а кільце фокуса — лише з клавіатури (`:focus-visible`).

- [ ] **Крок 4: зелений.** `node --test tests/ds-menu.test.mjs` → `# pass 4`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css` (через порожній рядок):

<!-- append: app/ds.css -->
```css
/* ───── Меню ───── */
.ds-menu{--_w:240px;--_lift:-4px;box-sizing:border-box;min-width:var(--_w);padding:var(--ds-g-2);border:0;border-radius:var(--ds-r-3);
  background:var(--ds-bg-overlay);box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-1);
  font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
.ds-menu[popover]{position:fixed;inset:auto;margin:0;overflow:visible;
  transition:opacity var(--ds-d-1) var(--ds-ease-in),transform var(--ds-d-1) var(--ds-ease-in),display var(--ds-d-1) allow-discrete,overlay var(--ds-d-1) allow-discrete}
.ds-menu[popover]:not(:popover-open){opacity:0}
.ds-menu:popover-open{opacity:1;transform:none;transition-duration:var(--ds-d-2);transition-timing-function:var(--ds-ease-out)}
@starting-style{.ds-menu:popover-open{opacity:0;transform:translateY(calc(var(--_lift)*var(--ds-move)))}}
.ds-menu__item{--_h:var(--ds-ctl);box-sizing:border-box;display:flex;align-items:center;gap:var(--ds-g-4);width:100%;min-height:var(--_h);
  padding:0 var(--ds-g-4);border:0;border-radius:var(--ds-r-2);outline:0;background:transparent;color:var(--ds-fg-1);font:inherit;text-align:left;cursor:pointer}
.ds-menu__item>.ico,.ds-menu__check{flex:none;display:inline-flex;color:var(--ds-fg-3)}
.ds-menu__item:is(:hover,[data-ds-force~="hover"]){background:var(--ds-hover)}
.ds-menu__item:is(:focus-visible,[data-ds-force~="focus"]){background:var(--ds-hover);outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-menu__item[aria-checked="false"] .ds-menu__check{visibility:hidden}
.ds-menu__item[aria-disabled="true"],.ds-menu__item[aria-disabled="true"]>.ico{color:var(--ds-fg-4);cursor:default}
.ds-menu__item--danger,.ds-menu__item--danger>.ico{color:var(--ds-danger)}
.ds-menu__label{display:grid;flex:1;min-width:0;padding:var(--ds-g-3) 0}
.ds-menu__why{color:var(--ds-fg-3);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2)}
.ds-menu__kbd{margin-left:auto;color:var(--ds-fg-3);font-family:var(--ds-font);font-size:var(--ds-fs-2)}
.ds-menu__head{padding:var(--ds-g-3) var(--ds-g-4) var(--ds-g-2);color:var(--ds-fg-3);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2);font-weight:var(--ds-fw-2)}
.ds-menu__sep{height:1px;margin:var(--ds-g-2) 0;background:var(--ds-line-1)}
```

Поповер у верхньому шарі має стилі браузера `inset: 0; margin: auto` — їх знято, координати ставить `placeEl`. Поява: `opacity` + зсув `-4px × --ds-move`, `d-2`, `ease-out`; зникнення — `d-1`, `ease-in` (спека, 5); `display` / `overlay` з `allow-discrete` тримають меню видимим, поки воно згасає.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-menu.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-menu.test.mjs app/ds-menu.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): меню — APG menu button (triggerKey, menuKey), popover, позначка, вимкнений із причиною" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-menu.test.mjs app/ds-menu.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (без пошуку першою літерою):
  ```bash
  perl -pi -e 's/if \(labels\[i\]\.toLocaleLowerCase\(\)\.startsWith\(k\)\) return \{ focus: i \};//' app/ds-menu.js && node --test tests/ds-menu.test.mjs; git checkout -- app/ds-menu.js && node --test tests/ds-menu.test.mjs
  ```
  Перший прогін → FAIL «menuKey: …»; другий → `# fail 0`.

---

## Завдання 3: тултіп

**Файли:**
- Створити: `tests/ds-tooltip.test.mjs`, `app/ds-tooltip.js`
- Дописати: `app/ds.css` (розділ «Тултіп»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-tooltip.test.mjs`:

<!-- file: tests/ds-tooltip.test.mjs -->
```js
/* Тултіп (спека компонентів, 3.1 і 4): плашка, текст з атрибутів, «тепла» група — чисті функції. */
import assert from "node:assert/strict";
import test from "node:test";
import { tipHTML, tipText, isTruncated, tipDelay, TIP_DELAY, TIP_WARM } from "../app/ds-tooltip.js";
import { textOf } from "./_ds-html.mjs";

/** Підробка елемента: лише те, що читають `tipText` і `isTruncated`. */
const fake = ({ attrs = {}, text = "", scroll = 10, client = 10 }) => ({
  getAttribute: (n) => attrs[n] ?? null,
  hasAttribute: (n) => n in attrs,
  textContent: text,
  scrollWidth: scroll,
  clientWidth: client,
});

test("плашка: role=tooltip, текст екранований, клавіша — ds-kbd", () => {
  const html = tipHTML({ text: "<Search>", kbd: "⌘K" });
  assert.match(html, /^<div class="ds-tip" role="tooltip"><span class="ds-tip__text">&lt;Search&gt;<\/span><kbd class="ds-kbd">⌘K<\/kbd><\/div>$/);
  assert.equal(textOf(tipHTML({ text: "A" })), "A");
});

test("текст: data-tip; data-tip-overflow — лише коли обрізано; інакше порожньо", () => {
  assert.equal(tipText(fake({ attrs: { "data-tip": "Search" } })), "Search");
  assert.equal(tipText(fake({ attrs: { "data-tip-overflow": "" }, text: " Budgets 2026 ", scroll: 200, client: 120 })), "Budgets 2026");
  assert.equal(tipText(fake({ attrs: { "data-tip-overflow": "" }, text: "Short" })), "");
  assert.equal(tipText(fake({})), "");
  assert.equal(tipText(null), "");
  assert.equal(isTruncated(fake({ scroll: 11, client: 10 })), true);
});

test("затримка: перший показ — TIP_DELAY; поки видно або ще TIP_WARM після — одразу", () => {
  assert.equal(TIP_DELAY, 500);
  assert.equal(TIP_WARM, 300);
  assert.equal(tipDelay({ now: 1000 }), TIP_DELAY);
  assert.equal(tipDelay({ now: 1000, visible: true }), 0);
  assert.equal(tipDelay({ now: 1000, warmUntil: 1000 + 1 }), 0);
  assert.equal(tipDelay({ now: 1000, warmUntil: 1000 }), TIP_DELAY, "межа: тепло скінчилось");
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-tooltip.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-tooltip.js`.

- [ ] **Крок 3: тултіп.** Створіть `app/ds-tooltip.js`:

<!-- file: app/ds-tooltip.js -->
```js
/**
 * Тултіп дизайн-системи Visual v2 (спека компонентів, 3.1 і 4). Джерело тексту — атрибути: `data-tip` (+ `data-tip-kbd`
 * для клавіші) або `data-tip-overflow` — показати власний текст елемента, лише коли його обрізано трикрапкою. Перший
 * показ — через `TIP_DELAY`; поки тултіп видно і ще `TIP_WARM` мс після — наступний одразу («тепла» група). Ховається на
 * `pointerdown`, Esc, прокрутці. ⛔ Жодного `title` на тих самих елементах: дві підказки одночасно.
 * Тултіп — видимий дубль доступної назви (`aria-label` кнопки лише з іконкою), тож `aria-describedby` не ставиться.
 * Плашка — `popover="manual"`: верхній шар, тож її видно й над модальним діалогом.
 */
import { esc } from "./esc.js";
import { kbdHTML } from "./ds-tag.js";
import { placeEl } from "./ds-place.js";

export const TIP_DELAY = 500;
export const TIP_WARM = 300;
export const TIP_SELECTOR = "[data-tip],[data-tip-overflow]";

/** Плашка тултіпа (контролер наповнює нею свій єдиний елемент; вітрина показує її статично). */
export function tipHTML({ text = "", kbd = null, attrs = "" } = {}) {
  return `<div class="ds-tip" role="tooltip"${attrs ? ` ${attrs}` : ""}><span class="ds-tip__text">${esc(text)}</span>${kbd ? kbdHTML(kbd) : ""}</div>`;
}

/** Вміст ширший за видиму частину (`text-overflow: ellipsis` спрацював). */
export function isTruncated(el) {
  return !!el && el.scrollWidth > el.clientWidth;
}

/** Текст тултіпа для елемента або `""`, коли показувати нічого. */
export function tipText(el) {
  if (!el) return "";
  const v = el.getAttribute("data-tip");
  if (v) return v;
  return el.hasAttribute("data-tip-overflow") && isTruncated(el) ? (el.textContent || "").trim() : "";
}

/** Затримка показу в мс: 0, коли тултіп уже видно або група ще «тепла» (`now < warmUntil`), інакше — `delay`. */
export function tipDelay({ now, visible = false, warmUntil = -Infinity, delay = TIP_DELAY }) {
  return visible || now < warmUntil ? 0 : delay;
}

/**
 * Змонтувати тултіпи на `root` (документ або елемент): одна плашка в `body`, слухачі — на `root`. `env` — годинник
 * і таймери (`now`, `setTimeout`, `clearTimeout`); без них — вікна документа. Повертає `{ el, hide, destroy }`.
 */
export function mountTooltips(root, env = {}) {
  const doc = root.nodeType === 9 ? root : root.ownerDocument;
  const win = doc.defaultView;
  const now = env.now ?? (() => win.performance.now());
  const later = env.setTimeout ?? win.setTimeout.bind(win);
  const cancel = env.clearTimeout ?? win.clearTimeout.bind(win);
  const box = doc.createElement("div");
  box.innerHTML = tipHTML();
  const tip = box.firstElementChild;
  tip.setAttribute("popover", "manual");
  doc.body.append(tip);
  let cur = null, timer = 0, warmUntil = -Infinity;
  const visible = () => tip.matches(":popover-open");
  const show = (el) => {
    const text = tipText(el);
    if (!text || !el.isConnected) return;
    box.innerHTML = tipHTML({ text, kbd: el.getAttribute("data-tip-kbd") });
    tip.replaceChildren(...box.firstElementChild.childNodes);
    if (!visible()) tip.showPopover();
    placeEl(tip, el, { align: "center" });
  };
  const hide = () => {
    cancel(timer);
    cur = null;
    if (!visible()) return;
    tip.hidePopover();
    warmUntil = now() + TIP_WARM;
  };
  const arm = (el) => {
    cancel(timer);
    cur = el;
    const d = tipDelay({ now: now(), visible: visible(), warmUntil });
    if (d === 0) show(el);
    else timer = later(() => show(el), d);
  };
  const near = (t) => {
    const el = t?.closest?.(TIP_SELECTOR);
    return el && (root === doc || root.contains(el)) ? el : null;
  };
  const onOver = (e) => {
    const el = near(e.target);
    if (!el) { if (cur) hide(); return; }
    if (el !== cur) arm(el);
  };
  const onOut = (e) => { if (cur && !cur.contains(e.relatedTarget)) hide(); };
  const onFocus = (e) => {
    const el = near(e.target);
    if (el && e.target.matches?.(":focus-visible")) arm(el);
  };
  const onKey = (e) => { if (e.key === "Escape") hide(); };
  root.addEventListener("pointerover", onOver, true);
  root.addEventListener("pointerout", onOut, true);
  root.addEventListener("focusin", onFocus, true);
  root.addEventListener("focusout", hide, true);
  doc.addEventListener("pointerdown", hide, true);
  doc.addEventListener("keydown", onKey, true);
  doc.addEventListener("scroll", hide, true);
  return {
    el: tip,
    hide,
    destroy() {
      hide();
      root.removeEventListener("pointerover", onOver, true);
      root.removeEventListener("pointerout", onOut, true);
      root.removeEventListener("focusin", onFocus, true);
      root.removeEventListener("focusout", hide, true);
      doc.removeEventListener("pointerdown", hide, true);
      doc.removeEventListener("keydown", onKey, true);
      doc.removeEventListener("scroll", hide, true);
      tip.remove();
    },
  };
}
```

Чому `popover="manual"`: плашка у верхньому шарі, тож тултіп кнопки всередині модального діалогу не ховається під підкладкою. Прокрутка ховає тултіп і скасовує відкладений показ (як і сьогоднішній `tooltip.js`).

- [ ] **Крок 4: зелений.** `node --test tests/ds-tooltip.test.mjs` → `# pass 3`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Тултіп ───── */
.ds-tip{--_h:var(--ds-h-2);--_max:360px;box-sizing:border-box;display:inline-flex;align-items:center;gap:var(--ds-g-3);height:var(--_h);max-width:var(--_max);padding:0 var(--ds-g-4);
  border:0;border-radius:var(--ds-r-2);background:var(--ds-bg-overlay);box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-1);
  font-family:var(--ds-font);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2);white-space:nowrap;pointer-events:none}
.ds-tip[popover]{position:fixed;inset:auto;margin:0;overflow:visible;
  transition:opacity var(--ds-d-1) var(--ds-ease-out),display var(--ds-d-1) allow-discrete,overlay var(--ds-d-1) allow-discrete}
.ds-tip[popover]:not(:popover-open){opacity:0}
@starting-style{.ds-tip:popover-open{opacity:0}}
.ds-tip__text{min-width:0;overflow:hidden;text-overflow:ellipsis}
```

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-tooltip.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-tooltip.test.mjs app/ds-tooltip.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): тултіп — затримка 500 мс, тепла група 300 мс, обрізаний текст, popover manual" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-tooltip.test.mjs app/ds-tooltip.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (без «теплої» групи):
  ```bash
  perl -pi -e 's/visible \|\| now < warmUntil \? 0 : delay/delay/' app/ds-tooltip.js && node --test tests/ds-tooltip.test.mjs; git checkout -- app/ds-tooltip.js && node --test tests/ds-tooltip.test.mjs
  ```
  Перший прогін → FAIL «затримка: …»; другий → `# fail 0`.

---

## Завдання 4: тост

**Файли:**
- Створити: `tests/ds-toast.test.mjs`, `app/ds-toast.js`
- Дописати: `app/ds.css` (розділ «Тост»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-toast.test.mjs`:

<!-- file: tests/ds-toast.test.mjs -->
```js
/* Тост (спека компонентів, 3.1 і 4): пігулка з дією й хрестиком, жива область, годинник із паузою — чиста модель. */
import assert from "node:assert/strict";
import test from "node:test";
import { toastHTML, toastHostHTML, toastClock, TOAST_MS } from "../app/ds-toast.js";
import { textOf } from "./_ds-html.mjs";

test("тост: текст екранований, дія — кнопка, хрестик з aria-label; closeLabel обовʼязковий", () => {
  const html = toastHTML({ text: "<b>Published</b>", action: "Open", closeLabel: "Dismiss" });
  assert.match(html, /^<div class="ds-toast"><span class="ds-toast__text">&lt;b&gt;Published&lt;\/b&gt;<\/span>/);
  assert.match(html, /<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm" data-ds-toast="action">/);
  assert.match(html, /aria-label="Dismiss" data-tip="Dismiss" data-ds-toast="close">/);
  assert.equal(textOf(html), "&lt;b&gt;Published&lt;/b&gt;Open");
  assert.doesNotMatch(toastHTML({ text: "Saved", closeLabel: "Dismiss" }), /data-ds-toast="action"/);
  assert.throws(() => toastHTML({ text: "Saved" }));
});

test("ведучий — постійна жива область role=status", () => {
  assert.equal(toastHostHTML({ attrs: 'id="toasts"' }), '<div class="ds-toasts" role="status" aria-live="polite" id="toasts"></div>');
});

test("годинник: живе TOAST_MS, пауза зберігає залишок, повтор паузи чи відновлення — той самий стан", () => {
  assert.equal(TOAST_MS, 4000);
  let c = toastClock(null, { type: "show", now: 1000 });
  assert.deepEqual(c, { left: 4000, since: 1000, paused: false });
  c = toastClock(c, { type: "pause", now: 2500 });
  assert.deepEqual(c, { left: 2500, since: 2500, paused: true });
  assert.equal(toastClock(c, { type: "pause", now: 9000 }), c);
  c = toastClock(c, { type: "resume", now: 7000 });
  assert.deepEqual(c, { left: 2500, since: 7000, paused: false });
  assert.equal(toastClock(c, { type: "resume", now: 8000 }), c);
  assert.deepEqual(toastClock(null, { type: "show", now: 0, ms: 100 }), { left: 100, since: 0, paused: false });
  assert.equal(toastClock({ left: 100, since: 0, paused: false }, { type: "pause", now: 500 }).left, 0, "не менше нуля");
  assert.throws(() => toastClock(c, { type: "tick", now: 1 }), RangeError);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-toast.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-toast.js`.

- [ ] **Крок 3: тост.** Створіть `app/ds-toast.js`:

<!-- file: app/ds-toast.js -->
```js
/**
 * Тост дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): пігулка знизу по центру, один на екрані — новий замінює
 * попередній. Живе `TOAST_MS`; поки курсор або фокус над ним — пауза. Ведучий `toastHostHTML` — постійна жива область
 * (`role="status"`): зчитувач оголошує те, що в неї потрапляє, тому застосунок ставить її один раз, а тости — всередину.
 * Таймер — чиста модель `toastClock` (тест із підробленим годинником); `showToast` лише вішає на неї DOM.
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { duration, cssCurve } from "./motion.js";

export const TOAST_MS = 4000;

/** Тост: текст, необовʼязкова дія, кнопка «закрити» (лише іконка — `closeLabel` обовʼязковий). */
export function toastHTML({ text = "", action = null, closeLabel = "", attrs = "" } = {}) {
  if (!closeLabel) throw new Error("toast needs a closeLabel (aria-label of the close button)");
  return `<div class="ds-toast"${attrs ? ` ${attrs}` : ""}><span class="ds-toast__text">${esc(text)}</span>`
    + (action ? buttonHTML({ label: action, kind: "ghost", size: "sm", attrs: 'data-ds-toast="action"' }) : "")
    + buttonHTML({ label: closeLabel, icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-ds-toast="close"' })
    + "</div>";
}

/** Постійна жива область для тостів (знизу по центру вікна). */
export function toastHostHTML({ attrs = "" } = {}) {
  return `<div class="ds-toasts" role="status" aria-live="polite"${attrs ? ` ${attrs}` : ""}></div>`;
}

/**
 * Годинник тоста: `{ left, since, paused }` — скільки мс лишилось, від якого моменту рахувати, чи на паузі.
 * Події: `show` (`ms`, `now`), `pause` (`now`), `resume` (`now`). Повторна пауза чи відновлення нічого не міняють.
 */
export function toastClock(state, ev) {
  switch (ev.type) {
    case "show": return { left: ev.ms ?? TOAST_MS, since: ev.now, paused: false };
    case "pause": return state.paused ? state : { left: Math.max(0, state.left - (ev.now - state.since)), since: ev.now, paused: true };
    case "resume": return state.paused ? { left: state.left, since: ev.now, paused: false } : state;
    default: throw new RangeError(`toast clock event: ${ev.type}`);
  }
}

/**
 * Показати тост у ведучому `host` (з `toastHostHTML`). `onAction` — на кнопку дії (після неї тост зникає). `env` —
 * годинник і таймери (`now`, `setTimeout`, `clearTimeout`) і `scale` руху. Повертає `{ el, dismiss }`.
 */
export function showToast(host, { text = "", action = null, closeLabel = "", onAction = () => {}, ms = TOAST_MS } = {}, env = {}) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const now = env.now ?? (() => win.performance.now());
  const later = env.setTimeout ?? win.setTimeout.bind(win);
  const cancel = env.clearTimeout ?? win.clearTimeout.bind(win);
  host.querySelector(".ds-toast")?.remove();
  host.insertAdjacentHTML("beforeend", toastHTML({ text, action, closeLabel }));
  const el = host.lastElementChild;
  let clock = toastClock(null, { type: "show", ms, now: now() });
  let timer = 0, gone = false, hovered = false, focused = false;
  const dismiss = () => {
    if (gone) return;
    gone = true;
    cancel(timer);
    const fade = el.isConnected && typeof el.animate === "function"
      ? el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration(2, env.scale ?? 1), easing: cssCurve("in") }) : null;
    if (fade) fade.finished.then(() => el.remove(), () => el.remove());
    else el.remove();
  };
  const sync = () => {
    if (gone) return;
    const next = toastClock(clock, { type: hovered || focused ? "pause" : "resume", now: now() });
    if (next === clock) return;   // повтор паузи чи відновлення — таймер не чіпаємо
    clock = next;
    cancel(timer);
    if (!clock.paused) timer = later(dismiss, clock.left);
  };
  el.addEventListener("pointerenter", () => { hovered = true; sync(); });
  el.addEventListener("pointerleave", () => { hovered = false; sync(); });
  el.addEventListener("focusin", () => { focused = true; sync(); });
  el.addEventListener("focusout", (e) => { focused = el.contains(e.relatedTarget); sync(); });
  el.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-ds-toast]");
    if (!b) return;
    if (b.dataset.dsToast === "action") onAction();
    dismiss();
  });
  timer = later(dismiss, clock.left);
  return { el, dismiss };
}
```

Чому `next === clock`: «відновити» без паузи — не подія; без цієї перевірки зайвий `focusout` перезапускав би таймер на повний залишок і тост жив би довше за 4 с.

- [ ] **Крок 4: зелений.** `node --test tests/ds-toast.test.mjs` → `# pass 3`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Тост ───── */
.ds-toasts{position:fixed;z-index:var(--ds-z-toast);inset:auto 0 var(--ds-g-7) 0;display:flex;justify-content:center;pointer-events:none}
.ds-toast{--_h:40px;--_rise:8px;box-sizing:border-box;display:inline-flex;align-items:center;gap:var(--ds-g-2);min-height:var(--_h);
  padding:0 var(--ds-g-3) 0 var(--ds-g-6);border-radius:var(--ds-r-full);background:var(--ds-bg-raised);
  box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1);color:var(--ds-fg-1);
  font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);pointer-events:auto;
  transition:opacity var(--ds-d-3) var(--ds-ease-out),transform var(--ds-d-3) var(--ds-ease-out)}
@starting-style{.ds-toast{opacity:0;transform:translateY(calc(var(--_rise)*var(--ds-move)))}}
.ds-toast__text{margin-right:var(--ds-g-3);padding:var(--ds-g-3) 0}
```

Центрування ведучого — `inset` + `flex`, не `translateX(-50%)`: охоронець вимагає множити кожен `translate` на `--ds-move`, а це не рух, а положення.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-toast.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-toast.test.mjs app/ds-toast.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): тост — жива область role=status, один на екрані, 4 с з паузою (toastClock)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-toast.test.mjs app/ds-toast.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (пауза губить залишок):
  ```bash
  perl -pi -e 's/left: Math\.max\(0, state\.left - \(ev\.now - state\.since\)\)/left: state.left/' app/ds-toast.js && node --test tests/ds-toast.test.mjs; git checkout -- app/ds-toast.js && node --test tests/ds-toast.test.mjs
  ```
  Перший прогін → FAIL «годинник: …»; другий → `# fail 0`.

---

## Завдання 5: діалог

**Файли:**
- Створити: `tests/ds-dialog.test.mjs`, `app/ds-dialog.js`
- Дописати: `app/ds.css` (розділ «Діалог»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-dialog.test.mjs`:

<!-- file: tests/ds-dialog.test.mjs -->
```js
/* Діалог (спека компонентів, 3.1 і 4): нативний <dialog>, доступна назва, дії з data-ds-value, ширини 440 / 560. */
import assert from "node:assert/strict";
import test from "node:test";
import { dialogHTML } from "../app/ds-dialog.js";
import { textOf } from "./_ds-html.mjs";

const ACTIONS = [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }];

test("діалог: заголовок дає aria-labelledby, хрестик — data-ds-value порожнє, дії — у підвалі", () => {
  const html = dialogHTML({ id: "d1", title: "Delete <page>?", bodyHTML: "<p>Gone for good.</p>", actions: ACTIONS, closeLabel: "Close" });
  assert.match(html, /^<dialog class="ds-dialog" id="d1" aria-labelledby="d1-title">/);
  assert.match(html, /<h2 class="ds-dialog__title" id="d1-title">Delete &lt;page&gt;\?<\/h2>/);
  assert.match(html, /aria-label="Close" data-tip="Close" data-ds-value="">/);
  assert.match(html, /<div class="ds-dialog__body"><p>Gone for good.<\/p><\/div>/, "bodyHTML — довірена розмітка, без екранування");
  assert.match(html, /<footer class="ds-dialog__foot"><button [^>]*data-ds-value="cancel">.*<button type="button" class="ds-btn ds-btn--danger" data-ds-value="delete">/);
  assert.equal(textOf(html), "Delete &lt;page&gt;?Gone for good.CancelDelete");
});

test("діалог без заголовка: aria-label, без шапки й підвалу; широкий — модифікатор", () => {
  const html = dialogHTML({ id: "d2", label: "Command palette", bodyHTML: "x", width: 560 });
  assert.equal(html, '<dialog class="ds-dialog ds-dialog--wide" id="d2" aria-label="Command palette"><div class="ds-dialog__body">x</div></dialog>');
});

test("діалог: id, назва, ширина зі списку, значення кожної дії — обовʼязкові", () => {
  assert.throws(() => dialogHTML({ title: "A" }));
  assert.throws(() => dialogHTML({ id: "d" }));
  assert.throws(() => dialogHTML({ id: "d", title: "A", width: 500 }), RangeError);
  assert.throws(() => dialogHTML({ id: "d", title: "A", actions: [{ label: "OK" }] }));
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-dialog.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-dialog.js`.

- [ ] **Крок 3: діалог.** Створіть `app/ds-dialog.js`:

<!-- file: app/ds-dialog.js -->
```js
/**
 * Діалог дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): нативний `<dialog>` + `showModal()` — пастку фокуса,
 * Esc і верхній шар дає браузер. Заголовок (`title`) або, без нього, `label` дає доступну назву. Дії — кнопки з
 * `data-ds-value`; `openDialog` повертає Promise зі значенням натиснутої дії (`null` — Esc або хрестик) і повертає
 * фокус ініціатору. Небезпечний діалог — основна дія з `kind: "danger"`, безпечна стоїть першою (на неї фокус).
 * `bodyHTML` — довірена розмітка викликача (суфікс `HTML`: екранування тут свідомо немає).
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

export const DIALOG_WIDTHS = Object.freeze([440, 560]);

export function dialogHTML({ id = "", title = "", label = "", bodyHTML = "", actions = [], width = 440, closeLabel = "", attrs = "" } = {}) {
  if (!id) throw new Error("dialog needs an id");
  if (!title && !label) throw new Error("dialog needs a title or a label (accessible name)");
  if (!DIALOG_WIDTHS.includes(width)) throw new RangeError(`dialog width: ${width}`);
  const name = title ? ` aria-labelledby="${esc(id)}-title"` : ` aria-label="${esc(label)}"`;
  const head = title
    ? `<header class="ds-dialog__head"><h2 class="ds-dialog__title" id="${esc(id)}-title">${esc(title)}</h2>`
      + (closeLabel ? buttonHTML({ label: closeLabel, icon: "x", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-ds-value=""' }) : "")
      + "</header>"
    : "";
  const foot = actions.length
    ? `<footer class="ds-dialog__foot">${actions.map((a) => {
      if (a.value == null || a.value === "") throw new Error(`dialog action ${a.label} needs a value`);
      return buttonHTML({ label: a.label, kind: a.kind ?? "default", attrs: `data-ds-value="${esc(a.value)}"` });
    }).join("")}</footer>`
    : "";
  return `<dialog class="ds-dialog${width === 560 ? " ds-dialog--wide" : ""}" id="${esc(id)}"${name}${attrs ? ` ${attrs}` : ""}>`
    + `${head}<div class="ds-dialog__body">${bodyHTML}</div>${foot}</dialog>`;
}

/** Відкрити модально. Promise: значення дії (`data-ds-value`) або `null` (Esc, хрестик). Фокус — назад ініціатору. */
export function openDialog(el) {
  const doc = el.ownerDocument;
  const opener = doc.activeElement;
  return new Promise((resolve) => {
    const onClick = (e) => {
      const b = e.target.closest?.("[data-ds-value]");
      if (b && el.contains(b)) el.close(b.dataset.dsValue);
    };
    const onClose = () => {
      el.removeEventListener("click", onClick);
      el.removeEventListener("close", onClose);
      if (opener?.isConnected && typeof opener.focus === "function") opener.focus();
      resolve(el.returnValue === "" ? null : el.returnValue);
    };
    el.returnValue = "";
    el.addEventListener("click", onClick);
    el.addEventListener("close", onClose);
    el.showModal();
  });
}
```

- [ ] **Крок 4: зелений.** `node --test tests/ds-dialog.test.mjs` → `# pass 3`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Діалог ───── */
.ds-dialog{--_w:440px;--_from:.02;box-sizing:border-box;width:min(var(--_w),calc(100% - var(--ds-g-8)));max-height:calc(100% - var(--ds-g-8));
  padding:0;border:0;border-radius:var(--ds-r-3);background:var(--ds-bg-overlay);box-shadow:var(--ds-e-3),inset 0 0 0 1px var(--ds-line-1);
  color:var(--ds-fg-1);font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3);overflow:auto;
  opacity:0;transform:scale(calc(1 - var(--_from)*var(--ds-move)));
  transition:opacity var(--ds-d-2) var(--ds-ease-in),transform var(--ds-d-2) var(--ds-ease-in),display var(--ds-d-2) allow-discrete,overlay var(--ds-d-2) allow-discrete}
.ds-dialog[open]{opacity:1;transform:none;transition-duration:var(--ds-d-3);transition-timing-function:var(--ds-ease-out)}
@starting-style{.ds-dialog[open]{opacity:0;transform:scale(calc(1 - var(--_from)*var(--ds-move)))}}
.ds-dialog--wide{--_w:560px}
.ds-dialog::backdrop{--_scrim:60%;background:color-mix(in oklch,var(--ds-bg-base) var(--_scrim),transparent);opacity:0;
  transition:opacity var(--ds-d-2) var(--ds-ease-in),display var(--ds-d-2) allow-discrete,overlay var(--ds-d-2) allow-discrete}
.ds-dialog[open]::backdrop{opacity:1;transition-duration:var(--ds-d-3)}
@starting-style{.ds-dialog[open]::backdrop{opacity:0}}
.ds-dialog__head{display:flex;align-items:center;gap:var(--ds-g-4);min-height:var(--ds-h-head);padding:0 var(--ds-g-4) 0 var(--ds-g-6)}
.ds-dialog__title{flex:1;margin:0;font-size:var(--ds-fs-4);line-height:var(--ds-lh-4);letter-spacing:var(--ds-tr-4);font-weight:var(--ds-fw-3)}
.ds-dialog__body{padding:0 var(--ds-g-6) var(--ds-g-6);color:var(--ds-fg-2)}
.ds-dialog__body:first-child{padding-top:var(--ds-g-6)}
.ds-dialog__body:has(>.ds-pal){padding:0}
.ds-dialog__foot{display:flex;justify-content:flex-end;gap:var(--ds-g-4);padding:var(--ds-g-5) var(--ds-g-6);box-shadow:inset 0 1px 0 var(--ds-line-1)}
```

Поява: `scale(1 − .02 × --ds-move)` + `opacity`, `d-3`; зникнення — `opacity`, `d-2` (спека, 5). Підкладка `::backdrop` згасає окремо; її колір — `--ds-bg-base` з прозорістю `--_scrim`.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-dialog.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-dialog.test.mjs app/ds-dialog.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): діалог — нативний dialog + showModal, openDialog → Promise значення дії, фокус назад" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-dialog.test.mjs app/ds-dialog.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (діалог без доступної назви):
  ```bash
  perl -pi -e 's/if \(!title && !label\) throw new Error\("dialog needs a title or a label \(accessible name\)"\);//' app/ds-dialog.js && node --test tests/ds-dialog.test.mjs; git checkout -- app/ds-dialog.js && node --test tests/ds-dialog.test.mjs
  ```
  Перший прогін → FAIL «діалог: id, назва, ширина…»; другий → `# fail 0`.

---

## Завдання 6: палітра ⌘K

**Файли:**
- Створити: `tests/ds-palette.test.mjs`, `app/ds-palette.js`
- Дописати: `app/ds.css` (розділ «Палітра»)

- [ ] **Крок 1: тест.** Створіть `tests/ds-palette.test.mjs`:

<!-- file: tests/ds-palette.test.mjs -->
```js
/* Палітра ⌘K (спека компонентів, 3.1 і 4): combobox + listbox, обраний рядок — aria-activedescendant, порожньо —
   emptyText; курсор — чиста palMove. */
import assert from "node:assert/strict";
import test from "node:test";
import { paletteHTML, paletteListHTML, palMove } from "../app/ds-palette.js";
import { textOf } from "./_ds-html.mjs";

const GROUPS = [
  { label: "Go to", items: [{ id: "page", label: "Open page…", icon: "page", kbd: "⌘P" }, { id: "flow", label: "Flow", icon: "flow" }] },
  { label: "Empty", items: [] },
  { label: "Publish", items: [{ id: "pub", label: "<Publish>", icon: "up", hint: "to Vercel" }] },
];

test("палітра: combobox керує listbox, обраний — aria-activedescendant; id і label обовʼязкові", () => {
  const html = paletteHTML({ id: "p", label: "Commands", query: '"x"', placeholder: "Type a command", groups: GROUPS, cursor: 2 });
  assert.match(html, /role="combobox" aria-expanded="true" aria-controls="p-list" aria-autocomplete="list" aria-label="Commands" aria-activedescendant="p-opt-2" value="&quot;x&quot;" placeholder="Type a command"/);
  assert.match(html, /<div class="ds-pal__list" id="p-list" role="listbox" aria-label="Commands">/);
  assert.throws(() => paletteHTML({ label: "A" }));
  assert.throws(() => paletteHTML({ id: "p" }));
});

test("список: групи з заголовками (порожні пропущено), рядки з наскрізними id, один обраний, підсвітка", () => {
  const html = paletteListHTML({ id: "p", groups: GROUPS, cursor: 1 });
  assert.match(html, /^<span class="ds-pal__hl" aria-hidden="true"><\/span>/);
  assert.equal((html.match(/role="group"/g) || []).length, 2);
  assert.deepEqual([...html.matchAll(/id="(p-opt-\d)"/g)].map((m) => m[1]), ["p-opt-0", "p-opt-1", "p-opt-2"]);
  assert.equal((html.match(/aria-selected="true"/g) || []).length, 1);
  assert.match(html, /id="p-opt-1" aria-selected="true" data-id="flow"/);
  assert.equal(textOf(html), "Go toOpen page…⌘PFlowPublish&lt;Publish&gt;to Vercel");
});

test("нічого не знайдено — лише emptyText, без підсвітки й без activedescendant", () => {
  assert.equal(paletteListHTML({ id: "p", groups: [], emptyText: "No <results>" }), '<div class="ds-pal__empty">No &lt;results&gt;</div>');
  assert.doesNotMatch(paletteHTML({ id: "p", label: "C", groups: [] }), /aria-activedescendant/);
});

test("palMove: ↓ ↑ по колу; інші клавіші й порожній список — null", () => {
  assert.equal(palMove(3, 0, "ArrowDown"), 1);
  assert.equal(palMove(3, 2, "ArrowDown"), 0);
  assert.equal(palMove(3, 0, "ArrowUp"), 2);
  assert.equal(palMove(3, 0, "Home"), null);
  assert.equal(palMove(0, 0, "ArrowDown"), null);
});
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-palette.test.mjs` → FAIL: `ERR_MODULE_NOT_FOUND` — `app/ds-palette.js`.

- [ ] **Крок 3: палітра.** Створіть `app/ds-palette.js`:

<!-- file: app/ds-palette.js -->
```js
/**
 * Палітра ⌘K дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): поле — `role="combobox"`, список — `listbox`,
 * обраний рядок — `aria-activedescendant` (фокус лишається в полі). Підсвітка — окремий шар, що переїжджає `flip`-ом.
 * Список малює окрема чиста `paletteListHTML`: на кожну літеру перемальовується лише він, поле (і курсор у ньому) —
 * ні. Дані й фільтр — у викликача (`shell-palette.js` лишає свої `filterActions`); тут лише розмітка й клавіші.
 * Esc палітра не перехоплює: її закриває діалог-хазяїн, і він же повертає фокус.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { kbdHTML } from "./ds-tag.js";
import { flip } from "./motion.js";

const optId = (id, n) => `${id}-opt-${n}`;

/** Список палітри: групи з заголовками, рядки 36; порожньо — `emptyText`. */
export function paletteListHTML({ id = "", groups = [], cursor = 0, emptyText = "" } = {}) {
  let n = 0;
  const body = groups.filter((g) => g.items.length).map((g, gi) => `<div class="ds-pal__group" role="group" aria-labelledby="${esc(id)}-g${gi}">`
    + `<div class="ds-pal__head" id="${esc(id)}-g${gi}">${esc(g.label)}</div>`
    + g.items.map((it) => {
      const i = n++;
      return `<div class="ds-pal__item" role="option" id="${optId(esc(id), i)}" aria-selected="${i === cursor}" data-id="${esc(it.id)}">`
        + (it.icon ? ico(it.icon, 16) : "")
        + `<span class="ds-pal__label">${esc(it.label)}</span>`
        + (it.hint ? `<span class="ds-pal__hint">${esc(it.hint)}</span>` : "")
        + (it.kbd ? kbdHTML(it.kbd) : "")
        + "</div>";
    }).join("") + "</div>").join("");
  return n ? `<span class="ds-pal__hl" aria-hidden="true"></span>${body}` : `<div class="ds-pal__empty">${esc(emptyText)}</div>`;
}

/** Палітра цілком: рядок запиту 52 + список. `label` — доступна назва поля й списку. */
export function paletteHTML({ id = "", label = "", query = "", placeholder = "", groups = [], cursor = 0, emptyText = "", attrs = "" } = {}) {
  if (!id) throw new Error("palette needs an id");
  if (!label) throw new Error("palette needs a label (aria-label)");
  const count = groups.reduce((s, g) => s + g.items.length, 0);
  return `<div class="ds-pal"${attrs ? ` ${attrs}` : ""}><label class="ds-pal__query">${ico("search", 16)}`
    + `<input class="ds-pal__input" type="text" role="combobox" aria-expanded="true" aria-controls="${esc(id)}-list" aria-autocomplete="list"`
    + ` aria-label="${esc(label)}"${count ? ` aria-activedescendant="${optId(esc(id), cursor)}"` : ""}`
    + ` value="${esc(query)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"></label>`
    + `<div class="ds-pal__list" id="${esc(id)}-list" role="listbox" aria-label="${esc(label)}">${paletteListHTML({ id, groups, cursor, emptyText })}</div></div>`;
}

/** Наступний рядок за клавішею: ↓ ↑ — по колу; інше — `null` (Home / End лишаються полю вводу). */
export function palMove(count, cursor, key) {
  if (!count) return null;
  if (key === "ArrowDown") return (cursor + 1) % count;
  if (key === "ArrowUp") return (cursor - 1 + count) % count;
  return null;
}

/**
 * Оживити палітру. `groups` — усі дані; `filter(query, groups)` → групи для показу (за замовчуванням — усі);
 * `onRun(id)` — Enter або клік по рядку. Повертає `{ refresh, destroy }`.
 */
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
  const run = () => {
    const o = opts()[cursor];
    if (o) onRun(o.dataset.id);
  };
  const onKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); run(); return; }
    const next = palMove(opts().length, cursor, e.key);
    if (next == null) return;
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
}
```

Чому так: фокус весь час у полі, обраний рядок — `aria-activedescendant` (APG combobox); список перемальовує лише `paletteListHTML` — поле з курсором не пересотворюється на кожну літеру (той самий урок, що записаний у `shell-palette.js`). Підсвітка — один шар `.ds-pal__hl`, `flip` веде його до нового рядка; `ResizeObserver` ставить її на місце, коли палітра, намальована в закритому діалозі, стає видимою.

- [ ] **Крок 4: зелений.** `node --test tests/ds-palette.test.mjs` → `# pass 4`.

- [ ] **Крок 5: стилі.** Допишіть у кінець `app/ds.css`:

<!-- append: app/ds.css -->
```css
/* ───── Палітра ───── */
.ds-pal{--_max:400px;box-sizing:border-box;display:grid;color:var(--ds-fg-1);
  font-family:var(--ds-font);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);letter-spacing:var(--ds-tr-3)}
.ds-pal__query{display:flex;align-items:center;gap:var(--ds-g-4);height:var(--ds-h-head);padding:0 var(--ds-g-6);
  box-shadow:inset 0 -1px 0 var(--ds-line-1);color:var(--ds-fg-3);cursor:text}
.ds-pal__query>.ico{flex:none}
.ds-pal__input{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;background:none;color:var(--ds-fg-1);font:inherit;font-size:var(--ds-fs-4)}
.ds-pal__input::placeholder{color:var(--ds-fg-3)}
.ds-pal__list{position:relative;max-height:var(--_max);overflow:auto;padding:var(--ds-g-2)}
.ds-pal__hl{position:absolute;z-index:0;left:var(--ds-g-2);right:var(--ds-g-2);top:0;height:0;border-radius:var(--ds-r-2);background:var(--ds-hover)}
.ds-pal__group+.ds-pal__group{margin-top:var(--ds-g-2)}
.ds-pal__head{padding:var(--ds-g-4) var(--ds-g-4) var(--ds-g-2);color:var(--ds-fg-3);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2);font-weight:var(--ds-fw-2)}
.ds-pal__item{position:relative;z-index:1;display:flex;align-items:center;gap:var(--ds-g-4);height:var(--ds-h-4);padding:0 var(--ds-g-4);
  border-radius:var(--ds-r-2);color:var(--ds-fg-2);cursor:pointer}
.ds-pal__item>.ico{flex:none;color:var(--ds-fg-3)}
.ds-pal__item[aria-selected="true"]{color:var(--ds-fg-1)}
.ds-pal__label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ds-pal__hint{color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.ds-pal__empty{padding:var(--ds-g-7) var(--ds-g-6);color:var(--ds-fg-3);text-align:center}
```

Рядок запиту — `--ds-h-head` (52), рядки — `--ds-h-4` (36) (спека, 3.1). Рядки стоять над підсвіткою (`z-index` 1 проти 0); групи свідомо не позиціоновані, інакше `offsetTop` рядка рахувався б від групи, а не від списку.

- [ ] **Крок 6: охоронець.** `node --test tests/ds-css.test.mjs tests/ds-palette.test.mjs` → `# fail 0`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add tests/ds-palette.test.mjs app/ds-palette.js app/ds.css && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): палітра ⌘K — combobox + listbox, activedescendant, підсвітка flip, окремий paletteListHTML" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-palette.test.mjs app/ds-palette.js app/ds.css
  ```

- [ ] **Крок 8: свідок** (порожні групи з заголовком):
  ```bash
  perl -pi -e 's/\.filter\(\(g\) => g\.items\.length\)//' app/ds-palette.js && node --test tests/ds-palette.test.mjs; git checkout -- app/ds-palette.js && node --test tests/ds-palette.test.mjs
  ```
  Перший прогін → FAIL «список: групи з заголовками (порожні пропущено)…»; другий → `# fail 0`.

---

## Завдання 7: вітрина — випадки оверлеїв і живий розділ

**Файли:**
- Замінити цілком: `tests/ds-gallery.test.mjs`, `app/ds-gallery.js`, `app/ds.html`
- Дописати: `tests/ds-css.test.mjs`

- [ ] **Крок 1: тест повноти.** Замініть `tests/ds-gallery.test.mjs` цілком (нове: сім будівників у `BUILDER_OF`, варіанти оверлеїв, заборона `title`, унікальні `id`):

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
  menuHTML: "menu", tipHTML: "tooltip", toastHTML: "toast", toastHostHTML: "toast", dialogHTML: "dialog",
  paletteHTML: "palette", paletteListHTML: "palette",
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

test("оверлеї: меню в станах, тултіп, тост (з дією, у ведучому), діалог (звичайний, небезпечний, широкий), палітра", () => {
  for (const s of ["rest", "hover", "focus"]) assert.ok(has("menu", "items", s), `menu ${s}`);
  for (const v of ["plain", "kbd"]) assert.ok(has("tooltip", v), `tooltip ${v}`);
  for (const v of ["plain", "action", "in host"]) assert.ok(has("toast", v), `toast ${v}`);
  for (const v of ["default", "danger", "wide"]) assert.ok(has("dialog", v), `dialog ${v}`);
  for (const v of ["results", "query", "empty"]) assert.ok(has("palette", v), `palette ${v}`);
});

test("жоден випадок не має `title` — тултіп і `title` разом дали б дві підказки", () => {
  assert.deepEqual(CASES.filter((c) => /\stitle="/.test(c.html)).map((c) => `${c.component}/${c.variant}`), []);
});

test("id у вітрині унікальні — поповери, діалоги й палітри шукаються за id", () => {
  const ids = CASES.flatMap((c) => [...c.html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
```

- [ ] **Крок 2: зразок охоронця CSS.** Допишіть у кінець `tests/ds-css.test.mjs` (через порожній рядок):

<!-- append: tests/ds-css.test.mjs -->
```js
test("зразки: правила всередині @starting-style і @media перевіряються так само", () => {
  assert.deepEqual(kinds("@starting-style{.ds-a:popover-open{transform:translateY(var(--_lift))}}"), ["move"]);
  assert.deepEqual(kinds("@media (prefers-reduced-motion:reduce){.ds-a{color:#000}}"), ["color"]);
  assert.deepEqual(kinds("@starting-style{.ds-a:popover-open{opacity:0;transform:translateY(calc(var(--_lift)*var(--ds-move)))}}"), []);
});
```

- [ ] **Крок 3: червоний.** `node --test tests/ds-gallery.test.mjs tests/ds-css.test.mjs` → FAIL у `ds-gallery`: «кожен будівник з app/ds-*.js має компонент у вітрині» (будівники оверлеїв без випадків) і «оверлеї: …»; `ds-css` — зелений (`# pass 4` у ньому).

- [ ] **Крок 4: вітрина.** Замініть `app/ds-gallery.js` цілком:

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
import { menuHTML, attachMenu } from "./ds-menu.js";
import { tipHTML, mountTooltips } from "./ds-tooltip.js";
import { toastHTML, toastHostHTML, showToast } from "./ds-toast.js";
import { dialogHTML, openDialog } from "./ds-dialog.js";
import { paletteHTML, attachPalette } from "./ds-palette.js";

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

/* ───── Оверлеї (партія 1b) ───── */
const MENU_ITEMS = [
  { type: "header", label: "Page" },
  { label: "Rename", icon: "pencil", kbd: "F2", attrs: 'data-value="rename"' },
  { label: "Duplicate", icon: "copy", kbd: "⌘D", attrs: 'data-value="duplicate"' },
  { type: "check", label: "Show grid", checked: true, attrs: 'data-value="grid"' },
  { type: "sep" },
  { label: "Publish", icon: "up", disabled: true, why: "Nothing changed since last publish" },
  { label: "Delete", icon: "trash", danger: true, attrs: 'data-value="delete"' },
];
const PAL_GROUPS = [
  { label: "Go to", items: [
    { id: "flow", label: "Flow", icon: "flow", kbd: "⌥1" },
    { id: "layout", label: "Layout", icon: "layout", kbd: "⌥2" },
    { id: "overview", label: "Overview", icon: "overview", kbd: "⌥3" },
  ] },
  { label: "Page", items: [
    { id: "rename", label: "Rename page", icon: "pencil" },
    { id: "duplicate", label: "Duplicate page", icon: "copy" },
    { id: "publish", label: "Publish", icon: "up", hint: "to Vercel" },
  ] },
];
const PAL_EMPTY = "No commands found";
/** Фільтр вітрини: підрядок без регістру (у застосунку — `filterActions` з `shell-palette.js`). */
const palFilter = (query, groups) => {
  const q = query.trim().toLowerCase();
  return q ? groups.map((g) => ({ ...g, items: g.items.filter((it) => it.label.toLowerCase().includes(q)) })) : groups;
};
/** Статичний показ у потоці сторінки: меню без `popover` (інакше його не видно), діалог відкритий немодально. */
const inline = (html) => html.replace(' popover="auto"', "");
const opened = (html) => html.replace("<dialog ", "<dialog open ");

function overlayCases() {
  const menu = (n) => inline(menuHTML({ id: `g-case-menu-${n}`, label: "Page actions", items: MENU_ITEMS }));
  const dialog = (n, opts) => opened(dialogHTML({ id: `g-case-dialog-${n}`, closeLabel: "Close", ...opts }));
  const palette = (n, query, groups) => paletteHTML({ id: `g-case-pal-${n}`, label: "Commands", placeholder: "Type a command or search…",
    query, groups, emptyText: PAL_EMPTY });
  const toast = toastHTML({ text: "Page deleted", action: "Undo", closeLabel: "Dismiss" });
  return [
    { component: "menu", variant: "items", state: "rest", html: menu(1) },
    { component: "menu", variant: "items", state: "hover", html: menu(2).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="hover"') },
    { component: "menu", variant: "items", state: "focus", html: menu(3).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "tooltip", variant: "plain", state: "rest", html: tipHTML({ text: "Inspect" }) },
    { component: "tooltip", variant: "kbd", state: "rest", html: tipHTML({ text: "Search", kbd: "⌘K" }) },
    { component: "toast", variant: "plain", state: "rest", html: toastHTML({ text: "Page published", closeLabel: "Dismiss" }) },
    { component: "toast", variant: "action", state: "rest", html: toast },
    { component: "toast", variant: "in host", state: "rest", html: toastHostHTML().replace("></div>", `>${toast}</div>`) },
    { component: "dialog", variant: "default", state: "rest", html: dialog(1, { title: "Rename page",
      bodyHTML: fieldHTML({ label: "Page name", value: "Budgets" }),
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Rename", kind: "primary", value: "rename" }] }) },
    { component: "dialog", variant: "danger", state: "rest", html: dialog(2, { title: "Delete page?",
      bodyHTML: "<p>“Budgets” and its 3 iterations will be deleted. This can’t be undone.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }] }) },
    { component: "dialog", variant: "wide", state: "rest", html: dialog(3, { title: "Publish", width: 560,
      bodyHTML: "<p>The page goes to Vercel with its current iteration. Comments stay private.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Publish", kind: "primary", value: "publish" }] }) },
    { component: "palette", variant: "results", state: "rest", html: palette(1, "", PAL_GROUPS) },
    { component: "palette", variant: "query", state: "rest", html: palette(2, "pa", palFilter("pa", PAL_GROUPS)) },
    { component: "palette", variant: "empty", state: "rest", html: palette(3, "zebra", palFilter("zebra", PAL_GROUPS)) },
  ];
}

export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases()]);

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

/** Живий розділ: меню, тултіпи, тости, діалог і палітра з настоящим фокусом і клавіатурою. */
function liveHTML() {
  return `<section id="live"><h2>Live</h2><p class="g-note">Real focus, keyboard and timing. Hover any icon button for a tooltip; ⌘K opens the palette.</p>`
    + `<div class="g-row">`
    + buttonHTML({ label: "Page actions", icon: "dots", kind: "line", attrs: 'id="g-menu-btn"' })
    + menuHTML({ id: "g-menu", label: "Page actions", items: MENU_ITEMS })
    + buttonHTML({ label: "Show toast", kind: "line", attrs: 'id="g-toast-btn"' })
    + buttonHTML({ label: "Toast with action", kind: "line", attrs: 'id="g-toast-act"' })
    + buttonHTML({ label: "Delete page…", kind: "danger", attrs: 'id="g-dialog-btn"' })
    + buttonHTML({ label: "Command palette", icon: "search", kind: "line", kbd: "⌘K", attrs: 'id="g-pal-btn"' })
    + buttonHTML({ label: "Inspect", icon: "inspect", iconOnly: true, kind: "ghost", kbd: "I", attrs: 'id="g-tip-btn"' })
    + `<span class="g-trunc" id="g-trunc" data-tip-overflow>Quarterly budget review — final numbers for the board</span>`
    + `</div><p class="g-out" id="g-out" aria-live="polite"></p>`
    + dialogHTML({ id: "g-dialog", title: "Delete page?", closeLabel: "Close",
      bodyHTML: "<p>“Budgets” and its 3 iterations will be deleted. This can’t be undone.</p>",
      actions: [{ label: "Cancel", value: "cancel" }, { label: "Delete", kind: "danger", value: "delete" }] })
    + dialogHTML({ id: "g-pal-dialog", label: "Command palette", width: 560,
      bodyHTML: paletteHTML({ id: "g-pal", label: "Commands", placeholder: "Type a command or search…", groups: PAL_GROUPS, emptyText: PAL_EMPTY }) })
    + toastHostHTML({ attrs: 'id="g-toasts"' })
    + "</section>";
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

/** Оживити оверлеї вітрини. Що сталося — пише в `#g-out` (його читає живий тест). */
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

/** Намалювати вітрину в `doc` і оживити її. `env` — середовище `motion.js` (`browserEnv()`), його `scale` міняє панель. */
export function renderGallery(doc, env) {
  const root = doc.getElementById("ds-gallery");
  const html = doc.documentElement;
  const state = { still: false };
  const genv = { ...env, matchMedia: (q) => (state.still && q.includes("reduced-motion") ? { matches: true } : env.matchMedia?.(q)) };
  root.innerHTML = SPRITE + toolbarHTML() + `<main class="g-main">${tokensHTML()}${componentsHTML()}${liveHTML()}</main>`;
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
  attachLive(doc, genv);
  ratios();
  return { cases: root.querySelectorAll("[data-case]").length };
}
```

Нове проти 1a: імпорти п'яти модулів; `MENU_ITEMS`, `PAL_GROUPS`, `palFilter`; `overlayCases()` (меню без `popover` і відкритий немодально діалог — щоб їх було видно в потоці сторінки); `liveHTML()` (живий розділ: меню, тости, діалог, палітра, тултіпи); `attachLive()` (пише результат у `#g-out` — його читає живий тест); `CASES` з `...overlayCases()`.

- [ ] **Крок 5: сторінка.** Замініть `app/ds.html` цілком:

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
  .g-main>section{padding:var(--ds-g-6);border-radius:var(--ds-r-3);background:var(--ds-bg-panel);box-shadow:inset 0 0 0 1px var(--ds-line-1)}
  .g-main>section>h2{margin:0 0 var(--ds-g-5);font-size:var(--ds-fs-5);line-height:var(--ds-lh-5);letter-spacing:var(--ds-tr-5);text-transform:capitalize}
  .g-main>section>h3{margin:var(--ds-g-6) 0 var(--ds-g-4);font-size:var(--ds-fs-2);color:var(--ds-fg-3);font-weight:var(--ds-fw-2)}
  code{font-family:var(--ds-mono);font-size:var(--ds-fs-1);color:var(--ds-fg-3)}
  .g-swatches,.g-row{display:flex;flex-wrap:wrap;gap:var(--ds-g-5)}
  .g-sw,.g-box{display:grid;gap:var(--ds-g-2);justify-items:start;min-width:120px}
  .g-chip{display:block;width:120px;height:40px;border-radius:var(--ds-r-2);box-shadow:inset 0 0 0 1px var(--ds-line-1)}
  .g-ratio{font-size:var(--ds-fs-1);color:var(--ds-fg-2)}
  .g-motion{display:grid;gap:var(--ds-g-4);justify-items:start}
  .g-track{position:relative;width:360px;height:24px;border-radius:var(--ds-r-full);background:var(--ds-bg-sunken)}
  .g-track code{position:absolute;left:calc(100% + 12px);top:4px;white-space:nowrap}
  .g-dot{position:absolute;top:4px;left:4px;width:16px;height:16px;border-radius:50%;background:var(--ds-accent)}
  .g-dot--end{transform:translateX(calc(336px * var(--ds-move)))}
  .g-grid{border-collapse:collapse}
  .g-grid th{padding:var(--ds-g-4) var(--ds-g-5) var(--ds-g-4) 0;text-align:left;font-weight:var(--ds-fw-2);color:var(--ds-fg-3);white-space:nowrap}
  .g-grid td{padding:var(--ds-g-4) var(--ds-g-5);vertical-align:top}
  .g-grid small{display:block;margin-top:var(--ds-g-2);font-size:var(--ds-fs-1);color:var(--ds-fg-4)}
  .g-cell{display:flex;align-items:center;min-height:var(--ds-h-4)}
  .g-cell>.ds-field{width:220px}
  .g-cell>.ds-dialog{position:static;width:var(--_w);margin:0}
  .g-cell>.ds-toasts{position:static}
  .g-cell>.ds-pal{width:480px;border-radius:var(--ds-r-3);background:var(--ds-bg-overlay);box-shadow:var(--ds-e-2),inset 0 0 0 1px var(--ds-line-1)}
  .g-note{margin:0 0 var(--ds-g-5);color:var(--ds-fg-3)}
  .g-trunc{align-self:center;display:inline-block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ds-fg-2)}
  .g-out{min-height:var(--ds-lh-3);margin:var(--ds-g-5) 0 0;color:var(--ds-fg-3)}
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

Нове проти 1a: стилі вітрини звужено до власних розділів (`.g-main>section>h2` — інакше заголовок діалогу всередині вітрини ставав великим і з великої літери); статичні діалог, ведучий тостів і палітра в комірках; `.g-note`, `.g-trunc`, `.g-out`.

- [ ] **Крок 6: зелений.** `node --test tests/ds-*.test.mjs tests/i18n-literals.test.mjs tests/icons.test.mjs tests/principle6.test.mjs` → `# fail 0` (лише `tests/ds-*.test.mjs` — 63: 45 тестів шару + 18 кроку 0).

- [ ] **Крок 7: подивитися очима.**
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  `http://127.0.0.1:8790/ds.html` у вбудованому браузері. Перевірте:
  - розділи Menu, Tooltip, Toast, Dialog, Palette: усі варіанти; заголовок діалогу — 15 px, не капіталізований;
  - Live → «Page actions»: меню під кнопкою або над нею, якщо знизу тісно; ↓ ↑ Home End, перша літера, Enter, Esc — фокус назад на кнопку; «Publish» вимкнений, причина видна;
  - наведення на іконку → тултіп через пів секунди, сусідня іконка — одразу; обрізаний рядок «Quarterly budget review…» показує повний текст;
  - «Show toast» / «Toast with action»: знизу по центру, під курсором не зникає, «Undo» пише «Toast: undo»;
  - «Delete page…»: модальний, Tab не тікає на сторінку, Esc → «Dialog: null»;
  - ⌘K: палітра, підсвітка їде за стрілками, фільтр, Enter → «Palette: …»;
  - простір 4 і «No movement» — оверлеї з'являються лише згасанням.

  Зупиніть сервер Ctrl+C.

- [ ] **Крок 8: коміт.**
  ```bash
  git add tests/ds-gallery.test.mjs tests/ds-css.test.mjs app/ds-gallery.js app/ds.html && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): вітрина — випадки меню, тултіпа, тоста, діалогу й палітри, живий розділ; охоронці повноти, title і id" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/ds-gallery.test.mjs tests/ds-css.test.mjs app/ds-gallery.js app/ds.html
  ```

- [ ] **Крок 9: свідки.**
  Однакові `id` у випадках:
  ```bash
  perl -pi -e 's/id: `g-case-menu-\$\{n\}`/id: "g-case-menu"/' app/ds-gallery.js && node --test tests/ds-gallery.test.mjs; git checkout -- app/ds-gallery.js && node --test tests/ds-gallery.test.mjs
  ```
  Перший прогін → FAIL «id у вітрині унікальні…» з `g-case-menu`; другий → `# fail 0`.

  Клас без правила:
  ```bash
  perl -ni -e 'print unless /^\.ds-pal__group\+\.ds-pal__group\{/' app/ds.css && node --test tests/ds-vocab.test.mjs; git checkout -- app/ds.css && node --test tests/ds-vocab.test.mjs
  ```
  Перший прогін → FAIL «кожен клас, який малюють будівники, має правило в ds.css» з `ds-pal__group`; другий → `# fail 0`.

---

## Завдання 8: живі перевірки оверлеїв

**Файли:**
- Створити: `tests/live/_ds-static.mjs`
- Замінити цілком: `tests/live/ds-gallery.test.mjs`

- [ ] **Крок 1: спільний сервер.** Створіть `tests/live/_ds-static.mjs` (його бере й еталон, завдання 9):

<!-- file: tests/live/_ds-static.mjs -->
```js
/**
 * Статичний сервер теки `app/` для живих тестів дизайн-системи (спека компонентів, 6–7): вітрина не ходить в `/api`,
 * тож ні `serve.py`, ні `~/.deai` не потрібні. Шлях за межі `app/` — 403.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "app");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };

/** Підняти сервер на `port` (127.0.0.1). Повертає `{ base, close }`. */
export async function serveApp(port) {
  const server = createServer(async (req, res) => {
    const file = path.normalize(path.join(APP, decodeURIComponent(new URL(req.url, "http://x").pathname)));
    if (!file.startsWith(APP + path.sep)) { res.writeHead(403).end(); return; }
    try {
      const body = await readFile(file);
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}
```

- [ ] **Крок 2: тест.** Замініть `tests/live/ds-gallery.test.mjs` цілком (перші вісім перевірок — з 1a, сервер тепер з `_ds-static.mjs`; далі шість нових):

<!-- file: tests/live/ds-gallery.test.mjs -->
```js
/**
 * Вітрина дизайн-системи Visual v2 у браузері (спека компонентів, 6–7): сторінка `app/ds.html` піднімається будь-яким
 * статичним сервером — тут `tests/live/_ds-static.mjs`, без `serve.py` і без `~/.deai`. Перевіряє: усі випадки намальовано, без
 * помилок у консолі; Inter справді завантажено; сегмент — клавіші APG і бігунок переїжджає; простір міняє акцент;
 * примус стану змінює вигляд; «менше руху» (системне і перемикач вітрини) обнуляє `--ds-move`. Партія 1b: меню, тултіп,
 * тост, діалог і палітра — клавіатура, фокус, час (підроблений годинник `page.clock`), «менше руху».
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { CASES } from "../../app/ds-gallery.js";

const PORT_BASE = 55100;

let server, browser, base;
test.before(async () => {
  server = await serveApp(await freePort(PORT_BASE));
  base = server.base;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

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

/* ───── Партія 1b: оверлеї ───── */

/** Сторінка з підробленим годинником, зупиненим після завантаження: таймери йдуть лише від `page.clock.runFor`. */
async function openPaused() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.clock.install();
  await page.goto(`${base}/ds.html`);
  await page.locator("#g-out").waitFor({ state: "attached" });
  await page.locator("#g-menu-btn").scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);   // справжня пауза: подія прокрутки ховає тултіп — нехай пройде до наведення
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 1000);
  return page;
}
const activeName = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a.querySelector?.(".ds-menu__label")?.firstChild?.textContent ?? a.id;
});
const isOpen = (page, id) => page.evaluate((x) => document.getElementById(x).matches(":popover-open, :modal"), id);

test("меню: APG — ↓ відкриває на першому, по колу, End, літера, вимкнений не виконується, Enter, ↑ на останньому, Esc повертає фокус", async () => {
  const { page, errors } = await open();
  const btn = page.locator("#g-menu-btn");
  const inMenu = () => page.waitForFunction(() => document.getElementById("g-menu").contains(document.activeElement));
  await btn.focus();
  await page.keyboard.press("ArrowDown");
  await inMenu();
  assert.equal(await btn.getAttribute("aria-expanded"), "true");
  assert.equal(await activeName(page), "Rename");
  const [m, t, vh] = await page.evaluate(() => [document.getElementById("g-menu").getBoundingClientRect().toJSON(),
    document.getElementById("g-menu-btn").getBoundingClientRect().toJSON(), innerHeight]);
  assert.ok(m.top >= 8 && m.bottom <= vh - 8, "меню в межах вікна");
  assert.ok(m.bottom <= t.top || m.top >= t.bottom, "меню не накриває кнопку");
  await page.keyboard.press("ArrowDown");
  assert.equal(await activeName(page), "Duplicate");
  await page.keyboard.press("End");
  assert.equal(await activeName(page), "Delete");
  await page.keyboard.press("ArrowDown");
  assert.equal(await activeName(page), "Rename", "по колу");
  await page.keyboard.press("p");
  assert.equal(await activeName(page), "Publish", "перша літера");
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(page, "g-menu"), true, "вимкнений пункт не виконується й меню не закриває");
  await page.keyboard.press("s");
  await page.keyboard.press("Enter");
  assert.equal(await isOpen(page, "g-menu"), false);
  assert.equal(await page.locator("#g-out").textContent(), "Menu: grid false");
  assert.equal(await page.locator('#g-menu [data-value="grid"]').getAttribute("aria-checked"), "false");
  assert.equal(await activeName(page), "g-menu-btn", "після вибору фокус — на кнопці");
  assert.equal(await btn.getAttribute("aria-expanded"), "false");
  await page.keyboard.press("ArrowUp");
  await inMenu();
  assert.equal(await activeName(page), "Delete", "↑ відкриває на останньому");
  await page.keyboard.press("Escape");
  assert.equal(await isOpen(page, "g-menu"), false);
  assert.equal(await activeName(page), "g-menu-btn", "Esc повертає фокус на кнопку");
  assert.deepEqual(errors, []);
  await page.close();
});

test("тултіп: перший показ через 500 мс, сусідній — одразу, «тепла» група 300 мс, Esc ховає, обрізана назва — повністю", async () => {
  const page = await openPaused();
  const tip = () => page.evaluate(() => {
    const el = document.querySelector(".ds-tip[popover]");
    return el.matches(":popover-open") ? el.textContent : null;
  });
  await page.locator("#g-tip-btn").hover();
  await page.clock.runFor(400);
  assert.equal(await tip(), null, "ще рано");
  await page.clock.runFor(150);
  assert.equal(await tip(), "InspectI");
  await page.locator("#g-trunc").hover();
  assert.equal(await tip(), "Quarterly budget review — final numbers for the board", "сусід — одразу, обрізаний текст — повністю");
  await page.mouse.move(5, 300);
  assert.equal(await tip(), null);
  await page.clock.runFor(200);
  await page.locator("#g-tip-btn").hover();
  assert.equal(await tip(), "InspectI", "через 200 мс група ще тепла");
  await page.keyboard.press("Escape");
  assert.equal(await tip(), null, "Esc ховає");
  await page.mouse.move(5, 300);
  await page.clock.runFor(400);
  await page.locator("#g-tip-btn").hover();
  assert.equal(await tip(), null, "через 400 мс група холодна — знову затримка");
  await page.clock.runFor(550);
  assert.equal(await tip(), "InspectI");
  await page.close();
});

test("тост: жива область role=status; живе 4 с, пауза під курсором; дія виконується й ховає; новий замінює старий", async () => {
  const page = await openPaused();
  const host = page.locator("#g-toasts");
  const toast = host.locator(".ds-toast");
  assert.equal(await host.getAttribute("role"), "status");
  await page.locator("#g-toast-btn").click();
  assert.equal(await toast.count(), 1);
  await page.clock.runFor(3500);
  assert.equal(await toast.count(), 1, "ще живий");
  await toast.hover();
  await page.clock.runFor(5000);
  await page.waitForTimeout(400);   // справжній час: якби тост зникав, його згасання (WAAPI) вже скінчилося б
  assert.equal(await toast.count(), 1, "пауза, поки курсор над тостом");
  await page.mouse.move(5, 5);
  await page.clock.runFor(600);
  await toast.waitFor({ state: "detached" });
  await page.locator("#g-toast-act").click();
  await host.locator('[data-ds-toast="action"]').click();
  await toast.waitFor({ state: "detached" });
  assert.equal(await page.locator("#g-out").textContent(), "Toast: undo");
  await page.locator("#g-toast-btn").click();
  await page.locator("#g-toast-act").click();
  assert.equal(await toast.count(), 1, "один на екрані");
  assert.equal(await host.locator(".ds-toast__text").textContent(), "Page deleted");
  await page.close();
});

test("діалог: модальний, фокус не тікає на сторінку, Esc → null і фокус назад; дія повертає своє значення", async () => {
  const { page, errors } = await open();
  const out = (text) => page.waitForFunction((x) => document.getElementById("g-out").textContent === x, text);
  await page.locator("#g-dialog-btn").click();
  await page.waitForFunction(() => document.getElementById("g-dialog").matches(":modal"));
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => {
      const a = document.activeElement;
      return a === document.body || document.getElementById("g-dialog").contains(a);
    }), true, "фокус не потрапляє на сторінку під діалогом");
  }
  await page.keyboard.press("Escape");
  await out("Dialog: null");
  assert.equal(await activeName(page), "g-dialog-btn", "фокус — назад ініціатору");
  await page.locator("#g-dialog-btn").click();
  await page.locator('#g-dialog [data-ds-value="delete"]').click();
  await out("Dialog: delete");
  assert.deepEqual(errors, []);
  await page.close();
});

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
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowUp");
  assert.equal((await state()).label, "Publish", "по колу вгору");
  await page.keyboard.type("dup");
  assert.equal(await page.locator("#g-pal-dialog [role=option]").count(), 1);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.getElementById("g-out").textContent === "Palette: duplicate");
  assert.equal(await isOpen(page, "g-pal-dialog"), false);
  await page.locator("#g-pal-btn").click();
  await modal();
  assert.equal(await page.locator("#g-pal-dialog .ds-pal__input").inputValue(), "", "знову відкривається з порожнім запитом");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("g-pal-dialog").open);
  assert.equal(await activeName(page), "g-pal-btn", "Esc — фокус назад");
  assert.deepEqual(errors, []);
  await page.close();
});

test("менше руху: меню з'являється без зсуву (лише згасання); у звичайному режимі — з'їжджає на 4 px", async () => {
  const shifts = async (opts) => {
    const { page } = await open(opts);
    await page.locator("#g-menu-btn").click();
    const t = await page.evaluate(() => document.getElementById("g-menu").getAnimations()
      .flatMap((a) => a.effect.getKeyframes()).map((k) => k.transform).filter((x) => x && x !== "none"));
    await page.close();
    return t;
  };
  assert.ok((await shifts()).some((x) => /-4px/.test(x)), "звичайний рух: є зсув");
  assert.deepEqual((await shifts({ reducedMotion: "reduce" })).filter((x) => !/^translateY\(0px\)$/.test(x)), [], "менше руху: зсуву немає");
});
```

Як працює час: `openPaused()` ставить підроблений годинник і зупиняє його після завантаження — таймери тултіпа й тоста йдуть лише від `page.clock.runFor`, тож перевірки 500 / 300 / 4000 мс не залежать від швидкості машини. Згасання (Web Animations) іде справжнім часом — тому перед перевіркою «тост живий під курсором» стоїть коротка справжня пауза: без неї тест не бачив тоста, що вже зникає (це показав свідок нижче).

- [ ] **Крок 3: прогін** (під замком) → `# pass 14`, `rc=0`. Потім `node --test tests/live-ports.test.mjs` → `# fail 0`.

- [ ] **Крок 4: коміт.**
  ```bash
  git add tests/live/_ds-static.mjs tests/live/ds-gallery.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): живі перевірки оверлеїв — APG меню, тултіп і тост на підробленому годиннику, модальний діалог, палітра, менше руху" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/_ds-static.mjs tests/live/ds-gallery.test.mjs
  ```

- [ ] **Крок 5: свідки** (кожен — прогін під замком, потім `git checkout` і знову зелений).
  `aria-expanded` не оновлюється:
  ```bash
  perl -pi -e 's/  menu\.addEventListener\("beforetoggle", onBefore\);\n//' app/ds-menu.js
  ```
  → FAIL лише тест 9 (меню); `git checkout -- app/ds-menu.js`.

  Тост не стає на паузу під курсором:
  ```bash
  perl -pi -e 's/hovered \|\| focused \? "pause" : "resume"/"resume"/' app/ds-toast.js
  ```
  → FAIL лише тест 11 (тост); `git checkout -- app/ds-toast.js`.

  Поява меню не множиться на `--ds-move`:
  ```bash
  perl -pi -e 's/translateY\(calc\(var\(--_lift\)\*var\(--ds-move\)\)\)/translateY(var(--_lift))/' app/ds.css
  ```
  → FAIL лише тест 14 («менше руху»); `git checkout -- app/ds.css`.

---

## Завдання 9: еталон вітрини

**Файли:**
- Створити: `tests/live/ds-ref.test.mjs`, `tests/_ds-ref/space-1.json`, `tests/_ds-ref/space-4.json`, `tests/_ds-ref/space-{1,4}/<компонент>.png` (12 знімків на простір)

- [ ] **Крок 1: тест.** Створіть `tests/live/ds-ref.test.mjs`:

<!-- file: tests/live/ds-ref.test.mjs -->
```js
/**
 * Еталон вітрини дизайн-системи (спека компонентів, 7): обчислені стилі ключових властивостей кожного випадку `CASES`
 * (JSON) і знімки кожного розділу компонента — у просторі 1 і просторі 4 (найтепліший відтінок). Будь-яка зміна
 * вигляду компонентів падає тут і показує, що саме змінилось. Свідома зміна — оновити еталон і закомітити його разом
 * із правкою:
 *   UPDATE_DS_REF=1 (разом зі звичайною командою живого тесту під замком)
 * Знімки порівнюються в самому браузері попіксельно з допуском (згладжування шрифту на межах), стилі — точно.
 * Це зародок тест-еталона всієї оболонки (базова спека, 6.2).
 */
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { CASES } from "../../app/ds-gallery.js";

const PORT_BASE = 55200;
const UPDATE = process.env.UPDATE_DS_REF === "1";
const REF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "_ds-ref");
const SPACES = ["space-1", "space-4"];
const PROPS = ["height", "padding", "border-radius", "background-color", "background-image", "color", "box-shadow",
  "outline", "font-family", "font-size", "font-weight", "line-height"];
/** Частка пікселів, що можуть відрізнятися (сума різниць каналів > 48) — лише згладжування, не зміна вигляду. */
const PIXEL_SLACK = 0.002;

const keyOf = (c) => `${c.component}/${c.variant}/${c.state}`;
let server, browser;
test.before(async () => {
  server = await serveApp(await freePort(PORT_BASE));
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

/** Вітрина в просторі `space`, усе домальовано: шрифт, поява оверлеїв, бігунки й підсвітки. */
async function gallery(space) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${server.base}/ds.html`);
  await page.waitForFunction((n) => document.querySelectorAll("[data-case]").length === n, CASES.length);
  await page.evaluate(async (s) => {
    document.documentElement.dataset.spaceColor = s;
    document.querySelector(".g-bar").style.position = "static";   // липка панель не накриває знімок розділу
    await document.fonts.ready;
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, space);
  return page;
}

/** Ключові обчислені стилі кореня кожного випадку. */
function styles(page) {
  return page.evaluate(({ props, keys }) => Object.fromEntries([...document.querySelectorAll("[data-case]")].map((cell) => {
    const cs = getComputedStyle(cell.firstElementChild);
    return [keys[Number(cell.dataset.case)], Object.fromEntries(props.map((p) => [p, cs.getPropertyValue(p)]))];
  })), { props: PROPS, keys: CASES.map(keyOf) });
}

/** Частка пікселів, що відрізняються між двома PNG (рахує сам браузер через canvas); різний розмір — 1. */
function pixelDiff(page, a, b) {
  return page.evaluate(async ([x, y]) => {
    const load = (b64) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = `data:image/png;base64,${b64}`; });
    const [p, q] = await Promise.all([load(x), load(y)]);
    if (p.width !== q.width || p.height !== q.height) return 1;
    const px = (im) => {
      const c = document.createElement("canvas");
      c.width = im.width; c.height = im.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      return g.getImageData(0, 0, im.width, im.height).data;
    };
    const [d1, d2] = [px(p), px(q)];
    let bad = 0;
    for (let i = 0; i < d1.length; i += 4) {
      if (Math.abs(d1[i] - d2[i]) + Math.abs(d1[i + 1] - d2[i + 1]) + Math.abs(d1[i + 2] - d2[i + 2]) > 48) bad += 1;
    }
    return bad / (d1.length / 4);
  }, [a.toString("base64"), b.toString("base64")]);
}

test("ключі випадків унікальні (інакше еталон стилів переплутає випадки)", () => {
  const keys = CASES.map(keyOf);
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
});

for (const space of SPACES) {
  test(`еталон ${space}: обчислені стилі кожного випадку і знімок кожного розділу`, async () => {
    const page = await gallery(space);
    const actual = await styles(page);
    const file = path.join(REF, `${space}.json`);
    const groups = [...new Set(CASES.map((c) => c.component))];
    if (UPDATE) {
      await mkdir(path.join(REF, space), { recursive: true });
      await writeFile(file, `${JSON.stringify(actual, null, 1)}\n`);
      for (const g of groups) await page.locator(`#c-${g}`).screenshot({ path: path.join(REF, space, `${g}.png`) });
      await page.close();
      return;
    }
    const ref = JSON.parse(await readFile(file, "utf8"));
    const changed = Object.keys({ ...ref, ...actual }).filter((k) => JSON.stringify(ref[k]) !== JSON.stringify(actual[k]))
      .map((k) => `${k}: ${PROPS.filter((p) => ref[k]?.[p] !== actual[k]?.[p]).join(", ") || "немає в еталоні"}`);
    assert.deepEqual(changed, [], "стилі розійшлися з еталоном — свідома зміна? UPDATE_DS_REF=1");
    const off = [];
    for (const g of groups) {
      const shot = await page.locator(`#c-${g}`).screenshot();
      const diff = await pixelDiff(page, shot, await readFile(path.join(REF, space, `${g}.png`)));
      if (diff > PIXEL_SLACK) off.push(`${g}: ${(diff * 100).toFixed(2)}%`);
    }
    assert.deepEqual(off, [], "знімки розійшлися з еталоном — свідома зміна? UPDATE_DS_REF=1");
    await page.close();
  });
}

test("еталони просторів відрізняються акцентом — інакше перемикання простору нічого не перевіряє", async () => {
  const [a, b] = await Promise.all(SPACES.map(async (s) => JSON.parse(await readFile(path.join(REF, `${s}.json`), "utf8"))));
  const key = "button/primary/rest";
  assert.ok(a[key] && b[key], `у еталоні немає ${key}`);
  assert.notEqual(a[key]["background-color"], b[key]["background-color"]);
});
```

- [ ] **Крок 2: червоний.** Звичайний прогін під замком (`tests/live/ds-ref.test.mjs`) → FAIL: `ENOENT … tests/_ds-ref/space-1.json` — еталону ще немає.

- [ ] **Крок 3: зняти еталон.** Той самий прогін з `UPDATE_DS_REF=1`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; UPDATE_DS_REF=1 HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/ds-ref.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  → `# pass 4`; з'явилися `tests/_ds-ref/space-1.json`, `space-4.json` (~38 КБ кожен) і по 12 PNG у `space-1/`, `space-4/` (усього ~760 КБ).

- [ ] **Крок 4: подивитися на еталон очима** — він стає правдою, з якою звірятимуться всі наступні зміни. Відкрийте кілька PNG (`button`, `menu`, `dialog`, `palette` в обох просторах): у просторі 4 акцент теплий (основна кнопка, кільце фокуса, позначки), у просторі 1 — шавлієвий; нічого не обрізано, жоден розділ не накрито панеллю.

- [ ] **Крок 5: звірка.** Звичайний прогін під замком → `# pass 4`, `rc=0`. Повторіть ще раз — знову `# pass 4` (еталон стабільний).

- [ ] **Крок 6: коміт.**
  ```bash
  git add tests/live/ds-ref.test.mjs tests/_ds-ref && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): еталон вітрини — обчислені стилі кожного випадку й знімки розділів у просторах 1 і 4 (UPDATE_DS_REF=1)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-ref.test.mjs tests/_ds-ref
  ```

- [ ] **Крок 7: свідок** (кнопка стала 36 замість 32):
  ```bash
  perl -pi -e 's/^\.ds-btn\{--_h:var\(--ds-ctl\);/.ds-btn{--_h:var(--ds-h-4);/' app/ds.css
  ```
  → прогін під замком: FAIL тести 2 і 3 з `button/default/rest: height` у переліку змін; `git checkout -- app/ds.css` → знову `# pass 4`.

---

## Завдання 10: повна перевірка і звіт

- [ ] **Крок 1:** `npm test` (python-частина довга — у фоні) → без падінь. 30.11 на копії гілки кроку 0 з файлами 1a і 1b: node — 2985 / 2985; python-охоронці, що читають `app/` (`test_css_tokens`, `test_no_integrations_flag`, `test_agent_guide_coverage`, `test_agents_md`, `test_claude_md`), — 255 / 255.
- [ ] **Крок 2:** обидва живі тести ще раз, кожен під замком: `ds-gallery` → `# pass 14`, `ds-ref` → `# pass 4`.
- [ ] **Крок 3:** `git status --short` → порожньо; дев'ять комітів завдань 1–9 поверх злиття з `docs/visual-v2-components`.
- [ ] **Крок 4: звіт контролеру:** коміти, числа тестів, знімки живих оверлеїв (відкрите меню, діалог, палітра з фільтром, тост із тултіпом) — для власника.

---

## Поза планом

- **Партія 2** (окремі спека-розділ 3.2 і план): рядок дерева, вкладки, панель, острівець, поля інспектора, картка коментаря.
- **Перехід** після Флоу (спека, 8): `tooltip.js` → `mountTooltips` з `data-tip-overflow` на назвах рядків; `popPlace` / `placeTip` → `place`; оверлеї `ask.js` → `dialogHTML` (API `ask*` лишається); розмітка `shell-palette.js` → `paletteHTML` / `paletteListHTML` (дані й `filterActions` лишаються там).

## Самоперевірка плану (30.11)

**Покриття спеки.**

| Спека | Де |
|---|---|
| 2.1 `ds-place.js` — одна функція розміщення | завдання 1 |
| 3.1 меню: `popover="auto"`, мін. 240, радіус 10 / падінг 4 → пункти 32 / 6, `e-2`; пункт, позначка, заголовок, розділювач, небезпечний, вимкнений із причиною | завдання 2 |
| 3.1 тултіп: 28, `overlay`, текст 12 + клавіша; звичайний, з клавішею, обрізана назва | завдання 3 |
| 3.1 тост: 40, пігулка, `raised` + `e-2`, знизу по центру; з дією / без; один на екрані | завдання 4 |
| 3.1 діалог: нативний, 440 / 560, радіус 10, `e-3`; звичайний, небезпечний | завдання 5 |
| 3.1 палітра: запит 52, рядки 36, підсвітка FLIP; порожній запит, результати, нічого не знайдено | завдання 6 |
| 4 меню APG (Enter / Space / ↓ / ↑, по колу, Home / End, літера, Esc і Tab, фокус назад, вимкнений фокусується) | `menuKey` / `triggerKey` (2), живий тест 9 (8) |
| 4 тултіп 500 / 300, ховається на pointerdown / Esc / прокрутці, ніколи з `title` | `tipDelay` (3), живий тест 10, охоронець `title` (7) |
| 4 палітра: фокус у полі, ↑ ↓, Enter, Esc повертає фокус | 6, живий тест 13 |
| 4 діалог: пастка фокуса, Esc, фокус ініціатору | 5, живий тест 12 |
| 4 тост: `role="status"`, 4 с, пауза під курсором, дія з клавіатури (кнопка) | 4, живий тест 11 |
| 5 рух оверлеїв: поява / зникнення, `allow-discrete`, зсув × `--ds-move` | розділи `ds.css` 2–6, живий тест 14 |
| 6 вітрина: кожен компонент у станах + живий екземпляр | завдання 7 |
| 7 живий `ds-gallery` (меню, палітра, Esc, тултіп, `showModal`, тост, менше руху) і `ds-ref` (стилі JSON + знімки, простори 1 і 4, `UPDATE_DS_REF=1`) | завдання 8, 9 |

**Знайдено під час перевірки коду плану** (і вже враховано вище): `aria-expanded` меню відставав від стану на одну задачу (тепер `beforetoggle`); зайве «відновлення» тоста перезапускало таймер на повний залишок (перевірка `next === clock`); стилі заголовків вітрини протікали в діалог (селектори звужено); охоронець словника знайшов два класи без правил (`ds-tip__text`, `ds-pal__group` — отримали правила обрізання тексту й відступу між групами); перевірка паузи тоста спершу не червоніла на зламаному коді — додано справжню паузу, свідок тепер ловить.

**Як перевірено:** код кожного блоку плану зібрано з плану поверх стану 1a в чисту копію гілки кроку 0 і прогнано: тести шару — 45 / 45 (з тестами кроку 0 — 63 / 63), живий `ds-gallery` — 14 / 14 (тричі), `ds-ref` — 4 / 4 (двічі після зняття), повний node-набір — 2985 / 2985; кожен свідок дає описаний червоний.
