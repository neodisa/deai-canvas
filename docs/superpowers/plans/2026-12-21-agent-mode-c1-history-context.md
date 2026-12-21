# Agent mode, plan C1: conversations, «Нова розмова», the context ring, polish

> **For agentic workers:** implement task by task with superpowers:subagent-driven-development or superpowers:executing-plans. Steps use `- [ ]` checkboxes.
> Apply the code blocks exactly: every `Find` must match once. A block that does not apply means the tree moved: stop and report, do not improvise.

> **Status of the checks: pending.** Proved on a reference tree (the B2b code with the plans B3a and B3b applied): every task red then green with the unit
> test files, and the unit mutation rows. Not run: every live test, the four live rows, anything with the real `claude`, and any look at the screen.
> B3a and B3b were not built when this plan was written, so it must be re-applied on the built tree (Task 0).

**Goal:** the designer can go back to an earlier conversation of the task, start a new one, delete one, see how full the context is, compact it, switch
automatic compaction off, and never lose sight of a request from a conversation that is not on screen.

**Architecture:** the server already keeps one row per conversation and a journal per conversation; this plan adds a `busy` field to the row, keeps a
queued turn in the conversation that wrote it, adds one per-conversation switch carried by the `--settings` JSON of our own process, and fixes what the usage
events say after a compaction or a change of model. In the web, two pure modules (`agent-history.js`, `agent-ring.js`) draw the list and the ring; the
controller `agent-mode.js` owns their state; the shell only places the head button, focus, Escape and the island cards.

**Tech Stack:** Python standard library, browser ES modules, `node --test`, `unittest`, the fake `claude` of the fixtures, Playwright for live files.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md` §8, A2, A5, A6, A8a; the approved prototype v5 (history, ring, popover,
queue line, question card). The product's design system and later decisions win over the prototype.

## The decisions this plan builds

| Id | Decision |
|---|---|
| H1 | A history button (icon `clock`) in the panel head, between search and close; only in «Тут»; pressed while open. The list replaces the chat body, the composer stays under it |
| H2 | Rows grouped «Сьогодні», «Вчора», «Раніше»; title, time (date in «Раніше»), one line of preview, tag «Поточна». A conversation with no message is not listed |
| H3 | «Нова розмова» is the first action of the list. It never stops a turn in the old conversation; that row says «Працює». Batch and draft belong to the task |
| H4 | Opening shows our journal at once, the session resumes behind it; a lost session gets the existing «Розмову вже не відкрити», the history stays readable |
| H5 | Delete asks inline («Видалити?», «Видалити розмову», «Скасувати»); always visible on a coarse pointer; a conversation with a running or queued turn cannot be deleted, the button says why. The question says nothing about the Claude Code transcript, the release notes do |
| H6 | Search of the panel does not search old conversations |
| R1 | The ring is left of the mode button in both places of the composer; hidden until used and size are known; no number drawn; tooltip and accessible name «Контекст заповнено на N%» |
| R2 | Warning tone from 80 % |
| R3 | Popover: header «Контекст заповнено на N% · U з S тис.», «Стиснути зараз», check «Стискати автоматично» |
| R4 | «Стиснути зараз» sends the compact command alone through the command path of B3b; disabled while a turn runs and with nothing to compact; the chat says «Стискаю розмову…» (existing) |
| R5 | The check is a setting of the conversation, with a default for new ones. Off: `autoCompactEnabled: false` in our `--settings`. On: nothing is passed. Never the `/autocompact` command, never a write into the designer's settings. Applies from the next turn. The check says when their own settings already switch it off |
| R6 | After a compaction the old `used` is invalid; the ring shows a new value only when the stream brings one |

## Shared rules (all stage C plans)

- Work on the stage C branch, in the tree with B3a and B3b built. One commit per task, with the exact command of its last step. Do not push.
- Strictness FULL: the red test first, a mutation row for every guard, live tests for what only a browser shows.
- A dedicated reviewer (not the writer) for Tasks 1, 2, 4 and 6: they touch the queue, the process settings, deletion and the switch that reaches the process.
- Tests run isolated, one file at a time:
  `env -u DEAI_HOME HOME="$(mktemp -d)" PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s tests -p <file>` and
  `env -u DEAI_HOME HOME="$(mktemp -d)" node --test tests/<name>.test.mjs`. Never `-t .`. Never the real `claude`, the canvas ports or the real home folders.
- Every string in uk and en; no caption nobody asked for; DS parts and tokens only. Code comments in Ukrainian.
- The scope guard changes in Task 6 only, and only as written there.

## What a designer sees (the guarantees, and where each is proved)

| Guarantee | Proved by |
|---|---|
| The list: groups, time or date, one-line preview, «Поточна», no empty conversations, foreign text escaped | `agent-history.test.mjs` (T4) |
| «Нова розмова» keeps batch, picked elements and draft; a second press does not pile up empty conversations | `agent-history.test.mjs` (T4) |
| Delete asks first, the safe button has the focus; a busy conversation cannot be deleted and says why; a refusal is named and nothing is dropped | `agent-history.test.mjs`, live 2 |
| A queued turn stays in the conversation that wrote it | `test_agent_history.py`, `test_agent_hub.py` (T1) |
| A request of another conversation of the task is named above the composer with «Відкрити»; the toast opens that conversation | `agent-elsewhere.test.mjs` (T5), live 3 |
| With the list open, the cards of the current conversation stand above the island | `agent-history-wiring.test.mjs`, `island-cards-wiring.test.mjs`, live 3 |
| Automatic compaction off reaches our process as one `--settings`; on passes nothing; a change waits for the end of the turn | `test_agent_compaction.py` (T2) |
| The designer's own settings are only read | `test_agent_compaction.py` (T2) |
| The ring never shows a number it does not have, nor a stale one after a compaction or another model | `test_agent_ring.py`, `agent-ring.test.mjs` (T3), live 4 |
| «Стиснути зараз» takes no pins, no elements, no draft; a failure is named in the composer | `agent-ring-ui.test.mjs` (T6) |

## History while things happen

| Situation | What the designer sees; batch, elements, draft |
|---|---|
| A turn runs in conversation A, the designer opens B or starts a new one | A goes on. Its row says «Працює». B's composer has the task's batch, elements and draft. A send from B queues a turn of B; the queue line names what it waits for |
| A permission or question card arrives while the list is open | The row says «Чекає на вас»; the card stands above the island; the chat tab has it when the list closes |
| The request is from A while B is on screen | A line above the composer (panel and island): «Розмова «A» чекає на вашу відповідь», «Відкрити». The row says «Чекає на вас», the toast «Відкрити» goes to A |
| A queued turn of A while B is on screen | The queue line says «З розмови «A»»; × takes it back into the composer. With more than one queued turn the line says «Ще в черзі: N» |
| Two windows | Each keeps its conversation on screen and sends with its id. The open list re-reads on the poll. Opening a row deleted elsewhere: the reason is named, the list re-reads |
| The open conversation is deleted in another window | Existing path: the stream says `closed: deleted`, the panel is left without a conversation |
| Way, task or space changes | The list closes. Batch, elements and draft stay with their task |
| A conversation still `starting` | Opens like any other; its events arrive when it is up |

**Why no request can become invisible.** One turn per task runs at a time, so at most one conversation of a task has open requests. If it is on screen with the
chat tab, the card is in the chat. If it is current but the chat is not on screen (panel closed, another tab, the list open), the card is above the island.
If it is not current, the composer line names it wherever a composer is shown, the toast names it once, and the island pill and the Dock badge count it
until it is answered. The composer line comes from the asks poll, so it can be up to 5 s late.

## What this plan changes in the tree (and where it departs from older behaviour)

- A send from conversation B no longer moves A's queued turn to B (it used to, `agent_hub.send`). The older test is re-aimed in Task 1.
- `updatedAt` of a conversation moves only with a message or an answer, not with a change of mode, model, effort, the switch or the session id. The list's
  dates and the current conversation after a restart follow it.
- `Hub.config` replays the journal before it changes a setting: a `config` event in an empty ring hid the history for good.
- A usage of all zeros no longer empties the count.
- The scope guard stops forbidding the ring and the word «autocompact», and now forbids the `/autocompact` command in web and Python (Task 6).
- Journals get no new size bound (5 MB each as before). `cleanupPeriodDays` removes the transcript of Claude Code, our journal stays; such a conversation
  opens readable with «Розмову вже не відкрити».
- About the CLI: whether a repeated `--settings` flag merges, replaces or fails is not documented in what we read and was not measured. We pass exactly one.

## Live files that see a changed DOM

New in the DOM: the head button (`data-agm-act="history"`, no `data-ag`), the list, the ring trigger and its menu (only after a first answer), the line about
another conversation, two extra lines in the queue block. Looked at `tests/live/` by selector and text:

| Live file | What it asserts near the change | Verdict |
|---|---|---|
| `agent-flows.test.mjs` (queue: the fourth task, the second conversation of a task) | «Чекає вільного місця», «Чекає: у чаті «…» агент ще працює» | still true: neither relies on merging across conversations; run in Task 8 |
| `agent-flows.test.mjs` (the ask toast) | one toast with «Відкрити», the same card in the panel | still true: «Відкрити» now also opens the asking conversation |
| `agent-mode.test.mjs` (delete through a synthetic button; counts of conversations) | the confirm dialog, `GET chats` rows | still true: the old delete path and `chat new` are unchanged |
| `agent-mode.test.mjs` (model and mode menus, search from the chat tab, injection) | menus by `data-agm-menu`, search by `data-ag` | still true: the ring is another trigger id |
| `agent-island-composer.test.mjs` | mode menu, island composer | still true by selector; the narrow composer now holds one more 28px button, run in Task 8 |
| `flow-edits.test.mjs` (panel head) | search and close counted by `data-ag`, `.ag-top` present | still true: the history button has no `data-ag` |
| `flow-edits-view.test.mjs` (head boxes) | `.ag-top` geometry | still true by reading: the button exists only in «Тут» with a ready environment; run in Task 8 |
| `comments*.test.mjs`, `comment-goto`, `flow-comments`, `pin-click-scroll` | `.ag-top` of the comments panel | still true: `ui.tail` is empty there |
| `agent-command.test.mjs`, `agent-outside.test.mjs` | compaction divider, «Стискаю розмову», command names | still true: unchanged paths |

Older unit tests re-aimed: `test_agent_hub.py` (Task 1, one test renamed and flipped), `island-cards-wiring.test.mjs` (Task 4, one line),
`agent-mode-css.test.mjs` (Tasks 4 and 6, the two new modules added to its file lists), `agent-stage-a-scope.test.mjs` (Task 6).

## File map

| Task | Creates | Edits |
|---|---|---|
| 1 | `tests/test_agent_history.py` | `app/agent_hub.py`, `app/agent_store.py`, `tests/test_agent_hub.py` |
| 2 | `tests/test_agent_compaction.py` | `app/agent_discover.py`, `app/agent_events.py`, `app/agent_host.py`, `app/agent_hub.py`, `app/agent_routes.py`, `app/agent_runner.py`, `app/agent_store.py`, `app/agent_stream.py` |
| 3 | `tests/agent-ring.test.mjs`, `tests/test_agent_ring.py` | `app/agent-chat-model.js`, `app/agent_events.py` |
| 4 | `app/agent-history.js`, `tests/agent-history-wiring.test.mjs`, `tests/agent-history.test.mjs` | `app/agent-mode.css`, `app/agent-mode.js`, `app/app.js`, `app/flow-edits-view.js`, `app/i18n.js`, `tests/agent-mode-css.test.mjs`, `tests/island-cards-wiring.test.mjs` |
| 5 | `tests/agent-elsewhere.test.mjs` | `app/agent-mode.css`, `app/agent-mode.js`, `app/agent-views.js`, `app/app.js`, `app/i18n.js` |
| 6 | `app/agent-ring.js`, `tests/agent-ring-ui.test.mjs` | `app/agent-chat-model.js`, `app/agent-mode.css`, `app/agent-mode.js`, `app/agent-views.js`, `app/i18n.js`, `tests/agent-mode-css.test.mjs`, `tests/agent-stage-a-scope.test.mjs` |
| 7 | `tests/agent-polish-css.test.mjs` | `app/agent-mode.css` |
| 8 | `tests/live/agent-history.test.mjs` | `CHANGELOG.md` |

---

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed.

- [ ] **Step 1: The base is the tree with B3b built**

```bash
git rev-parse --abbrev-ref HEAD
ls app/agent_context.py app/pick-snapshot.js app/context-store.js app/composer-pick.js
ls app/agent-history.js app/agent-ring.js 2>&1 | grep -c "No such file"
grep -c "autoCompact" app/agent_store.py
git status --short | head
```

Expected: the stage C branch; the four files; `2`; `0`; an empty status.

- [ ] **Step 2: The baseline**

Run `tests/esc.test.mjs`. On the reference tree it was already red (one test: the escape table is declared in `app/pick-snapshot.js` as well as in
`app/esc.js`, from plan B3b). If it is red here, it belongs to B3b and must be fixed there before this plan starts. `test_agent_hub.py` has one timing-dependent
test of its own (`TaskMove`, «a task whose folder is gone»): it failed about once in eight runs on the reference tree without this plan.

- [ ] **Step 3: Anchors and the workspace**

Apply the whole plan on a scratch export of HEAD with the controller's applier and expect 0 bad anchors. Then save the script of Appendix A outside the repository:

```bash
MUT="${TMPDIR:-/tmp}/deai-c1-mut"; mkdir -p "$MUT"
awk '/^## Appendix A/{a=1} a&&/^````python/{p=1;next} p&&/^````$/{exit} p{print}' docs/superpowers/plans/2026-12-21-agent-mode-c1-history-context.md > "$MUT/c1-mutate.py"
```

---

## Task 1: A conversation row says it is busy; a queued turn stays where it was written

**Size:** small. **Dedicated reviewer:** yes (the queue).

**What the designer gets:** nothing on screen yet. A message sent from another conversation no longer drags a waiting message away from its own.

**Design.** `_sealed` also returns the queued turns of other conversations, so `store.queue` makes a new turn instead of merging. `chats` rows carry
`busy` (`running`, `queued` or none), the same condition under which `delete_chat` refuses. Only a title or a preview moves `updatedAt`.

- [ ] **Step 1: The tests**

Create `tests/test_agent_history.py`:

```python
"""Історія розмов (C1): рядок чату каже, чи він зайнятий; хід у черзі лишається у своєму чаті; зміна налаштування не ховає журнал і не «молодить» розмову."""
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_store  # noqa: E402
import test_agent_hub as th  # noqa: E402


class Dates(unittest.TestCase):
    def test_only_a_message_or_an_answer_moves_a_conversation_up(self):
        with tempfile.TemporaryDirectory(prefix='hist-') as home:
            t = iter(range(100, 200))
            ix = agent_store.ChatIndex(home, clock=lambda: next(t))
            row = ix.create('s', 't', 'claude', mode='plan')
            born = row['updatedAt']
            for quiet in ({'mode': 'acceptEdits'}, {'model': 'sonnet'}, {'effort': 'high'}, {'sessionId': 'sess-1'}, {'always': ['Read']}):
                self.assertEqual(ix.update(row['id'], **quiet)['updatedAt'], born, quiet)
            said = ix.update(row['id'], title='hello')['updatedAt']
            self.assertGreater(said, born)
            self.assertGreater(ix.update(row['id'], preview='answer')['updatedAt'], said)


class Rows(th.Base):
    def test_a_row_says_whether_its_conversation_is_running_or_queued(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        first = hub.current_chat('s', 't')
        second = hub.new_chat('s', 't')['id']
        idle = hub.new_chat('s', 't')['id']
        hub.send('s', 't', 'two', second)
        busy = {r['id']: r['busy'] for r in hub.chats('s', 't')}
        self.assertEqual(busy, {first: 'running', second: 'queued', idle: None})
        hub.cancel_queue('s', 't')
        hub.cancel('s', 't')

    def test_a_queued_turn_stays_with_the_conversation_that_wrote_it(self):
        hub = self.make('long_perm')
        self.running('s', 't', 'one')
        first = hub.current_chat('s', 't')
        other = hub.new_chat('s', 't')['id']
        mine = hub.send('s', 't', 'TEXT-A', first)
        theirs = hub.send('s', 't', 'TEXT-B', other)
        self.assertNotEqual(mine['id'], theirs['id'])
        self.assertEqual([q['chat'] for q in hub._queue], [first, other])
        turns = {t['id']: t for t in hub.store(self.host.task_dir('s', 't')).snapshot()['turns']}
        self.assertEqual((turns[mine['id']]['chat'], turns[mine['id']]['text']), (first, 'TEXT-A'))
        self.assertEqual((turns[theirs['id']]['chat'], turns[theirs['id']]['text']), (other, 'TEXT-B'))
        again = hub.send('s', 't', 'MORE-B', other)
        self.assertEqual(again['id'], theirs['id'])                      # свій хід у черзі доповнюється, як і раніше
        hub.cancel_queue('s', 't')
        hub.cancel_queue('s', 't')
        hub.cancel('s', 't')


class Reload(th.Base):
    def test_a_setting_changed_before_opening_does_not_hide_the_history(self):
        hub = self.make('turn_text')
        turn = hub.send('s', 't', 'remember me')
        self.assertTrue(self.finished('s', 't', turn['id']))
        cid = hub.current_chat('s', 't')
        hub.shutdown()
        again = th.agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                                 defaults=agent_store.Defaults(self.home), tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.hub = again
        self.addCleanup(again.shutdown)
        again.config('s', 't', cid, 'mode', 'plan')
        kinds = [ev['type'] for ev in again._entry('s', 't', cid).ring.since(0)]
        self.assertIn('user', kinds)
        self.assertLess(kinds.index('history'), kinds.index('config'))


if __name__ == '__main__':
    unittest.main()
```

**Edit 1: `tests/test_agent_hub.py`**

Find (exactly once):

```python
    def test_a_merged_send_from_another_chat_moves_the_queued_turn_to_that_chat(self):
```

Replace with:

```python
    def test_a_send_from_another_chat_queues_its_own_turn(self):
```

**Edit 2: `tests/test_agent_hub.py`**

Find (exactly once):

```python
        self.assertEqual([q['chat'] for q in hub._queue], [other])
        self.assertEqual(len(hub.store(self.host.task_dir('s', 't')).snapshot()['turns']), 2)
```

Replace with:

```python
        self.assertEqual([q['chat'] for q in hub._queue], [first, other])
        self.assertEqual(len(hub.store(self.host.task_dir('s', 't')).snapshot()['turns']), 3)
```

- [ ] **Step 2: Red**

`test_agent_history.py`: 4 of 4 fail. `test_agent_hub.py`: 1 of 162 fails (the re-aimed one). `test_agent_store.py`: green, unchanged.

- [ ] **Step 3: The code**

**Edit 3: `app/agent_hub.py`**

Find (exactly once):

```python
        out = []
        for row in self.index.list(space, task):
```

Replace with:

```python
        out = []
        with self._lock:
            queued = {q['chat'] for q in self._queue}
        for row in self.index.list(space, task):
```

**Edit 4: `app/agent_hub.py`**

Find (exactly once):

```python
            # `pending`: відкриті запити (ті самі картки, що йшли подіями): перезавантажена вкладка відновлює їх звідси
            out.append(dict(row, live=live, current=self._current.get((space, task)) == row['id'], pending=e.chat.pending() if e and e.chat else []))
```

Replace with:

```python
            # `busy`: історія розмов каже «Працює» й не дає видалити (та сама умова, за якою `delete_chat` відмовляє)
            busy = 'running' if e and (e.turn_id is not None or live in ('running', 'waiting')) else 'queued' if row['id'] in queued else None
            # `pending`: відкриті запити (ті самі картки, що йшли подіями): перезавантажена вкладка відновлює їх звідси
            out.append(dict(row, busy=busy, live=live, current=self._current.get((space, task)) == row['id'], pending=e.chat.pending() if e and e.chat else []))
```

**Edit 5: `app/agent_hub.py`**

Find (exactly once):

```python
            waiting = next((q for q in self._queue if q['turn'] == turn['id']), None)
            if waiting is not None:
                waiting['chat'] = chat_id          # друга відправка з ІНШОГО чату злилась у хід, що вже чекає: він піде в цьому чаті
            elif turn['id'] not in self._running.values():
```

Replace with:

```python
            if not any(q['turn'] == turn['id'] for q in self._queue) and turn['id'] not in self._running.values():
```

**Edit 6: `app/agent_hub.py`**

Find (exactly once):

```python
        """Запечатані для чату `chat_id` ходи задачі: хід, що вже в `_running`, коли його чат — інший або власника вже нема (чат видаляють чи зупинено:
        `_pump` не поставив `turn_id`, а хід однаково приречений). Кличеться під замком хаба."""
```

Replace with:

```python
        """Запечатані для чату `chat_id` ходи задачі: хід у черзі, написаний в іншій розмові (текст лишається там, де його набрали), і хід, що вже
        в `_running`, коли його чат — інший або власника вже нема (чат видаляють чи зупинено: `_pump` не поставив `turn_id`, а хід однаково
        приречений). Кличеться під замком хаба."""
        sealed = {q['turn'] for q in self._queue if (q['space'], q['task']) == (space, task) and q['chat'] != chat_id}
```

**Edit 7: `app/agent_hub.py`**

Find (exactly once):

```python
            return ()
        owner = next((x for x in self._entries.values() if x.turn_id == rid and x.space == space and x.task == task), None)
        return {rid} if owner is None or owner.id != chat_id else ()
```

Replace with:

```python
            return sealed
        owner = next((x for x in self._entries.values() if x.turn_id == rid and x.space == space and x.task == task), None)
        if owner is None or owner.id != chat_id:
            sealed.add(rid)
        return sealed
```

**Edit 8: `app/agent_hub.py`**

Find (exactly once):

```python
        chat = self._chat_of(e)
        try:
```

Replace with:

```python
        chat = self._chat_of(e)
        self._replay(e)                  # спершу історія з журналу: подія `config` у порожньому кільці сховала б її назавжди
        try:
```

**Edit 9: `app/agent_store.py`**

Find (exactly once):

```python
            row['updatedAt'] = int(self._clock())
```

Replace with:

```python
            if 'title' in fields or 'preview' in fields:      # дата розмови в історії — це повідомлення чи відповідь, а не зміна налаштування чи відновлення сесії
                row['updatedAt'] = int(self._clock())
```

- [ ] **Step 4: Green**

`test_agent_history.py` 4, `test_agent_hub.py` 162, `test_agent_store.py` 24, all pass.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" hist-config-moves-the-date hist-row-never-busy hist-queued-row-idle hist-queue-merges-across hist-config-hides-journal
```

Expected: 5 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent_hub.py app/agent_store.py tests/test_agent_history.py tests/test_agent_hub.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): busy conversations, a queued turn stays in its own (C1 T1)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent_hub.py app/agent_store.py tests/test_agent_history.py tests/test_agent_hub.py
```

---

## Task 2: «Стискати автоматично» on the server

**Size:** medium. **Dedicated reviewer:** yes (process flags, settings).

**What the designer gets:** nothing on screen yet; the switch exists, is stored and reaches the process.

**Design.** A fourth configuration key `autoCompact` with values `on` and `off`, so holding during a turn, «pending» and the restart with `--resume` are the
ones mode and model already use. It is stored in the conversation row and, as the default for new ones, in `agent.json`. `build_flags` writes ONE
`--settings` object with only what Deai switches off; with hooks alone it is byte for byte the old value, and with nothing off there is no flag. The
designer's own settings (user, project, local) are read, never written, to tell them that the check cannot switch compaction back on.

- [ ] **Step 1: The tests**

Create `tests/test_agent_compaction.py`:

```python
"""«Стискати автоматично» (C1): наш `--settings` несе лише вимкнення, налаштування належить розмові, власні налаштування дизайнера лише читаються."""
import json
import os
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_discover  # noqa: E402
import agent_events  # noqa: E402
import agent_host  # noqa: E402
import agent_routes  # noqa: E402
import agent_store  # noqa: E402
import agent_stream  # noqa: E402
import test_agent_hub as th  # noqa: E402

