"""Картки у вузлі (`app/agent_hub.py`): віддача по одній, по ходу на картку, скасування за карткою, нічого зайвого в чаті."""
import json
import os
import sys
import threading
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import test_agent_hub as th  # noqa: E402
from test_agent_hub import pin, wait_for  # noqa: E402
import agent_hub  # noqa: E402

A, B, C = 'local:c-1', 'local:c-2', 'local:c-3'


class Base(th.Base):
    def hub_with_pins(self, scenario='turn_text', **kw):
        hub = self.make(scenario, **kw)
        self.host.pins = [pin('c-1'), pin('c-2'), pin('c-3'), pin('c-4', status='resolved')]
        return hub

    def store(self):
        return self.hub.store(self.host.task_dir('s', 't'))

    def turns(self):
        return self.store().snapshot()['turns']

    def states(self):
        return [(t.get('card'), t['state']) for t in self.turns()]

    def all_over(self):
        return wait_for(lambda: all(t['state'] not in ('queued', 'running') for t in self.turns()) and self.hub.busy() == 0)

    def refused(self, call, code):
        with self.assertRaises(agent_hub.HubError) as c:
            call()
        self.assertEqual(c.exception.code, code)
        return c.exception

    def working(self, *cards):
        """Картки віддано, перша чекає запит дозволу (сценарій `long_perm`)."""
        out = self.hub.send_cards('s', 't', list(cards))
        first = out['turns'][0]['id']
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', first) == 'running'))
        self.assertTrue(wait_for(lambda: self.chat_of('s', 't').state == 'waiting'))
        return out['turns']


