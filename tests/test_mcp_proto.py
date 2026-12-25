"""Протокол MCP сервера `deai` (`app/mcp_proto.py`, план Б підключення агентів): дві ери, рядок на повідомлення, помилки JSON-RPC.
Без мережі й без канваса: реєстр інструментів — підробка."""
import io
import json
import os
import queue
import sys
import threading
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import mcp_proto as mp  # noqa: E402

CAPS = {mp.META_VERSION: mp.MODERN, mp.META_CAPS: {}}


class FakeTools:
    def __init__(self):
        self.calls = []

    def list(self):
        return [{'name': 'state', 'inputSchema': {'type': 'object', 'additionalProperties': False}}]

    def call(self, name, args):
        self.calls.append((name, args))
        if name == 'boom':
            raise RuntimeError('secret detail of the crash')
        if name == 'bad':
            return {'text': 'No task is open (no-task).', 'data': None}, True
        if name == 'pic':
            return {'text': '{}', 'data': {}, 'image': {'data': 'AAAA', 'mimeType': 'image/webp'}}, False
        if name != 'state':
            raise KeyError(name)
        return {'text': 'line', 'data': {'task': None}}, False


def server():
    return mp.Server(name='deai', version='0.99.0', instructions='Call state first.', tools=FakeTools())


def req(mid, method, params=None, meta=None):
    msg = {'jsonrpc': '2.0', 'id': mid, 'method': method}
    if params is not None or meta is not None:
        msg['params'] = dict(params or {})
        if meta is not None:
            msg['params']['_meta'] = meta
    return msg


class Legacy(unittest.TestCase):
    def test_initialize_echoes_a_known_version(self):
        s = server()
        for want, got in (('2025-06-18', '2025-06-18'), ('2025-11-25', '2025-11-25'), ('2024-11-05', '2025-11-25'), (None, '2025-11-25')):
            with self.subTest(want=want):
                r = s.handle(req(1, 'initialize', {'protocolVersion': want, 'capabilities': {}, 'clientInfo': {'name': 'c'}}))
                self.assertEqual(r['result']['protocolVersion'], got)
                self.assertEqual(r['result']['serverInfo'], {'name': 'deai', 'version': '0.99.0'})
                self.assertEqual(r['result']['capabilities'], {'tools': {}})
                self.assertEqual(r['result']['instructions'], 'Call state first.')
                self.assertNotIn('resultType', r['result'])

    def test_tools_need_initialize_or_meta(self):
        s = server()
        r = s.handle(req(1, 'tools/list'))
        self.assertEqual(r['error']['code'], mp.INVALID_PARAMS)
        s.handle(req(2, 'initialize', {'protocolVersion': '2025-06-18'}))
        self.assertIsNone(s.handle({'jsonrpc': '2.0', 'method': 'notifications/initialized'}))
        r = s.handle(req(3, 'tools/list'))
        self.assertEqual(r['result'], {'tools': FakeTools().list()})

    def test_ping(self):
        self.assertEqual(server().handle(req(7, 'ping'))['result'], {})

    def test_call_result_shape(self):
        s = server()
        s.handle(req(1, 'initialize', {'protocolVersion': '2025-11-25'}))
        r = s.handle(req(2, 'tools/call', {'name': 'state', 'arguments': {}}))['result']
        self.assertEqual(r, {'content': [{'type': 'text', 'text': 'line'}], 'structuredContent': {'task': None}})
        r = s.handle(req(3, 'tools/call', {'name': 'bad', 'arguments': {}}))['result']
        self.assertIs(r['isError'], True)
        self.assertNotIn('structuredContent', r)
        r = s.handle(req(4, 'tools/call', {'name': 'pic', 'arguments': {}}))['result']
        self.assertEqual(r['content'][1], {'type': 'image', 'data': 'AAAA', 'mimeType': 'image/webp'})


