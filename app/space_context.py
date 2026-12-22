"""Контекст простору (план D1): теки проєктів, скіли, пайплайн, інструкції дизайнера.

Особисте й машинне: лежить у записі простору реєстру `<DEAI_HOME>/spaces.json` (ключ `context`), ніколи в `space.json`, `AGENTS.md`
чи `CLAUDE.md`. Теки проєктів Deai лише читає.

Усе, що прийшло з диска (імена тек і скілів, шляхи), — ЧУЖЕ: перевіряється тут, перш ніж потрапить у текст для агента. Кожне звернення
до теки проєкту — з лімітом часу: мережева тека, що зависла, не тримає ні запит, ні хук старту.
"""
import json
import os
import threading
import time
import unicodedata
from collections import namedtuple

import agent_behaviour
import spaces

try:
    import fcntl
except ImportError:                  # Windows: там пишемо по-старому (`true_case`)
    fcntl = None

FOLDERS_MAX = 10
SKILLS_MAX = 20
PATH_MAX = 1024          # байтів
PROBE_S = 1.5            # одна відповідь Налаштувань чекає диск не довше
#: Знаки, з якими шлях не стає правилом `Edit(//…/**)` (шаблони gitignore) чи міг би пронести тег у текст для агента (`<`, `>`) —
#: таку теку не беремо.
BAD_PATH_CHARS = '*?[]{}\\<>'

#: Оточення перевірок: домівка, тека простору й теки його задач (у них агент пише, тож теками проєктів вони бути не можуть).
Env = namedtuple('Env', 'home space tasks')


def empty():
    return {'rev': 0, 'folders': [], 'skills': [], 'pipeline': None}


def safe_text(s):
    """Рядок без керівних, форматних і сурогатних знаків та без роздільників рядків: такий лишається одним рядком будь-де."""
    return isinstance(s, str) and not any(unicodedata.category(c)[0] == 'C' or unicodedata.category(c) in ('Zl', 'Zp') for c in s)


def path_ok(p):
    """Шлях, який можна зберегти, показати агентові й поставити в правило: абсолютний, один рядок, без знаків шаблонів."""
    return (safe_text(p) and os.path.isabs(p) and not any(c in BAD_PATH_CHARS for c in p)
            and len(p.encode('utf-8', 'replace')) <= PATH_MAX)


def valid_from(v, folders):
    """Джерело скіла: `user`, `plugin:<імʼя>` чи тека з переліку."""
    if v == 'user' or v in folders:
        return True
    return isinstance(v, str) and v.startswith('plugin:') and agent_behaviour.valid_name(v[7:])


def _skill(v):
    """`{name, from}` чи `None`. Джерело-тека, якої вже нема в переліку, лишається (показуємо «не знайдено»), доки це придатний шлях."""
    if not isinstance(v, dict):
        return None
    name, src = v.get('name'), v.get('from')
    if not agent_behaviour.valid_name(name) or not isinstance(src, str) or not (valid_from(src, ()) or path_ok(src)):
        return None
    return {'name': name, 'from': src}


def norm(raw):
    """Значення з реєстру (його можна правити руками) → правильної форми; зайве й зіпсоване відкидається."""
    out = empty()
    if not isinstance(raw, dict):
        return out
    if isinstance(raw.get('rev'), int) and not isinstance(raw.get('rev'), bool) and raw['rev'] >= 0:
        out['rev'] = raw['rev']
    for p in raw.get('folders') if isinstance(raw.get('folders'), list) else []:
        if isinstance(p, str) and path_ok(p) and p not in out['folders'] and len(out['folders']) < FOLDERS_MAX:
            out['folders'].append(p)
    for v in raw.get('skills') if isinstance(raw.get('skills'), list) else []:
        s = _skill(v)
        if s and s not in out['skills'] and len(out['skills']) < SKILLS_MAX:
            out['skills'].append(s)
    pipe = _skill(raw.get('pipeline'))
    out['pipeline'] = pipe if pipe in out['skills'] else None
    return out


def is_empty(ctx):
    return not (ctx['folders'] or ctx['skills'])


# ── ліміт часу ────────────────────────────────────────────────────────────────


class Slow(Exception):
    """Диск не відповів вчасно."""


