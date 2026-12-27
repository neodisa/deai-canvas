"""Вузол агента (`app/agent_hub.py`): черга слотів, один хід на задачу, пачка → хід → результати, автосинк, відкриті запити, ліміти."""
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import agent_batch  # noqa: E402
import agent_events  # noqa: E402
import agent_journal  # noqa: E402
import agent_routes  # noqa: E402
import agent_hub  # noqa: E402
import agent_runner  # noqa: E402
import agent_store  # noqa: E402
import agent_stream  # noqa: E402
import scenarios  # noqa: E402

SID = scenarios.SID


def wait_for(pred, timeout=8.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.01)
    return False


def pin(i, text='fix', status='open', agent_last=False):
    return {'id': i, 'text': text, 'status': status, 'meta': {'seq': 1}, 'thread': [],
            'replies': [{'text': 'q?', 'agent': True}] if agent_last else []}


class Runtime:
    """Рантайм у формі A1 (`snapshot`: `{state, ready, claude, auth}`), що запускає фальшивий `claude` сценарію через шов `launch_argv`."""

    def __init__(self, scenario, home, ready=True):
        self.scenario, self.ready, self.home = scenario, ready, home
        self.log = os.path.join(home, 'fake.log')
        self.sc = scenarios.write_scenario(home, scenario)

    def snapshot(self):
        return {'state': 'ready' if self.ready else 'no-claude', 'ready': self.ready, 'claude': {'found': self.ready}, 'auth': {'state': 'logged-in'}}

    def launch_argv(self):
        return scenarios.seam_argv(self.sc, self.log)

    def claude_path(self):
        return '/usr/bin/claude'


class Host:
    """Заглушка канваса: піни, шляхи, серцебиття, автосинк."""

    def __init__(self, root):
        self.root, self.pins, self.beats, self.syncs, self.reads = root, [], [], [], []
        self.sync_error = None
        self.sync_gate = None                           # `Event`: синк кінця ходу стоїть на ньому (довгий синк)
        self.sync_ends = []
        self.lock = threading.Lock()
        self.ways = {}
        self.external = False
        self.nofile = False                             # файла пінів задачі нема (git перемкнув гілку)
        self.renames = {}                               # задача → нова назва теки (імітація перейменування)
        self.gone = set()                               # задачі, теки яких уже нема

    def task_dir(self, space, task):
        if task in self.gone:
            return None
        d = os.path.join(self.root, space, self.renames.get(task, task))
        os.makedirs(d, exist_ok=True)
        return d

    def read_pins(self, space, task):
        self.reads.append(len(self.syncs))              # скільки автосинків було до цього читання: кінець ходу читає ПІСЛЯ синку
        return list(self.pins)

    def read_pins_checked(self, space, task):
        return None if getattr(self, 'unreadable', False) else self.read_pins(space, task)

    def pins_there(self, space, task):
        return not self.nofile

    def read_team(self, space, task):
        return 'off'

    def mcp_servers(self, space):
        return []

    def system_prompt(self, space, task, team=False):
        return 'agent mode'

    def skills_line(self, space):
        return ''

    def page_name(self, space, task, it, page):
        return None

    def shots_dir(self, space, task):
        return None

    def external_working(self, space, task):
        return self.external

    def get_way(self, space):
        return self.ways.get(space)

    def set_way(self, space, way):
        if space == 'ghost':
            err = ValueError('unknown-space')
            err.code = 'unknown-space'
            raise err
        self.ways[space] = way

    def tasks(self, space):
        return ['t']

    def beat(self, space, task, status, session):
        with self.lock:
            self.beats.append((space, task, status))

    def autosync(self, space, task):
        with self.lock:
            self.syncs.append((space, task))
        if self.sync_gate is not None:
            self.sync_gate.wait(5)
        with self.lock:
            self.sync_ends.append((space, task))
        if self.sync_error:
            raise self.sync_error


class BridgeServer:
    """Канвас для моста дозволів у тестах: слухає на вільному порту й віддає запит НАСПРАВДІ `agent_routes.bridge` (як `serve.py`)."""

    def __init__(self, hub_getter):
        outer = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
                st, out = agent_routes.bridge(hub_getter(), self.headers, body)
                data = json.dumps(out).encode()
                self.send_response(st)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, args=(0.01,), daemon=True).start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class Base(unittest.TestCase):
    def no_worker_left(self, before):
        left = [t for t in threading.enumerate() if t not in before and t.name.startswith('agent-events-')]
        for t in left:
            t.join(2)
        self.assertEqual([t.name for t in left if t.is_alive()], [], 'потік подій пережив свій хаб і завадить іншим тестам')

    def make(self, scenario='turn_text', log=False, **kw):
        home = tempfile.mkdtemp(prefix='hub-')
        self.addCleanup(shutil.rmtree, home, True)
        self.home = home
        self.host = Host(home)
        self.runtime = Runtime(scenario, home)
        self.log = self.runtime.log
        self.bridge = BridgeServer(lambda: self.hub)
        self.addCleanup(self.bridge.stop)
        self.hub = agent_hub.Hub(home=home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(home),
                                 defaults=agent_store.Defaults(home), **dict({'tick_s': 3600, 'canvas_port': lambda: self.bridge.port}, **kw))
        self.addCleanup(self.no_worker_left, set(threading.enumerate()))     # зареєстровано раніше — біжить після `shutdown`
        self.addCleanup(self.hub.shutdown)
        return self.hub

    def turn_state(self, space, task, tid):
        return self.hub.store(self.host.task_dir(space, task)).get(tid)['state']

    def finished(self, space, task, tid, timeout=8.0):
        """Хід закінчився ПОВНІСТЮ: стан у сховищі остаточний (`_finish` пише його ПЕРШИМ), а подія `turn`, серцебиття, `preview` і `_release` уже
        позаду (`busy()` стає 0 лише після них). Читати кільце, індекс чи серцебиття після самого `turn_state` — гонка."""
        return wait_for(lambda: self.turn_state(space, task, tid) in ('done', 'partial', 'cancelled', 'failed') and self.hub.busy() == 0, timeout)

    def chat_of(self, space, task, chat_id=None):
        chat_id = chat_id or self.hub.current_chat(space, task)
        return self.hub._chat_of(self.hub._entry(space, task, chat_id))

    def running(self, space, task, text='go'):
        """Хід, що чекає запит дозволу (сценарій `cancel`): чат у `waiting`, хід `running`."""
        t = self.hub.send(space, task, text)
        self.assertTrue(wait_for(lambda: self.turn_state(space, task, t['id']) == 'running'))
        self.assertTrue(wait_for(lambda: self.chat_of(space, task).state == 'waiting'))
        return t

    def log_lines(self):
        try:
            with open(self.log, encoding='utf-8') as f:
                return [json.loads(ln) for ln in f if ln.strip()]
        except FileNotFoundError:                          # ні один процес не запускався
            return []


class Send(Base):
    def test_send_runs_turn_and_commits_before_finish(self):
        hub = self.make()
        self.host.pins = [pin('c-1')]
        hub.store(self.host.task_dir('s', 't')).add(['c-1'])
        turn = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', turn['id']))
        self.assertEqual(self.host.syncs, [('s', 't')])
        self.assertEqual(self.host.reads[-1], 1, 'результати пінів читаються ПІСЛЯ автосинку')
        self.assertEqual(hub.busy(), 0)
        self.assertIn(('s', 't', 'done'), self.host.beats)

    def test_an_unreadable_pins_file_at_the_end_of_a_chat_turn_does_not_call_the_comments_deleted(self):
        hub = self.make()
        self.host.pins, self.host.sync_gate = [pin('c-1')], threading.Event()
        store = hub.store(self.host.task_dir('s', 't'))
        store.add(['c-1'])
        turn = hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: self.host.syncs))
        self.host.pins, self.host.unreadable = [], True          # файл зіпсували під час ходу
        self.host.sync_gate.set()
        self.assertTrue(self.finished('s', 't', turn['id']))
        self.assertEqual(store.get(turn['id'])['results'], {'c-1': 'back'})

    def test_a_failing_sync_never_blocks_the_turn_end_and_only_the_exception_name_is_logged(self):
        hub = self.make()
        self.host.sync_error = RuntimeError('token=SECRET-VALUE in https://x/y')
        with mock.patch('sys.stderr', io.StringIO()) as err:
            turn = hub.send('s', 't', 'go')
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', turn['id']) in ('done', 'partial')))
        self.assertIn('RuntimeError', err.getvalue())
        self.assertNotIn('SECRET-VALUE', err.getvalue())
        self.assertTrue(wait_for(lambda: hub.busy() == 0))

    def test_empty_send_refused(self):
        hub = self.make()
        with self.assertRaises(agent_hub.HubError) as c:
            hub.send('s', 't', '   ')
        self.assertEqual(c.exception.code, 'empty')
        self.assertEqual(hub.index.list('s', 't'), [], 'порожня відправка не заводить порожнього чату')

    def test_a_failed_open_shows_one_error_with_its_real_kind_and_no_second_process_card(self):
        hub = self.make('gone')
        cid = hub.new_chat('s', 't')['id']
        hub.index.update(cid, sessionId=SID)                        # чат із сесією, якої `claude` більше не має (`--resume` → «No conversation found» → `gone`)
        with mock.patch('sys.stderr', io.StringIO()):
            t1 = hub.send('s', 't', 'go', cid)
            self.assertTrue(self.finished('s', 't', t1['id']))
        evs = hub.ring('s', 't', cid).since(0)
        self.assertEqual([e['kind'] for e in evs if e['type'] == 'error'], ['gone'], 'одна картка, а не «gone» і «process»')
        self.assertEqual([e['error'] for e in evs if e['type'] == 'turn' and e.get('phase') == 'end'], ['gone'])
        self.assertEqual(self.turn_state('s', 't', t1['id']), 'failed')

    def test_a_turn_with_no_text_and_no_pins_left_is_cancelled_and_never_sent(self):
        hub = self.make('turn_text', log=True)
        hub.store(self.host.task_dir('s', 't')).add(['c-1'])        # пін у пачці, але з задачі його вже видалено (`host.pins` порожній)
        t1 = hub.send('s', 't', '')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertEqual(self.turn_state('s', 't', t1['id']), 'cancelled')
        self.assertEqual([m for m in self.log_lines() if m['kind'] == 'user'], [])           # процес про цей хід не чув

    def test_runtime_not_ready_refused(self):
        hub = self.make()
        hub.runtime.ready = False
        with self.assertRaises(agent_hub.HubError) as c:
            hub.send('s', 't', 'go')
        self.assertEqual(c.exception.code, 'runtime-not-ready')

    def test_turn_end_event_carries_results(self):
        hub = self.make()
        turn = hub.send('s', 't', 'go')
        chat = hub.current_chat('s', 't')
        self.assertTrue(self.finished('s', 't', turn['id']))
        evs = hub.ring('s', 't', chat).since(0)
        ends = [e for e in evs if e.get('type') == 'turn' and e.get('phase') == 'end']
        self.assertEqual(ends[-1]['state'], 'done')

    def test_pins_are_hashed_when_the_turn_starts_not_when_it_is_sent(self):
        hub = self.make('long_perm')
        self.host.pins = [pin('c-9', text='first')]
        self.running('s', 't', 'one')
        hub.store(self.host.task_dir('s', 't')).add(['c-9'])
        second = hub.send('s', 't', 'two')
        self.assertEqual(hub.batch_view('s', 't')['turns'][-1]['reason'], 'task')
        self.host.pins = [pin('c-9', text='edited while queued')]               # правка ДО старту ходу
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', second['id']) == 'running'))
        self.assertEqual(hub.batch_view('s', 't')['edited'], [], 'агент отримав уже новий текст')
        self.host.pins = [pin('c-9', text='edited again')]
        self.assertEqual(hub.batch_view('s', 't')['edited'], ['c-9'])
        hub.cancel('s', 't')


