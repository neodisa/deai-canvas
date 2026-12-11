"""Журнал подій чату (спека A5): нормалізовані події UI на диск, щоб історія пережила рестарт канваса й не залежала від транскриптів `claude`. stdlib.

Файл `<DEAI_HOME>/agent/journal-<чат>.jsonl`: по рядку JSON на подію. Пишуться лише події, з яких UI відновлює розмову (`KEPT`); стани, картки
дозволів, службові `history`/`closed` — ні (вони живі лише поки живий процес). Не більше `CAP` байт на чат: понад ліміт найстаріші рядки
відкидаються. Історія береться ТІЛЬКИ звідси: транскрипти `claude` (`~/.claude`) канвас не читає й не видаляє. У журналі розмова з агентом, шляхи й
тексти пінів, тож файл `0600` у теці `0700` (`umask` цього не послаблює).
"""
import json
import os
import threading

import agent_store

CAP = 5 * 1024 * 1024
#: Події, що йдуть у журнал.
KEPT = frozenset({'user', 'turn', 'text', 'thought', 'tool', 'plan', 'usage', 'config', 'error', 'silent'})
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
        return os.open(p, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)

    def append(self, chat, ev):
        """Дописати подію (лише `KEPT`). Збій диска не валить чат."""
        if ev.get('type') not in KEPT or ev.get('replay'):
            return False
        line = json.dumps({k: v for k, v in ev.items() if k not in DROP}, ensure_ascii=False, separators=(',', ':')) + '\n'
        p = self.path(chat)
        with self._lock:
            try:
                with os.fdopen(self._open_private(p), 'a', encoding='utf-8') as f:
                    f.write(line)
                if os.path.getsize(p) > self.cap:
                    self._compact(p)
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
        with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'wb') as f:
            f.write(b''.join(reversed(keep)))
        os.replace(tmp, p)

    def replay(self, chat):
        """Події чату від найстарішої; зіпсований рядок (обрив запису) пропускається."""
        out = []
        try:
            with open(self.path(chat), encoding='utf-8') as f:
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