class HandOver(Base):
    def test_three_cards_run_as_three_turns_one_after_another(self):
        hub = self.hub_with_pins(log=True)
        self.store().add(['c-9'])
        out = hub.send_cards('s', 't', [B, A, C])
        self.assertEqual(([t['card'] for t in out['turns']], out['skipped']), ([B, A, C], []))
        self.assertTrue(self.all_over())
        said = [m for m in self.log_lines() if m['kind'] == 'user']
        self.assertEqual(len(said), 3)
        self.assertEqual([t['results'] for t in self.turns()], [{'c-2': 'back'}, {'c-1': 'back'}, {'c-3': 'back'}])
        self.assertEqual(self.store().snapshot()['pending'], ['c-9'], 'чат лишився з тим, що в ньому було')

    def test_all_or_none(self):
        hub = self.hub_with_pins()
        for cards, key in (([A, 'local:c-4'], 'local:c-4'), ([A, 'local:ghost'], 'local:ghost')):
            self.assertEqual(self.refused(lambda: hub.send_cards('s', 't', cards), 'no-card').detail, key)
        for junk in ([], 'local:c-1', [A, 'c-2'], None, [A] * 201):
            self.refused(lambda: hub.send_cards('s', 't', junk), 'bad-card')
        self.assertEqual((self.turns(), hub.index.list('s', 't')), ([], []), 'нічого не стало в чергу й чату не заведено')

    def test_the_options_are_checked_and_kept_in_memory_only(self):
        hub = self.hub_with_pins()
        for kw in ({'mode': 'root'}, {'model': '--x'}, {'effort': 'a b'}):
            self.refused(lambda: hub.send_cards('s', 't', [A], **kw), 'bad-config')
    def test_a_changed_batch_file_does_not_change_the_options_of_a_queued_card(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A)
        turn = hub.send_cards('s', 't', [B], mode='plan', model='opus')['turns'][0]
        path = os.path.join(self.host.task_dir('s', 't'), '.dc-agent-batch.json')
        with open(path, encoding='utf-8') as f:
            doc = json.load(f)
        self.assertFalse([k for t in doc['turns'] for k in ('mode', 'model', 'effort') if k in t], 'у файлі їх нема')
        for t in doc['turns']:
            t['mode'] = 'bypassPermissions'
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(doc, f)
        self.assertEqual(hub.options_of(turn['id']), {'mode': 'plan', 'model': 'opus'})
        self.assertEqual(hub.cancel_card('s', 't', B), [B])
        self.assertEqual(hub.options_of(turn['id']), {}, 'знятий хід опцій не тримає')
        hub.cancel_card('s', 't')

    def test_a_card_resolved_while_it_waits_ends_without_a_send(self):
        hub = self.hub_with_pins('long_perm', log=True)
        first, second = self.working(A, B)
        self.host.pins[1]['status'] = 'resolved'
        hub.cancel_card('s', 't', A)
        self.assertTrue(self.all_over())
        self.assertEqual((self.turn_state('s', 't', second['id']), self.turns()[-1]['results']), ('done', {'c-2': 'done'}))
        self.assertEqual(len([m for m in self.log_lines() if m['kind'] == 'user']), 1, 'пішла лише перша картка')

    def test_pins_that_cannot_be_read_do_not_empty_the_queue_without_a_word(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A, B, C)
        self.host.unreadable, good = True, self.host.pins
        self.host.pins = []
        hub.cancel_card('s', 't', A)
        self.assertTrue(self.all_over())
        self.assertEqual([(t['card'], t['state'], t['reason']) for t in self.turns()],
                         [(A, 'cancelled', 'stopped'), (B, 'partial', 'unreadable'), (C, 'partial', 'unreadable')])
        self.assertEqual({tuple(t['results'].values()) for t in self.turns()}, {('back',)})
        self.host.unreadable, self.host.pins = False, good

    def test_a_card_is_not_called_deleted_when_the_read_at_its_end_blows_up(self):
        hub = self.hub_with_pins()

        def broken(space, task):
            raise OSError('disk')
        self.host.read_pins_checked = broken
        hub.send_cards('s', 't', [A])
        self.assertTrue(self.all_over())
        self.assertEqual([(t['results'], t['reason']) for t in self.turns()], [({'c-1': 'back'}, 'unreadable')])

    def test_the_real_host_says_that_the_pins_were_not_read(self):
        import agent_counts
        self.hub_with_pins()
        task = {'dir': self.host.task_dir('s', 't')}
        path = os.path.join(task['dir'], agent_counts.LOCAL_FILE)
        self.assertEqual(agent_counts.read_local_checked(task), [], 'файла нема — пінів нема')
        for content in ('{nope', '{}'):
            with open(path, 'w', encoding='utf-8') as f:
                f.write(content)
            self.assertEqual((agent_counts.read_local_checked(task), agent_counts.read_local(task)), (None, []), content)
        os.remove(path)

    def test_the_canvas_host_answers_none_for_pins_it_could_not_read(self):
        import agent_host
        host = object.__new__(agent_host.CanvasHost)
        self.make()
        task = {'dir': self.host.task_dir('s', 't')}
        path = os.path.join(task['dir'], '.dc-local-comments.json')
        with mock.patch.object(host, 'task', lambda s, t: task if t == 't' else None, create=True):
            with open(path, 'w', encoding='utf-8') as f:
                f.write('{nope')
            self.assertEqual((host.read_pins('s', 't'), host.read_pins_checked('s', 't')), ([], None))
            self.assertIsNone(host.read_pins_checked('s', 'gone'))
            os.remove(path)
            self.assertEqual(host.read_pins_checked('s', 't'), [])

    def test_a_card_whose_pin_is_deleted_while_it_waits_leaves_no_turn(self):
        hub = self.hub_with_pins('long_perm', log=True)
        self.working(A, B)
        del self.host.pins[1]
        hub.cancel_card('s', 't', A)
        self.assertTrue(self.all_over())
        self.assertEqual(self.states(), [(A, 'cancelled')])
        self.assertEqual(len([m for m in self.log_lines() if m['kind'] == 'user']), 1)

    def test_not_ready_and_updating(self):
        hub = self.hub_with_pins()
        hub.runtime.ready = False
        self.refused(lambda: hub.send_cards('s', 't', [A]), 'runtime-not-ready')
        hub.runtime.ready = True
        hub.begin_update()
        self.refused(lambda: hub.send_cards('s', 't', [A]), 'updating')
        hub.end_update()

    def test_an_empty_chat_send_is_still_refused_while_cards_wait(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A)
        hub.send('s', 't', 'words')
        hub.send_cards('s', 't', [B])
        self.refused(lambda: hub.send('s', 't', '  '), 'empty')        # остання в черзі — картка: у хід чату перед нею порожнє не зливається
        self.assertEqual(len(self.turns()), 3)
        hub.runtime.ready = False
        self.refused(lambda: hub.send('s', 't', '  '), 'empty')        # порожнє відмовляють першим, а не «середовище не готове»
        hub.runtime.ready = True
        hub.stop_all()

    def test_the_chat_keeps_its_last_batch_when_a_card_finishes_after_it(self):
        hub = self.hub_with_pins()
        self.store().add(['c-1'])
        chat_turn = hub.send('s', 't', 'go')
        self.assertTrue(self.all_over())
        hub.send_cards('s', 't', [B])
        self.assertTrue(self.all_over())
        self.assertEqual(hub.batch_view('s', 't')['last']['id'], chat_turn['id'])


