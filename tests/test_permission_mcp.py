"""Міст дозволів `bin/deai-permission-mcp.py`: справжній процес stdio MCP проти заглушки канваса (`POST /api/agent/bridge`)."""
import importlib.util
import http.client
import io
import json
import os
import subprocess
import sys
import threading
import time
import unittest
from unittest import mock
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), 'bin', 'deai-permission-mcp.py')
_HTTP_CONNECTION = None


def setUpModule():
    global _HTTP_CONNECTION
    _HTTP_CONNECTION = http.client.HTTPConnection


class Canvas:
    def __init__(self, status=200, body=None, gate=None, barrier=None):
        outer = self
        self.seen, self.status, self.body, self.gate, self.barrier = [], status, body, gate, barrier

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                outer.seen.append((self.path, self.headers.get('X-Deai-Chat'), self.headers.get('X-Deai-Bridge-Secret'), payload))
                if outer.barrier is not None:                  # відповіді віддаються, лише коли надійшли ОБИДВА запити
                    outer.barrier.wait(5)
                if outer.gate is not None:
                    outer.gate.wait(10)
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
    def __init__(self, tc, port, env=None, drop=()):
        e = dict(os.environ, DEAI_PORT=str(port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='sec-1')
        e.update(env or {})
        for k in drop:
            e.pop(k, None)
        self.p = subprocess.Popen([sys.executable, '-B', SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=e)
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
            self.p.wait()
            self.p.stdout.close()
            self.p.stderr.close()
            raise AssertionError('the bridge did not exit after stdin was closed')
        self.p.stdout.close()
        self.p.stderr.close()
        if self.p.returncode != 0:
            raise AssertionError(f'the bridge exited with {self.p.returncode}')

    def send(self, method, params=None, notify=False):
        self.n += 1
        msg = {'jsonrpc': '2.0', 'method': method, 'params': params or {}}
        if not notify:
            msg['id'] = self.n
        self.p.stdin.write((json.dumps(msg) + '\n').encode('utf-8'))
        self.p.stdin.flush()
        return self.n

    def read(self):
        return json.loads(self.p.stdout.readline().decode('utf-8'))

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
        s.p.stdin.write(b'not json\n\n[1]\n')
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
        gate = threading.Event()
        c = Canvas(gate=gate)
        self.addCleanup(c.stop)
        self.addCleanup(gate.set)
        s = Server(self, c.port)
        threading.Timer(1.3, gate.set).start()            # людина «думає» довше за будь-який тайм-аут у 1 с
        r = s.call({'tool_name': 'Write', 'input': {}})
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'allow')

    def test_parallel_calls_do_not_block_each_other(self):
        c = Canvas(barrier=threading.Barrier(2))          # відповідь дадуть, лише коли надійдуть ОБИДВА запити: послідовний міст не дійде до другого
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        a, b = s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'A', 'input': {}}}), s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'B', 'input': {}}})
        rs = [s.read(), s.read()]
        self.assertEqual({r['id'] for r in rs}, {a, b})
        self.assertEqual([json.loads(r['result']['content'][0]['text'])['behavior'] for r in rs], ['allow', 'allow'])

    def test_anything_but_a_clean_answer_is_a_denial_never_an_allow(self):
        DENY = {'behavior': 'deny', 'message': 'Deai could not ask the designer'}
        for status, body in ((403, {'ok': False, 'error': 'bridge-secret'}), (500, {'behavior': 'allow', 'updatedInput': {}}), (200, b'not json'), (200, {'behavior': 'maybe'}),
                             (200, {'nobehavior': 1}), (200, [1]), (200, {'behavior': 'allow'}), (200, {'behavior': 'allow', 'updatedInput': 'x'}),
                             (200, {'behavior': 'allow', 'updatedInput': [1]})):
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
        s = Server(self, port, drop=('DEAI_PORT', 'DEAI_CHAT', 'DEAI_BRIDGE_SECRET'))
        self.assertEqual(json.loads(s.call({'tool_name': 'Write', 'input': {}})['result']['content'][0]['text'])['behavior'], 'deny')


