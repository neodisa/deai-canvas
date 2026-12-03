"""Журнал правок флоу (`flow-edits.json`): формат, валідація, відповідь агента, «приземлилось», міжпроцесний замок.

Єдиний модуль формату: ним користуються сервер (`serve.py`) і CLI агента (`bin/inbox.py`). Це Python-дзеркало
`app/flow-edits-model.js`; парність тримають `tests/test_flow_edits_parity.py` (константи) і спільна фікстура
`tests/fixtures/flow-edit-landed.json` (`landed`). Журнал особистий (власник ↔ агент) і не їде колегам.

Різниці JS ↔ Python, які тут вирівняно свідомо:
  * `String.prototype.trim` ≠ `str.strip` → `js_trim` (явний набір пробілів JS);
  * `.length` у JS — одиниці UTF-16 → `utf16_len`;
  * `$` у Python збігається перед кінцевим `\\n` → `ID_RE`/`REPLY_ID_RE` завершуються `\\Z`;
  * `bool` у Python — ціле → `_is_int` його виключає, а порівняння значень (`_seq`) — суворе, як `===`;
  * `TextEncoder` замінює одинокі сурогати на U+FFFD (3 байти) → `json_bytes`;
  * числа: JS не відрізняє `1` від `1.0` (`JSON.parse` → те саме число) → `_same` зводить цілі `float` до `int`, а `landed` перевіряє
    ціле як JS (`_js_int`), хоча валідація формату лишається суворою (`_is_int`).
"""
import contextlib
import fcntl
import hashlib
import json
import os
import itertools
import re
import secrets
import shutil
import threading
import time

from atomic_io import atomic_write_json

FILE = 'flow-edits.json'      # у теці ітерації; {"version": 1, "edits": [...]}; невідомі ключі верхнього рівня зберігає сервер
LOCK = '.flow-edits.lock'     # dot-файл: службовий (`_is_tool_junk`), у TASK_IGNORE поруч із .pages.lock
BROKEN_PREFIX = '.flow-edits.broken-'   # побитий журнал, відкладений `quarantine` (`.flow-edits.broken-<UTC yyyymmddThhmmssZ>[-N]`); dot-файл, як і замок
KINDS = ('add-flow', 'add-screen', 'add-edge', 'add-state', 'add-decision', 'extract', 'redirect', 'relabel', 'rename-flow',
         'move-flow', 'remove-node', 'remove-edge', 'remove-flow', 'anat', 'note')
STATUSES = ('new', 'working', 'done')
AGENT_MOVES = {'new': ('working', 'done'), 'working': ('working', 'done')}
ID_RE = re.compile(r'^fe_[a-z0-9]{4,12}\Z')
REPLY_ID_RE = re.compile(r'^fr_[a-z0-9]{4,12}\Z')
# text, why, reply, author, flow, at — одиниці UTF-16 (як `.length` у JS); target/prev — байти компактного JSON у UTF-8.
# `prev` має власну стелю (65536): «додати екран» у довгому ряду зсуває багато вузлів, і `prev.shifted` не вміщується в 4096.
LIMITS = {'edits': 2000, 'text': 2000, 'why': 4000, 'reply': 4000, 'author': 200, 'replies': 200, 'flow': 200, 'at': 40,
          'target': 4096, 'prev': 65536}
REPLY_ID_MAX = 64
# Стелі лише Python (JS-моделі їх не мають, парність їх не звіряє): `replies` (200 відповідей у записі) і `edits` (2000 записів) —
# на них стоїть `too-many-replies` / довжина списку; JS-контролер їх не перевіряє (його перевіряє сервер).
EDIT_KEYS = frozenset({'id', 'n', 'kind', 'flow', 'target', 'text', 'why', 'status', 'replies', 'by', 'at', 'prev'})
REPLY_KEYS = frozenset({'id', 'author', 'text', 'ts', 'agent'})
REPLY_REQUIRED = ('id', 'author', 'text', 'ts')
LOCK_TIMEOUT = 5.0

# Набір пробілів `String.prototype.trim`: WhiteSpace + LineTerminator ECMAScript (U+0085, U+001C–1F, U+180E, U+200B в нього НЕ входять).
JS_WS = ''.join(map(chr, (0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, *range(0x2000, 0x200B), 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF)))


