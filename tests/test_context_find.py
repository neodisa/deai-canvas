"""Що «Знайти контекст» пропонує й що відмічає наперед (D3 T2). Кожен рядок таблиць — тест. Лише вигадана домівка й теки."""
import json
import datetime
import os
import random
import shutil
import sys
import tempfile
import threading
import time
import unicodedata
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))

import context_find as cf  # noqa: E402
import context_projects as cp  # noqa: E402
import context_scan  # noqa: E402
import space_context as sc  # noqa: E402


def noon(days):
    """Полудень `days` календарних днів тому: `time.time() - days * 86400` біля півночі через переведення годинника дає інший день."""
    return datetime.datetime.combine(datetime.date.today() - datetime.timedelta(days), datetime.time(12)).timestamp()


class Case(unittest.TestCase):
    def setUp(self):
        self.home = os.path.realpath(tempfile.mkdtemp(prefix='ctx find '))
        self.addCleanup(shutil.rmtree, self.home, True)
        patched = mock.patch.dict(os.environ, {'HOME': self.home})
        patched.start()
        self.addCleanup(patched.stop)
        #: Тека тесту лежить у спільному тимчасовому каталозі машини: там перегляд батьків буває повільним, а тут не про час.
        patient = mock.patch.object(sc, 'PROBE_S', 30)
        patient.start()
        self.addCleanup(patient.stop)
        os.environ.pop('CLAUDE_CONFIG_DIR', None)
        self.space = self.dir('spaces/p')
        self.where = sc.Env(self.home, self.space, ())
        self.projects = []

    def dir(self, rel):
        d = os.path.join(self.home, *rel.split('/'))
        os.makedirs(d, exist_ok=True)
        return d

    def put(self, path, data):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(data)

    def project(self, rel, claude='# x\n', days=None, skills=()):
        d = self.dir(rel)
        if claude is not None:
            self.put(os.path.join(d, 'CLAUDE.md'), claude)
        for s in skills:
            self.put(os.path.join(d, '.claude', 'skills', s, 'SKILL.md'), f'---\nname: {s}\ndescription: d\n---\n')
        if days is not None:
            f = os.path.join(cp.sessions_dir(self.home), cp.dir_name(d), 'a.jsonl')
            self.put(f, 'x')
            when = noon(days)
            os.utime(f, (when, when))
        self.record(d)
        return d

    def record(self, *paths):
        self.projects += paths
        self.put(os.path.join(self.home, '.claude.json'), json.dumps({'projects': {p: {} for p in self.projects}}))

    def mine(self, *names):
        for s in names:
            self.put(os.path.join(self.home, '.claude', 'skills', s, 'SKILL.md'), f'---\nname: {s}\ndescription: d\n---\n')

    def find(self, text='', ctx=None):
        return cf.find(sc.norm(ctx), self.where, text, timeout=60)

    def names(self, got):
        return [f['name'] for f in got['folders']]

    def ticked(self, rows):
        return [r['name'] for r in rows if r['tick']]


class Offered(Case):
    def test_a_folder_needs_claude_md_or_a_skill(self):
        self.project('Work/with-md', days=1)
        self.project('Work/with-skill', claude=None, days=2, skills=['a-skill'])
        self.project('Work/bare', claude=None, days=1)
        got = self.find()
        self.assertEqual(self.names(got), ['with-md', 'with-skill'])
        self.assertEqual(got['seen'], 3)
        self.assertEqual(got['folders'][1]['skills'], 1)
        self.assertEqual(got['folders'][0]['short'], '~/Work/with-md')

    def test_only_what_folder_add_would_accept_and_is_not_added_yet(self):
        added = self.project('Work/added', days=1)
        self.project('.hidden', days=1)
        self.project('spaces/p', days=1)
        task = self.project('Work/task', days=1)
        outside = os.path.realpath(tempfile.mkdtemp(prefix='ctx tmp '))
        self.addCleanup(shutil.rmtree, outside, True)
        self.put(os.path.join(outside, 'CLAUDE.md'), 'x')
        self.record(outside, os.path.join(self.home, 'Work', 'gone'), self.home)
        self.project('Work/good', days=1)
        self.where = sc.Env(self.home, self.space, (task,))
        self.assertEqual(self.names(self.find(ctx={'folders': [added]})), ['good'])

    def test_a_worktree_of_an_offered_repository_is_not_offered(self):
        repo = self.project('Work/repo', days=3)
        os.makedirs(os.path.join(repo, '.git', 'worktrees', 'wt'))
        wt = self.project('Work/repo-wt', days=1)
        self.put(os.path.join(wt, '.git'), f'gitdir: {repo}/.git/worktrees/wt\n')
        lone = self.project('Work/lone-wt', days=2)
        self.put(os.path.join(lone, '.git'), f'gitdir: {self.home}/Work/elsewhere/.git/worktrees/lone\n')
        got = self.find('Use lone-wt.')
        self.assertEqual(sorted(self.names(got)), ['lone-wt', 'repo'])
        self.assertEqual(self.ticked(got['folders']), ['repo'], 'worktree наперед не відмічається')
        self.assertEqual(self.names(self.find(ctx={'folders': [repo]})), ['lone-wt'], 'репозиторій уже доданий')

    def test_a_worktree_of_any_listed_repository_is_not_offered(self):
        bare = self.project('Work/main', claude=None, days=1)             # у переліку Claude, але пропонувати нічого
        rel = self.project('Work/wt-rel', days=1)
        self.put(os.path.join(rel, '.git'), 'gitdir: ../main/.git/worktrees/wt-rel\n')
        self.assertEqual(self.names(self.find()), [], bare)

    def test_order_is_ticked_first_then_by_day_then_by_name_and_the_list_is_short(self):
        self.project('Work/b-undated')
        self.project('Work/a-undated')
        self.project('Work/old-one', days=30)
        self.project('Work/named-one', days=60)
        self.project('Work/new-one', days=1)
        self.assertEqual(self.names(self.find('див. named-one')), ['new-one', 'named-one', 'old-one', 'a-undated', 'b-undated'])
        with mock.patch.object(cf, 'OFFER_MAX', 2):
            self.assertEqual(self.names(self.find()), ['new-one', 'old-one'])

    def test_only_the_newest_projects_are_looked_at(self):
        self.project('Work/a-old', days=9)
        self.project('Work/z-new', days=1)
        with mock.patch.object(cf, 'PROJECTS_MAX', 1):
            got = self.find()
        self.assertEqual((self.names(got), got['seen']), (['z-new'], 1))

    def test_gone_and_temporary_folders_do_not_eat_the_cap(self):
        self.project('Work/real', days=5)
        outside = os.path.realpath(tempfile.mkdtemp(prefix='ctx tmp '))
        self.addCleanup(shutil.rmtree, outside, True)
        self.put(os.path.join(outside, 'CLAUDE.md'), 'x')
        for i, d in enumerate((outside, os.path.join(self.home, 'Work', 'gone'))):
            f = os.path.join(cp.sessions_dir(self.home), cp.dir_name(d), 'a.jsonl')
            self.put(f, 'x')
            self.record(d)
        with mock.patch.object(cf, 'PROJECTS_MAX', 1):
            got = self.find()
        self.assertEqual((self.names(got), got['seen']), (['real'], 1))

    def test_folders_that_hang_cost_only_themselves(self):
        paths = [self.project(f'Work/p{i:02d}') for i in range(64)]
        hung = {paths[0], paths[16], paths[32]}
        release = threading.Event()
        self.addCleanup(release.set)
        real = context_scan.folder_info
        with mock.patch.object(context_scan, 'folder_info', lambda p, *a, **k: release.wait(60) if p in hung else real(p, *a, **k)), \
                mock.patch.object(sc, 'PROBE_S', 3), mock.patch.object(cf, 'OFFER_MAX', 100):
            got = cf.find(sc.norm(None), self.where, '', timeout=8)
        self.assertEqual((len(got['folders']), got['slow']), (61, 3))

    def test_a_silent_folder_gives_its_place_away(self):
        hung = self.project('Work/a-hung', days=0)
        self.project('Work/b-next', days=1)
        release = threading.Event()
        self.addCleanup(release.set)
        real = context_scan.folder_info
        with mock.patch.object(context_scan, 'folder_info', lambda p, *a, **k: release.wait(30) if p == hung else real(p, *a, **k)), \
                mock.patch.object(sc, 'PROBE_S', 1), mock.patch.object(cf, 'WINDOW', 1):
            got = cf.find(sc.norm(None), self.where, '', timeout=6)
        self.assertEqual((self.names(got), got['slow']), (['b-next'], 1))

    def test_a_folder_that_does_not_answer_holds_no_other(self):
        slow = self.project('Work/slow', days=1)
        self.project('Work/quick', days=1)
        release = threading.Event()
        self.addCleanup(release.set)
        real = context_scan.folder_info
        with mock.patch.object(context_scan, 'folder_info', lambda p, *a, **k: release.wait(30) if p == slow else real(p, *a, **k)), \
                mock.patch.object(sc, 'PROBE_S', 0.3):
            before = time.monotonic()
            got = self.find()
        self.assertLess(time.monotonic() - before, 2.0)
        self.assertEqual((self.names(got), got['slow']), (['quick'], 1))

    def test_a_config_that_does_not_answer_is_a_failure_not_an_empty_find(self):
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(cp, 'project_paths', lambda *a: release.wait(30)), mock.patch.object(sc, 'PROBE_S', 0.3):
            with self.assertRaises(sc.Slow):
                self.find()

    def test_slow_dates_lose_no_folder(self):
        self.project('Work/kept', days=1)
        release = threading.Event()
        self.addCleanup(release.set)
        with mock.patch.object(cp, 'used_days', lambda *a: release.wait(30)):
            got = self.find()
        self.assertEqual((self.names(got), got['folders'][0]['days'], got['folders'][0]['tick']), (['kept'], None, False))

    def test_a_link_out_of_the_folder_is_not_read(self):
        secret = os.path.join(self.home, 'private.md')
        self.put(secret, 'uses my-skill ' + 'x' * 8000)
        d = self.project('Work/linked', claude=None, days=1, skills=['z-own'])
        os.symlink(secret, os.path.join(d, 'CLAUDE.md'))
        self.mine('my-skill')
        got = self.find()
        self.assertEqual([s['name'] for s in got['skills']], ['z-own'])
        self.assertEqual((got['folders'][0]['claudeMd'], got['folders'][0]['tokens'] < 100), (False, True))

    def test_nothing_recorded_nothing_offered(self):
        self.assertEqual(self.find(), {'seen': 0, 'slow': 0, 'folders': [], 'skills': [], 'pipeline': None})


