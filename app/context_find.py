"""«Знайти контекст» (план D3): що запропонувати з тек, з якими людина працювала, і що відмітити наперед. Лише читання.

Пропонується тека, яку прийняв би `folder-add` (та сама перевірка, `space_context.check_path`), з `CLAUDE.md` чи скілами і ще не
додана. `CLAUDE.md` читається лише з самої теки, лише з початку й лише щоб знайти в ньому назви. Кожна тека — у своєму потоці:
та, що не відповідає (мережева; macOS чекає згоди на Desktop чи Documents), не тримає решту.

Позначки. Хибна позначка гірша за відсутню: вона дає агентові доступ, а людина тисне «Додати вибране», не читаючи. Теку:
названа в інструкціях простору, або в ній працювали за останні `RECENT_DAYS` днів; ніколи — домівка, Documents, Desktop,
Downloads, корінь тому, тека з іншим проєктом усередині, worktree. Скіл: названий в інструкціях або в `CLAUDE.md` відміченої теки;
скіл теки — лише разом із нею. Рядок, що забороняє чи відставляє («не», «instead of», «застарілий»), не відмічає нічого й знімає
позначку за датою. Коли якогось місця не видно (теку чи джерело не прочитано), назва скіла не вважається єдиною.
"""
import os
import re
import threading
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
WINDOW = 64               # проб, що пускаються разом
PATIENCE = 0.2            # проба, що мовчить довше, звільняє своє місце наступній (сама чекає далі)
VOLUMES = '/Volumes'
VOLUME_SILENT = 2         # стільки мовчазних на одному томі — і решту тому не питаємо: мережевий диск, що відпав, мовчить увесь
PATHS_MAX = 1000          # записів переліку, які взагалі дивимось
HEAD = 64 * 1024
TEMP_DIRS = ('/tmp', '/private/tmp', '/var/folders', '/private/var/folders')
COMMON = ('documents', 'desktop', 'downloads')
#: Три роди слів, що забороняють, і кожен сягає по-своєму (частина речення — `SPLIT`).
#: СТАН («застарілий», «not used»): назване в тій самій частині.
STATE = (r'deprecated|legacy|retired|archived|not used|no longer|isn[\'’]t used|aren[\'’]t used|not in use|forbidden|forbade|prohibit\w*|out of scope|'
         r'застаріл\w*|архівн\w*|в архіві|більше не|не використовуються|не використовується|заборон\w*|поза скоупом|'
         r'outdated|obsolete|unmaintained|not maintained|not current|not for|неактуальн\w*|не актуальн\w*|не підтримується|не поддерживается|не для|'
         r'устарел\w*|архивн\w*|в архиве|больше не|не используются|не используется|запрещ\w*|запрет\w*|вне скоупа')
#: ВІДМОВА («не», «never»): названа в тій самій частині; без назви сягає назад лише зі словом про вжиток.
REFUSAL = (r'не|ні|ніколи|никогда|нельзя|not|no|never|isn[\'’]t|aren[\'’]t|don[\'’]?t|do not|does not|doesn[\'’]t|cannot|can[\'’]t|'
           r'must not|mustn[\'’]t|should not|shouldn[\'’]t|avoid(?:s|ed|ing)?|stop(?:s|ped|ping)?|ignor(?:e|es|ed|ing)|forbid(?:s|ding)?|'
           r'ігнор\w*|игнор\w*|уника\w*|избега\w*|leave(?:\s+(?!alone)\S+){1,3}\s+alone')
#: КОНТРАСТ («замість», «without»): лише назване ПІСЛЯ нього.
CONTRAST = r'instead of|rather than|except|without|замість|крім|окрім|без|вместо|кроме'
#: Слова про вжиток.
USE = (r'us(?:e|es|ed|ing)|touch(?:es|ed|ing)?|chang(?:e|es|ed|ing)|edit(?:s|ed|ing)?|open(?:s|ed|ing)?|avoid(?:s|ed|ing)?|ignor(?:e|es|ed|ing)|'
       r'run(?:s|ning)?|запуск\w*|запуска\w*|import(?:s|ed|ing)?|імпорт\w*|импорт\w*|прав(?:имо|ити|ить|те|ь|ьте|иш|лю|лять)|leave(?:\s+(?!alone)\S+){1,3}\s+alone|використ\w+|(?:за)?чіпа\w*|торка\w*|змінюв\w*|бери|беріть|брати|редагу\w*|відкрива\w*|ігнор\w*|уника\w*|'
       r'использ\w*|трога\w*|меняй|меняйте|менять|изменя\w*|игнор\w*|избега\w*')
