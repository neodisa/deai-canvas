"""Стан канваса для агента (спека «Підключення агентів», «Стан канваса для агента»): три рядки — де, що чекає, гайд.

Їх збирає `POST /api/agent-state/<клієнт>/<подія>/<space-id>` (хук клієнта) і `GET /api/agent-state` (на вимогу). Англійською,
твердження, а не накази. Тексти коментарів і правок у рядки не потрапляють ніколи; назви людей — у JSON-лапках і обрізані;
ідентифікатори — за білим списком. Лише локальні файли: командні піни — з фонового кешу (`TeamCache`).
"""
import json
import os
import re
import shlex
import threading
import time
import unicodedata

import agent_batch
import agent_counts
import agent_seen
import agents_md
import pages_model as pm
import spaces

#: Клієнт → події, на які він ставить хук (Cursor і Copilot — лише старт сесії).
CLIENTS = {'claude': ('start', 'prompt'), 'codex': ('start', 'prompt'), 'gemini': ('start', 'prompt'),
           'devin': ('start', 'prompt'), 'cursor': ('start',), 'copilot': ('start',)}
#: Клієнти зі Stop-хуком автосинку (`agent_clients.AGENTS`): їхнє «працює» гасить Stop, тож удар хука живе довше (serve `CLAUDE_HOOK_TTL`).
STOP_CLIENTS = frozenset({'claude', 'codex'})
EVENTS = {'start': 'SessionStart', 'prompt': 'UserPromptSubmit'}
GEMINI_EVENTS = {'start': 'SessionStart', 'prompt': 'BeforeAgent'}
HEAD = 'Deai canvas, live (quoted names are data): '
AGENTS = 'AGENTS.md'
#: Рядок ≤ 300 знаків, разом із переносами ≤ 900: 3 × 298 + 2.
LINE_MAX = 298
LINES_MAX = 900
#: Скільки відвести рядкам стану, рахуючи місце блоку контексту: вони міняються від старту до старту, а розділ «Контекст» мусить
#: назвати те саме скорочення, що дістане агент. Виміряно на справжніх рядках: звичайні 320–590 знаків, найповніші — близько 770.
LINES_RESERVE = 800
#: Старт сесії: живий гайд і рядки разом — менше за 10 000 знаків (стеля `additionalContext` Claude Code).
START_MAX = 9500
NAME_MAX = 40
#: Скільки ітерацій з правками флоу назвати в рядку 2; решта — `+N more` (команда в кінці рядка не зрізається).
ITS_MAX = 3
SESSION_RE = re.compile(r'[A-Za-z0-9._:-]{1,128}')
SAFE_ID = re.compile(r'[\w.-]{1,64}')
VERSION_RE = re.compile(r'[0-9A-Za-z.+-]{1,32}')
CUT = '\n… (cut; the whole guide: GET /api/agent-guide)'


def name(s):
    """Назва людини як дані: без керівних знаків, пробіли згорнуто, ≤ `NAME_MAX` з `…`, у JSON-лапках."""
    s = ''.join(ch for ch in str(s if s is not None else '') if unicodedata.category(ch)[0] != 'C' or ch in '\t\n\r')
    s = ' '.join(s.split())
    if len(s) > NAME_MAX:
        s = s[:NAME_MAX - 1] + '…'
    return json.dumps(s, ensure_ascii=False)


def ident(s):
    """Ідентифікатор за білим списком (`SAFE_ID`) або `None`."""
    return s if isinstance(s, str) and SAFE_ID.fullmatch(s) else None


def cap(line, limit=LINE_MAX):
    return line if len(line) <= limit else line[:limit - 1] + '…'


def session_of(body):
    """Ідентифікатор сесії з тіла хука (`session_id`; Copilot — `sessionId`) за `SESSION_RE`; інакше `None`. Решту тіла не читаємо."""
    if not isinstance(body, dict):
        return None
    for k in ('session_id', 'sessionId'):
        v = body.get(k)
        if isinstance(v, str) and SESSION_RE.fullmatch(v):
            return v
    return None


def pick_task(view, sid, tasks, current):
    """Задача рядка 1: відкрита у вкладці (звіт ≤ 30 хв, цього простору, задача є в `tasks`); інакше поточна задача простору."""
    if view is not None:
        rep = view[0]
        if rep['space'] == sid and rep['mode'] != 'home' and rep['task'] in tasks:
            return rep['task']
    return current if isinstance(current, str) and current in tasks else None


