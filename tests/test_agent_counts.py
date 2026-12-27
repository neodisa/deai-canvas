"""Що чекає на агента (`app/agent_counts.py`, план А підключення агентів): одні числа для `bin/inbox.py` і стану канваса."""
import json
import os
import re
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agent_counts as ac  # noqa: E402
import serve  # noqa: E402
import test_inbox as ib  # noqa: E402  (модулем, не класами: інакше discover прогнав би тести інбоксу вдруге)

FLOW_WITH_EDGE = {'version': 3, 'flows': [{'id': 'first-run', 'nodes': [], 'edges': [{'from': 'n-home', 'to': 'end', 'draft': True}]}]}


def _edit(n, status='new', **kw):
    e = {'id': f'fe_{n:02d}aaaa', 'n': n, 'kind': 'add-edge', 'flow': 'first-run', 'target': {'edge': {'from': 'n-home', 'to': 'end'}},
         'text': f'edit {n}', 'why': 'why', 'status': status, 'replies': [], 'by': 'owner', 'at': '2026-11-27T10:00:00Z', 'prev': None}
    e.update(kw)
    return e


def _write(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(data if isinstance(data, str) else json.dumps(data, ensure_ascii=False))


class SameRulesAsServe(unittest.TestCase):
    def test_constants_match_serve(self):
        self.assertEqual(ac.ASSIGNEE, serve.ASSIGNEE_CLAUDE)
        self.assertEqual(ac.NAME_RE.pattern, serve.NAME_RE.pattern)

    def test_team_rule_matches_for_agent(self):
        pins = [{'meta': {'assignee': 'claude'}}, {'meta': {'assignee': 'olga'}}, {'meta': None}, {'meta': 'claude'}, {}, 'x', None]
        for p in pins:
            with self.subTest(p=p):
                self.assertEqual(ac.for_agent_team(p), serve.for_agent(p, 'project'))


class Files(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='agent-counts-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.task = {'dir': self.tmp}

    def test_read_local_tolerates_missing_broken_and_odd_files(self):
        self.assertEqual(ac.read_local(self.task), [])
        path = os.path.join(self.tmp, ac.LOCAL_FILE)
        for raw in ('{', '{"a": 1}', '"x"'):
            with self.subTest(raw=raw):
                _write(path, raw)
                self.assertEqual(ac.read_local(self.task), [])
        _write(path, [{'id': 'a', 'status': 'open'}, '', None, 5, {'id': 'b', 'status': 'resolved'}])
        self.assertEqual([p['id'] for p in ac.read_local(self.task)], ['a', 'b'])

    def test_open_and_team_counts(self):
        pins = [{'status': 'open', 'meta': {'assignee': 'claude'}}, {'status': 'resolved', 'meta': {'assignee': 'claude'}},
                {'status': 'open', 'meta': {'assignee': 'olga'}}, {'meta': {'assignee': 'claude'}}]
        self.assertEqual(len(ac.open_pins(pins)), 3)
        self.assertEqual(ac.team_waiting(pins), 2)

    def test_iteration_dirs_skip_bad_names_and_missing_folders(self):
        os.makedirs(os.path.join(self.tmp, 'iterations', 'it1'))
        its = [{'id': 'it1', 'note': 'n'}, {'id': '../x'}, {'id': 'it2'}, 'junk', {'id': 5}]
        self.assertEqual([(i, lab) for i, lab, _d in ac.iteration_dirs(self.task, its)], [('it1', 'n')])

    def test_edits_waiting_counts_landed_new_and_working_only(self):
        d = os.path.join(self.tmp, 'iterations', 'it2')
        _write(os.path.join(d, 'flow-edits.json'), {'version': 1, 'edits': [
            _edit(1, 'new'), _edit(2, 'working'), _edit(3, 'done'),
            _edit(4, 'new', target={'edge': {'from': 'x', 'to': 'y'}}),          # позначки нема й не взято — не показується
            _edit(5, 'new', id='bad')]})
        _write(os.path.join(d, 'flow.json'), FLOW_WITH_EDGE)
        os.makedirs(os.path.join(self.tmp, 'iterations', 'it1'))
        self.assertEqual(ac.edits_waiting(self.task, [{'id': 'it1'}, {'id': 'it2'}]), {'new': 1, 'working': 1, 'its': ['it2']})

    def test_unreadable_flow_shows_every_open_edit(self):
        d = os.path.join(self.tmp, 'iterations', 'it1')
        _write(os.path.join(d, 'flow-edits.json'), {'version': 1, 'edits': [_edit(1, 'new', target={'edge': {'from': 'x', 'to': 'y'}})]})
        _write(os.path.join(d, 'flow.json'), '{')
        self.assertEqual(ac.edits_waiting(self.task, [{'id': 'it1'}]), {'new': 1, 'working': 0, 'its': ['it1']})

    def test_broken_journal_is_skipped(self):
        _write(os.path.join(self.tmp, 'iterations', 'it1', 'flow-edits.json'), '{')
        self.assertEqual(ac.edits_waiting(self.task, [{'id': 'it1'}]), {'new': 0, 'working': 0, 'its': []})

    def test_iterations_of(self):
        self.assertEqual(ac.iterations_of(self.task), [])
        _write(os.path.join(self.tmp, 'iterations.json'), {'iterations': [{'id': 'it1'}]})
        self.assertEqual(ac.iterations_of(self.task), [{'id': 'it1'}])
        _write(os.path.join(self.tmp, 'iterations.json'), '{')
        with self.assertRaises(ValueError):
            ac.iterations_of(self.task)


class SameNumbersAsInbox(ib.InboxCase):
    """`inbox.py` без прапорців і `agent_counts` на тих самих файлах дають ті самі числа."""

    TOTAL_RE = re.compile(r'Разом до відпрацювання: (\d+) локальних \+ (\d+) проєктних \+ (\d+) правок')

    def test_odd_local_files_read_the_same(self):
        # Ревʼю плану А: `inbox.read_local` був своєю копією — без фільтра обʼєктів і без `RecursionError`.
        path = os.path.join(self.task_dir, '.dc-local-comments.json')
        task = {'dir': self.task_dir}
        for raw in (json.dumps(['text', 7, ib._pin('aaaaaaaa-1', 'one')]), '[' * 100000):
            with self.subTest(raw=raw[:20]):
                with open(path, 'w', encoding='utf-8') as f:
                    f.write(raw)
                self.assertEqual(ib.inbox.read_local(task), ac.read_local(task))

    def test_totals_match(self):
        self.set_local([ib._pin('aaaaaaaa-1', 'one'), ib._pin('aaaaaaaa-2', 'two'),
                        ib._pin('aaaaaaaa-3', 'done', status='resolved')])
        self.net.project = [ib._proj('bbbbbbbb-1', 'mine', meta={'version': '3', 'assignee': 'claude'}),
                            ib._proj('bbbbbbbb-2', 'not mine'),
                            ib._proj('bbbbbbbb-3', 'mine, closed', status='resolved', meta={'version': '3', 'assignee': 'claude'})]
        d = os.path.join(self.task_dir, 'iterations', 'it1')
        _write(os.path.join(d, 'flow-edits.json'), {'version': 1, 'edits': [_edit(1, 'new'), _edit(2, 'working'), _edit(3, 'done')]})
        _write(os.path.join(d, 'flow.json'), FLOW_WITH_EDGE)
        rc, out, _ = self.run_main([])
        self.assertEqual(rc, 0, out)
        local, team, edits = (int(x) for x in self.TOTAL_RE.search(out).groups())
        task = {'dir': self.task_dir}
        self.assertEqual(local, len(ac.open_pins(ac.read_local(task))))
        self.assertEqual(team, ac.team_waiting(self.net.project))
        w = ac.edits_waiting(task, ac.iterations_of(task))
        self.assertEqual(edits, w['new'] + w['working'])
        self.assertEqual((local, team, edits), (2, 1, 2))


if __name__ == '__main__':
    unittest.main()
