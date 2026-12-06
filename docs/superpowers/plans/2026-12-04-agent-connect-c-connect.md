# Підключення агентів — план В: «Підключити» для кожного агента (план)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Мета:** Налаштування → AGENTS.md показують рядок кожного агента, знайденого на цьому компʼютері (тринадцять клієнтів), і «Підключити» в рядку пише в теку простору все, що цей клієнт приймає: хуки стану канваса (план А), сервер MCP `deai` (план Б), файл-вказівник (`CLAUDE.md`, `GEMINI.md`), а Claude Code і Codex — ще Stop-хук автосинку. «Оновити» й «Відключити» роблять, що кажуть; «Які файли пише Deai» перелічує файли кожного агента; «Інший агент» → «Скопіювати налаштування» кладе в буфер запис сервера `deai`. На старті канвас сам доповнює агентів, підключених старішим Deai (`old`). Це останній із трьох планів: після нього — випуск.

**Архітектура:**
- **`app/agent_clients.py`** (новий) — таблиця `AGENTS`: назва, ознака встановлення (лише `stat` теки користувача клієнта; змінна середовища має перевагу), файли й записи кожного клієнта. Записувач: `status`/`agents` (стани `ok`, `missing`, `old`, `stale`, `shared`, `unreadable`, `elsewhere`), `connect`, `disconnect`, `upgrade`, `upgrade_spaces`. Змінюються лише НАШІ записи (команда хука з міткою `# deai-state`, ключ `deai`, блок TOML `# deai-mcp begin` … `# deai-mcp end`, наші файли цілком); запис атомарний, перед заміною файл читається ще раз (`ValueError('changed')`); файл, який створили ми, — у `.git/info/exclude`; файл, який відстежує git, не змінюється (`shared`).
- **`app/agents_md.py`** — функції `claude_*` беруть назву файла (`name`, типово `CLAUDE_NAME`): той самий вказівник `@AGENTS.md` пишеться і в `GEMINI.md` (`GEMINI_NAME`).
- **`app/serve.py`** — `POST /api/agents-md {space, agent, connect}`; `{claude: true}` і `{hook: false}` старих сторінок лишаються синонімами для Claude Code; `GET /api/agents-md` додає `agents` і `paths.mcp`; `serve_main` запускає фоном `agent_clients.upgrade_spaces` (той самий гейт ізоляції, що `agent_guide.refresh_spaces`). `claude_hook.py` лишається: команда й стан Stop-хука (`hook` острова).
- **Фронт** — `setup-model.js`: `agentRows`, `agentToastKey`, `otherAgentConfig` замість `claudeRow`, `claudeToastKey`, `unhookToastKey`; `first-run.js`: `agentRowsHTML` — рядок кожного агента, «Які файли пише Deai» (`details`), «Інший агент»; `app.js`: `agentsAgent`, `agentsAction(v, b)`; `i18n.js`: ключі `frAgent*` замість `frClaude*`/`frHook*`; `styles.css`: `.fr-files`; `agents-view.js` — лише докстрінг.
- **Документи** — `docs/agents/hooks.md` (що пише «Підключити» для кожного агента), `docs/agents/spaces.md` (маршрут), `docs/agents/mcp.md` (звідки запис сервера), `SETUP.md` («Connect the agent»), `README.md`, `CHANGELOG.md` (`## [Unreleased]`).

**Стек:** Python 3 stdlib (`tomllib` — лише де він є, Python ≥ 3.11), ES-модулі без збирача, `node --test`, `unittest`, Playwright (chromium).

**Джерела рішення:**
- Спека `docs/superpowers/specs/2026-12-04-agent-connect-design.md` (ревізія 4, власник 04.12.2026): «Виявлення агентів», «Що пише „Підключити“» (правила запису, команди хуків, стани, автооновлення, «Відключити»), «Інтерфейс: Налаштування → AGENTS.md», «API», «Безпека й приватність», «Збої», «Тести», «Гайд і документація», «Випуск».
- Формати клієнтів — `docs/superpowers/specs/2026-12-04-agent-clients-research.md` і звірка з документацією клієнтів 04.12.2026. Обидва документи лежать на гілці документів (`docs/agent-hook-mcp`), в int їх ще нема: докстрінг `app/agent_clients.py` посилається на дослідження за шляхом у репозиторії.
- Прототип інтерфейсу `connect-agents.html`, стани A–F (затверджений власником 04.12.2026).

**Передумови:**
- **Плани А і Б влито:** база — int `bc2d34c`. Блоки нижче зібрано з перевіреної збірки «`bc2d34c` + план В»: кожен «Знайти» рівно один раз є на базі, а застосування всіх блоків у порядку плану дає збірку байт у байт. На збірці прогнано: повтор плану по задачах на чистій копії бази (кожне «Очікується» нижче — виміряний вивід); повні набори — Node `# pass 4283`, коментатор `# pass 38`, `inspector-core` — код 0, Python `tests` — `Ran 6428 tests`, `OK (skipped=3)`, `bin` — 226, `app` — 170, `OK`; живі `agent-connect` 5/5, `agents-md` 6/6, `first-run` 7/7, `island-wave4` 14/14, `viewport` 7/7; `live-ports` 2/2; мутації Task 6 — 40/40 `KILLED`.
- **Якщо «Знайти» не знайшлось** (код посунули інші зміни): знайдіть те саме місце за якорем, названим у кроці, внесіть ту саму зміну й назвіть це в звіті контролерові. Не переписуйте сусідній код.
- **Виконувати лише версію плану, яку контролер переслав разом зі слотом.**

**Відхилення від тексту спеки (назвати контролерові):**
1. Збій дії рядка — `200` з `agentError` (`changed` чи `unreadable`, лише ці два коди, не вільний текст) поруч з `agent`, його новим `state` і всім станом розділу, а не `{error: {code}}`: рядок перемальовується тією самою відповіддю, а `error` у відповідях канваса — помилка самого запиту (4xx).
2. Сервер MCP для GitHub Copilot — у `.github/mcp.json` з `"type": "local"` і `"tools": ["*"]` (запасний варіант спеки): схема запису Claude Code в `.mcp.json` для Copilot не підходить. Тож `.mcp.json` — лише Claude Code, і правило «спільний `.mcp.json` лишається, поки підключений інший агент» не потрібне.
3. Запис Cursor у `.cursor/hooks.json` упізнається за командою `.cursor/deai-state.sh` (`_CURSOR_OURS`), а порт і шлях — у самому скрипті: у команді хука Cursor мітки нема.
4. Antigravity знаходиться й за `~/.gemini/antigravity` (поруч із `antigravity-ide`, `antigravity-cli`, `config` зі спеки): цю теку створює поточна версія.
5. Агент, у якого кожен файл, що канвас міг би писати, відстежує git, — `shared` одразу, і «Підключити» нічого не пише (спека каже про `shared`, коли «решта записана»; тут решти нема).
6. Kilo Code пише в кореневий `kilo.json`/`kilo.jsonc`, коли команда вже має такий файл (Kilo читає його першим), і OpenCode — у `.opencode/opencode.jsonc`, коли є він; JSON з коментарями — `unreadable`, як у спеці.
7. Тайм-аути хуків: Cursor — `timeout` 5 (секунди), Copilot — `timeoutSec` 5, Devin — команда в `sh -c '…'` (як у прикладах Devin) з міткою після лапок, останньою.
8. `GET /api/agents-md` дає ще `paths.mcp` (шлях `bin/deai-mcp.py` для «Інший агент»), а рядки `agents` — ще `ours` (чи є наш запис: «Відключити» в `unreadable`/`elsewhere` лише тоді).
9. `claude_hook.py` лишається (команда й стан Stop-хука, `hook` острова й старих сторінок); таблиця й записувач — у `agent_clients.py`, а не в ньому.
10. `CHANGELOG.md` — під новим `## [Unreleased]` над `## [0.41.0]` (контролер); пункт 6 дорожньої карти в `README.md` не змінюється.

---

## Спільні правила

- **Робоче дерево — поза `/tmp`** (поруч з основним клоном), гілка `feat/agent-connect` від `bc2d34c`:

  ```bash
  git worktree add "../deai-canvas-agent-connect" -b feat/agent-connect bc2d34c
  ```

  Далі всі команди — з кореня цього дерева.
- **Python** — завжди `python3 -B`; тести — по файлу з тимчасовими `HOME` і `DEAI_HOME`:

  ```bash
  T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p 'test_x.py'
  ```

  Справжні `~/.claude`, `~/.codex`, `~/.gemini`, `~/.cursor`, `~/.copilot`, `~/.deai`, `~/deai-published`, `~/deai-work`, `~/Liga`, `~/.gitconfig` тести не чіпають; порти 8765 і 4317 — теж. Підключення агентів — лише в тимчасовій домівці.
- **Node** — лише названі файли (`node --test tests/<f>.test.mjs`) чи форми з `package.json`; голий `node --test` підхопить і `tests/live`.
- **Живі тести** — по файлу на команду, під замком:

  ```bash
  L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 5; done && L=1; HOME=$(mktemp -d) node --import ./tests/live/_env.mjs --test tests/live/<f>.test.mjs; rc=$?; [ -n "$L" ] && rmdir /tmp/deai-live.lock
  ```

- **Коміт** — лише названі шляхи, без `git add -A` / `git add .`; нові файли — спершу `git add -- <шлях>`:

  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<тема>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <шляхи>
  ```

  Без push, reset, rebase, amend, stash; не зливати в int чи main. Не додавати `commenter/.impeccable/`, `commenter/node_modules`, `docs/superpowers/specs/2026-10-20-agents-in-canvas-design.md`, `docs/superpowers/specs/2026-11-09-agents-sdk-policy-addendum.md`.
- **Мережа** — жодних встановлень.

---

## Task 0: Гілка, якорі, базовий прогін

**Files:** нічого не змінюється.

- [ ] **Step 1: Створити дерево й гілку** (команда в «Спільних правилах»).

- [ ] **Step 2: Перевірити, що плани А і Б на базі, і якорі.** Кожен рядок має дати `1`:

  ```bash
  grep -c "^import agent_seen  # " app/serve.py
  grep -c "    def _agents_md_post(self, payload):" app/serve.py
  grep -c "    def _connect_hook(folder, port):" app/serve.py
  grep -c "        updater.start_background(_updater())  " app/serve.py
  grep -c "^def claude_connect(space_dir):" app/agents_md.py
  grep -c "^export function claudeToastKey(data) {" app/setup-model.js
  grep -c "^export function agentRowsHTML(a, busy = false) {" app/first-run.js
  grep -c "^async function agentsRowCall(extra, okKey, failKey) {" app/app.js
  grep -c "^## The Stop hook the canvas installs" docs/agents/hooks.md
  grep -c "^## \[0.41.0\] — 04.12.2026" CHANGELOG.md
  test -e app/agent_clients.py || echo 1
  ```

- [ ] **Step 3: Перевірити бюджет блоку на базі.** Очікується `newlines 80` (плани А і Б; 80 — межа, план В тем не додає):

  ```bash
  T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -c "import sys; sys.path.insert(0, 'app'); import agents_md; b = agents_md.render_block(version='0.99.0'); print('newlines', b.count(chr(10)), 'bytes', len(b.encode()))"
  ```

- [ ] **Step 4: Базовий прогін зачеплених файлів** — усі мусять бути зелені до змін:

  ```bash
  for f in test_agents_md.py test_first_run_serve.py test_agent_guide.py test_claude_md.py test_claude_hook.py test_claude_hook_e2e.py test_spaces_serve.py test_agent_guide_coverage.py; do T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p "$f" 2>&1 | tail -3; done
  T=$(mktemp -d); HOME=$T node --test tests/setup-model.test.mjs tests/agents-view.test.mjs tests/connections-wiring.test.mjs tests/ds-ratchet.test.mjs tests/i18n-literals.test.mjs 2>&1 | grep -E "^# (pass|fail)"
  ```

  Очікується: кожен Python-файл — `OK` (`test_agents_md` — 79 тестів, `test_first_run_serve` — 11, `test_agent_guide` — 85, `test_claude_md` — 10, `test_claude_hook` — 51, `test_claude_hook_e2e` — 5, `test_spaces_serve` — 170, `test_agent_guide_coverage` — 22); Node — `# pass 105`, `# fail 0`. Червоне на базі — стоп, сказати контролерові.

---

## Task 1: Записувач агентів (`agent_clients`) і вказівник `GEMINI.md`

**Files:**
- Create: `tests/test_agent_clients.py`
- Modify: `app/agents_md.py` (функції `claude_*` з назвою файла), `tests/test_claude_md.py` (підробка читача бере ту саму назву)
- Create: `app/agent_clients.py`

- [ ] **Step 1: Написати тест, що падає.** Тимчасова домівка з теками клієнтів, тимчасова тека простору (з `git init`, де тест про git), `Ctx(port, deai, space)`; золото формату кожного агента, виявлення, стани, нечитне, злиття, TOML, «Відключити», `exclude`, автооновлення.

`tests/test_agent_clients.py`:

````python
"""Підключення агентів (`app/agent_clients.py`, план В): виявлення, записувач для тринадцяти клієнтів, стани, «Відключити»,
автооновлення. Лише тимчасові теки: HOME і тека простору — `mkdtemp`, git — без глобальних налаштувань машини; справжніх тек
клієнтів (`~/.claude`, `~/.codex`, …) тест не бачить і не пише."""
import json
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_clients as ac  # noqa: E402
import agents_md  # noqa: E402
import claude_hook  # noqa: E402
import mcp_tools  # noqa: E402

PORT = 8777
DEAI = '/opt/deai'
C = ac.ctx(PORT, DEAI, 'studio')
ARGS = ['/opt/deai/bin/deai-mcp.py', '--space', 'studio']
TOOLS = [t['name'] for t in mcp_tools.tool_list()]
GIT_ENV = {'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1'}
ORDER = ['claude', 'codex', 'gemini', 'devin', 'cursor', 'copilot', 'antigravity', 'kiro', 'zed', 'junie', 'opencode', 'kilo', 'amp']


def cmd(client, event, port=PORT, space='studio'):
    return ('curl -sf --noproxy 127.0.0.1 --max-time 2 -X POST -H Content-Type:application/json --data-binary @- '
            f'http://127.0.0.1:{port}/api/agent-state/{client}/{event}/{space} || true # deai-state')


def cmd_sh(client, event, port=PORT, space='studio'):
    """Devin: та сама команда в `sh -c '…'` (так його приклади), мітка — після лапок, остання."""
    return f"sh -c '{cmd(client, event, port, space)[:-len(' # deai-state')]}' # deai-state"


def golden(port=PORT):
    """Що «Підключити» пише кожному агентові в порожню теку: JSON — розібраним, решта — текстом."""
    def st(client, event, t=5, make=cmd):
        return [{'hooks': [{'type': 'command', 'command': make(client, event, port), 'timeout': t}]}]
    stop = [{'hooks': [{'type': 'command', 'timeout': 10, 'command': claude_hook.command(port)}]}]
    stdio = {'command': 'python3', 'args': ARGS}
    return {
        'claude': {'CLAUDE.md': '@AGENTS.md\n',
                   '.claude/settings.local.json': {'hooks': {'Stop': stop, 'SessionStart': st('claude', 'start'),
                                                             'UserPromptSubmit': st('claude', 'prompt')},
                                                   'enabledMcpjsonServers': ['deai']},
                   '.mcp.json': {'mcpServers': {'deai': {**stdio, 'alwaysLoad': True}}}},
        'codex': {'.codex/hooks.json': {'hooks': {'Stop': stop, 'SessionStart': st('codex', 'start'),
                                                  'UserPromptSubmit': st('codex', 'prompt')}},
                  '.codex/config.toml': ('# deai-mcp begin\n[mcp_servers.deai]\ncommand = "python3"\n'
                                         'args = ["/opt/deai/bin/deai-mcp.py", "--space", "studio"]\n# deai-mcp end\n')},
        'gemini': {'GEMINI.md': '@AGENTS.md\n',
                   '.gemini/settings.json': {'hooks': {'SessionStart': st('gemini', 'start', 5000),
                                                       'BeforeAgent': st('gemini', 'prompt', 5000)},
                                             'mcpServers': {'deai': stdio}}},
        'devin': {'.devin/hooks.v1.json': {'SessionStart': st('devin', 'start', make=cmd_sh),
                                          'UserPromptSubmit': st('devin', 'prompt', make=cmd_sh)},
                  '.devin/mcp_config.local.json': {'mcpServers': {'deai': stdio}}},
        'cursor': {'.cursor/hooks.json': {'version': 1, 'hooks': {'sessionStart': [{'command': '.cursor/deai-state.sh', 'timeout': 5}]}},
                   '.cursor/deai-state.sh': ('#!/bin/sh\n# Deai: canvas state for this agent at the start of a session '
                                             '(Settings → AGENTS.md → Cursor).\n' + cmd('cursor', 'start', port) + '\n'),
                   '.cursor/mcp.json': {'mcpServers': {'deai': {'type': 'stdio', **stdio}}}},
        'copilot': {'.github/hooks/deai.json': {'version': 1, 'hooks': {'sessionStart': [
                        {'type': 'command', 'bash': cmd('copilot', 'start', port), 'timeoutSec': 5}]}},
                    '.github/mcp.json': {'mcpServers': {'deai': {'type': 'local', **stdio, 'tools': ['*']}}}},
        'antigravity': {'.agents/mcp_config.json': {'mcpServers': {'deai': {**stdio, 'tools': {n: {'eager': True} for n in TOOLS}}}}},
        'kiro': {'.kiro/settings/mcp.json': {'mcpServers': {'deai': stdio}}},
        'zed': {'.zed/settings.json': {'context_servers': {'deai': stdio}}},
        'junie': {'.junie/mcp/mcp.json': {'mcpServers': {'deai': stdio}}},
        'opencode': {'.opencode/opencode.json': {'mcp': {'servers': {'deai': {'type': 'local', 'command': ['python3', *ARGS],
                                                                              'codemode': False}}}}},
        'kilo': {'.kilo/kilo.json': {'mcp': {'deai': {'type': 'local', 'command': ['python3', *ARGS]}}}},
        'amp': {'.amp/settings.json': {'amp.mcpServers': {'deai': stdio}}},
    }


def git(*args, cwd):
    return subprocess.run(['git', *args], cwd=cwd, check=True, capture_output=True, env={**os.environ, **GIT_ENV})


class Base(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp(prefix='agent-clients-'))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.home = os.path.join(self.root, 'home')
        self.space = os.path.join(self.root, 'space')
        os.makedirs(self.home)
        os.makedirs(self.space)
        for patcher in (mock.patch.dict(os.environ, {'HOME': self.home, **GIT_ENV}),
                        mock.patch.object(claude_hook, '_home', return_value=self.root),
                        mock.patch.object(claude_hook, '_WINDOWS', False)):
            patcher.start()
            self.addCleanup(patcher.stop)

    def p(self, rel):
        return os.path.join(self.space, *rel.split('/'))

    def put(self, rel, data):
        os.makedirs(os.path.dirname(self.p(rel)), exist_ok=True)
        with open(self.p(rel), 'wb') as fh:
            fh.write(data.encode('utf-8') if isinstance(data, str) else data)

    def get(self, rel):
        with open(self.p(rel), 'rb') as fh:
            return fh.read()

    def doc(self, rel):
        return json.loads(self.get(rel))

    def state(self, agent, c=C):
        return ac.status(self.space, agent, c)['state']

    def git_init(self):
        git('init', '-q', cwd=self.space)

    def commit(self, *rels):
        git('add', '--', *rels, cwd=self.space)
        git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'team', cwd=self.space)

    def outer_repo(self):
        """Тека простору всередині іншого репозиторію (не домашньої теки): Claude Code там не читає наших файлів."""
        git('init', '-q', cwd=self.root)
        claude_hook._home.return_value = self.home      # `_home` уже підмінено в `setUp`

    def exclude_lines(self):
        try:
            with open(os.path.join(self.space, '.git', 'info', 'exclude'), encoding='utf-8') as fh:
                return [ln for ln in fh.read().splitlines() if ln.startswith('/')]
        except FileNotFoundError:
            return []

    def walk(self):
        out = []
        for d, dirs, files in os.walk(self.space):
            dirs[:] = [x for x in dirs if x != '.git']
            out += [os.path.relpath(os.path.join(d, f), self.space).replace(os.sep, '/') for f in files]
        return sorted(out)


class Formats(Base):
    def test_each_agent_gets_exactly_its_package_in_an_empty_folder(self):
        self.git_init()
        for agent, files in golden().items():
            with self.subTest(agent=agent):
                st = ac.connect(self.space, agent, C)
                self.assertEqual(st['state'], 'ok')
                self.assertEqual(st['files'], list(files))
                for rel, want in files.items():
                    got = self.get(rel).decode('utf-8')
                    self.assertEqual(json.loads(got) if isinstance(want, dict) else got, want, rel)
                    if isinstance(want, dict):
                        self.assertEqual(got, json.dumps(want, indent=2, ensure_ascii=False) + '\n', rel)
        self.assertEqual(self.walk(), sorted({rel for files in golden().values() for rel in files}))
        pointers = {'CLAUDE.md', 'GEMINI.md'}
        self.assertEqual(self.exclude_lines(), ['/' + rel for files in golden().values() for rel in files if rel not in pointers])

    def test_the_table_order_and_names(self):
        self.assertEqual([a.id for a in ac.AGENTS], ORDER)
        self.assertEqual(ac.BY_ID['devin'].name, 'Devin Desktop (Windsurf)')
        self.assertEqual(ac.BY_ID['cursor'].name, 'Cursor')

    def test_the_cursor_script_is_executable(self):
        ac.connect(self.space, 'cursor', C)
        self.assertTrue(os.stat(self.p('.cursor/deai-state.sh')).st_mode & 0o100)

    def test_the_state_command_is_the_documented_one_with_the_mark_last(self):
        self.assertEqual(ac.state_command(C, 'claude', 'start'), cmd('claude', 'start'))
        self.assertTrue(ac.state_command(C, 'codex', 'prompt').endswith(' || true # deai-state'))

    def test_toml_strings_round_trip(self):
        if ac._tomllib is None:
            self.skipTest('tomllib: Python ≥ 3.11')
        c = ac.ctx(PORT, '/opt/de"ai\\x\x7f\x01', 'studio')
        got = ac._tomllib.loads(ac.toml_block(c))
        self.assertEqual(got, {'mcp_servers': {'deai': {'command': 'python3', 'args': ac.server_args(c)}}})

    def test_bad_context_is_refused(self):
        for port, deai, space in ((True, DEAI, 's'), ('8777', DEAI, 's'), (0, DEAI, 's'), (70000, DEAI, 's'),
                                  (PORT, 'rel/deai', 's'), (PORT, DEAI, 'S P'), (PORT, DEAI, 'a;rm'), (PORT, DEAI, None)):
            with self.subTest(port=port, deai=deai, space=space):
                with self.assertRaises(ValueError):
                    ac.ctx(port, deai, space)


class Detection(Base):
    def mk(self, rel, kind='dir'):
        path = os.path.join(self.home, *rel.split('/'))
        if kind == 'dir':
            os.makedirs(path, exist_ok=True)
        else:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, 'w').close()
        return path

    def found(self, env=None):
        return [a.id for a in ac.AGENTS if ac.detected(a, {'HOME': self.home, **(env or {})})]

    def test_each_user_folder_finds_exactly_its_agent(self):
        marks = {'claude': ['.claude'], 'codex': ['.codex'], 'gemini': [('.gemini/settings.json', 'file')],
                 'devin': ['.codeium/windsurf', '.config/devin', '.devin'], 'cursor': ['.cursor'],
                 'copilot': ['.copilot', 'Library/Application Support/Code', '.config/Code'],
                 'antigravity': ['.gemini/antigravity', '.gemini/antigravity-ide', '.gemini/antigravity-cli', '.gemini/config'],
                 'kiro': ['.kiro'], 'zed': ['.config/zed'], 'junie': ['.junie'], 'opencode': ['.config/opencode'],
                 'kilo': ['.config/kilo'], 'amp': ['.config/amp']}
        self.assertEqual(list(marks), ORDER)
        for agent, rels in marks.items():
            for rel in rels:
                with self.subTest(agent=agent, rel=rel):
                    shutil.rmtree(self.home)
                    os.makedirs(self.home)
                    self.mk(*(rel if isinstance(rel, tuple) else (rel,)))
                    self.assertEqual(self.found(), [agent])
        shutil.rmtree(self.home)
        os.makedirs(self.home)
        self.assertEqual(self.found(), [])

    def test_the_gemini_folder_alone_is_not_gemini_cli(self):
        self.mk('.gemini')
        self.assertEqual(self.found(), [])

    def test_a_variable_wins_over_the_default_folder(self):
        self.mk('.claude')
        self.assertEqual(self.found({'CLAUDE_CONFIG_DIR': os.path.join(self.root, 'nope')}), [])
        other = os.path.join(self.root, 'claude-cfg')
        os.makedirs(other)
        shutil.rmtree(os.path.join(self.home, '.claude'))
        for var, agent in (('CLAUDE_CONFIG_DIR', 'claude'), ('CODEX_HOME', 'codex'), ('COPILOT_HOME', 'copilot')):
            with self.subTest(var=var):
                self.assertEqual(self.found({var: other}), [agent])

    def test_rows_are_found_agents_in_order_then_those_with_our_record(self):
        self.mk('.junie')
        self.mk('.claude')
        ac.connect(self.space, 'kiro', C)
        rows = ac.agents(self.space, C, {'HOME': self.home})
        self.assertEqual([(r['id'], r['detected'], r['state']) for r in rows],
                         [('claude', True, 'missing'), ('junie', True, 'missing'), ('kiro', False, 'ok')])
        self.assertEqual(set(rows[0]), {'id', 'name', 'state', 'word_file', 'files', 'ours', 'detected'})

    def test_a_pointer_alone_does_not_list_an_agent(self):
        self.put('GEMINI.md', '@AGENTS.md\n')
        self.assertEqual(ac.agents(self.space, C, {'HOME': self.home}), [])


class States(Base):
    def test_missing_then_ok_and_connecting_again_writes_nothing(self):
        self.assertEqual(self.state('claude'), 'missing')
        ac.connect(self.space, 'claude', C)
        before = {rel: (self.get(rel), os.stat(self.p(rel)).st_mtime_ns) for rel in self.walk()}
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')
        self.assertEqual({rel: (self.get(rel), os.stat(self.p(rel)).st_mtime_ns) for rel in self.walk()}, before)

    def test_a_041_connection_is_old_and_connect_completes_it(self):
        agents_md.claude_connect(self.space)
        claude_hook.connect(self.space, PORT)
        self.assertEqual(self.state('claude'), 'old')
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')
        self.assertEqual(self.doc('.claude/settings.local.json'), golden()['claude']['.claude/settings.local.json'])

    def test_a_record_written_by_another_deai_version_for_this_canvas_is_old(self):
        ac.connect(self.space, 'antigravity', C)
        d = self.doc('.agents/mcp_config.json')
        del d['mcpServers']['deai']['tools']['publish']
        self.put('.agents/mcp_config.json', json.dumps(d))
        self.assertEqual(self.state('antigravity'), 'old')
        ac.connect(self.space, 'codex', C)
        d = self.doc('.codex/hooks.json')
        d['hooks']['SessionStart'][0]['hooks'][0]['timeout'] = 30
        self.put('.codex/hooks.json', json.dumps(d))
        self.assertEqual(self.state('codex'), 'old')

    def test_the_pointer_alone_is_missing_and_without_it_the_rest_is_old(self):
        agents_md.claude_connect(self.space)
        self.assertEqual(self.state('claude'), 'missing')
        ac.connect(self.space, 'claude', C)
        os.remove(self.p('CLAUDE.md'))
        self.assertEqual(self.state('claude'), 'old')

    def test_another_port_another_install_or_a_duplicate_is_stale(self):
        ac.connect(self.space, 'claude', ac.ctx(9999, DEAI, 'studio'))
        self.assertEqual(self.state('claude'), 'stale')
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'ok')
        self.assertNotIn(b'9999', self.get('.claude/settings.local.json'))
        ac.connect(self.space, 'kiro', ac.ctx(PORT, '/moved/deai', 'studio'))
        self.assertEqual(self.state('kiro'), 'stale')
        d = self.doc('.claude/settings.local.json')
        d['hooks']['SessionStart'].append(d['hooks']['SessionStart'][0])
        self.put('.claude/settings.local.json', json.dumps(d))
        self.assertEqual(self.state('claude'), 'stale')
        ac.connect(self.space, 'claude', C)
        self.assertEqual(len(self.doc('.claude/settings.local.json')['hooks']['SessionStart']), 1)

    def test_a_stale_record_wins_over_absent_ones(self):
        ac.connect(self.space, 'gemini', ac.ctx(9999, DEAI, 'studio'))
        d = self.doc('.gemini/settings.json')
        del d['mcpServers']
        self.put('.gemini/settings.json', json.dumps(d))
        self.assertEqual(self.state('gemini'), 'stale')

    def test_a_tracked_file_is_shared_and_never_changed(self):
        self.git_init()
        team = '{"mcpServers": {"figma": {"command": "figma"}}}'
        self.put('.mcp.json', team)
        self.commit('.mcp.json')
        self.assertEqual(self.state('claude'), 'missing')
        st = ac.connect(self.space, 'claude', C)
        self.assertEqual((st['state'], st['word_file']), ('shared', '.mcp.json'))
        self.assertEqual(self.get('.mcp.json'), team.encode())
        self.assertEqual(self.doc('.claude/settings.local.json'), golden()['claude']['.claude/settings.local.json'])
        self.assertEqual(ac.disconnect(self.space, 'claude', C)['state'], 'missing')
        self.assertEqual(self.get('.mcp.json'), team.encode())

    def test_a_tracked_pointer_still_gets_the_import_and_no_exclude_line(self):
        self.git_init()
        self.put('GEMINI.md', '# Team\n')
        self.commit('GEMINI.md')
        self.assertEqual(ac.connect(self.space, 'gemini', C)['state'], 'ok')
        self.assertEqual(self.get('GEMINI.md'), b'@AGENTS.md\n\n# Team\n')
        self.assertNotIn('/GEMINI.md', self.exclude_lines())

    def test_an_agent_whose_every_file_is_tracked_is_shared_and_connect_writes_nothing(self):
        self.git_init()
        self.put('.kiro/settings/mcp.json', '{}')
        self.commit('.kiro/settings/mcp.json')
        self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'shared')
        self.assertEqual(self.get('.kiro/settings/mcp.json'), b'{}')

    def test_when_git_does_not_answer_inside_a_repository_every_file_counts_as_tracked(self):
        self.git_init()
        for fail in (mock.Mock(side_effect=OSError('no git')), mock.Mock(return_value=mock.Mock(returncode=128, stdout=b''))):
            with self.subTest(fail=fail), mock.patch.object(ac.subprocess, 'run', fail):
                self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'shared')
                self.assertFalse(os.path.exists(self.p('.kiro')))

    def test_outside_any_repository_git_is_not_asked(self):
        with mock.patch.object(ac.subprocess, 'run', side_effect=AssertionError('git')):
            self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'ok')

    def test_elsewhere_only_for_claude_and_nothing_is_written(self):
        self.outer_repo()
        self.assertEqual(ac.connect(self.space, 'claude', C)['state'], 'elsewhere')
        self.assertEqual(self.walk(), [])
        self.assertEqual(ac.connect(self.space, 'codex', C)['state'], 'ok')

    def test_status_never_raises(self):
        with mock.patch.object(ac, '_results', side_effect=RuntimeError('boom')):
            self.assertEqual(self.state('kiro'), 'unreadable')


class Unreadable(Base):
    def check(self, agent, rel, data=None, setup=None, connect_first=False):
        if connect_first:
            ac.connect(self.space, agent, C)
        if setup:
            setup()
        else:
            self.put(rel, data)
        before = self.walk()
        st = ac.status(self.space, agent, C)
        self.assertEqual((st['state'], st['word_file']), ('unreadable', rel))
        with self.assertRaises(OSError):
            ac.connect(self.space, agent, C)
        self.assertEqual(self.walk(), before)
        return st

    def test_content_that_is_not_ours_to_merge(self):
        cases = [('kiro', '.kiro/settings/mcp.json', 'not json'), ('kiro', '.kiro/settings/mcp.json', '[]'),
                 ('kiro', '.kiro/settings/mcp.json', b'\xff\xfe'), ('kiro', '.kiro/settings/mcp.json', '{"a":1,"a":2}'),
                 ('kiro', '.kiro/settings/mcp.json', '{"a": 1e999}'), ('kiro', '.kiro/settings/mcp.json', '{"a": NaN}'),
                 ('kiro', '.kiro/settings/mcp.json', '{"mcpServers": []}'),
                 ('zed', '.zed/settings.json', '// Zed\n{"theme": "One"}'),
                 ('amp', '.amp/settings.json', '{"amp.mcpServers": {}, /* c */ "x": 1}'),
                 ('claude', '.claude/settings.local.json', '{"hooks": []}'),
                 ('claude', '.claude/settings.local.json', '{"hooks": {"SessionStart": {}}}'),
                 ('claude', '.claude/settings.local.json', '{"enabledMcpjsonServers": "deai"}'),
                 ('devin', '.devin/hooks.v1.json', '{"SessionStart": null}'),
                 ('opencode', '.opencode/opencode.json', '{"mcp": {"servers": 1}}'),
                 ('codex', '.codex/config.toml', 'a = ['),
                 ('codex', '.codex/config.toml', '[mcp_servers.deai]\ncommand = "mine"\n'),
                 ('codex', '.codex/config.toml', '# deai-mcp begin\n[mcp_servers.deai]\n'),
                 ('codex', '.codex/config.toml', b'\xff')]
        for agent, rel, data in cases:
            with self.subTest(agent=agent, data=data):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.check(agent, rel, data)

    def test_paths_that_are_not_plain_folders_and_files(self):
        def symlinked_file():
            os.makedirs(self.p('.kiro/settings'))
            with open(os.path.join(self.root, 'real.json'), 'w', encoding='utf-8') as fh:
                fh.write('{}')                                    # чистий JSON: нечитним його робить лише симлінк
            os.symlink(os.path.join(self.root, 'real.json'), self.p('.kiro/settings/mcp.json'))

        def symlinked_folder():
            os.makedirs(os.path.join(self.root, 'real-kiro'))
            os.symlink(os.path.join(self.root, 'real-kiro'), self.p('.kiro'))

        def file_instead_of_folder():
            self.put('.kiro', 'x')

        def folder_instead_of_file():
            os.makedirs(self.p('.kiro/settings/mcp.json'))

        def read_only():
            self.put('.kiro/settings/mcp.json', '{}')
            os.chmod(self.p('.kiro/settings/mcp.json'), 0o444)
        for setup in (symlinked_file, symlinked_folder, file_instead_of_folder, folder_instead_of_file, read_only):
            with self.subTest(setup=setup.__name__):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.check('kiro', '.kiro/settings/mcp.json', setup=setup)

    def test_a_symlinked_pointer_makes_the_agent_unreadable(self):
        self.put('AGENTS.md', '# x\n')
        os.symlink('AGENTS.md', self.p('CLAUDE.md'))
        st = ac.status(self.space, 'claude', C)
        self.assertEqual((st['state'], st['word_file']), ('unreadable', 'CLAUDE.md'))

    def test_without_tomllib_a_foreign_config_toml_is_unreadable_but_our_own_block_is_fine(self):
        with mock.patch.object(ac, '_tomllib', None):
            self.check('codex', '.codex/config.toml', 'model = "o5"\n')
            os.remove(self.p('.codex/config.toml'))
            self.assertEqual(ac.connect(self.space, 'codex', C)['state'], 'ok')
            other = ac.ctx(PORT, '/moved/deai', 'studio')
            self.put('.codex/config.toml', 'model = "o5"\n' + ac.toml_block(other) + '# theirs\n')
            self.assertEqual(self.state('codex'), 'stale')
            ac.connect(self.space, 'codex', C)
            self.assertEqual(self.get('.codex/config.toml').decode(), 'model = "o5"\n' + ac.toml_block(C) + '# theirs\n')


