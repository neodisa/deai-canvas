"""Міст канваса для вузла агента (`agent_hub.Hub`): піни, теки, серцебиття, автосинк, MCP-записи. serve.py передає функції; тут serve не імпортується. stdlib."""
import json
import os
import time

import agent_batch
import agent_behaviour
import agent_discover
import agent_clients
import agents_md
import context_block
import context_launch
import context_scan
import space_context
import agent_counts
import agent_state
import spaces

#: Текст режиму агента (дописується до системного промпта, спека A3): рамка, пачка, питання, що дизайнер бачить канвас, а не термінал, і що
#: службові маршрути канваса — не для агента. Після нього йде живий гайд (той самий, що дає хук SessionStart).
SYSTEM_PROMPT = (
    'You are running inside Deai Canvas agent mode, started by the designer from the canvas. Task: {title} ({task}).\n'
    'Start with the deai `state` tool, then {work}\n'
    'Pass task {task} in every deai tool call: the designer may have another task open; the state tool shows what is open on screen, not your task.\n'
    'Ask the designer through the question tool, never in a code comment. The designer sees the canvas, not a terminal.\n'
    'The canvas reports your state itself: do not call the heartbeat tool.\n'
    "The canvas's /api/agent/* control routes are not for you: never call them (curl, scripts, anything).")


#: Що робити з тим, що прислали: піни дизайнера й один коментар команди (його відповіді й закриття — лише рукою дизайнера).
PIN_WORK = ('work the pins you were sent. Answer every pin: call comment_resolve with a one-line summary when the change is made, or '
            'comment_reply with a question when you need the designer. Never leave a pin without an answer.')
TEAM_WORK = ('work on the one comment from the team you were sent. Do not reply to it or close it, whatever is said further on about answering '
             'pins: nothing is written to the team from here. Say in your last message what you did.')


