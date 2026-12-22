"""«Знайти контекст» (план D3): що запропонувати з тек, з якими людина працювала, і що відмітити наперед. Лише читання.

Пропонується тека, яку прийняв би `folder-add` (та сама перевірка, `space_context.check_path`), з `CLAUDE.md` чи скілами і ще не
додана. `CLAUDE.md` читається лише з самої теки, лише з початку й лише щоб знайти в ньому назви. Кожна тека — у своєму потоці:
та, що не відповідає (мережева; macOS чекає згоди на Desktop чи Documents), не тримає решту.

Позначки. Хибна позначка гірша за відсутню: вона дає агентові доступ, а людина тисне «Додати вибране», не читаючи. Теку:
названа в інструкціях простору, або в ній працювали за останні `RECENT_DAYS` днів; ніколи — домівка, Documents, Desktop,
Downloads, корінь тому, тека з іншим проєктом усередині, worktree. Скіл: названий в інструкціях або в `CLAUDE.md` відміченої теки;
скіл теки — лише разом із нею. Рядок, що забороняє, не відмічає нічого.
"""
import os
import re
import time
import unicodedata

import agent_discover
import context_projects
import context_scan
import space_context as sc

PROJECTS_MAX = 100
OFFER_MAX = 12
SKILLS_SHOWN = 14
RECENT_DAYS = 7
TIMEOUT_S = 4.0           # увесь пошук
WINDOW = 16               # тек, що читаються разом; завісла звільняє місце, щойно її чекали `PROBE_S`
PATHS_MAX = 1000          # записів переліку, які взагалі дивимось
HEAD = 64 * 1024
TEMP_DIRS = ('/tmp', '/private/tmp', '/var/folders', '/private/var/folders')
COMMON = ('documents', 'desktop', 'downloads')
_NO = (r'не|без|ніколи|никогда|нельзя|заборон\w*|запрещ\w*|запрет\w*|ігнор\w*|игнор\w*|уника\w*|избега\w*|do not|don[\'’]?t|never|avoid(?:s|ed|ing)?|'
       r'ignor(?:e|es|ed|ing)|forbid(?:s|den|ding)?|forbade|prohibit\w*|out of scope|поза скоупом|вне скоупа')
#: Рядок із будь-чим із цього забороняє.
NEGATION = re.compile(rf'(?<![\w-])(?:{_NO}|without|does not|doesn[\'’]t|cannot|can[\'’]t|must not|mustn[\'’]t|should not|shouldn[\'’]t)(?![\w-])',
                      re.IGNORECASE)
#: Заголовок глушить свій розділ, лише коли з цього ПОЧИНАЄТЬСЯ: «## Дизайн без Figma» не забороняє нічого.
HEADING_NO = re.compile(rf'(?:{_NO}|(?:чого|чего|що|что) (?:не|уника\w*|избега\w*)|(?:what|things) (?:not|to avoid))(?![\w-])', re.IGNORECASE)
ITEM = re.compile(r'(?:[-*+]|\d+[.)])\s')
CLOSED = re.compile(r'[.!?;:|…][*_)»"”\']*$')          # речення закінчене
TABLE_RULE = re.compile(r'\|[\s:|-]+$')
#: Рядок, що явно не закінчився: двокрапка, кома, тире, дужка чи сполучник у кінці.
HANGING = re.compile(r'(?:[:,—–(&+]|\s-|(?<![\w-])(?:і|й|та|и|або|или|чи|and|or|the|a|an))[*_]*$', re.IGNORECASE)
BARE_WORDS = 2       # «Не чіпати», «Never»: заборона без власного предмета
TOKEN = re.compile(r'[^\s`"\'()<>\[\],]+')       # слово; чи це шлях, дивимось уже в ньому: пошук `/` виразом був би квадратичним


def _lines(text):
    """Рядки для розбору: `(рядок без відступів, чи всередині блоку коду, відступ)`. Перенесене речення — один рядок: наступний
    приєднується, лише коли попередній не закінчений, а цей не починається з великої літери, пункту, заголовка, таблиці чи лапок."""
    lines, code = [], False                  # (частини рядка, чи в блоці коду, відступ): клеїмо раз у кінці, не щоразу
    for raw in text.split('\n'):
        line = raw.strip()
        fence = line.startswith('```')
        parts, inside = lines[-1][:2] if lines else ([''], False)
        first, last = parts[0], parts[-1]    # чим рядок почався і чим тепер закінчується
        if line and last and not (code or fence or inside or ITEM.match(line) or line[0] in '#|>«»"„“\'' or line.lstrip('*_([')[:1].isupper()
                                  or first[0] == '#' or first.startswith('```') or CLOSED.search(last)):
            parts.append(line)
        else:
            lines.append(([line], code and not fence, len(raw) - len(raw.lstrip())))
        code = code != fence
    return [(' '.join(parts), inside, indent) for parts, inside, indent in lines]


