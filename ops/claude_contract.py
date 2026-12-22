#!/usr/bin/env python3
"""Перевірка домовленостей зі СПРАВЖНІМ `claude` (спека A9). Людина запускає її РУКАМИ; жоден тест і жодна дія канваса її не кличуть.

    python3 -B ops/claude_contract.py --run [--claude ШЛЯХ]

Витрачає кілька коротких ходів плану й бере ваш власний вхід `claude`. Працює в порожній тимчасовій теці: ваших проєктів не чіпає. Перевіряє лише те, на чому
стоїть Deai: поля `init` і `result`, картинку в повідомленні, `--effort`, `--resume` і дві команди меню «/» — і показує рядком, що з цього не так."""
import argparse
import base64
import json
import os
import queue
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_runner  # noqa: E402 — те саме очищення рядків, що в канвасі: перевіряємо, що дійде до Deai, а не лише що прийшло

FLAGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']
INIT_KEYS = ('session_id', 'model', 'permissionMode', 'tools', 'slash_commands')
RESULT_KEYS = ('subtype', 'is_error', 'session_id', 'usage', 'total_cost_usd')
#: Один білий піксель PNG: перевіряється лише те, що блок `image` приймають.
PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWkHegAAAABJRU5ErkJggg=='
TIMEOUT_S = 180


class Session:
    def __init__(self, argv, cwd, timeout=TIMEOUT_S):
        self.timeout = timeout
        self.proc = subprocess.Popen(argv, cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding='utf-8')
        self.lines = queue.Queue()
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()

    def _read(self):
        for line in self.proc.stdout:
            self.lines.put(line)
        self.lines.put(None)

    def turn(self, content):
        """Один рядок користувача → усі рядки відповіді до `result` включно."""
        self.proc.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': content}}) + '\n')
        self.proc.stdin.flush()
        out = []
        while True:
            line = self.lines.get(timeout=self.timeout)
            if line is None:
                raise RuntimeError('the process ended before a result line')
            try:
                obj = json.loads(line)
            except ValueError:
                continue
            out.append(obj)
            if obj.get('type') == 'result':
                return out

    def close(self):
        try:
            self.proc.stdin.close()
            self.proc.wait(timeout=30)
        except (OSError, subprocess.TimeoutExpired):
            self.proc.kill()
            self.proc.wait()
        self.reader.join(timeout=5)
        self.proc.stdout.close()


def first(rows, kind, subtype=None):
    return next((r for r in rows if r.get('type') == kind and (subtype is None or r.get('subtype') == subtype)), None)


def missing(obj, keys):
    return [k for k in keys if not obj or k not in obj]


def answered(rows):
    res = first(rows, 'result')
    return bool(res) and res.get('is_error') is False


def compacted(rows):
    """Або межа з `trigger: manual`, яку пропускає очищення Deai, або пояснення в тексті `result` («нема що стискати»)."""
    line = first(rows, 'system', 'compact_boundary')
    if line:
        clean = agent_runner.clean_line(line)
        return bool(clean) and clean['compact_metadata'].get('trigger') == 'manual'
    res = first(rows, 'result')
    return bool(res) and isinstance(res.get('result'), str) and bool(res['result'].strip())


def ran_as_command(rows):
    """Чи відповідь схожа на виконану `/context` (її заголовок), а не на розмову про неї."""
    said = [b.get('text', '') for r in rows if r.get('type') == 'assistant' for b in (r.get('message') or {}).get('content') or [] if isinstance(b, dict)]
    said.append((first(rows, 'result') or {}).get('result') or '')
    return any('Context Usage' in str(s) for s in said)


def run(argv, cwd, out=print, timeout=TIMEOUT_S):
    """→ кількість невдалих перевірок."""
    failed = []

    def check(name, ok):
        out(f'{"ok  " if ok else "FAIL"} {name}')
        if not ok:
            failed.append(name)

    one = Session(argv + FLAGS, cwd, timeout)
    try:
        rows = one.turn('Reply with the word OK.')
        init, res = first(rows, 'system', 'init'), first(rows, 'result')
        check(f'init fields (missing: {missing(init, INIT_KEYS)})', not missing(init, INIT_KEYS))
        check('init lists compact and context', {'compact', 'context'} <= set((init or {}).get('slash_commands') or []))
        check(f'result fields (missing: {missing(res, RESULT_KEYS)})', not missing(res, RESULT_KEYS))
        session = (init or {}).get('session_id')
        context = one.turn('/context')
        check('/context answers with an assistant message', bool(first(context, 'assistant')))
        check('/compact draws a boundary or says why not', compacted(one.turn('/compact')))
        # не перевірка, а факт: Deai і так не ставить такий текст у блоці першим
        listed = one.turn([{'type': 'text', 'text': '/context'}])
        out(f'note a list of blocks whose text starts with "/" {"ran as a command" if ran_as_command(listed) else "was read as an ordinary message"}')
        image = [{'type': 'text', 'text': 'Reply with the word OK.'}, {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PIXEL}}]
        check('an image block is accepted', answered(one.turn(image)))
    finally:
        one.close()
    two = Session(argv + FLAGS + ['--resume', str(session), '--effort', 'low'], cwd, timeout)
    try:
        check('--resume with --effort answers', answered(two.turn('Reply with the word OK.')))
    except (RuntimeError, OSError, queue.Empty):
        check('--resume with --effort answers', False)
    finally:
        two.close()
    out(f'{len(failed)} failed')
    return len(failed)


def main(args=None):
    p = argparse.ArgumentParser(description='Check the contract with the real claude. Run by hand.')
    p.add_argument('--run', action='store_true', help='really start claude (spends a few short turns of your plan)')
    p.add_argument('--claude', default='claude', help='path to the claude program')
    p.add_argument('--claude-argv', help=argparse.SUPPRESS)          # шов тесту: початок команди як JSON-список
    a = p.parse_args(args)
    if not a.run:
        p.print_help()
        print('\nNothing was started: add --run.')
        return 2
    argv = json.loads(a.claude_argv) if a.claude_argv else [a.claude]
    with tempfile.TemporaryDirectory(prefix='deai-contract-') as cwd:
        try:
            return 1 if run(argv, cwd) else 0
        except (RuntimeError, OSError, queue.Empty) as e:
            print(f'FAIL the check could not finish: {type(e).__name__}')
            return 1


if __name__ == '__main__':
    sys.exit(main())
