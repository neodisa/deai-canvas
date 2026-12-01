# Visual v2 — палітра Neutral + Mono: токени ДС і проміжна нейтралізація старої оболонки

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** рішення власника 01.12.2026 (спека основи `docs/superpowers/specs/2026-11-27-visual-v2-design.md`, 4.4 «Перегляд 01.12.2026» і 10, п. 8) одним узгодженим кроком у двох файлах: у дизайн-системі (`app/tokens.css`) — сірі без тону й акцент Mono, у старій оболонці (`app/styles.css`) — те саме проміжно, до міграції зон. На будь-якому просторі вікно сіре; колір простору лишається тільки в маркері.

**Архітектура:** формули не міняються — міняються входи. ДС: `--ds-base-c:0` гасить хрому сірих і сцени (літерали хроми сцени стають частками `--ds-base-c`), акцент Mono виводиться з бази (входи `--ds-acc-h`, `--ds-acc-c` зникають), простір фарбує лише `--ds-marker`. Стара оболонка: множник `--sp-k` = 0 у кожному рядку таблиці просторів (формули `--s0…--s4`, `--hi…--lo`, `--sel*` ті самі, тож охоронці форми не міняються), новий `--sp-mark` несе колір простору в крапку мініатюри; шкала `--g*` і тоновані літерали `rgba(…)` — сірі тієї ж світлоти OKLab (кількість літералів та сама — храповик не перезнімається). Тонування повертається одним числом.

**Стек:** CSS (`oklch`, `calc`, `color-mix`), `node --test`, Playwright (chromium).

**Передумова:** база — інтеграційна гілка `feat/visual-v2-int` на `aeb716b`. Новіший коміт теж годиться, якщо `git diff --stat aeb716b HEAD -- app/tokens.css app/styles.css app/index.html app/manifest.webmanifest app/pwa tests/ds-tokens.test.mjs tests/css-guards.test.mjs tests/pwa.test.mjs tests/_ds-ratchet.json tests/live/ds-gallery.test.mjs tests/live/settings-nav.test.mjs tests/live/ds-ref.test.mjs tests/_ds-ref` порожній. Якщо ні (наприклад, черга виправлень зачепила `styles.css`) — блоки «Знайти» все одно мусять знайтися рівно раз (правило нижче), а числа тестів можуть відрізнятися: звіряйте «падінь немає». На `aeb716b`: `node --test tests/ds-tokens.test.mjs` → `# pass 16`, `tests/css-guards.test.mjs` → `# pass 44`, `tests/pwa.test.mjs` → `# pass 35`, `tests/ds-ratchet.test.mjs` → `# pass 4`; живі `ds-gallery` → 14, `ds-ref` → 4, `settings-nav` → 8 з 9 (тест 10 «Оновлення» червоний і без цього плану — див. «Поза планом»).

---

## Спільні правила

Ті самі, що в планах компонентів, — коротко:

- **Гілка** — нова гілка від `feat/visual-v2-int` (передумова вище). План лежить на `docs/visual-v2-components`; підтягніть його злиттям (лише файли документів, конфліктів немає):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/visual-v2-components
  ```
  У `feat/visual-v2-int` гілку вливає сесія-контролер Флоу.
- **Чиї файли.** `app/tokens.css` і тести ДС — сесії Visual v2. `app/styles.css` і `app/index.html` — файли контролера Флоу: правки нижче — рівно ті, що він погодив цим планом, і більше нічого. Правити лише файли з карти нижче; жодної правки `app/app.js`, `app/i18n.js`, `app/island.js`, `app/shell-palette.js`, `app/ds-*.js`, `app/ds.css`, `app/agent-mark.js`, коментатора, `serve.py`.
- **Правка наявного файлу** — блоком «Знайти / Замінити на»: текст «Знайти» трапляється у файлі рівно один раз, замініть його дослівно. Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте. Кілька блоків поспіль для одного файлу застосовуйте по черзі, згори вниз. «Створити» — новий файл рівно з блоку.
- **Коміт:** `git add <шляхи> && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>`. Ніколи `git add -A`, ніколи `git push`; після коміту `git status --short` порожній.
- **Живий тест** — під спільним замком, по одному файлу, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
- **Порядок живих:** `ds-ref` — лише в завданні 4: після завдання 1 еталон червоний за задумом (токени вже інші, знімки ще старі).
- **Не чіпати:** порт 8765, порт 4317, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/.gitconfig`; ніяких `pkill` / `killall` за шаблоном.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений.
- **Тексти:** коментарі й назви тестів українською. Публічний репозиторій — без імен, хостів, абсолютних шляхів.

## Що міняється

### `app/tokens.css` — дизайн-система

| Токен | Було | Стало |
|---|---|---|
| `--ds-base-c` | `.005` (шепіт шавлії) | `0` — сірі без тону; тон повертається цим одним числом |
| `--ds-acc-h`, `--ds-acc-c` | `var(--ds-space-h)`, `var(--ds-space-c)` | прибрано: акцент від простору не залежить |
| `--ds-accent` | `oklch(.82 acc-c acc-h)` — колір простору | `oklch(.93 base-c×.6 base-h)` — світло-сіра основна кнопка |
| `--ds-accent-hover` | `oklch(.865 acc-c×.9 acc-h)` | `oklch(.985 base-c×.4 base-h)` |
| `--ds-on-accent` | `oklch(.17 acc-c×.4 acc-h)` | `oklch(.17 base-c×.6 base-h)` — 15,6:1 на акценті, 18,3:1 на ховері |
| `--ds-accent-text` | `oklch(.84 acc-c×1.05 acc-h)` | `var(--ds-fg-1)` |
| `--ds-selected` | акцент 15 % | `fg-1` 11 % — сіре чорнило |
| `--ds-focus` | `oklch(.80 acc-c×1.2+.02 acc-h)` | `oklch(.80 base-c×.8 base-h)` — світло-сірий |
| сцена: `--ds-stage`, `-dot`, `-fg-1`, `-fg-2` (світла), `--ds-stage`, `-fg-1`, `-fg-2`, `-raised` (темна) | хрома-літерали `.002`…`.006` | частки `--ds-base-c` (`×.4…×1.2`) — з Neutral нуль |
| `--ds-marker` | без змін | єдине місце кольору простору |

### `app/styles.css` — стара оболонка, проміжно до міграції зон

Нові сірі — тієї ж світлоти OKLab, що й старі, з хромою 0 (`L` і `C` старого кольору — у дужках).