OFF = '{"disableAllHooks":true,"autoCompactEnabled":false}'


def flags(**kw):
    return agent_stream.build_flags(mode='plan', mcp_config='/tmp/x.json', **kw)


def settings_of(argv):
    return [argv[i + 1] for i, a in enumerate(argv) if a == '--settings']


class Flags(unittest.TestCase):
    def test_one_settings_flag_carries_only_what_is_switched_off(self):
        self.assertEqual(settings_of(flags()), [agent_stream.HOOKS_OFF])                       # як було: байт у байт
        self.assertEqual(settings_of(flags(auto_compact=False)), [OFF])
        self.assertEqual(settings_of(flags(hooks_off=False, auto_compact=False)), ['{"autoCompactEnabled":false}'])
        self.assertEqual(settings_of(flags(hooks_off=False)), [])                              # увімкнено: НІЧОГО, вирішує налаштування дизайнера


class Store(unittest.TestCase):
    def test_a_conversation_and_the_default_keep_the_choice(self):
        with tempfile.TemporaryDirectory(prefix='comp-') as home:
            ix, d = agent_store.ChatIndex(home), agent_store.Defaults(home)
            row = ix.create('s', 't', 'claude', mode='plan')
            self.assertEqual(row['autoCompact'], 'on')
            self.assertEqual(ix.update(row['id'], autoCompact='off')['autoCompact'], 'off')
            self.assertEqual(ix.update(row['id'], autoCompact='maybe')['autoCompact'], 'off')
            self.assertEqual(ix.create('s', 't', 'claude', mode='plan', auto_compact='off')['autoCompact'], 'off')
            d.set_option('claude', 'autoCompact', 'off')
            self.assertEqual(d.get()['providers']['claude'], {'autoCompact': 'off'})
            with self.assertRaises(ValueError):
                d.set_option('claude', 'autoCompact', 'maybe')
            with open(os.path.join(home, 'agent.json'), 'w') as f:
                json.dump({'providers': {'claude': {'autoCompact': 'sometimes'}}}, f)
            self.assertEqual(d.get()['providers'], {'claude': {}})


class Own(unittest.TestCase):
    """Власні налаштування дизайнера в тимчасовій домівці й теці простору: лише читання."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='own-')
        self.addCleanup(tmp.cleanup)
        self.home = os.path.join(tmp.name, 'home')
        self.space = os.path.join(tmp.name, 'space')

    def put(self, root, data, name='settings.json'):
        os.makedirs(os.path.join(root, '.claude'), exist_ok=True)
        path = os.path.join(root, '.claude', name)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(data if isinstance(data, str) else json.dumps(data))
        return path

    def off(self):
        return agent_discover.compaction_off(self.home, self.space)

    def test_off_is_what_the_last_file_that_says_anything_says(self):
        self.assertFalse(self.off())
        self.put(self.home, '{ broken')
        self.assertFalse(self.off())
        path = self.put(self.home, {'autoCompactEnabled': False})
        self.assertTrue(self.off())
        before = open(path, 'rb').read()
        self.put(self.space, {'autoCompactEnabled': True})
        self.assertFalse(self.off())
        self.put(self.space, {'autoCompactEnabled': False}, 'settings.local.json')
        self.assertTrue(self.off())
        self.put(self.space, {'autoCompactEnabled': 'no'}, 'settings.local.json')      # не булеве: нічого не сказано
        self.assertFalse(self.off())
        self.assertEqual(open(path, 'rb').read(), before)

    def test_the_variable_in_their_settings_also_switches_it_off(self):
        self.put(self.home, {'env': {'DISABLE_AUTO_COMPACT': '1'}})
        self.put(self.space, {'autoCompactEnabled': True})
        self.assertTrue(self.off())

    def test_the_host_reads_the_space_of_the_task(self):
        self.put(self.home, {'autoCompactEnabled': False})
        host = agent_host.CanvasHost(port=8765, deai='/opt/deai', beat=lambda *a, **k: None, sync=lambda *a: None)
        host._user_home = lambda: self.home
        host._space_path = lambda space: self.space
        self.assertTrue(host.compaction_off('s'))


class Conversation(th.Base):
    def argvs(self):
        return [ln['msg'] for ln in self.log_lines() if ln['kind'] == 'argv']

    def turn(self, hub, text, cid=None):
        t = hub.send('s', 't', text, cid)
        self.assertTrue(self.finished('s', 't', t['id']))

    def test_the_choice_applies_from_the_next_turn_and_becomes_the_default(self):
        hub = self.make('turn_text')
        self.turn(hub, 'one')
        cid = hub.current_chat('s', 't')
        self.assertFalse(agent_routes.post(hub, self.runtime, 's', 't', 'config', {'chat': cid, 'configId': 'autoCompact', 'value': 'off'})[1]['held'])
        self.turn(hub, 'two', cid)
        self.assertEqual(settings_of(self.argvs()[-1]), [OFF])
        self.assertEqual(hub.index.get(cid)['autoCompact'], 'off')
        other = hub.new_chat('s', 't')
        self.assertEqual(other['autoCompact'], 'off')
        self.assertEqual(hub.chats('s', 't')[0]['autoCompact'], 'off')
        said = [ev for ev in hub._entry('s', 't', cid).ring.since(0) if ev['type'] == 'config']
        self.assertEqual(said[-1]['autoCompact'], 'off')
        hub.config('s', 't', cid, 'autoCompact', 'on')
        self.turn(hub, 'three', cid)
        self.assertEqual(settings_of(self.argvs()[-1]), [agent_stream.HOOKS_OFF])

    def test_the_conversation_keeps_its_own_choice_after_a_restart(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        hub.config('s', 't', cid, 'autoCompact', 'off')
        hub.defaults.set_option('claude', 'autoCompact', 'on')       # умовчання потім повернули: розмови це не чіпає
        hub.shutdown()
        self.hub = again = th.agent_hub.Hub(home=self.home, runtime=self.runtime, host=self.host, index=agent_store.ChatIndex(self.home),
                                            defaults=agent_store.Defaults(self.home), tick_s=3600, canvas_port=lambda: self.bridge.port)
        self.addCleanup(again.shutdown)
        self.turn(again, 'after restart', cid)
        self.assertEqual(settings_of(self.argvs()[-1]), [OFF])

    def test_a_value_that_is_not_on_or_off_is_refused(self):
        hub = self.make('turn_text')
        cid = hub.new_chat('s', 't')['id']
        with self.assertRaises(th.agent_hub.HubError):
            hub.config('s', 't', cid, 'autoCompact', 'maybe')
        self.assertEqual(hub.index.get(cid)['autoCompact'], 'on')

    def test_a_change_during_a_turn_waits_for_its_end(self):
        hub = self.make('long_perm')
        self.running('s', 't')
        cid = hub.current_chat('s', 't')
        self.assertTrue(hub.config('s', 't', cid, 'autoCompact', 'off'))
        chat = self.chat_of('s', 't', cid)
        self.assertEqual(chat.held, {'autoCompact': 'off'})
        hub.cancel('s', 't')

    def test_the_chats_reply_says_when_their_own_settings_already_switch_it_off(self):
        hub = self.make('turn_text')
        ask = lambda: agent_routes.get(hub, self.runtime, 's', 't', 'chats')[1]['ownCompactOff']
        self.assertFalse(ask())                                  # хост без такого читання: не вигадуємо
        self.host.compaction_off = lambda space: True
        self.assertTrue(ask())
        self.host.compaction_off = lambda space: 1 / 0
        self.assertFalse(ask())


class Events(unittest.TestCase):
    def test_config_carries_the_choice(self):
        out = []
        n = agent_events.Normaliser(out.append, '/tmp/task', timer=lambda fn: type('T', (), {'cancel': lambda s: None})(), home='/nonexistent')
        n.feed('config', {'sessionId': 's', 'mode': 'plan', 'model': 'm', 'effort': None, 'autoCompact': 'off', 'held': {}, 'pending': {}})
        self.assertEqual(out[0]['autoCompact'], 'off')


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Red**

`test_agent_compaction.py`: 11 of 11 fail. `test_agent_stream.py`, `test_agent_store.py`: green, unchanged.

- [ ] **Step 3: The code**

**Edit 1: `app/agent_discover.py`**

Find (exactly once):

```python
        out += [('project', os.path.join(space_path, '.claude', 'settings.json')), ('local', os.path.join(space_path, '.claude', 'settings.local.json'))]
    return out

```

Replace with:

```python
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

```

**Edit 2: `app/agent_events.py`**

Find (exactly once):

```python
            self._config = _clean({'type': 'config', 'sessionId': p.get('sessionId'), 'model': p.get('model'), 'mode': p.get('mode'), 'effort': p.get('effort'),
```

Replace with:

```python
            self._config = _clean({'type': 'config', 'sessionId': p.get('sessionId'), 'model': p.get('model'), 'mode': p.get('mode'), 'effort': p.get('effort'),
                                   **({'autoCompact': p['autoCompact']} if p.get('autoCompact') in ('on', 'off') else {}),
```

**Edit 3: `app/agent_host.py`**

Find (exactly once):

```python

    def found(self, space):
```

Replace with:

```python

    def compaction_off(self, space):
        """Власні налаштування дизайнера (і простору) вимикають автостиснення? Лише читання."""
        return agent_discover.compaction_off(self._user_home(), self._space_path(space))

    def found(self, space):
```

**Edit 4: `app/agent_hub.py`**

Find (exactly once):

```python
                                         always=tuple(row.get('always') or ()))
```

Replace with:

```python
                                         autoCompact=row.get('autoCompact') or 'on', always=tuple(row.get('always') or ()))
```

**Edit 5: `app/agent_hub.py`**

Find (exactly once):

```python
        row = self.index.create(space, task, 'claude', mode=d['mode'], model=prov.get('model'), effort=prov.get('effort'))
```

Replace with:

```python
        row = self.index.create(space, task, 'claude', mode=d['mode'], model=prov.get('model'), effort=prov.get('effort'),
                                auto_compact=prov.get('autoCompact'))
```

**Edit 6: `app/agent_hub.py`**

Find (exactly once):

```python

    # ---------- спосіб роботи ----------
```

Replace with:

```python

    def own_compaction_off(self, space):
        """Чи власні налаштування дизайнера вже вимикають автостиснення (тоді прапорець Deai нічого не ввімкне, і інтерфейс це каже). Лише читання;
        хост без такого читання чи збій — `False`."""
        fn = getattr(self.host, 'compaction_off', None)
        try:
            return bool(fn(space)) if fn else False
        except Exception:  # noqa: BLE001 — збій читання чужого файла не валить перелік чатів
            return False

    # ---------- спосіб роботи ----------
```

**Edit 7: `app/agent_routes.py`**

Find (exactly once):

```python
            return 200, {'chats': hub.chats(space, task), 'current': hub.current_chat(space, task), 'way': hub.way(space), 'commands': agent_events.opening_commands()}   # B3a: меню «/» живе й до першого чату
```

Replace with:

```python
            return 200, {'chats': hub.chats(space, task), 'current': hub.current_chat(space, task), 'way': hub.way(space), 'commands': agent_events.opening_commands(),
                         'ownCompactOff': hub.own_compaction_off(space)}   # B3a: меню «/» живе й до першого чату
```

**Edit 8: `app/agent_runner.py`**

Find (exactly once):

```python
CONFIG_KEYS = ('model', 'effort', 'mode')
```

Replace with:

```python
CONFIG_KEYS = ('model', 'effort', 'mode', 'autoCompact')
```

**Edit 9: `app/agent_runner.py`**

Find (exactly once):

```python
    effort: object = None
```

Replace with:

```python
    effort: object = None
    autoCompact: str = 'on'              # «Стискати автоматично»: `off` — `autoCompactEnabled: false` у нашому `--settings`
```

**Edit 10: `app/agent_runner.py`**

Find (exactly once):

```python
                                             hooks_off=off, append_prompt=self.deps.system_prompt())
```

Replace with:

```python
                                             hooks_off=off, auto_compact=used['autoCompact'] != 'off', append_prompt=self.deps.system_prompt())
```

**Edit 11: `app/agent_runner.py`**

Find (exactly once):

```python
        if config_id == 'mode':
```

Replace with:

```python
        if config_id == 'autoCompact':
            ok = value in ('on', 'off')
        elif config_id == 'mode':
```

**Edit 12: `app/agent_runner.py`**

Find (exactly once):

```python
        return {'sessionId': s.session_id, 'mode': s.mode, 'model': s.model, 'effort': s.effort, 'held': dict(self.held), 'pending': dict(self._want)}
```

Replace with:

```python
        return {'sessionId': s.session_id, 'mode': s.mode, 'model': s.model, 'effort': s.effort, 'autoCompact': s.autoCompact, 'held': dict(self.held), 'pending': dict(self._want)}
```

**Edit 13: `app/agent_runner.py`**

Find (exactly once):

```python
                self.spec.effort = used['effort']
```

Replace with:

```python
                self.spec.effort = used['effort']
            self.spec.autoCompact = used.get('autoCompact') or self.spec.autoCompact
```

**Edit 14: `app/agent_store.py`**

Find (exactly once):

```python
OPTION_KEYS = ('model', 'effort')
```

Replace with:

```python
OPTION_KEYS = ('model', 'effort', 'autoCompact')
SWITCH = ('on', 'off')                  # «Стискати автоматично»
```

**Edit 15: `app/agent_store.py`**

Find (exactly once):

```python

class Defaults:
```

Replace with:

```python

def _option_ok(key, v):
    return isinstance(v, str) and (v in SWITCH if key == 'autoCompact' else bool(agent_stream.VALUE_RE.fullmatch(v)))


class Defaults:
```

**Edit 16: `app/agent_store.py`**

Find (exactly once):

```python
                provs[pid] = {k: o[k] for k in OPTION_KEYS if isinstance(o.get(k), str) and agent_stream.VALUE_RE.fullmatch(o[k])}
```

Replace with:

```python
                provs[pid] = {k: o[k] for k in OPTION_KEYS if _option_ok(k, o.get(k))}
```

**Edit 17: `app/agent_store.py`**

Find (exactly once):

```python
        if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):
```

Replace with:

```python
        if provider not in PROVIDERS or key not in OPTION_KEYS or not _option_ok(key, value):
```

**Edit 18: `app/agent_store.py`**

Find (exactly once):

```python
                'mode': r['mode'] if _mode_ok(r.get('mode')) else agent_policy.DEFAULT_MODE, 'always': clean_always(r.get('always'))}
```

Replace with:

```python
                'mode': r['mode'] if _mode_ok(r.get('mode')) else agent_policy.DEFAULT_MODE, 'autoCompact': 'off' if r.get('autoCompact') == 'off' else 'on',
                'always': clean_always(r.get('always'))}
```

**Edit 19: `app/agent_store.py`**

Find (exactly once):

```python
    def create(self, space, task, provider, *, mode, model=None, effort=None):
```

Replace with:

```python
    def create(self, space, task, provider, *, mode, model=None, effort=None, auto_compact=None):
```

**Edit 20: `app/agent_store.py`**

Find (exactly once):

```python
               'createdAt': now, 'updatedAt': now, 'preview': '', 'model': model, 'effort': effort, 'mode': mode, 'always': []}
```

Replace with:

```python
               'createdAt': now, 'updatedAt': now, 'preview': '', 'model': model, 'effort': effort, 'mode': mode,
               'autoCompact': 'off' if auto_compact == 'off' else 'on', 'always': []}
```

**Edit 21: `app/agent_store.py`**

Find (exactly once):

```python
                        continue
                elif k in ('sessionId', 'model', 'effort'):
```

Replace with:

```python
                        continue
                elif k == 'autoCompact':
                    if v not in SWITCH:
                        continue
                elif k in ('sessionId', 'model', 'effort'):
```

**Edit 22: `app/agent_stream.py`**

Find (exactly once):

```python
def build_flags(*, mode, mcp_config, model=None, effort=None, resume=None, hooks_off=True, append_prompt=None):
```

Replace with:

```python
def build_flags(*, mode, mcp_config, model=None, effort=None, resume=None, hooks_off=True, auto_compact=True, append_prompt=None):
```

**Edit 23: `app/agent_stream.py`**

Find (exactly once):

```python
    if hooks_off:
        flags += ['--settings', HOOKS_OFF]
```

Replace with:

```python
    # Один `--settings` з усім, що Deai ВИМИКАЄ (як claude поводиться з повтореним прапором, не перевірено, тож двох не буває). Нічого не вимкнено —
    # прапора нема: вирішують власні налаштування дизайнера. Увімкнути те, що вимкнув дизайнер, Deai не пробує.
    off = {}
    if hooks_off:
        off['disableAllHooks'] = True
    if not auto_compact:
        off['autoCompactEnabled'] = False
    if off:
        flags += ['--settings', json.dumps(off, separators=(',', ':'))]
```

- [ ] **Step 4: Green**

`test_agent_compaction.py` 11, `test_agent_stream.py` 48, `test_agent_store.py` 24, all pass. Also run `test_agent_runner.py`, `test_agent_hub.py`,
`test_agent_events.py`, `test_agent_http.py`, `test_agent_routes.py`, `test_agent_behaviour_hub.py`, `test_agent_behaviour_http.py`: green.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" comp-off-not-passed comp-on-forced comp-two-flags comp-process-ignores-the-chat comp-change-not-held comp-any-value comp-config-event-silent comp-index-any-value comp-default-any-value comp-new-chat-forgets-default comp-reopen-forgets-chat comp-own-read-fails-loud comp-own-first-file-wins comp-own-variable-ignored
```

Expected: 14 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent_discover.py app/agent_events.py app/agent_host.py app/agent_hub.py app/agent_routes.py app/agent_runner.py app/agent_store.py app/agent_stream.py tests/test_agent_compaction.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): per-conversation automatic compaction through our --settings (C1 T2)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent_discover.py app/agent_events.py app/agent_host.py app/agent_hub.py app/agent_routes.py app/agent_runner.py app/agent_store.py app/agent_stream.py tests/test_agent_compaction.py
```

---

## Task 3: What the ring is allowed to know

**Size:** small. **Dedicated reviewer:** no.

**Design.** `used` comes from the last assistant usage, `size` from `result`. After `compact_boundary` the server forgets `used`; with another model in
`init` it forgets `size`. The browser keeps a known value when an event brings none (the rate-limit event before the first answer brings none), clears
`used` on `compacted` and `size` when the confirmed model changes, so a replay after a reload ends in the same state. After a restart of the canvas both come
back only from the journal, when the conversation is opened.

- [ ] **Step 1: The tests**

Create `tests/agent-ring.test.mjs`:

```js
/* Дані кільця контексту в браузері (C1): подія без числа не стирає відоме, стиснення стирає лічильник, інша модель — розмір вікна. */
import assert from "node:assert/strict";
import test from "node:test";
import { applyEvent, newChat, partsFor } from "../app/agent-chat-model.js";

const feed = (...evs) => evs.reduce((c, ev) => applyEvent(c, ev), newChat());
const U = (used, size, more = {}) => ({ type: "usage", used, size, ...more });
const C = (model) => ({ type: "config", model, mode: "plan", held: {}, pending: {} });
const ring = (c) => [c.usage?.used ?? null, c.usage?.size ?? null];

test("подія без числа (ліміт плану до першої відповіді) не стирає відомих", () => {
  const c = feed(U(1000, 200000), U(null, null, { rate: { status: "allowed_warning" } }));
  assert.deepEqual(ring(c), [1000, 200000]);
  assert.deepEqual(c.usage.rate, { status: "allowed_warning" });
  assert.equal(feed(U(1000, 200000, { rate: { status: "x" } }), U(1100, 200000)).usage.rate, null, "ліміт, якого нова подія не назвала, не тягнеться далі");
});

test("після стиснення лічильник невідомий, доки потік не принесе новий; композер перемальовується", () => {
  const c = feed(U(150000, 200000), { type: "compacted" });
  assert.deepEqual(ring(c), [null, 200000]);
  assert.deepEqual(ring(feed(U(150000, 200000), { type: "compacted" }, U(null, 200000), U(30000, 200000))), [30000, 200000]);
  assert.deepEqual(partsFor("compacted"), ["chat", "composer"]);
});

test("інша модель — старий розмір вікна недійсний; та сама чи ще не відома — лишається", () => {
  assert.deepEqual(ring(feed(C("sonnet"), U(1000, 200000), C("opus"))), [1000, null]);
  assert.deepEqual(ring(feed(C("sonnet"), U(1000, 200000), C("sonnet"))), [1000, 200000]);
  assert.deepEqual(ring(feed(U(1000, 200000), C("opus"))), [1000, 200000]);
});
```

Create `tests/test_agent_ring.py`:

```python
"""Дані кільця контексту (C1): після стиснення старе число недійсне, після зміни моделі — старий розмір вікна, нульовий `usage` нічого не стирає."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app'))
import agent_events  # noqa: E402


