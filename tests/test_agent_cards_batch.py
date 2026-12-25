"""Ходи карток у сховищі пачки (`app/agent_batch.py`): один хід на картку, без злиття, зняття за карткою, причини повернення."""
import os
import subprocess
import sys
import unittest
import tempfile
from unittest import mock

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
        self.assertEqual((skipped, len(self.s.snapshot()['turns'])), ({}, 3))

    def test_a_card_takes_its_own_pin_and_nothing_else_of_the_chat(self):
        self.s.add(['c-1', 'c-9'])
        turns, _ = self.give(A)
        self.assertEqual(turns[0]['pins'], ['c-1'])
        self.assertEqual(self.s.snapshot()['pending'], ['c-9'], 'чип іншого піна лишився, чип відданої картки знято')

    def test_a_card_already_queued_or_working_is_skipped(self):
        self.run_card(A)
        self.give(B)
        turns, skipped = self.give(A, B, C, C)
        self.assertEqual(([t['card'] for t in turns], skipped), ([C], {A: 'busy', B: 'busy'}))

    def test_a_pin_of_a_live_card_cannot_be_added_to_the_chat(self):
        self.give(A)
        self.assertEqual(self.s.add(['c-1', 'c-2']), ['c-2'])

    def test_junk_keys_make_no_turn(self):
        self.assertEqual(self.give('c-1', 'team:c-1', 'local:a b', 5), ([], {}))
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
        self.assertEqual([isinstance(t.get('ended'), int) for t in snap['turns']], [True, True])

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


DEAD = 999


def holder(who, pid=1):
    return {'who': who, 'pid': pid, 'pstart': 's'}


class Waiting(base.Base):
    def setUp(self):
        super().setUp()
        self.s = ab.BatchStore(self.dir, alive=lambda pid, started: pid != DEAD)
        self.pins = [pin('c-1', 'fix'), pin('c-2', 'fix'), pin('c-3', 'fix')]

    def hand(self, *keys):
        return self.s.hand(list(keys), self.pins)

    def say(self, i, *who):
        """Відповіді в треді піна `c-i`: `a` — агент, `d` — дизайнер."""
        self.pins[i - 1]['replies'] = [{'text': 'x', 'agent': w == 'a'} for w in who]

    def next(self, who, pid=1):
        return self.s.wait_next(holder(who, pid), self.pins)

    def marks(self):
        return {x['card']: (x['taken'] and x['taken']['by']['who'], x['gone']) for x in self.s.handed()}

    def test_the_cards_come_one_at_a_time_in_the_order_of_the_hand_over(self):
        self.hand(B, A, C)
        self.assertEqual([self.next('one') for _ in range(4)], [('c-2', 2), ('c-1', 1), ('c-3', 0), (None, 0)])

    def test_two_listeners_never_get_the_same_card(self):
        self.hand(A, B)
        self.assertEqual((self.next('one')[0], self.next('two')[0], self.next('one')[0]), ('c-1', 'c-2', None))

    def test_a_card_the_chat_holds_in_a_turn_is_passed_over(self):
        self.hand(A, B)
        self.s.add(['c-1'], self.pins)                  # ще не взята: чат її бере
        self.s.queue('a-1', 'go', pins=self.pins)
        self.assertEqual(self.next('one'), ('c-2', 0))

    def test_the_order_is_that_of_the_hand_over_not_of_the_file(self):
        self.hand(A, B)
        self.next('one')
        self.say(1, 'a', 'd')
        self.hand(A)                                    # віддана знову: у кінець черги
        self.assertEqual(self.next('two'), ('c-2', 1))

    def test_a_taken_card_takes_the_chip_of_the_chat(self):
        self.hand(A)
        self.s.add(['c-1', 'c-9'], self.pins)
        self.next('one')
        self.assertEqual(self.s.snapshot()['pending'], ['c-9'])

    def test_a_closed_card_and_a_card_of_the_canvas_agent_are_passed_over(self):
        self.hand(A, B, C)
        self.pins[0]['status'] = 'resolved'
        self.s.queue_cards('a-1', [B], self.pins)
        self.assertEqual(self.next('one'), ('c-3', 0))

    def test_my_answered_card_comes_back_to_me_once(self):
        self.hand(A)
        self.next('one')
        self.say(1, 'a')
        self.assertEqual(self.next('one'), (None, 0), 'ще нема відповіді дизайнера')
        self.say(1, 'a', 'd')
        self.assertEqual(self.next('two'), (None, 0), 'тримач живий: чужому сама не переходить')
        self.assertEqual(self.next('one'), ('c-1', 0))
        self.assertEqual(self.next('one'), (None, 0))

    def test_an_answered_card_of_a_holder_that_is_gone_goes_to_who_waits(self):
        self.hand(A)
        self.next('one', DEAD)
        self.say(1, 'a', 'd')
        self.assertEqual(self.next('two'), ('c-1', 0))
        self.assertEqual(self.marks(), {A: ('two', False)})

    def test_a_card_of_a_holder_that_is_gone_is_returned_and_not_passed_on_by_itself(self):
        self.hand(A)
        self.next('one', DEAD)
        self.assertEqual(self.marks(), {A: ('one', True)})
        self.assertEqual(self.next('two'), (None, 0), 'та сама робота двічі не йде сама')
        self.assertEqual(self.s.add(['c-1'], self.pins), ['c-1'], 'чат її бере')
        self.s.remove(['c-1'])
        self.assertEqual(self.hand(A), ([A], {}), "«↑» віддає знову")
        self.assertEqual(self.next('two'), ('c-1', 0))

    def test_a_card_of_a_gone_holder_can_be_taken_when_asked_for(self):
        self.hand(A)
        self.next('one', DEAD)
        self.assertEqual(self.s.take(['c-1'], holder('two'), self.pins), {'taken': ['c-1'], 'refused': {}})

    def test_here_a_card_of_a_gone_holder_can_be_sent(self):
        self.hand(A, B)
        self.next('one', DEAD)
        self.next('two')
        self.assertEqual(self.s.drop_untaken(), [A])
        self.assertEqual(self.marks(), {B: ('two', False)})

    def test_a_release_frees_only_my_own_card(self):
        self.hand(A)
        self.next('one')
        self.assertFalse(self.s.release('c-1', 'two'))
        self.assertTrue(self.s.release('c-1', 'one'))
        self.assertEqual(self.next('two'), ('c-1', 0))

    def test_a_file_that_cannot_be_read_gives_nothing_and_is_kept(self):
        path = os.path.join(self.dir, agent_cards.CARDS_FILE)
        with open(path, 'w', encoding='utf-8') as f:
            f.write('{nope')
        self.assertRaises(agent_cards.Unreadable, self.next, 'one')