| Місце | Було | Стало | Чому |
|---|---|---|---|
| `--sp-k` у `:root` і в кожному `:root[data-space-color="space-N"]`, `.sw[data-val]` | `1`, `1.35`, `1.35`, `1.3`, `1.35`, `1.35` | `0` усюди | вікно без тону: `--s0…--s4`, `--line2`, `--hi…--lo`, `--sel`, `--sel-hover`, `--sel-text` — сірі тієї ж світлоти; `--sp-h` лишається (охоронець відтінків) |
| `--sp-mark` (новий, ті самі рядки) | — | `var(--space-N)` | колір простору — лише маркер |
| `.sw-bar::after` (крапка мініатюри в «Налаштуваннях») | `background:var(--sel)` | `background:var(--sp-mark)` | `--sel` став сірим; мініатюра має показувати колір простору |
| `--g50` | `#F3F8F5` (L .975, C .007) | `#F6F6F6` | найсвітліші фони світлого контенту, штрихування (17 вживань) |
| `--g100` | `#E8EFEB` (L .946, C .009) | `#EDEDED` | `--bg`: сцена, картки «Огляду» (15) |
| `--g200` | `#D4DBD7` (L .885, C .009) | `#D9D9D9` | `--border` (6) |
| `--g300` | `#B7C0BB` (L .799, C .012) | `#BDBDBD` | пунктирні рамки, підкреслення, декор (8; ще `first-run.js`) |
| `--g400` | `#969F9A` (L .694, C .013) | `#9C9C9C` | приглушений текст і рамки (5); логотип більше не бере його — рядок нижче |
| `--g450` | `#89928D` (L .651, C .013) | `#8F8F8F` | сходинка шкали (0 вживань — для повноти) |
| `--g500` | `#7E8782` (L .614, C .013) | `#848484` | текст, фон і рамка (3) |
| `--g600` | `#5D6661` (L .501, C .014) | `#636363` | `--muted` (1) |
| `--g700` | `#3D4641` (L .384, C .014) | `#434343` | темний текст, фон і рамки на світлому (5) |
| `--g750` | `#2F3833` (L .331, C .015) | `#353535` | сходинка шкали (0) |
| `--g800` | `#252E29` (L .291, C .015) | `#2B2B2B` | темний текст на світлому (4) |
| `--g850` | `#1D2521` (L .255, C .014) | `#232323` | сходинка шкали (0) |
| `--g900` | `#151D19` (L .221, C .014) | `#1B1B1B` | `--text`, `--onwhite` (19) |
| `--g950` | `#0D1511` (L .186, C .015) | `#131313` | тіні (`color-mix`) і `--fv-amber` у Флоу (5) |
| `--logo` | `var(--g400)` | `#969F9A` | логотип лишається шавлієвим — бренд; той самий літерал, що `PALETTE.frame` значків |
| `--sel-ink` (виділення поверх світлого контенту; `--accent` діалогів) | `#2F6B52` (L .480, C .075) | `#2B2B2B` | Mono: виділення — чорнило; сіра тієї ж світлоти (`#5E5E5E`) читалась би як вимкнене |
| `.island` (перше правило; друге — `background:var(--s1)` — і так стає сірим) | `rgba(26,35,30,.92)` | `rgba(32,32,32,.92)` | та сама світлота (L .246) |
| `.cv-ask-scrim` | `rgba(13,21,17,.55)` | `rgba(19,19,19,.55)` | підкладка питання (L .186) |
| `.scrim` (⌘K) | `rgba(13,21,17,.62)` | `rgba(19,19,19,.62)` | підкладка палітри (L .186) |
| тінь `body.vp-fixed .cv-frame` | `rgba(21,29,25,.13)` | `rgba(27,27,27,.13)` | тінь кадру (L .221) |
| `.cv-flow-problems` (плашка скарг Флоу) | `rgba(26,35,30,.9)` | `rgba(32,32,32,.9)` | плашка на полотні |
| `.cv-zoom`, `.cv-canvas-hint` | `rgba(26,35,30,.82)` | `rgba(32,32,32,.82)` | масштаб і підказка на полотні |
| `.cv-zoom:hover` | `rgba(26,35,30,.95)` | `rgba(32,32,32,.95)` | ховер масштабу |
| `--acc-hi` (Флоу: підсвічений шлях) | `#1c8a58` (L .562, C .123) | `#2b2b2b` | Mono: наголос — чорнило; сіра тієї ж світлоти (`#757575`) злилася б з головним шляхом `#6a6a6a` |
| `--edge` (Флоу: головний шлях) | `#4f7363` (L .523, C .048) | `#6a6a6a` | та сама світлота |
| `--edge-line` (Флоу: звичайне ребро) | `#a3aea8` (L .740, C .015) | `#ababab` | та сама світлота |
| `--chip-border` (Флоу: рамка чипа) | `#cfd6d2` (L .870, C .009) | `#d4d4d4` | та сама світлота |

Не міняються: `--ok`, `--open`, `--bad`, `--pick`, `--space-1…6`, пін коментаря — це статуси, виділення на полотні, кольори просторів і коментарі (колір щось означає).

### PWA і колір вікна браузера

| Місце | Було | Стало | Чому |
|---|---|---|---|
| `app/index.html` `<meta name="theme-color">` | `#29332E` | `#303030` | `--s1` нейтралі (L .310); застосунок і далі переписує мету обчисленим `--s0` (`paintSpaceColor`) |
| `app/manifest.webmanifest` `theme_color`, `background_color` | `#29332E` | `#303030` | тест `pwa`: колір теми = `--s1` ±2 на канал |
| `app/pwa/icon-spec.mjs` `PALETTE.bg` | `#29332E` | `#303030` | фон значків = `--s1`; рамка лишається шавлієвою `#969F9A` (= `--logo`) |
| `app/pwa/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | — | перегенеровано `make-icons.mjs` | новий фон |

### Тести

| Файл | Що |
|---|---|
| `tests/ds-tokens.test.mjs` | шкали: `--ds-base-c` = `0`, без входів акценту; «генератор залежить від простору» — тепер через маркер; новий тест «Neutral + Mono»: сірі, акцент, фокус і сцена без хроми й однакові в кожному просторі, маркер кольоровий, `--ds-selected` — сіре чорнило |
| `tests/live/ds-gallery.test.mjs` | «простір 4 міняє акцент» → «простір 4 міняє маркер вікна, а основну кнопку — ні» |
| `tests/css-guards.test.mjs` (розділ Е) | «space-1 дає колишні hex ±2» → «нейтраль»: у кожному space-N сірі без тону (канали рівні ±1), яскравість ±6 % від колишніх hex, `--sp-mark:var(--space-N)` і крапка мініатюри на ньому |
| `tests/pwa.test.mjs` | лише назва й коментар (перевірки ті самі: колір теми = `--s1`, фон значків = `PALETTE.bg`) |
| `tests/live/settings-nav.test.mjs` (сценарій 8) | колір простору — лише маркер: вікно сіре й однакове на кожному просторі (порівнюємо пікселі, а не рядки — `oklch(… 0 300)` несе відтінок і при нульовій хромі), `--sp-mark` фіолетовий / бірюзовий, мета `theme-color` не міняється |
| `tests/live/palette-neutral.test.mjs` (новий) | живе: застосунок на просторі 1 — сцена, панель шарів, смуга, межа під смугою, обрана кнопка, острівець без тону (хрома OKLab < 0,004), `--sp-mark` кольоровий; вітрина — основна кнопка й панель без тону, маркер вкладки кольоровий |
| `tests/live/ds-ref.test.mjs`, `tests/_ds-ref/*` | еталон перезнято окремим комітом; «простори відрізняються акцентом» → «еталони двох просторів однакові» |
| `tests/_ds-ratchet.json` | **без змін**: кількість літералів кольору та сама |

## Карта файлів

| Файл | Завдання |
|---|---|
| `app/tokens.css`, `tests/ds-tokens.test.mjs`, `tests/live/ds-gallery.test.mjs` | 1 |
| `app/styles.css`, `app/index.html`, `app/manifest.webmanifest`, `app/pwa/icon-spec.mjs`, `app/pwa/make-icons.mjs`, `app/pwa/*.png`, `tests/css-guards.test.mjs`, `tests/pwa.test.mjs`, `tests/live/settings-nav.test.mjs` | 2 |
| `tests/live/palette-neutral.test.mjs` (новий) | 3 |
| `tests/live/ds-ref.test.mjs`, `tests/_ds-ref/*` | 4 |

Порти нового живого файлу — смуга `58700` (застосунок) і `58750` (вітрина); інші живі файли цієї смуги не беруть.

---

## Завдання 1: токени ДС — Neutral + Mono

**Файли:**
- Змінити: `tests/ds-tokens.test.mjs`, `tests/live/ds-gallery.test.mjs`, `app/tokens.css`

- [ ] **Крок 0: передумова.** `node --test tests/ds-tokens.test.mjs` → `# pass 16`.

- [ ] **Крок 1: тест токенів.** У `tests/ds-tokens.test.mjs`:

<!-- replace: tests/ds-tokens.test.mjs -->
Знайти:
```js
    "--ds-acc-h": "var(--ds-space-h)", "--ds-acc-c": "var(--ds-space-c)",
```
Замінити на:
```js
    "--ds-base-c": "0",
```

<!-- replace: tests/ds-tokens.test.mjs -->
Знайти:
```js
  assert.notDeepEqual(dsTheme(TOKENS, { space: 1 }).rgb("--ds-accent"), dsTheme(TOKENS, { space: 2 }).rgb("--ds-accent"));
  assert.notDeepEqual(dsTheme(TOKENS, { contrast: 0 }).rgb("--ds-fg-3"), dsTheme(TOKENS, { contrast: 1 }).rgb("--ds-fg-3"));
  assert.notDeepEqual(dsTheme(TOKENS).rgb("--ds-stage"), dsTheme(TOKENS, { scene: "dark" }).rgb("--ds-stage"));
```
Замінити на:
```js
  assert.notDeepEqual(dsTheme(TOKENS, { space: 1 }).rgb("--ds-marker"), dsTheme(TOKENS, { space: 2 }).rgb("--ds-marker"));
  assert.notDeepEqual(dsTheme(TOKENS, { contrast: 0 }).rgb("--ds-fg-3"), dsTheme(TOKENS, { contrast: 1 }).rgb("--ds-fg-3"));
  assert.notDeepEqual(dsTheme(TOKENS).rgb("--ds-stage"), dsTheme(TOKENS, { scene: "dark" }).rgb("--ds-stage"));
});

test("Neutral + Mono (рішення власника 01.12.2026): сірі, акцент, фокус і сцена без хроми й однакові в кожному просторі; колір простору — лише маркер", () => {
  const GREY = ["--ds-bg-base", "--ds-bg-panel", "--ds-bg-raised", "--ds-bg-overlay", "--ds-bg-sunken",
    "--ds-fg-1", "--ds-fg-2", "--ds-fg-3", "--ds-fg-4",
    "--ds-accent", "--ds-accent-hover", "--ds-on-accent", "--ds-accent-text", "--ds-focus"];
  const STAGE = ["--ds-stage", "--ds-stage-fg-1", "--ds-stage-fg-2", "--ds-stage-raised"];
  const one = dsTheme(TOKENS, { space: 1 });
  const bad = [];
  for (const space of SPACES) for (const c of LEVELS) {
    const t = dsTheme(TOKENS, { space, contrast: c });
    for (const name of GREY) {
      const lch = t.lch(name);
      if (!lch || lch[1] !== 0) bad.push(`простір ${space}, контраст ${c}: ${name} = ${t.value(name)}`);
    }
    if (c === 0.5) for (const name of GREY) {
      if (String(t.rgb(name)) !== String(one.rgb(name))) bad.push(`простір ${space}: ${name} залежить від простору`);
    }
    const marker = t.lch("--ds-marker");
    if (!(marker[1] > 0.05)) bad.push(`простір ${space}: маркер без кольору (хрома ${marker[1]})`);
  }
  for (const scene of ["light", "dark"]) for (const name of STAGE) {
    const lch = dsTheme(TOKENS, { scene }).lch(name);
    if (!lch || lch[1] !== 0) bad.push(`сцена ${scene}: ${name} має хрому`);
  }
  assert.deepEqual(bad, []);
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  assert.equal(root.get("--ds-selected"), "color-mix(in oklch,var(--ds-fg-1) 11%,transparent)", "виділення — сіре чорнило, а не колір простору");
```

- [ ] **Крок 2: червоний.** `node --test tests/ds-tokens.test.mjs` → `# pass 15`, `# fail 2`: «шкали — ті, що в спеці…» (`--ds-base-c`: `'.005' !== '0'`) і «Neutral + Mono…» (перелік токенів із хромою; перший — `простір 1, контраст 0: --ds-bg-base = oklch(calc(.162 - .02*0) .005 162)`).

- [ ] **Крок 3: живий тест вітрини.** У `tests/live/ds-gallery.test.mjs`:

<!-- replace: tests/live/ds-gallery.test.mjs -->
Знайти:
```js
 * помилок у консолі; Inter справді завантажено; сегмент — клавіші APG і бігунок переїжджає; простір міняє акцент;
```
Замінити на:
```js
 * помилок у консолі; Inter справді завантажено; сегмент — клавіші APG і бігунок переїжджає; простір міняє лише маркер;
```

<!-- replace: tests/live/ds-gallery.test.mjs -->
Знайти:
```js
test("простір 4 міняє акцент основної кнопки", async () => {
  const { page } = await open();
  const primary = page.locator("[data-case] .ds-btn--primary").first();
  const bg = () => primary.evaluate((el) => getComputedStyle(el).backgroundColor);
  const first = await bg();
  await page.locator('#g-space [data-value="space-4"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-4");
  assert.notEqual(await bg(), first);
```
Замінити на:
```js
test("простір 4 міняє маркер вікна, а основну кнопку — ні (акцент Mono, рішення власника 01.12.2026)", async () => {
  const { page } = await open();
  const primary = () => page.locator("[data-case] .ds-btn--primary").first().evaluate((el) => getComputedStyle(el).backgroundColor);
  const marker = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ds-marker").trim());
  const [p1, m1] = [await primary(), await marker()];
  await page.locator('#g-space [data-value="space-4"]').click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-4");
  assert.equal(await primary(), p1, "акцент від простору не залежить");
  assert.notEqual(await marker(), m1, "маркер — колір простору");
```

- [ ] **Крок 4: червоний живий.** `ds-gallery` (команда живого тесту) → `# pass 13`, `# fail 1` — тест 5 «простір 4 міняє маркер вікна, а основну кнопку — ні…»: «акцент від простору не залежить», `'oklch(0.82 0.08 30)'` проти `'oklch(0.82 0.05 162)'`.

- [ ] **Крок 5: токени.** У `app/tokens.css`:

<!-- replace: app/tokens.css -->
Знайти:
```css
  /* входи генератора: нейтраль із шепотом шавлії логотипа; контраст 0…1 (1 — висококонтрастна, налаштування пізніше) */
  --ds-base-h:162;--ds-base-c:.005;
  --ds-contrast:.5;
  /* колір простору — лише відтінок і хрома; світлоту дає генератор. Акцент = колір простору (рішення 27.11.2026) */
  --ds-space-h:162;--ds-space-c:.05;
  --ds-acc-h:var(--ds-space-h);--ds-acc-c:var(--ds-space-c);
