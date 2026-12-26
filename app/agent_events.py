"""Події чату для UI (спека A5): нормалізація рядків stream-json, кільцевий буфер із `seq`, кадри SSE. stdlib.

Нормалізатор бере рядки, які `agent_runner.clean_line` уже очистив (`system/init` без плагінів і шляхів, `result` без тексту й `tool_input`), і не
віддає назовні нічого зайвого: base64 і великі виводи ріжуться, команди навичок фільтруються списком дозволених, дані акаунта сюди не доходять.
Невідомий тип рядка не помилка: він лічиться (`unknown`) і ігнорується, щоб нова версія `claude` не клала чат. Відомий тип без поля, яке нам потрібне
(дрейф формату), теж не валить чат: рядок пропускається, лічиться (`drift`), а дизайнер бачить одну картку `protocol` без тексту `claude`. Шляхи в
подіях `tool` — відносно задачі чи з `~` (ні теки домашнього каталогу, ні імені користувача в потік не йдуть). Рядки підагентів (`Task`) у чат не йдуть.
"""
import collections
import itertools
import json
import math
import os
import re
import threading
import time

import agent_policy

RING_MAX = 5000
TAIL_MAX = 300
TEXT_FLUSH_CHARS = 400
TOOLS_MAX = 500
PLAN_MAX = 30
INIT_TOOLS_MAX = 200
COMMANDS_ALLOWED = ('compact', 'context')
#: Ключ підказки до кожної дозволеної команди (B3a): веб перекладає ключ у короткий опис uk/en. Назви команд у веб-коді не пишемо (охоронець `agent-stage-a-scope`), тож зв'язок «назва → опис» живе тут, поруч із переліком.
COMMAND_HINTS = {'compact': 'shrink', 'context': 'usage'}


#: Команда як ПОЧАТОК рядка (`claude` виконує її лише так): назва з дозволеного переліку, далі кінець або пропуск.
COMMAND_RE = re.compile(r'/(%s)(?=\s|$)' % '|'.join(COMMANDS_ALLOWED))


def command_of(text):
    """Назва дозволеної команди, якою починається `text` (вже без крайніх пропусків), або `None`: решта тексту — звичайне повідомлення."""
    m = COMMAND_RE.match(text) if isinstance(text, str) else None
    return m.group(1) if m else None


def _commands(names):
    return [{'name': n, 'description': '', 'hint': COMMAND_HINTS[n]} for n in names if n in COMMANDS_ALLOWED]


def opening_commands():
    """B3a: перелік команд, який меню «/» має ще до першого ходу: уся дозволена трійка з ключами підказок (одне джерело — `COMMANDS_ALLOWED`). Його віддає і маршрут `chats` (новий чат процесу, потоку й кільця не має, тож подія хабу його не донесе), і `tell_commands`."""
    return _commands(COMMANDS_ALLOWED)
#: Виклики, що не мають займати чат: ховаємо під «Деталі» (`fold`).
FOLD_TOOLS = ('ToolSearch',)
#: Теку з пінових скриншотів (запасний шлях промпту) агент читає `Read`-ом: це не робота дизайнера, а подробиця.
SHOTS_DIR = '.dc-local-shots'
#: Ім'я інструмента Claude → вид картки UI (`kind`).
KINDS = {'Read': 'read', 'NotebookRead': 'read', 'LS': 'read', 'Edit': 'edit', 'MultiEdit': 'edit', 'Write': 'edit', 'NotebookEdit': 'edit',
         'Bash': 'execute', 'BashOutput': 'execute', 'KillShell': 'execute', 'Grep': 'search', 'Glob': 'search',
         'WebFetch': 'fetch', 'WebSearch': 'fetch'}
STOPPED_TEXTS = (agent_policy.STOP_MESSAGE, agent_policy.DECLINE_MESSAGE, agent_policy.SKIP_MESSAGE)


