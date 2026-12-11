"""Чат агента: один процес `claude -p` (stream-json) на чат, його життя, міст дозволів, ходи (спека A2, A3). stdlib.

Модуль не знає ні про пачки, ні про SSE, ні про слоти машини: події віддає в `sink(kind, payload)`, а те, що йому потрібне ззовні (команда запуску,
шлях `claude`, сервери MCP, системний промпт, порт канваса), бере з `Deps`. Усе це підключає вузол агента (план A2).

Події `sink`: `state`, `error {kind, text}`, `config`, `line` (очищений рядок stream-json), `permission`/`ask` (картка) і `.done`, `turn_end`, `closed`.
"""
import dataclasses
import os
import sys
import threading
import time

import agent_bridge
import agent_policy
import agent_proc
import agent_stream

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_KEYS = ('model', 'effort', 'mode')
#: Закритий перелік видів помилок чату. `gone` — розмови з таким id у `claude` нема (`--resume`).
ERROR_KINDS = ('auth', 'limit', 'billing', 'process', 'protocol', 'gone')
#: Текст помилки в подіях — завжди з цієї таблиці: ні клас винятку, ні його текст, ні текст відповіді `claude` у UI не потрапляють.
ERROR_TEXT = {'auth': 'Not logged in to Claude Code', 'limit': 'Usage limit reached', 'billing': 'Billing problem with the Claude account',
              'process': 'claude stopped', 'protocol': 'Unexpected answer from claude', 'gone': 'The conversation is gone'}
#: Що `system/init` каже про режим, який ми просили прапором (`manual` Claude Code може назвати `default`).
MODE_INIT = {'manual': ('manual', 'default'), 'acceptEdits': ('acceptEdits',), 'plan': ('plan',), 'auto': ('auto',)}
PASS_TYPES = ('stream_event', 'assistant', 'user', 'rate_limit_event')
RESULT_KEYS = ('type', 'subtype', 'is_error', 'session_id', 'total_cost_usd', 'usage', 'terminal_reason', 'stop_reason', 'num_turns')
#: Слеш-команди, які бачить UI (спека A3a); решта списку (скіли, плагіни дизайнера) назовні не йде.
SLASH_ALLOWED = ('compact', 'autocompact', 'context')


class Busy(Exception):
    pass


class SpawnFail(Exception):
    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


@dataclasses.dataclass
class ChatSpec:
    chat_id: str
    space: str
    task: str
    task_dir: str
    session_id: object = None
    provider: str = 'claude'
    mode: str = agent_policy.DEFAULT_MODE
    model: object = None
    effort: object = None
    always: tuple = ()                    # «Завжди для цього»: імена інструментів; вузол агента (A2) дописує їх у індекс чатів і подає назад при відновленні


@dataclasses.dataclass
class Deps:
    home: str                       # <DEAI_HOME>
    launch_argv: object             # () -> [argv] | None: початок команди (`[claude]`; у тестах — фальшивий `claude`)
    claude_path: object             # () -> шлях claude | None (його каталог іде першим у PATH процесу)
    mcp_servers: object             # () -> [{name, command, args, env:[{name, value}]}]: сервери Deai (`deai`)
    system_prompt: object           # () -> текст для `--append-system-prompt`
    canvas_port: object             # () -> порт канваса, куди міст дозволів шле запити
    hooks_off: object = lambda: True    # () -> чи вимкнені хуки в цьому просторі (`--settings '{"disableAllHooks":true}'`)
    version: str = '0'
    snapshot_s: float = 5.0
    grace_s: float = agent_proc.STOP_GRACE_S
    interrupt_wait_s: float = agent_proc.INTERRUPT_WAIT_S
    environ: object = None          # шов тестів; типово os.environ
    bridge_script: object = None    # шлях до `bin/deai-permission-mcp.py`; типово з репозиторію


