"""Упізнавання власного агента за процесом клієнта (A5, спека A3a): розбір `lsof`, ланцюжок батьків, межі, Windows і справжній процес-нащадок."""
import os
import select
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import own_agent as oa  # noqa: E402

LSOF = 'p10\nf5\nn127.0.0.1:4317->127.0.0.1:50000\np20\nf3\nn127.0.0.1:50000->127.0.0.1:4317\n'


class Parse(unittest.TestCase):
    def test_only_the_client_end_of_this_connection_is_taken(self):
        self.assertEqual(oa.peer_pids(50000, 4317, run=lambda a: LSOF, platform='darwin'), [20])

    def test_the_command_asks_lsof_for_the_peer_port_only(self):
        seen = []
        oa.peer_pids(50000, 4317, run=lambda a: seen.append(a) or '', platform='linux')
        self.assertEqual(seen, [['lsof', '-nP', '-a', '-iTCP:50000', '-sTCP:ESTABLISHED', '-Fpn']])

    def test_ipv6_loopback_and_mapped_addresses(self):
        out = 'p7\nn[::1]:50001->[::1]:4317\np8\nn[::ffff:127.0.0.1]:50001->[::ffff:127.0.0.1]:4317\n'
        self.assertEqual(oa.peer_pids(50001, 4317, run=lambda a: out, platform='linux', addr='::1'), [7])
        self.assertEqual(oa.peer_pids(50001, 4317, run=lambda a: out, platform='linux', addr='::ffff:127.0.0.1'), [8])
        self.assertEqual(oa.peer_pids(50001, 4317, run=lambda a: out, platform='linux'), [])

    def test_the_client_address_must_match_not_only_the_port(self):
        out = 'p7\nn127.0.0.1:50000->127.0.0.1:4317\np20\nn[::1]:50000->[::1]:4317\n'
        self.assertEqual(oa.peer_pids(50000, 4317, run=lambda a: out, platform='linux'), [7])
        self.assertEqual(oa.peer_pids(50000, 4317, run=lambda a: out, platform='linux', addr='::1'), [20])

    def test_a_foreign_port_a_foreign_address_or_garbage_is_not_taken(self):
        for out in ('p1\nn127.0.0.1:50000->127.0.0.1:9999\n', 'p1\nn127.0.0.1:50000->10.0.0.5:4317\n', 'p1\nn10.0.0.5:50000->127.0.0.1:4317\n',
                    'p1\nnnonsense\n', 'n127.0.0.1:50000->127.0.0.1:4317\n', 'pX\nn127.0.0.1:50000->127.0.0.1:4317\n', ''):
            self.assertEqual(oa.peer_pids(50000, 4317, run=lambda a, o=out: o, platform='darwin'), [], out)

    def test_windows_is_off_and_runs_nothing(self):
        run = mock.Mock(return_value=LSOF)
        self.assertEqual(oa.peer_pids(50000, 4317, run=run, platform='win32'), [])
        run.assert_not_called()

    def test_bad_ports_run_nothing(self):
        run = mock.Mock(return_value=LSOF)
        for a, b in (('1', 2), (1, None), (None, 4317), (True, 4317), (50000, True)):
            self.assertEqual(oa.peer_pids(a, b, run=run, platform='darwin'), [])
        run.assert_not_called()

    def test_run_does_not_look_the_program_up_on_path(self):
        if not any(os.path.isfile(c) for c in oa._BIN['lsof']):
            self.skipTest('no lsof at a fixed place')
        d = tempfile.mkdtemp()
        self.addCleanup(os.rmdir, d)
        fake = os.path.join(d, 'lsof')
        with open(fake, 'w') as f:
            f.write('#!/bin/sh\necho p99999\n')
        os.chmod(fake, 0o755)
        self.addCleanup(os.remove, fake)
        with mock.patch.dict(os.environ, {'PATH': d + os.pathsep + os.environ.get('PATH', '')}):
            self.assertNotIn('p99999', oa._run(['lsof', '-v']))
            self.assertEqual(oa._run(["sleep", "0"]), "")

    def test_run_survives_a_missing_program_and_a_timeout(self):
        self.assertEqual(oa._run(['no-such-program-deai']), '')
        with mock.patch.dict(oa._BIN, {'probe': ('/bin/sh',)}):
            with mock.patch.object(oa.subprocess, 'run', side_effect=OSError('x')):
                self.assertEqual(oa._run(['probe', '-c', 'exit 0']), '')
            with mock.patch.object(oa, 'TIMEOUT_S', 0.2):
                t = time.monotonic()
                self.assertEqual(oa._run(['probe', '-c', 'exec sleep 5']), '')
                self.assertLess(time.monotonic() - t, 3)
            self.assertEqual(oa._run(['probe', '-c', 'echo hi']).strip(), 'hi')

    def test_the_wait_outlives_a_stall_of_lsof_and_ends_before_the_hook_gives_up(self):
        import re
        import claude_hook
        limit = int(re.search(r'--max-time (\d+)', claude_hook.command(8765)).group(1))      # межа самого хука, а не її копія
        self.assertGreater(oa.TIMEOUT_S, 3, 'завмирання `lsof` триває майже 3 с')
        self.assertLess(oa.TIMEOUT_S, limit, 'далі хук уже пішов: зʼєднання нема, упізнавати нікого')