class OpeningCommands(Base):
    """B3a: меню «/» не порожнє до першого ходу. Перелік дозволених команд віддає ХАБ на відкритті чату, ПІСЛЯ `_replay` (кільце з подією не відтворюється),
    а не нормалізатор на першому `config`: новий чат `config` до першого відправлення не шле."""

    def types(self, hub, cid):
        return [e['type'] for e in hub.ring('s', 't', cid).since(0)]

    def test_a_new_chat_opened_without_any_config_has_exactly_one_commands_event(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        hub.open_chat('s', 't', cid)
        evs = [e for e in hub.ring('s', 't', cid).since(0) if e['type'] == 'commands']
        self.assertEqual(len(evs), 1)
        self.assertEqual([c['name'] for c in evs[0]['commands']], list(agent_events.COMMANDS_ALLOWED))
        self.assertEqual(self.types(hub, cid).count('config'), 0, 'чат не стартував: config нема, перелік усе одно є')

    def test_a_second_attach_adds_nothing(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        hub.open_chat('s', 't', cid)
        hub.open_chat('s', 't', cid)
        self.assertEqual(self.types(hub, cid).count('commands'), 1)

    def test_a_resumed_chat_keeps_its_history_first_and_gets_the_list_once_after_it(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        hub.shutdown()
        index = agent_store.ChatIndex(self.home)
        index.update(cid, sessionId=None)                          # процес не піднімається: лишається саме відкриття й відтворення
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=index, defaults=hub.defaults, tick_s=3600,
                             canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        hub2.open_chat('s', 't', cid)
        types = self.types(hub2, cid)
        self.assertEqual(types[0], 'history', 'відкривальний перелік не стоїть перед відтворенням: тоді кільце вважалося б непорожнім і історія пропала б')
        self.assertIn('user', types)
        self.assertEqual(types.count('commands'), 1)
        self.assertGreater(types.index('commands'), types.index('user'))
        hub2.open_chat('s', 't', cid)
        self.assertEqual(self.types(hub2, cid).count('commands'), 1)

    def test_the_send_path_opens_the_chat_with_the_list_before_the_first_config(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        types = self.types(hub, hub.current_chat('s', 't'))
        self.assertIn('commands', types)
        if 'config' in types:
            self.assertLess(types.index('commands'), types.index('config'))


class ContextView(Base):
    """Чип «Контекст» на справжньому хабі (план D2): розмова, яка вже чула контекст, і той, що змінився."""

    def pack(self, path):
        snap = {'folders': [{'path': path, 'state': 'ok', 'claudeMd': None}], 'skills': [], 'pipeline': None}
        return {'snap': snap, 'folders': [path], 'answered': [path], 'held': [path], 'allow': [f'Read(/{path}/**)'], 'deny': []}

    def test_the_view_follows_what_the_conversation_was_told(self):
        hub = self.make('turn_text')
        now = [self.pack('/w/a')]
        asked = []
        self.host.context = lambda space: asked.append(space) or now[0]
        self.host.context_panel = lambda space, found: {'has': True, 'skills': []}
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        d = hub.context_view('s', 't', cid)
        self.assertEqual((d['has'], d['pending'], d['way']), (True, False, hub.way('s')))
        self.assertTrue(hub.index.get(cid).get('ctx'), 'що сказано розмові, лежить у переліку чатів')
        now[0] = self.pack('/w/b')
        self.assertTrue(hub.context_view('s', 't', cid)['pending'])
        with self.assertRaises(agent_hub.HubError):
            hub.context_view('s', 't', 'a-000000000000')
        self.assertEqual(set(asked), {'s'}, 'контекст — простору цієї розмови')


    def test_what_the_conversation_was_told_survives_a_restart_of_the_canvas(self):
        hub = self.make('turn_text')
        self.host.context = lambda space: self.pack('/w/a')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        told, items = hub.index.get(cid)['ctx'], hub.index.get(cid)['items']
        hub.shutdown()
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                             defaults=hub.defaults, tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        hub2.open_chat('s', 't', cid)
        self.assertTrue(wait_for(lambda: hub2._entries[cid].chat is not None and hub2._entries[cid].chat.state == 'idle'))
        self.assertEqual((hub2._entries[cid].chat.spec.ctx, hub2._entries[cid].chat.spec.items), (told, items))


class Remembered(Base):
    """Індекс чатів не записався (диск повний): памʼятаємо лише те, що лягло, тож наступний хід пише знову."""

    def test_what_did_not_reach_the_index_is_written_with_the_next_turn(self):
        hub = self.make('turn_text')
        self.host.context = lambda space: ContextView.pack(None, '/w/a')
        real, broken, refused = hub.index.update, [True], []

        def update(chat_id, **fields):
            if broken[0] and set(fields) & {'sessionId', 'ctx', 'items', 'always'}:
                refused.append(sorted(fields))
                raise OSError('disk full')
            return real(chat_id, **fields)
        hub.index.update = update
        first = hub.send('s', 't', 'go')['id']
        self.assertTrue(self.finished('s', 't', first))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        cid = hub.current_chat('s', 't')
        hub._drained(hub._entries[cid])
        self.assertTrue(refused, 'запис справді не вдався')
        self.assertFalse(hub.index.get(cid).get('ctx'))
        broken[0] = False
        second = hub.send('s', 't', 'again')['id']
        self.assertTrue(self.finished('s', 't', second))
        self.assertTrue(wait_for(lambda: hub.index.get(cid).get('ctx')))
        row = hub.index.get(cid)
        self.assertEqual(row['sessionId'], hub._entries[cid].chat.spec.session_id)
        self.assertEqual(row['ctx'], hub._entries[cid].chat.spec.ctx)


class Persistence(Base):
    def test_the_session_id_and_preview_are_stored_and_a_second_hub_reopens_the_chat_with_resume_and_the_journal(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        row = hub.index.get(cid)
        self.assertEqual((row['sessionId'], row['preview']), (SID, 'Done it'))
        hub.shutdown()
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                             defaults=hub.defaults, tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        hub2.open_chat('s', 't', cid)
        self.assertTrue(wait_for(lambda: hub2._entries[cid].chat is not None and hub2._entries[cid].chat.state == 'idle'))
        self.assertTrue(wait_for(lambda: len([m for m in self.log_lines() if m['kind'] == 'argv']) == 2))     # процес записує свої прапори вже після запуску
        argvs = [m['msg'] for m in self.log_lines() if m['kind'] == 'argv']
        self.assertNotIn('--resume', argvs[0])
        self.assertEqual(argvs[-1][argvs[-1].index('--resume') + 1], SID)
        evs = hub2.ring('s', 't', cid).since(0)
        self.assertEqual(evs[0]['type'], 'history', 'UI скидає показане ДО відтворення розмови')
        self.assertEqual(evs[0]['phase'], 'reload')
        replayed = [e for e in evs[1:] if e.get('replay')]
        self.assertTrue(replayed and all(e.get('replay') for e in evs[1:] if e['type'] in ('user', 'text', 'tool', 'turn')))
        self.assertIn('user', [e['type'] for e in replayed])
        self.assertEqual([e['text'] for e in replayed if e['type'] == 'text'], ['Done it'])

    def test_opening_a_closed_chat_without_a_session_still_shows_its_journal(self):
        """Процес не піднімається (нема сесії для `--resume`), але історія з журналу вже в кільці: показує її `open_chat`, а не відкриття процесу."""
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        hub.shutdown()
        index = agent_store.ChatIndex(self.home)
        index.update(cid, sessionId=None)
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=index, defaults=hub.defaults, tick_s=3600,
                             canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        hub2.open_chat('s', 't', cid)
        evs = hub2.ring('s', 't', cid).since(0)
        self.assertEqual(evs[0]['type'], 'history')
        self.assertIn('user', [e['type'] for e in evs])

    def test_the_history_comes_from_the_journal_not_from_claude_and_is_replayed_once(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        saved = hub.journal.replay(cid)
        self.assertIn('user', [e['type'] for e in saved])
        self.assertNotIn('state', [e['type'] for e in saved], 'стани й картки живуть лише з процесом')
        hub.open_chat('s', 't', cid)                                  # кільце не порожнє: історія вже в ньому, друге відтворення дало б дублі
        self.assertEqual([e['type'] for e in hub.ring('s', 't', cid).since(0)].count('history'), 0)

    def seed(self, hub, events):
        cid = hub.new_chat('s', 't')['id']
        for ev in events:
            hub.journal.append(cid, ev)
        return cid

    USER = {'type': 'user', 'text': 'go', 'turn': 't-1', 'pins': []}
    START = {'type': 'turn', 'phase': 'start', 'id': 't-1'}

    def test_a_journal_that_ends_inside_a_turn_is_closed_when_it_is_replayed_and_the_next_replay_agrees(self):
        """Канвас упав посеред ходу: у журналі початок без кінця. Чат не лишається «в роботі» назавжди: хід `failed`, інструменти «зупинені»."""
        hub = self.make()
        tool = {'type': 'tool', 'kind': 'read', 'title': 'Read a', 'locations': ['a'], 'fold': False}
        cid = self.seed(hub, [self.USER, self.START, dict(tool, id='x1', status='in_progress', tail='', kind='execute', title='sleep 99', locations=[]),
                              dict(tool, id='x2', status='in_progress', tail=''), dict(tool, id='x2', status='completed', tail='ok')])
        hub.open_chat('s', 't', cid)
        evs = [x for x in hub.ring('s', 't', cid).since(0) if x['type'] != 'commands']        # B3a: відкривальний перелік команд іде після відтворення, поза історією
        self.assertEqual([(x['type'], x.get('id'), x.get('status') or x.get('state')) for x in evs[-2:]], [('tool', 'x1', 'stopped'), ('turn', 't-1', 'failed')])
        self.assertEqual(evs[-2]['title'], 'sleep 99', 'закритий виклик лишається тією ж карткою')
        end = evs[-1]
        self.assertEqual((end['phase'], end['stopReason'], end['error'], end['cancelled'], end['replay']), ('end', 'error', 'process', False, True))
        self.assertEqual([x['status'] for x in evs if x['type'] == 'tool' and x['id'] == 'x2'], ['in_progress', 'completed'], 'виклик із результатом не чіпаємо')
        saved = hub.journal.replay(cid)
        self.assertEqual([(x['type'], x.get('status') or x.get('phase')) for x in saved[-2:]], [('tool', 'stopped'), ('turn', 'end')], 'журнал теж дописано')
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=hub.defaults,
                             tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        hub2.open_chat('s', 't', cid)
        self.assertEqual(len(hub.journal.replay(cid)), len(saved), 'друге відтворення нічого не додає')
        self.assertEqual([x['phase'] for x in hub2.ring('s', 't', cid).since(0) if x['type'] == 'turn'], ['start', 'end'])

    def test_a_journal_whose_last_turn_ended_or_that_has_no_turn_is_replayed_as_it_is(self):
        hub = self.make()
        done = self.seed(hub, [self.USER, self.START, {'type': 'turn', 'phase': 'end', 'id': 't-1', 'state': 'done'}])
        hub.open_chat('s', 't', done)
        self.assertEqual([x['type'] for x in hub.ring('s', 't', done).since(0)], ['history', 'user', 'turn', 'turn', 'commands'])
        hub.journal.delete(done)
        hub.index.delete(done)
        bare = self.seed(hub, [self.USER])
        hub.open_chat('s', 't', bare)
        self.assertEqual([x['type'] for x in hub.ring('s', 't', bare).since(0)], ['history', 'user', 'commands'])
        self.assertEqual(len(hub.journal.replay(bare)), 1)

    def test_a_chat_without_a_session_gets_no_history_marker_after_a_restart(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        hub.open_chat('s', 't', cid)
        self.assertEqual([e['type'] for e in hub.ring('s', 't', cid).since(0)], ['commands'], 'історії нема; лишається тільки відкривальний перелік команд (B3a)')

    def test_a_new_chat_without_a_session_gets_no_history_marker(self):
        hub = self.make()
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertNotIn('history', [e['type'] for e in hub.ring('s', 't', hub.current_chat('s', 't')).since(0)])

    def test_preview_is_the_last_agent_text_of_the_turn(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertEqual(hub.index.get(hub.current_chat('s', 't'))['preview'], 'Done it')


class Slots(Base):
    def test_second_turn_on_same_task_waits_for_task(self):
        hub = self.make('long_perm')
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'running'))
        t2 = hub.send('s', 't', 'two')
        self.assertEqual(t2['state'], 'queued')
        self.assertEqual(hub.batch_view('s', 't')['turns'][-1]['reason'], 'task')
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'cancelled'))

    def test_a_queued_turn_names_the_chat_it_is_waiting_for_and_a_slot_wait_names_nobody(self):
        hub = self.make('long_perm', max_live=2)
        self.running('s', 't', 'Fix the header')
        first = hub.current_chat('s', 't')
        other = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'two', other)
        turns = hub.batch_view('s', 't')['turns']
        self.assertEqual([(q['state'], q['reason'], q['waitingFor']) for q in turns],
                         [('running', None, None), ('queued', 'task', {'chat': first, 'title': 'Fix the header'})])
        self.running('s', 'u')
        hub.send('s', 'v', 'go')                                  # дві задачі йдуть, третя чекає слота, а не задачі
        self.assertEqual(hub.batch_view('s', 'v')['turns'][0]['reason'], 'slot')
        self.assertIsNone(hub.batch_view('s', 'v')['turns'][0]['waitingFor'])
        hub.stop_all()

    def test_fourth_task_waits_for_slot_and_starts_by_itself(self):
        hub = self.make('long_perm', max_live=3)
        tids = {}
        for n in 'abc':
            tids[n] = hub.send('s', n, 'go')['id']
            self.assertTrue(wait_for(lambda n=n: self.turn_state('s', n, tids[n]) == 'running'))
        d = hub.send('s', 'd', 'go')
        self.assertEqual(d['state'], 'queued')
        self.assertEqual(hub.batch_view('s', 'd')['turns'][0]['reason'], 'slot')
        hub.cancel('s', 'a')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 'd', d['id']) == 'running'))
        self.assertEqual(hub._reason, {})                                      # стартував — причини очікування не лишилось

    def test_cancel_right_after_send_still_stops_the_turn(self):
        """Хід уже взято з черги (`_pump`), але потік старту ще нічого не зробив: «Стоп» знаходить хід і не губиться."""
        hub = self.make('long_perm')
        real = hub._start
        hub._start = lambda item: (time.sleep(0.4), real(item))
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(hub.cancel('s', 't'))
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'cancelled'))
        self.assertTrue(wait_for(lambda: hub.busy() == 0))

    def test_a_stop_pressed_while_the_prompt_is_being_sent_still_cancels(self):
        hub = self.make('long_perm')
        real = agent_runner.Chat.run_turn

        def sending(chat, blocks, on_end=None):
            t = real(chat, blocks, on_end)
            next(iter(hub._entries.values())).cancel_flag = True               # «Стоп» натиснули вже після останньої перевірки `_start`
            return t
        with mock.patch.object(agent_runner.Chat, 'run_turn', sending):
            t1 = hub.send('s', 't', 'go')
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'cancelled'))
        self.assertTrue(wait_for(lambda: hub.busy() == 0))

    def test_cancel_queue_returns_pins_and_text_and_forgets_the_reason(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        self.host.pins = [pin('c-9')]
        hub.store(self.host.task_dir('s', 't')).add(['c-9'])
        hub.send('s', 't', 'second')
        self.assertEqual(len(hub._reason), 1)
        got = hub.cancel_queue('s', 't')
        self.assertEqual(got['text'], 'second')
        self.assertEqual(hub.batch_view('s', 't')['pending'], ['c-9'])
        self.assertEqual(hub._reason, {})
        hub.cancel('s', 't')

    def test_a_send_from_another_chat_queues_its_own_turn(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        first = hub.current_chat('s', 't')
        other = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'two', first)
        self.assertEqual([q['chat'] for q in hub._queue], [first])
        hub.send('s', 't', 'three', other)
        self.assertEqual([q['chat'] for q in hub._queue], [first, other])
        self.assertEqual(len(hub.store(self.host.task_dir('s', 't')).snapshot()['turns']), 3)
        hub.cancel('s', 't')

    def blocked_open(self, hub):
        """Відкриття чату стоїть на `gate`, доки тест його не відпустить: вікно «хід віддано `_start`, а в сховищі він ще `queued`» тримається
        детерміновано, без сну. `entered` — старт дійшов до `_open`."""
        real, gate, entered = hub._open, threading.Event(), threading.Event()

        def held(e):
            entered.set()
            self.assertTrue(gate.wait(8))
            return real(e)
        hub._open = held
        return gate, entered

    def prompts(self):
        return [json.dumps(m) for m in self.users_in_log()]

    def users_in_log(self):
        return [json.loads(m['msg']) for m in self.log_lines() if m['kind'] == 'user']

    def test_a_send_from_another_chat_in_the_start_window_never_merges_into_the_starting_turn(self):
        hub = self.make('turn_text')
        gate, entered = self.blocked_open(hub)
        a = hub.current_chat('s', 't') or hub.new_chat('s', 't')['id']
        b = hub.new_chat('s', 't')['id']
        ta = hub.send('s', 't', 'TEXT-A', a)
        self.assertTrue(entered.wait(8))
        self.assertEqual(hub._running[('s', 't')], ta['id'])
        tb = hub.send('s', 't', 'TEXT-B', b)
        self.assertNotEqual(tb['id'], ta['id'], 'відправка з іншого чату створює свій хід')
        store = hub.store(self.host.task_dir('s', 't'))
        self.assertEqual([(t['chat'], t['text'], t['state']) for t in store.snapshot()['turns']], [(a, 'TEXT-A', 'queued'), (b, 'TEXT-B', 'queued')])
        gate.set()
        self.assertTrue(self.finished('s', 't', ta['id']))
        self.assertTrue(self.finished('s', 't', tb['id']))
        turns = store.snapshot()['turns']
        self.assertEqual([(t['chat'], t['text']) for t in turns], [(a, 'TEXT-A'), (b, 'TEXT-B')])
        sent = self.prompts()
        self.assertEqual(len(sent), 2)
        self.assertIn('TEXT-A', sent[0])
        self.assertNotIn('TEXT-B', sent[0], 'текст чату B не потрапляє в процес чату A')
        self.assertIn('TEXT-B', sent[1])

    def test_a_send_from_the_same_chat_in_the_start_window_still_merges_into_the_starting_turn(self):
        hub = self.make('turn_text')
        gate, entered = self.blocked_open(hub)
        a = hub.new_chat('s', 't')['id']
        ta = hub.send('s', 't', 'TEXT-A', a)
        self.assertTrue(entered.wait(8))
        again = hub.send('s', 't', 'TEXT-A2', a)
        self.assertEqual(again['id'], ta['id'])
        gate.set()
        self.assertTrue(self.finished('s', 't', ta['id']))
        self.assertEqual(len(hub.store(self.host.task_dir('s', 't')).snapshot()['turns']), 1)
        sent = self.prompts()
        self.assertEqual(len(sent), 1)
        self.assertIn('TEXT-A', sent[0])
        self.assertIn('TEXT-A2', sent[0])

    def test_a_cancel_in_the_start_window_takes_the_new_turn_and_the_starting_one_runs(self):
        hub = self.make('turn_text')
        gate, entered = self.blocked_open(hub)
        a = hub.new_chat('s', 't')['id']
        b = hub.new_chat('s', 't')['id']
        ta = hub.send('s', 't', 'TEXT-A', a)
        self.assertTrue(entered.wait(8))
        tb = hub.send('s', 't', 'TEXT-B', b)
        got = hub.cancel_queue('s', 't')
        self.assertEqual((got['id'], got['text']), (tb['id'], 'TEXT-B'))
        self.assertEqual([q['turn'] for q in hub._queue], [], 'у черзі лишився б лише скасований')
        gate.set()
        self.assertTrue(self.finished('s', 't', ta['id']))
        self.assertEqual(self.turn_state('s', 't', ta['id']), 'done')
        self.assertEqual(len(self.prompts()), 1)

    def test_the_cancel_hands_the_starting_turn_to_the_store_as_sealed(self):
        """White-box за задумом. Порядок ходів сам робить «останній queued» новим ходом, тож за поведінкою `sealed` у × тут надлишковий; але це контракт зі сховищем
        (запечатаний хід — не ціль ×), і він має триматися, якщо порядок колись зміниться."""
        hub = self.make('turn_text')
        gate, entered = self.blocked_open(hub)
        a = hub.new_chat('s', 't')['id']
        b = hub.new_chat('s', 't')['id']
        ta = hub.send('s', 't', 'TEXT-A', a)
        self.assertTrue(entered.wait(8))
        hub.send('s', 't', 'TEXT-B', b)
        seen = []
        real = agent_batch.BatchStore.cancel_queued

        def spy(store, sealed=()):
            seen.append(set(sealed))
            return real(store, sealed)
        with mock.patch.object(agent_batch.BatchStore, 'cancel_queued', spy):
            hub.cancel_queue('s', 't')
        self.assertEqual(seen, [{ta['id']}])
        gate.set()
        self.assertTrue(self.finished('s', 't', ta['id']))

    def test_a_send_from_another_chat_while_the_owner_chat_is_going_away_gets_its_own_turn(self):
        """Хід віддано `_start`, а чат A видаляється (`_pump` не поставив `turn_id`): власника ходу не знайти, але хід однаково запечатаний."""
        hub = self.make('turn_text')
        a = hub.new_chat('s', 't')['id']
        b = hub.new_chat('s', 't')['id']
        held = []
        hub._spawn = lambda target, args, name: held.append((target, args))
        ta = hub.send('s', 't', 'TEXT-A', a)
        owner = hub._entry('s', 't', a)
        owner.deleting, owner.turn_id = True, None                       # видаляється після відправки: саму відправку в таку розмову сервер відхиляє (C1 R-3)
        tb = hub.send('s', 't', 'TEXT-B', b)
        self.assertNotEqual(tb['id'], ta['id'])
        self.assertEqual(tb['text'], 'TEXT-B')
        del hub._spawn
        for target, args in held:
            target(*args)
        self.assertTrue(self.finished('s', 't', tb['id']))
        self.assertEqual(self.turn_state('s', 't', ta['id']), 'failed')
        sent = self.prompts()
        self.assertEqual(len(sent), 1)
        self.assertIn('TEXT-B', sent[0])
        self.assertNotIn('TEXT-A', sent[0])

    def test_an_empty_send_from_another_chat_in_the_start_window_is_refused_and_makes_no_turn(self):
        hub = self.make('turn_text')
        gate, entered = self.blocked_open(hub)
        a = hub.new_chat('s', 't')['id']
        b = hub.new_chat('s', 't')['id']
        ta = hub.send('s', 't', 'TEXT-A', a)
        self.assertTrue(entered.wait(8))
        with self.assertRaises(agent_hub.HubError) as c:
            hub.send('s', 't', '  ', b)
        self.assertEqual(c.exception.code, 'empty')
        self.assertEqual([t['id'] for t in hub.store(self.host.task_dir('s', 't')).snapshot()['turns']], [ta['id']])
        gate.set()
        self.assertTrue(self.finished('s', 't', ta['id']))

    def test_a_fresh_hub_has_taken_the_process_stamp_so_ps_never_runs_under_its_lock(self):
        with mock.patch.object(agent_batch, 'own_stamp', wraps=agent_batch.own_stamp) as spy:
            self.make('turn_text')
        self.assertTrue(spy.called)

    def test_a_cancel_with_only_the_starting_turn_queued_still_takes_it(self):
        hub = self.make('turn_text')
        gate, entered = self.blocked_open(hub)
        a = hub.new_chat('s', 't')['id']
        ta = hub.send('s', 't', 'TEXT-A', a)
        self.assertTrue(entered.wait(8))
        got = hub.cancel_queue('s', 't')
        self.assertEqual(got['id'], ta['id'])
        gate.set()
        self.assertTrue(wait_for(lambda: hub.busy() == 0))

    def test_the_store_queue_runs_under_the_hub_lock_so_the_seal_cannot_go_stale(self):
        hub = self.make('turn_text')
        free = []
        real = agent_batch.BatchStore.queue

        def spy(store, chat, text, sealed=(), **kw):
            got = []

            def probe():                                   # інший потік: замок хаба тримає той, хто зараз у `queue`, тож узяти його не вдасться
                ok = hub._lock.acquire(blocking=False)
                got.append(ok)
                if ok:
                    hub._lock.release()
            th = threading.Thread(target=probe)
            th.start()
            th.join(5)
            free.extend(got)
            return real(store, chat, text, sealed, **kw)
        with mock.patch.object(agent_batch.BatchStore, 'queue', spy):
            t = hub.send('s', 't', 'go')
        self.assertEqual(free, [False], 'store.queue іде під замком хаба: інший потік його не бере')
        self.assertTrue(self.finished('s', 't', t['id']))

    def test_a_queue_cancelled_while_the_turn_is_starting_ends_as_cancelled_without_a_crash(self):
        hub = self.make('long_perm')
        real = hub._start
        hub._start = lambda item: (time.sleep(0.4), real(item))
        self.host.pins = [pin('c-9')]
        hub.store(self.host.task_dir('s', 't')).add(['c-9'])
        hub.send('s', 't', 'go')
        got = hub.cancel_queue('s', 't')             # хід ще в store як `queued`: × на черзі встигає раніше за старт
        self.assertEqual(got['pins'], ['c-9'])
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        ends = [e for e in hub.ring('s', 't', hub.current_chat('s', 't')).since(0) if e.get('type') == 'turn' and e.get('phase') == 'end']
        self.assertEqual([(e['stopReason'], e['cancelled']) for e in ends], [('cancelled', True)])
        self.assertEqual(hub.batch_view('s', 't')['pending'], ['c-9'])

    def test_a_chat_deleted_while_its_turn_waits_fails_the_turn_and_frees_the_slot(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        other = hub.new_chat('s', 't')['id']
        self.host.pins = [pin('c-9')]
        hub.store(self.host.task_dir('s', 't')).add(['c-9'])
        second = hub.send('s', 't', 'two', other)
        with self.assertRaises(agent_hub.HubError) as refused:
            hub.delete_chat('s', 't', other)                      # у черзі є хід цього чату: видалення відмовляє
        self.assertEqual(refused.exception.code, 'busy')
        hub._entry('s', 't', other).deleting = True               # а чат, що ВСЕ ЖЕ видаляється (мітку ставить `delete_chat`), ходу не отримує
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', second['id']) == 'failed'))
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertEqual(hub.batch_view('s', 't')['pending'], ['c-9'])

    def test_stop_all_returns_the_queued_text_and_cancels_the_running_turn(self):
        hub = self.make('long_perm')
        t1 = self.running('s', 't', 'one')
        hub.send('s', 't', 'the draft')
        back = hub.stop_all()
        self.assertEqual(back, [{'space': 's', 'task': 't', 'text': 'the draft'}])
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'cancelled'))
        self.assertTrue(wait_for(lambda: hub.busy() == 0))


