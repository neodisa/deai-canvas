"""Один процес `claude -p` у режимі stream-json (спека A2, §4b): команда, рядки користувача в stdin, рядки подій зі stdout, зупинка. stdlib.

Модуль нічого не знає про пачки, дозволи й чати Deai: він запускає процес, віддає розібрані рядки в `on_line(obj)` і один раз
повідомляє про завершення в `on_exit(info)`. Лише задокументовані інтерфейси `claude`: прапори CLI, рядок `{"type":"user",…}` у stdin,
SIGINT. Недокументовані керувальні повідомлення (`control_request` тощо) не надсилаються ніколи.

Один виняток, і не тут: `agent_models` у своїй пробі (окремий процес, не хід і не чат) надсилає `control_request` / `initialize`, щоб спитати в
`claude` перелік моделей. Цей запит задокументований лише через Agent SDK, а не як інтерфейс CLI. Інших керувальних повідомлень нема.
"""
import json
import os
import re
import threading
import time

import agent_proc

MAX_LINE = 16 * 1024 * 1024        # один рядок stdout (інструмент може повернути великий результат)
APPEND_PROMPT_MAX = 24000          # байтів у `--append-system-prompt`: нижче за найтісніший ліміт ОС (Windows — 32 767 знаків на всю команду)
EXIT_BUSY_MAX_S = 30.0             # скільки найдовше чекаємо вихід, поки читач ще всередині `on_line`
MAX_LINE_BYTES = 30_000_000        # весь рядок користувача: сума довжин тексту й base64 усіх зображень (до будь-якого json.dumps)
EXIT_DRAIN_S = 1.0                 # скільки після виходу процесу чекаємо, поки читач вичитає останні рядки (там `result`)
PERM_SERVER = 'deai_perm'          # імʼя сервера мосту дозволів у `--mcp-config`
PERM_TOOL = 'approve'
PERM_TOOL_FULL = f'mcp__{PERM_SERVER}__{PERM_TOOL}'
VALUE_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._:/\[\]-]{0,63}')     # модель, рівень міркування, id сесії: не прапор і не пробіл (ним користується й сховище)
MAX_IMAGE_B64 = 7_000_000                                            # знаків base64 в одному зображенні (≈5 МБ); число — для проходу по спеці
MAX_IMAGES = 20                                                      # зображень в одному рядку користувача
B64_RE = re.compile(r'[A-Za-z0-9+/]+={0,2}')
MODES = ('manual', 'acceptEdits', 'plan', 'auto')                    # `bypassPermissions` і `dontAsk` ніколи не пропонуємо
IMAGE_TYPES = ('image/png', 'image/jpeg', 'image/webp', 'image/gif')
HOOKS_OFF = '{"disableAllHooks":true}'


class StreamClosed(Exception):
    """У процес більше не записати (він завершився чи його зупинено)."""


def cap_prompt(text, limit=APPEND_PROMPT_MAX):
    """Текст для `--append-system-prompt` не довший за `limit` байтів UTF-8 (обрізання по межі знака, мітка в кінці)."""
    text = text if isinstance(text, str) else ''
    text = text.replace('\0', '').encode('utf-8', 'replace').decode('utf-8')     # без NUL (argv) і самотніх сурогатів
    raw = text.encode('utf-8')
    if len(raw) <= limit:
        return text
    mark = '\n[…]'
    cut = raw[:limit - len(mark.encode('utf-8'))].decode('utf-8', 'ignore')
    return cut + mark


