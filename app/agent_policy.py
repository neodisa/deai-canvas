"""Політика мосту дозволів і будівник відповідей (спека A3). Чисті функції: нічого не запускають, не пишуть, не читають мережу. stdlib.

Запит мосту — `{tool_name, input, tool_use_id}`. Міст НІКОЛИ не відмовляє сам: автоматично дозволено лише короткий список інструментів
`deai` і те, що дизайнер уже дозволив «Завжди для цього» в цьому чаті; усе інше (і шляхи поза задачею з позначкою) доходить до людини.
`AskUserQuestion` не йде крізь файлову політику: це картка питання.
"""
import json
import os
import re
import unicodedata

#: Режими композера → `--permission-mode` (`bypassPermissions` і `dontAsk` не пропонуємо).
UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto'}
MODE_VALUES = frozenset(UI_MODES.values())
DEFAULT_MODE = 'acceptEdits'
#: Інструменти `deai`, які канвас дозволяє сам (читання й відповіді на піни). `flow_edit`, `iteration_new`, `shoot`, `sync`, `publish` питають.
AUTO_TOOLS = frozenset({'state', 'guide', 'comments', 'flow_edits', 'tasks', 'pages', 'shot', 'comment_reply', 'comment_resolve',
                        'heartbeat', 'show'})
AUTO_SERVER = 'deai'
#: Імʼя інструмента в правилі «Завжди для цього» (звичайні й `mcp__сервер__інструмент`).
TOOL_NAME_RE = re.compile(r'[A-Za-z0-9_.:-]{1,200}')
TOOL_RE = re.compile(r'mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_]+)')
BUTTON_KINDS = ('allow_once', 'allow_always', 'reject_once')
EDIT_TOOLS = frozenset({'Write', 'Edit', 'MultiEdit', 'NotebookEdit'})
READ_TOOLS = frozenset({'Read', 'Glob', 'Grep', 'LS', 'NotebookRead'})
RUN_TOOLS = frozenset({'Bash', 'BashOutput', 'KillShell'})
OPEN_TOOLS = frozenset({'WebFetch', 'WebSearch'})
QUESTION_TOOL = 'AskUserQuestion'
TARGET_MAX = 200
TEXT_MAX = 4000
SKIP_MESSAGE = 'The designer skipped the question.'
DECLINE_MESSAGE = 'The designer declined this action.'
STOP_MESSAGE = 'Stopped by the designer'
UNREACHABLE_MESSAGE = 'Deai could not ask the designer'


class PolicyError(ValueError):
    pass


def clean_text(s, cap=TEXT_MAX):
    """Без керівних і форматних знаків (Unicode `Cc`/`Cf`, крім переносу рядка), не довше `cap`."""
    s = ''.join(ch for ch in str(s if s is not None else '') if ch == '\n' or unicodedata.category(ch) not in ('Cc', 'Cf'))
    return s if len(s) <= cap else s[:cap - 1] + '…'


def tool_parts(name):
    """`(сервер, інструмент)` для `mcp__<сервер>__<інструмент>`; решта — `(None, None)`."""
    m = TOOL_RE.fullmatch(name) if isinstance(name, str) else None
    return (m.group(1), m.group(2)) if m else (None, None)


def inside(path, root):
    """Шлях лежить у `root` (після `realpath`: `..` і симлінки не обходять межу)."""
    try:
        p, r = os.path.realpath(path), os.path.realpath(root)
        return os.path.commonpath([p, r]) == r
    except (ValueError, OSError, TypeError):
        return False


def parse_request(payload):
    """`{tool_name, input, tool_use_id}` з тіла запиту мосту; інакше `PolicyError('bad-request')`."""
    if not isinstance(payload, dict) or not isinstance(payload.get('tool_name'), str) or not payload['tool_name']:
        raise PolicyError('bad-request')
    inp = payload.get('input')
    if inp is None:
        inp = {}
    if not isinstance(inp, dict):
        raise PolicyError('bad-request')
    uid = payload.get('tool_use_id')
    return {'tool_name': payload['tool_name'][:200], 'input': inp, 'tool_use_id': uid[:100] if isinstance(uid, str) else None}