class Ring(unittest.TestCase):
    def setUp(self):
        self.out = []
        self.n = agent_events.Normaliser(self.out.append, '/tmp/task', timer=lambda fn: type('T', (), {'cancel': lambda s: None})(), home='/nonexistent')

    def init(self, model):
        self.n.feed('line', {'type': 'system', 'subtype': 'init', 'model': model, 'slash_commands': [], 'tools': []})

    def said(self, tokens):
        self.n.feed('line', {'type': 'assistant', 'message': {'content': [], 'usage': {'input_tokens': tokens}}})

    def usage(self, size=None):
        o = {'type': 'result', 'subtype': 'success'}
        if size:
            o['modelUsage'] = {'contextWindow': size}
        self.n.feed('line', o)
        u = [e for e in self.out if e['type'] == 'usage'][-1]
        return u['used'], u['size']

    def test_after_a_compaction_the_old_count_is_gone_until_the_stream_brings_one(self):
        self.said(150000)
        self.assertEqual(self.usage(200000), (150000, 200000))
        self.n.feed('line', {'type': 'system', 'subtype': 'compact_boundary', 'compact_metadata': {'trigger': 'manual', 'pre_tokens': 150000}})
        self.assertEqual(self.usage(), (None, 200000))
        self.said(30000)
        self.assertEqual(self.usage(), (30000, 200000))

    def test_another_model_means_another_window(self):
        self.init('claude-sonnet-x')
        self.said(1000)
        self.assertEqual(self.usage(200000), (1000, 200000))
        self.init('claude-sonnet-x')
        self.assertEqual(self.usage(), (1000, 200000))
        self.init('claude-opus-x')
        self.assertEqual(self.usage(), (1000, None))

    def test_a_usage_of_zeros_is_not_an_empty_context(self):
        self.said(1000)
        self.said(0)
        self.assertEqual(self.usage(200000), (1000, 200000))


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Red**

`test_agent_ring.py`: 3 of 3 fail. `agent-ring.test.mjs`: 3 of 3 fail.

- [ ] **Step 3: The code**

**Edit 1: `app/agent-chat-model.js`**

Find (exactly once):

```js
    case "compacted": push({ kind: "compacted" }); break;
```

Replace with:

```js
    case "compacted": push({ kind: "compacted" }); if (chat.usage) chat.usage = { ...chat.usage, used: null }; break;
```

**Edit 2: `app/agent-chat-model.js`**

Find (exactly once):

```js
    case "config": chat.config = { sessionId: ev.sessionId || null, model: ev.model || null, mode: ev.mode || null, effort: ev.effort || null, held: obj(ev.held), pending: obj(ev.pending) }; break;
    case "usage": chat.usage = { used: ev.used, size: ev.size, cost: ev.cost || null, rate: ev.rate || null }; break;
```

Replace with:

```js
    case "config":
      if (chat.usage && chat.config?.model && ev.model && ev.model !== chat.config.model) chat.usage = { ...chat.usage, size: null };      // інша модель — інший розмір вікна
      chat.config = { sessionId: ev.sessionId || null, model: ev.model || null, mode: ev.mode || null, effort: ev.effort || null, held: obj(ev.held), pending: obj(ev.pending) };
      break;
    case "usage": chat.usage = { used: ev.used ?? chat.usage?.used ?? null, size: ev.size ?? chat.usage?.size ?? null, cost: ev.cost || null, rate: ev.rate || null }; break;
```

**Edit 3: `app/agent-chat-model.js`**

Find (exactly once):

```js
const COMPOSER_EVENTS = new Set(["turn", "state", "config", "reset", "history", "user", "usage"]);   // `usage` — через рядок про ліміт плану в примітці композера (B3a)
```

Replace with:

```js
const COMPOSER_EVENTS = new Set(["turn", "state", "config", "reset", "history", "user", "usage", "compacted"]);   // `usage` — рядок про ліміт плану (B3a) і кільце контексту; `compacted` — кільце
```

**Edit 4: `app/agent_events.py`**

Find (exactly once):

```python
        self._size = None
```

Replace with:

```python
        self._size = None
        self._model = None                  # модель останнього `init`: з іншою розмір вікна інший
```

**Edit 5: `app/agent_events.py`**

Find (exactly once):

```python
                return self._drifted()
            cmds = _commands(o.get('slash_commands') or [])
```

Replace with:

```python
                return self._drifted()
            model = o.get('model')
            if isinstance(model, str) and model != self._model:
                if self._model is not None:
                    self._size = None
                self._model = model
            cmds = _commands(o.get('slash_commands') or [])
```

**Edit 6: `app/agent_events.py`**

Find (exactly once):

```python
            m = o.get('compact_metadata') if isinstance(o.get('compact_metadata'), dict) else {}
```

Replace with:

```python
            m = o.get('compact_metadata') if isinstance(o.get('compact_metadata'), dict) else {}
            self._used = None               # старе число тепер брехня: нове принесе наступна відповідь
```

**Edit 7: `app/agent_events.py`**

Find (exactly once):

```python
                self._used = sum(x or 0 for x in n)
```

Replace with:

```python
                self._used = sum(x or 0 for x in n) or self._used      # самі нулі — службова відповідь, а не порожній контекст
```

- [ ] **Step 4: Green**

Both files, 3 and 3. Also `test_agent_events.py` and `agent-chat-model.test.mjs`: green.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" ring-used-survives-compaction ring-size-survives-model-change ring-first-init-drops-size ring-zeros-empty-the-context ring-web-null-overwrites ring-web-stale-after-compaction ring-web-stale-window ring-web-not-repainted
```

Expected: 8 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-chat-model.js app/agent_events.py tests/agent-ring.test.mjs tests/test_agent_ring.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "fix(agent): usage after compaction and a model change (C1 T3)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent_events.py tests/agent-ring.test.mjs tests/test_agent_ring.py
```

---

## Task 4: The list of conversations

**Size:** large. **Dedicated reviewer:** yes (deletion).

**What the designer gets:** the history button, the list, «Нова розмова», opening, deleting.

**Design.** `agent-history.js` is pure markup. The controller keeps `history`, the row being asked about and how many rows are shown (100, then
«Показати ще · N», so nothing is hidden silently). Switching closes the old stream, takes an empty chat model and, for an existing conversation, asks the
server to make it current BEFORE anything changes on screen. A send or a way change in flight blocks switching. A current conversation in which nothing was
said is reused by «Нова розмова». Delete is its own path with an inline question (`inline-confirm.js`); the older dialog of the «gone» card stays.

Keyboard and screen reader: the button is pressed while the list is open and the focus goes to «Назад»; rows are buttons, Tab reaches each row and then
its trash button, which shows on focus-within; a busy trash button stays focusable (`aria-disabled`) and its tooltip gives the reason; the question puts the
focus on «Скасувати»; after a delete the focus goes to the neighbouring row, or to «Нова розмова»; Escape closes the question, then the list, never the panel.

Search: the panel's search does not look into old conversations (H6). Typing in it from the chat tab moves to a pin tab, as before, and that closes the list.

- [ ] **Step 1: The tests**

Create `tests/agent-history-wiring.test.mjs`:

```js
/* Історія розмов у оболонці (C1): кнопка в шапці, Escape, фокус, картки над острівцем під переліком. Поведінка наживо — `tests/live/agent-history.test.mjs`. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { panelHTML, newUiState } from "../app/flow-edits-view.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");

test("кнопка режиму агента стоїть у шапці між пошуком і «Закрити»", () => {
  const model = { sections: { awaiting: [], queue: [], done: [], checks: [] }, empty: "none", markState: "idle", scope: null };
  const h = panelHTML(model, (k) => k, { ...newUiState(), tail: '<button data-agm-act="history"></button>' });
  const top = h.slice(h.indexOf('class="ag-top"'));
  assert.ok(top.indexOf('data-ag="search"') < top.indexOf('data-agm-act="history"'));
  assert.ok(top.indexOf('data-agm-act="history"') < top.indexOf('data-ag="close"'));
});

test("оболонка: шапка бере кнопку в контролера, кнопка й Escape ведуть у нього", () => {
  assert.match(src, /agentUi\.tail = agm \? agm\.headHTML\(\) : '';/);
  assert.match(src, /const sig = `\$\{agentUi\.lead\}\|\$\{agentUi\.statusHTML\}\|\$\{agentUi\.tab\}\|\$\{agentUi\.tail\}`;/);
  assert.match(src, /agentCards\.addEventListener\('click', \(e\) => \{ if \(agm && e\.target\.closest\?\.\('\[data-agm-act="history"\]'\)\) agm\.act\('history'\); \}\);/);
  assert.match(src, /if \(e\.key !== 'Escape' \|\| !agm\?\.historyOpen\(\) \|\| composerEl\.contains\(e\.target\)\) return;/);
});

test("під переліком чат не на екрані: картки запитів стають над острівцем; фокус і прокрутка — за переліком", () => {
  assert.match(src, /const chatVisible = agentOpen && agm\?\.tab\(\) === 'chat' && !agm\.historyOpen\(\);/);
  assert.match(src, /agmTakeFocus\(\);/);
  assert.match(src, /if \(isHist\) \{ if \(!wasHist\) el\.scrollTop = 0; \}/);
});
```

Create `tests/agent-history.test.mjs`:

```js
/* Історія розмов задачі (C1): розмітка переліку й дії контролера («Нова розмова», відкриття, видалення з питанням). */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { HISTORY_PAGE, historyHTML, listed } from "../app/agent-history.js";
import { createAgentMode } from "../app/agent-mode.js";

setLang("uk");
const at = (y, m, d, h = 12, min = 5) => Math.floor(new Date(y, m - 1, d, h, min).getTime() / 1000);
const NOW = new Date(2026, 11, 21, 15, 0).getTime();
const row = (id, more = {}) => ({ id, title: `T ${id}`, preview: `P ${id}`, updatedAt: at(2026, 12, 21), sessionId: "s", busy: null, pending: [], ...more });
const html = (o) => historyHTML({ rows: [], current: null, confirm: null, shown: HISTORY_PAGE, now: NOW, ...o });
const ids = (h) => [...h.matchAll(/class="agc-hrow__b"[^>]*data-chat="([^"]*)"/g)].map((m) => m[1]);

test("перелік: групи за датою, час чи дата, один рядок прев'ю, мітка поточної; порожня розмова не показана", () => {
  const h = html({ current: "a", rows: [row("a"), row("empty", { title: "", sessionId: null }), row("b", { updatedAt: at(2026, 12, 20, 9, 7) }), row("c", { updatedAt: at(2026, 12, 2) })] });
  assert.deepEqual(ids(h), ["a", "b", "c"]);
  assert.deepEqual([...h.matchAll(/class="agc-hist__day">([^<]*)</g)].map((m) => m[1]), ["Сьогодні", "Вчора", "Раніше"]);
  for (const x of ["12:05", "09:07", "02.12.2026", "T a", "P b"]) assert.ok(h.includes(x), x);
  assert.equal((h.match(/Поточна/g) || []).length, 1);
  assert.match(h, /data-chat="a"[^>]*aria-current="true"/);
  assert.match(h, /data-agm-act="history-back"/);
  assert.match(h, /data-agm-act="chat-new"/);
});

test("текст з чужих рядків екранується; розмова без назви, але зайнята, має запасну назву", () => {
  const h = html({ rows: [row("x", { title: "<img src=x>", preview: "\"><b>" }), row("y", { title: "", sessionId: null, busy: "queued" })] });
  assert.doesNotMatch(h, /<img|<b>/);
  assert.match(h, /&lt;img/);
  assert.match(h, /Без назви/);
  assert.equal(listed({ title: "", sessionId: null, busy: null }), false);
});

test("стан рядка сказано; зайнятий рядок не видаляється й каже чому", () => {
  const h = html({ rows: [row("run", { busy: "running" }), row("q", { busy: "queued" }), row("ask", { busy: "running", pending: [{ type: "permission" }] }), row("idle")] });
  for (const x of ["Працює", "У черзі", "Чекає на вас"]) assert.ok(h.includes(x), x);
  const del = (id) => h.match(new RegExp(`<button[^>]*data-agm-act="hist-del"[^>]*data-chat="${id}"[^>]*>`))[0];
  for (const id of ["run", "q", "ask"]) assert.match(del(id), /aria-disabled="true"/, id);
  assert.match(del("run"), /data-tip="[^"]+"/);
  assert.doesNotMatch(del("idle"), /aria-disabled/);
  assert.doesNotMatch(del("run"), /\sdisabled[\s>=]/, "кнопка лишається в порядку Tab, щоб причину можна було прочитати");
});

test("питання перед видаленням стоїть у рядку; безпечна кнопка перша", () => {
  const h = html({ rows: [row("a"), row("b")], confirm: "b" });
  assert.match(h, /Видалити\?/);
  assert.ok(h.indexOf('data-agm-act="hist-del-no"') < h.indexOf('data-agm-act="hist-del-yes"'));
  assert.match(h, /data-agm-act="hist-del-yes" data-chat="b"/);
  assert.equal((h.match(/data-agm-act="hist-del"/g) || []).length, 1, "у рядку з питанням кошика нема");
});

test("порожній перелік і великий перелік: нічого не ховається мовчки", () => {
  assert.match(html({}), /Розмов ще немає/);
  const rows = Array.from({ length: HISTORY_PAGE + 7 }, (_, i) => row("r" + i));
  const h = html({ rows });
  assert.equal(ids(h).length, HISTORY_PAGE);
  assert.match(h, /data-agm-act="hist-more"[^>]*>(?:(?!<\/button>).)*7/s);
  assert.equal(ids(html({ rows, shown: HISTORY_PAGE * 2 })).length, HISTORY_PAGE + 7);
});

// ---------- контролер ----------
function fake({ chats = [], current = "c1", failOn = null, failCode = "busy" } = {}) {
  const calls = [];
  const rows = chats.map((c) => ({ ...c }));
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({ way: "inside" }),
    taskGet: async (_t, p) => { calls.push(["get", p]); return p === "chats" ? { chats: rows.map((c) => ({ ...c })), current, way: "inside" } : { pending: ["p1"], turns: [] }; },
    taskPost: async (_t, p, b) => {
      calls.push(["post", p, b]);
      if (failOn === `${p}:${b.action || ""}`) { const e = new Error("x"); e.code = failCode; throw e; }
      if (p === "chat" && b.action === "new") return { chat: row("new", { title: "", preview: "", sessionId: null }) };
      if (p === "chat" && b.action === "delete") rows.splice(rows.findIndex((c) => c.id === b.chat), 1);
      return {};
    },
    stream: (_t, c) => { calls.push(["stream", c]); return () => { calls.push(["closed", c]); }; },
  };
  return { client, calls, rows, posts: () => calls.filter((x) => x[0] === "post").map((x) => [x[1], x[2].action || "", x[2].chat || ""]) };
}
const boot = async (f, extra = {}) => { const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, ...extra }); await c.init(); c.setShown(true); return c; };
const CHATS = [row("c1"), row("c2"), row("c3", { busy: "running" })];

test("кнопка відкриває перелік замість чату, композер лишається; друге натискання й «Назад» вертають чат", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  assert.match(c.headHTML(), /data-agm-act="history"[^>]*aria-pressed="false"/);
  await c.act("history");
  assert.equal(c.historyOpen(), true);
  assert.match(c.headHTML(), /aria-pressed="true"/);
  assert.match(c.bodyHTML(), /agc-hist/);
  assert.match(c.composerHTML({}), /data-agm="composer"/);
  assert.equal(c.state.focus, '[data-agm-act="history-back"]');
  await c.act("history-back");
  assert.doesNotMatch(c.bodyHTML(), /agc-hist/);
  assert.equal(c.state.focus, '[data-agm-act="history"]');
  await c.act("history"); await c.act("history");
  assert.equal(c.historyOpen(), false);
  await c.act("history"); await c.act("tab", { value: "open" });
  assert.equal(c.historyOpen(), false, "інша вкладка закриває перелік");
});

test("«Нова розмова»: нова — лише коли поточна вже має повідомлення; пачка й чернетка лишаються", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  c.setText("draft");
  await c.act("history");
  await c.act("chat-new");
  assert.deepEqual(f.posts().at(-1), ["chat", "new", ""]);
  assert.equal(c.state.chatId, "new");
  assert.equal(c.historyOpen(), false);
  assert.equal(c.state.text, "draft");
  assert.deepEqual(c.state.batch.pending, ["p1"]);
  assert.ok(f.calls.some((x) => x[0] === "closed" && x[1] === "c1"), "потік старої розмови закрито");
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "new"));
  const before = f.posts().length;
  await c.act("history"); await c.act("chat-new");
  assert.equal(f.posts().length, before, "порожня поточна розмова переюзана: порожні не плодяться");
  assert.equal(c.historyOpen(), false);
});

test("відкрити іншу розмову: сервер робить її поточною, потік перемикається; та сама — лише закрити перелік", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history");
  await c.act("chat-open", { chat: "c1" });
  assert.equal(c.historyOpen(), false);
  const n = f.posts().length;
  await c.act("history");
  await c.act("chat-open", { chat: "c2" });
  assert.deepEqual(f.posts().slice(n), [["chat", "open", "c2"]]);
  assert.equal(c.state.chatId, "c2");
  assert.equal(f.calls.filter((x) => x[0] === "stream").at(-1)[1], "c2");
  assert.equal(c.historyOpen(), false);
});

test("відкрити вже видалену в іншому вікні: перелік лишається й перечитується, причину названо", async () => {
  const f = fake({ chats: CHATS, failOn: "chat:open", failCode: "not-found" });
  const c = await boot(f);
  await c.act("history");
  await c.act("chat-open", { chat: "c2" });
  assert.equal(c.historyOpen(), true);
  assert.equal(c.state.chatId, "c1", "поточна не змінилась");
  assert.equal(c.state.error, "not-found");
});

test("видалення: спершу питання; «Скасувати» нічого не шле; підтвердження шле id названого рядка; зайнятий не питається", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history");
  await c.act("hist-del", { chat: "c3" });
  assert.equal(c.state.histConfirm, null, "зайнята розмова");
  await c.act("hist-del", { chat: "c2" });
  assert.equal(c.state.histConfirm, "c2");
  assert.equal(c.state.focus, ".cfm-no");
  await c.act("hist-del-no", { chat: "c2" });
  assert.equal(c.state.histConfirm, null);
  assert.equal(c.state.focus, '[data-agm-act="hist-del"][data-chat="c2"]');
  const n = f.posts().length;
  await c.act("hist-del-yes", { chat: "c2" });
  assert.equal(f.posts().length, n, "без питання — нічого");
  await c.act("hist-del", { chat: "c2" }); await c.act("hist-del-yes", { chat: "c2" });
  assert.deepEqual(f.posts().at(-1), ["chat", "delete", "c2"]);
  assert.equal(c.historyOpen(), true);
  assert.equal(c.state.chatId, "c1");
  assert.equal(c.state.focus, '[data-agm-act="chat-open"][data-chat="c3"]', "фокус — на наступний рядок");
});

test("видалити поточну: панель лишається без розмови; відмова «busy» названа й поточну не скидає", async () => {
  const f = fake({ chats: [row("c1")] });
  const c = await boot(f);
  await c.act("history");
  await c.act("hist-del", { chat: "c1" }); await c.act("hist-del-yes", { chat: "c1" });
  assert.equal(c.state.chatId, null);
  assert.equal(c.state.focus, '[data-agm-act="chat-new"]');
  const g = fake({ chats: CHATS, failOn: "chat:delete" });
  const d = await boot(g);
  await d.act("history");
  await d.act("hist-del", { chat: "c1" }); await d.act("hist-del-yes", { chat: "c1" });
  assert.equal(d.state.chatId, "c1");
  assert.equal(d.state.error, "busy");
  assert.equal(d.state.histConfirm, null);
});

test("відправка з відкритим переліком показує чат", async () => {
  const f = fake({ chats: CHATS });
  const c = await boot(f);
  await c.act("history");
  c.setText("go");
  await c.act("send");
  assert.equal(c.historyOpen(), false);
});
```

