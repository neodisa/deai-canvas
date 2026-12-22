"""Що є на машині для розділу «Режим агента» (спека A3a): хуки з налаштувань Claude Code, плагіни з хуками й скіли. Лише ЧИТАННЯ: Deai ці файли
ніколи не пише. Кожне читання обмежене (розмір файла, кількість записів, довжина рядків). stdlib; нічого не знає про конкретні хуки чи скіли:
«Канвас» ставиться за звертанням до API цього канваса, а не за іменем."""
import itertools
import json
import os
import re
import shlex

import agent_policy
from agent_behaviour import valid_name

FILE_MAX = 256 * 1024        # JSON налаштувань, hooks.json, installed_plugins.json
HEAD_MAX = 8 * 1024          # скільки читається з початку SKILL.md (шапка з name і description)
SKILL_FILE_MAX = 10 * 1024 * 1024   # SKILL.md більший за це не читається зовсім (це не скіл, а сміття)
SCRIPT_MAX = 64 * 1024       # скрипт хука, який перевіряється на звертання до канваса
SCAN_MAX = 2000             # скільки записів теки переглядається до обмеження кількості (скілів чи версій плагіна): величезна тека не тримає запит
HOOKS_MAX = 200
PLUGINS_MAX = 100
SKILLS_FOUND_MAX = 600
SKILLS_READ_MAX = 2000       # скільки тек скілів відкриває ОДИН пошук разом по всіх коренях: повтори й теки без назви в `SKILLS_FOUND_MAX` не рахуються, а читання їх — так
CMD_MAX = 400
FIELD_MAX = 120
DESC_MAX = 300
EVENT_MAX = 40
SCRIPT_EXT = ('.py', '.sh', '.bash', '.zsh', '.js', '.mjs', '.cjs', '.ts', '.rb', '.pl', '.ps1')
#: Адреси цього канваса, які викликають хуки (сервер `serve.py` відповідає на кожну; тест `test_agent_discover` це перевіряє).
CANVAS_PATHS = ('/api/autosync', '/api/agent-state/', '/api/claude-status')
PLUGIN_ID_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._@-]{0,119}')
PART_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._-]{0,79}')


def _one(v, n):
    """Рядок з файла налаштувань: без керівних і форматних знаків, в один рядок, не довше `n`."""
    if not isinstance(v, str):
        return ''
    s = ' '.join(agent_policy.clean_text(v, 4000).split())
    return s if len(s) <= n else s[:n - 1] + '…'


def _regular(path, cap):
    """Розмір звичайного файла (не каналу й не пристрою) в межах `cap`, інакше `None`."""
    try:
        if not os.path.isfile(path):
            return None
        size = os.path.getsize(path)
    except OSError:
        return None
    return size if size <= cap else None


def _read_json(path, cap=FILE_MAX):
    if _regular(path, cap) is None:
        return None
    try:
        with open(path, 'rb') as f:
            raw = f.read(cap + 1)
        v = json.loads(raw.decode('utf-8'))
    except Exception:  # noqa: BLE001 — і `RecursionError` глибоко вкладеного JSON: один зіпсований файл не валить решту
        return None
    return v


def _read_head(path, n):
    if _regular(path, max(n, SKILL_FILE_MAX)) is None:
        return ''
    try:
        with open(path, 'rb') as f:
            return f.read(n).decode('utf-8', 'replace')
    except OSError:
        return ''


def _mentions(text, port):
    if any(p in text for p in CANVAS_PATHS):
        return True
    return isinstance(port, int) and re.search(r'(?:localhost|127\.0\.0\.1|\[::1\]):%d(?!\d)' % port, text) is not None


def _script_paths(text, home, subs):
    try:
        toks = shlex.split(text)
    except ValueError:
        toks = text.split()
    out = []
    for tok in toks[:16]:
        t = tok
        for k, v in {'HOME': home, **subs}.items():
            t = t.replace('${%s}' % k, v).replace('$%s' % k, v)
        if t.startswith('~/'):
            t = home + t[1:]
        if os.path.isabs(t) and t.lower().endswith(SCRIPT_EXT):
            out.append(t)
    return out


