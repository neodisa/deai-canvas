"""Журнал подій чату (спека A5): нормалізовані події UI на диск, щоб історія пережила рестарт канваса й не залежала від транскриптів `claude`. stdlib.

Файл `<DEAI_HOME>/agent/journal-<чат>.jsonl`: по рядку JSON на подію. Пишуться лише події, з яких UI відновлює розмову (`KEPT`); стани, картки
дозволів, службові `history`/`closed` — ні (вони живі лише поки живий процес). Не більше `CAP` байт на чат: понад ліміт найстаріші рядки
відкидаються. Історія береться ТІЛЬКИ звідси: транскрипти `claude` (`~/.claude`) канвас не читає й не видаляє. У журналі розмова з агентом, шляхи й
тексти пінів, тож файл `0600` у теці `0700` (`umask` цього не послаблює; права виставляються й на вже існуючому файлі, символічні посилання не
розкриваються). Одна подія більша за 3/4 ліміту недосяжна: тіло запиту обмежене 64 КіБ; ущільнення спорожнило б такий журнал.
"""
import json
import os
import threading

import agent_store

CAP = 5 * 1024 * 1024
#: Події, що йдуть у журнал.
KEPT = frozenset({'user', 'turn', 'text', 'thought', 'tool', 'plan', 'usage', 'config', 'error', 'silent', 'compacted', 'picture'})
#: Службові поля кільця: у журнал не йдуть (на відтворенні кільце видасть свої).
DROP = ('seq', 'chat', 'replay')


class Journal:
    def __init__(self, home, cap=CAP):
        self.dir, self.cap = os.path.join(home, 'agent'), cap
        self._lock = threading.Lock()

    def path(self, chat):
        if not (isinstance(chat, str) and agent_store.CHAT_ID_RE.fullmatch(chat)):
            raise ValueError('bad-chat')              # id чату стає частиною імені файла: рівно той вигляд, що дає `ChatIndex.create` (жодних `/` і `..`)
        return os.path.join(self.dir, f'journal-{chat}.jsonl')

    def _open_private(self, p):
        """Файл журналу для дописування: створюється `0600`, тека — `0700` (вона могла вже існувати вільнішою)."""
        os.makedirs(self.dir, mode=0o700, exist_ok=True)
        os.chmod(self.dir, 0o700)
        fd = os.open(p, os.O_RDWR | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        try:
            os.fchmod(fd, 0o600)                     # файл міг уже існувати вільнішим: права `os.open` діють лише на створення
        except OSError:
            os.close(fd)
            raise
        return fd

    def append(self, chat, ev):
        """Дописати подію (лише `KEPT`). Збій диска не валить чат."""
        if ev.get('type') not in KEPT or ev.get('replay'):
            return False
        try:
            line = json.dumps({k: v for k, v in ev.items() if k not in DROP}, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n'
        except (TypeError, ValueError):
            return False                             # одна погана подія не валить потік запису
        p = self.path(chat)
        with self._lock:
            try:
                fd = self._open_private(p)
                with os.fdopen(fd, 'ab') as f:
                    size = os.fstat(fd).st_size
                    if size:
                        os.lseek(fd, size - 1, os.SEEK_SET)
                        if os.read(fd, 1) != b'\n':
                            line = '\n' + line        # обрив запису (збій): початок наступної події не склеюється з уламком
                    f.write(line.encode('utf-8'))
                if os.path.getsize(p) > self.cap:
                    try:
                        self._compact(p)
                    except OSError:
                        pass                         # ущільнення не вдалось: журнал цілий, спробуємо наступного разу
            except OSError:
                return False
        return True

    def _compact(self, p):
        """Лишити найновіші рядки, що вміщуються в 3/4 ліміту (запас, щоб не перепаковувати кожен рядок)."""
        with open(p, 'rb') as f:
            lines = f.read().splitlines(keepends=True)
        keep, size = [], 0
        for ln in reversed(lines):
            if size + len(ln) > self.cap * 3 // 4:
                break
            keep.append(ln)
            size += len(ln)
        tmp = p + '.tmp'
        try:
            os.remove(tmp)                           # залишок збою: його права й вміст не наші
        except FileNotFoundError:
            pass
        tmp_fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        try:
            os.fchmod(tmp_fd, 0o600)
            with os.fdopen(tmp_fd, 'wb') as f:
                f.write(b''.join(reversed(keep)))
        except OSError:
            try:
                os.remove(tmp)
            except OSError:
                pass
            raise
        os.replace(tmp, p)

    def replay(self, chat):
        """Події чату від найстарішої; зіпсований рядок (обрив запису) пропускається."""
        out = []
        try:
            with open(self.path(chat), encoding='utf-8', errors='replace') as f:      # обрив посеред літери псує свій рядок, не весь журнал
                for ln in f:
                    try:
                        ev = json.loads(ln)
                    except ValueError:
                        continue
                    if isinstance(ev, dict) and ev.get('type') in KEPT:
                        out.append(ev)
        except OSError:
            pass
        return out

    def delete(self, chat):
        with self._lock:
            for p in (self.path(chat), self.path(chat) + '.tmp'):
                try:
                    os.remove(p)
                except OSError:
                    pass
