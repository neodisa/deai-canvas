"""Міст канваса для вузла агента (`agent_hub.Hub`): піни, теки, серцебиття, автосинк, MCP-записи. serve.py передає функції; тут serve не імпортується. stdlib."""
import json
import os
import time

import agent_batch
import agent_clients
import agent_counts
import agent_state
import spaces

#: Текст режиму агента (дописується до системного промпта, спека A3): рамка, пачка, питання, що дизайнер бачить канвас, а не термінал, і що
#: службові маршрути канваса — не для агента. Після нього йде живий гайд (той самий, що дає хук SessionStart).
SYSTEM_PROMPT = (
    'You are running inside Deai Canvas agent mode, started by the designer from the canvas. Task: {title} ({task}).\n'
    'Start with the deai `state` tool, then work the pins you were sent. Answer every pin: call comment_resolve with a one-line summary when '
    'the change is made, or comment_reply with a question when you need the designer. Never leave a pin without an answer.\n'
    'Pass task {task} in every deai tool call: the designer may have another task open; the state tool shows what is open on screen, not your task.\n'
    'Ask the designer through the question tool, never in a code comment. The designer sees the canvas, not a terminal.\n'
    'The canvas reports your state itself: do not call the heartbeat tool.\n'
    "The canvas's /api/agent/* control routes are not for you: never call them (curl, scripts, anything).")


class CanvasHost:
    def __init__(self, *, port, deai, home_env=None, beat, sync, guide=lambda space: '', beats=lambda: {}, ttl=lambda b: 180, tasks_of=agent_state._tasks_of):
        """`beat(task, phase, status, note, sess, source=, space=)` — `record_beat`; `sync(task_id, task_row, space)` — крок «коміт AI + пуш» на кінець
        ходу (`serve._autosync_task`); `guide(space)` — текст живого гайда простору."""
        self.port, self.deai, self.home_env = port, deai, home_env
        self._beats, self._ttl, self._guide = beats, ttl, guide
        self._beat, self._sync, self._tasks_of = beat, sync, tasks_of

    def _entry(self, space):
        try:
            return next((s for s in spaces.read_registry()['spaces'] if s.get('id') == space and not spaces._is_implicit(s)), None)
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

    def read_pins(self, space, task):
        t = self.task(space, task)
        return agent_counts.read_local(t) if t else []

    def mcp_servers(self, space):
        """Той самий сервер MCP `deai`, що пише «Підключити» (`command` — `agent_clients.PYTHON`), плюс `DEAI_AGENT_RUNNER=1`: `heartbeat` у такому
        сервері — порожня дія («стан показує канвас»), інакше власний удар агента виглядав би як зовнішній агент у тій самій задачі."""
        c = agent_clients.ctx(self.port, self.deai, space)
        env = [{'name': 'DEAI_PORT', 'value': str(self.port)}, {'name': 'DEAI_AGENT_RUNNER', 'value': '1'}]
        if self.home_env:
            env.append({'name': 'DEAI_HOME', 'value': self.home_env})
        return [{'name': 'deai', 'command': agent_clients.PYTHON, 'args': agent_clients.server_args(c), 'env': env}]

    def system_prompt(self, space, task):
        t = self.task(space, task) or {}
        title = json.dumps(agent_batch.one(t.get('title') or task, 80), ensure_ascii=False)
        tj = json.dumps(agent_batch.one(task, 64), ensure_ascii=False)
        guide = ''
        try:
            g = self._guide(space)
            guide = g if isinstance(g, str) else ''
        except Exception:  # noqa: BLE001 — без гайда агент працює: гайд доступний йому й через інструмент `guide`
            pass
        text = SYSTEM_PROMPT.format(title=title, task=tj)
        return text + ('\n\n' + guide if guide else '')

    def skills_line(self, space):
        """Рядок навичок простору — початок тексту КОЖНОГО ходу (шов: його заповнює план A5, `agent_behaviour.skills_line`); у цьому плані порожній."""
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

    def get_way(self, space):
        return spaces.way_of(space)

    def set_way(self, space, way):
        spaces.set_way(space, way)

    def tasks(self, space):
        entry = self._entry(space)
        return list(self._tasks_of(entry)[0]) if entry else []

    def beat(self, space, task, status, session):
        self._beat(task, 'agent', status, '', session, source='runner', space=space)

    def autosync(self, space, task):
        """Кінець ходу: коміт правок AI і (коли в просторі ввімкнено autosync) пуш — для задачі ЦЬОГО ходу, а не відкритої на екрані."""
        t = self.task(space, task)
        if t:
            self._sync(task, t, space)