class StopTask(Base):
    def test_stop_task_cancels_the_turn_clears_the_queue_and_stops_the_process(self):
        hub = self.make('long_perm')
        t1 = self.running('s', 't', 'one')
        hub.send('s', 't', 'queued')
        chat = self.chat_of('s', 't')
        pid = chat.pid()
        self.assertTrue(hub.stop_task('s', 't', wait_s=8))
        self.assertEqual(self.turn_state('s', 't', t1['id']), 'cancelled')
        self.assertEqual(chat.state, 'closed')
        self.assertEqual(hub.busy(), 0)
        with self.assertRaises(ProcessLookupError):
            os.kill(pid, 0)

    def test_stop_task_returns_when_the_turn_has_ended_not_after_the_whole_budget(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        t0 = time.monotonic()
        self.assertTrue(hub.stop_task('s', 't', wait_s=30))
        self.assertLess(time.monotonic() - t0, 15)

    def test_stop_task_leaves_other_tasks_alone(self):
        hub = self.make('long_perm')
        self.running('s', 'a')
        tb = self.running('s', 'b')
        hub.stop_task('s', 'a', wait_s=8)
        self.assertEqual(self.turn_state('s', 'b', tb['id']), 'running')
        hub.cancel('s', 'b')

    def test_a_turn_that_does_not_end_in_time_is_cut_by_closing_the_chat(self):
        hub = self.make('long_perm')
        t1 = self.running('s', 't', 'one')
        chat = self.chat_of('s', 't')
        hub.cancel = lambda space, task: True                   # агент «не чує» скасування
        self.assertFalse(hub.stop_task('s', 't', wait_s=0.3))
        self.assertEqual(chat.state, 'closed')
        del hub.cancel
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertIn(self.turn_state('s', 't', t1['id']), ('failed', 'cancelled'))

    def test_stop_task_on_an_idle_task_is_a_noop(self):
        hub = self.make()
        self.assertTrue(hub.stop_task('s', 't', wait_s=1))


class Review(Base):
    def test_open_asks_are_dropped_when_the_turn_ends_the_chat_closes_or_fails(self):
        hub = self.make('long_perm')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: len(hub.asks()) == 1))
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'cancelled'))
        self.assertEqual(hub.asks(), [], 'кінець ходу')
        e = next(iter(hub._entries.values()))
        for kind, payload in (('closed', {}), ('state', {'state': 'error'}), ('error', {'kind': 'process', 'text': 'x'})):
            e.asks['q'] = {'type': 'permission', 'title': 't'}
            hub._sink(e, kind, payload)
            self.assertTrue(hub._drained(e))
            self.assertEqual(e.asks, {}, kind)
        e.asks['q'] = {'type': 'permission', 'title': 't'}
        hub._sink(e, 'state', {'state': 'running'})
        self.assertTrue(hub._drained(e))
        self.assertEqual(len(e.asks), 1, 'звичайна зміна стану картку не знімає')

    def test_a_chat_with_a_turn_in_progress_cannot_be_deleted(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'go')
        cid = hub.current_chat('s', 't')
        with self.assertRaises(agent_hub.HubError) as c:
            hub.delete_chat('s', 't', cid)
        self.assertEqual(c.exception.code, 'busy')
        self.assertIsNotNone(hub.index.get(cid))
        entry = hub._entries[cid]
        booked, entry.turn_id = entry.turn_id, None                  # процес іде, а хід ще не записано в запис: стан чату сам каже «зайнятий»
        with self.assertRaises(agent_hub.HubError) as c2:
            hub.delete_chat('s', 't', cid)
        self.assertEqual(c2.exception.code, 'busy')
        entry.turn_id = booked
        hub.cancel('s', 't')

    def test_a_deleted_chat_takes_its_journal_and_its_process_log_but_never_asks_claude_to_delete_a_transcript(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        cid = hub.current_chat('s', 't')
        log = os.path.join(self.home, 'logs', f'agent-{cid}.log')
        os.makedirs(os.path.dirname(log), exist_ok=True)
        for p in (log, log + '.1'):
            open(p, 'w').close()
        self.assertTrue(os.path.exists(hub.journal.path(cid)))
        hub.delete_chat('s', 't', cid)
        self.assertIsNone(hub.index.get(cid))
        self.assertFalse(os.path.exists(hub.journal.path(cid)))
        self.assertFalse(os.path.exists(log) or os.path.exists(log + '.1'))
        self.assertFalse(hasattr(agent_runner.Chat, 'delete_session'), 'транскрипт `claude` не наш: його канвас не видаляє')

    def test_mode_outside_the_known_values_is_refused_even_on_a_closed_chat(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        before = hub.index.get(cid).get('mode')
        with self.assertRaises(agent_hub.HubError) as c:
            hub.config('s', 't', cid, 'mode', 'bypassEverything')
        self.assertEqual(c.exception.code, 'bad-config')
        self.assertEqual(hub.index.get(cid).get('mode'), before)

    def test_the_view_tells_when_an_external_agent_works_on_the_task(self):
        hub = self.make()
        self.assertFalse(hub.batch_view('s', 't')['external'])
        self.host.external = True
        self.assertTrue(hub.batch_view('s', 't')['external'])

    def test_config_refuses_an_unknown_key(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        for key in ('agent', 'ultracode', 'bogus'):
            with self.assertRaises(agent_hub.HubError) as c:
                hub.config('s', 't', cid, key, 'x')
            self.assertEqual(c.exception.code, 'bad-config', key)

    def test_config_on_a_closed_chat_reports_held_false_not_a_dict(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        self.assertIs(hub.config('s', 't', cid, 'model', 'sonnet'), False)
        self.assertEqual(hub.index.get(cid)['model'], 'sonnet')

    def test_a_closed_chat_refuses_junk_config_values_before_anything_is_stored(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        before = (hub.index.get(cid).get('model'), hub.defaults.get()['providers'])
        for key, value in (('model', 'x y; rm'), ('model', 'a\nb'), ('model', 'z' * 65), ('model', ''), ('effort', '"><b>'), ('model', '--dangerous'), ('model', None)):
            with self.assertRaises(agent_hub.HubError, msg=(key, value)) as c:
                hub.config('s', 't', cid, key, value)
            self.assertEqual(c.exception.code, 'bad-config')
        self.assertEqual((hub.index.get(cid).get('model'), hub.defaults.get()['providers']), before)
        for key, value in (('effort', 'high'), ('model', 'claude-sonnet-5[1m]'), ('mode', 'plan')):
            self.assertIs(hub.config('s', 't', cid, key, value), False, (key, value))

    def test_fast_is_not_a_setting_any_more(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        with self.assertRaises(agent_hub.HubError) as c:
            hub.config('s', 't', cid, 'fast', 'on')
        self.assertEqual(c.exception.code, 'bad-config')

    def test_a_setting_changed_between_turns_reaches_the_next_process_as_a_flag(self):
        hub = self.make('two_turns')
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        self.assertIs(hub.config('s', 't', cid, 'model', 'opus'), False)
        t2 = hub.send('s', 't', 'two')
        self.assertTrue(self.finished('s', 't', t2['id']))
        argvs = [m['msg'] for m in self.log_lines() if m['kind'] == 'argv']
        self.assertEqual(len(argvs), 2, 'процес перезапущено лише тому, що значення змінилось')
        self.assertEqual(argvs[1][argvs[1].index('--model') + 1], 'opus')
        self.assertEqual(argvs[1][argvs[1].index('--resume') + 1], SID)

    def test_an_unchanged_setting_does_not_restart_the_process(self):
        hub = self.make('two_turns')
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        hub.config('s', 't', cid, 'mode', hub.index.get(cid)['mode'])
        t2 = hub.send('s', 't', 'two')
        self.assertTrue(self.finished('s', 't', t2['id']))
        self.assertEqual(len([m for m in self.log_lines() if m['kind'] == 'argv']), 1)

    def test_the_hub_start_sweeps_the_mcp_configs_a_crashed_canvas_left_behind(self):
        home = tempfile.mkdtemp(prefix='hub-')
        self.addCleanup(shutil.rmtree, home, True)
        run = os.path.join(home, 'agent', 'run')
        os.makedirs(run)
        for name in ('a-dead1.mcp.json', 'a-dead2.mcp.json', 'keep.txt'):
            with open(os.path.join(run, name), 'w', encoding='utf-8') as f:
                f.write('{}')
        hub = agent_hub.Hub(home=home, runtime=Runtime('turn_text', home), host=Host(home), index=agent_store.ChatIndex(home),
                            defaults=agent_store.Defaults(home), tick_s=3600)
        self.addCleanup(hub.shutdown)
        self.assertEqual(sorted(os.listdir(run)), ['keep.txt'])

    def test_the_sink_only_queues_so_the_runner_lock_is_never_held_across_slow_work(self):
        """Runner зве приймач під своїм замком подій: приймач миттєвий навіть тоді, коли журнал, індекс і синк застрягли; подій не губить, порядок зберігає."""
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        gate = threading.Event()
        seen = []
        real = hub._sink_now

        def slow(entry, kind, payload):
            gate.wait(5)
            seen.append(kind)
            return real(entry, kind, payload)
        hub._sink_now = slow
        t0 = time.monotonic()
        for kind in ('state', 'commands', 'state'):
            hub._sink(e, kind, {'state': 'idle', 'commands': []})
        self.assertLess(time.monotonic() - t0, 0.5, 'приймач не чекає обробки')
        self.assertEqual(seen, [])
        gate.set()
        self.assertTrue(hub._drained(e))
        self.assertEqual(seen, ['state', 'commands', 'state'])

    def test_a_stuck_chat_does_not_hold_the_events_of_another_chat(self):
        hub = self.make()
        a = hub._entry('s', 't', hub.new_chat('s', 't')['id'])
        b = hub._entry('s', 'u', hub.new_chat('s', 'u')['id'])
        gate = threading.Event()
        real = hub._sink_now

        def slow(entry, kind, payload):
            if entry is a:
                gate.wait(5)
            return real(entry, kind, payload)
        hub._sink_now = slow
        hub._sink(a, 'state', {'state': 'idle'})
        hub._sink(b, 'state', {'state': 'idle'})
        self.assertTrue(hub._drained(b))
        self.assertFalse(hub._drained(a, 0.1))
        gate.set()
        self.assertTrue(hub._drained(a))

    def test_deleting_a_chat_waits_for_its_queued_events_so_the_journal_does_not_come_back(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        real = hub._sink_now

        def slow(entry, kind, payload):
            time.sleep(0.3)
            return real(entry, kind, payload)
        hub._sink_now = slow
        hub._sink(e, 'error', {'kind': 'process', 'text': 'x'})
        hub.delete_chat('s', 't', cid)
        time.sleep(0.6)
        self.assertFalse(os.path.exists(hub.journal.path(cid)))

    def test_a_failed_start_waits_for_the_queued_error_of_the_chat_before_it_picks_the_kind(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        real = hub._sink_now

        def slow(entry, kind, payload):
            time.sleep(0.2)
            return real(entry, kind, payload)
        hub._sink_now = slow
        hub._sink(e, 'error', {'kind': 'auth', 'text': 'x'})
        with mock.patch('sys.stderr', io.StringIO()):
            hub._fail_start(e, 'turn-1', 'boom')
        hub._drained(e)
        evs = hub.ring('s', 't', cid).since(0)
        self.assertEqual([x['kind'] for x in evs if x['type'] == 'error'], ['auth'])

    def test_two_threads_asking_for_the_chat_of_an_entry_get_the_same_object(self):
        """Гонка «перевірити-створити»: старт ходу й міст дозволів питають чат одночасно; два екземпляри = секрет моста в одному, процес в іншому (403)."""
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        real = hub.index.get
        hub.index.get = lambda i: (time.sleep(0.05), real(i))[1]
        got = []
        threads = [threading.Thread(target=lambda: got.append(hub._chat_of(e))) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len({id(c) for c in got}), 1)

    def test_a_start_that_fails_after_the_chat_reported_a_real_error_keeps_its_kind(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        chat = hub._chat_of(e)

        def bad_open():
            chat._set_state('starting')
            hub._sink(e, 'error', {'kind': 'auth', 'text': 'x'})        # чат сам показав причину, а відкриття все одно впало
            raise RuntimeError('boom')
        chat.open = bad_open
        with mock.patch('sys.stderr', io.StringIO()):
            t1 = hub.send('s', 't', 'go', cid)
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'failed'))
            self.assertTrue(wait_for(lambda: hub.busy() == 0))
        evs = hub.ring('s', 't', cid).since(0)
        self.assertEqual([x['kind'] for x in evs if x['type'] == 'error'], ['auth'], 'друга картка «process» не затьмарює справжню причину')
        self.assertEqual([x['error'] for x in evs if x['type'] == 'turn' and x.get('phase') == 'end'], ['auth'])

    def test_a_chat_stuck_in_starting_is_closed_when_the_start_or_the_reopen_fails(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        chat = hub._chat_of(e)

        def bad_open():
            chat._set_state('starting')
            raise RuntimeError('boom')
        chat.open = bad_open
        e.last_error = {'kind': 'auth', 'text': 'an error of an earlier start'}       # старий `error` не підміняє вид помилки нового ходу
        with mock.patch('sys.stderr', io.StringIO()) as err:
            t1 = hub.send('s', 't', 'go', cid)
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'failed'))
            self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertEqual(chat.state, 'closed')
        evs = hub.ring('s', 't', cid).since(0)
        self.assertEqual([e_['kind'] for e_ in evs if e_['type'] == 'error'], ['process'])
        self.assertEqual([e_['error'] for e_ in evs if e_['type'] == 'turn' and e_.get('phase') == 'end'], ['process'])
        self.assertNotIn('RuntimeError', json.dumps(evs), 'імʼя винятку не йде в потік SSE')
        self.assertIn('RuntimeError', err.getvalue(), 'воно лишається в журналі')
        chat.spec.session_id = 'x'
        hub._reopen(e)
        self.assertEqual(chat.state, 'closed')

    def test_a_failing_result_write_still_frees_the_slot_and_shows_the_turn_as_failed(self):
        hub = self.make()
        with mock.patch.object(agent_batch.BatchStore, 'finish', side_effect=OSError('disk full')):
            t1 = hub.send('s', 't', 'go')
            self.assertTrue(wait_for(lambda: hub.busy() == 0))
            ends = [e for e in hub.ring('s', 't', hub.current_chat('s', 't')).since(0) if e.get('type') == 'turn' and e.get('phase') == 'end']
        self.assertEqual([(e['state'], e['id']) for e in ends], [('failed', t1['id'])])

    def test_a_failing_event_feed_at_turn_end_still_frees_the_slot_and_starts_the_next_turn(self):
        hub = self.make()
        real = agent_events.Normaliser.feed

        def feed(self, kind, payload):
            if kind == 'turn_end':
                raise RuntimeError('boom')
            return real(self, kind, payload)
        with mock.patch.object(agent_events.Normaliser, 'feed', feed):
            hub.send('s', 't', 'one')
            self.assertTrue(wait_for(lambda: hub.busy() == 0))

    def test_a_chat_of_another_task_is_refused_even_when_it_is_already_in_memory(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']                         # новий чат вже в `_entries`
        for space, task in (('s', 'other'), ('other-space', 't')):
            with self.assertRaises(agent_hub.HubError) as c:
                hub.ring(space, task, cid)
            self.assertEqual(c.exception.code, 'no-chat', (space, task))
        self.assertIs(hub.ring('s', 't', cid), hub._entries[cid].ring)


    def test_a_chat_of_another_task_is_refused_also_when_it_is_not_in_memory(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        hub.shutdown()
        fresh = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=agent_store.Defaults(self.home), tick_s=3600)
        self.addCleanup(fresh.shutdown)
        for space, task in (('s', 'other'), ('other-space', 't')):
            with self.assertRaises(agent_hub.HubError) as c:
                fresh.ring(space, task, cid)
            self.assertEqual(c.exception.code, 'no-chat', (space, task))
        self.assertIsNotNone(fresh.ring('s', 't', cid))

    def test_the_preview_keeps_only_the_first_four_hundred_characters_of_the_last_message(self):
        hub = self.make()
        e = hub._entries[hub.new_chat('s', 't')['id']]
        line = lambda text, mid: {'type': 'assistant', 'message': {'id': mid, 'content': [{'type': 'text', 'text': text}]}}  # noqa: E731
        hub._note_line(e, line('x' * 300, 'm1'))
        hub._note_line(e, line('y' * 300, 'm1'))
        self.assertEqual(e.last_text, ('x' * 300 + 'y' * 300)[:agent_hub.PREVIEW_CHARS])
        hub._note_line(e, line('z', 'm2'))
        self.assertEqual(e.last_text, 'z')
        hub._note_line(e, {'type': 'user', 'message': {'content': [{'type': 'text', 'text': 'no'}]}})
        hub._note_line(e, {'type': 'assistant', 'message': 'broken'})
        self.assertEqual(e.last_text, 'z')


class Rooms(Base):
    def test_room_comes_from_the_oldest_idle_chat_never_from_a_running_one(self):
        hub = self.make('long_perm', max_live=2)
        ta = self.running('s', 'a')
        tb = self.running('s', 'b')
        hub.cancel('s', 'b')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 'b', tb['id']) == 'cancelled'))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 'b').state == 'idle'))
        tc = hub.send('s', 'c', 'go')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 'c', tc['id']) == 'running'))
        self.assertEqual(self.chat_of('s', 'b').state, 'closed')
        self.assertIn(self.chat_of('s', 'a').state, ('running', 'waiting'))
        self.assertEqual(self.turn_state('s', 'a', ta['id']), 'running')
        hub.stop_all()

    def test_all_slots_busy_refuses_with_limit_and_touches_nobody(self):
        hub = self.make('long_perm', max_live=1)
        self.running('s', 'a')
        cb = hub.new_chat('s', 'b')['id']
        with self.assertRaises(agent_hub.HubError) as c:
            hub._open(hub._entry('s', 'b', cb))
        self.assertEqual(c.exception.code, 'limit')
        self.assertEqual(self.chat_of('s', 'a').state, 'waiting')
        hub.cancel('s', 'a')

    def test_an_idle_chat_whose_turn_is_about_to_start_is_not_evicted(self):
        hub = self.make('turn_text', max_live=1)
        t1 = hub.send('s', 'a', 'go')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 'a', t1['id']) == 'done'))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 'a').state == 'idle' and hub.busy() == 0))
        ea = hub._entry('s', 'a', hub.current_chat('s', 'a'))
        ea.turn_id = 't-assigned'                                  # `_pump` уже призначив хід, потік старту ще не дійшов до `run_turn`
        cb = hub.new_chat('s', 'b')['id']
        with self.assertRaises(agent_hub.HubError):
            hub._open(hub._entry('s', 'b', cb))
        self.assertEqual(self.chat_of('s', 'a').state, 'idle')
        ea.turn_id = None

    def test_two_simultaneous_opens_never_exceed_the_process_limit(self):
        hub = self.make('turn_text', max_live=1)
        a, b = hub.new_chat('s', 't')['id'], hub.new_chat('s', 'u')['id']
        entries = [hub._entry('s', 't', a), hub._entry('s', 'u', b)]
        for e in entries:
            chat = hub._chat_of(e)
            real = chat.open
            chat.open = lambda real=real: (time.sleep(0.2), real())        # вікно між «місце є» і станом `starting`
        results = []

        def go(e):
            try:
                hub._open(e)
                results.append('ok')
            except agent_hub.HubError as ex:
                results.append(ex.code)
        ts = [threading.Thread(target=go, args=(e,)) for e in entries]
        [t.start() for t in ts]
        [t.join(10) for t in ts]
        self.assertEqual(sorted(results), ['limit', 'ok'])
        self.assertEqual(len(hub._live()), 1)

    def test_a_start_on_a_chat_that_is_still_opening_waits_instead_of_closing_it(self):
        hub = self.make('init_start')
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        chat = hub._chat_of(e)
        real_open = chat.open

        def slow_open():
            chat.state = 'starting'                                 # процес ще підіймається: чат «відкривається» в іншому потоці
            time.sleep(0.6)
            chat.state = 'closed'
            real_open()
        chat.open = slow_open
        th = threading.Thread(target=hub._reopen, args=(e,))
        th.start()
        self.assertTrue(wait_for(lambda: chat.state == 'starting'))
        t1 = hub.send('s', 't', 'go', cid)                          # `_start` зустрічає чат посеред відкриття
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'done', 20))
        th.join(10)
        self.assertEqual(chat.state, 'idle')

    def test_close_all_stops_every_process_but_the_hub_keeps_working(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'done'))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        hub.close_all('restart')
        self.assertEqual(self.chat_of('s', 't').state, 'closed')
        self.assertFalse(hub.stopped())
        t2 = hub.send('s', 't', 'two')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t2['id']) == 'done'))
        hub.shutdown()
        self.assertTrue(hub.stopped())
        self.assertEqual(self.chat_of('s', 't').state, 'closed')


