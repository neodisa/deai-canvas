# Agent Mode, Stage A1: Core (ACP client, runtime, runner, policy, store) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the process-and-protocol core of «Тут» (agent mode): an ACP client over stdio, the runtime check and pinned adapter install, one supervised adapter process per chat, the permission and question policy, the `agent.json` defaults and the chat index, and a scripted fake ACP agent that every later test runs against. After this plan nothing is visible in the canvas yet, but every piece is complete and tested on its own.

**Architecture:** Plain Python modules under `app/`, standard library only, one responsibility each: `acp` (JSON-RPC over NDJSON), `agent_policy` (pure decisions), `agent_store` (two JSON files), `agent_proc` (clean env, process group, reaping), `agent_runner` (one `Chat` state machine), `agent_runtime` (node, adapter, `claude`, login state). No module imports `serve`; the canvas glue comes in plan A2. Tests drive a scripted fake agent (`tests/fixtures/acp/`), never a real `claude` and never a real adapter.

**Tech Stack:** Python 3 standard library (`threading`, `subprocess`, `json`, `unittest`), Node ≥ 22 and npm only for the real adapter (a manual, networked step, Task 8). No new npm dependency in the app: the adapter lives in its own `package.json` + `package-lock.json` under `app/agent-runtime/claude/`.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md` (stage A = sections 3, 4, 4a, 5, 6 / A1–A10; section 4a overrides earlier guesses). Follows the spec update of commits 8ea8a5e3 and 04fdc4bd: canvas agents run with `disableAllHooks`, and `settingSources` is NOT overridden.

---

## Shared rules (all three stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. Message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard, policy check and limit gets a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation.
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch processes, permissions, the token guard, SSE, the slot queue or the background-shell reaping. After the commit of such a task a second agent reviews that task's diff alone and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, `~/.claude` settings, `~/deai-*`, `~/Liga` or `~/.gitconfig`. They use temp dirs, a throwaway `HOME` and `DEAI_HOME` (the `ptest` helper of Task 0), no network, no real `claude`, no real adapter. Run Python tests with `python3 -B` (a stale `.pyc` hides a mutation).
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. UI strings (plan A3) go through `t()` in `app/i18n.js`.
7. **Reference recordings.** The controller provides the path to the step-0 recordings of the real adapter for reference. They are read-only guidance for the shapes in spec §4a. Never copy a recording into the repo: scenario files are written by hand and scrubbed (`<TASK>` instead of a path, fixed UUIDs, no email, no account payloads, short lists).

## File map (plan A1)

| File | Responsibility |
|---|---|
| `app/acp.py` | JSON-RPC 2.0 client over NDJSON on a pair of streams: requests with timeouts, notifications, agent-initiated requests, EOF handling, line cap |
| `app/agent_policy.py` | Pure: UI modes, permission decisions (auto-allow only `deai` read tools and this chat's own adapter images under Claude's temp root, a long command shown in full), reject/select outcomes, `elicitation` form parsing and answer building, text cleaning |
| `app/agent_store.py` | `<DEAI_HOME>/agent.json` defaults (decision 7) and `<DEAI_HOME>/agent/chats.json` chat index |
| `app/agent_proc.py` | Clean environment, rotating stderr log, own session and process group, stop = close stdin → SIGTERM group → SIGKILL, descendant snapshots matched by pid+lstart, reaping |
| `app/agent_runner.py` | One `Chat`: open (`session/new` / `session/load`), stored config, turns, cancel, permission and question cards, error classes, close |
| `app/agent_runtime.py` | node ≥ 22, adapter pin and install, `claude` discovery, `claude auth status`, test seam `DEAI_AGENT_ADAPTER_CMD` |
| `app/agent-runtime/claude/package.json` (+ `package-lock.json`, manual) | The pinned adapter |
| `tests/fixtures/acp/fake_agent.py`, `tests/fixtures/acp/scenarios/*.ndjson` | Scripted fake ACP agent and its scenarios |
| `tests/test_acp.py`, `test_fake_agent.py`, `test_agent_policy.py`, `test_agent_store.py`, `test_agent_proc.py`, `test_agent_runner.py`, `test_agent_runtime.py`, `test_agent_adapter_pin.py` | One test file per module |

---

## Tasks


### Task 0: Pre-flight

**Files:**
- Check: `git, node, npm, full baseline`
- Out of repo: `$MUT/mutate.py (Appendix A)`

- [ ] **Step 1: Confirm branch, clean tree, version**

```bash
git rev-parse --abbrev-ref HEAD
git status --porcelain
grep '"version"' package.json
BASE="$(git rev-parse HEAD)"; echo "$BASE"
```

Expected: `feat/agent-mode`; empty status (untracked files outside your plan are fine, tracked changes are not); `"version": "0.43.1"`; a commit SHA (keep `$BASE` for the hygiene scan of the gate).

- [ ] **Step 2: Baseline: the whole suite is green BEFORE any change**

```bash
python3 -B -m unittest discover -s tests 2>&1 | tail -4
python3 -B -m unittest discover -s bin -p 'test_*.py' 2>&1 | tail -3
python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -3
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: every Python run ends with `OK`; node shows `# fail 0`. Write the test counts down: a later regression is measured against them. A red baseline stops the plan: report it to the controller.

- [ ] **Step 3: Node ≥ 22 is present (the adapter needs it; the unit tests do not)**

```bash
node --version
npm --version
```

Expected: `v22.x` or higher. If node is older or missing, stop and tell the controller: Tasks 1–7 still work without it, Task 8 and the hand checklist of plan A3 do not. Do this BEFORE the `ptest` helper below swaps `HOME` (node may be found through `~`).

- [ ] **Step 4: Create the mutation script outside the repo**

Copy the script of **Appendix A** to a directory outside the repository and remember it:

```bash
MUT="$(mktemp -d)"
# write Appendix A to "$MUT/mutate.py"
python3 -B -c "import ast,sys; ast.parse(open(sys.argv[1]).read())" "$MUT/mutate.py" && echo syntax-ok
```

Expected: `syntax-ok`.

- [ ] **Step 5: Define the isolated test helper (re-define it in every new shell)**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -m unittest "$@"; }
```

Every `ptest tests.test_x` below runs with a throwaway `HOME` and `DEAI_HOME`.


### Task 1: ACP client (`app/acp.py`)

> **Dedicated reviewer: yes** (protocol reader thread, pipes, EOF). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

A generic JSON-RPC 2.0 client over NDJSON on two streams. It knows nothing about Claude or Deai: requests with timeouts, notifications, requests FROM the agent answered later, EOF waking every waiter, one `on_close` call, and a line cap that skips an over-long line instead of dying.

**Files:**
- Create: `app/acp.py`
- Test: `tests/test_acp.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_acp.py`:

```python
"""Клієнт ACP (`app/acp.py`): кадрування NDJSON, зіставлення відповідей, сповіщення, запити агента до клієнта, закриття."""
import io
import json
import os
import sys
import threading
import time
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import acp  # noqa: E402


class Pipe:
    """Пара потоків: `feed` пише в те, що читає клієнт (stdout агента); `sent` збирає те, що клієнт пише (stdin агента)."""

    def __init__(self):
        r, w = os.pipe()
        self.reader = os.fdopen(r, 'rb', buffering=0)
        self.feed_fd = w
        self.sent = io.BytesIO()

    def feed(self, data):
        os.write(self.feed_fd, data if isinstance(data, bytes) else data.encode())

    def eof(self):
        os.close(self.feed_fd)

    def lines(self):
        return [json.loads(x) for x in self.sent.getvalue().splitlines()]


def wait_for(pred, timeout=5.0):
    """Дочекатись умови не довше `timeout` с (замість вічного `while`: зависання тесту — це збій, а не годинник)."""
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.005)
    return False


def make(**kw):
    p = Pipe()
    c = acp.Client(p.sent, io.BufferedReader(p.reader), **kw).start()
    return p, c


class Framing(unittest.TestCase):
    def test_out_of_order_responses_go_to_their_own_request(self):
        p, c = make()
        box = {}
        ta = threading.Thread(target=lambda: box.update(a=c.request('a', {}, timeout=5)))
        ta.start()
        self.assertTrue(wait_for(lambda: len(p.lines()) >= 1))
        tb = threading.Thread(target=lambda: box.update(b=c.request('b', {}, timeout=5)))
        tb.start()
        self.assertTrue(wait_for(lambda: len(p.lines()) >= 2))
        ids = {m['method']: m['id'] for m in p.lines()}
        p.feed(json.dumps({'jsonrpc': '2.0', 'id': ids['b'], 'result': 'for-b'}) + '\n')
        p.feed(json.dumps({'jsonrpc': '2.0', 'id': ids['a'], 'result': 'for-a'}) + '\n')
        ta.join(5)
        tb.join(5)
        self.assertEqual((box['a'], box['b']), ('for-a', 'for-b'))

    def test_response_arrives_in_two_writes(self):
        p, c = make()
        box = {}
        t = threading.Thread(target=lambda: box.update(r=c.request('initialize', {'protocolVersion': 1}, timeout=5)))
        t.start()
        self.assertTrue(wait_for(lambda: p.sent.getvalue()))
        body = json.dumps({'jsonrpc': '2.0', 'id': 1, 'result': {'ok': True}})
        p.feed(body[:10])                     # половина рядка
        p.feed(body[10:] + '\n')
        t.join(5)
        self.assertEqual(box['r'], {'ok': True})
        self.assertEqual(p.lines()[0]['method'], 'initialize')

    def test_two_messages_in_one_write_and_interleaving(self):
        notes = []
        p, c = make(on_notification=lambda m, params: notes.append((m, params)))
        box = {}
        t = threading.Thread(target=lambda: box.update(r=c.request('x', timeout=5)))
        t.start()
        self.assertTrue(wait_for(lambda: p.sent.getvalue()))
        p.feed('{"jsonrpc":"2.0","method":"session/update","params":{"n":1}}\n{"jsonrpc":"2.0","id":1,"result":7}\n'
               '{"jsonrpc":"2.0","method":"session/update","params":{"n":2}}\n')
        t.join(5)
        self.assertEqual(box['r'], 7)
        p.feed('')
        for _ in range(200):
            if len(notes) == 2:
                break
            threading.Event().wait(0.01)
        self.assertEqual([n[1]['n'] for n in notes], [1, 2])

    def test_noise_and_non_objects_are_skipped(self):
        notes = []
        p, c = make(on_notification=lambda m, params: notes.append(m))
        p.feed('not json\n[1,2]\n"x"\n{"jsonrpc":"2.0","method":"ok","params":{}}\n')
        for _ in range(200):
            if notes:
                break
            threading.Event().wait(0.01)
        self.assertEqual(notes, ['ok'])

    def test_error_response_raises_acperror(self):
        p, c = make()
        box = {}

        def go():
            try:
                c.request('session/load', timeout=5)
            except acp.AcpError as e:
                box['e'] = e
        t = threading.Thread(target=go)
        t.start()
        self.assertTrue(wait_for(lambda: p.sent.getvalue()))
        p.feed('{"jsonrpc":"2.0","id":1,"error":{"code":-32002,"message":"Resource not found"}}\n')
        t.join(5)
        self.assertEqual((box['e'].code, box['e'].message), (-32002, 'Resource not found'))

    def test_timeout(self):
        p, c = make()
        with self.assertRaises(TimeoutError):
            c.request('x', timeout=0.05)

    def test_start_request_has_written_the_frame_before_it_returns_and_wait_collects_the_answer(self):
        p, c = make()
        w = c.start_request('session/prompt', {'a': 1})
        self.assertEqual([(m['method'], m['params']) for m in p.lines()], [('session/prompt', {'a': 1})])        # кадр уже в каналі, відповіді ще нема
        p.feed(json.dumps({'jsonrpc': '2.0', 'id': w.rid, 'result': {'stopReason': 'end_turn'}}) + '\n')
        self.assertEqual(c.wait(w, 5), {'stopReason': 'end_turn'})
        self.assertEqual(c._wait, {})

    def test_wait_forgets_the_waiter_on_timeout_and_a_failed_write_never_registers_one(self):
        p, c = make()
        w = c.start_request('x')
        with self.assertRaises(TimeoutError):
            c.wait(w, 0.05)
        self.assertEqual(c._wait, {})

        class Broken:
            def write(self, data):
                raise OSError('gone')

            def flush(self):
                pass
        q, c2 = make()
        c2._out = Broken()
        with self.assertRaises(acp.AcpClosed):
            c2.start_request('y')
        self.assertEqual(c2._wait, {})

    def test_start_request_on_a_closed_client_raises(self):
        p, c = make()
        c.close()
        with self.assertRaises(acp.AcpClosed):
            c.start_request('x')


class AgentRequests(unittest.TestCase):
    def test_request_does_not_block_the_reader_and_is_answered_later(self):
        got = []
        p, c = make(on_request=lambda req: got.append(req), on_notification=lambda m, pr: got.append(m))
        p.feed('{"jsonrpc":"2.0","id":9,"method":"session/request_permission","params":{"a":1}}\n'
               '{"jsonrpc":"2.0","method":"session/update","params":{}}\n')
        for _ in range(200):
            if len(got) == 2:
                break
            threading.Event().wait(0.01)
        self.assertEqual(got[1], 'session/update')       # читач пішов далі, не чекаючи відповіді на запит
        req = got[0]
        req.respond({'outcome': {'outcome': 'cancelled'}})
        req.respond({'again': True})                     # другу відповідь ігноруємо
        self.assertEqual(p.lines(), [{'jsonrpc': '2.0', 'id': 9, 'result': {'outcome': {'outcome': 'cancelled'}}}])

    def test_unknown_request_without_handler_gets_method_not_found(self):
        p, c = make()
        p.feed('{"jsonrpc":"2.0","id":3,"method":"fs/read","params":{}}\n')
        for _ in range(200):
            if p.sent.getvalue():
                break
            threading.Event().wait(0.01)
        self.assertEqual(p.lines()[0]['error']['code'], -32601)


class Closing(unittest.TestCase):
    def test_eof_wakes_waiters_and_calls_on_close_once(self):
        closed = []
        p, c = make(on_close=lambda: closed.append(1))
        box = {}

        def go():
            try:
                c.request('x', timeout=5)
            except acp.AcpClosed:
                box['closed'] = True
        t = threading.Thread(target=go)
        t.start()
        self.assertTrue(wait_for(lambda: p.sent.getvalue()))
        p.eof()
        t.join(5)
        self.assertTrue(box.get('closed'))
        for _ in range(200):
            if closed:
                break
            threading.Event().wait(0.01)
        self.assertEqual(closed, [1])
        with self.assertRaises(acp.AcpClosed):
            c.request('y')

    def test_own_close_does_not_call_on_close(self):
        closed = []
        p, c = make(on_close=lambda: closed.append(1))
        c.close()
        p.eof()
        threading.Event().wait(0.1)
        self.assertEqual(closed, [])

    def test_overlong_line_is_skipped(self):
        notes = []
        p, c = make(on_notification=lambda m, pr: notes.append(m))
        old = acp.MAX_LINE
        acp.MAX_LINE = 64
        try:
            p.feed('{"jsonrpc":"2.0","method":"big","params":{"x":"' + 'a' * 300 + '"}}\n{"jsonrpc":"2.0","method":"small","params":{}}\n')
            for _ in range(200):
                if notes:
                    break
                threading.Event().wait(0.01)
        finally:
            acp.MAX_LINE = old
        self.assertEqual(notes, ['small'])


class Abort(unittest.TestCase):
    def test_abort_wakes_waiters_and_reports_the_close_once_even_without_eof(self):
        closed = []
        p, c = make(on_close=lambda: closed.append(1))          # `p.feed_fd` лишається відкритим: EOF не прийде (кінець труби тримає нащадок)
        self.addCleanup(lambda: os.close(p.feed_fd))
        box = {}

        def call():
            try:
                c.request('x', {}, timeout=5)
            except acp.AcpClosed:
                box['closed'] = True
        t = threading.Thread(target=call)
        t.start()
        self.assertTrue(wait_for(lambda: p.sent.getvalue()))
        c.abort()
        t.join(5)
        self.assertTrue(box.get('closed'))
        c.abort()
        self.assertEqual(closed, [1])
        self.assertTrue(c.closed)


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_acp
```

Expected: `FAILED (errors=1)` with `ModuleNotFoundError: No module named 'acp'`.

- [ ] **Step 3: Implement the client**

Create `app/acp.py`:

```python
"""Клієнт ACP (Agent Client Protocol): JSON-RPC 2.0 по NDJSON через stdio. Загальний, про Deai нічого не знає.

Читач-потік розбирає рядки й розкладає: відповіді — до очікувачів запитів, сповіщення — в `on_notification`, запити агента до
клієнта — в `on_request` (обробник НЕ блокує читача: відповідь він дає потім через `Incoming.respond`). stdlib.
"""
import json
import threading

MAX_LINE = 16 * 1024 * 1024        # один рядок протоколу (повтор base64 зображень у tool_call_update буває великий)


class AcpError(Exception):
    """Помилка JSON-RPC від агента: `code`, `message`, `data`."""

    def __init__(self, code, message, data=None):
        super().__init__(f'{code}: {message}')
        self.code, self.message, self.data = code, message, data


class AcpClosed(Exception):
    """Зʼєднання закрито (агент завершився чи клієнт закрито), поки запит чекав відповіді."""


class Incoming:
    """Запит агента до клієнта. Відповісти можна один раз — з будь-якого потоку."""

    def __init__(self, client, rid, method, params):
        self._client, self.id, self.method, self.params = client, rid, method, params
        self._done = False
        self._lock = threading.Lock()

    def _once(self):
        with self._lock:
            if self._done:
                return False
            self._done = True
            return True

    def respond(self, result):
        if self._once():
            self._client._send({'jsonrpc': '2.0', 'id': self.id, 'result': result})

    def error(self, code, message):
        if self._once():
            self._client._send({'jsonrpc': '2.0', 'id': self.id, 'error': {'code': code, 'message': message}})


class _Wait:
    def __init__(self):
        self.event = threading.Event()
        self.result = self.error = None


class Client:
    def __init__(self, out, inp, on_notification=None, on_request=None, on_close=None, name='acp'):
        """`out` — куди писати (stdin агента), `inp` — звідки читати (stdout агента); обидва бінарні потоки."""
        self._out, self._in = out, inp
        self._on_note = on_notification or (lambda method, params: None)
        self._on_req = on_request
        self._on_close = on_close or (lambda: None)
        self._wlock = threading.Lock()
        self._lock = threading.Lock()
        self._next = 0
        self._wait = {}
        self._closed = False
        self._thread = threading.Thread(target=self._read, name=f'{name}-reader', daemon=True)

    def start(self):
        self._thread.start()
        return self

    @property
    def closed(self):
        return self._closed

    def _send(self, obj):
        data = (json.dumps(obj, ensure_ascii=False) + '\n').encode('utf-8')
        with self._wlock:
            if self._closed:
                raise AcpClosed()
            try:
                self._out.write(data)
                self._out.flush()
            except (OSError, ValueError) as e:       # ValueError: потік уже закрито
                raise AcpClosed() from e

    def start_request(self, method, params=None):
        """Крок «послати»: id, очікувач і кадр у каналі (запис під `_wlock`). Повертає очікувача для `wait`. Хто має знати, що запит УЖЕ в каналі
        (скасування ходу не має обганяти `session/prompt`), користується цим кроком окремо від очікування."""
        with self._lock:
            if self._closed:
                raise AcpClosed()
            self._next += 1
            rid = self._next
            w = self._wait[rid] = _Wait()
        w.rid, w.method = rid, method
        try:
            self._send({'jsonrpc': '2.0', 'id': rid, 'method': method, 'params': params if params is not None else {}})
        except BaseException:
            with self._lock:
                self._wait.pop(rid, None)
            raise
        return w

    def wait(self, w, timeout=None):
        """Крок «чекати»: відповідь на запит, початий `start_request` (помилка агента → `AcpError`, закриття → `AcpClosed`, час → `TimeoutError`)."""
        try:
            if not w.event.wait(timeout):
                raise TimeoutError(w.method)
        finally:
            with self._lock:
                self._wait.pop(w.rid, None)
        if w.error is not None:
            e = w.error
            raise AcpError(e.get('code', -32603), str(e.get('message', '')), e.get('data'))
        if w.result is _CLOSED:
            raise AcpClosed()
        return w.result

    def request(self, method, params=None, timeout=None):
        return self.wait(self.start_request(method, params), timeout)

    def notify(self, method, params=None):
        self._send({'jsonrpc': '2.0', 'method': method, 'params': params if params is not None else {}})

    def close(self):
        """Закрити запис (агент побачить EOF) і розбудити всіх очікувачів."""
        self._finish()
        try:
            self._out.close()
        except (OSError, ValueError):
            pass

    def abort(self):
        """Процес агента помер, а кінець труби тримає його нащадок (EOF не прийде): розбудити очікувачів і сказати про закриття — один раз."""
        if not self._finish():
            try:
                self._on_close()
            except Exception:  # noqa: BLE001
                pass

    def _finish(self):
        with self._lock:
            already, self._closed = self._closed, True
            waits = list(self._wait.values())
        for w in waits:
            w.result = _CLOSED
            w.event.set()
        return already

    def _read(self):
        try:
            while True:
                line = self._in.readline(MAX_LINE + 1)
                if not line:
                    break
                if len(line) > MAX_LINE:             # рядок задовгий: вичитуємо до кінця й пропускаємо
                    while line and not line.endswith(b'\n'):
                        line = self._in.readline(MAX_LINE)
                    continue
                self._dispatch(line)
        except (OSError, ValueError):
            pass
        finally:
            if not self._finish():
                try:
                    self._on_close()
                except Exception:  # noqa: BLE001 — обробник закриття не валить читача
                    pass

    def _dispatch(self, line):
        try:
            msg = json.loads(line)
        except ValueError:
            return                                    # не JSON (шум у stdout агента) — пропуск
        if not isinstance(msg, dict):
            return
        mid, method = msg.get('id'), msg.get('method')
        if method is None and mid is not None:       # відповідь
            with self._lock:
                w = self._wait.get(mid)
            if w is not None:
                if 'error' in msg and isinstance(msg['error'], dict):
                    w.error = msg['error']
                else:
                    w.result = msg.get('result')
                w.event.set()
            return
        params = msg.get('params') if isinstance(msg.get('params'), dict) else {}
        if method is None:
            return
        if mid is None:                               # сповіщення
            try:
                self._on_note(method, params)
            except Exception:  # noqa: BLE001 — обробник не валить читача
                pass
            return
        req = Incoming(self, mid, method, params)     # запит агента
        if self._on_req is None:
            req.error(-32601, 'method not found')
            return
        try:
            self._on_req(req)
        except Exception:  # noqa: BLE001
            req.error(-32603, 'internal error')


_CLOSED = object()
```

- [ ] **Step 4: Run it green**

Run:

```bash
ptest tests.test_acp
```

Expected: `Ran 15 tests` … `OK`.

- [ ] **Step 5: Mutation proof (out-of-order responses go to their own request; error responses raise)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" acp-no-id-match acp-drops-errors
```

Expected: every line starts with `killed`:

```text
killed      acp-no-id-match
killed      acp-drops-errors
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/acp.py tests/test_acp.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): ACP client over NDJSON (acp.py)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/acp.py tests/test_acp.py
```


### Task 2: Scripted fake ACP agent and scenarios

The fake agent replays NDJSON scenarios on the shapes of spec §4a (`initialize`, `session/new`, config options, `session/prompt` with updates, permission and elicitation requests, cancel, crash, auth and limit errors, `session/load` replay, a background shell). The controller provides the path to the step-0 recordings for reference; the scenarios below are hand-written and already scrubbed.

**Files:**
- Create: `tests/fixtures/acp/fake_agent.py`
- Create: `tests/fixtures/acp/scenarios/*.ndjson (20 files)`
- Test: `tests/test_fake_agent.py`

- [ ] **Step 1: Write the failing test (shapes + a scrub guard)**

Create `tests/test_fake_agent.py`. The guard fails on any local path, email address or UUID other than the fixed one, in every scenario file:

```python
"""Фальшивий агент ACP (`tests/fixtures/acp/`): грає сценарій, відповідає на `initialize` і `session/new`, виходить із закриттям stdin; сценарії знеособлені."""
import json
import os
import queue
import re
import subprocess
import sys
import threading
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(HERE, 'fixtures', 'acp')
FAKE = os.path.join(FIX, 'fake_agent.py')
SCENARIOS = os.path.join(FIX, 'scenarios')
UUID = re.compile(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')
# шаблони розбиті навмисно: сам цей файл не мусить містити цих рядків дослівно
LOCAL_PATH = '|'.join(['/Us' 'ers/', '/ho' 'me/', '/pri' 'vate/', '/var/fol' 'ders', r'C:\\\\'])
KNOWN_UUIDS = {'00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b2'}


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


class Replay(unittest.TestCase):
    def talk(self, scenario, *msgs):
        p = subprocess.Popen([sys.executable, '-B', FAKE, os.path.join(SCENARIOS, scenario + '.ndjson')], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        lines = queue.Queue()
        threading.Thread(target=lambda: [lines.put(x) for x in p.stdout], daemon=True).start()     # читаємо з тайм-аутом: мовчазний агент — збій, не зависання
        out = []
        for m in msgs:
            p.stdin.write(json.dumps(m) + '\n')
            p.stdin.flush()
            out.append(json.loads(lines.get(timeout=5)))
        p.stdin.close()
        self.assertEqual(p.wait(5), 0, 'агент мусить вийти, коли stdin закрито')
        return out

    def test_initialize_and_new_session(self):
        init, new = self.talk('handshake', {'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {}},
                              {'jsonrpc': '2.0', 'id': 2, 'method': 'session/new', 'params': {'cwd': '/t', 'mcpServers': []}})
        self.assertEqual(init['id'], 1)
        self.assertEqual(init['result']['protocolVersion'], 1)
        self.assertEqual(new['result']['sessionId'], '00000000-0000-4000-8000-0000000000a1')
        self.assertEqual([o['id'] for o in new['result']['configOptions']], ['model', 'effort', 'fast', 'mode'])

    def test_unknown_method_is_method_not_found(self):
        (res,) = self.talk('handshake', {'jsonrpc': '2.0', 'id': 7, 'method': 'nope', 'params': {}})
        self.assertEqual(res['error']['code'], -32601)


class Scrubbed(unittest.TestCase):
    """Репозиторій публічний: у сценаріях ні шляхів, ні пошти, ні імен, ні справжніх UUID."""

    def files(self):
        return [os.path.join(SCENARIOS, n) for n in sorted(os.listdir(SCENARIOS))] + [FAKE]

    def test_no_local_paths_users_or_email(self):
        for path in self.files():
            text = read(path)
            self.assertNotRegex(text, LOCAL_PATH, path)
            self.assertNotRegex(text, r'[\w.+-]+@[\w-]+\.[\w.]+', path)

    def test_only_fixed_uuids(self):
        for path in self.files():
            self.assertLessEqual(set(UUID.findall(read(path))), KNOWN_UUIDS, path)

    def test_every_scenario_line_is_json_or_a_comment(self):
        for path in self.files()[:-1]:
            text = read(path)
            dec, i = json.JSONDecoder(), 0
            while i < len(text):
                if text[i].isspace():
                    i += 1
                elif text[i] == '#':
                    i = text.find('\n', i) if text.find('\n', i) != -1 else len(text)
                else:
                    _, i = dec.raw_decode(text, i)


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_fake_agent
```

Expected: errors: the fixture directory does not exist yet (`FileNotFoundError` / `FAILED`).

- [ ] **Step 3: Create the fake agent**

Create `tests/fixtures/acp/fake_agent.py` (stdlib only, run as `fake_agent.py <scenario> [--log f] [--bgpid f] [--imgroot d]`; options are argv, not environment, because the adapter's environment is clean):

```python
#!/usr/bin/env python3
"""Фальшивий агент ACP для тестів (stdlib): грає сценарій з NDJSON-файла, форми — з записів кроку 0 (спека 4a).

Запуск: `fake_agent.py <сценарій.ndjson> [--log <файл>] [--bgpid <файл>] [--imgroot <тека>]` (аргументи, не оточення: адаптер у Deai має чисте оточення). Рядок сценарію — один з видів:
  {"include": "handshake"}                       — вставити рядки `scenarios/handshake.ndjson`;
  {"on": "<метод>", "do": [дія, …]}               — коли прийде запит цього методу, виконати дії (по черзі; кілька `on` з тим самим
                                                   методом спрацьовують у порядку появи);
дії (`do`):
  {"reply": {…}} | {"error": {"code": n, "message": "…"}}  — відповісти на запит, що спрацював;
  {"notify": {"method": "…", "params": {…}}}                — сповіщення клієнту;
  {"request": {"method": "…", "params": {…}}, "as": "k"}    — запит клієнту (permission, elicitation), чекає відповіді, кладе в журнал;
  {"wait": "session/cancel"}                                — чекати сповіщення клієнта з цим методом;
  {"sleep": 0.05} | {"crash": 3} | {"spawn_bg": true}       — пауза; вихід з кодом; фоновий процес в окремій сесії (pid у `--bgpid`);
  {"spawn_hold": true}                                       — те саме, але процес ігнорує SIGTERM і успадковує stdout/stderr агента;
У рядках `<SID>` — id сесії, `<TASK>` — `cwd` з `session/new`, `<IMGROOT>` — значення `--imgroot` (корінь тимчасових файлів Claude). Усе, що прислав клієнт (відповіді, сповіщення, запити), дописується в
журнал `--log` (NDJSON) — тест читає його. `session/set_config_option` без рядка в сценарії обробляється сам: оновлює значення й віддає повний список, хибне значення — -32602.
Агент виходить, коли stdin закрито.
"""
import json
import os
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
SID = '00000000-0000-4000-8000-0000000000a1'
state = {'cwd': '<TASK>', 'options': []}
out_lock = threading.Lock()
log_lock = threading.Lock()
handlers = {}          # метод → [дії, …] (черга)
waiters = {}           # метод сповіщення → Event
replies = {}           # id запиту агента → (Event, відповідь)
next_id = [100]


def send(obj):
    with out_lock:
        sys.stdout.write(json.dumps(obj, ensure_ascii=False) + '\n')
        sys.stdout.flush()


OPTS = {}


def log(kind, msg):
    path = OPTS.get('log')
    if path:
        with log_lock, open(path, 'a', encoding='utf-8') as f:
            f.write(json.dumps({'kind': kind, 'msg': msg}, ensure_ascii=False) + '\n')


def sub(x):
    if isinstance(x, str):
        return x.replace('<SID>', SID).replace('<TASK>', state['cwd']).replace('<IMGROOT>', OPTS.get('imgroot', '/nonexistent-imgroot'))
    if isinstance(x, list):
        return [sub(i) for i in x]
    if isinstance(x, dict):
        return {k: sub(v) for k, v in x.items()}
    return x


def load(path, into):
    """Рядки-обʼєкти можуть займати кілька рядків; рядки з `#` на початку — коментарі."""
    with open(path, encoding='utf-8') as f:
        text = ''.join(ln for ln in f if not ln.lstrip().startswith('#'))
    dec, i = json.JSONDecoder(), 0
    while True:
        while i < len(text) and text[i].isspace():
            i += 1
        if i >= len(text):
            return
        row, i = dec.raw_decode(text, i)
        if 'include' in row:
            load(os.path.join(HERE, 'scenarios', row['include'] + '.ndjson'), into)
        else:
            into.setdefault(row['on'], []).append(row['do'])


def run_actions(actions, rid):
    for a in actions:
        a = sub(a)
        if 'reply' in a:
            if isinstance(a['reply'], dict) and 'configOptions' in a['reply']:
                state['options'] = a['reply']['configOptions']
            send({'jsonrpc': '2.0', 'id': rid, 'result': a['reply']})
        elif 'error' in a:
            send({'jsonrpc': '2.0', 'id': rid, 'error': a['error']})
        elif 'notify' in a:
            send({'jsonrpc': '2.0', 'method': a['notify']['method'], 'params': a['notify']['params']})
        elif 'request' in a:
            next_id[0] += 1
            my = next_id[0]
            ev = threading.Event()
            replies[my] = [ev, None, a.get('as', '')]
            send({'jsonrpc': '2.0', 'id': my, 'method': a['request']['method'], 'params': a['request']['params']})
            ev.wait(30)
            replies.pop(my, None)
        elif 'wait' in a:
            ev = waiters.setdefault(a['wait'], threading.Event())
            ev.wait(30)
            ev.clear()
        elif 'sleep' in a:
            time.sleep(a['sleep'])
        elif 'crash' in a:
            sys.stdout.flush()
            os._exit(a['crash'])
        elif 'spawn_hold' in a:
            code = 'import signal, time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(300)'
            p = subprocess.Popen([sys.executable, '-c', code], start_new_session=True)
            with open(OPTS['bgpid'], 'w') as f:
                f.write(str(p.pid))
        elif 'spawn_bg' in a:
            p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(300)'], start_new_session=True)
            with open(OPTS['bgpid'], 'w') as f:
                f.write(str(p.pid))


def main():
    args = sys.argv[2:]
    OPTS.update({args[i][2:]: args[i + 1] for i in range(0, len(args) - 1, 2)})
    load(sys.argv[1], handlers)
    for line in sys.stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        method, mid = msg.get('method'), msg.get('id')
        if method is None:                                   # відповідь клієнта на запит агента
            if mid in replies:
                replies[mid][1] = msg.get('result', msg.get('error'))
                log('answer:' + replies[mid][2], replies[mid][1])      # у порядку надходження: тест перевіряє «спершу відповідь, потім cancel»
                replies[mid][0].set()
            continue
        log('in', msg)
        if method == 'initialize':
            log('env', sorted(os.environ))                    # тест перевіряє чисте оточення адаптера
            log('path', os.environ.get('PATH', ''))
        if method == 'session/new':
            state['cwd'] = (msg.get('params') or {}).get('cwd', '<TASK>')
        if mid is None:                                      # сповіщення клієнта
            waiters.setdefault(method, threading.Event()).set()
            continue
        queue = handlers.get(method)
        if not queue and method == 'session/set_config_option':      # типова поведінка: повний список після зміни, -32602 на хибне
            p = msg.get('params') or {}
            opt = next((o for o in state.get('options', []) if o['id'] == p.get('configId')), None)
            if opt is None or p.get('value') not in [v['value'] for v in opt['options']]:
                send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32602, 'message': 'invalid value'}})
            else:
                opt['currentValue'] = p['value']
                send({'jsonrpc': '2.0', 'id': mid, 'result': {'configOptions': state['options']}})
            continue
        if not queue:
            send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32601, 'message': 'method not found: ' + method}})
            continue
        actions = queue.pop(0) if len(queue) > 1 else queue[0]
        threading.Thread(target=run_actions, args=(actions, mid), daemon=True).start()


if __name__ == '__main__':
    main()
```

- [ ] **Step 4: Create the scenarios**

Create the 20 scenario files. A line is one JSON object; `include`, `on`/`do`, `reply`, `notify`, `request`, `wait`, `sleep`, `crash`, `spawn_bg`, `spawn_hold` and the `<IMGROOT>` placeholder are explained in the docstring of the agent.

**`tests/fixtures/acp/scenarios/auth_error.ndjson`**

```text
# хід закінчується помилкою автентифікації
{"include": "handshake"}
{"on": "session/prompt", "do": [{"error": {"code": -32000, "message": "Authentication required"}}]}
```

**`tests/fixtures/acp/scenarios/bg_crash.ndjson`**

```text
# фонова оболонка в окремій сесії, потім адаптер падає: нащадка знайдуть лише знімки
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"spawn_bg": true},
  {"sleep": 0.3},
  {"crash": 3}
]}
```

**`tests/fixtures/acp/scenarios/bg_hold.ndjson`**

```text
# фонова оболонка в окремій сесії ігнорує SIGTERM і тримає кінці труб адаптера; агент чекає на cancel
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"spawn_hold": true},
  {"wait": "session/cancel"},
  {"reply": {"stopReason": "cancelled"}}
]}
```

**`tests/fixtures/acp/scenarios/bg_shell.ndjson`**

```text
# агент запускає фонову оболонку в окремій сесії; вона переживає і cancel, і зупинку адаптера
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"spawn_bg": true},
  {"wait": "session/cancel"},
  {"reply": {"stopReason": "cancelled"}}
]}
```

**`tests/fixtures/acp/scenarios/cancel.ndjson`**

```text
# хід чекає на запит дозволу; клієнт скасовує: спершу відповідь на запит, потім session/cancel; інструмент завершується failed/user-rejected
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_30", "status": "pending", "rawInput": {"command": "npm test"}, "title": "npm test", "kind": "execute", "content": []}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "run"},
  {"wait": "session/cancel"},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "tool_call_update", "toolCallId": "toolu_30", "status": "failed", "_meta": {"claudeCode": {"nonExecutionKind": "user-rejected"}}}}}},
  {"reply": {"stopReason": "cancelled"}}
]}
```

**`tests/fixtures/acp/scenarios/config_echo.ndjson`**

```text
# set_config_option відповідає новим станом, а запізніла луна config_option_update приносить СТАРИЙ (відповідь — істина)
{"include": "handshake"}
{"on": "session/set_config_option", "do": [
  {"reply": {"configOptions": [{"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "plan", "options": [{"value": "default", "name": "Ask"}, {"value": "acceptEdits", "name": "Edits"}, {"value": "plan", "name": "Plan"}, {"value": "auto", "name": "Auto"}]}, {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "sonnet", "options": [{"value": "default", "name": "Default"}, {"value": "sonnet", "name": "Sonnet 5.5"}]}]}},
  {"sleep": 0.05},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "config_option_update", "configOptions": [{"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "auto", "options": [{"value": "auto", "name": "Auto"}]}]}}}}
]}
```

**`tests/fixtures/acp/scenarios/crash.ndjson`**

```text
# адаптер падає посеред ходу
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Start"}}}}},
  {"sleep": 0.05},
  {"crash": 3}
]}
```

**`tests/fixtures/acp/scenarios/handshake.ndjson`**

```text
# initialize, session/new і відповіді set_config_option за формами кроку 0 (скорочено: один модельний ряд, без акаунтів і команд)
{"on": "initialize", "do": [{"reply": {"protocolVersion": 1, "agentCapabilities": {"promptCapabilities": {"image": true, "embeddedContext": true}, "mcpCapabilities": {"http": true, "sse": true, "acp": true}, "loadSession": true, "sessionCapabilities": {"list": {}, "delete": {}, "resume": {}, "close": {}, "title": {}}}, "agentInfo": {"name": "fake-agent", "title": "Fake Agent", "version": "0.0.0"}, "authMethods": []}}]}
{"on": "session/new", "do": [{"reply": {"sessionId": "<SID>", "configOptions": [
  {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "default", "options": [{"value": "default", "name": "Default (recommended)"}, {"value": "opus", "name": "Opus 5.5"}, {"value": "sonnet", "name": "Sonnet 5.5"}, {"value": "haiku", "name": "Haiku 5.5"}]},
  {"id": "effort", "name": "Effort", "category": "thought_level", "type": "select", "currentValue": "default", "options": [{"value": "default", "name": "Default"}, {"value": "low", "name": "Low"}, {"value": "high", "name": "High"}, {"value": "max", "name": "Max"}]},
  {"id": "fast", "name": "Fast mode", "category": "speed", "type": "select", "currentValue": "off", "options": [{"value": "off", "name": "Off"}, {"value": "on", "name": "On"}]},
  {"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "auto", "options": [{"value": "default", "name": "Ask"}, {"value": "acceptEdits", "name": "Edits"}, {"value": "plan", "name": "Plan"}, {"value": "auto", "name": "Auto"}, {"value": "bypassPermissions", "name": "Bypass"}]}
]}}]}
```

**`tests/fixtures/acp/scenarios/limit_error.ndjson`**

```text
# хід закінчується помилкою ліміту: usage_update несе _claude/rateLimit
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "usage_update", "used": 1, "size": 500000, "_meta": {"_claude/rateLimit": {"status": "rejected", "resetsAt": 1765130000, "rateLimitType": "five_hour"}}}}}},
  {"error": {"code": -32603, "message": "Claude usage limit reached"}}
]}
```

**`tests/fixtures/acp/scenarios/load_missing.ndjson`**

```text
# транскрипт зник: -32002
{"on": "initialize", "do": [{"reply": {"protocolVersion": 1, "agentCapabilities": {"loadSession": true}, "authMethods": []}}]}
{"on": "session/load", "do": [{"error": {"code": -32002, "message": "Resource not found"}}]}
```

**`tests/fixtures/acp/scenarios/load_replay.ndjson`**

```text
# session/load: історію грає в потік (user + agent чанки), тоді налаштування
{"on": "initialize", "do": [{"reply": {"protocolVersion": 1, "agentCapabilities": {"loadSession": true}, "authMethods": []}}]}
{"on": "session/load", "do": [
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "user_message_chunk", "content": {"type": "text", "text": "Make it accent"}}}}},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Done."}}}}},
  {"reply": {"configOptions": [{"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "auto", "options": [{"value": "default", "name": "Ask"}, {"value": "acceptEdits", "name": "Edits"}, {"value": "auto", "name": "Auto"}]}]}}
]}
```

**`tests/fixtures/acp/scenarios/mode_missing.ndjson`**

```text
# режим `acceptEdits` адаптер не пропонує: чат не має стартувати в «auto» адаптера
# initialize, session/new і відповіді set_config_option за формами кроку 0 (скорочено: один модельний ряд, без акаунтів і команд)
{"on": "initialize", "do": [{"reply": {"protocolVersion": 1, "agentCapabilities": {"promptCapabilities": {"image": true, "embeddedContext": true}, "mcpCapabilities": {"http": true, "sse": true, "acp": true}, "loadSession": true, "sessionCapabilities": {"list": {}, "delete": {}, "resume": {}, "close": {}, "title": {}}}, "agentInfo": {"name": "fake-agent", "title": "Fake Agent", "version": "0.0.0"}, "authMethods": []}}]}
{"on": "session/new", "do": [{"reply": {"sessionId": "<SID>", "configOptions": [
  {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": "default", "options": [{"value": "default", "name": "Default (recommended)"}, {"value": "opus", "name": "Opus 5.5"}, {"value": "sonnet", "name": "Sonnet 5.5"}, {"value": "haiku", "name": "Haiku 5.5"}]},
  {"id": "effort", "name": "Effort", "category": "thought_level", "type": "select", "currentValue": "default", "options": [{"value": "default", "name": "Default"}, {"value": "low", "name": "Low"}, {"value": "high", "name": "High"}, {"value": "max", "name": "Max"}]},
  {"id": "fast", "name": "Fast mode", "category": "speed", "type": "select", "currentValue": "off", "options": [{"value": "off", "name": "Off"}, {"value": "on", "name": "On"}]},
  {"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "auto", "options": [{"value": "default", "name": "Ask"}, {"value": "plan", "name": "Plan"}, {"value": "auto", "name": "Auto"}, {"value": "bypassPermissions", "name": "Bypass"}]}
]}}]}
```

**`tests/fixtures/acp/scenarios/mode_rejected.ndjson`**

```text
# адаптер відхиляє зміну режиму
{"include": "handshake"}
{"on": "session/set_config_option", "do": [{"error": {"code": -32602, "message": "invalid value"}}]}
```

**`tests/fixtures/acp/scenarios/mode_stale.ndjson`**

```text
# адаптер каже «ок», але список налаштувань не оновлює: режим лишається «auto»
{"include": "handshake"}
{"on": "session/set_config_option", "do": [{"reply": {}}]}
```

**`tests/fixtures/acp/scenarios/null_session.ndjson`**

```text
# адаптер відповідає на session/new порожнім результатом (не словником): open не має падати з винятком і лишати процес
{"on": "initialize", "do": [{"reply": {"protocolVersion": 1, "agentCapabilities": {}, "authMethods": []}}]}
{"on": "session/new", "do": [{"reply": null}]}
```

**`tests/fixtures/acp/scenarios/permission.ndjson`**

```text
# запити дозволу: інструмент deai зі списку (авто), читання власного зображення адаптера (авто), читання зображення ІНШОЇ сесії, читання /etc/hosts
# і правка шляху зображення (усі три — до людини), правка файла задачі (до людини); решта — кінець ходу. Агент чекає відповідь на кожен запит.
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_10", "name": "mcp__deai__pages", "status": "pending", "rawInput": {"it": "it1"}, "title": "deai: pages", "kind": "other", "content": [], "_meta": {"claudeCode": {"toolName": "mcp__deai__pages", "mcpServer": {"name": "deai", "source": "dynamic"}}}}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "allow-with-updates", "name": "Yes, and don't ask again", "kind": "allow_always"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "deai_pages"},
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_12", "status": "pending", "rawInput": {"file_path": "<IMGROOT>/slug/<SID>/images/1.png"}, "title": "Read 1.png", "kind": "read", "locations": [{"path": "<IMGROOT>/slug/<SID>/images/1.png"}], "content": []}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "image_own"},
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_13", "status": "pending", "rawInput": {"file_path": "<IMGROOT>/slug/00000000-0000-4000-8000-0000000000b2/images/1.png"}, "title": "Read 1.png", "kind": "read", "locations": [{"path": "<IMGROOT>/slug/00000000-0000-4000-8000-0000000000b2/images/1.png"}], "content": []}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "image_other"},
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_14", "status": "pending", "rawInput": {"file_path": "/etc/hosts"}, "title": "Read hosts", "kind": "read", "locations": [{"path": "/etc/hosts"}], "content": []}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "read_hosts"},
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_15", "status": "pending", "rawInput": {"file_path": "<IMGROOT>/slug/<SID>/images/1.png"}, "title": "Edit 1.png", "kind": "edit", "locations": [{"path": "<IMGROOT>/slug/<SID>/images/1.png"}], "content": []}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "edit_image"},
  {"request": {"method": "session/request_permission", "params": {"sessionId": "<SID>", "toolCall": {"toolCallId": "toolu_11", "status": "pending", "rawInput": {"file_path": "<TASK>/iterations/it1/holovna/index.html"}, "title": "Edit iterations/it1/holovna/index.html", "kind": "edit", "locations": [{"path": "<TASK>/iterations/it1/holovna/index.html"}], "content": []}, "options": [{"optionId": "allow-once", "name": "Yes", "kind": "allow_once"}, {"optionId": "allow-with-updates", "name": "Yes, always", "kind": "allow_always"}, {"optionId": "reject", "name": "No", "kind": "reject_once"}]}}, "as": "edit_file"},
  {"reply": {"stopReason": "end_turn"}}
]}
```

**`tests/fixtures/acp/scenarios/question.ndjson`**

```text
# питання Claude: клієнтський запит elicitation/create, форма з варіантами (oneOf), багатовибором і «Інше»
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"request": {"method": "elicitation/create", "params": {"mode": "form", "toolCallId": "toolu_20", "message": "Which button style?", "requestedSchema": {"type": "object", "properties": {
    "question_0": {"type": "string", "title": "Style", "oneOf": [{"const": "accent", "title": "Accent"}, {"const": "ghost", "title": "Ghost"}]},
    "question_0_custom": {"type": "string", "title": "Other"},
    "question_1": {"type": "array", "title": "Where", "items": {"anyOf": [{"const": "header", "title": "Header"}, {"const": "footer", "title": "Footer"}]}}}}}}, "as": "ask"},
  {"reply": {"stopReason": "end_turn"}}
]}
```

**`tests/fixtures/acp/scenarios/rate_limited.ndjson`**

```text
# usage_update з rateLimit «rejected», потім ЗВИЧАЙНА на вигляд помилка: без памʼяті про ліміт вона була б «protocol»
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "usage_update", "used": 10, "size": 500000, "_meta": {"_claude/rateLimit": {"status": "rejected", "rateLimitType": "five_hour", "resetsAt": 1796000000}}}}}},
  {"error": {"code": -32603, "message": "Internal error"}}
]}
```

**`tests/fixtures/acp/scenarios/rate_stale.ndjson`**

```text
# перший хід: ліміт «rejected» і нормальне завершення; другий: звичайна помилка без жодного usage_update — ліміт першого ходу їй не належить
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "usage_update", "used": 10, "size": 500000, "_meta": {"_claude/rateLimit": {"status": "rejected", "rateLimitType": "five_hour", "resetsAt": 1796000000}}}}}},
  {"reply": {"stopReason": "end_turn"}}
]}
{"on": "session/prompt", "do": [
  {"error": {"code": -32603, "message": "Internal error"}}
]}
```

**`tests/fixtures/acp/scenarios/turn_text.ndjson`**

```text
# один хід: текст шматками, виклик інструмента, usage, кінець (форми кроку 0)
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "tool_call", "toolCallId": "toolu_01", "name": "mcp__deai__state", "rawInput": {}, "status": "pending", "title": "deai: state", "kind": "other", "content": [], "_meta": {"claudeCode": {"toolName": "mcp__deai__state"}}}}}},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "tool_call_update", "toolCallId": "toolu_01", "status": "completed"}}}},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Done "}, "messageId": "msg_01"}}}},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "it."}, "messageId": "msg_01"}}}},
  {"notify": {"method": "auth/status_update", "params": {"state": "authenticated", "accounts": [{"label": "Team", "active": true, "email": "ACCOUNT-MARKER"}], "sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "ACCOUNT-MARKER"}}}}},
  {"notify": {"method": "_auth/status_update", "params": {"authStatus": {"kind": "account", "account": {"email": "ACCOUNT-MARKER"}}}}},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "usage_update", "used": 61312, "size": 500000, "cost": {"amount": 0.007, "currency": "USD"}}}}},
  {"reply": {"stopReason": "end_turn"}}
]}
```

- [ ] **Step 5: Run it green**

Run:

```bash
ptest tests.test_fake_agent
```

Expected: `Ran 5 tests` … `OK`.

- [ ] **Step 6: Mutation proof (the scrub guard and the exit-on-EOF contract)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" fixture-has-email fixture-has-local-path fixture-has-real-uuid fake-agent-ignores-stdin-close
```

Expected: every line starts with `killed`:

```text
killed      fixture-has-email
killed      fixture-has-local-path
killed      fixture-has-real-uuid
killed      fake-agent-ignores-stdin-close
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 7: Commit**

```bash
git add -- tests/fixtures/acp tests/test_fake_agent.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): scripted fake ACP agent with scrubbed scenarios" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/acp tests/test_fake_agent.py
```


### Task 3: Permission and question policy (`app/agent_policy.py`)

> **Dedicated reviewer: yes** (permissions: what is allowed without a human). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

Pure functions, keyed on `kind`, `locations` and `toolCall._meta.claudeCode.toolName`. Auto-allow covers exactly two things: the `deai` read-and-answer tools (`state`, `guide`, `comments`, `flow_edits`, `tasks`, `pages`, `shot`, `comment_reply`, `comment_resolve`, `heartbeat`, `show`) and a `read` of an image the adapter wrote for THIS chat: every location must be, after `realpath`, `<Claude temp root>/<one segment>/<this chat's ACP sessionId>/images/<file>` with a png/jpg/jpeg/webp/gif extension. The root is Claude Code's own `/tmp/claude-<uid>` (not `$TMPDIR`: step 0 recorded where the adapter really writes), the slug segment is never computed, another session's images and any `edit`/`execute` on an image path go to the designer. `allow_once` is the only option ever chosen automatically; `bypassPermissions` is never offered. A permission card keeps `target` at 200 characters and adds `truncated` and `full` (up to 4000, cleaned) for a command or an address, so the human sees the whole command before allowing it.

**Files:**
- Create: `app/agent_policy.py`
- Test: `tests/test_agent_policy.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_agent_policy.py`:

```python
"""Політика дозволів і питань (`app/agent_policy.py`): що канвас дозволяє сам, що йде до людини, як розбираються питання."""
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_policy as ap  # noqa: E402

OPTS = [{'optionId': 'allow-once', 'name': 'Yes', 'kind': 'allow_once'}, {'optionId': 'allow-with-updates', 'name': 'Always', 'kind': 'allow_always'},
        {'optionId': 'reject', 'name': 'No', 'kind': 'reject_once'}]


def mcp(tool, server='deai', name=None):
    return {'toolCall': {'toolCallId': 't', 'kind': 'other', 'title': f'{server}: {tool}', 'rawInput': {},
                         '_meta': {'claudeCode': {'toolName': name or f'mcp__{server}__{tool}', 'mcpServer': {'name': server}}}}, 'options': OPTS}


def tool(kind, paths=(), raw=None, title='t'):
    return {'toolCall': {'toolCallId': 't', 'kind': kind, 'title': title, 'rawInput': raw or {}, 'locations': [{'path': p} for p in paths]}, 'options': OPTS}


SID = '00000000-0000-4000-8000-0000000000a1'
OTHER = '00000000-0000-4000-8000-0000000000b2'


class Auto(unittest.TestCase):
    def setUp(self):
        self.task = os.path.realpath(tempfile.mkdtemp())
        self.root = os.path.realpath(tempfile.mkdtemp())          # підроблений корінь тимчасових файлів Claude (`/tmp/claude-<uid>`)
        self.addCleanup(__import__('shutil').rmtree, self.task, True)
        self.addCleanup(__import__('shutil').rmtree, self.root, True)
        self.img = os.path.join(self.root, 'slug', SID, 'images')
        os.makedirs(self.img)

    def d(self, params, sid=SID):
        return ap.decide(params, task_dir=self.task, own_image=lambda p: ap.own_image(p, sid, self.root))

    def test_listed_deai_tools_are_allowed_once(self):
        for name in sorted(ap.AUTO_TOOLS):
            self.assertEqual(self.d(mcp(name))['auto'], 'allow-once', name)

    def test_unlisted_deai_tools_ask(self):
        for name in ('flow_edit', 'iteration_new', 'shoot', 'sync', 'publish', 'unknown'):
            self.assertIsNone(self.d(mcp(name))['auto'], name)

    def test_other_server_with_the_same_tool_name_asks(self):
        self.assertIsNone(self.d(mcp('state', server='evil'))['auto'])

    def test_allow_always_is_never_chosen_automatically(self):
        only_always = mcp('state')
        only_always['options'] = [o for o in OPTS if o['kind'] != 'allow_once']
        self.assertIsNone(self.d(only_always)['auto'])

    def test_edit_never_auto_even_inside_the_task(self):
        self.assertIsNone(self.d(tool('edit', [os.path.join(self.task, 'a.css')]))['auto'])

    def test_image_read_of_this_chat_is_allowed(self):
        self.assertEqual(self.d(tool('read', [os.path.join(self.img, '1.png')]))['auto'], 'allow-once')

    def test_only_the_read_kind_is_auto_even_on_an_image_path(self):
        path = os.path.join(self.img, '1.png')
        for kind in ('edit', 'execute', 'delete', 'move', 'fetch', 'search', 'other'):
            self.assertIsNone(self.d(tool(kind, [path]))['auto'], kind)

    def test_read_of_another_session_image_asks(self):
        self.assertIsNone(self.d(tool('read', [os.path.join(self.img, '1.png')]), sid=OTHER)['auto'])

    def test_read_with_one_path_outside_asks(self):
        self.assertIsNone(self.d(tool('read', [os.path.join(self.img, 'a.png'), '/etc/hosts']))['auto'])

    def test_read_through_dotdot_out_of_the_image_folder_asks(self):
        self.assertIsNone(self.d(tool('read', [os.path.join(self.img, '..', 'secret.png')]))['auto'])

    def test_read_without_locations_or_a_checker_asks(self):
        self.assertIsNone(self.d(tool('read', []))['auto'])
        self.assertIsNone(ap.decide(tool('read', [os.path.join(self.img, 'a.png')]), task_dir=self.task)['auto'])

    def test_symlink_out_of_the_image_folder_asks(self):
        link = os.path.join(self.img, 'link')
        os.symlink('/etc', link)
        self.assertIsNone(self.d(tool('read', [os.path.join(link, 'hosts.png')]))['auto'])
        os.symlink('/etc/hosts', os.path.join(self.img, '2.png'))
        self.assertIsNone(self.d(tool('read', [os.path.join(self.img, '2.png')]))['auto'])


class OwnImage(unittest.TestCase):
    def setUp(self):
        self.root = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(__import__('shutil').rmtree, self.root, True)

    def ok(self, *parts, sid=SID):
        return ap.own_image(os.path.join(self.root, *parts), sid, self.root)

    def test_shape(self):
        self.assertTrue(self.ok('slug', SID, 'images', '1.png'))
        self.assertTrue(self.ok('any-slug', SID, 'images', 'PIN.JPG'))
        self.assertTrue(self.ok('s', SID, 'images', 'a.webp'))

    def test_wrong_session_depth_folder_or_extension(self):
        self.assertFalse(self.ok('slug', SID, 'images', '1.png', sid=OTHER))
        self.assertFalse(self.ok('slug', SID, 'images', 'sub', '1.png'))
        self.assertFalse(self.ok(SID, 'images', '1.png'))
        self.assertFalse(self.ok('slug', SID, 'files', '1.png'))
        self.assertFalse(self.ok('slug', SID, 'images', '1.txt'))
        self.assertFalse(self.ok('slug', SID, 'images', '.png'))
        self.assertFalse(self.ok('slug', SID, 'images'))

    def test_outside_the_root_and_missing_inputs(self):
        self.assertFalse(ap.own_image('/etc/hosts', SID, self.root))
        self.assertFalse(ap.own_image(self.root, SID, self.root))
        self.assertFalse(ap.own_image(os.path.join(self.root, 'slug', SID, 'images', '1.png'), None, self.root))
        self.assertFalse(ap.own_image(None, SID, self.root))
        self.assertFalse(ap.own_image(os.path.join(self.root, 'slug', SID, 'images', '1.png'), SID, ''))

    def test_a_look_alike_root_of_the_same_length_is_not_the_root(self):
        twin = self.root[:-1] + ('0' if self.root[-1] != '0' else '1')
        self.assertEqual(len(twin), len(self.root))
        self.assertFalse(ap.own_image(os.path.join(twin, 'slug', SID, 'images', '1.png'), SID, self.root))

    def test_root_is_the_claude_temp_root_not_tmpdir(self):
        self.assertEqual(ap.claude_temp_root(), os.path.realpath(os.path.join('/tmp', f'claude-{os.getuid()}')))


class Card(unittest.TestCase):
    def setUp(self):
        self.task = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(__import__('shutil').rmtree, self.task, True)

    def card(self, params):
        return ap.decide(params, task_dir=self.task)['card']

    def test_edit_inside_is_relative(self):
        c = self.card(tool('edit', [os.path.join(self.task, 'iterations', 'it1', 'styles.css')]))
        self.assertEqual((c['what'], c['target'], c['outside']), ('edit', os.path.join('iterations', 'it1', 'styles.css'), False))

    def test_a_symlink_inside_the_task_that_leads_out_is_outside(self):
        os.symlink('/etc', os.path.join(self.task, 'ln'))
        c = self.card(tool('edit', [os.path.join(self.task, 'ln', 'hosts')]))
        self.assertTrue(c['outside'])

    def test_edit_outside_is_flagged(self):
        c = self.card(tool('edit', ['/etc/hosts']))
        self.assertEqual((c['target'], c['outside']), ('/etc/hosts', True))

    def test_run_and_open(self):
        self.assertEqual(self.card(tool('execute', raw={'command': 'npm test'}))['target'], 'npm test')
        self.assertEqual(self.card(tool('fetch', raw={'url': 'https://example.com/x'}))['what'], 'open')

    def test_buttons_are_the_three_kinds_only(self):
        p = tool('edit', ['/x'])
        p['options'] = OPTS + [{'optionId': 'ra', 'name': 'never', 'kind': 'reject_always'}]
        self.assertEqual([o['kind'] for o in self.card(p)['options']], ['allow_once', 'allow_always', 'reject_once'])

    def test_target_is_cleaned_and_capped(self):
        c = self.card(tool('execute', raw={'command': 'ls\x00‮' + 'x' * 500}))
        self.assertNotIn('\x00', c['target'])
        self.assertNotIn('‮', c['target'])
        self.assertLessEqual(len(c['target']), ap.TARGET_MAX)

    def test_long_command_is_flagged_and_kept_in_full(self):
        cmd = 'echo ' + 'x' * 300 + ' && rm -rf build'
        c = self.card(tool('execute', raw={'command': cmd}))
        self.assertEqual(len(c['target']), ap.TARGET_MAX)
        self.assertIs(c['truncated'], True)
        self.assertEqual(c['full'], cmd)
        url = self.card(tool('fetch', raw={'url': 'https://example.com/' + 'a' * 300}))
        self.assertTrue(url['truncated'] and url['full'].endswith('a'))

    def test_short_command_is_not_truncated_and_full_is_cleaned_and_capped(self):
        c = self.card(tool('execute', raw={'command': 'ls'}))
        self.assertEqual((c['truncated'], c['full']), (False, 'ls'))
        big = self.card(tool('execute', raw={'command': 'x' * 9000}))
        self.assertTrue(big['truncated'])
        self.assertEqual(len(big['full']), ap.TEXT_MAX)
        self.assertNotIn('\x00', self.card(tool('execute', raw={'command': 'a' * 250 + '\x00b'}))['full'])

    def test_edit_cards_have_no_full_text(self):
        c = self.card(tool('edit', ['/etc/hosts']))
        self.assertNotIn('full', c)
        self.assertIs(c['truncated'], False)

    def test_reject_and_selected(self):
        self.assertEqual(ap.reject_outcome(tool('edit')), {'outcome': {'outcome': 'selected', 'optionId': 'reject'}})
        self.assertEqual(ap.reject_outcome({'options': []}), {'outcome': {'outcome': 'cancelled'}})
        self.assertEqual(ap.selected(tool('edit'), 'allow_always')['outcome']['optionId'], 'allow-with-updates')
        with self.assertRaises(ap.PolicyError):
            ap.selected({'options': [OPTS[0]]}, 'reject_once')
        with self.assertRaises(ap.PolicyError):
            ap.selected(tool('edit'), 'reject_always')


FORM = {'mode': 'form', 'toolCallId': 'x', 'message': 'Which?', 'requestedSchema': {'type': 'object', 'properties': {
    'question_0': {'type': 'string', 'title': 'Style', 'oneOf': [{'const': 'a', 'title': 'A'}, {'const': 'b', 'title': 'B'}]},
    'question_0_custom': {'type': 'string'},
    'question_1': {'type': 'array', 'title': 'Where', 'items': {'anyOf': [{'const': 'h', 'title': 'Head'}, {'const': 'f', 'title': 'Foot'}]}}}}}


class Questions(unittest.TestCase):
    def test_parse(self):
        ask = ap.parse_ask(FORM)
        self.assertEqual([(q['key'], q['multi'], q['custom']) for q in ask['questions']], [('question_0', False, True), ('question_1', True, False)])

    def test_not_a_form_is_refused(self):
        with self.assertRaises(ap.PolicyError):
            ap.parse_ask({'mode': 'url'})

    def test_answer_accepts_only_offered_values(self):
        ask = ap.parse_ask(FORM)
        self.assertEqual(ap.build_answer(ask, {'question_0': 'a', 'question_1': ['h', 'f']}), {'question_0': 'a', 'question_1': ['h', 'f']})
        for bad in ({'question_0': 'z'}, {'question_0': ['a']}, {'question_1': 'h'}, {'question_1': ['h', 'z']}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answer(ask, bad)

    def test_custom_text_only_where_the_form_has_the_field(self):
        ask = ap.parse_ask(FORM)
        self.assertEqual(ap.build_answer(ask, {'question_0_custom': ' my own '}), {'question_0_custom': 'my own'})
        self.assertEqual(ap.build_answer(ask, {'question_1_custom': 'x'}), {})


class Text(unittest.TestCase):
    def test_clean_text(self):
        self.assertEqual(ap.clean_text('a\x00b​c\nd'), 'abc\nd')
        self.assertEqual(len(ap.clean_text('x' * 5000)), 4000)

    def test_modes(self):
        self.assertEqual(sorted(ap.UI_MODES.values()), ['acceptEdits', 'auto', 'default', 'plan'])
        self.assertNotIn('bypassPermissions', ap.MODE_VALUES)
        self.assertEqual(ap.DEFAULT_MODE, 'acceptEdits')


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_agent_policy
```

Expected: `ModuleNotFoundError: No module named 'agent_policy'`.

- [ ] **Step 3: Implement the policy**

Create `app/agent_policy.py`:

```python
"""Політика дозволів і питань агента (спека A3). Чисті функції: нічого не запускають, не пишуть, не читають мережу. stdlib.

Ключ — `kind` і `locations` запиту, плюс імʼя інструмента MCP (`toolCall._meta.claudeCode.toolName`, лише для MCP): запити на правку
імені інструмента не мають. Автоматично дозволено рівно два види; усе інше доходить до дизайнера.
"""
import os
import re
import unicodedata

#: Режими композера → значення ACP (`bypassPermissions` не пропонуємо).
UI_MODES = {'ask': 'default', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto'}
MODE_VALUES = frozenset(UI_MODES.values())
DEFAULT_MODE = 'acceptEdits'
#: Інструменти `deai`, які канвас дозволяє сам (читання й відповіді на піни). `flow_edit`, `iteration_new`, `shoot`, `sync`, `publish` питають.
AUTO_TOOLS = frozenset({'state', 'guide', 'comments', 'flow_edits', 'tasks', 'pages', 'shot', 'comment_reply', 'comment_resolve',
                        'heartbeat', 'show'})
TOOL_RE = re.compile(r'mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_]+)')
BUTTON_KINDS = ('allow_once', 'allow_always', 'reject_once')
TARGET_MAX = 200
TEXT_MAX = 4000


class PolicyError(ValueError):
    pass


def clean_text(s, cap=TEXT_MAX):
    """Без керівних і форматних знаків (Unicode `Cc`/`Cf`, крім переносу рядка), не довше `cap`."""
    s = ''.join(ch for ch in str(s if s is not None else '') if ch == '\n' or unicodedata.category(ch) not in ('Cc', 'Cf'))
    return s if len(s) <= cap else s[:cap - 1] + '…'


def tool_name(params):
    """`(сервер, інструмент)` MCP з `toolCall._meta.claudeCode`; не MCP — `(None, None)`. Сервер — із `mcpServer.name`, коли він є."""
    call = params.get('toolCall') if isinstance(params.get('toolCall'), dict) else {}
    meta = call.get('_meta') if isinstance(call.get('_meta'), dict) else {}
    cc = meta.get('claudeCode') if isinstance(meta.get('claudeCode'), dict) else {}
    name = cc.get('toolName')
    m = TOOL_RE.fullmatch(name) if isinstance(name, str) else None
    if not m:
        return None, None
    srv = cc.get('mcpServer') if isinstance(cc.get('mcpServer'), dict) else {}
    server = srv.get('name') if isinstance(srv.get('name'), str) else m.group(1)
    return server, m.group(2)


def inside(path, root):
    """Шлях лежить у `root` (після `realpath`: `..` і симлінки не обходять межу)."""
    try:
        p, r = os.path.realpath(path), os.path.realpath(root)
        return os.path.commonpath([p, r]) == r
    except (ValueError, OSError, TypeError):
        return False


IMAGE_EXT = ('.png', '.jpg', '.jpeg', '.webp', '.gif')


def claude_temp_root():
    """Власний тимчасовий корінь Claude Code (`/tmp/claude-<uid>`; на macOS `realpath` розкриває симлінк `/tmp`) — НЕ `$TMPDIR`."""
    return os.path.realpath(os.path.join('/tmp', f'claude-{os.getuid()}'))


def own_image(path, session_id, root):
    """Шлях — файл зображення, який адаптер поклав для сесії `session_id`: `<root>/<один сегмент>/<session_id>/images/<файл>` з розширенням
    зображення (після `realpath`). Слаг теки проєкту не обчислюємо — це будь-який один сегмент; чужа сесія чи інша тека — ні."""
    if not isinstance(path, str) or not path or not isinstance(session_id, str) or not session_id or not root:
        return False
    try:
        p, r = os.path.realpath(path), os.path.realpath(root)
        if os.path.commonpath([p, r]) != r or p == r:
            return False
    except (ValueError, OSError):
        return False
    parts = p[len(r):].lstrip(os.sep).split(os.sep)
    return len(parts) == 4 and parts[1] == session_id and parts[2] == 'images' and parts[3].lower().endswith(IMAGE_EXT) and len(parts[3]) > 4


def _locations(call):
    locs = call.get('locations') if isinstance(call.get('locations'), list) else []
    return [x['path'] for x in locs if isinstance(x, dict) and isinstance(x.get('path'), str) and x['path']]


def _option(options, kind):
    for o in options:
        if isinstance(o, dict) and o.get('kind') == kind and isinstance(o.get('optionId'), str):
            return o['optionId']
    return None


def describe(params, task_dir):
    """Картка дозволу для UI: що (`edit|run|open|read|search|other`), ціль (відносний шлях, команда, адреса чи назва) і чи вона поза задачею."""
    call = params.get('toolCall') if isinstance(params.get('toolCall'), dict) else {}
    kind = call.get('kind') if isinstance(call.get('kind'), str) else 'other'
    raw = call.get('rawInput') if isinstance(call.get('rawInput'), dict) else {}
    what = {'edit': 'edit', 'delete': 'edit', 'move': 'edit', 'execute': 'run', 'fetch': 'open', 'read': 'read', 'search': 'search'}.get(kind, 'other')
    paths, outside = _locations(call), False
    if what in ('edit', 'read', 'search') and paths:
        outside = not all(inside(p, task_dir) for p in paths)
        first = paths[0]
        target = first if outside else os.path.relpath(os.path.realpath(first), os.path.realpath(task_dir))
    elif what == 'run':
        target = raw.get('command') if isinstance(raw.get('command'), str) else call.get('title')
    elif what == 'open':
        target = raw.get('url') if isinstance(raw.get('url'), str) else call.get('title')
    else:
        target = call.get('title')
    server, tool = tool_name(params)
    full = clean_text(target or '', TEXT_MAX)
    card = {'what': what, 'target': clean_text(target or '', TARGET_MAX), 'outside': outside,
            'tool': f'{server}.{tool}' if tool else None, 'toolCallId': call.get('toolCallId'),
            'truncated': what in ('run', 'open') and len(full) > TARGET_MAX}
    if what in ('run', 'open'):
        card['full'] = full               # людина мусить бачити ВСЮ команду, перш ніж дозволити (до 4000 знаків)
    return card


def decide(params, *, task_dir, own_image=None):
    """`{'auto': optionId | None, 'card': {...}}`. `auto` — id варіанта `allow_once`, коли запит дозволено без людини.

    Автоматично: (1) читання й відповіді інструментів `deai` зі списку `AUTO_TOOLS`; (2) `read` лише зображень адаптера: усі
    `locations` — файли зображень ЦЬОГО чату (`own_image(шлях) -> bool`). Немає варіанта `allow_once` — автоматично нічого."""
    options = params.get('options') if isinstance(params.get('options'), list) else []
    call = params.get('toolCall') if isinstance(params.get('toolCall'), dict) else {}
    card = describe(params, task_dir)
    card['options'] = [{'optionId': o['optionId'], 'kind': o['kind']} for o in options
                       if isinstance(o, dict) and o.get('kind') in BUTTON_KINDS and isinstance(o.get('optionId'), str)]
    allow = _option(options, 'allow_once')
    auto = None
    server, tool = tool_name(params)
    if allow and server == 'deai' and tool in AUTO_TOOLS:
        auto = allow
    elif allow and call.get('kind') == 'read':
        paths = _locations(call)
        if paths and own_image and all(own_image(p) for p in paths):
            auto = allow
    return {'auto': auto, 'card': card}


def reject_outcome(params):
    """Відповідь «відхилити» на запит дозволу: `reject_once`, а коли його нема — `cancelled`."""
    options = params.get('options') if isinstance(params.get('options'), list) else []
    oid = _option(options, 'reject_once')
    return {'outcome': {'outcome': 'selected', 'optionId': oid}} if oid else {'outcome': {'outcome': 'cancelled'}}


def selected(params, kind):
    """Відповідь «вибрано варіант цього виду»; `PolicyError('bad-option')`, коли запит такого не пропонував (UI не вигадує варіантів)."""
    options = params.get('options') if isinstance(params.get('options'), list) else []
    if kind not in BUTTON_KINDS:
        raise PolicyError('bad-option')
    oid = _option(options, kind)
    if oid is None:
        raise PolicyError('bad-option')
    return {'outcome': {'outcome': 'selected', 'optionId': oid}}


# ---------- питання (`elicitation/create`, режим form) ----------

def _opts(prop):
    """Варіанти поля: `oneOf`/`anyOf` із `const`+`title`, або `enum`; багатовибір — те саме в `items`. → (список, багатовибір)."""
    multi = prop.get('type') == 'array'
    src = prop.get('items') if multi and isinstance(prop.get('items'), dict) else prop
    out = []
    for key in ('oneOf', 'anyOf'):
        for o in src.get(key) or []:
            if isinstance(o, dict) and 'const' in o:
                out.append({'value': str(o['const']), 'label': clean_text(o.get('title', o['const']), 200)})
    if not out and isinstance(src.get('enum'), list):
        out = [{'value': str(v), 'label': clean_text(v, 200)} for v in src['enum']]
    return out, multi


def parse_ask(params):
    """`elicitation/create` → `{'message', 'toolCallId', 'questions': [{key, label, options, multi, custom}]}`; не форма — `PolicyError`."""
    if params.get('mode') != 'form' or not isinstance(params.get('requestedSchema'), dict):
        raise PolicyError('not-a-form')
    props = params['requestedSchema'].get('properties')
    props = props if isinstance(props, dict) else {}
    qs = []
    for key, prop in props.items():
        if not isinstance(prop, dict) or key.endswith('_custom'):
            continue
        options, multi = _opts(prop)
        qs.append({'key': key, 'label': clean_text(prop.get('title') or prop.get('description') or key, 500),
                   'options': options, 'multi': multi, 'custom': f'{key}_custom' in props})
    return {'message': clean_text(params.get('message', ''), 1000), 'toolCallId': params.get('toolCallId'), 'questions': qs}


def build_answer(ask, answers):
    """Відповідь на питання → `content` для `{action: 'accept', content}`. `answers`: `{key: значення | [значення], 'key_custom': текст}`.
    Значення поза варіантами (UI не вигадує) і масив у питанні з одним вибором — `PolicyError('bad-answer')`."""
    content = {}
    for q in ask['questions']:
        key, allowed = q['key'], {o['value'] for o in q['options']}
        if key in answers:
            v = answers[key]
            if q['multi']:
                if not isinstance(v, list) or not all(isinstance(x, str) and x in allowed for x in v):
                    raise PolicyError('bad-answer')
            elif not (isinstance(v, str) and v in allowed):
                raise PolicyError('bad-answer')
            content[key] = v
        custom = answers.get(f'{key}_custom')
        if q['custom'] and isinstance(custom, str) and custom.strip():
            content[f'{key}_custom'] = clean_text(custom.strip(), TEXT_MAX)
    return content
```

- [ ] **Step 4: Run it green**

Run:

```bash
ptest tests.test_agent_policy
```

Expected: `Ran 33 tests` … `OK`.

- [ ] **Step 5: Mutation proof (each limit of the auto-allow rule, the own-image shape, the full-command card and the answer builder)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" auto-allows-everything auto-tool-list-widened auto-read-kind-dropped auto-reads-outside-roots inside-no-realpath auto-picks-always own-image-session-ignored own-image-depth-ignored own-image-folder-ignored own-image-ext-ignored own-image-root-not-checked own-image-no-realpath card-truncated-never card-full-dropped answer-accepts-any-value text-keeps-control-chars
```

Expected: every line starts with `killed`:

```text
killed      auto-allows-everything
killed      auto-tool-list-widened
killed      auto-read-kind-dropped
killed      auto-reads-outside-roots
killed      inside-no-realpath
killed      auto-picks-always
killed      own-image-session-ignored
killed      own-image-depth-ignored
killed      own-image-folder-ignored
killed      own-image-ext-ignored
killed      own-image-root-not-checked
killed      own-image-no-realpath
killed      card-truncated-never
killed      card-full-dropped
killed      answer-accepts-any-value
killed      text-keeps-control-chars
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/agent_policy.py tests/test_agent_policy.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): permission and question policy" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_policy.py tests/test_agent_policy.py
```


### Task 4: Defaults and chat index (`app/agent_store.py`)

`agent.json` holds the last chosen mode (default `acceptEdits`, decision 7) and, per provider, the last model, thinking level and fast mode, as defaults for NEW chats. `chats.json` is Deai's own chat index (ACP `session/list` is never used without `cwd`). Both are written atomically through `app/atomic_io.py`; a corrupt file reads as empty.

**Files:**
- Create: `app/agent_store.py`
- Test: `tests/test_agent_store.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_agent_store.py`:

```python
"""Умовчання нових чатів і індекс чатів (`app/agent_store.py`)."""
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_store as st  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home, True)


class Defaults(Base):
    def test_first_value_on_a_new_machine_is_edits(self):
        self.assertEqual(st.Defaults(self.home).get(), {'version': 1, 'mode': 'acceptEdits', 'providers': {}})

    def test_mode_sticks_and_survives_a_new_instance(self):
        st.Defaults(self.home).set_mode('plan')
        self.assertEqual(st.Defaults(self.home).get()['mode'], 'plan')

    def test_bypass_and_junk_are_refused(self):
        d = st.Defaults(self.home)
        for bad in ('bypassPermissions', '', None, 'ask'):
            with self.assertRaises(ValueError):
                d.set_mode(bad)
        self.assertEqual(d.get()['mode'], 'acceptEdits')

    def test_junk_in_the_file_falls_back_to_the_default(self):
        with open(os.path.join(self.home, 'agent.json'), 'w') as f:
            json.dump({'mode': 'bypassPermissions', 'providers': {'claude': {'model': 5}, 'other': {'model': 'x'}}}, f)
        self.assertEqual(st.Defaults(self.home).get(), {'version': 1, 'mode': 'acceptEdits', 'providers': {'claude': {}}})

    def test_options_per_provider(self):
        d = st.Defaults(self.home)
        d.set_option('claude', 'model', 'sonnet')
        d.set_option('claude', 'effort', 'high')
        self.assertEqual(d.get()['providers'], {'claude': {'model': 'sonnet', 'effort': 'high'}})
        for args in (('nope', 'model', 'x'), ('claude', 'mode', 'x'), ('claude', 'model', ''), ('claude', 'model', 'x' * 81)):
            with self.assertRaises(ValueError):
                d.set_option(*args)

    def test_file_is_written_atomically_no_tmp_left(self):
        st.Defaults(self.home).set_mode('auto')
        self.assertEqual(os.listdir(self.home), ['agent.json'])


class Index(Base):
    def test_create_list_scope_and_order(self):
        t = iter(range(100, 200))
        ix = st.ChatIndex(self.home, clock=lambda: next(t))
        a = ix.create('s1', 't1', 'claude', mode='acceptEdits')
        b = ix.create('s1', 't1', 'claude', mode='plan')
        ix.create('s1', 't2', 'claude', mode='plan')
        ix.create('s2', 't1', 'claude', mode='plan')
        self.assertEqual([r['id'] for r in ix.list('s1', 't1')], [b['id'], a['id']])
        ix.update(a['id'], preview='x')
        self.assertEqual([r['id'] for r in ix.list('s1', 't1')], [a['id'], b['id']])         # свіжіший за updatedAt першим

    def test_title_is_first_line_and_preview_is_capped(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        row = ix.update(a['id'], title='First line\nsecond', preview='p' * 300, acpSession='sess-1', bogus='x')
        self.assertEqual((row['title'], len(row['preview']), row['acpSession']), ('First line', st.PREVIEW_MAX, 'sess-1'))
        self.assertNotIn('bogus', row)

    def test_delete_and_unknown(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertTrue(ix.delete(a['id']))
        self.assertFalse(ix.delete(a['id']))
        self.assertIsNone(ix.update('nope', title='x'))
        self.assertEqual(ix.list('s', 't'), [])

    def test_index_lives_outside_the_task_and_is_private(self):
        ix = st.ChatIndex(self.home)
        ix.create('s', 't', 'claude', mode='plan')
        self.assertEqual(ix.path, os.path.join(self.home, 'agent', 'chats.json'))
        self.assertEqual(oct(os.stat(os.path.dirname(ix.path)).st_mode & 0o777), '0o700')

    def test_corrupt_file_reads_as_empty(self):
        ix = st.ChatIndex(self.home)
        os.makedirs(os.path.dirname(ix.path))
        open(ix.path, 'w').write('{not json')
        self.assertEqual(ix.list('s', 't'), [])
        self.assertEqual(ix.create('s', 't', 'claude', mode='plan')['space'], 's')


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_agent_store
```

Expected: `ModuleNotFoundError: No module named 'agent_store'`.

- [ ] **Step 3: Implement the store**

Create `app/agent_store.py`:

```python
"""Сховища режиму агента на машині (спека decision 7 і A2): умовчання нових чатів (`agent.json`) та індекс чатів (`agent/chats.json`).

Обидва — у `<DEAI_HOME>`, атомарно, під власним замком; ні в `space.json`, ні в git вони не потрапляють. stdlib.
"""
import json
import os
import threading
import time
import uuid

import agent_policy
from atomic_io import atomic_write_json

PROVIDERS = ('claude',)
OPTION_KEYS = ('model', 'effort', 'fast')
PREVIEW_MAX = 120
TITLE_MAX = 80


def _read(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, type(default)) else default
    except (OSError, ValueError, RecursionError):
        return default


class Defaults:
    """`<DEAI_HOME>/agent.json`: `{version, mode, providers: {id: {model, effort, fast}}}`. Режим — останній вибір дизайнера для НОВИХ чатів."""

    def __init__(self, home):
        self.path = os.path.join(home, 'agent.json')
        self._lock = threading.Lock()

    def get(self):
        raw = _read(self.path, {})
        mode = raw.get('mode') if raw.get('mode') in agent_policy.MODE_VALUES else agent_policy.DEFAULT_MODE
        provs = {}
        for pid, o in (raw.get('providers') or {}).items() if isinstance(raw.get('providers'), dict) else ():
            if pid in PROVIDERS and isinstance(o, dict):
                provs[pid] = {k: o[k] for k in OPTION_KEYS if isinstance(o.get(k), str) and 0 < len(o[k]) <= 80}
        return {'version': 1, 'mode': mode, 'providers': provs}

    def _put(self, doc):
        os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
        atomic_write_json(self.path, doc)

    def set_mode(self, mode):
        if mode not in agent_policy.MODE_VALUES:
            raise ValueError('bad-mode')
        with self._lock:
            doc = self.get()
            doc['mode'] = mode
            self._put(doc)

    def set_option(self, provider, key, value):
        if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not 0 < len(value) <= 80:
            raise ValueError('bad-option')
        with self._lock:
            doc = self.get()
            doc['providers'].setdefault(provider, {})[key] = value
            self._put(doc)


class ChatIndex:
    """`<DEAI_HOME>/agent/chats.json`: `{version, chats: [{id, space, task, provider, acpSession, title, createdAt, updatedAt, preview, model, effort, mode}]}`."""

    def __init__(self, home, clock=time.time):
        self.path = os.path.join(home, 'agent', 'chats.json')
        self._lock = threading.Lock()
        self._clock = clock

    def _all(self):
        raw = _read(self.path, {})
        rows = raw.get('chats') if isinstance(raw.get('chats'), list) else []
        return [r for r in rows if isinstance(r, dict) and isinstance(r.get('id'), str)]

    def _save(self, rows):
        os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
        atomic_write_json(self.path, {'version': 1, 'chats': rows})

    def list(self, space, task):
        """Чати задачі, свіжі першими."""
        rows = [r for r in self._all() if r.get('space') == space and r.get('task') == task]
        return sorted(rows, key=lambda r: r.get('updatedAt') or 0, reverse=True)

    def get(self, chat_id):
        return next((r for r in self._all() if r['id'] == chat_id), None)

    def create(self, space, task, provider, *, mode, model=None, effort=None):
        now = int(self._clock())
        row = {'id': 'a-' + uuid.uuid4().hex[:12], 'space': space, 'task': task, 'provider': provider, 'acpSession': None, 'title': '',
               'createdAt': now, 'updatedAt': now, 'preview': '', 'model': model, 'effort': effort, 'mode': mode}
        with self._lock:
            rows = self._all()
            rows.append(row)
            self._save(rows)
        return row

    def update(self, chat_id, **fields):
        """Оновити поля чату; `title` — перший рядок першого повідомлення, поки вже не стоїть; `preview` — останній текст агента, ≤ 120."""
        with self._lock:
            rows = self._all()
            row = next((r for r in rows if r['id'] == chat_id), None)
            if row is None:
                return None
            for k, v in fields.items():
                if k == 'preview':
                    v = agent_policy.clean_text(str(v or ''), PREVIEW_MAX)
                elif k == 'title':
                    v = agent_policy.clean_text(str(v or '').strip().splitlines()[0] if str(v or '').strip() else '', TITLE_MAX)
                elif k not in ('acpSession', 'model', 'effort', 'mode', 'fast'):
                    continue
                row[k] = v
            row['updatedAt'] = int(self._clock())
            self._save(rows)
            return dict(row)

    def delete(self, chat_id):
        with self._lock:
            rows = self._all()
            keep = [r for r in rows if r['id'] != chat_id]
            if len(keep) != len(rows):
                self._save(keep)
            return len(keep) != len(rows)
```

- [ ] **Step 4: Run it green**

Run:

```bash
ptest tests.test_agent_store
```

Expected: `Ran 11 tests` … `OK`.

- [ ] **Step 5: Mutation proof (validation of defaults and index scoping)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" default-mode-bypass defaults-accept-any-mode defaults-accept-any-option index-writes-unknown-fields index-list-crosses-tasks
```

Expected: every line starts with `killed`:

```text
killed      default-mode-bypass
killed      defaults-accept-any-mode
killed      defaults-accept-any-option
killed      index-writes-unknown-fields
killed      index-list-crosses-tasks
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/agent_store.py tests/test_agent_store.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): agent.json defaults and chat index" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_store.py tests/test_agent_store.py
```


### Task 5: Adapter process (`app/agent_proc.py`)

> **Dedicated reviewer: yes** (processes, environment, SIGKILL, background-shell reaping). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

The adapter runs in its own session and process group with an environment built FROM NOTHING (`HOME USER LOGNAME SHELL PATH LANG TMPDIR LC_ALL`, proxy variables, `CLAUDE_CODE_EXECUTABLE`; `TMPDIR` is passed as it is; the directories of node and of `claude` are prepended to `PATH`, without repeats): never `ANTHROPIC_*`, `CLAUDE_CODE_*` or `AI_AGENT` of the parent. Stop = close stdin, SIGTERM to the group, SIGKILL after the grace period. Background shells that left the group are found by a `ps -axo pid=,ppid=,lstart=` snapshot and killed only when pid AND start time still match, so a reused pid is never hit. `stop` must never block on a descendant that still holds a pipe.

**Files:**
- Create: `app/agent_proc.py`
- Test: `tests/test_agent_proc.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_agent_proc.py`:

```python
"""Процес адаптера (`app/agent_proc.py`): чисте оточення, групи процесів, SIGKILL після пільги, збір нащадків без чужих pid, журнал із ротацією."""
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), 'app'))
import agent_proc  # noqa: E402


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def wait_for(pred, timeout=8.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.02)
    return False


class Env(unittest.TestCase):
    def test_clean_env_has_no_anthropic_or_claude_code_leak_and_proxy_passes(self):
        env = agent_proc.build_env({'HOME': '/h', 'PATH': '/bin', 'ANTHROPIC_API_KEY': 'k', 'ANTHROPIC_BASE_URL': 'u', 'CLAUDE_CODE_ENTRYPOINT': 'x',
                                    'CLAUDE_CODE_OAUTH_TOKEN': 't', 'AI_AGENT': 'a', 'CLAUDE_FOO': '1', 'HTTPS_PROXY': 'p', 'no_proxy': 'q',
                                    'LC_ALL': 'C', 'RANDOM': 'z', 'TMPDIR': '/t'}, '/usr/bin/claude')
        self.assertEqual(env, {'HOME': '/h', 'PATH': '/bin', 'HTTPS_PROXY': 'p', 'no_proxy': 'q', 'LC_ALL': 'C', 'TMPDIR': '/t',
                               'CLAUDE_CODE_EXECUTABLE': '/usr/bin/claude'})

    def test_extra_path_goes_first_without_repeats(self):
        env = agent_proc.build_env({'PATH': '/bin:/usr/bin'}, None, extra_path=['/n', '/usr/bin', '/n', ''])
        self.assertEqual(env['PATH'], '/n:/usr/bin:/bin')
        self.assertEqual(agent_proc.build_env({}, None, extra_path=['/n'])['PATH'], '/n')

    def test_empty_values_are_dropped_and_no_claude_path_means_no_executable(self):
        env = agent_proc.build_env({'HOME': '', 'PATH': '/bin'}, None)
        self.assertEqual(env, {'PATH': '/bin'})


class Descendants(unittest.TestCase):
    def test_walks_the_tree_without_the_root(self):
        table = {1: (0, 'a'), 2: (1, 'b'), 3: (2, 'c'), 4: (9, 'd')}
        self.assertEqual(agent_proc.descendants(1, table), {2: 'b', 3: 'c'})


class Reaper(unittest.TestCase):
    def test_reused_pid_with_another_start_time_is_not_killed(self):
        victim = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(victim.kill)
        table = agent_proc._ps()
        real = table[victim.pid][1]
        r = agent_proc.Reaper(ps=lambda: table)
        r._seen = {victim.pid: 'Mon Jan  1 00:00:00 1990'}        # запамʼятали іншого власника цього pid
        self.assertEqual(r.reap(), [])
        self.assertIsNone(victim.poll())
        r._seen = {victim.pid: real}
        self.assertEqual(r.reap(), [victim.pid])
        victim.wait(5)


class Process(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='agent-proc-')
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def proc(self, script):
        p = agent_proc.Proc([sys.executable, '-B', '-c', script], {'PATH': os.environ['PATH']}, self.tmp, os.path.join(self.tmp, 'k.log'))
        self.addCleanup(self._kill_group, p)
        return p

    @staticmethod
    def _kill_group(p):
        try:
            os.killpg(p.popen.pid, signal.SIGKILL)       # страховка: зламаний `stop` не лишає сиріт
        except (ProcessLookupError, PermissionError):
            pass

    def test_sigterm_ignoring_adapter_gets_sigkill(self):
        p = self.proc('import signal,sys,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nsys.stdin.readline()\nwhile True: time.sleep(1)')
        time.sleep(0.4)
        t0 = time.monotonic()
        p.stop(grace=0.3)
        self.assertFalse(p.alive())
        self.assertLess(time.monotonic() - t0, 5)

    def test_background_shell_that_left_the_group_is_reaped_on_stop(self):
        script = ('import subprocess,sys,time\n'
                  'k = subprocess.Popen(["sleep", "60"], start_new_session=True)\n'          # своя сесія: killpg групи адаптера його не торкне
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        self.assertTrue(alive(pid))
        t0 = time.monotonic()
        p.stop(grace=0.5)
        self.assertLess(time.monotonic() - t0, 5, 'нащадок тримає кінець труби: stop не сміє чекати на нього')
        self.assertTrue(wait_for(lambda: not alive(pid), 3), 'нащадок поза групою мусить померти разом з адаптером')


    def test_a_term_ignoring_descendant_that_holds_the_pipe_does_not_block_stop(self):
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(60)'
        script = ('import subprocess,sys\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], start_new_session=True)\n'
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        time.sleep(0.3)
        t0 = time.monotonic()
        p.stop(grace=0.5)
        self.assertLess(time.monotonic() - t0, 5, 'SIGTERM нащадок ігнорує й тримає трубу: закриття труб не сміє чекати на нього')
        self.assertFalse(p.alive())


class Log(unittest.TestCase):
    def test_log_is_capped_and_rotated_once(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        log = agent_proc.RotatingLog(os.path.join(d, 'l.log'), cap=100)
        for _ in range(5):
            log.write(b'x' * 60)
        self.assertLessEqual(os.path.getsize(log.path), 100)
        self.assertTrue(os.path.exists(log.path + '.1'))
        self.assertFalse(os.path.exists(log.path + '.2'))


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_agent_proc
```

Expected: `ModuleNotFoundError: No module named 'agent_proc'`.

- [ ] **Step 3: Implement the process layer**

Create `app/agent_proc.py`:

```python
"""Процес агента: чисте оточення, запуск у своїй групі, зупинка, прибирання фонових оболонок (спека A2). stdlib.

Оточення збирається з нуля, а не копіюється й чиститься: `ANTHROPIC_*` мовчки перемкнув би тарифікацію з підписки на ключ,
`CLAUDE_CODE_*` чужого запуску ламали б нашу сесію.
"""
import os
import signal
import subprocess
import threading
import time

ENV_PASS = ('HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH', 'LANG', 'TMPDIR', 'LC_ALL')
PROXY_VARS = ('HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy')
LOG_CAP = 1024 * 1024
STOP_GRACE_S = 5.0


def build_env(environ, claude_path, extra_path=()):
    """Оточення адаптера: дозволений перелік + проксі + `CLAUDE_CODE_EXECUTABLE`. `TMPDIR` іде як є (адаптер пише зображення в
    власний корінь Claude Code, не в `$TMPDIR`). `extra_path` — каталоги (node, `claude`), що йдуть на початок `PATH` без повторів."""
    env = {k: environ[k] for k in ENV_PASS + PROXY_VARS if k in environ and environ[k] != ''}
    dirs = []
    for d in list(extra_path) + (env.get('PATH') or '').split(os.pathsep):
        if d and d not in dirs:
            dirs.append(d)
    if dirs:
        env['PATH'] = os.pathsep.join(dirs)
    if claude_path:
        env['CLAUDE_CODE_EXECUTABLE'] = claude_path
    return env


class RotatingLog:
    """Файл журналу stderr адаптера: не більше `cap` байт, один обіг (`<файл>.1`). Текст запитів дизайнера сюди не пишемо ніколи."""

    def __init__(self, path, cap=LOG_CAP):
        self.path, self.cap = path, cap
        self._lock = threading.Lock()
        os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)

    def write(self, data):
        with self._lock:
            try:
                if os.path.exists(self.path) and os.path.getsize(self.path) + len(data) > self.cap:
                    os.replace(self.path, self.path + '.1')
                with open(self.path, 'ab') as f:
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
    """Запамʼятовує нащадків адаптера й після зупинки гасить тих, що вціліли (фонові оболонки агента переживають і `cancel`, і зупинку)."""

    def __init__(self, ps=_ps):
        self._ps = ps
        self._seen = {}
        self._lock = threading.Lock()

    def remember(self, root_pid):
        found = descendants(root_pid, self._ps())
        with self._lock:
            self._seen.update(found)

    def reap(self, sig=signal.SIGTERM):
        """SIGTERM кожному запамʼятованому, чий pid досі живий із ТИМ САМИМ часом старту. Повертає список убитих pid."""
        with self._lock:
            seen, self._seen = self._seen, {}
        table = self._ps()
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
    """Адаптер у своїй сесії/групі: stdin/stdout — канал ACP, stderr — у `RotatingLog`."""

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

    def stop(self, grace=STOP_GRACE_S):
        """Закрити stdin, SIGTERM групі, SIGKILL після `grace`; потім прибрати фонові оболонки."""
        try:
            self.reaper.remember(self.pid)                 # останній знімок — поки адаптер ще живий
        except Exception:  # noqa: BLE001
            pass
        try:
            self.popen.stdin.close()
        except (OSError, ValueError):
            pass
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
        self.reaper.reap()
        # Закриття НЕ блокує: фоновий нащадок, що тримає кінець труби, лишив би `close()` чекати на замок читача, поки сам не завершиться.
        for stream in (self.popen.stdout, self.popen.stderr):
            threading.Thread(target=_close, args=(stream,), name='agent-pipe-close', daemon=True).start()

    def _killpg(self, sig):
        try:
            os.killpg(self.popen.pid, sig)
        except (ProcessLookupError, PermissionError):
            pass
```

- [ ] **Step 4: Run it green**

Run:

```bash
ptest tests.test_agent_proc
```

Expected: `Ran 9 tests` … `OK` (about one second).

- [ ] **Step 5: Mutation proof (clean env, PATH, SIGKILL, pid+lstart match, reaping, non-blocking pipe close)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" env-leak-anthropic env-no-claude-exe path-extra-not-deduped stop-no-sigkill reaper-ignores-lstart stop-skips-reap stop-skips-remember close-blocking
```

Expected: every line starts with `killed`:

```text
killed      env-leak-anthropic
killed      env-no-claude-exe
killed      path-extra-not-deduped
killed      stop-no-sigkill
killed      reaper-ignores-lstart
killed      stop-skips-reap
killed      stop-skips-remember
killed      close-blocking
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Check that no orphan survived the mutation run**

```bash
ps -axo pid,ppid,command | grep -E "signal.SIG_IGN|sleep 60|time.sleep\(300\)" | grep -v grep
```

Expected: no output. If a line shows, kill it by PID (never by pattern).

- [ ] **Step 7: Commit**

```bash
git add -- app/agent_proc.py tests/test_agent_proc.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): adapter process layer with reaping" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_proc.py tests/test_agent_proc.py
```


### Task 6: Chat runner (`app/agent_runner.py`)

> **Dedicated reviewer: yes** (process lifecycle, permissions, cancel order, background-shell reaping, hooks off). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

One `Chat` owns one adapter process and one ACP session. Contract highlights (all pinned by tests; a failed `mode` apply, a missing launcher or any unlisted exception ends in `error` with no adapter left running; a dead channel never leaves a card open; the exit of the adapter closes the channel even when a descendant still holds its stdout): `initialize` announces `elicitation.form` (without it the adapter removes Claude's question tool); `session/new` and `session/load` send `_meta.claudeCode.options.settings.disableAllHooks = true` and NO `settingSources`; stored model/effort/fast are applied first and `mode` LAST, and the answer of `session/set_config_option` is the truth (echoed `config_option_update` is ignored); a change during a turn is held until the turn ends; on cancel every open request is answered FIRST (permissions rejected, questions cancelled), then `session/cancel` is sent, but only once `session/prompt` is on the wire (`Client.start_request` writes under the write lock; `Chat._prompt_gate` orders the two: a stop that comes earlier makes `_run` send no prompt at all and end the turn as cancelled, because the adapter would ignore a cancel that overtook its prompt); `auth/status_update` payloads (they carry the account email) are dropped; background shells are reaped on close; the chat TMPDIR (`<home>/agent/tmp/<chat>`) is created for the adapter's image folder and removed on close.

**Files:**
- Create: `app/agent_runner.py`
- Test: `tests/test_agent_runner.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_agent_runner.py`. The first class pins the spec update of 8ea8a5e3 and 04fdc4bd: `disableAllHooks` present in `session/new`, `settingSources` absent, `elicitation.form` present in `initialize`:

```python
"""Чат агента (`app/agent_runner.py`) проти фальшивого агента ACP: сесія, налаштування, дозволи, питання, скасування, помилки, процеси."""
import json
import os
import shutil
import signal
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_policy  # noqa: E402
import agent_runner as ar  # noqa: E402

FAKE = os.path.join(HERE, 'fixtures', 'acp', 'fake_agent.py')
SID = '00000000-0000-4000-8000-0000000000a1'


def wait_for(pred, timeout=8.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.01)
    return False


class Harness:
    def __init__(self, tc, scenario, *, acp_session=None, spec=None, snapshot_s=0.05, grace_s=2.0):
        self.home = tempfile.mkdtemp(prefix='agent-home-')
        self.task = os.path.join(self.home, 'task')
        os.makedirs(self.task)
        tc.addCleanup(shutil.rmtree, self.home, True)
        self.log, self.bgpid = os.path.join(self.home, 'fake.log'), os.path.join(self.home, 'bg.pid')
        self.imgroot = os.path.realpath(os.path.join(self.home, 'claude-tmp'))          # підроблений `/tmp/claude-<uid>`
        self.events, self.lock = [], threading.Lock()
        sc = os.path.join(HERE, 'fixtures', 'acp', 'scenarios', scenario + '.ndjson')
        self.deps = ar.Deps(home=self.home, launch_argv=lambda: [sys.executable, '-B', FAKE, sc, '--log', self.log, '--bgpid', self.bgpid, '--imgroot', self.imgroot],
                            claude_path=lambda: '/usr/bin/claude', mcp_servers=lambda: [{'name': 'deai', 'command': 'python3', 'args': ['x'], 'env': []}],
                            system_prompt=lambda: 'agent mode text', snapshot_s=snapshot_s, grace_s=grace_s, image_root=self.imgroot,
                            environ={'HOME': self.home, 'PATH': os.environ.get('PATH', ''), 'ANTHROPIC_API_KEY': 'sk-x', 'CLAUDE_CODE_ENTRYPOINT': 'x',
                                     'HTTPS_PROXY': 'http://proxy.example:3128'})
        self.spec = spec or ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir=self.task, acp_session=acp_session)
        self.chat = ar.Chat(self.spec, self.deps, self.sink)
        tc.addCleanup(self.chat.close)

    def sink(self, kind, payload):
        with self.lock:
            self.events.append((kind, payload))

    def kinds(self):
        with self.lock:
            return [k for k, _ in self.events]

    def of(self, kind):
        with self.lock:
            return [p for k, p in self.events if k == kind]

    def wait_kind(self, kind, n=1, timeout=8.0):
        return wait_for(lambda: len(self.of(kind)) >= n, timeout)

    def fake_log(self):
        try:
            with open(self.log, encoding='utf-8') as f:
                return [json.loads(x) for x in f if x.strip()]
        except OSError:
            return []

    def sent(self, method):
        return [r['msg'] for r in self.fake_log() if r['kind'] == 'in' and r['msg'].get('method') == method]


class Session(unittest.TestCase):
    def test_initialize_and_session_new_params(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        self.assertEqual(h.chat.state, 'idle')
        init = h.sent('initialize')[0]['params']
        self.assertIn('form', init['clientCapabilities']['elicitation'])
        new = h.sent('session/new')[0]['params']
        self.assertEqual(new['cwd'], h.task)
        self.assertEqual(new['systemPrompt'], {'mode': 'append', 'content': [{'type': 'text', 'text': 'agent mode text'}]})
        self.assertEqual(new['_meta']['claudeCode']['options']['settings'], {'disableAllHooks': True})
        self.assertNotIn('settingSources', json.dumps(new))
        self.assertEqual(h.spec.acp_session, SID)

    def test_params_builders_are_pure(self):
        p = ar.session_params('/x', [], 'hi')
        self.assertIs(p['_meta']['claudeCode']['options']['settings']['disableAllHooks'], True)
        self.assertNotIn('settingSources', json.dumps(p))
        self.assertIn('form', ar.init_params('1')['clientCapabilities']['elicitation'])

    def test_stored_config_is_applied_before_any_prompt_and_mode_last(self):
        spec = ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir=tempfile.gettempdir(), mode='plan', model='sonnet', effort='high')
        h = Harness(self, 'handshake', spec=spec)
        h.spec.task_dir = h.task
        h.chat.open()
        calls = [(m['params']['configId'], m['params']['value']) for m in h.sent('session/set_config_option')]
        self.assertEqual(calls, [('model', 'sonnet'), ('effort', 'high'), ('mode', 'plan')])
        self.assertEqual(h.chat.current('mode'), 'plan')
        self.assertEqual(h.sent('session/prompt'), [])

    def test_unknown_stored_value_is_skipped_not_fatal(self):
        spec = ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir='x', mode='acceptEdits', fast='turbo')
        h = Harness(self, 'handshake', spec=spec)
        h.spec.task_dir = h.task
        h.chat.open()
        self.assertEqual(h.chat.state, 'idle')
        self.assertEqual([m['params']['configId'] for m in h.sent('session/set_config_option')], ['mode'])

    def test_bypass_is_never_set(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        with self.assertRaises(ValueError):
            h.chat.set_config('mode', 'bypassPermissions')
        self.assertNotIn('bypassPermissions', [m['params']['value'] for m in h.sent('session/set_config_option')])

    def test_response_is_truth_and_late_echo_is_ignored(self):
        spec = ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir='x', mode='plan')
        h = Harness(self, 'config_echo', spec=spec)
        h.spec.task_dir = h.task
        h.chat.open()
        h.chat.set_config('mode', 'plan')
        self.assertEqual((h.chat.current('mode'), h.chat.current('model')), ('plan', 'sonnet'))   # plan перемкнув і модель
        time.sleep(0.3)                                           # луна з «auto» вже прийшла
        self.assertEqual(h.chat.current('mode'), 'plan')
        self.assertEqual([k for k in h.kinds() if k == 'update'], [])

    def test_load_replays_history_into_the_stream(self):
        h = Harness(self, 'load_replay', acp_session=SID)
        h.chat.open()
        self.assertEqual(h.chat.state, 'idle')
        load = h.sent('session/load')[0]['params']
        self.assertEqual(load['sessionId'], SID)
        self.assertIs(load['_meta']['claudeCode']['options']['settings']['disableAllHooks'], True)
        self.assertEqual(load['systemPrompt']['content'][0]['text'], 'agent mode text')
        self.assertTrue(h.wait_kind('update', 2))
        self.assertEqual([u['kind'] for u in h.of('update')], ['user_message_chunk', 'agent_message_chunk'])

    def test_load_minus_32002_is_gone(self):
        h = Harness(self, 'load_missing', acp_session=SID)
        h.chat.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertEqual(h.of('error')[0]['kind'], 'gone')

    def test_mode_the_adapter_cannot_apply_fails_the_chat_instead_of_running_in_auto(self):
        for scenario in ('mode_missing', 'mode_rejected', 'mode_stale'):
            h = Harness(self, scenario)
            h.chat.open()
            self.assertEqual(h.chat.state, 'error', scenario)
            self.assertEqual(h.of('error')[0]['kind'], 'protocol', scenario)
            self.assertIsNone(h.chat._proc, scenario)
            with self.assertRaises(ar.Busy):
                h.chat.run_turn([{'type': 'text', 'text': 'go'}])
            self.assertEqual(h.sent('session/prompt'), [], scenario)

    def test_a_stored_mode_equal_to_the_adapters_current_one_needs_no_call(self):
        spec = ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir='x', mode='auto')
        h = Harness(self, 'handshake', spec=spec)
        h.spec.task_dir = h.task
        h.chat.open()
        self.assertEqual((h.chat.state, h.sent('session/set_config_option')), ('idle', []))

    def test_unlisted_failures_of_open_end_in_error_without_a_leaked_adapter(self):
        for what in ('no_argv', 'bad_launch', 'mcp_raises', 'null_result'):
            h = Harness(self, 'handshake')
            if what == 'no_argv':
                h.deps.launch_argv = lambda: None
            elif what == 'bad_launch':
                h.deps.launch_argv = lambda: (_ for _ in ()).throw(RuntimeError('boom'))
            elif what == 'mcp_raises':
                h.deps.mcp_servers = lambda: 1 / 0
            else:
                sc = os.path.join(HERE, 'fixtures', 'acp', 'scenarios', 'null_session.ndjson')
                h.deps.launch_argv = lambda sc=sc, h=h: [sys.executable, '-B', FAKE, sc, '--log', h.log, '--bgpid', h.bgpid]
            h.chat.open()
            self.assertEqual(h.chat.state, 'error', what)
            self.assertIsNone(h.chat._proc, what)
            self.assertEqual(h.of('error')[0]['kind'], 'process', what)
            if what == 'no_argv':
                self.assertEqual(h.of('error')[0]['text'], 'adapter not installed')
        self.assertEqual(alive_fakes(), [], 'адаптер не лишається висіти')

    def test_open_twice_starts_one_adapter(self):
        h = Harness(self, 'handshake')
        ts = [threading.Thread(target=h.chat.open) for _ in range(3)]
        for t in ts:
            t.start()
        for t in ts:
            t.join(10)
        h.chat.open()
        self.assertEqual((h.chat.state, len(h.sent('initialize'))), ('idle', 1))

    def test_missing_launcher_is_a_process_error(self):
        h = Harness(self, 'handshake')
        h.deps.launch_argv = lambda: ['/nonexistent/adapter']
        h.chat.open()
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'process'))


def alive_fakes():
    """Живі процеси фальшивого агента (страховка від сиріт; без `pgrep -f`, який збігається сам із собою)."""
    import subprocess
    out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
    return [ln for ln in out.splitlines() if len(ln.split(None, 1)) == 2 and ln.split(None, 1)[1].startswith(('python', sys.executable)) and 'fake_agent.py' in ln]


class Env(unittest.TestCase):
    def test_the_adapter_process_gets_the_clean_env(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        keys = next(r['msg'] for r in h.fake_log() if r['kind'] == 'env')
        self.assertNotIn('ANTHROPIC_API_KEY', keys)
        self.assertNotIn('CLAUDE_CODE_ENTRYPOINT', keys)
        self.assertIn('HTTPS_PROXY', keys)
        self.assertIn('CLAUDE_CODE_EXECUTABLE', keys)

    def test_node_and_claude_dirs_lead_the_path(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        path = next(r['msg'] for r in h.fake_log() if r['kind'] == 'path')
        dirs = []
        for d in (os.path.dirname(sys.executable), '/usr/bin'):
            if d not in dirs:
                dirs.append(d)
        self.assertTrue(path.startswith(':'.join(dirs)), path)
        self.assertIn(os.environ.get('PATH', '').split(':')[0], path.split(':'))


class Turns(unittest.TestCase):
    def test_turn_streams_updates_and_ends(self):
        h = Harness(self, 'turn_text')
        h.chat.open()
        ended = []
        h.chat.run_turn([{'type': 'text', 'text': 'go'}], on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'idle')
        self.assertEqual(ended, ['end_turn'])
        kinds = [u['kind'] for u in h.of('update')]
        self.assertEqual(kinds, ['tool_call', 'tool_call_update', 'agent_message_chunk', 'agent_message_chunk', 'usage_update'])
        self.assertEqual(h.of('turn_end')[0]['stopReason'], 'end_turn')
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(h.events))      # auth/status_update з поштою (і з вкладеним `update`) відкинуто

    def test_second_turn_while_running_is_busy(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        with self.assertRaises(ar.Busy):
            h.chat.run_turn([{'type': 'text', 'text': 'again'}])

    def test_held_config_applies_after_the_turn(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        self.assertEqual(h.chat.set_config('model', 'haiku'), {'held': True})
        self.assertEqual(len(h.sent('session/set_config_option')), 1)  # лише стартовий `mode`; під час ходу адаптеру не шлемо
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: len(h.sent('session/set_config_option')) == 2))
        self.assertEqual(h.chat.current('model'), 'haiku')

    def test_held_config_that_arrives_while_the_held_ones_are_applied_is_not_lost(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        real, once = h.chat._set_now, []

        def spy(cid, value):
            real(cid, value)
            if not once:
                once.append(1)
                self.assertEqual(h.chat.set_config('effort', 'low'), {'held': True})    # чат ще не вільний: друга зміна теж відкладається
        h.chat._set_now = spy
        h.chat.set_config('model', 'haiku')
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.current('model'), h.chat.current('effort')), ('haiku', 'low'))
        self.assertEqual((h.chat.held, h.chat.state), ({}, 'idle'))

    def test_a_turn_waits_for_a_config_change_that_is_in_flight(self):
        h = Harness(self, 'turn_text')
        h.chat.open()
        gate, entered = threading.Event(), threading.Event()
        real = h.chat._set_now

        def slow(cid, value):
            entered.set()
            gate.wait(5)
            real(cid, value)
        h.chat._set_now = slow
        t = threading.Thread(target=h.chat.set_config, args=('effort', 'low'))
        t.start()
        self.assertTrue(entered.wait(5))
        starter = threading.Thread(target=h.chat.run_turn, args=([{'type': 'text', 'text': 'go'}],))
        starter.start()
        time.sleep(0.3)
        self.assertEqual(h.sent('session/prompt'), [], 'хід не стартує, поки зміна налаштування летить')
        gate.set()
        t.join(5)
        starter.join(5)
        self.assertTrue(h.wait_kind('turn_end'))

    def test_auth_error(self):
        h = Harness(self, 'auth_error')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('error')[0]['kind'], 'auth')
        self.assertEqual((h.chat.state, h.of('turn_end')[0]['stopReason']), ('idle', 'error'))

    def test_limit_error_is_told_apart(self):
        h = Harness(self, 'limit_error')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('error')[0]['kind'], 'limit')

    def test_a_limit_seen_in_usage_turns_a_bland_error_into_limit_but_only_for_that_turn(self):
        h = Harness(self, 'rate_limited')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('error')[0]['kind'], 'limit')
        h2 = Harness(self, 'rate_stale')
        h2.chat.open()
        h2.chat.run_turn([{'type': 'text', 'text': 'one'}])
        self.assertTrue(h2.wait_kind('turn_end'))
        self.assertEqual(h2.chat.rate['status'], 'rejected')
        h2.chat.run_turn([{'type': 'text', 'text': 'two'}])
        self.assertTrue(h2.wait_kind('turn_end', 2))
        self.assertEqual(h2.of('error')[0]['kind'], 'protocol', 'ліміт попереднього ходу не належить цій помилці')

    def test_classify_error_table(self):
        e = lambda code, msg: ar.acp.AcpError(code, msg)  # noqa: E731
        self.assertEqual(ar.classify_error(e(-32000, 'Authentication required')), 'auth')
        self.assertEqual(ar.classify_error(e(-1, 'Your credit balance is too low')), 'billing')
        self.assertEqual(ar.classify_error(e(-1, 'boom'), {'status': 'rejected'}), 'limit')
        self.assertEqual(ar.classify_error(e(-1, 'boom')), 'protocol')

    def test_crash_mid_turn(self):
        h = Harness(self, 'crash')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertEqual(h.of('error')[-1]['kind'], 'process')
        self.assertEqual(h.of('turn_end')[0]['stopReason'], 'error')

    def test_restart_after_crash_loads_the_session(self):
        h = Harness(self, 'crash')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        sc = os.path.join(HERE, 'fixtures', 'acp', 'scenarios', 'load_replay.ndjson')
        h.deps.launch_argv = lambda: [sys.executable, '-B', FAKE, sc, '--log', h.log, '--bgpid', h.bgpid, '--imgroot', h.imgroot]
        h.chat.open()                                              # «Перезапустити»: session/load з тим самим id
        self.assertEqual(h.chat.state, 'idle')
        self.assertEqual(h.sent('session/load')[0]['params']['sessionId'], SID)


class Asks(unittest.TestCase):
    def test_permission_policy_auto_and_cards(self):
        h = Harness(self, 'permission')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        expected = [('read', True), ('read', True), ('edit', True), ('edit', False)]      # (що, поза задачею): чужа сесія, /etc/hosts, правка зображення, правка файла
        for n, (what, outside) in enumerate(expected, 1):
            self.assertTrue(h.wait_kind('permission', n), n)
            card = h.of('permission')[n - 1]
            self.assertEqual((card['what'], card['outside']), (what, outside), n)
            self.assertEqual(len(h.of('permission')), n, 'власне зображення й інструмент deai зі списку дозволено без людини')
            h.chat.answer_permission(card['request'], 'allow_once' if n == 4 else 'reject_once')
        self.assertEqual(h.of('permission')[3]['target'], os.path.join('iterations', 'it1', 'holovna', 'index.html'))
        self.assertTrue(h.wait_kind('turn_end'))
        answers = {r['kind']: r['msg'] for r in h.fake_log() if r['kind'].startswith('answer:')}
        sel = lambda k: answers['answer:' + k]['outcome']  # noqa: E731
        allow, rej = {'outcome': 'selected', 'optionId': 'allow-once'}, {'outcome': 'selected', 'optionId': 'reject'}
        self.assertEqual(sel('deai_pages'), allow)
        self.assertEqual(sel('image_own'), allow)
        for k in ('image_other', 'read_hosts', 'edit_image'):
            self.assertEqual(sel(k), rej, k)
        self.assertEqual(sel('edit_file'), allow)

    def test_own_image_check_uses_the_chats_own_session_and_root(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        mine = os.path.join(h.imgroot, 'any', SID, 'images', '1.png')
        self.assertTrue(h.chat.is_own_image(mine))
        self.assertFalse(h.chat.is_own_image(os.path.join(h.imgroot, 'any', 'other-session', 'images', '1.png')))
        self.assertFalse(h.chat.is_own_image('/etc/hosts'))

    def test_answer_with_a_kind_the_request_did_not_offer_keeps_it_open(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        key = h.of('permission')[0]['request']
        with self.assertRaises(agent_policy.PolicyError):
            h.chat.answer_permission(key, 'allow_always')
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_permission(key, 'reject_once')
        self.assertEqual(h.chat.state, 'running', 'відповів на останній запит — знову «працює», а не вічне «чекає»')

    def test_question_flow_and_answer_validation(self):
        h = Harness(self, 'question')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('ask'))
        ask = h.of('ask')[0]
        self.assertEqual([(q['key'], q['multi'], q['custom'], [o['value'] for o in q['options']]) for q in ask['questions']],
                         [('question_0', False, True, ['accent', 'ghost']), ('question_1', True, False, ['header', 'footer'])])
        with self.assertRaises(agent_policy.PolicyError):
            h.chat.answer_question(ask['request'], 'accept', {'question_0': 'neon'})
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_question(ask['request'], 'accept', {'question_0': 'ghost', 'question_0_custom': 'but round', 'question_1': ['header']})
        self.assertTrue(h.wait_kind('turn_end'))
        got = next(r['msg'] for r in h.fake_log() if r['kind'] == 'answer:ask')
        self.assertEqual(got, {'action': 'accept', 'content': {'question_0': 'ghost', 'question_0_custom': 'but round', 'question_1': ['header']}})

    def test_decline(self):
        h = Harness(self, 'question')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('ask'))
        h.chat.answer_question(h.of('ask')[0]['request'], 'decline')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(next(r['msg'] for r in h.fake_log() if r['kind'] == 'answer:ask'), {'action': 'decline'})

    def test_cancel_answers_open_requests_first_then_cancels(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        self.assertTrue(h.chat.cancel())
        self.assertTrue(h.wait_kind('turn_end'))
        log = h.fake_log()
        order = [r['kind'] if r['kind'].startswith('answer:') else r['msg'].get('method') for r in log
                 if r['kind'].startswith('answer:') or (r['kind'] == 'in' and r['msg'].get('method') == 'session/cancel')]
        self.assertLess(order.index('answer:run'), order.index('session/cancel'))
        self.assertEqual(next(r['msg'] for r in log if r['kind'] == 'answer:run')['outcome'], {'outcome': 'selected', 'optionId': 'reject'})
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled']), ('cancelled', True))
        self.assertEqual(h.of('permission.done')[0]['outcome'], 'cancelled')
        self.assertEqual(h.chat.state, 'idle')

    def test_adapter_dying_with_an_open_card_closes_the_card(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        os.kill(h.chat._proc.pid, signal.SIGKILL)
        self.assertTrue(h.wait_kind('permission.done'))
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.pending(), [])
        self.assertEqual(h.chat.state, 'error')

    def test_closed_channel_never_orphans_a_card(self):
        class Dead:
            id = 'x'
            def respond(self, body):
                raise ar.acp.AcpClosed()
        params = {'options': [{'optionId': 'r', 'name': 'No', 'kind': 'reject_once'}]}
        h = Harness(self, 'handshake')
        h.chat.open()
        for typ in ('permission', 'ask'):
            h.chat._pending['a' + typ] = {'type': typ, 'inc': Dead(), 'params': params, 'ask': {'questions': []}}
        h.chat.answer_permission('apermission', 'reject_once')
        h.chat.answer_question('aask', 'decline')
        h.chat._pending['stale'] = {'type': 'permission', 'inc': Dead(), 'params': params, 'ask': None}
        h.chat.close()
        done = [(k, p['request']) for k, p in [(k, p) for k, p in h.events if k.endswith('.done')]]
        self.assertEqual(sorted(done), [('ask.done', 'aask'), ('permission.done', 'apermission'), ('permission.done', 'stale')])
        self.assertEqual(h.chat.pending(), [])

    def test_a_stop_before_the_prompt_is_written_sends_no_prompt_and_ends_the_turn_cancelled(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        reached, release = threading.Event(), threading.Event()

        def held():
            reached.set()
            release.wait(8)
        h.deps.before_prompt = held
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(reached.wait(8))              # потік ходу стоїть ПЕРЕД відправкою промпту
        self.assertTrue(h.chat.cancel())
        release.set()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.sent('session/prompt'), [])
        self.assertEqual(h.sent('session/cancel'), [])
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled'], te['error']), ('cancelled', True, None))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))

    def test_a_stop_after_the_prompt_is_on_the_wire_follows_it(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        self.assertTrue(h.chat.cancel())
        self.assertTrue(h.wait_kind('turn_end'))
        methods = [r['msg'].get('method') for r in h.fake_log() if r['kind'] == 'in' and r['msg'].get('method') in ('session/prompt', 'session/cancel')]
        self.assertEqual(methods, ['session/prompt', 'session/cancel'])

    def test_a_prompt_that_could_not_be_written_is_not_marked_as_sent(self):
        h = Harness(self, 'handshake')
        h.chat.open()

        def broken(method, params=None):
            raise ar.acp.AcpClosed()
        h.chat._client.start_request = broken
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertFalse(h.chat._prompt_sent)

    def test_cancel_after_the_process_is_gone_does_not_raise(self):
        h = Harness(self, 'cancel')
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(h.wait_kind('permission'))
        h.chat._client = None
        self.assertTrue(h.chat.cancel())

    def test_cancel_when_idle_is_a_noop(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        self.assertFalse(h.chat.cancel())


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


class Processes(unittest.TestCase):
    def _start_bg(self, h):
        h.chat.open()
        h.chat.run_turn([{'type': 'text', 'text': 'go'}])
        self.assertTrue(wait_for(lambda: os.path.exists(h.bgpid) and open(h.bgpid).read().strip()))
        pid = int(open(h.bgpid).read())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        return pid

    def test_background_shell_survives_cancel_but_not_close(self):
        h = Harness(self, 'bg_shell')
        pid = self._start_bg(h)
        time.sleep(0.3)                                  # знімок нащадків (кожні 0,05 с у тесті)
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(alive(pid), 'cancel не гасить фонові оболонки: це робить зупинка чату')
        h.chat.close()
        self.assertTrue(wait_for(lambda: not alive(pid)), 'фонова оболонка мусить померти разом із чатом')

    def test_snapshots_find_a_shell_that_outlives_a_crashed_adapter(self):
        h = Harness(self, 'bg_crash', snapshot_s=0.05)
        pid = self._start_bg(h)
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertTrue(wait_for(lambda: not alive(pid)), 'оболонка, що пережила адаптер, мусить померти: її знайшли знімки')

    def test_close_does_not_wait_for_a_shell_that_ignores_sigterm_and_holds_the_pipe(self):
        h = Harness(self, 'bg_hold', grace_s=0.5)
        pid = self._start_bg(h)
        time.sleep(0.3)
        t0 = time.monotonic()
        h.chat.close()
        self.assertLess(time.monotonic() - t0, 5)
        self.assertEqual(h.chat.state, 'closed')

    def test_our_own_stop_is_not_reported_as_an_adapter_crash(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        h.chat.close()
        time.sleep(0.4)
        self.assertEqual((h.chat.state, h.of('error')), ('closed', []))

    def test_a_close_report_during_our_own_stop_is_not_a_crash(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        h.chat._closing = True                       # так виглядає `close()`, поки канал вже падає
        h.chat._on_close()
        self.assertEqual((h.chat.state, h.of('error')), ('idle', []))
        h.chat._closing = False
        h.chat._on_close()                           # а без `close()` — це справжня загибель адаптера
        self.assertEqual((h.chat.state, [e['kind'] for e in h.of('error')]), ('error', ['process']))

    def test_close_kills_the_process_group_and_closes_the_state(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        pid = h.chat._proc.pid
        h.chat.close()
        self.assertFalse(alive(pid))
        self.assertEqual(h.chat.state, 'closed')


class Privacy(unittest.TestCase):
    def test_pin_text_never_reaches_the_log_or_events_of_the_runner(self):
        h = Harness(self, 'turn_text')
        h.chat.open()
        secret = 'ULTRA-SECRET-PIN-TEXT'
        h.chat.run_turn([{'type': 'text', 'text': secret}])
        self.assertTrue(h.wait_kind('turn_end'))
        h.chat.close()
        log_dir = os.path.join(h.home, 'logs')
        blob = ''.join(open(os.path.join(log_dir, n), errors='replace').read() for n in os.listdir(log_dir)) if os.path.isdir(log_dir) else ''
        self.assertNotIn(secret, blob)
        self.assertNotIn(secret, json.dumps(h.events))
        with open(h.log, encoding='utf-8') as f:
            self.assertIn(secret, f.read(), 'сам агент текст отримав: інакше перевірка вище порожня')


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_agent_runner
```

Expected: `ModuleNotFoundError: No module named 'agent_runner'`.

- [ ] **Step 3: Implement the runner**

Create `app/agent_runner.py`:

```python
"""Чат агента: один процес адаптера ACP на чат, життя сесії, дозволи й питання, ходи (спека A2, A3). stdlib.

Модуль не знає ні про пачки, ні про SSE, ні про слоти машини: події віддає в `sink(kind, payload)`, а те, що йому потрібне ззовні
(команда запуску, шлях `claude`, сервер MCP, системний промпт), бере з `Deps`. Усе це підключає `agent_hub` (план A2).
"""
import dataclasses
import os
import threading
import time

import acp
import agent_policy
import agent_proc

#: Порядок застосування налаштувань: `mode` останнім — `plan` може перемкнути модель (крок 0).
CONFIG_ORDER = ('model', 'effort', 'fast', 'mode')
INIT_TIMEOUT_S = 30
SESSION_TIMEOUT_S = 60
CONFIG_TIMEOUT_S = 30


class Busy(Exception):
    pass


@dataclasses.dataclass
class ChatSpec:
    chat_id: str
    space: str
    task: str
    task_dir: str
    acp_session: object = None
    provider: str = 'claude'
    mode: str = agent_policy.DEFAULT_MODE
    model: object = None
    effort: object = None
    fast: object = None


@dataclasses.dataclass
class Deps:
    home: str                       # <DEAI_HOME>
    launch_argv: object             # () -> [argv]: node + адаптер (тести — фальшивий агент)
    claude_path: object             # () -> шлях claude | None
    mcp_servers: object             # () -> [{name, command, args, env:[{name, value}]}]
    system_prompt: object           # () -> текст
    version: str = '0'
    snapshot_s: float = 5.0
    grace_s: float = agent_proc.STOP_GRACE_S
    environ: object = None          # шов тестів; типово os.environ
    image_root: object = None       # корінь тимчасових файлів Claude Code для зображень пінів; типово `/tmp/claude-<uid>`
    before_prompt: object = None    # шов тестів: () -> None, кличеться в потоці ходу ПЕРЕД відправкою `session/prompt` (детермінований «Стоп» до промпту)


def init_params(version):
    """`initialize`: без `elicitation.form` адаптер прибирає питальний інструмент Claude (крок 0)."""
    return {'protocolVersion': 1, 'clientInfo': {'name': 'deai-canvas', 'version': version},
            'clientCapabilities': {'fs': {'readTextFile': False, 'writeTextFile': False}, 'terminal': False,
                                   'elicitation': {'form': {}}}}


def session_params(cwd, mcp_servers, system_prompt):
    """Спільні поля `session/new`, `session/load`. Особисті хуки дизайнера вимкнено (`disableAllHooks`): синк задачі агента робить
    канвас наприкінці ходу, а хук пайплайну синкає задачу на екрані. `settingSources` НЕ задаємо: скіли й плагіни лишаються."""
    return {'cwd': cwd, 'mcpServers': mcp_servers,
            'systemPrompt': {'mode': 'append', 'content': [{'type': 'text', 'text': system_prompt}]},
            '_meta': {'claudeCode': {'options': {'settings': {'disableAllHooks': True}}}}}


def classify_error(err, rate=None):
    """Помилка адаптера → `auth | limit | billing | protocol` (евристика за кодом і текстом; невідоме — `protocol`)."""
    msg = (getattr(err, 'message', '') or str(err)).lower()
    status = ((rate or {}).get('status') or '').lower()
    if any(w in msg for w in ('billing', 'credit', 'payment', 'subscription')):
        return 'billing'
    if status in ('rejected', 'exceeded') or any(w in msg for w in ('rate limit', 'usage limit', 'limit reached', 'quota')):
        return 'limit'
    if getattr(err, 'code', None) == -32000 or any(w in msg for w in ('auth', 'login', 'unauthorized', 'api key')):
        return 'auth'
    return 'protocol'


class Chat:
    def __init__(self, spec, deps, sink):
        self.spec, self.deps, self.sink = spec, deps, sink
        self.state = 'closed'
        self.options = []
        self.held = {}                        # налаштування, змінені під час ходу: застосуємо після нього
        self.rate = None
        self.last_active = time.monotonic()
        self._lock = threading.RLock()
        self._pending = {}                    # id запиту → {'type', 'inc', 'params', 'ask'}
        self._proc = self._client = None
        self._closing = False
        self._cancelled = False
        self._prompt_gate = threading.Lock()  # «промпт у каналі» і «Стоп» не обганяють одне одного: `session/cancel` лише після `session/prompt`
        self._prompt_sent = False
        self._turn = None
        self._applying = 0                    # скільки зміне налаштувань зараз летить: хід не стартує, поки вони не завершаться
        self._cv = threading.Condition(self._lock)

    # ---------- стан і події ----------

    def _emit(self, kind, payload=None):
        try:
            self.sink(kind, payload)
        except Exception:  # noqa: BLE001 — слухач подій не валить чат
            pass

    def _set_state(self, state):
        with self._lock:
            if self.state == state:
                return
            self.state = state
        self._emit('state', {'state': state})

    def is_own_image(self, path):
        """Файл зображення ЦЬОГО чату: `<корінь Claude>/<будь-який сегмент>/<id сесії ACP>/images/<файл>`. Слаг теки не обчислюємо."""
        return agent_policy.own_image(path, self.spec.acp_session, self.deps.image_root or agent_policy.claude_temp_root())

    def current(self, config_id):
        for o in self.options:
            if o.get('id') == config_id:
                return o.get('currentValue')
        return None

    # ---------- відкриття ----------

    def open(self):
        """Запустити адаптер і сесію (`session/new` чи `session/load`); налаштування чату — одразу після, до першого промпта."""
        with self._lock:
            if self.state not in ('closed', 'error'):
                return                        # другий `open` не запускає другий адаптер
            self._closing = False
            self.state = 'starting'           # у тому ж замку: два одночасні `open` не пройдуть обидва
        self._emit('state', {'state': 'starting'})
        loading = self.spec.acp_session is not None
        try:
            argv = self.deps.launch_argv()
            if not argv:
                self._fail('process', 'adapter not installed')
                return
            claude = self.deps.claude_path()
            # адаптер запускається node-ом, а той шукає `claude` і сам себе в PATH: каталоги node і `claude` ідуть першими
            extra = [os.path.dirname(argv[0])] + ([os.path.dirname(claude)] if claude else [])
            env = agent_proc.build_env(self.deps.environ if self.deps.environ is not None else os.environ, claude, extra)
            log = os.path.join(self.deps.home, 'logs', f'agent-{self.spec.chat_id}.log')
            self._proc = agent_proc.Proc(argv, env, self.spec.task_dir, log)
            self._client = acp.Client(self._proc.popen.stdin, self._proc.popen.stdout, self._on_note, self._on_request, self._on_close,
                                      name='agent-' + self.spec.chat_id).start()
            threading.Thread(target=self._watch_exit, args=(self._proc, self._client), name='agent-exit-' + self.spec.chat_id, daemon=True).start()
            self._client.request('initialize', init_params(self.deps.version), timeout=INIT_TIMEOUT_S)
            params = session_params(self.spec.task_dir, self.deps.mcp_servers(), self.deps.system_prompt())
            if loading:
                res = self._client.request('session/load', dict(params, sessionId=self.spec.acp_session), timeout=SESSION_TIMEOUT_S)
            else:
                res = self._client.request('session/new', params, timeout=SESSION_TIMEOUT_S)
                self.spec.acp_session = res['sessionId']
            self.options = (res or {}).get('configOptions') or []
            self._apply_stored()
        except acp.AcpError as e:
            self._fail('gone' if loading and e.code == -32002 else classify_error(e), str(e.message)[:200])
            return
        except (acp.AcpClosed, TimeoutError, OSError, KeyError):
            self._fail('process', 'adapter did not start')
            return
        except Exception as e:  # noqa: BLE001 — будь-яка інша збійна відповідь (`res` не словник, `mcp_servers` упав): адаптер не лишаємо висіти
            self._fail('process', type(e).__name__)
            return
        self.last_active = time.monotonic()
        self._set_state('idle')
        self._emit('config', {'options': self.options, 'held': dict(self.held)})

    @staticmethod
    def _watch_exit(proc, client):
        """Адаптер завершився — канал закрито, навіть коли фоновий нащадок тримає його stdout (тоді читач EOF не побачив би ніколи)."""
        proc.popen.wait()
        client.abort()

    def _fail(self, kind, text):
        self._stop_process()
        self._emit('error', {'kind': kind, 'text': text})
        self._set_state('error')

    def _apply_stored(self):
        wanted = {'model': self.spec.model, 'effort': self.spec.effort, 'fast': self.spec.fast, 'mode': self.spec.mode}
        for cid in CONFIG_ORDER:
            val = wanted[cid]
            if val is None or val == self.current(cid):
                continue
            try:
                self._set_now(cid, val)
            except (ValueError, acp.AcpError):
                continue                      # немає такого налаштування для цієї моделі (напр. `fast` у Haiku) — лишається значення адаптера
        # режим визначає, що агент зробить без питання: адаптерний `auto` замість нашого — не вихід, чат не стартує (`open` → помилка)
        if wanted['mode'] is not None and self.current('mode') != wanted['mode']:
            raise acp.AcpError(-32602, 'mode not applied')

    # ---------- налаштування ----------

    def _check_config(self, config_id, value):
        opt = next((o for o in self.options if o.get('id') == config_id), None)
        values = [v.get('value') for v in (opt or {}).get('options') or [] if isinstance(v, dict)]
        if opt is None or value not in values or (config_id == 'mode' and value not in agent_policy.MODE_VALUES):
            raise ValueError('bad-config')

    def _set_now(self, config_id, value):
        self._check_config(config_id, value)
        res = self._client.request('session/set_config_option',
                                   {'sessionId': self.spec.acp_session, 'configId': config_id, 'value': value}, timeout=CONFIG_TIMEOUT_S)
        if isinstance(res, dict) and isinstance(res.get('configOptions'), list):
            self.options = res['configOptions']            # відповідь — істина; луна `config_option_update` її не перекриває
        if config_id in CONFIG_ORDER:
            setattr(self.spec, config_id, self.current(config_id))
        self._emit('config', {'options': self.options, 'held': dict(self.held)})

    def set_config(self, config_id, value):
        """Змінити налаштування. Під час ходу — відкласти до його кінця (адаптер прийняв би одразу, але `mode` змінив би політику
        посеред ходу). → `{'held': bool}`. Хибне значення — `ValueError('bad-config')`."""
        self._check_config(config_id, value)
        with self._lock:
            if self.state in ('running', 'waiting'):
                self.held[config_id] = value
                held = True
            else:
                held = False
                self._applying += 1           # хід не стартує, поки зміна не відповіла (інакше `mode` змінився б посеред ходу)
        if held:
            self._emit('config', {'options': self.options, 'held': dict(self.held)})
        else:
            try:
                self._set_now(config_id, value)
            finally:
                with self._lock:
                    self._applying -= 1
                    self._cv.notify_all()
        return {'held': held}

    def _settle_idle(self):
        """Кінець ходу: відкладені налаштування застосовуються, і лише коли їх уже нема — чат стає вільним (обидва кроки під одним замком
        перевірки): зміна, що прийшла між ними, ніколи не губиться."""
        while True:
            with self._lock:
                held, self.held = self.held, {}
                if not held:
                    self.state = 'idle'
                    break
            for cid in CONFIG_ORDER:
                if cid in held:
                    try:
                        self._set_now(cid, held[cid])
                    except (ValueError, acp.AcpError, acp.AcpClosed):
                        pass
        self._emit('state', {'state': 'idle'})

    # ---------- вхідне від агента ----------

    def _on_note(self, method, params):
        if method != 'session/update':
            return                            # `auth/status_update` і `_auth/status_update` несуть пошту акаунта: відкидаємо
        u = params.get('update') if isinstance(params.get('update'), dict) else {}
        kind = u.get('sessionUpdate')
        if kind in (None, 'config_option_update', 'current_mode_update'):
            return                            # луна лише підказка (може запізнитись); істина — відповідь `set_config_option`
        if kind == 'usage_update':
            rl = (u.get('_meta') or {}).get('_claude/rateLimit') if isinstance(u.get('_meta'), dict) else None
            if isinstance(rl, dict):
                self.rate = rl
        self._emit('update', {'kind': kind, 'update': u})

    def _on_request(self, inc):
        if inc.method == 'session/request_permission':
            d = agent_policy.decide(inc.params, task_dir=self.spec.task_dir, own_image=self.is_own_image)
            if d['auto']:
                inc.respond({'outcome': {'outcome': 'selected', 'optionId': d['auto']}})
                return
            self._register(inc, 'permission', d['card'])
        elif inc.method == 'elicitation/create':
            try:
                ask = agent_policy.parse_ask(inc.params)
            except agent_policy.PolicyError:
                inc.error(-32602, 'not a form')
                return
            self._register(inc, 'ask', ask)
        else:
            inc.error(-32601, 'method not found')

    def _register(self, inc, typ, card):
        key = str(inc.id)
        with self._lock:
            self._pending[key] = {'type': typ, 'inc': inc, 'params': inc.params, 'ask': card if typ == 'ask' else None}
            was = self.state
        if was == 'running':
            self._set_state('waiting')
        self._emit(typ, dict(card, request=key))

    def pending(self):
        """Відкриті запити до дизайнера: `[{request, type, card}]` (для перезавантаженої вкладки)."""
        with self._lock:
            return [{'request': k, 'type': p['type']} for k, p in self._pending.items()]

    @staticmethod
    def _respond(inc, body):
        """Відповісти агентові; канал уже закрито (адаптер помер) — відповідати нікому, але картка все одно мусить закритись."""
        try:
            inc.respond(body)
        except acp.AcpClosed:
            pass

    def _done(self, key, typ, outcome):
        with self._lock:
            empty = not self._pending
            running = self.state == 'waiting'
        self._emit(typ + '.done', {'request': key, 'outcome': outcome})
        if empty and running:
            self._set_state('running')

    def answer_permission(self, key, kind):
        with self._lock:
            p = self._pending.get(key)
            if p is None or p['type'] != 'permission':
                raise KeyError(key)
            resp = agent_policy.selected(p['params'], kind)          # PolicyError — запит лишається відкритим
            del self._pending[key]
        self._respond(p['inc'], resp)
        self._done(key, 'permission', kind)

    def answer_question(self, key, action, answers=None):
        if action not in ('accept', 'decline', 'cancel'):
            raise agent_policy.PolicyError('bad-action')
        with self._lock:
            p = self._pending.get(key)
            if p is None or p['type'] != 'ask':
                raise KeyError(key)
            body = {'action': action}
            if action == 'accept':
                body['content'] = agent_policy.build_answer(p['ask'], answers or {})
            del self._pending[key]
        self._respond(p['inc'], body)
        self._done(key, 'ask', action)

    def _drop_pending(self):
        """Скасування: усі відкриті запити відповідаємо ПЕРШИМИ — дозволи відхиленням, питання `cancel`."""
        with self._lock:
            items, self._pending = list(self._pending.items()), {}
        for key, p in items:
            if p['type'] == 'permission':
                self._respond(p['inc'], agent_policy.reject_outcome(p['params']))
            else:
                self._respond(p['inc'], {'action': 'cancel'})
            self._emit(p['type'] + '.done', {'request': key, 'outcome': 'cancelled'})

    # ---------- хід ----------

    def run_turn(self, blocks, on_end=None):
        """Почати хід у фоні. `Busy`, коли чат не вільний. `on_end(stopReason)` — по завершенні (після `turn_end`)."""
        with self._lock:
            self._cv.wait_for(lambda: not self._applying, CONFIG_TIMEOUT_S + 5)
            if self.state != 'idle':
                raise Busy(self.state)
            self.state = 'running'
            self._cancelled = False
            self._prompt_sent = False
            self.rate = None                      # ліміт, побачений у попередньому ході, не належить помилці цього
        self._emit('state', {'state': 'running'})
        t = self._turn = threading.Thread(target=self._run, args=(blocks, on_end), name='agent-turn-' + self.spec.chat_id, daemon=True)
        t.start()
        return t

    def _snapshots(self, stop):
        while not stop.wait(self.deps.snapshot_s):
            try:
                self._proc.reaper.remember(self._proc.pid)
            except Exception:  # noqa: BLE001
                pass

    def _run(self, blocks, on_end):
        stop = threading.Event()
        threading.Thread(target=self._snapshots, args=(stop,), name='agent-snap', daemon=True).start()
        reason, err_kind = 'error', None
        client = self._client
        try:
            if client is None:
                raise acp.AcpClosed()
            if self.deps.before_prompt:
                self.deps.before_prompt()
            with self._prompt_gate:
                if self._cancelled:                   # «Стоп» прийшов, поки промпт ще не пішов: адаптер не кличемо, хід закінчується скасованим
                    waiter = None
                    reason = 'cancelled'
                else:
                    waiter = client.start_request('session/prompt', {'sessionId': self.spec.acp_session, 'prompt': blocks})
                    self._prompt_sent = True          # ПІСЛЯ запису: «Стоп», що бачить прапорець, знає, що промпт уже в каналі
            if waiter is not None:
                res = client.wait(waiter)
                reason = (res or {}).get('stopReason') or 'end_turn'
        except acp.AcpError as e:
            err_kind = classify_error(e, self.rate)
            self._emit('error', {'kind': err_kind, 'text': str(e.message)[:200]})
        except acp.AcpClosed:
            err_kind = 'process'
        finally:
            stop.set()
        with self._lock:
            crashed = client is None or client.closed or self._proc is None or not self._proc.alive()
        self._drop_pending()
        if crashed and not self._closing:
            self._emit('error', {'kind': 'process', 'text': 'adapter stopped'})
            self._stop_process()
            self._set_state('error')
        elif not self._closing:
            self.last_active = time.monotonic()
            self._settle_idle()
        self._emit('turn_end', {'stopReason': reason, 'error': err_kind, 'cancelled': self._cancelled})
        if on_end:
            try:
                on_end(reason)
            except Exception:  # noqa: BLE001
                pass

    def cancel(self):
        """Стоп: спершу відповісти на всі відкриті запити, тоді `session/cancel`. → чи було що скасовувати."""
        with self._lock:
            if self.state not in ('running', 'waiting'):
                return False
            self._cancelled = True
        self._drop_pending()
        client = self._client
        with self._prompt_gate:
            self._cancelled = True
            on_the_wire = self._prompt_sent
        if client is not None and on_the_wire:        # промпт ще не пішов — `_run` побачить прапорець і не відправить його взагалі
            try:
                client.notify('session/cancel', {'sessionId': self.spec.acp_session})
            except acp.AcpClosed:
                pass
        return True

    def delete_session(self):
        """`session/delete`: транскрипт Claude Code зникає назавжди. Чат мусить бути живий. → чи вдалося."""
        try:
            self._client.request('session/delete', {'sessionId': self.spec.acp_session}, timeout=CONFIG_TIMEOUT_S)
            return True
        except (acp.AcpError, acp.AcpClosed, TimeoutError, AttributeError):
            return False

    # ---------- закриття ----------

    def _on_close(self):
        """Агент завершився сам (не наша зупинка): чат у помилці; хід, що йшов, побачить `AcpClosed` і закінчить себе сам."""
        if self._closing:
            return
        with self._lock:
            if self.state == 'starting':
                return                        # `open` сама бачить обрив запиту й звітує
            turning = self.state in ('running', 'waiting')
        self._drop_pending()
        if not turning:
            self._emit('error', {'kind': 'process', 'text': 'adapter stopped'})
            self._stop_process()
            self._set_state('error')

    def _stop_process(self):
        c, p = self._client, self._proc
        self._client = self._proc = None
        if c is not None:
            c.close()
        if p is not None:
            p.stop(self.deps.grace_s)

    def close(self, reason='closed'):
        """Зупинити чат: відповісти на запити, закрити stdin, групу SIGTERM/SIGKILL, прибрати фонові оболонки."""
        with self._lock:
            self._closing = True
        self._drop_pending()
        self._stop_process()
        self._set_state('closed')
        self._emit('closed', {'reason': reason})
```

- [ ] **Step 4: Run it green**

Run:

```bash
ptest tests.test_agent_runner
```

Expected: `Ran 46 tests` … `OK` (a few seconds).

- [ ] **Step 5: Mutation proof (the session/new + initialize parameter test (coordinator update))**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" hooks-not-disabled setting-sources-sent no-elicitation-cap
```

Expected: every line starts with `killed`:

```text
killed      hooks-not-disabled
killed      setting-sources-sent
killed      no-elicitation-cap
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Mutation proof (config order and truth, cancel order, held changes, no bypass)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" runner-mode-not-last runner-trusts-config-echo runner-cancel-skips-drop-pending runner-held-never-applied runner-bypass-allowed
```

Expected: every line starts with `killed`:

```text
killed      runner-mode-not-last
killed      runner-trusts-config-echo
killed      runner-cancel-skips-drop-pending
killed      runner-held-never-applied
killed      runner-bypass-allowed
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 7: Mutation proof (a chat never runs in the adapter default mode; open never leaks an adapter; one adapter per chat)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" apply-mode-failure-ignored open-unlisted-exception-not-caught open-no-argv-check open-reentrancy
```

Expected: every line starts with `killed`:

```text
killed      apply-mode-failure-ignored
killed      open-unlisted-exception-not-caught
killed      open-no-argv-check
killed      open-reentrancy
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 8: Mutation proof (a dead channel never orphans a card; our own stop is not a crash)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" respond-closed-not-swallowed cancel-no-client-guard onclose-ignores-closing no-back-to-running
```

Expected: every line starts with `killed`:

```text
killed      respond-closed-not-swallowed
killed      cancel-no-client-guard
killed      onclose-ignores-closing
killed      no-back-to-running
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 9: Mutation proof (auto-allow wiring, PATH, snapshots of descendants, adapter exit with a held pipe)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" runner-auto-reads-everything runner-path-not-extended runner-no-snapshots runner-no-exit-watch acp-abort-silent
```

Expected: every line starts with `killed`:

```text
killed      runner-auto-reads-everything
killed      runner-path-not-extended
killed      runner-no-snapshots
killed      runner-no-exit-watch
killed      acp-abort-silent
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 10: Mutation proof (limit classification, account notifications dropped, held changes never lost, no config change mid-turn)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" rate-not-kept rate-not-reset auth-status-not-dropped held-single-pass config-vs-turn-race
```

Expected: every line starts with `killed`:

```text
killed      rate-not-kept
killed      rate-not-reset
killed      auth-status-not-dropped
killed      held-single-pass
killed      config-vs-turn-race
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 11: Commit**

```bash
git add -- app/agent_runner.py tests/test_agent_runner.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): chat runner over ACP" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_runner.py tests/test_agent_runner.py
```


### Task 7: Runtime check and adapter install (`app/agent_runtime.py`)

> **Dedicated reviewer: yes** (runs npm and the login shell). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

Answers «can this machine run agent mode?»: node ≥ 22 (found the way `serve._node_bin` does, passed in as `find_node`), the pinned adapter installed under `<DEAI_HOME>/agents/claude-acp/<version>/` (with a `.lock.sha256` mark: a changed lockfile for the same version means «needs update») with `npm ci --omit=optional --ignore-scripts --no-audit --no-fund` from the repo lockfile, the user's own `claude` (PATH, usual locations, then a login shell), and `claude auth status` (both probes run in the same clean environment as the adapter, so a stray `ANTHROPIC_API_KEY` can never turn the row green). A failed npm run reports one line without npm's «complete log» path. Nothing slow runs twice a minute (60 s cache). Only the account state is kept: never an email. The test seam `DEAI_AGENT_ADAPTER_CMD` (a JSON argv) replaces node plus adapter and is honoured ONLY when `isolation.isolated()` is true.

**Files:**
- Create: `app/agent_runtime.py`
- Test: `tests/test_agent_runtime.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_agent_runtime.py`:

```python
"""Середовище режиму агента (`app/agent_runtime.py`): node, `claude`, вхід, адаптер і його встановлення — без мережі й без справжніх програм."""
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_runtime as rt  # noqa: E402

PKG = rt.PACKAGE


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text if isinstance(text, str) else json.dumps(text))


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.home, self.repo = os.path.join(self.tmp, 'home'), os.path.join(self.tmp, 'repo')
        write(os.path.join(self.repo, rt.PIN_DIR, 'package.json'), {'dependencies': {PKG: '1.2.3'}})
        write(os.path.join(self.repo, rt.PIN_DIR, 'package-lock.json'), {'lockfileVersion': 3})
        self.calls = []
        self.node = '/n/node'
        self.node_ver = 'v22.14.0'
        self.auth = (0, json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'ACCOUNT-MARKER', 'orgName': 'Org'}), '')

    def fake_run(self, argv, timeout, env=None, cwd=None):
        self.calls.append((argv, env, cwd))
        if argv[1:] == ['--version'] and argv[0] == self.node:
            return 0, self.node_ver + '\n', ''
        if argv[1:] == ['--version']:
            return 0, '2.1.336 (Claude Code)\n', ''
        if argv[1:] == ['auth', 'status']:
            return self.auth
        if argv[0].endswith('npm'):
            self.install_hook(argv, cwd)
            return self.npm_result
        return None, '', ''

    npm_result = (0, '', '')

    def install_hook(self, argv, cwd):
        d = os.path.join(cwd, 'node_modules', *PKG.split('/'))
        write(os.path.join(d, 'package.json'), {'bin': {'claude-agent-acp': 'dist/index.js'}})
        write(os.path.join(d, 'dist', 'index.js'), '// adapter')

    def runtime(self, **kw):
        args = dict(home=self.home, repo_root=self.repo, find_node=lambda n: {'node': self.node, 'npm': '/n/npm'}.get(n), run=self.fake_run,
                    environ={'PATH': '/usr/bin', 'ANTHROPIC_API_KEY': 'k', 'HOME': self.tmp}, which=lambda n: '/c/claude', claude_candidates=(), login_shell_cmd=lambda n: '', spawn=lambda fn: fn())
        args.update(kw)
        return rt.Runtime(**args)

    def install_adapter(self, ver='1.2.3'):
        d = os.path.join(self.home, 'agents', 'claude-acp', ver, 'node_modules', *PKG.split('/'))
        write(os.path.join(d, 'package.json'), {'bin': 'x.js'})
        write(os.path.join(d, 'x.js'), '//')
        write(os.path.join(self.home, 'agents', 'claude-acp', ver, rt.LOCK_MARK), rt.lock_hash(self.repo) or '')


class Pieces(unittest.TestCase):
    def test_node_major(self):
        self.assertEqual(rt.node_major('v22.14.0\n'), (22, '22.14.0'))
        self.assertEqual(rt.node_major('garbage'), (None, None))

    def test_parse_auth_reads_only_two_fields(self):
        self.assertEqual(rt.parse_auth(json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'ACCOUNT-MARKER-2'})), {'state': 'logged-in', 'method': 'claude.ai'})
        self.assertEqual(rt.parse_auth('{"loggedIn": false}'), {'state': 'logged-out', 'method': None})
        self.assertEqual(rt.parse_auth('nope')['state'], 'unknown')
        self.assertEqual(rt.parse_auth('{"loggedIn": "yes"}')['state'], 'unknown')

    def test_pin_requires_an_exact_version(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        for spec, want in (('1.2.3', '1.2.3'), ('^1.2.3', None), ('~1.2.3', None), ('latest', None), ('1.2', None)):
            write(os.path.join(tmp, rt.PIN_DIR, 'package.json'), {'dependencies': {PKG: spec}})
            self.assertEqual(rt.pin(tmp)[1], want, spec)
        self.assertEqual(rt.pin('/nonexistent')[1], None)

    def test_entry_must_stay_inside_the_package(self):
        tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, tmp, True)
        pkg = os.path.join(tmp, 'pkg')
        write(os.path.join(pkg, 'package.json'), {'bin': 'dist/ok.js'})
        write(os.path.join(pkg, 'dist', 'ok.js'), '//')
        write(os.path.join(tmp, 'evil.js'), '//')                       # справжній файл ПОЗА пакетом: відмова мусить бути від перевірки меж, не від «файла нема»
        write(os.path.join(tmp, 'pkg2', 'x.js'), '//')                  # сусід зі спільним префіксом імені
        self.assertEqual(rt.entry_of(pkg), os.path.realpath(os.path.join(pkg, 'dist', 'ok.js')))
        for bin_ in ('../evil.js', {'claude-agent-acp': '../evil.js'}, '../pkg2/x.js', {'a': '../pkg2/x.js'}, '/etc/hosts'):
            write(os.path.join(pkg, 'package.json'), {'bin': bin_})
            self.assertIsNone(rt.entry_of(pkg), bin_)
        write(os.path.join(pkg, 'package.json'), {'bin': {'claude-agent-acp': 'dist/ok.js'}})
        self.assertTrue(rt.entry_of(pkg))

    def test_npm_reason_drops_the_complete_log_line_with_its_local_path(self):
        err = 'npm ERR! code ENOTFOUND\nnpm ERR! network request failed\nnpm error A complete log of this run can be found in: /x/y/_logs/1.log\n'
        self.assertEqual(rt.npm_reason(err), 'npm ERR! network request failed')
        self.assertEqual(rt.npm_reason('npm error A complete log of this run can be found in: /x'), 'npm did not run')
        self.assertEqual(rt.npm_reason('', 'out line'), 'out line')
        self.assertEqual(len(rt.npm_reason('x' * 500)), 200)


class Snapshot(Base):
    def test_ready_and_no_account_data_in_the_answer(self):
        self.install_adapter()
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready']), ('ready', True))
        self.assertEqual(snap['auth'], {'state': 'logged-in', 'method': 'claude.ai'})
        self.assertEqual(snap['claude']['version'], '2.1.336')
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(snap))
        self.assertNotIn('Org', json.dumps(snap))

    def test_the_login_probe_runs_in_the_clean_env(self):
        self.install_adapter()
        self.runtime().snapshot()
        probes = [c for c in self.calls if c[0][0] == '/c/claude']
        self.assertEqual(len(probes), 2)
        for argv, env, _cwd in probes:
            self.assertIsNotNone(env, argv)
            self.assertFalse([k for k in env if k.startswith('ANTHROPIC_')], argv)
            self.assertEqual(env['HOME'], self.tmp)

    def test_states_in_priority_order(self):
        self.install_adapter()
        cases = []
        self.node_ver = 'v20.1.0'
        cases.append(('old-node', self.runtime().snapshot(fresh=True)))
        self.node_ver = 'v22.0.0'
        cases.append(('no-node', self.runtime(find_node=lambda n: None).snapshot(fresh=True)))
        cases.append(('no-claude', self.runtime(which=lambda n: None).snapshot(fresh=True)))
        self.auth = (1, json.dumps({'loggedIn': False}), '')
        cases.append(('not-logged-in', self.runtime().snapshot(fresh=True)))
        for want, snap in cases:
            self.assertEqual(snap['state'], want)
            self.assertFalse(snap['ready'])

    def test_adapter_states(self):
        r = self.runtime()
        self.assertEqual(r.snapshot()['state'], 'not-installed')
        self.install_adapter('1.0.0')
        self.assertEqual(r.snapshot()['state'], 'needs-update')
        self.install_adapter('1.2.3')
        self.assertEqual(r.snapshot()['state'], 'ready')

    def test_a_changed_lockfile_means_needs_update_even_for_the_same_version(self):
        self.install_adapter('1.2.3')
        r = self.runtime()
        self.assertEqual(r.snapshot()['adapter']['state'], 'ready')
        write(os.path.join(self.repo, rt.PIN_DIR, 'package-lock.json'), {'lockfileVersion': 3, 'packages': {'x': 1}})
        self.assertEqual(r.snapshot()['adapter']['state'], 'needs-update')
        os.remove(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3', rt.LOCK_MARK))
        write(os.path.join(self.repo, rt.PIN_DIR, 'package-lock.json'), {'lockfileVersion': 3})
        self.assertEqual(r.snapshot()['adapter']['state'], 'needs-update', 'без отпечатка lock невідомо, з чим поставлено')
        r.install()
        self.assertEqual(r.snapshot()['adapter']['state'], 'ready')
        self.assertEqual(open(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3', rt.LOCK_MARK)).read(), rt.lock_hash(self.repo))

    def test_probe_is_cached_for_a_minute(self):
        t = [0]
        r = self.runtime(clock=lambda: t[0])
        r.snapshot()
        n = len(self.calls)
        t[0] = 30
        r.snapshot()
        self.assertEqual(len(self.calls), n)
        t[0] = 61
        r.snapshot()
        self.assertGreater(len(self.calls), n)
        r.snapshot(fresh=True)

    def test_test_seam_only_in_isolated_runs(self):
        env = {rt.TEST_CMD_ENV: json.dumps(['python3', 'fake.py'])}
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            r = self.runtime(environ=env)
            self.assertEqual(r.launch_argv(), ['python3', 'fake.py'])
            self.assertTrue(r.snapshot()['ready'])
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '', 'DC_TASKS_FILE': ''}):
            r = self.runtime(environ=env)
            self.assertNotEqual(r.launch_argv(), ['python3', 'fake.py'])
            self.assertFalse(r.snapshot()['ready'])


class Install(Base):
    def test_install_uses_a_pinned_lockfile_and_safe_flags(self):
        r = self.runtime()
        self.assertEqual(r.install(), 'started')
        argv, env, cwd = next(c for c in self.calls if c[0][0].endswith('npm'))
        self.assertEqual(argv[1:6], ['ci', '--omit=optional', '--ignore-scripts', '--no-audit', '--no-fund'])
        self.assertEqual(argv[6], '--cache')
        self.assertTrue(argv[7].startswith(self.home))
        self.assertNotIn('ANTHROPIC_API_KEY', env)
        self.assertTrue(env['PATH'].startswith('/n'))
        self.assertTrue(cwd.startswith(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3')))
        self.assertTrue(os.path.isfile(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3', 'package-lock.json')))
        self.assertEqual(r.snapshot()['adapter']['state'], 'ready')
        self.assertFalse(os.path.exists(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3.installing')))
        self.assertTrue(r.launch_argv()[1].endswith(os.path.join('dist', 'index.js')))

    def test_failure_is_one_line_and_leaves_nothing_half_installed(self):
        self.npm_result = (1, '', 'npm ERR! code ENOTFOUND\nnpm ERR! network request failed\nnpm error A complete log of this run can be found in: /x/_logs/1.log\n')
        r = self.runtime()
        r.install()
        snap = r.snapshot()
        self.assertEqual((snap['state'], snap['adapter']['error']), ('error', 'npm ERR! network request failed'))
        self.assertFalse(os.path.exists(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3')))
        self.assertFalse(os.path.exists(os.path.join(self.home, 'agents', 'claude-acp', '1.2.3.installing')))
        self.npm_result = (0, '', '')
        r.install()                                               # «Повторити»
        self.assertEqual(r.snapshot()['state'], 'ready')

    def test_missing_entry_after_a_clean_exit_is_a_failure(self):
        self.install_hook = lambda argv, cwd: None
        r = self.runtime()
        r.install()
        self.assertEqual(r.snapshot()['adapter']['error'], 'adapter-missing')

    def test_running_job_is_not_started_twice_and_shows_installing(self):
        held = []
        r = self.runtime(spawn=held.append)
        self.assertEqual(r.install(), 'started')
        self.assertEqual(r.install(), 'running')
        self.assertEqual(r.snapshot()['state'], 'installing')
        self.assertEqual(len(held), 1)

    def test_no_node_or_unpinned_refuses(self):
        self.assertEqual(self.runtime(find_node=lambda n: None).install(), 'no-node')
        write(os.path.join(self.repo, rt.PIN_DIR, 'package.json'), {'dependencies': {PKG: '^1.0.0'}})
        self.assertEqual(self.runtime().install(), 'no-pin')


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_agent_runtime
```

Expected: `ModuleNotFoundError: No module named 'agent_runtime'`.

- [ ] **Step 3: Implement the runtime**

Create `app/agent_runtime.py`:

```python
"""Середовище режиму агента (спека A1): node ≥ 22, адаптер ACP у `<DEAI_HOME>/agents/`, `claude`, вхід. stdlib.

Нічого не ставиться глобально й без кліку дизайнера. З відповіді `claude auth status` читаються ЛИШЕ `loggedIn` і `authMethod`:
пошта й організація звідти не показуються, не логуються й не зберігаються. Вхід Deai не робить і токенів не читає.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import threading
import time

import agent_proc
import isolation

NODE_MIN = 22
CACHE_S = 60
PACKAGE = '@agentclientprotocol/claude-agent-acp'
PIN_DIR = os.path.join('app', 'agent-runtime', 'claude')
CLAUDE_CANDIDATES = ('~/.local/bin/claude', '~/.claude/local/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude')
LOCK_MARK = '.lock.sha256'      # хеш package-lock.json, з яким адаптер поставлено: інший lock у репозиторії — адаптер застарів
NPM_NOISE = re.compile(r'complete log', re.I)
NPM_ARGS = ('ci', '--omit=optional', '--ignore-scripts', '--no-audit', '--no-fund')
VERSION_RE = re.compile(r'^\d+\.\d+\.\d+$')
#: Шов тестів: JSON-список argv замість node+адаптера. Чинний ЛИШЕ в ізольованому прогоні (`isolation.isolated()`).
TEST_CMD_ENV = 'DEAI_AGENT_ADAPTER_CMD'


def run(argv, timeout, env=None, cwd=None):
    """`(код, stdout, stderr)`; не запустилось чи тайм-аут — `(None, '', '')`."""
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, env=env, cwd=cwd)
        return r.returncode, r.stdout, r.stderr
    except (OSError, subprocess.SubprocessError):
        return None, '', ''


def pin(repo_root):
    """`(імʼя, точна версія)` адаптера з `app/agent-runtime/claude/package.json`; не прочитати чи не точна версія — `(PACKAGE, None)`."""
    try:
        with open(os.path.join(repo_root, PIN_DIR, 'package.json'), encoding='utf-8') as f:
            v = json.load(f)['dependencies'][PACKAGE]
    except (OSError, ValueError, KeyError, TypeError):
        return PACKAGE, None
    return PACKAGE, v if isinstance(v, str) and VERSION_RE.match(v) else None


def lock_hash(repo_root):
    """sha256 закріпленого `package-lock.json` або `None`."""
    try:
        with open(os.path.join(repo_root, PIN_DIR, 'package-lock.json'), 'rb') as f:
            return hashlib.sha256(f.read()).hexdigest()
    except OSError:
        return None


def npm_reason(err, out=''):
    """Один рядок причини невдалого npm: без рядка «A complete log of this run…» (там локальний шлях)."""
    lines = [x.strip() for x in (err or out or '').splitlines() if x.strip() and not NPM_NOISE.search(x)]
    return (lines[-1] if lines else 'npm did not run')[:200]


def node_major(text):
    m = re.match(r'v?(\d+)\.(\d+)\.(\d+)', (text or '').strip())
    return (int(m.group(1)), '.'.join(m.groups())) if m else (None, None)


def entry_of(pkg_dir):
    """Абсолютний шлях до виконуваного файла адаптера за полем `bin` його package.json; нема — `None`."""
    try:
        with open(os.path.join(pkg_dir, 'package.json'), encoding='utf-8') as f:
            meta = json.load(f)
    except (OSError, ValueError):
        return None
    b = meta.get('bin')
    rel = b if isinstance(b, str) else next(iter(b.values()), None) if isinstance(b, dict) and b else None
    if not isinstance(rel, str):
        return None
    path = os.path.realpath(os.path.join(pkg_dir, rel))
    return path if path.startswith(os.path.realpath(pkg_dir) + os.sep) and os.path.isfile(path) else None


def parse_auth(out):
    """`{'state': 'logged-in'|'logged-out'|'unknown', 'method': str|None}` лише з `loggedIn` і `authMethod`."""
    try:
        d = json.loads(out)
    except (ValueError, TypeError):
        return {'state': 'unknown', 'method': None}
    if not isinstance(d, dict) or not isinstance(d.get('loggedIn'), bool):
        return {'state': 'unknown', 'method': None}
    m = d.get('authMethod')
    return {'state': 'logged-in' if d['loggedIn'] else 'logged-out', 'method': m if isinstance(m, str) and len(m) <= 40 else None}


class Runtime:
    def __init__(self, *, home, repo_root, find_node, run=run, environ=None, which=shutil.which, login_shell_cmd=None, claude_candidates=CLAUDE_CANDIDATES, clock=time.monotonic,
                 spawn=None):
        self.home, self.repo_root, self._find_node, self._run = home, repo_root, find_node, run
        self._environ = environ if environ is not None else os.environ
        self._which = which
        self._login = login_shell_cmd or self._login_shell
        self._candidates = claude_candidates
        self._clock = clock
        self._spawn = spawn or (lambda fn: threading.Thread(target=fn, name='agent-install', daemon=True).start())
        self._cache = None
        self._lock = threading.Lock()
        self.job = {'state': 'idle', 'error': None}

    # ---------- знахідки ----------

    def _login_shell(self, name):
        """Крайній засіб, як у `serve._node_bin`: login+interactive zsh читає ~/.zshrc, де живуть nvm/volta (15 с)."""
        lines = [x.strip() for x in self._run(['zsh', '-lic', f'command -v {name}'], 15)[1].splitlines() if x.strip()]
        return lines[-1] if lines else ''

    def test_cmd(self):
        """Шов тестів: argv із `DEAI_AGENT_ADAPTER_CMD`, лише в ізольованому прогоні (інакше змінна ігнорується)."""
        raw = self._environ.get(TEST_CMD_ENV)
        if not raw or not isolation.isolated():
            return None
        try:
            argv = json.loads(raw)
        except ValueError:
            return None
        return argv if isinstance(argv, list) and argv and all(isinstance(x, str) for x in argv) else None

    def find_claude(self):
        p = self._which('claude')
        if p:
            return p
        for c in self._candidates:
            c = os.path.expanduser(c)
            if os.path.isfile(c) and os.access(c, os.X_OK):
                return c
        p = self._login('claude')
        return p if p and os.path.isabs(p) and os.access(p, os.X_OK) else None

    def adapter_root(self, version):
        return os.path.join(self.home, 'agents', 'claude-acp', version)

    def adapter_entry(self, version):
        return entry_of(os.path.join(self.adapter_root(version), 'node_modules', *PACKAGE.split('/')))

    def launch_argv(self):
        """Команда запуску адаптера: `node <entry>`; у тестах — шов. `None`, коли нема чого запускати."""
        t = self.test_cmd()
        if t:
            return t
        _name, ver = pin(self.repo_root)
        node, entry = self._find_node('node'), ver and self.adapter_entry(ver)
        return [node, entry] if node and entry else None

    def claude_path(self):
        return None if self.test_cmd() else self.find_claude()

    # ---------- стан ----------

    def _adapter(self):
        _n, ver = pin(self.repo_root)
        if self.job['state'] == 'running':
            return {'state': 'installing', 'version': ver, 'error': None}
        if ver and self.adapter_entry(ver):
            want = lock_hash(self.repo_root)
            have = self._read_mark(ver)
            if want is None or have == want:
                return {'state': 'ready', 'version': ver, 'error': None}
            return {'state': 'needs-update', 'version': ver, 'error': None}      # lock у репозиторії змінився за тієї ж версії адаптера
        if self.job['state'] == 'failed':
            return {'state': 'error', 'version': ver, 'error': self.job['error']}
        base = os.path.join(self.home, 'agents', 'claude-acp')
        older = [d for d in (os.listdir(base) if os.path.isdir(base) else []) if VERSION_RE.match(d) and d != ver and self.adapter_entry(d)]
        return {'state': 'needs-update' if older else 'not-installed', 'version': ver, 'error': None}

    def _read_mark(self, ver):
        try:
            with open(os.path.join(self.adapter_root(ver), LOCK_MARK), encoding='utf-8') as f:
                return f.read().strip()
        except OSError:
            return None

    def _probe(self):
        node = self._find_node('node')
        if not node:
            nd = {'state': 'none', 'version': None}
        else:
            major, ver = node_major(self._run([node, '--version'], 10)[1])
            nd = {'state': 'ok' if major is not None and major >= NODE_MIN else 'old', 'version': ver}
        claude = self.find_claude()
        cl, au = {'found': False, 'path': None, 'version': None}, {'state': 'unknown', 'method': None}
        if claude:
            clean = agent_proc.build_env(self._environ, None)      # той самий чистий конверт, що в адаптера: ключ API з оточення не «залогінює» рядок
            cl = {'found': True, 'path': claude, 'version': (self._run([claude, '--version'], 10, env=clean)[1].strip().split() or [None])[0]}
            rc, out, _e = self._run([claude, 'auth', 'status'], 10, env=clean)
            au = parse_auth(out)
            if au['state'] == 'unknown' and rc not in (None, 0) and not out.strip():
                au = {'state': 'logged-out', 'method': None} if rc == 1 else au
        return nd, cl, au

    def snapshot(self, fresh=False):
        """`GET /api/agent/runtime`: `{state, node, adapter, claude, auth, ready}`. Повільні перевірки (node, claude, вхід) кешуються на 60 с."""
        if self.test_cmd():
            return {'state': 'ready', 'ready': True, 'node': {'state': 'ok', 'version': 'test'}, 'adapter': {'state': 'ready', 'version': 'test', 'error': None},
                    'claude': {'found': True, 'path': None, 'version': 'test'}, 'auth': {'state': 'logged-in', 'method': None}}
        with self._lock:
            hit = self._cache
            if fresh or hit is None or self._clock() - hit[0] > CACHE_S:
                hit = self._cache = (self._clock(), self._probe())
        node, claude, auth = hit[1]
        adapter = self._adapter()
        if node['state'] == 'none':
            state = 'no-node'
        elif node['state'] == 'old':
            state = 'old-node'
        elif adapter['state'] != 'ready':
            state = adapter['state']
        elif not claude['found']:
            state = 'no-claude'
        elif auth['state'] == 'logged-out':
            state = 'not-logged-in'
        else:
            state = 'ready'
        return {'state': state, 'ready': state == 'ready', 'node': node, 'adapter': adapter, 'claude': claude, 'auth': auth}

    # ---------- встановлення ----------

    def install(self):
        """Встановити (чи оновити) закріплений адаптер за клацанням дизайнера. → `'started' | 'running' | 'no-pin' | 'no-node'`."""
        _n, ver = pin(self.repo_root)
        if ver is None:
            return 'no-pin'
        node = self._find_node('node')
        npm = self._find_node('npm')
        if not node or not npm:
            return 'no-node'
        with self._lock:
            if self.job['state'] == 'running':
                return 'running'
            self.job = {'state': 'running', 'error': None}
        self._spawn(lambda: self._install(ver, node, npm))
        return 'started'

    def _install(self, ver, node, npm):
        src = os.path.join(self.repo_root, PIN_DIR)
        final, stage = self.adapter_root(ver), self.adapter_root(ver) + '.installing'
        err = None
        try:
            shutil.rmtree(stage, ignore_errors=True)
            os.makedirs(stage, mode=0o700)
            for name in ('package.json', 'package-lock.json'):
                shutil.copy2(os.path.join(src, name), os.path.join(stage, name))
            env = agent_proc.build_env(self._environ, None)
            env['PATH'] = os.path.dirname(node) + os.pathsep + env.get('PATH', '')
            cache = os.path.join(self.home, 'cache', 'npm')
            os.makedirs(cache, exist_ok=True)
            rc, out, e = self._run([npm, *NPM_ARGS, '--cache', cache], 600, env=env, cwd=stage)
            self._log(out, e)
            if rc != 0:
                err = npm_reason(e, out)
            elif not entry_of(os.path.join(stage, 'node_modules', *PACKAGE.split('/'))):
                err = 'adapter-missing'
            else:
                with open(os.path.join(stage, LOCK_MARK), 'w', encoding='utf-8') as f:
                    f.write(lock_hash(self.repo_root) or '')
                shutil.rmtree(final, ignore_errors=True)
                os.replace(stage, final)
        except (OSError, shutil.Error) as ex:
            err = f'{type(ex).__name__}'
        finally:
            if err:
                shutil.rmtree(stage, ignore_errors=True)
            with self._lock:
                self.job = {'state': 'failed' if err else 'idle', 'error': err}
                self._cache = None

    def _log(self, out, err):
        path = os.path.join(self.home, 'logs', 'agent-install.log')
        try:
            agent_proc.RotatingLog(path).write(((out or '') + (err or '')).encode('utf-8', 'replace'))
        except OSError:
            pass
```

- [ ] **Step 4: Run it green**

Run:

```bash
ptest tests.test_agent_runtime
```

Expected: `Ran 17 tests` … `OK`.

- [ ] **Step 5: Mutation proof (node floor, hardened npm argv, cache, seam gate, clean probe env, entry bounds, npm reason, lock mark)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" runtime-accepts-node-20 npm-runs-install-scripts npm-installs-optional runtime-cache-forever test-seam-ignores-isolation probe-version-inherits-env probe-auth-inherits-env entry-escape entry-prefix-without-sep npm-reason-keeps-log-line lock-mark-ignored
```

Expected: every line starts with `killed`:

```text
killed      runtime-accepts-node-20
killed      npm-runs-install-scripts
killed      npm-installs-optional
killed      runtime-cache-forever
killed      test-seam-ignores-isolation
killed      probe-version-inherits-env
killed      probe-auth-inherits-env
killed      entry-escape
killed      entry-prefix-without-sep
killed      npm-reason-keeps-log-line
killed      lock-mark-ignored
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/agent_runtime.py tests/test_agent_runtime.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): runtime check and adapter install" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_runtime.py tests/test_agent_runtime.py
```


### Task 8: Pinned adapter package and lockfile

The adapter is the only npm dependency of agent mode and it is NOT a dependency of the app: it has its own directory. Generating the lockfile needs the network, so it is a manual step done by the controller, not by an implementer agent.

**Files:**
- Create: `app/agent-runtime/claude/package.json`
- Create (manual, networked): `app/agent-runtime/claude/package-lock.json`
- Test: `tests/test_agent_adapter_pin.py`

- [ ] **Step 1: Write the failing test**

Create `tests/test_agent_adapter_pin.py` (exact version, private package with one dependency, and a lock check that requires a sha512 integrity and an `https://registry.npmjs.org/` source for EVERY package):

```python
"""Закріплений адаптер ACP (`app/agent-runtime/claude/`): точна версія в package.json, lock із хешами всіх пакетів, жодних діапазонів."""
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_runtime  # noqa: E402

PKG_DIR = os.path.join(ROOT, 'app', 'agent-runtime', 'claude')
PACKAGE = agent_runtime.PACKAGE


def read_json(name):
    with open(os.path.join(PKG_DIR, name), encoding='utf-8') as f:
        return json.load(f)


def lock_problems(lock, package, version):
    """Список вад lock-файла: версія корня, хеш і джерело кожного пакета (порожній список — усе гаразд)."""
    bad = []
    pk = lock.get('packages') if isinstance(lock, dict) else None
    if not isinstance(pk, dict) or lock.get('lockfileVersion') not in (2, 3):
        return ['lockfileVersion/packages']
    root = pk.get('node_modules/' + package)
    if not isinstance(root, dict) or root.get('version') != version:
        bad.append('root version')
    for path, meta in pk.items():
        if path == '':
            continue
        if not str(meta.get('integrity', '')).startswith('sha512-'):
            bad.append(f'{path}: integrity')
        if not str(meta.get('resolved', '')).startswith('https://registry.npmjs.org/'):
            bad.append(f'{path}: resolved')
    return bad


class Pin(unittest.TestCase):
    def test_package_json_pins_an_exact_version(self):
        name, ver = agent_runtime.pin(ROOT)
        self.assertEqual(name, PACKAGE)
        self.assertRegex(ver or '', r'^\d+\.\d+\.\d+$', 'точна версія, без ^ ~ * і діапазонів')

    def test_package_json_is_private_and_has_only_the_adapter(self):
        d = read_json('package.json')
        self.assertIs(d.get('private'), True)
        self.assertEqual(list(d['dependencies']), [PACKAGE])

    def test_lock_matches_the_pin_and_hashes_everything(self):
        _, ver = agent_runtime.pin(ROOT)
        self.assertEqual(lock_problems(read_json('package-lock.json'), PACKAGE, ver), [])


class LockCheck(unittest.TestCase):
    GOOD = {'lockfileVersion': 3, 'packages': {'': {}, 'node_modules/p': {'version': '1.2.3', 'integrity': 'sha512-x', 'resolved': 'https://registry.npmjs.org/p/-/p-1.2.3.tgz'}}}

    def test_good_lock_has_no_problems(self):
        self.assertEqual(lock_problems(self.GOOD, 'p', '1.2.3'), [])

    def test_wrong_root_version(self):
        self.assertIn('root version', lock_problems(self.GOOD, 'p', '1.2.4'))

    def test_missing_integrity_and_foreign_registry(self):
        bad = json.loads(json.dumps(self.GOOD))
        bad['packages']['node_modules/q'] = {'version': '1.0.0', 'resolved': 'https://evil.example/q.tgz'}
        out = lock_problems(bad, 'p', '1.2.3')
        self.assertIn('node_modules/q: integrity', out)
        self.assertIn('node_modules/q: resolved', out)

    def test_not_a_lock(self):
        self.assertEqual(lock_problems([], 'p', '1'), ['lockfileVersion/packages'])


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
ptest tests.test_agent_adapter_pin
```

Expected: `FAILED`: `test_package_json_pins_an_exact_version` and the other two `Pin` tests fail (no `package.json`); the four `LockCheck` tests pass.

- [ ] **Step 3: Create the package manifest**

Create `app/agent-runtime/claude/package.json`:

```json
{
  "name": "deai-agent-runtime-claude",
  "private": true,
  "version": "0.0.0",
  "description": "Pinned ACP adapter that lets Deai Canvas drive the designer's own Claude Code. Installed by the canvas into the Deai home, never run from here.",
  "dependencies": {
    "@agentclientprotocol/claude-agent-acp": "0.115.0"
  }
}
```

The version is exact on purpose (the runtime refuses a range). Bumping it later is a deliberate, reviewed change.

- [ ] **Step 4: The two manifest tests pass, the lock test still fails**

Run:

```bash
ptest tests.test_agent_adapter_pin 2>&1 | tail -6
```

Expected: `FAILED (errors=1)`: only `test_lock_matches_the_pin_and_hashes_everything` fails with `FileNotFoundError` for `package-lock.json`.

- [ ] **Step 5: CONTROLLER ONLY: generate the lockfile (needs the network)**

```bash
cd app/agent-runtime/claude
npm install --package-lock-only --ignore-scripts --no-audit --no-fund
cd ../../..
git status --porcelain app/agent-runtime
```

Expected: a new `app/agent-runtime/claude/package-lock.json`; no `node_modules` directory appears (`--package-lock-only`). The controller then reads the lock: one root package, its transitive dependencies, every `resolved` on `registry.npmjs.org`. The controller also confirms the adapter's licence from the lock/registry metadata (`npm view @agentclientprotocol/claude-agent-acp license`) because plan A3 prints it in the README third-party line. An implementer agent stops here and waits for the controller.

- [ ] **Step 6: Run it green**

Run:

```bash
ptest tests.test_agent_adapter_pin
```

Expected: `Ran 7 tests` … `OK`.

- [ ] **Step 7: Mutation proof (manifest) and a manual lock mutation**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" pin-is-a-range
```

Expected: `killed      pin-is-a-range`.

Then mutate the lockfile by hand (the file is not committed yet, so keep a copy first):

```bash
cp app/agent-runtime/claude/package-lock.json "$MUT/lock.bak"
sed -i.orig '0,/"integrity": "sha512-/s//"integrity": "sha1-/' app/agent-runtime/claude/package-lock.json
ptest tests.test_agent_adapter_pin 2>&1 | tail -3
cp "$MUT/lock.bak" app/agent-runtime/claude/package-lock.json
rm -f app/agent-runtime/claude/package-lock.json.orig
ptest tests.test_agent_adapter_pin 2>&1 | tail -3
```

Expected: the first run ends `FAILED` (integrity not sha512), the second `OK`. (BSD `sed` has no `0,/re/`: on macOS edit the first `"integrity"` line by hand instead.)

- [ ] **Step 8: Commit**

```bash
git add -- app/agent-runtime/claude tests/test_agent_adapter_pin.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): pinned ACP adapter manifest and lockfile" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-runtime/claude
```

- [ ] **Step 9: Commit the pin test**

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): adapter pin and lockfile guard" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/test_agent_adapter_pin.py
```


### Task 9: Plan A1 gate

**Files:**
- Check: `whole suite, isolation, orphans, repo hygiene`

- [ ] **Step 1: All new tests together, isolated**

```bash
ptest tests.test_acp tests.test_fake_agent tests.test_agent_policy tests.test_agent_store tests.test_agent_proc tests.test_agent_runner tests.test_agent_runtime tests.test_agent_adapter_pin 2>&1 | tail -4
```

Expected: `Ran 143 tests` … `OK`.

- [ ] **Step 2: The whole repository suite is still green (guards included)**

```bash
python3 -B -m unittest discover -s tests 2>&1 | tail -4
python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -3
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `OK` and `# fail 0`; test counts = baseline of Task 0 + the new tests. If a repo guard goes red (a Cyrillic-literal guard, a network guard, a coverage guard), fix the new code, not the guard.

- [ ] **Step 3: No test touched the real machine**

```bash
ls -d "$HOME/.deai/agent" "$HOME/.deai/agents" 2>&1 | head -2
ps -axo pid,ppid,command | grep -E "fake_agent|signal.SIG_IGN|time.sleep\(300\)" | grep -v grep
```

Expected: `No such file or directory` for both directories (a throwaway `HOME` was used) and no leftover process. Port 8765 and 4317 were never opened by these tests.

- [ ] **Step 4: Hygiene scan of what this plan added**

```bash
git diff --name-only "$BASE" -- app tests | xargs grep -nE "/Us""ers/|/ho""me/|@[A-Za-z0-9-]+\.(com|org|net)" || echo clean
```

Expected: `clean` (no absolute local path, no email in anything added). `$BASE` is the commit recorded in Task 0.


---

## Appendix A: mutation script (outside the repo)

Save as `$MUT/mutate.py`. Rows are `name: (file, exact fragment, replacement, test command)`.

```python
"""Mutation runner (kept OUTSIDE the repo): `python3 -B "$MUT/mutate.py" <name>... | all`, run from the repo root.
Each mutation replaces ONE fragment, runs the named test command, expects it to go RED, and always restores the file.
killed = good. SURVIVED = the guard is fictional: add a test, never weaken the mutation. BAD-ANCHOR = the code drifted: fix the anchor."""
import os
import shutil
import subprocess
import sys
import tempfile

MUTATIONS = {
    'acp-no-id-match': ('app/acp.py', 'w = self._wait.get(mid)', 'w = next(iter(self._wait.values()), None)', ['python3', '-B', '-m', 'unittest', 'tests.test_acp']),
    'acp-drops-errors': ('app/acp.py', "if 'error' in msg and isinstance(msg['error'], dict):", 'if False:', ['python3', '-B', '-m', 'unittest', 'tests.test_acp']),
    'acp-abort-silent': ('app/acp.py', '        if not self._finish():\n            try:\n                self._on_close()', '        if False:\n            try:\n                self._on_close()', ['python3', '-B', '-m', 'unittest', 'tests.test_acp']),
    'fixture-has-email': ('tests/fixtures/acp/scenarios/turn_text.ndjson', '"label": "Team"', '"label": "a@b.example"', ['python3', '-B', '-m', 'unittest', 'tests.test_fake_agent']),
    'fixture-has-local-path': ('tests/fixtures/acp/scenarios/handshake.ndjson', '"version": "0.0.0"', '"version": "/Us' 'ers/x/y"', ['python3', '-B', '-m', 'unittest', 'tests.test_fake_agent']),
    'fixture-has-real-uuid': ('tests/fixtures/acp/scenarios/handshake.ndjson', '"version": "0.0.0"', '"version": "3f2b8c1e-9d4a-4f6b-8c7d-1a2b3c4d5e6f"', ['python3', '-B', '-m', 'unittest', 'tests.test_fake_agent']),
    'fake-agent-ignores-stdin-close': ('tests/fixtures/acp/fake_agent.py', "if __name__ == '__main__':\n    main()", "if __name__ == '__main__':\n    main()\n    time.sleep(60)", ['python3', '-B', '-m', 'unittest', 'tests.test_fake_agent']),
    'auto-allows-everything': ('app/agent_policy.py', "if allow and server == 'deai' and tool in AUTO_TOOLS:", 'if allow:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'auto-tool-list-widened': ('app/agent_policy.py', "'heartbeat', 'show'})", "'heartbeat', 'show', 'flow_edit', 'iteration_new'})", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'auto-read-kind-dropped': ('app/agent_policy.py', "elif allow and call.get('kind') == 'read':", 'elif allow:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'auto-reads-outside-roots': ('app/agent_policy.py', 'all(own_image(p) for p in paths)', 'True', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'inside-no-realpath': ('app/agent_policy.py', '    try:\n        p, r = os.path.realpath(path), os.path.realpath(root)\n        return os.path.commonpath([p, r]) == r', '    try:\n        p, r = os.path.abspath(path), os.path.abspath(root)\n        return os.path.commonpath([p, r]) == r', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'auto-picks-always': ('app/agent_policy.py', "allow = _option(options, 'allow_once')", "allow = _option(options, 'allow_always')", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'own-image-session-ignored': ('app/agent_policy.py', 'parts[1] == session_id', 'True', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'own-image-depth-ignored': ('app/agent_policy.py', 'len(parts) == 4 and ', '', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'own-image-folder-ignored': ('app/agent_policy.py', "parts[2] == 'images'", 'True', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'own-image-ext-ignored': ('app/agent_policy.py', ' and parts[3].lower().endswith(IMAGE_EXT) and len(parts[3]) > 4', '', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'own-image-root-not-checked': ('app/agent_policy.py', 'if os.path.commonpath([p, r]) != r or p == r:', 'if False:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'own-image-no-realpath': ('app/agent_policy.py', '        p, r = os.path.realpath(path), os.path.realpath(root)\n        if os.path.commonpath([p, r]) != r', '        p, r = os.path.abspath(path), os.path.abspath(root)\n        if os.path.commonpath([p, r]) != r', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'card-truncated-never': ('app/agent_policy.py', "'truncated': what in ('run', 'open') and len(full) > TARGET_MAX}", "'truncated': False}", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'card-full-dropped': ('app/agent_policy.py', "        card['full'] = full ", '        pass ', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'answer-accepts-any-value': ('app/agent_policy.py', 'elif not (isinstance(v, str) and v in allowed):', 'elif not isinstance(v, str):', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'text-keeps-control-chars': ('app/agent_policy.py', "unicodedata.category(ch) not in ('Cc', 'Cf')", 'True', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy']),
    'default-mode-bypass': ('app/agent_policy.py', "DEFAULT_MODE = 'acceptEdits'", "DEFAULT_MODE = 'bypassPermissions'", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_policy', 'tests.test_agent_store']),
    'defaults-accept-any-mode': ('app/agent_store.py', "        if mode not in agent_policy.MODE_VALUES:\n            raise ValueError('bad-mode')", "        if False:\n            raise ValueError('bad-mode')", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_store']),
    'defaults-accept-any-option': ('app/agent_store.py', 'if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not 0 < len(value) <= 80:', 'if not isinstance(value, str):', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_store']),
    'index-writes-unknown-fields': ('app/agent_store.py', "                elif k not in ('acpSession', 'model', 'effort', 'mode', 'fast'):\n                    continue", '                elif False:\n                    continue', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_store']),
    'index-list-crosses-tasks': ('app/agent_store.py', "if r.get('space') == space and r.get('task') == task]", "if r.get('space') == space]", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_store']),
    'env-leak-anthropic': ('app/agent_proc.py', "env = {k: environ[k] for k in ENV_PASS + PROXY_VARS if k in environ and environ[k] != ''}", 'env = dict(environ)', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'env-no-claude-exe': ('app/agent_proc.py', "env['CLAUDE_CODE_EXECUTABLE'] = claude_path", 'pass', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'path-extra-not-deduped': ('app/agent_proc.py', '        if d and d not in dirs:\n', '        if d:\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'stop-no-sigkill': ('app/agent_proc.py', 'self._killpg(signal.SIGKILL)', 'pass', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'reaper-ignores-lstart': ('app/agent_proc.py', 'if row is not None and row[1] == lstart:', 'if row is not None:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'stop-skips-reap': ('app/agent_proc.py', '        self.reaper.reap()\n', '        pass\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'stop-skips-remember': ('app/agent_proc.py', 'self.reaper.remember(self.pid)', 'pass', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'close-blocking': ('app/agent_proc.py', "            threading.Thread(target=_close, args=(stream,), name='agent-pipe-close', daemon=True).start()", '            _close(stream)', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_proc']),
    'hooks-not-disabled': ('app/agent_runner.py', "'settings': {'disableAllHooks': True}", "'settings': {}", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'setting-sources-sent': ('app/agent_runner.py', "'_meta': {'claudeCode': {'options': {'settings'", "'settingSources': ['user'], '_meta': {'claudeCode': {'options': {'settings'", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'no-elicitation-cap': ('app/agent_runner.py', "'elicitation': {'form': {}}", "'elicitation': {}", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'apply-mode-failure-ignored': ('app/agent_runner.py', "if wanted['mode'] is not None and self.current('mode') != wanted['mode']:", 'if False:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Session']),
    'open-unlisted-exception-not-caught': ('app/agent_runner.py', 'except Exception as e:  # noqa: BLE001 — будь-яка інша збійна відповідь', 'except ZeroDivisionError as e:  # noqa: BLE001 — будь-яка інша збійна відповідь', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Session']),
    'open-no-argv-check': ('app/agent_runner.py', '            if not argv:\n', '            if False:\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Session']),
    'open-reentrancy': ('app/agent_runner.py', "            if self.state not in ('closed', 'error'):\n                return                        # другий", '            if False:\n                return                        # другий', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Session']),
    'respond-closed-not-swallowed': ('app/agent_runner.py', '        except acp.AcpClosed:\n            pass\n\n    def _done', '        except ZeroDivisionError:\n            pass\n\n    def _done', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Asks']),
    'cancel-no-client-guard': ('app/agent_runner.py', '        if client is not None:\n            try:\n                client.notify', '        if True:\n            try:\n                client.notify', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Asks']),
    'runner-auto-reads-everything': ('app/agent_runner.py', 'own_image=self.is_own_image', 'own_image=lambda p: True', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Asks']),
    'runner-path-not-extended': ('app/agent_runner.py', 'os.environ, claude, extra)', 'os.environ, claude)', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Env']),
    'runner-no-snapshots': ('app/agent_runner.py', 'self._proc.reaper.remember(self._proc.pid)', 'pass', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Processes']),
    'runner-no-exit-watch': ('app/agent_runner.py', '        proc.popen.wait()\n        client.abort()\n', '        proc.popen.wait()\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Processes']),
    'rate-not-kept': ('app/agent_runner.py', '                self.rate = rl\n', '                pass\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Turns']),
    'rate-not-reset': ('app/agent_runner.py', '            self.rate = None                      # ліміт', '            pass                      # ліміт', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Turns']),
    'no-back-to-running': ('app/agent_runner.py', '        if empty and running:\n', '        if False and running:\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Asks']),
    'onclose-ignores-closing': ('app/agent_runner.py', "        if self._closing:\n            return\n        with self._lock:\n            if self.state == 'starting':", "        with self._lock:\n            if self.state == 'starting':", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Processes']),
    'auth-status-not-dropped': ('app/agent_runner.py', "        if method != 'session/update':\n            return", '        if False:\n            return', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Turns']),
    'held-single-pass': ('app/agent_runner.py', '        while True:\n            with self._lock:\n                held, self.held', '        for _ in range(1):\n            with self._lock:\n                held, self.held', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Turns']),
    'config-vs-turn-race': ('app/agent_runner.py', '            self._cv.wait_for(lambda: not self._applying, CONFIG_TIMEOUT_S + 5)\n', '            pass\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner.Turns']),
    'runner-mode-not-last': ('app/agent_runner.py', "CONFIG_ORDER = ('model', 'effort', 'fast', 'mode')", "CONFIG_ORDER = ('mode', 'model', 'effort', 'fast')", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runner-trusts-config-echo': ('app/agent_runner.py', "if kind in (None, 'config_option_update', 'current_mode_update'):", 'if kind is None:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runner-ignores-a-stop-before-the-prompt': ('app/agent_runner.py', '                if self._cancelled:                   # «Стоп» прийшов', '                if False:                             # «Стоп» прийшов', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runner-marks-the-prompt-sent-before-the-write': ('app/agent_runner.py', "                    waiter = client.start_request('session/prompt', {'sessionId': self.spec.acp_session, 'prompt': blocks})\n                    self._prompt_sent = True", "                    self._prompt_sent = True\n                    waiter = client.start_request('session/prompt', {'sessionId': self.spec.acp_session, 'prompt': blocks})", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runner-cancel-is-sent-unconditionally': ('app/agent_runner.py', 'if client is not None and on_the_wire:', 'if client is not None:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'acp-wait-leaks-the-waiter': ('app/acp.py', '            with self._lock:\n                self._wait.pop(w.rid, None)\n        if w.error is not None:', '            pass\n        if w.error is not None:', ['python3', '-B', '-m', 'unittest', 'tests.test_acp']),
    'runner-cancel-skips-drop-pending': ('app/agent_runner.py', '        self._drop_pending()\n        client = self._client\n', '        client = self._client\n', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runner-held-never-applied': ('app/agent_runner.py', '            self._settle_idle()\n', "            self._set_state('idle')\n", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runner-bypass-allowed': ('app/agent_runner.py', "or (config_id == 'mode' and value not in agent_policy.MODE_VALUES):", ':', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runner']),
    'runtime-accepts-node-20': ('app/agent_runtime.py', 'NODE_MIN = 22', 'NODE_MIN = 18', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'npm-runs-install-scripts': ('app/agent_runtime.py', "'--omit=optional', '--ignore-scripts', ", "'--omit=optional', ", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'npm-installs-optional': ('app/agent_runtime.py', "'ci', '--omit=optional', ", "'ci', ", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'runtime-cache-forever': ('app/agent_runtime.py', 'or self._clock() - hit[0] > CACHE_S:', 'or False:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'test-seam-ignores-isolation': ('app/agent_runtime.py', 'if not raw or not isolation.isolated():', 'if not raw:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'probe-version-inherits-env': ('app/agent_runtime.py', "self._run([claude, '--version'], 10, env=clean)", "self._run([claude, '--version'], 10)", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'probe-auth-inherits-env': ('app/agent_runtime.py', "self._run([claude, 'auth', 'status'], 10, env=clean)", "self._run([claude, 'auth', 'status'], 10)", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'entry-escape': ('app/agent_runtime.py', 'return path if path.startswith(os.path.realpath(pkg_dir) + os.sep) and os.path.isfile(path) else None', 'return path if os.path.isfile(path) else None', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'entry-prefix-without-sep': ('app/agent_runtime.py', 'os.path.realpath(pkg_dir) + os.sep)', 'os.path.realpath(pkg_dir))', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'npm-reason-keeps-log-line': ('app/agent_runtime.py', "NPM_NOISE = re.compile(r'complete log', re.I)", "NPM_NOISE = re.compile(r'(?!)', re.I)", ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'lock-mark-ignored': ('app/agent_runtime.py', 'if want is None or have == want:', 'if True:', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_runtime']),
    'pin-is-a-range': ('app/agent-runtime/claude/package.json', '"@agentclientprotocol/claude-agent-acp": "0.115.0"', '"@agentclientprotocol/claude-agent-acp": "^0.115.0"', ['python3', '-B', '-m', 'unittest', 'tests.test_agent_adapter_pin.Pin.test_package_json_pins_an_exact_version']),
}


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    src = open(path, encoding='utf-8').read()
    if src.count(old) != 1:
        return 'BAD-ANCHOR'
    open(path, 'w', encoding='utf-8').write(src.replace(old, new))
    env = dict(os.environ, HOME=tempfile.mkdtemp(prefix='mut-home-'), DEAI_HOME=tempfile.mkdtemp(prefix='mut-deai-'))     # жодна мутація не торкається справжнього дому
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=90, env=env)
    except subprocess.TimeoutExpired:
        return 'killed'          # a hang is red too: the mutation broke termination
    finally:
        open(path, 'w', encoding='utf-8').write(src)
        for k in ('HOME', 'DEAI_HOME'):
            shutil.rmtree(env[k], ignore_errors=True)
    return 'killed' if r.returncode != 0 else 'SURVIVED'


MARKERS = ('fake_agent.py', 'signal.SIG_IGN', 'time.sleep(300)')


def orphans():
    """Процеси, які мутований код міг лишити живими (фальшиві агенти, нащадки, що ігнорують SIGTERM). Збіг лише за початком команди `python`."""
    out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
    found = []
    for line in out.splitlines():
        parts = line.split(None, 1)
        if len(parts) == 2 and parts[0] != str(os.getpid()) and parts[1].startswith(('python', sys.executable)) and any(m in parts[1] for m in MARKERS):
            found.append(line.strip())
    return found


if __name__ == '__main__':
    names = list(MUTATIONS) if sys.argv[1:] == ['all'] else sys.argv[1:]
    bad = 0
    for n in names:
        res = run_one(n)
        print(f'{res:11} {n}', flush=True)
        bad += res != 'killed'
    left = orphans()
    for line in left:
        print('ORPHAN      ' + line)
    sys.exit(1 if bad or left else 0)
```
