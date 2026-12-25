"""Політика мосту дозволів і будівник відповідей (`app/agent_policy.py`): що канвас дозволяє сам, що йде до людини, як будується відповідь."""
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_policy as ap  # noqa: E402


def req(name, inp=None, uid='toolu_1'):
    return {'tool_name': name, 'input': inp if inp is not None else {}, 'tool_use_id': uid}


class ContextFolders(unittest.TestCase):
    """Теки контексту простору: читати — без картки, правити — ніяк (план D2)."""

    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        root = os.path.realpath(t.name)
        self.task, self.proj, self.other = (os.path.join(root, n) for n in ('task', 'project one', 'other'))
        for d in (self.task, self.proj, self.other):
            os.makedirs(d)

    def decide(self, name, inp, always=()):
        return ap.decide({'tool_name': name, 'input': inp, 'tool_use_id': 't'}, task_dir=self.task, always=always, readonly=(self.proj,),
                         readable=(self.proj,))

    def test_an_edit_in_a_project_folder_is_refused_with_a_reason_whatever_was_allowed_always(self):
        for name, key in (('Write', 'file_path'), ('Edit', 'file_path'), ('MultiEdit', 'file_path'), ('NotebookEdit', 'notebook_path')):
            for path in (os.path.join(self.proj, 'a.css'), os.path.join(self.task, '..', 'project one', 'a')):
                for always in ((), (name,)):
                    self.assertEqual(self.decide(name, {key: path}, always), {'route': 'deny', 'message': ap.READONLY_MESSAGE}, (name, path, always))

    def test_a_link_from_the_task_into_the_folder_is_the_folder(self):
        os.symlink(self.proj, os.path.join(self.task, 'peek'))
        self.assertEqual(self.decide('Write', {'file_path': 'peek/a'})['route'], 'deny')

    def test_reading_the_folder_needs_no_card(self):
        for name, inp in (('Read', {'file_path': os.path.join(self.proj, 'a')}), ('Grep', {'pattern': 'x', 'path': self.proj}),
                          ('Glob', {'pattern': '*.md', 'path': self.proj})):
            self.assertEqual(self.decide(name, inp), {'route': 'auto', 'why': 'context'}, name)

    def test_the_same_folder_in_another_case_is_the_folder(self):
        other = os.path.join(os.path.dirname(self.proj), 'PROJECT ONE')
        if not os.path.exists(other):
            self.skipTest('диск розрізняє регістр')
        for path in (os.path.join(other, 'a'), os.path.join(other, 'new', 'b')):
            self.assertEqual(self.decide('Write', {'file_path': path})['route'], 'deny', path)
            self.assertEqual(self.decide('Read', {'file_path': path})['route'], 'auto', path)

    def test_case_is_folded_for_a_refusal_and_never_to_let_a_read_through(self):
        from unittest import mock
        other = os.path.join(os.path.dirname(self.proj), 'PROJECT ONE', 'a')
        with mock.patch.object(ap.space_context, 'inside', return_value=False):          # диск, що розрізняє регістр: це інша тека
            self.assertEqual(self.decide('Read', {'file_path': other})['route'], 'card')
            self.assertEqual(self.decide('Write', {'file_path': other})['route'], 'deny')

    def test_the_disk_is_never_asked_about_a_folder_that_did_not_answer(self):
        from unittest import mock
        with mock.patch.object(ap.space_context, 'inside', return_value=True) as asked:
            for name in ('Read', 'Edit'):
                self.assertEqual(self.call(name, os.path.join(self.other, 'a'), answered=())['route'], 'card', name)
        asked.assert_not_called()

    def test_an_edit_with_one_path_in_the_folder_is_refused(self):
        inp = {'file_path': os.path.join(self.task, 'a'), 'path': os.path.join(self.proj, 'b')}
        self.assertEqual(self.decide('Edit', inp)['route'], 'deny')

    def test_what_leads_out_of_the_folder_still_asks(self):
        os.symlink(self.other, os.path.join(self.proj, 'out'))
        for name, inp in (('Read', {'file_path': os.path.join(self.proj, 'out', 'k')}), ('Read', {'file_path': os.path.join(self.other, 'k')}),
                          ('Glob', {'pattern': '../**', 'path': self.proj}), ('Glob', {'pattern': '{..,x}/*', 'path': self.proj}), ('Glob', {'pattern': '/etc/*', 'path': self.proj}),
                          ('Glob', {'pattern': '~/*', 'path': self.proj}), ('Grep', {'pattern': 'x'}),
                          ('Read', {'file_path': os.path.join(self.proj, 'a'), 'path': self.other})):
            self.assertEqual(self.decide(name, inp)['route'], 'card', (name, inp))

    def test_a_brace_that_leads_out_of_the_folder_is_never_auto(self):
        out = ('{/etc,x}/*', '{x,~}/*', '{a,{b,/etc}}/*', '{a, /etc}', 'x/{.,}./y', '{..,x}/*', '{,x}/etc/*', '{a,b}{c,~/d}',
               '{/etc', '{a,' * 40 + 'b' + '}' * 40, '{a,b}' * 8)
        for name, key in (('Glob', 'pattern'), ('Grep', 'glob')):
            for pat in out:
                inp = {'pattern': 'x', 'path': self.proj, key: pat}
                self.assertEqual(self.decide(name, inp)['route'], 'card', (name, pat))
                got = ap.decide({'tool_name': name, 'input': dict(inp, path=self.task), 'tool_use_id': 't'}, task_dir=self.task, always=(name,))
                self.assertEqual(got['route'], 'card', ('«Завжди»', name, pat))
            for pat in ('*.{css,js}', 'src/{a,b}/**/*.{ts,tsx}', '{a,b}/*'):
                self.assertEqual(self.decide(name, {'pattern': 'x', 'path': self.proj, key: pat})['route'], 'auto', (name, pat))
        self.assertEqual(self.decide('Grep', {'pattern': '{/etc,x} \\.\\.', 'path': self.proj})['route'], 'auto', 'регулярка по вмісту — не шлях')

    def test_a_folder_that_is_only_held_refuses_edits_and_still_asks_to_read(self):
        held = lambda name: ap.decide({'tool_name': name, 'input': {'file_path': os.path.join(self.proj, 'a')}, 'tool_use_id': 't'},
                                      task_dir=self.task, readonly=(self.proj,))['route']
        self.assertEqual((held('Edit'), held('Read')), ('deny', 'card'))

    def test_a_held_folder_whose_disk_is_silent_does_not_hold_up_the_answer(self):
        import time
        from unittest import mock
        silent = '/nonexistent/net/lib'
        real = os.stat
        def slow(p, *a, **k):
            if str(p).startswith(silent):
                time.sleep(3)
            return real(p, *a, **k)
        started = time.monotonic()
        with mock.patch.object(os, 'stat', slow):
            got = ap.decide({'tool_name': 'Edit', 'input': {'file_path': os.path.join(self.task, 'a')}, 'tool_use_id': 't'},
                            task_dir=self.task, readonly=(silent,))
            held = ap.decide({'tool_name': 'Edit', 'input': {'file_path': silent + '/a'}, 'tool_use_id': 't'}, task_dir=self.task, readonly=(silent,))
        self.assertLess(time.monotonic() - started, 2)
        self.assertEqual((got['route'], held['route']), ('card', 'deny'))

    def test_a_request_about_a_file_in_a_held_folder_never_reaches_its_disk(self):
        import time
        from unittest import mock
        silent = '/nonexistent/net/lib'

        def slow(real):
            def call(p, *a, **k):
                if str(p).startswith(silent):
                    time.sleep(3)
                return real(p, *a, **k)
            return call
        ask = lambda name, path, **kw: ap.decide({'tool_name': name, 'input': {'file_path': path}, 'tool_use_id': 't'}, task_dir=self.task,
                                                 readonly=(silent, self.proj), readable=(self.proj,), **kw)
        started = time.monotonic()
        with mock.patch.object(os.path, 'realpath', slow(os.path.realpath)), mock.patch.object(os, 'stat', slow(os.stat)), \
                mock.patch.object(os, 'lstat', slow(os.lstat)):
            edits = [ask(name, path) for name in ('Write', 'Edit') for path in (silent + '/a', '/' + silent + '/x/../a')]
            reads = [ask('Read', silent + '/a'), ask('Read', silent + '/a', always=('Read',)), ask('Write', silent + '/../lib/a', always=('Write',))]
        self.assertLess(time.monotonic() - started, 2)
        self.assertEqual({d['route'] for d in edits}, {'deny'})
        self.assertEqual([d['route'] for d in reads], ['card', 'card', 'deny'])
        self.assertEqual((reads[0]['card']['outside'], reads[0]['card']['target']), (True, silent + '/a'))

    def call(self, name, path, *, answered, **kw):
        return ap.decide({'tool_name': name, 'input': {'file_path': path}, 'tool_use_id': 't'}, task_dir=self.task, readonly=(self.proj,),
                         readable=(self.proj,), answered=answered, **kw)

    def test_a_file_of_the_task_asks_nothing_of_a_project_disk(self):
        import time
        from unittest import mock
        real = os.stat

        def slow(p, *a, **k):
            if str(p) == self.proj or str(p).startswith(self.proj + os.sep):
                time.sleep(3)
            return real(p, *a, **k)
        for answered in ((), (self.proj,)):
            started = time.monotonic()
            with mock.patch.object(os, 'stat', slow), mock.patch.object(ap.space_context, 'inside', side_effect=AssertionError('asked')):
                got = [self.call(name, os.path.join(self.task, 'index.html'), answered=answered)['route'] for name in ('Edit', 'Read')]
            self.assertEqual(got, ['card', 'card'], answered)
            self.assertLess(time.monotonic() - started, 1)

    def test_a_folder_that_did_not_answer_this_time_is_judged_by_text_alone(self):
        from unittest import mock
        with mock.patch.object(ap.space_context, 'inside', side_effect=AssertionError('asked')), \
                mock.patch.object(os.path, 'realpath', side_effect=lambda p, **k: self.fail(p) if str(p).startswith(self.proj) else p):
            inside = os.path.join(self.proj, 'a')
            self.assertEqual([self.call(n, inside, answered=())['route'] for n in ('Edit', 'Read')], ['deny', 'card'])

    def test_the_text_of_a_path_is_compared_without_case_and_composition(self):
        import unicodedata
        root = os.path.dirname(self.proj)
        folder = os.path.join(root, unicodedata.normalize('NFC', 'Проєкт Київ'))
        for typed in (os.path.join(root, unicodedata.normalize('NFD', 'проєкт київ'), 'a'), os.path.join(folder.upper(), 'a')):
            got = ap.decide({'tool_name': 'Edit', 'input': {'file_path': typed}, 'tool_use_id': 't'}, task_dir=self.task, readonly=(folder,))
            self.assertEqual(got['route'], 'deny', typed)

    def test_a_link_from_a_readable_folder_into_a_held_one_is_not_a_free_read(self):
        """Тека, яку лише тримаємо (її правити не можна), читається через картку, хоч би звідки на неї вело посилання."""
        os.symlink(self.other, os.path.join(self.proj, 'link'))
        got = ap.decide({'tool_name': 'Read', 'input': {'file_path': os.path.join(self.proj, 'link', 'a')}, 'tool_use_id': 't'},
                        task_dir=self.task, readonly=(self.proj, self.other), readable=(self.proj,), answered=(self.proj, self.other))
        self.assertEqual(got['route'], 'card')

    def test_a_glob_that_climbs_from_a_project_folder_is_a_card(self):
        for pattern in ('..*/x', '*../x'):
            self.assertEqual(self.decide('Glob', {'pattern': pattern, 'path': self.proj})['route'], 'card', pattern)

    def test_one_of_two_paths_in_a_held_folder_that_is_silent_is_enough_to_refuse(self):
        import time
        from unittest import mock
        held, real = '/nonexistent/net/lib', os.path.realpath

        def silent(p, *a, **k):
            if str(p).startswith(held):
                time.sleep(3)
            return real(p, *a, **k)
        with mock.patch.object(os.path, 'realpath', silent):
            got = ap.decide({'tool_name': 'Write', 'input': {'file_path': os.path.join(self.task, 'a'), 'path': held + '/a'}, 'tool_use_id': 't'},
                            task_dir=self.task, readonly=(held,), answered=())
        self.assertEqual(got['route'], 'deny')

    def test_a_disk_that_stops_answering_leaves_a_card_and_never_a_free_call(self):
        import time
        from unittest import mock
        os.symlink(self.proj, os.path.join(self.task, 'into'))
        release = __import__('threading').Event()
        self.addCleanup(release.set)
        real = os.path.realpath

        def slow(p, *a, **k):
            if '/into' in str(p) or str(p).endswith('far'):
                release.wait(30)
            return real(p, *a, **k)
        started = time.monotonic()
        with mock.patch.object(os.path, 'realpath', slow), mock.patch.object(ap.space_context, 'PROBE_S', 0.2):
            got = [self.call(name, path, answered=(self.proj,), always=(name,))['route']
                   for name in ('Edit', 'Read') for path in ('into/a', os.path.join(self.proj, 'far'))]
        self.assertNotIn('auto', got)
        self.assertLess(time.monotonic() - started, 5)

    def test_a_folder_whose_check_is_late_is_not_taken_for_a_project_folder(self):
        from unittest import mock
        release = __import__('threading').Event()
        self.addCleanup(release.set)
        with mock.patch.object(ap.space_context, 'inside', lambda *a: release.wait(30)), mock.patch.object(ap.space_context, 'PROBE_S', 0.2):
            got = self.call('Read', os.path.join(self.other, 'a'), answered=(self.proj,))
        self.assertEqual(got['route'], 'card')

    def test_a_path_with_a_nul_byte_does_not_break_the_answer(self):
        for name in ('Edit', 'Read'):
            self.assertEqual(self.decide(name, {'file_path': os.path.join(self.task, 'a\x00')})['route'], 'card', name)
        self.assertEqual(self.decide('Edit', {'file_path': os.path.join(self.proj, 'a\x00')})['route'], 'deny')

    def test_a_bracket_with_a_dot_and_a_fixed_part_that_leads_out_both_ask(self):
        os.symlink(self.other, os.path.join(self.proj, 'out'))
        os.makedirs(os.path.join(self.proj, 'src'))
        for name, key in (('Glob', 'pattern'), ('Grep', 'glob')):
            ask = lambda pat: self.decide(name, {'pattern': 'x', 'path': self.proj, key: pat})['route']
            for pat in ('[.][.]/other/*', 'a/[.x]./*', 'out/*', 'src/../out/*', 'out', '{src,out}/*.md'):
                self.assertEqual(ask(pat), 'card', (name, pat))
            for pat in ('src/*', 'src/[ab]*.css', '{src,nope}/*'):
                self.assertEqual(ask(pat), 'auto', (name, pat))

    def test_an_escaped_or_extended_pattern_that_may_leave_the_folder_asks(self):
        os.symlink(self.other, os.path.join(self.proj, 'out'))
        for name, key in (('Glob', 'pattern'), ('Grep', 'glob')):
            for pat in (r'\.\./*', r'\.\./\.\./etc/*', r'.\./x', r'\/etc/*', r'\~/*', r'o\ut/*', '@(..)/*', '+(.)./*', '.@(.)/x', '!(x)/*', '*(a)/b', '?(a)/b', r'@\\(..)/*'):
                inp = {'pattern': 'x', 'path': self.proj, key: pat}
                self.assertEqual(self.decide(name, inp)['route'], 'card', (name, pat))
            for pat in (r'a\*b/*.md', 'app/(main)/*', 'app/(main)/(tabs)/page.tsx', '(main)/*'):       # групи маршрутів — звичайні імена
                self.assertEqual(self.decide(name, {'pattern': 'x', 'path': self.proj, key: pat})['route'], 'auto', (name, pat))

    def test_shell_commands_ask_as_always(self):
        self.assertEqual(self.decide('Bash', {'command': f'rm "{self.proj}/a"'})['route'], 'card')
        self.assertEqual(self.decide('Write', {'file_path': os.path.join(self.other, 'a')})['route'], 'card')

    def test_without_a_context_nothing_changes(self):
        req = {'tool_name': 'Write', 'input': {'file_path': os.path.join(self.proj, 'a')}, 'tool_use_id': 't'}
        self.assertEqual(ap.decide(req, task_dir=self.task)['route'], 'card')


