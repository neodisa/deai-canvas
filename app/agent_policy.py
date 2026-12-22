"""Політика мосту дозволів і будівник відповідей (спека A3). Чисті функції: нічого не запускають, не пишуть, не читають мережу. stdlib.

Запит мосту — `{tool_name, input, tool_use_id}`. Автоматично дозволено короткий список інструментів `deai`, читання в теках контексту
простору (D2) і те, що дизайнер уже дозволив «Завжди для цього» в цьому чаті; сам міст відмовляє лише в одному — редагувати файл у теці
контексту; усе інше (і шляхи поза задачею з позначкою) доходить до людини.
`AskUserQuestion` не йде крізь файлову політику: це картка питання.
"""
import json
import os
import re
import unicodedata

import space_context
import spaces

#: Режими композера → `--permission-mode` (`bypassPermissions` і `dontAsk` не пропонуємо).
UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto'}
MODE_VALUES = frozenset(UI_MODES.values())
DEFAULT_MODE = 'acceptEdits'
#: Інструменти `deai`, які канвас дозволяє сам (читання й відповіді на піни). `flow_edit`, `iteration_new`, `shoot`, `sync`, `publish` питають.
AUTO_TOOLS = frozenset({'state', 'guide', 'comments', 'flow_edits', 'tasks', 'pages', 'shot', 'comment_reply', 'comment_resolve',
                        'heartbeat', 'show'})
AUTO_SERVER = 'deai'
#: Імʼя інструмента в правилі «Завжди для цього» (звичайні й `mcp__сервер__інструмент`).
TOOL_NAME_RE = re.compile(r'[A-Za-z][A-Za-z0-9_.:-]{0,199}')
TOOL_RE = re.compile(r'mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_]+)')
BUTTON_KINDS = ('allow_once', 'allow_always', 'reject_once')
#: Інструменти, для яких «Завжди для цього» стає дозволом на раз: вихід з плану щоразу вирішує людина.
NEVER_ALWAYS = frozenset({'ExitPlanMode'})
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
READONLY_MESSAGE = 'This folder is part of the space context and is read only: read it, never edit it. Write your changes inside the task folder.'
UNREACHABLE_MESSAGE = 'Deai could not ask the designer'


class PolicyError(ValueError):
    pass


def clean_text(s, cap=TEXT_MAX):
    """Без керівних і форматних знаків (Unicode `Cc`/`Cf`, крім переносу рядка й табуляції) і без половинок сурогатних пар (`Cs`: такий рядок не
    записати в UTF-8), не довше `cap`. Роздільники U+2028/U+2029 — переноси рядка."""
    raw = str(s if s is not None else '')
    raw = raw.replace('\u2028', '\n').replace('\u2029', '\n')
    cut = len(raw) > cap * 2                  # відрізано ще до фільтра: знак «…» лишається, навіть коли відфільтроване вже вміщується
    s = ''.join(ch for ch in raw[:cap * 2] if ch in '\n\t' or unicodedata.category(ch) not in ('Cc', 'Cf'))
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Cs')
    return s if len(s) <= cap and not cut else s[:cap - 1] + '…'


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


PATH_KEYS = ('file_path', 'notebook_path', 'path')
PATTERN_TOOLS = frozenset({'Glob'})      # у `Grep` `pattern` — регулярка по ВМІСТУ, а не місце: місце в `path`
GLOB_KEYS = {'Glob': 'pattern', 'Grep': 'glob'}      # де в інструмента лежить glob
BRACE_RE = re.compile(r'\{([^{}]*)\}')
BRACE_MAX = 64                          # більше варіантів не розкриваємо: такий glob питає людину


def _paths(req):
    inp = req['input']
    out = [inp[k] for k in PATH_KEYS if isinstance(inp.get(k), str) and inp[k]]
    return out


def _leaves(glob):
    """Чи може glob вести за межі теки, від якої його читають: абсолютний, з `~`, з `..`, чи такий якийсь його варіант у `{a,b}` —
    хоч би як сам інструмент їх розкривав."""
    up = lambda v: '..' in re.split(r'[\\/]', v)          # саме сегмент: `a..b` — звичайне імʼя
    if up(glob) or glob.startswith(('/', '~')) or re.search(r'[{,]\s*[/~]', glob):
        return True
    todo, done = [glob], []
    while todo:                                        # `{,x}/etc` стає `/etc` лише після розкриття
        v = todo.pop()
        m = BRACE_RE.search(v)
        if m:
            todo += [v[:m.start()] + a + v[m.end():] for a in m[1].split(',')]
        else:
            done.append(v)
        if len(todo) + len(done) > BRACE_MAX:
            return True
    return any(up(v) or v.startswith(('/', '~')) for v in done)


