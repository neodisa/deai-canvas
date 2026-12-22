"""Процес агента: чисте оточення, запуск у своїй групі, зупинка, прибирання фонових оболонок (спека A2). stdlib.

Оточення збирається з нуля, а не копіюється й чиститься: `ANTHROPIC_*` мовчки перемкнув би тарифікацію з підписки на ключ,
`CLAUDE_CODE_*` і `CLAUDE_*` чужого запуску ламали б нашу сесію. Один `CLAUDE_CODE_DISABLE_FILE_MENTIONS=1` ставимо самі.

Блокування: `interrupt()` робить знімок `ps` (обмежений його тайм-аутом), а `stop()` може чекати до `grace` + очікування після SIGKILL + `ps`
+ коротку паузу між двома проходами зачистки. Обидва викликає робочий потік runner, а не потік обробника подій.
"""
import os
import signal
import subprocess
import threading
import time

ENV_PASS = ('HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH', 'LANG', 'TMPDIR', 'LC_ALL')
PROXY_VARS = ('HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'ALL_PROXY', 'all_proxy',
              'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS')       # проксі та кореневі сертифікати корпоративного TLS-проксі (не секрети)
LOG_CAP = 1024 * 1024
SWEEP_PAUSE_S = 0.3
STOP_GRACE_S = 5.0
INTERRUPT_WAIT_S = 5.0


def build_env(environ, extra_path=()):
    """Оточення `claude`: дозволений перелік + проксі. `TMPDIR` іде як є. `extra_path` — каталоги (`claude`), що йдуть на початок
    `PATH` без повторів (npm-версія `claude` має `#!/usr/bin/env node`: node поруч із нею мусить знайтись)."""
    env = {k: environ[k] for k in ENV_PASS + PROXY_VARS if k in environ and environ[k] != ''}
    dirs = []
    for d in list(extra_path) + (env.get('PATH') or '').split(os.pathsep):
        if d and d not in dirs:
            dirs.append(d)
    if dirs:
        env['PATH'] = os.pathsep.join(dirs)
    env['CLAUDE_CODE_DISABLE_FILE_MENTIONS'] = '1'     # `@шлях` у тексті не чіпляє файл повз картку дозволу (`claude` 2.1.299+; старші змінної не знають)
    return env


class RotatingLog:
    """Файл журналу stderr агента: не більше `cap` байт, один обіг (`<файл>.1`). Текст запитів дизайнера сюди не пишемо ніколи."""

    def __init__(self, path, cap=LOG_CAP):
        self.path, self.cap = path, cap
        self._lock = threading.Lock()
        os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)

    def write(self, data):
        with self._lock:
            try:
                if os.path.exists(self.path) and os.path.getsize(self.path) + len(data) > self.cap:
                    os.replace(self.path, self.path + '.1')
                # 0o600: stderr `claude` може містити дані облікового запису
                with os.fdopen(os.open(self.path, os.O_APPEND | os.O_CREAT | os.O_WRONLY, 0o600), 'ab') as f:
                    f.write(data)
            except OSError:
                pass


def _close(stream):
    try:
        stream.close()
    except (OSError, ValueError):
        pass


def _drain(stream, log):
    try:
        for chunk in iter(lambda: stream.read1(4096) if hasattr(stream, 'read1') else stream.read(4096), b''):
            log.write(chunk)
    except (OSError, ValueError):
        pass
    finally:
        _close(stream)


def _ps():
    """`{pid: (ppid, lstart)}` усієї машини. `lstart` — час старту рядком: пара (pid, lstart) не збігається з перевживаним pid."""
    env = dict(os.environ, LC_ALL='C')
    try:
        out = subprocess.run(['ps', '-axo', 'pid=,ppid=,lstart='], capture_output=True, text=True, timeout=10, env=env).stdout
    except (OSError, subprocess.SubprocessError):
        return {}
    table = {}
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3 and parts[0].isdigit() and parts[1].isdigit():
            table[int(parts[0])] = (int(parts[1]), ' '.join(parts[2].split()))
    return table


def descendants(root_pid, table=None):
    """Нащадки `root_pid` (без нього): `{pid: lstart}`."""
    table = _ps() if table is None else table
    kids = {}
    for pid, (ppid, _l) in table.items():
        kids.setdefault(ppid, []).append(pid)
    out, todo = {}, [root_pid]
    while todo:
        for k in kids.get(todo.pop(), ()):
            if k not in out:
                out[k] = table[k][1]
                todo.append(k)
    return out


