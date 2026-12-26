"""Чат агента (`app/agent_runner.py`) проти фальшивого `claude`: запуск, прапори, налаштування, хід, помилки, міст дозволів, скасування, процеси."""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import agent_bridge  # noqa: E402
import agent_host  # noqa: E402
import agent_policy  # noqa: E402
import agent_runner as ar  # noqa: E402
import agent_stream  # noqa: E402
import scenarios  # noqa: E402
import spaces  # noqa: E402

SID = scenarios.SID


def wait_for(pred, timeout=10.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.01)
    return False


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


class CanvasStub:
    """Те, що робитиме `POST /api/agent/bridge` плану A2: секрет у заголовку → `chat.bridge_ask` → тіло відповіді."""

    def __init__(self, chat_getter):
        stub = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
                stub.seen.append((self.path, self.headers.get('X-Deai-Chat'), body))
                try:
                    out, code = chat_getter().bridge_ask(self.headers.get('X-Deai-Bridge-Secret'), body), 200
                except agent_bridge.BadSecret:
                    out, code = {'ok': False, 'error': 'bridge-secret'}, 403
                except agent_policy.PolicyError:
                    out, code = {'ok': False, 'error': 'bad-request'}, 400
                data = json.dumps(out).encode()
                self.send_response(code)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        self.seen = []
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, args=(0.01,), daemon=True).start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class Harness:
    def __init__(self, tc, scenario, *, session_id=None, spec=None, snapshot_s=0.05, grace_s=2.0, interrupt_wait_s=2.0, hooks_off=True, prompt='agent mode text'):
        self.home = tempfile.mkdtemp(prefix='agent-home-')
        self.task = os.path.join(self.home, 'task')
        os.makedirs(self.task)
        tc.addCleanup(shutil.rmtree, self.home, True)
        self.log, self.bgpid = os.path.join(self.home, 'fake.log'), os.path.join(self.home, 'bg.pid')
        self.events, self.lock = [], threading.Lock()
        self.scenario_path = scenarios.write_scenario(self.home, scenario)
        self.canvas = CanvasStub(lambda: self.chat)
        tc.addCleanup(self.canvas.stop)
        self.deps = ar.Deps(home=self.home, launch_argv=lambda: scenarios.seam_argv(self.scenario_path, self.log, self.bgpid), claude_path=lambda: '/usr/bin/claude',
                            mcp_servers=lambda: [{'name': 'deai', 'command': 'python3', 'args': ['x'], 'env': [{'name': 'DEAI_PORT', 'value': '1'}]}],
                            system_prompt=lambda: prompt, canvas_port=lambda: self.canvas.port, hooks_off=lambda: hooks_off, snapshot_s=snapshot_s, grace_s=grace_s,
                            interrupt_wait_s=interrupt_wait_s,
                            environ={'HOME': self.home, 'PATH': os.environ.get('PATH', ''), 'ANTHROPIC_API_KEY': 'sk-x', 'CLAUDE_CODE_ENTRYPOINT': 'x',
                                     'CLAUDE_FOO': '1', 'AI_AGENT': 'a', 'HTTPS_PROXY': 'http://proxy.example:3128'})
        self.spec = spec or ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir=self.task, session_id=session_id)
        self.spec.task_dir = self.task
        tc.addCleanup(self._reap)                                    # виконається ПІСЛЯ chat.close: те, що тест навмисно зламав (підмінений вихід), не лишається жити
        self.chat = ar.Chat(self.spec, self.deps, self.sink)
        tc.addCleanup(self._close)

    def open(self):
        """`Chat.open` не блокує: тест чекає на потік запуску, а далі перевіряє стан."""
        t = self.chat.open()
        if t is not None:
            t.join(20)
        return t

    def _close(self):
        t = self.chat.close()                                          # зупинка процесу йде в робочому потоці: тест чекає на нього, а не лишає його напризволяще
        if t is not None:
            t.join(15)

    def _reap(self):
        """Страховка тестів: фальшиві `claude` цього тесту (за каталогом, що належить лише йому) і фонова оболонка добиваються за PID."""
        out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
        pids = [int(line.split(None, 1)[0]) for line in out.splitlines() if self.home in line and 'fake_claude.py' in line]
        try:
            with open(self.bgpid, encoding='utf-8') as f:
                pids.append(int(f.read().strip()))
        except (OSError, ValueError):
            pass
        for pid in pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass

    def sink(self, kind, payload):
        with self.lock:
            self.events.append((kind, payload))

    def kinds(self):
        with self.lock:
            return [k for k, _ in self.events]

    def of(self, kind):
        with self.lock:
            return [p for k, p in self.events if k == kind]

    def wait_kind(self, kind, n=1, timeout=10.0):
        return wait_for(lambda: len(self.of(kind)) >= n, timeout)

    def records(self, kind=None):
        try:
            with open(self.log, encoding='utf-8') as f:
                rows = [json.loads(x) for x in f if x.strip()]
        except OSError:
            return []
        return [r for r in rows if kind is None or r['kind'] == kind]

    def argvs(self):
        """Прапори запусків БЕЗ сталого правила «спитай про відповідь і закриття»: воно є в кожній розмові, і його перевіряє `TeamConversation`."""
        return [scenarios.without_standing_rule(r['msg']) for r in self.records('argv')]

    def flag(self, name, n=-1):
        a = self.argvs()[n]
        return a[a.index(name) + 1] if name in a else None

    def go(self, text='go', on_end=None):
        # `turn_end` виходить ПЕРЕД «вільний» (state idle): наступний хід починаємо, коли чат уже вільний
        wait_for(lambda: self.chat.state not in ('running', 'waiting', 'starting'), 5)
        self.chat.run_turn(text, on_end=on_end)


def bounded_ask(h, secret, payload):
    """`bridge_ask` у потоці: або тіло відповіді, або виняток; застряг (чекає людину) — `TimeoutError`, а не зависання тесту."""
    box = {}

    def call():
        try:
            box['r'] = h.chat.bridge_ask(secret, payload)
        except BaseException as e:  # noqa: BLE001
            box['e'] = e
    th = threading.Thread(target=call, daemon=True)
    th.start()
    th.join(2)
    if th.is_alive():
        h.chat._deny_all('test cleanup')
        th.join(2)
        raise TimeoutError('bridge_ask чекає людину')
    if 'e' in box:
        raise box['e']
    return box['r']


class Spawn(unittest.TestCase):
    def test_flags_env_and_mcp_config_of_a_new_chat(self):
        h = Harness(self, 'handshake')
        h.open()
        self.assertEqual(h.chat.state, 'idle')
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        a = h.argvs()[0]
        for pair in (('--input-format', 'stream-json'), ('--output-format', 'stream-json'), ('--permission-mode', 'acceptEdits'),
                     ('--permission-prompt-tool', 'mcp__deai_perm__approve'), ('--settings', '{"disableAllHooks":true}'), ('--append-system-prompt', 'agent mode text')):
            self.assertEqual(a[a.index(pair[0]) + 1], pair[1], pair[0])
        for flag in ('-p', '--verbose', '--include-partial-messages'):
            self.assertIn(flag, a)
        for flag in ('--resume', '--model', '--effort', '--strict-mcp-config'):
            self.assertNotIn(flag, a, flag)
        cfg_path = a[a.index('--mcp-config') + 1]
        self.assertEqual(oct(os.stat(cfg_path).st_mode & 0o777), '0o600')
        with open(cfg_path) as f:
            cfg = json.load(f)['mcpServers']
        self.assertEqual(sorted(cfg), ['deai', 'deai_perm'])
        self.assertEqual(cfg['deai']['env'], {'DEAI_PORT': '1'})
        self.assertEqual(sorted(cfg['deai_perm']['env']), ['DEAI_BRIDGE_SECRET', 'DEAI_CHAT', 'DEAI_PORT'])
        self.assertEqual(cfg['deai_perm']['env']['DEAI_PORT'], str(h.canvas.port))
        self.assertTrue(cfg['deai_perm']['args'][-1].endswith(os.path.join('bin', 'deai-permission-mcp.py')))
        self.assertEqual(h.records('cwd')[0]['msg'], os.path.realpath(h.task))

    def test_hooks_all_passes_no_settings_flag(self):
        h = Harness(self, 'handshake', hooks_off=False)
        h.open()
        self.assertTrue(wait_for(lambda: h.argvs()))
        self.assertNotIn('--settings', h.argvs()[0])

    def test_stored_model_and_effort_become_flags_and_are_confirmed_by_init(self):
        spec = ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', mode='plan', model='sonnet', effort='high')
        h = Harness(self, 'handshake', spec=spec)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--model'), h.flag('--effort'), h.flag('--permission-mode')), ('sonnet', 'high', 'plan'))
        self.assertEqual((h.chat.current('model'), h.chat.current('effort'), h.chat.current('mode')), ('sonnet', 'high', 'plan'))

    def test_the_process_gets_the_clean_env(self):
        h = Harness(self, 'handshake')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        keys = h.records('env')[0]['msg']
        for k in ('ANTHROPIC_API_KEY', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_FOO', 'AI_AGENT', 'CLAUDE_CODE_EXECUTABLE'):
            self.assertNotIn(k, keys, k)
        self.assertIn('HTTPS_PROXY', keys)
        self.assertIn('CLAUDE_CODE_DISABLE_FILE_MENTIONS', keys)

    def test_the_directory_of_claude_is_first_on_the_path_of_the_process(self):
        h = Harness(self, 'handshake')
        h.deps.claude_path = lambda: '/opt/zz-claude-bin/claude'
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.records('path')[0]['msg'].split(':')[0], '/opt/zz-claude-bin')

    def test_open_twice_starts_one_process(self):
        h = Harness(self, 'handshake')
        ts = [threading.Thread(target=h.open) for _ in range(3)]
        for t in ts:
            t.start()
        for t in ts:
            t.join(10)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, len(h.argvs())), ('idle', 1))
        self.assertEqual([p['state'] for p in h.of('state')].count('starting'), 1, 'другий open — не новий запуск (і не нова подія)')

    def test_failures_of_open_end_in_error_without_leaking_the_cause(self):
        for what in ('no_argv', 'bad_launch', 'mcp_raises', 'bad_value'):
            h = Harness(self, 'handshake')
            if what == 'no_argv':
                h.deps.launch_argv = lambda: None
            elif what == 'bad_launch':
                h.deps.launch_argv = lambda: ['/nonexistent/claude-SECRET-DETAIL']
            elif what == 'mcp_raises':
                h.deps.mcp_servers = lambda: 1 / 0
            else:
                h.spec.model = '--dangerously-skip-permissions'
            h.open()
            self.assertEqual(h.chat.state, 'error', what)
            self.assertIsNone(h.chat._stream, what)
            err = h.of('error')[0]
            self.assertEqual((err['kind'], err['text']), ('process', ar.ERROR_TEXT['process']), what)
            self.assertNotIn('SECRET-DETAIL', json.dumps(h.events), what)
            self.assertNotIn('ZeroDivisionError', json.dumps(h.events), what)

    def test_init_may_come_at_process_start_or_with_the_turn(self):
        for name in ('init_start', 'handshake'):
            h = Harness(self, name)
            h.open()
            h.go()
            self.assertTrue(h.wait_kind('turn_end'), name)
            self.assertEqual(h.spec.session_id, SID, name)
            self.assertEqual([p['model'] for p in h.of('line') if p.get('subtype') == 'init'], ['claude-default'], name)



class Turns(unittest.TestCase):
    def test_turn_streams_cleaned_lines_and_ends(self):
        h = Harness(self, 'turn_text')
        h.open()
        ended = []
        h.go('hello', on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle' and ended))
        self.assertEqual(ended, ['completed'])
        types = [(p['type'], p.get('subtype')) for p in h.of('line')]
        self.assertEqual(types[0], ('system', 'init'))
        self.assertEqual(types[-1], ('result', 'success'))
        self.assertEqual({t for t, _ in types}, {'system', 'stream_event', 'assistant', 'user', 'result'})
        init = h.of('line')[0]
        self.assertEqual(sorted(init), ['model', 'permissionMode', 'session_id', 'slash_commands', 'subtype', 'toolCount', 'tools', 'type'])
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['error'], te['cancelled'], te['cost'], te['usage']['output_tokens']), ('completed', None, False, 0.0123, 16))
        self.assertEqual(h.of('config')[0]['sessionId'], SID)

    def test_noise_unknown_types_and_account_data_never_reach_the_stream(self):
        h = Harness(self, 'noise')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        blob = json.dumps(h.events)
        self.assertNotIn('ACCOUNT', blob)
        self.assertNotIn('hook_started', blob)
        self.assertNotIn('zzz', blob)
        self.assertEqual(h.of('turn_end')[0]['error'], None)
        s = h.chat._stream
        self.assertEqual((s.malformed, s.oversized), (2, 0))
        systems = [l for l in h.of('line') if l.get('type') == 'system']
        self.assertEqual([l.get('subtype') for l in systems], ['init'], 'з рядків system доходить лише init: акаунт, хуки та інше відкинуті')

    def test_a_second_turn_while_running_is_busy_and_a_bad_content_changes_nothing(self):
        h = Harness(self, 'long')
        h.open()
        with self.assertRaises(ValueError):
            h.chat.run_turn([{'type': 'document'}])
        self.assertEqual(h.chat.state, 'idle')
        h.go()
        with self.assertRaises(ar.Busy):
            h.go('again')

    def test_second_turn_reuses_the_process(self):
        h = Harness(self, 'two_turns')
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(len(h.argvs()), 1)
        self.assertEqual(len(h.records('user')), 2)

    def test_image_blocks_reach_the_process_as_base64(self):
        h = Harness(self, 'handshake')
        h.open()
        png = 'iVBORw0KGgo='
        h.go([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': png}}, {'type': 'text', 'text': 'look'}])
        self.assertTrue(h.wait_kind('turn_end'))
        line = json.loads(h.records('user')[0]['msg'])
        self.assertEqual(line['message']['content'][0]['source']['data'], png)
        self.assertEqual(line['message']['content'][1], {'type': 'text', 'text': 'look'})

    def test_error_kinds_are_told_apart_and_text_is_fixed(self):
        for scenario, kind in (('auth_error', 'auth'), ('limit_error', 'limit'), ('billing_error', 'billing'), ('odd_error', 'protocol'), ('rate_other', 'limit')):
            h = Harness(self, scenario)
            h.open()
            h.go()
            self.assertTrue(h.wait_kind('turn_end'), scenario)
            err = h.of('error')[0]
            self.assertEqual((err['kind'], err['text']), (kind, ar.ERROR_TEXT[kind]), scenario)
            self.assertEqual((h.chat.state, h.of('turn_end')[0]['error']), ('idle', kind), scenario)
            self.assertNotIn('Invalid API key', json.dumps(h.events), scenario)

    def test_a_limit_from_the_rate_event_marks_a_bland_error_but_only_for_its_own_turn(self):
        h = Harness(self, 'rate_then_odd')
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.rate['status'], 'rejected')
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(h.of('error')[0]['kind'], 'protocol', 'ліміт попереднього ходу не належить цій помилці')

    def test_classify_result_table(self):
        c = ar.classify_result
        self.assertIsNone(c({'is_error': False, 'result': 'Invalid API key'}))
        self.assertIsNone(c({'is_error': True, 'terminal_reason': 'aborted_streaming', 'result': 'x'}))
        self.assertEqual(c({'is_error': True, 'result': 'Credit balance is too low'}), 'billing')
        self.assertEqual(c({'is_error': True, 'result': 'boom'}, {'status': 'rejected'}), 'limit')
        self.assertEqual(c({'is_error': True, 'result': '5-hour limit reached'}), 'limit')
        self.assertEqual(c({'is_error': True, 'result': 'x', 'api_error_status': 401}), 'auth')
        self.assertEqual(c({'is_error': True, 'result': 'Please run /login'}), 'auth')
        self.assertEqual(c({'is_error': True, 'result': 'boom'}), 'protocol')
        self.assertTrue(set(ar.ERROR_TEXT) == set(ar.ERROR_KINDS))

    def test_crash_mid_turn(self):
        h = Harness(self, 'crash')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertEqual(h.of('error')[-1]['kind'], 'process')
        self.assertEqual((h.of('turn_end')[0]['stopReason'], h.of('turn_end')[0]['error']), ('error', 'process'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.open()                                             # «Перезапустити»: `--resume` тієї ж сесії
        self.assertTrue(wait_for(lambda: len(h.argvs()) == 2))
        self.assertEqual((h.chat.state, h.flag('--resume')), ('idle', SID))

    def test_an_exit_during_the_write_belongs_to_the_turn_being_written(self):
        h = Harness(self, 'handshake')
        h.open()
        stream = h.chat._stream

        def send(line):
            h.chat._on_exit(stream, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
            raise agent_stream.StreamClosed()
        stream.send = send
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 3))
        self.assertEqual(h.of('turn_end')[0]['error'], 'process')

    def test_an_exit_that_lands_right_after_a_successful_write_is_still_this_turns(self):
        h = Harness(self, 'handshake')
        h.open()
        stream = h.chat._stream

        def send(line):                                                  # запис удався, а процес зник до того, як `send` повернувся
            h.chat._on_exit(stream, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        stream.send = send
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 3))
        self.assertEqual(h.of('turn_end')[0]['error'], 'process')

    def test_exit_without_a_result_is_a_process_error(self):
        h = Harness(self, 'no_result')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'process'))

    def test_a_resume_that_exits_before_init_is_gone(self):
        h = Harness(self, 'gone', session_id=SID)
        h.open()
        self.assertTrue(h.wait_kind('error'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'gone'))
        self.assertEqual(h.flag('--resume'), SID)
        h2 = Harness(self, 'crash')
        h2.open()
        h2.go()
        self.assertTrue(h2.wait_kind('turn_end'))
        self.assertEqual(h2.of('error')[0]['kind'], 'process', 'без --resume це не `gone`')

    def test_a_resumed_chat_works_and_keeps_its_session(self):
        h = Harness(self, 'handshake', session_id=SID)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--resume'), h.spec.session_id, h.chat.state), (SID, SID, 'idle'))