class FolderTicks(Case):
    """Таблиця: згадана в AGENTS.md — так; працювали за останні 7 днів — так; інакше ні."""

    def test_table(self):
        self.project('Work/named-old', days=90)
        self.project('Work/week', days=7)
        self.project('Work/eight', days=8)
        self.project('Work/undated')
        got = self.find('Дивись у named-old.')
        by = {f['name']: (f['tick'], f['why'], f['days']) for f in got['folders']}
        self.assertEqual(by, {'named-old': (True, 'agents', 90), 'week': (True, '', 7), 'eight': (False, '', 8), 'undated': (False, '', None)})

    def test_a_part_of_a_word_is_not_a_name_and_a_one_word_name_needs_a_mark(self):
        for rel in ('Work/web-kit', 'Work/docs'):
            self.project(rel, days=90)
        self.assertEqual(self.ticked(self.find('my-web-kit web-kits read the docs')['folders']), [])
        self.assertEqual(self.ticked(self.find('see `docs` and Web-Kit')['folders']), ['docs', 'web-kit'])
        self.assertEqual(self.ticked(self.find('code in ~/Work/docs, please')['folders']), ['docs'])
        self.assertEqual(self.ticked(self.find('code in ~/Work/docs-old')['folders']), [])

    def test_a_path_counts_for_exactly_that_folder(self):
        self.project('Work', days=90)
        self.project('Work/web-kit', days=90)
        self.project('Work/other', days=90)
        for text in ('Code lives in ~/Work/other/src.', 'see ~/Work/other-2 and x/web-kit/src', f'{self.home}/Work/other/a.txt'):
            self.assertEqual(self.ticked(self.find(text)['folders']), [], text)
        for text in ('Code lives in ~/Work/other/.', 'Code: ~/Work/other.', f'`{self.home}/Work/other`'):
            self.assertEqual(self.ticked(self.find(text)['folders']), ['other'], text)

    def test_a_slash_command_does_not_name_a_folder(self):
        self.project('Work/design', days=90)
        self.assertEqual(self.ticked(self.find('Run the /design command.')['folders']), [])
        self.assertEqual(self.ticked(self.find('Tokens live in `design`.')['folders']), ['design'])

    def test_a_folder_that_holds_another_project_and_the_common_folders_are_never_ticked(self):
        for rel in ('Work', 'Work/site', 'Work/site/packages/ui', 'Documents', 'Desktop', 'Downloads'):
            self.project(rel, days=0)
        repo = self.project('Work/repo', days=0)
        self.record(os.path.join(repo, '.claude', 'worktrees', 'wt'), os.path.join(repo, '.worktrees', 'wt2'))       # свої worktree — той самий репозиторій
        got = self.find('Use Documents. See ~/Work/site and `Work`.')
        self.assertEqual(sorted(self.ticked(got['folders'])), ['repo', 'ui'])
        self.assertEqual(sorted(self.names(got)), ['Desktop', 'Documents', 'Downloads', 'Work', 'repo', 'site', 'ui'])

    def test_a_project_listed_through_a_link_still_lies_inside(self):
        self.project('Work/outer', days=0)
        inner = self.dir('Work/outer/pkg')                                  # без CLAUDE.md: кандидатом не стає
        os.symlink(inner, os.path.join(self.home, 'link'))
        self.record(os.path.join(self.home, 'link'))
        got = self.find()
        self.assertEqual((self.names(got), self.ticked(got['folders'])), (['outer'], []))

    def test_a_volume_is_never_ticked(self):
        self.assertTrue(cf.too_wide('/Volumes/disk', self.home))
        self.assertTrue(cf.too_wide(self.home, self.home))
        self.assertTrue(cf.too_wide(os.path.join(self.home, 'documents'), self.home))
        self.assertFalse(cf.too_wide('/Volumes/disk/repo', self.home))
        self.assertFalse(cf.too_wide(os.path.join(self.home, 'Documents', 'repo'), self.home))

    def test_no_more_ticks_than_free_places(self):
        for i in range(3):
            self.project(f'Work/p-{i}', days=1)
        full = {'folders': [self.dir(f'Work/added-{i}') for i in range(9)]}
        got = self.find(ctx=full)
        self.assertEqual([f['tick'] for f in got['folders']], [True, False, False])


class Skills(Case):
    def test_table(self):
        self.project('Work/app', days=1, claude='Use dev-pipeline and `check`.\n\nNot prototypes.\n', skills=['widget-list', 'e2e-smoke'])
        self.project('Work/old', days=90, claude='Use old-skill.\n')
        self.mine('dev-pipeline', 'check', 'old-skill', 'said-in-agents', 'proto', 'unused-one')
        got = self.find('Працюй через said-in-agents і dev-pipeline.')
        by = {s['name']: (s['tick'], s['why']) for s in got['skills']}
        self.assertEqual(by, {
            'said-in-agents': (True, {'kind': 'agents', 'folder': ''}),
            'dev-pipeline': (True, {'kind': 'agents', 'folder': ''}),
            'check': (True, {'kind': 'claude', 'folder': 'app'}),
            'old-skill': (False, {'kind': 'claude', 'folder': 'old'}),
            'e2e-smoke': (False, {'kind': 'folder', 'folder': 'app'}),
            'widget-list': (False, {'kind': 'folder', 'folder': 'app'}),
        })
        self.assertEqual(got['pipeline'], {'name': 'dev-pipeline', 'from': 'user'})

    def test_a_full_ticked_folder_does_not_push_the_named_skills_off_the_list(self):
        many = [f'own-{i:02d}' for i in range(16)]
        self.project('Work/app', days=1, skills=many)
        self.project('Work/old', days=90, skills=['ds-check'])
        self.mine('ds-check', 'deploy')
        got = self.find('Перевіряй `ds-check`. Ніколи не запускай `deploy`.')
        by = {s['name']: s['tick'] for s in got['skills']}
        self.assertEqual(len(got['skills']), cf.SKILLS_SHOWN)
        self.assertEqual((by.get('ds-check'), by.get('deploy')), (False, False))

    def test_a_source_of_skills_that_is_silent_or_read_in_part_leaves_no_borrowed_tick(self):
        """Назва лише з чийогось `CLAUDE.md`, а одного джерела скілів ми не бачили: така сама назва могла бути й там."""
        self.project('Work/app', days=1, claude='Use a-kit.\n')
        self.mine('a-kit')
        self.assertEqual(self.ticked(self.find()['skills']), ['a-kit'])
        with mock.patch.object(context_scan, 'plugin_skills', side_effect=OSError('silent')):
            self.assertEqual(self.ticked(self.find()['skills']), [])
        real = context_scan.user_skills

        def unread(env):
            got = real(env)
            got.unread = True
            return got
        with mock.patch.object(context_scan, 'user_skills', unread):
            self.assertEqual(self.ticked(self.find()['skills']), [])

    def test_a_skill_of_a_folder_is_ticked_only_with_its_folder(self):
        self.project('Work/shop-app', days=30, skills=['deploy-shop'])
        got = self.find('Use deploy-shop to ship.')
        self.assertEqual(self.ticked(got['folders']), [])
        self.assertEqual([(s['name'], s['tick'], s['why']['kind']) for s in got['skills']], [('deploy-shop', False, 'agents')])

    def test_one_name_in_two_places_ticks_the_one_of_a_ticked_folder_or_none(self):
        self.project('Work/a-repo', days=1, skills=['review-kit', 'two-kit'])
        self.project('Work/b-repo', days=1, skills=['two-kit'])
        self.project('Work/c-repo', days=90, skills=['cold-kit', 'had-kit'])
        self.mine('review-kit', 'cold-kit', 'had-kit')
        got = self.find('Use review-kit, two-kit, cold-kit and had-kit.', {'skills': [{'name': 'had-kit', 'from': 'plugin:x'}]})
        ticked = [(s['name'], s['from']) for s in got['skills'] if s['tick']]
        self.assertEqual(ticked, [('review-kit', os.path.join(self.home, 'Work', 'a-repo'))])

    def test_a_line_that_forbids_ticks_nothing(self):
        self.project('Work/old-site', days=90)
        self.mine('old-pipeline', 'good-kit', 'list-kit', 'head-kit', 'wrap-kit')
        for text in ('Do not use old-site and never run old-pipeline.', "Don't use old-site, old-pipeline.", 'Don\u2019t touch old-site or old-pipeline.',
                     'Avoid old-site; work without old-pipeline.', 'Не чіпай old-site, без old-pipeline.', 'Ніколи не запускай old-pipeline у old-site.',
                     'Никогда не запускай old-pipeline в old-site.', 'Нельзя old-pipeline и old-site.'):
            got = self.find(text)
            self.assertEqual((self.ticked(got['folders']), self.ticked(got['skills']), got['pipeline']), ([], [], None), text)
        text = 'Do not use:\n- list-kit\n- old-site\n\n## Never\n\n1. head-kit\n\n## Work\n\nUse good-kit.\nNever, under any circumstances, run the\nwrap-kit skill.'
        self.assertEqual(self.ticked(self.find(text)['skills']), ['good-kit'])
        self.assertEqual(self.ticked(self.find(text)['folders']), [])

    def test_other_plain_words_that_forbid(self):
        self.mine('old-kit')
        for text in ('Ignore old-kit.', 'You must not run old-kit.', 'You should not run old-kit.', "You shouldn't run old-kit.", "You mustn't run old-kit.",
                     'We cannot use old-kit.', "We can't use old-kit.", 'old-kit is forbidden.', 'old-kit заборонено.', 'old-kit запрещено.',
                     'Ігноруй old-kit.', 'Игнорируй old-kit.'):
            self.assertEqual(self.ticked(self.find(text)['skills']), [], text)

    def test_a_comment_inside_a_code_block_is_not_a_heading(self):
        self.mine('good-kit', 'bad-kit')
        text = 'Setup:\n\n```bash\n# never commit the key\nmake run\n```\n\nUse good-kit.\n'
        self.assertEqual(self.ticked(self.find(text)['skills']), ['good-kit'])

    def test_a_forbidding_word_is_a_whole_word_and_only_its_own_line(self):
        self.mine('good-kit')
        for text in ('Нехай good-kit.', 'Neverland uses good-kit.', 'Мене good-kit влаштовує.', 'Without any doubt here.\nUse good-kit.', '- не чіпати old\n- good-kit'):
            self.assertEqual(self.ticked(self.find(text)['skills']), ['good-kit'], text)

    def test_a_forbidding_line_of_a_claude_md_ticks_nothing(self):
        self.project('Work/app', days=1, claude='Use a-kit.\n\nNever use b-kit.\n')
        self.mine('a-kit', 'b-kit')
        self.assertEqual([(s['name'], s['tick']) for s in self.find()['skills']], [('a-kit', True), ('b-kit', False)])

    def test_skills_go_ticked_first_then_those_of_ticked_folders_then_the_rest(self):
        self.project('Work/hot', days=1, claude='Use z-mine.\n', skills=['y-hot'])
        self.project('Work/cold', days=90, claude='Use b-mine.\n', skills=['a-cold'])
        self.mine('z-mine', 'b-mine', 'c-pipeline')
        got = self.find('Ship with c-pipeline.')
        self.assertEqual(got['pipeline']['name'], 'c-pipeline')
        self.assertEqual([(s['name'], s['tick']) for s in got['skills']],
                         [('c-pipeline', True), ('z-mine', True), ('y-hot', False), ('b-mine', False), ('a-cold', False)])

    def test_the_proposed_pipeline_is_the_first_skill(self):
        self.project('Work/app', days=1)
        self.mine('a-kit', 'z-pipeline')
        got = self.find('Use a-kit and z-pipeline.')
        self.assertEqual([s['name'] for s in got['skills']], ['z-pipeline', 'a-kit'])

    def test_the_pipeline_comes_from_the_space_instructions_only(self):
        self.project('Work/app', days=1, claude='Use dev-pipeline.\n')
        self.mine('dev-pipeline')
        got = self.find()
        self.assertEqual((self.ticked(got['skills']), got['pipeline']), (['dev-pipeline'], None))

    def test_a_one_word_name_in_a_path_or_a_sentence_is_not_named(self):
        self.project('Work/app', days=1, claude='Run the check in src/check, then review.\n')
        self.mine('check', 'review')
        self.assertEqual(self.find()['skills'], [])

    def test_a_plugin_skill_only_by_its_full_name(self):
        self.project('Work/app', days=1, claude='brainstorming, then pack:planning\n')
        rows = context_scan.Skills([{'name': f'pack:{n}', 'from': 'plugin:pack', 'desc': '', 'file': '/x'} for n in ('brainstorming', 'planning')])
        with mock.patch.object(context_scan, 'plugin_skills', lambda env: rows):
            got = self.find()
        self.assertEqual([(s['name'], s['tick']) for s in got['skills']], [('pack:planning', True)])

    def test_added_skills_are_not_offered_and_ticks_stop_at_the_limit(self):
        self.project('Work/app', days=1, claude='one-skill two-skill\n')
        self.mine('one-skill', 'two-skill')
        got = self.find(ctx={'skills': [{'name': 'one-skill', 'from': 'user'}]})
        self.assertEqual([s['name'] for s in got['skills']], ['two-skill'])
        full = {'skills': [{'name': f's-{i}', 'from': 'user'} for i in range(20)]}
        self.assertEqual(self.ticked(self.find(ctx=full)['skills']), [])

    def test_the_pipeline_is_proposed_only_when_it_is_one_and_none_is_set(self):
        self.project('Work/app', days=1, claude='dev-pipeline and ci-pipeline\n')
        self.mine('dev-pipeline', 'ci-pipeline')
        self.assertIsNone(self.find('dev-pipeline, ci-pipeline')['pipeline'])
        os.remove(os.path.join(self.home, '.claude', 'skills', 'ci-pipeline', 'SKILL.md'))
        self.assertEqual(self.find('dev-pipeline')['pipeline']['name'], 'dev-pipeline')
        held = {'skills': [{'name': 'x-y', 'from': 'user'}], 'pipeline': {'name': 'x-y', 'from': 'user'}}
        self.assertIsNone(self.find('dev-pipeline', held)['pipeline'])

    def test_the_skill_list_is_short(self):
        self.project('Work/app', days=1, skills=[f'sk-{i:02}' for i in range(20)])
        self.assertEqual(len(self.find()['skills']), cf.SKILLS_SHOWN)