#: Те, що саме нічого не називає: з ним частина лишається «самою забороною» («Не чіпай її, будь ласка»).
FILLER = (r'it|them|this|that|these|those|there|here|anything|ever|at all|please|either|anymore|ours|the|a|an|is|are|be|was|must|should|can|we|you|'
          r'її|його|їх|це|цю|цей|ці|тут|там|взагалі|будь ласка|її|ее|её|его|их|это|здесь|вообще|пожалуйста|більше|больше')
_word = lambda words: re.compile(rf'(?<![\w-])(?:{words})(?![\w-])', re.IGNORECASE)
_STATE, _REFUSAL, _CONTRAST, _USE = map(_word, (STATE, REFUSAL, CONTRAST, USE))
_EMPTY = _word(f'{STATE}|{REFUSAL}|{CONTRAST}|{USE}|{FILLER}')
#: Слова, які не роблять із переліку назв речення: «Не деплой: теку old-site».
_ASIDE = _word(rf'{FILLER}|folder|skill|repo|repository|теку|тека|папку|папка|скіл|скилл|репозиторій|репозиторий')
_AND = _word(r'а також|а|і|й|та|и|или|або|and|or|nor|also')
#: Межі частин речення.
SPLIT = re.compile(r'(?<=[.;!?])\s+|,\s+|\s+[—–]\s+|:(?:\s+|$)|(?<=\s)(?=(?:але|но|but)\s)')
#: Заголовок глушить свій розділ, лише коли з заборони ПОЧИНАЄТЬСЯ: «## Дизайн без Figma» не забороняє нічого.
HEADING_NO = re.compile(rf'(?:{STATE}|{REFUSAL}|архів\w*|архив\w*|без (?:цього|этого)|(?:чого|чего|що|что) (?:не|уника\w*|избега\w*)|(?:what|things) (?:not|to avoid))(?![\w-])',
                        re.IGNORECASE)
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
        while out and not out[-1][0]:
            out.pop()
        if out and out[-1][0] == line:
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


def _names(names):
    """Вираз, що знаходить будь-яку з назв хоч би й без лапок."""
    all_ = sorted({n for name in names for n in (name, name.rsplit(':', 1)[-1]) if n}, key=len, reverse=True)
    return re.compile(rf'(?<![\w-])(?:{"|".join(map(re.escape, all_)) or "(?!)"})(?![\w-])', re.IGNORECASE)


def _clauses(line, names, foreign):
    """Рядок по частинах речення → `(дозволене, заборонене [шматки], чи є заборона, чи заборонено кінець, чи є заборона без назви,
    яка сягає далі)`. `foreign` — чужий `CLAUDE.md`: відмова рахується лише зі словом про вжиток («Never touch», але не
    «Do not duplicate»)."""
    cuts, at = [], 0
    for m in (() if line.startswith('|') else SPLIT.finditer(line)):     # рядок таблиці — одна частина
        cuts.append((line[at:m.start()], m.group()))
        at = m.end()
    if not cuts or line[at:]:                     # двокрапка в кінці рядка порожньої частини не додає
        cuts.append((line[at:], ''))
    bad = [None] * len(cuts)                      # звідки частина заборонена
    last, carry, listing, banned, reaching, tail = None, None, False, False, False, False
    for i, (part, sep) in enumerate(cuts):
        kind = ':' if sep.startswith(':') else ',' if sep.startswith(',') else '-' if sep.strip() in ('—', '–') else 'stop' if sep.isspace() and part[-1:] in '.;!?' else ''
        named = names.search(part)
        if carry:
            bad[i] = 0
            if carry == 'sentence' and kind == 'stop':
                carry = None
        #: «крім old-site, old-kit»: далі лише назви — та сама заборона.
        listing = listing and not re.search(r'\w', _AND.sub(' ', _ASIDE.sub(' ', names.sub(' ', re.sub(r'\S*/', '', part)))))
        if listing:
            bad[i] = 0
        state, refusal, use = _STATE.search(part), _REFUSAL.search(part), _USE.search(part)
        contrast = _CONTRAST.search(part)
        tail = False
        if state or (refusal and (use or not foreign)):
            banned, bad[i] = True, 0
            alone = not named and not re.search(r'[^\W\d_]', _EMPTY.sub(' ', ITEM.sub('', part)))
            listing = named is not None and kind in (',', '-')
            #: Через двокрапку далі йдуть стан, «Не чіпати: …» і гола заборона. «Не вигадуй свого: бери …» — лише перелік самих назв.
            if kind == ':':
                if state or use or alone:
                    carry = 'line'
                else:
                    listing = True
            elif kind == '-' and state and not named:     # «Legacy — the old-kit folder.»
                carry = carry or 'sentence'
            if not named:
                if alone or (refusal and use):
                    reaching = True
                #: «Never, under any circumstances, run …» — сама заборона перед комою: про те, що далі.
                #: «old-kit – deprecated, web-kit – current»: сказане після тире — про назву перед ним.
                if (alone or state) and i and last == i - 1 and cuts[i - 1][1].strip() in ('—', '–'):
                    bad[last] = 0
                elif alone and kind in (',', ':') and i + 1 < len(cuts):
                    carry = carry or 'sentence'
                elif (alone or (refusal and use)) and last is not None:
                    bad[last] = 0                 # «`old-site`. Не чіпай її»
        elif contrast:
            if bad[i] is None:
                bad[i] = contrast.start()
            listing = kind in (',', '-')
            tail = not names.search(part[contrast.end():])
        if named:
            last = i
    kept = ''.join((part if bad[i] is None else part[:bad[i]]) + sep for i, (part, sep) in enumerate(cuts))
    dropped = [part[bad[i]:] for i, (part, _sep) in enumerate(cuts) if bad[i] is not None]
    return kept, dropped, banned, bad[-1] == 0 or tail, reaching


