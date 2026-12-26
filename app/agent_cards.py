"""Картки режиму агента: ключ картки й позначки віддачі зовнішньому агентові в `<тека задачі>/.dc-agent-cards.json`. stdlib.

Картка — це пін; у файли пінів нічого не додається. Окремий файл, бо старіший канвас переписує файл пачки без незнайомих ключів. Пише його тільки
сервер, під замком пачки тієї ж задачі. Файл у `TASK_IGNORE`. Тека задачі доступна агентові на запис, тож усе прочитане перевіряється, а те, чому
треба вірити (дозволи, режим ходу), тут не лежить.
"""
import json
import os
import re
import time

import agent_policy
from atomic_io import atomic_write_json

CARDS_FILE = '.dc-agent-cards.json'
LISTEN_S = 6                            # запит не старший за це — хтось слухає (агент питає кожні 2 с)
KEY_RE = re.compile(r'(local|team):([\w.-]{1,64})')


def _key(key):
    return KEY_RE.fullmatch(key) if isinstance(key, str) else None


def kind_of(key):
    """Чий пін названо ключем: `local` (файл задачі) чи `team` (командний коментар); не ключ — `None`."""
    m = _key(key)
    return m.group(1) if m else None


def pin_of(key):
    """Id піна з ключа `local:<id>` чи `team:<id>`; не ключ — `None`."""
    m = _key(key)
    return m.group(2) if m else None


class Unreadable(OSError):
    """Файл карток є, але не читається: переписати його означало б загубити віддані картки."""


class NotWritten(OSError):
    """Позначки не записались (диск повний, тека лише для читання): віддачі чи взяття не було."""


def _int(x):
    return isinstance(x, int) and not isinstance(x, bool)


def holder_ok(by):
    """Хто взяв: `{who, pid, pstart}` — процес сервера MCP (pid і час його старту: за ними канвас зможе перевірити, чи він живий)."""
    return (isinstance(by, dict) and isinstance(by.get('who'), str) and 0 < len(by['who']) <= 64 and _int(by.get('pid'))
            and isinstance(by.get('pstart'), str) and len(by['pstart']) <= 64)


def _entry(v):
    """Позначка віддачі чи `None`, коли в ній хоч щось не того вигляду."""
    if not (isinstance(v, dict) and _int(v.get('n')) and _int(v.get('at'))):
        return None
    t = v.get('taken')
    if t is not None and not (isinstance(t, dict) and holder_ok(t.get('by')) and _int(t.get('at')) and _int(t.get('replies'))):
        return None
    if t is not None and 'ask' in t and not (isinstance(t['ask'], str) and len(t['ask']) <= 64):
        t = {k: x for k, x in t.items() if k != 'ask'}
    return {'n': v['n'], 'at': v['at'], 'taken': t}


def read(task_dir):
    """`{'handed', 'seq'}`. Файла нема — порожній; є, але не читається чи не того вигляду, — `None`: такий не переписуємо."""
    try:
        with open(os.path.join(task_dir, CARDS_FILE), encoding='utf-8') as f:
            d = json.load(f)
    except FileNotFoundError:
        return {'handed': {}, 'seq': 0}
    except (OSError, ValueError, RecursionError):
        return None
    if not isinstance(d, dict) or not isinstance(d.get('handed'), dict):
        return None
    handed = {k: _entry(v) for k, v in d['handed'].items() if kind_of(k) == 'local'}       # «Зовні» — лише локальні
    handed = {k: v for k, v in handed.items() if v}
    seq = d['seq'] if _int(d.get('seq')) else 0
    return {'handed': handed, 'seq': max([seq] + [v['n'] for v in handed.values()])}


def write(task_dir, doc):
    atomic_write_json(os.path.join(task_dir, CARDS_FILE), {'v': 1, 'handed': doc['handed'], 'seq': doc['seq']}, indent=1)


def handed(task_dir):
    """`{ключ: {n, at, taken: None | {by, at, replies}}}`. Не читається — `{}`: нічого не віддано."""
    doc = read(task_dir)
    return {} if doc is None else doc['handed']


def agent_replies(pin):
    """Скільки відповідей агента в піна."""
    rs = pin.get('replies') if isinstance(pin, dict) else None
    return sum(1 for r in rs if isinstance(r, dict) and r.get('agent') is True) if isinstance(rs, list) else 0


def seen_replies(pin):
    """Які репліки бачив перелік карток: їхня кількість і id останньої. За цим вікно відрізняє репліку, дописану після відповіді переліку."""
    rs = [r for r in pin['replies'] if isinstance(r, dict)] if isinstance(pin.get('replies'), list) else []
    if not rs:
        return {}
    last = rs[-1].get('id')
    return {'replies': len(rs), **({'lastReply': str(last)} if last else {})}


def asked_since(entry, pin):
    """Чи відповів агент у треді ПІСЛЯ того, як картку взяли. Рахуємо відповіді, а не порівнюємо час: час відповіді — з точністю до хвилини."""
    t = entry.get('taken')
    return bool(t) and agent_replies(pin) > t['replies']