class Defaults(Case):
    """Випадкові теки, скіли й інструкції: типові позначки, як є, мусять пройти `add-many`, і жодна не ширша за правила."""
    FOLDERS = ('Work', 'Work/site', 'Work/site/ui', 'Work/web-kit', 'Work/docs', 'Documents', 'Desktop', 'code/a-repo', 'code/b-repo',
               'code/a-repo/pkg', 'code/tools', 'code/old-site', 'code/new-site', 'code/x1', 'code/x2', 'code/x3')
    SKILLS = ('dev-pipeline', 'two-pipeline', 'review-kit', 'deploy-kit', 'check', 'old-skill', 'a-kit', 'b-kit') + tuple(f's-{i}' for i in range(30))
    PHRASES = ('Use {}.', 'Run `{}` first.', 'Do not use {}.', 'Ніколи не чіпай {}.', 'see /{}', '{}', 'Code lives in ~/{}/src.', 'Code: ~/{}')

    def one(self, rnd):
        folders = {}
        for rel in rnd.sample(self.FOLDERS, rnd.randint(1, 14)):
            own = rnd.sample(self.SKILLS, rnd.choice((0, 0, 1, 3, 9)))
            mentioned = [rnd.choice(self.PHRASES[:6]).format(rnd.choice(self.SKILLS)) for _ in range(rnd.randint(0, 3))]
            claude = '\n\n'.join(mentioned) + '\n' if (mentioned or rnd.random() < 0.8) else None
            folders[self.project(rel, claude=claude, days=rnd.choice((None, 0, 1, 7, 8, 40)), skills=own)] = own
        mine = rnd.sample(self.SKILLS, rnd.randint(0, 30))
        self.mine(*mine)
        said, forbidden = [], set()
        for _ in range(rnd.randint(0, 12)):
            phrase = rnd.choice(self.PHRASES)
            thing = rnd.choice(self.FOLDERS) if '~/' in phrase else rnd.choice([*self.SKILLS, *(os.path.basename(f) for f in folders)])
            said.append(phrase.format(thing))
            if phrase.startswith(('Do not', 'Ніколи')):
                forbidden.add(thing)
        ctx = sc.norm(None)
        if rnd.random() < 0.6:
            held = [self.project(f'held/h{i}', claude=None) for i in range(rnd.randint(0, 9))]
            have = [{'name': n, 'from': 'user'} for n in rnd.sample(self.SKILLS, rnd.choice((0, 3, 15, 19, 20)))]
            ctx = sc.norm({'folders': held, 'skills': have})
        return folders, ctx, '\n\n'.join(said), forbidden

    def check(self, rnd):
        folders, ctx, text, forbidden = self.one(rnd)
        got = cf.find(ctx, self.where, text, timeout=60)
        ticked_f = [f['path'] for f in got['folders'] if f['tick']]
        ticked_s = [{'name': s['name'], 'from': s['from']} for s in got['skills'] if s['tick']]
        good, bad = cf.check_many(ticked_f, self.where, timeout=60)
        self.assertEqual(bad, [])
        new, _changed = sc.apply(ctx, {'op': 'add-many', 'folders': good, 'skills': ticked_s, 'pipeline': got['pipeline']})
        for s in ticked_s:
            self.assertIn(s, new['skills'])
            if s['from'] != 'user':
                self.assertIn(s['from'], new['folders'], 'скіл теки — лише з її позначкою')
        self.assertEqual(len({s['name'] for s in ticked_s}), len(ticked_s), 'одна назва — одна позначка')
        self.assertFalse({s['name'] for s in ticked_s} & {s['name'] for s in ctx['skills']})
        listed = [*folders, *ctx['folders']]
        for p in ticked_f:
            self.assertFalse(any(o.startswith(p + os.sep) for o in listed), ('тека з іншим проєктом усередині', p))
            self.assertNotIn(os.path.relpath(p, self.home), ('Documents', 'Desktop'))
        if got['pipeline']:
            self.assertIn(got['pipeline'], ticked_s)
            self.assertIn(got['pipeline']['name'], text)
            self.assertNotIn(got['pipeline']['name'], forbidden)
        return len(ticked_f), len(ticked_s)

    def test_the_default_ticks_always_add(self):
        ticks = [0, 0]
        for seed in range(40):
            with self.subTest(seed=seed):
                self.setUp()
                f, s = self.check(random.Random(seed))
                ticks = [ticks[0] + f, ticks[1] + s]
        self.assertGreater(min(ticks), 40, 'генератор щось відмічає')