def classify_result(res, rate=None):
    """Рядок `result` → вид помилки (`auth | limit | billing | protocol`) або `None`, коли хід не збійний (зупинка теж не збій). Евристика за
    текстом і станом ліміту; невідоме — `protocol`."""
    if not res.get('is_error') or res.get('terminal_reason') == 'aborted_streaming':
        return None
    text = str(res.get('result') or '').lower()
    status = str((rate or {}).get('status') or '').lower()
    if any(w in text for w in ('billing', 'credit', 'payment')):
        return 'billing'
    if status in ('rejected', 'exceeded') or any(w in text for w in ('limit reached', 'usage limit', 'rate limit', 'quota')):
        return 'limit'
    if res.get('api_error_status') in (401, 403) or any(w in text for w in ('invalid api key', '/login', 'authenticat', 'unauthorized')):
        return 'auth'
    return 'protocol'


def _names(v):
    return [x for x in v if isinstance(x, str)] if isinstance(v, list) else []


def context_window(res):
    """Найбільше `modelUsage.<модель>.contextWindow` рядка `result` (для лічильника контексту); `None`, коли нема."""
    mu = res.get('modelUsage') if isinstance(res.get('modelUsage'), dict) else {}
    vals = [m.get('contextWindow') for m in mu.values() if isinstance(m, dict) and isinstance(m.get('contextWindow'), int) and not isinstance(m.get('contextWindow'), bool)]
    return max(vals) if vals else None


def clean_line(obj):
    """Що з рядка stdout іде далі: `system/init` — лише потрібні поля (без плагінів, агентів, шляхів), чотири відомі типи — як є, решта (`system/*` з
    хуками й акаунтом, невідоме) відкидається."""
    t = obj.get('type')
    if t == 'system':
        if obj.get('subtype') != 'init':
            return None
        tools = _names(obj.get('tools'))
        ours = [n for n in tools if n.startswith('mcp__deai')]
        return {'type': 'system', 'subtype': 'init', 'session_id': obj.get('session_id'), 'model': obj.get('model'),
                'permissionMode': obj.get('permissionMode'), 'tools': ours, 'toolCount': len(tools),
                'slash_commands': [n for n in _names(obj.get('slash_commands')) if n in SLASH_ALLOWED]}
    if t == 'result':                         # текст відповіді вже прийшов рядками assistant; тут лише службові поля (текст помилки в UI не йде)
        out = {k: obj[k] for k in RESULT_KEYS if k in obj}
        out['permission_denials'] = [{'tool_name': str(d.get('tool_name'))[:200], 'tool_use_id': d.get('tool_use_id') if isinstance(d.get('tool_use_id'), str) else None}
                                     for d in (obj.get('permission_denials') or []) if isinstance(d, dict)]       # без `tool_input`: там шляхи й вміст файлів
        cw = context_window(obj)
        if cw:
            out['modelUsage'] = {'contextWindow': cw}
        return out
    return obj if t in PASS_TYPES else None


