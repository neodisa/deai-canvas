"""«Відтоді, як ти дивився» (спека «Підключення агентів»): які мітки тем гайду вже бачила сесія агента.

`<DEAI_HOME>/agent-seen.json` = `{"version": 1, "sessions": {"<клієнт>:<session_id>": {"at", "deai", "topics": {тема: мітка}}}}`.
Пишеться атомарно, 0600, лише коли щось змінилось; ≤ `MAX_SESSIONS` сесій, старші за `MAX_AGE_S` відкидаються; побитий файл —
як порожній. Текст запиту людини сюди не потрапляє: лише ключ сесії, версія Deai й мітки.
"""
import hashlib
import json
import os
import re
import threading
import time

import isolation
from atomic_io import atomic_write_json

FILE = 'agent-seen.json'
VERSION = 1
MAX_SESSIONS = 200
MAX_AGE_S = 30 * 24 * 3600
KEY_RE = re.compile(r'[a-z]+:[A-Za-z0-9._:-]{1,128}')
_LOCK = threading.Lock()


def text_hash(text):
    """Мітка теми: перші 8 hex sha256 тексту з `\\n` замість `\\r\\n`."""
    return hashlib.sha256(text.replace('\r\n', '\n').encode('utf-8', 'surrogateescape')).hexdigest()[:8]


class Seen:
    """Сховище «баченого» в теці `folder` (`DEAI_HOME`). `clock` — секунди епохи (шов тестів)."""

    def __init__(self, folder, clock=time.time):
        self.folder = folder
        self.path = os.path.join(folder, FILE)
        self._clock = clock

    def _read(self):
        try:
            with open(self.path, encoding='utf-8') as fh:
                doc = json.load(fh)
        except (OSError, ValueError, RecursionError):
            return {}
        s = doc.get('sessions') if isinstance(doc, dict) and doc.get('version') == VERSION else None
        if not isinstance(s, dict):
            return {}
        return {k: v for k, v in s.items() if isinstance(k, str) and KEY_RE.fullmatch(k) and isinstance(v, dict)}

    def _write(self, sessions, now):
        keep = {k: v for k, v in sessions.items() if isinstance(v.get('at'), int) and now - v['at'] <= MAX_AGE_S}
        if len(keep) > MAX_SESSIONS:
            newest = sorted(keep, key=lambda k: keep[k]['at'], reverse=True)[:MAX_SESSIONS]
            keep = {k: keep[k] for k in newest}
        if not isolation.writes_allowed(self.folder):
            return
        try:
            os.makedirs(self.folder, mode=0o700, exist_ok=True)
            atomic_write_json(self.path, {'version': VERSION, 'sessions': keep})
            os.chmod(self.path, 0o600)
        except OSError:
            pass                 # «бачене» — зручність: не записалось — наступний запит скаже про зміни ще раз

    def compare(self, key, topics, deai):
        """`topics` — `{тема: мітка}`. Невідома сесія (чи ключ не за `KEY_RE`) → `None`: запамʼятати мовчки. Відома → список тем, чия
        мітка змінилась або яких не було (порядок `topics`; `[]` — без змін), і запамʼятати нові мітки."""
        if not isinstance(key, str) or not KEY_RE.fullmatch(key):
            return None
        now = int(self._clock())
        with _LOCK:
            sessions = self._read()
            old = sessions.get(key)
            before = old.get('topics') if isinstance(old, dict) and isinstance(old.get('topics'), dict) else None
            changed = None if before is None else [n for n, h in topics.items() if before.get(n) != h]
            if before == topics and old.get('deai') == deai:
                return changed
            sessions[key] = {'at': now, 'deai': deai, 'topics': dict(topics)}
            self._write(sessions, now)
        return changed