class Merge(Base):
    def roundtrip(self, agent, rel, theirs):
        """Чуже лишається після «Підключити», а «Відключити» повертає саме його (як обʼєкт)."""
        self.put(rel, json.dumps(theirs))
        self.assertEqual(ac.connect(self.space, agent, C)['state'], 'ok')
        self.assertEqual(ac.disconnect(self.space, agent, C)['state'], 'missing')
        self.assertEqual(self.doc(rel), theirs)

    def test_foreign_records_survive_connect_and_disconnect(self):
        foreign_hook = {'type': 'command', 'command': 'echo hi', 'timeout': 3}
        cases = [
            ('claude', '.claude/settings.local.json', {'permissions': {'allow': ['Bash']}, 'enabledMcpjsonServers': ['figma'],
                                                       'hooks': {'SessionStart': [{'matcher': 'startup', 'hooks': [foreign_hook]}],
                                                                 'Stop': [{'hooks': [foreign_hook]}]}}),
            ('claude', '.mcp.json', {'mcpServers': {'figma': {'command': 'figma'}}}),
            ('codex', '.codex/hooks.json', {'hooks': {'UserPromptSubmit': [{'hooks': [foreign_hook]}]}}),
            ('gemini', '.gemini/settings.json', {'theme': 'Dark', 'mcpServers': {'x': {'command': 'x'}}}),
            ('devin', '.devin/hooks.v1.json', {'PreToolUse': [{'hooks': [foreign_hook]}]}),
            ('cursor', '.cursor/hooks.json', {'version': 1, 'hooks': {'sessionStart': [{'command': 'mine.sh'}]}}),
            ('zed', '.zed/settings.json', {'theme': 'One Dark', 'context_servers': {'git': {'command': 'git-mcp'}}}),
            ('opencode', '.opencode/opencode.json', {'$schema': 'https://opencode.ai/config.json',
                                                     'mcp': {'servers': {'figma': {'type': 'local', 'command': ['figma']}}}}),
            ('kilo', '.kilo/kilo.json', {'mcp': {'other': {'type': 'remote'}}}),
            ('amp', '.amp/settings.json', {'amp.dangerouslyAllowAll': False}),
        ]
        for agent, rel, theirs in cases:
            with self.subTest(agent=agent, rel=rel):
                shutil.rmtree(self.space)
                os.makedirs(self.space)
                self.roundtrip(agent, rel, theirs)

    def test_a_group_that_mixes_ours_and_theirs_keeps_theirs_with_its_keys(self):
        theirs = {'type': 'command', 'command': 'echo hi'}
        mixed = {'matcher': 'startup', 'hooks': [theirs, {'type': 'command', 'command': cmd('claude', 'start', 9999)}]}
        self.put('.claude/settings.local.json', json.dumps({'hooks': {'SessionStart': [mixed]}}))
        ac.connect(self.space, 'claude', C)
        groups = self.doc('.claude/settings.local.json')['hooks']['SessionStart']
        self.assertEqual(groups[0], {'matcher': 'startup', 'hooks': [theirs]})
        self.assertEqual(groups[1], golden()['claude']['.claude/settings.local.json']['hooks']['SessionStart'][0])

    def test_the_mark_must_end_the_command(self):
        theirs = {'type': 'command', 'command': 'echo "# deai-state" && run'}
        self.put('.gemini/settings.json', json.dumps({'hooks': {'SessionStart': [{'hooks': [theirs]}]}}))
        self.assertEqual(self.state('gemini'), 'missing')
        ac.connect(self.space, 'gemini', C)
        ac.disconnect(self.space, 'gemini', C)
        self.assertEqual(self.doc('.gemini/settings.json'), {'hooks': {'SessionStart': [{'hooks': [theirs]}]}})

    def test_kilo_writes_the_root_file_when_the_team_has_one(self):
        self.put('kilo.json', '{"model": "x"}')
        st = ac.connect(self.space, 'kilo', C)
        self.assertEqual(st['files'], ['kilo.json'])
        self.assertEqual(self.doc('kilo.json')['mcp']['deai']['type'], 'local')
        self.assertFalse(os.path.exists(self.p('.kilo')))

    def test_opencode_jsonc_is_merged_only_when_it_is_plain_json(self):
        self.put('.opencode/opencode.jsonc', '{"mcp": {}}')
        self.assertEqual(ac.connect(self.space, 'opencode', C)['files'], ['.opencode/opencode.jsonc'])
        self.assertFalse(os.path.exists(self.p('.opencode/opencode.json')))
        self.put('.opencode/opencode.jsonc', '{\n  // c\n}')
        self.assertEqual(self.state('opencode'), 'unreadable')

    def test_the_mode_of_an_existing_file_is_kept_and_a_new_one_follows_the_umask(self):
        self.put('.mcp.json', '{}')
        os.chmod(self.p('.mcp.json'), 0o600)
        old = os.umask(0o027)
        try:
            ac.connect(self.space, 'claude', C)
        finally:
            os.umask(old)
        self.assertEqual(stat.S_IMODE(os.stat(self.p('.mcp.json')).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(self.p('.claude/settings.local.json')).st_mode), 0o640)

    def racing(self, rel, mutate):
        real = ac._read_raw
        done = []

        def wrapper(space_dir, r):
            d = os.path.dirname(self.p(rel))
            if r == rel and not done and os.path.isdir(d) and any(n.endswith('.tmp') for n in os.listdir(d)):
                done.append(1)
                mutate()
            return real(space_dir, r)
        return mock.patch.object(ac, '_read_raw', wrapper)

    def test_a_change_between_read_and_replace_is_refused_and_leaves_their_file(self):
        self.put('.kiro/settings/mcp.json', '{"a": 1}')
        with self.racing('.kiro/settings/mcp.json', lambda: self.put('.kiro/settings/mcp.json', '{"a": 2}')):
            with self.assertRaises(ValueError) as cm:
                ac.connect(self.space, 'kiro', C)
        self.assertEqual(str(cm.exception), 'changed')
        self.assertEqual(self.get('.kiro/settings/mcp.json'), b'{"a": 2}')
        self.assertEqual([n for n in os.listdir(self.p('.kiro/settings')) if n.endswith('.tmp')], [])

    def test_a_file_that_appears_meanwhile_is_not_overwritten(self):
        with self.racing('.kiro/settings/mcp.json', lambda: self.put('.kiro/settings/mcp.json', '{"theirs": true}')):
            with self.assertRaises(ValueError):
                ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.get('.kiro/settings/mcp.json'), b'{"theirs": true}')

    def test_a_change_before_removal_is_refused(self):
        ac.connect(self.space, 'kiro', C)
        real = ac._read_raw
        calls = []

        def wrapper(space_dir, rel):
            calls.append(rel)
            if len(calls) == 2:
                self.put(rel, '{"mcpServers": {"deai": {}}, "x": 1}')
            return real(space_dir, rel)
        with mock.patch.object(ac, '_read_raw', wrapper), self.assertRaises(ValueError):
            ac.disconnect(self.space, 'kiro', C)
        self.assertTrue(os.path.exists(self.p('.kiro/settings/mcp.json')))


class Toml(Base):
    def setUp(self):
        super().setUp()
        if ac._tomllib is None:
            self.skipTest('tomllib: Python ≥ 3.11')

    def test_the_block_goes_after_their_text_and_leaves_byte_for_byte(self):
        for theirs in ('model = "o5"\n', 'model = "o5"', '# only a comment\n\n[profiles.x]\nmodel = "y"\n',
                       '\n# top\nmodel = "o5"\n\n\n'):
            with self.subTest(theirs=theirs):
                self.put('.codex/config.toml', theirs)
                self.assertEqual(self.state('codex'), 'missing')
                ac.connect(self.space, 'codex', C)
                got = self.get('.codex/config.toml').decode()
                self.assertEqual(got, theirs + ('' if theirs.endswith('\n') else '\n') + ac.toml_block(C))
                ac.disconnect(self.space, 'codex', C)
                self.assertEqual(self.get('.codex/config.toml').decode(), theirs if theirs.endswith('\n') else theirs + '\n')

    def test_a_block_in_the_middle_is_replaced_in_place_and_removed_exactly(self):
        theirs_a, theirs_b = 'a = 1\n', '[x]\nb = 2\n'
        self.put('.codex/config.toml', theirs_a + ac.toml_block(ac.ctx(9999, '/old', 'studio')) + theirs_b)
        self.assertEqual(self.state('codex'), 'stale')
        ac.connect(self.space, 'codex', C)
        self.assertEqual(self.get('.codex/config.toml').decode(), theirs_a + ac.toml_block(C) + theirs_b)
        ac.disconnect(self.space, 'codex', C)
        self.assertEqual(self.get('.codex/config.toml').decode(), theirs_a + theirs_b)

    def test_two_blocks_are_stale_and_connect_leaves_one(self):
        self.put('.codex/config.toml', ac.toml_block(C) + 'a = 1\n' + ac.toml_block(C).replace('deai]', 'deai2]'))
        self.assertEqual(self.state('codex'), 'stale')
        ac.connect(self.space, 'codex', C)
        self.assertEqual(self.get('.codex/config.toml').decode(), ac.toml_block(C) + 'a = 1\n')

    def test_a_file_with_only_our_block_is_deleted_on_disconnect_with_its_exclude_line(self):
        self.git_init()
        ac.connect(self.space, 'codex', C)
        ac.disconnect(self.space, 'codex', C)
        self.assertFalse(os.path.exists(self.p('.codex/config.toml')))
        self.assertEqual(self.exclude_lines(), [])


class Disconnect(Base):
    def test_ours_goes_pointers_and_theirs_stay(self):
        self.git_init()
        for agent in ORDER:
            ac.connect(self.space, agent, C)
        for agent in ORDER:
            with self.subTest(agent=agent):
                self.assertEqual(ac.disconnect(self.space, agent, C)['state'], 'missing')
        self.assertEqual(self.walk(), ['CLAUDE.md', 'GEMINI.md'])
        self.assertEqual(self.get('CLAUDE.md'), b'@AGENTS.md\n')
        self.assertEqual(self.exclude_lines(), [])

    def test_nothing_to_remove_writes_nothing(self):
        self.put('.mcp.json', '{"mcpServers": {"figma": {}}}')
        mtime = os.stat(self.p('.mcp.json')).st_mtime_ns
        ac.disconnect(self.space, 'claude', C)
        self.assertEqual(os.stat(self.p('.mcp.json')).st_mtime_ns, mtime)

    def test_a_file_that_existed_before_is_kept_and_has_no_exclude_line(self):
        self.git_init()
        self.put('.cursor/hooks.json', '{"version": 1}')
        ac.connect(self.space, 'cursor', C)
        self.assertNotIn('/.cursor/hooks.json', self.exclude_lines())
        ac.disconnect(self.space, 'cursor', C)
        self.assertFalse(os.path.exists(self.p('.cursor/hooks.json')))   # лишився тільки `version: 1` — порожній для Cursor

    def test_only_our_exclude_line_goes(self):
        self.git_init()
        with open(os.path.join(self.space, '.git', 'info', 'exclude'), 'a', encoding='utf-8') as fh:
            fh.write('/mine.txt\n')
        ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.exclude_lines(), ['/mine.txt', '/.kiro/settings/mcp.json'])
        ac.disconnect(self.space, 'kiro', C)
        self.assertEqual(self.exclude_lines(), ['/mine.txt'])

    def test_an_unreadable_file_is_left_and_the_rest_is_removed(self):
        ac.connect(self.space, 'claude', C)
        self.put('.mcp.json', '// mine\n{}')
        self.assertTrue(ac.status(self.space, 'claude', C)['ours'])
        st = ac.disconnect(self.space, 'claude', C)
        self.assertEqual((st['state'], st['ours']), ('unreadable', False))
        self.assertEqual(self.get('.mcp.json'), b'// mine\n{}')
        self.assertFalse(os.path.exists(self.p('.claude/settings.local.json')))

    def test_elsewhere_still_removes_ours(self):
        ac.connect(self.space, 'claude', C)
        self.outer_repo()
        st = ac.status(self.space, 'claude', C)
        self.assertEqual((st['state'], st['ours']), ('elsewhere', True))
        self.assertFalse(ac.disconnect(self.space, 'claude', C)['ours'])


class Exclude(Base):
    def test_a_created_file_adds_its_line_once_after_their_text(self):
        self.git_init()
        path = os.path.join(self.space, '.git', 'info', 'exclude')
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write('/mine')
        ac.connect(self.space, 'kiro', C)
        ac._exclude(self.space, '.kiro/settings/mcp.json')
        with open(path, encoding='utf-8') as fh:
            self.assertEqual(fh.read(), '/mine\n/.kiro/settings/mcp.json\n')

    def test_a_git_file_or_no_git_gets_no_exclude(self):
        self.put('.git', 'gitdir: /elsewhere\n')
        with mock.patch.object(ac, '_tracked', return_value=set()):
            ac.connect(self.space, 'kiro', C)
        self.assertEqual(self.get('.git'), b'gitdir: /elsewhere\n')

    def test_a_symlinked_git_folder_is_not_written_through(self):
        real = os.path.join(self.root, 'real-git')
        os.makedirs(os.path.join(real, 'info'))
        os.symlink(real, os.path.join(self.space, '.git'))
        with mock.patch.object(ac, '_tracked', return_value=set()):
            self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'ok')
        self.assertEqual(os.listdir(os.path.join(real, 'info')), [])

    def test_an_unwritable_exclude_does_not_fail_the_connect(self):
        self.git_init()
        path = os.path.join(self.space, '.git', 'info', 'exclude')
        os.remove(path)
        os.makedirs(path)                                         # тека замість файла: дописати не вийде
        self.assertEqual(ac.connect(self.space, 'kiro', C)['state'], 'ok')


class Upgrade(Base):
    def test_only_old_agents_are_completed(self):
        agents_md.claude_connect(self.space)
        claude_hook.connect(self.space, PORT)                     # 0.41: old
        ac.connect(self.space, 'kiro', ac.ctx(9999, '/moved', 'studio'))   # stale
        self.put('.zed/settings.json', '// c\n{}')               # unreadable
        log = []
        self.assertEqual(ac.upgrade(self.space, C, log.append), ['claude'])
        self.assertEqual(self.state('claude'), 'ok')
        self.assertEqual(self.state('kiro'), 'stale')
        self.assertEqual(self.state('codex'), 'missing')
        self.assertEqual(log, [])

    def test_records_for_another_port_are_not_old(self):
        claude_hook.connect(self.space, PORT)
        self.assertEqual(ac.upgrade(self.space, ac.ctx(PORT + 1, DEAI, 'studio'), [].append), [])
        self.assertEqual(self.state('claude'), 'old')

    def test_one_failing_agent_does_not_stop_the_others(self):
        claude_hook.connect(self.space, PORT)
        ac.connect(self.space, 'codex', C)
        os.remove(self.p('.codex/config.toml'))
        log = []
        real = ac.connect

        def boom(space_dir, agent_id, c):
            if agent_id == 'claude':
                raise ValueError('changed')
            return real(space_dir, agent_id, c)
        with mock.patch.object(ac, 'connect', boom):
            self.assertEqual(ac.upgrade(self.space, C, log.append), ['codex'])
        self.assertEqual(log, ['agents: claude not upgraded in studio: ValueError'])

    def test_every_space_of_the_registry(self):
        other = os.path.join(self.root, 'other')
        os.makedirs(other)
        claude_hook.connect(self.space, PORT)
        claude_hook.connect(other, PORT)
        reg = {'spaces': [{'id': 'studio', 'path': self.space}, {'id': 'bad id', 'path': other},
                          {'id': 'gone', 'path': os.path.join(self.root, 'gone')}, {'id': 'other', 'path': other}]}
        log = []
        with mock.patch.object(ac.spaces, 'layer_on', return_value=True), \
                mock.patch.object(ac.spaces, 'read_registry', return_value=reg):
            self.assertEqual(ac.upgrade_spaces(PORT, DEAI, log=log.append), {'studio': ['claude'], 'other': ['claude']})
        self.assertEqual(log, ["agents: skipped 'bad id': ValueError", 'agents: upgraded studio: claude, other: claude'])
        with open(os.path.join(other, '.claude', 'settings.local.json'), encoding='utf-8') as fh:
            self.assertIn('/api/agent-state/claude/start/other ', fh.read())

    def test_no_layer_or_a_broken_registry_writes_nothing(self):
        claude_hook.connect(self.space, PORT)
        with mock.patch.object(ac.spaces, 'layer_on', return_value=False):
            self.assertEqual(ac.upgrade_spaces(PORT, DEAI, log=[].append), {})
        log = []
        with mock.patch.object(ac.spaces, 'layer_on', return_value=True), \
                mock.patch.object(ac.spaces, 'read_registry', side_effect=OSError('x')):
            self.assertEqual(ac.upgrade_spaces(PORT, DEAI, log=log.append), {})
        self.assertEqual(log, ['agents: registry unreadable: OSError'])
        self.assertEqual(self.state('claude'), 'old')


if __name__ == '__main__':
    unittest.main()
````

- [ ] **Step 2: Запустити — падає**

  ```bash
  T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p 'test_agent_clients.py'
  ```

  Очікується: `ModuleNotFoundError: No module named 'agent_clients'` (`FAILED (errors=1)`).

- [ ] **Step 3: `agents_md` — той самий вказівник для `GEMINI.md`.** Функції `_claude_path`, `_claude_read`, `claude_status`, `claude_ensure`, `claude_connect` беруть `name` (типово `CLAUDE_NAME`); `GEMINI_NAME = 'GEMINI.md'`. Поводження з `CLAUDE.md` не змінюється.

Знайти (`app/agents_md.py`, на `bc2d34c` — рядок 206):

````python

CLAUDE_NAME = 'CLAUDE.md'
_IMPORT_RE = re.compile(r'^[ \t]*@(?:\./)?AGENTS\.md[ \t]*\r?$', re.M)
_IMPORT_LINE = '@AGENTS.md\n'


def _claude_path(space_dir):
    return os.path.join(space_dir, CLAUDE_NAME)


def _claude_read(space_dir):
    """Текст CLAUDE.md чи `None` (файла нема). Симлінк, не-звичайний файл, відмова читання — `OSError` (як `_read`)."""
    p = _claude_path(space_dir)
    if os.path.islink(p) or (os.path.lexists(p) and not os.path.isfile(p)):
        raise OSError(f'{CLAUDE_NAME}: not a regular file')
    try:
        with open(p, **_ENC) as f:
````

Замінити на:

````python

CLAUDE_NAME = 'CLAUDE.md'
#: Вказівник Gemini CLI (план В підключення агентів): той самий рядок `@AGENTS.md`, ті самі правила, що для CLAUDE.md.
GEMINI_NAME = 'GEMINI.md'
_IMPORT_RE = re.compile(r'^[ \t]*@(?:\./)?AGENTS\.md[ \t]*\r?$', re.M)
_IMPORT_LINE = '@AGENTS.md\n'


def _claude_path(space_dir, name=CLAUDE_NAME):
    return os.path.join(space_dir, name)


def _claude_read(space_dir, name=CLAUDE_NAME):
    """Текст CLAUDE.md (`name` — GEMINI.md) чи `None` (файла нема). Симлінк, не-звичайний файл, відмова читання — `OSError` (як `_read`)."""
    p = _claude_path(space_dir, name)
    if os.path.islink(p) or (os.path.lexists(p) and not os.path.isfile(p)):
        raise OSError(f'{name}: not a regular file')
    try:
        with open(p, **_ENC) as f:
````

Знайти (`app/agents_md.py`, на `bc2d34c` — рядок 226):

````python


def claude_status(space_dir):
    """`{state, path}`: `ok` (є рядок `@AGENTS.md` чи `@./AGENTS.md`), `missing`, `no-import`, `unreadable`. Не кидає."""
    p = _claude_path(space_dir)
    try:
        text = _claude_read(space_dir)
    except (OSError, ValueError):
        return {'state': 'unreadable', 'path': p}
````

Замінити на:

````python


def claude_status(space_dir, name=CLAUDE_NAME):
    """`{state, path}`: `ok` (є рядок `@AGENTS.md` чи `@./AGENTS.md`), `missing`, `no-import`, `unreadable`. Не кидає. `name` — файл-вказівник
    (`GEMINI_NAME` — Gemini CLI)."""
    p = _claude_path(space_dir, name)
    try:
        text = _claude_read(space_dir, name)
    except (OSError, ValueError):
        return {'state': 'unreadable', 'path': p}
````

Знайти (`app/agents_md.py`, на `bc2d34c` — рядок 238):

````python


def claude_ensure(space_dir):
    """Новий простір і «Створити» AGENTS.md: CLAUDE.md з `@AGENTS.md` ЛИШЕ коли його нема (`O_EXCL`); наявний не чіпаємо.
    `True` — створено."""
    try:
        with open(_claude_path(space_dir), 'x', **_ENC) as f:
            f.write(_IMPORT_LINE)
        return True
````

Замінити на:

````python


def claude_ensure(space_dir, name=CLAUDE_NAME):
    """Новий простір і «Створити» AGENTS.md: CLAUDE.md з `@AGENTS.md` ЛИШЕ коли його нема (`O_EXCL`); наявний не чіпаємо.
    `True` — створено."""
    try:
        with open(_claude_path(space_dir, name), 'x', **_ENC) as f:
            f.write(_IMPORT_LINE)
        return True
````

Знайти (`app/agents_md.py`, на `bc2d34c` — рядок 249):

````python


def claude_connect(space_dir):
    """«Підключити»: нема файла — створити з `@AGENTS.md`; є без імпорту — дописати `@AGENTS.md` і порожній рядок НА ПОЧАТОК
    (решта байт у байт, права ті самі, запис атомарний); уже підключено — нічого. Нечитний — `OSError`; файл змінили між читанням
    і заміною — `ValueError('changed')`. Повертає `claude_status` після запису."""
    text = _claude_read(space_dir)
    if text is None:
        if not claude_ensure(space_dir):
            raise ValueError('changed')          # файл зʼявився між читанням і створенням
        return claude_status(space_dir)
    if _IMPORT_RE.search(text):
        return claude_status(space_dir)
    path = _claude_path(space_dir)
    mode = os.stat(path).st_mode & 0o777
    tmp = tempfile.NamedTemporaryFile('w', dir=space_dir, prefix='.CLAUDE.', suffix='.tmp', delete=False, **_ENC)
    try:
        with tmp:
````

Замінити на:

````python


def claude_connect(space_dir, name=CLAUDE_NAME):
    """«Підключити»: нема файла — створити з `@AGENTS.md`; є без імпорту — дописати `@AGENTS.md` і порожній рядок НА ПОЧАТОК
    (решта байт у байт, права ті самі, запис атомарний); уже підключено — нічого. Нечитний — `OSError`; файл змінили між читанням
    і заміною — `ValueError('changed')`. Повертає `claude_status` після запису."""
    text = _claude_read(space_dir, name)
    if text is None:
        if not claude_ensure(space_dir, name):
            raise ValueError('changed')          # файл зʼявився між читанням і створенням
        return claude_status(space_dir, name)
    if _IMPORT_RE.search(text):
        return claude_status(space_dir, name)
    path = _claude_path(space_dir, name)
    mode = os.stat(path).st_mode & 0o777
    tmp = tempfile.NamedTemporaryFile('w', dir=space_dir, prefix=f'.{name.split(".")[0]}.', suffix='.tmp', delete=False, **_ENC)
    try:
        with tmp:
````

Знайти (`app/agents_md.py`, на `bc2d34c` — рядок 269):

````python
            os.fsync(tmp.fileno())
        os.chmod(tmp.name, mode)
        if _claude_read(space_dir) != text:      # чужу правку не губимо
            raise ValueError('changed')
        os.replace(tmp.name, path)
````

Замінити на:

````python
            os.fsync(tmp.fileno())
        os.chmod(tmp.name, mode)
        if _claude_read(space_dir, name) != text:      # чужу правку не губимо
            raise ValueError('changed')
        os.replace(tmp.name, path)
````

Знайти (`app/agents_md.py`, на `bc2d34c` — рядок 278):

````python
            pass
        raise
    return claude_status(space_dir)
````

Замінити на:

````python
            pass
        raise
    return claude_status(space_dir, name)
````

- [ ] **Step 4: Підробка читача в `test_claude_md.py` бере ту саму назву.** Після кроку 3 `claude_connect` кличе `_claude_read(space_dir, name)`, а підробка `racing(d)` назви не приймає:

  ```bash
  T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p 'test_claude_md.py'
  ```

  Очікується: `FAILED (errors=1)` у `test_connect_detects_a_change_between_read_and_replace`: `TypeError: … racing() takes 1 positional argument but 2 were given`. Заміна:

Знайти (`tests/test_claude_md.py`, на `bc2d34c` — рядок 102):

````python
        calls = []

        def racing(d):
            calls.append(1)
            if len(calls) == 2:                 # друге читання — звірка перед заміною
                with open(self.f, 'ab') as fh:
                    fh.write(b'other\n')
            return real(d)

        with mock.patch.object(agents_md, '_claude_read', racing):
````

Замінити на:

````python
        calls = []

        def racing(d, name=agents_md.CLAUDE_NAME):      # план В: той самий читач і для GEMINI.md (`name`)
            calls.append(1)
            if len(calls) == 2:                 # друге читання — звірка перед заміною
                with open(self.f, 'ab') as fh:
                    fh.write(b'other\n')
            return real(d, name)

        with mock.patch.object(agents_md, '_claude_read', racing):
````

- [ ] **Step 5: Створити модуль**

`app/agent_clients.py`:

````python
"""Підключення агентів (план В): «Підключити» в рядку клієнта пише в теку простору ОДИН пакет — усе, що цей клієнт приймає:
стан канваса (хуки, де клієнт їх має), інструменти Deai (сервер MCP `deai`) і файл-вказівник (`CLAUDE.md`, `GEMINI.md`).

`AGENTS` — тринадцять клієнтів у порядку рядків Налаштувань: назва, ознака встановлення (лише `stat` теки користувача клієнта),
файли й записи. Формати — `docs/superpowers/specs/2026-12-04-agent-clients-research.md` і звірка з документацією 04.12.2026.

Правила запису (спека «Що пише Підключити»):
- лише тека простору; глобальних файлів клієнтів (`~/.claude`, `~/.codex`, `~/.gemini`, …) не пишемо ніколи;
- злиття: у файлі змінюються лише НАШІ записи — команда хука з міткою `# deai-state` (`# deai-autosync` — Stop-хук 0.41),
  ключ `deai` серверів MCP, `deai` у `enabledMcpjsonServers`, позначений блок TOML, наші файли цілком (`.cursor/deai-state.sh`,
  `.github/hooks/deai.json`); чуже лишається;
- запис атомарний; перед заміною файл читається ще раз, і чужа зміна — `ValueError('changed')`. Нечитне — `OSError`, такий
  файл не чіпаємо: симлінк чи не-тека на шляху, симлінк чи не-звичайний файл, без права запису, не UTF-8, не JSON (JSON з
  коментарями теж), повтор ключа, значення, яке не перезаписати без втрат, не той тип на шляху запису, TOML без нашого блоку,
  якого `tomllib` не розбирає (чи `tomllib` нема: Python < 3.11);
- файл, який створили ми, — у `.git/info/exclude` теки простору (у ньому порт і шлях установки Deai); «Відключити», що прибрало
  файл, прибирає й рядок;
- файл, який відстежує git (спільний файл команди), не змінюємо: агент `shared`, решту його файлів пишемо. Виняток — `CLAUDE.md`
  і `GEMINI.md` (`agents_md.claude_connect`): у них нема шляхів і портів.

Стани агента: `ok`, `missing`, `old` (частина наших записів, усі для цього канваса; оновлюється сам на старті), `stale` (запис
для іншого порту чи іншої установки, або дублікати), `shared`, `unreadable`, `elsewhere` (лише Claude Code: тека простору
всередині іншого git-репозиторію). Windows на справжній машині не перевірено (команди хуків — синтаксис sh).
"""
import json
import os
import subprocess
import sys
import uuid
from collections import namedtuple

import agents_md
import claude_hook
import mcp_tools
import spaces

try:
    import tomllib as _tomllib            # Python ≥ 3.11; шов тестів: `None` — як на Python 3.9
except ImportError:                       # pragma: no cover — залежить від інтерпретатора
    _tomllib = None

STATE_MARK = '# deai-state'
SERVER = 'deai'
PYTHON = 'python3'
#: Тайм-аут хука стану, секунди (Gemini CLI — мілісекунди: `GEMINI_TIMEOUT`). Команда сама обривається за 2 с.
HOOK_TIMEOUT = 5
GEMINI_TIMEOUT = 5000
#: Тайм-аут Stop-хука автосинку — той самий, що 0.41 (`claude_hook._add`): запис 0.41 лишається `ok`.
AUTOSYNC_TIMEOUT = 10
TOML_BEGIN = '# deai-mcp begin'
TOML_END = '# deai-mcp end'
CURSOR_SCRIPT = '.cursor/deai-state.sh'
GIT_TIMEOUT = 5
#: Назви інструментів сервера `deai`: Antigravity тримає описи лише інструментів, названих у `tools` (шаблону «всі» нема).
TOOL_NAMES = tuple(spec[0] for spec in mcp_tools.SPECS)

Ctx = namedtuple('Ctx', 'port deai space')
Agent = namedtuple('Agent', 'id name detect files')
File = namedtuple('File', 'rel kind records base alts body executable')


def ctx(port, deai, space):
    """Перевірені дані записів: порт канваса (у команди хуків), абсолютна тека установки Deai (шлях сервера MCP) і id простору
    (у адресу хука й аргументи сервера). У shell-рядок потрапляють лише ціле й id за `spaces.SPACE_ID_RE`; інше — `ValueError`."""
    if isinstance(port, bool) or not isinstance(port, int) or not 0 < port < 65536:
        raise ValueError('port')
    if not isinstance(deai, str) or not os.path.isabs(deai):
        raise ValueError('deai')
    if not isinstance(space, str) or not spaces.SPACE_ID_RE.fullmatch(space):
        raise ValueError('space')
    return Ctx(port, deai, space)


def script(c):
    return os.path.join(c.deai, 'bin', 'deai-mcp.py')


def server_args(c):
    return [script(c), '--space', c.space]


def state_url(c):
    """Початок адреси хуків стану ЦЬОГО канваса: запис, що її містить, — «для цього порту»."""
    return f'http://127.0.0.1:{c.port}/'


def state_command(c, client, event):
    """Команда хука стану (спека «Команди хуків»): `-f` — тіло помилки не йде в контекст; канвас вимкнено — нічого; `|| true` — хук
    ніколи не блокує запит. Мітка — наприкінці: за нею запис наш."""
    return ('curl -sf --noproxy 127.0.0.1 --max-time 2 -X POST -H Content-Type:application/json --data-binary @- '
            f'{state_url(c)}api/agent-state/{client}/{event}/{c.space} || true {STATE_MARK}')


# ── записи всередині JSON ─────────────────────────────────────────────────────────────────────────────────────────


def _node(doc, path, make=False):
    """Обʼєкт за шляхом ключів (`()` — сам `doc`); нема — `None` (з `make` — створити). Не обʼєкт на шляху — `OSError`: туди не
    пишемо й не читаємо наших записів."""
    cur = doc
    for k in path:
        if k not in cur:
            if not make:
                return None
            cur[k] = {}
        cur = cur[k]
        if not isinstance(cur, dict):
            raise OSError(f'{k}: not an object')
    return cur


def _prune(doc, path):
    """Прибрати порожні обʼєкти шляху знизу вгору (їх спорожнили ми: кличеться лише після нашого видалення)."""
    for i in range(len(path), 0, -1):
        parent = _node(doc, path[:i - 1])
        if parent is None or parent.get(path[i - 1]) != {}:
            return
        del parent[path[i - 1]]


def _marked(mark):
    return lambda e: isinstance(e, dict) and isinstance(e.get('command'), str) and e['command'].rstrip().endswith(mark)