def load_script():
    spec = importlib.util.spec_from_file_location('deai_permission_mcp', SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Limits(unittest.TestCase):
    """Верхні межі читання й тайм-аут зʼєднання перевіряються на самому модулі: 20 МБ у процес не тягнемо."""

    def setUp(self):
        self.addCleanup(self._http_connection_untouched)      # реєструється ПЕРШИМ: очищення йдуть у зворотному порядку, тож цей іде ОСТАННІМ, після власних очищень тесту
        self.mod = load_script()
        self.sent = []
        self.mod.send = self.sent.append

    def _http_connection_untouched(self):
        leaked = http.client.HTTPConnection is not _HTTP_CONNECTION
        http.client.HTTPConnection = _HTTP_CONNECTION          # спершу повертаємо: одна витічка не ламає наступні модулі
        self.assertFalse(leaked, 'тест залишив http.client.HTTPConnection підміненим: наступні модулі з реальними HTTP-запитами падали б')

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
                return type('R', (), {'status': 200, 'read': lambda s, n=None: (seen.setdefault('read', n), b'{"behavior":"allow","updatedInput":{}}')[1]})()

            def close(self):
                seen['closed'] = seen.get('closed', 0) + 1
        patch = mock.patch.object(self.mod.http.client, 'HTTPConnection', Conn)
        patch.start()
        self.addCleanup(patch.stop)
        with mock_env(DEAI_PORT='1', DEAI_CHAT='a', DEAI_BRIDGE_SECRET='s'):
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
        self.assertEqual((seen['timeout'], seen['after'], seen['read']), (self.mod.CONNECT_TIMEOUT_S, None, self.mod.MAX + 1))
        self.assertLessEqual(self.mod.CONNECT_TIMEOUT_S, 10)

    def test_the_connection_is_closed_on_success_and_on_failure(self):
        closed = []

        class Conn:
            fail = False

            def __init__(self, host, port, timeout=None):
                self.sock = type('S', (), {'settimeout': lambda s, v: None})()

            def connect(self):
                if Conn.fail:
                    raise OSError('refused')

            def request(self, *a):
                pass

            def getresponse(self):
                return type('R', (), {'status': 200, 'read': lambda s, n=None: b'{"behavior":"allow","updatedInput":{}}'})()

            def close(self):
                closed.append(1)
        patch = mock.patch.object(self.mod.http.client, 'HTTPConnection', Conn)
        patch.start()
        self.addCleanup(patch.stop)
        with mock_env(DEAI_PORT='1', DEAI_CHAT='a', DEAI_BRIDGE_SECRET='s'):
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
            Conn.fail = True
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
        self.assertEqual(len(closed), 2)

    def _run(self, text):
        old = self.mod.sys.stdin
        self.mod.sys.stdin = io.StringIO(text)
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old

    def test_an_overlong_line_with_its_id_last_is_denied_by_that_id(self):
        self.mod.MAX = 200
        big = json.dumps({'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'input': {'x': 'y' * 700}}}, 'jsonrpc': '2.0', 'id': 9})
        self._run(big + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 10, 'method': 'ping'}) + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9, 10])
        self.assertEqual(json.loads(self.sent[0]['result']['content'][0]['text'])['behavior'], 'deny')

    def test_the_tail_is_kept_across_chunks_even_when_the_last_chunk_is_tiny(self):
        self.mod.MAX = 200
        n = 700
        while True:                                        # довжина рядка без \n = 201 + 200k: останній шматок це лише \n
            body = json.dumps({'method': 'tools/call', 'params': {'x': 'y' * n}, 'jsonrpc': '2.0', 'id': 9})
            if len(body) % 200 == 1:
                break
            n += 1
        self._run(body + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9])

    def test_a_nested_id_in_the_head_is_never_taken_for_the_call_id(self):
        self.mod.MAX = 200
        big = json.dumps({'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'input': {'id': 7, 'x': 'y' * 700}}}, 'jsonrpc': '2.0', 'id': 9})
        self._run(big + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9])
        self.sent.clear()
        nested_only = json.dumps({'method': 'tools/call', 'params': {'arguments': {'input': {'id': 7, 'x': 'y' * 700}}}})
        self._run(nested_only + '\n')
        self.assertEqual(self.sent, [], 'без id на верхньому рівні нікому нічого не відповідаємо')
        tail_nested = json.dumps({'method': 'tools/call', 'params': {'arguments': {'input': {'x': 'y' * 700, 'id': 7}}}})
        self._run(tail_nested + '\n')
        self.assertEqual(self.sent, [], 'id у кінці, але вкладений: не відповідаємо')

    def test_a_nested_object_ending_in_an_id_does_not_steal_the_deny_of_an_overlong_call(self):
        self.mod.MAX = 200
        line = ('{"method": "tools/call", "jsonrpc": "2.0", "params": {"name": "approve", "arguments": {"input": {"x": "' + 'y' * 700 + '", "id": 99}}}, "id": 9}')
        self.assertTrue(line.endswith('"id": 99}}}, "id": 9}'))
        self._run(line + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9])
        self.assertEqual(json.loads(self.sent[0]['result']['content'][0]['text'])['behavior'], 'deny')

    def test_stdio_is_switched_to_utf8_with_unix_newlines(self):
        calls = {}

        def spy(name, base):
            class S(base):
                def reconfigure(self, **kw):
                    calls[name] = kw
            return S

        old_in, old_out = self.mod.sys.stdin, self.mod.sys.stdout
        self.mod.sys.stdin, self.mod.sys.stdout = spy('in', io.StringIO)(''), spy('out', io.StringIO)()
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin, self.mod.sys.stdout = old_in, old_out
        self.assertEqual(calls, {'in': {'encoding': 'utf-8', 'errors': 'replace'}, 'out': {'encoding': 'utf-8', 'newline': '\n'}})

    def test_a_write_to_a_gone_client_is_swallowed(self):
        def broken(obj):
            raise BrokenPipeError('gone')
        self.mod.send = broken
        self.mod.ask_canvas = lambda a: self.mod.deny_text()
        self.mod.call(1, {'arguments': {}})                # не кидає: інакше потік-демон падає з трасуванням

    def test_a_write_after_stdout_was_closed_is_swallowed(self):
        def closed(obj):
            raise ValueError('I/O operation on closed file')
        self.mod.send = closed
        self.mod.ask_canvas = lambda a: self.mod.deny_text()
        self.mod.call(1, {'arguments': {}})

    def test_an_allow_without_a_dict_updated_input_is_a_denial(self):
        for body in ({'behavior': 'allow'}, {'behavior': 'allow', 'updatedInput': None}, {'behavior': 'allow', 'updatedInput': 'x'}):
            c = Canvas(body=body)
            with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
                out = json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}}))
            c.stop()
            self.assertEqual(out['behavior'], 'deny', body)
        c = Canvas(body={'behavior': 'deny', 'message': 'no'})
        with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
            self.assertEqual(json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})), {'behavior': 'deny', 'message': 'no'})
        c.stop()


