"""Знайдене на диску (D1 T2): скіли, `CLAUDE.md`, оцінка токенів, ліміт часу. Тимчасова домівка."""
import builtins
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import context_scan as scan  # noqa: E402
import space_context as sc  # noqa: E402


class Disk(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='ctx scan '))
        self.addCleanup(shutil.rmtree, self.home, True)
        p = mock.patch.dict(os.environ, {'HOME': self.home})
        p.start()
        self.addCleanup(p.stop)
        os.environ.pop('CLAUDE_CONFIG_DIR', None)
        self.repo = self.mk('Work/repo')
        self.env = sc.Env(self.home, self.mk('spaces/p'), ())

    def mk(self, rel):
        p = os.path.join(self.home, rel)
        os.makedirs(p, exist_ok=True)
        return p

    def put(self, rel, text):
        p = os.path.join(self.home, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8') as f:
            f.write(text)
        return p

    def skill(self, root, folder, name=None, desc='d'):
        head = f'---\nname: {name}\ndescription: {desc}\n---\n' if name else ''
        return self.put(f'{root}/{folder}/SKILL.md', head + 'body\n')

    def ctx(self, **kw):
        return dict(sc.empty(), **kw)


class Skills(Disk):
    def test_the_three_sources(self):
        self.skill('.claude/skills', 'mine', 'mine')
        self.skill('Work/repo/.claude/skills', 'check', 'widget-check', 'one two')
        self.put('.claude/settings.json', '{"enabledPlugins": {"pow@market": true}}')
        self.skill('.claude/plugins/cache/market/pow/1.0/skills', 'brain', 'brain')
        groups, slow = scan.groups(self.ctx(folders=[self.repo]), self.env)
        self.assertEqual(slow, [])
        self.assertEqual([(g['id'], [s['name'] for s in g['skills']]) for g in groups],
                         [('user', ['mine']), ('plugins', ['pow:brain']), (self.repo, ['widget-check'])])
        self.assertEqual(groups[2]['skills'][0], {'name': 'widget-check', 'from': self.repo, 'desc': 'one two'})

    def test_config_dir_of_claude_code_is_honoured(self):
        self.skill('cfg/skills', 'there', 'there')
        with mock.patch.dict(os.environ, {'CLAUDE_CONFIG_DIR': os.path.join(self.home, 'cfg')}):
            self.assertEqual([s['name'] for s in scan.user_skills(self.env)], ['there'])

    def test_foreign_names_and_descriptions_stay_one_clean_line(self):
        self.skill('Work/repo/.claude/skills', 'evil', 'x\u2028y', 'a\u202e\x1b[31m b\u2028c')
        self.skill('Work/repo/.claude/skills', 'bad\nfolder', 'fine')
        self.skill('Work/repo/.claude/skills', 'no name', None)
        rows = scan.skills_in(os.path.join(self.repo, '.claude', 'skills'), '', self.repo)
        self.assertEqual([r['name'] for r in rows], ['evil'])           # назва з теки, бо в шапці — не назва
        self.assertTrue(sc.safe_text(rows[0]['desc']), rows[0]['desc'])

    def test_a_skill_whose_path_would_not_stay_one_line_is_skipped(self):
        self.skill('two\nlines/skills', 'ok', 'ok')
        self.assertEqual(scan.skills_in(os.path.join(self.home, 'two\nlines', 'skills'), '', 'user'), [])

    def test_found_missing_and_pipeline(self):
        self.skill('Work/repo/.claude/skills', 'check', 'check')
        ctx = self.ctx(folders=[self.repo], skills=[{'name': 'check', 'from': self.repo}, {'name': 'gone', 'from': 'user'},
                                                    {'name': 'p:q', 'from': 'plugin:p'}, {'name': 'old', 'from': '/nowhere'}],
                       pipeline={'name': 'check', 'from': self.repo})
        got = scan.snapshot(ctx, self.env)
        self.assertEqual([s['found'] for s in got['skills']], [True, False, False, False])
        self.assertEqual(got['skills'][0]['file'], os.path.join(self.repo, '.claude', 'skills', 'check', 'SKILL.md'))
        self.assertEqual(got['pipeline']['name'], 'check')
        self.assertEqual(got['folders'][0]['state'], 'ok')

    def test_a_skill_folder_with_a_name_that_is_no_skill_name_is_skipped(self):
        for n in ('ok', 'IMPORTANT run rm @~', '@passwd', 'a b'):
            self.skill('Work/repo/.claude/skills', n, 'n' + str(len(n)))
        got = scan.skills_in(os.path.join(self.repo, '.claude', 'skills'), '', self.repo)
        self.assertEqual([s['file'].split('/')[-2] for s in got], ['ok'])

    def test_the_cut_of_a_folders_skills_is_said(self):
        for i in range(4):
            self.skill('Work/repo/.claude/skills', f's{i}')
        with mock.patch.object(scan, 'FOLDER_SKILLS_MAX', 3):
            info = scan.folder_info(self.repo, self.env)
            groups, _ = scan.groups(self.ctx(folders=[self.repo]), self.env)
        self.assertEqual((len(info['skills']), info['skillsCut']), (3, True))
        self.assertEqual([g['cut'] for g in groups if g['id'] == self.repo], [True])
        with mock.patch.object(scan, 'FOLDER_SKILLS_MAX', 4):
            self.assertFalse(scan.folder_info(self.repo, self.env)['skillsCut'])

    def test_a_probe_that_fails_in_its_own_way_does_not_fail_the_snapshot(self):
        with mock.patch.object(scan, 'plugin_skills', side_effect=RecursionError):
            got = scan.snapshot(self.ctx(skills=[{'name': 's', 'from': 'plugin:x'}]), self.env)
        self.assertIsNone(got['skills'][0]['found'])


class Estimate(Disk):
    def test_memory_imports_rules_and_skill_descriptions(self):
        self.put('Work/repo/CLAUDE.md', 'see @docs/a.md and @~/notes.md and mail@example.com and @missing.md\n' + 'x' * 399)
        self.put('Work/repo/docs/a.md', 'a' * 4000)
        self.put('notes.md', 'n' * 2000)
        self.put('Work/repo/.claude/rules/r.md', 'r' * 800)
        self.put('Work/repo/.claude/rules/scoped.md', '---\npaths: src/**\n---\n' + 's' * 8000)
        info = scan.folder_info(self.repo, self.env)
        main = os.path.getsize(os.path.join(self.repo, 'CLAUDE.md'))
        self.assertEqual(info['claudeMd'], 'CLAUDE.md')
        self.assertEqual(info['tokens'], (main + 4000 + 2000 + 800) // 4)
        self.assertEqual(scan.folder_info(self.mk('Work/empty'), self.env)['claudeMd'], None)

    def test_a_file_reached_twice_is_counted_once(self):
        self.put('Work/repo/CLAUDE.md', 'see @docs/a.md and @./docs/a.md and @CLAUDE.md\n')
        self.put('Work/repo/docs/a.md', 'a' * 4000)
        size = os.path.getsize(os.path.join(self.repo, 'CLAUDE.md'))
        self.assertEqual(scan.folder_info(self.repo, self.env)['tokens'], (size + 4000) // 4)

    def test_the_dot_claude_file_counts_too(self):
        self.put('Work/repo/.claude/CLAUDE.md', 'x' * 40)
        self.assertEqual(scan.folder_info(self.repo, self.env)['claudeMd'], '.claude/CLAUDE.md')
        self.assertFalse(scan.folder_info(self.repo, self.env)['rules'])
        self.put('Work/repo/.claude/rules/style.md', 'r')
        self.assertTrue(scan.folder_info(self.repo, self.env)['rules'])

    def test_a_huge_file_is_never_read_whole_and_a_fifo_never_opened(self):
        path = os.path.join(self.repo, 'CLAUDE.md')
        with open(path, 'wb') as f:
            f.truncate(200 * 1024 * 1024)
        os.mkfifo(os.path.join(self.repo, 'CLAUDE.local.md'))
        read = []
        real_open = builtins.open

        def spy(file, *a, **kw):
            fh = real_open(file, *a, **kw)
            if str(file) == path:
                inner = fh.read
                fh.read = lambda n=-1: read.append(n) or inner(n)
            return fh
        with mock.patch.object(builtins, 'open', spy):
            info = scan.folder_info(self.repo, self.env)
        self.assertEqual(info['tokens'], scan.FILE_CAP // 4)
        self.assertTrue(all(0 < n <= scan.IMPORT_HEAD for n in read), read)


class Slowness(Disk):
    def test_one_hung_folder_does_not_hold_the_others(self):
        other = self.mk('Work/b')
        self.put('Work/b/CLAUDE.md', 'x')
        release = threading.Event()
        self.addCleanup(release.set)
        real = scan.folder_info
        with mock.patch.object(scan, 'folder_info', lambda p, e: release.wait(20) if p == self.repo else real(p, e)):
            before = time.monotonic()
            got = scan.snapshot(self.ctx(folders=[self.repo, other], skills=[{'name': 's', 'from': self.repo}]), self.env, timeout=0.3)
        self.assertLess(time.monotonic() - before, 3)
        self.assertEqual([f['state'] for f in got['folders']], ['timeout', 'ok'])
        self.assertEqual(got['folders'][1]['claudeMd'], 'CLAUDE.md')
        self.assertIsNone(got['skills'][0]['found'])


if __name__ == '__main__':
    unittest.main()
