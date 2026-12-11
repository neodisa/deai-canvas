"""Один процес `claude -p` у режимі stream-json (спека A2, §4b): команда, рядки користувача в stdin, рядки подій зі stdout, зупинка. stdlib.

Модуль нічого не знає про пачки, дозволи й чати Deai: він запускає процес, віддає розібрані рядки в `on_line(obj)` і один раз
повідомляє про завершення в `on_exit(info)`. Лише задокументовані інтерфейси `claude`: прапори CLI, рядок `{"type":"user",…}` у stdin,
SIGINT. Недокументовані керувальні повідомлення (`control_request` тощо) не надсилаються ніколи.
"""
import json
import os
import re
import threading

import agent_proc

MAX_LINE = 16 * 1024 * 1024        # один рядок stdout (інструмент може повернути великий результат)
APPEND_PROMPT_MAX = 24000          # байтів у `--append-system-prompt`: нижче за найтісніший ліміт ОС (Windows — 32 767 знаків на всю команду)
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
    raw = text.encode('utf-8')
    if len(raw) <= limit:
        return text
    mark = '\n[…]'
    cut = raw[:limit - len(mark.encode('utf-8'))].decode('utf-8', 'ignore')
    return cut + mark


def build_flags(*, mode, mcp_config, model=None, effort=None, resume=None, hooks_off=True, append_prompt=None):
    """Прапори `claude` після імені програми. Режим, модель і рівень міркування — прапори КОЖНОГО запуску (спека A2): чат не покладається
    на режим CLI за замовчуванням. Значення перевіряються: рядок, що починається з `-`, не став би прапором."""
    if mode not in MODES:
        raise ValueError('bad-mode')
    for v in (model, effort):
        if v is not None and not (isinstance(v, str) and VALUE_RE.fullmatch(v)):
            raise ValueError('bad-value')
    if resume is not None and not (isinstance(resume, str) and VALUE_RE.fullmatch(resume)):
        raise ValueError('bad-session')
    flags = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages']
    if model:
        flags += ['--model', model]
    flags += ['--permission-mode', mode]
    if effort:
        flags += ['--effort', effort]
    if resume:
        flags += ['--resume', resume]
    flags += ['--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]
    if hooks_off:
        flags += ['--settings', HOOKS_OFF]
    if append_prompt:
        flags += ['--append-system-prompt', cap_prompt(append_prompt)]
    return flags


def mcp_config(servers, perm):
    """Вміст `--mcp-config`: сервери Deai (`[{name, command, args, env:[{name, value}]}]`) і міст дозволів `perm = {command, args, env:{…}}`.
    Не `--strict-mcp-config`: власні сервери дизайнера вантажаться, як у терміналі."""
    out = {}
    for s in servers or ():
        out[s['name']] = {'command': s['command'], 'args': list(s.get('args') or []),
                          'env': {e['name']: e['value'] for e in s.get('env') or [] if isinstance(e, dict) and 'name' in e}}
    out[PERM_SERVER] = {'command': perm['command'], 'args': list(perm.get('args') or []), 'env': dict(perm.get('env') or {})}
    return {'mcpServers': out}


def write_private_json(path, doc):
    """Файл конфігу лише для власника (у ньому секрет мосту): створюється одразу з правами 0600."""
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(doc, f)


def user_line(content):
    """Рядок stdin (без кінцевого `\\n`): `content` — текст або список блоків `{"type":"text"}` / `{"type":"image","source":{base64…}}`.
    Інші блоки й чужі типи зображень — `ValueError('bad-content')`: у процес іде тільки те, що задокументовано."""
    if isinstance(content, str):
        blocks = content
    else:
        blocks, images = [], 0
        for b in content if isinstance(content, list) else ():
            if isinstance(b, dict) and b.get('type') == 'text' and isinstance(b.get('text'), str):
                blocks.append({'type': 'text', 'text': b['text']})
            elif isinstance(b, dict) and b.get('type') == 'image' and _image_ok(b.get('source')):
                images += 1
                if images > MAX_IMAGES:
                    raise ValueError('bad-content')
                blocks.append({'type': 'image', 'source': {'type': 'base64', 'media_type': b['source']['media_type'], 'data': b['source']['data']}})
            else:
                raise ValueError('bad-content')
        if not blocks:
            raise ValueError('bad-content')
    return json.dumps({'type': 'user', 'message': {'role': 'user', 'content': blocks}}, ensure_ascii=False)


def _image_ok(src):
    if not (isinstance(src, dict) and src.get('type') == 'base64' and src.get('media_type') in IMAGE_TYPES and isinstance(src.get('data'), str)):
        return False
    data = src['data']
    # довжину перевіряємо ДО будь-якого розбору, а розбір — регулярним виразом, не декодуванням: декодування подвоїло б памʼять
    return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None


class Stream:
    """Процес + читач stdout + писар stdin. `on_line(obj)` кличеться з потоку читача для кожного розібраного JSON-обʼєкта; `on_exit(info)` — один
    раз, коли процес завершився (після того, як читач устиг вичитати хвіст, але не довше `EXIT_DRAIN_S`: нащадок може тримати кінець труби)."""

    def __init__(self, argv, env, cwd, log_path, on_line, on_exit, name='agent', interrupt_wait=agent_proc.INTERRUPT_WAIT_S,
                 grace=agent_proc.STOP_GRACE_S):
        self._on_line, self._on_exit = on_line, on_exit
        self._interrupt_wait, self._grace = interrupt_wait, grace
        self.session_id = None
        self.saw_init = False
        self.saw_result = False
        self.malformed = 0
        self.oversized = 0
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
                if len(line) > MAX_LINE:             # рядок задовгий: вичитуємо до кінця й пропускаємо
                    self.oversized += 1
                    while line and not line.endswith(b'\n'):
                        line = stream.readline(MAX_LINE)
                    continue
                self._dispatch(line)
        except (OSError, ValueError):
            pass
        finally:
            self._drained.set()
            agent_proc._close(stream)               # читач — власник stdout: закриває, коли вичитав (EOF) чи впав

    def _dispatch(self, line):
        try:
            obj = json.loads(line)
        except ValueError:
            self.malformed += 1                       # не JSON (шум у stdout): рахуємо, не падаємо
            return
        if not isinstance(obj, dict):
            self.malformed += 1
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
            pass

    def _watch(self):
        """Процес завершився — навіть коли фоновий нащадок тримає його stdout (тоді читач EOF не побачив би ніколи)."""
        rc = self.proc.popen.wait()
        threading.Thread(target=agent_proc._close, args=(self.proc.popen.stdin,), name='agent-stdin-close', daemon=True).start()
        self._drained.wait(EXIT_DRAIN_S)
        info = {'code': rc, 'signal': -rc if rc < 0 else None, 'saw_init': self.saw_init, 'saw_result': self.saw_result,
                'stopping': self.stopping, 'malformed': self.malformed, 'oversized': self.oversized}
        try:
            self._on_exit(info)
        except Exception:  # noqa: BLE001
            pass
