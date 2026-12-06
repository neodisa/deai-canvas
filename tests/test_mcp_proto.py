"""Протокол MCP сервера `deai` (`app/mcp_proto.py`, план Б підключення агентів): дві ери, рядок на повідомлення, помилки JSON-RPC.
Без мережі й без канваса: реєстр інструментів — підробка."""
import io
import json
import os
import sys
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


if __name__ == '__main__':
    unittest.main()
