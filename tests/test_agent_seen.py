"""«Відтоді, як ти дивився» (`app/agent_seen.py`, план А підключення агентів): мітки тем, які сесія агента вже бачила."""
import json
import os
import shutil
import stat
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_seen  # noqa: E402

T1 = {'AGENTS.md': 'aaaaaaaa', 'flow': '11111111', 'hooks': '22222222'}


class Clock:
    def __init__(self):
        self.t = 2_000_000_000

    def __call__(self):
        return self.t


class SeenCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='agent-seen-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.home = os.path.join(self.tmp, 'deai')
        self.clock = Clock()
        self.s = agent_seen.Seen(self.home, clock=self.clock)

    def doc(self):
        with open(self.s.path, encoding='utf-8') as f:
            return json.load(f)

    def test_hash_ignores_crlf(self):
        self.assertEqual(agent_seen.text_hash('a\r\nb'), agent_seen.text_hash('a\nb'))
        self.assertRegex(agent_seen.text_hash('x'), r'^[0-9a-f]{8}$')

    def test_unknown_session_is_stored_silently(self):
        self.assertIsNone(self.s.compare('claude:s1', T1, '0.43.0'))
        self.assertEqual(self.doc()['sessions']['claude:s1']['topics'], T1)

    def test_known_session_hears_each_change_once(self):
        self.s.compare('claude:s1', T1, '0.43.0')
        self.assertEqual(self.s.compare('claude:s1', T1, '0.43.0'), [])
        t2 = dict(T1, flow='33333333', mcp='44444444')
        self.assertEqual(self.s.compare('claude:s1', t2, '0.43.0'), ['flow', 'mcp'])
        self.assertEqual(self.s.compare('claude:s1', t2, '0.43.0'), [])

    def test_sessions_are_separate(self):
        self.s.compare('claude:s1', T1, '0.43.0')
        self.assertIsNone(self.s.compare('codex:s1', dict(T1, flow='x'), '0.43.0'))

    def test_writes_only_on_change(self):
        self.s.compare('claude:s1', T1, '0.43.0')
        with mock.patch.object(agent_seen, 'atomic_write_json') as w:
            self.s.compare('claude:s1', T1, '0.43.0')
        w.assert_not_called()

    def test_file_and_folder_are_private(self):
        self.s.compare('claude:s1', T1, '0.43.0')
        self.assertEqual(stat.S_IMODE(os.stat(self.s.path).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(self.home).st_mode), 0o700)

    def test_an_open_file_becomes_private(self):
        os.makedirs(self.home, exist_ok=True)
        with open(self.s.path, 'w', encoding='utf-8') as fh:
            fh.write('{}')
        os.chmod(self.s.path, 0o644)                # атомарний запис копіює режим старого файла: 0600 ставить лише chmod
        self.s.compare('claude:s1', T1, '0.43.0')
        self.assertEqual(stat.S_IMODE(os.stat(self.s.path).st_mode), 0o600)

    def test_bad_keys_are_not_stored(self):
        for key in ('Claude:s1', 'claude:', 'claude:' + 'x' * 129, 'claude:a b', 5, None):
            with self.subTest(key=key):
                self.assertIsNone(self.s.compare(key, T1, '0.43.0'))
        self.assertFalse(os.path.exists(self.s.path))

    def test_broken_file_reads_as_empty(self):
        os.makedirs(self.home)
        for raw in ('{', '[]', '{"version": 2, "sessions": {"claude:s1": {}}}', '{"version": 1, "sessions": []}'):
            with self.subTest(raw=raw):
                with open(self.s.path, 'w', encoding='utf-8') as f:
                    f.write(raw)
                self.assertIsNone(self.s.compare('claude:s1', T1, '0.43.0'))
                os.remove(self.s.path)

    def test_old_and_extra_sessions_are_dropped(self):
        self.s.compare('claude:old', T1, '0.43.0')
        self.clock.t += agent_seen.MAX_AGE_S + 1
        for i in range(agent_seen.MAX_SESSIONS + 3):
            self.clock.t += 1
            self.s.compare(f'claude:s{i}', T1, '0.43.0')
        sessions = self.doc()['sessions']
        self.assertEqual(len(sessions), agent_seen.MAX_SESSIONS)
        self.assertNotIn('claude:old', sessions)
        self.assertNotIn('claude:s0', sessions)
        self.assertIn(f'claude:s{agent_seen.MAX_SESSIONS + 2}', sessions)

    def test_no_write_where_writes_are_not_allowed(self):
        with mock.patch.object(agent_seen.isolation, 'writes_allowed', return_value=False):
            self.assertIsNone(self.s.compare('claude:s1', T1, '0.43.0'))
        self.assertFalse(os.path.exists(self.s.path))


if __name__ == '__main__':
    unittest.main()
