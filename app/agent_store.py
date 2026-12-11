"""Сховища режиму агента на машині (спека decision 7 і A2): умовчання нових чатів (`agent.json`) та індекс чатів (`agent/chats.json`).

Обидва — у `<DEAI_HOME>`, атомарно, під власним замком; ні в `space.json`, ні в git вони не потрапляють. stdlib.
"""
import json
import os
import threading
import time
import uuid

import agent_policy
import agent_stream
from atomic_io import atomic_write_json

PROVIDERS = ('claude',)
OPTION_KEYS = ('model', 'effort')
PREVIEW_MAX = 120
ALWAYS_MAX = 50                       # правил «Завжди для цього» на чат
TITLE_MAX = 80


def _read(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, type(default)) else default
    except (OSError, ValueError, RecursionError):
        return default


class Defaults:
    """`<DEAI_HOME>/agent.json`: `{version, mode, providers: {id: {model, effort}}}`. Режим — останній вибір дизайнера для НОВИХ чатів."""

    def __init__(self, home):
        self.path = os.path.join(home, 'agent.json')
        self._lock = threading.Lock()

    def get(self):
        raw = _read(self.path, {})
        mode = raw.get('mode') if raw.get('mode') in agent_policy.MODE_VALUES else agent_policy.DEFAULT_MODE
        provs = {}
        for pid, o in (raw.get('providers') or {}).items() if isinstance(raw.get('providers'), dict) else ():
            if pid in PROVIDERS and isinstance(o, dict):
                provs[pid] = {k: o[k] for k in OPTION_KEYS if isinstance(o.get(k), str) and agent_stream.VALUE_RE.fullmatch(o[k])}
        return {'version': 1, 'mode': mode, 'providers': provs}

    def _put(self, doc):
        os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
        atomic_write_json(self.path, doc)

    def set_mode(self, mode):
        if mode not in agent_policy.MODE_VALUES:
            raise ValueError('bad-mode')
        with self._lock:
            doc = self.get()
            doc['mode'] = mode
            self._put(doc)

    def set_option(self, provider, key, value):
        if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):
            raise ValueError('bad-option')
        with self._lock:
            doc = self.get()
            doc['providers'].setdefault(provider, {})[key] = value
            self._put(doc)


def clean_always(names):
    """Правила «Завжди для цього» (імена інструментів): лише коректні імена, без повторів, не більше `ALWAYS_MAX`; решта відкидається."""
    out = []
    for n in names if isinstance(names, (list, tuple)) else ():
        if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n) and n not in out:
            out.append(n)
    return out[:ALWAYS_MAX]


class ChatIndex:
    """`<DEAI_HOME>/agent/chats.json`: `{version, chats: [{id, space, task, provider, sessionId, title, createdAt, updatedAt, preview, model, effort, mode, always}]}`."""

    def __init__(self, home, clock=time.time):
        self.path = os.path.join(home, 'agent', 'chats.json')
        self._lock = threading.Lock()
        self._clock = clock

    def _all(self):
        raw = _read(self.path, {})
        rows = raw.get('chats') if isinstance(raw.get('chats'), list) else []
        return [r for r in rows if isinstance(r, dict) and isinstance(r.get('id'), str)]

    def _save(self, rows):
        os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
        atomic_write_json(self.path, {'version': 1, 'chats': rows})

    def list(self, space, task):
        """Чати задачі, свіжі першими."""
        rows = [r for r in self._all() if r.get('space') == space and r.get('task') == task]
        return sorted(rows, key=lambda r: r.get('updatedAt') or 0, reverse=True)

    def get(self, chat_id):
        return next((r for r in self._all() if r['id'] == chat_id), None)

    def create(self, space, task, provider, *, mode, model=None, effort=None):
        now = int(self._clock())
        row = {'id': 'a-' + uuid.uuid4().hex[:12], 'space': space, 'task': task, 'provider': provider, 'sessionId': None, 'title': '',
               'createdAt': now, 'updatedAt': now, 'preview': '', 'model': model, 'effort': effort, 'mode': mode, 'always': []}
        with self._lock:
            rows = self._all()
            rows.append(row)
            self._save(rows)
        return row

    def update(self, chat_id, **fields):
        """Оновити поля чату; `title` — перший рядок першого повідомлення, поки вже не стоїть; `preview` — останній текст агента, ≤ 120."""
        with self._lock:
            rows = self._all()
            row = next((r for r in rows if r['id'] == chat_id), None)
            if row is None:
                return None
            for k, v in fields.items():
                if k == 'preview':
                    v = agent_policy.clean_text(str(v or ''), PREVIEW_MAX)
                elif k == 'title':
                    v = agent_policy.clean_text(str(v or '').strip().splitlines()[0] if str(v or '').strip() else '', TITLE_MAX)
                elif k == 'always':
                    v = clean_always(v)
                elif k == 'mode':
                    if v not in agent_policy.MODE_VALUES:
                        continue
                elif k in ('sessionId', 'model', 'effort'):
                    if v is not None and not (isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v)):
                        continue                  # значення, що стало б прапором (`--x`), не записуємо: кожен новий чат падав би в `build_flags`
                else:
                    continue
                row[k] = v
            row['updatedAt'] = int(self._clock())
            self._save(rows)
            return dict(row)

    def delete(self, chat_id):
        with self._lock:
            rows = self._all()
            keep = [r for r in rows if r['id'] != chat_id]
            if len(keep) != len(rows):
                self._save(keep)
            return len(keep) != len(rows)