def reaches_canvas(command, port, home='', subs=None):
    """Хук «звертається до канваса»: його команда (чи скрипт, який вона називає, не більший за `SCRIPT_MAX`) містить адресу API цього канваса —
    `localhost`/`127.0.0.1` з портом канваса або шлях з `CANVAS_PATHS`. Скрипт читається, лише коли він (після `realpath`) лежить у домівці дизайнера чи в теці
    простору: чужі скрипти не відкриваються. Ніякого імені хука чи команди тут нема: ознака загальна."""
    if not isinstance(command, str) or not command:
        return False
    text = command[:4000]
    if _mentions(text, port):
        return True
    roots = [r for r in (home, (subs or {}).get('CLAUDE_PROJECT_DIR')) if isinstance(r, str) and r]
    for p in _script_paths(text, home, subs or {})[:3]:
        if any(_inside(p, r) for r in roots) and _regular(p, SCRIPT_MAX) is not None and _mentions(_read_head(p, SCRIPT_MAX), port):
            return True
    return False


def _hooks_of(settings, source, out, canvas=None):
    """Хуки з об'єкта налаштувань (`{"hooks": {Подія: [{matcher, hooks: [{type, command}]}]}}`) → рядки `out`; `canvas(command)` — ознака «Канвас»."""
    block = settings.get('hooks') if isinstance(settings, dict) else None
    if not isinstance(block, dict):
        return
    for event, groups in block.items():
        ev = _one(event, EVENT_MAX)
        if not ev or not isinstance(groups, list):
            continue
        for g in groups:
            hs = g.get('hooks') if isinstance(g, dict) else None
            if not isinstance(hs, list):
                continue
            for h in hs:
                if len(out) >= HOOKS_MAX:
                    return
                if not isinstance(h, dict):
                    continue
                kind = _one(h.get('type'), 16) or 'command'
                cmd = _one(h.get('command'), CMD_MAX) if kind == 'command' else '[' + kind + ']'
                if cmd:
                    out.append({'source': source, 'event': ev, 'matcher': _one(g.get('matcher'), FIELD_MAX), 'command': cmd,
                                'canvas': bool(kind == 'command' and canvas and canvas(h.get('command')))})


def _events_of(settings):
    block = settings.get('hooks') if isinstance(settings, dict) else None
    if not isinstance(block, dict):
        return []
    found = set()
    for event, groups in block.items():
        ev = _one(event, EVENT_MAX)
        if ev and isinstance(groups, list) and any(isinstance(g, dict) and isinstance(g.get('hooks'), list) and g['hooks'] for g in groups):
            found.add(ev)
    return sorted(found)


def _inside(path, root):
    try:
        p, r = os.path.realpath(path), os.path.realpath(root)
    except (OSError, ValueError):
        return False
    return p == r or p.startswith(r + os.sep)


def _settings_files(home, space_path):
    """`[(джерело, шлях)]` у порядку Claude Code: ваші налаштування, потім проєкт і локальні налаштування ПРОСТОРУ. Файл-посилання, що виходить за межі простору, читається так само, як його читає Claude Code: список показує те, що справді запуститься."""
    out = [('user', os.path.join(home, '.claude', 'settings.json'))]
    if isinstance(space_path, str) and os.path.isabs(space_path):
        out += [('project', os.path.join(space_path, '.claude', 'settings.json')), ('local', os.path.join(space_path, '.claude', 'settings.local.json'))]
    return out


def compaction_off(home, space_path):
    """Чи вимикають налаштування дизайнера автостиснення: останнє булеве `autoCompactEnabled` у порядку Claude Code (ваші, проєкт, локальні) дорівнює
    `False`, або котрийсь із файлів задає `env.DISABLE_AUTO_COMPACT`. Deai ці файли лише читає."""
    said = None
    for _source, path in _settings_files(home, space_path):
        s = _read_json(path)
        if not isinstance(s, dict):
            continue
        env = s.get('env')
        if isinstance(env, dict) and env.get('DISABLE_AUTO_COMPACT') in ('1', 'true'):
            return True
        if isinstance(s.get('autoCompactEnabled'), bool):
            said = s['autoCompactEnabled']
    return said is False


