"""Дані чипа «Контекст» і відмітка про передачу (план D2, задача 6)."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_host  # noqa: E402
import agent_hub  # noqa: E402
import agent_routes  # noqa: E402
import agent_runner  # noqa: E402
import context_launch as cl  # noqa: E402


class Case(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.root = os.path.realpath(t.name)
        env = mock.patch.dict(os.environ, HOME=self.root, DEAI_HOME=os.path.join(self.root, 'deai'))
        env.start()
        self.addCleanup(env.stop)
        self.space, self.plain, self.rich = (os.path.join(self.root, n) for n in ('space', 'plain one', 'rich'))
        for d in (self.space, self.plain, os.path.join(self.rich, '.claude', 'skills', 'r')):
            os.makedirs(d)
        with open(os.path.join(self.plain, 'CLAUDE.md'), 'w') as f:
            f.write('x' * 4000)
        with open(os.path.join(self.rich, 'CLAUDE.md'), 'w') as f:
            f.write('y' * 40000)
        with open(os.path.join(self.rich, '.claude', 'skills', 'r', 'SKILL.md'), 'w') as f:
            f.write('---\nname: r\ndescription: d\n---\n')
        cl._LAST.clear()


class Panel(Case):
    def host(self, context=None):
        h = agent_host.CanvasHost(port=1, deai=self.root, beat=lambda *a, **k: None, sync=lambda *a: None)
        entry = {'id': 'p', 'path': self.space}
        if context is not None:
            entry['context'] = context
        h._entry_read = lambda space: entry
        return h

    def panel(self, h):
        return h.context_panel('p', h.context('p'))

    def context(self, rev=3, **kw):
        return dict({'folders': [self.plain, self.rich], 'skills': [{'name': 'r', 'from': self.rich}, {'name': 'gone', 'from': 'user'}],
                     'pipeline': {'name': 'r', 'from': self.rich}, 'rev': rev}, **kw)

    def test_no_context_is_no_chip(self):
        self.assertEqual(self.panel(self.host()), {'has': False})
        self.assertIsNone(self.host().context('p'))

    def test_the_panel_names_what_the_agent_reads_and_no_path(self):
        d = self.panel(self.host(self.context()))
        self.assertEqual([(f['name'], f['state'], f['claudeMd'], f['skills']) for f in d['folders']], [('plain one', 'ok', True, 0), ('rich', 'ok', True, 1)])
        self.assertEqual(d['skills'], [{'name': 'r', 'found': True}, {'name': 'gone', 'found': False}])
        self.assertEqual(d['pipeline'], {'name': 'r', 'found': True})
        self.assertFalse(d['instructions'])
        self.assertNotIn(self.root, json.dumps(d))

    def test_the_estimate_counts_what_the_agent_is_told_to_read(self):
        self.assertGreater(self.panel(self.host(self.context()))['tokens'], 11000)

    def test_a_folder_that_stopped_answering_is_said(self):
        h = self.host(self.context())
        self.panel(h)
        real = cl.context_scan.snapshot
        slow = lambda *a: dict(real(*a), folders=[dict(f, state='timeout') for f in real(*a)['folders']])
        with mock.patch.object(cl.context_scan, 'snapshot', side_effect=slow):
            self.assertEqual([f['state'] for f in self.panel(h)['folders']], ['timeout', 'timeout'])

    def test_a_registry_that_cannot_be_read_is_an_error_and_never_an_empty_context(self):
        deai = os.environ['DEAI_HOME']
        os.makedirs(deai)
        path = agent_host.spaces.registry_path()
        entry = {'id': 'p', 'path': self.space, 'context': self.context()}
        with open(path, 'w') as f:
            json.dump({'version': agent_host.spaces.VERSION, 'current': 'p', 'spaces': [entry]}, f)
        h = agent_host.CanvasHost(port=1, deai=self.root, beat=lambda *a, **k: None, sync=lambda *a: None)
        found = h.context('p')
        self.assertTrue(found['folders'])
        with open(path, 'w') as f:
            f.write('{ broken')
        for read in (lambda: h.context('p'), lambda: h.context_panel('p', found)):
            with self.assertRaises(agent_host.spaces.SpacesError):
                read()

    def test_a_skill_source_that_cannot_be_read_is_unknown_and_not_gone(self):
        user = os.path.join(self.root, '.claude', 'skills')
        os.makedirs(os.path.join(user, 'mine'))
        with open(os.path.join(user, 'mine', 'SKILL.md'), 'w') as f:
            f.write('---\nname: mine\n---\n')
        os.environ.pop('CLAUDE_CONFIG_DIR', None)
        entry = {'id': 'p', 'path': self.space, 'context': {'folders': [], 'skills': [{'name': 'mine', 'from': 'user'}], 'rev': 1}}
        before = cl.launch(cl.pack(entry), 5000)
        os.chmod(user, 0)
        self.addCleanup(os.chmod, user, 0o755)
        after = cl.launch(cl.pack(entry), 5000)
        self.assertEqual((after['sig'], after['block']), (before['sig'], before['block']), 'те, що знали, лишається')
        cl._LAST.clear()
        self.assertIsNone(cl.pack(entry)['snap']['skills'][0]['found'], 'не знаємо — не «немає»')

    def test_the_instructions_are_the_designers_part_of_agents_md(self):
        with open(os.path.join(self.space, 'AGENTS.md'), 'w') as f:
            f.write('Пиши коротко.\n')
        self.assertTrue(self.panel(self.host(self.context()))['instructions'])

    def test_instructions_that_cannot_be_read_are_unknown_and_the_chip_stays(self):
        with open(os.path.join(self.root, 'CLAUDE.md'), 'w') as f:
            f.write('x')
        notes = os.path.join(self.space, 'AGENTS.md')
        os.symlink(os.path.join(self.root, 'CLAUDE.md'), notes)
        d = self.panel(self.host(self.context()))
        self.assertEqual((d['has'], d['instructions'], len(d['folders'])), (True, 'unknown', 2))
        with open(os.path.join(self.root, 'CLAUDE.md'), 'w') as f:
            f.write('x' * 40000)
        big = self.panel(self.host(self.context()))['tokens']
        os.remove(notes)
        self.assertEqual(self.panel(self.host(self.context()))['tokens'], big, 'посилання не читається, отже й не важить')
        os.mkdir(notes)
        self.assertEqual(self.panel(self.host(self.context()))['instructions'], 'unknown')

    def test_the_last_handover_and_whether_the_context_changed_since(self):
        h = self.host(self.context(rev=3))
        self.assertIsNone(self.panel(h)['sent'])
        cl.record_sent('p', 3)
        sent = self.panel(h)['sent']
        self.assertEqual((sent['changed'], sent['at'] > 0), (False, True))
        self.assertTrue(self.panel(self.host(self.context(rev=4)))['sent']['changed'])
        self.assertEqual(oct(os.stat(os.path.join(os.environ['DEAI_HOME'], cl.SENT)).st_mode & 0o777), '0o600')
        with open(os.path.join(os.environ['DEAI_HOME'], cl.SENT), 'w') as f:
            f.write('[1')
        self.assertIsNone(self.panel(h)['sent'])


class FakeChat:
    def __init__(self, state, sig):
        self.state, self.sig, self.given = state, sig, []

    def context_state(self):
        return self.state

    def launch_context(self, found):
        self.given.append(found)
        if self.sig is agent_runner.UNKNOWN:
            return agent_runner.UNKNOWN
        return {'sig': self.sig, 'cut': {'folders': 1, 'skills': 2}} if self.sig else None


class View(unittest.TestCase):
    def view(self, state=None, sig='aaaa', panel=None, chat='c', found=None):
        panel = panel or {'has': True, 'skills': []}
        self.asked, self.fake = [], FakeChat(dict({'used': None, 'told': '', 'busy': False, 'started': False}, **(state or {})), sig)
        hub = agent_hub.Hub.__new__(agent_hub.Hub)

        def context(space):
            self.asked.append(space)
            if found == 'boom':
                raise OSError('SECRET /w')
            return 'the pack'
        hub.host = type('H', (), {'context_panel': lambda _s, space, pack: dict(panel, given=pack), 'context': lambda _s, space: context(space)})()
        hub.way = lambda space: 'inside'
        hub._entry = lambda space, task, chat_id: chat_id
        hub._chat_of = lambda e: self.fake
        return hub.context_view('p', 't', chat)

    def test_what_the_conversation_has_not_heard_yet(self):
        self.assertFalse(self.view()['pending'], 'ще не почата розмова дістане все на старті')
        self.assertFalse(self.view({'started': True, 'told': 'aaaa'})['pending'])
        self.assertTrue(self.view({'started': True, 'told': 'bbbb'})['pending'])
        self.assertTrue(self.view({'busy': True, 'used': 'bbbb', 'told': 'aaaa'})['pending'], 'посеред ходу — з наступного')
        self.assertFalse(self.view({'busy': True, 'used': 'aaaa'})['pending'])

    def test_pending_needs_a_live_process_that_differs_or_a_conversation_told_otherwise(self):
        self.assertFalse(self.view({'busy': True, 'started': True, 'told': 'bbbb'})['pending'], 'хід саме запускає процес')
        self.assertFalse(self.view({'busy': True, 'used': 'aaaa', 'started': True, 'told': ''})['pending'], 'цей хід уже несе контекст')
        self.assertTrue(self.view({'used': 'bbbb', 'started': True, 'told': 'aaaa'})['pending'], 'живий процес з іншим')
        self.assertTrue(self.view({'used': 'aaaa', 'started': True, 'told': 'bbbb'})['pending'])
        self.assertFalse(self.view({'used': 'aaaa', 'started': True, 'told': 'aaaa'})['pending'])

    def test_one_read_of_the_disk_serves_the_panel_and_the_conversation(self):
        d = self.view()
        self.assertEqual((self.asked, d['given'], self.fake.given, d['cut']), (['p'], 'the pack', ['the pack'], {'folders': 1, 'skills': 2}))

    def test_a_context_that_cannot_be_read_is_said_and_is_not_empty(self):
        d = self.view(found='boom')
        self.assertEqual(d, {'has': True, 'unread': True, 'way': 'inside', 'pending': False})
        self.assertFalse(self.view({'started': True, 'told': 'bbbb'}, sig=agent_runner.UNKNOWN)['pending'])

    def test_without_a_conversation_or_a_context(self):
        self.assertEqual(self.view(chat='')['pending'], False)
        self.assertEqual(self.view(panel={'has': False}), {'has': False})

    def test_the_route(self):
        hub = type('H', (), {'context_view': lambda self, s, t, c: {'has': False, 'got': [s, t, c]}})()
        self.assertEqual(agent_routes.get(hub, None, 'p', 't', 'context', chat='c'), (200, {'has': False, 'got': ['p', 't', 'c']}))


if __name__ == '__main__':
    unittest.main()
