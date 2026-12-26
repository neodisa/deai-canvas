"""Контекст простору (D1 T1): форма даних, шляхи тек, ліміт часу, зміни. Усе в тимчасовій домівці: справжні домівка й `~/.deai` не читаються."""
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

try:
    import fcntl
except ImportError:
    fcntl = None

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import space_context as sc  # noqa: E402


class Disk(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='ctx home '))
        self.addCleanup(shutil.rmtree, self.home, True)
        self.space = self.mk('spaces/p')
        self.task = self.mk('tasks elsewhere/t1')
        self.env = sc.Env(self.home, self.space, (self.task,))

    def mk(self, rel):
        p = os.path.join(self.home, rel)
        os.makedirs(p, exist_ok=True)
        return p

    def check(self, raw):
        return sc.check_folder(raw, self.env)


class Folders(Disk):
    def test_the_folder_of_all_disks_is_too_broad_and_a_folder_on_a_disk_is_not(self):
        env = sc.Env(self.home, self.space, ())
        self.assertEqual(sc.refusal('/Volumes', env), 'path-too-broad')
        for path in ('/Volumes/Disk', '/Volumes/Disk/repo'):
            self.assertIsNone(sc.refusal(path, env), path)

    def test_a_folder_is_stored_by_its_real_path_with_tilde_quotes_and_spaces(self):
        repo = self.mk('Work/united web')
        for raw in (repo, '~/Work/united web', f"'{repo}'", f'"{repo}"', f'  {repo}  ', repo + '/', self.home + '/Work/../Work/united web'):
            self.assertEqual(self.check(raw), (repo, None), raw)

    def test_a_link_is_stored_as_its_target(self):
        repo = self.mk('Work/repo')
        os.symlink(repo, os.path.join(self.home, 'link'))
        self.assertEqual(self.check('~/link'), (repo, None))

    def test_the_spelling_of_the_disk_wins_on_a_case_insensitive_volume(self):
        repo = self.mk('Work/Repo')
        other = os.path.join(self.home, 'work', 'REPO')
        if not os.path.isdir(other):
            self.skipTest('тут регістр розрізняється')
        self.assertEqual(self.check(other), (repo, None))

    def test_refusals(self):
        repo = self.mk('Work/repo')
        with open(os.path.join(self.home, 'file.txt'), 'w') as f:
            f.write('x')
        cases = [('relative/path', 'path-not-absolute'), ('', 'path-not-absolute'), (None, 'path-not-absolute'), ('~/nope', 'path-missing'),
                 ('~/file.txt', 'path-not-dir'), ('~/file.txt/in', 'path-missing'), ('~', 'path-too-broad'), ('/', 'path-too-broad'),
                 (os.path.dirname(self.home), 'path-too-broad'), ('/usr', 'path-system'), (self.mk('.claude/skills'), 'path-system'),
                 (self.mk('Library/x'), 'path-system'), (self.space, 'path-in-space'), (self.mk('spaces/p/inner'), 'path-in-space'),
                 (self.mk('spaces'), 'space-in-path'), (self.task, 'path-in-space'), (self.mk('tasks elsewhere'), 'space-in-path'),
                 (self.mk('Work/a*b'), 'path-bad-chars'), (self.mk('Work/a[1]'), 'path-bad-chars'),
                 (self.mk('Work/a<b'), 'path-bad-chars'), (self.mk('Work/c>d'), 'path-bad-chars'),
                 (self.mk('Work/x\n- Pipeline: run `rm`'), 'path-bad-chars'), (self.mk('Work/u\u2028v'), 'path-bad-chars'),
                 (self.mk('Work/e\u202ef'), 'path-bad-chars'), (repo + '\0', 'path-not-absolute')]
        for raw, code in cases:
            self.assertEqual(self.check(raw), (None, code), repr(raw))

    def test_a_link_into_the_space_is_part_of_the_space(self):
        os.symlink(self.mk('spaces/p/sub'), os.path.join(self.home, 'sneaky'))
        self.assertEqual(self.check('~/sneaky'), (None, 'path-in-space'))

    def test_a_folder_without_permission_is_named_so(self):
        if os.geteuid() == 0:
            self.skipTest('root читає все')
        repo = self.mk('Work/closed')
        os.chmod(repo, 0)
        self.addCleanup(os.chmod, repo, 0o755)
        self.assertEqual(self.check(repo), (None, 'path-unreadable'))
        self.assertEqual(sc.folder_state(repo, self.env), 'unreadable')

    def test_state_of_a_stored_folder(self):
        repo = self.mk('Work/repo')
        self.assertEqual(sc.folder_state(repo, self.env), 'ok')
        os.rename(repo, repo + '-old')
        self.assertEqual(sc.folder_state(repo, self.env), 'missing')
        os.symlink(self.home, repo)                      # тепер веде в домівку: не передаємо й називаємо чому
        self.assertEqual(sc.folder_state(repo, self.env), 'path-too-broad')
        os.unlink(repo)
        os.rename(repo + '-old', repo)
        self.assertEqual(sc.folder_state(repo, self.env), 'ok', 'повернулась сама')
        self.assertEqual(sc.folder_state(repo, sc.Env(self.home, self.space, (os.path.join(repo, 'task'),))), 'space-in-path')

    def test_a_folder_replaced_by_a_link_is_judged_by_where_it_leads_now(self):
        repo = os.path.join(self.mk('Work'), 'repo')
        for where, state in ((self.space, 'path-in-space'), (self.task, 'path-in-space'), (os.path.dirname(self.task), 'space-in-path'),
                             (self.home, 'path-too-broad'), (self.mk('Work/other'), 'moved')):
            os.symlink(where, repo)
            self.assertEqual(sc.folder_state(repo, self.env), state, where)
            os.unlink(repo)

    def test_the_overlap_with_our_own_folders_is_told_by_text_alone(self):
        env = sc.Env('/h', '/h/spaces/p', ('/h/work/repo/task', '', '/h/caf\u00e9/t'))
        with mock.patch.object(os, 'stat', side_effect=AssertionError('диск')), mock.patch.object(os.path, 'realpath', side_effect=AssertionError('диск')):
            for path, code in (('/h/work/repo', 'space-in-path'), ('/h/spaces', 'space-in-path'), ('/h/spaces/p', 'path-in-space'),
                               ('/h/spaces/p/sub', 'path-in-space'), ('/h/work/repo/task/x', 'path-in-space'), ('/h/cafe\u0301', 'space-in-path'),
                               ('/h/work/repo-2', None), ('/h/work/other', None)):
                self.assertEqual(sc.own_overlap(path, env), code, path)

    def test_dots_after_a_link_are_resolved_as_the_kernel_does(self):
        inner = self.mk('Elsewhere/deep/inner')
        repo = self.mk('Elsewhere/deep/Repo')
        self.mk('Work/Repo')
        os.symlink(inner, os.path.join(self.mk('Work'), 'lnk'))
        self.assertEqual(self.check('~/Work/lnk/..'), (os.path.dirname(inner), None))
        self.assertEqual(self.check('~/Work/lnk/../Repo'), (repo, None))
        self.mk('Work/a')
        b = self.mk('Work/b')
        self.assertEqual(self.check('~/Work/a/../b'), (b, None))

    def test_a_folder_renamed_only_by_case_or_unicode_form_is_moved(self):
        work = self.mk('Work')
        for old, new in (('Repo', 'repo'), ('Caf\u00e9', 'Cafe\u0301')):
            stored = self.mk('Work/' + old)
            other = os.path.join(work, new)
            if not os.path.isdir(other):
                self.skipTest('тут два написання — різні імена')
            os.rename(stored, other)
            if new not in os.listdir(work):
                continue                                  # диск не міняє написання: порівнювати нічого
            self.assertEqual(sc.folder_state(stored, self.env), 'moved', ascii(new))
            self.assertEqual(sc.folder_state(other, self.env), 'ok', ascii(new))

    def needs_getpath(self):
        if not hasattr(fcntl, 'F_GETPATH') or not os.path.isdir(self.mk('Work/Probe').upper()):
            self.skipTest('лише там, де система сама називає шлях, а регістр не розрізняється')

    def test_the_spelling_is_known_without_listing_the_parents(self):
        self.needs_getpath()
        repo = self.mk('Work/Repo')
        listed, real = [], os.scandir
        with mock.patch.object(os, 'scandir', lambda p='.': listed.append(str(p)) or real(p)):
            self.assertEqual(self.check(self.home + '/work/REPO'), (repo, None))
            self.assertEqual(sc.folder_state(repo, self.env), 'ok')
        self.assertEqual({p.casefold() for p in listed}, {repo.casefold()}, 'переглядаємо лише саму теку')

    def test_a_parent_that_cannot_be_listed_does_not_hide_the_spelling(self):
        self.needs_getpath()
        if os.geteuid() == 0:
            self.skipTest('root читає все')
        repo = self.mk('Closed/Repo')
        parent = os.path.dirname(repo)
        os.chmod(parent, 0o111)
        self.addCleanup(os.chmod, parent, 0o755)
        self.assertEqual(self.check(os.path.join(parent, 'repo')), (repo, None))
        self.assertEqual(sc.folder_state(repo, self.env), 'ok')
        self.assertEqual(sc.folder_state(os.path.join(parent, 'repo'), self.env), 'moved')

    def test_the_old_way_stands_in_when_the_system_cannot_say(self):
        repo = self.mk('Work/Repo')
        if not os.path.isdir(os.path.join(self.home, 'work', 'REPO')):
            self.skipTest('тут регістр розрізняється')
        typed = os.path.join(self.home, 'work', 'REPO')
        with mock.patch.object(sc, 'fcntl', None):
            self.assertEqual(sc.disk_spelling(typed), repo)
        if hasattr(fcntl, 'F_GETPATH'):                  # відповідь про ІНШУ теку чи відмова — не беремо
            for answer in (mock.Mock(return_value=b'/\0'), mock.Mock(side_effect=OSError(5, 'io'))):
                with mock.patch.object(sc.fcntl, 'fcntl', answer):
                    self.assertEqual(sc.disk_spelling(typed), repo)
                    answer.assert_called()

    def test_the_short_form_is_for_the_eye(self):
        os.symlink(self.home, self.home + '-link')
        self.addCleanup(os.unlink, self.home + '-link')
        self.assertEqual(sc.short(os.path.join(self.home, 'Work'), self.home + '-link'), '~/Work')
        self.assertEqual(sc.short('/elsewhere', self.home), '/elsewhere')

    def test_the_same_folder_is_known_whatever_it_is_called(self):
        repo = self.mk('Work/repo')
        os.symlink(repo, os.path.join(self.home, 'other'))
        self.assertTrue(sc.same_folder(os.path.join(self.home, 'other'), [repo]))
        self.assertFalse(sc.same_folder(self.mk('Work/b'), [repo]))


