"""Процес `claude` (`app/agent_proc.py`): чисте оточення, групи процесів, SIGKILL після пільги, збір нащадків без чужих pid, журнал із ротацією."""
import os
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_proc  # noqa: E402


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def wait_for(pred, timeout=8.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.02)
    return False


class Env(unittest.TestCase):
    def test_clean_env_has_no_anthropic_or_claude_leak_and_proxy_passes(self):
        env = agent_proc.build_env({'HOME': '/h', 'PATH': '/bin', 'ANTHROPIC_API_KEY': 'k', 'ANTHROPIC_BASE_URL': 'u', 'CLAUDE_CODE_ENTRYPOINT': 'x',
                                    'CLAUDE_CODE_OAUTH_TOKEN': 't', 'CLAUDE_CODE_EXECUTABLE': 'e', 'AI_AGENT': 'a', 'CLAUDE_FOO': '1', 'HTTPS_PROXY': 'p',
                                    'no_proxy': 'q', 'LC_ALL': 'C', 'RANDOM': 'z', 'TMPDIR': '/t', 'ALL_PROXY': 'a', 'all_proxy': 'b', 'SSL_CERT_FILE': 'f',
                                    'SSL_CERT_DIR': 'd', 'NODE_EXTRA_CA_CERTS': 'n'})
        self.assertEqual(env, {'HOME': '/h', 'PATH': '/bin', 'HTTPS_PROXY': 'p', 'no_proxy': 'q', 'LC_ALL': 'C', 'TMPDIR': '/t', 'ALL_PROXY': 'a',
                               'all_proxy': 'b', 'SSL_CERT_FILE': 'f', 'SSL_CERT_DIR': 'd', 'NODE_EXTRA_CA_CERTS': 'n', 'CLAUDE_CODE_DISABLE_FILE_MENTIONS': '1'})

    def test_file_mentions_are_always_off_whatever_the_canvas_has(self):
        for had in ({}, {'CLAUDE_CODE_DISABLE_FILE_MENTIONS': '0'}, {'CLAUDE_CODE_DISABLE_FILE_MENTIONS': ''}):
            self.assertEqual(agent_proc.build_env(had)['CLAUDE_CODE_DISABLE_FILE_MENTIONS'], '1', had)

    def test_extra_path_goes_first_without_repeats(self):
        env = agent_proc.build_env({'PATH': '/bin:/usr/bin'}, extra_path=['/n', '/usr/bin', '/n', ''])
        self.assertEqual(env['PATH'], '/n:/usr/bin:/bin')
        self.assertEqual(agent_proc.build_env({}, extra_path=['/n'])['PATH'], '/n')

    def test_empty_values_are_dropped(self):
        self.assertEqual(agent_proc.build_env({'HOME': '', 'PATH': '/bin'}), {'PATH': '/bin', 'CLAUDE_CODE_DISABLE_FILE_MENTIONS': '1'})


class Descendants(unittest.TestCase):
    def test_walks_the_tree_without_the_root(self):
        table = {1: (0, 'a'), 2: (1, 'b'), 3: (2, 'c'), 4: (9, 'd')}
        self.assertEqual(agent_proc.descendants(1, table), {2: 'b', 3: 'c'})


class Reaper(unittest.TestCase):
    def test_reused_pid_with_another_start_time_is_not_killed(self):
        victim = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(victim.kill)
        table = agent_proc._ps()
        real = table[victim.pid][1]
        r = agent_proc.Reaper(ps=lambda: table)
        r._seen = {victim.pid: 'Mon Jan  1 00:00:00 1990'}        # запамʼятали іншого власника цього pid
        self.assertEqual(r.reap(), [])
        self.assertIsNone(victim.poll())
        r._seen = {victim.pid: real}
        self.assertEqual(r.reap(), [victim.pid])
        victim.wait(5)

    def test_a_failed_ps_does_not_lose_the_recorded_set(self):
        r = agent_proc.Reaper(ps=lambda: {})
        r._seen = {123456: 'Mon Jan  1 00:00:00 1990'}
        self.assertEqual(r.reap(), [])
        self.assertEqual(r._seen, {123456: 'Mon Jan  1 00:00:00 1990'})

    def test_keep_leaves_the_recorded_set_for_a_second_pass(self):
        victim = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(victim.kill)
        table = agent_proc._ps()
        r = agent_proc.Reaper(ps=lambda: table)
        r._seen = {victim.pid: table[victim.pid][1]}
        self.assertEqual(r.reap(signal.SIGCONT, keep=True), [victim.pid])
        self.assertEqual(r.reap(signal.SIGKILL), [victim.pid])
        victim.wait(5)
        self.assertEqual(r.reap(), [])


