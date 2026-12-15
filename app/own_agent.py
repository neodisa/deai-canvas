"""Упізнавання власного агента канваса за процесом клієнта (спека A3a). Хук, який Claude Code запускає всередині агента канваса, звертається
до API канваса: запит із процесу, що є нащадком процесу `claude`, який канвас сам запустив, — запит власного агента, і діє на ЗАДАЧУ АГЕНТА, а не на
відкриту на екрані. Шлях: порт клієнта → pid (`lsof`) → ланцюжок батьків (`ps`) → процес `claude` зі списку живих. Лише macOS і Linux; на Windows упізнавання
вимкнено (`peer_pids` дає порожній список), і працює те, що було до нього. Кожен виклик обмежений `TIMEOUT_S`, кожен збій дає «не впізнано». stdlib."""
import os
import re
import subprocess
import sys

TIMEOUT_S = 4.0      # `lsof` на macOS зрідка завмирає майже на 3 с; хук автосинку чекає 5 с (`--max-time 5`), потім його зʼєднання вже нема
CHAIN_MAX = 64
LOOPBACK = frozenset({'127.0.0.1', '::1', '::ffff:127.0.0.1'})
# Фіксовані місця системних програм: пошуку за PATH немає (хуком у PATH може підкластися чужий `lsof`).
_BIN = {'lsof': ('/usr/sbin/lsof', '/usr/bin/lsof', '/sbin/lsof', '/bin/lsof'), 'ps': ('/bin/ps', '/usr/bin/ps')}
_NAME = re.compile(r'\[?([0-9A-Fa-f:.]+)\]?:(\d+)->\[?([0-9A-Fa-f:.]+)\]?:(\d+)')


def _run(argv):
    """Виведення команди; збій, відсутня програма чи вихід за `TIMEOUT_S` — порожній рядок. Ім'я `lsof`/`ps` замінюється на перший наявний файл зі `_BIN`, не з PATH; інше імʼя — порожній рядок."""
    path = next((c for c in _BIN.get(argv[0], ()) if os.path.isfile(c) and os.access(c, os.X_OK)), None) if argv else None
    if path is None:
        return ''
    try:
        return subprocess.run([path] + list(argv[1:]), capture_output=True, text=True, timeout=TIMEOUT_S).stdout or ''
    except (OSError, ValueError, subprocess.SubprocessError):
        return ''


def peer_pids(peer_port, server_port, run=_run, platform=None, addr='127.0.0.1'):
    """pid процесів, які тримають клієнтський кінець зʼєднання `127.0.0.1:peer_port -> server_port` (кінець самого канваса не береться); адреса клієнтського кінця має дорівнювати `addr`. Windows — `[]`."""
    if (platform or sys.platform).startswith('win') or not isinstance(peer_port, int) or not isinstance(server_port, int) or isinstance(peer_port, bool) or isinstance(server_port, bool):
        return []
    out = run(['lsof', '-nP', '-a', '-iTCP:%d' % peer_port, '-sTCP:ESTABLISHED', '-Fpn'])
    pids, cur = [], None
    for line in out.splitlines():
        if line[:1] == 'p' and line[1:].isdigit():
            cur = int(line[1:])
        elif line[:1] == 'n' and cur is not None:
            m = _NAME.fullmatch(line[1:])
            if m and m.group(1) == addr and m.group(3) in LOOPBACK and int(m.group(2)) == peer_port and int(m.group(4)) == server_port and cur not in pids:
                pids.append(cur)
    return pids


def parents(run=_run):
    """Таблиця процесів `{pid: ppid}` (`ps`); не вдалось — порожня."""
    table = {}
    for line in run(['ps', '-axo', 'pid=,ppid=']).splitlines():
        parts = line.split()
        if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
            table[int(parts[0])] = int(parts[1])
    return table


def ancestry(pid, table):
    """`[pid, батько, дід, …]` до кореня, без циклів, не довше `CHAIN_MAX`."""
    out = []
    while isinstance(pid, int) and pid > 1 and pid not in out and len(out) < CHAIN_MAX:
        out.append(pid)
        pid = table.get(pid)
    return out


def identify(peer, server_port, own, run=_run, platform=None):
    """Ключ власного агента (`own`: `{pid процесу claude: ключ}`), чий процес є предком клієнта цього зʼєднання (чи ним самим); інакше `None`.
    `own` має містити лише ЖИВІ процеси, які канвас сам запустив, і будуватися на кожен запит (мертвий pid ОС може віддати чужому процесу).
    Без живих процесів `claude` чи з не-локальним клієнтом — `None` БЕЗ жодного виклику `lsof`/`ps`; інакше не більше двох викликів на запит, кожен не довший за `TIMEOUT_S`."""
    try:
        if not own or not peer or str(peer[0]) not in LOOPBACK:
            return None
        pids = peer_pids(int(peer[1]), int(server_port), run, platform, addr=str(peer[0]))
        if not pids:
            return None
        table = parents(run)
        for pid in pids:
            for p in ancestry(pid, table):
                if p in own:
                    return own[p]
    except Exception:  # noqa: BLE001 — упізнавання лише уточнює запит: збій лишає поведінку «як досі»
        return None
    return None
