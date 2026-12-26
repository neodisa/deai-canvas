"""Теки проєктів у `.claude/settings.local.json` простору (план D1): щоб агент у ВЛАСНОМУ вікні дизайнера читав їх без питань і не
редагував. Пишемо лише свої елементи двох переліків — `permissions.allow` (`Read(//тека/**)`) і `permissions.deny` (`Edit(//тека/**)`) — і лише те, що
записано за нами в реєстрі (`contextWritten`).

Файл не переписується цілим: елементи вставляються й вирізаються прямо в тексті, тож усе чуже лишається байт у байт, а «додати, тоді
прибрати» повертає файл таким, яким він був. Читання, перевірки й атомарний запис — ті самі, що в `agent_clients` і `claude_hook`.
Спільний (відстежуваний git) файл, файл чужого репозиторію, не JSON, симлінк чи закритий від запису — не чіпаємо й кажемо про це.
"""
import json
import os
import sys
import threading
import time
from json.decoder import scanstring

import agent_clients
import claude_hook
import space_context as sc
import spaces
from atomic_io import SharedLock

REL = claude_hook.FILE
KEYS = ('allow', 'deny')
#: Стани, коли про теку не певні: читання йде, а записана заборона редагувати лишається.
UNSURE = ('missing', 'unreadable', 'timeout', 'moved')
_WS = ' \t\n\r'
#: Один запис наших правил за раз: від читання реєстру до заміни файла. Порядок локів: спершу цей, під ним `spaces.WRITE_LOCK`
#: (запис «нашого»); навпаки ніхто не бере. Диск тек проєктів під цим локом не читається. Реентерабельний: `apply` кличе `sync`.
_LOCK = SharedLock(threading.RLock(), lambda: spaces.lock_path('context.lock'))


def deny_rule(folder):
    """Заборона редагувати все в теці. `//` на початку — абсолютний шлях; `Write(//…)` Claude Code не звіряє ніколи."""
    return f'Edit(/{folder}/**)'


def read_rule(folder):
    """Читати теку без питань. Саме правило, а не `additionalDirectories`: у робочій теці `acceptEdits` без питання виконує й `rm`,
    `mv`, `cp`, тож тека проєкту не стає робочою ніколи."""
    return f'Read(/{folder}/**)'


def wanted(folders):
    return {'allow': [read_rule(f) for f in folders], 'deny': [deny_rule(f) for f in folders]}


def norm_record(v):
    v = v if isinstance(v, dict) else {}
    return {k: [x for x in v.get(k, []) if isinstance(x, str)] if isinstance(v.get(k), list) else [] for k in (*KEYS, 'made')}


def _has(record):
    return any(record.values())


def _rules(record):
    """Чи є в записі наші правила: лише з ними у файлі є абсолютні шляхи, яких `git add -A` не сміє забрати."""
    return any(record.get(k) for k in KEYS)


# ── текст JSON з межами значень ──────────────────────────────────────────────


def _skip(s, i):
    while s[i] in _WS:
        i += 1
    return i


def _scan(s, i):
    """Значення з позиції `i` перевіреного JSON → `(вид, початок, кінець, діти)`; дитина обʼєкта — `(ключ, початок, кінець, значення)`."""
    i = _skip(s, i)
    if s[i] not in '{[':
        _value, end = json.JSONDecoder().raw_decode(s, i)
        return ('value', i, end, [])
    obj = s[i] == '{'
    kids, j = [], _skip(s, i + 1)
    while s[j] not in '}]':
        start = j
        if obj:
            key, j = scanstring(s, j + 1)
            j = _skip(s, _skip(s, j) + 1)              # за двокрапкою
        node = _scan(s, j)
        kids.append((key if obj else None, start, node[2], node))
        j = _skip(s, node[2])
        if s[j] == ',':
            j = _skip(s, j + 1)
    return ('object' if obj else 'array', i, j + 1, kids)


def _find(text, path):
    node = _scan(text, 0)
    for key in path:
        node = next(k[3] for k in node[3] if k[0] == key)
    return node


def _insert(text, path, piece):
    """Дописати `piece` останнім у контейнер за `path`, з тим самим відступом, що в попереднього."""
    _kind, start, _end, kids = _find(text, path)
    if not kids:
        return text[:start + 1] + piece + text[start + 1:]
    _key, at, end, _node = kids[-1]
    j = at
    while text[j - 1] in _WS:
        j -= 1
    gap = text[j:at]
    return text[:end] + ',' + (gap if '\n' in gap else ' ') + piece + text[end:]