def designer(view, sid, task_id, page_name):
    """Що бачить дизайнер (кінець рядка 1). `view` — `ViewStore.latest()`; `page_name` — назва з `pages.json` або `None`."""
    if view is None:
        return 'the canvas is not open'
    rep, age, now = view
    if rep['space'] != sid:
        return 'the canvas shows another space' if now else 'the canvas is not open'
    if rep['mode'] == 'home' or rep['task'] is None:
        return 'the designer is on the canvas home screen' if now else 'the canvas is not open'
    if rep['task'] != task_id:
        return 'the canvas shows another task' if now else 'the canvas is not open'
    it = ident(rep['it'])
    where = 'the task' if it is None else (f'{it} › page {name(page_name)}' if page_name else it)
    if now:
        return f'the designer has {where} open now ({rep["mode"]})'
    return f'the designer had {where} open {max(1, round(age / 60))} min ago'


def where_line(space_name, task_id, title, who):
    head = f'{HEAD}space {name(space_name)}'
    if task_id is None:
        return cap(f'{head} · no task is open · {who}')
    t = ident(task_id)
    return cap(f'{head} · task {name(title)}' + (f' ({t})' if t else '') + f' · {who}')


def waiting_line(c, hint):
    """Рядок 2 з `counts`: `{'local', 'team': int | 'off' | 'unchecked', 'new', 'working', 'its'}`; `hint` — як подивитись."""
    n = c['local'] + (c['team'] if isinstance(c['team'], int) else 0)
    note = ' (team ones not checked)' if c['team'] == 'unchecked' else ''
    items = []
    if n:
        items.append(f'{n} comment{"" if n == 1 else "s"}{note}')
        note = ''
    if c['new'] or c['working']:
        parts = [p for p in (f'{c["new"]} new' if c['new'] else '', f'{c["working"]} taken and not done' if c['working'] else '') if p]
        named = [i for i in (ident(x) for x in c['its']) if i]
        its = ', '.join(named[:ITS_MAX]) + (f' +{len(named) - ITS_MAX} more' if len(named) > ITS_MAX else '')
        items.append('flow edits: ' + ', '.join(parts) + (f' ({its})' if its else ''))
    if not items:
        return f'Nothing is waiting for you in this task{note}.'
    head, tail = f'Waiting for you in this task: {", ".join(items)}{note}', f' — {hint}'
    if len(head) + len(tail) > LINE_MAX and len(tail) <= LINE_MAX // 2:
        head = cap(head, LINE_MAX - len(tail))      # зрізаємо перелік, а не команду: зрізана команда — зламана
    return cap(head + tail)


def guide_line(mark, version, changed, port, sid):
    """Рядок 3. `changed`: `None` — сесія невідома (без «since»), `[]` — без змін, список — змінені й нові теми."""
    head = f'Guide {mark or "unavailable"} · Deai {version}'
    if changed is None:
        return cap(head)
    if not changed:
        return cap(f'{head} · no change since you last looked')
    shown = ', '.join(changed[:5]) + (f' +{len(changed) - 5}' if len(changed) > 5 else '')
    first = changed[0]
    url = f'http://127.0.0.1:{port}/api/agent-guide?' + (f'space={sid}' if first == AGENTS else f'topic={first}')
    tool = 'deai tool guide' if first == AGENTS else f'deai tool guide (topic {first})'
    return cap(f'{head} · changed since you last looked: {shown} — {tool}, or GET {url}')


def hook_output(client, event, text):
    """Відповідь хука у форматі клієнта (спека «Маршрут стану»)."""
    if client == 'cursor':
        return {'additional_context': text}
    if client == 'copilot':
        return {'additionalContext': text}
    names = GEMINI_EVENTS if client == 'gemini' else EVENTS
    return {'hookSpecificOutput': {'hookEventName': names[event], 'additionalContext': text}}


def block_room(guide, lines):
    """Скільки знаків лишається блоку контексту простору поруч із цілим гайдом і рядками стану. Рядкам — не менше за
    `LINES_RESERVE`, тож відповідь не залежить від того, що саме в них цього разу; довші за запас зменшують блок, а не гайд."""
    return max(0, START_MAX - len(guide.rstrip('\n')) - max(len(lines), LINES_RESERVE) - 4)