```
Замінити на:
```css
  /* входи генератора: сірі без хроми (рішення власника 01.12.2026, «Neutral»; тон лишається входом — тонування
     повертається одним числом `--ds-base-c`); контраст 0…1 (1 — висококонтрастна, налаштування пізніше) */
  --ds-base-h:162;--ds-base-c:0;
  --ds-contrast:.5;
  /* колір простору — лише відтінок і хрома; світлоту дає генератор. Фарбує тільки маркер: акцент — Mono, від простору
     не залежить (рішення власника 01.12.2026; з 27.11 до того акцентом був колір простору) */
  --ds-space-h:162;--ds-space-c:.05;
```

<!-- replace: app/tokens.css -->
Знайти:
```css
  /* акцент: основна дія, виділення, фокус — і більше нічого */
  --ds-accent:oklch(.82 var(--ds-acc-c) var(--ds-acc-h));
  --ds-accent-hover:oklch(.865 calc(var(--ds-acc-c)*.9) var(--ds-acc-h));
  --ds-on-accent:oklch(.17 calc(var(--ds-acc-c)*.4) var(--ds-acc-h));
  --ds-accent-text:oklch(.84 calc(var(--ds-acc-c)*1.05) var(--ds-acc-h));
  --ds-selected:color-mix(in oklch,var(--ds-accent) 15%,transparent);
  --ds-focus:oklch(.80 calc(var(--ds-acc-c)*1.2 + .02) var(--ds-acc-h));
```
Замінити на:
```css
  /* акцент Mono: основна дія — світло-сіра з темним текстом, виділення — сіре чорнило, фокус — світло-сірий. Колір
     на екрані завжди щось означає: фіолетовий — коментарі, синій — виділення на полотні, зелений, бурштин і червоний —
     статус, колір простору — де ти (маркер) */
  --ds-accent:oklch(.93 calc(var(--ds-base-c)*.6) var(--ds-base-h));
  --ds-accent-hover:oklch(.985 calc(var(--ds-base-c)*.4) var(--ds-base-h));
  --ds-on-accent:oklch(.17 calc(var(--ds-base-c)*.6) var(--ds-base-h));
  --ds-accent-text:var(--ds-fg-1);
  --ds-selected:color-mix(in oklch,var(--ds-fg-1) 11%,transparent);
  --ds-focus:oklch(.80 calc(var(--ds-base-c)*.8) var(--ds-base-h));
