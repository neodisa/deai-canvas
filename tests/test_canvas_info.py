"""`<DEAI_HOME>/canvas.json` (`app/canvas_info.py`, план Б): канвас пише свій порт, сервер MCP його читає. Лише тимчасові теки."""
import json
import os
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import canvas_info  # noqa: E402
import isolation  # noqa: E402


def dead_pid():
    p = subprocess.Popen([sys.executable, '-c', 'pass'])
    p.wait()
    return p.pid


class CanvasInfo(unittest.TestCase):
    def setUp(self):
        self.home = os.path.join(tempfile.mkdtemp(prefix='canvas-info-'), 'deai')
        self.file = os.path.join(self.home, canvas_info.FILE)

    def put(self, doc):
        os.makedirs(self.home, exist_ok=True)
        with open(self.file, 'w', encoding='utf-8') as fh:
            fh.write(doc if isinstance(doc, str) else json.dumps(doc))

    def test_write_then_read(self):
        self.assertTrue(canvas_info.write(self.home, 8777, '0.99.0'))
        with open(self.file, encoding='utf-8') as fh:
            self.assertEqual(json.load(fh), {'port': 8777, 'pid': os.getpid(), 'version': '0.99.0'})
        self.assertEqual(stat.S_IMODE(os.stat(self.file).st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(os.stat(self.home).st_mode), 0o700)
        self.assertEqual(canvas_info.port(self.home, env={}), 8777)

    def test_an_open_file_becomes_private(self):
        self.put({'port': 1, 'pid': 1, 'version': 'x'})
        os.chmod(self.file, 0o644)                  # атомарний запис копіює режим старого файла: 0600 ставить лише chmod
        canvas_info.write(self.home, 8777, 'x')
        self.assertEqual(stat.S_IMODE(os.stat(self.file).st_mode), 0o600)

    def test_dead_pid_means_default(self):
        self.put({'port': 8777, 'pid': dead_pid(), 'version': 'x'})
        self.assertEqual(canvas_info.port(self.home, env={}), canvas_info.DEFAULT_PORT)

    def test_env_wins(self):
        canvas_info.write(self.home, 8777, 'x')
        self.assertEqual(canvas_info.port(self.home, env={'DEAI_PORT': '9001'}), 9001)
        for bad in ('abc', '0', '70000', '', '-5'):
            with self.subTest(bad=bad):
                self.assertEqual(canvas_info.port(self.home, env={'DEAI_PORT': bad}), 8777)

    def test_bad_files_mean_default(self):
        for doc in ('{nope', '[]', {'port': True, 'pid': os.getpid()}, {'port': '8777', 'pid': os.getpid()},
                    {'port': 8777}, {'port': 8777, 'pid': -1}, {'port': 99999, 'pid': os.getpid()}):
            with self.subTest(doc=doc):
                self.put(doc)
                self.assertEqual(canvas_info.port(self.home, env={}), canvas_info.DEFAULT_PORT)
        os.remove(self.file)
        self.assertEqual(canvas_info.port(self.home, env={}), canvas_info.DEFAULT_PORT)

    def test_isolated_run_on_the_real_home_writes_nothing(self):
        with mock.patch.object(isolation, 'writes_allowed', return_value=False):
            self.assertFalse(canvas_info.write(self.home, 8777, 'x'))
        self.assertFalse(os.path.exists(self.file))

    def test_unwritable_home_is_not_fatal(self):
        os.makedirs(os.path.dirname(self.home), exist_ok=True)
        with open(self.home, 'w', encoding='utf-8') as fh:        # `home` — файл, а не тека
            fh.write('x')
        self.assertFalse(canvas_info.write(self.home, 8777, 'x'))


if __name__ == '__main__':
    unittest.main()


class HugePid(unittest.TestCase):
    def test_a_huge_pid_is_not_alive(self):
        # Ревʼю плану Б: `os.kill` з pid поза межами C — `OverflowError`; сервер MCP тоді падав би на кожному виклику.
        home = os.path.join(tempfile.mkdtemp(prefix='canvas-info-'), 'deai')
        os.makedirs(home)
        with open(os.path.join(home, canvas_info.FILE), 'w', encoding='utf-8') as fh:
            json.dump({'port': 8777, 'pid': 2 ** 70, 'version': '0.99.0'}, fh)
        self.assertEqual(canvas_info.port(home, env={}), canvas_info.DEFAULT_PORT)


class Home(unittest.TestCase):
    def test_home_is_the_one_spaces_uses(self):
        # Ревʼю плану Б: `DEAI_HOME=~/x` — тека в домі, як у `spaces.home()`; інакше сервер MCP шукав би `canvas.json` деінде.
        import spaces
        for env in ({'DEAI_HOME': '~/deai-x'}, {}):
            with self.subTest(env=env), mock.patch.dict(os.environ, env, clear=False):
                if not env:
                    os.environ.pop('DEAI_HOME', None)
                self.assertEqual(canvas_info.home(), spaces.home())
                self.assertFalse(canvas_info.home().startswith('~'))
