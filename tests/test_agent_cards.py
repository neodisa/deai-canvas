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
    def test_a_key_is_a_local_or_a_team_pin(self):
        self.assertEqual((cards.kind_of(A), cards.pin_of(A)), ('local', 'c-1'))
        self.assertEqual((cards.kind_of('team:c-1'), cards.pin_of('team:c-1')), ('team', 'c-1'))
        for junk in ('c-1', 'flow:c-1', 'local:', 'team:', 'local:a b', 'team:a:b', 'local:../x', 'local:' + 'a' * 65, None, 5, [A]):
            self.assertEqual((cards.kind_of(junk), cards.pin_of(junk)), (None, None), junk)

    def test_the_marks_of_the_outside_way_are_local_only(self):
        self.put({'handed': {A: mark(1), 'team:c-1': mark(2)}, 'seq': 2})         # файл може дописати агент
        self.assertEqual(cards.read(self.dir), {'handed': {A: mark(1)}, 'seq': 2})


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



class State(unittest.TestCase):
    def of(self, status='open', replies=(), **kw):
        pin = {'id': 'c-1', 'status': status, 'replies': [{'text': 'x', 'agent': w == 'a'} for w in replies]}
        return cards.state_of(pin, **kw)

    def mark(self, taken=None, at=5):
        return {'at': at, 'n': 1, 'taken': None if taken is None else {'by': {}, 'at': 7, 'replies': taken}}

    def test_a_turn_cut_short_returns_the_card_even_after_a_progress_reply(self):
        for reason in cards.CUT_SHORT:
            ended = {'result': 'back', 'reason': reason, 'at': 9}
            self.assertEqual(self.of(replies=['a'], ended=ended), {'state': 'returned', 'reason': reason}, reason)
        self.assertEqual(self.of(replies=['a'], ended={'result': 'back', 'reason': 'edited', 'at': 9}), {'state': 'waiting', 'on': 'reply'})
        stopped = {'result': 'back', 'reason': 'stopped', 'at': 9}
        self.assertEqual(self.of(replies=['a'], ended=stopped, mark=self.mark(0)), {'state': 'waiting', 'on': 'reply', 'who': None}, 'відтоді віддано назовні')
        self.assertEqual(self.of(ended=stopped, note={'reason': 'limit', 'resetsAt': None, 'at': 10}), {'state': 'open', 'reason': 'limit'})

    def test_the_replies_the_list_has_seen(self):
        for pin, want in (({}, {}), ({'replies': 'x'}, {}), ({'replies': [None]}, {}), ({'replies': [{'id': 'a'}, {'id': 'b'}, 3]}, {'replies': 2, 'lastReply': 'b'}),
                          ({'replies': [{'id': 'a'}, {'text': 'b'}]}, {'replies': 2}), ({'replies': [{'id': 7}]}, {'replies': 1, 'lastReply': '7'})):
            self.assertEqual(cards.seen_replies(pin), want, pin)

    def test_words_without_a_closed_pin_wait_for_the_designer(self):
        ended = {'result': 'back', 'reason': 'no-answer', 'at': 9, 'words': 'two options'}
        self.assertEqual(self.of(ended=ended), {'state': 'waiting', 'on': 'words'})
        self.assertEqual(self.of(ended=dict(ended, over=True)), {'state': 'open'})
        self.assertEqual(self.of(ended=dict(ended, words='')), {'state': 'returned', 'reason': 'no-answer'})
        for reason in ('stopped', 'failed', 'edited', 'unreadable'):
            self.assertEqual(self.of(ended=dict(ended, reason=reason)), {'state': 'returned', 'reason': reason}, reason)
        self.assertEqual(self.of('resolved', ended=ended), {'state': 'done'})
        self.assertEqual(self.of(replies=['a'], ended=ended), {'state': 'waiting', 'on': 'reply'})
        self.assertEqual(self.of(ended=ended, note={'reason': 'limit', 'resetsAt': None, 'at': 10}), {'state': 'open', 'reason': 'limit'})

    def test_a_live_turn_wins_over_everything(self):
        ask = {'on': 'question', 'request': 'r1'}
        self.assertEqual(self.of('resolved', live={'state': 'queued', 'place': 2, 'wait': 'task'}), {'state': 'queued', 'place': 2, 'wait': 'task'})
        self.assertEqual(self.of(live={'state': 'queued', 'place': 1, 'wait': None}), {'state': 'queued', 'place': 1})
        self.assertEqual(self.of(live={'state': 'working'}), {'state': 'working'})
        self.assertEqual(self.of(live={'state': 'working', 'ask': ask}), {'state': 'waiting', 'on': 'question', 'request': 'r1'})

    def test_resolved_comes_next(self):
        self.assertEqual(self.of('resolved', ['a'], mark=self.mark(), ended={'result': 'back', 'reason': 'failed', 'at': 1}), {'state': 'done'})

    def test_the_marks_of_an_outside_agent(self):
        self.assertEqual(self.of(mark=self.mark()), {'state': 'handed', 'since': 5})
        self.assertEqual(self.of(mark=self.mark(0)), {'state': 'working', 'by': 'outside', 'since': 7, 'who': None})
        self.assertEqual(self.of(mark=self.mark(0), gone=True), {'state': 'working', 'by': 'outside', 'since': 7, 'who': None, 'gone': True})
        self.assertEqual(self.of(replies=['a'], mark=self.mark(0)), {'state': 'waiting', 'on': 'reply', 'who': None})
        self.assertEqual(self.of(replies=['a'], mark=self.mark()), {'state': 'handed', 'since': 5}, 'віддану знову ще не взяли')
        self.assertEqual(self.of(replies=['a', 'd'], mark=self.mark(0)), {'state': 'handed', 'since': 5})

    def test_the_holder_of_a_taken_card_is_named(self):
        """`who` — як клієнт назвав себе: очищено, до 60 знаків; не назвав чи не рядок — `None`."""
        def mark(client):
            return {'at': 5, 'n': 1, 'taken': {'by': {'client': client}, 'at': 7, 'replies': 0}}
        for client, who in (('claude-code', 'claude-code'), ('co\x1bde\n\u202ex', 'code x'), ('n' * 90, 'n' * 59 + '…'), ('', None), ('\x00 ', None),
                            (5, None), (None, None), (['a'], None)):
            self.assertEqual(self.of(mark=mark(client))['who'], who, repr(client)[:20])
            self.assertEqual(self.of(replies=['a'], mark=mark(client))['who'], who, repr(client)[:20])
        self.assertNotIn('who', self.of(replies=['a'], mark={'at': 5, 'n': 1, 'taken': None}))
        self.assertNotIn('who', self.of(replies=['a']))
        self.assertNotIn('who', self.of(replies=['a', 'd'], mark=mark('x')), 'віддану знову ніхто не тримає')

    def test_reply_returned_halted_and_open(self):
        ended = {'result': 'back', 'reason': 'stopped', 'at': 10}
        note = {'reason': 'limit', 'resetsAt': 99, 'at': 10}
        self.assertEqual(self.of(replies=['a'], ended=ended, note=note), {'state': 'waiting', 'on': 'reply'})
        self.assertEqual(self.of(replies=['a', 'd'], ended=ended), {'state': 'returned', 'reason': 'stopped'})
        self.assertEqual(self.of(ended=ended, note=note), {'state': 'open', 'reason': 'limit', 'resetsAt': 99})
        self.assertEqual(self.of(ended=ended, note=dict(note, at=9)), {'state': 'returned', 'reason': 'stopped'})
        self.assertEqual(self.of(note=dict(note, reason='auth', resetsAt=None)), {'state': 'open', 'reason': 'auth'})
        self.assertEqual(self.of(ended=dict(ended, result='done')), {'state': 'open'}, 'відкрили знову після зробленого')
        self.assertEqual(self.of(), {'state': 'open'})


if __name__ == '__main__':
    unittest.main()
