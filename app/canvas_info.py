"""Де працює канвас (план Б підключення агентів): `<DEAI_HOME>/canvas.json` = `{"port", "pid", "version"}`.

Канвас пише файл на старті (`serve_main`), сервер MCP (`bin/deai-mcp.py`) читає порт на кожен виклик: `DEAI_PORT` > файл із живим
`pid` > 8765. Файл не прибирається на виході: мертвий `pid` і так означає «не вірити».
"""
import json
import os

import isolation
from atomic_io import atomic_write_json

FILE = 'canvas.json'
DEFAULT_PORT = 8765


def write(home, port, version, pid=None):
    """Записати порт цього канваса атомарно (0600). Не можна писати (ізольований прогін на справжньому домі) чи не вийшло — `False`."""
    if not isolation.writes_allowed(home):
        return False
    try:
        os.makedirs(home, mode=0o700, exist_ok=True)
        path = os.path.join(home, FILE)
        atomic_write_json(path, {'port': int(port), 'pid': int(pid or os.getpid()), 'version': str(version)})
        os.chmod(path, 0o600)
        return True
    except OSError:
        return False


def _alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except (OSError, OverflowError, ValueError):          # pid поза межами C — не живий процес
        return False
    return True


def _good_port(v):
    return isinstance(v, int) and not isinstance(v, bool) and 0 < v < 65536


def home(env=None):
    """Дім Deai — той самий, що `spaces.home()` (`DEAI_HOME` з `~`), без імпорту `spaces`: сервер MCP лишається легким."""
    env = os.environ if env is None else env
    return os.path.expanduser(env.get('DEAI_HOME') or '~/.deai')


def port(home, env=None):
    """Порт канваса: `DEAI_PORT` (число) > `canvas.json` із живим `pid` > `DEFAULT_PORT`."""
    env = os.environ if env is None else env
    v = env.get('DEAI_PORT', '')
    if v.isdigit() and _good_port(int(v)):
        return int(v)
    try:
        with open(os.path.join(home, FILE), encoding='utf-8') as fh:
            d = json.load(fh)
    except (OSError, ValueError, RecursionError):
        return DEFAULT_PORT
    if isinstance(d, dict) and _good_port(d.get('port')) and isinstance(d.get('pid'), int) and d['pid'] > 0 and _alive(d['pid']):
        return d['port']
    return DEFAULT_PORT
