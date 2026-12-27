"""Політика мосту дозволів і будівник відповідей (спека A3). Чисті функції: нічого не запускають, не пишуть, не читають мережу. stdlib.

Запит мосту — `{tool_name, input, tool_use_id}`. Автоматично дозволено короткий список інструментів `deai`, читання в теках контексту
простору (D2) і те, що дизайнер уже дозволив «Завжди для цього» в цьому чаті; сам міст відмовляє лише в одному — редагувати файл у теці
контексту; усе інше (і шляхи поза задачею з позначкою) доходить до людини.
`AskUserQuestion` не йде крізь файлову політику: це картка питання.
"""
import hashlib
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
#: Від суворішого до вільнішого. Порядок режимів тримає лише цей перелік (вікно має свою копію для показу).
MODE_ORDER = ('plan', 'manual', 'acceptEdits', 'auto')


def strictest(*modes):
    """Найсуворіший із названих; порожні й невідомі не рахуються. Жодного → `None`."""
    return min((m for m in modes if m in MODE_ORDER), key=MODE_ORDER.index, default=None)


def looser(mode, than):
    """`mode` вільніший за `than` (обидва — відомі режими)."""
    return mode in MODE_ORDER and than in MODE_ORDER and MODE_ORDER.index(mode) > MODE_ORDER.index(than)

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
#: Запис «Завжди» для команди: відбиток, а не текст (у командах бувають секрети).
COMMAND_KEY_RE = re.compile(r'cmd:[0-9a-f]{64}')
QUESTION_TOOL = 'AskUserQuestion'
TARGET_MAX = 200
TEXT_MAX = 4000
SKIP_MESSAGE = 'The designer skipped the question.'
DECLINE_MESSAGE = 'The designer declined this action.'
STOP_MESSAGE = 'Stopped by the designer'
READONLY_MESSAGE = 'This folder is part of the space context and is read only: read it, never edit it. Write your changes inside the task folder.'
UNREACHABLE_MESSAGE = 'Deai could not ask the designer'

#: Розмова командної картки: чим агент міг би написати команді через Deai. Відмова і тут, і правилом запуску.
TEAM_WRITES = ('mcp__deai__comment_reply', 'mcp__deai__comment_resolve', 'mcp__deai__flow_edit', 'mcp__deai__publish')
#: Команди тієї розмови claude мусить питати, хоч би що дозволяли режим чи власні правила дизайнера (правило `ask` запуску).
TEAM_ASK = ('Bash', 'Monitor')
TEAM_CARD_MESSAGE = ('This card is a team comment: nothing is written to the team from here. Change the files and say what you did in your last message; '
                     'the designer answers and closes the comment.')
#: Відповідь і закриття, що самі кажуть «це командний коментар» (`team`): без слова двері Deai команді нічого не напишуть (`serve.ProjectComments`).
TEAM_WORD_TOOLS = TEAM_WRITES[:2]
TEAM_WORDS_MAX = 2000           # слова, що йдуть команді, дизайнер бачить цілими; довші повертаються агентові ще до питання
TEAM_IDS_MAX = 50
TEAM_SHORTEN_MESSAGE = (f'Nothing was asked and nothing written: name 1 to {TEAM_IDS_MAX} comment ids and give the words for the team as plain text of at most '
                        f'{TEAM_WORDS_MAX} characters, without control or invisible characters, so that the designer sees all of it. Shorten and call again.')


class PolicyError(ValueError):
    pass


def keyed_by_name(name):
    """Для цих інструментів «Завжди» — про інструмент: правки, читання, веб і MCP (що вони роблять, людина знає з назви; правкам і читанню
    межу тримає `decide`)."""
    return isinstance(name, str) and (name in EDIT_TOOLS | READ_TOOLS | OPEN_TOOLS or tool_parts(name)[0] is not None)


def _asks_each_time(name):
    """У командній картці: команди, невідомі інструменти й чужі сервери MCP — щоразу питання, без «Завжди»."""
    return not keyed_by_name(name) or tool_parts(name)[0] not in (None, AUTO_SERVER)