```

<!-- replace: app/tokens.css -->
Знайти:
```css
  /* сцена під макетами: світла за замовчуванням (рішення 27.11.2026), темна — `data-scene="dark"` */
  --ds-stage:oklch(.955 .003 var(--ds-base-h));--ds-stage-dot:oklch(.86 .004 var(--ds-base-h));
  --ds-stage-fg-1:oklch(.27 .006 var(--ds-base-h));--ds-stage-fg-2:oklch(.47 .006 var(--ds-base-h));
  --ds-stage-raised:oklch(1 0 0);--ds-stage-line:oklch(0 0 0/.13);
}
:root[data-scene="dark"]{
  --ds-stage:oklch(.172 .002 var(--ds-base-h));--ds-stage-dot:color-mix(in oklch,var(--ds-fg-1) 9%,transparent);
  --ds-stage-fg-1:oklch(.93 .003 var(--ds-base-h));--ds-stage-fg-2:oklch(.70 .004 var(--ds-base-h));
  --ds-stage-raised:oklch(.27 .004 var(--ds-base-h));--ds-stage-line:oklch(1 0 0/.14);
```
Замінити на:
```css
  /* сцена під макетами: світла за замовчуванням (рішення 27.11.2026), темна — `data-scene="dark"`; хрома — частка
     `--ds-base-c`, як у сірих оболонки (з Neutral — нуль) */
  --ds-stage:oklch(.955 calc(var(--ds-base-c)*.6) var(--ds-base-h));--ds-stage-dot:oklch(.86 calc(var(--ds-base-c)*.8) var(--ds-base-h));
  --ds-stage-fg-1:oklch(.27 calc(var(--ds-base-c)*1.2) var(--ds-base-h));--ds-stage-fg-2:oklch(.47 calc(var(--ds-base-c)*1.2) var(--ds-base-h));
  --ds-stage-raised:oklch(1 0 0);--ds-stage-line:oklch(0 0 0/.13);
}
:root[data-scene="dark"]{
  --ds-stage:oklch(.172 calc(var(--ds-base-c)*.4) var(--ds-base-h));--ds-stage-dot:color-mix(in oklch,var(--ds-fg-1) 9%,transparent);
  --ds-stage-fg-1:oklch(.93 calc(var(--ds-base-c)*.6) var(--ds-base-h));--ds-stage-fg-2:oklch(.70 calc(var(--ds-base-c)*.8) var(--ds-base-h));
  --ds-stage-raised:oklch(.27 calc(var(--ds-base-c)*.8) var(--ds-base-h));--ds-stage-line:oklch(1 0 0/.14);
```

- [ ] **Крок 6: зелений.** `node --test tests/ds-tokens.test.mjs` → `# pass 17`; `node --test tests/ds-*.test.mjs` → `# pass 109`; живий `ds-gallery` → `# pass 14`.

- [ ] **Крок 7: коміт.**
  ```bash
  git add app/tokens.css tests/ds-tokens.test.mjs tests/live/ds-gallery.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(visual-v2): палітра Neutral + Mono у токенах ДС — сірі без тону (--ds-base-c 0), акцент Mono з бази (входи --ds-acc-* прибрано), колір простору лише в маркері; хрома сцени — частки --ds-base-c" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/tokens.css tests/ds-tokens.test.mjs tests/live/ds-gallery.test.mjs
  ```

- [ ] **Крок 8: свідок.** Шепіт тону назад:
  ```bash
  sed -i '' 's/--ds-base-c:0;/--ds-base-c:.005;/' app/tokens.css && node --test tests/ds-tokens.test.mjs; git checkout -- app/tokens.css
  ```
  → `# pass 15`, `# fail 2` — ті самі два тести, що в кроці 2. Після `checkout` → `# pass 17`.

---

## Завдання 2: стара оболонка — нейтраль

**Файли:**
- Змінити: `tests/css-guards.test.mjs`, `tests/pwa.test.mjs`, `tests/live/settings-nav.test.mjs`, `app/styles.css`, `app/pwa/icon-spec.mjs`, `app/pwa/make-icons.mjs`, `app/manifest.webmanifest`, `app/index.html`
- Перегенерувати: `app/pwa/icon-192.png`, `app/pwa/icon-512.png`, `app/pwa/icon-maskable-512.png`

- [ ] **Крок 1: охоронець CSS.** У `tests/css-guards.test.mjs`:

<!-- replace: tests/css-guards.test.mjs -->
Знайти:
```js
   Е. Колір простору фарбує вікно (0.31.0)
   -------------------------------------------------------------------
   Поверхні й тексти оболонки — `oklch(L C var(--sp-h))`. Для `space-1` (зелений, типовий) результат має збігатися зі
   старими hex у межах ±2 на канал; кожен `space-N` має правило з відтінком, рівним відтінку свого `--space-N`.
```
Замінити на:
```js
   Е. Колір простору фарбував вікно (0.31.0); з 01.12.2026 — нейтраль
   -------------------------------------------------------------------
   Поверхні й тексти оболонки — `oklch(L C*var(--sp-k) var(--sp-h))`. Рішення власника 01.12.2026 («Neutral» + «Mono»):
   множник `--sp-k` = 0 у кожному просторі — сірі без тону, світлота та сама, що в колишніх hex; кожен `space-N` має
   правило з відтінком, рівним відтінку свого `--space-N`, і маркер `--sp-mark` — колір простору лише в мініатюрі.
```

<!-- replace: tests/css-guards.test.mjs -->
Знайти:
```js
test("Е: поверхні оболонки визначені через `var(--sp-h)` (колір простору їх справді міняє)", () => {
```
Замінити на:
```js
test("Е: поверхні оболонки визначені через `var(--sp-h)` і `var(--sp-k)` (тон вмикається одним множником)", () => {
```

<!-- replace: tests/css-guards.test.mjs -->
Знайти:
```js
test("Е: для space-1 перерахунок oklch→sRGB дає колишні hex у межах ±2 на канал", () => {
  const css = stripComments(readCss());
  for (const [name, hex] of Object.entries(OLD_SURFACES)) {
    const got = tokenRgb(css, name);
    const want = hexToRgb(hex);
    assert.ok(got, `--${name}: не вдалося порахувати`);
    got.forEach((c, i) => assert.ok(Math.abs(c - want[i]) <= 2, `--${name} ${toHex(got)} ≠ ${hex} (канал ${i}: ${c} проти ${want[i]})`));
  }
```
Замінити на:
```js
test("Е: нейтраль (01.12.2026) — у кожному space-N сірі оболонки без тону (канали рівні ±1), яскравість та сама, що в колишніх hex (±6 %); маркер мініатюри — колір простору", () => {
  const css = stripComments(readCss());
  const lin = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const bad = [];
  for (let n = 1; n <= 6; n++) {
    const i = css.indexOf(`:root[data-space-color="space-${n}"]`);
    assert.ok(i >= 0, `нема правила space-${n}`);
    const body = css.slice(css.indexOf("{", i) + 1, css.indexOf("}", i));
    const sp = { h: Number(body.match(/--sp-h:\s*([\d.]+)/)?.[1]), k: Number(body.match(/--sp-k:\s*([\d.]+)/)?.[1]) };
    assert.match(body, new RegExp(`--sp-mark:var\\(--space-${n}\\)`), `space-${n}: маркер мініатюри не колір простору`);
    for (const [name, hex] of Object.entries(OLD_SURFACES)) {
      const got = tokenRgb(css, name, sp);
      assert.ok(got, `--${name}: не вдалося порахувати`);
      if (Math.max(...got) - Math.min(...got) > 1) bad.push(`space-${n} --${name} ${toHex(got)}: є тон`);
      const d = lum(got) / lum(hexToRgb(hex)) - 1;
      if (Math.abs(d) > 0.06) bad.push(`space-${n} --${name} ${toHex(got)}: яскравість відійшла від ${hex} на ${(d * 100).toFixed(1)} %`);
    }
  }
  assert.deepEqual(bad, []);
  assert.match(css, /\.sw-bar::after\{[^}]*background:var\(--sp-mark\)/, "крапка мініатюри — маркер простору");
```

- [ ] **Крок 2: назва тесту PWA.** У `tests/pwa.test.mjs`:

<!-- replace: tests/pwa.test.mjs -->
Знайти:
```js
  /* Після етапу Е `--s1` — oklch від відтінку простору: для типового (зеленого) рахуємо sRGB, допуск ±2 на канал. */
```
Замінити на:
```js
  /* Після етапу Е `--s1` — oklch від відтінку простору (з 01.12.2026 множник хроми 0 — нейтральний сірий): рахуємо
     sRGB типового простору, допуск ±2 на канал. */
```

<!-- replace: tests/pwa.test.mjs -->
Знайти:
```js
test("значки: фон — темно-шавлієвий, логотип по центру, кольори рамки й прямокутника — ті, що в смузі", () => {
```
Замінити на:
```js
test("значки: фон — темно-сірий (нейтраль 01.12.2026), логотип по центру, кольори рамки й прямокутника — ті, що в смузі", () => {
```

- [ ] **Крок 3: живий сценарій 8.** У `tests/live/settings-nav.test.mjs`:

<!-- replace: tests/live/settings-nav.test.mjs -->
Знайти:
```js
 *   8 (колір простору)         — `paintSpaceColor` (`data-space-color` на `<html>`) і правила `:root[data-space-color]`; запис — `spaceSave`;
```
Замінити на:
```js
 *   8 (колір простору)         — `paintSpaceColor` (`data-space-color` на `<html>`) і правила `:root[data-space-color]` (`--sp-k:0`,
 *                                 `--sp-mark`); запис — `spaceSave`;
```

<!-- replace: tests/live/settings-nav.test.mjs -->
Знайти:
```js
/** Відтінок OKLCH з обчисленого кольору (`oklch(...)` чи `rgb(...)`): сторінка віддає те, що вважає потрібним. */
async function hueOf(page, selector) {
  const css = await page.locator(selector).first().evaluate((n) => getComputedStyle(n).backgroundColor);
```
Замінити на:
```js
/** Відтінок OKLCH з обчисленого кольору (`oklch(...)` чи `rgb(...)`): сторінка віддає те, що вважає потрібним. `--змінна` — з `<html>`. */
async function hueOf(page, selector) {
  const css = selector.startsWith("--")
    ? await page.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), selector)
    : await page.locator(selector).first().evaluate((n) => getComputedStyle(n).backgroundColor);
```

<!-- replace: tests/live/settings-nav.test.mjs -->
Знайти:
```js
const sw = (page, name) => page.locator(".sw", { hasText: name });

test("8: колір простору — «Фіолетовий» фарбує вікно (hue ≈ 300), «Зелений» вертає початковий; стрілки, фішка, назва", async (t) => {
```
Замінити на:
```js
/** Фон таким, яким його малює браузер: обчислене значення в canvas 1×1 → `rgb(r, g, b)`. Рядок `oklch(… 0 300)` несе відтінок і
 *  при нульовій хромі, тож порівнюємо пікселі, а не рядки. */
const paintOf = (page, selector) => page.locator(selector).first().evaluate((n) => {
  const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ff00ff";
  ctx.fillStyle = getComputedStyle(n).backgroundColor;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
});
const grey = (rgb) => { const c = rgb.match(/\d+/g).map(Number); return Math.max(...c) - Math.min(...c) <= 1; };
const sw = (page, name) => page.locator(".sw", { hasText: name });

test("8: колір простору — лише маркер (рішення власника 01.12.2026): «Фіолетовий» фарбує маркер і фішку (hue ≈ 300), вікно лишається сірим; «Зелений» вертає; стрілки, назва", async (t) => {
```

<!-- replace: tests/live/settings-nav.test.mjs -->
Знайти:
```js
  const initialBg = await page.locator("#bar").evaluate((n) => getComputedStyle(n).backgroundColor);
  const initialMeta = await page.locator('meta[name="theme-color"]').getAttribute("content");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-1");
  assert.equal(await page.locator('.sw[aria-checked="true"]').count(), 1);
  assert.ok(Math.abs((await hueOf(page, "#bar")) - 162) < 6, "початково — зелений відтінок");

  await sw(page, "Фіолетовий").click();
  await page.waitForFunction(() => document.documentElement.dataset.spaceColor === "space-5", null, { timeout: 15000 });
  const hue = await hueOf(page, "#bar");
  assert.ok(Math.abs(hue - 300) < 8, `смуга фіолетова: hue ${hue}`);
  assert.notEqual(await page.locator("#bar").evaluate((n) => getComputedStyle(n).backgroundColor), initialBg);
  assert.notEqual(await page.locator('meta[name="theme-color"]').getAttribute("content"), initialMeta, "theme-color пішов за простором");
```
Замінити на:
```js
  const initialBg = await paintOf(page, "#bar");
  const initialMeta = await page.locator('meta[name="theme-color"]').getAttribute("content");
  assert.equal(await page.evaluate(() => document.documentElement.dataset.spaceColor), "space-1");
  assert.equal(await page.locator('.sw[aria-checked="true"]').count(), 1);
  assert.ok(grey(initialBg), `смуга сіра: ${initialBg}`);
  assert.ok(Math.abs((await hueOf(page, "--sp-mark")) - 162) < 6, "початково — зелений маркер");

  await sw(page, "Фіолетовий").click();
  await page.waitForFunction(() => document.documentElement.dataset.spaceColor === "space-5", null, { timeout: 15000 });
  const hue = await hueOf(page, "--sp-mark");
  assert.ok(Math.abs(hue - 300) < 8, `маркер фіолетовий: hue ${hue}`);
  assert.equal(await paintOf(page, "#bar"), initialBg, "вікно за простором не йде");
  assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), initialMeta, "theme-color лишився сірим");
```

<!-- replace: tests/live/settings-nav.test.mjs -->
Знайти:
```js
  assert.ok(Math.abs((await hueOf(page, "#bar")) - 200) < 8, "бірюзовий");
```
Замінити на:
```js
  assert.ok(Math.abs((await hueOf(page, "--sp-mark")) - 200) < 8, "бірюзовий маркер");
```

<!-- replace: tests/live/settings-nav.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator("#bar").evaluate((n) => getComputedStyle(n).backgroundColor), initialBg, "«Зелений» повернув початковий фон");
```
Замінити на:
```js
  assert.equal(await paintOf(page, "#bar"), initialBg, "фон той самий і з «Зеленим»");