class _Hook:
    """Наш запис у списку події `event` обʼєкта за шляхом `path` (`()` — корінь файла, як `.devin/hooks.v1.json`). `grouped` —
    список груп `{"hooks": [запис, …]}` (Claude Code, Codex, Gemini CLI, Devin); інакше записи лежать прямо в списку (Cursor).
    Наш — за `ours` (типово — мітка наприкінці команди). Група, що мішає наш і чужий запис, лишається з чужим."""

    def __init__(self, path, event, entry, *, grouped=True, mark=STATE_MARK, ours=None, by_port=True):
        self.path, self.event, self.entry, self.grouped = path, event, entry, grouped
        self.ours = ours or _marked(mark)
        self.by_port = by_port

    def check(self, doc):
        node = _node(doc, self.path)
        if node is not None and self.event in node and not isinstance(node[self.event], list):
            raise OSError(f'{self.event}: not a list')

    def found(self, doc):
        node = _node(doc, self.path)
        out = []
        for g in (node or {}).get(self.event) or []:
            if not self.grouped:
                out += [g] if self.ours(g) else []
            elif isinstance(g, dict) and isinstance(g.get('hooks'), list):
                out += [h for h in g['hooks'] if self.ours(h)]
        return out

    def want(self, c):
        return self.entry(c)

    def needle(self, c):
        return state_url(c) if self.by_port else None

    def _strip(self, items):
        kept, removed = [], 0
        for g in items:
            if not self.grouped:
                if self.ours(g):
                    removed += 1
                else:
                    kept.append(g)
            elif isinstance(g, dict) and isinstance(g.get('hooks'), list) and any(self.ours(h) for h in g['hooks']):
                rest = [h for h in g['hooks'] if not self.ours(h)]
                removed += len(g['hooks']) - len(rest)
                if rest:
                    kept.append({**g, 'hooks': rest})
            else:
                kept.append(g)
        return kept, removed

    def put(self, doc, c):
        node = _node(doc, self.path, make=True)
        kept, _ = self._strip(node.get(self.event) or [])
        kept.append({'hooks': [self.entry(c)]} if self.grouped else self.entry(c))
        node[self.event] = kept

    def drop(self, doc):
        node = _node(doc, self.path)
        if node is None or not isinstance(node.get(self.event), list):
            return 0
        kept, removed = self._strip(node[self.event])
        if removed:
            if kept:
                node[self.event] = kept
            else:
                del node[self.event]
                _prune(doc, self.path)
        return removed


class _Server:
    """Сервер MCP `deai` у обʼєкті серверів за шляхом `path` (`mcpServers`, `context_servers`, `mcp.servers`, …). Ключ `deai` —
    наш: інших ознак нема."""

    def __init__(self, path, value):
        self.path, self.value = path, value

    def check(self, doc):
        _node(doc, self.path)

    def found(self, doc):
        node = _node(doc, self.path)
        return [node[SERVER]] if node is not None and SERVER in node else []

    def want(self, c):
        return self.value(c)

    def needle(self, c):
        return script(c)

    def put(self, doc, c):
        _node(doc, self.path, make=True)[SERVER] = self.value(c)      # той самий ключ — те саме місце в обʼєкті

    def drop(self, doc):
        node = _node(doc, self.path)
        if node is None or SERVER not in node:
            return 0
        del node[SERVER]
        _prune(doc, self.path)
        return 1


class _Item:
    """`deai` у списку `path[-1]` (`enabledMcpjsonServers` Claude Code: схвалення сервера з `.mcp.json` без запитання)."""

    def __init__(self, path, item):
        self.path, self.item = path, item

    def check(self, doc):
        node = _node(doc, self.path[:-1])
        if node is not None and self.path[-1] in node and not isinstance(node[self.path[-1]], list):
            raise OSError(f'{self.path[-1]}: not a list')

    def found(self, doc):
        node = _node(doc, self.path[:-1])
        return [x for x in (node or {}).get(self.path[-1]) or [] if x == self.item]

    def want(self, c):
        return self.item

    def needle(self, c):
        return None

    def put(self, doc, c):
        node = _node(doc, self.path[:-1], make=True)
        items = node.get(self.path[-1]) or []
        if items.count(self.item) != 1:
            node[self.path[-1]] = [x for x in items if x != self.item] + [self.item]

    def drop(self, doc):
        node = _node(doc, self.path[:-1])
        items = (node or {}).get(self.path[-1])
        if not isinstance(items, list) or self.item not in items:
            return 0
        kept = [x for x in items if x != self.item]
        if kept:
            node[self.path[-1]] = kept
        else:
            del node[self.path[-1]]
            _prune(doc, self.path[:-1])
        return len(items) - len(kept)


def _strings(v):
    if isinstance(v, str):
        yield v
    elif isinstance(v, dict):
        for x in v.values():
            yield from _strings(x)
    elif isinstance(v, list):
        for x in v:
            yield from _strings(x)


def _result(found, want, needle):
    """Стан одного запису: `absent`; `ok` (рівно один і такий, як пише цей канвас); `old` (рівно один, для цього канваса —
    містить його адресу чи шлях установки, — але написаний іншою версією Deai); `stale` (для іншого порту чи установки, дублікати)."""
    if not found:
        return 'absent'
    if len(found) == 1 and found[0] == want:
        return 'ok'
    if len(found) == 1 and (needle is None or any(needle in s for s in _strings(found[0]))):
        return 'old'
    return 'stale'


# ── таблиця агентів ───────────────────────────────────────────────────────────────────────────────────────────────


def _autosync(c):
    return {'type': 'command', 'timeout': AUTOSYNC_TIMEOUT, 'command': claude_hook.command(c.port)}


def _state(client, event, timeout=HOOK_TIMEOUT, sh=False):
    def entry(c):
        command = state_command(c, client, event)
        if sh:            # Devin: його приклади запускають команду через `sh -c '…'`; мітка — після лапок, остання
            command = f"sh -c '{command[:-len(STATE_MARK)].rstrip()}' {STATE_MARK}"
        return {'type': 'command', 'command': command, 'timeout': timeout}
    return entry


def _stdio(**extra):
    return lambda c: {'command': PYTHON, 'args': server_args(c), **extra}


def _typed(kind, **extra):
    return lambda c: {'type': kind, 'command': PYTHON, 'args': server_args(c), **extra}


def _local_array(**extra):
    return lambda c: {'type': 'local', 'command': [PYTHON, *server_args(c)], **extra}


def _antigravity(c):
    return {'command': PYTHON, 'args': server_args(c), 'tools': {name: {'eager': True} for name in TOOL_NAMES}}


def _cursor_entry(c):
    return {'command': CURSOR_SCRIPT, 'timeout': HOOK_TIMEOUT}


def _cursor_script(c):
    return ('#!/bin/sh\n'
            '# Deai: canvas state for this agent at the start of a session (Settings → AGENTS.md → Cursor).\n'
            f'{state_command(c, "cursor", "start")}\n')


def _copilot_hooks(c):
    doc = {'version': 1, 'hooks': {'sessionStart': [
        {'type': 'command', 'bash': state_command(c, 'copilot', 'start'), 'timeoutSec': HOOK_TIMEOUT}]}}
    return json.dumps(doc, indent=2, ensure_ascii=False) + '\n'


def _json(rel, *records, base=None, alts=()):
    return File(rel, 'json', records, base, alts, None, False)


def _text(rel, body, executable=False):
    return File(rel, 'text', (), None, (), body, executable)


def _toml(rel):
    return File(rel, 'toml', (), None, (), None, False)


def _pointer(name):
    return File(name, 'pointer', (), None, (), None, False)


_CURSOR_OURS = lambda e: isinstance(e, dict) and e.get('command') == CURSOR_SCRIPT   # noqa: E731

#: Порядок — порядок рядків. `detect`: `(змінна, шлях від HOME, 'dir' | 'file')`; змінна задана — замість шляху за HOME.
AGENTS = (
    Agent('claude', 'Claude Code', (('CLAUDE_CONFIG_DIR', '.claude', 'dir'),), (
        _pointer(agents_md.CLAUDE_NAME),
        _json('.claude/settings.local.json',
              _Hook(('hooks',), 'Stop', _autosync, mark=claude_hook.HOOK_MARK),
              _Hook(('hooks',), 'SessionStart', _state('claude', 'start')),
              _Hook(('hooks',), 'UserPromptSubmit', _state('claude', 'prompt')),
              _Item(('enabledMcpjsonServers',), SERVER)),
        _json('.mcp.json', _Server(('mcpServers',), _stdio(alwaysLoad=True))))),
    Agent('codex', 'Codex', (('CODEX_HOME', '.codex', 'dir'),), (
        _json('.codex/hooks.json',
              _Hook(('hooks',), 'Stop', _autosync, mark=claude_hook.HOOK_MARK),
              _Hook(('hooks',), 'SessionStart', _state('codex', 'start')),
              _Hook(('hooks',), 'UserPromptSubmit', _state('codex', 'prompt'))),
        _toml('.codex/config.toml'))),
    Agent('gemini', 'Gemini CLI', ((None, '.gemini/settings.json', 'file'),), (
        _pointer(agents_md.GEMINI_NAME),
        _json('.gemini/settings.json',
              _Hook(('hooks',), 'SessionStart', _state('gemini', 'start', GEMINI_TIMEOUT)),
              _Hook(('hooks',), 'BeforeAgent', _state('gemini', 'prompt', GEMINI_TIMEOUT)),
              _Server(('mcpServers',), _stdio())))),
    Agent('devin', 'Devin Desktop (Windsurf)',
          ((None, '.codeium/windsurf', 'dir'), (None, '.config/devin', 'dir'), (None, '.devin', 'dir')), (
        _json('.devin/hooks.v1.json',
              _Hook((), 'SessionStart', _state('devin', 'start', sh=True)),
              _Hook((), 'UserPromptSubmit', _state('devin', 'prompt', sh=True))),
        _json('.devin/mcp_config.local.json', _Server(('mcpServers',), _stdio())))),
    Agent('cursor', 'Cursor', ((None, '.cursor', 'dir'),), (
        _json('.cursor/hooks.json', _Hook(('hooks',), 'sessionStart', _cursor_entry, grouped=False, ours=_CURSOR_OURS,
                                          by_port=False), base={'version': 1}),
        _text(CURSOR_SCRIPT, _cursor_script, executable=True),
        _json('.cursor/mcp.json', _Server(('mcpServers',), _typed('stdio'))))),
    Agent('copilot', 'GitHub Copilot', (('COPILOT_HOME', '.copilot', 'dir'), (None, 'Library/Application Support/Code', 'dir'),
                                        (None, '.config/Code', 'dir')), (
        _text('.github/hooks/deai.json', _copilot_hooks),
        _json('.github/mcp.json', _Server(('mcpServers',), _typed('local', tools=['*']))))),
    Agent('antigravity', 'Antigravity', ((None, '.gemini/antigravity', 'dir'), (None, '.gemini/antigravity-ide', 'dir'),
                                         (None, '.gemini/antigravity-cli', 'dir'), (None, '.gemini/config', 'dir')), (
        _json('.agents/mcp_config.json', _Server(('mcpServers',), _antigravity)),)),
    Agent('kiro', 'Kiro', ((None, '.kiro', 'dir'),), (
        _json('.kiro/settings/mcp.json', _Server(('mcpServers',), _stdio())),)),
    Agent('zed', 'Zed', ((None, '.config/zed', 'dir'),), (
        _json('.zed/settings.json', _Server(('context_servers',), _stdio())),)),
    Agent('junie', 'Junie', ((None, '.junie', 'dir'),), (
        _json('.junie/mcp/mcp.json', _Server(('mcpServers',), _stdio())),)),
    Agent('opencode', 'OpenCode', ((None, '.config/opencode', 'dir'),), (
        _json('.opencode/opencode.json', _Server(('mcp', 'servers'), _local_array(codemode=False)),
              alts=('.opencode/opencode.json', '.opencode/opencode.jsonc')),)),
    Agent('kilo', 'Kilo Code', ((None, '.config/kilo', 'dir'),), (
        _json('.kilo/kilo.json', _Server(('mcp',), _local_array()),
              alts=('kilo.json', 'kilo.jsonc', '.kilo/kilo.json', '.kilo/kilo.jsonc')),)),
    Agent('amp', 'Amp', ((None, '.config/amp', 'dir'),), (
        _json('.amp/settings.json', _Server(('amp.mcpServers',), _stdio())),)),
)
BY_ID = {a.id: a for a in AGENTS}


def detected(agent, env=None):
    """Чи встановлено клієнта на цьому компʼютері: є його тека (файл) користувача. Лише `stat`, без кешу."""
    env = os.environ if env is None else env
    home = env.get('HOME') or os.path.expanduser('~')
    for var, rel, kind in agent.detect:
        path = env.get(var) if var and env.get(var) else os.path.join(home, *rel.split('/'))
        if (os.path.isdir if kind == 'dir' else os.path.isfile)(path):
            return True
    return False


# ── файли ─────────────────────────────────────────────────────────────────────────────────────────────────────────


def _rel(space_dir, f):
    """Файл, який читає клієнт: перший наявний з `alts` (Kilo Code читає кореневий `kilo.json(c)`, коли він є), інакше `rel`."""
    return next((r for r in f.alts if os.path.lexists(os.path.join(space_dir, *r.split('/')))), f.rel)


def _read_raw(space_dir, rel):
    """Байти файла чи `None` (нема). Симлінк чи не-тека на шляху, симлінк чи не-звичайний файл, файл без права запису власника,
    відмова читання — `OSError`: такий файл ми не читаємо й не замінюємо (заміна розірвала б симлінк)."""
    parts = rel.split('/')
    cur = space_dir
    for p in parts[:-1]:
        cur = os.path.join(cur, p)
        if os.path.islink(cur) or (os.path.lexists(cur) and not os.path.isdir(cur)):
            raise OSError(f'{rel}: {p} is not a folder')
    path = os.path.join(space_dir, *parts)
    if os.path.islink(path) or (os.path.lexists(path) and not os.path.isfile(path)):
        raise OSError(f'{rel}: not a regular file')
    if os.path.exists(path) and not (os.stat(path).st_mode & 0o200):
        raise OSError(f'{rel}: read-only')
    try:
        with open(path, 'rb') as fh:
            return fh.read()
    except FileNotFoundError:
        return None


def _dump(doc):
    """Байти JSON-файла: відступ 2, без `\\u`-екранування, з переводом рядка наприкінці. Те, що не серіалізується без втрат
    (самотній сурогат, `inf`/`NaN`), — `OSError`."""
    try:
        return (json.dumps(doc, indent=2, ensure_ascii=False, allow_nan=False) + '\n').encode('utf-8')
    except (ValueError, RecursionError):
        raise OSError('cannot be rewritten losslessly') from None


def _no_const(name):
    raise ValueError(name)


def _no_dupes(pairs):
    out = {}
    for k, v in pairs:
        if k in out:
            raise ValueError('duplicate key')
        out[k] = v
    return out


def _parse_json(raw, rel):
    """Обʼєкт з байтів (`None` → `None`). Не UTF-8, не JSON (коментарі теж), повтор ключа, не обʼєкт, не перезаписується без
    втрат — `OSError`."""
    if raw is None:
        return None
    try:
        doc = json.loads(raw.decode('utf-8'), parse_constant=_no_const, object_pairs_hook=_no_dupes)
    except (UnicodeDecodeError, ValueError, RecursionError):
        raise OSError(f'{rel}: not JSON') from None
    if not isinstance(doc, dict):
        raise OSError(f'{rel}: not an object')
    _dump(doc)
    return doc


def _write(space_dir, rel, data, before, executable=False):
    """Атомарна заміна: тимчасовий файл поруч, `fsync`, права наявного (новий — за umask; скрипт — з правом виконання), повторне
    читання перед заміною: не те, що `before`, — `ValueError('changed')`, чужу правку не губимо."""
    path = os.path.join(space_dir, *rel.split('/'))
    folder = os.path.dirname(path)
    os.makedirs(folder, exist_ok=True)
    try:
        mode = os.stat(path).st_mode & 0o777
    except OSError:
        mode = None
    if mode is not None and executable:
        mode |= 0o100
    tmp = os.path.join(folder, f'.{os.path.basename(path)}.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp')
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o777 if executable else 0o666)
    try:
        with os.fdopen(fd, 'wb') as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        if mode is not None:
            os.chmod(tmp, mode)
        if _read_raw(space_dir, rel) != before:
            raise ValueError('changed')
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _remove(space_dir, rel, before):
    if _read_raw(space_dir, rel) != before:
        raise ValueError('changed')
    os.remove(os.path.join(space_dir, *rel.split('/')))


def _exclude_file(space_dir):
    """`.git/info/exclude` теки простору; лише коли `.git` — тека (файл `.git` — worktree чи submodule — не чіпаємо)."""
    g = os.path.join(space_dir, '.git')
    if os.path.islink(g) or not os.path.isdir(g):
        return None
    return os.path.join(g, 'info', 'exclude')


def _exclude(space_dir, rel):
    """Локально сховати створений нами файл від git; раз. Best-effort: збій тут не провалює «Підключити»."""
    p = _exclude_file(space_dir)
    if p is None:
        return
    line = '/' + rel
    try:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        try:
            with open(p, encoding='utf-8', errors='surrogateescape', newline='') as fh:
                old = fh.read()
        except FileNotFoundError:
            old = ''
        if line in [ln.strip() for ln in old.splitlines()]:
            return
        with open(p, 'a', encoding='utf-8', errors='surrogateescape', newline='') as fh:
            fh.write(('' if not old or old.endswith('\n') else '\n') + line + '\n')
    except OSError:
        pass


def _unexclude(space_dir, rel):
    """Прибрати рядок файла, якого вже нема; решта байт у байт. Best-effort."""
    p = _exclude_file(space_dir)
    if p is None:
        return
    line = '/' + rel
    try:
        with open(p, encoding='utf-8', errors='surrogateescape', newline='') as fh:
            old = fh.read()
        kept = [ln for ln in old.splitlines(keepends=True) if ln.strip() != line]
        if len(kept) != len(old.splitlines(keepends=True)):
            with open(p, 'w', encoding='utf-8', errors='surrogateescape', newline='') as fh:
                fh.write(''.join(kept))
    except OSError:
        pass


def _in_repo(space_dir):
    cur = os.path.realpath(space_dir)
    while True:
        if os.path.lexists(os.path.join(cur, '.git')):
            return True
        up = os.path.dirname(cur)
        if up == cur:
            return False
        cur = up


def _tracked(space_dir, rels):
    """Які з `rels` (шляхи від теки простору) відстежує git — спільні файли команди. Теки нема в жодному репозиторії — жодного.
    git не відповів (нема програми, тайм-аут, відмова) — усі: не знаємо, тож не пишемо в те, що може бути спільним."""
    rels = sorted(set(rels))
    if not rels or not _in_repo(space_dir):
        return set()
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    try:
        r = subprocess.run(['git', '-C', space_dir, 'ls-files', '-z', '--', *rels], capture_output=True, timeout=GIT_TIMEOUT,
                           env=env, check=False)
    except (OSError, subprocess.SubprocessError):
        return set(rels)
    if r.returncode != 0:
        return set(rels)
    return {p for p in r.stdout.decode('utf-8', 'surrogateescape').split('\0') if p} & set(rels)


# ── TOML (Codex) ──────────────────────────────────────────────────────────────────────────────────────────────────


def _toml_str(s):
    """Базовий рядок TOML: `"` і `\\`, керівні знаки й DEL — екрановані."""
    out = []
    for ch in s:
        if ch in '"\\':
            out.append('\\' + ch)
        elif ord(ch) < 0x20 or ord(ch) == 0x7f:
            out.append(f'\\u{ord(ch):04x}')
        else:
            out.append(ch)
    return '"' + ''.join(out) + '"'


def toml_block(c):
    args = ', '.join(_toml_str(a) for a in server_args(c))
    return f'{TOML_BEGIN}\n[mcp_servers.{SERVER}]\ncommand = {_toml_str(PYTHON)}\nargs = [{args}]\n{TOML_END}\n'


def _toml_text(raw, rel):
    try:
        return raw.decode('utf-8')
    except UnicodeDecodeError:
        raise OSError(f'{rel}: not UTF-8') from None


def _toml_blocks(text, rel):
    """Наші блоки `[(початок, кінець)]`; рядки-мітки — цілі рядки. Початок без кінця, кінець без початку, вкладений — `OSError`."""
    out, start, pos = [], None, 0
    for line in text.splitlines(keepends=True):
        s = line.rstrip('\r\n').rstrip()
        if s == TOML_BEGIN:
            if start is not None:
                raise OSError(f'{rel}: nested block')
            start = pos
        elif s == TOML_END:
            if start is None:
                raise OSError(f'{rel}: end without begin')
            out.append((start, pos + len(line)))
            start = None
        pos += len(line)
    if start is not None:
        raise OSError(f'{rel}: begin without end')
    return out


def _toml_append(text, c):
    return text + ('' if not text or text.endswith('\n') else '\n') + toml_block(c)


def _toml_valid(text, rel):
    """Дописати блок у чужий TOML можна, лише коли `tomllib` розбирає текст; `tomllib` нема (Python < 3.11) — `OSError`."""
    if _tomllib is None:
        raise OSError(f'{rel}: no tomllib')
    try:
        _tomllib.loads(text)
    except (ValueError, RecursionError):        # `TOMLDecodeError` — підклас `ValueError`
        raise OSError(f'{rel}: not TOML') from None


# ── стан, підключення, відключення ────────────────────────────────────────────────────────────────────────────────


def _results(space_dir, f, rel, c):
    """Стан кожного запису файла: `ok` / `old` / `stale` / `absent`. Нечитне — `OSError`."""
    if f.kind == 'pointer':
        st = agents_md.claude_status(space_dir, name=f.rel)['state']
        if st == 'unreadable':
            raise OSError(f'{rel}: unreadable')
        return ['ok' if st == 'ok' else 'absent']
    raw = _read_raw(space_dir, rel)
    if f.kind == 'json':
        doc = _parse_json(raw, rel) or {}
        for r in f.records:
            r.check(doc)
        return [_result(r.found(doc), r.want(c), r.needle(c)) for r in f.records]
    if raw is None:
        return ['absent']
    if f.kind == 'text':
        if raw == f.body(c).encode('utf-8'):
            return ['ok']
        return ['old' if state_url(c).encode('utf-8') in raw else 'stale']
    text = _toml_text(raw, rel)
    blocks = _toml_blocks(text, rel)
    if not blocks:
        _toml_valid(text, rel)
        _toml_valid(_toml_append(text, c), rel)     # напр. чужий `[mcp_servers.deai]` поза блоком: дописаний був би дублем таблиці
        return ['absent']
    return [_result([text[s:e] for s, e in blocks], toml_block(c), script(c))]


def _decide(core, ptr, shared, unreadable, elsewhere):
    if elsewhere:
        return 'elsewhere'
    if unreadable:
        return 'unreadable'
    if 'stale' in core:
        return 'stale'
    if all(r == 'ok' for r in core + ptr):
        return 'shared' if shared else 'ok'
    if not any(r in ('ok', 'old') for r in core):
        return 'missing'
    return 'old'


def status(space_dir, agent_id, c, tracked=None):
    """`{id, name, state, word_file, files, ours}`; ніколи не кидає. `files` — шляхи від теки простору (для «Які файли пише
    Deai»); `word_file` — файл для слова стану `shared` / `unreadable`; `ours` — у теці вже є наш запис (не вказівник)."""
    a = BY_ID[agent_id]
    files = [(f, _rel(space_dir, f)) for f in a.files]
    out = {'id': a.id, 'name': a.name, 'state': 'unreadable', 'word_file': None, 'files': [rel for _, rel in files], 'ours': False}
    try:
        if tracked is None:
            tracked = _tracked(space_dir, [rel for f, rel in files if f.kind != 'pointer'])
        core, ptr, shared, unreadable = [], [], [], None
        for f, rel in files:
            if f.kind != 'pointer' and rel in tracked:
                shared.append(rel)
                continue
            try:
                res = _results(space_dir, f, rel, c)
            except OSError:
                unreadable = unreadable or rel
                continue
            (ptr if f.kind == 'pointer' else core).extend(res)
        elsewhere = a.id == 'claude' and claude_hook._elsewhere(space_dir)
        state = _decide(core, ptr, shared, unreadable, elsewhere)
        out.update(state=state, ours=any(r != 'absent' for r in core),
                   word_file=unreadable if state == 'unreadable' else (shared[0] if state == 'shared' else None))
    except Exception:  # noqa: BLE001 — статус для UI не кидає: що б не сталось, це «не читається»
        pass
    return out


def agents(space_dir, c, env=None):
    """Рядки Налаштувань: знайдені агенти в порядку `AGENTS`, за ними — не знайдені, але з нашим записом у теці (щоб «Відключити»
    його прибрало). Кожен — `status` + `detected`."""
    rels = [_rel(space_dir, f) for a in AGENTS for f in a.files if f.kind != 'pointer']
    tracked = _tracked(space_dir, rels)
    rows = [(a, status(space_dir, a.id, c, tracked)) for a in AGENTS]
    found = [{**st, 'detected': True} for a, st in rows if detected(a, env)]
    rest = [{**st, 'detected': False} for a, st in rows if not detected(a, env) and st['ours']]
    return found + rest


def _connect_file(space_dir, f, rel, c):
    if f.kind == 'pointer':
        agents_md.claude_connect(space_dir, name=f.rel)
        return
    if all(r == 'ok' for r in _results(space_dir, f, rel, c)):
        return
    raw = _read_raw(space_dir, rel)
    if f.kind == 'json':
        doc = _parse_json(raw, rel)
        if doc is None:
            doc = dict(f.base or {})
        for r in f.records:
            r.check(doc)
        for r in f.records:
            r.put(doc, c)
        data = _dump(doc)
    elif f.kind == 'text':
        data = f.body(c).encode('utf-8')
    elif raw is None:
        data = toml_block(c).encode('utf-8')
    else:
        text = _toml_text(raw, rel)
        blocks = _toml_blocks(text, rel)
        if blocks:                      # свій блок міняємо на місці: чужий текст той самий, `tomllib` не потрібен
            first = blocks[0][0]
            for s, e in reversed(blocks):
                text = text[:s] + text[e:]
            text = text[:first] + toml_block(c) + text[first:]
        else:
            text = _toml_append(text, c)    # `_results` уже перевірив `tomllib`-ом і текст, і результат
        data = text.encode('utf-8')
    _write(space_dir, rel, data, raw, executable=f.executable)
    if raw is None:
        _exclude(space_dir, rel)


def _disconnect_plan(space_dir, f, rel):
    """`(сирі байти, нові байти | None — видалити файл)` чи `None`: нашого нема, або файл нечитний (у ньому нашого не видно)."""
    try:
        raw = _read_raw(space_dir, rel)
        if raw is None:
            return None
        if f.kind == 'json':
            doc = _parse_json(raw, rel)
            for r in f.records:
                r.check(doc)
            if not sum(r.drop(doc) for r in f.records):
                return None
            return raw, (_dump(doc) if doc and doc != (f.base or {}) else None)
        if f.kind == 'toml':
            text = _toml_text(raw, rel)
            blocks = _toml_blocks(text, rel)
            if not blocks:
                return None
            for s, e in reversed(blocks):
                text = text[:s] + text[e:]
            return raw, (text.encode('utf-8') if text.strip() else None)
        return raw, None                # наш файл цілком
    except OSError:
        return None


def _disconnect_file(space_dir, f, rel):
    """Прибрати наше з одного файла; файл, що став порожнім (чи лише `base`), — видалити й прибрати його рядок з exclude."""
    plan = _disconnect_plan(space_dir, f, rel)
    if plan is None:
        return
    raw, data = plan
    if data is not None:
        _write(space_dir, rel, data, raw, executable=f.executable)
        return
    _remove(space_dir, rel, raw)
    _unexclude(space_dir, rel)


def connect(space_dir, agent_id, c):
    """«Підключити» / «Оновити»: дописати й оновити наші записи в кожному файлі агента, який не відстежує git. `ok`, `shared`,
    `elsewhere` — нічого не пишемо; `unreadable` — `OSError`; чужа зміна під час запису — `ValueError('changed')` (записані до неї
    файли лишаються: стан покаже, що оновити). Повертає `status` після запису."""
    st = status(space_dir, agent_id, c)
    if st['state'] in ('ok', 'shared', 'elsewhere'):
        return st
    if st['state'] == 'unreadable':
        raise OSError('unreadable')
    files = [(f, _rel(space_dir, f)) for f in BY_ID[agent_id].files]
    tracked = _tracked(space_dir, [rel for f, rel in files if f.kind != 'pointer'])
    for f, rel in files:
        if f.kind == 'pointer' or rel not in tracked:
            _connect_file(space_dir, f, rel, c)
    return status(space_dir, agent_id, c)


def disconnect(space_dir, agent_id, c):
    """«Відключити»: прибрати рівно наші записи з файлів агента (у TOML — блок байт у байт), наші файли цілком і їхні рядки в
    `.git/info/exclude`. Вказівники (`CLAUDE.md`, `GEMINI.md`) лишаються; файли, які відстежує git, і нечитні — теж (у нечитному
    нашого не видно). Чужа зміна під час запису — `ValueError('changed')`. Повертає `status` після."""
    a = BY_ID[agent_id]
    files = [(f, _rel(space_dir, f)) for f in a.files if f.kind != 'pointer']
    tracked = _tracked(space_dir, [rel for _, rel in files])
    for f, rel in files:
        if rel not in tracked:
            _disconnect_file(space_dir, f, rel)
    return status(space_dir, agent_id, c)


def upgrade(space_dir, c, log=None):
    """Автооновлення (рішення Р2): агенти в стані `old` (частина наших записів для ЦЬОГО канваса — підключено старішим Deai)
    доповнюються до повного набору. `stale`, `missing`, `shared`, `unreadable`, `elsewhere` — не чіпаються: запис для іншого порту
    може належати іншому канвасу. Збій одного агента — рядок у журнал, решта йде. Повертає id оновлених."""
    log = log or (lambda line: print(line, file=sys.stderr))
    done = []
    for a in AGENTS:
        if status(space_dir, a.id, c)['state'] != 'old':
            continue
        try:
            connect(space_dir, a.id, c)
            done.append(a.id)
        except Exception as e:  # noqa: BLE001 — один агент не зупиняє решту
            log(f'agents: {a.id} not upgraded in {c.space}: {type(e).__name__}')
    return done


def upgrade_spaces(port, deai, *, log=None):
    """Крок старту канваса (фоновий потік, поруч із `agent_guide.refresh_spaces`): `upgrade` у кожному просторі реєстру з текою.
    Збій одного простору — рядок у журнал, решта йде. Повертає `{id простору: [id агентів]}`."""
    log = log or (lambda line: print(line, file=sys.stderr))
    if not spaces.layer_on():
        return {}
    try:
        reg = spaces.read_registry()
    except Exception as e:  # noqa: BLE001 — фоновий потік не помирає з трасуванням
        log(f'agents: registry unreadable: {type(e).__name__}')
        return {}
    out = {}
    for sp in reg.get('spaces', []):
        folder = sp.get('path')
        if spaces._is_implicit(sp) or not isinstance(folder, str) or not folder or not os.path.isdir(folder):
            continue
        try:
            done = upgrade(folder, ctx(port, deai, sp.get('id')), log)
        except Exception as e:  # noqa: BLE001 — один простір не зупиняє решту й не валить старт
            log(f'agents: skipped {sp.get("id")!r}: {type(e).__name__}')
            continue
        if done:
            out[sp['id']] = done
    if out:
        log('agents: upgraded ' + ', '.join(f'{k}: {"/".join(v)}' for k, v in out.items()))
    return out
````

- [ ] **Step 6: Запустити — зелене**

  ```bash
  for f in test_agent_clients.py test_claude_md.py test_agents_md.py test_claude_hook.py; do T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p "$f" 2>&1 | tail -3; done
  ```

  Очікується: `test_agent_clients` — `Ran 56 tests`, `OK`; `test_claude_md` (10), `test_agents_md` (79), `test_claude_hook` (51) — `OK`.

- [ ] **Step 7: Коміт**

  ```bash
  git add -- app/agent_clients.py tests/test_agent_clients.py
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agents): записувач підключення агентів — тринадцять клієнтів, стани, злиття лише наших записів, exclude; GEMINI.md тим самим вказівником" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_clients.py tests/test_agent_clients.py app/agents_md.py tests/test_claude_md.py
  ```

---

## Task 2: Маршрут `/api/agents-md` і автооновлення на старті

**Files:**
- Modify: `tests/test_agents_md.py`, `tests/test_first_run_serve.py`, `tests/test_agent_guide.py`
- Modify: `app/serve.py`

- [ ] **Step 1: Тести маршруту й старту.** `test_agents_md.py`: клас `AgentRoutes` — `GET` дає `agents` і `paths.mcp`, `POST {agent, connect}` пише й прибирає пакет, синоніми 0.41, погані `agent`/`connect` — 400, збій — `agentError` і файли інших агентів цілі. `test_first_run_serve.py`: `{claude: true}` на теці — це агент `claude` у стані `unreadable`. `test_agent_guide.py`: `serve_main` запускає й `agent_clients.upgrade_spaces` (з портом сервера й текою установки), ізольований прогін — ні.

Знайти (`tests/test_agents_md.py`, на `bc2d34c` — рядок 11):

````python
import shlex
import shutil
import sys
import tempfile
````

Замінити на:

````python
import shlex
import shutil
import subprocess
import sys
import tempfile
````

Знайти (`tests/test_agents_md.py`, на `bc2d34c` — рядок 377):

````python
        self.assertEqual(body['paths'], {'deai': serve.ROOT, 'inbox': os.path.join(serve.ROOT, 'bin', 'inbox.py'),
                                         'authoring': os.path.join(serve.ROOT, 'docs', 'modules', 'authoring.md'),
                                         'agents': os.path.join(serve.ROOT, 'docs', 'agents')})
        self.assertFalse(os.path.exists(self.agents))       # GET нічого не пише

````

Замінити на:

````python
        self.assertEqual(body['paths'], {'deai': serve.ROOT, 'inbox': os.path.join(serve.ROOT, 'bin', 'inbox.py'),
                                         'authoring': os.path.join(serve.ROOT, 'docs', 'modules', 'authoring.md'),
                                         'agents': os.path.join(serve.ROOT, 'docs', 'agents'),
                                         'mcp': os.path.join(serve.ROOT, 'bin', 'deai-mcp.py')})
        self.assertEqual(body['agents'], [])                 # у тимчасовій домівці жодного клієнта
        self.assertFalse(os.path.exists(self.agents))       # GET нічого не пише

````

Знайти (`tests/test_agents_md.py`, на `bc2d34c` — рядок 501):

````python


class HookRoutes(base.Fixture):
    """Stop-хук Claude Code через `GET|POST /api/agents-md` (23.11.2026): ключ `hook`; `claude: true` ставить ще й хук (лише коли
    стан `missing`/`stale`); `hook: false` знімає. Порт — порт цього сервера. Усе — у тимчасовій теці простору `P`."""

    @classmethod
````

Замінити на:

````python


class AgentRoutes(base.Fixture):
    """Рядки агентів через `GET|POST /api/agents-md` (план В підключення агентів): `agents` у відповіді; `{agent, connect}` — дія одного
    агента, її збій — 200 з `agentError`; `{claude: true}` і `{hook: false}` — синоніми Claude Code для сторінки 0.41 у кеші. Поле
    `hook` (Stop-хук, острів) лишається. Порт — порт цього сервера. Поведінку записувача доводить `test_agent_clients.py`; тут — маршрут.
    Усе — у тимчасовій теці простору `P` і тимчасовій домівці."""

    @classmethod