class Chain(unittest.TestCase):
    def test_table_and_chain(self):
        t = oa.parents(run=lambda a: ' 30  20\n20 10\n10 1\nbad line\n x y\n')
        self.assertEqual(t, {30: 20, 20: 10, 10: 1})
        self.assertEqual(oa.ancestry(30, t), [30, 20, 10])

    def test_a_cycle_a_gap_and_the_depth_are_bounded(self):
        self.assertEqual(oa.ancestry(5, {5: 6, 6: 5}), [5, 6])
        self.assertEqual(oa.ancestry(5, {}), [5])
        self.assertEqual(oa.ancestry(None, {}), [])
        deep = {i: i + 1 for i in range(2, 500)}
        self.assertEqual(len(oa.ancestry(2, deep)), oa.CHAIN_MAX)

    def test_no_ps_is_an_empty_table(self):
        self.assertEqual(oa.parents(run=lambda a: ''), {})


class Identify(unittest.TestCase):
    def runner(self, table='30 20\n20 10\n10 1\n'):
        return lambda a: LSOF if a[0] == 'lsof' else table

    def test_a_descendant_of_an_own_adapter_is_recognised(self):
        self.assertEqual(oa.identify(('127.0.0.1', 50000), 4317, {10: ('s', 't')}, run=self.runner(), platform='linux'), ('s', 't'))

    def test_the_adapter_itself_counts(self):
        self.assertEqual(oa.identify(('127.0.0.1', 50000), 4317, {20: 'k'}, run=self.runner(), platform='linux'), 'k')

    def test_a_foreign_client_on_another_address_with_the_same_port_is_not_own(self):
        lsof = 'p7\nn127.0.0.1:50000->127.0.0.1:4317\np20\nn[::1]:50000->[::1]:4317\n'
        run = lambda a: lsof if a[0] == 'lsof' else '7 1\n20 10\n10 1\n'  # noqa: E731
        self.assertIsNone(oa.identify(('127.0.0.1', 50000), 4317, {10: 'own'}, run=run, platform='linux'))
        self.assertEqual(oa.identify(('::1', 50000, 0, 0), 4317, {10: 'own'}, run=run, platform='linux'), 'own')

    def test_an_unrelated_process_is_not(self):
        self.assertIsNone(oa.identify(('127.0.0.1', 50000), 4317, {99: 'k'}, run=self.runner(), platform='linux'))

    def test_no_adapters_or_a_foreign_client_run_nothing(self):
        run = mock.Mock(return_value=LSOF)
        self.assertIsNone(oa.identify(('127.0.0.1', 50000), 4317, {}, run=run, platform='linux'))
        self.assertIsNone(oa.identify(('10.1.2.3', 50000), 4317, {10: 'k'}, run=run, platform='linux'))
        self.assertIsNone(oa.identify(None, 4317, {10: 'k'}, run=run, platform='linux'))
        run.assert_not_called()

    def test_ipv6_peer_tuples_are_accepted(self):
        out = lambda a: 'p20\nn[::1]:50000->[::1]:4317\n' if a[0] == 'lsof' else '20 10\n'  # noqa: E731
        self.assertEqual(oa.identify(('::1', 50000, 0, 0), 4317, {10: 'k'}, run=out, platform='linux'), 'k')

    def test_any_failure_is_not_recognised(self):
        def boom(a):
            raise RuntimeError('x')
        self.assertIsNone(oa.identify(('127.0.0.1', 50000), 4317, {10: 'k'}, run=boom, platform='linux'))
        self.assertIsNone(oa.identify(('127.0.0.1', 'x'), 4317, {10: 'k'}, run=self.runner(), platform='linux'))

    def test_windows_is_never_recognised(self):
        run = mock.Mock(return_value=LSOF)
        self.assertIsNone(oa.identify(('127.0.0.1', 50000), 4317, {10: 'k'}, run=run, platform='win32'))
        run.assert_not_called()


