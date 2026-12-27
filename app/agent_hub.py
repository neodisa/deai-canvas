"""Вузол режиму агента: чати, пачки, черга слотів, події, журнал, серцебиття (спека A4, A5, A8, A8a). stdlib.

Hub не знає про HTTP і про serve.py: усе, що йому потрібне від канваса (піни, шляхи, серцебиття, автосинк), дає `host`. Один хід на
задачу; не більше `MAX_LIVE` процесів і ходів на машині — четвертий хід чекає в черзі й стартує сам. Кожен чат — один процес `claude`
(`agent_runner.Chat`); події чату нормалізуються в `agent_events`, пишуться в кільце й у журнал (`agent_journal`).
"""
import collections
import contextlib
import hashlib
import itertools
import json
import os
import re
import queue
import sys
import threading
import time

import agent_batch
import agent_bridge
import agent_cards
import agent_context
import agent_events
import agent_journal
import agent_models
import agent_pictures
import agent_policy
import agent_runner
import agent_store
import agent_stream
import agent_team

MAX_LIVE = 3
IDLE_CLOSE_S = 15 * 60
SILENT_S = 20 * 60
BEAT_S = 60
#: Скільки чекаємо чат, що вже відкривається в іншому потоці (запуск процесу з `--resume`).
OPEN_WAIT_S = 100.0
#: `turn_end` чату йде РАНІШЕ за повернення чату в `idle`: наступний хід того ж чату чекає цього переходу, а не падає на «чат зайнятий».
SETTLE_S = 5.0
STOP_JOIN_S = 12.0              # скільки чекаємо робочий потік зупинки процесу (`Chat.close` не блокує й віддає його)
STOP_ALL_ROUNDS = 3             # «Зупинити й оновити»: скільки разів перечитуємо чергу й ходи, доки вони не стихнуть
DRAIN_S = 3.0                   # скільки чекаємо, поки робочий потік чату розбере прийняті події
PREVIEW_CHARS = 400
WAYS = ('inside', 'outside')
CARDS_MAX = 200                 # карток в одній віддачі


#: Ключ репліки `cards/say`, який робить вікно, і скільки віддач зі словами памʼятаємо, щоб повтор не віддав їх удруге.
SAY_ID_RE = re.compile(r'[A-Za-z0-9_-]{8,64}\Z')
SAID_KEPT = 200
_ANY_WAY = object()                 # `send_cards`: спосіб наперед ніхто не вирішував
SURROGATE_RE = re.compile(r'[\ud800-\udfff]')


def _sound(text):
    """Самотній сурогат (половина знака) не пишеться в UTF-8: на вході його заступає U+FFFD."""
    return SURROGATE_RE.sub('\ufffd', text) if isinstance(text, str) else text

class HubError(Exception):
    def __init__(self, code, detail=''):
        super().__init__(code)
        self.code, self.detail = code, detail


#: Стільки набраного, що ще не дійшло, показує картка; повний текст лишається в домі Deai.
UNSENT_MAX = 280


#: Стільки піна має не бути, щоб розмову його картки прибрати: файл пінів на хвилину може зникнути й сам (git у теці задачі).
GONE_DAYS = 7


class Entry:
    """Чат у памʼяті: процес-обгортка, кільце подій, нормалізатор, відкриті запити до дизайнера."""

    def __init__(self, row, space, task, task_dir, journal):
        self.row, self.space, self.task, self.task_dir = row, space, task, task_dir
        self.id = row['id']
        self.journal = journal
        self.ring = agent_events.Ring(row['id'])
        self.norm = agent_events.Normaliser(self.put, task_dir)
        self.norm.quiet_tools = agent_cards.kind_of(row.get('card')) == 'team'      # вивід інструмента може нести слова команди: у журнал не лягає
        self.chat = None
        self.asks = {}
        self.turn_id = None
        self.cancel_flag = False
        self.heard = None                             # хід картки: скільки відповідей дизайнера розмова почує, коли він буде вдалим
        self.said_before = None                       # хід картки: скільки відповідей агента було в треді на старті; `None` — хід до нього не дійшов
        self.typed = None                             # набране на картці, яке взяв хід, коли вийшов із черги (`_pump`)
        self.started = 0                              # номер старту ходу (`Hub._order`)
        self.step = self.step_shown = None            # крок ходу, що йде, і той, що вже в переліку карток (міняється не частіше разу на секунду)
        self.step_at = 0.0
        self.gone_ticks = 0                           # скільки тіків поспіль піна картки, чий хід іде, нема у файлі
        self.gone_read = 0                            # номер читання команди, яке вже пораховано
        self.answered = None                          # id моделі, що відповіла в цьому ході
        self.last_event = time.monotonic()
        self.silent_told = False
        self.last_error = None                        # останній `error` чату в цьому старті: з нього береться вид помилки ходу, що не стартував
        self.last_text, self.last_mid = '', None      # останній текст агента цього ходу: з нього виходить `preview` чату
        self.q = queue.Queue()                        # події чату від runner-а: черга без межі, її розбирає ЄДИНИЙ робочий потік цього чату
        self._wlock = threading.Lock()                # лише створення потоку й прапорець зупинки; нічого блокуючого під ним
        self._worker = None
        self.stopped = False                          # чат видалено чи хаб вимкнено: нові події відкидаються, потік не стартує
        self.dropped = 0                              # скільки подій відкинуто після зупинки
        self._follow = threading.Lock()               # `_follow_task` одного чату йде по одному: два потоки не збирають два `Chat`
        self._putlock = threading.Lock()              # кільце й журнал пишуться РАЗОМ: порядок журналу збігається з порядком `seq`
        self._replaylock = threading.Lock()           # відтворення журналу в кільце: по одному на чат, читання файлу — поза замком хаба
        self.deleting = False                         # чат видаляється: черга його ходу не призначає
        self.leaving = False                          # чат вибрано на закриття (вільне місце, простій): хід у ньому не стартує, доки закриття не скінчилось

    def put(self, ev):
        """Подія в кільце і (якщо з неї відновлюється розмова) в журнал: усі події чату, і нормалізатора, і самого вузла, йдуть цим одним шляхом.
        Після зупинки журнал не пишеться: інакше пізня подія створила б файл видаленого чату наново."""
        ev = agent_events._clean(ev)                  # `NaN`/`Infinity` не доходять ні до SSE, ні до журналу
        try:
            agent_events.sse_frame(dict(ev, seq=1))   # вигляд події перевіряється ДО кільця: одна зіпсована подія не отруює потік
        except (ValueError, TypeError):
            ev = {'type': 'error', 'kind': 'protocol'}
        if ev.get('type') == 'tool' and self.turn_id is not None and not ev.get('fold'):
            where = ev.get('locations')
            self.step = {'kind': ev.get('kind'), 'title': ev.get('title'), 'where': where[0] if where else None}
        with self._putlock:                           # кільце й журнал — одним кроком: журнал у порядку `seq`
            out = self.ring.append(ev)
            if not self.stopped:
                self.journal.append(self.id, out)
        return out


