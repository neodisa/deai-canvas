"""AGENTS.md простору (етап Е, 0.31.0): блок з шаблону Deai між маркерами + «Ваше» навколо нього.

Блок НЕ залежить від компʼютера (тека простору спільна через git): жодних абсолютних шляхів, імені користувача й імені
простору; єдина підстановка шаблону — `{version}` у маркері begin. Шляхи установки віддає лише відповідь API (`paths`).
Блок (23.11.2026) — каркас + індекс тем (`docs/agents/*.md`, `app/modules/<id>/agent.md`) і видима мітка `guide <хеш>`: хеш змісту без версії, тож підняття версії без зміни тексту файла не переписує.
Текст користувача (до й після блоку) зберігається байт-у-байт: читання/запис без перекладу рядків, `surrogateescape`.
Нечитний файл (права, тека замість файла, симлінк) — `OSError` із `status`/`write`; запис ще раз звіряє файл перед заміною (`ValueError('changed')`).
Файл із НОВІШОЇ версії Deai ніколи не «понижується» (`write` → `ValueError('newer')`). Запис атомарний.
"""
import hashlib
import os
import re
import tempfile

NAME = 'AGENTS.md'
BEGIN_RE = re.compile(r'^<!-- deai:begin v(?P<v>[0-9.]+)[^\n]*-->\r?$', re.M)
END = '<!-- deai:end -->'
TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'templates', 'agents.md')
#: Теми довідки агента (23.11.2026): `docs/agents/<тема>.md` цієї установки й `agent.md` вбудованих модулів (`module-<id>`).
DOCS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs', 'agents')
MODULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modules')
TOPIC_RE = re.compile(r'^[a-z][a-z0-9-]*$')
GUIDE_RE = re.compile(r'\(guide ([0-9a-f]{8})\)')
_VER_RE = re.compile(r'^[0-9]+(\.[0-9]+)*$')
_ENC = {'encoding': 'utf-8', 'errors': 'surrogateescape', 'newline': ''}


def version_tuple(v):
    """`'0.31.0'` → `(0, 31, 0)`; не semver (`'unknown'`, `None`, `'1..2'`) → `None`."""
    if not isinstance(v, str) or not _VER_RE.match(v):
        return None
    return tuple(int(x) for x in v.split('.'))


def _text_of(path):
    with open(path, **_ENC) as f:
        return f.read()


def topics():
    """`[(імʼя, шлях)]`: `docs/agents/<тема>.md` за абеткою (імʼя не за `TOPIC_RE`, зокрема з `_` на початку, — не тема), далі
    `module-<id>` для кожного `app/modules/<id>/agent.md` за абеткою. Теки нема — порожньо. Префікс `module-` зарезервовано
    за модулями: файл `docs/agents/module-*.md` — не тема."""
    out = []
    try:
        names = os.listdir(DOCS)
    except OSError:
        names = []
    for stem, fn in sorted((fn[:-3], fn) for fn in names if fn.endswith('.md')):
        if TOPIC_RE.fullmatch(stem) and not stem.startswith('module-') and os.path.isfile(os.path.join(DOCS, fn)):
            out.append((stem, os.path.join(DOCS, fn)))
    try:
        mods = sorted(os.listdir(MODULES))
    except OSError:
        mods = []
    for mid in mods:
        p = os.path.join(MODULES, mid, 'agent.md')
        if TOPIC_RE.fullmatch(mid) and os.path.isfile(p):
            out.append((f'module-{mid}', p))
    return out


def topic_summary(text):
    """Рядок 2 теми (рядок індексу) без пробілів по краях; нема — `''`."""
    lines = text.replace('\r\n', '\n').split('\n')
    return lines[1].strip() if len(lines) > 1 else ''


def topic_text(name):
    """Текст теми `name` або `None`. Шукаємо лише серед `topics()`: імʼя із запиту ніколи не стає шляхом."""
    for n, p in topics():
        if n == name:
            return _text_of(p)
    return None


def index_lines():
    """Індекс блоку: по рядку на тему, `` - `<тема>` — <рядок 2> ``; тем нема — `''`."""
    return '\n'.join(f'- `{n}` — {topic_summary(_text_of(p))}' for n, p in topics())


