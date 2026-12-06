"""Що відкрито у вкладках канваса (спека «Підключення агентів», «Що відкрито: звіт вкладки»).

`POST /api/view-state` кладе сюди останній звіт кожної вкладки; стан канваса для агента (`agent_state`) читає найсвіжіший.
Лише памʼять процесу: на диск — нічого, перезапуск канваса забуває все.
"""
import re
import threading
import time

import spaces

MODES = ('home', 'layout', 'overview', 'flow')
#: Звіт видимої вкладки не старший за стільки секунд — дизайнер дивиться «зараз».
NOW_S = 90
#: Старші звіти забуваються: «нещодавно» — до 30 хвилин.
RECENT_S = 30 * 60
#: Скільки вкладок памʼятаємо; найдавніша випадає першою.
MAX_TABS = 20
TAB_RE = re.compile(r'[A-Za-z0-9_-]{8,64}')
#: id задачі, ітерації, сторінки: той самий алфавіт, що імена тек і id сторінок (`[\w-]`), з межею довжини.
ID_RE = re.compile(r'[\w-]{1,128}')
FIELDS = ('tab', 'space', 'task', 'it', 'page', 'mode', 'visible')


class BadView(ValueError):
    """Звіт не пройшов перевірку; `str(e)` — назва поля."""


def clean(body):
    """Перевірений звіт `{tab, space, task, it, page, mode, visible}`; інакше `BadView(<поле>)`. Зайві ключі відкидаються."""
    if not isinstance(body, dict):
        raise BadView('body')
    tab = body.get('tab')
    if not isinstance(tab, str) or not TAB_RE.fullmatch(tab):
        raise BadView('tab')
    out = {'tab': tab}
    space = body.get('space')
    if space is not None and (not isinstance(space, str) or not spaces.SPACE_ID_RE.fullmatch(space)):
        raise BadView('space')
    out['space'] = space
    for k in ('task', 'it', 'page'):
        v = body.get(k)
        if v is not None and (not isinstance(v, str) or not ID_RE.fullmatch(v)):
            raise BadView(k)
        out[k] = v
    if body.get('mode') not in MODES:
        raise BadView('mode')
    out['mode'] = body['mode']
    if not isinstance(body.get('visible'), bool):
        raise BadView('visible')
    out['visible'] = body['visible']
    return out


class ViewStore:
    """Останній звіт кожної вкладки в памʼяті. `clock` — монотонний годинник (шов тестів)."""

    def __init__(self, clock=time.monotonic):
        self._clock = clock
        self._lock = threading.Lock()
        self._tabs = {}          # tab → (коли, звіт); порядок вставки = від найдавнішого до найсвіжішого

    def record(self, rep):
        """Запамʼятати перевірений звіт (`clean`); старші за `RECENT_S` і понад `MAX_TABS` випадають."""
        now = self._clock()
        with self._lock:
            self._tabs.pop(rep['tab'], None)
            self._tabs[rep['tab']] = (now, dict(rep))
            for tab in [t for t, (at, _r) in self._tabs.items() if now - at > RECENT_S]:
                del self._tabs[tab]
            while len(self._tabs) > MAX_TABS:
                del self._tabs[next(iter(self._tabs))]

    def latest(self):
        """`(звіт, вік_с, зараз)` найсвіжішого звіту не старшого за `RECENT_S`; нема — `None`. `зараз` — видима вкладка зі звітом
        ≤ `NOW_S`; така вкладка перемагає свіжіший звіт прихованої (дизайнер дивиться саме на неї)."""
        t = self._clock()
        with self._lock:
            items = [(t - at, rep) for at, rep in self._tabs.values() if t - at <= RECENT_S]
        if not items:
            return None
        live = [(age, rep) for age, rep in items if rep['visible'] and age <= NOW_S]
        age, rep = min(live or items, key=lambda x: x[0])
        return dict(rep), age, bool(live)
