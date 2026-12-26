"""Маршрути агента (`app/agent_routes.py`): охоронець токена, розбір тіла, коди помилок, SSE-генератор."""
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
sys.path.insert(0, HERE)
import agent_batch  # noqa: E402
import agent_bridge  # noqa: E402
import agent_policy  # noqa: E402
import agent_events  # noqa: E402
import agent_hub  # noqa: E402
import agent_routes as ar  # noqa: E402
from test_agent_hub import Base, wait_for  # noqa: E402

TOKEN = 'tok-123'
PORT = 8765
GOOD = {'Origin': 'http://localhost:8765', 'Sec-Fetch-Site': 'same-origin', 'X-Deai-UI': TOKEN}


class Guard(unittest.TestCase):
    def guard(self, headers, **kw):
        return ar.guard(headers, TOKEN, PORT, **kw)

    def test_all_three_pass(self):
        self.assertEqual(self.guard(GOOD), (True, None))

    def test_foreign_origin_refused(self):
        self.assertEqual(self.guard(dict(GOOD, Origin='https://evil.example')), (False, 'foreign-origin'))

    def test_a_local_origin_of_another_port_or_scheme_is_refused(self):
        for origin in ('http://localhost:9999', 'https://localhost:8765', 'http://localhost', 'http://localhost.evil.example:8765', 'ftp://127.0.0.1:8765'):
            self.assertEqual(self.guard(dict(GOOD, Origin=origin)), (False, 'foreign-origin'), origin)
        for origin in ('http://127.0.0.1:8765', 'http://[::1]:8765', 'http://LOCALHOST:8765'):
            self.assertEqual(self.guard(dict(GOOD, Origin=origin)), (True, None), origin)

    def test_missing_origin_and_foreign_referer_refused(self):
        h = {k: v for k, v in GOOD.items() if k != 'Origin'}
        self.assertEqual(self.guard(dict(h, Referer='https://evil.example/x')), (False, 'foreign-origin'))
        self.assertEqual(self.guard(dict(h, Referer='http://127.0.0.1:9/app/')), (False, 'foreign-origin'))
        self.assertEqual(self.guard(h), (False, 'foreign-origin'), 'ні Origin, ні Referer — відмова (curl з агента)')
        self.assertEqual(self.guard(dict(h, Referer='http://127.0.0.1:8765/app/')), (True, None))

    def test_cross_site_fetch_refused(self):
        self.assertEqual(self.guard(dict(GOOD, **{'Sec-Fetch-Site': 'cross-site'})), (False, 'foreign-origin'))

    def test_missing_fetch_site_refused(self):
        h = {k: v for k, v in GOOD.items() if k != 'Sec-Fetch-Site'}
        self.assertEqual(self.guard(h), (False, 'foreign-origin'))

    def test_missing_or_wrong_token_refused(self):
        self.assertEqual(self.guard({k: v for k, v in GOOD.items() if k != 'X-Deai-UI'}), (False, 'ui-token'))
        self.assertEqual(self.guard(dict(GOOD, **{'X-Deai-UI': 'nope'})), (False, 'ui-token'))

    def test_a_non_ascii_token_is_refused_not_a_crash(self):
        self.assertEqual(self.guard(dict(GOOD, **{'X-Deai-UI': 'токен-ключ'})), (False, 'ui-token'))
        h = {'Origin': 'http://localhost:8765', 'Sec-Fetch-Site': 'same-origin'}
        self.assertEqual(self.guard(h, stream=True, query_token='токен\ud800'), (False, 'ui-token'))

    def test_stream_takes_token_from_query_not_header(self):
        h = {'Origin': 'http://localhost:8765', 'Sec-Fetch-Site': 'same-origin'}
        self.assertEqual(self.guard(h, stream=True, query_token=TOKEN), (True, None))
        self.assertEqual(self.guard(dict(h, **{'X-Deai-UI': TOKEN}), stream=True, query_token=None), (False, 'ui-token'))

    def test_a_stream_without_an_origin_header_still_needs_the_fetch_site(self):
        self.assertEqual(self.guard({'Sec-Fetch-Site': 'cross-site'}, stream=True, query_token=TOKEN), (False, 'foreign-origin'))

    def test_tokens_are_random_and_thirty_two_bytes(self):
        self.assertNotEqual(ar.new_token(), ar.new_token())
        self.assertGreaterEqual(len(ar.new_token()), 43)                     # 32 байти у base64 без доповнення

    def test_local_origin_is_strict_about_empty_values(self):
        self.assertFalse(ar.local_origin('', PORT))
        self.assertFalse(ar.local_origin(None, PORT))
        self.assertFalse(ar.local_origin('http://[::1', PORT))