````

Знайти (`tests/test_agents_md.py`, на `bc2d34c` — рядок 517):

````python
        super().setUp()
        self.claude = os.path.join(self.p_path, 'CLAUDE.md')
        self.dotclaude = os.path.join(self.p_path, '.claude')
        self.settings = os.path.join(self.dotclaude, 'settings.local.json')
        self.outer_git = os.path.join(self.home, 'deai-work', '.git')       # предок теки простору (усередині тимчасової домівки)
        self.addCleanup(self._clear)
        self._clear()

    def _clear(self):
        for d in (self.dotclaude, self.outer_git):
            if os.path.islink(d) or os.path.isfile(d):
                os.remove(d)
            else:
                shutil.rmtree(d, ignore_errors=True)
        for p in (self.claude, os.path.join(self.p_path, 'AGENTS.md')):
            if os.path.isdir(p) and not os.path.islink(p):
                os.rmdir(p)
            elif os.path.lexists(p):
                os.remove(p)

    def doc(self):
        return json.loads(_get(self.settings).decode('utf-8'))

    def put_settings(self, data):
        os.makedirs(self.dotclaude, exist_ok=True)
        _put(self.settings, data)

    def our_command(self):
        return self.doc()['hooks']['Stop'][0]['hooks'][0]['command']

    def test_get_reports_a_missing_hook_and_writes_nothing(self):
        st, body = self.jget(f'/api/agents-md?space={self.p_id}')
        self.assertEqual(st, 200)
        self.assertEqual(body['hook'], {'state': 'missing', 'path': self.settings})
        self.assertFalse(os.path.exists(self.dotclaude))

    def test_connect_writes_claude_md_and_the_hook_with_the_port_of_this_server(self):
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['claude']['state'], body['hook']['state']), (200, 'ok', 'ok'))
        self.assertNotIn('hookError', body)
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')
        self.assertEqual(self.our_command(), claude_hook.command(self.port))
        self.assertFalse(os.path.exists(os.path.join(self.p_path, 'AGENTS.md')), '«Підключити» не створює AGENTS.md')
        self.assertEqual(self.jget(f'/api/agents-md?space={self.p_id}')[1]['hook']['state'], 'ok')

    def test_connect_with_claude_md_already_ok_still_adds_the_hook(self):
        _put(self.claude, b'@AGENTS.md\n')
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['hook']['state']), (200, 'ok'))
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')

    def test_connect_fixes_a_stale_hook(self):
        claude_hook.connect(self.p_path, self.port + 1)
        self.assertEqual(self.jget(f'/api/agents-md?space={self.p_id}')[1]['hook']['state'], 'stale')
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['hook']['state']), (200, 'ok'))
        self.assertEqual(self.our_command(), claude_hook.command(self.port))
        self.assertEqual(len(self.doc()['hooks']['Stop']), 1)

    def test_an_unreadable_settings_file_is_skipped_but_claude_md_is_connected(self):
        self.put_settings(b'{not json')
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['claude']['state'], body['hook']['state']), (200, 'ok', 'unreadable'))
        self.assertNotIn('hookError', body)
        self.assertEqual(_get(self.settings), b'{not json')

    def test_a_space_inside_another_repository_gets_no_hook(self):
        os.makedirs(self.outer_git)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['claude']['state'], body['hook']['state']), (200, 'ok', 'elsewhere'))
        self.assertFalse(os.path.exists(self.dotclaude))

    def test_a_change_during_the_hook_write_is_a_hook_error_but_claude_md_stays_connected(self):
        self.put_settings(b'{"a": 1}')
        real = claude_hook._read_raw
        done = []

        def wrapper(space_dir):
            d = os.path.join(space_dir, '.claude')
            if not done and os.path.isdir(d) and any(n.endswith('.tmp') for n in os.listdir(d)):
                done.append(1)
                self.put_settings(b'{"a": 2}')
            return real(space_dir)
        with mock.patch.object(claude_hook, '_read_raw', wrapper):
            st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['claude']['state'], body['hookError']), (200, 'ok', 'changed'))
        self.assertEqual(body['hook']['state'], 'missing')
        self.assertEqual(_get(self.settings), b'{"a": 2}')

    def test_an_unreadable_claude_md_stays_503_and_the_hook_is_not_touched(self):
        os.mkdir(self.claude)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['code']), (503, 'unreadable'))
        self.assertFalse(os.path.exists(self.dotclaude))

    def test_disconnect_removes_only_the_hook(self):
        self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        self.assertEqual((st, body['hook']['state'], body['claude']['state']), (200, 'missing', 'ok'))
        self.assertFalse(os.path.exists(self.settings), 'файл, що став {}, видалено')
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')

    def test_disconnect_keeps_foreign_hooks(self):
        foreign = {'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'echo mine'}]}]}}
        self.put_settings(json.dumps(foreign).encode())
        self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        self.assertEqual((st, body['hook']['state']), (200, 'missing'))
        self.assertEqual(self.doc(), foreign)

    def test_disconnect_of_an_unreadable_file_is_503(self):
        self.put_settings(b'{not json')
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        self.assertEqual((st, body['code']), (503, 'unreadable'))
        self.assertEqual(_get(self.settings), b'{not json')

    def test_disconnect_with_a_change_during_the_write_is_409(self):
        self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        doc = self.doc()
        doc['hooks']['Stop'].append({'hooks': [{'type': 'command', 'command': 'echo keep'}]})
        self.put_settings(json.dumps(doc).encode())
        real = claude_hook._read_raw
        done = []

        def wrapper(space_dir):
            d = os.path.join(space_dir, '.claude')
            if not done and os.path.isdir(d) and any(n.endswith('.tmp') for n in os.listdir(d)):
                done.append(1)
                self.put_settings(b'{"theirs": 1}')
            return real(space_dir)
        with mock.patch.object(claude_hook, '_read_raw', wrapper):
            st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        self.assertEqual((st, body['code']), (409, 'changed'))
        self.assertEqual(_get(self.settings), b'{"theirs": 1}')

    def test_an_oserror_from_the_hook_write_is_hook_error_unreadable(self):
        with mock.patch.object(claude_hook, 'connect', side_effect=OSError('x')):
            st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['hookError'], body['claude']['state'], body['hook']['state']), (200, 'unreadable', 'ok', 'missing'))

    def test_a_free_form_valueerror_never_leaks_into_hook_error(self):
        with mock.patch.object(claude_hook, 'connect', side_effect=ValueError('something else')):
            st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['hookError'], body['claude']['state']), (200, 'unreadable', 'ok'))

    def test_disconnect_without_a_settings_file_is_a_no_op(self):
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        self.assertEqual((st, body['hook']['state']), (200, 'missing'))
        self.assertFalse(os.path.exists(self.dotclaude))

    def test_disconnect_without_our_entry_does_not_write(self):
        raw = json.dumps({'model': 'x', 'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'echo mine'}]}]}}, indent=4).encode()
        self.put_settings(raw)
        before = os.stat(self.settings)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        after = os.stat(self.settings)
        self.assertEqual((st, body['hook']['state']), (200, 'missing'))
        self.assertEqual(_get(self.settings), raw)
        self.assertEqual((before.st_ino, before.st_mtime_ns), (after.st_ino, after.st_mtime_ns))

    def test_disconnect_in_a_space_inside_another_repository_removes_a_leftover_entry(self):
        claude_hook.connect(self.p_path, self.port)
        doc = self.doc()
        doc['hooks']['Stop'].append({'hooks': [{'type': 'command', 'command': 'echo keep'}]})
        self.put_settings(json.dumps(doc).encode())
        os.makedirs(self.outer_git)
        self.assertEqual(self.jget(f'/api/agents-md?space={self.p_id}')[1]['hook']['state'], 'elsewhere')
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False})
        self.assertEqual((st, body['hook']['state']), (200, 'elsewhere'))
        self.assertEqual(self.doc(), {'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': 'echo keep'}]}]}})

    def test_connecting_twice_leaves_the_file_byte_identical(self):
        self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        first = _get(self.settings)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['hook']['state']), (200, 'ok'))
        self.assertEqual(_get(self.settings), first)
        self.assertEqual(len(self.doc()['hooks']['Stop']), 1)

    def test_hook_false_wins_over_claude_true_in_one_post(self):
        claude_hook.connect(self.p_path, self.port)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True, 'hook': False})
        self.assertEqual((st, body['hook']['state'], body['claude']['state']), (200, 'missing', 'missing'))
        self.assertFalse(os.path.lexists(self.claude), 'CLAUDE.md не підключено: спрацював лише hook:false')

    def test_hook_true_is_not_a_command_it_is_the_old_create_or_update(self):
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': True})
        self.assertEqual((st, body['exists']), (200, True))
        self.assertFalse(os.path.exists(self.dotclaude))

    def test_a_foreign_origin_cannot_disconnect(self):
        self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': False}, {'Origin': 'http://evil.example'})
        self.assertEqual((st, body), (403, {'ok': False, 'error': 'foreign origin'}))
        self.assertEqual(self.jget(f'/api/agents-md?space={self.p_id}')[1]['hook']['state'], 'ok')
````

Замінити на:

````python
        super().setUp()
        self.claude = os.path.join(self.p_path, 'CLAUDE.md')
        self.settings = os.path.join(self.p_path, '.claude', 'settings.local.json')
        self.outer = os.path.join(self.home, 'deai-work')                    # предок теки простору (усередині тимчасової домівки)
        self.made = [os.path.join(self.p_path, x) for x in ('.claude', '.mcp.json', '.kiro', 'CLAUDE.md', 'AGENTS.md')]
        self.made += [os.path.join(self.home, x) for x in ('.claude', '.kiro')] + [os.path.join(self.outer, '.git')]
        self.addCleanup(self._clear)
        self._clear()

    def _clear(self):
        for p in self.made:
            if os.path.isdir(p) and not os.path.islink(p):
                shutil.rmtree(p)
            elif os.path.lexists(p):
                os.remove(p)

    def agent(self, agent, connect, **extra):
        return self.post('/api/agents-md', {'space': self.p_id, 'agent': agent, 'connect': connect, **extra})

    def doc(self):
        return json.loads(_get(self.settings).decode('utf-8'))

    def test_get_lists_the_agents_found_on_this_computer_and_writes_nothing(self):
        os.makedirs(os.path.join(self.home, '.kiro'))
        os.makedirs(os.path.join(self.home, '.claude'))
        st, body = self.jget(f'/api/agents-md?space={self.p_id}')
        self.assertEqual(st, 200)
        self.assertEqual([(a['id'], a['state'], a['detected']) for a in body['agents']],
                         [('claude', 'missing', True), ('kiro', 'missing', True)])
        self.assertEqual(body['agents'][0]['files'], ['CLAUDE.md', '.claude/settings.local.json', '.mcp.json'])
        self.assertEqual(body['paths']['mcp'], os.path.join(serve.ROOT, 'bin', 'deai-mcp.py'))
        self.assertFalse(os.path.lexists(os.path.join(self.p_path, '.claude')))
        self.assertFalse(os.path.lexists(self.claude))

    def test_connect_writes_the_package_for_the_port_of_this_server(self):
        st, body = self.agent('claude', True)
        self.assertEqual((st, body['agent'], body['state'], body['hook']['state']), (200, 'claude', 'ok', 'ok'))
        self.assertNotIn('agentError', body)
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')
        self.assertIn(f'http://127.0.0.1:{self.port}/api/agent-state/claude/start/{self.p_id} ', json.dumps(self.doc()))
        self.assertEqual(self.doc()['hooks']['Stop'][0]['hooks'][0]['command'], claude_hook.command(self.port))
        self.assertFalse(os.path.exists(os.path.join(self.p_path, 'AGENTS.md')), '«Підключити» не створює AGENTS.md')
        row = [a for a in body['agents'] if a['id'] == 'claude']
        self.assertEqual([(a['state'], a['detected']) for a in row], [('ok', False)], 'не знайдений, але з нашим записом — у списку')

    def test_disconnect_removes_the_package_and_keeps_claude_md(self):
        self.agent('claude', True)
        st, body = self.agent('claude', False)
        self.assertEqual((st, body['state'], body['hook']['state'], body['claude']['state']), (200, 'missing', 'missing', 'ok'))
        self.assertFalse(os.path.lexists(self.settings))
        self.assertFalse(os.path.lexists(os.path.join(self.p_path, '.mcp.json')))
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')

    def test_one_agent_does_not_touch_another(self):
        self.agent('kiro', True)
        kiro = _get(os.path.join(self.p_path, '.kiro', 'settings', 'mcp.json'))
        self.agent('claude', True)
        self.agent('claude', False)
        self.assertEqual(_get(os.path.join(self.p_path, '.kiro', 'settings', 'mcp.json')), kiro)

    def test_the_041_synonyms(self):
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['agent'], body['state'], body['hook']['state']), (200, 'claude', 'ok', 'ok'))
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True, 'hook': False})
        self.assertEqual((st, body['agent'], body['state']), (200, 'claude', 'missing'), 'hook:false має перевагу')
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'hook': True})
        self.assertEqual((st, body['exists']), (200, True), '`hook: true` — старе «створити/оновити»')
        self.assertNotIn('agent', body)

    def test_a_bad_agent_or_connect_is_400_and_writes_nothing(self):
        for agent, connect in (('nope', True), ('claude', 'yes'), ('claude', None), (['claude'], True), ({}, True)):
            with self.subTest(agent=agent, connect=connect):
                st, body = self.agent(agent, connect)
                self.assertEqual((st, body['code']), (400, 'bad-agent'))
        self.assertFalse(os.path.lexists(self.claude))
        self.assertFalse(os.path.lexists(os.path.join(self.p_path, 'AGENTS.md')))

    def test_a_failed_action_is_200_with_a_known_code_only(self):
        import agent_clients
        for exc, code in ((ValueError('changed'), 'changed'), (OSError('x'), 'unreadable'), (ValueError('something else'), 'unreadable')):
            with self.subTest(exc=exc):
                with mock.patch.object(agent_clients, 'connect', side_effect=exc):
                    st, body = self.agent('claude', True)
                self.assertEqual((st, body['agent'], body['state'], body['agentError']), (200, 'claude', 'missing', code))
        with mock.patch.object(agent_clients, 'disconnect', side_effect=ValueError('changed')):
            st, body = self.agent('claude', False)
        self.assertEqual((st, body['agentError']), (200, 'changed'))

    def test_an_unreadable_file_is_reported_and_left_alone(self):
        os.makedirs(os.path.join(self.home, '.claude'))           # знайдено: рядок є й без нашого запису
        os.makedirs(os.path.dirname(self.settings))
        _put(self.settings, b'{not json')
        st, body = self.agent('claude', True)
        self.assertEqual((st, body['state'], body['agentError']), (200, 'unreadable', 'unreadable'))
        row = next(a for a in body['agents'] if a['id'] == 'claude')
        self.assertEqual((row['state'], row['word_file']), ('unreadable', '.claude/settings.local.json'))
        self.assertEqual(_get(self.settings), b'{not json')
        self.assertFalse(os.path.lexists(self.claude))

    def test_a_space_inside_another_repository_gets_nothing(self):
        subprocess.run(['git', 'init', '-q', self.outer], check=True, capture_output=True,
                       env={**os.environ, 'GIT_CONFIG_GLOBAL': os.devnull, 'GIT_CONFIG_NOSYSTEM': '1'})
        st, body = self.agent('claude', True)
        self.assertEqual((st, body['state'], body['hook']['state']), (200, 'elsewhere', 'elsewhere'))
        self.assertFalse(os.path.lexists(os.path.join(self.p_path, '.claude')))

    def test_a_foreign_origin_cannot_disconnect(self):
        self.agent('claude', True)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'agent': 'claude', 'connect': False},
                             {'Origin': 'http://evil.example'})
        self.assertEqual((st, body), (403, {'ok': False, 'error': 'foreign origin'}))
        self.assertEqual(self.jget(f'/api/agents-md?space={self.p_id}')[1]['hook']['state'], 'ok')
````

Знайти (`tests/test_first_run_serve.py`, на `bc2d34c` — рядок 92):

````python
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')

    def test_post_claude_true_on_a_folder_gives_503_unreadable(self):
        os.mkdir(self.claude)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['code']), (503, 'unreadable'))
        self.assertTrue(os.path.isdir(self.claude))

````

Замінити на:

````python
        self.assertEqual(_get(self.claude), b'@AGENTS.md\n')

    def test_post_claude_true_on_a_folder_is_an_unreadable_agent(self):
        os.mkdir(self.claude)
        st, body = self.post('/api/agents-md', {'space': self.p_id, 'claude': True})
        self.assertEqual((st, body['state'], body['agentError']), (200, 'unreadable', 'unreadable'))
        self.assertTrue(os.path.isdir(self.claude))

````

Знайти (`tests/test_agent_guide.py`, на `bc2d34c` — рядок 756):

````python

class Startup(unittest.TestCase):
    """`serve_main` запускає `refresh_spaces` у фоні тим самим гейтом, що й `materialize_static_publish`.
    (Маркер для tests/test_no_network.py: mock.patch.object(serve.feedback, 'start_background').)"""

````

Замінити на:

````python

class Startup(unittest.TestCase):
    """`serve_main` запускає `refresh_spaces` і `agent_clients.upgrade_spaces` (план В: порт сервера й тека установки) у фоні тим
    самим гейтом, що й `materialize_static_publish`.
    (Маркер для tests/test_no_network.py: mock.patch.object(serve.feedback, 'start_background').)"""

````

Знайти (`tests/test_agent_guide.py`, на `bc2d34c` — рядок 762):

````python
        import liga_migrate
        started, seen = threading.Event(), []

        def fake(version, **kw):
````

Замінити на:

````python
        import liga_migrate
        started, seen = threading.Event(), []
        upgraded, self.upgrades = threading.Event(), []

        def fake(version, **kw):
````

Знайти (`tests/test_agent_guide.py`, на `bc2d34c` — рядок 767):

````python
            started.set()
            return []
        with mock.patch.object(serve, 'make_server', return_value=mock.Mock()), \
                mock.patch.object(liga_migrate, 'startup'), \
                mock.patch.object(serve.isolation, 'isolated', return_value=True), \
````

Замінити на:

````python
            started.set()
            return []

        def fake_upgrade(port, deai, **kw):
            self.upgrades.append((port, deai))
            upgraded.set()
            return {}
        with mock.patch.object(serve, 'make_server', return_value=mock.Mock(server_address=('127.0.0.1', 8799))), \
                mock.patch.object(serve.canvas_info, 'write'), \
                mock.patch.object(serve.agent_clients, 'upgrade_spaces', side_effect=fake_upgrade), \
                mock.patch.object(liga_migrate, 'startup'), \
                mock.patch.object(serve.isolation, 'isolated', return_value=True), \
````

Знайти (`tests/test_agent_guide.py`, на `bc2d34c` — рядок 777):

````python
            serve.serve_main(0)
            started.wait(wait)
        return seen

    def test_serve_main_refreshes_in_the_background(self):
        self.assertEqual(self.boot(False, 5), [updater.current_version(serve.UPDATER_ROOT)])

    def test_an_isolated_run_with_the_real_home_skips_it(self):
````

Замінити на:

````python
            serve.serve_main(0)
            started.wait(wait)
            upgraded.wait(wait)
        return seen

    def test_serve_main_refreshes_in_the_background(self):
        self.assertEqual(self.boot(False, 5), [updater.current_version(serve.UPDATER_ROOT)])

    def test_serve_main_upgrades_agents_with_its_port_and_install(self):
        self.boot(False, 5)
        self.assertEqual(self.upgrades, [(8799, serve.UPDATER_ROOT)])

    def test_an_isolated_run_with_the_real_home_skips_it(self):
````

Знайти (`tests/test_agent_guide.py`, на `bc2d34c` — рядок 792):

````python
            self.assertEqual(self.boot(True, 0), [])
        self.assertNotIn('agents-md-refresh', names)


````

Замінити на:

````python
            self.assertEqual(self.boot(True, 0), [])
        self.assertNotIn('agents-md-refresh', names)
        self.assertNotIn('agents-upgrade', names)
        self.assertEqual(self.upgrades, [])


````

- [ ] **Step 2: Запустити — падає**

  ```bash
  for f in test_agents_md.py test_first_run_serve.py test_agent_guide.py; do T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p "$f" 2>&1 | tail -3; done
  ```

  Очікується: `test_agents_md` — `Ran 68 tests`, `FAILED (failures=3, errors=16)` (`KeyError` на `agent`, `agents`, `agentError`, `state`, `code`); `test_first_run_serve` — `FAILED (errors=1)` (`KeyError: 'state'`); `test_agent_guide` — `FAILED (errors=3)` (`AttributeError: module 'serve' has no attribute 'agent_clients'`).

- [ ] **Step 3: Маршрут і старт.** Імпорт `agent_clients`; `_agents_md_post` розбирає `{agent, connect}` і синоніми, пише через `agent_clients.connect`/`disconnect` і відповідає станом розділу з `agent`, `state` (збій — ще `agentError`); відповідь `GET`/`POST` — з `agents` і `paths.mcp`; `_connect_hook` прибрано (Stop-хук — у пакеті Claude Code); у `serve_main` — фоновий `upgrade_spaces` під тим самим гейтом ізоляції.

Знайти (`app/serve.py`, на `bc2d34c` — рядок 47):

````python
import agent_guide  # живий гайд агента й автооновлення блоків AGENTS.md (23.11.2026)
import claude_hook  # Stop-хук Claude Code простору: правки AI в історії без скіла власника (23.11.2026)
import agent_state  # стан канваса для агента: три рядки для хуків клієнтів і `GET /api/agent-state` (план А підключення агентів)
import agent_seen  # «відтоді, як ти дивився»: мітки тем гайду, які сесія агента вже бачила (`agent-seen.json`)
````

Замінити на:

````python
import agent_guide  # живий гайд агента й автооновлення блоків AGENTS.md (23.11.2026)
import claude_hook  # Stop-хук Claude Code простору: правки AI в історії без скіла власника (23.11.2026)
import agent_clients  # «Підключити» агентів: пакет хуків, сервера MCP і вказівника для кожного клієнта (план В)
import agent_state  # стан канваса для агента: три рядки для хуків клієнтів і `GET /api/agent-state` (план А підключення агентів)
import agent_seen  # «відтоді, як ти дивився»: мітки тем гайду, які сесія агента вже бачила (`agent-seen.json`)
````

Знайти (`app/serve.py`, на `bc2d34c` — рядок 10055):

````python

    def _agents_md_post(self, payload):
        """`POST /api/agents-md {space[, claude: true | hook: false]}`: створити/оновити блок; з `claude: true` — «Підключити»:
        CLAUDE.md (`agents_md.claude_connect`: дописати `@AGENTS.md` на початок чи створити файл) і Stop-хук (`claude_hook.connect`,
        лише коли його стан `missing`/`stale`), AGENTS.md не чіпається; з `hook: false` — «Відключити»: лише хук (`claude_hook.disconnect`).
        `hook: true` команди не є: це звичайне створення/оновлення."""
        if payload.get('hook') is False:
            write = 'unhook'
        else:
            write = 'claude' if payload.get('claude') is True else True
        self._agents_md(payload.get('space'), write)

    def _agents_md(self, want, write):
        """`GET|POST /api/agents-md[?space=]` → `{ok, space, …agents_md.status, paths}`. POST створює/оновлює блок (`ValueError('newer')` →
        409 `newer`, файл цілий). `claude` — стан CLAUDE.md теки простору (`agents_md.claude_status`); `write='claude'` —
        лише підключити його. `write` — `False | True | 'claude' | 'unhook'`; `hook: false` у POST має перевагу над `claude: true`. Неявний простір чи простір без теки → 409 `no-folder`. `paths` — абсолютні шляхи ЦІЄЇ установки: лише
        у відповіді, у файл вони не потрапляють. Версія — та сама, що `current` у `GET /api/update`.
        `hook` — стан Stop-хука Claude Code (`claude_hook.status`: `ok`/`missing`/`stale`/`unreadable`/`elsewhere`, абсолютний шлях —
        лише тут). `hookError` (`changed`/`unreadable`) зʼявляється, коли CLAUDE.md підключено, а хук поставити не вдалося (200; клієнт
        показує тост збою). `hook: false` — `changed` → 409, нечитний файл → 503, як і для AGENTS.md. Старт канваса хука НЕ чіпає."""
        sp = self._module_space(want)
        if sp is None:
````

Замінити на:

````python

    def _agents_md_post(self, payload):
        """`POST /api/agents-md {space[, agent, connect]}`: без `agent` — створити/оновити блок AGENTS.md; з `agent` (id рядка
        `agent_clients.AGENTS`) і `connect: true | false` — «Підключити»/«Оновити» чи «Відключити» ОДНОГО агента (план В підключення
        агентів), AGENTS.md не чіпається. Невідомий агент чи `connect` не bool — 400 `bad-agent`. Синоніми для сторінки 0.33–0.41 у
        кеші: `{claude: true}` — підключити Claude Code, `{hook: false}` — відключити його (має перевагу)."""
        agent = payload.get('agent')
        if agent is not None:
            if not isinstance(agent, str) or agent not in agent_clients.BY_ID or not isinstance(payload.get('connect'), bool):
                self._space_error(400, 'bad-agent', 'bad-agent')
                return
            write = (agent, payload['connect'])
        elif payload.get('hook') is False:
            write = ('claude', False)
        elif payload.get('claude') is True:
            write = ('claude', True)
        else:
            write = True
        self._agents_md(payload.get('space'), write)

    def _agents_md(self, want, write):
        """`GET|POST /api/agents-md[?space=]` → `{ok, space, …agents_md.status, claude, hook, agents, paths}`. POST без агента створює/
        оновлює блок (`ValueError('newer')` → 409 `newer`, файл цілий). `claude` — стан CLAUDE.md (`agents_md.claude_status`); `hook` —
        стан Stop-хука Claude Code (`claude_hook.status`: його читає острів). `agents` — рядки агентів (`agent_clients.agents`: знайдені
        на цьому компʼютері й ті, чий запис уже є в теці). `write` — `False | True | (id агента, connect)`; дія агента додає `agent` і
        його `state`, а її збій — 200 з `agentError` (`changed` / `unreadable`): файли інших агентів не змінюються. Неявний простір чи
        простір без теки → 409 `no-folder`. `paths` — абсолютні шляхи ЦІЄЇ установки, лише у відповіді (у файли простору їх пише
        тільки дія агента, у `.git/info/exclude`). Версія — та сама, що `current` у `GET /api/update`. Старт канваса доповнює агентів
        у стані `old` сам (`agent_clients.upgrade_spaces`)."""
        sp = self._module_space(want)
        if sp is None:
````

Знайти (`app/serve.py`, на `bc2d34c` — рядок 10081):

````python
            return
        version = updater.current_version(UPDATER_ROOT)
        port = self.server.server_port          # порт цього канваса: у команду хука
        hook_error = None
        try:
            if write == 'unhook':
                claude_hook.disconnect(folder, port)         # лише хук: CLAUDE.md і AGENTS.md не чіпаємо
                st = agents_md.status(folder, version=version)
            elif write == 'claude':
                agents_md.claude_connect(folder)
                st = agents_md.status(folder, version=version)
                hook_error = self._connect_hook(folder, port)
            elif write:
                existed = os.path.lexists(os.path.join(folder, agents_md.NAME))
````

Замінити на:

````python
            return
        version = updater.current_version(UPDATER_ROOT)
        port = self.server.server_port          # порт цього канваса: у команди хуків
        c = agent_clients.ctx(port, UPDATER_ROOT, sp['id'])
        agent_extra = {}
        try:
            if isinstance(write, tuple):
                agent_extra = self._agent_write(folder, c, *write)
                st = agents_md.status(folder, version=version)
            elif write:
                existed = os.path.lexists(os.path.join(folder, agents_md.NAME))
````

Знайти (`app/serve.py`, на `bc2d34c` — рядок 10109):

````python
        deai = UPDATER_ROOT
        self._send_json({'ok': True, 'space': sp['id'], **st, 'claude': agents_md.claude_status(folder),
                         'hook': claude_hook.status(folder, port), **({'hookError': hook_error} if hook_error else {}),
                         'paths': {'deai': deai, 'inbox': os.path.join(deai, 'bin', 'inbox.py'),
                                   'authoring': os.path.join(deai, 'docs', 'modules', 'authoring.md'),
                                   'agents': os.path.join(deai, 'docs', 'agents')}})

    @staticmethod
    def _connect_hook(folder, port):
        """Друга половина «Підключити»: поставити Stop-хук, коли його стан `missing`/`stale` (для `ok`, `elsewhere` і `unreadable` —
        ні: людина не просила, чи хук тут не діє, чи файл не наш). Повертає `None` або код збою (`changed`/`unreadable`): CLAUDE.md
        на цей момент уже підключено, тож збій хука — не збій відповіді."""
        if claude_hook.status(folder, port)['state'] not in ('missing', 'stale'):
            return None
        try:
            claude_hook.connect(folder, port)
        except ValueError as e:
            return 'changed' if str(e) == 'changed' else 'unreadable'   # у `hookError` — лише відомі коди, не вільний текст
        except OSError:
            return 'unreadable'
        return None

    def _agent_guide_get(self):
````

Замінити на:

````python
        deai = UPDATER_ROOT
        self._send_json({'ok': True, 'space': sp['id'], **st, 'claude': agents_md.claude_status(folder),
                         'hook': claude_hook.status(folder, port), 'agents': agent_clients.agents(folder, c), **agent_extra,
                         'paths': {'deai': deai, 'inbox': os.path.join(deai, 'bin', 'inbox.py'),
                                   'authoring': os.path.join(deai, 'docs', 'modules', 'authoring.md'),
                                   'agents': os.path.join(deai, 'docs', 'agents'), 'mcp': agent_clients.script(c)}})

    @staticmethod
    def _agent_write(folder, c, agent, on):
        """Дія рядка агента: `{agent, state}` після запису; збій — ще й `agentError` (лише відомі коди, не вільний текст)."""
        try:
            st = (agent_clients.connect if on else agent_clients.disconnect)(folder, agent, c)
            return {'agent': agent, 'state': st['state']}
        except (ValueError, OSError) as e:
            code = 'changed' if isinstance(e, ValueError) and str(e) == 'changed' else 'unreadable'
            return {'agent': agent, 'state': agent_clients.status(folder, agent, c)['state'], 'agentError': code}

    def _agent_guide_get(self):
````

Знайти (`app/serve.py`, на `bc2d34c` — рядок 11576):

````python
    як був (старіший сервер, що тримає порт, не бачить простору, якого не розуміє). Далі міграція (не кидає, ізольовані прогони
    пропускає), далі явний запис `static-publish` наявним просторам (`spaces.materialize_static_publish`, ідемпотентно), і лише потім `serve_forever`: зʼєднання тим часом чекають у черзі, запит обслуговується вже після міграції.
    Далі — фонове оновлення застарілих блоків AGENTS.md (`agent_guide.refresh_spaces`, той самий гейт ізоляції)."""
    srv = make_server(port)
    updater.snapshot_restart()            # знімок «як запущено» — до будь-якого chdir (для `execv` після оновлення)
````

Замінити на:

````python
    як був (старіший сервер, що тримає порт, не бачить простору, якого не розуміє). Далі міграція (не кидає, ізольовані прогони
    пропускає), далі явний запис `static-publish` наявним просторам (`spaces.materialize_static_publish`, ідемпотентно), і лише потім `serve_forever`: зʼєднання тим часом чекають у черзі, запит обслуговується вже після міграції.
    Далі — фонове оновлення застарілих блоків AGENTS.md (`agent_guide.refresh_spaces`) і агентів у стані `old`
    (`agent_clients.upgrade_spaces`), той самий гейт ізоляції."""
    srv = make_server(port)
    updater.snapshot_restart()            # знімок «як запущено» — до будь-якого chdir (для `execv` після оновлення)
````

Знайти (`app/serve.py`, на `bc2d34c` — рядок 11601):

````python
        print('agents-md: крок пропущено (%s)' % type(e).__name__, file=sys.stderr)
    try:
        updater.start_background(_updater())          # перша перевірка тегів через ~5 с, далі раз на 6 год; не валить старт
    except Exception as e:  # noqa: BLE001
````

Замінити на:

````python
        print('agents-md: крок пропущено (%s)' % type(e).__name__, file=sys.stderr)
    try:
        if not (isolation.isolated() and isolation.real_home(spaces.home())):
            # Агенти, підключені старішим Deai (`old`: частина наших записів для цього порту), доповнюються до повного пакета (план В).
            threading.Thread(target=_in_space(agent_clients.upgrade_spaces), args=(srv.server_address[1], UPDATER_ROOT),
                             name='agents-upgrade', daemon=True).start()
    except Exception as e:  # noqa: BLE001 — крок не валить старт
        print('агенти: крок пропущено (%s)' % type(e).__name__, file=sys.stderr)
    try:
        updater.start_background(_updater())          # перша перевірка тегів через ~5 с, далі раз на 6 год; не валить старт
    except Exception as e:  # noqa: BLE001
````

- [ ] **Step 4: Запустити — зелене, і сусіди**

  ```bash
  for f in test_agents_md.py test_first_run_serve.py test_agent_guide.py test_claude_hook_e2e.py test_claude_md.py test_spaces_serve.py test_agent_guide_coverage.py test_agent_clients.py; do T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p "$f" 2>&1 | tail -3; done
  ```

  Очікується: усі `OK`: `test_agents_md` — 68, `test_first_run_serve` — 11, `test_agent_guide` — 86, `test_claude_hook_e2e` — 5, `test_claude_md` — 10, `test_spaces_serve` — 170, `test_agent_guide_coverage` — 22, `test_agent_clients` — 56.

