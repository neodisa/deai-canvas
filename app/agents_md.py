"""AGENTS.md простору (етап Е, 0.31.0): блок з шаблону Deai між маркерами + «Ваше» навколо нього.

Блок НЕ залежить від компʼютера (тека простору спільна через git): жодних абсолютних шляхів, імені користувача й імені
простору; єдина підстановка шаблону — `{version}` у маркері begin. Шляхи установки віддає лише відповідь API (`paths`).
Блок (23.11.2026) — каркас + індекс тем (`docs/agents/*.md`, `app/modules/<id>/agent.md`) і видима мітка `guide <хеш>`: хеш змісту без версії, тож підняття версії без зміни тексту файла не переписує.
Текст користувача (до й після блоку) зберігається байт-у-байт: читання/запис без перекладу рядків, `surrogateescape`.
Нечитний файл (права, тека замість файла, симлінк) — `OSError` із `status`/`write`; запис ще раз звіряє файл перед заміною (`ValueError('changed')`).
Файл із НОВІШОЇ версії Deai ніколи не «понижується» (`write` → `ValueError('newer')`). Запис атомарний.
"""
import difflib
import hashlib
import os
import re
import tempfile
import threading

NAME = 'AGENTS.md'
#: Маркер — на початку рядка з БУДЬ-ЯКИМ кінцем (`\n`, `\r\n`, самий `\r`): `^` у `re` знає лише `\n`.
_BOL = r'(?<![^\r\n])'
BEGIN_RE = re.compile(_BOL + r'<!-- deai:begin v(?P<v>[0-9.]+)[^\r\n]*-->(?![^\r\n])')
_EOL_RE = re.compile(r'\r\n|\r|\n')
END = '<!-- deai:end -->'
TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'templates', 'agents.md')
#: Теми довідки агента (23.11.2026): `docs/agents/<тема>.md` цієї установки й `agent.md` вбудованих модулів (`module-<id>`).
DOCS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'docs', 'agents')
MODULES = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'modules')
TOPIC_RE = re.compile(r'^[a-z][a-z0-9-]*$')
GUIDE_RE = re.compile(r'\(guide ([0-9a-f]{8})\)')
_VER_RE = re.compile(r'^[0-9]+(\.[0-9]+)*$')
_ENC = {'encoding': 'utf-8', 'errors': 'surrogateescape', 'newline': ''}
#: Свої записувачі AGENTS.md — по одному: «Підключити» й збереження «Інструкцій» не затирають одне одного.
_LOCK = threading.Lock()
#: Більшу власну частину поле «Інструкції» показує лише для читання.
OWN_MAX = 64 * 1024
#: Кінці рядків і межа вирівнювання старих рядків із новими (`_redress`).
_LINE_RE = re.compile(r'([^\r\n]*)(\r\n|\r|\n|\Z)')
_ALIGN_MAX = 4_000_000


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
    """`(before, block, after, file_version)`; блоку нема (або begin без end) → `(text, None, '', None)`. Блок починається з
    ОСТАННЬОГО begin перед своїм end: забутий рядок begin вище — текст дизайнера, а не початок блоку."""
    m = BEGIN_RE.search(text)
    if m:
        e = text.find(END, m.end())
        if e >= 0:
            m = [m, *BEGIN_RE.finditer(text, m.end(), e)][-1]
            nl = _EOL_RE.search(text, e)
            stop = len(text) if nl is None else nl.end()
            return text[:m.start()], text[m.start():stop], text[stop:], m.group('v')
    return text, None, '', None


def split(text):
    """`(block | None, own, file_version | None)`: `own` — увесь текст поза блоком (до + після)."""
    before, block, after, fv = _parts(text)
    return block, before + after, fv


def _body(block):
    """Блок без рядка begin й без `\\r` (порівняння не залежить від перекладу рядків)."""
    return _EOL_RE.sub('\n', block).split('\n', 1)[1] if block else ''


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
    block, own, fv = split(text.removeprefix('\ufeff'))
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
    with _LOCK:
        st = status(space_dir, version=version)
        if st['newer']:
            raise ValueError('newer')
        if only_stale and not (st['exists'] and st['hasBlock'] and st['outdated']):
            raise ValueError('changed')
        new = render_block(version=version)
        if not st['exists']:
            text = new
        else:
            bom, before, block, after, _ = _split_own(st['text'])      # BOM лишається першим і не належить жодній частині
            text = bom + (before + new + after if block is not None else new + '\n' + before)
        old = st['text'] if st['exists'] else None
        if st['exists'] and text == old:
            return st
        _replace(space_dir, old, text)
        return status(space_dir, version=version)