class HooksChange(unittest.TestCase):
    """«Хуки» — прапор процесу, тож зміну вибору підхоплює той самий механізм, що й модель, режим і рівень міркування: простій процес із чужими прапорами
    зупиняється, а хід, що починається, запускає новий з `--resume`. Хід, що йде, ніколи не перезапускається."""

    def test_a_change_reaches_an_idle_process_at_the_next_turn_in_both_directions(self):
        h = Harness(self, 'two_turns', hooks_off=False)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        pid = h.chat._stream.pid
        self.assertNotIn('--settings', h.argvs()[0])
        h.deps.hooks_off = lambda: True                                        # дизайнер обрав «Вимкнені», поки процес простоює
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertFalse(alive(pid), 'старий процес зупинено')
        self.assertEqual((len(h.argvs()), h.flag('--settings'), h.flag('--resume')), (2, '{"disableAllHooks":true}', SID))
        self.assertEqual(h.of('error'), [], 'зупинка заради нових прапорів не помилка')
        h.deps.hooks_off = lambda: False
        h.go('three')
        self.assertTrue(h.wait_kind('turn_end', 3))
        self.assertEqual((len(h.argvs()), h.flag('--settings'), h.flag('--resume')), (3, None, SID))
        self.assertEqual(h.of('error'), [])

    def test_no_change_means_one_process(self):
        h = Harness(self, 'two_turns', hooks_off=True)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        pid = h.chat._stream.pid
        h.deps.hooks_off = lambda: True                                        # вибір читається знову, але той самий: прапори не змінились
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.chat._stream.pid), (1, pid))

    def test_a_change_during_a_running_turn_waits_for_its_end(self):
        h = Harness(self, 'long', hooks_off=True)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        h.deps.hooks_off = lambda: False
        h.chat._restart_if_changed()                                           # те, що робить кожен виклик налаштувань і кінець ходу
        self.assertTrue(alive(pid), 'хід, що йде, не перезапускається')
        self.assertEqual(h.chat.state, 'running')
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.flag('--settings')), (2, None))

    def test_a_setting_that_cannot_be_read_while_the_hooks_are_on_turns_them_off_at_the_next_turn(self):
        h = Harness(self, 'two_turns', hooks_off=False)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        asked = []

        def boom():
            asked.append(1)
            raise RuntimeError('registry unreadable')
        h.deps.hooks_off = boom
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertTrue(asked, 'збійна функція справді була спробувана')
        self.assertEqual((len(h.argvs()), h.flag('--settings')), (2, '{"disableAllHooks":true}'))

    def test_the_setting_is_never_read_under_a_lock_of_the_chat_and_a_slow_one_blocks_nothing(self):
        h = Harness(self, 'two_turns', hooks_off=False)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        free, calls, inside = [], [], threading.Event()
        slow = {'on': False}

        def probe(lock):
            got = []

            def take():
                ok = lock.acquire(timeout=0.5)
                got.append(ok)
                if ok:
                    lock.release()
            t = threading.Thread(target=take)
            t.start()
            t.join(2)
            return got == [True]

        def watched():
            calls.append(1)
            free.append((probe(h.chat._lock), probe(h.chat._elock)))           # чужий потік бере замок: якщо його тримає той, хто питає, — не візьме
            if slow['on']:
                inside.set()
                time.sleep(0.8)
            return True
        h.deps.hooks_off = watched
        slow['on'] = True
        t = threading.Thread(target=lambda: h.go('two'), daemon=True)
        t.start()
        self.assertTrue(inside.wait(5))
        t0 = time.monotonic()
        h.chat.pid()
        h.chat.cancel()
        self.assertLess(time.monotonic() - t0, 0.4, 'повільне читання вибору не тримає ні pid(), ні cancel()')
        t.join(10)
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertTrue(calls)
        self.assertTrue(all(a and b for a, b in free), free)

    def test_a_model_change_and_a_hooks_change_together_give_one_new_process(self):
        h = Harness(self, 'two_turns', hooks_off=False)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        h.deps.hooks_off = lambda: True
        self.assertEqual(h.chat.set_config('model', 'haiku'), {'held': False})
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.flag('--model'), h.flag('--settings')), (2, 'haiku', '{"disableAllHooks":true}'))

    def _gate(self, h):
        """Затримка МІЖ рішенням «процес застарів» і зупинкою: перший виклик `_stop_process` стає на воротах, поки тест не відкриє їх (решта викликів ідуть без затримки)."""
        at_stop, release, calls = threading.Event(), threading.Event(), []
        real = h.chat._stop_process

        def gated(*a, **k):
            calls.append(k)
            if len(calls) == 1:
                at_stop.set()
                release.wait(5)
            return real(*a, **k)
        h.chat._stop_process = gated
        return at_stop, release, calls

    def _a_turn_starts_in_the_gap(self, h, start):
        """Простій процес, `start` (потік) вирішує його зупинити і стає на воротах; вибір вертається, і на ТОМУ САМОМУ процесі починається хід; ворота відкриваються."""
        at_stop, release, calls = self._gate(h)
        stream, pid = h.chat._stream, h.chat._stream.pid
        t = threading.Thread(target=start, daemon=True)
        t.start()
        self.assertTrue(at_stop.wait(5), 'рішення «зупинити» було прийняте')
        return stream, pid, release, calls, t

    def _the_turn_survives(self, h, stream, pid, release, t):
        release.set()
        t.join(5)
        self.assertIs(h.chat._stream, stream, 'хід, що почався, не втратив свій процес')
        self.assertEqual(h.chat.state, 'running')
        self.assertTrue(alive(pid))
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end', 2), 'хід закінчився сам, а не завис')
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 5))
        self.assertEqual((h.of('error'), len(h.argvs())), ([], 1), 'без помилки й без нового процесу')

    def test_a_restart_decided_for_an_idle_process_never_stops_a_turn_that_started_in_the_gap(self):
        h = Harness(self, {'turns': [[scenarios.text('one')], [scenarios.text('start'), {'op': 'wait'}]]}, hooks_off=False)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        h.deps.hooks_off = lambda: True                                        # вибір змінився: процес застарів
        stream, pid, release, calls, t = self._a_turn_starts_in_the_gap(h, h.chat._restart_if_changed)
        h.deps.hooks_off = lambda: False                                       # а тепер вернувся (інший читач бачив інше значення)
        h.go('two')
        self._the_turn_survives(h, stream, pid, release, t)

    def test_a_setting_changed_in_the_gap_never_stops_a_turn_that_started_on_the_same_process(self):
        h = Harness(self, {'turns': [[scenarios.text('one')], [scenarios.text('start'), {'op': 'wait'}]]}, hooks_off=True)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        stream, pid, release, calls, t = self._a_turn_starts_in_the_gap(h, lambda: h.chat.set_config('model', 'haiku'))
        with h.chat._lock:
            h.chat._want.clear()                                             
        h.go('two')
        self._the_turn_survives(h, stream, pid, release, t)


class DetachedProcess(unittest.TestCase):
    """Хід, якому процес віддається вже ПІСЛЯ того, як його відчепив інший потік (`_mode_mismatch`), ніколи не лишається «біжучим»: ні запису, ні відмітки `sent`."""

    def test_a_turn_is_never_given_to_a_process_the_chat_has_let_go(self):
        h = Harness(self, {'turns': [[scenarios.text('one')], [scenarios.text('two')]]}, hooks_off=True)
        real_ensure, real_stop, hold = h.chat._ensure_stream, h.chat._stop_in_worker, threading.Event()
        self.addCleanup(hold.set)

        def late_stop(stream):                                                 # зупинка процесу запізнюється, як буває на завантаженій машині: запис у його канал ще вдався б
            def later():
                hold.wait(10)
                stream.stop()
            t = threading.Thread(target=later, daemon=True)
            t.start()
            with h.chat._lock:
                h.chat._stoppers = [x for x in h.chat._stoppers if x.is_alive()] + [t]
            return t
        h.chat._stop_in_worker = late_stop
        detached = []

        def ensure(epoch=None):
            s = real_ensure(epoch)
            if not detached:
                detached.append(s)
                h.chat._mode_mismatch(s)                                       # `system/init` з чужим режимом приходить між запуском і відміткою `sent`
            return s
        h.chat._ensure_stream = ensure
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end', 1, 6), 'хід закінчився, а не завис')
        self.assertEqual([e['kind'] for e in h.of('error')], ['protocol'], 'одна помилка на чат: друга не повідомляється')
        self.assertEqual(h.records('user'), [], 'у відчеплений процес нічого не записано')
        self.assertEqual(h.chat.state, 'error')
        hold.set()
        h.chat._stop_in_worker = real_stop
        h.chat._ensure_stream = real_ensure
        h.open()
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2, 10), 'наступний `open` і хід працюють')


class Config(unittest.TestCase):
    def test_a_changed_value_respawns_with_resume_and_new_flags_only_when_it_changed(self):
        h = Harness(self, 'two_turns')
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        pid = h.chat._stream.pid
        self.assertEqual(h.chat.set_config('mode', 'acceptEdits'), {'held': False})       # те саме значення: процес не чіпаємо
        self.assertEqual(h.chat._stream.pid, pid)
        self.assertEqual(h.chat.set_config('mode', 'plan'), {'held': False})
        self.assertTrue(wait_for(lambda: not alive(pid)))
        self.assertEqual(h.chat.current('mode'), 'acceptEdits', 'записується лише те, що процес підтвердив')
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.flag('--permission-mode'), h.flag('--resume')), (2, 'plan', SID))
        self.assertEqual(h.chat.current('mode'), 'plan')
        self.assertEqual(h.chat.set_config('model', 'haiku'), {'held': False})
        h.go('three')
        self.assertTrue(h.wait_kind('turn_end', 3))
        self.assertEqual((h.flag('--model'), h.chat.current('model')), ('haiku', 'haiku'))

    def test_a_change_during_a_turn_is_held_until_it_ends(self):
        h = Harness(self, 'long')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        self.assertEqual(h.chat.set_config('effort', 'high'), {'held': True})
        self.assertEqual(h.chat.held, {'effort': 'high'})
        self.assertTrue(alive(pid))
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.held, h.chat.state), ({}, 'idle'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(h.flag('--effort'), 'high')

    def test_bad_values_are_refused(self):
        h = Harness(self, 'handshake')
        h.open()
        for cid, v in (('mode', 'bypassPermissions'), ('mode', 'dontAsk'), ('mode', 'default'), ('model', '--dangerously'), ('model', ''), ('model', 5),
                       ('effort', 'a b'), ('fast', 'on'), ('nope', 'x'), ('mode', []), ('mode', {})):
            with self.assertRaises(ValueError, msg=(cid, v)):
                h.chat.set_config(cid, v)

    def test_a_model_the_init_does_not_confirm_is_not_stored(self):
        h = Harness(self, 'init_other_model')
        h.open()
        h.chat.set_config('model', 'sonnet')
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertIsNone(h.spec.model)
        self.assertEqual(h.of('config')[-1]['actual']['model'], 'claude-other')

    def test_a_mode_the_init_does_not_confirm_fails_the_chat(self):
        h = Harness(self, 'init_other_mode')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'protocol'))
        self.assertIsNone(h.chat._stream)

    def test_the_cli_default_mode_name_is_accepted_for_manual(self):
        spec = ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', mode='manual')
        h = Harness(self, 'handshake', spec=spec)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--permission-mode'), h.chat.state, h.chat.current('mode')), ('manual', 'idle', 'manual'))


def start_turn(tc, scenario, **kw):
    h = Harness(tc, scenario, **kw)
    h.open()
    h.go()
    return h


def card(h, n=1):
    tc_ok = h.wait_kind('permission', n)
    return h.of('permission')[n - 1] if tc_ok else None


def fake_bridge_answers(h):
    return {r['kind'].split(':', 1)[1]: r['msg'] for r in h.records() if r['kind'].startswith('bridge:')}


