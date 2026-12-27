"""Що лежить на диску за контекстом простору (план D1): скіли (ваші, плагінів, тек проєктів), `CLAUDE.md` тек і оцінка токенів.

Лише читання. Кожна тека читається у своєму потоці, і всі чекаються до однієї миті: тека, що зависла, не тримає решту. Жоден файл
не читається цілим: розмір — зі `stat`, з початку `SKILL.md` і `CLAUDE.md` — лише шапка.
"""
import itertools
import os
import re
import stat
import time

import agent_behaviour
import agent_discover
import space_context as sc

CLAUDE_FILES = ('CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md')
FILE_CAP = 1024 * 1024       # більший файл рахуємо як стільки: оцінка вже далеко за порогом
IMPORT_HEAD = 64 * 1024      # скільки читаємо з `CLAUDE.md`, щоб знайти `@`-імпорти
IMPORTS_MAX = 20
RULES_MAX = 50
FOLDER_SKILLS_MAX = 200
BYTES_PER_TOKEN = 4
IMPORT_RE = re.compile(r'(?<![^\s(])@((?:~/|\.{1,2}/|/)?[\w.][\w./-]*)')


def _size(path):
    """Розмір звичайного файла (не більше `FILE_CAP`) чи `None`."""
    try:
        st = os.stat(path)
    except (OSError, ValueError):
        return None
    return min(st.st_size, FILE_CAP) if stat.S_ISREG(st.st_mode) else None


def file_bytes(path):
    """Вага файла для оцінки токенів: розмір звичайного файла (не більше `FILE_CAP`), інакше 0."""
    return _size(path) or 0


class Skills(list):
    """Скіли теки; `cut` — їх більше, ніж читаємо; `unread` — теку не прочитали: чого тут нема, того ми не знаємо."""
    cut = False
    unread = False


def skills_in(root, prefix, source):
    """Скіли теки `root`: `[{name, from, desc, file}]`. Пропускається тека, чия назва — не імʼя скіла (вона потрапила б у текст для
    агента), і скіл, чий шлях не лишиться одним рядком."""
    out, seen = Skills(), set()
    try:
        with os.scandir(root) as it:
            entries = sorted((e for e in itertools.islice(it, agent_discover.SCAN_MAX) if agent_discover._is_dir(e)), key=lambda e: e.name)
    except (FileNotFoundError, NotADirectoryError):
        return out
    except OSError:
        out.unread = True
        return out
    for e in entries:
        if not agent_behaviour.valid_name(e.name):
            continue
        try:
            item = agent_discover._skill_of(e, prefix, source, seen)
        except Exception:  # noqa: BLE001 — одна зіпсована тека скіла не валить решту
            continue
        md = os.path.join(e.path, 'SKILL.md')
        if item and sc.safe_text(md):
            if len(out) >= FOLDER_SKILLS_MAX:
                out.cut = True
                break
            seen.add(item['name'])
            out.append({'name': item['name'], 'from': source, 'desc': item['desc'], 'file': md})
    return out


def user_skills(env):
    cfg = os.environ.get('CLAUDE_CONFIG_DIR') or os.path.join(env.home, '.claude')
    return skills_in(os.path.join(cfg, 'skills'), '', 'user')


def plugin_skills(env):
    out = Skills()
    for p in agent_discover.enabled_plugins(env.home, env.space):
        got = skills_in(os.path.join(p['path'], 'skills'), p['name'] + ':', 'plugin:' + p['name'])
        out += got
        out.cut = out.cut or got.cut
        out.unread = out.unread or got.unread
    return out


def _imports(path, home):
    """Файли, які `CLAUDE.md` тягне через `@шлях` (один рівень): лише імена з його початку."""
    head = agent_discover._read_head(path, IMPORT_HEAD)
    out = []
    for m in IMPORT_RE.finditer(head):
        ref = m.group(1).rstrip('.')
        ref = home + ref[1:] if ref.startswith('~/') else ref
        out.append(os.path.normpath(os.path.join(os.path.dirname(path), ref)))
        if len(out) >= IMPORTS_MAX:
            break
    return out


def _memory_bytes(folder, home, confine=False):
    """`(байти пам'яті теки, відносний шлях її CLAUDE.md чи None)`: `CLAUDE.md`, його імпорти й `.claude/rules/*.md` без `paths`."""
    seen, total, main = set(), 0, None

    def add(path):
        size = _size(path)
        if size is None:
            return False
        real = os.path.realpath(path)
        if confine and not sc.inside(real, os.path.realpath(folder)):
            return False                  # посилання з теки назовні: не читаємо й не рахуємо
        if real in seen:
            return False
        seen.add(real)
        nonlocal total
        total += size
        return True
    for rel in CLAUDE_FILES:
        path = os.path.join(folder, *rel.split('/'))
        if add(path):
            if main is None and rel != 'CLAUDE.local.md':
                main = rel
            for imported in _imports(path, home):
                add(imported)
    rules = os.path.join(folder, '.claude', 'rules')
    try:
        with os.scandir(rules) as it:
            names = sorted(e.path for e in itertools.islice(it, RULES_MAX) if e.name.endswith('.md'))
    except OSError:
        names = []
    for path in names:
        head = agent_discover._read_head(path, agent_discover.HEAD_MAX)
        if 'paths' not in agent_discover._frontmatter(head):
            add(path)
    return total, main