def guide_hash(text):
    """Мітка `guide`: перші 8 hex sha256 блоку БЕЗ рядка begin (версія не впливає), у якому кожен `{guide}` уже замінено на `''`."""
    return hashlib.sha256(_body(text).encode('utf-8', 'surrogateescape')).hexdigest()[:8]


def guide_of(block):
    """Мітка `guide` з тексту блоку (`(guide xxxxxxxx)`); нема — `None`."""
    m = GUIDE_RE.search(block) if isinstance(block, str) else None
    return m.group(1) if m else None


def render_block(*, version):
    """Блок із маркерами, закінчується `\\n`: каркас, `{version}` (рядок begin), `{index}` (`index_lines`), `{guide}` (`guide_hash`).
    Версія не числова → `ValueError('version')` (маркер не розібрався б назад)."""
    if version_tuple(version) is None:
        raise ValueError('version')
    text = _text_of(TEMPLATE).replace('{version}', version).replace('{index}', index_lines())
    return text.replace('{guide}', guide_hash(text.replace('{guide}', '')))


def _parts(text):
    """`(before, block, after, file_version)`; блоку нема (або begin без end) → `(text, None, '', None)`."""
    m = BEGIN_RE.search(text)
    if m:
        e = text.find(END, m.end())
        if e >= 0:
            nl = text.find('\n', e)
            stop = len(text) if nl < 0 else nl + 1
            return text[:m.start()], text[m.start():stop], text[stop:], m.group('v')
    return text, None, '', None


def split(text):
    """`(block | None, own, file_version | None)`: `own` — увесь текст поза блоком (до + після)."""
    before, block, after, fv = _parts(text)
    return block, before + after, fv


def _body(block):
    """Блок без рядка begin й без `\\r` (порівняння не залежить від перекладу рядків)."""
    return block.replace('\r\n', '\n').split('\n', 1)[1] if block else ''


def _path(space_dir):
    return os.path.join(space_dir, NAME)


def _read(space_dir):
    """Текст файла чи `None` (файла нема). Симлінк і не-звичайний файл — `OSError` (як і будь-яка інша відмова читання):
    такий AGENTS.md ми не читаємо й не замінюємо (заміна розірвала б симлінк)."""
    p = _path(space_dir)
    if os.path.islink(p) or (os.path.exists(p) and not os.path.isfile(p)):
        raise OSError(f'{NAME}: not a regular file')
    try:
        with open(p, **_ENC) as f:
            return f.read()
    except FileNotFoundError:
        return None


def status(space_dir, *, version):
    text = _read(space_dir)
    out = {'path': _path(space_dir), 'exists': text is not None, 'hasBlock': False, 'outdated': False,
           'newer': False, 'version': version, 'fileVersion': None, 'block': None, 'own': '', 'text': ''}
    if text is None:
        return out
    block, own, fv = split(text)
    out.update(hasBlock=block is not None, fileVersion=fv, block=block, own=own, text=text)
    cur, ft = version_tuple(version), version_tuple(fv)
    if block is not None and cur is not None and ft is not None:
        if ft > cur:
            out['newer'] = True
        elif ft < cur:
            out['outdated'] = _body(block) != _body(render_block(version=version))
    return out


def write(space_dir, *, version, only_stale=False):
    """Створити/оновити AGENTS.md; повертає `status` після запису. Файл новішої версії → `ValueError('newer')`, файл цілий.
    `only_stale=True` (автооновлення при старті): рішення за ВЛАСНИМ читанням цього виклику — пишемо лише коли файл є, блок є
    й він застарів; інакше `ValueError('changed')` без запису (людина прибрала блок чи файл між перевіркою й записом)."""
    st = status(space_dir, version=version)
    if st['newer']:
        raise ValueError('newer')
    if only_stale and not (st['exists'] and st['hasBlock'] and st['outdated']):
        raise ValueError('changed')
    new = render_block(version=version)
    if not st['exists']:
        text = new
    else:
        old = st['text']
        before, block, after, _ = _parts(old)
        text = before + new + after if block is not None else new + '\n' + old
    path = _path(space_dir)
    old = st['text'] if st['exists'] else None
    if st['exists'] and text == old:
        return st
    mode = None
    try:
        mode = os.stat(path).st_mode & 0o777
    except OSError:
        pass
    tmp = tempfile.NamedTemporaryFile('w', dir=space_dir, prefix='.AGENTS.', suffix='.tmp', delete=False, **_ENC)
    try:
        with tmp:
            tmp.write(text)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.chmod(tmp.name, 0o644 if mode is None else mode)
        if _read(space_dir) != old:      # файл змінили між читанням і заміною: чужу правку не губимо
            raise ValueError('changed')
        os.replace(tmp.name, path)
    except BaseException:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass
        raise
    return status(space_dir, version=version)