class TeamConversation(unittest.TestCase):
    """Процес розмови командної картки: прапорець, правила запуску, режим, «Завжди»."""

    def spec(self, **kw):
        return ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', team=True, **kw)

    def run_one(self, scenario='handshake', spec=None, **kw):
        h = start_turn(self, scenario, spec=spec, **kw)
        self.assertTrue(wait_for(lambda: h.argvs()))
        return h

    def cfg(self, h):
        with open(h.flag('--mcp-config')) as f:
            return json.load(f)['mcpServers']

    def test_the_launch_carries_the_flag_the_four_deny_rules_and_asks_for_commands(self):
        h = self.run_one(spec=self.spec())
        said = json.loads(h.flag('--settings'))['permissions']
        self.assertEqual(said, {'deny': list(agent_policy.TEAM_WRITES), 'ask': ['Bash', 'Monitor']})
        self.assertEqual(self.cfg(h)['deai']['env'], {'DEAI_PORT': '1', 'DEAI_TEAM_READONLY': '1'})
        self.assertNotIn('DEAI_TEAM_READONLY', self.cfg(h)['deai_perm']['env'])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertIn('DEAI_TEAM_READONLY', h.records('env')[0]['msg'])
        self.assertNotIn('--strict-mcp-config', h.argvs()[0])

    def test_any_other_conversation_shuts_the_door_too_and_asks_about_the_two_team_tools(self):
        h = self.run_one()
        self.assertTrue(h.wait_kind('turn_end'))
        argv = h.records('argv')[0]['msg']
        said = json.loads(argv[argv.index('--settings') + 1])['permissions']
        self.assertEqual(said, {'ask': ['mcp__deai__comment_reply', 'mcp__deai__comment_resolve']})     # власний дозвіл дизайнера не відповість за нього
        self.assertEqual(self.cfg(h)['deai']['env'], {'DEAI_PORT': '1'})
        keys = h.records('env')[0]['msg']
        self.assertIn('DEAI_AGENT_RUNNER', keys, 'оболонка агента успадковує: `bin/inbox.py` з неї стає перед тими самими дверима')
        self.assertNotIn('DEAI_TEAM_READONLY', keys)

    def test_auto_mode_becomes_accept_edits(self):
        h = self.run_one(spec=self.spec(mode='auto'))
        self.assertEqual(h.flag('--permission-mode'), 'acceptEdits')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        h.chat.set_config('mode', 'auto')
        time.sleep(0.2)
        self.assertIsNotNone(h.chat._stream, 'той самий режим — без перезапуску')
        h.chat.set_config('mode', 'plan')
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(h.flag('--permission-mode'), 'plan')

    def test_a_command_is_asked_again_after_an_answer_of_always(self):
        h = start_turn(self, 'long', spec=self.spec(always=('mcp__figma__get_file',)))
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        for n, ask in enumerate(({'tool_name': 'Bash', 'input': {'command': 'npm test'}}, {'tool_name': 'mcp__figma__get_file', 'input': {}})):
            th, box = ask_async(h, secret, ask)
            self.assertTrue(wait_for(lambda: h.chat.pending()))
            self.assertEqual(h.chat.pending()[0]['options'], ['allow_once', 'reject_once'])
            h.chat.answer_permission(h.chat.pending()[0]['request'], 'allow_always')
            th.join(3)
            self.assertEqual(box['r']['behavior'], 'allow')
            self.assertEqual(h.of('permission.done')[n]['outcome'], 'allow_once')
        self.assertEqual(h.chat.always(), ['mcp__figma__get_file'])
        h.chat._fail('process')

    def test_a_write_to_the_team_is_refused_at_the_bridge(self):
        h = start_turn(self, 'long', spec=self.spec())
        self.assertTrue(h.wait_kind('line', 2))
        out = bounded_ask(h, h.chat._secret._value, {'tool_name': 'mcp__deai__comment_reply', 'input': {'id': 'c-1', 'task': 't1', 'text': 'x'}})
        self.assertEqual(out, {'behavior': 'deny', 'message': agent_policy.TEAM_CARD_MESSAGE})
        h.chat._fail('process')