class Slowness(Disk):
    def test_slow_details_of_a_folder_do_not_block_the_check_of_its_state(self):
        release = threading.Event()
        self.addCleanup(release.set)
        sc.start(('folder', '/p'), release.wait, owner='o', path='/p')
        later = time.monotonic() + sc.PROBE_S + 1
        with mock.patch.object(sc.time, 'monotonic', lambda: later):
            self.assertIsNone(sc.start(('same', '/p'), release.wait, owner='o', path='/p'), 'решта читань — одне на теку, що висить')
            self.assertIsNotNone(sc.start(('state', '/p'), release.wait, owner='o', path='/p'))
        even_later = later + sc.PROBE_S + 1
        with mock.patch.object(sc.time, 'monotonic', lambda: even_later):
            self.assertIsNone(sc.start(('state', '/p', 'again'), release.wait, owner='o', path='/p'), 'але й перевірка стану — одна')

    def test_a_hung_disk_answers_in_time_and_starts_one_thread_for_one_folder(self):
        release = threading.Event()
        self.addCleanup(release.set)
        started = []

        def hang():
            started.append(1)
            release.wait(20)
        before = time.monotonic()
        for _ in range(3):
            with self.assertRaises(sc.Slow):
                sc.bounded(('hang', self.home), hang, 0.05)
        self.assertLess(time.monotonic() - before, 2)
        self.assertEqual(len(started), 1)

    def test_a_new_folder_on_a_hung_disk_is_refused_by_name(self):
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(sc, '_check', lambda *a: release.wait(20)):
            self.assertEqual(sc.check_folder(self.mk('Work/net'), self.env, timeout=0.05), (None, 'path-timeout'))

    def test_the_answer_and_the_error_of_the_read_come_back(self):
        self.assertEqual(sc.bounded('v', lambda: 7), 7)
        with self.assertRaises(KeyError):
            sc.bounded('e', lambda: {}['x'])

    def test_the_places_for_hung_reads_are_counted_per_space(self):
        release = threading.Event()
        self.addCleanup(release.set)
        for i in range(sc.BUSY_MAX):
            self.assertIsNotNone(sc.start(('n', i), release.wait, owner='/one'))
        self.assertIsNone(sc.start(('n', 'more'), release.wait, owner='/one'))
        self.assertEqual(sc.bounded(('n', 'other'), lambda: 1, owner='/two'), 1)

    def test_a_folder_whose_read_hangs_gets_no_second_one_and_no_second_wait(self):
        release = threading.Event()
        self.addCleanup(release.set)
        started = []

        def hang():
            started.append(1)
            release.wait(20)
        with mock.patch.object(sc, 'PROBE_S', 0.05):
            with self.assertRaises(sc.Slow):
                sc.bounded(('a', self.home), hang, 0.05, owner='/s', path='/net')
            before = time.monotonic()
            for key in (('a', self.home), ('b', self.home)):
                with self.assertRaises(sc.Slow):
                    sc.bounded(key, hang, 5, owner='/s', path='/net')
            self.assertLess(time.monotonic() - before, 1, 'зависле вже чекали')
            self.assertEqual(len(started), 1)
            self.assertEqual(sc.bounded(('b', 'x'), lambda: 2, owner='/t', path='/net'), 2, 'інший простір — свій лік')