def _above(lines, i, out):
    """Забирає назад те, про що мовить заборона без власного предмета в рядку `i - 1`: рядок над нею, а коли там список чи
    таблиця — їх цілком. `True` — щось забрано."""
    k, taken = i - 2, []
    while k >= 0:
        line, _inside, indent = lines[k]
        if not line:                                    # порожні рядки між пунктами — той самий список
            j = k
            while j >= 0 and not lines[j][0]:
                j -= 1
            if not (taken and j >= 0 and ITEM.match(taken[-1][0]) and (ITEM.match(lines[j][0]) or lines[j][2])):
                break
            k = j
            continue
        if line[0] == '#' or (taken and not (ITEM.match(line) or indent or line.startswith('|'))):
            break
        taken.append((line, indent))
        while out and not out[-1]:
            out.pop()
        if out and out[-1] == line:
            out.pop()
        if not (ITEM.match(line) or indent or line.startswith('|')):
            break
        k -= 1
    return taken


def _taken(lines, i, indent, siblings=False):
    """Індекс першого рядка після того, що заборона перед `i` забирає із собою: список, блок коду, таблицю чи наступний рядок
    (порожні рядки між ними не розділяють). `indent` — відступ, коли заборона сама пункт списку: тоді її вкладені пункти, а без
    них — сусідні, лише коли `siblings`."""
    n = len(lines)
    j = i
    while j < n and not lines[j][0]:
        j += 1
    if j >= n or not lines[j][0]:
        return i
    line = lines[j][0]
    if indent is not None:
        k = j
        while k < n and lines[k][0] and lines[k][2] > indent:
            k += 1
        if k > j or not siblings or not ITEM.match(line):
            return k if k > j else i
    if line.startswith('```'):
        j += 1
        while j < n and not lines[j][0].startswith('```'):
            j += 1
        return j + 1
    if line.startswith('|'):
        while j < n and lines[j][0].startswith('|'):
            j += 1
        return j
    if ITEM.match(line):
        while j < n and (not lines[j][0] or ITEM.match(lines[j][0]) or lines[j][2]):
            j += 1
        return j
    if line.startswith('#'):
        return i
    return _taken(lines, j + 1, None) if HANGING.search(line) else j + 1


def allowed(text, knows=lambda line: False, dropped=None):
    """Текст без того, що забороняє. Рядок із запереченням; те, що під ним (`_taken`), коли він явно не закінчився (`HANGING`) чи без
    крапки нічого не назвав (`knows`); рядок НАД забороною без власного предмета; таблиця з забороною в шапці; розділ
    під заголовком, що з заборони ПОЧИНАЄТЬСЯ. У блоці коду `#` — коментар, не заголовок.
    У список `dropped` складаються рядки, що відпали."""
    lines = _lines(text)
    out, level, i, n = [], 0, 0, len(lines)
    while i < n:
        line, inside, indent = lines[i]
        i += 1
        depth = 0 if inside else len(line) - len(line.lstrip('#'))
        if level and not (depth and depth <= level):
            continue
        level = 0
        if depth and HEADING_NO.match(re.sub(r'^[\W\d_]+', '', re.sub(r'[*_]', '', line))):
            level = depth
            continue
        if not NEGATION.search(line):
            out.append(line)
            continue
        if depth or inside:
            continue
        if line.startswith('|'):
            if i < n and TABLE_RULE.match(lines[i][0]):     # шапка: забороняє всю таблицю
                while i < n and lines[i][0].startswith('|'):
                    i += 1
            continue
        item = ITEM.match(line)
        bare = not knows(line) and len(re.findall(r'\w+', line[item.end() if item else 0:])) <= BARE_WORDS
        found = False
        if bare and i > 1 and lines[i - 2][0]:                  # «old-site / Не чіпати»: назва стоїть над забороною
            above = _above(lines, i, out)
            #: І це кінець абзацу з відомою назвою: далі її вже не шукати.
            found = any(knows(a) for a, _indent in above) and (i >= n or not lines[i][0])
        if HANGING.search(line) or (not found and not knows(line) and (bare or not CLOSED.search(line))):
            i = _taken(lines, i, indent if item else None, siblings=bare or line.rstrip('*_ ').endswith(':'))
    if dropped is not None:
        kept = list(out)
        for line, _inside, _indent in lines:
            if kept and kept[0] == line:
                kept.pop(0)
            else:
                dropped.append(line)
    return '\n'.join(out)