- [ ] **Step 5: Коміт**

  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agents): POST /api/agents-md {agent, connect} — пакет агента, синоніми 0.41, agentError; GET дає agents і paths.mcp; на старті канвас доповнює агентів old" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/serve.py tests/test_agents_md.py tests/test_first_run_serve.py tests/test_agent_guide.py
  ```

---

## Task 3: Рядки агентів у Налаштуваннях

**Files:**
- Modify: `tests/setup-model.test.mjs`, `tests/agents-view.test.mjs`, `tests/connections-wiring.test.mjs`
- Modify: `app/setup-model.js`, `app/first-run.js`, `app/agents-view.js`, `app/app.js`, `app/i18n.js`, `app/styles.css`, `tests/_ds-ratchet.json`

- [ ] **Step 1: Тести моделі, розмітки й проводки.** `agentRows`: кнопка, значок і слово за кожним станом, порядок не залежить від станів, нікого не знайдено; `agentToastKey`: збій сильніший за все, тост — за кнопкою; `otherAgentConfig`: запис `deai` з `--space`; `agentRowsHTML`: рядки, «Які файли пише Deai», «Інший агент», `data-agent`/`data-state`/`data-connect`; проводка: `POST {space, agent, connect}`, тост за відповіддю, збій — перечитування, старі функції рядка «Claude Code» прибрано.

Знайти (`tests/setup-model.test.mjs`, на `bc2d34c` — рядок 2):

````js
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { PW_STATE_KEY, claudeRow, claudeToastKey, unhookToastKey, pwItem, pwLine, runCommand, shotsBlock, shq } from "../app/setup-model.js";

test("shotsBlock: бракує Playwright чи Chromium — рядок, причина й команда; без Node — без команди; решта — нічого не блокує", () => {
````

Замінити на:

````js
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { PW_STATE_KEY, agentRows, agentToastKey, otherAgentConfig, pwItem, pwLine, runCommand, shotsBlock, shq } from "../app/setup-model.js";

test("shotsBlock: бракує Playwright чи Chromium — рядок, причина й команда; без Node — без команди; решта — нічого не блокує", () => {
````

Знайти (`tests/setup-model.test.mjs`, на `bc2d34c` — рядок 13):

````js
});

const MD = { code: "CLAUDE.md", textKey: "frClaudeWillMd" };
const HOOK = { code: ".claude/settings.local.json", textKey: "frClaudeWillHook" };
const row = (icon, textKey, items = [], button = null) => ({ icon, tone: icon === "check" ? "ok" : "warn", textKey, items, button });
const H = (state) => ({ state });

test("claudeRow, старий сервер без `hook`: як у 0.33.0 — текст про CLAUDE.md, «Підключити» для missing і no-import", () => {
  assert.deepEqual(claudeRow({ state: "ok" }), row("check", "frClaudeOk"));
  assert.deepEqual(claudeRow({ state: "missing" }), row("warn", "frClaudeMissing", [], "connect"));
  assert.deepEqual(claudeRow({ state: "no-import" }), row("warn", "frClaudeNoImport", [], "connect"));
  assert.deepEqual(claudeRow({ state: "ok" }, undefined), row("check", "frClaudeOk"));
  assert.deepEqual(claudeRow({ state: "ok" }, { state: "weird" }), row("check", "frClaudeOk"), "невідомий стан хука — як старий сервер");
});

test("claudeRow, стан 1: CLAUDE.md не підключено — список (CLAUDE.md і, коли хук missing/stale, хук), кнопка «Підключити»", () => {
  for (const cs of ["missing", "no-import"]) {
    assert.deepEqual(claudeRow({ state: cs }, H("missing")), row("warn", null, [MD, HOOK], "connect"));
    assert.deepEqual(claudeRow({ state: cs }, H("stale")), row("warn", null, [MD, HOOK], "connect"));
    for (const hs of ["ok", "elsewhere", "unreadable"]) {
      assert.deepEqual(claudeRow({ state: cs }, H(hs)), row("warn", null, [MD], "connect"), `${cs}/${hs}: хука в списку нема`);
    }
  }
});

test("claudeRow, стани 2–6: CLAUDE.md ok — хук missing / ok / stale / elsewhere / unreadable", () => {
  const ok = { state: "ok" };
  assert.deepEqual(claudeRow(ok, H("missing")), row("warn", null, [HOOK], "connect"));
  assert.deepEqual(claudeRow(ok, H("ok")), row("check", "frClaudeHookOk", [], "disconnect"));
  assert.deepEqual(claudeRow(ok, H("stale")), row("warn", "frClaudeHookStale", [], "update"));
  assert.deepEqual(claudeRow(ok, H("elsewhere")), row("warn", "frClaudeHookElsewhere"));
  assert.deepEqual(claudeRow(ok, H("unreadable")), row("warn", "frClaudeHookUnreadable"));
});

test("claudeRow: CLAUDE.md не читається — як зараз (без кнопки й списку), хук неважливий; стану нема — null", () => {
  for (const hook of [undefined, H("missing"), H("ok"), H("stale"), H("elsewhere"), H("unreadable")]) {
    assert.deepEqual(claudeRow({ state: "unreadable" }, hook), row("warn", "frClaudeUnreadable"));
  }
  assert.equal(claudeRow(undefined), null);
  assert.equal(claudeRow(undefined, H("ok")), null);
  assert.equal(claudeRow({ state: "weird" }, H("ok")), null);
});

test("claudeRow: усі ключі рядка є в обох мовах", () => {
  const keys = new Set(["frClaudeTitle", "frClaudeConnect", "frClaudeUpdate", "frClaudeDisconnect", "frClaudeConnected",
    "frClaudeFailed", "frHookConnected", "frHookDisconnected", "frHookFailed"]);
  for (const cs of ["ok", "missing", "no-import", "unreadable"]) {
    for (const hook of [undefined, H("ok"), H("missing"), H("stale"), H("elsewhere"), H("unreadable")]) {
      const r = claudeRow({ state: cs }, hook);
      if (r.textKey) keys.add(r.textKey);
      for (const i of r.items) keys.add(i.textKey);
    }
  }
  for (const lang of ["uk", "en"]) for (const k of keys) assert.ok(DICT[lang][k] !== undefined, `${lang}: немає ключа ${k}`);
});

````

Замінити на:

````js
});

/* ── Рядки агентів (план В підключення агентів): `agents` з `GET /api/agents-md` → рядки Налаштувань ───────────── */
const FILES = ["CLAUDE.md", ".claude/settings.local.json", ".mcp.json"];
const AG = (state, o = {}) => ({ id: "claude", name: "Claude Code", state, word_file: null, files: FILES, ours: false, detected: true, ...o });
const R = (state, icon, tone, word, button, files = FILES) => ({ id: "claude", name: "Claude Code", state, files, icon, tone, word, button });

test("agentRows: значок, слово й кнопка за кожним станом", () => {
  assert.deepEqual(agentRows([AG("ok")]), [R("ok", "check", "ok", null, "disconnect")]);
  assert.deepEqual(agentRows([AG("missing")]), [R("missing", "dot", null, { key: "frAgentMissing", file: "" }, "connect")],
    "не підключено — нейтральна крапка, не попередження");
  for (const st of ["old", "stale"]) {
    assert.deepEqual(agentRows([AG(st)]), [R(st, "warn", "warn", { key: "frAgentNeedsUpdate", file: "" }, "update")], st);
  }
  assert.deepEqual(agentRows([AG("shared", { word_file: ".mcp.json" })]),
    [R("shared", "warn", "warn", { key: "frAgentShared", file: ".mcp.json" }, "disconnect")]);
  assert.deepEqual(agentRows([AG("unreadable", { word_file: ".mcp.json" })]),
    [R("unreadable", "warn", "warn", { key: "frAgentUnreadable", file: ".mcp.json" }, null)]);
  assert.deepEqual(agentRows([AG("elsewhere")]), [R("elsewhere", "warn", "warn", { key: "frAgentElsewhere", file: "" }, null)]);
});

test("agentRows: unreadable і elsewhere мають «Відключити», лише коли наш запис уже є", () => {
  for (const st of ["unreadable", "elsewhere"]) {
    assert.equal(agentRows([AG(st, { ours: true })])[0].button, "disconnect", st);
    assert.equal(agentRows([AG(st, { ours: "yes" })])[0].button, null, `${st}: лише true`);
  }
});

test("agentRows: порядок — порядок відповіді, від станів не залежить; сміття — пропуск", () => {
  const list = [AG("ok", { id: "kiro", name: "Kiro" }), AG("missing"), AG("stale", { id: "zed", name: "Zed" })];
  assert.deepEqual(agentRows(list).map((r) => r.id), ["kiro", "claude", "zed"]);
  assert.deepEqual(agentRows([AG("weird"), { id: 1, name: "x", state: "ok" }, { id: "x", state: "ok" }, null, AG("ok", { files: "x" })]),
    [R("ok", "check", "ok", null, "disconnect", [])]);
  assert.deepEqual(agentRows([AG("ok", { files: ["a", 2, null] })])[0].files, ["a"]);
  for (const v of [undefined, null, {}, "x"]) assert.deepEqual(agentRows(v), []);
});

test("agentToastKey: збій чи відповідь без state — «не вдалося»; інакше — за натиснутою кнопкою", () => {
  assert.equal(agentToastKey({ state: "ok" }, "connect"), "frAgentConnected");
  assert.equal(agentToastKey({ state: "ok" }, "update"), "frAgentUpdated");
  assert.equal(agentToastKey({ state: "missing" }, "disconnect"), "frAgentDisconnected");
  assert.equal(agentToastKey({ state: "missing", agentError: "changed" }, "connect"), "frAgentFailed");
  assert.equal(agentToastKey({ hook: { state: "ok" } }, "connect"), "frAgentFailed", "старий сервер без state");
  assert.equal(agentToastKey(null, "connect"), "frAgentFailed");
});

test("otherAgentConfig: сервер deai для списку серверів MCP; без шляху чи простору — порожньо", () => {
  assert.deepEqual(JSON.parse(otherAgentConfig("/opt/deai/bin/deai-mcp.py", "studio")),
    { mcpServers: { deai: { command: "python3", args: ["/opt/deai/bin/deai-mcp.py", "--space", "studio"] } } });
  for (const [p, sp] of [["", "s"], [null, "s"], ["/x", ""], ["/x", undefined]]) assert.equal(otherAgentConfig(p, sp), "");
});

test("рядки агентів: усі ключі слів, кнопок і тостів є в обох мовах; слова з файлом і тости з назвою — функції", () => {
  const keys = ["frAgentOk", "frAgentMissing", "frAgentNeedsUpdate", "frAgentShared", "frAgentUnreadable", "frAgentElsewhere",
    "frAgentConnect", "frAgentUpdate", "frAgentDisconnect", "frAgentsFiles", "frAgentsNone", "frAgentOther", "frAgentOtherCopy",
    "frAgentConnected", "frAgentUpdated", "frAgentDisconnected", "frAgentFailed", "frAgentOtherCopied"];
  for (const st of ["ok", "missing", "old", "stale", "shared", "unreadable", "elsewhere"]) {
    for (const r of agentRows([AG(st, { ours: true })])) if (r.word) assert.ok(keys.includes(r.word.key), r.word.key);
  }
  for (const lang of ["uk", "en"]) {
    for (const k of keys) assert.ok(DICT[lang][k] !== undefined, `${lang}: немає ключа ${k}`);
    assert.equal(DICT[lang].frAgentShared(".mcp.json").startsWith(".mcp.json "), true);
    assert.match(DICT[lang].frAgentFailed("Codex"), /Codex/);
    for (const k of Object.keys(DICT[lang])) assert.doesNotMatch(k, /^fr(Claude|Hook)/, `${lang}: ключ рядка 0.33–0.41 лишився: ${k}`);
  }
});

````

Знайти (`tests/setup-model.test.mjs`, на `bc2d34c` — рядок 100):

````js
  assert.deepEqual(PW_STATE_KEY, { set: "frPwSet", unset: "frPwUnset", unknown: "frPwUnknown" });
});

test("claudeToastKey: збій хука (hookError) сильніший за ok; старий сервер і elsewhere/unreadable — тост CLAUDE.md", () => {
  assert.equal(claudeToastKey({ hookError: "changed", hook: { state: "ok" } }), "frHookFailed");
  assert.equal(claudeToastKey({ hookError: "unreadable", hook: { state: "missing" } }), "frHookFailed");
  assert.equal(claudeToastKey({ hook: { state: "ok" } }), "frHookConnected");
  assert.equal(claudeToastKey({ claude: { state: "ok" } }), "frClaudeConnected", "старий сервер без hook");
  for (const state of ["elsewhere", "unreadable", "missing", "stale"]) assert.equal(claudeToastKey({ hook: { state } }), "frClaudeConnected", state);
});

test("unhookToastKey: з hookError — збій, без нього — «Хук відключено»", () => {
  assert.equal(unhookToastKey({ hookError: "changed" }), "frHookFailed");
  assert.equal(unhookToastKey({ hook: { state: "missing" } }), "frHookDisconnected");
  assert.equal(unhookToastKey({}), "frHookDisconnected");
});
````

Замінити на:

````js
  assert.deepEqual(PW_STATE_KEY, { set: "frPwSet", unset: "frPwUnset", unknown: "frPwUnknown" });
});
````

Знайти (`tests/agents-view.test.mjs`, на `bc2d34c` — рядок 161):

````js
});

test("AGENTS.md: «Claude Code» — галочка для ok; «Підключити» для missing і no-import; unreadable — без кнопки", () => {
  const ok = agentsBodyHTML(A({ state: "ok" }));
  assert.match(ok, /data-claude="ok"><span class="fr-ic fr-ic--ok">/);
  assert.doesNotMatch(ok, /data-v="claude"/);
  for (const state of ["missing", "no-import"]) {
    assert.match(agentsBodyHTML(A({ state })), new RegExp(`data-claude="${state}"[\\s\\S]*data-v="claude"[^>]*>Підключити<`));
  }
  assert.match(agentsBodyHTML(A({ state: "missing" }), true), /data-v="claude" disabled/);
  const un = agentsBodyHTML(A({ state: "unreadable" }));
  assert.match(un, /не читається/);
  assert.doesNotMatch(un, /data-v="claude"/);
});

test("AGENTS.md: файла ще нема — рядки є й над «Створити»; старий сервер без `claude` — лише «Запуск агента»", () => {
  const nofile = agentsBodyHTML(A({ state: "missing" }, { exists: false, hasBlock: false, text: "", block: null }));
  assert.match(nofile, /fr-run[\s\S]*data-v="create"/);
  const old = agentsBodyHTML(A(undefined));
  assert.match(old, /fr-run-cmd/);
  assert.doesNotMatch(old, /data-claude/);
});

/* ── Stop-хук Claude Code (23.11.2026): рядок «Claude Code» із двома файлами ────────────────────────────── */
const HK = (state) => ({ state, path: "/Users/a/deai-work/p/.claude/settings.local.json" });
const withHook = (claude, hook, busy = false) => agentsBodyHTML(A({ state: claude }, { hook: HK(hook) }), busy);
const lis = (h) => (h.match(/<li><code>/g) ?? []).length;

test("рядок «Claude Code», стан 1: CLAUDE.md не підключено — список із двох файлів, «Підключити»", () => {
  const h = withHook("missing", "missing");
  assert.match(h, /data-claude="missing" data-hook="missing"/);
  assert.match(h, /<ul class="fr-will"><li><code>CLAUDE\.md<\/code> — рядок @AGENTS\.md<\/li>/);
  assert.match(h, /<li><code>\.claude\/settings\.local\.json<\/code> — правки Claude в історії як AI, лише на цьому компʼютері<\/li>/);
  assert.equal(lis(h), 2);
  assert.match(h, /data-v="claude"[^>]*>Підключити</);
  assert.doesNotMatch(h, /data-v="unhook"/);
  assert.doesNotMatch(h, /Claude Code прочитає|Поруч нема CLAUDE\.md/, "без пояснювальних підписів: список — це згода");
});

test("рядок «Claude Code», стан 2: CLAUDE.md ok, хук missing — один пункт, «Підключити»", () => {
  const h = withHook("ok", "missing");
  assert.equal(lis(h), 1);
  assert.match(h, /<li><code>\.claude\/settings\.local\.json<\/code>/);
  assert.match(h, /data-v="claude"[^>]*>Підключити</);
});

test("рядок «Claude Code», стан 3: обидва ok — галочка, текст, «Відключити» (знімає лише хук), списку нема", () => {
  const h = withHook("ok", "ok");
  assert.match(h, /data-claude="ok" data-hook="ok"><span class="fr-ic fr-ic--ok">/);
  assert.match(h, /Читає AGENTS\.md; його правки в історії — як AI\./);
  assert.match(h, /data-v="unhook"[^>]*>Відключити</);
  assert.doesNotMatch(h, /fr-will|data-v="claude"/);
  assert.match(withHook("ok", "ok", true), /data-v="unhook" disabled/);
});

test("рядок «Claude Code», стан 4: хук stale — текст про порт і «Оновити» (та сама дія, що «Підключити»)", () => {
  const h = withHook("ok", "stale");
  assert.match(h, /Хук веде на інший порт канваса\./);
  assert.match(h, /data-v="claude"[^>]*>Оновити</);
  assert.doesNotMatch(h, /fr-will/);
});

test("рядок «Claude Code», стани 5 і 6: elsewhere і unreadable — пояснення без кнопки", () => {
  const el = withHook("ok", "elsewhere");
  assert.match(el, /Читає AGENTS\.md\. Хук тут не діє: тека простору всередині іншого git-репозиторію\./);
  assert.doesNotMatch(el, /data-v="(claude|unhook)"/);
  const un = withHook("ok", "unreadable");
  assert.match(un, /\.claude\/settings\.local\.json не читається \(симлінк, тека чи не JSON\)\./);
  assert.doesNotMatch(un, /data-v="(claude|unhook)"/);
});

test("рядок «Claude Code»: CLAUDE.md не читається — як було, без кнопки; старий сервер — без data-hook", () => {
  const h = withHook("unreadable", "ok");
  assert.match(h, /не читається/);
  assert.doesNotMatch(h, /data-v="(claude|unhook)"|fr-will/);
  assert.doesNotMatch(agentsBodyHTML(A({ state: "ok" })), /data-hook/);
});

test("рядок «Claude Code»: англійською ті самі стани", () => {
  setLang("en");
  const h = withHook("missing", "missing");
  assert.match(h, /<li><code>CLAUDE\.md<\/code> — the line @AGENTS\.md<\/li>/);
  assert.match(h, /data-v="claude"[^>]*>Connect</);
  assert.match(withHook("ok", "ok"), /data-v="unhook"[^>]*>Disconnect</);
  assert.match(withHook("ok", "stale"), /data-v="claude"[^>]*>Update</);
});

test("рядок «Claude Code»: «Підключити» і «Оновити» заблоковані, поки busy", () => {
  assert.match(withHook("ok", "missing", true), /data-v="claude" disabled/);
  assert.match(withHook("missing", "missing", true), /data-v="claude" disabled/);
  assert.match(withHook("ok", "stale", true), /data-v="claude" disabled/);
});

test("рядок «Claude Code»: ворожі state не потрапляють у розмітку сирими", () => {
  for (const [c, h] of [['"><x', "ok"], ["ok", '"><x'], ['"><x', '"><x']]) {
    assert.doesNotMatch(withHook(c, h), /<x/, `${c}/${h}`);
  }
});
````

Замінити на:

````js
});

/* ── Рядки агентів (план В підключення агентів): рядок кожного агента, «Які файли пише Deai», «Інший агент» ────────── */
const PATHS = { mcp: "/opt/deai/bin/deai-mcp.py" };
const AGT = (id, name, state, o = {}) => ({ id, name, state, word_file: null, files: [`.${id}/a.json`], ours: false, detected: true, ...o });
const withAgents = (agents, busy = false, o = {}) => agentsBodyHTML(A(undefined, { agents, paths: PATHS, space: "studio", ...o }), busy);
const rowOf = (h, id) => h.split('<div class="set-row"').find((x) => x.startsWith(` data-agent="${id}"`)) ?? "";
const agentBtn = (h, id) => /<button[^>]*data-v="agent"[^>]*>[^<]*</.exec(rowOf(h, id))?.[0] ?? null;

test("рядок агента, не підключено: нейтральна крапка, «не підключено» й головна «Підключити»", () => {
  const r = rowOf(withAgents([AGT("claude", "Claude Code", "missing")]), "claude");
  assert.match(r, /^ data-agent="claude" data-state="missing"><span class="fr-ic"><svg[^>]*><use href="#i-dot"\/>/);
  assert.match(r, /<span class="set-row-t">Claude Code<\/span><span class="set-row-s">не підключено<\/span>/);
  assert.equal(agentBtn(withAgents([AGT("claude", "Claude Code", "missing")]), "claude"),
    '<button type="button" class="ctl ctl--pri" data-th="ag" data-v="agent" data-agent="claude" data-connect="1" data-button="connect">Підключити<');
});

test("рядок агента, підключено: зелена галочка з підписом для зчитувача, без слова, тиха «Відключити»", () => {
  const h = withAgents([AGT("codex", "Codex", "ok")]);
  const r = rowOf(h, "codex");
  assert.match(r, /<span class="fr-ic fr-ic--ok" aria-label="підключено"><svg[^>]*><use href="#i-check"\/>/);
  assert.doesNotMatch(r, /set-row-s/);
  assert.match(agentBtn(h, "codex"), /class="ctl ctl--out"[^>]*data-connect="0" data-button="disconnect">Відключити</);
});

test("рядок агента: old і stale — «потрібно оновити» й головна «Оновити» (та сама дія, що «Підключити»)", () => {
  for (const st of ["old", "stale"]) {
    const h = withAgents([AGT("cursor", "Cursor", st)]);
    assert.match(rowOf(h, "cursor"), /fr-ic fr-ic--warn"><svg[^>]*><use href="#i-warn"\/>[\s\S]*потрібно оновити/, st);
    assert.match(agentBtn(h, "cursor"), /class="ctl ctl--pri"[^>]*data-connect="1" data-button="update">Оновити</, st);
  }
});

test("рядок агента: shared — файл у слові й «Відключити»; unreadable й elsewhere — без кнопки, доки нашого нема", () => {
  const sh = withAgents([AGT("gemini", "Gemini CLI", "shared", { word_file: ".gemini/settings.json" })]);
  assert.match(rowOf(sh, "gemini"), /\.gemini\/settings\.json у git — Deai його не змінює/);
  assert.match(agentBtn(sh, "gemini"), />Відключити</);
  const un = withAgents([AGT("zed", "Zed", "unreadable", { word_file: ".zed/settings.json" })]);
  assert.match(rowOf(un, "zed"), /\.zed\/settings\.json не читається/);
  assert.equal(agentBtn(un, "zed"), null);
  assert.match(agentBtn(withAgents([AGT("zed", "Zed", "unreadable", { word_file: ".zed/settings.json", ours: true })]), "zed"), />Відключити</);
  const el = withAgents([AGT("claude", "Claude Code", "elsewhere")]);
  assert.match(rowOf(el, "claude"), /не діє: тека простору в іншому git-репозиторії/);
  assert.equal(agentBtn(el, "claude"), null);
});

test("рядки агентів ідуть у порядку відповіді, за ними «Які файли пише Deai» й «Інший агент» — усе над файлом", () => {
  const h = withAgents([AGT("kiro", "Kiro", "ok"), AGT("claude", "Claude Code", "missing", { files: ["CLAUDE.md", ".mcp.json"] })]);
  const at = (x) => h.indexOf(x);
  assert.ok(at('data-agent="kiro"') < at('data-agent="claude"'));
  assert.ok(at('data-agent="claude"') < at('class="fr-files"'));
  assert.ok(at('class="fr-files"') < at('data-v="othercopy"'));
  assert.ok(at('data-v="othercopy"') < at('class="agm"'));
  assert.match(h, /<details class="fr-files"><summary>Які файли пише Deai<\/summary><dl><dt>Kiro<\/dt><dd><code>\.kiro\/a\.json<\/code><\/dd>/);
  assert.match(h, /<dt>Claude Code<\/dt><dd><code>CLAUDE\.md<\/code> <code>\.mcp\.json<\/code><\/dd><\/dl><\/details>/);
  assert.match(h, /<span class="set-row-t">Інший агент<\/span><\/div><div class="set-row-a"><button type="button" class="ctl ctl--out" data-th="ag" data-v="othercopy"><svg[^>]*><use href="#i-copy"\/><\/svg>Скопіювати налаштування<\/button>/);
});

test("агентів не знайдено: один рядок без кнопки, без розкриття файлів; «Інший агент» лишається", () => {
  const h = withAgents([]);
  assert.match(h, /<span class="set-row-s fr-none">Агентів на цьому компʼютері не знайдено<\/span>/);
  assert.doesNotMatch(h, /fr-files|data-v="agent"/);
  assert.match(h, /data-v="othercopy"/);
});

test("старий сервер без `agents`: лише «Запуск агента»; без шляху сервера MCP — без «Іншого агента»", () => {
  const old = agentsBodyHTML(A(undefined));
  assert.match(old, /fr-run-cmd/);
  assert.doesNotMatch(old, /data-agent=|fr-files|fr-none|othercopy/);
  assert.doesNotMatch(withAgents([AGT("kiro", "Kiro", "ok")], false, { paths: {} }), /othercopy/);
  const nofile = withAgents([AGT("kiro", "Kiro", "missing")], false, { exists: false, hasBlock: false, text: "", block: null });
  assert.match(nofile, /data-agent="kiro"[\s\S]*data-v="create"/, "файла ще нема — рядки є й над «Створити»");
});

test("рядки агентів: кнопки заблоковані, поки busy", () => {
  const h = withAgents([AGT("kiro", "Kiro", "missing"), AGT("zed", "Zed", "ok")], true);
  assert.match(agentBtn(h, "kiro"), / disabled>/);
  assert.match(agentBtn(h, "zed"), / disabled>/);
});

test("рядки агентів англійською", () => {
  setLang("en");
  const h = withAgents([AGT("kiro", "Kiro", "missing"), AGT("zed", "Zed", "ok"), AGT("amp", "Amp", "stale")]);
  assert.match(rowOf(h, "kiro"), /not connected[\s\S]*>Connect</);
  assert.match(rowOf(h, "zed"), /aria-label="connected"[\s\S]*>Disconnect</);
  assert.match(rowOf(h, "amp"), /needs an update[\s\S]*>Update</);
  assert.match(h, /<summary>Which files Deai writes<\/summary>/);
  assert.match(h, /Another agent[\s\S]*Copy the settings/);
});

test("рядки агентів: ворожі назви, стани, файли й id не потрапляють у розмітку сирими", () => {
  const h = withAgents([AGT('"><x', '<x y="1">', "shared", { word_file: "<x>", files: ["<x>"] }), AGT("ok", "Ok", '"><x')]);
  assert.doesNotMatch(h, /<x/);
});
````

Знайти (`tests/connections-wiring.test.mjs`, на `bc2d34c` — рядок 590):

````js
  assert.match(fnc("loadConn"), /connAsk = null;\s*paintHome\(\);\s*\}\s*loadAgents\(\);/, "після перемикання простору — читання AGENTS.md");
  assert.match(fnc("enterHome"), /agentsSt\.spaceId = null; agentsSt\.data = null; agentsSt\.busy = false;/, "свіжий вхід не показує дані попереднього візиту");
  assert.match(fnc("wireHome"), /case 'ag': agentsAction\(v\); break;/);
  const b = fnc("loadAgents");
  assert.match(b, /api\(`\/api\/agents-md\?space=\$\{encodeURIComponent\(sid\)\}`\)/, "явний простір сторінки");
````

Замінити на:

````js
  assert.match(fnc("loadConn"), /connAsk = null;\s*paintHome\(\);\s*\}\s*loadAgents\(\);/, "після перемикання простору — читання AGENTS.md");
  assert.match(fnc("enterHome"), /agentsSt\.spaceId = null; agentsSt\.data = null; agentsSt\.busy = false;/, "свіжий вхід не показує дані попереднього візиту");
  assert.match(fnc("wireHome"), /case 'ag': agentsAction\(v, b\); break;/);
  const b = fnc("loadAgents");
  assert.match(b, /api\(`\/api\/agents-md\?space=\$\{encodeURIComponent\(sid\)\}`\)/, "явний простір сторінки");
````

Знайти (`tests/connections-wiring.test.mjs`, на `bc2d34c` — рядок 623):

````js
});

test("AGENTS.md, рядок «Claude Code»: «Підключити»/«Оновити» — POST {claude:true}, «Відключити» — POST {hook:false}; тост залежить від відповіді", () => {
  const c = fnc("agentsClaude");
  assert.match(c, /claude: true/);
  assert.match(c, /claudeToastKey/, "вибір тосту — у чистій функції setup-model.js");
  const u = fnc("agentsUnhook");
  assert.match(u, /hook: false/);
  assert.match(u, /unhookToastKey/);
  assert.match(fnc("agentsAction"), /v === 'unhook'\) agentsUnhook\(\)/);
  assert.match(fnc("agentsRowCall"), /agentsSt\.seq \+= 1;/, "читання, що летіло до запису, застаріло");
  assert.doesNotMatch(fnc("agentsAction"), /await/, "writeText — у тому ж такті, що й клік");
});
````

Замінити на:

````js
});

test("AGENTS.md, рядки агентів (план В): кнопка рядка — POST {agent, connect}; тост — за відповіддю й кнопкою; «Інший агент» копіює", () => {
  const g = fnc("agentsAgent");
  assert.match(g, /post\('\/api\/agents-md', \{ space: sid, agent: id, connect \}\)/);
  assert.match(g, /toast\(t\(agentToastKey\(data, button\), name\)\)/, "вибір тосту — у чистій функції setup-model.js");
  assert.match(g, /toast\(t\('frAgentFailed', name\)\); loadAgents\(\);/, "збій мережі — тост і перечитування");
  assert.match(g, /adoptHookState\(sid, data\)/, "острів бачить свіжий `hook`");
  assert.match(g, /agentsSt\.seq \+= 1;/, "читання, що летіло до запису, застаріло");
  const a = fnc("agentsAction");
  assert.match(a, /v === 'agent'\) agentsAgent\(b\?\.dataset\.agent, b\?\.dataset\.connect === '1', b\?\.dataset\.button\)/);
  assert.match(a, /v === 'othercopy'\) \{ const cfg = otherAgentConfig\(a\?\.paths\?\.mcp, a\?\.space\); if \(cfg\) agentsCopy\(cfg, 'frAgentOtherCopied', null\); \}/);
  assert.doesNotMatch(a, /await/, "writeText — у тому ж такті, що й клік");
  assert.doesNotMatch(src, /agentsClaude|agentsUnhook|agentsRowCall|claudeToastKey|unhookToastKey/, "рядок «Claude Code» 0.33–0.41 прибрано");
});
````

- [ ] **Step 2: Запустити — падає**

  ```bash
  T=$(mktemp -d); HOME=$T node --test tests/setup-model.test.mjs 2>&1 | grep -E "^# (pass|fail)|SyntaxError" | head -3
  T=$(mktemp -d); HOME=$T node --test tests/agents-view.test.mjs 2>&1 | grep -E "^# (pass|fail)"
  T=$(mktemp -d); HOME=$T node --test tests/connections-wiring.test.mjs 2>&1 | grep -E "^# (pass|fail)"
  ```

  Очікується: `setup-model` — `SyntaxError: The requested module '../app/setup-model.js' does not provide an export named 'agentRows'` (`# pass 0`, `# fail 1`); `agents-view` — `# pass 18`, `# fail 9` (тести рядків агентів, 18–26); `connections-wiring` — `# pass 58`, `# fail 2` (читання AGENTS.md і рядки агентів).

- [ ] **Step 3: Модель рядків** (`setup-model.js`): `AGENT_STATES`, `agentRows`, `agentToastKey`, `otherAgentConfig`; `claudeRow`, `claudeToastKey`, `unhookToastKey` і `WILL_*` прибрано.

Знайти (`app/setup-model.js`, на `bc2d34c` — рядок 15):

````js
}

/** Ключ тосту після «Підключити»/«Оновити» за відповіддю `POST /api/agents-md`: збій хука (`hookError`, 200) сильніший за
    все; хук `ok` — «Підключено»; решта (старий сервер, elsewhere, unreadable) — тост про CLAUDE.md. */
export function claudeToastKey(data) {
  if (data?.hookError) return "frHookFailed";
  return data?.hook?.state === "ok" ? "frHookConnected" : "frClaudeConnected";
}

/** Ключ тосту після «Відключити»: збій хука — `frHookFailed`, інакше «Хук відключено». */
export function unhookToastKey(data) {
  return data?.hookError ? "frHookFailed" : "frHookDisconnected";
}

const WILL_MD = { code: "CLAUDE.md", textKey: "frClaudeWillMd" };
const WILL_HOOK = { code: ".claude/settings.local.json", textKey: "frClaudeWillHook" };
const HOOK_STATES = ["ok", "missing", "stale", "unreadable", "elsewhere"];

/** Рядок «Claude Code» розділу AGENTS.md за `claude` і `hook` з `GET /api/agents-md`; `null` — стану CLAUDE.md нема.
    `{icon, tone, textKey | null, items: [{code, textKey}], button: null | "connect" | "update" | "disconnect"}`.
    `items` — список «що буде записано» (він і є згода людини; тоді пояснювального тексту нема). Старий сервер без `hook`
    (чи невідомий стан) — як у 0.33.0: лише CLAUDE.md. CLAUDE.md не читається — без кнопки, хук неважливий. */
export function claudeRow(claude, hook) {
  const cs = claude?.state;
  if (!["ok", "missing", "no-import", "unreadable"].includes(cs)) return null;
  const row = (icon, textKey, items = [], button = null) => ({ icon, tone: icon === "check" ? "ok" : "warn", textKey, items, button });
  if (cs === "unreadable") return row("warn", "frClaudeUnreadable");
  const hs = HOOK_STATES.includes(hook?.state) ? hook.state : null;
  if (hs === null) {
    if (cs === "ok") return row("check", "frClaudeOk");
    return row("warn", cs === "missing" ? "frClaudeMissing" : "frClaudeNoImport", [], "connect");
  }
  const hookItems = hs === "missing" || hs === "stale" ? [WILL_HOOK] : [];
  if (cs !== "ok") return row("warn", null, [WILL_MD, ...hookItems], "connect");
  switch (hs) {
    case "ok": return row("check", "frClaudeHookOk", [], "disconnect");
    case "missing": return row("warn", null, hookItems, "connect");
    case "stale": return row("warn", "frClaudeHookStale", [], "update");
    case "elsewhere": return row("warn", "frClaudeHookElsewhere");
    default: return row("warn", "frClaudeHookUnreadable");
  }
}

````

Замінити на:

````js
}

const AGENT_STATES = ["ok", "missing", "old", "stale", "shared", "unreadable", "elsewhere"];

