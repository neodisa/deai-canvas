"""Чат агента: один процес `claude -p` (stream-json) на чат, його життя, міст дозволів, ходи (спека A2, A3). stdlib.

Модуль не знає ні про пачки, ні про SSE, ні про слоти машини: події віддає в `sink(kind, payload)`, а те, що йому потрібне ззовні (команда запуску,
шлях `claude`, сервери MCP, системний промпт, порт канваса), бере з `Deps`. Усе це підключає вузол агента (план A2).

Події `sink`: `state`, `error {kind, text}`, `config`, `line` (очищений рядок stream-json), `permission`/`ask` (картка) і `.done`, `turn_end`, `closed`.
"""
import contextlib
import dataclasses
import os
import sys
import threading
import time

import agent_bridge
import context_launch
import agent_policy
import agent_proc
import agent_store
import agent_stream

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_KEYS = ('model', 'effort', 'mode', 'autoCompact')
#: Закритий перелік видів помилок чату. `gone` — розмови з таким id у `claude` нема (`--resume`).
ERROR_KINDS = ('auth', 'limit', 'billing', 'process', 'protocol', 'gone')
#: Текст помилки в подіях — завжди з цієї таблиці: ні клас винятку, ні його текст, ні текст відповіді `claude` у UI не потрапляють.
ERROR_TEXT = {'auth': 'Not logged in to Claude Code', 'limit': 'Usage limit reached', 'billing': 'Billing problem with the Claude account',
              'process': 'claude stopped', 'protocol': 'Unexpected answer from claude', 'gone': 'The conversation is gone'}
#: Відповідь мосту на запит поза живим ходом (картки нікому не потрібні).
NO_TURN_MESSAGE = 'No active turn in Deai: ask again during the next turn.'
#: Що `system/init` каже про режим, який ми просили прапором (`manual` Claude Code може назвати `default`).
MODE_INIT = {'manual': ('manual', 'default'), 'acceptEdits': ('acceptEdits',), 'plan': ('plan',), 'auto': ('auto',)}
PASS_TYPES = ('stream_event', 'assistant', 'user', 'rate_limit_event')
#: Контекст простору «не вдалося прочитати» — не те саме, що «його нема» (`None`).
UNKNOWN = object()
_UNREAD = object()
RESULT_KEYS = ('type', 'subtype', 'is_error', 'session_id', 'total_cost_usd', 'usage', 'terminal_reason', 'stop_reason', 'num_turns')
#: Слеш-команди, які бачить UI (спека A3a); решта списку (скіли, плагіни дизайнера) назовні не йде.
SLASH_ALLOWED = ('compact', 'context')


class Busy(Exception):
    pass


class Superseded(Exception):
    """Запуск чи хід, чий `close`/`open` відбувся, поки він чекав: він нічого не реєструє й нічого не чіпає в чаті."""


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
    autoCompact: str = 'on'              # «Стискати автоматично»: `off` — `autoCompactEnabled: false` у нашому `--settings`
    always: tuple = ()                    # «Завжди для цього»: імена інструментів; вузол агента (A2) дописує їх у індекс чатів і подає назад при відновленні
    ctx: str = ''                        # підпис контексту простору, який розмові вже сказано (D2); порожній — нічого не казали
    items: dict | None = None             # що розмові сказано про кожен пункт контексту (`context_launch.merge`); `None` — не записано
    team: bool = False                    # розмова командної картки: команді без «так» дизайнера не йде нічого

    def __post_init__(self):
        self.mode = effective({'mode': self.mode}, self.team, None)['mode']


def effective(row, team, level):
    """З чим наступний хід запустить `claude`, коли в рядку розмови записано `row`: `{mode, model, effort, autoCompact}`. Рядок — єдине джерело;
    усі відступи від записаного — тут і лише тут:
    * командна картка: `auto` стає `acceptEdits` (інакше claude дозволяв би сам те, про що мають питати);
    * рівень міркування, якого модель не має (`level`), не передається."""
    mode = row.get('mode') or agent_policy.DEFAULT_MODE
    model, effort = row.get('model'), row.get('effort')
    return {'mode': 'acceptEdits' if team and mode == 'auto' else mode, 'model': model, 'effort': level(model, effort) if effort else None,
            'autoCompact': row.get('autoCompact') or 'on'}


@dataclasses.dataclass
class Deps:
    home: str                       # <DEAI_HOME>
    launch_argv: object             # () -> [argv] | None: початок команди (`[claude]`; у тестах — фальшивий `claude`)
    claude_path: object             # () -> шлях claude | None (його каталог іде першим у PATH процесу)
    mcp_servers: object             # () -> [{name, command, args, env:[{name, value}]}]: сервери Deai (`deai`)
    system_prompt: object           # () -> текст для `--append-system-prompt`
    canvas_port: object             # () -> порт канваса, куди міст дозволів шле запити
    hooks_off: object = lambda: True    # () -> чи вимкнені хуки в цьому просторі (`--settings '{"disableAllHooks":true}'`)
    context: object = lambda: None      # () -> пакунок `context_launch.pack` простору чи None (контекст порожній)
    version: str = '0'
    snapshot_s: float = 5.0
    grace_s: float = agent_proc.STOP_GRACE_S
    interrupt_wait_s: float = agent_proc.INTERRUPT_WAIT_S
    environ: object = None          # шов тестів; типово os.environ
    bridge_script: object = None    # шлях до `bin/deai-permission-mcp.py`; типово з репозиторію
    level: object = lambda model, effort: effort   # (модель, рівень) -> рівень для `--effort` чи None: якого модель не має, того не передаємо
    row: object = None              # () -> рядок розмови (`mode`, `model`, `effort`, `autoCompact`); None — чат тримає рядок сам (тести runner)
    write: object = None            # (ключ, значення) -> записати вибір у той самий рядок
    swap: object = None             # (ключ, було, значення) -> записати, лише коли в рядку ще `було`; одним кроком із `write`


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
        if obj.get('subtype') == 'compact_boundary':         # межа стиснення розмови: лише причина й розмір до неї
            m = obj.get('compact_metadata') if isinstance(obj.get('compact_metadata'), dict) else {}
            return {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {k: m[k] for k in ('trigger', 'pre_tokens') if k in m}}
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
            mu = obj['modelUsage']
            if len(mu) > 1:                                  # кілька моделей (субагенти): вікно чату вибирає нормалізатор
                out['modelUsage']['windows'] = {str(k): v['contextWindow'] for k, v in mu.items() if isinstance(v, dict) and type(v.get('contextWindow')) is int}
        return out
    return obj if t in PASS_TYPES else None


