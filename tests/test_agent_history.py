"""Історія розмов (C1): рядок чату каже, чи він зайнятий; хід у черзі лишається у своєму чаті; зміна налаштування не ховає журнал і не «молодить» розмову."""
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_routes  # noqa: E402
import agent_store  # noqa: E402
import test_agent_hub as th  # noqa: E402


class Dates(unittest.TestCase):
    def test_only_a_message_or_an_answer_moves_a_conversation_up(self):
        with tempfile.TemporaryDirectory(prefix='hist-') as home:
            t = iter(range(100, 200))
            ix = agent_store.ChatIndex(home, clock=lambda: next(t))
            row = ix.create('s', 't', 'claude', mode='plan')
            born = row['updatedAt']
            for quiet in ({'mode': 'acceptEdits'}, {'model': 'sonnet'}, {'effort': 'high'}, {'sessionId': 'sess-1'}, {'always': ['Read']}):
                self.assertEqual(ix.update(row['id'], **quiet)['updatedAt'], born, quiet)
            said = ix.update(row['id'], title='hello')['updatedAt']
            self.assertGreater(said, born)
            self.assertGreater(ix.update(row['id'], preview='answer')['updatedAt'], said)


class Rows(th.Base):
    def test_a_row_says_whether_its_conversation_is_running_or_queued(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        first = hub.current_chat('s', 't')
        second = hub.new_chat('s', 't')['id']
        idle = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'two', second)
        busy = {r['id']: r['busy'] for r in hub.chats('s', 't')}
        self.assertEqual(busy, {first: 'running', second: 'queued', idle: None})
        hub.cancel_queue('s', 't')
        hub.cancel('s', 't')

    def test_a_queued_turn_stays_with_the_conversation_that_wrote_it(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        first = hub.current_chat('s', 't')
        other = hub.new_chat('s', 't')['id']
        mine = hub.send('s', 't', 'TEXT-A', first)
        theirs = hub.send('s', 't', 'TEXT-B', other)
        self.assertNotEqual(mine['id'], theirs['id'])
        self.assertEqual([q['chat'] for q in hub._queue], [first, other])
        turns = {t['id']: t for t in hub.store(self.host.task_dir('s', 't')).snapshot()['turns']}
        self.assertEqual((turns[mine['id']]['chat'], turns[mine['id']]['text']), (first, 'TEXT-A'))
        self.assertEqual((turns[theirs['id']]['chat'], turns[theirs['id']]['text']), (other, 'TEXT-B'))
        again = hub.send('s', 't', 'MORE-B', other)
        self.assertEqual(again['id'], theirs['id'])                      # свій хід у черзі доповнюється, як і раніше
        hub.cancel_queue('s', 't')
        hub.cancel_queue('s', 't')
        hub.cancel('s', 't')


class Others(th.Base):
    """Хід ішов у першій розмові, ще дві поставили по одному в чергу."""

    def three(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        a = hub.current_chat('s', 't')
        b = hub.new_chat('s', 't')['id']
        c = hub.new_chat('s', 't')['id']
        turns = [hub.send('s', 't', 'TEXT-B', b)['id'], hub.send('s', 't', 'TEXT-C', c)['id']]
        return hub, a, b, c, turns

    def states(self, hub):
        return {t['text']: t['state'] for t in hub.store(self.host.task_dir('s', 't')).snapshot()['turns']}

    def test_deleting_the_task_starts_no_queued_turn_of_another_conversation(self):
        hub, a, b, c, _ = self.three()
        self.assertTrue(hub.stop_task('s', 't', wait_s=10.0))
        self.assertEqual((hub._queue, dict(hub._running)), ([], {}))
        self.assertEqual(sorted(self.states(hub)), ['one'])                # обидва ходи черги зняті, а не запущені
        for chat in (b, c):
            self.assertIsNone(hub._entries[chat].chat and hub._entries[chat].turn_id)

    def test_the_cross_of_one_conversation_takes_only_its_own_queued_turn(self):
        hub, a, b, c, turns = self.three()
        self.assertEqual(hub.cancel_queue('s', 't', b)['text'], 'TEXT-B')   # не останній у черзі
        self.assertEqual([(q['chat'], q['turn']) for q in hub._queue], [(c, turns[1])])
        self.assertIsNone(hub.cancel_queue('s', 't', a))                    # в цієї розмови в черзі нічого: чужі рядки лишаються
        self.assertEqual([q['chat'] for q in hub._queue], [c])
        hub.cancel_queue('s', 't')
        hub.cancel('s', 't')


class Route(th.Base):
    three = Others.three

    def test_the_queue_route_cancels_for_the_named_conversation(self):
        hub, a, b, c, turns = self.three()
        ar = agent_routes
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'queue', {'cancel': True, 'chat': 7})[0], 400)
        self.assertEqual(len(hub._queue), 2)
        status, body = ar.post(hub, hub.runtime, 's', 't', 'queue', {'cancel': True, 'chat': b})
        self.assertEqual((status, body['back']['text']), (200, 'TEXT-B'))
        self.assertEqual([q['chat'] for q in hub._queue], [c])
        hub.cancel_queue('s', 't')
        hub.cancel('s', 't')


