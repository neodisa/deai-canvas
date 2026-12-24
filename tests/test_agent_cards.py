"""Картки режиму агента: ключ і файл позначок віддачі (`app/agent_cards.py`)."""
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_cards as cards  # noqa: E402
import serve  # noqa: E402

BY = {'who': 'mcp-1', 'pid': 7, 'pstart': 'Mon'}
A, B = 'local:c-1', 'local:c-2'


def mark(n=1, taken=None):
    return {'n': n, 'at': 100, 'taken': taken}


def took(replies=0, **over):
    return {'by': dict(BY, **over), 'at': 120, 'replies': replies}


def pin(*agent):
    return {'id': 'c-1', 'replies': [{'agent': a, 'text': 't'} for a in agent]}


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.path = os.path.join(self.dir, cards.CARDS_FILE)

    def put(self, doc):
        with open(self.path, 'w', encoding='utf-8') as f:
            f.write(doc if isinstance(doc, str) else json.dumps(doc))


class Key(Base):
    def test_only_a_local_pin_key_is_a_card(self):
        self.assertEqual(cards.pin_of(A), 'c-1')
        for junk in ('c-1', 'team:c-1', 'local:', 'local:a b', 'local:../x', 'local:' + 'a' * 65, None, 5, [A]):
            self.assertIsNone(cards.pin_of(junk), junk)


class Marks(Base):
    def test_what_is_written_is_read_back(self):
        cards.write(self.dir, {'handed': {A: mark(3, took())}, 'seq': 3})
        self.assertEqual(cards.read(self.dir), {'handed': {A: mark(3, took())}, 'seq': 3})
        self.assertEqual(cards.handed(self.dir), {A: mark(3, took())})

    def test_no_file_is_empty_and_a_bad_file_is_none(self):
        self.assertEqual(cards.read(self.dir), {'handed': {}, 'seq': 0})
        for content in ('{nope', '[]', '{"v": 1}', '{"handed": []}'):
            self.put(content)
            self.assertIsNone(cards.read(self.dir), content)
            self.assertEqual(cards.handed(self.dir), {}, content)

    def test_a_mark_with_anything_of_the_wrong_kind_is_dropped(self):
        bad = [5, 'x', {}, {'n': True, 'at': 1}, {'n': 1, 'at': 'x'}, mark(taken='x'), mark(taken={}), mark(taken=took(who='')), mark(taken=took(who=5)),
               mark(taken=took(who='w' * 65)), mark(taken=took(pid='7')), mark(taken=took(pstart=None)), mark(taken=dict(took(), at='x')),
               mark(taken=dict(took(), replies=None))]
        for value in bad:
            self.put({'handed': {A: value, B: mark(2), 'junk': mark(9)}, 'seq': 'x'})
            self.assertEqual(cards.read(self.dir), {'handed': {B: mark(2)}, 'seq': 2}, value)

    def test_who_holds_and_who_asked(self):
        free, mine = mark(), mark(taken=took(replies=1))
        self.assertEqual((cards.held(free, pin()), cards.asked_since(free, pin(True))), (False, False))
        self.assertEqual((cards.held(mine, pin(True)), cards.asked_since(mine, pin(True))), (True, False), 'стара відповідь, до взяття')
        self.assertEqual((cards.held(mine, pin(True, False, True, False)), cards.asked_since(mine, pin(True, False, True, False))), (False, True),
                         'спитав після взяття; що дизайнер уже відповів, нічого не міняє')
        self.assertTrue(cards.held(mine, None))
        self.assertTrue(cards.free_for_another(mine, pin(True, True, False)))
        for replies in ((True, True), (True, False), ()):                  # остання — агентова; агент після взяття нічого не казав
            self.assertFalse(cards.free_for_another(mine, pin(*replies)), replies)
        self.assertFalse(cards.free_for_another(free, pin(True, False)))
        self.assertTrue(cards.held(mine, pin(True, False)), 'слово дизайнера картку не звільняє')

    def test_a_task_is_listened_to_for_six_seconds_after_an_ask(self):
        now = [100.0]
        heard = cards.Listeners(clock=lambda: now[0])
        self.assertFalse(heard.listening(self.dir))
        heard.note(self.dir)
        now[0] += 5.9
        self.assertTrue(heard.listening(os.path.join(self.dir, '.')))
        now[0] += 0.2
        self.assertFalse(heard.listening(self.dir))

    def test_the_file_never_goes_into_the_history_of_the_mockup(self):
        self.assertIn(cards.CARDS_FILE, serve.TASK_IGNORE)


if __name__ == '__main__':
    unittest.main()
