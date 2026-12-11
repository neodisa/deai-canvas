"""Міст дозволів `bin/deai-permission-mcp.py`: справжній процес stdio MCP проти заглушки канваса (`POST /api/agent/bridge`)."""
import importlib.util
import io
import json
import os
import subprocess
import sys
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), 'bin', 'deai-permission-mcp.py')


class Canvas:
    def __init__(self, status=200, body=None, delay=0.0):
        outer = self
        self.seen, self.status, self.body, self.delay = [], status, body, delay

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                outer.seen.append((self.path, self.headers.get('X-Deai-Chat'), self.headers.get('X-Deai-Bridge-Secret'), payload))
                time.sleep(outer.delay)
                data = outer.body if isinstance(outer.body, bytes) else json.dumps(outer.body if outer.body is not None else {'behavior': 'allow', 'updatedInput': payload['input']}).encode()
                self.send_response(outer.status)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, args=(0.01,), daemon=True).start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class Server:
    def __init__(self, tc, port, env=None):
        e = dict(os.environ, DEAI_PORT=str(port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='sec-1')
        e.update(env or {})
        self.p = subprocess.Popen([sys.executable, '-B', SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=e, text=True, bufsize=1)
        tc.addCleanup(self.close)
        self.n = 0

    def close(self):
        try:
            self.p.stdin.close()
        except OSError:
            pass
        try:
            self.p.wait(5)
        except subprocess.TimeoutExpired:
            self.p.kill()
        self.p.stdout.close()

    def send(self, method, params=None, notify=False):
        self.n += 1
        msg = {'jsonrpc': '2.0', 'method': method, 'params': params or {}}
        if not notify:
            msg['id'] = self.n
        self.p.stdin.write(json.dumps(msg) + '\n')
        self.p.stdin.flush()
        return self.n

    def read(self):
        return json.loads(self.p.stdout.readline())

    def call(self, args):
        self.send('tools/call', {'name': 'approve', 'arguments': args})
        return self.read()


class Protocol(unittest.TestCase):
    def test_handshake_and_one_tool(self):
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        s.send('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}})
        r = s.read()
        self.assertEqual((r['id'], r['result']['protocolVersion'], r['result']['capabilities']), (1, '2025-06-18', {'tools': {}}))
        s.send('notifications/initialized', notify=True)
        s.send('tools/list')
        tools = s.read()['result']['tools']
        self.assertEqual([t['name'] for t in tools], ['approve'])
        self.assertEqual(tools[0]['inputSchema']['required'], ['tool_name', 'input'])
        s.send('ping')
        self.assertEqual(s.read()['result'], {})
        s.send('nope/nothing')
        self.assertEqual(s.read()['error']['code'], -32601)
        s.send('tools/call', {'name': 'other', 'arguments': {}})
        self.assertEqual(s.read()['error']['code'], -32602)

    def test_a_noise_line_is_skipped(self):
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        s.p.stdin.write('not json\n\n[1]\n')
        s.p.stdin.flush()
        s.send('ping')
        self.assertEqual(s.read()['result'], {})


class Calls(unittest.TestCase):
    def test_the_canvas_answer_comes_back_verbatim_as_one_text_block(self):
        body = {'behavior': 'allow', 'updatedInput': {'file_path': 'a'}, 'updatedPermissions': [{'type': 'addRules'}]}
        c = Canvas(body=body)
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        r = s.call({'tool_name': 'Write', 'input': {'file_path': 'a'}, 'tool_use_id': 'toolu_1'})
        self.assertEqual(list(r['result']), ['content'])
        self.assertEqual(len(r['result']['content']), 1)
        self.assertEqual(json.loads(r['result']['content'][0]['text']), body)
        self.assertEqual(c.seen, [('/api/agent/bridge', 'a-1', 'sec-1', {'tool_name': 'Write', 'input': {'file_path': 'a'}, 'tool_use_id': 'toolu_1'})])

    def test_the_call_waits_for_a_slow_designer_with_no_timeout_of_its_own(self):
        c = Canvas(delay=1.5)
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        t0 = time.monotonic()
        r = s.call({'tool_name': 'Write', 'input': {}})
        self.assertGreaterEqual(time.monotonic() - t0, 1.4)
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'allow')

    def test_parallel_calls_do_not_block_each_other(self):
        c = Canvas(delay=2.0)
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        t0 = time.monotonic()
        a, b = s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'A', 'input': {}}}), s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'B', 'input': {}}})
        got = {s.read()['id'], s.read()['id']}
        self.assertEqual(got, {a, b})
        self.assertLess(time.monotonic() - t0, 3.5)           # паралельно ≈ 2 с, послідовно було б ≈ 4 с

    def test_anything_but_a_clean_answer_is_a_denial_never_an_allow(self):
        DENY = {'behavior': 'deny', 'message': 'Deai could not ask the designer'}
        for status, body in ((403, {'ok': False, 'error': 'bridge-secret'}), (500, {'behavior': 'allow'}), (200, b'not json'), (200, {'behavior': 'maybe'}),
                             (200, {'nobehavior': 1}), (200, [1])):
            c = Canvas(status=status, body=body)
            s = Server(self, c.port)
            r = s.call({'tool_name': 'Write', 'input': {}})
            self.assertEqual(json.loads(r['result']['content'][0]['text']), DENY, (status, body))
            c.stop()

    def test_an_unreachable_canvas_and_missing_env_are_denials(self):
        c = Canvas()
        port = c.port
        c.stop()                                         # порт закрито
        for env in ({'DEAI_PORT': str(port)}, {'DEAI_PORT': 'x'}):
            s = Server(self, port, env)
            r = s.call({'tool_name': 'Write', 'input': {}})
            self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'deny')
        e = {k: v for k, v in os.environ.items() if k not in ('DEAI_PORT', 'DEAI_CHAT', 'DEAI_BRIDGE_SECRET')}
        p = subprocess.Popen([sys.executable, '-B', SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=e, text=True, bufsize=1)
        self.addCleanup(p.kill)
        p.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {}}}) + '\n')
        p.stdin.flush()
        self.assertEqual(json.loads(json.loads(p.stdout.readline())['result']['content'][0]['text'])['behavior'], 'deny')