```

- [ ] **Крок 4: червоні.** `node --test tests/css-guards.test.mjs` → `# pass 43`, `# fail 1` — «Е: нейтраль (01.12.2026)…»: `space-1: маркер мініатюри не колір простору` (у рядку ще `--sp-h:162;--sp-k:1`). Живий `settings-nav` → `# pass 7`, `# fail 2`: сценарій 8 — `смуга сіра: rgb(41, 51, 46)`; тест 10 «Оновлення» — тайм-аут, як і на базі.

- [ ] **Крок 5: стара оболонка.** У `app/styles.css`:

<!-- replace: app/styles.css -->
Знайти:
```css
  --g50:#F3F8F5;--g100:#E8EFEB;--g200:#D4DBD7;--g300:#B7C0BB;--g400:#969F9A;
  --g450:#89928D;--g500:#7E8782;--g600:#5D6661;--g700:#3D4641;--g750:#2F3833;
  --g800:#252E29;--g850:#1D2521;--g900:#151D19;--g950:#0D1511;
```
Замінити на:
```css
  /* Нейтраль (рішення власника 01.12.2026, «Neutral» + «Mono»): ті самі сходинки світлоти OKLab, що в шавлієвій шкалі,
     але хрома 0. Шавлієвим лишається лише сам логотип (`--logo` нижче). */
  --g50:#F6F6F6;--g100:#EDEDED;--g200:#D9D9D9;--g300:#BDBDBD;--g400:#9C9C9C;
  --g450:#8F8F8F;--g500:#848484;--g600:#636363;--g700:#434343;--g750:#353535;
  --g800:#2B2B2B;--g850:#232323;--g900:#1B1B1B;--g950:#131313;
```

<!-- replace: app/styles.css -->
Знайти:
```css
  --logo:var(--g400);--logo-in:#fff;
```
Замінити на:
```css
  --logo:#969F9A;--logo-in:#fff;
```

<!-- replace: app/styles.css -->
Знайти:
```css
  --sel-ink:#2F6B52;
```
Замінити на:
```css
  --sel-ink:#2B2B2B;
```

<!-- replace: app/styles.css -->
Знайти:
```css
  /* Колір простору фарбує вікно (етап Е): поверхні й тексти оболонки — `oklch` від відтінку `--sp-h` і множника хроми
     `--sp-k`, які задає `:root[data-space-color]` (нижче). Типовий (зелений) дає колишні hex з допуском ±2 на канал
     (охоронець у `css-guards.test.mjs`). Той самий блок стоїть і на `.sw-pv`: мініатюра в «Налаштуваннях» перераховує
     його у відтінку СВОГО кольору. `--ok/--bad/--open`, `--sel-ink` і світлий контент від простору не залежать. */
```
Замінити на:
```css
  /* Поверхні й тексти оболонки — `oklch` від відтінку `--sp-h` і множника хроми `--sp-k`, які задає
     `:root[data-space-color]` (нижче). З 01.12.2026 множник 0 — вікно нейтральне (до того колір простору фарбував вікно,
     етап Е); охоронець у `css-guards.test.mjs`. Той самий блок стоїть і на `.sw-pv` (мініатюра в «Налаштуваннях»).
     `--ok/--bad/--open`, `--sel-ink` і світлий контент від простору не залежать. */
```