def _cut(text, path, index):
    """Вирізати `index`-ту дитину контейнера разом із її комою."""
    kids = _find(text, path)[3]
    _key, start, end, _node = kids[index]
    if index:
        start = kids[index - 1][2]
    elif len(kids) > 1:
        end = kids[1][1]
    return text[:start] + text[end:]


def _cut_key(text, path, key):
    return _cut(text, path, next(i for i, k in enumerate(_find(text, path)[3]) if k[0] == key))


# ── чистий перепис ───────────────────────────────────────────────────────────


def rewrite(raw, want, record, *, grow=True):
    """`(нові байти | None — файла не треба, новий запис «наше»)`. `raw` — байти файла чи `None`. Чуже не рухається; елемент, який у
    переліку вже є не нашим записом, не стає нашим. `grow=False` — нічого не дописуємо (і те, що дизайнер прибрав руками, не
    вертаємо). Нечитне чи не та форма — `OSError`."""
    record = norm_record(record)
    if raw is None:
        if not any(want.values()):
            return None, {}
        perms = {k: list(want[k]) for k in KEYS if want[k]}
        return agent_clients._dump({'permissions': perms}), {**{k: list(want[k]) for k in KEYS}, 'made': ['file', 'permissions', *perms]}
    doc = agent_clients._parse_json(raw, REL)
    perms = doc.get('permissions', {})
    if not isinstance(perms, dict) or any(not isinstance(perms.get(k, []), list) for k in KEYS):
        raise OSError('settings.local.json: unexpected permissions')
    text = raw.decode('utf-8')
    made = set(record['made'])
    present = set(perms)
    ours = {}
    for k in KEYS:
        have = list(perms.get(k, []))
        mine = [x for x in record[k] if x in have]
        for x in mine:
            if x not in want[k]:
                i = len(have) - 1 - have[::-1].index(x)      # наше дописане в кінець: ранішу чужу копію не чіпаємо
                text = _cut(text, ['permissions', k], i)
                del have[i]
        add = [x for x in want[k] if x not in have] if grow else []
        if add:
            if not any(m[0] == 'permissions' for m in _find(text, [])[3]):
                text = _insert(text, [], '"permissions": {}')
                made.add('permissions')
            if k not in present:
                text = _insert(text, ['permissions'], f'"{k}": []')
                made.add(k)
            for x in add:
                text = _insert(text, ['permissions', k], json.dumps(x, ensure_ascii=False))
        ours[k] = [x for x in want[k] if x in mine or x in add]
    now = json.loads(text)
    for k in KEYS:                                          # переліки й `permissions`, які завели МИ і які спорожніли
        if k in made and 'permissions' in now and now['permissions'].get(k) == []:
            text = _cut_key(text, ['permissions'], k)
            made.discard(k)
    if 'permissions' in made and json.loads(text).get('permissions') == {}:
        text = _cut_key(text, [], 'permissions')
        made.discard('permissions')
    if 'file' in made and not json.loads(text):
        return None, {}
    out = {**ours, 'made': sorted(made)}
    return text.encode('utf-8'), out if _has(out) else {}


# ── файл простору ────────────────────────────────────────────────────────────


def _blocked(space_dir):
    """Тека файла (чи найближча наявна над нею) закрита від запису. Сам файл без права запису відсіює читання."""
    folder = os.path.dirname(os.path.join(space_dir, *REL.split('/')))
    while not os.path.isdir(folder):
        folder = os.path.dirname(folder)
    return not os.access(folder, os.W_OK | os.X_OK)


