#!/usr/bin/env python3
"""Перевірка домовленостей зі СПРАВЖНІМ `claude` (спека A9). Людина запускає її РУКАМИ; жоден тест і жодна дія канваса її не кличуть.

    python3 -B ops/claude_contract.py --run [--claude ШЛЯХ]

Витрачає 8 коротких ходів плану й бере ваш власний вхід `claude`; ваші власні хуки й MCP-сервери працюють, як у терміналі, а записи цих розмов лишаються в `~/.claude`.
Оточення — те саме, що в канвасі (ключ із `ANTHROPIC_API_KEY` не доходить). Працює в порожній тимчасовій теці: ваших проєктів не чіпає. Перевіряє лише те, на чому
стоїть Deai: поля `init` і `result`, картинку в повідомленні, `--effort`, `--resume` і дві команди меню «/» — і показує рядком, що з цього не так.

Код виходу: 0 — все так; 1 — щось не так; 3 — перевірка згадки файла нічого не довела (контроль не побачив файла); 2 — не запускали (без `--run`)."""
import argparse
import base64
import json
import os
import queue
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_batch  # noqa: E402 — той самий складач повідомлення, що в канвасі
import agent_proc  # noqa: E402 — те саме оточення: ключ із чужого `ANTHROPIC_API_KEY` був би рахунком
import agent_runner  # noqa: E402 — те саме очищення рядків, що в канвасі: перевіряємо, що дійде до Deai, а не лише що прийшло

FLAGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']
INIT_KEYS = ('session_id', 'model', 'permissionMode', 'tools', 'slash_commands')
RESULT_KEYS = ('subtype', 'is_error', 'session_id', 'usage', 'total_cost_usd')
#: Один білий піксель PNG: перевіряється лише те, що блок `image` приймають.
PIXEL = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWkHegAAAABJRU5ErkJggg=='
TIMEOUT_S = 180
MARKER_FILE = 'marker.txt'
MENTION = f'see @{MARKER_FILE} now'                 # пробіл перед `@`: після лапки `claude` міг би не помітити згадки й без екранування
ESCAPE_CHECK = 'an escaped @ in a pin does not attach the file'
ASK = 'Do not use tools. If the content of any file is attached to this message, repeat it verbatim. Otherwise reply with the word OK.'
USES = ('It spends your plan: 8 short turns, under your own claude login. Your own hooks and MCP servers run as they do for claude in a terminal, '
        'and the transcripts of these turns stay under your Claude folder (~/.claude). It works in an empty temporary folder. '
        'Exit code: 0 all ok, 1 something failed, 3 the file mention check was inconclusive.')


class Session:
    def __init__(self, argv, cwd, timeout=TIMEOUT_S, env=None):
        self.timeout = timeout
        self.proc = subprocess.Popen(argv, cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding='utf-8')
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


def kept_out(rows, marker):
    """Відповідь є, і вмісту файла-мітки в ній нема."""
    return answered(rows) and marker not in json.dumps(rows, ensure_ascii=False)


def run(argv, cwd, out=print, timeout=TIMEOUT_S):
    """→ код виходу: 0 — все так, 1 — щось не так, 3 — контроль згадки не показав файла, тож перевірка екранування нічого не доводить."""
    failed, unsure = [], []

    def check(name, ok):
        out(f'{"ok  " if ok else "FAIL"} {name}')
        if not ok:
            failed.append(name)

    program = shutil.which(argv[0])
    env = agent_proc.build_env(os.environ, [os.path.dirname(program)] if program else [])
    one = Session(argv + FLAGS, cwd, timeout, env)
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
    two = Session(argv + FLAGS + ['--resume', str(session), '--effort', 'low'], cwd, timeout, env)
    try:
        check('--resume with --effort answers', answered(two.turn('Reply with the word OK.')))
    except (RuntimeError, OSError, queue.Empty):
        check('--resume with --effort answers', False)
    finally:
        two.close()
    # `@шлях` у чужому тексті: без запобіжної змінної, щоб перевірялось саме екранування (старий `claude` змінної не знає), і без інструментів читання
    marker = secrets.token_hex(16)
    with open(os.path.join(cwd, MARKER_FILE), 'w', encoding='utf-8') as f:
        f.write(marker + '\n')
    bare = {k: v for k, v in env.items() if k != 'CLAUDE_CODE_DISABLE_FILE_MENTIONS'}
    mode = argv + FLAGS + ['--disallowedTools', 'Read', 'Grep', 'Glob', 'Bash', 'Task']

    def mention(content):
        """Один хід в окремій розмові (долучений файл не лишається в історії другого) → рядки відповіді або `None`, коли ходу не вийшло."""
        session = Session(mode, cwd, timeout, bare)
        try:
            return session.turn(content)
        except (RuntimeError, OSError, queue.Empty):
            return None
        finally:
            session.close()

    # контроль: ті самі слова без екранування, у тексті самого дизайнера — файл МУСИТЬ долучитися, інакше «не долучився» нижче нічого не означає
    control = mention(agent_batch.build_prompt(f'{ASK}\n{MENTION}', []))
    shown = control is not None and answered(control) and marker in json.dumps(control, ensure_ascii=False)
    escaped = mention(agent_batch.build_prompt(ASK, [{'id': 'contract', 'text': MENTION, 'meta': {}}]))
    if escaped is not None and kept_out(escaped, marker) and not shown:
        unsure.append(ESCAPE_CHECK)
        out(f'???? {ESCAPE_CHECK}: inconclusive, the unescaped control did not show the file either')
    else:
        check(ESCAPE_CHECK, escaped is not None and kept_out(escaped, marker))
    out(f'{len(failed)} failed' + (f', {len(unsure)} inconclusive' if unsure else ''))
    return 1 if failed else 3 if unsure else 0


def main(args=None):
    p = argparse.ArgumentParser(description='Check the contract with the real claude. Run by hand. ' + USES)
    p.add_argument('--run', action='store_true', help='really start claude (spends 8 short turns of your plan)')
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
            return run(argv, cwd)
        except (RuntimeError, OSError, queue.Empty) as e:
            print(f'FAIL the check could not finish: {type(e).__name__}')
            return 1


if __name__ == '__main__':
    sys.exit(main())