def _odd_outside(req):
    """Значення, яке не вдається звести до шляху в задачі: шлях не рядком, або glob, що може вести деінде (`_leaves`).
    Повертає те, що показати на картці, або `None`."""
    inp = req['input']
    for k in PATH_KEYS:
        v = inp.get(k)
        if v and not isinstance(v, str):
            return str(v)
    key = GLOB_KEYS.get(req['tool_name'])
    glob = inp.get(key) if key else None
    if glob and (not isinstance(glob, str) or _leaves(glob)):
        return str(glob)
    return None


def _real(path):
    """`realpath`, що не падає на дивному шляху (NUL тощо): тоді шлях як є."""
    try:
        return os.path.realpath(path)
    except (ValueError, OSError):
        return path


def _text_path(path, task_dir):
    """Абсолютний шлях виклику лише за текстом: диска не торкається."""
    p = os.path.normpath(resolve_path(path, task_dir))
    return '/' + p.lstrip('/') if p.startswith('//') else p


def _lies_in(path, task_dir, dirs):
    """Чи лежить шлях за ТЕКСТОМ в одній з тек `dirs` і не в задачі. Так питають про теки контексту, чий диск міг замовкнути."""
    p = _text_path(path, task_dir)
    return not spaces._under(p, os.path.normpath(task_dir)) and any(spaces._under(p, d) for d in dirs)


def _outside_paths(req, task_dir, silent=()):
    return [p for p in _paths(req) if _lies_in(p, task_dir, silent) or not inside(resolve_path(p, task_dir), task_dir)]


def is_outside(req, task_dir, silent=()):
    """Хоч один шлях виклику лежить поза задачею (або не зводиться до шляху: див. `_odd_outside`). `silent` — теки, диск яких не
    питаємо: шлях у них поза задачею за самим текстом."""
    return bool(_outside_paths(req, task_dir, silent)) or _odd_outside(req) is not None


def _other_text(name, inp):
    """Інструмент без файлу й команди (`mcp__пошта__send`, `ExitPlanMode`, `Task`): людина бачить, ЩО йому передали. → (коротка ціль, повний текст, довжина сирого тексту)."""
    if not inp:
        return name, name, len(name)
    if name == 'ExitPlanMode' and isinstance(inp.get('plan'), str):
        return inp['plan'], clean_text(inp['plan'], TEXT_MAX), len(inp['plan'])
    try:
        body = json.dumps(inp, ensure_ascii=False)
    except (TypeError, ValueError):
        body = str(inp)
    return f'{name} {body}', clean_text(body, TEXT_MAX), len(body)


def describe(req, task_dir, silent=()):
    """Картка дозволу: що (`edit|run|open|read|other`), ціль (відносний шлях, команда, адреса чи назва), поза задачею, повний текст."""
    name, inp = req['tool_name'], req['input']
    server, tool = tool_parts(name)
    what = ('edit' if name in EDIT_TOOLS else 'read' if name in READ_TOOLS else 'run' if name in RUN_TOOLS
            else 'open' if name in OPEN_TOOLS else 'other')
    paths, outside, raw_len = _paths(req), False, 0
    if what in ('edit', 'read'):
        outs, odd = _outside_paths(req, task_dir, silent), _odd_outside(req)
        outside = bool(outs) or odd is not None
    if what in ('edit', 'read') and (paths or outside):
        if outs and _lies_in(outs[0], task_dir, silent):
            target = _text_path(outs[0], task_dir)              # диск цієї теки не питаємо й заради картки
        elif outs:
            target = _real(resolve_path(outs[0], task_dir))     # справжній шлях першого виходу за межі, не сирий рядок
        elif outside:
            target = odd
        else:
            target = os.path.relpath(os.path.realpath(resolve_path(paths[0], task_dir)), os.path.realpath(task_dir))
    elif what == 'run':
        target = inp.get('command') if isinstance(inp.get('command'), str) else name
        raw_len = len(target)
    elif what == 'open':
        target = inp.get('url') if isinstance(inp.get('url'), str) else inp.get('query') if isinstance(inp.get('query'), str) else name
        raw_len = len(target)
    elif what in ('edit', 'read'):
        target = '.'
    else:
        target, full_other, raw_len = _other_text(name, inp)
    full = clean_text(target or '', TEXT_MAX) if what != 'other' else full_other
    card = {'what': what, 'target': clean_text(target or '', TARGET_MAX), 'outside': outside, 'tool': name,
            'server': server, 'toolUseId': req['tool_use_id'], 'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,
            'options': list(BUTTON_KINDS)}
    if what in ('run', 'open') or (what == 'other' and inp):
        card['full'] = full               # людина мусить бачити ВСЮ команду, перш ніж дозволити (до 4000 знаків)
        card['overflow'] = raw_len > TEXT_MAX   # довше за ліміт: людина бачить НЕ все, інтерфейс мусить це позначити
    return card