class Space(base.Base):
    """Та сама черга по всіх задачах простору."""

    def setUp(self):
        super().setUp()
        self.pins = [pin('c-1', 'fix'), pin('c-2', 'fix'), pin('c-3', 'fix')]
        self.dirs = {t: os.path.join(self.dir, t) for t in ('x', 'y', 'z')}
        for d in self.dirs.values():
            os.mkdir(d)
        self.now = [100]

    def give(self, task, *keys, at=None):
        self.now[0] = at or self.now[0] + 1
        ab.BatchStore(self.dirs[task], clock=lambda: self.now[0]).hand(list(keys), self.pins)

    def pick(self, first='y', who='one'):
        covered = {t: (d, self.pins) for t, d in self.dirs.items()}
        return ab.next_card(covered, first, holder(who), alive=lambda pid, started: pid != DEAD)

    def test_the_open_task_comes_first_then_the_others_by_the_time_of_the_hand_over(self):
        self.give('z', A, at=10)
        self.give('x', B, at=20)
        self.give('y', C, at=30)
        self.give('y', A, at=40)
        got = [self.pick() for _ in range(5)]
        self.assertEqual([(t, p) for t, p, _n, _r in got], [('y', 'c-3'), ('y', 'c-1'), ('z', 'c-1'), ('x', 'c-2'), (None, None)])
        self.assertEqual([r for _t, _p, _n, r in got], [3, 2, 1, 0, 0])
        self.assertEqual(got[0][2], 1, 'номер віддачі в межах задачі')

    def test_a_broken_cards_file_of_one_task_does_not_mute_the_others(self):
        self.give('x', A)
        with open(os.path.join(self.dirs['z'], agent_cards.CARDS_FILE), 'w', encoding='utf-8') as f:
            f.write('{nope')
        self.assertEqual(self.pick()[:2], ('x', 'c-1'))
        self.assertRaises(agent_cards.Unreadable, ab.next_card, {'z': (self.dirs['z'], self.pins)}, 'z', holder('one'))


    def test_a_holder_that_appeared_after_the_look_is_not_called_gone(self):
        self.give('x', A)
        done = subprocess.Popen([sys.executable, '-c', 'pass'])
        done.wait()
        ab.BatchStore(self.dirs['x'], alive=lambda pid, started: True).wait_next(holder('gone', done.pid), self.pins)
        self.pins[0]['replies'] = [{'text': 'x', 'agent': True}, {'text': 'y', 'agent': False}]
        covered = {'x': (self.dirs['x'], self.pins)}
        with mock.patch.object(ab.agent_cards, 'handed', lambda d: {}):
            self.assertIsNone(ab.next_card(covered, 'x', holder('two'))[1])
        self.assertEqual(ab.next_card(covered, 'x', holder('two'))[1], 'c-1')


    def look(self, who='one', **kw):
        covered = {t: (d, self.pins) for t, d in self.dirs.items()}
        return ab.next_card(covered, 'y', holder(who), alive=lambda pid, started: pid != DEAD, **kw)

    def test_a_card_whose_answer_was_lost_is_given_again_to_the_same_agent(self):
        self.give('z', A)
        self.give('x', B)
        self.assertEqual(self.look(ask='q1')[:2], ('z', 'c-1'))
        for _ in range(12):                                             # скільки б разів не перепитували тим самим номером
            self.assertEqual(self.look(ask='q1'), ('z', 'c-1', 1, 1))
        self.assertEqual(self.look(who='two', ask='q1')[:2], ('x', 'c-2'), 'чужий номер нічого не дає: другому — звичайна наступна')
        self.pins[0]['status'] = 'resolved'
        self.assertEqual(self.look(ask='q1')[1], None, 'закрита вже не робота')

    def test_a_lost_card_is_found_outside_the_covered_tasks(self):
        self.give('z', A)
        self.look(ask='q1')
        covered = {'x': (self.dirs['x'], self.pins)}
        everywhere = {t: (d, self.pins) for t, d in self.dirs.items()}
        self.assertEqual(ab.next_card(covered, 'x', holder('one'), ask='q1', everywhere=everywhere)[:2], ('z', 'c-1'))

    def test_a_broken_file_of_another_task_does_not_block_the_lost_card(self):
        self.give('x', A)
        self.look(ask='q1')
        with open(os.path.join(self.dirs['y'], agent_cards.CARDS_FILE), 'w', encoding='utf-8') as f:
            f.write('{nope')
        self.assertEqual(self.look(ask='q1')[:2], ('x', 'c-1'))

    def test_a_junk_ask_number_is_dropped_from_the_mark(self):
        self.give('x', A)
        self.look(ask='q1')
        doc = agent_cards.read(self.dirs['x'])
        doc['handed']['local:c-1']['taken']['ask'] = ['x']
        agent_cards.write(self.dirs['x'], doc)
        self.assertNotIn('ask', agent_cards.handed(self.dirs['x'])['local:c-1']['taken'])

    def test_a_task_that_cannot_be_written_does_not_hold_up_the_others(self):
        self.give('y', A)
        self.give('x', B)
        real = agent_cards.write

        def write(task_dir, doc):
            if task_dir == self.dirs['y']:
                raise PermissionError('read only')
            real(task_dir, doc)
        with mock.patch.object(ab.agent_cards, 'write', write):
            self.assertEqual(self.pick()[:2], ('x', 'c-2'))
            self.assertRaises(agent_cards.NotWritten, self.pick)

    def test_who_came_through_a_wait_and_lives_will_ask_again(self):
        covered = {'x': (self.dirs['x'], self.pins)}
        alive = lambda pid, started: pid != DEAD                        # noqa: E731
        self.give('x', A)
        self.assertFalse(ab.returning(covered, alive), 'ніхто не взяв')
        ab.BatchStore(self.dirs['x'], alive=alive).take(['c-1'], holder('direct'), self.pins)
        self.assertFalse(ab.returning(covered, alive), 'взяв не чеканням')
        self.give('x', B)
        self.look(ask='q1')
        self.assertEqual([b['who'] for b in ab.returning(covered, alive)], ['one'])
        self.assertFalse(ab.returning(covered, lambda pid, started: False), 'процесу вже нема')
        self.pins[1]['replies'] = [{'text': 'q?', 'agent': True}]
        self.assertFalse(ab.returning(covered, alive), 'агент спитав: фразу для копіювання не ховаємо')
        self.pins[1]['replies'] = []
        self.pins[1]['status'] = 'resolved'
        self.assertFalse(ab.returning(covered, alive), 'картку закрито')