def _has_bin(name):
    return any(os.path.isfile(c) and os.access(c, os.X_OK) for c in oa._BIN[name])      # ті самі фіксовані місця, що й у модулі: `which` дав би інший висновок


@unittest.skipUnless(_has_bin('lsof') and _has_bin('ps') and not sys.platform.startswith('win'), 'needs lsof and ps')
@mock.patch.object(oa, 'TIMEOUT_S', 15.0)      # справжній `lsof` під навантаженням усього набору іноді довший за 2 с — тест не вимірює швидкість
class RealProcesses(unittest.TestCase):
    """Справжній сервер у цьому процесі й справжній ланцюжок: батько → онук, що тримає зʼєднання."""

    def setUp(self):
        self.srv = socket.socket()
        self.srv.bind(('127.0.0.1', 0))
        self.srv.listen(4)
        self.srv.settimeout(10)
        self.addCleanup(self.srv.close)
        self.port = self.srv.getsockname()[1]
        child = ('import socket,time\nc=socket.create_connection(("127.0.0.1",%d))\nimport os\nprint(c.getsockname()[1],os.getpid(),flush=True)\ntime.sleep(20)' % self.port)
        parent = ('import subprocess,sys\np=subprocess.Popen([sys.executable,"-c",%r],stdout=subprocess.PIPE,text=True)\n'
                  'print(p.stdout.readline().strip(),flush=True)\np.wait()' % child)
        self.parent = subprocess.Popen([sys.executable, '-c', parent], stdout=subprocess.PIPE, text=True)
        self.grandchild = None
        self.addCleanup(self._kill)
        if not select.select([self.parent.stdout], [], [], 10)[0]:
            self._kill()
            self.fail('the child process did not report its port within 10 s')
        cport, gpid = self.parent.stdout.readline().split()
        self.cport, self.grandchild = int(cport), int(gpid)
        self.conn, _ = self.srv.accept()
        self.addCleanup(self.conn.close)

    def _kill(self):
        # лише власні нащадки за pid: онук (його pid повідомив сам) і батько
        if self.grandchild:
            try:
                os.kill(self.grandchild, 9)
            except OSError:
                pass
        self.parent.kill()
        self.parent.wait()
        self.parent.stdout.close()

    def test_a_grandchild_of_the_adapter_is_found_by_its_port(self):
        peer = self.conn.getpeername()
        self.assertEqual(peer[1], self.cport)
        self.assertEqual(oa.identify(peer, self.port, {self.parent.pid: 'own'}), 'own')

    def test_the_same_connection_is_not_own_when_the_adapter_is_another_process(self):
        self.assertIsNone(oa.identify(self.conn.getpeername(), self.port, {os.getpid() + 100000: 'own'}))

    def test_peer_pids_does_not_return_the_server_itself(self):
        self.assertNotIn(os.getpid(), oa.peer_pids(self.cport, self.port))


if __name__ == '__main__':
    unittest.main()