def resolve_path(path, task_dir):
    """Абсолютний шлях виклику: `~` розкривається (Claude Code теж розкриває його), відносний рахується від теки задачі."""
    p = os.path.expanduser(path)
    return p if os.path.isabs(p) else os.path.join(task_dir, p)


def _paths(req):
    inp = req['input']
    out = [inp[k] for k in ('file_path', 'notebook_path', 'path') if isinstance(inp.get(k), str) and inp[k]]
    return out


def is_outside(req, task_dir):
    """Хоч один шлях виклику лежить поза задачею."""
    return any(not inside(resolve_path(p, task_dir), task_dir) for p in _paths(req))


def _other_text(name, inp):
    """Інструмент без файлу й команди (`mcp__пошта__send`, `ExitPlanMode`, `Task`): людина бачить, ЩО йому передали. → (коротка ціль, повний текст)."""
    if not inp:
        return name, name
    if name == 'ExitPlanMode' and isinstance(inp.get('plan'), str):
        return inp['plan'], clean_text(inp['plan'], TEXT_MAX)
    try:
        body = json.dumps(inp, ensure_ascii=False)
    except (TypeError, ValueError):
        body = str(inp)
    return f'{name} {body}', clean_text(body, TEXT_MAX)


def describe(req, task_dir):
    """Картка дозволу: що (`edit|run|open|read|other`), ціль (відносний шлях, команда, адреса чи назва), поза задачею, повний текст."""
    name, inp = req['tool_name'], req['input']
    server, tool = tool_parts(name)
    what = ('edit' if name in EDIT_TOOLS else 'read' if name in READ_TOOLS else 'run' if name in RUN_TOOLS
            else 'open' if name in OPEN_TOOLS else 'other')
    paths, outside = _paths(req), False
    if what in ('edit', 'read') and paths:
        outside = is_outside(req, task_dir)
        first = resolve_path(paths[0], task_dir)
        target = first if outside else os.path.relpath(os.path.realpath(first), os.path.realpath(task_dir))
    elif what == 'run':
        target = inp.get('command') if isinstance(inp.get('command'), str) else name
    elif what == 'open':
        target = inp.get('url') if isinstance(inp.get('url'), str) else inp.get('query') if isinstance(inp.get('query'), str) else name
    elif what in ('edit', 'read'):
        target = '.'
    else:
        target, full_other = _other_text(name, inp)
    full = clean_text(target or '', TEXT_MAX) if what != 'other' else full_other
    card = {'what': what, 'target': clean_text(target or '', TARGET_MAX), 'outside': outside, 'tool': name,
            'server': server, 'toolUseId': req['tool_use_id'], 'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,
            'options': list(BUTTON_KINDS)}
    if what in ('run', 'open') or (what == 'other' and inp):
        card['full'] = full               # людина мусить бачити ВСЮ команду, перш ніж дозволити (до 4000 знаків)
    return card


def decide(req, *, task_dir, always=()):
    """`{'route': 'auto'|'question'|'card', …}`. Міст не відмовляє: `auto` — інструмент `deai` зі списку чи «Завжди для цього» цього чату
    (лише для виклику в межах задачі); `question` — `AskUserQuestion` (розбране питання в `ask`); решта — `card` для людини."""
    name = req['tool_name']
    if name == QUESTION_TOOL:
        return {'route': 'question', 'ask': parse_ask(req['input'])}
    server, tool = tool_parts(name)
    if server == AUTO_SERVER and tool in AUTO_TOOLS:
        return {'route': 'auto', 'why': 'deai'}
    if name in always and not is_outside(req, task_dir):
        return {'route': 'auto', 'why': 'always'}
    return {'route': 'card', 'card': describe(req, task_dir)}