class Base(unittest.TestCase):
    def setUp(self):
        self.task = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.task, True)

    def d(self, r, always=()):
        return ap.decide(r, task_dir=self.task, always=always)


TEAM_ID = 'tttttttt-2222'
REPLY, RESOLVE = 'mcp__deai__comment_reply', 'mcp__deai__comment_resolve'


class TeamCard(Base):
    """Розмова командної картки: команді без «так» дизайнера не йде нічого."""

    def team(self, name, inp=None, always=()):
        return ap.decide(req(name, inp or {}), task_dir=self.task, always=always, team_card=True)

    def test_the_four_ways_through_deai_are_refused_whatever_was_allowed(self):
        self.assertEqual(sorted(ap.TEAM_WRITES), ['mcp__deai__comment_reply', 'mcp__deai__comment_resolve', 'mcp__deai__flow_edit', 'mcp__deai__publish'])
        for name in ap.TEAM_WRITES:
            self.assertEqual(self.team(name, always={name}), {'route': 'deny', 'message': ap.TEAM_CARD_MESSAGE}, name)

    def test_commands_and_other_servers_ask_every_time_and_offer_no_always(self):
        for name, inp in (('Bash', {'command': 'npm run build'}), ('Monitor', {'command': 'tail -f x'}), ('Task', {'prompt': 'p'}),
                          ('Whatever', {}), ('mcp__figma__get_file', {'id': '1'})):
            out = self.team(name, inp, always={ap.always_key({'tool_name': name, 'input': inp})})
            self.assertEqual((out['route'], out['card']['options']), ('card', ['allow_once', 'reject_once']), name)

    def test_the_rest_of_the_conversation_goes_as_usual(self):
        self.assertEqual(self.team('mcp__deai__comments')['route'], 'auto')
        inside = {'file_path': os.path.join(self.task, 'a.css')}
        self.assertEqual(self.team('Write', inside, always={'Write'}), {'route': 'auto', 'why': 'always'})
        self.assertEqual(self.team('Write', inside)['card']['options'], list(ap.BUTTON_KINDS))
        self.assertEqual(self.team('WebFetch', {'url': 'http://x'}, always={'WebFetch'})['route'], 'auto')
        self.assertEqual(self.team('mcp__deai__iteration_new')['card']['options'], list(ap.BUTTON_KINDS))


