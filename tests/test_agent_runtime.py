"""Середовище режиму агента (`app/agent_runtime.py`): `claude`, версія, вхід — без мережі й без справжніх програм."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_runtime as rt  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.calls = []
        self.version = '2.1.336 (Claude Code)\n'
        self.auth = (0, json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'ACCOUNT-MARKER', 'orgName': 'Org'}), '')

    def fake_run(self, argv, timeout, env=None, cwd=None):
        self.calls.append((argv, env))
        if argv[1:] == ['--version']:
            return 0, self.version, ''
        if argv[1:] == ['auth', 'status']:
            return self.auth
        return None, '', ''

    def runtime(self, **kw):
        args = dict(run=self.fake_run, environ={'PATH': '/usr/bin', 'ANTHROPIC_API_KEY': 'k', 'HOME': self.tmp}, which=lambda n: '/c/claude',
                    claude_candidates=(), login_shell_cmd=lambda n: '')
        args.update(kw)
        return rt.Runtime(**args)


class Pieces(unittest.TestCase):
    def test_parse_version_and_warning(self):
        self.assertEqual(rt.parse_version('2.1.336 (Claude Code)\n'), (2, 1, 336))
        for bad in ('', 'garbage', None, 'v2'):
            self.assertIsNone(rt.parse_version(bad), bad)
        self.assertIsNone(rt.version_warning((2, 1, 336)))
        self.assertEqual(rt.version_warning((2, 1, 337)), 'newer')
        self.assertEqual(rt.version_warning((2, 2, 0)), 'newer')
        self.assertEqual(rt.version_warning((3, 0, 0)), 'newer')
        self.assertEqual(rt.version_warning((2, 1, 335)), 'older')
        self.assertEqual(rt.version_warning((2, 0, 999)), 'older')
        self.assertEqual(rt.TESTED_VERSION, '2.1.336')

    def test_parse_auth_reads_only_two_fields(self):
        self.assertEqual(rt.parse_auth(json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'ACCOUNT-MARKER-2'})), {'state': 'logged-in', 'method': 'claude.ai'})
        self.assertEqual(rt.parse_auth('{"loggedIn": false}'), {'state': 'logged-out', 'method': None})
        self.assertEqual(rt.parse_auth('nope')['state'], 'unknown')
        self.assertEqual(rt.parse_auth('{"loggedIn": "yes"}')['state'], 'unknown')
        self.assertIsNone(rt.parse_auth(json.dumps({'loggedIn': True, 'authMethod': 'x' * 50}))['method'])


class Snapshot(Base):
    def test_ready_with_the_tested_version_and_no_account_data(self):
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready'], snap['auth']), ('ready', True, {'state': 'logged-in', 'method': 'claude.ai'}))
        self.assertEqual(snap['claude'], {'found': True, 'path': '/c/claude', 'version': '2.1.336', 'tested': '2.1.336'})
        self.assertNotIn('warning', snap)
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(snap))
        self.assertNotIn('Org', json.dumps(snap))

    def test_a_newer_version_is_a_warning_and_never_a_block(self):
        self.version = '2.9.0 (Claude Code)'
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready'], snap['warning']), ('ready', True, 'newer'))
        self.version = '2.0.1 (Claude Code)'
        snap = self.runtime().snapshot(fresh=True)
        self.assertEqual((snap['ready'], snap['warning']), (True, 'older'))

    def test_states(self):
        self.assertEqual(self.runtime(which=lambda n: None).snapshot()['state'], 'no-claude')
        self.assertFalse(self.runtime(which=lambda n: None).snapshot()['ready'])
        self.auth = (1, json.dumps({'loggedIn': False}), '')
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready']), ('not-logged-in', False))
        self.auth = (1, '', '')                                     # без JSON, код 1: розлогінений
        self.assertEqual(self.runtime().snapshot()['state'], 'not-logged-in')
        self.auth = (0, 'garbage', '')                              # невідомо: вважаємо готовим, помилку покаже сам хід
        self.assertEqual(self.runtime().snapshot()['state'], 'ready')
        self.version = 'garbage'
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready']), ('error', False))
        self.assertNotIn('warning', snap)

    def test_the_probes_run_in_the_clean_env_with_the_claude_dir_first_on_path(self):
        self.runtime().snapshot()
        probes = [c for c in self.calls if c[0][0] == '/c/claude']
        self.assertEqual([c[0][1:] for c in probes], [['--version'], ['auth', 'status']])
        for argv, env in probes:
            self.assertIsNotNone(env, argv)
            self.assertFalse([k for k in env if k.startswith('ANTHROPIC_')], argv)
            self.assertEqual((env['HOME'], env['PATH'].split(':')[0]), (self.tmp, '/c'))

    def test_on_windows_nothing_runs_and_the_reason_is_the_platform(self):
        with mock.patch.object(rt.sys, 'platform', 'win32'):
            snap = self.runtime().snapshot()
            fresh = self.runtime(environ={rt.TEST_CMD_ENV: '["x"]'}).snapshot(fresh=True)
        for s in (snap, fresh):
            self.assertEqual((s['state'], s['ready'], s['reason'], s['claude']['found']), ('error', False, 'platform', False))
        self.assertEqual(self.calls, [])
        self.assertNotIn('reason', self.runtime().snapshot())

    def test_probe_is_cached_for_a_minute(self):
        t = [0]
        r = self.runtime(clock=lambda: t[0])
        r.snapshot()
        n = len(self.calls)
        t[0] = 30
        r.snapshot()
        self.assertEqual(len(self.calls), n)
        t[0] = 61
        r.snapshot()
        self.assertGreater(len(self.calls), n)

    def test_fresh_looks_again_and_so_does_the_claude_lookup(self):
        t, seen = [0], []

        def which(name):
            seen.append(name)
            return '/c/claude'
        r = self.runtime(clock=lambda: t[0], which=which)
        r.snapshot()
        r.find_claude()
        r.launch_argv()
        self.assertEqual(len(seen), 1, 'пошук `claude` живе стільки, скільки знімок')
        n = len(self.calls)
        r.snapshot(fresh=True)
        self.assertEqual(len(seen), 2)
        self.assertGreater(len(self.calls), n)
        t[0] = 100
        r.find_claude()
        self.assertEqual(len(seen), 3)

    def test_claude_lookup_order_path_then_usual_places_then_a_login_shell(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        c = os.path.join(d, 'claude')
        open(c, 'w').write('#!/bin/sh\n')
        os.chmod(c, 0o755)
        self.assertEqual(self.runtime(which=lambda n: None, claude_candidates=('/nonexistent/claude', c)).find_claude(), c)
        sh = []
        r = self.runtime(which=lambda n: None, login_shell_cmd=lambda n: sh.append(n) or c)
        self.assertEqual((r.find_claude(), sh), (c, ['claude']))
        old = os.getcwd()
        os.chdir(d)                                                  # тут `claude` існує й виконуваний: відносний шлях спрацював би, якби його не відсікали
        self.addCleanup(os.chdir, old)
        self.assertIsNone(self.runtime(which=lambda n: None, login_shell_cmd=lambda n: 'claude').find_claude())
        self.assertIsNone(self.runtime(which=lambda n: None, login_shell_cmd=lambda n: '/nonexistent/claude').find_claude())

    def test_the_login_shell_is_asked_the_right_question_with_a_15_second_limit(self):
        seen = []
        r = rt.Runtime(run=lambda argv, timeout, env=None, cwd=None: (seen.append((argv, timeout)), (0, 'noise\n/x/claude\n', ''))[1], environ={})
        self.assertEqual(r._login_shell('claude'), '/x/claude')
        self.assertEqual(seen, [(['zsh', '-lic', 'command -v claude'], 15)])

    def test_launch_argv_and_claude_path(self):
        r = self.runtime()
        self.assertEqual((r.launch_argv(), r.claude_path()), (['/c/claude'], '/c/claude'))
        self.assertIsNone(self.runtime(which=lambda n: None).launch_argv())

    def test_the_busy_sensor_is_kept_for_the_hub_wiring(self):
        self.assertEqual(self.runtime().busy(), 0)
        self.assertEqual(self.runtime(busy=lambda: 2).busy(), 2)

    def test_a_slow_probe_does_not_hold_the_lock(self):
        r = self.runtime()
        held = []
        real = r._probe

        def probe(fresh=False):
            held.append(r._lock.locked())
            return real(fresh)
        r._probe = probe
        r.snapshot()
        self.assertEqual(held, [False])


class Seam(Base):
    FAKE = json.dumps(['python3', '/x/fake.py', 's.json', '--'])

    def test_the_seam_replaces_claude_only_in_an_isolated_run(self):
        env = {'PATH': '/usr/bin', rt.TEST_CMD_ENV: self.FAKE}
        r = self.runtime(environ=env)
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            self.assertEqual(r.launch_argv(), ['python3', '/x/fake.py', 's.json', '--'])
            snap = r.snapshot()
            self.assertEqual((snap['state'], snap['ready'], snap['claude']['tested']), ('ready', True, '2.1.336'))
            self.assertIsNone(r.claude_path())
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '', 'DC_TASKS_FILE': ''}):
            self.assertEqual(r.launch_argv(), ['/c/claude'], 'поза ізольованим прогоном змінна не діє')
        self.assertEqual(self.calls, [])
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            for bad in ('not json', '[]', '[1]', '"x"', '{}'):
                self.assertEqual(self.runtime(environ={rt.TEST_CMD_ENV: bad}).launch_argv(), ['/c/claude'], bad)


if __name__ == '__main__':
    unittest.main()
