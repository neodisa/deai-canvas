"""Маршрут «Знайти контекст» і «Додати вибране» (D3 T3). Сервер у процесі, тимчасові HOME і DEAI_HOME."""
import contextlib
import io
import json
import os
import re
import socket
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_context_serve as base  # noqa: E402
import context_find  # noqa: E402

serve, space_context, spaces = base.serve, base.space_context, base.spaces
spaces_guard = base.spaces_guard


def setUpModule():
    global _REAL, _HOME
    _REAL = spaces_guard.snapshot()
    _HOME = mock.patch.dict(os.environ, {'DEAI_HOME': tempfile.mkdtemp(prefix='context-find-')})
    _HOME.start()
    base.setUpModule()


def tearDownModule():
    base.tearDownModule()
    _HOME.stop()
    spaces_guard.assert_untouched(_REAL)


class Find(base.Case):
    def setUp(self):
        super().setUp()
        patched = mock.patch.dict(os.environ)
        patched.start()
        self.addCleanup(patched.stop)
        os.environ.pop('CLAUDE_CONFIG_DIR', None)
        patient = mock.patch.object(space_context, 'PROBE_S', 30)     # спільний тимчасовий каталог буває повільним
        patient.start()
        self.addCleanup(patient.stop)
        limit = mock.patch.object(serve.context_find.find, '__defaults__', (60,))
        limit.start()
        self.addCleanup(limit.stop)
        self.config = os.path.join(os.path.expanduser('~'), '.claude.json')
        self.record(self.repo)

    def record(self, *paths):
        with open(self.config, 'w') as f:
            json.dump({'oauthAccount': 'SECRET-ACCOUNT', 'projects': {p: {'history': ['SECRET-TALK']} for p in paths}}, f)
        self.addCleanup(lambda: os.path.exists(self.config) and os.remove(self.config))

    def find(self):
        return self.jget(f'/api/space-find?space={self.p_id}')

    def add(self, folders=(), skills=(), pipeline=None):
        return self.change(op='add-many', folders=list(folders), skills=list(skills), pipeline=pipeline)

    def test_the_route_answers_with_offers_and_nothing_else_of_the_file(self):
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            st, d = self.find()
        self.assertEqual((st, d['ok'], d['space'], d['seen']), (200, True, self.p_id, 1))
        self.assertEqual([f['path'] for f in d['folders']], [self.repo])
        self.assertNotIn('SECRET', json.dumps(d) + err.getvalue())
        self.assertEqual(self.context()['folders'], [], 'пошук нічого не додає')

    def test_instructions_of_the_space_tick_a_folder(self):
        with open(os.path.join(self.p_path, 'AGENTS.md'), 'w') as f:
            f.write('Код у zz-private-repo.\n')
        self.assertEqual(self.find()[1]['folders'][0]['why'], 'agents')

    def test_instructions_read_only_in_part_or_not_at_all_tick_nothing(self):
        agents = os.path.join(self.p_path, 'AGENTS.md')
        for body in (b'zz-private-repo\n' + b'x' * 70000, b'\xcd\xe5 zz-private-repo\n'):
            with open(agents, 'wb') as f:
                f.write(body)
            row = self.find()[1]['folders'][0]
            self.assertEqual((row['path'], row['tick'], row['why']), (self.repo, False, ''), body[:20])

    def test_folders_of_tasks_and_of_other_spaces_are_not_offered(self):
        other_dir = os.path.join(os.path.dirname(self.repo), 'zz-other-space')      # звичайна тека: інші правила її не відсіюють
        os.makedirs(other_dir, exist_ok=True)
        with open(os.path.join(other_dir, 'CLAUDE.md'), 'w') as f:
            f.write('x')
        reg = spaces.read_registry()
        other = next(s for s in reg['spaces'] if s['id'] != self.p_id and s.get('path'))
        was = other['path']

        def put(path):
            now = spaces.read_registry()
            next(s for s in now['spaces'] if s['id'] == other['id'])['path'] = path
            with open(spaces.registry_path(), 'w') as f:
                json.dump(now, f)
        self.addCleanup(put, was)
        put(other_dir)
        self.record(self.repo, other_dir)
        self.assertEqual([f['path'] for f in self.find()[1]['folders']], [self.repo])

    def test_the_tasks_of_another_space_that_do_not_answer_hold_nothing_up_and_its_folder_stays_foreign(self):
        other_dir = os.path.join(os.path.dirname(self.repo), 'zz-silent-space')
        os.makedirs(other_dir, exist_ok=True)
        with open(os.path.join(other_dir, 'CLAUDE.md'), 'w') as f:
            f.write('x')
        reg = spaces.read_registry()
        other = next(s for s in reg['spaces'] if s['id'] != self.p_id and s.get('path'))
        was = other['path']

        def put(path):
            now = spaces.read_registry()
            next(s for s in now['spaces'] if s['id'] == other['id'])['path'] = path
            with open(spaces.registry_path(), 'w') as f:
                json.dump(now, f)
        self.addCleanup(put, was)
        put(other_dir)
        self.record(self.repo, other_dir)
        release = threading.Event()
        self.addCleanup(release.set)
        real = space_context.env_for

        def env_for(sp):
            if sp.get('path') == other_dir:
                release.wait(30)
            return real(sp)
        with mock.patch.object(space_context, 'env_for', env_for), mock.patch.object(space_context, 'PROBE_S', 2):
            started = time.monotonic()
            st, d = self.find()
        self.assertEqual((st, [f['path'] for f in d['folders']]), (200, [self.repo]))
        self.assertLess(time.monotonic() - started, 20)

    def test_a_config_that_does_not_answer_is_said_as_a_failure(self):
        with mock.patch.object(context_find, 'find', side_effect=space_context.Slow()):
            st, d = self.find()
        self.assertEqual((st, d), (200, {'ok': False, 'code': 'find-timeout'}))

    def test_a_foreign_page_reads_nothing(self):
        st, text = self.get(f'/api/space-find?space={self.p_id}', headers={'Origin': 'http://evil.example'})
        self.assertEqual(st, 403, text)

    def test_folders_added_in_bulk_get_their_rules_though_their_state_is_read_late(self):
        self.connect()
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(space_context, 'PROBE_S', 1), mock.patch.object(space_context, 'folder_state', lambda p, e: release.wait(30) and 'ok'):
            st, d = self.add([self.repo])
        self.assertEqual((st, d['settings']), (200, 'ok'), d)
        self.assertEqual(self.rules()['allow'], [f'Read(/{self.repo}/**)'])
        release.set()

    def connect(self):
        serve.agent_clients.connect(self.p_path, 'claude', serve.agent_clients.ctx(self.port, serve.UPDATER_ROOT, self.p_id))

    def rules(self):
        with open(os.path.join(self.p_path, '.claude', 'settings.local.json'), encoding='utf-8') as f:
            return json.load(f).get('permissions', {})

    def test_everything_ticked_is_added_in_one_change(self):
        st, d = self.add([self.repo], [{'name': 'check', 'from': self.repo}], {'name': 'check', 'from': self.repo})
        self.assertEqual(st, 200, d)
        self.assertEqual(([f['path'] for f in d['folders']], d['rev'], d['pipeline']), ([self.repo], 1, {'name': 'check', 'from': self.repo}))

    def test_one_bad_row_and_nothing_is_added_and_the_row_is_named(self):
        gone = os.path.join(os.path.dirname(self.repo), 'gone')
        st, d = self.add([self.repo, gone])
        self.assertEqual((st, d['ok'], d['code']), (200, False, 'add-refused'))
        self.assertEqual(d['rows'], [{'path': gone, 'code': 'path-missing'}])
        self.assertEqual(self.context()['folders'], [])

    def test_over_the_limit_nothing_is_added_and_the_limit_is_named(self):
        st, d = self.add([self.repo] * 11)
        self.assertEqual((st, d['code']), (400, 'too-many'), d)
        st, d = self.add([self.repo], [{'name': f's-{i}', 'from': 'user'} for i in range(21)])
        self.assertEqual((st, d['code']), (400, 'too-many-skills'), d)
        self.assertEqual(self.context()['folders'], [])

    def test_a_skill_that_cannot_be_added_is_named_and_nothing_is_added(self):
        rows = [{'name': 'check', 'from': '/w/not-picked'}, {'name': 'check', 'from': self.repo}, {'name': 'b ad', 'from': 'user'}]
        st, d = self.add([self.repo], rows)
        self.assertEqual((st, d['ok'], d['code']), (200, False, 'add-refused'), d)
        self.assertEqual(d['rows'], [{'name': 'check', 'from': '/w/not-picked', 'code': 'bad-skill'}, {'name': 'b ad', 'from': 'user', 'code': 'bad-skill'}])
        self.assertEqual(self.context()['folders'], [])

    def test_what_another_window_added_meanwhile_is_not_an_error_and_a_pipeline_is_not_replaced(self):
        self.fill()
        st, d = self.add([self.repo], [{'name': 'check', 'from': self.repo}], {'name': 'check', 'from': self.repo})
        self.assertEqual((st, len(d['folders']), d['rev']), (200, 1, 3))
        self.change(op='skill-add', name='other-one', **{'from': 'user'})
        st, d = self.add([], [{'name': 'other-one', 'from': 'user'}], {'name': 'other-one', 'from': 'user'})
        self.assertEqual(d['pipeline'], {'name': 'check', 'from': self.repo})

    def test_the_limits_hold_for_what_is_already_there_and_before_any_disk_read(self):
        root = os.path.dirname(self.repo)
        dirs = [os.path.join(root, f'n-{i}') for i in range(11)]
        for d_ in dirs[:9]:
            os.makedirs(d_, exist_ok=True)
        self.assertEqual(self.add(dirs[:9])[0], 200)
        st, d = self.add([self.repo, os.path.join(root, 'n-0')], [])
        self.assertEqual((st, len(d['folders'])), (200, 10))
        os.makedirs(dirs[9], exist_ok=True)
        st, d = self.add([dirs[9]])
        self.assertEqual((st, d['code']), (400, 'too-many'))
        st, d = self.add([os.path.join(root, f'gone-{i}') for i in range(11)])
        self.assertEqual((st, d['code']), (400, 'too-many'), 'довгий перелік не читається з диска')
        st, d = self.add([], [{'name': f's-{i}', 'from': 'user'} for i in range(21)])
        self.assertEqual((st, d['code']), (400, 'too-many-skills'))

    def test_a_pipeline_that_was_not_picked_is_not_set(self):
        st, d = self.add([self.repo], [], {'name': 'check', 'from': self.repo})
        self.assertEqual((st, d['pipeline']), (200, None))

    def test_the_read_answers_once(self):
        with socket.create_connection(('127.0.0.1', self.port), timeout=5) as s:
            s.sendall(f'GET /api/space-find?space={self.p_id} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\nConnection: close\r\n\r\n'.encode())
            data = b''.join(iter(lambda: s.recv(65536), b''))
        self.assertEqual(re.findall(rb'HTTP/1\.\d (\d{3})', data), [b'200'])

    def test_a_bad_body_is_refused(self):
        for bad in ({'folders': 'x', 'skills': []}, {'folders': [1], 'skills': []}, {'folders': [], 'skills': ['x']}, {'folders': []}):
            st, d = self.change(op='add-many', **bad)
            self.assertEqual((st, d['code']), (400, 'bad-op'), bad)


if __name__ == '__main__':
    unittest.main()