class SpaceContext(unittest.TestCase):
    """Контекст простору на запуску процесу й між ходами (план D2)."""

    def pack(self, *folders):
        snap = {'folders': [{'path': p, 'state': 'ok', 'claudeMd': None} for p in folders], 'skills': [], 'pipeline': None}
        rules = {'allow': [f'Read(/{p}/**)' for p in folders], 'deny': [f'Edit(/{p}/**)' for p in folders]}
        return dict(rules, snap=snap, folders=list(folders), answered=list(folders), held=list(folders)) if folders else None

    def make(self, box, scenario='two_turns', **kw):
        h = Harness(self, scenario, **kw)
        h.deps.context = lambda: box[0]
        h.open()
        return h

    def turn(self, h, text='go'):
        n = len(h.of('turn_end'))
        h.go(text)
        self.assertTrue(h.wait_kind('turn_end', n + 1))

    def said(self, h, n=-1):
        """Тексти блоків повідомлення, яке дістав процес."""
        content = json.loads(h.records('user')[n]['msg'])['message']['content']          # рядок — лише текст, список — з блоками
        return [content] if isinstance(content, str) else [b['text'] for b in content]

    def test_a_launch_carries_two_rules_a_folder_and_the_block_after_the_rules_and_no_working_directory(self):
        h = self.make([self.pack('/w/a b', '/w/r')])
        self.turn(h)
        argv = h.argvs()[0]
        self.assertNotIn('--add-dir', argv)
        self.assertEqual(json.loads(h.flag('--settings')), {'disableAllHooks': True, 'permissions': {
            'allow': ['Read(//w/a b/**)', 'Read(//w/r/**)'], 'deny': ['Edit(//w/a b/**)', 'Edit(//w/r/**)']}})
        prompt = h.flag('--append-system-prompt')
        self.assertTrue(prompt.startswith('agent mode text\n\nSpace context:'), prompt[:60])
        self.assertIn('"/w/a b"', prompt)
        self.assertNotIn('CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD', h.records('env')[0]['msg'])
        self.assertEqual(self.said(h), ['go'], 'свіжа розмова дістала блок системним промптом')
        self.assertTrue(h.spec.ctx)

    def test_without_a_context_the_process_gets_what_it_got_before(self):
        plain = Harness(self, 'two_turns')
        plain.open()
        self.turn(plain)
        h = self.make([None])
        self.turn(h)
        strip = lambda hh: [x for x in hh.argvs()[0] if not x.startswith(hh.home)]
        self.assertEqual(strip(h), strip(plain))
        self.assertEqual(h.records('env')[0]['msg'], plain.records('env')[0]['msg'])
        self.assertEqual(self.said(h), ['go'])
        self.assertEqual(h.spec.ctx, '')

    def detailed(self, *paths, md=None, skills=()):
        """Пакунок з подробицею в блоці: правила й вибір ті самі, інший лише текст."""
        got = self.pack(*paths)
        for f in got['snap']['folders']:
            f['claudeMd'] = md
        got['snap']['skills'] = list(skills)
        return got

    def now(self, note):
        return note.startswith(ar.context_launch.NOTE_NOW + '\nSpace context:')

    def detail_told_once(self, **kw):
        box = [self.detailed('/w/a')]
        h = self.make(box, **kw)
        self.turn(h)
        box[0] = self.detailed('/w/a', md='CLAUDE.md')
        self.turn(h, 'two')
        self.assertEqual(len(h.argvs()), 1, 'подробиця процес не перезапускає')
        note, text = self.said(h)
        self.assertTrue(self.now(note) and '(CLAUDE.md)' in note, note[:120])
        self.assertEqual(text, 'two')
        for n in ('three', 'four'):
            self.turn(h, n)
            self.assertEqual(self.said(h), [n])
        self.assertEqual(len(h.argvs()), 1)

    def test_a_detail_that_changed_reaches_a_live_fresh_conversation_with_its_next_message_once(self):
        self.detail_told_once()

    def test_a_detail_that_changed_reaches_a_live_resumed_conversation_with_its_next_message_once(self):
        self.detail_told_once(session_id=SID)

    def test_a_detail_counts_as_told_only_when_the_message_went_out(self):
        box = [self.detailed('/w/a')]
        h = self.make(box)
        self.turn(h)
        was = (h.spec.ctx, h.spec.items)
        box[0] = self.detailed('/w/a', md='CLAUDE.md')
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, {'turns': [[{'op': 'crash'}]]}), h.log)
        h.chat._stop_process()                       # наступний хід — новий процес
        h.go('lost')
        self.assertTrue(wait_for(lambda: len(h.of('turn_end')) == 2, 10))
        self.assertEqual((h.spec.ctx, h.spec.items), was)
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.chat._stop_process()
        h.chat.open()                                # після збою чат у помилці
        self.turn(h, 'again')
        self.assertTrue(self.now(self.said(h)[0]))
        self.assertNotEqual(h.spec.items, was[1])

    def test_what_is_not_known_now_sends_nothing_and_coming_back_as_it_was_sends_nothing(self):
        skill = {'name': 'r', 'from': '/w/a', 'found': True, 'file': '/w/a/r/SKILL.md'}
        box = [self.detailed('/w/a', skills=[skill])]
        h = self.make(box)
        self.turn(h)
        told = h.spec.items
        for found in (dict(skill, found=None, file=None), skill):
            box[0] = self.detailed('/w/a', skills=[found])
            self.turn(h, 'next')
            self.assertEqual((self.said(h), h.spec.items), (['next'], told))

    def mixed(self, a_md=None, b_state='timeout', b_md=None, extra=None):
        """Тека `a` і тека `b`, яка з самого початку не відповідає (чи вже відповіла)."""
        got = self.detailed('/w/a', md=a_md)
        got['snap']['folders'].append({'path': '/w/b', 'state': b_state, 'claudeMd': b_md})
        if extra:
            got['snap']['skills'] = list(extra)
        return got

    def test_an_item_that_never_answered_does_not_block_the_news_about_the_others(self):
        box = [self.mixed()]
        h = self.make(box)
        self.turn(h)
        box[0] = self.mixed(a_md='CLAUDE.md')
        self.turn(h, 'two')
        self.assertTrue(self.now(self.said(h)[0]))
        self.turn(h, 'three')
        self.assertEqual(self.said(h), ['three'])
        box[0] = self.mixed(a_md='CLAUDE.md', b_state='ok')           # відповіла вперше — це новина, один раз
        box[0]['snap']['folders'][1]['state'] = 'ok'
        self.turn(h, 'four')
        self.assertIn('"/w/b"', self.said(h)[0])
        for state, n in (('timeout', 'five'), ('ok', 'six')):
            box[0] = self.mixed(a_md='CLAUDE.md', b_state=state)
            self.turn(h, n)
            self.assertEqual(self.said(h), [n], 'тека, що мовкне й вертається такою самою, нічого не шле')
        self.assertEqual(len(h.argvs()), 1)

    def test_a_record_without_the_items_adopts_what_is_there_now_without_a_word(self):
        box = [self.detailed('/w/a', md='CLAUDE.md')]
        first = self.make(box)
        self.turn(first)
        spec = ar.ChatSpec(chat_id='a-00000000000d', space='s1', task='t1', task_dir='', session_id=SID, ctx=first.spec.ctx)
        h = self.make(box, spec=spec)
        self.turn(h)
        self.assertEqual((self.said(h), h.spec.items), (['go'], first.spec.items))

    def test_a_process_opened_before_its_first_turn_is_taken_to_have_heard_its_own_prompt(self):
        box = [self.detailed('/w/a')]
        h = self.make(box)
        self.assertTrue(wait_for(lambda: h.argvs(), 10))
        box[0] = self.detailed('/w/a', md='CLAUDE.md')
        self.turn(h, 'one')
        self.assertEqual(self.said(h), ['one'], 'процес ще без `init`: порівнювати нема з чим сказаним')
        self.turn(h, 'two')
        note, text = self.said(h)
        self.assertTrue(self.now(note) and '(CLAUDE.md)' in note, note[:120])
        self.assertEqual(len(h.argvs()), 1)

    def test_a_fresh_process_that_had_no_init_is_sent_no_detail_note(self):
        box = [self.detailed('/w/a')]
        first = self.make(box)
        self.turn(first)
        stale = {k: '0' * 16 for k in first.spec.items}
        spec = ar.ChatSpec(chat_id='a-00000000000e', space='s1', task='t1', task_dir='', ctx=first.spec.ctx, items=stale)
        h = self.make(box, spec=spec)
        self.turn(h)
        self.assertEqual((self.said(h), h.spec.items), (['go'], first.spec.items))

    def test_a_note_about_a_change_or_a_removal_records_what_it_told(self):
        box = [self.detailed('/w/a')]
        h = self.make(box)
        self.turn(h)
        box[0] = self.detailed('/w/a', '/w/b', md='CLAUDE.md')
        self.turn(h, 'two')
        self.assertTrue(self.said(h)[0].startswith(ar.context_launch.NOTE_CHANGED))
        self.assertEqual(h.spec.items, ar.context_launch.merge(h.chat._ctx['items'], None)[0])
        self.assertEqual(len(h.spec.items), 2)
        self.turn(h, 'three')
        self.assertEqual(self.said(h), ['three'])
        box[0] = None
        self.turn(h, 'four')
        self.assertEqual((self.said(h)[0], h.spec.items), (ar.context_launch.NOTE_GONE, {}))

    def test_a_detail_is_told_only_to_a_conversation_that_holds_this_very_choice(self):
        """Контекст прибрали, тоді взяли теку, якої нема: блок порожній, про скіли казати нічого."""
        box = [{'snap': {'folders': [{'path': '/w/gone', 'state': 'missing', 'claudeMd': None}], 'skills': [], 'pipeline': None},
                'folders': [], 'answered': [], 'held': ['/w/gone'], 'allow': [], 'deny': ['Edit(//w/gone/**)']}]
        spec = ar.ChatSpec(chat_id='a-00000000000f', space='s1', task='t1', task_dir='', session_id=SID, ctx='', items={})
        h = self.make(box, spec=spec)
        self.turn(h)
        self.assertEqual(self.said(h), ['go'])

    def test_a_detail_that_leaves_nothing_to_name_is_said_without_calling_it_removed(self):
        skill = {'name': 'r', 'from': 'user', 'found': True, 'file': '/u/r/SKILL.md'}
        only = lambda row: {'snap': {'folders': [], 'skills': [row], 'pipeline': None}, 'folders': [], 'answered': [], 'held': [], 'allow': [], 'deny': []}
        box = [only(skill)]
        h = self.make(box)
        self.turn(h)
        box[0] = only(dict(skill, found=False, file=None))
        self.turn(h, 'two')
        self.assertEqual(self.said(h), [ar.context_launch.NOTE_NONE, 'two'])
        self.turn(h, 'three')
        self.assertEqual(self.said(h), ['three'])

    def test_a_change_between_turns_restarts_the_process_and_tells_the_conversation_once(self):
        box = [self.pack('/w/a')]
        h = self.make(box)
        self.turn(h)
        first = h.spec.ctx
        box[0] = self.pack('/w/a', '/w/new')
        self.turn(h, 'more')
        self.assertEqual(len(h.argvs()), 2)
        self.assertEqual(h.flag('--resume'), SID)
        self.assertIn('Read(//w/new/**)', h.flag('--settings', 1))
        note, text = self.said(h)
        self.assertTrue(note.startswith(ar.context_launch.NOTE_CHANGED + '\nSpace context:'), note[:90])
        self.assertIn('"/w/new"', note)
        self.assertEqual(text, 'more')
        self.assertNotEqual(h.spec.ctx, first)
        self.turn(h, 'again')
        self.assertEqual((len(h.argvs()), self.said(h)), (2, ['again']))

    def test_a_context_taken_away_is_said_and_the_folders_are_gone(self):
        box = [self.pack('/w/a')]
        h = self.make(box)
        self.turn(h)
        box[0] = None
        self.turn(h)
        self.assertNotIn('permissions', h.argvs()[1][h.argvs()[1].index('--settings') + 1])
        self.assertEqual(self.said(h)[0], ar.context_launch.NOTE_GONE)
        self.assertEqual(h.spec.ctx, '')

    def test_nothing_restarts_in_the_middle_of_a_turn(self):
        box = [self.pack('/w/a')]
        h = self.make(box, 'perm_write')
        h.go()
        c = card(h)
        box[0] = self.pack('/w/b')
        h.chat.set_config('mode', 'acceptEdits')                  # будь-яка перевірка «чи застарів процес» посеред ходу
        self.assertEqual(len(h.argvs()), 1)
        self.assertEqual(h.chat.context_state()['busy'], True)
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(len(h.argvs()), 1)
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        self.turn(h, 'next')
        self.assertIn('Read(//w/b/**)', h.argvs()[1][h.argvs()[1].index('--settings') + 1])

    def test_a_resumed_conversation_is_told_only_what_it_was_not_told(self):
        box = [self.pack('/w/a')]
        told = self.make(box, session_id=SID)
        self.turn(told)
        self.assertEqual(len(self.said(told)), 2, 'розмові, старшій за контекст, про нього кажуть')
        spec = ar.ChatSpec(chat_id='a-00000000000b', space='s1', task='t1', task_dir='', session_id=SID, ctx=told.spec.ctx)
        again = self.make(box, spec=spec)
        self.turn(again)
        self.assertEqual(self.said(again), ['go'])

    def test_a_command_turn_carries_no_note(self):
        box = [self.pack('/w/a')]
        h = self.make(box, session_id=SID)
        self.turn(h, '/compact')
        self.assertEqual(json.loads(h.records('user')[-1]['msg'])['message']['content'], '/compact')
        self.assertEqual(h.spec.ctx, '')

    def test_what_was_told_is_known_before_the_conversation_is_named(self):
        """Повідомлення, надіслане в ту саму мить, як зʼявилась відмітка `named`, не повинно повторити контекст."""
        h = self.make([None])
        seen = []

        class Fresh:
            resumed = False
            named = property(lambda s: bool(seen), lambda s, v: seen.append(h.spec.ctx))
        h.chat._used = {'mode': 'manual', 'ctx': 'abc'}
        h.chat._on_init({'permissionMode': 'default'}, Fresh())
        self.assertEqual(seen, ['abc'])

    def test_the_room_for_the_block_is_what_the_rules_and_the_paths_leave(self):
        h = self.make([self.pack('/w/a', '/w/б')], 'handshake')
        with mock.patch.object(ar.context_launch, 'launch', side_effect=lambda found, room: room) as asked:
            h.chat.launch_context()
        rules = [f'{kind}(//w/{name}/**)' for kind in ('Read', 'Edit') for name in ('a', 'б')]
        self.assertEqual(asked.call_args.args[1], agent_stream.APPEND_PROMPT_MAX - len('agent mode text') - 2 - sum(len(r.encode()) for r in rules))

    def test_the_bridge_refuses_an_edit_in_the_folders_of_this_process(self):
        h = self.make([None], 'perm_outside')
        h.chat._ctx = {'folders': [], 'answered': [], 'held': [os.path.realpath('/etc')], 'allow': [], 'deny': [], 'block': ''}  # теки — справжні шляхи
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [])
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body'], {'behavior': 'deny', 'message': agent_policy.READONLY_MESSAGE})

    def test_folders_that_stopped_answering_are_not_said_to_be_removed(self):
        box = [self.pack('/w/a')]
        h = self.make(box)
        self.turn(h)
        silent = self.pack('/w/a')
        silent.update(allow=[], folders=[], answered=[], snap={'folders': [], 'skills': [], 'pipeline': None})
        box[0] = silent
        self.turn(h, 't2')
        self.assertEqual(self.said(h)[0], ar.context_launch.NOTE_UNREACHABLE)

    def test_who_answered_is_taken_from_the_last_read_without_a_restart(self):
        box = [self.pack('/w/a')]
        h = self.make(box)
        self.turn(h)
        box[0] = dict(self.pack('/w/a'), answered=[])              # з тими самими правилами, але вже з памʼяті
        self.turn(h, 't2')
        self.assertEqual((len(h.argvs()), h.chat._ctx['answered']), (1, []))

    def test_the_bridge_is_told_which_folders_answered(self):
        h = self.make([None], 'perm_outside')
        h.chat._ctx = {'folders': ['/w/a'], 'answered': ['/w/b'], 'held': ['/w/c'], 'allow': [], 'deny': [], 'block': ''}
        with mock.patch.object(agent_policy, 'decide', wraps=agent_policy.decide) as asked:
            h.go()
            card(h)
        got = asked.call_args.kwargs
        self.assertEqual((got['readonly'], got['readable'], got['answered']), (('/w/c',), ('/w/a',), ('/w/b',)))

    def boom(self):
        raise OSError('SECRET /w/path')

    def test_a_context_that_cannot_be_read_launches_without_one_and_says_nothing(self):
        h = Harness(self, 'handshake')
        h.deps.context = self.boom
        h.open()
        self.turn(h)
        self.assertNotIn('permissions', h.flag('--settings'))
        self.assertEqual((self.said(h), h.spec.ctx), (['go'], ''))
        self.assertNotIn('SECRET', json.dumps(h.events, default=str))

    def test_one_failed_read_keeps_the_process_and_tells_nothing(self):
        box = [self.pack('/w/a')]
        h = self.make(box)
        self.turn(h)
        h.deps.context = self.boom
        self.turn(h, 't2')
        self.assertEqual((len(h.argvs()), self.said(h)), (1, ['t2']))
        h.deps.context = lambda: box[0]
        self.turn(h, 't3')
        self.assertEqual(self.said(h), ['t3'])

    def test_a_registry_broken_for_a_moment_changes_nothing_in_a_running_conversation(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        root = os.path.realpath(t.name)
        env = mock.patch.dict(os.environ, HOME=root, DEAI_HOME=os.path.join(root, 'deai'))
        env.start()
        self.addCleanup(env.stop)
        space, proj = os.path.join(root, 'space'), os.path.join(root, 'proj')
        for d in (space, proj, os.environ['DEAI_HOME']):
            os.makedirs(d)
        entry = {'id': 'a', 'path': space, 'context': {'rev': 1, 'folders': [proj], 'skills': [], 'pipeline': None}}
        with open(spaces.registry_path(), 'w') as f:
            json.dump({'version': spaces.VERSION, 'current': 'a', 'spaces': [entry]}, f)
        host = agent_host.CanvasHost(port=1, deai=root, beat=lambda *a, **k: None, sync=lambda *a: None)
        h = Harness(self, 'two_turns')
        h.deps.context = lambda: host.context('a')
        h.open()
        self.turn(h)
        told = h.spec.ctx
        with open(spaces.registry_path(), 'w') as f:
            f.write('{ broken')
        self.turn(h, 'second')
        self.assertEqual((len(h.argvs()), self.said(h), h.spec.ctx), (1, ['second'], told))
        self.assertIn(f'Edit(/{proj}/**)', h.flag('--settings'))

    def test_a_folder_removed_after_a_start_that_failed_is_not_readable_for_one_more_turn(self):
        box = [self.pack('/w/old')]
        h = self.make(box)
        self.turn(h)
        box[0] = self.pack('/w/mid')
        argv = h.deps.launch_argv
        h.deps.launch_argv = lambda: None                         # перезапуск уже прочитав контекст, а старт не вдався
        h.go('two')
        self.assertTrue(wait_for(lambda: h.chat.state == 'error', 10))
        box[0] = None
        h.deps.launch_argv = argv
        h.chat.open().join(10)
        self.assertTrue(wait_for(lambda: len(h.argvs()) == 2, 10))
        self.assertNotIn('permissions', h.flag('--settings', 1))
        self.assertIsNone(h.chat._ctx)

    def test_what_a_turn_read_for_its_restart_does_not_outlive_the_turn(self):
        box = [self.pack('/w/old')]
        h = self.make(box)
        self.turn(h)
        box[0] = self.pack('/w/mid')
        with mock.patch.object(h.chat, '_ensure_stream', side_effect=ar.Superseded):
            h.go('two')
            self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertTrue(wait_for(lambda: h.chat._next_ctx is None, 5))

    def test_a_start_that_does_not_know_the_context_takes_nothing_back(self):
        """Канвас перезапустили, реєстр у цю мить не читається: розмова, яка чула контекст, не чує «прибрано»."""
        spec = ar.ChatSpec(chat_id='a-00000000000c', space='s1', task='t1', task_dir='', session_id=SID, ctx='0123456789abcdef')
        h = Harness(self, 'two_turns', spec=spec)
        h.deps.context = self.boom
        h.open()
        self.turn(h)
        self.assertEqual((self.said(h), h.spec.ctx), (['go'], '0123456789abcdef'))
        self.assertIsNone(h.chat.context_state()['used'], 'з чим запущено — не відомо')

    def test_output_of_a_process_the_turn_was_not_written_to_tells_nothing(self):
        h = self.make([self.pack('/w/a')], 'handshake')
        heard = {'type': 'assistant', 'message': {'model': 'm', 'content': []}}
        for sent, want in ((object(), ''), (h.chat._stream, 'f' * 16)):
            h.chat._turn = {'done': False, 'command': False, 'said': False, 'tell': ('f' * 16, 'e' * 16), 'sent': sent}
            h.spec.ctx = ''
            h.chat._on_line(h.chat._stream, heard)
            self.assertEqual(h.spec.ctx, want)
        h.chat._turn = None

    def test_a_respawn_while_the_context_cannot_be_read_keeps_the_last_one(self):
        h = self.make([self.pack('/w/a')])
        self.turn(h)
        h.deps.context = self.boom
        h.chat.set_config('mode', 'manual')
        self.turn(h, 't2')
        self.assertEqual(len(h.argvs()), 2)
        self.assertIn('Read(//w/a/**)', h.argvs()[1][h.argvs()[1].index('--settings') + 1])
        self.assertEqual(self.said(h), ['t2'])

    def test_one_read_of_the_disk_for_a_turn_that_restarts(self):
        box, asked = [self.pack('/w/a')], []
        h = self.make(box)
        h.deps.context = lambda: asked.append(1) or box[0]
        self.turn(h)
        box[0] = self.pack('/w/b')
        asked.clear()
        self.turn(h, 'more')
        self.assertEqual((len(h.argvs()), len(asked)), (2, 1))

    def lost(self, scenario):
        """Розмові, старшій за контекст, примітка йде ходом, який нічим не відповів: вона не вважається сказаною."""
        h = self.make([self.pack('/w/a')], scenario, session_id=SID)
        h.go('one')
        self.assertTrue(wait_for(lambda: h.of('turn_end'), 10))
        self.assertEqual(h.spec.ctx, '', scenario)
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.chat._stop_process()                       # наступний хід — новий процес із `--resume`
        h.chat.open()
        self.turn(h, 'two')
        self.assertTrue(self.said(h)[0].startswith(ar.context_launch.NOTE_CHANGED), scenario)
        self.assertTrue(h.spec.ctx, scenario)

    def test_a_refused_resume_does_not_count_as_told(self):
        self.lost('gone')

    def test_a_crash_before_any_output_does_not_count_as_told(self):
        self.lost({'turns': [[{'op': 'crash'}]]})

    def test_a_login_failure_does_not_count_as_told(self):
        self.lost('auth_error')

    def test_a_limit_does_not_count_as_told(self):
        self.lost('limit_error')

    def test_a_first_turn_that_ended_before_any_output_still_leaves_the_folders_to_take_back(self):
        box = [self.pack('/w/a')]
        h = self.make(box, {'turns': [[{'op': 'crash'}]]})          # свіжа розмова: блок ніс системний промпт
        h.go('one')
        self.assertTrue(wait_for(lambda: h.of('turn_end'), 10))
        self.assertTrue(h.spec.session_id)
        box[0] = None
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.chat._stop_process()
        h.chat.open()
        self.turn(h, 'two')
        self.assertEqual(self.said(h), [ar.context_launch.NOTE_GONE, 'two'])

    def test_a_stopped_turn_that_had_output_counts(self):
        h = self.make([self.pack('/w/a')], 'long', session_id=SID)
        h.go('one')
        self.assertTrue(wait_for(lambda: h.spec.ctx, 10), 'перший вивід моделі')
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(h.spec.ctx)

    def test_only_output_and_a_normal_result_prove_the_message_arrived(self):
        heard = lambda obj: ar._heard(obj, None)
        self.assertTrue(heard({'type': 'stream_event', 'event': {'type': 'content_block_delta'}}))
        self.assertTrue(heard({'type': 'assistant', 'message': {'model': 'm'}}))
        self.assertTrue(heard({'type': 'result', 'subtype': 'success', 'terminal_reason': 'completed'}))
        for obj in ({'type': 'stream_event', 'event': {'type': 'message_start'}}, {'type': 'assistant', 'message': {'model': '<synthetic>'}},
                    {'type': 'assistant', 'error': 'authentication_failed', 'message': {'model': 'm'}},
                    {'type': 'result', 'terminal_reason': 'aborted_streaming'}, {'type': 'system', 'subtype': 'init'}, {'type': 'user'}):
            self.assertFalse(heard(obj), obj)


class Asks(unittest.TestCase):
    def test_a_write_in_the_task_reaches_the_designer_and_allow_once_reaches_the_agent(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        self.assertEqual((c['what'], c['target'], c['outside'], c['options']), ('edit', 'a.css', False, ['allow_once', 'allow_always', 'reject_once']))
        self.assertEqual(h.chat.state, 'waiting')
        self.assertEqual(h.chat.pending(), [dict(c, type='permission')])
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end'))
        got = fake_bridge_answers(h)['toolu_1']
        self.assertEqual((got['blocks'], got['keys']), (1, ['content']))
        self.assertEqual(got['body'], {'behavior': 'allow', 'updatedInput': {'file_path': os.path.realpath(h.task) + '/a.css', 'content': 'x'}})
        self.assertEqual(h.of('permission.done')[0]['outcome'], 'allow_once')
        self.assertEqual(h.chat.pending(), [])

    def test_deai_read_and_answer_tools_are_allowed_without_a_card_and_the_others_ask(self):
        h = start_turn(self, 'perm_deai')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [])
        self.assertEqual(fake_bridge_answers(h)['toolu_d']['body']['behavior'], 'allow')
        h2 = start_turn(self, 'perm_flow_edit')
        self.assertIsNotNone(card(h2))
        self.assertEqual(card(h2)['what'], 'other')

    def test_a_path_outside_the_task_is_a_card_marked_outside_and_is_never_denied_by_the_bridge(self):
        h = start_turn(self, 'perm_outside')
        c = card(h)
        self.assertEqual((c['outside'], c['target']), (True, os.path.realpath('/etc/deai-outside.txt')))
        h.chat.answer_permission(c['request'], 'reject_once')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body'], {'behavior': 'deny', 'message': agent_policy.DECLINE_MESSAGE})

    def test_allow_always_adds_only_a_session_rule_and_survives_a_respawn(self):
        h = start_turn(self, 'perm_two_writes')
        c = card(h)
        h.chat.answer_permission(c['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        body = fake_bridge_answers(h)['toolu_1']['body']
        self.assertNotIn('updatedPermissions', body, '«Завжди» тримає Deai, а не сесія claude: інакше не забрати')
        self.assertEqual(len(h.of('permission')), 1, 'другий Write пішов за правилом сесії, не питаючи')
        h.chat.set_config('mode', 'auto')                                   # перезапуск процесу: правило моста лишилось
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'perm_write'), h.log)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(len(h.of('permission')), 1, '«Завжди для цього» тримає міст у межах чату')
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body']['behavior'], 'allow')

    def test_in_plan_mode_an_allowed_edit_asks_again(self):
        h = start_turn(self, 'perm_write')
        h.chat.answer_permission(card(h)['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        h.chat.set_config('mode', 'plan')
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        h.go('again')
        self.assertTrue(wait_for(lambda: len(h.of('permission')) == 2))
        h.chat.answer_permission(h.chat.pending()[0]['request'], 'reject_once')

    def test_allow_always_does_not_cover_a_path_outside_the_task(self):
        h = start_turn(self, 'perm_write')
        h.chat.answer_permission(card(h)['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'perm_outside'), h.log)
        h.chat.set_config('mode', 'plan')
        h.go('again')
        c = card(h, 2)
        self.assertEqual(c['outside'], True)

    def test_an_answer_with_an_unoffered_kind_keeps_the_ask_open_and_an_unknown_one_is_a_keyerror(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        with self.assertRaises(agent_policy.PolicyError):
            h.chat.answer_permission(c['request'], 'reject_always')
        with self.assertRaises(KeyError):
            h.chat.answer_permission('nope', 'allow_once')
        with self.assertRaises(KeyError):
            h.chat.answer_question(c['request'], 'accept', {})
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_permission(c['request'], 'reject_once')
        self.assertTrue(wait_for(lambda: h.chat.state == 'running' or h.of('turn_end')), 'відповів на останній запит — знову «працює», а не вічне «чекає»')
        with self.assertRaises(KeyError):
            h.chat.answer_permission(c['request'], 'allow_once')

    def test_a_permission_key_is_not_a_question_key_and_back(self):
        h = start_turn(self, 'ask')
        self.assertTrue(h.wait_kind('ask'))
        with self.assertRaises(KeyError):
            h.chat.answer_permission(h.of('ask')[0]['request'], 'allow_once')
        self.assertEqual(h.chat.state, 'waiting')

    def test_after_the_last_answer_the_state_is_running_again_while_the_turn_goes_on(self):
        h = start_turn(self, 'perm_slow')
        c = card(h)
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(wait_for(lambda: h.chat.state == 'running', 1.0))
        self.assertTrue(h.wait_kind('turn_end', 1, 6))

    def test_question_card_answer_and_validation(self):
        h = start_turn(self, 'ask')
        self.assertTrue(h.wait_kind('ask'))
        ask = h.of('ask')[0]
        self.assertEqual([(q['key'], q['label'], q['multi'], q['custom'], [o['value'] for o in q['options']]) for q in ask['questions']],
                         [('question_0', 'Which style?', False, True, ['accent', 'ghost']), ('question_1', 'Where?', True, True, ['header', 'footer'])])
        for bad in ({'question_0': 'neon', 'question_1': ['header']}, {'question_0': 'accent'}, {'question_0': 'accent', 'question_0_custom': 'x', 'question_1': ['header']}):
            with self.assertRaises(agent_policy.PolicyError, msg=bad):
                h.chat.answer_question(ask['request'], 'accept', bad)
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_question(ask['request'], 'accept', {'question_0_custom': 'round ghost', 'question_1': ['header', 'footer']})
        self.assertTrue(h.wait_kind('turn_end'))
        body = fake_bridge_answers(h)['toolu_q']['body']
        self.assertEqual(body['behavior'], 'allow')
        self.assertEqual(body['updatedInput']['answers'], {'Which style?': 'round ghost', 'Where?': 'header, footer'})
        self.assertEqual(body['updatedInput']['questions'], scenarios.QUESTIONS)

    def test_skipping_a_question_denies_with_the_message(self):
        h = start_turn(self, 'ask')
        self.assertTrue(h.wait_kind('ask'))
        h.chat.answer_question(h.of('ask')[0]['request'], 'decline')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(fake_bridge_answers(h)['toolu_q']['body'], {'behavior': 'deny', 'message': agent_policy.SKIP_MESSAGE})

    def refused(self, h, given, payload, exc, msg=None):
        """`bridge_ask` має відмовити одразу; якщо він застряг (чекає людину), це збій тесту, а не зависання."""
        box = {}

        def call():
            try:
                box['r'] = h.chat.bridge_ask(given, payload)
            except BaseException as e:  # noqa: BLE001
                box['e'] = e
        th = threading.Thread(target=call, daemon=True)
        th.start()
        th.join(2)
        if th.is_alive():
            h.chat._deny_all('test cleanup')
            th.join(2)
            self.fail(f'bridge_ask чекає людину замість відмови: {msg}')
        self.assertIsInstance(box.get('e'), exc, msg)

    def test_a_wrong_secret_and_a_bad_request_are_refused(self):
        h = Harness(self, 'handshake')
        h.open()
        secret = h.chat._secret._value
        for given in (None, '', 'x', secret + 'x', secret[:-1]):
            self.refused(h, given, {'tool_name': 'Write', 'input': {}}, agent_bridge.BadSecret, given)
        for bad in (None, [], {}, {'tool_name': 5}, {'tool_name': 'Write', 'input': 'x'}):
            self.refused(h, secret, bad, agent_policy.PolicyError, bad)
        self.assertEqual(h.chat.pending(), [])

    def test_the_secret_is_new_on_every_spawn_and_dead_after_the_process_is_gone(self):
        h = start_turn(self, 'handshake')
        self.assertTrue(h.wait_kind('turn_end'))
        first = h.chat._secret._value
        self.assertTrue(first)
        h.chat.set_config('mode', 'plan')
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        self.assertIsNone(h.chat._secret._value)
        self.refused(h, first, {'tool_name': 'Write', 'input': {}}, agent_bridge.BadSecret)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertNotEqual(h.chat._secret._value, first)


class Cancel(unittest.TestCase):
    def test_a_long_turn_stops_with_sigint_and_the_next_turn_resumes(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        self.assertTrue(h.chat.cancel())
        self.assertTrue(h.wait_kind('turn_end'))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled'], te['error']), ('aborted_streaming', True, None))
        self.assertEqual((h.chat.state, h.of('error')), ('idle', []))
        self.assertTrue(wait_for(lambda: not alive(pid)))
        self.assertTrue(wait_for(lambda: h.chat._secret._value is None), 'секрет мосту не чинний, щойно процес пішов')
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.go('after')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.flag('--resume'), h.of('turn_end')[1]['stopReason']), (2, SID, 'completed'))

    def test_cancel_denies_every_open_ask_before_it_interrupts(self):
        h = start_turn(self, 'long_perm')
        c = card(h)
        order = []
        real = h.chat._stream.interrupt
        h.chat._stream.interrupt = lambda: (order.append(('interrupt', len(h.chat.pending()))), real())
        self.assertTrue(h.chat.cancel())
        self.assertTrue(h.wait_kind('turn_end'))
        done = h.of('permission.done')
        self.assertEqual((len(done), done[0]['request'], done[0]['outcome']), (1, c['request'], 'cancelled'))
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body'], {'behavior': 'deny', 'message': agent_policy.STOP_MESSAGE})
        self.assertEqual(order, [('interrupt', 0)], 'до SIGINT усі запити вже відхилено')
        self.assertEqual(h.chat.pending(), [])

    def test_cancel_before_the_line_is_written_writes_nothing(self):
        h = Harness(self, 'long')
        h.open()
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (gate.wait(8), real(epoch))[1]
        h.go()
        self.assertTrue(h.chat.cancel())
        gate.set()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.records('user'), [])
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled']), ('aborted_streaming', True))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))

    def test_cancel_when_idle_or_after_the_process_is_gone_is_a_noop_or_safe(self):
        h = Harness(self, 'handshake')
        h.open()
        self.assertFalse(h.chat.cancel())
        h2 = start_turn(self, 'long')
        self.assertTrue(h2.wait_kind('line', 3))
        h2.chat._stream = None
        self.assertTrue(h2.chat.cancel())

    def test_a_process_that_ignores_sigint_is_terminated_after_the_wait(self):
        h = Harness(self, 'ignore_int', interrupt_wait_s=0.3, grace_s=0.5)
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        t0 = time.monotonic()
        h.chat.cancel()
        self.assertTrue(wait_for(lambda: not alive(pid), 6))
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertLess(time.monotonic() - t0, 6)
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled'], te['error'], h.of('error')), ('aborted_streaming', True, None, []), 'вихід після «Стоп» — не збій')

    def test_a_process_that_ignores_sigint_and_sigterm_is_killed(self):
        h = Harness(self, 'ignore_both', interrupt_wait_s=0.2, grace_s=0.3)
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        h.chat.cancel()
        self.assertTrue(wait_for(lambda: not alive(pid), 6))


class Processes(unittest.TestCase):
    def _start_bg(self, h):
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: os.path.exists(h.bgpid) and open(h.bgpid).read().strip()))
        pid = int(open(h.bgpid).read())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        return pid

    def test_a_background_shell_is_reaped_on_stop_and_on_close(self):
        h = Harness(self, 'bg_shell')
        pid = self._start_bg(h)
        self.assertTrue(wait_for(lambda: pid in h.chat._stream.proc.reaper._seen), 'знімок нащадків зроблено')
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: not alive(pid)), 'нащадок мусить померти разом зі зупинкою ходу')

    def test_snapshots_find_a_shell_that_outlives_a_crashed_process(self):
        h = Harness(self, 'bg_crash', snapshot_s=0.05)
        pid = self._start_bg(h)
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertTrue(wait_for(lambda: not alive(pid)), 'оболонку, що пережила `claude`, знайшли знімки')

    def test_close_does_not_wait_for_a_shell_that_ignores_sigterm_and_holds_the_pipe(self):
        h = Harness(self, 'bg_hold', grace_s=0.5)
        pid = self._start_bg(h)
        self.assertTrue(wait_for(lambda: pid in h.chat._stream.proc.reaper._seen), 'знімок нащадків зроблено')
        t0 = time.monotonic()
        h.chat.close()
        self.assertLess(time.monotonic() - t0, 5)
        self.assertEqual(h.chat.state, 'closed')

    def test_our_own_stop_is_not_reported_as_a_crash_and_close_ends_a_running_turn(self):
        h = Harness(self, 'long')
        h.open()
        ended = []
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        h.chat.close()
        self.assertTrue(wait_for(lambda: not alive(pid), 6), 'close не блокує: процес іде в робочому потоці')
        self.assertEqual((h.chat.state, h.of('error'), ended), ('closed', [], ['aborted_streaming']))
        self.assertEqual(h.of('turn_end')[0]['cancelled'], True)
        self.assertFalse(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-00000000000a.mcp.json')))

    def test_close_denies_open_asks_and_a_late_ask_gets_a_denial_not_a_card(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        secret = h.chat._secret._value
        h.chat.close()
        self.assertEqual(h.of('permission.done')[0]['request'], c['request'])
        self.assertEqual(h.chat.pending(), [])
        h.chat._secret._value = secret                       # секрет уже відкликано; перевіряємо саме закритий реєстр
        box = {}
        th = threading.Thread(target=lambda: box.update(b=h.chat.bridge_ask(secret, {'tool_name': 'Write', 'input': {'file_path': 'a'}})), daemon=True)
        th.start()
        th.join(3)
        self.assertFalse(th.is_alive(), 'запит до закритого чату не чекає людину')
        self.assertEqual(box['b']['behavior'], 'deny')
        self.assertEqual(len(h.of('permission')), 1)


class Internals(unittest.TestCase):
    """Гонки, які важко відтворити процесом: перевіряємо їх напряму."""

    def test_the_exit_of_an_old_process_does_not_fail_a_turn_that_was_never_sent_to_it(self):
        h = Harness(self, 'handshake')
        h.open()
        old = h.chat._stream
        h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event()}        # хід ще чекає запуску нового процесу
        h.chat.state = 'running'
        h.chat._on_exit(old, {'code': 0, 'saw_init': True, 'saw_result': True, 'stopping': True, 'malformed': 0, 'oversized': 0})
        self.assertEqual(([k for k in h.kinds() if k in ('error', 'turn_end')], h.chat._stream), ([], None))
        self.assertFalse(h.chat._turn['done'])

    def test_a_stopped_process_that_is_still_dying_is_not_reused_for_the_next_turn(self):
        h = Harness(self, 'handshake')
        h.open()
        old = h.chat._stream
        stopped = []
        real_stop = old.stop
        old.stopping = True                                                            # SIGINT уже надіслано, процес ще живий
        old.stop = lambda: (stopped.append(1), real_stop())
        fresh = h.chat._ensure_stream()
        self.assertEqual((stopped, fresh is old), ([1], False))
        self.assertTrue(fresh.alive())

    def test_a_held_change_stops_an_idle_process_when_the_turn_ends_normally(self):
        h = Harness(self, 'slow_turn')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        self.assertEqual(h.chat.set_config('model', 'haiku'), {'held': True})
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: not alive(pid)), 'простій процес із чужими прапорами зупинено; новий запуститься з --resume')
        self.assertEqual((h.chat.state, h.chat.held), ('idle', {}))

    def test_a_config_change_while_starting_is_held_and_applied_after_open(self):
        h = Harness(self, 'handshake')
        h.chat.state = 'starting'
        self.assertEqual(h.chat.set_config('effort', 'low'), {'held': True})
        h.chat.state = 'closed'
        h.open()
        self.assertEqual((h.chat.state, h.chat.held), ('idle', {}))
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.flag('--effort'), 'low')