class TeamWord(Base):
    """Виклик `deai`, що сам каже `team`, іде до дизайнера завжди, хоч які id; без слова двері команді нічого не напишуть, тож решта — сама."""

    def say(self, name, inp, **kw):
        return ap.decide(req(name, inp), task_dir=self.task, **kw)

    def test_without_the_word_the_two_tools_stay_automatic_whatever_the_ids(self):
        for name, inp in ((REPLY, {'id': TEAM_ID, 'text': 'x'}), (RESOLVE, {'ids': [TEAM_ID], 'reason': 'r', 'team': False})):
            self.assertEqual(self.say(name, inp), {'route': 'auto', 'why': 'deai'}, inp)

    def test_with_the_word_no_always_of_any_kind_answers(self):
        for word in (True, 'yes', 0, None, {}):
            inp = {'ids': ['aaaaaaaa-1111'], 'reason': 'done', 'team': word}
            for kw in ({}, {'always': {RESOLVE}}, {'plan': True, 'always': {RESOLVE}}, {'team_card': False}):
                out = self.say(RESOLVE, inp, **kw)
                self.assertEqual((out['route'], out['card']['options']), ('card', ['allow_once', 'reject_once']), (word, kw))
        for name in ('mcp__deai__flow_edit', 'mcp__deai__state'):
            self.assertEqual(self.say(name, {'team': True}, always={name})['route'], 'card', name)
        self.assertEqual(self.say('mcp__figma__get', {'team': True}, always={'mcp__figma__get'})['route'], 'auto', 'чужий інструмент — не наш параметр')

    def test_the_card_carries_the_target_and_the_words_apart_and_in_full(self):
        words = 'слово ' * 300 + '\nОСТАННЄ'
        out = self.say(RESOLVE, {'reason': words, 'ids': [TEAM_ID, 'aaaaaaaa-1111'], 'team': True})
        self.assertEqual(out['card']['team'], {'ids': [TEAM_ID, 'aaaaaaaa-1111'], 'text': words})
        out = self.say(REPLY, {'text': 'w' * 2000, 'id': TEAM_ID, 'team': True})
        self.assertEqual(out['card']['team'], {'ids': [TEAM_ID], 'text': 'w' * 2000})

    def test_what_cannot_be_shown_in_full_is_refused_before_anybody_is_asked(self):
        bad = [(REPLY, {'id': TEAM_ID, 'text': 'w' * 2001}), (RESOLVE, {'ids': [TEAM_ID], 'reason': 'w' * 2001}), (REPLY, {'id': TEAM_ID, 'text': 'a\u202eb'}),
               (REPLY, {'id': TEAM_ID}), (REPLY, {'id': 5, 'text': 'x'}), (REPLY, {'id': 'a' * 65, 'text': 'x'}), (RESOLVE, {'ids': [], 'reason': 'r'}),
               (RESOLVE, {'ids': ['a'] * 51, 'reason': 'r'}), (RESOLVE, {'ids': 'aaaaaaaa', 'reason': 'r'}), (RESOLVE, {'ids': ['x\u200b'], 'reason': 'r'})]
        for name, inp in bad:
            out = self.say(name, dict(inp, team=True))
            self.assertEqual(out['route'], 'deny', inp)
            self.assertIn('2000', out['message'])

    def test_a_team_card_still_refuses(self):
        out = self.say(REPLY, {'id': TEAM_ID, 'text': 'x', 'team': True}, team_card=True)
        self.assertEqual(out, {'route': 'deny', 'message': ap.TEAM_CARD_MESSAGE})