#: Захищені шляхи Claude Code: https://code.claude.com/docs/en/permission-modes, розділ «Protected paths» (переліки взято звідти). Там `claude` сам
#: питає перед кожним записом, хоч які правила дозволу; тут питає Deai, і «Завжди» на це не відповідає. Винятків сторінки (`.claude/worktrees`,
#: памʼять) не беремо: зайве питання дешевше. `.git/config` самої задачі виконує команди під час `git add` самого канваса.
PROTECTED_DIRS = ('.git', '.config/git', '.vscode', '.idea', '.husky', '.cargo', '.devcontainer', '.yarn', '.mvn', '.claude')
PROTECTED_FILES = frozenset((
    '.gitconfig', '.gitmodules', '.bashrc', '.bash_profile', '.bash_login', '.bash_aliases', '.bash_logout', '.zshrc', '.zprofile', '.zshenv', '.zlogin',
    '.zlogout', '.profile', '.envrc', '.npmrc', '.yarnrc', '.yarnrc.yml', '.pnp.cjs', '.pnp.loader.mjs', '.pnpmfile.cjs', 'bunfig.toml', '.bunfig.toml',
    '.bazelrc', '.bazelversion', '.bazeliskrc', '.pre-commit-config.yaml', 'lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml',
    'gradle-wrapper.properties', 'maven-wrapper.properties', '.devcontainer.json', '.ripgreprc', 'pyrightconfig.json', '.mcp.json', '.claude.json',
    'remote-settings.json'))


def _protected_name(path, root):
    """Чи є в шляху захищена тека чи файл. Частини над текою задачі не рахуються (вона сама може лежати, наприклад, під `.claude`); регістр
    диск не розрізняє."""
    if path == root or path.startswith(root + os.sep):
        path = path[len(root):]
    parts = [p.casefold() for p in path.split(os.sep) if p not in ('', '.')]
    text = '/' + '/'.join(parts) + '/'
    return any(f'/{d}/' in text for d in PROTECTED_DIRS) or bool(parts) and parts[-1] in PROTECTED_FILES


def _protected_edit(req, task_dir):
    """Правка захищеного шляху — як його названо і куди він веде насправді (посилання в `.git` теж рахується)."""
    if req['tool_name'] not in EDIT_TOOLS:
        return False
    for p in _paths(req):
        full = resolve_path(p, task_dir)
        if _protected_name(full, task_dir.rstrip(os.sep)):
            return True
        real = _real_in_time(full)                   # диск мовчить — виклик і так «поза задачею», а це вже питання
        if real and _protected_name(real, os.path.realpath(task_dir)):
            return True
    return False


def _says_team(req):
    """Виклик, що сам називає себе командним (`team` — будь-що, крім `false`): будь-який інструмент `deai`, а відповідь і закриття — і під чужим
    імʼям сервера (так наш міг назвати дизайнер)."""
    server, tool = tool_parts(req['tool_name'])
    ours = server == AUTO_SERVER or server is not None and f'mcp__{AUTO_SERVER}__{tool}' in TEAM_WORD_TOOLS
    return ours and req['input'].get('team', False) is not False


def _team_request(req):
    """`{ids, text}` для картки дозволу — кому й які слова, окремо й цілими; `None` — показати цілими не вийде."""
    name, inp = req['tool_name'], req['input']
    reply = name == TEAM_WORD_TOOLS[0]
    ids, words = [inp.get('id')] if reply else inp.get('ids'), inp.get('text' if reply else 'reason')
    if not (isinstance(ids, list) and 0 < len(ids) <= TEAM_IDS_MAX and all(isinstance(i, str) and i and clean_text(i, 64) == i for i in ids)):
        return None
    if not (isinstance(words, str) and clean_text(words, TEAM_WORDS_MAX) == words):
        return None
    return {'ids': list(ids), 'text': words}


def always_key(req):
    """Що запамʼятовує «Завжди для цього»: для відомого (`keyed_by_name`) — інструмент; для решти (`Bash`, `Monitor`, усе, що claude отримає
    потім) — відбиток рівно цього входу, без розбору й префіксів. Не входять `description` (підпис) і `timeout`: прав вони не міняють, а claude пише їх
    щоразу наново."""
    name = req['tool_name']
    if keyed_by_name(name):
        return name
    body = json.dumps([name, {k: v for k, v in req['input'].items() if k not in ('description', 'timeout')}], sort_keys=True)
    return 'cmd:' + hashlib.sha256(body.encode('ascii')).hexdigest()


