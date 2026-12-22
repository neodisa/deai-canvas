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


def _too_broad(space_dir):
    """Тека простору — корінь, домівка чи її предок: там «файли простору» — глобальні файли клієнтів (`~/.claude/…`), а їх канвас
    не пише ніколи. Такої теки реєстр не прийме (`spaces.check_new_path`), але реєстр можна правити руками."""
    real = os.path.realpath(space_dir)
    home = os.path.realpath(os.path.expanduser('~'))
    return real == os.sep or home == real or home.startswith(real.rstrip(os.sep) + os.sep)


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
    """`(файл exclude, шлях теки простору від кореня репозиторію)` чи `None`. Де exclude, каже git: `.git/info/exclude` теки
    простору, спільний exclude worktree чи submodule (файл `.git`), exclude іншого репозиторію, у якому лежить тека простору (там
    наші файли — теж чужі для команди). `.git` теки простору — симлінк, git не відповів, `info` чи `exclude` — симлінк — `None`:
    через симлінк дописали б файл поза `.git`."""
    if os.path.islink(os.path.join(space_dir, '.git')) or not _in_repo(space_dir):
        return None
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    try:
        r = subprocess.run(['git', '-C', space_dir, 'rev-parse', '--git-path', 'info/exclude', '--show-prefix'],
                           capture_output=True, timeout=GIT_TIMEOUT, env=env, check=False)
    except (OSError, subprocess.SubprocessError):
        return None
    out = r.stdout.decode('utf-8', 'surrogateescape').split('\n')
    if r.returncode != 0 or len(out) < 2 or not out[0]:
        return None
    p = os.path.normpath(os.path.join(os.path.realpath(space_dir), out[0]))      # відносний — від теки простору
    if os.path.islink(os.path.dirname(p)) or os.path.islink(p):
        return None
    return p, out[1]


def _pattern(prefix, rel):
    """Рядок exclude файла: від кореня репозиторію; знаки шаблонів gitignore (`\\`, `*`, `?`, `[`) у назвах тек — екрановані."""
    return '/' + ''.join('\\' + ch if ch in '\\*?[' else ch for ch in prefix + rel)


def _rewrite(p, text):
    """Атомарна заміна `exclude`: тимчасовий файл поруч, ті самі права, `os.replace`; збій — файл цілий, тимчасового нема."""
    tmp = f'{p}.{os.getpid()}.{uuid.uuid4().hex[:8]}.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', errors='surrogateescape', newline='') as fh:
            fh.write(text)
        os.chmod(tmp, os.stat(p).st_mode & 0o777)
        os.replace(tmp, p)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


#: Мітка над рядком exclude файла, який був і без нас: лише таку пару прибираємо, коли файл лишається.
EXCLUDE_MARK = '# Deai: hidden while connected'


def _exclude(space_dir, rel, mark=False):
    """Локально сховати від git файл із нашими даними; раз. `mark` — файл був і без нас: над рядком стає наша мітка. Рядок, який
    уже є, лишається як є: його міг написати дизайнер. Best-effort: збій тут не провалює «Підключити»."""
    found = _exclude_file(space_dir)
    if found is None:
        return
    p, prefix = found
    line = _pattern(prefix, rel)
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
            fh.write(('' if not old or old.endswith('\n') else '\n') + (EXCLUDE_MARK + '\n' if mark else '') + line + '\n')
    except OSError:
        pass


def exposed(space_dir, rel):
    """Чи може `git add -A` забрати файл: тека в репозиторії, а git його не ігнорує. Спитати не вдалося — `False`."""
    if not _in_repo(space_dir):
        return False
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    try:
        r = subprocess.run(['git', '-C', space_dir, 'check-ignore', '-q', '--', rel], capture_output=True, timeout=GIT_TIMEOUT, env=env, check=False)
    except (OSError, subprocess.SubprocessError):
        return False
    return r.returncode == 1