_BUSY = {}                      # ключ → (потік, коробка з відповіддю): на одну теку, що зависла, — один потік, а не по одному на запит
_BUSY_LOCK = threading.Lock()
BUSY_MAX = 32


def start(key, fn, *, owner='', path=None):
    """Пустити читання `fn` у фоні (чи пристати до того, що вже йде за тим самим ключем) → ручка для `wait`. `owner` — простір: місця для
    завислих читань рахуються на кожен окремо. `path` — тека: поки її читання висить, другого їй не пускають. `None` — не пущено."""
    with _BUSY_LOCK:
        h = _BUSY.get(key)
        if h is not None and h[0].is_alive():
            return h
        for k in [k for k, v in _BUSY.items() if not v[0].is_alive()]:
            del _BUSY[k]
        now = time.monotonic()
        mine = [(k, v) for k, v in _BUSY.items() if v[2] == owner]
        # Легкій перевірці стану не заважають подробиці тієї ж теки, що читаються довго: вона чекає лише на таку ж свою.
        if len(mine) >= BUSY_MAX or (path is not None and any(
                v[3] == path and now - v[4] > PROBE_S and (key[0] != 'state' or k[0] == 'state') for k, v in mine)):
            return None
        box = []

        def run():
            try:
                box.append((True, fn()))
            except BaseException as e:  # noqa: BLE001 — виняток переносимо тому, хто чекає
                box.append((False, e))
        h = _BUSY[key] = (threading.Thread(target=run, daemon=True, name='deai-context-probe'), box, owner, path, now)
        h[0].start()
    return h


def wait(h, until):
    """Відповідь ручки до миті `until` (`time.monotonic`), але не довше за `PROBE_S` від її старту: завислу теку чекають один раз.
    Не встигла — `Slow`."""
    if h is None:
        raise Slow()
    h[0].join(max(0.0, min(until, h[4] + PROBE_S) - time.monotonic()))
    if h[0].is_alive() or not h[1]:
        raise Slow()
    ok, v = h[1][0]
    if not ok:
        raise v
    return v


def bounded(key, fn, timeout=PROBE_S, *, owner='', path=None):
    return wait(start(key, fn, owner=owner, path=path), time.monotonic() + timeout)


# ── теки ──────────────────────────────────────────────────────────────────────


def expand(raw, home):
    """Введене людиною → абсолютний шлях чи `None`: лапки довкола (так копіює термінал) знімаються, `~` — домівка. Шлях із `..`
    лишається як є: `..` після посилання — це тека над його ЦІЛЛЮ, тож розкриває його лише `_check` через `realpath`."""
    s = raw.strip() if isinstance(raw, str) else ''
    if len(s) >= 2 and s[0] == s[-1] and s[0] in '"\'':
        s = s[1:-1]
    if s == '~' or s.startswith('~/'):
        s = home + s[1:]
    if not s or not spaces._usable_path_text(s) or not os.path.isabs(s):
        return None
    if '..' in s.split(os.sep):
        return os.sep + s.lstrip(os.sep)
    return spaces._text(s)


def true_case(path):
    """Той самий шлях із написанням імен, як на диску: на macOS `~/work/Repo` і `~/Work/repo` — одна тека, а правило дозволів
    порівнює рядки. Тека, яку не переглянути, лишає введене."""
    out = os.sep
    for part in [p for p in path.split(os.sep) if p]:
        name = part
        try:
            with os.scandir(out) as it:
                names = [e.name for e in it]
            if part not in names:
                want = unicodedata.normalize('NFC', part).casefold()
                for n in names:
                    if unicodedata.normalize('NFC', n).casefold() == want and os.path.samefile(os.path.join(out, n), os.path.join(out, part)):
                        name = n
                        break
        except OSError:
            pass
        out = os.path.join(out, name)
    return out


def disk_spelling(path):
    """Справжній шлях наявної теки з написанням імен, як на диску. Нею користуються і додавання теки, і її стан, тож двох різних
    відповідей не буває. На macOS шлях відкритої теки називає система (`F_GETPATH`): батьків не переглядаємо, і тека, яку не
    переглянути, не ховає написання. Відповідь береться, лише коли це та сама тека; інакше — `true_case` від `realpath`."""
    get = getattr(fcntl, 'F_GETPATH', None)
    if get is not None:
        try:
            fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY | os.O_NONBLOCK)
            try:
                said = os.fsdecode(fcntl.fcntl(fd, get, bytes(1024)).split(b'\0', 1)[0])
            finally:
                os.close(fd)
            if os.path.isabs(said) and os.path.samefile(said, path):
                return said
        except (OSError, ValueError):
            pass
    return true_case(spaces._real(path))