class OnePs(base.Base):
    def marks(self, *pids):
        return {f'local:c-{i}': {'n': i, 'at': 1, 'taken': {'by': {'who': 'w', 'pid': p, 'pstart': ''}, 'at': 1, 'replies': 0}} for i, p in enumerate(pids, 1)}

    def calls(self, fn):
        real, seen = ab.subprocess.run, []
        with mock.patch.object(ab.subprocess, 'run', lambda *a, **k: (seen.append(a[0]), real(*a, **k))[1]):
            out = fn()
        return out, seen

    def test_one_ps_for_all_holders_of_a_look(self):
        done = subprocess.Popen([sys.executable, '-c', 'pass'])
        done.wait()
        marks = self.marks(1, os.getppid(), done.pid, 10 ** 9)
        self.assertEqual(self.s._gone_keys(self.marks(os.getppid(), ab.PID_MAX + 1)), {'local:c-2'}, 'одне зайве число не губить усю відповідь')
        gone, seen = self.calls(lambda: self.s._gone_keys(marks))
        self.assertEqual(gone, {'local:c-3', 'local:c-4'}, 'процес, що скінчився, і число, якого не буває')
        self.assertEqual(len(seen), 1, seen)

    def test_one_ps_for_a_look_over_several_tasks(self):
        covered = {}
        for name, pid in (('x', 1), ('y', os.getppid())):
            d = os.path.join(self.dir, name)
            os.mkdir(d)
            agent_cards.write(d, {'handed': self.marks(pid), 'seq': 1})
            covered[name] = (d, [pin('c-1', 'fix')])
        _got, seen = self.calls(lambda: ab.next_card(covered, 'x', holder('two')))
        self.assertEqual(len(seen), 1, seen)

    def test_a_ps_that_ran_and_said_nothing_kills_nobody(self):
        for answer in (subprocess.CompletedProcess([], 1, '', 'ps: operation not permitted'), subprocess.CompletedProcess([], 0, '', '')):
            with mock.patch.object(ab.subprocess, 'run', return_value=answer):
                self.assertEqual(self.s._gone_keys(self.marks(os.getppid(), 1)), set(), answer)

    def test_another_time_zone_does_not_make_a_holder_gone(self):
        done = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(20)'])
        self.addCleanup(done.wait)
        self.addCleanup(done.kill)
        with mock.patch.dict(os.environ, {'TZ': 'UTC'}):
            stamp = (done.pid, ab._lstart(done.pid))
        with mock.patch.dict(os.environ, {'TZ': 'Pacific/Kiritimati'}):
            self.assertEqual(ab.processes_alive({stamp}), {stamp})
            self.assertTrue(ab.process_alive(*stamp))

    def test_a_store_that_looked_beforehand_runs_no_ps(self):
        done = subprocess.Popen([sys.executable, '-c', 'pass'])
        done.wait()
        agent_cards.write(self.dir, {'handed': self.marks(done.pid), 'seq': 1})
        seen, calls = self.calls(self.s.looked)
        self.assertEqual(len(calls), 1)
        got, calls = self.calls(seen.handed)
        self.assertEqual(([h['gone'] for h in got], calls), ([True], []))

    def test_when_ps_does_not_answer_nobody_is_gone(self):
        with mock.patch.object(ab.subprocess, 'run', side_effect=OSError('no ps')):
            self.assertEqual(self.s._gone_keys(self.marks(10 ** 6, 1)), set())



