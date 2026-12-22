"""`ops/claude_contract.py` проти ПІДРОБНОГО `claude`: сам скрипт справний і без прапорця нічого не запускає. Справжній `claude` тут не стартує ніколи."""
import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'ops'))
sys.path.insert(0, os.path.join(ROOT, 'tests', 'fixtures', 'claude'))
import claude_contract as cc  # noqa: E402
import scenarios  # noqa: E402


class Contract(unittest.TestCase):
    def fake(self, name):
        d = tempfile.mkdtemp(prefix='contract-')
        self.addCleanup(shutil.rmtree, d, True)
        self.log = os.path.join(d, 'fake.log')
        return json.dumps(scenarios.seam_argv(scenarios.write_scenario(d, name), self.log))

    def go(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = cc.main(list(args))
        return code, out.getvalue()

    def test_without_the_flag_nothing_starts(self):
        with mock.patch.object(cc.subprocess, 'Popen', side_effect=AssertionError('started')):
            code, out = self.go()
        self.assertEqual(code, 2)
        self.assertIn('--run', out)
        for said in ('plan', '8 short turns', 'hooks', 'MCP servers', 'transcripts', '~/.claude'):
            self.assertIn(said, ' '.join(out.split()), 'довідка каже, чим саме скрипт користується')

    def test_claude_gets_the_environment_of_the_canvas_not_of_the_caller(self):
        had = {'ANTHROPIC_API_KEY': 'sk-caller', 'ANTHROPIC_BASE_URL': 'http://elsewhere', 'CLAUDE_CODE_ENTRYPOINT': 'x'}
        with mock.patch.dict(os.environ, had), mock.patch.object(cc.subprocess, 'Popen', wraps=cc.subprocess.Popen) as popen:
            code, out = self.go('--run', '--claude-argv', self.fake('mention_ok'))
        self.assertEqual(code, 0, out)
        envs = [c.kwargs['env'] for c in popen.call_args_list]
        self.assertEqual(len(envs), 4)
        for env in envs:
            self.assertEqual([k for k in had if k in env], [], 'ключ із оточення був би рахунком')
        self.assertEqual([e.get('CLAUDE_CODE_DISABLE_FILE_MENTIONS') for e in envs], ['1', '1', None, None], 'контроль і перевірка екранування — без запобіжника')

    NAME = 'an escaped @ in a pin does not attach the file'

    def test_an_escaped_mention_is_checked_beside_a_control_that_shows_the_file(self):
        code, out = self.go('--run', '--claude-argv', self.fake('mention_ok'))
        self.assertEqual(code, 0, out)
        self.assertIn('ok   ' + self.NAME, out)
        with open(self.log, encoding='utf-8') as f:
            rows = [json.loads(ln) for ln in f]
        sent = [json.loads(r['msg'])['message']['content'] for r in rows if r['kind'] == 'user']
        self.assertEqual(len(sent), 8)
        words = 'see @' + cc.MARKER_FILE + ' now'
        control, escaped = ([b['text'] for b in m] for m in sent[-2:])
        self.assertTrue(any(words in t for t in control), control)
        self.assertTrue(any(words.replace('@', '\\u0040') in t for t in escaped), escaped)
        self.assertFalse(any('@' in t for t in escaped), escaped)
        flags = [r['msg'] for r in rows if r['kind'] == 'argv']
        self.assertEqual(flags[-2], flags[-1], 'контроль — у тому самому режимі')
        self.assertFalse(cc.kept_out([{'type': 'result', 'is_error': False, 'result': 'here: tok123'}], 'tok123'))
        self.assertTrue(cc.kept_out([{'type': 'result', 'is_error': False, 'result': 'OK'}], 'tok123'))

    def test_a_broken_escape_is_a_failure(self):
        code, out = self.go('--run', '--claude-argv', self.fake('mention_leaks'))
        self.assertEqual(code, 1, out)
        self.assertIn('FAIL ' + self.NAME, out)

    def test_a_control_that_shows_nothing_leaves_the_check_inconclusive(self):
        code, out = self.go('--run', '--claude-argv', self.fake('handshake'))
        self.assertEqual(code, 3, out)
        self.assertIn('???? ' + self.NAME + ': inconclusive', out)
        self.assertNotIn('ok   ' + self.NAME, out)
        self.assertIn('0 failed, 1 inconclusive', out)

    def test_the_documented_behaviour_passes(self):
        code, out = self.go('--run', '--claude-argv', self.fake('mention_ok'))
        self.assertEqual(code, 0, out)
        self.assertIn('0 failed', out)
        with open(self.log, encoding='utf-8') as f:
            rows = [json.loads(ln) for ln in f]
        sent = [json.loads(r['msg'])['message']['content'] for r in rows if r['kind'] == 'user']
        self.assertEqual(sent[1:3], ['/context', '/compact'], 'команди йдуть рядком')

    def test_a_list_of_blocks_that_starts_with_a_slash_is_reported_as_a_fact(self):
        code, out = self.go('--run', '--claude-argv', self.fake('mention_ok'))
        self.assertEqual(code, 0, out)
        self.assertIn('note a list of blocks whose text starts with "/" ran as a command', out)
        self.assertFalse(cc.ran_as_command([{'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': 'Sure, about /context'}]}}, {'type': 'result', 'result': 'ok'}]))

    def test_nothing_to_compact_is_an_answer_not_a_failure(self):
        code, out = self.go('--run', '--claude-argv', self.fake('compact_nothing'))
        self.assertEqual(code, 0, out)

    def test_a_broken_contract_is_named(self):
        self.assertFalse(cc.compacted([{'type': 'result', 'result': ''}]))
        self.assertFalse(cc.compacted([{'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {}}]))
        self.assertEqual(cc.missing({'session_id': 1}, cc.INIT_KEYS)[0], 'model')
        self.assertFalse(cc.answered([{'type': 'result', 'is_error': True}]))


if __name__ == '__main__':
    unittest.main()