class Real(Case):
    """Те, що видно лише на справжній машині: мовчазні диски, сотні задач."""

    def silent_under(self, root):
        release, asked = threading.Event(), []
        self.addCleanup(release.set)
        real = os.path.isdir

        def isdir(p):
            if str(p).startswith(root + os.sep):
                asked.append(p)
                release.wait(60)
            return real(p)
        return mock.patch.object(os.path, 'isdir', isdir), asked

    def hang(self, healthy, silent):
        dead = [self.project(f'Net/d{i:03d}', days=1) for i in range(silent)]        # новіші: стоять попереду
        for i in range(healthy):
            self.project(f'Work/g{i:02d}', days=9)
        patched, asked = self.silent_under(os.path.join(self.home, 'Net'))
        with patched, mock.patch.object(sc, 'PROBE_S', 3), mock.patch.object(cf, 'OFFER_MAX', 500):
            got, again = [], []
            for press in (got, again):
                before, started = len(asked), time.monotonic()
                r = cf.find(sc.norm(None), self.where, '', timeout=12)
                press += [sorted(f['name'] for f in r['folders']), r['slow'], time.monotonic() - started, len(asked) - before]
        for press in (got, again):
            self.assertEqual((press[0], press[1]), ([f'g{i:02d}' for i in range(healthy)], silent))
            self.assertLess(press[2], 11)
        self.assertEqual((got[3], again[3]), (len(dead), 0), 'те, що висить із минулого натискання, вдруге не питають')

    def test_half_silent_folders_do_not_empty_the_search_and_a_second_press_gives_the_same(self):
        self.hang(50, 50)

    def test_more_silent_folders_than_the_cap_lose_no_healthy_one(self):
        self.hang(20, 110)

    def test_a_dead_volume_is_asked_twice_and_the_rest_counts_as_slow(self):
        for i in range(30):
            self.project(f'Vol/dead/p{i:02d}', days=1)
        for i in range(5):
            self.project(f'Vol/live/g{i}', days=9)
        self.project('Work/beside-a-dead-link', days=9)
        patched, asked = self.silent_under(os.path.join(self.home, 'Vol', 'dead'))
        with patched, mock.patch.object(cf, 'VOLUMES', os.path.join(self.home, 'Vol')), mock.patch.object(sc, 'PROBE_S', 1):
            got = cf.find(sc.norm(None), self.where, '', timeout=12)
            first = len(asked)
            again = cf.find(sc.norm(None), self.where, '', timeout=12)
        for r in (got, again):
            self.assertEqual((sorted(self.names(r)), r['slow']), (['beside-a-dead-link', 'g0', 'g1', 'g2', 'g3', 'g4'], 30))
        self.assertEqual((first, len(asked) - first), (2, 0))

    def test_a_volume_is_the_first_name_under_volumes(self):
        self.assertEqual(cf._volume('/Volumes/disk/a/b'), '/Volumes/disk')
        self.assertEqual(cf._volume('/Volumes/disk'), '/Volumes/disk')
        for path in ('/Volumes', '/Volumes2/disk/a', '/Users/x/Volumes/disk'):
            self.assertIsNone(cf._volume(path), path)

    def test_a_hung_path_is_not_asked_again_from_another_space_or_context(self):
        self.project('Net/dead', days=1)
        self.project('Work/live', days=1)
        patched, asked = self.silent_under(os.path.join(self.home, 'Net'))
        with patched, mock.patch.object(sc, 'PROBE_S', 0.5):
            cf.find(sc.norm(None), self.where, '', timeout=6)
            other = sc.Env(self.home, self.dir('spaces/q'), ())
            added = self.dir('Work/added')
            for where, ctx in ((other, None), (self.where, {'folders': [added]})):
                got = cf.find(sc.norm(ctx), where, '', timeout=6)
                self.assertEqual((self.names(got), got['slow']), (['live'], 1))
        self.assertEqual(len(asked), 1)

    def test_many_tasks_do_not_slow_the_search_down(self):
        tasks = [self.dir(f'other/t{i:03d}') for i in range(300)]
        for i in range(60):
            self.project(f'Work/x/y/g{i:02d}', days=1)
        self.where = sc.Env(self.home, self.space, tuple(tasks))
        real, asked = os.path.realpath, []
        with mock.patch.object(cf, 'OFFER_MAX', 100), \
                mock.patch.object(os.path, 'realpath', lambda p, *a, **k: asked.append(str(p)) or real(p, *a, **k)):
            started = time.monotonic()
            got = cf.find(sc.norm(None), self.where, '', timeout=20)
        self.assertEqual((len(got['folders']), got['slow']), (60, 0))
        self.assertLess(time.monotonic() - started, 4)
        self.assertLessEqual(sum(p.startswith(os.path.join(self.home, 'other')) for p in asked), 600, 'теки задач — раз на пошук')

    def test_what_holds_a_task_or_lies_in_one_is_still_not_offered(self):
        task = self.dir('Work/outer/task')
        self.project('Work/outer', days=1)
        self.project('Work/outer/task/inside', days=1)
        linked = os.path.join(self.home, 'link-to-inside')
        os.symlink(os.path.join(task, 'inside'), linked)
        self.record(linked)
        self.project('Work/free', days=1)
        self.where = sc.Env(self.home, self.space, (task,))
        self.assertEqual(self.names(self.find()), ['free'])
        os.symlink(task, os.path.join(self.home, 'alias'))
        self.where = sc.Env(self.home, self.space, (os.path.join(self.home, 'alias'),))
        self.assertEqual(self.names(self.find()), ['free'], 'тека задачі, записана через посилання')

    def test_a_huge_config_is_read_within_the_limit_or_gives_nothing(self):
        d = self.project('Work/a', days=1)
        self.put(os.path.join(self.home, '.claude.json'), json.dumps({'pad': 'x' * (30 * 1024 * 1024), 'projects': {d: {}}}))
        started = time.monotonic()
        got = cf.find(sc.norm(None), self.where, '', timeout=4)
        self.assertLess(time.monotonic() - started, 6)
        self.assertIn(self.names(got), (['a'], []))


class Wrong(Case):
    """Хибна позначка гірша за відсутню."""

    def test_a_forbidden_skill_is_not_ticked_wherever_it_is_named(self):
        self.project('Work/a', days=1, claude='Deploy with `/deploy`. Test with `/check`.\n')
        self.mine('deploy', 'check')
        self.assertEqual(sorted(self.ticked(self.find()['skills'])), ['check', 'deploy'])
        for text in ('Не використовуй скіл deploy.', 'Never use the deploy skill.', 'Never use `deploy`.', '## Не використовувати\n- deploy'):
            self.assertEqual(self.ticked(self.find(text)['skills']), ['check'], text)

    def test_a_ban_in_a_claude_md_takes_the_tick_too(self):
        self.project('Work/a', days=1, claude='Use `/deploy`.\n')
        self.project('Work/b', days=1, claude='Never use deploy from here, and never touch old-site.\n')
        self.project('Work/old-site', days=1)
        self.mine('deploy')
        got = self.find()
        self.assertEqual((self.ticked(got['skills']), sorted(self.ticked(got['folders']))), ([], ['a', 'b']))

    def test_words_that_forbid_or_put_aside(self):
        self.project('Work/old-site', days=1)
        self.mine('old-kit')
        for text in ('{} is not used anymore.', '{} isn\'t ours.', 'These aren\'t ours: {}.', 'No changes in {}, please.', 'Use new-thing instead of {}.',
                     'Бери нове замість {}.', '{} is deprecated.', 'Legacy: {}.', '{} was archived.', 'Stop using {}.', 'Rather than {}, write new.',
                     'Everything except {}.', 'Усі проєкти, крім {}.', 'Усе, окрім {}.', '{} — застарілий.', '{} в архіві.', 'Ні {}, ні інших.',
                     'Все, кроме {}.', 'Бери новое вместо {}.', '{} устарел.', '## Deprecated\n- {}', 'Deprecated:\n- {}'):
            for name in ('old-site', 'old-kit'):
                got = self.find(text.format(f'`{name}`'))
                self.assertEqual(self.ticked([r for r in got['folders'] + got['skills'] if r['name'] == name]), [], (text, name))

    def test_a_bare_word_that_puts_aside_takes_the_line_above_but_not_across_a_blank_one(self):
        self.mine('good-kit')
        self.assertEqual(self.ticked(self.find('good-kit\nDeprecated.')['skills']), [])
        self.assertEqual(self.ticked(self.find('Use good-kit.\n\nNot prototypes.')['skills']), ['good-kit'])

    def test_two_folders_of_one_name_are_ticked_by_path_or_day_and_never_by_name(self):
        a, b = self.project('Work/web-kit', days=90), self.project('Backup/web-kit', days=90)
        self.assertEqual(self.ticked(self.find('Бібліотека `web-kit`.')['folders']), [])
        self.assertEqual([f['path'] for f in self.find('Бібліотека тут: ~/Work/web-kit')['folders'] if f['tick']], [a])
        os.utime(os.path.join(cp.sessions_dir(self.home), cp.dir_name(b), 'a.jsonl'))
        self.assertEqual([f['path'] for f in self.find('Бібліотека `web-kit`.')['folders'] if f['tick']], [b], 'свіжа робота лишається')

    def test_a_name_inside_a_longer_token_is_no_mention(self):
        self.project('Work/my-app', days=90)
        for text in ('Прод живе на my-app.example.com.', 'Гілка my-app-old.', 'Див. x/my-app/y.', 'Пошта admin@my-app, мітка my-app:v2.'):
            self.assertEqual(self.ticked(self.find(text)['folders']), [], text)
        self.assertEqual(self.ticked(self.find('Код у my-app.')['folders']), ['my-app'])

    def test_a_ban_on_a_link_holds_for_its_target_and_the_other_way_round(self):
        target = self.project('Work/linked-target', days=1)
        link = os.path.join(self.home, 'Work', 'payments-live')
        os.symlink(target, link)
        self.record(link)
        for text in ('Never touch `payments-live`.', 'Never touch `linked-target`.', 'Не чіпай ~/Work/payments-live'):
            got = self.find(text)
            self.assertEqual((len(got['folders']), self.ticked(got['folders'])), (1, []), text)

    def test_a_one_word_folder_is_banned_by_another_project_only_when_marked(self):
        self.project('Work/app', days=1)
        other = self.project('Work/other', days=1, claude='Never touch the app.\n')
        self.assertIn('app', self.ticked(self.find()['folders']))
        self.put(os.path.join(other, 'CLAUDE.md'), 'Never touch `app`.\n')
        self.assertNotIn('app', self.ticked(self.find()['folders']))

    def test_a_name_written_in_another_unicode_form_is_still_banned(self):
        name = unicodedata.normalize('NFD', 'Стара-копія')
        self.project('Work/' + name, days=1)
        self.assertEqual([f['tick'] for f in self.find('Не чіпай `Стара-копія`.')['folders']], [False])

    def test_a_day_in_the_future_is_no_day(self):
        self.project('Work/future', days=-400)
        self.assertEqual([(f['days'], f['tick']) for f in self.find()['folders']], [(None, False)])

    def test_one_place_counts_the_folders_already_in_the_context(self):
        added = self.project('Work/added', days=1, skills=['check'])
        self.project('Work/b', days=1, claude='Use `/check`.\n', skills=['check'])
        got = self.find(ctx={'folders': [added]})
        self.assertEqual([(s['name'], s['tick']) for s in got['skills']], [('check', False)])

    def test_one_place_counts_the_folders_cut_off_the_offer(self):
        self.project('Work/a', days=1, claude='Use dev-kit.\n')
        self.project('Work/z', days=90, skills=['dev-kit'])
        self.mine('dev-kit')
        with mock.patch.object(cf, 'OFFER_MAX', 1):
            self.assertEqual(self.ticked(self.find()['skills']), [])

    def test_a_source_that_is_not_read_leaves_no_tick_by_one_place(self):
        self.project('Work/a', days=1, claude='Use mine-kit and own-kit.\n', skills=['own-kit'])
        other = self.project('Work/other', days=1)
        self.mine('mine-kit')
        self.assertEqual(sorted(self.ticked(self.find()['skills'])), ['mine-kit', 'own-kit'])
        locked = self.dir('Work/other/.claude/skills')
        os.chmod(locked, 0)
        self.addCleanup(os.chmod, locked, 0o755)
        self.assertEqual(self.ticked(self.find()['skills']), ['own-kit'], 'скіл відміченої теки — не «єдине місце»')
        os.chmod(locked, 0o755)
        release = threading.Event()
        self.addCleanup(release.set)
        real = context_scan.folder_info
        with mock.patch.object(context_scan, 'folder_info', lambda p, *a, **k: release.wait(30) if p == other else real(p, *a, **k)), \
                mock.patch.object(sc, 'PROBE_S', 1):
            self.assertEqual(self.ticked(cf.find(sc.norm(None), self.where, '', timeout=6)['skills']), ['own-kit'])
        real_user = context_scan.user_skills

        def unread(env):
            got = real_user(env)
            got.unread = True
            return got
        with mock.patch.object(context_scan, 'user_skills', unread):
            self.assertEqual(self.ticked(self.find()['skills']), ['own-kit'])

    def test_a_name_the_designer_wrote_keeps_its_tick_when_something_is_unseen(self):
        self.project('Work/a', days=1, claude='Use theirs-kit.\n')
        other = self.project('Work/other', days=1)
        self.project('Work/twin', days=90, skills=['twin-kit'])
        self.mine('my-pipeline', 'theirs-kit', 'twin-kit')
        release = threading.Event()
        self.addCleanup(release.set)
        real = context_scan.folder_info
        with mock.patch.object(context_scan, 'folder_info', lambda p, *a, **k: release.wait(30) if p == other else real(p, *a, **k)), \
                mock.patch.object(sc, 'PROBE_S', 1):
            got = cf.find(sc.norm(None), self.where, 'Run my-pipeline and twin-kit.', timeout=6)
        self.assertEqual((got['slow'], self.ticked(got['skills']), got['pipeline']),
                         (1, ['my-pipeline'], {'name': 'my-pipeline', 'from': 'user'}))

    def test_add_many_takes_only_what_folder_add_takes(self):
        d = self.project('Work/a')
        was = os.getcwd()
        os.chdir(self.dir('Work/cwd'))
        self.addCleanup(os.chdir, was)
        good, bad = cf.check_many(['..', '.', '../a', 'Work/a', '~/Work/a', d], self.where, timeout=60)
        self.assertEqual((good, [r['path'] for r in bad], {r['code'] for r in bad}), ([d, d], ['..', '.', '../a', 'Work/a'], {'path-not-absolute'}))

    def test_a_hidden_folder_at_any_level_is_not_offered(self):
        self.project('Work/.hidden/p', days=1)
        self.project('Work/seen', days=1)
        self.assertEqual(self.names(self.find()), ['seen'])

    def test_a_worktree_of_a_repository_only_in_the_context_is_not_offered(self):
        repo = self.dir('Work/repo')
        wt = self.project('Work/repo-wt', days=1)
        self.put(os.path.join(wt, '.git'), f'gitdir: {repo}/.git/worktrees/wt\n')
        self.assertEqual(self.names(self.find(ctx={'folders': [repo]})), [])

    def test_a_project_listed_inside_the_link_path_keeps_the_folder_unticked(self):
        target = self.project('Elsewhere/real', claude='x', days=None)
        self.projects.remove(target)
        link = os.path.join(self.home, 'front')
        os.symlink(target, link)
        self.record(link, os.path.join(link, 'sub-gone'))
        f = os.path.join(cp.sessions_dir(self.home), cp.dir_name(link), 'a.jsonl')
        self.put(f, 'x')
        got = self.find()
        self.assertEqual((self.names(got), self.ticked(got['folders'])), (['real'], []))


