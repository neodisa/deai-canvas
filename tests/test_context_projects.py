"""Звідки «Знайти контекст» бере теки (D3 T1): ключі `projects` із `.claude.json` і дати з `projects/`. Лише вигадана домівка."""
import datetime
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))

import context_projects as cp  # noqa: E402


class Case(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='ctx prj '))
        self.addCleanup(shutil.rmtree, self.home, True)
        env = mock.patch.dict(os.environ, {'HOME': self.home})
        env.start()
        self.addCleanup(env.stop)
        os.environ.pop('CLAUDE_CONFIG_DIR', None)

    def put(self, rel, data):
        path = os.path.join(self.home, *rel.split('/'))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(data if isinstance(data, str) else json.dumps(data))
        return path

    def session(self, path, days, name='a.jsonl'):
        f = self.put(f'.claude/projects/{cp.dir_name(path)}/{name}', 'SECRET conversation')
        #: Полудень того календарного дня: `time.time() - days * 86400` біля півночі через переведення годинника дає інший день.
        when = datetime.datetime.combine(datetime.date.today() - datetime.timedelta(days), datetime.time(12)).timestamp()
        os.utime(f, (when, when))


class Paths(Case):
    def test_only_the_keys_of_projects_come_out(self):
        self.put('.claude.json', {'oauthAccount': {'email': 'SECRET'}, 'projects': {'/w/a': {'history': ['SECRET']}, '/w/b c': {}}})
        got = cp.project_paths(self.home)
        self.assertEqual(got, ['/w/a', '/w/b c'])
        self.assertNotIn('SECRET', repr(got))

    def test_the_config_dir_moves_both(self):
        other = os.path.join(self.home, 'cfg')
        self.put('.claude.json', {'projects': {'/w/home': {}}})
        self.put('cfg/.claude.json', {'projects': {'/w/cfg': {}}})
        with mock.patch.dict(os.environ, {'CLAUDE_CONFIG_DIR': other}):
            self.assertEqual(cp.project_paths(self.home), ['/w/cfg'])
            self.assertEqual(cp.sessions_dir(self.home), os.path.join(other, 'projects'))
        self.assertEqual(cp.sessions_dir(self.home), os.path.join(self.home, '.claude', 'projects'))

    def test_a_form_we_do_not_know_means_nothing_found(self):
        for data in ('', '{', '[1]', '{"projects": []}', '{"projects": "x"}', '{}', '\x00', '{"a":' * 100000):
            self.put('.claude.json', data)
            self.assertEqual(cp.project_paths(self.home), [], data[:20])
        os.remove(os.path.join(self.home, '.claude.json'))
        self.assertEqual(cp.project_paths(self.home), [])

    def test_projects_as_a_list_gives_nothing(self):
        self.put('.claude.json', {'projects': ['/w/a', '/w/b']})
        self.assertEqual(cp.project_paths(self.home), [])

    def test_keys_that_are_not_usable_paths_are_left_out(self):
        self.put('.claude.json', {'projects': {'relative': {}, '/w/*': {}, '/w/two\nlines': {}, '/w/ok': {}}})
        self.assertEqual(cp.project_paths(self.home), ['/w/ok'])

    def test_a_huge_file_is_not_read(self):
        self.put('.claude.json', {'projects': {'/w/a': {}}})
        with mock.patch.object(cp, 'CONFIG_MAX', 10):
            self.assertEqual(cp.project_paths(self.home), [])


class Days(Case):
    def test_the_newest_session_file_gives_the_day_and_no_file_is_opened(self):
        self.session('/w/a', 30, 'old.jsonl')
        self.session('/w/a', 1, 'new.jsonl')
        self.session('/w/a', 0, 'notes.txt')
        self.session('/w/b', 0)
        self.put(f'.claude/projects/{cp.dir_name("/w/c")}/memory/MEMORY.md', 'x')
        with mock.patch('builtins.open', side_effect=AssertionError('opened')):
            got = cp.used_days(['/w/a', '/w/b', '/w/c', '/w/d'], cp.sessions_dir(self.home))
        self.assertEqual(got, {'/w/a': 1, '/w/b': 0, '/w/c': None, '/w/d': None})

    def test_a_session_file_that_is_a_link_gives_no_day(self):
        self.session('/w/a', 30)
        fresh = self.put('elsewhere.jsonl', 'x')
        os.symlink(fresh, os.path.join(self.home, '.claude', 'projects', cp.dir_name('/w/a'), 'link.jsonl'))
        self.assertEqual(cp.used_days(['/w/a'], cp.sessions_dir(self.home)), {'/w/a': 30})

    def test_the_directory_name_is_the_documented_one(self):
        self.assertEqual(cp.dir_name('/home/user/work/my-repo'), '-home-user-work-my-repo')
        self.assertEqual(cp.dir_name('/w/my repo.v2'), '-w-my-repo-v2')

    def test_two_paths_with_one_name_and_a_long_path_have_no_date(self):
        long = '/w/' + 'x' * 205
        self.session('/w/a.b', 1)
        self.session(long, 1)
        got = cp.used_days(['/w/a.b', '/w/a b', long], cp.sessions_dir(self.home))
        self.assertEqual(got, {'/w/a.b': None, '/w/a b': None, long: None})


if __name__ == '__main__':
    unittest.main()