class Protected(Base):
    """Захищені шляхи `claude`: «Завжди» за них не відповідає — ні своє, ні позичене — і не пропонується."""

    def edit(self, path, always=('Edit', 'Write', 'MultiEdit', 'NotebookEdit'), tool='Edit', key='file_path'):
        return ap.decide(req(tool, {key: path}), task_dir=self.task, always=always)

    def asked(self, out, why):
        self.assertEqual((out['route'], out.get('card', {}).get('options')), ('card', ['allow_once', 'reject_once']), why)

    def test_a_line_in_the_git_config_is_asked_after_always_for_edit(self):
        os.makedirs(os.path.join(self.task, '.git'))           # `core.fsmonitor` тут виконує будь-яку команду під час `git add` самого канваса
        self.asked(self.edit(os.path.join(self.task, '.git', 'config')), 'fsmonitor')

    def test_every_listed_directory_and_file_whatever_the_case_or_the_tool(self):
        for d in ('.git', '.config/git', '.vscode', '.idea', '.husky', '.cargo', '.devcontainer', '.yarn', '.mvn', '.claude'):
            for path in (f'{d}/x', f'sub/{d.upper()}/y', os.path.join(self.task, d, 'z'), f'{d}/../{d}/q'):
                self.asked(self.edit(path), path)
        for name in ('.git', '.gitconfig', '.gitmodules', '.bashrc', '.bash_profile', '.bash_login', '.bash_aliases', '.bash_logout', '.zshrc', '.zprofile', '.zshenv',
                     '.zlogin', '.zlogout', '.profile', '.envrc', '.npmrc', '.yarnrc', '.yarnrc.yml', '.pnp.cjs', '.pnp.loader.mjs', '.pnpmfile.cjs', 'bunfig.toml',
                     '.bunfig.toml', '.bazelrc', '.bazelversion', '.bazeliskrc', '.pre-commit-config.yaml', 'lefthook.yml', 'lefthook.yaml', '.lefthook.yml',
                     '.lefthook.yaml', 'gradle-wrapper.properties', 'maven-wrapper.properties', '.devcontainer.json', '.ripgreprc', 'pyrightconfig.json',
                     '.mcp.json', '.claude.json', 'remote-settings.json'):
            self.asked(self.edit(f'deep/{name.upper()}', tool='Write'), name)
        self.asked(self.edit('.git/n.ipynb', tool='NotebookEdit', key='notebook_path'), 'notebook')

    def test_a_link_into_a_protected_place_counts(self):
        os.makedirs(os.path.join(self.task, '.git'))
        os.symlink(os.path.join(self.task, '.git'), os.path.join(self.task, 'plain'))
        self.asked(self.edit('plain/config'), 'посилання веде в `.git`')
        os.makedirs(os.path.join(self.task, 'real'))
        os.symlink(os.path.join(self.task, 'real'), os.path.join(self.task, '.vscode'))
        self.asked(self.edit('.vscode/tasks.json'), 'названо захищеним, хоч веде деінде')

    def test_ordinary_files_and_reading_are_not_concerned(self):
        for path in ('a.css', 'gitconfig', '.gitignore', 'git/config', '.config/other', 'it1/.gitkeep', 'my.git/x'):
            self.assertEqual(self.edit(path), {'route': 'auto', 'why': 'always'}, path)
        self.assertEqual(ap.decide(req('Read', {'file_path': '.git/config'}), task_dir=self.task, always={'Read'}), {'route': 'auto', 'why': 'always'})

    def test_blanks_around_a_path_do_not_hide_a_protected_place(self):
        for path in (' .git/config', '\n.git/config', '.bashrc ', os.path.join(self.task, '.bashrc') + '\n', ' .mcp.json\t', '\ufeff.git/config', '.bashrc\u00a0 \ufeff'):
            self.asked(self.edit(path), repr(path))
        self.assertEqual(self.edit(' a.css '), {'route': 'auto', 'why': 'always'})
        self.assertEqual(self.edit('my file.css'), {'route': 'auto', 'why': 'always'})

    def test_a_task_that_itself_lies_under_such_a_name_still_edits_its_files(self):
        task = os.path.join(self.task, '.claude', 'worktrees', 'w')
        os.makedirs(task)
        for path in ('a.css', os.path.join(task, 'a.css')):
            self.assertEqual(ap.decide(req('Edit', {'file_path': path}), task_dir=task, always={'Edit'}), {'route': 'auto', 'why': 'always'}, path)


class Blanks(Base):
    """Шлях із пробілами по краях: інструмент може їх обрізати, тож міряємо обидва прочитання — і як записано, і без них."""

    def setUp(self):
        super().setUp()
        self.home = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.home, True)

    def test_a_path_out_of_the_task_is_still_out_of_it(self):
        out = os.path.join(self.home, 'notes.txt')
        for tool, key in (('Edit', 'file_path'), ('NotebookEdit', 'notebook_path'), ('Read', 'file_path'), ('Grep', 'path')):
            for path in (' ' + out, '\n' + out, '\ufeff' + out, ' ~/x', ' ../x'):
                got = ap.decide(req(tool, {key: path, 'pattern': 'x'}), task_dir=self.task, always={tool})
                self.assertEqual((got['route'], got.get('card', {}).get('outside')), ('card', True), (tool, path))
        got = ap.decide(req('Edit', {'file_path': ' ' + out}), task_dir=self.task)
        self.assertEqual(got['card']['target'], os.path.realpath(out), 'картка називає місце, куди це може вийти')

    def test_the_path_as_written_counts_too(self):
        os.symlink(self.home, os.path.join(self.task, ' link'))          # файл, чиє імʼя справді починається з пробілу, веде назовні
        got = ap.decide(req('Edit', {'file_path': ' link/a.css'}), task_dir=self.task, always={'Edit'})
        self.assertEqual((got['route'], got['card']['outside']), ('card', True))

    def test_a_link_with_a_blank_in_its_name_inside_a_readable_folder(self):
        folder = os.path.join(self.home, 'project')
        os.makedirs(os.path.join(folder, 'src'))
        os.symlink(self.task, os.path.join(folder, ' out'))              # з теки проєкту посилання веде геть із неї
        look = lambda pattern: ap.decide(req('Glob', {'pattern': pattern, 'path': folder}), task_dir=self.task, readonly=[folder], readable=[folder])
        self.assertEqual(look(' out/*')['route'], 'card')
        self.assertEqual(look('src/*'), {'route': 'auto', 'why': 'context'})

    def test_a_glob_with_blanks_around_it(self):
        for pattern in (' /etc/*', '\n~/*', '\ufeff/etc/*', ' ../*'):
            got = ap.decide(req('Glob', {'pattern': pattern}), task_dir=self.task, always={'Glob'})
            self.assertEqual((got['route'], got.get('card', {}).get('outside')), ('card', True), repr(pattern))
        self.assertEqual(ap.decide(req('Glob', {'pattern': ' *.css '}), task_dir=self.task, always={'Glob'}), {'route': 'auto', 'why': 'always'})

    def test_a_folder_that_is_only_read_is_not_edited_that_way(self):
        folder = os.path.join(self.home, 'project')
        os.makedirs(folder)
        inside = ' ' + os.path.join(folder, 'a.css')
        edit = ap.decide(req('Edit', {'file_path': inside}), task_dir=self.task, readonly=[folder], readable=[folder])
        self.assertEqual(edit, {'route': 'deny', 'message': ap.READONLY_MESSAGE})
        read = ap.decide(req('Read', {'file_path': inside}), task_dir=self.task, readonly=[folder], readable=[folder])
        self.assertEqual(read['route'], 'card', 'сумнівний запис шляху без питання не читаємо')