class Text(Case):
    """Що саме в тексті забороняє, а що лише згадує."""
    def got(self, text, *names):
        self.mine(*names)
        return self.ticked(self.find(text)['skills'])

    def test_stems_forbid(self):
        for text in ('Запрещается запускать old-kit.', 'Заборонені скіли: old-kit.', 'Під запретом old-kit.', 'Запрет на old-kit.', 'Заборона: old-kit.',
                     'Ігноруйте old-kit.', 'Игнорируйте old-kit.', 'old-kit is ignored.', 'We are ignoring old-kit.', 'He avoids old-kit.',
                     'Avoiding old-kit.', 'It does not use old-kit.', "It doesn't use old-kit.", 'old-kit is prohibited.', 'old-kit: out of scope.',
                     'old-kit вне скоупа.'):
            self.assertEqual(self.got(text, 'old-kit'), [], text)

    def test_a_forbidding_line_takes_the_list_code_or_table_after_it(self):
        for block in ('- old-pipeline\n- x', '```\nold-pipeline\n```', '```sh\nrun\nold-pipeline\n```', '| скіл |\n|---|\n| old-pipeline |'):
            for gap in ('\n', '\n\n', '\n\n\n'):
                got = self.find_with('Never run:' + gap + block + '\n\nUse good-kit.')
                self.assertEqual((self.ticked(got['skills']), got['pipeline']), (['good-kit'], None), (block, gap))

    def find_with(self, text):
        self.mine('old-pipeline', 'good-kit')
        return self.find(text)

    def test_a_table_under_a_forbidding_header_row(self):
        text = '| Не чіпати | Чому |\n|---|---|\n| old-kit | старе |\n\nUse good-kit.'
        self.assertEqual(self.got(text, 'old-kit', 'good-kit'), ['good-kit'])

    def test_a_heading_silences_its_section_only_when_it_starts_with_the_prohibition(self):
        for head in ('## Не чіпати', '## Без цього', '## Заборонені скіли', '## Запрещено', '## Never', '## Do not use', "## Don't forget", '## Avoid',
                     '## ⚠️ **Never**', '## 3. _Не_ запускати', '## Чого не робити', '## Що не брати', '## Что не трогать', '## What not to run',
                     '## Things not to do', '## Out of scope', '## Не тільки код'):
            self.assertEqual(self.got(f'{head}\n- old-kit\n\n## Далі\ngood-kit', 'old-kit', 'good-kit'), ['good-kit'], head)
        for head in ('## Дизайн без Figma', '## Робота, яку не видно', '## Нещодавнє', '## Безпека', '## Neverland'):
            self.assertEqual(self.got(f'{head}\n- old-kit', 'old-kit'), ['old-kit'], head)
        self.assertEqual(self.got('## old-kit не брати\n- good-kit', 'old-kit', 'good-kit'), ['good-kit'], 'сам рядок заголовка — рядок')

    def test_lines_are_joined_only_into_one_sentence(self):
        self.assertEqual(self.got('Не чіпай нічого в a-kit\nРобота йде в b-kit', 'a-kit', 'b-kit'), ['b-kit'])
        self.assertEqual(self.got('Never touch a-kit\n**Work** goes to b-kit', 'a-kit', 'b-kit'), ['b-kit'])
        self.assertEqual(self.got('Never touch a-kit\n«b-kit» is fine', 'a-kit', 'b-kit'), ['b-kit'])
        self.assertEqual(self.got('Never, ever, run the\nwrap-kit skill.', 'wrap-kit'), [])
        self.assertEqual(self.got('Не чіпай x-kit разом із\nold-kit', 'x-kit', 'old-kit'), [], 'перенесене речення')
        self.assertEqual(self.got('- a-kit не чіпати\n- b-kit', 'a-kit', 'b-kit'), ['b-kit'])

    def test_a_prohibition_that_names_nothing_takes_what_comes_next(self):
        for text in ('Ніколи не чіпай\nOld-Kit і legacy', 'Ніколи не чіпай\n\nOld-Kit', '**Never**\nOld-Kit', 'Не чіпай\n- old-kit\n- x',
                     'Не чіпай\n\n```\nold-kit\n```', 'Never run\nThese:\n- old-kit', '- Ніколи не чіпай\n  - old-kit'):
            self.assertEqual(self.got(text + '\n\n## Далі\ngood-kit', 'old-kit', 'good-kit'), ['good-kit'], text)
        self.assertEqual(self.got('Не чіпай a-kit\nB-Line: b-kit', 'a-kit', 'b-kit'), ['b-kit'], 'назване — далі не бере')

    def test_a_name_on_the_line_after_a_colon_or_a_hanging_end(self):
        for text in ('Не запускати:\nold-kit', 'Never run:\nold-kit', 'Не чіпати x-kit, а також:\n\nold-kit', 'Do not use x-kit,\nOld-Kit',
                     'Не чіпай x-kit і\nOld-Kit', 'Never touch the\nOld-Kit folder.', 'Не чіпай x-kit —\nOld-Kit', 'Ніколи не чіпай\nx-kit,\nOld-Kit'):
            self.assertEqual(self.got(text + '\n\n## Далі\ngood-kit', 'old-kit', 'x-kit', 'good-kit'), ['good-kit'], text)

    def test_a_bare_prohibition_under_a_name_takes_it_back(self):
        for text in ('Стара тека old-kit\nНе чіпати', '- old-kit\n  Не запускати!', 'old-kit\nNever.'):
            self.assertEqual(self.got(text + '\n\ngood-kit', 'old-kit', 'good-kit'), ['good-kit'], text)
        self.assertEqual(self.got('Скіл good-kit обовʼязковий\nСтару теку не чіпати.', 'good-kit'), ['good-kit'], 'має свій предмет')
        self.assertEqual(self.got('old-kit — старий.\nНе запускати.', 'old-kit'), [], 'крапка не рятує: хибна позначка гірша')
        self.assertEqual(self.got('Беремо good-kit.\n\nНе чіпати.', 'good-kit'), ['good-kit'], 'окремий абзац')
        self.assertEqual(self.got('ЗАБОРОНЕНО.\nold-kit', 'old-kit'), [])

    def test_items_beside_a_forbidding_item(self):
        for text in ('- Never:\n- old-kit', '- Не чіпати\n- old-kit', '- Не запускати:\n\n- old-kit'):
            self.assertEqual(self.got(text + '\n\n## Далі\ngood-kit', 'old-kit', 'good-kit'), ['good-kit'], text)
        self.assertEqual(self.got('- не чіпати old\n- good-kit', 'good-kit'), ['good-kit'])

    def test_a_trailing_slash_is_a_mention(self):
        for rel in ('Work/web-kit', 'Work/app', 'Work/src'):
            self.project(rel, days=90)
        self.assertEqual(sorted(self.ticked(self.find('Code: `web-kit/` and app/.')['folders'])), ['app', 'web-kit'])
        self.assertEqual(sorted(self.ticked(self.find('See `app/`, web-kit/')['folders'])), ['app', 'web-kit'])
        self.assertEqual(self.ticked(self.find('x/web-kit/src and src/app')['folders']), [])

    def test_a_skill_named_only_where_it_is_forbidden_is_listed_unticked(self):
        self.project('Work/app', days=1, claude='Never use c-kit.\n')
        self.mine('a-pipeline', 'b-kit', 'c-kit', 'unused')
        got = self.find('Do not run a-pipeline.\n\n## Never\n- b-kit')
        self.assertEqual({s['name']: (s['tick'], s['why']['kind']) for s in got['skills']},
                         {'a-pipeline': (False, ''), 'b-kit': (False, ''), 'c-kit': (False, '')})
        self.assertIsNone(got['pipeline'])

    def test_a_folder_named_only_where_it_is_forbidden_stays_listed(self):
        for i in range(12):
            self.project(f'Work/p-{i:02}', days=1)
        self.project('Work/old-site', days=90)
        rows = self.find('Never touch old-site.')['folders']
        self.assertEqual([f['tick'] for f in rows if f['name'] == 'old-site'], [False])


    def test_what_the_space_forbids_is_not_ticked_for_any_other_reason(self):
        self.project('Work/old-site', days=1)
        self.project('Work/app', days=1, claude='Use old-kit and b-kit.\n')
        self.mine('old-kit', 'b-kit')
        got = self.find('Never touch old-site. Do not run old-kit.')
        self.assertEqual({f['name']: f['tick'] for f in got['folders']}, {'old-site': False, 'app': True})
        self.assertEqual({k['name']: k['tick'] for k in got['skills']}, {'old-kit': False, 'b-kit': True})
        got = self.find('Never touch old-site. Do not run old-kit.\n\nSometimes old-site/ and old-kit.')
        self.assertEqual({f['name']: f['tick'] for f in got['folders']}, {'old-site': False, 'app': True}, 'заборона сильніша за згадку деінде')


    def test_things_to_avoid_forbid(self):
        for text in ('Уникай old-kit.', 'Уникайте old-kit.', 'Избегай old-kit.', 'Избегайте old-kit.', '## Things to avoid\n- old-kit',
                     '## What to avoid\nold-kit.', '## Чого уникати\n- old-kit', '## Що уникати\n- old-kit', '## Чего избегать\n- old-kit',
                     '## Что избегать\n- old-kit', '## ⚠️ **What to avoid**\n\nold-kit'):
            self.assertEqual(self.got(text + '\n\n## Далі\ngood-kit', 'old-kit', 'good-kit'), ['good-kit'], text)

    def test_a_one_word_folder_on_a_forbidding_line_is_a_mention(self):
        for rel in ('Work/app', 'Work/web'):
            self.project(rel, days=1)
        for text in ('Never touch the app folder', 'Не чіпай App.', 'Не чіпати:\n- app', '## Never\n- app', 'Old stuff:\napp\nНе чіпати.',
                     '| Не чіпати |\n|---|\n| app |', 'Never touch app.\n\nWork happens in app/.'):
            self.assertEqual(self.ticked(self.find(text)['folders']), ['web'], text)
        for text in ('Never touch app-kit, my-app or x/app/src.', 'The app is great.'):
            self.assertEqual(sorted(self.ticked(self.find(text)['folders'])), ['app', 'web'], text)

    def test_a_one_word_folder_on_an_ordinary_line_still_needs_marks(self):
        self.project('Work/app', days=90)
        self.assertEqual(self.ticked(self.find('The app is great.')['folders']), [])
        self.assertEqual(self.ticked(self.find('The `app` is great.')['folders']), ['app'])

    def test_a_bare_prohibition_below_a_list_takes_back_the_whole_list(self):
        for text in ('- old-kit\n- x-kit\nНе чіпати', '1. old-kit\n\n2. x-kit\nНе чіпати.', '- old-kit\n  - deeper\n- x-kit\n  Never!',
                     'Старі:\n* old-kit\n* x-kit\n**Заборонено**', '| old-kit |\n| x-kit |\nНе чіпати'):
            self.assertEqual(self.got(text + '\n\n## Далі\ngood-kit', 'old-kit', 'x-kit', 'good-kit'), ['good-kit'], text)
        self.assertEqual(self.got('- good-kit\n\nТекст про інше.\n- x-kit\nНе чіпати', 'good-kit', 'x-kit'), ['good-kit'], 'лише той список')
        self.assertEqual(self.got('Беремо good-kit.\n- x-kit\nНе чіпати', 'good-kit', 'x-kit'), ['good-kit'], 'текст над списком лишається')


