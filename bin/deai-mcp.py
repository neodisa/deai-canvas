#!/usr/bin/env python3
"""Сервер MCP «deai» (план Б підключення агентів): інструменти Deai Canvas для агента цього простору.

Запускає сам клієнт агента (stdio): `python3 <deai>/bin/deai-mcp.py [--space <space-id>]`. Без `--space` простір — той, у чиїй теці
лежить поточна тека процесу. Порт канваса — `DEAI_PORT` > `<DEAI_HOME>/canvas.json` > 8765, на кожен виклик: канвас можна
перезапустити, не чіпаючи клієнта. stdout — лише MCP; усе інше (зокрема друк `inbox.py`) — у stderr чи буфер. stdlib, Python 3.9.
"""
import argparse
import importlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
sys.path.insert(0, os.path.join(ROOT, 'bin'))

import canvas_info  # noqa: E402
import mcp_proto  # noqa: E402
import mcp_tools  # noqa: E402

INSTRUCTIONS = os.path.join(ROOT, 'app', 'templates', 'mcp-instructions.md')


def version():
    """Версія Deai з `package.json` (те саме джерело, що `updater.current_version`)."""
    try:
        with open(os.path.join(ROOT, 'package.json'), encoding='utf-8') as fh:
            return str(json.load(fh).get('version') or 'unknown')
    except (OSError, ValueError, AttributeError):
        return 'unknown'


def main(argv=None, stdin=None, stdout=None):
    ap = argparse.ArgumentParser(prog='deai-mcp.py', description='Deai Canvas MCP server (stdio)')
    ap.add_argument('--space', help='space id; default: the space whose folder holds the current folder')
    a = ap.parse_args(argv)
    proto_out = stdout or sys.stdout
    sys.stdout = sys.stderr                     # stdout — лише протокол: випадковий друк піде в журнал клієнта
    home = os.environ.get('DEAI_HOME') or os.path.join(os.path.expanduser('~'), '.deai')
    canvas = mcp_tools.Canvas(lambda: canvas_info.port(home))
    box = {}

    def inbox():
        if 'm' not in box:
            box['m'] = importlib.import_module('inbox')
        return box['m']
    with open(INSTRUCTIONS, encoding='utf-8') as fh:
        instructions = fh.read().strip()
    server = mcp_proto.Server(name='deai', version=version(), instructions=instructions,
                              tools=mcp_tools.Tools(canvas, inbox, space=a.space))
    mcp_proto.serve_stdio(server, stdin or sys.stdin, proto_out)
    return 0


if __name__ == '__main__':
    sys.exit(main())