def shared_always(entry):
    """Чи діє запис «Завжди» в інших картках задачі: правки й читання (межу теки задачі тримає `decide`), інструменти `deai`, та сама
    команда. Веб, чужі сервери й `publish` (виходить назовні) лишаються в розмові, де їх дозволили."""
    return isinstance(entry, str) and (COMMAND_KEY_RE.fullmatch(entry) is not None or entry in EDIT_TOOLS | READ_TOOLS
                                       or tool_parts(entry)[0] == AUTO_SERVER and tool_parts(entry)[1] != 'publish')


def always_summary(entries):
    """`{tools: [імена], commands: скільки}` — для екрана: чи є що забирати. Самих команд тут нема й не може бути."""
    entries = set(entries or ())
    commands = {n for n in entries if COMMAND_KEY_RE.fullmatch(n)}
    return {'tools': sorted(n for n in entries if keyed_by_name(n)), 'commands': len(commands)}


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
        if '\0' in path:                 # такий шлях не відкрити; `realpath` Python 3.9 приймає його мовчки
            return False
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
BLANKS = ''.join(c for c in map(chr, range(0x3001)) if c.isspace()) + '\ufeff'      # `\ufeff` — пробіл для JavaScript, не для Python
PATTERN_TOOLS = frozenset({'Glob'})      # у `Grep` `pattern` — регулярка по ВМІСТУ, а не місце: місце в `path`
GLOB_KEYS = {'Glob': 'pattern', 'Grep': 'glob'}      # де в інструмента лежить glob
BRACE_RE = re.compile(r'\{([^{}]*)\}')
BRACE_MAX = 64                          # більше варіантів не розкриваємо: такий glob питає людину
EXTGLOB_RE = re.compile(r'[@+*?!]\(')
BRIDGE = 'bridge'                       # чиї потоки читання диска (`space_context.start`)


def _paths(req):
    """Шляхи виклику. Пробіли по краях інструмент може обрізати сам, тож такий шлях стоїть тут двічі: як записано і без них —
    межі й заборони міряють обидва прочитання."""
    inp = req['input']
    out = [inp[k] for k in PATH_KEYS if isinstance(inp.get(k), str) and inp[k]]
    return list(dict.fromkeys(p for raw in out for p in (raw, raw.strip(BLANKS))))


def _variants(glob):
    """Glob з розкритими `{a,b}`; `None` — їх більше за `BRACE_MAX`."""
    todo, done = [glob], []
    while todo:
        v = todo.pop()
        m = BRACE_RE.search(v)
        if m:
            todo += [v[:m.start()] + a + v[m.end():] for a in m[1].split(',')]
        else:
            done.append(v)
        if len(todo) + len(done) > BRACE_MAX:
            return None
    return done


def _leaves(glob):
    """Чи може glob вести за межі теки, від якої його читають: абсолютний, з `~`, з `..`, з крапкою в `[…]` (`[.][.]` — теж `..`),
    з розширеним шаблоном (`(` одразу після `@ + * ? !`: їх тут не розбираємо; дужка, що відкриває сегмент, — частина імені), чи такий якийсь його варіант у `{a,b}` — хоч би як сам
    інструмент їх розкривав. Дивимось і на шаблон без `\\`: екранована крапка лишається крапкою."""
    return any(EXTGLOB_RE.search(v) or _climbs(v) for v in _spellings(glob))


def _spellings(glob):
    """Glob як записаний, без пробілів по краях і без зворотних косих — так його прочитає той, хто їх обрізає чи знімає екранування."""
    return dict.fromkeys(s for g in (glob, glob.strip(BLANKS)) for s in (g, g.replace('\\', '')))


def _climbs(glob):
    up = lambda v: '..' in re.split(r'[\\/]', v)          # саме сегмент: `a..b` — звичайне імʼя
    if up(glob) or glob.startswith(('/', '~')) or re.search(r'[{,]\s*[/~]', glob) or re.search(r'\[[^\]]*\.[^\]]*\]', glob):
        return True
    done = _variants(glob)                              # `{,x}/etc` стає `/etc` лише після розкриття
    return done is None or any(up(v) or v.startswith(('/', '~')) for v in done)