def _read(line, names, foreign):
    """`_clauses` з дужками: «(не old-kit)» — своя частина, і решту рядка вона не глушить. Дужки без заборони лишаються на місці, як і
    ті, що кажуть про сусіднє слово («old-site (legacy)»)."""
    asides = []

    def lift(m):
        text, state, refusal = m[1], _STATE.search(m[1]), _REFUSAL.search(m[1])
        own = names.search(text) and (state or refusal or _CONTRAST.search(text))
        other = refusal and not state and not _USE.search(text) and re.search(r'[^\W\d_]', _EMPTY.sub(' ', text))
        if not (own or other):
            return m[0]
        asides.append(text)
        return ''
    kept, dropped, *flags = _clauses(line if line.startswith('|') else re.sub(r'\s\(([^()]*)\)', lift, line), names, foreign)
    for text in asides:
        said, against, *_ = _clauses(text, names, foreign)
        kept, dropped = f'{kept} ({said})', dropped + against
    return (kept, dropped, *flags)


def allowed(text, names=(), dropped=None, foreign=False):
    """Текст без того, що забороняє. У рядку — по частинах речення (`_clauses`). Під рядком (`_taken`): коли заборона в його кінці, а
    він явно не закінчився (`HANGING`), чи без крапки нічого не назвав. НАД ним — коли він сам лише заборона («Не чіпати»). Таблиця
    з забороною в шапці; розділ під заголовком, що з заборони ПОЧИНАЄТЬСЯ. У блоці коду `#` — коментар, не заголовок.
    `names` — назви тек і скілів; у `dropped` складається те, що відпало."""
    lines, names = _lines(text), _names(names)
    out, bad, level, i, n = [], [], 0, 0, len(lines)
    while i < n:
        line, inside, indent = lines[i]
        i += 1
        depth = 0 if inside else len(line) - len(line.lstrip('#'))
        if level and not (depth and depth <= level):
            bad.append(line)
            continue
        level = 0
        if depth and HEADING_NO.match(re.sub(r'^[\W\d_]+', '', re.sub(r'[*_]', '', line))):
            level = depth
            bad.append(line)
            continue
        kept, out_parts, banned, open_end, reaching = _read(line, names, foreign)
        bad += out_parts
        if line.startswith('|') and banned and i < n and TABLE_RULE.match(lines[i][0]):    # шапка: забороняє всю таблицю
            while i < n and lines[i][0].startswith('|'):
                bad.append(lines[i][0])
                i += 1
            continue
        out.append((line, kept))
        if depth or inside or line.startswith('|') or not (banned or open_end):
            continue
        item = ITEM.match(line)
        named = names.search(line) is not None
        short = len(re.findall(r'\w+', line[item.end() if item else 0:])) <= BARE_WORDS
        bare = not named and short and reaching
        found = False
        if bare and i > 1 and lines[i - 2][0]:                  # «old-site / Не чіпати»: назва стоїть над забороною
            out.pop()
            above = _above(lines, i, out)
            bad += [a for a, _indent in above]
            #: І це кінець абзацу з відомою назвою: далі її вже не шукати.
            found = any(names.search(a) for a, _indent in above) and (i >= n or not lines[i][0])
        after = next((x for x, _inside, _indent in lines[i:] if x), '')
        heads = ITEM.match(after) is not None or after.startswith(('```', '|'))     # «Заборонені» над списком
        unfinished = not CLOSED.search(line)
        lone = banned and not named and not found and ((reaching and (short or unfinished)) or (unfinished and (short or heads)))
        if (HANGING.search(line) and open_end) or lone:
            end = _taken(lines, i, indent if item else None, siblings=bare or line.rstrip('*_ ').endswith(':'))
            bad += [x for x, _inside, _indent in lines[i:end]]
            i = end
    if dropped is not None:
        dropped += bad
    return '\n'.join(kept for _line, kept in out)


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
    #: Шматок довшого слова (`my-app.example.com`, `my-app-old`, `admin@my-app`, `my-app:v2`) — не згадка.
    pattern = rf'(?<![\w@-])(?<!\w[.:]){n}(?![\w@-]|[.:]\w)' if re.search(r'[-_.:]', name) else (rf'`/?{n}`|(?<![^\s(])/{n}(?![\w/-])' if command else rf'`{n}/?`|(?<![^\s(]){n}/(?![^\s.,;:!?)])')
    return re.search(pattern, text, re.IGNORECASE) is not None