/** Рядки агентів розділу AGENTS.md за `agents` з `GET /api/agents-md` (план В підключення агентів):
    `[{id, name, state, files, icon, tone, word, button}]` у порядку відповіді — він не залежить від станів, тож рядок не «стрибає»
    після натискання. `tone` — `null` (не підключено: нейтральна крапка, це не помилка) | `"ok"` | `"warn"`; `word` — `null` (`ok`) чи
    `{key, file}` слова стану під назвою; `button` — `null | "connect" | "update" | "disconnect"`. `unreadable` і `elsewhere` кнопка не
    лікує: «Відключити» в них є, лише коли наш запис уже є (`ours`). Рядок з невідомим станом чи без `id`/`name` — пропуск. */
export function agentRows(agents) {
  if (!Array.isArray(agents)) return [];
  return agents.filter((a) => a && typeof a.id === "string" && typeof a.name === "string" && AGENT_STATES.includes(a.state)).map((a) => {
    const files = Array.isArray(a.files) ? a.files.filter((f) => typeof f === "string") : [];
    const file = typeof a.word_file === "string" ? a.word_file : "";
    const row = (icon, tone, word, button) => ({ id: a.id, name: a.name, state: a.state, files, icon, tone, word, button });
    const off = a.ours === true ? "disconnect" : null;
    switch (a.state) {
      case "ok": return row("check", "ok", null, "disconnect");
      case "missing": return row("dot", null, { key: "frAgentMissing", file }, "connect");
      case "old": case "stale": return row("warn", "warn", { key: "frAgentNeedsUpdate", file }, "update");
      case "shared": return row("warn", "warn", { key: "frAgentShared", file }, "disconnect");
      case "unreadable": return row("warn", "warn", { key: "frAgentUnreadable", file }, off);
      default: return row("warn", "warn", { key: "frAgentElsewhere", file }, off);
    }
  });
}

/** Ключ тосту після дії рядка агента за відповіддю `POST /api/agents-md {agent, connect}`: збій (`agentError`, чи відповідь без
    `state` — старий сервер) — `frAgentFailed`; інакше за кнопкою, яку натиснули. */
export function agentToastKey(data, button) {
  if (!data || data.agentError || typeof data.state !== "string") return "frAgentFailed";
  if (button === "disconnect") return "frAgentDisconnected";
  return button === "update" ? "frAgentUpdated" : "frAgentConnected";
}

/** «Інший агент» → «Скопіювати налаштування»: сервер `deai` для списку серверів MCP будь-якого клієнта (Cline, Goose, …). `""` —
    шляху сервера чи простору нема (старий сервер). */
export function otherAgentConfig(mcpPath, space) {
  if (typeof mcpPath !== "string" || !mcpPath || typeof space !== "string" || !space) return "";
  return JSON.stringify({ mcpServers: { deai: { command: "python3", args: [mcpPath, "--space", space] } } }, null, 2);
}

````

- [ ] **Step 4: Розмітка** (`first-run.js`): `agentRowsHTML` — «Запуск агента», рядок кожного агента, «Які файли пише Deai», «Інший агент».

Знайти (`app/first-run.js`, на `bc2d34c` — рядок 1):

````js
/**
 * «Перший запуск» (0.33.0): розмітка блока промпта на привітанні, знайомства (карта · легенда · цикл), картки ⌘K
 * «Знайомство з канвасом» і рядків «Запуск агента» / «Claude Code» розділу AGENTS.md. Чисті рядки — ні DOM, ні мережі;
 * поводження — `app.js`. Дані (шляхи, команди) — лише через `esc`; `kbdText` пропускає `<kbd>` лише з НАШИХ рядків словника.
 */
````

Замінити на:

````js
/**
 * «Перший запуск» (0.33.0): розмітка блока промпта на привітанні, знайомства (карта · легенда · цикл), картки ⌘K
 * «Знайомство з канвасом» і рядків «Запуск агента» й агентів розділу AGENTS.md. Чисті рядки — ні DOM, ні мережі;
 * поводження — `app.js`. Дані (шляхи, команди) — лише через `esc`; `kbdText` пропускає `<kbd>` лише з НАШИХ рядків словника.
 */
````

Знайти (`app/first-run.js`, на `bc2d34c` — рядок 7):

````js
import { ico } from "./icons.js";
import { t } from "./i18n.js";
import { claudeRow, runCommand } from "./setup-model.js";

/** Текст словника з `[[X]]` → екранований, з `<kbd>X</kbd>`. */
````

Замінити на:

````js
import { ico } from "./icons.js";
import { t } from "./i18n.js";
import { agentRows, otherAgentConfig, runCommand } from "./setup-model.js";

/** Текст словника з `[[X]]` → екранований, з `<kbd>X</kbd>`. */
````

Знайти (`app/first-run.js`, на `bc2d34c` — рядок 70):

````js
}

/** Рядки «Запуск агента» і «Claude Code» над файлом у розділі AGENTS.md. `a` — відповідь `GET /api/agents-md`. */
export function agentRowsHTML(a, busy = false) {
  const cmd = runCommand(a?.path);
  const row = claudeRow(a?.claude, a?.hook);
  if (!cmd && !row) return "";
  const run = cmd
    ? `<div class="set-row"><span class="fr-ic">${ico("code", 16)}</span><div class="set-row-l"><span class="set-row-t">${esc(t("frRunTitle"))}</span>`
````

Замінити на:

````js
}

/** Рядки над файлом у розділі AGENTS.md: «Запуск агента», рядок кожного агента з `agents` (план В: кнопка рядка — `data-v="agent"` з
    `data-agent`, `data-connect`, `data-button`), «Які файли пише Deai» (чи «Агентів … не знайдено») і «Інший агент». `a` — відповідь
    `GET /api/agents-md`; старий сервер без `agents` — лише «Запуск агента». */
export function agentRowsHTML(a, busy = false) {
  const cmd = runCommand(a?.path);
  const known = Array.isArray(a?.agents);        // старий сервер без `agents` — лише «Запуск агента»
  if (!cmd && !known) return "";
  const run = cmd
    ? `<div class="set-row"><span class="fr-ic">${ico("code", 16)}</span><div class="set-row-l"><span class="set-row-t">${esc(t("frRunTitle"))}</span>`
````

Знайти (`app/first-run.js`, на `bc2d34c` — рядок 80):

````js
      + `<div class="set-row-a"><button type="button" class="ctl ctl--out" data-th="ag" data-v="runcopy">${ico("copy")}${esc(t("frCopy"))}</button></div></div>`
    : "";
  // кнопка → [data-v, ключ підпису]: «Підключити» і «Оновити» — та сама дія (`{claude: true}`), «Відключити» знімає лише хук
  const BTN = { connect: ["claude", "frClaudeConnect"], update: ["claude", "frClaudeUpdate"], disconnect: ["unhook", "frClaudeDisconnect"] };
  const btn = row?.button ? BTN[row.button] : null;
  const will = row?.items.length
    ? `<ul class="fr-will">${row.items.map((i) => `<li><code>${esc(i.code)}</code> — ${esc(t(i.textKey))}</li>`).join("")}</ul>`
    : "";
  const cl = row
    ? `<div class="set-row" data-claude="${esc(a.claude.state)}"${a.hook?.state ? ` data-hook="${esc(a.hook.state)}"` : ""}>`
      + `<span class="fr-ic fr-ic--${row.tone}">${ico(row.icon, 16)}</span>`
      + `<div class="set-row-l"><span class="set-row-t">${esc(t("frClaudeTitle"))}</span>`
      + (row.textKey ? `<span class="set-row-s">${esc(t(row.textKey))}</span>` : "") + will + `</div>`
      + (btn ? `<div class="set-row-a"><button type="button" class="ctl ctl--out" data-th="ag" data-v="${btn[0]}"${busy ? " disabled" : ""}>${esc(t(btn[1]))}</button></div>` : "")
      + `</div>`
    : "";
  return `<div class="set-rows fr-run">${run}${cl}</div>`;
}
````

Замінити на:

````js
      + `<div class="set-row-a"><button type="button" class="ctl ctl--out" data-th="ag" data-v="runcopy">${ico("copy")}${esc(t("frCopy"))}</button></div></div>`
    : "";
  if (!known) return `<div class="set-rows fr-run">${run}</div>`;
  const rows = agentRows(a.agents);
  const dis = busy ? " disabled" : "";
  // кнопка → [ключ підпису, вигляд]: «Підключити» й «Оновити» — головні (наступний крок), «Відключити» — тиха
  const BTN = { connect: ["frAgentConnect", "ctl--pri"], update: ["frAgentUpdate", "ctl--pri"], disconnect: ["frAgentDisconnect", "ctl--out"] };
  const agentRow = (r) => {
    const b = r.button ? BTN[r.button] : null;
    return `<div class="set-row" data-agent="${esc(r.id)}" data-state="${esc(r.state)}">`
      + `<span class="fr-ic${r.tone ? ` fr-ic--${r.tone}` : ""}"${r.tone === "ok" ? ` aria-label="${esc(t("frAgentOk"))}"` : ""}>${ico(r.icon, 16)}</span>`
      + `<div class="set-row-l"><span class="set-row-t">${esc(r.name)}</span>`
      + (r.word ? `<span class="set-row-s">${esc(t(r.word.key, r.word.file))}</span>` : "") + `</div>`
      + (b ? `<div class="set-row-a"><button type="button" class="ctl ${b[1]}" data-th="ag" data-v="agent" data-agent="${esc(r.id)}"`
        + ` data-connect="${r.button === "disconnect" ? "0" : "1"}" data-button="${r.button}"${dis}>${esc(t(b[0]))}</button></div>` : "")
      + `</div>`;
  };
  const files = rows.length
    ? `<div class="set-row"><span class="fr-ic">${ico("doc", 16)}</span><div class="set-row-l"><details class="fr-files"><summary>${esc(t("frAgentsFiles"))}</summary><dl>`
      + rows.map((r) => `<dt>${esc(r.name)}</dt><dd>${r.files.map((f) => `<code>${esc(f)}</code>`).join(" ")}</dd>`).join("")
      + `</dl></details></div></div>`
    : `<div class="set-row"><span class="fr-ic">${ico("agent", 16)}</span><div class="set-row-l"><span class="set-row-s fr-none">${esc(t("frAgentsNone"))}</span></div></div>`;
  const other = otherAgentConfig(a?.paths?.mcp, a?.space)
    ? `<div class="set-row"><span class="fr-ic">${ico("puzzle", 16)}</span><div class="set-row-l"><span class="set-row-t">${esc(t("frAgentOther"))}</span></div>`
      + `<div class="set-row-a"><button type="button" class="ctl ctl--out" data-th="ag" data-v="othercopy">${ico("copy")}${esc(t("frAgentOtherCopy"))}</button></div></div>`
    : "";
  return `<div class="set-rows fr-run">${run}${rows.map(agentRow).join("")}${files}${other}</div>`;
}
````

- [ ] **Step 5: Докстрінг `agents-view.js`.**

Знайти (`app/agents-view.js`, на `bc2d34c` — рядок 3):

````js
 * Стан `a` — відповідь `GET /api/agents-md` ({exists, hasBlock, outdated, newer, version, fileVersion, block, own, path}) або
 * `{loading: true}` / `{failed: {code}}`. Кнопки — `data-th="ag"` + `data-v` (`copy`, `copypath`, `update`, `create`, `retry`);
 * поводження — в `app.js`. Увесь вміст файла екранується. (0.33.0) Над файлом — рядки «Запуск агента» і «Claude Code»
 * (`agentRowsHTML`, `first-run.js`); кнопки `runcopy`, `claude`.
 */
import { esc } from "./esc.js";
````

Замінити на:

````js
 * Стан `a` — відповідь `GET /api/agents-md` ({exists, hasBlock, outdated, newer, version, fileVersion, block, own, path}) або
 * `{loading: true}` / `{failed: {code}}`. Кнопки — `data-th="ag"` + `data-v` (`copy`, `copypath`, `update`, `create`, `retry`);
 * поводження — в `app.js`. Увесь вміст файла екранується. (0.33.0) Над файлом — рядки «Запуск агента» й агентів (план В,
 * `agentRowsHTML`, `first-run.js`); кнопки `runcopy`, `agent`, `othercopy`.
 */
import { esc } from "./esc.js";
````

- [ ] **Step 6: Поводження** (`app.js`): імпорт, `agentsAction(v, b)`, `agentsCopy` — селектор необовʼязковий (`null` для «Іншого агента»), `agentsAgent` замість `agentsRowCall`/`agentsClaude`/`agentsUnhook`, дії `agent` і `othercopy`.

Знайти (`app/app.js`, на `bc2d34c` — рядок 112):

````js
import { createFindBar } from './find-bar.js';
import { EMPTY_LOC, classifyTask, hasPlace, parseLocation } from './location-model.js';
import { claudeToastKey, runCommand, unhookToastKey } from './setup-model.js';
import {
  formFields, formPatch, initialForm, isDirty, missingRequired, refusalView, roleCardId, roleHolders,
````

Замінити на:

````js
import { createFindBar } from './find-bar.js';
import { EMPTY_LOC, classifyTask, hasPlace, parseLocation } from './location-model.js';
import { agentToastKey, otherAgentConfig, runCommand } from './setup-model.js';
import {
  formFields, formPatch, initialForm, isDirty, missingRequired, refusalView, roleCardId, roleHolders,
````

Знайти (`app/app.js`, на `bc2d34c` — рядок 6284):

````js
      /* Розділ «Налаштувань» (ліва навігація): перемальовка без перезапиту модулів. */
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'upd') pollUpdate(); } break;
      case 'ag': agentsAction(v); break;
      /* «Застосунок»: мова (як ⌘K), «Встановити» (жест кліку → `prompt()`), оновлення (перевірка / діалог). Фокус після перемальовки — на
         тому, що людина щойно натиснула (кнопка «Перевірити зараз» на час запиту вимкнена й фокус повертає `checkUpdateNow`). */
````

Замінити на:

````js
      /* Розділ «Налаштувань» (ліва навігація): перемальовка без перезапиту модулів. */
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'upd') pollUpdate(); } break;
      case 'ag': agentsAction(v, b); break;
      /* «Застосунок»: мова (як ⌘K), «Встановити» (жест кліку → `prompt()`), оновлення (перевірка / діалог). Фокус після перемальовки — на
         тому, що людина щойно натиснула (кнопка «Перевірити зараз» на час запиту вимкнена й фокус повертає `checkUpdateNow`). */
````

Знайти (`app/app.js`, на `bc2d34c` — рядок 6526):

