"""Фальшивий `claude` (`tests/fixtures/claude/`): сценарії вичищені від особистого, а сам він грає записані в спайку форми stream-json."""
import json
import os
import re
import shlex
import select
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import scenarios  # noqa: E402

FAKE_DIR = os.path.join(HERE, 'fixtures', 'claude')
BASE = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']


class Scrub(unittest.TestCase):
    def test_nothing_personal_in_the_fixtures(self):
        """Сценарії й сам фальшивий `claude` не мають шляху локальної машини, пошти справжнього акаунта чи справжнього UUID (крім фіксованого)."""
        text = ''
        for n in ('fake_claude.py', 'scenarios.py'):
            with open(os.path.join(FAKE_DIR, n), encoding='utf-8') as f:
                text += f.read()
        text += json.dumps(scenarios.SCENARIOS)
        self.assertEqual(re.findall(r'/Us' + r'ers/|/ho' + r'me/', text), [])
        emails = [m for m in re.findall(r'[\w.+-]+@[\w-]+\.[\w.]+', text) if not m.endswith('@example.invalid')]
        self.assertEqual(emails, [])
        uuids = set(re.findall(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', text))
        self.assertEqual(uuids, {scenarios.SID})

    def test_every_scenario_is_valid_json_with_known_ops(self):
        ops = {n[3:] for n in dir(__import__('fake_claude').Fake) if n.startswith('op_')}
        for name, sc in scenarios.SCENARIOS.items():
            json.dumps(sc)
            self.assertTrue(sc['turns'], name)
            for turn in sc['turns']:
                for op in turn:
                    self.assertIn(op['op'], ops, name)


STUB = r"""
import json, os, sys, time
body = os.environ.get('STUB_BODY', '{}')
for line in sys.stdin:
    m = json.loads(line)
    if os.environ.get('STUB_HANG'):
        continue
    if 'id' not in m:
        continue
    if m['method'] == 'initialize':
        res = {'protocolVersion': '2025-06-18', 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'stub', 'version': '0'}}
    elif m['method'] == 'tools/list':
        res = {'tools': [{'name': 'approve', 'inputSchema': {'type': 'object'}}]}
    else:
        res = {'content': [{'type': 'text', 'text': body}]}
    sys.stdout.write(json.dumps({'jsonrpc': '2.0', 'id': m['id'], 'result': res}) + '\n')
    sys.stdout.flush()
if os.environ.get('STUB_NOEOF'):
    time.sleep(30)
"""


class Run(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        self.log = os.path.join(self.d, 'fake.log')

    def argv(self, scenario, flags=(), base=True):
        return scenarios.seam_argv(scenarios.write_scenario(self.d, scenario), self.log) + (BASE if base else []) + list(flags)

    def spawn(self, scenario, flags=(), base=True):
        p = subprocess.Popen(self.argv(scenario, flags, base), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=self.d, text=True, bufsize=1)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        return p

    def rows(self):
        with open(self.log) as f:
            return [json.loads(x) for x in f]

    def wait_ready(self, timeout=5):
        """Чекає рядок `ready` у журналі (обробники сигналів уже стоять) і повертає pid; без фіксованих пауз."""
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if os.path.exists(self.log):
                for r in self.rows():
                    if r['kind'] == 'ready':
                        return r['msg']
            time.sleep(0.01)
        self.fail('no ready row')

    def wait_exit(self, p, timeout):
        """`p.wait` після сигналу. Якщо фальшивий не вийшов: SIGUSR1 (стеки з faulthandler), стек і останні рядки журналу в повідомленні, вбивство за pid."""
        try:
            return p.wait(timeout)
        except subprocess.TimeoutExpired:
            pass
        pid = p.pid
        p.send_signal(signal.SIGUSR1)
        fd = p.stderr.fileno()
        dump, end = b'', time.monotonic() + 2
        while time.monotonic() < end:
            ready, _, _ = select.select([fd], [], [], 0.1)
            if ready:
                chunk = os.read(fd, 65536)
                if not chunk:
                    break
                dump += chunk
        try:
            rows = [json.dumps(r) for r in self.rows()][-20:]
        except (OSError, ValueError):
            rows = ['(no log)']
        self.kill_pid(pid)
        try:
            p.wait(2)
        except subprocess.TimeoutExpired:
            pass
        self.fail('the fake is still alive %s s after the signal\n--- stacks (SIGUSR1) ---\n%s\n--- last log rows ---\n%s' % (timeout, dump.decode('utf-8', 'replace'), '\n'.join(rows)))

    def send(self, p, text='go'):
        p.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': text}}) + '\n')
        p.stdin.flush()

    def turn(self, p, text='go'):
        self.send(p, text)
        out = []
        guard = threading.Timer(20, p.kill)                # хід, що завис, не вішає тест
        guard.start()
        self.addCleanup(guard.cancel)
        while True:
            line = p.stdout.readline()
            if not line:
                return out
            try:
                o = json.loads(line)
            except ValueError:
                out.append({'raw': line.strip()})
                continue
            out.append(o)
            if o.get('type') == 'result':
                return out

    def orphan(self, scenario, flags=(), env=''):
        """Запускає фальшивого з файлу на stdin у фоні оболонки, що виходить після його `ready`: він осиротів. Повертає pid (зупинка — за ним)."""
        infile = os.path.join(self.d, 'in.txt')
        with open(infile, 'w') as f:
            f.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': 'go'}}) + '\n')
        # оболонка живе, доки фальшивий не запише `ready` (тоді він уже запамʼятав свого батька), і лише тоді виходить: він осиротів
        cmd = (env + shlex.join(self.argv(scenario, flags)) + ' < ' + shlex.quote(infile) + ' > /dev/null 2>&1 & i=0; while [ ! -s ' + shlex.quote(self.log)
               + ' ] && [ $i -lt 100 ]; do sleep 0.1; i=$((i+1)); done')
        subprocess.run(['sh', '-c', cmd], cwd=self.d, timeout=10)
        pid = self.wait_ready()
        self.addCleanup(self.kill_pid, pid)
        return pid

    @staticmethod
    def kill_pid(pid):
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass

    @staticmethod
    def gone(pid, timeout=8):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                return True
            time.sleep(0.05)
        return False

    def stub_config(self, body=None, hang=False, noeof=False):
        stub = os.path.join(self.d, 'stub.py')
        with open(stub, 'w') as f:
            f.write(STUB)
        env = {'STUB_BODY': json.dumps(body) if body is not None else '{}'}
        if hang:
            env['STUB_HANG'] = '1'
        if noeof:
            env['STUB_NOEOF'] = '1'
        cfg = os.path.join(self.d, 'mcp.json')
        with open(cfg, 'w') as f:
            json.dump({'mcpServers': {'deai_perm': {'command': sys.executable, 'args': ['-B', stub], 'env': env}}}, f)
        return ['--mcp-config', cfg, '--permission-prompt-tool', 'mcp__deai_perm__approve']

    # ---------- перелік моделей (`initialize`) ----------

    def ask(self, p, rid='r-1'):
        p.stdin.write(json.dumps({'type': 'control_request', 'request_id': rid, 'request': {'subtype': 'initialize', 'hooks': None}}) + '\n')
        p.stdin.flush()

    def read_json(self, p):
        guard = threading.Timer(10, p.kill)
        guard.start()
        try:
            return json.loads(p.stdout.readline())
        finally:
            guard.cancel()

    def test_initialize_answers_the_models_and_is_not_a_turn(self):
        p = self.spawn('turn_text')
        self.ask(p)
        got = self.read_json(p)
        self.assertEqual((got['type'], got['response']['subtype'], got['response']['request_id']), ('control_response', 'success', 'r-1'))
        body = got['response']['response']
        self.assertEqual([m['value'] for m in body['models']], ['default', 'opus[1m]'])
        self.assertIn('[1m]', body['models'][1]['resolvedModel'])
        self.assertEqual(body['account']['email'], 'ACCOUNT-MARKER@example.invalid')
        self.assertEqual([r for r in self.rows() if r['kind'] == 'user'], [])
        self.assertEqual([r['msg']['request_id'] for r in self.rows() if r['kind'] == 'control'], ['r-1'])
        lines = self.turn(p)                                   # після запиту хід грається як завжди
        self.assertEqual(lines[0]['subtype'], 'init')
        self.assertEqual(lines[-1]['type'], 'result')

    def test_initialize_answers_what_the_scenario_lists(self):
        p = self.spawn({'turns': [], 'models': [{'value': 'x'}]})
        self.ask(p)
        self.assertEqual(self.read_json(p)['response']['response']['models'], [{'value': 'x'}])

    def test_another_control_request_is_a_bad_input(self):
        p = self.spawn('turn_text')
        p.stdin.write(json.dumps({'type': 'control_request', 'request_id': 'r', 'request': {'subtype': 'set_model'}}) + '\n')
        p.stdin.flush()
        self.assertEqual(p.wait(10), 1)

    def test_the_bad_probe_answers(self):
        def first(mode):
            p = self.spawn({'turns': [], 'probe': mode})
            self.ask(p)
            return p
        p = first('error')
        got = self.read_json(p)['response']
        self.assertEqual((got['subtype'], got['request_id']), ('error', 'r-1'))
        p = first('wrong_id')
        self.assertNotEqual(self.read_json(p)['response']['request_id'], 'r-1')
        p = first('bad_entries')
        models = self.read_json(p)['response']['response']['models']
        self.assertTrue(models)
        self.assertEqual(models, ['opus', {}, {'value': '--model'}, {'value': 'a b'}, {'value': 'ok', 'resolvedModel': 'not an id'}])
        p = first('garbage')
        self.assertRaises(ValueError, self.read_json, p)
        p = first('exit')
        self.assertEqual((p.stdout.readline(), p.wait(10)), ('', 0))
        p = first('huge')
        guard = threading.Timer(20, p.kill)
        guard.start()
        self.addCleanup(guard.cancel)
        self.assertGreater(len(p.stdout.read(16 * 1024 * 1024 + 8)), 16 * 1024 * 1024)

    def test_the_probe_that_never_answers_and_the_one_that_ignores_the_end_of_stdin(self):
        p = self.spawn({'turns': [], 'probe': 'silent'})
        self.ask(p)
        self.assertEqual(select.select([p.stdout], [], [], 0.5)[0], [])
        p.stdin.close()
        self.assertEqual(p.wait(10), 0)
        p = self.spawn({'turns': [], 'probe': 'ignore_term'})
        self.ask(p)
        time.sleep(0.3)
        p.stdin.close()
        p.send_signal(signal.SIGTERM)
        self.assertRaises(subprocess.TimeoutExpired, p.wait, 1)

    def test_the_probe_that_leaves_a_child_on_stdout(self):
        p = self.spawn({'turns': [], 'probe': 'child'})
        self.ask(p)
        self.assertEqual(p.wait(10), 0)
        child = [r['msg'] for r in self.rows() if r['kind'] == 'child'][0]
        self.addCleanup(self.kill_pid, child)
        os.kill(child, 0)
        self.assertEqual(select.select([p.stdout], [], [], 0.3)[0], [])          # труба відкрита: EOF нема

    def test_answer_model_names_the_rows_with_a_subagent_and_a_synthetic_one(self):
        p = self.spawn({'turns': [[{'op': 'text', 'chunks': ['hi']}]], 'answer_model': 'claude-opus-5-6'}, ['--model', 'opus'])
        rows = [o for o in self.turn(p) if o['type'] == 'assistant']
        main = [o['message']['model'] for o in rows if not o['parent_tool_use_id']]
        self.assertEqual([m for m in main if m != '<synthetic>'], ['claude-opus-5-6'])
        self.assertIn('<synthetic>', main)
        self.assertEqual([o['message']['model'] for o in rows if o['parent_tool_use_id']], ['claude-haiku-4-5-20251001'])
        self.assertEqual(rows[-1]['message']['model'], 'claude-haiku-4-5-20251001')       # побічні рядки — після головного: фільтр мусить їх відкинути

    def test_the_shapes_of_a_plain_turn(self):
        p = self.spawn('turn_text', ['--include-partial-messages', '--model', 'haiku', '--permission-mode', 'manual'])
        lines = self.turn(p)
        self.assertEqual([(o['type'], o.get('subtype')) for o in lines if o['type'] != 'stream_event'],
                         [('system', 'init'), ('assistant', None), ('assistant', None), ('user', None), ('assistant', None), ('result', 'success')])
        init = lines[0]
        self.assertEqual((init['model'], init['permissionMode'], init['session_id'], init['claude_code_version']), ('claude-haiku', 'default', scenarios.SID, '2.1.336'))
        deltas = [o['event']['delta'] for o in lines if o['type'] == 'stream_event' and o['event']['type'] == 'content_block_delta']
        self.assertEqual([d['type'] for d in deltas], ['thinking_delta', 'signature_delta', 'input_json_delta', 'text_delta', 'text_delta'])
        result = lines[-1]
        self.assertEqual((result['is_error'], result['terminal_reason'], result['stop_reason']), (False, 'completed', 'end_turn'))
        p.stdin.close()
        self.assertEqual(p.wait(5), 0)

    def test_the_partial_envelope_follows_the_real_order(self):
        p = self.spawn('turn_text', ['--include-partial-messages'])
        lines = self.turn(p)

        def tag(o):
            if o['type'] == 'stream_event':
                e = o['event']
                if e['type'] == 'content_block_start':
                    return 'start:%d:%s' % (e['index'], e['content_block']['type'])
                if e['type'] == 'content_block_delta':
                    return 'delta:%d:%s' % (e['index'], e['delta']['type'])
                if e['type'] == 'content_block_stop':
                    return 'stop:%d' % e['index']
                return e['type']
            if o['type'] == 'assistant':
                return 'assistant:' + o['message']['content'][0]['type']
            return o['type']
        self.assertEqual([tag(o) for o in lines[1:]], [
            'message_start', 'start:0:thinking', 'delta:0:thinking_delta', 'delta:0:signature_delta', 'assistant:thinking', 'stop:0',
            'start:1:tool_use', 'delta:1:input_json_delta', 'assistant:tool_use', 'stop:1', 'message_delta', 'message_stop', 'user',
            'message_start', 'start:0:text', 'delta:0:text_delta', 'delta:0:text_delta', 'assistant:text', 'stop:0', 'message_delta', 'message_stop', 'result'])
        events = [o for o in lines if o['type'] == 'stream_event']
        self.assertEqual(len({o['uuid'] for o in events}), len(events))
        for o in events:
            self.assertEqual((o['session_id'], o['parent_tool_use_id']), (scenarios.SID, None))
            self.assertTrue(o['api_message_id'].startswith('msg_'))
        deltas = [o['event'] for o in events if o['event']['type'] == 'message_delta']
        self.assertEqual([(d['delta']['stop_reason'], 'output_tokens' in d['usage']) for d in deltas], [('tool_use', True), ('end_turn', True)])
        ids = [o['message']['id'] for o in lines if o['type'] == 'assistant']
        self.assertEqual((ids[0], ids[1] == ids[0], ids[2] != ids[0]), (ids[0], True, True))
        thinking = [o['message']['content'][0] for o in lines if o['type'] == 'assistant'][0]
        self.assertEqual((thinking['type'], thinking['thinking'], bool(thinking['signature'])), ('thinking', '', True))

    def test_thinking_gives_an_assistant_line_without_the_partial_flag_too(self):
        p = self.spawn('turn_text')
        lines = self.turn(p)
        self.assertNotIn('stream_event', [o['type'] for o in lines])
        first = [o for o in lines if o['type'] == 'assistant'][0]['message']['content'][0]
        self.assertEqual((first['type'], first['thinking'], bool(first['signature'])), ('thinking', '', True))

    def test_result_shapes(self):
        p = self.spawn('init_other_model', ['--model', 'haiku'])
        lines = self.turn(p)
        res = lines[-1]
        self.assertIsNone(res['api_error_status'])
        self.assertIsInstance(res['duration_ms'], int)
        self.assertEqual(res['num_turns'], 1)
        self.assertEqual(list(res['modelUsage']), [lines[0]['model']])
        self.assertEqual(list(res['modelUsage']), ['claude-other'])
        p2 = self.spawn('handshake', ['--model', 'haiku'])
        l2 = self.turn(p2)
        self.assertEqual(list(l2[-1]['modelUsage']), ['claude-haiku'])

    def test_without_the_partial_flag_there_are_no_stream_events_and_init_comes_with_every_turn(self):
        p = self.spawn('two_turns')
        one, two = self.turn(p, 'a'), self.turn(p, 'b')
        for lines in (one, two):
            self.assertNotIn('stream_event', [o['type'] for o in lines])
            self.assertEqual([o['subtype'] for o in lines if o['type'] == 'system'], ['init'])
        self.assertEqual([o['message']['content'][0]['text'] for o in one + two if o['type'] == 'assistant'], ['one', 'two'])

    def test_version_and_auth_status_like_the_real_cli(self):
        base = scenarios.seam_argv(scenarios.write_scenario(self.d, 'handshake'), self.log)
        out = subprocess.run(base + ['--version'], capture_output=True, text=True, timeout=10)
        self.assertEqual(out.stdout.strip(), '2.1.336 (Claude Code)')
        out = subprocess.run(base + ['auth', 'status'], capture_output=True, text=True, timeout=10)
        self.assertEqual((out.returncode, json.loads(out.stdout)['loggedIn']), (0, True))
        out = subprocess.run(scenarios.seam_argv(scenarios.write_scenario(self.d, {'logged_in': False, 'turns': [[]]}), self.log) + ['auth', 'status'],
                             capture_output=True, text=True, timeout=10)
        self.assertEqual((out.returncode, json.loads(out.stdout)['loggedIn']), (1, False))

    def test_sigint_in_a_long_turn_gives_the_interrupted_line_and_the_aborted_result_and_exit_zero(self):
        p = self.spawn('long')
        self.send(p)
        while json.loads(p.stdout.readline()).get('type') != 'assistant':
            pass
        p.send_signal(signal.SIGINT)
        user = json.loads(p.stdout.readline())
        self.assertEqual((user['type'], user['message']['role'], user['message']['content']), ('user', 'user', [{'type': 'text', 'text': '[Request interrupted by user]'}]))
        self.assertNotIn('tool_use_id', json.dumps(user['message']))
        self.assertEqual(user['session_id'], scenarios.SID)
        res = json.loads(p.stdout.readline())
        self.assertEqual((res['type'], res['subtype'], res['is_error'], res['terminal_reason']), ('result', 'error_during_execution', True, 'aborted_streaming'))
        self.assertIsNone(res['result'])
        self.assertEqual(self.wait_exit(p, 5), 0)

    def test_sigint_right_after_the_ready_row_exits_quietly(self):
        p = self.spawn('handshake')
        self.wait_ready()
        p.send_signal(signal.SIGINT)
        self.assertEqual(self.wait_exit(p, 5), 0)
        self.assertEqual(p.stderr.read(), '')

    def test_wait_exit_reports_the_stack_of_a_fake_that_does_not_exit(self):
        p = self.spawn({'turns': [[{'op': 'wait'}]]})
        self.wait_ready()
        self.send(p)
        with self.assertRaises(AssertionError) as cm:
            self.wait_exit(p, 0.3)
        self.assertIn('op_wait', str(cm.exception))
        self.assertIn('"kind": "user"', str(cm.exception))
        self.assertIsNotNone(p.poll())

    def test_sigterm_right_after_the_ready_row_exits_143_and_is_logged(self):
        p = self.spawn('handshake')
        self.wait_ready()
        p.send_signal(signal.SIGTERM)
        self.assertEqual(self.wait_exit(p, 5), 143)
        self.assertEqual([r['kind'] for r in self.rows() if r['kind'] == 'term'], ['term'])

    def test_the_lifetime_cap_ends_a_forgotten_process(self):
        p = self.spawn({'cap_s': 1, 'turns': [[{'op': 'wait'}]]})
        self.send(p)
        self.assertEqual(p.wait(8), 97)

    def test_hold_waits_for_the_release_file_next_to_the_log_and_then_ends_the_turn(self):
        p = self.spawn({'turns': [[{'op': 'text', 'chunks': ['a']}, {'op': 'hold'}, {'op': 'text', 'chunks': ['b']}]]})
        self.wait_ready()
        released = []
        def release():
            released.append(time.monotonic())
            open(self.log + '.release', 'w').close()
        timer = threading.Timer(0.6, release)
        self.addCleanup(timer.cancel)
        timer.start()
        out = self.turn(p)
        done = time.monotonic()
        self.assertTrue(released, 'the turn ended before the release file existed')
        self.assertGreaterEqual(done, released[0], 'the result came before the release')
        self.assertEqual(out[-1].get('type'), 'result')
        p.stdin.close()
        self.assertEqual(self.wait_exit(p, 5), 0)

    def test_hold_without_a_release_ends_on_sigint_like_wait(self):
        p = self.spawn({'turns': [[{'op': 'hold'}]]})
        self.wait_ready()
        self.send(p)
        seen = []
        while select.select([p.stdout], [], [], 0.5)[0]:                    # everything the turn prints until it falls quiet
            line = p.stdout.readline()
            if not line:
                break
            seen.append(json.loads(line))
        self.assertIsNone(p.poll())
        self.assertEqual([x for x in seen if x.get('type') == 'result'], [], 'no result before the SIGINT: the hold really holds')
        p.send_signal(signal.SIGINT)
        self.assertEqual(self.wait_exit(p, 5), 0)

    def test_the_default_cap_is_two_minutes(self):
        self.assertEqual(__import__('fake_claude').CAP_S, 120)

    def test_an_orphaned_wait_ends_by_itself(self):
        pid = self.orphan({'turns': [[{'op': 'wait'}]]})
        self.assertTrue(self.gone(pid), 'the fake outlived its parent')

    def test_an_orphan_waiting_for_the_bridge_ends_by_itself(self):
        flags = self.stub_config(hang=True)
        pid = self.orphan('perm_write', flags)
        self.assertTrue(self.gone(pid), 'the fake waits for the bridge forever')

    def test_an_unknown_session_on_resume_prints_the_error_and_exits_before_init(self):
        p = self.spawn('gone', ['--resume', 'abc'])
        self.assertEqual(p.wait(5), 1)
        self.assertEqual(p.stdout.read(), '')
        self.assertIn('No conversation found', p.stderr.read())

    def test_resume_keeps_the_session_id(self):
        p = self.spawn('handshake', ['--resume', 'sess-9'])
        self.assertEqual(self.turn(p)[0]['session_id'], 'sess-9')

    def test_the_log_records_ready_first_then_argv_env_cwd_and_the_user_lines(self):
        p = self.spawn('handshake', ['--model', 'x'])
        self.turn(p, 'ULTRA')
        rows = self.rows()
        self.assertEqual([r['kind'] for r in rows], ['ready', 'argv', 'env', 'path', 'pid', 'cwd', 'user'])
        self.assertEqual(rows[0]['msg'], rows[4]['msg'])
        self.assertEqual(rows[1]['msg'], BASE + ['--model', 'x'])
        self.assertIn('ULTRA', rows[6]['msg'])

    # ---------- шум, як у справжнього ----------

    def kinds(self, lines):
        return [(o['type'], o.get('subtype')) for o in lines]

    def test_noise_is_off_by_default(self):
        p = self.spawn('turn_text')
        types = {o['type'] for o in self.turn(p)}
        self.assertEqual(types, {'system', 'assistant', 'user', 'result'})

    def test_noise_replays_the_recorded_order(self):
        sc = {'noise': True, 'turns': [[{'op': 'thinking', 'text': 'hmm'}, {'op': 'text', 'chunks': ['hi']}], [{'op': 'text', 'chunks': ['two']}]]}
        p = self.spawn(sc)
        lines = self.turn(p)
        # хвостовий task_summary приходить ПІСЛЯ result: читаємо ще один рядок
        guard = threading.Timer(5, p.kill)                 # рядок, що не прийшов, не повісить тест
        guard.start()
        try:
            lines.append(json.loads(p.stdout.readline()))
        finally:
            guard.cancel()
        self.assertEqual(self.kinds(lines), [
            ('system', 'hook_started'), ('system', 'hook_started'), ('system', 'hook_response'), ('system', 'hook_response'), ('system', 'ui_log'),
            ('system', 'init'), ('system', 'status'), ('system', 'thinking_tokens'), ('assistant', None), ('assistant', None),
            ('rate_limit_event', None), ('system', 'task_summary'), ('system', 'post_turn_summary'), ('result', 'success'), ('system', 'task_summary')])
        self.assertIsNone(lines[-1]['detail'])
        self.assertEqual(lines[6]['status'], 'requesting')
        rl = lines[10]
        self.assertEqual(sorted(rl), ['rate_limit_info', 'session_id', 'type', 'uuid', 'written_at'])
        self.assertEqual(sorted(rl['rate_limit_info']), ['isUsingOverage', 'overageDisabledReason', 'overageStatus', 'rateLimitType', 'resetsAt', 'status', 'unifiedWindows'])
        second = self.turn(p, 'again')
        self.assertEqual(self.kinds(second)[:2], [('system', 'init'), ('system', 'status')])      # хуки лише до першого init

    def test_noise_without_hooks_has_no_hook_response(self):
        p = self.spawn({'noise': True, 'turns': [[{'op': 'text', 'chunks': ['hi']}]]}, ['--settings', '{"disableAllHooks":true}'])
        kinds = self.kinds(self.turn(p))
        self.assertNotIn(('system', 'hook_response'), kinds)
        self.assertEqual(kinds.count(('system', 'hook_started')), 2)

    def test_the_rate_op_carries_the_full_real_field_set(self):
        p = self.spawn('limit_error')
        lines = self.turn(p)
        rl = [o for o in lines if o['type'] == 'rate_limit_event'][0]
        self.assertEqual(rl['rate_limit_info']['status'], 'rejected')
        self.assertEqual(sorted(rl['rate_limit_info']['unifiedWindows']), ['five_hour', 'seven_day'])
        self.assertTrue(rl['uuid'] and rl['session_id'])

    # ---------- міст: контракт відповіді ----------

    def tool_results(self, lines):
        return [b for o in lines if o['type'] == 'user' and isinstance(o['message']['content'], list) for b in o['message']['content'] if b.get('type') == 'tool_result']

    def run_bridge(self, scenario, body):
        p = self.spawn(scenario, self.stub_config(body))
        lines = self.turn(p)
        p.stdin.close()
        self.assertEqual(p.wait(10), 0)
        return lines

    def test_a_good_allow_goes_through(self):
        lines = self.run_bridge('perm_write', {'behavior': 'allow', 'updatedInput': {'file_path': 'a'}})
        self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [None])
        self.assertNotIn('bridge-bad', [r['kind'] for r in self.rows()])

    def test_allow_without_updated_input_is_a_tool_error(self):
        for body in ({'behavior': 'allow'}, {'behavior': 'allow', 'updatedInput': ['x']}, {'behavior': 'allow', 'updatedInput': None}):
            os.remove(self.log) if os.path.exists(self.log) else None
            lines = self.run_bridge('perm_write', body)
            self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [True], body)
            self.assertIn('bridge-bad', [r['kind'] for r in self.rows()], body)

    def test_a_bridge_that_ignores_eof_is_logged_and_killed(self):
        p = self.spawn('perm_write', self.stub_config({'behavior': 'allow', 'updatedInput': {'file_path': 'a'}}, noeof=True))
        self.turn(p)
        p.stdin.close()
        self.assertEqual(p.wait(15), 0)
        rows = [r for r in self.rows() if r['kind'] == 'bridge-no-eof']
        self.assertEqual(len(rows), 1)
        self.assertTrue(self.gone(rows[0]['msg'], 3), 'the stuck bridge was left alive')

    def test_a_bridge_that_exits_on_eof_is_not_logged(self):
        self.run_bridge('perm_write', {'behavior': 'allow', 'updatedInput': {'file_path': 'a'}})
        self.assertNotIn('bridge-no-eof', [r['kind'] for r in self.rows()])

    def test_a_deny_stays_a_deny(self):
        lines = self.run_bridge('perm_write', {'behavior': 'deny', 'message': 'no'})
        self.assertEqual([(r.get('is_error'), r['content']) for r in self.tool_results(lines)], [(True, 'no')])
        self.assertNotIn('bridge-bad', [r['kind'] for r in self.rows()])

    def test_an_answer_needs_questions_and_answers(self):
        good = {'behavior': 'allow', 'updatedInput': {'questions': scenarios.QUESTIONS, 'answers': {'Which style?': 'accent'}}}
        lines = self.run_bridge('ask', good)
        self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [None])
        for bad in ({'behavior': 'allow', 'updatedInput': {'questions': scenarios.QUESTIONS}},
                    {'behavior': 'allow', 'updatedInput': {'answers': {}}},
                    {'behavior': 'allow', 'updatedInput': {'questions': scenarios.QUESTIONS, 'answers': ['x']}}):
            os.remove(self.log)
            lines = self.run_bridge('ask', bad)
            self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [True], bad)
            self.assertIn('bridge-bad', [r['kind'] for r in self.rows()], bad)

    def test_a_wrong_permission_prompt_tool_exits_one_before_the_bridge_starts(self):
        cfg = self.stub_config({'behavior': 'allow', 'updatedInput': {}})
        p = self.spawn('perm_write', cfg[:2] + ['--permission-prompt-tool', 'mcp__other__approve'])
        self.send(p)
        self.assertEqual(p.wait(10), 1)
        self.assertIn('--permission-prompt-tool', p.stderr.read())
        self.assertNotIn('perm-tool', [r['kind'] for r in self.rows()])

    # ---------- вхід і прапори ----------

    def test_blank_lines_are_skipped_and_are_not_a_turn(self):
        p = self.spawn('two_turns')
        p.stdin.write('\n   \n')
        p.stdin.flush()
        first = self.turn(p, 'a')
        self.assertEqual([o['message']['content'][0]['text'] for o in first if o['type'] == 'assistant'], ['one'])
        self.assertEqual([r['kind'] for r in self.rows()].count('user'), 1)

    def test_a_line_of_the_wrong_shape_exits_one(self):
        for bad in ('not json', '[1]', json.dumps({'type': 'control_request'}), json.dumps({'type': 'user', 'message': 'hi'}),
                    json.dumps({'type': 'user', 'message': {'role': 'assistant', 'content': 'x'}})):
            os.path.exists(self.log) and os.remove(self.log)
            p = self.spawn('handshake')
            p.stdin.write(bad + '\n')
            p.stdin.flush()
            self.assertEqual(p.wait(5), 1, bad)
            self.assertEqual(p.stdout.read(), '', bad)
            self.assertIn('input', p.stderr.read(), bad)
            self.assertIn('bad-input', [r['kind'] for r in self.rows()], bad)

    def test_the_print_flag_is_required(self):
        p = self.spawn('handshake', [f for f in BASE if f != '-p'], base=False)
        self.assertEqual(p.wait(5), 1)
        self.assertIn('-p', p.stderr.read())
        self.assertEqual(p.stdout.read(), '')

    def test_a_missing_stream_flag_exits_one(self):
        for gone in ('--input-format', '--output-format'):
            flags = list(BASE)
            i = flags.index(gone)
            del flags[i:i + 2]
            p = self.spawn('handshake', flags, base=False)
            self.assertEqual(p.wait(5), 1, gone)
            self.assertIn(gone, p.stderr.read())
            self.assertEqual(p.stdout.read(), '')
        p = self.spawn('handshake', [f for f in BASE if f != '--verbose'], base=False)
        self.assertEqual(p.wait(5), 1)
        self.assertIn('--verbose', p.stderr.read())

    def test_only_the_known_permission_modes_start(self):
        for mode in ('manual', 'acceptEdits', 'plan', 'auto', 'default'):
            p = self.spawn('handshake', ['--permission-mode', mode])
            self.assertEqual(self.turn(p)[-1]['type'], 'result', mode)
            p.stdin.close()
            self.assertEqual(p.wait(5), 0, mode)
        for mode in ('bypassPermissions', 'dontAsk', ''):
            p = self.spawn('handshake', ['--permission-mode', mode])
            self.assertEqual(p.wait(5), 1, mode)
            self.assertIn('--permission-mode', p.stderr.read())


if __name__ == '__main__':
    unittest.main()
