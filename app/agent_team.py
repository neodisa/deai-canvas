"""Копія командних коментарів на задачу для переліку карток. Перелік мережі не чекає: копія оновлюється у фоні й лише тоді, коли її питають (вікно
опитує перелік), по одному читанню на задачу; після збою наступна спроба чекає довше. stdlib."""
import threading
import time

TTL_S = 60
RETRY_MAX_S = 600
#: Стільки рядків і більше — сховище могло обрізати відповідь власною межею (типово 1000, нижче за нашу): відсутність у ній нічого не доводить.
STORE_ROWS = 1000
#: «Повторити» людини читає поза чергою, але не частіше ніж раз на стільки секунд.
AGAIN_S = 5


class Copies:
    def __init__(self, read, clock=time.monotonic):
        """`read(space, task)` → `(піни, чи повні)`, `'off'` чи `None` (не прочитано); ходить у мережу."""
        self._read, self._clock = read, clock
        self._lock = threading.Lock()
        self._rows = {}

    def _row(self, key):
        return self._rows.setdefault(key, {'pins': [], 'state': 'unchecked', 'read': None, 'due': None, 'fails': 0, 'busy': False, 'running': 0, 'asked': 0, 'got': 0, 'complete': False, 'again': None})

    def look(self, space, task):
        """Те, що є, без чекання → `(піни, стан, коли їх прочитано)`; стара копія — читання у фоні. `коли` — лише для `unavailable`."""
        with self._lock:
            row = self._row((space, task))
            start = not row['busy'] and (row['due'] is None or self._clock() >= row['due'])
            row['busy'] = row['busy'] or start
            out = row['pins'], row['state'], row['read'] if row['state'] == 'unavailable' else None
        if start:
            try:
                threading.Thread(target=self.read, args=(space, task), name='agent-team', daemon=True).start()
            except Exception:  # noqa: BLE001 — потоків нема: читання не почалось, тож і «читаємо» не буде
                with self._lock:
                    row['busy'] = row['running'] > 0
                    row['fails'] += 1
                    row['state'] = 'unavailable'
                    row['due'] = self._clock() + min(TTL_S * 2 ** row['fails'], RETRY_MAX_S)
                    out = row['pins'], row['state'], row['read']
        return out

    def whole(self, space, task):
        """`(піни, номер читання, коли прочитано)`, коли остання копія — повне вдале читання; інакше `None`: тоді відсутність коментаря ні про що
        не каже. Мережі не чіпає й читання не починає."""
        with self._lock:
            row = self._row((space, task))
            return (row['pins'], row['got'], row['read']) if row['state'] == 'ok' and row['complete'] else None

    def again(self, space, task):
        """«Повторити»: копія застаріла вже зараз, читання — у фоні → `True`, якщо читання йде. Мережі не чекає."""
        with self._lock:
            row = self._row((space, task))
            now = self._clock()
            if not row['busy'] and (row['again'] is None or now - row['again'] >= AGAIN_S):
                row['again'] = row['due'] = now
        self.look(space, task)
        return self.busy(space, task)

    def busy(self, space, task):
        with self._lock:
            return self._row((space, task))['busy']

    def read(self, space, task):
        """Свіже читання (кликати без замків): що повернуло джерело, те й лягає в копію — крім відповіді старішого читання, що скінчилось пізніше."""
        with self._lock:
            row = self._row((space, task))
            row['asked'] += 1
            ticket = row['asked']
            row['running'] += 1
            row['busy'] = True
        try:
            got = self._read(space, task)
        except Exception:  # noqa: BLE001 — чужий модуль: як і «не прочитано»
            got = None
        if got is not None and got != 'off':     # порожня відповідь (вийшли з облікового запису, не той канал) і повна по вінця — не доказ, що коментаря нема
            got = got[0], got[1] and 0 < len(got[0]) < STORE_ROWS
        with self._lock:
            row = self._row((space, task))
            row['running'] -= 1
            row['busy'] = row['running'] > 0
            if ticket < row['got']:
                return got
            row['got'] = ticket
            if got is None:
                row['state'], wait = 'unavailable', min(TTL_S * 2 ** (row['fails'] + 1), RETRY_MAX_S)
                row['fails'] += 1
            else:
                row['state'], row['pins'] = ('off', []) if got == 'off' else ('ok', got[0])
                row['complete'] = got != 'off' and got[1]
                row['read'], row['fails'], wait = int(time.time()), 0, TTL_S
            row['due'] = self._clock() + wait
        return got