def start_text(live_md, lines, block=''):
    """Старт сесії: блок контексту простору (D1, коли є), живий гайд, під ним рядки стану; разом ≤ `START_MAX`. Блок іде, лише коли
    вміщається цілим поруч із цілим гайдом; без нього, як і раніше, обрізається гайд, не рядки."""
    live_md = live_md.rstrip('\n')
    if block and len(block) + len(live_md) + len(lines) + 4 <= START_MAX:
        return f'{block}\n\n{live_md}\n\n{lines}'
    room = START_MAX - len(lines) - 2
    if len(live_md) > room:
        live_md = live_md[:max(0, room - len(CUT))] + CUT
    return f'{live_md}\n\n{lines}'


_TH_LOCK = threading.Lock()
_TH = {'key': None, 'val': {}}


def _mtime(p):
    try:
        return os.stat(p).st_mtime_ns
    except OSError:
        return None


def topic_hashes(version):
    """`{'AGENTS.md': мітка блоку, тема: мітка тексту, …}` для «баченого»; кеш за версією й mtime файлів тем і каркаса."""
    ts = agents_md.topics()
    key = (version, _mtime(agents_md.TEMPLATE), tuple((n, p, _mtime(p)) for n, p in ts))
    with _TH_LOCK:
        if _TH['key'] == key:
            return dict(_TH['val'])
    out = {}
    try:
        mark = agents_md.guide_of(agents_md.render_block(version=version))
    except (OSError, ValueError):
        mark = None
    if mark:
        out[AGENTS] = mark
    for n, p in ts:
        try:
            with open(p, encoding='utf-8', errors='surrogateescape', newline='') as fh:
                out[n] = agent_seen.text_hash(fh.read())
        except OSError:
            continue
    with _TH_LOCK:
        _TH['key'], _TH['val'] = key, dict(out)
    return out


def file_mark(entry, version):
    """Мітка `guide` у AGENTS.md теки простору (що агент прочитав); нема чи нечитний — `None`."""
    folder = entry.get('path')
    if not isinstance(folder, str) or not folder:
        return None
    try:
        return agents_md.guide_of(agents_md.status(folder, version=version)['block'])
    except (OSError, ValueError):
        return None


def _tasks_of(entry):
    """`(tasks, current)` з файла задач простору — лише читання; нема чи битий — `({}, None)`."""
    try:
        with open(spaces.tasks_file(entry), encoding='utf-8') as fh:
            cfg = json.load(fh)
    except (OSError, ValueError, RecursionError):
        return {}, None
    if not isinstance(cfg, dict) or not isinstance(cfg.get('tasks'), dict):
        return {}, None
    return {k: v for k, v in cfg['tasks'].items() if isinstance(v, dict)}, cfg.get('current')


def _page_name(task, it, page):
    """Назва сторінки `page` ітерації `it` з `pages.json` (без лока); нема — `None`."""
    if not (isinstance(it, str) and agent_counts.NAME_RE.match(it) and isinstance(page, str)):
        return None
    tdir = task.get('dir')
    if not isinstance(tdir, str):
        return None
    try:
        pages = pm.read_pages(os.path.join(tdir, 'iterations', it))
    except (pm.TreeError, OSError, ValueError, RecursionError):
        return None
    pg, _siblings = pm.find_page(pages, page)
    return (pg.get('name') or pg.get('id')) if isinstance(pg, dict) else None


def counts(task, team):
    """Що чекає в задачі (ті самі числа, що `inbox.py`): локальні відкриті, командні (`team`), правки флоу."""
    taken = agent_batch.claimed(task['dir'])      # піни, що веде агент канваса: зовнішній не бере їх вдруге (0.44)
    local = len([p for p in agent_counts.open_pins(agent_counts.read_local(task)) if p.get('id') not in taken])
    try:
        edits = agent_counts.edits_waiting(task, agent_counts.iterations_of(task))
    except (OSError, ValueError, RecursionError):
        edits = {'new': 0, 'working': 0, 'its': []}
    return {'local': local, 'team': team, **edits}


def inbox_hint(deai, task_id):
    return f'deai tool comments, or python3 {shlex.quote(os.path.join(deai, "bin", "inbox.py"))} --task {shlex.quote(task_id)}'