class ClientName(unittest.TestCase):
    """Інструменти, яким треба знати, хто кличе (`client`), дістають імʼя і без чекання."""

    def run_call(self, tools, params=None, meta=None, init=None):
        s = mp.Server(name='deai', version='0', instructions='', tools=tools)
        s.handle(req(1, 'initialize', dict({'protocolVersion': '2025-11-25'}, **(init or {}))))
        s.handle(req(2, 'tools/call', {'name': 'state', 'arguments': {}}, meta))

    def test_from_initialize_and_from_meta_cut_to_sixty(self):
        tools = FakeTools()
        tools.client = ''
        self.run_call(tools, init={'clientInfo': {'name': 'old-era'}})
        self.assertEqual(tools.client, 'old-era')
        self.run_call(tools, init={'clientInfo': {'name': 'old'}}, meta=dict(CAPS, **{mp.META_CLIENT: {'name': 'n' * 90}}))
        self.assertEqual(tools.client, 'n' * 60)
        self.run_call(tools)                                 # не назвався: попереднє імʼя не переписується порожнім, виклик іде
        self.assertEqual((tools.client, len(tools.calls)), ('n' * 60, 3))

    def test_tools_that_keep_no_name_get_none(self):
        tools = FakeTools()
        self.run_call(tools, init={'clientInfo': {'name': 'c'}})
        self.assertFalse(hasattr(tools, 'client'))
        self.assertEqual(len(tools.calls), 1)


class Modern(unittest.TestCase):
    def test_discover(self):
        r = server().handle(req(1, 'server/discover', meta=CAPS))['result']
        self.assertEqual(r['resultType'], 'complete')
        self.assertEqual(r['supportedVersions'], [mp.MODERN])
        self.assertEqual(r['capabilities'], {'tools': {}})
        self.assertEqual(r['_meta'], {mp.META_SERVER: {'name': 'deai', 'version': '0.99.0'}})
        self.assertEqual((r['ttlMs'], r['cacheScope']), (mp.TTL_MS, 'public'))
        self.assertEqual(r['instructions'], 'Call state first.')

    def test_discover_without_meta_answers(self):
        self.assertEqual(server().handle(req(1, 'server/discover'))['result']['supportedVersions'], [mp.MODERN])

    def test_unsupported_version(self):
        for method in ('server/discover', 'tools/list', 'tools/call'):
            with self.subTest(method=method):
                r = server().handle(req(1, method, {'name': 'state', 'arguments': {}},
                                        meta={mp.META_VERSION: '2099-01-01', mp.META_CAPS: {}}))
                self.assertEqual(r['error']['code'], mp.UNSUPPORTED_VERSION)
                self.assertEqual(r['error']['data'], {'supported': [mp.MODERN], 'requested': '2099-01-01'})

    def test_capabilities_are_required(self):
        r = server().handle(req(1, 'tools/list', meta={mp.META_VERSION: mp.MODERN}))
        self.assertEqual(r['error']['code'], mp.INVALID_PARAMS)
        self.assertIn(mp.META_CAPS, r['error']['message'])

    def test_stateless_list_and_call(self):
        s = server()
        r = s.handle(req(1, 'tools/list', meta=CAPS))['result']
        self.assertEqual((r['resultType'], r['ttlMs'], r['cacheScope']), ('complete', mp.TTL_MS, 'public'))
        r = s.handle(req(2, 'tools/call', {'name': 'state', 'arguments': {}}, meta=CAPS))['result']
        self.assertEqual(r['resultType'], 'complete')
        self.assertNotIn('ttlMs', r)
        self.assertFalse(s.initialized)


class Errors(unittest.TestCase):
    def test_unknown_tool_is_a_protocol_error(self):
        r = server().handle(req(1, 'tools/call', {'name': 'nope', 'arguments': {}}, meta=CAPS))
        self.assertEqual(r['error'], {'code': mp.INVALID_PARAMS, 'message': 'Unknown tool: nope'})

    def test_bad_call_params(self):
        for params in ({'arguments': {}}, {'name': 'state', 'arguments': []}):
            with self.subTest(params=params):
                self.assertEqual(server().handle(req(1, 'tools/call', params, meta=CAPS))['error']['code'], mp.INVALID_PARAMS)

    def test_unknown_method(self):
        r = server().handle(req(1, 'resources/list', meta=CAPS))
        self.assertEqual(r['error']['code'], mp.METHOD_NOT_FOUND)

    def test_crash_has_no_details(self):
        r = server().handle(req(1, 'tools/call', {'name': 'boom', 'arguments': {}}, meta=CAPS))
        self.assertEqual(r['error'], {'code': mp.INTERNAL_ERROR, 'message': 'Internal error: RuntimeError'})

    def test_invalid_requests(self):
        s = server()
        self.assertEqual(json.loads(s.handle_line('{nope'))['error'], {'code': mp.PARSE_ERROR, 'message': 'Parse error'})
        self.assertIsNone(json.loads(s.handle_line('{nope'))['id'])
        for msg, mid in (([], None), ({'id': 5, 'method': 'ping'}, 5), ({'jsonrpc': '2.0', 'id': 6}, 6),
                         ({'jsonrpc': '2.0', 'id': True, 'method': 'ping'}, None), ({'jsonrpc': '2.0', 'id': [1], 'method': 'ping'}, None)):
            with self.subTest(msg=msg):
                r = s.handle(msg)
                self.assertEqual((r['error']['code'], r['id']), (mp.INVALID_REQUEST, mid))
        self.assertEqual(s.handle({'jsonrpc': '2.0', 'id': 1, 'method': 'ping', 'params': []})['error']['code'], mp.INVALID_PARAMS)

    def test_notifications_get_no_answer(self):
        s = server()
        for method in ('notifications/initialized', 'notifications/cancelled', 'tools/call', 'whatever'):
            self.assertIsNone(s.handle({'jsonrpc': '2.0', 'method': method, 'params': {}}))
        self.assertEqual(s.tools.calls, [])


