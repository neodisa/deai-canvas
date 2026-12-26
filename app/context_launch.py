"""Контекст простору для агента «Тут» (план D2): що прикладає один запуск, примітка відновленій розмові й відмітка про передачу.

Пакунок — два правила на кожну теку проєкту (читати без питань, не редагувати) і знімок для блоку. Робочою тека не стає ніколи.
"""
import hashlib
import json
import os
import threading
import time

import context_block
import context_scan
import context_settings
import space_context
import spaces

#: Коли простір востаннє віддав контекст хуком старту сесії (агент «Зовні»). Лише на цій машині.
SENT = 'context-sent.json'
_SENT_LOCK = threading.Lock()

NOTE_CHANGED = 'The space context changed since this conversation started. What holds now:'
NOTE_GONE = 'The space context was removed since this conversation started: the project folders and chosen skills named earlier no longer apply.'
NOTE_UNREACHABLE = 'The project folders of the space context cannot be reached now. They stay read only.'
#: Змінилась лише подробиця (на диску, а не у виборі дизайнера): нічого не «прибрано» й не «змінено» — це стан зараз.
NOTE_NOW = 'This is the space context as it is now. It replaces the description given earlier in this conversation:'
NOTE_NONE = 'This is the space context as it is now: none of the chosen skills can be found on this computer.'


def fit(snap, room, shown=None):
    """`(блок не довший за `room` БАЙТІВ, чого не вмістилось)` — аргумент процесу міряється байтами, `render` — знаками.
    `shown` — див. `context_block.render`: про що сказав саме той блок, який повернуто."""
    limit = min(context_block.BLOCK_MAX, room)
    while limit > 0:
        said = set()
        text, cut = context_block.render(snap, limit, said)
        over = len(text.encode('utf-8', 'surrogateescape')) - room
        if over <= 0:
            if shown is not None:
                shown.update(said)
            return text, cut
        limit -= over
    return '', context_block.render(snap, 0)[1]


#: (простір, тека чи скіл) → те, що про нього знали востаннє.
_LAST = {}
_LAST_LOCK = threading.Lock()           # ходи різних чатів одного простору читають і забувають разом


def settle(space, snap):
    """Те, що цього разу не відповіло, лишається таким, яким його знали востаннє (з позначкою `stale`): повільна тека не міняє
    запуск процесу туди й назад. Чого ще не знали — так і «не відповіло»."""
    with _LAST_LOCK:
        def keep(key, row, unknown):
            if not unknown:
                _LAST[key] = row
            return dict(_LAST[key], stale=True) if unknown and key in _LAST else row
        here = {(space, f['path']) for f in snap['folders']}
        for key in [k for k in list(_LAST) if len(k) == 2 and k[0] == space and k not in here]:
            _LAST.pop(key, None)                # прибрану теку забуто: додана знову й мовчазна читання з памʼяті не дістає
        folders = [keep((space, f['path']), f, f['state'] == 'timeout') for f in snap['folders']]
        skills = [keep((space, s['from'], s['name']), s, s['found'] is None) for s in snap['skills']]
        pipe = snap['pipeline']
        if pipe:
            pipe = next((s for s in skills if (s['from'], s['name']) == (pipe['from'], pipe['name'])), pipe)
        return {'folders': folders, 'skills': skills, 'pipeline': pipe}


def own_refused(snap, env):
    """Мовчазна тека, що за текстом шляху накриває простір чи задачу (або лежить у них), — відмова, хоч би що про неї памʼятали:
    ні читання, ні заборони, інакше агент не міг би редагувати власну задачу. Теку, що відповіла, судить `folder_state`."""
    def judge(f):
        quiet = f.get('stale') or f['state'] == 'timeout'
        code = space_context.own_overlap(f['path'], env) if quiet else None
        return dict(f, state=code) if code else f
    return dict(snap, folders=[judge(f) for f in snap['folders']])


def pack(entry, *, timeout=space_context.PROBE_S):
    """Пакунок запуску для запису простору реєстру чи `None` (контекст порожній). Читає диск; не з потоку запиту. Тека проєкту
    дістає лише два правила — читати й не редагувати — і ніколи не стає робочою: у робочій `acceptEdits` без питання виконує
    `rm`, `mv`, `cp`. Коли про теку не певні (`context_settings.UNSURE`), читання не дається, а заборона редагувати лишається:
    `folders` — читати, `held` — не редагувати, `answered` — ті з `folders`, що відповіли саме цього разу."""
    ctx = space_context.norm(entry.get('context'))
    if not ctx['folders'] and not ctx['skills']:
        settle(entry.get('id'), {'folders': [], 'skills': [], 'pipeline': None})     # і порожній контекст забуває свої теки
        return None
    env = space_context.env_for(entry)
    snap = own_refused(settle(entry.get('id'), context_scan.snapshot(ctx, env, timeout)), env)
    there = [f['path'] for f in snap['folders'] if f['state'] == 'ok']
    answered = [f['path'] for f in snap['folders'] if f['state'] == 'ok' and not f.get('stale')]      # диск, якого можна ще питати
    held = [f['path'] for f in snap['folders'] if f['state'] in ('ok', *context_settings.UNSURE)]
    return {'snap': snap, 'folders': there, 'answered': answered, 'held': held,
            'allow': [context_settings.read_rule(p) for p in there],
            'deny': [context_settings.deny_rule(p) for p in held]}


