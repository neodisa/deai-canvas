"""Середовище режиму агента (`app/agent_runtime.py`): `claude`, версія, вхід — без мережі й без справжніх програм."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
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
        os.makedirs(os.path.join(self.tmp, 'bin'))
        self.claude = os.path.join(self.tmp, 'bin', 'claude')
        open(self.claude, 'w').write('#!/bin/sh\n')
        os.chmod(self.claude, 0o755)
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
        args = dict(run=self.fake_run, environ={'PATH': '/usr/bin', 'ANTHROPIC_API_KEY': 'k', 'HOME': self.tmp}, which=lambda n, path=None: self.claude,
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
        self.assertEqual(snap['claude'], {'found': True, 'path': self.claude, 'version': '2.1.336', 'tested': '2.1.336'})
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
        self.assertEqual(self.runtime(which=lambda n, path=None: None).snapshot()['state'], 'no-claude')
        self.assertFalse(self.runtime(which=lambda n, path=None: None).snapshot()['ready'])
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
        probes = [c for c in self.calls if c[0][0] == self.claude]
        self.assertEqual([c[0][1:] for c in probes], [['--version'], ['auth', 'status']])
        for argv, env in probes:
            self.assertIsNotNone(env, argv)
            self.assertFalse([k for k in env if k.startswith('ANTHROPIC_')], argv)
            self.assertEqual((env['HOME'], env['PATH'].split(':')[0]), (self.tmp, os.path.dirname(self.claude)))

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

        def which(name, path=None):
            seen.append(name)
            return self.claude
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
        self.assertEqual(self.runtime(which=lambda n, path=None: None, claude_candidates=('/nonexistent/claude', c)).find_claude(), c)
        sh = []
        r = self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: sh.append(n) or c)
        self.assertEqual((r.find_claude(), sh), (c, ['claude']))
        old = os.getcwd()
        os.chdir(d)                                                  # тут `claude` існує й виконуваний: відносний шлях спрацював би, якби його не відсікали
        self.addCleanup(os.chdir, old)
        self.assertIsNone(self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: 'claude').find_claude())
        self.assertIsNone(self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: '/nonexistent/claude').find_claude())
        self.assertIsNone(self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: d).find_claude(), 'каталог має X_OK, але не файл')

    def test_the_login_shell_is_asked_the_right_question_with_a_15_second_limit(self):
        seen = []
        r = rt.Runtime(run=lambda argv, timeout, env=None, cwd=None: (seen.append((argv, timeout)), (0, 'noise\n/x/claude\n', ''))[1], environ={})
        self.assertEqual(r._login_shell('claude'), '/x/claude')
        self.assertEqual(seen, [(['zsh', '-lic', 'command -v claude'], 15)])

    def test_launch_argv_and_claude_path(self):
        r = self.runtime()
        self.assertEqual((r.launch_argv(), r.claude_path()), ([self.claude], self.claude))
        self.assertIsNone(self.runtime(which=lambda n, path=None: None).launch_argv())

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

    def test_a_failed_auth_probe_keeps_ready_with_auth_unknown(self):
        # свідомо: не змогли спитати про вхід — це не «розлогінений»; хід покаже власну помилку `claude`, а `auth.state` лишається 'unknown' (інтерфейс показує як є)
        self.auth = (None, '', '')
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready'], snap['auth']), ('ready', True, {'state': 'unknown', 'method': None}))

    def test_the_snapshot_hands_out_copies_not_the_cache(self):
        r = self.runtime()
        s = r.snapshot()
        s['auth']['state'] = 'hacked'
        s['claude']['path'] = 'hacked'
        again = r.snapshot()
        self.assertEqual(again['auth']['state'], 'logged-in')
        self.assertEqual(again['claude']['path'], self.claude)

    def test_which_gets_the_injected_path_not_the_real_one(self):
        seen = []

        def which(name, path=None):
            seen.append(path)
            return self.claude
        self.runtime(environ={'PATH': '/injected/bin', 'HOME': self.tmp}, which=which).find_claude()
        self.assertEqual(seen, ['/injected/bin'])

    def test_a_relative_or_non_file_which_hit_is_never_run(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        c = os.path.join(d, 'claude')
        open(c, 'w').write('#!/bin/sh\n')
        os.chmod(c, 0o755)
        old = os.getcwd()
        os.chdir(d)                                                  # у cwd є виконуваний `claude`: відносний збіг (`.` у PATH) спрацював би
        self.addCleanup(os.chdir, old)
        for hit in ('claude', './claude'):
            r = self.runtime(which=lambda n, path=None, h=hit: h)
            self.assertIsNone(r.find_claude(), hit)
            self.assertEqual(self.calls, [])
        self.assertIsNone(self.runtime(which=lambda n, path=None: d).find_claude(), 'каталог має X_OK, але не файл')
        self.assertEqual(self.runtime(which=lambda n, path=None: 'claude', claude_candidates=(c,)).find_claude(), c, 'далі йдуть звичні місця')

    def test_the_login_shell_is_called_outside_the_claude_lock(self):
        held = []
        holder = []
        r = self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: held.append(holder[0]._claude_lock.locked()) or '')
        holder.append(r)
        r.find_claude()
        self.assertEqual(held, [False])

    def test_on_windows_launch_argv_and_claude_path_run_nothing(self):
        seen = []
        with mock.patch.object(rt.sys, 'platform', 'win32'):
            r = self.runtime(which=lambda n, path=None: seen.append(n) or self.claude, environ={rt.TEST_CMD_ENV: '["x"]'})
            with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
                self.assertEqual((r.launch_argv(), r.claude_path()), (None, None))
            r2 = self.runtime(which=lambda n, path=None: seen.append(n) or self.claude)
            self.assertEqual((r2.launch_argv(), r2.claude_path()), (None, None))
        self.assertEqual((seen, self.calls), ([], []))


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
            self.assertEqual(r.launch_argv(), [self.claude], 'поза ізольованим прогоном змінна не діє')
        self.assertEqual(self.calls, [])
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            for bad in ('not json', '[]', '[1]', '"x"', '{}'):
                self.assertEqual(self.runtime(environ={rt.TEST_CMD_ENV: bad}).launch_argv(), [self.claude], bad)

    def test_the_snapshot_shows_when_the_seam_is_in_effect(self):
        env = {'PATH': '/usr/bin', rt.TEST_CMD_ENV: self.FAKE}
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            self.assertIs(self.runtime(environ=env).snapshot().get('seam'), True)
            self.assertNotIn('seam', self.runtime(environ={'PATH': '/usr/bin'}).snapshot())
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '', 'DC_TASKS_FILE': ''}):
            self.assertNotIn('seam', self.runtime(environ=env).snapshot())


class DefaultRun(unittest.TestCase):
    def test_the_child_gets_a_closed_stdin(self):
        r, w = os.pipe()                                             # власний stdin сервера — відкритий канал без даних: успадкований, він ніколи не дав би EOF
        saved = os.dup(0)
        os.dup2(r, 0)
        try:
            rc, out, _e = rt.run([sys.executable, '-c', 'import sys; print(repr(sys.stdin.read()))'], 5)
        finally:
            os.dup2(saved, 0)
            for fd in (r, w, saved):
                os.close(fd)
        self.assertEqual((rc, out.strip()), (0, "''"))

    def test_a_timeout_kills_the_whole_group_not_only_the_leader(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        pidfile = os.path.join(d, 'pid')
        script = f'sleep 20 >/dev/null 2>&1 & echo $! > "{pidfile}"; wait'
        self.assertEqual(rt.run(['sh', '-c', script], 1), (None, '', ''))
        pid = int(open(pidfile).read())

        def alive():
            try:
                os.kill(pid, 0)
                return True
            except ProcessLookupError:
                return False
        for _ in range(40):
            if not alive():
                break
            time.sleep(0.05)
        still = alive()
        if still:
            os.kill(pid, 9)                                          # прибрати залишок за PID (мутант)
        self.assertFalse(still, 'онук, що його породила оболонка, лишився жити')


    def test_undecodable_output_is_replaced_not_raised(self):
        rc, out, _e = rt.run([sys.executable, '-c', 'import sys; sys.stdout.buffer.write(b"a\\xffb")'], 5)
        self.assertEqual((rc, out), (0, 'a\ufffdb'))

    def test_a_permission_error_from_killpg_is_swallowed(self):
        real = os.killpg

        def killpg(pid, sig):
            real(pid, sig)
            raise PermissionError('group of an exited, unreaped leader')
        with mock.patch.object(rt.os, 'killpg', killpg):
            self.assertEqual(rt.run(['sleep', '20'], 0.5), (None, '', ''))

    def test_a_pipe_holder_outside_the_group_does_not_leave_the_leader_unreaped(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        pidfile = os.path.join(d, 'pid')
        code = ('import os, subprocess, sys, time\n'
                'g = subprocess.Popen([sys.executable, "-c", "import os, time; os.setsid(); time.sleep(20)"])\n'
                f'open({pidfile!r}, "w").write(str(g.pid))\n'
                'time.sleep(20)\n')
        made = []
        real = subprocess.Popen

        def popen(*a, **k):
            made.append(real(*a, **k))
            return made[-1]
        with mock.patch.object(rt, 'KILL_WAIT_S', 0.5), mock.patch.object(rt.subprocess, 'Popen', popen):
            t0 = time.monotonic()
            try:
                self.assertEqual(rt.run([sys.executable, '-c', code], 1.5), (None, '', ''))
            finally:
                try:
                    os.kill(int(open(pidfile).read()), 9)            # онук поза групою: прибрати за PID
                except (OSError, ValueError):
                    pass
        self.assertLess(time.monotonic() - t0, 10)
        self.assertIsNotNone(made[0].returncode, 'лідер не прибраний (зомбі)')


if __name__ == '__main__':
    unittest.main()