def _path_named(path, home, text):
    return any(re.search(r'(?<![\w./~-])' + re.escape(p) + r'(?!/*[\w.@+~-]*[\w@+~-])', text) for p in (path, sc.short(path, home)))


def _bare(name, text):
    """Чи стоїть назва в тексті хоч би й без лапок — так читаються заборони: зайва забрана позначка дешевша за хибну."""
    return any(re.search(rf'(?<![\w-]){re.escape(n)}(?![\w-])', text, re.IGNORECASE) for n in {name, name.rsplit(':', 1)[-1]})


def _claude_text(folder, rel):
    """Початок `CLAUDE.md` теки. `rel` дає `folder_info(confine=True)`: файл, що веде з теки назовні, туди не потрапляє."""
    return agent_discover._read_head(os.path.join(folder, *rel.split('/')), HEAD) if rel else ''


def _main_repo(folder):
    """Тека основного репозиторію, коли `folder` — його worktree (`.git` — файл `gitdir: …/.git/worktrees/…`), інакше `None`."""
    head = agent_discover._read_head(os.path.join(folder, '.git'), 4096)
    m = re.match(r'gitdir: (.+?)[/\\]\.git[/\\]worktrees[/\\][^/\\\n]+\s*$', head)
    return os.path.realpath(os.path.join(folder, m.group(1))) if m else None


#: Шлях → (ключ, потік, коробка, коли пущено). Проба, що висить довше за `PROBE_S`, вдруге не пускається й місця не займає.
_PROBES = {}
_PROBES_LOCK = threading.Lock()


def _start(path, key, fn):
    """Пустити пробу шляху чи пристати до такої самої; `None` — цей шлях уже завис."""
    with _PROBES_LOCK:
        h = _PROBES.get(path)
        if h is not None and h[1].is_alive():
            if time.monotonic() - h[3] >= sc.PROBE_S:
                return None
            if h[0] == key:
                return h
        box = []

        def run():
            try:
                box.append(fn())
            except Exception:  # noqa: BLE001 — одна зіпсована тека не валить пошук
                box.append(None)
        h = _PROBES[path] = (key, threading.Thread(target=run, daemon=True, name='deai-find-probe'), box, time.monotonic())
        h[1].start()
    return h


def _volume(path):
    """Том, на якому лежить шлях (`/Volumes/<назва>`), чи `None`."""
    head = VOLUMES + os.sep
    return head + path[len(head):].split(os.sep, 1)[0] if path.startswith(head) else None


def _hung(volume):
    """Скільки шляхів тому висять ще з минулих пошуків."""
    with _PROBES_LOCK:
        return sum(h[1].is_alive() and time.monotonic() - h[3] >= sc.PROBE_S and _volume(p) == volume for p, h in _PROBES.items())