def words(text):
    """Текст без шляхів: назва всередині шляху — не згадка. `/назва` (команда) і `назва/` (тека) лишаються."""
    return TOKEN.sub(lambda m: m.group() if '/' not in m.group() or re.fullmatch(r'/[^/]+|[^/]+/', m.group().rstrip('.!?;:')) else ' ', text)


def _fold(path):
    return unicodedata.normalize('NFC', path).casefold().rstrip(os.sep)


def too_wide(path, home):
    """Теки, які наперед не відмічаються ніколи: домівка, спільні теки в ній, корінь тому."""
    home = os.path.realpath(home)
    return path == home or os.path.relpath(path, home).casefold() in COMMON or os.path.dirname(path) == '/Volumes'


def _holds(paths, listed):
    """Чи є всередині котроїсь із `paths` інший проєкт із переліку (свої `.claude/worktrees` і `.worktrees` — той самий репозиторій)."""
    own = lambda b: (os.path.join(b, '.claude', 'worktrees') + os.sep, os.path.join(b, '.worktrees') + os.sep)
    return any(o.startswith(b + os.sep) and not o.startswith(own(b)) for b in map(_fold, paths) for o in listed)


def _temporary(path, home):
    under = lambda d: path == d or path.startswith(d + os.sep)
    return any(map(under, TEMP_DIRS)) and not under(home) and not under(os.path.realpath(home))


def named(name, text, command=True):
    """Чи назване `name` у тексті. Назва з `-`, `_`, `.` чи `:` — цілим словом; з одного слова (`docs`, `check`) — лише як
    `` `назва` `` чи `/назва` після пробілу: інакше її «знайшло» б звичайне речення. `command=False` (тека): `/назва` — це команда."""
    n = re.escape(name)
    pattern = rf'(?<![\w-]){n}(?![\w-])' if re.search(r'[-_.:]', name) else (rf'`/?{n}`|(?<![^\s(])/{n}(?![\w/-])' if command else rf'`{n}/?`|(?<![^\s(]){n}/(?![^\s.,;:!?)])')
    return re.search(pattern, text, re.IGNORECASE) is not None


def _path_named(path, home, text):
    return any(re.search(r'(?<![\w./~-])' + re.escape(p) + r'(?!/*[\w.@+~-]*[\w@+~-])', text) for p in (path, sc.short(path, home)))


def _claude_text(folder, rel):
    """Початок `CLAUDE.md` теки. `rel` дає `folder_info(confine=True)`: файл, що веде з теки назовні, туди не потрапляє."""
    return agent_discover._read_head(os.path.join(folder, *rel.split('/')), HEAD) if rel else ''


def _main_repo(folder):
    """Тека основного репозиторію, коли `folder` — його worktree (`.git` — файл `gitdir: …/.git/worktrees/…`), інакше `None`."""
    head = agent_discover._read_head(os.path.join(folder, '.git'), 4096)
    m = re.match(r'gitdir: (.+?)[/\\]\.git[/\\]worktrees[/\\][^/\\\n]+\s*$', head)
    return os.path.realpath(os.path.join(folder, m.group(1))) if m else None


def _candidate(path, env, have):
    canon, code = sc.check_path(path, env)
    if code or canon in have:
        return None
    info = context_scan.folder_info(canon, env, confine=True)
    if not (info['claudeMd'] or info['skills']):
        return None
    return {'path': canon, 'raw': path, 'info': info, 'head': _claude_text(canon, info['claudeMd']), 'main': _main_repo(canon)}


def _each(paths, key, fn, env, until, owner=None):
    """`fn(path)` для кожного шляху, по `WINDOW` разом, до миті `until` → `(відповіді, скільки не відповіли)`. Та, що не відповідає,
    коштує лише себе: її чекають `PROBE_S`, а місце віддають наступній."""
    out, slow = {}, 0
    owner = owner or f'{key} {env.space}'      # свої місця: пошук не займає тих, що потрібні самому контексту
    waiting, running = list(paths), []

    def take(p, h):
        nonlocal slow
        try:
            out[p] = sc.wait(h, time.monotonic())
        except sc.Slow:
            slow += 1
        except Exception:  # noqa: BLE001 — одна зіпсована тека не валить пошук
            pass
    while (waiting or running) and time.monotonic() < until:
        while waiting and len(running) < WINDOW:
            p = waiting.pop(0)
            h = sc.start((key, p, env), lambda p=p: fn(p), owner=owner, path=p)
            if h is None:
                slow += 1
            else:
                running.append((p, h))
        if running:
            running[0][1][0].join(0.01)
        now = time.monotonic()
        for p, h in list(running):
            if not h[0].is_alive() or now - h[4] >= sc.PROBE_S:
                running.remove((p, h))
                take(p, h)
    for p, h in running:
        take(p, h)
    return out, slow + len(waiting)


