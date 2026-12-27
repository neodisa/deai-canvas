"""Перелік моделей, які вміє `claude` дизайнера (план «cards, group 3», частина «моделі»). stdlib.

Окрема проба, не старт ходу: `claude -p` у своїй теці `<DEAI_HOME>/agent/probe` (одна й та сама: на кожну робочу теку `claude` може лишати запис
у `~/.claude.json`), лише з налаштуваннями користувача (`--setting-sources user`), без хуків і MCP; один рядок `control_request` / `initialize` у stdin (виняток з
правила `agent_stream`: запит задокументований лише через Agent SDK), відповідь `control_response` зі списком `models`. Жодного повідомлення
користувача не пишеться, тож модель нічого не отримує. У тій самій відповіді є `account` (пошта акаунта): він не читається, не зберігається і не
логується, stdout проби не йде ні в який журнал, stderr відкинуто.

Проба йде фоновим потоком, по одній, і ліниво: `view()` лише читає кеш `<DEAI_HOME>/agent/models.json` і не чекає нікого. Стан середовища й старт
ходу вона не чіпає: з `Runtime` беруться тільки `snapshot`, `launch_argv` і `claude_path`.

Відповідь `view()`: `{'state': 'pending'|'ready'|'unavailable', 'list': [{'value', 'id', 'name', 'about', 'efforts'}]}`. `about` і `name` — текст
іззовні: тут його лише очищено від керівних знаків і вкорочено, екранує його екран.
"""
import json
import os
import re
import select
import signal
import stat
import subprocess
import threading
import time

import agent_policy
import agent_proc
import agent_stream
import atomic_io

PROBE_S = 30.0                        # скільки чекати на відповідь
CHECK_S = 5.0                         # як часто щонайбільше перепитувати в `Runtime`, чи не змінилось те, від чого залежить перелік
TTL_S = 24 * 3600                     # вік доброго переліку: підміну акаунта з тим самим способом входу ми не бачимо (пошту не читаємо)
RETRY_S = 10 * 60                     # після невдачі
END_WAIT_S = 2.0                      # після закриття stdin — перед SIGKILL групі
CLOSE_WAIT_S = 3.0                    # скільки зупинка канваса чекає на потік проби
MAX_LINE = agent_stream.MAX_LINE
FILE_MAX = 1 << 20
ENTRIES_MAX, EFFORTS_MAX, NAME_MAX, ABOUT_MAX = 40, 10, 80, 200
ALIASES = ('opus', 'fable', 'sonnet', 'haiku')   # чотири назви меню, коли переліку нема: приймаються й із ним
FLAGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config',
         '--setting-sources', 'user', '--settings', agent_stream.HOOKS_OFF]
ID_RE = re.compile(r'claude-([a-z]+)-([0-9]{1,2})(?:-([0-9]{1,2}))?(?:-[0-9]{8})?(\[1m\])?')


def model_name(mid, display=None):
    """Назва зі справжнього id: `claude-<родина>-<major>[-<minor>][-<дата>][[1m]]` → `Opus 5.6`, `Opus 5.6 · 1M`. Інша форма чи id нема —
    `display` (як модель назвав `claude`), а без нього сам id. Єдине місце, де живе це правило."""
    m = ID_RE.fullmatch(mid) if isinstance(mid, str) else None
    if not m:
        return display or mid
    family, major, minor, wide = m.groups()
    return family.capitalize() + ' ' + major + ('.' + minor if minor else '') + (' · 1M' if wide else '')


def _value(v):
    return isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v) is not None


def answered(mid):
    """Хто відповів — та сама форма скрізь (картка, рядок чату, кінець ходу): `{id, name}` чи `None`."""
    return {'id': mid, 'name': model_name(mid)} if _value(mid) else None


def _text(v, cap):
    return agent_policy.clean_text(v, cap).strip() if isinstance(v, str) else ''


def _entry(m):
    """Запис `ModelInfo` → запис переліку; чужої форми — `None`."""
    if not isinstance(m, dict):
        return None
    value, mid = m.get('value'), m.get('resolvedModel')       # `resolvedModel` є з 2.1.197; без нього запис лишається
    if not _value(value) or not (mid is None or _value(mid)):
        return None
    efforts = m.get('supportedEffortLevels')
    return {'value': value, 'id': mid, 'name': model_name(mid, _text(m.get('displayName'), NAME_MAX) or value),
            'about': _text(m.get('description'), ABOUT_MAX),
            'efforts': [e for e in efforts if _value(e)][:EFFORTS_MAX] if isinstance(efforts, list) else None}


def _item_ok(x):
    return (isinstance(x, dict) and set(x) == {'value', 'id', 'name', 'about', 'efforts'} and _value(x['value'])
            and (x['id'] is None or _value(x['id'])) and isinstance(x['name'], str) and len(x['name']) <= NAME_MAX
            and isinstance(x['about'], str) and len(x['about']) <= ABOUT_MAX
            and (x['efforts'] is None or isinstance(x['efforts'], list) and all(map(_value, x['efforts']))))