class Forget(th.Base):
    def two(self):
        hub = self.make('turn_text')
        keep = hub.send('s', 't', 'KEEP ME')
        self.assertTrue(self.finished('s', 't', keep['id']))
        gone = hub.new_chat('s', 't')['id']
        turn = hub.send('s', 't', 'SECRET TEXT', gone, context=[{'page': 'index.html', 'selector': '#pay', 'label': 'SECRET LABEL', 'html': '<b>SECRET HTML</b>'}])
        self.assertTrue(self.finished('s', 't', turn['id']))
        return hub, gone, turn['id']

    def test_deleting_a_conversation_takes_its_texts_out_of_the_batch_file(self):
        hub, gone, tid = self.two()
        store = hub.store(self.host.task_dir('s', 't'))
        hub.delete_chat('s', 't', gone)
        with open(store.path, encoding='utf-8') as f:
            raw = f.read()
        self.assertNotIn('SECRET', raw)
        self.assertIn('KEEP ME', raw)                                       # чужої розмови не чіпаємо
        turn = next(t for t in store.snapshot()['turns'] if t['id'] == tid)
        self.assertEqual((turn['text'], turn['state'], turn['results']), ('', 'done', {}))

    def test_a_failed_scrub_keeps_the_conversation_and_lets_it_be_deleted_later(self):
        hub, gone, _ = self.two()
        real = th.agent_hub.agent_batch.BatchStore.forget_chat

        def broken(store, chat):
            raise OSError('disk')
        th.agent_hub.agent_batch.BatchStore.forget_chat = broken
        self.addCleanup(setattr, th.agent_hub.agent_batch.BatchStore, 'forget_chat', real)
        with self.assertRaises(OSError):
            hub.delete_chat('s', 't', gone)
        self.assertIn(gone, [r['id'] for r in hub.chats('s', 't')])
        again = hub.send('s', 't', 'still here', gone)                      # невдале видалення не лишає розмову «видаляється»: хід їй призначається
        self.assertTrue(self.finished('s', 't', again['id']))
        states = {t['id']: t['state'] for t in hub.store(self.host.task_dir('s', 't')).snapshot()['turns']}
        self.assertEqual(states[again['id']], 'done')                       # а не знятий як хід чату, що видаляється
        th.agent_hub.agent_batch.BatchStore.forget_chat = real
        hub.delete_chat('s', 't', gone)
        self.assertNotIn(gone, [r['id'] for r in hub.chats('s', 't')])


class Scrub(unittest.TestCase):
    def test_the_words_after_a_command_go_and_its_name_stays(self):
        with tempfile.TemporaryDirectory(prefix='scrub-') as task:
            store = th.agent_hub.agent_batch.BatchStore(task)
            store.queue('a-one', '/compact SECRET')
            store.forget_chat('a-one')
            with open(store.path, encoding='utf-8') as fh:
                raw = fh.read()
            self.assertNotIn('SECRET', raw)
            self.assertEqual(store.snapshot()['turns'][0].get('command'), 'compact')      # назва, а не слова дизайнера: за нею хід не стає «останньою пачкою»


class Last(th.Base):
    def test_deleting_a_shrunk_conversation_keeps_the_results_of_the_last_batch(self):
        hub = self.make('turn_text')
        sent = hub.send('s', 't', 'KEEP ME')
        self.assertTrue(self.finished('s', 't', sent['id']))
        gone = hub.new_chat('s', 't')['id']
        shrink = hub.send('s', 't', '/compact', gone)
        self.assertTrue(self.finished('s', 't', shrink['id']))
        before = hub.batch_view('s', 't')['last']
        self.assertEqual(before['id'], sent['id'])
        hub.delete_chat('s', 't', gone)
        self.assertEqual(hub.batch_view('s', 't')['last'], before)


class Reload(th.Base):
    def test_a_setting_changed_before_opening_does_not_hide_the_history(self):
        hub = self.make('turn_text')
        turn = hub.send('s', 't', 'remember me')
        self.assertTrue(self.finished('s', 't', turn['id']))
        cid = hub.current_chat('s', 't')
        hub.shutdown()
        again = th.agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                                 defaults=agent_store.Defaults(self.home), tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.hub = again
        self.addCleanup(again.shutdown)
        again.config('s', 't', cid, 'mode', 'plan')
        kinds = [ev['type'] for ev in again._entry('s', 't', cid).ring.since(0)]
        self.assertIn('user', kinds)
        self.assertLess(kinds.index('history'), kinds.index('config'))


if __name__ == '__main__':
    unittest.main()
