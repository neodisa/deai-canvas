"""Фальшивий `claude` (`tests/fixtures/claude/`): сценарії вичищені від особистого, а сам він грає записані в спайку форми stream-json."""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import scenarios  # noqa: E402

FAKE_DIR = os.path.join(HERE, 'fixtures', 'claude')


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


class Run(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        self.log = os.path.join(self.d, 'fake.log')

    def spawn(self, scenario, flags=()):
        argv = scenarios.seam_argv(scenarios.write_scenario(self.d, scenario), self.log) + list(flags)
        p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=self.d, text=True, bufsize=1)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        return p

    def turn(self, p, text='go'):
        p.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': text}}) + '\n')
        p.stdin.flush()
        out = []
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

    def test_the_shapes_of_a_plain_turn(self):
        p = self.spawn('turn_text', ['-p', '--include-partial-messages', '--model', 'haiku', '--permission-mode', 'manual'])
        lines = self.turn(p)
        self.assertEqual([(o['type'], o.get('subtype')) for o in lines if o['type'] != 'stream_event'],
                         [('system', 'init'), ('assistant', None), ('user', None), ('assistant', None), ('result', 'success')])
        init = lines[0]
        self.assertEqual((init['model'], init['permissionMode'], init['session_id'], init['claude_code_version']), ('claude-haiku', 'default', scenarios.SID, '2.1.336'))
        deltas = [o['event']['delta'] for o in lines if o['type'] == 'stream_event']
        self.assertEqual([d['type'] for d in deltas], ['thinking_delta', 'text_delta', 'text_delta'])
        result = lines[-1]
        self.assertEqual((result['is_error'], result['terminal_reason'], result['stop_reason']), (False, 'completed', 'end_turn'))
        p.stdin.close()
        self.assertEqual(p.wait(5), 0)

    def test_without_the_partial_flag_there_are_no_stream_events_and_init_comes_with_every_turn(self):
        p = self.spawn('two_turns', ['-p'])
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

    def test_sigint_in_a_long_turn_gives_the_aborted_result_and_exit_zero(self):
        p = self.spawn('long', ['-p'])
        p.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': 'go'}}) + '\n')
        p.stdin.flush()
        while json.loads(p.stdout.readline()).get('type') != 'assistant':
            pass
        p.send_signal(signal.SIGINT)
        res = json.loads(p.stdout.readline())
        self.assertEqual((res['type'], res['subtype'], res['is_error'], res['terminal_reason']), ('result', 'error_during_execution', True, 'aborted_streaming'))
        self.assertEqual(p.wait(5), 0)

    def test_sigint_while_idle_exits_quietly(self):
        p = self.spawn('handshake', ['-p'])
        time.sleep(0.3)
        p.send_signal(signal.SIGINT)
        self.assertEqual(p.wait(5), 0)

    def test_an_unknown_session_on_resume_prints_the_error_and_exits_before_init(self):
        p = self.spawn('gone', ['-p', '--resume', 'abc'])
        self.assertEqual(p.wait(5), 1)
        self.assertEqual(p.stdout.read(), '')
        self.assertIn('No conversation found', p.stderr.read())

    def test_resume_keeps_the_session_id(self):
        p = self.spawn('handshake', ['-p', '--resume', 'sess-9'])
        self.assertEqual(self.turn(p)[0]['session_id'], 'sess-9')

    def test_the_log_records_argv_env_cwd_and_the_user_lines(self):
        p = self.spawn('handshake', ['-p', '--model', 'x'])
        self.turn(p, 'ULTRA')
        rows = [json.loads(x) for x in open(self.log)]
        self.assertEqual([r['kind'] for r in rows], ['argv', 'env', 'path', 'pid', 'cwd', 'user'])
        self.assertEqual(rows[0]['msg'], ['-p', '--model', 'x'])
        self.assertIn('ULTRA', rows[5]['msg'])


if __name__ == '__main__':
    unittest.main()