class Stops(Base):
    """Зупинка чату чи хабу: пізня подія нічого не пише й не будить потік, робочі потоки закінчуються, кожне очікування обмежене (рядок у stderr без
    шляхів і секретів, коли ліміт вичерпано)."""

    def events_threads(self):
        return [t.name for t in threading.enumerate() if t.name.startswith('agent-events-')]

    def test_a_turn_end_after_shutdown_changes_nothing(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        e = hub._entries[cid]
        hub.shutdown()
        before = (len(self.host.syncs), e.ring.last, hub.journal.replay(cid))
        hub._sink(e, 'turn_end', {'stopReason': 'end_turn', 'error': None, 'cancelled': False, 'id': 'late'})
        time.sleep(0.2)
        self.assertEqual((len(self.host.syncs), e.ring.last, hub.journal.replay(cid)), before, 'ні синку, ні запису в журнал, ні події в кільці')
        self.assertEqual((e.dropped, self.events_threads()), (1, []), 'подію пораховано, потік не стартував')

    def test_a_second_shutdown_is_quick_and_quiet(self):
        """Зупинка чату, якому не було кого зупиняти (потоку подій не було), не лишає маркера в черзі: друге вимкнення не чекає його даремно."""
        hub = self.make()
        hub.new_chat('s', 't')
        hub.shutdown()
        with mock.patch('sys.stderr', io.StringIO()) as err:
            t0 = time.monotonic()
            hub.shutdown()
        self.assertLess(time.monotonic() - t0, 1.0)
        self.assertEqual(err.getvalue(), '')

    def test_a_late_event_of_a_deleted_chat_does_not_recreate_its_journal(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        hub._sink(e, 'error', {'kind': 'process', 'text': 'x'})
        hub.delete_chat('s', 't', cid)
        path = hub.journal.path(cid)
        self.assertFalse(os.path.exists(path))
        hub._sink(e, 'error', {'kind': 'auth', 'text': 'late'})            # пізня подія чату, якого вже нема
        e.put({'type': 'error', 'kind': 'process'})                         # і пряме дописування (старт ходу, що ще не знав про видалення)
        time.sleep(0.2)
        self.assertFalse(os.path.exists(path))
        self.assertEqual((e.dropped, self.events_threads()), (1, []))

    def test_shutdown_between_adding_a_start_thread_and_starting_it(self):
        hub = self.make('turn_text')
        Real, errors, ran, closers = threading.Thread, [], [], []

        def close():
            try:
                hub.shutdown()
            except Exception as ex:  # noqa: BLE001
                errors.append(ex)

        class Slow(Real):
            def start(self):
                closers.append(Real(target=close))       # вимкнення приходить саме тут: потік ще не стартував
                closers[0].start()
                closers[0].join(0.3)
                super().start()

        with mock.patch.object(agent_hub.threading, 'Thread', lambda *a, **kw: Slow(*a, **kw) if kw.get('name') == 'probe' else Real(*a, **kw)):
            hub._spawn(lambda: ran.append(1), (), 'probe')
        closers[0].join(10)
        self.assertEqual((errors, ran, closers[0].is_alive()), ([], [1], False))

    def test_shutdown_waits_for_every_events_worker_to_exit(self):
        hub = self.make()
        e = hub._entry('s', 't', hub.new_chat('s', 't')['id'])
        real = hub._work

        def slow_exit(entry):
            real(entry)
            time.sleep(0.3)                          # потік ще «живий» після маркера зупинки
        hub._work = slow_exit
        hub._sink(e, 'state', {'state': 'idle'})
        self.assertEqual(len(self.events_threads()), 1)
        hub.shutdown()
        self.assertEqual(self.events_threads(), [])

    def test_a_turn_that_ends_while_the_hub_shuts_down_does_not_start_the_queued_one(self):
        hub = self.make('long')
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'running'))
        d = self.host.task_dir('s', 't')
        self.assertTrue(wait_for(lambda: len([m for m in self.log_lines() if m['kind'] == 'argv']) == 1))        # процес записує прапори вже після запуску
        t2 = hub.send('s', 't', 'two')                               # чекає задачу
        hub.shutdown()
        time.sleep(0.5)
        self.assertEqual(len([m for m in self.log_lines() if m['kind'] == 'argv']), 1, 'другий процес після вимкнення не стартував')
        self.assertEqual([t.name for t in threading.enumerate() if t.name == 'agent-start'], [])
        self.assertEqual(hub.store(d).get(t2['id'])['state'], 'queued')

    def test_a_chat_whose_turn_end_sync_is_still_running_is_not_deleted_until_the_turn_is_over(self):
        hub = self.make('turn_text')
        gate = threading.Event()
        self.host.sync_gate = gate
        self.addCleanup(gate.set)
        hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: len(self.host.syncs) == 1), 'синк кінця ходу почався й стоїть на воротах')
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        cid = hub.current_chat('s', 't')
        with self.assertRaises(agent_hub.HubError) as c:
            hub.delete_chat('s', 't', cid)
        self.assertEqual(c.exception.code, 'busy', 'хід ще не віддав слот')
        gate.set()
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        hub.delete_chat('s', 't', cid)
        self.assertEqual(self.host.sync_ends, [('s', 't')], 'синк дійшов до кінця раніше за видалення')
        self.assertIsNone(hub.index.get(cid))

    def test_a_chat_deleted_while_its_turn_is_starting_is_refused_and_the_slot_is_not_leaked(self):
        hub = self.make('turn_text')
        gate, inside = threading.Event(), threading.Event()
        self.addCleanup(gate.set)
        real = hub._open

        def held(entry):
            inside.set()
            gate.wait(5)
            return real(entry)
        hub._open = held
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(inside.wait(5), 'процес ще відкривається, слот зайнятий')
        cid = hub.current_chat('s', 't')
        with self.assertRaises(agent_hub.HubError) as c:
            hub.delete_chat('s', 't', cid)
        self.assertEqual((c.exception.code, hub.busy()), ('busy', 1))
        gate.set()
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertEqual(hub.busy(), 0)
        hub.delete_chat('s', 't', cid)

    def test_the_turn_end_of_a_stopped_chat_that_nobody_will_process_still_frees_the_slot(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        with hub._lock:
            hub._running[('s', 't')] = 'T1'
        e.turn_id = 'T1'
        self.assertEqual(hub.busy(), 1)
        hub._stop_worker(e)
        hub._sink(e, 'turn_end', {'stopReason': 'error', 'error': 'process', 'cancelled': False, 'id': 'T1'})
        self.assertTrue(wait_for(lambda: hub.busy() == 0), 'слот віддано без `_finish` і без синку')
        self.assertEqual((e.turn_id, self.host.syncs, e.dropped), (None, [], 1))

    def test_a_late_dropped_turn_end_does_not_free_the_slot_of_a_newer_turn(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        with hub._lock:
            hub._running[('s', 't')] = 'T2'                           # слот уже взяв інший хід
        e.turn_id = 'T1'
        hub._stop_worker(e)
        hub._sink(e, 'turn_end', {'stopReason': 'error', 'error': 'process', 'cancelled': False, 'id': 'T1'})
        time.sleep(0.3)
        self.assertEqual(hub.busy(), 1)
        with hub._lock:
            hub._running.pop(('s', 't'), None)

    def test_close_all_returns_only_after_the_closing_events_reached_the_ring(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        real = hub._sink_now

        def slow(entry, kind, payload):
            time.sleep(0.3)
            return real(entry, kind, payload)
        hub._sink_now = slow
        hub.close_all('restart')
        evs = hub.ring('s', 't', hub.current_chat('s', 't')).since(0)
        self.assertIn(('closed', 'restart'), [(x['type'], x.get('reason')) for x in evs])

    def test_close_all_gives_up_with_a_quiet_line_when_the_events_do_not_drain(self):
        hub = self.make('turn_text', drain_s=0.2)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        gate = threading.Event()
        self.addCleanup(gate.set)
        real = hub._sink_now
        hub._sink_now = lambda entry, kind, payload: (gate.wait(5), real(entry, kind, payload))[1]
        with mock.patch('sys.stderr', io.StringIO()) as err:
            t0 = time.monotonic()
            hub.close_all('restart')
        self.assertLess(time.monotonic() - t0, 2.0)
        self.assertEqual(err.getvalue(), 'agent: some chat events were not processed in time\n')

    def test_a_stuck_events_worker_does_not_hold_the_stop_beyond_its_budget(self):
        hub = self.make()
        e = hub._entry('s', 't', hub.new_chat('s', 't')['id'])
        gate = threading.Event()
        self.addCleanup(gate.set)
        real = hub._sink_now
        hub._sink_now = lambda entry, kind, payload: (gate.wait(5), real(entry, kind, payload))[1]
        hub._sink(e, 'state', {'state': 'idle'})
        with mock.patch('sys.stderr', io.StringIO()) as err:
            t0 = time.monotonic()
            hub._stop_worker(e, 0.2)
        self.assertLess(time.monotonic() - t0, 1.5)
        self.assertEqual(err.getvalue(), 'agent: the events worker of a chat did not stop in time\n')

    def test_a_thread_that_will_not_end_in_time_is_logged_without_details(self):
        gate = threading.Event()
        self.addCleanup(gate.set)
        t = threading.Thread(target=gate.wait, args=(5,), daemon=True)
        t.start()
        with mock.patch('sys.stderr', io.StringIO()) as err:
            agent_hub.Hub._joined(t, 0.05)
            agent_hub.Hub._joined(None, 0.05)
            done = threading.Thread(target=lambda: None)
            done.start()
            agent_hub.Hub._joined(done, 1.0)                                  # потік, що вже закінчився, мовчить
        self.assertEqual(err.getvalue(), 'agent: a worker thread did not finish in time\n')


class SecretCheck(Base):
    def test_the_chat_answers_the_secret_check_with_a_plain_yes_or_no(self):
        hub = self.make()
        chat = hub._chat_of(hub._entry('s', 't', hub.new_chat('s', 't')['id']))
        secret = chat._secret.new()
        self.assertIs(chat.secret_ok(secret), True)
        for bad in ('wrong', '', None, 5):
            self.assertIs(chat.secret_ok(bad), False, bad)
        chat._secret.revoke()
        self.assertIs(chat.secret_ok(secret), False, 'секрет зупиненого процесу вже не чинний')


class Entries(Base):
    def test_two_threads_asking_for_an_entry_that_is_not_in_memory_get_one_object(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        hub._entries.clear()
        real = self.host.task_dir
        self.host.task_dir = lambda s, t: (time.sleep(0.05), real(s, t))[1]
        got = []
        threads = [threading.Thread(target=lambda: got.append(hub._entry('s', 't', cid))) for _ in range(8)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(len({id(x) for x in got}), 1)
        self.assertIs(hub._entries[cid], got[0])

    def test_the_hub_lock_is_not_held_while_the_task_folder_is_resolved(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        hub._entries.clear()
        real, free = self.host.task_dir, []

        def probe(space, task):
            got = []
            t = threading.Thread(target=lambda: (hub._lock.acquire(), got.append(1), hub._lock.release()))
            t.start()
            t.join(1.0)
            free.append(bool(got))
            return real(space, task)
        self.host.task_dir = probe
        hub._entry('s', 't', cid)
        self.assertEqual(free, [True], 'інший потік бере замок хабу, поки тека вирішується')


class TaskMove(Base):
    """Задачу перейменували чи перенесли, поки чат жив (спека A8a): наступний хід чату йде в НОВІЙ теці з `--resume`."""

    def cwds(self):
        return [os.path.realpath(m['msg']) for m in self.log_lines() if m['kind'] == 'cwd']

    def argvs(self):
        return [scenarios.without_standing_rule(m['msg']) for m in self.log_lines() if m['kind'] == 'argv']

    def one_turn_then_rename(self, hub):
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        old = self.host.task_dir('s', 't')
        new = os.path.join(self.host.root, 's', 't-renamed')
        os.rename(old, new)
        self.host.renames['t'] = 't-renamed'
        return old, new

    def test_a_renamed_task_folder_reopens_the_chat_there_with_resume(self):
        hub = self.make('turn_text')
        old, new = self.one_turn_then_rename(hub)
        t2 = hub.send('s', 't', 'two')
        self.assertTrue(self.finished('s', 't', t2['id']))
        self.assertEqual(self.turn_state('s', 't', t2['id']), 'done')
        self.assertTrue(wait_for(lambda: len(self.cwds()) == 2))
        self.assertEqual(self.cwds(), [os.path.realpath(old), os.path.realpath(new)])
        argvs = self.argvs()
        self.assertNotIn('--resume', argvs[0])
        self.assertEqual(argvs[1][argvs[1].index('--resume') + 1], SID)
        e = hub._entries[hub.current_chat('s', 't')]
        self.assertEqual(e.task_dir, new)
        self.assertTrue(os.path.exists(os.path.join(new, '.dc-agent-batch.json')), 'пачка й ходи — у новій теці')
        hub._sink(e, 'line', {'type': 'assistant', 'message': {'id': 'm9', 'content': [{'type': 'tool_use', 'id': 'r1', 'name': 'Read', 'input': {'file_path': new + '/a.html'}}]}})
        self.assertTrue(hub._drained(e))
        self.assertEqual([x['locations'] for x in hub.ring('s', 't', e.id).since(0) if x['type'] == 'tool' and x['id'] == 'r1'], [['a.html']],
                         'шляхи подій рахуються від нової теки')

    def test_opening_a_closed_chat_after_a_rename_uses_the_new_folder(self):
        hub = self.make('turn_text')
        old, new = self.one_turn_then_rename(hub)
        hub.close_all('restart')
        hub.open_chat('s', 't', hub.current_chat('s', 't'))
        self.assertTrue(wait_for(lambda: len(self.cwds()) == 2))
        self.assertEqual(self.cwds()[1], os.path.realpath(new))

    def test_two_threads_that_follow_the_same_moved_task_close_the_chat_once(self):
        hub = self.make('turn_text')
        old, new = self.one_turn_then_rename(hub)
        e = hub._entries[hub.current_chat('s', 't')]
        closes, real = [], hub._close

        def slow(chat, reason):
            closes.append(reason)
            time.sleep(0.2)
            return real(chat, reason)
        hub._close = slow
        threads = [threading.Thread(target=hub._follow_task, args=(e,)) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join()
        self.assertEqual(closes, ['task-moved'])
        self.assertEqual(e.task_dir, new)

    def test_an_unmoved_task_keeps_its_process_between_turns(self):
        hub = self.make('turn_text')
        for text in ('one', 'two'):
            t = hub.send('s', 't', text)
            self.assertTrue(self.finished('s', 't', t['id']))
            self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        self.assertEqual((len(self.argvs()), len(self.cwds())), (1, 1))

    def test_a_task_whose_folder_is_gone_when_its_turn_starts_fails_the_turn_with_a_stable_code(self):
        hub = self.make('long')
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'running'))
        self.assertTrue(wait_for(self.argvs))                             # підробка пише свій argv сама: «Стоп» до того лишив би перелік порожнім
        d = self.host.task_dir('s', 't')
        t2 = hub.send('s', 't', 'two')                                   # чекає задачу
        self.host.gone.add('t')                                          # теку задачі прибрано, поки хід чекав
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: hub.store(d).get(t2['id'])['state'] == 'failed'))
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        evs = hub.ring('s', 't', hub.current_chat('s', 't')).since(0)
        self.assertEqual([x['kind'] for x in evs if x['type'] == 'error'], ['task-missing'])
        self.assertEqual([x['error'] for x in evs if x['type'] == 'turn' and x.get('phase') == 'end'][-1], 'task-missing')
        self.assertEqual(len(self.argvs()), 1, 'процес у теці, якої нема, не запускався')


class Way(Base):
    def test_default_follows_runtime_readiness(self):
        hub = self.make()
        self.assertEqual(hub.way('s'), 'inside')
        hub.runtime.ready = False
        self.assertEqual(hub.way('s'), 'outside')

    def test_to_outside_dissolves_the_pending_batch(self):
        hub = self.make()
        hub.store(self.host.task_dir('s', 't')).add(['c-1'])
        hub.set_way('s', 'outside')
        self.assertEqual(hub.batch_view('s', 't')['pending'], [])

    def test_neither_the_switch_nor_the_first_look_puts_a_pin_into_the_chat(self):
        hub = self.make()
        self.host.pins = [pin('c-1'), pin('c-2')]
        self.assertEqual(hub.batch_view('s', 't')['pending'], [], 'перший перегляд задачі')
        hub.set_way('s', 'outside')
        hub.set_way('s', 'inside')
        self.assertEqual(hub.batch_view('s', 't')['pending'], [], 'перехід «Зовні» → «Тут»')

    def test_same_way_changes_nothing(self):
        hub = self.make()
        hub.store(self.host.task_dir('s', 't')).add(['c-1'])
        hub.set_way('s', 'inside')
        self.assertEqual(hub.batch_view('s', 't')['pending'], ['c-1'])

    def test_unknown_space_is_not_found(self):
        hub = self.make()
        with self.assertRaises(agent_hub.HubError) as c:
            hub.set_way('ghost', 'inside')
        self.assertEqual(c.exception.code, 'not-found')

    def test_bad_way_refused(self):
        hub = self.make()
        with self.assertRaises(agent_hub.HubError):
            hub.set_way('s', 'sideways')


class UpdateFlag(Base):
    """`begin_update`/`end_update`: поки оновлення застосовується, хаб нічого нового не стартує."""

    def test_a_send_during_an_update_is_refused_and_works_again_after_it(self):
        hub = self.make()
        hub.begin_update()
        with self.assertRaises(agent_hub.HubError) as c:
            hub.send('s', 't', 'go')
        self.assertEqual(c.exception.code, 'updating')
        self.assertEqual(hub.busy(), 0, 'відмовлена відправка не лишила ходу')
        hub.end_update()
        t = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t['id']))

    def test_a_queued_turn_is_not_started_while_the_update_applies_and_starts_after_it(self):
        hub = self.make('long_perm')
        t1 = self.running('s', 't', 'one')
        t2 = hub.send('s', 't', 'two')
        hub.begin_update()
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'cancelled' and ('s', 't') not in hub._running))
        hub._pump()                                                   # явний підйом черги: без прапорця він призначив би слот ходу `two`
        self.assertEqual(hub._running, {})
        self.assertEqual(self.turn_state('s', 't', t2['id']), 'queued')
        hub.end_update()
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t2['id']) == 'running'))
        hub.cancel('s', 't')

    def test_a_start_in_flight_when_the_update_begins_spawns_no_process(self):
        hub = self.make('turn_text', log=True)
        cid = hub.new_chat('s', 't')['id']
        turn = hub.store(self.host.task_dir('s', 't')).queue(cid, 'go')
        item = {'turn': turn['id'], 'space': 's', 'task': 't', 'chat': cid, 'at': 0}
        hub._running[('s', 't')] = turn['id']                         # слот узято, потік старту вже йде
        hub.begin_update()
        hub._start(item)
        self.assertEqual(self.turn_state('s', 't', turn['id']), 'cancelled')
        self.assertEqual(hub._running, {}, 'слот вільний')
        self.assertEqual(self.log_lines(), [], 'процес `claude` не запускався')


