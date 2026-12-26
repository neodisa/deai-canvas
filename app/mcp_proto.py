"""Протокол MCP для `bin/deai-mcp.py` (план Б підключення агентів): stdio, JSON-RPC 2.0 по рядку на повідомлення, дві ери.

- 2026-07-28: без стану — `server/discover`, у КОЖНОМУ запиті `params._meta` з версією протоколу й можливостями клієнта; відповіді
  несуть `resultType: "complete"` (`server/discover` і `tools/list` — ще `ttlMs`, `cacheScope`); чужа версія — `-32022`.
- 2025-11-25 і 2025-06-18: `initialize` → `notifications/initialized` → `tools/list` / `tools/call`; `ping`.

Ера запиту: `server/discover` — нова; `initialize`, `ping` — стара; решта — нова, коли в `_meta` є версія, інакше стара (лише після
`initialize`). Сповіщення не мають відповіді; невідомі — ігноруються.

Інструмент, що чекає (`tools.waiting`), працює у власному потоці, щоб не тримати `ping`, скасування й інші виклики: `notifications/cancelled` і кінець
вводу його будять, `notifications/progress` іде, коли клієнт дав `progressToken`, а відповідь, яку не вдалось віддати, інструмент дізнається
(`Waiting.on_undelivered`). stdlib, Python 3.9.
"""
import json
import threading

MODERN = '2026-07-28'
LEGACY = ('2025-11-25', '2025-06-18')
META_VERSION = 'io.modelcontextprotocol/protocolVersion'
META_CLIENT = 'io.modelcontextprotocol/clientInfo'
META_CAPS = 'io.modelcontextprotocol/clientCapabilities'
META_SERVER = 'io.modelcontextprotocol/serverInfo'
PARSE_ERROR = -32700
INVALID_REQUEST = -32600
METHOD_NOT_FOUND = -32601
INVALID_PARAMS = -32602
INTERNAL_ERROR = -32603
UNSUPPORTED_VERSION = -32022
#: Скільки клієнт може тримати `server/discover` і `tools/list` (набір інструментів міняється лише з версією Deai).
TTL_MS = 3_600_000


def dumps(msg):
    """Одне повідомлення — один рядок: компактний JSON без переносів (`ensure_ascii` — щоб U+2028/2029 теж не стали переносом)."""
    return json.dumps(msg, ensure_ascii=True, separators=(',', ':'))


def _error(mid, code, message, data=None):
    err = {'code': code, 'message': message}
    if data is not None:
        err['data'] = data
    return {'jsonrpc': '2.0', 'id': mid, 'error': err}


def _result(mid, result):
    return {'jsonrpc': '2.0', 'id': mid, 'result': result}


#: Скільки після кінця вводу чекати на потоки, що чекають.
JOIN_S = 10


class Waiting:
    """Один виклик інструмента, що чекає: `cancelled` — клієнт скасував чи пішов; `token` — `progressToken` клієнта (нема — повідомлень не шлемо);
    `client` — `clientInfo.name`, яким клієнт назвався (чи `None`)."""

    def __init__(self, token=None, send=None, client=None):
        self.cancelled = threading.Event()
        self.token = token
        self.client = client
        self._send, self._undo, self._n = send, [], 0

    def progress(self, message):
        if self.token is None:
            return
        self._n += 1
        self._send({'jsonrpc': '2.0', 'method': 'notifications/progress',
                    'params': {'progressToken': self.token, 'progress': self._n, 'message': message}})

    def on_undelivered(self, fn):
        """`fn()` — коли відповідь цього виклику клієнтові не дісталась."""
        self._undo.append(fn)

    def undelivered(self):
        for fn in self._undo:
            try:
                fn()
            except Exception:  # noqa: BLE001 — повернути нема як: тримача врятує перевірка, чи він живий
                pass


def _client_name(info):
    name = info.get('name') if isinstance(info, dict) else None
    return name if isinstance(name, str) else None


def _key(mid):
    return type(mid).__name__, mid                      # `1` і `"1"` — різні запити