class Process(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='agent-proc-')
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def proc(self, script):
        p = agent_proc.Proc([sys.executable, '-B', '-c', script], {'PATH': os.environ['PATH']}, self.tmp, os.path.join(self.tmp, 'k.log'))
        self.addCleanup(self._kill_group, p)
        return p

    @staticmethod
    def _kill_group(p):
        try:
            os.killpg(p.popen.pid, signal.SIGKILL)       # страховка: зламаний `stop` не лишає сиріт
        except (ProcessLookupError, PermissionError):
            pass

    @staticmethod
    def ready(p, timeout=8.0):
        """Рядок «готовий» від дитини (обробники вже стоять); читання з обмеженням за часом."""
        box = []
        t = threading.Thread(target=lambda: box.append(p.popen.stdout.readline()), daemon=True)
        t.start()
        t.join(timeout)
        if not box or not box[0]:
            raise AssertionError('дитина не сказала «готовий»')
        return box[0]

    def test_sigterm_ignoring_process_gets_sigkill(self):
        p = self.proc('import signal,sys,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint(1, flush=True)\nsys.stdin.readline()\nwhile True: time.sleep(1)')
        self.ready(p)
        t0 = time.monotonic()
        p.stop(grace=0.3)
        self.assertFalse(p.alive())
        self.assertLess(time.monotonic() - t0, 5)

    def test_background_shell_that_left_the_group_is_reaped_on_stop(self):
        script = ('import subprocess,sys,time\n'
                  'k = subprocess.Popen(["sleep", "60"], start_new_session=True)\n'          # своя сесія: killpg групи процеса його не торкне
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        self.assertTrue(alive(pid))
        t0 = time.monotonic()
        p.stop(grace=0.5)
        self.assertLess(time.monotonic() - t0, 5, 'нащадок тримає кінець труби: stop не сміє чекати на нього')
        self.assertTrue(wait_for(lambda: not alive(pid), 3), 'нащадок поза групою мусить померти разом з процесом')


    def test_a_term_ignoring_descendant_that_holds_the_pipe_does_not_block_stop_and_is_killed(self):
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint("r", flush=True)\ntime.sleep(60)'
        script = ('import subprocess,sys\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], start_new_session=True, stdout=subprocess.PIPE)\n'
                  'k.stdout.readline()\n'                                              # нащадок уже ігнорує SIGTERM
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(self.ready(p))
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))         # страховка: лише після перевірок нижче
        eof = threading.Event()
        threading.Thread(target=lambda: (p.popen.stdout.read(), eof.set()), daemon=True).start()
        t0 = time.monotonic()
        p.stop(grace=0.5)
        self.assertLess(time.monotonic() - t0, 5, 'SIGTERM нащадок ігнорує й тримає трубу: закриття труб не сміє чекати на нього')
        self.assertFalse(p.alive())
        self.assertTrue(wait_for(lambda: not alive(pid), 3), 'другий прохід зачистки мусить убити нащадка SIGKILL-ом')
        self.assertTrue(eof.wait(3), 'читач stdout мусить дістати EOF: труба більше ніхто не тримає')

    def test_a_descendant_that_survives_the_sweep_and_holds_the_pipe_still_does_not_block_stop(self):
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint("r", flush=True)\ntime.sleep(60)'
        script = ('import subprocess,sys\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], start_new_session=True)\n'
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(self.ready(p))
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        p.reaper.reap = lambda *a, **k: []                 # зачистка нікого не дістала (знімок не побачив нащадка): труба лишається зайнятою
        t0 = time.monotonic()
        p.stop(grace=0.3)
        self.assertLess(time.monotonic() - t0, 5, 'закриття труб не сміє чекати на нащадка, якого зачистка не дістала')
        self.assertTrue(alive(pid))

    def test_interrupt_and_stop_of_a_reaped_process_send_nothing_to_its_pid(self):
        p = self.proc('pass')
        p.popen.wait(5)
        calls, remembered = [], []
        real_kill, real_killpg = os.kill, os.killpg
        os.kill = lambda pid, sig: calls.append(('kill', pid, sig))
        os.killpg = lambda pid, sig: calls.append(('killpg', pid, sig))
        self.addCleanup(setattr, os, 'kill', real_kill)
        self.addCleanup(setattr, os, 'killpg', real_killpg)
        p.reaper.remember = lambda pid: remembered.append(pid)
        p.interrupt(wait=0.1, grace=0.1)
        p.stop(grace=0.1)
        time.sleep(0.2)
        self.assertEqual([c for c in calls if c[1] == p.pid], [], 'pid мертвого процесу міг дістатись чужій групі')
        self.assertEqual(remembered, [])

    def test_stop_of_a_reaped_process_still_reaps_the_earlier_snapshots(self):
        p = self.proc('pass')
        p.popen.wait(5)
        victim = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(victim.kill)
        p.reaper._seen = {victim.pid: agent_proc._ps()[victim.pid][1]}
        p.stop(grace=0.1)
        self.assertTrue(wait_for(lambda: victim.poll() is not None, 3))

    def test_interrupt_survives_a_process_that_vanishes_between_the_check_and_the_signal(self):
        p = self.proc('import time\nprint(1, flush=True)\ntime.sleep(60)')
        self.ready(p)
        real = os.kill

        def gone(pid, sig):
            if pid == p.pid and sig == signal.SIGINT:
                raise ProcessLookupError()
            return real(pid, sig)
        os.kill = gone
        self.addCleanup(setattr, os, 'kill', real)
        p.interrupt(wait=0.1, grace=0.1)           # не кидає

    def test_interrupt_sends_sigint_to_the_process_and_lets_it_leave_on_its_own(self):
        p = self.proc('import signal,sys,time\nsignal.signal(signal.SIGINT, lambda a, b: sys.exit(0))\nprint(1, flush=True)\ntime.sleep(60)')
        p.popen.stdout.readline()
        t0 = time.monotonic()
        p.interrupt(wait=3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 3))
        self.assertEqual(p.popen.returncode, 0)
        self.assertLess(time.monotonic() - t0, 3)

    def test_after_a_clean_exit_on_interrupt_the_leftover_descendants_are_reaped(self):
        script = ('import signal,subprocess,sys,time\n'
                  'k = subprocess.Popen(["sleep", "300"], start_new_session=True)\n'
                  'signal.signal(signal.SIGINT, lambda a, b: sys.exit(0))\n'
                  'print(k.pid, flush=True)\ntime.sleep(60)')
        p = self.proc(script)
        kid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(kid) and os.kill(kid, signal.SIGKILL))
        p.interrupt(wait=3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 3))
        self.assertTrue(wait_for(lambda: not alive(kid), 3), 'процес вийшов сам після SIGINT, а фонова оболонка мусить піти разом із ним')

    def test_interrupt_hits_the_process_and_not_its_group(self):
        child = ('import signal,sys,time\n'
                 'signal.signal(signal.SIGINT, signal.SIG_DFL)\n'                    # у фоновій оболонці SIGINT успадковано як «ігнорувати»: ставимо стандартну реакцію явно
                 'signal.signal(signal.SIGTERM, signal.SIG_IGN)\n'
                 'print("r", flush=True)\n'                                          # «готовий»: обидва обробники вже стоять
                 'time.sleep(60)')
        script = ('import signal,subprocess,sys,time\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], stdout=subprocess.PIPE)\n'
                  'k.stdout.readline()\n'                                           # чекаємо готовності нащадка, інакше SIGINT вдарить посеред старту інтерпретатора
                  'signal.signal(signal.SIGINT, lambda a, b: sys.exit(0))\n'
                  'print(k.pid, flush=True)\ntime.sleep(60)')
        p = self.proc(script)
        kid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(kid) and os.kill(kid, signal.SIGKILL))
        p.interrupt(wait=3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 3))
        time.sleep(0.3)
        self.assertTrue(alive(kid), 'SIGINT групі убив би й нащадка зі стандартною реакцією; його гасить лише зачистка (SIGTERM, який він ігнорує)')

    def test_interrupt_escalates_to_sigterm_and_sigkill_for_a_process_that_ignores_it(self):
        p = self.proc('import signal,time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint(1, flush=True)\ntime.sleep(60)')
        p.popen.stdout.readline()
        t0 = time.monotonic()
        p.interrupt(wait=0.3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 5))
        self.assertLess(time.monotonic() - t0, 5)

    def test_interrupt_of_a_process_that_is_already_gone_does_not_raise(self):
        p = self.proc('pass')
        p.popen.wait(5)
        p.interrupt(wait=0.1, grace=0.1)

    def test_a_process_that_does_not_read_stdin_is_still_stopped(self):
        p = self.proc('import time\ntime.sleep(60)')                # stdin не читає: велика відправка застряє на повній трубі
        stdin = p.popen.stdin

        def flood():
            try:
                stdin.write(b'x' * 3_000_000)
                stdin.flush()
            except (OSError, ValueError):
                pass
        threading.Thread(target=flood, daemon=True).start()
        time.sleep(0.3)
        done = threading.Event()
        threading.Thread(target=lambda: (p.stop(grace=0.3), done.set()), daemon=True).start()
        self.assertTrue(done.wait(5), 'stop не чекає на запис, що застряг: SIGTERM і SIGKILL мусять піти')
        self.assertFalse(p.alive())


class Log(unittest.TestCase):
    def test_log_is_capped_and_rotated_once(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        log = agent_proc.RotatingLog(os.path.join(d, 'l.log'), cap=100)
        for _ in range(5):
            log.write(b'x' * 60)
        self.assertLessEqual(os.path.getsize(log.path), 100)
        self.assertTrue(os.path.exists(log.path + '.1'))
        self.assertFalse(os.path.exists(log.path + '.2'))

    def test_log_files_are_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        old = os.umask(0o022)
        self.addCleanup(os.umask, old)
        log = agent_proc.RotatingLog(os.path.join(d, 'l.log'), cap=100)
        for _ in range(3):
            log.write(b'x' * 60)
        for path in (log.path, log.path + '.1'):
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600, path)


if __name__ == '__main__':
    unittest.main()
