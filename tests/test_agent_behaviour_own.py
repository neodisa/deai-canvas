"""Упізнавання власного агента по HTTP (A5, спека A3a): справжній процес-онук фальшивого `claude` б'є по `/api/autosync` і по маршруту удару хука, як хук Claude Code
всередині агента канваса. Сервер — у процесі тесту."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import own_agent  # noqa: E402
import serve  # noqa: E402
import test_agent_behaviour_http as bh  # noqa: E402  (модуль, не клас: його тести тут не збираються вдруге)
import test_agent_http as ht  # noqa: E402
import scenarios  # noqa: E402  (теку `tests/fixtures/claude` у `sys.path` ставить `test_agent_http`)

setUpModule, tearDownModule = ht.setUpModule, ht.tearDownModule

#: Упізнавання працює через `lsof` і `ps` (macOS, Linux): без них воно мовчки вимкнено, і тести зі справжнім онуком не мають що перевіряти.
def _has(name):
    return any(os.path.isfile(c) and os.access(c, os.X_OK) for c in own_agent._BIN[name])       # ті самі фіксовані місця, що й у модулі: `which` дав би інакший висновок


NEEDS_LSOF = unittest.skipUnless(_has('lsof') and _has('ps') and not sys.platform.startswith('win'), 'needs lsof and ps')


class OwnAgent(bh.Machine):
    """Справжній онук фальшивого `claude` (через `sh`) викликає канвас, як хук Claude Code."""

    def setUp(self):
        super().setUp()
        serve.CLAUDE_BEATS.clear()
        self.addCleanup(serve.CLAUDE_BEATS.clear)
        d = tempfile.mkdtemp(prefix='beh-own-')
        self.addCleanup(shutil.rmtree, d, True)
        self.dir, self.log = d, os.path.join(d, 'fake.log')
        self.patches, self.order, self.seen = self.push_world()

    def hooks_turn(self):
        sc = scenarios.write_scenario(self.dir, scenarios.hook_calls(self.sid))
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = json.dumps(scenarios.seam_argv(sc, self.log))
        self._drop_hub()
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(ht.wait_for(self.last, 20))
        with open(self.log, encoding='utf-8') as f:
            rows = [json.loads(x) for x in f if x.strip()]
        return {r['msg']['tag']: r['msg'] for r in rows if r['kind'] == 'http'}

    def hook_beats(self):
        return [b for b in serve.CLAUDE_BEATS.values() if b.get('source') == 'hook']

    @NEEDS_LSOF
    def test_an_autosync_from_the_agents_hook_is_not_applied_to_the_screen_task_while_the_turn_runs(self):
        got = self.hooks_turn()
        self.assertEqual(got['autosync']['status'], 200)
        body = json.loads(got['autosync']['body'])
        self.assertEqual((body['reason'], body['changed']), ('own-agent', False))
        self.assertEqual(self.order, ['ai', 'push'], 'рівно один синк — кінцевий синк ходу; сам хук нічого не синкав')

    @NEEDS_LSOF
    def test_a_hook_beat_from_the_agent_is_not_an_external_agent(self):
        got = self.hooks_turn()
        self.assertEqual(got['beat']['status'], 200)
        self.assertEqual(self.hook_beats(), [])
        self.assertFalse(serve._AGENT.host.external_working(self.sid, 'a'))

    def test_the_same_calls_from_outside_are_handled_as_before(self):
        self.call('POST', '/api/agent-state/claude/prompt/' + self.sid, {'session_id': 'outside'}, {})
        self.assertEqual(len(self.hook_beats()), 1)
        st, body = self.call('POST', '/api/autosync', {}, {})
        self.assertEqual(st, 200)
        self.assertNotEqual(body.get('reason'), 'own-agent')
        self.assertEqual(self.order, ['ai', 'push'])

    @NEEDS_LSOF
    def test_when_recognition_fails_today_behaviour_stays(self):
        with mock.patch.object(own_agent, 'identify', return_value=None) as ident:
            got = self.hooks_turn()
        self.assertGreaterEqual(ident.call_count, 2, 'упізнавання справді було спробуване для обох викликів')
        self.assertNotEqual(json.loads(got['autosync']['body']).get('reason'), 'own-agent')
        self.assertEqual(len(self.hook_beats()), 1)

    @NEEDS_LSOF
    def test_a_crashing_recognition_is_not_recognised_and_never_breaks_the_request(self):
        with mock.patch.object(own_agent, 'identify', side_effect=RuntimeError('x')) as ident:
            got = self.hooks_turn()
        self.assertGreaterEqual(ident.call_count, 2, 'збій справді стався для обох викликів і був проковтнутий')
        self.assertEqual((got['autosync']['status'], got['beat']['status']), (200, 200))
        self.assertEqual(len(self.hook_beats()), 1)

    def test_a_call_that_names_its_task_is_never_redirected_even_from_the_own_agent(self):
        """Інструмент `sync` MCP-сервера шле `X-Canvas-Task`: це свідомий виклик ЦІЄЇ задачі, і він синкає її негайно, як і раніше (I2 рев'ю)."""
        serve._agent(self.port)
        own = {'space': self.sid, 'task': 'agent-task', 'running': True}
        with mock.patch.object(own_agent, 'identify', return_value=own) as ident, \
                mock.patch.object(serve.Handler, '_own_autosync', side_effect=AssertionError('redirected')) as redirect:
            for path, headers in (('/api/autosync', {'X-Canvas-Task': 'a'}), ('/t/a/api/autosync', {})):
                self.order.clear()
                st, body = self.call('POST', path, {}, headers)
                self.assertEqual(st, 200, path)
                self.assertNotEqual(body.get('reason'), 'own-agent', path)
                self.assertEqual(self.order, ['ai', 'push'], 'названу задачу синковано справді (справжній `_autosync_task`/`autosync` з підмінами), %s' % path)
        redirect.assert_not_called()
        ident.assert_not_called()

    def test_a_call_without_a_named_task_from_the_own_agent_is_redirected(self):
        serve._agent(self.port)
        own = {'space': self.sid, 'task': 'agent-task', 'running': True}
        with mock.patch.object(own_agent, 'identify', return_value=own) as ident:
            st, body = self.call('POST', '/api/autosync', {}, {})
        self.assertEqual((st, body['reason'], body['changed']), (200, 'own-agent', False))
        self.assertEqual(ident.call_count, 1)
        self.assertEqual(self.order, [], 'на екранну задачу нічого не діяло')

    def test_an_idle_own_agent_syncs_its_own_task_not_the_screen_task(self):
        calls = []
        hub = serve._agent(self.port)
        row = {'dir': self.a_dir}
        with mock.patch.object(hub.host, 'task', return_value=row), \
                mock.patch.object(serve, '_autosync_task', side_effect=lambda tid, task, space: calls.append((tid, task, space)) or {'ok': True, 'changed': True}):
            out = serve.Handler._own_autosync(None, {'space': 'sp-x', 'task': 'agent-task', 'running': False})
        self.assertEqual(calls, [('agent-task', row, 'sp-x')])
        self.assertEqual((out['changed'], out['own']), (True, True))

    def test_an_idle_own_agent_whose_task_is_gone_gets_a_quiet_no_task(self):
        hub = serve._agent(self.port)
        with mock.patch.object(hub.host, 'task', return_value=None), mock.patch.object(serve, '_autosync_task') as sync:
            out = serve.Handler._own_autosync(None, {'space': 's', 'task': 'gone', 'running': False})
        sync.assert_not_called()
        self.assertEqual((out['reason'], out['changed']), ('no-task', False))

    def test_an_idle_own_agent_whose_sync_failed_is_told_error_not_no_task(self):
        hub = serve._agent(self.port)
        with mock.patch.object(hub.host, 'task', return_value={'dir': self.a_dir}), mock.patch.object(serve, '_autosync_task', return_value=None) as sync:
            out = serve.Handler._own_autosync(None, {'space': 's', 'task': 't', 'running': False})
        sync.assert_called_once()
        self.assertEqual((out['reason'], out['changed'], out['ok'], out['own']), ('error', False, True, True), 'задача є, а синк не вдався: це не «задачі немає»')

    def test_a_running_own_agent_is_skipped_because_the_turn_end_sync_covers_it(self):
        with mock.patch.object(serve, '_autosync_task') as sync:
            out = serve.Handler._own_autosync(None, {'space': 's', 'task': 't', 'running': True})
        sync.assert_not_called()
        self.assertEqual((out['reason'], out['changed']), ('own-agent', False))

    def test_the_map_is_asked_from_the_hub_for_every_request_and_never_kept(self):
        hub = serve._agent(self.port)
        maps = [{}, {7: {'space': 's', 'task': 't', 'running': False}}]
        seen = []
        h = mock.Mock(client_address=('127.0.0.1', 5), server=mock.Mock(server_address=('127.0.0.1', 4317)))
        with mock.patch.object(hub, 'own_agents', side_effect=maps), mock.patch.object(own_agent, 'identify', side_effect=lambda peer, port, own: seen.append(own)):
            serve.Handler._own_agent(h)
            serve.Handler._own_agent(h)
        self.assertEqual(seen, maps)

    def test_without_a_node_there_is_nobody_to_recognise(self):
        self._drop_hub()
        self.assertIsNone(serve.Handler._own_agent(mock.Mock(client_address=('127.0.0.1', 1), server=mock.Mock(server_address=('127.0.0.1', 1)))))


if __name__ == '__main__':
    unittest.main()
