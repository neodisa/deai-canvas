# Коментар без режиму: живий прототип, приціл на один клік, адресат у полі — план (0.42)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Виконувати лише версію плану, яку контролер переслав разом зі слотом.** Живих прогонів до слота не було (одне виконання на всі сесії — правило власника): блоки, юніт- і Python-числа зібрано генератором зі збірки над int `0ebacd2` (0.41 + плани А, Б, В підключення агентів) і перевірено (кожен «Знайти» лягає рівно раз на свою базу, усі файли відтворюються байт у байт); живі файли виправлено за поведінкою з цього плану й перевірено лише `node --check`. Перший живий прогін — завдання 5; що він виправить, піде окремими комітами `fix(0.42): …` і в звіт.

**Мета:** рішення власника 04.12.2026 (спека `docs/superpowers/specs/2026-12-04-agent-interaction-design.md`, прототип `refs/deai-agent-interaction-2026-12-04/index.html`): прототип живий завжди; ⌥-клік ставить пін і відкриває поле; C, G і пігулка «Агент» — приціл на ОДИН клік; адресат обирають у полі — перемикач «Агент / Коментарі» (за замовчуванням «Агент», щоразу; Tab міняє, Enter надсилає, Esc скасовує); чернетка піна показує адресата формою; лічильник пігулки відкриває панель «Агент»; «+» прибрано.

**Архітектура.** Головне питання спеки («адресат — рівень панелі → рівень коментаря») у коді вже наполовину розв'язано: з 0.27.0 рамка «Макета» й полотна живуть на ОДНОМУ шарі коментатора з комбінованим сховищем (`app/vendor/dual-store.js`): у кожного піна свій `_aud` (`local` — файл, який читає агент; `project` — командний канал), обидва набори пінів уже малюються разом, а форма вже має чипи адресата (`_audChipsHTML`) — їх ховав «інструмент» хоста (`setAudience` з C → `project`, G → `local`). План прибирає інструмент і робить вибір у полі єдиним:
- **Коментатор** (`commenter/src/comment-layer.js`) отримує опцію хоста `host.live` — «живий прототип»: приціл на один коментар (`_aimDone`), ⌥-жест на сторінці й на полотні (`host.gesture()`, `_altAim`, охорона натискань), чернетка піна (`_paintDraft`), Tab міняє адресата (`_tabFlip`), плейсхолдер за адресатом, пін у точці кліку (`meta.anchor`, як уже робить полотно). **Без `host.live` нічого з цього не діє**: сторінка без хоста (без аудиторій) і публічне превʼю — байт у байт як були (стереже `commenter/test/live-host.test.mjs`). Контракт хоста — лише нові необовʼязкові поля `live`, `gesture`; `enterSends` уже був.
- **Хост** (`app/app.js`): прибрано `pinAud`/`gArmed`/`armAsk`/`disarmG`/`applyPinAud` і памʼять адресата `dc-cmt-aud`; нове — `cmtAim` (дзеркало `commentMode` шару на екрані), `toggleAim()`, `aimOff()`. C, G, пігулка й ⌘K → `toggleAim`; кнопка «Коментарі» → лише панель; подія `mode` шару більше не відкриває й не закриває панелей. Рамка отримує `live`, `enterSends`, `gesture` через `HOST_ARG` (`app/serve.py`), полотна — через `commentsHost()`; ворота жесту — одні, `cmtGestureOk(вид)` (вид на екрані, без інспектора, модуля, чистого перегляду, діалогу, проходу).
- **Острівець**: пігулка — приціл (`data-act="askagent"`, `aria-pressed` = приціл), лічильник — окрема кнопка панелі «Агент» (`data-act="agent"`). Для цього ДС-острівець (`app/ds-island.js`, `app/ds.css`) отримує необовʼязкове `agent.counter` — сумісно назад: без нього розмітка та сама (вітрина й еталони `_ds-ref` не змінюються).
- **Форму піна не перебудовано**: перемикач — ті самі чипи (`.caud`, `.caud-b[data-pick]`, у темі оболонки вони вже сегментований перемикач), лише назви «Агент» / «Коментарі» (en Agent / Comments) і значки `agent` / `comment`. Форму піна агента план не малює: чернетка бере ту саму `_paintPin` з маркою `agent`, тож вона — силует логотипа без номера (пін агента — логотип з 0.41).

**Стек:** ES-модулі без збирача, `esbuild` 0.25.12 (бандл коментатора), CSS, Python (`serve.py`), `node --test`, `python3 -B -m pytest`, Playwright (chromium).

**Передумови:**
- **База** — гілка `feat/comment-no-mode` = `5fadc46`: int `feat/visual-v2-int` @ `0ebacd2` (реліз 0.41 + плани А, Б, В підключення агентів) і злиття документів цього плану. Блоки зібрано генератором із збірки над `0ebacd2`: збірку злито з int, а різниця `0ebacd2..збірка` — лише файли цього плану. Перезбірка з `4d1ba01` (база `4c50275`) не змінила жодного блока: правки А/Б/В у `app/app.js`, `app/i18n.js`, `app/serve.py` і `tests/live/island-wave4.test.mjs` лежать поза контекстом усіх «Знайти»; змінились лише числа прогонів.
- **Бандл коментатора** — лише збіркою з джерел цього дерева (`cd commenter && npm run build`). Немає `commenter/node_modules` — зупиніться й спитайте контролера (`npm ci` — завантаження; локальна копія з іншого клону — теж його рішення). Готового бандла план не везе.

---

## Рішення, які план ухвалює сам (контролер і власник бачать їх тут)

Спека й прототип про це мовчать або код влаштовано інакше. План іде найпростішим шляхом; кожен пункт — один рядок, щоб його легко було завернути.

1. **Однаково в усіх видах — погоджено власником і контролером 04.12** («везде одинаковое поведение во всех модах», «⌥ везде»). C, G і пігулка — один і той самий приціл на один коментар у «Макеті», «Огляді» й «Флоу»; адресат — перемикач у формі. ⌥-клік ставить пін теж усюди: на сторінці — елемент під курсором, на полотні — кадр під курсором (`anchors.hit`), натискання з ⌥ не доходять ні до прототипу, ні до полотна (ні вибору, ні панорами, ні «відкрити кадр»). Власні інструменти полотен (V H S D A) не змінено. **У проході «Флоу» ⌥ не діє** (спека): ворота жесту `cmtGestureOk(вид)` зачинені, поки `walk`.
2. **Пін у точці кліку — лише в «Макеті» живого хоста** (`meta.anchor` у DOM-режимі, як полотно робить давно). Старі піни без `meta.anchor` стоять, як стояли (кут елемента + 10). Публічне превʼю — як було.
3. **Нумерація пінів — без змін:** один лічильник на шар. Спека каже «своя в кожному» (агента й команди) — у коді це один шар з одним рядом номерів; план нумерацію не чіпає.
4. **Публічне превʼю — без змін** (`PREVIEW_HOST_ARG`, `ext-shell.js`): там і далі C вмикає додавання з панеллю, перемикача нема, лише команда.
5. **Лічильник показує число завжди**, і `0` теж: тепер це окрема кнопка панелі «Агент», її треба бачити й тоді, коли черга порожня. Тон: є що відповісти — `warn`, інакше `neutral`.
6. **Примітку під перемикачем** (`DUAL_AUDIENCES_JS.note`) не чіпаємо.
7. **⌘K «Коментар · C»** робить те саме, що C, — приціл (`act: "askagent"`). Окремої команди «відкрити панель “Коментарі”» в палітрі нема, як і не було.
8. **Flow-клавіші** (V H S D A, клавіші проходу) блокує лише приціл; відкрита панель «Коментарі» їх більше не блокує.
9. **Невживані ключі** `ptAskPh`, `ptCommentPh`, `fgSendAgent`, `islAskAgent`, `ptCommentTip` лишаються в `i18n.js` (їх тексти пришпилено тестами `i18n-v6-pass2`, `island-words`); прибрати — окремим рішенням.

---

## Спільні правила

- **Робоче дерево — поза `/tmp`** (поруч з основним клоном): живі прогони ганяють там, де їх ганяє контролер.
- **Гілка** — `feat/comment-no-mode` (уже є: `5fadc46` = int `0ebacd2` + злиття документів плану), не гілка збірки: різниця з `0ebacd2` має бути чистою. План лежить на `docs/agent-interaction`; підтягніть його злиттям (лише файли документів):
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com merge --no-edit docs/agent-interaction
  ```
- **Чиї файли.** Правити лише файли з карти нижче і лише правки з таблиці погодження.
- **Правка наявного файлу** — блоком «Знайти / Замінити на».
  - Текст «Знайти» трапляється у файлі рівно один раз; замініть його дослівно.
  - Не знайшовся або знайшовся двічі — зупиніться й повідомте, не імпровізуйте.
  - Кілька блоків поспіль для одного файлу застосовуйте по черзі, згори вниз.
  - «Створити» (`<!-- file: … -->`) — новий файл рівно з блоку.
- **Коміт** (шляхи — буквально, zsh не ділить `$VAR` на слова):
  ```bash
  git add -- <нові файли> ; git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<повідомлення>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>
  ```
  Ніколи `git add -A` / `git add .`, ніколи `push`, `reset`, `rebase`, `amend`, `stash`. Не індексувати `commenter/.impeccable/`, `commenter/node_modules`, `docs/superpowers/specs/2026-10-20-agents-in-canvas-design.md`, `docs/superpowers/specs/2026-11-09-agents-sdk-policy-addendum.md`. Після коміту `git status --short` — без змін у файлах плану.
- **Юніт-прогін** у кожному кроці «червоний» / «зелений» — два набори окремо, як у `package.json` (ніколи голий `node --test`), кожен із тимчасовим `HOME`:
  ```bash
  HOME=$(mktemp -d) node --test tests/*.test.mjs 2>&1 | grep -E '^# (pass|fail)|^not ok'
  HOME=$(mktemp -d) node --test commenter/test/*.test.mjs 2>&1 | grep -E '^# (pass|fail)|^not ok'
  ```
  Числа в кроках — «`tests` X / Y, `commenter` A / B» (pass / fail).
- **Python** — лише з тимчасовим `HOME` і `-B`:
  ```bash
  H=$(mktemp -d) && HOME="$H" python3 -B -m unittest tests.test_comments_role 2>&1 | tail -3
  ```
- **Живий тест** — під спільним замком, по одному файлу на команду, тимчасовий `HOME`, `--import ./tests/live/_env.mjs`, рівно в такій формі:
  ```bash
  L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 5; done && L=1; HOME=$(mktemp -d) node --import ./tests/live/_env.mjs --test tests/live/<файл>.test.mjs; rc=$?; [ -n "$L" ] && rmdir /tmp/deai-live.lock
  ```
  Замок знімає лише той, хто його взяв (`L`).
- **Не чіпати:** порти 8765 і 4317, живе дерево застосунку, справжні `~/.deai`, `~/deai-published`, `~/deai-work`, `~/Liga`, `~/.gitconfig`. Ніяких `pkill` / `killall` за шаблоном (лише PID), ніяких `while pgrep -f`, ніяких `rm -rf`, ніяких мережевих встановлень, жодних записів у Supabase / Jira / Vercel / Teams.
- **Свідок після коміту:** зламати одне місце готовою командою → червоний → `git checkout -- <файл>` → зелений. `git checkout` — лише після коміту.
- **Тексти інтерфейсу** — лише ті, що називає спека: «Агент», «Коментарі», «Що змінити?», «Коментар» (en Agent, Comments, What should change?, Comment). Жодних нових підписів чи підказок. Коментарі й назви тестів — українською. Публічний репозиторій — без імен, хостів, ключів, абсолютних шляхів.
- **Бандл коментатора** — лише `(cd commenter && npm run build)` з джерел цього дерева; esbuild — локальний (`commenter/node_modules`). Нема — стоп, питання контролеру.

## Погодження

Рядки погоджує контролер, коли пересилає SHA цього плану разом зі слотом; рядок 2 (файли ДС) — ще й сесія ДС. Без відповіді контролера не виконуйте.

| # | Файл | Правка | Завдання | Погодження |
|---|---|---|---|---|
| 1 | `commenter/src/comment-layer.js`, бандл `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | опція хоста `host.live`: приціл на один коментар, ⌥-жест (`host.gesture`), чернетка піна, Tab міняє адресата, плейсхолдер за адресатом, пін у точці кліку (`meta.anchor`), Esc закриває форму з чернеткою; без `host.live` — байт у байт як було | 1 | контролер |
| 2 | `app/ds-island.js`, `app/ds.css`, `app/ds-gallery.js`, `tests/_ds-ref/*` | необовʼязковий `agent.counter` — лічильник окремою кнопкою поруч із пігулкою (`.ds-island__counter`); без нього розмітка та сама; вітрина — один новий випадок `island/counter/open`; еталон вітрини оновлено лише в розділі острівця | 2, 5 | файли ДС: контролер і сесія ДС |
| 3 | `app/app.js`, `app/island.js`, `app/island-agent.js`, `app/island-host.js`, `app/serve.py`, `app/i18n.js`, `app/cmt-form.js`, `app/shell-palette.js` | приціл `cmtAim` замість `pinAud`/`gArmed` і памʼяті `dc-cmt-aud`; C, G, пігулка, ⌘K → приціл; «Коментарі» → лише панель; лічильник → панель «Агент»; «+» прибрано; рамка — `live`, `enterSends`, `gesture`; підписи «Агент» / «Коментарі», значки `agent` / `comment`; плейсхолдери «Що змінити?» / «Коментар» | 3 | контролер |
| 4 | юніт і Python: `commenter/test/live-host.test.mjs` (новий), `commenter/test/canvas-compose.test.mjs`, `commenter/test/pin-audience.test.mjs`, `tests/ds-island.test.mjs`, `tests/comment-aim-wiring.test.mjs` (новий), `tests/comments-wiring.test.mjs`, `tests/island.test.mjs`, `tests/island-agent.test.mjs`, `tests/inline-confirm.test.mjs`, `tests/cmt-form.test.mjs`, `tests/shell-palette.test.mjs`, `tests/spaces-wiring.test.mjs`, `tests/fixtures/legacy-golden/palette-*.json` (3), `tests/test_comments_role.py` | старі перевірки, що пришпилювали C → «Коментарі», G → адресат, памʼять вибору й «+», переписано на нову поведінку (не видалено); нові охоронці | 1–3 | контролер |
| 5 | живі: `tests/live/agent-interaction.test.mjs` (новий) і змінені за грепом (див. «Карта файлів») | нова поведінка; приціл одноразовий; адресат чипом у формі | 4 | контролер |
| — | `ext-shell.js`, `PREVIEW_HOST_ARG`, `app/vendor/dual-store.js`, `app/overview-pins.js`, `app/tokens.css`, `app/agent-mark.js`, `app/index.html` | **нічого** | — | — |

## Що міняється (поведінка)

| Дія | Було (0.41) | Стало (0.42) |
|---|---|---|
| Клік у «Макеті» без ⌥ і без прицілу | прототип | прототип (без змін) |
| ⌥-клік («Макет», «Огляд», «Флоу») | прототип / полотно | форма коментаря на елементі чи кадрі, чернетка піна в точці кліку; прототип і полотно ⌥-натискань не бачать; у проході «Флоу» ⌥ не діє |
| C | «Коментарі» + інструмент «команді» (`setAudience('project')`) | приціл на ОДИН коментар у шарі поточного виду; панелей не відкриває; повторне C — знімає |
| G, пігулка «Агент», «+» | панель «Агент» + інструмент «агенту» | G і пігулка — те саме, що C; «+» нема |
| Лічильник пігулки | частина пігулки | окрема кнопка: панель «Агент» (`aria-pressed` = панель відкрита) |
| Кнопка «Коментарі» острівця | панель + озброєння C | лише панель |
| Адресат | інструмент C/G, памʼять `dc-cmt-aud` | перемикач у формі «Агент / Коментарі», щоразу «Агент»; Tab міняє; без команди — перемикача нема, пін агента |
| Форма | ⌘↵ шле | Enter шле, Shift+Enter — рядок, Esc — скасувати (форма й чернетка зникають) |
| Після відкриття форми | режим лишався | приціл знято (`commentMode === false`) |
| Esc в оболонці | закриває «Коментарі» разом із прицілом | спершу знімає приціл, далі — панель |
| Flow-клавіші | вимкнені, поки відкрита «Коментарі» чи озброєно G | вимкнені лише під прицілом |
| Превʼю | — | без змін |

## Карта файлів

| Файл | Завдання |
|---|---|
| `commenter/src/comment-layer.js`; бандл `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` (збіркою) | 1 |
| `commenter/test/live-host.test.mjs` (новий), `commenter/test/canvas-compose.test.mjs`, `commenter/test/pin-audience.test.mjs` | 1 |
| `app/ds-island.js`, `app/ds.css`, `app/ds-gallery.js`, `tests/ds-island.test.mjs` | 2 |
| `app/app.js`, `app/island.js`, `app/island-agent.js`, `app/island-host.js`, `app/serve.py`, `app/i18n.js`, `app/cmt-form.js`, `app/shell-palette.js` | 3 |
| `tests/comment-aim-wiring.test.mjs` (новий), `tests/comments-wiring.test.mjs`, `tests/island.test.mjs`, `tests/island-agent.test.mjs`, `tests/inline-confirm.test.mjs`, `tests/cmt-form.test.mjs`, `tests/shell-palette.test.mjs`, `tests/spaces-wiring.test.mjs`, `tests/fixtures/legacy-golden/palette-behind.json`, `tests/fixtures/legacy-golden/palette-off.json`, `tests/fixtures/legacy-golden/palette-sync-unpublished.json`, `tests/test_comments_role.py` | 3 |
| `tests/live/agent-interaction.test.mjs` (новий), `tests/live/pin-tools.test.mjs` (переписано цілком), `tests/live/_flow-fixture.mjs`, `tests/live/agent-sources.test.mjs`, `tests/live/claude-status.test.mjs`, `tests/live/commenter-shot-local.test.mjs`, `tests/live/comments-panel.test.mjs`, `tests/live/comments-team.test.mjs`, `tests/live/comments.test.mjs`, `tests/live/flow-2c-e2e.test.mjs`, `tests/live/flow-2g1-ui.test.mjs`, `tests/live/flow-2g1.test.mjs`, `tests/live/flow-2g3.test.mjs`, `tests/live/flow-comments.test.mjs`, `tests/live/flow-edits.test.mjs`, `tests/live/flow-export.test.mjs`, `tests/live/flow-mode.test.mjs`, `tests/live/flow-walk.test.mjs`, `tests/live/frame-nav-commenter.test.mjs`, `tests/live/frame-scale.test.mjs`, `tests/live/island-wave4.test.mjs`, `tests/live/module-tools.test.mjs`, `tests/live/overview-comments.test.mjs`, `tests/live/preview-comments.test.mjs`, `tests/live/shell-typing.test.mjs`, `tests/live/tabs.test.mjs` | 4 |
| `tests/_ds-ref/*` (оновлення еталона вітрини) | 5 |

**Греп по всьому `tests/live`** (C/G, `setCommentMode`, `commentMode`, `pinAud`, `askagent`, «+», плейсхолдери, чипи адресата, лічильник) дав 44 файли. Із них змінено 25 (вище, крім нового); решту 19 перевірено читанням — їх поведінка не залежить від того, що міняє план (піни без `host.live`, превʼю, кнопка «Коментарі» лише відкриває панель): `_team-env.mjs`, `canvas`, `iterations-list`, `agent-task-edit`, `comment-goto`, `commenter-canvas-compose`, `commenter-context`, `commenter-golden`, `commenter-heavy`, `commenter-host`, `commenter-pin-audience`, `commenter-shot-real`, `commenter-shot-size`, `commenter-shot`, `commenter-theme`, `offscreen-pin`, `pin-click-scroll`, `preview-follow`, `preview-inspector`. Повторні грепи на `4c50275` і `0ebacd2` (ширші: ще ⌥/Alt, `KeyC`/`KeyG`, `.compose`, `ds-island__pill`, `data-act="agent"`) нових файлів, що коментують, не дали (нові живі тести планів А/Б/В — `agent-connect`, `agent-show`, `agent-state`, `agents-md`, `connections`, `first-run`, `wizard` — острівця й коментування не чіпають); із нових збігів `flow-view` і `flow-edit` (Alt на полотні) іде в прогін, решта (`find` — ⌘G, `flow-walk-view` — `data-pick` проходу, `shell-palette` — коментар) — ні. Усі 44 + новий + усі, хто імпортує `_flow-fixture.mjs`, читає острівець і вітрину ДС чи тисне Alt на полотні чи в інспекторі, проганяє завдання 5.

---

## Завдання 1: коментатор — живий прототип (`host.live`)

**Файли:**
- Створити: `commenter/test/live-host.test.mjs`
- Змінити: `commenter/test/canvas-compose.test.mjs`, `commenter/test/pin-audience.test.mjs`, `commenter/src/comment-layer.js`
- Збірка: `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`

- [ ] **Крок 0: передумови.**
  ```bash
  git merge-base --is-ancestor 0ebacd2 HEAD && echo base-ok; git diff --name-only 0ebacd2 HEAD; commenter/node_modules/.bin/esbuild --version
  ```
  → `base-ok`; лише `docs/superpowers/plans/2026-12-04-agent-interaction.md` і `docs/superpowers/specs/2026-12-04-agent-interaction-design.md`; `0.25.12`. Інакше — стоп, питання контролеру. Нема esbuild — стоп, питання контролеру. Юніт-прогін → `tests` 4283 / 0, `commenter` 38 / 0. Python (`tests.test_comments_role`) → `Ran 158 tests`, `OK`.

- [ ] **Крок 1: тести.**

<!-- replace: commenter/test/canvas-compose.test.mjs -->
Знайти:
```js
/** Охоронці Т-В5: `host.enterSends` — лише на формі полотна; `openCompose` — лише в режимі полотна. Стережемо текстом джерела. */
```
Замінити на:
```js
/** Охоронці Т-В5: `host.enterSends` — на формі полотна й (0.42, живий хост) у композері «Макета»; `openCompose` — лише в режимі полотна. Стережемо текстом джерела. */
```

<!-- replace: commenter/test/canvas-compose.test.mjs -->
Знайти:
```js
assert.equal((src.match(/this\._enterSends\(\)/g) || []).length, 1, "Enter-надсилає — ЛИШЕ на формі полотна");
```
Замінити на:
```js
assert.equal((src.match(/this\._enterSends\(\)/g) || []).length, 2, "Enter-надсилає — на формі полотна й у композері «Макета», і ЛИШЕ з `host.enterSends`");
```

<!-- replace: commenter/test/pin-audience.test.mjs -->
Знайти:
```js
assert.equal((src.match(/this\._ph\(L,/g) || []).length, 3, "три форми беруть плейсхолдер через _ph");
```
Замінити на:
```js
assert.equal((src.match(/this\._ph\(L,/g) || []).length, 4, "три форми й перемикач адресата (0.42) беруть плейсхолдер через _ph");
```

<!-- file: commenter/test/live-host.test.mjs -->
```js
/** Охоронці «живого прототипу» (0.42, `host.live`): коментар — жест (⌥-клік) або приціл на ОДИН коментар, адресат — у полі.
 *  Без `host.live` (сторінка без хоста, превʼю) нічого з цього не діє — стережемо текстом джерела, як решта охоронців тут. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "comment-layer.js"), "utf8");
const body = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, from); return src.slice(a, b); };

assert.match(src, /_live\(\) \{ return !!\(this\._hostOpts && this\._hostOpts\.live\); \}/, "живий режим — лише з хостом і лише з `host.live`");
const gesture = body("_gestureOk() {", "_altAim(e) {");
assert.match(gesture, /if \(!this\._live\(\)\) return false;/, "⌥ — лише живий хост");
assert.match(gesture, /if \(this\.anchors && typeof this\.anchors\.active === 'function' && !this\.anchors\.active\(\)\) return false;/, "полотно — лише на екрані");
const aim = body("_altAim(e) {", "_aimDone() {");
assert.match(aim, /e\.altKey && !this\.commentMode && this\._gestureOk\(\) && !this\._sh\.querySelector\('\.compose'\)/,
  "⌥-приціл: утримано ⌥, прицілу нема, хост дозволяє, форма не відкрита");
assert.match(aim, /if \(this\.anchors\) return !!\(typeof this\.anchors\.hit === 'function' && this\.anchors\.hit\(e\.clientX, e\.clientY\)\);/,
  "⌥ всюди (власник 04.12): на полотні — кадр під курсором");
assert.match(body("_aimDone() {", "_liveAud() {"), /if \(!this\._live\(\)\) return;/, "приціл на один коментар — лише в живому хості");
assert.equal((src.match(/this\._aimDone\(\);/g) || []).length, 3, "приціл знімають: форма «Макета», форма полотна, «Кілька»");
assert.match(body("_tabFlip(e, box) {", "_paintDraft(aud) {"), /!this\._live\(\)\) return false;/, "Tab міняє адресата лише в живому хості");
assert.match(body("_paintDraft(aud) {", "_dropDraft() {"), /if \(!this\._live\(\) \|\| !this\._draftAt\) return;/, "чернетка піна — лише в живому хості");

/* Клік: ⌥ — завжди «Елемент»; без ⌥ і без прицілу — нічого (прототип живий). */
const click = body("this._clickHandler = (e) => {", "document.addEventListener('click', this._clickHandler, true);");
assert.match(click, /if \(!this\.commentMode && !alt\) return;/);
assert.match(click, /const mode = alt \? 'element' : this\._mode;/);

/* ⌥-охорона натискань — з хостом (сторінка й полотно); на полотні пише точку натискання для `_canvasClick`; знімається в destroy. */
assert.match(src, /if \(this\._hostOpts\) \{\s*this\._altGuard = /, "охорона ⌥ — лише з хостом");
assert.match(body("this._altGuard = (e) => {", "this._altOff = "), /if \(e\.type === 'pointerdown'\) this\._downAt = \{ x: e\.clientX, y: e\.clientY \};/,
  "полотно: ⌥-натискання не доходить до `_downHandler` — точку пише охорона");
const destroy = body("CommentLayer.destroy = function () {", "CommentLayer._algo");
assert.match(destroy, /window\.removeEventListener\(t, this\._altGuard, true\)/, "destroy знімає охорону ⌥");

/* Пін у точці кліку — лише живий хост; інакше кут елемента + 10, як було. */
assert.match(body("_placePins() {", "_placeCanvasPins() {"), /const a = this\._live\(\) && c\.meta && c\.meta\.anchor;/);

/* Форма закривається лише через `_closeCompose` — разом із чернеткою піна. */
for (const [name, from, to] of [["форма полотна", "_openCanvasCompose(t) {", "_addCanvasComment("], ["композер «Макета»", "_openCompose(el, sel, extra) {", "_withoutOwnClasses("]]) {
  const b = body(from, to);
  assert.ok(!/\bbox\.remove\(\)|existing\.remove\(\)/.test(b), `${name}: без голого remove() — лише _closeCompose`);
}
console.log("live-host: ok");
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `tests` 4283 / 0, `commenter` 36 / 3: падають цілими файлами `commenter/test/canvas-compose.test.mjs`, `commenter/test/live-host.test.mjs`, `commenter/test/pin-audience.test.mjs` (охоронці тексту джерела — нових місць ще нема).

- [ ] **Крок 3: код.** У `commenter/src/comment-layer.js` (20 блоків, згори вниз):

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    @media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}
    /* Режим «полотно» (T-45): позицію несе обгортка .cp (transform на кожен кадр
```
Замінити на:
```js
    @media (prefers-reduced-motion:reduce){.pin{transition:background-color .32s ease-out,color .32s ease-out}}
    /* Чернетка піна (живий хост): поки пишеться коментар — лише показує адресата й точку, кліку не бере. */
    .pin.draft{pointer-events:none}
    /* Режим «полотно» (T-45): позицію несе обгортка .cp (transform на кожен кадр
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      this._clickHandler = (e) => {
        if (!this.commentMode) return;
        if (this._host.contains(e.target)) return; // ignore widget chrome
```
Замінити на:
```js
      this._clickHandler = (e) => {
        /* ⌥-клік (живий хост, `_altAim`): коментар без прицілу — на сторінці завжди «Елемент», на полотні — кадр під курсором; клік далі не йде. */
        const alt = this._altAim(e);
        if (!this.commentMode && !alt) return;
        if (this._host.contains(e.target)) return; // ignore widget chrome
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        if (this._mode === 'multi') { this._toggleMulti(el); return; }
        if (this._mode === 'area' || this._mode === 'text') return; // handled by drag / mouseup
        const sel = (this._lastSel && el.textContent && el.textContent.includes(this._lastSel)) ? this._lastSel : '';
        this._openCompose(el, sel, sel ? { mode: 'text' } : null);
```
Замінити на:
```js
        const mode = alt ? 'element' : this._mode;
        if (mode === 'multi') { this._toggleMulti(el); return; }
        if (mode === 'area' || mode === 'text') return; // handled by drag / mouseup
        const sel = (this._lastSel && el.textContent && el.textContent.includes(this._lastSel)) ? this._lastSel : '';
        /* Живий хост: пін стоїть у точці кліку — `pt` (екранна точка) іде у форму, а з неї — частка всередині елемента (`meta.anchor`). */
        const pt = this._live() && !sel ? { pt: { x: e.clientX, y: e.clientY } } : null;
        this._openCompose(el, sel, sel ? { mode: 'text' } : pt);
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        if (!this.commentMode) return;
        if (this.anchors) { this._canvasHover(e); return; }
        if (this._hoverEl) { this._hoverEl.classList.remove('cl-hl'); this._hoverEl = null; }
        // Only outline elements when you're actually picking elements. In text /
        // area modes the outline is confusing (you're selecting text / a region).
        if (this._mode !== 'element' && this._mode !== 'multi') return;
        const el = e.target;
        if (el && this.target.contains(el) && !this._host.contains(el)) { el.classList.add('cl-hl'); this._hoverEl = el; }
      };
      document.addEventListener('mousemove', this._moveHandler, true);
```
Замінити на:
```js
        const alt = this._altAim(e);
        if (!this.commentMode && !alt) { if (this._altHl) this._setHover(false); return; }   // ⌥ відпустили — рамка жесту зникає
        if (this.anchors) { this._altHl = alt; this._canvasHover(e); return; }
        if (this._hoverEl) { this._hoverEl.classList.remove('cl-hl'); this._hoverEl = null; }
        // Only outline elements when you're actually picking elements. In text /
        // area modes the outline is confusing (you're selecting text / a region).
        if (!alt && this._mode !== 'element' && this._mode !== 'multi') return;
        const el = e.target;
        if (el && this.target.contains(el) && !this._host.contains(el)) { el.classList.add('cl-hl'); this._hoverEl = el; this._altHl = alt; }
      };
      document.addEventListener('mousemove', this._moveHandler, true);
      /* ⌥-жест (живий хост): натискання й відпускання з утриманим ⌥ над сторінкою чи кадром полотна не доходять ні до прототипу
         (меню, що відкривається на mousedown, теж не спрацює), ні до полотна (ні вибору, ні панорами); `click` іде далі, його бере
         `_clickHandler`. Полотно: точку натискання пишемо тут — `_downHandler` (document) уже не почує, а `_canvasClick` за нею відрізняє
         клік від панорами. Відпустили ⌥ чи вікно втратило фокус — рамки нема. */
      if (this._hostOpts) {
        this._altGuard = (e) => {
          if (!this._altAim(e)) return;
          if (e.type === 'pointerdown') this._downAt = { x: e.clientX, y: e.clientY };
          e.preventDefault(); e.stopPropagation();
        };
        this._altOff = (e) => { if ((!e || e.type === 'blur' || e.key === 'Alt') && this._altHl && !this.commentMode) this._setHover(false); };
        ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => window.addEventListener(t, this._altGuard, true));
        window.addEventListener('keyup', this._altOff, true);
        window.addEventListener('blur', this._altOff);
      }
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
          if (compose) { compose.remove(); eaten(); return; }
```
Замінити на:
```js
          if (compose) { this._closeCompose(compose); eaten(); return; }
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      this._addComment(els[0], text, '', { mode: 'multi', fps, count: els.length, rect, shotEl: anc || els[0], at }, aud);
    },
```
Замінити на:
```js
      this._addComment(els[0], text, '', { mode: 'multi', fps, count: els.length, rect, shotEl: anc || els[0], at }, aud);
      this._aimDone();   // живий хост: «Кілька» — теж один коментар на приціл
    },
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    _setHover(on) { if (!on && this._hoverEl) { this._hoverEl.classList.remove('cl-hl'); this._hoverEl = null; } },
```
Замінити на:
```js
    _setHover(on) {
      if (!on && this._hoverEl) { this._hoverEl.classList.remove('cl-hl'); this._hoverEl = null; }
      if (!on && this.anchors) this._canvasHoverOff();
      if (!on) this._altHl = false;
    },
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    _openCanvasCompose(t) {
      const existing = this._sh.querySelector('.compose'); if (existing) existing.remove();
      // Повний відбиток і HTML — у фоні, поки людина друкує (прихована рамка).
```
Замінити на:
```js
    _openCanvasCompose(t) {
      const existing = this._sh.querySelector('.compose'); if (existing) this._closeCompose(existing);
      // Повний відбиток і HTML — у фоні, поки людина друкує (прихована рамка).
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      box.innerHTML = `${cselHTML(L.target ? tgt : 'on ' + tgt, this._pinMark())}<textarea placeholder="${esc(this._ph(L, 'Leave a change request…'))}"></textarea>
        ${this._audChipsHTML()}<div class="row"><button class="cancel">${esc(L.cancel || 'Cancel')}</button><button class="primary save">${esc(L.submit || 'Comment')}</button></div>`;
      this._sh.appendChild(box); this._wireAudChips(box);
```
Замінити на:
```js
      box.innerHTML = `${cselHTML(L.target ? tgt : 'on ' + tgt, this._pinMark())}<textarea placeholder="${esc(this._ph(L, 'Leave a change request…', this._liveAud()))}"></textarea>
        ${this._audChipsHTML()}<div class="row"><button class="cancel">${esc(L.cancel || 'Cancel')}</button><button class="primary save">${esc(L.submit || 'Comment')}</button></div>`;
      this._sh.appendChild(box); this._wireAudChips(box, () => this._onAudPick(box, L, 'Leave a change request…'));
      /* Живий хост: чернетка піна — у точці кліку (частка `anchor` у прямокутнику цілі, як ставить пін постачальник полотна). */
      const a = t.anchor;
      this._draftAt = a && Number.isFinite(a.fx) && Number.isFinite(a.fy) ? { x: r.left + a.fx * r.width, y: r.top + a.fy * r.height } : { x: r.left + 10, y: r.top + 10 };
      this._paintDraft(this._pickedAud(box));
      this._aimDone();
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._enterSends()) return;
        e.preventDefault(); box.querySelector('.save').click();
      });
      box.querySelector('.cancel').onclick = () => box.remove();
      box.querySelector('.save').onclick = () => {
        const text = ta.value.trim(); if (!text) return;
        const aud = this._pickedAud(box); if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
        this._addCanvasComment(t, text, aud); box.remove();
```
Замінити на:
```js
        if (this._tabFlip(e, box)) return;
        if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._enterSends()) return;
        e.preventDefault(); box.querySelector('.save').click();
      });
      box.querySelector('.cancel').onclick = () => this._closeCompose(box);
      box.querySelector('.save').onclick = () => {
        const text = ta.value.trim(); if (!text) return;
        const aud = this._pickedAud(box); if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
        this._addCanvasComment(t, text, aud); this._closeCompose(box);
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      const existing = this._sh.querySelector('.compose'); if (existing) existing.remove();
```
Замінити на:
```js
      const existing = this._sh.querySelector('.compose'); if (existing) this._closeCompose(existing);
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      box.innerHTML = `${cselHTML(note, this._pinMark())}<textarea placeholder="${esc(this._ph(L, 'Leave a change request…'))}"></textarea>
        ${this._audChipsHTML()}<div class="row"><button class="cancel">${esc(L.cancel || 'Cancel')}</button><button class="primary save">${esc(L.submit || 'Comment')}</button></div>`;
      this._sh.appendChild(box); this._wireAudChips(box);
```
Замінити на:
```js
      box.innerHTML = `${cselHTML(note, this._pinMark())}<textarea placeholder="${esc(this._ph(L, 'Leave a change request…', this._liveAud()))}"></textarea>
        ${this._audChipsHTML()}<div class="row"><button class="cancel">${esc(L.cancel || 'Cancel')}</button><button class="primary save">${esc(L.submit || 'Comment')}</button></div>`;
      this._sh.appendChild(box); this._wireAudChips(box, () => this._onAudPick(box, L, 'Leave a change request…'));
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      const ta = box.querySelector('textarea'); ta.focus();
      ta.addEventListener('keydown', (e) => { if (isCmdEnter(e)) { e.preventDefault(); box.querySelector('.save').click(); } });
      box.querySelector('.cancel').onclick = () => box.remove();
      box.querySelector('.save').onclick = () => {
        const text = ta.value.trim(); if (!text) return;
        const aud = this._pickedAud(box); if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
        this._addComment(el, text, sel, Object.assign({}, extra, { at }), aud); box.remove();
```
Замінити на:
```js
      /* Живий хост: точка кліку → частка всередині елемента (`meta.anchor`, як на полотні); чернетка піна стоїть там, де стане пін. */
      const pt = extra && extra.pt;
      const anchor = this._live() && pt && r.width > 0 && r.height > 0
        ? { fx: Math.min(1, Math.max(0, (pt.x - r.left) / r.width)), fy: Math.min(1, Math.max(0, (pt.y - r.top) / r.height)) } : null;
      this._draftAt = anchor ? { x: pt.x, y: pt.y } : { x: r.left + 10, y: r.top + 10 };
      this._paintDraft(this._pickedAud(box));
      this._aimDone();
      const ta = box.querySelector('textarea'); ta.focus();
      ta.addEventListener('keydown', (e) => {
        if (isCmdEnter(e)) { e.preventDefault(); box.querySelector('.save').click(); return; }
        if (this._tabFlip(e, box)) return;
        if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._enterSends()) return;
        e.preventDefault(); box.querySelector('.save').click();
      });
      box.querySelector('.cancel').onclick = () => this._closeCompose(box);
      box.querySelector('.save').onclick = () => {
        const text = ta.value.trim(); if (!text) return;
        const aud = this._pickedAud(box); if (aud && !this._pinAudNow()) this._emit('onAudiencePick', aud);
        const { pt: _pt, ...rest } = extra || {};
        this._addComment(el, text, sel, Object.assign({}, rest, { at }, anchor ? { anchor } : null), aud); this._closeCompose(box);
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
      if (extra && extra.count) ctx.meta.count = extra.count;
      // TD-36: заголовок (там може бути ПІБ) пишемо лише в локальний пін; командний їде в спільне сховище без нього.
```
Замінити на:
```js
      if (extra && extra.count) ctx.meta.count = extra.count;
      if (extra && extra.anchor) ctx.meta.anchor = extra.anchor;   // живий хост: точка кліку — частка всередині елемента (як на полотні)
      // TD-36: заголовок (там може бути ПІБ) пишемо лише в локальний пін; командний їде в спільне сховище без нього.
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
        p.style.left = (r.left + 10) + 'px'; p.style.top = (r.top + 10) + 'px';
```
Замінити на:
```js
        /* Живий хост: пін із точкою кліку (`meta.anchor`, частки) — у ній; без неї — як було, кут елемента + 10. */
        const a = this._live() && c.meta && c.meta.anchor;
        const ax = a && Number.isFinite(a.fx) && Number.isFinite(a.fy);
        p.style.left = (ax ? r.left + a.fx * r.width : r.left + 10) + 'px'; p.style.top = (ax ? r.top + a.fy * r.height : r.top + 10) + 'px';
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    _ph(L, fallback) {
      const a = this._pinAudNow(), k = a === 'local' ? 'placeholderLocal' : a === 'project' ? 'placeholderProject' : '';
      return (k && L[k]) || L.placeholder || fallback;
    },
```
Замінити на:
```js
    _ph(L, fallback, aud) {
      const a = aud !== undefined ? aud : this._pinAudNow(), k = a === 'local' ? 'placeholderLocal' : a === 'project' ? 'placeholderProject' : '';
      return (k && L[k]) || L.placeholder || fallback;
    },
    /* ---- Живий прототип (Deai 0.42, `host.live`): коментар — жест, а не режим ----
       Без `host.live` (сторінка без хоста, превʼю) нічого з цього не діє: режим коментування — як був, до вимкнення. */
    _live() { return !!(this._hostOpts && this._hostOpts.live); },
    /** ⌥-приціл дозволено зараз: лише живий хост, полотно — лише на екрані, і лише коли хост каже «так» (`host.gesture`: функція чи булеве). */
    _gestureOk() {
      const h = this._hostOpts;
      if (!this._live()) return false;
      if (this.anchors && typeof this.anchors.active === 'function' && !this.anchors.active()) return false;
      try { return !!(typeof h.gesture === 'function' ? h.gesture() : h.gesture); } catch (e) { return false; }
    },
    /** Подія миші з утриманим ⌥, що цілиться в сторінку чи кадр полотна, поки прицілу нема: форма не відкрита, ціль — не наш шар;
     *  на полотні — кадр під курсором (`anchors.hit`: сам кадр, а не UI оболонки над ним), на сторінці — елемент цілі. */
    _altAim(e) {
      if (!(e && e.altKey && !this.commentMode && this._gestureOk() && !this._sh.querySelector('.compose')
        && e.target && e.target.nodeType === 1 && !this._host.contains(e.target))) return false;
      if (this.anchors) return !!(typeof this.anchors.hit === 'function' && this.anchors.hit(e.clientX, e.clientY));
      return this.target.contains(e.target);
    },
    /** Живий хост: приціл діє на ОДИН коментар — форма відкрилась (чи «Кілька» надіслано), приціл знято, режим знову «Елемент». */
    _aimDone() {
      if (!this._live()) return;
      if (this.commentMode) this._armComment(false);
      if (this._mode !== 'element') {
        this._mode = 'element';
        this._sh.querySelectorAll('.mode:not(.mstop):not(.mfreeze)').forEach((x) => x.classList.toggle('active', x.getAttribute('data-mode') === 'element'));
      }
    },
    /** Адресат нової форми до вибору: перемикач (≥ 2 аудиторії) — типовий; канал без команди (`local`) — агент; одна аудиторія — вона. */
    _liveAud() {
      if (!this._live()) return undefined;
      const auds = this._formAuds();
      if (auds.length && !this._pinAudNow()) return this._defaultAud(auds);
      if (this.appLocal) return 'local';
      const raw = this.opts && Array.isArray(this.opts.audiences) ? this.opts.audiences.filter((x) => x && typeof x.id === 'string' && x.id) : [];
      return raw.length === 1 ? raw[0].id : undefined;
    },
    /** Перемикач адресата змінився: плейсхолдер і чернетка піна — за новим адресатом, фокус — назад у поле. */
    _onAudPick(box, L, fallback) {
      if (!this._live()) return;
      const aud = this._pickedAud(box);
      const ta = box.querySelector('textarea');
      if (ta) { ta.setAttribute('placeholder', this._ph(L, fallback, aud)); ta.focus(); }
      this._paintDraft(aud);
    },
    /** Tab у полі (живий хост, є перемикач) — наступний адресат; без перемикача Tab лишається звичайним. */
    _tabFlip(e, box) {
      if (e.key !== 'Tab' || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || !this._live()) return false;
      const bs = Array.from(box.querySelectorAll('.caud-b'));
      if (bs.length < 2) return false;
      e.preventDefault();
      const i = bs.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
      bs[(i + (e.shiftKey ? bs.length - 1 : 1)) % bs.length].click();
      return true;
    },
    /** Чернетка піна (живий хост): адресата видно формою ще до надсилання — агент із маркою, команда — паперова бульбашка; без номера. */
    _paintDraft(aud) {
      if (!this._live() || !this._draftAt) return;
      let p = this._draft;
      if (!p) { p = this._draft = document.createElement('div'); p.className = 'pin draft'; p.setAttribute('aria-hidden', 'true'); this._pins.appendChild(p); }
      this._paintPin(p, { label: '', mark: this._markOf({ _aud: aud || this._liveAud() }), ids: [] });
      p.style.left = this._draftAt.x + 'px'; p.style.top = this._draftAt.y + 'px';
    },
    _dropDraft() { if (this._draft) { this._draft.remove(); this._draft = null; } this._draftAt = null; },
    /** Закрити форму піна (надіслано, «Скасувати», Esc, нова форма): разом із нею зникає чернетка піна. */
    _closeCompose(box) { if (box) box.remove(); this._dropDraft(); },
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    /** Чипи: один натиснутий; рядок під ними — `note` вибраної аудиторії (напр. «команда бачить це в превʼю»). */
    _wireAudChips(box) {
```
Замінити на:
```js
    /** Чипи: один натиснутий; рядок під ними — `note` вибраної аудиторії (напр. «команда бачить це в превʼю»). `onPick` — після кліку. */
    _wireAudChips(box, onPick) {
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
          sync();
        };
```
Замінити на:
```js
          sync();
          if (typeof onPick === 'function') onPick();
        };
```

<!-- replace: commenter/src/comment-layer.js -->
Знайти:
```js
    if (this._host) this._host.remove();
```
Замінити на:
```js
    if (this._altGuard) ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => window.removeEventListener(t, this._altGuard, true));
    if (this._altOff) { window.removeEventListener('keyup', this._altOff, true); window.removeEventListener('blur', this._altOff); }
    if (this._host) this._host.remove();
    this._draft = null; this._draftAt = null;
```

- [ ] **Крок 4: бандл.**
  ```bash
  (cd commenter && npm run build) && git status --short -- app/vendor commenter/build-stamp.json && shasum -a 256 app/vendor/comment-layer.min.js | cut -c1-16
  ```
  → змінено `app/vendor/comment-layer.min.js` і `commenter/build-stamp.json`; хеш бандла — `cc91695ace2c4373` (той самий, що в збірці плану; `build-stamp.json` → `"comment-layer.min.js": "cc91695ace2c43736857875e15457e2e10448de0787d827d0ac7e1380d1ba1a2"`). Інший хеш — стоп, звіт контролеру (інша версія esbuild чи інше джерело).

- [ ] **Крок 5: зелений.** Юніт-прогін → `tests` 4283 / 0, `commenter` 39 / 0.

- [ ] **Крок 6: коміт.**
  ```bash
  git add -- commenter/test/live-host.test.mjs ; git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(commenter): живий прототип (host.live) — приціл на один коментар, ⌥-жест, чернетка піна, Tab міняє адресата, пін у точці кліку (0.42)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- commenter/src/comment-layer.js app/vendor/comment-layer.min.js commenter/build-stamp.json commenter/test/live-host.test.mjs commenter/test/canvas-compose.test.mjs commenter/test/pin-audience.test.mjs
  ```

- [ ] **Крок 7: свідок.** Живий режим без `host.live`:
  ```bash
  perl -pi -e 's/return !!\(this\._hostOpts && this\._hostOpts\.live\);/return !!this._hostOpts;/' commenter/src/comment-layer.js
  ```
  Юніт-прогін → `tests` 4299 / 1 («штамп збірки відповідає поточному commenter/src»), `commenter` 38 / 1 (`commenter/test/live-host.test.mjs`). Потім `git checkout -- commenter/src/comment-layer.js` → `tests` 4283 / 0, `commenter` 39 / 0.

---

## Завдання 2: ДС — лічильник острівця окремою кнопкою

**Файли:**
- Змінити: `tests/ds-island.test.mjs`, `app/ds-island.js`, `app/ds.css`, `app/ds-gallery.js`

`agent.counter = { label, pressed, attrs }` — необовʼязковий. Є — число (`agent.count`) стоїть не в пігулці, а окремою кнопкою `button.ds-island__counter[data-island="count"]` одразу після пігулки, з `aria-pressed`, `aria-label` і `data-tip` = `label`; `setIslandAgent` оновлює і її. Нема — розмітка байт у байт та сама (вітрина, еталон і превʼю не міняються, крім нового випадку вітрини). Правило `ds.css` — скидання кнопки, наведення, натиснутий стан `--ds-selected`, `focus-visible`; літералів поза токенами нема. Новий випадок вітрини `island/counter/open` потрібен охоронцю `tests/ds-vocab.test.mjs` («кожен клас `ds.css` хтось малює»); еталон `tests/_ds-ref` оновлює завдання 5.

- [ ] **Крок 1: тести.**

<!-- replace: tests/ds-island.test.mjs -->
Знайти:
```js
    "рядок в інертному документі (DOMParser, <template>) — нічого");
});

```
Замінити на:
```js
    "рядок в інертному документі (DOMParser, <template>) — нічого");
});

/* ---- Deai 0.42: лічильник окремою кнопкою (`agent.counter`) ---- */
test("0.42: `agent.counter` — бейдж у сусідній кнопці `.ds-island__counter[data-island=count]`, а не в пігулці; aria-pressed, aria-label, data-tip, attrs", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, pressed: true,
    attrs: 'data-act="askagent"', counter: { label: "Agent panel", pressed: true, attrs: 'data-act="agent"' } }) });
  const pill = html.slice(html.indexOf('<button type="button" class="ds-island__pill"'), html.indexOf("</button>") + 9);
  assert.doesNotMatch(pill, /ds-island__count|ds-badge/, "у пігулці бейджа нема");
  assert.match(pill, /data-act="askagent" aria-pressed="true"/, "пігулка натиснута за agent.pressed (приціл)");
  assert.match(html, /<\/button><button type="button" class="ds-island__counter" data-island="count" data-act="agent" aria-pressed="true" aria-label="Agent panel" data-tip="Agent panel"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/button>/,
    "лічильник — одразу за пігулкою, натиснутий за counter.pressed (панель)");
  assert.equal((html.match(/data-island="count"/g) || []).length, 1);
  const off = islandHTML({ agent: agent("idle", { count: { text: 0 }, counter: { label: "Agent panel" } }) });
  assert.match(off, /class="ds-island__counter" data-island="count" aria-pressed="false" aria-label="Agent panel"/, "без pressed — false, без attrs — нічого зайвого");
  assert.match(off, /ds-badge[^>]*>0<\/span><\/button>/, "нуль лишається видимим");
});

test("0.42: без `counter` розмітка байт у байт як було — бейдж лишається в пігулці (`.ds-island__count`)", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, alert: "2 checks pending", pressed: true }) });
  assert.match(html, /<span class="ds-island__count"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/span><span class="ds-island__alert" aria-hidden="true"><\/span><\/button><\/div>/);
  assert.doesNotMatch(html, /ds-island__counter|data-island="count"/);
});

test("0.42: setIslandAgent — з лічильником оновлює його бейдж і aria-pressed, без нього — `.ds-island__count` у пігулці (як було)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const set = src.slice(src.indexOf("export function setIslandAgent("));
  assert.match(set, /const counter = island\.querySelector\('\[data-island="count"\]'\);/);
  assert.match(set, /if \(counter\) \{ counter\.innerHTML = countHTML\(agent\.count\); counter\.setAttribute\("aria-pressed", String\(!!agent\.counter\?\.pressed\)\); \}/);
  assert.match(set, /else pill\.querySelector\("\.ds-island__count"\)\.innerHTML = countHTML\(agent\.count\);/);
});

```

- [ ] **Крок 2: червоний.** Юніт-прогін → `tests` 4284 / 2: два нові тести «0.42» у `tests/ds-island.test.mjs` (`agent.counter` — бейдж у сусідній кнопці…; `setIslandAgent` — з лічильником…); `commenter` 39 / 0.

- [ ] **Крок 3: код.**

<!-- replace: app/ds-island.js -->
Знайти:
```js

function agentHTML(agent) {
```
Замінити на:
```js

/** Лічильник окремою кнопкою (`agent.counter`, Deai 0.42): бейдж поруч із пігулкою, а не в ній; `label` — доступна назва й підказка. */
function counterHTML(agent) {
  const c = agent.counter;
  return `<button type="button" class="ds-island__counter" data-island="count"${extra(c.attrs)} aria-pressed="${!!c.pressed}"`
    + ` aria-label="${esc(c.label)}" data-tip="${esc(c.label)}">${countHTML(agent.count)}</button>`;
}

function agentHTML(agent) {
```

<!-- replace: app/ds-island.js -->
Знайти:
```js
    + `<span class="ds-island__count">${countHTML(agent.count)}</span>${alertHTML(agent.alert)}</button>${add}</div>`;
```
Замінити на:
```js
    + `${agent.counter ? "" : `<span class="ds-island__count">${countHTML(agent.count)}</span>`}${alertHTML(agent.alert)}</button>`
    + `${agent.counter ? counterHTML(agent) : ""}${add}</div>`;
```

<!-- replace: app/ds-island.js -->
Знайти:
```js
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `attrs` — довірені атрибути викликача на пігулці (`agent.attrs`) і «+»
 * (`agent.add.attrs`), сталі: `setIslandAgent` їх не міняє. `chips` (`[{ label, icon, attrs }]`) — лише в `done`, з видимим
```
Замінити на:
```js
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `counter` — `{ label, pressed, attrs }`: бейдж `count` окремою кнопкою поруч
 * із пігулкою, а не в ній (Deai 0.42; тоді «+» викликач не дає); `attrs` — довірені атрибути викликача на пігулці (`agent.attrs`),
 * «+» (`agent.add.attrs`) і лічильнику (`agent.counter.attrs`), сталі: `setIslandAgent` їх не міняє. `chips` (`[{ label, icon, attrs }]`) — лише в `done`, з видимим
```

<!-- replace: app/ds-island.js -->
Знайти:
```js
  pill.querySelector(".ds-island__count").innerHTML = countHTML(agent.count);
```
Замінити на:
```js
  const counter = island.querySelector('[data-island="count"]');
  if (counter) { counter.innerHTML = countHTML(agent.count); counter.setAttribute("aria-pressed", String(!!agent.counter?.pressed)); }
  else pill.querySelector(".ds-island__count").innerHTML = countHTML(agent.count);
```

<!-- replace: app/ds.css -->
Знайти:
```css
.ds-island__count{display:contents}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```
Замінити на:
```css
.ds-island__count{display:contents}
/* лічильник окремою кнопкою (Deai 0.42, `agent.counter`): бейдж поруч із пігулкою, відкриває й закриває панель «Агент» */
.ds-island__counter{--_h:var(--ds-h-3);display:inline-grid;place-items:center;flex:none;min-width:var(--_h);height:var(--_h);padding:0 var(--ds-g-2);
  border:0;border-radius:var(--ds-r-full);background:transparent;color:var(--ds-fg-1);font:inherit;cursor:pointer}
.ds-island__counter:is(:hover,[data-ds-force~="hover"]){background:var(--ds-hover)}
.ds-island__counter[aria-pressed="true"]{background:var(--ds-selected)}
.ds-island__counter:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

<!-- replace: app/ds-gallery.js -->
Знайти:
```js
    { component: "island", variant: "done", state: "chips", html: isl("done", "done", {}, ISLAND_CHIPS) },
  ];
```
Замінити на:
```js
    { component: "island", variant: "done", state: "chips", html: isl("done", "done", {}, ISLAND_CHIPS) },
    /* Deai 0.42: лічильник окремою кнопкою поруч із пігулкою (панель «Агент»), без «+» */
    { component: "island", variant: "counter", state: "open", html: isl("counter", "idle", { add: undefined, pressed: true, count: { text: 3, tone: "warn" }, counter: { label: "Agent panel", pressed: true } }) },
  ];
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `tests` 4286 / 0, `commenter` 39 / 0.

- [ ] **Крок 5: коміт.**
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): острівець — лічильник окремою кнопкою (agent.counter), вітрина показує його (0.42)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-island.js app/ds.css app/ds-gallery.js tests/ds-island.test.mjs
  ```

- [ ] **Крок 6: свідок.** Лічильник без натиснутого стану:
  ```bash
  perl -pi -e 's/aria-pressed="\$\{!!c\.pressed\}"/aria-pressed="false"/' app/ds-island.js
  ```
  Юніт-прогін → `tests` 4299 / 1: «0.42: `agent.counter` — бейдж у сусідній кнопці `.ds-island__counter[data-island=count]`, а не в пігулці…»; `commenter` 39 / 0. Потім `git checkout -- app/ds-island.js` → `tests` 4286 / 0, `commenter` 39 / 0.

---

## Завдання 3: хост — приціл замість інструмента, адресат у полі, острівець

**Файли:**
- Створити: `tests/comment-aim-wiring.test.mjs`
- Змінити (тести): `tests/comments-wiring.test.mjs`, `tests/island.test.mjs`, `tests/island-agent.test.mjs`, `tests/inline-confirm.test.mjs`, `tests/cmt-form.test.mjs`, `tests/shell-palette.test.mjs`, `tests/spaces-wiring.test.mjs`, `tests/fixtures/legacy-golden/palette-behind.json`, `tests/fixtures/legacy-golden/palette-off.json`, `tests/fixtures/legacy-golden/palette-sync-unpublished.json`, `tests/test_comments_role.py`
- Змінити (код): `app/island-agent.js`, `app/island.js`, `app/island-host.js`, `app/app.js`, `app/serve.py`, `app/i18n.js`, `app/cmt-form.js`, `app/shell-palette.js`

Хост і острівець — одним комітом: `app.js` передає острівцю `aim`/`panel`, а `island.js` / `island-agent.js` їх читають; окремо вони не живуть. Три файли `legacy-golden` — рівно те, що дає `UPDATE_GOLDEN=1` для `tests/shell-palette.test.mjs` (по рядку: `"act": "comments"` → `"act": "askagent"`); тут вони — блоками.

- [ ] **Крок 1: тести.**

<!-- file: tests/comment-aim-wiring.test.mjs -->
```js
/**
 * «Коментар без режиму» (0.42), проводка в `app/app.js`, яку юніти моделей не бачать (`app.js` не імпортується в Node): C, G і пігулка
 * «Агент» — приціл на ОДИН коментар (`toggleAim`), кнопка «Коментарі» — лише панель, подія `mode` панелей не чіпає, адресат — у полі
 * (без памʼяті). Поведінку наживо — `tests/live/comments-team.test.mjs` і суміжні; тут — що проводка саме така.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DICT } from "../app/i18n.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const serve = readFileSync(new URL("../app/serve.py", import.meta.url), "utf8");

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
/** Рядок дії `BAR_ACTIONS` за ключем (разом із тілом до наступної дії: тіло `comments` — кілька рядків). */
const act = (key) => {
  const i = src.search(new RegExp(`^  ${key}: `, "m"));
  assert.ok(i >= 0, `у BAR_ACTIONS нема ${key}`);
  return src.slice(i, src.indexOf("\n  /*", i));
};

test("0.42: toggleAim і aimOff є; C/G/пігулка/⌘K — `BAR_ACTIONS.askagent` → toggleAim()", () => {
  assert.match(src, /^function toggleAim\(\) \{/m);
  assert.match(src, /^function aimOff\(\) \{/m);
  assert.match(act("askagent"), /askagent: \(\) => \{ toggleAim\(\); \},/);
  const t = fn("toggleAim");
  assert.match(t, /L\.setCommentMode\(on\)/);
  assert.doesNotMatch(t, /openAgent|setCommentsOpen|setAudience/, "приціл не відкриває панелей і не ставить адресата");
  assert.match(t, /walkStop\(\)/, "озброєння зупиняє прохід «Флоу»");
  assert.match(t, /api\.set\(false\)/, "озброєння вимикає інспектор");
});

test("0.42: кнопка «Коментарі» (`comments`) — лише панель: шар не озброює", () => {
  const c = act("comments");
  assert.match(c, /setCommentsOpen\(!cmtOpen\)/);
  assert.doesNotMatch(c, /toggleAim|setCommentMode|askagent|armAsk/);
  assert.doesNotMatch(fn("setCommentsOpen"), /setCommentMode|setAudience|toggleAim|cmtAim/, "панель прицілу не вмикає й не знімає");
});

test("0.42: подія `mode` — лише cmtAim/cmtTool/paintIsland: панелей (Коментарі, Агент) не відкриває й не закриває", () => {
  const ev = fn("onCommentsEvent");
  const i = ev.indexOf("m.ev === 'mode'");
  assert.ok(i > 0);
  const br = ev.slice(i);
  assert.match(br, /cmtAim = /);
  assert.match(br, /cmtTool = /);
  assert.match(br, /paintIsland\(\);/);
  assert.doesNotMatch(br, /setCommentsOpen|closeAgent|closeHistory|cmtOpen = |openAgent|paintComments/);
});

test("0.42: Esc в оболонці — спершу приціл (панель лишається), потім панель «Коментарі»", () => {
  const aim = src.indexOf("if (cmtFree && cmtAim && ev.key === 'Escape') { ev.preventDefault(); aimOff(); return; }");
  const panel = src.indexOf("if (cmtFree && cmtOpen && ev.key === 'Escape') { setCommentsOpen(false); return; }");
  assert.ok(aim > 0 && panel > 0, "обидва рядки Esc є");
  assert.ok(aim < panel, "приціл — раніше за панель");
});

test("0.42: клавіші C і G (оболонка й рамка) — обидві `askagent`; `comments` клавішею не викликається", () => {
  assert.match(src, /\(\['c', 'g'\]\.includes\(ev\.key\.toLowerCase\(\)\) \|\| ev\.code === 'KeyC' \|\| ev\.code === 'KeyG'\)\) \{\s*ev\.preventDefault\(\); BAR_ACTIONS\.askagent\(\); return;/);
  const fk = fn("frameCmtKey");
  assert.match(fk, /k === 'c' \|\| ev\.code === 'KeyC' \|\| k === 'g' \|\| ev\.code === 'KeyG'\) \{ ev\.preventDefault\(\); ev\.stopPropagation\(\); BAR_ACTIONS\.askagent\(\); \}/);
  assert.doesNotMatch(fk, /BAR_ACTIONS\.comments/);
});

test("0.42: приціл знімається на екрані «Задачі», в чистому перегляді, при інструменті модуля, інспекторі й проході", () => {
  for (const f of ["enterHome", "toggleClean", "openModTool", "walkStart"]) assert.match(fn(f), /aimOff\(\);/, f);
  assert.match(act("inspector"), /if \(!api\.on\) aimOff\(\);/, "увімкнення інспектора знімає приціл");
  assert.match(fn("cmtViewSwitch"), /cmtAim = false; cmtTool = null;/, "перемикання виду — теж");
});

test("0.42: острівець: пігулка — приціл (aim), лічильник — панель «Агент» (panel); режими — за cmtAim; «+» нема", () => {
  const pa = fn("paintIslandAgent");
  assert.match(pa, /aim: cmtAim, panel: agentOpen,/);
  assert.doesNotMatch(pa, /addPressed|gArmed/);
  assert.match(fn("paintIsland"), /aim: cmtAim,/);
  assert.match(fn("paintComments"), /cmtTool = cmtAim && !homeOpen \? readTool\(cmtLayer\(\)\) : null;/);
});

test("0.42: Flow-клавіші не блокує відкрита панель «Коментарі» — лише приціл", () => {
  assert.match(fn("flowKeysEnabled"), /&& !cmtAim && !ev\.repeat/);
  assert.doesNotMatch(fn("flowKeysEnabled"), /cmtOpen|gArmed/);
});

test("0.42: commentsHost — `live: true` і `enterSends: true`, без `defaultAudience`/`onAudiencePick`; памʼяті адресата (pinAud, gArmed, CMT_AUD_KEY, __dcPinAud) не лишилось", () => {
  const h = fn("commentsHost");
  assert.match(h, /\blive: true,/);
  assert.match(h, /\benterSends: true,/);
  assert.doesNotMatch(h, /defaultAudience|onAudiencePick/);
  for (const dead of [/\bpinAud\b/, /\bpinAudOk\b/, /\bgArmed\b/, /\bCMT_AUD_KEY\b/, /__dcPinAud/, /\bapplyPinAud\b/, /\barmAsk\b/, /\bdisarmG\b/, /\bcAud\b/, /dc-cmt-aud/]) {
    assert.doesNotMatch(src, dead, String(dead));
  }
  assert.match(src, /window\.__dcCmtAim = \(\) => cmtAim;/);
});

test("0.42 (⌥ всюди): ворота жесту — вид на екрані, без інспектора, модуля, чистого перегляду, діалогу, екрана «Задачі» й проходу; рамка — «Макет», полотна — свій вид", () => {
  const m = /^const cmtGestureOk = \(view\) => .*$/m.exec(src);
  assert.ok(m, "cmtGestureOk");
  assert.match(m[0], /mode3\(\) === view/);
  for (const need of ["!homeOpen", "!cleanView", "!inspectorApi()?.on", "!modOpen", "!shellModalOpen()", "!walk"]) assert.ok(m[0].includes(need), need);
  assert.match(src, /^window\.__dcCmtGesture = \(\) => cmtGestureOk\('layout'\);$/m, "рамка «Макета»");
  assert.match(src, /gesture: \(\) => cmtGestureOk\(src === 'flow' \? 'flow' : 'overview'\),/, "полотна «Огляд» і «Флоу» — через commentsHost");
});

test("0.42: підписи чипів адресата — «Агент» / «Коментарі» (uk), Agent / Comments (en); парні до DUAL_AUDIENCES_JS у serve.py", () => {
  assert.equal(DICT.uk.audChipLocal, "Агент");
  assert.equal(DICT.uk.audChipTeam, "Коментарі");
  assert.equal(DICT.en.audChipLocal, "Agent");
  assert.equal(DICT.en.audChipTeam, "Comments");
  const js = serve.slice(serve.indexOf('DUAL_AUDIENCES_JS = """'));
  assert.ok(js.includes(`var uk = { local: '${DICT.uk.audChipLocal}', team: '${DICT.uk.audChipTeam}'`));
  assert.ok(js.includes(`var en = { local: '${DICT.en.audChipLocal}', team: '${DICT.en.audChipTeam}'`));
  assert.match(js, /icon: 'agent', mark: 'agent'/);
  assert.match(js, /icon: 'comment', note: L\.note/);
});

test("0.42: HOST_ARG рамки — live, enterSends, gesture через window.parent.__dcCmtGesture; без defaultAudience/onAudiencePick/dc-cmt-aud", () => {
  const h = serve.slice(serve.indexOf('HOST_ARG = """'), serve.indexOf('"""', serve.indexOf('HOST_ARG = """') + 15));
  assert.match(h, /live: true,/);
  assert.match(h, /enterSends: true,/);
  assert.match(h, /gesture: function \(\) \{[^\n]*window\.parent\.__dcCmtGesture/);
  assert.doesNotMatch(h, /defaultAudience|onAudiencePick|dc-cmt-aud/);
});

test("0.42: «Агент» і «Коментарі» — підписи в обох мовах; кнопка острівця «Коментарі» має title cmtTitle", () => {
  for (const lang of ["uk", "en"]) for (const k of ["agPanel", "cmtTitle", "cmtFormPh", "ptComment", "cmtFormSend"]) assert.equal(typeof DICT[lang][k], "string", `${lang}.${k}`);
  assert.equal(DICT.uk.cmtTitle, "Коментарі");
});
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
test("«Огляд»: аудиторія «AI» має підказку під чипом, як і «Команді»", () => {
  assert.match(src, /\{ id: 'local', label: t\('audChipLocal'\), icon: 'bot', mark: 'agent', color: LOCAL_PIN_COLOR, private: true \}/);
  assert.match(src, /\{ id: 'project', label: t\('audChipTeam'\), icon: 'team', note: t\('audChipTeamNote'\) \}/);
```
Замінити на:
```js
test("«Огляд»: аудиторія «Агент» має підказку під чипом, як і «Коментарі» (0.42: іконки agent / comment)", () => {
  assert.match(src, /\{ id: 'local', label: t\('audChipLocal'\), icon: 'agent', mark: 'agent', color: LOCAL_PIN_COLOR, private: true \}/);
  assert.match(src, /\{ id: 'project', label: t\('audChipTeam'\), icon: 'comment', note: t\('audChipTeamNote'\) \}/);
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
test("панель, острівець і дерево отримують дані «нових»; «Огляд» — комбінований із памʼяттю адресата", () => {
  assert.match(fn("paintComments"), /teamDown: cmtTeamDown,\s+rows: true, searching: cmtSearching \|\| cmtQuery !== ''[^\n]*\n[^\n]*\n\s+fresh: cmtFresh/);
  assert.match(fn("paintIsland"), /commentsNew: cmtNewsN/);
  assert.match(src, /news: cmtNewsPages\[p\.id\] \|\| 0,/);
  assert.match(src, /defaultAudience: \(\) => \{ try \{ return localStorage\.getItem\(CMT_AUD_KEY\); \} catch \(e\) \{ return null; \} \},/);
  assert.match(src, /onAudiencePick: \(id\) => \{ try \{ localStorage\.setItem\(CMT_AUD_KEY, id\); \} catch \(e\) \{\} \},/);
```
Замінити на:
```js
test("панель, острівець і дерево отримують дані «нових»; «Огляд» — комбінований, адресат без памʼяті (0.42)", () => {
  assert.match(fn("paintComments"), /teamDown: cmtTeamDown,\s+rows: true, searching: cmtSearching \|\| cmtQuery !== ''[^\n]*\n[^\n]*\n\s+fresh: cmtFresh/);
  assert.match(fn("paintIsland"), /commentsNew: cmtNewsN/);
  assert.match(src, /news: cmtNewsPages\[p\.id\] \|\| 0,/);
  assert.doesNotMatch(src, /defaultAudience|onAudiencePick|CMT_AUD_KEY|dc-cmt-aud/, "0.42: памʼяті адресата нема — щоразу «Агент»");
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
test("маркер відповідей без команди: окремий ключ dc-seen-r, база й запис ТІЛЬКИ відповідей, isNew бачить обʼєднання (поведінка cmtSeenSet/cmtMarkSeen)", () => {
  const store = new Map();
  const code = `${["loadSeen", "saveSeen", "cmtSeenSet", "cmtMarkSeen"].map((n) => `function ${n}${/function \w+(\([^)]*\))/.exec(src.slice(src.indexOf(`function ${n}(`)))[1]} ${fn(n)}`).join("\n")}
```
Замінити на:
```js
test("маркер відповідей без команди: окремий ключ dc-seen-r, база й запис ТІЛЬКИ відповідей, isNew бачить обʼєднання (поведінка cmtSeenSet/cmtMarkSeen)", () => {
  const code = `${["loadSeen", "saveSeen", "cmtSeenSet", "cmtMarkSeen"].map((n) => `function ${n}${/function \w+(\([^)]*\))/.exec(src.slice(src.indexOf(`function ${n}(`)))[1]} ${fn(n)}`).join("\n")}
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
    return { cmtSeenSet, cmtMarkSeen };`;
  const mk = (team) => new Function("localStorage", "readSeen", "writeSeen", "baseline", "markSeen", "seenKey", "replySeenKey", "spaceNow", "currentTaskId", "cmtTeamDown", "noTeamComments", code)(
```
Замінити на:
```js
    return { cmtSeenSet, cmtMarkSeen };`;
  const store = new Map();
  const mk = (team) => new Function("localStorage", "readSeen", "writeSeen", "baseline", "markSeen", "seenKey", "replySeenKey", "spaceNow", "currentTaskId", "cmtTeamDown", "noTeamComments", code)(
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
  const store = new Map();
  const mk = new Function("cmtOpen", "cmtEl", "agentOpen", "agentEl", "islandInsetOver", "canvasEl", "onCommentsEvent", "CMT_AUD_KEY", "localStorage", "queueMicrotask", "window",
```
Замінити на:
```js
  const mk = new Function("cmtOpen", "cmtEl", "agentOpen", "agentEl", "islandInsetOver", "canvasEl", "onCommentsEvent", "queueMicrotask", "window", "cmtGestureOk",
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
  const h = (cmtOpen, extra, src = "canvas", agent = false) => mk(cmtOpen, cmtEl, agent, { hidden: false, getBoundingClientRect: () => ({ width: 280 }) }, (r) => `inset:${r.top}`, canvasEl, (s, m) => ev.push([s, m]), "K",
    { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }, (fn2) => fn2(), win)(src, extra);
  const host = h(true);
  assert.deepEqual(Object.keys(host).sort(), ["bottomInset", "defaultAudience", "labels", "onAudiencePick", "onChange", "onMode", "onReady", "onSelect", "rightInset", "theme"].sort());
```
Замінити на:
```js
  const h = (cmtOpen, extra, src = "canvas", agent = false) => mk(cmtOpen, cmtEl, agent, { hidden: false, getBoundingClientRect: () => ({ width: 280 }) }, (r) => `inset:${r.top}`, canvasEl, (s, m) => ev.push([s, m]), (fn2) => fn2(), win, (v) => `g:${v}`)(src, extra);
  const host = h(true);
  assert.deepEqual(Object.keys(host).sort(), ["bottomInset", "enterSends", "gesture", "labels", "live", "onChange", "onMode", "onReady", "onSelect", "rightInset", "theme"].sort(),
    "0.42: без defaultAudience / onAudiencePick");
  assert.equal(host.gesture(), "g:overview", "0.42 (⌥ всюди): «Огляд» питає ворота жесту свого виду");
  assert.equal(h(true, undefined, "flow").gesture(), "g:flow", "«Флоу» — свого");
  assert.equal(host.live, true, "0.42: живий прототип — приціл на один коментар"); assert.equal(host.enterSends, true, "0.42: Enter надсилає");
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
  assert.deepEqual(ev, [["canvas", { ev: "ready" }], ["canvas", { ev: "change", snapshot: { comments: [] } }], ["canvas", { ev: "select", id: "c1" }], ["canvas", { ev: "mode", on: true }]]);
  assert.equal(host.defaultAudience(), null); host.onAudiencePick("project"); assert.equal(host.defaultAudience(), "project");
  /* src підставляється в події; `extra` перекриває й доповнює (В10b: відступи від `#flow-root`) */
```
Замінити на:
```js
  assert.deepEqual(ev, [["canvas", { ev: "ready" }], ["canvas", { ev: "change", snapshot: { comments: [] } }], ["canvas", { ev: "select", id: "c1" }], ["canvas", { ev: "mode", on: true }]]);
  /* src підставляється в події; `extra` перекриває й доповнює (В10b: відступи від `#flow-root`) */
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
  assert.match(flowBranch, /\(cmtOpen \|\| gArmed\(\)\) && flc\.layer && !flc\.layer\.commentMode\) flc\.layer\.setCommentMode\(true\)/, "I3: повернулись при відкритій панелі — режим озброєно");
```
Замінити на:
```js
  assert.doesNotMatch(body, /setCommentMode|applyPinAud/, "0.42: applyMode прицілу не озброює — свіжий шар не озброєний, його стан повідомляє `ready`");
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
test("cmtViewSwitch: гілка «flow» бере знімок із flc.layer й озброює шар при відкритій панелі", () => {
```
Замінити на:
```js
test("cmtViewSwitch: гілка «flow» бере знімок із flc.layer й знімає приціл (0.42), а не озброює шар", () => {
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
  assert.match(br, /L && \(cmtOpen \|\| gArmed\(\)\) && !L\.commentMode\) L\.setCommentMode\(true\)/);
```
Замінити на:
```js
  assert.doesNotMatch(br, /setCommentMode\(true\)|applyPinAud/, "0.42: перемикання виду шар не озброює");
  assert.match(b, /cmtAim = false; cmtTool = null;/, "0.42: приціл не переходить між видами");
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
test("дія вузла «Коментар»: onComment кличе flowComment → панель, кадр у центр, flc.composeAt; тости nogeo/nocard/noelement", () => {
  assert.match(src, /onOpenFlow: \(id\) => openFlow\(id\),\s*onComment: \(ref\) => flowComment\(ref\),/);
  const b = fn("flowComment");
  assert.ok(b.indexOf("setCommentsOpen(true)") < b.indexOf("flowView?.focus(ref)") && b.indexOf("flowView?.focus(ref)") < b.indexOf("flc?.composeAt(ref)"), "панель → кадр → форма");
```
Замінити на:
```js
test("дія вузла «Коментар»: onComment кличе flowComment → кадр у центр, flc.composeAt (0.42: без панелі); тости nogeo/nocard/noelement", () => {
  assert.match(src, /onOpenFlow: \(id\) => openFlow\(id\),\s*onComment: \(ref\) => flowComment\(ref\),/);
  const b = fn("flowComment");
  assert.ok(b.indexOf("flowView?.focus(ref)") > 0 && b.indexOf("flowView?.focus(ref)") < b.indexOf("flc?.composeAt(ref)"), "кадр → форма");
  assert.doesNotMatch(b, /setCommentsOpen|armAsk|toggleAim|gArmed/, "0.42: дія вузла панелей не відкриває й прицілу не вмикає — адресат у полі");
```

<!-- replace: tests/comments-wiring.test.mjs -->
Знайти:
```js
test("поправка 2: форма піна агента (pinAud === 'local') надсилає fgSendAgent; команда/без адресата — загальний підпис; ключ в обох мовах", async () => {
  assert.match(src, /pinAud === 'local' \? \{ \.\.\.L, placeholder: L\.placeholderLocal, submit: t\('fgSendAgent'\) \}/);
  assert.ok(!/placeholder: L\.placeholderProject, submit/.test(src), "для команди підпис не міняється");
  const { DICT } = await import("../app/i18n.js");
  assert.equal(DICT.uk.fgSendAgent, "Надіслати агенту");
```
Замінити на:
```js
test("0.42: підписи форми піна — один набір `cmtLabelsPins(t)`; адресат у полі, а не `pinAud`; «Надіслати» для обох (fgSendAgent не потрібен)", async () => {
  assert.match(src, /window\.__dcCmtLabels = \(\) => cmtLabelsPins\(t\);/);
  assert.doesNotMatch(src, /pinAud|fgSendAgent/, "підміни підпису за адресатом у застосунку нема: плейсхолдер за адресатом обирає коментатор");
  const { DICT } = await import("../app/i18n.js");
  assert.equal(DICT.uk.cmtFormSend, "Надіслати");
  assert.equal(DICT.en.cmtFormSend, "Post");
  assert.equal(DICT.uk.fgSendAgent, "Надіслати агенту", "ключ лишається в словнику (не використовується застосунком)");
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
test("режими: лише коли коментування ввімкнено, є інструмент і режимів > 1; на «Огляді», «Задачах», без інструмента — нема", () => {
  const base = { screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL };
  assert.deepEqual(modeActs(islandToolsHTML(base)), ["element", "text", "multi", "area"]);
  assert.equal(islandToolsHTML({ ...base, commentsOn: false }).includes("cmtmode"), false);
```
Замінити на:
```js
test("режими (0.42): лише поки приціл (aim), є інструмент і режимів > 1; на «Огляді», «Задачах», без інструмента — нема", () => {
  const base = { screen: "task", mode: "layout", aim: true, commentTool: TOOL };
  assert.deepEqual(modeActs(islandToolsHTML(base)), ["element", "text", "multi", "area"]);
  assert.equal(islandToolsHTML({ ...base, aim: false }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base, aim: false, commentsOn: true }).includes("cmtmode"), false, "0.42: відкрита панель «Коментарі» режимів не дає — лише приціл");
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
test("режими: натиснутий — за mode; невідомий режим у modes відкидається; тільки відомі іконки", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true,
    commentTool: { ...TOOL, mode: "multi", modes: ["element", "bogus", "multi"] } });
```
Замінити на:
```js
test("режими: натиснутий — за mode; невідомий режим у modes відкидається; тільки відомі іконки", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true,
    commentTool: { ...TOOL, mode: "multi", modes: ["element", "bogus", "multi"] } });
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
  const mk = (modes, over = {}) => islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: { ...TOOL, modes }, ...over });
```
Замінити на:
```js
  const mk = (modes, over = {}) => islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, modes }, ...over });
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
  const on = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL });
  assert.match(on, /isl-freeze isl-freeze--on" data-act="cmtfreeze" aria-pressed="true"/);
  const off = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(off, /data-act="cmtfreeze" aria-pressed="false"/);
  assert.equal(off.includes("isl-freeze--on"), false);
  const none = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: { ...TOOL, canFreeze: false } });
```
Замінити на:
```js
  const on = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.match(on, /isl-freeze isl-freeze--on" data-act="cmtfreeze" aria-pressed="true"/);
  const off = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(off, /data-act="cmtfreeze" aria-pressed="false"/);
  assert.equal(off.includes("isl-freeze--on"), false);
  const none = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, canFreeze: false } });
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
  const h = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL });
```
Замінити на:
```js
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
const CMT_BTN = (on, n, title = "Коментарі · C") => `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${on}"${title === "Коментар · C" ? ' aria-keyshortcuts="c"' : ""} aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" title="${title}"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg>${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
```
Замінити на:
```js
const CMT_BTN = (on, n, title = "Коментарі · C") => `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" title="${title}"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg>${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
test("Deai без опції `tools` — розмітка байт у байт (flow-2c: П Т-В21 — C із title ptCommentTip, після нього G)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    CMT_BTN(true, 3, "Коментар · C") + INSP_BTN(true) + SEP + BUG_BTN);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-keyshortcuts="c" aria-label="Коментарі: нових від команди — 2" title="Коментар · C"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + BUG_BTN);
```
Замінити на:
```js
test("Deai без опції `tools` — розмітка байт у байт (0.42: кнопка «Коментарі» з title cmtTitle, без aria-keyshortcuts)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    CMT_BTN(true, 3, "Коментарі") + INSP_BTN(true) + SEP + BUG_BTN);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" title="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + BUG_BTN);
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
test("острівець: G озброєно не міняє інструменти; набір превʼю не змінений й «+» не отримує (хвиля 4)", () => {
  for (const gArmed of [true, false]) assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed }), /askagent/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, commentsCount: 3 }), /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments"[^>]*title="Коментар · C"/);
```
Замінити на:
```js
test("острівець: приціл (aim) не міняє набір кнопок; набір превʼю не змінений й «+» не отримує (хвиля 4)", () => {
  for (const aim of [true, false]) assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: true, aim }), /askagent/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, commentsCount: 3 }), /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments"[^>]*title="Коментарі"/, "0.42: title — cmtTitle, не «Коментар · C»");
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
test("острівець: режими коментатора видно й під озброєним G (панель «Коментарі» закрита)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", gArmed: true, commentTool: TOOL });
  assert.equal(modeActs(h).length, 4);
```
Замінити на:
```js
test("острівець (0.42): режими коментатора видно, поки приціл (панель «Коментарі» закрита); без прицілу — нема", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.equal(modeActs(h).length, 4);
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL }).includes("cmtmode"), false, "лише панель — без режимів");
  assert.match(h, /<div class="isl-modes" role="group"/);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL }).includes("cmtmode"), false, "на «Огляді» режимів нема й під прицілом");
```

<!-- replace: tests/island.test.mjs -->
Знайти:
```js
test("кнопка «Коментарі»: Deai передає клавішу C через aria-keyshortcuts, превʼю — без нього (UI-07c)", () => {
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments" aria-pressed="false" aria-keyshortcuts="c" aria-label=/);
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
```
Замінити на:
```js
test("кнопка «Коментарі» (0.42): без aria-keyshortcuts і в Deai, і в превʼю; title Deai — cmtTitle, превʼю — cmtKey", () => {
  const deai = islandToolsHTML({ screen: "task", mode: "layout", team: true });
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" title="Коментарі">/);
  assert.equal(deai.includes("aria-keyshortcuts"), false, "C тепер приціл, а не ця кнопка");
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
  assert.match(islandToolsHTML({ tools: ["cmt"] }), /title="Коментарі · C"/, "превʼю лишає cmtKey");
```

<!-- replace: tests/island-agent.test.mjs -->
Знайти:
```js
import { SPEC_WORDS, SPEC_NAME, SPEC_CHANGED, SPEC_ASK } from "./_island-words.mjs";
```
Замінити на:
```js
import { SPEC_WORDS, SPEC_NAME, SPEC_CHANGED } from "./_island-words.mjs";
```

<!-- replace: tests/island-agent.test.mjs -->
Знайти:
```js
  test(`модель (${lang}): назва, слово, жива область, бейдж, крапка, «+»`, () => {
    const m = islandAgentModel({ state: "waiting", t: tr(lang), awaiting: 2, open: 5, alert: true, pressed: true, addPressed: true });
```
Замінити на:
```js
  test(`модель (${lang}): назва, слово, жива область, бейдж, крапка, лічильник; «+» нема`, () => {
    const m = islandAgentModel({ state: "waiting", t: tr(lang), awaiting: 2, open: 5, alert: true, aim: true, panel: true });
```

<!-- replace: tests/island-agent.test.mjs -->
Знайти:
```js
    assert.deepEqual(m.add, { label: SPEC_ASK[lang], kbd: "G", pressed: true, attrs: 'data-act="askagent"' });
    assert.equal(m.attrs, 'data-act="agent"', "делегація #hud: пігулка — дія agent");
    assert.equal(m.pressed, true);
```
Замінити на:
```js
    assert.ok(!("add" in m), "0.42: «+» з моделі прибрано");
    assert.equal(m.attrs, 'data-act="askagent"', "0.42: пігулка — приціл на один коментар (askagent)");
    assert.equal(m.pressed, true, "пігулка натиснута, поки приціл (aim)");
    assert.deepEqual(m.counter, { label: DICT[lang].agPanel, pressed: true, attrs: 'data-act="agent"' }, "0.42: лічильник — окрема кнопка панелі «Агент»");
```

<!-- replace: tests/island-agent.test.mjs -->
Знайти:
```js
test("бейдж: бурштиновий = чекають; без них нейтральний = відкриті; нуль — нічого", () => {
  const t = tr("uk");
  assert.deepEqual(islandAgentModel({ state: "idle", t, awaiting: 1, open: 3 }).count, { text: 1, tone: "warn" });
  assert.deepEqual(islandAgentModel({ state: "idle", t, awaiting: 0, open: 3 }).count, { text: 3, tone: "neutral" });
  assert.equal(islandAgentModel({ state: "idle", t }).count, null);
```
Замінити на:
```js
test("0.42: пігулка натиснута лише за aim, лічильник — лише за panel (незалежні)", () => {
  const t = tr("uk");
  const a = islandAgentModel({ state: "idle", t, aim: true });
  assert.equal(a.pressed, true); assert.equal(a.counter.pressed, false);
  const p = islandAgentModel({ state: "idle", t, panel: true });
  assert.equal(p.pressed, false); assert.equal(p.counter.pressed, true);
  assert.equal(islandAgentModel({ state: "idle", t }).pressed, false);
  assert.equal(islandAgentModel({ state: "idle", t }).counter.pressed, false);
});

test("бейдж: бурштиновий = чекають; без них нейтральний = відкриті; нуль — «0» (кнопка лишається)", () => {
  const t = tr("uk");
  assert.deepEqual(islandAgentModel({ state: "idle", t, awaiting: 1, open: 3 }).count, { text: 1, tone: "warn" });
  assert.deepEqual(islandAgentModel({ state: "idle", t, awaiting: 0, open: 3 }).count, { text: 3, tone: "neutral" });
  assert.deepEqual(islandAgentModel({ state: "idle", t }).count, { text: 0, tone: "neutral" }, "0.42: нуль не ховає лічильник");
```

<!-- replace: tests/inline-confirm.test.mjs -->
Знайти:
```js
test("права панель одна: історія закривається при відкритті коментарів, модуля, інспектора (кнопка й клавіша `I`) і події `mode` коментатора", () => {
```
Замінити на:
```js
test("права панель одна: історія закривається при відкритті коментарів, модуля, інспектора (кнопка й клавіша `I`) і подія `mode` коментатора більше не чіпає панелі (0.42)", () => {
```

<!-- replace: tests/inline-confirm.test.mjs -->
Знайти:
```js
  assert.match(app, /else if \(on && !cmtOpen && !gArmed\(\)\) \{ closeAgent\(\); closeHistory\(\); cmtOpen = true;/);
```
Замінити на:
```js
  /* 0.42: подія `mode` — лише приціл: панелей (а з ними й історію) не відкриває й не закриває */
  const modeBranch = app.slice(app.indexOf("m.ev === 'mode'"), app.indexOf("m.ev === 'mode'") + 900);
  assert.match(modeBranch, /cmtAim = /);
  assert.doesNotMatch(modeBranch.slice(0, modeBranch.indexOf("paintIsland();")), /closeHistory|closeAgent|cmtOpen = |setCommentsOpen/);
```

<!-- replace: tests/cmt-form.test.mjs -->
Знайти:
```js
  assert.deepEqual(k, { ...cmtLabels((x) => x), submit: "cmtFormSend", placeholderLocal: "ptAskPh", placeholderProject: "ptCommentPh",
```
Замінити на:
```js
  assert.deepEqual(k, { ...cmtLabels((x) => x), submit: "cmtFormSend", placeholderLocal: "cmtFormPh", placeholderProject: "ptComment",
```

<!-- replace: tests/cmt-form.test.mjs -->
Знайти:
```js
  for (const lang of ["uk", "en"]) for (const key of ["ptAskPh", "ptCommentPh"]) assert.equal(typeof DICT[lang][key], "string", `${lang}.${key}`);
  assert.equal(DICT.uk.ptAskPh, "Що агенту змінити тут?");
  assert.equal(DICT.en.ptCommentPh, "Write a comment");
```
Замінити на:
```js
  /* 0.42: плейсхолдер агента — той самий «Що змінити?», що й загальний; коментаря — «Коментар»; кнопка — «Надіслати» для обох адресатів */
  for (const lang of ["uk", "en"]) for (const key of ["cmtFormPh", "ptComment", "cmtFormSend"]) assert.equal(typeof DICT[lang][key], "string", `${lang}.${key}`);
  assert.equal(DICT.uk.cmtFormPh, "Що змінити?");
  assert.equal(DICT.uk.ptComment, "Коментар");
  assert.equal(DICT.en.cmtFormPh, "What should change?");
  assert.equal(DICT.en.ptComment, "Comment");
  assert.equal(DICT.uk.cmtFormSend, "Надіслати");
  assert.equal(DICT.en.cmtFormSend, "Post");
```

<!-- replace: tests/shell-palette.test.mjs -->
Знайти:
```js
test("«Коментарі» — у палітрі в обох видах з підказкою C; на екрані «Задачі» немає", () => {
```
Замінити на:
```js
test("«Коментар» — у палітрі в усіх видах з підказкою C; 0.42: дія — приціл (askagent), як і G; на екрані «Задачі» немає", () => {
```

<!-- replace: tests/shell-palette.test.mjs -->
Знайти:
```js
    assert.equal(a.act, "comments");
```
Замінити на:
```js
    assert.equal(a.act, "askagent", "0.42: C — приціл на один коментар, не панель");
```

<!-- replace: tests/spaces-wiring.test.mjs -->
Знайти:
```js
  assert.match(src, /id: 'local', label: t\('audChipLocal'\), icon: 'bot', mark: 'agent', color: LOCAL_PIN_COLOR, private: true/,
```
Замінити на:
```js
  assert.match(src, /id: 'local', label: t\('audChipLocal'\), icon: 'agent', mark: 'agent', color: LOCAL_PIN_COLOR, private: true/,
```

<!-- replace: tests/fixtures/legacy-golden/palette-behind.json -->
Знайти:
```json
    "act": "comments"
```
Замінити на:
```json
    "act": "askagent"
```

<!-- replace: tests/fixtures/legacy-golden/palette-off.json -->
Знайти:
```json
    "act": "comments"
```
Замінити на:
```json
    "act": "askagent"
```

<!-- replace: tests/fixtures/legacy-golden/palette-sync-unpublished.json -->
Знайти:
```json
    "act": "comments"
```
Замінити на:
```json
    "act": "askagent"
```

<!-- replace: tests/test_comments_role.py -->
Знайти:
```python
                     'projectId: "x/local"', "color: '#7C6CF0'", 'private: true', 'defaultAudience', 'team = null, why = null'):
```
Замінити на:
```python
                     'projectId: "x/local"', "color: '#7C6CF0'", 'private: true', 'live: true', 'enterSends: true', 'team = null, why = null'):
```

<!-- replace: tests/test_comments_role.py -->
Знайти:
```python
            self.assertNotIn('defaultAudience', html, ch)

```
Замінити на:
```python
            self.assertNotIn('defaultAudience', html, ch)
            self.assertNotIn('enterSends', html, ch)   # 0.42: «живий прототип» — лише хост Deai; без `host=1` сторінка стара

```

<!-- replace: tests/test_comments_role.py -->
Знайти:
```python
    def test_host_arg_remembers_the_audience_under_the_shared_key(self):
        self.assertIn("localStorage.getItem('dc-cmt-aud')", serve.HOST_ARG)
        self.assertIn("localStorage.setItem('dc-cmt-aud'", serve.HOST_ARG)
        self.assertIn('defaultAudience: function', serve.HOST_ARG)
        self.assertIn('onAudiencePick: function', serve.HOST_ARG)

    def test_shell_shares_the_audience_key_and_pin_color_with_the_frame(self):
        """Пара «Python ↔ JS»: ключ памʼяті адресата й колір локального піна в `app.js` — ті самі, що в `serve.py`
        (інакше рамка й «Огляд» памʼятали б вибір окремо, а локальний пін мав би різний колір на макеті й на «Огляді»)."""
        with open(os.path.join(os.path.dirname(serve.__file__), 'app.js'), encoding='utf-8') as fh:
            js = fh.read()
        self.assertIn("const CMT_AUD_KEY = 'dc-cmt-aud';", js)
        self.assertIn("'dc-cmt-aud'", serve.HOST_ARG)
```
Замінити на:
```python
    def test_host_arg_is_a_live_prototype_without_audience_memory(self):
        """0.42 (коментар без режиму): хост рамки — `live` + `enterSends` + `gesture` через `window.parent.__dcCmtGesture`; адресат щоразу
        «Агент» — памʼяті (`defaultAudience`, `onAudiencePick`, `dc-cmt-aud`) більше нема."""
        self.assertIn('live: true,', serve.HOST_ARG)
        self.assertIn('enterSends: true,', serve.HOST_ARG)
        self.assertIn('gesture: function', serve.HOST_ARG)
        self.assertIn('window.parent.__dcCmtGesture', serve.HOST_ARG)
        for gone in ('defaultAudience', 'onAudiencePick', 'dc-cmt-aud', 'localStorage'):
            self.assertNotIn(gone, serve.HOST_ARG, gone)
        for key in ('live', 'enterSends', 'gesture'):   # превʼю лишається звичайним коментатором
            self.assertNotIn(key + ':', serve.PREVIEW_HOST_ARG, key)

    def test_shell_shares_the_pin_color_and_icons_with_the_frame(self):
        """Пара «Python ↔ JS»: колір і іконки локального піна в `app.js` — ті самі, що в `serve.py`
        (інакше локальний пін мав би різний вигляд на макеті й на «Огляді»); 0.42: памʼяті адресата (`CMT_AUD_KEY`) нема в обох."""
        with open(os.path.join(os.path.dirname(serve.__file__), 'app.js'), encoding='utf-8') as fh:
            js = fh.read()
        self.assertNotIn('CMT_AUD_KEY', js)
        self.assertNotIn('dc-cmt-aud', js)
```

<!-- replace: tests/test_comments_role.py -->
Знайти:
```python
        self.assertIn("icon: 'bot', mark: 'agent', color: LOCAL_PIN_COLOR", js)
```
Замінити на:
```python
        self.assertIn("icon: 'agent', mark: 'agent', color: LOCAL_PIN_COLOR", js)
        self.assertIn("icon: 'agent', mark: 'agent', color: '#7C6CF0'", serve.DUAL_AUDIENCES_JS)
        self.assertIn("icon: 'comment', note: ", serve.DUAL_AUDIENCES_JS)
        self.assertIn("icon: 'comment', note: t('audChipTeamNote')", js)
```

<!-- replace: tests/test_comments_role.py -->
Знайти:
```python
            self.assertEqual(line.groups(), tuple(want[k][i] for k in keys), lang)
        # Під чипом «Claude» підпису нема (власник 16.11.2026: підписи, про які не просили, загромождають форму).
```
Замінити на:
```python
            self.assertEqual(line.groups(), tuple(want[k][i] for k in keys), lang)
        # 0.42: чипи — перемикач адресата в формі: «Агент» / «Коментарі» (en: Agent / Comments)
        self.assertEqual(want['audChipLocal'], ['Агент', 'Agent'])
        self.assertEqual(want['audChipTeam'], ['Коментарі', 'Comments'])
        # Під чипом «Claude» підпису нема (власник 16.11.2026: підписи, про які не просили, загромождають форму).
```

- [ ] **Крок 2: червоний.** Юніт-прогін → `tests` 4261 / 39: `comment-aim-wiring` — 13 (усі), `island` — 8, `comments-wiring` — 7, `island-agent` — 4, `legacy-golden` — 3 (еталони палітри), `cmt-form`, `inline-confirm`, `shell-palette`, `spaces-wiring` — по 1; поза цими файлами — жодного; `commenter` 39 / 0. Python → `Ran 158 tests`, `FAILED (failures=4)`: `test_dual_audience_labels_match_dictionary`, `test_host_arg_is_a_live_prototype_without_audience_memory`, `test_shell_shares_the_pin_color_and_icons_with_the_frame`, `test_the_host_page_with_a_provider_is_the_dual_snippet`.

- [ ] **Крок 3: код.**

<!-- replace: app/island-agent.js -->
Знайти:
```js
 * Модель `agent` для `islandHTML` / `setIslandAgent`. Бейдж: бурштиновий — чекають відповіді, інакше нейтральний — відкриті.
 * Червона крапка несе текст («Полотно помітило»), що йде в назву пігулки. «+»: підпис без клавіші, клавіша «G» — окремо (підказка бере її з `data-tip-kbd`).
 * `attrs` пігулки й «+» — дії делегації `#hud` (`agent`, `askagent`): їх ставить ДС, мосту в `island-host.js` нема.
 * Чипи лише в `done`. Жива область: у спокої — назва, інакше «назва: слово».
 */
export function islandAgentModel({ state, t, intro = false, pressed = false, awaiting = 0, open = 0, alert = false, addPressed = false, chips = [] }) {
```
Замінити на:
```js
 * Модель `agent` для `islandHTML` / `setIslandAgent` (0.42, коментар без режиму): пігулка — приціл на один коментар агенту
 * (`askagent`; натиснута, поки `aim`), лічильник поруч — окрема кнопка панелі «Агент» (`agent`; натиснута, поки `panel`). «+» нема.
 * Лічильник: бурштиновий — чекають відповіді, інакше нейтральний — відкриті; нічого — «0» (кнопка лишається, панель відкривається завжди).
 * Червона крапка несе текст («Полотно помітило»), що йде в назву пігулки. `attrs` — дії делегації `#hud`: їх ставить ДС.
 * Чипи лише в `done`. Жива область: у спокої — назва, інакше «назва: слово».
 */
export function islandAgentModel({ state, t, intro = false, aim = false, panel = false, awaiting = 0, open = 0, alert = false, chips = [] }) {
```

<!-- replace: app/island-agent.js -->
Знайти:
```js
    key: "island", intro: !!intro, pressed: !!pressed, attrs: 'data-act="agent"',
    count: awaiting > 0 ? { text: awaiting, tone: "warn" } : open > 0 ? { text: open, tone: "neutral" } : null,
    alert: alert ? t("agNoticed") : null,
    add: { label: t("islAskAgent"), kbd: "G", pressed: !!addPressed, attrs: 'data-act="askagent"' },
```
Замінити на:
```js
    key: "island", intro: !!intro, pressed: !!aim, attrs: 'data-act="askagent"',
    count: awaiting > 0 ? { text: awaiting, tone: "warn" } : { text: open > 0 ? open : 0, tone: "neutral" },
    counter: { label: t("agPanel"), pressed: !!panel, attrs: 'data-act="agent"' },
    alert: alert ? t("agNoticed") : null,
```

<!-- replace: app/island.js -->
Знайти:
```js
  const ks = tipKey === "cmtKey" ? "" : ' aria-keyshortcuts="c"';   // Deai: підказка «· C» передається й у доступному дереві; превʼю — байт у байт без змін
  return `<button class="isl-btn${commentsOn ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${commentsOn}"${ks}`
```
Замінити на:
```js
  return `<button class="isl-btn${commentsOn ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${commentsOn}"`
```

<!-- replace: app/island.js -->
Знайти:
```js
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, gArmed = false, tools = null, modTools = [], flow = false, flowEdit = null } = {}) {
```
Замінити на:
```js
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, aim = false, tools = null, modTools = [], flow = false, flowEdit = null } = {}) {
```

<!-- replace: app/island.js -->
Знайти:
```js
    /* C — лише з командним каналом (DВ4); G тепер усередині пігулки «Агент». Порядок DВ11: інструменти створення | C G | ↶ ↷ (число на C — відкриті командні, їх рахує `teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "ptCommentTip"));   // превʼю лишає `cmtKey` («Коментарі · C»): його кнопка — панель, не інструмент
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
       На «Огляді» режим один — кнопок режимів нема за будь-яких даних інструмента. */
    const known = (commentsOn || gArmed) && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
```
Замінити на:
```js
    /* «Коментарі» — лише з командним каналом (DВ4) і лише панель (0.42): приціл дають C, G і пігулка «Агент». Число — відкриті командні (`teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle"));   // превʼю лишає `cmtKey` («Коментарі · C»): там C — та сама панель
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
       На «Огляді» режим один — кнопок режимів нема за будь-яких даних інструмента. */
    const known = aim && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
```

<!-- replace: app/island-host.js -->
Знайти:
```js
/** Ключ статичних частин капсули: їх `setIslandAgent` не оновлює (резерв ширини, назва групи, підказки, «+»), тож зміна мови вимагає перебудови. */
const staticKey = (agent) => JSON.stringify([agent.name, agent.add?.label ?? null, Object.values(agent.words)]);
```
Замінити на:
```js
/** Ключ статичних частин капсули: їх `setIslandAgent` не оновлює (резерв ширини, назва групи, підказки, «+», назва лічильника), тож зміна мови вимагає перебудови. */
const staticKey = (agent) => JSON.stringify([agent.name, agent.add?.label ?? null, agent.counter?.label ?? null, Object.values(agent.words)]);
```

<!-- replace: app/app.js -->
Знайти:
```js
/* flow-2c: П Т-В21 (DВ5) — адресат озброєного інструмента піна: `null` | 'project' («Коментар · C», ⇔ панель «Коментарі» відкрита) | 'local' («Запитати агента · G», ⇒ відкрита панель «Агент»).
   Ніколи `cmtOpen && gArmed()` одночасно: відкриття «Коментарів» закриває «Агент» (а з ним знімає G), озброєння G відкриває «Агент» (а він закриває «Коментарі»). */
let pinAud = null;
/* flow-2c: П Т-В11 — прохід «▶ Пройти»: `{ s (стан `flow-walk.js`), bar (`createWalkBar`), flowId, it }` | `null`. Лише в «Флоу»; замок полотна `walk` ⇔ `walk !== null`. Оголошено тут, а не поруч із кодом: `paintIsland` кличеться раніше. */
let walk = null;
/** flow-2c: Т-В21-fix (I-1) — шар прийняв адресата `pinAud`: 'project' шар відкидає, поки команда лежить (аудиторія одна), — тоді підпис форми загальний, а не «командний». */
let pinAudOk = true;
const gArmed = () => pinAud === 'local';
```
Замінити на:
```js
/* 0.42 (коментар без режиму): приціл коментатора поточного виду — C, G і пігулка «Агент» вмикають його на ОДИН коментар, адресата обирають у полі.
   Дзеркало `commentMode` шару на екрані (істина — шар; подія `mode` оновлює). Панелі «Коментарі» й «Агент» від прицілу не залежать. */
let cmtAim = false;
/* flow-2c: П Т-В11 — прохід «▶ Пройти»: `{ s (стан `flow-walk.js`), bar (`createWalkBar`), flowId, it }` | `null`. Лише в «Флоу»; замок полотна `walk` ⇔ `walk !== null`. Оголошено тут, а не поруч із кодом: `paintIsland` кличеться раніше. */
let walk = null;
```

<!-- replace: app/app.js -->
Знайти:
```js
let cmtNewsPages = {};
/** Ключ памʼяті адресата — спільний із рамкою (`HOST_ARG` у `serve.py`; пару приколює `test_comments_role`). */
const CMT_AUD_KEY = 'dc-cmt-aud';
/** колір піна коментатора (не CSS оболонки): пара з `DUAL_AUDIENCES_JS` у `serve.py` — приколює `test_comments_role`. */
```
Замінити на:
```js
let cmtNewsPages = {};
/** колір піна коментатора (не CSS оболонки): пара з `DUAL_AUDIENCES_JS` у `serve.py` — приколює `test_comments_role`. */
```

<!-- replace: app/app.js -->
Знайти:
```js
/* flow-2c: П Т-В21 (DВ14): підписи форми піна; під озброєним інструментом `placeholder` — за адресатом (коментатор без чипів бере `placeholderLocal/Project`
   лише коли аудиторій ≥ 2, а без командного каналу їх нема — тож тут підміняємо й загальний). */
window.__dcCmtLabels = () => {
  const L = cmtLabelsPins(t);
  return pinAud === 'local' ? { ...L, placeholder: L.placeholderLocal, submit: t('fgSendAgent') } :   // поправка 2: форма піна агента надсилає «агенту», а не загальне «Надіслати»
     pinAud === 'project' && pinAudOk ? { ...L, placeholder: L.placeholderProject } : L;
};
```
Замінити на:
```js
/* 0.42 (власник 04.12: «⌥ всюди»): ⌥-клік ставить пін у кожному виді — «Макет» (рамка питає через `HOST_ARG.gesture`, `serve.py`), «Огляд» і «Флоу»
   (`commentsHost().gesture`). Лише у виді на екрані задачі й лише коли клік по ньому нічий інший: інспектор, інструмент модуля, чистий перегляд,
   діалог і палітра його не віддають; у проході «Флоу» ⌥ не діє (спека). */
const cmtGestureOk = (view) => mode3() === view && !homeOpen && !cleanView && !inspectorApi()?.on && !modOpen && !shellModalOpen() && !walk;
window.__dcCmtGesture = () => cmtGestureOk('layout');
/* Підписи форми піна (0.42): плейсхолдер за адресатом у полі (`placeholderLocal` / `placeholderProject`) обирає сам коментатор; кнопка — «Надіслати» для обох. */
window.__dcCmtLabels = () => cmtLabelsPins(t);
```

<!-- replace: app/app.js -->
Знайти:
```js
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), gArmed: gArmed(),
```
Замінити на:
```js
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), aim: cmtAim,
```

<!-- replace: app/app.js -->
Знайти:
```js
  const agent = islandAgentModel({ state, t, intro: performance.now() - islandBoot < INTRO_MS, pressed: agentOpen,
    awaiting: sum.awaiting, open: sum.open, alert: sum.redDot, addPressed: gArmed(), chips });
```
Замінити на:
```js
  const agent = islandAgentModel({ state, t, intro: performance.now() - islandBoot < INTRO_MS, aim: cmtAim, panel: agentOpen,
    awaiting: sum.awaiting, open: sum.open, alert: sum.redDot, chips });
```

<!-- replace: app/app.js -->
Знайти:
```js
  cmtTool = (cmtOpen || gArmed()) && !homeOpen ? readTool(cmtLayer()) : null;   // flow-2c: Т-В21 — режими коментатора й під G
```
Замінити на:
```js
  cmtTool = cmtAim && !homeOpen ? readTool(cmtLayer()) : null;   // 0.42: режими коментатора — лише поки приціл
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (on && noTeamComments()) return;   // flow-2c: Т-В21-fix2 — без командного каналу C нема: вкладений `setCommentsOpen(false)` з `paintIsland` не дає зовнішньому виклику озброїти шар при закритій панелі
  if (on) closeModTool();   // права панель одна: коментарі витісняють інструмент модуля
  if (on) closeHistory();   // …і історію ітерації
  if (on) closeAgent();     // …і панель «Агент»
  /* Інспектор і коментарі — взаємно виключні: обидва ділять праву панель і обидва ловлять клік по макету. */
  if (on) { const api = inspectorApi(); if (api?.on) { api.set(false); paintBar(); } }
  if (on) walkStop();   // flow-2c: П Т-В11 — C під час проходу: спершу зупинка, потім озброєння
  cmtOpen = on;
  pinAud = on ? cAud() : (pinAud === 'project' ? null : pinAud);   // C озброєно ⇔ панель відкрита (DВ5); G сюди не заходить — `closeAgent` вище його зняв
  applyPinAud();
```
Замінити на:
```js
  if (on && noTeamComments()) return;   // flow-2c: Т-В21-fix2 — без командного каналу панелі «Коментарі» нема (вкладений `setCommentsOpen(false)` з `paintIsland`)
  if (on) closeModTool();   // права панель одна: коментарі витісняють інструмент модуля
  if (on) closeHistory();   // …і історію ітерації
  if (on) closeAgent();     // …і панель «Агент»
  /* Інспектор і коментарі — взаємно виключні: обидва ділять праву панель. Приціл панель не вмикає й не знімає (0.42). */
  if (on) { const api = inspectorApi(); if (api?.on) { api.set(false); paintBar(); } }
  if (on) walkStop();   // flow-2c: П Т-В11 — панель під час проходу: спершу зупинка
  cmtOpen = on;
```

<!-- replace: app/app.js -->
Знайти:
```js
  const L = cmtLayer();
  const want = on || gArmed();   // закриття «Коментарів» не гасить режим, коли його тримає G
  if (L && !!L.commentMode !== want) L.setCommentMode(want);
  paintComments();
}
/** Адресат, який задає C: з командним каналом — 'project'; без нього C не інструмент (DВ4), `armAsk` бере це на себе. */
const cAud = () => (noTeamComments() ? null : 'project');
/** Повідомити коментатору поточного виду, який інструмент озброєно (`setAudience`, Т-В16): форма без чипів, `_aud` і плейсхолдер за інструментом.
 *  Без командного каналу аудиторій нема, чипів теж — викликаємо `setAudience(null)`, а `pinAud` лишається (G = єдиний канал, локальний). */
function applyPinAud() {
  if (pinAud === 'project' && noTeamComments()) pinAud = null;   // простір змінився: командного каналу вже нема
  else if (cmtOpen && pinAud !== 'local' && !noTeamComments()) pinAud = 'project';   // flow-2c: Т-В21-fix (I-1) — намір C живе, поки панель відкрита: падіння команди його не стирає, `ready` озброїть знову
  const L = cmtLayer();
  if (!L || typeof L.setAudience !== 'function') return;
  try {
    if (pinAud === null || noTeamComments()) { L.setAudience(null); pinAudOk = true; return; }
    /* Шар не має вибору адресата (одна аудиторія: командного каналу в нього нема): G лишається — усі його піни локальні, плейсхолдер агента дають підписи (`__dcCmtLabels`);
       C без команди нікому писати — інструмента нема (панель лишається, форма з чипами, як до проходу). */
    pinAudOk = L.setAudience(pinAud) !== false;   // `false` для 'project' = команда впала: шар лишається без адресата (пін піде локальним), а намір C — у `pinAud`; `ready` перезастосує
  } catch (e) { /* шар без `setAudience` (старий бандл): форма з чипами, як до проходу */ }
}
/** «Запитати агента · G»: відкрити «Агент» (він закриває «Коментарі» й інспектор), поставити адресата й увімкнути режим коментатора.
 *  `toggle` — повторне G знімає озброєння (панель лишається); дія вузла «Коментар» озброює без перемикання. */
function armAsk({ toggle = true } = {}) {
  if (homeOpen || cleanView) return;
  if (gArmed()) { if (toggle) disarmG(); return; }
  walkStop();   // flow-2c: П Т-В11 — G під час проходу: спершу зупинка, потім озброєння
  openAgent();
  if (!agentOpen) return;
  pinAud = 'local';   // ДО `setCommentMode`: подія `mode` не мусить відкрити «Коментарі»
  applyPinAud();
  const L = cmtLayer();
  if (gArmed() && L && !L.commentMode) L.setCommentMode(true);
  paintComments();
  paintIsland();
}
/** Зняти G: адресат, режим коментатора (якщо його не тримають «Коментарі»); панель «Агент» лишається. */
function disarmG() {
  if (!gArmed()) return;
  pinAud = null;
  applyPinAud();
  const L = cmtLayer();
  if (L && L.commentMode && !cmtOpen) L.setCommentMode(false);
  paintComments();
```
Замінити на:
```js
  paintComments();
}
/** C, G, пігулка «Агент», ⌘K (0.42): приціл на ОДИН коментар у шарі поточного виду; повторне натискання знімає. Панелей не відкриває —
 *  адресата обирають у полі (за замовчуванням агент). Прохід «Флоу» зупиняється, інспектор вимикається: обидва беруть клік по макету. */
function toggleAim() {
  if (homeOpen || cleanView) return;
  const L = cmtLayer();
  if (!L || typeof L.setCommentMode !== 'function') return;   // шар ще не готовий — прицілу нема куди
  const on = !L.commentMode;
  if (on) {
    walkStop();   // flow-2c: П Т-В11 — C/G під час проходу: спершу зупинка, потім приціл
    const api = inspectorApi();
    if (api?.on) { api.set(false); paintBar(); }
  }
  L.setCommentMode(on);
  cmtAim = !!L.commentMode;
  cmtTool = cmtAim ? readTool(L) : null;
  paintIsland();
}
/** Зняти приціл шару поточного виду: Esc в оболонці, екран «Задачі», чистий перегляд, інструмент модуля, інспектор, старт проходу. */
function aimOff() {
  const L = cmtLayer();
  if (L && L.commentMode) L.setCommentMode(false);
  if (!cmtAim) return;
  cmtAim = false; cmtTool = null;
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (cmtOpen) setCommentsOpen(false);                       // права панель одна
  const api = inspectorApi();
```
Замінити на:
```js
  if (cmtOpen) setCommentsOpen(false);                       // права панель одна
  aimOff();                                                  // і приціл: інструмент модуля теж бере клік по макету
  const api = inspectorApi();
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (!agentOpen) return;
  disarmG();   // G озброєно лише поки панель «Агент» відкрита (DВ5)
  agentOpen = false;
```
Замінити на:
```js
  if (!agentOpen) return;
  agentOpen = false;
```

<!-- replace: app/app.js -->
Знайти:
```js
window.__dcPinAud = () => pinAud;
```
Замінити на:
```js
window.__dcCmtAim = () => cmtAim;
```

<!-- replace: app/app.js -->
Знайти:
```js
  cmtView = surface;
  cmtSel = null; cmtEditing = null; cmtDraft = null; cmtDelAsk = null; cmtReplyReset();
```
Замінити на:
```js
  cmtView = surface;
  cmtAim = false; cmtTool = null;   // 0.42: приціл не переходить між видами — старий шар нижче його знімає
  cmtSel = null; cmtEditing = null; cmtDraft = null; cmtDelAsk = null; cmtReplyReset();
```

<!-- replace: app/app.js -->
Знайти:
```js
    cmtTeamDown = readTeamDown(ovc.layer);
    applyPinAud();
  } else if (surface === 'flow') {
```
Замінити на:
```js
    cmtTeamDown = readTeamDown(ovc.layer);
  } else if (surface === 'flow') {
```

<!-- replace: app/app.js -->
Знайти:
```js
    cmtTeamDown = readTeamDown(L);
    applyPinAud();
    if (L && (cmtOpen || gArmed()) && !L.commentMode) L.setCommentMode(true);
  } else {
```
Замінити на:
```js
    cmtTeamDown = readTeamDown(L);
  } else {
```

<!-- replace: app/app.js -->
Знайти:
```js
    applyPinAud();
    if (L && (cmtOpen || gArmed()) && !L.commentMode) L.setCommentMode(true);
  }
  cmtNewsUpdate();
  paintComments();
```
Замінити на:
```js
  }
  cmtNewsUpdate();
  paintComments();
  paintIsland();
```

<!-- replace: app/app.js -->
Знайти:
```js
    if (L) { cmtSnap = L.snapshot(); cmtTeamDown = readTeamDown(L); applyPinAud(); if (cmtOpen || gArmed()) L.setCommentMode(true); }   // flow-2c: Т-В21 — новий шар (інший документ рамки) не памʼятає інструмента
```
Замінити на:
```js
    if (L) { cmtSnap = L.snapshot(); cmtTeamDown = readTeamDown(L); cmtAim = !!L.commentMode; cmtTool = cmtAim ? readTool(L) : null; paintIsland(); }   // 0.42: новий шар (інший документ рамки) прицілу не успадковує
```

<!-- replace: app/app.js -->
Знайти:
```js
    /* Коментатор сам вимкнув режим (Esc у рамці, закрив інструмент): G знято, панель «Агент» лишається; «Коментарі» закриваються, як і було. */
    /* Подія з рамки летить `postMessage` (асинхронно): запізніле «вимкнено» від попереднього перемикача не мусить зняти щойно озброєний G чи знову відкрити «Коментарі» —
       істина — живий стан шару, а не повідомлення. */
    const L0 = cmtLayer();
    const on = L0 && typeof L0.commentMode === 'boolean' ? L0.commentMode : !!m.on;
    if (!on && gArmed()) { pinAud = null; applyPinAud(); paintIsland(); }
    if (!on && cmtOpen) { cmtOpen = false; pinAud = null; cmtSel = null; cmtEditing = null; cmtDraft = null; cmtDelAsk = null; cmtReplyReset(); paintComments(); paintIsland(); }
    /* Гілка «режим → панель» не мусить спрацьовувати під G: озброєння G вмикає режим коментатора, а «Коментарі» від цього відкриватись не повинні (DВ5, правило 3). */
    else if (on && !cmtOpen && !gArmed()) { closeAgent(); closeHistory(); cmtOpen = true; walkStop(); pinAud = cAud(); applyPinAud(); paintComments(); paintIsland(); }   // права панель одна — історія поступається
```
Замінити на:
```js
    /* 0.42: режим коментатора — лише приціл (знімається сам після коментаря, Esc чи повторним C/G). Панелей подія не чіпає.
       Подія з рамки летить `postMessage` (асинхронно): істина — живий стан шару, а не повідомлення. */
    const L0 = cmtLayer();
    cmtAim = L0 && typeof L0.commentMode === 'boolean' ? L0.commentMode : !!m.on;
    cmtTool = cmtAim && !homeOpen ? readTool(L0) : null;
    paintIsland();
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (k === 'c' || ev.code === 'KeyC') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.comments(); }
  else if (k === 'g' || ev.code === 'KeyG') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.askagent(); }   // flow-2c: Т-В21 — «Запитати агента» з фокусом у макеті
```
Замінити на:
```js
  if (k === 'c' || ev.code === 'KeyC' || k === 'g' || ev.code === 'KeyG') { ev.preventDefault(); ev.stopPropagation(); BAR_ACTIONS.askagent(); }   // 0.42: C і G — той самий приціл, з фокусом у макеті теж
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (on && cmtOpen) setCommentsOpen(false);   // панель коментарів — теж інтерфейс, як і інспектор
  if (on) closeModTool();                      // і панель інструмента модуля
```
Замінити на:
```js
  if (on && cmtOpen) setCommentsOpen(false);   // панель коментарів — теж інтерфейс, як і інспектор
  if (on) aimOff();                            // і приціл
  if (on) closeModTool();                      // і панель інструмента модуля
```

<!-- replace: app/app.js -->
Знайти:
```js
    if (homeOpen || cleanView) return;
    if (noTeamComments()) { armAsk(); return; }   // flow-2c: Т-В21 (DВ4) — без командного каналу C діє як G
    setCommentsOpen(!cmtOpen);
  },
  /* flow-2c: П Т-В21 — «Запитати агента · G» (кнопка острівця, ⌘K, клавіша): перемикач інструмента піна агента. */
  askagent: () => { armAsk(); },
```
Замінити на:
```js
    if (homeOpen || cleanView || noTeamComments()) return;   // 0.42: кнопка «Коментарі» — лише панель, приціл не вмикає
    setCommentsOpen(!cmtOpen);
  },
  /* 0.42: C, G, пігулка «Агент» острівця, ⌘K — приціл на один коментар (адресат — у полі). */
  askagent: () => { toggleAim(); },
```

<!-- replace: app/app.js -->
Знайти:
```js
    if (!api.on && cmtOpen) setCommentsOpen(false);   // коментарі й інспектор — взаємно виключні
    if (!api.on) closeHistory();                      // і історія ітерації
```
Замінити на:
```js
    if (!api.on && cmtOpen) setCommentsOpen(false);   // коментарі й інспектор — взаємно виключні
    if (!api.on) aimOff();                            // і приціл: обидва беруть клік по макету
    if (!api.on) closeHistory();                      // і історія ітерації
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (cmtOpen) setCommentsOpen(false);   // екран «Задачі» не про макет: панель і режим коментування закриваємо
```
Замінити на:
```js
  if (cmtOpen) setCommentsOpen(false);   // екран «Задачі» не про макет: панель і приціл закриваємо
  aimOff();
```

<!-- replace: app/app.js -->
Знайти:
```js
    defaultAudience: () => { try { return localStorage.getItem(CMT_AUD_KEY); } catch (e) { return null; } },
    onAudiencePick: (id) => { try { localStorage.setItem(CMT_AUD_KEY, id); } catch (e) {} },
```
Замінити на:
```js
    /* 0.42: живий прототип — приціл на один коментар, чернетка піна, Tab міняє адресата; Enter надсилає. Адресат за замовчуванням — агент (перший), щоразу: вибір не памʼятається. */
    live: true,
    enterSends: true,
    /* ⌥-клік по кадру — пін без прицілу (власник 04.12: «⌥ всюди»), коли цей вид на екрані й клік нічий інший (`cmtGestureOk`). */
    gesture: () => cmtGestureOk(src === 'flow' ? 'flow' : 'overview'),
```

<!-- replace: app/app.js -->
Знайти:
```js
  { id: 'local', label: t('audChipLocal'), icon: 'bot', mark: 'agent', color: LOCAL_PIN_COLOR, private: true },
  { id: 'project', label: t('audChipTeam'), icon: 'team', note: t('audChipTeamNote') },
```
Замінити на:
```js
  { id: 'local', label: t('audChipLocal'), icon: 'agent', mark: 'agent', color: LOCAL_PIN_COLOR, private: true },
  { id: 'project', label: t('audChipTeam'), icon: 'comment', note: t('audChipTeamNote') },
```

<!-- replace: app/app.js -->
Знайти:
```js
    && !cmtOpen && !gArmed() && !ev.repeat && !ev.isComposing;
}
/* ── flow-2c: П Т-В11 — «▶ Пройти» ──
   Оболонка лише проводить: стан і ходи — чисті `flow-walk.js` (Т-В2), панелька — `flow-walk-view.js` (Т-В8), підсвітка й замок — `flowView.setWalk`/`setLock('walk')` (Т-В7b/Т-В8).
   Виключність із коментуванням (DВ5): старт вимикає C (закриває «Коментарі») і G; C/G під час проходу ЗУПИНЯЮТЬ його (`walkStop()` у `setCommentsOpen`/`armAsk`), тож `walk` і `comment` не стикаються. */
```
Замінити на:
```js
    && !cmtAim && !ev.repeat && !ev.isComposing;
}
/* ── flow-2c: П Т-В11 — «▶ Пройти» ──
   Оболонка лише проводить: стан і ходи — чисті `flow-walk.js` (Т-В2), панелька — `flow-walk-view.js` (Т-В8), підсвітка й замок — `flowView.setWalk`/`setLock('walk')` (Т-В7b/Т-В8).
   Виключність із коментуванням (DВ5): старт знімає приціл і закриває «Коментарі»; C/G під час проходу ЗУПИНЯЮТЬ його (`walkStop()` у `toggleAim`/`setCommentsOpen`), тож `walk` і `comment` не стикаються. */
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (cmtOpen) setCommentsOpen(false);   // C ⇔ «Коментарі»: закриваємо панель разом з озброєнням (DВ5)
  disarmG();                              // панель «Агент» лишається
```
Замінити на:
```js
  if (cmtOpen) setCommentsOpen(false);   // права панель поступається проходу (DВ5)
  aimOff();                               // приціл знято; панель «Агент» лишається
```

<!-- replace: app/app.js -->
Знайти:
```js
/** Дія вузла «Коментар» (Т-В10c): панель коментарів і озброєння, кадр у центр, форма на ньому. Не намір і не правка — дія оболонки. */
async function flowComment(ref) {
  if (!flc) return;   // шар піднімає вхід у «Флоу» (`applyMode`); дія вузла без нього неможлива
  if (noTeamComments()) armAsk({ toggle: false }); else setCommentsOpen(true);   // Т-В21 (DВ4): без командного каналу «Коментар» = G
```
Замінити на:
```js
/** Дія вузла «Коментар» (Т-В10c): кадр у центр, форма на ньому (0.42: адресат — у полі, панелей не відкриваємо). Не намір і не правка — дія оболонки. */
async function flowComment(ref) {
  if (!flc) return;   // шар піднімає вхід у «Флоу» (`applyMode`); дія вузла без нього неможлива
```

<!-- replace: app/app.js -->
Знайти:
```js
    cmtViewSwitch();
    applyPinAud();
    if ((cmtOpen || gArmed()) && flc.layer && !flc.layer.commentMode) flc.layer.setCommentMode(true);   // шару ще нема — його `onReady` зробить те саме
    return;
```
Замінити на:
```js
    cmtViewSwitch();
    return;
```

<!-- replace: app/app.js -->
Знайти:
```js
    ovc.enter();
    applyPinAud();
    if ((cmtOpen || gArmed()) && ovc.layer && !ovc.layer.commentMode) ovc.layer.setCommentMode(true);   // шару ще нема — його `onReady` зробить те саме
  } else {
```
Замінити на:
```js
    ovc.enter();
  } else {
```

<!-- replace: app/app.js -->
Знайти:
```js
  /* Коментарі (0.26.0): `C` — панель (і режим коментування), `H` — сховати піни, поки панель відкрита, `Esc` — закрити.
```
Замінити на:
```js
  /* Коментарі (0.42): `C` і `G` — приціл на один коментар, `H` — сховати піни, поки панель відкрита, `Esc` — зняти приціл, потім закрити панель.
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (cmtFree && !meta && !ev.altKey && !ev.shiftKey && (ev.key.toLowerCase() === 'c' || ev.code === 'KeyC')) {
    ev.preventDefault(); BAR_ACTIONS.comments(); return;
  }
  if (cmtFree && !meta && !ev.altKey && !ev.shiftKey && (ev.key.toLowerCase() === 'g' || ev.code === 'KeyG')) {
    ev.preventDefault(); BAR_ACTIONS.askagent(); return;   // flow-2c: Т-В21 — «Запитати агента»
```
Замінити на:
```js
  if (cmtFree && !meta && !ev.altKey && !ev.shiftKey && (['c', 'g'].includes(ev.key.toLowerCase()) || ev.code === 'KeyC' || ev.code === 'KeyG')) {
    ev.preventDefault(); BAR_ACTIONS.askagent(); return;   // 0.42: C і G — той самий приціл (адресат — у полі)
```

<!-- replace: app/app.js -->
Знайти:
```js
  if (cmtFree && cmtOpen && ev.key === 'Escape') { setCommentsOpen(false); return; }
  if (cmtFree && gArmed() && ev.key === 'Escape') { ev.preventDefault(); disarmG(); return; }   // flow-2c: Т-В21 — Esc знімає G (у полі вводу цього не доходить: `typingIn` вище)
```
Замінити на:
```js
  if (cmtFree && cmtAim && ev.key === 'Escape') { ev.preventDefault(); aimOff(); return; }   // 0.42: Esc спершу знімає приціл, панель лишається (у полі вводу цього не доходить: `typingIn` вище)
  if (cmtFree && cmtOpen && ev.key === 'Escape') { setCommentsOpen(false); return; }
```

<!-- replace: app/serve.py -->
Знайти:
```python
# Ключ `dc-cmt-aud` — памʼять вибору адресата піна, спільна для рамки й оболонки (той самий origin, поправка 12 плану Б2).
```
Замінити на:
```python
# 0.42 (коментар без режиму): `live` — живий прототип (приціл на один коментар, чернетка піна, Tab міняє адресата), `enterSends` — Enter
# надсилає, `gesture` — ⌥-клік ставить пін, коли оболонка дозволяє (`window.parent.__dcCmtGesture`: «Макет», без інспектора й діалогів).
# Адресат за замовчуванням — агент (перша аудиторія), щоразу: памʼяті вибору (`dc-cmt-aud`) більше нема.
```

<!-- replace: app/serve.py -->
Знайти:
```python
            defaultAudience: function () { try { return localStorage.getItem('dc-cmt-aud'); } catch (e) { return null; } },
            onAudiencePick: function (id) { try { localStorage.setItem('dc-cmt-aud', id); } catch (e) {} },
```
Замінити на:
```python
            live: true,
            enterSends: true,
            gesture: function () { try { var f = window.parent && window.parent.__dcCmtGesture; return typeof f === 'function' ? !!f() : false; } catch (e) { return false; } },
```

<!-- replace: app/serve.py -->
Знайти:
```python
        var uk = { local: 'AI', team: 'Команді', note: 'Командні коментарі видно колегам у превʼю' };
        var en = { local: 'AI', team: 'Team', note: 'Team comments are visible to colleagues in the preview' };
        var L = uk;
        try { if (localStorage.getItem('dc-lang') === 'en') L = en; } catch (e) {}
        return [{ id: 'local', label: L.local, icon: 'bot', mark: 'agent', color: '#7C6CF0', private: true },
                { id: 'project', label: L.team, icon: 'team', note: L.note }];
```
Замінити на:
```python
        var uk = { local: 'Агент', team: 'Коментарі', note: 'Командні коментарі видно колегам у превʼю' };
        var en = { local: 'Agent', team: 'Comments', note: 'Team comments are visible to colleagues in the preview' };
        var L = uk;
        try { if (localStorage.getItem('dc-lang') === 'en') L = en; } catch (e) {}
        return [{ id: 'local', label: L.local, icon: 'agent', mark: 'agent', color: '#7C6CF0', private: true },
                { id: 'project', label: L.team, icon: 'comment', note: L.note }];
```

<!-- replace: app/i18n.js -->
Знайти:
```js
  audChipLocal: 'AI',
  audChipTeam: 'Команді',
```
Замінити на:
```js
  audChipLocal: 'Агент',
  audChipTeam: 'Коментарі',
```

<!-- replace: app/i18n.js -->
Знайти:
```js
  audChipLocal: 'AI',
  audChipTeam: 'Team',
```
Замінити на:
```js
  audChipLocal: 'Agent',
  audChipTeam: 'Comments',
```

<!-- replace: app/cmt-form.js -->
Знайти:
```js
 * Підписи форми, коли оболонка озброює інструмент піна (`CommentLayer.setAudience`): ті самі, що `cmtLabels`, плюс
 * кнопка «Надіслати» й плейсхолдери за адресатом (`local` — агент, `project` — команда). Превʼю (`ext-shell.js`) лишає
 * `cmtLabels`: текст кнопки в опублікованих превʼю не міняється.
 */
export function cmtLabelsPins(tr) {
  return { ...cmtLabels(tr), submit: tr("cmtFormSend"), placeholderLocal: tr("ptAskPh"), placeholderProject: tr("ptCommentPh"),
```
Замінити на:
```js
 * Підписи форми піна в Deai (0.42, адресат у полі): ті самі, що `cmtLabels`, плюс кнопка «Надіслати» й плейсхолдери за
 * адресатом, якого обирає перемикач (`local` — агент: «Що змінити?», `project` — коментарі: «Коментар»). Превʼю (`ext-shell.js`)
 * лишає `cmtLabels`: текст кнопки в опублікованих превʼю не міняється.
 */
export function cmtLabelsPins(tr) {
  return { ...cmtLabels(tr), submit: tr("cmtFormSend"), placeholderLocal: tr("cmtFormPh"), placeholderProject: tr("ptComment"),
```

<!-- replace: app/shell-palette.js -->
Знайти:
```js
  if (s.noTeam !== true) out.push({ id: "comments", group: "gView", labelKey: "ptComment", icon: "comment", kbd: "C", act: "comments" });
```
Замінити на:
```js
  if (s.noTeam !== true) out.push({ id: "comments", group: "gView", labelKey: "ptComment", icon: "comment", kbd: "C", act: "askagent" });   // 0.42: C — приціл, як і G
```

- [ ] **Крок 4: зелений.** Юніт-прогін → `tests` 4300 / 0, `commenter` 39 / 0. Python → `Ran 158 tests`, `OK`. Далі ширше Python, що читає `serve.py` (кілька хвилин):
  ```bash
  H=$(mktemp -d) && HOME="$H" python3 -B -m unittest tests.test_serve tests.test_publish_module tests.test_agent_state_serve tests.test_agent_show_serve tests.test_first_run_serve 2>&1 | grep -E '^(Ran|OK|FAILED)'
  ```
  → `Ran 885 tests`, `OK (skipped=1)`.

- [ ] **Крок 5: коміт.**
  ```bash
  git add -- tests/comment-aim-wiring.test.mjs ; git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(host): C/G/пігулка — приціл на один коментар; «Коментарі» — лише панель; адресат у полі (Агент / Коментарі), без памʼяті; ⌥ у «Макеті»; лічильник «Агента» окремою кнопкою, без «+» (0.42)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js app/island.js app/island-agent.js app/island-host.js app/serve.py app/i18n.js app/cmt-form.js app/shell-palette.js tests/comment-aim-wiring.test.mjs tests/comments-wiring.test.mjs tests/island.test.mjs tests/island-agent.test.mjs tests/inline-confirm.test.mjs tests/cmt-form.test.mjs tests/shell-palette.test.mjs tests/spaces-wiring.test.mjs tests/fixtures/legacy-golden/palette-behind.json tests/fixtures/legacy-golden/palette-off.json tests/fixtures/legacy-golden/palette-sync-unpublished.json tests/test_comments_role.py
  ```

- [ ] **Крок 6: свідок.** Пігулка знову відкриває панель замість прицілу:
  ```bash
  perl -pi -e 's/askagent: \(\) => \{ toggleAim\(\); \}/askagent: () => { setCommentsOpen(!cmtOpen); }/' app/app.js
  ```
  Юніт-прогін → `tests` 4299 / 1: «0.42: toggleAim і aimOff є; C/G/пігулка/⌘K — `BAR_ACTIONS.askagent` → toggleAim()»; `commenter` 39 / 0. Потім `git checkout -- app/app.js` → `tests` 4300 / 0, `commenter` 39 / 0.

---

## Завдання 4: живі тести під нову поведінку

**Файли:** див. «Карта файлів», рядок завдання 4. `tests/live/pin-tools.test.mjs` переписано більш ніж на 45 % — він іде цілим файлом (`<!-- rewrite: … -->`: замінити вміст файла рівно на блок).

Що міняється в живих тестах, загалом:
- **Приціл одноразовий.** Де тест клацав у макет після C/G чи після відкриття панелі й чекав коментаря — тепер спершу приціл (C, G, пігулка чи `CommentLayer.setCommentMode(true)`) і рівно один клік; другий коментар — новий приціл.
- **Панелі окремо від прицілу.** «Коментарі» — кнопкою острівця (`openCommentsPanel` / `closeCommentsPanel` у `_flow-fixture.mjs`); «Агент» — лічильником `.ds-island__counter[data-act="agent"]`. C/G панелей не відкривають.
- **Адресат — чипом у формі** (`pickAudience` у `_flow-fixture.mjs`; `createPinInFlow` без `aud` поводиться, як давній інструмент: G → агент, C → «Коментарі», якщо перемикач є).
- **Острівець:** пігулка — `data-act="askagent"`, `aria-pressed` = приціл; лічильник — окрема кнопка, «0» теж; «+» нема.
- **Новий `tests/live/agent-interaction.test.mjs`** — 8 перевірок зі спеки (розділ «Тести») і 2 — «⌥ всюди» (⌥-клік на «Флоу» — без прицілу, вибір полотна не міняється, у проході ворота зачинені; на «Огляді» — кадр не відкривається в «Макеті»). Спека: клік без ⌥ → прототип; ⌥-клік → форма й чернетка в точці кліку, прототип не міняється; C і G — приціл на один клік; Tab міняє адресата й форму чернетки, типово щоразу «Агент»; «Коментарям» — лише в «Коментарях», «Агенту» — лише в «Агенті»; без команди перемикача нема; у превʼю перемикача нема; острівець без «+», лічильник — панель, пігулка — приціл. Порти — власні бази `PORT_BASE` / `PREVIEW_PORT_BASE` / `STATIC_PORT_BASE` (бачить `tests/live-ports.test.mjs`).

- [ ] **Крок 1: блоки.**

<!-- replace: tests/live/_flow-fixture.mjs -->
Знайти:
```js
/** Озброює коментування клавішею (`tool` — "C" командний чи "G" агента; G зʼявиться в Т-В21) і чекає замка полотна `comment` (`onArmed` → `setLock('comment')`). */
export async function armTool(page, tool = "C") {
```
Замінити на:
```js
/** 0.42: C/G цілять у шар поточного виду; шару ще нема — клавіша нічого не робить. Чекає коментатора «Флоу» (`flc.layer`). */
export const flowLayerReady = (page) => page.waitForFunction(() => !!window.__dcFlcLayer?.(), null, { timeout: 15000 });
/** Озброює приціл коментування клавішею (`tool` — "C" чи "G": з 0.42 обидві роблять те саме — приціл на ОДИН коментар у шарі поточного виду, панелей не відкривають)
 *  і чекає замка полотна `comment` (`onArmed` → `setLock('comment')`). Адресата обирають у полі форми (за замовчуванням «Агент»). */
export async function armTool(page, tool = "C") {
  await flowLayerReady(page);
```

<!-- replace: tests/live/_flow-fixture.mjs -->
Знайти:
```js
  } catch { throw new Error(`armTool(${tool}): коментування не ввімкнулось (замка полотна нема)`); }
}
```
Замінити на:
```js
  } catch { throw new Error(`armTool(${tool}): коментування не ввімкнулось (замка полотна нема)`); }
}
/** 0.42: «Коментарі» відкриває лише кнопка острівця (C більше не панель). Ідемпотентно: уже відкрита — нічого не робить. */
export async function openCommentsPanel(page) {
  if (await page.locator("#cmt-panel").evaluate((e) => e.hidden)) await page.locator('#isl-tools [data-act="comments"]').click();
  await page.waitForSelector("#cmt-panel:not([hidden])");
}
/** 0.42: закриває панель «Коментарі» кнопкою острівця; закрита — нічого не робить. */
export async function closeCommentsPanel(page) {
  if (!(await page.locator("#cmt-panel").evaluate((e) => e.hidden))) await page.locator('#isl-tools [data-act="comments"]').click();
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
}
/** 0.42: у відкритій формі піна обрати адресата чипом (`local` — «Агент», `project` — «Коментарі»); без перемикача (команди нема / лежить) — нічого не робить. Повертає, чи чип натиснуто. */
export async function pickAudience(page, aud) {
  const chip = page.locator(`[data-comment-layer] .compose .caud .caud-b[data-pick="${aud}"]`);
  if (!(await chip.count())) return false;
  if ((await chip.getAttribute("aria-pressed")) !== "true") await chip.click();
  return true;
}
```

<!-- replace: tests/live/_flow-fixture.mjs -->
Знайти:
```js
/** Створює пін кліком по елементу кадру `ref` (за `pred`), вводить `text`, Enter; повертає id коментаря. Порядок: озброїти (панель коментарів стискає полотно) → політ до кадру
 *  через рядок шару `[data-layer-ref]` (`fly: false` — камера вже на місці) → камера стала → точка елемента → клік. `aud` ("project"/"local") — інструмент C/G (Т-В21: чипів адресата у формі більше нема). */
export async function createPinInFlow(page, ref, pred, text, { tool = "C", aud = null, fly = true } = {}) {
  await armTool(page, aud === "project" ? "C" : aud === "local" ? "G" : tool);   // Т-В21: адресата дає інструмент (C — команда, G — агент), чипів у формі нема
  await page.waitForTimeout(450);                                    // панель виїхала й полотно стиснуто — політ до кадру міряє вже справжній габарит
```
Замінити на:
```js
/** Створює пін кліком по елементу кадру `ref` (за `pred`), вводить `text`, Enter; повертає id коментаря. Порядок: приціл (C/G, одноразовий) → політ до кадру
 *  через рядок шару `[data-layer-ref]` (`fly: false` — камера вже на місці) → камера стала → точка елемента → клік → адресат чипом у формі → текст → Enter.
 *  `aud` ("project"/"local") — адресат (0.42: чип у полі; «Агент» — за замовчуванням щоразу). Без `aud` лишається давня поведінка: `tool` "G" — агент, "C" — команда,
 *  якщо перемикач у формі є (команда лежить чи її нема — чипів нема, пін агентський). Приціл після відкриття форми знімається сам; панель «Коментарі» не відкривається. */
export async function createPinInFlow(page, ref, pred, text, { tool = "C", aud = null, fly = true } = {}) {
  await armTool(page, tool);
  await page.waitForTimeout(450);                                    // замок полотна стоїть, камера могла рухатись — політ до кадру міряє вже справжній габарит
```

<!-- replace: tests/live/_flow-fixture.mjs -->
Знайти:
```js
  await clickAt(page, at);
  await page.locator("[data-comment-layer] .compose textarea").fill(text);
```
Замінити на:
```js
  await clickAt(page, at);
  await page.waitForSelector("[data-comment-layer] .compose textarea");
  await pickAudience(page, aud ?? (String(tool).toUpperCase() === "G" ? "local" : "project"));
  await page.locator("[data-comment-layer] .compose textarea").fill(text);
```

<!-- file: tests/live/agent-interaction.test.mjs -->
```js
/**
 * 0.42, «коментар без режиму»: клік без ⌥ і без прицілу йде в прототип, ⌥-клік або приціл (C / G / пігулка «Агент») ставлять коментар,
 * адресата (Агент / Коментарі) обирають у полі, а не режимом. Справжній сервер і Chromium (`_flow-fixture.mjs`); три середовища:
 *   · «team» (`openFlowWithTeam`) — командний канал `memo`: у полі є перемикач адресата (тести 1–5, 8);
 *   · «solo» (`openFlowSolo`) — простір без командного каналу: перемикача нема, пін агента (тест 6);
 *   · опубліковане превʼю (власний `boot`, як у `preview-comments.test.mjs`) — перемикача нема, лише команда (тест 7).
 *
 * Мапа «перевірка → запобіжник» (`commenter/src/comment-layer.js`, `app/app.js`):
 *   1 клік без ⌥ → прототип        — `host.gesture` + `_clickHandler` лише при ⌥ чи прицілі; `window.__dcCmtGesture`.
 *   2 ⌥-клік: форма й чернетка піна — `.pin.draft` (`_paintDraft`), `_draftAt` за `meta.anchor`; прототип не бачить ⌥-подій (window capture).
 *   3 приціл на ОДИН коментар      — `toggleAim`/`aimOff`, `_armComment(false)` при відкритті форми; C і G — той самий `BAR_ACTIONS.askagent`.
 *   4 Tab міняє адресата           — `_tabFlip`, `_onAudPick` (плейсхолдер, форма чернетки); типово `local` щоразу (памʼяті `dc-cmt-aud` нема).
 *   5 маршрут за адресатом         — `DualStore` за `_aud`: «Коментарі» → рядки панелі, «Агент» → картка `pin:<id>`.
 *   6 простір без команди          — `noTeamComments()` → одна аудиторія, перемикача нема.
 *   7 превʼю                       — `PREVIEW_HOST_ARG` без `live` і без `audiences`: нічого не змінилось.
 *   8 острівець                    — лічильник окремою кнопкою (`agent.counter`), «+» нема, пігулка — приціл (`aria-pressed` = приціл).
 *   9–10 ⌥ всюди (власник 04.12)   — «Флоу» й «Огляд»: `commentsHost().gesture` → `cmtGestureOk(вид)`, `_altAim` на полотні — `anchors.hit`;
 *                                    охорона ⌥-натискань (вибору й «відкрити кадр» нема); у проході «Флоу» ⌥ не діє (`!walk`).
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { userInfo } from "node:os";
import path from "node:path";
import test from "node:test";

import { chromium } from "playwright";

import { startMemo } from "./_memo.mjs";
import { freePort } from "./_port.mjs";
import { startServer } from "./fixture.mjs";
import { t45Task } from "./_t45-fixture.mjs";
import { VIEW, postJson, sleep, stop } from "./_spaces-kit.mjs";
import {
  elementPoint, flowLayerReady, openFlowSolo, openFlowWithTeam, readLocalComments as readLocal, readTeamComments as readTeam, resetComments, settleFlow,
  setupFlowFixture, teardownFlowFixture, waitComment,
} from "./_flow-fixture.mjs";

/* Власна смуга портів файла (назви `*PORT_BASE` бачить `tests/live-ports.test.mjs`): головний сервер 61100, команда +100 (61200), «solo» +400 (61500) — це дає `_flow-fixture.mjs`; превʼю — 61700 (сервер) і 61800 (статика). */
const PORT_BASE = 61100;
const PREVIEW_PORT_BASE = 61700;
const STATIC_PORT_BASE = 61800;

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const COMPOSE = "[data-comment-layer] .compose";
const DRAFT = "[data-comment-layer] .pin.draft";
const PIN = "[data-comment-layer] .pin:not(.draft)";
const SUB = "[data-testid=subscribe]";           // інтерактивний елемент прототипу: кнопка, що на клік міняє свій стан (див. `wireProto`)
const PILL = ".ds-island__pill";
const COUNTER = ".ds-island__counter";

const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
const agentShown = (page) => page.locator("#agent-panel").isVisible();
const cmtShown = (page) => page.locator("#cmt-panel").isVisible();
const frameLayer = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
const waitAim = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });
const pressed = (page, sel, want) => page.waitForFunction(([s, w]) => document.querySelector(s)?.getAttribute("aria-pressed") === w, [sel, String(want)], { timeout: 8000 });
const pickOf = (frame) => frame.locator(`${COMPOSE} .caud .caud-b[aria-pressed="true"]`).getAttribute("data-pick");
const composeTa = (frame) => frame.locator(`${COMPOSE} textarea`);
const proto = (frame) => frame.evaluate((s) => { const b = document.querySelector(s); return { n: b.dataset.n, on: b.classList.contains("dc-on") }; }, SUB);

test.before(async () => { await setupFlowFixture({ portBase: PORT_BASE }); });
test.after(async () => { await teardownFlowFixture(); });

/** Прототип: кнопка «Підписатися» на клік рахує натискання й перемикає клас — видимий стан, який міняє лише ПРОСТИЙ клік по сторінці. */
async function wireProto(frame) {
  await frame.waitForSelector(SUB);
  await frame.evaluate((s) => {
    const b = document.querySelector(s);
    b.dataset.n = "0";
    b.addEventListener("click", () => { b.dataset.n = String(Number(b.dataset.n) + 1); b.classList.toggle("dc-on"); });
  }, SUB);
}

/** «Макет» на сторінці `holovna` у вже відкритій сторінці оболонки (режим `none`): свіже завантаження з хешем, потім «Макет», шар коментатора в рамці піднято, прототип обв'язано. */
async function toLayout(page) {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await wireProto(frame);
  return frame;
}
async function openTeam() {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  const frame = await toLayout(page);
  await page.waitForSelector('[data-act="comments"]');             // є командний канал: кнопка «Коментарі» в острівці
  return { page, frame };
}
async function openSolo() {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  resetComments(page);
  const frame = await toLayout(page);
  return { page, frame };
}

/** Фокус у документі оболонки (після кліків у рамці він в рамці): клавіші C/G/Esc тоді йдуть в обробник оболонки. */
const focusShell = (page) => page.evaluate(() => { document.getElementById("frame").blur(); window.focus(); });
/** ⌥-клік по елементу кадру: наведення з ⌥ (контур) і сам клік; форма відкрита, її поле — повертаємо. */
async function altClick(frame, sel) {
  const el = frame.locator(sel).first();
  await el.hover({ modifiers: ["Alt"] });
  await frame.page().waitForTimeout(150);
  await el.click({ modifiers: ["Alt"] });
  const ta = composeTa(frame);
  await ta.waitFor({ timeout: 8000 });
  return ta;
}
/** Лишає коментар через ⌥-клік: `aud` — "local" (Агент, типово) чи "project" (Коментарі, Tab); повертає id коментаря з сховища. */
async function leave(page, frame, sel, text, aud = "local") {
  const ta = await altClick(frame, sel);
  if (aud === "project") {
    await ta.press("Tab");
    await frame.locator(`${COMPOSE} .caud .caud-b[data-pick="project"][aria-pressed="true"]`).waitFor();
  }
  await ta.fill(text);
  await ta.press("Enter");
  const c = await waitComment(page, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  return c.id;
}

/* ═══════════ 1–2: клік і ⌥-клік у «Макеті» ═══════════ */

test("0.42: клік без ⌥ і без прицілу йде в прототип: його стан міняється, піна й форми нема", async () => {
  const { page, frame } = await openTeam();
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "приціл на старті");
  assert.deepEqual(await proto(frame), { n: "0", on: false });
  await frame.locator(SUB).click();
  assert.deepEqual(await proto(frame), { n: "1", on: true }, "простий клік не дійшов до прототипу");
  await page.waitForTimeout(400);                                    // форма й пін (якби були) вже зʼявились би
  assert.equal(await frame.locator("[data-comment-layer] .pin").count(), 0, "простий клік поставив пін");
  assert.equal(await frame.locator(COMPOSE).count(), 0, "простий клік відкрив форму");
  await frame.locator(SUB).click();
  assert.deepEqual(await proto(frame), { n: "2", on: false }, "другий клік не повернув стан");
  assert.equal(await frame.locator("[data-comment-layer] .pin").count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: ⌥-клік відкриває форму й чернетку піна в точці кліку; прототип не змінюється; після Enter є справжній пін, чернетки нема", async () => {
  const { page, frame } = await openTeam();
  const ta = await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor({ timeout: 8000 });
  assert.equal(await frame.locator(DRAFT).count(), 1, "одна чернетка піна");
  assert.equal(await frame.locator(DRAFT).getAttribute("aria-hidden"), "true");
  assert.equal(await frame.locator(PIN).count(), 0, "справжнього піна ще нема");
  /* Playwright клацає по ЦЕНТРУ елемента: гострий куток чернетки — у центрі кнопки. */
  const c = await frame.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, SUB);
  const at = await frame.locator(DRAFT).evaluate((e) => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top) }));
  assert.ok(Math.abs(at.x - c.x) <= 3 && Math.abs(at.y - c.y) <= 3, `чернетка не в точці кліку: ${JSON.stringify(at)} проти ${JSON.stringify(c)}`);
  assert.deepEqual(await proto(frame), { n: "0", on: false }, "⌥-клік дійшов до прототипу");
  await ta.fill("Збільшити кнопку");
  await ta.press("Enter");
  await waitComment(page, /Збільшити кнопку/);
  await frame.locator(PIN).first().waitFor({ timeout: 8000 });
  assert.equal(await frame.locator(PIN).count(), 1, "справжній пін зʼявився");
  assert.equal(await frame.locator(DRAFT).count(), 0, "чернетка лишилась після надсилання");
  assert.equal(await frame.locator(COMPOSE).count(), 0, "форма лишилась після надсилання");
  assert.deepEqual(await proto(frame), { n: "0", on: false }, "надсилання змінило прототип");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 3: приціл на один коментар ═══════════ */

test("0.42: C і G озброюють приціл на ОДИН коментар без панелей; після кліку форма, приціл знято; C двічі вимикає; Esc знімає", async () => {
  const { page, frame } = await openTeam();
  for (const key of ["c", "g"]) {
    await focusShell(page);
    await page.keyboard.press(key);
    await waitAim(page, true);
    await pressed(page, PILL, true);
    assert.equal(await agentShown(page), false, `${key.toUpperCase()} відкрив «Агент»`);
    assert.equal(await cmtShown(page), false, `${key.toUpperCase()} відкрив «Коментарі»`);
    assert.equal(await frameLayer(page), true, "шар рамки не озброєно");
    const btn = frame.locator(SUB);
    await btn.hover();                                               // коментатор рахує ціль з наведення: без паузи клік губиться
    await page.waitForTimeout(150);
    await btn.click();
    await composeTa(frame).waitFor({ timeout: 8000 });
    await waitAim(page, false);
    await pressed(page, PILL, false);
    assert.equal(await frameLayer(page), false, "шар рамки лишився озброєним після відкриття форми (`CommentLayer.commentMode`)");
    assert.equal(await agentShown(page), false);
    assert.equal(await cmtShown(page), false);
    assert.deepEqual(await proto(frame), { n: "0", on: false }, "клік під прицілом дійшов до прототипу");
    await composeTa(frame).press("Escape");
    await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
    assert.equal(await frame.locator(DRAFT).count(), 0, "чернетка лишилась після Esc");
  }
  /* Друге C знімає приціл. */
  await focusShell(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  await page.keyboard.press("c");
  await waitAim(page, false);
  await pressed(page, PILL, false);
  assert.equal(await frameLayer(page), false);
  /* Esc в оболонці знімає приціл; панелі не чіпає. */
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  await pressed(page, PILL, false);
  assert.equal(await frameLayer(page), false);
  assert.equal(await agentShown(page), false);
  assert.equal(await cmtShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 4: адресат у полі ═══════════ */

test("0.42: Tab у формі міняє адресата (Агент ⇄ Коментарі): чип, плейсхолдер і форма чернетки піна; типово щоразу Агент", async () => {
  const { page, frame } = await openTeam();
  const phAgent = await T(page, "cmtFormPh"), phTeam = await T(page, "ptComment");
  assert.notEqual(phAgent, phTeam, "плейсхолдери адресатів мають різнитись");
  const ta = await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor();
  assert.equal(await pickOf(frame), "local", "типовий адресат — Агент");
  assert.equal(await ta.getAttribute("placeholder"), phAgent);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true, "чернетка агента — пін із маркою (`agent`)");
  assert.equal(await frame.locator(`${DRAFT} svg`).count(), 1, "марка агента на чернетці");
  await ta.press("Tab");
  await frame.locator(`${COMPOSE} .caud-b[data-pick="project"][aria-pressed="true"]`).waitFor();
  assert.equal(await pickOf(frame), "project");
  assert.equal(await ta.getAttribute("placeholder"), phTeam);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), false, "чернетка команди — звичайна бульбашка");
  assert.equal(await frame.locator(`${DRAFT} svg`).count(), 0, "марки на чернетці команди нема");
  await ta.press("Tab");
  await frame.locator(`${COMPOSE} .caud-b[data-pick="local"][aria-pressed="true"]`).waitFor();
  assert.equal(await ta.getAttribute("placeholder"), phAgent);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true, "чернетка знову агентська");
  assert.equal(await frame.locator(`${DRAFT} svg`).count(), 1);
  /* Лишаємо командний коментар… */
  await ta.press("Tab");
  await frame.locator(`${COMPOSE} .caud-b[data-pick="project"][aria-pressed="true"]`).waitFor();
  await ta.fill("Командна правка");
  await ta.press("Enter");
  await waitComment(page, /Командна правка/);
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  /* …а наступна форма знову починає з Агента (памʼяті вибору нема). */
  const ta2 = await altClick(frame, "h1");
  assert.equal(await pickOf(frame), "local", "після командного коментаря типовим став не Агент");
  assert.equal(await ta2.getAttribute("placeholder"), phAgent);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true);
  await ta2.press("Escape");
  await frame.locator(COMPOSE).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await frame.locator(DRAFT).count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 5: маршрут ═══════════ */

test("0.42: коментар «Коментарям» лише в панелі «Коментарі», коментар «Агенту» лише в панелі «Агент» (картка pin:<id>)", async () => {
  const { page, frame } = await openTeam();
  const idTeam = await leave(page, frame, SUB, "Для колег", "project");
  const idAgent = await leave(page, frame, "h1", "Для агента", "local");
  assert.notEqual(idTeam, idAgent);
  assert.equal(readKind(page, idTeam), "team");
  assert.equal(readKind(page, idAgent), "agent");
  /* «Коментарі»: рядок командного, агентського нема. */
  await page.locator('[data-act="comments"]').first().click();
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${idTeam}"]`);
  assert.equal(await page.locator(`#cmt-panel .cmt-row[data-cid="${idAgent}"]`).count(), 0, "пін агента потрапив у «Коментарі»");
  assert.equal(await agentShown(page), false, "«Коментарі» відкрили й «Агент»");
  /* «Агент»: картка pin:<id> агентського, командного нема. */
  await page.locator(COUNTER).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), idAgent, { timeout: 8000 });
  const items = await page.evaluate(() => window.__dcAgentItems());
  assert.equal(items.some((k) => k.endsWith(idTeam)), false, `командний пін у «Агенті»: ${items}`);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1, "рівно одна картка піна агента");
  assert.equal(await page.locator(`#agent-panel [data-cid="${idTeam}"]`).count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});
/** Де лежить коментар: у командному сховищі (`memo`) чи в локальному файлі агента. */
function readKind(page, id) {
  const team = readTeam(page).some((x) => x.id === id), local = readLocal(page).some((x) => x.id === id);
  return team && !local ? "team" : local && !team ? "agent" : `?${team}/${local}`;
}

/* ═══════════ 6: без командного каналу ═══════════ */

test("0.42: простір без командного каналу: у формі нема перемикача адресата, пін іде агенту", async () => {
  const { page, frame } = await openSolo();
  assert.equal(await page.locator('[data-act="comments"]').count(), 0, "кнопка «Коментарі» без команди");
  const ta = await altClick(frame, SUB);
  await frame.locator(DRAFT).waitFor();
  assert.equal(await frame.locator(`${COMPOSE} .caud`).count(), 0, "перемикач адресата без команди");
  assert.equal(await frame.locator(`${COMPOSE} .caud-b`).count(), 0);
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true, "чернетка — агента");
  assert.equal(await ta.getAttribute("placeholder"), await T(page, "cmtFormPh"));
  await ta.press("Tab");                                             // без перемикача Tab лишається звичайним: адресат не міняється
  assert.equal(await frame.locator(DRAFT).evaluate((e) => e.classList.contains("agent")), true);
  await ta.fill("Агенту без команди");
  await ta.press("Enter");
  const c = await waitComment(page, /Агенту без команди/);
  assert.notEqual(c._aud, "project", "запис не командний");
  assert.equal(readLocal(page).some((x) => x.id === c.id), true, "запис у файлі агента");
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), c.id, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 7: опубліковане превʼю ═══════════ */

const MODULES_DIR = path.resolve("tests/fixtures/modules");
const SPACE = "mod";
const TASK = "fixture";
const CHANNEL = `deai/${SPACE}/${TASK}`;
const USER_KEY = "comment-layer:user";
const CDN = "cdn.jsdelivr.net";
const isLocal = (u) => {
  const x = new URL(u);
  if (["data:", "blob:", "about:"].includes(x.protocol)) return true;
  return ["http:", "https:", "ws:", "wss:"].includes(x.protocol) && ["127.0.0.1", "localhost"].includes(x.hostname);
};
function browsersPath() {
  if (process.env.PLAYWRIGHT_BROWSERS_PATH) return process.env.PLAYWRIGHT_BROWSERS_PATH;
  const home = userInfo().homedir;
  if (process.platform === "darwin") return path.join(home, "Library", "Caches", "ms-playwright");
  return path.join(process.env.XDG_CACHE_HOME || path.join(home, ".cache"), "ms-playwright");
}
async function until(fn, what, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { last = await fn(); if (last) return last; await sleep(100); }
  return assert.fail(`не дочекались: ${what} (останнє значення: ${JSON.stringify(last)})`);
}

test("0.42: опубліковане превʼю: у формі нема перемикача адресата — лише команда; запис іде в командний канал", async (t) => {
  /* Сервер + memo + збірка превʼю + статика над `publish/` — так само, як `boot` у `preview-comments.test.mjs`. */
  const memo = await startMemo();
  t.after(() => memo.close());
  const task = t45Task();
  const server = await startServer(null, {
    portBase: PREVIEW_PORT_BASE, spaces: [{ name: "Mod", id: SPACE, color: "space-3", tasks: { [TASK]: { dir: task.dir, title: "Задача" } } }],
    env: { DEAI_EXTRA_MODULES: MODULES_DIR, PLAYWRIGHT_BROWSERS_PATH: browsersPath() },
  });
  t.after(() => stop(server.child));
  const en = await (await postJson(server.url, "/api/module-enable", {
    space: SPACE, id: "memo-comments", settings: { endpoint: memo.url }, secrets: { token: "TOKEN-PRIVATE", pubkey: "PUBKEY" },
  })).json();
  assert.equal(en.ok, true, `module-enable: ${JSON.stringify(en)}`);
  const res = await postJson(server.url, "/api/publish", {});
  const body = await res.json();
  assert.equal(res.status, 200, `POST /api/publish: ${JSON.stringify(body)}`);
  const out = path.join(server.home, "deai-published", SPACE, TASK);
  const port = await freePort(STATIC_PORT_BASE);
  const stat = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "-d", out], { stdio: "ignore" });
  t.after(() => stat.kill());
  const base = `http://127.0.0.1:${port}`;
  await until(async () => { try { return (await fetch(`${base}/manifest.json`)).ok; } catch { return false; } }, "статичний сервер превʼю");

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const ctx = await browser.newContext({ viewport: VIEW });
  t.after(() => ctx.close());
  await ctx.route((u) => !isLocal(u.href), (route) => (new URL(route.request().url()).hostname === CDN
    ? route.fulfill({ status: 200, contentType: "application/javascript", body: "" }) : route.abort("blockedbyclient")));
  await ctx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch { /* пісочниця */ } }, [USER_KEY, "Рецензент"]);   // імʼя відоме: без діалогу імені
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${base}/#p=${encodeURIComponent("it1/holovna")}`);
  await page.locator("#agpass, #bar .bar").first().waitFor({ state: "attached" });
  if (await page.locator("#agpass").count()) { await page.fill("#agpass", "1100"); await page.click("#authform button"); }
  await page.locator("#bar .bar").waitFor();
  const frame = await until(() => page.frames().find((f) => /\/it1\/holovna\/index\.html$/.test(f.url())) ?? null, "рамка макета");
  await frame.waitForLoadState("load");
  await until(() => frame.evaluate(() => !!(window.CommentLayer && window.CommentLayer._inited)).catch(() => false), "коментатор у рамці");

  await page.keyboard.press("c");                                    // як у `preview-comments` (тест 10): відкрита панель вмикає додавання
  await until(() => frame.evaluate(() => !!window.CommentLayer.commentMode), "додавання ввімкнулось");
  await frame.locator("h1").click();
  const ta = frame.locator(`${COMPOSE} textarea`);
  await ta.waitFor();
  assert.equal(await frame.locator(`${COMPOSE} .caud`).count(), 0, "у превʼю є перемикач адресата");
  assert.equal(await frame.locator(`${COMPOSE} .caud-b`).count(), 0);
  assert.equal(await frame.locator(DRAFT).count(), 0, "превʼю малює чернетку піна");
  await ta.fill("Превʼю: лише команда");
  await frame.locator(`${COMPOSE} .save`).click();
  const row = await until(() => (memo.store.get(CHANNEL) ?? []).find((c) => c.text === "Превʼю: лише команда") ?? null, "коментар у сервісі команди");
  assert.ok(row.id, "рядок команди");
  assert.deepEqual(errors, []);
});

/* ═══════════ 8: острівець ═══════════ */

test("0.42: острівець: «+» нема; лічильник — окрема кнопка панелі «Агент»; пігулка не відкриває панель, а озброює приціл", async () => {
  const { page } = await openTeam();
  await page.waitForSelector(COUNTER);
  assert.equal(await page.locator('[data-island="add"]').count(), 0, "кнопка «+» лишилась");
  const counter = page.locator(COUNTER).first(), pill = page.locator(PILL).first();
  assert.equal(await counter.getAttribute("data-act"), "agent");
  assert.equal(await counter.getAttribute("aria-label"), await T(page, "agPanel"));
  assert.equal(await pill.getAttribute("data-act"), "askagent");
  assert.equal(await counter.getAttribute("aria-pressed"), "false");
  assert.equal(await agentShown(page), false);
  /* Лічильник відкриває й закриває панель «Агент», приціл не чіпає. */
  await counter.click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  await pressed(page, COUNTER, true);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "лічильник озброїв приціл");
  assert.equal(await pill.getAttribute("aria-pressed"), "false", "пігулка притиснута панеллю (а не прицілом)");
  await counter.click();
  await pressed(page, COUNTER, false);
  assert.equal(await agentShown(page), false, "другий клік по лічильнику не закрив панель");
  /* Пігулка: панель не відкриває, озброює приціл; повторний клік знімає. */
  await pill.click();
  await waitAim(page, true);
  await pressed(page, PILL, true);
  assert.equal(await agentShown(page), false, "пігулка відкрила панель «Агент»");
  assert.equal(await counter.getAttribute("aria-pressed"), "false");
  assert.equal(await frameLayer(page), true);
  await pill.click();
  await waitAim(page, false);
  await pressed(page, PILL, false);
  assert.equal(await agentShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 9–10: ⌥ всюди — «Флоу» й «Огляд» (власник 04.12) ═══════════ */

const SUB_GEO = (e) => e.tag === "button" && /підписатися/i.test(e.text);   // геометрія кадру: текст нормалізовано (нижній регістр)
/** ⌥-клік у точку вікна: наведення з ⌥ (рамка жесту), пауза, клік — ⌥ утримано клавіатурою, Playwright додає його до подій миші. */
async function altClickAt(page, at) {
  await page.mouse.move(at.x - 2, at.y);
  await page.keyboard.down("Alt");
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(150);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.up("Alt");
}

test("0.42 (⌥ всюди): ⌥-клік по кадру «Флоу» — форма й чернетка без прицілу, вибір на полотні не міняється; Enter — пін агента; у проході ⌥ не діє", async () => {
  const page = await openFlowWithTeam(FLOW);                          // одразу «Флоу», знімки завантажено
  resetComments(page);
  await flowLayerReady(page);
  await page.locator('[data-layer-ref="a"]').first().click();        // політ до кадру `holovna`
  await settleFlow(page);
  const at = await elementPoint(page, "a", SUB_GEO);
  const before = JSON.stringify(await page.evaluate(() => window.__dcFvSelection()));
  await altClickAt(page, at);
  const FC = "#flow-root [data-comment-layer]";
  const ta = page.locator(`${FC} .compose textarea`);
  await ta.waitFor({ timeout: 8000 });
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "⌥ — без прицілу");
  await page.locator(`${FC} .pin.draft`).waitFor();
  assert.equal(await page.locator(`${FC} .pin.draft`).evaluate((e) => e.classList.contains("agent")), true, "чернетка — агента (типово)");
  assert.equal(JSON.stringify(await page.evaluate(() => window.__dcFvSelection())), before, "⌥-натискання дійшло до полотна: вибір змінився");
  await ta.fill("Альт у Флоу");
  await ta.press("Enter");
  const c = await waitComment(page, /Альт у Флоу/);
  assert.equal(readLocal(page).some((x) => x.id === c.id), true, "пін агента — у файлі агента");
  await page.locator(`${FC} .compose`).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await page.locator(`${FC} .pin.draft`).count(), 0);
  /* Прохід: ворота жесту «Флоу» зачинені (спека: ⌥ під час проходу не діє); вийшли — знову відчинені. */
  assert.equal(await page.evaluate(() => window.__dcFlcLayer()._gestureOk()), true, "поза проходом ⌥ на «Флоу» дозволено");
  await page.locator("#flow-head #walkbtn").click();
  await page.waitForSelector(".fv-walk:not([hidden])");
  assert.equal(await page.evaluate(() => window.__dcFlcLayer()._gestureOk()), false, "у проході ⌥ діє");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector(".fv-walk:not([hidden])"));
  assert.equal(await page.evaluate(() => window.__dcFlcLayer()._gestureOk()), true);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42 (⌥ всюди): ⌥-клік по кадру «Огляду» — форма й чернетка без прицілу; кадр не відкривається в «Макеті»; Esc — ні форми, ні чернетки", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  const OC = "#canvas [data-comment-layer]";
  const at = await page.evaluate(() => { const r = document.querySelector('.cv-card[data-key="holovna"] .cv-card-body').getBoundingClientRect(); return { x: r.left + 120, y: r.top + 160 }; });
  /* Геометрія кадру їде асинхронно: чекаємо, поки ⌥-наведення намалює рамку (`anchors.hit` знайшов елемент). */
  await page.mouse.move(at.x - 2, at.y);
  await page.keyboard.down("Alt");
  let hov = false;
  for (let i = 0; i < 60 && !hov; i++) {
    await page.mouse.move(at.x + (i % 2), at.y);
    hov = await page.evaluate((s) => { const b = document.querySelector(s)?.shadowRoot?.querySelector(".clhov"); return !!b && b.style.display !== "none"; }, OC);
    if (!hov) await page.waitForTimeout(150);
  }
  await page.keyboard.up("Alt");
  assert.ok(hov, "⌥-наведення не намалювало рамки кадру");
  await altClickAt(page, at);
  const ta = page.locator(`${OC} .compose textarea`);
  await ta.waitFor({ timeout: 8000 });
  assert.equal(await page.evaluate(() => document.getElementById("canvas").hidden), false, "⌥-клік відкрив кадр у «Макеті»");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "⌥ — без прицілу");
  assert.equal(await page.locator(`${OC} .pin.draft`).count(), 1, "чернетка піна");
  assert.equal(await page.locator(`${OC} .compose .caud-b[data-pick="local"][aria-pressed="true"]`).count(), 1, "типово — «Агент»");
  await ta.press("Escape");
  await page.locator(`${OC} .compose`).waitFor({ state: "detached", timeout: 8000 });
  assert.equal(await page.locator(`${OC} .pin.draft`).count(), 0, "чернетка лишилась після Esc");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  clickOnFrame, createPinInFlow, openFlow, openFlowWithTeam, openMockupMode, pinCenter, post, readLocalComments, readTeamComments, resetComments, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, zoomTo,
```
Замінити на:
```js
  clickOnFrame, createPinInFlow, openCommentsPanel, openFlow, openFlowWithTeam, openMockupMode, pinCenter, post, readLocalComments, readTeamComments, resetComments, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, zoomTo,
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
const PILL = '#hud [data-act="agent"]';
```
Замінити на:
```js
/* 0.42: панель «Агент» відкриває окрема кнопка-лічильник поруч із пігулкою (`data-act="agent"`; пігулка `askagent` — приціл). Число — просто бейдж усередині. */
const PILL = '#hud [data-island="count"][data-act="agent"]';
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
test("1: пін, поставлений у «Макеті», — картка pin у #agent-panel; закриття → «Готово», «Відкрити знову» повертає; пігулка рахує пін", async () => {
  resetComments();
  await post("/api/tuner", { action: "clear" });
  const { page } = await openMockupMode();
  await page.keyboard.press("g");                                         // «Запитати агента»: панель «Агент» і озброєний шар
  await agentUp(page);
```
Замінити на:
```js
test("1: пін, поставлений у «Макеті» (G — приціл), — картка pin у #agent-panel; закриття → «Готово», «Відкрити знову» повертає; лічильник рахує пін", async () => {
  resetComments();
  await post("/api/tuner", { action: "clear" });
  const { page } = await openMockupMode();
  await page.keyboard.press("g");                                         // «Запитати агента»: приціл на один коментар (0.42: панелей не відкриває; адресат за замовчуванням — «Агент»)
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  assert.equal(await page.locator("#agent-panel").evaluate((e) => e.hidden), true, "приціл панель «Агент» не відкриває");
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  assert.equal((await page.locator(`${PILL} .ds-island__count .ds-badge:not(.ds-badge--warn)`).textContent()).trim(), "1", "пігулка рахує пін ще до відкриття панелі");
  const card = page.locator('#agent-panel .ag-it[data-src="pin"]');          // панель уже відкрита G
```
Замінити на:
```js
  assert.equal((await page.locator(`${PILL} .ds-badge:not(.ds-badge--warn)`).textContent()).trim(), "1", "пігулка рахує пін ще до відкриття панелі");
  await pillClick(page);                                                  // 0.42: панель відкриває лічильник
  const card = page.locator('#agent-panel .ag-it[data-src="pin"]');
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  await page.waitForSelector(`${PILL} .ds-island__count .ds-badge--warn`);
  assert.equal((await page.locator(`${PILL} .ds-island__count .ds-badge--warn`).textContent()).trim(), "1");
```
Замінити на:
```js
  await page.waitForSelector(`${PILL} .ds-badge--warn`);
  assert.equal((await page.locator(`${PILL} .ds-badge--warn`).textContent()).trim(), "1");
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  const cardInPanel = `#cmt-panel [data-cid="${id}"]`;
  await page.waitForSelector(cardInPanel);
```
Замінити на:
```js
  const cardInPanel = `#cmt-panel [data-cid="${id}"]`;
  await openCommentsPanel(page);                                          // 0.42: створення піна панелі не відкриває
  await page.waitForSelector(cardInPanel);
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");                                          // назад у «Коментарі»: коментар на місці
```
Замінити на:
```js
  await openCommentsPanel(page);                                          // назад у «Коментарі» (кнопка острівця; C — лише приціл): коментар на місці
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  assert.equal(Number((await page.locator(`${PILL} .ds-island__count .ds-badge:not(.ds-badge--warn), ${PILL} .ds-island__count .ds-badge--warn`).first().textContent()).trim()), total, "число на пігулці = елементи панелі");
```
Замінити на:
```js
  assert.equal(Number((await page.locator(`${PILL} .ds-badge:not(.ds-badge--warn), ${PILL} .ds-badge--warn`).first().textContent()).trim()), total, "число на пігулці = елементи панелі");
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
test("10: G у «Макеті»: пін, поставлений клавішею G (інструмент «Запитати агента»), зʼявляється карткою pin у #agent-panel (панель уже відкрита G, «Коментарі» — ні)", async () => {
  resetComments();
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await agentUp(page);
  assert.equal(await page.locator("#cmt-panel").isVisible(), false);
```
Замінити на:
```js
test("10: G у «Макеті»: пін, поставлений після G (приціл «Запитати агента»), зʼявляється карткою pin у #agent-panel (панель відкриває лічильник; «Коментарі» не відкриваються)", async () => {
  resetComments();
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  assert.equal(await page.locator("#cmt-panel").isVisible(), false);
  assert.equal(await page.locator("#agent-panel").isVisible(), false, "0.42: G панелі «Агент» не відкриває");
```

<!-- replace: tests/live/agent-sources.test.mjs -->
Знайти:
```js
  await waitSrcs(page, { pin: 1 });
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="pin:${c.id}"]`).count(), 1);
```
Замінити на:
```js
  await waitSrcs(page, { pin: 1 });
  assert.equal(await page.locator("#cmt-panel").isVisible(), false, "«Коментарі» не відкрились");
  await pillClick(page);
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="pin:${c.id}"]`).count(), 1);
```

<!-- replace: tests/live/claude-status.test.mjs -->
Знайти:
```js
test("G: з увімкненим коментуванням острівець лишається внизу (без підйому), смужка режимів коментатора не показана, режими — в острівці", async (t) => {
```
Замінити на:
```js
test("G: з озброєним прицілом коментування (0.42) острівець лишається внизу (без підйому), смужка режимів коментатора не показана, режими — в острівці", async (t) => {
```

<!-- replace: tests/live/claude-status.test.mjs -->
Знайти:
```js
  await page.click('#isl-tools [data-act="comments"]');
```
Замінити на:
```js
  await page.click('#hud [data-act="askagent"]');   // 0.42: режими коментатора з'являються, поки озброєно приціл (пігулка «Агент»), а не коли відкрита панель «Коментарі»
```

<!-- replace: tests/live/claude-status.test.mjs -->
Знайти:
```js
  /* «Огляд»: коментатор полотна в документі оболонки; режим один, тож кнопок режимів нема, а острівець — на місці. */
  await page.click('[data-act="mode"][data-val="overview"]');
  await page.waitForSelector("#canvas:not([hidden])");
```
Замінити на:
```js
  /* «Огляд»: коментатор полотна в документі оболонки; режим один, тож кнопок режимів нема, а острівець — на місці (приціл на «Огляді» озброюємо знову: на перемикання виду він не переходить). */
  await page.click('[data-act="mode"][data-val="overview"]');
  await page.waitForSelector("#canvas:not([hidden])");
  await page.waitForFunction(() => document.querySelector("#canvas [data-comment-layer]")?.shadowRoot?.querySelector(".handle"), null, { timeout: 15000 });
  await page.click('#hud [data-act="askagent"]');
  await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
```

<!-- replace: tests/live/commenter-shot-local.test.mjs -->
Знайти:
```js
  await page.click('#hud [data-act="comments"]');
```
Замінити на:
```js
  // 0.42: кнопка «Коментарі» лише відкриває панель; приціл на один коментар дає G (як C, пігулка «Агент»)
  await page.keyboard.press("g");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
 * `commenter-host.test.mjs`. Тут те, чого вони не бачать: що оболонка додає `host=1` до адреси рамки, що відкрита
 * панель вмикає режим коментування, що картки ведуть живий коментатор (створити, закрити, повернути, редагувати,
 * перенести), що C/H ловляться і з фокусом в оболонці, і з фокусом у макеті, що інспектор і коментарі взаємно
 * виключні, що чужа посилка панелі не вірить, і що рамка, яка перейшла на адресу без `host=1`, повертається в режим хоста.
```
Замінити на:
```js
 * `commenter-host.test.mjs`. Тут те, чого вони не бачать: що оболонка додає `host=1` до адреси рамки, що картки ведуть живий коментатор (створити, закрити, повернути, редагувати,
 * перенести), що C/H ловляться і з фокусом в оболонці, і з фокусом у макеті, що інспектор і коментарі взаємно
 * виключні (0.42: C — одноразовий приціл без панелі, кнопка «Коментарі» — панель без прицілу), що чужа посилка панелі не вірить, і що рамка, яка перейшла на адресу без `host=1`, повертається в режим хоста.
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
/* «Коментування ввімкнено» — через `tool().armed`: з host смужка `.modes` коментатора схована навмисно (режими — в острівці,
   0.27.0), тож `.modes.show` більше не ознака режиму. Імʼя лишене: його вживають 8 сценаріїв. */
const modesShown = (frame) => frame.evaluate(() => !!window.CommentLayer?.tool?.()?.armed);
```
Замінити на:
```js
/* «Приціл озброєно» (0.42: C/G — одноразовий приціл, а не режим панелі) — через `tool().armed`: з host смужка `.modes` коментатора
   схована навмисно (режими — в острівці, 0.27.0), тож `.modes.show` більше не ознака. Імʼя лишене: його вживають кілька сценаріїв. */
const modesShown = (frame) => frame.evaluate(() => !!window.CommentLayer?.tool?.()?.armed);
const aimOn = (page) => page.evaluate(() => window.__dcCmtAim());
/** C з фокусом в оболонці (клік по смузі знімає фокус із кнопок острівця) — приціл вмикається/знімається; панелей C не чіпає. */
const pressC = async (page) => { await page.click("#bar", { position: { x: 3, y: 3 } }); await page.keyboard.press("c"); };
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
async function addComment(frame, text) {
  await frame.click("#p");
```
Замінити на:
```js
async function addComment(frame, text) {
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл одноразовий — озброюємо перед кожним коментарем; адресат у формі типово «Агент»
  await frame.click("#p");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("2: клік по кнопці — панель видима, aria-pressed=true, body.with-cmt, у рамці режим коментування", async () => {
```
Замінити на:
```js
test("2: клік по кнопці — панель видима, aria-pressed=true, body.with-cmt; приціл НЕ озброєно (0.42: кнопка лише відкриває панель)", async () => {
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await until(() => modesShown(frame));
});

test("2б: режими коментування — в острівці (4 кнопки + заморозка), смужки коментатора нема, острівець не піднімається", async () => {
  const { page, frame } = A;
  const isl = () => page.evaluate(() => document.querySelector("#hud .island").getBoundingClientRect().bottom);
  const modes = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.map((e) => [e.dataset.val, e.getAttribute("aria-pressed")]));
```
Замінити на:
```js
  await pause(300);
  assert.equal(await modesShown(frame), false, "кнопка «Коментарі» озброїла приціл у рамці");
  assert.equal(await aimOn(page), false);
});

test("2б: режими коментування — в острівці, поки приціл озброєно (4 кнопки + заморозка), смужки коментатора нема, острівець не піднімається", async () => {
  const { page, frame } = A;
  const isl = () => page.evaluate(() => document.querySelector("#hud .island").getBoundingClientRect().bottom);
  const modes = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.map((e) => [e.dataset.val, e.getAttribute("aria-pressed")]));
  assert.deepEqual(await modes(), [], "режими в острівці при відкритій панелі без прицілу");
  await pressC(page);
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C закрило панель «Коментарі»");
  await until(async () => (await modes()).length === 4);
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  /* Острівець той самий, що при закритій панелі: підйому (колишній claude-lift) нема. */
  await page.click('#hud [data-act="comments"]');
  await until(async () => (await modes()).length === 0);
  assert.equal(await isl(), bottomOpen, "острівець зсунувся між відкритою й закритою панеллю");
  await page.click('#hud [data-act="comments"]');
  await until(() => modesShown(frame));
```
Замінити на:
```js
  /* Острівець той самий з прицілом і без нього: підйому (колишній claude-lift) нема. Esc знімає приціл — панель лишається. */
  await pressC(page);                                    // C знімає приціл (перемикач)
  await until(async () => (await modes()).length === 0);
  assert.equal(await modesShown(frame), false);
  assert.equal(await panelOpen(page), true, "зняття прицілу закрило панель");
  assert.equal(await isl(), bottomOpen, "острівець зсунувся між озброєним і знятим прицілом");
  await pressC(page);
  await until(async () => (await modes()).length === 4);
  await page.keyboard.press("Escape");
  await until(async () => (await modes()).length === 0);
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі закрив панель (0.42: спершу знімає приціл)");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await waitSnap(page);
  await until(() => modesShown(frame));
});
```
Замінити на:
```js
  await waitSnap(page);
});
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("8: C з фокусом в оболонці закриває панель й режим; C з фокусом у макеті відкриває (обробник на вікні рамки)", async () => {
  const { page, frame } = A;
  await page.click("#bar", { position: { x: 3, y: 3 } });
  await page.keyboard.press("c");
  await until(async () => !(await panelOpen(page)));
  await until(async () => !(await modesShown(frame)));
  // Режим вимкнено: клік по макету не створює форми, а лише ставить у нього фокус.
  await frame.click("#t");
  await page.keyboard.press("c");
  await until(() => panelOpen(page));
  await until(() => modesShown(frame));
});

test("9: кнопка інспектора закриває панель; C знову — вимикає інспектор і відкриває панель", async () => {
  const { page } = A;
```
Замінити на:
```js
test("8: C з фокусом в оболонці вмикає приціл і знімає його (панель не чіпає); C з фокусом у макеті — те саме (обробник на вікні рамки)", async () => {
  const { page, frame } = A;
  await pressC(page);
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C з оболонки закрило панель");
  await pressC(page);
  await until(async () => !(await modesShown(frame)));
  assert.equal(await panelOpen(page), true, "C з оболонки (зняття) закрило панель");
  // Приціл знято: клік по макету не створює форми, а лише ставить у нього фокус (клік іде в прототип).
  await frame.click("#t");
  assert.equal(await frame.evaluate(() => !!document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose textarea")), false, "клік без прицілу відкрив форму");
  await page.keyboard.press("c");
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C з макета закрило панель");
  await page.keyboard.press("c");
  await until(async () => !(await modesShown(frame)));
});

test("9: кнопка інспектора закриває панель; C знову — вимикає інспектор й озброює приціл (панель не відкриває)", async () => {
  const { page, frame } = A;
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await until(() => panelOpen(page));
  assert.equal(await inspectorOn(page), false, "інспектор лишився ввімкненим поруч із режимом коментування");
```
Замінити на:
```js
  await until(() => modesShown(frame));
  assert.equal(await inspectorOn(page), false, "інспектор лишився ввімкненим поруч із прицілом коментування");
  assert.equal(await panelOpen(page), false, "C відкрило панель «Коментарі» (0.42: панель — окрема кнопка)");
  await page.keyboard.press("c");                                      // знімаємо приціл
  await until(async () => !(await modesShown(frame)));
  await page.click('#hud [data-act="comments"]');                      // далі сценарії ідуть із відкритою панеллю
  await until(() => panelOpen(page));
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await panelOpen(page), true);
  await frame.click("#p");
```
Замінити на:
```js
  assert.equal(await panelOpen(page), true);
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл на один коментар
  await frame.click("#p");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await modesShown(frame), true, "набір у формі вимкнув режим коментування");
```
Замінити на:
```js
  assert.equal(await modesShown(frame), false, "набір «c» у формі знову озброїв приціл (C-літера мусить набиратись, а не діяти)");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("23: M-4 — у чистому вигляді C не вмикає коментування ні з оболонки, ні з макета", async () => {
  const { page, frame } = A;
  await backToLayer();
  await page.click("#bar", { position: { x: 3, y: 3 } });
  await page.keyboard.press("c");
  await until(async () => !(await panelOpen(page)));
  await page.keyboard.press("ControlOrMeta+Shift+Backslash");
  await until(() => page.evaluate(() => document.documentElement.classList.contains("cv-clean")));
```
Замінити на:
```js
test("23: M-4 — у чистому вигляді C не озброює приціл ні з оболонки, ні з макета", async () => {
  const { page, frame } = A;
  await backToLayer();
  assert.equal(await panelOpen(page), true);
  await pressC(page);                                       // контроль до чистого вигляду: C озброює приціл і не чіпає панель
  await until(() => modesShown(frame));
  assert.equal(await panelOpen(page), true, "C закрило панель");
  await page.keyboard.press("ControlOrMeta+Shift+Backslash");
  await until(() => page.evaluate(() => document.documentElement.classList.contains("cv-clean")));
  await until(async () => !(await panelOpen(page)));       // чистий вигляд ховає панель і знімає приціл
  await until(async () => !(await modesShown(frame)));
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await until(() => panelOpen(page)); // контроль: поза чистим виглядом та сама клавіша працює
});

test("24: M-5 — під відкритим діалогом оболонки (відгук) C не перемикає панель: ні з фокусом на кнопці діалогу, ні з макета", async () => {
```
Замінити на:
```js
  await until(() => modesShown(frame)); // контроль: поза чистим виглядом та сама клавіша працює
  await page.keyboard.press("c");
  await until(async () => !(await modesShown(frame)));
  await page.click('#hud [data-act="comments"]');         // далі сценарії ідуть із відкритою панеллю
  await until(() => panelOpen(page));
});

test("24: M-5 — під відкритим діалогом оболонки (відгук) C не перемикає приціл і не чіпає панель: ні з фокусом на кнопці діалогу, ні з макета", async () => {
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await panelOpen(page), true, "C під діалогом закрила панель");
  await page.keyboard.press("Escape");
```
Замінити на:
```js
  assert.equal(await panelOpen(page), true, "C під діалогом закрила панель");
  assert.equal(await modesShown(frame), false, "C під діалогом озброїла приціл");
  await page.keyboard.press("Escape");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("15: «Огляд» — з відкритою панеллю знімок полотна (піни агента — картки «Агента», рядків нема); ручка коментатора полотна схована", async () => {
```
Замінити на:
```js
test("15: «Огляд» — з відкритою панеллю (без прицілу) знімок полотна (піни агента — картки «Агента», рядків нема); ручка коментатора полотна схована", async () => {
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  // Режим коментування: у полотна ввімкнено, у рамки вимкнено; ручка й панель коментатора полотна схованi.
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true);
```
Замінити на:
```js
  // Приціл (0.42): панель його не озброює ні в полотна, ні в рамки; ручка й панель коментатора полотна схованi.
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "відкрита панель озброїла приціл полотна");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("16: «Огляд» — C закриває й знову відкриває панель (рух камери до командного піна — `overview-comments` X1)", async () => {
  const { page } = D;
  // C із фокусом в оболонці.
  await page.click("#bar", { position: { x: 3, y: 3 } });
  await page.keyboard.press("c");
  await until(async () => !(await panelOpen(page)));
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "C не вимкнув режим полотна");
  await page.keyboard.press("c");
  await until(() => panelOpen(page));
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true);
});

test("17: «Огляд» — клік по кадру в режимі коментування → форма; набір «с/р/cc hh» у формі не перемикає панель і не губить текст (shadow DOM документа оболонки)", async () => {
```
Замінити на:
```js
test("16: «Огляд» — C озброює приціл полотна й знімає його, панель не чіпає (рух камери до командного піна — `overview-comments` X1)", async () => {
  const { page } = D;
  const commenting = () => page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting"));
  // C із фокусом в оболонці.
  await pressC(page);
  await until(commenting);
  assert.equal(await panelOpen(page), true, "C закрило панель на «Огляді»");
  await pressC(page);
  await until(async () => !(await commenting()));
  assert.equal(await panelOpen(page), true);
  await pressC(page);                                   // лишаємо приціл озброєним для сценарію 17
  await until(commenting);
});

test("17: «Огляд» — клік по кадру при озброєному прицілі → форма (приціл гасне); набір «с/р/cc hh» у формі не перемикає панель і не губить текст (shadow DOM документа оболонки)", async () => {
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true, "режим вимкнено під час набору");
});

test("18: «Огляд» — Esc із формою закриває ЛИШЕ форму; наступний Esc виходить із режиму й закриває панель", async () => {
```
Замінити на:
```js
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "приціл полотна лишився (одноразовий), або набір «c» озброїв його знову");
});

test("18: «Огляд» — Esc із формою закриває ЛИШЕ форму; наступний Esc (прицілу нема) закриває панель", async () => {
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await panelOpen(page), true, "перший Esc закрив усю панель разом із формою");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true, "перший Esc вимкнув режим");
  await page.keyboard.press("Escape");
```
Замінити на:
```js
  assert.equal(await panelOpen(page), true, "перший Esc закрив усю панель разом із формою");
  await page.keyboard.press("Escape");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("18б: «Огляд» — Esc у полі пошуку закриває поле, а не виходить із режиму й не закриває панель", async () => {
  const { page } = D;
  await page.keyboard.press("c");
  await until(() => panelOpen(page));
```
Замінити на:
```js
test("18б: «Огляд» — Esc у полі пошуку закриває поле, а не знімає приціл і не закриває панель", async () => {
  const { page } = D;
  await page.click('#hud [data-act="comments"]');
  await until(() => panelOpen(page));
  await pressC(page);
  await until(() => page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")));
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true, "Esc у редагуванні вимкнув режим");
});

test("19: назад у «Макет» — панель лишається відкритою, режим рамки знову увімкнено, знімок — рамки; подія полотна в Макеті не діє", async () => {
```
Замінити на:
```js
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true, "Esc у редагуванні зняв приціл");
});

test("19: назад у «Макет» — панель лишається відкритою, приціл не переходить між видами (рамка не озброєна), знімок — рамки; подія полотна в Макеті не діє", async () => {
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  assert.equal(await panelOpen(page), true, "панель закрилась при поверненні в «Макет»");
  await until(() => modesShown(frame));
  const own = await frame.evaluate(() => window.CommentLayer.snapshot().comments.filter((c) => c.status === "open" && c.scope === "current").length);
```
Замінити на:
```js
  assert.equal(await panelOpen(page), true, "панель закрилась при поверненні в «Макет»");
  assert.equal(await modesShown(frame), false, "приціл полотна перейшов у рамку «Макета»");
  assert.equal(await aimOn(page), false);
  const own = await frame.evaluate(() => window.CommentLayer.snapshot().comments.filter((c) => c.status === "open" && c.scope === "current").length);
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
test("19б: «Огляд» — кнопок режимів нема (один режим), у «Макеті» вони повертаються, а з закритою панеллю зникають", async () => {
  const { page } = D;
  const n = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.length);
  assert.equal(await n(), 4, "у «Макеті» з відкритою панеллю мало б бути 4 режими");
```
Замінити на:
```js
test("19б: «Огляд» — кнопок режимів нема (один режим); у «Макеті» вони зʼявляються лише при озброєному прицілі й зникають зі зняттям", async () => {
  const { page, frame } = D;
  const n = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.length);
  assert.equal(await n(), 0, "у «Макеті» без прицілу (панель відкрита) режимів нема");
  await pressC(page);
  await until(async () => (await n()) === 4);
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await until(async () => (await n()) === 4);
  await page.click('#hud [data-act="comments"]');
  await until(async () => (await n()) === 0);
```
Замінити на:
```js
  await until(async () => (await n()) === 0);            // перемикання виду скинуло приціл
  await pressC(page);
  await until(async () => (await n()) === 4);
  await page.keyboard.press("Escape");
  await until(async () => (await n()) === 0);
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі закрив панель");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await page.click('#hud [data-act="comments"]');
  await until(() => modesShown(frame));
  await addComment(frame, "Для відповідей");
```
Замінити на:
```js
  await page.click('#hud [data-act="comments"]');
  await waitSnap(page);
  await addComment(frame, "Для відповідей");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await page.click('#hud [data-act="comments"]');
  await until(() => modesShown(frame));
  await addComment(frame, "Закриємо");
```
Замінити на:
```js
  await page.click('#hud [data-act="comments"]');
  await waitSnap(page);
  await addComment(frame, "Закриємо");
```

<!-- replace: tests/live/comments-panel.test.mjs -->
Знайти:
```js
  await page.click('#hud [data-act="comments"]');
  await until(() => modesShown(frame));
  await frame.click("#p");
```
Замінити на:
```js
  await page.click('#hud [data-act="comments"]');
  await waitSnap(page);
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл на один коментар
  await frame.click("#p");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
 *   1 адресат і памʼять вибору — чипи коментатора, `host.defaultAudience/onAudiencePick` (`serve.py`/`app.js`), `_aud` не на диску;
```
Замінити на:
```js
 *   1 адресат (0.42) — перемикач «Агент / Коментарі» у формі (типово агент, без памʼяті, Tab, Enter, чернетка піна), приціл C одноразовий, `_aud` не на диску;
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await until(() => page.evaluate(() => !!document.getElementById("frame").contentWindow.CommentLayer?.tool?.()?.armed), "коментування ввімкнено");
```
Замінити на:
```js
  /* 0.42: кнопка «Коментарі» лише відкриває панель — приціл (C) вона не вмикає; коментування озброює `aim`/`addPin`. */
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
/** Створити пін живою формою коментатора у рамці. Адресата дає озброєний інструмент (C — команда, G — агент; Т-В21: чипів у формі нема). */
async function addPin(frame, sel, text) {
  await frame.click(sel);
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
```
Замінити на:
```js
/** Адресата обирає перемикач у формі (`.caud-b`); без перемикача (єдина аудиторія) нічого не робить. */
const pickAud = (frame, aud) => frame.evaluate((a) => {
  const b = document.querySelector("[data-comment-layer]").shadowRoot.querySelector(`.compose .caud-b[data-pick="${a}"]`);
  if (b) b.click();
  return !!b;
}, aud);
/** Створити пін живою формою коментатора у рамці. 0.42: приціл озброюємо щоразу (він одноразовий), адресат у формі за замовчуванням «Агент» (`local`); `aud: "project"` — перемикач на «Коментарі». */
async function addPin(frame, sel, text, { aud = "local" } = {}) {
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));
  await frame.click(sel);
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  if (aud !== "local") assert.equal(await pickAud(frame, aud), true, `у формі нема перемикача на ${aud}`);
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
/* ── 1: адресат і памʼять вибору ──────────────────────────────────────────────────────────────────── */

test("1: інструмент C ставить адресата замість чипів: форма без чипів, пін «Команді» — у memo без _aud й не на диск; G — пін агента на диск, не в memo; вибір чипа не памʼятається", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const frame = await openShell(env);
  await openPanel(page);

  await frame.click("h1");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [], "Т-В21: під озброєним C чипів адресата нема");
  assert.equal(await frame.evaluate(`${SHADOW}.querySelector('.compose textarea').getAttribute('placeholder')`), "Напишіть коментар", "плейсхолдер команди");
  await frame.evaluate(() => {
    const r = document.querySelector("[data-comment-layer]").shadowRoot;
    const ta = r.querySelector(".compose textarea");
    ta.value = "Для команди"; ta.dispatchEvent(new Event("input", { bubbles: true }));
    r.querySelector(".compose .save").click();
  });

  const row = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Для команди") ?? null, "пін у memo");
  assert.equal("_aud" in row, false, "службове поле _aud потрапило в командне сховище");
  await sleep(600);
  assert.deepEqual(localList(env).map((c) => c.text), [], "командний пін потрапив у файл задачі");
  assert.equal(await lsGet(page, "dc-cmt-aud"), null, "інструмент вирішує адресата — вибір чипа не пишеться (`onAudiencePick` мовчить)");

  /* G: пін агента — на диск, не в memo. */
  await frame.waitForFunction(`!${SHADOW}.querySelector('.compose textarea')`);
  await page.click('#hud [data-act="askagent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  await until(() => page.evaluate(() => window.__dcPinAud() === "local"), "G озброєно");
  await frame.click(".card:nth-child(2) h2");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [], "форма G теж без чипів");
  assert.equal(await frame.evaluate(`${SHADOW}.querySelector('.compose textarea').getAttribute('placeholder')`), "Що агенту змінити тут?");
  await frame.evaluate(() => {
    const r = document.querySelector("[data-comment-layer]").shadowRoot;
    const ta = r.querySelector(".compose textarea");
    ta.value = "Для агента"; ta.dispatchEvent(new Event("input", { bubbles: true }));
    r.querySelector(".compose .save").click();
  });
```
Замінити на:
```js
/* ── 1: адресат у формі (0.42: перемикач «Агент / Коментарі», без памʼяті; приціл одноразовий) ──────────────────────── */

const SW = "[data-comment-layer] .compose textarea";   // Playwright пронизує відкритий shadow-root
test("1 (0.42): C — одноразовий приціл без панелі; форма типово «Агент», Tab/чип міняє адресата, чернетка піна стоїть, Enter шле; «Коментарі» → memo без _aud, «Агент» → файл задачі; вибір не памʼятається", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const frame = await openShell(env);
  const aim = () => page.evaluate(() => window.__dcCmtAim());
  const draft = () => frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin.draft").length);
  const ph = () => frame.evaluate(`${SHADOW}.querySelector('.compose textarea').getAttribute('placeholder')`);
  assert.equal(await aim(), false, "приціл озброєно до натискання C");

  /* C у оболонці: приціл озброєно, а жодна панель не відкрилась. */
  await page.keyboard.press("c");
  await until(aim, "C озброїло приціл");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "C відкрило «Коментарі» (0.42: панель — окрема кнопка)");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), true, "C відкрило «Агент»");

  await frame.click("h1");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.equal(await aim(), false, "приціл не знявся, коли відкрилась форма (одноразовий)");
  assert.deepEqual(await chips(frame), [["local", "true"], ["project", "false"]], "перемикач адресата: типово «Агент»");
  assert.deepEqual(await frame.evaluate(() => [...document.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".compose .caud-b")].map((b) => b.textContent.trim())), ["Агент", "Коментарі"]);
  assert.equal(await ph(), "Що змінити?", "плейсхолдер агента");
  assert.equal(await draft(), 1, "чернетки піна нема, поки форма відкрита");
  /* Tab у полі — наступний адресат; плейсхолдер і чернетка йдуть за ним. */
  await frame.locator(SW).focus();
  await frame.locator(SW).press("Tab");
  assert.deepEqual(await chips(frame), [["local", "false"], ["project", "true"]], "Tab не перемкнув на «Коментарі»");
  assert.equal(await ph(), "Коментар", "плейсхолдер команди");
  assert.equal(await draft(), 1);
  await frame.locator(SW).fill("Для команди");
  await frame.locator(SW).press("Enter");                                  // Enter шле (`host.enterSends`)

  const row = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Для команди") ?? null, "пін у memo");
  assert.equal("_aud" in row, false, "службове поле _aud потрапило в командне сховище");
  await frame.waitForFunction(`!${SHADOW}.querySelector('.compose textarea')`);
  assert.equal(await draft(), 0, "чернетка піна лишилась після надсилання");
  await sleep(600);
  assert.deepEqual(localList(env).map((c) => c.text), [], "командний пін потрапив у файл задачі");
  assert.equal(await lsGet(page, "dc-cmt-aud"), null, "памʼяті вибору адресата (dc-cmt-aud) більше нема");
  assert.equal(await aim(), false, "після надсилання приціл не повернувся сам");

  /* Пігулка «Агент» (G) — новий приціл; вибір «Коментарі» не памʼятається: форма знову «Агент». */
  await page.click('#hud [data-act="askagent"]');
  await until(aim, "пігулка озброїла приціл");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), true, "пігулка відкрила панель «Агент»");
  await frame.click(".card:nth-child(2) h2");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [["local", "true"], ["project", "false"]], "після «Коментарів» форма не памʼятає вибір");
  assert.equal(await ph(), "Що змінити?");
  await frame.locator(SW).fill("Для агента");
  await frame.locator(SW).press("Enter");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  assert.deepEqual(env.errors, [], env.errors.join("\n"));
});
```
Замінити на:
```js
  assert.deepEqual(env.errors, [], env.errors.join("\n"));
});

test("1б (0.42): коментар команді не в панелі «Агент», коментар агента не в «Коментарях»", async (t) => {
  const env = await boot(t);
  const { page, memo } = env;
  const frame = await openShell(env);
  await addPin(frame, "h1", "Для команди", { aud: "project" });
  await addPin(frame, ".card:nth-child(2) h2", "Для агента");
  const team = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Для команди") ?? null, "командний пін у memo");
  const mine = await until(() => localList(env).find((c) => c.text === "Для агента") ?? null, "пін агента у файлі");
  await openPanel(page);
  await until(async () => JSON.stringify(await rowIds(page)) === JSON.stringify([team.id]), "«Коментарі»: лише командний рядок");
  assert.equal(await page.locator(`#cmt-panel [data-cid="${mine.id}"]`).count(), 0, "пін агента в «Коментарях»");
  await until(async () => (await agentKeys(page)).includes(`pin:${mine.id}`), "пін агента в «Агенті»");
  assert.equal((await agentKeys(page)).some((k) => k.endsWith(`:${team.id}`)), false, "недоручений командний коментар потрапив в «Агент»");
});
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await addPin(frame, "h1", "Мій для команди");   // C озброєно (openPanel) → пін командний
```
Замінити на:
```js
  await addPin(frame, "h1", "Мій для команди", { aud: "project" });   // 0.42: приціл + перемикач «Коментарі» → пін командний
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
test("8: адаптер модуля не вантажиться → у рамці нема банера, у панелі смуга, чипів нема, локальний пін пишеться у файл", async (t) => {
```
Замінити на:
```js
test("8: адаптер модуля не вантажиться → у рамці нема банера, у панелі смуга, перемикача адресата нема, локальний пін пишеться у файл", async (t) => {
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await frame.click(".card:nth-child(5) p");                            // під заголовком «Матеріал 5»: є що писати в «де: розділ»
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [], "у формі лишились чипи адресата при падінні командного");
```
Замінити на:
```js
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));   // 0.42: приціл одноразовий — озброюємо перед кліком
  await frame.click(".card:nth-child(5) p");                            // під заголовком «Матеріал 5»: є що писати в «де: розділ»
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [], "у формі лишився перемикач адресата при падінні командного (єдина аудиторія)");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
test("30 (І-1): команда впала в мить C — намір C живий (pinAud 'project', шар без адресата, пін локальний); команда повернулась — C озброєно знову, пін іде в memo", async (t) => {
```
Замінити на:
```js
test("30 (І-1, 0.42): команда впала — форма без перемикача, пін локальний; команда повернулась — перемикач «Агент / Коментарі» є, «Коментарі» → memo", async (t) => {
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  assert.equal(await page.evaluate(() => window.__dcPinAud()), "project", "команда впала при озброєнні C — намір стертий (pinAud став null)");
  assert.equal(await frame.evaluate(() => window.CommentLayer._pinAudNow()), null, "шар без командного каналу не може мати адресата project");
  /* Т-В21-fix2: поки команда лежить, форма піна не обіцяє «команді» — підпис загальний (`__dcCmtLabels` без `&& pinAudOk`). */
  const labelsNow = () => frame.evaluate(() => { const l = window.CommentLayer._hostOpts.labels(); return { placeholder: l.placeholder, project: l.placeholderProject, local: l.placeholderLocal }; });
  const down = await labelsNow();
  assert.ok(down.project && down.placeholder, "підписи форми є");
  assert.notEqual(down.placeholder, down.project, "команда лежить — плейсхолдер НЕ командний");
  assert.notEqual(down.placeholder, down.local, "команда лежить — і не агентський: це загальний підпис");
```
Замінити на:
```js
  assert.equal(await frame.evaluate(() => window.CommentLayer._formAuds().length), 0, "шар без командного каналу має перемикач адресата");
```

<!-- replace: tests/live/comments-team.test.mjs -->
Знайти:
```js
  await until(async () => (await frame.evaluate(() => window.CommentLayer?._inited && window.CommentLayer._pinAudNow?.() === "project").catch(() => false)), "C озброєно як project після повернення команди", 20000);
  assert.equal(await page.evaluate(() => window.__dcPinAud()), "project");
  const back = await labelsNow();
  assert.equal(back.placeholder, back.project, "команда повернулась — плейсхолдер командний");
  assert.notEqual(back.placeholder, down.placeholder, "підпис змінився з загального на командний");
  assert.deepEqual(await chips(frame), [], "після повернення команди чипи адресата зʼявились");
  await addPin(frame, "h1", "Команді після повернення");
  const row = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Команді після повернення") ?? null, "пін після повернення командного — у memo");
  assert.equal("_aud" in row, false);
  assert.equal(localList(env).some((c) => c.text === "Команді після повернення"), false, "пін C потрапив у файл задачі");
```
Замінити на:
```js
  await until(async () => (await frame.evaluate(() => window.CommentLayer?._inited && window.CommentLayer._formAuds().length === 2).catch(() => false)), "перемикач адресата після повернення команди", 20000);
  await frame.evaluate(() => window.CommentLayer.setCommentMode(true));
  await frame.click("h1");
  await frame.waitForFunction(`!!${SHADOW}.querySelector('.compose textarea')`);
  assert.deepEqual(await chips(frame), [["local", "true"], ["project", "false"]], "після повернення команди перемикача нема, або не «Агент» типово");
  await frame.evaluate(() => document.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose .cancel").click());   // «Скасувати» — форма й чернетка зникають
  await frame.waitForFunction(`!${SHADOW}.querySelector('.compose textarea')`);
  await addPin(frame, "h1", "Команді після повернення", { aud: "project" });
  const row = await until(() => (memo.store.get(channelOf("fixture")) ?? []).find((c) => c.text === "Команді після повернення") ?? null, "пін після повернення командного — у memo");
  assert.equal("_aud" in row, false);
  assert.equal(localList(env).some((c) => c.text === "Команді після повернення"), false, "коментар «Коментарям» потрапив у файл задачі");
```

<!-- replace: tests/live/comments.test.mjs -->
Знайти:
```js
  assert.equal(await page.evaluate(() => window.__dcPinAud()), "project", "C озброєно як «Коментар» (команда є)");
```
Замінити на:
```js
  /* 0.42: кнопка «Коментарі» лише відкриває панель — приціл не озброєно; адресата піна обирає перемикач у формі (команда є → дві аудиторії). */
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false, "кнопка «Коментарі» озброїла приціл");
  assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer._formAuds().length), 2, "команда є — у формі піна мають бути «Агент» і «Коментарі»");
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
 *   1 виключність режимів: C ⇄ «Пройти» ⇄ «Агент» ⇄ «Коментарі» ⇄ ⇧⌘E/Esc (острівець, проходи, експорт).
```
Замінити на:
```js
 *   1 виключність: приціл (C) ⇄ «Пройти»; панелі «Агент» ⇄ «Коментарі» (приціл від них не залежить, 0.42) ⇄ ⇧⌘E/Esc (острівець, проходи, експорт).
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
const PILL = '#hud [data-act="agent"]';
```
Замінити на:
```js
/* 0.42: `BTN_ASK` — пігулка «Агент» (приціл на один коментар, aria-pressed = приціл); `PILL` — окрема кнопка-лічильник поруч (панель «Агент», aria-pressed = панель). */
const PILL = '#hud [data-island="count"][data-act="agent"]';
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
const aud = (page) => page.evaluate(() => window.__dcPinAud());
```
Замінити на:
```js
const aim = (page) => page.evaluate(() => window.__dcCmtAim());   // 0.42: приціл коментування (раніше `__dcPinAud` — адресат інструмента)
const openAgent = async (page) => { if (!(await panelOpen(page, "#agent-panel"))) await page.click(PILL); await agentUp(page); };   // 0.42: C/G панелей не відкривають — «Агент» відкриває лічильник
const openCmt = async (page) => { if (!(await panelOpen(page, "#cmt-panel"))) await page.click(BTN_COMMENTS); await cmtUp(page); };
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
test("1: виключність режимів: C → «Пройти» гасить коментування → «Агент» ⇄ «Коментарі» → ⇧⌘E; Esc закриває меню, а не прохід", async () => {
  await clean();
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await page.keyboard.press("c");                                          // C із командою — «Коментарі» + озброєний інструмент
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await cmtUp(page);
  assert.equal(await aud(page), "project");
  assert.equal(await pressed(page, BTN_COMMENTS), "true");
  await startWalk(page);                                                   // «Пройти» зупиняє коментування
  assert.equal(await aud(page), null, "інструмент знято");
  assert.equal(await panelOpen(page, "#cmt-panel"), false, "«Коментарі» закрито");
  assert.equal(await pressed(page, BTN_COMMENTS), "false");
```
Замінити на:
```js
test("1: виключність (0.42): C — приціл без панелі → «Пройти» знімає його → панелі «Агент» ⇄ «Коментарі» не чіпають приціл; Esc знімає приціл, потім панель; ⇧⌘E; Esc закриває меню, а не прохід", async () => {
  await clean();
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await page.waitForFunction(() => !!window.__dcFlcLayer?.(), null, { timeout: 15000 });   // C цілить у шар «Флоу»
  await page.keyboard.press("c");                                          // C — приціл на ОДИН коментар; панелей не відкриває
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await aim(page), true);
  assert.equal(await pressed(page, BTN_ASK), "true", "пігулка «Агент» натиснута, поки приціл");
  assert.equal(await panelOpen(page, "#cmt-panel"), false, "C «Коментарі» не відкриває");
  assert.equal(await pressed(page, BTN_COMMENTS), "false");
  await startWalk(page);                                                   // «Пройти» знімає приціл
  assert.equal(await aim(page), false, "приціл знято");
  assert.equal(await pressed(page, BTN_ASK), "false");
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await cmtUp(page);
  await page.click(PILL);                                                  // «Агент» закриває «Коментарі» і знімає інструмент
  await agentUp(page);
  assert.equal(await panelOpen(page, "#cmt-panel"), false);
  assert.equal(await aud(page), null);
  assert.equal(await pressed(page, BTN_COMMENTS), "false");
  await page.click(BTN_COMMENTS);                                          // «Коментарі» закриває «Агент»
  await cmtUp(page);
  assert.equal(await panelOpen(page, "#agent-panel"), false);
  assert.equal(await aud(page), "project");
  await page.keyboard.press("Escape");                                     // Esc знімає коментування (замок і панель)
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
```
Замінити на:
```js
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.click(PILL);                                                  // лічильник відкриває «Агент»; приціл лишається (панелі від нього не залежать)
  await agentUp(page);
  assert.equal(await panelOpen(page, "#cmt-panel"), false);
  assert.equal(await aim(page), true, "панель «Агент» приціл не знімає");
  assert.equal(await pressed(page, PILL), "true");
  await page.keyboard.press("Escape");                                     // Esc спершу знімає приціл, панель лишається
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await aim(page), false);
  assert.equal(await panelOpen(page, "#agent-panel"), true, "Esc із прицілом панель «Агент» не закрив");
  await page.click(BTN_COMMENTS);                                          // «Коментарі» закривають «Агент» (права панель одна), приціл не чіпають
  await cmtUp(page);
  assert.equal(await panelOpen(page, "#agent-panel"), false);
  assert.equal(await aim(page), false);
  assert.equal(await pressed(page, BTN_COMMENTS), "true");
  await page.keyboard.press("Escape");                                     // без прицілу Esc закриває панель
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await createPinInFlow(page, "a", SUBSCRIBE, "Кнопка а", { aud: "local" });
  await page.keyboard.press("Escape");                                     // знімаємо коментування: тягнути вузли можна лише без замка
```
Замінити на:
```js
  await createPinInFlow(page, "a", SUBSCRIBE, "Кнопка а", { aud: "local" });   // 0.42: приціл витрачено формою — замка нема, Esc не потрібен (тягнути вузли можна лише без замка)
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await page.keyboard.press("g");
  await agentUp(page);
```
Замінити на:
```js
  await page.keyboard.press("g");                                          // приціл у «Макеті» (панелей не відкриває)
  await page.waitForFunction(() => window.__dcCmtAim() === true);
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await settleFlow(page);
  await agentUp(page);
  await page.waitForFunction(() => window.__dcAgentItems().length === 1);
```
Замінити на:
```js
  await settleFlow(page);
  await openAgent(page);                                                   // 0.42: панель «Агент» — лічильником
  await page.waitForFunction(() => window.__dcAgentItems().length === 1);
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  assert.equal(await aud(page), "local", "G, озброєне в «Макеті», пережило перехід у «Флоу»: подія режиму рамки його не знімає");
  assert.equal(await lock(page), "comment", "і шар «Флоу» озброєно (замок полотна)");
  assert.deepEqual(await items(page), [`pin:${c.id}`], "знімок панелі — шару «Флоу»");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => window.__dcPinAud() === null);
  const id2 = await createPinInFlow(page, "b", (e) => e.tag === "input", "Пін на пошуку", { aud: "local" });
  await page.keyboard.press("Escape");
```
Замінити на:
```js
  assert.equal(await aim(page), false, "0.42: приціл «Макета» витрачено формою; запізніла подія режиму рамки «Флоу» не озброює");
  assert.notEqual(await lock(page), "comment", "шар «Флоу» не озброєно (замка полотна нема)");
  assert.deepEqual(await items(page), [`pin:${c.id}`], "знімок панелі — шару «Флоу»");
  const id2 = await createPinInFlow(page, "b", (e) => e.tag === "input", "Пін на пошуку", { aud: "local" });
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await createPinInFlow(page, "a", SUBSCRIBE, "Пін для друку", { aud: "local" });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
```
Замінити на:
```js
  await createPinInFlow(page, "a", SUBSCRIBE, "Пін для друку", { aud: "local" });
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
test("A: G → клік по кадру → пін `_aud:'local'` у локальному сховищі, картка в #agent-panel, «Коментарі» не відкрито", async () => {
```
Замінити на:
```js
test("A: G (приціл) → клік по кадру → адресат «Агент» (за замовчуванням) → пін `_aud:'local'` у локальному сховищі, картка в #agent-panel, «Коментарі» не відкрито", async () => {
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  assert.equal(readTeamComments(page).some((x) => x.id === id), false, "у командне сховище не потрапив");
  await agentUp(page);
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="pin:${id}"]`).count(), 1, "картка піна в «Агенті»");
```
Замінити на:
```js
  assert.equal(readTeamComments(page).some((x) => x.id === id), false, "у командне сховище не потрапив");
  assert.equal(await panelOpen(page, "#agent-panel"), false, "0.42: створення піна «Агент» не відкриває");
  await openAgent(page);
  assert.equal(await page.locator(`#agent-panel .ag-it[data-key="pin:${id}"]`).count(), 1, "картка піна в «Агенті»");
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
test("B+C: C із командою → пін `_aud:'project'`, картка в #cmt-panel; доручений агенту — картка в обох панелях; «Забрати» знімає з «Агента», лишає в «Коментарях»", async () => {
```
Замінити на:
```js
test("B+C: C (приціл) + чип «Коментарі» → пін `_aud:'project'`, картка в #cmt-panel; доручений агенту — картка в обох панелях; «Забрати» знімає з «Агента», лишає в «Коментарях»", async () => {
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  const card = `#cmt-panel [data-cid="${id}"]`;
  await cmtUp(page);
  await page.waitForSelector(card);
```
Замінити на:
```js
  const card = `#cmt-panel [data-cid="${id}"]`;
  await openCmt(page);                                                     // 0.42: створення піна панель не відкриває
  await page.waitForSelector(card);
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await waitSrcs(page, { tuner: 1, pin: 1 });
  await agentUp(page);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="tuner"]').count(), 1, "картка тюнера в «Агенті»");
```
Замінити на:
```js
  await waitSrcs(page, { tuner: 1, pin: 1 });
  await openAgent(page);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="tuner"]').count(), 1, "картка тюнера в «Агенті»");
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await armTool(page, "C");                                                // форма піна (командний інструмент)
```
Замінити на:
```js
  await armTool(page, "C");                                                // приціл → форма піна (адресат «Agent» за замовчуванням; чипи Agent / Comments)
```

<!-- replace: tests/live/flow-2c-e2e.test.mjs -->
Знайти:
```js
  await createPinInFlow(page, "a", SUBSCRIBE, "Без мережі", { aud: "local" });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
```
Замінити на:
```js
  await createPinInFlow(page, "a", SUBSCRIBE, "Без мережі", { aud: "local" });
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
```

<!-- replace: tests/live/flow-2g1-ui.test.mjs -->
Знайти:
```js
  const before = await off();
  await armTool(page, "C");
  await page.waitForSelector("#cmt-panel:not([hidden])");
```
Замінити на:
```js
  const before = await off();
  await page.locator(BTN_COMMENTS).click();                              // 0.42: панель відкриває лише кнопка «Коментарі» (C — приціл)
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

<!-- replace: tests/live/flow-2g1-ui.test.mjs -->
Знайти:
```js
  await armTool(page, "C");
  await page.waitForSelector("#cmt-panel:not([hidden])");
```
Замінити на:
```js
  await armTool(page, "C");                                              // 0.42: приціл без панелі
```

<!-- replace: tests/live/flow-2g1-ui.test.mjs -->
Знайти:
```js
test("12 (UI-07c): кнопка «Коментарі» острівця — aria-label із числом, aria-keyshortcuts=c, title «Коментар · C»", async () => {
```
Замінити на:
```js
test("12 (UI-07c, 0.42): кнопка «Коментарі» острівця — aria-label із числом, без aria-keyshortcuts (C — приціл, не панель), title «Коментарі»", async () => {
```

<!-- replace: tests/live/flow-2g1-ui.test.mjs -->
Знайти:
```js
  assert.equal(b.ks, "c");
  assert.equal(b.title, "Коментар · C");
```
Замінити на:
```js
  assert.equal(b.ks, null, "0.42: кнопка — лише панель, гарячої клавіші нема");
  assert.equal(b.title, "Коментарі");
```

<!-- replace: tests/live/flow-2g1-ui.test.mjs -->
Знайти:
```js
test("15 (UI-09/«+»/порт): острівець непрозорий, «+» 28×28 без рамки, обвідка порту 1,7 px", async () => {
```
Замінити на:
```js
test("15 (UI-09/лічильник/порт): острівець непрозорий, «+» нема (0.42), лічильник агента — кнопка без рамки, обвідка порту 1,7 px", async () => {
```

<!-- replace: tests/live/flow-2g1-ui.test.mjs -->
Знайти:
```js
  const add = await page.locator('#hud [data-island="add"]').evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, bt: getComputedStyle(e).borderTopWidth }; });
  assert.deepEqual([add.w, add.h, add.bt], [28, 28, "0px"], `«+»: ${JSON.stringify(add)}`);
```
Замінити на:
```js
  assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» прибрано з острівця (0.42)");
  const cnt = await page.locator('#hud [data-island="count"]').evaluate((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, bt: getComputedStyle(e).borderTopWidth }; });
  assert.equal(cnt.bt, "0px", `лічильник без рамки: ${JSON.stringify(cnt)}`);
  assert.ok(cnt.w >= 20 && cnt.h >= 20, `лічильник — кнопка не менше 20 px: ${JSON.stringify(cnt)}`);
```

<!-- replace: tests/live/flow-2g1.test.mjs -->
Знайти:
```js
const PILL = '#hud [data-act="agent"]';
```
Замінити на:
```js
/* 0.42: капсула агента — пігулка `AIM` (`askagent`: приціл на один коментар) і ПОРУЧ окрема кнопка-лічильник `PILL` (`agent`: панель «Агент»). Старі клики по `PILL` — відкриття/закриття панелі. */
const PILL = '#hud [data-island="count"][data-act="agent"]';
const AIM = '#hud [data-act="askagent"]';
```

<!-- replace: tests/live/flow-2g1.test.mjs -->
Знайти:
```js
test("4 (P4, поправка 2): «+» усередині пігулки «Агент» озброює G (aria-pressed, панель «Агент» відкрита); повторний клік і Esc знімають; окремого askagent і «+» у шапках нема; форма піна агента — з маркою й «Надіслати агенту», форма C — без них", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const PLUS = '#hud .ds-island__agent [data-act="askagent"]';
  assert.equal(await page.locator('#hud [data-act="askagent"]').count(), 1, "рівно один askagent");
  assert.equal(await page.locator(PLUS).count(), 1, "askagent — усередині групи пігулки «Агент»");
  assert.equal(await page.locator(`#hud [data-act="askagent"]:not(.ds-island__agent [data-act="askagent"])`).count(), 0, "окремої кнопки G поруч із C нема");
  assert.equal(await page.locator(`${PLUS} .ico use[href="#i-plus"]`).count(), 1, "«+» з іконкою plus");
  assert.equal(await page.locator("#isl-tools button button").count(), 0, "кнопка в кнопці не вкладена");
  assert.equal(await page.locator(PLUS).getAttribute("aria-pressed"), "false");
  // «+» → G озброєно, «Агент» відкрито
  await page.locator(PLUS).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await page.locator(PLUS).getAttribute("aria-pressed"), "true", "G озброєно");
  // у шапках панелей «+» нема
  assert.equal(await page.locator('#agent-panel [data-ag="add"]').count(), 0, "у шапці «Агента» «+» нема");
  // повторний клік знімає
  await page.locator(PLUS).click();
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-pressed") === "false", PLUS);
  // Esc знімає
  await page.locator(PLUS).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-pressed") === "false", PLUS);
  // пін із озброєним G: форма агента
  await page.locator(PLUS).click();
```
Замінити на:
```js
test("4 (P4, 0.42): пігулка «Агент» озброює одноразовий приціл (aria-pressed, жодної панелі); лічильник поруч — окрема кнопка панелі; «+» нема; повторний клік і Esc знімають; у формі піна адресат «Агент» за замовчуванням, Tab і чип міняють, кнопка «Надіслати»", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  assert.equal(await page.locator('#hud [data-act="askagent"]').count(), 1, "рівно один askagent — пігулка");
  assert.equal(await page.locator(`${AIM}.ds-island__pill`).count(), 1, "askagent — сама пігулка «Агент»");
  assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» нема (0.42)");
  assert.equal(await page.locator(`${AIM} [data-island="count"], ${AIM} .ds-island__count`).count(), 0, "лічильник — не всередині пігулки");
  assert.equal(await page.locator(PILL).count(), 1, "лічильник — окрема кнопка панелі «Агент»");
  assert.match((await page.locator(PILL).innerText()).trim(), /^\d+$/, "лічильник завжди показує число («0», коли нічого)");
  assert.equal(await page.locator("#isl-tools button button").count(), 0, "кнопка в кнопці не вкладена");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  const hidden = (sel) => page.locator(sel).evaluate((e) => e.hidden);
  // пігулка → приціл, жодної панелі
  await page.locator(AIM).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "true", "приціл озброєно");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false", "лічильник від прицілу не натискається");
  assert.equal(await hidden("#agent-panel"), true, "пігулка «Агент» панель не відкриває");
  assert.equal(await hidden("#cmt-panel"), true);
  assert.equal(await page.locator('#agent-panel [data-ag="add"]').count(), 0, "у шапці «Агента» «+» нема");
  // повторний клік знімає
  await page.locator(AIM).click();
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-pressed") === "false", AIM);
  // Esc знімає
  await page.locator(AIM).click();
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-pressed") === "false", AIM);
  // лічильник — панель «Агент» (aria-pressed = панель), приціл не чіпає
  await page.locator(PILL).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "true", "панель відкрита");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "лічильник приціл не вмикає");
  await page.locator(PILL).click();
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.hidden !== false);
  // пін: приціл → клік по кадру → форма; приціл витрачено
  await page.locator(AIM).click();
```

<!-- replace: tests/live/flow-2g1.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator("[data-comment-layer] .compose .cagent").count(), 1, "форма агента: марка агента в шапці");
  assert.equal((await page.locator("[data-comment-layer] .compose .save").innerText()).trim(), "Надіслати агенту");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-comment-layer] .compose"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  // C (команда): форма без марки й без «Надіслати агенту»
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await page.locator('#cmt-panel [data-act="cmtnew"]').count(), 0, "у шапці «Коментарів» «+» нема");
  await page.waitForTimeout(450);
  await page.locator('[data-layer-ref="a"]').first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, "a", SUB));
  await page.waitForSelector("[data-comment-layer] .compose textarea");
  assert.equal(await page.locator("[data-comment-layer] .compose .cagent").count(), 0, "форма C: марки нема");
  assert.notEqual((await page.locator("[data-comment-layer] .compose .save").innerText()).trim(), "Надіслати агенту");
  await page.keyboard.press("Escape");
```
Замінити на:
```js
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "форму відкрито — приціл витрачено (одноразовий)");
  assert.equal(await page.locator(AIM).getAttribute("aria-pressed"), "false");
  const chip = (aud) => page.locator(`[data-comment-layer] .compose .caud-b[data-pick="${aud}"]`);
  assert.equal(await chip("local").getAttribute("aria-pressed"), "true", "адресат за замовчуванням — «Агент»");
  assert.equal((await chip("local").innerText()).trim(), "Агент");
  assert.equal((await chip("project").innerText()).trim(), "Коментарі");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 1, "чернетка піна з маркою агента");
  assert.equal(await page.locator("[data-comment-layer] .compose textarea").getAttribute("placeholder"), "Що змінити?");
  assert.equal((await page.locator("[data-comment-layer] .compose .save").innerText()).trim(), "Надіслати");
  // Tab у полі — «Коментарі»: плейсхолдер і чернетка слідують; Shift+Tab — назад
  await page.locator("[data-comment-layer] .compose textarea").focus();
  await page.keyboard.press("Tab");
  assert.equal(await chip("project").getAttribute("aria-pressed"), "true", "Tab → «Коментарі»");
  assert.equal(await page.locator("[data-comment-layer] .compose textarea").getAttribute("placeholder"), "Коментар");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 1);
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 0, "чернетка команди — без марки агента");
  assert.equal((await page.locator("[data-comment-layer] .compose .save").innerText()).trim(), "Надіслати", "кнопка та сама для обох адресатів");
  await page.keyboard.press("Shift+Tab");
  assert.equal(await chip("local").getAttribute("aria-pressed"), "true", "Shift+Tab → «Агент»");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-comment-layer] .compose"));
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 0, "Esc: чернетка зникла разом із формою");
  assert.equal(await page.locator('#cmt-panel [data-act="cmtnew"]').count(), 0, "у шапці «Коментарів» «+» нема");
```

<!-- replace: tests/live/flow-2g1.test.mjs -->
Знайти:
```js
  assert.equal(await solo.locator(BTN_COMMENTS).count(), 0, "без команди нема й самих «Коментарів»");
  assert.deepEqual(solo.__errors, []);
```
Замінити на:
```js
  assert.equal(await solo.locator(BTN_COMMENTS).count(), 0, "без команди нема й самих «Коментарів»");
  assert.equal(await solo.locator(AIM).count(), 1, "пігулка «Агент» лишається");
  assert.deepEqual(solo.__errors, []);
```

<!-- replace: tests/live/flow-2g3.test.mjs -->
Знайти:
```js
test("7: H поступається «Коментарям»: з відкритою панеллю H забирає оболонка (піни), «Рука» не озброюється; закрили — H знову «Рука»", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await page.evaluate(() => { window.__hk = []; window.addEventListener("keydown", (e) => { if (e.code === "KeyH") window.__hk.push(e.defaultPrevented); }); });
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.keyboard.press("h");
  assert.deepEqual(await page.evaluate(() => window.__hk), [true], "H забрала оболонка");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-tool-hand").count(), 0);
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "false");
  await page.keyboard.press("h");                                   // піни назад
  await page.click(BTN_COMMENTS);
  await page.waitForFunction(() => !document.querySelector("#cmt-panel:not([hidden])"));
  await page.evaluate(() => document.activeElement?.blur?.());   // фокус на кнопці оболонки — клавіші полотна не її
```
Замінити на:
```js
test("7 (0.42): клавіші полотна діють і з відкритою панеллю «Коментарі» (H озброює «Руку», V — «Вибір»; оболонка водночас ховає піни), а під прицілом (C) мовчать", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.evaluate(() => document.activeElement?.blur?.());   // фокус на кнопці оболонки — клавіші полотна не її
  await page.keyboard.press("h");
  await page.waitForSelector("#flow-root .fv-stage.fv-tool-hand");
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "true", "0.42: з відкритою панеллю H озброює «Руку» (раніше її забирала оболонка)");
  await page.keyboard.press("v");
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="select"]')?.getAttribute("aria-pressed") === "true");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-tool-hand").count(), 0);
  await page.keyboard.press("h");                                   // піни назад (оболонка) — і «Рука» знову
  await page.waitForSelector("#flow-root .fv-stage.fv-tool-hand");
  await page.keyboard.press("v");
  // приціл (C) — клавіші полотна мовчать: ні «Рука», ні інший інструмент не озброюються
  await page.keyboard.press("c");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  await page.keyboard.press("h");
  assert.equal(await page.locator("#flow-root .fv-stage.fv-tool-hand").count(), 0, "під прицілом H не озброює «Руку»");
  assert.equal(await page.locator(TOOL("hand")).getAttribute("aria-pressed"), "false");
  await page.keyboard.press("Escape");                              // Esc спершу знімає приціл (панель лишається)
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await page.locator("#cmt-panel:not([hidden])").count(), 1, "Esc із прицілом панель не закрив");
  await page.click(BTN_COMMENTS);
  await page.waitForFunction(() => !document.querySelector("#cmt-panel:not([hidden])"));
  await page.evaluate(() => document.activeElement?.blur?.());
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
 * Коментатор у «Флоу» (flow-2c, Т-В10b): другий екземпляр comment-layer (`flc`) на полотні «Флоу» — життєвий цикл, клавіша C / кнопка острівця, замок полотна `comment`.
 * Справжній сервер, Chromium, знімки з геометрією (`_flow-fixture.mjs`). «Показати» між флоу, `composeAt` і дія вузла «Коментар» — Т-В10c; адресат за інструментом (C = G без
```
Замінити на:
```js
 * Коментатор у «Флоу» (flow-2c, Т-В10b): другий екземпляр comment-layer (`flc`) на полотні «Флоу» — життєвий цикл, клавіша C / кнопка острівця, замок полотна `comment`.
 * 0.42 (коментар без режиму): C/G/пігулка «Агент» — приціл на ОДИН коментар (панелей не відкривають), «Коментарі» відкриває лише кнопка острівця, адресата обирають у полі форми.
 * Справжній сервер, Chromium, знімки з геометрією (`_flow-fixture.mjs`). «Показати» між флоу, `composeAt` і дія вузла «Коментар» — Т-В10c; адресат за інструментом (C = G без
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
 *   2 замок = режим — `onArmed` → `setLock('comment')`; `cmtLayer()` для `flow` → `flc.layer` (інакше C озброює шар «Огляду»).
```
Замінити на:
```js
 *   2 замок = приціл (0.42: одноразовий, без панелі) — `onArmed` → `setLock('comment')`; `cmtLayer()` для `flow` → `flc.layer` (інакше C озброює шар «Огляду»).
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
 *   7 командний канал — пін «Команді» лягає в `memo`, не на диск; `data-aud=project`.
```
Замінити на:
```js
 *   7 командний канал — пін «Коментарі» лягає в `memo`, не на диск; `data-aud=project`.
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  armTool, clickAt, createPinInFlow, elementPoint, openFlow, openFlowSolo, openFlowTwoTasks, openFlowTwoTasksTeam, openFlowWithTeam, pinPoint, readComments, readLocalComments, readTeamComments, resetComments, resetTeamComments,
```
Замінити на:
```js
  armTool, clickAt, closeCommentsPanel, createPinInFlow, flowLayerReady, openCommentsPanel, elementPoint, openFlow, openFlowSolo, openFlowTwoTasks, openFlowTwoTasksTeam, openFlowWithTeam, pinPoint, readComments, readLocalComments, readTeamComments, resetComments, resetTeamComments,
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
test("1: C у «Флоу» → клік по кнопці на кадрі → Enter: звичайний коментар з via:flow, пін стоїть на елементі", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  await armTool(page, "C");
  await panelOpen(page);
```
Замінити на:
```js
test("1: C у «Флоу» (приціл) → клік по кнопці на кадрі → Enter: звичайний коментар з via:flow, пін стоїть на елементі; приціл знято, панель не відкривалась", async () => {
  resetComments();   // тести ділять сервер: пін з попереднього перехопив би клік по тій самій кнопці
  const page = await openFlow(FLOW);
  await armTool(page, "C");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "0.42: C панель «Коментарі» не відкриває");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await page.locator("[data-comment-layer] .compose textarea").fill("Кнопка надто маленька");
  await page.keyboard.press("Enter");
```
Замінити на:
```js
  await page.locator("[data-comment-layer] .compose textarea").fill("Кнопка надто маленька");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "0.42: форму відкрито — приціл витрачено, замка полотна нема");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  await page.keyboard.press("Enter");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
test("2: замок полотна = режим коментування: C/кнопка острівця озброюють і знімають, Esc знімає й закриває панель", async () => {
  const page = await openFlow(FLOW);
  const btn = page.locator('#isl-tools [data-act="comments"]');
```
Замінити на:
```js
test("2: замок полотна = приціл (0.42): C і пігулка «Агент» озброюють/знімають без панелі, Esc знімає; кнопка «Коментарі» відкриває лише панель", async () => {
  const page = await openFlow(FLOW);
  const btn = page.locator('#isl-tools [data-act="comments"]');
  const pill = page.locator('#hud [data-act="askagent"]');
  await flowLayerReady(page);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await panelOpen(page);
  assert.equal(await btn.getAttribute("aria-pressed"), "true");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "озброєно шар «Флоу», а не «Огляду»");
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await panelShut(page);
  await btn.click();                                                  // кнопка діє так само, як клавіша
  await page.waitForSelector(LOCK);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
```
Замінити на:
```js
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), true);
  assert.equal(await pill.getAttribute("aria-pressed"), "true", "пігулка «Агент» натиснута, поки приціл");
  assert.equal(await btn.getAttribute("aria-pressed"), "false", "кнопка «Коментарі» від прицілу не натискається");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "C панелі не відкриває");
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false, "озброєно шар «Флоу», а не «Огляду»");
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await pill.getAttribute("aria-pressed"), "false");
  await pill.click();                                                 // пігулка діє так само, як клавіша
  await page.waitForSelector(LOCK);
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "пігулка панелі не відкриває");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  await btn.click();                                                  // «Коментарі» — лише панель: замка нема
  await panelOpen(page);
  assert.equal(await page.locator(LOCK).count(), 0, "кнопка «Коментарі» приціл не вмикає");
  await btn.click();
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
test("3: «Макет» → «Флоу» → «Огляд» → «Флоу» → «Макет» при відкритій панелі: озброєний лише шар поточної поверхні; панель не закривається", async () => {
```
Замінити на:
```js
test("3: «Макет» → «Флоу» → «Огляд» → «Флоу» → «Макет» при відкритій панелі: приціл не переходить між видами (озброєний лише шар, де його ввімкнули); панель не закривається", async () => {
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");
  await panelOpen(page);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: true, panel: true }, "«Макет»");
  await page.click(MODE("flow"));
  await page.waitForSelector(LOCK);
  assert.deepEqual(await armed(), { flow: true, overview: false, frame: false, panel: true }, "«Флоу»: панель лишилась, озброєно flc");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
  assert.deepEqual(await armed(), { flow: false, overview: true, frame: false, panel: true }, "«Огляд»: flc вимкнено");
  await page.click(MODE("flow"));
  await page.waitForSelector(LOCK);
  assert.deepEqual(await armed(), { flow: true, overview: false, frame: false, panel: true }, "повернення у «Флоу» (I3): режим знову озброєно");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: true, panel: true }, "«Макет»: flc вимкнено, рамка озброєна");
```
Замінити на:
```js
  await openCommentsPanel(page);                                        // 0.42: панель — кнопкою, C — приціл
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Макет»: панель відкрита, приціл не озброєно");
  await page.keyboard.press("c");
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: true, panel: true }, "«Макет»: C озброїв рамку");
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Флоу»: приціл Макета знято, нового нема; панель лишилась");
  await flowLayerReady(page);
  await page.keyboard.press("c");
  await page.waitForSelector(LOCK);
  assert.deepEqual(await armed(), { flow: true, overview: false, frame: false, panel: true }, "«Флоу»: C озброїв flc");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Огляд»: приціл flc не перейшов");
  await page.waitForSelector("#canvas [data-comment-layer]", { state: "attached", timeout: 15000 });
  await page.keyboard.press("c");
  await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
  assert.deepEqual(await armed(), { flow: false, overview: true, frame: false, panel: true }, "«Огляд»: C озброїв шар «Огляду»");
  await page.click(MODE("flow"));
  await page.waitForSelector("#flow-root .fv-node");
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "повернення у «Флоу»: приціл «Огляду» знято, нового нема (0.42, раніше I3 озброював знову)");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited);
  assert.deepEqual(await armed(), { flow: false, overview: false, frame: false, panel: true }, "«Макет»: нічого не озброєно, панель лишилась");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Закрити з панелі", { aud: "project" });
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
```
Замінити на:
```js
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Закрити з панелі", { aud: "project" });
  await openCommentsPanel(page);                                        // 0.42: створення піна панель не відкриває
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");                                       // панель виїжджає: полотно стискається БЕЗ resize вікна
  await panelOpen(page);
```
Замінити на:
```js
  await openCommentsPanel(page);                                        // панель виїжджає (кнопка острівця; C — лише приціл): полотно стискається БЕЗ resize вікна
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");                                       // панель закрито (знімає озброєння)
  await page.locator(MODE("layout")).click();
```
Замінити на:
```js
  await page.locator(MODE("layout")).click();                           // 0.42: приціл уже витрачено, панель не відкривалась
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
test("8: командний канал: C відкриває #cmt-panel, пін «Команді» лягає в memo без запису на диск, на полотні — data-aud=project", async () => {
  const page = await openFlowWithTeam(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Для команди", { aud: "project" });
  await panelOpen(page);
  assert.equal(await page.locator("#agent-panel:not([hidden])").count(), 0, "до Т-В21 C = панель «Коментарі», не «Агент»");
```
Замінити на:
```js
test("8: командний канал: адресат «Коментарі» у формі → пін лягає в memo без запису на диск, на полотні — data-aud=project", async () => {
  const page = await openFlowWithTeam(FLOW);
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Для команди", { aud: "project" });   // 0.42: адресат «Коментарі» — чипом у формі
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "0.42: створення піна панель не відкриває");
  await openCommentsPanel(page);
  assert.equal(await page.locator("#agent-panel:not([hidden])").count(), 0, "командний пін — «Коментарі», не «Агент»");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
const shut = async (page) => { await page.keyboard.press("c"); await panelShut(page); };   // знімає озброєння й закриває «Коментарі»
```
Замінити на:
```js
const shut = (page) => closeCommentsPanel(page);   // 0.42: закриває панель «Коментарі» кнопкою острівця (закрита — нічого не робить); приціл від панелі не залежить
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const id = readTeamComments(page)[0].id;
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
```
Замінити на:
```js
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${id}"]`);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await draft.keyboard.press("c");
  await panelOpen(draft);
```
Замінити на:
```js
  await openCommentsPanel(draft);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await loose.keyboard.press("c");
  await panelOpen(loose);
```
Замінити на:
```js
  await openCommentsPanel(loose);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const id = readTeamComments(page)[0].id;
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.locator(showBtn(id)).click();
```
Замінити на:
```js
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.locator(showBtn(id)).click();
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await panelOpen(page);
  await page.waitForSelector("[data-comment-layer] .compose textarea", { timeout: 8000 });
```
Замінити на:
```js
  await page.waitForSelector("[data-comment-layer] .compose textarea", { timeout: 8000 });
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "0.42: дія вузла «Коментар» панель не відкриває — лише форму на кадрі");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(showBtn(id2));
  await page.evaluate(([a, b]) => { document.querySelector(`#cmt-panel .cmt-row[data-cid="${a}"]`).click(); document.querySelector(`#cmt-panel .cmt-row[data-cid="${b}"]`).click(); }, [id1, id2]);
```
Замінити на:
```js
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id2));
  await page.evaluate(([a, b]) => { document.querySelector(`#cmt-panel .cmt-row[data-cid="${a}"]`).click(); document.querySelector(`#cmt-panel .cmt-row[data-cid="${b}"]`).click(); }, [id1, id2]);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(showBtn(id2));
  const gate = await gateTask(page);
```
Замінити на:
```js
  const page = await openFlowWithTeam(FLOW_TWO, { seed: [{ page: "poshuk", target: "#q", text: "Поле пошуку", aud: "project" }, { page: "poshuk", target: "ol li:nth-child(2)", text: "Другий результат", aud: "project" }] });
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id2));
  const gate = await gateTask(page);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(showBtn(id2));
```
Замінити на:
```js
  const [id1, id2] = readTeamComments(page).map((c) => c.id);
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id2));
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  assert.equal(await page.locator('.fv-node[data-node="a"].full').count(), 0, "до «Показати» вузол згорнутий");
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(showBtn(id));
```
Замінити на:
```js
  assert.equal(await page.locator('.fv-node[data-node="a"].full').count(), 0, "до «Показати» вузол згорнутий");
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id));
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const page = await openFlowTwoTasksTeam(FLOW_TWO, FLOW_B, { seedA: seedTeam, seedB: seed });
  const id = readTeamComments(page)[0].id;
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(showBtn(id));
  const gate = await gateTask(page);
```
Замінити на:
```js
  const page = await openFlowTwoTasksTeam(FLOW_TWO, FLOW_B, { seedA: seedTeam, seedB: seed });
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id));
  const gate = await gateTask(page);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  assert.doesNotMatch(await nowHash(page), /p=poshuk/, "«Макет» не відкривався");
  if (await page.locator("#cmt-panel").evaluate((e) => e.hidden)) { await page.keyboard.press("c"); await panelOpen(page); }
  await page.waitForSelector("#cmt-panel .ag-top");
```
Замінити на:
```js
  assert.doesNotMatch(await nowHash(page), /p=poshuk/, "«Макет» не відкривався");
  await openCommentsPanel(page);
  await page.waitForSelector("#cmt-panel .ag-top");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  const id = readTeamComments(page)[0].id;
  await page.keyboard.press("c");
  await panelOpen(page);
  await page.waitForSelector(showBtn(id));
```
Замінити на:
```js
  const id = readTeamComments(page)[0].id;
  await openCommentsPanel(page);
  await page.waitForSelector(showBtn(id));
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  if (await page.locator("#cmt-panel").evaluate((e) => e.hidden)) { await page.keyboard.press("c"); await panelOpen(page); }
```
Замінити на:
```js
  await openCommentsPanel(page);
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");
  await panelOpen(page);
```
Замінити на:
```js
  await openCommentsPanel(page);
  await flowLayerReady(page);
  await page.keyboard.press("c");                                       // 0.42: панель — кнопкою, приціл — C; екран «Задачі» знімає обоє
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
test("без командного каналу клавіша C у «Флоу» діє як G: відкриває #agent-panel, «Коментарі» недосяжні, пін — агентський (DВ4, Т-В21)", async () => {
  resetComments();
  const page = await openFlowSolo(FLOW);
  await page.keyboard.press("c");
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.waitForSelector(LOCK);
  assert.equal(await page.evaluate(() => window.__dcPinAud()), "local");
  assert.equal(await page.locator("#cmt-panel").isVisible(), false);
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').count(), 0, "кнопки C без команди нема");
```
Замінити на:
```js
test("без командного каналу клавіша C у «Флоу» — той самий приціл, що G: жодної панелі, «Коментарі» недосяжні, у формі нема перемикача, пін — агентський (DВ4, 0.42)", async () => {
  resetComments();
  const page = await openFlowSolo(FLOW);
  await flowLayerReady(page);
  await page.keyboard.press("c");
  await page.waitForSelector(LOCK);
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), true);
  assert.equal(await page.locator("#agent-panel").isVisible(), false, "0.42: приціл «Агент» не відкриває");
  assert.equal(await page.locator("#cmt-panel").isVisible(), false);
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').count(), 0, "кнопки «Коментарі» без команди нема");
```

<!-- replace: tests/live/flow-comments.test.mjs -->
Знайти:
```js
  await page.locator("[data-comment-layer] .compose textarea").fill("C як G");
  await page.keyboard.press("Enter");
```
Замінити на:
```js
  await page.locator("[data-comment-layer] .compose textarea").fill("C як G");
  assert.equal(await page.locator("[data-comment-layer] .compose .caud .caud-b").count(), 0, "одна аудиторія — перемикача адресата нема");
  await page.keyboard.press("Enter");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
const pill = '#hud [data-act="agent"]';
const panelOpen = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden && document.body.classList.contains("with-agent"));
const openPanel = async (page) => { await page.click(pill); await page.waitForSelector("#agent-panel:not([hidden])"); };
```
Замінити на:
```js
/* 0.42: капсула агента — два окремі контроли. Пігулка (марка, слово, крапка; `data-act="askagent"`) — приціл на один коментар (`aria-pressed` = приціл);
   лічильник поруч (`data-act="agent"`, `data-island="count"`) — панель «Агент» (`aria-pressed` = панель відкрита), число завжди (без правок «0»). */
const pill = '#hud [data-act="askagent"]';
const counter = '#hud [data-island="count"][data-act="agent"]';
const panelOpen = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden && document.body.classList.contains("with-agent"));
const openPanel = async (page) => { await page.click(counter); await page.waitForSelector("#agent-panel:not([hidden])"); };
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
test("пігулка «Агент» — перша в острівці у «Макеті», «Огляді» й «Флоу»; aria-label = назва панелі; марка-слот 22", async () => {
```
Замінити на:
```js
test("пігулка «Агент» — перша в острівці у «Макеті», «Огляді» й «Флоу»; aria-label = назва агента; марка-слот 22; лічильник поруч — «Панель агента» (0.42)", async () => {
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      assert.equal(first, "agent", `${view}: пігулка першою`);
      assert.equal(await page.locator(pill).getAttribute("aria-label"), await page.evaluate(() => window.__dcT("agTitle")));
```
Замінити на:
```js
      assert.equal(first, "askagent", `${view}: пігулка першою`);
      assert.equal(await page.locator(pill).getAttribute("aria-label"), await page.evaluate(() => window.__dcT("agTitle")));
      assert.equal(await page.locator(counter).getAttribute("aria-label"), await page.evaluate(() => window.__dcT("agPanel")), `${view}: лічильник — «Панель агента» (0.42)`);
      assert.equal(await page.evaluate(() => document.querySelectorAll("#hud button[data-act]")[1]?.dataset.act), "agent", `${view}: лічильник одразу за пігулкою`);
      assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, `${view}: «+» нема (0.42)`);
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
test("пігулка: бурштиновий бейдж = очікують відповіді; нейтральний = відкриті; без правок бейджа нема", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2, { status: "working", replies: [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }] })] }));
  try {
    await page.waitForSelector(`${pill} .ds-island__count .ds-badge--warn`);
    assert.equal(await page.locator(`${pill} .ds-island__count .ds-badge--warn`).textContent(), "1", "очікує відповіді лише друга");
    assert.equal(await page.locator(`${pill} .ds-island__count .ds-badge:not(.ds-badge--warn)`).count(), 0, "число одне");
```
Замінити на:
```js
test("лічильник агента: бурштиновий бейдж = очікують відповіді; нейтральний = відкриті; без правок «0» (0.42)", async () => {
  const page = await openFlowMode(page0({ edits: [edit("fe_aaaaaa", 1), edit("fe_bbbbbb", 2, { status: "working", replies: [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }] })] }));
  try {
    await page.waitForSelector(`${counter} .ds-badge--warn`);
    assert.equal(await page.locator(`${counter} .ds-badge--warn`).textContent(), "1", "очікує відповіді лише друга");
    assert.equal(await page.locator(`${counter} .ds-badge:not(.ds-badge--warn)`).count(), 0, "число одне");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await p2.waitForSelector(`${pill} .ds-island__count .ds-badge:not(.ds-badge--warn)`);
    assert.equal(await p2.locator(`${pill} .ds-island__count .ds-badge:not(.ds-badge--warn)`).textContent(), "2");
    assert.equal(await p2.locator(`${pill} .ds-island__count .ds-badge--warn`).count(), 0);
  } finally { await p2.close(); }
  const p3 = await openFlowMode(page0());
  try {
    assert.equal(await p3.locator(`${pill} .ds-island__count .ds-badge:not(.ds-badge--warn), ${pill} .ds-island__count .ds-badge--warn`).count(), 0);
```
Замінити на:
```js
    await p2.waitForSelector(`${counter} .ds-badge:not(.ds-badge--warn)`);
    assert.equal(await p2.locator(`${counter} .ds-badge:not(.ds-badge--warn)`).textContent(), "2");
    assert.equal(await p2.locator(`${counter} .ds-badge--warn`).count(), 0);
  } finally { await p2.close(); }
  const p3 = await openFlowMode(page0());
  try {
    assert.equal(await p3.locator(`${counter} .ds-badge--warn`).count(), 0);
    assert.equal(await p3.locator(`${counter} .ds-badge`).textContent(), "0", "0.42: без правок лічильник показує «0» (кнопка панелі лишається)");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await page.click(pill);                                                                  // агент закриває коментарі
```
Замінити на:
```js
    await page.click(counter);                                                               // агент закриває коментарі
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await page.click(pill);                                                                  // агент вимикає інспектор
```
Замінити на:
```js
    await page.click(counter);                                                               // агент вимикає інспектор
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await page.click(pill);                                                                  // агент закриває історію
```
Замінити на:
```js
    await page.click(counter);                                                               // агент закриває історію
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    assert.equal(await panelOpen(page), false, "історія закрила агента");
    await page.click(pill);
    await page.waitForFunction(() => document.getElementById("hist-panel").hidden);
```
Замінити на:
```js
    assert.equal(await panelOpen(page), false, "історія закрила агента");
    await page.click(counter);
    await page.waitForFunction(() => document.getElementById("hist-panel").hidden);
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    assert.equal(await page.locator(`${pill} .ds-island__count .ds-badge--warn`).count(), 0);
    const r = await post("/api/flow-edit-reply", { it: "it1", id: "fe_aaaaaa", status: "working", text: "Це про заголовок?" });
    assert.equal(r.ok, true, JSON.stringify(r));
    await page.evaluate(() => window.__dcPollNow());
    await page.waitForSelector(`${pill} .ds-island__count .ds-badge--warn`);
```
Замінити на:
```js
    assert.equal(await page.locator(`${counter} .ds-badge--warn`).count(), 0);
    const r = await post("/api/flow-edit-reply", { it: "it1", id: "fe_aaaaaa", status: "working", text: "Це про заголовок?" });
    assert.equal(r.ok, true, JSON.stringify(r));
    await page.evaluate(() => window.__dcPollNow());
    await page.waitForSelector(`${counter} .ds-badge--warn`);
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    await page.waitForSelector(`${pill} .ds-island__count .ds-badge--warn`);
```
Замінити на:
```js
    await page.waitForSelector(`${counter} .ds-badge--warn`);
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    assert.equal(await page.locator(`${pill} .ds-island__count .ds-badge--warn`).count(), 0, "картка вже не чекає відповіді: запізніле читання не повернуло стару картину");
```
Замінити на:
```js
    assert.equal(await page.locator(`${counter} .ds-badge--warn`).count(), 0, "картка вже не чекає відповіді: запізніле читання не повернуло стару картину");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      assert.equal(await p2.locator(pill).count(), 1, `${view}: вхід у панель є`);
```
Замінити на:
```js
      assert.equal(await p2.locator(counter).count(), 1, `${view}: вхід у панель є (лічильник)`);
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
test("Б17a-11. острівець «Флоу»: порядок [агент] | V S D A | … | C G | баг; назви й підказки з i18n", async () => {
```
Замінити на:
```js
test("Б17a-11. острівець «Флоу»: порядок [пігулка лічильник] | V S D A | … | C | баг; назви й підказки з i18n", async () => {
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
    assert.ok(order.indexOf("comments") > order.indexOf("fxtool:transition") && order.indexOf("askagent") === order.indexOf("agent") + 1 && order.indexOf("askagent") < order.indexOf("fxtool:select"), `порядок: [Агент +] | V H S D A | C | баг: ${order}`);
```
Замінити на:
```js
    assert.ok(order.indexOf("comments") > order.indexOf("fxtool:transition") && order.indexOf("agent") === order.indexOf("askagent") + 1 && order.indexOf("agent") < order.indexOf("fxtool:select"), `порядок: [пігулка лічильник] | V H S D A | C | баг: ${order}`);
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      assert.equal(await page.locator(`${pill} .ds-island__count .ds-badge--warn`).textContent(), "1", "пігулка: очікує відповіді");
```
Замінити на:
```js
      assert.equal(await page.locator(`${counter} .ds-badge--warn`).textContent(), "1", "пігулка: очікує відповіді");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      assert.equal(await page.locator(`${pill} .ds-island__count .ds-badge--warn`).count(), 0, "питання знято");
```
Замінити на:
```js
      assert.equal(await page.locator(`${counter} .ds-badge--warn`).count(), 0, "питання знято");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      assert.equal(order[0], "agent", "пігулка першою");
      assert.equal(order[1], "askagent", "«+» (G) — усередині групи пігулки, одразу за нею (поправка 2)");
```
Замінити на:
```js
      assert.equal(order[0], "askagent", "пігулка першою");
      assert.equal(order[1], "agent", "лічильник (панель «Агент») — окрема кнопка одразу за пігулкою, «+» нема (0.42)");
```

<!-- replace: tests/live/flow-edits.test.mjs -->
Знайти:
```js
      await page.click(pill);
```
Замінити на:
```js
      await page.click(counter);
```

<!-- replace: tests/live/flow-export.test.mjs -->
Знайти:
```js
test("під час проходу й коментування експорт дозволено", async () => {
```
Замінити на:
```js
test("під час проходу й прицілу коментування (0.42) експорт дозволено", async () => {
```

<!-- replace: tests/live/flow-export.test.mjs -->
Знайти:
```js
  await page.waitForFunction(() => !document.querySelector(".fv-walk"));
  await page.keyboard.press("c");
```
Замінити на:
```js
  await page.waitForFunction(() => !document.querySelector(".fv-walk"));
  await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 15000 });   // 0.42: C — приціл шару «Флоу»; без шару цілитись нікуди
  await page.keyboard.press("c");
```

<!-- replace: tests/live/flow-mode.test.mjs -->
Знайти:
```js
  await t.test("у «Флоу» C і кнопка «Коментарі» відкривають/закривають панель, як в інших режимах; кнопка острівця жива (flow-2c Т-В10b)", async () => {
```
Замінити на:
```js
  await t.test("у «Флоу» кнопка «Коментарі» відкриває/закриває лише панель, а C — одноразовий приціл без панелі (0.42); кнопка острівця жива (flow-2c Т-В10b)", async () => {
```

<!-- replace: tests/live/flow-mode.test.mjs -->
Знайти:
```js
    await page.keyboard.press("c");
    await page.waitForSelector("#cmt-panel:not([hidden])");
    assert.equal(await btn.getAttribute("aria-pressed"), "true");
    await page.keyboard.press("c");
    await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
    await btn.click();
    await page.waitForSelector("#cmt-panel:not([hidden])");
    await page.close();
  });
  /* DВ4: без командного каналу (`noTeamComments()`, як у цій фікстурі) C діятиме як G і відкриватиме `#agent-panel`; до Т-В21 C — як на «Огляді». */
  t.todo("без командного каналу клавіша C у «Флоу» = G: відкриває #agent-panel, пін _aud: 'local' — Т-В21 (DВ4)");
```
Замінити на:
```js
    await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 10000 });   // C без шару — нікуди цілитись
    await page.keyboard.press("c");
    await page.waitForSelector("#flow-root .fv-lock-comment");
    assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "C панелі не відкриває");
    assert.equal(await btn.getAttribute("aria-pressed"), "false", "приціл кнопку «Коментарі» не натискає");
    await page.keyboard.press("c");
    await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
    await btn.click();
    await page.waitForSelector("#cmt-panel:not([hidden])");
    assert.equal(await btn.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "кнопка «Коментарі» приціл не вмикає");
    await btn.click();
    await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
    await page.close();
  });
  /* DВ4 (0.42): без командного каналу C — той самий приціл, що й з каналом (адресата в полі нема, пін агентський): `flow-comments.test.mjs` — «без командного каналу клавіша C у «Флоу»…». */
```

<!-- replace: tests/live/flow-mode.test.mjs -->
Знайти:
```js
  await t.test("панель коментарів, відкрита в «Макеті», лишається відкритою при вході у «Флоу» (там свій коментатор) і при поверненні", async () => {
```
Замінити на:
```js
  await t.test("панель коментарів, відкрита в «Макеті», лишається відкритою при вході у «Флоу» (там свій коментатор) і при поверненні; приціл на вхід не озброюється (0.42)", async () => {
```

<!-- replace: tests/live/flow-mode.test.mjs -->
Знайти:
```js
    await page.waitForSelector("#flow-root .fv-lock-comment", { timeout: 10000 });   // замок полотна `comment`: режим коментування озброєно при вході
```
Замінити на:
```js
    assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "замка полотна `comment` нема: відкрита панель приціл не озброює (0.42, раніше озброювала при вході)");
```

<!-- replace: tests/live/flow-mode.test.mjs -->
Знайти:
```js
  /* п. 13: ⌘F не перехоплюється; C відкриває й закриває коментарі (flow-2c Т-В10b); чистий перегляд ховає #flow-head */
```
Замінити на:
```js
  /* п. 13: ⌘F не перехоплюється; кнопка «Коментарі» відкриває й закриває панель, C — приціл (flow-2c Т-В10b, 0.42); чистий перегляд ховає #flow-head */
```

<!-- replace: tests/live/flow-mode.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.keyboard.press("c");
```
Замінити на:
```js
  await page.waitForSelector("#flow-root [data-comment-layer]", { state: "attached", timeout: 10000 });
  await page.keyboard.press("c");
  await page.waitForSelector("#flow-root .fv-lock-comment");
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "C панелі не відкриває");
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await page.locator('#isl-tools [data-act="comments"]').click();
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.locator('#isl-tools [data-act="comments"]').click();
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
 *   4 шлях < 3 — кнопки нема; C і G під час проходу його зупиняють; старт вимикає C і G — `setCommentsOpen`/`armAsk` → `walkStop`, `walkStart` → `disarmG`.
```
Замінити на:
```js
 *   4 шлях < 3 — кнопки нема; C і G під час проходу його зупиняють; старт вимикає C і G — `setCommentsOpen`/`toggleAim` → `walkStop`, `walkStart` → `aimOff` (0.42: C/G — одноразовий приціл, не панелі).
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
  openFlow, openFlowSolo, openFlowTwoTasks, putFlow, readJson, settleFlow, setupFlowFixture, teardownFlowFixture, withTitle, withoutNode,
```
Замінити на:
```js
  flowLayerReady, openFlow, openFlowSolo, openFlowTwoTasks, putFlow, readJson, settleFlow, setupFlowFixture, teardownFlowFixture, withTitle, withoutNode,
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
const aud = (page) => page.evaluate(() => window.__dcPinAud());
```
Замінити на:
```js
const aim = (page) => page.evaluate(() => window.__dcCmtAim());   // 0.42: приціл коментування (раніше `__dcPinAud`)
const COUNTER = '#hud [data-island="count"][data-act="agent"]';   // 0.42: панель «Агент» — окрема кнопка-лічильник поруч із пігулкою
const CMT_BTN = '#isl-tools [data-act="comments"]';
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
test("шлях менше 3 вузлів — кнопки нема; C під час проходу зупиняє його; «Пройти» під час коментування вимикає коментування (панель «Коментарі» закрито)", async () => {
```
Замінити на:
```js
test("шлях менше 3 вузлів — кнопки нема; C під час проходу зупиняє його й озброює приціл; «Пройти» під прицілом і відкритими «Коментарями» знімає приціл і закриває панель", async () => {
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
  await start(page);
  await page.keyboard.press("c");
  await walkGone(page);
  assert.equal(await aud(page), "project", "C озброєно після зупинки проходу");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "замок `comment`, не `walk`");
  await page.locator(BTN).click();                                                                  // старт під C
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.equal(await aud(page), null, "прохід вимкнув коментування");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "панель «Коментарі» закрито разом із C (DВ5)");
```
Замінити на:
```js
  await flowLayerReady(page);                                                                       // 0.42: C/G цілять у шар «Флоу»
  await start(page);
  await page.keyboard.press("c");
  await walkGone(page);
  assert.equal(await aim(page), true, "C озброєно приціл після зупинки проходу");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "замок `comment`, не `walk`");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "C панелі не відкриває");
  await page.locator(CMT_BTN).click();                                                              // 0.42: панель — кнопкою; приціл вона не знімає
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await aim(page), true, "панель «Коментарі» приціл не знімає");
  await page.locator(BTN).click();                                                                  // старт під прицілом і з відкритою панеллю
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.equal(await aim(page), false, "прохід зняв приціл");
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), true, "панель «Коментарі» закрито стартом проходу (DВ5)");
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
test("G: під час проходу G зупиняє його; старт під озброєним G знімає G, а панель «Агент» лишається", async () => {
  const page = await openFlow(FLOW_DECISION);
  await start(page);
  await page.keyboard.press("g");
  await walkGone(page);
  assert.equal(await aud(page), "local", "G озброєно після зупинки проходу");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "замок `comment`, не `walk`");
  await page.locator(BTN).click();                                                                  // старт під G
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.equal(await aud(page), null, "прохід зняв G");
```
Замінити на:
```js
test("G: під час проходу G зупиняє його й озброює приціл; старт під прицілом знімає приціл, а панель «Агент» лишається", async () => {
  const page = await openFlow(FLOW_DECISION);
  await flowLayerReady(page);                                                                       // 0.42: C/G цілять у шар «Флоу»
  await start(page);
  await page.keyboard.press("g");
  await walkGone(page);
  assert.equal(await aim(page), true, "G озброєно приціл після зупинки проходу");
  assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 1, "замок `comment`, не `walk`");
  assert.equal(await page.evaluate(() => document.getElementById("agent-panel").hidden), true, "G панелі «Агент» не відкриває (0.42)");
  await page.locator(COUNTER).click();                                                              // «Агент» — лічильником; приціл не чіпає
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await aim(page), true);
  await page.locator(BTN).click();                                                                  // старт під прицілом
  await page.waitForSelector(`${WALK}:not([hidden])`);
  assert.equal(await aim(page), false, "прохід зняв приціл");
```

<!-- replace: tests/live/flow-walk.test.mjs -->
Знайти:
```js
test("простір без команди: C діє як G — і зупиняє прохід так само", async () => {
  const page = await openFlowSolo(FLOW_DECISION);
  await start(page);
  await page.keyboard.press("c");
  await walkGone(page);
  assert.equal(await aud(page), "local");
```
Замінити на:
```js
test("простір без команди: C — той самий приціл, що G, — і зупиняє прохід так само", async () => {
  const page = await openFlowSolo(FLOW_DECISION);
  await flowLayerReady(page);                                                                       // 0.42: C/G цілять у шар «Флоу»
  await start(page);
  await page.keyboard.press("c");
  await walkGone(page);
  assert.equal(await aim(page), true);
```

<!-- replace: tests/live/frame-nav-commenter.test.mjs -->
Знайти:
```js
 * коментування, режим «Запитати агента» (G) і підсвітка під курсором мовчали.
```
Замінити на:
```js
 * коментування, приціл (C, G) і підсвітка під курсором мовчали.
```

<!-- replace: tests/live/frame-nav-commenter.test.mjs -->
Знайти:
```js
/** Режим коментатора справді ПРАЦЮЄ: вмикається, обвідка під курсором, клік відкриває форму. `kind`: C (панель «Коментарі») чи G. */
async function works(env, kind, why) {
  const { page } = env;
  const btn = kind === "C" ? '#hud [data-act="comments"]' : '#hud [data-act="askagent"]';
  await page.click(btn);
```
Замінити на:
```js
/** Режим коментатора справді ПРАЦЮЄ: вмикається, обвідка під курсором, клік відкриває форму. `kind`: C (клавіша) чи G (пігулка «Агент» острівця) — 0.42: обидва вмикають той самий приціл на один коментар. */
async function works(env, kind, why) {
  const { page } = env;
  if (kind === "C") await page.keyboard.press("c"); else await page.click('#hud [data-act="askagent"]');
```

<!-- replace: tests/live/frame-nav-commenter.test.mjs -->
Знайти:
```js
    true, `${why}: клік відкриває форму (${kind})`);
  /* Закриваємо форму (Escape у ній) і вимикаємо режим: наступна перевірка стартує з нуля. Форма лишається в DOM, але схована, —
```
Замінити на:
```js
    true, `${why}: клік відкриває форму (${kind})`);
  assert.equal(await f.evaluate(() => window.CommentLayer.commentMode), false, `${why}: приціл витрачено на цей коментар (${kind}, 0.42)`);
  /* Закриваємо форму (Escape у ній) і вимикаємо режим: наступна перевірка стартує з нуля. Форма лишається в DOM, але схована, —
```

<!-- replace: tests/live/frame-nav-commenter.test.mjs -->
Знайти:
```js
  await page.click('#hud [data-act="comments"]');
  /* Командний канал фікстури (`supabase: true`): коментар, залишений у рамці, лягає карткою в панель «Коментарі». */
```
Замінити на:
```js
  await page.click('#hud [data-act="comments"]');   // 0.42: кнопка лише відкриває панель «Коментарі»; приціл — пігулка «Агент»
  await page.click('#hud [data-act="askagent"]');
  /* Командний канал фікстури (`supabase: true`): коментар, залишений у рамці з адресатом «Коментарі», лягає карткою в панель «Коментарі». */
```

<!-- replace: tests/live/frame-nav-commenter.test.mjs -->
Знайти:
```js
    const sh = document.querySelector("[data-comment-layer]").shadowRoot, ta = sh.querySelector(".compose textarea");
    ta.value = "Пін для перевірки"; ta.dispatchEvent(new Event("input", { bubbles: true }));
```
Замінити на:
```js
    const sh = document.querySelector("[data-comment-layer]").shadowRoot, ta = sh.querySelector(".compose textarea");
    sh.querySelector(".compose .caud-b[data-pick=\"project\"]").click();   // типово — «Агент» (його піни в панелі «Агент»), тут потрібен командний
    ta.value = "Пін для перевірки"; ta.dispatchEvent(new Event("input", { bubbles: true }));
```

<!-- replace: tests/live/frame-nav-commenter.test.mjs -->
Знайти:
```js
  /* Режим коментування перехоплює клік по посиланню, а його вимкнення закрило б панель, — переходимо як скрипт прототипу. */
```
Замінити на:
```js
  /* Переходимо як скрипт прототипу (клік по посиланню без прицілу й так іде в прототип, але так однаково з іншими перевірками). */
```

<!-- replace: tests/live/frame-scale.test.mjs -->
Знайти:
```js
    await page.mouse.down(); await page.mouse.up();
    await page.frameLocator("#frame").locator(".compose").waitFor();
    const m = await page.evaluate(() => {
      const d = document.getElementById("frame").contentDocument;
```
Замінити на:
```js
    await page.mouse.down(); await page.mouse.up();
    await page.frameLocator("#frame").locator(".compose").waitFor();
    // 0.42: приціл одноразовий — форма відкрилась, режиму нема; чернетка піна стоїть у точці кліку (центр #target) крізь масштаб
    assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.commentMode), false, "приціл знято після відкриття форми");
    await page.frameLocator("#frame").locator(".pin.draft").waitFor({ state: "attached" });
    const m = await page.evaluate(() => {
      const d = document.getElementById("frame").contentDocument;
```

<!-- replace: tests/live/island-wave4.test.mjs -->
Знайти:
```js
import { SPEC_POSE, SPEC_WORDS, SPEC_NAME, SPEC_CHANGED, SPEC_ASK } from "../_island-words.mjs";
```
Замінити на:
```js
import { SPEC_POSE, SPEC_WORDS, SPEC_NAME, SPEC_CHANGED } from "../_island-words.mjs";
/** 0.42: лічильник агента — окрема кнопка панелі, її назва — `agPanel` (раніше поруч стояв «+» зі `SPEC_ASK`, його прибрано). Літерал, як і таблиця спеки. */
const SPEC_PANEL = { en: "Agent panel", uk: "Панель агента" };
```

<!-- replace: tests/live/island-wave4.test.mjs -->
Знайти:
```js
test("G: інструменти поруч із капсулою на місці й клікабельні; пігулка відкриває панель агента; «+» озброює G", async () => {
```
Замінити на:
```js
test("G: інструменти поруч із капсулою на місці й клікабельні; пігулка озброює приціл (без панелі); лічильник поруч відкриває панель агента; «+» нема (0.42)", async () => {
```

<!-- replace: tests/live/island-wave4.test.mjs -->
Знайти:
```js
    assert.deepEqual(await acts(page), ["agent", "askagent", "comments", "inspector", "feedback"]);
    const small = await page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.act, Math.min(r.width, r.height)]; }).filter(([, m]) => m < 28));
    assert.deepEqual(small, [], "ціль кліку менша за 28");
    const pill = page.locator('#hud [data-act="agent"]');
    await pill.click(); await page.waitForSelector("#agent-panel:not([hidden])");
    assert.equal(await pill.getAttribute("aria-pressed"), "true");
    await pill.click(); await page.waitForSelector("#agent-panel", { state: "hidden" });
    assert.equal(await pill.getAttribute("aria-pressed"), "false");
    const add = page.locator('#hud [data-act="askagent"]');
    await add.click(); await page.waitForFunction(() => document.querySelector('#hud [data-act="askagent"]').getAttribute("aria-pressed") === "true");
    await add.click(); await page.waitForFunction(() => document.querySelector('#hud [data-act="askagent"]').getAttribute("aria-pressed") === "false");
```
Замінити на:
```js
    await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CommentLayer?._inited, null, { timeout: 15000 });   // приціл цілить у шар рамки
    assert.deepEqual(await acts(page), ["askagent", "agent", "comments", "inspector", "feedback"]);
    assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» нема");
    const small = await page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.act, Math.min(r.width, r.height)]; }).filter(([, m]) => m < 28));
    assert.deepEqual(small, [], "ціль кліку менша за 28");
    const counter = page.locator('#hud [data-island="count"][data-act="agent"]');
    assert.equal((await counter.innerText()).trim(), "0", "лічильник завжди з числом («0», коли нічого)");
    await counter.click(); await page.waitForSelector("#agent-panel:not([hidden])");
    assert.equal(await counter.getAttribute("aria-pressed"), "true");
    await counter.click(); await page.waitForSelector("#agent-panel", { state: "hidden" });
    assert.equal(await counter.getAttribute("aria-pressed"), "false");
    const pill = page.locator('#hud [data-act="askagent"]');
    await pill.click(); await page.waitForFunction(() => document.querySelector('#hud [data-act="askagent"]').getAttribute("aria-pressed") === "true");
    assert.equal(await page.locator("#agent-panel").evaluate((e) => e.hidden), true, "приціл панель агента не відкриває");
    assert.equal(await counter.getAttribute("aria-pressed"), "false", "приціл лічильник не натискає");
    await pill.click(); await page.waitForFunction(() => document.querySelector('#hud [data-act="askagent"]').getAttribute("aria-pressed") === "false");
```

<!-- replace: tests/live/island-wave4.test.mjs -->
Знайти:
```js
      assert.equal((await page.locator("#hud .ds-island__count .ds-badge--warn").textContent()).trim(), "1");
```
Замінити на:
```js
      assert.equal((await page.locator('#hud [data-island="count"] .ds-badge--warn').textContent()).trim(), "1");
```

<!-- replace: tests/live/island-wave4.test.mjs -->
Знайти:
```js
test("Мова: перемикання UK→EN через ⌘K перебудовує статичні частини капсули (резерв ширини, «+», підказки); ширина стала в станах EN", async () => {
```
Замінити на:
```js
test("Мова: перемикання UK→EN через ⌘K перебудовує статичні частини капсули (резерв ширини, лічильник «Панель агента», підказки); ширина стала в станах EN", async () => {
```

<!-- replace: tests/live/island-wave4.test.mjs -->
Знайти:
```js
      const isl = document.querySelector("#hud .ds-island"), add = isl.querySelector('[data-island="add"]'), pill = isl.querySelector(".ds-island__pill");
      return { addLabel: add.getAttribute("aria-label"), addTip: add.getAttribute("data-tip"), group: isl.querySelector(".ds-island__agent").getAttribute("aria-label"),
        tip: pill.getAttribute("data-tip"), reserve: [...isl.querySelectorAll("[data-reserve]")].map((e) => e.textContent).sort(),
        tools: document.getElementById("isl-tools") === isl.querySelector(".ds-island__tools #isl-tools"), act: [add.dataset.act, pill.dataset.act] };
    });
    assert.equal((await stat()).addLabel, SPEC_ASK.uk);
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("English");
    await page.keyboard.press("Enter");
    await page.waitForFunction((x) => document.querySelector('#hud [data-island="add"]')?.getAttribute("aria-label") === x, SPEC_ASK.en, { timeout: 8000 });
    const s = await stat();
    assert.equal(s.addTip, SPEC_ASK.en); assert.equal(s.group, SPEC_NAME.en); assert.equal(s.tip, SPEC_NAME.en);
```
Замінити на:
```js
      const isl = document.querySelector("#hud .ds-island"), add = isl.querySelector('[data-island="count"]'), pill = isl.querySelector(".ds-island__pill");   // 0.42: «+» нема — поруч лічильник-кнопка панелі
      return { addLabel: add.getAttribute("aria-label"), addTip: add.getAttribute("data-tip"), group: isl.querySelector(".ds-island__agent").getAttribute("aria-label"),
        tip: pill.getAttribute("data-tip"), reserve: [...isl.querySelectorAll("[data-reserve]")].map((e) => e.textContent).sort(),
        tools: document.getElementById("isl-tools") === isl.querySelector(".ds-island__tools #isl-tools"), act: [pill.dataset.act, add.dataset.act] };
    });
    assert.equal((await stat()).addLabel, SPEC_PANEL.uk);
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("English");
    await page.keyboard.press("Enter");
    await page.waitForFunction((x) => document.querySelector('#hud [data-island="count"]')?.getAttribute("aria-label") === x, SPEC_PANEL.en, { timeout: 8000 });
    const s = await stat();
    assert.equal(s.addTip, SPEC_PANEL.en); assert.equal(s.group, SPEC_NAME.en); assert.equal(s.tip, SPEC_NAME.en);
```

<!-- replace: tests/live/module-tools.test.mjs -->
Знайти:
```js
  // C: у цьому просторі командного каналу нема — C діє як G (Т-В21, DВ4): «Агент» витісняє інструмент, `J` повертає його, а «Агент» закриває
  await page.keyboard.press("c");
```
Замінити на:
```js
  // «Агент»: права панель одна — він витісняє інструмент, `J` повертає його, а «Агент» закриває. 0.42: C більше не відкриває «Агент» (у просторі без команди це теж лише приціл) — панель відкриває кнопка-лічильник поруч із пігулкою.
  await page.click('#hud [data-island="count"][data-act="agent"]');
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
 * Ручка й панель коментатора ховаються класом `hosted`; клавіша P зникла (панель = режим, C/H — оболонки).
```
Замінити на:
```js
 * Ручка й панель коментатора ховаються класом `hosted`; клавіша P зникла.
 * 0.42 (коментар без режиму): C/G — одноразовий приціл у шарі виду (панелей не відкривають), «Коментарі» відкриває лише кнопка острівця; адресата обирають у полі форми (за замовчуванням «Агент»).
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("c");   // панель оболонки (P зникла — панель = режим)
```
Замінити на:
```js
  await page.click('#isl-tools [data-act="comments"]');   // панель оболонки (0.42: C — приціл, панель відкриває лише кнопка острівця)
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
test("G: на «Огляді» C бере коментатор полотна (панель оболонки + режим), а прихований живий iframe мовчить — і на Esc", async () => {
  const page = await overview();
  await page.mouse.move(700, 450);
  await page.keyboard.press("c");
  await page.waitForSelector(SHELL_PANEL);
```
Замінити на:
```js
test("G: на «Огляді» C бере коментатор полотна (одноразовий приціл, панелі нема), а прихований живий iframe мовчить — і на Esc", async () => {
  const page = await overview();
  await page.mouse.move(700, 450);
  await page.keyboard.press("c");
  await page.waitForFunction(() => document.getElementById("canvas").classList.contains("cv-commenting"));
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  assert.deepEqual(st, { shell: true, canvasMode: true });
```
Замінити на:
```js
  assert.deepEqual(st, { shell: false, canvasMode: true }, "0.42: C панелі оболонки не відкриває, озброєно коментатор полотна");
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  assert.equal((await frameState()).frameMode, true, "прихований живий iframe відреагував на Esc з оболонки (вийшов із режиму)");
  await page.close();
```
Замінити на:
```js
  assert.equal((await frameState()).frameMode, true, "прихований живий iframe відреагував на Esc з оболонки (вийшов із режиму)");
  assert.equal(await commenting(page), false, "Esc із оболонки зняв приціл полотна");
  await page.close();
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  const page = await overview();
  await page.keyboard.press("c");
  await page.waitForSelector(SHELL_PANEL);
```
Замінити на:
```js
  const page = await overview();
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector(SHELL_PANEL);
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  assert.equal(await shadow(page, "return root.querySelector('.compose textarea').getAttribute('placeholder');"), "Що агенту змінити тут?", "Т-В21: G — форма агента (піни K і T — локальні, в `/api/local-comments`)");
```
Замінити на:
```js
  assert.equal(await shadow(page, "return root.querySelector('.compose textarea').getAttribute('placeholder');"), "Що змінити?", "0.42: адресат за замовчуванням — «Агент» (піни K і T — локальні, в `/api/local-comments`)");
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
test("P (D3): режим коментування не «залипає»: після закриття панелі прапорець гасне, і клік по кадру знову відкриває кадр", async () => {
```
Замінити на:
```js
test("P (D3): приціл коментування не «залипає»: повторне C гасить прапорець полотна, і клік по кадру знову відкриває кадр", async () => {
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  /* «Панель відкрита ⇔ режим увімкнено». (Раніше тест був про зміну каналу посеред режиму; перемикач каналу прибрано в
     0.27.0 — лишилась друга половина: прапорець не «залипає».) */
  assert.equal(await shellPanelOpen(page), true);
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true);
  await page.keyboard.press("c");
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false,
    "режим коментування лишився після закриття панелі");
```
Замінити на:
```js
  /* 0.42: C — лише приціл (панелі нема); прапорець не «залипає». */
  assert.equal(await shellPanelOpen(page), false);
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), true);
  await page.keyboard.press("c");
  await page.waitForFunction(() => !document.getElementById("canvas").classList.contains("cv-commenting"));
  assert.equal(await page.evaluate(() => document.getElementById("canvas").classList.contains("cv-commenting")), false,
    "режим коментування лишився після повторного C");
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
/** Пін на «Огляді» живою формою: клік по цілі, (за потреби) вибір чипа, текст, «Comment». Віддає чипи, що були у формі. */
/** `tool` — клавіша інструмента піна (Т-В21): "c" — «Коментар» (команда), "g" — «Запитати агента»; адресата дає інструмент, чипів у формі нема. */
async function ovPin(page, sel, text, tool = "g", submit = true) {
  await settleCam(page);
  await page.mouse.move(700, 450);
  await page.keyboard.press(tool);
```
Замінити на:
```js
/** Пін на «Огляді» живою формою: приціл (G), клік по цілі, (за потреби) чип адресата, текст, «Comment». Віддає чипи, що були у формі (до вибору).
 *  0.42: адресата обирає чип у формі (`aud`: "local" — «Агент», за замовчуванням щоразу; "project" — «Коментарі»); без чипів (команди нема / лежить) вибору нема. */
async function ovPin(page, sel, text, aud = "local", submit = true) {
  await settleCam(page);
  await page.mouse.move(700, 450);
  await page.keyboard.press("g");
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  if (!submit) return chips;   // лише відкрити форму й зняти стан чипів
  await page.keyboard.type(text);
```
Замінити на:
```js
  if (!submit) return chips;   // лише відкрити форму й зняти стан чипів
  if (aud === "project" && chips.length) await shadow(page, "root.querySelector('.compose .caud-b[data-pick=\"project\"]').click();");
  await page.keyboard.type(text);
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
test("V2: пін «Огляду» — чипів нема, адресата дає інструмент (G — агент, C — команда); локальний НЕ вантажить знімок у командне сховище, командний — вантажить", async () => {
  const page = await overview();
  const before = storageHits().length;
  const chips = await ovPin(page, ".card:nth-child(2) h2", "V2 локальний");
  assert.deepEqual(chips, [], "Т-В21: форма «Огляду» без чипів адресата (G озброєно)");
```
Замінити на:
```js
test("V2: пін «Огляду» — у формі чипи Агент / Коментарі (за замовчуванням «Агент»); локальний НЕ вантажить знімок у командне сховище, командний — вантажить", async () => {
  const page = await overview();
  const before = storageHits().length;
  const chips = await ovPin(page, ".card:nth-child(2) h2", "V2 локальний");
  assert.deepEqual(chips, [["local", "true"], ["project", "false"]], "0.42: форма «Огляду» — чипи адресата, натиснутий «Агент»");
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  await page.keyboard.press("Escape");   // закрити форму
  await page.keyboard.press("Escape");   // зняти G
  await ovPin(page, ".card:nth-child(4) h2", "V2 командний", "c");
  await until2(() => storageHits().length > before, "знімок командного піна у Storage (позитивний контроль)");
  assert.equal(await localHas("V2 командний"), null, "командний пін потрапив у локальний файл");
  /* Вибір адресата робить інструмент, а не людина: памʼять чипа (`dc-cmt-aud`) не пишеться. */
  assert.equal(await page.evaluate(() => localStorage.getItem("dc-cmt-aud")), null, "інструмент не мусить писати памʼять чипа");
```
Замінити на:
```js
  /* 0.42: приціл витрачено формою, форма закрилась надсиланням — знімати нічого. Адресат «Коментарі» — чипом (кожен пін знову починає з «Агента»). */
  await ovPin(page, ".card:nth-child(4) h2", "V2 командний", "project");
  await until2(() => storageHits().length > before, "знімок командного піна у Storage (позитивний контроль)");
  assert.equal(await localHas("V2 командний"), null, "командний пін потрапив у локальний файл");
  /* 0.42: памʼяті вибору адресата (`dc-cmt-aud`) більше нема — не пишеться. */
  assert.equal(await page.evaluate(() => localStorage.getItem("dc-cmt-aud")), null, "памʼять чипа не пишеться");
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  const chips = await ovPin(page, ".card:nth-child(1) h2", "V3 при падінні", "c");   // C при впалому командному: інструмента адресата нема, пін локальний
```
Замінити на:
```js
  const chips = await ovPin(page, ".card:nth-child(1) h2", "V3 при падінні", "project");   // «Коментарі» при впалому командному недоступні: перемикача нема, пін локальний
```

<!-- replace: tests/live/overview-comments.test.mjs -->
Знайти:
```js
  const SH = "document.querySelector('[data-comment-layer]').shadowRoot";
  await frame.click("h1");
```
Замінити на:
```js
  const SH = "document.querySelector('[data-comment-layer]').shadowRoot";
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("c");                                                   // 0.42: клік без прицілу (і без ⌥) іде в прототип — цілимось
  await frame.waitForFunction(() => window.CommentLayer.commentMode);
  await frame.click("h1");
```

<!-- rewrite: tests/live/pin-tools.test.mjs -->
```js
/**
 * Приціл піна (0.42, «коментар без режиму»): C, G, пігулка «Агент» острівця й ⌘K вмикають приціл НА ОДИН коментар (`cmtAim`, `window.__dcCmtAim()`); панелей вони не відкривають,
 * адресата («Агент» за замовчуванням / «Коментарі») обирають у полі форми (чипи, Tab). Справжній сервер, Chromium (`_flow-fixture.mjs`); три середовища:
 *   · типове (`setupFlowFixture`) — командного каналу в просторі ніхто не заявляв (`capabilities` нема → «не знаємо»), усі піни агентські, чипів нема;
 *   · «solo» (`openFlowSolo`) — простір без модуля коментарів: `noTeamComments()` істинне, кнопки «Коментарі» нема, C діє як G;
 *   · «team» (`openFlowWithTeam`) — командний канал `memo`: у формі два чипи, «Коментарі» ставить `_aud:'project'`.
 *
 * Мапа «перевірка → запобіжник»:
 *   1 G/C вмикає приціл без панелей, повторне — знімає; пігулка `aria-pressed` = приціл — `BAR_ACTIONS.askagent` → `toggleAim`.
 *   2 форма під G: без чипів, плейсхолдер агента «Що змінити?», кнопка «Надіслати», чернетка піна `.pin.draft.agent`, запис не командний — `cmtLabelsPins`, `_paintDraft`.
 *   3 Esc знімає приціл (не в полі вводу), панель лишається; клавіші полотна «Флоу» вимкнені, поки приціл — `aimOff`, `flowKeysEnabled`.
 *   4 замок `comment` під прицілом: клік по вузлу без кадру → тост `ptOnScreens` — `deps.onLockedClick`.
 *   5 G/C у «Макеті» з фокусом у рамці — `frameCmtKey`; ⌘K «Запитати агента» — `BAR_ACTIONS.askagent`.
 *   6 приціл НЕ переходить між видами, сторінками рамки й задачами — `cmtViewSwitch`, `ready`.
 *   7 без команди C = G; дія вузла «Коментар» відкриває форму на кадрі без прицілу й без панелей — `flowComment`.
 *   8 з командою: «Агент» типово, чип/Tab → «Коментарі» (`_aud:'project'`); панелі від прицілу не залежать; клік по піну агента → «Агент».
 *   9 число на «Коментарях» = командні відкриті (`teamOpenCount`), агентські не рахуються; відповідь агента на пін гасне розгорненням картки в «Агенті».
 *  10 (0.42) приціл витрачається після відкриття форми; ⌥-клік у «Макеті» ставить пін без прицілу в точці кліку; Tab міняє адресата; лічильник острівця — окрема кнопка панелі «Агент».
 */
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";

import {
  clickAt, clickOnFrame, createPinInFlow, elementPoint, openFlow, openFlowSolo, openFlowTwoTasksTeam, openFlowWithTeam, openMockupMode, pinCenter, readLocalComments, readTeamComments,
  resetComments, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, waitComment, writeLocalComments, zoomTo,
} from "./_flow-fixture.mjs";

const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };

const LOCK = "#flow-root .fv-lock-comment";
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const SUBSCRIBE = (e) => e.tag === "button" && /підписатися/i.test(e.text);
const SEED = (text = "Підписка") => ({ page: "holovna", target: "[data-testid=subscribe]", text });
const COMPOSE = "[data-comment-layer] .compose";

const aim = (page) => page.evaluate(() => window.__dcCmtAim());
const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
const agentShown = (page) => page.locator("#agent-panel").isVisible();
const cmtShown = (page) => page.locator("#cmt-panel").isVisible();
const waitAim = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });
const lockOn = (page) => page.locator(LOCK).count();
const toolVal = (page) => page.locator('#isl-tools [data-act="fxtool"][aria-pressed="true"]').getAttribute("data-val");
const frameLayer = (page) => page.evaluate(() => !!document.getElementById("frame").contentWindow?.CommentLayer?.commentMode);
const PILL = '#hud [data-act="askagent"]';                           // 0.42: пігулка «Агент» острівця = приціл (`aria-pressed` — приціл озброєно); «+» нема
const COUNTER = '#hud .ds-island__counter[data-island="count"]';     // 0.42: лічильник — окрема кнопка панелі «Агент»
/** Форма на кадрі вузла `ref` у «Флоу» (озброєний приціл): політ до кадру, камера стала, клік по елементу; повертає локатор форми. */
async function openComposeInFlow(page, ref = "a") {
  await page.waitForTimeout(450);                                    // полотно стале — політ міряє вже справжній габарит
  await page.locator(`[data-layer-ref="${ref}"]`).first().click();
  await settleFlow(page);
  await clickAt(page, await elementPoint(page, ref, SUBSCRIBE));
  await page.locator(`${COMPOSE} textarea`).waitFor();
  return page.locator(COMPOSE);
}

test.before(async () => { await setupFlowFixture({ portBase: 57500 }); });
test.after(async () => { await teardownFlowFixture(); });

/* ═══════════ типове середовище: приціл G ═══════════ */

test("G вмикає приціл: жодна панель не відкривається, пігулка «Агент» натиснута; другий G знімає", async () => {
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false, "приціл не відкриває «Агент»");
  assert.equal(await cmtShown(page), false, "приціл не відкриває «Коментарі»");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "true", "пігулка «Агент» притиснута (приціл)");
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "false", "лічильник — панель «Агент», не приціл");
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "false", "кнопка «Коментарі» — лише панель, приціл її не тисне");
  assert.equal(await frameLayer(page), true, "режим коментатора увімкнено");
  await page.keyboard.press("g");
  await waitAim(page, false);
  assert.equal(await frameLayer(page), false, "режим коментатора вимкнено");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  assert.equal(await agentShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("пін під G: форма без чипів, плейсхолдер «Що змінити?», «Надіслати», чернетка піна агента, приціл витрачено; запис не командний, картка pin у #agent-panel", async () => {
  resetComments();
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const fr = page.locator("#frame").contentFrame();
  const f = fr.locator(COMPOSE);
  await f.locator("textarea").waitFor();
  await waitAim(page, false);                                        // 0.42: приціл на ОДИН коментар — форма відкрилась, приціл знято
  assert.equal(await frameLayer(page), false);
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "чипів адресата нема (одна аудиторія)");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.equal((await f.locator(".save").textContent()).trim(), await T(page, "cmtFormSend"), "кнопка форми — «Надіслати» (однакова для обох адресатів)");
  assert.equal(await f.locator(".cagent").count(), 0, "марки в шапці форми нема");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft.agent").count(), 1, "чернетка піна з маркою агента, поки форма відкрита");
  await f.locator("textarea").fill("Збільшити кнопку");
  await f.locator(".save").click();
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1, null, { timeout: 8000 });
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft").count(), 0, "після надсилання чернетки нема");
  const c = await page.evaluate(() => window.__dcCmtSnap().comments.find((x) => /Збільшити кнопку/.test(x.text)));
  assert.notEqual(c._aud, "project", "пін агента, не командний");
  assert.deepEqual(await page.evaluate(() => window.__dcAgentItems().filter((k) => k.startsWith("pin:"))), [`pin:${c.id}`]);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="pin"]').count(), 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("G з фокусом у рамці «Макета» (її окремий обробник клавіш): G вмикає приціл, C знімає (та сама дія), панелей не відкриває", async () => {
  const { page } = await openMockupMode();
  await page.locator("#frame").contentFrame().locator("body").click({ position: { x: 5, y: 5 } });   // фокус тепер у документі рамки: глобальний обробник оболонки клавіші не бачить
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false);
  assert.equal(await cmtShown(page), false);
  assert.equal(await frameLayer(page), true);
  await page.keyboard.press("c");
  await waitAim(page, false);
  assert.equal(await frameLayer(page), false, "C у рамці — той самий перемикач прицілу");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("Esc у полі вводу оболонки (фільтр дерева сторінок) не знімає приціл; поза полем — знімає", async () => {
  const { page } = await openMockupMode();
  await page.keyboard.press("g");
  await waitAim(page, true);
  const q = page.locator("#pp-filter");
  await q.waitFor({ state: "visible" });
  await q.focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await aim(page), true, "Esc у полі пошуку зняв приціл");
  await q.evaluate((e) => e.blur());
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("«Флоу»: клавіші полотна вимкнені, поки приціл; Esc знімає приціл (не в полі вводу), панель «Агент» лишається; відкриття «Агента» приціл не знімає; форма витрачає приціл, Esc у ній закриває лише форму", async () => {
  const page = await openFlow(FLOW);
  assert.equal(await toolVal(page), "select");
  await zoomTo(page, 1.5);
  await settleFlow(page);
  const zoomed = await sOf(page);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector(LOCK);
  await page.keyboard.press("d");                                    // «Рішення»: поки приціл, інструмент створення не перемикається
  await page.waitForTimeout(150);
  assert.equal(await toolVal(page), "select", "клавіша D під прицілом не перемкнула інструмент");
  await page.keyboard.press("Shift+Digit1");                         // «Вмістити» — клавіша полотна (`flowKeysEnabled`): під прицілом вимкнена
  await page.waitForTimeout(900);
  assert.equal(await sOf(page), zoomed, "⇧1 під прицілом змінила камеру");
  if (process.env.DC_SHOT_DIR) await page.locator(".island").screenshot({ path: path.join(process.env.DC_SHOT_DIR, "island.png") });   // для ревʼю вигляду: острівець «Флоу», приціл озброєно
  await page.keyboard.press("Escape");
  await waitAim(page, false);
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  assert.equal(await agentShown(page), false, "Esc знімає приціл; панелей не відкривав і не закриває");
  await page.keyboard.press("Shift+Digit1");                         // клавіші полотна знову діють
  await page.waitForFunction((z) => { const m = new DOMMatrix(getComputedStyle(document.querySelector("#flow-root .fv-world")).transform); return Math.abs(m.a - z) > 0.01; }, zoomed, { timeout: 5000 });
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="decision"]')?.getAttribute("aria-pressed") === "true");
  await page.keyboard.press("v");
  /* Панель «Агент» і приціл незалежні: лічильник острівця відкриває панель, приціл лишається; закриття панелі приціл не знімає. */
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.locator(COUNTER).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await aim(page), true, "відкриття «Агента» зняло приціл");
  await page.locator('#agent-panel [data-ag="close"]').click();
  await page.waitForFunction(() => !document.getElementById("agent-panel") || document.getElementById("agent-panel").hidden);
  assert.equal(await lockOn(page), 1, "замок коментування лишився");
  assert.equal(await aim(page), true, "закриття «Агента» зняло приціл");
  assert.equal(await agentShown(page), false);
  /* Форма: клік по елементу відкриває її й витрачає приціл (замок знято); Esc у полі закриває форму з чернеткою піна. */
  const f = await openComposeInFlow(page);
  await waitAim(page, false);
  assert.equal(await lockOn(page), 0, "приціл витрачено — замка коментування нема");
  assert.equal(await f.locator(".caud, .caud-b").count(), 0, "форма на полотні «Флоу» теж без чипів");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 1, "чернетка піна на полотні, поки форма відкрита");
  await f.locator("textarea").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await page.locator(`${COMPOSE} textarea`).count(), 0, "Esc у полі закриває форму");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 0, "чернетка піна зникла разом із формою");
  assert.equal(await aim(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("під замком comment (приціл) клік по «Старту» дає тост ptOnScreens, по екрану відкриває форму", async () => {
  const page = await openFlow(FLOW);
  assert.equal(await page.evaluate(() => window.__dcLastToast()), null);
  await page.keyboard.press("g");
  await page.waitForSelector(LOCK);
  await page.locator('#flow-root .fv-node[data-kind="start"] .fv-term').click();
  await page.waitForFunction(() => window.__dcLastToast() === "ptOnScreens", null, { timeout: 5000 });
  assert.match(await page.locator(".cv-toast, #toast, [role=\"status\"].toast").first().innerText().catch(() => ""), /клацніть по екрану/, "тост показано");
  await openComposeInFlow(page);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("приціл не переходить між видами («Флоу» → «Огляд» → «Макет» → «Флоу»): кожна поверхня починає без прицілу, G вмикає його на своєму шарі", async () => {
  const page = await openFlow(FLOW);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector(LOCK);
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden])", { timeout: 10000 });
  assert.equal(await aim(page), false, "приціл «Флоу» перейшов в «Огляд»");
  assert.equal(await page.locator("#canvas.cv-commenting").count(), 0);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector("#canvas.cv-commenting", { timeout: 10000 });
  assert.equal(await agentShown(page), false, "приціл в «Огляді» не відкрив «Агента»");
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  assert.equal(await aim(page), false, "приціл «Огляду» перейшов у «Макет»");
  assert.equal(await frameLayer(page), false);
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await frameLayer(page), true, "G у «Макеті» вмикає шар рамки");
  await page.click(MODE("flow"));
  await page.waitForFunction(() => !document.getElementById("frame")?.contentWindow?.CommentLayer?.commentMode, null, { timeout: 10000 });
  assert.equal(await aim(page), false, "приціл «Макета» перейшов у «Флоу»");
  assert.equal(await lockOn(page), 0);
  await page.keyboard.press("g");
  await page.waitForSelector(LOCK, { timeout: 10000 });
  assert.equal(await aim(page), true);
  assert.equal(await cmtShown(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("⌘K: запис «Запитати агента» вмикає приціл (панелей не відкриває)", async () => {
  const page = await openFlow(FLOW);
  await page.keyboard.press("Control+k");
  await page.waitForSelector(".pal-it");
  await page.keyboard.type(await T(page, "ptAsk"));
  await page.waitForSelector('.pal-it--cur');
  assert.match(await page.locator(".pal-it--cur").innerText(), /G/, "підказка клавіші G на записі");
  await page.keyboard.press("Enter");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false);
  await page.waitForSelector(LOCK);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("пін під G в «Огляді»: форма без чипів, плейсхолдер агента (шар полотна теж), не лягає під відкриту панель «Агент»", async () => {
  const page = await openFlow(FLOW, { mode: "none" });
  await page.setViewportSize({ width: 1000, height: 900 });          // вужче вікно: форма (≈290 px) від кадру впирається в панель «Агент» — без `rightInset` лягла б під неї
  await page.click(MODE("overview"));
  await page.waitForSelector("#canvas:not([hidden])");
  await page.locator(COUNTER).click();                               // 0.42: приціл панелі не відкриває — відкриваємо «Агент» самі
  await page.waitForSelector("#agent-panel:not([hidden])");
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.waitForSelector("#canvas.cv-commenting", { timeout: 10000 });
  await page.locator("#canvas .cv-card").first().waitFor();
  await page.waitForTimeout(500);
  const hit = (await page.locator("#canvas .cv-card").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })))
    .sort((a, b) => b.x + b.width - (a.x + a.width))[0];
  const px = hit.x + hit.width / 2, py = hit.y + hit.height * 0.35;   // правий край крайнього кадру: форма (320+ px) без `rightInset` лягла б під панель «Агент»
    await page.mouse.move(px, py);
  await page.waitForTimeout(150);
  await page.mouse.click(px, py);
  const f = page.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await f.locator(".caud, .caud-b").count(), 0);
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  const box = await f.locator("textarea").boundingBox(), pan = await page.locator("#agent-panel").boundingBox();
  assert.ok(box.x + box.width <= pan.x + 1, `форма піна лягла під панель «Агент»: форма ${box.x + box.width}, панель з ${pan.x}`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ середовище без командного каналу (DВ4) ═══════════ */

test("без команди: кнопки «Коментарі» нема, пігулка «Агент» є; клавіша C діє як G; дія вузла «Коментар» відкриває форму на кадрі без прицілу й без панелей", async () => {
  resetComments();
  const page = await openFlowSolo(FLOW);
  const acts = await page.locator("#hud [data-act]").evaluateAll((els) => els.map((e) => e.dataset.act));
  assert.equal(acts.includes("comments"), false, `кнопки «Коментарі» нема: ${acts}`);
  assert.equal(acts.includes("askagent"), true);
  await page.keyboard.press("c");
  await waitAim(page, true);
  assert.equal(await agentShown(page), false, "C без команди не відкриває «Агент»");
  assert.equal(await cmtShown(page), false, "«Коментарі» недосяжні");
  await page.waitForSelector(LOCK);
  await page.keyboard.press("c");                                   // повторне C = повторне G: знімає
  await waitAim(page, false);
  assert.equal(await agentShown(page), false);
  /* Дія вузла «Коментар»: форма на кадрі, приціл не вмикається, панелі не відкриваються. */
  await page.evaluate((x) => window.__dcFvSelect(x), { type: "node", id: "a" });
  await page.waitForSelector('.fv-act [data-act="comment"]');
  await page.locator('.fv-act [data-act="comment"]').click();
  assert.equal(await cmtShown(page), false);
  assert.equal(await agentShown(page), false);
  await page.locator(`${COMPOSE} textarea`).waitFor({ timeout: 8000 });
  assert.equal(await aim(page), false, "дія вузла не озброює приціл");
  assert.equal(await page.locator(`${COMPOSE} .caud-b`).count(), 0);
  await page.locator(`${COMPOSE} textarea`).fill("Через дію вузла");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Через дію вузла/);
  assert.notEqual(c._aud, "project");
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ командний канал: адресат у полі, панелі окремо, лічильник ═══════════ */

test("C з командою: приціл без панелей; у формі два чипи, типово «Агент»; чип «Коментарі» міняє плейсхолдер і чернетку, запис _aud project, картка в «Коментарях», не в «Агенті»; тост під замком", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.keyboard.press("c");
  await waitAim(page, true);
  assert.equal(await cmtShown(page), false, "C не відкриває «Коментарі»");
  assert.equal(await agentShown(page), false);
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "false", "кнопка «Коментарі» — лише панель, не приціл");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "true");
  /* Замок comment під прицілом: вузол без кадру — тост. */
  await page.waitForSelector(LOCK);
  await page.locator('#flow-root .fv-node[data-kind="start"] .fv-term').click();
  await page.waitForFunction(() => window.__dcLastToast() === "ptOnScreens", null, { timeout: 5000 });
  const f = await openComposeInFlow(page);
  assert.equal(await f.locator(".caud-b").count(), 2, "є командний канал — чипи адресата в полі");
  assert.equal(await f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick"), "local", "типово «Агент» — C команду не задає");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 1, "чернетка піна агента");
  await f.locator('.caud-b[data-pick="project"]').click();
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptComment"), "плейсхолдер слідує за адресатом");
  assert.equal(await page.locator("[data-comment-layer] .pin.draft").count(), 1);
  assert.equal(await page.locator("[data-comment-layer] .pin.draft.agent").count(), 0, "чернетка піна «Коментарів» — без марки агента");
  await f.locator("textarea").fill("Командний пін");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Командний пін/);
  assert.equal(readTeamComments(page).some((x) => x.id === c.id), true, "запис пішов у командний канал");
  assert.equal(await page.evaluate((id) => window.__dcCmtSnap().comments.find((x) => x.id === id)._aud, c.id), "project", "знімок несе адресата project (на диск `_aud` не пишеться)");
  await page.click('#isl-tools [data-act="comments"]');             // панель відкриває лише її кнопка
  await page.waitForSelector(`#cmt-panel .cmt-row[data-cid="${c.id}"]`);
  assert.equal((await page.evaluate(() => window.__dcAgentItems())).some((k) => k.endsWith(c.id)), false, "недоручений командний — не в «Агенті»");
  /* «Доручити агенту» → картка і в «Агенті», і в «Коментарях»; «Забрати» — лише в «Коментарях». */
  await page.locator(`#cmt-panel .cmt-row[data-cid="${c.id}"]`).hover();
  await page.locator(`#cmt-panel [data-act="cmtassign"][data-val="${c.id}"]`).first().click();
  await page.waitForFunction(() => window.__dcAgentSources().team === 1, null, { timeout: 8000 });
  assert.equal(await page.locator(`#cmt-panel .cmt-row[data-cid="${c.id}"]`).count(), 1, "лишається й у «Коментарях»");
  await page.click('#hud [data-act="agent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await cmtShown(page), false);
  const card = page.locator('#agent-panel .ag-it[data-src="team"]');
  await card.first().hover();
  await card.first().locator("[data-takeback]").click();
  await page.waitForFunction(() => window.__dcAgentSources().team === 0, null, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("панелі й приціл незалежні: G при відкритих «Коментарях» панель не закриває (і навпаки), Esc спершу знімає приціл, потім закриває панель; клавіші «Флоу» діють при відкритій панелі; клік по піну агента → «Агент»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await aim(page), false, "відкриття «Коментарів» не озброює приціл");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  await page.keyboard.press("d");                                   // клавіші полотна «Флоу» — приціл не озброєно, панель їм не заважає
  await page.waitForFunction(() => document.querySelector('#isl-tools [data-act="fxtool"][data-val="decision"]')?.getAttribute("aria-pressed") === "true");
  await page.keyboard.press("v");
  await page.keyboard.press("g");
  await waitAim(page, true);
  assert.equal(await cmtShown(page), true, "приціл не закрив «Коментарі»");
  assert.equal(await agentShown(page), false);
  await page.keyboard.press("g");
  await waitAim(page, false);
  assert.equal(await cmtShown(page), true, "повторне G панель лишає");
  await page.keyboard.press("c");
  await waitAim(page, true);
  await page.keyboard.press("Escape");                              // перший Esc — приціл
  await waitAim(page, false);
  assert.equal(await cmtShown(page), true, "перший Esc знімає приціл, а не панель");
  await page.keyboard.press("Escape");                              // другий — панель
  await page.waitForFunction(() => document.getElementById("cmt-panel")?.hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none");
  assert.equal(await cmtShown(page), false);
  /* Пін агента (приціл → чип «Агент», він і типовий), далі клік по піну відкриває «Агент» з карткою. */
  const id = await createPinInFlow(page, "a", SUBSCRIBE, "Пін агента", { aud: "local" });
  assert.equal(await aim(page), false, "приціл витрачено на пін");
  const pin = await pinCenter(page);
  await page.mouse.click(pin.x, pin.y);
  await page.waitForSelector(`#agent-panel:not([hidden]) .ag-it.on[data-key="pin:${id}"]`, { timeout: 8000 });
  assert.equal(await cmtShown(page), false, "«Коментарі» не відкривались");
  assert.equal(await aim(page), false);
  assert.equal(await lockOn(page), 0, "замка коментування нема");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("число на «Коментарях» — лише відкриті командні: пін агента його не збільшує", async () => {
  const page = await openFlowWithTeam(FLOW, { seed: [{ ...SEED("Командний сід"), aud: "project" }, SEED("Агентський сід")] });
  await page.waitForFunction(() => window.__dcCmtSnap()?.comments?.length === 2, null, { timeout: 15000 });
  await page.waitForFunction(() => { const s = window.__dcAgentSources(); return s.pin === 1; });
  const badge = await page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count, #isl-tools [data-act="comments"] .isl-count--new')?.textContent ?? null);
  assert.equal(badge, "1", "один командний відкритий; агентський не рахується");
  await page.close();
});

test("G і нова сторінка рамки «Макета» (команда є): новий коментатор не успадковує приціл; G → форма з чипами, типово «Агент»", async () => {
  const page = await openFlowWithTeam(FLOW);
  resetComments(page);
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await frame.waitForFunction(() => /page=poshuk/.test(location.search) && window.CommentLayer?._inited, null, { timeout: 20000 });
  await waitAim(page, false);                                        // 0.42: новий документ рамки — новий шар, `ready` повідомляє «не озброєно»
  assert.equal(await frameLayer(page), false);
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await f.locator(".caud-b").count(), 2, "є командний канал — чипи адресата");
  assert.equal(await f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick"), "local", "типово «Агент»");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("відповідь агента на пін НЕ рахується на «Коментарях» (I-2): бейдж «нове» мовчить, відкриття «Коментарів» не «бачить» її; розгорнута картка в «Агенті» — бачить", async () => {
  const page = await openFlowWithTeam(FLOW, { seed: [SEED("Агентський пін")], mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));                                  // у «Макеті» локальні піни перечитує рамка на `focus` вікна (на полотні «Флоу» знімок не оновлюється)
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.waitForFunction(() => window.__dcAgentSources().pin === 1, null, { timeout: 15000 });
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen")));   // база «бачив» записана
  const rows = readLocalComments(page);
  rows[0].replies = [{ id: "r-new-1", author: "Claude", agent: true, text: "Це та кнопка?", ts: "28.11.2026 12:05" }];
  writeLocalComments(page, rows);                                    // агент пише у файл напряму; вікно підхоплює на `focus`
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  const newCount = () => page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count--new')?.textContent ?? null);
  const seenText = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-seen")).map((k) => localStorage.getItem(k)).join("|"));
  await page.waitForFunction(() => (window.__dcCmtSnap()?.comments ?? []).some((c) => (c.replies ?? []).length === 1), null, { timeout: 12000 });   // відповідь дійшла до оболонки
  await page.waitForTimeout(500);
  assert.equal(await newCount(), null, "відповідь агента підняла «нове» на «Коментарях»: вона належить пігулці «Агент»");
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await cmtShown(page), true);
  assert.equal((await seenText()).includes("r-new-1"), false, "відкриття «Коментарів» позначило відповідь агента «баченою»");
  await page.click('#isl-tools [data-act="comments"]');              // закрити панель
  await page.waitForFunction(() => document.getElementById("cmt-panel")?.hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none");
  await page.click('#hud [data-act="agent"]');
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal((await seenText()).includes("r-new-1"), false, "відкриття «Агента» без розгортання картки позначило відповідь «баченою»");
  await page.locator('#agent-panel .ag-it[data-src="pin"]').first().click();   // розгортання картки
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith("dc-seen") && (localStorage.getItem(k) ?? "").includes("r-new-1")), null, { timeout: 8000 });
  assert.equal(await newCount(), null);
  assert.equal(await cmtShown(page), false, "«Коментарі» не відкривались");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("приціл не переходить у нову задачу: після зміни задачі шар «Макета» не озброєно; G → пін нової задачі `_aud: 'local'` (команда є: типово «Агент»), інструмента в шарі нема (`_pinAudNow` — null)", async () => {
  const page = await openFlowTwoTasksTeam(FLOW, FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  const tab = (id) => `#tabs [data-act="tab"][data-val="${id}"]`;
  const current = (id) => page.waitForFunction((sel) => !!document.querySelector(`${sel}[aria-current="page"]`), tab(id), { timeout: 15000 });
  await page.click('#tabs [data-act="home"]');                       // обидві задачі мусять бути вкладками
  await page.click('#tasks-home .th-card[data-id="tb"]');
  await current("tb");
  await page.click(tab("fixture"));
  await current("fixture");
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAim(page, true);
  await page.evaluate(() => { window.__oldFrameDoc = document.getElementById("frame").contentDocument; });
  await page.click(tab("tb"));                                       // зміна задачі вкладкою — шар нового документа не памʼятає прицілу
  await current("tb");
  await page.waitForFunction(() => { const d = document.getElementById("frame").contentDocument; return !!d && d !== window.__oldFrameDoc && d.readyState === "complete"; }, null, { timeout: 20000 });   // рамка справді перезавантажена (не старий документ)
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  const docNow = () => page.evaluate(() => { const d = document.getElementById("frame").contentDocument; return (d.__tag ??= Math.random()); });
  for (let a = await docNow(), i = 0; i < 8; i++) { await page.waitForTimeout(500); const b = await docNow(); if (b === a) break; a = b; }   // рамка осіла: ще одну перезавантажку не чекаємо
  await waitAim(page, false);
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false", "пігулка лишилась натиснутою після зміни задачі");
  assert.equal(await frameLayer(page), false, "шар нової задачі озброєно");
  assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer._pinAudNow()), null, "шар нової задачі не має інструмента адресата — адресата обирають у полі");
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const f = page.locator("#frame").contentFrame().locator(COMPOSE);
  await f.locator("textarea").waitFor();
  assert.equal(await f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick"), "local", "у формі нової задачі типово не «Агент»");
  await page.locator("#frame").contentFrame().locator("body").evaluate((_, tx) => {   // форма в тіньовому корені: пишемо напряму (як `addPin` у comments-team)
    const r = document.querySelector("[data-comment-layer]").shadowRoot;
    const ta = r.querySelector(".compose textarea");
    ta.value = tx; ta.dispatchEvent(new Event("input", { bubbles: true }));
    r.querySelector(".compose .save").click();
  }, "Пін у другій задачі");
  await page.waitForFunction(() => (window.__dcCmtSnap()?.comments ?? []).some((c) => /Пін у другій задачі/.test(c.text)), null, { timeout: 8000 });
  const c = await page.evaluate(() => window.__dcCmtSnap().comments.find((x) => /Пін у другій задачі/.test(x.text)));
  assert.equal(c._aud, "local", "пін нової задачі не агентський");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("М-1: простір без команди — режим коментатора, увімкнений самим шаром, лише озброює приціл: панель «Коментарі» не відкривається, пігулка натиснута; вимкнення шаром знімає приціл", async () => {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "false", "кнопка «Коментарі» — лише панель, приціл її не тисне");
  await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.setCommentMode(true));   // шар сам вмикає режим (подія `mode` лише оновлює приціл)
  await waitAim(page, true);
  await page.waitForTimeout(700);
  assert.equal(await cmtShown(page), false, "«Коментарі» відкрились без команди: кнопки нема, × нічого не закриває");
  assert.equal(await agentShown(page), false, "режим шару не відкриває «Агент»");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "true", "пігулка відображає приціл шару");
  assert.equal(await frameLayer(page), true);
  await page.evaluate(() => document.getElementById("frame").contentWindow.CommentLayer.setCommentMode(false));
  await waitAim(page, false);
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("М-1 (охорона paintIsland): панель «Коментарі» відкрита, а простір втратив командний канал — панель закривається сама, приціл не озброєно, «Агент» не відкрився", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await cmtShown(page), true, "передумова: «Коментарі» відкриті в просторі з командою");
  /* Простір «втрачає» роль `comments` (модуль вимкнули): сервер віддає задачу вже без `capabilities.comments`; наступний `render()` кладе це в `curTask.space`. */
  await page.route("**/api/task", async (route) => {
    const res = await route.fetch();
    const j = await res.json();
    if (j?.space?.capabilities) j.space.capabilities = { ...j.space.capabilities, comments: null };
    await route.fulfill({ response: res, json: j });
  });
  await page.evaluate(() => { location.hash = "#it=it1&p=poshuk"; });
  await page.waitForFunction(() => !document.querySelector('#isl-tools [data-act="comments"]'), null, { timeout: 8000 });   // кнопки нема: простір без команди
  await page.waitForFunction(() => !document.getElementById("cmt-panel") || document.getElementById("cmt-panel").hidden || getComputedStyle(document.getElementById("cmt-panel")).display === "none", null, { timeout: 8000 });
  assert.equal(await cmtShown(page), false, "панель «Коментарі» закрилась: кнопки нема, × нічого б не закрив");
  assert.equal(await aim(page), false, "приціл не озброєно");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false", "пігулка не натиснута");
  assert.equal(await agentShown(page), false, "панель «Агент» не відкрилась замість «Коментарів»");
  assert.deepEqual(page.__errors, []);
  await page.unroute("**/api/task");
  await page.close();
});

test("«Макет» (команда є): пігулка «Агент» при відкритих «Коментарях» — приціл, панель лишається; запізніле «режим» з рамки приціл не знімає й панелей не міняє", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.click(PILL);
  await waitAim(page, true);
  await page.waitForTimeout(1000);                                   // повідомлення рамки (`postMessage`) долітають асинхронно: чекаємо, поки вони відпрацюють
  assert.equal(await aim(page), true);
  assert.equal(await cmtShown(page), true, "«Коментарі» закрились від прицілу");
  assert.equal(await agentShown(page), false, "«Агент» відкрився від прицілу");
  assert.equal(await frameLayer(page), true, "режим коментатора лишився увімкненим");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

/* ═══════════ 0.42: коментар без режиму ═══════════ */

test("0.42: лічильник острівця — окрема кнопка панелі «Агент» (приціл не вмикає); пігулка — приціл (панелі не відкриває)", async () => {
  const { page } = await openMockupMode();
  assert.equal(await page.locator('#hud [data-island="add"]').count(), 0, "«+» прибрано");
  assert.equal(await page.locator(COUNTER).getAttribute("data-act"), "agent");
  await page.locator(COUNTER).click();
  await page.waitForSelector("#agent-panel:not([hidden])");
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "true", "лічильник натиснутий, поки панель відкрита");
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "false");
  assert.equal(await aim(page), false, "лічильник приціл не вмикає");
  await page.locator(PILL).click();
  await waitAim(page, true);
  assert.equal(await page.locator(PILL).getAttribute("aria-pressed"), "true");
  assert.equal(await agentShown(page), true, "пігулка панель не закриває");
  await page.locator(PILL).click();
  await waitAim(page, false);
  await page.locator(COUNTER).click();
  await page.waitForFunction(() => document.getElementById("agent-panel")?.hidden || getComputedStyle(document.getElementById("agent-panel")).display === "none");
  assert.equal(await page.locator(COUNTER).getAttribute("aria-pressed"), "false");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: ⌥-клік у «Макеті» ставить пін без прицілу — форма відкривається, пін стоїть у точці кліку; Esc закриває форму з чернеткою; Enter надсилає", async () => {
  resetComments();
  const { page } = await openMockupMode();
  const fr = page.locator("#frame").contentFrame();
  const btn = fr.locator("[data-testid=subscribe]");
  const bb = await btn.boundingBox();                                // координати вікна (враховує зсув рамки)
  assert.equal(await aim(page), false);
  await btn.click({ modifiers: ["Alt"] });                           // Playwright клікає центр елемента
  const f = fr.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  assert.equal(await aim(page), false, "⌥-жест приціл не вмикає");
  await page.waitForTimeout(350);                                    // вхідна анімація піна
  const draft = await fr.locator("[data-comment-layer] .pin.draft").boundingBox();
  assert.ok(Math.abs(draft.x - (bb.x + bb.width / 2)) <= 3 && Math.abs(draft.y + draft.height - (bb.y + bb.height / 2)) <= 3, `чернетка піна не в точці кліку: ${JSON.stringify(draft)} проти центру ${JSON.stringify(bb)}`);
  await f.locator("textarea").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(250);
  assert.equal(await fr.locator(`${COMPOSE} textarea`).count(), 0, "Esc закрив форму");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft").count(), 0, "чернетка зникла");
  await btn.click({ modifiers: ["Alt"] });                           // ще раз: Enter надсилає
  await f.locator("textarea").waitFor({ timeout: 8000 });
  await f.locator("textarea").fill("Пін ⌥-кліком");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Пін ⌥-кліком/);
  assert.notEqual(c._aud, "project", "типово — агент");
  await fr.locator("[data-comment-layer] .pin:not(.draft)").first().waitFor();
  await page.waitForTimeout(350);
  const pin = await fr.locator("[data-comment-layer] .pin:not(.draft)").first().boundingBox();
  assert.ok(Math.abs(pin.x - (bb.x + bb.width / 2)) <= 3 && Math.abs(pin.y + pin.height - (bb.y + bb.height / 2)) <= 3, `пін не в точці кліку (центр елемента): ${JSON.stringify(pin)} проти ${JSON.stringify(bb)}`);
  assert.equal(await aim(page), false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("0.42: Tab у полі форми міняє адресата (Shift+Tab назад): плейсхолдер і чернетка піна слідують; з «Коментарями» запис іде в командний канал", async () => {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  await page.evaluate(() => { location.hash = "#it=it1&p=holovna"; });
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.keyboard.press("g");
  await waitAim(page, true);
  await clickOnFrame(page, 120, 120);
  const fr = page.locator("#frame").contentFrame();
  const f = fr.locator(COMPOSE);
  await f.locator("textarea").waitFor({ timeout: 8000 });
  const pick = () => f.locator('.caud-b[aria-pressed="true"]').getAttribute("data-pick");
  assert.equal(await pick(), "local");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft.agent").count(), 1);
  await f.locator("textarea").focus();
  await page.keyboard.press("Tab");
  assert.equal(await pick(), "project", "Tab → «Коментарі»");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "ptComment"));
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft.agent").count(), 0, "чернетка без марки агента");
  assert.equal(await fr.locator("[data-comment-layer] .pin.draft").count(), 1);
  await page.keyboard.press("Shift+Tab");
  assert.equal(await pick(), "local", "Shift+Tab → «Агент»");
  assert.equal(await f.locator("textarea").getAttribute("placeholder"), await T(page, "cmtFormPh"));
  await page.keyboard.press("Tab");
  await f.locator("textarea").fill("Команді через Tab");
  await page.keyboard.press("Enter");
  const c = await waitComment(page, /Команді через Tab/);
  assert.equal(readTeamComments(page).some((x) => x.id === c.id), true, "запис пішов у командний канал");
  assert.deepEqual(page.__errors, []);
  await page.close();
});
```

<!-- replace: tests/live/preview-comments.test.mjs -->
Знайти:
```js
      save: c.querySelector(".save").textContent, code: c.querySelector(".csel code")?.textContent ?? null };
  });
```
Замінити на:
```js
      save: c.querySelector(".save").textContent, code: c.querySelector(".csel code")?.textContent ?? null,
      caud: sh.querySelectorAll(".compose .caud, .compose .caud-b").length, draft: sh.querySelectorAll(".pin.draft").length };
  });
  assert.equal(form.caud, 0, "0.42: публічне превʼю — перемикача адресата («Агент / Коментарі») нема, лише команда");
  assert.equal(form.draft, 0, "0.42: чернетки піна нема — це лише живий прототип Deai (`host.live`)");
  assert.equal(await mode(frame), true, "0.42: у превʼю приціл постійний — не гасне, коли відкрилась форма");
```

<!-- replace: tests/live/shell-typing.test.mjs -->
Знайти:
```js
test("B. контроль: фокус у тілі рамки — `c` вмикає коментування", async (t) => {
```
Замінити на:
```js
test("B. контроль: фокус у тілі рамки — `c` вмикає приціл коментування (0.42: без панелі)", async (t) => {
```

<!-- replace: tests/live/shell-typing.test.mjs -->
Знайти:
```js
  assert.equal(await panelOpen(page), true, "шорткат `c` мусить відкривати панель коментарів оболонки");
```
Замінити на:
```js
  assert.equal(await panelOpen(page), false, "0.42: шорткат `c` — лише приціл, панель коментарів оболонки не відкриває");
```

<!-- replace: tests/live/tabs.test.mjs -->
Знайти:
```js
test("7: острівець за екранами (DВ11) — «Макет»: агент, C, G, інспектор і баг; «Огляд»: агент, C, G і баг; «Задачі»: лише баг", async (t) => {
  const { page, url } = await boot(t, PORT_BASE + 700);
  await frameReady(page);
  assert.deepEqual(await islandActs(page), ["agent", "askagent", "comments", "inspector", "feedback"], "«Макет»");

  await page.click('#bar [data-act="mode"][data-val="overview"]');
  await page.waitForFunction(() => [...document.querySelectorAll("#hud button[data-act]")].filter((e) => e.offsetParent !== null).length === 4);
  assert.deepEqual(await islandActs(page), ["agent", "askagent", "comments", "feedback"], "«Огляд»");
```
Замінити на:
```js
test("7: острівець за екранами (DВ11, 0.42) — «Макет»: пігулка «Агент» (приціл), лічильник-панель «Агент», «Коментарі», інспектор і баг; «Огляд»: те саме без інспектора; «Задачі»: лише баг", async (t) => {
  const { page, url } = await boot(t, PORT_BASE + 700);
  await frameReady(page);
  assert.deepEqual(await islandActs(page), ["askagent", "agent", "comments", "inspector", "feedback"], "«Макет»");

  await page.click('#bar [data-act="mode"][data-val="overview"]');
  await page.waitForFunction(() => [...document.querySelectorAll("#hud button[data-act]")].filter((e) => e.offsetParent !== null).length === 4);
  assert.deepEqual(await islandActs(page), ["askagent", "agent", "comments", "feedback"], "«Огляд»");
```

- [ ] **Крок 2: синтаксис і юніт.**
  ```bash
  for f in tests/live/*.mjs; do node --check "$f" || echo "BAD $f"; done
  ```
  → жодного `BAD`. Юніт-прогін → `tests` 4300 / 0, `commenter` 39 / 0 (`tests/live-ports.test.mjs` бачить три нові бази й не знаходить перетинів).

- [ ] **Крок 3: коміт.**
  ```bash
  git add -- tests/live/agent-interaction.test.mjs ; git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(live): живі під живий прототип — приціл на один коментар, адресат у полі, лічильник окремою кнопкою; новий agent-interaction (0.42)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/_flow-fixture.mjs tests/live/agent-interaction.test.mjs tests/live/agent-sources.test.mjs tests/live/claude-status.test.mjs tests/live/commenter-shot-local.test.mjs tests/live/comments-panel.test.mjs tests/live/comments-team.test.mjs tests/live/comments.test.mjs tests/live/flow-2c-e2e.test.mjs tests/live/flow-2g1-ui.test.mjs tests/live/flow-2g1.test.mjs tests/live/flow-2g3.test.mjs tests/live/flow-comments.test.mjs tests/live/flow-edits.test.mjs tests/live/flow-export.test.mjs tests/live/flow-mode.test.mjs tests/live/flow-walk.test.mjs tests/live/frame-nav-commenter.test.mjs tests/live/frame-scale.test.mjs tests/live/island-wave4.test.mjs tests/live/module-tools.test.mjs tests/live/overview-comments.test.mjs tests/live/pin-tools.test.mjs tests/live/preview-comments.test.mjs tests/live/shell-typing.test.mjs tests/live/tabs.test.mjs
  ```

---

## Завдання 5: повний живий прогін, еталон вітрини

**Файли:** змінюються лише за потреби — `tests/_ds-ref/*` (оновлення еталона вітрини, крок 1) і живі тести з таблиці погодження (крок 3).

Живі файли до слота не проганяли: їх виправлено за поведінкою з цього плану й перевірено `node --check`. Тож перший справжній прогін — тут, по одному файлу під замком.

- [ ] **Крок 1: еталон вітрини ДС.** Новий випадок `island/counter/open` (завдання 2) змінює розділ острівця у вітрині. Оновіть еталон один раз і перевірте, що змінився лише острівець:
  ```bash
  L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 5; done && L=1; UPDATE_DS_REF=1 HOME=$(mktemp -d) node --import ./tests/live/_env.mjs --test tests/live/ds-ref.test.mjs; rc=$?; [ -n "$L" ] && rmdir /tmp/deai-live.lock
  git status --short -- tests/_ds-ref
  ```
  → змінено лише `tests/_ds-ref/space-1.json`, `tests/_ds-ref/space-4.json`, `tests/_ds-ref/space-1/island.png`, `tests/_ds-ref/space-4/island.png`. У JSON — лише новий ключ `island/counter/open` (`git diff -- tests/_ds-ref/space-1.json tests/_ds-ref/space-4.json` без вилучених рядків); інакше — стоп, звіт контролеру. Оновлення переписує всі знімки: якщо змінився байтами знімок іншого розділу, поверніть його (`git checkout -- tests/_ds-ref/space-1/<розділ>.png`) — у коміт ідуть лише чотири файли острівця. Потім прогін без `UPDATE_DS_REF` → зелений; червоний на поверненому знімку — стоп, звіт. Коміт: `test(ds): еталон вітрини — лічильник острівця окремою кнопкою (0.42)` з цими шляхами.

- [ ] **Крок 2: прогін усіх файлів зі списку** — по одному, у цьому порядку, кожен своєю командою замка (форма — у «Спільних правилах»). Список — усе, що знайшов греп по C/G/коментуванню в `tests/live`, усі, хто імпортує `_flow-fixture.mjs`, усі, хто читає острівець чи вітрину ДС, і новий файл:

  1. `tests/live/agent-interaction.test.mjs`
  2. `tests/live/agent-sources.test.mjs`
  3. `tests/live/agent-task-edit.test.mjs`
  4. `tests/live/canvas.test.mjs`
  5. `tests/live/claude-status.test.mjs`
  6. `tests/live/comment-goto.test.mjs`
  7. `tests/live/commenter-canvas-compose.test.mjs`
  8. `tests/live/commenter-context.test.mjs`
  9. `tests/live/commenter-golden.test.mjs`
  10. `tests/live/commenter-heavy.test.mjs`
  11. `tests/live/commenter-host.test.mjs`
  12. `tests/live/commenter-pin-audience.test.mjs`
  13. `tests/live/commenter-shot-local.test.mjs`
  14. `tests/live/commenter-shot-real.test.mjs`
  15. `tests/live/commenter-shot-size.test.mjs`
  16. `tests/live/commenter-shot.test.mjs`
  17. `tests/live/commenter-theme.test.mjs`
  18. `tests/live/comments-panel.test.mjs`
  19. `tests/live/comments-team.test.mjs`
  20. `tests/live/comments.test.mjs`
  21. `tests/live/ds-gallery.test.mjs`
  22. `tests/live/ds-motion.test.mjs`
  23. `tests/live/ds-ref.test.mjs`
  24. `tests/live/ext-shell.test.mjs`
  25. `tests/live/flow-2c-e2e.test.mjs`
  26. `tests/live/flow-2g1-ui.test.mjs`
  27. `tests/live/flow-2g1.test.mjs`
  28. `tests/live/flow-2g3.test.mjs`
  29. `tests/live/flow-comments.test.mjs`
  30. `tests/live/flow-edit.test.mjs`
  31. `tests/live/flow-edits.test.mjs`
  32. `tests/live/flow-export-paint.test.mjs`
  33. `tests/live/flow-export.test.mjs`
  34. `tests/live/flow-mode.test.mjs`
  35. `tests/live/flow-view-hooks.test.mjs`
  36. `tests/live/flow-view.test.mjs`
  37. `tests/live/flow-walk.test.mjs`
  38. `tests/live/frame-nav-commenter.test.mjs`
  39. `tests/live/frame-scale.test.mjs`
  40. `tests/live/inspector-figma.test.mjs`
  41. `tests/live/inspector.test.mjs`
  42. `tests/live/island-wave4.test.mjs`
  43. `tests/live/iterations-list.test.mjs`
  44. `tests/live/module-tools.test.mjs`
  45. `tests/live/offscreen-pin.test.mjs`
  46. `tests/live/overview-comments.test.mjs`
  47. `tests/live/palette-neutral.test.mjs`
  48. `tests/live/pin-click-scroll.test.mjs`
  49. `tests/live/pin-tools.test.mjs`
  50. `tests/live/preview-comments.test.mjs`
  51. `tests/live/preview-follow.test.mjs`
  52. `tests/live/preview-inspector.test.mjs`
  53. `tests/live/shell-typing.test.mjs`
  54. `tests/live/tabs.test.mjs`
  55. `tests/live/viewport.test.mjs`

  Записуйте `rc` кожного файла. Зелений файл — далі.

- [ ] **Крок 3: червоний файл.** Спершу — `superpowers:systematic-debugging`: прочитати вивід, відтворити один тест (`--test-name-pattern`), зрозуміти, хто хибить.
  - **Хибить тест** (стара поведінка, неточний селектор, час): виправити тест у межах нової поведінки з цього плану; не послаблювати перевірку, що й далі правдива.
  - **Хибить код плану** (поведінка не та, що описана в «Що міняється»): виправити в джерелі в межах рядків 1–3 таблиці погодження й перезібрати бандл, якщо це коментатор; юніт-прогін → `# fail 0`.
  - **Падає й на базі** (`0ebacd2`) — це не цей план: записати в звіт, не чинити.
  - Будь-яка правка поза таблицею погодження — стоп, питання контролеру.
  Після правки — знову цей файл і всі файли зі списку, що ділять із ним помічник (`_flow-fixture.mjs`, `_team-env.mjs`). Коміт кожного виправлення окремо: `fix(0.42): …` з точними шляхами.

- [ ] **Крок 4: підсумок прогону.** Таблиця «файл → rc» (усі `0`) і перелік виправлень кроку 3 — у звіт контролеру.

---

## Завдання 6: ревʼю й передача

- [ ] **Крок 1: ревʼю.** Один ревʼюер (`superpowers:code-reviewer`) на весь діапазон `0ebacd2..HEAD`: спека, цей план (таблиця погодження, «Рішення, які план ухвалює сам»), коментатор без `host.live` байт у байт, превʼю без змін. Знахідки «важливо» — виправити в межах таблиці погодження, юніт і зачеплені живі файли — знову зелені, коміт `fix(0.42): …`.
- [ ] **Крок 2: ворота.** `git status --short` порожній (крім ігнорованих); юніт `# fail 0`; Python `tests.test_comments_role` OK; таблиця живого прогону — усі `0`.
- [ ] **Крок 3: передача.** SHA гілки `feat/comment-no-mode` — контролеру разом із таблицею прогону й переліком виправлень. Не зливати в int чи `main` самому, не пушити.

---

## Поза планом

- Опитування від агента з варіантами відповіді — окрема ідея з роадмапу.
- Прибирання невживаних ключів `i18n.js` (рішення 9).
- Нумерація окремо для кожного сховища (рішення 3).

## Самоперевірка

- **Спека, розділ 1–2 (прототип живий, ⌥) + рішення власника «⌥ везде»:** `_clickHandler` без прицілу й ⌥ — нічого; `_altAim` (сторінка — елемент цілі, полотно — `anchors.hit`), охорона натискань на window capture, контур `.cl-hl` (з хрестиком) чи рамка кадру `.clhov` під ⌥; ворота `cmtGestureOk(вид)` — вид на екрані, без інспектора, модуля, чистого вигляду, діалогу, проходу. Завдання 1, 3; живі — `agent-interaction` 1–2, 9–10, `pin-tools`.
- **Розділ 3 (приціл на один клік):** `_aimDone` після відкриття форми й «Кількох»; `toggleAim`/`aimOff`; C = G = пігулка = ⌘K; пігулка `aria-pressed` = приціл. Завдання 1, 3; живі — `agent-interaction` 3, 8.
- **Розділ 4 (адресат у полі):** чипи «Агент / Коментарі», типово `local` щоразу (памʼять прибрано), Tab, Enter / Shift+Enter / Esc, чернетка піна, плейсхолдери; без команди — один адресат; превʼю — без перемикача. Завдання 1, 3; живі — `agent-interaction` 2, 4, 6, 7.
- **Розділ 5 (острівець і панелі):** лічильник — окрема кнопка панелі «Агент», «+» нема, «Коментарі» не озброює; обидва набори пінів — як і були (`DualStore`). Завдання 2, 3; живі — `agent-interaction` 5, 8.
- **Розділ 6 (режими, «Заморозити»):** кнопки режимів — поки озброєно приціл; режим повертається до «Елемента» після коментаря; ⌥ — завжди «Елемент». Завдання 1, 3.
- **Архітектура:** адресат на рівні коментаря (`_aud`), контракт хоста — нові необовʼязкові `live`, `gesture`; без хоста — як було (`live-host.test.mjs`). Нумерація — рішення 3.
- **Тести:** греп по всьому `tests/live` — 44 файли (Карта файлів); повний живий прогін — завдання 5.
- **Заглушок нема:** кожен крок має готові блоки чи команди; числа юніт- і Python-прогонів — з прогонів збірки плану (стани між завданнями відтворено `git checkout` файлів бази).
