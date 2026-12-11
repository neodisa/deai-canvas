"""Середовище режиму агента (спека A1): власний `claude` дизайнера, його версія й вхід. stdlib.

Нічого не ставиться й не завантажується: ні Node.js, ні адаптера, ні npm. З відповіді `claude auth status` читаються ЛИШЕ `loggedIn` і
`authMethod`: пошта й організація звідти не показуються, не логуються й не зберігаються. Вхід Deai не робить і токенів не читає.
"""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import threading
import time

import agent_proc
import isolation

CACHE_S = 60
TESTED_VERSION = '2.1.336'
KILL_WAIT_S = 5                              # скільки чекати на кінець каналів після SIGKILL групи
CLAUDE_CANDIDATES = ('~/.local/bin/claude', '~/.claude/local/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude')
VERSION_RE = re.compile(r'^(\d+)\.(\d+)\.(\d+)')
#: Шов тестів: JSON-список argv замість `claude` (`[python, fake_claude.py, сценарій, …, '--']`); прапори `claude` дописує бігун. Чинний ЛИШЕ в
#: ізольованому прогоні (`isolation.isolated()`).
TEST_CMD_ENV = 'DEAI_AGENT_CLAUDE_CMD'


def run(argv, timeout, env=None, cwd=None):
    """`(код, stdout, stderr)`; не запустилось чи тайм-аут — `(None, '', '')`."""
    # stdin закритий (дитина не читає з терміналу сервера); власна сесія: на тайм-аут вбивається ВСЯ група (login-shell породжує процеси з .zshrc)
    try:
        proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors='replace', env=env, cwd=cwd,
                                start_new_session=True)
    except (OSError, subprocess.SubprocessError):
        return None, '', ''
    try:
        out, err = proc.communicate(timeout=timeout)
        return proc.returncode, out, err
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):     # macOS: група вийшлого, ще не прибраного лідера дає PermissionError
            pass
        try:
            proc.communicate(timeout=KILL_WAIT_S)
        except subprocess.TimeoutExpired:                 # канал тримає нащадок поза групою (setsid): лідера все одно прибираємо
            proc.kill()
            for f in (proc.stdout, proc.stderr):
                try:
                    f.close()
                except OSError:
                    pass
            try:
                proc.wait(2)
            except subprocess.TimeoutExpired:
                pass
        except (OSError, subprocess.SubprocessError):
            pass
        return None, '', ''
    except OSError:
        return None, '', ''


def _windows():
    return sys.platform.startswith('win')


def parse_version(text):
    """`(2, 1, 336)` із першого слова виводу `claude --version` (`2.1.336 (Claude Code)`); не розібрати — `None`."""
    words = (text or '').strip().split()
    m = VERSION_RE.match(words[0]) if words else None
    return tuple(int(x) for x in m.groups()) if m else None


def version_text(parsed):
    return '.'.join(str(x) for x in parsed)


def version_warning(parsed):
    """`'newer'` / `'older'` щодо перевіреної версії; збігається — `None`. Попередження, не блокування."""
    tested = parse_version(TESTED_VERSION)
    if parsed is None or parsed == tested:
        return None
    return 'newer' if parsed > tested else 'older'


def parse_auth(out):
    """`{'state': 'logged-in'|'logged-out'|'unknown', 'method': str|None}` лише з `loggedIn` і `authMethod`."""
    try:
        d = json.loads(out)
    except (ValueError, TypeError):
        return {'state': 'unknown', 'method': None}
    if not isinstance(d, dict) or not isinstance(d.get('loggedIn'), bool):
        return {'state': 'unknown', 'method': None}
    m = d.get('authMethod')
    return {'state': 'logged-in' if d['loggedIn'] else 'logged-out', 'method': m if isinstance(m, str) and len(m) <= 40 else None}