# ----------------------------------------------------------------------------------- CLAUDE.md (0.33.0)
# Claude Code (перевірено 20.11.2026 на 2.1.322) не читає AGENTS.md, коли вище по теках є будь-який CLAUDE.md; CLAUDE.md у теці
# простору з рядком `@AGENTS.md` це лагодить. Наявний CLAUDE.md змінює ЛИШЕ `claude_connect` (кнопка «Підключити» = згода людини).

CLAUDE_NAME = 'CLAUDE.md'
#: Вказівник Gemini CLI (план В підключення агентів): той самий рядок `@AGENTS.md`, ті самі правила, що для CLAUDE.md.
GEMINI_NAME = 'GEMINI.md'
_IMPORT_RE = re.compile(r'^[ \t]*@(?:\./)?AGENTS\.md[ \t]*\r?$', re.M)
_IMPORT_LINE = '@AGENTS.md\n'


def _claude_path(space_dir, name=CLAUDE_NAME):
    return os.path.join(space_dir, name)


def _claude_read(space_dir, name=CLAUDE_NAME):
    """Текст CLAUDE.md (`name` — GEMINI.md) чи `None` (файла нема). Симлінк, не-звичайний файл, відмова читання — `OSError` (як `_read`)."""
    p = _claude_path(space_dir, name)
    if os.path.islink(p) or (os.path.lexists(p) and not os.path.isfile(p)):
        raise OSError(f'{name}: not a regular file')
    try:
        with open(p, **_ENC) as f:
            return f.read()
    except FileNotFoundError:
        return None


def claude_status(space_dir, name=CLAUDE_NAME):
    """`{state, path}`: `ok` (є рядок `@AGENTS.md` чи `@./AGENTS.md`), `missing`, `no-import`, `unreadable`. Не кидає. `name` — файл-вказівник
    (`GEMINI_NAME` — Gemini CLI)."""
    p = _claude_path(space_dir, name)
    try:
        text = _claude_read(space_dir, name)
    except (OSError, ValueError):
        return {'state': 'unreadable', 'path': p}
    if text is None:
        return {'state': 'missing', 'path': p}
    return {'state': 'ok' if _IMPORT_RE.search(text) else 'no-import', 'path': p}


def claude_ensure(space_dir, name=CLAUDE_NAME):
    """Новий простір і «Створити» AGENTS.md: CLAUDE.md з `@AGENTS.md` ЛИШЕ коли його нема (`O_EXCL`); наявний не чіпаємо.
    `True` — створено."""
    try:
        with open(_claude_path(space_dir, name), 'x', **_ENC) as f:
            f.write(_IMPORT_LINE)
        return True
    except FileExistsError:
        return False


def claude_connect(space_dir, name=CLAUDE_NAME):
    """«Підключити»: нема файла — створити з `@AGENTS.md`; є без імпорту — дописати `@AGENTS.md` і порожній рядок НА ПОЧАТОК
    (решта байт у байт, права ті самі, запис атомарний); уже підключено — нічого. Нечитний — `OSError`; файл змінили між читанням
    і заміною — `ValueError('changed')`. Повертає `claude_status` після запису."""
    text = _claude_read(space_dir, name)
    if text is None:
        if not claude_ensure(space_dir, name):
            raise ValueError('changed')          # файл зʼявився між читанням і створенням
        return claude_status(space_dir, name)
    if _IMPORT_RE.search(text):
        return claude_status(space_dir, name)
    path = _claude_path(space_dir, name)
    mode = os.stat(path).st_mode & 0o777
    tmp = tempfile.NamedTemporaryFile('w', dir=space_dir, prefix=f'.{name.split(".")[0]}.', suffix='.tmp', delete=False, **_ENC)
    try:
        with tmp:
            tmp.write(_IMPORT_LINE + '\n' + text)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.chmod(tmp.name, mode)
        if _claude_read(space_dir, name) != text:      # чужу правку не губимо
            raise ValueError('changed')
        os.replace(tmp.name, path)
    except BaseException:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass
        raise
    return claude_status(space_dir, name)