**Edit 1: `tests/agent-mode-css.test.mjs`**

Find (exactly once):

```js
for (const f of ["app/agent-views.js", "app/agent-render.js"]) {
```

Replace with:

```js
for (const f of ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js"]) {
```

**Edit 2: `tests/agent-mode-css.test.mjs`**

Find (exactly once):

```js
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
```

Replace with:

```js
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
```

**Edit 3: `tests/island-cards-wiring.test.mjs`**

Find (exactly once):

```js
  assert.match(p, /const chatVisible = agentOpen && agm\?\.tab\(\) === 'chat';/, "картки в чаті, коли чат на екрані (панель на вкладці «Чат»), а не щоразу, коли панель відкрита");
```

Replace with:

```js
  assert.match(p, /const chatVisible = agentOpen && agm\?\.tab\(\) === 'chat' && !agm\.historyOpen\(\);/, "картки в чаті, коли чат на екрані (панель на вкладці «Чат», не перелік розмов), а не щоразу, коли панель відкрита");
```

- [ ] **Step 2: Red**

`agent-history.test.mjs`: the file fails to load (no module). `agent-history-wiring.test.mjs`: 3 of 3 fail. `island-cards-wiring.test.mjs`: 1 of 17 fails.
`agent-mode-css.test.mjs`: fails to load.

- [ ] **Step 3: The code**

Create `app/agent-history.js`:

```js
// Історія розмов задачі (C1): перелік замість чату (спека §8, рішення H1–H6). Чистий модуль: ні DOM, ні мережі; назви й прев'ю — чужі рядки, тож кожен екранується.
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { confirmHTML } from "./inline-confirm.js";

/** Скільки рядків малюється разом; решта — за кнопкою «Показати ще · N» (розмов на задачу стеля не обмежує). */
export const HISTORY_PAGE = 100;
/** Порожню розмову (ні повідомлення, ні сесії, ні ходу) не показуємо. */
export const listed = (row) => !!(row && typeof row.id === "string" && (row.title || row.sessionId || row.busy));

const two = (n) => String(n).padStart(2, "0");
const dayStart = (ms) => new Date(ms).setHours(0, 0, 0, 0);
/** `today` · `yesterday` · `older` за місцевим календарем (не за «24 годинами»). */
export function dayGroup(ms, now) {
  const today = dayStart(now);
  if (ms >= today) return "today";
  return ms >= dayStart(today - 1) ? "yesterday" : "older";
}
const GROUPS = Object.freeze({ today: "agmHistToday", yesterday: "agmHistYesterday", older: "agmHistOlder" });
const stamp = (ms, group) => { const d = new Date(ms); return group === "older" ? `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}` : `${two(d.getHours())}:${two(d.getMinutes())}`; };
/** Що з розмовою зараз: чекає відповіді дизайнера, працює, стоїть у черзі. */
const stateKey = (row) => (Array.isArray(row.pending) && row.pending.length ? "agmHistWaiting" : row.busy === "running" ? "agmHistWorking" : row.busy === "queued" ? "agmHistQueued" : "");
const tag = (text, kind) => `<span class="agc-hrow__tag" data-kind="${kind}">${esc(text)}</span>`;

function deleteHTML(row, confirm) {
  const id = esc(row.id);
  if (confirm === row.id) return confirmHTML({ title: tr("agmHistAsk"), no: tr("agmHistCancel"), yes: tr("agmHistDelete"),
    noAttrs: `data-agm-act="hist-del-no" data-chat="${id}"`, yesAttrs: `data-agm-act="hist-del-yes" data-chat="${id}"` });
  /* Зайнята розмова: кнопка лишається в порядку Tab (`aria-disabled`, не `disabled`), щоб причину можна було прочитати. */
  return buttonHTML({ label: tr("agmHistDelete"), icon: "trash", iconOnly: true, kind: "ghost", size: "xs",
    attrs: `data-agm-act="hist-del" data-chat="${id}"${row.busy ? ` aria-disabled="true" data-tip="${esc(tr("agmHistBusy"))}"` : ""}` });
}

function rowHTML(row, { current, confirm, group, ms }) {
  const id = esc(row.id), state = stateKey(row), here = row.id === current;
  return `<li class="agc-hrow"${confirm === row.id ? ' data-confirm="1"' : ""}>`
    + `<button type="button" class="agc-hrow__b" data-agm-act="chat-open" data-chat="${id}"${here ? ' aria-current="true"' : ""}>`
    + `<span class="agc-hrow__t">${esc(row.title || tr("agmHistUntitled"))}</span>`
    + `<span class="agc-hrow__m">${state ? tag(tr(state), "state") : ""}${here ? tag(tr("agmHistCurrent"), "current") : ""}<span>${esc(stamp(ms, group))}</span></span>`
    + `<span class="agc-hrow__p">${esc(row.preview || "")}</span></button>`
    + deleteHTML(row, confirm) + "</li>";
}

/** `rows` — рядки `chats` (сервер віддає їх свіжими першими); `current` — розмова на екрані; `confirm` — id рядка з питанням; `shown` — стеля рядків. */
export function historyHTML({ rows = [], current = null, confirm = null, shown = HISTORY_PAGE, now = Date.now() } = {}) {
  const all = (Array.isArray(rows) ? rows : []).filter(listed);
  const head = `<div class="agc-hist__h">${buttonHTML({ label: tr("agmHistBack"), icon: "chevleft", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="history-back"' })}`
    + `<h2 class="agc-hist__name">${esc(tr("agmHistHead"))}</h2>${buttonHTML({ label: tr("agmHistNew"), icon: "plus", kind: "line", size: "sm", attrs: 'data-agm-act="chat-new"' })}</div>`;
  const groups = [];
  for (const row of all.slice(0, shown)) {
    const ms = (Number(row.updatedAt) || 0) * 1000, group = dayGroup(ms, now);
    if (!groups.length || groups[groups.length - 1].group !== group) groups.push({ group, items: [] });
    groups[groups.length - 1].items.push(rowHTML(row, { current, confirm, group, ms }));
  }
  const body = groups.map((g) => `<h3 class="agc-hist__day">${esc(tr(GROUPS[g.group]))}</h3><ul class="agc-hist__list">${g.items.join("")}</ul>`).join("");
  const rest = all.length - shown;
  const more = rest > 0 ? buttonHTML({ label: tr("agmHistMore", rest), kind: "ghost", size: "sm", attrs: 'data-agm-act="hist-more"' }) : "";
  return `<section class="agc-hist" aria-label="${esc(tr("agmHistHead"))}">${head}${body || `<p class="agc-hist__none">${esc(tr("agmHistEmpty"))}</p>`}${more}</section>`;
}
```

**Edit 4: `app/agent-mode.css`**

Find (exactly once):

```css
.agc-res--back .agc-res__s,.agc-res--deleted .agc-res__s{color:var(--ds-fg-3)}
```

Replace with:

```css
.agc-res--back .agc-res__s,.agc-res--deleted .agc-res__s{color:var(--ds-fg-3)}
.agc-hist{display:flex;flex-direction:column;gap:var(--ds-g-2);padding:var(--ds-g-3) var(--ds-g-4)}
.agc-hist__h{display:flex;align-items:center;gap:var(--ds-g-3)}
.agc-hist__name{flex:1;min-width:0;margin:0;color:var(--ds-fg-1);font-size:var(--ds-fs-3);font-weight:var(--ds-fw-2)}
.agc-hist__day{margin:var(--ds-g-3) 0 0;padding:0 var(--ds-g-3);color:var(--ds-fg-3);font-size:var(--ds-fs-2);font-weight:var(--ds-fw-2)}
.agc-hist__list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--ds-g-1)}
.agc-hist__none{margin:var(--ds-g-5) var(--ds-g-3);color:var(--ds-fg-3);font-size:var(--ds-fs-3)}
.agc-hrow{display:flex;align-items:flex-start;gap:var(--ds-g-2)}
.agc-hrow[data-confirm]{flex-direction:column;align-items:stretch}
.agc-hrow__b{flex:1;min-width:0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--ds-g-1) var(--ds-g-3);padding:var(--ds-g-3);border:0;border-radius:var(--ds-r-2);background:none;color:var(--ds-fg-1);font:inherit;font-size:var(--ds-fs-3);text-align:left;cursor:pointer}
.agc-hrow__b:hover{background:var(--ds-hover)}
.agc-hrow__b:focus-visible{outline:2px solid var(--ds-focus);outline-offset:-1px}
.agc-hrow__b[aria-current="true"]{background:var(--ds-bg-sunken)}
.agc-hrow__t,.agc-hrow__p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agc-hrow__m{display:flex;align-items:center;gap:var(--ds-g-2);color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agc-hrow__tag{color:var(--ds-fg-2)}
.agc-hrow__tag[data-kind="state"]{color:var(--ds-fg-1);font-weight:var(--ds-fw-2)}
.agc-hrow__p{grid-column:1/-1;color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agc-hrow>.ds-btn{opacity:0;margin-top:var(--ds-g-3)}
.agc-hrow:is(:hover,:focus-within)>.ds-btn{opacity:1}
.agc-hrow>.ds-btn[aria-disabled="true"]{color:var(--ds-fg-4);cursor:default}
@media (pointer:coarse){.agc-hrow>.ds-btn{opacity:1;min-width:var(--ds-h-3);min-height:var(--ds-h-3)}}
```

**Edit 5: `app/agent-mode.js`**

Find (exactly once):

```js
import { createContextStore } from "./context-store.js";
```

Replace with:

```js
import { createContextStore } from "./context-store.js";
import { HISTORY_PAGE, historyHTML, listed } from "./agent-history.js";
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
```

**Edit 6: `app/agent-mode.js`**

Find (exactly once):

```js
export const POLL_MIN_MS = 4000;                                // `poll()` ходить на сервер не частіше: його кличе таймер острівця
```

Replace with:

```js
export const POLL_MIN_MS = 4000;                                // `poll()` ходить на сервер не частіше: його кличе таймер острівця
const HIST_ACTS = new Set(["history", "history-back", "chat-new", "chat-open", "hist-del", "hist-del-no", "hist-del-yes", "hist-more"]);
```

**Edit 7: `app/agent-mode.js`**

Find (exactly once):

```js
    tab: "chat", counts: {}, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
```

Replace with:

```js
    tab: "chat", counts: {}, history: false, histConfirm: null, histShown: HISTORY_PAGE, focus: null, switching: false, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
```

**Edit 8: `app/agent-mode.js`**

Find (exactly once):

```js
  })()));
```

Replace with:

```js
  })()));
  /* ---------- історія розмов (C1) ---------- */
  const q = (id) => String(id).replace(/["\\]/g, "\\$&");                    // id у селекторі фокуса
  const rowById = (id) => st.chats.find((c) => c && c.id === id) || null;
  function closeHistory(focus = true) {
    if (!st.history) return;
    st.history = false; st.histConfirm = null; st.error = null;
    if (focus) st.focus = '[data-agm-act="history"]';
  }
  /** Перелік перечитується, поки відкритий: інше вікно могло створити чи видалити розмову. Перемальовка — лише коли він справді змінився. */
  async function refreshHistory() {
    const before = JSON.stringify(st.chats);
    try { await reloadChats(); } catch (e) { swallow(e); return; }
    if (JSON.stringify(st.chats) !== before) changed(["chat", "composer"]);
  }
  /** Розмова на екрані, в якій ще нічого не сказано: «Нова розмова» її переюзає, а не плодить порожні. */
  const unused = () => !st.chatId || (!st.chat.rows.length && !listed(rowById(st.chatId)));
  /** Інша розмова стає тією, що на екрані: старий потік закрито, модель чату порожня, пачка, вибране й чернетка задачі лишаються. */
  function switchTo(id) {
    closeStream(); st.chatId = id; st.chat = newChat(); seedOpening();
    st.history = false; st.histConfirm = null; st.sendError = null; st.error = null;
  }
  async function newConversation() {
    if (unused()) { closeHistory(); return; }
    await guard(async () => {
      const r = await client.taskPost(task, "chat", { action: "new" });
      st.chats = [r.chat, ...st.chats.filter((c) => c && c.id !== r.chat.id)];
      switchTo(r.chat.id);
      seed();
      ensureStream(false);
    });
  }
  async function openConversation(id) {
    if (id === st.chatId) { closeHistory(); reopenIfClosed(); return; }
    await guard(async () => {
      await client.taskPost(task, "chat", { action: "open", chat: id });      // сервер робить її поточною й підіймає; відмова нічого не перемикає
      switchTo(id);
      openedChats.add(id);
      await openStream();
    });
    if (st.error === "not-found") { const why = st.error; await refreshHistory(); st.error = why; }
  }
  async function deleteConversation(id) {
    const order = st.chats.filter(listed).map((c) => c.id), at = order.indexOf(id);
    let gone = false;
    await guard(async () => {
      try { await client.taskPost(task, "chat", { action: "delete", chat: id }); gone = true; }
      catch (e) { if (e && e.code === "not-found") gone = true; else throw e; }      // інше вікно вже видалило
    });
    st.histConfirm = null;
    if (!gone) { const why = st.error; await refreshHistory(); st.error = why; return; }
    st.chats = st.chats.filter((c) => c && c.id !== id);
    if (id === st.chatId) { closeStream(); st.chatId = null; st.chat = newChat(); seedOpening(); }
    const next = order[at + 1] ?? order[at - 1];
    st.focus = next ? `[data-agm-act="chat-open"][data-chat="${q(next)}"]` : '[data-agm-act="chat-new"]';
    await refreshHistory();
  }
  async function historyAct(name, data) {
    const id = typeof data.chat === "string" ? data.chat : "";
    switch (name) {
      case "history":
        if (st.history) { closeHistory(); reopenIfClosed(); break; }
        if (st.way !== "inside" || !usable()) return;
        st.tab = "chat"; st.history = true; st.histConfirm = null; st.histShown = HISTORY_PAGE; st.error = null;
        st.focus = '[data-agm-act="history-back"]';
        changed(["head", "chat", "composer"]);
        await refreshHistory();
        return;
      case "history-back": closeHistory(); reopenIfClosed(); break;
      case "chat-new": case "chat-open": case "hist-del-yes": {
        if (st.switching || st.sending || st.waying) return;              // відправка в дорозі несе id розмови: під нею не перемикаємо
        if (name === "hist-del-yes" && st.histConfirm !== id) return;
        st.switching = true;
        try { if (name === "chat-new") await newConversation(); else if (name === "chat-open") await openConversation(id); else await deleteConversation(id); }
        finally { st.switching = false; }
        break;
      }
      case "hist-del": {
        const row = rowById(id);
        if (!row || row.busy) return;
        st.histConfirm = id; st.error = null; st.focus = ".cfm-no";
        break;
      }
      case "hist-del-no": st.histConfirm = null; st.focus = `[data-agm-act="hist-del"][data-chat="${q(id)}"]`; break;
      case "hist-more": {
        const next = st.chats.filter(listed)[st.histShown];
        st.histShown += HISTORY_PAGE;
        if (next) st.focus = `[data-agm-act="chat-open"][data-chat="${q(next.id)}"]`;
        break;
      }
    }
    changed();
  }
```

**Edit 9: `app/agent-mode.js`**

Find (exactly once):

```js
      if (!ev.replay && RELOAD_BATCH.has(ev.type)) reloadBatch();
```

Replace with:

```js
      if (!ev.replay && RELOAD_BATCH.has(ev.type)) { reloadBatch(); if (st.history && ev.type === "turn") refreshHistory(); }
```

**Edit 10: `app/agent-mode.js`**

Find (exactly once):

```js
      st.polledAt = now();
```

Replace with:

```js
      st.polledAt = now();
      if (st.history) await refreshHistory();
```

**Edit 11: `app/agent-mode.js`**

Find (exactly once):

```js
    statusBarHTML: () => (st.way === "inside" ? statusHTML({ tab: st.tab, counts: st.counts }) : ""),
```

Replace with:

```js
    statusBarHTML: () => (st.way === "inside" ? statusHTML({ tab: st.tab, counts: st.counts }) : ""),
    /** Кнопка історії в шапці панелі (між пошуком і «Закрити»): лише «Тут» з готовим середовищем. */
    headHTML: () => (st.way === "inside" && usable() ? `<button class="ag-ib" type="button" data-agm-act="history" aria-pressed="${st.history}" title="${esc(tr("agmHistory"))}" aria-label="${esc(tr("agmHistory"))}">${ico("clock", 16)}</button>` : ""),
    historyOpen: () => st.history && st.way === "inside",
```

**Edit 12: `app/agent-mode.js`**

Find (exactly once):

```js
      if (!ready()) return (st.runtime || st.loaded ? runtimeRowHTML(st.runtime) : "") + line;
```

Replace with:

```js
      if (!ready()) return (st.runtime || st.loaded ? runtimeRowHTML(st.runtime) : "") + line;
      if (st.history) return historyHTML({ rows: st.chats, current: st.chatId, confirm: st.histConfirm, shown: st.histShown, now: now() }) + line;
```

**Edit 13: `app/agent-mode.js`**

Find (exactly once):

```js
      if (name === "tab") { st.tab = TABS.has(data.value) ? data.value : "chat"; changed(["head"]); if (st.tab === "chat") reopenIfClosed(); return; }
      if (name === "silent-wait") { dismissSilent(st.chat); changed(["chat"]); return; }
      if (dead) { if (name === "way") changed(["head"]); return; }
```

Replace with:

```js
      if (name === "tab") { closeHistory(false); st.tab = TABS.has(data.value) ? data.value : "chat"; changed(["head"]); if (st.tab === "chat") reopenIfClosed(); return; }
      if (name === "silent-wait") { dismissSilent(st.chat); changed(["chat"]); return; }
      if (dead) { if (name === "way") changed(["head"]); return; }
      if (HIST_ACTS.has(name)) { await historyAct(name, data); return; }    // інші дії лишаються без зайвого очікування: охоронці подвійного кліку синхронні
      if (name === "way" || name === "send") closeHistory(false);                 // відправлене має бути видно
```

**Edit 14: `app/app.js`**

Find (exactly once):

```js
  const chatVisible = agentOpen && agm?.tab() === 'chat';
```

Replace with:

```js
  const chatVisible = agentOpen && agm?.tab() === 'chat' && !agm.historyOpen();
```

**Edit 15: `app/app.js`**

Find (exactly once):

```js
  const sig = `${agentUi.lead}|${agentUi.statusHTML}|${agentUi.tab}`;
```

Replace with:

```js
  const sig = `${agentUi.lead}|${agentUi.statusHTML}|${agentUi.tab}|${agentUi.tail}`;
```

**Edit 16: `app/app.js`**

Find (exactly once):

```js
  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); return; }
  if (ps.has('chat')) agmPaintChat();
  if (ps.has('composer')) agmPaintComposer();
```

Replace with:

```js
  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); agmTakeFocus(); return; }
  if (ps.has('chat')) agmPaintChat();
  if (ps.has('composer')) agmPaintComposer();
  agmTakeFocus();
```

**Edit 17: `app/app.js`**

Find (exactly once):

```js
  agentUi.lead = agm ? agm.leadHTML() : '';
```

Replace with:

```js
  agentUi.lead = agm ? agm.leadHTML() : '';
  agentUi.tail = agm ? agm.headHTML() : '';
```

**Edit 18: `app/app.js`**

Find (exactly once):

```js
  el.innerHTML = agm.bodyHTML();
```

Replace with:

```js
  const wasHist = !!el.querySelector('.agc-hist');
  el.innerHTML = agm.bodyHTML();
  const isHist = !!el.querySelector('.agc-hist');
```

**Edit 19: `app/app.js`**

Find (exactly once):

```js
  if (near) el.scrollTop = el.scrollHeight;
  agmRefocus(fk);
```

Replace with:

```js
  if (isHist) { if (!wasHist) el.scrollTop = 0; }      // перелік відкривається згори й не тікає вниз на перемальовці
  else if (near || wasHist) el.scrollTop = el.scrollHeight;
  agmRefocus(fk);
}
/** Куди контролер просить поставити фокус (перелік розмов відкрився, рядок видалено, перелік закрито): знімається, щойно елемент намальовано. */
function agmTakeFocus() {
  const sel = agm?.state.focus;
  if (!sel) return;
  const el = agentEl.querySelector(sel);
  if (!el) return;
  agm.state.focus = null;
  el.focus();
```

**Edit 20: `app/app.js`**

Find (exactly once):

```js
agentHost.addEventListener('click', agmOnClick(agentHost));
```

Replace with:

```js
agentHost.addEventListener('click', agmOnClick(agentHost));
/* Кнопка історії живе в шапці панелі (`ui.tail`), поза хостом чату. Escape з переліку вертає в чат, з питання про видалення — лише знімає питання. */
agentCards.addEventListener('click', (e) => { if (agm && e.target.closest?.('[data-agm-act="history"]')) agm.act('history'); });
agentEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !agm?.historyOpen() || composerEl.contains(e.target)) return;
  e.preventDefault();
  e.stopPropagation();
  const asked = agm.state.histConfirm;
  agm.act(asked ? 'hist-del-no' : 'history-back', asked ? { chat: asked } : {});
});
```

**Edit 21: `app/flow-edits-view.js`**

Find (exactly once):

```js
  const top = `<div class="ag-top">${mark}${head}${lead}<button class="ag-ib" type="button" data-ag="search" title="${esc(t("agSearch"))}" aria-label="${esc(t("agSearch"))}">${ico("search", 16)}</button>`
```

Replace with:

```js
  const top = `<div class="ag-top">${mark}${head}${lead}<button class="ag-ib" type="button" data-ag="search" title="${esc(t("agSearch"))}" aria-label="${esc(t("agSearch"))}">${ico("search", 16)}</button>`
    + (typeof ui.tail === "string" ? ui.tail : "")                      // кнопка режиму агента між пошуком і «Закрити» (історія розмов)