#: П'ять вигаданих файлів інструкцій: (текст, відмічені теки, відмічені скіли, скіли в переліку без позначки).
ORDINARY = {
    'uk headings': ("""# Дизайн кабінету
## Теки
- ~/Work/web-kit — бібліотека компонентів, не дублюй їх у макетах
- ~/Work/shop-app — застосунок магазину
- `admin-panel` — адмінка
## Скіли
- ui-check: перед здачею, без нього макет не приймаємо
- ux-review
- design-pipeline — веди кожну задачу через нього
## Важливо
Не чіпати ~/Work/old-site. Не запускати old-pipeline.
""", ['web-kit', 'shop-app', 'admin-panel'], ['ui-check', 'ux-review', 'design-pipeline'], ['old-pipeline']),
    'uk prose': ("""Компоненти беремо з web-kit
Екрани магазину лежать у shop-app
Перед здачею проганяй ui-check, не пропускай.
Задачі веди через design-pipeline
Стару теку old-site ніколи не відкривай.
""", ['web-kit', 'shop-app'], ['design-pipeline', 'ui-check'], []),
    'ru tables': ("""## Проекты
| Папка | Зачем |
|---|---|
| ~/Work/web-kit | компоненты |
| ~/Work/landing | лендинг, без бэкенда |
| `admin-panel` | админка |
## Скиллы
| Скилл | Когда |
|---|---|
| ui-check | всегда |
| figma-sync | если макет не из Figma |
| old-pipeline | не использовать |
""", ['web-kit', 'landing', 'admin-panel'], ['ui-check'], ['figma-sync', 'old-pipeline']),
    'en code block': ("""# Project setup
Components live in `web-kit/`, the shop in `shop-app/`.
Use ux-review before handoff and deploy-app to publish.
```
# publish
deploy-app --prod
```
## Don't forget
Run ui-check on every screen.
## Out of scope
- old-site
""", ['web-kit', 'shop-app'], ['ux-review', 'deploy-app'], ['ui-check']),
    'uk heading with без': ("""## Дизайн без Figma
Макети робимо в коді: ~/Work/web-kit і ~/Work/landing.
Скіли: ux-review, design-pipeline.
## Не тільки код
- figma-sync
## Чого не робити
- old-site
- old-pipeline
""", ['web-kit', 'landing'], ['ux-review', 'design-pipeline'], ['figma-sync', 'old-pipeline']),
    'nothing but prohibitions': ("""Заборонені теки:
- old-site
Запрещается запускать old-pipeline
Never run:
```
old-pipeline
```
Не використовувати:

| скіл |
|---|
| deploy-app |
""", [], [], ['old-pipeline', 'deploy-app']),
}