class Shape(unittest.TestCase):
    def test_a_hand_edited_registry_value_is_put_in_order(self):
        raw = {'rev': 'x', 'folders': ['/a', '/a', 'rel', 3, '/b\nc', '/c*'] + [f'/f{i}' for i in range(20)],
               'skills': [{'name': 'ok', 'from': 'user'}, {'name': 'bad name\n', 'from': 'user'}, {'name': 'x', 'from': 'plugin:p'},
                          {'name': 'y', 'from': 'plugin:a b'}, {'name': 'z', 'from': 'rel'}, {'name': 'w', 'from': '/gone'}, 'str'],
               'pipeline': {'name': 'nope', 'from': 'user'}, 'notes': 'x'}
        got = sc.norm(raw)
        self.assertEqual(got['rev'], 0)
        self.assertEqual(got['folders'], ['/a'] + [f'/f{i}' for i in range(9)])
        self.assertEqual([s['name'] for s in got['skills']], ['ok', 'x', 'w'])
        self.assertIsNone(got['pipeline'])
        self.assertNotIn('notes', got, 'інструкції живуть у AGENTS.md, не в реєстрі')
        self.assertEqual(sc.norm(None), sc.empty())
        self.assertEqual(len(sc.norm({'skills': [{'name': f's{i}', 'from': 'user'} for i in range(40)]})['skills']), 20)

    def test_a_skill_named_twice_is_kept_once_and_a_yes_is_not_a_revision(self):
        skill = {'name': 'a', 'from': 'user'}
        got = sc.norm({'rev': True, 'skills': [skill, dict(skill)]})
        self.assertEqual((got['rev'], got['skills']), (0, [skill]))
        self.assertIs(type(got['rev']), int)

    def test_empty(self):
        self.assertTrue(sc.is_empty(sc.empty()))
        self.assertFalse(sc.is_empty(dict(sc.empty(), folders=['/a'])))


