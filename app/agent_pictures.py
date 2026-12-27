"""Картинки ходу «було / стало» (C2): файли `chg-<хід>-b.jpg` і `chg-<хід>-a<n>.jpg` у `.dc-local-shots/` задачі. stdlib.

Тека та сама, що в знімків пінів: вона поза ітераціями (відбиток макета її не бачить), у `.gitignore` задачі й не їде в публікацію.
Свої файли модуль впізнає за повним імʼям: знімків пінів тут не чіпає ніщо.
"""
import base64
import binascii
import os
import re
import tempfile
import time

FOLDER = '.dc-local-shots'
TURN_RE = re.compile(r't-[0-9a-f]{12}')
NAME_RE = re.compile(r'chg-(t-[0-9a-f]{12})-(?:b|a[0-9])\.jpg')
TURNS_KEPT = 20
BYTES_KEPT = 50 * 1024 * 1024
CARD_BYTES_KEPT = 200 * 1024 * 1024                # останні пари карток: поза двома межами вище, зі своєю
FILE_MAX = 2 * 1024 * 1024
HEAD = 'data:image/jpeg;base64,'
STALE_TMP_S = 3600


def decode(data_url):
    """Байти JPEG з `data:`-адреси; `ValueError('bad-request' | 'too-large')`."""
    if not isinstance(data_url, str) or not data_url.startswith(HEAD):
        raise ValueError('bad-request')
    b64 = data_url[len(HEAD):]
    if len(b64) > (FILE_MAX // 3 + 2) * 4:
        raise ValueError('too-large')
    try:
        raw = base64.b64decode(b64, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError('bad-request')
    if len(raw) > FILE_MAX:
        raise ValueError('too-large')
    if raw[:3] != b'\xff\xd8\xff':
        raise ValueError('bad-request')
    return raw


def folder(task_dir):
    """Тека картинок задачі, або `None`, коли вона — не звичайна тека всередині задачі (симлінк назовні)."""
    d = os.path.join(task_dir, FOLDER)
    if os.path.islink(d) or (os.path.exists(d) and not os.path.isdir(d)):
        return None
    return d


def path(task_dir, name):
    d = folder(task_dir)
    return os.path.join(d, name) if d and NAME_RE.fullmatch(name) else None


def save(task_dir, name, raw):
    """Атомарно; `ValueError('bad-request')`, коли теки чи імені не можна."""
    target = path(task_dir, name)
    if target is None:
        raise ValueError('bad-request')
    d = os.path.dirname(target)
    os.makedirs(d, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=d, prefix='chg.', suffix='.tmp')
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(raw)
        os.chmod(tmp, 0o644)
        os.replace(tmp, target)
    except OSError:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def _ours(task_dir):
    """`[(імʼя, хід, розмір, mtime)]` — лише наші файли."""
    d = folder(task_dir)
    out = []
    try:
        names = os.listdir(d) if d else []
    except OSError:
        return out
    for name in names:
        m = NAME_RE.fullmatch(name)
        if not m:
            continue
        try:
            st = os.lstat(os.path.join(d, name))
        except OSError:
            continue
        out.append((name, m.group(1), st.st_size, st.st_mtime))
    return out


def _remove(task_dir, names):
    for name in names:
        try:
            os.remove(os.path.join(task_dir, FOLDER, name))
        except OSError:
            pass


def _sweep_tmp(task_dir):
    """Уламки запису, що не дійшов до `os.replace` (канвас упав): старші за годину — вже нічиї."""
    d = folder(task_dir)
    try:
        names = os.listdir(d) if d else []
    except OSError:
        return
    for name in names:
        if name.startswith('chg.') and name.endswith('.tmp'):
            try:
                if time.time() - os.lstat(os.path.join(d, name)).st_mtime > STALE_TMP_S:
                    os.remove(os.path.join(d, name))
            except OSError:
                pass


def prune(task_dir, keep=TURNS_KEPT, cap=BYTES_KEPT, pending=(), kept=(), kept_cap=CARD_BYTES_KEPT):
    """Картки (ходи зі «стало») — не більше `keep` найновіших; усе разом — не більше `cap` байт, хід іде цілим. Під межею байт спершу
    зберігаються ходи `pending` (їхнє «стало» попереду), далі картки, і останніми — закінчені ходи з самим «було».
    `kept` — ходи останніх пар карток: у тих двох межах їх не рахують, а понад `kept_cap` байт ідуть найстаріші з них."""
    _sweep_tmp(task_dir)
    turns = {}
    for name, turn, size, at in _ours(task_dir):
        row = turns.setdefault(turn, {'at': 0.0, 'size': 0, 'names': [], 'card': False})
        row['at'], row['size'] = max(row['at'], at), row['size'] + size
        row['names'].append(name)
        row['card'] = row['card'] or not name.endswith('-b.jpg')
    held = sorted((turns.pop(t) for t in list(turns) if t in kept and turns[t]['card']), key=lambda row: -row['at'])
    size = 0
    for row in held:
        size += row['size']
        if size > kept_cap:
            _remove(task_dir, row['names'])
    rank = lambda turn, row: 1 if row['card'] else 0 if turn in pending else 2
    total, cards, full = 0, 0, False
    for _turn, row in sorted(turns.items(), key=lambda it: (rank(*it), -it[1]['at'])):
        if row['card'] and cards >= keep:
            _remove(task_dir, row['names'])
            continue
        full = full or total + row['size'] > cap
        if full:
            _remove(task_dir, row['names'])
        else:
            total, cards = total + row['size'], cards + row['card']


def drop(task_dir, turns):
    """Прибрати картинки перелічених ходів (розмову видалено)."""
    _remove(task_dir, [name for name, turn, _, _ in _ours(task_dir) if turn in turns])