def _unexclude(space_dir, rel, marked_only=False):
    """Прибрати рядок файла, якого вже нема, разом із нашою міткою над ним; `marked_only` — файл лишається, тож іде лише позначена
    пара. Решта байт у байт. Best-effort."""
    found = _exclude_file(space_dir)
    if found is None:
        return
    p, prefix = found
    line = _pattern(prefix, rel)
    try:
        with open(p, encoding='utf-8', errors='surrogateescape', newline='') as fh:
            old = fh.read()
        rows = old.splitlines(keepends=True)
        drop = set()
        for i, ln in enumerate(rows):
            if ln.strip() != line:
                continue
            if i and rows[i - 1].strip() == EXCLUDE_MARK:
                drop.update((i - 1, i))
            elif not marked_only:
                drop.add(i)
        if drop:
            _rewrite(p, ''.join(ln for i, ln in enumerate(rows) if i not in drop))
    except OSError:
        pass


def _holds_ours(space_dir, rel, rules):
    """Чи лишилось у файлі щось наше: запис будь-якого агента чи правило теки проєкту з `rules`. Файл не прочитати — «так»:
    у ньому можуть бути наші дані й чужі токени, тож ховаємо далі."""
    try:
        raw = _read_raw(space_dir, rel)
        if raw is None:
            return False
        for a in AGENTS:
            for f in a.files:
                if f.kind == 'pointer' or _rel(space_dir, f) != rel:
                    continue
                if f.kind == 'json':
                    doc = _parse_json(raw, rel)
                    for r in f.records:
                        r.check(doc)
                    if any(r.found(doc) for r in f.records):
                        return True
                    perms = doc.get('permissions')
                    if any(x in rules for v in (perms.values() if isinstance(perms, dict) else ()) if isinstance(v, list) for x in v):
                        return True
                elif f.kind == 'toml':
                    if _toml_blocks(_toml_text(raw, rel), rel):
                        return True
                elif STATE_MARK.encode('utf-8') in raw:
                    return True
    except OSError:
        return True
    return False


def release(space_dir, rel, rules=()):
    """Наше з файла, що лишається, прибрано: коли в ньому нема вже нічого нашого, забрати свою позначену пару з exclude. `rules` —
    правила тек, записані за нами; `None` — невідомо які, тоді нічого не чіпаємо."""
    if rules is not None and not _holds_ours(space_dir, rel, rules):
        _unexclude(space_dir, rel, marked_only=True)


def _our_rules(space_id):
    """Правила тек проєктів, записані за нами в реєстрі (`contextWritten`); реєстр не прочитати — `None`."""
    if not spaces.layer_on():
        return []
    try:
        sp = next((s for s in spaces.read_registry()['spaces'] if s.get('id') == space_id), None)
    except spaces.SpacesError:
        return None
    record = (sp or {}).get('contextWritten')
    if not isinstance(record, dict):
        return []
    return [x for k in ('allow', 'deny') if isinstance(record.get(k), list) for x in record[k] if isinstance(x, str)]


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
        if STATE_MARK.encode('utf-8') not in raw:
            raise OSError(f'{rel}: not ours')         # чужий файл під нашою назвою: не переписуємо й не видаляємо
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
        if _too_broad(space_dir):
            raise OSError('space too broad')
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
    # Файл був і без нас, але тепер у ньому шлях установки Deai (домівка дизайнера): теж ховаємо, щоб `git add -A` його не забрав.
    ours = (c.deai, json.dumps(c.deai, ensure_ascii=False)[1:-1])
    if raw is None or any(x.encode('utf-8', 'surrogateescape') in data for x in ours):
        _exclude(space_dir, rel, mark=raw is not None)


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
        if STATE_MARK.encode('utf-8') not in raw:
            return None                 # чужий файл під нашою назвою
        return raw, None                # наш файл цілком
    except OSError:
        return None