````js
/** Кладе текст у буфер. Виклик `writeText` — синхронно з кліку (жест). Відмова (не-https, права) — виділяємо текст, щоб скопіювати руками. */
function agentsCopy(text, doneKey, selector) {
  const sel = () => { const n = homeNode()?.querySelector(selector); if (n) getSelection()?.selectAllChildren(n); };
  try {
    navigator.clipboard.writeText(text).then(() => toast(t(doneKey)), sel);
````

Замінити на:

````js
/** Кладе текст у буфер. Виклик `writeText` — синхронно з кліку (жест). Відмова (не-https, права) — виділяємо текст, щоб скопіювати руками. */
function agentsCopy(text, doneKey, selector) {
  const sel = () => { const n = selector ? homeNode()?.querySelector(selector) : null; if (n) getSelection()?.selectAllChildren(n); };
  try {
    navigator.clipboard.writeText(text).then(() => toast(t(doneKey)), sel);
````

Знайти (`app/app.js`, на `bc2d34c` — рядок 6550):

````js
}

/** Дія рядка «Claude Code»: `POST /api/agents-md {space, …extra}`. Відповідь — той самий стан розділу (з `claude` і `hook`); тост
    за відповіддю (`okKey(data)`), збій — `failKey` і перечитування. Читання, що летіло до запису, застаріло (`seq`). */
async function agentsRowCall(extra, okKey, failKey) {
  const sid = agentsSt.spaceId;
  if (agentsSt.busy || !sid || sid !== connState.spaceId) return;
  agentsSt.busy = true;
  paintHome();
  let data = null;
  try { data = await post('/api/agents-md', { space: sid, ...extra }); } catch (e) { data = null; }
  agentsSt.seq += 1;
  agentsSt.busy = false;
  if (!connOpen() || connState.spaceId !== sid) return;
  if (data) { agentsSt.data = data; adoptHookState(sid, data); toast(t(okKey(data))); }
  else { toast(t(failKey)); loadAgents(); }
  paintHome();
  if (connSec === 'agents') focusAgents();
}

/** «Підключити» / «Оновити» (0.33.0, хук — 23.11.2026): `{claude: true}` — CLAUDE.md і Stop-хук Claude Code. Збій хука при
    підключеному CLAUDE.md сервер віддає як `hookError` (200): тост збою. */
function agentsClaude() {
  return agentsRowCall({ claude: true }, claudeToastKey, 'frClaudeFailed');
}

/** «Відключити»: `{hook: false}` — знімає лише хук (CLAUDE.md лишається). */
function agentsUnhook() {
  return agentsRowCall({ hook: false }, unhookToastKey, 'frHookFailed');
}

/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`). */
function agentsAction(v) {
  const a = agentsSt.data;
  if (v === 'copy' && a?.exists) agentsCopy(a.text ?? '', 'agCopied', '.agm-body');
````

Замінити на:

````js
}

/** Дія рядка агента (план В): `POST /api/agents-md {space, agent, connect}`. Відповідь — той самий стан розділу (з `agents` і
    `hook` для острівця); тост — за відповіддю й кнопкою (`agentToastKey`: збій агента приходить як 200 з `agentError`), збій мережі —
    `frAgentFailed` і перечитування. Читання, що летіло до запису, застаріло (`seq`). */
async function agentsAgent(id, connect, button) {
  const sid = agentsSt.spaceId;
  if (agentsSt.busy || !sid || sid !== connState.spaceId || typeof id !== 'string' || !id) return;
  const name = (agentsSt.data?.agents ?? []).find((x) => x?.id === id)?.name ?? id;
  agentsSt.busy = true;
  paintHome();
  let data = null;
  try { data = await post('/api/agents-md', { space: sid, agent: id, connect }); } catch (e) { data = null; }
  agentsSt.seq += 1;
  agentsSt.busy = false;
  if (!connOpen() || connState.spaceId !== sid) return;
  if (data) { agentsSt.data = data; adoptHookState(sid, data); toast(t(agentToastKey(data, button), name)); }
  else { toast(t('frAgentFailed', name)); loadAgents(); }
  paintHome();
  if (connSec === 'agents') focusAgents();
}

/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`; `b` — сама кнопка: рядок агента несе `data-agent`, `data-connect`, `data-button`). */
function agentsAction(v, b) {
  const a = agentsSt.data;
  if (v === 'copy' && a?.exists) agentsCopy(a.text ?? '', 'agCopied', '.agm-body');
````

Знайти (`app/app.js`, на `bc2d34c` — рядок 6587):

````js
  else if (v === 'retry') { agentsSt.data = null; paintHome(); loadAgents(); }
  else if (v === 'runcopy') agentsCopy(runCommand(a?.path), 'frCmdCopied', '#fr-run-cmd');
  else if (v === 'claude') agentsClaude();
  else if (v === 'unhook') agentsUnhook();
}

````

Замінити на:

````js
  else if (v === 'retry') { agentsSt.data = null; paintHome(); loadAgents(); }
  else if (v === 'runcopy') agentsCopy(runCommand(a?.path), 'frCmdCopied', '#fr-run-cmd');
  else if (v === 'agent') agentsAgent(b?.dataset.agent, b?.dataset.connect === '1', b?.dataset.button);
  else if (v === 'othercopy') { const cfg = otherAgentConfig(a?.paths?.mcp, a?.space); if (cfg) agentsCopy(cfg, 'frAgentOtherCopied', null); }
}

````

- [ ] **Step 7: Словник** (`i18n.js`): ключі `frAgent*` (uk і en) замість `frClaude*`/`frHook*`.

Знайти (`app/i18n.js`, на `bc2d34c` — рядок 1790):

````js
  frRunTitle: 'Запуск агента',
  frRunText: 'Відкривайте агента в теці простору — так він прочитає AGENTS.md і знатиме, як працювати з канвасом.',
  frClaudeTitle: 'Claude Code',
  frClaudeOk: 'Claude Code прочитає AGENTS.md: CLAUDE.md поруч підключає його.',
  frClaudeMissing: 'Поруч нема CLAUDE.md. Якщо вище по теках є свій CLAUDE.md, Claude Code не прочитає AGENTS.md.',
  frClaudeNoImport: 'CLAUDE.md цього простору не підключає AGENTS.md — Claude Code його не прочитає.',
  frClaudeUnreadable: 'CLAUDE.md цього простору не читається (симлінк, тека чи нема прав).',
  frClaudeConnect: 'Підключити',
  frClaudeConnected: 'Додано @AGENTS.md у CLAUDE.md',
  frClaudeFailed: 'Не вдалося змінити CLAUDE.md — файл змінився чи не читається',
  frClaudeWillMd: 'рядок @AGENTS.md',
  frClaudeWillHook: 'правки Claude в історії як AI, лише на цьому компʼютері',
  frClaudeHookOk: 'Читає AGENTS.md; його правки в історії — як AI.',
  frClaudeHookStale: 'Хук веде на інший порт канваса.',
  frClaudeHookElsewhere: 'Читає AGENTS.md. Хук тут не діє: тека простору всередині іншого git-репозиторію.',
  frClaudeHookUnreadable: '.claude/settings.local.json не читається (симлінк, тека чи не JSON).',
  frClaudeUpdate: 'Оновити',
  frClaudeDisconnect: 'Відключити',
  frHookConnected: 'Підключено · правки Claude Code в історії — як AI',
  frHookDisconnected: 'Хук відключено',
  frHookFailed: 'Не вдалося змінити .claude/settings.local.json — файл змінився чи не читається',
  frPwLine: 'Пароль превʼю',
  frPwSet: 'задано',
````

Замінити на:

````js
  frRunTitle: 'Запуск агента',
  frRunText: 'Відкривайте агента в теці простору — так він прочитає AGENTS.md і знатиме, як працювати з канвасом.',
  frAgentOk: 'підключено',
  frAgentMissing: 'не підключено',
  frAgentNeedsUpdate: 'потрібно оновити',
  frAgentShared: (file) => `${file} у git — Deai його не змінює`,
  frAgentUnreadable: (file) => `${file} не читається`,
  frAgentElsewhere: 'не діє: тека простору в іншому git-репозиторії',
  frAgentConnect: 'Підключити',
  frAgentUpdate: 'Оновити',
  frAgentDisconnect: 'Відключити',
  frAgentsFiles: 'Які файли пише Deai',
  frAgentsNone: 'Агентів на цьому компʼютері не знайдено',
  frAgentOther: 'Інший агент',
  frAgentOtherCopy: 'Скопіювати налаштування',
  frAgentConnected: (agent) => `${agent} підключено`,
  frAgentUpdated: (agent) => `${agent} оновлено`,
  frAgentDisconnected: (agent) => `${agent} відключено`,
  frAgentFailed: (agent) => `Не вдалося змінити файли ${agent} — файл змінився чи не читається`,
  frAgentOtherCopied: 'Налаштування скопійовано — вставте їх у список серверів MCP свого агента',
  frPwLine: 'Пароль превʼю',
  frPwSet: 'задано',
````

Знайти (`app/i18n.js`, на `bc2d34c` — рядок 3580):

````js
  frRunTitle: 'Starting the agent',
  frRunText: 'Open the agent in the space folder — that way it reads AGENTS.md and knows how to work with the canvas.',
  frClaudeTitle: 'Claude Code',
  frClaudeOk: 'Claude Code will read AGENTS.md: the CLAUDE.md next to it imports it.',
  frClaudeMissing: 'There is no CLAUDE.md here. If a folder above has its own CLAUDE.md, Claude Code will not read AGENTS.md.',
  frClaudeNoImport: 'This space’s CLAUDE.md does not import AGENTS.md — Claude Code will not read it.',
  frClaudeUnreadable: 'This space’s CLAUDE.md cannot be read (a symlink, a folder or no permission).',
  frClaudeConnect: 'Connect',
  frClaudeConnected: 'Added @AGENTS.md to CLAUDE.md',
  frClaudeFailed: 'Could not change CLAUDE.md — the file changed or cannot be read',
  frClaudeWillMd: 'the line @AGENTS.md',
  frClaudeWillHook: 'Claude’s edits show up in history as AI, on this computer only',
  frClaudeHookOk: 'Reads AGENTS.md; its edits show up in history as AI.',
  frClaudeHookStale: 'The hook points to a different canvas port.',
  frClaudeHookElsewhere: 'Reads AGENTS.md. The hook does not apply here: the space folder is inside another git repository.',
  frClaudeHookUnreadable: '.claude/settings.local.json cannot be read (a symlink, a folder or not JSON).',
  frClaudeUpdate: 'Update',
  frClaudeDisconnect: 'Disconnect',
  frHookConnected: 'Connected · Claude Code edits show up in history as AI',
  frHookDisconnected: 'Hook disconnected',
  frHookFailed: 'Could not change .claude/settings.local.json — the file changed or cannot be read',
  frPwLine: 'Preview password',
  frPwSet: 'set',
````

Замінити на:

````js
  frRunTitle: 'Starting the agent',
  frRunText: 'Open the agent in the space folder — that way it reads AGENTS.md and knows how to work with the canvas.',
  frAgentOk: 'connected',
  frAgentMissing: 'not connected',
  frAgentNeedsUpdate: 'needs an update',
  frAgentShared: (file) => `${file} is in git — Deai leaves it alone`,
  frAgentUnreadable: (file) => `${file} can’t be read`,
  frAgentElsewhere: 'doesn’t work here: the space folder is inside another git repository',
  frAgentConnect: 'Connect',
  frAgentUpdate: 'Update',
  frAgentDisconnect: 'Disconnect',
  frAgentsFiles: 'Which files Deai writes',
  frAgentsNone: 'No agents found on this computer',
  frAgentOther: 'Another agent',
  frAgentOtherCopy: 'Copy the settings',
  frAgentConnected: (agent) => `${agent} connected`,
  frAgentUpdated: (agent) => `${agent} updated`,
  frAgentDisconnected: (agent) => `${agent} disconnected`,
  frAgentFailed: (agent) => `Couldn’t change the ${agent} files — a file changed or can’t be read`,
  frAgentOtherCopied: 'Settings copied — paste them into your agent’s MCP servers',
  frPwLine: 'Preview password',
  frPwSet: 'set',
````

- [ ] **Step 8: Стиль і ratchet DS.** `.fr-files` — назва агента й файли в розкритті, на токенах DS; правила `.fr-will` (два `font-size` у пікселях) прибрано, тож у ratchet `font-size` на два менше (313 → 311).

Знайти (`app/styles.css`, на `bc2d34c` — рядок 2207):

````css
/* ── «Перший запуск» (0.33.0) ─────────────────────────────────────────────────────────────────────────────────
   Привітання з промптом агентові, знайомство (карта · легенда · цикл), картка ⌘K «Знайомство з канвасом» (та сама
   оболонка `.cv-ask--form`, лише ширша), кадри без Chromium, рядки «Запуск агента» / «Claude Code» розділу AGENTS.md, пароль
   превʼю на картці модуля. Джерело — погоджений прототип 20.11.2026. */
.fr-agent{display:flex;flex-direction:column;gap:10px;max-width:560px;margin:0 auto 18px;padding:14px 16px;text-align:left;
````

Замінити на:

````css
/* ── «Перший запуск» (0.33.0) ─────────────────────────────────────────────────────────────────────────────────
   Привітання з промптом агентові, знайомство (карта · легенда · цикл), картка ⌘K «Знайомство з канвасом» (та сама
   оболонка `.cv-ask--form`, лише ширша), кадри без Chromium, рядки «Запуск агента» й агентів розділу AGENTS.md, пароль
   превʼю на картці модуля. Джерело — погоджений прототип 20.11.2026. */
.fr-agent{display:flex;flex-direction:column;gap:10px;max-width:560px;margin:0 auto 18px;padding:14px 16px;text-align:left;
````

Знайти (`app/styles.css`, на `bc2d34c` — рядок 2268):

````css
.mc-pw--off .ico{color:var(--open)}
.fr-run{margin-bottom:16px}
/* список «що буде записано» в рядку «Claude Code» (за схваленим прототипом) */
.fr-will{display:flex;flex-direction:column;gap:2px;margin:2px 0 0;padding:0;list-style:none}
.fr-will li{font-size:12px;color:var(--dim)}
.fr-will code{font-size:11.5px;color:var(--mid);overflow-wrap:anywhere}

/* ═══ Флоу 2 ═══ */
````

Замінити на:

````css
.mc-pw--off .ico{color:var(--open)}
.fr-run{margin-bottom:16px}
/* «Які файли пише Deai» (план В підключення агентів): назва агента й файли, які пише його «Підключити». */
.fr-files{margin:0}
.fr-files summary{cursor:pointer;width:max-content;font-size:var(--ds-fs-2);color:var(--dim)}
.fr-files summary:hover{color:var(--mid)}
.fr-files dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;margin:8px 0 0}
.fr-files dt{font-size:var(--ds-fs-2);color:var(--mid)}
.fr-files dd{margin:0;display:flex;flex-wrap:wrap;gap:4px 10px}
.fr-files code{font-size:var(--ds-fs-1);color:var(--mid);overflow-wrap:anywhere}
.fr-none{font-size:var(--ds-fs-3)}

/* ═══ Флоу 2 ═══ */
````

Знайти (`tests/_ds-ratchet.json`, на `bc2d34c` — рядок 3):

````json
  "note": "tests/ds-ratchet.test.mjs; only ever lower these numbers",
  "counts": {
    "font-size": 313,
    "radius": 172,
    "shadow": 76,
````

Замінити на:

````json
  "note": "tests/ds-ratchet.test.mjs; only ever lower these numbers",
  "counts": {
    "font-size": 311,
    "radius": 172,
    "shadow": 76,
````

- [ ] **Step 9: Запустити — зелене**

  ```bash
  T=$(mktemp -d); HOME=$T node --test tests/setup-model.test.mjs tests/agents-view.test.mjs tests/connections-wiring.test.mjs tests/ds-ratchet.test.mjs tests/i18n-literals.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
  ```

  Очікується: `# tests 103`, `# pass 103`, `# fail 0` (на базі було 105: тести рядка «Claude Code» 0.33–0.41 замінено).

- [ ] **Step 10: Коміт**

  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agents): рядок кожного агента в Налаштування → AGENTS.md — Підключити / Оновити / Відключити, «Які файли пише Deai», «Інший агент»" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/setup-model.js app/first-run.js app/agents-view.js app/app.js app/i18n.js app/styles.css tests/_ds-ratchet.json tests/setup-model.test.mjs tests/agents-view.test.mjs tests/connections-wiring.test.mjs
  ```

---

## Task 4: Документи

**Files:**
- Modify: `docs/agents/hooks.md`, `docs/agents/spaces.md`, `docs/agents/mcp.md`, `SETUP.md`, `README.md`, `CHANGELOG.md`

- [ ] **Step 1: `docs/agents/hooks.md`** — що пише «Підключити» для кожного агента (таблиця виявлення й файлів, правила запису, стани й кнопки, довіра тек у клієнтах, нова сесія для перевірки); абзац острова — без «рядка Claude Code».

Знайти (`docs/agents/hooks.md`, на `bc2d34c` — рядок 1):

````markdown
# Hooks
Agent heartbeat for the island, the git autosync step of a Stop hook and the canvas state for agent hooks.

Hooks of your own agent (for example the Stop hook of Claude Code) can call these canvas routes. Add hooks only when the person
asks for it (`SETUP.md` in `<deai>`, section «Agent status»): nothing else in the canvas depends on them. For Claude Code, pressing «Підключити» is that request (next section).
The same section has a `SessionStart` hook that prints the live guide (`GET /api/agent-guide`) at the start of a Claude Code session.

## The Stop hook the canvas installs

The person presses «Підключити» in Settings → AGENTS.md, row «Claude Code» (once the hook is in place the button reads «Відключити»; «Оновити» when the hook points at another port; no button when the
state is elsewhere or unreadable).
The canvas writes ONE Stop hook into `<space>/.claude/settings.local.json`: Claude Code's per-user, local file (Claude Code
itself normally keeps this file out of git; when the canvas creates the file in a repository root and `.git` is a real directory,
it adds one line to `.git/info/exclude`).
It never touches the team's `.claude/settings.json` or `~/.claude/settings.json`. The entry is merged into `hooks.Stop`; the
command ends with the mark `# deai-autosync`, which is how the canvas recognises its own entry. Foreign hooks and other keys are
never changed. The command (timeout 10):

    curl -s --noproxy '*' --max-time 5 -o /dev/null -X POST -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:<port>/api/autosync || true # deai-autosync

After every reply Claude Code pipes a JSON to the hook's stdin; the canvas reads only `cwd` from it. The hook is silent and never
fails or blocks the reply (at worst it adds up to 5 s): `-o /dev/null` drops the body, curl (without `--fail`) exits 0 even on `413`, and `|| true` covers transport
failures (canvas stopped, 5 s timeout, connection reset). `<port>` is the port of the canvas that was running when the button was
pressed. Do not write this hook by hand: ask the person to press the button.

States of the row: ok; missing; stale (the hook points at another canvas port — the canvas moved ports, or two canvases on
different ports serve one space — or an older/duplicated entry of ours; «Оновити» fixes it); unreadable (among others: not valid
JSON or not safely mergeable — duplicate keys, a symlink, a non-regular file, a read-only file; the file is left alone); elsewhere (the space
folder is inside another git repository: no hook is installed, because Claude Code reads that repository's own
`.claude/settings.local.json`). «Відключити» removes only our entry (and a `hooks.Stop` / `hooks` that became empty because of
it); a file that ends up as `{}` is deleted. The `.claude/` folder, the `.git/info/exclude` line, `CLAUDE.md` and `AGENTS.md`
stay. A file with other content is rewritten (2-space indentation; numbers may be normalised). A canvas restart changes nothing.

Limits: with Claude Code started INSIDE a task folder (each task folder is its own git repository) the hook does not fire there,
because Claude Code reads that repository's own `.claude/settings.local.json`: start Claude Code in the space folder. Only Claude Code and only
this one file are covered: no team or global settings, no other agents, no automatic install at canvas start. For agents
without the hook use the manual call below (`POST /api/autosync {}` with `X-Canvas-Task`; see `AGENTS.md`).

When Claude ends a reply, every own changed iteration of every task of the space is committed as `itN: зміни AI` (see
«Autosync by folder» below). The hook cannot tell who wrote an uncommitted change: when it fires, everything uncommitted under `iterations/<itN>/` of this
computer's own iterations is committed as AI — including a person's edit made outside the canvas (in an editor, say) and not yet
````

Замінити на:

````markdown
# Hooks
What «Підключити» writes for each agent, the heartbeat, the autosync Stop hook and the canvas state for agent hooks.

Hooks of your own agent can call these canvas routes. Do not write hooks or `deai` server entries into a client's files by hand:
the person presses «Підключити» in the agent's row (next section), and that press is the request. Without it everything else
works: the agent reads `AGENTS.md` and calls the routes itself.

## What «Підключити» writes

Settings → AGENTS.md has a row for every agent found on this computer (its user folder exists; nothing else is checked), in the
order of the table below, then for every agent that is not found but already has an entry of ours in the space folder. One
press connects one agent in this space folder. Every designer presses it on their own computer and in each space: the files hold
this computer's canvas port and installation path. Global files of the clients (`~/.claude`, `~/.codex`, `~/.gemini`, …) are
never written.

| Agent | Found by | Files in the space folder |
|---|---|---|
| Claude Code | `$CLAUDE_CONFIG_DIR` or `~/.claude` | `CLAUDE.md`; `.claude/settings.local.json`: hooks `Stop` (autosync), `SessionStart`, `UserPromptSubmit` and `deai` in `enabledMcpjsonServers`; `.mcp.json`: server `deai` with `alwaysLoad` |
| Codex | `$CODEX_HOME` or `~/.codex` | `.codex/hooks.json`: hooks `Stop` (autosync), `SessionStart`, `UserPromptSubmit`; `.codex/config.toml`: `[mcp_servers.deai]` between `# deai-mcp begin` and `# deai-mcp end` |
| Gemini CLI | the file `~/.gemini/settings.json` | `GEMINI.md`; `.gemini/settings.json`: hooks `SessionStart`, `BeforeAgent` and `mcpServers.deai` |
| Devin Desktop (Windsurf) | `~/.codeium/windsurf`, `~/.config/devin` or `~/.devin` | `.devin/hooks.v1.json`: hooks `SessionStart`, `UserPromptSubmit`; `.devin/mcp_config.local.json` |
| Cursor | `~/.cursor` | `.cursor/hooks.json`: hook `sessionStart` → `.cursor/deai-state.sh`; `.cursor/mcp.json` |
| GitHub Copilot | `$COPILOT_HOME` or `~/.copilot`, or the VS Code user folder | `.github/hooks/deai.json`: hook `sessionStart`; `.github/mcp.json` |
| Antigravity | `~/.gemini/antigravity`, `~/.gemini/antigravity-ide`, `~/.gemini/antigravity-cli` or `~/.gemini/config` | `.agents/mcp_config.json`: every tool `eager` |
| Kiro | `~/.kiro` | `.kiro/settings/mcp.json` |
| Zed | `~/.config/zed` | `.zed/settings.json`: `context_servers.deai` |
| Junie | `~/.junie` | `.junie/mcp/mcp.json` |
| OpenCode | `~/.config/opencode` | `.opencode/opencode.json` (or `.opencode/opencode.jsonc`): `mcp.servers.deai` |
| Kilo Code | `~/.config/kilo` | `.kilo/kilo.json` (or the first of `kilo.json`, `kilo.jsonc`, `.kilo/kilo.jsonc` that exists): `mcp.deai` |
| Amp | `~/.config/amp` | `.amp/settings.json`: `amp.mcpServers.deai` |

The `deai` server entry is `python3 <deai>/bin/deai-mcp.py --space <space-id>` in the shape the client wants (topic `mcp`). What
the agent gets:
- with every prompt (a prompt hook and a session-start hook, «Canvas state for the agent» below): Claude Code, Codex, Gemini CLI,
  Devin Desktop;
- at the start of a session, then when it calls the `deai` tool `state`: Cursor, GitHub Copilot;
- when it calls `state`: Antigravity, Kiro, Zed, Junie, OpenCode, Kilo Code, Amp, and any other client connected with «Інший агент»
  → «Скопіювати налаштування».

So Cursor, Copilot and the clients of the last line do not notice a new comment in the middle of a conversation until the agent
calls `state`. Check a connected agent in a NEW session in the space folder: ask it what is open on the canvas.

The row says how the agent stands:
- connected — all our entries are there, for this canvas port and this installation; «Відключити»;
- «не підключено» — nothing of ours; «Підключити»;
- «потрібно оновити» — only part of our entries, for this port (connected by an older Deai: the Stop hook of 0.41 alone, say),
  or an entry for another port or installation path, or duplicates; «Оновити» writes the full set for this canvas;
- «… у git — Deai його не змінює» — git tracks that file (the team's file): it is never changed, the agent's other files are
  written; «Відключити». `CLAUDE.md` and `GEMINI.md` are the exception: they hold no port or path, so they are written even when
  git tracks them;
- «… не читається» — a symlink or a folder on the way, a read-only file, not UTF-8, JSON with comments, duplicate keys, a value
  that would not survive a rewrite, a TOML file Python cannot check (appending to a foreign `.codex/config.toml` needs Python
  3.11 or newer); the file is left alone. «Відключити» is there only when an entry of ours is already somewhere;
- «не діє: тека простору в іншому git-репозиторії» (Claude Code only) — Claude Code reads that repository's own files, so nothing
  is written.

Writing merges: only our entries change. Hook commands of ours end with `# deai-state` (state) or `# deai-autosync` (autosync);
Devin's commands run inside `sh -c '…'`, as its examples do, and Cursor's hook runs `.cursor/deai-state.sh`.
our server is the key `deai`; `.cursor/deai-state.sh` and `.github/hooks/deai.json` are wholly ours. Foreign keys and hooks stay;
a rewritten file gets 2-space indentation. A file changed between reading and writing is not overwritten: the row says it could
not change the files, press again. Every file the canvas creates gets a line in `.git/info/exclude` of the space folder (when
`.git` there is a folder). «Відключити» removes exactly our entries, our files, and the exclude lines of the files it removes;
`CLAUDE.md`, `GEMINI.md` and empty folders stay.

At start the canvas brings every agent in «потрібно оновити» with entries for its own port up to the full set, in every space:
after a Deai update nobody presses anything. Entries for another port or installation are left alone (they may belong to
another canvas): the row asks for «Оновити».

Many clients ask the person once to trust the folder or to allow the `deai` server (Codex: `/hooks`; Amp: `amp mcp approve deai`;
Gemini CLI, Copilot, VS Code, Zed, Junie, Devin in Restricted Mode, tool permissions in Cursor). That step is the client's own;
the canvas does not skip it. Until it is done, the client has no hooks and no `deai` tools, and the agent lives on `AGENTS.md`.

### The autosync Stop hook (Claude Code, Codex)

The command (timeout 10):

    curl -s --noproxy '*' --max-time 5 -o /dev/null -X POST -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:<port>/api/autosync || true # deai-autosync

After every reply the client pipes a JSON to the hook's stdin; the canvas reads only `cwd` from it. The hook is silent and never
fails or blocks the reply (at worst it adds up to 5 s): `-o /dev/null` drops the body, curl (without `--fail`) exits 0 even on `413`, and `|| true` covers transport
failures (canvas stopped, 5 s timeout, connection reset). `<port>` is the port of the canvas that wrote it.

Limits: with Claude Code started INSIDE a task folder (each task folder is its own git repository) the hook does not fire there,
because Claude Code reads that repository's own `.claude/settings.local.json`: start Claude Code in the space folder. Other
clients have no Stop hook from the canvas: they call the `deai` tool `sync`, or `POST /api/autosync {}` with `X-Canvas-Task`
(see `AGENTS.md`).

When the agent ends a reply, every own changed iteration of every task of the space is committed as `itN: зміни AI` (see
«Autosync by folder» below). The hook cannot tell who wrote an uncommitted change: when it fires, everything uncommitted under `iterations/<itN>/` of this
computer's own iterations is committed as AI — including a person's edit made outside the canvas (in an editor, say) and not yet
````

Знайти (`docs/agents/hooks.md`, на `bc2d34c` — рядок 76):

````markdown
| otherwise | «Агент» / "Agent" |

With the Stop hook not connected the island looks the same: it never says «Вимкнено» / "Off"; the hook state is shown
only in Settings → AGENTS.md, row «Claude Code».

## Autosync
````

Замінити на:

````markdown
| otherwise | «Агент» / "Agent" |

With the agent not connected the island looks the same: it never says «Вимкнено» / "Off"; whether an agent is connected is
shown only in Settings → AGENTS.md, in its row.

## Autosync
````

- [ ] **Step 2: `docs/agents/spaces.md`** — маршрут `{agent, connect}`, відповідь з `agent`, `state` і `agentError`, синоніми 0.41.

Знайти (`docs/agents/spaces.md`, на `bc2d34c` — рядок 38):

````markdown
    GET  http://127.0.0.1:8765/api/agents-md?space=<space-id>
    POST http://127.0.0.1:8765/api/agents-md {"space": "<space-id>"}
    POST http://127.0.0.1:8765/api/agents-md {"space": "<space-id>", "claude": true}

`GET` reports the state of the space's `AGENTS.md` (`exists`, `hasBlock`, `outdated`, `newer`, the text) and of `CLAUDE.md`
(`claude.state`: `ok`, `missing`, `no-import`, `unreadable`), plus `paths` of this installation: `deai`, `inbox`, `authoring`, `agents`.
`POST` creates or updates the generated block between the `deai:begin` and `deai:end` markers and keeps your text around it
byte for byte; when it creates `AGENTS.md` it also creates `CLAUDE.md` with the line `@AGENTS.md` if there is none.
With `"claude": true` it only connects `CLAUDE.md` (adds `@AGENTS.md` at the top, or creates the file) and leaves `AGENTS.md`
alone. Refusals: `409 no-folder` (no real folder), `409 newer` (the file comes from a newer Deai Canvas, never downgraded),
`409 changed`, `503 unreadable`. The block refreshes itself when the canvas starts if it is stale; a file or a block that is
absent is not created, and a block the person removed is not put back.

## The live guide
````

Замінити на:

````markdown
    GET  http://127.0.0.1:8765/api/agents-md?space=<space-id>
    POST http://127.0.0.1:8765/api/agents-md {"space": "<space-id>"}
    POST http://127.0.0.1:8765/api/agents-md {"space": "<space-id>", "agent": "<agent id>", "connect": true}

`GET` reports the state of the space's `AGENTS.md` (`exists`, `hasBlock`, `outdated`, `newer`, the text), of `CLAUDE.md`
(`claude.state`: `ok`, `missing`, `no-import`, `unreadable`) and the agent rows of Settings → AGENTS.md in `agents`: `id`, `name`,
`state`, `files`, `detected` and `ours` (an entry of ours is already in the folder) — topic `hooks`. `paths` gives this
installation: `deai`, `inbox`, `authoring`, `agents`, and `mcp` (the `deai` MCP server, topic `mcp`).
`POST` creates or updates the generated block between the `deai:begin` and `deai:end` markers and keeps your text around it
byte for byte; when it creates `AGENTS.md` it also creates `CLAUDE.md` with the line `@AGENTS.md` if there is none.
With `agent` it does what that agent's row button does — `"connect": true` is «Підключити» and «Оновити», `false` is
«Відключити» — and leaves `AGENTS.md` alone. These are the person's buttons: call them only when the person asked you to connect
an agent. The answer adds `agent` and its new `state`; when the files could not be changed it also has `agentError`: `changed` (a
file changed while it was written: try again) or `unreadable`, with status 200. An unknown agent or a `connect` that is not
`true`/`false` is `400 bad-agent`. Refusals: `409 no-folder` (no real folder), `409 newer` (the file comes from a newer Deai
Canvas, never downgraded), `409 changed`, `503 unreadable`. The block refreshes itself when the canvas starts if it is stale; a
file or a block that is absent is not created, and a block the person removed is not put back.

## The live guide
````

- [ ] **Step 3: `docs/agents/mcp.md`** — «Підключити» пише запис сервера; «Інший агент» дає той самий запис.

Знайти (`docs/agents/mcp.md`, на `bc2d34c` — рядок 4):

````markdown
Deai Canvas has an MCP server named `deai` for agents whose client speaks MCP: `bin/deai-mcp.py` in `<deai>`, started by the
client over stdio. «Підключити» in the client's row (Settings → AGENTS.md) writes it into the client's project config; for
another client, «Інший агент» → «Скопіювати налаштування» gives the same entry:

    {"mcpServers": {"deai": {"command": "python3", "args": ["<deai>/bin/deai-mcp.py", "--space", "<space-id>"]}}}
````

Замінити на:

````markdown
Deai Canvas has an MCP server named `deai` for agents whose client speaks MCP: `bin/deai-mcp.py` in `<deai>`, started by the
client over stdio. «Підключити» in the client's row (Settings → AGENTS.md) writes it into the client's project config; for
another client, «Інший агент» → «Скопіювати налаштування» gives the same entry (`paths.mcp` of `GET /api/agents-md` is the
path; topic `hooks` lists what each client gets):

    {"mcpServers": {"deai": {"command": "python3", "args": ["<deai>/bin/deai-mcp.py", "--space", "<space-id>"]}}}
````

- [ ] **Step 4: `SETUP.md`, `README.md`.** «Connect the agent» — для кожного дизайнера команди; ручний `SessionStart`-фрагмент прибрано.

Знайти (`SETUP.md`, на `bc2d34c` — рядок 91):

````markdown
  left; the island at the bottom with comments (C), the inspector (I) and bug or idea; ⌘K for every action;
- how to work next: `cd <space folder> && claude`, then phrases like "make a payment screen" or "work through the comments";
- ⌘K → "Canvas tour" shows the map again.

## Agent status

The island shows what the agent is doing only from a heartbeat: `POST /api/claude-status {"task", "phase", "status",
"note", "session"}`. Without it everything else works. Add hooks that send it to the person's Claude Code only if the
person asks for it.

For Claude Code the canvas installs the Stop hook itself: the person presses the Connect button of the "Claude Code" row in
Settings -> AGENTS.md. That press also connects `CLAUDE.md` and writes the hook into `.claude/settings.local.json` of the
space folder (the per-user local file, not the team's `.claude/settings.json`), so the agent's edits to iterations are
committed in the history as AI without any skill. Do not write that hook by hand: tell the person to press the button (the
row lists exactly what it writes). Start Claude Code in the space folder: inside a task folder the hook does not fire, because Claude Code reads that
repository's own `.claude/settings.local.json`.

Agents read `AGENTS.md` once, when a session starts. To also give Claude Code the live state of the canvas (the space,
the current task, modules, and the current guide when the file is out of date), add a `SessionStart` hook — again only if
the person asks for it — to `.claude/settings.json` of the space folder (merge it into existing `hooks` instead of
replacing the file):

```json
{"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "curl -sfG --max-time 2 http://127.0.0.1:8765/api/agent-guide --data-urlencode \"path=$CLAUDE_PROJECT_DIR\" -d \"have=$(grep -o '(guide [0-9a-f]\\{8\\})' \"$CLAUDE_PROJECT_DIR/AGENTS.md\" 2>/dev/null | head -1 | cut -c8-15)\" || true"}]}]}}
```

Claude Code adds what the hook prints to the session's context; with the canvas stopped the hook prints nothing. The port is
8765 unless the canvas runs on another one (then change it in the command).
`$CLAUDE_PROJECT_DIR` is the folder the session started in, so the hook works from any working directory.
````

Замінити на:

````markdown
  left; the island at the bottom with comments (C), the inspector (I) and bug or idea; ⌘K for every action;
- how to work next: `cd <space folder> && claude`, then phrases like "make a payment screen" or "work through the comments";
- how to connect their agent (section "Connect the agent" below);
- ⌘K → "Canvas tour" shows the map again.

## Connect the agent

Tell the person, in their language, and ask them to pass it on to every designer who works in the space:

- Each designer connects their agent on their own computer, once in every space: Settings -> AGENTS.md -> the row of the
  agent (every agent found on the computer has one: Claude Code, Codex, Cursor and others) -> Connect. The files it writes hold
  this computer's canvas port and installation folder, so they stay out of git and do not travel with the space.
- A connected agent gets the live state of the canvas (what is open, what waits for it) and the Deai tools (MCP); Claude Code
  and Codex also get a Stop hook that records the agent's edits to iterations as AI edits.
- After a Deai update there is nothing to press: the canvas brings older connections up to date when it starts. The row asks
  for Update only when the canvas moved to another port or folder.
- The agent's own app may ask once to trust the folder or to allow the `deai` server: that step belongs to the app.
- An agent without a row: Another agent -> Copy the settings, then paste them into that agent's MCP servers.
- To check, start a NEW session of the agent in the space folder (not inside a task folder) and ask what is open on the canvas.

Do not write these hooks or server entries by hand: tell the person to press the button. What each agent gets is in
`<deai>/docs/agents/hooks.md`.

## Agent status

The island shows what the agent is doing only from a heartbeat: `POST /api/claude-status {"task", "phase", "status",
"note", "session"}` (the `deai` tool `heartbeat` sends the same). Without it everything else works. Add hooks that send it to
the person's agent only if the person asks for it.
````

Знайти (`README.md`, на `bc2d34c` — рядок 46):

````markdown
1. **Install** with the prompt above, or point the agent at an existing space folder.
2. **The space tells the agent how to work.** Every space folder has an `AGENTS.md` with the canvas routes and the reference
   topics the agent reads on its own. For Claude Code the folder also gets a `CLAUDE.md` with `@AGENTS.md`; in
   Settings → AGENTS.md, «Підключити» in the «Claude Code» row adds a Stop hook, so Claude's edits are saved as AI edits in the
   iteration history. Start Claude Code in the space folder, not inside a task folder.
3. **Work in a loop.** Pin a comment on an element. The agent reads the pins, makes a new iteration and closes each pin with a
   note about what it changed.
````

Замінити на:

````markdown
1. **Install** with the prompt above, or point the agent at an existing space folder.
2. **The space tells the agent how to work.** Every space folder has an `AGENTS.md` with the canvas routes and the reference
   topics the agent reads on its own. For Claude Code the folder also gets a `CLAUDE.md` with `@AGENTS.md`. In
   Settings → AGENTS.md every agent found on the computer has a row: «Підключити» gives it the live canvas state and the Deai
   tools (MCP) in this space, and Claude Code and Codex a Stop hook that saves their edits as AI edits in the iteration
   history. Each designer connects on their own computer, once per space. Start the agent in the space folder, not inside a
   task folder.
3. **Work in a loop.** Pin a comment on an element. The agent reads the pins, makes a new iteration and closes each pin with a
   note about what it changed.
````

- [ ] **Step 5: `CHANGELOG.md`** — новий `## [Unreleased]` над `## [0.41.0]`: усі три плани (стан, MCP, підключення), «Owner actions after update», «Known limits».

Знайти (`CHANGELOG.md`, на `bc2d34c` — рядок 3):

````markdown
All notable changes to Deai Canvas, newest first. Format follows
[Keep a Changelog](https://keepachangelog.com/); dates are DD.MM.YYYY.

## [0.41.0] — 04.12.2026
````

Замінити на:

````markdown
All notable changes to Deai Canvas, newest first. Format follows
[Keep a Changelog](https://keepachangelog.com/); dates are DD.MM.YYYY.

## [Unreleased]

Connecting agents: a connected agent knows what is open on the canvas and what waits for it, works with the canvas through its
own tools (MCP), and Settings → AGENTS.md connects every agent found on the computer with one button. Not released yet.

### Додано
- Settings → AGENTS.md has a row for every agent found on this computer: Claude Code, Codex, Gemini CLI, Devin Desktop
  (Windsurf), Cursor, GitHub Copilot, Antigravity, Kiro, Zed, Junie, OpenCode, Kilo Code, Amp. «Підключити» writes into the
  space folder what that agent accepts: hooks for the canvas state, the `deai` MCP server and, for Claude Code and Codex, the
  autosync Stop hook. The row says «не підключено», «потрібно оновити», that a file is in git and stays untouched, or that a
  file cannot be read; «Оновити» and «Відключити» do what they say. «Які файли пише Deai» lists the files of every agent.
- «Інший агент» → «Скопіювати налаштування» copies the `deai` server entry for any other MCP client.
- Canvas state for agents: `POST /api/agent-state/<client>/<event>/<space>` answers a client's hook with three lines: where
  the designer is (space, task, the page open now), what waits for the agent (the same numbers as `bin/inbox.py`), and whether
  the guide changed since this session last looked. `GET /api/agent-state` gives the same on demand (`format=json`: as data).
  The canvas tab reports what it shows (`POST /api/view-state`, kept in memory only).
- The `deai` MCP server (`bin/deai-mcp.py`, Python 3.9+, no dependencies) with 16 tools: state, guide, comments, flow edits,
  tasks, pages, shots, replies and resolving, a new iteration, shoot, sync, heartbeat, show, publish. It finds the canvas
  through `<DEAI_HOME>/canvas.json`, which the canvas writes when it starts. Guide topic `mcp`.
- «Агент показує»: an agent asks the canvas to show the designer a place (`POST /api/agent-show`); a toast on the visible tab
  offers «Показати», and only the designer's click moves the canvas.

### Змінено
- The «Claude Code» row with its Stop hook is now one of the agent rows. `POST /api/agents-md` takes `{"agent", "connect"}`
  (`{"claude": true}` and `{"hook": false}` of older pages still work); `GET /api/agents-md` adds `agents` and `paths.mcp`.
- At start the canvas brings agents connected by an older Deai (the Stop hook of 0.41 alone, say) up to the full set, in every
  space. Entries for another port or installation are left alone.
- `AGENTS.md` tells an agent without the state in its prompts to call the `deai` tool `state` (or `GET /api/agent-state`).
- `SETUP.md`: «Connect the agent» for every designer of the team; the hand-written `SessionStart` hook is gone.

### Owner actions after update
- Each designer presses «Підключити» once in each space on their own computer: the files hold this computer's port and
  installation path and stay out of git. After later updates nothing needs pressing.
- A client may ask once to trust the folder or to allow the `deai` server (Codex: `/hooks`; Amp: `amp mcp approve deai`;
  others in their own way): that step is the client's own.

### Known limits
- Cursor, Copilot and the MCP-only clients learn about a new comment only when the agent calls `state`: check them in a new
  session.
- JSON with comments, and a foreign `.codex/config.toml` on Python older than 3.11, are not merged: the row says the file
  cannot be read.
- Only Claude Code and Codex get the autosync Stop hook; other clients record their edits with the `deai` tool `sync`.
- Folders the canvas created stay after «Відключити».

## [0.41.0] — 04.12.2026
````

- [ ] **Step 6: Сторожі документів і бюджет блоку**

  ```bash
  for f in test_agent_guide_coverage.py test_agents_md.py test_setup_md.py test_release_notes.py test_updater_notes.py test_mcp_tools.py test_agent_guide.py; do T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -m unittest discover -s tests -p "$f" 2>&1 | tail -3; done
  T=$(mktemp -d); HOME=$T DEAI_HOME=$T/deai python3 -B -c "import sys; sys.path.insert(0, 'app'); import agents_md; b = agents_md.render_block(version='0.99.0'); print('newlines', b.count(chr(10)), 'bytes', len(b.encode()))"
  ```

  Очікується: усі `OK` (`test_agent_guide_coverage` — 22, `test_agents_md` — 68, `test_setup_md` — 7, `test_release_notes` — 15, `test_updater_notes` — 27, `test_mcp_tools` — 40, `test_agent_guide` — 86); `newlines 80 bytes 5696`.

- [ ] **Step 7: Коміт**

  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "docs(agents): що пише «Підключити» для кожного агента; маршрут {agent, connect}; SETUP «Connect the agent»; CHANGELOG [Unreleased]" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- docs/agents/hooks.md docs/agents/spaces.md docs/agents/mcp.md SETUP.md README.md CHANGELOG.md
  ```

---

## Task 5: Живі тести

**Files:**
- Create: `tests/live/agent-connect.test.mjs`
- Modify: `tests/live/agents-md.test.mjs`, `tests/live/first-run.test.mjs`, `tests/live/island-wave4.test.mjs`

- [ ] **Step 1: Новий живий файл.** Справжній сервер в ізольованій «машині» (тимчасові HOME і DEAI_HOME, теки клієнтів — у тимчасовій домівці), справжній Chromium, `sh` і `curl`: стани прототипу A–E й кнопки на диску; команда хука КОЖНОГО клієнта з записаного файла → JSON клієнта, канвас зупинено → порожньо й код 0; автооновлення `old` на старті, `stale` не чіпається; «Інший агент». Порти — від `36600`.

`tests/live/agent-connect.test.mjs`:

````js
/**
 * «Підключити агента» (план В підключення агентів) — живе проведення: справжній сервер в ізольованій «машині» (тимчасові HOME і
 * DEAI_HOME; «встановлені» клієнти — їхні теки в тимчасовій домівці), справжній Chromium, справжні `sh` і `curl`. Юніти доводять
 * записувач, маршрут і розмітку; тут те, що живе лише разом: рядки за станами прототипу A–E і кнопки на диску; команда хука КОЖНОГО
 * клієнта, взята з файла, який записав канвас, → JSON цього клієнта, а з зупиненим канвасом — порожньо й код 0; автооновлення на
 * старті; «Інший агент».
 *
 * Мапа «сценарій → запобіжник» (мутаційно):
 *   1 (A–C: рядки, «Підключити», «Оновити», shared, «Відключити») — `agentRows`/`agentRowsHTML`, `agentsAgent`, `agentToastKey`;
 *       `agent_clients.connect`/`disconnect`/`_tracked`/`_exclude`.
 *   2 (команди з файлів) — `state_command` в адаптерах (`_state`, `_cursor_script`, `_copilot_hooks`); `hook_output` плану А.
 *   3 (D: автооновлення) — `upgrade_spaces` у `serve_main`.
 *   4 (E: нікого, «Інший агент») — `frAgentsNone`; `otherAgentConfig` і `othercopy`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { VIEW, guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 36600;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MCP = path.join(ROOT, "bin", "deai-mcp.py");
const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;
/* Змінні тек клієнтів оточення прогону (агентська оболонка може мати свої) до сервера не доходять: виявлення — лише тимчасова домівка. */
const CLEAN = { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" };
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

/* `agents` — «встановлені» клієнти в тимчасовій домівці: шлях з `/` наприкінці — тека, інакше — файл (Gemini CLI — `settings.json`). */
async function boot(t, portBase, { agents = [], machine = null } = {}) {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, {
    portBase, env: CLEAN, ...(machine ? { machine } : {
      spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }] }),
  });
  t.after(() => stop(server.child));
  for (const rel of agents) {
    const p = path.join(server.home, ...rel.split("/").filter(Boolean));
    if (rel.endsWith("/")) mkdirSync(p, { recursive: true });
    else { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, "{}\n"); }
  }
  return server;
}

async function openAgents(t, server) {
  const context = await browser.newContext({ viewport: VIEW });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message ?? e)));
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await page.click('[data-act="settings"]');
  await page.waitForSelector(".set-nav", { timeout: 15000 });
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector(".fr-run", { timeout: 15000 });
  return { page, errors };
}

const ids = (page) => page.locator(".set-row[data-agent]").evaluateAll((els) => els.map((e) => `${e.dataset.agent}:${e.dataset.state}`));
const toastIs = (page, text) => page.waitForFunction((x) => document.querySelector("#cv-toast.show")?.textContent?.trim() === x, text, { timeout: 8000 });
const toastGone = (page) => page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
async function press(page, agent, label, after) {
  const b = page.locator(`[data-agent="${agent}"] [data-v="agent"]`);
  assert.equal((await b.textContent()).trim(), label, `${agent}: кнопка «${label}»`);
  await b.click();
  await page.waitForSelector(`[data-agent="${agent}"][data-state="${after}"]`, { timeout: 15000 });
}
const api = (server, body) => fetch(`${server.url}/api/agents-md`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ space: "studio", ...body }),
}).then((r) => r.json());

test("1: A → C — знайдені агенти не підключені; «Підключити», «Оновити», спільний файл у git, «Відключити» — на диску", async (t) => {
  const server = await boot(t, PORT_BASE, { agents: [".claude/", ".codex/", ".gemini/settings.json", ".cursor/"] });
  const space = server.spaces[0].path;
  const file = (rel) => path.join(space, ...rel.split("/"));
  const git = (...args) => spawnSync("git", ["-C", space, ...args], { env: GIT_ENV, encoding: "utf8" });
  git("init", "-q");
  mkdirSync(file(".gemini"));
  writeFileSync(file(".gemini/settings.json"), '{"mcpServers": {"figma": {"command": "figma"}}}\n');
  git("add", ".gemini/settings.json");
  git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "team");
  const team = readFileSync(file(".gemini/settings.json"), "utf8");
  const { page, errors } = await openAgents(t, server);

  // A: чотири знайдені, нічого не підключено — нейтральна крапка, «не підключено», головна «Підключити»
  await page.waitForSelector('.set-row[data-agent="claude"]', { timeout: 15000 });
  assert.deepEqual(await ids(page), ["claude:missing", "codex:missing", "gemini:missing", "cursor:missing"]);
  assert.equal(await page.locator(".set-row[data-agent] .fr-ic--warn, .set-row[data-agent] .fr-ic--ok").count(), 0);
  assert.equal((await page.locator('[data-agent="codex"] .set-row-s').textContent()).trim(), "не підключено");
  assert.equal(await page.locator('.set-row[data-agent] .ctl--pri[data-v="agent"]').count(), 4);
  assert.deepEqual(await page.locator(".fr-files dt").allTextContents(), ["Claude Code", "Codex", "Gemini CLI", "Cursor"]);

  // B: Claude Code і Codex підключено; рядки не стрибають
  await press(page, "claude", "Підключити", "ok");
  await toastIs(page, "Claude Code підключено");
  await toastGone(page);
  await press(page, "codex", "Підключити", "ok");
  await toastIs(page, "Codex підключено");
  assert.match(readFileSync(file(".codex/config.toml"), "utf8"), /^# deai-mcp begin\n\[mcp_servers\.deai\]\n/);
  assert.deepEqual(await ids(page), ["claude:ok", "codex:ok", "gemini:missing", "cursor:missing"]);
  assert.equal(await page.locator('[data-agent="claude"] .set-row-s').count(), 0, "підключений рядок — без слова");

  // Cursor: підключено, потім хтось прибрав скрипт — «потрібно оновити» й «Оновити»
  await toastGone(page);
  await press(page, "cursor", "Підключити", "ok");
  unlinkSync(file(".cursor/deai-state.sh"));
  await page.click('.set-nav [data-v="mods"]');
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector('.set-row[data-agent="cursor"][data-state="old"]', { timeout: 15000 });
  assert.equal((await page.locator('[data-agent="cursor"] .set-row-s').textContent()).trim(), "потрібно оновити");
  await toastGone(page);
  await press(page, "cursor", "Оновити", "ok");
  await toastIs(page, "Cursor оновлено");
  assert.ok(statSync(file(".cursor/deai-state.sh")).mode & 0o100, "скрипт хука — виконуваний");

  // C: налаштування Gemini CLI відстежує git — канвас їх не змінює; GEMINI.md (без шляхів і портів) — пише
  await toastGone(page);
  await press(page, "gemini", "Підключити", "shared");
  await toastIs(page, "Gemini CLI підключено");
  assert.equal((await page.locator('[data-agent="gemini"] .set-row-s').textContent()).trim(), ".gemini/settings.json у git — Deai його не змінює");
  assert.equal((await page.locator('[data-agent="gemini"] [data-v="agent"]').textContent()).trim(), "Відключити");
  assert.equal(readFileSync(file(".gemini/settings.json"), "utf8"), team, "файл команди — байт у байт");
  assert.match(readFileSync(file("GEMINI.md"), "utf8"), /@AGENTS\.md/);

  // «Відключити» Codex: блок TOML і хуки прибрано, файли, що стали порожніми, видалено; їхні рядки exclude теж
  await toastGone(page);
  await press(page, "codex", "Відключити", "missing");
  await toastIs(page, "Codex відключено");
  assert.equal(existsSync(file(".codex/config.toml")), false);
  assert.equal(existsSync(file(".codex/hooks.json")), false);
  const exclude = readFileSync(path.join(space, ".git", "info", "exclude"), "utf8");
  assert.doesNotMatch(exclude, /^\/\.codex\//m);
  assert.match(exclude, /^\/\.claude\/settings\.local\.json$/m);
  assert.equal(git("status", "--porcelain", "--untracked-files=all").stdout.split("\n").filter((l) => /\.(claude|cursor|mcp)/.test(l)).join("\n"), "",
    "записане канвасом git не бачить");
  assert.deepEqual(await ids(page), ["claude:ok", "codex:missing", "gemini:shared", "cursor:ok"]);
  assert.deepEqual(errors, []);
});

test("2: команда хука кожного клієнта з записаного файла → JSON клієнта; канвас зупинено → порожньо й код 0", async (t) => {
  const server = await boot(t, PORT_BASE + 20);
  const space = server.spaces[0].path;
  const read = (rel) => JSON.parse(readFileSync(path.join(space, ...rel.split("/")), "utf8"));
  for (const agent of ["claude", "codex", "gemini", "devin", "cursor", "copilot"]) {
    const r = await api(server, { agent, connect: true });
    assert.equal(r.state, "ok", `${agent}: ${JSON.stringify(r)}`);
  }
  const first = (groups) => groups[0].hooks[0].command;
  const claude = read(".claude/settings.local.json").hooks;
  const codex = read(".codex/hooks.json").hooks;
  const gemini = read(".gemini/settings.json").hooks;
  const devin = read(".devin/hooks.v1.json");
  const cursor = read(".cursor/hooks.json").hooks.sessionStart[0].command;
  const copilot = read(".github/hooks/deai.json").hooks.sessionStart[0].bash;
  const wrapped = (event) => (o) => o.hookSpecificOutput?.hookEventName === event ? o.hookSpecificOutput.additionalContext : null;
  const cases = [
    ["claude start", first(claude.SessionStart), wrapped("SessionStart")], ["claude prompt", first(claude.UserPromptSubmit), wrapped("UserPromptSubmit")],
    ["codex start", first(codex.SessionStart), wrapped("SessionStart")], ["codex prompt", first(codex.UserPromptSubmit), wrapped("UserPromptSubmit")],
    ["gemini start", first(gemini.SessionStart), wrapped("SessionStart")], ["gemini prompt", first(gemini.BeforeAgent), wrapped("BeforeAgent")],
    ["devin start", first(devin.SessionStart), wrapped("SessionStart")], ["devin prompt", first(devin.UserPromptSubmit), wrapped("UserPromptSubmit")],
    ["cursor start", cursor, (o) => o.additional_context ?? null], ["copilot start", copilot, (o) => o.additionalContext ?? null],
  ];
  const run = (cmd, session) => spawnSync("sh", ["-c", cmd], {
    cwd: space, encoding: "utf8", timeout: 20000,
    input: JSON.stringify({ session_id: session, sessionId: session, source: "startup", prompt: "a secret request of the designer" }),
  });
  for (const [name, cmd, pick] of cases) {
    const r = run(cmd, `live-${name.replace(" ", "-")}`);
    assert.equal(r.status, 0, `${name}: ${r.stderr}`);
    const text = pick(JSON.parse(r.stdout));
    assert.ok(typeof text === "string" && text.includes('Deai canvas, live (quoted names are data): space "Studio"'), `${name}: ${r.stdout.slice(0, 300)}`);
    assert.doesNotMatch(r.stdout, /a secret request/, `${name}: текст запиту людини не повертається`);
  }
  await stop(server.child);
  for (const [name, cmd] of cases) {
    const r = run(cmd, "live-stopped");
    assert.deepEqual([r.status, r.stdout], [0, ""], `${name}: канвас зупинено — тихо`);
  }
});

test("3: D — агент, підключений старішим Deai (old), канвас на старті доповнює сам; stale не чіпає", async (t) => {
  const first = await boot(t, PORT_BASE + 40);
  await stop(first.child);
  const space = first.spaces[0].path;
  const old = { command: "python3", args: [MCP, "--space", "studio"], tools: { state: { eager: true } } };
  mkdirSync(path.join(space, ".agents"));
  writeFileSync(path.join(space, ".agents", "mcp_config.json"), JSON.stringify({ mcpServers: { deai: old } }));
  const moved = { command: "python3", args: ["/moved/deai/bin/deai-mcp.py", "--space", "studio"] };
  mkdirSync(path.join(space, ".kiro", "settings"), { recursive: true });
  writeFileSync(path.join(space, ".kiro", "settings", "mcp.json"), JSON.stringify({ mcpServers: { deai: moved } }));
  const server = await boot(t, PORT_BASE + 60, { machine: first });
  const deadline = Date.now() + 15000;
  let rows = [];
  while (Date.now() < deadline) {
    rows = (await (await fetch(`${server.url}/api/agents-md?space=studio`)).json()).agents ?? [];
    if (rows.find((a) => a.id === "antigravity")?.state === "ok") break;
    await new Promise((done) => setTimeout(done, 250));
  }
  assert.deepEqual(rows.map((a) => [a.id, a.state, a.detected]), [["antigravity", "ok", false], ["kiro", "stale", false]]);
  const tools = JSON.parse(readFileSync(path.join(space, ".agents", "mcp_config.json"), "utf8")).mcpServers.deai.tools;
  assert.ok(Object.keys(tools).length > 10 && tools.publish?.eager === true, "повний набір інструментів");
  assert.deepEqual(JSON.parse(readFileSync(path.join(space, ".kiro", "settings", "mcp.json"), "utf8")).mcpServers.deai, moved);
});

test("4: E — агентів не знайдено: рядок без кнопки й без файлів; «Інший агент» кладе в буфер запис сервера deai", async (t) => {
  const server = await boot(t, PORT_BASE + 80);
  const { page, errors } = await openAgents(t, server);
  await page.waitForSelector(".fr-none", { timeout: 15000 });
  assert.equal((await page.locator(".fr-none").textContent()).trim(), "Агентів на цьому компʼютері не знайдено");
  assert.equal(await page.locator(".fr-files, [data-agent]").count(), 0);
  await page.click('[data-v="othercopy"]');
  await toastIs(page, "Налаштування скопійовано — вставте їх у список серверів MCP свого агента");
  assert.deepEqual(JSON.parse(await page.evaluate(() => navigator.clipboard.readText())),
    { mcpServers: { deai: { command: "python3", args: [MCP, "--space", "studio"] } } });
  assert.deepEqual(errors, []);
});

guardRealDeai();
````

- [ ] **Step 2: Три наявні живі файли — на нові рядки.** `agents-md` (сценарій 5: рядок Claude Code пише пакет і прибирає хук; клієнти — тимчасова домівка), `first-run` (сценарій 5: «Підключити» для `missing`), `island-wave4` (острів після «Підключити» в рядку агента). Селектор рядка — `.set-row[data-agent]`: `[data-agent]` має й кнопка.

Знайти (`tests/live/agents-md.test.mjs`, на `bc2d34c` — рядок 12):

````js
 *   3 (новіший)                 — `canUpdate`/плашка `agNewerNote`; кнопка `disabled`.
 *   4 (копіювання)              — `agentsCopy`: `writeText` синхронно з кліку, тост `agCopied`.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
````

Замінити на:

````js
 *   3 (новіший)                 — `canUpdate`/плашка `agNewerNote`; кнопка `disabled`.
 *   4 (копіювання)              — `agentsCopy`: `writeText` синхронно з кліку, тост `agCopied`.
 *   5 (рядок Claude Code)       — `agentRows`/`agentRowsHTML`, `agentsAgent` (POST {agent, connect}), `agentToastKey`; `agent_clients.connect`
 *                                 і `disconnect` (план В).
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
````

Знайти (`tests/live/agents-md.test.mjs`, на `bc2d34c` — рядок 31):

````js
test.after(async () => { await browser?.close(); });

/** `file(dir)` — що покласти в AGENTS.md простору до старту сторінки (`null` — нічого). */
async function boot(t, portBase, file) {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
  });
  t.after(() => stop(server.child));
  const target = path.join(server.spaces[0].path, "AGENTS.md");
  if (file !== null) writeFileSync(target, file);
````

Замінити на:

````js
test.after(async () => { await browser?.close(); });

/** `file(dir)` — що покласти в AGENTS.md простору до старту сторінки (`null` — нічого); `agents` — які клієнти «встановлено» в тимчасовій
    домівці (тека користувача клієнта, план В). Змінні тек клієнтів оточення прогону до сервера не доходять. */
async function boot(t, portBase, file, agents = {}) {
  const X = taskFixture({ html: MOCKUP });
  const server = await startServer(null, {
    portBase,
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: X.dir, title: "Задача" } } }],
    env: { CLAUDE_CONFIG_DIR: "", CODEX_HOME: "", COPILOT_HOME: "" },
  });
  t.after(() => stop(server.child));
  if (agents.claude) mkdirSync(path.join(server.home, ".claude"));
  if (agents.codex) mkdirSync(path.join(server.home, ".codex"));
  const target = path.join(server.spaces[0].path, "AGENTS.md");
  if (file !== null) writeFileSync(target, file);
````

Знайти (`tests/live/agents-md.test.mjs`, на `bc2d34c` — рядок 163):

````js
});

test("5: «Claude Code» — «Підключити» ставить CLAUDE.md і хук, галочка; «Відключити» знімає хук, кнопка знову", async (t) => {
  const server = await boot(t, PORT_BASE + 40, null);
  const { page, errors } = server;
  const space = server.spaces[0].path;
  const settings = path.join(space, ".claude", "settings.local.json");
  const claude = path.join(space, "CLAUDE.md");
  const port = new URL(server.url).port;
  await gear(page);
  await toAgents(page);
  await page.waitForSelector('[data-claude="missing"][data-hook="missing"]', { timeout: 15000 });
  assert.equal(await page.locator(".fr-will li").count(), 2, "список «що буде записано»: CLAUDE.md і хук");
  assert.match(await page.locator(".fr-will").textContent(), /CLAUDE\.md.*\.claude\/settings\.local\.json/);
  assert.equal((await page.locator('[data-claude] [data-v="claude"]').textContent()).trim(), "Підключити");
  assert.equal(existsSync(settings), false, "до згоди нічого не записано");

  await page.click('[data-claude] [data-v="claude"]');
  await page.waitForSelector('[data-claude="ok"][data-hook="ok"]', { timeout: 15000 });
  assert.equal((await toastText(page)).trim(), "Підключено · правки Claude Code в історії — як AI");
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n");
  const cmd = JSON.parse(readFileSync(settings, "utf8")).hooks.Stop[0].hooks[0].command;
  assert.ok(cmd.endsWith("# deai-autosync"), "наша мітка");
  assert.ok(cmd.includes(`:${port}/api/autosync`), "порт цього канваса");
  assert.equal(await page.locator(".fr-will").count(), 0, "підключено — списку нема");
  assert.match(await page.locator("[data-claude]").textContent(), /Читає AGENTS\.md; його правки в історії — як AI\./);
  assert.equal((await page.locator('[data-claude] [data-v="unhook"]').textContent()).trim(), "Відключити");
  assert.equal((await api(server)).hook.state, "ok");

  await page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
  await page.click('[data-claude] [data-v="unhook"]');
  await page.waitForSelector('[data-claude="ok"][data-hook="missing"]', { timeout: 15000 });
  assert.equal((await toastText(page)).trim(), "Хук відключено");
  assert.equal(existsSync(settings), false, "файл, що став порожнім, видалено");
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n", "CLAUDE.md не зачеплено");
  assert.equal(await page.locator(".fr-will li").count(), 1, "знову один пункт — хук");
  assert.equal((await page.locator('[data-claude] [data-v="claude"]').textContent()).trim(), "Підключити", "кнопка повернулась");
  assert.deepEqual(errors, []);
});
````

Замінити на:

````js
});

test("5: рядок «Claude Code» — «Підключити» пише пакет (CLAUDE.md, хуки, сервер MCP), галочка; «Відключити» прибирає, CLAUDE.md лишається", async (t) => {
  const server = await boot(t, PORT_BASE + 40, null, { claude: true, codex: true });
  const { page, errors } = server;
  const space = server.spaces[0].path;
  const settings = path.join(space, ".claude", "settings.local.json");
  const mcp = path.join(space, ".mcp.json");
  const claude = path.join(space, "CLAUDE.md");
  const port = new URL(server.url).port;
  await gear(page);
  await toAgents(page);
  await page.waitForSelector('[data-agent="claude"][data-state="missing"]', { timeout: 15000 });
  assert.deepEqual(await page.locator(".set-row[data-agent]").evaluateAll((els) => els.map((e) => e.dataset.agent)), ["claude", "codex"]);
  assert.equal((await page.locator('[data-agent="claude"] .set-row-s').textContent()).trim(), "не підключено");
  assert.equal((await page.locator('[data-agent="claude"] [data-v="agent"]').textContent()).trim(), "Підключити");
  assert.match(await page.locator(".fr-files dl").textContent(), /Claude CodeCLAUDE\.md \.claude\/settings\.local\.json \.mcp\.json/);
  assert.equal(existsSync(settings), false, "до згоди нічого не записано");

  await page.click('[data-agent="claude"] [data-v="agent"]');
  await page.waitForSelector('[data-agent="claude"][data-state="ok"]', { timeout: 15000 });
  assert.equal((await toastText(page)).trim(), "Claude Code підключено");
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n");
  const doc = JSON.parse(readFileSync(settings, "utf8"));
  assert.ok(doc.hooks.Stop[0].hooks[0].command.endsWith(`:${port}/api/autosync || true # deai-autosync`), "Stop-хук автосинку на порт цього канваса");
  assert.ok(doc.hooks.SessionStart[0].hooks[0].command.includes(`:${port}/api/agent-state/claude/start/studio || true # deai-state`));
  assert.ok(doc.hooks.UserPromptSubmit[0].hooks[0].command.includes(`:${port}/api/agent-state/claude/prompt/studio || true # deai-state`));
  assert.deepEqual(doc.enabledMcpjsonServers, ["deai"]);
  assert.equal(JSON.parse(readFileSync(mcp, "utf8")).mcpServers.deai.alwaysLoad, true);
  assert.equal(await page.locator('[data-agent="claude"] .set-row-s').count(), 0, "підключено — без слова");
  assert.equal((await page.locator('[data-agent="claude"] [data-v="agent"]').textContent()).trim(), "Відключити");
  assert.deepEqual(await page.locator(".set-row[data-agent]").evaluateAll((els) => els.map((e) => e.dataset.agent)), ["claude", "codex"], "рядок не стрибає");
  assert.equal(await page.locator('[data-agent="codex"][data-state="missing"]').count(), 1, "інший агент не зачеплено");
  assert.equal((await api(server)).hook.state, "ok", "острів бачить Stop-хук");

  await page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
  await page.click('[data-agent="claude"] [data-v="agent"]');
  await page.waitForSelector('[data-agent="claude"][data-state="missing"]', { timeout: 15000 });
  assert.equal((await toastText(page)).trim(), "Claude Code відключено");
  assert.equal(existsSync(settings), false, "файл, що став порожнім, видалено");
  assert.equal(existsSync(mcp), false);
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n", "CLAUDE.md лишається");
  assert.equal((await page.locator('[data-agent="claude"] [data-v="agent"]').textContent()).trim(), "Підключити", "кнопка повернулась");
  assert.deepEqual(errors, []);
});
````

Знайти (`tests/live/first-run.test.mjs`, на `bc2d34c` — рядок 9):

````js
 *   3 майстер       — крок 4 «Демо-задача (Tally)»: назва й id вимкнені, «Створити й відкрити» відкриває `tally-demo`.
 *   4 «Огляд»       — `DEAI_SHOTS_NODE` → `no-browser`: рядок, команда, «Зняти кадри» вимкнена, `shotscmd` копіює.
 *   5 AGENTS.md     — `missing` → «Підключити» → CLAUDE.md `@AGENTS.md`; `no-import` → «Підключити» → імпорт на початку, решта ціла.
 *   6 пароль        — посилання на картці й пункт меню «Опублікувати» відкривають шухляду з фокусом на полі пароля.
 */
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
````

Замінити на:

````js
 *   3 майстер       — крок 4 «Демо-задача (Tally)»: назва й id вимкнені, «Створити й відкрити» відкриває `tally-demo`.
 *   4 «Огляд»       — `DEAI_SHOTS_NODE` → `no-browser`: рядок, команда, «Зняти кадри» вимкнена, `shotscmd` копіює.
 *   5 AGENTS.md     — рядок Claude Code (план В): `missing` → «Підключити» → CLAUDE.md `@AGENTS.md`; власний CLAUDE.md без імпорту → `old`
 *                     → «Оновити» → імпорт на початку, решта ціла.
 *   6 пароль        — посилання на картці й пункт меню «Опублікувати» відкривають шухляду з фокусом на полі пароля.
 */
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
````

Знайти (`tests/live/first-run.test.mjs`, на `bc2d34c` — рядок 150):

````js
});

test("5: AGENTS.md — «Підключити» для missing і no-import; власний текст CLAUDE.md лишається байт у байт", async (t) => {
  const server = await withSpace(t, 4);
  const claude = path.join(server.spaces[0].path, "CLAUDE.md");
  const { page, errors } = await open(t, server);
````

Замінити на:

````js
});

test("5: AGENTS.md — «Підключити» для missing, «Оновити», коли CLAUDE.md втратив імпорт; власний текст CLAUDE.md лишається байт у байт", async (t) => {
  const server = await withSpace(t, 4, { env: { CLAUDE_CONFIG_DIR: "" } });
  mkdirSync(path.join(server.home, ".claude"));                    // Claude Code «встановлено» в тимчасовій домівці
  const claude = path.join(server.spaces[0].path, "CLAUDE.md");
  const { page, errors } = await open(t, server);
````

Знайти (`tests/live/first-run.test.mjs`, на `bc2d34c` — рядок 158):

````js
  await page.waitForSelector(".set-nav", { timeout: 15000 });
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector('[data-claude="missing"] [data-v="claude"]', { timeout: 15000 });
  await page.click('[data-claude="missing"] [data-v="claude"]');
  await page.waitForSelector('[data-claude="ok"]');
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n");
  writeFileSync(claude, "# Правила команди\r\nкінець");
  await page.click('.set-nav [data-v="mods"]');
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector('[data-claude="no-import"] [data-v="claude"]', { timeout: 15000 });
  await page.click('[data-claude="no-import"] [data-v="claude"]');
  await page.waitForSelector('[data-claude="ok"]');
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n\n# Правила команди\r\nкінець");
  assert.match(await page.locator("#fr-run-cmd").textContent(), /^cd .+ && claude$/);
````

Замінити на:

````js
  await page.waitForSelector(".set-nav", { timeout: 15000 });
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector('[data-agent="claude"][data-state="missing"] [data-v="agent"]', { timeout: 15000 });
  await page.click('[data-agent="claude"][data-state="missing"] [data-v="agent"]');
  await page.waitForSelector('[data-agent="claude"][data-state="ok"]');
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n");
  writeFileSync(claude, "# Правила команди\r\nкінець");
  await page.click('.set-nav [data-v="mods"]');
  await page.click('.set-nav [data-v="agents"]');
  await page.waitForSelector('[data-agent="claude"][data-state="old"] [data-v="agent"]', { timeout: 15000 });
  assert.equal((await page.locator('[data-agent="claude"] [data-v="agent"]').textContent()).trim(), "Оновити");
  await page.click('[data-agent="claude"][data-state="old"] [data-v="agent"]');
  await page.waitForSelector('[data-agent="claude"][data-state="ok"]');
  assert.equal(readFileSync(claude, "utf8"), "@AGENTS.md\n\n# Правила команди\r\nкінець");
  assert.match(await page.locator("#fr-run-cmd").textContent(), /^cd .+ && claude$/);
````

Знайти (`tests/live/island-wave4.test.mjs`, на `bc2d34c` — рядок 345):

````js
  /* Справжній сервер і справжній хук: стан хука береться з тієї ж відповіді `/api/agents-md`, що її міняють кнопки розділу. */
  const fx = taskFixture({ html, pages: PAGES });
  const srv = await startServer(null, { portBase: PORT_BASE + 300, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: fx.dir, title: "Задача" } } }] });
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open({ base: srv.url, realHook: true });
````

Замінити на:

````js
  /* Справжній сервер і справжній хук: стан хука береться з тієї ж відповіді `/api/agents-md`, що її міняють кнопки розділу. */
  const fx = taskFixture({ html, pages: PAGES });
  const srv = await startServer(null, { portBase: PORT_BASE + 300, spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks: { t1: { dir: fx.dir, title: "Задача" } } }],
    env: { CLAUDE_CONFIG_DIR: "" } });
  mkdirSync(path.join(srv.home, ".claude"));                      // рядок Claude Code є лише для знайденого клієнта (план В)
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open({ base: srv.url, realHook: true });
````