def build_flags(*, mode, mcp_config, model=None, effort=None, resume=None, hooks_off=True, auto_compact=True, append_prompt=None,
                allow=(), deny=(), ask=()):
    """Прапори `claude` після імені програми. Режим, модель і рівень міркування — прапори КОЖНОГО запуску (спека A2): чат не покладається
    на режим CLI за замовчуванням. Значення перевіряються: рядок, що починається з `-`, не став би прапором.

    Контекст простору (D2): `allow` — правила читання тек проєктів, `deny` — правила «не редагувати». Робочими ці теки не стають."""
    # `--system-prompt-snapshot` (типово ввімкнений у claude 2.1.336) запамʼятовує системний промпт разом з `--append-system-prompt` на першому запиті
    # розмови й повторює його при кожному наступному запиті й `--resume`, хоч би наступний запуск передав інший текст: доданий текст фіксований
    # на розмову. Прапор не передаємо (старіший CLI відхилив би невідому опцію).
    if mode not in MODES:
        raise ValueError('bad-mode')
    if not (isinstance(mcp_config, str) and os.path.isabs(mcp_config) and not mcp_config.startswith('-')):
        raise ValueError('bad-config')
    for v in (model, effort):
        if v is not None and not (isinstance(v, str) and VALUE_RE.fullmatch(v)):
            raise ValueError('bad-value')
    if resume is not None and not (isinstance(resume, str) and VALUE_RE.fullmatch(resume)):
        raise ValueError('bad-session')
    flags = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages']
    if model and model != 'default':           # «default» у переліку моделей — вибір самого `claude`: прапора нема
        flags += ['--model', model]
    flags += ['--permission-mode', mode]
    if effort:
        flags += ['--effort', effort]
    if resume:
        flags += ['--resume', resume]
    flags += ['--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]
    # Один `--settings` з усім, що Deai ВИМИКАЄ (як claude поводиться з повтореним прапором, не перевірено, тож двох не буває). Нічого не вимкнено —
    # прапора нема. Правило `ask` (runner дає його кожній розмові) змушує claude спитати Deai і там, де власний дозвіл
    # дизайнера відповів би сам. Увімкнути те, що вимкнув дизайнер, Deai не пробує.
    off = {}
    if hooks_off:
        off['disableAllHooks'] = True
    if not auto_compact:
        off['autoCompactEnabled'] = False
    rules = {k: list(v) for k, v in (('allow', allow), ('deny', deny), ('ask', ask)) if v}
    if rules:
        off['permissions'] = rules
    if off:
        flags += ['--settings', json.dumps(off, separators=(',', ':'))]
    if append_prompt:
        flags += ['--append-system-prompt', cap_prompt(append_prompt)]
    return flags


def _strs(v):
    return isinstance(v, list) and all(isinstance(x, str) for x in v)


def _server(command, args, env):
    if not (isinstance(command, str) and command):
        raise ValueError('bad-config')
    if args is not None and not _strs(args):
        raise ValueError('bad-config')
    return {'command': command, 'args': list(args or []), 'env': env}


def mcp_config(servers, perm):
    """Вміст `--mcp-config`: сервери Deai (`[{name, command, args, env:[{name, value}]}]`) і міст дозволів `perm = {command, args, env:{…}}`.
    Не `--strict-mcp-config`: власні сервери дизайнера вантажаться, як у терміналі. Хибна форма запису — `ValueError('bad-config')`."""
    out = {}
    for s in servers or ():
        if not (isinstance(s, dict) and isinstance(s.get('name'), str) and s['name']):
            raise ValueError('bad-config')
        env = s.get('env') or []
        if not (isinstance(env, list) and all(isinstance(e, dict) and isinstance(e.get('name'), str) and isinstance(e.get('value'), str) for e in env)):
            raise ValueError('bad-config')
        out[s['name']] = _server(s.get('command'), s.get('args'), {e['name']: e['value'] for e in env})
    if not isinstance(perm, dict):
        raise ValueError('bad-config')
    penv = perm.get('env') or {}
    if not (isinstance(penv, dict) and all(isinstance(k, str) and isinstance(v, str) for k, v in penv.items())):
        raise ValueError('bad-config')
    out[PERM_SERVER] = _server(perm.get('command'), perm.get('args'), dict(penv))
    return {'mcpServers': out}


def write_private_json(path, doc):
    """Файл конфігу лише для власника (у ньому секрет мосту): пишеться в унікальний тимчасовий файл (0600, O_EXCL, без переходу за посиланням)
    у тій самій теці й підміняє `path` атомарно; наявний файл чи символічне посилання на місці `path` замінюються, а не відкриваються.
    Тека — приватна тека запусків викликача: її права звужуються до 0700."""
    d = os.path.dirname(path)
    os.makedirs(d, mode=0o700, exist_ok=True)
    os.chmod(d, 0o700)
    tmp = os.path.join(d, '.%s.%d.%s.tmp' % (os.path.basename(path), os.getpid(), os.urandom(4).hex()))
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    try:
        try:
            os.fchmod(fd, 0o600)
            f = os.fdopen(fd, 'w', encoding='utf-8')
        except BaseException:
            os.close(fd)                              # fdopen ще не став власником дескриптора
            raise
        with f:
            json.dump(doc, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def user_line(content):
    """Рядок stdin (без кінцевого `\\n`): `content` — текст або список блоків `{"type":"text"}` / `{"type":"image","source":{base64…}}`.
    Інші блоки й чужі типи зображень — `ValueError('bad-content')`: у процес іде тільки те, що задокументовано."""
    if isinstance(content, str):
        blocks, size = content, 6 * len(content)
        if size == 0:
            raise ValueError('empty')
    else:
        blocks, images, size, text_len = [], 0, 0, 0
        for b in content if isinstance(content, list) else ():
            if isinstance(b, dict) and b.get('type') == 'text' and isinstance(b.get('text'), str):
                blocks.append({'type': 'text', 'text': b['text']})
                size += 6 * len(b['text'])                 # найгірший випадок екранування в ASCII: `\\uXXXX`
                text_len += len(b['text'])
            elif isinstance(b, dict) and b.get('type') == 'image' and _image_ok(b.get('source')):
                images += 1
                if images > MAX_IMAGES:
                    raise ValueError('bad-content')
                size += len(b['source']['data'])
                blocks.append({'type': 'image', 'source': {'type': 'base64', 'media_type': b['source']['media_type'], 'data': b['source']['data']}})
            else:
                raise ValueError('bad-content')
        if not blocks:
            raise ValueError('bad-content')
        if text_len == 0 and images == 0:
            raise ValueError('empty')
    if size > MAX_LINE_BYTES:
        raise ValueError('too-large')                 # верхня межа розміру ASCII-рядка (текст — по 6 за знак), до json.dumps: задовгий рядок не збираємо
    # ASCII-рядок: самотній сурогат, U+2028/U+2029/U+0085 стають коректними екранованими послідовностями; у stdin йдуть лише ASCII-байти
    return json.dumps({'type': 'user', 'message': {'role': 'user', 'content': blocks}}, ensure_ascii=True)


def _image_ok(src):
    if not (isinstance(src, dict) and src.get('type') == 'base64' and src.get('media_type') in IMAGE_TYPES and isinstance(src.get('data'), str)):
        return False
    data = src['data']
    # довжину перевіряємо ДО будь-якого розбору, а розбір — регулярним виразом, не декодуванням: декодування подвоїло б памʼять
    return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None


class Stream:
    """Процес + читач stdout + писар stdin. `on_line(obj)` кличеться з потоку читача для кожного розібраного JSON-обʼєкта; `on_exit(info)` — один
    раз, коли процес завершився (після того, як читач устиг вичитати хвіст, але не довше `EXIT_DRAIN_S`: нащадок може тримати кінець труби;
    поки читач усередині `on_line`, чекаємо далі, не довше `EXIT_BUSY_MAX_S`).

    Контракт: жоден виклик `on_line` не починається після того, як викликано `on_exit`; рядки, що надійшли пізніше, відкидаються й
    рахуються в `late`. Винятки обробників не валять читача, їх лічить `handler_errors`; виняток з `on_exit` лічиться вже після того, як
    інформацію про вихід зібрано, тож у цій інформації його немає."""

    def __init__(self, argv, env, cwd, log_path, on_line, on_exit, name='agent', interrupt_wait=agent_proc.INTERRUPT_WAIT_S,
                 grace=agent_proc.STOP_GRACE_S):
        self._on_line, self._on_exit = on_line, on_exit
        self._interrupt_wait, self._grace = interrupt_wait, grace
        self.session_id = None
        self.saw_init = False
        self.saw_result = False
        self.malformed = 0
        self.oversized = 0
        self.late = 0                               # рядки, що надійшли після сповіщення про вихід (відкинуті)
        self.handler_errors = 0                     # винятки з `on_line` / `on_exit`
        self._glock = threading.Lock()
        self._busy = False                          # читач усередині `on_line`
        self._exited = False                        # `on_exit` уже ось-ось буде викликано: нові рядки не віддаємо
        self.stopping = False                       # зупинку ініціювали ми (SIGINT чи закриття): вихід не збій
        self._wlock = threading.Lock()
        self._drained = threading.Event()
        self.resumed = False                        # ставить викликач: процес запущено з `--resume`
        self._name = name
        self.proc = agent_proc.Proc(argv, env, cwd, log_path)

    def start(self):
        """Запустити читача й спостерігача виходу (окремо від конструктора: викликач спершу запамʼятовує потік, потім дозволяє колбекам іти)."""
        threading.Thread(target=self._read, name=self._name + '-reader', daemon=True).start()
        threading.Thread(target=self._watch, name=self._name + '-exit', daemon=True).start()
        return self

    @property
    def pid(self):
        return self.proc.pid

    def alive(self):
        return self.proc.alive()

    def send(self, line):
        """Записати рядок користувача в stdin. Процес завершився чи канал закрито — `StreamClosed`."""
        data = (line + '\n').encode('utf-8')
        with self._wlock:
            if self.stopping and not self.proc.alive():
                raise StreamClosed()
            try:
                self.proc.popen.stdin.write(data)
                self.proc.popen.stdin.flush()
            except (OSError, ValueError) as e:       # ValueError: потік уже закрито
                raise StreamClosed() from e

    def interrupt(self):
        """Стоп ходу (SIGINT; далі SIGTERM групі й SIGKILL, якщо процес не вийшов)."""
        self.stopping = True
        self.proc.interrupt(self._interrupt_wait, self._grace)

    def stop(self):
        """Закриття: SIGTERM групі, SIGKILL після пільги, фонові оболонки прибрано."""
        self.stopping = True
        self.proc.stop(self._grace)

    def _read(self):
        stream = self.proc.popen.stdout
        try:
            while True:
                line = stream.readline(MAX_LINE + 1)
                if not line:
                    break
                with self._glock:
                    self._busy = True                # розбір і обробка рядка: вихід чекає, поки читач їх закінчить
                try:
                    if len(line) > MAX_LINE:         # рядок задовгий: вичитуємо до кінця й пропускаємо
                        self.oversized += 1
                        while line and not line.endswith(b'\n'):
                            line = stream.readline(MAX_LINE)
                        continue
                    try:
                        self._dispatch(line)
                    except Exception:  # noqa: BLE001 — один дивний рядок не зупиняє читача
                        self.malformed += 1
                finally:
                    self._busy = False
        except (OSError, ValueError):
            pass
        finally:
            self._drained.set()
            agent_proc._close(stream)               # читач — власник stdout: закриває, коли вичитав (EOF) чи впав

    def _dispatch(self, line):
        try:
            obj = json.loads(line)
        except (ValueError, RecursionError, MemoryError):
            self.malformed += 1                       # не JSON (чи вкладеність/розмір, яких розбір не витримав) (шум у stdout): рахуємо, не падаємо
            return
        if not isinstance(obj, dict):
            self.malformed += 1
            return
        with self._glock:
            if self._exited:
                self.late += 1
                return
        if obj.get('type') == 'system' and obj.get('subtype') == 'init':
            self.saw_init = True
            if isinstance(obj.get('session_id'), str):
                self.session_id = obj['session_id']
        elif obj.get('type') == 'result':
            self.saw_result = True
        try:
            self._on_line(obj)
        except Exception:  # noqa: BLE001 — обробник не валить читача
            self.handler_errors += 1

    def _watch(self):
        """Процес завершився — навіть коли фоновий нащадок тримає його stdout (тоді читач EOF не побачив би ніколи)."""
        rc = self.proc.popen.wait()
        threading.Thread(target=agent_proc._close, args=(self.proc.popen.stdin,), name='agent-stdin-close', daemon=True).start()
        deadline = time.monotonic() + EXIT_BUSY_MAX_S
        while True:                                   # читач ще всередині `on_line`: його рядок (і хвіст за ним) віддаємо раніше за вихід
            self._drained.wait(EXIT_DRAIN_S)
            with self._glock:
                if not self._busy or time.monotonic() >= deadline:
                    self._exited = True
                    break
        info = {'code': rc, 'signal': -rc if rc < 0 else None, 'saw_init': self.saw_init, 'saw_result': self.saw_result,
                'stopping': self.stopping, 'malformed': self.malformed, 'oversized': self.oversized, 'late': self.late,
                'handler_errors': self.handler_errors}
        try:
            self._on_exit(info)
        except Exception:  # noqa: BLE001
            self.handler_errors += 1