def _record_ok(d):
    if not (isinstance(d, dict) and type(d.get('version')) is int and d['version'] == 1 and isinstance(d.get('key'), dict)
            and type(d.get('at')) in (int, float) and d.get('state') in ('ready', 'unavailable')):
        return False
    items = d.get('list')
    if not (isinstance(items, list) and len(items) <= ENTRIES_MAX and all(map(_item_ok, items))):
        return False
    return bool(items) or d['state'] != 'ready'


def _killpg(pid):
    try:
        os.killpg(pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):          # macOS: група вийшлого, ще не прибраного лідера дає PermissionError
        pass


def _chunks(stream, deadline):
    """Шматки stdout, доки не кінець каналу (`b''` останнім не віддається) і не вийшов час."""
    poll = select.poll()                                   # не `select.select`: у сервера номер дескриптора може бути й понад 1024
    poll.register(stream.fileno(), select.POLLIN)
    while True:
        left = deadline - time.monotonic()
        if left <= 0 or not poll.poll(left * 1000):
            return
        chunk = os.read(stream.fileno(), 1 << 16)
        if not chunk:
            return
        yield chunk


class Models:
    def __init__(self, home, runtime, *, environ=None, timeout=PROBE_S, check_s=CHECK_S, clock=time.time, paused=None):
        self._runtime = runtime
        self._home = home
        self._path = os.path.join(home, 'agent', 'models.json')
        self._environ = environ if environ is not None else os.environ
        self._timeout, self._check_s, self._clock = timeout, check_s, clock
        self._paused = paused or (lambda: False)           # канвас оновлюється чи зупиняється
        self._lock = threading.Lock()                      # стан нижче; під ним ніколи не чекають
        self._thread = self._proc = self._checked = None
        self._key = self._ready = None                     # ключ і готовність середовища з останньої перевірки (`None` — ще не було)
        self._mem = None                                   # останній власний результат: на випадок, коли файл не записався чи його переписали
        self._fresh = self._closed = False

    # ---------- назовні ----------

    def view(self, fresh=False):
        """Те, що відомо зараз; за потреби запускає фонову перевірку. `fresh` (кнопка «перевірити ще раз») — спитати `claude` знову."""
        with self._lock:
            self._fresh = self._fresh or fresh
            now = self._clock()
            due = self._fresh or self._checked is None or not 0 <= now - self._checked < self._check_s
            if due and not self._closed and not (self._thread and self._thread.is_alive()):
                thread = threading.Thread(target=self._work, name='agent-models', daemon=True)
                try:
                    thread.start()
                    self._thread = thread
                except RuntimeError:                       # потоків більше нема: спробуємо наступного разу
                    pass
            key, ready = self._key, self._ready
        if ready is False:
            return {'state': 'unavailable', 'list': []}
        rec = self._record(key) if key else None
        if rec is None:
            return {'state': 'pending', 'list': []}
        return {'state': rec['state'], 'list': [dict(x) for x in rec['list']]}

    def wait(self, timeout):
        """Чекає кінця фонової перевірки; `True` — її нема."""
        thread = self._thread
        if thread:
            thread.join(timeout)
        return not (thread and thread.is_alive())

    def close(self):
        """Зупинка канваса: вбити живу пробу; нових після цього нема."""
        with self._lock:
            self._closed = True
            if self._proc is not None:                     # під замком: `_end` прибирає лідера лише після того, як забрав його звідси
                _killpg(self._proc.pid)
        self.wait(CLOSE_WAIT_S)

    # ---------- фоновий потік ----------

    def _work(self):
        try:
            self._check()
        except Exception:  # noqa: BLE001                  # нічого звідси не виходить назовні: маршрут чує лише `unavailable`
            with self._lock:
                self._ready = False

    def _check(self):
        with self._lock:
            self._checked = self._clock()
        if self._paused():
            return
        with self._lock:
            fresh, self._fresh = self._fresh, False
        snap = self._runtime.snapshot(fresh)
        if not snap.get('ready'):
            with self._lock:
                self._ready = False
            return
        path = self._runtime.claude_path()
        try:
            mtime = os.stat(path).st_mtime_ns if path else None
        except OSError:
            mtime = None
        auth = snap.get('auth') or {}
        key = {'path': path, 'claude': (snap.get('claude') or {}).get('version'), 'mtime': mtime, 'auth': '%s:%s' % (auth.get('state'), auth.get('method'))}
        with self._lock:
            self._key, self._ready = key, True
        old = self._record(key)
        started = self._clock()
        if old and not fresh and started - old['at'] < (TTL_S if old['state'] == 'ready' else RETRY_S):
            return
        try:
            found = self._probe()
        except Exception:  # noqa: BLE001
            found = None
        if self._closed:                                   # вбита зупинкою проба — не невдача
            return
        latest = None if found else self._record(key)      # поки проба чекала, другий канвас міг записати свіжіше
        if latest and latest['state'] == 'ready' and latest['at'] > started:
            return
        rec = {'version': 1, 'key': key, 'at': self._clock(), 'state': 'ready' if found else 'unavailable',
               'list': found or (latest['list'] if latest else [])}
        self._mem = rec
        try:
            atomic_io.atomic_write_json(self._path, rec)
            os.chmod(self._path, 0o600)
        except OSError:
            pass

    def _record(self, key):
        """Найновіший запис для цього ключа: з файла (його міг записати й другий канвас) чи власний. Рахується лише `0 <= at <= тепер`: час із
        майбутнього (годинник перевели назад), `NaN` чи величезне число — не запис."""
        records = (self._read(), self._mem)
        now = self._clock()
        found = [r for r in records if r and r['key'] == key and 0 <= r['at'] <= now]
        return max(found, key=lambda r: r['at']) if found else None

    def _read(self):
        """Файл кешу; нема, недописаний, чужий чи не файл — `None`."""
        try:
            if not stat.S_ISREG(os.stat(self._path).st_mode):
                return None
            with open(self._path, 'rb') as f:
                raw = f.read(FILE_MAX + 1)
            doc = json.loads(raw.decode('utf-8')) if len(raw) <= FILE_MAX else None
        except (OSError, ValueError, RecursionError):
            return None
        return doc if _record_ok(doc) else None

    # ---------- проба ----------

    def _probe(self):
        """Перелік із `claude` або `None`."""
        folder = os.path.join(self._home, 'agent', 'probe')
        os.makedirs(folder, mode=0o700, exist_ok=True)
        # Тека наша: посилання вело б, наприклад, у проєкт. Файли в ній не заважають (`.DS_Store` кладе сама система): налаштувань проєкту проба
        # не читає, а без повідомлення `CLAUDE.md` нічого не робить.
        if os.path.realpath(folder) != os.path.join(os.path.realpath(self._home), 'agent', 'probe'):
            return None
        argv = self._runtime.launch_argv()
        if not argv:
            return None
        claude = self._runtime.claude_path()
        env = agent_proc.build_env(self._environ, [os.path.dirname(claude)] if claude else ())
        with self._lock:
            if self._closed:
                return None
            proc = self._proc = subprocess.Popen(argv + FLAGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                                 env=env, cwd=folder, start_new_session=True)
        try:
            rid = 'deai-models-' + os.urandom(8).hex()
            ask = {'type': 'control_request', 'request_id': rid, 'request': {'subtype': 'initialize', 'hooks': None}}
            proc.stdin.write((json.dumps(ask) + '\n').encode('utf-8'))
            proc.stdin.flush()
            # Нема відповіді чи `models` не перелік — виняток тут (`_check` прийме його за невдачу) або жодного придатного запису.
            items = [x for x in map(_entry, self._answer(proc.stdout, rid)) if x]
            return items[:ENTRIES_MAX] or None
        finally:
            self._end(proc)

    def _answer(self, stdout, rid):
        """`models` з відповіді на наш запит; помилка, кінець каналу, тайм-аут, не JSON чи задовгий рядок — `None` або виняток."""
        buf, seen = bytearray(), 0
        for chunk in _chunks(stdout, time.monotonic() + self._timeout):
            buf += chunk
            while True:
                end = buf.find(b'\n', seen)
                if end < 0:
                    seen = len(buf)
                    break
                line = bytes(buf[:end])
                del buf[:end + 1]
                seen = 0
                if len(line) > MAX_LINE:
                    return None
                if not line.strip():
                    continue
                obj = json.loads(line)
                if not (isinstance(obj, dict) and obj.get('type') == 'control_response'):
                    continue
                r = obj.get('response')
                if isinstance(r, dict) and r.get('request_id') == rid:
                    body = r.get('response')
                    return body.get('models') if r.get('subtype') == 'success' and isinstance(body, dict) else None
            if len(buf) > MAX_LINE:
                return None
        return None

    def _end(self, proc):
        """Жодного процесу не лишити: закрити stdin, чекати кінця stdout, SIGKILL групі (і нащадкам, що тримають канал), прибрати."""
        try:
            proc.stdin.close()
        except (OSError, ValueError):
            pass
        try:
            for _chunk in _chunks(proc.stdout, time.monotonic() + END_WAIT_S):
                pass
        except OSError:
            pass
        with self._lock:
            _killpg(proc.pid)                              # лідера ще не прибрано, тож номер групи досі наш
            self._proc = None
        try:
            proc.wait(5)
        except subprocess.TimeoutExpired:
            pass
        proc.stdout.close()