class FlowEditError(Exception):
    def __init__(self, code, message, status=400, rev=None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
        self.rev = rev          # поточна ревізія, коли відмова її несе (`stale`, `unreadable` у `quarantine`)


def _bad(message, code='invalid', status=400):
    raise FlowEditError(code, message, status)


def js_trim(s):
    return s.strip(JS_WS)


def is_private_name(name):
    """Файл КОРЕНЯ ітерації, що належить журналу правок (самий журнал, його `.bak`, замок, відкладений побитий журнал). Єдиний предикат
    для вибору «коли востаннє працювали» (`serve._dir_mtime`/`_authored_mtime`): запис журналу — не робота над макетом."""
    return name in (FILE, FILE + '.bak', LOCK) or name.startswith(BROKEN_PREFIX)


def utf16_len(s):
    return len(s.encode('utf-16-le', 'surrogatepass')) // 2


def json_bytes(v):
    """Байти компактного JSON у UTF-8 — як `new TextEncoder().encode(JSON.stringify(v)).length` у JS: пара сурогатів — один символ,
    одинокий сурогат — U+FFFD (3 байти). Нескінченно глибокий обʼєкт → inf (запис відхиляється з тим самим повідомленням)."""
    try:
        s = json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    except (RecursionError, ValueError, TypeError):
        return float('inf')
    return len(s.encode('utf-16-le', 'surrogatepass').decode('utf-16-le', 'replace').encode('utf-8'))


def _is_int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def _js_int(x):
    """JS `Number.isInteger` без `bool`: `2.0` і `-0.0` — цілі. Для `landed`, куди дані потрапляють із `JSON.parse` (там `1.0` ≡ `1`).
    Прийнята різниця: цілі понад 2^53 у Python лишаються точними (JS їх округлює), але JS їх не пише ніколи."""
    return (isinstance(x, int) and not isinstance(x, bool)) or (isinstance(x, float) and x.is_integer())


def _is_obj(x):
    return isinstance(x, dict)


def is_taken(e):
    """«Взято»: статус не `new` АБО є відповідь агента. `replies` не список / не обʼєкт → «взято» (безпечний бік)."""
    if not _is_obj(e) or e.get('status') != 'new' or not isinstance(e.get('replies'), list):
        return True
    return any(_is_obj(r) and r.get('agent') is True for r in e['replies'])


def is_v3(raw):
    return _is_obj(raw) and _seq(raw.get('version', _UNDEF), 3) and isinstance(raw.get('flows'), list)


def _num_canon(x):
    """Цілий `float` → `int`, `-0.0` → `0` (JS: `1.0 === 1`, `-0 === 0`, а `JSON.stringify(-0)` дає «0»); решту без змін."""
    if isinstance(x, float):
        return int(x) if x.is_integer() else x
    if isinstance(x, list):
        return [_num_canon(i) for i in x]
    if isinstance(x, dict):
        return {k: _num_canon(v) for k, v in x.items()}
    return x


def _canon(x):
    try:
        return json.dumps(_num_canon(x), sort_keys=True, ensure_ascii=False)
    except (RecursionError, ValueError, TypeError):
        return object()          # ніколи не дорівнює


def _same(a, b):
    return _canon(a) == _canon(b)


# ─────────────────────────────────────────────────────────── читання

def read(it_dir):
    """`(edits | None, rev, error | None, doc | None)`. Файла нема → `([], '', None, None)`. Побитий → `(None, rev, error, None)`
    (`rev` — відбиток побитих байтів: для показу і для `quarantine` (`POST /api/flow-edits {reset: true, rev}`), а НЕ для
    перезапису — побитий файл ніколи не перезаписується, його лише відкладають убік). Помилка вводу-виводу (тека замість файла, права) → `(None, 'unreadable', error, None)`:
    записувач має відмовити, а `''` зарезервовано за «файла нема». `doc` — увесь файл (невідомі ключі верхнього рівня зберігає записувач).
    Тексти помилок без шляхів. `rev` — той самий відбиток, що `pages_model._rev_of`."""
    try:
        with open(os.path.join(it_dir, FILE), 'rb') as fh:
            raw = fh.read()
    except FileNotFoundError:
        return [], '', None, None
    except OSError:
        # rev НЕ порожній: '' означає «файла нема» (там дозволено перший запис), а нечитний файл перезаписувати не можна
        return None, 'unreadable', 'cannot read flow-edits.json', None
    rev = hashlib.sha1(raw).hexdigest()[:16]

    def refuse(c):
        raise ValueError(c)
    try:
        doc = json.loads(raw.decode('utf-8'), parse_constant=refuse)
    except (UnicodeDecodeError, ValueError, RecursionError):
        return None, rev, 'flow-edits.json is not valid JSON', None
    if not isinstance(doc, dict):
        return None, rev, 'flow-edits.json is not an object', None
    if not isinstance(doc.get('edits'), list):
        return None, rev, 'flow-edits.json "edits" is not a list', None
    return doc['edits'], rev, None, doc


def quarantine(it_dir, rev, now=None):
    """Відкласти побитий журнал убік (`POST /api/flow-edits {reset: true, rev}`). ВИКЛИКАТИ ПІД `edits_lock`. Нічого не видаляє:
    `os.replace` у `.flow-edits.broken-<UTC yyyymmddThhmmssZ>` (за колізії імені — суфікс `-2`, `-3`…, ніколи не перезаписує) у ТІЙ
    САМІЙ теці. `.bak` журналу лишається на місці. Повертає `(edits=[], rev='')` — стан «файла нема».
    Відмови (`FlowEditError`, усі 409): `not-broken` (журнал читається або його нема), `unreadable` (помилка вводу-виводу, `rev`
    `'unreadable'`: що там — невідомо), `stale` (`rev` не збігається з поточним побитим файлом). Порядок: `unreadable` → `not-broken` → `stale`."""
    edits, cur, err, _ = read(it_dir)
    if cur == 'unreadable':
        raise FlowEditError('unreadable', err, 409, cur)
    if not err:
        raise FlowEditError('not-broken', 'flow-edits.json is readable; nothing to reset', 409, cur)
    if rev != cur:
        raise FlowEditError('stale', 'flow-edits.json changed', 409, cur)
    stamp = time.strftime('%Y%m%dT%H%M%SZ', now or time.gmtime())
    src = os.path.join(it_dir, FILE)
    for n in range(1, 1000):
        dst = os.path.join(it_dir, BROKEN_PREFIX + stamp + ('' if n == 1 else '-%d' % n))
        if not os.path.lexists(dst):
            break
    else:
        raise FlowEditError('io', 'cannot name the broken copy', 500)
    try:
        os.replace(src, dst)
    except OSError:
        raise FlowEditError('io', 'cannot set the broken flow-edits.json aside', 500) from None
    return [], ''


# ─────────────────────────────────────────────────────────── валідація запису власника

def _walk_check(root):
    """Усі рядки (і ключі) кодуються в UTF-8, числа скінченні, лише JSON-типи. Ітеративно: глибина не обмежена рекурсією."""
    stack = [root]
    while stack:
        x = stack.pop()
        if isinstance(x, str):
            try:
                x.encode('utf-8')
            except UnicodeEncodeError:
                _bad('string is not valid UTF-8')
        elif isinstance(x, bool) or x is None or isinstance(x, int):
            continue
        elif isinstance(x, float):
            if x != x or x in (float('inf'), float('-inf')):
                _bad('number is not finite')
        elif isinstance(x, list):
            stack.extend(x)
        elif isinstance(x, dict):
            for k, v in x.items():
                stack.append(k)
                stack.append(v)
        else:
            _bad('value is not JSON')


def _str_len_ok(v, limit, *, min_len=0):
    return isinstance(v, str) and min_len <= utf16_len(v) <= limit


def _check_reply_shape(r):
    if not _is_obj(r) or not set(r) <= REPLY_KEYS or any(k not in r for k in REPLY_REQUIRED):
        _bad('reply has a wrong shape')
    if not _str_len_ok(r['id'], REPLY_ID_MAX, min_len=1):
        _bad('reply id is not a short non-empty string')
    if not _str_len_ok(r['author'], LIMITS['author'], min_len=1):
        _bad('reply author is not a string of 1..%d' % LIMITS['author'])
    if not isinstance(r['text'], str) or not isinstance(r['ts'], str):
        _bad('reply text/ts is not a string')
    if 'agent' in r and not isinstance(r['agent'], bool):
        _bad('reply agent is not a boolean')


def _check_new_reply(r):
    if r.get('agent') is True:
        _bad('owner cannot write an agent reply', 'forbidden')
    if not _str_len_ok(js_trim(r['text']), LIMITS['reply'], min_len=1):
        _bad('reply text must be 1..%d after trim' % LIMITS['reply'])
    if r['text'] != js_trim(r['text']):                              # JS `addReply` зберігає вже обрізаний текст
        _bad('reply text must be stored trimmed')


def _check_edit_shape(e, old_replies=()):
    """`old_replies` — відповіді старого запису: їхній незмінений префікс форми не перевіряється (він не змінювався), перевіряються лише нові."""
    if not _is_obj(e) or set(e) != EDIT_KEYS:
        _bad('edit has a wrong shape (the journal is a closed format)')
    if not isinstance(e['id'], str) or not ID_RE.match(e['id']):
        _bad('edit id is malformed')
    if not isinstance(e['kind'], str) or e['kind'] not in KINDS:
        _bad('unknown kind')
    if not isinstance(e['status'], str) or e['status'] not in STATUSES:
        _bad('unknown status')
    if not _is_int(e['n']) or e['n'] < 1:
        _bad('n must be an integer >= 1')
    if not isinstance(e['by'], str):
        _bad('by is not a string')
    if not _str_len_ok(e['flow'], LIMITS['flow']):
        _bad('flow is not a string of <= %d' % LIMITS['flow'])
    if not _str_len_ok(e['at'], LIMITS['at']):
        _bad('at is not a string of <= %d' % LIMITS['at'])
    if not _str_len_ok(e['text'], LIMITS['text']):
        _bad('text is not a string of <= %d' % LIMITS['text'])
    if not _str_len_ok(e['why'], LIMITS['why']):
        _bad('why is not a string of <= %d' % LIMITS['why'])
    for key in ('target', 'prev'):
        v = e[key]
        if v is not None and (not _is_obj(v) or json_bytes(v) > LIMITS[key]):
            _bad('%s must be an object or null, <= %d bytes' % (key, LIMITS[key]))
    if not isinstance(e['replies'], list) or len(e['replies']) > LIMITS['replies']:
        _bad('replies must be a list of <= %d' % LIMITS['replies'])
    seen = set()
    keep = len(old_replies) if len(old_replies) <= len(e['replies']) and _same(e['replies'][:len(old_replies)], list(old_replies)) else 0
    for i, r in enumerate(e['replies']):
        if i >= keep:
            _check_reply_shape(r)
        rid = r['id'] if _is_obj(r) and 'id' in r else None
        if rid is not None and (isinstance(rid, (str, int, float)) and not isinstance(rid, bool)):
            if rid in seen:
                _bad('duplicate reply id')
            seen.add(rid)


def validate_owner_write(old, new):
    """Канвас пише ЛИШЕ це (решта — відповідь агента). Кидає FlowEditError: `invalid`, `forbidden`, `bad-transition` (усі 400)."""
    if not isinstance(new, list) or len(new) > LIMITS['edits']:
        _bad('edits must be a list of <= %d' % LIMITS['edits'])
    if not isinstance(old, list):
        _bad('stored edits are not a list')
    olds = {}
    for o in old:
        if _is_obj(o) and isinstance(o.get('id'), str) and o['id'] not in olds:
            olds[o['id']] = o
    # Незмінений запис (структурно дорівнює старому; числа — як у JS) НЕ перевіряється на форму: один дивний старий запис
    # (`1.0`, дописаний агентом ключ, відповідь без `ts`) інакше блокував би кожен наступний запис власника (I-1).
    unchanged = [_is_obj(e) and isinstance(e.get('id'), str) and e['id'] in olds and _same(olds[e['id']], e) for e in new]
    # Дивні СТАРІ елементи (не обʼєкт чи без рядкового `id`: `null`, `5`, `{"id": 5}`) — вада старих даних; повернені як є вони теж
    # «не змінені», інакше блокували б кожен запис власника. Кожен старий такий елемент «гасить» рівно один новий канонічно рівний.
    odd_old = [_canon(o) for o in old if not (_is_obj(o) and isinstance(o.get('id'), str))]
    odd_same = []
    for e, u in zip(new, unchanged):
        c = None if u else _canon(e)
        hit = c is not None and c in odd_old
        if hit:
            odd_old.remove(c)
        odd_same.append(hit)
    unchanged = [u or h for u, h in zip(unchanged, odd_same)]
    fresh = [e for e, u in zip(new, unchanged) if not u]
    _walk_check(fresh)
    for e in fresh:
        o = olds.get(e.get('id')) if _is_obj(e) and isinstance(e.get('id'), str) else None
        _check_edit_shape(e, o['replies'] if o is not None and isinstance(o.get('replies'), list) else ())
    ids = [e['id'] for e, h in zip(new, odd_same) if not h]
    if len(set(ids)) != len(ids):
        _bad('duplicate edit id')
    ns = [e['n'] for e in fresh]                                   # дублі `n` серед НЕЗМІНЕНИХ — вада старих даних, не привід блокувати запис
    if len(set(ns)) != len(ns):
        _bad('duplicate n')
    max_old_n = max([o['n'] for o in olds.values() if _js_int(o.get('n'))], default=0)
    new_by_id = {e['id']: e for e, h in zip(new, odd_same) if not h}

    for oid, o in olds.items():                                    # кожен старий запис лишається, крім не взятого
        if oid not in new_by_id and is_taken(o):
            _bad('a taken edit cannot be deleted', 'forbidden')

    for e, same in zip(new, unchanged):
        if same:
            continue
        o = olds.get(e['id'])
        if o is None:                                              # новий запис
            if e['status'] != 'new':
                _bad('a new edit must have status new', 'bad-transition')
            if e['by'] != 'owner':
                _bad('a new edit must be by owner', 'forbidden')
            if e['replies'] != []:
                _bad('a new edit starts with an empty thread', 'forbidden')
            if e['n'] <= max_old_n:
                _bad('n must grow', 'forbidden')
            continue
        if not _same(o.get('status'), e['status']):
            _bad('the owner cannot change the status', 'bad-transition')
        text_open = o.get('kind') == 'note' and not is_taken(o)    # текст власної нотатки можна уточнити, поки агент її не взяв
        for k in ('n', 'kind', 'flow', 'target', 'text', 'by', 'at', 'prev'):
            if k == 'text' and text_open:
                continue
            if not _same(o.get(k), e[k]):
                _bad('field %s is immutable' % k, 'forbidden')
        if not _same(o.get('why'), e['why']) and is_taken(o):
            _bad('why can only change on an untaken edit', 'forbidden')
        old_r = o.get('replies') if isinstance(o.get('replies'), list) else []
        new_r = e['replies']
        if len(new_r) < len(old_r) or not _same(new_r[:len(old_r)], old_r):
            _bad('replies are append-only', 'forbidden')
        for r in new_r[len(old_r):]:
            _check_new_reply(r)


# ─────────────────────────────────────────────────────────── відповідь агента

def apply_agent(old, edit_id, status, text, author, now, rid):
    """Агент пише лише `status` і `replies`. Повертає НОВИЙ список (вхід не змінюється), але вкладені обʼєкти (інші записи, `target`,
    `prev`, відповіді) РОЗДІЛЯЮТЬСЯ з входом, тож викликач не повинен змінювати результат. Повну гілку (200) закриває лише `done`."""
    if not isinstance(old, list):
        _bad('stored edits are not a list')
    idx = next((i for i, e in enumerate(old) if _is_obj(e) and e.get('id') == edit_id), -1)
    if idx < 0:
        _bad('unknown edit', 'unknown-edit', 404)
    rec = old[idx]
    if text is not None and not isinstance(text, str):
        _bad('text is not a string')
    body = None if text is None else js_trim(text)
    if body == '':
        body = None
    if status is None and body is None:
        _bad('give a status and/or a text', 'empty')
    if status is not None:
        if not isinstance(status, str) or status not in ('working', 'done'):
            _bad('status must be working or done')
        cur = rec.get('status')
        allowed = AGENT_MOVES.get(cur) if isinstance(cur, str) else None
        if allowed is None or status not in allowed:
            _bad('cannot move from %s to %s' % (str(cur)[:40], status), 'bad-transition', 409)
        if status == 'done' and body is None:
            _bad('done needs a text: the summary the owner reads', 'text-required')
    out_rec = dict(rec)
    if status is not None:
        out_rec['status'] = status
    if body is not None:
        replies = rec.get('replies')
        if not isinstance(replies, list):
            _bad('the edit has no reply thread')
        if not _str_len_ok(body, LIMITS['reply']):
            _bad('text is longer than %d' % LIMITS['reply'])
        if not _str_len_ok(author, LIMITS['author'], min_len=1):
            _bad('author is not a string of 1..%d' % LIMITS['author'])
        if not _str_len_ok(rid, REPLY_ID_MAX, min_len=1) or not isinstance(now, str):
            _bad('reply id / time is malformed')
        for s in (body, author, rid, now):
            _walk_check(s)
        if len(replies) >= LIMITS['replies'] and status != 'done':   # `done` остаточний: закрити повну гілку можна завжди (один раз)
            _bad('the reply thread is full', 'too-many-replies')
        if any(_is_obj(r) and r.get('id') == rid for r in replies):
            _bad('duplicate reply id')
        out_rec['replies'] = replies + [{'id': rid, 'author': author, 'text': body, 'ts': now, 'agent': True}]
    out = list(old)
    out[idx] = out_rec
    return out


# ─────────────────────────────────────────────────────────── «приземлилось»

class _Undef:
    def __repr__(self):
        return 'UNDEF'


_UNDEF = _Undef()               # JS `undefined` (відсутній ключ) ≠ `null`


def _seq(a, b):
    """JS `===` для JSON-значень: рядки й числа за значенням (1 === 1.0), `bool` — лише з тим самим bool, обʼєкти — за ідентичністю."""
    if isinstance(a, str) or isinstance(b, str):
        return isinstance(a, str) and isinstance(b, str) and a == b
    a_num = isinstance(a, (int, float)) and not isinstance(a, bool)
    b_num = isinstance(b, (int, float)) and not isinstance(b, bool)
    if a_num or b_num:
        return a_num and b_num and a == b
    return a is b


def _g(d, k):
    return d.get(k, _UNDEF)


def _norm(v):
    return '' if v is _UNDEF or v is None else v


def _is_str(x):
    return isinstance(x, str) and x != ''


def _list_of(x):
    return [i for i in x if _is_obj(i)] if isinstance(x, list) else []


def _arr(x):
    return x if isinstance(x, list) else []


RELABEL_FIELDS = ('label', 'question', 'when', 'kind')
END_SIDES = ('from', 'to')


def _first(items, pred):
    for i in items:
        if pred(i):
            return i
    return None


def _flow_by_id(raw, fid):
    return _first(raw['flows'], lambda f: _is_obj(f) and _seq(_g(f, 'id'), fid)) if _is_str(fid) else None


def _node_in(f, nid):
    return _first(_list_of(_g(f, 'nodes')), lambda n: _seq(_g(n, 'id'), nid)) if f is not None and _is_str(nid) else None


def _state_in(n, sid):
    return _first(_list_of(_g(n, 'states')), lambda s: _seq(_g(s, 'id'), sid)) if n is not None and _is_str(sid) else None


def _edge_ref_ok(ref):
    return _is_obj(ref) and _is_str(_g(ref, 'from')) and _is_str(_g(ref, 'to'))


def _edge_in(f, ref):
    if f is None or not _edge_ref_ok(ref):
        return None
    # Точний `el` (дзеркало JS `edgeIn`): `norm(e.el) === norm(ref.el)`, де відсутній, `None` і `""` — усі «без el»; порожній `el`
    # посилання НЕ збігається з ребром, що має `el`.
    ref_el = _norm(_g(ref, 'el'))
    return _first(_list_of(_g(f, 'edges')), lambda e: _seq(_g(e, 'from'), ref['from']) and _seq(_g(e, 'to'), ref['to'])
                  and _seq(_norm(_g(e, 'el')), ref_el))


def _end_raw(to):
    if not _is_obj(to) or not _is_str(_g(to, 'node')):
        return None
    st = to.get('state')
    if st is None or (isinstance(st, str) and st == ''):
        return to['node']
    return to['node'] + '#' + st if _is_str(st) else None


def _present(tg, key):
    """JS `tg[key] !== undefined && tg[key] !== null`."""
    return tg.get(key) is not None


def _current_value(raw, e, tg):
    """Поточне значення поля цілі `relabel`; `_UNDEF` — цілі нема."""
    field = tg.get('field', _UNDEF)
    if not (isinstance(field, str) and field in RELABEL_FIELDS):
        return _UNDEF
    f = _flow_by_id(raw, _g(e, 'flow'))
    if _present(tg, 'edge'):
        ed = _edge_in(f, tg['edge'])
        if ed is None:
            return _UNDEF
        if field == 'kind':
            k = ed.get('kind')
            return 'go' if k is None else k
        return _norm(_g(ed, field))
    if _present(tg, 'state'):
        st = _state_in(_node_in(f, _g(tg, 'node')), tg['state'])
        return _UNDEF if st is None else _norm(_g(st, field))
    if 'node' in tg:
        n = _node_in(f, tg['node'])
        return _UNDEF if n is None else _norm(_g(n, field))
    if 'flow' in tg:
        fl = _flow_by_id(raw, tg['flow'])
        if fl is None:
            return _UNDEF
        return _norm(_g(fl, 'title' if field == 'label' else field))
    return _UNDEF


def _edge_eq(a, b):
    return _edge_ref_ok(a) and _edge_ref_ok(b) and _seq(a['from'], b['from']) and _seq(a['to'], b['to']) \
        and _seq(_norm(_g(a, 'el')), _norm(_g(b, 'el')))


def _after_redirect(tg):
    """Ребро після `redirect`; для кінця `from` `el` скидається (перепідключення `from` його видаляє, I-7)."""
    if not _is_obj(tg) or not _edge_ref_ok(_g(tg, 'edge')) or _g(tg, 'end') not in END_SIDES:
        return None
    r = _end_raw(_g(tg, 'to'))
    if r is None:
        return None
    return {'from': r, 'to': tg['edge']['to']} if tg['end'] == 'from' else {**tg['edge'], 'to': r}


def _jkey(parts):
    """Ключ цілі як `JSON.stringify` масиву: 1 і 1.0 — те саме число, 1 і true, "1" і 1 — різні."""
    return json.dumps([int(p) if isinstance(p, float) and p.is_integer() else p for p in parts], ensure_ascii=False)


def _relabel_key(edit):
    t = edit.get('target')
    if not _is_obj(t) or not (isinstance(t.get('field'), str) and t['field'] in RELABEL_FIELDS):
        return None
    flow = _g(edit, 'flow')
    if _present(t, 'edge'):
        e = t['edge']
        return _jkey(['e', flow, e['from'], e['to'], _norm(_g(e, 'el')), t['field']]) if _is_str(flow) and _edge_ref_ok(e) else None
    if _present(t, 'state'):
        return _jkey(['s', flow, t['node'], t['state'], t['field']]) if _is_str(flow) and _is_str(_g(t, 'node')) and _is_str(t['state']) else None
    if 'node' in t:
        return _jkey(['n', flow, t['node'], t['field']]) if _is_str(flow) and _is_str(t['node']) else None
    return _jkey(['f', t['flow'], t['field']]) if _is_str(_g(t, 'flow')) else None


def same_target(a, b):
    """Чи стосуються два записи тієї самої цілі (перекриття значеннєвих видів). Симетрична; не-обʼєкт → False."""
    if not _is_obj(a) or not _is_obj(b) or not _seq(_g(a, 'kind'), _g(b, 'kind')):
        return False
    x = a['target'] if _is_obj(a.get('target')) else {}
    y = b['target'] if _is_obj(b.get('target')) else {}
    kind = a['kind']
    if kind == 'relabel':
        k = _relabel_key(a)
        return k is not None and k == _relabel_key(b)
    if kind in ('rename-flow', 'move-flow'):
        return _is_str(_g(x, 'flow')) and _seq(x['flow'], _g(y, 'flow'))
    if kind == 'redirect':
        if not _is_str(_g(a, 'flow')) or not _seq(a['flow'], _g(b, 'flow')) or _g(x, 'end') not in END_SIDES or not _seq(x['end'], _g(y, 'end')):
            return False
        ax, ay = _after_redirect(x), _after_redirect(y)
        return _edge_eq(_g(x, 'edge'), _g(y, 'edge')) or _edge_eq(ax, _g(y, 'edge')) or _edge_eq(_g(x, 'edge'), ay)
    return False


def _later_redirect_of(edit, edits, edge_ref):
    """Пізніший (більше ціле `n`) запис ТОГО Ж флоу, що перепідключає ТЕ САМЕ ребро. Один крок, без ланцюжків."""
    if not _edge_ref_ok(edge_ref) or not _js_int(edit.get('n')):
        return False
    return any(_is_obj(o) and _js_int(o.get('n')) and o['n'] > edit['n'] and _seq(_g(o, 'kind'), 'redirect') and _seq(_g(o, 'flow'), _g(edit, 'flow'))
               and _is_obj(o.get('target')) and _edge_eq(_g(o['target'], 'edge'), edge_ref) for o in _arr(edits))


def _landed(raw, edit, edits=()):
    if not _is_obj(edit):
        return False
    kind = _g(edit, 'kind')
    if _seq(kind, 'note'):
        return True
    if not (isinstance(kind, str) and kind in KINDS) or not is_v3(raw):
        return False
    tg = edit['target'] if _is_obj(edit.get('target')) else {}
    fid = _g(edit, 'flow')
    f = _flow_by_id(raw, fid)
    if kind == 'add-flow':
        return _flow_by_id(raw, _g(tg, 'flow')) is not None
    if kind in ('add-screen', 'add-decision'):
        return _node_in(f, _g(tg, 'node')) is not None
    if kind == 'add-edge':
        return _edge_in(f, _g(tg, 'edge')) is not None or _later_redirect_of(edit, edits, _g(tg, 'edge'))
    if kind == 'add-state':
        return _state_in(_node_in(f, _g(tg, 'node')), _g(tg, 'state')) is not None
    if kind == 'extract':
        return _flow_by_id(raw, _g(tg, 'flow')) is not None and _node_in(f, _g(tg, 'sub')) is not None
    if kind == 'remove-node':
        if not _is_str(fid) or not _is_str(_g(tg, 'node')):
            return False
        n = _node_in(f, tg['node'])
        if n is None:
            return True                                              # агент міг видалити й не закрити запис
        if tg.get('state') is None:
            return _g(n, 'removing') is True
        if not _is_str(tg['state']):
            return False
        st = _state_in(n, tg['state'])
        return st is None or _g(st, 'removing') is True
    if kind == 'remove-edge':
        if not _is_str(fid) or not _edge_ref_ok(_g(tg, 'edge')):
            return False
        ed = _edge_in(f, tg['edge'])
        return ed is None or _g(ed, 'removing') is True
    if kind == 'remove-flow':
        if not _is_str(_g(tg, 'flow')):
            return False
        fl = _flow_by_id(raw, tg['flow'])
        return fl is None or _g(fl, 'removing') is True
    if kind == 'anat':
        if not (_is_str(_g(tg, 'page')) and _is_str(_g(tg, 'layer')) and _is_str(_g(tg, 'text'))):
            return False
        pages = raw.get('pages')
        pg = pages.get(tg['page']) if _is_obj(pages) else None
        it = _first(_list_of(_g(pg, 'anat') if _is_obj(pg) else None), lambda a: _seq(_g(a, 'layer'), tg['layer']) and _seq(_g(a, 'text'), tg['text']))
        if _g(tg, 'remove') is True:
            return it is None or _g(it, 'removing') is True
        return it is not None
    # значеннєві види
    here = False
    if kind == 'relabel':
        cur = _current_value(raw, edit, tg)
        here = cur is not _UNDEF and _seq(cur, _norm(_g(tg, 'next')))
        if not here and cur is _UNDEF and _later_redirect_of(edit, edits, _g(tg, 'edge')):
            return True
    elif kind == 'rename-flow':
        fl = _flow_by_id(raw, _g(tg, 'flow'))
        here = fl is not None and _seq(_norm(_g(fl, 'title')), _norm(_g(tg, 'next')))
    elif kind == 'move-flow':
        fl = _flow_by_id(raw, _g(tg, 'flow'))
        here = fl is not None and _seq(fl.get('parent'), tg.get('parent'))
    elif kind == 'redirect':
        e = _g(tg, 'edge')
        to = _end_raw(_g(tg, 'to'))
        end = _g(tg, 'end')
        if end in END_SIDES and _edge_ref_ok(e) and to is not None:
            if end == 'from':                                        # `el` не береться: перепідключення `from` його видаляє
                here = any(_seq(_g(x, 'to'), e['to']) and _seq(_g(x, 'from'), to) for x in _list_of(_g(f, 'edges') if f is not None else None))
            else:
                no_el = _norm(_g(e, 'el')) == ''
                here = any(_seq(_g(x, 'from'), e['from']) and _seq(_g(x, 'to'), to) and (no_el or _seq(_g(x, 'el'), e['el']))
                           for x in _list_of(_g(f, 'edges') if f is not None else None))
    if here:
        return True
    # `same_target` істинний лише для значеннєвих видів, тож існувальні (`add-*` тощо) перекриттям не рятуються
    return _js_int(edit.get('n')) and any(_is_obj(o) and _js_int(o.get('n')) and o['n'] > edit['n'] and same_target(edit, o) for o in _arr(edits))


def landed(raw, edit, edits=()):
    """Позначка правки є у flow.json v3 (дзеркало JS `landed`; спільна фікстура). Чиста; на покручених даних повертає False, не кидає."""
    try:
        return _landed(raw, edit, edits)
    except Exception:                                                # noqa: BLE001 — охоронець: нічого не кидаємо назовні
        return False


# ─────────────────────────────────────────────────────────── міжпроцесний замок

_held = threading.local()        # теки, які ЦЕЙ потік уже тримає (realpath): інші потоки сервера чекають на flock, а не бачать «повторний вхід»


@contextlib.contextmanager
def edits_lock(it_dir, timeout=None):
    """Міжпроцесний лок читання-зміни-запису `flow-edits.json` (сервер і `bin/inbox.py` — різні процеси); зразок `pages_model.pages_lock`.

    Теку ітерації НЕ створюємо (лок не лишає теки-привида): її нема → `not-found` (404). НЕреентерабельний: другий захват тієї ж теки
    (за `realpath`) тим самим потоком дедлокнув би, тож негайно `lock-reentry` (500), а не 5-секундне очікування. Не вдалось за `timeout`
    (за замовчуванням `LOCK_TIMEOUT`, читається під час виклику) → `busy` (503)."""
    if not os.path.isdir(it_dir):
        raise FlowEditError('not-found', 'iteration not found', 404)
    key = os.path.realpath(it_dir)
    held = getattr(_held, 'dirs', None)
    if held is None:
        held = _held.dirs = set()
    if key in held:
        raise FlowEditError('lock-reentry', 'flow-edits lock is not reentrant', 500)
    wait = LOCK_TIMEOUT if timeout is None else timeout
    try:
        fh = open(os.path.join(it_dir, LOCK), 'a')
    except FileNotFoundError:                                        # теку прибрали між перевіркою й відкриттям
        raise FlowEditError('not-found', 'iteration not found', 404) from None
    except OSError:
        raise FlowEditError('io', 'cannot open the flow-edits lock', 500) from None
    with fh:
        deadline = time.monotonic() + wait
        while True:
            try:
                fcntl.flock(fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    raise FlowEditError('busy', 'flow-edits.json is locked by another writer', 503)
                time.sleep(0.01)
        held.add(key)
        try:
            yield
        finally:
            held.discard(key)
            fcntl.flock(fh, fcntl.LOCK_UN)


# ─────────────────────────────────────────────────────────── запис (спільний для сервера й `bin/inbox.py`)

def newer(doc):
    """Охоронець зниження: на диску `version` > 1 (новіший формат) — не перезаписуємо його старим."""
    v = doc.get('version') if isinstance(doc, dict) else None
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v > 1


def _os_error_text(e):
    """Текст `OSError` БЕЗ абсолютного шляху: причина (`strerror`) + імʼя файла без теки."""
    why = e.strerror or type(e).__name__
    name = os.path.basename(e.filename) if isinstance(e.filename, str) and e.filename else ''
    return f'{why}: {name}' if name else why


def write_doc(it_dir, doc, edits):
    """Записати `{**doc, version: 1, edits}` під УЖЕ взятим `edits_lock`: `.bak` (збій копії = збій запису) → атомарний запис.
    → `rev` записаного файла. Збій вводу-виводу → `FlowEditError('io', …, 500)` (текст без шляхів). Невідомі ключі верхнього рівня `doc` зберігаються."""
    path_ = os.path.join(it_dir, FILE)
    new_doc = {**(doc or {}), 'version': 1, 'edits': edits}
    try:
        if os.path.exists(path_):
            shutil.copyfile(path_, path_ + '.bak')           # `copyfile`, не `copy2`: у наявну ТЕКУ `.bak` `copy2` поклав би копію всередину
            try:
                shutil.copystat(path_, path_ + '.bak')
            except OSError:
                pass                                          # час/права копії — косметика
        atomic_write_json(path_, new_doc)
    except OSError as e:
        raise FlowEditError('io', f'не вдалося зберегти flow-edits.json: {_os_error_text(e)}', 500) from None
    try:
        with open(path_, 'rb') as f:
            return hashlib.sha1(f.read()).hexdigest()[:16]
    except OSError:
        return hashlib.sha1(json.dumps(new_doc, ensure_ascii=False, indent=2).encode('utf-8')).hexdigest()[:16]


def agent_write(it_dir, edit_id, status=None, text=None, now=None):
    """Відповідь агента на ОДИН запис: `status` (`working`/`done`) і/або `text` у гілку; автор — `AI`, `id` відповіді (`fr_` + 8 hex, унікальний у
    всьому журналі) і час (UTC) — наші. Єдиний шлях запису агента: його кличуть `POST /api/flow-edit-reply` сервера і `bin/inbox.py`, тож
    обидва дають однаковий результат. Читання-зміна-запис — під `edits_lock` (відповідь агента не затирає запис власника й навпаки).
    → `(запис, rev)`; відмови — `FlowEditError` (`unreadable`/`downgrade` несуть поточний `rev`)."""
    with edits_lock(it_dir):
        old, cur, err, doc = read(it_dir)
        if err:
            raise FlowEditError('unreadable', err, 409, cur)
        if newer(doc):
            raise FlowEditError('downgrade', 'flow-edits.json has a newer version than this server writes', 409, cur)
        used = {r.get('id') for e in old if isinstance(e, dict) and isinstance(e.get('replies'), list)
                for r in e['replies'] if isinstance(r, dict)}
        rid = next(c for c in ('fr_' + secrets.token_hex(4) for _ in itertools.count()) if c not in used)
        new = apply_agent(old, edit_id, status, text, 'AI', now or time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), rid)
        rev = write_doc(it_dir, doc, new)
    return next(e for e in new if isinstance(e, dict) and e.get('id') == edit_id), rev