class StopAll(Base):
    def test_a_turn_that_ends_inside_the_stop_hands_its_slot_to_a_queued_one_and_that_one_is_stopped_too(self):
        hub = self.make('long_perm', max_live=1)
        a = self.running('s', 'a', 'one')
        b = hub.send('s', 'b', 'two')                                 # чекає слота: `a` його тримає
        self.assertEqual(self.turn_state('s', 'b', b['id']), 'queued')
        real, seen = hub.cancel_queue, []

        def racing(space, task):
            if task == 'b' and not seen:
                seen.append(1)
                hub.cancel('s', 'a')                                  # хід `a` закінчується САМЕ тепер, до того, як рядок `b` знято
                self.assertTrue(wait_for(lambda: self.turn_state('s', 'a', a['id']) == 'cancelled' and ('s', 'a') not in hub._running))
                self.assertTrue(wait_for(lambda: self.turn_state('s', 'b', b['id']) == 'running'))
            return real(space, task)
        hub.cancel_queue = racing
        with mock.patch.object(agent_hub, 'STOP_ALL_ROUNDS', 1):     # одне коло: порядок «спершу черга, потім ходи» тримає зупинку сам, без повторів
            hub.stop_all()
        self.assertTrue(wait_for(lambda: self.turn_state('s', 'b', b['id']) == 'cancelled'))
        self.assertTrue(wait_for(lambda: hub.busy() == 0))

    def test_a_send_that_arrives_during_the_stop_is_stopped_by_the_next_round(self):
        hub = self.make('long_perm', max_live=1)
        a = self.running('s', 'a', 'one')
        b = hub.send('s', 'b', 'two')
        real, seen = hub.cancel_queue, []

        def late(space, task):
            got = real(space, task)
            if not seen:
                seen.append(hub.send('s', 'c', 'late'))               # нова відправка, поки зупинка йде: слот ще тримає `a`
            return got
        hub.cancel_queue = late
        hub.stop_all()
        def stopped(task, turn):                                      # рядок черги, знятий до старту, зі сховища зникає; хід, що вже йшов, лишається `cancelled`
            got = hub.store(self.host.task_dir('s', task)).get(turn['id'])
            return got is None or got['state'] == 'cancelled'
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertTrue(stopped('c', seen[0]) and stopped('b', b) and stopped('a', a))

    def test_a_task_whose_folder_vanished_does_not_abort_the_stop(self):
        hub = self.make('long_perm', max_live=3)
        firsts = {n: self.running('s', n, 'first ' + n) for n in 'abc'}
        for n in 'abc':
            hub.send('s', n, 'draft ' + n)
        self.host.gone.add('b')                                       # теку задачі `b` прибрано: її рядок черги зняти нічим
        with mock.patch('sys.stderr', io.StringIO()):
            back = hub.stop_all()
            self.assertEqual(sorted((x['task'], x['text']) for x in back), [('a', 'draft a'), ('c', 'draft c')])
            for n in 'ac':
                self.assertTrue(wait_for(lambda n=n: self.turn_state('s', n, firsts[n]['id']) == 'cancelled'))
            self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertEqual(hub._running, {})


