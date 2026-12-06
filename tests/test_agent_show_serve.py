"""Маршрути плану Б на канвасі: `POST/GET /api/agent-show` і `GET /api/agent-state?format=json`. Сервер у процесі, тимчасові HOME
і DEAI_HOME (фікстура `test_spaces_serve`)."""
import http.client
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_spaces_serve as base  # noqa: E402

serve = base.serve
import agent_show  # noqa: E402  (`app/` уже в sys.path через `serve`)
import agent_state  # noqa: E402
import view_state  # noqa: E402

FOREIGN = {'Origin': 'http://evil.example'}


class Case(base.Fixture):
    def setUp(self):
        super().setUp()
        for p in (mock.patch.object(serve, 'VIEWS', view_state.ViewStore()), mock.patch.object(serve, 'SHOWS', agent_show.ShowStore()),
                  mock.patch.object(serve, 'TEAM', agent_state.TeamCache(serve._team_waiting, lambda fn: fn()))):
            p.start()
            self.addCleanup(p.stop)

    def show(self, **kw):
        return self.post('/api/agent-show', dict({'space': self.p_id, 'task': 'x', 'it': 'it1'}, **kw))


class Show(Case):
    def test_queued_then_read_by_the_tab(self):
        self.assertEqual(self.show(page='main', selector='h1'), (200, {'ok': True, 'queued': True, 'designer': 'not looking'}))
        st, d = self.jget(f'/api/agent-show?space={self.p_id}')
        self.assertEqual(st, 200)
        self.assertEqual({k: d['show'][k] for k in ('task', 'it', 'page', 'selector')},
                         {'task': 'x', 'it': 'it1', 'page': 'main', 'selector': 'h1'})
        self.assertIsInstance(d['show']['id'], int)
        self.assertEqual(self.jget(f'/api/agent-show?space={self.e_id}')[1], {'ok': True, 'show': None})
        self.assertEqual(self.jget('/api/agent-show')[1], {'ok': True, 'show': None})

    def test_new_one_replaces_the_old(self):
        self.show()
        first = self.jget(f'/api/agent-show?space={self.p_id}')[1]['show']['id']
        self.show(selector='main')
        got = self.jget(f'/api/agent-show?space={self.p_id}')[1]['show']
        self.assertGreater(got['id'], first)
        self.assertEqual(got['selector'], 'main')

    def test_designer_looking(self):
        self.post_raw('/api/view-state', {'tab': 'tab_0123456789', 'space': self.p_id, 'task': 'x', 'it': 'it1', 'page': None,
                                          'mode': 'layout', 'visible': True})
        self.assertEqual(self.show()[1]['designer'], 'looking')
        self.post_raw('/api/view-state', {'tab': 'tab_0123456789', 'space': self.e_id, 'task': None, 'it': None, 'page': None,
                                          'mode': 'home', 'visible': True})
        self.assertEqual(self.show()[1]['designer'], 'not looking')

    def test_refusals(self):
        for kw, status, code in (({'space': 'nope'}, 404, 'unknown-space'), ({'space': None}, 404, 'unknown-space'),
                                 ({'task': 'nope'}, 404, 'unknown-task'), ({'it': 'it9'}, 404, 'iteration-not-found'),
                                 ({'it': '../it1'}, 400, 'bad-show'), ({'selector': 'a\nb'}, 400, 'bad-show')):
            with self.subTest(kw=kw):
                st, d = self.show(**kw)
                self.assertEqual(st, status)
                self.assertEqual(d.get('code') or d.get('error'), code)
        self.assertEqual(self.show(selector='x' * 301)[1]['field'], 'selector')
        self.assertIsNone(self.jget(f'/api/agent-show?space={self.p_id}')[1]['show'])

    def test_body_cap(self):
        st, text = self.post_raw('/api/agent-show', {'space': self.p_id, 'task': 'x', 'it': 'it1', 'pad': 'x' * serve.AGENT_SHOW_BODY_MAX})
        self.assertEqual((st, json.loads(text)['error']), (413, 'agent-show body is too large'))

    def test_negative_length_is_refused(self):
        # Ревʼю плану Б (як у плані А): `rfile.read(-1)` чекав би, доки клієнт закриє зʼєднання, — потік обробника висів би.
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        try:
            conn.putrequest('POST', '/api/agent-show')
            conn.putheader('Content-Type', 'application/json')
            conn.putheader('Content-Length', '-1')
            conn.endheaders()
            self.assertEqual(conn.getresponse().status, 400)
        finally:
            conn.close()

    def test_foreign_pages(self):
        self.assertEqual(self.post('/api/agent-show', {'space': self.p_id, 'task': 'x', 'it': 'it1'}, headers=FOREIGN)[0], 403)
        self.assertEqual(self.get(f'/api/agent-show?space={self.p_id}', headers=FOREIGN)[0], 403)
        self.assertEqual(self.get(f'/api/agent-show?space={self.p_id}', headers={'Sec-Fetch-Site': 'cross-site'})[0], 403)


class StateJson(Case):
    def test_lines_and_data(self):
        self.get(f'/api/agent-state?space={self.p_id}')         # командні піни: перший запит лише запускає перевірку
        st, d = self.jget(f'/api/agent-state?space={self.p_id}&format=json')
        self.assertEqual(st, 200)
        self.assertEqual(d['lines'], self.get(f'/api/agent-state?space={self.p_id}')[1].rstrip('\n'))
        self.assertEqual(d['space'], {'id': self.p_id, 'name': 'P'})
        self.assertEqual(d['task'], {'id': 'x', 'title': 'Ікс'})
        self.assertEqual(d['designer'], 'the canvas is not open')
        self.assertRegex(d['guide']['mark'], r'^[0-9a-f]{8}$')
        self.assertEqual(set(d), {'ok', 'lines', 'space', 'version', 'task', 'designer', 'open', 'waiting', 'guide'})


if __name__ == '__main__':
    unittest.main()