def _install_path(home, pid, inst):
    """Тека встановленого плагіна: з `installed_plugins.json`, інакше з кешу `plugins/cache/<маркетплейс>/<плагін>/<версія>`. Лише всередині `plugins/`."""
    pdir = os.path.join(home, '.claude', 'plugins')
    entries = inst.get('plugins', {}).get(pid) if isinstance(inst, dict) and isinstance(inst.get('plugins'), dict) else None
    for e in entries[:8] if isinstance(entries, list) else []:
        p = e.get('installPath') if isinstance(e, dict) else None
        if isinstance(p, str) and os.path.isabs(p) and os.path.isdir(p) and _inside(p, pdir):
            return os.path.realpath(p)
    name, _, market = pid.partition('@')
    if not (PART_RE.fullmatch(name) and PART_RE.fullmatch(market)):
        return None
    base = os.path.join(pdir, 'cache', market, name)
    try:
        with os.scandir(base) as it:
            subs = [e for e in itertools.islice(it, SCAN_MAX) if _is_dir(e)]
        subs.sort(key=lambda e: (_mtime(e), e.name))
    except OSError:
        return None
    return os.path.realpath(subs[-1].path) if subs and _inside(subs[-1].path, pdir) else None


def enabled_plugins(home, space_path):
    """Увімкнені й встановлені плагіни: `[{id, name, path}]` (`enabledPlugins` ваших, проєктних і локальних налаштувань; пізніше слово — сильніше)."""
    inst = _read_json(os.path.join(home, '.claude', 'plugins', 'installed_plugins.json'))      # один раз на пошук, а не на кожен плагін
    state = {}
    for _src, p in _settings_files(home, space_path):
        d = _read_json(p)
        ep = d.get('enabledPlugins') if isinstance(d, dict) else None
        for k, v in (ep.items() if isinstance(ep, dict) else []):
            if isinstance(k, str) and PLUGIN_ID_RE.fullmatch(k):
                state[k] = v is True
    out = []
    for pid in sorted(k for k, v in state.items() if v)[:PLUGINS_MAX]:
        try:
            path = _install_path(home, pid, inst)
            if path is None:
                continue
            man = _read_json(os.path.join(path, '.claude-plugin', 'plugin.json'))
            name = man.get('name') if isinstance(man, dict) else None
            name = name if isinstance(name, str) and PART_RE.fullmatch(name) else pid.partition('@')[0]
            if PART_RE.fullmatch(name):
                out.append({'id': pid, 'name': name, 'path': path})
        except Exception:  # noqa: BLE001 — один зіпсований плагін пропускається, решта лишається в списку
            continue
    return out


def _plugin_hook_sources(path):
    """Об'єкти з хуками плагіна: `hooks/hooks.json` і `hooks` у маніфесті (вбудований обʼєкт чи відносний шлях усередині плагіна)."""
    out = []
    d = _read_json(os.path.join(path, 'hooks', 'hooks.json'))
    if d is not None:
        out.append(d)
    man = _read_json(os.path.join(path, '.claude-plugin', 'plugin.json'))
    h = man.get('hooks') if isinstance(man, dict) else None
    if isinstance(h, dict):
        out.append({'hooks': h})
    elif isinstance(h, str) and h:
        p = os.path.join(path, h)
        if _inside(p, path):
            d2 = _read_json(p)
            if d2 is not None:
                out.append(d2)
    return out