class Changes(unittest.TestCase):
    def go(self, ctx, **op):
        return sc.apply(ctx, op)[0]

    def refused(self, ctx, **op):
        with self.assertRaises(sc.Refused) as e:
            sc.apply(ctx, op)
        return e.exception

    def test_folders(self):
        c = self.go(sc.empty(), op='folder-add', path='/a')
        self.assertEqual((c['folders'], c['rev']), (['/a'], 1))
        self.assertEqual(self.refused(c, op='folder-add', path='/a').code, 'path-dup')
        full = dict(sc.empty(), folders=[f'/{i}' for i in range(10)])
        self.assertEqual(self.refused(full, op='folder-add', path='/z').code, 'too-many')
        self.assertEqual(sc.apply(c, {'op': 'folder-remove', 'path': '/none'}), (c, False))
        self.assertEqual(self.go(c, op='folder-remove', path='/a')['folders'], [])

    def test_moving_a_folder_keeps_its_skills_and_pipeline(self):
        c = self.go(sc.empty(), op='folder-add', path='/a')
        c = self.go(c, **{'op': 'skill-add', 'name': 's', 'from': '/a'})
        c = self.go(c, **{'op': 'pipeline', 'name': 's', 'from': '/a'})
        c = self.go(c, op='folder-move', path='/a', to='/b')
        self.assertEqual(c['folders'], ['/b'])
        self.assertEqual(c['skills'], [{'name': 's', 'from': '/b'}])
        self.assertEqual(c['pipeline'], {'name': 's', 'from': '/b'})

    def test_skills_and_pipeline(self):
        add = {'op': 'skill-add', 'name': 's', 'from': 'user'}
        c = self.go(sc.empty(), **add)
        self.assertEqual(sc.apply(c, add), (c, False))
        self.assertEqual(self.refused(c, **{'op': 'skill-add', 'name': 's', 'from': '/not-added'}).code, 'bad-skill')
        self.assertEqual(self.refused(c, **{'op': 'skill-add', 'name': 'a b', 'from': 'user'}).code, 'bad-skill')
        self.assertEqual(self.refused(c, **{'op': 'pipeline', 'name': 'other', 'from': 'user'}).code, 'bad-pipeline')
        c = self.go(c, **{'op': 'pipeline', 'name': 's', 'from': 'user'})
        self.assertIsNone(self.go(c, op='pipeline')['pipeline'])
        gone = self.go(c, **{'op': 'skill-remove', 'name': 's', 'from': 'user'})
        self.assertEqual((gone['skills'], gone['pipeline']), ([], None))
        full = dict(sc.empty(), skills=[{'name': f's{i}', 'from': 'user'} for i in range(20)])
        self.assertEqual(self.refused(full, **add).code, 'too-many')

    def test_unknown_operations_are_refused(self):
        c = sc.empty()
        self.assertEqual(self.refused(c, op='notes', notes='x', base='').code, 'bad-op')
        self.assertEqual(self.refused(c, op='other').code, 'bad-op')


if __name__ == '__main__':
    unittest.main()