def _has_rules(folder):
    try:
        with os.scandir(os.path.join(folder, '.claude', 'rules')) as it:
            return any(e.name.endswith('.md') and e.is_file() for e in itertools.islice(it, RULES_MAX))
    except OSError:
        return False


def folder_info(path, env, confine=False):
    """Усе про одну теку проєкту: стан і, коли `ok`, `CLAUDE.md`, скіли й оцінка. `confine` — файли памʼяті лише з самої теки."""
    out = {'path': path, 'state': sc.folder_state(path, env), 'claudeMd': None, 'rules': False, 'skills': [], 'skillsCut': False, 'tokens': 0}
    if out['state'] != 'ok':
        return out
    size, out['claudeMd'] = _memory_bytes(path, env.home, confine)
    out['rules'] = _has_rules(path)
    out['skills'] = skills_in(os.path.join(path, '.claude', 'skills'), '', path)
    out['skillsCut'] = out['skills'].cut
    size += sum(len((s['name'] + s['desc']).encode('utf-8')) for s in out['skills'])
    out['tokens'] = size // BYTES_PER_TOKEN
    return out


def snapshot(ctx, env, timeout=sc.PROBE_S):
    """Контекст + знайдене на диску: `{folders, skills, pipeline}`. Те, що не встигло за `timeout`, — `timeout` (скіл — `found: None`)."""
    until = time.monotonic() + timeout
    probes = {p: sc.start(('folder', p, env), lambda p=p: folder_info(p, env), owner=env.space, path=p) for p in ctx['folders']}
    sources = {s['from'] for s in ctx['skills']}
    if 'user' in sources:
        probes['user'] = sc.start(('user', env.home), lambda: user_skills(env), owner=env.space)
    if any(s.startswith('plugin:') for s in sources):
        probes['plugin'] = sc.start(('plugin', env.home, env.space), lambda: plugin_skills(env), owner=env.space)

    def get(key):
        try:
            return sc.wait(probes[key], until)
        except Exception:  # noqa: BLE001 — не встигло чи зламалось по-своєму: «недоступно», а не 500
            return None
    folders, catalog = [], {}
    for p in ctx['folders']:
        info = get(p) or {'path': p, 'state': 'timeout', 'claudeMd': None, 'rules': False, 'skills': [], 'skillsCut': False, 'tokens': 0}
        folders.append(info)
        if info['state'] == 'ok':
            catalog[p] = info['skills']
        elif info['state'] == 'timeout':
            catalog[p] = None
    for key in ('user', 'plugin'):
        if key in probes:
            catalog[key] = get(key)

    def resolve(s):
        key = 'plugin' if s['from'].startswith('plugin:') else s['from']
        rows = catalog.get(key, [])
        if rows is None:
            return dict(s, found=None, file=None)
        hit = next((r for r in rows if r['name'] == s['name'] and r['from'] == s['from']), None)
        if hit is None and getattr(rows, 'unread', False):
            return dict(s, found=None, file=None)
        return dict(s, found=hit is not None, file=hit['file'] if hit else None)
    skills = [resolve(s) for s in ctx['skills']]
    pipe = next((s for s in skills if ctx['pipeline'] == {'name': s['name'], 'from': s['from']}), None)
    return {'folders': folders, 'skills': skills, 'pipeline': pipe}


def groups(ctx, env, timeout=sc.PROBE_S):
    """Що можна додати в «Скіли»: `[{id, skills: [{name, from, desc}]}]` — ваші, плагінів і кожної теки; порожні групи не йдуть."""
    until = time.monotonic() + timeout
    probes = [('user', sc.start(('user', env.home), lambda: user_skills(env), owner=env.space)),
              ('plugins', sc.start(('plugin', env.home, env.space), lambda: plugin_skills(env), owner=env.space))]
    probes += [(p, sc.start(('folder', p, env), lambda p=p: folder_info(p, env), owner=env.space, path=p)) for p in ctx['folders']]
    out, slow = [], []
    for gid, h in probes:
        try:
            got = sc.wait(h, until)
        except Exception:  # noqa: BLE001
            slow.append(gid)
            continue
        rows = got['skills'] if isinstance(got, dict) else got
        cut = got['skillsCut'] if isinstance(got, dict) else got.cut
        if rows:
            out.append({'id': gid, 'skills': [{k: r[k] for k in ('name', 'from', 'desc')} for r in rows], 'cut': cut})
    return out, slow