```

**Edit 22: `app/i18n.js`**

Find (exactly once):

```js
  agmAfterTurn: 'з наступного ходу',
```

Replace with:

```js
  agmAfterTurn: 'з наступного ходу',
  agmHistory: 'Розмови',
  agmHistHead: 'Розмови цієї задачі',
  agmHistNew: 'Нова розмова',
  agmHistBack: 'Назад',
  agmHistCurrent: 'Поточна',
  agmHistWorking: 'Працює',
  agmHistQueued: 'У черзі',
  agmHistWaiting: 'Чекає на вас',
  agmHistDelete: 'Видалити розмову',
  agmHistAsk: 'Видалити?',
  agmHistCancel: 'Скасувати',
  agmHistBusy: 'Спершу дочекайтесь кінця ходу чи зніміть його з черги',
  agmHistToday: 'Сьогодні',
  agmHistYesterday: 'Вчора',
  agmHistOlder: 'Раніше',
  agmHistEmpty: 'Розмов ще немає',
  agmHistUntitled: 'Без назви',
  agmHistMore: (n) => `Показати ще · ${n}`,
```

**Edit 23: `app/i18n.js`**

Find (exactly once):

```js
  agmAfterTurn: 'from the next turn',
```

Replace with:

```js
  agmAfterTurn: 'from the next turn',
  agmHistory: 'Conversations',
  agmHistHead: 'Conversations of this task',
  agmHistNew: 'New conversation',
  agmHistBack: 'Back',
  agmHistCurrent: 'Current',
  agmHistWorking: 'Working',
  agmHistQueued: 'Queued',
  agmHistWaiting: 'Waiting for you',
  agmHistDelete: 'Delete conversation',
  agmHistAsk: 'Delete?',
  agmHistCancel: 'Cancel',
  agmHistBusy: 'Wait for the turn to end or take it out of the queue first',
  agmHistToday: 'Today',
  agmHistYesterday: 'Yesterday',
  agmHistOlder: 'Earlier',
  agmHistEmpty: 'No conversations yet',
  agmHistUntitled: 'Untitled',
  agmHistMore: (n) => `Show more · ${n}`,
```

- [ ] **Step 4: Green**

12, 3, 17 and 7, all pass. Also `agent-mode.test.mjs`, `flow-edits-view.test.mjs`, `pin-tones-wiring.test.mjs`, the `i18n*` and `island-*` files: green.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" list-shows-empty list-title-raw list-preview-raw list-older-shows-time list-yesterday-is-older list-busy-deletable list-waiting-says-working list-uncapped list-cap-silent list-ctl-empty-chats-pile list-ctl-old-stream-stays list-ctl-switch-before-answer list-ctl-busy-asked list-ctl-delete-unasked list-ctl-refusal-drops-chat list-ctl-current-deleted-kept list-ctl-tab-keeps-list list-ctl-send-keeps-list list-head-after-close list-shell-cards-hidden list-shell-scroll-to-bottom
```

Expected: 21 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-history.js app/agent-mode.css app/agent-mode.js app/app.js app/flow-edits-view.js app/i18n.js tests/agent-history-wiring.test.mjs tests/agent-history.test.mjs tests/agent-mode-css.test.mjs tests/island-cards-wiring.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(web): conversations of the task, new and delete (C1 T4)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent-history.js app/agent-mode.css app/agent-mode.js app/app.js app/flow-edits-view.js app/i18n.js tests/agent-history-wiring.test.mjs tests/agent-history.test.mjs tests/agent-mode-css.test.mjs tests/island-cards-wiring.test.mjs
```

---

## Task 5: A conversation that is not on screen

**Size:** medium. **Dedicated reviewer:** no.

**What the designer gets:** the line «Розмова «…» чекає на вашу відповідь» with «Відкрити», a queue line that names its conversation and counts the rest,
a toast that opens the asking conversation.

**Design.** The shell already polls `GET asks` every 5 s; it now also hands the list to the controller, which keeps only requests of this space and task
whose conversation is not the one on screen. «Відкрити» of the toast asks the controller of that task, or remembers the wish until the controller of the
task is created. Titles are cut by code points and escaped.

- [ ] **Step 1: The tests**

Create `tests/agent-elsewhere.test.mjs`:

```js
/* Інша розмова тієї ж задачі (C1): її запит і її хід у черзі видно з розмови, що на екрані, і до них одна кнопка. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { composerParts, queueRowHTML } from "../app/agent-views.js";
import { createAgentMode } from "../app/agent-mode.js";

setLang("uk");
const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const row = (id, title) => ({ id, title, preview: "", updatedAt: 1, sessionId: "s", busy: null, pending: [] });
const ask = (chat, more = {}) => ({ space: "S", task: "a", chat, request: "r1", type: "permission", title: "x", ...more });

function fake({ turns = [] } = {}) {
  const calls = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({ way: "inside" }),
    taskGet: async (_t, p) => (p === "chats" ? { chats: [row("c1", "Перша"), row("c2", "Друга <b>")], current: "c1", way: "inside" } : { pending: [], turns }),
    taskPost: async (_t, p, b) => { calls.push([p, b.action || "", b.chat || ""]); return {}; },
    stream: () => () => {},
  };
  return { client, calls };
}
const boot = async (f) => { const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} }); await c.init(); return c; };
const queueOf = (c) => c.composerParts({}).queue;

test("запит іншої розмови тієї ж задачі названо над композером, і кнопка відкриває саме її", async () => {
  const f = fake();
  const c = await boot(f);
  assert.equal(queueOf(c), "");
  c.setAsks([ask("c2")]);
  const h = queueOf(c);
  assert.match(h, /Друга &lt;b&gt;/);
  assert.doesNotMatch(h, /<b>/);
  assert.match(h, /role="status"/);
  assert.match(h, /data-agm-act="chat-open" data-chat="c2"/);
  await c.act("chat-open", { chat: "c2" });
  assert.equal(c.state.chatId, "c2");
  assert.equal(queueOf(c), "", "вона вже на екрані: картка в чаті");
});

test("свій запит, чужа задача й чужий простір банера не дають", async () => {
  const c = await boot(fake());
  c.setAsks([ask("c1"), ask("c2", { task: "other" }), ask("c2", { space: "other" })]);
  assert.equal(queueOf(c), "");
});

test("розмова, якої вже нема в переліку, однаково відкривається з банера", async () => {
  const c = await boot(fake());
  c.setAsks([ask("c9")]);
  assert.match(queueOf(c), /data-chat="c9"/);
});

test("довга назва обрізається за кодовими точками", async () => {
  const f = fake();
  f.client.taskGet = async (_t, p) => (p === "chats" ? { chats: [row("c1", "a"), row("c2", "x".repeat(38) + "😀😀😀")], current: "c1", way: "inside" } : { pending: [], turns: [] });
  const c = await boot(f);
  c.setAsks([ask("c2")]);
  assert.ok(queueOf(c).includes("x".repeat(38) + "😀…"));
});

test("хід у черзі з іншої розмови називає її; кількість решти ходів сказано", async () => {
  const q = (chat, id) => ({ id, state: "queued", reason: "task", chat, pins: [], text: "t", waitingFor: null });
  const c = await boot(fake({ turns: [q("c2", "t1")] }));
  assert.match(queueOf(c), /agc-queue__from">З розмови «Друга &lt;b&gt;»</);
  const d = await boot(fake({ turns: [q("c2", "t1"), q("c1", "t2")] }));
  assert.doesNotMatch(queueOf(d), /agc-queue__from/);
  assert.match(queueOf(d), /Ще в черзі: 1/);
  assert.doesNotMatch(queueRowHTML(q("c1", "t9")), /agc-queue__from|Ще в черзі/);
});

test("«Відкрити» з тоста чекає на перше читання й відкриває названу розмову", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} });
  c.openChat("c2");
  await c.init();
  await new Promise((r) => setImmediate(r));
  assert.equal(c.state.chatId, "c2");
  const n = f.calls.length;
  c.openChat("c2");
  assert.equal(f.calls.length, n);
});

test("оболонка: опит запитів віддає їх контролеру, тост веде в розмову, що питає", () => {
  assert.match(app, /agm\?\.setAsks\(asks\);/);
  assert.match(app, /const want = plan\?\.go \? out\.fresh\.find\(\(a\) => a\.space === sp && a\.task === plan\.go\)\?\.chat : null;/);
  assert.match(app, /\(\) => agmGoToAsk\(plan\.go, want\), ASK_TOAST_MS\)/);
  assert.match(app, /if \(agmWant && agmWant\.key === key\) \{ agm\.openChat\(agmWant\.chat\); agmWant = null; \}/);
});
```

- [ ] **Step 2: Red**

`agent-elsewhere.test.mjs`: 7 of 7 fail.

- [ ] **Step 3: The code**

**Edit 1: `app/agent-mode.css`**

Find (exactly once):

```css
.agc-queue__why{flex:1;min-width:0}
```

Replace with:

```css
.agc-queue__why{flex:1;min-width:0}
.agc-queue__from,.agc-queue__more{padding:0 var(--ds-g-3);color:var(--ds-fg-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agc-elsewhere{display:flex;align-items:center;gap:var(--ds-g-3);margin:var(--ds-g-2) var(--ds-g-5);padding:var(--ds-g-3) var(--ds-g-4);border:1px solid var(--ds-line-2);border-inline-start:2px solid var(--ds-accent);border-radius:var(--ds-r-2);background:var(--ds-bg-raised);color:var(--ds-fg-1);font-size:var(--ds-fs-2)}
.agc-elsewhere__t{flex:1;min-width:0;overflow-wrap:anywhere}
```

**Edit 2: `app/agent-mode.js`**

Find (exactly once):

```js
    tab: "chat", counts: {}, history: false, histConfirm: null, histShown: HISTORY_PAGE, focus: null, switching: false, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
```

Replace with:

```js
    tab: "chat", counts: {}, asks: [], wanted: null, history: false, histConfirm: null, histShown: HISTORY_PAGE, focus: null, switching: false, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
```

**Edit 3: `app/agent-mode.js`**

Find (exactly once):

```js
  const contextNow = () => (key ? contexts.get(key) : []);
```

Replace with:

```js
  const contextNow = () => (key ? contexts.get(key) : []);
  const titleOf = (chatId) => String(st.chats.find((c) => c && c.id === chatId)?.title || "");
  /** Запит іншої розмови ЦІЄЇ задачі (перший): чужі задачі й простори ведуть тост і бейдж оболонки. */
  const elsewhere = () => {
    const a = st.asks.find((x) => x && x.space === space && x.task === task && typeof x.chat === "string" && x.chat !== st.chatId);
    return a ? { chat: a.chat, title: titleOf(a.chat) } : null;
  };
```

**Edit 4: `app/agent-mode.js`**

Find (exactly once):

```js
    return { config: st.chat.config || EMPTY_CONFIG, pins: pinInfo(st.batch.pending), text: st.text, ready: true, running: st.chat.turnOpen,
```

Replace with:

```js
    const from = q && typeof q.chat === "string" && q.chat !== st.chatId ? titleOf(q.chat) : null;
    const more = q ? st.batch.turns.filter((x) => x.state === "queued").length - 1 : 0;
    return { other: elsewhere(), queuedFrom: from, queuedMore: more, config: st.chat.config || EMPTY_CONFIG, pins: pinInfo(st.batch.pending), text: st.text, ready: true, running: st.chat.turnOpen,
```

**Edit 5: `app/agent-mode.js`**

Find (exactly once):

```js
      } finally { st.loading = false; }
      changed();
    },
```

Replace with:

```js
      } finally { st.loading = false; }
      changed();
      if (st.wanted && st.loaded) { const id = st.wanted; st.wanted = null; controller.openChat(id); }
    },
```

**Edit 6: `app/agent-mode.js`**

Find (exactly once):

```js
    setCounts(c) { st.counts = c || {}; },
```

Replace with:

```js
    setCounts(c) { st.counts = c || {}; },
    /** Відкриті запити всієї машини (опит оболонки `GET asks`): з них — банер про іншу розмову цієї задачі. */
    setAsks(list) {
      const before = elsewhere()?.chat;
      st.asks = arr(list);
      if (elsewhere()?.chat !== before) { changed(["composer"]); if (st.history) refreshHistory(); }
    },
    /** Відкрити названу розмову (тост «Відкрити»): до першого читання — запамʼятати, потім виконати. */
    openChat(id) {
      if (!st.loaded) { st.wanted = id; return; }
      if (id && id !== st.chatId) controller.act("chat-open", { chat: id });
    },