def inside(p, q):
    """`p` == `q` чи всередині — за текстом і за файловою системою (регістр, NFD)."""
    return spaces._under(p, q) or spaces._fs_under(p, q)


def refusal(real, env):
    """Чому теку з `realpath` `real` не можна взяти в контекст (`None` — можна)."""
    if not path_ok(real):
        return 'path-bad-chars'
    home = os.path.realpath(env.home)
    if real == os.sep or inside('/Volumes', real) or inside(home, real):      # сама `/Volumes` — це всі диски разом
        return 'path-too-broad'
    if spaces._home_system(real, home):
        return 'path-system'
    if not spaces._under(real, home):
        sysdirs = {*spaces.SYSTEM_DIRS, *(os.path.realpath(d) for d in spaces.SYSTEM_DIRS)}
        if any(spaces._under(real, d) for d in sysdirs):
            return 'path-system'
    for own in [env.space, *env.tasks]:
        if not own:
            continue
        mine = os.path.realpath(own)
        if inside(real, mine):
            return 'path-in-space'
        if inside(mine, real):
            return 'space-in-path'
    return None


def own_overlap(path, env):
    """Чи перетинається тека `path` з простором або теками задач ЛИШЕ ЗА ТЕКСТОМ шляхів: `path-in-space`, `space-in-path`, `None`.
    Диска не торкається — нею питають про теку, чий диск мовчить."""
    for own in [env.space, *env.tasks]:
        if own and spaces._under(path, own):
            return 'path-in-space'
        if own and spaces._under(own, path):
            return 'space-in-path'
    return None


def _open_dir(path):
    """`None` — тека читається; інакше код причини."""
    try:
        if not os.path.isdir(path):
            os.stat(path)                 # нема чи нема права — різні причини
            return 'path-not-dir'
        with os.scandir(path) as it:
            next(it, None)
    except (FileNotFoundError, NotADirectoryError):
        return 'path-missing'
    except OSError:
        return 'path-unreadable'
    return None


def _check(path, env):
    """`(канонічний шлях, None)` чи `(None, код)` для теки, яку хочуть додати. Читає диск: кликати під лімітом часу."""
    code = _open_dir(path)
    if code:
        return None, code
    real = disk_spelling(path)
    code = refusal(real, env)
    return (None, code) if code else (real, None)


#: Та сама перевірка, що й у `folder-add`, — для «Знайти контекст» (під власним лімітом часу).
check_path = _check


def check_folder(raw, env, timeout=PROBE_S):
    """Нова тека від людини → `(канонічний шлях, None)` чи `(None, код)`."""
    path = expand(raw, env.home)
    if path is None:
        return None, 'path-not-absolute'
    try:
        return bounded(('add', path, env.space), lambda: _check(path, env), timeout, owner=env.space, path=path)
    except Slow:
        return None, 'path-timeout'


def folder_state(path, env):
    """Стан збереженої теки: `ok`, `missing`, `unreadable`, `moved` (тепер веде в інше, безпечне місце) чи код відмови — і за тим
    місцем, куди веде тепер. Викликати під лімітом часу."""
    code = _open_dir(path)
    if code:
        return {'path-missing': 'missing', 'path-not-dir': 'missing'}.get(code, 'unreadable')
    now = disk_spelling(path)
    if now != path:                      # і перейменування лише регістром чи формою Unicode: правило зі старим написанням не пишемо
        return refusal(now, env) or 'moved'     # Claude Code іде за посиланням: заборона лягла б там, куди воно веде
    return refusal(path, env) or 'ok'


def same_folder(path, others, timeout=PROBE_S, *, owner=''):
    """Чи є `path` серед `others` — рядком або тією самою текою на диску. Усі порівняння йдуть разом і чекаються до однієї миті."""
    if path in others:
        return True
    until = time.monotonic() + timeout
    probes = [start(('same', path, o), lambda o=o: spaces._same_dir(path, o), owner=owner, path=o) for o in others]
    for h in probes:
        try:
            if wait(h, until):
                return True
        except Slow:
            continue
    return False