def _context_call(req, task_dir, readonly, readable):
    """Що виклик робить із теками контексту: `'edit'` (пише в одну з тих, які не редагують), `'read'` (читає лише з тих, які можна
    читати) чи `None`."""
    name, paths = req['tool_name'], _paths(req)
    dirs = readonly if name in EDIT_TOOLS else readable
    if not dirs or not paths or name not in EDIT_TOOLS | READ_TOOLS:
        return None
    #: Спершу за текстом, до будь-якого `realpath`: правка в теці, яку тримаємо, — відмова одразу, а читання з теки, яку тільки
    #: тримаємо (вона мовчить чи зникла), — картка. Диск такої теки не питаємо.
    if name in EDIT_TOOLS:
        if any(_lies_in(p, task_dir, readonly) for p in paths):
            return 'edit'
    elif any(_lies_in(p, task_dir, [d for d in readonly if d not in readable]) for p in paths):      # теки лише під забороною
        return None
    #: Диск питаємо лише про теки, які читаються (вони відповіли). Ту, яку тільки тримаємо від правок, диск якої міг замовкнути,
    #: порівнюємо за текстом шляху: інакше відповідь про файл власної задачі чекала б чужий диск.
    near = lambda real, d: space_context.inside(real, d) if d in readable else spaces._under(real, d)
    within = [any(near(os.path.realpath(resolve_path(p, task_dir)), d) for d in dirs) for p in paths]
    if name in EDIT_TOOLS:
        return 'edit' if any(within) else None
    pattern = req['input'].get('pattern') if name in PATTERN_TOOLS else None
    climbs = isinstance(pattern, str) and '..' in pattern          # `{..,x}/*` теж виходить угору
    return 'read' if all(within) and not climbs and _odd_outside(req) is None else None


def decide(req, *, task_dir, always=(), readonly=(), readable=()):
    """`{'route': 'auto'|'question'|'card'|'deny', …}`. `readonly` — теки контексту, які не редагують: правка в них — `deny` (раніше за
    «Завжди»). `readable` — ті з них, які зараз можна читати без питань: читання лише з них — `auto`. Решта: `auto` — інструмент `deai` зі списку чи «Завжди для цього» цього чату
    (лише для виклику в межах задачі); `question` — `AskUserQuestion` (розбране питання в `ask`); решта — `card` для людини."""
    always = frozenset(always or ())          # рядок не має стати перевіркою підрядка
    silent = tuple(d for d in readonly if d not in readable)
    name = req['tool_name']
    if name == QUESTION_TOOL:
        return {'route': 'question', 'ask': parse_ask(req['input'])}
    touches = _context_call(req, task_dir, readonly, readable)
    if touches == 'edit':
        return {'route': 'deny', 'message': READONLY_MESSAGE}
    if touches == 'read':
        return {'route': 'auto', 'why': 'context'}
    server, tool = tool_parts(name)
    if server == AUTO_SERVER and tool in AUTO_TOOLS:
        return {'route': 'auto', 'why': 'deai'}
    if name in always and name not in NEVER_ALWAYS and not is_outside(req, task_dir, silent):
        return {'route': 'auto', 'why': 'always'}
    return {'route': 'card', 'card': describe(req, task_dir, silent)}


# ---------- відповіді мосту: рівно ОДИН текстовий блок MCP, без `structuredContent` ----------

def allow(updated_input):
    return {'behavior': 'allow', 'updatedInput': updated_input}


def allow_always(updated_input, tool_name):
    """Дозволити й додати правило сесії для інструмента. Лише `destination: "session"`: інші місця пишуть у файли налаштувань дизайнера."""
    if tool_name in NEVER_ALWAYS:
        raise PolicyError('bad-request')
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
    Значення варіанта — його ПЕРВІСНИЙ підпис (його claude звіряє): відповідь `answers` іде підписами; чистий `label` лише для показу. «Інше» (`custom`) є завжди."""
    raw = inp.get('questions') if isinstance(inp, dict) else None
    if not isinstance(raw, list) or not raw:
        raise PolicyError('not-a-question')
    qs, seen = [], set()
    for n, q in enumerate(raw):
        if not isinstance(q, dict) or not isinstance(q.get('question'), str):
            raise PolicyError('not-a-question')
        if q['question'] in seen:
            raise PolicyError('bad-request')       # два питання з однаковим текстом злилися б у `answers`
        seen.add(q['question'])
        opts = []
        for o in q.get('options') if isinstance(q.get('options'), list) else ():
            if isinstance(o, dict) and isinstance(o.get('label'), str):
                opts.append({'value': o['label'], 'label': clean_text(o['label'], 200), 'description': clean_text(o.get('description', ''), 500)})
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
        if isinstance(custom, str) and custom.strip():
            custom = clean_text(custom.strip(), TEXT_MAX)
            if not custom.strip():
                raise PolicyError('bad-answer')    # лишилися самі керівні знаки: порожнє «Інше»
        else:
            custom = None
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
