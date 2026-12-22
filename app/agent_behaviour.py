"""«Хуки» і «Скіли» простору в режимі агента (спека A3a): значення, які дизайнер обрав, їх перевірка й рядок скілів для тексту режиму. Що є на машині,
читає `agent_discover`. stdlib; нічого не знає про конкретні хуки чи скіли."""
import re

import agent_policy

HOOKS = ('off', 'all')
HOOKS_DEFAULT = 'off'
NAME_MAX = 80
SKILLS_ON_MAX = 100          # скільки скілів можна ввімкнути в одному просторі
LINE_NAMES_MAX = 30          # скільки імен іде в рядок ходу
LINE_CHARS_MAX = 300         # те саме число, що `agent_batch.SKILLS_LINE_MAX`: довший рядок `build_prompt` обрізав би посеред імені (тест звіряє числа)
LINE_HEAD = 'Use these skills for this work: '
NAME_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._:-]{0,%d}' % (NAME_MAX - 1))


def valid_name(n):
    return isinstance(n, str) and NAME_RE.fullmatch(n) is not None


def norm_hooks(v):
    """Збережене значення `agentHooks`: `off | all`; будь-що інше читається як типове (`off`)."""
    return v if v in HOOKS else HOOKS_DEFAULT


def norm_skills(v):
    """Збережений `agentSkills`: не список — `[]`; у списку лишаються лише дійсні імена, без повторів, не більше `SKILLS_ON_MAX`, і лише НАЙДОВШИЙ ПОЧАТОК,
    чий рядок ходу вміщує всі імена цілими (той самий `skills_line`, що йде в промпт): екран завжди показує рівно те, що почує агент, а ручна правка реєстру не
    заганяє дизайнера в пастку (з будь-якого списку, що вміщується, прибрати скіл — теж вміщується)."""
    out = []
    for n in v if isinstance(v, list) else []:
        if valid_name(n) and n not in out:
            out.append(n)
        if len(out) >= SKILLS_ON_MAX:                  # захист від величезного списку; справжню межу ставить рядок нижче
            break
    while out and skills_line(out) != LINE_HEAD + ', '.join(out) + '.':
        out.pop()
    return out


def check_hooks(v):
    """Значення з запиту: рівно `off | all`, інакше `ValueError('bad-hooks')`."""
    if v not in HOOKS:
        raise ValueError('bad-hooks')
    return v


def check_skills(v):
    """Список з запиту: список дійсних імен (не більше `SKILLS_ON_MAX`), інакше `ValueError('bad-skill')`. Повтори мовчки зникають. Список, чий рядок ходу
    (`skills_line`, той самий, що йде в промпт) не вмістить усі імена цілими, — `ValueError('skills-full')`: дизайнерові не обіцяють скіл, якого агент не почує."""
    if not isinstance(v, list) or len(v) > SKILLS_ON_MAX or not all(valid_name(n) for n in v):
        raise ValueError('bad-skill')
    out = []
    for n in v:
        if n not in out:
            out.append(n)
    if out and skills_line(out) != LINE_HEAD + ', '.join(out) + '.':
        raise ValueError('skills-full')
    return out


def skills_line(names):
    """Рядок, що стоїть першим блоком КОЖНОГО ходу (спека A3a): «Use these skills for this work: X, Y.». Імена чистяться як тексти пінів (без `Cc`/`Cf`,
    в один рядок) й мусять бути дійсними; не більше `LINE_NAMES_MAX` імен і не довше `LINE_CHARS_MAX` знаків: ім'я, що вже не вміщується, і всі
    після нього в рядок не йдуть (обрізаного імені не буває). Нема жодного — порожній рядок."""
    out = []
    for n in names if isinstance(names, (list, tuple)) else []:
        c = ' '.join(agent_policy.clean_text(n, NAME_MAX).split()) if isinstance(n, str) else ''
        if not NAME_RE.fullmatch(c) or c in out:
            continue
        if len(out) >= LINE_NAMES_MAX or len(LINE_HEAD + ', '.join(out + [c]) + '.') > LINE_CHARS_MAX:
            break
        out.append(c)
    return (LINE_HEAD + ', '.join(out) + '.') if out else ''