def rel(path, task_dir, home=None, homes=None):
    """Шлях відносно задачі; поза нею, але під домашньою текою, — з `~` (подія не знає імені користувача); решта — як є (UI підпише «поза задачею»).
    «У задачі» рахує `agent_policy.inside` за справжніми шляхами, тож і відносний шлях — від справжніх (лексичний `relpath` дав би `../../…`). Домашніх
    тек може бути кілька (шлях як заданий і справжній: тека під симлінком): шлях звіряється з кожною, у лексичному й справжньому вигляді."""
    if not isinstance(path, str):
        return ''
    if agent_policy.inside(path, task_dir):
        return os.path.relpath(os.path.realpath(path), os.path.realpath(task_dir))
    for h in (homes or ({home} if home else ())):
        for p in (os.path.normpath(path), os.path.realpath(path)):
            if os.path.isabs(p) and (p == h or p.startswith(h + os.sep)):
                return '~' + p[len(h):]
    return path


def _roots(task_dir, home):
    """Префікси, що ховаються в тексті подій: `(префікс, що замість нього)`. Довший першим: задача зазвичай лежить у домашній теці, і її шлях має
    стати відносним, а не `~/…/задача/…`."""
    out = []
    for root, short in ((task_dir, ''), (home, '~')):
        if isinstance(root, str) and root not in ('', '.', os.sep):
            for r in {root.rstrip(os.sep), os.path.realpath(root).rstrip(os.sep)}:
                out.append((r, short))
    return sorted(out, key=lambda x: -len(x[0]))


def scrub(text, roots):
    """Абсолютні шляхи в тексті події (`title`, `tail`): у теці задачі — відносно неї, під домашньою текою — з `~`. Префікс стоїть на початку шляху й
    закінчується межею: корінь `<root>/ab` не чіпає ні `<root>/abc`, ні `x<root>/ab`."""
    for root, short in roots:
        head = r'(?:(?<=file://)|(?<=-[A-Za-z])|(?<![\w.~/-]))' + re.escape(root)         # `file:///…` теж шлях (перед коренем `/` схеми); `-I/шлях`, `-o/шлях` — прапорець, склеєний зі шляхом
        text = re.sub(head + '/', (short + '/') if short else '', text)
        text = re.sub(head + r'(?![\w/-]|\.\w)', short or '.', text)
    return text


def _finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


_DROP = object()


def _clean(v):
    """Копія значення з рядка `claude` без нескінченних і `NaN` чисел (Python-розбір JSON їх приймає, а `sse_frame` і журнал — ні): у словнику й списку такі
    значення відкидаються, а голе число дає `_DROP`."""
    if isinstance(v, float) and not math.isfinite(v):
        return _DROP
    if isinstance(v, dict):
        return {k: c for k, x in v.items() if (c := _clean(x)) is not _DROP}
    if isinstance(v, (list, tuple)):
        return [c for x in v if (c := _clean(x)) is not _DROP]
    return v


def _result_text(content):
    """Текст результату інструмента: рядок чи блоки `text` (зображення й решта відкидаються)."""
    if isinstance(content, str):
        return content
    out = []
    for c in content if isinstance(content, list) else ():
        if isinstance(c, dict) and c.get('type') == 'text' and isinstance(c.get('text'), str):
            out.append(c['text'])
    return ''.join(out)


def _tail(txt, roots=()):
    """Хвіст виводу інструмента: без base64 і величезних шматків без пробілів, без абсолютних шляхів, ≤ `TAIL_MAX`. Шляхи ховаються у вікні ширшому за хвіст:
    інакше початок хвоста міг би розрізати шлях, і його кінець (імʼя користувача) витік би."""
    if txt.lstrip().startswith(('data:', '/9j/', 'iVBOR')) or len(txt) > 100_000 and ' ' not in txt[:200]:
        return ''
    return scrub(agent_policy.clean_text(txt[-TAIL_MAX * 4:], 100_000), roots)[-TAIL_MAX:]


def _paths(inp):
    out = []
    for key in ('file_path', 'path', 'notebook_path'):
        v = inp.get(key)
        if isinstance(v, str) and v:
            out.append(v)
    return out[:5]