class Routes(Base):
    def test_unknown_path_404(self):
        hub = self.make()
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'nope', {})[0], 404)
        self.assertEqual(ar.get(hub, hub.runtime, 's', 't', 'nope')[0], 404)

    def test_send_empty_is_400_and_not_ready_is_409(self):
        hub = self.make()
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'send', {'text': ''})[0], 400)
        hub.runtime.ready = False
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'send', {'text': 'go'})[0], 409)

    def test_batch_add_remove_and_view(self):
        hub = self.make()
        st, d = ar.post(hub, hub.runtime, 's', 't', 'batch', {'add': ['c-1', 'c-2']})
        self.assertEqual((st, d['pending']), (200, ['c-1', 'c-2']))
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'batch', {'remove': ['c-1']})[1]['pending'], ['c-2'])
        self.assertEqual(ar.get(hub, hub.runtime, 's', 't', 'batch')[1]['pending'], ['c-2'])

    def test_a_batch_body_that_is_not_a_list_of_names_is_a_400_never_a_crash(self):
        hub = self.make()
        ar.post(hub, hub.runtime, 's', 't', 'batch', {'add': ['c-1']})
        for body in ({'remove': [{}]}, {'remove': [['x']]}, {'remove': 'c-1'}, {'remove': None}, {'remove': {'c-1': 1}}, {'add': [5]}, {'add': 'c-2'}, {'add': [None]}):
            self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'batch', body), (400, {'error': 'bad-request', 'detail': ''}), body)
        self.assertEqual(ar.get(hub, hub.runtime, 's', 't', 'batch')[1]['pending'], ['c-1'], 'відмова нічого не змінила')

    def test_a_failure_that_is_not_a_hub_error_passes_through_untouched(self):
        """Центральні відповіді `serve.py` (`SpacesError`, `NoTask`, …) знають свої коди: маршрути їх не ковтають; «500» для решти ставить `serve.py`."""
        class Boom:
            def send(self, *a):
                raise RuntimeError('x')

            def set_way(self, *a):
                raise OSError('x')

            def chats(self, *a):
                raise ValueError('x')
        with self.assertRaises(RuntimeError):
            ar.post(Boom(), None, 's', 't', 'send', {'text': 'go'})
        with self.assertRaises(OSError):
            ar.post_way(Boom(), {'space': 's', 'way': 'inside'})
        with self.assertRaises(ValueError):
            ar.get(Boom(), None, 's', 't', 'chats')

    def test_config_rejects_unknown_option_and_bypass(self):
        hub = self.make()
        chat = ar.post(hub, hub.runtime, 's', 't', 'chat', {'action': 'new'})[1]['chat']['id']
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'config', {'chat': chat, 'configId': 'bogus', 'value': 'x'})[0], 400)
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'config', {'chat': chat, 'configId': 'mode', 'value': 'bypassPermissions'})[0], 400)

    def test_queue_needs_explicit_cancel(self):
        hub = self.make()
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'queue', {})[0], 404)

    def test_way_route_validates(self):
        hub = self.make()
        self.assertEqual(ar.post_way(hub, {'space': 's', 'way': 'sideways'})[0], 400)
        self.assertEqual(ar.post_way(hub, {'space': 's', 'way': 'outside'}), (200, {'way': 'outside'}))
        self.assertEqual(ar.get(hub, hub.runtime, 's', 't', 'chats')[1]['way'], 'outside')

    def test_the_chats_answer_carries_the_opening_commands_of_a_task_that_has_no_chat(self):
        """B3a: свіжа задача чату, потоку й кільця не має, тож меню «/» бере перелік із відповіді `chats`: дозволена трійка з ключами підказок, з одного джерела."""
        import agent_events
        hub = self.make()
        code, body = ar.get(hub, hub.runtime, 's', 't', 'chats')
        self.assertEqual(code, 200)
        self.assertEqual(body['chats'], [])
        self.assertEqual(body['commands'], agent_events.opening_commands())
        self.assertEqual([c['name'] for c in body['commands']], list(agent_events.COMMANDS_ALLOWED))
        self.assertEqual({c['hint'] for c in body['commands']}, set(agent_events.COMMAND_HINTS.values()))

    def test_chat_action_unknown_is_404(self):
        hub = self.make()
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'chat', {'action': 'explode'})[0], 404)

    def test_hub_error_codes_map_to_their_statuses(self):
        class Stub:
            def __init__(self, code):
                self.code = code

            def send(self, *a):
                raise agent_hub.HubError(self.code, 'why')
        for code, status in (('no-chat', 404), ('not-found', 404), ('busy', 409), ('limit', 429), ('empty', 400), ('bad-config', 400), ('bad-option', 400),
                             ('bad-answer', 400), ('bad-way', 400), ('bad-request', 400), ('runtime-not-ready', 409), ('updating', 409), ('process', 502), ('auth', 401), ('never-heard-of-it', 500)):
            self.assertEqual(ar.post(Stub(code), None, 's', 't', 'send', {'text': 'go'}), (status, {'error': code, 'detail': 'why'}), code)

    def test_the_text_of_a_send_is_capped(self):
        seen = []

        class Stub:
            def send(self, space, task, text, chat):
                seen.append(text)
                return {}
        ar.post(Stub(), None, 's', 't', 'send', {'text': 'x' * 30000})
        self.assertEqual(len(seen[0]), agent_batch.USER_TEXT_MAX)

    def test_foreign_chat_is_404(self):
        hub = self.make()
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'chat', {'action': 'open', 'chat': 'a-nope'})[0], 404)

    def test_permission_for_unknown_request_is_404(self):
        hub = self.make()
        chat = ar.post(hub, hub.runtime, 's', 't', 'chat', {'action': 'new'})[1]['chat']['id']
        self.assertEqual(ar.post(hub, hub.runtime, 's', 't', 'permission', {'chat': chat, 'request': 'r9', 'option': 'allow_once'})[0], 404)