Знайти (`tests/live/island-wave4.test.mjs`, на `bc2d34c` — рядок 354):

````js
    await page.waitForSelector(".set-nav", { timeout: 15000 });
    await page.click('.set-nav [data-v="agents"]');
    await page.click('[data-claude] [data-v="claude"]');
    await page.waitForSelector('[data-claude="ok"][data-hook="ok"]', { timeout: 15000 });
    await stateIs(page, "idle");
    await page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
    await page.click('[data-claude] [data-v="unhook"]');
    await page.waitForSelector('[data-claude="ok"][data-hook="missing"]', { timeout: 15000 });
    await stateIs(page, "idle"); await page.waitForTimeout(600);
    assert.equal(await page.locator('#hud .ds-island[data-state="off"]').count(), 0);
````

Замінити на:

````js
    await page.waitForSelector(".set-nav", { timeout: 15000 });
    await page.click('.set-nav [data-v="agents"]');
    await page.click('[data-agent="claude"] [data-v="agent"]');
    await page.waitForSelector('[data-agent="claude"][data-state="ok"]', { timeout: 15000 });
    await stateIs(page, "idle");
    await page.waitForFunction(() => !document.querySelector("#cv-toast.show"), null, { timeout: 15000 });
    await page.click('[data-agent="claude"] [data-v="agent"]');
    await page.waitForSelector('[data-agent="claude"][data-state="missing"]', { timeout: 15000 });
    await stateIs(page, "idle"); await page.waitForTimeout(600);
    assert.equal(await page.locator('#hud .ds-island[data-state="off"]').count(), 0);
````

- [ ] **Step 3: Старих селекторів і імен ніде не лишилось.** Обидві команди — без виводу:

  ```bash
  grep -rnE 'data-claude|data-hook|data-v="claude"|data-v="unhook"|fr-will|frClaude|frHook' tests/live
  grep -rnE 'claudeRow|claudeToastKey|unhookToastKey|frClaude|frHook|WILL_' app tests | grep -v "assert.doesNotMatch"
  ```

- [ ] **Step 4: Порти живих файлів не перетинаються**

  ```bash
  T=$(mktemp -d); HOME=$T node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
  ```

  Очікується: `# pass 2`, `# fail 0`.

- [ ] **Step 5: Живі прогони — по файлу, під замком** (команда в «Спільних правилах»), `<f>` по черзі: `agent-connect`, `agents-md`, `first-run`, `island-wave4`, `viewport`.

  Очікується: `agent-connect` — `# pass 5`, `agents-md` — `# pass 6`, `first-run` — `# pass 7`, `island-wave4` — `# pass 14`, `viewport` — `# pass 7`; `# fail 0` у кожному.

- [ ] **Step 6: Коміт**

  ```bash
  git add -- tests/live/agent-connect.test.mjs
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(live): підключення агентів — стани A–E, команда хука кожного клієнта з файла, автооновлення, «Інший агент»; рядки агентів у трьох живих файлах" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/agent-connect.test.mjs tests/live/agents-md.test.mjs tests/live/first-run.test.mjs tests/live/island-wave4.test.mjs
  ```

---

## Task 6: Мутації, повні набори, ревʼю

**Files:** нічого не змінюється (мутації відновлюють файли байт у байт).

- [ ] **Step 1: Мутації.** Збережіть скрипт ПОЗА деревом — у `$M/mutate.py`, де `M=$(mktemp -d)`, — і запустіть з кореня дерева. Кожна мутація ламає один запобіжник, названий тест мусить упасти (`KILLED`); остання — живий файл під замком. Жодного `SURVIVED` чи `MISSING`.

````python
"""Mutation proofs of plan В: every new guard fails when its code is broken. Save this file OUTSIDE the tree and run it from the
tree root: `python3 -B /path/to/mutate.py [part of a title]` (with a part — only the mutations whose title has it).

Each mutation is applied to ONE file, the named test runs, the file is restored byte-for-byte (finally), and the line says
KILLED (the test failed, as it must) or SURVIVED. Exit code 1 when anything survived or a mutated text is missing.
"""
import os
import subprocess
import sys
import tempfile

PY = 'python3 -B -m unittest discover -s tests -p {}'
JS = 'node --test {}'
LIVE = ('L=; until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 5; done && L=1; '
        'HOME=$(mktemp -d) node --import ./tests/live/_env.mjs --test tests/live/{}.test.mjs; rc=$?; '
        '[ -n "$L" ] && rmdir /tmp/deai-live.lock; exit $rc')
AC = 'app/agent_clients.py'
CLIENTS = PY.format('test_agent_clients.py')
MUTATIONS = [
    ('detect: the variable is ignored', AC,
     "        path = env.get(var) if var and env.get(var) else os.path.join(home, *rel.split('/'))\n",
     "        path = os.path.join(home, *rel.split('/'))\n", CLIENTS),
    ('detect: the ~/.gemini folder means Gemini CLI', AC, "(None, '.gemini/settings.json', 'file')", "(None, '.gemini', 'dir')", CLIENTS),
    ('rows: an agent not found but with our record is hidden', AC,
     "    rest = [{**st, 'detected': False} for a, st in rows if not detected(a, env) and st['ours']]\n", "    rest = []\n", CLIENTS),
    ('ctx: any space id goes into the shell line', AC,
     "    if not isinstance(space, str) or not spaces.SPACE_ID_RE.fullmatch(space):\n", "    if not isinstance(space, str):\n", CLIENTS),
    ('devin: the command is not in sh -c', AC, "_Hook((), 'SessionStart', _state('devin', 'start', sh=True))",
     "_Hook((), 'SessionStart', _state('devin', 'start'))", CLIENTS),
    ('gemini: the pointer is CLAUDE.md', AC, "        _pointer(agents_md.GEMINI_NAME),\n", "        _pointer(agents_md.CLAUDE_NAME),\n", CLIENTS),
    ('hook: a foreign hook of a mixed group is dropped', AC,
     "                if rest:\n                    kept.append({**g, 'hooks': rest})\n", "                pass\n", CLIENTS),
    ('hook: the mark anywhere in the command counts', AC,
     "e['command'].rstrip().endswith(mark)", "mark in e['command']", CLIENTS),
    ('state: a record for another port is old', AC,
     "    if len(found) == 1 and (needle is None or any(needle in s for s in _strings(found[0]))):\n",
     "    if len(found) == 1:\n", CLIENTS),
    ('state: stale loses to absent records', AC, "    if 'stale' in core:\n        return 'stale'\n", "", CLIENTS),
    ('state: shared reads as ok', AC, "        return 'shared' if shared else 'ok'\n", "        return 'ok'\n", CLIENTS),
    ('state: elsewhere for every agent', AC, "        elsewhere = a.id == 'claude' and claude_hook._elsewhere(space_dir)\n",
     "        elsewhere = claude_hook._elsewhere(space_dir)\n", CLIENTS),
    ('git: no answer means not tracked', AC, "    if r.returncode != 0:\n        return set(rels)\n",
     "    if r.returncode != 0:\n        return set()\n", CLIENTS),
    ('connect: a tracked file is written', AC, "        if f.kind == 'pointer' or rel not in tracked:\n", "        if True:\n", CLIENTS),
    ('connect: elsewhere is written', AC, "    if st['state'] in ('ok', 'shared', 'elsewhere'):\n", "    if st['state'] in ('ok', 'shared'):\n",
     CLIENTS),
    ('read: a symlinked file is followed', AC,
     "    if os.path.islink(path) or (os.path.lexists(path) and not os.path.isfile(path)):\n        raise OSError(f'{rel}: not a regular file')\n",
     "    if False:\n        raise OSError(f'{rel}: not a regular file')\n", CLIENTS),
    ('read: a read-only file is rewritten', AC, "    if os.path.exists(path) and not (os.stat(path).st_mode & 0o200):\n",
     "    if False:\n", CLIENTS),
    ('json: a duplicate key is merged', AC, "object_pairs_hook=_no_dupes)", "object_pairs_hook=dict)", CLIENTS),
    ('write: a change between read and replace is lost', AC,
     "        if _read_raw(space_dir, rel) != before:\n            raise ValueError('changed')\n        os.replace(tmp, path)\n",
     "        os.replace(tmp, path)\n", CLIENTS),
    ('remove: a change before removal is lost', AC,
     "def _remove(space_dir, rel, before):\n    if _read_raw(space_dir, rel) != before:\n        raise ValueError('changed')\n",
     "def _remove(space_dir, rel, before):\n", CLIENTS),
    ('write: the mode of their file is not kept', AC, "        if mode is not None:\n            os.chmod(tmp, mode)\n", "", CLIENTS),
    ('cursor: the script is not executable', AC, "0o777 if executable else 0o666", "0o666", CLIENTS),
    ('exclude: a created file gets no line', AC, "    if raw is None:\n        _exclude(space_dir, rel)\n", "", CLIENTS),
    ('exclude: the line stays after removal', AC, "    _remove(space_dir, rel, raw)\n    _unexclude(space_dir, rel)\n",
     "    _remove(space_dir, rel, raw)\n", CLIENTS),
    ('exclude: a symlinked .git is written through', AC, "    if os.path.islink(g) or not os.path.isdir(g):\n        return None\n",
     "    if not os.path.lexists(g):\n        return None\n", CLIENTS),
    ('toml: a foreign file without tomllib is appended', AC, "    if _tomllib is None:\n        raise OSError(f'{rel}: no tomllib')\n",
     "    if _tomllib is None:\n        return\n", CLIENTS),
    ('toml: disconnect does not leave their text byte for byte', AC,
     "            return raw, (text.encode('utf-8') if text.strip() else None)\n",
     "            return raw, ((text.strip() + '\\n').encode('utf-8') if text.strip() else None)\n", CLIENTS),
    ('disconnect: the pointer goes too', AC, "    files = [(f, _rel(space_dir, f)) for f in a.files if f.kind != 'pointer']\n",
     "    files = [(f, _rel(space_dir, f)) for f in a.files]\n", CLIENTS),
    ('upgrade: a missing agent is connected', AC, "        if status(space_dir, a.id, c)['state'] != 'old':\n",
     "        if status(space_dir, a.id, c)['state'] not in ('old', 'missing'):\n", CLIENTS),
    ('upgrade: one failing agent stops the rest', AC, "        except Exception as e:  # noqa: BLE001 — один агент не зупиняє решту\n",
     "        except ZeroDivisionError as e:  # noqa: BLE001 — один агент не зупиняє решту\n", CLIENTS),
    ('route: a bad agent or connect is accepted', 'app/serve.py',
     "            if not isinstance(agent, str) or agent not in agent_clients.BY_ID or not isinstance(payload.get('connect'), bool):\n",
     "            if not isinstance(agent, str):\n", PY.format('test_agents_md.py')),
    ('route: a free-form error reaches the page', 'app/serve.py',
     "            code = 'changed' if isinstance(e, ValueError) and str(e) == 'changed' else 'unreadable'\n",
     "            code = str(e)\n", PY.format('test_agents_md.py')),
    ('route: claude true wins over hook false', 'app/serve.py',
     "        elif payload.get('hook') is False:\n            write = ('claude', False)\n        elif payload.get('claude') is True:\n"
     "            write = ('claude', True)\n",
     "        elif payload.get('claude') is True:\n            write = ('claude', True)\n        elif payload.get('hook') is False:\n"
     "            write = ('claude', False)\n", PY.format('test_agents_md.py')),
    ('start: agents are not upgraded', 'app/serve.py',
     "            threading.Thread(target=_in_space(agent_clients.upgrade_spaces), args=(srv.server_address[1], UPDATER_ROOT),\n",
     "            threading.Thread(target=lambda *a: None, args=(srv.server_address[1], UPDATER_ROOT),\n", PY.format('test_agent_guide.py')),
    ('rows: missing has no main button', 'app/setup-model.js',
     '      case "missing": return row("dot", null, { key: "frAgentMissing", file }, "connect");\n',
     '      case "missing": return row("dot", null, { key: "frAgentMissing", file }, "disconnect");\n', JS.format('tests/setup-model.test.mjs')),
    ('rows: unreadable gets Disconnect without our record', 'app/setup-model.js', '    const off = a.ours === true ? "disconnect" : null;\n',
     '    const off = "disconnect";\n', JS.format('tests/setup-model.test.mjs')),
    ('toast: a failed action reads as success', 'app/setup-model.js',
     '  if (!data || data.agentError || typeof data.state !== "string") return "frAgentFailed";\n',
     '  if (!data) return "frAgentFailed";\n', JS.format('tests/setup-model.test.mjs')),
    ('other agent: the entry has no space', 'app/setup-model.js', 'args: [mcpPath, "--space", space]', 'args: [mcpPath]',
     JS.format('tests/setup-model.test.mjs')),
    ('html: Disconnect is sent as connect', 'app/first-run.js', ' data-connect="${r.button === "disconnect" ? "0" : "1"}"', ' data-connect="1"',
     JS.format('tests/agents-view.test.mjs')),
    ('live: the row is not repainted after the answer', 'app/app.js',
     "  if (data) { agentsSt.data = data; adoptHookState(sid, data); ", "  if (data) { adoptHookState(sid, data); ", LIVE.format('agent-connect')),
]


def main():
    env = {k: v for k, v in os.environ.items() if k != 'DEAI_HOME'}
    home = tempfile.mkdtemp(prefix='mut-home-')
    env.update(HOME=home, DEAI_HOME=os.path.join(home, 'deai'))
    bad = 0
    only = sys.argv[1] if len(sys.argv) > 1 else None
    for title, path, old, new, cmd in MUTATIONS:
        if only and only not in title:
            continue
        with open(path, encoding='utf-8') as f:
            src = f.read()
        if src.count(old) != 1:
            print(f'MISSING   {title}: the mutated text is not in {path} exactly once')
            bad += 1
            continue
        try:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(src.replace(old, new))
            r = subprocess.run(cmd, shell=True, capture_output=True, text=True, env=env, timeout=900)
        finally:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(src)
        killed = r.returncode != 0
        bad += not killed
        print(f'{"KILLED  " if killed else "SURVIVED"}  {title}  ({cmd if len(cmd) < 90 else cmd[:87] + "…"})')
    print('total', len(MUTATIONS))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
````

  ```bash
  python3 -B "$M/mutate.py"
  git status --short
  ```

  Очікується: `KILLED` у кожному рядку, `total 40`, код виходу 0. `git status --short` — порожньо.

- [ ] **Step 2: Повні набори** — форми з `package.json`, Python — лише з тимчасовим `HOME` і без зовнішнього `DEAI_HOME`:

  ```bash
  T=$(mktemp -d); HOME=$T node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
  T=$(mktemp -d); HOME=$T node --test commenter/test/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
  T=$(mktemp -d); HOME=$T node tests/inspector-core.test.mjs; echo rc=$?
  T=$(mktemp -d); env -u DEAI_HOME HOME=$T python3 -B -m unittest discover -s tests 2>&1 | tail -3
  T=$(mktemp -d); env -u DEAI_HOME HOME=$T python3 -B -m unittest discover -s bin -p 'test_*.py' 2>&1 | tail -3
  T=$(mktemp -d); env -u DEAI_HOME HOME=$T python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -3
  ```

  Очікується: Node — `# tests 4283`, `# pass 4283`, `# fail 0`; коментатор — `# pass 38`; `inspector-core` — `rc=0`; Python `tests` — `Ran 6428 tests`, `OK (skipped=3)`; `bin` — `Ran 226 tests`, `OK`; `app` — `Ran 170 tests`, `OK`.

- [ ] **Step 3: Ревʼю.** Один рецензент на діапазон `bc2d34c..HEAD`: відповідність спеці (розділи з «Джерел») і відхиленням вище, правила запису («чужого не чіпаємо», атомарність, `exclude`, `shared`), команди хуків (лише `127.0.0.1`, `-f`, `|| true`, мітка останньою), що нічого не пишеться поза текою простору й у глобальні теки клієнтів, тести, які пройшли б зі зламаним кодом. Правки за ревʼю — окремими комітами, кожна з тестом, що спершу червоний.

---

## Task 7: Звіт контролерові

- [ ] **Step 1:** SHA гілки `feat/agent-connect`, список комітів, вивід кожної «Очікується» з цього плану, мутації (`KILLED` усі), повні набори, живі прогони, ревʼю й правки за ним, відхилення 1–10 і всі місця, де «Знайти» довелось шукати за якорем.