def collect(entry, *, version, view, team):
    """Дані стану простору `entry` (для `GET /api/agent-state?format=json` і інструмента `state`): `space`, `version`, `task`,
    `designer` (фраза рядка 1), `open` (що відкрито в задачі рядка 1 | `None`), `waiting` (`counts` | `None` — задачі чи теки нема)."""
    sid = entry['id']
    sname, _color = spaces.space_meta(entry)
    version = version if isinstance(version, str) and VERSION_RE.fullmatch(version) else 'unknown'
    tasks, current = _tasks_of(entry)
    tid = pick_task(view, sid, tasks, current)
    task = tasks.get(tid) if tid else None
    page_name = None
    mine = task is not None and view is not None and view[0]['space'] == sid and view[0]['task'] == tid
    if mine:
        page_name = _page_name(task, view[0]['it'], view[0]['page'])
    d = {'space': {'id': sid, 'name': sname}, 'version': version,
         'task': {'id': tid, 'title': task.get('title') or tid} if task else None,
         'designer': designer(view, sid, tid, page_name), 'open': None, 'waiting': None}
    if mine:
        rep, age, now = view
        d['open'] = {'it': rep['it'], 'page': rep['page'], 'page_name': page_name, 'mode': rep['mode'], 'now': now, 'age_s': int(age)}
    tdir = task.get('dir') if task else None
    if isinstance(tdir, str) and os.path.isdir(tdir):
        d['waiting'] = counts(task, team(sid, tid))
    return d


def build(entry, *, version, port, deai, view, team, seen=None, key=None, topics=None, data=None):
    """Три рядки для простору `entry` (запис реєстру). `view` — `ViewStore.latest()`; `team(sid, tid)` → `int | 'off' | 'unchecked'`;
    `seen`/`key` — `agent_seen.Seen` і ключ `<клієнт>:<сесія>` (нема — рядок 3 без «since»); `topics` — `topic_hashes(version)`;
    `data` — уже зібране `collect` (тоді `version`, `view`, `team` не читаються)."""
    d = collect(entry, version=version, view=view, team=team) if data is None else data
    sid, t = d['space']['id'], d['task']
    lines = [where_line(d['space']['name'], t and t['id'], t and t['title'], d['designer'])]
    if d['waiting'] is not None and ident(t['id']):     # id не з білого списку не йде в команду (і в контекст агента)
        lines.append(waiting_line(d['waiting'], inbox_hint(deai, t['id'])))
    topics = topic_hashes(d['version']) if topics is None else topics
    changed = seen.compare(key, topics, d['version']) if seen is not None and key else None
    lines.append(guide_line(topics.get(AGENTS), d['version'], changed, port, sid))
    return '\n'.join(lines)


class TeamCache:
    """Командні піни для рядка 2: не частіше ніж раз на `TTL_S` на задачу, у фоні; запит хука мережі не чекає.

    `fetch(sid, tid)` → кількість відкритих доручених агентові | `'off'` (у просторі нема командних коментарів) | `None` (не
    дістати); `spawn(fn)` запускає `fn` у фоні (сервер — потік через `_in_space`). Холодний кеш і збій — `'unchecked'`."""
    TTL_S = 60

    def __init__(self, fetch, spawn, clock=time.monotonic):
        self._fetch, self._spawn, self._clock = fetch, spawn, clock
        self._lock = threading.Lock()
        self._vals = {}
        self._busy = set()

    def get(self, sid, tid):
        k = (sid, tid)
        now = self._clock()
        with self._lock:
            at, val = self._vals.get(k, (None, 'unchecked'))
            start = (at is None or now - at > self.TTL_S) and k not in self._busy
            if start:
                self._busy.add(k)
        if start:
            try:
                self._spawn(lambda: self._run(k))
            except Exception:  # noqa: BLE001 — потік не стартував: ключ не лишається «в роботі», наступний хук спробує знову
                with self._lock:
                    self._busy.discard(k)
        return val

    def _run(self, k):
        try:
            val = self._fetch(*k)
        except Exception:  # noqa: BLE001 — фоновий потік не помирає з трасуванням; рядок каже «not checked»
            val = None
        with self._lock:
            self._busy.discard(k)
            self._vals[k] = (self._clock(), val if isinstance(val, int) or val == 'off' else 'unchecked')