#: Таблиця в обидва боки — це й є опис того, як читаються заборони. `{}` нема: кожен рядок — саме те речення.
#: (речення власного AGENTS.md, чия позначка): мусить ЗНЯТИСЬ.
BANNED = (
    # контраст: лише назване ПІСЛЯ нього
    ('Use `new-kit` instead of `old-kit`.', 'old-kit'), ('Use new-kit rather than old-kit.', 'old-kit'), ('Everything except old-site.', 'old-site'),
    ('Work without old-kit.', 'old-kit'), ('Бери `new-kit` замість `old-kit`.', 'old-kit'), ('Усі проєкти, крім `old-site`.', 'old-site'),
    ('Усе, окрім old-site та old-kit.', 'old-kit'), ('Усе, окрім old-site, old-kit.', 'old-kit'), ('Працюй без old-kit.', 'old-kit'),
    ('Все, кроме old-site.', 'old-site'), ('Бери новое вместо old-kit.', 'old-kit'), ('Rather than old-kit, write new.', 'old-kit'),
    # стан: те саме речення
    ('`old-site` is not used anymore.', 'old-site'), ('`old-kit` is deprecated, stop using it.', 'old-kit'), ('old-kit was archived.', 'old-kit'),
    ('Legacy: old-site.', 'old-site'), ('old-site is no longer ours.', 'old-site'), ("old-kit isn't used.", 'old-kit'),
    ('old-kit — застарілий.', 'old-kit'), ('old-site більше не наш.', 'old-site'), ('old-site не використовується.', 'old-site'),
    ('Архівна тека old-site.', 'old-site'), ('old-site в архіві.', 'old-site'), ('old-kit устарел.', 'old-kit'), ('old-site больше не нужен.', 'old-site'),
    ('old-kit is forbidden.', 'old-kit'), ('old-kit заборонено.', 'old-kit'), ('old-kit запрещено.', 'old-kit'), ('old-kit, deprecated.', 'old-kit'),
    # відмова: названа в тому самому реченні
    ("Don't use old-site, old-kit.", 'old-kit'), ('Do not use old-site and never run old-kit.', 'old-kit'), ('Don’t touch old-site or old-kit.', 'old-site'),
    ('Avoid old-site; work without old-kit.', 'old-site'), ('Ignore old-kit.', 'old-kit'), ('We cannot use old-kit.', 'old-kit'),
    ('You should not run old-kit.', 'old-kit'), ("These aren't ours: old-site.", 'old-site'), ("`old-site` isn't ours.", 'old-site'),
    ('No changes in `old-site`, please.', 'old-site'), ('Stop using old-kit.', 'old-kit'), ('Never touch the app folder.', 'app'),
    ('Не чіпай old-site, без old-kit.', 'old-site'), ('Ніколи не запускай old-kit у old-site.', 'old-kit'), ('Ні old-site, ні інших.', 'old-site'),
    ('Не використовуй скіл deploy.', 'deploy'), ('Never use the deploy skill.', 'deploy'), ('Never use `deploy`.', 'deploy'),
    ('Ігноруй old-kit.', 'old-kit'), ('Никогда не запускай old-kit в old-site.', 'old-site'), ('Нельзя old-kit и old-site.', 'old-kit'),
    ('Never, under any circumstances, run the\nold-kit skill.', 'old-kit'), ('Не чіпай, будь ласка, old-site.', 'old-site'),
    # відмова без назви сягає назад лише зі словом про вжиток
    ('`old-site`. Не чіпай її.', 'old-site'), ('The old-site folder. Never touch it.', 'old-site'), ('old-kit — не використовуй.', 'old-kit'),
    ('old-site — не чіпати.', 'old-site'), ('old-site\nНе чіпати', 'old-site'), ('old-kit\nDeprecated.', 'old-kit'),
    # заголовок і список під заборонним рядком
    ('## Не використовувати\n- deploy', 'deploy'), ('## Deprecated\n- old-site', 'old-site'), ('## Never\n\n1. old-kit', 'old-kit'),
    ('Deprecated:\n- old-kit', 'old-kit'), ('Do not use:\n- list-kit\n- old-site', 'old-site'), ('Use all of these except:\n- old-site', 'old-site'),
    ('Не чіпати: old-site, old-kit.', 'old-kit'), ('| Скіл | Коли |\n|---|---|\n| old-kit | не использовать |', 'old-kit'),
    # заборона сильніша за дозвіл деінде у власному файлі
    #: Читається двояко — тоді без позначки: назва стоїть після «без», хоч заборона тут не про неї.
    ('Макет без помилок перевіряє `ds-check`.', 'ds-check'),
    ('Бери `old-kit`.\n\nНіколи не запускай old-kit.', 'old-kit'), ('Дизайн-система в old-site.\n\nНе чіпай old-site.', 'old-site'),
    ('Legacy — the old-kit folder.', 'old-kit'),
    ('Застаріле — тека old-kit.', 'old-kit'),
    ('Legacy — the old one, old-kit.', 'old-kit'),
    ('old-kit (не актуальний)', 'old-kit'),
    ('old-kit (не підтримується)', 'old-kit'),
    ('old-kit (not maintained)', 'old-kit'),
    ('old-kit (not for production)', 'old-kit'),
    ('Не беремо: репозиторій old-kit.', 'old-kit'),
    ('old-kit — це вже legacy.', 'old-kit'),
    ('old-kit — давно застарілий.', 'old-kit'),
    ('old-kit — повністю deprecated.', 'old-kit'),
    ('Старі макети в old-kit (не для нових екранів)', 'old-kit'),
    ('old-kit – deprecated, web-kit – current.', 'old-kit'),
    ('Ми не правимо old-kit.', 'old-kit'),
    ('old-site: не правити.', 'old-site'),
    ('`old-site`. Не править.', 'old-site'),
    ('Never import from old-kit.', 'old-kit'),
    ('`old-site`. Не імпортуй звідти.', 'old-site'),
    ('`old-site`. Не импортировать.', 'old-site'),
    ('old-kit is retired.', 'old-kit'),
    ('Leave old-site alone.', 'old-site'),
    ('`old-site`. Leave it alone.', 'old-site'),
    ('Не чіпати: old-site.', 'old-site'),
    ('Не чіпати ці теки: old-site.', 'old-site'),
    ('Не деплой: old-site.', 'old-site'),
    ('Не деплой: теку old-site.', 'old-site'),
    ('Never deploy: the old-site folder.', 'old-site'),
    ('Never deploy: the old-site repository.', 'old-site'),
    ('Never deploy: repo old-site.', 'old-site'),
    ('Беремо new-kit (не old-kit).', 'old-kit'),
    ('Беремо new-kit (крім old-kit).', 'old-kit'),
    ('old-site (legacy).', 'old-site'),
    ('old-site (не чіпати).', 'old-site'),
    ('Не чіпай стару теку (old-site).', 'old-site'),
    ('Never touch (under any circumstances) old-site.', 'old-site'),
)
#: Звичайні правила дизайнерів: позначка мусить ЛИШИТИСЬ.
KEPT = (
    ('Use components from `design-system`, do not copy them.', 'design-system'), ('Бери компоненти з `design-system` без змін.', 'design-system'),
    ('Take colours from design-system, not from hex.', 'design-system'), ('Компоненти — у `design-system`. Не копіюй їх.', 'design-system'),
    ('Бери design-system замість власних стилів.', 'design-system'), ('Use design-system instead of custom CSS.', 'design-system'),
    ('- Компоненти бери з `web-kit`, без власних копій.', 'web-kit'),
    ('- Лендинг (`landing-site`) верстай на тих самих токенах, не на hex.', 'landing-site'),
    ('- Адмінка `admin-app`: не додавай нових кольорів.', 'admin-app'), ('- Перевіряй `ds-check`, а не на око.', 'ds-check'),
    ('- Check with `ds-check` instead of by eye.', 'ds-check'), ('- Use components from `web-kit`, do not copy them.', 'web-kit'),
    ('- `landing-site` uses the same tokens, no raw hex.', 'landing-site'), ('- In `admin-app` never add new colours.', 'web-kit'),
    ('Без зайвих тіней. Не використовуй градієнти.\nПісля змін запускай `ds-check`.', 'ds-check'),
    ('Макет у `web-kit` — без власних шрифтів.', 'web-kit'),
    ('Не забудь про `ds-check`, але не поспішай.', 'web-kit'), ('Use web-kit but do not rush.', 'web-kit'),
    ('Бери web-kit, але не копіюй стилі.', 'web-kit'), ('Собирай из web-kit, без лишних обёрток.', 'web-kit'),
    ('Компоненты в web-kit. Не копируй их.', 'web-kit'), ('Run `ds-check` without extra flags.', 'ds-check'),
    ('Use good-kit.\nNot prototypes.', 'good-kit'), ('Never hardcode colours. Use web-kit tokens.', 'web-kit'),
    ('## Дизайн без Figma\nМакети робимо в web-kit.', 'web-kit'),
    ('Не вигадуй своїх кольорів: бери `design-system`.', 'design-system'),
    ('Never, ever, run old-kit. Бери `new-kit`.', 'new-kit'),
    ("Don't invent colours: take them from `design-system`.", 'design-system'),
    ('Беремо `new-kit` (не old-kit).', 'new-kit'),
    ('Бери `design-system` (не копіюй компоненти).', 'design-system'),
    ('Тека `web-kit` тільки для читання (read-only).', 'web-kit'),
    ('Use `design-system` components, do not copy them.', 'design-system'),
)
#: Чужий `CLAUDE.md`: лише стан, контраст і відмова зі словом про вжиток.
FOREIGN_BANNED = (
    ('Never touch `old-site`.', 'old-site'), ('Do not use design-system here.', 'design-system'), ('old-site is deprecated.', 'old-site'),
    ('Use new-kit instead of old-site.', 'old-site'), ('Не чіпай design-system.', 'design-system'), ('Never deploy from here.\ndeploy is legacy.', 'deploy'),
)
FOREIGN_KEPT = (
    ('Do not duplicate tokens from `design-system`, import them.', 'design-system'),
    ('Не копіюй токени з design-system, імпортуй їх.', 'design-system'), ('Never fork design-system.', 'design-system'),
    ('Бери design-system без змін.', 'design-system'),
)


#: Пʼять цілих файлів: (текст, чого з названого в ньому наперед НЕ відмічено).
WHOLE = (
    ('# Кабінет клієнта\n\nОсновний код у `web-kit`, лендинг у `landing-site`. Адмінка — `admin-app`.\nПеревіряй макет скілом `ds-check`.', ()),
    ('# Правила\n\n- Компоненти бери з `web-kit`, без власних копій.\n- Лендинг (`landing-site`) верстай на тих самих токенах, не на hex.\n'
     '- Адмінка `admin-app`: не додавай нових кольорів.\n- Перевіряй `ds-check`, а не на око.', ()),
    ('## Проєкти\n- `web-kit` — дизайн-система\n- `landing-site` — сайт\n\n## Стиль\nБез зайвих тіней. Не використовуй градієнти.\n'
     'Після змін запускай `ds-check`.', ()),
    ('We design in web-kit and landing-site. The admin lives in admin-app.\nRun `ds-check` before handing over.', ()),
    #: «In admin-app never add new colours» — відмова й назва в одній частині: читається двояко.
    ('- Use components from `web-kit`, do not copy them.\n- `landing-site` uses the same tokens, no raw hex.\n'
     '- In `admin-app` never add new colours.\n- Check with `ds-check` instead of by eye.', ('admin-app',)),
)