def sync(space_dir, folders, record, save, *, connected, dry=False, deny_only=()):
    """Привести наші елементи до `folders` (читати й не редагувати) і `deny_only` (лише не редагувати). `connected` — Claude Code підключено: лише тоді щось ДОПИСУЄТЬСЯ; без цього наше може
    тільки зменшуватись (теку прибрали з контексту — доступ забирається). `save(запис)` кладе «наше» в реєстр: ДО заміни файла —
    разом старе й нове, щоб збій не лишив у файлі елементів, про які ми не памʼятаємо. → `ok`, `none`, `not-connected`, `shared`,
    `elsewhere`, `unreadable`, `changed`, `unwritten` (запис не вдався: попередній доступ лишається), `stale` (лише `dry`: файл не такий, як має, — його треба
    записати; відповідь Налаштувань тоді пише й каже, чим скінчилось), `left` (Claude Code не підключено, а наші правила у файлі лишились), `exposed` (записано, але git файл бачить)."""
    record = norm_record(record)
    if not folders and not deny_only and not _has(record):
        return 'none'
    if not connected and not _has(record) and not os.path.lexists(os.path.join(space_dir, *REL.split('/'))):
        return 'not-connected'                                   # нема ні нашого, ні файла: казати нема про що
    if agent_clients._too_broad(space_dir):
        return 'unreadable'
    with _LOCK:
        if REL in agent_clients._tracked(space_dir, [REL]):
            return 'shared'
        if claude_hook._elsewhere(space_dir):
            return 'elsewhere'
        want = wanted(folders)
        want['deny'] += [deny_rule(f) for f in deny_only]
        try:
            raw = agent_clients._read_raw(space_dir, REL)
            if not connected:       # наше лише зменшується: файла, якого вже нема, не заводимо знову
                want = {k: [x for x in want[k] if raw is not None and x in record[k]] for k in KEYS}
            data, new = rewrite(raw, want, record, grow=connected)
            if dry:                                    # лише стан для Налаштувань: нічого не пишемо
                if data != raw:                        # файл не такий, як має: «ok» про нього не кажуть
                    return 'stale'
                if _rules(record) and agent_clients.exposed(space_dir, REL):
                    return 'exposed'
                if not connected and norm_record(new)['allow']:
                    return 'left'
                return 'ok' if connected else 'not-connected'
            if data != raw:
                if _blocked(space_dir):      # реєстр не переписуємо на кожному читанні заради файла, який не запишеться
                    return 'unwritten'
                union = {k: sorted(set(record[k]) | set(norm_record(new)[k])) for k in record}
                try:
                    save(union)
                    if data is None:
                        agent_clients._remove(space_dir, REL, raw)
                        agent_clients._unexclude(space_dir, REL, marked_only=True)      # немічений рядок міг написати дизайнер
                    else:
                        agent_clients._write(space_dir, REL, data, raw)
                except (OSError, ValueError, spaces.SpacesError) as e:        # реєстр, який не записався, — той самий незаписаний файл
                    try:
                        save(record if _has(record) else {})
                    except (OSError, ValueError, spaces.SpacesError):
                        pass                                   # диск повний: лишається обʼєднання, воно нічого не забуває
                    return 'changed' if isinstance(e, ValueError) else 'unwritten'
            try:
                save(new)
            except (OSError, ValueError, spaces.SpacesError):
                pass                                           # файл уже такий, як має: запис лишається обʼєднанням і нічого не забуває
            if not any(norm_record(new)[k] for k in KEYS):
                agent_clients.release(space_dir, REL)          # наших правил нема: прибрати свою позначку, коли нема й хуків
            if _rules(new) and agent_clients.exposed(space_dir, REL):
                agent_clients._exclude(space_dir, REL)        # абсолютні шляхи, і в наявному файлі дизайнера: `git add -A` не сміє їх забрати
                if agent_clients.exposed(space_dir, REL):
                    return 'exposed'
        except ValueError:
            return 'changed'
        except (OSError, RecursionError):            # надто глибокий JSON — той самий зіпсований файл
            return 'unreadable'
    if not connected and norm_record(new)['allow']:
        return 'left'
    return 'ok' if connected else 'not-connected'


def start_states(ctx, env):
    """Пустити легку перевірку стану кожної теки контексту; відповіді забирає `read_states`."""
    return {p: sc.start(('state', p, env), lambda p=p: sc.folder_state(p, env), owner=env.space, path=p) for p in ctx['folders']}


def read_states(probes, until):
    """Відповіді `start_states` до миті `until`; хто не встиг — `timeout`."""
    states = {}
    for p, h in probes.items():
        try:
            states[p] = sc.wait(h, until)
        except (sc.Slow, OSError):
            states[p] = 'timeout'
    return states


def probe_states(ctx, env):
    """Стани тек контексту: усі питаються разом і чекаються до однієї миті."""
    until = time.monotonic() + sc.PROBE_S
    return read_states(start_states(ctx, env), until)


