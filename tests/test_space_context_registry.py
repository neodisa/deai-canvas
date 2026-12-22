"""«Контекст» у реєстрі (D1 T3): лежить лише там, решта запису й файлів простору не чіпається."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import space_context as sc  # noqa: E402
import spaces  # noqa: E402
import spaces_guard  # noqa: E402


def setUpModule():
    global _REAL
    _REAL = spaces_guard.snapshot()


def tearDownModule():
    spaces_guard.assert_untouched(_REAL)


class Registry(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='ctx reg '))
        self.addCleanup(shutil.rmtree, self.home, True)
        self.deai = os.path.join(self.home, '.deai')
        env = mock.patch.dict(os.environ, {'HOME': self.home, 'DEAI_HOME': self.deai})
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop('DC_TASKS_FILE', None)
        os.environ['DC_TASKS_FILE'] = os.path.join(self.home, 'tasks.json')
        self.folder = os.path.join(self.home, 'spaces', 'p')
        os.makedirs(self.deai)
        os.makedirs(self.folder)
        self.space_json = os.path.join(self.folder, 'space.json')
        with open(self.space_json, 'w') as f:
            f.write('{"name": "P", "extra": 1}\n')
        self.reg = {'version': 1, 'current': 'p', 'spaces': [{'id': 'p', 'path': self.folder, 'way': 'inside', 'future': [1]},
                                                           {'id': 'q', 'path': self.folder + '-q'}]}
        with open(os.path.join(self.deai, 'spaces.json'), 'w') as f:
            json.dump(self.reg, f)

    def record(self, sid='p'):
        with open(spaces.registry_path(), encoding='utf-8') as f:
            return next(s for s in json.load(f)['spaces'] if s['id'] == sid)

    def test_a_change_lives_in_the_registry_only(self):
        with open(self.space_json, 'rb') as f:
            before = f.read()
        got = spaces.change_context('p', {'op': 'folder-add', 'path': '/somewhere/repo'})
        self.assertEqual(spaces.context_of('p'), got)
        self.assertEqual(self.record()['context'], got)
        self.assertEqual({k: v for k, v in self.record().items() if k != 'context'}, self.reg['spaces'][0])
        self.assertEqual(self.record('q'), self.reg['spaces'][1])
        with open(self.space_json, 'rb') as f:
            self.assertEqual(f.read(), before)
        self.assertEqual(os.listdir(self.folder), ['space.json'])

    def test_no_change_no_write_and_a_refusal_writes_nothing(self):
        stamp = os.stat(spaces.registry_path()).st_mtime_ns
        spaces.change_context('p', {'op': 'folder-remove', 'path': '/none'})
        with self.assertRaises(sc.Refused):
            spaces.change_context('p', {'op': 'skill-add', 'name': 's', 'from': '/not-added'})
        self.assertEqual(os.stat(spaces.registry_path()).st_mtime_ns, stamp)

    def test_each_change_is_applied_to_what_is_there_now(self):
        spaces.change_context('p', {'op': 'folder-add', 'path': '/a'})
        spaces.change_context('p', {'op': 'folder-add', 'path': '/b'})
        self.assertEqual(spaces.context_of('p')['folders'], ['/a', '/b'])

    def test_unknown_space_and_a_switched_off_layer(self):
        with self.assertRaises(spaces.InputError):
            spaces.change_context('nope', {'op': 'folder-add', 'path': '/a'})
        self.assertEqual(spaces.context_of('nope'), sc.empty())
        with mock.patch.dict(os.environ, {'DEAI_HOME': ''}):
            self.assertEqual(spaces.context_of('p'), sc.empty())
            with self.assertRaises(spaces.SpacesError):
                spaces.change_context('p', {'op': 'folder-add', 'path': '/a'})

    def test_the_record_of_what_we_wrote(self):
        spaces.set_context_written('p', {'deny': ['x']})
        self.assertEqual(self.record()['contextWritten'], {'deny': ['x']})
        stamp = os.stat(spaces.registry_path()).st_mtime_ns
        spaces.set_context_written('p', {'deny': ['x']})
        self.assertEqual(os.stat(spaces.registry_path()).st_mtime_ns, stamp)
        spaces.set_context_written('p', {})
        self.assertNotIn('contextWritten', self.record())


if __name__ == '__main__':
    unittest.main()