def _all(jobs, until, enough=lambda answered: False):
    """`jobs` — `{імʼя: (шлях, ключ, читання)}`, пускаються по черзі. Кожен шлях чекають окремо (не довше за `PROBE_S`), і мовчазний не
    тримає чергу: за `PATIENCE` його місце бере наступний. Виняток — том у `/Volumes`: доки він не відповів, його питають лише про
    `VOLUME_SILENT` шляхів, а коли стільки промовчали — решту не питають і рахують мовчазними. `enough(відповіді)` — решту вже не
    треба. → `({імʼя: відповідь}, {імена, що не відповіли})`; кого не питали, бо досить, — ні там, ні там."""
    queue, running, young, answered, silent = list(jobs.items()), {}, [], [], set()
    volumes = {v: (_hung(v), []) for v in {_volume(path) for path, _key, _fn in jobs.values()} if v}

    def may(volume):
        """`True` — питати, `False` — поки зачекати, `None` — том мовчить, не питати."""
        if volume is None:
            return True
        hung, asked = volumes[volume]
        waiting = [h for h in asked if h[1].is_alive()]
        if hung + sum(time.monotonic() - h[3] >= sc.PROBE_S for h in waiting) >= VOLUME_SILENT:
            return None
        return len(waiting) < len(asked) or hung + len(waiting) < VOLUME_SILENT

    while queue and time.monotonic() < until and not enough(answered):
        now = time.monotonic()
        for h in [h for h in young if not h[1].is_alive()]:
            answered += h[2]
        young = [h for h in young if h[1].is_alive() and now - h[3] < PATIENCE]
        pick = None
        if len(young) < WINDOW:
            for i, (name, (path, _key, _fn)) in enumerate(queue):
                say = may(_volume(path))
                if say is not False:
                    pick = i, say
                    break
        if pick is None:
            time.sleep(0.005)
            continue
        name, (path, key, fn) = queue.pop(pick[0])
        if pick[1] is None:
            #: Том мовчить: не питаємо зовсім, нового потоку нема.
            silent.add(name)
            continue
        h = running[name] = _start(path, key, fn)
        if h is not None:
            young.append(h)
            if _volume(path):
                volumes[_volume(path)][1].append(h)
    out = {}
    if queue and time.monotonic() >= until:
        silent |= {name for name, _job in queue}
    for name, h in running.items():
        if h is not None:
            h[1].join(max(0.0, min(until, h[3] + sc.PROBE_S) - time.monotonic()))
        if h is None or h[1].is_alive():
            silent.add(name)
        else:
            out[name] = h[2][0] if h[2] else None
    with _PROBES_LOCK:          # прочитане не тримаємо: лишаються тільки проби, що ще висять
        for path in [p for p, h in _PROBES.items() if not h[1].is_alive()]:
            del _PROBES[path]
    return out, silent


def _chain(path):
    """`(пристрій, номер)` теки й усіх тек над нею — за ними «лежить усередині» видно хоч би яким написанням."""
    out = []
    while True:
        try:
            st = os.stat(path)
            out.append((st.st_dev, st.st_ino))
        except OSError:
            out.append(None)
        parent = os.path.dirname(path)
        if parent == path:
            return out
        path = parent


def _own_chain(path):
    real = os.path.realpath(path)
    return real, _chain(real)


def _overlaps(canon, chain, texts, own):
    """Чи лежить `canon` у теці простору чи задачі, або містить її. `own` — ланцюжки тих, що відповіли; `texts` — усі, як записані:
    тека, якої нема чи чий диск мовчить, порівнюється текстом."""
    low = _fold(canon)
    if any(low == t or low.startswith(t + os.sep) or t.startswith(low + os.sep) for t in texts):
        return True
    ids = set(chain) - {None}
    return any((mine[0] is not None and mine[0] in ids) or (chain[0] is not None and chain[0] in mine) for _real, mine in own)


def _hidden(path, home):
    home = os.path.realpath(home) + os.sep
    return path.startswith(home) and any(part.startswith('.') for part in path[len(home):].split(os.sep))


def _probe(path, env, have):
    """Усе про один шлях з переліку одним заходом: чи тека, куди веде, що в ній. `env` — без тек простору й задач: з ними
    порівнює `find` разом для всіх (`_overlaps`)."""
    if not os.path.isdir(path):
        return {'gone': True}
    real = os.path.realpath(path)
    out = {'real': real}
    canon, code = sc.check_path(path, env)
    if code:
        return dict(out, unread=code == 'path-unreadable')
    if canon in have or _hidden(canon, env.home):
        return out
    info = context_scan.folder_info(canon, env, confine=True)
    skills = info['skills']
    out['unread'] = info['state'] != 'ok' or bool(getattr(skills, 'unread', False) or getattr(skills, 'cut', False))
    if info['claudeMd'] or skills:
        out['cand'] = {'path': canon, 'raw': path, 'info': info, 'chain': _chain(canon),
                       'head': unicodedata.normalize('NFC', _claude_text(canon, info['claudeMd'])), 'main': _main_repo(canon)}
    return out