def check_many(paths, env, timeout=sc.PROBE_S):
    """Шляхи, які людина відмітила, — тією самою перевіркою, що й `folder-add` → `(канонічні, відмови [{path, code}])`."""
    got, _slow = _each(paths, 'add-many', lambda p: sc.check_path(p, env), env, time.monotonic() + timeout)
    good, bad = [], []
    for p in paths:
        canon, code = got.get(p) or (None, 'path-timeout')
        if code is None:
            good.append(canon)
        else:
            bad.append({'path': p, 'code': code})
    return good, bad


def _sources(env):
    """Ваші скіли й скіли плагінів; джерело, що не відповіло, — порожнє."""
    sources = {}
    probes = {'user': sc.start(('user', env.home), lambda: context_scan.user_skills(env), owner=env.space),
              'plugin': sc.start(('plugin', env.home, env.space), lambda: context_scan.plugin_skills(env), owner=env.space)}
    until = time.monotonic() + sc.PROBE_S
    for k, h in probes.items():
        try:
            sources[k] = sc.wait(h, until)
        except Exception:  # noqa: BLE001
            sources[k] = []
    return [*sources['user'], *sources['plugin']]


def _skill_rows(ctx, instructions, raw, folders, skills):
    """Пропоновані скіли: названі (ваші, плагінів, тек) і всі скіли пропонованих тек; не додані. Чи РЯДОК Є, вирішує весь текст
    (`raw`, `f['all']`); чи він відмічений — лише текст без заборон."""
    have = {(s['name'], s['from']) for s in ctx['skills']}
    every = {(r['name'], r['from']): r for r in [*skills, *(s for f in folders for s in f['info']['skills'])]}
    ticked = {f['path'] for f in folders if f['tick']}
    places = {}                                   # назва → звідки вона ще може бути
    for name, src in every:
        places.setdefault(name, []).append(src)
    rows = []
    for key, row in every.items():
        if key in have:
            continue
        own = next((f for f in folders if f['path'] == row['from']), None)
        why, tick = {'kind': '', 'folder': ''}, False
        hits = [f for f in folders if named(row['name'], f['text'])]
        if named(row['name'], instructions):
            why, tick = {'kind': 'agents', 'folder': ''}, True
        elif hits:
            best = next((f for f in hits if f['tick']), hits[0])
            why, tick = {'kind': 'claude', 'folder': os.path.basename(best['path'])}, best['tick']
        elif own:
            why = {'kind': 'folder', 'folder': os.path.basename(own['path'])}
        elif not (named(row['name'], raw) or any(named(row['name'], f['all']) for f in folders)):
            continue                          # ваш чи плагіна, ніде не названий: він є в «Додати скіл»
        if own:
            tick = tick and own['tick']       # скіл теки додається лише разом із нею
        if named(row['name'], raw) and not named(row['name'], instructions):
            tick = False                      # у просторі названий лише там, де його забороняють: чужий `CLAUDE.md` цього не скасовує
        if len(places[row['name']]) > 1:      # одна назва в кількох місцях: лише той, чия тека відмічена, і лише коли така одна
            tick = tick and row['from'] in ticked and sum(src in ticked for src in places[row['name']]) == 1
        if any(n == row['name'] for n, _src in have):
            tick = False
        rows.append({'name': row['name'], 'from': row['from'], 'why': why, 'tick': tick})
    rank = {'agents': 0, 'claude': 1, '': 2, 'folder': 3}      # '' — названий лише там, де його забороняють
    rows.sort(key=lambda r: (not r['tick'], rank[r['why']['kind']], r['name']))
    free = sc.SKILLS_MAX - len(ctx['skills'])
    for r in rows:
        if r['tick']:
            r['tick'], free = free > 0, free - 1
    return rows[:SKILLS_SHOWN]