def signature(allow, deny, snap):
    """Підпис того, заради чого живий процес перезапускають і розмові кажуть: правила тек і вибір дизайнера (теки, скіли,
    пайплайн). Те, що міняється на диску саме (`CLAUDE.md` чи `.claude/rules` зі зміною гілки, файл скіла), сюди не входить:
    перезапуск убив би фонові оболонки дизайнера. Така подробиця дістанеться з наступним системним промптом чи приміткою."""
    pipe = snap['pipeline']
    chosen = [[f['path'] for f in snap['folders']], [[s['from'], s['name']] for s in snap['skills']],
              [pipe['from'], pipe['name']] if pipe else None]
    body = json.dumps([allow, deny, chosen], ensure_ascii=True)
    return hashlib.sha256(body.encode('ascii')).hexdigest()[:16]


def _hash(text):
    return hashlib.sha256(text.encode('utf-8', 'surrogatepass')).hexdigest()[:16]


#: «Блок про це нічого не каже, і це відомо»: нема такого скіла, тека не годиться.
_GONE = _hash('')


def _items(snap, shown):
    """`{пункт: підпис того, що блок про нього сказав}` — тека, скіл, пайплайн; пункт і сказане — підписами, шляхів тут нема.
    `None` — сказати нема чого: ще не відповів або не вмістився. Тоді розмові лишається те, що їй казали раніше."""
    def item(key, known, there, said):
        value = None
        if known:
            value = _GONE if not there else _hash(said()) if key in shown else None
        return _hash(json.dumps(key)), value
    rows = [item(('f', f['path']), f['state'] != 'timeout', f['state'] == 'ok', lambda f=f: context_block._folder_line(f))
            for f in snap['folders']]
    rows += [item(('s', s['from'], s['name']), s['found'] is not None, s['found'], lambda s=s: json.dumps([s['name'], s['file']]))
             for s in snap['skills']]
    pipe = snap['pipeline']
    if pipe:
        rows.append(item(('p',), pipe['found'] is not None, pipe['found'], lambda: json.dumps([pipe['name'], pipe['file']])))
    return dict(rows)


def merge(items, told):
    """`(що тепер сказано, чи є новина)`. `items` — з `launch`, `told` — збережене раніше чи `None` (не записували: теперішнє
    приймаємо мовчки). Порівнюються лише пункти, про які зараз є що сказати; решта лишається, як казали; невибране забуто."""
    now = {k: v if v is not None else told[k] for k, v in items.items() if v is not None or (told and k in told)}
    news = told is not None and any(v is not None and told.get(k) != v for k, v in items.items())
    return now, news


def launch(found, room):
    """З пакунка й місця під блок (байтів) — те, що прикладає запуск: `{folders, answered, held, allow, deny, block, cut, sig,
    items}`. `items` — що блок каже про кожен пункт (див. `_items`): за ним видно подробицю, заради якої процес не перезапускають."""
    snap, shown = found['snap'], set()
    block, cut = fit(snap, room, shown)
    out = {k: found[k] for k in ('folders', 'answered', 'held', 'allow', 'deny')}
    return dict(out, block=block, cut=cut, sig=signature(found['allow'], found['deny'], snap), items=_items(snap, shown))


def detail_note(block):
    """Примітка розмові про подробицю, що змінилась (підпис вибору й правил той самий)."""
    return f'{NOTE_NOW}\n{block}' if block else NOTE_NONE


def note(block, sig, told, rules=False):
    """Що додати до повідомлення розмови, якій казали `told`, а тепер `sig`; нема чого — `''`. `claude` записує системний промпт на
    першому запиті розмови й повторює його при `--resume`, хоч би наступний запуск передав інший, тож зміна йде повідомленням.
    `rules` — чи є ще правила тек: тоді порожній блок означає «теки зараз недоступні», а не «контекст прибрали»."""
    if sig == told or not (block or told):
        return ''
    if block:
        return f'{NOTE_CHANGED}\n{block}'
    return NOTE_UNREACHABLE if rules else NOTE_GONE


def _sent_all():
    try:
        with open(os.path.join(spaces.home(), SENT), encoding='utf-8') as f:
            data = json.load(f)
    except (OSError, ValueError, RecursionError):
        return {}
    return data if isinstance(data, dict) else {}


def record_sent(space, rev):
    """Запамʼятати, що сесія простору щойно дістала контекст ревізії `rev`. Best-effort: збій не заважає хукові."""
    with _SENT_LOCK:
        data = _sent_all()
        data[space] = {'at': int(time.time()), 'rev': rev}
        path = os.path.join(spaces.home(), SENT)
        tmp = f'{path}.{os.getpid()}.tmp'
        try:
            os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
            with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w', encoding='utf-8') as f:
                json.dump(data, f)
            os.replace(tmp, path)
        except OSError:
            pass


def sent(space):
    """`{at, rev}` останньої передачі чи `None`."""
    row = _sent_all().get(space)
    ok = isinstance(row, dict) and isinstance(row.get('at'), int) and isinstance(row.get('rev'), int)
    return {'at': row['at'], 'rev': row['rev']} if ok else None