def load_script():
    spec = importlib.util.spec_from_file_location('deai_permission_mcp', SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Limits(unittest.TestCase):
    """Верхні межі читання й тайм-аут зʼєднання перевіряються на самому модулі: 20 МБ у процес не тягнемо."""

    def setUp(self):
        self.mod = load_script()
        self.sent = []
        self.mod.send = self.sent.append

    def test_an_overlong_stdin_line_is_skipped_and_its_call_is_denied_while_the_next_is_served(self):
        self.mod.MAX = 200
        big = json.dumps({'jsonrpc': '2.0', 'id': 7, 'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'input': {'x': 'y' * 500}}}})
        stdin = io.StringIO(big + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 8, 'method': 'ping'}) + '\n')
        old = self.mod.sys.stdin
        self.mod.sys.stdin = stdin
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old
        self.assertEqual([m['id'] for m in self.sent], [7, 8])
        self.assertEqual(json.loads(self.sent[0]['result']['content'][0]['text'])['behavior'], 'deny')
        self.assertEqual(self.sent[1]['result'], {})

    def test_an_overlong_line_without_a_visible_id_is_dropped_quietly(self):
        self.mod.MAX = 100
        stdin = io.StringIO('x' * 300 + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}) + '\n')
        old = self.mod.sys.stdin
        self.mod.sys.stdin = stdin
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old
        self.assertEqual([m['id'] for m in self.sent], [1])

    def test_stdin_is_always_read_with_a_size_limit(self):
        sizes = []

        class Spy(io.StringIO):
            def readline(self, size=-1):
                sizes.append(size)
                return super().readline(size)
        self.mod.MAX = 100
        old = self.mod.sys.stdin
        self.mod.sys.stdin = Spy('x' * 300 + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}) + '\n')
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old
        self.assertTrue(sizes and all(isinstance(n, int) and 0 < n <= 101 for n in sizes), sizes)

    def test_an_overlong_canvas_answer_is_a_denial(self):
        big = json.dumps({'behavior': 'allow', 'updatedInput': {'x': 'y' * 500}}).encode()
        c = Canvas(body=big)
        self.addCleanup(c.stop)
        self.mod.MAX = 200
        with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
            out = json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}}))
        self.assertEqual(out['behavior'], 'deny')
        self.mod.MAX = 20 * 1024 * 1024
        with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
            self.assertEqual(json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}}))['behavior'], 'allow')

    def test_connecting_has_a_timeout_and_waiting_for_the_answer_has_none(self):
        seen = {}

        class Conn:
            def __init__(self, host, port, timeout=None):
                seen['timeout'] = timeout
                self.sock = type('S', (), {'settimeout': lambda s, v: seen.setdefault('after', v)})()

            def connect(self):
                pass

            def request(self, *a):
                pass

            def getresponse(self):
                return type('R', (), {'status': 200, 'read': lambda s, n=None: (seen.setdefault('read', n), b'{"behavior":"allow"}')[1]})()
        self.mod.http.client.HTTPConnection = Conn
        self.addCleanup(setattr, self.mod.http.client, 'HTTPConnection', __import__('http.client').client.HTTPConnection)
        with mock_env(DEAI_PORT='1', DEAI_CHAT='a', DEAI_BRIDGE_SECRET='s'):
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
        self.assertEqual((seen['timeout'], seen['after'], seen['read']), (self.mod.CONNECT_TIMEOUT_S, None, self.mod.MAX + 1))
        self.assertLessEqual(self.mod.CONNECT_TIMEOUT_S, 10)


class mock_env:
    def __init__(self, **kw):
        self.kw = kw

    def __enter__(self):
        self.old = {k: os.environ.get(k) for k in self.kw}
        os.environ.update(self.kw)

    def __exit__(self, *a):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


if __name__ == '__main__':
    unittest.main()
