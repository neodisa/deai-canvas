"""Ходи карток у сховищі пачки (`app/agent_batch.py`): один хід на картку, без злиття, зняття за карткою, причини повернення."""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_batch as ab  # noqa: E402
import agent_cards  # noqa: E402
from test_agent_batch import ALIVE, pin  # noqa: E402
import test_agent_batch as base  # noqa: E402

A, B, C = 'local:c-1', 'local:c-2', 'local:c-3'


class Cards(base.Base):
    def give(self, *keys, **kw):
        return self.s.queue_cards('a-1', list(keys), **kw)

    def run_card(self, key=A, chat='a-1'):
        turns, _ = self.s.queue_cards(chat, [key])
        p = agent_cards.pin_of(key)
        self.s.mark_running(turns[0]['id'], {p: 'fix'})
        return turns[0]['id']

    def test_one_turn_per_card_in_the_given_order(self):
        turns, skipped = self.give(B, A, C)
        self.assertEqual([(t['card'], t['pins'], t['text'], t['state']) for t in turns],
                         [(B, ['c-2'], '', 'queued'), (A, ['c-1'], '', 'queued'), (C, ['c-3'], '', 'queued')])
        self.assertEqual((skipped, len(self.s.snapshot()['turns'])), ([], 3))

    def test_a_card_takes_its_own_pin_and_nothing_else_of_the_chat(self):
        self.s.add(['c-1', 'c-9'])
        turns, _ = self.give(A)
        self.assertEqual(turns[0]['pins'], ['c-1'])
        self.assertEqual(self.s.snapshot()['pending'], ['c-9'], 'чип іншого піна лишився, чип відданої картки знято')

    def test_a_card_already_queued_or_working_is_skipped(self):
        self.run_card(A)
        self.give(B)
        turns, skipped = self.give(A, B, C, C)
        self.assertEqual(([t['card'] for t in turns], skipped), ([C], [A, B, C]))

    def test_a_pin_of_a_live_card_cannot_be_added_to_the_chat(self):
        self.give(A)
        self.assertEqual(self.s.add(['c-1', 'c-2']), ['c-2'])

    def test_junk_keys_make_no_turn(self):
        self.assertEqual(self.give('c-1', 'team:c-1', 'local:a b', 5), ([], []))
        self.assertFalse(os.path.exists(self.s.path), 'нема чого писати')

    def test_a_chat_message_never_merges_into_a_card_turn(self):
        self.give(A)
        t = self.s.queue('a-1', 'hello')
        self.assertEqual((t.get('card'), t['pins'], t['text']), (None, [], 'hello'))
        self.assertEqual(len(self.s.snapshot()['turns']), 2)

    def test_nor_into_a_chat_turn_that_stands_before_a_card(self):
        first = self.s.queue('a-1', 'one')
        self.give(A)
        second = self.s.queue('a-1', 'two')
        self.assertNotEqual(first['id'], second['id'])
        self.assertEqual([t['text'] for t in self.s.snapshot()['turns']], ['one', '', 'two'])

    def test_two_chat_messages_with_no_card_between_still_merge(self):
        self.give(A)
        first = self.s.queue('a-1', 'one')
        second = self.s.queue('a-1', 'two')
        self.assertEqual((first['id'], second['text']), (second['id'], 'one\n\ntwo'))

    def test_the_cross_of_the_chat_queue_row_never_takes_a_card(self):
        self.s.queue('a-1', 'words')
        self.give(A)
        self.assertEqual(self.s.cancel_queued()['text'], 'words')
        self.assertIsNone(self.s.cancel_queued())
        self.assertEqual([t['card'] for t in self.s.snapshot()['turns']], [A])

    def test_cancel_by_card_takes_that_card_only(self):
        self.give(A, B, C)
        self.assertEqual(self.s.cancel_card(B), [B])
        snap = self.s.snapshot()
        self.assertEqual(([t['card'] for t in snap['turns']], snap['pending']), ([A, C], []))
        self.assertEqual(self.s.cancel_card(B), [])

    def test_cancel_all_takes_every_queued_card_and_no_chat_turn(self):
        self.s.queue('a-1', 'words')
        self.give(A, B)
        self.assertEqual(self.s.cancel_card(), [A, B])
        self.assertEqual([t['text'] for t in self.s.snapshot()['turns']], ['words'])

    def test_cancel_leaves_the_turn_that_is_starting_and_the_one_that_runs(self):
        running = self.run_card(A)
        turns, _ = self.give(B, C)
        self.assertEqual(self.s.cancel_card(sealed={turns[0]['id']}), [C])
        self.assertEqual([t['id'] for t in self.s.snapshot()['turns']], [running, turns[0]['id']])

    def reason(self, outcome, pins):
        tid = self.run_card(A)
        t = self.s.finish(tid, pins, outcome)
        return t['results']['c-1'], t.get('reason'), self.s.snapshot()['pending']

    def test_a_card_that_comes_back_says_why_and_never_becomes_a_chip(self):
        for outcome, pins, want in (('failed', [pin('c-1', 'fix')], 'failed'), ('cancelled', [pin('c-1', 'fix')], 'stopped'),
                                    ('done', [pin('c-1', 'fix')], 'no-answer'), ('done', [pin('c-1', 'other')], 'edited')):
            with self.subTest(want):
                self.assertEqual(self.reason(outcome, pins), ('back', want, []))

    def test_a_card_that_is_done_or_asks_has_no_reason(self):
        self.assertEqual(self.reason('done', [pin('c-1', 'fix', status='resolved')]), ('done', None, []))
        self.assertEqual(self.reason('done', [pin('c-1', 'fix', agent_last=True)]), ('question', None, []))

    def test_a_restart_fails_live_cards_with_a_reason_and_leaves_the_chat_alone(self):
        self.run_card(A)
        self.s.add(['c-9'])
        chat = self.s.queue('a-1', '')
        self.assertEqual(self.s.recover(), 1)
        snap = self.s.snapshot()
        self.assertEqual([(t.get('reason'), t['state']) for t in snap['turns']], [('restart', 'failed'), (None, 'failed')])
        self.assertEqual((snap['pending'], chat['pins']), (['c-9'], ['c-9']), 'у чат вертається лише те, що дизайнер додав сам')

    def test_sixty_cards_all_stay_in_the_file(self):
        keys = [f'local:c-{i}' for i in range(60)]
        first = self.run_card('local:c-99')
        turns, _ = self.give(*keys)
        kept = self.s.snapshot()['turns']
        self.assertEqual(len(kept), 61, 'жоден живий хід не випав')
        self.assertEqual(kept[0]['id'], first)

    def test_only_finished_turns_are_trimmed(self):
        for i in range(52):
            self.s.finish(self.run_card(f'local:c-{i}'), [pin(f'c-{i}', 'fix', status='resolved')], 'done')
        live = self.give(A, B)[0]
        kept = self.s.snapshot()['turns']
        self.assertEqual((len(kept), [t['id'] for t in kept[-2:]]), (50, [t['id'] for t in live]))
        self.assertEqual(kept[0]['card'], 'local:c-4', 'випали найстарші')

    def test_the_last_ten_finished_turns_stay_however_many_are_live(self):
        for i in range(12):
            self.s.finish(self.run_card(f'local:c-{100 + i}'), [pin(f'c-{100 + i}', 'fix', status='resolved')], 'done')
        self.give(*[f'local:c-{i}' for i in range(60)])
        kept = self.s.snapshot()['turns']
        self.assertEqual(sum(t['state'] == 'done' for t in kept), 10)
        self.assertEqual(len(kept), 70)
        self.assertEqual(kept[0]['card'], 'local:c-102')

    def test_without_read_pins_a_card_is_returned_not_deleted(self):
        t = self.s.finish(self.run_card(A), None, 'done')
        self.assertEqual((t['state'], t['results'], t['reason']), ('partial', {'c-1': 'back'}, 'unreadable'))
        self.assertEqual(self.s.snapshot()['pending'], [])

    def test_the_outside_agent_is_told_that_a_card_is_taken_only_while_it_is_live(self):
        tid = self.run_card(A)
        self.give(B)
        self.assertEqual(ab.claimed(self.dir, alive=ALIVE), {'c-1', 'c-2'})
        self.s.finish(tid, [pin('c-1', 'fix')], 'done')
        self.assertEqual(ab.claimed(self.dir, alive=ALIVE), {'c-2'}, 'картка, що повернулась, знову вільна')


if __name__ == '__main__':
    unittest.main()