def _replace(space_dir, old, text):
    """Атомарно покласти `text` на місце AGENTS.md, якщо там досі `old` (`None` — файла не було); права зберігаються."""
    path = _path(space_dir)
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


# ------------------------------------------------------------------------- «Ваше»: поле «Інструкції» (план D1)
# Поле показує ВЕСЬ текст поза блоком Deai. Блок лишається байт-у-байт; без правки не змінюється жоден байт.

_BOM = '\ufeff'


def _split_own(text):
    """`(bom, before, block, after, file_version)` для тексту файла (`None` — файла нема)."""
    text = text or ''
    bom = _BOM if text.startswith(_BOM) else ''
    return (bom, *_parts(text[len(bom):]))


def _lf(s):
    return s.replace('\r\n', '\n').replace('\r', '\n')


def _lines(s):
    """`[(рядок, кінець)]`: кінець — `\r\n`, `\r`, `\n` чи `''` в останнього."""
    return [(m.group(1), m.group(2)) for m in _LINE_RE.finditer(s) if m.group(0)]


def _majority(lines):
    """Переважний кінець рядка (порівну — `\n`, далі `\r\n`) чи `None`, коли жоден рядок його не має."""
    n = [(sum(e == x for _, e in lines), x) for x in ('\n', '\r\n', '\r')]
    best = max(n, key=lambda p: p[0])
    return best[1] if best[0] else None


def _same(a, b):
    """Пари `(i, j)` рядків, яких ніхто не міняв: спільний початок, спільний кінець і збіги посередині."""
    lo = 0
    while lo < min(len(a), len(b)) and a[lo] == b[lo]:
        lo += 1
    hi = 0
    while hi < min(len(a), len(b)) - lo and a[-1 - hi] == b[-1 - hi]:
        hi += 1
    yield from ((i, i) for i in range(lo))
    am, bm = a[lo:len(a) - hi], b[lo:len(b) - hi]
    if len(am) * len(bm) <= _ALIGN_MAX:                  # тисячі однакових рядків не підвішують запис
        for m in difflib.SequenceMatcher(None, am, bm, autojunk=False).get_matching_blocks():
            yield from ((lo + m.a + k, lo + m.b + k) for k in range(m.size))
    yield from ((len(a) - 1 - k, len(b) - 1 - k) for k in range(hi))


def _redress(before, block, after, head, tail, open_end):
    """Нові частини (`head` — над блоком, `tail` — під; переводи `\n`) з кінцями рядків зі старого файла: незмінений рядок тримає свій,
    новий і змінений — переважний у тексті дизайнера (його нема — в блоці). `open_end` — файл не мав кінцевого переводу рядка."""
    old = _lines(before) + _lines(after)
    eol = _majority(old) or _majority(_lines(block or '')) or '\n'
    top = _lines(head)
    new = top + _lines(tail)
    ends = [eol] * len(new)
    for i, j in _same([c for c, _ in old], [c for c, _ in new]):
        ends[j] = old[i][1] or eol
    if open_end and new and new[-1][0] and (tail or block is None):
        ends[-1] = ''
    for i in range(len(new) - 2, -1, -1):
        if ends[i] == '\r' and not new[i + 1][0] and ends[i + 1] == '\n':
            ends[i] = '\n'                        # `\r` і порожній рядок з `\n` злилися б в один кінець рядка
    out = [c + e for (c, _), e in zip(new, ends)]
    return ''.join(out[:len(top)]), ''.join(out[len(top):]), eol


def _shown(before, block, after):
    """Власна частина такою, якою її бачить поле: переводи рядків `\n`, без порожнього рядка, що відділяє її від блоку, й без
    кінцевого переводу рядка."""
    a, b = _lf(before), _lf(after)
    if block is None:
        return a[:-1] if a.endswith('\n') else a
    if a.strip() and b.strip():
        return a.strip('\n') + '\n\n' + b.strip('\n')
    if a.strip():
        for _ in range(2):          # кінець останнього рядка й порожній рядок перед блоком
            a = a[:-1] if a.endswith('\n') else a
        return a
    if not b.strip():
        return ''
    b = b[1:] if b.startswith('\n') else b
    return b[:-1] if b.endswith('\n') else b


def _own_hash(before, block, after):
    """Відбиток лише власної частини, окремо над блоком і під ним: оновлення блоку — не «зміна» для поля, перестановка тексту через
    блок — зміна. Без блоку весь текст рахується як «під»: саме туди він потрапляє, коли «Підключити» ставить перший блок зверху."""
    above, below = _lf(before), _lf(after)
    if block is None:
        above, below = '', above
    elif below.startswith('\n'):
        below = below[1:]
    return hashlib.sha256(f'{above}\0{below}'.encode('utf-8', 'surrogateescape')).hexdigest()