def _held(folder):
    """Скіли теки, яка вже в контексті: вони теж «місця», де живе назва."""
    return context_scan.skills_in(os.path.join(folder, '.claude', 'skills'), '', folder)


def check_many(paths, env, timeout=sc.PROBE_S):
    """Шляхи, які людина відмітила, — те саме, що приймає `folder-add` (абсолютні чи `~/`), і та сама перевірка →
    `(канонічні, відмови [{path, code}])`."""
    full = {p: sc.expand(p, env.home) for p in paths}
    got, _slow = _all({f: (f, ('add', env.space, f), lambda f=f: sc.check_path(f, env)) for f in full.values() if f},
                      time.monotonic() + timeout)
    good, bad = [], []
    for p in paths:
        canon, code = (got.get(full[p]) or (None, 'path-timeout')) if full[p] else (None, 'path-not-absolute')
        if code is None:
            good.append(canon)
        else:
            bad.append({'path': p, 'code': code})
    return good, bad


def _sources(env):
    """Ваші скіли й скіли плагінів → `(скіли, чи знаємо їх не всі)`: джерело не відповіло, не прочиталось чи обрізане."""
    probes = {'user': sc.start(('user', env.home), lambda: context_scan.user_skills(env), owner=env.space),
              'plugin': sc.start(('plugin', env.home, env.space), lambda: context_scan.plugin_skills(env), owner=env.space)}
    until = time.monotonic() + sc.PROBE_S
    skills, partial = [], False
    for h in probes.values():
        try:
            got = sc.wait(h, until)
        except Exception:  # noqa: BLE001
            partial = True
            continue
        skills += got
        partial = partial or got.unread or got.cut
    return skills, partial


def _skill_rows(ctx, instructions, raw, forbidding, folders, offered, skills, partial, unread=False):
    """Пропоновані скіли: названі (ваші, плагінів, тек) і всі скіли пропонованих тек; не додані. Чи РЯДОК Є, вирішує весь текст
    (`raw`, `f['all']`); чи він відмічений — лише текст без заборон (`forbidding` — те, що відпало). `folders` — усі знайдені,
    `offered` — ті з них, що в переліку; `partial` — якогось місця ми не бачили."""
    have = {(s['name'], s['from']) for s in ctx['skills']}
    every = {(r['name'], r['from']): r for r in [*skills, *(s for f in offered for s in f['info']['skills'])]}
    ticked = {f['path'] for f in offered if f['tick']}
    places = {}                                   # назва → звідки вона ще може бути: усе, що ми знаємо
    for row in [*skills, *(s for f in folders for s in f['info']['skills']), *ctx['held']]:
        places.setdefault(row['name'], set()).add(row['from'])
    rows = []
    for key, row in every.items():
        if key in have:
            continue
        own = next((f for f in offered if f['path'] == row['from']), None)
        why, tick = {'kind': '', 'folder': ''}, False
        hits = [f for f in offered if named(row['name'], f['text'])]
        if named(row['name'], instructions):
            why, tick = {'kind': 'agents', 'folder': ''}, True
        elif hits:
            best = next((f for f in hits if f['tick']), hits[0])
            why, tick = {'kind': 'claude', 'folder': os.path.basename(best['path'])}, best['tick']
        elif own:
            why = {'kind': 'folder', 'folder': os.path.basename(own['path'])}
        elif not (named(row['name'], raw) or any(named(row['name'], f['all']) for f in offered)):
            continue                          # ваш чи плагіна, ніде не названий: він є в «Додати скіл»
        if own:
            tick = tick and own['tick']       # скіл теки додається лише разом із нею
        if _bare(row['name'], forbidding) or (not named(row['name'], instructions) and any(_bare(row['name'], f['against']) for f in folders)):
            tick = False                      # заборонений у власному файлі, чи в чужому `CLAUDE.md` і ніде в нас не названий
        #: Назву, яку дизайнер сам написав в інструкціях, невидиме не ставить під сумнів; назву лише з чийогось `CLAUDE.md` — ставить.
        if len(places[row['name']]) > 1 or (partial and not named(row['name'], instructions)):
            # не «єдине місце»: лише той, чия тека відмічена, і лише коли така одна
            tick = tick and row['from'] in ticked and len(places[row['name']] & ticked) == 1
        if any(n == row['name'] for n, _src in have) or any(s['name'] == row['name'] for s in ctx['held']):
            tick = False                      # така назва вже є в контексті: другу наперед не відмічаємо
        rows.append({'name': row['name'], 'from': row['from'], 'why': why, 'tick': tick})
    rank = {'agents': 0, 'claude': 1, '': 2, 'folder': 3}      # '' — названий лише там, де його забороняють
    rows.sort(key=lambda r: (not r['tick'], rank[r['why']['kind']], r['name']))
    free = sc.SKILLS_MAX - len(ctx['skills'])
    for r in rows:
        if r['tick']:
            r['tick'], free = free > 0, free - 1
    if unread:                                    # заборон не видно: без жодної позначки, і порядок — теж без них
        ticked = set()
        for r in rows:
            r['tick'] = False
    #: Обрізається за старим ключем (відмічені, далі названі): повна відмічена тека не виштовхує названих зі списку.
    rows = sorted(rows, key=lambda r: (not r['tick'], rank[r['why']['kind']], r['name']))[:SKILLS_SHOWN]
    #: Порядок відповіді (сторінка його вже не міняє): відмічені; далі скіли відмічених тек; далі решта — усередині як було.
    rows.sort(key=lambda r: (not r['tick'], not r['tick'] and r['from'] not in ticked, rank[r['why']['kind']], r['name']))
    return rows