def _fixed_parts(req):
    """Сегменти glob до першого знака шаблону (по кожному варіанту `{a,b}`): їх інструмент проходить по диску як є, і посилання
    серед них веде, куди веде."""
    key = GLOB_KEYS.get(req['tool_name'])
    glob = req['input'].get(key) if key else None
    out = set()
    for v in [v for s in _spellings(glob) for v in _variants(s) or []] if isinstance(glob, str) else []:
        fixed = []
        for part in v.split('/'):
            if any(c in part for c in '*?[{'):
                break
            fixed.append(part)
        if any(fixed):
            out.add('/'.join(fixed))
    return sorted(out)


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


def _real_in_time(path):
    """`realpath` під лімітом часу; `None` — диск не відповів. Шлях може вести (посиланням) на диск, що замовк."""
    try:
        return space_context.bounded(('real', path), lambda: _real(path), space_context.PROBE_S, owner=BRIDGE)
    except space_context.Slow:
        return None


def _within(real, task_dir):
    """Чи лежить уже розгорнутий шлях у задачі."""
    if '\0' in real:                     # такий шлях не відкрити: не «в задачі», вирішує людина
        return False
    try:
        root = os.path.realpath(task_dir)
        return os.path.commonpath([real, root]) == root
    except (ValueError, OSError, TypeError):
        return False


def _text_path(path, task_dir):
    """Абсолютний шлях виклику лише за текстом: диска не торкається."""
    p = os.path.normpath(resolve_path(path, task_dir))
    return '/' + p.lstrip('/') if p.startswith('//') else p


def _fold(path):
    """Для порівняння за текстом: без регістру й у NFC — так macOS читає імена."""
    return unicodedata.normalize('NFC', path).casefold()


def _hit(path, dirs):
    p = _fold(path)
    return any(spaces._under(p, _fold(d)) for d in dirs)


def _lies_in(path, task_dir, dirs):
    """Чи лежить шлях за ТЕКСТОМ в одній з тек `dirs` і не в задачі. Так питають про теки контексту, чий диск міг замовкнути."""
    p = _text_path(path, task_dir)
    return not spaces._under(p, os.path.normpath(task_dir)) and _hit(p, dirs)


def _outside_paths(req, task_dir, silent=()):
    def out(p):
        if _lies_in(p, task_dir, silent):
            return True
        real = _real_in_time(resolve_path(p, task_dir))
        return real is None or not _within(real, task_dir)
    return [p for p in _paths(req) if out(p)]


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
        if outs:
            # Справжній шлях першого виходу за межі, не сирий рядок; диск мовчазної теки не питаємо й заради картки.
            real = None if _lies_in(outs[0], task_dir, silent) else _real_in_time(resolve_path(outs[0], task_dir))
            target = real or _text_path(outs[0], task_dir)
        elif outside:
            target = odd
        else:
            real = _real_in_time(resolve_path(paths[0], task_dir))
            target = os.path.relpath(real, os.path.realpath(task_dir)) if real else paths[0]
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


def _in_folder(real, dirs, answered, refusing):
    """Чи лежить справжній шлях в одній з тек `dirs`: спершу за текстом, потім диск — і лише тих тек, що відповіли, під лімітом
    часу. Не відповіла — «не в теці проєкту»: виклик піде звичайним шляхом, до людини. Регістр згортається лише заради відмови
    (`refusing`); читання без картки бере точний текст, решту вирішує диск: на диску з регістром `Proj` і `proj` — різні теки."""
    if _hit(real, dirs) if refusing else any(spaces._under(real, d) for d in dirs):
        return True
    for d in dirs:
        if d in answered:
            try:
                if space_context.bounded(('in', real, d), lambda d=d: space_context.inside(real, d), space_context.PROBE_S, owner=BRIDGE):
                    return True
            except (space_context.Slow, OSError, ValueError):
                pass
    return False


