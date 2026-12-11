#!/usr/bin/env python3
"""Міст дозволів Deai: stdio-сервер MCP, який `claude` кличе як `--permission-prompt-tool` (`mcp__deai_perm__approve`). stdlib.

Кожен виклик `approve {tool_name, input, tool_use_id}` пересилається на локальний канвас (`POST /api/agent/bridge`) із секретом чату. Виклик
БЛОКУЄТЬСЯ, поки дизайнер не відповість (власного тайм-ауту нема), і повертає відповідь канваса дослівно ОДНИМ текстовим блоком. Канвас недоступний,
відповів не 200 чи не JSON-ом — відмова з простим повідомленням, ніколи не дозвіл. Оточення: DEAI_PORT, DEAI_CHAT, DEAI_BRIDGE_SECRET.
"""
import http.client
import json
import os
import re
import sys
import threading

MAX = 20 * 1024 * 1024                   # один рядок stdin і одна відповідь канваса: більше — відмова, а не пів гігабайта в памʼяті
CONNECT_TIMEOUT_S = 10                   # лише на зʼєднання; на відповідь тайм-ауту нема (людина думає скільки треба)
ID_RE = re.compile(r'"id"\s*:\s*(\d+|"[^"\\]{1,64}")')
DENY_TEXT = 'Deai could not ask the designer'
TOOL = {'name': 'approve', 'description': 'Ask the designer whether a tool call may run',
        'inputSchema': {'type': 'object', 'properties': {'tool_name': {'type': 'string'}, 'input': {'type': 'object'},
                                                         'tool_use_id': {'type': 'string'}}, 'required': ['tool_name', 'input']}}
OUT_LOCK = threading.Lock()


def send(obj):
    with OUT_LOCK:
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()


def deny_text():
    return json.dumps({'behavior': 'deny', 'message': DENY_TEXT})


def ask_canvas(arguments):
    """Текст відповіді канваса (JSON `{behavior: …}`) або відмова. Нічого з мережевих деталей назовні не просочується."""
    try:
        port = int(os.environ['DEAI_PORT'])
        headers = {'Content-Type': 'application/json', 'X-Deai-Chat': os.environ['DEAI_CHAT'], 'X-Deai-Bridge-Secret': os.environ['DEAI_BRIDGE_SECRET']}
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=CONNECT_TIMEOUT_S)
        conn.connect()
        conn.sock.settimeout(None)            # чекаємо людину скільки треба
        conn.request('POST', '/api/agent/bridge', json.dumps(arguments), headers)
        resp = conn.getresponse()
        raw = resp.read(MAX + 1)
        if len(raw) > MAX:
            return deny_text()
        text = raw.decode('utf-8')
        if resp.status != 200 or json.loads(text).get('behavior') not in ('allow', 'deny'):
            return deny_text()
        return text
    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова
        return deny_text()


def call(mid, params):
    args = params.get('arguments') if isinstance(params, dict) and isinstance(params.get('arguments'), dict) else {}
    send({'jsonrpc': '2.0', 'id': mid, 'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}]}})


def handle(msg):
    mid, method = msg.get('id'), msg.get('method')
    if method == 'initialize':
        proto = (msg.get('params') or {}).get('protocolVersion', '2025-06-18')
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'protocolVersion': proto, 'capabilities': {'tools': {}},
                                                      'serverInfo': {'name': 'deai_perm', 'version': '1'}}})
    elif method == 'tools/list':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'tools': [TOOL]}})
    elif method == 'tools/call':
        if (msg.get('params') or {}).get('name') != 'approve':
            send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32602, 'message': 'unknown tool'}})
        else:                                  # паралельні виклики інструментів: кожен чекає в своєму потоці
            threading.Thread(target=call, args=(mid, msg.get('params')), daemon=True).start()
    elif method == 'ping':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {}})
    elif mid is not None:
        send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32601, 'message': 'method not found'}})


def too_long(head):
    """Рядок довший за `MAX`: решту вичитано й відкинуто; на виклик відповідаємо відмовою, коли в початку рядка видно id."""
    m = ID_RE.search(head[:512])
    if m:
        send({'jsonrpc': '2.0', 'id': json.loads(m.group(1)), 'result': {'content': [{'type': 'text', 'text': deny_text()}]}})


def main():
    while True:
        line = sys.stdin.readline(MAX + 1)
        if not line:
            break
        if len(line) > MAX:
            head = line
            while line and not line.endswith('\n'):
                line = sys.stdin.readline(MAX)
            too_long(head)
            continue
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if isinstance(msg, dict):
            handle(msg)
    # stdin закрито: чекаємо виклики, що ще чекають людину, не варто — `claude` пішов, відповідати нікому


if __name__ == '__main__':
    main()