class Review(unittest.TestCase):
    """Правки за рецензією: гонки закриття й запуску, збої запуску, зовнішні поля подій, порядок кінця ходу."""

    def cfg(self, h):
        return os.path.join(h.home, 'agent', 'run', h.spec.chat_id + '.mcp.json')

    def test_close_during_a_respawn_leaves_no_process_and_no_user_line(self):
        h = Harness(self, 'handshake')
        h.open()
        self.assertTrue(wait_for(lambda: h.argvs()))
        built = []
        real_init = agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (built.append(1), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat._stop_process()                                         # наступний хід мусить запускати процес наново
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (gate.wait(8), real(epoch))[1]
        h.go()
        h.chat.close()
        gate.set()
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled']), ('aborted_streaming', True))
        time.sleep(0.15)
        self.assertEqual((built, len(h.argvs())), ([], 1), 'після закриття другий процес навіть не запускали')
        self.assertEqual(h.records('user'), [])
        self.assertEqual((h.chat.state, h.of('error')), ('closed', []))
        self.assertFalse(os.path.exists(self.cfg(h)))

    def test_a_closing_chat_stops_the_process_it_just_obtained_and_writes_nothing(self):
        h = Harness(self, 'handshake')
        h.open()
        pid = h.chat.pid()
        gate = threading.Event()
        real = h.chat._ensure_stream

        def ensure(epoch=None):
            s = real(epoch)
            h.chat._closing = True                                     # `close` пройшов між запуском і записом (імітуємо, не зупиняючи процес)
            return s
        h.chat._ensure_stream = ensure
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        self.assertEqual(h.records('user'), [])
        self.assertTrue(wait_for(lambda: not alive(pid)))
        gate.set()

    def test_open_racing_with_close_does_not_leave_a_process(self):
        h = Harness(self, 'handshake')
        gate = threading.Event()
        real = h.deps.launch_argv

        def slow_argv():
            gate.wait(8)
            return real()
        h.deps.launch_argv = slow_argv
        th = h.chat.open()
        self.assertTrue(wait_for(lambda: h.chat.state == 'starting'))
        h.chat.close()
        gate.set()
        th.join(5)
        self.assertEqual((h.chat.state, h.argvs(), h.of('error')), ('closed', [], []))
        self.assertFalse(os.path.exists(self.cfg(h)))

    def test_a_process_that_dies_before_the_line_is_written_still_ends_the_turn(self):
        h = Harness(self, 'handshake')
        h.open()
        ended = []
        real = h.chat._ensure_stream

        def ensure(epoch=None):
            s = real(epoch)
            os.kill(s.pid, signal.SIGKILL)
            wait_for(lambda: h.chat._stream is None, 5)                # обробник виходу вже відпрацював і хід ще не бачив
            return s
        h.chat._ensure_stream = ensure
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['error']), ('error', 'process'))
        self.assertEqual((ended, h.chat.state), (['error'], 'error'))
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'], 'помилка одна, не дві')

    def test_a_spawn_failure_in_a_turn_is_a_process_error_like_in_open(self):
        h = Harness(self, 'handshake')
        h.open()
        h.chat._stop_process()
        h.deps.launch_argv = lambda: ['/nonexistent/claude-SECRET-DETAIL']
        ended = []
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['error']), ('error', 'process'))
        self.assertEqual((h.chat.state, ended, [e['kind'] for e in h.of('error')]), ('error', ['error'], ['process']))
        self.assertNotIn('SECRET-DETAIL', json.dumps(h.events))

    def test_the_config_file_with_the_secret_is_removed_when_the_start_fails_and_when_the_process_exits(self):
        h = Harness(self, 'handshake')
        h.deps.launch_argv = lambda: ['/nonexistent/claude-x']
        h.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertFalse(os.path.exists(self.cfg(h)))
        self.assertIsNone(h.chat._secret._value)
        h2 = Harness(self, 'crash')
        h2.open()
        self.assertTrue(os.path.exists(self.cfg(h2)))
        h2.go()
        self.assertTrue(h2.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: not os.path.exists(self.cfg(h2))), 'процес вийшов: файл із секретом прибрано')

    def test_a_failure_after_the_process_started_stops_it(self):
        h = Harness(self, 'handshake')
        real = agent_stream.Stream.start

        def boom(self):
            raise RuntimeError('boom')
        agent_stream.Stream.start = boom
        self.addCleanup(setattr, agent_stream.Stream, 'start', real)
        pids, real_init = [], agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (real_init(self, *a, **k), pids.append(self.proc.pid))[0]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertFalse(os.path.exists(self.cfg(h)))
        self.assertIsNone(h.chat._secret._value)
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'])
        self.assertEqual(len(pids), 1)                                 # процес стартував (Popen вдався), читача нема: живим він лишатися не має
        self.assertTrue(wait_for(lambda: not alive(pids[0]), 8))

    def test_init_and_result_lines_carry_only_what_the_ui_needs(self):
        h = Harness(self, 'denials')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        lines = h.of('line')
        init = lines[0]
        self.assertEqual((init['tools'], init['toolCount'], init['slash_commands']), (['mcp__deai__state'], 5, ['compact', 'context']))
        res = lines[-1]
        self.assertEqual(res['permission_denials'], [{'tool_name': 'Write', 'tool_use_id': 'toolu_9'}])
        self.assertEqual(res['modelUsage'], {'contextWindow': 200000})
        self.assertNotIn('PRIVATE-MARKER', json.dumps(h.events))
        te = h.of('turn_end')[0]
        self.assertEqual((te['contextWindow'], te['denials']), (200000, 1))

    def test_a_context_window_that_is_not_a_number_is_dropped(self):
        self.assertIsNone(ar.context_window({}))
        self.assertIsNone(ar.context_window({'modelUsage': {'m': {'contextWindow': '200000'}, 'n': {'contextWindow': True}, 'o': 5}}))
        self.assertEqual(ar.context_window({'modelUsage': {'a': {'contextWindow': 200000}, 'b': {'contextWindow': 1000000}}}), 1000000)

    def test_turn_end_comes_before_the_chat_is_idle_again(self):
        h = Harness(self, 'turn_text')
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        with h.lock:
            seq = [(k, p.get('state') if k == 'state' else None) for k, p in h.events]
        self.assertLess(seq.index(('turn_end', None)), len(seq) - 1 - seq[::-1].index(('state', 'idle')))
        i_end = seq.index(('turn_end', None))
        self.assertNotIn(('state', 'idle'), seq[:i_end][seq.index(('state', 'running')):], 'до turn_end цього ходу «idle» не видно')

    def test_an_ask_in_the_gap_after_stop_is_denied_at_once(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        h.chat._stream.interrupt = lambda: None                        # SIGINT «ще в дорозі»
        self.assertTrue(h.chat.cancel())
        body = bounded_ask(h, secret, {'tool_name': 'Write', 'input': {'file_path': os.path.join(h.task, 'a.css')}})
        self.assertEqual(body['behavior'], 'deny')
        self.assertEqual((h.of('permission'), h.chat.pending()), ([], []))

    def test_a_process_that_was_interrupted_gets_time_to_leave_on_its_own(self):
        h = Harness(self, 'slow_abort')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 2))
        self.assertTrue(h.chat.cancel())
        fresh = h.chat._ensure_stream()
        self.assertTrue(wait_for(lambda: len(h.argvs()) == 2))
        self.assertEqual(h.records('term'), [], 'SIGTERM не посланий: процес вийшов сам, скинувши сесію')
        self.assertTrue(fresh.alive())

    def test_pid_is_the_live_process_or_none(self):
        h = Harness(self, 'handshake')
        self.assertIsNone(h.chat.pid())
        h.open()
        pid = h.chat.pid()
        self.assertTrue(isinstance(pid, int) and alive(pid))
        self.assertTrue(wait_for(lambda: h.records('pid')))
        self.assertEqual(pid, int(h.records('pid')[0]['msg']))
        real = h.chat._stream.alive
        h.chat._stream.alive = lambda: False                           # процес уже мертвий, а потік ще не прибрано
        self.assertIsNone(h.chat.pid())
        h.chat._stream.alive = real
        h.chat._stream.stop()
        self.assertTrue(wait_for(lambda: h.chat.pid() is None))
        self.assertFalse(alive(pid))

    def test_last_event_at_moves_with_every_line(self):
        h = Harness(self, 'two_turns')
        t0 = time.monotonic()
        self.assertLessEqual(h.chat.last_event_at(), t0)
        h.open()
        opened = h.chat.last_event_at()
        self.assertGreaterEqual(opened, t0)
        time.sleep(0.05)
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertGreater(h.chat.last_event_at(), opened)

    def test_always_is_readable_seeded_and_survives_a_new_chat_object(self):
        h = Harness(self, 'perm_write', spec=ar.ChatSpec(chat_id='a-00000000000b', space='s', task='t', task_dir='x', always=('Write',)))
        self.assertEqual(h.chat.always(), ['Write'])
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [], 'правило з ChatSpec.always діє з першого запиту')
        h2 = Harness(self, 'perm_write')
        h2.open()
        h2.go()
        c = card(h2)
        self.assertEqual(h2.chat.always(), [])
        h2.chat.answer_permission(c['request'], 'allow_always')
        self.assertEqual(h2.chat.always(), ['Write'])
        self.assertTrue(h2.wait_kind('turn_end'))

    def test_pending_returns_the_card_payloads_of_both_kinds(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        self.assertEqual(h.chat.pending(), [dict(c, type='permission')])
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end'))
        h2 = start_turn(self, 'ask')
        self.assertTrue(h2.wait_kind('ask'))
        a = h2.of('ask')[0]
        p = h2.chat.pending()
        self.assertEqual(p, [dict(a, type='ask')])
        self.assertEqual(p[0]['questions'][0]['key'], 'question_0')


def ask_async(h, secret, payload):
    """`bridge_ask` у потоці, що чекає людину: `(потік, коробка)`; відповідь чи виняток потрапляє в коробку."""
    box = {}

    def call():
        try:
            box['r'] = h.chat.bridge_ask(secret, payload)
        except BaseException as e:  # noqa: BLE001
            box['e'] = e
    th = threading.Thread(target=call, daemon=True)
    th.start()
    return th, box


WRITE_IN_TASK = lambda h: {'tool_name': 'Write', 'input': {'file_path': os.path.join(h.task, 'a.css'), 'content': 'x'}}  # noqa: E731


class Additions(unittest.TestCase):
    """Додатки контролера до завдання 8: одна помилка на чат, шум справжнього `claude`, сигнали не на потоці виклику, міст не переживає процес,
    `allow` лише з політики, `always` не потрапляє в argv."""

    # ---------- 1. чат, що вже повідомив про помилку, не повідомляє про другу ----------

    def test_an_exit_in_a_chat_that_already_reported_an_error_reports_no_second_one(self):
        for branch in ('turn', 'gone', 'code'):
            for already in (False, True):
                h = Harness(self, 'handshake', session_id=SID if branch == 'gone' else None)
                h.open()
                stream = h.chat._stream
                if branch == 'turn':
                    h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event(), 'sent': stream}
                    h.chat.state = 'error' if already else 'running'
                else:
                    h.chat.state = 'error' if already else 'idle'
                info = {'code': 1, 'signal': None, 'saw_init': branch != 'gone', 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0}
                h.chat._on_exit(stream, info)
                want = [] if already else [{'turn': 'process', 'gone': 'gone', 'code': 'process'}[branch]]
                self.assertEqual([e['kind'] for e in h.of('error')], want, (branch, already))
                self.assertEqual(h.chat.state, 'error', (branch, already))
                if branch == 'turn':
                    self.assertEqual(h.of('turn_end')[0]['error'], 'process', 'хід усе одно закінчується')
                stream.stop()

    # ---------- 2. шум справжнього claude ----------

    def test_the_noise_of_the_real_claude_does_not_break_a_turn_the_state_or_the_turn_end(self):
        sc = {'noise': True, 'turns': [[{'op': 'thinking', 'text': 'hmm'}, {'op': 'text', 'chunks': ['hi']}], [{'op': 'text', 'chunks': ['two']}]]}
        h = Harness(self, sc)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        self.assertEqual(h.of('error'), [])
        self.assertEqual([(t['stopReason'], t['error'], t['cancelled']) for t in h.of('turn_end')], [('completed', None, False)] * 2)
        self.assertEqual([(t['cost'], t['usage']['output_tokens']) for t in h.of('turn_end')], [(0.0123, 16)] * 2, 'хід закінчує рядок result, а не рядок шуму')
        with h.lock:
            order = [k if k == 'turn_end' else (p['type'], p.get('subtype')) for k, p in h.events if k == 'turn_end' or (k == 'line' and p['type'] == 'result')]
        self.assertEqual(order, [('result', 'success'), 'turn_end'] * 2)
        with h.lock:
            seq = [(k, p.get('state') if k == 'state' else None) for k, p in h.events]
        self.assertEqual(seq.count(('turn_end', None)), 2)
        self.assertEqual([x for x in seq if x[0] == 'state'], [('state', 'starting'), ('state', 'idle'), ('state', 'running'), ('state', 'idle'), ('state', 'running'), ('state', 'idle')])
        kinds = [(p['type'], p.get('subtype')) for p in h.of('line')]
        self.assertEqual(kinds.count(('system', 'init')), 2)
        self.assertEqual(kinds.count(('result', 'success')), 2)
        self.assertIn(('rate_limit_event', None), kinds, 'ліміт доходить до слухача')
        self.assertEqual({t for t, _ in kinds}, {'system', 'stream_event', 'assistant', 'result', 'rate_limit_event'})
        blob = json.dumps(h.events)
        for dropped in ('hook_started', 'hook_response', 'ui_log', 'task_summary', 'post_turn_summary', 'thinking_tokens', 'requesting'):
            self.assertNotIn(dropped, blob, dropped)
        s = h.chat._stream
        self.assertEqual((s.malformed, s.oversized, s.handler_errors), (0, 0, 0))

    # ---------- 3. interrupt / stop / close — не на потоці виклику ----------

    def slow(self, obj, name, seen, delay=0.8):
        real = getattr(obj, name)

        def wrapped(*a, **k):
            seen.append(threading.current_thread())
            time.sleep(delay)
            return real(*a, **k)
        setattr(obj, name, wrapped)

    def test_cancel_never_signals_on_the_calling_thread(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        pid, seen = h.chat._stream.pid, []
        self.slow(h.chat._stream, 'interrupt', seen)
        t0 = time.monotonic()
        self.assertTrue(h.chat.cancel())
        self.assertLess(time.monotonic() - t0, 0.4, 'cancel повертається одразу')
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        self.assertTrue(h.wait_kind('turn_end', 1, 10))
        self.assertTrue(wait_for(lambda: not alive(pid), 6))

    def test_a_cancelled_process_is_marked_stopping_before_the_worker_signals_it(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        stream, seen = h.chat._stream, []
        self.slow(stream, 'interrupt', seen)
        self.assertTrue(h.chat.cancel())
        self.assertTrue(stream.stopping, 'наступний хід не бере цей процес, хоч сигнал іще в дорозі')
        self.assertFalse(h.chat._ensure_stream() is stream)
        self.assertTrue(h.wait_kind('turn_end', 1, 10))

    def test_a_process_that_ignores_sigint_does_not_hold_the_cancel_call(self):
        h = Harness(self, 'ignore_int', interrupt_wait_s=1.0, grace_s=0.5)
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        t0 = time.monotonic()
        self.assertTrue(h.chat.cancel())
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertTrue(alive(pid), 'SIGINT проігноровано, ескалація ще попереду: її веде робочий потік')
        self.assertTrue(wait_for(lambda: not alive(pid), 8))
        self.assertTrue(h.wait_kind('turn_end', 1, 8))
        self.assertEqual(h.of('error'), [])

    def test_close_never_stops_the_process_on_the_calling_thread_and_hands_back_the_worker(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        pid, seen = h.chat._stream.pid, []
        self.slow(h.chat._stream, 'stop', seen)
        t0 = time.monotonic()
        worker = h.chat.close()
        self.assertLess(time.monotonic() - t0, 0.4, 'close повертається одразу')
        self.assertEqual(h.chat.state, 'closed')
        self.assertIsInstance(worker, threading.Thread)
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        worker.join(10)
        self.assertFalse(alive(pid))
        self.assertIsNone(h.chat.close(), 'другий close: зупиняти нічого')

    def test_a_config_restart_never_stops_the_process_on_the_calling_thread(self):
        h = start_turn(self, 'two_turns')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        pid, seen = h.chat._stream.pid, []
        self.slow(h.chat._stream, 'stop', seen)
        t0 = time.monotonic()
        self.assertEqual(h.chat.set_config('mode', 'plan'), {'held': False})
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        self.assertTrue(wait_for(lambda: not alive(pid), 6))

    def test_a_failed_start_after_the_process_began_stops_it_off_the_calling_thread(self):
        h = Harness(self, 'handshake')
        seen = []
        real_start, real_stop = agent_stream.Stream.start, agent_stream.Stream.stop

        def boom(self):
            raise RuntimeError('boom')

        def slow_stop(self):
            seen.append(threading.current_thread())
            time.sleep(0.6)
            return real_stop(self)
        agent_stream.Stream.start, agent_stream.Stream.stop = boom, slow_stop
        self.addCleanup(setattr, agent_stream.Stream, 'start', real_start)
        self.addCleanup(setattr, agent_stream.Stream, 'stop', real_stop)
        t0 = time.monotonic()
        h.open()
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertEqual(h.chat.state, 'error')
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        self.assertTrue(wait_for(lambda: [p for p in (int(r['msg']) for r in h.records('pid')) if alive(p)] == [], 8))

    def test_a_new_process_is_not_started_while_the_old_one_is_still_being_stopped(self):
        h = start_turn(self, 'two_turns')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        done, seen = threading.Event(), []
        real_stop = h.chat._stream.stop
        h.chat._stream.stop = lambda: (time.sleep(0.8), real_stop(), done.set())
        real_init = agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (seen.append(done.is_set()), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat.set_config('mode', 'plan')
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2, 10))
        self.assertEqual(seen, [True], 'новий процес запущено лише після того, як старий пішов')

    # ---------- 4. міст не переживає процес ----------

    def _two_open_asks(self, h):
        secret = h.chat._secret._value
        card(h)                                                        # справжній запит фальшивого `claude`: картка + потік маршруту
        th, box = ask_async(h, secret, WRITE_IN_TASK(h))
        self.assertTrue(wait_for(lambda: len(h.chat.pending()) == 2))
        return secret, [p['request'] for p in h.chat.pending()], th, box

    def _bridge_is_dead(self, h, secret, th, box, requests):
        th.join(5)
        self.assertFalse(th.is_alive(), 'потік маршруту не чекає людину, коли процесу вже нема')
        self.assertEqual(box['r'], {'behavior': 'deny', 'message': agent_policy.STOP_MESSAGE})
        self.assertEqual(sorted(d['request'] for d in h.of('permission.done')), sorted(requests))
        self.assertEqual({d['outcome'] for d in h.of('permission.done')}, {'cancelled'})
        self.assertEqual(h.chat.pending(), [])
        self.assertIsNone(h.chat._secret._value)
        before = len(h.of('permission'))
        h.chat._secret._value = secret                                 # секрет відкликано; перевіряємо саме закритий реєстр
        late, lbox = ask_async(h, secret, WRITE_IN_TASK(h))
        late.join(3)
        self.assertFalse(late.is_alive(), 'запит до закритого реєстру не чекає людину')
        self.assertEqual(lbox['r']['behavior'], 'deny')
        self.assertEqual(len(h.of('permission')), before, 'нова картка не з’явилась')

    def test_a_process_exit_releases_every_bridge_wait_and_closes_the_registry(self):
        h = start_turn(self, 'perm_write')
        secret, requests, th, box = self._two_open_asks(h)
        os.kill(h.chat.pid(), signal.SIGKILL)
        self.assertTrue(h.wait_kind('turn_end', 1, 8))
        self._bridge_is_dead(h, secret, th, box, requests)

    def test_stopping_the_process_releases_every_bridge_wait_and_closes_the_registry(self):
        h = start_turn(self, 'perm_write')
        secret, requests, th, box = self._two_open_asks(h)
        worker = h.chat._stop_process()
        self._bridge_is_dead(h, secret, th, box, requests)
        worker.join(10)

    def test_an_exit_without_a_turn_still_releases_the_waits_and_closes_the_registry(self):
        h = Harness(self, 'handshake')
        h.open()
        stream = h.chat._stream
        w = h.chat._bridge.open('permission', {'req': {}, 'ask': None, 'payload': {}}, agent_policy.deny(agent_policy.STOP_MESSAGE))
        h.chat._on_exit(stream, {'code': 0, 'signal': None, 'saw_init': True, 'saw_result': True, 'stopping': True, 'malformed': 0, 'oversized': 0})
        self.assertEqual(w.wait(3), {'behavior': 'deny', 'message': agent_policy.STOP_MESSAGE})
        self.assertTrue(h.chat._bridge._closed)
        self.assertIsNone(h.chat._secret._value)
        self.assertEqual(h.of('permission.done')[0]['request'], w.key)
        stream.stop()

    def test_the_next_spawn_opens_the_registry_again(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        h.chat.answer_permission(c['request'], 'reject_once')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        h.chat.set_config('mode', 'plan')                              # остановка закрила реєстр
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'perm_write'), h.log)
        h.go('again')
        c2 = card(h, 2)
        self.assertIsNotNone(c2, 'другий процес — знову справжня картка, а не миттєва відмова зачиненого реєстру')
        h.chat.answer_permission(c2['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end', 2))

    # ---------- 5. allow — лише з політики ----------

    def test_the_runner_never_builds_an_allow_body_by_hand(self):
        with open(ar.__file__, encoding='utf-8') as f:
            src = f.read()
        self.assertNotIn('behavior', src)
        self.assertNotIn('updatedInput', src)
        self.assertNotIn('updatedPermissions', src)

    def test_every_allow_body_of_every_route_carries_a_dict_updated_input(self):
        h = start_turn(self, 'long')                                   # запит поза ходом — відмова, тож хід має йти
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        auto = bounded_ask(h, secret, {'tool_name': 'mcp__deai__state'})  # noqa
        self.assertEqual(auto, {'behavior': 'allow', 'updatedInput': {}}, 'без input теж є updatedInput')
        self.assertEqual(bounded_ask(h, secret, {'tool_name': 'mcp__deai__state', 'input': {'a': 1}}), {'behavior': 'allow', 'updatedInput': {'a': 1}})
        for kind in ('allow_once', 'allow_always'):
            th, box = ask_async(h, secret, WRITE_IN_TASK(h))
            self.assertTrue(wait_for(lambda: h.chat.pending()))
            h.chat.answer_permission(h.chat.pending()[0]['request'], kind)
            th.join(3)
            self.assertIsInstance(box['r'].get('updatedInput'), dict, kind)
            self.assertEqual(box['r']['behavior'], 'allow', kind)
        th, box = ask_async(h, secret, {'tool_name': agent_policy.QUESTION_TOOL, 'input': {'questions': scenarios.QUESTIONS}})
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        h.chat.answer_question(h.chat.pending()[0]['request'], 'accept', {'question_0': 'accent', 'question_1': ['header']})
        th.join(3)
        self.assertEqual(box['r']['behavior'], 'allow')
        self.assertIsInstance(box['r']['updatedInput'], dict)
        self.assertEqual(box['r']['updatedInput']['answers'], {'Which style?': 'accent', 'Where?': 'header'})
        self.assertEqual(h.chat.always(), ['Write'])
        again = bounded_ask(h, secret, WRITE_IN_TASK(h))                                        # правило «Завжди»: auto-маршрут теж через політику
        self.assertEqual(again, agent_policy.allow(WRITE_IN_TASK(h)['input']))

    # ---------- 6. always не потрапляє в argv ----------

    def test_always_entries_never_reach_the_command_line_or_the_config_file(self):
        names = ('Write', 'Bash', 'mcp__deai__flow_edit')
        spec = ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', always=names)
        h = Harness(self, 'perm_write', spec=spec)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [], 'правило діє: Write у межах задачі не питає')
        a = h.argvs()[0]
        for flag in ('--allowedTools', '--allowed-tools', '--disallowedTools', '--disallowed-tools', '--tools'):
            self.assertNotIn(flag, a, flag)
        for name in names:
            self.assertFalse([x for x in a if name in x], name)
        with open(a[a.index('--mcp-config') + 1]) as f:
            cfg = f.read()
        for name in names:
            self.assertNotIn(name, cfg, name)
        self.assertEqual(h.chat.always(), sorted(names))