class Server:
    """`tools` — обʼєкт з `list()` → `[опис інструмента]` і `call(name, arguments)` → `(результат, is_error)` або `KeyError` для
    невідомого інструмента. `результат` — `{'text': str, 'data': обʼєкт | None, 'image'?: {'data': base64, 'mimeType'}}`."""

    def __init__(self, *, name, version, instructions, tools):
        self.info = {'name': name, 'version': version}
        self.instructions = instructions
        self.tools = tools
        self.initialized = False
        self.client = None

    def handle_line(self, line):
        """Рядок від клієнта → рядок відповіді або `None` (сповіщення, порожній рядок)."""
        if not line.strip():
            return None
        try:
            msg = json.loads(line)
        except (ValueError, RecursionError):
            return dumps(_error(None, PARSE_ERROR, 'Parse error'))
        reply = self.handle(msg)
        return None if reply is None else dumps(reply)

    def waits(self, msg):
        """Чи це виклик інструмента, що чекає."""
        if not (isinstance(msg, dict) and msg.get('method') == 'tools/call' and isinstance(msg.get('params'), dict)):
            return False
        mid = msg.get('id')
        return isinstance(mid, (str, int)) and not isinstance(mid, bool) and msg['params'].get('name') in getattr(self.tools, 'waiting', ())

    def client_of(self, params):
        """Хто кличе: у новій ері клієнт називає себе в `_meta` кожного запиту, у старій — в `initialize`."""
        meta = params.get('_meta')
        return (_client_name(meta.get(META_CLIENT)) if isinstance(meta, dict) else None) or self.client

    def handle(self, msg, waiting=None):
        if not isinstance(msg, dict) or msg.get('jsonrpc') != '2.0' or not isinstance(msg.get('method'), str):
            mid = msg.get('id') if isinstance(msg, dict) else None
            return _error(mid if isinstance(mid, (str, int)) else None, INVALID_REQUEST, 'Invalid Request')
        method = msg['method']
        if 'id' not in msg:                                   # сповіщення: відповіді нема ніколи
            if method == 'notifications/initialized':
                self.initialized = True
            return None
        mid = msg['id']
        if not isinstance(mid, (str, int)) or isinstance(mid, bool):
            return _error(None, INVALID_REQUEST, 'Invalid Request')
        params = msg.get('params', {})
        if not isinstance(params, dict):
            return _error(mid, INVALID_PARAMS, 'params must be an object')
        try:
            return self._dispatch(mid, method, params, waiting)
        except Exception as e:  # noqa: BLE001 — сервер не падає з трасуванням у stdout
            return _error(mid, INTERNAL_ERROR, f'Internal error: {type(e).__name__}')

    def _dispatch(self, mid, method, params, waiting=None):
        if method == 'initialize':
            want = params.get('protocolVersion')
            self.initialized = True
            self.client = _client_name(params.get('clientInfo'))
            return _result(mid, {'protocolVersion': want if want in LEGACY else LEGACY[0], 'capabilities': {'tools': {}},
                                 'serverInfo': dict(self.info), 'instructions': self.instructions})
        if method == 'ping':
            return _result(mid, {})
        if method == 'server/discover':
            bad = self._modern_check(mid, params, required=False)
            if bad:
                return bad
            return _result(mid, {'resultType': 'complete', 'supportedVersions': [MODERN], 'capabilities': {'tools': {}},
                                 '_meta': {META_SERVER: dict(self.info)}, 'instructions': self.instructions,
                                 'ttlMs': TTL_MS, 'cacheScope': 'public'})
        if method not in ('tools/list', 'tools/call'):
            return _error(mid, METHOD_NOT_FOUND, f'Method not found: {method}')
        meta = params.get('_meta')
        modern = isinstance(meta, dict) and META_VERSION in meta
        if modern:
            bad = self._modern_check(mid, params, required=True)
            if bad:
                return bad
        elif not self.initialized:
            return _error(mid, INVALID_PARAMS, f'Missing _meta "{META_VERSION}" (or call initialize first)')
        if method == 'tools/list':
            res = {'tools': self.tools.list()}
            if modern:
                res.update(resultType='complete', ttlMs=TTL_MS, cacheScope='public')
            return _result(mid, res)
        name, args = params.get('name'), params.get('arguments', {})
        if not isinstance(name, str) or not isinstance(args, dict):
            return _error(mid, INVALID_PARAMS, 'tools/call needs "name" and an object "arguments"')
        who = self.client_of(params)
        if who and hasattr(self.tools, 'client'):          # хто бере картку без чекання (`comment_take`); чекання бере імʼя з `Waiting`
            self.tools.client = who[:60]
        try:
            out, is_error = self.tools.call(name, args) if waiting is None else self.tools.call(name, args, waiting)
        except KeyError:
            return _error(mid, INVALID_PARAMS, f'Unknown tool: {name}')
        res = {'content': [{'type': 'text', 'text': out['text']}]}
        if out.get('image'):
            res['content'].append({'type': 'image', 'data': out['image']['data'], 'mimeType': out['image']['mimeType']})
        if out.get('data') is not None:
            res['structuredContent'] = out['data']
        if is_error:
            res['isError'] = True
        if modern:
            res['resultType'] = 'complete'
        return _result(mid, res)

    def _modern_check(self, mid, params, *, required):
        meta = params.get('_meta')
        if not isinstance(meta, dict) or META_VERSION not in meta:
            if not required:
                return None
            return _error(mid, INVALID_PARAMS, f'Missing _meta "{META_VERSION}"')
        v = meta.get(META_VERSION)
        if v != MODERN:
            return _error(mid, UNSUPPORTED_VERSION, 'Unsupported protocol version', {'supported': [MODERN], 'requested': v})
        if required and not isinstance(meta.get(META_CAPS), dict):
            return _error(mid, INVALID_PARAMS, f'Missing _meta "{META_CAPS}"')
        return None


