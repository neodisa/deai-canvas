"""Протокол MCP для `bin/deai-mcp.py` (план Б підключення агентів): stdio, JSON-RPC 2.0 по рядку на повідомлення, дві ери.

- 2026-07-28: без стану — `server/discover`, у КОЖНОМУ запиті `params._meta` з версією протоколу й можливостями клієнта; відповіді
  несуть `resultType: "complete"` (`server/discover` і `tools/list` — ще `ttlMs`, `cacheScope`); чужа версія — `-32022`.
- 2025-11-25 і 2025-06-18: `initialize` → `notifications/initialized` → `tools/list` / `tools/call`; `ping`.

Ера запиту: `server/discover` — нова; `initialize`, `ping` — стара; решта — нова, коли в `_meta` є версія, інакше стара (лише після
`initialize`). Сповіщення не мають відповіді; невідомі — ігноруються. stdlib, Python 3.9.
"""
import json

MODERN = '2026-07-28'
LEGACY = ('2025-11-25', '2025-06-18')
META_VERSION = 'io.modelcontextprotocol/protocolVersion'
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


class Server:
    """`tools` — обʼєкт з `list()` → `[опис інструмента]` і `call(name, arguments)` → `(результат, is_error)` або `KeyError` для
    невідомого інструмента. `результат` — `{'text': str, 'data': обʼєкт | None, 'image'?: {'data': base64, 'mimeType'}}`."""

    def __init__(self, *, name, version, instructions, tools):
        self.info = {'name': name, 'version': version}
        self.instructions = instructions
        self.tools = tools
        self.initialized = False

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

    def handle(self, msg):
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
            return self._dispatch(mid, method, params)
        except Exception as e:  # noqa: BLE001 — сервер не падає з трасуванням у stdout
            return _error(mid, INTERNAL_ERROR, f'Internal error: {type(e).__name__}')

    def _dispatch(self, mid, method, params):
        if method == 'initialize':
            want = params.get('protocolVersion')
            self.initialized = True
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
        try:
            out, is_error = self.tools.call(name, args)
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
    """Цикл stdio: рядок → відповідь; кінець вводу — вихід. `wfile` — лише для MCP (журнал — у stderr)."""
    for raw in rfile:
        line = raw.decode('utf-8', 'replace') if isinstance(raw, bytes) else raw
        out = server.handle_line(line)
        if out is not None:
            wfile.write(out + '\n')
            wfile.flush()