def env_for(sp):
    """Оточення перевірок для запису простору реєстру (читає лише його файл задач)."""
    tasks = spaces._abs_paths(t.get('dir') for t in spaces._space_tasks(sp).values() if isinstance(t, dict))
    return Env(os.path.expanduser('~'), sp.get('path') or '', tuple(tasks))


def short(path, home):
    """`~/…` для показу (збережений шлях — справжній, тож і домівку порівнюємо справжню)."""
    home = os.path.realpath(home)
    return '~' + path[len(home):] if path == home or path.startswith(home.rstrip(os.sep) + os.sep) else path


# ── зміни ─────────────────────────────────────────────────────────────────────


class Refused(ValueError):
    """Зміну не прийнято. `code` іде в API; `extra` — поля відповіді."""
    def __init__(self, code, **extra):
        super().__init__(code)
        self.code, self.extra = code, extra


def _wanted_skill(v, folders):
    s = _skill(v)
    if s is None or not valid_from(s['from'], folders):
        raise Refused('bad-skill')
    return s


def apply(ctx, op):
    """Одна зміна поверх прочитаного: `(новий контекст, чи змінився)`. Шляхи в `op` уже перевірені й канонічні (`check_folder`): тут
    диск не читається, тож це кличуть під локом реєстру. Відмова — `Refused`."""
    out = json.loads(json.dumps(ctx))
    kind = op.get('op')
    if kind == 'folder-add':
        if op['path'] in out['folders']:
            raise Refused('path-dup')
        if len(out['folders']) >= FOLDERS_MAX:
            raise Refused('too-many', max=FOLDERS_MAX)
        out['folders'].append(op['path'])
    elif kind == 'folder-remove':
        out['folders'] = [p for p in out['folders'] if p != op.get('path')]
    elif kind == 'folder-move':
        old, new = op.get('path'), op['to']
        if old not in out['folders']:
            raise Refused('path-missing')
        if new != old and new in out['folders']:
            raise Refused('path-dup')
        out['folders'][out['folders'].index(old)] = new
        for s in [*out['skills'], out['pipeline'] or {}]:
            if s.get('from') == old:
                s['from'] = new
    elif kind == 'skill-add':
        s = _wanted_skill(op, out['folders'])
        if s not in out['skills']:
            if len(out['skills']) >= SKILLS_MAX:
                raise Refused('too-many', max=SKILLS_MAX)
            out['skills'].append(s)
    elif kind == 'add-many':
        # «Додати вибране» (D3): усе разом чи нічого. Те, що тим часом додало інше вікно, — не відмова.
        out['folders'] += [p for p in dict.fromkeys(op['folders']) if p not in out['folders']]
        if len(out['folders']) > FOLDERS_MAX:
            raise Refused('too-many', max=FOLDERS_MAX)
        bad = []
        for v in op['skills']:
            s = _skill(v)
            if s is None or not valid_from(s['from'], out['folders']):
                bad.append({'name': v.get('name'), 'from': v.get('from'), 'code': 'bad-skill'})
            elif s not in out['skills']:
                out['skills'].append(s)
        if bad:                                  # кожен, що не пройшов, названий: сторінка знімає саме його
            raise Refused('add-refused', rows=bad)
        if len(out['skills']) > SKILLS_MAX:
            raise Refused('too-many-skills', max=SKILLS_MAX)
        pipe = _skill(op.get('pipeline'))
        if out['pipeline'] is None:             # не відмічений скіл пайплайном не лишиться: `norm` його зніме
            out['pipeline'] = pipe
    elif kind == 'skill-remove':
        s = {'name': op.get('name'), 'from': op.get('from')}
        out['skills'] = [x for x in out['skills'] if x != s]
        if out['pipeline'] == s:
            out['pipeline'] = None
    elif kind == 'pipeline':
        s = None if op.get('name') is None else {'name': op.get('name'), 'from': op.get('from')}
        if s is not None and s not in out['skills']:
            raise Refused('bad-pipeline')
        out['pipeline'] = s
    else:
        raise Refused('bad-op')
    changed = out != ctx
    if changed:
        out['rev'] = ctx['rev'] + 1
    return out, changed