def serve_stdio(server, rfile, wfile):
    """Цикл stdio: рядок → відповідь; кінець вводу — вихід. `wfile` — лише для MCP (журнал — у stderr). Виклики, що чекають, — у своїх потоках;
    пише завжди один за раз."""
    lock, live = threading.Lock(), {}

    def write(text):
        wfile.write(text + '\n')
        wfile.flush()

    def send(msg):
        with lock:
            write(dumps(msg))

    def run(msg, waiting):
        try:
            reply = server.handle(msg, waiting)
            with lock:
                lost = waiting.cancelled.is_set()            # скасоване не відповідаємо: клієнт цієї відповіді вже не чекає
                if not lost and reply is not None:
                    write(dumps(reply))
            if lost:
                waiting.undelivered()                        # без замка: повернення — запит до канваса, а інші повідомлення не чекають
        except Exception:  # noqa: BLE001 — клієнт закрив вихід
            waiting.undelivered()
        finally:
            live.pop(_key(msg['id']), None)

    try:
        for raw in rfile:
            line = raw.decode('utf-8', 'replace') if isinstance(raw, bytes) else raw
            try:
                msg = json.loads(line)
            except (ValueError, RecursionError):
                msg = None
            if isinstance(msg, dict) and msg.get('method') == 'notifications/cancelled' and 'id' not in msg:
                params = msg.get('params')
                rid = params.get('requestId') if isinstance(params, dict) else None
                entry = live.get(_key(rid)) if isinstance(rid, (str, int)) else None
                if entry:
                    entry[0].cancelled.set()
                continue
            if server.waits(msg):
                meta = msg['params'].get('_meta')
                token = meta.get('progressToken') if isinstance(meta, dict) else None
                waiting = Waiting(token if isinstance(token, (str, int)) else None, send, server.client_of(msg['params']))
                thread = threading.Thread(target=run, args=(msg, waiting), daemon=True)
                live[_key(msg['id'])] = (waiting, thread)
                thread.start()
                continue
            out = server.handle_line(line)
            if out is not None:
                with lock:
                    write(out)
    finally:
        left = list(live.values())
        for waiting, _thread in left:
            waiting.cancelled.set()
        for _waiting, thread in left:
            thread.join(JOIN_S)