class Hub:
    def __init__(self, *, home, runtime, host, index, defaults, version='0', clock=time.monotonic, tick_s=5.0, max_live=MAX_LIVE,
                 idle_close_s=IDLE_CLOSE_S, silent_s=SILENT_S, beat_s=BEAT_S, snapshot_s=5.0, grace_s=5.0, journal=None,
                 canvas_port=lambda: 0, interrupt_wait_s=None, bridge_script=None, settle_s=SETTLE_S, drain_s=DRAIN_S, models_of=None):
        self.home, self.runtime, self.host, self.index, self.defaults = home, runtime, host, index, defaults
        self.version, self._clock = version, clock
        self.team = agent_team.Copies(lambda space, task: self.host.read_team(space, task))
        self.max_live, self.idle_close_s, self.silent_s, self.beat_s = max_live, idle_close_s, silent_s, beat_s
        self.snapshot_s, self.grace_s, self.settle_s, self.drain_s = snapshot_s, grace_s, settle_s, drain_s
        self.journal = journal or agent_journal.Journal(home)
        agent_batch.own_stamp()         # одноразовий `ps` (до 5 с) — тут, а не під замком хаба в першому `send`
        self._sweep_run()
        self.canvas_port, self.interrupt_wait_s, self.bridge_script = canvas_port, interrupt_wait_s, bridge_script
        self._lock = threading.RLock()
        self._entries = {}              # chat id → Entry
        self._current = {}              # (space, task) → chat id
        self._order = itertools.count(1)        # порядок стартів ходів і збоїв ліміту
        self._limit_after = 0
        self._wishes = {}               # (простір, задача, картка) → хід, після якого картка піде з дописаним; лише в памʼяті
        self._auto = set()              # ходи, які картка дістала сама (`_go_on`), а не віддачею дизайнера
                                        # Такий хід існує лише заради слів: «↑» зі словами на ньому позначки не знімає, і `drop_note` прибирає його разом з усіма словами.
        self._limit = None             # останній збій ліміту, входу чи оплати: `{reason, resetsAt, at}`; хід, що стартував після нього й вдався, його знімає
        self._queue = []                # [{'turn', 'space', 'task', 'chat', 'at'}], порядок відправлення
        self._say_done, self._say_locks = {}, {}            # `cards/say`: віддачі з `note` (повтор не віддає вдруге) і замок на задачу
        self._pictures = threading.Lock()   # «було» пишеться один раз: два вікна простору не проходять перевірку разом
        self._awaiting = collections.deque(maxlen=8)   # ходи, чиє «було» лягло, а рядка `picture` ще нема: їхній файл чекає на «стало»
        self._reason = {}               # turn id → 'slot' | 'task'
        self._running = {}              # (space, task) → turn id
        self._recovered = set()
        self._reserved = set()          # чати, що зараз відкриваються: слот зарезервовано, поки `open` не повернувся
        self._starters = set()          # потоки `agent-start` і `agent-open`: `shutdown` чекає їх, щоб процес не стартував після вимкнення
        self._on_idle = None
        self._updating = False          # оновлення застосовується: нових ходів і процесів хаб не стартує (`begin_update`/`end_update`)
        self._cv = threading.Condition(self._lock)       # хід закінчився (`stop_task` чекає на це)
        self._stop = threading.Event()
        # Перелік моделей (`agent_models.Models`); `models_of=None` — вузол без нього. Проби нема, поки канвас оновлюється чи вимикається.
        self.models = models_of(home, runtime, paused=lambda: self._updating or self._stop.is_set()) if models_of else None
        self._beat_at = {}
        self._maint = threading.Thread(target=self._loop, args=(tick_s,), name='agent-maint', daemon=True)
        self._maint.start()

    # ---------- сховище пачки ----------

    def store(self, task_dir):
        s = agent_batch.BatchStore(task_dir, ignore=getattr(self.host, 'ensure_ignored', None))
        with self._lock:
            first = task_dir not in self._recovered
            self._recovered.add(task_dir)
        if first:
            cut = [t for t in s.snapshot()['turns'] if t['state'] in agent_batch.LIVE and t.get('card')]
            s.recover()                  # хід, що «біг» до рестарту канваса, не біжить: `failed`, піни назад у пачку
            for t in cut:                # і в рядку розмови картки: інакше там лишився б підсумок попереднього ходу
                row = self.index.get(t.get('chat'))
                if row and row.get('card') == t['card']:
                    with contextlib.suppress(OSError):      # підсумок на картці — як вийде: сховище пачки мусить відкритись
                        self.index.update(row['id'], last={'turn': t['id'], 'result': 'back', 'reason': 'restart', 'words': '', 'at': int(time.time())})
        return s

    # ---------- моделі ----------

    def models_view(self, fresh=False):
        """`{state, list}` для меню моделей; нічого не чекає."""
        return self.models.view(fresh) if self.models else {'state': 'unavailable', 'list': []}

    def _model_ok(self, value, stored):
        """Чи годиться новий вибір моделі з вікна. Відмовляємо лише з готовим переліком; те, що там уже записано, лишається."""
        view = self.models_view()
        if view['state'] != 'ready':
            return True
        return value in agent_models.ALIASES or value == stored or any(value in (m['value'], m['id']) for m in view['list'])

    def level(self, model, effort):
        """Рівень міркування, який можна передати з цією моделлю, чи `None`: перелік відомий (будь-який збережений — за ним же й меню вікна) і такого рівня вона не має. Переліку нема, моделі в ньому
        нема чи вона рівнів не називає — як вибрано."""
        view = self.models_view()
        if not effort or not view['list']:
            return effort
        entry = next((m for m in view['list'] if (model or 'default') in (m['value'], m['id'])), None)
        return None if entry and entry['efforts'] is not None and effort not in entry['efforts'] else effort

    def _task_dir(self, space, task):
        d = self.host.task_dir(space, task)
        if not d:
            raise HubError('not-found')
        return d

    def context_of(self, space):
        """Пакунок контексту простору (D2) чи `None`; вузол без джерела контексту — `None`."""
        src = getattr(self.host, 'context', None)
        return src(space) if src else None

    def context_view(self, space, task, chat_id=''):
        """Дані чипа «Контекст»: те, що на диску (вузол), плюс що з цього знає розмова. `pending` — розмова ще не чула того, що є
        зараз: дістане з наступним ходом. Диск читається один раз на запит."""
        src = getattr(self.host, 'context_panel', None)
        if not src:
            return {'has': False}
        try:
            found = self.context_of(space)
            data = src(space, found)
        except Exception:  # noqa: BLE001 — не прочитався: це видно в чипі, а не мовчання
            return {'has': True, 'unread': True, 'way': self.way(space), 'pending': False}
        if not data.get('has'):
            return {'has': False}
        out = dict(data, way=self.way(space), pending=False)
        if not chat_id:
            return out
        chat = self._chat_of(self._entry(space, task, chat_id))
        st, ctx = chat.context_state(), chat.launch_context(found)
        if ctx is agent_runner.UNKNOWN:
            return out
        now = ctx['sig'] if ctx else ''
        stale = st['used'] is not None and st['used'] != now      # `None` — живого процесу нема (чи не відомо, з чим він)
        out['pending'] = stale if st['busy'] else stale or bool(st['started'] and st['told'] != now)
        if ctx:
            out['cut'] = ctx['cut']
        return out

    def hooks_off(self, space):
        """Хуки `claude` у агентах цього простору вимкнено? (A1: `--settings '{"disableAllHooks":true}'`; A5, спека A3a: вибір дизайнера «Вимкнені» / «Усі»).
        Питається щоразу, коли стартує процес чату (`Chat` кличе `Deps.hooks_off`). Лише відповідь `False` від мосту канваса лишає хуки; нема джерела
        (`host` без `hooks_off`), збій читання чи будь-яке інше значення — вимкнено: це безпечний бік."""
        src = getattr(self.host, 'hooks_off', None)
        try:
            return True if src is None else src(space) is not False
        except Exception:  # noqa: BLE001 — запасне значення безпечне: хуки вимкнено
            return True

    # ---------- чати ----------

    def _entry(self, space, task, chat_id):
        """Запис чату в памʼяті. Файлова система (`chats.json`, тека задачі) читається ПОЗА замком хаба: повільний диск одного чату не гальмує решту.
        Два потоки можуть зібрати по запису; у словник потрапляє перший (`setdefault`), обидва отримують його."""
        with self._lock:
            e = self._entries.get(chat_id)
        if e is None:
            row = self.index.get(chat_id)
            if row is None or row['space'] != space or row['task'] != task:
                raise HubError('no-chat')
            fresh = Entry(row, space, task, self._task_dir(space, task), self.journal)        # файлова система — поза замком хаба
            with self._lock:
                e = self._entries.setdefault(chat_id, fresh)
        if e.space != space or e.task != task:            # чат ЧУЖОЇ задачі не відкривається через адресу цієї, навіть коли він уже в памʼяті
            raise HubError('no-chat')
        return e

    def _sweep_run(self):
        """Файли `agent/run/*.mcp.json` (конфіг MCP із секретом мосту) лишає канвас, що впав: їхні секрети вже мертві, а файли — ні. Чистимо на старті."""
        run = os.path.join(self.home, 'agent', 'run')
        try:
            names = os.listdir(run)
        except OSError:
            return
        for name in names:
            if name.endswith('.mcp.json'):
                try:
                    os.remove(os.path.join(run, name))
                except OSError:
                    pass

    @staticmethod
    def _joined(t, timeout=STOP_JOIN_S):
        """`Chat.open()` і `Chat.close()` не блокують і віддають робочий потік (або `None`): хто мусить дочекатись, `join` робить тут."""
        if t is not None and hasattr(t, 'join'):
            t.join(timeout)
            if t.is_alive():
                print('agent: a worker thread did not finish in time', file=sys.stderr)       # без шляхів і секретів: лише факт

    def _close(self, chat, reason):
        self._joined(chat.close(reason))

    def _chat_of(self, e):
        """Єдиний `Chat` запису. Створення під замком: два потоки (старт ходу й міст дозволів) не мають зробити по екземпляру — секрет мосту й процес
        жили б у різних, і чесний запит моста дістав би 403."""
        with self._lock:
            return self._chat_of_locked(e)

    def _chat_of_locked(self, e):
        if e.chat is None:
            row = self.index.get(e.id) or e.row
            spec = agent_runner.ChatSpec(chat_id=e.id, space=e.space, task=e.task, task_dir=e.task_dir, session_id=row.get('sessionId'),
                                         mode=row.get('mode') or agent_policy.DEFAULT_MODE, model=row.get('model'), effort=row.get('effort'),
                                         autoCompact=row.get('autoCompact') or 'on', always=tuple(row.get('always') or ()), ctx=row.get('ctx') or '', items=row.get('items'),
                                         team=agent_cards.kind_of(row.get('card')) == 'team')
            extra = {k: v for k, v in (('interrupt_wait_s', self.interrupt_wait_s), ('bridge_script', self.bridge_script)) if v is not None}
            deps = agent_runner.Deps(home=self.home, launch_argv=self.runtime.launch_argv, claude_path=self.runtime.claude_path,
                                     mcp_servers=lambda: self.host.mcp_servers(e.space), system_prompt=lambda: self.host.system_prompt(e.space, e.task, **({'team': True} if agent_cards.kind_of(e.row.get('card')) == 'team' else {})),
                                     canvas_port=self.canvas_port, hooks_off=lambda: self.hooks_off(e.space), context=lambda: self.context_of(e.space),
                                     version=self.version, snapshot_s=self.snapshot_s, level=self.level,
                                     row=lambda: self.index.row(e.id), write=lambda key, value: self._write_choice(e.id, key, value),
                                     swap=lambda key, was, value: self.index.swap(e.id, key, was, value),
                                     grace_s=self.grace_s, **extra)
            e.chat = agent_runner.Chat(spec, deps, lambda kind, payload: self._sink(e, kind, payload))
        return e.chat

    def _write_choice(self, chat_id, key, value):
        if self.index.update(chat_id, **{key: value}) is None:       # «ок» без рядка було б неправдою
            raise HubError('no-chat')

    @staticmethod
    @contextlib.contextmanager
    def _saving_rows():
        """Запис рядків, без якого віддача не відбувається: дизайнер бачить відмову, а набране лишається в полі."""
        try:
            yield
        except agent_store.Unreadable:
            raise HubError('cards-unreadable')
        except OSError:
            raise HubError('cards-unwritable')

    def chats(self, space, task):
        out = []
        with self._lock:
            queued = {q['chat'] for q in self._queue}
        for row in self.index.list(space, task):
            out.append(self._chat_row(space, task, row, queued))
        return out

    def card_chat(self, space, task, card):
        """Рядок розмови картки, такий самий, як у `chats`; `None` — картку ще не віддавали."""
        self._task_dir(space, task)
        if not agent_cards.pin_of(card):
            raise HubError('bad-card')
        row = self.index.cards(space, task).get(card)
        if row is None:
            return None
        with self._lock:
            queued = {q['chat'] for q in self._queue}
        out = self._chat_row(space, task, row, queued)
        out.pop('typed', None)                      # назовні — лише те, чого не несе жоден хід, як у переліку
        live = self._by_pin(*self._turns_now(space, task, self.store(self._task_dir(space, task))))[0]
        out.update(self._waiting_words(space, task, card, row, live.get(card)))
        return out

    def _chat_row(self, space, task, row, queued):
        e = self._entries.get(row['id'])
        live = e.chat.state if e and e.chat else 'closed'
        # `busy`: історія розмов каже «Працює» й не дає видалити (та сама умова, за якою `delete_chat` відмовляє)
        busy = 'running' if e and (e.turn_id is not None or live in ('running', 'waiting')) else 'queued' if row['id'] in queued else None
        # `pending`: відкриті запити (ті самі картки, що йшли подіями): перезавантажена вкладка відновлює їх звідси
        return dict(self._shown(e, row), answered=agent_models.answered(row.get('answered')), busy=busy, live=live, current=self._current.get((space, task)) == row['id'], always=agent_policy.always_summary(row.get('always')), pending=e.chat.pending() if e and e.chat else [])

    def _shown(self, e, row):
        """Рядок чату, яким його бачить вікно: режим і рівень — з якими піде хід (`agent_runner.effective`), `held` — `{mode?, model?, effort?}`,
        з чим ще не запущено хід, що йде."""
        will = agent_runner.effective(row, agent_cards.kind_of(row.get('card')) == 'team', self.level)
        held = e.chat.held if e and e.chat else {}
        return dict(row, mode=will['mode'], effort=will['effort'], held={k: v for k, v in held.items() if k != 'autoCompact'})

    def new_chat_options(self):
        """З чим піде нова розмова: `{mode, model, effort}`; `model` і `effort` — `None`, коли вирішує `claude`."""
        d = self.defaults.get()
        prov = d['providers'].get('claude', {})
        return {'mode': d['mode'], 'model': prov.get('model'), 'effort': prov.get('effort')}

    def _new_row(self, space, task, card=None):
        auto = self.defaults.get()['providers'].get('claude', {}).get('autoCompact')
        with self._saving_rows():
            return self.index.create(space, task, 'claude', auto_compact=auto, card=card, **self.new_chat_options())

    def new_chat(self, space, task):
        self._task_dir(space, task)
        row = self._new_row(space, task)
        with self._lock:
            self._current[(space, task)] = row['id']
        return self._shown(self._entry(space, task, row['id']), row)

    def current_chat(self, space, task):
        with self._lock:
            cid = self._current.get((space, task))
        if cid and self.index.get(cid):
            return cid
        rows = self.index.list(space, task)
        return rows[0]['id'] if rows else None

    def open_chat(self, space, task, chat_id):
        """Зробити чат поточним; закритий з історією — підняти з `--resume` у фоні (історія вже в кільці: з журналу)."""
        e = self._entry(space, task, chat_id)
        if not e.row.get('card'):                     # розмова картки відкривається, але поточною не стає: набране не йде в неї
            with self._lock:
                self._current[(space, task)] = chat_id
        chat = self._chat_of(e)
        self._replay(e)
        e.norm.tell_commands()                        # B3a: перелік команд для меню «/» — після `_replay` (кільце з подією не відтворюється)
        if chat.state in ('closed', 'error') and chat.spec.session_id and not self._stop.is_set():
            self._spawn(self._reopen, (e,), 'agent-open')
        return self._shown(e, self.index.get(e.id) or e.row)

    def _spawn(self, target, args, name):
        """Потік запуску процесу: його знає хаб (`_starters`), тож `shutdown` дочекається його, а не залишить процес після вимкнення."""
        def run():
            try:
                target(*args)
            finally:
                with self._lock:
                    self._starters.discard(threading.current_thread())
        t = threading.Thread(target=run, name=name, daemon=True)
        with self._lock:                     # разом: `shutdown` чекає лише потоки, що вже стартували, — інший `join` відхиляє
            t.start()
            self._starters.add(t)

    def _halted(self, e):
        return self._stop.is_set() or e.stopped or self._updating

    def _reopen(self, e):
        try:
            if self._halted(e):
                raise HubError('cancelled')
            self._follow_task(e)
            self._open(e)
        except HubError:
            pass
        except Exception:  # noqa: BLE001 — збій відкриття не лишає чат у «starting»
            self._unstick(e.chat)

    def _follow_task(self, e):
        """Задачу перейменували чи перенесли, поки чат жив (спека A8a: «чат відкривається в новій теці»): теку беремо в канваса ЗАНОВО, поза замком
        хаба (файлова система). Теки вже нема — `HubError('task-missing')`. Інакше процес чату зупиняється звичайним обмеженим шляхом, запис і
        нормалізатор переходять на нову теку, а `Chat` збирається наново (нова тека + збережена сесія): наступне відкриття піде з `--resume`."""
        with e._follow:                            # по одному на чат: другий потік побачить уже нову теку й нічого не зробить
            d = self.host.task_dir(e.space, e.task)
            if not d:
                raise HubError('task-missing')
            if d == e.task_dir:
                return
            if e.chat is not None:
                self._close(e.chat, 'task-moved')
            with self._lock:
                e.task_dir = d
                e.norm.set_task_dir(d)
                e.chat = None                      # `_chat_of` збере новий `ChatSpec` із новою текою

    def _close_unfinished_turn(self, e, saved):
        """Канвас упав посеред ходу: останній `turn` журналу — початок без кінця. Дописуємо інструменти, що не отримали результату, як «зупинені», і
        кінець `failed` (`error: process`) — це збігається зі `store.recover`, що вже перевів хід пачки в `failed`. І в журнал теж, щоб наступне
        відтворення збіглося. → дописані події (у порядку журналу)."""
        turns = [ev for ev in saved if ev.get('type') == 'turn']
        if not turns or turns[-1].get('phase') != 'start':
            return []
        tools = {}
        for ev in saved:
            if ev.get('type') == 'tool' and isinstance(ev.get('id'), str):
                tools[ev['id']] = ev               # останній стан кожного виклику
        extra = [dict(ev, status='stopped', tail='') for ev in tools.values() if ev.get('status') == 'in_progress']
        extra.append({'type': 'turn', 'phase': 'end', 'id': turns[-1].get('id'), 'stopReason': 'error', 'error': 'process', 'cancelled': False,
                      'state': 'failed', 'results': {}})
        for ev in extra:
            self.journal.append(e.id, ev)
        return extra

    def _replay(self, e):
        """Історія чату — З ЖУРНАЛУ канваса (транскрипти `claude` ми не читаємо): коли кільце порожнє (чат відкривають уперше після рестарту), у нього
        йде `history reload` і збережені події з позначкою `replay`. UI скидає показане й приймає їх заново. Кільце, де вже є події, не чіпається."""
        with e._replaylock:                           # файл журналу читається поза замком хаба: повільний диск одного чату не гальмує решту
            if e.ring.last:
                return
            saved = self.journal.replay(e.id)
            if not saved:
                return
            with e._putlock:
                if e.ring.last:                       # поки читали файл, у кільце вже лягли живі події: історія їх не перебиває
                    return
                extra = self._close_unfinished_turn(e, saved)
                e.ring.append({'type': 'history', 'phase': 'reload'})
                for ev in saved + extra:
                    e.ring.append(dict(ev, replay=True))

    def _open(self, e):
        """Слот під процес чату (резервується) і його відкриття (`claude --resume`, коли є сесія). Історія вже в кільці (`_replay`). Чат, що вже
        відкривається в іншому потоці (`_reopen` з історії), чекаємо, а не закриваємо як «невдалий»."""
        if self._halted(e):
            raise HubError('cancelled')
        chat = self._chat_of(e)
        if chat.state in ('closed', 'error'):
            self._make_room(e)
            try:
                self._replay(e)
                e.norm.tell_commands()                       # B3a: після `_replay`, див. `open_chat`
                if self._halted(e):                          # вимкнення чи видалення, поки чекали місце: процес уже не стартує
                    raise HubError('cancelled')
                self._joined(chat.open(), OPEN_WAIT_S)       # слот зарезервовано, доки процес не запущено (чи не провалився)
            finally:
                with self._lock:
                    self._reserved.discard(e.id)
        end = time.monotonic() + OPEN_WAIT_S
        while chat.state == 'starting' and time.monotonic() < end and not e.cancel_flag and not self._stop.is_set():
            time.sleep(0.02)

    def close_chat(self, space, task, chat_id):
        e = self._entry(space, task, chat_id)
        if e.chat and e.chat.state in ('running', 'waiting'):
            raise HubError('busy')
        if e.chat:
            self._close(e.chat, 'closed')

    def delete_chat(self, space, task, chat_id, card_too=False):
        e = self._entry(space, task, chat_id)
        if e.row.get('card') and not card_too:           # історія картки: у переліку розмов її нема, і маршрут чатів її не чіпає
            raise HubError('card-chat')
        chat = self._chat_of(e)
        with self._lock:                                               # перевірка й позначка — одним кроком із `_pump`: хід не призначається чату, що видаляється
            if chat.state in ('running', 'waiting') or e.turn_id is not None or any(q['chat'] == chat_id for q in self._queue):
                raise HubError('busy')                                 # хід призначено чи чекає в черзі: видалення зараз лишило б слот зайнятим чи запустило б процес мертвого чату
            e.deleting = True
        try:
            task_dir = self._task_dir(space, task)                     # один раз: тека, що зникне далі, не лишає розмову ні живою, ні видаленою
            turns = {ev.get('id') for ev in self.journal.replay(chat_id) if ev.get('type') == 'turn'}      # до видалення журналу: лише він знає ходи розмови
            self.store(task_dir).forget_chat(chat_id)                  # тексти й елементи її ходів не лишаються у файлі пачки; спершу вони, бо збій тут лишає розмову цілою
        except Exception:
            e.deleting = False
            raise
        self._close(chat, 'deleted')
        self._stop_worker(e)                                           # черга подій дорозібрана ДО видалення журналу: інакше він з'явиться знову
        agent_pictures.drop(task_dir, turns)
        self.index.delete(chat_id)
        self.journal.delete(chat_id)                                   # журнал і журнал stderr процесу — наші; транскрипт `claude` не наш і лишається
        for name in (f'agent-{chat_id}.log', f'agent-{chat_id}.log.1'):
            try:
                os.remove(os.path.join(self.home, 'logs', name))
            except OSError:
                pass
        with self._lock:
            self._entries.pop(chat_id, None)
            if self._current.get((space, task)) == chat_id:
                self._current.pop((space, task), None)

    def forget_task(self, space, task):
        """Задачу знищено назавжди: її чати, розмови карток і їхні журнали зникають — нова з тим самим іменем чужого не покаже."""
        with self._lock:
            gone = [e for e in self._entries.values() if (e.space, e.task) == (space, task)]
            for e in gone:
                e.deleting = True
        for e in gone:                                     # процеси вже зупинив `stop_task` перед кошиком
            self._stop_worker(e)
        forget_task_files(self.home, self.index, self.journal, space, task)
        with self._lock:
            for e in gone:
                self._entries.pop(e.id, None)

    def _live(self):
        return [e for e in self._entries.values() if e.chat and e.chat.state not in ('closed', 'error')]

    def _make_room(self, e):
        """Місце під процес чату `e`: слот РЕЗЕРВУЄТЬСЯ під замком (до кінця `open`), тож два одночасні відкриття не перевищать `max_live`.
        Найстаріший ПРОСТОЮЧИЙ чат без призначеного ходу закривається першим; усе зайнято ходами — `HubError('limit')`."""
        victim = None
        with self._lock:
            live = {x.id for x in self._live() if not x.leaving}
            if e.id in live or e.id in self._reserved:
                return
            if len(live | self._reserved) >= self.max_live:
                idle = sorted((x for x in self._live() if x.chat.state == 'idle' and x.turn_id is None
                               and x.id not in self._reserved and not x.leaving),
                              key=lambda x: (not x.row.get('card'), x.chat.last_active))      # спершу простої розмови карток, чат дизайнера — останнім
                if not idle:
                    raise HubError('limit')
                victim = idle[0]
                victim.leaving = True                    # під замком: `_pump` не призначає ходу чату, який закривається
            self._reserved.add(e.id)
        if victim is not None:
            try:
                self._close(victim.chat, 'idle')
            finally:
                victim.leaving = False
                self._pump()                             # хід, що чекав цього чату, стартує тепер

    # ---------- події ----------

    def ring(self, space, task, chat_id):
        return self._entry(space, task, chat_id).ring

    def config_now(self, space, task, chat_id):
        """Налаштування чату на зараз тією ж формою, що подія `config`; чату вже нема — `None`. Потік віддає це замість минулих подій."""
        try:
            e = self._entry(space, task, chat_id)
        except HubError:
            return None
        if e.chat is not None:
            return e.chat.config_now()
        row = self.index.get(e.id) or e.row
        shown = self._shown(e, row)
        return {'sessionId': row.get('sessionId'), 'mode': shown['mode'], 'model': row.get('model'), 'effort': shown['effort'],
                'autoCompact': row.get('autoCompact') or 'on', 'held': {}, 'pending': {}}

    def stopped(self):
        """Hub зупинено (вимкнення канваса): довгі читачі потоку SSE закінчуються самі."""
        return self._stop.is_set()

    def _remember(self, e):
        """Id сесії `claude` і правила «Завжди для цього» — у індекс чатів (`chats.json`): без id чат після рестарту не відкрити з `--resume`, без
        правил — дизайнера питали б знову те, що він уже дозволив."""
        if e.chat is None:
            return
        def keep(key, value):
            self.index.update(e.id, **{key: value})
            e.row[key] = value                # памʼятаємо лише записане: запис, що не вдався, повторить наступна подія
        sess = e.chat.spec.session_id
        if sess and e.row.get('sessionId') != sess:
            keep('sessionId', sess)
        spec = e.chat.spec                    # що розмові сказано: підпис вибору й правил і сказане про кожен пункт
        if spec.ctx != (e.row.get('ctx') or ''):
            keep('ctx', spec.ctx)
        if spec.items != e.row.get('items'):
            keep('items', spec.items)
        always = e.chat.always()
        if always != sorted(e.row.get('always') or []):
            keep('always', always)

    def _sink(self, e, kind, payload):
        """Приймач подій `Chat`. Runner викликає його ПІД своїм реентерабельним замком подій (`open`, `run_turn`, зміни стану, обробник виходу), тож він
        нічого не робить, крім кладення в НЕОБМЕЖЕНУ чергу: ні запису на диск, ні мережі, ні очікування іншого потоку чату. Решту (кільце, журнал,
        індекс, серцебиття, синк кінця ходу) робить робочий потік чату по черзі: порядок подій зберігається, а повільний синк одного чату не гальмує
        інші."""
        e.last_event = self._clock()                  # правило «мовчить» бачить подію одразу
        e.silent_told = False
        with e._wlock:
            if e.stopped:                             # чат видалено чи хаб вимкнено: пізня подія не будить потік і нічого не пише
                e.dropped += 1
                if kind == 'turn_end':                # але кінець ходу, що ніхто не обробить, не лишає слот зайнятим (без `_finish` і синку)
                    threading.Thread(target=self._release_dropped, args=(e,), name='agent-release', daemon=True).start()
                return
            e.q.put((kind, payload))
            if e._worker is None or not e._worker.is_alive():
                e._worker = threading.Thread(target=self._work, args=(e,), name='agent-events-' + e.id, daemon=True)
                e._worker.start()

    def _work(self, e):
        while True:
            item = e.q.get()
            try:
                if item is None:
                    return
                self._sink_now(e, *item)
            except Exception:  # noqa: BLE001 — одна зламана подія не зупиняє решту
                pass
            finally:
                e.q.task_done()

    def _drained(self, e, timeout=None):
        """Усі події, прийняті ДО цього виклику, оброблено (читач `last_error`, кільця чи журналу не випереджає їх)."""
        end = time.monotonic() + (self.drain_s if timeout is None else timeout)
        while e.q.unfinished_tasks and time.monotonic() < end:
            time.sleep(0.005)
        return not e.q.unfinished_tasks

    def _stop_worker(self, e, budget=STOP_JOIN_S):
        """Чат зупиняється остаточно (видалення, вимкнення хабу): подальші події відкидаються, робочий потік дорозбирає прийняте (маркер стоїть у черзі
        ПІСЛЯ нього) і закінчується; чекаємо його не довше `budget`. Пізня подія тоді не стартує потік наново й не пише журнал чату, якого вже нема."""
        with e._wlock:
            e.stopped = True
            worker = e._worker
            if worker is not None and worker.is_alive():
                e.q.put(None)                          # потоку, якого нема (чат без подій чи вже зупинений), маркер ні до чого: він лишився б у черзі навічно
        if worker is not None:
            worker.join(budget)
            if worker.is_alive():
                print('agent: the events worker of a chat did not stop in time', file=sys.stderr)

    def _sink_now(self, e, kind, payload):
        e.last_event = max(e.last_event, self._clock())
        if kind == 'error':
            e.last_error = payload if isinstance(payload, dict) else None
        try:
            self._remember(e)
        except Exception:  # noqa: BLE001 — збій запису індексу не губить подію
            pass
        if kind in ('turn_end', 'closed', 'error') or (kind == 'state' and payload.get('state') == 'error'):
            e.asks.clear()               # картки, що вже нікому відповідати (хід скінчився, чат закрито чи впав), не висять у «Запитах» навічно
        if kind == 'turn_end':
            self._end_turn(e, payload)
            return
        if kind == 'state':
            self._beat_for_state(e, payload.get('state'))
        elif kind in ('permission', 'ask'):
            e.asks[payload['request']] = {'type': kind, 'title': payload.get('target') or payload.get('message') or ''}
        elif kind in ('permission.done', 'ask.done'):
            e.asks.pop(payload.get('request'), None)
        elif kind == 'line':
            self._note_line(e, payload)
        e.norm.feed(kind, payload)

    @staticmethod
    def _note_line(e, line):
        """Останній текст агента цього ходу (з нього — `preview` чату): повні блоки `text` рядків `assistant`. І хто відповів: модель з останнього
        такого рядка не від підагента (`<synthetic>` — не id)."""
        if line.get('type') != 'assistant' or not isinstance(line.get('message'), dict):
            return
        model = line['message'].get('model')
        if not line.get('parent_tool_use_id') and isinstance(model, str) and agent_stream.VALUE_RE.fullmatch(model):
            e.answered = model
        for b in line['message'].get('content') or []:
            if isinstance(b, dict) and b.get('type') == 'text' and isinstance(b.get('text'), str):
                mid = line['message'].get('id')
                if mid != e.last_mid:
                    e.last_mid, e.last_text = mid, ''
                e.last_text = (e.last_text + b['text'])[:PREVIEW_CHARS]

    def _end_turn(self, e, payload):
        """Кінець ходу. Слот звільняється ЗАВЖДИ: збій запису результату (диск, `store.finish`) чи подачі події не лишає `busy()` вічно
        одиничкою (оновлення без кінця чекало б) і не залишає чергу без `_pump`."""
        tid = e.turn_id                       # хід, що закінчується: `_release` не чіпає новішого ходу цього чату
        try:
            try:
                payload = self._finish(e, payload)
            except Exception:  # noqa: BLE001 — результат не записано: хід показується невдалим, піни лишаються як були; рестарт доведе `recover`
                payload = dict(payload, stopReason='error', error='process', cancelled=False, state='failed', results={},
                               id=payload.get('id') or e.turn_id)
            try:
                if e.last_text:
                    self.index.update(e.id, preview=e.last_text)
            except Exception:  # noqa: BLE001
                pass
            e.norm.feed('turn_end', payload)
        finally:
            self._release(e.space, e.task, e, tid)
            with self._lock:
                due = [k for k, w in self._wishes.items() if w['turn'] == tid]      # не `done` уже забув `_release`
            for key in due:
                self._spawn(self._go_on, (key,), 'agent-next')

    def _beat_for_state(self, e, state):
        status = {'running': 'in_progress', 'waiting': 'waiting', 'error': 'blocked'}.get(state)
        if status:
            self._beat(e, status)

    def _beat(self, e, status):
        try:
            self.host.beat(e.space, e.task, status, (e.chat.spec.session_id if e.chat else '') or '')
        except Exception:  # noqa: BLE001 — серцебиття не валить чат
            pass

    # ---------- картинки ходу (C2) ----------

    def _stamps(self, e):
        """Відбитки вмісту всіх ітерацій задачі — на старті й у кінці ходу: вікно порівнює з ними документ, який знімає. Хост без них — ходи без картинок."""
        try:
            read = getattr(self.host, 'stamps', None)
            return dict(read(e.space, e.task)) if read else {}
        except Exception:  # noqa: BLE001 — без відбитків картки нема, хід іде
            return {}

    @staticmethod
    def _picture_meta(meta):
        """Перевірені поля знімка від вікна: `None`, коли хоч одне не того вигляду."""
        num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and 0 <= v < 1e12
        if not isinstance(meta, dict):
            return None
        box = meta.get('box')
        if not (isinstance(box, dict) and all(num(box.get(k)) for k in ('x', 'y', 'w', 'h'))):
            return None
        if not all(isinstance(meta.get(k), str) and len(meta[k]) <= 80 for k in ('it', 'page', 'theme')):
            return None
        if not (num(meta.get('width')) and num(meta.get('before')) and num(meta.get('after'))):
            return None
        pins = meta.get('pins')
        count = lambda v: v if isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= 1000 else 0
        selector = meta.get('selector')
        return {'it': meta['it'], 'page': meta['page'], 'theme': meta['theme'], 'width': meta['width'], 'before': meta['before'], 'after': meta['after'],
                'pins': count(pins),
                'box': {k: box[k] for k in ('x', 'y', 'w', 'h')},
                'selector': selector if isinstance(selector, str) and len(selector) <= 500 else '',
                **{k: meta[k] if isinstance(meta.get(k), str) and len(meta[k]) <= 500 else '' for k in ('state', 'hash')}}

    def _pending(self, task_dir):
        """Ходи, чиє «стало» ще попереду: ті, що йдуть чи чекають у черзі, і останній закінчений хід кожної розмови (вікно віддає «стало» вже після кінця)."""
        last = {t.get('chat'): t['id'] for t in self.store(task_dir).snapshot()['turns'] if t['state'] not in agent_batch.LIVE}
        with self._lock:
            return {q['turn'] for q in self._queue} | {e.turn_id for e in self._entries.values() if e.turn_id} | set(last.values()) | set(self._awaiting)

    def _card_pairs(self, space, task):
        """Ходи, чиї пари зараз стоять на картках задачі: їх прибирання чату не чіпає."""
        return {r['picture']['turn'] for r in self.index.cards(space, task).values() if 'picture' in r}

    @staticmethod
    def _add_picture(card, row, mark, task_dir):
        """Пара на картці, доки обидва файли є й її хід — остання зміна піна; інакше — чому її не буде (`pictureOff`), а коли ще може прийти чи вікно не
        змогло — ні того, ні того."""
        pair, said = row.get('picture'), row.get('pictureOff')
        stale = said in ('chat', 'outside')            # після пари пін міняли з чату чи зовнішній агент
        if pair and not stale and all(os.path.isfile(agent_pictures.path(task_dir, pair[k]) or '') for k in ('before', 'after')):
            card['picture'] = pair
            return
        off = 'outside' if mark else 'chat' if not stale and card.get('via') == 'chat' else said
        if off:
            card['pictureOff'] = off

    def _card_pair(self, chat_id, turn, said):
        """Пара з події `picture` — на картку, коли її хід ще той, чия пара там стане, і її там ще нема. → чи записано."""
        with self._lock:                  # нова віддача йде під тим самим замком: пізнє «стало» старого ходу не вернеться на картку
            row = self.index.get(chat_id) or {}
            if row.get('shot') != turn or 'picture' in row:
                return False
            self.index.update(chat_id, picture={k: said.get(k) for k in ('turn', 'before', 'after', 'it', 'page', 'box', 'selector', 'state', 'hash')})
            return True

    def turn_stamps(self, space, task, chat_id, turn):
        """Відбитки ходу з журналу розмови: вікно знає, коли хід почався й скінчився, навіть коли ця розмова не на екрані.
        `end: None` — хід ще йде. `HubError`: `no-chat`, `bad-request`, `not-found` — ходу вже нема в пачці (знятий із черги в іншому вікні)."""
        self._entry(space, task, chat_id)
        if not (isinstance(turn, str) and agent_pictures.TURN_RE.fullmatch(turn)):
            raise HubError('bad-request')
        row = self.store(self._task_dir(space, task)).get(turn)
        if not row:
            raise HubError('not-found')
        # Розмова ходу — та, що в пачці ЗАРАЗ: повідомлення з іншого вікна переносить хід, а це вікно памʼятає свою.
        said = {ev.get('phase'): ev.get('stamps') or {} for ev in self.journal.replay(row['chat']) if ev.get('type') == 'turn' and ev.get('id') == turn}
        return {'start': said.get('start'), 'end': said.get('end')}

    def picture(self, space, task, chat_id, turn, side, data_url, meta=None):
        """Картинка ходу від вікна, що його відправило. `before` лише зберігається; `after` разом із переліком полів стає рядком розмови `picture`,
        коли відбитки «було» і «стало» збігаються з тими, що записано на старті й у кінці ходу. `HubError`: `no-chat`, `not-found`, `bad-request`,
        `too-large`, `stale` (пара неправдива: картки не буде)."""
        e = self._entry(space, task, chat_id)
        if not (isinstance(turn, str) and agent_pictures.TURN_RE.fullmatch(turn)) or side not in ('before', 'after'):
            raise HubError('bad-request')
        task_dir = self._task_dir(space, task)
        try:
            raw = agent_pictures.decode(data_url)
            if e.deleting:
                raise HubError('no-chat')
            before = f'chg-{turn}-b.jpg'
            if side == 'before':
                row = self.store(task_dir).get(turn)
                if not row or row.get('chat') != chat_id:
                    raise HubError('not-found')
                # «Було» пишеться один раз: лишається те, що лягло першим, бо «стало» того вікна зроблене саме під нього. Хід із рядком `picture` нового теж
                # не бере. Кінець ходу не перешкода: короткий хід закінчується раніше, ніж «було» доходить, а що знято до правок, доводять відбитки
                # (`got['before'] != start` нижче).
                with self._pictures:
                    if os.path.isfile(agent_pictures.path(task_dir, before) or '') \
                            or any(ev.get('type') == 'picture' and ev.get('turn') == turn for ev in self.journal.replay(chat_id)):
                        raise HubError('stale')
                    agent_pictures.save(task_dir, before, raw)
                with self._lock:
                    self._awaiting.append(turn)
                agent_pictures.prune(task_dir, pending=self._pending(task_dir), kept=self._card_pairs(space, task))
                return {'stored': True}
            got = self._picture_meta(meta)
            if got is None:
                raise HubError('bad-request')
            row = self.store(task_dir).get(turn)
            if not row:
                raise HubError('not-found')
            e = self._entry(space, task, row['chat'])      # картка лягає в розмову, де хід тепер (`turn_stamps`)
            if e.deleting:
                raise HubError('no-chat')
            with self._pictures:
                saved = self.journal.replay(e.id)
                done = next((ev for ev in saved if ev.get('type') == 'picture' and ev.get('turn') == turn), None)
                if done is None:
                    said = {ev.get('phase'): ev.get('stamps') or {} for ev in saved if ev.get('type') == 'turn' and ev.get('id') == turn}
                    start, end = said.get('start', {}).get(got['it']), said.get('end', {}).get(got['it'])
                    held = agent_pictures.path(task_dir, before)
                    if held is None or not os.path.isfile(held):
                        raise HubError('not-found')
                    if start is None or end is None or start == end or got['before'] != start or got['after'] != end:
                        raise HubError('stale')
                    after = f'chg-{turn}-a0.jpg'
                    agent_pictures.save(task_dir, after, raw)
                    self._replay(e)                               # порожнє кільце: спершу історія, інакше цей рядок лишив би чат без неї
                    # Скільки пінів у ходу, знає сервер, а не вікно: злити в один хід могли з двох вікон.
                    said = {'type': 'picture', 'task': task, 'turn': turn, 'it': got['it'], 'page': got['page'], 'before': before, 'after': after,
                            'pins': got['pins'], 'total': len(row.get('pins') or []), 'box': got['box'], 'selector': got['selector'],
                            'state': got['state'], 'hash': got['hash']}
                    e.put(said)
            # Один рядок `picture` на хід: відповідь, що загубилась дорогою, другої картки не дає. Але пара, яку тоді не вдалося записати в рядок
            # розмови картки, повтором туди лягає — з того, що вже записано в розмові.
            placed = bool(row.get('card')) and self._card_pair(e.id, turn, done or said)
            if done is not None and not placed:
                raise HubError('stale')
            with self._lock:
                while turn in self._awaiting:
                    self._awaiting.remove(turn)
            agent_pictures.prune(task_dir, pending=self._pending(task_dir), kept=self._card_pairs(space, task))
            return {'stored': True}
        except ValueError as ex:
            raise HubError(str(ex) if str(ex) in ('bad-request', 'too-large') else 'bad-request')

    # ---------- відправка ----------

    def send(self, space, task, text='', chat_id=None, context=None, screen=None):
        """Відправити пачку й текст. → хід (стан `queued` чи `running`). `HubError`: `runtime-not-ready`, `empty`, `no-chat`, `limit`."""
        if self._updating:                            # оновлення застосовується: нова відправка не стартує процес, дизайнер бачить причину
            raise HubError('updating')
        task_dir = self._task_dir(space, task)
        store = self.store(task_dir)
        snap = store.snapshot()
        try:
            elements = agent_context.parse(context)             # до всього: відмова не заводить чату й не чіпає пачки
        except agent_context.ContextError as err:
            raise HubError(err.code)
        if not snap['pending'] and not (text or '').strip() and not self._mergeable(snap):
            raise HubError('empty')
        if not self.runtime.snapshot()['ready']:
            raise HubError('runtime-not-ready')
        chat_id = chat_id or self.current_chat(space, task) or self.new_chat(space, task)['id']
        e = self._entry(space, task, chat_id)
        if e.row.get('card'):
            raise HubError('card-chat')
        pins = self.host.read_pins(space, task)
        looked = store.looked()                                        # `ps` — не під замком вузла
        with self._lock:
            if e.deleting or self._entries.get(chat_id) is not e:      # розмову саме видаляють (чи вже видалили): під тим самим замком, що й черга
                raise HubError('no-chat')
            self._current[(space, task)] = chat_id
            # Хід, який `_pump` уже віддав `_start`, для ІНШОГО чату запечатаний: у сховищі він ще `queued` (поки процес стартує), але зливати в нього
            # відправку з чату B не можна — її текст пішов би в процес чату A. `sealed` рахуємо й `store.queue` кличемо під ОДНИМ замком хаба, щоб
            # `_pump` не встиг віддати хід між ними. Порядок замків завжди хаб → сховище: сховище (`agent_batch`) не знає про хаб і ніколи
            # не бере його замок, тож зворотного порядку немає.
            # Ціна: `queue` пише файл пачки (fsync) під замком хаба; `ps` штампа процесу під замок не потрапляє — `own_stamp()` прогрівається в `__init__`.
            sealed = self._sealed(space, task, chat_id)
            snap = store.snapshot()
            if not snap['pending'] and not (text or '').strip() and not self._mergeable(snap, sealed):
                raise HubError('empty')            # порожня відправка з іншого чату не зливається в запечатаний хід і не робить привидного
            try:
                extra = {'context': elements} if elements else {}          # чи це команда, вирішує сховище по тексту, який піде; команда елементів не бере
                seen = agent_context.screen(screen)
                if seen:
                    extra['screen'] = seen
                turn = looked.queue(chat_id, text, sealed, pins=pins, **extra)
            except agent_context.ContextError as err:           # злитий перелік понад межу: черга й пачка лишаються, як були
                raise HubError(err.code)
            if not any(q['turn'] == turn['id'] for q in self._queue) and turn['id'] not in self._running.values():
                self._queue.append({'turn': turn['id'], 'space': space, 'task': task, 'chat': chat_id, 'at': self._clock()})
        self._pump()
        return store.get(turn['id'])

    @staticmethod
    def _mergeable(snap, sealed=()):
        """Чи є хід черги, у який зіллється відправка без тексту й пінів: той самий вибір, що в `BatchStore.queue` (далі картки не заглядаємо)."""
        for t in reversed(snap['turns']):
            if t['state'] != 'queued':
                continue
            if t.get('card'):
                return False
            if t['id'] not in sealed:
                return not t.get('command')
        return False

    # ---------- картки ----------

    def _card_entries(self, space, task, keys):
        """Розмова кожної картки: своя, одна на картку; нема — заводиться. → `{ключ: Entry}`."""
        auto = self.defaults.get()['providers'].get('claude', {}).get('autoCompact')
        options = dict(self.new_chat_options(), auto_compact=auto)
        return {k: self._entry(space, task, self.index.card_row(space, task, k, 'claude', **options)['id']) for k in dict.fromkeys(keys)}

    def _task_always(self, space, task, pins=None):
        """«Завжди для цього» задачі для розмов карток: те, що дано в будь-якій із них, зі своїх рядків індексу й живих чатів. Список — у домі Deai, не в
        теці задачі (туди пише агент); у чат дизайнера й з нього не переходить. Дають лише розмови пінів, що зараз є у файлі задачі (відкриті чи
        закриті): нова задача з тим самим іменем чужих дозволів не успадковує; файл, що не прочитався, не позичає нічого."""
        names = set()
        if pins is None:
            pins = self.host.read_pins_checked(space, task)
        here = {f'local:{p.get("id")}' for p in pins or () if isinstance(p, dict)}
        for key, row in self.index.cards(space, task).items():   # чат пише свій список у рядок з кожною подією: попередній хід задачі вже записав
            if key in here:
                names.update(row.get('always') or ())
        return names

    def _noted(self, space, task):
        """`{ключ: (id чату, позначка)}` карток, які колись прибрали з черги. Читається ДО віддачі: позначку, що зʼявиться після, вона не зітре."""
        return {key: (row['id'], row['note']) for key, row in self.index.cards(space, task).items() if row.get('note')}

    def _clear_notes(self, noted, keys):
        """Картки віддано наново: причина, з якою їх колись прибрали з черги, більше не про них. Віддача вже відбулась: незаписане прибирання її не валить."""
        with contextlib.suppress(OSError):
            self.index.clear_notes(dict(noted[k] for k in keys if k in noted))

    def _forget_session(self, e):
        """`claude` розмови картки вже не має: наступний хід починає нову розмову, а не падає так само щоразу."""
        if e.chat is not None:
            e.chat.spec.session_id = None
        e.row['sessionId'], e.row['seen'], e.row['recap'] = None, 0, True
        self.index.update(e.id, sessionId=None, seen=0, recap=True)

    def _said(self, e, turn_id, carried=()):
        """Що в розмові вже казали, з журналу: слова дизайнера й тексти агента (шматки одного повідомлення — разом). `carried` — те, що цей хід
        і так несе: такі повідомлення дизайнера прибрано цілими, щоб агент не читав їх двічі; окремих рядків не викидаємо."""
        going = {agent_policy.clean_text(x, agent_batch.USER_TEXT_MAX) for x in carried}
        out, last = [], None
        for ev in self.journal.replay(e.id):
            kind, text = ev.get('type'), ev.get('text')
            if kind not in ('user', 'text') or not isinstance(text, str) or not text.strip() or (kind == 'user' and ev.get('turn') == turn_id):
                continue
            if kind == 'text' and last is not None and ev.get('id') == last:
                out[-1] = ('agent', out[-1][1] + text)
                continue
            if kind == 'user':
                parts = ev.get('parts') or [text]
                text = '\n'.join(p for p in parts if agent_policy.clean_text(p, agent_batch.USER_TEXT_MAX) not in going)
                if not text.strip():
                    continue
            out.append(('designer' if kind == 'user' else 'agent', text))
            last = ev.get('id') if kind == 'text' else None
        return out

    def _same_way(self, space, stored):
        """Записаний спосіб перевіряється ще раз під замком вузла, яким `set_way` його й пише: перемикання між перевіркою й віддачею не лишає
        картку не там. Середовище тут не питають: проба рантайму під замком спинила б увесь вузол."""
        if self.host.get_way(space) != stored:
            raise HubError('way-changed')

    def send_cards(self, space, task, cards, mode='', model='', effort='', note='', as_of=_ANY_WAY, modes=None):
        """Віддати картки, у порядку переліку. Або всі, або жодна: невідомий ключ, піна нема чи він закритий — нічого не віддано. «Тут» — по ходу
        на кожну; «Зовні» — ходів нема, картки позначені відданими й чекають, доки їх візьме агент дизайнера. Картка, що вже чекає чи в роботі,
        пропускається. `note` — слова, набрані на картці (рівно одна картка, «Тут»): лишаються в її розмові, у тред не пишуться.
        `modes` (також порожній `{}`) означає віддачу з переліку: режим кожної картки — суворіший із `mode`, `modes[картка]` і того, що зараз у
        рядку її власної розмови; це тримає сервер. Без `modes` — віддача з відкритої картки, вирішує її кнопка.
        Пін уже в живому ході — слова лишаються (`_keep_words`), картка не в `skipped`.
        → `{'turns', 'handed', 'skipped': {ключ: причина}, 'kept': {ключ: 'joined'|'next'}}`. `HubError`: `updating`, `bad-card`, `no-card`, `bad-config`, `runtime-not-ready`,
        `no-chat`, `pins-unreadable`, `cards-unreadable`, `cards-unwritable`, `way-changed`, `note-too-long`, а в командної картки (вона віддається
        лише сама й лише «Тут») — `team-one-at-a-time`, `team-outside`, `team-unavailable`."""
        if self._updating:
            raise HubError('updating')
        task_dir = self._task_dir(space, task)
        if not (isinstance(cards, list) and 0 < len(cards) <= CARDS_MAX and all(agent_cards.kind_of(k) for k in cards)):
            raise HubError('bad-card')
        team = any(agent_cards.kind_of(k) == 'team' for k in cards)
        if team and len(cards) != 1:                        # «Віддати всі» командних не бере: тут це тримає сервер, а не лише вікно
            raise HubError('team-one-at-a-time')
        if note and len(cards) != 1:
            raise HubError('bad-request')
        note = _sound(note)
        options = self._asked_options(mode, model, effort)
        self._check_modes(cards, modes)
        stored = self.host.get_way(space)
        if as_of is not _ANY_WAY and stored != as_of:            # `say` вирішив за тим способом і вже писав: вікно мусить перечитати
            raise HubError('way-changed')
        if team and self._way_of(stored) == 'outside':
            raise HubError('team-outside')
        pins = self._pins_of(space, task, cards)
        noted = self._noted(space, task)
        if self._way_of(stored) == 'outside':
            return self._hand_outside(space, task, task_dir, cards, pins, stored, noted, note)
        if options.get('model'):                            # у кожній із розмов; картці без розмови — те, з чим піде нова
            rows, new = self.index.cards(space, task), self.new_chat_options()['model']
            if not all(self._model_ok(options['model'], rows[k].get('model') if k in rows else new) for k in cards):
                raise HubError('bad-config')
        return self._queue_here(space, task, task_dir, cards, pins, stored, noted, options, note, modes=modes)

    @staticmethod
    def _check_modes(cards, modes):
        """`modes` віддачі з переліку: нема їх чи `{картка з cards: режим}`."""
        if modes is not None and not (isinstance(modes, dict) and all(k in cards and isinstance(v, str) and v in agent_policy.MODE_VALUES for k, v in modes.items())):
            raise HubError('bad-config')

    def say(self, space, task, card, text, say_id, author='', mode='', model='', effort='', modes=None):
        """Слова дизайнера картці — одна операція: записати репліку в нитку (на питання агента й усе в «Зовні»), відкрити закритий коментар і віддати
        картку; інакше слова йдуть з карткою (`note`). Спершу все, в чому можна відмовити без запису. `say_id` — ключ репліки: повтор удруге не пише.
        `modes` — те саме, що в `send_cards`: названо (хоч `{}`) — слова з рядка переліку, режим не стає вільнішим за рядок картки.
        Командна картка — рівно `send_cards` із `note`. → відповідь `send_cards` і `said`: `reply` | `note`. Понад відмови `send_cards` —
        `bad-request` і `pin-unsaved` (файл пінів не записався: нічого не віддано)."""
        if self._updating:
            raise HubError('updating')
        task_dir = self._task_dir(space, task)
        if not agent_cards.pin_of(card):
            raise HubError('bad-card')
        if not (SAY_ID_RE.fullmatch(say_id or '') and isinstance(text, str) and text.strip()):
            raise HubError('bad-request')
        if len(text) > agent_batch.USER_TEXT_MAX:
            raise HubError('note-too-long')
        self._check_modes([card], modes)
        text, author = _sound(text), _sound(author)
        with self._say_locks.setdefault((space, task, card), threading.Lock()):     # на картку: за чужим читанням командних ніхто не чекає
            done = self._say_done.get((space, task, card, say_id))         # картку вже взято з цими словами: повтор (загублена відповідь) удруге її не віддає
            if done is not None:
                if done[0] != text:
                    raise HubError('bad-request')
                return done[1]
            if agent_cards.kind_of(card) == 'team':
                return self._said_once(space, task, card, say_id, text, dict(self.send_cards(space, task, [card], mode, model, effort, text, modes=modes), said='note'))
            options = self._asked_options(mode, model, effort)
            stored = self.host.get_way(space)
            outside = self._way_of(stored) == 'outside'
            pins = self.host.read_pins_checked(space, task)
            if pins is None:
                raise HubError('pins-unreadable')
            pin = next((p for p in pins if isinstance(p, dict) and p.get('id') == agent_cards.pin_of(card)), None)
            if pin is None:
                raise HubError('no-card', card)
            if outside and agent_cards.read(task_dir) is None:          # віддача впала б уже після запису
                raise HubError('cards-unreadable')
            rows = self.index.cards(space, task)
            if not outside:
                if not self.runtime.snapshot()['ready']:
                    raise HubError('runtime-not-ready')
                if options.get('model') and not self._model_ok(options['model'], rows[card].get('model') if card in rows else self.new_chat_options()['model']):
                    raise HubError('bad-config')
            written = next((r for r in (pin.get('replies') if isinstance(pin.get('replies'), list) else ()) if isinstance(r, dict) and r.get('id') == say_id), None)
            if written is not None and written.get('text') != text:
                raise HubError('bad-request')
            there = written is not None
            reply = there or outside or self._asks_reply(space, task, card, pin, rows)
            if not reply:
                self._room_for_note(space, task, [card], text)
            # репліка вже в нитці — пишеться лише відкриття: коментар могли закрити, доки віддача не вдалась
            self._write_say(space, task, agent_cards.pin_of(card), say_id if reply and not there else None, text, author)
            out = self.send_cards(space, task, [card], mode, model, effort, '' if reply else text, as_of=stored, modes=modes)
            if there:                                   # репліка вже в нитці, а картка в черзі чи в роботі: слова дійшли, це не відмова
                out = dict(out, skipped={k: v for k, v in out['skipped'].items() if k != card})
            return self._said_once(space, task, card, say_id, text, dict(out, said='reply' if reply else 'note'))

    def _said_once(self, space, task, card, say_id, text, out):
        """Запамʼятати відповідь, у якій картку справді взято (хід, віддача чи `kept`): відмову повтор мусить спитати наново."""
        if card not in (out.get('skipped') or {}):
            with self._lock:                                       # замки `say` — на картку, памʼять — спільна
                self._say_done[(space, task, card, say_id)] = (text, out)
                while len(self._say_done) > SAID_KEPT:
                    self._say_done.pop(next(iter(self._say_done)))
        return out

    def _asks_reply(self, space, task, card, pin, rows):
        """Чи стан картки — «агент питає в нитці» (`waiting`, `on: reply`)."""
        store = self.store(self._task_dir(space, task))
        marks = {h['card']: h for h in store.handed(polled=True)}
        turns, queued, running, reasons, on_air = self._turns_now(space, task, store)
        live, ended = self._by_pin(turns, queued, running, reasons, on_air)
        view = self._card_of('local', pin, rows, marks, live, ended) or {}
        return view.get('state') == 'waiting' and view.get('on') == 'reply'

    def _write_say(self, space, task, pin_id, say_id, text, author):
        """Репліка (коли є `say_id`) і відкриття закритого коментаря — одним записом; поля — як їх ставить шар коментарів."""
        def change(data):
            pin = next((p for p in data if isinstance(p, dict) and p.get('id') == pin_id), None)
            if pin is None:
                raise HubError('no-card', f'local:{pin_id}')
            changed = False
            if say_id:
                if not isinstance(pin.get('replies'), list):
                    pin['replies'] = []
                pin['replies'].append({'id': say_id, 'author': agent_batch.one(author, 80) or 'owner', 'text': text, 'ts': time.strftime('%d.%m.%Y %H:%M')})
                changed = True
            if agent_batch.is_resolved(pin):
                pin.update(status='open', resolvedV=None, resolveReason=None)
                if isinstance(pin.get('meta'), dict):
                    pin['meta'].pop('resolvedAt', None)
                pin.pop('resolvedAt', None)
                changed = True
            return changed
        try:
            self.host.edit_pins(space, task, change)
        except ValueError:
            raise HubError('pins-unreadable')
        except OSError:
            raise HubError('pin-unsaved')

    @staticmethod
    def _asked_options(mode, model, effort):
        """Названі при віддачі режим, модель і зусилля; хибне значення — `bad-config`."""
        options = {}
        for key, value in (('mode', mode), ('model', model), ('effort', effort)):
            if not value:
                continue
            if not (value in agent_policy.MODE_VALUES if key == 'mode' else agent_stream.VALUE_RE.fullmatch(value)):
                raise HubError('bad-config')
            options[key] = value
        return options

    def _pins_of(self, space, task, cards):
        """Відкриті піни задачі, серед яких є всі названі картки."""
        read = self._turn_pins(space, task, cards[0])
        if read is None:                                    # «не прочитали» — не те, що «такої картки нема»
            raise HubError('team-unavailable' if agent_cards.kind_of(cards[0]) == 'team' else 'pins-unreadable')
        found = {p.get('id'): p for p in read if isinstance(p, dict) and not agent_batch.is_resolved(p)}
        missing = [k for k in cards if agent_cards.pin_of(k) not in found]
        if missing:
            raise HubError('no-card', missing[0])
        return list(found.values())

    def _turn_pins(self, space, task, card):
        """Піни, з яких іде хід картки `card`: локальні — з файла задачі, командні — свіжим читанням сховища (мережа: не під замком хаба).
        `None` — не знаємо: не прочитано, коментарів у просторі нема, або читання неповне й картки в ньому не видно."""
        if agent_cards.kind_of(card) != 'team':
            return self.host.read_pins_checked(space, task)
        got = self.team.read(space, task)
        if got is None or got == 'off':
            return None
        pins, complete = got
        return pins if complete or any(p.get('id') == agent_cards.pin_of(card) for p in pins if isinstance(p, dict)) else None

    def _hand_outside(self, space, task, task_dir, cards, pins, stored, noted, note):
        if note:                                        # зовнішній агент читає тред піна, а не цей запит
            raise HubError('bad-request')
        looked = self.store(task_dir).looked()
        with self._lock:
            self._same_way(space, stored)
            handed, skipped = self._cards_step(lambda: looked.hand(cards, pins))
            rows = self.index.cards(space, task)
            with contextlib.suppress(OSError):     # позначки вже лягли: віддача відбулась, а рядок розмови — як вийде
                self.index.handed_cards({rows[k]['id']: (None, None) for k in handed if k in rows})
        self._clear_notes(noted, handed)
        return {'turns': [], 'handed': handed, 'skipped': skipped, 'kept': {}}

    def _starts_now(self, key):
        """Чи стартує хід, поставлений у чергу цієї миті: у задачі нічого не йде й не чекає, а слот є й після тих, хто чекає лише слота.
        Викликати під `_lock`. Картинку дістає лише такий хід: вікно мусить зняти «було» до перших правок."""
        waiting = {(q['space'], q['task']) for q in self._queue}
        return (not self._updating and key not in self._running and key not in waiting
                and len(self._running) + len(waiting - set(self._running)) < self.max_live)

    def _room_for_note(self, space, task, cards, note):
        if note:                            # набране не ріжеться ніколи: не вміщується разом із тим, що ще чекає, — відмова, доки нічого не записано
            kept = (self.index.cards(space, task).get(cards[0]) or {}).get('typed') or []
            if len('\n'.join(kept + [note])) > agent_store.TYPED_MAX:
                raise HubError('note-too-long')

    def _queue_here(self, space, task, task_dir, cards, pins, stored, noted, options, note, only_if=None, modes=None):
        if not self.runtime.snapshot()['ready']:
            raise HubError('runtime-not-ready')
        self._room_for_note(space, task, cards, note)
        store = self.store(task_dir)
        had = set() if modes is None else set(self.index.cards(space, task))     # чиї розмови вже були: заведена зараз свого режиму не має
        with self._saving_rows():
            entries = self._card_entries(space, task, cards)
        looked = store.looked()
        if 'model' in options:                                  # названа модель без рівня — рівень типовий для неї, а не скопійований з іншої
            options = {'effort': None, **options}
        choices = {e.id: {**options, **({'mode': agent_policy.strictest(options.get('mode'), modes[k])} if modes and k in modes else {})}
                   for k, e in entries.items()}
        new = None if modes is None else self.new_chat_options()['mode']
        listed = None if modes is None else {e.id: None if k in had else new for k, e in entries.items()}
        choices = {i: c for i, c in choices.items() if c}      # і тим, що вже в черзі чи в роботі: перемагає останній вибір
        with self._lock:
            if any(e.deleting or self._entries.get(e.id) is not e for e in entries.values()):
                raise HubError('no-chat')
            self._same_way(space, stored)
            self._room_for_note(space, task, cards, note)      # ще раз під замком: поки картки готували, друге вікно могло дописати
            if only_if and not only_if():
                return None
            free = self._starts_now((space, task))             # до черги: після неї в задачі вже є хід
            was = store.snapshot()['turns']                    # до черги: зайнятий пін є в одному з них, навіть коли його хід кінчиться цієї миті
            undo, later = [], {}

            def rows_first(turns):
                """Рядки розмов — ДО черги: збій `chats.json` не лишає в файлі пачки хід, про який не знає жодна черга."""
                for i, t in enumerate(turns):
                    t['picture'] = free and not i and not self._entries[t['chat']].leaving
                with self._saving_rows():
                    undo.append(self.index.handed_cards({t['chat']: (t['id'], None if t['picture'] else 'queued') for t in turns}, choices,
                                                        # слова — на рядок розмови в домі Deai: знятий, спинений чи збійний хід і рестарт їх не гублять
                                                        words={t['chat']: note for t in turns} if note else None, listed=listed, later=later))

            try:
                turns, skipped = looked.queue_cards({k: e.id for k, e in entries.items()}, cards, pins, first=rows_first)
            except Exception:
                for step in undo:
                    with contextlib.suppress(OSError):
                        step()
                raise
            if later:
                self._loosen(looked, turns, later, undo)
            busy = bool(note) and skipped.get(cards[0]) == 'busy'
            if (choices or busy) and not turns:
                with self._saving_rows():               # вибір і слова картці в роботі — одним записом
                    self.index.handed_cards({}, choices, words={entries[cards[0]].id: note} if busy else None, listed=listed)
            self._queue += [{'turn': t['id'], 'space': space, 'task': task, 'chat': t['chat'], 'at': self._clock()} for t in turns]
            kept = {}
            if busy:
                del skipped[cards[0]]
                kept[cards[0]] = self._keep_words((space, task, cards[0]), was)
            if only_if:
                self._auto.update(t['id'] for t in turns)
            elif not note:                                     # «↑» на картці, що чекає: тепер це хід дизайнера
                self._auto.difference_update(t['id'] for t in was if t.get('card') in skipped)
        for e in entries.values():                  # поза замком хаба (зупинка простого процесу триває): живий чат дізнається про вибір одразу
            if choices.get(e.id) and e.chat is not None:
                self._replay(e)
                e.chat.refresh()
        self._clear_notes(noted, [t['card'] for t in turns])
        self._pump()
        return {'turns': turns, 'handed': [], 'skipped': skipped, 'kept': kept}

    def _loosen(self, store, turns, later, undo):
        """Вільніший вибраний режим — лише коли черга вже на диску. Не записався — віддачу знято цілком; не знімається й черга — ходи лишаються
        з тим суворішим режимом, що в рядку. Під замком хаба, до того як черга дійде до `_pump`."""
        try:
            self.index.loosen(later)
        except OSError as e:
            try:
                store.unqueue({t['id'] for t in turns})
            except OSError:
                return
            for step in undo:
                with contextlib.suppress(OSError):
                    step()
            with self._saving_rows():
                raise e

    def _keep_words(self, key, turns):
        """Що буде зі словами картці, чий пін уже в живому ході (самі слова вже в рядку). Її власний хід, що ще в черзі, понесе їх сам (`joined`); інакше
        вони лишаються, а картка піде з ними після цього ходу (`next`). Під замком хаба — тим самим, під яким `_pump` знімає хід із черги."""
        card, pin, team = key[2], agent_cards.pin_of(key[2]), agent_cards.kind_of(key[2]) == 'team'
        turn = next(t for t in turns if t['state'] in agent_batch.LIVE                # id командного коментаря й локального піна можуть збігтись
                    and (t.get('card') == card if team else agent_cards.kind_of(t.get('card')) != 'team' and pin in t['pins']))
        if turn.get('card') and any(q['turn'] == turn['id'] for q in self._queue):
            return 'joined'
        self._wishes[key] = {'turn': turn['id'], 'done': False}
        return 'next'

    def _carried(self, chat_id):
        """Скільки перших записів `typed` несе хід, що йде."""
        e = self._entries.get(chat_id)
        return len(e.typed or ()) if e is not None and e.turn_id is not None else 0

    def drop_note(self, space, task, card):
        """Забрати назад слова картки, яких не несе жоден хід; без слів намір піти з ними нічого не почне (`_go_on`). Хід, який картка дістала
        сама заради них і який ще в черзі, знімається з ними. → `{'dropped': bool}`."""
        if not agent_cards.pin_of(card):
            raise HubError('bad-card')
        store = self.store(self._task_dir(space, task))
        with self._lock:
            row = self.index.cards(space, task).get(card) or {}
            kept = row.get('typed') or []
            n = self._carried(row['id']) if kept else 0
            if len(kept) > n:
                self.index.update(row['id'], typed=kept[:n])
                if any(q['chat'] == row['id'] and q['turn'] in self._auto for q in self._queue):
                    self._cards_step(lambda: store.cancel_card(card))
                    self._forget_queued(space, task, store)
            return {'dropped': len(kept) > n}

    def _go_on(self, key):
        """Хід, після якого картка мала піти з дописаним, скінчився: поставити її в чергу — раз. Не вийшло — слова чекають наступної «↑»."""
        space, task, card = key
        wish = self._wishes.get(key)

        def still():                    # під замком хаба: тим часом могли забрати слова, спинити чи почати оновлення
            return (self._wishes.get(key) is wish and not (self._updating or self.limit_now())
                    and bool((self.index.cards(space, task).get(card) or {}).get('typed')))

        try:
            stored = self.host.get_way(space)
            if wish and self._way_of(stored) != 'outside':
                self._queue_here(space, task, self._task_dir(space, task), [card], self._pins_of(space, task, [card]), stored,
                                 self._noted(space, task), {}, '', only_if=still)
        except (HubError, OSError):
            pass
        finally:
            with self._lock:
                if self._wishes.get(key) is wish:
                    self._wishes.pop(key, None)

    def _forget_wishes(self, drop):
        """Прибрати наміри, для яких `drop(ключ, намір)` — правда. Під замком хаба."""
        for key in [k for k, w in self._wishes.items() if drop(k, w)]:
            del self._wishes[key]

    @staticmethod
    def _cards_step(step):
        try:
            return step()
        except agent_cards.Unreadable:
            raise HubError('cards-unreadable')
        except agent_cards.NotWritten:
            raise HubError('cards-unwritable')

    def cancel_card(self, space, task, card=None):
        """Зняти картку `card` (`None` — усі картки задачі): хід із черги прибрати; хід, що йде, — скасувати, і лише коли він цієї картки.
        → ключі, яких це торкнулось."""
        if card is not None and not agent_cards.pin_of(card):
            raise HubError('bad-card')
        store = self.store(self._task_dir(space, task))
        with self._lock:                  # увесь крок під замком хаба: поки він триває, наступний хід не призначається, тож «Стоп» не влучить у чужий
            rid = self._running.get((space, task))
            row = store.get(rid) if rid else None
            self._forget_wishes(lambda k, w: k[:2] == (space, task) and card in (None, k[2]))
            out = store.cancel_card(card, {rid} if rid else ())
            self._forget_queued(space, task, store)
            mine = row is not None and bool(row.get('card')) and card in (None, row['card'])
            if mine and self.cancel(space, task):
                out.append(row['card'])
        try:                                  # спершу ходи, позначки — вже потім і без відмови: «Стоп» не залежить від файла карток
            back = store.take_back(card)
        except OSError:
            back = []
        return list(dict.fromkeys(back + out))

    def _forget_queued(self, space, task, store):
        """Черга хаба — лише ходи, що й досі чекають у сховищі. Кличеться під замком хаба."""
        waiting = {t['id'] for t in store.snapshot()['turns'] if t['state'] == 'queued'}
        for q in [q for q in self._queue if (q['space'], q['task']) == (space, task) and q['turn'] not in waiting]:
            self._queue.remove(q)
            self._reason.pop(q['turn'], None)

    def _sealed(self, space, task, chat_id):
        """Запечатані для чату `chat_id` ходи задачі: хід у черзі, написаний в іншій розмові (текст лишається там, де його набрали), і хід, що вже
        в `_running`, коли його чат — інший або власника вже нема (чат видаляють чи зупинено: `_pump` не поставив `turn_id`, а хід однаково
        приречений). Кличеться під замком хаба."""
        sealed = {q['turn'] for q in self._queue if (q['space'], q['task']) == (space, task) and q['chat'] != chat_id}
        rid = self._running.get((space, task))
        if rid is None:
            return sealed
        owner = next((x for x in self._entries.values() if x.turn_id == rid and x.space == space and x.task == task), None)
        if owner is None or owner.id != chat_id:
            sealed.add(rid)
        return sealed

    def _pump(self):
        if self._stop.is_set():                       # хаб вимкнено: черга нових процесів не запускає
            return
        started = []
        with self._lock:
            if self._updating:                        # оновлення застосовується: черга лишається, її підніме `end_update`
                return
            for item in list(self._queue):
                key = (item['space'], item['task'])
                if key in self._running:
                    self._reason[item['turn']] = 'task'
                elif len(self._running) >= self.max_live:
                    self._reason[item['turn']] = 'slot'
                else:
                    e = self._entries.get(item['chat'])
                    if e is not None and e.leaving:
                        continue                       # чат закривається: хід лишається в черзі, його підніме `_pump` після закриття
                    self._running[key] = item['turn']
                    self._queue.remove(item)
                    self._reason.pop(item['turn'], None)
                    if e is not None and not (e.deleting or e.stopped):
                        e.turn_id = item['turn']       # ТУТ, під замком: «Стоп», що прийшов до старту потоку, знаходить хід і не губиться
                        e.answered = None              # разом із ним: картка вже «в роботі», і відповідач минулого ходу — не цього
                        e.typed = (self.index.get(e.id) or {}).get('typed')      # межа для слів: дописане пізніше цей хід не несе
                    started.append(item)
        for item in started:
            self._spawn(self._start, (item,), 'agent-start')

    def _fail_start(self, e, turn_id, why, kind='process'):
        """Хід не стартував. Причину, коли чат її знає (`gone`, `auth`, …), він уже показав подією `error`: друга картка «process» затьмарила б її, тож
        своя подія — лише коли чат мовчав, і БЕЗ тексту (імена винятків і внутрішні коди — лише в журнал, не в потік SSE). Вид помилки ходу —
        справжній: `turn.end.error`."""
        print(f'agent: start failed ({why})', file=sys.stderr)
        self._drained(e)                                  # `error` чату, що вже в черзі, має встигнути в `last_error`
        err = e.last_error if isinstance(e.last_error, dict) else None
        if not err:
            e.put({'type': 'error', 'kind': kind})
        self._sink(e, 'turn_end', {'stopReason': 'error', 'error': (err or {}).get('kind') or kind, 'cancelled': False, 'id': turn_id})

    def _card_over(self, item):
        """Поки картка чекала, її пін закрили чи видалили: нічого не відправляється й процес не стартує. Закрита — `done`, видалена — хід зникає."""
        try:
            store = self.store(self._task_dir(item['space'], item['task']))
            turn = store.get(item['turn'])
            if not turn or turn['state'] != 'queued' or not turn.get('card'):
                return False
            team = agent_cards.kind_of(turn['card']) == 'team'
            pins = self._turn_pins(item['space'], item['task'], turn['card'])
            pin = next((p for p in pins or () if isinstance(p, dict) and p.get('id') in turn['pins']), None)
            if pins is None:                                        # не прочитали — не знаємо: хід не зникає, картка повертається з причиною
                store.finish(item['turn'], None, 'failed' if team else 'done', 'team-unavailable' if team else None)
            elif pin is None:
                store.cancel_card(turn['card'])
            elif agent_batch.is_resolved(pin):
                store.finish(item['turn'], pins, 'done')
            else:
                if team:
                    item['pins'] = pins                             # те саме читання піде в повідомлення
                return False
        except Exception:  # noqa: BLE001 — не вдалося перевірити: хід іде звичайним шляхом, там ці помилки вже названі
            return False
        self._release(item['space'], item['task'], self._entries.get(item['chat']), item['turn'])
        return True

    def _pins_at_end(self, store, turn_id, space, task, fresh=False):
        """Піни на кінець ходу. `None`, коли вони не прочитались (інакше зіпсований файл читався б як «коментарі видалено»). Командні читаються лише після ходу, що скінчився добре (`fresh`):
        збійний і спинений повертає картку й без того."""
        card = (store.get(turn_id) or {}).get('card')
        if agent_cards.kind_of(card) == 'team':
            return self._turn_pins(space, task, card) if fresh else None
        return self.host.read_pins_checked(space, task)

    def _abandon(self, item):
        """Чат ходу зник, поки хід чекав (його видалили): хід `failed`, слот вільний, черга рухається далі. Піни ходу чату вертаються в пачку;
        картка просто знову відкрита."""
        try:
            store = self.store(self._task_dir(item['space'], item['task']))
            store.finish(item['turn'], self._pins_at_end(store, item['turn'], item['space'], item['task']), 'failed')
        except Exception:  # noqa: BLE001
            pass
        self._release(item['space'], item['task'], None, item['turn'])

    def _start(self, item):
        e = self._take_start(item)
        if e is None:
            return
        try:
            store, chat = self._ready_chat(e, item)
            turn, sent = self._claim(e, store, item)
            blocks = self._blocks(e, turn, sent)
            self._announce(e, turn, sent)
            self._send_off(e, chat, turn, sent, blocks)
        except HubError as ex:
            self._start_stopped(e, item, ex)
        except Exception as ex:  # noqa: BLE001
            self._unstick(e.chat)
            self._fail_start(e, item['turn'], type(ex).__name__)

    def _take_start(self, item):
        """Чи хід ще має стартувати; так — розмова з ознаками нового ходу, ні — `None` (слот уже віддано)."""
        if self._card_over(item):
            return None
        try:
            e = self._entry(item['space'], item['task'], item['chat'])
        except HubError:
            self._abandon(item)
            return None
        if e.deleting:                         # чат видаляють: хід не стартує, слот вільний (як для чату, якого вже нема)
            self._abandon(item)
            return None
        if self._halted(e):                    # хаб вимкнено чи чат зупинено: процес не стартує, синку нема
            self._cancel_unstarted(e, item)
            return None
        e.turn_id = item['turn']
        e.last_error = None
        e.heard = e.said_before = None
        e.last_text, e.last_mid = '', None             # рядок картки — лише з цього ходу, навіть коли він не стартує
        e.answered = None
        e.step = e.step_shown = None
        e.started = next(self._order)
        return e

    def _ready_chat(self, e, item):
        """Тека задачі, сховище пачки й живий вільний чат із режимом картки."""
        self._follow_task(e)               # задачу могли перейменувати чи перенести: тека, сховище пачки й cwd процесу — нові
        store = self.store(e.task_dir)
        chat = self._chat_of(e)
        if e.cancel_flag:
            raise HubError('cancelled')
        try:
            self.index.row(e.id)           # режим — лише з рядка: не прочитався, то ні з чим і стартувати
        except OSError:
            raise HubError('cards-unreadable')
        self._replay(e)                    # спершу історія з журналу, як у `config`
        self._open(e)
        self._settle(e, chat)
        if e.cancel_flag:
            raise HubError('cancelled')
        if chat.state != 'idle':
            raise HubError('process', 'chat did not open')
        return store, chat

    def _claim(self, e, store, item):
        """Хід стає `running`; → він і піни, які понесе."""
        team = agent_cards.kind_of((store.get(item['turn']) or {}).get('card')) == 'team'
        found = item.get('pins') if team else self.host.read_pins(e.space, e.task)
        if found is None:                  # перевірка перед стартом упала: без коментаря відправляти нічого
            raise HubError('team-unavailable')
        pins = {p['id']: p for p in found if isinstance(p, dict) and 'id' in p}
        threads = {i: agent_batch.thread_print(p) for i, p in pins.items()} if team else None
        turn = store.mark_running(item['turn'], {i: p.get('text') for i, p in pins.items()}, threads=threads)
        if turn is None:                   # × на рядку черги встиг раніше: хід скасовано
            raise HubError('cancelled')
        sent = [pins[i] for i in turn['pins'] if i in pins]
        if turn.get('card'):               # лічильник міг посунути зовнішній агент, повз цей чат
            e.row['seen'] = (self.index.get(e.id) or {}).get('seen') or 0
        e.gone_ticks = 0                   # промах минулого ходу в цьому не рахується
        if not turn.get('card'):           # з чату цей пін міняють уже після пари: на картці її більше нема
            self.index.outdated(e.space, e.task, {f'local:{i}' for i in turn['pins']}, 'chat')
        if turn.get('card'):
            own = agent_cards.kind_of(turn['card']) == 'local'       # командна картка не позичає й не дає
            e.chat.lend(self._task_always(e.space, e.task, list(pins.values())) if own else ())
        if turn.get('card') and sent:
            e.said_before = None if team else agent_cards.agent_replies(sent[0])     # у командний тред агент не пише
        return turn, sent

    def _blocks(self, e, turn, sent):
        """Вміст повідомлення; нема чого відправляти чи вже вимикаємось — `cancelled`."""
        blocks = self._prompt(e, turn, sent, 'blocks')
        if not blocks:                     # ні тексту, ні пінів (їх видалили, поки хід чекав): адаптеру нічого відправляти
            raise HubError('cancelled')
        if self._halted(e):
            raise HubError('cancelled')
        return blocks

    def _announce(self, e, turn, sent):
        """Що дизайнер бачить у розмові до відправки: його слова, початок ходу, назва."""
        said = {'type': 'user', 'text': turn['text'], 'turn': turn['id'],
                'pins': [{'id': p['id'], 'n': self._pin_n(p), 'text': agent_policy.clean_text(p.get('text') or '', 4000)} for p in sent]}
        team = agent_cards.kind_of(turn.get('card')) == 'team'
        if team:                                         # чужих слів журнал не тримає: вікно бере їх із коментарів, які вже має
            said['pins'] = [dict(p, text='') for p in said['pins']]
        if turn.get('card') and sent:                    # у розмові картки — слова дизайнера від минулого ходу, а не складений промпт
            new = [] if team else agent_batch.replies_to_send(sent[0], e.row.get('seen') or 0)
            said['card'] = turn['card']
            typed = [agent_policy.clean_text(t, agent_batch.USER_TEXT_MAX) for t in e.typed or ()]
            lines = new + typed
            # репліки — з id (вікно показує кожну раз, не порівнюючи тексти; без id вона лишається тільки в нитці), набране — окремо
            said['replies'] = [{'id': i, 'text': t} for i, t in zip(agent_batch.reply_ids(sent[0], e.row.get('seen') or 0, len(new)), new) if i and t]
            said['rest'] = '\n'.join(t for t in typed if t)
            said['parts'] = [t for t in lines if t]                 # межі повідомлень: переказ прибирає лише ціле
            said['text'] = '\n'.join(said['parts'])
        if turn.get('context'):
            said['context'] = agent_context.public(turn['context'])     # у чат і журнал — без знімків сторінки
        if turn.get('command'):
            said['command'] = agent_events.COMMAND_HINTS.get(turn['command'], '')    # ключ підказки, а не назва: веб за ним пише «Стискаю розмову»
        e.put(said)
        e.put({'type': 'turn', 'phase': 'start', 'id': turn['id'], 'stamps': self._stamps(e)})
        e.last_text, e.last_mid = '', None
        if not (team or turn.get('command')) and not (self.index.get(e.id) or {}).get('title'):
            self.index.update(e.id, title=turn['text'] or (sent[0].get('text') if sent else '') or '')
        if self._halted(e):                # останній шлагбаум перед відправкою
            raise HubError('cancelled')

    def _send_off(self, e, chat, turn, sent, blocks):
        try:
            chat.run_turn(blocks)
        except ValueError as bad:          # base64-блоки не пройшли перевірку виду чи розміру: знімки лишаються файлами в теці задачі, у тексті — шляхи
            if str(bad) not in ('too-large', 'bad-content'):
                raise                      # `empty` і чужі помилки — не привід слати інший текст
            chat.run_turn(self._prompt(e, turn, sent, 'paths'))
        if e.cancel_flag:           # «Стоп» натиснули між перевіркою й відправкою
            chat.cancel()

    def _start_stopped(self, e, item, ex):
        """Старт не дійшов до відправки: «Стоп», вимкнення чи збій."""
        if ex.code == 'cancelled' and self._halted(e):
            self._cancel_unstarted(e, item)
        elif ex.code == 'cancelled':
            self._sink(e, 'turn_end', {'stopReason': 'cancelled', 'error': None, 'cancelled': True, 'id': item['turn']})
        else:
            self._unstick(e.chat)
            self._fail_start(e, item['turn'], ex.detail or ex.code, 'task-missing' if ex.code == 'task-missing' else 'process')

    @staticmethod
    def _pin_n(p):
        """Номер піна для картки `user`: лише справжнє ціле (не `bool`, не `NaN`): значення з файлу піна не доходить до потоку SSE сирим."""
        n = (p.get('meta') or {}).get('seq')
        return n if isinstance(n, int) and not isinstance(n, bool) else None

    def _cancel_unstarted(self, e, item):
        """Хід не стартував, бо хаб вимкнено чи чат зупинено: `cancelled`, піни назад у пачку, слот вільний. Без синку й без події в потік — процес не запускався."""
        try:
            store = self.store(self._task_dir(item['space'], item['task']))
            store.finish(item['turn'], self._pins_at_end(store, item['turn'], item['space'], item['task']), 'cancelled')
        except Exception:  # noqa: BLE001
            pass
        self._release(item['space'], item['task'], e, item['turn'])

    def _prompt(self, e, turn, sent, shots):
        """Вміст рядка користувача: рядок навичок простору (`host.skills_line`; порожній, коли нічого не вибрано) першим блоком, текст, пронумеровані піни, знімки.
        Хід-команда — сам рядок, що починається з `/назва`: будь-що перед ним (навички, піни, знімки) зробило б із команди звичайний текст."""
        if turn.get('command') and agent_events.command_of(turn['text']) == turn['command']:      # файл пачки міг переписати будь-хто з доступом до теки: рядком іде лише те, що й текст називає командою
            return turn['text']
        try:
            skills = self.host.skills_line(e.space) or ''
        except Exception:  # noqa: BLE001 — навички не обов'язкові: без них хід іде
            skills = ''
        page_name = lambda it, page: self.host.page_name(e.space, e.task, it, page)  # noqa: E731
        team = agent_cards.kind_of(turn.get('card')) == 'team'
        seen = e.row.get('seen') or 0 if turn.get('card') else 0      # лише те, що справді йде; у рядок — тільки після вдалого ходу (`done`)
        if team and sent:
            blocks = agent_batch.team_prompt(sent[0], seen, page_name=page_name, skills=skills)
        else:
            blocks = agent_batch.build_prompt(turn['text'], sent, page_name=page_name, shots_dir=self.host.shots_dir(e.space, e.task), skills=skills,
                                              shots=shots, context=turn.get('context') or (), screen=turn.get('screen'))
        if turn.get('card') and sent:
            if team:
                new = [t for who, t in agent_batch.team_thread(sent[0], seen) if who == 'team']
                carried = []                       # тред у журнал не лягає: переказові нема чого повторювати
            else:
                blocks.append(agent_batch.card_note(sent[0], seen))
                new = carried = agent_batch.replies_to_send(sent[0], seen)
            e.heard = min(seen, len(agent_batch.designer_replies(sent[0]))) + len(new)
            if e.row.get('recap'):
                said = self._said(e, turn['id'], carried + list(e.typed or ()))
                if said:
                    blocks.append(agent_batch.recap_note(said))
            if e.typed:
                blocks.append(agent_batch.designer_note('\n'.join(e.typed)))
        return blocks

    def _settle(self, e, chat):
        """`turn_end` чату йде РАНІШЕ за його перехід у `idle` (інакше `running` нового ходу обігнав би кінець старого): хід того самого чату, що
        стартує з `_release`, коротко чекає цього переходу, а не падає на «чат зайнятий»."""
        end = time.monotonic() + self.settle_s
        while chat.state in ('running', 'waiting') and time.monotonic() < end and not e.cancel_flag and not self._stop.is_set():
            time.sleep(0.005)

    @staticmethod
    def _unstick(chat):
        """Чат, що завис у `starting` після збою відкриття, закривається: інакше слот зайнятий, а нове відкриття відмовляє."""
        if chat is not None and chat.state == 'starting':
            Hub._joined(chat.close('failed'))

    def _finish(self, e, payload):
        """Кінець ходу, ДО події `turn`: коміт і синк правок AI, результати пінів, серцебиття."""
        store = self.store(e.task_dir)
        outcome = 'failed' if payload.get('error') or payload.get('stopReason') == 'error' else 'cancelled' if payload.get('cancelled') or payload.get('stopReason') == 'cancelled' else 'done'
        try:
            self.host.autosync(e.space, e.task)
        except Exception as ex:  # noqa: BLE001 — збій коміту чи пушу не ховає результат ходу; в журнал іде лише імʼя винятку
            print(f'agent: turn-end sync {type(ex).__name__}', file=sys.stderr)
        try:
            pins = self._pins_at_end(store, payload.get('id') or e.turn_id, e.space, e.task, fresh=outcome == 'done')
        except Exception:  # noqa: BLE001 — читання впало: картка «не прочиталась», а не «видалена»
            pins = None if (store.get(payload.get('id') or e.turn_id) or {}).get('card') else []
        halt = payload.get('error') if payload.get('error') in agent_store.CARD_HALTS else None
        turn = store.finish(payload.get('id') or e.turn_id, pins, outcome, halt, model=e.answered) or {}
        if e.answered:                                   # рядок чату памʼятає, хто відповів востаннє; `model` — вибір дизайнера, інше поле
            self.index.update(e.id, answered=e.answered)
        if turn.get('card'):
            self._card_result(e, turn, pins)
        if halt:
            resets = self._resets_at(e) if halt == 'limit' else None
            self._limit = {'reason': halt, 'resetsAt': resets, 'at': int(time.time())}
            self._limit_after = next(self._order)
            self._halt_cards(halt, resets)
            with self._lock:
                self._wishes.clear()
        elif outcome == 'done' and e.started > self._limit_after:
            self._limit = None
        if payload.get('error') == 'gone' and e.row.get('card'):
            self._forget_session(e)
        elif e.row.get('card') and e.heard is not None and outcome == 'done':
            self.index.update(e.id, seen=e.heard)    # збійний і спинений ходи не рахуються: ті самі слова підуть ще раз
            if e.row.get('recap'):                   # переказ дійшов разом із ходом: удруге він не потрібен
                e.row['recap'] = None
                self.index.update(e.id, recap=None)
        with self._lock:
            if e.typed and outcome == 'done' and e.heard is not None:
                self.index.drop_typed(e.id, len(e.typed))    # лише те, що цей хід справді поніс
            e.typed = None
            if outcome == 'done' and not self._on_idle:      # оновлення чекає — нового не починаємо
                for w in self._wishes.values():
                    w['done'] = w['done'] or w['turn'] == turn.get('id')
        self._beat(e, 'blocked' if outcome == 'failed' else 'done')
        # відбитки — ПІСЛЯ синку: те, що він дотягнув, вікно теж побачить на сторінці
        return dict(payload, id=turn.get('id'), state=turn.get('state'), results=turn.get('results') or {}, stamps=self._stamps(e),
                    model=agent_models.answered(e.answered))

    def _card_result(self, e, turn, pins):
        """Чим скінчився хід картки — у рядок її розмови: пачка тримає лише останні ходи, а перелік карток показує це й далі."""
        pid = turn['pins'][0]
        result = turn['results'].get(pid)
        pin = next((p for p in pins or () if isinstance(p, dict) and p.get('id') == pid), None)
        team = agent_cards.kind_of(turn.get('card')) == 'team'
        last = {'turn': turn['id'], 'result': result, 'reason': turn.get('reason'),     # у командної — лише слова агента: чужих тут не лишаємо
                'words': self._words(e, None if team else pin, result), 'at': int(time.time()), **({'model': e.answered} if e.answered else {})}
        if turn.get('hashes', {}).get(pid):           # з яким текстом коментаря хід стартував: змінений потім коментар знімає очікування
            last['hash'] = turn['hashes'][pid]
        if (turn.get('threads') or {}).get(pid) is not None:      # лише в командної: з яким тредом
            last['replies'] = turn['threads'][pid]
        e.row['last'], e.row['turns'] = last, (e.row.get('turns') or 0) + 1
        self.index.update(e.id, last=last, turns=e.row['turns'])

    @staticmethod
    def _words(e, pin, result):
        """Один рядок агента про хід: причина закриття піна, інакше відповіді, які він написав у тред за хід, інакше його останнє повідомлення."""
        said = ''
        if pin is not None:
            if result == 'done':
                said = str(pin.get('resolveReason') or '')
            if not said.strip() and e.said_before is not None:
                rs = pin.get('replies') if isinstance(pin.get('replies'), list) else []
                said = ' '.join(str(r.get('text') or '') for r in [r for r in rs if isinstance(r, dict) and r.get('agent') is True][e.said_before:])
        return agent_batch.one(said if said.strip() else e.last_text, agent_store.WORDS_MAX)

    @staticmethod
    def _resets_at(e):
        """Коли скинеться ліміт, за останньою подією `claude`; не знаємо — `None`."""
        at = (getattr(e.chat, 'rate', None) or {}).get('resetsAt')
        return int(at) if isinstance(at, (int, float)) and not isinstance(at, bool) and 0 <= at < 10 ** 12 else None

    def _halt_cards(self, reason, resets_at):
        """Ліміт, вхід чи оплата: решта карток у черзі всієї машини впала б так само. Вони знову відкриті, з причиною; самі не перезапускаються."""
        note = {'reason': reason, 'resetsAt': resets_at, 'at': int(time.time())}
        with self._lock:
            tasks = {}
            for q in self._queue:
                tasks.setdefault((q['space'], q['task']), []).append(q)
            for (space, task), items in tasks.items():
                try:
                    store = self.store(self._task_dir(space, task))
                    rid = self._running.get((space, task))
                    waiting = {t['id']: t for t in store.snapshot()['turns'] if t['state'] == 'queued' and t.get('card')}
                    for q in items:
                        turn = waiting.get(q['turn'])
                        if turn and store.cancel_card(turn['card'], {rid} if rid else ()):
                            with contextlib.suppress(OSError):      # причина на картці — як вийде; решту черги знімаємо все одно
                                self.index.update(q['chat'], note=note)
                    self._forget_queued(space, task, store)
                except (HubError, OSError):
                    pass                            # задачу прибрано чи файл не записався: її ходи впадуть самі

    def _release_dropped(self, e):
        """Кінець ходу чату, що вже зупинений, відкинуто (`_sink`), тож `_finish` не прийде: слот задачі віддаємо тут, і лише якщо він ще ЦЬОГО ходу (пізній
        потік не звільняє слот, який уже взяв інший хід). Без `_finish` і без синку: хід не стартував чи чат видалено."""
        with self._lock:
            tid = e.turn_id
            mine = tid is not None and self._running.get((e.space, e.task)) == tid
        if mine:
            self._release(e.space, e.task, e, tid)

    def _release(self, space, task, e, finished_turn=None):
        """Слот задачі вільний: хід, що чекав задачу чи слот, стартує; «оновити, коли закінчать» іде, коли не лишилось нічого. `finished_turn` — хід, що
        закінчився: слот і ознаки чату знімаються лише за ним (новіший хід, якого `_pump` встиг призначити, не зачіпається), і ВСЕ під одним замком."""
        with self._lock:
            self._forget_wishes(lambda k, w: w['turn'] == finished_turn and not w['done'])
            if finished_turn is None or self._running.get((space, task)) == finished_turn:
                self._running.pop((space, task), None)
            if e is not None and e.turn_id == finished_turn:
                e.turn_id = None
                e.cancel_flag = False
            idle = not self._running and not self._queue
            cb = self._on_idle if idle else None
            if cb:
                self._on_idle = None
            self._cv.notify_all()
        self._pump()
        if cb:
            threading.Thread(target=cb, name='agent-update', daemon=True).start()

    # ---------- ходом ----------

    def cancel(self, space, task, chat=None):
        """Стоп: скасувати хід, що йде (чи ще стартує). `chat` — лише коли йде хід саме цієї розмови. → чи було що скасовувати."""
        with self._lock:
            tid = self._running.get((space, task))
            e = next((x for x in self._entries.values() if x.turn_id == tid and x.space == space and x.task == task), None) if tid else None
        if e is None or (chat and e.id != chat):
            return False
        with self._lock:
            self._forget_wishes(lambda k, w: w['turn'] == tid)
        if e.chat and e.chat.state in ('running', 'waiting') and e.chat.cancel():
            return True
        e.cancel_flag = True            # хід ще стартує: `_start` перевірить прапорець перед відправкою й одразу після
        return True

    def cancel_queue(self, space, task, chat=None):
        """× на рядку черги: піни назад у пачку, текст — дизайнерові. `chat` — лише хід цієї розмови; без нього — останній хід задачі."""
        store = self.store(self._task_dir(space, task))
        with self._lock:                                               # той самий замок і порядок хаб → сховище, що в `send`
            rid = self._running.get((space, task))
            got = store.cancel_queued({rid} if rid else (), **({} if chat is None else {'chat': chat}))             # хід, що вже стартує, — не те, що дизайнер щойно відправив
            if got:
                self._reason.pop(got['id'], None)
                self._forget_wishes(lambda k, w: w['turn'] == got['id'])     # лише наміри того ходу, що справді знятий
            # знімаємо лише скасований хід; коли скасовувати нічого, осиротілі записи задачі зникають, а ходи карток у черзі лишаються
            cards = {t['id'] for t in store.snapshot()['turns'] if t['state'] == 'queued' and t.get('card')}
            self._queue = [q for q in self._queue if not (q['space'] == space and q['task'] == task
                                                          and (q['turn'] == got['id'] if got else chat is None and q['turn'] not in cards))]
        return got

    def _drain(self, space, task):
        """Знімає ВСЮ чергу однієї задачі: `cancel_queue` бере один хід. Стеля — щоб черга, яка не меншає, не крутила вічно. → зняті ходи в порядку написання."""
        with self._lock:                  # спершу наміри: знята задача сама нічого не почне
            self._forget_wishes(lambda k, w: k[:2] == (space, task))
        taken = []
        for _ in range(agent_batch.TURNS_KEPT):
            try:
                got = self.cancel_queue(space, task)
            except HubError:                      # теку задачі прибрано: її рядок зняти нічим
                break
            if not got:
                break
            taken.insert(0, got)
        try:
            self.cancel_card_queue(space, task)
        except HubError:
            pass
        return taken

    def cancel_card_queue(self, space, task):
        """Зняти з черги всі картки задачі, не чіпаючи ходу, що йде."""
        store = self.store(self._task_dir(space, task))
        with self._lock:
            self._forget_wishes(lambda k, w: k[:2] == (space, task))
            rid = self._running.get((space, task))
            out = store.cancel_card(None, {rid} if rid else ())
            self._forget_queued(space, task, store)
        return out

    def stop_task(self, space, task, wait_s=10.0):
        """Задачу видаляють (A8a): черга знімається, хід, що йде, скасовується, процеси чатів задачі зупиняються — ДО того, як її тека піде
        в кошик. Хід, що не закінчився за `wait_s`, обривається закриттям чату. → чи хід закінчився сам."""
        self._drain(space, task)
        self.cancel(space, task)
        with self._cv:
            ended = self._cv.wait_for(lambda: (space, task) not in self._running, wait_s)
        for e in [x for x in list(self._entries.values()) if x.space == space and x.task == task]:
            if e.chat:
                self._close(e.chat, 'task-removed')
        return ended

    def answer_permission(self, space, task, chat_id, request, kind):
        e = self._entry(space, task, chat_id)
        if e.chat is None:
            raise HubError('no-chat')
        try:
            e.chat.answer_permission(request, kind)
        except KeyError:
            raise HubError('not-found')
        except agent_policy.PolicyError:
            raise HubError('bad-option')

    def answer_question(self, space, task, chat_id, request, action, answers=None):
        e = self._entry(space, task, chat_id)
        if e.chat is None:
            raise HubError('no-chat')
        try:
            e.chat.answer_question(request, action, answers)
        except KeyError:
            raise HubError('not-found')
        except agent_policy.PolicyError:
            raise HubError('bad-answer')

    def bridge_authorized(self, chat_id, secret):
        """Секрет мосту підходить цьому чату? Для маршруту мосту ДО читання тіла (порівняння сталого часу — реєстр секрету A1). Невідомий чат — `False`."""
        with self._lock:
            e = self._entries.get(chat_id) if isinstance(chat_id, str) else None
        chat = e.chat if e is not None else None
        return chat is not None and chat.secret_ok(secret)

    def bridge_ask(self, chat_id, secret, payload):
        """Запит мосту дозволів від процесу чату (`POST /api/agent/bridge`). Чат за id (міст не знає ні простору, ні задачі); невідомий чат і хибний секрет
        однаково `BadSecret` (403): за відповіддю не видно, які чати існують. Блокує потік запиту, доки дизайнер не відповість."""
        with self._lock:
            e = self._entries.get(chat_id) if isinstance(chat_id, str) else None
        if e is None or e.chat is None:
            raise agent_bridge.BadSecret()
        return e.chat.bridge_ask(secret, payload)

    def config(self, space, task, chat_id, config_id, value):
        """Налаштування чату: сам чат (`Chat.set_config`: під час ходу чекає його кінця, інакше застосується при наступному запуску процесу з
        `--resume`, і лише коли значення справді змінилось) + умовчання нових чатів. → `held`: `True`, коли значення чекає кінця ходу."""
        e = self._entry(space, task, chat_id)
        if config_id == 'always':             # лише забрати: дозвіл дають тільки відповіддю на запит
            if value != []:
                raise HubError('bad-config')
            with self._saving_rows():
                self._drop_always(e.id)
            self._relend(space, task)
            return False
        chat = self._chat_of(e)
        self._replay(e)                  # спершу історія з журналу: подія `config` у порожньому кільці сховала б її назавжди
        row = self.index.get(e.id) or e.row
        if config_id == 'model':
            if not self._model_ok(value, row.get('model')):
                raise HubError('bad-config')
            if row.get('effort') and not self.level(value, row['effort']):
                with self._saving_rows():
                    self.index.update(e.id, effort=None)   # нова модель такого рівня не має: знову типовий
        try:
            with self._saving_rows():
                held = chat.set_config(config_id, value)['held']
        except ValueError:
            raise HubError('bad-config')
        if e.row.get('card'):             # вибір у розмові картки — лише про неї
            return held
        try:
            if config_id == 'mode':
                self.defaults.set_mode(value)
                return held
            paired = self.new_chat_options()['model']           # типовий рівень — лише разом з типовою моделлю, з якою його вибрано
            if config_id == 'model' and value != paired:
                self.defaults.set_option('claude', 'effort', None)
            if config_id != 'effort' or row.get('model') == paired:
                self.defaults.set_option('claude', config_id, value)
        except (ValueError, OSError):   # вибір уже в рядку розмови (`chats.json`) і діє; не записалось лише умовчання нових (`agent.json`)
            pass
        return held

    def _drop_always(self, chat_id):
        with self._lock:
            e = self._entries.get(chat_id)
        if e is not None and e.chat is not None:
            e.chat.forget_always()
        self.index.update(chat_id, always=[])          # `_chat_of` читає звідси

    def _relend(self, space, task):
        """Живі розмови карток задачі дістають позичене наново: забране в одній не лишається в інших."""
        names = self._task_always(space, task)
        for e in list(self._entries.values()):
            if e.space == space and e.task == task and agent_cards.kind_of(e.row.get('card')) == 'local' and e.chat is not None:     # командна не позичає
                e.chat.lend(names)

    def forget_card_always(self, space, task):
        """Забрати «Завжди» в усіх карток задачі одним викликом. → які імена були."""
        self._task_dir(space, task)
        had = agent_policy.always_summary(self._task_always(space, task))
        for row in self.index.cards(space, task).values():
            self._drop_always(row['id'])
        self._relend(space, task)
        return had

    def own_compaction_off(self, space):
        """Чи власні налаштування дизайнера вже вимикають автостиснення (тоді прапорець Deai нічого не ввімкне, і інтерфейс це каже). Лише читання;
        хост без такого читання чи збій — `False`."""
        fn = getattr(self.host, 'compaction_off', None)
        try:
            return bool(fn(space)) if fn else False
        except Exception:  # noqa: BLE001 — збій читання чужого файла не валить перелік чатів
            return False

    # ---------- спосіб роботи ----------

    def way(self, space):
        """`inside` («Тут») чи `outside` («Зовні») для простору; запису нема — «Тут», коли рантайм готовий, інакше «Зовні» (рішення 9)."""
        return self._way_of(self.host.get_way(space))

    def _way_of(self, stored):
        return stored if stored in WAYS else ('inside' if self.runtime.snapshot()['ready'] else 'outside')

    def set_way(self, space, way):
        """«Зовні» → пачка розчиняється в звичайні відкриті піни, картки з черги знову відкриті. «Тут» → віддані, але не взяті зовнішнім агентом картки
        знову відкриті: мовчки ходів (і витрат) не заводимо. Взяте агентом і хід, що йде, доходять до кінця. «Тут» сам нічого в пачку не кладе."""
        if way not in WAYS or not space:
            raise HubError('bad-way')
        prev = self.way(space)
        try:
            with self._lock:
                self.host.set_way(space, way)
        except ValueError as e:           # `spaces.InputError`: невідомий простір чи спосіб
            raise HubError('not-found' if getattr(e, 'code', '') == 'unknown-space' else 'bad-way')
        if way != prev:
            for task in self.host.tasks(space):
                d = self.host.task_dir(space, task)
                if not d:
                    continue
                if way == 'outside':
                    self.store(d).clear_pending()
                    self.cancel_card_queue(space, task)
                else:
                    try:
                        self.store(d).drop_untaken()
                    except OSError:
                        pass
        return way

    # ---------- «Хуки» і «Скіли» простору (A3a) ----------

    def behaviour(self, space):
        """`{hooks, skills, found}` простору (вибір + що знайдено на машині). Невідомий простір — `not-found`."""
        try:
            return self.host.behaviour(space)
        except ValueError as e:                      # `spaces.InputError`
            raise HubError(self._behaviour_code(e))

    def set_behaviour(self, space, hooks=None, skills=None):
        """Записати вибір → `{hooks, skills}`. Хибні значення — `bad-hooks` / `bad-skill` (скіл, якого нема на машині, теж `bad-skill`); список, що не вміститься в рядок ходу цілим, — `skills-full`."""
        try:
            return self.host.set_behaviour(space, hooks, skills)
        except ValueError as e:
            raise HubError(self._behaviour_code(e))

    @staticmethod
    def _behaviour_code(e):
        code = getattr(e, 'code', '')
        return 'not-found' if code == 'unknown-space' else code if code in ('bad-hooks', 'bad-skill', 'skills-full') else 'not-found'

    def own_agents(self):
        """Живі процеси `claude`, які канвас сам запустив: `{pid: {space, task, running}}`; `running` — у задачі йде хід (кінцевий синк ходу зробить своє).
        Для упізнавання власного агента за процесом клієнта (`own_agent.identify`). Мапа будується на КОЖЕН виклик і лише з процесів, що живі зараз
        (`Chat.pid()` дає pid, лише коли процес не вийшов): pid агента, що вийшов і дістався чужому процесу, не впізнається. Чат без процесу в мапі нема."""
        with self._lock:
            entries = list(self._entries.values())
            running = set(self._running)
        out = {}
        for e in entries:
            chat = e.chat
            pid = chat.pid() if chat is not None else None       # поза замком хаба: `pid()` бере замок чату
            if pid:
                out[pid] = {'space': e.space, 'task': e.task, 'running': (e.space, e.task) in running}
        return out

    # ---------- огляд ----------

    def limit_now(self):
        """Ліміт, вхід чи оплата, через які картки стоять, чи `None`: минув час скидання — вже не стоять."""
        got = self._limit
        if got is None or (got['resetsAt'] is not None and got['resetsAt'] <= time.time()):
            return None
        return dict(got)

    def _step_of(self, e):
        now = self._clock()
        if e.step != e.step_shown and (e.step_shown is None or now - e.step_at >= 1):
            e.step_shown, e.step_at = e.step, now
        return e.step_shown

    def listener(self, space, task):
        """Чи чекає хтось на картки, для вікна: `listening` — цю задачу питають просто зараз; `busy` — не питають, але живий тримач картки простору
        прийшов чеканням і спитає знову, коли доробить (вікно каже «У черзі»); `nobody`. Читає всі задачі простору й запускає `ps`: не під замком.
        → `{state, who}`, `who` — як клієнт назвав себе, чи `None`."""
        task_dir = self._task_dir(space, task)
        if agent_cards.LISTENERS.listening(task_dir):
            return {'state': 'listening', 'who': agent_cards.LISTENERS.who(task_dir) or None}
        covered = {}
        for tid in self.host.tasks(space):
            d = self.host.task_dir(space, tid)
            if d and agent_cards.handed(d):
                covered[tid] = (d, self.host.read_pins(space, tid))
        holders = agent_batch.returning(covered)
        if not holders:
            return {'state': 'nobody', 'who': None}
        name = holders[0].get('client')
        return {'state': 'busy', 'who': agent_batch.one(name, 60) if isinstance(name, str) and name else None}

    def cards_view(self, space, task, rev=''):
        """Перелік карток задачі — `{rev, cards, team, listener, way, limit, defaults, pins}`; `rev` — відбиток решти відповіді, тож незмінений перелік — це `{rev, same}`,
        і його можна питати часто. Картки — за номером піна."""
        task_dir = self._task_dir(space, task)
        store = self.store(task_dir)
        pins = self.host.read_pins_checked(space, task)
        if pins is None:
            raise HubError('pins-unreadable')                # порожній перелік сказав би, що карток нема
        rows = self.index.cards(space, task)
        self._forget_missing(space, task, pins, rows)
        marks = {h['card']: h for h in store.handed(polled=True)}
        turns, queued, running, reasons, on_air = self._turns_now(space, task, store)
        live, ended = self._by_pin(turns, queued, running, reasons, on_air)
        team, state, read_at = self.team.look(space, task)
        out = []
        reading = state == 'unavailable' and self.team.busy(space, task)     # лише поверх збою: фонові читання переліку не смикають
        for kind, p in sorted(((kind, p) for kind, found in (('local', pins), ('team', team)) for p in found if isinstance(p, dict) and isinstance(p.get('id'), str)),
                              key=lambda x: (self._pin_n(x[1]) or 0, x[0], x[1]['id'])):
            card = self._card_of(kind, p, rows, marks, live, ended)
            if card:
                self._add_picture(card, rows.get(card['card']) or {}, marks.get(card['card']), task_dir)
                card.update(self._waiting_words(space, task, card['card'], rows.get(card['card']) or {}, live.get(card['card'])))
                out.append(card)
        view = {'cards': out, 'team': {'state': state, 'at': read_at, **({'reading': True} if reading else {})}, 'way': self.way(space), 'listener': self.listener(space, task), 'limit': self.limit_now(),
                'defaults': self.new_chat_options(), 'models': self.models_view(),
                'pins': hashlib.sha1(json.dumps([pins, team], sort_keys=True).encode('ascii')).hexdigest()[:16]}     # будь-яка зміна файла пінів — новий `rev`
        always = agent_policy.always_summary(self._task_always(space, task, pins))
        if always['tools'] or always['commands']:     # лише коли є що забрати
            view['always'] = always
        now_rev = hashlib.sha1(json.dumps(view, sort_keys=True).encode('ascii')).hexdigest()[:16]
        return {'rev': now_rev, 'same': True} if rev == now_rev else dict(view, rev=now_rev)

    def reread_team(self, space, task):
        """Прочитати коментарі команди зараз (`cards/team-again`) → `{reading}`; відповідь мережі не чекає."""
        self._task_dir(space, task)
        return {'reading': self.team.again(space, task)}

    def _turns_now(self, space, task, store):
        """Ходи пачки й те, що про них знає лише памʼять хаба, одним кроком під замком."""
        with self._lock:
            turns = store.snapshot()['turns']
            queued = [q['turn'] for q in self._queue if (q['space'], q['task']) == (space, task)]
            running = self._running.get((space, task))
            reasons = dict(self._reason)
            on_air = {x.turn_id: x for x in self._entries.values() if x.space == space and x.task == task and x.turn_id is not None}
        return turns, queued, running, reasons, on_air

    def _by_pin(self, turns, queued, running, reasons, on_air):
        """→ `(живий хід картки, чим скінчився минулий)`, за ключами: хід чату несе локальні піни, хід картки — свою."""
        live, ended = {}, {}
        for t in turns:
            for key in [t['card']] if t.get('card') else [f'local:{i}' for i in t['pins']]:
                pid = agent_cards.pin_of(key)
                if t['state'] not in agent_batch.LIVE:
                    prev = ended.get(key)
                    ended[key] = {'turn': t['id'], 'result': t['results'].get(pid), 'at': t.get('ended') or t['at'], 'ended': t.get('ended'), 'via': 'card' if t.get('card') else 'chat',
                                  'model': t.get('model'),
                                  'hash': (t.get('hashes') or {}).get(pid), 'replies': (t.get('threads') or {}).get(pid),
                                  'reason': t.get('reason') or {'failed': 'failed', 'cancelled': 'stopped'}.get(t['state']) or 'no-answer'}
                    if not t.get('card') and t['results'].get(pid) == 'back':     # пін був лише контекстом: стан картки — з того, що було до цього ходу
                        ended[key]['own'] = prev.get('own', prev) if prev else None
                    continue
                if key in live and t['id'] != running:       # пін у двох живих ходах: показуємо той, що йде
                    continue
                item = self._live_item(t, queued, running, reasons, on_air)
                live[key] = item
        return live, ended

    def _live_item(self, t, queued, running, reasons, on_air):
        item = {'chat': t.get('chat'), 'turn': t['id'], 'state': 'queued', 'place': queued.index(t['id']) + 1 if t['id'] in queued else 0,
                'wait': reasons.get(t['id']), 'via': 'card' if t.get('card') else 'chat'}
        if t['id'] == running or t['state'] == 'running':
            item['state'] = 'working'
            e = on_air.get(t['id'])
            if e is not None:
                item['step'] = self._step_of(e)
                item['model'] = e.answered
                ask = next(iter(list(e.asks.items())), None)
                if ask:                             # той самий обʼєкт, що в `chats[].pending`, і чат, якому відповідати
                    found = next((w for w in (e.chat.pending() if e.chat else ()) if w.get('request') == ask[0]), None)
                    item['ask'] = {'on': 'permission' if ask[1]['type'] == 'permission' else 'question',
                                   'request': dict(found or {'request': ask[0], 'type': ask[1]['type']}, chat=e.id)}
        return item

    def _card_of(self, kind, p, rows, marks, live, ended):
        """Картка одного піна; id не годиться в ключ — `None`. Закритий командний коментар — картка лише з розмовою: чужих закритих сотні."""
        key = f'{kind}:{p["id"]}'
        if not agent_cards.pin_of(key):
            return None
        if kind == 'team' and agent_batch.is_resolved(p) and not (key in live or key in ended or (rows.get(key) or {}).get('turns') or (rows.get(key) or {}).get('typed')):
            return None                     # чужих закритих сотні; той, якого віддавали чи на якому щось набрали, лишається
        row, mark, now = rows.get(key) or {}, marks.get(key), live.get(key)
        before = ended.get(key)
        last = row.get('last')
        kept = dict(last, ended=last['at'], via='card') if last else None
        before = before or kept                              # пачка хід уже забула: підсумок із розмови картки
        own = (before.get('own', before) or kept) if before else None      # що каже про стан: хід чату, що не закрив пін, не каже нічого
        if own and own.get('via') == 'card' and last and last['turn'] == own.get('turn'):     # слова ходу — лише в рядку розмови картки
            own = dict(own, words=last['words'], over=len(agent_batch.designer_replies(p)) > (row.get('seen') or 0)
                       or last.get('hash') not in (None, agent_batch.text_hash(p.get('text'))))
        if own and own.get('result') == 'made':
            own = dict(own, same=own.get('hash') in (None, agent_batch.text_hash(p.get('text')))
                       and own.get('replies') in (None, agent_batch.thread_print(p)))
        card = {'card': key, 'n': self._pin_n(p), 'turns': row.get('turns') or 0, 
                'chat': (now or {}).get('chat') or (row.get('id') if row.get('turns') or row.get('last') or row.get('typed') else None),
                'it': agent_batch.iteration_of(p), 'via': (now or before or {}).get('via'), 'endedAt': (before or {}).get('ended'),
                'model': agent_models.answered(self._card_model(row, mark, now, before)),
                **agent_cards.state_of(p, live=now, mark=mark, gone=bool(mark and mark['gone']), ended=own, note=row.get('note'), team=kind == 'team'),
                **agent_cards.seen_replies(p)}
        if card['state'] == 'returned' and card['reason'] == 'limit':    # урваний лімітом хід: коли скинеться, знає лише машина
            limit = self.limit_now()
            if limit and limit['reason'] == 'limit' and limit['resetsAt'] is not None:
                card['resetsAt'] = limit['resetsAt']
        if row:                                             # режим власної розмови картки, яким його показує її підвал
            card['mode'] = agent_runner.effective(row, kind == 'team', self.level)['mode']
        if card['state'] == 'working':
            card['step'] = (now or {}).get('step')
        if row and not now and len(agent_batch.designer_replies(p)) > (row.get('seen') or 0):
            card['unheard'] = True                          # у треді є слова дизайнера, які ще не пішли жодним вдалим ходом
        words = (row.get('last') or {}).get('words')
        if words:
            card['words'] = words
        return card

    def _waiting_words(self, space, task, card, row, now):
        """Набране, якого не несе жоден хід: `{'next': …}` — піде саме (із ходом у черзі чи після того, що йде), `{'unsent': …}` — чекає «↑»;
        нема такого — `{}`."""
        words = (row.get('typed') or [])[self._carried(row['id']):] if row else []
        if not words:
            return {}
        wish = self._wishes.get((space, task, card))
        own = bool(now and now['via'] == 'card' and now['state'] == 'queued')
        goes = own or bool(wish and (wish['done'] or (now and now['turn'] == wish['turn'])))
        return {'next' if goes else 'unsent': '\n'.join(words)[:UNSENT_MAX]}

    @staticmethod
    def _card_model(row, mark, now, before):
        """id моделі того ходу, який картка показує: того, що йде (доки ніхто не відповів — `None`); у черзі — останньої відповіді картки; у
        зовнішнього агента — нічия; інакше того ходу, що скінчився (`before`: з пачки, чатовий чи картки, або останній із рядка картки)."""
        if now:
            return now.get('model') if now['state'] == 'working' else (row.get('last') or {}).get('model')
        return None if mark else (before or {}).get('model')

    def batch_view(self, space, task):
        """Пачка задачі для UI: `pending`, живі ходи (`turns`, з `reason` черги: `slot` чи `task`), останній завершений (`last`), `edited` (піни,
        змінені після відправки; піни, що лишились у ході, повертаються в `pending` лише з його кінцем), `waitingFor` (у ході з `reason: 'task'`: `{chat, title}` чату, чий хід тримає задачу), `external` (у вікні дизайнера працює зовнішній агент). Пачку читання не поповнює."""
        store = self.store(self._task_dir(space, task))
        pins = self.host.read_pins(space, task)
        snap = store.snapshot()
        live = [dict(t, reason=self._reason.get(t['id']), waitingFor=self._waiting_for(space, task, t['id'])) for t in snap['turns'] if t['state'] in agent_batch.LIVE]
        # хід-команда пінів не ніс, хід картки — не пачка чату: галочки попередньої пачки лишаються
        last = next((t for t in reversed(snap['turns']) if t['state'] not in agent_batch.LIVE and not t.get('command') and not t.get('card')), None)
        return {'pending': snap['pending'], 'handed': self._handed_open(store, pins), 'turns': live, 'last': last,
                'listener': self.listener(space, task), 'edited': store.edited(pins),
                'external': bool(self.host.external_working(space, task))}

    @staticmethod
    def _handed_open(store, pins):
        """Віддані картки без закритих: позначка закритого піна знімається, інакше відкритий знову показувався б «у роботі» й не віддавався б."""
        handed = store.handed()
        closed = {f'local:{p.get("id")}' for p in pins if isinstance(p, dict) and agent_batch.is_resolved(p)}
        done = [h['card'] for h in handed if h['card'] in closed]
        try:
            for card in done:
                store.take_back(card)
        except OSError:
            pass
        return [h for h in handed if h['card'] not in closed]

    def _waiting_for(self, space, task, turn_id):
        """Рядок черги називає чат, чий хід тримає задачу (`reason: 'task'`): `{chat, title}`. Хід, що чекає вільного слота (`slot`), нікого не називає."""
        with self._lock:
            if self._reason.get(turn_id) != 'task':
                return None
            running = self._running.get((space, task))
            e = next((x for x in self._entries.values() if x.turn_id == running and x.space == space and x.task == task), None) if running else None
        if e is None:
            return None
        return {'chat': e.id, 'title': agent_batch.one((self.index.get(e.id) or {}).get('title') or '', 80)}

    def asks(self):
        """Відкриті запити до дизайнера на всій машині (для тосту фонової задачі, крапки вкладки, бейджа)."""
        out = []
        for e in list(self._entries.values()):
            for req, a in list(e.asks.items()):
                out.append({'space': e.space, 'task': e.task, 'chat': e.id, 'request': req, 'type': a['type'], 'title': a['title'],
                            **({'card': e.row['card']} if e.row.get('card') else {})})
        return out

    def busy(self):
        with self._lock:
            return len(self._running) + len(self._queue)

    def working(self):
        """Задачі, де хід іде чи чекає в черзі: `[{space, task}]` (легке читання для діалогу оновлення: без проби node/claude)."""
        with self._lock:
            keys = set(self._running) | {(q['space'], q['task']) for q in self._queue}
        return [{'space': s, 'task': t} for s, t in sorted(keys)]

    def own_processes(self):
        """Те саме, що `own_agents` (одна мапа живих процесів `claude`: pid → `{space, task, running}`)."""
        return self.own_agents()

    def update_when_idle(self, cb):
        """«Оновити, коли закінчать»: `cb` піде, щойно не лишиться ні ходу, ні черги (одразу, коли їх нема)."""
        with self._lock:
            if self._running or self._queue:
                self._on_idle = cb
                return False
        threading.Thread(target=cb, name='agent-update', daemon=True).start()
        return True

    def begin_update(self):
        """Оновлення починає застосовуватись: поки `end_update` не знято прапорець, хаб нічого не стартує (`send` → `updating`, `_pump` мовчить, старт, що
        вже йде, скасовується як при вимкненні)."""
        with self._lock:
            self._updating = True
            self._wishes.clear()

    def end_update(self):
        """Оновлення не відбулось чи не потребує закриття процесу: прапорець знято, черга, що чекала, рушає."""
        with self._lock:
            self._updating = False
        self._pump()

    def stop_all(self):
        """«Зупинити й оновити»: усі ходи скасувати, чергу зняти. Піни черги вертаються в пачку; ТЕКСТ черги не губиться — він іде назад
        викликачеві: `[{'space', 'task', 'text'}]` (UI кладе його в поле вводу). Спершу ЧЕРГА, потім те, що йде: хід, що закінчився посеред роботи, віддає слот
        рядкові черги, і якби ходи зчитали раніше, цей рядок пережив би зупинку. Не більше `STOP_ALL_ROUNDS` кіл: черга, що з'явилась під час зупинки, теж знімається."""
        back = []
        for _ in range(STOP_ALL_ROUNDS):
            with self._lock:
                queued = sorted({(q['space'], q['task']) for q in self._queue})
            for sp, tk in queued:
                taken = self._drain(sp, tk)
                kept = [g for g in taken if not g.get('command')]      # зняту команду в поле не повертаємо: перед набраним вона взяла б його собі як продовження
                text = '\n'.join(g['text'] for g in kept if g['text'])
                context = {(x.get('page'), x.get('selector')): x for g in kept for x in g.get('context') or ()}      # той самий елемент з двох ходів — один раз, свіжіший
                if text or context:
                    back.append({'space': sp, 'task': tk, 'text': text, **({'context': list(context.values())} if context else {})})
            with self._lock:
                keys = list(self._running)
            for sp, tk in keys:
                self.cancel(sp, tk)
            with self._lock:
                settled = not self._queue and set(self._running) <= set(keys)
            if settled:
                break
        return back

    # ---------- службовий потік ----------

    def _loop(self, tick):
        while not self._stop.wait(tick):
            try:
                self.tick()
            except Exception:  # noqa: BLE001
                pass

    def tick(self):
        now = self._clock()
        for e in list(self._entries.values()):
            c = e.chat
            if c is None:
                continue
            if c.state == 'idle' and now - c.last_active > self.idle_close_s:
                with self._lock:                               # чат, якому призначено хід, не закриваємо
                    booked = (e.space, e.task) in self._running or e.turn_id is not None       # `_pump` міг призначити хід, поки тік дивився
                    if not booked:
                        e.leaving = True               # чат вибрано на закриття: `_pump` не призначає йому ходу
                if not booked:
                    try:
                        self._close(c, 'idle')
                    finally:
                        e.leaving = False
                        self._pump()
            elif c.state in ('running', 'waiting'):
                if e.row.get('card') and e.turn_id is not None:
                    self._stop_if_gone(e)
                if now - self._beat_at.get(e.id, float('-inf')) >= self.beat_s:      # «ще не було» — не «було о нулі»: у Python 3.9 годинник іде від запуску
                    self._beat_at[e.id] = now
                    self._beat(e, 'in_progress' if c.state == 'running' else 'waiting')
                last = max(e.last_event, c.last_event_at())       # останній рядок від процесу теж рахується: довгий інструмент без подій — не мовчання
                if c.state == 'running' and now - last > self.silent_s and not e.silent_told:
                    e.silent_told = True
                    e.put({'type': 'silent', 'minutes': int((now - last) // 60)})

    def _stop_if_gone_team(self, e):
        whole = self.team.whole(e.space, e.task)
        if whole is None:
            return
        pins, read, _at = whole
        if any(isinstance(p, dict) and p.get('id') == agent_cards.pin_of(e.row['card']) for p in pins):
            e.gone_ticks = 0
        elif read != e.gone_read:                   # те саме читання двічі не рахується
            e.gone_ticks, e.gone_read = e.gone_ticks + 1, read
        if e.gone_ticks >= 2:
            e.gone_ticks = 0
            try:
                self.cancel_card(e.space, e.task, e.row['card'])
            except (HubError, OSError):
                pass

    def _stop_if_gone(self, e):
        """Пін картки видалили, поки її хід іде: два тіки поспіль у ПРОЧИТАНОМУ файлі його нема — хід зупиняється. Нема самого файла (git на кілька
        секунд перемкнув гілку) — не свідчить ні про що. Збій тут не спиняє тік. Командний коментар — два повні читання сховища без нього (читає
        перелік карток, поки його опитують; тік сам у мережу не ходить)."""
        if agent_cards.kind_of(e.row['card']) == 'team':
            self._stop_if_gone_team(e)
            return
        try:
            pins = self.host.read_pins_checked(e.space, e.task)
            if pins is None or not self.host.pins_there(e.space, e.task) or any(isinstance(p, dict) and p.get('id') == agent_cards.pin_of(e.row['card']) for p in pins):
                e.gone_ticks = 0
                return
            e.gone_ticks += 1
            if e.gone_ticks >= 2:
                e.gone_ticks = 0
                self.cancel_card(e.space, e.task, e.row['card'])
        except (HubError, OSError):
            pass

    def _forget_missing(self, space, task, pins, rows):
        """Розмови карток, чиї піни не знайшлись `GONE_DAYS` різних днів: у рядку — скільки таких днів і останній із них; погляд, що знайшов пін,
        стирає обидва. Локальні судяться за файлом задачі, командні — лише за повним читанням сховища. Дні, а не час: між поглядами файла не бачить ніхто, і годинник може стрибнути. Нема самого файла — не свідчить ні про що.
        `pins` — лише прочитані."""
        whole = self.team.whole(space, task)
        here = {'local': {p.get('id') for p in pins if isinstance(p, dict)} if self.host.pins_there(space, task) else None,
                'team': None if whole is None else {p.get('id') for p in whole[0] if isinstance(p, dict)}}
        day = int(time.time() // 86400)
        for key, row in rows.items():
            found = here.get(agent_cards.kind_of(key))
            if found is None:                   # нема з чого судити: ні файла, ні повного читання
                continue
            if agent_cards.pin_of(key) in found:
                if row.get('missing') is not None:
                    self.index.update(row['id'], missing=None, missingDay=None)
                continue
            seen = row.get('missing') or 0
            if agent_cards.kind_of(key) == 'team':       # день того читання, що не знайшло, а не того погляду: копія може бути вчорашньою
                day_of = int(whole[2] // 86400)
            else:
                day_of = day
            if day_of > (row.get('missingDay') or 0):      # лише пізніший день: годинник, що скаче через північ, не рахує двічі
                seen += 1
                self.index.update(row['id'], missing=seen, missingDay=day_of)
            if seen >= GONE_DAYS:
                try:
                    self.delete_chat(space, task, row['id'], card_too=True)
                except (HubError, OSError):
                    pass                                    # ще зайнята чи диск не пише: наступного разу

    def close_all(self, reason='shutdown'):
        """Усі процеси чатів — зупинити (перед перезапуском канваса: `execv` лишив би їх сиротами). Hub лишається робочим: чат відкриється знову."""
        entries = list(self._entries.values())
        chats = [x.chat for x in entries if x.chat]
        threads = [threading.Thread(target=self._close, args=(c, reason), name='agent-close', daemon=True) for c in chats]      # `close` до ~7 с на чат: паралельно
        for t in threads:
            t.start()
        for t in threads:
            t.join()                                   # `_close` сам обмежений (`_joined`)
        end = time.monotonic() + self.drain_s
        late = [x for x in entries if not self._drained(x, max(0.0, end - time.monotonic()))]      # `closed` і стани закриття дійшли до кільця й журналу ДО повернення
        if late:
            print('agent: some chat events were not processed in time', file=sys.stderr)

    def shutdown(self):
        """Вимкнення: нові процеси не стартують (`_stop`), потоки запуску, що вже йдуть, дочекано, ПОТІМ закрито чати, і ще раз — усе, що встигло ожити."""
        self._stop.set()
        with self._lock:
            self._wishes.clear()
        if self.models:                        # жива проба переліку моделей гине разом із канвасом
            self.models.close()
        end = time.monotonic() + STOP_JOIN_S
        with self._lock:
            starters = list(self._starters)
        for t in starters:
            t.join(max(0.1, end - time.monotonic()))
        self.close_all('shutdown')
        for x in list(self._entries.values()):         # останній прохід: чат, що ожив, поки йшло закриття
            if x.chat is not None and x.chat.pid() is not None:
                self._close(x.chat, 'shutdown')
        for e in list(self._entries.values()):
            self._stop_worker(e, max(0.1, end - time.monotonic()))
        if self._maint is not threading.current_thread():
            self._maint.join(max(0.1, end - time.monotonic()))


def forget_task_files(home, index, journal, space, task):
    """Те на диску, що лишає по собі задача в домі Deai. Без вузла агента теж: його після перезапуску канваса може ще не бути."""
    for chat_id in index.delete_task(space, task):
        journal.delete(chat_id)
        for name in (f'agent-{chat_id}.log', f'agent-{chat_id}.log.1'):
            try:
                os.remove(os.path.join(home, 'logs', name))
            except OSError:
                pass
