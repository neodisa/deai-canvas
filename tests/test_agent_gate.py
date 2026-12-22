"""Ревʼю C1, R-1 і R-5 на сервері: номери запитів не повторюються між розмовами одного запуску, а «Стоп» називає розмову."""
import json
import os
import sys
import threading
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_batch  # noqa: E402
import agent_bridge  # noqa: E402
import agent_hub  # noqa: E402
import agent_routes  # noqa: E402
import test_agent_hub as th  # noqa: E402


class Ids(unittest.TestCase):
    def test_two_conversations_never_get_the_same_request_id(self):
        one, two = agent_bridge.Waits(), agent_bridge.Waits()
        ids = [w.open('permission', {}, {}).key for w in (one, two, one, two)]
        self.assertEqual(len(set(ids)), 4, ids)
        self.assertFalse(two.answer(ids[0], {}), 'чужий номер — «нема такого запиту», а не чужа команда')
        self.assertTrue(one.answer(ids[0], {}))


class Leaving(th.Base):
    def test_a_message_sent_while_the_conversation_is_being_deleted_is_refused_and_leaves_no_text(self):
        hub = self.make('turn_text')
        keep = hub.new_chat('s', 't')['id']
        gone = hub.new_chat('s', 't')['id']
        store = hub.store(self.host.task_dir('s', 't'))
        real, entered, release = agent_batch.BatchStore.forget_chat, threading.Event(), threading.Event()

        def slow(batch, chat):
            entered.set()
            release.wait(8)
            real(batch, chat)
        patch = mock.patch.object(agent_batch.BatchStore, 'forget_chat', slow)
        patch.start()
        self.addCleanup(patch.stop)
        worker = threading.Thread(target=hub.delete_chat, args=('s', 't', gone))
        worker.start()
        self.assertTrue(entered.wait(8))
        with self.assertRaises(agent_hub.HubError) as refused:
            hub.send('s', 't', 'SECRET TEXT', gone)
        release.set()
        worker.join(8)
        self.assertEqual(refused.exception.code, 'no-chat')
        self.assertNotIn('SECRET', json.dumps(store.snapshot()))
        self.assertEqual(hub._queue, [])
        turn = hub.send('s', 't', 'hello', keep)                        # інші розмови приймають, як і раніше
        self.assertTrue(self.finished('s', 't', turn['id']))

    def test_a_turn_that_is_assigned_but_not_started_makes_its_conversation_busy(self):
        hub = self.make('turn_text')
        a = hub.new_chat('s', 't')['id']
        held = []
        hub._spawn = lambda target, args, name: held.append((target, args))
        turn = hub.send('s', 't', 'go', a)
        self.assertEqual({r['id']: r['busy'] for r in hub.chats('s', 't')}[a], 'running')
        del hub._spawn
        for target, args in held:
            target(*args)
        self.assertTrue(self.finished('s', 't', turn['id']))


class Stop(th.Base):
    def running_in_first(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        return hub, hub.current_chat('s', 't'), hub.new_chat('s', 't')['id']

    def test_a_stop_for_a_conversation_that_does_not_run_stops_nothing(self):
        hub, first, other = self.running_in_first()
        self.assertFalse(hub.cancel('s', 't', other))
        self.assertEqual(hub.busy(), 1)
        self.assertEqual(agent_routes.post(hub, hub.runtime, 's', 't', 'cancel', {'chat': other}), (200, {'cancelled': False}))
        self.assertEqual(hub.busy(), 1)
        self.assertEqual(agent_routes.post(hub, hub.runtime, 's', 't', 'cancel', {'chat': first}), (200, {'cancelled': True}))
        self.assertTrue(th.wait_for(lambda: hub.busy() == 0))

    def test_a_stop_without_a_conversation_still_stops_the_task(self):
        hub, _first, _other = self.running_in_first()
        self.assertTrue(hub.cancel('s', 't'))
        self.assertTrue(th.wait_for(lambda: hub.busy() == 0))


if __name__ == '__main__':
    unittest.main()