def _frontmatter(text):
    """Шапка `---` у `SKILL.md`: прості `ключ: значення` і блоки `>` / `|`. Складніший YAML читається як порожній."""
    lines = text.split('\n')
    if not lines or lines[0].strip() != '---':
        return {}
    out, i = {}, 1
    while i < len(lines) and lines[i].strip() != '---':
        m = re.match(r'([A-Za-z_-]+):[ \t]*(.*)$', lines[i])
        if m:
            key, val = m.group(1), m.group(2).strip()
            if val in ('>', '>-', '>+', '|', '|-', '|+'):
                j, parts = i + 1, []
                while j < len(lines) and lines[j].strip() != '---' and (lines[j].startswith((' ', '\t')) or not lines[j].strip()):
                    parts.append(lines[j].strip())
                    j += 1
                val, i = ' '.join(p for p in parts if p), j - 1
            elif len(val) >= 2 and val[0] == val[-1] and val[0] in '"\'':
                val = val[1:-1]
            out.setdefault(key, val)
        i += 1
    return out


def _is_dir(e):
    try:
        return e.is_dir()
    except OSError:
        return False


def _mtime(e):
    try:
        return e.stat().st_mtime
    except OSError:
        return 0.0


def _skill_of(e, prefix, source, seen):
    """Скіл з однієї теки (`SKILL.md` у межах `SKILL_FILE_MAX`; назва з шапки чи з теки) або `None`."""
    md = os.path.join(e.path, 'SKILL.md')
    if _regular(md, SKILL_FILE_MAX) is None:
        return None
    fm = _frontmatter(_read_head(md, HEAD_MAX))
    local = fm.get('name') if valid_name(fm.get('name')) else e.name
    name = prefix + local
    if valid_name(name) and name not in seen:
        return {'name': name, 'source': source, 'desc': _one(fm.get('description'), DESC_MAX)}
    return None


def _skills_in(root, prefix, source, out, seen, budget):
    if budget[0] <= 0:
        return
    try:
        with os.scandir(root) as it:
            entries = sorted((e for e in itertools.islice(it, SCAN_MAX) if _is_dir(e)), key=lambda e: e.name)
    except OSError:
        return
    for e in entries:
        if len(out) >= SKILLS_FOUND_MAX or budget[0] <= 0:
            return
        budget[0] -= 1
        try:
            item = _skill_of(e, prefix, source, seen)
        except Exception:  # noqa: BLE001 — одна зіпсована тека скіла пропускається, решта лишається в списку
            continue
        if item:
            seen.add(item['name'])
            out.append(item)


def found_skills(home, space_path, plugins=None):
    """Скіли, які Claude Code завантажив би для цього дизайнера: ваші (`~/.claude/skills`) і скіли увімкнених плагінів (`<плагін>:<скіл>`)."""
    out, seen, budget = [], set(), [SKILLS_READ_MAX]
    _skills_in(os.path.join(home, '.claude', 'skills'), '', 'user', out, seen, budget)
    for p in enabled_plugins(home, space_path) if plugins is None else plugins:
        _skills_in(os.path.join(p['path'], 'skills'), p['name'] + ':', 'plugin:' + p['name'], out, seen, budget)
    return out


def discover(home, space_path, port):
    """Усе, що знайдено на машині, для розділу «Режим агента»: `{hooks: [{source, event, matcher, command, canvas}], plugins: [{id, events}],
    skills: [{name, source, desc}]}`. Лише читання; збій одного файла лишає решту."""
    subs = {'CLAUDE_PROJECT_DIR': space_path} if isinstance(space_path, str) else {}
    canvas = lambda cmd: reaches_canvas(cmd, port, home=home, subs=subs)  # noqa: E731
    hooks = []
    for source, path in _settings_files(home, space_path):
        try:
            _hooks_of(_read_json(path), source, hooks, canvas)
        except Exception:  # noqa: BLE001 — збій одного файла налаштувань лишає хуки решти
            continue
    plugins = enabled_plugins(home, space_path)
    withhooks = []
    for p in plugins:
        try:
            events = sorted({e for d in _plugin_hook_sources(p['path']) for e in _events_of(d)})
        except Exception:  # noqa: BLE001 — збій читання хуків одного плагіна лишає решту плагінів
            continue
        if events:
            withhooks.append({'id': p['id'], 'events': events})
    return {'hooks': hooks, 'plugins': withhooks, 'skills': found_skills(home, space_path, plugins)}