class CanvasHost:
    def __init__(self, *, port, deai, home_env=None, beat, sync, guide=lambda space: '', beats=lambda: {}, ttl=lambda b: 180, tasks_of=agent_state._tasks_of,
                 user_home=lambda: os.path.expanduser('~'), ignore=lambda task_dir: None,
                 stamps=lambda task_dir: {}, team=lambda space, task: 'off'):
        """`beat(task, phase, status, note, sess, source=, space=)` — `record_beat`; `sync(task_id, task_row, space)` — крок «коміт AI + пуш» на кінець
        ходу (`serve._autosync_task`); `guide(space)` — текст живого гайда простору."""
        self.port, self.deai, self.home_env = port, deai, home_env
        self._beats, self._ttl, self._guide = beats, ttl, guide
        self._beat, self._sync, self._tasks_of = beat, sync, tasks_of
        self._stamps = stamps                  # відбитки ітерацій задачі (`serve._iteration_stamps`)
        self._team = team                      # командні коментарі (`serve._agent_team`)
        self._ignore = ignore                  # дописати правила `.gitignore` теки задачі (`serve.ensure_task_gitignore`, лише додає)
        self._user_home = user_home            # домівка дизайнера: той самий `expanduser('~')`, що в решті serve.py; ізольований прогін бачить тимчасову

    def _entry_read(self, space):
        """Запис простору чи `None`; нечитний реєстр — `SpacesError`: для контексту «не прочитали» — не «порожньо»."""
        return next((s for s in spaces.read_registry()['spaces'] if s.get('id') == space and not spaces._is_implicit(s)), None)

    def _entry(self, space):
        try:
            return self._entry_read(space)
        except spaces.SpacesError:  # реєстр нечитний — «такого простору нема», а не виняток
            return None

    def task(self, space, task):
        entry = self._entry(space)
        if entry is None:
            return None
        t = self._tasks_of(entry)[0].get(task)
        return t if isinstance(t, dict) and isinstance(t.get('dir'), str) and os.path.isdir(t['dir']) else None

    def task_dir(self, space, task):
        t = self.task(space, task)
        return t['dir'] if t else None

    def ensure_ignored(self, task_dir):
        self._ignore(task_dir)

    def read_pins(self, space, task):
        t = self.task(space, task)
        return agent_counts.read_local(t) if t else []

    def read_pins_checked(self, space, task):
        """Піни задачі чи `None`, коли їх не прочитати (задачі нема, файл зіпсований)."""
        t = self.task(space, task)
        return agent_counts.read_local_checked(t) if t else None

    def edit_pins(self, space, task, change):
        """Змінити файл пінів задачі одним записом (`agent_counts.edit_local`); задачі нема — `OSError`."""
        t = self.task(space, task)
        if not t:
            raise OSError('no task')
        agent_counts.edit_local(t, change)

    def read_team(self, space, task):
        """Командні коментарі задачі: `(піни, чи повні)`, `'off'` — у просторі їх нема, `None` — не прочитано. Мережа: не кликати під замком."""
        return self._team(space, task)

    def pins_there(self, space, task):
        """Чи є файл пінів задачі: перелік без піна й відсутній файл — різне (перший каже, що піна нема, другий — нічого)."""
        t = self.task(space, task)
        return bool(t) and os.path.isfile(os.path.join(t['dir'], agent_counts.LOCAL_FILE))

    def mcp_servers(self, space):
        """Той самий сервер MCP `deai`, що пише «Підключити» (`command` — `agent_clients.PYTHON`), плюс `DEAI_AGENT_RUNNER=1`: `heartbeat` у такому
        сервері — порожня дія («стан показує канвас»), інакше власний удар агента виглядав би як зовнішній агент у тій самій задачі."""
        c = agent_clients.ctx(self.port, self.deai, space)
        env = [{'name': 'DEAI_PORT', 'value': str(self.port)}, {'name': 'DEAI_AGENT_RUNNER', 'value': '1'}]
        if self.home_env:
            env.append({'name': 'DEAI_HOME', 'value': self.home_env})
        return [{'name': 'deai', 'command': agent_clients.PYTHON, 'args': agent_clients.server_args(c), 'env': env}]

    def system_prompt(self, space, task, team=False):
        t = self.task(space, task) or {}
        # назва й ключ — чужий текст (Jira, реєстр): згадки `@файл` у ньому `claude` долучив би, як і в повідомленні
        title = agent_batch.quiet_mentions(json.dumps(agent_batch.one(t.get('title') or task, 80), ensure_ascii=False))
        tj = agent_batch.quiet_mentions(json.dumps(agent_batch.one(task, 64), ensure_ascii=False))
        guide = ''
        try:
            g = self._guide(space)
            guide = g if isinstance(g, str) else ''
        except Exception:  # noqa: BLE001 — без гайда агент працює: гайд доступний йому й через інструмент `guide`
            pass
        text = SYSTEM_PROMPT.format(title=title, task=tj, work=TEAM_WORK if team else PIN_WORK)
        return text + ('\n\n' + guide if guide else '')

    def skills_line(self, space):
        """Рядок скілів простору — перший блок тексту КОЖНОГО ходу (A3a; `Hub._prompt` кладе його першим блоком, `build_prompt` тримає в межах своєї стелі). Не в
        системний промпт: `claude` записує його раз на розмову, а вибір дизайнера міняється між ходами. Лише скіли, що ще є на машині; нічого не ввімкнено
        чи збій читання — порожній рядок (хід іде без нього: скіли лишаються агентові доступними, як у терміналі)."""
        try:
            return agent_behaviour.skills_line(self.skills_on(space))
        except Exception:  # noqa: BLE001
            return ''

    def page_name(self, space, task, it, page):
        t = self.task(space, task)
        return agent_state._page_name(t, it, page) if t else None

    def shots_dir(self, space, task):
        d = self.task_dir(space, task)
        return os.path.join(d, '.dc-local-shots') if d else None

    def external_working(self, space, task):
        """Чи працює зараз ЗОВНІШНІЙ агент над задачею: свіже «працює» не від нашого чату (хук чи MCP у вікні дизайнера). Удар іншого простору
        не рахується (з 0.43.1 удари прив'язані до простору); удар без простору (мод) — рахується. Канвас такий хід не блокує, лише попереджає."""
        now = time.time()
        # ключі задачі: її id і ключ Jira з рядка задачі (як `serve.claude_view`): зовнішній агент б'є під тим, що йому дали
        keys = {k for k in (task, (self.task(space, task) or {}).get('jira')) if k and isinstance(k, str)}
        for b in list(self._beats().values()):
            if (b.get('task') in keys and b.get('space') in (None, space) and b.get('source') != 'runner'
                    and b.get('status') == 'in_progress' and now - (b.get('at') or 0) <= self._ttl(b)):
                return True
        return False

    # ---------- «Хуки» і «Скіли» (A3a) ----------

    def context(self, space):
        """Контекст простору для агента «Тут» (D2): пакунок запуску чи `None`; нечитний реєстр — виняток."""
        entry = self._entry_read(space)
        return context_launch.pack(entry) if entry else None

    def context_panel(self, space, found):
        """Що агент знає про простір — для чипа «Контекст»: назви, стани й числа; шляхів тут нема. `found` — пакунок `context` цього
        ж запиту."""
        entry = self._entry_read(space)
        if not entry or not found:
            return {'has': False}
        ctx, snap = space_context.norm(entry.get('context')), found['snap']
        notes = os.path.join(entry['path'], agents_md.NAME)
        loaded = sum(f['tokens'] for f in snap['folders'] if f['state'] == 'ok')
        block, cut = context_launch.fit(snap, context_block.BLOCK_MAX)
        sent = context_launch.sent(space)
        try:
            instructions = bool(agents_md.status(entry['path'], version='0')['own'].strip())
        except (OSError, ValueError):      # симлінк, не файл, права: «не знаємо», а не «нема» й не збій чипа
            instructions = 'unknown'
        read = 0 if instructions == 'unknown' else context_scan.file_bytes(notes)      # за посиланням не ходимо, навіть за розміром
        return {'has': True,
                'instructions': instructions,
                'folders': [{'name': os.path.basename(f['path']), 'state': 'timeout' if f.get('stale') else f['state'], 'claudeMd': bool(f['claudeMd']),
                             'skills': len(f['skills'])} for f in snap['folders']],
                'skills': [{'name': s['name'], 'found': s['found']} for s in snap['skills']],
                'pipeline': {'name': snap['pipeline']['name'], 'found': snap['pipeline']['found']} if snap['pipeline'] else None,
                'cut': cut,
                'tokens': loaded + (len(block.encode('utf-8')) + read) // context_scan.BYTES_PER_TOKEN,
                'sent': {'at': sent['at'], 'changed': sent['rev'] != ctx['rev']} if sent else None}

    def hooks_off(self, space):
        """Хуки дизайнера вимкнено в цьому просторі? Типово так; лише збережене `all` їх лишає."""
        return spaces.agent_behaviour_of(space)['hooks'] != 'all'

    def _space_path(self, space):
        entry = self._entry(space)
        return entry.get('path') if entry else None

    def compaction_off(self, space):
        """Власні налаштування дизайнера (і простору) вимикають автостиснення? Лише читання."""
        return agent_discover.compaction_off(self._user_home(), self._space_path(space))

    def found(self, space):
        """Що знайдено на машині (лише читання): хуки, плагіни з хуками, скіли."""
        return agent_discover.discover(self._user_home(), self._space_path(space), self.port)

    def skills_on(self, space, found_skills=None):
        """Увімкнені скіли простору, які ще є на машині (збережене імʼя вилученого скіла мовчки не діє). Нічого не ввімкнено — машина не читається."""
        want = spaces.agent_behaviour_of(space)['skills']
        if not want:
            return []
        have = {s['name'] for s in (agent_discover.found_skills(self._user_home(), self._space_path(space)) if found_skills is None else found_skills)}
        return [n for n in want if n in have]

    def behaviour(self, space):
        if self._entry(space) is None:
            raise spaces.InputError('unknown-space')
        found = self.found(space)
        return {'hooks': spaces.agent_behaviour_of(space)['hooks'], 'skills': self.skills_on(space, found['skills']), 'found': found}

    def set_behaviour(self, space, hooks=None, skills=None):
        if self._entry(space) is None:
            raise spaces.InputError('unknown-space')
        if skills is not None:
            try:
                want = agent_behaviour.check_skills(skills)
            except ValueError as e:
                raise spaces.InputError(str(e)) from e
            have = {s['name'] for s in agent_discover.found_skills(self._user_home(), self._space_path(space))}
            if any(n not in have for n in want):
                raise spaces.InputError('bad-skill')
        spaces.set_agent_behaviour(space, hooks, skills)
        return {'hooks': spaces.agent_behaviour_of(space)['hooks'], 'skills': self.skills_on(space)}

    def get_way(self, space):
        return spaces.way_of(space)

    def set_way(self, space, way):
        spaces.set_way(space, way)

    def tasks(self, space):
        entry = self._entry(space)
        return list(self._tasks_of(entry)[0]) if entry else []

    def stamps(self, space, task):
        d = self.task_dir(space, task)
        return self._stamps(d) if d else {}

    def beat(self, space, task, status, session):
        self._beat(task, 'agent', status, '', session, source='runner', space=space)

    def autosync(self, space, task):
        """Кінець ходу: коміт правок AI і (коли в просторі ввімкнено autosync) пуш — для задачі ЦЬОГО ходу, а не відкритої на екрані."""
        t = self.task(space, task)
        if t:
            self._sync(task, t, space)