class OtherServerName(Base):
    """Наш сервер під чужим імʼям (так його міг назвати дизайнер у своїх налаштуваннях): слово `team` однаково веде до людини."""

    def test_the_two_tools_of_any_server_ask_when_they_say_team(self):
        for name in ('mcp__deai-canvas__comment_reply', 'mcp__x__comment_resolve'):
            out = ap.decide(req(name, {'team': True, 'text': 'w' * 9000}), task_dir=self.task, always={name})
            self.assertEqual((out['route'], out['card']['options'], 'team' in out['card']), ('card', ['allow_once', 'reject_once'], False), name)
            self.assertEqual(ap.decide(req(name, {'team': False}), task_dir=self.task, always={name}), {'route': 'auto', 'why': 'always'}, name)


class Routes(Base):
    def test_listed_deai_tools_are_allowed_without_a_card(self):
        for name in sorted(ap.AUTO_TOOLS):
            self.assertEqual(self.d(req(f'mcp__deai__{name}'))['route'], 'auto', name)

    def test_unlisted_deai_tools_ask(self):
        for name in ('flow_edit', 'iteration_new', 'shoot', 'sync', 'publish', 'unknown'):
            self.assertEqual(self.d(req(f'mcp__deai__{name}'))['route'], 'card', name)

    def test_another_server_with_the_same_tool_name_asks(self):
        self.assertEqual(self.d(req('mcp__evil__state'))['route'], 'card')
        self.assertEqual(self.d(req('state'))['route'], 'card')

    def test_the_bridge_never_denies_on_its_own(self):
        for r in (req('Write', {'file_path': '/etc/hosts'}), req('Bash', {'command': 'rm -rf /'}), req('WebFetch', {'url': 'http://x'}), req('Whatever')):
            self.assertIn(self.d(r)['route'], ('card', 'auto'))
        self.assertEqual(self.d(req('Write', {'file_path': '/etc/hosts'}))['route'], 'card')

    def test_a_write_inside_the_task_is_never_auto_by_itself(self):
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a.css')}))['route'], 'card')

    def test_the_always_rule_is_by_tool_name_and_only_inside_the_task(self):
        inside = req('Write', {'file_path': os.path.join(self.task, 'a.css')})
        self.assertEqual(self.d(inside, always={'Write'}), {'route': 'auto', 'why': 'always'})
        self.assertEqual(self.d(req('Edit', {'file_path': os.path.join(self.task, 'a.css')}), always={'Write'})['route'], 'card')
        self.assertEqual(self.d(req('Write', {'file_path': '/etc/hosts'}), always={'Write'})['route'], 'card')
        link = os.path.join(self.task, 'ln')
        os.symlink('/etc', link)
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(link, 'hosts')}), always={'Write'})['route'], 'card')
        npm = req('Bash', {'command': 'npm test'})
        self.assertEqual(self.d(npm, always={'Bash'})['route'], 'card', 'саме імʼя команди нічого не дозволяє')
        self.assertEqual(self.d(npm, always={ap.always_key(npm)})['route'], 'auto')

    def test_in_plan_mode_always_answers_neither_an_edit_nor_an_exact_input(self):
        edit = req('Write', {'file_path': os.path.join(self.task, 'a.css')})
        run = req('Bash', {'command': 'ls'})
        for r, route in ((edit, 'card'), (run, 'card'), (req('WebSearch', {}), 'auto'), (req('mcp__mail__send', {}), 'auto'),
                         (req('Grep', {'path': self.task}), 'auto')):
            given = {ap.always_key(r)}
            self.assertEqual(self.d(r, always=given)['route'], 'auto', r)
            self.assertEqual(ap.decide(r, task_dir=self.task, always=given, plan=True)['route'], route, r)

    def test_the_question_tool_is_never_auto_and_never_a_file_card(self):
        q = {'questions': [{'question': 'Q?', 'options': [{'label': 'a'}]}]}
        for always in ((), {'AskUserQuestion'}):
            d = self.d(req('AskUserQuestion', q), always=always)
            self.assertEqual(d['route'], 'question')
            self.assertEqual(d['ask']['questions'][0]['key'], 'question_0')
        with self.assertRaises(ap.PolicyError):
            self.d(req('AskUserQuestion', {}))
        with self.assertRaises(ap.PolicyError):
            self.d(req('AskUserQuestion', {'questions': [{'options': []}]}))


class RoutesReview(Base):
    def test_always_given_as_a_str_is_not_a_substring_test(self):
        self.assertNotEqual(self.d(req('Wr'), always='Write')['route'], 'auto')
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a')}), always='Write')['route'], 'card')

    def test_a_non_string_path_counts_as_outside(self):
        self.assertEqual(self.d(req('Write', {'file_path': ['/etc']}), always={'Write'})['route'], 'card')
        c = self.d(req('Write', {'file_path': ['/etc']}))['card']
        self.assertTrue(c['outside'])
        self.assertEqual(self.d(req('Write', {'file_path': 5}), always={'Write'})['route'], 'card')
        self.assertEqual(self.d(req('Write', {'file_path': ''}), always={'Write'})['route'], 'auto')

    def test_a_glob_pattern_that_leaves_the_task_counts_as_outside(self):
        for tool in ('Glob',):
            for pat in ('/etc/*', '~/x', '../x', 'a/../b', 'a\\..\\b'):
                d = self.d(req(tool, {'pattern': pat}), always={tool})
                self.assertEqual(d['route'], 'card', (tool, pat))
                self.assertTrue(d['card']['outside'], (tool, pat))
            for pat in ('**/*.css', 'a..b', 'src/*.js'):
                self.assertEqual(self.d(req(tool, {'pattern': pat}), always={tool})['route'], 'auto', (tool, pat))
        self.assertEqual(self.d(req('Write', {'pattern': '/etc/*'}), always={'Write'})['route'], 'auto')

    def test_a_grep_pattern_is_content_not_a_location(self):
        inside_dir = os.path.join(self.task, 'src')
        for pat in ('/api/', '~x', '../y', '/etc/*'):
            self.assertEqual(self.d(req('Grep', {'pattern': pat, 'path': inside_dir}), always={'Grep'})['route'], 'auto', pat)
            self.assertFalse(self.d(req('Grep', {'pattern': pat, 'path': inside_dir}))['card']['outside'], pat)
        self.assertEqual(self.d(req('Grep', {'pattern': 'x', 'path': '/etc'}), always={'Grep'})['route'], 'card')

    def test_a_sibling_directory_that_shares_the_prefix_is_outside(self):
        sibling = self.task + '2'
        os.mkdir(sibling)
        self.addCleanup(shutil.rmtree, sibling, True)
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(sibling, 'x')}), always={'Write'})['route'], 'card')
        self.assertTrue(self.d(req('Write', {'file_path': os.path.join(sibling, 'x')}))['card']['outside'])

    def test_a_nul_byte_in_a_path_is_a_card(self):
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a\x00b')}), always={'Write'})['route'], 'card')
        self.assertFalse(ap.inside(os.path.join(self.task, 'a\x00b'), self.task))


