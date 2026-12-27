"""Замки реєстру й файла налаштувань між ДВОМА процесами на одному `DEAI_HOME` (D1): два канваси не затирають одне одного.
Справжні процеси; тимчасові HOME і DEAI_HOME."""
import fcntl
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(os.path.dirname(HERE), 'app')
sys.path.insert(0, APP)
sys.path.insert(0, HERE)
import atomic_io  # noqa: E402
import context_settings as cs  # noqa: E402
import spaces  # noqa: E402
import spaces_guard  # noqa: E402

#: Перший процес: бере замок (чи стає всередину запису реєстру), каже про це файлом і тримає.
HOLD_WRITE = """
import sys, time, spaces
real = spaces.atomic_write_json
def slow(*a, **k):
    open(sys.argv[1], 'w').close()
    time.sleep(0.7)
    return real(*a, **k)
spaces.atomic_write_json = slow
spaces.change_context('p', {'op': 'folder-add', 'path': '/first'})
"""
HOLD_CONTEXT = """
import sys, time, context_settings as cs
with cs._LOCK:
    with cs._LOCK:
        pass
    open(sys.argv[1], 'w').close()
    time.sleep(0.7)
    open(sys.argv[2], 'w').close()
"""


def setUpModule():
    global _REAL
    _REAL = spaces_guard.snapshot()


def tearDownModule():
    spaces_guard.assert_untouched(_REAL)


class Locks(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='locks '))
        self.addCleanup(shutil.rmtree, self.home, True)
        self.deai = os.path.join(self.home, '.deai')
        env = mock.patch.dict(os.environ, {'HOME': self.home, 'DEAI_HOME': self.deai, 'PYTHONPATH': APP, 'PYTHONDONTWRITEBYTECODE': '1'})
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop('DC_TASKS_FILE', None)
        os.makedirs(self.deai)
        with open(spaces.registry_path(), 'w') as f:
            json.dump({'version': 1, 'current': 'p', 'spaces': [{'id': 'p', 'path': self.home}]}, f)

    def other(self, code, *args):
        """Другий канвас: окремий процес; повертає, щойно він каже, що тримає замок."""
        mark = os.path.join(self.home, 'held')
        p = subprocess.Popen([sys.executable, '-B', '-c', code, mark, *args])
        self.addCleanup(p.wait, 20)
        until = time.monotonic() + 15
        while not os.path.exists(mark):
            self.assertIsNone(p.poll(), 'другий процес не дійшов до замка')
            self.assertLess(time.monotonic(), until)
            time.sleep(0.01)
        return p

    def folders(self):
        with open(spaces.registry_path(), encoding='utf-8') as f:
            return json.load(f)['spaces'][0]['context']['folders']

    def test_two_processes_do_not_overwrite_each_others_registry(self):
        p = self.other(HOLD_WRITE)
        spaces.change_context('p', {'op': 'folder-add', 'path': '/second'})
        p.wait(20)
        self.assertEqual(self.folders(), ['/first', '/second'])

    def test_two_processes_write_the_settings_one_at_a_time(self):
        freed = os.path.join(self.home, 'freed')
        self.other(HOLD_CONTEXT, freed)
        with cs._LOCK:
            self.assertTrue(os.path.exists(freed), 'замок узято, поки другий процес його тримав')
        self.assertTrue(os.path.isfile(os.path.join(self.deai, 'context.lock')))

    def test_a_process_that_keeps_the_lock_is_waited_for_no_longer_than_the_limit(self):
        freed = os.path.join(self.home, 'freed')
        self.other(HOLD_CONTEXT, freed)
        with mock.patch.object(atomic_io, 'LOCK_WAIT_S', 0.1):
            before = time.monotonic()
            with cs._LOCK:
                self.assertFalse(os.path.exists(freed))
            self.assertLess(time.monotonic() - before, 0.6)

    def test_the_lock_of_another_process_is_waited_for_once_then_skipped_for_a_while(self):
        lock = atomic_io.SharedLock(threading.RLock(), lambda: os.path.join(self.deai, 'once.lock'))

        def took():
            before = time.monotonic()
            with lock:
                return time.monotonic() - before, lock._fd is not None

        other = open(os.path.join(self.deai, 'once.lock'), 'a')
        self.addCleanup(other.close)
        fcntl.flock(other, fcntl.LOCK_EX)
        with mock.patch.object(atomic_io, 'LOCK_WAIT_S', 0.2), mock.patch.object(atomic_io, 'LOCK_SKIP_S', 0.6):
            waited, held = took()
            self.assertGreaterEqual(waited, 0.2)
            self.assertFalse(held)
            for _ in range(3):
                self.assertLess(took()[0], 0.1, 'вдруге поспіль не чекаємо')
            time.sleep(0.6)
            self.assertGreaterEqual(took()[0], 0.2, 'за якийсь час пробуємо знову')
            fcntl.flock(other, fcntl.LOCK_UN)
            self.assertEqual(took()[1], True, 'звільнений замок беремо одразу, пропуск не заважає')

    def test_a_home_where_the_lock_cannot_be_made_works_as_before(self):
        os.mkdir(os.path.join(self.deai, 'spaces.lock'))
        os.mkdir(os.path.join(self.deai, 'context.lock'))
        with cs._LOCK:
            spaces.change_context('p', {'op': 'folder-add', 'path': '/a'})
        self.assertEqual(self.folders(), ['/a'])

    def test_no_home_and_a_switched_off_layer_make_nothing(self):
        gone = os.path.join(self.home, 'none')
        with mock.patch.dict(os.environ, {'DEAI_HOME': gone}), spaces.WRITE_LOCK, cs._LOCK:
            self.assertFalse(os.path.exists(gone))
        os.environ.pop('DEAI_HOME')
        with mock.patch.dict(os.environ, {'DC_TASKS_FILE': os.path.join(self.home, 't.json')}), spaces.WRITE_LOCK, cs._LOCK:
            self.assertEqual(os.listdir(self.deai), ['spaces.json'])

    def free(self, name):
        """Чи вільний файл замка: `flock` з нового дескриптора береться одразу."""
        with open(os.path.join(self.deai, name), 'a') as fh:
            try:
                fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                return False
        return True

    def test_the_file_is_held_once_by_the_outer_holder_and_let_go_with_it(self):
        before = time.monotonic()
        with cs._LOCK:
            with cs._LOCK:
                pass
            self.assertFalse(self.free('context.lock'), 'вкладений захват не відпускає зовнішній')
        self.assertTrue(self.free('context.lock'))
        self.assertLess(time.monotonic() - before, 1.0, 'вкладений захват не чекає сам себе')
        with spaces.WRITE_LOCK:
            self.assertFalse(self.free('spaces.lock'))
        self.assertTrue(self.free('spaces.lock'))

    def test_the_registry_lock_is_still_the_thread_lock_of_the_other_writers(self):
        with spaces.WRITE_LOCK:
            self.assertTrue(atomic_io.WRITE_LOCK.locked())
            self.assertFalse(atomic_io.WRITE_LOCK.acquire(blocking=False))
            got = []
            t = threading.Thread(target=lambda: got.append(spaces.WRITE_LOCK.acquire(timeout=0.05)))
            t.start()
            t.join(5)
            self.assertEqual(got, [False])
        self.assertFalse(spaces.WRITE_LOCK.locked())


if __name__ == '__main__':
    unittest.main()
