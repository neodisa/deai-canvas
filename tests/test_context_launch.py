"""Пакунок запуску агента «Тут» (план D2, задача 2)."""
import os
import sys
import tempfile
import threading
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import context_block  # noqa: E402
import context_launch as cl  # noqa: E402


class Pack(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = os.path.realpath(t.name)
        home = mock.patch.dict(os.environ, HOME=self.root)
        home.start()
        self.addCleanup(home.stop)
        self.space = os.path.join(self.root, 'space')
        self.plain = os.path.join(self.root, 'work', 'plain one')
        for d in (self.space, self.plain):
            os.makedirs(d)
        cl._LAST.clear()

    def entry(self, *folders, skills=()):
        return {'id': 'p', 'path': self.space, 'context': {'folders': list(folders), 'skills': list(skills), 'pipeline': None, 'rev': 1}}

    def test_no_context_is_no_pack(self):
        self.assertIsNone(cl.pack(self.entry()))
        self.assertIsNone(cl.pack({'id': 'p', 'path': self.space}))

    def test_a_folder_gets_two_rules_and_a_gone_one_only_the_edit_deny(self):
        os.makedirs(os.path.join(self.plain, '.claude', 'skills', 'r'))
        with open(os.path.join(self.plain, '.claude', 'skills', 'r', 'SKILL.md'), 'w') as f:
            f.write('---\nname: r\nallowed-tools: Bash\n---\n')
        gone = os.path.join(self.root, 'work', 'gone')
        got = cl.pack(self.entry(self.plain, gone))
        self.assertEqual((got['folders'], got['held'], got['allow'], got['deny']),
                         ([self.plain], [self.plain, gone], [f'Read(/{self.plain}/**)'], [f'Edit(/{self.plain}/**)', f'Edit(/{gone}/**)']))
        self.assertEqual(set(got), {'snap', 'folders', 'answered', 'held', 'allow', 'deny'})
        self.assertEqual(got['answered'], [self.plain])

    def test_an_unsure_folder_loses_reading_and_keeps_the_deny_and_a_refused_one_has_neither(self):
        entry = self.entry(self.plain)
        row = lambda state: {'folders': [self.folder(state)], 'skills': [], 'pipeline': None}
        for state in ('missing', 'unreadable', 'moved', 'timeout', 'path-in-space'):
            cl._LAST.clear()
            with mock.patch.object(cl.context_scan, 'snapshot', return_value=row(state)):
                got = cl.pack(entry)
            want = [] if state == 'path-in-space' else [f'Edit(/{self.plain}/**)']
            self.assertEqual((got['allow'], got['deny']), ([], want), state)

    def silent(self, path):
        """Диск теки `path` мовчить."""
        release = threading.Event()
        self.addCleanup(release.set)
        real = cl.context_scan.folder_info
        return mock.patch.object(cl.context_scan, 'folder_info', lambda p, *a, **k: release.wait(30) if p == path else real(p, *a, **k))

    def around_a_task(self):
        """Тека проєкту, в якій лежить задача простору."""
        task = os.path.join(self.plain, 'tasks', 't1')
        os.makedirs(task)
        env = cl.space_context.Env(self.root, self.space, (task,))
        return mock.patch.object(cl.space_context, 'env_for', return_value=env)

    def rules(self, got):
        return got['allow'], got['deny']

    def test_a_silent_folder_around_a_task_has_no_rule_never_read(self):
        with self.around_a_task(), self.silent(self.plain):
            self.assertEqual(self.rules(cl.pack(self.entry(self.plain), timeout=0.2)), ([], []))

    def test_a_task_made_inside_a_folder_that_then_goes_silent_takes_both_rules(self):
        self.assertEqual(len(cl.pack(self.entry(self.plain))['allow']), 1)
        with self.around_a_task(), self.silent(self.plain):
            self.assertEqual(self.rules(cl.pack(self.entry(self.plain), timeout=0.2)), ([], []))

    def test_a_folder_that_became_a_link_onto_the_space_or_home_has_no_rule(self):
        lib = os.path.join(self.root, 'work', 'lib')
        for target in (self.space, self.root):
            os.symlink(target, lib)
            self.assertEqual(self.rules(cl.pack(self.entry(lib))), ([], []), target)
            os.unlink(lib)

    def test_an_emptied_context_forgets_its_folders(self):
        self.assertEqual(len(cl.pack(self.entry(self.plain))['allow']), 1)
        self.assertIsNone(cl.pack(self.entry()))
        with self.silent(self.plain):
            self.assertEqual(cl.pack(self.entry(self.plain), timeout=0.2)['allow'], [])

    def test_a_folder_taken_out_of_the_context_is_forgotten(self):
        cl.settle('p', {'folders': [self.folder('ok')], 'skills': [], 'pipeline': None})
        cl.settle('p', {'folders': [], 'skills': [], 'pipeline': None})
        again = cl.settle('p', {'folders': [self.folder('timeout')], 'skills': [], 'pipeline': None})
        self.assertEqual(again['folders'][0]['state'], 'timeout')

    def folder(self, state):
        return {'path': self.plain, 'state': state, 'claudeMd': 'CLAUDE.md' if state == 'ok' else None, 'rules': False, 'skills': [], 'skillsCut': False, 'tokens': 0}

    def skill(self, found):
        return {'name': 'go', 'from': self.plain, 'found': found, 'file': '/w/SKILL.md' if found else None}

    def snap(self, state, found):
        skill = self.skill(found)
        return {'folders': [self.folder(state)], 'skills': [skill], 'pipeline': skill}

    def test_two_turns_of_one_space_do_not_pull_the_memory_from_under_each_other(self):
        paused, go = threading.Event(), threading.Event()

        class Paused(dict):
            def __contains__(self, key):
                found = dict.__contains__(self, key)
                if threading.current_thread().name == 'slow':
                    paused.set()
                    go.wait(0.5)
                return found
        with mock.patch.object(cl, '_LAST', Paused({('p', self.plain): self.folder('ok')})):
            got, failed = [], []

            def slow():
                try:
                    got.append(cl.settle('p', {'folders': [self.folder('timeout')], 'skills': [], 'pipeline': None}))
                except KeyError as e:
                    failed.append(e)
            first = threading.Thread(target=slow, name='slow')
            first.start()
            self.assertTrue(paused.wait(5))
            second = threading.Thread(target=cl.settle, args=('p', {'folders': [], 'skills': [], 'pipeline': None}))
            second.start()                  # теку прибрали з контексту, поки перший ще читає памʼять
            second.join(0.2)
            go.set()
            first.join(5)
            second.join(5)
        self.assertEqual((failed, got[0]['folders'][0]['state']), ([], 'ok'))

    def test_what_does_not_answer_keeps_what_was_last_known(self):
        first = cl.settle('p', self.snap('timeout', None))
        self.assertEqual((first['folders'][0]['state'], first['skills'][0]['found']), ('timeout', None), 'ще не знали')
        cl.settle('p', self.snap('ok', True))
        slow = cl.settle('p', self.snap('timeout', None))
        self.assertEqual((slow['folders'][0]['state'], slow['folders'][0]['stale']), ('ok', True))
        self.assertEqual((slow['skills'][0]['found'], slow['pipeline']['found']), (True, True))
        self.assertEqual(cl.settle('other', self.snap('timeout', None))['folders'][0]['state'], 'timeout', 'чужий простір не ділиться')
        self.assertEqual(cl.settle('p', self.snap('missing', False))['folders'][0]['state'], 'missing', '«нема» — це відомо')

    def test_a_slow_folder_does_not_change_the_launch(self):
        real = cl.context_scan.snapshot
        entry = self.entry(self.plain)
        now = cl.launch(cl.pack(entry), 5000)
        with mock.patch.object(cl.context_scan, 'snapshot', side_effect=lambda *a: dict(real(*a), folders=[self.folder('timeout')])):
            slow = cl.launch(cl.pack(entry), 5000)
        self.assertEqual(slow['sig'], cl.launch(cl.pack(entry), 5000)['sig'])
        self.assertEqual((slow['folders'], slow['allow'], slow['deny']), (now['folders'], now['allow'], now['deny']))

    def test_the_block_fits_the_bytes_that_are_left(self):
        d = os.path.join(self.root, 'work', 'тека з довгою назвою ' * 4)
        os.makedirs(d)
        got = cl.pack(self.entry(d, self.plain))
        full = cl.launch(got, 10 ** 6)['block']
        self.assertIn('Project folders', full)
        for room in (len(full.encode('utf-8')), len(full.encode('utf-8')) - 1, len(full), 400, 100, 0, -5):
            block = cl.launch(got, room)['block']
            self.assertLessEqual(len(block.encode('utf-8')), max(room, 0), room)
        self.assertEqual(cl.launch(got, len(full.encode('utf-8')))['block'], full)

    def test_the_block_never_passes_its_own_cap(self):
        many = []
        for i in range(10):
            d = os.path.join(self.root, 'work', f'{i} ' + 'n' * 200)
            os.makedirs(d)
            many.append(d)
        self.assertLessEqual(len(cl.launch(cl.pack(self.entry(*many)), 10 ** 6)['block']), context_block.BLOCK_MAX)

    def test_the_signature_holds_what_the_designer_chose_and_the_rules(self):
        sig = lambda *folders, **kw: cl.launch(cl.pack(self.entry(*folders, **kw)), 5000)['sig']
        first = sig(self.plain)
        self.assertEqual(first, sig(self.plain))
        other = os.path.join(self.root, 'work', 'other')
        os.makedirs(other)
        self.assertNotEqual(first, sig(self.plain, other))
        self.assertNotEqual(first, sig(self.plain, skills=[{'name': 'mine', 'from': 'user'}]))
        found = cl.pack(self.entry(self.plain))
        for rules in (dict(found, allow=[]), dict(found, deny=[])):
            self.assertNotEqual(cl.launch(rules, 5000)['sig'], first)

    def test_what_changes_on_the_disk_by_itself_does_not_restart_a_process(self):
        entry = self.entry(self.plain, skills=[{'name': 'r', 'from': self.plain}])
        before = cl.launch(cl.pack(entry), 5000)
        os.makedirs(os.path.join(self.plain, '.claude', 'rules'))
        os.makedirs(os.path.join(self.plain, '.claude', 'skills', 'r'))
        for name in ('CLAUDE.md', '.claude/rules/a.md', '.claude/skills/r/SKILL.md'):
            with open(os.path.join(self.plain, name), 'w') as f:
                f.write('---\nname: r\n---\n')
        after = cl.launch(cl.pack(entry), 5000)
        self.assertNotEqual(after['block'], before['block'], 'наступний запуск і наступна примітка це несуть')
        self.assertEqual(after['sig'], before['sig'])
        self.assertEqual(cl.launch(cl.pack(entry), 0)['sig'], before['sig'], 'і місце під блок — не вибір дизайнера')

    def test_the_signature_holds_the_pipeline(self):
        skill = os.path.join(self.plain, '.claude', 'skills', 'r')
        os.makedirs(skill)
        with open(os.path.join(skill, 'SKILL.md'), 'w') as f:
            f.write('---\nname: r\n---\n')
        chosen = {'name': 'r', 'from': self.plain}
        entry = self.entry(self.plain, skills=[chosen])
        without = cl.launch(cl.pack(entry), 5000)
        entry['context']['pipeline'] = chosen
        got = cl.launch(cl.pack(entry), 5000)
        self.assertNotEqual(got['sig'], without['sig'])
        self.assertEqual((len(without['items']), len(got['items'])), (2, 3), 'тека, скіл і пайплайн — кожен свій пункт')

    def test_a_folder_that_falls_silent_and_answers_again_leaves_the_block_as_it_was(self):
        with open(os.path.join(self.plain, 'CLAUDE.md'), 'w') as f:
            f.write('x')
        entry = self.entry(self.plain)
        before = cl.launch(cl.pack(entry), 5000)
        with self.silent(self.plain):
            quiet = cl.launch(cl.pack(entry, timeout=0.2), 5000)
        after = cl.launch(cl.pack(entry), 5000)
        self.assertEqual([x['items'] for x in (quiet, after)], [before['items']] * 2)

    def test_what_was_never_known_says_nothing_about_itself(self):
        with self.silent(self.plain):
            got = cl.launch(cl.pack(self.entry(self.plain), timeout=0.2), 5000)
        self.assertEqual(list(got['items'].values()), [None])

    def test_an_item_cut_for_want_of_room_is_news_when_it_fits_and_not_when_it_falls_out(self):
        other = os.path.join(self.root, 'work', 'o' * 200)
        os.makedirs(other)
        found = cl.pack(self.entry(self.plain, other))
        whole = cl.launch(found, 10 ** 6)
        tight = cl.launch(found, len(whole['block'].encode()) - 100)
        self.assertEqual(sorted(v is None for v in tight['items'].values()), [False, True])
        told, news = cl.merge(tight['items'], None)
        self.assertEqual((len(told), news), (1, False))
        told, news = cl.merge(whole['items'], told)
        self.assertEqual((len(told), news), (2, True), 'тепер вмістилась — новина')
        self.assertEqual(cl.merge(tight['items'], told), (told, False), 'лише випала — не новина')

    def test_a_skill_whose_file_moved_is_said_differently(self):
        row = lambda file: {'folders': [], 'skills': [{'name': 'r', 'from': 'plugin:p', 'found': True, 'file': file}], 'pipeline': None}
        said = [cl.launch(dict(folders=[], answered=[], held=[], allow=[], deny=[], snap=row(file)), 5000)['items']
                for file in ('/p/1.0/skills/r/SKILL.md', '/p/1.1/skills/r/SKILL.md')]
        self.assertNotEqual(*said, 'оновлений плагін переїхав — це новина')

    def test_nothing_of_an_attempt_that_was_too_long_counts_as_said(self):
        names = [os.path.join(self.root, 'work', f'{i} ' + 'ї' * 60) for i in range(4)]       # байтів удвічі більше, ніж знаків
        for d in names:
            os.makedirs(d)
        snap = cl.pack(self.entry(*names))['snap']
        room = len(cl.fit(snap, 10 ** 6)[0].encode()) - 100
        said = set()
        text = cl.fit(snap, room, said)[0]
        self.assertEqual(sorted(k[1] for k in said), sorted(d for d in names if d in text))
        self.assertLess(len(said), len(names))

    def test_what_was_told_about_an_item_no_longer_chosen_is_forgotten(self):
        self.assertEqual(cl.merge({'a' * 16: '1' * 16}, {'b' * 16: '2' * 16}), ({'a' * 16: '1' * 16}, True))

    def test_a_folder_known_from_before_is_readable_but_did_not_answer(self):
        cl.pack(self.entry(self.plain))
        with self.silent(self.plain):
            got = cl.pack(self.entry(self.plain), timeout=0.2)
        self.assertEqual((got['folders'], got['answered']), ([self.plain], []))
        self.assertEqual(cl.launch(got, 5000)['answered'], [])

    def test_folders_that_cannot_be_reached_are_not_called_removed(self):
        self.assertEqual(cl.note('', 's2', 's1', rules=True), cl.NOTE_UNREACHABLE)
        self.assertEqual(cl.note('', 's2', 's1', rules=False), cl.NOTE_GONE)
        self.assertEqual(cl.note('', 's2', '', rules=True), '', 'розмові нічого не казали')
        self.assertEqual(cl.note('B', 's2', 's1', rules=True), cl.NOTE_CHANGED + '\nB')

    def test_a_record_of_a_handover_that_is_not_in_shape_is_no_record(self):
        deai = os.path.join(self.root, '.deai')
        os.makedirs(deai)
        with mock.patch.dict(os.environ, DEAI_HOME=deai):
            for row in ('[1]', '{"p": 1}', '{"p": {"at": "x", "rev": 1}}', '{"p": {"at": 1}}', '{"p": {"at": 1, "rev": "2"}}', 'not json'):
                with open(os.path.join(deai, cl.SENT), 'w') as f:
                    f.write(row)
                self.assertIsNone(cl.sent('p'), row)
            cl.record_sent('p', 3)
            self.assertEqual(cl.sent('p')['rev'], 3)

    def test_the_note_for_a_conversation_that_was_told_something_else(self):
        self.assertEqual(cl.note('B', 's1', 's1'), '')
        self.assertEqual(cl.note('', '', ''), '')
        self.assertEqual(cl.note('B', 's2', 's1'), cl.NOTE_CHANGED + '\nB')
        self.assertEqual(cl.note('B', 's1', ''), cl.NOTE_CHANGED + '\nB')
        self.assertEqual(cl.note('', '', 's1'), cl.NOTE_GONE)
        self.assertEqual(cl.note('', 's2', ''), '', 'розмові нічого не казали: нема чого скасовувати')


if __name__ == '__main__':
    unittest.main()