def _title(name, inp, locs):
    """Підпис картки: що саме робить інструмент, без вмісту файлів."""
    first = locs[0] if locs else ''
    if name in ('Read', 'NotebookRead', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit'):
        return f'{name} {first}'.strip()
    if name == 'Bash':
        return agent_policy.clean_text(str(inp.get('command') or '').strip().splitlines()[0] if str(inp.get('command') or '').strip() else 'Bash', 4000)      # ріжеться до 160 ПІСЛЯ `scrub`: інакше межа розрізала б шлях
    if name in ('Grep', 'Glob'):
        return f'{name} {inp.get("pattern") or ""}'.strip()
    if name == 'WebFetch':
        return f'Fetch {inp.get("url") or ""}'.strip()
    if name == 'WebSearch':
        return f'Search {inp.get("query") or ""}'.strip()
    server, tool = agent_policy.tool_parts(name)
    if server:
        return f'{server}: {tool}'
    return str(name or 'tool')


class Normaliser:
    """Рядок stream-json (і подія чату) → події UI. Текст агента й роздуми збираються шматками (≤ `TEXT_FLUSH_CHARS` чи до іншої події), щоб кільце
    не забивалось сотнями однобуквених подій. `emit(dict)` — куди віддавати; `flush()` — скинути буфер (хід закінчується, таймер)."""

    def __init__(self, emit, task_dir, timer=None, home=None):
        self._emit = emit
        self.home = os.path.normpath(home or os.path.expanduser('~'))        # домашню теку беремо ОДИН раз, а не на кожну подію
        self.homes = {self.home, os.path.realpath(self.home)}                # як задана і справжня (тека під симлінком)
        self._lock = threading.RLock()
        self.set_task_dir(task_dir)
        self._buf = None                    # [тип, id повідомлення, список шматків]
        self._tools = {}
        self.quiet_tools = False             # рядки інструментів без виводу (розмова командної картки)
        self._streamed = {'text': False, 'thought': False}      # дельти цього виду вже показано: повний блок `assistant` не дублюємо
        self._used = None                   # токенів у контексті за останнім повідомленням агента
        self._size = None
        self._model = None                  # модель останнього `init`: з іншою розмір вікна інший
        self._rate = None
        self.unknown = 0                    # рядків невідомого типу (їх ігноровано)
        self.drift = 0                      # рядків відомого типу без потрібного поля (пропущено; одна картка `protocol` на чат)
        self.subagent = 0                   # рядків підагентів (`parent_tool_use_id`): у чат не йдуть
        self._drift_told = False
        self._tools_seen = []               # імена інструментів із `system/init`
        self._cmds_told = False             # перелік команд уже віддано (з відкриття чату чи з `system/init`)
        self._config = None                 # останній `config` чату: рядок init доповнює його переліком інструментів
        self._timer_factory = timer or (lambda fn: _after(0.1, fn))
        self._timer = None

    def set_task_dir(self, task_dir):
        """Теку задачі змінено (задачу перейменовано чи перенесено): шляхи подій рахуються від нової."""
        with self._lock:                        # `feed` іншого потоку не бачить теку без коренів (і навпаки)
            self.task_dir = task_dir
            self._roots = _roots(task_dir, self.home)

    def flush(self):
        """Скинути накопичений текст. Подія йде В ТОМУ Ж замку, що й забір буфера: потік таймера, що забрав буфер, а відправити не встиг, не дасть
        наступній події (інструменту, кінцю ходу) обігнати текст у кільці."""
        with self._lock:
            b, self._buf = self._buf, None
            if self._timer:
                self._timer.cancel()
                self._timer = None
            if b and ''.join(b[2]):
                self._emit({'type': b[0], 'id': b[1], 'text': ''.join(b[2])})

    def _chunk(self, typ, mid, text):
        with self._lock:
            if self._buf and (self._buf[0] != typ or self._buf[1] != mid):
                self.flush()                      # інше повідомлення чи інший вид (текст ↔ роздум): попереднє йде першим
            if self._buf is None:
                self._buf = [typ, mid, []]
                self._timer = self._timer_factory(self.flush)
            self._buf[2].append(text)
            if sum(len(x) for x in self._buf[2]) >= TEXT_FLUSH_CHARS:
                self.flush()

    def feed(self, kind, payload):
        """Подія `sink(kind, payload)` чату → нуль чи більше подій UI."""
        p = payload if isinstance(payload, dict) else {}
        if kind == 'line':
            return self._line(p)
        self.flush()
        if kind in ('state', 'error', 'closed', 'permission', 'ask', 'permission.done', 'ask.done'):
            self._emit(_clean(dict(p, type=kind)))
        elif kind == 'config':
            self._config = _clean({'type': 'config', 'sessionId': p.get('sessionId'), 'model': p.get('model'), 'mode': p.get('mode'), 'effort': p.get('effort'),
                                   **({'autoCompact': p['autoCompact']} if p.get('autoCompact') in ('on', 'off') else {}),
                                   'held': dict(p.get('held') or {}), 'pending': dict(p.get('pending') or {})})
            self._emit_config()
        elif kind == 'turn_end':
            self._turn_end(p)

    def tell_commands(self):
        """B3a: меню «/» не порожнє до першого ходу. Хаб викликає це на відкритті чату (ПІСЛЯ відтворення журналу: кільце з подією не відтворюється, тож раніша подія втратила б історію): дозволений перелік з одного джерела, `COMMANDS_ALLOWED`. Раз на чат; справжній `init` потім замінює перелік перетином і теж ставить позначку."""
        with self._lock:
            if self._cmds_told:
                return False
            self._cmds_told = True
            self._emit({'type': 'commands', 'commands': opening_commands(), 'opening': True})     # `opening`: це не перелік від `init` — клієнт не вважає його остаточним
            return True

    def _emit_config(self):
        self._emit(dict(self._config, held=dict(self._config['held']), pending=dict(self._config['pending']), tools=list(self._tools_seen)))

    def _drifted(self):
        """Рядок відомого типу без поля, яке нам потрібне (нова версія `claude`): його пропущено й пораховано, а дизайнер раз на чат бачить картку
        `protocol` БЕЗ тексту `claude`. Хід триває."""
        self.drift += 1
        if not self._drift_told:
            self._drift_told = True
            self.flush()
            self._emit({'type': 'error', 'kind': 'protocol'})

    def _turn_end(self, p):
        if p.get('cancelled') or p.get('stopReason') == 'aborted_streaming':
            for st in list(self._tools.values()):                # хід зупинено: інструмент без результату показується «зупинено», а не крутиться вічно
                if st['status'] in ('pending', 'in_progress'):
                    st['status'] = 'stopped'
                    self._emit_tool(st, '')
        res = p.get('results')
        if not isinstance(res, (dict, list)):
            res = {}                                              # копію робить `_clean` нижче: джерело (стан пінів у хабі) потім міняється, а подія вже лежить у кільці
        ev = {'type': 'turn', 'phase': 'end', 'stopReason': p.get('stopReason'), 'error': p.get('error'), 'cancelled': bool(p.get('cancelled')),
              'id': p.get('id'), 'state': p.get('state'), 'results': res, 'model': p.get('model')}
        for k in ('usage', 'cost', 'denials', 'contextWindow', 'stamps'):
            if k in p:
                ev[k] = p[k]
        self._emit(_clean(ev))

    # ---------- рядки stream-json ----------

    def _line(self, o):
        t = o.get('type')
        if isinstance(o.get('parent_tool_use_id'), str):
            self.subagent += 1             # нутрощі підагента (`Task`): картка батьківського виклику лишається, а його текст, роздуми й інструменти чат не засмічують
            return
        if t == 'stream_event':
            if not isinstance(o.get('event'), dict):
                return self._drifted()
            self._stream_event(o)
            return
        self.flush()
        if t == 'system' and o.get('subtype') == 'init':
            if not (isinstance(o.get('slash_commands'), list) and isinstance(o.get('tools'), list)):
                return self._drifted()
            model = o.get('model')
            if isinstance(model, str) and model != self._model:
                self._size = None
                self._model = model
            cmds = _commands(o.get('slash_commands') or [])
            self._cmds_told = True
            self._emit({'type': 'commands', 'commands': cmds})
            self._tools_seen = [n for n in o.get('tools') or [] if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n)][:INIT_TOOLS_MAX]
            if self._config is not None:
                self._emit_config()        # `config` чату прийшов ще до цього рядка: повторюємо його вже з переліком інструментів
        elif t == 'system' and o.get('subtype') == 'compact_boundary':
            m = o.get('compact_metadata') if isinstance(o.get('compact_metadata'), dict) else {}
            self._used = None               # старе число тепер брехня: нове принесе наступна відповідь
            ev = {'type': 'compacted'}
            if m.get('trigger') in ('manual', 'auto'):
                ev['trigger'] = m['trigger']
            if isinstance(m.get('pre_tokens'), int) and not isinstance(m.get('pre_tokens'), bool):
                ev['preTokens'] = m['pre_tokens']
            self._emit(ev)
        elif t == 'assistant':
            m = o.get('message')
            if not (isinstance(m, dict) and isinstance(m.get('content'), list)):
                return self._drifted()
            self._assistant(o)
        elif t == 'user':
            if not isinstance(o.get('message'), dict):
                return self._drifted()
            self._user(o)
        elif t == 'result':
            self._result(o)
        elif t == 'rate_limit_event':
            if not isinstance(o.get('rate_limit_info'), dict):
                return self._drifted()
            info = o['rate_limit_info']
            self._rate = {}
            for k, src in (('status', 'status'), ('resetsAt', 'resetsAt'), ('type', 'rateLimitType')):
                c = _clean(info.get(src))
                if c is not _DROP:
                    self._rate[k] = c
            self._emit_usage(None)
        else:
            self.unknown += 1

    def _note_usage(self, usage):
        if isinstance(usage, dict):
            n = [usage.get(k) for k in ('input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens')]
            if all(isinstance(x, int) and not isinstance(x, bool) for x in n if x is not None) and any(x is not None for x in n):
                self._used = sum(x or 0 for x in n) or self._used      # самі нулі — службова відповідь, а не порожній контекст

    def _emit_usage(self, cost):
        ev = {'type': 'usage', 'used': self._used if _finite(self._used) else None, 'size': self._size if _finite(self._size) else None}
        if _finite(cost):
            ev['cost'] = {'amount': cost, 'currency': 'USD'}
        if self._rate:
            ev['rate'] = dict(self._rate)
        self._emit(ev)

    def _stream_event(self, o):
        e = o.get('event') if isinstance(o.get('event'), dict) else {}
        mid = o.get('api_message_id') if isinstance(o.get('api_message_id'), str) else None
        if e.get('type') == 'message_start':
            self._note_usage((e.get('message') or {}).get('usage') if isinstance(e.get('message'), dict) else None)
        elif e.get('type') == 'content_block_delta':
            d = e.get('delta') if isinstance(e.get('delta'), dict) else {}
            if d.get('type') == 'text_delta':
                self._streamed['text'] = True
                if isinstance(d.get('text'), str) and d['text']:
                    self._chunk('text', mid, d['text'])
            elif d.get('type') == 'thinking_delta':
                self._streamed['thought'] = True
                if isinstance(d.get('thinking'), str) and d['thinking']:
                    self._chunk('thought', mid, d['thinking'])

    def _assistant(self, o):
        m = o.get('message') if isinstance(o.get('message'), dict) else {}
        mid = m.get('id') if isinstance(m.get('id'), str) else None
        self._note_usage(m.get('usage'))
        for b in m.get('content') if isinstance(m.get('content'), list) else ():
            if not isinstance(b, dict):
                continue
            if b.get('type') in ('text', 'thinking'):
                kind = 'text' if b['type'] == 'text' else 'thought'
                body = b.get('text') if kind == 'text' else b.get('thinking')
                if self._streamed[kind]:
                    self._streamed[kind] = False             # блок уже показано дельтами
                elif isinstance(body, str) and body:
                    self._emit({'type': kind, 'id': mid, 'text': body})
            elif b.get('type') == 'tool_use':
                self._tool_use(b)

    def _tool_use(self, b):
        tid, name = b.get('id'), b.get('name')
        if not isinstance(tid, str) or not isinstance(name, str):
            return
        inp = b.get('input') if isinstance(b.get('input'), dict) else {}
        if name == 'TodoWrite':
            todos = [{'content': agent_policy.clean_text(str(t.get('content') or t.get('subject') or ''), 200), 'status': None if (st := _clean(t.get('status'))) is _DROP else st}
                     for t in inp.get('todos') or [] if isinstance(t, dict)]
            self._emit({'type': 'plan', 'entries': todos[:PLAN_MAX]})
            return
        if name == agent_policy.QUESTION_TOOL:            # питання дизайнерові показує картка `ask`, не рядок інструмента
            return
        raw = _paths(inp)
        locs = [rel(p, self.task_dir, homes=self.homes) for p in raw]
        st = {'id': tid, 'kind': KINDS.get(name, 'other'), 'title': agent_policy.clean_text(scrub(_title(name, inp, locs), self._roots), 160), 'status': 'in_progress',
              'locations': locs, 'fold': name in FOLD_TOOLS or (name == 'Read' and bool(locs) and all(x.startswith(SHOTS_DIR + os.sep) for x in locs))}
        with self._lock:
            self._tools[tid] = st
            while len(self._tools) > TOOLS_MAX:
                self._tools.pop(next(iter(self._tools)))
        self._emit_tool(st, '')

    def _emit_tool(self, st, tail):
        self._emit({'type': 'tool', 'id': st['id'], 'kind': st['kind'], 'title': st['title'], 'status': st['status'], 'locations': list(st['locations']),
                    'fold': st['fold'], 'tail': '' if self.quiet_tools else tail})

    def _user(self, o):
        m = o.get('message') if isinstance(o.get('message'), dict) else {}
        for b in m.get('content') if isinstance(m.get('content'), list) else ():
            if not isinstance(b, dict) or b.get('type') != 'tool_result':
                continue
            st = self._tools.get(b.get('tool_use_id'))
            if st is None:
                continue
            txt = _result_text(b.get('content'))
            if b.get('is_error'):
                st['status'] = 'stopped' if txt.strip().startswith(STOPPED_TEXTS) else 'failed'     # відмова дизайнера — не помилка інструмента
            else:
                st['status'] = 'completed'
            self._emit_tool(st, _tail(txt, self._roots))

    def _result(self, o):
        mu = o.get('modelUsage') if isinstance(o.get('modelUsage'), dict) else {}
        cw = (mu.get('windows') or {}).get(self._model) or mu.get('contextWindow')      # вікно моделі самого чату: субагент на більшому його не розсуває
        if isinstance(cw, int) and not isinstance(cw, bool):
            self._size = cw
        self._emit_usage(o.get('total_cost_usd'))


