"""Теки, з якими людина працювала в Claude Code (план D3): лише шляхи й дати, і лише на натискання «Знайти контекст».

Звідки. Документація Claude Code каже, що дані проєкту в `~/.claude.json` лежать під його шляхом (ключі обʼєкта `projects`), а
файли сесій — у `projects/<тека>/` під домівкою налаштувань, де `<тека>` — шлях, у якому все, крім букв і цифр, замінено на `-`.
`CLAUDE_CONFIG_DIR` переносить обидва. Форма `projects` — не обіцянка: коли вона зміниться, знайдеться нічого, без помилки й
без здогадів.

З `.claude.json` звідси виходять ЛИШЕ ключі `projects`: решта файла (обліковий запис, історія, сервери) не повертається, не
пишеться в журнал і не потрапляє в текст помилки. Файли сесій не відкриваються ніколи — читається тільки їхній час зміни.
"""
import datetime
import json
import os
import re
import stat
import time

import space_context as sc

CONFIG_MAX = 64 * 1024 * 1024
#: Довшу назву теки сесій Claude Code обрізає й дописує хеш: вгадувати його не беремось.
NAME_MAX = 200
SESSIONS_MAX = 2000      # файлів однієї теки


def _config_dir():
    return os.environ.get('CLAUDE_CONFIG_DIR') or ''


def config_path(home):
    return os.path.join(_config_dir() or home, '.claude.json')


def sessions_dir(home):
    return os.path.join(_config_dir() or os.path.join(home, '.claude'), 'projects')


def project_paths(home):
    """Ключі `projects` із `.claude.json` — абсолютні придатні шляхи. Нема файла, не та форма, завеликий — `[]`."""
    path = config_path(home)
    try:
        st = os.stat(path)
        if not stat.S_ISREG(st.st_mode) or st.st_size > CONFIG_MAX:
            return []
        with open(path, 'rb') as f:
            doc = json.loads(f.read(CONFIG_MAX))
        projects = doc['projects']
        keys = list(projects) if isinstance(projects, dict) else []
    except (OSError, ValueError, KeyError, TypeError, RecursionError):
        return []
    return [p for p in keys if sc.path_ok(p)]


def dir_name(path):
    """Назва теки сесій проєкту за правилом документації (ще не обрізана)."""
    return re.sub(r'[^A-Za-z0-9]', '-', path)


def _newest(folder):
    """Час зміни найсвіжішого файла сесії чи `None`. Лише `stat`: вміст не читається."""
    best = None
    try:
        with os.scandir(folder) as it:
            for i, e in enumerate(it):
                if i >= SESSIONS_MAX:
                    break
                if not e.name.endswith('.jsonl'):
                    continue
                st = e.stat(follow_symlinks=False)
                if stat.S_ISREG(st.st_mode) and (best is None or st.st_mtime > best):
                    best = st.st_mtime
    except OSError:
        return best
    return best


def used_days(paths, sessions):
    """`{шлях: скільки календарних днів тому в ньому працювали | None}`. Два шляхи з однією назвою теки чи задовгий шлях — `None`:
    чия це дата, не відомо."""
    names = [dir_name(p) for p in paths]
    today = datetime.date.today()
    out = {}
    for path, name in zip(paths, names):
        when = None if len(name) > NAME_MAX or names.count(name) > 1 else _newest(os.path.join(sessions, name))
        if when is not None and when > time.time() + 86400:
            when = None                      # час із майбутнього — не «щойно працювали», а невідомо
        out[path] = None if when is None else max(0, (today - datetime.date.fromtimestamp(when)).days)
    return out