class Lifecycle(Base):
    def test_update_when_idle_waits_for_turn(self):
        hub = self.make('long_perm')
        hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: hub.busy() == 1))
        done = threading.Event()
        self.assertFalse(hub.update_when_idle(done.set))
        self.assertFalse(done.wait(0.3))
        hub.cancel('s', 't')
        self.assertTrue(done.wait(8))

    def test_update_when_idle_runs_now_when_idle(self):
        hub = self.make()
        done = threading.Event()
        self.assertTrue(hub.update_when_idle(done.set))
        self.assertTrue(done.wait(2))

    def test_own_processes_lists_the_live_claude_processes_by_pid_and_never_a_cached_pid(self):
        hub = self.make('long_perm')
        self.assertEqual(hub.own_processes(), {})
        self.running('s', 't')
        chat = self.chat_of('s', 't')
        pid = chat.pid()
        self.assertTrue(pid)
        self.assertEqual(hub.own_processes(), {pid: {'space': 's', 'task': 't', 'running': True}})
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertTrue(wait_for(lambda: chat.pid() is None and hub.own_processes() == {}), 'процес вийшов (SIGINT): карта порожня')

    def test_two_tasks_give_two_entries_each_with_its_own_task(self):
        hub = self.make('long')
        for task in ('t', 'u'):
            t = hub.send('s', task, 'go')
            self.assertTrue(wait_for(lambda: self.turn_state('s', task, t['id']) == 'running'))
        self.assertEqual(sorted(v['task'] for v in hub.own_processes().values()), ['t', 'u'])
        hub.stop_all()

    def test_a_closed_chat_and_a_chat_that_never_started_are_not_listed(self):
        hub = self.make()
        hub.new_chat('s', 't')
        self.assertEqual(hub.own_processes(), {})
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertEqual(len(hub.own_processes()), 1)
        hub.close_chat('s', 't', hub.current_chat('s', 't'))
        self.assertEqual(hub.own_processes(), {})

    def test_working_lists_each_running_or_queued_task_once(self):
        hub = self.make('long_perm', max_live=1)
        self.assertEqual(hub.working(), [])
        self.running('s', 'a')
        hub.send('s', 'a', 'again')                              # та сама задача: у черзі за своїм ходом
        hub.send('s', 'b', 'go')                                 # слота нема: лише в черзі
        self.assertEqual(hub.working(), [{'space': 's', 'task': 'a'}, {'space': 's', 'task': 'b'}])
        hub.stop_all()

    def test_unknown_chat_is_refused(self):
        hub = self.make()
        with self.assertRaises(agent_hub.HubError):
            hub.ring('s', 't', 'nope')

    def test_restart_marks_running_turn_failed(self):
        hub = self.make()
        d = self.host.task_dir('s', 't')
        st = hub.store(d)
        st.queue('a-x', 'old')
        tid = st.snapshot()['turns'][0]['id']
        st.mark_running(tid)
        hub2 = agent_hub.Hub(home=hub.home, runtime=hub.runtime, host=self.host, index=hub.index, defaults=hub.defaults, tick_s=3600)
        self.addCleanup(hub2.shutdown)
        self.assertEqual(hub2.store(d).get(tid)['state'], 'failed')

    def test_tick_closes_idle_chat(self):
        hub = self.make(idle_close_s=0)
        turn = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', turn['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        hub.tick()
        cid = hub.current_chat('s', 't')
        self.assertTrue(wait_for(lambda: hub._entries[cid].chat.state == 'closed'))


class TickRace(Base):
    def test_tick_does_not_close_an_idle_chat_whose_turn_is_already_assigned(self):
        hub = self.make(idle_close_s=0)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        e = hub._entry('s', 't', hub.current_chat('s', 't'))
        e.turn_id = 't-assigned'                                 # `_pump` уже призначив хід, потік старту ще не дійшов до `_open`
        time.sleep(0.05)
        hub.tick()
        self.assertEqual(e.chat.state, 'idle', 'інакше `_start` зустрів би закритий чат посеред ходу')
        e.turn_id = None

    def idle_chat(self, hub):
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'idle'))
        return hub._entry('s', 't', hub.current_chat('s', 't'))

    def test_tick_does_not_close_an_idle_chat_of_a_task_that_has_a_turn_booked(self):
        hub = self.make(idle_close_s=0)
        e = self.idle_chat(hub)
        with hub._lock:
            hub._running[('s', 't')] = 't-booked'                    # хід задачі призначено (чекає чат чи йде), а в запису `turn_id` ще нема
        time.sleep(0.05)
        hub.tick()
        self.assertEqual(e.chat.state, 'idle')
        with hub._lock:
            hub._running.pop(('s', 't'), None)

    def test_tick_rechecks_the_turn_under_the_lock_right_before_it_closes(self):
        hub = self.make(idle_close_s=0)
        e = self.idle_chat(hub)
        with mock.patch.object(agent_runner.Chat, 'last_active', new_callable=mock.PropertyMock, create=True) as p:
            p.side_effect = lambda: (setattr(e, 'turn_id', 't-late'), 0.0)[1]          # `_pump` призначає хід саме тоді, коли тік уже все перевірив
            hub.tick()
        e.turn_id = None
        self.assertEqual(e.chat.state, 'idle')