def _after(sec, fn):
    t = threading.Timer(sec, fn)
    t.daemon = True
    t.start()
    return t


class Ring:
    """Кільцевий буфер подій чату: `seq` росте без обнулень; `since(n)` — події після `n` чи `None`, коли буфер уже перекрив цей `seq`."""

    def __init__(self, chat, maxlen=RING_MAX, clock=time.time):
        self.chat, self._clock = chat, clock
        self._dq = collections.deque(maxlen=maxlen)
        self._seq = 0
        self.cond = threading.Condition()

    def append(self, ev):
        with self.cond:
            self._seq += 1
            ev = dict(ev, seq=self._seq, t=round(self._clock(), 3), chat=self.chat)
            self._dq.append(ev)
            self.cond.notify_all()
            return ev

    @property
    def head(self):
        return self._dq[0]['seq'] if self._dq else self._seq + 1

    @property
    def last(self):
        return self._seq

    def since(self, after):
        """`list` подій із `seq > after`; `None` — клієнт відстав далі за буфер (треба `reset`)."""
        with self.cond:
            if self._dq and after < self._dq[0]['seq'] - 1:
                return None
            n = self._seq - after                 # `seq` росте на 1, тож хвіст довжини `n` — це й є події після `after`: без проходу по всьому кільцю
            return list(itertools.islice(reversed(self._dq), n))[::-1] if n > 0 else []

    def wait(self, after, timeout):
        with self.cond:
            if self._seq <= after:
                self.cond.wait(timeout)
            return self._seq > after


TYPE_RE = re.compile(r'[a-z][a-z._-]{0,31}')


def sse_frame(ev):
    """Кадр SSE: `id` (= seq), `event` (= тип), `data` (JSON без переносів рядка). Тип і `seq` лягають у заголовки кадру, тож їх вигляд перевіряється
    (перенос рядка в них був би підробкою чужого поля); `NaN`/`Infinity` — не JSON: `ValueError`."""
    t, seq = ev.get('type'), ev.get('seq')
    if not (isinstance(t, str) and TYPE_RE.fullmatch(t)) or not (isinstance(seq, int) and not isinstance(seq, bool)):
        raise ValueError('bad-event')
    return f'id: {ev["seq"]}\nevent: {ev["type"]}\ndata: {json.dumps(ev, ensure_ascii=False, separators=(",", ":"), allow_nan=False)}\n\n'.encode('utf-8')


PING = b': ping\n\n'