<!-- replace: app/styles.css -->
Знайти:
```css
/* Відтінок і множник хроми простору. Типовий (зелений) — в `:root`; `data-space-color` ставить `app.js` на `<html>` при кожній
   зміні простору. Селектор `.sw[data-val]` — той самий відтінок для мініатюри кольору в «Налаштуваннях». Відтінки — як у
   `--space-1…6` (охоронець звіряє). */
:root{--sp-h:162;--sp-k:1}
:root[data-space-color="space-1"],.sw[data-val="space-1"]{--sp-h:162;--sp-k:1}
:root[data-space-color="space-2"],.sw[data-val="space-2"]{--sp-h:240;--sp-k:1.35}
:root[data-space-color="space-3"],.sw[data-val="space-3"]{--sp-h:80;--sp-k:1.35}
:root[data-space-color="space-4"],.sw[data-val="space-4"]{--sp-h:30;--sp-k:1.3}
:root[data-space-color="space-5"],.sw[data-val="space-5"]{--sp-h:300;--sp-k:1.35}
:root[data-space-color="space-6"],.sw[data-val="space-6"]{--sp-h:200;--sp-k:1.35}
```
Замінити на:
```css
/* Відтінок і множник хроми простору; `data-space-color` ставить `app.js` на `<html>` при кожній зміні простору, селектор
   `.sw[data-val]` — те саме для мініатюри кольору в «Налаштуваннях». Відтінки — як у `--space-1…6` (охоронець звіряє).
   Нейтраль (рішення власника 01.12.2026): множник `--sp-k` = 0 у кожному просторі — сірі без тону, світлота та сама;
   тон повертається одним числом. Колір простору — лише маркер: `--sp-mark` (крапка мініатюри `.sw-bar::after`), а крапка
   вкладки й чип простору беруть `var(--space-N)` інлайн, як і раніше. */
:root{--sp-h:162;--sp-k:0;--sp-mark:var(--space-1)}
:root[data-space-color="space-1"],.sw[data-val="space-1"]{--sp-h:162;--sp-k:0;--sp-mark:var(--space-1)}
:root[data-space-color="space-2"],.sw[data-val="space-2"]{--sp-h:240;--sp-k:0;--sp-mark:var(--space-2)}
:root[data-space-color="space-3"],.sw[data-val="space-3"]{--sp-h:80;--sp-k:0;--sp-mark:var(--space-3)}
:root[data-space-color="space-4"],.sw[data-val="space-4"]{--sp-h:30;--sp-k:0;--sp-mark:var(--space-4)}
:root[data-space-color="space-5"],.sw[data-val="space-5"]{--sp-h:300;--sp-k:0;--sp-mark:var(--space-5)}
:root[data-space-color="space-6"],.sw[data-val="space-6"]{--sp-h:200;--sp-k:0;--sp-mark:var(--space-6)}
```

<!-- replace: app/styles.css -->
Знайти:
```css
  max-width:calc(100% - 28px);padding:4px;border-radius:999px;background:rgba(26,35,30,.92);color:#fff;
```
Замінити на:
```css
  max-width:calc(100% - 28px);padding:4px;border-radius:999px;background:rgba(32,32,32,.92);color:#fff;
```

<!-- replace: app/styles.css -->
Знайти:
```css
.cv-ask-scrim{position:fixed;inset:0;z-index:250;background:rgba(13,21,17,.55);
```
Замінити на:
```css
.cv-ask-scrim{position:fixed;inset:0;z-index:250;background:rgba(19,19,19,.55);
```

<!-- replace: app/styles.css -->
Знайти:
```css
  background:rgba(13,21,17,.62);display:flex;justify-content:center;
```
Замінити на:
```css
  background:rgba(19,19,19,.62);display:flex;justify-content:center;
```

<!-- replace: app/styles.css -->
Знайти:
```css
  box-shadow:0 0 0 1px var(--border),0 10px 34px rgba(21,29,25,.13)}
```
Замінити на:
```css
  box-shadow:0 0 0 1px var(--border),0 10px 34px rgba(27,27,27,.13)}
```

<!-- replace: app/styles.css -->
Знайти:
```css
  background:rgba(26,35,30,.9);color:#fff;font-size:12px;padding:10px 14px;border-radius:10px}
```
Замінити на:
```css
  background:rgba(32,32,32,.9);color:#fff;font-size:12px;padding:10px 14px;border-radius:10px}
```

<!-- replace: app/styles.css -->
Знайти:
```css
  background:rgba(26,35,30,.82);color:#fff;font:inherit;font-size:12px;font-variant-numeric:tabular-nums;
  padding:6px 10px;border:0;border-radius:20px;cursor:pointer}
.cv-zoom:hover{background:rgba(26,35,30,.95)}
.cv-zoom:focus-visible{outline:2px solid var(--sel);outline-offset:2px}
.cv-canvas-hint{position:absolute;left:50%;bottom:66px;transform:translateX(-50%);
  background:rgba(26,35,30,.82);color:#fff;font-size:12px;padding:6px 14px;
```
Замінити на:
```css
  background:rgba(32,32,32,.82);color:#fff;font:inherit;font-size:12px;font-variant-numeric:tabular-nums;
  padding:6px 10px;border:0;border-radius:20px;cursor:pointer}
.cv-zoom:hover{background:rgba(32,32,32,.95)}
.cv-zoom:focus-visible{outline:2px solid var(--sel);outline-offset:2px}
.cv-canvas-hint{position:absolute;left:50%;bottom:66px;transform:translateX(-50%);
  background:rgba(32,32,32,.82);color:#fff;font-size:12px;padding:6px 14px;
```

<!-- replace: app/styles.css -->
Знайти:
```css
.sw-bar::after{content:"";position:absolute;left:6px;top:4px;width:5px;height:5px;border-radius:1.5px;background:var(--sel)}
```
Замінити на:
```css
.sw-bar::after{content:"";position:absolute;left:6px;top:4px;width:5px;height:5px;border-radius:1.5px;background:var(--sp-mark)}
```

<!-- replace: app/styles.css -->
Знайти:
```css
:root{--acc-hi:#1c8a58;--edge:#4f7363;--edge-line:#a3aea8;--chip-border:#cfd6d2}
```
Замінити на:
```css
:root{--acc-hi:#2b2b2b;--edge:#6a6a6a;--edge-line:#ababab;--chip-border:#d4d4d4}
```

- [ ] **Крок 6: CSS зелений, PWA червоний.** `node --test tests/css-guards.test.mjs` → `# pass 44`; храповик без перезняття: `node --test tests/ds-ratchet.test.mjs` → `# pass 4`; `node --test tests/pwa.test.mjs` → `# pass 34`, `# fail 1` — «маніфест: колір теми — токен --s1 оболонки…»: `#29332E не збігається з --s1 (48,48,48) на каналі 0` (маніфест ще старий — крок 7).

- [ ] **Крок 7: PWA.** У `app/pwa/icon-spec.mjs`:

<!-- replace: app/pwa/icon-spec.mjs -->
Знайти:
```js
 *  фон = `--s1`, рамка = `--logo` (`--g400`), внутрішній прямокутник = `--logo-in`.
 *  Літерали, а не читання `styles.css`, бо генератору потрібне значення, а не
 *  каскад; збіг фону з `--s1` стереже тест. */
export const PALETTE = { bg: "#29332E", frame: "#969F9A", inner: "#FFFFFF" };
```
Замінити на:
```js
 *  фон = `--s1`, рамка = `--logo` (шавлія логотипа), внутрішній прямокутник = `--logo-in`.
 *  Літерали, а не читання `styles.css`, бо генератору потрібне значення, а не
 *  каскад; збіг фону з `--s1` стереже тест. */
export const PALETTE = { bg: "#303030", frame: "#969F9A", inner: "#FFFFFF" };
```

У `app/pwa/make-icons.mjs`:

<!-- replace: app/pwa/make-icons.mjs -->
Знайти:
```js
// Значки PWA «Deai Canvas»: логотип з `app/logo.js` на темно-шавлієвому тлі →
```
Замінити на:
```js
// Значки PWA «Deai Canvas»: логотип з `app/logo.js` на темно-сірому тлі (нейтраль, 01.12.2026) →
```

У `app/manifest.webmanifest`:

<!-- replace: app/manifest.webmanifest -->
Знайти:
```json
  "theme_color": "#29332E",
  "background_color": "#29332E",
```
Замінити на:
```json
  "theme_color": "#303030",
  "background_color": "#303030",
```

У `app/index.html`:

<!-- replace: app/index.html -->
Знайти:
```html
<meta name="theme-color" content="#29332E">
```
Замінити на:
```html
<meta name="theme-color" content="#303030">
```

- [ ] **Крок 8: значки.** Генератор малює значки справжнім Chromium — під тим самим замком:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" node --import ./tests/live/_env.mjs app/pwa/make-icons.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  → `rc=0`, у виводі три рядки — шляхи до `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`. `git status --short app/pwa` → три `.png` і два `.mjs`.