def _context_call(req, task_dir, readonly, readable, answered):
    """Що виклик робить із теками контексту: `'edit'` (пише в одну з тих, які не редагують), `'read'` (читає лише з тих, які можна
    читати) чи `None`."""
    name, paths = req['tool_name'], _paths(req)
    dirs = readonly if name in EDIT_TOOLS else readable
    if not dirs or not paths or name not in EDIT_TOOLS | READ_TOOLS:
        return None
    #: Спершу за текстом, до будь-якого `realpath`: правка в теці, яку тримаємо, — відмова одразу, а читання з теки, яка цього
    #: разу не відповіла (мовчить, зникла, відома з памʼяті), — картка. Диск такої теки не питаємо.
    if name in EDIT_TOOLS:
        if any(_lies_in(p, task_dir, readonly) for p in paths):
            return 'edit'
    else:
        silent = [d for d in (*readonly, *readable) if d not in answered]
        pattern = req['input'].get('pattern') if name in PATTERN_TOOLS else None
        climbs = isinstance(pattern, str) and '..' in pattern          # `{..,x}/*` теж виходить угору
        if climbs or _odd_outside(req) is not None or any(_lies_in(p, task_dir, silent) for p in paths):
            return None
    targets = [resolve_path(p, task_dir) for p in paths]
    if name not in EDIT_TOOLS:
        targets += [os.path.join(t, part) for t in targets for part in _fixed_parts(req)]

    def project(target):
        real = _real_in_time(target)
        # Файл самої задачі — без жодного питання про теки проєктів: задача в контексті й так не буває.
        return real is not None and not _within(real, task_dir) and _in_folder(real, dirs, answered, name in EDIT_TOOLS)
    if name in EDIT_TOOLS:
        return 'edit' if any([project(t) for t in targets]) else None
    return 'read' if all(project(t) for t in targets) else None


def decide(req, *, task_dir, always=(), readonly=(), readable=(), answered=None, plan=False, team_card=False):
    """`{'route': 'auto'|'question'|'card'|'deny', …}`. `readonly` — теки контексту, які не редагують: правка в них — `deny` (раніше за
    «Завжди»). `readable` — ті з них, які зараз можна читати без питань: читання лише з них — `auto`. `answered` — ті, чий диск
    відповів для цього запуску (типово всі `readable`): лише їх диск тут і питають. Решта: `auto` — інструмент `deai` зі списку чи «Завжди для цього» цього чату
    (лише для виклику в межах задачі; у режимі плану — не для правок і не для того, що дозволено за точним входом); `question` — `AskUserQuestion` (розбране питання в `ask`); решта — `card` для людини."""
    always = frozenset(always or ())          # рядок не має стати перевіркою підрядка
    answered = readable if answered is None else answered
    silent = tuple(d for d in (*readonly, *readable) if d not in answered)
    name = req['tool_name']
    if name == QUESTION_TOOL:
        return {'route': 'question', 'ask': parse_ask(req['input'])}
    touches = _context_call(req, task_dir, readonly, readable, answered)
    if touches == 'edit':
        return {'route': 'deny', 'message': READONLY_MESSAGE}
    if touches == 'read':
        return {'route': 'auto', 'why': 'context'}
    if team_card and name in TEAM_WRITES:
        return {'route': 'deny', 'message': TEAM_CARD_MESSAGE}
    says = _says_team(req)
    team = None
    if says and name in TEAM_WORD_TOOLS:
        team = _team_request(req)
        if team is None:
            return {'route': 'deny', 'message': TEAM_SHORTEN_MESSAGE}
    once = says or team_card and _asks_each_time(name) or _protected_edit(req, task_dir)
    server, tool = tool_parts(name)
    if server == AUTO_SERVER and tool in AUTO_TOOLS and not once:
        return {'route': 'auto', 'why': 'deai'}
    held = plan and (name in EDIT_TOOLS or not keyed_by_name(name))
    if not (held or once) and always_key(req) in always and name not in NEVER_ALWAYS and not is_outside(req, task_dir, silent):
        return {'route': 'auto', 'why': 'always'}
    card = describe(req, task_dir, silent)
    if once:
        card['options'] = [k for k in card['options'] if k != 'allow_always']
    if team:
        card['team'] = team
    return {'route': 'card', 'card': card}


# ---------- відповіді мосту: рівно ОДИН текстовий блок MCP, без `structuredContent` ----------

def allow(updated_input):
    return {'behavior': 'allow', 'updatedInput': updated_input}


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