class Chat:
    def __init__(self, spec, deps, sink):
        self.spec, self.deps, self.sink = spec, deps, sink
        self.state = 'closed'
        self.held = {}                        # налаштування, змінені під час ходу: застосуємо після нього
        self.rate = None
        self.last_active = time.monotonic()
        self._lock = threading.RLock()
        self._bridge = agent_bridge.Waits()
        self._secret = agent_bridge.Secret()
        self._always = set(spec.always or ())  # «Завжди для цього»: імена інструментів; переживає перезапуск процесу, а через `ChatSpec.always` — і закриття чату
        self._want = {}                       # нові значення налаштувань: застосуються при наступному запуску процесу
        self._used = {}                       # прапори поточного процесу
        self._stream = None
        self._cfg_path = None
        self._closing = False
        self._cancelled = False
        self._turn = None
        self._stoppers = []                   # потоки, що зупиняють процеси цього чату (`Proc.stop` блокує): новий запуск чекає на них
        self._last_event = time.monotonic()    # коли від процесу востаннє надійшов рядок (правило «агент мовчить», спека A8a)

    # ---------- стан і події ----------

    def _emit(self, kind, payload=None):
        try:
            self.sink(kind, payload)
        except Exception:  # noqa: BLE001 — слухач подій не валить чат
            pass

    def _set_state(self, state):
        with self._lock:
            if self.state == state:
                return
            self.state = state
        self._emit('state', {'state': state})

    def current(self, config_id):
        """Підтверджене значення налаштування (`model`, `effort`, `mode`): записується в чат лише після `system/init` процесу, запущеного з ним."""
        return getattr(self.spec, config_id, None) if config_id in CONFIG_KEYS else None

    # ---------- запуск ----------

    def open(self):
        """Запустити процес (`claude`, з `--resume`, коли є id сесії). Хід може почати лише чат у стані `idle`."""
        with self._lock:
            if self.state not in ('closed', 'error'):
                return                        # другий `open` не запускає другий процес
            self._closing = False
            self._bridge.reopen()
            self.state = 'starting'           # у тому ж замку: два одночасні `open` не пройдуть обидва
        self._emit('state', {'state': 'starting'})
        try:
            self._spawn()
        except SpawnFail as e:
            if not self._closing:             # `close` встиг раніше за запуск: це не збій, чат закрито
                self._fail(e.kind)
            return
        except Exception:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо
            if not self._closing:
                self._fail('process')
            return
        self.last_active = time.monotonic()
        with self._lock:
            ok = self.state == 'starting'     # процес міг уже вийти (немає сесії): тоді стан виставив обробник виходу
        if ok:
            self._set_state('idle')
            self._apply_held()

    def _flags_for(self):
        eff = {k: self._want.get(k, getattr(self.spec, k)) for k in CONFIG_KEYS}
        return eff

    def _spawn(self):
        with self._lock:
            pending, self._stoppers = list(self._stoppers), []
        for t in pending:                     # попередній процес (`--resume` читає сесію, яку він ще дописує) мусить піти до запуску нового
            t.join(self.deps.grace_s + 15.0)
        with self._lock:
            if self._closing:                 # `close` вже пройшов: нового процесу не буде
                raise SpawnFail('process')
            self._bridge.reopen()             # новий процес — нове життя реєстру (його закривають вихід і зупинка попереднього); `close` ставить `_closing` у цьому ж замку
        argv = self.deps.launch_argv()
        if not argv:
            raise SpawnFail('process')
        claude = self.deps.claude_path()
        env = agent_proc.build_env(self.deps.environ if self.deps.environ is not None else os.environ, [os.path.dirname(claude)] if claude else [])
        script = self.deps.bridge_script or os.path.join(ROOT, 'bin', 'deai-permission-mcp.py')
        perm = {'command': sys.executable, 'args': ['-B', script],
                'env': {'DEAI_PORT': str(self.deps.canvas_port()), 'DEAI_CHAT': self.spec.chat_id, 'DEAI_BRIDGE_SECRET': self._secret.new()}}
        cfg_path = os.path.join(self.deps.home, 'agent', 'run', self.spec.chat_id + '.mcp.json')
        stream = None
        try:
            agent_stream.write_private_json(cfg_path, agent_stream.mcp_config(self.deps.mcp_servers(), perm))
            with self._lock:
                self._cfg_path = cfg_path     # ОДРАЗУ після запису: збій далі не лишає файл із живим секретом
            used = self._flags_for()
            resume = self.spec.session_id
            flags = agent_stream.build_flags(mode=used['mode'], mcp_config=cfg_path, model=used['model'], effort=used['effort'], resume=resume,
                                             hooks_off=bool(self.deps.hooks_off()), append_prompt=self.deps.system_prompt())
            log = os.path.join(self.deps.home, 'logs', f'agent-{self.spec.chat_id}.log')
            holder = []
            stream = agent_stream.Stream(list(argv) + flags, env, self.spec.task_dir, log, lambda o: self._on_line(holder[0], o),
                                         lambda i: self._on_exit(holder[0], i), name='agent-' + self.spec.chat_id,
                                         interrupt_wait=self.deps.interrupt_wait_s, grace=self.deps.grace_s)
            holder.append(stream)
            stream.resumed = bool(resume)
            with self._lock:
                if self._closing:             # `close` пройшов між запуском і записом потоку
                    raise SpawnFail('process')
                self._stream, self._used = stream, used
                self._last_event = time.monotonic()
            stream.start()
        except BaseException:
            self._secret.revoke()
            self._drop_cfg()
            if stream is not None:
                with self._lock:
                    if self._stream is stream:
                        self._stream = None
                self._stop_in_worker(stream)  # процес уже міг стартувати: не лишаємо живого `claude` без власника
            raise

    def _fail(self, kind):
        self._stop_process()
        self._deny_all(agent_policy.STOP_MESSAGE)
        self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
        self._set_state('error')

    def _worker(self, fn, name):
        """`Proc.interrupt()` і `Proc.stop()` блокують (сигнали з очікуванням): ніколи не на потоці виклику (потік запиту, потік під замком чату)."""
        t = threading.Thread(target=fn, name=name, daemon=True)
        t.start()
        return t

    def _stop_in_worker(self, stream):
        t = self._worker(stream.stop, 'agent-stop-' + self.spec.chat_id)
        with self._lock:
            self._stoppers = [x for x in self._stoppers if x.is_alive()] + [t]
        return t

    def _stop_process(self):
        """Зупинити поточний процес і закрити міст: секрет відкликано, відкриті запити відхилено, реєстр закрито, файл із секретом прибрано.
        Сама зупинка (SIGTERM, пільга, SIGKILL) іде в робочому потоці; його й повертаємо (`None`, коли зупиняти нічого)."""
        with self._lock:                      # «Стоп», хід і закриття можуть зупиняти процес одночасно: другий уже нічого не знайде
            s, self._stream = self._stream, None
        self._secret.revoke()
        self._deny_all(agent_policy.STOP_MESSAGE, close=True)       # жодне очікування мосту (потік маршруту + картка) не переживає процес
        t = self._stop_in_worker(s) if s is not None else None
        self._drop_cfg()
        return t

    def _drop_cfg(self):
        p, self._cfg_path = self._cfg_path, None
        if p:
            try:
                os.remove(p)
            except OSError:
                pass

    # ---------- налаштування ----------

    def _check_config(self, config_id, value):
        if config_id not in CONFIG_KEYS:
            raise ValueError('bad-config')
        if config_id == 'mode':
            ok = value in agent_policy.MODE_VALUES
        else:
            ok = isinstance(value, str) and bool(agent_stream.VALUE_RE.fullmatch(value))
        if not ok:
            raise ValueError('bad-config')

    def set_config(self, config_id, value):
        """Змінити режим, модель чи рівень міркування. Застосується до наступного ходу: тоді процес запускається наново з `--resume` і новими прапорами
        (лише коли значення справді змінилось). Під час ходу — відкласти до його кінця (`mode` змінив би політику посеред ходу). → `{'held': bool}`.
        Хибне значення — `ValueError('bad-config')`."""
        self._check_config(config_id, value)
        with self._lock:
            if self.state in ('running', 'waiting', 'starting'):
                self.held[config_id] = value
                held = True
            else:
                held = False
                self._want[config_id] = value
        self._emit('config', self._config_payload())
        if not held:
            self._restart_if_changed()
        return {'held': held}

    def _changed(self):
        """Бажане значення відрізняється від прапорів живого процесу."""
        return any(self._want.get(k, self._used.get(k)) != self._used.get(k) for k in CONFIG_KEYS)

    def _restart_if_changed(self):
        """Простій процес із чужими прапорами зупиняється; новий запуститься з `--resume` на наступному ході."""
        with self._lock:
            stale = self._stream is not None and self._changed() and self.state == 'idle'
        if stale:
            self._stop_process()

    def _apply_held(self):
        with self._lock:
            held, self.held = self.held, {}
            self._want.update(held)
        self._restart_if_changed()
        if held:
            self._emit('config', self._config_payload())

    def _config_payload(self):
        s = self.spec
        return {'sessionId': s.session_id, 'mode': s.mode, 'model': s.model, 'effort': s.effort, 'held': dict(self.held), 'pending': dict(self._want)}

    # ---------- вхідне від claude ----------

    def _on_line(self, stream, obj):
        if stream is not self._stream:
            return                            # рядок процесу, що вже не поточний
        self._last_event = time.monotonic()
        t = obj.get('type')
        if t == 'system' and obj.get('subtype') == 'init':
            if not self._on_init(obj):
                return
        elif t == 'rate_limit_event' and isinstance(obj.get('rate_limit_info'), dict):
            info = obj['rate_limit_info']
            self.rate = {k: info.get(k) for k in ('status', 'resetsAt', 'rateLimitType')}
        clean = clean_line(obj)
        if clean is not None:
            self._emit('line', clean)
        if t == 'result':
            self._on_result(obj)

    def _on_init(self, obj):
        """`system/init` підтверджує, з чим процес запустився. Режим, якого ми не просили, — чат не працює в ньому: процес зупиняється, помилка."""
        used = self._used
        if obj.get('permissionMode') not in MODE_INIT.get(used.get('mode'), ()):
            threading.Thread(target=self._mode_mismatch, name='agent-mode-fail', daemon=True).start()
            return False
        model = obj.get('model')
        with self._lock:
            if isinstance(obj.get('session_id'), str):
                self.spec.session_id = obj['session_id']
            self.spec.mode = used['mode']
            if used.get('model') and isinstance(model, str) and used['model'] in model:      # записуємо лише підтверджене
                self.spec.model = used['model']
            if used.get('effort'):
                self.spec.effort = used['effort']
            self._want = {k: v for k, v in self._want.items() if v != used.get(k)}
        self._emit('config', dict(self._config_payload(), actual={'model': model, 'mode': obj.get('permissionMode')}))
        return True

    def _mode_mismatch(self):
        self._fail('protocol')
        self._finish_turn('error', error='protocol', crashed=True)

    def _on_result(self, obj):
        kind = classify_result(obj, self.rate)
        reason = obj.get('terminal_reason') if isinstance(obj.get('terminal_reason'), str) else ('error' if kind else 'completed')
        if kind:
            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
        self._finish_turn(reason, error=kind, result=obj)

    def _on_exit(self, stream, info):
        with self._lock:
            current = stream is self._stream
        if current:
            self._secret.revoke()
            self._deny_all(agent_policy.STOP_MESSAGE, close=True)       # очікування мосту не переживає процес (наступний запуск відкриє реєстр наново)
        try:
            stream.proc.reaper.reap()         # фонові оболонки, що пережили `claude`, знайшли знімки
        except Exception:  # noqa: BLE001
            pass
        if not current or self._closing:
            return
        with self._lock:
            t = self._turn
            turn = t if t is not None and not t['done'] and t.get('sent') is stream else None      # хід, що ніс саме цей процес
            self._stream = None
        self._drop_cfg()
        gone = stream.resumed and not info['saw_init'] and not info['stopping']
        if turn is not None:
            if self._cancelled:               # «Стоп» до того, як `claude` устиг відповісти: хід закінчується скасованим, не збоєм
                self._finish_turn('aborted_streaming', cancelled=True)
                return
            kind = 'gone' if gone else 'process'
            if self.state != 'error':             # чат, що вже повідомив про помилку, не повідомляє про другу
                self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
            self._set_state('error')
            self._finish_turn('error', error=kind, crashed=True)
        elif gone:
            if self.state != 'error':
                self._emit('error', {'kind': 'gone', 'text': ERROR_TEXT['gone']})
            self._set_state('error')
        elif info['code'] not in (0, None) and not info['stopping']:
            if self.state != 'error':
                self._emit('error', {'kind': 'process', 'text': ERROR_TEXT['process']})
            self._set_state('error')

    # ---------- хід ----------

    def run_turn(self, content, on_end=None):
        """Почати хід у фоні. `content` — текст чи блоки `text`/`image` (base64). `Busy`, коли чат не вільний. `on_end(stopReason)` — по завершенні."""
        agent_stream.user_line(content)       # хибний вміст — `ValueError` ДО зміни стану
        with self._lock:
            if self.state != 'idle':
                raise Busy(self.state)
            self.state = 'running'
            self._cancelled = False
            self.rate = None                  # ліміт, побачений у попередньому ході, не належить помилці цього
            self._turn = {'done': False, 'on_end': on_end, 'stop': threading.Event()}
            turn = self._turn
        self._emit('state', {'state': 'running'})
        t = threading.Thread(target=self._send_turn, args=(content, turn), name='agent-turn-' + self.spec.chat_id, daemon=True)
        t.start()
        return t

    def _ensure_stream(self):
        with self._lock:
            s = self._stream
            if s is not None and s.alive() and not s.stopping:
                return s
        if s is not None:                     # зупинений (SIGINT) процес: даємо йому вийти самому (скинути сесію на диск), лише тоді добиваємо
            deadline = time.monotonic() + self.deps.interrupt_wait_s
            while s.alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            self._stop_process()
        self._spawn()
        return self._stream

    def _snapshots(self, stop, stream):
        while not stop.wait(self.deps.snapshot_s):
            try:
                stream.proc.reaper.remember(stream.pid)
            except Exception:  # noqa: BLE001
                pass

    def _send_turn(self, content, turn):
        try:
            line = agent_stream.user_line(content)
        except Exception:  # noqa: BLE001
            self._emit('error', {'kind': 'protocol', 'text': ERROR_TEXT['protocol']})
            self._finish_turn('error', error='protocol')
            return
        kind = None
        try:
            stream = self._ensure_stream()
        except SpawnFail as e:
            kind = e.kind
        except Exception:  # noqa: BLE001 — будь-який збій запуску: так само, як у `open` (рядок помилки з «Повторити»), без тексту причини
            kind = 'process'
        if kind is not None:
            if self._closing:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            else:
                self._fail(kind)
                self._finish_turn('error', error=kind, crashed=True)
            return
        try:
            with self._lock:
                cancelled, closing = self._cancelled, self._closing
            if closing:                       # `close` пройшов, поки ми запускали процес: ніхто його вже не зупинить — зупиняємо тут
                self._stop_process()
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
                return
            if cancelled:                     # «Стоп» прийшов до запису: нічого не пишемо, хід закінчується скасованим
                self._finish_turn('aborted_streaming', cancelled=True)
                return
            threading.Thread(target=self._snapshots, args=(turn['stop'], stream), name='agent-snap', daemon=True).start()
            turn['sent'] = stream             # ДО запису: вихід процесу посеред запису теж належить цьому ходу
            stream.send(line)
        except agent_stream.StreamClosed:
            # Процес помер до відмітки `sent` (або це саме запис): обробник виходу такий хід не бачить — закінчуємо його тут (ідемпотентно)
            if self._closing:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            elif self._cancelled:
                self._finish_turn('aborted_streaming', cancelled=True)
            else:
                with self._lock:
                    reported = self.state == 'error'
                if not reported:
                    self._emit('error', {'kind': 'process', 'text': ERROR_TEXT['process']})
                    self._set_state('error')
                self._finish_turn('error', error='process', crashed=True)
        except Exception:  # noqa: BLE001 — будь-яка інша збійна відповідь не лишає хід «біжучим»: він усе одно закінчується й звільняє слот
            self._emit('error', {'kind': 'protocol', 'text': ERROR_TEXT['protocol']})
            self._finish_turn('error', error='protocol')

    def _finish_turn(self, reason, error=None, cancelled=False, result=None, crashed=False):
        with self._lock:
            t = self._turn
            if t is None or t['done']:
                return
            t['done'] = True
            cancelled = cancelled or self._cancelled
        t['stop'].set()
        self._deny_all(agent_policy.STOP_MESSAGE)
        payload = {'stopReason': reason, 'error': error, 'cancelled': cancelled}
        if isinstance(result, dict):
            u = result.get('usage') if isinstance(result.get('usage'), dict) else {}
            payload['usage'] = {k: u[k] for k in ('input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens') if isinstance(u.get(k), int)}
            payload['cost'] = result.get('total_cost_usd') if isinstance(result.get('total_cost_usd'), (int, float)) else None
            payload['denials'] = len(result.get('permission_denials') or [])
            payload['contextWindow'] = context_window(result)
        self._emit('turn_end', payload)           # СПЕРШУ кінець ходу, потім «вільний»: `running` нового ходу не може випередити `turn_end` старого
        if not crashed and not self._closing:
            self.last_active = time.monotonic()
            self._settle_idle()
        if t['on_end']:
            try:
                t['on_end'](reason)
            except Exception:  # noqa: BLE001
                pass

    def _settle_idle(self):
        """Кінець ходу: чат вільний, і відкладені налаштування діють (простій процес із чужими прапорами зупиняється)."""
        with self._lock:
            if self.state in ('running', 'waiting'):
                self.state = 'idle'
        self._emit('state', {'state': 'idle'})
        self._apply_held()

    def cancel(self):
        """Стоп: спершу відповісти відмовою на всі відкриті запити мосту, тоді SIGINT процесові. → чи було що скасовувати."""
        with self._lock:
            if self.state not in ('running', 'waiting'):
                return False
            self._cancelled = True
            stream = self._stream
        self._deny_all(agent_policy.STOP_MESSAGE)
        if stream is not None and stream.alive():
            stream.stopping = True            # одразу: наступний хід не має взяти цей процес, поки робочий потік ще шле йому сигнали
            self._worker(stream.interrupt, 'agent-interrupt-' + self.spec.chat_id)
        return True

    # ---------- міст дозволів ----------

    def bridge_ask(self, secret, payload):
        """Викликає маршрут `POST /api/agent/bridge` (план A2) із потоку запиту: перевіряє секрет, вирішує за політикою й, коли треба, чекає людину.
        → тіло відповіді мосту (`allow` / `deny`). `BadSecret` — 403, `PolicyError('bad-request')` — 400."""
        if not self._secret.check(secret):
            raise agent_bridge.BadSecret()
        req = agent_policy.parse_request(payload)
        with self._lock:
            stopped = self._cancelled and self.state in ('running', 'waiting')
            always = frozenset(self._always)
        if stopped:                           # «Стоп» уже натиснуто, SIGINT ще в дорозі: нова картка нікому не потрібна
            return agent_policy.deny(agent_policy.STOP_MESSAGE)
        d = agent_policy.decide(req, task_dir=self.spec.task_dir, always=always)
        if d['route'] == 'auto':
            return agent_policy.allow(req['input'])
        kind = 'ask' if d['route'] == 'question' else 'permission'
        card = d['card'] if kind == 'permission' else {'questions': d['ask']['questions'], 'toolUseId': req['tool_use_id']}
        w = self._bridge.open(kind, {'req': req, 'ask': d.get('ask'), 'payload': card}, agent_policy.deny(agent_policy.STOP_MESSAGE))
        if w.body is None:
            with self._lock:
                was = self.state
            if was == 'running':
                self._set_state('waiting')
            self._emit(kind, dict(card, request=w.key))
        return w.wait()

    def pending(self):
        """Відкриті запити до дизайнера: `[{request, type, …}]`; решта полів — ТІ САМІ, що були в події `permission`/`ask` (картка), щоб перезавантажена
        вкладка відновила картки."""
        return [dict(w.meta['payload'], request=w.key, type=w.kind) for w in self._bridge.pending()]

    def pid(self):
        """pid живого процесу `claude` чату або `None` (процес вийшов чи ще не запущено)."""
        with self._lock:
            s = self._stream
        return s.pid if s is not None and s.alive() else None

    def last_event_at(self):
        """`time.monotonic()` останнього рядка від процесу (чи його запуску): для правила «агент мовчить» (спека A8a)."""
        return self._last_event

    def always(self):
        """Імена інструментів, дозволених «Завжди для цього» в цьому чаті (вузол агента зберігає їх в індексі чатів)."""
        with self._lock:
            return sorted(self._always)

    def _done(self, key, typ, outcome):
        with self._lock:
            empty = not self._bridge.pending()
            waiting = self.state == 'waiting'
        self._emit(typ + '.done', {'request': key, 'outcome': outcome})
        if empty and waiting:
            self._set_state('running')

    def answer_permission(self, key, kind):
        """`kind`: `allow_once | allow_always | reject_once`. Невідомий вид — `PolicyError('bad-option')`, запит лишається відкритим."""
        if kind not in agent_policy.BUTTON_KINDS:
            raise agent_policy.PolicyError('bad-option')
        w = self._bridge.get(key, 'permission')
        if w is None:
            raise KeyError(key)
        req = w.meta['req']
        if kind == 'allow_once':
            body = agent_policy.allow(req['input'])
        elif kind == 'allow_always':
            body = agent_policy.allow_always(req['input'], req['tool_name'])
            with self._lock:
                self._always.add(req['tool_name'])
        else:
            body = agent_policy.deny(agent_policy.DECLINE_MESSAGE)
        if not self._bridge.answer(key, body):
            raise KeyError(key)
        self._done(key, 'permission', kind)

    def answer_question(self, key, action, answers=None):
        """`action`: `accept` (з `answers`), `decline` чи `cancel` (питання пропущено). Хибна відповідь — `PolicyError`, питання лишається відкритим."""
        if action not in ('accept', 'decline', 'cancel'):
            raise agent_policy.PolicyError('bad-action')
        w = self._bridge.get(key, 'ask')
        if w is None:
            raise KeyError(key)
        body = agent_policy.answer_body(w.meta['ask'], answers or {}) if action == 'accept' else agent_policy.deny(agent_policy.SKIP_MESSAGE)
        if not self._bridge.answer(key, body):
            raise KeyError(key)
        self._done(key, 'ask', action)

    def _deny_all(self, message, close=False):
        """Відповісти відмовою на ВСІ відкриті запити мосту (скасування, кінець ходу, вихід процесу, закриття)."""
        for w in self._bridge.cancel_all(agent_policy.deny(message), close=close):
            self._emit(w.kind + '.done', {'request': w.key, 'outcome': 'cancelled'})
        with self._lock:
            waiting = self.state == 'waiting'
        if waiting:
            self._set_state('running')

    # ---------- закриття ----------

    def close(self, reason='closed'):
        """Зупинити чат: відповісти на запити, SIGTERM групі, SIGKILL після пільги, прибрати фонові оболонки. Не блокує: зупинка процесу йде в робочому
        потоці, який і повертаємо (`None`, коли процесу не було): кому потрібно дочекатись, робить `.join()`."""
        with self._lock:
            self._closing = True
        stopper = self._stop_process()            # відкриті запити мосту відхиляє й реєстр закриває вона (секрет, картки, потоки маршруту)
        self._finish_turn('aborted_streaming', cancelled=True, crashed=True)      # хід, що йшов, закінчується скасованим: `on_end` звільняє слот
        self._set_state('closed')
        self._emit('closed', {'reason': reason})
        return stopper