def _disconnect_file(space_dir, f, rel, rules=()):
    """Прибрати наше з одного файла; файл, що став порожнім (чи лише `base`), — видалити й прибрати його рядок з exclude. Файл,
    що лишається без нашого, — прибрати лише свою позначену пару рядків (`release`)."""
    plan = _disconnect_plan(space_dir, f, rel)
    if plan is None:
        release(space_dir, rel, rules)
        return
    raw, data = plan
    if data is not None:
        _write(space_dir, rel, data, raw, executable=f.executable)
        release(space_dir, rel, rules)
        return
    _remove(space_dir, rel, raw)
    _unexclude(space_dir, rel)


def connect(space_dir, agent_id, c, pointers=True):
    """«Підключити» / «Оновити»: дописати й оновити наші записи в кожному файлі агента, який не відстежує git. `ok`, `shared`,
    `elsewhere` — нічого не пишемо; `unreadable` — `OSError`; чужа зміна під час запису — `ValueError('changed')` (записані до неї
    файли лишаються: стан покаже, що оновити). `pointers=False` (автооновлення) — без `CLAUDE.md` і `GEMINI.md`: ці спільні файли
    людей змінює лише кнопка. Повертає `status` після запису."""
    st = status(space_dir, agent_id, c)
    if st['state'] in ('ok', 'shared', 'elsewhere'):
        return st
    if st['state'] == 'unreadable':
        raise OSError('unreadable')
    files = [(f, _rel(space_dir, f)) for f in BY_ID[agent_id].files if pointers or f.kind != 'pointer']
    tracked = _tracked(space_dir, [rel for f, rel in files if f.kind != 'pointer'])
    for f, rel in files:
        if f.kind == 'pointer' or rel not in tracked:
            _connect_file(space_dir, f, rel, c)
    return status(space_dir, agent_id, c)


def disconnect(space_dir, agent_id, c):
    """«Відключити»: прибрати рівно наші записи з файлів агента (у TOML — блок байт у байт), наші файли цілком і їхні рядки в
    `.git/info/exclude`. Вказівники (`CLAUDE.md`, `GEMINI.md`) лишаються; файли, які відстежує git, і нечитні — теж (у нечитному
    нашого не видно). Тека простору — домівка чи над нею — `OSError`. Чужа зміна під час запису — `ValueError('changed')`.
    Повертає `status` після."""
    if _too_broad(space_dir):
        raise OSError('unreadable')
    a = BY_ID[agent_id]
    files = [(f, _rel(space_dir, f)) for f in a.files if f.kind != 'pointer']
    tracked = _tracked(space_dir, [rel for _, rel in files])
    rules = _our_rules(c.space)
    for f, rel in files:
        if rel not in tracked:
            _disconnect_file(space_dir, f, rel, rules)
    return status(space_dir, agent_id, c)


def _incomplete(space_dir, a, c):
    """Автооновленню є що дописати: хоч один наш запис поза вказівниками (у файлі, якого не відстежує git) — не `ok`."""
    files = [(f, _rel(space_dir, f)) for f in a.files if f.kind != 'pointer']
    tracked = _tracked(space_dir, [rel for _, rel in files])
    return any(r != 'ok' for f, rel in files if rel not in tracked for r in _results(space_dir, f, rel, c))


def upgrade(space_dir, c, log=None):
    """Автооновлення (рішення Р2): агенти в стані `old` (частина наших записів для ЦЬОГО канваса — підключено старішим Deai)
    доповнюються до повного набору — без вказівників: `CLAUDE.md` і `GEMINI.md` змінює лише кнопка, тож агент, якому бракує лише
    вказівника, лишається `old` і не чіпається. `stale`, `missing`, `shared`, `unreadable`, `elsewhere` — не чіпаються: запис для
    іншого порту може належати іншому канвасу. Збій одного агента — рядок у журнал, решта йде. Повертає id оновлених."""
    log = log or (lambda line: print(line, file=sys.stderr))
    done = []
    for a in AGENTS:
        if status(space_dir, a.id, c)['state'] != 'old':
            continue
        try:
            if not _incomplete(space_dir, a, c):
                continue
            connect(space_dir, a.id, c, pointers=False)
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