class Reaper:
    """Запамʼятовує нащадків `claude` і після зупинки гасить тих, що вціліли (фонові оболонки агента можуть пережити і зупинку)."""

    def __init__(self, ps=_ps):
        self._ps = ps
        self._seen = {}
        self._lock = threading.Lock()

    def remember(self, root_pid):
        found = descendants(root_pid, self._ps())
        with self._lock:
            self._seen.update(found)

    def reap(self, sig=signal.SIGTERM, keep=False):
        """Сигнал кожному запамʼятованому, чий pid досі живий із ТИМ САМИМ часом старту (свіжого знімка мертвого лідера не береться).
        Повертає список pid, яким сигнал пішов. `keep=True` лишає запамʼятоване для другого проходу (SIGKILL вцілілим).
        Коли `ps` не відповів (порожня таблиця), запамʼятоване не губиться."""
        with self._lock:
            seen = dict(self._seen)
            if not keep:
                self._seen = {}
        table = self._ps()
        if not table and seen:
            with self._lock:
                self._seen.update(seen)
            return []
        hit = []
        for pid, lstart in seen.items():
            row = table.get(pid)
            if row is not None and row[1] == lstart:
                try:
                    os.kill(pid, sig)
                    hit.append(pid)
                except (ProcessLookupError, PermissionError):
                    pass
        return hit


class Proc:
    """`claude` у своїй сесії/групі: stdin/stdout — канал stream-json, stderr — у `RotatingLog`."""

    def __init__(self, argv, env, cwd, log_path):
        self.log = RotatingLog(log_path)
        self.popen = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                      env=env, cwd=cwd, start_new_session=True)
        self.reaper = Reaper()
        threading.Thread(target=_drain, args=(self.popen.stderr, self.log), name='agent-stderr', daemon=True).start()

    @property
    def pid(self):
        return self.popen.pid

    def alive(self):
        return self.popen.poll() is None

    def interrupt(self, wait=INTERRUPT_WAIT_S, grace=STOP_GRACE_S):
        """Стоп ходу: SIGINT процесові `claude` (не групі: так перевірено в спайку 11.12). Коли він ще живий через `wait` с — звичайна
        зупинка (SIGTERM групі, SIGKILL після `grace`). Сам знімок `ps` блокує на його тайм-аут; чекає й добиває окремий потік.
        Для вже завершеного процесу нічого не робить: його pid міг дістатись чужому процесові (іншому `claude`)."""
        if self.popen.poll() is not None:
            return
        try:
            self.reaper.remember(self.pid)
        except Exception:  # noqa: BLE001
            pass
        try:
            os.kill(self.popen.pid, signal.SIGINT)
        except (ProcessLookupError, PermissionError):
            return
        threading.Thread(target=self._escalate, args=(wait, grace), name='agent-interrupt', daemon=True).start()

    def _escalate(self, wait, grace):
        deadline = time.monotonic() + wait
        while self.alive() and time.monotonic() < deadline:
            time.sleep(0.02)
        if self.alive():
            self.stop(grace)
        else:
            self._sweep()

    def stop(self, grace=STOP_GRACE_S):
        """Закрити stdin, SIGTERM групі, SIGKILL після `grace`; потім прибрати фонових нащадків (SIGTERM, а вцілілим SIGKILL).
        Блокує до `grace` + очікування після SIGKILL + `ps` + пауза зачистки. Для вже завершеного процесу не шле нічого його pid-у
        (pid міг дістатись чужому процесові) і не робить нового знімка: нащадків і членів групи мертвого лідера гасить лише зачистка
        за знімками, зробленими, поки він жив."""
        if self.popen.poll() is None:
            try:
                self.reaper.remember(self.pid)             # останній знімок — поки `claude` ще живий
            except Exception:  # noqa: BLE001
                pass
        # stdin закриваємо окремим потоком: процес, що не читає stdin, тримає запис на повній трубі (замок потоку), і `close()` чекав би
        # на нього вічно, так і не дійшовши до сигналів групі.
        threading.Thread(target=_close, args=(self.popen.stdin,), name='agent-stdin-close', daemon=True).start()
        self._killpg(signal.SIGTERM)
        deadline = time.monotonic() + grace
        while self.alive() and time.monotonic() < deadline:
            time.sleep(0.02)
        if self.alive():
            self._killpg(signal.SIGKILL)
            try:
                self.popen.wait(2)
            except subprocess.TimeoutExpired:
                pass
        self._sweep()
        # Закриття НЕ блокує: фоновий нащадок, що тримає кінець труби, лишив би `close()` чекати на замок читача, поки сам не завершиться.
        for stream in (self.popen.stdout, self.popen.stderr):
            threading.Thread(target=_close, args=(stream,), name='agent-pipe-close', daemon=True).start()

    def _sweep(self):
        """Два проходи за запамʼятованими (pid, lstart): SIGTERM, коротка пауза, SIGKILL тим, хто вцілів (ігнорує SIGTERM й тримає трубу)."""
        if self.reaper.reap(signal.SIGTERM, keep=True):
            time.sleep(SWEEP_PAUSE_S)
        self.reaper.reap(signal.SIGKILL)

    def _killpg(self, sig):
        if self.popen.poll() is not None:                  # лідер уже пожатий: pid/pgid міг дістатись чужій групі
            return
        try:
            os.killpg(self.popen.pid, sig)
        except (ProcessLookupError, PermissionError):
            pass
