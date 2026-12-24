"""Реєстр очікувань мосту дозволів (спека A3): запит від `bin/deai-permission-mcp.py` стає карткою, а потік маршруту чекає відповіді людини.

Тут лише очікування й секрет; що показати людині й що дозволити без неї, вирішує `agent_policy`, а події й стан чату веде `agent_runner`.
Сам маршрут HTTP (`POST /api/agent/bridge`) належить плану A2: він кличе `Chat.bridge_ask`. Реєстр може лише СТВОРИТИ запит і дочекатись відповіді;
відповісти на нього ззовні мосту не можна, тож агент не схвалить власний запит через цей маршрут. stdlib.
"""
import hmac
import itertools
import secrets
import threading


class BadSecret(Exception):
    """Невірний чи відсутній секрет мосту (маршрут відповідає 403 `bridge-secret`)."""


class Waiting:
    """Один відкритий запит: потік маршруту чекає `wait()`, відповідь дає `Waits.answer`."""

    def __init__(self, key, kind, meta):
        self.key, self.kind, self.meta = key, kind, meta
        self._event = threading.Event()
        self.body = None

    def wait(self, timeout=None):
        """Тіло відповіді мосту; без власного тайм-ауту (запит чекає, доки людина не відповість). `None` — тайм-аут виклику (лише в тестах)."""
        return self.body if self._event.wait(timeout) else None


#: Один лічильник на весь запуск канваса: `r1` однієї розмови не буває `r1` іншої, тож відповідь не на ту розмову — «нема такого запиту», а не чужа команда.
_IDS = itertools.count(1)


class Waits:
    def __init__(self):
        self._lock = threading.Lock()
        self._open = {}
        self._ids = _IDS
        self._closed = False

    def open(self, kind, meta, closed_body):
        """Створити запит. Реєстр уже закрито (чат закрито) — `Waiting` із готовою відповіддю `closed_body`, нікого не чекаємо."""
        with self._lock:
            w = Waiting(f'r{next(self._ids)}', kind, meta)
            if self._closed:
                w.body = closed_body
                w._event.set()
                return w
            self._open[w.key] = w
        return w

    def get(self, key, kind=None):
        with self._lock:
            w = self._open.get(key)
        return w if w is not None and (kind is None or w.kind == kind) else None

    def answer(self, key, body):
        """Дати відповідь і прибрати запит. `False`, коли такого запиту нема (уже відповіли чи скасовано)."""
        with self._lock:
            w = self._open.pop(key, None)
        if w is None:
            return False
        w.body = body
        w._event.set()
        return True

    def cancel_all(self, body, close=False):
        """Відповісти на ВСІ відкриті запити (скасування: «Зупинено дизайнером»). `close=True` ще й закриває реєстр для нових. → список запитів."""
        with self._lock:
            items, self._open = list(self._open.values()), {}
            if close:
                self._closed = True
        for w in items:
            w.body = body
            w._event.set()
        return items

    def reopen(self):
        with self._lock:
            self._closed = False

    def pending(self):
        with self._lock:
            return list(self._open.values())


class Secret:
    """Секрет мосту: новий на кожен запуск процесу, порівняння сталого часу, після зупинки процесу не чинний."""

    def __init__(self):
        self._value = None
        self._lock = threading.Lock()

    def new(self):
        with self._lock:
            self._value = secrets.token_urlsafe(32)
            return self._value

    def revoke(self):
        with self._lock:
            self._value = None

    def check(self, given):
        with self._lock:
            want = self._value
        if want is None or not isinstance(given, str):
            return False
        return hmac.compare_digest(want.encode('utf-8'), given.encode('utf-8'))