class Bridge(unittest.TestCase):
    """`POST /api/agent/bridge`: вхід моста дозволів (процес `claude`, не браузер) без охоронця UI-токена; автентифікація — секрет чату."""
    H = {'X-Deai-Chat': 'a-1', 'X-Deai-Bridge-Secret': 'sekret-value'}

    class Hub:
        def __init__(self, exc=None):
            self.exc, self.seen = exc, []

        def bridge_ask(self, chat_id, secret, payload):
            self.seen.append((chat_id, secret, payload))
            if self.exc:
                raise self.exc
            return {'behavior': 'allow', 'updatedInput': payload.get('input')}

    def test_the_body_of_the_chat_answer_is_returned_as_is_with_200(self):
        hub = self.Hub()
        st, body = ar.bridge(hub, self.H, {'tool_name': 'Write', 'input': {'x': 1}})
        self.assertEqual((st, body), (200, {'behavior': 'allow', 'updatedInput': {'x': 1}}))
        self.assertEqual(hub.seen, [('a-1', 'sekret-value', {'tool_name': 'Write', 'input': {'x': 1}})])

    def test_a_bad_secret_is_403_with_a_stable_code_that_never_echoes_the_secret(self):
        st, body = ar.bridge(self.Hub(agent_bridge.BadSecret()), self.H, {})
        self.assertEqual((st, body), (403, {'error': 'bridge-secret'}))
        self.assertNotIn('sekret', json.dumps(body))

    def test_a_malformed_request_is_400(self):
        st, body = ar.bridge(self.Hub(agent_policy.PolicyError('bad-request')), self.H, {})
        self.assertEqual((st, body), (400, {'error': 'bad-request'}))

    def test_any_other_error_is_a_500_that_is_not_an_allow_and_only_its_type_is_logged(self):
        with mock.patch('sys.stderr', io.StringIO()) as err:
            st, body = ar.bridge(self.Hub(RuntimeError('boom SECRET-TEXT /some/path')), self.H, {})
        self.assertEqual((st, body), (500, {'error': 'bridge-error'}))
        self.assertEqual(err.getvalue(), 'agent: bridge failed (RuntimeError)\n')

    def test_the_headers_are_found_in_any_case_and_missing_ones_are_empty_strings(self):
        hub = self.Hub()
        ar.bridge(hub, {'x-deai-chat': 'a-2', 'x-deai-bridge-secret': 's'}, {})
        ar.bridge(hub, {}, {})
        self.assertEqual([(c, s) for c, s, _ in hub.seen], [('a-2', 's'), ('', '')])

    def test_the_body_ceiling_covers_the_twenty_megabytes_of_the_bridge_script(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('permission_mcp', os.path.join(os.path.dirname(HERE), 'bin', 'deai-permission-mcp.py'))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        self.assertGreaterEqual(ar.BRIDGE_BODY_MAX, mod.MAX)
        self.assertEqual(ar.BRIDGE_PATH, '/api/agent/bridge')


class BridgeThroughTheHub(Base):
    def test_an_unknown_chat_and_a_wrong_secret_look_the_same(self):
        hub = self.make()
        chat = hub.new_chat('s', 't')['id']
        hub._chat_of(hub._entry('s', 't', chat))
        for cid in ('a-nope', chat, None, 5):
            with self.assertRaises(agent_bridge.BadSecret, msg=repr(cid)):
                hub.bridge_ask(cid, 'wrong', {'tool_name': 'Write', 'input': {}})


class BridgeSecretBeforeTheBody(Base):
    def test_the_secret_check_knows_the_secret_of_the_chat_and_nobody_else(self):
        hub = self.make()
        cid = hub.new_chat('s', 't')['id']
        secret = hub._chat_of(hub._entry('s', 't', cid))._secret.new()
        self.assertTrue(hub.bridge_authorized(cid, secret))
        for chat_id, given in ((cid, 'wrong'), (cid, ''), (cid, None), ('a-ffffffffffff', secret), (None, secret), (5, secret)):
            self.assertFalse(hub.bridge_authorized(chat_id, given), (chat_id, given))
        hub._chat_of(hub._entry('s', 't', cid))._secret.revoke()
        self.assertFalse(hub.bridge_authorized(cid, secret), 'секрет зупиненого процесу вже не чинний')

    def test_the_route_helper_reads_the_two_headers_in_any_case(self):
        class Hub:
            def bridge_authorized(self, chat_id, secret):
                return (chat_id, secret) == ('a-1', 's')
        self.assertTrue(ar.bridge_authorized(Hub(), {'X-Deai-Chat': 'a-1', 'X-Deai-Bridge-Secret': 's'}))
        self.assertTrue(ar.bridge_authorized(Hub(), {'x-deai-chat': 'a-1', 'x-deai-bridge-secret': 's'}))
        self.assertFalse(ar.bridge_authorized(Hub(), {}))
        self.assertFalse(ar.bridge_authorized(Hub(), {'X-Deai-Chat': 'a-1'}))


def limit(polls=40):
    """`stop()` для генератора потоку: після `polls` перевірок потік закінчується, тож зламаний потік дає падіння тесту, а не вічне очікування."""
    n = [0]

    def stop():
        n[0] += 1
        return n[0] > polls
    return stop


class Stream(unittest.TestCase):
    def ring(self, n, maxlen=5000):
        r = agent_events.Ring('a-1', maxlen=maxlen)
        for i in range(n):
            r.append({'type': 'agent_text', 'text': str(i)})
        return r

    def ids(self, frames):
        return [int(f.split(b'\n', 1)[0][4:]) for f in frames]

    def test_replays_after_last_id_then_pings(self):
        r = self.ring(3)
        polls = [0]

        def stop():                                    # потік без пінгів не висить, а закінчується: тест падає, а не чекає вічно
            polls[0] += 1
            return polls[0] > 20

        g = ar.stream(r, 1, stop, ping_s=0.2, wait_s=0.1)
        frames = [next(g), next(g)]
        self.assertTrue(frames[0].startswith(b'id: 2\n'))
        self.assertTrue(frames[1].startswith(b'id: 3\n'))
        self.assertEqual(next(g, None), agent_events.PING)

    def test_a_fresh_tab_gets_everything_the_ring_holds_and_no_reset_even_when_it_was_overrun(self):
        r = self.ring(5, maxlen=2)
        g = ar.stream(r, 0, limit(), ping_s=0.2, wait_s=0.1)
        self.assertEqual(self.ids([next(g), next(g)]), [4, 5])
        self.assertEqual(next(g), agent_events.PING)
        g = ar.stream(r, None, limit(), ping_s=0.2, wait_s=0.1)
        self.assertEqual(self.ids([next(g), next(g)]), [4, 5])

    def test_a_reconnect_the_ring_has_overrun_gets_reset_then_the_whole_ring(self):
        r = self.ring(5, maxlen=2)
        g = ar.stream(r, 1, limit(), ping_s=0.2, wait_s=0.1)
        first = next(g)
        self.assertIn(b'event: reset', first)
        self.assertIn(b'"head":4', first)
        self.assertEqual(self.ids([next(g), next(g)]), [4, 5])

    def test_a_reconnect_with_the_id_of_the_reset_frame_replays_the_whole_ring(self):
        r = self.ring(5, maxlen=2)
        first = next(ar.stream(r, 1, limit(), ping_s=0.2, wait_s=0.1))
        rid = self.ids([first])[0]                       # саме це число браузер пришле як `Last-Event-ID`
        self.assertEqual(rid, r.head - 1)
        g = ar.stream(r, rid, limit(), ping_s=0.2, wait_s=0.1)
        frames = [next(g), next(g)]
        self.assertEqual(self.ids(frames), [4, 5])
        self.assertFalse([f for f in frames if b'event: reset' in f], 'вдруге reset не потрібен')

    def test_a_reconnect_within_the_ring_gets_no_reset(self):
        r = self.ring(5, maxlen=3)
        g = ar.stream(r, 3, limit(), ping_s=0.2, wait_s=0.1)
        self.assertEqual(self.ids([next(g), next(g)]), [4, 5])

    def test_a_client_from_before_a_canvas_restart_gets_reset_not_silence(self):
        r = self.ring(2)
        g = ar.stream(r, 4000, limit(), ping_s=0.2, wait_s=0.1)       # `Last-Event-ID` більший за весь `seq` нового кільця
        self.assertIn(b'event: reset', next(g))
        self.assertEqual(self.ids([next(g), next(g)]), [1, 2])

    def test_a_client_overrun_while_waiting_gets_reset_then_the_ring(self):
        r = self.ring(2, maxlen=2)
        g = ar.stream(r, 2, limit(), ping_s=5, wait_s=0.5)

        def flood():
            for i in range(5):
                r.append({'type': 'agent_text', 'text': 'x'})
        threading.Timer(0.1, flood).start()
        self.assertIn(b'event: reset', next(g))
        self.assertEqual(self.ids([next(g), next(g)]), [6, 7])

    def test_live_event_wakes_the_stream(self):
        r = self.ring(0)
        g = ar.stream(r, 0, limit(), ping_s=5, wait_s=0.5)
        threading.Timer(0.1, lambda: r.append({'type': 'agent_text', 'text': 'x'})).start()
        self.assertIn(b'event: agent_text', next(g))

    def test_past_settings_are_not_repeated_only_the_current_ones_follow_what_was_piled_up(self):
        r = agent_events.Ring('a-1', maxlen=4)
        for ev in ({'type': 'config', 'mode': 'plan'}, {'type': 'agent_text', 'text': 'a'}, {'type': 'config', 'mode': 'auto'}, {'type': 'agent_text', 'text': 'b'}):
            r.append(ev)
        now = lambda: {'mode': 'acceptEdits'}
        for last in (None, 1):
            g = ar.stream(r, last, limit(), ping_s=0.2, wait_s=0.1, current=now)
            frames = [next(g) for _ in range(3)]
            self.assertEqual(self.ids(frames), [2, 4, 4], last)
            self.assertIn(b'event: config', frames[-1])
            self.assertIn(b'"mode":"acceptEdits"', frames[-1].replace(b' ', b''))
            self.assertFalse([f for f in frames if b'plan' in f or b'auto' in f])
        r.append({'type': 'config', 'mode': 'plan', 'replay': True})    # історія з журналу, що лягла в кільце вже після зʼєднання, — теж минуле
        r.append({'type': 'config', 'mode': 'manual'})                  # жива зміна після накопиченого йде, як ішла
        self.assertIn(b'manual', next(g))
        for i in range(6):
            r.append({'type': 'agent_text', 'text': str(i)} if i else {'type': 'config', 'mode': 'plan'})
        frames = [next(g) for _ in range(6)]                            # кільце перекрило: reset, усе з нього без минулих `config`, і нинішні
        self.assertIn(b'event: reset', frames[0])
        self.assertIn(b'acceptEdits', frames[-1])
        self.assertFalse([f for f in frames if b'plan' in f])
        for nothing in (lambda: None, lambda: {}):
            g = ar.stream(r, 0, limit(), ping_s=0.2, wait_s=0.1, current=nothing)
            self.assertEqual([next(g) for _ in range(5)][-1], agent_events.PING, 'нема що сказати — нема кадру')

    def test_the_defaults_come_from_the_module_constants_at_call_time(self):
        r = self.ring(0)
        with mock.patch.object(ar, 'SSE_PING_S', 0.1), mock.patch.object(ar, 'SSE_WAIT_S', 0.05):
            self.assertEqual(next(ar.stream(r, 0, limit())), agent_events.PING)

    def test_stop_ends_the_stream(self):
        r = self.ring(0)
        self.assertEqual(list(ar.stream(r, 0, lambda: True)), [])


class PoisonedRing(unittest.TestCase):
    """Подія, що не вкладається в кадр SSE, лежить у кільці (запис в обхід хаба): потік її пропускає, а не вмирає назавжди."""

    def ring(self):
        r = agent_events.Ring('a-1')
        r.append({'type': 'text', 'x': 1})
        r.append({'type': 'text', 'x': float('nan')})
        r.append({'type': 'text', 'x': 3})
        return r

    def test_the_stream_skips_the_bad_event_and_delivers_both_good_ones(self):
        g = ar.stream(self.ring(), None, limit(), ping_s=0.2, wait_s=0.05)
        frames = [next(g), next(g), next(g)]
        self.assertEqual([f.split(b'\n', 1)[0] for f in frames], [b'id: 1', b': skipped', b'id: 3'])

    def test_a_reconnect_after_the_first_event_does_not_raise_and_the_cursor_moves_past_the_bad_one(self):
        r = self.ring()
        g = ar.stream(r, 1, limit(), ping_s=0.05, wait_s=0.02)
        frames = [next(g), next(g), next(g)]
        self.assertEqual([f.split(b'\n', 1)[0] for f in frames], [b': skipped', b'id: 3', agent_events.PING.rstrip(b'\n')])
        r.append({'type': 'text', 'x': 4})
        self.assertTrue(next(g).startswith(b'id: 4\n'), 'курсор не застряг на зіпсованій події')

    def test_a_reset_frame_that_cannot_be_built_is_skipped_too(self):
        r = self.ring()
        with mock.patch.object(agent_events, 'sse_frame', side_effect=ValueError('bad')):
            self.assertEqual(ar._reset_frame(r), b': skipped\n\n')


class LastEventId(unittest.TestCase):
    def test_digits_only_and_short(self):
        self.assertEqual(ar.last_event_id('42'), 42)
        for bad in (None, '', '0x1f', '-3', ' 5', '5 ', '\u00b2', '\u0663', '1' * 13, 'abc'):
            self.assertIsNone(ar.last_event_id(bad), repr(bad))
        self.assertEqual(ar.last_event_id('9' * 12), int('9' * 12))


if __name__ == '__main__':
    unittest.main()