class Stdio(unittest.TestCase):
    def test_one_line_per_message(self):
        line = mp.dumps({'text': 'a\nb c'})
        self.assertNotIn('\n', line)
        self.assertNotIn(' ', line)

    def test_loop(self):
        lines = [json.dumps(req(1, 'initialize', {'protocolVersion': '2025-06-18'})), '',
                 json.dumps({'jsonrpc': '2.0', 'method': 'notifications/initialized'}),
                 json.dumps(req(2, 'tools/call', {'name': 'state', 'arguments': {}}))]
        out = io.StringIO()
        mp.serve_stdio(server(), io.StringIO('\n'.join(lines) + '\n'), out)
        got = [json.loads(x) for x in out.getvalue().splitlines()]
        self.assertEqual([g['id'] for g in got], [1, 2])
        self.assertEqual(got[1]['result']['content'][0]['text'], 'line')

    def test_bytes_input(self):
        out = io.StringIO()
        mp.serve_stdio(server(), io.BytesIO(json.dumps(req(9, 'ping')).encode() + b'\n'), out)
        self.assertEqual(json.loads(out.getvalue())['id'], 9)



class SlowTools(FakeTools):
    """`wait` чекає, доки тест не відпустить чи клієнт не скасує."""
    waiting = ('wait',)

    def __init__(self):
        super().__init__()
        self.release, self.undone, self.started = threading.Event(), [], threading.Event()
        self.linger = 0
        self.undo = lambda: None

    def call(self, name, args, waiting=None):
        if name != 'wait':
            return super().call(name, args)
        waiting.on_undelivered(lambda: (self.undone.append(args.get('n')), self.undo()))
        self.started.set()
        waiting.progress('still here')
        while not (self.release.is_set() or waiting.cancelled.is_set()):
            waiting.cancelled.wait(0.01)
        if waiting.cancelled.is_set():
            time.sleep(self.linger)
        return {'text': 'card', 'data': {'n': args.get('n')}}, False


class Feed:
    """Ввід сервера: рядки, які тест докидає по одному."""
    def __init__(self):
        self.lines = queue.Queue()

    def put(self, msg):
        self.lines.put(json.dumps(msg) + '\n')

    def end(self):
        self.lines.put(None)

    def __iter__(self):
        return iter(self.lines.get, None)


class Out(io.StringIO):
    broken = False

    def write(self, text):
        if self.broken:
            raise BrokenPipeError()
        return super().write(text)

    def messages(self):
        return [json.loads(x) for x in self.getvalue().splitlines()]