class Runtime:
    def __init__(self, *, run=run, environ=None, which=shutil.which, login_shell_cmd=None, claude_candidates=CLAUDE_CANDIDATES,
                 clock=time.monotonic, busy=None):
        self._run = run
        self._busy = busy or (lambda: 0)        # () -> скільки ходів агентів іде зараз (`agent_hub.Hub.busy`, план A2); у стадії A не використовується
        self._environ = environ if environ is not None else os.environ
        self._which = which
        self._login = login_shell_cmd or self._login_shell
        self._candidates = claude_candidates
        self._clock = clock
        self._claude_hit = None
        self._claude_lock = threading.Lock()      # окремий від `_lock`: пошук `claude` не чекає на знімок, і навпаки
        self._cache = None
        self._lock = threading.Lock()

    def busy(self):
        return self._busy()

    # ---------- знахідки ----------

    def _login_shell(self, name):
        """Крайній засіб: login+interactive zsh читає ~/.zshrc, де живуть nvm/volta (15 с)."""
        lines = [x.strip() for x in self._run(['zsh', '-lic', f'command -v {name}'], 15)[1].splitlines() if x.strip()]
        return lines[-1] if lines else ''

    def test_cmd(self):
        """Шов тестів: argv із `DEAI_AGENT_CLAUDE_CMD`, лише в ізольованому прогоні (інакше змінна ігнорується)."""
        raw = self._environ.get(TEST_CMD_ENV)
        if not raw or not isolation.isolated():
            return None
        try:
            argv = json.loads(raw)
        except ValueError:
            return None
        return argv if isinstance(argv, list) and argv and all(isinstance(x, str) for x in argv) else None

    def find_claude(self, fresh=False):
        """Шлях до `claude`. Знахідка живе стільки, скільки знімок (`CACHE_S`): шлях питає кожне відкриття чату, а для nvm/volta пошук — це
        login-shell на секунди. `fresh=True` шукає знову."""
        with self._claude_lock:
            hit = self._claude_hit
            if not fresh and hit is not None and self._clock() - hit[0] <= CACHE_S:
                return hit[1]
        p = self._find_claude_now()
        with self._claude_lock:
            self._claude_hit = (self._clock(), p)
        return p

    def _find_claude_now(self):
        p = self._which('claude', path=self._environ.get('PATH'))
        if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK):   # відносний збіг (`.` чи порожній елемент PATH) не запускаємо
            return p
        for c in self._candidates:
            c = os.path.expanduser(c)
            if os.path.isfile(c) and os.access(c, os.X_OK):
                return c
        p = self._login('claude')
        return p if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK) else None

    def launch_argv(self):
        """Початок команди запуску: `[claude]`; у тестах — шов. `None`, коли `claude` не знайдено."""
        if _windows():
            return None
        t = self.test_cmd()
        if t:
            return t
        p = self.find_claude()
        return [p] if p else None

    def claude_path(self):
        if _windows():
            return None
        return None if self.test_cmd() else self.find_claude()

    # ---------- стан ----------

    def _probe(self, fresh=False):
        claude = self.find_claude(fresh)
        cl, au, ok = {'found': False, 'path': None, 'version': None}, {'state': 'unknown', 'method': None}, False
        if claude:
            # той самий чистий конверт, що в процесу чату: ключ API з оточення не «залогінює» рядок; каталог `claude` першим у PATH
            clean = agent_proc.build_env(self._environ, [os.path.dirname(claude)])
            rc, out, _e = self._run([claude, '--version'], 10, env=clean)
            ver = parse_version(out)
            cl = {'found': True, 'path': claude, 'version': version_text(ver) if ver else None}
            ok = ver is not None
            rc, out, _e = self._run([claude, 'auth', 'status'], 10, env=clean)
            au = parse_auth(out)
            # не змогли розібрати відповідь (не JSON, тайм-аут): `auth.state` лишається 'unknown', а стан — `ready`: помилку покаже сам хід `claude`;
            # інтерфейс (A3) показує 'unknown' як є, не як «залогінений»
            if au['state'] == 'unknown' and rc == 1 and not out.strip():
                au = {'state': 'logged-out', 'method': None}
        return cl, au, ok

    def snapshot(self, fresh=False):
        """`GET /api/agent/runtime`: `{state, ready, claude: {found, path, version, tested}, auth, warning?, reason?}`. `reason: 'platform'` — Windows. Стани: `ready`, `no-claude`,
        `not-logged-in`, `error` (`claude` є, а версію не прочитати). Повільні перевірки кешуються на 60 с."""
        if sys.platform.startswith('win'):          # групи процесів, SIGINT і `ps` — лише POSIX: режиму агента на Windows у стадії A нема, нічого не запускаємо
            return {'state': 'error', 'ready': False, 'reason': 'platform', 'claude': {'found': False, 'path': None, 'version': None, 'tested': TESTED_VERSION},
                    'auth': {'state': 'unknown', 'method': None}}
        if self.test_cmd():
            return {'state': 'ready', 'ready': True, 'claude': {'found': True, 'path': None, 'version': 'test', 'tested': TESTED_VERSION},
                    'auth': {'state': 'logged-in', 'method': None}, 'seam': True}      # шов видно: «готово» тут не від справжнього `claude`
        with self._lock:
            hit = self._cache
            stale = fresh or hit is None or self._clock() - hit[0] > CACHE_S
        # Без single-flight: паралельні читачі протухлого кешу можуть пробувати кожен (обмежено 10 с на пробу, не під замком; пізніший результат
        # замінює ранній). Хаб (A2) викликає `snapshot()` рідко.
        if stale:                                  # повільна перевірка (до ~25 с) поза замком: сусідні виклики не чекають на неї
            probed = (self._clock(), self._probe(fresh))
            with self._lock:
                hit = self._cache = probed
        claude, auth, ok = hit[1]
        if not claude['found']:
            state = 'no-claude'
        elif not ok:
            state = 'error'
        elif auth['state'] == 'logged-out':
            state = 'not-logged-in'
        else:
            state = 'ready'
        out = {'state': state, 'ready': state == 'ready', 'claude': dict(claude, tested=TESTED_VERSION), 'auth': dict(auth)}
        warn = version_warning(parse_version(claude['version'])) if ok else None
        if warn:
            out['warning'] = warn
        return out