def _markers(text):
    """Скільки рядків-маркерів блоку Deai в тексті."""
    return len(re.findall(_BOL + '<!-- deai:begin', text)) + text.count(END)


def _view(space_dir, raw, version):
    """Стан поля з уже прочитаних байтів `raw`."""
    out = {'exists': False, 'text': '', 'hash': '', 'readonly': None, 'path': _path(space_dir)}
    _, before, block, after, fv = _split_own(raw)
    shown = _shown(before, block, after)
    out.update(exists=raw is not None, hash=_own_hash(before, block, after))
    cur, ft = version_tuple(version), version_tuple(fv)
    try:
        size = len(shown.encode('utf-8'))
    except UnicodeEncodeError:
        out.update(text=shown.encode('utf-8', 'replace').decode('utf-8')[:OWN_MAX], readonly='not-utf8')
        return out
    out['text'] = shown
    if block is not None and cur is not None and ft is not None and ft > cur:
        out['readonly'] = 'newer'
    elif size > OWN_MAX:
        out.update(text=shown[:OWN_MAX], readonly='too-big')
    elif raw is not None and not os.access(out['path'], os.W_OK):
        out['readonly'] = 'unwritable'
    return out


def own_view(space_dir, *, version):
    """`{exists, text, hash, readonly, path}` — стан поля «Інструкції». `readonly`: `None` чи причина — `unreadable` (симлінк,
    не-звичайний файл, права), `newer`, `unwritable`, `not-utf8`, `too-big` (тоді `text` — лише початок)."""
    try:
        raw = _read(space_dir)
    except OSError:
        return {'exists': True, 'text': '', 'hash': '', 'readonly': 'unreadable', 'path': _path(space_dir)}
    return _view(space_dir, raw, version)


def _compose(before, block, after, text):
    """`(над блоком, під блоком)` з власною частиною `text`; усюди переводи `\n`."""
    body = text if text.strip() else ''
    if block is None:
        return body + '\n' if body else '', ''
    if before.strip() and not after.strip():
        return body + '\n\n' if body else '', after
    lead = '' if before.strip() else before
    return lead, '\n' + body + '\n' if body else ''


def write_own(space_dir, text, base, *, version):
    """Записати поле «Інструкції»: `base` — відбиток, з якого його завантажили. Відмови — `ValueError(код)`: причини `own_view`,
    `changed` (власну частину змінили ззовні), `too-big`, `marker` (текст зламав би блок Deai). Немає змін — файл не чіпаємо.
    Повертає `own_view` після запису."""
    text = text.replace('\r\n', '\n').replace('\r', '\n')
    try:
        text.encode('utf-8')
    except UnicodeEncodeError:                     # самотній сурогат із JSON
        raise ValueError('not-utf8') from None
    with _LOCK:
        try:
            raw = _read(space_dir)                  # ОДНЕ читання: стан, відбиток і порівняння перед заміною — з тих самих байтів
        except OSError:
            raise ValueError('unreadable') from None
        view = _view(space_dir, raw, version)
        if view['readonly']:
            raise ValueError(view['readonly'])
        if base != view['hash']:
            raise ValueError('changed')
        if text == view['text']:
            return view
        if len(text.encode('utf-8')) > OWN_MAX:
            raise ValueError('too-big')
        if _markers(text) > _markers(view['text']):
            raise ValueError('marker')             # набраний маркер подвоїв би блок чи обірвав його; той, що вже був у файлі, не заважає
        bom, before, block, after, _ = _split_own(raw)
        whole = (raw or '')[len(bom):]
        head, tail = _compose(_lf(before), block, _lf(after), text)
        head, tail, eol = _redress(before, block, after, head, tail, bool(whole) and not whole.endswith(('\n', '\r')))
        middle = block or ''
        if tail and middle and not middle.endswith(('\n', '\r')):
            middle += eol
        if middle.endswith('\r') and tail.startswith('\n'):
            tail = '\r' + tail[1:]                       # `\r` блоку й порожній рядок з `\n` злилися б в один кінець рядка
        new = head + middle + tail
        # Остання лінія оборони, хай що склав код вище: новий текст розбираємо знову. Не той самий блок чи не той текст дизайнера,
        # що надіслано, — не пишемо нічого.
        _, above, kept, below, _ = _split_own(bom + new)
        if (kept or '') != middle or _shown(above, kept, below) != (text if text.strip() else ''):
            raise ValueError('not-kept')
        if raw is None and not new:
            return view
        _replace(space_dir, raw, bom + new)
        return own_view(space_dir, version=version)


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
