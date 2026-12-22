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

    def test_the_documented_behaviour_passes(self):
        code, out = self.go('--run', '--claude-argv', self.fake('handshake'))
        self.assertEqual(code, 0, out)
        self.assertIn('0 failed', out)
        with open(self.log, encoding='utf-8') as f:
            rows = [json.loads(ln) for ln in f]
        sent = [json.loads(r['msg'])['message']['content'] for r in rows if r['kind'] == 'user']
        self.assertEqual(sent[1:3], ['/context', '/compact'], 'команди йдуть рядком')

    def test_a_list_of_blocks_that_starts_with_a_slash_is_reported_as_a_fact(self):
        code, out = self.go('--run', '--claude-argv', self.fake('handshake'))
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