def grantable(ctx, env, record, states=None):
    """Теки контексту, які зараз можна віддати агентові. Та, що не відповіла вчасно (чи її нема в `states`), лишається, лише
    коли вже була віддана. `states` — уже зібрані стани; без нього питаються тут (`probe_states`)."""
    if states is None:
        states = probe_states(ctx, env)
    allowed = norm_record(record)['allow']
    had = [p for p in ctx['folders'] if read_rule(p) in allowed]
    return [p for p in ctx['folders'] if states.get(p, 'timeout') == 'ok' or (states.get(p, 'timeout') == 'timeout' and p in had)]


def _space_record(sid):
    """Запис простору з реєстру, у чию теку можна писати, чи `None`."""
    sp = next((s for s in spaces.read_registry()['spaces'] if s.get('id') == sid), None)
    folder = sp.get('path') if sp else None
    if not folder or not os.path.isdir(folder):       # неявний простір теки не має
        return None
    return sp


def apply(sid, c, *, disconnect=False, dry=False, states=None):
    """Синхронізувати файл простору `sid` з його контекстом (`c` — `agent_clients.ctx`). `disconnect` — прибрати все наше;
    `dry` — лише сказати стан.

    Два кроки. Без лока — стани тек (диск проєктів, може зависнути). Під `_LOCK` — контекст, «наше» й «чи підключено» читаються
    ЗАНОВО: інакше зміна, що йшла поруч, лишила б у файлі правило, про яке реєстр не памʼятає, і його вже ніхто б не прибрав.
    Тека, якої нема в станах (її щойно додали), нічого нового не дістає: її віддасть запит, що додав."""
    sp = _space_record(sid)
    if sp is None:
        return 'none'
    ctx = sc.norm(sp.get('context'))
    if not ctx['folders'] and not _has(norm_record(sp.get('contextWritten'))):
        return 'none'
    if disconnect:
        states = {}
    elif states is None:
        states = probe_states(ctx, sc.env_for(sp))
    with _LOCK:
        sp = _space_record(sid)
        if sp is None:
            return 'none'                                       # простору вже нема: нічого не пишемо
        folder, ctx, record = sp['path'], sc.norm(sp.get('context')), sp.get('contextWritten')
        connected = not disconnect and agent_clients.status(folder, 'claude', c)['state'] in ('ok', 'old')
        if not disconnect:
            # Мовчазна тека, що за текстом шляху накриває простір чи задачу (або лежить у них), — відмова: ні читання, ні заборони.
            env = sc.env_for(sp)
            heard = {p: (states or {}).get(p, 'timeout') for p in ctx['folders']}
            states = {p: (sc.own_overlap(p, env) or s) if s == 'timeout' else s for p, s in heard.items()}
        dirs = [] if disconnect else grantable(ctx, None, record, states)
        # Коли не певні (тека не читається, зникла, веде деінде, мовчить — `UNSURE`), читання йде, а записана заборона редагувати
        # лишається; мовчазна тека, вже віддана раніше, лишається й на читання (`grantable`). Відмова (у теці тепер задача простору тощо) забирає й заборону: інакше агент не міг би редагувати свою задачу.
        denied = norm_record(record)['deny']
        deny_only = [] if disconnect else [p for p in ctx['folders'] if p not in dirs and deny_rule(p) in denied
                                              and states[p] in UNSURE]
        return sync(folder, dirs, record, lambda r: spaces.set_context_written(sid, r), connected=connected, dry=dry, deny_only=deny_only)


def sync_spaces(port, deai, *, log=None):
    """Крок старту канваса: кожен простір із контекстом чи з нашими записами. Збій одного — рядок у журнал без шляхів."""
    log = log or (lambda line: print(line, file=sys.stderr))
    if not spaces.layer_on():
        return
    try:
        reg = spaces.read_registry()
    except Exception as e:  # noqa: BLE001
        log(f'context: registry unreadable: {type(e).__name__}')
        return
    for sp in reg.get('spaces', []):
        if 'context' not in sp and 'contextWritten' not in sp:
            continue
        try:
            apply(sp['id'], agent_clients.ctx(port, deai, sp['id']))
        except Exception as e:  # noqa: BLE001 — один простір не зупиняє решту
            log(f'context: skipped {sp.get("id")!r}: {type(e).__name__}')