def live_fakes(h):
    out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
    return [int(line.split(None, 1)[0]) for line in out.splitlines() if h.home in line and 'fake_claude.py' in line]


class ReviewFixes(unittest.TestCase):
    """Правки за рецензією завдання 8: застарілий вихід, один процес на чат крізь `close`+`open`, атомарні зміни стану, `open` не блокує, дрібниці."""

    def hold_stop(self):
        """`Stream.stop` чекає на подію: зупинка попереднього процесу «ще триває»."""
        release = threading.Event()
        real = agent_stream.Stream.stop
        agent_stream.Stream.stop = lambda self: (release.wait(20), real(self))[1]
        self.addCleanup(setattr, agent_stream.Stream, 'stop', real)
        self.addCleanup(release.set)
        return release

    # ---------- 1. застарілий вихід ----------

    def test_a_stale_exit_never_touches_the_next_process(self):
        h = Harness(self, 'handshake')
        h.open()
        a = h.chat._stream
        entered, gate, finished = threading.Event(), threading.Event(), threading.Event()
        real = a.proc.reaper.reap
        a.proc.reaper.reap = lambda *x, **k: (entered.set(), gate.wait(15), real(*x, **k), finished.set())[2]
        self.addCleanup(gate.set)
        os.kill(a.pid, signal.SIGKILL)
        self.assertTrue(entered.wait(8), 'вихід A дійшов до зачистки нащадків')
        self.assertTrue(wait_for(lambda: h.chat.state == 'error'), 'стан виставлено ДО зачистки, а не після неї')
        h.open()                                                       # наступний процес B, поки вихід A ще завис у зачистці
        self.assertEqual(h.chat.state, 'idle')
        b, secret = h.chat.pid(), h.chat._secret._value
        self.assertTrue(b and secret)
        gate.set()
        self.assertTrue(finished.wait(8))
        time.sleep(0.1)
        self.assertEqual((h.chat.pid(), h.chat._secret._value, h.chat.state), (b, secret, 'idle'))
        self.assertTrue(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-00000000000a.mcp.json')), 'файл B на місці')
        self.assertFalse(h.chat._bridge._closed, 'реєстр B відкритий')
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'], 'одна помилка, від A')

    def test_a_stale_exit_of_a_process_that_is_not_current_touches_nothing(self):
        h = Harness(self, 'handshake')
        h.open()
        old = h.chat._stream
        h.chat._stop_process().join(10)                                # A відчеплено, чат запускає B
        h.chat._ensure_stream()
        b, secret = h.chat.pid(), h.chat._secret._value
        h.chat._on_exit(old, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        self.assertEqual((h.chat.pid(), h.chat._secret._value, h.chat.state, h.chat._bridge._closed), (b, secret, 'idle', False))
        self.assertEqual(h.of('error'), [])
        self.assertTrue(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-00000000000a.mcp.json')))

    # ---------- 2. один процес на чат крізь close + open ----------

    def test_close_then_open_during_a_pending_spawn_leaves_one_process_and_writes_nothing_for_the_cancelled_turn(self):
        h = Harness(self, {'turns': [[scenarios.text('x')], [scenarios.text('y')]]}, grace_s=3.0)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        release = self.hold_stop()
        built, real_init = [], agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (built.append(1), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat.set_config('effort', 'high')                            # простій процес із чужими прапорами: його зупинка висить
        h.chat.run_turn('t2')                                          # хід чекає в запуску, поки A піде
        self.assertTrue(wait_for(lambda: h.chat._spawn_lock.locked()))
        h.chat.close()
        w = h.chat.open()
        time.sleep(0.2)
        self.assertEqual((len(h.argvs()), h.chat.state), (1, 'starting'), 'поки попередній процес іде, нового нема')
        release.set()
        w.join(20)
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 10))
        self.assertTrue(wait_for(lambda: len(live_fakes(h)) == 1, 10), live_fakes(h))
        self.assertEqual((len(built), len(h.argvs())), (1, 2), 'запуск лише один: від open, застарілий хід навіть не стартував процес')
        self.assertEqual(len(h.records('user')), 1, 'скасований хід не записано жодному процесові')
        self.assertEqual(h.of('error'), [])

    def test_a_turn_that_was_closed_is_never_written_even_when_a_fresh_process_is_there(self):
        h = Harness(self, 'two_turns')
        h.open()
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (gate.wait(10), real(epoch))[1]
        h.chat.run_turn('lost')
        h.chat.close()
        h.open()
        gate.set()
        self.assertTrue(h.wait_kind('turn_end', 1, 8))
        time.sleep(0.2)
        self.assertEqual(h.records('user'), [])
        self.assertEqual((h.chat.state, len(live_fakes(h))), ('idle', 1))

    def test_a_spawn_that_was_superseded_while_it_launched_registers_nothing(self):
        h = Harness(self, 'handshake')
        gates, calls = [threading.Event(), threading.Event()], []
        real = h.deps.launch_argv

        def slow():
            calls.append(1)
            gates[len(calls) - 1].wait(10)
            return real()
        h.deps.launch_argv = slow
        self.addCleanup(gates[0].set)
        self.addCleanup(gates[1].set)
        a = h.chat.open()                                              # запуск завис у `launch_argv`
        self.assertTrue(wait_for(lambda: len(calls) == 1))
        h.chat.close()
        b = h.chat.open()                                              # чекає на замок запуску
        gates[0].set()
        a.join(20)
        self.assertTrue(wait_for(lambda: len(calls) == 2, 10), 'другий запуск дійшов до команди')
        self.assertIsNone(h.chat._stream, 'застарілий запуск нічого не зареєстрував')
        gates[1].set()
        b.join(20)
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 10))
        self.assertTrue(wait_for(lambda: len(live_fakes(h)) == 1, 10), live_fakes(h))
        self.assertEqual(h.chat.pid(), live_fakes(h)[0])
        self.assertEqual(h.of('error'), [])

    def test_stop_and_fail_leave_a_chat_alone_when_it_is_no_longer_the_one_that_asked(self):
        h = Harness(self, 'handshake')
        h.open()
        pid, epoch = h.chat.pid(), h.chat._epoch
        self.assertIs(h.chat._stop_process(only=object()), False)
        self.assertIs(h.chat._stop_process(epoch=epoch - 1), False)
        h.chat._fail('process', epoch=epoch - 1)
        self.assertEqual((h.chat.pid(), h.chat.state, h.of('error')), (pid, 'idle', []))
        self.assertTrue(h.chat._secret._value)

    # ---------- 3. зміни стану атомарні ----------

    def test_close_or_an_exit_between_the_spawn_and_the_idle_keeps_their_state(self):
        for what in ('close', 'error'):
            h = Harness(self, 'handshake')
            real = h.chat._spawn

            def spawn(epoch=None, real=real, what=what, h=h):
                s = real(epoch)
                h.chat.close() if what == 'close' else h.chat._to_error('process')
                return s
            h.chat._spawn = spawn
            h.open()
            self.assertEqual(h.chat.state, {'close': 'closed', 'error': 'error'}[what], what)

    def test_an_ask_after_its_turn_ended_gets_no_card_and_no_waiting(self):
        h = start_turn(self, 'handshake')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        secret = h.chat._secret._value
        self.assertEqual(bounded_ask(h, secret, WRITE_IN_TASK(h)), agent_policy.deny(ar.NO_TURN_MESSAGE), 'зрозуміла відмова, а не «зупинено дизайнером»')
        self.assertEqual((h.of('permission'), h.chat.pending(), h.chat.state), ([], [], 'idle'))
        h2 = start_turn(self, 'long')                                  # стан ще `running`, а хід уже закінчено
        self.assertTrue(h2.wait_kind('line', 2))
        secret2 = h2.chat._secret._value
        h2.chat._turn['done'] = True
        self.assertEqual(bounded_ask(h2, secret2, WRITE_IN_TASK(h2)), agent_policy.deny(ar.NO_TURN_MESSAGE))
        self.assertEqual((h2.of('permission'), h2.chat.pending(), h2.chat.state), ([], [], 'running'))

    # ---------- другий круг рецензії ----------

    def test_a_mismatched_init_of_a_replaced_stream_leaves_the_new_process_and_turn_alone(self):
        h = Harness(self, 'long')
        h.open()
        a = h.chat._stream
        h.chat._stop_process().join(10)                                # A замінено: наступний хід запустить B
        h.go()
        self.assertTrue(h.wait_kind('line', 2))
        b, secret, turn = h.chat.pid(), h.chat._secret._value, h.chat._turn
        self.assertTrue(b and a.pid != b)
        h.chat._on_init({'type': 'system', 'subtype': 'init', 'permissionMode': 'bypassPermissions'}, a)
        h.chat._mode_mismatch(a)
        time.sleep(0.2)
        self.assertEqual((h.chat.pid(), h.chat._secret._value, h.chat.state, h.chat._turn is turn and turn['done']), (b, secret, 'running', False))
        self.assertEqual(h.of('error'), [])

    def test_ensure_stream_with_a_stale_epoch_is_superseded_and_touches_nothing(self):
        h = Harness(self, 'long', interrupt_wait_s=0.2)
        h.open()
        epoch0 = h.chat._epoch
        h.chat.close().join(10)
        h.open()
        s2 = h.chat._stream
        s2.stopping = True
        with self.assertRaises(ar.Superseded):
            h.chat._ensure_stream(epoch0)
        self.assertEqual((h.chat._stream is s2, live_fakes(h)), (True, [s2.pid]))

    def test_a_turn_hands_its_own_epoch_to_ensure_stream(self):
        h = Harness(self, 'handshake')
        h.open()
        seen, real = [], h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (seen.append(epoch), real(epoch))[1]
        epoch = h.chat._epoch
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(seen, [epoch])

    def test_a_spawn_over_a_registered_stream_stops_the_old_one(self):
        h = Harness(self, 'long')
        h.open()
        old = h.chat._stream
        new = h.chat._spawn()
        self.assertTrue(wait_for(lambda: not alive(old.pid), 8), 'старий процес не лишився без власника')
        self.assertEqual((h.chat._stream is new, live_fakes(h)), (True, [new.pid]))

    def test_a_close_racing_an_open_does_not_overwrite_it(self):
        for point in ('_stop_process', '_finish_turn'):                # крок close, на якому він «застряг», поки йде open
            h = Harness(self, 'handshake')
            h.open()
            h.chat._to_error('process')                                # open дозволено лише з closed/error
            first = h.chat._stream
            entered, gate = threading.Event(), threading.Event()
            real = getattr(h.chat, point)
            box = []

            def hooked(*a, real=real, h=h, entered=entered, gate=gate, box=box, **k):
                if threading.current_thread() is box[0] and not entered.is_set():
                    entered.set()
                    gate.wait(10)
                return real(*a, **k)
            setattr(h.chat, point, hooked)
            self.addCleanup(gate.set)
            th = threading.Thread(target=h.chat.close)
            box.append(th)
            th.start()
            self.assertTrue(entered.wait(8), point)
            w = h.chat.open()
            self.assertTrue(wait_for(lambda: point == '_finish_turn' or h.chat._stream is not first, 10))
            gate.set()
            th.join(10)
            w.join(20)
            self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 10), (point, h.chat.state))
            self.assertTrue(wait_for(lambda: len(live_fakes(h)) == 1, 10), (point, live_fakes(h)))
            self.assertEqual(h.chat.pid(), live_fakes(h)[0], point)
            self.assertNotIn('closed', h.kinds(), point)

    def test_a_mode_mismatch_does_not_finish_a_turn_that_was_not_sent_to_that_stream(self):
        h = Harness(self, 'handshake')
        h.open()
        a = h.chat._stream
        turn = h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event()}
        h.chat._mode_mismatch(a)
        self.assertEqual((h.chat.state, turn['done']), ('error', False))

    # ---------- 4. open не блокує ----------

    def test_open_returns_at_once_while_a_previous_stop_is_still_running(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        release = self.hold_stop()
        h.chat.close()
        t0 = time.monotonic()
        w = h.chat.open()
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertIsInstance(w, threading.Thread)
        self.assertEqual(h.chat.state, 'starting')
        self.assertIsNone(h.chat.open(), 'другий open: нічого запускати')
        release.set()
        w.join(20)
        self.assertEqual(h.chat.state, 'idle')

    # ---------- 5. дрібниці ----------

    def test_ensure_stream_returns_the_stream_that_spawn_created(self):
        h = Harness(self, 'handshake')
        h.open()
        h.chat._stop_process().join(10)
        real = h.chat._spawn
        box = []
        h.chat._spawn = lambda epoch=None: (box.append(real(epoch)), h.chat._stop_process(), box[-1])[2]
        self.assertIs(h.chat._ensure_stream(), box[0])

    def test_fail_and_a_mode_mismatch_report_one_error_per_chat(self):
        h = Harness(self, 'handshake')
        h.open()
        a = h.chat._stream
        h.chat._mode_mismatch(a)
        h.chat._mode_mismatch(a)
        h.chat._fail('process')
        self.assertEqual([e['kind'] for e in h.of('error')], ['protocol'])
        self.assertEqual(h.chat.state, 'error')

    # ---------- 6. «Завжди» ----------

    def test_always_only_for_a_name_that_fits_a_rule_and_only_after_the_answer_was_taken(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        th, box = ask_async(h, secret, {'tool_name': '-x--evil', 'input': {}})
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        h.chat.answer_permission(h.chat.pending()[0]['request'], 'allow_always')
        th.join(3)
        self.assertEqual(box['r'], {'behavior': 'allow', 'updatedInput': {}}, 'без updatedPermissions')
        self.assertEqual(h.chat.always(), [])
        self.assertEqual(h.of('permission.done')[-1]['outcome'], 'allow_once')
        th, box = ask_async(h, secret, {'tool_name': 'Fancy_Tool-1', 'input': {}})
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        key = h.chat.pending()[0]['request']
        real = h.chat._bridge.answer
        h.chat._bridge.answer = lambda k, b: False                     # відповідь не прийнято (вже скасовано)
        with self.assertRaises(KeyError):
            h.chat.answer_permission(key, 'allow_always')
        self.assertEqual(h.chat.always(), [], 'правило не з’являється, коли відповідь не прийнято')
        h.chat._bridge.answer = real
        h.chat.answer_permission(key, 'allow_always')
        th.join(3)
        self.assertRegex(' '.join(h.chat.always()), '^cmd:[0-9a-f]{64}$')       # інструмент невідомий: дозвіл — на рівно цей вхід

    def test_always_on_a_command_holds_for_that_text_only_and_keeps_no_text(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        bash = lambda command: {'tool_name': 'Bash', 'input': {'command': command}}  # noqa: E731
        th, box = ask_async(h, secret, bash('echo SECRET-TOKEN'))
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        h.chat.answer_permission(h.chat.pending()[0]['request'], 'allow_always')
        th.join(3)
        self.assertEqual(h.chat.always(), [agent_policy.always_key(dict(bash('echo SECRET-TOKEN'), tool_use_id=None))])
        self.assertEqual(bounded_ask(h, secret, bash('echo SECRET-TOKEN'))['behavior'], 'allow')
        th, box = ask_async(h, secret, bash('echo other'))
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        h.chat.answer_permission(h.chat.pending()[0]['request'], 'reject_once')
        th.join(3)
        self.assertEqual(box['r']['behavior'], 'deny')

    # ---------- 7. картка після власного .done ----------

    def test_a_card_whose_wait_was_answered_before_it_was_emitted_is_closed_again(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        real = h.chat._emit

        def emit(kind, payload=None):
            if kind == 'permission':
                h.chat._deny_all('cancel in the gap')                  # скасування між перевіркою й подією картки
            return real(kind, payload)
        h.chat._emit = emit
        th, box = ask_async(h, secret, WRITE_IN_TASK(h))
        th.join(5)
        self.assertFalse(th.is_alive())
        with h.lock:
            seq = [(k, p.get('request')) for k, p in h.events if k in ('permission', 'permission.done')]
        self.assertEqual([k for k, _ in seq], ['permission.done', 'permission', 'permission.done'], 'картка завершується після появи')
        self.assertEqual(len({r for _, r in seq}), 1)

    # ---------- 8. знімки мертвого pid ----------

    def test_snapshots_stop_when_the_process_is_gone(self):
        h = Harness(self, 'long', snapshot_s=0.02)
        h.open()
        stream = h.chat._stream
        calls = []
        real = stream.proc.reaper.remember
        stream.proc.reaper.remember = lambda pid: (calls.append(pid), real(pid))[1]
        h.go()
        self.assertTrue(wait_for(lambda: len(calls) >= 2, 5))
        stream.alive = lambda: False                                   # процес «щойно завершився»
        time.sleep(0.1)                                                # (один можливий знімок у польоті)
        n = len(calls)
        time.sleep(0.25)
        self.assertEqual(len(calls), n, 'після кінця процесу знімків нема')


class Privacy(unittest.TestCase):
    def test_pin_text_never_reaches_the_log_or_events_of_the_runner(self):
        h = Harness(self, 'turn_text')
        h.open()
        secret = 'ULTRA-SECRET-PIN-TEXT'
        h.go(secret)
        self.assertTrue(h.wait_kind('turn_end'))
        h.chat.close()
        log_dir = os.path.join(h.home, 'logs')
        blob = ''.join(open(os.path.join(log_dir, n), errors='replace').read() for n in os.listdir(log_dir)) if os.path.isdir(log_dir) else ''
        self.assertNotIn(secret, blob)
        self.assertNotIn(secret, json.dumps(h.events))
        self.assertIn(secret, json.dumps(h.records('user')), 'сам агент текст отримав: інакше перевірка вище порожня')

    def test_the_cause_of_a_failed_launch_is_never_logged_or_sent(self):
        h = Harness(self, 'handshake')
        h.deps.launch_argv = lambda: ['/nonexistent/claude-SECRET-DETAIL']
        h.open()
        self.assertNotIn('SECRET-DETAIL', json.dumps(h.events))


class Install(unittest.TestCase):
    def test_the_real_lookup_finds_a_claude_on_path_and_the_runner_drives_it(self):
        """Фальшивий `claude` у PATH (обгортка): справжнє знаходження, `--version`, `auth status` і ціле коло ходу — без шва."""
        import agent_runtime
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        log = os.path.join(d, 'fake.log')
        scenarios.install(os.path.join(d, 'bin'), scenarios.write_scenario(d, 'handshake'), log)
        env = {'HOME': d, 'PATH': os.path.join(d, 'bin') + ':' + os.environ['PATH']}
        rt = agent_runtime.Runtime(environ=env, which=lambda n, path=None: shutil.which(n, path=path or env['PATH']))
        snap = rt.snapshot()
        self.assertEqual((snap['state'], snap['claude']['version'], snap['auth']['state']), ('ready', '2.1.336', 'logged-in'))
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(snap))
        task = os.path.join(d, 'task')
        os.makedirs(task)
        events = []
        canvas = CanvasStub(lambda: chat)
        self.addCleanup(canvas.stop)
        spec = ar.ChatSpec(chat_id='a-00000000000c', space='s', task='t', task_dir=task)
        chat = ar.Chat(spec, ar.Deps(home=d, launch_argv=rt.launch_argv, claude_path=rt.claude_path, mcp_servers=lambda: [], system_prompt=lambda: 'p',
                                     canvas_port=lambda: canvas.port, environ=env), lambda k, p: events.append(k))
        self.addCleanup(chat.close)
        chat.open().join(20)
        chat.run_turn('hi')
        self.assertTrue(wait_for(lambda: 'turn_end' in events))
        self.assertEqual(spec.session_id, SID)


class PlanReviewFixes(unittest.TestCase):
    """Правки плану-огляду A1: сесія лише з валідного init, «Завжди» не для виходу з плану, `gone` лише після збійного виходу, форма id чату."""

    def test_an_init_with_a_session_id_that_could_pass_for_a_flag_does_not_replace_a_good_one(self):
        for bad in ('-x', 'a b', '', 5):
            sc = {'init': {'session_id': bad}, 'turns': [[{'op': 'text', 'chunks': ['hi']}], [{'op': 'text', 'chunks': ['two']}]]}
            h = Harness(self, sc, session_id=SID)
            h.open()
            h.go('one')
            self.assertTrue(h.wait_kind('turn_end'), bad)
            self.assertEqual(h.spec.session_id, SID, bad)
            h.chat.set_config('mode', 'plan')
            self.assertTrue(wait_for(lambda: h.chat._stream is None))
            h.go('two')
            self.assertTrue(h.wait_kind('turn_end', 2), bad)
            self.assertEqual(h.flag('--resume'), SID, bad)

    def test_always_on_exit_plan_mode_is_an_allow_once(self):
        sc = {'turns': [[{'op': 'tool', 'id': 'toolu_p', 'name': 'ExitPlanMode', 'input': {'plan': 'p'}, 'permission': True, 'result': 'ok'},
                         {'op': 'text', 'chunks': ['ok']}]]}
        h = start_turn(self, sc)
        c = card(h)
        self.assertEqual(c['tool'], 'ExitPlanMode')
        h.chat.answer_permission(c['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        body = fake_bridge_answers(h)['toolu_p']['body']
        self.assertEqual(body['behavior'], 'allow')
        self.assertNotIn('updatedPermissions', body)
        self.assertEqual(h.chat.always(), [])
        self.assertEqual(h.of('permission.done')[0]['outcome'], 'allow_once')

    def test_a_pre_init_exit_with_code_zero_is_a_process_error_not_gone(self):
        h = Harness(self, 'handshake', session_id=SID)
        h.open()
        stream = h.chat._stream
        h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event(), 'sent': stream}
        h.chat.state = 'running'
        h.chat._on_exit(stream, {'code': 0, 'signal': None, 'saw_init': False, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'])
        stream.stop()

    def test_a_chat_id_outside_the_index_shape_is_refused(self):
        for bad in ('../x', 'a-test', 'a-' + '0' * 11, 'a-' + '0' * 13, 'A-' + '0' * 12, ''):
            with self.assertRaises(ValueError, msg=bad) as cm:
                ar.Chat(ar.ChatSpec(chat_id=bad, space='s', task='t', task_dir='x'), ar.Deps(home='h', launch_argv=lambda: None, claude_path=lambda: None,
                        mcp_servers=lambda: [], system_prompt=lambda: '', canvas_port=lambda: 1), lambda k, p: None)
            self.assertEqual(str(cm.exception), 'bad-chat')

    def test_the_mode_sets_agree(self):
        self.assertEqual(set(agent_stream.MODES), set(agent_policy.MODE_VALUES))
        self.assertEqual(set(ar.MODE_INIT), set(agent_policy.MODE_VALUES))


if __name__ == '__main__':
    unittest.main()
