"""Що чекає на агента в задачі — ОДНІ числа для `bin/inbox.py`, стану канваса (`agent_state`) і інструментів MCP.

Спека «Підключення агентів» (2026-12-04, ревізія 4), «Рядок 2 — що чекає»: рівно набір `inbox.py` без прапорців — відкриті
локальні піни, відкриті командні піни з адресатом «Агент» (`meta.assignee`) і правки флоу `new`/`working`, чия позначка є у
`flow.json`. Лише локальні файли: командні піни приносить викликач (мережа — не тут).
"""
import json
import os
import re

import flow_edits as fe

from atomic_io import WRITE_LOCK, atomic_write_json

LOCAL_FILE = '.dc-local-comments.json'
#: Адресат «Агент» командного піна; той самий рядок, що `serve.ASSIGNEE_CLAUDE` (тест звіряє).
ASSIGNEE = 'claude'
#: Назва ітерації, яку читаємо з диска; той самий вираз, що `serve.NAME_RE` (тест звіряє).
NAME_RE = re.compile(r'^[\w-]+\Z')


def read_local(task):
    """Локальні піни задачі (`<dir>/.dc-local-comments.json`): лише обʼєкти; нема файла, нечитний чи не список — `[]`."""
    return read_local_checked(task) or []


def pins_list(data):
    """`data`, коли це список пінів; `None` — файл зіпсований. Непорожній список чи рядок серед пінів може нести чиїсь слова (вкладені
    `[[…]]`): вкладка такого не покаже й наступним записом прибрала б, тож це пошкодження. `null`, числа, булі й порожнє — просто сміття.
    Одне правило для сервера й писарів агента."""
    if not isinstance(data, list) or any(isinstance(p, (list, str)) and p for p in data):
        return None
    return data


def read_local_checked(task):
    """Те саме, але `None`, коли файл є й не прочитався чи зіпсований (`pins_list`): «не знаємо» — не те, що «пінів нема»."""
    path = os.path.join(task['dir'], LOCAL_FILE)
    try:
        if not os.path.isfile(path):
            return []
        with open(path, encoding='utf-8-sig') as fh:          # BOM — не пошкодження
            data = json.load(fh)
    except (OSError, ValueError, RecursionError):
        return None
    return None if pins_list(data) is None else [p for p in data if isinstance(p, dict)]


def edit_local(task, change):
    """Одне «прочитати — змінити — записати» файла локальних пінів. `change(список)` міняє його на місці й каже, чи є що писати. Під `WRITE_LOCK`
    (його бере й `POST /api/local-comments`); писар з іншого процесу (CLI агента) видно за байтами — тоді читаємо наново. Зіпсований (`pins_list`) — `ValueError`,
    файл не читається чи не вгамовується — `OSError`. Запис атомарний, `indent=1`, як у канваса."""
    path = os.path.join(task['dir'], LOCAL_FILE)

    def raw():
        with open(path, 'rb') as fh:
            return fh.read()
    with WRITE_LOCK:
        for _ in range(3):
            before = raw()
            data = json.loads(before.decode('utf-8-sig'))
            if pins_list(data) is None:
                raise ValueError('pins file is damaged')
            if not change(data):
                return
            if raw() == before:
                atomic_write_json(path, data, indent=1)
                return
        raise OSError('pins file keeps changing')


def open_pins(pins):
    """Відкриті піни (статус не `resolved`) серед обʼєктів списку."""
    return [p for p in pins if isinstance(p, dict) and p.get('status') != 'resolved']


def for_agent_team(p):
    """Командний пін доручено агентові: `meta.assignee == ASSIGNEE`."""
    meta = p.get('meta') if isinstance(p, dict) else None
    return isinstance(meta, dict) and meta.get('assignee') == ASSIGNEE


def team_mine(pins):
    """Командні піни, доручені агентові (відкриті й закриті), у порядку списку."""
    return [p for p in pins if for_agent_team(p)]


def team_waiting(pins):
    """Скільки відкритих командних пінів доручено агентові."""
    return len(open_pins(team_mine(pins)))


def iterations_of(task):
    """Записи ітерацій з `<dir>/iterations.json` (як `serve.task_iterations`): файла нема — `[]`; нечитний — виняток летить далі."""
    path = os.path.join(task['dir'], 'iterations.json')
    if not os.path.isfile(path):
        return []
    with open(path, encoding='utf-8') as fh:
        meta = json.load(fh)
    its = meta.get('iterations', []) if isinstance(meta, dict) else []
    return its if isinstance(its, list) else []


def iteration_dirs(task, iterations):
    """`[(id, мітка, тека)]` ітерацій, чия назва проходить `NAME_RE` і чия тека є (траверс і сміття — пропуск)."""
    out = []
    for it in iterations:
        if not isinstance(it, dict):
            continue
        iid = it.get('id')
        if not isinstance(iid, str) or not NAME_RE.match(iid):
            continue
        d = os.path.join(task['dir'], 'iterations', iid)
        if os.path.isdir(d):
            out.append((iid, it.get('label') or it.get('note') or '', d))
    return out


def read_flow(d):
    """`flow.json` ітерації → `(raw | None, ok)`: нема файла → `(None, True)`; нечитний → `(None, False)`."""
    try:
        with open(os.path.join(d, 'flow.json'), 'rb') as fh:
            data = fh.read()
    except FileNotFoundError:
        return None, True
    except OSError:
        return None, False
    try:
        return json.loads(data.decode('utf-8')), True
    except (UnicodeDecodeError, ValueError, RecursionError):
        return None, False


def classify_edits(edits, raw, flow_ok):
    """Правки `new`/`working` однієї ітерації → `(shown, orphans, bad_id, taken_unmarked)`: показані (позначка є чи `flow.json`
    нечитний), не записані у флоу й не взяті (лічильник), з недійсним id (лічильник), взяті без позначки (id)."""
    shown, orphans, bad_id, taken_unmarked = [], 0, 0, []
    for e in edits:
        if not isinstance(e, dict) or e.get('status') not in ('new', 'working'):
            continue
        if not (isinstance(e.get('id'), str) and fe.ID_RE.match(e['id'])):
            bad_id += 1
            continue
        if not flow_ok or fe.landed(raw, e, edits):
            shown.append(e)
        elif not fe.is_taken(e):
            orphans += 1
        else:
            taken_unmarked.append(e['id'])
    return shown, orphans, bad_id, taken_unmarked


def edits_waiting(task, iterations):
    """Показані правки флоу задачі: `{'new': n, 'working': n, 'its': [id ітерацій із ними]}`. Побитий журнал ітерації — пропуск."""
    out = {'new': 0, 'working': 0, 'its': []}
    for iid, _label, d in iteration_dirs(task, iterations):
        try:
            edits, _rev, err, _doc = fe.read(d)
        except Exception:  # noqa: BLE001 — журнал однієї ітерації не валить рахунок
            continue
        if err:
            continue
        raw, flow_ok = read_flow(d)
        shown, _o, _b, _t = classify_edits(edits, raw, flow_ok)
        for e in shown:
            out[e['status']] += 1
        if shown:
            out['its'].append(iid)
    return out