class Cards(Base):
    def card(self, r):
        return self.d(r)['card']

    def test_edit_inside_is_relative_and_outside_is_flagged(self):
        c = self.card(req('Edit', {'file_path': os.path.join(self.task, 'iterations', 'it1', 'styles.css')}))
        self.assertEqual((c['what'], c['target'], c['outside']), ('edit', os.path.join('iterations', 'it1', 'styles.css'), False))
        c = self.card(req('Write', {'file_path': '/etc/hosts'}))
        self.assertEqual((c['target'], c['outside']), (os.path.realpath('/etc/hosts'), True))
        c = self.card(req('Write', {'file_path': 'rel/a.css'}))
        self.assertEqual((c['target'], c['outside']), (os.path.join('rel', 'a.css'), False))
        self.assertTrue(self.card(req('Write', {'file_path': '../x.css'}))['outside'])

    def test_a_symlink_inside_the_task_that_leads_out_is_outside(self):
        os.symlink('/etc', os.path.join(self.task, 'ln'))
        self.assertTrue(self.card(req('Edit', {'file_path': os.path.join(self.task, 'ln', 'hosts')}))['outside'])

    def test_kinds(self):
        self.assertEqual(self.card(req('Bash', {'command': 'npm test'}))['what'], 'run')
        self.assertEqual(self.card(req('WebFetch', {'url': 'https://example.com/x'}))['target'], 'https://example.com/x')
        self.assertEqual(self.card(req('WebSearch', {'query': 'q'}))['what'], 'open')
        self.assertEqual(self.card(req('Read', {'file_path': '/etc/hosts'}))['outside'], True)
        self.assertEqual((self.card(req('Glob', {}))['what'], self.card(req('Glob', {}))['outside']), ('read', False))
        c = self.card(req('mcp__deai__flow_edit', {'x': 1}))
        self.assertEqual((c['what'], c['tool'], c['server']), ('other', 'mcp__deai__flow_edit', 'deai'))
        self.assertEqual(self.card(req('Task'))['what'], 'other')

    def test_an_other_tool_shows_what_it_was_given(self):
        c = self.card(req('mcp__mail__send', {'to': 'a@example.invalid', 'body': 'Привіт'}))
        self.assertEqual((c['what'], c['server'], c['truncated']), ('other', 'mail', False))
        self.assertIn('mcp__mail__send', c['target'])
        self.assertIn('a@example.invalid', c['target'])
        self.assertEqual(json.loads(c['full']), {'to': 'a@example.invalid', 'body': 'Привіт'})
        c = self.card(req('ExitPlanMode', {'plan': 'Step one\nStep two'}))
        self.assertEqual((c['target'], c['full']), ('Step one\nStep two', 'Step one\nStep two'))
        c = self.card(req('Task', {'prompt': 'x' * 900}))
        self.assertEqual((len(c['target']), c['truncated']), (ap.TARGET_MAX, True))
        self.assertIn('x' * 900, c['full'])
        c = self.card(req('Task', {'prompt': 'a\x00b' + 'y' * 5000}))
        self.assertNotIn('\x00', c['full'])
        self.assertLessEqual(len(c['full']), ap.TEXT_MAX)
        c = self.card(req('Whatever'))
        self.assertEqual((c['target'], c['truncated'], 'full' in c), ('Whatever', False, False))

    def test_a_tilde_path_is_expanded_before_the_inside_check(self):
        home = os.path.expanduser('~')
        c = self.card(req('Write', {'file_path': '~/.zshrc'}))
        self.assertEqual((c['outside'], c['target']), (True, os.path.realpath(os.path.join(home, '.zshrc'))))
        self.assertEqual(self.d(req('Write', {'file_path': '~/.zshrc'}), always={'Write'})['route'], 'card')
        self.assertEqual(self.card(req('Read', {'file_path': '~'}))['outside'], True)
        self.assertEqual(self.card(req('Write', {'file_path': 'sub/~/a.css'}))['outside'], False)

    def test_the_card_shows_the_real_path_of_the_first_outside_path(self):
        c = self.card(req('Edit', {'file_path': 'a', 'path': '/etc/x'}))
        self.assertEqual((c['target'], c['outside']), (os.path.realpath('/etc/x'), True))
        c = self.card(req('Write', {'file_path': os.path.join(self.task, '..', 'etc')}))
        self.assertEqual((c['target'], c['outside']), (os.path.join(os.path.dirname(self.task), 'etc'), True))
        os.symlink('/etc', os.path.join(self.task, 'ln'))
        c = self.card(req('Write', {'file_path': os.path.join(self.task, 'ln', 'hosts')}))
        self.assertEqual((c['target'], c['outside']), (os.path.realpath('/etc/hosts'), True))
        c = self.card(req('Glob', {'pattern': '/etc/*'}))
        self.assertEqual((c['target'], c['outside']), ('/etc/*', True))

    def test_a_tab_in_a_command_is_kept(self):
        self.assertEqual(ap.clean_text('curl\thttp://x'), 'curl\thttp://x')
        self.assertEqual(self.card(req('Bash', {'command': 'curl\thttp://x\r\nrm'}))['full'], 'curl\thttp://x\nrm')

    def test_overflow_marks_a_command_longer_than_the_cap(self):
        self.assertFalse(self.card(req('Bash', {'command': 'x' * ap.TEXT_MAX}))['overflow'])
        self.assertTrue(self.card(req('Bash', {'command': 'x' * (ap.TEXT_MAX + 1)}))['overflow'])
        self.assertTrue(self.card(req('WebFetch', {'url': 'u' * (ap.TEXT_MAX + 1)}))['overflow'])
        self.assertTrue(self.card(req('Task', {'prompt': 'p' * 5000}))['overflow'])
        self.assertTrue(self.card(req('ExitPlanMode', {'plan': 'p' * 5000}))['overflow'])
        self.assertFalse(self.card(req('Task', {'prompt': 'p'}))['overflow'])
        self.assertNotIn('overflow', self.card(req('Write', {'file_path': '/etc/hosts'})))
        self.assertNotIn('overflow', self.card(req('Whatever')))

    def test_buttons_are_the_three_kinds_only(self):
        self.assertEqual(self.card(req('Write'))['options'], ['allow_once', 'allow_always', 'reject_once'])

    def test_target_is_cleaned_and_capped_and_a_long_command_is_kept_in_full(self):
        c = self.card(req('Bash', {'command': 'ls\x00‮' + 'x' * 500}))
        self.assertNotIn('\x00', c['target'])
        self.assertNotIn('‮', c['target'])
        self.assertLessEqual(len(c['target']), ap.TARGET_MAX)
        cmd = 'echo ' + 'x' * 300 + ' && rm -rf build'
        c = self.card(req('Bash', {'command': cmd}))
        self.assertEqual(len(c['target']), ap.TARGET_MAX)
        self.assertIs(c['truncated'], True)
        self.assertEqual(c['full'], cmd)
        url = self.card(req('WebFetch', {'url': 'https://example.com/' + 'a' * 300}))
        self.assertTrue(url['truncated'] and url['full'].endswith('a'))

    def test_short_command_is_not_truncated_and_full_is_cleaned_and_capped(self):
        c = self.card(req('Bash', {'command': 'ls'}))
        self.assertEqual((c['truncated'], c['full']), (False, 'ls'))
        big = self.card(req('Bash', {'command': 'x' * 9000}))
        self.assertTrue(big['truncated'])
        self.assertEqual(len(big['full']), ap.TEXT_MAX)
        self.assertNotIn('\x00', self.card(req('Bash', {'command': 'a' * 250 + '\x00b'}))['full'])

    def test_edit_cards_have_no_full_text(self):
        c = self.card(req('Write', {'file_path': '/etc/hosts'}))
        self.assertNotIn('full', c)
        self.assertIs(c['truncated'], False)

    def test_parse_request(self):
        self.assertEqual(ap.parse_request({'tool_name': 'Write', 'input': {'a': 1}, 'tool_use_id': 'toolu_1'}), req('Write', {'a': 1}))
        self.assertEqual(ap.parse_request({'tool_name': 'Write'})['input'], {})
        for bad in (None, [], {}, {'tool_name': ''}, {'tool_name': 5}, {'tool_name': 'W', 'input': 'x'}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.parse_request(bad)


class ToolNames(unittest.TestCase):
    def test_a_tool_name_starts_with_a_letter(self):
        for ok in ('Write', 'Bash', 'Glob', 'mcp__deai__page_open', 'mcp__server__tool', 'a', 'Read.v2'):
            self.assertTrue(ap.TOOL_NAME_RE.fullmatch(ok), ok)
        for bad in ('--x', '_x', '-', '1x', '.x', ':x', '', 'a b', 'a' * 201):
            self.assertIsNone(ap.TOOL_NAME_RE.fullmatch(bad), bad)

    def test_clean_always_drops_names_that_could_pass_for_a_flag(self):
        import agent_store
        self.assertEqual(agent_store.clean_always(['--x', 'Write', '_x']), ['Write'])


class Responses(unittest.TestCase):
    def test_allow_and_deny_shapes(self):
        self.assertEqual(ap.allow({'a': 1}), {'behavior': 'allow', 'updatedInput': {'a': 1}})
        self.assertEqual(ap.deny('no'), {'behavior': 'deny', 'message': 'no'})

    def test_the_mcp_result_is_one_text_block_without_structured_content(self):
        for body in (ap.allow({'a': 1}), ap.deny('x'), ap.allow({})):
            r = ap.mcp_result(body)
            self.assertEqual(list(r), ['content'])
            self.assertEqual(len(r['content']), 1)
            self.assertEqual(r['content'][0]['type'], 'text')
            self.assertEqual(json.loads(r['content'][0]['text']), body)

    def test_deny_message_is_cleaned_and_capped(self):
        self.assertNotIn('\x00', ap.deny('a\x00b')['message'])
        self.assertLessEqual(len(ap.deny('x' * 900)['message']), 500)

    def test_clean_text_and_modes(self):
        self.assertEqual(ap.clean_text('a\x00b​c\nd'), 'abc\nd')
        self.assertEqual(len(ap.clean_text('x' * 5000)), 4000)
        self.assertEqual(sorted(ap.UI_MODES.values()), ['acceptEdits', 'auto', 'manual', 'plan'])
        for bad in ('bypassPermissions', 'dontAsk', 'default'):
            self.assertNotIn(bad, ap.MODE_VALUES)
        self.assertEqual(ap.DEFAULT_MODE, 'acceptEdits')


QS = {'questions': [{'question': 'Style?', 'header': 'S', 'multiSelect': False, 'options': [{'label': 'a', 'description': 'A'}, {'label': 'b'}]},
                    {'question': 'Where?', 'header': 'W', 'multiSelect': True, 'options': [{'label': 'h'}, {'label': 'f'}]}]}


class Questions(unittest.TestCase):
    def setUp(self):
        self.ask = ap.parse_ask(QS)

    def test_parse(self):
        self.assertEqual([(q['key'], q['label'], q['multi'], q['custom'], [o['value'] for o in q['options']]) for q in self.ask['questions']],
                         [('question_0', 'Style?', False, True, ['a', 'b']), ('question_1', 'Where?', True, True, ['h', 'f'])])
        self.assertEqual(self.ask['questions'][0]['options'][0], {'value': 'a', 'label': 'a', 'description': 'A'})
        self.assertEqual(self.ask['raw'], QS['questions'])

    def test_a_single_choice_takes_exactly_one_of_an_option_or_other(self):
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'a', 'question_1': ['h']}), {'Style?': 'a', 'Where?': 'h'})
        self.assertEqual(ap.build_answers(self.ask, {'question_0_custom': ' mine ', 'question_1': ['h']})['Style?'], 'mine')
        for bad in ({'question_1': ['h']}, {'question_0': 'a', 'question_0_custom': 'x', 'question_1': ['h']}, {'question_0': 'zzz', 'question_1': ['h']},
                    {'question_0': ['a'], 'question_1': ['h']}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answers(self.ask, bad)

    def test_a_multi_choice_joins_labels_and_appends_other(self):
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'b', 'question_1': ['h', 'f']})['Where?'], 'h, f')
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'b', 'question_1': ['h'], 'question_1_custom': 'sidebar'})['Where?'], 'h, sidebar')
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'b', 'question_1_custom': 'sidebar'})['Where?'], 'sidebar')
        for bad in ({'question_0': 'b'}, {'question_0': 'b', 'question_1': 'h'}, {'question_0': 'b', 'question_1': ['h', 'zzz']}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answers(self.ask, bad)
        with self.assertRaises(ap.PolicyError):
            ap.build_answers(self.ask, None)

    def test_the_allow_body_carries_the_questions_as_received_and_the_answers(self):
        body = ap.answer_body(self.ask, {'question_0': 'a', 'question_1': ['f']})
        self.assertEqual(body, {'behavior': 'allow', 'updatedInput': {'questions': QS['questions'], 'answers': {'Style?': 'a', 'Where?': 'f'}}})

    def test_the_option_value_is_the_original_label_and_only_the_display_is_cleaned(self):
        ask = ap.parse_ask({'questions': [{'question': 'Q', 'options': [{'label': 'a\u200bb'}, {'label': 'x' * 300}]}]})
        o = ask['questions'][0]['options']
        self.assertEqual((o[0]['value'], o[0]['label']), ('a\u200bb', 'ab'))
        self.assertEqual((len(o[1]['value']), len(o[1]['label'])), (300, 200))
        self.assertEqual(ap.build_answers(ask, {'question_0': 'a\u200bb'}), {'Q': 'a\u200bb'})
        self.assertEqual(ap.build_answers(ask, {'question_0': 'x' * 300}), {'Q': 'x' * 300})
        for bad in ('ab', 'x' * 200):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answers(ask, {'question_0': bad})

    def test_two_questions_with_the_same_text_are_refused(self):
        with self.assertRaises(ap.PolicyError) as cm:
            ap.parse_ask({'questions': [{'question': 'Q', 'options': [{'label': 'a'}]}, {'question': 'Q', 'options': [{'label': 'b'}]}]})
        self.assertEqual(str(cm.exception), 'bad-request')

    def test_a_custom_text_that_is_empty_after_cleaning_is_refused(self):
        with self.assertRaises(ap.PolicyError, msg='single'):
            ap.build_answers(self.ask, {'question_0_custom': '\x00', 'question_1': ['h']})
        with self.assertRaises(ap.PolicyError, msg='single with option'):
            ap.build_answers(self.ask, {'question_0': 'a', 'question_0_custom': '\x00', 'question_1': ['h']})
        with self.assertRaises(ap.PolicyError, msg='multi'):
            ap.build_answers(self.ask, {'question_0': 'a', 'question_1': ['h'], 'question_1_custom': '\u200b\x00'})
        with self.assertRaises(ap.PolicyError, msg='multi only'):
            ap.build_answers(self.ask, {'question_0': 'a', 'question_1_custom': '\x00'})

    def test_other_text_is_cleaned_and_capped(self):
        out = ap.build_answers(self.ask, {'question_0_custom': 'a\x00b' + 'x' * 5000, 'question_1': ['h']})['Style?']
        self.assertNotIn('\x00', out)
        self.assertEqual(len(out), 4000)


class PostGate(Base):
    def test_always_never_covers_the_plan_exit_even_when_the_list_says_so(self):
        d = self.d(req('ExitPlanMode', {'plan': 'p'}), always=('ExitPlanMode', 'Write'))
        self.assertEqual(d['route'], 'card')
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a.css'), 'content': 'x'}), always=('ExitPlanMode', 'Write'))['route'], 'auto')

    def test_the_ellipsis_marks_a_text_cut_before_filtering_even_when_it_then_fits(self):
        out = ap.clean_text('\x00' * 5000 + 'x' * 4000)
        self.assertEqual(out, 'x' * 3000 + '…')
        self.assertEqual(ap.clean_text('\x00' * 100 + 'x' * 10), 'x' * 10)         # не обрізано: без знака
        self.assertEqual(ap.clean_text('x' * 4000), 'x' * 4000)


class PlanReviewPins(unittest.TestCase):
    def test_the_bridge_script_and_the_policy_say_the_same_thing(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('deai_permission_mcp_pin', os.path.join(ROOT, 'bin', 'deai-permission-mcp.py'))
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        self.assertEqual(script.DENY_TEXT, ap.UNREACHABLE_MESSAGE)
        body = json.loads(script.deny_text())
        self.assertEqual(body, ap.deny(ap.UNREACHABLE_MESSAGE))
        sent = []
        script.send = sent.append
        script.ask_canvas = lambda args: script.deny_text()
        script.call(7, {'arguments': {}})
        self.assertEqual(sent, [{'jsonrpc': '2.0', 'id': 7, 'result': ap.mcp_result(body)}])

    def test_exit_plan_mode_never_gets_an_always_rule(self):
        self.assertEqual(ap.NEVER_ALWAYS, frozenset({'ExitPlanMode'}))

    def test_cleaning_a_huge_text_is_bounded(self):
        import time
        t0 = time.monotonic()
        out = ap.clean_text('x' * 15_000_000)
        self.assertEqual((len(out), out[-1]), (ap.TEXT_MAX, '…'))
        card = ap.describe(req('Bash', {'command': 'y' * 15_000_000}), '/tmp')
        self.assertEqual((card['overflow'], card['truncated'], len(card['full'])), (True, True, ap.TEXT_MAX))
        self.assertLess(time.monotonic() - t0, 0.2)


class Always(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.task = d.name

    def key(self, command, name='Bash', **more):
        return ap.always_key({'tool_name': name, 'input': dict({'command': command}, **more)})

    def route(self, command, always, name='Bash'):
        req = {'tool_name': name, 'input': {'command': command}, 'tool_use_id': 't'}
        return ap.decide(req, task_dir=self.task, always=always)['route']

    def test_a_command_is_remembered_as_its_exact_text_and_never_as_the_text(self):
        key = self.key('ls')
        self.assertRegex(key, ap.COMMAND_KEY_RE)
        self.assertEqual(self.key('ls', description='said otherwise'), key)
        for other in (self.key('ls '), self.key('ls -a'), self.key('ls', name='KillShell'), self.key('ls', dangerouslyDisableSandbox=True)):
            self.assertNotEqual(other, key)
        self.assertNotIn('hunter2', self.key('curl -u a:hunter2 x'))
        self.assertNotEqual(ap.always_key({'tool_name': 'BashOutput', 'input': {'bash_id': '1'}}), ap.always_key({'tool_name': 'BashOutput', 'input': {'bash_id': '2'}}))
        self.assertEqual(ap.always_key({'tool_name': 'Write', 'input': {'file_path': 'a'}}), 'Write')

    def test_what_is_not_the_same_command_asks(self):
        given = [self.key('ls')]
        self.assertEqual(self.route('ls', given), 'auto')
        for command in ('cat /etc/hosts', 'cd .. && ls', 'echo x > ~/a.txt', 'ls -la', 'ls; rm a'):
            self.assertEqual(self.route(command, given), 'card', command)

    def test_the_plain_name_of_a_command_tool_counts_for_nothing(self):
        for name in ('Bash', 'BashOutput', 'KillShell'):
            self.assertEqual(self.route('ls', ['Bash', 'BashOutput', 'KillShell'], name), 'card')

    def test_what_is_shared_among_cards(self):
        for entry in ('Write', 'Edit', 'Read', 'Grep', 'mcp__deai__flow_edit', 'cmd:' + 'a' * 64):
            self.assertTrue(ap.shared_always(entry), entry)
        for entry in ('mcp__deai__publish', 'WebFetch', 'WebSearch', 'mcp__mail__send', 'Task', 'Bash', 'ExitPlanMode', 'cmd:short', 5, None):
            self.assertFalse(ap.shared_always(entry), entry)

    def test_every_tool_that_is_not_known_is_allowed_by_its_exact_input(self):
        ask = lambda name, **inp: {'tool_name': name, 'input': inp, 'tool_use_id': 't'}
        first = ask('Monitor', command='ls', timeout_ms=10, description='one')
        given = ap.always_key(first)
        self.assertRegex(given, ap.COMMAND_KEY_RE)
        self.assertEqual(ap.always_key(ask('Monitor', command='ls', timeout_ms=10, description='two')), given, 'підпис claude пише щоразу інший')
        self.assertEqual(ap.always_key(ask('Bash', command='ls', timeout=5000)), ap.always_key(ask('Bash', command='ls')), 'час claude бере щоразу наново')
        self.assertNotEqual(ap.always_key(ask('Bash', command='ls', run_in_background=True)), ap.always_key(ask('Bash', command='ls')))
        for other in (ask('Monitor', command='rm -r x', timeout_ms=10), ask('Monitor', command='ls', timeout_ms=10, persistent=True),
                      ask('Bash', command='ls', timeout_ms=10)):
            self.assertNotEqual(ap.always_key(other), given, other)
        for name in ('Task', 'SomethingNew'):
            self.assertRegex(ap.always_key(ask(name, a=1)), ap.COMMAND_KEY_RE)
        for name in ('Write', 'Grep', 'WebSearch', 'mcp__mail__send'):
            self.assertEqual(ap.always_key(ask(name, a=1)), name)
        self.assertEqual(ap.always_summary(['Monitor', 'Bash', 'Task', given, 'Write']), {'tools': ['Write'], 'commands': 1})

    def test_the_summary_has_names_and_a_count(self):
        self.assertEqual(ap.always_summary(['Write', 'Bash', 'cmd:' + 'a' * 64, 'cmd:' + 'b' * 64, 'Edit', 'Write']),
                         {'tools': ['Edit', 'Write'], 'commands': 2})
        self.assertEqual(ap.always_summary(None), {'tools': [], 'commands': 0})


if __name__ == '__main__':
    unittest.main()