class Cancel(Base):
    def test_a_queued_card_leaves_and_the_others_run(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A, B, C)
        self.assertEqual(hub.cancel_card('s', 't', B), [B])
        self.assertEqual(self.states(), [(A, 'running'), (C, 'queued')])
        self.assertEqual(hub.busy(), 2)
        hub.cancel_card('s', 't')

    def test_the_working_card_is_stopped_and_the_next_one_starts(self):
        hub = self.hub_with_pins('long_perm')
        first, second = self.working(A, B)
        self.assertEqual(hub.cancel_card('s', 't', A), [A])
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', first['id']) == 'cancelled'))
        self.assertTrue(wait_for(lambda: self.turn_state('s', 't', second['id']) == 'running'))
        self.assertEqual((self.turns()[0]['reason'], self.store().snapshot()['pending']), ('stopped', []))
        hub.cancel_card('s', 't')

    def test_cancel_of_another_card_does_not_stop_the_working_one(self):
        hub = self.hub_with_pins('long_perm')
        first = self.working(A, B)[0]
        self.assertEqual(hub.cancel_card('s', 't', C), [])
        self.assertEqual(hub.cancel_card('s', 't', B), [B])
        self.assertEqual(self.turn_state('s', 't', first['id']), 'running')
        self.assertEqual(self.chat_of('s', 't').state, 'waiting')
        hub.cancel_card('s', 't')

    def test_a_working_chat_turn_is_not_stopped_by_cancel_all(self):
        hub = self.hub_with_pins('long_perm')
        t = self.running('s', 't', 'words')
        hub.send_cards('s', 't', [A, B])
        self.assertEqual(hub.cancel_card('s', 't'), [A, B])
        self.assertEqual((self.turn_state('s', 't', t['id']), hub.busy()), ('running', 1))
        hub.cancel('s', 't')

    def test_cancel_all_stops_the_working_card_and_empties_the_queue(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A, B, C)
        self.assertEqual(hub.cancel_card('s', 't'), [B, C, A])
        self.assertTrue(self.all_over())
        self.assertEqual(self.states(), [(A, 'cancelled')])

    def test_a_card_stopped_while_it_is_still_starting_is_never_sent(self):
        hub = self.hub_with_pins(log=True)
        gate = threading.Event()
        real = hub._open
        with mock.patch.object(hub, '_open', lambda e: (gate.wait(5), real(e))):
            turn = hub.send_cards('s', 't', [A])['turns'][0]
            self.assertTrue(wait_for(lambda: hub._running.get(('s', 't')) == turn['id']))
            self.assertEqual(self.turn_state('s', 't', turn['id']), 'queued')
            self.assertEqual(hub.cancel_card('s', 't', A), [A])
            self.assertEqual(self.states(), [(A, 'queued')], 'хід, що стартує, зі сховища не викидають: його скасовує «Стоп»')
            gate.set()
            self.assertTrue(self.all_over())
        self.assertEqual(self.turn_state('s', 't', turn['id']), 'cancelled')
        self.assertEqual([m for m in self.log_lines() if m['kind'] == 'user'], [])

    def test_junk_key_is_refused(self):
        hub = self.hub_with_pins()
        self.refused(lambda: hub.cancel_card('s', 't', 'c-1'), 'bad-card')

    def test_the_cross_of_the_chat_queue_row_leaves_queued_cards_to_run(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A, B)
        self.assertIsNone(hub.cancel_queue('s', 't'))
        self.assertEqual((self.states(), hub.busy()), ([(A, 'running'), (B, 'queued')], 2))
        hub.cancel_card('s', 't')

    def test_stop_and_update_empties_the_cards_too(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A, B, C)
        self.assertEqual(hub.stop_all(), [], 'у картки нема тексту, який треба вернути')
        self.assertTrue(self.all_over())
        self.assertEqual(self.states(), [(A, 'cancelled')])

    def test_removing_the_task_empties_the_cards(self):
        hub = self.hub_with_pins('long_perm')
        self.working(A, B)
        self.assertTrue(hub.stop_task('s', 't'))
        self.assertEqual(self.states(), [(A, 'cancelled')])


if __name__ == '__main__':
    unittest.main()