class Waits(unittest.TestCase):
    def setUp(self):
        self.tools, self.feed, self.out = SlowTools(), Feed(), Out()
        s = mp.Server(name='deai', version='1', instructions='i', tools=self.tools)
        self.thread = threading.Thread(target=mp.serve_stdio, args=(s, self.feed, self.out), daemon=True)
        self.thread.start()
        self.addCleanup(self.stop)
        self.feed.put(req(1, 'initialize', {'protocolVersion': '2025-06-18'}))

    def stop(self):
        self.tools.release.set()
        self.feed.end()
        self.thread.join(5)

    def wait_call(self, mid, token=None):
        msg = req(mid, 'tools/call', {'name': 'wait', 'arguments': {'n': mid}})
        if token is not None:
            msg['params']['_meta'] = {'progressToken': token}
        self.tools.started.clear()
        self.feed.put(msg)
        self.assertTrue(self.tools.started.wait(5))

    def until(self, cond, ticks=500):
        for _ in range(ticks):
            if cond():
                return True
            threading.Event().wait(0.01)
        return False

    def ids(self):
        return [m.get('id') for m in self.out.messages() if 'id' in m]

    def test_a_waiting_call_does_not_hold_ping_or_other_calls(self):
        self.wait_call(2)
        self.feed.put(req(3, 'ping'))
        self.feed.put(req(4, 'tools/call', {'name': 'state', 'arguments': {}}))
        self.assertTrue(self.until(lambda: self.ids() == [1, 3, 4]), self.ids())
        self.tools.release.set()
        self.assertTrue(self.until(lambda: self.ids() == [1, 3, 4, 2]))
        self.assertEqual(self.tools.undone, [])

    def test_the_call_learns_who_the_client_is(self):
        seen = []
        real = self.tools.call

        def call(name, args, waiting=None):
            if waiting is not None:
                seen.append(waiting.client)
                return {'text': 'ok', 'data': None}, False
            return real(name, args)
        self.tools.call = call
        msg = req(2, 'tools/call', {'name': 'wait', 'arguments': {}})
        self.feed.put(msg)
        self.feed.put(req(3, 'initialize', {'protocolVersion': '2025-06-18', 'clientInfo': {'name': 'claude-code'}}))
        self.feed.put(req(4, 'tools/call', {'name': 'wait', 'arguments': {}}))
        modern = req(5, 'tools/call', {'name': 'wait', 'arguments': {}})
        modern['params']['_meta'] = {mp.META_VERSION: mp.MODERN, mp.META_CAPS: {}, mp.META_CLIENT: {'name': 'codex'}}
        self.assertTrue(self.until(lambda: len(seen) == 2), seen)
        self.feed.put(modern)
        self.assertTrue(self.until(lambda: len(seen) == 3), seen)
        self.assertEqual(sorted(seen[:2], key=str), sorted([None, 'claude-code'], key=str))
        self.assertEqual(seen[2], 'codex')

    def test_giving_back_a_lost_answer_does_not_hold_the_other_messages(self):
        slow, began = threading.Event(), threading.Event()
        self.addCleanup(slow.set)
        self.tools.undo = lambda: (began.set(), slow.wait(5))
        self.wait_call(2)
        self.feed.put({'jsonrpc': '2.0', 'method': 'notifications/cancelled', 'params': {'requestId': 2}})
        self.assertTrue(began.wait(5))
        self.feed.put(req(3, 'ping'))
        self.assertTrue(self.until(lambda: self.ids() == [1, 3], 100), self.ids())
        slow.set()

    def test_progress_goes_only_with_a_token(self):
        self.wait_call(2)
        self.wait_call(3, token='t-9')
        notes = [m for m in self.out.messages() if m.get('method') == 'notifications/progress']
        self.assertEqual([(m['params']['progressToken'], m['params']['progress'], m['params']['message']) for m in notes], [('t-9', 1, 'still here')])

    def test_a_cancelled_call_gets_no_answer_and_gives_back_what_it_took(self):
        self.wait_call(2)
        self.wait_call('2')
        self.feed.put({'jsonrpc': '2.0', 'method': 'notifications/cancelled', 'params': {'requestId': 2}})
        self.assertTrue(self.until(lambda: self.tools.undone == [2]), self.tools.undone)
        self.tools.release.set()
        self.assertTrue(self.until(lambda: self.ids() == [1, '2']), self.ids())

    def test_junk_cancellations_are_ignored(self):
        self.wait_call(2)
        for params in (None, {}, {'requestId': 9}, {'requestId': [2]}, 'x'):
            self.feed.put({'jsonrpc': '2.0', 'method': 'notifications/cancelled', 'params': params})
        self.feed.put(req(3, 'ping'))
        self.assertTrue(self.until(lambda: self.ids() == [1, 3]))
        self.assertTrue(self.thread.is_alive())
        self.assertEqual(self.tools.undone, [])

    def test_the_end_of_input_gives_back_what_was_taken(self):
        self.tools.linger = 0.3                         # потік ще працює, коли ввід уже скінчився: цикл мусить його дочекатись
        self.wait_call(2)
        self.feed.end()
        self.thread.join(5)
        self.assertFalse(self.thread.is_alive())
        self.assertEqual((self.tools.undone, self.ids()), ([2], [1]))

    def test_an_answer_that_cannot_be_written_gives_back_what_was_taken(self):
        self.wait_call(2)
        self.out.broken = True
        self.tools.release.set()
        self.assertTrue(self.until(lambda: self.tools.undone == [2]), self.tools.undone)

if __name__ == '__main__':
    unittest.main()
