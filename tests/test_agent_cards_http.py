"""Маршрути карток `/api/agent/cards/*` через справжній `serve.py`."""
import json
import os
import sys
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import test_agent_http as hh  # noqa: E402
import agent_batch  # noqa: E402
import agent_hub  # noqa: E402
from test_agent_http import wait_for  # noqa: E402

setUpModule, tearDownModule = hh.setUpModule, hh.tearDownModule


class CardRoutes(hh.Http):
    def setUp(self):
        super().setUp()
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump([{'id': 'c-1', 'text': 'fix', 'status': 'open', 'replies': [], 'meta': {'seq': 1}}], f)
        self.addCleanup(os.remove, path)

    def post(self, path, body):
        return self.call('POST', f'/t/a/api/agent/{path}', body)

    def test_send_runs_one_turn_per_card(self):
        st, d = self.post('cards/send', {'cards': ['local:c-1'], 'mode': 'plan'})
        self.assertEqual((st, [t['card'] for t in d['turns']], d['skipped']), (200, ['local:c-1'], {}))
        self.assertTrue(wait_for(lambda: os.path.isfile(os.path.join(self.a_dir, '.gitignore'))))
        with open(os.path.join(self.a_dir, '.gitignore'), encoding='utf-8') as f:
            self.assertIn('.dc-agent-cards.json', f.read().split())

    def test_the_chats_answer_says_what_a_new_conversation_will_run_with(self):
        import agent_store
        d = self.call('GET', '/t/a/api/agent/chats')[1]['defaults']
        self.assertEqual(sorted(d), ['effort', 'mode', 'model'])
        with mock.patch.object(agent_store.Defaults, 'get', lambda _: {'version': 1, 'mode': 'plan', 'providers': {'claude': {'model': 'opus', 'effort': 'high'}}}):
            self.assertEqual(self.call('GET', '/t/a/api/agent/chats')[1]['defaults'], {'mode': 'plan', 'model': 'opus', 'effort': 'high'})

    def test_the_list_of_cards(self):
        st, d = self.call('GET', '/t/a/api/agent/cards')
        self.assertEqual((st, [(c['card'], c['state']) for c in d['cards']]), (200, [('local:c-1', 'open')]))
        self.assertEqual(self.call('GET', f'/t/a/api/agent/cards?rev={d["rev"]}'), (200, {'ok': True, 'rev': d['rev'], 'same': True}))
        h = {k: v for k, v in self.hdr.items() if k != 'X-Deai-UI'}
        self.assertEqual(self.call('GET', '/t/a/api/agent/cards', headers=h), (403, {'ok': False, 'error': 'ui-token'}))

    def test_the_conversation_of_a_card_is_asked_by_its_key(self):
        st, d = self.call('GET', '/t/a/api/agent/cards/chat?card=local:c-1')
        self.assertEqual((st, d['chat']), (200, None))
        self.call('POST', '/t/a/api/agent/cards/send', {'cards': ['local:c-1'], 'note': 'n'})
        st, d = self.call('GET', '/t/a/api/agent/cards/chat?card=local:c-1')
        self.assertEqual((st, d['chat']['card'], 'pending' in d['chat']), (200, 'local:c-1', True))
        self.assertEqual(self.call('GET', '/t/a/api/agent/cards/chat?card=junk')[0], 400)
        self.assertEqual(self.call('POST', '/t/a/api/agent/cards/send', {'cards': ['local:c-1', 'local:c-2'], 'note': 'n'})[0], 400)

    def test_refusals_have_their_codes(self):
        for body, code in (({'cards': ['c-1']}, (400, 'bad-card')), ({'cards': ['local:ghost']}, (404, 'no-card')),
                           ({'cards': ['local:c-1'], 'mode': 'root'}, (400, 'bad-config')), ({}, (400, 'bad-card'))):
            st, d = self.post('cards/send', body)
            self.assertEqual((st, d['error']), code, body)

    def test_cancel_wants_exactly_one_of_card_and_all(self):
        for body in ({}, {'card': 'local:c-1', 'all': True}, {'all': 'yes'}, {'card': 5}):
            st, d = self.post('cards/cancel', body)
            self.assertEqual((st, d['error']), (400, 'bad-request'), body)
        for body in ({'card': 'local:c-1'}, {'all': True}):
            st, d = self.post('cards/cancel', body)
            self.assertEqual((st, d['cancelled']), (200, []), body)

    def test_the_refusals_of_the_hand_over_have_their_codes(self):
        for code, status in (('cards-unreadable', 503), ('cards-unwritable', 503), ('pins-unreadable', 503), ('way-changed', 409)):
            with mock.patch.object(agent_hub.Hub, 'send_cards', side_effect=agent_hub.HubError(code)):
                st, d = self.post('cards/send', {'cards': ['local:c-1']})
            self.assertEqual((st, d['error']), (status, code))

    def test_the_chat_add_route_skips_what_an_outside_agent_holds(self):
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        with open(path, encoding='utf-8') as f:
            pins = json.load(f)
        for name in ('.dc-agent-cards.json', '.dc-agent-batch.json'):
            self.addCleanup(lambda p=os.path.join(self.a_dir, name): os.path.exists(p) and os.remove(p))
        agent_batch.BatchStore(self.a_dir).take(['c-1'], {'who': 'x', 'pid': os.getpid(), 'pstart': ''}, pins)
        self.assertEqual(self.post('batch', {'add': ['c-1']}), (200, {'ok': True, 'pending': []}))
        pins[0]['replies'] = [{'text': 'q?', 'agent': True}]
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(pins, f)
        self.assertEqual(self.post('batch', {'add': ['c-1']}), (200, {'ok': True, 'pending': ['c-1']}), 'спитав — картка знову дизайнерова')

    def test_the_card_routes_want_the_ui_token(self):
        h = {k: v for k, v in self.hdr.items() if k != 'X-Deai-UI'}
        for path in ('cards/send', 'cards/cancel'):
            self.assertEqual(self.call('POST', f'/t/a/api/agent/{path}', {}, h), (403, {'ok': False, 'error': 'ui-token'}), path)