def free_for_another(entry, pin):
    """Чи може взяту картку забрати ІНШИЙ агент: той, хто тримає, відповів після взяття, а останнє слово в треді — дизайнерове. Самої відповіді агента
    мало: «почав, працюю» не віддає роботу другому."""
    rs = pin.get('replies') if isinstance(pin, dict) else None
    last = rs[-1] if isinstance(rs, list) and rs else None
    return asked_since(entry, pin) and not (isinstance(last, dict) and last.get('agent') is True)


def held(entry, pin):
    """Картка в руках зовнішнього агента: взята, і він відтоді нічого в треді не сказав."""
    return bool(entry.get('taken')) and not asked_since(entry, pin)


#: Причини, з якими хід не дійшов кінця: те, що агент устиг написати в тред, не робить картку такою, що чекає відповіді.
CUT_SHORT = ('stopped', 'failed', 'restart', 'limit', 'auth', 'billing')


def holder_name(mark):
    """Як тримач позначки назвав себе (клієнт MCP): очищено, до 60 знаків; не назвав — `None`. Старі позначки поля `client` не мають."""
    name = mark['taken']['by'].get('client')
    return ' '.join(agent_policy.clean_text(name, 60).split()) or None if isinstance(name, str) else None


def state_of(pin, *, live=None, mark=None, gone=False, ended=None, note=None, team=False):
    """Стан картки, ніде не записаний: виводиться щоразу. Перше, що підходить: живий хід (`live` — `{state: 'queued' | 'working', place, wait, ask}`);
    пін закрито; позначка віддачі зовнішньому агентові (`mark`, `gone` — тримача вже нема); агент відповів останнім; минулий хід скінчився без
    результату (`ended` — `{result, reason, at}`); картку зняли з черги (`note` — `{reason, resetsAt, at}`); відкрита."""
    if live:
        if live.get('ask'):
            return {'state': 'waiting', 'on': live['ask']['on'], 'request': live['ask']['request']}
        if live['state'] == 'queued':
            return {'state': 'queued', 'place': live['place'], **({'wait': live['wait']} if live.get('wait') else {})}
        return {'state': 'working'}
    if pin.get('status') == 'resolved':
        return {'state': 'done'}
    rs = pin.get('replies')
    last = rs[-1] if isinstance(rs, list) and rs else None
    asked = not team and isinstance(last, dict) and last.get('agent') is True      # командну картку агент не питає: у тред він не пише
    if ended and ended['result'] == 'made' and not (note and note['at'] >= ended['at']):
        # «Зроблено» тримається, доки коментар той самий: інший текст чи нова відповідь — картка знову відкрита
        return {'state': 'made' if ended.get('same', True) else 'open'}
    if mark:
        if not mark.get('taken'):
            return {'state': 'handed', 'since': mark['at']}
        if held(mark, pin):
            return {'state': 'working', 'by': 'outside', 'since': mark['taken']['at'], 'who': holder_name(mark), **({'gone': True} if gone else {})}
        if not asked:
            return {'state': 'handed', 'since': mark['at']}          # дизайнер відповів: агент візьме її знову
    noted = note and (not ended or note['at'] >= ended['at'])
    if not mark and not noted and ended and ended['result'] == 'back' and ended['reason'] in CUT_SHORT:
        return {'state': 'returned', 'reason': ended['reason']}       # хід урвано: репліка про хід роботи — не питання
    if asked:                                       # взята картка лишається за тим, хто питає
        return {'state': 'waiting', 'on': 'reply', **({'who': holder_name(mark)} if mark else {})}
    if noted:
        return {'state': 'open', 'reason': note['reason'], **({'resetsAt': note['resetsAt']} if note['resetsAt'] is not None else {})}
    if ended and ended['result'] == 'back':
        if ended['reason'] == 'no-answer' and ended.get('words'):   # агент відповів словами, та піна не закрив: чекає на дизайнера, доки той не діяв
            return {'state': 'open'} if ended.get('over') else {'state': 'waiting', 'on': 'words'}
        return {'state': 'returned', 'reason': ended['reason']}
    return {'state': 'open'}


class Listeners:
    """Коли агент, що чекає, востаннє питав про задачу. Лише памʼять канваса: після рестарту ніхто не слухає, доки не спитає."""

    def __init__(self, clock=time.monotonic):
        self._clock, self._seen, self._who = clock, {}, {}

    def note(self, task_dir, who=''):
        self._seen[os.path.realpath(task_dir)] = self._clock()
        self._who[os.path.realpath(task_dir)] = who

    def who(self, task_dir):
        """Як клієнт того, хто питав останнім, назвав себе; `''` — не назвав."""
        return self._who.get(os.path.realpath(task_dir), '')

    def listening(self, task_dir):
        at = self._seen.get(os.path.realpath(task_dir))
        return at is not None and self._clock() - at < LISTEN_S


LISTENERS = Listeners()