- [ ] **Крок 9: зелений.** `node --test tests/pwa.test.mjs` → `# pass 35`; `node --test tests/css-guards.test.mjs` → `# pass 44`; живий `settings-nav` → `# pass 8`, `# fail 1` — лише тест 10 «Оновлення», як і на базі; живий `pwa` → `# pass 8`.

- [ ] **Крок 10: коміт.**
  ```bash
  git add app/styles.css app/index.html app/manifest.webmanifest app/pwa/icon-spec.mjs app/pwa/make-icons.mjs app/pwa/icon-192.png app/pwa/icon-512.png app/pwa/icon-maskable-512.png tests/css-guards.test.mjs tests/pwa.test.mjs tests/live/settings-nav.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(shell): стара оболонка нейтральна до міграції зон — --sp-k 0 у кожному просторі, колір простору лише в --sp-mark, шкала --g* і тоновані rgba — сірі тієї ж світлоти, ребра Флоу й --sel-ink — Mono; PWA і theme-color #303030; логотип лишається шавлієвим" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/styles.css app/index.html app/manifest.webmanifest app/pwa/icon-spec.mjs app/pwa/make-icons.mjs app/pwa/icon-192.png app/pwa/icon-512.png app/pwa/icon-maskable-512.png tests/css-guards.test.mjs tests/pwa.test.mjs tests/live/settings-nav.test.mjs
  ```

- [ ] **Крок 11: свідок.** Тон назад у простір 1:
  ```bash
  sed -i '' 's/--sp-h:162;--sp-k:0;/--sp-h:162;--sp-k:1;/' app/styles.css && node --test tests/css-guards.test.mjs; git checkout -- app/styles.css
  ```
  → `# pass 43`, `# fail 1` — «Е: нейтраль…»: `space-1 --s0 #1a231e: є тон`, `space-1 --s1 #29332e: є тон` і далі (11 рядків). Після `checkout` → `# pass 44`.

---

## Завдання 3: жива перевірка палітри

**Файли:**
- Створити: `tests/live/palette-neutral.test.mjs`

Перевірка цілого, а не одного правила: колір беремо таким, яким його малює браузер (обчислене значення фарбуємо в canvas 1×1 і читаємо піксель), тому тест ловить тон звідки завгодно — з токена, літерала чи каскаду. Червоні тут — свідки (крок 3): реалізація вже є із завдань 1–2.

- [ ] **Крок 1: тест.** Створити `tests/live/palette-neutral.test.mjs`:

<!-- file: tests/live/palette-neutral.test.mjs -->
```js
/**
 * Нейтраль + Mono (рішення власника 01.12.2026): на просторі 1 (зеленуватому) сірі оболонки й вітрини без тону — хрома
 * OKLCH ≈ 0 (поріг 0,004: колишній тон сцени був 0,009, панелей — 0,016); колір лишається лише в маркері простору.
 * Колір беремо таким, яким його малює браузер: обчислене значення фарбуємо в canvas 1×1 і читаємо піксель (sRGB).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";

const PORT_BASE = 58700;
const GREY = 0.004;
const COLOUR = 0.03;
const html = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>${id}</h1></body></html>`;

/** Хрома OKLab пікселя sRGB [r, g, b]. */
function chroma([R, G, B]) {
  const lin = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = [R, G, B].map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
}

/** У сторінці: `{ назва: селектор | [селектор, властивість] | ["--змінна"] }` → `{ назва: [r, g, b, a] }`. Пурпурова
 *  заглушка перед кожним кольором: значення, якого canvas не розібрав, дасть пурпур і впаде як «з тоном», а не пройде. */
function sample(page, probes) {
  return page.evaluate((probes) => {
    const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
    const px = (css) => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "#ff00ff";
      ctx.fillStyle = css;
      ctx.fillRect(0, 0, 1, 1);
      return [...ctx.getImageData(0, 0, 1, 1).data];
    };
    const out = {};
    for (const [name, [sel, prop = "background-color"]] of Object.entries(probes)) {
      if (sel.startsWith("--")) { out[name] = px(getComputedStyle(document.documentElement).getPropertyValue(sel).trim()); continue; }
      const el = document.querySelector(sel);
      if (!el) throw new Error(`нема ${sel}`);
      out[name] = px(getComputedStyle(el).getPropertyValue(prop));
    }
    return out;
  }, probes);
}

function verdict(got, colour) {
  const bad = [];
  for (const [name, [r, g, b, a]] of Object.entries(got)) {
    const c = chroma([r, g, b]);
    if (a !== 255) bad.push(`${name}: прозорий (альфа ${a}) — не той елемент`);
    else if (colour.includes(name) ? !(c > COLOUR) : !(c < GREY)) bad.push(`${name}: rgb(${r}, ${g}, ${b}), хрома ${c.toFixed(4)}`);
  }
  return bad;
}

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

test("нейтраль (01.12.2026): оболонка на просторі 1 — сцена, панель, смуга, межа, обрана кнопка й острівець без тону; маркер простору кольоровий", async (t) => {
  const { dir } = taskFixture({ html });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${url}/app/`);
  await page.waitForSelector('#bar [data-act="mode"][aria-pressed="true"]');
  await page.waitForFunction(() => document.documentElement.dataset.spaceColor === "space-1");
  const got = await sample(page, {
    "сцена (.cv-stage)": [".cv-stage"],
    "панель шарів (.panel)": [".panel"],
    "смуга (#bar .bar)": ["#bar .bar"],
    "межа під смугою": ["#bar .bar", "border-bottom-color"],
    "обрана кнопка «Макет»": ['#bar [data-act="mode"][aria-pressed="true"]'],
    "острівець (.island)": [".island"],
    "маркер простору (--sp-mark)": ["--sp-mark"],
  });
  assert.deepEqual(verdict(got, ["маркер простору (--sp-mark)"]), []);
});

test("нейтраль (01.12.2026): вітрина на просторі 1 — головна кнопка й панель без тону; маркер вкладки кольоровий", async (t) => {
  const server = await serveApp(await freePort(PORT_BASE + 50));
  t.after(() => server.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${server.base}/ds.html`);
  await page.waitForSelector(".ds-btn--primary:not(:disabled)");
  await page.evaluate(() => { document.documentElement.dataset.spaceColor = "space-1"; });
  const got = await sample(page, {
    "головна кнопка (.ds-btn--primary)": [".ds-btn--primary:not(:disabled)"],
    "панель розділу (--ds-bg-panel)": [".g-main>section"],
    "маркер вкладки (.ds-tab__marker)": [".ds-tab__marker"],
  });
  assert.deepEqual(verdict(got, ["маркер вкладки (.ds-tab__marker)"]), []);
});
```

- [ ] **Крок 2: зелений.** Живий `palette-neutral` → `# pass 2`.

- [ ] **Крок 3: свідки** (кожен — під замком, як звичайний живий тест; після кожного — `git checkout` і повтор кроку 2 не потрібен, свідки йдуть поспіль):
  - **В1, тон у просторі 1:**
    ```bash
    sed -i '' 's/--sp-h:162;--sp-k:0;/--sp-h:162;--sp-k:1;/' app/styles.css
    ```
    `palette-neutral` → `# pass 1`, `# fail 1` — тест 1: `панель шарів (.panel): rgb(50, 60, 54), хрома 0.0169`, `смуга (#bar .bar): rgb(41, 51, 46), хрома 0.0163`, `межа під смугою: rgb(60, 71, 65), хрома 0.0175`, `обрана кнопка «Макет»: rgb(226, 234, 230), хрома 0.0101`, `острівець (.island): rgb(41, 51, 46), хрома 0.0163`. `git checkout -- app/styles.css`.
  - **В2, стара шавлієва сцена:**
    ```bash
    sed -i '' 's/--g100:#EDEDED;/--g100:#E8EFEB;/' app/styles.css
    ```
    `palette-neutral` → `# pass 1`, `# fail 1` — тест 1: `сцена (.cv-stage): rgb(232, 239, 235), хрома 0.0091`. `git checkout -- app/styles.css`.
  - **В3, акцент знову кольором простору:**
    ```bash
    sed -i '' 's/--ds-accent:oklch(.93 calc(var(--ds-base-c)\*.6) var(--ds-base-h));/--ds-accent:oklch(.82 var(--ds-space-c) var(--ds-space-h));/' app/tokens.css
    ```
    `palette-neutral` → `# pass 1`, `# fail 1` — тест 2: `головна кнопка (.ds-btn--primary): rgb(168, 207, 186), хрома 0.0507`. `git checkout -- app/tokens.css`.

  Слабкий тон ДС (`--ds-base-c:.005`) живий тест із порогом 0,004 не бачить на кожній поверхні — його стереже юніт (свідок завдання 1).