# ---------- відповіді мосту: рівно ОДИН текстовий блок MCP, без `structuredContent` ----------

def allow(updated_input):
    return {'behavior': 'allow', 'updatedInput': updated_input}


def allow_always(updated_input, tool_name):
    """Дозволити й додати правило сесії для інструмента. Лише `destination: "session"`: інші місця пишуть у файли налаштувань дизайнера."""
    body = allow(updated_input)
    body['updatedPermissions'] = [{'type': 'addRules', 'rules': [{'toolName': tool_name}], 'behavior': 'allow', 'destination': 'session'}]
    return body


def deny(message):
    return {'behavior': 'deny', 'message': clean_text(message, 500)}


def mcp_result(body):
    """Відповідь MCP `tools/call`: один текстовий блок із JSON-тілом, без `structuredContent`."""
    return {'content': [{'type': 'text', 'text': json.dumps(body, ensure_ascii=False)}]}


# ---------- питання (`AskUserQuestion`) ----------

def parse_ask(inp):
    """`input` питання → `{'raw': [питання як отримані], 'questions': [{key, label, header, options:[{value, label, description}], multi, custom}]}`.
    Значення варіанта — його підпис: відповідь `answers` іде підписами. «Інше» (`custom`) є завжди."""
    raw = inp.get('questions') if isinstance(inp, dict) else None
    if not isinstance(raw, list) or not raw:
        raise PolicyError('not-a-question')
    qs = []
    for n, q in enumerate(raw):
        if not isinstance(q, dict) or not isinstance(q.get('question'), str):
            raise PolicyError('not-a-question')
        opts = []
        for o in q.get('options') if isinstance(q.get('options'), list) else ():
            if isinstance(o, dict) and isinstance(o.get('label'), str):
                label = clean_text(o['label'], 200)
                opts.append({'value': label, 'label': label, 'description': clean_text(o.get('description', ''), 500)})
        qs.append({'key': f'question_{n}', 'label': clean_text(q['question'], 500), 'header': clean_text(q.get('header', ''), 60),
                   'options': opts, 'multi': q.get('multiSelect') is True, 'custom': True})
    return {'raw': raw, 'questions': qs}


def build_answers(ask, answers):
    """Відповідь дизайнера → `{текст питання: рядок}`. `answers`: `{key: підпис | [підписи], 'key_custom': текст}`. Одиночний вибір — РІВНО одне
    з двох (варіант чи «Інше»); багатовибір — підписи через «, », «Інше» дописується; питання без відповіді й підпис поза варіантами —
    `PolicyError('bad-answer')`."""
    if not isinstance(answers, dict):
        raise PolicyError('bad-answer')
    out = {}
    for q, rawq in zip(ask['questions'], ask['raw']):
        key, allowed = q['key'], {o['value'] for o in q['options']}
        v, custom = answers.get(key), answers.get(f'{key}_custom')
        custom = clean_text(custom.strip(), TEXT_MAX) if isinstance(custom, str) and custom.strip() else None
        if q['multi']:
            labels = [] if v is None else v
            if not isinstance(labels, list) or not all(isinstance(x, str) and x in allowed for x in labels):
                raise PolicyError('bad-answer')
            parts = labels + ([custom] if custom else [])
            if not parts:
                raise PolicyError('bad-answer')
            out[rawq['question']] = ', '.join(parts)
        else:
            if (v is None) == (custom is None) or (v is not None and not (isinstance(v, str) and v in allowed)):
                raise PolicyError('bad-answer')
            out[rawq['question']] = custom if custom is not None else v
    return out


def answer_body(ask, answers):
    """`allow` з `updatedInput {questions (як отримані), answers}`."""
    return allow({'questions': ask['raw'], 'answers': build_answers(ask, answers)})
