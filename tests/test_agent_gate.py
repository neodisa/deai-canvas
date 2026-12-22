"""Ревʼю C1, R-1 і R-5 на сервері: номери запитів не повторюються між розмовами одного запуску, а «Стоп» називає розмову."""
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_bridge  # noqa: E402
import agent_routes  # noqa: E402
import test_agent_hub as th  # noqa: E402


class Ids(unittest.TestCase):
    def test_two_conversations_never_get_the_same_request_id(self):
        one, two = agent_bridge.Waits(), agent_bridge.Waits()
        ids = [w.open('permission', {}, {}).key for w in (one, two, one, two)]
        self.assertEqual(len(set(ids)), 4, ids)
        self.assertFalse(two.answer(ids[0], {}), 'чужий номер — «нема такого запиту», а не чужа команда')
        self.assertTrue(one.answer(ids[0], {}))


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