class Table(Case):
    """Кожне речення — окремо: тека з нього знімає чи зберігає позначку, скіл — так само."""

    def places(self):
        for rel in ('old-site', 'new-kit', 'design-system', 'web-kit', 'landing-site', 'admin-app', 'app', 'other'):
            self.project(f'Work/{rel}', days=1)
        self.mine('old-kit', 'new-kit', 'list-kit', 'deploy', 'ds-check', 'good-kit')

    def check(self, table, ticked, foreign=False):
        self.places()
        md = os.path.join(self.home, 'Work', 'other', 'CLAUDE.md')
        for text, name in table:
            with self.subTest(text):
                self.put(md, text if foreign else '# x\n')
                said = '' if foreign else text
                got = self.find(said)
                rows = [r for r in got['folders'] + got['skills'] if r['name'] == name]
                if not ticked and not rows:
                    continue                      # скіл, названий лише в чужому файлі-забороні, в переліку може не бути
                self.assertTrue(rows, name)
                self.assertEqual([r['tick'] for r in rows], [ticked] * len(rows), name)

    def test_a_dash_is_an_edge_of_a_clause(self):
        self.assertEqual(cf.allowed('Бери web-kit — не old-kit.', ['web-kit', 'old-kit']), 'Бери web-kit — ')
        kept = cf.allowed('old-kit – deprecated, web-kit – current.', ['web-kit', 'old-kit'])
        self.assertEqual(('old-kit' in kept, 'web-kit' in kept), (False, True))

    def test_five_whole_files(self):
        for rel in ('web-kit', 'landing-site', 'admin-app'):
            self.project(f'Work/{rel}', days=30)          # позначка лише за згадкою
        self.mine('ds-check', 'deploy')
        for text, out in WHOLE:
            got = self.find(text)
            named = [n for n in ('web-kit', 'landing-site', 'admin-app', 'ds-check') if n in text and n not in out]
            self.assertEqual(sorted(self.ticked(got['folders'] + got['skills'])), sorted(named), text)

    def test_a_ban_takes_the_tick(self):
        with mock.patch.object(cf, 'OFFER_MAX', 50):
            self.check(BANNED, False)

    def test_an_ordinary_rule_keeps_the_tick(self):
        with mock.patch.object(cf, 'OFFER_MAX', 50):
            self.check(KEPT, True)

    def test_a_ban_in_another_project_takes_the_tick(self):
        with mock.patch.object(cf, 'OFFER_MAX', 50):
            self.check(FOREIGN_BANNED, False, foreign=True)

    def test_an_ordinary_rule_in_another_project_keeps_the_tick(self):
        with mock.patch.object(cf, 'OFFER_MAX', 50):
            self.check(FOREIGN_KEPT, True, foreign=True)


class Ordinary(Case):
    def test_the_five_files(self):
        for rel in ('web-kit', 'shop-app', 'admin-panel', 'landing', 'old-site'):
            self.project(f'Work/{rel}', days=40)
        self.mine('ui-check', 'ux-review', 'design-pipeline', 'deploy-app', 'old-pipeline', 'figma-sync')
        ticks = 0
        for title, (text, folders, skills, quiet) in ORDINARY.items():
            with self.subTest(title):
                got = self.find(text)
                self.assertEqual(sorted(self.ticked(got['folders'])), sorted(folders))
                self.assertEqual({s['name']: s['tick'] for s in got['skills']}, {**{n: True for n in skills}, **{n: False for n in quiet}})
                self.assertEqual(len(got['folders']), 5)
                ticks += len(self.ticked(got['folders'])) + len(self.ticked(got['skills']))
        #: Три, яких бракує, читаються двояко: розділи «## Don't forget» і «## Не тільки код» та «если макет не из Figma» в таблиці.
        self.assertEqual(ticks, 22, 'з 25 очікуваних')


#: Ще три вигадані файли: (текст, відмічені теки, відмічені скіли, скіли в переліку без позначки).
LONGER = {
    'uk': ("""# Кабінет клієнта
Робимо макети для CRM. Відповідай українською.

## Де що лежить
| Тека | Що там |
| --- | --- |
| `crm-front` | фронтенд, дивись токени тут |
| ~/Work/brand-assets | логотипи й шрифти |
| billing-api | контракти API (тільки читання) |

## Як працюємо
1. Перед макетом запусти `wireframe`.
2. Тексти проганяй через copy-review.
3. Доступність — a11y-check, обовʼязково.
4. Здавай через handoff

Випуск веди через release-pipeline.

## Не чіпати
- legacy-crm
- old-export
""", ['crm-front', 'brand-assets', 'billing-api'], ['wireframe', 'copy-review', 'a11y-check', 'release-pipeline'], ['old-export']),
    'ru': ("""Проект: портал документации.

**Важно!** Отвечай коротко, без воды.

Компоненты берём из crm-front, ассеты — из brand-assets.
Сам портал: `docs-portal/`.

Скиллы:
* screenshot-diff — после каждой правки
* token-sync, если менялись токены
* copy-review (не забывай про Ё)

Перед релизом:
```bash
# прогон
release-pipeline --dry
```

Что не трогаем: legacy-crm и sandbox-x.
Экспорт через old-export запрещён.
""", ['crm-front', 'brand-assets', 'docs-portal'], ['screenshot-diff', 'token-sync', 'copy-review', 'release-pipeline'], ['old-export']),
    'en': ("""# Mobile redesign

Primary code lives in ~/Work/mobile. The API contract is in ~/Work/billing-api.
Brand assets: [brand-assets](~/Work/brand-assets).

## Workflow
- Start with the `wireframe` skill
- Run a11y-check before every handoff
- Use handoff to publish
- Screenshots: screenshot-diff (don't skip on tablets)

Never commit secrets.
Use token-sync to pull the latest tokens.

## Things to avoid
legacy-crm, old-export.
""", ['mobile', 'billing-api', 'brand-assets'], ['wireframe', 'a11y-check', 'screenshot-diff', 'token-sync'], ['old-export']),
}


class Longer(Case):
    def test_the_three_longer_files(self):
        for rel in ('crm-front', 'billing-api', 'brand-assets', 'docs-portal', 'legacy-crm', 'mobile', 'sandbox-x'):
            self.project(f'Work/{rel}', days=40)
        self.mine('a11y-check', 'copy-review', 'release-pipeline', 'token-sync', 'screenshot-diff', 'old-export', 'wireframe', 'handoff')
        ticks = 0
        for title, (text, folders, skills, quiet) in LONGER.items():
            with self.subTest(title):
                got = self.find(text)
                self.assertEqual(sorted(self.ticked(got['folders'])), sorted(folders))
                self.assertEqual({s['name']: s['tick'] for s in got['skills']}, {**{n: True for n in skills}, **{n: False for n in quiet}})
                self.assertEqual(len(got['folders']), 7)
                ticks += len(self.ticked(got['folders'])) + len(self.ticked(got['skills']))
        self.assertEqual(ticks, 21, "з 23 очікуваних; handoff (одне слово без лапок) у переліку нема")


class Forbidding(Case):
    """Випадкові інструкції з заборонами всіх видів: назване лише в забороні не відмічається й пайплайном не стає."""
    NO = ('Не використовуй {a}.', 'Never run {a}.', 'Запрещается запускать {a}', 'Заборонені:\n- {a}\n- {b}', 'Do not run:\n```\n{a}\n{b}\n```',
          'Не використовувати:\n\n| що |\n|---|\n| {a} |\n| {b} |', '## Never\n- {a}\n- {b}\n\n## Work', "## 🚫 Don't\n{a}/\n\n## Work",
          '## Заборонено\n\n```\n{a}\n```\n\n## Work', 'Ніколи не чіпай\n{a} і {b}', 'Не чіпай\n\n- {a}\n- {b}', 'Never use the\n{a} skill.',
          'Out of scope:\n- {a}', 'Avoid `{a}/`, {b}/.', '| Не чіпати |\n|---|\n| {a} |', 'Ignored, `{a}`.',
          'Уникай {a}.', '## Things to avoid\n- {a}\n- {b}\n\n## Work', '- {a}\n- {b}\nНе чіпати', 'Never touch the {a} folder')
    YES = ('Use {a}.', 'Code: `{a}/`', '## Дизайн без Figma\n{a}, {b}', 'Run {a} before\nhandoff.', '- {a}\n- {b}', '| {a} | {b} |', 'Теки: {a}/ і `{b}`')
    FOLDERS = ('web-kit', 'shop-app', 'admin-panel', 'old-site', 'app')
    THINGS = FOLDERS + ('ui-check', 'ux-review', 'design-pipeline', 'deploy-app', 'old-pipeline', 'figma-sync')

    def test_nothing_forbidden_is_ticked(self):
        for name in self.FOLDERS:
            self.project(f'Work/{name}', days=40 if name in ('web-kit', 'shop-app') else 1)
        self.mine(*self.THINGS[len(self.FOLDERS):])
        ticks = 0
        for seed in range(400):
            rnd = random.Random(seed)
            blocks, said, banned = [], set(), set()
            for _ in range(rnd.randint(1, 8)):
                forbids = rnd.random() < 0.5
                a, b = rnd.sample(self.THINGS, 2)
                template = rnd.choice(self.NO if forbids else self.YES)
                blocks.append(template.format(a=a, b=b))
                (banned if forbids else said).update(n for n, mark in ((a, '{a}'), (b, '{b}')) if mark in template)
            text = '\n\n'.join(blocks) + '\n'
            got = self.find(text)
            ticked = set(self.ticked(got['folders'])) | set(self.ticked(got['skills']))
            self.assertEqual(ticked & (banned - said), set(), (seed, text))
            if got['pipeline']:
                self.assertNotIn(got['pipeline']['name'], banned - said, (seed, text))
            ticks += len(ticked)
        self.assertGreater(ticks, 500, 'генератор щось відмічає')


class Unread(Case):
    def test_without_the_instructions_nothing_is_ticked(self):
        self.project('Work/app', days=1, claude='Use a-pipeline.\n')
        self.mine('a-pipeline')
        got = self.find(None)
        self.assertEqual(([f['tick'] for f in got['folders']], [s['tick'] for s in got['skills']], got['pipeline']), ([False], [False], None))


class Long(unittest.TestCase):
    def test_a_long_run_without_spaces_does_not_stall_the_search(self):
        started = time.monotonic()
        self.assertEqual(cf.words('x' * 100000 + ' a/b'), 'x' * 100000 + '  ')
        self.assertLess(time.monotonic() - started, 3)


    def test_many_short_lines_do_not_stall_it_either(self):
        started = time.monotonic()
        self.assertEqual(cf.allowed('a\n' * 60000).count('a'), 60000)
        self.assertLess(time.monotonic() - started, 3)


class Checked(unittest.TestCase):
    def test_every_path_is_checked_by_the_function_of_folder_add(self):
        where = sc.Env('/nowhere', '', ())
        with mock.patch.object(sc, 'check_path', lambda p, e: (p, None) if p == '/a' else (None, 'path-missing')):
            self.assertEqual(cf.check_many(['/a', '/b'], where), (['/a'], [{'path': '/b', 'code': 'path-missing'}]))


if __name__ == '__main__':
    unittest.main()