def find(ctx, env, instructions, timeout=TIMEOUT_S):
    """`{seen, slow, folders, skills, pipeline}` для контексту `ctx`. `instructions` — власна частина AGENTS.md простору; `None` —
    її не прочитано цілою: заборон у ній не видно, тож наперед не відмічається нічого."""
    unread, instructions = instructions is None, instructions or ''
    until = time.monotonic() + timeout
    try:
        paths = sc.bounded(('projects', env.home), lambda: context_projects.project_paths(env.home), owner=env.space)
    except sc.Slow:
        return {'seen': 0, 'slow': 1, 'folders': [], 'skills': [], 'pipeline': None}
    try:
        days = sc.bounded(('days', env.home), lambda: context_projects.used_days(paths, context_projects.sessions_dir(env.home)),
                          owner=env.space)
    except sc.Slow:
        days = {}                  # дати лише для порядку й позначки: без них теки не губляться
    listed = [_fold(p) for p in paths]
    names = {os.path.basename(p) for p in paths}
    paths = sorted(paths, key=lambda p: (days.get(p) is None, days.get(p) or 0, p))
    paths = [p for p in paths if not _temporary(p, env.home)][:PATHS_MAX]
    owner = f'find {env.space}'
    there, _ = _each(paths, 'there', lambda p: os.path.isdir(p) and os.path.realpath(p), env, until, owner)
    listed += [_fold(real) for real in there.values() if real]           # запис через посилання: де тека насправді
    paths = [p for p in paths if there.get(p, True)][:PROJECTS_MAX]      # тих, кого вже нема, у межі не рахуємо
    have = set(ctx['folders'])
    got, slow = _each(paths, 'find', lambda p: _candidate(p, env, have), env, until, owner)
    found = {}
    for p in paths:                                       # два записи однієї теки — одна пропозиція з новішою датою
        c = got.get(p)
        if c and c['path'] not in found:
            found[c['path']] = dict(c, days=days.get(p))
    listed += [_fold(p) for p in found]
    repos = {*listed, *map(_fold, have)}
    folders = [f for f in found.values() if not (f['main'] and _fold(f['main']) in repos)]
    skills = _sources(env)
    names |= {k['name'] for k in skills} | {k['name'] for f in found.values() for k in f['info']['skills']}
    knows = lambda line: any(named(n, line) for n in names)              # чи заборона сама назвала, що забороняє
    raw = words(instructions)
    forbidding = []                                          # рядки інструкцій, що відпали
    said = words(allowed(instructions, knows, forbidding))
    forbidding = words('\n'.join(forbidding))
    for f in folders:
        name = os.path.basename(f['path'])
        #: У рядку, що забороняє, назва теки — згадка й без лапок: «Never touch the app folder».
        f['mentioned'] = (named(name, raw, command=False) or _path_named(f['path'], env.home, instructions)
                          or re.search(rf'(?<![\w-]){re.escape(name)}(?![\w-])', forbidding, re.IGNORECASE) is not None)
        f['all'], f['text'] = words(f['head']), words(allowed(f['head'], knows))
    instructions = allowed(instructions, knows)
    for f in folders:
        by_text = named(os.path.basename(f['path']), said, command=False) or _path_named(f['path'], env.home, instructions)
        wanted = by_text or (f['days'] is not None and f['days'] <= RECENT_DAYS)
        f['why'] = 'agents' if by_text else ''
        banned = f['mentioned'] and not by_text              # названа лише там, де забороняють: свіжа робота цього не скасовує
        f['tick'] = wanted and not (banned or f['main'] or too_wide(f['path'], env.home) or _holds((f['path'], f['raw']), listed))
    #: Відмічені; далі названі в інструкціях без позначки (щоб межа переліку їх не зрізала); далі за датою.
    order = lambda f: (not f['tick'], f['tick'] or not f['mentioned'], f['days'] is None, f['days'] or 0, os.path.basename(f['path']))
    folders.sort(key=order)
    free = sc.FOLDERS_MAX - len(ctx['folders'])
    for f in folders:
        if f['tick']:
            f['tick'], free = free > 0, free - 1
    folders.sort(key=order)
    folders = folders[:OFFER_MAX]
    skills = _skill_rows(ctx, said, raw, folders, skills)
    if unread:
        for row in (*folders, *skills):
            row['tick'] = False
    pipes = [s for s in skills if s['tick'] and s['why']['kind'] == 'agents' and 'pipeline' in s['name']]   # лише з інструкцій простору
    return {'seen': len(paths), 'slow': slow,
            'folders': [{'path': f['path'], 'name': os.path.basename(f['path']), 'short': sc.short(f['path'], env.home),
                         'claudeMd': bool(f['info']['claudeMd']), 'skills': len(f['info']['skills']), 'days': f['days'], 'why': f['why'],
                         'tick': f['tick'], 'tokens': f['info']['tokens']} for f in folders],
            'skills': skills,
            'pipeline': {k: pipes[0][k] for k in ('name', 'from')} if len(pipes) == 1 and not ctx['pipeline'] else None}