class PolledAlive(unittest.TestCase):
    def test_one_answer_of_ps_serves_three_seconds_of_polls(self):
        now, asked = [100.0], []
        stamps = [(41, 'a'), (42, 'b')]
        with mock.patch.object(ab, '_polled', {}), mock.patch.object(ab, 'processes_alive', lambda s: asked.append(set(s)) or {(41, 'a')}):
            for step in (0, 2.9):
                now[0] = 100.0 + step
                self.assertEqual(ab.alive_polled(stamps, lambda: now[0]), {(41, 'a')})
            self.assertEqual(len(asked), 1)
            ab.alive_polled(stamps[:1], lambda: now[0])
            self.assertEqual(len(asked), 2, 'інші тримачі — інше питання')
            now[0] = 103.0
            ab.alive_polled(stamps, lambda: now[0])
            self.assertEqual(len(asked), 3)

    def test_the_list_of_marks_asks_ps_afresh_unless_it_is_a_poll(self):
        asked = []
        marks = {'local:c-1': {'n': 1, 'at': 1, 'taken': {'by': {'pid': 41, 'pstart': 'a'}, 'at': 2}}}
        store = ab.BatchStore(tempfile.mkdtemp())
        with mock.patch.object(ab.agent_cards, 'handed', lambda d: marks), mock.patch.object(ab, '_polled', {}), \
                mock.patch.object(ab, 'processes_alive', lambda s: asked.append(1) or set()):
            store.handed()
            store.handed()
            self.assertEqual(len(asked), 2)
            self.assertTrue(store.handed(polled=True)[0]['gone'])
            store.handed(polled=True)
            self.assertEqual(len(asked), 3)



if __name__ == '__main__':
    unittest.main()