class Ticks(Base):
    """Серцебиття раз на хвилину й «Агент мовчить» (спека A5, A8a): годинник підроблений, `tick()` викликаємо руками."""

    def make_quiet(self, start=0.0, **kw):
        self.now = [0.0]                                  # зсув годинника: канвас бачить час `monotonic() + зсув`, а рядки процесу — справжній
        hub = self.make('long', clock=lambda: time.monotonic() - start + self.now[0], **kw)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'running'))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'running'))
        return hub, t1

    def silent(self, hub):
        return [e for e in hub.ring('s', 't', hub.current_chat('s', 't')).since(0) if e['type'] == 'silent']

    def test_a_running_chat_is_re_recorded_every_beat_interval(self):
        hub, t1 = self.make_quiet(start=time.monotonic(), beat_s=60)      # годинник від нуля, як у щойно запущеному Python 3.9
        hub.tick()                                       # перший удар не чекає хвилини від запуску канваса
        self.assertTrue(wait_for(lambda: len(self.host.beats) >= 2), 'один удар на зміну стану (потік подій) і один від тіку')
        self.host.beats.clear()
        self.now[0] += 30
        hub.tick()
        self.assertEqual(self.host.beats, [], 'раніше за хвилину удару нема')
        self.now[0] += 31
        hub.tick()
        self.assertEqual(self.host.beats, [('s', 't', 'in_progress')])
        hub.tick()
        self.assertEqual(len(self.host.beats), 1, 'удар раз на інтервал, а не на кожен тік')
        hub.cancel('s', 't')

    def test_a_silent_running_chat_gets_exactly_one_silent_event_until_it_speaks_again(self):
        hub, t1 = self.make_quiet(silent_s=1200)
        self.now[0] += 1100
        hub.tick()
        self.assertEqual(self.silent(hub), [])
        self.now[0] += 200
        hub.tick()
        hub.tick()
        self.assertEqual([e['minutes'] for e in self.silent(hub)], [21])
        hub._sink(hub._entries[hub.current_chat('s', 't')], 'line', {'type': 'assistant', 'message': {'id': 'm9', 'content': [{'type': 'text', 'text': 'x'}]}})
        self.now[0] += 1300
        hub.tick()
        self.assertEqual(len(self.silent(hub)), 2, 'агент озвався і замовк знову — нове попередження')
        hub.cancel('s', 't')

    def test_a_chat_waiting_for_the_designer_is_never_called_silent(self):
        self.now = [0.0]
        hub = self.make('long_perm', clock=lambda: time.monotonic() + self.now[0], silent_s=60)
        self.running('s', 't')
        self.now[0] += 600
        hub.tick()
        self.assertEqual(self.silent(hub), [])
        hub.cancel('s', 't')


