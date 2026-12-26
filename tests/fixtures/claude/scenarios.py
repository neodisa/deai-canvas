"""Сценарії фальшивого `claude` (спека A9) і допоміжні функції, що ставлять його в тест. Написані вручну за формами спайку 11.12 і вже очищені:
`<TASK>` замість шляху, фіксований id сесії, жодної пошти справжнього акаунта (маркер `ACCOUNT-MARKER` лише в сценарії `account` — перевірка, що він не просочується).

Сценарій — JSON: `turns` (хід за ходом; i-й рядок користувача грає i-й хід, останній повторюється), `init` (перекриття полів `system/init`), `init_at`
(`turn` — типово — чи `start`), `resume` (`gone`: сесії нема), `ignore_int`, `ignore_term`, `int_delay` (секунд до виходу після SIGINT), `denials` (у `result` є відмовлені виклики). Дії ходу: `text`, `thinking`, `tool` (`permission: true` кличе міст),
`ask`, `wait` (до SIGINT), `hold` (до файла `<журнал>.release`), `sleep`, `crash`, `no_result`, `raw`, `huge`, `unknown`, `account`, `rate`, `bgshell`, `spawn_http` (онук через `sh` шле POST на канвас, як хук; відповідь — рядок `http` у журнал; див. `hook_calls`), `result` (помилка ходу).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FAKE = os.path.join(HERE, 'fake_claude.py')
SID = '00000000-0000-4000-8000-0000000000a1'


def text(*chunks):
    return {'op': 'text', 'chunks': list(chunks)}


def write_tool(tid='toolu_1', name='Write', path='<TASK>/a.css', permission=True):
    return {'op': 'tool', 'id': tid, 'name': name, 'input': {'file_path': path, 'content': 'x'}, 'permission': permission, 'result': 'File created'}


QUESTIONS = [{'question': 'Which style?', 'header': 'Style', 'multiSelect': False,
              'options': [{'label': 'accent', 'description': 'solid'}, {'label': 'ghost', 'description': 'outline'}]},
             {'question': 'Where?', 'header': 'Where', 'multiSelect': True,
              'options': [{'label': 'header', 'description': ''}, {'label': 'footer', 'description': ''}]}]

SCENARIOS = {
    'handshake': {'turns': [[text('Hello')]]},
    'mention_ok': {'mentions': 'at', 'turns': [[text('Hello')]]},          # `@файл` у повідомленні долучає файл, доки нема запобіжної змінної
    'mention_leaks': {'mentions': 'escaped', 'turns': [[text('Hello')]]},  # вада: долучає і `\\u0040файл`
    'turn_text': {'turns': [[{'op': 'thinking', 'text': 'hmm'}, {'op': 'tool', 'id': 'toolu_r', 'name': 'Read', 'input': {'file_path': '<TASK>/index.html'}, 'result': 'html'},
                             text('Done ', 'it')]]},
    'init_start': {'init_at': 'start', 'turns': [[text('Hello')]]},
    'perm_slow': {'turns': [[write_tool(), {'op': 'sleep', 's': 1.5}, text('ok')]]},
    'slow_abort': {'int_delay': 0.6, 'turns': [[text('x'), {'op': 'wait'}]]},
    'denials': {'denials': True, 'turns': [[text('x')]]},
    'mute': {'turns': [[{'op': 'thinking', 'text': 'hmm'}]]},          # хід без жодного слова
    'two_turns': {'turns': [[text('one')], [text('two')]]},
    'perm_write': {'turns': [[write_tool(), text('ok')]]},
    'perm_two_writes': {'turns': [[write_tool('toolu_1'), write_tool('toolu_2', path='<TASK>/b.css'), text('ok')]]},
    'perm_outside': {'turns': [[write_tool(path='/etc/deai-outside.txt'), text('ok')]]},
    'perm_deai': {'turns': [[{'op': 'tool', 'id': 'toolu_d', 'name': 'mcp__deai__state', 'input': {}, 'permission': True, 'result': 'state'}, text('ok')]]},
    'perm_flow_edit': {'turns': [[{'op': 'tool', 'id': 'toolu_f', 'name': 'mcp__deai__flow_edit', 'input': {'x': 1}, 'permission': True, 'result': 'edited'}, text('ok')]]},
    'perm_two_turns': {'turns': [[write_tool('toolu_1'), text('one')], [write_tool('toolu_2', path='<TASK>/b.css'), text('two')]]},
    'ask': {'turns': [[{'op': 'ask', 'id': 'toolu_q', 'questions': QUESTIONS}, text('ok')]]},
    'long': {'turns': [[text('start'), {'op': 'wait'}], [text('after')]]},
    'long_second': {'turns': [[text('one')], [text('start'), {'op': 'wait'}]]},     # перший хід дає кільце контексту, другий тримає «Зупинити»
    'long_perm': {'turns': [[write_tool(), {'op': 'wait'}], [text('after')]]},
    'crash': {'turns': [[text('x'), {'op': 'crash'}]]},
    'no_result': {'turns': [[text('x'), {'op': 'no_result'}]]},
    'auth_error': {'turns': [[{'op': 'result', 'error': 'auth'}]]},
    'limit_error': {'turns': [[{'op': 'rate', 'status': 'rejected'}, {'op': 'result', 'error': 'limit'}]]},
    'billing_error': {'turns': [[{'op': 'result', 'error': 'billing'}]]},
    'rate_warn': {'turns': [[{'op': 'rate', 'status': 'allowed_warning', 'resets': 7200}, text('x')]]},
    'rate_out': {'turns': [[{'op': 'rate', 'status': 'rejected', 'resets': 7200}, text('x')]]},
    'rate_then_odd': {'turns': [[{'op': 'rate', 'status': 'rejected'}, text('x')], [{'op': 'result', 'error': 'other'}]]},
    'odd_error': {'turns': [[{'op': 'result', 'error': 'other'}]]},
    'rate_other': {'turns': [[{'op': 'rate', 'status': 'rejected'}, {'op': 'result', 'error': 'other'}]]},
    'slow_turn': {'turns': [[text('x'), {'op': 'sleep', 's': 0.8}]]},
    'gone': {'resume': 'gone', 'turns': [[text('x')]]},
    'noise': {'turns': [[{'op': 'raw', 'data': 'not json'}, {'op': 'raw', 'data': '[1,2]'}, {'op': 'unknown', 'type': 'zzz'}, {'op': 'huge', 'size': 3000},
                         {'op': 'account'}, text('ok')]]},
    'bg_shell': {'turns': [[{'op': 'bgshell'}, {'op': 'wait'}]]},
    'bg_crash': {'turns': [[{'op': 'bgshell'}, {'op': 'sleep', 's': 0.4}, {'op': 'crash'}]]},
    'bg_hold': {'turns': [[{'op': 'bgshell', 'hold': True}, {'op': 'wait'}]]},
    'init_other_model': {'init': {'model': 'claude-other'}, 'turns': [[text('x')]]},
    'init_other_mode': {'init': {'permissionMode': 'bypassPermissions'}, 'turns': [[text('x')]]},
    'ignore_int': {'ignore_int': True, 'turns': [[{'op': 'wait'}]]},
    'ignore_both': {'ignore_int': True, 'ignore_term': True, 'turns': [[{'op': 'wait'}]]},
    # хід стоїть, доки тест не створить файл `<журнал>.release`: за цей час тест (агент) закриває пін через MCP, годинник нічого не вирішує.
    # Файл-мітка лишається на диску, тож затримка одноразова на журнал: другий запуск із тим самим журналом уже не тримає хід.
    'silent_turn': {'turns': [[]]},                 # звичайний хід без жодного тексту: є лише `result`
    'compact_nothing': {'mentions': 'at', 'compact': 'nothing', 'turns': [[text('Hello')]]},
    'compact_hold': {'command_hold': True, 'turns': [[text('Hello')]]},
    'compact_auto': {'turns': [[text('Before'), {'op': 'boundary'}, text('After')]]},
    'hold_release': {'turns': [[text('Working'), {'op': 'hold'}, text('Done.')]]},
}


def hook_calls(space):
    """Хід, у якому «хуки» агента (онуки через `sh`) б'ють по канвасу: `/api/autosync` і удар хука `prompt` простору `space`; відповіді лягають у журнал
    (рядки `kind: http`). Хід закінчується текстом, коли обидва виклики відповіли."""
    return {'turns': [[{'op': 'spawn_http', 'path': '/api/autosync', 'body': {}, 'tag': 'autosync'},
                       {'op': 'spawn_http', 'path': '/api/agent-state/claude/prompt/' + space, 'body': {'session_id': 'hook-sess'}, 'tag': 'beat'},
                       text('Done.')]]}


def without_standing_rule(argv):
    """Прапори запуску без сталого правила «спитай про відповідь і закриття»: воно є в кожній розмові, і його перевіряє `TeamConversation`."""
    if '--settings' not in argv:
        return argv
    i = argv.index('--settings') + 1
    said = json.loads(argv[i])
    rules = said.get('permissions', {})
    if rules.get('ask') == ['mcp__deai__comment_reply', 'mcp__deai__comment_resolve']:
        del rules['ask']
    if not rules:
        said.pop('permissions', None)
    return argv[:i - 1] + argv[i + 1:] if not said else argv[:i] + [json.dumps(said, separators=(',', ':'))] + argv[i + 1:]


def write_scenario(dirpath, name_or_dict):
    """Записує сценарій у `dirpath` і повертає шлях."""
    doc = SCENARIOS[name_or_dict] if isinstance(name_or_dict, str) else name_or_dict
    path = os.path.join(dirpath, (name_or_dict if isinstance(name_or_dict, str) else 'custom') + '.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(doc, f)
    return path


def seam_argv(scenario_path, log, bgpid=None):
    """Початок команди для `Deps.launch_argv` / `DEAI_AGENT_CLAUDE_CMD`: бігун допише прапори `claude` після `--`."""
    argv = [sys.executable, '-B', FAKE, scenario_path, '--log', log]
    if bgpid:
        argv += ['--bgpid', bgpid]
    return argv + ['--']


def install(bindir, scenario_path, log):
    """Ставить виконуваний `claude` у `bindir` (обгортка над фальшивим): так його знаходить справжній пошук у PATH. Повертає шлях."""
    os.makedirs(bindir, exist_ok=True)
    path = os.path.join(bindir, 'claude')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('#!/bin/sh\nexec "%s" -B "%s" "%s" --log "%s" -- "$@"\n' % (sys.executable, FAKE, scenario_path, log))
    os.chmod(path, 0o755)
    return path