def _heard(obj, rate):
    """Чи цей рядок доводить, що модель дістала повідомлення: її вивід чи звичайний `result`. Відмова `--resume`, збій, вхід і
    ліміт такого рядка не дають, тож примітка про контекст піде ще раз."""
    t = obj.get('type')
    if t == 'stream_event':
        return (obj.get('event') or {}).get('type') == 'content_block_delta'
    if t == 'assistant':
        message = obj.get('message')
        return not obj.get('error') and isinstance(message, dict) and message.get('model') != '<synthetic>'
    return t == 'result' and not classify_result(obj, rate) and obj.get('terminal_reason') in (None, 'completed')


class Chat:
    def __init__(self, spec, deps, sink):
        if not (isinstance(spec.chat_id, str) and agent_store.CHAT_ID_RE.fullmatch(spec.chat_id)):
            raise ValueError('bad-chat')       # id іде в імена файлів і логів
        self.spec, self.deps, self.sink = spec, deps, sink
        self.state = 'closed'
        self._row = {k: getattr(spec, k) for k in CONFIG_KEYS}      # коли хаб не дав свого (`Deps.row`)
        self.rate = None
        self.last_active = time.monotonic()
        self._lock = threading.RLock()
        self._bridge = agent_bridge.Waits()
        self._secret = agent_bridge.Secret()
        self._lent = frozenset()                  # «Завжди», дані в інших розмовах карток задачі: діють тут, але не зберігаються й claude не кажуться
        self._always = set(spec.always or ())  # «Завжди для цього»: імена інструментів; переживає перезапуск процесу, а через `ChatSpec.always` — і закриття чату
        self._used = {}                       # прапори поточного процесу
        self._left_plan = False               # у цьому процесі план прийнято: він уже не в тому режимі, з яким запущений, і наступний хід бере новий
        self._stream = None
        self._ctx = None                  # контекст, з яким запущено поточний процес
        self._next_ctx = None             # `(контекст,)`, прочитаний перед перезапуском
        self._cfg_path = None
        self._closing = False
        self._cancelled = False
        self._turn = None
        self._elock = threading.RLock()       # зміни стану + їх події: беруться ДО `_lock`, ніколи під ним (слухач подій може звертатись до чату)
        self._spawn_lock = threading.Lock()   # одночасно виконується один запуск процесу
        self._epoch = 0                       # +1 на кожен `close` і `open`: запуск чи хід із давнішою епохою нічого не реєструє
        self._stoppers = []                   # потоки, що зупиняють процеси цього чату (`Proc.stop` блокує): новий запуск чекає на них
        self._last_event = time.monotonic()    # коли від процесу востаннє надійшов рядок (правило «агент мовчить», спека A8a)

    # ---------- стан і події ----------

    def _emit(self, kind, payload=None):
        try:
            self.sink(kind, payload)
        except Exception:  # noqa: BLE001 — слухач подій не валить чат
            pass

    def _set_state(self, state):
        with self._elock:
            with self._lock:
                if self.state == state:
                    return
                self.state = state
            self._emit('state', {'state': state})

    def _cas_state(self, expected, new, guard=None):
        """Перевірка й зміна стану під одним замком (подія — у порядку змін). `expected` — стан чи кортеж станів; `guard()` кличеться під замком чату.
        → чи стан тепер `new` саме через цю зміну чи вже був ним; `False`, коли умова не виконана."""
        if isinstance(expected, str):
            expected = (expected,)
        with self._elock:
            with self._lock:
                if self.state not in expected or (guard is not None and not guard()):
                    return False
                if self.state == new:
                    return True
                self.state = new
            self._emit('state', {'state': new})
        return True

    def _to_error(self, kind):
        """Стан `error` з ОДНІЄЮ подією помилки на чат: чат, що вже в `error`, не повідомляє про другу."""
        with self._elock:
            with self._lock:
                first = self.state != 'error'
                self.state = 'error'
            if first:
                self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
                self._emit('state', {'state': 'error'})

    def current(self, config_id):
        """Підтверджене значення налаштування (`model`, `effort`, `mode`): записується в чат лише після `system/init` процесу, запущеного з ним."""
        return getattr(self.spec, config_id, None) if config_id in CONFIG_KEYS else None

    # ---------- запуск ----------

    def open(self):
        """Запустити процес (`claude`, з `--resume`, коли є id сесії). НЕ блокує: стан `starting` виставлено одразу, пошук зупинки попереднього
        процесу й сам запуск ідуть у робочому потоці, який і повертаємо (`None`, коли чат уже запущено); результат — подія стану (`idle` чи
        `error`). Хід може почати лише чат у стані `idle`. Жоден публічний виклик `Chat` не блокує: кому потрібно дочекатись (`open`, `close`),
        робить `.join()` повернутого потоку."""
        with self._elock:
            with self._lock:
                if self.state not in ('closed', 'error'):
                    return None               # другий `open` не запускає другий процес
                self._closing = False
                self._epoch += 1
                epoch = self._epoch
                self._bridge.reopen()
                self.state = 'starting'       # у тому ж замку: два одночасні `open` не пройдуть обидва
            self._emit('state', {'state': 'starting'})
        return self._worker(lambda: self._open_run(epoch), 'agent-open-' + self.spec.chat_id)

    def _open_run(self, epoch):
        try:
            self._spawn(epoch)
        except Superseded:
            return                            # `close`/`open` відбулися, поки ми чекали: чат уже не наш
        except SpawnFail as e:
            if not self._closing:             # `close` встиг раніше за запуск: це не збій, чат закрито
                self._fail(e.kind, epoch)
            return
        except Exception:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо
            if not self._closing:
                self._fail('process', epoch)
            return
        self.last_active = time.monotonic()
        held = self.held                      # вибране, поки процес запускався
        # процес міг уже вийти (немає сесії): тоді стан виставив обробник виходу; `close` теж не має бути перекритим
        with self._elock:
            with self._lock:
                mine = self.state == 'starting' and not self._closing and self._epoch == epoch
                if mine:
                    self.state = 'idle'
            if mine:
                self._emit('state', {'state': 'idle'})
        if mine:
            self._apply_held(held)

    def _spawn(self, epoch=None):
        """Запустити процес і зареєструвати його; → потік. Епоха, що змінилась (`close`/`open`), — `Superseded`, `close` — `SpawnFail`."""
        with self._lock:
            if epoch is None:
                epoch = self._epoch
        with self._spawn_lock:                # один запуск за раз: застарілий не псує файл і секрет наступного
            return self._spawn_locked(epoch)

    def launch_context(self, found=_UNREAD):
        """Контекст простору для запуску зараз: `{folders, allow, deny, block, cut, sig}`, `None` (його нема) чи `UNKNOWN` (не
        прочитався). `found` — пакунок, уже прочитаний для цього ж запиту. Читає диск — лише з робочих потоків і з маршруту панелі.
        Місце блоку — те, що лишили правила агента й самі теки в командному рядку: правила не ріжуться ніколи."""
        try:
            if found is _UNREAD:
                found = self.deps.context()
            if not found:
                return None
            prompt = agent_stream.cap_prompt(self.deps.system_prompt())
            paths = sum(len(x.encode('utf-8', 'surrogateescape')) for k in ('allow', 'deny') for x in found[k])
            return context_launch.launch(found, agent_stream.APPEND_PROMPT_MAX - len(prompt.encode('utf-8')) - 2 - paths)
        except Exception:  # noqa: BLE001 — не знаємо: ні «прибрано», ні «нове»
            return UNKNOWN

    def _spawn_locked(self, epoch):
        with self._lock:
            pending = list(self._stoppers)
        for t in pending:                     # попередній процес (`--resume` читає сесію, яку він ще дописує) мусить піти до запуску нового
            t.join(self.deps.grace_s + 15.0)
        with self._lock:
            if self._closing:                 # `close` вже пройшов: нового процесу не буде
                raise SpawnFail('process')
            if epoch != self._epoch:          # `close` + `open` відбулися, поки ми чекали: процес запускає вже `open`
                raise Superseded()
            self._stoppers = [x for x in self._stoppers if x.is_alive()]
            self._bridge.reopen()             # новий процес — нове життя реєстру (його закривають вихід і зупинка попереднього)
        argv = self.deps.launch_argv()
        if not argv:
            raise SpawnFail('process')
        claude = self.deps.claude_path()
        ready = self._next_ctx                                   # прочитане щойно для цього ж ходу — вдруге диск не обходимо; забирає хід
        ctx = ready[0] if ready else self.launch_context()
        known = ctx is not UNKNOWN
        if not known:
            ctx = self._ctx                                      # останнє, з яким запускали; не було — без контексту
        env = agent_proc.build_env(self.deps.environ if self.deps.environ is not None else os.environ, [os.path.dirname(claude)] if claude else [])
        script = self.deps.bridge_script or os.path.join(ROOT, 'bin', 'deai-permission-mcp.py')
        perm = {'command': sys.executable, 'args': ['-B', script],
                'env': {'DEAI_PORT': str(self.deps.canvas_port()), 'DEAI_CHAT': self.spec.chat_id, 'DEAI_BRIDGE_SECRET': self._secret.new()}}
        servers = self.deps.mcp_servers()
        env['DEAI_AGENT_RUNNER'] = '1'    # оболонка агента успадковує: `bin/inbox.py` з неї стає перед тими самими дверима, що й сервер `deai`
        if self.spec.team:                # двері Deai до команди зачинені і в процесі `claude`, і в його сервері `deai`
            env['DEAI_TEAM_READONLY'] = '1'
            servers = [dict(x, env=[*x['env'], {'name': 'DEAI_TEAM_READONLY', 'value': '1'}]) if x.get('name') == agent_policy.AUTO_SERVER else x for x in servers]
        cfg_path = os.path.join(self.deps.home, 'agent', 'run', self.spec.chat_id + '.mcp.json')
        stream = None
        try:
            agent_stream.write_private_json(cfg_path, agent_stream.mcp_config(servers, perm))
            with self._lock:
                self._cfg_path = cfg_path     # ОДРАЗУ після запису: збій далі не лишає файл із живим секретом
            used = self.wanted()              # з рядка розмови — і тільки з нього
            with self._lock:                  # вибране, поки процес запускається, уже «чекає»: цей хід піде з `used`
                self._used, self._left_plan = used, False
            off = self._hooks_now()           # ОДИН виклик: і прапор процесу, і те, з чим його порівняють на наступному ході (поза замками: читає реєстр з диска)
            used['hooks_off'] = off
            used['ctx'] = ctx['sig'] if ctx else '' if known else None      # `None` — не знаємо, з чим запущено
            # Що сказав про пункти блок, який ліг у системний промпт.
            used['items'] = context_launch.merge(ctx['items'], None)[0] if ctx else {} if known else None
            prompt = self.deps.system_prompt()
            if ctx and ctx['block']:
                prompt = agent_stream.cap_prompt(prompt) + '\n\n' + ctx['block']
            resume = self.spec.session_id
            flags = agent_stream.build_flags(mode=used['mode'], mcp_config=cfg_path, model=used['model'], effort=used['effort'], resume=resume,
                                             hooks_off=off, auto_compact=used['autoCompact'] != 'off', append_prompt=prompt,
                                             allow=ctx['allow'] if ctx else (),
                                             deny=[*(ctx['deny'] if ctx else ()), *(agent_policy.TEAM_WRITES if self.spec.team else ())],
                                             ask=agent_policy.TEAM_ASK if self.spec.team else agent_policy.TEAM_WORD_TOOLS)
            log = os.path.join(self.deps.home, 'logs', f'agent-{self.spec.chat_id}.log')
            holder = []
            stream = agent_stream.Stream(list(argv) + flags, env, self.spec.task_dir, log, lambda o: self._on_line(holder[0], o),
                                         lambda i: self._on_exit(holder[0], i), name='agent-' + self.spec.chat_id,
                                         interrupt_wait=self.deps.interrupt_wait_s, grace=self.deps.grace_s)
            holder.append(stream)
            stream.resumed = bool(resume)
            stream.named = False
            with self._lock:
                if self._closing:             # `close` пройшов між запуском і записом потоку
                    raise SpawnFail('process')
                if epoch != self._epoch:
                    raise Superseded()
                old, self._stream, self._used = self._stream, stream, used
                self._ctx = ctx
                self._left_plan = False
                self._last_event = time.monotonic()
            if old is not None:               # процес, якого ніхто вже не веде, не лишаємо жити
                self._stop_in_worker(old)
            stream.start()
            return stream
        except BaseException:
            self._secret.revoke()
            self._drop_cfg()
            with self._lock:
                if stream is not None and self._stream is stream:
                    self._stream = None
                if self._stream is None:
                    self._used = {}
            if stream is not None:
                self._stop_in_worker(stream)  # процес уже міг стартувати: не лишаємо живого `claude` без власника
            raise

    def _fail(self, kind, epoch=None):
        if self._stop_process(epoch=epoch) is False:
            return                            # чат уже не той, що запускався
        self._to_error(kind)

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

    def _stop_process(self, epoch=None, only=None, idle_only=False):
        """Зупинити поточний процес і закрити міст: секрет відкликано, відкриті запити відхилено, реєстр закрито, файл із секретом прибрано (усе під
        одним замком із відчепленням потоку). Сама зупинка (SIGTERM, пільга, SIGKILL) іде в робочому потоці; його й повертаємо (`None`, коли
        зупиняти нічого). `epoch`/`only`: зупиняти лише коли чат ще тієї епохи / процес ще той самий (інакше `False`, нічого не чіпаємо).
        `idle_only` — для зупинки заради нових прапорів: рішення «процес застарів, чат простоює» приймається під замком, а зупинка — після нього, і хід, що
        встиг початися на тому самому процесі, зупиняти не можна: тут же, під тим самим замком, `False`, коли чат уже не простоює."""
        with self._lock:                      # «Стоп», хід і закриття можуть зупиняти процес одночасно: другий уже нічого не знайде
            if (epoch is not None and epoch != self._epoch) or (only is not None and self._stream is not only):
                return False
            if idle_only and self.state != 'idle':
                return False
            s, self._stream = self._stream, None
            self._used = {}
            self._secret.revoke()
            items = self._bridge.cancel_all(agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)      # жодне очікування мосту не переживає процес
            self._drop_cfg()
        self._announce(items)
        return self._stop_in_worker(s) if s is not None else None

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
        if config_id == 'autoCompact':
            ok = value in ('on', 'off')
        elif config_id == 'mode':
            ok = isinstance(value, str) and value in agent_policy.MODE_VALUES        # нехешоване значення (`[]`, `{}`) — відмова, не TypeError
        else:
            ok = isinstance(value, str) and bool(agent_stream.VALUE_RE.fullmatch(value))
        if not ok:
            raise ValueError('bad-config')

    def wanted(self):
        """З чим пішов би хід, який стартує зараз. Рядок не читається — `OSError`: запасного значення нема."""
        row = self.deps.row() if self.deps.row else self._row
        return effective(row, self.spec.team, self.deps.level)

    def _known(self):
        """Те саме для показу й прибирання: рядок не читається — `None`, і ми нічого про нього не кажемо."""
        try:
            return self.wanted()
        except OSError:
            return None

    def _swap(self, config_id, was, value):
        if self.deps.swap:
            self.deps.swap(config_id, was, value)
        elif self._row[config_id] == was:
            self._row[config_id] = value

    def _write(self, config_id, value):
        if self.deps.write:
            self.deps.write(config_id, value)
        else:
            self._row[config_id] = value

    def _unlike(self, want):
        """Чим `want` відрізняється від того, з чим запущено поточний процес. Під замком чату. Після прийнятого плану режим процесу вже інший, ніж
        той, з яким він запущений, і невідомо який: відрізняється будь-який."""
        used = dict(self._used, mode=None) if self._left_plan else self._used
        return {k: want[k] for k in CONFIG_KEYS if want[k] != used.get(k)}

    @property
    def held(self):
        """Записане в рядку, з чим не запущено процес, що зараз працює (чи запускається): діятиме з наступного ходу. Чат не працює — `{}`."""
        if self.state not in ('running', 'waiting', 'starting'):
            return {}                         # без читання рядка з диска: перелік чатів питає це про кожен
        want = self._known()
        with self._lock:
            if want is None or not self._used:      # прапорів ще нема: запуск прочитає рядок сам
                return {}
            return {k: v for k, v in self._unlike(want).items() if v is not None}

    def set_config(self, config_id, value):
        """Змінити режим, модель чи рівень міркування: записати в рядок розмови. Наступний хід запустить процес із записаним (`--resume`), під час
        ходу поточний не чіпається (`mode` змінив би політику посеред ходу). → `{'held': bool}`. Хибне значення — `ValueError('bad-config')`."""
        self._check_config(config_id, value)
        self._write(config_id, value)
        self.refresh()
        return {'held': self.state in ('running', 'waiting', 'starting')}

    def refresh(self):
        """Рядок змінився: вікно дізнається, а простий процес, запущений з іншим, зупиняється одразу."""
        self._emit('config', self._config_payload())
        self._restart_if_changed()

    def _hooks_now(self):
        """Чи вимкнені хуки зараз: що б не сталося з читанням вибору — вимкнені (будь-яка непевність означає «вимкнені»). Викликається ПОЗА `_lock` і
        `_elock`: вибір читається з диска."""
        try:
            return bool(self.deps.hooks_off())
        except Exception:  # noqa: BLE001 — збій читання не вмикає хуки
            return True

    def _restart_if_changed(self):
        """Простій процес із чужими прапорами (модель, режим, рівень міркування чи хуки) зупиняється; новий запуститься з `--resume` на наступному ході."""
        off, want = self._hooks_now(), self._known()
        if want is None:
            return                            # хід, що стартуватиме, прочитає рядок сам або не почнеться
        with self._lock:
            s = self._stream
            stale = s is not None and (bool(self._unlike(want)) or self._used.get('hooks_off') != off) and self.state == 'idle'
        if stale:
            self._stop_process(only=s, idle_only=True)         # між рішенням і зупинкою міг початися хід на тому самому процесі: його не зупиняємо

    def _apply_held(self, held):
        """Хід чи запуск скінчився, а в рядку за цей час зʼявилось інше (`held`): простий процес зупиняється, вікно дізнається."""
        self._restart_if_changed()
        if held:
            self._emit('config', self._config_payload())

    def _config_payload(self):
        """`mode`, `model`, `effort` — з чим запущено; `held` — що з рядка чекає кінця ходу; `pending` — решта записаного, чого процес ще не підтвердив."""
        s, held, want = self.spec, self.held, self._known() or {}
        pending = {k: v for k, v in want.items() if v is not None and v != getattr(s, k) and k not in held}
        effort = self.deps.level(held.get('model') or pending.get('model') or s.model, s.effort) if s.effort else None      # той самий виняток, що в `effective`
        return {'sessionId': s.session_id, 'mode': s.mode, 'model': s.model, 'effort': effort, 'autoCompact': s.autoCompact, 'held': held, 'pending': pending}

    def config_now(self):
        """Те, що несе подія `config`, на зараз."""
        return self._config_payload()

    # ---------- вхідне від claude ----------

    def _on_line(self, stream, obj):
        if stream is not self._stream:
            return                            # рядок процесу, що вже не поточний
        self._last_event = time.monotonic()
        t = obj.get('type')
        if t == 'system' and obj.get('subtype') == 'init':
            if not self._on_init(obj, stream):
                return
        elif t == 'rate_limit_event' and isinstance(obj.get('rate_limit_info'), dict):
            info = obj['rate_limit_info']
            self.rate = {k: info.get(k) for k in ('status', 'resetsAt', 'rateLimitType')}
        turn = self._turn
        if turn is not None and not turn['done'] and turn.get('sent') is stream and 'tell' in turn and _heard(obj, self.rate):
            self.spec.ctx, self.spec.items = turn.pop('tell')
        clean = clean_line(obj)
        if clean is not None:
            note = self._command_note(obj)
            if note:
                self._emit('line', {'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': note}]}})
            self._emit('line', clean)
        if t == 'result':
            self._on_result(obj)

    def _command_note(self, obj):
        """Хід-команда, що не показав ні тексту, ні межі стиснення: дизайнер мусить побачити відповідь — очищений текст `result` («Not enough messages to compact.»).
        Для звичайних ходів текст `result` і далі відкидається. → рядок або `None`."""
        turn = self._turn
        if turn is None or turn['done'] or not turn.get('command'):
            return None
        t = obj.get('type')
        if t == 'assistant' or (t == 'system' and obj.get('subtype') == 'compact_boundary') or (t == 'stream_event' and (obj.get('event') or {}).get('type') == 'content_block_delta'):
            turn['said'] = True
        if t != 'result' or turn['said'] or obj.get('terminal_reason') == 'aborted_streaming' or classify_result(obj, self.rate) in ('auth', 'limit', 'billing'):
            return None
        text = obj.get('result')
        return agent_policy.clean_text(text.strip(), 500) if isinstance(text, str) and text.strip() else None

    def _on_init(self, obj, stream):
        """`system/init` підтверджує, з чим процес запустився. Режим, якого ми не просили, — чат не працює в ньому: процес зупиняється, помилка."""
        used = self._used
        if obj.get('permissionMode') not in MODE_INIT.get(used.get('mode'), ()):
            threading.Thread(target=self._mode_mismatch, args=(stream,), name='agent-mode-fail', daemon=True).start()
            return False
        model = obj.get('model')
        with self._lock:
            sid = obj.get('session_id')
            if isinstance(sid, str) and agent_stream.VALUE_RE.fullmatch(sid):        # id, що став би прапором чи пробілом, не замінює добрий
                self.spec.session_id = sid
            self.spec.mode = used['mode']
            asked = used.get('model')                   # `default` прапора не має; `opus[1m]` — це та сама родина з вікном
            if not asked or (isinstance(model, str) and (asked == 'default' or asked.split('[')[0] in model)):      # записуємо лише підтверджене
                self.spec.model = asked
            self.spec.effort = used.get('effort')
            self.spec.autoCompact = used.get('autoCompact') or self.spec.autoCompact
            # Свіжа розмова: контекст несе системний промпт, хай навіть хід зупинять до першого виводу. `init` приходить щоходу, а
            # промпт у розмови один — запамʼятовуємо його лише з першого, інакше сказане пізніше приміткою забулося б.
            if not stream.resumed and not stream.named:
                self.spec.ctx, self.spec.items = used.get('ctx') or '', used.get('items')
                stream.named = True        # після сказаного: повідомлення, надіслане цієї миті, контексту не повторить
        self._emit('config', dict(self._config_payload(), actual={'model': model, 'mode': obj.get('permissionMode')}))
        return True

    def _mode_mismatch(self, stream):
        """Лише для процесу, що ще поточний: init замінного процесу не чіпає ні нового процесу, ні нового ходу."""
        if self._stop_process(only=stream) is False:
            return
        self._to_error('protocol')
        with self._lock:
            t = self._turn
            mine = t is not None and not t['done'] and t.get('sent') is stream
        if mine:
            self._finish_turn('error', error='protocol', crashed=True)

    def _on_result(self, obj):
        kind = classify_result(obj, self.rate)
        reason = obj.get('terminal_reason') if isinstance(obj.get('terminal_reason'), str) else ('error' if kind else 'completed')
        if kind:
            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
        self._finish_turn(reason, error=kind, result=obj)

    def _on_exit(self, stream, info):
        """Вихід процесу. Чи він ще поточний, вирішується в ОДНОМУ замку з усім, чим він володів (потік, секрет, реєстр, файл, стан): застарілий вихід
        (чат уже має наступний процес чи закритий) не чіпає нічого, окрім прибирання власних нащадків."""
        turn = kind = None
        items = []
        with self._elock:
            with self._lock:
                current = stream is self._stream
                if current:
                    self._stream, self._used = None, {}
                    self._secret.revoke()
                    items = self._bridge.cancel_all(agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)   # очікування мосту не переживає процес
                    self._drop_cfg()
                    t = self._turn
                    turn = t if t is not None and not t['done'] and t.get('sent') is stream else None      # хід, що ніс саме цей процес
                    cancelled = self._cancelled
                    gone = stream.resumed and not info['saw_init'] and not info['stopping'] and info['code'] != 0     # вихід із кодом 0 до init — не «сесію втрачено»
                    if turn is not None:
                        kind = None if cancelled else ('gone' if gone else 'process')       # «Стоп» до відповіді `claude` — не збій
                    elif gone:
                        kind = 'gone'
                    elif info['code'] not in (0, None) and not info['stopping']:
                        kind = 'process'
                    if kind is not None:
                        first = self.state != 'error'                          # чат, що вже повідомив про помилку, не повідомляє про другу
                        self.state = 'error'
            if current:
                self._announce(items)
                if kind is not None and first:
                    self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
                    self._emit('state', {'state': 'error'})
        try:
            stream.proc.reaper.reap()         # фонові оболонки, що пережили `claude`, знайшли знімки
        except Exception:  # noqa: BLE001
            pass
        if turn is not None:
            if kind is None:
                self._finish_turn('aborted_streaming', cancelled=True)
            else:
                self._finish_turn('error', error=kind, crashed=True)

    # ---------- хід ----------

    def run_turn(self, content, on_end=None):
        """Почати хід у фоні. `content` — текст чи блоки `text`/`image` (base64). `Busy`, коли чат не вільний. `on_end(stopReason)` — по завершенні."""
        agent_stream.user_line(content)       # хибний вміст — `ValueError` ДО зміни стану
        self._restart_if_changed()            # зміна вибору «Хуки» чи налаштувань доходить до простого процесу на цьому ході: новий запуститься з `--resume`
        with self._elock:
            with self._lock:
                if self.state != 'idle':
                    raise Busy(self.state)
                self.state = 'running'
                self._cancelled = False
                self.rate = None              # ліміт, побачений у попередньому ході, не належить помилці цього
                self._turn = {'done': False, 'on_end': on_end, 'stop': threading.Event(),
                              'command': isinstance(content, str) and content.startswith('/'), 'said': False}
                turn = self._turn
            self._emit('state', {'state': 'running'})
        t = threading.Thread(target=self._send_turn, args=(content, turn), name='agent-turn-' + self.spec.chat_id, daemon=True)
        t.start()
        return t

    def _ensure_stream(self, epoch=None):
        """Живий процес чату, запущений з тим, що зараз у рядку, або новий. `epoch` — епоха, яку вхопив хід (`None`: поточна)."""
        want = self.wanted()
        with self._lock:
            if epoch is None:
                epoch = self._epoch
            s = self._stream
            live = s is not None and s.alive() and not s.stopping
            stale = live and bool(self._unlike(want))
            if live and not stale:
                return s
        if s is not None:                     # зупинений (SIGINT) процес: даємо йому вийти самому (скинути сесію на диск), лише тоді добиваємо
            deadline = time.monotonic() + (0 if stale else self.deps.interrupt_wait_s)
            while s.alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            if self._stop_process(epoch=epoch, only=s) is False:
                with self._lock:
                    moved = self._epoch != epoch
                if moved:                 # (інакше процес просто вже пішов сам)
                    raise Superseded()    # чат уже не той, для якого хід запускає процес
        return self._spawn(epoch)

    def _restart_if_context_changed(self, epoch):
        """Живий процес, запущений з іншим контекстом простору, перед ходом зупиняється; посеред ходу — ніколи. Контекст, що не
        прочитався, нічого не міняє."""
        with self._lock:
            s, used = self._stream, self._used.get('ctx', '')
        if s is None:
            return
        ctx = self.launch_context()
        if ctx is UNKNOWN:
            return
        if (ctx['sig'] if ctx else '') != used:
            self._next_ctx = (ctx,)
            self._stop_process(epoch=epoch, only=s)
            return
        with self._lock:                     # правила ті самі; хто з тек відповів, міст бере зі свіжого читання
            if ctx and self._stream is s:
                self._ctx = ctx

    def _tell(self, stream, content, turn):
        """`(рядок stdin, (підпис, сказане про пункти))`, коли розмові треба щось сказати про контекст чи запамʼятати сказане;
        `None` — нічого. Хід-команда нічого не несе й не рахується. Свіжа розмова дістає блок системним промптом, відновлена —
        повідомленням (див. `context_launch.note`). Подробиця, що змінилась при тих самих правилах і виборі, йде повідомленням і
        живому процесу. Свіжий процес, що ще не мав `init`, чув лише свій системний промпт — його й записуємо, без примітки."""
        sig = self._used.get('ctx', '')
        if turn.get('command') or sig is None:
            return None
        c = self._ctx or {'block': '', 'allow': (), 'deny': (), 'items': {}}
        note, items = '', self._used.get('items')
        if stream.resumed or stream.named:
            items, news = context_launch.merge(c['items'], self.spec.items)
            note = context_launch.note(c['block'], sig, self.spec.ctx, rules=bool(c['allow'] or c['deny']))   # у свіжої `sig` — вже сказане
            if not note and news and sig == self.spec.ctx:
                note = context_launch.detail_note(c['block'])
        tell = (sig, items)
        if not note:
            return (agent_stream.user_line(content), tell) if tell != (self.spec.ctx, self.spec.items) else None
        blocks = [{'type': 'text', 'text': content}] if isinstance(content, str) else list(content)
        return agent_stream.user_line([{'type': 'text', 'text': note}] + blocks), tell

    def _snapshots(self, stop, stream):
        while not stop.wait(self.deps.snapshot_s):
            if not stream.alive():            # pid завершеного процесу міг дістатись чужому: знімків після його кінця не робимо
                return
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
        with self._lock:
            epoch = self._epoch
        try:
            self._restart_if_context_changed(epoch)
            stream = self._ensure_stream(epoch)
        except Superseded:                    # `close`/`open` відбулися, поки ми чекали запуск: хід скасовано, нічого не пишемо
            self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            return
        except SpawnFail as e:
            kind = e.kind
        except Exception:  # noqa: BLE001 — будь-який збій запуску: так само, як у `open` (рядок помилки з «Повторити»), без тексту причини
            kind = 'process'
        finally:
            self._next_ctx = None             # прочитане для ходу далі цього ходу не живе
        if kind is not None:
            if self._closing or self._epoch != epoch:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            else:
                self._fail(kind, epoch)
                self._finish_turn('error', error=kind, crashed=True)
            return
        try:
            with self._lock:
                cancelled, closing = self._cancelled, self._closing
                live = turn is self._turn and not turn['done']
            if not live:                      # хід уже закінчено (`close`, а то й `open` після нього): ніщо не пишеться, процес належить чату
                return
            if closing:                       # `close` пройшов, поки ми запускали процес: ніхто його вже не зупинить — зупиняємо тут
                self._stop_process()
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
                return
            if cancelled:                     # «Стоп» прийшов до запису: нічого не пишемо, хід закінчується скасованим
                self._finish_turn('aborted_streaming', cancelled=True)
                return
            threading.Thread(target=self._snapshots, args=(turn['stop'], stream), name='agent-snap', daemon=True).start()
            with self._lock:                  # відмітка й перевірка в ОДНОМУ замку: відчеплений іншим потоком (`_mode_mismatch`) процес ходові не віддається
                mine = self._stream is stream
                if mine:
                    turn['sent'] = stream     # ДО запису: вихід процесу посеред запису теж належить цьому ходу
            if not mine:
                raise agent_stream.StreamClosed()     # як коли процес помер до відмітки: хід закінчується тут, нічого не пишемо
            told = self._tell(stream, content, turn)
            if told:
                turn['tell'] = told[1]                 # сказаним стане з першим виводом моделі (`_on_line`), не із записом
            stream.send(told[0] if told else line)
        except agent_stream.StreamClosed:
            # Процес помер до відмітки `sent` (або це саме запис): обробник виходу такий хід не бачить — закінчуємо його тут (ідемпотентно)
            if self._closing:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            elif self._cancelled:
                self._finish_turn('aborted_streaming', cancelled=True)
            else:
                self._to_error('process')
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
        """Кінець ходу: чат вільний; простий процес, запущений не з тим, що вже записано в рядку, зупиняється."""
        held = self.held
        with self._elock:
            with self._lock:
                if self.state in ('running', 'waiting'):
                    self.state = 'idle'
            self._emit('state', {'state': 'idle'})
        self._apply_held(held)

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
            always = frozenset(self._always) | self._lent
            plan = self._used.get('mode', self.spec.mode) == 'plan' and not self._left_plan   # з чим запущено процес, що питає; прийнятий план — вже не план
            readonly, readable, answered = (tuple(self._ctx[k]) for k in ('held', 'folders', 'answered')) if self._ctx else ((), (), ())
        if stopped:                           # «Стоп» уже натиснуто, SIGINT ще в дорозі: нова картка нікому не потрібна
            return agent_policy.deny(agent_policy.STOP_MESSAGE)
        d = agent_policy.decide(req, task_dir=self.spec.task_dir, always=always, readonly=readonly, readable=readable, answered=answered, plan=plan,
                                team_card=self.spec.team)
        if d['route'] == 'deny':
            return agent_policy.deny(d['message'])
        if d['route'] == 'auto':
            return agent_policy.allow(req['input'])
        kind = 'ask' if d['route'] == 'question' else 'permission'
        card = d['card'] if kind == 'permission' else {'questions': d['ask']['questions'], 'toolUseId': req['tool_use_id']}
        w = self._bridge.open(kind, {'req': req, 'ask': d.get('ask'), 'payload': card}, agent_policy.deny(agent_policy.STOP_MESSAGE))
        if w.body is None:
            def turn_live():
                t = self._turn
                return t is not None and not t['done']
            if not self._cas_state(('running', 'waiting'), 'waiting', guard=turn_live):
                self._bridge.answer(w.key, agent_policy.deny(NO_TURN_MESSAGE))      # хід уже скінчився: картка нікому не потрібна
                return w.wait()
            self._emit(kind, dict(card, request=w.key))
            if w.body is not None:            # відповідь (скасування) прийшла між перевіркою й карткою: картка не лишається без закриття
                self._emit(kind + '.done', {'request': w.key, 'outcome': 'cancelled'})
        return w.wait()

    def pending(self):
        """Відкриті запити до дизайнера: `[{request, type, …}]`; решта полів — ТІ САМІ, що були в події `permission`/`ask` (картка), щоб перезавантажена
        вкладка відновила картки."""
        return [dict(w.meta['payload'], request=w.key, type=w.kind) for w in self._bridge.pending()]

    def context_state(self):
        """Для чипа «Контекст»: з чим запущено живий процес і що розмові сказано."""
        with self._lock:
            live = self._stream is not None
            return {'used': self._used.get('ctx', '') if live else None, 'told': self.spec.ctx, 'busy': self.state in ('running', 'waiting'),
                    'started': bool(self.spec.session_id)}

    def secret_ok(self, secret):
        """Чи секрет мосту чинний цього разу (сталий час, `Secret.check`): для перевірки заголовків ДО читання тіла `POST /api/agent/bridge`."""
        return self._secret.check(secret)

    def pid(self):
        """pid живого процесу `claude` чату або `None` (процес вийшов чи ще не запущено)."""
        with self._lock:
            s = self._stream
        return s.pid if s is not None and s.alive() else None

    def last_event_at(self):
        """`time.monotonic()` останнього рядка від процесу (чи його запуску): для правила «агент мовчить» (спека A8a)."""
        return self._last_event

    def lend(self, names):
        """Позичені дозволи на цей хід: набір ЗАМІНЮЄТЬСЯ, тож прибрана розмова забирає свої з собою. У `always()` вони не входять."""
        with self._lock:
            self._lent = frozenset(n for n in names if agent_policy.shared_always(n))

    def forget_always(self):
        """Забрати свої «Завжди для цього»: наступний запит процесу вже питає дизайнера. Позичене замінює хаб (`lend`)."""
        with self._lock:
            self._always.clear()

    def always(self):
        """Імена інструментів, дозволених «Завжди для цього» в цьому чаті (вузол агента зберігає їх в індексі чатів)."""
        with self._lock:
            return sorted(self._always)

    def _done(self, key, typ, outcome):
        self._emit(typ + '.done', {'request': key, 'outcome': outcome})
        self._cas_state('waiting', 'running', guard=lambda: not self._bridge.pending())

    def answer_permission(self, key, kind):
        """`kind`: `allow_once | allow_always | reject_once`. Невідомий вид — `PolicyError('bad-option')`, запит лишається відкритим.

        Прийнятий план виводить `claude` з режиму плану, а в який саме — не задокументовано, тож наступне повідомлення запускає процес наново з
        явним `--permission-mode`: у рядок пишеться `DEFAULT_MODE`. Інший режим, вибраний дизайнером тим часом, лишається."""
        if kind not in agent_policy.BUTTON_KINDS:
            raise agent_policy.PolicyError('bad-option')
        w = self._bridge.get(key, 'permission')
        if w is None:
            raise KeyError(key)
        req = w.meta['req']
        if kind == 'allow_always' and (kind not in w.meta['payload']['options'] or not agent_policy.TOOL_NAME_RE.fullmatch(req['tool_name']) or req['tool_name'] in agent_policy.NEVER_ALWAYS):
            kind = 'allow_once'               # «Завжди» лише для імені, що годиться в правило й не є виходом з плану; інакше — дозвіл на раз
        if kind == 'reject_once':
            body = agent_policy.deny(agent_policy.DECLINE_MESSAGE)
        else:                             # «Завжди» теж лише дозвіл на цей виклик: список тримає Deai й відповідає сам, тож його можна забрати
            body = agent_policy.allow(req['input'])
        left = False
        with self._lock:                  # разом: кінець ходу не пройде між відповіддю й записом режиму
            if not self._bridge.answer(key, body):
                raise KeyError(key)
            if req['tool_name'] == 'ExitPlanMode' and kind != 'reject_once' and self._used.get('mode') == 'plan':
                self._left_plan = left = True
                with contextlib.suppress(OSError):      # не записалось — рядок і далі каже «план», і хід піде в плані
                    self._swap('mode', 'plan', agent_policy.DEFAULT_MODE)
        if left:
            self._emit('config', self._config_payload())
        if kind == 'allow_always':
            with self._lock:
                self._always.add(agent_policy.always_key(req))     # правило — лише після того, як відповідь справді прийнято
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

    def _announce(self, items):
        """Закрити картки запитів, на які мост уже відповів скасуванням; чат, що чекав, знову «працює»."""
        for w in items:
            self._emit(w.kind + '.done', {'request': w.key, 'outcome': 'cancelled'})
        self._cas_state('waiting', 'running')

    def _deny_all(self, message, close=False):
        """Відповісти відмовою на ВСІ відкриті запити мосту (скасування, кінець ходу, закриття)."""
        self._announce(self._bridge.cancel_all(agent_policy.deny(message), close=close))

    # ---------- закриття ----------

    def close(self, reason='closed'):
        """Зупинити чат: відповісти на запити, SIGTERM групі, SIGKILL після пільги, прибрати фонові оболонки. Не блокує: зупинка процесу йде в робочому
        потоці, який і повертаємо (`None`, коли процесу не було): кому потрібно дочекатись, робить `.join()`."""
        with self._lock:
            self._closing = True
            self._epoch += 1
            epoch = self._epoch
        stopper = self._stop_process(epoch=epoch) or None      # відкриті запити мосту відхиляє й реєстр закриває вона (секрет, картки, потоки маршруту)
        self._finish_turn('aborted_streaming', cancelled=True, crashed=True)      # хід, що йшов, закінчується скасованим: `on_end` звільняє слот
        if self._cas_state(('closed', 'starting', 'idle', 'running', 'waiting', 'error'), 'closed', guard=lambda: self._epoch == epoch):
            self._emit('closed', {'reason': reason})          # `open` між нашим кроком і цим не перекривається: тоді чат уже не закритий
        return stopper