```

**Edit 7: `app/agent-views.js`**

Find (exactly once):

```js
const bubble = (n, tone = "ink") => bubbleHTML({ n: num(n), tone, agent: true });
```

Replace with:

```js
const bubble = (n, tone = "ink") => bubbleHTML({ n: num(n), tone, agent: true });
/** Назва розмови в банері й черзі: обрізається за кодовими точками (емодзі не рветься навпіл). */
const name40 = (s) => { const x = Array.from(String(s || "").replace(/\s+/g, " ").trim()); return x.length > 40 ? x.slice(0, 39).join("") + "…" : x.join(""); };
```

**Edit 8: `app/agent-views.js`**

Find (exactly once):

```js
export function composerParts({ config = null, pins = [], text = "", ready = false, running = false, queued = null, queuedPins = [], externalWorking = false, place = "panel", canIsland = false, error = "", rate = null, now = Date.now(), command = false, context = [], pick = null } = {}) {
```

Replace with:

```js
export function composerParts({ config = null, pins = [], text = "", ready = false, running = false, queued = null, queuedPins = [], externalWorking = false, place = "panel", canIsland = false, error = "", rate = null, now = Date.now(), command = false, context = [], pick = null, other = null, queuedFrom = null, queuedMore = 0 } = {}) {
```

**Edit 9: `app/agent-views.js`**

Find (exactly once):

```js
  return { queue: queueRowHTML(queued, queuedPins), chipsHTML: chips, chips: composerChipsHTML(chips, tr("agmChipsLabel")), top: placeButtonsHTML({ place, canIsland }),
```

Replace with:

```js
  return { queue: elsewhereHTML(other) + queueRowHTML(queued, queuedPins, { from: queuedFrom, more: queuedMore }), chipsHTML: chips, chips: composerChipsHTML(chips, tr("agmChipsLabel")), top: placeButtonsHTML({ place, canIsland }),
```

**Edit 10: `app/agent-views.js`**

Find (exactly once):

```js
export function queueRowHTML(turn, pins = []) {
```

Replace with:

```js
export function queueRowHTML(turn, pins = [], { from = null, more = 0 } = {}) {
```

**Edit 11: `app/agent-views.js`**

Find (exactly once):

```js
    + buttonHTML({ label: tr("agmQueueCancel"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="queue-cancel"' }) + `</div>${rows}</div>`;
```

Replace with:

```js
    + buttonHTML({ label: tr("agmQueueCancel"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="queue-cancel"' }) + "</div>"
    + (from === null ? "" : `<div class="agc-queue__from">${esc(tr("agmQueueFrom", name40(from) || tr("agmHistUntitled")))}</div>`)   // хід написано не в тій розмові, що на екрані
    + rows + (more > 0 ? `<div class="agc-queue__more">${esc(tr("agmQueueMore", more))}</div>` : "") + "</div>";
}

/** Інша розмова цієї задачі чекає на дизайнера: її картка дозволу чи питання — там, тож звідси одна кнопка туди. `other` — `{chat, title}`. */
export function elsewhereHTML(other) {
  if (!other) return "";
  return `<div class="agc-elsewhere" role="status"><span class="agc-elsewhere__t">${esc(tr("agmElsewhere", name40(other.title) || tr("agmHistUntitled")))}</span>`
    + buttonHTML({ label: tr("agmElsewhereOpen"), kind: "line", size: "sm", attrs: `data-agm-act="chat-open" data-chat="${esc(other.chat)}"` }) + "</div>";
```

**Edit 12: `app/app.js`**

Find (exactly once):

```js
 *  вічно (відправка йшла б у попередню задачу). Ключ `простір|задача` розрізняє: контролер, чий ключ уже не збігається, знімається тут. */
```

Replace with:

```js
 *  вічно (відправка йшла б у попередню задачу). Ключ `простір|задача` розрізняє: контролер, чий ключ уже не збігається, знімається тут. */
/** Розмова, яку просили відкрити з тоста, поки контролера її задачі ще нема: `{key, chat}`. */
let agmWant = null;
```

**Edit 13: `app/app.js`**

Find (exactly once):

```js
  agm.init();
```

Replace with:

```js
  agm.init();
  if (agmWant && agmWant.key === key) { agm.openChat(agmWant.chat); agmWant = null; }
```

**Edit 14: `app/app.js`**

Find (exactly once):

```js
  const asks = Array.isArray(r?.asks) ? r.asks : [];
```

Replace with:

```js
  const asks = Array.isArray(r?.asks) ? r.asks : [];
  agm?.setAsks(asks);
```

**Edit 15: `app/app.js`**

Find (exactly once):

```js
  if (plan) agmNote(t(plan.key, plan.arg), plan.go ? t('agmAskGo') : null, () => BAR_ACTIONS.tab(plan.go), ASK_TOAST_MS);
```

Replace with:

```js
  const want = plan?.go ? out.fresh.find((a) => a.space === sp && a.task === plan.go)?.chat : null;
  if (plan) agmNote(t(plan.key, plan.arg), plan.go ? t('agmAskGo') : null, () => agmGoToAsk(plan.go, want), ASK_TOAST_MS);
}
/** «Відкрити» з тоста: задача, а в ній — та розмова, що питає (вона може бути не поточною). */
function agmGoToAsk(task, chat) {
  if (chat) {
    if (agm && agm.key === `${spaceNow()?.id}|${task}`) agm.openChat(chat);
    else agmWant = { key: `${spaceNow()?.id}|${task}`, chat };
  }
  BAR_ACTIONS.tab(task);
```

**Edit 16: `app/i18n.js`**

Find (exactly once):

```js
  agmHistory: 'Розмови',
```

Replace with:

```js
  agmHistory: 'Розмови',
  agmElsewhere: (name) => `Розмова «${name}» чекає на вашу відповідь`,
  agmElsewhereOpen: 'Відкрити',
  agmQueueFrom: (name) => `З розмови «${name}»`,
  agmQueueMore: (n) => `Ще в черзі: ${n}`,
```

**Edit 17: `app/i18n.js`**

Find (exactly once):

```js
  agmHistory: 'Conversations',
```

Replace with:

```js
  agmHistory: 'Conversations',
  agmElsewhere: (name) => `The conversation “${name}” is waiting for your answer`,
  agmElsewhereOpen: 'Open',
  agmQueueFrom: (name) => `From the conversation “${name}”`,
  agmQueueMore: (n) => `More in the queue: ${n}`,
```

- [ ] **Step 4: Green**

7 pass. Also `agent-update-busy.test.mjs`, `agent-views.test.mjs`, `agent-mode.test.mjs`: green.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" else-banner-missing else-own-ask-banner else-other-task-banner else-title-raw else-title-splits-emoji else-queue-names-nobody else-queue-count-silent else-want-forgotten else-shell-asks-not-passed else-shell-toast-opens-current
```

Expected: 10 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-mode.css app/agent-mode.js app/agent-views.js app/app.js app/i18n.js tests/agent-elsewhere.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(web): requests and queued turns of another conversation (C1 T5)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent-mode.css app/agent-mode.js app/agent-views.js app/app.js app/i18n.js tests/agent-elsewhere.test.mjs
```

---

## Task 6: The context ring, «Стиснути зараз», «Стискати автоматично»

**Size:** medium. **Dedicated reviewer:** yes (the switch and the command reach the process).

**Design.** `agent-ring.js` returns nothing until `used` and `size` are both positive numbers. The trigger is a DS button with two SVG circles; the menu is
the DS menu, bound by the shell's existing loop over `[data-agm-menu]`. The command name is never written in the web: the controller takes the command
whose hint is `shrink` from the server's list and sends it alone, so pins, elements and the draft stay. Disabled, with the reason, while a turn runs or is
queued, and before the first message. The check is a `config` change like mode.

**The scope guard.** `agc-ring` and the pattern that forbade the words «auto compact» in web code are removed: stage C is where the ring and the switch
arrive. What still must not appear: the literal `/compact` and, new, `/autocompact` (it saves into the designer's settings), both in web and Python.

- [ ] **Step 1: The tests**

**Edit 1: `tests/agent-mode-css.test.mjs`**

Find (exactly once):

```js
for (const f of ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js"]) {
```

Replace with:

```js
for (const f of ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js"]) {
```

**Edit 2: `tests/agent-mode-css.test.mjs`**

Find (exactly once):

```js
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
```

Replace with:

```js
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
```

Create `tests/agent-ring-ui.test.mjs`:

```js
/* Кільце контексту (C1): коли малюється, що в його меню, «Стиснути зараз» і «Стискати автоматично». */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { ringHTML, ringModel } from "../app/agent-ring.js";
import { composerParts } from "../app/agent-views.js";
import { createAgentMode } from "../app/agent-mode.js";

setLang("uk");
const USED = (used, size = 200000) => ({ used, size });
const html = (o = {}) => ringHTML({ usage: USED(84000), config: { autoCompact: "on", held: {} }, ownOff: false, canShrink: { ok: true }, ...o });

test("без відомих числа й розміру кільця нема", () => {
  for (const u of [null, {}, { used: null, size: 200000 }, { used: 100, size: null }, { used: 0, size: 200000 }, { used: 100, size: 0 }, { used: "5", size: 10 }]) {
    assert.equal(ringModel(u), null, JSON.stringify(u));
    assert.equal(ringHTML({ usage: u }), "");
  }
  assert.deepEqual(ringModel(USED(84000)), { pct: 42, used: 84, size: 200, hot: false });
  assert.equal(ringModel(USED(900000)).pct, 100);
  assert.deepEqual([ringModel(USED(158000)).hot, ringModel(USED(160000)).hot], [false, true], "попереджає з 80%");
});

test("кнопка без цифр: назва й тултіп кажуть відсоток; шапка меню — відсоток і тисячі", () => {
  const h = html();
  const trigger = h.match(/<button[^>]*data-agm-menu="ring"[^>]*>.*?<\/button>/s)[0];
  assert.match(trigger, /aria-label="Контекст заповнено на 42%"/);
  assert.match(trigger, /data-tip="Контекст заповнено на 42%"/);
  assert.doesNotMatch(trigger.replace(/<[^>]*>/g, ""), /\d/);
  assert.match(trigger, /popovertarget="agc-menu-ring"/);
  assert.match(trigger, /stroke-dasharray="42 100"/);
  assert.doesNotMatch(trigger, /data-hot/);
  assert.match(html({ usage: USED(170000) }), /data-hot="1"/);
  assert.match(h, /ds-menu__head[^>]*>Контекст заповнено на 42% · 84 з 200 тис\.</);
});

test("«Стиснути зараз»: вимкнена з причиною, коли не можна", () => {
  assert.match(html(), /role="menuitem"[^>]*data-agm-act="shrink"/);
  const busy = html({ canShrink: { ok: false, why: "agmShrinkBusy" } }).match(/<button[^>]*data-agm-act="shrink".*?<\/button>/s)[0];
  assert.match(busy, /aria-disabled="true"/);
  assert.match(busy, /Дочекайтесь кінця ходу/);
});

test("«Стискати автоматично»: галочка розмови, відкладена зміна сказана, власне вимкнення дизайнера назване", () => {
  const check = (o) => html(o).match(/<button[^>]*data-config="autoCompact".*?<\/button>/s)[0];
  assert.match(check(), /aria-checked="true"[^>]*data-value="off"|data-value="off"[^>]*aria-checked="true"/);
  assert.match(check({ config: { autoCompact: "off", held: {} } }), /aria-checked="false".*data-value="on"/s);
  assert.match(check({ config: { autoCompact: "on", held: { autoCompact: "off" } } }), /aria-checked="false".*з наступного ходу/s);
  assert.match(check({ config: null }), /aria-checked="true"/);
  assert.match(check({ ownOff: true }), /Вимкнено у ваших налаштуваннях Claude Code/);
  assert.doesNotMatch(check({ ownOff: true, config: { autoCompact: "off", held: {} } }), /налаштуваннях Claude Code/);
});

test("кільце стоїть лівіше кнопок моделі й режиму в обох місцях композера", () => {
  for (const place of ["panel", "island"]) {
    const right = composerParts({ config: { model: "sonnet", mode: "plan", held: {}, pending: {} }, ready: true, place, usage: USED(84000), canShrink: { ok: true } }).right;
    assert.ok(right.indexOf('data-agm-menu="ring"') >= 0, place);
    assert.ok(right.indexOf('data-agm-menu="ring"') < right.indexOf('data-agm-menu="model"'), place);
  }
});

// ---------- контролер ----------
function fake({ ownCompactOff = false, failSend = null } = {}) {
  const calls = [];
  let cb = null;
  const chat = { id: "c1", title: "T", preview: "", updatedAt: 1, sessionId: "s", busy: null, pending: [], autoCompact: "off", model: "sonnet", mode: "plan" };
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({ way: "inside" }),
    taskGet: async (_t, p) => (p === "chats" ? { chats: [chat], current: "c1", way: "inside", commands: [{ name: "zip", hint: "shrink" }, { name: "context", hint: "usage" }], ownCompactOff } : { pending: ["p1"], turns: [] }),
    taskPost: async (_t, p, b) => { calls.push([p, b]); if (p === "send" && failSend) { const e = new Error("x"); e.code = failSend; throw e; } return {}; },
    stream: (_t, _c, f) => { cb = f; return () => {}; },
  };
  return { client, calls, emit: (ev) => cb(ev) };
}
async function boot(f) {
  const c = createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {} });
  await c.init();
  return c;
}
const say = (f) => { f.emit({ type: "user", text: "hi", turn: "t1", pins: [] }); f.emit({ type: "usage", used: 84000, size: 200000 }); };
const right = (c) => c.composerParts({}).right;

test("«Стиснути зараз» шле лише команду з переліку сервера: пачка, вибране й чернетка лишаються", async () => {
  const f = fake();
  const c = await boot(f);
  assert.doesNotMatch(right(c), /data-agm-menu="ring"/);
  say(f);
  assert.match(right(c), /data-agm-menu="ring"/);
  c.setText("draft");
  await c.act("shrink");
  assert.deepEqual(f.calls.at(-1), ["send", { text: "/zip", chat: "c1" }]);
  assert.equal(c.state.text, "draft");
  assert.deepEqual(c.state.batch.pending, ["p1"]);
});

test("під час ходу й без розмови команда не йде; невдача названа в примітці композера", async () => {
  const f = fake({ failSend: "limit" });
  const c = await boot(f);
  await c.act("shrink");
  assert.equal(f.calls.length, 0, "стискати ще нічого");
  say(f);
  f.emit({ type: "turn", phase: "start", id: "t2" });
  assert.match(right(c), /Дочекайтесь кінця ходу/);
  await c.act("shrink");
  assert.equal(f.calls.length, 0);
  f.emit({ type: "turn", phase: "end", id: "t2", state: "idle" });
  await c.act("shrink");
  assert.equal(c.state.sendError, "limit");
});

test("галочка бере значення з рядка розмови; власне вимкнення — з відповіді chats; зміна під час ходу чекає", async () => {
  const f = fake({ ownCompactOff: true });
  const c = await boot(f);
  say(f);
  assert.match(right(c), /data-config="autoCompact" data-value="on"/);
  await c.act("config", { config: "autoCompact", value: "on" });
  assert.deepEqual(f.calls.at(-1), ["config", { chat: "c1", configId: "autoCompact", value: "on" }]);
  f.emit({ type: "config", model: "sonnet", mode: "plan", autoCompact: "on", held: {}, pending: {} });
  assert.match(right(c), /налаштуваннях Claude Code/);
  f.emit({ type: "config", model: "sonnet", mode: "plan", autoCompact: "off", held: {}, pending: {} });
  assert.match(right(c), /data-config="autoCompact" data-value="on"/, "подія `config` несе вибір");
});

test("веб-код не пише назви команди: вона лише з переліку сервера", () => {
  for (const f of ["agent-mode.js", "agent-ring.js", "agent-views.js", "app.js"]) assert.doesNotMatch(readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8"), /\/compact/, f);
});
```

**Edit 3: `tests/agent-stage-a-scope.test.mjs`**

Find (exactly once):

```js
// Охоронець стадії A: ні адаптера, ні встановлення, ні `/compact`, ні кільця контексту, ні давнього `reloadToken` у коді режиму агента (спека §8: кільце й `/compact` — стадія C; клієнт знає лише `onStale`).
// Дивиться на ВЕСЬ код застосунку: `app/**` (`.js`, `.mjs`, `.css`, `.html`, `.py`, з підтеками; пропускає лише `app/vendor` — чужий код — і `app/fonts` — шрифти), `bin/*.py` і `package.json` з `package-lock.json` (адаптер міг би прийти як залежність).
// Шаблони `/compact`, встановлення й адаптера шукаються й у `.py`; автостиснення — лише в веб-коді: `COMMANDS_ALLOWED` і `SLASH_ALLOWED` рантайму законно містять `autocompact`. Кожен шаблон має свій позитивний зразок: охоронець, що нічого не ловить, нічого не вартий.
```

Replace with:

```js
// Охоронець режиму агента: ні адаптера, ні встановлення, ні назв команд `/compact` і `/autocompact`, ні давнього `reloadToken`. Стадія C дозволила кільце контексту й перемикач «Стискати
// автоматично» (спека §8), тож шаблони `agc-ring` і слова autocompact прибрано; назву команди веб і далі бере лише з переліку сервера (клієнт знає лише `onStale`).
// Дивиться на ВЕСЬ код застосунку: `app/**` (`.js`, `.mjs`, `.css`, `.html`, `.py`, з підтеками; пропускає лише `app/vendor` — чужий код — і `app/fonts` — шрифти), `bin/*.py` і `package.json` з `package-lock.json` (адаптер міг би прийти як залежність).
// Шаблони `/compact`, `/autocompact`, встановлення й адаптера шукаються й у `.py`. Кожен шаблон має свій позитивний зразок: охоронець, що нічого не ловить, нічого не вартий.
```

**Edit 4: `tests/agent-stage-a-scope.test.mjs`**

Find (exactly once):

```js
  [/auto[-_ ]?compact/i, "перемикача автостиснення нема (стадія C)", "web", "const autoCompact = true;"],
  [/agc-ring/, "кільця контексту нема (стадія C)", "web", '<div class="agc-ring">'],
```

Replace with:

```js
  [/\/auto[-_ ]?compact/i, "команду `autocompact` не надсилаємо ніколи: вона пише в налаштування дизайнера (стадія C: перемикач іде через `--settings`)", "code", 'send("/autocompact")'],
```

**Edit 5: `tests/agent-stage-a-scope.test.mjs`**

Find (exactly once):

```js
test("у коді стадії A немає адаптера, встановлення, `/compact`, кільця контексту, лічильника ліміту, вибору скіла й `reloadToken` (усюди, де цей шаблон має сенс)", () => {
```

Replace with:

```js
test("у коді режиму агента немає адаптера, встановлення, `/compact`, `/autocompact`, лічильника ліміту, вибору скіла й `reloadToken` (усюди, де цей шаблон має сенс)", () => {
```

**Edit 6: `tests/agent-stage-a-scope.test.mjs`**

Find (exactly once):

```js
test("`autocompact` у `.py` законний: його шаблон шукається лише в веб-коді, а `/compact` — і в `.py`", () => {
  const legit = "COMMANDS_ALLOWED = ('compact', 'autocompact')";
  for (const [re, , where] of FORBIDDEN) if (SCOPES[where].includes(PY)) assert.doesNotMatch(legit, re, `у \`.py\` законний рядок не ловиться: ${re}`);
  assert.ok(FORBIDDEN.some(([re, , where]) => re.test("autocompact") && where === "web"), "шаблон автостиснення — лише веб");
  assert.ok(FORBIDDEN.some(([re, , where]) => re.test('send("/compact")') && SCOPES[where].includes(PY)), "`/compact` у `.py` ловиться");
```

Replace with:

```js
test("назви команд стиснення ловляться в обох мовах, а саме слово в коді — ні", () => {
  const legit = "autoCompact = 'off'  # autoCompactEnabled";
  for (const [re] of FORBIDDEN) assert.doesNotMatch(legit, re, `законний рядок не ловиться: ${re}`);
  for (const sample of ['send("/compact")', 'send("/autocompact")']) assert.ok(FORBIDDEN.some(([re, , where]) => re.test(sample) && SCOPES[where].includes(PY) && SCOPES[where].includes(WEB)), sample);
```

- [ ] **Step 2: Red**

`agent-ring-ui.test.mjs`: fails to load. `agent-mode-css.test.mjs`: fails to load. `agent-stage-a-scope.test.mjs`: stays green (4), the change there only
widens what is allowed and adds one pattern.

- [ ] **Step 3: The code**

**Edit 7: `app/agent-chat-model.js`**

Find (exactly once):

```js
      chat.config = { sessionId: ev.sessionId || null, model: ev.model || null, mode: ev.mode || null, effort: ev.effort || null, held: obj(ev.held), pending: obj(ev.pending) };
```

Replace with:

```js
      chat.config = { sessionId: ev.sessionId || null, model: ev.model || null, mode: ev.mode || null, effort: ev.effort || null, ...(ev.autoCompact ? { autoCompact: ev.autoCompact } : {}), held: obj(ev.held), pending: obj(ev.pending) };
```

**Edit 8: `app/agent-mode.css`**

Find (exactly once):

```css
@media (pointer:coarse){.agc-hrow>.ds-btn{opacity:1;min-width:var(--ds-h-3);min-height:var(--ds-h-3)}}
```

Replace with:

```css
@media (pointer:coarse){.agc-hrow>.ds-btn{opacity:1;min-width:var(--ds-h-3);min-height:var(--ds-h-3)}}
.agc-ring__svg{width:var(--ds-g-7);height:var(--ds-g-7);fill:none;stroke-width:2px}
.agc-ring__track{stroke:var(--ds-line-2)}
.agc-ring__fill{stroke:var(--ds-fg-3)}
.agc-ring[data-hot] .agc-ring__fill{stroke:var(--ds-warn)}
```

**Edit 9: `app/agent-mode.js`**

Find (exactly once):

```js
    tab: "chat", counts: {}, asks: [], wanted: null, history: false, histConfirm: null, histShown: HISTORY_PAGE, focus: null, switching: false, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
```

Replace with:

```js
    tab: "chat", counts: {}, asks: [], wanted: null, ownOff: false, history: false, histConfirm: null, histShown: HISTORY_PAGE, focus: null, switching: false, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
```

**Edit 10: `app/agent-mode.js`**

Find (exactly once):

```js
  };
  /** Параметри композера (`null`, коли його показувати нема чого: не «Тут» чи середовище не готове). */
```

Replace with:

```js
  };
  /** «Стиснути зараз»: назва команди — лише з переліку сервера (за ключем підказки); чи можна й чому ні. */
  const shrinkCommand = () => st.openCmds.find((c) => c && c.hint === "shrink") || null;
  const canShrink = () => {
    if (st.chat.turnOpen || queued()) return { ok: false, why: "agmShrinkBusy" };
    return shrinkCommand() && st.chat.rows.some((r) => r.kind === "user" && !r.command) ? { ok: true } : { ok: false, why: "agmShrinkNothing" };
  };
  /** Параметри композера (`null`, коли його показувати нема чого: не «Тут» чи середовище не готове). */
```

**Edit 11: `app/agent-mode.js`**

Find (exactly once):

```js
    return { other: elsewhere(), queuedFrom: from, queuedMore: more, config: st.chat.config || EMPTY_CONFIG, pins: pinInfo(st.batch.pending), text: st.text, ready: true, running: st.chat.turnOpen,
```

Replace with:

```js
    return { usage: st.chat.usage, ownOff: st.ownOff, canShrink: canShrink(), other: elsewhere(), queuedFrom: from, queuedMore: more, config: st.chat.config || EMPTY_CONFIG, pins: pinInfo(st.batch.pending), text: st.text, ready: true, running: st.chat.turnOpen,
```

**Edit 12: `app/agent-mode.js`**

Find (exactly once):

```js
    if (!st.chat.config) st.chat.config = { sessionId: r.sessionId || null, model: r.model || null, mode: r.mode || null, effort: r.effort || null, held: {}, pending: {} };
```

Replace with:

```js
    if (!st.chat.config) st.chat.config = { sessionId: r.sessionId || null, model: r.model || null, mode: r.mode || null, effort: r.effort || null, ...(r.autoCompact ? { autoCompact: r.autoCompact } : {}), held: {}, pending: {} };
```

**Edit 13: `app/agent-mode.js`**

Find (exactly once):

```js
    st.chats = arr(c.chats);
    st.openCmds = arr(c.commands);                            // B3a: перелік команд для меню «/» — із відповіді `chats`: нового чату, потоку й `init` до першого ходу ще нема
```

Replace with:

```js
    st.chats = arr(c.chats);
    st.ownOff = c.ownCompactOff === true;
    st.openCmds = arr(c.commands);                            // B3a: перелік команд для меню «/» — із відповіді `chats`: нового чату, потоку й `init` до першого ходу ще нема
```

**Edit 14: `app/agent-mode.js`**

Find (exactly once):

```js
    st.chatId = c.current || null;
```

Replace with:

```js
    st.chatId = c.current || null;
    st.ownOff = c.ownCompactOff === true;
```

**Edit 15: `app/agent-mode.js`**

Find (exactly once):

```js
      const sends = name === "send" || name === "retry";
```

Replace with:

```js
      const sends = name === "send" || name === "retry" || name === "shrink";
```

**Edit 16: `app/agent-mode.js`**

Find (exactly once):

```js
        if (name === "retry" && !usable()) return;
```

Replace with:

```js
        if (name === "retry" && !usable()) return;
        if (name === "shrink" && !(usable() && st.chatId && canShrink().ok)) return;
```

**Edit 17: `app/agent-mode.js`**

Find (exactly once):

```js
      case "cancel": await client.taskPost(task, "cancel", {}); break;
```

Replace with:

```js
      case "cancel": await client.taskPost(task, "cancel", {}); break;
      case "shrink":                                             // команда йде сама (B3b): пачка, вибране й чернетка лишаються
        if (!st.stop) await openStream();
        await client.taskPost(task, "send", { text: `/${shrinkCommand().name}`, chat: st.chatId });
        await loadBatch().catch(swallow);
        break;
```

Create `app/agent-ring.js`:

```js
// Кільце контексту (C1, рішення R1–R6): скільки вікна розмови зайнято, «Стиснути зараз» і «Стискати автоматично». Чистий модуль. Меню — меню ДС; оболонка
// підключає його тим самим шляхом, що меню моделі й режиму (`data-agm-menu`).
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { menuHTML } from "./ds-menu.js";

/** З якого відсотка кільце попереджає кольором. */
export const RING_HOT = 80;
const known = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
/** `{pct, used, size, hot}` (`used`, `size` — у тисячах) чи `null`: чого не знаємо, того не малюємо. */
export function ringModel(usage) {
  if (!usage || !known(usage.used) || !known(usage.size)) return null;
  const pct = Math.min(100, Math.round((usage.used / usage.size) * 100));
  return { pct, used: Math.round(usage.used / 1000), size: Math.round(usage.size / 1000), hot: pct >= RING_HOT };
}

/** `canShrink` — `{ok, why}` (`why` — ключ причини); `ownOff` — налаштування самого дизайнера вже вимикають автостиснення. */
export function ringHTML({ usage = null, config = null, ownOff = false, canShrink = { ok: false, why: "agmShrinkNothing" } } = {}) {
  const m = ringModel(usage);
  if (!m) return "";
  const name = tr("agmRing", m.pct);
  const held = config?.held?.autoCompact;
  const on = (held ?? config?.autoCompact) !== "off";
  const items = [
    { type: "header", label: tr("agmRingHead", m.pct, m.used, m.size) },
    { type: "item", label: tr("agmCompactNow"), icon: "layers", disabled: !canShrink.ok, why: canShrink.ok ? "" : tr(canShrink.why), attrs: 'data-agm-act="shrink"' },
    { type: "check", label: held === undefined ? tr("agmAutoCompact") : `${tr("agmAutoCompact")} · ${tr("agmAfterTurn")}`, checked: on,
      why: on && ownOff ? tr("agmAutoOwnOff") : "", attrs: `data-agm-act="config" data-config="autoCompact" data-value="${on ? "off" : "on"}"` },
  ];
  const svg = `<svg class="agc-ring__svg" viewBox="0 0 20 20" aria-hidden="true"><circle class="agc-ring__track" cx="10" cy="10" r="7"/>`
    + `<circle class="agc-ring__fill" cx="10" cy="10" r="7" pathLength="100" stroke-dasharray="${m.pct} 100" transform="rotate(-90 10 10)"/></svg>`;
  return `<button type="button" class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon agc-ring" data-agm-menu="ring" popovertarget="agc-menu-ring"${m.hot ? ' data-hot="1"' : ""} aria-label="${esc(name)}" data-tip="${esc(name)}">${svg}</button>`
    + menuHTML({ id: "agc-menu-ring", label: tr("agmRingMenu"), items, side: "above" });
}
```

**Edit 18: `app/agent-views.js`**

Find (exactly once):

```js
import { limitNote } from "./limit-note.js";
```

Replace with:

```js
import { limitNote } from "./limit-note.js";
import { ringHTML } from "./agent-ring.js";
```

**Edit 19: `app/agent-views.js`**

Find (exactly once):

```js
export function composerParts({ config = null, pins = [], text = "", ready = false, running = false, queued = null, queuedPins = [], externalWorking = false, place = "panel", canIsland = false, error = "", rate = null, now = Date.now(), command = false, context = [], pick = null, other = null, queuedFrom = null, queuedMore = 0 } = {}) {
```

Replace with:

```js
export function composerParts({ config = null, pins = [], text = "", ready = false, running = false, queued = null, queuedPins = [], externalWorking = false, place = "panel", canIsland = false, error = "", rate = null, now = Date.now(), command = false, context = [], pick = null, other = null, queuedFrom = null, queuedMore = 0, usage = null, ownOff = false, canShrink = undefined } = {}) {
```

**Edit 20: `app/agent-views.js`**

Find (exactly once):

```js
  const menus = config ? modelMenuHTML(config) + modeMenuHTML(config) : "";
```

Replace with:

```js
  const menus = config ? ringHTML({ usage, config, ownOff, canShrink }) + modelMenuHTML(config) + modeMenuHTML(config) : "";
```

**Edit 21: `app/i18n.js`**

Find (exactly once):

```js
  agmHistory: 'Розмови',
```

Replace with:

```js
  agmHistory: 'Розмови',
  agmRing: (p) => `Контекст заповнено на ${p}%`,
  agmRingHead: (p, u, s) => `Контекст заповнено на ${p}% · ${u} з ${s} тис.`,
  agmRingMenu: 'Контекст розмови',
  agmCompactNow: 'Стиснути зараз',
  agmAutoCompact: 'Стискати автоматично',
  agmAutoOwnOff: 'Вимкнено у ваших налаштуваннях Claude Code',
  agmShrinkBusy: 'Дочекайтесь кінця ходу',
  agmShrinkNothing: 'Стискати ще нічого',
```

**Edit 22: `app/i18n.js`**

Find (exactly once):

```js
  agmHistory: 'Conversations',
```

Replace with:

```js
  agmHistory: 'Conversations',
  agmRing: (p) => `Context ${p}% full`,
  agmRingHead: (p, u, s) => `Context ${p}% full · ${u} of ${s}k`,
  agmRingMenu: 'Conversation context',
  agmCompactNow: 'Compact now',
  agmAutoCompact: 'Compact automatically',
  agmAutoOwnOff: 'Switched off in your Claude Code settings',
  agmShrinkBusy: 'Wait for the turn to end',
  agmShrinkNothing: 'Nothing to compact yet',
```

- [ ] **Step 4: Green**

9, 7 and 4, all pass. Also `agent-views.test.mjs`, `agent-command.test.mjs`, `agent-mode.test.mjs`, `ds-ratchet.test.mjs`, the `i18n*` files: green.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" ui-ring-drawn-unknown ui-ring-over-hundred ui-ring-never-warns ui-ring-shrink-always ui-ring-held-hidden ui-ring-own-off-silent ui-ring-after-mode ui-shrink-while-running ui-shrink-empty-chat ui-shrink-unguarded ui-shrink-sends-the-draft ui-shrink-silent-failure ui-row-auto-lost ui-event-auto-lost ui-own-off-not-read ui-guard-command-name-in-web
```

Expected: 16 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-chat-model.js app/agent-mode.css app/agent-mode.js app/agent-ring.js app/agent-views.js app/i18n.js tests/agent-mode-css.test.mjs tests/agent-ring-ui.test.mjs tests/agent-stage-a-scope.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(web): context ring, compact now, automatic compaction (C1 T6)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent-mode.css app/agent-mode.js app/agent-ring.js app/agent-views.js app/i18n.js tests/agent-mode-css.test.mjs tests/agent-ring-ui.test.mjs tests/agent-stage-a-scope.test.mjs
```

---

## Task 7: Polish of the question card and the queue line

**Size:** small (styles). **Dedicated reviewer:** no.

**Design.** Each option of a question is a bordered row as wide as the card, with the choice and the keyboard focus visible; the inputs stay, so answering,
keyboard and the island cards work as before. The queue reason wraps and × stays in the head line.

- [ ] **Step 1: The test**

Create `tests/agent-polish-css.test.mjs`:

```js
/* Оздоблення картки питання й рядка черги (C1): варіант — ціла клікабельна смужка з видимими вибором і фокусом; довгий текст не виштовхує «×». Вигляд наживо — ручна перевірка. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const css = readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => { const at = css.indexOf(`\n${sel}{`); assert.ok(at >= 0, `нема правила ${sel}`); return css.slice(at, css.indexOf("}", at)); };

test("варіант відповіді — смужка з обвідкою на всю ширину; вибраний і у фокусі видно", () => {
  assert.match(rule(".agc-opt"), /border:1px solid var\(--ds-line-2\)/);
  assert.match(rule(".agc-opt"), /cursor:pointer/);
  assert.match(rule(".agc-opt:has(input:checked)"), /border-color:var\(--ds-accent\)/);
  assert.match(rule(".agc-opt:has(input:focus-visible)"), /outline:2px solid var\(--ds-focus\)/);
  assert.match(rule(".agc-opt span"), /overflow-wrap:anywhere/);
  assert.match(rule(".agc-q legend"), /font-weight:var\(--ds-fw-2\)/);
});

test("рядок черги: причина переноситься, кнопка лишається в рядку", () => {
  assert.match(rule(".agc-queue__why"), /overflow-wrap:anywhere/);
  assert.match(rule(".agc-queue__h>.ds-btn"), /flex:none/);
});
```

- [ ] **Step 2: Red**

2 of 2 fail.

- [ ] **Step 3: The code**

**Edit 1: `app/agent-mode.css`**

Find (exactly once):

```css
.agc-queue__why{flex:1;min-width:0}
```

Replace with:

```css
.agc-queue__why{flex:1;min-width:0;overflow-wrap:anywhere}
.agc-queue__h>.ds-btn{flex:none}
```

**Edit 2: `app/agent-mode.css`**

Find (exactly once):

```css
.agc-q legend{padding:0;color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agc-opt{display:flex;align-items:center;gap:var(--ds-g-3);color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
```

Replace with:

```css
.agc-q legend{padding:0;color:var(--ds-fg-1);font-size:var(--ds-fs-3);font-weight:var(--ds-fw-2)}
.agc-opt{display:flex;align-items:center;gap:var(--ds-g-3);min-height:var(--ds-h-2);padding:var(--ds-g-2) var(--ds-g-4);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-2);color:var(--ds-fg-1);font-size:var(--ds-fs-3);cursor:pointer}
.agc-opt:hover{background:var(--ds-hover)}
.agc-opt:has(input:checked){border-color:var(--ds-accent)}
.agc-opt:has(input:focus-visible){outline:2px solid var(--ds-focus);outline-offset:1px}
.agc-opt span{min-width:0;overflow-wrap:anywhere}
@media (pointer:coarse){.agc-opt{min-height:var(--ds-h-3)}}
```

- [ ] **Step 4: Green**

2 pass. Also `agent-mode-css.test.mjs`, `island-cards.test.mjs`: green.

- [ ] **Step 5: Mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" pol-choice-not-marked pol-focus-invisible pol-long-option-overflows pol-cancel-pushed-out
```

Expected: 4 rows `killed`, `orphans: 0`.

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-mode.css tests/agent-polish-css.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "style(web): question options and the queue line (C1 T7)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- app/agent-mode.css tests/agent-polish-css.test.mjs
```

---

## Task 8: Live file, changelog, gate

**Size:** small. **Dedicated reviewer:** no.

- [ ] **Step 1: The live file and the changelog**

Create `tests/live/agent-history.test.mjs`:

```js
/**
 * Історія розмов і кільце контексту (C1) проти ПІДРОБНОГО `claude`. Тут лише те, що показує браузер; логіка — у `tests/agent-history.test.mjs`, `agent-elsewhere`, `agent-ring-ui`.
 *   1 кнопка в шапці → перелік; «Нова розмова»; відкрити стару; Escape; фокус
 *   2 видалення з клавіатури: питання, «Скасувати», «Видалити розмову», фокус на сусідній рядок
 *   3 картка дозволу під переліком — над острівцем; з іншої розмови — банер «Відкрити»
 *   4 кільце після ходу: назва, меню, «Стиснути зараз», «Стискати автоматично»
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { P, boot, field, openInside, send } from "./_agent-kit.mjs";

const LIST_PORT_BASE = 65200;
const DELETE_PORT_BASE = 65300;
const ASK_PORT_BASE = 65400;
const RING_PORT_BASE = 65100;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const HIST = `${P} [data-agm-act="history"]`;
const LIST = `${P} .agc-hist`;
const rows = (page) => page.locator(`${LIST} .agc-hrow__b`);
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute("data-agm-act") || document.activeElement?.className || "");
async function say(page, text) {
  await field(page).fill(text);
  await send(page).click();
  await page.locator(`${P} .agc-msg--agent`).first().waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm-act="cancel"]`).waitFor({ state: "detached", timeout: 20000 });
}
async function newConversation(page) {
  await page.locator(HIST).click();
  await page.locator(`${LIST} [data-agm-act="chat-new"]`).click();
  await page.locator(LIST).waitFor({ state: "detached" });
}

test("1: перелік замість чату; «Нова розмова»; стара відкривається зі своєю історією; Escape вертає фокус на кнопку", async (t) => {
  const { page } = await boot(browser, t, LIST_PORT_BASE, "two_turns");
  await openInside(page);
  await say(page, "перша розмова");
  await newConversation(page);
  assert.equal(await page.getByText("перша розмова").count(), 0, "чат нової розмови порожній");
  await say(page, "друга розмова");
  await page.locator(HIST).click();
  await page.locator(LIST).waitFor();
  assert.equal(await page.locator(HIST).getAttribute("aria-pressed"), "true");
  assert.equal(await focused(page), "history-back", "фокус — на «Назад»");
  assert.equal(await field(page).isVisible(), true, "композер лишається під переліком");
  assert.equal(await rows(page).count(), 2);
  assert.equal(await rows(page).first().getAttribute("aria-current"), "true");
  await rows(page).nth(1).click();
  await page.locator(LIST).waitFor({ state: "detached" });
  await page.getByText("перша розмова").first().waitFor({ timeout: 20000 });
  assert.equal(await page.getByText("друга розмова").count(), 0);
  await page.locator(HIST).click();
  await page.keyboard.press("Escape");
  await page.locator(LIST).waitFor({ state: "detached" });
  assert.equal(await focused(page), "history");
  assert.equal(await page.locator(P).isVisible(), true, "Escape закрив перелік, а не панель");
  assert.deepEqual(page.__errors, []);
});

test("2: видалення з клавіатури — спершу питання, «Скасувати» в фокусі; після видалення фокус на сусідньому рядку", async (t) => {
  const { page } = await boot(browser, t, DELETE_PORT_BASE, "two_turns");
  await openInside(page);
  await say(page, "одна");
  await newConversation(page);
  await say(page, "дві");
  await page.locator(HIST).click();
  const trash = page.locator(`${LIST} [data-agm-act="hist-del"]`).nth(1);
  await trash.focus();
  assert.equal(await trash.evaluate((el) => getComputedStyle(el).opacity), "1", "кошик видно з клавіатури");
  await page.keyboard.press("Enter");
  await page.locator(`${LIST} .cfm`).waitFor();
  assert.equal(await focused(page), "hist-del-no");
  await page.keyboard.press("Enter");
  await page.locator(`${LIST} .cfm`).waitFor({ state: "detached" });
  assert.equal(await focused(page), "hist-del");
  await page.keyboard.press("Enter");
  await page.locator(`${LIST} [data-agm-act="hist-del-yes"]`).click();
  await page.waitForFunction((s) => document.querySelectorAll(s).length === 1, `${LIST} .agc-hrow__b`);
  assert.equal(await focused(page), "chat-open");
  assert.deepEqual(page.__errors, []);
});

test("3: запит лишається видимим: під переліком — над острівцем, з іншої розмови — банером «Відкрити»", async (t) => {
  const { page } = await boot(browser, t, ASK_PORT_BASE, "long_perm");
  await openInside(page);
  await field(page).fill("зміни файл");
  await send(page).click();
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
  await page.locator(HIST).click();
  await page.locator(LIST).waitFor();
  await page.locator("#isl-cards .agc-card--perm").waitFor({ timeout: 10000 });
  await page.locator(`${LIST} [data-agm-act="chat-new"]`).click();
  const banner = page.locator(`${P} .agc-elsewhere`);
  await banner.waitFor({ timeout: 15000 });
  await banner.locator('[data-agm-act="chat-open"]').click();
  await page.locator(`${P} .agc-card--perm`).waitFor({ timeout: 20000 });
  await banner.waitFor({ state: "detached" });
  await page.locator(`${P} .agc-card--perm [data-option="reject_once"]`).click();
  assert.deepEqual(page.__errors, []);
});

test("4: кільце зʼявляється після відповіді; меню: відсоток, «Стиснути зараз», «Стискати автоматично»", async (t) => {
  const { page } = await boot(browser, t, RING_PORT_BASE, "turn_text");
  await openInside(page);
  const ring = page.locator(`${P} [data-agm-menu="ring"]`);
  assert.equal(await ring.count(), 0, "до першої відповіді кільця нема");
  await say(page, "привіт");
  await ring.waitFor();
  assert.match(await ring.getAttribute("aria-label"), /^Контекст заповнено на \d+%$/);
  const box = await ring.boundingBox();
  const mode = await page.locator(`${P} [data-agm-menu="mode"]`).boundingBox();
  assert.ok(box.x + box.width <= mode.x + 1, "лівіше кнопки режиму");
  await ring.click();
  const menu = page.locator(`${P} #agc-menu-ring`);
  await menu.locator('[role="menuitemcheckbox"]').click();
  await ring.click();
  await page.waitForFunction((s) => document.querySelector(s)?.getAttribute("aria-checked") === "false", `${P} #agc-menu-ring [role="menuitemcheckbox"]`);
  await menu.locator('[data-agm-act="shrink"]').click();
  await page.locator(`${P} .agc-sep`).waitFor({ timeout: 20000 });
  assert.equal(await ring.count(), 0, "після стиснення старе число не показується");
  assert.equal(await field(page).inputValue(), "");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
```

**Edit 1: `CHANGELOG.md`**

Find (exactly once):

```markdown
[Keep a Changelog](https://keepachangelog.com/); dates are DD.MM.YYYY.
```

Replace with:

```markdown
[Keep a Changelog](https://keepachangelog.com/); dates are DD.MM.YYYY.

## [Unreleased]

### Додано
- **Conversations of a task.** A clock button in the «Агент» panel head opens the list of this task's conversations: open an earlier one, start «Нова розмова», delete one.
  A turn that is running goes on when you switch; when another conversation waits for your answer, a line above the composer says so and opens it. Deleting a
  conversation removes Deai's own history of it; Claude Code keeps its transcript and removes it by its own schedule.
- **Context ring.** Left of the model and mode buttons: how full the conversation's context is, with «Стиснути зараз» and «Стискати автоматично». Switching the latter off
  affects only the processes Deai starts; your Claude Code settings are read, never written.

### Змінено
- A message sent while another conversation of the same task has a turn waiting now queues its own turn; it no longer moves that turn to your conversation.
- The options of the agent's question and the queue line are easier to read and to reach from the keyboard.
```

- [ ] **Step 2: Unit gate**

`live-ports.test.mjs` 2 pass; then the whole `npm test`.

- [ ] **Step 3: Live (needs Chromium; never beside another live run)**

```bash
node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-history.test.mjs
node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-flows.test.mjs tests/live/agent-island-composer.test.mjs tests/live/agent-command.test.mjs
node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/flow-edits.test.mjs tests/live/flow-edits-view.test.mjs tests/live/island-cards.test.mjs
```

Expected: green. These have not been run: a selector or a timing in the new file may need a fix, which is reported, not silently loosened.

- [ ] **Step 4: Live mutation rows**

```bash
python3 -B "$MUT/c1-mutate.py" lv-history-escape-dead lv-delete-hidden-from-keyboard lv-cards-missing-under-list lv-ring-menu-not-bound
```

Expected: 4 rows `killed`, `orphans: 0`.

- [ ] **Step 5: Look** at the list, the delete question, the ring and its menu, the line about another conversation, and the question card: uk and en, 1280 and 1440, panel and island composer, against the prototype shots `history`, `histDel`, `histDelTouch`, `ringPop`, `ringPopNarrow`.

- [ ] **Step 6: Commit**

```bash
git add -- CHANGELOG.md tests/live/agent-history.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(live): conversations and the context ring; changelog (C1 T8)" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- CHANGELOG.md tests/live/agent-history.test.mjs
```

---

## The hand checks (the owner's stand, real `claude`, about 15 minutes)

1. After a first answer the ring shows a believable percentage; after a turn that used a subagent the size is still that of the chosen model.
2. «Стиснути зараз» on a long conversation: «Стискаю розмову», the divider, no ring until the next answer, then a smaller number.
3. Switch «Стискати автоматично» off, send one message: the process has `--settings` with `autoCompactEnabled:false` (see the process list) and the answer comes.
4. In your own Claude Code, switch auto-compaction off with `/config`; reload the canvas: does the check say «Вимкнено у ваших налаштуваннях Claude Code»? Note which file the CLI wrote.
5. Open a conversation from last week; delete a conversation; switch between two while one works.

## Open points (recommendation each; nothing is decided silently)

| # | Point | Recommendation | Whose |
|---|---|---|---|
| 1 | `size` is the LARGEST `contextWindow` over all models in `modelUsage`; a subagent on a model with a bigger window would understate the percentage | check by hand (check 1); if real, take the window of the chat's model | engineering |
| 2 | With R1 the ring, and with it the check «Стискати автоматично», is not reachable before the first answer and after a compaction until the next one | keep R1 as written; if it bothers, show an empty ring | owner |
| 3 | The reading of their own settings covers `settings.json` of user, project and local. Managed settings are not read; if `/config` stores the toggle elsewhere, the reason is not shown | decide after hand check 4; do not read the global state file of Claude Code without a decision | owner |
| 4 | What the stream carries after `compact_boundary`, and whether `autoCompactEnabled:false` in `--settings` is honoured, are from documentation only | hand checks 2 and 3 | engineering |
| 5 | After a restart of the canvas the current conversation is the most recently active one, not the last one opened | keep | owner |
| 6 | The queue line shows the last queued turn and counts the others; × takes the last | keep | owner |
| 7 | The question card of the prototype has a header chip; the events carry no header, so none is drawn | leave for a later release | owner |
| 8 | The prototype warns from 90 %, the decision says 80 % | built 80 % | settled |
| 9 | No bound on the total size of the journals | leave; the list lets the designer delete | owner |

## Self-review

- Spec §8: list by date with open and delete (T4), delete removes journal and index entry only (unchanged server path), delete visible on touch (T4), ring
  with tooltip and popover (T6), divider (existing), queue line and question card (T7). A8a: the batch belongs to the task (unchanged), a send from another
  conversation queues its own turn (T1), the queue line names conversations (T5).
- Not here: before/after per turn (plan C2).
- Red numbers above were measured by applying each task's tests to the tree of the task before; green and mutation rows on the tree of the task.
  «Fails to load» is one failed file in the node runner.

## Appendix A: The mutation script (outside the repo: `$MUT/c1-mutate.py`)

Run from the root of the tree with the plan applied: `--anchors` (no tests), `unit`, `live`, or row names. 82 rows, 4 of them live.

````python
"""Мутаційний прогін плану C1 (поза деревом репо): `python3 -B mutate.py <імʼя…|all|unit|live>`, з кореня зібраного дерева (після плану C1). `unit` ганяє лише швидкі рядки (node `--test` одного файла), `live` — рядки живих тестів (потрібен Chromium).
Результат рядка: `killed` (червоний тест: охоронець справжній), `SURVIVED` (зелений: охоронець фіктивний → дописати тест, не ослабляти мутацію), `BAD-ANCHOR` (фрагмент знайдено не рівно один раз), `TIMEOUT` (тест завис).
Код виходу ненульовий, коли хоч один рядок не `killed` або лишилися осиротілі процеси."""
import atexit
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile

LIMIT_S = 120
LIVE_LIMIT_S = 300


def U(*names): return ['node', '--test', *[f'tests/{n}.test.mjs' for n in names]]
def _rx(s): return re.sub(r'([.*+?^${}()|\[\]\\])', r'\\\1', s)
def P(*mods): return ['python3', '-B', '-m', 'unittest', *[f'tests.{m}' for m in mods]]
def L(file, pattern): return ['node', '--test', '--test-concurrency=1', '--import', './tests/live/_env.mjs', '--test-name-pattern', _rx(pattern), f'tests/live/{file}.test.mjs']


_ROWS = [
    # ---- Task 1: rows of the history, queued turns
    ('hist-config-moves-the-date', 'app/agent_store.py', "if 'title' in fields or 'preview' in fields:", 'if True:', P('test_agent_history')),
    ('hist-row-never-busy', 'app/agent_hub.py', "out.append(dict(row, busy=busy, live=live,", "out.append(dict(row, busy=None, live=live,", P('test_agent_history')),
    ('hist-queued-row-idle', 'app/agent_hub.py', "else 'queued' if row['id'] in queued else None", 'else None', P('test_agent_history')),
    ('hist-queue-merges-across', 'app/agent_hub.py', "sealed = {q['turn'] for q in self._queue if (q['space'], q['task']) == (space, task) and q['chat'] != chat_id}", 'sealed = set()', P('test_agent_history')),
    ('hist-config-hides-journal', 'app/agent_hub.py', "        self._replay(e)                  # спершу історія з журналу", "        pass                             # спершу історія з журналу", P('test_agent_history')),
    # ---- Task 2: compact automatically, on the server
    ('comp-off-not-passed', 'app/agent_stream.py', "off['autoCompactEnabled'] = False", 'pass', P('test_agent_compaction')),
    ('comp-on-forced', 'app/agent_stream.py', "if not auto_compact:\n        off['autoCompactEnabled'] = False", "off['autoCompactEnabled'] = bool(auto_compact)", P('test_agent_compaction')),
    ('comp-two-flags', 'app/agent_stream.py', "flags += ['--settings', json.dumps(off, separators=(',', ':'))]", "flags += [x for k, v in off.items() for x in ('--settings', json.dumps({k: v}, separators=(',', ':')))]", P('test_agent_compaction')),
    ('comp-process-ignores-the-chat', 'app/agent_runner.py', "auto_compact=used['autoCompact'] != 'off', ", '', P('test_agent_compaction')),
    ('comp-change-not-held', 'app/agent_runner.py', "CONFIG_KEYS = ('model', 'effort', 'mode', 'autoCompact')", "CONFIG_KEYS = ('model', 'effort', 'mode')", P('test_agent_compaction')),
    ('comp-any-value', 'app/agent_runner.py', "ok = value in ('on', 'off')", 'ok = isinstance(value, str)', P('test_agent_compaction')),
    ('comp-config-event-silent', 'app/agent_events.py', "**({'autoCompact': p['autoCompact']} if p.get('autoCompact') in ('on', 'off') else {}),", '', P('test_agent_compaction')),
    ('comp-index-any-value', 'app/agent_store.py', "if v not in SWITCH:\n                        continue", 'if False:\n                        continue', P('test_agent_compaction')),
    ('comp-default-any-value', 'app/agent_store.py', "return isinstance(v, str) and (v in SWITCH if key == 'autoCompact' else bool(agent_stream.VALUE_RE.fullmatch(v)))", 'return isinstance(v, str) and bool(agent_stream.VALUE_RE.fullmatch(v))', P('test_agent_compaction')),
    ('comp-new-chat-forgets-default', 'app/agent_hub.py', ",\n                                auto_compact=prov.get('autoCompact'))", ')', P('test_agent_compaction')),
    ('comp-reopen-forgets-chat', 'app/agent_hub.py', "autoCompact=row.get('autoCompact') or 'on', ", '', P('test_agent_compaction')),
    ('comp-own-read-fails-loud', 'app/agent_hub.py', "return bool(fn(space)) if fn else False\n        except Exception:", "return bool(fn(space)) if fn else False\n        except KeyError:", P('test_agent_compaction')),
    ('comp-own-first-file-wins', 'app/agent_discover.py', "said = s['autoCompactEnabled']", "said = s['autoCompactEnabled'] if said is None else said", P('test_agent_compaction')),
    ('comp-own-variable-ignored', 'app/agent_discover.py', "if isinstance(env, dict) and env.get('DISABLE_AUTO_COMPACT') in ('1', 'true'):", 'if False:', P('test_agent_compaction')),
    # ---- Task 3: what the ring knows
    ('ring-used-survives-compaction', 'app/agent_events.py', "self._used = None               # старе число", "pass                            # старе число", P('test_agent_ring')),
    ('ring-size-survives-model-change', 'app/agent_events.py', "if self._model is not None:\n                    self._size = None", "if self._model is not None:\n                    pass", P('test_agent_ring')),
    ('ring-first-init-drops-size', 'app/agent_events.py', 'if isinstance(model, str) and model != self._model:\n                if self._model is not None:', 'if isinstance(model, str):\n                if True:', P('test_agent_ring')),
    ('ring-zeros-empty-the-context', 'app/agent_events.py', 'self._used = sum(x or 0 for x in n) or self._used', 'self._used = sum(x or 0 for x in n)', P('test_agent_ring')),
    ('ring-web-null-overwrites', 'app/agent-chat-model.js', 'used: ev.used ?? chat.usage?.used ?? null, size: ev.size ?? chat.usage?.size ?? null', 'used: ev.used, size: ev.size', U('agent-ring')),
    ('ring-web-stale-after-compaction', 'app/agent-chat-model.js', ' if (chat.usage) chat.usage = { ...chat.usage, used: null }; break;', ' break;', U('agent-ring')),
    ('ring-web-stale-window', 'app/agent-chat-model.js', 'chat.usage = { ...chat.usage, size: null };', 'chat.usage = { ...chat.usage };', U('agent-ring')),
    ('ring-web-not-repainted', 'app/agent-chat-model.js', '"user", "usage", "compacted"]);', '"user", "usage"]);', U('agent-ring')),
    # ---- Task 4: the list of conversations
    ('list-shows-empty', 'app/agent-history.js', '.filter(listed);\n  const head', ';\n  const head', U('agent-history')),
    ('list-title-raw', 'app/agent-history.js', 'esc(row.title || tr("agmHistUntitled"))', '(row.title || tr("agmHistUntitled"))', U('agent-history')),
    ('list-preview-raw', 'app/agent-history.js', 'esc(row.preview || "")', '(row.preview || "")', U('agent-history')),
    ('list-older-shows-time', 'app/agent-history.js', 'group === "older" ?', 'false ?', U('agent-history')),
    ('list-yesterday-is-older', 'app/agent-history.js', 'return ms >= dayStart(today - 1) ? "yesterday" : "older";', 'return "older";', U('agent-history')),
    ('list-busy-deletable', 'app/agent-history.js', 'row.busy ? ` aria-disabled="true"', 'false ? ` aria-disabled="true"', U('agent-history')),
    ('list-waiting-says-working', 'app/agent-history.js', 'Array.isArray(row.pending) && row.pending.length ?', 'false ?', U('agent-history')),
    ('list-uncapped', 'app/agent-history.js', 'all.slice(0, shown)', 'all', U('agent-history')),
    ('list-cap-silent', 'app/agent-history.js', 'const more = rest > 0 ?', 'const more = false ?', U('agent-history')),
    ('list-ctl-empty-chats-pile', 'app/agent-mode.js', 'if (unused()) { closeHistory(); return; }', '', U('agent-history')),
    ('list-ctl-old-stream-stays', 'app/agent-mode.js', 'closeStream(); st.chatId = id; st.chat = newChat(); seedOpening();', 'st.chatId = id; st.chat = newChat(); seedOpening();', U('agent-history')),
    ('list-ctl-switch-before-answer', 'app/agent-mode.js', 'await client.taskPost(task, "chat", { action: "open", chat: id });      // сервер', 'st.chatId = id; await client.taskPost(task, "chat", { action: "open", chat: id });      // сервер', U('agent-history')),
    ('list-ctl-busy-asked', 'app/agent-mode.js', 'if (!row || row.busy) return;', 'if (!row) return;', U('agent-history')),
    ('list-ctl-delete-unasked', 'app/agent-mode.js', 'if (name === "hist-del-yes" && st.histConfirm !== id) return;', '', U('agent-history')),
    ('list-ctl-refusal-drops-chat', 'app/agent-mode.js', 'if (!gone) {', 'if (false) {', U('agent-history')),
    ('list-ctl-current-deleted-kept', 'app/agent-mode.js', 'if (id === st.chatId) { closeStream(); st.chatId = null;', 'if (false) { closeStream(); st.chatId = null;', U('agent-history')),
    ('list-ctl-tab-keeps-list', 'app/agent-mode.js', 'if (name === "tab") { closeHistory(false);', 'if (name === "tab") {', U('agent-history')),
    ('list-ctl-send-keeps-list', 'app/agent-mode.js', 'if (name === "way" || name === "send") closeHistory(false);', 'if (name === "way") closeHistory(false);', U('agent-history')),
    ('list-head-after-close', 'app/flow-edits-view.js', '+ (typeof ui.tail === "string" ? ui.tail : "")', '', U('agent-history-wiring')),
    ('list-shell-cards-hidden', 'app/app.js', "agm?.tab() === 'chat' && !agm.historyOpen();", "agm?.tab() === 'chat';", U('agent-history-wiring', 'island-cards-wiring')),
    ('list-shell-scroll-to-bottom', 'app/app.js', 'if (isHist) { if (!wasHist) el.scrollTop = 0; }', 'if (false) { el.scrollTop = 0; }', U('agent-history-wiring')),
    # ---- Task 5: the other conversation
    ('else-banner-missing', 'app/agent-views.js', 'return { queue: elsewhereHTML(other) + queueRowHTML', 'return { queue: queueRowHTML', U('agent-elsewhere')),
    ('else-own-ask-banner', 'app/agent-mode.js', 'typeof x.chat === "string" && x.chat !== st.chatId', 'typeof x.chat === "string"', U('agent-elsewhere')),
    ('else-other-task-banner', 'app/agent-mode.js', 'x.space === space && x.task === task && ', '', U('agent-elsewhere')),
    ('else-title-raw', 'app/agent-views.js', '<span class="agc-elsewhere__t">${esc(tr(', '<span class="agc-elsewhere__t">${(tr(', U('agent-elsewhere')),
    ('else-title-splits-emoji', 'app/agent-views.js', 'const x = Array.from(String(s || "").replace(/\\s+/g, " ").trim()); return x.length > 40', 'const x = String(s || "").replace(/\\s+/g, " ").trim().split(""); return x.length > 40', U('agent-elsewhere')),
    ('else-queue-names-nobody', 'app/agent-mode.js', 'const from = q && typeof q.chat === "string" && q.chat !== st.chatId ? titleOf(q.chat) : null;', 'const from = null;', U('agent-elsewhere')),
    ('else-queue-count-silent', 'app/agent-mode.js', 'const more = q ? st.batch.turns.filter((x) => x.state === "queued").length - 1 : 0;', 'const more = 0;', U('agent-elsewhere')),
    ('else-want-forgotten', 'app/agent-mode.js', 'if (!st.loaded) { st.wanted = id; return; }', 'if (!st.loaded) return;', U('agent-elsewhere')),
    ('else-shell-asks-not-passed', 'app/app.js', 'agm?.setAsks(asks);', '', U('agent-elsewhere')),
    ('else-shell-toast-opens-current', 'app/app.js', "agmGoToAsk(plan.go, want), ASK_TOAST_MS", "agmGoToAsk(plan.go, null), ASK_TOAST_MS", U('agent-elsewhere')),
    # ---- Task 6: the context ring
    ('ui-ring-drawn-unknown', 'app/agent-ring.js', 'if (!usage || !known(usage.used) || !known(usage.size)) return null;', 'if (!usage) return null;', U('agent-ring-ui')),
    ('ui-ring-over-hundred', 'app/agent-ring.js', 'Math.min(100, Math.round((usage.used / usage.size) * 100))', 'Math.round((usage.used / usage.size) * 100)', U('agent-ring-ui')),
    ('ui-ring-never-warns', 'app/agent-ring.js', 'hot: pct >= RING_HOT', 'hot: false', U('agent-ring-ui')),
    ('ui-ring-shrink-always', 'app/agent-ring.js', 'disabled: !canShrink.ok, why: canShrink.ok ? "" : tr(canShrink.why), ', '', U('agent-ring-ui')),
    ('ui-ring-held-hidden', 'app/agent-ring.js', 'const on = (held ?? config?.autoCompact) !== "off";', 'const on = config?.autoCompact !== "off";', U('agent-ring-ui')),
    ('ui-ring-own-off-silent', 'app/agent-ring.js', 'why: on && ownOff ? tr("agmAutoOwnOff") : "", ', '', U('agent-ring-ui')),
    ('ui-ring-after-mode', 'app/agent-views.js', 'ringHTML({ usage, config, ownOff, canShrink }) + modelMenuHTML(config) + modeMenuHTML(config)', 'modelMenuHTML(config) + modeMenuHTML(config) + ringHTML({ usage, config, ownOff, canShrink })', U('agent-ring-ui')),
    ('ui-shrink-while-running', 'app/agent-mode.js', 'if (st.chat.turnOpen || queued()) return { ok: false, why: "agmShrinkBusy" };', 'if (false) return null;', U('agent-ring-ui')),
    ('ui-shrink-empty-chat', 'app/agent-mode.js', 'return shrinkCommand() && st.chat.rows.some((r) => r.kind === "user" && !r.command) ? { ok: true }', 'return shrinkCommand() ? { ok: true }', U('agent-ring-ui')),
    ('ui-shrink-unguarded', 'app/agent-mode.js', 'if (name === "shrink" && !(usable() && st.chatId && canShrink().ok)) return;', '', U('agent-ring-ui')),
    ('ui-shrink-sends-the-draft', 'app/agent-mode.js', '{ text: `/${shrinkCommand().name}`, chat: st.chatId }', '{ text: st.text, chat: st.chatId }', U('agent-ring-ui')),
    ('ui-shrink-silent-failure', 'app/agent-mode.js', 'const sends = name === "send" || name === "retry" || name === "shrink";', 'const sends = name === "send" || name === "retry";', U('agent-ring-ui')),
    ('ui-row-auto-lost', 'app/agent-mode.js', '...(r.autoCompact ? { autoCompact: r.autoCompact } : {}), ', '', U('agent-ring-ui')),
    ('ui-event-auto-lost', 'app/agent-chat-model.js', '...(ev.autoCompact ? { autoCompact: ev.autoCompact } : {}), ', '', U('agent-ring-ui')),
    ('ui-own-off-not-read', 'app/agent-mode.js', 'st.ownOff = c.ownCompactOff === true;\n    st.chats = arr(c.chats);\n    st.batch = {', 'st.chats = arr(c.chats);\n    st.batch = {', U('agent-ring-ui')),
    ('ui-guard-command-name-in-web', 'app/agent-mode.js', 'const shrinkCommand = () => st.openCmds.find(', 'const shrinkCommand = () => ({ name: "compact" }) || "/compact" && st.openCmds.find(', U('agent-stage-a-scope', 'agent-ring-ui')),
    # ---- Task 7: polish of the question card and the queue line
    ('pol-choice-not-marked', 'app/agent-mode.css', '.agc-opt:has(input:checked){border-color:var(--ds-accent)}', '.agc-opt:has(input:checked){}', U('agent-polish-css')),
    ('pol-focus-invisible', 'app/agent-mode.css', '.agc-opt:has(input:focus-visible){outline:2px solid var(--ds-focus);outline-offset:1px}', '.agc-opt:has(input:focus-visible){outline:0}', U('agent-polish-css')),
    ('pol-long-option-overflows', 'app/agent-mode.css', '.agc-opt span{min-width:0;overflow-wrap:anywhere}', '.agc-opt span{}', U('agent-polish-css')),
    ('pol-cancel-pushed-out', 'app/agent-mode.css', '.agc-queue__h>.ds-btn{flex:none}', '.agc-queue__h>.ds-btn{}', U('agent-polish-css')),
    # ---- Task 8: live rows (Chromium, one at a time)
    ('lv-history-escape-dead', 'app/app.js', "if (e.key !== 'Escape' || !agm?.historyOpen() || composerEl.contains(e.target)) return;", 'return;', L('agent-history', '1:')),
    ('lv-delete-hidden-from-keyboard', 'app/agent-mode.css', '.agc-hrow:is(:hover,:focus-within)>.ds-btn{opacity:1}', '.agc-hrow:hover>.ds-btn{opacity:1}', L('agent-history', '2:')),
    ('lv-cards-missing-under-list', 'app/app.js', "agm?.tab() === 'chat' && !agm.historyOpen();", "agm?.tab() === 'chat';", L('agent-history', '3:')),
    ('lv-ring-menu-not-bound', 'app/agent-ring.js', 'data-agm-menu="ring" ', '', L('agent-history', '4:')),

]

MUTATIONS = {n: (f, o, nw, c) for n, f, o, nw, c in _ROWS}
assert len(MUTATIONS) == len(_ROWS), "duplicate row name"

_restore = []          # [(path, original)]: файл, що зараз мутований, повертається на місце навіть при Ctrl-C чи SIGTERM


def _undo():
    while _restore:
        path, orig = _restore.pop()
        open(path, 'w', encoding='utf-8').write(orig)


atexit.register(_undo)
for _sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    signal.signal(_sig, lambda *_: sys.exit(130))


def anchors_ok(name):
    path, old, _new, _cmd = MUTATIONS[name]
    olds = old if isinstance(old, list) else [old]
    if not os.path.isfile(path):                       # файл ще не створено (задача попереду): BAD-ANCHOR саме цього рядка, не збій скрипта
        return False
    src = open(path, encoding='utf-8').read()
    return all(src.count(o) == 1 for o in olds)


def is_live(name):
    return any(str(a).startswith('tests/live/') for a in MUTATIONS[name][3])


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    olds, news = (old, new) if isinstance(old, list) else ([old], [new])     # список: охоронців кілька, мутація знімає їх усі разом
    if not os.path.isfile(path):
        return 'BAD-ANCHOR'
    src = open(path, encoding='utf-8').read()
    if any(src.count(o) != 1 for o in olds):
        return 'BAD-ANCHOR'
    mutated = src
    for o, n in zip(olds, news):
        mutated = mutated.replace(o, n)
    _restore.append((path, src))
    open(path, 'w', encoding='utf-8').write(mutated)
    home = tempfile.mkdtemp(prefix='mut-home-')
    env = {k: v for k, v in os.environ.items() if k != 'DEAI_HOME'}      # заданий `DEAI_HOME` без причини червонить test_legacy_comments
    env.update(HOME=home, PYTHONDONTWRITEBYTECODE='1')                           # жодна мутація не торкається справжніх ~/.deai і ~/.claude
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, start_new_session=True)
    try:
        try:
            p.communicate(timeout=LIVE_LIMIT_S if is_live(name) else LIMIT_S)
            res = 'killed' if p.returncode != 0 else 'SURVIVED'
        except subprocess.TimeoutExpired:
            res = 'TIMEOUT'
            try:                                                 # лише СВОЯ група процесів, за pid власного нащадка: жодного pkill за шаблоном
                os.killpg(p.pid, signal.SIGTERM)
                p.communicate(timeout=10)
            except (subprocess.TimeoutExpired, ProcessLookupError):
                try: os.killpg(p.pid, signal.SIGKILL)
                except ProcessLookupError: pass
                p.communicate()
    finally:
        _undo()
        shutil.rmtree(home, ignore_errors=True)
    return res


MARKERS = ('serve.py', 'ms-playwright', 'headless_shell', 'chrome-headless')


def orphans():
    """Осиротілі (ppid 1) серверні й браузерні процеси, яких мутований прогін міг лишити. Чужі живі процеси (з живим батьком) не рахуються."""
    out = subprocess.run(['ps', '-axo', 'pid=,ppid=,command='], capture_output=True, text=True).stdout
    found = []
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3 and parts[1] == '1' and any(m in parts[2] for m in MARKERS):
            found.append(line.strip())
    return found


if __name__ == '__main__':
    if sys.argv[1:2] == ['--anchors']:                  # без імен — усі рядки; з іменами — лише названі (рядок без запису в таблиці — помилка вводу)
        want = sys.argv[2:] or list(MUTATIONS)
        unknown = [n for n in want if n not in MUTATIONS]
        if unknown:
            print('UNKNOWN-ROW ' + ' '.join(unknown))
            sys.exit(2)
        bad = [n for n in want if not anchors_ok(n)]
        for n in bad:
            print('BAD-ANCHOR  ' + n)
        print(f'rows: {len(want)}, bad anchors: {len(bad)}')
        sys.exit(1 if bad else 0)
    pick = {'all': lambda n: True, 'unit': lambda n: not is_live(n), 'live': is_live}
    names = [n for n in MUTATIONS if pick[sys.argv[1]](n)] if sys.argv[1:2] and sys.argv[1] in pick else sys.argv[1:]
    unknown = [n for n in names if n not in MUTATIONS]
    if unknown:
        print('UNKNOWN-ROW ' + ' '.join(unknown))
        sys.exit(2)
    before = set(orphans())
    bad = 0
    for n in names:
        res = run_one(n)
        print(f'{res:11} {n}', flush=True)
        bad += res != 'killed'
    left = [x for x in orphans() if x not in before]
    for line in left:
        print('ORPHAN      ' + line)
    print(f'rows: {len(names)}, not killed: {bad}, orphans: {len(left)}')
    sys.exit(1 if bad or left else 0)
````

## Appendix B: Anchor check and the older tables

```bash
python3 -B "$MUT/c1-mutate.py" --anchors      # rows: 82, bad anchors: 0
python3 -B "$MUT/c1-mutate.py" unit           # 78 rows, all killed, orphans: 0
```

The older tables (A1, A2, A3, A4, A5, B1, B2a, B2b, B3a) were anchor-checked before and after this plan. Twelve rows lose their anchor BECAUSE OF THIS
PLAN. One is retired; the other eleven were repointed, and each repointed row was run with the unit test named and is `killed`. Rows that already had bad
anchors on the reference tree are not listed. Older rows that keep their anchors were not run again, and the table of B3b was not checked (it is not built).

| Table | Row | New fragment (file: old → mutant) | Test |
|---|---|---|---|
| A1 | `defaults-accept-any-option` | `agent_store.py`: the `if provider not in PROVIDERS … not _option_ok(key, value):` line → `if not isinstance(value, str):` | `test_agent_store` |
| A1 | `defaults-fast-option-back` | `agent_store.py`: `OPTION_KEYS = ('model', 'effort', 'autoCompact')` → plus `'fast'` | `test_agent_store` |
| A1 | `store-option-length-only` | `agent_store.py`: `bool(agent_stream.VALUE_RE.fullmatch(v)))` → `0 < len(v) <= 80)` | `test_agent_store` |
| A1 | `stream-hooks-flag-dropped` | `agent_stream.py`: `off['disableAllHooks'] = True` → `pass` | `test_agent_stream` |
| A2 | `hub-merged-send-keeps-the-old-chat` | retired: merging across conversations is gone; `hist-queue-merges-across` guards the new rule | — |
| A3 | `mode-replay-reloads-per-turn` | `agent-mode.js`: `if (!ev.replay && RELOAD_BATCH.has(ev.type)) {` → without `!ev.replay &&` | `agent-mode` |
| A3 | `model-config-held-shared` | `agent-chat-model.js`: `held: obj(ev.held), pending: obj(ev.pending) };` → `held: ev.held, pending: ev.pending };` | `agent-chat-model` |
| A3 | `model-usage-cost-lost` | `agent-chat-model.js`: `cost: ev.cost \|\| null, rate` → `cost: null, rate` | `agent-chat-model` |
| A4 | `app-update-back-not-applied` | `app.js`: `agmApplyBack(agm);` with the `return agm;` line after it → `return agm;` alone | `agent-update-busy` (the older row ran a live test) |
| B2b | `cards-hidden-whenever-panel-open` | `app.js`: `const chatVisible = agentOpen && agm?.tab() === 'chat' && !agm.historyOpen();` → `const chatVisible = agentOpen;` | `island-cards-wiring` |
| B3a | `lim-usage-not-repainted` | `agent-chat-model.js`: `"history", "user", "usage", "compacted"]);` → without `"usage"` | `limit-note` |
| B3a | `cmd-route-no-commands` | `agent_routes.py`: `'commands': agent_events.opening_commands(),` → `'commands': [],` | `test_agent_routes`, `test_agent_command`, `test_agent_http` |