class Process(unittest.TestCase):
    def test_closing_stdin_ends_the_process_even_with_a_call_nobody_answers(self):
        import socket
        srv = socket.socket()
        srv.bind(('127.0.0.1', 0))
        srv.listen(1)
        self.addCleanup(srv.close)
        got = threading.Event()
        held = []

        def accept():
            conn, _ = srv.accept()
            held.append(conn)
            conn.recv(65536)
            got.set()
        threading.Thread(target=accept, daemon=True).start()
        self.addCleanup(lambda: [c.close() for c in held])
        s = Server(self, srv.getsockname()[1])
        s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'Write', 'input': {}}})
        self.assertTrue(got.wait(5), 'запит дійшов до «канваса», який мовчить')
        s.p.stdin.close()
        self.assertEqual(s.p.wait(3), 0)

    def test_a_failing_canvas_never_puts_the_secret_on_stdout_or_stderr(self):
        secret = 'sec-LEAK-CHECK-9f3a7c'
        c = Canvas()
        dead = c.port
        c.stop()
        for target in (dead, None):
            canvas = Canvas(status=500, body={'behavior': 'allow', 'updatedInput': {}}) if target is None else None
            s = Server(self, target if target is not None else canvas.port, {'DEAI_BRIDGE_SECRET': secret})
            r = s.call({'tool_name': 'Write', 'input': {}})
            self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'deny')
            s.p.stdin.close()
            out, err = s.p.stdout.read(), s.p.stderr.read()
            s.p.wait(5)
            self.assertNotIn(secret.encode(), out + err)
            self.assertNotIn(secret, json.dumps(r))
            if canvas:
                canvas.stop()


class Utf8Stdio(unittest.TestCase):
    def test_a_malformed_stdin_byte_does_not_end_the_bridge(self):
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        bad = b'{"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "approve", "arguments": {"tool_name": "Write", "input": {"t": "a\xffb"}}}}\n'
        s.p.stdin.write(bad)
        s.p.stdin.flush()
        r = s.read()
        self.assertEqual(r['id'], 4)
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['updatedInput'], {'t': 'a\ufffdb'})
        s.send('ping')
        self.assertEqual(s.read()['result'], {})
        self.assertIsNone(s.p.poll(), 'міст живий')

    def test_non_ascii_round_trips_under_the_c_locale(self):
        text = 'Запис «ґанок» ✓ — тест'
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port, {'LC_ALL': 'C', 'LANG': 'C', 'PYTHONUTF8': '0', 'PYTHONCOERCECLOCALE': '0'}, drop=('PYTHONIOENCODING', 'LC_CTYPE'))
        s.p.stdin.write((json.dumps({'jsonrpc': '2.0', 'id': 5, 'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'tool_name': 'Write', 'input': {'t': text}}}}, ensure_ascii=False) + '\n').encode('utf-8'))
        s.p.stdin.flush()
        r = s.read()
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['updatedInput'], {'t': text})
        self.assertEqual(c.seen[0][3]['input']['t'], text)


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