class StreamJson(Base):
    """Особливості транспорту stream-json: кінець ходу й `idle`, поля `turn`, журнал, правила «Завжди», навички, знімки, рантайм."""

    def users(self):
        return [json.loads(m['msg']) for m in self.log_lines() if m['kind'] == 'user']

    def test_the_next_turn_of_the_same_chat_waits_for_idle_instead_of_failing(self):
        """`turn_end` чату іде РАНІШЕ за його `idle`: хід, що стартує з `_release`, бачить `running` і мусить зачекати, а не впасти на «чат зайнятий»."""
        hub = self.make({'turns': [[scenarios.text('one'), {'op': 'sleep', 's': 0.4}], [scenarios.text('two')]]})
        real = agent_runner.Chat._settle_idle

        def slow(chat):
            time.sleep(0.3)
            return real(chat)
        with mock.patch.object(agent_runner.Chat, '_settle_idle', slow):
            t1 = hub.send('s', 't', 'one')
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'running'))
            t2 = hub.send('s', 't', 'two')                         # та сама задача: у черзі за першим (а не зливається з ним: той уже йде)
            self.assertNotEqual(t1['id'], t2['id'])
            self.assertTrue(self.finished('s', 't', t2['id'], 20))
        self.assertEqual((self.turn_state('s', 't', t1['id']), self.turn_state('s', 't', t2['id'])), ('done', 'done'))

    def test_a_chat_that_never_leaves_running_fails_the_next_turn_after_the_settle_wait(self):
        hub = self.make('two_turns', settle_s=0.2)
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        chat = hub._chat_of(e)
        chat.open()
        chat.state = 'running'                                      # завис: `turn_end` був, а `idle` не настав
        with mock.patch('sys.stderr', io.StringIO()):
            t1 = hub.send('s', 't', 'go', cid)
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'failed'))
        chat.state = 'idle'

    def test_the_turn_event_carries_the_stop_reason_the_usage_the_cost_the_denials_and_the_window(self):
        hub = self.make('denials')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        end = [e for e in hub.ring('s', 't', hub.current_chat('s', 't')).since(0) if e['type'] == 'turn' and e.get('phase') == 'end'][-1]
        self.assertEqual((end['stopReason'], end['error'], end['cancelled'], end['denials'], end['contextWindow']), ('completed', None, False, 1, 200000))
        self.assertEqual((end['cost'], end['usage']['output_tokens']), (0.0123, 16))
        self.assertNotIn('PRIVATE-MARKER', json.dumps(hub.ring('s', 't', hub.current_chat('s', 't')).since(0)), 'вміст відмовленого виклику в події не йде')

    def test_the_journal_has_the_user_text_and_the_turn_but_no_state_or_card(self):
        hub = self.make('perm_write')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'waiting'))
        cid = hub.current_chat('s', 't')
        pend = hub.chats('s', 't')[0]['pending']
        hub.answer_permission('s', 't', cid, pend[0]['request'], 'allow_once')
        self.assertTrue(self.finished('s', 't', t1['id']))
        types = [e['type'] for e in hub.journal.replay(cid)]
        self.assertIn('user', types)
        self.assertIn('turn', types)
        self.assertTrue({'state', 'permission', 'permission.done'}.isdisjoint(types))

    def test_a_reloaded_tab_rebuilds_the_open_cards_from_the_chat_list(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        row = hub.chats('s', 't')[0]
        self.assertEqual(row['live'], 'waiting')
        self.assertEqual([(p['type'], p['target'] if 'target' in p else None) for p in row['pending']][0][0], 'permission')
        seen = lambda: [e for e in hub.ring('s', 't', row['id']).since(0) if e['type'] == 'permission']
        self.assertTrue(wait_for(seen), 'картка чату видна раніше, ніж робочий потік поклав подію в кільце')
        self.assertEqual(row['pending'][0]['request'], seen()[0]['request'], 'тіло картки те саме, що несла подія')
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertEqual(hub.chats('s', 't')[0]['pending'], [])

    def test_allow_always_is_kept_in_the_chat_index_and_comes_back_after_a_restart(self):
        hub = self.make('perm_two_writes')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'waiting'))
        cid = hub.current_chat('s', 't')
        hub.answer_permission('s', 't', cid, hub.chats('s', 't')[0]['pending'][0]['request'], 'allow_always')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertEqual(hub.index.get(cid)['always'], ['Write'])
        hub.shutdown()
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=hub.defaults, tick_s=3600)
        self.addCleanup(hub2.shutdown)
        self.assertEqual(hub2._chat_of(hub2._entry('s', 't', cid)).always(), ['Write'])

    def test_the_skills_line_is_the_first_text_of_every_turn_and_absent_when_empty(self):
        hub = self.make('two_turns')
        self.host.skills_line = lambda space: 'Use these skills for this work: a, b.'
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.host.skills_line = lambda space: ''
        t2 = hub.send('s', 't', 'two')
        self.assertTrue(self.finished('s', 't', t2['id']))
        first, second = [u['message']['content'] for u in self.users()]
        self.assertEqual([b['text'] for b in first], ['Use these skills for this work: a, b.', 'one'])
        self.assertEqual([b['text'] for b in second], ['two'])

    def test_a_skills_seam_that_raises_does_not_stop_the_turn(self):
        hub = self.make()
        self.host.skills_line = lambda space: 1 / 0
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        self.assertEqual(self.turn_state('s', 't', t1['id']), 'done')

    def shots(self, hub):
        d = os.path.join(self.home, 'shots')
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'c-1.jpg'), 'wb') as f:
            f.write(b'\xff\xd8jpeg')
        self.host.shots_dir = lambda space, task: d
        self.host.pins = [pin('c-1')]
        hub.store(self.host.task_dir('s', 't')).add(['c-1'])

    def test_a_pin_screenshot_goes_as_a_base64_image_block(self):
        hub = self.make()
        self.shots(hub)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        blocks = self.users()[0]['message']['content']
        self.assertEqual([b['type'] for b in blocks], ['text', 'text', 'image'])
        self.assertEqual((blocks[2]['source']['type'], blocks[2]['source']['media_type']), ('base64', 'image/jpeg'))

    def test_when_the_image_blocks_are_refused_the_shot_stays_a_file_and_the_text_names_its_path(self):
        hub = self.make()
        self.shots(hub)
        with mock.patch.object(agent_stream, 'MAX_IMAGE_B64', 4):
            t1 = hub.send('s', 't', 'go')
            self.assertTrue(self.finished('s', 't', t1['id']))
        blocks = self.users()[0]['message']['content']
        self.assertEqual([b['type'] for b in blocks], ['text', 'text'])
        self.assertIn('Screenshot: .dc-local-shots/c-1.jpg', blocks[1]['text'])
        self.assertIn(self.turn_state('s', 't', t1['id']), ('done', 'partial'))

    def test_a_refusal_that_is_not_about_the_blocks_fails_the_start_instead_of_resending(self):
        hub = self.make()
        self.shots(hub)
        calls = []

        def refuse(chat, content, on_end=None):
            calls.append(content)
            raise ValueError('empty')
        with mock.patch.object(agent_runner.Chat, 'run_turn', refuse), mock.patch('sys.stderr', io.StringIO()):
            t1 = hub.send('s', 't', 'go')
            self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'failed'))
        self.assertEqual(len(calls), 1)

    def test_the_canvas_agent_runs_with_the_hooks_off_by_default_and_the_hub_passes_its_port_and_script(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        argv = scenarios.without_standing_rule([m['msg'] for m in self.log_lines() if m['kind'] == 'argv'][0])
        self.assertEqual(argv[argv.index('--settings') + 1], agent_stream.HOOKS_OFF)
        deps = hub._chat_of(hub._entry('s', 't', hub.current_chat('s', 't'))).deps
        self.assertEqual((deps.canvas_port(), deps.hooks_off()), (self.bridge.port, True))

    def test_hooks_can_be_switched_on_for_a_later_stage_and_the_space_of_the_chat_reaches_the_seam(self):
        hub = self.make('turn_text')
        seen = []
        hub.hooks_off = lambda space: seen.append(space) or False                 # шов плану A5: метод перевизначається (за простором)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        argv = scenarios.without_standing_rule([m['msg'] for m in self.log_lines() if m['kind'] == 'argv'][0])
        self.assertNotIn('--settings', argv)
        self.assertEqual(set(seen), {'s'}, 'шов отримує простір чату, а не нічого')

    def test_a_windows_runtime_is_not_ready(self):
        hub = self.make()
        hub.runtime.snapshot = lambda: {'state': 'error', 'ready': False, 'reason': 'platform', 'claude': {'found': False}, 'auth': {'state': 'unknown'}}
        with self.assertRaises(agent_hub.HubError) as c:
            hub.send('s', 't', 'go')
        self.assertEqual(c.exception.code, 'runtime-not-ready')
        self.assertEqual(hub.way('s'), 'outside')

    def test_the_silent_rule_reads_the_last_line_of_the_process(self):
        self.now = [0.0]
        hub = self.make('long', clock=lambda: time.monotonic() + self.now[0], silent_s=60)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'running'))
        cid = hub.current_chat('s', 't')
        e = hub._entries[cid]
        e.last_event = hub._clock() - 600                          # вузол давно нічого не чув...
        e.chat._last_event = time.monotonic()                      # ...але процес щойно писав: це не мовчання
        hub.tick()
        self.assertEqual([x for x in hub.ring('s', 't', cid).since(0) if x['type'] == 'silent'], [])
        e.chat._last_event = time.monotonic() - 600
        hub.tick()
        self.assertEqual(len([x for x in hub.ring('s', 't', cid).since(0) if x['type'] == 'silent']), 1)
        hub.cancel('s', 't')

    def test_close_all_stops_the_chats_in_parallel(self):
        hub = self.make('long')
        for task in ('a', 'b', 'c'):
            t = hub.send('s', task, 'go')
            self.assertTrue(wait_for(lambda: self.turn_state('s', task, t['id']) == 'running'))
        real, together, met = agent_runner.Chat.close, threading.Barrier(3, timeout=20), []

        def meet(chat, reason='closed'):
            try:
                together.wait()                  # пройти можна лише втрьох водночас: по черзі перший дочекається тайм-ауту й зламає барʼєр усім
                met.append(chat)
            except threading.BrokenBarrierError:
                pass
            return real(chat, reason)
        with mock.patch.object(agent_runner.Chat, 'close', meet):
            hub.close_all('shutdown')
        self.assertEqual(len(met), 3, 'три чати закриваються разом, а не по черзі')

    def test_a_cancel_releases_the_bridge_request_that_waits_for_the_designer(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: hub.busy() == 0))
        self.assertEqual(self.chat_of('s', 't').pending(), [])

    def test_deleting_a_chat_releases_a_waiting_bridge_request(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        cid = hub.current_chat('s', 't')
        hub.cancel('s', 't')
        self.assertTrue(wait_for(lambda: hub.busy() == 0 and self.chat_of('s', 't').state == 'idle'))
        hub.delete_chat('s', 't', cid)
        self.assertEqual(hub.own_processes(), {})


class AfterReview(Base):
    """Виправлення за незалежним рев'ю: ні старту після вимкнення, ні отруєної події, ні затертого нового ходу, ні видалення посеред черги."""

    def logged_pids(self):
        return [m['msg'] for m in self.log_lines() if m['kind'] == 'pid']

    def alive(self, pid):
        try:
            os.kill(pid, 0)
        except OSError:
            return False
        return True

    def reap(self):
        """Процеси, які запустив ТЕСТ: зупиняються за pid із журналу фальшивого `claude`, нічого за шаблоном."""
        for pid in self.logged_pids():
            if self.alive(pid):
                try:
                    os.kill(pid, 9)
                except OSError:
                    pass

    # ----- 1. старт після вимкнення -----

    def test_a_process_never_starts_after_shutdown_while_its_open_is_in_flight(self):
        hub = self.make('long')
        self.addCleanup(self.reap)
        real, gate = agent_runner.Chat.open, threading.Event()

        def slow(chat):
            gate.wait(5)
            return real(chat)
        with mock.patch.object(agent_runner.Chat, 'open', slow):
            hub.send('s', 't', 'go')
            time.sleep(0.3)                                       # потік запуску вже стоїть усередині `Chat.open`
            th = threading.Thread(target=hub.shutdown, daemon=True)
            th.start()
            time.sleep(0.3)
            gate.set()
            th.join(25)
        self.assertFalse(th.is_alive())
        time.sleep(1.5)                                           # запуск, що пішов би ПІСЛЯ вимкнення, встиг би з'явитись
        self.assertEqual(hub.own_processes(), {})
        self.assertTrue(wait_for(lambda: not any(self.alive(p) for p in self.logged_pids())), 'жоден фальшивий claude не живий після вимкнення')

    def test_a_start_that_waits_for_a_room_is_cancelled_by_shutdown_without_a_process_or_a_sync(self):
        hub = self.make('long')
        self.addCleanup(self.reap)
        gate, real, opened = threading.Event(), hub._make_room, []
        hub._make_room = lambda e: (gate.wait(5), real(e))[1]
        real_open = agent_runner.Chat.open
        with mock.patch.object(agent_runner.Chat, 'open', lambda chat: (opened.append(1), real_open(chat))[1]):
            t1 = hub.send('s', 't', 'go')
            time.sleep(0.3)
            th = threading.Thread(target=hub.shutdown, daemon=True)
            th.start()
            time.sleep(0.3)
            gate.set()
            th.join(25)
        self.assertFalse(th.is_alive())
        self.assertEqual(opened, [], 'Chat.open не викликався: процес не стартував (навіть на мить)')
        self.assertEqual(self.host.syncs, [], 'без синку')
        self.assertEqual(hub.store(self.host.task_dir('s', 't')).get(t1['id'])['state'], 'cancelled')
        self.assertEqual(hub.busy(), 0, 'слот вільний')

    def test_a_chat_reopen_in_flight_does_not_survive_shutdown(self):
        hub = self.make('turn_text')
        self.addCleanup(self.reap)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        hub.close_chat('s', 't', cid)
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'closed'))
        real, gate = agent_runner.Chat.open, threading.Event()

        def slow(chat):
            gate.wait(5)
            return real(chat)
        with mock.patch.object(agent_runner.Chat, 'open', slow):
            hub.open_chat('s', 't', cid)                          # `agent-open` стоїть у `Chat.open`
            time.sleep(0.3)
            th = threading.Thread(target=hub.shutdown, daemon=True)
            th.start()
            time.sleep(0.3)
            gate.set()
            th.join(25)
        time.sleep(1.5)
        self.assertEqual(hub.own_processes(), {})
        self.assertTrue(wait_for(lambda: not any(self.alive(p) for p in self.logged_pids())))

    def test_a_chat_that_comes_alive_during_close_all_is_closed_by_the_final_pass(self):
        hub = self.make('turn_text')
        self.addCleanup(self.reap)
        cid = hub.new_chat('s', 't')['id']
        chat = hub._chat_of(hub._entry('s', 't', cid))
        real = hub.close_all

        def late(reason='shutdown'):
            real(reason)
            agent_hub.Hub._joined(chat.open(), 10)                 # чат ожив уже після закриття всіх: «ще один прохід» його закриває
        hub.close_all = late
        hub.shutdown()
        self.assertEqual(hub.own_processes(), {})
        self.assertTrue(wait_for(lambda: not any(self.alive(p) for p in self.logged_pids())))

    # ----- 2. отруєна подія -----

    def test_a_pin_with_a_nan_or_boolean_number_does_not_poison_the_ring(self):
        hub = self.make('turn_text')
        bad = pin('c-1')
        bad['meta']['seq'] = float('nan')
        ok = pin('c-2')
        ok['meta']['seq'] = True
        self.host.pins = [bad, ok]
        hub.store(self.host.task_dir('s', 't')).add(['c-1', 'c-2'])
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        evs = hub.ring('s', 't', hub.current_chat('s', 't')).since(0)
        user = next(e for e in evs if e['type'] == 'user')
        self.assertEqual([p['n'] for p in user['pins']], [None, None])
        for e in evs:
            agent_events.sse_frame(e)                             # жодна подія кільця не ламає кадр

    def test_put_drops_non_finite_numbers_from_the_ring_and_the_journal(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        out = e.put({'type': 'text', 'id': 'm', 'text': 'x', 'n': float('nan'), 'deep': {'v': [1, float('inf'), 2]}})
        self.assertNotIn('n', out)
        self.assertEqual(out['deep'], {'v': [1, 2]})
        saved = hub.journal.replay(cid)
        self.assertEqual([ev['type'] for ev in saved], ['text'])
        self.assertNotIn('n', saved[0])

    def test_put_replaces_an_event_that_cannot_be_framed_by_a_protocol_error_in_the_same_seq_slot(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        e.put({'type': 'text', 'id': 'm', 'text': 'a'})
        bad = e.put({'type': 'Bad Type!', 'x': 1})
        e.put({'type': 'text', 'id': 'm', 'text': 'b'})
        self.assertEqual((bad['type'], bad['kind'], bad['seq']), ('error', 'protocol', 2))
        self.assertEqual([ev['seq'] for ev in e.ring.since(0)], [1, 2, 3])
        self.assertEqual([ev['type'] for ev in hub.journal.replay(cid)], ['text', 'error', 'text'])
        for ev in e.ring.since(0):
            agent_events.sse_frame(ev)

    # ----- 3. `_release` не затирає новий хід -----

    def test_the_release_of_a_finished_turn_keeps_a_newer_turn_of_the_same_chat(self):
        hub = self.make('turn_text')
        t = hub.send('s', 't', 'a')
        self.assertTrue(self.finished('s', 't', t['id']))
        e = hub._entry('s', 't', hub.current_chat('s', 't'))
        with hub._lock:
            hub._running[('s', 't')] = 'B'                        # `_pump` уже призначив новий хід B, поки кінець A ще не віддав слот
            e.turn_id = 'B'
        hub._release('s', 't', e, 'A')
        self.assertEqual(e.turn_id, 'B')
        self.assertEqual(hub._running.get(('s', 't')), 'B', 'слот B не знято')
        self.assertTrue(hub.cancel('s', 't'), '«Стоп» знаходить хід B')
        self.assertTrue(e.cancel_flag)
        hub._release('s', 't', e, 'B')
        self.assertEqual((e.turn_id, e.cancel_flag), (None, False))
        self.assertEqual(hub.busy(), 0)

    # ----- 4. видалення атомарне з чергою -----

    def test_a_chat_with_a_queued_turn_cannot_be_deleted_and_no_process_starts_for_it(self):
        hub = self.make('long')
        self.addCleanup(self.reap)
        t1 = hub.send('s', 't', 'one')
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', t1['id']) == 'running'))
        c2 = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'two', c2)
        with self.assertRaises(agent_hub.HubError) as c:
            hub.delete_chat('s', 't', c2)
        self.assertEqual(c.exception.code, 'busy')
        self.assertIn(c2, [r['id'] for r in hub.chats('s', 't')])
        hub.cancel('s', 't')                                      # слот вільний: хід на c2 стартує як належить
        self.assertTrue(wait_for(lambda: hub._entries[c2].chat is not None and hub._entries[c2].chat.state in ('running', 'idle', 'waiting')))
        hub.cancel('s', 't')

    def test_a_chat_that_is_being_deleted_is_not_given_a_turn_by_the_queue(self):
        hub = self.make('turn_text')
        self.addCleanup(self.reap)
        cid = hub.new_chat('s', 't')['id']
        gate, real = threading.Event(), hub._close
        hub._close = lambda chat, reason: (gate.wait(5), real(chat, reason))[1] if reason == 'deleted' else real(chat, reason)
        th = threading.Thread(target=hub.delete_chat, args=('s', 't', cid), daemon=True)
        th.start()
        self.assertTrue(wait_for(lambda: hub._entries[cid].deleting))
        self.host.pins = [pin('c-9')]
        hub.store(self.host.task_dir('s', 't')).add(['c-9'])
        with self.assertRaises(agent_hub.HubError) as refused:
            hub.send('s', 't', 'late', cid)                       # пізня відправка в чат, що видаляється, відхиляється (C1 R-3): текст лишається в композері
        self.assertEqual(refused.exception.code, 'no-chat')
        self.assertEqual(hub.batch_view('s', 't')['pending'], ['c-9'], 'пін лишився в пачці')
        self.assertEqual([m for m in self.log_lines() if m['kind'] == 'argv'], [], 'процес мертвого чату не стартував')
        self.assertEqual(hub.busy(), 0)
        gate.set()
        th.join(10)

    # ----- 5. вибраний на закриття чат -----

    def test_a_victim_is_marked_leaving_while_it_is_closed_and_unmarked_after(self):
        hub = self.make('turn_text', max_live=1)
        t1 = hub.send('s', 't1', 'go')
        self.assertTrue(self.finished('s', 't1', t1['id']))
        victim = hub._entry('s', 't1', hub.current_chat('s', 't1'))
        seen, real = [], hub._close

        def spy(chat, reason):
            if chat is victim.chat:
                seen.append((reason, victim.leaving))
            return real(chat, reason)
        hub._close = spy
        t2 = hub.send('s', 't2', 'go')
        self.assertTrue(self.finished('s', 't2', t2['id']))
        self.assertEqual(seen, [('idle', True)])
        self.assertFalse(victim.leaving)

    def test_tick_marks_the_chat_it_closes_as_leaving(self):
        hub = self.make('turn_text', idle_close_s=0)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        e = hub._entry('s', 't', hub.current_chat('s', 't'))
        self.assertTrue(wait_for(lambda: e.chat.state == 'idle'))
        seen, real = [], hub._close
        hub._close = lambda chat, reason: (seen.append(e.leaving), real(chat, reason))[1]
        hub.tick()
        self.assertEqual(seen, [True])
        self.assertFalse(e.leaving)

    def test_the_queue_keeps_the_turn_of_a_leaving_chat_until_it_is_closed(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        e.leaving = True
        hub._queue.append({'turn': 'T', 'space': 's', 'task': 't', 'chat': cid, 'at': 0})
        hub._pump()
        self.assertEqual([q['turn'] for q in hub._queue], ['T'])
        self.assertEqual(hub._running, {})
        self.assertIsNone(e.turn_id)
        with hub._lock:
            hub._queue.clear()

    def test_two_starters_never_put_more_processes_on_the_machine_than_the_limit(self):
        hub = self.make('turn_text', max_live=2)
        self.addCleanup(self.reap)
        for task in ('t1', 't2'):
            t = hub.send('s', task, 'go')
            self.assertTrue(self.finished('s', task, t['id']))
        peak, stop = [0], threading.Event()

        def sample():
            while not stop.is_set():
                peak[0] = max(peak[0], len(hub.own_processes()))
                time.sleep(0.002)
        sampler = threading.Thread(target=sample, daemon=True)
        sampler.start()
        try:
            ts = [hub.send('s', task, 'go') for task in ('t3', 't4')]
            for task, t in zip(('t3', 't4'), ts):
                self.assertTrue(self.finished('s', task, t['id']))
        finally:
            stop.set()
            sampler.join(5)
        self.assertLessEqual(peak[0], 2)

    # ----- 7. відтворення журналу -----

    def test_the_journal_is_read_outside_the_hub_lock(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        hub.shutdown()
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=hub.defaults,
                             tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        e = hub2._entry('s', 't', cid)
        gate, entered, real = threading.Event(), threading.Event(), hub2.journal.replay

        def slow(chat_id):
            entered.set()
            gate.wait(5)
            return real(chat_id)
        hub2.journal.replay = slow
        th = threading.Thread(target=hub2._replay, args=(e,), daemon=True)
        th.start()
        self.assertTrue(entered.wait(5))
        got = hub2._lock.acquire(timeout=1.0)                     # повільний диск одного чату не тримає замок хаба
        if got:
            hub2._lock.release()
        gate.set()
        th.join(10)
        self.assertTrue(got)

    def test_a_ring_that_already_has_events_does_not_read_the_journal_again(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        e = hub._entry('s', 't', hub.current_chat('s', 't'))
        self.assertTrue(e.ring.last)
        reads, real = [], hub.journal.replay
        hub.journal.replay = lambda chat_id: (reads.append(chat_id), real(chat_id))[1]
        hub._replay(e)
        self.assertEqual(reads, [], 'кільце не порожнє: файл журналу не читається')

    def test_a_live_event_that_arrives_while_the_journal_is_read_is_not_overwritten_by_the_history(self):
        hub = self.make('turn_text')
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        cid = hub.current_chat('s', 't')
        hub.shutdown()
        hub2 = agent_hub.Hub(home=self.home, runtime=hub.runtime, host=self.host, index=agent_store.ChatIndex(self.home), defaults=hub.defaults,
                             tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(hub2.shutdown)
        e = hub2._entry('s', 't', cid)
        gate, entered, real = threading.Event(), threading.Event(), hub2.journal.replay

        def slow(chat_id):
            got = real(chat_id)
            entered.set()
            gate.wait(5)
            return got
        hub2.journal.replay = slow
        th = threading.Thread(target=hub2._replay, args=(e,), daemon=True)
        th.start()
        self.assertTrue(entered.wait(5))
        e.put({'type': 'text', 'id': 'live', 'text': 'live'})
        gate.set()
        th.join(10)
        self.assertEqual([ev['type'] for ev in e.ring.since(0)], ['text'], 'історія не лягла поверх живої події')

    # ----- 8. журнал у порядку seq -----

    def test_the_journal_order_equals_the_ring_order_under_concurrent_puts(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        e = hub._entry('s', 't', cid)
        real = e.journal.append

        def slow(chat_id, ev):
            if ev.get('text') == 'A':
                time.sleep(0.3)                                    # A затримано на диску: без спільного замка B обігнав би її в журналі
            return real(chat_id, ev)
        e.journal.append = slow
        a = threading.Thread(target=e.put, args=({'type': 'text', 'id': 'm', 'text': 'A'},), daemon=True)
        a.start()
        time.sleep(0.1)
        b = threading.Thread(target=e.put, args=({'type': 'text', 'id': 'm', 'text': 'B'},), daemon=True)
        b.start()
        a.join(5)
        b.join(5)
        self.assertEqual([ev['text'] for ev in e.ring.since(0)], ['A', 'B'])
        self.assertEqual([ev['text'] for ev in hub.journal.replay(cid)], ['A', 'B'])

    # ----- 10. потоки після вимкнення -----

    def test_no_agent_thread_is_alive_after_shutdown(self):
        before = set(threading.enumerate())                        # потоки інших тестів цього процесу не рахуються
        hub = self.make('turn_text', tick_s=0.01)
        t1 = hub.send('s', 't', 'go')
        self.assertTrue(self.finished('s', 't', t1['id']))
        inside = threading.Event()

        def slow_tick():
            inside.set()
            time.sleep(0.6)                                        # службовий потік у середині тіку, коли хаб вимикають
        hub.tick = slow_tick
        self.assertTrue(inside.wait(5))
        hub.shutdown()
        self.assertFalse(hub._maint.is_alive(), 'shutdown дочекався службового потоку')
        mine = lambda: [x.name for x in threading.enumerate() if x not in before and x.name.startswith('agent-') and x.is_alive()]  # noqa: E731
        self.assertTrue(wait_for(lambda: not mine(), 5), mine())


if __name__ == '__main__':
    unittest.main()