class LongNote(hh.Http):
    def setUp(self):
        super().setUp()
        path = os.path.join(self.a_dir, '.dc-local-comments.json')
        with open(path, 'w', encoding='utf-8') as f:
            json.dump([{'id': 'c-1', 'text': 'fix', 'status': 'open', 'replies': [], 'meta': {'seq': 1}}], f)
        self.addCleanup(os.remove, path)

    def test_a_note_over_the_limit_is_refused_and_not_cut(self):
        st, d = self.call('POST', '/t/a/api/agent/cards/send', {'cards': ['local:c-1'], 'note': 'n' * (agent_batch.USER_TEXT_MAX + 1)})
        self.assertEqual((st, d['error']), (400, 'note-too-long'))


class TeamAgainRoute(hh.Http):
    def test_the_route_that_reads_the_team_again(self):
        with mock.patch.object(agent_hub.Hub, 'reread_team', return_value={'reading': True}) as again:
            st, d = self.call('POST', '/t/a/api/agent/cards/team-again', {})
        self.assertEqual((st, d['reading'], again.call_count), (200, True, 1))


class AlwaysRoutes(hh.Http):
    def test_the_routes_that_take_always_back(self):
        st, d = self.call('POST', '/t/a/api/agent/cards/forget-always', {})
        self.assertEqual((st, d['cleared']), (200, {'tools': [], 'commands': 0}))
        with mock.patch.object(agent_hub.Hub, 'config', return_value=False) as config:
            self.call('POST', '/t/a/api/agent/config', {'chat': 'a-1', 'configId': 'always', 'value': []})
            self.call('POST', '/t/a/api/agent/config', {'chat': 'a-1', 'configId': 'mode', 'value': ['x']})
        self.assertEqual([c.args[3:] for c in config.call_args_list], [('always', []), ('mode', '')])


if __name__ == '__main__':
    unittest.main()
