"""«Показати дизайнерові місце» (план Б підключення агентів): агент кладе прохання (`POST /api/agent-show`), видима вкладка канваса
на найближчому опитуванні показує тост «Агент показує: itN › «Сторінка»» з кнопкою «Показати». Перехід — лише кліком людини.

Одне прохання на простір (нове замінює старе), 10 хвилин, лише памʼять.
"""
import re
import threading
import time
import unicodedata

TTL_S = 600
SELECTOR_MAX = 300
ID_RE = re.compile(r'[\w-]{1,128}')
COMMENT_RE = re.compile(r'[A-Za-z0-9_-]{1,128}')


class BadShow(ValueError):
    """Прохання не пройшло перевірку; `str(e)` — назва поля."""


def clean(body):
    """`{task, it, page, comment, selector}` з тіла; `task` і `it` обовʼязкові. Інакше `BadShow(<поле>)`."""
    out = {}
    for k, rx, need in (('task', ID_RE, True), ('it', ID_RE, True), ('page', ID_RE, False), ('comment', COMMENT_RE, False)):
        v = body.get(k)
        if v is None and not need:
            out[k] = None
            continue
        if not isinstance(v, str) or not rx.fullmatch(v):
            raise BadShow(k)
        out[k] = v
    sel = body.get('selector')
    if sel is not None and (not isinstance(sel, str) or not sel.strip() or len(sel) > SELECTOR_MAX
                            or any(unicodedata.category(ch)[0] == 'C' for ch in sel)):
        raise BadShow('selector')
    out['selector'] = sel
    return out


class ShowStore:
    def __init__(self, clock=time.monotonic, wall=time.time):
        self._clock, self._wall = clock, wall
        self._lock = threading.Lock()
        self._last = 0
        self._by_space = {}

    def put(self, space, req):
        """Покласти прохання простору; повертає його номер (вкладка показує кожен номер один раз)."""
        with self._lock:
            # Номер росте й після перезапуску канваса (мілісекунди годинника): відкрита вкладка памʼятає вже показані номери.
            sid = self._last = max(self._last + 1, int(self._wall() * 1000))
            self._by_space[space] = (self._clock(), dict(req, id=sid))
            return sid

    def get(self, space):
        """Чинне прохання простору (копія) або `None`."""
        with self._lock:
            got = self._by_space.get(space)
            if got is None:
                return None
            at, req = got
            if self._clock() - at > TTL_S:
                del self._by_space[space]
                return None
            return dict(req)