def find(ctx, env, instructions, timeout=TIMEOUT_S):
    """`{seen, slow, folders, skills, pipeline}` для контексту `ctx`. `instructions` — власна частина AGENTS.md простору; `None` —
    її не прочитано цілою: заборон у ній не видно, тож наперед не відмічається нічого."""
    unread, instructions = instructions is None, unicodedata.normalize('NFC', instructions or '')
    until = time.monotonic() + timeout
    #: Переліку не дочекались — це збій (`Slow` іде далі), а не «нічого не знайдено».
    paths = sc.bounded(('projects', env.home), lambda: context_projects.project_paths(env.home), owner=env.space)
    try:
        days = sc.bounded(('days', env.home), lambda: context_projects.used_days(paths, context_projects.sessions_dir(env.home)),
                          owner=env.space)
    except sc.Slow:
        days = {}                  # дати лише для порядку й позначки: без них теки не губляться
    listed = [_fold(p) for p in paths]
    names = {os.path.basename(p) for p in paths}
    paths = sorted(paths, key=lambda p: (days.get(p) is None, days.get(p) or 0, p))
    paths = [p for p in paths if not _temporary(p, env.home)][:PATHS_MAX]
    have = set(ctx['folders'])
    alone = sc.Env(env.home, '', ())              # простір і теки задач порівнюємо нижче — один раз на пошук, а не на кожну теку
    own_paths = [p for p in (env.space, *env.tasks) if p]
    #: Спершу те, з чим порівнювати й що вже додане, далі — проєкти, новіші попереду.
    jobs = {('own', p): (p, ('own', p), lambda p=p: _own_chain(p)) for p in own_paths}
    jobs.update({('held', p): (p, ('held', env.space, p), lambda p=p: _held(p)) for p in ctx['folders']})
    jobs.update({('find', p): (p, ('find', env.space, p, *sorted(have)), lambda p=p: _probe(p, alone, have)) for p in paths})
    answers, silent = _all(jobs, until, lambda got: sum(isinstance(r, dict) and 'real' in r for r in got) >= PROJECTS_MAX)
    own = [answers[('own', p)] for p in own_paths if answers.get(('own', p))]
    texts = [_fold(p) for p in own_paths] + [_fold(real) for real, _chain_ in own]
    slow = sum(kind == 'find' for kind, _p in silent)
    #: Чогось не бачили — тоді жодна назва скіла не «лише в одному місці».
    partial = bool(silent)
    held, found, seen = [], {}, 0
    for p in ctx['folders']:
        got = answers.get(('held', p))
        if got is not None:
            held += got
            partial = partial or got.unread or got.cut
    for p in paths:                                       # два записи однієї теки — одна пропозиція з новішою датою
        r = answers.get(('find', p))
        if r is None or seen >= PROJECTS_MAX:
            partial = partial or ('find', p) not in silent
            continue
        if r.get('gone'):
            continue
        seen += 1                                         # тих, кого вже нема, у межі не рахуємо
        partial = partial or r.get('unread', False)
        listed.append(_fold(r['real']))                   # запис через посилання: де тека насправді
        c = r.get('cand')
        if not c or _overlaps(c['path'], c['chain'], texts, own):
            continue
        if c['path'] in found:
            found[c['path']]['raws'].append(p)
        else:
            found[c['path']] = dict(c, days=days.get(p), raws=[p])
    listed += [_fold(p) for p in found]
    repos = {*listed, *map(_fold, have)}
    folders = [f for f in found.values() if not (f['main'] and _fold(f['main']) in repos)]
    skills, unseen = _sources(env)
    partial = partial or unseen
    names |= {k['name'] for k in skills} | {k['name'] for f in found.values() for k in f['info']['skills']}
    raw = words(instructions)
    dropped = []                                             # рядки інструкцій, що відпали
    said = words(allowed(instructions, names, dropped))
    dropped = '\n'.join(dropped)
    forbidding = words(dropped)
    for f in folders:
        f['all'], f['text'] = words(f['head']), words(allowed(f['head'], names, against := [], foreign=True))
        f['against'] = words('\n'.join(against))
    instructions_said = allowed(instructions, names)
    #: Назва теки й назви посилань, якими вона записана: заборона чи згадка будь-якої — про цю теку.
    for f in folders:
        f['names'] = {unicodedata.normalize('NFC', os.path.basename(p)) for p in (f['path'], *f['raws'])}
    bases = [unicodedata.normalize('NFC', os.path.basename(p)).casefold() for p in (*(f['path'] for f in folders), *ctx['folders'])]
    for f in folders:
        where = (f['path'], *f['raws'])
        #: Заборона у власному файлі сильніша за будь-який дозвіл у ньому.
        own = (any(_bare(n, forbidding) for n in f['names']) or any(_path_named(p, env.home, dropped) for p in where))
        by_text = not own and (any(bases.count(n.casefold()) < 2 and named(n, said, command=False) for n in f['names'])
                               or any(_path_named(p, env.home, instructions_said) for p in where))
        #: У рядку, що забороняє, назва — заборона й без лапок («Never touch the app folder»); у чужому `CLAUDE.md` — лише виділена.
        foreign = any(named(n, g['against'], command=False) for n in f['names'] for g in folders)
        f['mentioned'] = own or foreign or by_text or any(named(n, raw, command=False) for n in f['names'])
        wanted = by_text or (f['days'] is not None and f['days'] <= RECENT_DAYS)
        f['why'] = 'agents' if by_text else ''
        banned = own or (foreign and not by_text)            # свіжа робота заборони не скасовує
        f['tick'] = wanted and not (banned or f['main'] or too_wide(f['path'], env.home) or _holds(where, listed))
    #: Відмічені; далі названі в інструкціях без позначки (щоб межа переліку їх не зрізала); далі за датою.
    order = lambda f: (not f['tick'], f['tick'] or not f['mentioned'], f['days'] is None, f['days'] or 0, os.path.basename(f['path']))
    folders.sort(key=order)
    free = sc.FOLDERS_MAX - len(ctx['folders'])
    for f in folders:
        if f['tick']:
            f['tick'], free = free > 0, free - 1
    folders.sort(key=order)
    offered = folders[:OFFER_MAX]
    skills = _skill_rows(dict(ctx, held=held), said, raw, forbidding, folders, offered, skills, partial, unread)
    if unread:
        for row in offered:
            row['tick'] = False
    pipes = [s for s in skills if s['tick'] and s['why']['kind'] == 'agents' and 'pipeline' in s['name']]   # лише з інструкцій простору
    pipeline = {k: pipes[0][k] for k in ('name', 'from')} if len(pipes) == 1 and not ctx['pipeline'] else None
    if pipeline:                                  # запропонований пайплайн — перший серед скілів
        skills.sort(key=lambda r: {k: r[k] for k in pipeline} != pipeline)
    return {'seen': seen + slow, 'slow': slow,
            'folders': [{'path': f['path'], 'name': os.path.basename(f['path']), 'short': sc.short(f['path'], env.home),
                         'claudeMd': bool(f['info']['claudeMd']), 'skills': len(f['info']['skills']), 'days': f['days'], 'why': f['why'],
                         'tick': f['tick'], 'tokens': f['info']['tokens']} for f in offered],
            'skills': skills,
            'pipeline': pipeline}