- [ ] **Крок 4: зелений знову.** `git status --short` → лише новий файл; `palette-neutral` → `# pass 2`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add tests/live/palette-neutral.test.mjs && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(live): палітра Neutral + Mono — на просторі 1 сцена, панель, смуга, межа, обрана кнопка й острівець без тону, маркер кольоровий; вітрина — основна кнопка й панель без тону; колір з пікселя canvas" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/palette-neutral.test.mjs
  ```

---

## Завдання 4: еталон вигляду — перезняти окремим комітом

**Файли:**
- Змінити: `tests/live/ds-ref.test.mjs`; перезняти `tests/_ds-ref/space-1.json`, `tests/_ds-ref/space-4.json`, `tests/_ds-ref/space-1/*.png`, `tests/_ds-ref/space-4/*.png`

- [ ] **Крок 1: тест просторів.** У `tests/live/ds-ref.test.mjs`:

<!-- replace: tests/live/ds-ref.test.mjs -->
Знайти:
```js
test("еталони просторів відрізняються акцентом — інакше перемикання простору нічого не перевіряє", async () => {
  const [a, b] = await Promise.all(SPACES.map(async (s) => JSON.parse(await readFile(path.join(REF, `${s}.json`), "utf8"))));
  const key = "button/primary/rest";
  assert.ok(a[key] && b[key], `у еталоні немає ${key}`);
  assert.notEqual(a[key]["background-color"], b[key]["background-color"]);
```
Замінити на:
```js
test("еталони двох просторів однакові: акцент Mono від простору не залежить (рішення власника 01.12.2026; маркер стереже ds-tokens.test.mjs)", async () => {
  const [a, b] = await Promise.all(SPACES.map(async (s) => JSON.parse(await readFile(path.join(REF, `${s}.json`), "utf8"))));
  assert.ok(a["button/primary/rest"], "у еталоні немає button/primary/rest");
  assert.deepEqual(b, a);
```

- [ ] **Крок 2: червоний.** Живий `ds-ref` (без `UPDATE_DS_REF`) → `# pass 1`, `# fail 3`: еталони space-1 і space-4 — «стилі розійшлися з еталоном — свідома зміна? UPDATE_DS_REF=1» (перший рядок — `button/default/rest: background-color, color, box-shadow, outline`); «еталони двох просторів однакові» — старі еталони різні.

- [ ] **Крок 3: перезняти.** Як звичайний живий тест, але з `UPDATE_DS_REF=1` перед `node`:
  ```bash
  until mkdir /private/tmp/deai-live.lock 2>/dev/null; do sleep 10; done; HOME="$(mktemp -d)" UPDATE_DS_REF=1 node --import ./tests/live/_env.mjs --test tests/live/ds-ref.test.mjs; rc=$?; rmdir /private/tmp/deai-live.lock; echo "rc=$rc"
  ```
  → `# pass 4`.

- [ ] **Крок 4: зелений без перезняття.** Живий `ds-ref` → `# pass 4`. `cmp tests/_ds-ref/space-1.json tests/_ds-ref/space-4.json` → без виводу (однакові). `git status --short tests/_ds-ref | wc -l` → `44` (два JSON і 42 знімки).

- [ ] **Крок 5: подивитися очима.** Відкрийте `tests/_ds-ref/space-1/button.png`, `segment.png`, `island.png`, `row.png`: основна кнопка світло-сіра з темним текстом, обраний сегмент і вибраний рядок — сірі, жодного зеленого, крім маркера простору.

- [ ] **Крок 6: коміт.**
  ```bash
  git add tests/live/ds-ref.test.mjs tests/_ds-ref && git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): еталон перезнято під палітру Neutral + Mono — два простори тепер однакові (акцент від простору не залежить; маркер стереже ds-tokens)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-ref.test.mjs tests/_ds-ref
  ```

---

## Завдання 5: повна перевірка і звіт

- [ ] **Крок 1: юніт.** `node --test tests/*.test.mjs` → `# pass 4053`, `# fail 0` (4052 на базі + тест «Neutral + Mono»). Python-модулі, що читають змінені файли: `HOME="$(mktemp -d)" python3 -m unittest tests.test_css_tokens tests.test_pwa tests.test_canvas_app tests.test_publish_module tests.test_serve` → `Ran 1077 tests`, `OK (skipped=1)` (близько 4,5 хв); храповик не перезнімали: `git diff --stat aeb716b -- tests/_ds-ratchet.json` → порожньо.

- [ ] **Крок 2: живі** (під замком, по одному): `ds-gallery` → 14, `ds-motion` → 33, `ds-ref` → 4, `palette-neutral` → 2, `pwa` → 8, `settings-nav` → 8 з 9 (тест 10 — як на базі), `shell` → 9, `shell-bar` → 5, `claude-status` → 12, `spaces` → 8, `spaces-flows` → 19, `space-tools` → 1, `flow-view` → 192, `flow-walk-view` → 5.

- [ ] **Крок 3: подивитися очима.**
  ```bash
  python3 -m http.server 8790 --bind 127.0.0.1 --directory app
  ```
  `http://127.0.0.1:8790/ds.html` у вбудованому браузері, ширина 1280: перемикач Space 1…6 міняє лише маркери (крапки вкладок, чип простору), кнопки, сегменти, вибраний рядок і фокус — сірі в кожному просторі; основна кнопка світло-сіра з темним текстом. Сервер зупинити (Ctrl+C у його вікні).

- [ ] **Крок 4: дерево чисте.** `git status --short` → порожньо; чотири коміти завдань 1–4 поверх злиття з `docs/visual-v2-components`.

- [ ] **Крок 5: звіт.** Сесії Visual v2 і контролеру Флоу: SHA останнього коміту, числа тестів, свідки, знімки `button.png` і `island.png` з еталону — для власника.

---

## Поза планом

- **Тест 10 «Оновлення»** у `tests/live/settings-nav.test.mjs` 01.12 червоний і на чистій копії `aeb716b` (тайм-аут очікування «вимкнено» після «Перевірити зараз») — не від цього плану; контролеру Флоу на розгляд.
- **Шлюз входу опублікованих превʼю** (`app/serve.py`, `#authgate`) має свої шавлієві літерали — це інший продукт (для рецензентів); лишається, доки контролер не вирішить інакше.
- **Коментатор** — своя палітра (принцип 6); пін і його кольори — окремий прототип.
- **Міграція зон** (крок 0 і хвилі) замінить `--s*`, `--g*` на `--ds-*`; тоді `--sp-k` і `--sp-mark` зникнуть разом зі старою таблицею просторів.
- **Світла тема інтерфейсу** — крок 10 (рішення 27.11, п. 2); Mono для неї ще не налаштовано.

## Самоперевірка плану (01.12)

**Покриття запиту контролера.**

| Запит | Де |
|---|---|
| `tokens.css`: сірі Neutral і акцент Mono; колір простору лише в `--ds-marker` | завдання 1 |
| знімки `ds-ref` — окремим комітом | завдання 4 |
| `styles.css`: прибрати тон `--sp-k`/`--sp-h` з `--s0…--s3` | завдання 2 (`--sp-k:0`; `--sp-h` лишається як вхід, тон вмикається множником) |
| острівець нейтральний | завдання 2 (перше правило — літерал, друге — `var(--s1)`), живий тест завдання 3 |
| `--g*` там, де вони хром, — кожен зі старим, новим значенням і причиною | «Що міняється», таблиця `styles.css`; завдання 2 |
| храповик зелений без перезняття | завдання 2, крок 6; завдання 5, крок 1 |
| живе на просторі 1: сцена, панель, межа, основна кнопка — хрома < 0,01 (тест бере 0,004), крім маркера; свідок «тон назад → червоний» | завдання 3 (В1–В3) |

**Перевірка плану.** Кожен блок «Знайти / Замінити на» і «Створити» витягнуто з цього файлу скриптом на чисту копію `aeb716b`: після завдання 4 текстові файли збіглися побайтно з перевіреною збіркою, значки з кроку 8 завдання 2 — побайтно, еталон — побайтно (два JSON і 42 знімки). На витягнутих станах прогнано всі червоні кроки (повідомлення й числа в плані — з цих прогонів), зелені кроки, два юніт-свідки й три живі, повний юніт-набір node (4053 / 4053), python-модулі, що читають змінені файли (1077, OK), і живі файли кроку 2 завдання 5.
