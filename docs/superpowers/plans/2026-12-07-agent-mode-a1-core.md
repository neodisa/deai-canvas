# Agent Mode, Stage A1: Core (claude stream-json, runtime, runner, permission bridge, policy, store) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the process-and-protocol core of «Тут» (agent mode) on the transport decided on 11.12.2026: the canvas drives the designer's own `claude` directly with `claude -p` in stream-json mode. After this plan there is a `claude` runtime check (version and login), one supervised `claude` process per chat (spawn, user lines in, event lines out, stop by SIGINT, respawn with `--resume`), the permission bridge (a stdio MCP server that blocks until the designer answers, plus the in-process wait registry), the bridge policy and the response builder, the `agent.json` defaults and the chat index, and a scripted fake `claude` that every later test runs against. Nothing is visible in the canvas yet, but every piece is complete and tested on its own.

**Architecture:** Plain Python modules under `app/`, standard library only, one responsibility each: `agent_proc` (clean environment, process group, SIGINT/SIGTERM/SIGKILL, descendant reaping), `agent_stream` (the `claude` command, user lines, the line reader, exit info), `agent_policy` (pure decisions and response bodies), `agent_bridge` (the wait registry and the per-chat secret), `agent_store` (two JSON files), `agent_runtime` (`claude`, version, login), `agent_runner` (one `Chat` state machine). Next to them `bin/deai-permission-mcp.py` is the stdio MCP server that `claude` calls as its `--permission-prompt-tool`. No module imports `serve`; the canvas glue (including the HTTP route the bridge posts to) comes in plan A2. Tests drive a scripted fake `claude` (`tests/fixtures/claude/`), never a real `claude`.

**Tech Stack:** Python 3 standard library (`threading`, `subprocess`, `json`, `http.client`, `unittest`). No Node.js, no npm, no adapter, nothing downloaded or installed.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md` as amended on 11.12.2026 (commits f93e76d2 and 08833de1): decisions 1, 7, 8, 10, §4b, §5, A1, A2, A3, A3a, A5, A6, A8, A8a, A9. The ACP sections (§4, §4a, §11) are history and are not used.

**What changed against the first version of this plan.** The ACP client, the fake ACP agent, the adapter lockfile and the adapter install flow are gone. In their place: `agent_stream`, the fake `claude`, the bridge (`agent_bridge` + `bin/deai-permission-mcp.py`) and a smaller runtime. Everything that did not depend on the transport is carried over from the two review rounds of the first version (the clean-environment rules, the process-group stop and the reaping of background shells, the non-blocking pipe close, the policy card with the full command, the «Завжди для цього» rule kept by Deai, the confirmed-config rule, the closed tuple of error kinds, the catch-all giving `protocol`, privacy of pin text, the `Runtime(busy=…)` seam, mutation proof with `python3 -B` where a timeout is never a kill). Carry-over item 13 is a test: `Spawn.test_failures_of_open_end_in_error_without_leaking_the_cause` and `Privacy.test_the_cause_of_a_failed_launch_is_never_logged_or_sent`: the text of every `error` event comes from the fixed table `ERROR_TEXT`, never from an exception or from `claude`'s own words.

---

## Shared rules (all stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. Message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard, policy check and limit gets a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation. A run that hangs is `TIMEOUT`, and a timeout is NOT a kill: make the test bounded. Every shell block of this plan that uses `$MUT`, `$BASE` or `ptest` re-derives it on its first line (each Bash call is a new shell).
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch processes, signals, permissions, the bridge secret, or the login shell. After the commit of such a task a second agent reviews that task's diff alone and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, the real `~/.claude` or `~/.claude.json`, `~/deai-*`, `~/Liga` or `~/.gitconfig`. They use temp dirs, a throwaway `HOME` and `DEAI_HOME` (the `ptest` helper of Task 0), no network (the only sockets are loopback servers on port 0 inside a test), and no real `claude`: only the fake. Run Python tests with `python3 -B` (a stale `.pyc` hides a mutation). Never stop a process by pattern: by PID only.
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. UI strings (plan A3) go through `t()` in `app/i18n.js`.
7. **Reference recordings.** The controller has the stream-json spike recordings (11.12) outside the repository. They are read-only guidance for the shapes of spec §4b. Never copy a recording into the repo: the scenarios of Task 3 are written by hand and already scrubbed (`<TASK>` instead of a path, a fixed UUID, no real account data).

## Interfaces the later plans consume (A2–A5)

| Name | Where | Meaning |
|---|---|---|
| `agent_runtime.Runtime(run=…, environ=…, which=…, busy=…)` | `app/agent_runtime.py` | `snapshot(fresh=False)` → `{state, ready, claude: {found, path, version, tested}, auth: {state, method}, warning?, reason?}`; on Windows `{state: 'error', ready: False, reason: 'platform'}` and nothing runs (plan A3 maps `reason: 'platform'` to its text); `launch_argv()` → `[claude]` or `None`; `claude_path()`; `busy()` (the sensor the hub passes; unused in stage A). Test seam: `DEAI_AGENT_CLAUDE_CMD` (a JSON argv, honoured only when `isolation.isolated()`; the runner appends the `claude` flags). |
| `agent_runner.Deps(home, launch_argv, claude_path, mcp_servers, system_prompt, canvas_port, hooks_off=…, version, snapshot_s, grace_s, interrupt_wait_s, environ, bridge_script)` | `app/agent_runner.py` | What a `Chat` needs from outside (all callables except the numbers and `environ`). `mcp_servers()` keeps the ACP-era record list `[{name, command, args, env:[{name, value}]}]`. `image_root` and `before_prompt` of the first version are gone. |
| `agent_runner.ChatSpec(chat_id, space, task, task_dir, session_id=None, provider='claude', mode, model, effort, always=())` | same | `acp_session` is now `session_id`; `fast` is gone. `always` is a tuple of tool names (the «Завжди для цього» rule): the hub reads `Chat.always()` after a change, stores it in the chat index record (`always`, Task 6) and passes it back here when the chat is opened again, so the rule survives idle-close and a restart. |
| `Chat.open() / run_turn(content, on_end) / cancel() / close() / set_config(id, value) / answer_permission(req, kind) / answer_question(req, action, answers) / pending() / bridge_ask(secret, payload)` | same | `content` is a text or a list of `text` / base64 `image` blocks. `bridge_ask` is what the `POST /api/agent/bridge` route (plan A2) calls: `BadSecret` → 403 `bridge-secret`, `PolicyError` → 400, otherwise 200 with the returned body as JSON. |
| `Chat.pid()`, `Chat.last_event_at()`, `Chat.always()` | same | `pid()`: the pid of the live `claude` process or `None`; `last_event_at()`: `time.monotonic()` of the last line from the process (or of the spawn), for the silent-agent rule of spec A8a; `always()`: sorted tool names of the «Завжди» rule. |
| `Chat.pending()` | same | `[{request, type, …}]`: the SAME payloads the `permission` / `ask` events carried (card fields, or `questions` and `toolUseId`) plus `request` and `type`, so a reloaded tab can rebuild its cards. |
| Sink events | same | `state`, `error {kind, text}`, `config`, `line` (a cleaned stream-json object), `permission` / `ask` (+ `.done`), `turn_end {stopReason, error, cancelled}` (+ `usage`, `cost`, `denials`, `contextWindow` when a `result` line arrived). `turn_end` is emitted BEFORE the chat is `idle` again and before `on_end` runs: start the next turn after `idle` (or from `on_end`), never inside the `turn_end` handler, `closed`. |
| `agent_runner.ERROR_KINDS`, `ERROR_TEXT` | same | `('auth', 'limit', 'billing', 'process', 'protocol', 'gone')`; fixed texts. |
| `agent_store.Defaults`, `ChatIndex` | `app/agent_store.py` | `sessionId` replaces `acpSession`; the `fast` option is gone; the index record has `always` (list of tool names, `clean_always`, at most 50). Model, effort and session id must match `agent_stream.VALUE_RE`. |
| `agent_policy.UI_MODES`, `MODE_VALUES`, `DEFAULT_MODE`, `AUTO_TOOLS`, `clean_text`, `TOOL_NAME_RE` | `app/agent_policy.py` | UI mode → `--permission-mode`: `ask`→`manual`, `edits`→`acceptEdits`, `plan`, `auto`. |

**Not provided by A1 (owned elsewhere).**

- **The normaliser** of `claude` lines into the surface's events (plan A5's recognition and the UI feed) is plan A2's, as a new module over the cleaned `line` events; A1 only cleans lines (`clean_line`). The spec §5/A5 line that implies otherwise moves to the final spec pass.
- `DEAI_AGENT_RUNNER=1` in the `deai` MCP env is A2's: its `mcp_servers` callable adds it (A2 checks whether any plan makes `bin/deai-mcp.py` honour it).
- The bridge route body cap (at least 20 MB, like `MAX` of the bridge script), removing `logs/agent-<chat>.log` on chat delete, and a parallel shutdown of all chats are A2's.
- The UI wording of «Завжди для цього» (it has no path scope inside `claude`) is A3's.

## File map (plan A1)

| File | Responsibility |
|---|---|
| `app/agent_proc.py` | Clean environment, rotating stderr log, own session and process group, `interrupt` (SIGINT to the process, then SIGTERM to the group, then SIGKILL), `stop` (close stdin → SIGTERM group → SIGKILL), descendant snapshots matched by pid+lstart, reaping |
| `app/agent_stream.py` | The `claude` flag list, the MCP config, the user line (text, base64 images), the stdout line reader (bounded line, malformed lines counted), exit info |
| `app/agent_policy.py` | Pure: UI modes, bridge decisions on `tool_name` + `input` (the bridge never denies on its own), permission cards, the response builder (one MCP text block), `AskUserQuestion` parsing and answers, text cleaning |
| `app/agent_bridge.py` | The wait registry (create a request, wait, answer, cancel all) and the per-chat secret |
| `bin/deai-permission-mcp.py` | The stdio MCP server used as `--permission-prompt-tool`: forwards `approve` to the canvas and blocks until the answer |
| `app/agent_store.py` | `<DEAI_HOME>/agent.json` defaults (decision 7) and `<DEAI_HOME>/agent/chats.json` chat index |
| `app/agent_runtime.py` | `claude` discovery, `claude --version`, `claude auth status`, the tested-version warning, the test seam |
| `app/agent_runner.py` | One `Chat`: spawn (new or `--resume`), confirmed config, turns, cancel, permission and question cards, error kinds, close |
| `tests/fixtures/claude/fake_claude.py`, `scenarios.py` | The scripted fake `claude` and its scenarios; helpers that install it on PATH or as the test seam |
| `tests/test_agent_proc.py`, `test_agent_stream.py`, `test_fake_claude.py`, `test_agent_policy.py`, `test_agent_bridge.py`, `test_permission_mcp.py`, `test_agent_store.py`, `test_agent_runtime.py`, `test_agent_runner.py` | One test file per module |

Removed against the first version: `app/acp.py`, `tests/fixtures/acp/`, `app/agent-runtime/claude/` (the pinned adapter package and lockfile), the Node.js check, the adapter install flow, `CLAUDE_CODE_EXECUTABLE`, `session/load`, `set_config_option`, `session/delete`, the config-option lists with their echo handling, `elicitation`, the ACP policy on `kind` and `locations`, and the adapter image-folder auto-allow.

---

## Tasks

### Task 0: Pre-flight

**Files:**
- Check: git state, `claude` (read-only), the full baseline
- Out of repo: `$MUT/mutate.py` (Appendix A)

- [ ] **Step 1: Confirm branch, clean tree, version**

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"; mkdir -p "$MUT"
git rev-parse --abbrev-ref HEAD
git status --porcelain
grep '"version"' package.json
git rev-parse HEAD | tee "$MUT/base.sha"
```

Expected: `feat/agent-mode`; an empty status (untracked files outside this plan are fine, tracked changes are not); `"version": "0.43.1"`; a commit SHA, kept in `$MUT/base.sha` (outside the repo) for the hygiene scan of Task 9. A red or dirty start stops the plan: report it to the controller.

- [ ] **Step 2: Baseline: the whole suite is green BEFORE any change**

```bash
python3 -B -m unittest discover -s tests 2>&1 | tail -4
python3 -B -m unittest discover -s bin -p 'test_*.py' 2>&1 | tail -3
python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -3
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: every Python run ends with `OK`; node shows `# fail 0`. Write the counts down and the names of ANY failing test: Task 9 compares against them. (The full `tests` run takes about twenty minutes. On a machine where the owner's own canvas runs against the real `~/.deai`, two guards can fail for reasons outside this plan: the `tearDownModule` checks of `test_legacy_comments` / `test_supabase_comments` see the live canvas touch the real registry, and `OverviewSyncTest.test_with_a_dashboard_record_child_starts_for_the_league_and_gets_no_config` depends on the machine. A failure that is in the Task 0 list is not yours; a failure that is not in it is.)

- [ ] **Step 3: Read-only look at the real `claude` (nothing is started, nothing is installed)**

```bash
command -v claude && claude --version
claude --help 2>&1 | grep -E -- "--(permission-mode|permission-prompt-tool|resume|include-partial-messages|mcp-config|settings|append-system-prompt|effort)"
```

Expected: a version (the plan is tested against `2.1.336`; a newer one is only a warning in Task 7, never a block) and all eight flags listed. If `claude` is missing the unit tests still run (they use the fake); say so in the report. Do NOT run `claude -p` anywhere in this plan: tests use only the fake of Task 3.

- [ ] **Step 4: Create the mutation script outside the repo**

Copy the script of **Appendix A** to a fixed directory outside the repository. Its path is derived, not remembered: every block below starts with the same `MUT=` line.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"; mkdir -p "$MUT"
# write Appendix A to "$MUT/mutate.py"
python3 -B -c "import ast,sys; ast.parse(open(sys.argv[1]).read())" "$MUT/mutate.py" && echo syntax-ok
```

Expected: `syntax-ok`. Mutation runs always start from the repo root.

- [ ] **Step 5: The isolated test helper (each block that runs `ptest` defines it on its first line)**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
```

Every `ptest tests.test_x` runs with a throwaway `HOME` and `DEAI_HOME`.

**Task order and the numbering of the first version.** Old T1 (ACP client) is Task 2 here, old T2 (fake ACP agent) is Task 3, old T3 (policy) is Task 4, the bridge is new (Task 5), old T4 (store) is Task 6, old T7 (runtime) is Task 7, old T6 (runner) is Task 8, old T5 (process) is Task 1 (it comes first because the stream needs it), old T8 (adapter lockfile) is removed, old T9 (gate) is Task 9.

---

### Task 1: Process layer: clean environment, process group, SIGINT, reaping

**Dedicated reviewer: yes**

**Files:**
- Create: `app/agent_proc.py`, `tests/test_agent_proc.py`


One `claude` process per chat. This layer knows nothing about stream-json: it builds the clean environment (never `ANTHROPIC_*`, `CLAUDE_*` or `AI_AGENT`; only a short list of variables plus proxies), starts the child in its own session, keeps a rotating stderr log with its own thread, takes `ps` snapshots of descendants (matched by pid AND start time, so a recycled pid is never killed), and stops cleanly: `interrupt` sends SIGINT to the process itself (spec A2: the process answers a SIGINT with an aborted result and exits 0), then after `INTERRUPT_WAIT_S` escalates to `stop` (close stdin, SIGTERM to the group, SIGKILL after `STOP_GRACE_S`). Nothing here blocks the caller: pipe closing and the escalation run on daemon threads. Test note: a child started from a backgrounded shell inherits SIGINT as «ignored», so every child that must react to SIGINT installs its handler explicitly and tells the parent when it is ready (a handshake line), never a sleep.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_proc.py`:

```python
"""Процес `claude` (`app/agent_proc.py`): чисте оточення, групи процесів, SIGKILL після пільги, збір нащадків без чужих pid, журнал із ротацією."""
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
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
    def test_clean_env_has_no_anthropic_or_claude_leak_and_proxy_passes(self):
        env = agent_proc.build_env({'HOME': '/h', 'PATH': '/bin', 'ANTHROPIC_API_KEY': 'k', 'ANTHROPIC_BASE_URL': 'u', 'CLAUDE_CODE_ENTRYPOINT': 'x',
                                    'CLAUDE_CODE_OAUTH_TOKEN': 't', 'CLAUDE_CODE_EXECUTABLE': 'e', 'AI_AGENT': 'a', 'CLAUDE_FOO': '1', 'HTTPS_PROXY': 'p',
                                    'no_proxy': 'q', 'LC_ALL': 'C', 'RANDOM': 'z', 'TMPDIR': '/t'})
        self.assertEqual(env, {'HOME': '/h', 'PATH': '/bin', 'HTTPS_PROXY': 'p', 'no_proxy': 'q', 'LC_ALL': 'C', 'TMPDIR': '/t'})

    def test_extra_path_goes_first_without_repeats(self):
        env = agent_proc.build_env({'PATH': '/bin:/usr/bin'}, extra_path=['/n', '/usr/bin', '/n', ''])
        self.assertEqual(env['PATH'], '/n:/usr/bin:/bin')
        self.assertEqual(agent_proc.build_env({}, extra_path=['/n'])['PATH'], '/n')

    def test_empty_values_are_dropped(self):
        self.assertEqual(agent_proc.build_env({'HOME': '', 'PATH': '/bin'}), {'PATH': '/bin'})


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

    def test_sigterm_ignoring_process_gets_sigkill(self):
        p = self.proc('import signal,sys,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nsys.stdin.readline()\nwhile True: time.sleep(1)')
        time.sleep(0.4)
        t0 = time.monotonic()
        p.stop(grace=0.3)
        self.assertFalse(p.alive())
        self.assertLess(time.monotonic() - t0, 5)

    def test_background_shell_that_left_the_group_is_reaped_on_stop(self):
        script = ('import subprocess,sys,time\n'
                  'k = subprocess.Popen(["sleep", "60"], start_new_session=True)\n'          # своя сесія: killpg групи процеса його не торкне
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        self.assertTrue(alive(pid))
        t0 = time.monotonic()
        p.stop(grace=0.5)
        self.assertLess(time.monotonic() - t0, 5, 'нащадок тримає кінець труби: stop не сміє чекати на нього')
        self.assertTrue(wait_for(lambda: not alive(pid), 3), 'нащадок поза групою мусить померти разом з процесом')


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

    def test_interrupt_sends_sigint_to_the_process_and_lets_it_leave_on_its_own(self):
        p = self.proc('import signal,sys,time\nsignal.signal(signal.SIGINT, lambda a, b: sys.exit(0))\nprint(1, flush=True)\ntime.sleep(60)')
        p.popen.stdout.readline()
        t0 = time.monotonic()
        p.interrupt(wait=3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 3))
        self.assertEqual(p.popen.returncode, 0)
        self.assertLess(time.monotonic() - t0, 3)

    def test_after_a_clean_exit_on_interrupt_the_leftover_descendants_are_reaped(self):
        script = ('import signal,subprocess,sys,time\n'
                  'k = subprocess.Popen(["sleep", "300"], start_new_session=True)\n'
                  'signal.signal(signal.SIGINT, lambda a, b: sys.exit(0))\n'
                  'print(k.pid, flush=True)\ntime.sleep(60)')
        p = self.proc(script)
        kid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(kid) and os.kill(kid, signal.SIGKILL))
        p.interrupt(wait=3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 3))
        self.assertTrue(wait_for(lambda: not alive(kid), 3), 'процес вийшов сам після SIGINT, а фонова оболонка мусить піти разом із ним')

    def test_interrupt_hits_the_process_and_not_its_group(self):
        child = ('import signal,sys,time\n'
                 'signal.signal(signal.SIGINT, signal.SIG_DFL)\n'                    # у фоновій оболонці SIGINT успадковано як «ігнорувати»: ставимо стандартну реакцію явно
                 'signal.signal(signal.SIGTERM, signal.SIG_IGN)\n'
                 'print("r", flush=True)\n'                                          # «готовий»: обидва обробники вже стоять
                 'time.sleep(60)')
        script = ('import signal,subprocess,sys,time\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], stdout=subprocess.PIPE)\n'
                  'k.stdout.readline()\n'                                           # чекаємо готовності нащадка, інакше SIGINT вдарить посеред старту інтерпретатора
                  'signal.signal(signal.SIGINT, lambda a, b: sys.exit(0))\n'
                  'print(k.pid, flush=True)\ntime.sleep(60)')
        p = self.proc(script)
        kid = int(p.popen.stdout.readline())
        self.addCleanup(lambda: alive(kid) and os.kill(kid, signal.SIGKILL))
        p.interrupt(wait=3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 3))
        time.sleep(0.3)
        self.assertTrue(alive(kid), 'SIGINT групі убив би й нащадка зі стандартною реакцією; його гасить лише зачистка (SIGTERM, який він ігнорує)')

    def test_interrupt_escalates_to_sigterm_and_sigkill_for_a_process_that_ignores_it(self):
        p = self.proc('import signal,time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint(1, flush=True)\ntime.sleep(60)')
        p.popen.stdout.readline()
        t0 = time.monotonic()
        p.interrupt(wait=0.3, grace=0.3)
        self.assertTrue(wait_for(lambda: not p.alive(), 5))
        self.assertLess(time.monotonic() - t0, 5)

    def test_interrupt_of_a_process_that_is_already_gone_does_not_raise(self):
        p = self.proc('pass')
        p.popen.wait(5)
        p.interrupt(wait=0.1, grace=0.1)

    def test_a_process_that_does_not_read_stdin_is_still_stopped(self):
        p = self.proc('import time\ntime.sleep(60)')                # stdin не читає: велика відправка застряє на повній трубі
        stdin = p.popen.stdin

        def flood():
            try:
                stdin.write(b'x' * 3_000_000)
                stdin.flush()
            except (OSError, ValueError):
                pass
        threading.Thread(target=flood, daemon=True).start()
        time.sleep(0.3)
        done = threading.Event()
        threading.Thread(target=lambda: (p.stop(grace=0.3), done.set()), daemon=True).start()
        self.assertTrue(done.wait(5), 'stop не чекає на запис, що застряг: SIGTERM і SIGKILL мусять піти')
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

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_proc 2>&1 | tail -6
```

Expected: `ModuleNotFoundError: No module named 'agent_proc'` (the module does not exist yet).

- [ ] **Step 3: Implement**

Create `app/agent_proc.py`:

```python
"""Процес агента: чисте оточення, запуск у своїй групі, зупинка, прибирання фонових оболонок (спека A2). stdlib.

Оточення збирається з нуля, а не копіюється й чиститься: `ANTHROPIC_*` мовчки перемкнув би тарифікацію з підписки на ключ,
`CLAUDE_CODE_*` і `CLAUDE_*` чужого запуску ламали б нашу сесію.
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
        зупинка (SIGTERM групі, SIGKILL після `grace`). Не блокує: чекає й добиває окремий потік."""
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
            self.reaper.reap()

    def stop(self, grace=STOP_GRACE_S):
        """Закрити stdin, SIGTERM групі, SIGKILL після `grace`; потім прибрати фонові оболонки."""
        try:
            self.reaper.remember(self.pid)                 # останній знімок — поки `claude` ще живий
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

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_proc 2>&1 | tail -6
```

Expected: `Ran 15 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

Each guard (the env whitelist, the pid+lstart match, SIGKILL after the grace, reaping, the non-blocking close, rotation, SIGINT to the process and not the group, the escalation) must be killed.

Rows: `env-leak-anthropic`, `env-path-not-deduped`, `stop-no-sigkill`, `reaper-ignores-lstart`, `stop-skips-reap`, `stop-skips-remember`, `close-blocking`, `stop-closes-stdin-inline`, `log-never-rotates`, `interrupt-hits-the-group`, `interrupt-no-escalation`, `interrupt-no-cleanup`, `proc-descendants-flat`, `env-keeps-empty-values`, `interrupt-no-gone-guard`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" env-leak-anthropic \
  env-path-not-deduped \
  stop-no-sigkill \
  reaper-ignores-lstart \
  stop-skips-reap \
  stop-skips-remember \
  close-blocking \
  stop-closes-stdin-inline \
  log-never-rotates \
  interrupt-hits-the-group \
  interrupt-no-escalation \
  interrupt-no-cleanup \
  proc-descendants-flat \
  env-keeps-empty-values \
  interrupt-no-gone-guard
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_proc 2>&1 | tail -6
git status --short
git diff --stat -- app/agent_proc.py \
  tests/test_agent_proc.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_proc.py \
  tests/test_agent_proc.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): process layer for claude (clean env, SIGINT escalation, descendant reaping)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_proc.py \
  tests/test_agent_proc.py
```

---

### Task 2: Stream driver: flags, user lines, line reader

**Dedicated reviewer: yes**

**Files:**
- Create: `app/agent_stream.py`, `tests/test_agent_stream.py`


`Stream` starts `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages …` through the process layer. It owns the command (`build_flags`: mode is one of `manual|acceptEdits|plan|auto`, never a bypass; model/effort/session values must match a strict pattern so a value can never become a flag; hooks off through `--settings`; MCP config is NOT strict so the designer's own servers stay), the MCP config file (0600), the user line (a text or a list of `text` and base64 `image` blocks; nothing else), MAX_IMAGE_B64 = 7 000 000 characters per image and MAX_IMAGES = 20 per line (the spec gives no numbers: listed for the spec pass; the length is checked BEFORE any parsing and the characters by a regular expression, never by decoding, which would double the memory); and a reader thread that frames stdout lines (bounded line length, malformed and oversized lines counted and skipped). `start()` is separate from the constructor so the owner can record the stream before the first line can arrive. The exit watcher gives the reader `EXIT_DRAIN_S` to read the tail, so a descendant holding the pipe cannot hold back the exit, and calls `on_exit(info)` exactly once with `code`, `signal`, `saw_init`, `saw_result`, `stopping`, counters.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_stream.py`:

```python
"""Процес `claude -p` у stream-json (`app/agent_stream.py`): команда, рядки в stdin, читач stdout, зупинка, вихід."""
import io
import json
import os
import shutil
import signal
import sys
import tempfile
import threading
import time
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_stream as st  # noqa: E402


def wait_for(pred, timeout=8.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.01)
    return False


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


class Flags(unittest.TestCase):
    def flags(self, **kw):
        base = dict(mode='acceptEdits', mcp_config='/cfg.json')
        base.update(kw)
        return st.build_flags(**base)

    def pair(self, flags, name):
        return flags[flags.index(name) + 1]

    def test_the_full_list_in_order(self):
        f = self.flags(model='sonnet', effort='high', resume='11111111-2222-3333-4444-555555555555', append_prompt='hi')
        self.assertEqual(f, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
                             '--model', 'sonnet', '--permission-mode', 'acceptEdits', '--effort', 'high', '--resume', '11111111-2222-3333-4444-555555555555',
                             '--mcp-config', '/cfg.json', '--permission-prompt-tool', 'mcp__deai_perm__approve', '--settings', '{"disableAllHooks":true}',
                             '--append-system-prompt', 'hi'])

    def test_optional_flags_are_absent_when_unset(self):
        f = self.flags(hooks_off=False)
        for name in ('--model', '--effort', '--resume', '--settings', '--append-system-prompt', '--strict-mcp-config'):
            self.assertNotIn(name, f)

    def test_the_mode_is_one_of_four_and_never_bypass(self):
        for mode in st.MODES:
            self.assertEqual(self.pair(self.flags(mode=mode), '--permission-mode'), mode)
        for bad in ('bypassPermissions', 'dontAsk', 'default', '', None):
            with self.assertRaises(ValueError, msg=bad):
                self.flags(mode=bad)

    def test_values_that_could_become_flags_are_refused(self):
        for kw in ({'model': '--dangerously-skip-permissions'}, {'model': 'a b'}, {'effort': '-x'}, {'model': ''}, {'resume': '--print'}, {'resume': 'a b'}, {'model': 5}):
            with self.assertRaises(ValueError, msg=kw):
                self.flags(**kw)

    def test_the_appended_prompt_is_capped_below_the_os_limit_at_a_character_boundary(self):
        self.assertEqual(st.cap_prompt('abc'), 'abc')
        big = 'ж' * 20000                                     # 2 байти на знак
        out = st.cap_prompt(big)
        self.assertLessEqual(len(out.encode('utf-8')), st.APPEND_PROMPT_MAX)
        self.assertTrue(out.endswith('[…]'))
        out.encode('utf-8')                                    # без розрізаного знака
        self.assertEqual(self.pair(self.flags(append_prompt=big), '--append-system-prompt'), out)
        self.assertEqual(st.cap_prompt(None), '')
        self.assertLess(st.APPEND_PROMPT_MAX, 32767)

    def test_the_mcp_config_has_ours_and_the_bridge_and_is_not_strict(self):
        cfg = st.mcp_config([{'name': 'deai', 'command': 'python3', 'args': ['x'], 'env': [{'name': 'A', 'value': '1'}]}],
                            {'command': 'python3', 'args': ['b'], 'env': {'DEAI_PORT': '9'}})
        self.assertEqual(cfg, {'mcpServers': {'deai': {'command': 'python3', 'args': ['x'], 'env': {'A': '1'}},
                                              'deai_perm': {'command': 'python3', 'args': ['b'], 'env': {'DEAI_PORT': '9'}}}})
        self.assertEqual(st.mcp_config(None, {'command': 'c'})['mcpServers']['deai_perm']['args'], [])

    def test_the_config_file_is_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'sub', 'c.json')
        st.write_private_json(p, {'a': 1})
        self.assertEqual(oct(os.stat(p).st_mode & 0o777), '0o600')
        st.write_private_json(p, {'a': 2})
        self.assertEqual(json.load(open(p)), {'a': 2})


PNG = 'iVBORw0KGgo='


class UserLine(unittest.TestCase):
    def test_text_line(self):
        self.assertEqual(json.loads(st.user_line('hi')), {'type': 'user', 'message': {'role': 'user', 'content': 'hi'}})
        self.assertNotIn('\n', st.user_line('a\nb'))

    def test_image_and_text_blocks(self):
        line = json.loads(st.user_line([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PNG}}, {'type': 'text', 'text': 'look'}]))
        self.assertEqual(line['message']['content'], [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PNG}},
                                                       {'type': 'text', 'text': 'look'}])

    def test_other_blocks_and_odd_images_are_refused(self):
        img = lambda **kw: [{'type': 'image', 'source': dict({'type': 'base64', 'media_type': 'image/png', 'data': PNG}, **kw)}]  # noqa: E731
        for bad in ([], [{'type': 'tool_use'}], [{'type': 'text', 'text': 5}], 5, None, img(media_type='image/svg+xml'), img(data='!!!'), img(data=''), img(type='url'),
                    [{'type': 'image'}]):
            with self.assertRaises(ValueError, msg=bad):
                st.user_line(bad)

    def test_image_size_and_count_are_capped_before_any_decoding(self):
        img = lambda data: {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}}  # noqa: E731
        ok = img('A' * st.MAX_IMAGE_B64)
        self.assertEqual(len(json.loads(st.user_line([ok]))['message']['content']), 1)
        for bad in (img('A' * (st.MAX_IMAGE_B64 + 1)), img('AAAA=A'), img('AA AA'), img('====')):
            with self.assertRaises(ValueError, msg=bad['source']['data'][:12]):
                st.user_line([bad])
        many = [img(PNG)] * st.MAX_IMAGES
        self.assertEqual(len(json.loads(st.user_line(many))['message']['content']), st.MAX_IMAGES)
        with self.assertRaises(ValueError):
            st.user_line(many + [img(PNG)])
        self.assertEqual(len(json.loads(st.user_line(many + [{'type': 'text', 'text': 'a'}]))['message']['content']), st.MAX_IMAGES + 1)

    def test_extra_fields_of_a_block_are_dropped(self):
        line = json.loads(st.user_line([{'type': 'text', 'text': 'a', 'cache_control': {'x': 1}}]))
        self.assertEqual(line['message']['content'], [{'type': 'text', 'text': 'a'}])


class Proc(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp(prefix='stream-')
        self.addCleanup(shutil.rmtree, self.d, True)
        self.lines, self.exits, self.lines_at_exit = [], [], []

    def stream(self, script, on_line=None, **kw):
        s = st.Stream([sys.executable, '-B', '-c', script], {'PATH': os.environ['PATH']}, self.d, os.path.join(self.d, 'k.log'), on_line or self.lines.append,
                      lambda info: (self.lines_at_exit.append(len(self.lines)), self.exits.append(info)), name='t', **kw)
        self.addCleanup(self._kill, s)
        return s.start()

    @staticmethod
    def _kill(s):
        try:
            os.killpg(s.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass

    def test_lines_are_framed_split_merged_and_noise_is_counted(self):
        s = self.stream('import sys,time\nw=sys.stdout.write\n'
                        'w(\'{"type":"system","subtype":"init","session_id":"S1"}\\n{"type":"a"}\\n\'); sys.stdout.flush()\n'
                        'w(\'{"type":"b",\'); sys.stdout.flush(); time.sleep(0.2); w(\'"x":1}\\nnot json\\n[1]\\n"s"\\n{"type":"result"}\\n\'); sys.stdout.flush()')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual([o['type'] for o in self.lines], ['system', 'a', 'b', 'result'])
        self.assertEqual((s.session_id, s.saw_init, s.saw_result, s.malformed), ('S1', True, True, 3))
        self.assertEqual(self.exits[0]['code'], 0)

    def test_an_overlong_line_is_skipped(self):
        old = st.MAX_LINE
        st.MAX_LINE = 64
        self.addCleanup(setattr, st, 'MAX_LINE', old)
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"big","x":"\' + "a"*300 + \'"}\\n{"type":"small"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.oversized, s.malformed), (['small'], 1, 0))

    def test_a_raising_handler_does_not_stop_the_reader(self):
        seen = []

        def on_line(o):
            seen.append(o['type'])
            if o['type'] == 'a':
                raise RuntimeError('boom')
        self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"b"}\\n\')', on_line=on_line)
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(seen, ['a', 'b'])

    def test_send_after_our_own_stop_is_streamclosed(self):
        s = self.stream('import sys,time\ntime.sleep(60)')
        s.stop()
        self.assertTrue(wait_for(lambda: self.exits))
        with self.assertRaises(st.StreamClosed):
            s.send('{"type":"user"}')
        s.proc.popen.stdin = io.BytesIO()                       # канал «приймає» запис: відмовляти мусить сама перевірка «зупинено й помер»
        with self.assertRaises(st.StreamClosed):
            s.send('{"type":"user"}')

    def test_interrupt_marks_our_own_stop_at_once(self):
        s = self.stream('import signal,time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\ntime.sleep(60)', interrupt_wait=5, grace=0.3)
        self.assertFalse(s.stopping)
        s.interrupt()
        self.assertTrue(s.stopping)

    def test_send_writes_one_line_and_a_dead_process_raises_streamclosed(self):
        s = self.stream('import sys\nl=sys.stdin.readline()\nsys.stdout.write(l); sys.stdout.flush()')
        s.send('{"type":"user"}')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(self.lines, [{'type': 'user'}])
        with self.assertRaises(st.StreamClosed):
            s.send('{"type":"user"}')

    def test_exit_info_tells_init_result_and_our_own_stop_apart(self):
        s = self.stream('import sys\nsys.exit(3)')
        self.assertTrue(wait_for(lambda: self.exits))
        e = self.exits[0]
        self.assertEqual((e['code'], e['saw_init'], e['saw_result'], e['stopping']), (3, False, False, False))
        s2 = self.stream('import time\ntime.sleep(60)')
        s2.stop()
        self.assertTrue(wait_for(lambda: len(self.exits) == 2))
        self.assertEqual((self.exits[1]['stopping'], self.exits[1]['signal']), (True, signal.SIGTERM))

    def test_the_exit_is_reported_once_after_the_tail_is_read(self):
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        time.sleep(0.3)
        self.assertEqual((len(self.exits), self.lines, self.lines_at_exit), (1, [{'type': 'result'}], [1]), 'останній рядок вичитано до сповіщення про вихід')

    def test_the_exit_waits_for_a_reader_that_is_still_busy_with_the_last_line(self):
        slow = lambda o: (time.sleep(0.4), self.lines.append(o))  # noqa: E731 — читач ще обробляє рядок, а процес уже вийшов
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')', on_line=slow)
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((self.lines_at_exit, len(self.lines)), ([1], 1))

    def test_a_descendant_holding_the_pipe_does_not_hold_back_the_exit(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.3
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        pidfile = os.path.join(self.d, 'child.pid')
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(60)'
        t0 = time.monotonic()
        self.stream('import subprocess,sys\nk=subprocess.Popen([sys.executable,"-c",%r], start_new_session=True)\nopen(%r,"w").write(str(k.pid))\n' % (child, pidfile))
        self.assertTrue(wait_for(lambda: os.path.exists(pidfile) and open(pidfile).read()))
        pid = int(open(pidfile).read())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        self.assertTrue(wait_for(lambda: self.exits, 6), 'нащадок тримає кінець труби, а вихід усе одно повідомлено')
        self.assertLess(time.monotonic() - t0, 6)
        self.assertEqual(self.exits[0]['code'], 0)

    def test_interrupt_sends_sigint_then_terminates_a_process_that_ignores_it(self):
        s = self.stream('import signal,time\nsignal.signal(signal.SIGINT, signal.SIG_IGN)\ntime.sleep(60)', interrupt_wait=0.3, grace=0.3)
        time.sleep(0.4)
        t0 = time.monotonic()
        s.interrupt()
        self.assertTrue(wait_for(lambda: self.exits, 6))
        self.assertLess(time.monotonic() - t0, 6)
        self.assertTrue(self.exits[0]['stopping'])

    def test_interrupt_of_a_well_behaved_process_is_enough(self):
        s = self.stream('import signal,sys,time\n'
                        'def h(a,b):\n    sys.stdout.write(\'{"type":"result","terminal_reason":"aborted_streaming"}\\n\'); sys.stdout.flush(); sys.exit(0)\n'
                        'signal.signal(signal.SIGINT, h)\nprint("{}", flush=True)\ntime.sleep(60)')
        self.assertTrue(wait_for(lambda: self.lines))
        s.interrupt()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((self.exits[0]['code'], self.exits[0]['saw_result']), (0, True))


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_stream 2>&1 | tail -6
```

Expected: `ModuleNotFoundError: No module named 'agent_stream'`.

- [ ] **Step 3: Implement**

Create `app/agent_stream.py`:

```python
"""Один процес `claude -p` у режимі stream-json (спека A2, §4b): команда, рядки користувача в stdin, рядки подій зі stdout, зупинка. stdlib.

Модуль нічого не знає про пачки, дозволи й чати Deai: він запускає процес, віддає розібрані рядки в `on_line(obj)` і один раз
повідомляє про завершення в `on_exit(info)`. Лише задокументовані інтерфейси `claude`: прапори CLI, рядок `{"type":"user",…}` у stdin,
SIGINT. Недокументовані керувальні повідомлення (`control_request` тощо) не надсилаються ніколи.
"""
import json
import os
import re
import threading

import agent_proc

MAX_LINE = 16 * 1024 * 1024        # один рядок stdout (інструмент може повернути великий результат)
APPEND_PROMPT_MAX = 24000          # байтів у `--append-system-prompt`: нижче за найтісніший ліміт ОС (Windows — 32 767 знаків на всю команду)
EXIT_DRAIN_S = 1.0                 # скільки після виходу процесу чекаємо, поки читач вичитає останні рядки (там `result`)
PERM_SERVER = 'deai_perm'          # імʼя сервера мосту дозволів у `--mcp-config`
PERM_TOOL = 'approve'
PERM_TOOL_FULL = f'mcp__{PERM_SERVER}__{PERM_TOOL}'
VALUE_RE = re.compile(r'[A-Za-z0-9][A-Za-z0-9._:/\[\]-]{0,63}')     # модель, рівень міркування, id сесії: не прапор і не пробіл (ним користується й сховище)
MAX_IMAGE_B64 = 7_000_000                                            # знаків base64 в одному зображенні (≈5 МБ); число — для проходу по спеці
MAX_IMAGES = 20                                                      # зображень в одному рядку користувача
B64_RE = re.compile(r'[A-Za-z0-9+/]+={0,2}')
MODES = ('manual', 'acceptEdits', 'plan', 'auto')                    # `bypassPermissions` і `dontAsk` ніколи не пропонуємо
IMAGE_TYPES = ('image/png', 'image/jpeg', 'image/webp', 'image/gif')
HOOKS_OFF = '{"disableAllHooks":true}'


class StreamClosed(Exception):
    """У процес більше не записати (він завершився чи його зупинено)."""


def cap_prompt(text, limit=APPEND_PROMPT_MAX):
    """Текст для `--append-system-prompt` не довший за `limit` байтів UTF-8 (обрізання по межі знака, мітка в кінці)."""
    text = text if isinstance(text, str) else ''
    raw = text.encode('utf-8')
    if len(raw) <= limit:
        return text
    mark = '\n[…]'
    cut = raw[:limit - len(mark.encode('utf-8'))].decode('utf-8', 'ignore')
    return cut + mark


def build_flags(*, mode, mcp_config, model=None, effort=None, resume=None, hooks_off=True, append_prompt=None):
    """Прапори `claude` після імені програми. Режим, модель і рівень міркування — прапори КОЖНОГО запуску (спека A2): чат не покладається
    на режим CLI за замовчуванням. Значення перевіряються: рядок, що починається з `-`, не став би прапором."""
    if mode not in MODES:
        raise ValueError('bad-mode')
    for v in (model, effort):
        if v is not None and not (isinstance(v, str) and VALUE_RE.fullmatch(v)):
            raise ValueError('bad-value')
    if resume is not None and not (isinstance(resume, str) and VALUE_RE.fullmatch(resume)):
        raise ValueError('bad-session')
    flags = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages']
    if model:
        flags += ['--model', model]
    flags += ['--permission-mode', mode]
    if effort:
        flags += ['--effort', effort]
    if resume:
        flags += ['--resume', resume]
    flags += ['--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]
    if hooks_off:
        flags += ['--settings', HOOKS_OFF]
    if append_prompt:
        flags += ['--append-system-prompt', cap_prompt(append_prompt)]
    return flags


def mcp_config(servers, perm):
    """Вміст `--mcp-config`: сервери Deai (`[{name, command, args, env:[{name, value}]}]`) і міст дозволів `perm = {command, args, env:{…}}`.
    Не `--strict-mcp-config`: власні сервери дизайнера вантажаться, як у терміналі."""
    out = {}
    for s in servers or ():
        out[s['name']] = {'command': s['command'], 'args': list(s.get('args') or []),
                          'env': {e['name']: e['value'] for e in s.get('env') or [] if isinstance(e, dict) and 'name' in e}}
    out[PERM_SERVER] = {'command': perm['command'], 'args': list(perm.get('args') or []), 'env': dict(perm.get('env') or {})}
    return {'mcpServers': out}


def write_private_json(path, doc):
    """Файл конфігу лише для власника (у ньому секрет мосту): створюється одразу з правами 0600."""
    os.makedirs(os.path.dirname(path), mode=0o700, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(doc, f)


def user_line(content):
    """Рядок stdin (без кінцевого `\\n`): `content` — текст або список блоків `{"type":"text"}` / `{"type":"image","source":{base64…}}`.
    Інші блоки й чужі типи зображень — `ValueError('bad-content')`: у процес іде тільки те, що задокументовано."""
    if isinstance(content, str):
        blocks = content
    else:
        blocks, images = [], 0
        for b in content if isinstance(content, list) else ():
            if isinstance(b, dict) and b.get('type') == 'text' and isinstance(b.get('text'), str):
                blocks.append({'type': 'text', 'text': b['text']})
            elif isinstance(b, dict) and b.get('type') == 'image' and _image_ok(b.get('source')):
                images += 1
                if images > MAX_IMAGES:
                    raise ValueError('bad-content')
                blocks.append({'type': 'image', 'source': {'type': 'base64', 'media_type': b['source']['media_type'], 'data': b['source']['data']}})
            else:
                raise ValueError('bad-content')
        if not blocks:
            raise ValueError('bad-content')
    return json.dumps({'type': 'user', 'message': {'role': 'user', 'content': blocks}}, ensure_ascii=False)


def _image_ok(src):
    if not (isinstance(src, dict) and src.get('type') == 'base64' and src.get('media_type') in IMAGE_TYPES and isinstance(src.get('data'), str)):
        return False
    data = src['data']
    # довжину перевіряємо ДО будь-якого розбору, а розбір — регулярним виразом, не декодуванням: декодування подвоїло б памʼять
    return 0 < len(data) <= MAX_IMAGE_B64 and B64_RE.fullmatch(data) is not None


class Stream:
    """Процес + читач stdout + писар stdin. `on_line(obj)` кличеться з потоку читача для кожного розібраного JSON-обʼєкта; `on_exit(info)` — один
    раз, коли процес завершився (після того, як читач устиг вичитати хвіст, але не довше `EXIT_DRAIN_S`: нащадок може тримати кінець труби)."""

    def __init__(self, argv, env, cwd, log_path, on_line, on_exit, name='agent', interrupt_wait=agent_proc.INTERRUPT_WAIT_S,
                 grace=agent_proc.STOP_GRACE_S):
        self._on_line, self._on_exit = on_line, on_exit
        self._interrupt_wait, self._grace = interrupt_wait, grace
        self.session_id = None
        self.saw_init = False
        self.saw_result = False
        self.malformed = 0
        self.oversized = 0
        self.stopping = False                       # зупинку ініціювали ми (SIGINT чи закриття): вихід не збій
        self._wlock = threading.Lock()
        self._drained = threading.Event()
        self.resumed = False                        # ставить викликач: процес запущено з `--resume`
        self._name = name
        self.proc = agent_proc.Proc(argv, env, cwd, log_path)

    def start(self):
        """Запустити читача й спостерігача виходу (окремо від конструктора: викликач спершу запамʼятовує потік, потім дозволяє колбекам іти)."""
        threading.Thread(target=self._read, name=self._name + '-reader', daemon=True).start()
        threading.Thread(target=self._watch, name=self._name + '-exit', daemon=True).start()
        return self

    @property
    def pid(self):
        return self.proc.pid

    def alive(self):
        return self.proc.alive()

    def send(self, line):
        """Записати рядок користувача в stdin. Процес завершився чи канал закрито — `StreamClosed`."""
        data = (line + '\n').encode('utf-8')
        with self._wlock:
            if self.stopping and not self.proc.alive():
                raise StreamClosed()
            try:
                self.proc.popen.stdin.write(data)
                self.proc.popen.stdin.flush()
            except (OSError, ValueError) as e:       # ValueError: потік уже закрито
                raise StreamClosed() from e

    def interrupt(self):
        """Стоп ходу (SIGINT; далі SIGTERM групі й SIGKILL, якщо процес не вийшов)."""
        self.stopping = True
        self.proc.interrupt(self._interrupt_wait, self._grace)

    def stop(self):
        """Закриття: SIGTERM групі, SIGKILL після пільги, фонові оболонки прибрано."""
        self.stopping = True
        self.proc.stop(self._grace)

    def _read(self):
        stream = self.proc.popen.stdout
        try:
            while True:
                line = stream.readline(MAX_LINE + 1)
                if not line:
                    break
                if len(line) > MAX_LINE:             # рядок задовгий: вичитуємо до кінця й пропускаємо
                    self.oversized += 1
                    while line and not line.endswith(b'\n'):
                        line = stream.readline(MAX_LINE)
                    continue
                self._dispatch(line)
        except (OSError, ValueError):
            pass
        finally:
            self._drained.set()
            agent_proc._close(stream)               # читач — власник stdout: закриває, коли вичитав (EOF) чи впав

    def _dispatch(self, line):
        try:
            obj = json.loads(line)
        except ValueError:
            self.malformed += 1                       # не JSON (шум у stdout): рахуємо, не падаємо
            return
        if not isinstance(obj, dict):
            self.malformed += 1
            return
        if obj.get('type') == 'system' and obj.get('subtype') == 'init':
            self.saw_init = True
            if isinstance(obj.get('session_id'), str):
                self.session_id = obj['session_id']
        elif obj.get('type') == 'result':
            self.saw_result = True
        try:
            self._on_line(obj)
        except Exception:  # noqa: BLE001 — обробник не валить читача
            pass

    def _watch(self):
        """Процес завершився — навіть коли фоновий нащадок тримає його stdout (тоді читач EOF не побачив би ніколи)."""
        rc = self.proc.popen.wait()
        threading.Thread(target=agent_proc._close, args=(self.proc.popen.stdin,), name='agent-stdin-close', daemon=True).start()
        self._drained.wait(EXIT_DRAIN_S)
        info = {'code': rc, 'signal': -rc if rc < 0 else None, 'saw_init': self.saw_init, 'saw_result': self.saw_result,
                'stopping': self.stopping, 'malformed': self.malformed, 'oversized': self.oversized}
        try:
            self._on_exit(info)
        except Exception:  # noqa: BLE001
            pass
```

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_stream 2>&1 | tail -6
```

Expected: `Ran 24 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

Each flag guard, the value checks, the prompt cap, the config privacy, the image check and the reader bounds must be killed.

Rows: `stream-bypass-offered`, `stream-value-unchecked`, `stream-resume-unchecked`, `stream-hooks-flag-dropped`, `stream-prompt-uncapped`, `stream-cap-counts-characters`, `stream-config-not-private`, `stream-strict-mcp`, `stream-image-unchecked`, `stream-other-blocks-pass`, `stream-extra-fields-kept`, `stream-noise-not-counted`, `stream-line-cap-off`, `stream-exit-before-the-tail`, `stream-exit-held-by-a-descendant`, `stream-own-stop-looks-like-a-crash`, `stream-session-id-lost`, `stream-image-size-uncapped`, `stream-image-charset-unchecked`, `stream-image-count-uncapped`, `stream-handler-exception-kills-the-reader`, `stream-send-after-stop-writes`, `stream-interrupt-not-marked`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" stream-bypass-offered \
  stream-value-unchecked \
  stream-resume-unchecked \
  stream-hooks-flag-dropped \
  stream-prompt-uncapped \
  stream-cap-counts-characters \
  stream-config-not-private \
  stream-strict-mcp \
  stream-image-unchecked \
  stream-other-blocks-pass \
  stream-extra-fields-kept \
  stream-noise-not-counted \
  stream-line-cap-off \
  stream-exit-before-the-tail \
  stream-exit-held-by-a-descendant \
  stream-own-stop-looks-like-a-crash \
  stream-session-id-lost \
  stream-image-size-uncapped \
  stream-image-charset-unchecked \
  stream-image-count-uncapped \
  stream-handler-exception-kills-the-reader \
  stream-send-after-stop-writes \
  stream-interrupt-not-marked
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_stream 2>&1 | tail -6
git status --short
git diff --stat -- app/agent_stream.py \
  tests/test_agent_stream.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_stream.py \
  tests/test_agent_stream.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): stream-json driver for claude (flags, user lines, bounded line reader)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_stream.py \
  tests/test_agent_stream.py
```

---

### Task 3: Fake `claude` for every later test

**Dedicated reviewer: no**

**Files:**
- Create: `tests/fixtures/claude/fake_claude.py`, `tests/fixtures/claude/scenarios.py`, `tests/test_fake_claude.py`


A stdlib script that behaves like `claude -p` in stream-json mode, driven by a scenario file: it prints the shapes recorded in the 11.12 spike (`system/init` with every turn, `stream_event` deltas only when `--include-partial-messages` is present, `assistant` tool_use, `user` tool_result, `result`), answers `--version` and `auth status`, aborts a turn on SIGINT with `error_during_execution` / `aborted_streaming` and exits 0, prints `No conversation found` and exits 1 for a resume of an unknown session, can ignore SIGINT/SIGTERM, and, for a `tool` op with `permission`, starts the REAL `bin/deai-permission-mcp.py` from the `--mcp-config` it was given and calls `approve` like `claude` would (so the bridge is tested end to end). It records argv, env, `PATH`, its own pid, cwd, user lines, SIGTERM and bridge answers to a log. Scenario switches: `int_delay` (seconds the process needs to leave after SIGINT), `denials` (the `result` carries a refused call with private input, to prove it is stripped), and every `result` carries `modelUsage.<model>.contextWindow`. `scenarios.py` holds the scenario table and the helpers (`write_scenario`, `seam_argv` for `DEAI_AGENT_CLAUDE_CMD`, `install` for a PATH wrapper). The fixtures are already scrubbed: `<TASK>` instead of a path, a fixed UUID, no real account data (a test pins this).

The fake needs `bin/deai-permission-mcp.py` (Task 5) only for the scenarios that call the bridge; those are exercised in Tasks 5 and 8. Until then they are not run.

- [ ] **Step 1: Write the tests first**

Create `tests/test_fake_claude.py`:

```python
"""Фальшивий `claude` (`tests/fixtures/claude/`): сценарії вичищені від особистого, а сам він грає записані в спайку форми stream-json."""
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import scenarios  # noqa: E402

FAKE_DIR = os.path.join(HERE, 'fixtures', 'claude')


class Scrub(unittest.TestCase):
    def test_nothing_personal_in_the_fixtures(self):
        """Сценарії й сам фальшивий `claude` не мають шляху локальної машини, пошти справжнього акаунта чи справжнього UUID (крім фіксованого)."""
        text = ''
        for n in ('fake_claude.py', 'scenarios.py'):
            with open(os.path.join(FAKE_DIR, n), encoding='utf-8') as f:
                text += f.read()
        text += json.dumps(scenarios.SCENARIOS)
        self.assertEqual(re.findall(r'/Us' + r'ers/|/ho' + r'me/', text), [])
        emails = [m for m in re.findall(r'[\w.+-]+@[\w-]+\.[\w.]+', text) if not m.endswith('@example.invalid')]
        self.assertEqual(emails, [])
        uuids = set(re.findall(r'[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', text))
        self.assertEqual(uuids, {scenarios.SID})

    def test_every_scenario_is_valid_json_with_known_ops(self):
        ops = {n[3:] for n in dir(__import__('fake_claude').Fake) if n.startswith('op_')}
        for name, sc in scenarios.SCENARIOS.items():
            json.dumps(sc)
            self.assertTrue(sc['turns'], name)
            for turn in sc['turns']:
                for op in turn:
                    self.assertIn(op['op'], ops, name)


class Run(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        self.log = os.path.join(self.d, 'fake.log')

    def spawn(self, scenario, flags=()):
        argv = scenarios.seam_argv(scenarios.write_scenario(self.d, scenario), self.log) + list(flags)
        p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=self.d, text=True, bufsize=1)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        return p

    def turn(self, p, text='go'):
        p.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': text}}) + '\n')
        p.stdin.flush()
        out = []
        while True:
            line = p.stdout.readline()
            if not line:
                return out
            try:
                o = json.loads(line)
            except ValueError:
                out.append({'raw': line.strip()})
                continue
            out.append(o)
            if o.get('type') == 'result':
                return out

    def test_the_shapes_of_a_plain_turn(self):
        p = self.spawn('turn_text', ['-p', '--include-partial-messages', '--model', 'haiku', '--permission-mode', 'manual'])
        lines = self.turn(p)
        self.assertEqual([(o['type'], o.get('subtype')) for o in lines if o['type'] != 'stream_event'],
                         [('system', 'init'), ('assistant', None), ('user', None), ('assistant', None), ('result', 'success')])
        init = lines[0]
        self.assertEqual((init['model'], init['permissionMode'], init['session_id'], init['claude_code_version']), ('claude-haiku', 'default', scenarios.SID, '2.1.336'))
        deltas = [o['event']['delta'] for o in lines if o['type'] == 'stream_event']
        self.assertEqual([d['type'] for d in deltas], ['thinking_delta', 'text_delta', 'text_delta'])
        result = lines[-1]
        self.assertEqual((result['is_error'], result['terminal_reason'], result['stop_reason']), (False, 'completed', 'end_turn'))
        p.stdin.close()
        self.assertEqual(p.wait(5), 0)

    def test_without_the_partial_flag_there_are_no_stream_events_and_init_comes_with_every_turn(self):
        p = self.spawn('two_turns', ['-p'])
        one, two = self.turn(p, 'a'), self.turn(p, 'b')
        for lines in (one, two):
            self.assertNotIn('stream_event', [o['type'] for o in lines])
            self.assertEqual([o['subtype'] for o in lines if o['type'] == 'system'], ['init'])
        self.assertEqual([o['message']['content'][0]['text'] for o in one + two if o['type'] == 'assistant'], ['one', 'two'])

    def test_version_and_auth_status_like_the_real_cli(self):
        base = scenarios.seam_argv(scenarios.write_scenario(self.d, 'handshake'), self.log)
        out = subprocess.run(base + ['--version'], capture_output=True, text=True, timeout=10)
        self.assertEqual(out.stdout.strip(), '2.1.336 (Claude Code)')
        out = subprocess.run(base + ['auth', 'status'], capture_output=True, text=True, timeout=10)
        self.assertEqual((out.returncode, json.loads(out.stdout)['loggedIn']), (0, True))
        out = subprocess.run(scenarios.seam_argv(scenarios.write_scenario(self.d, {'logged_in': False, 'turns': [[]]}), self.log) + ['auth', 'status'],
                             capture_output=True, text=True, timeout=10)
        self.assertEqual((out.returncode, json.loads(out.stdout)['loggedIn']), (1, False))

    def test_sigint_in_a_long_turn_gives_the_aborted_result_and_exit_zero(self):
        p = self.spawn('long', ['-p'])
        p.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': 'go'}}) + '\n')
        p.stdin.flush()
        while json.loads(p.stdout.readline()).get('type') != 'assistant':
            pass
        p.send_signal(signal.SIGINT)
        res = json.loads(p.stdout.readline())
        self.assertEqual((res['type'], res['subtype'], res['is_error'], res['terminal_reason']), ('result', 'error_during_execution', True, 'aborted_streaming'))
        self.assertEqual(p.wait(5), 0)

    def test_sigint_while_idle_exits_quietly(self):
        p = self.spawn('handshake', ['-p'])
        time.sleep(0.3)
        p.send_signal(signal.SIGINT)
        self.assertEqual(p.wait(5), 0)

    def test_an_unknown_session_on_resume_prints_the_error_and_exits_before_init(self):
        p = self.spawn('gone', ['-p', '--resume', 'abc'])
        self.assertEqual(p.wait(5), 1)
        self.assertEqual(p.stdout.read(), '')
        self.assertIn('No conversation found', p.stderr.read())

    def test_resume_keeps_the_session_id(self):
        p = self.spawn('handshake', ['-p', '--resume', 'sess-9'])
        self.assertEqual(self.turn(p)[0]['session_id'], 'sess-9')

    def test_the_log_records_argv_env_cwd_and_the_user_lines(self):
        p = self.spawn('handshake', ['-p', '--model', 'x'])
        self.turn(p, 'ULTRA')
        rows = [json.loads(x) for x in open(self.log)]
        self.assertEqual([r['kind'] for r in rows], ['argv', 'env', 'path', 'pid', 'cwd', 'user'])
        self.assertEqual(rows[0]['msg'], ['-p', '--model', 'x'])
        self.assertIn('ULTRA', rows[5]['msg'])


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_fake_claude 2>&1 | tail -6
```

Expected: `ModuleNotFoundError: No module named 'scenarios'`.

- [ ] **Step 3: Implement**

Create `tests/fixtures/claude/fake_claude.py`:

```python
#!/usr/bin/env python3
"""Фальшивий `claude` для тестів (спека A9): говорить stream-json, грає сценарій, кличе справжній міст дозволів з `--mcp-config`. stdlib.

Запуск: `fake_claude.py <сценарій.json> [--log ФАЙЛ] [--bgpid ФАЙЛ] -- <прапори claude…>`. Усе до `--` — наше, решта — те, що бігун дав би справжньому
`claude` (воно записується в журнал: тести перевіряють прапори, оточення й промпт). Через PATH його викликає обгортка `install()` з `scenarios.py`.
Форми рядків — записані в спайку 11.12 (`system/init`, `stream_event`, `assistant`, `user`, `result`, `rate_limit_event`). Сценарій — див. `scenarios.py`.
"""
import json
import os
import signal
import subprocess
import sys
import time

SID = '00000000-0000-4000-8000-0000000000a1'


class Aborted(Exception):
    pass


def main():
    argv = sys.argv[1:]
    cut = argv.index('--') if '--' in argv else len(argv)
    own, flags = argv[:cut], argv[cut + 1:]
    scenario = json.load(open(own[0], encoding='utf-8'))
    opts = {own[i]: own[i + 1] for i in range(1, len(own) - 1, 2)}
    Fake(scenario, flags, opts.get('--log'), opts.get('--bgpid')).run()


class Fake:
    def __init__(self, scenario, flags, log, bgpid):
        self.sc, self.flags, self.logpath, self.bgpid = scenario, flags, log, bgpid
        self.cwd = os.getcwd()
        self.model = self.flag('--model')
        self.mode = self.flag('--permission-mode')
        self.resume = self.flag('--resume')
        self.sid = self.resume or scenario.get('sid') or SID
        self.rules = set()            # правила сесії від «allow always» (як справжній Claude Code: наступний виклик без запитання)
        self.bridge = None
        self.mid = 0
        self.turn = 0
        self.inited = False
        self.partial = '--include-partial-messages' in flags

    def flag(self, name):
        return self.flags[self.flags.index(name) + 1] if name in self.flags and self.flags.index(name) + 1 < len(self.flags) else None

    def log(self, kind, msg):
        if self.logpath:
            with open(self.logpath, 'a', encoding='utf-8') as f:
                f.write(json.dumps({'kind': kind, 'msg': msg}) + '\n')

    def emit(self, obj):
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()

    def sub(self, v):
        if isinstance(v, str):
            return v.replace('<TASK>', self.cwd)
        if isinstance(v, list):
            return [self.sub(x) for x in v]
        if isinstance(v, dict):
            return {k: self.sub(x) for k, x in v.items()}
        return v

    # ---------- рядки ----------

    def init(self):
        model = self.flag('--model')
        mode = 'default' if self.mode == 'manual' else self.mode
        obj = {'type': 'system', 'subtype': 'init', 'cwd': self.cwd, 'session_id': self.sid, 'tools': ['Read', 'Write', 'Bash', 'AskUserQuestion', 'mcp__deai__state'],
               'mcp_servers': [{'name': 'deai', 'status': 'connected'}], 'model': ('claude-' + model) if model else 'claude-default',
               'permissionMode': mode, 'slash_commands': ['compact', 'context', 'some-skill'], 'apiKeySource': 'none',
               'claude_code_version': '2.1.336', 'plugins': [{'name': 'x', 'path': '/p'}], 'agents': ['a']}
        obj.update(self.sc.get('init') or {})
        self.emit(obj)
        self.inited = True

    def assistant(self, blocks):
        self.mid += 1
        self.emit({'type': 'assistant', 'message': {'model': 'claude-x', 'id': f'msg_{self.mid}', 'role': 'assistant', 'content': blocks},
                   'parent_tool_use_id': None, 'session_id': self.sid})

    def delta(self, kind, key, text):
        if self.partial:
            self.emit({'type': 'stream_event', 'event': {'type': 'content_block_delta', 'index': 0, 'delta': {'type': kind, key: text}},
                       'session_id': self.sid, 'parent_tool_use_id': None})

    def tool_result(self, tid, text, error):
        block = {'type': 'tool_result', 'tool_use_id': tid, 'content': text}
        if error:
            block['is_error'] = True
        self.emit({'type': 'user', 'message': {'role': 'user', 'content': [block]}, 'parent_tool_use_id': None, 'session_id': self.sid})

    def result(self, abort=False, error=None, text='done'):
        usage = {'input_tokens': 4, 'cache_creation_input_tokens': 10, 'cache_read_input_tokens': 20, 'output_tokens': 16}
        obj = {'type': 'result', 'subtype': 'success', 'is_error': False, 'result': text, 'session_id': self.sid, 'total_cost_usd': 0.0123,
               'usage': usage, 'permission_denials': ([{'tool_name': 'Write', 'tool_use_id': 'toolu_9', 'tool_input': {'file_path': 'PRIVATE-MARKER', 'content': 'x'}}] if self.sc.get('denials') else []),
               'modelUsage': {'claude-default': {'inputTokens': 4, 'outputTokens': 16, 'costUSD': 0.0123, 'contextWindow': 200000, 'webSearchRequests': 0}}, 'terminal_reason': 'completed', 'stop_reason': 'end_turn', 'num_turns': 1}
        if abort:
            obj.update({'subtype': 'error_during_execution', 'is_error': True, 'terminal_reason': 'aborted_streaming', 'stop_reason': None})
        elif error:
            obj.update({'is_error': True, 'subtype': 'success', 'result': {'auth': 'Invalid API key · Please run /login', 'limit': '5-hour limit reached ∙ resets 3pm',
                                                                           'billing': 'Credit balance is too low', 'other': 'Something odd happened'}[error]})
        self.emit(obj)

    # ---------- міст дозволів ----------

    def start_bridge(self):
        cfg = json.load(open(self.flag('--mcp-config'), encoding='utf-8'))['mcpServers']['deai_perm']
        self.log('perm-tool', self.flag('--permission-prompt-tool'))
        env = dict(os.environ)
        env.update(cfg.get('env') or {})
        self.bridge = subprocess.Popen([cfg['command']] + cfg['args'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env, text=True, bufsize=1)
        self.rpc('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'fake', 'version': '0'}})
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'method': 'notifications/initialized'}) + '\n')
        self.bridge.stdin.flush()
        self.rpc('tools/list', {})

    def rpc(self, method, params):
        self.mid += 1
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': self.mid, 'method': method, 'params': params}) + '\n')
        self.bridge.stdin.flush()
        while True:
            line = self.bridge.stdout.readline()
            if not line:
                raise RuntimeError('bridge gone')
            msg = json.loads(line)
            if msg.get('id') == self.mid:
                return msg

    def ask_bridge(self, name, inp, tid):
        if self.bridge is None:
            self.start_bridge()
        msg = self.rpc('tools/call', {'name': 'approve', 'arguments': {'tool_name': name, 'input': inp, 'tool_use_id': tid}})
        content = msg['result']['content']
        self.log('bridge:' + tid, {'blocks': len(content), 'keys': sorted(msg['result']), 'body': json.loads(content[0]['text'])})
        return json.loads(content[0]['text'])

    # ---------- хід ----------

    def op_text(self, op):
        for c in op['chunks']:
            self.delta('text_delta', 'text', c)
        self.assistant([{'type': 'text', 'text': ''.join(op['chunks'])}])

    def op_thinking(self, op):
        self.delta('thinking_delta', 'thinking', op['text'])

    def op_sleep(self, op):
        time.sleep(op['s'])

    def op_wait(self, op):
        while True:
            time.sleep(0.05)

    def op_crash(self, op):
        os._exit(3)

    def op_raw(self, op):
        sys.stdout.write(op['data'] + '\n')
        sys.stdout.flush()

    def op_huge(self, op):
        self.emit({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': 'x' * op['size']}]}})

    def op_unknown(self, op):
        self.emit({'type': op['type'], 'x': 1})

    def op_account(self, op):
        self.emit({'type': 'system', 'subtype': 'account_info', 'email': 'ACCOUNT-MARKER@example.invalid', 'org': 'ACCOUNT-ORG'})
        self.emit({'type': 'system', 'subtype': 'hook_started', 'hook_name': 'x'})

    def op_rate(self, op):
        self.emit({'type': 'rate_limit_event', 'rate_limit_info': {'status': op.get('status', 'allowed'), 'resetsAt': 1796985000, 'rateLimitType': 'five_hour'}})

    def op_bgshell(self, op):
        if op.get('hold'):                     # нащадок у своїй сесії, що ігнорує SIGTERM і тримає наш stdout
            code = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(300)'
            p = subprocess.Popen([sys.executable, '-B', '-c', code], start_new_session=True, stdout=sys.stdout.fileno())
        else:
            p = subprocess.Popen(['sleep', '300'], start_new_session=True, stdout=subprocess.DEVNULL)
        if self.bgpid:
            open(self.bgpid, 'w').write(str(p.pid))

    def op_result(self, op):
        self.result(error=op['error'])
        self.skip_result = True

    def op_no_result(self, op):
        sys.exit(0)

    def op_tool(self, op):
        name, inp, tid = op['name'], op['input'], op['id']
        self.assistant([{'type': 'tool_use', 'id': tid, 'name': name, 'input': inp}])
        if op.get('permission') and name not in self.rules:
            body = self.ask_bridge(name, inp, tid)
            if body['behavior'] == 'deny':
                self.tool_result(tid, body['message'], True)
                return
            for rule in body.get('updatedPermissions') or ():
                if rule.get('destination') == 'session':
                    self.rules.update(r['toolName'] for r in rule['rules'])
        self.tool_result(tid, op.get('result', 'ok'), op.get('is_error', False))

    def op_ask(self, op):
        tid = op['id']
        inp = {'questions': op['questions']}
        self.assistant([{'type': 'tool_use', 'id': tid, 'name': 'AskUserQuestion', 'input': inp}])
        body = self.ask_bridge('AskUserQuestion', inp, tid)
        self.tool_result(tid, json.dumps(body.get('updatedInput', {}).get('answers')) if body['behavior'] == 'allow' else body['message'], body['behavior'] == 'deny')

    # ---------- головний цикл ----------

    def run(self):
        self.skip_result = False
        if self.flags[:1] == ['--version']:
            print(self.sc.get('version', '2.1.336 (Claude Code)'))
            return
        if self.flags[:2] == ['auth', 'status']:              # справжній `claude auth status`: JSON, із поштою акаунта (її ніхто не мусить показувати)
            logged = self.sc.get('logged_in', True)
            print(json.dumps({'loggedIn': logged, 'authMethod': 'claude.ai' if logged else None, 'email': 'ACCOUNT-MARKER@example.invalid'}))
            sys.exit(0 if logged else 1)
        self.log('argv', self.flags)
        self.log('env', sorted(os.environ))
        self.log('path', os.environ.get('PATH', ''))
        self.log('pid', os.getpid())
        self.log('cwd', self.cwd)
        if self.resume and self.sc.get('resume') == 'gone':
            sys.stderr.write(f'No conversation found with session ID: {self.resume}\n')
            sys.exit(1)

        def on_int(_s, _f):
            if not self.sc.get('ignore_int'):
                time.sleep(self.sc.get('int_delay', 0))          # `claude` скидає сесію на диск, перш ніж вийти
                raise Aborted()

        def on_term(_s, _f):
            self.log('term', 'SIGTERM')
            sys.exit(143)
        signal.signal(signal.SIGINT, on_int)
        signal.signal(signal.SIGTERM, signal.SIG_IGN if self.sc.get('ignore_term') else on_term)
        if self.sc.get('init_at') == 'start':
            self.init()
        turns = self.sc['turns']
        try:
            while True:
                line = sys.stdin.readline()
                if not line:
                    return
                self.log('user', line.rstrip('\n'))
                ops = turns[min(self.turn, len(turns) - 1)]
                self.turn += 1
                self.skip_result = False
                try:
                    self.run_turn_ops(ops)
                except Aborted:
                    self.result(abort=True)
                    sys.exit(0)
        except Aborted:
            sys.exit(0)                        # SIGINT, коли хід не йде: тихий вихід

    def run_turn_ops(self, ops):
        if self.sc.get('init_at', 'turn') == 'turn':
            self.init()
        for op in ops:
            getattr(self, 'op_' + op['op'])(self.sub(op))
            if self.skip_result:
                return
        self.result()


if __name__ == '__main__':
    main()
```

Create `tests/fixtures/claude/scenarios.py`:

```python
"""Сценарії фальшивого `claude` (спека A9) і допоміжні функції, що ставлять його в тест. Написані вручну за формами спайку 11.12 і вже очищені:
`<TASK>` замість шляху, фіксований id сесії, жодної пошти справжнього акаунта (маркер `ACCOUNT-MARKER` лише в сценарії `account` — перевірка, що він не просочується).

Сценарій — JSON: `turns` (хід за ходом; i-й рядок користувача грає i-й хід, останній повторюється), `init` (перекриття полів `system/init`), `init_at`
(`turn` — типово — чи `start`), `resume` (`gone`: сесії нема), `ignore_int`, `ignore_term`, `int_delay` (секунд до виходу після SIGINT), `denials` (у `result` є відмовлені виклики). Дії ходу: `text`, `thinking`, `tool` (`permission: true` кличе міст),
`ask`, `wait` (до SIGINT), `sleep`, `crash`, `no_result`, `raw`, `huge`, `unknown`, `account`, `rate`, `bgshell`, `result` (помилка ходу).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
FAKE = os.path.join(HERE, 'fake_claude.py')
SID = '00000000-0000-4000-8000-0000000000a1'


def text(*chunks):
    return {'op': 'text', 'chunks': list(chunks)}


def write_tool(tid='toolu_1', name='Write', path='<TASK>/a.css', permission=True):
    return {'op': 'tool', 'id': tid, 'name': name, 'input': {'file_path': path, 'content': 'x'}, 'permission': permission, 'result': 'File created'}


QUESTIONS = [{'question': 'Which style?', 'header': 'Style', 'multiSelect': False,
              'options': [{'label': 'accent', 'description': 'solid'}, {'label': 'ghost', 'description': 'outline'}]},
             {'question': 'Where?', 'header': 'Where', 'multiSelect': True,
              'options': [{'label': 'header', 'description': ''}, {'label': 'footer', 'description': ''}]}]

SCENARIOS = {
    'handshake': {'turns': [[text('Hello')]]},
    'turn_text': {'turns': [[{'op': 'thinking', 'text': 'hmm'}, {'op': 'tool', 'id': 'toolu_r', 'name': 'Read', 'input': {'file_path': '<TASK>/index.html'}, 'result': 'html'},
                             text('Done ', 'it')]]},
    'init_start': {'init_at': 'start', 'turns': [[text('Hello')]]},
    'perm_slow': {'turns': [[write_tool(), {'op': 'sleep', 's': 1.5}, text('ok')]]},
    'slow_abort': {'int_delay': 0.6, 'turns': [[text('x'), {'op': 'wait'}]]},
    'denials': {'denials': True, 'turns': [[text('x')]]},
    'two_turns': {'turns': [[text('one')], [text('two')]]},
    'perm_write': {'turns': [[write_tool(), text('ok')]]},
    'perm_two_writes': {'turns': [[write_tool('toolu_1'), write_tool('toolu_2', path='<TASK>/b.css'), text('ok')]]},
    'perm_outside': {'turns': [[write_tool(path='/etc/deai-outside.txt'), text('ok')]]},
    'perm_deai': {'turns': [[{'op': 'tool', 'id': 'toolu_d', 'name': 'mcp__deai__state', 'input': {}, 'permission': True, 'result': 'state'}, text('ok')]]},
    'perm_flow_edit': {'turns': [[{'op': 'tool', 'id': 'toolu_f', 'name': 'mcp__deai__flow_edit', 'input': {'x': 1}, 'permission': True, 'result': 'edited'}, text('ok')]]},
    'perm_two_turns': {'turns': [[write_tool('toolu_1'), text('one')], [write_tool('toolu_2', path='<TASK>/b.css'), text('two')]]},
    'ask': {'turns': [[{'op': 'ask', 'id': 'toolu_q', 'questions': QUESTIONS}, text('ok')]]},
    'long': {'turns': [[text('start'), {'op': 'wait'}], [text('after')]]},
    'long_perm': {'turns': [[write_tool(), {'op': 'wait'}], [text('after')]]},
    'crash': {'turns': [[text('x'), {'op': 'crash'}]]},
    'no_result': {'turns': [[text('x'), {'op': 'no_result'}]]},
    'auth_error': {'turns': [[{'op': 'result', 'error': 'auth'}]]},
    'limit_error': {'turns': [[{'op': 'rate', 'status': 'rejected'}, {'op': 'result', 'error': 'limit'}]]},
    'billing_error': {'turns': [[{'op': 'result', 'error': 'billing'}]]},
    'rate_then_odd': {'turns': [[{'op': 'rate', 'status': 'rejected'}, text('x')], [{'op': 'result', 'error': 'other'}]]},
    'odd_error': {'turns': [[{'op': 'result', 'error': 'other'}]]},
    'rate_other': {'turns': [[{'op': 'rate', 'status': 'rejected'}, {'op': 'result', 'error': 'other'}]]},
    'slow_turn': {'turns': [[text('x'), {'op': 'sleep', 's': 0.8}]]},
    'gone': {'resume': 'gone', 'turns': [[text('x')]]},
    'noise': {'turns': [[{'op': 'raw', 'data': 'not json'}, {'op': 'raw', 'data': '[1,2]'}, {'op': 'unknown', 'type': 'zzz'}, {'op': 'huge', 'size': 3000},
                         {'op': 'account'}, text('ok')]]},
    'bg_shell': {'turns': [[{'op': 'bgshell'}, {'op': 'wait'}]]},
    'bg_crash': {'turns': [[{'op': 'bgshell'}, {'op': 'sleep', 's': 0.4}, {'op': 'crash'}]]},
    'bg_hold': {'turns': [[{'op': 'bgshell', 'hold': True}, {'op': 'wait'}]]},
    'init_other_model': {'init': {'model': 'claude-other'}, 'turns': [[text('x')]]},
    'init_other_mode': {'init': {'permissionMode': 'bypassPermissions'}, 'turns': [[text('x')]]},
    'ignore_int': {'ignore_int': True, 'turns': [[{'op': 'wait'}]]},
    'ignore_both': {'ignore_int': True, 'ignore_term': True, 'turns': [[{'op': 'wait'}]]},
}


def write_scenario(dirpath, name_or_dict):
    """Записує сценарій у `dirpath` і повертає шлях."""
    doc = SCENARIOS[name_or_dict] if isinstance(name_or_dict, str) else name_or_dict
    path = os.path.join(dirpath, (name_or_dict if isinstance(name_or_dict, str) else 'custom') + '.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(doc, f)
    return path


def seam_argv(scenario_path, log, bgpid=None):
    """Початок команди для `Deps.launch_argv` / `DEAI_AGENT_CLAUDE_CMD`: бігун допише прапори `claude` після `--`."""
    argv = [sys.executable, '-B', FAKE, scenario_path, '--log', log]
    if bgpid:
        argv += ['--bgpid', bgpid]
    return argv + ['--']


def install(bindir, scenario_path, log):
    """Ставить виконуваний `claude` у `bindir` (обгортка над фальшивим): так його знаходить справжній пошук у PATH. Повертає шлях."""
    os.makedirs(bindir, exist_ok=True)
    path = os.path.join(bindir, 'claude')
    with open(path, 'w', encoding='utf-8') as f:
        f.write('#!/bin/sh\nexec "%s" -B "%s" "%s" --log "%s" -- "$@"\n' % (sys.executable, FAKE, scenario_path, log))
    os.chmod(path, 0o755)
    return path
```

After creating the fake, make it executable: `chmod +x tests/fixtures/claude/fake_claude.py` (the helpers call it through the Python interpreter, so the bit is a convenience only).


- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_fake_claude 2>&1 | tail -6
```

Expected: `Ran 10 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

The fixture-scrub guards must be killed (a planted email, local path, real UUID or unknown op turns `Scrub` red).

Rows: `fixture-has-an-email`, `fixture-has-a-local-path`, `fixture-has-a-real-uuid`, `fixture-has-an-unknown-op`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fixture-has-an-email \
  fixture-has-a-local-path \
  fixture-has-a-real-uuid \
  fixture-has-an-unknown-op
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_fake_claude 2>&1 | tail -6
git status --short
git diff --stat -- tests/fixtures/claude/fake_claude.py \
  tests/fixtures/claude/scenarios.py \
  tests/test_fake_claude.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- tests/fixtures/claude/fake_claude.py \
  tests/fixtures/claude/scenarios.py \
  tests/test_fake_claude.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): scripted fake claude for stream-json tests" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/claude/fake_claude.py \
  tests/fixtures/claude/scenarios.py \
  tests/test_fake_claude.py
```

---

### Task 4: Bridge policy and response builder

**Dedicated reviewer: yes**

**Files:**
- Create: `app/agent_policy.py`, `tests/test_agent_policy.py`


Pure functions, no I/O. `decide(req, task_dir, always)` returns a route: `auto` (a listed read-only Deai tool, or a tool the designer chose «Завжди для цього» for, never for a path outside the task), `question` (`AskUserQuestion`), or `card`. **The bridge never denies on its own** (spec 08833de1): a write outside the task is shown on a card marked `outside`, and the designer decides. `describe` builds the card (kind, cleaned target, `outside`, `truncated` + `full` text for a long command, URL or any other tool, the three buttons). A tool that is neither a file nor a command (`mcp__mail__send`, `ExitPlanMode`, `Task`) shows WHAT it was given: `full` is its input as JSON (cleaned, 4000 characters), `target` a short preview (for `ExitPlanMode` the plan itself). A `~` in a path is expanded before the inside check (Claude Code expands it too), so `Write ~/.zshrc` is a card marked `outside`, never an auto-allow. `TOOL_NAME_RE` (tool names of the «Завжди» rule) lives here and is used by the store. The response builder returns exactly what `claude` accepts back from a permission-prompt tool: one MCP text block holding JSON, `allow` with `updatedInput`, `allow_always` adding one session-scoped `addRules` entry by tool name, `deny` with a message. `AskUserQuestion` answers become `updatedInput {questions, answers}` keyed by the question text; a single choice is exactly an option XOR a custom text, a multi choice joins the labels with `", "`. UI modes map to `--permission-mode`: `ask`→`manual`, `edits`→`acceptEdits`, `plan`, `auto`; the default is `acceptEdits`; no bypass mode exists.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_policy.py`:

```python
"""Політика мосту дозволів і будівник відповідей (`app/agent_policy.py`): що канвас дозволяє сам, що йде до людини, як будується відповідь."""
import json
import os
import shutil
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_policy as ap  # noqa: E402


def req(name, inp=None, uid='toolu_1'):
    return {'tool_name': name, 'input': inp if inp is not None else {}, 'tool_use_id': uid}


class Base(unittest.TestCase):
    def setUp(self):
        self.task = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.task, True)

    def d(self, r, always=()):
        return ap.decide(r, task_dir=self.task, always=always)


class Routes(Base):
    def test_listed_deai_tools_are_allowed_without_a_card(self):
        for name in sorted(ap.AUTO_TOOLS):
            self.assertEqual(self.d(req(f'mcp__deai__{name}'))['route'], 'auto', name)

    def test_unlisted_deai_tools_ask(self):
        for name in ('flow_edit', 'iteration_new', 'shoot', 'sync', 'publish', 'unknown'):
            self.assertEqual(self.d(req(f'mcp__deai__{name}'))['route'], 'card', name)

    def test_another_server_with_the_same_tool_name_asks(self):
        self.assertEqual(self.d(req('mcp__evil__state'))['route'], 'card')
        self.assertEqual(self.d(req('state'))['route'], 'card')

    def test_the_bridge_never_denies_on_its_own(self):
        for r in (req('Write', {'file_path': '/etc/hosts'}), req('Bash', {'command': 'rm -rf /'}), req('WebFetch', {'url': 'http://x'}), req('Whatever')):
            self.assertIn(self.d(r)['route'], ('card', 'auto'))
        self.assertEqual(self.d(req('Write', {'file_path': '/etc/hosts'}))['route'], 'card')

    def test_a_write_inside_the_task_is_never_auto_by_itself(self):
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a.css')}))['route'], 'card')

    def test_the_always_rule_is_by_tool_name_and_only_inside_the_task(self):
        inside = req('Write', {'file_path': os.path.join(self.task, 'a.css')})
        self.assertEqual(self.d(inside, always={'Write'}), {'route': 'auto', 'why': 'always'})
        self.assertEqual(self.d(req('Edit', {'file_path': os.path.join(self.task, 'a.css')}), always={'Write'})['route'], 'card')
        self.assertEqual(self.d(req('Write', {'file_path': '/etc/hosts'}), always={'Write'})['route'], 'card')
        link = os.path.join(self.task, 'ln')
        os.symlink('/etc', link)
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(link, 'hosts')}), always={'Write'})['route'], 'card')
        self.assertEqual(self.d(req('Bash', {'command': 'npm test'}), always={'Bash'})['route'], 'auto')

    def test_the_question_tool_is_never_auto_and_never_a_file_card(self):
        q = {'questions': [{'question': 'Q?', 'options': [{'label': 'a'}]}]}
        for always in ((), {'AskUserQuestion'}):
            d = self.d(req('AskUserQuestion', q), always=always)
            self.assertEqual(d['route'], 'question')
            self.assertEqual(d['ask']['questions'][0]['key'], 'question_0')
        with self.assertRaises(ap.PolicyError):
            self.d(req('AskUserQuestion', {}))
        with self.assertRaises(ap.PolicyError):
            self.d(req('AskUserQuestion', {'questions': [{'options': []}]}))


class Cards(Base):
    def card(self, r):
        return self.d(r)['card']

    def test_edit_inside_is_relative_and_outside_is_flagged(self):
        c = self.card(req('Edit', {'file_path': os.path.join(self.task, 'iterations', 'it1', 'styles.css')}))
        self.assertEqual((c['what'], c['target'], c['outside']), ('edit', os.path.join('iterations', 'it1', 'styles.css'), False))
        c = self.card(req('Write', {'file_path': '/etc/hosts'}))
        self.assertEqual((c['target'], c['outside']), ('/etc/hosts', True))
        c = self.card(req('Write', {'file_path': 'rel/a.css'}))
        self.assertEqual((c['target'], c['outside']), (os.path.join('rel', 'a.css'), False))
        self.assertTrue(self.card(req('Write', {'file_path': '../x.css'}))['outside'])

    def test_a_symlink_inside_the_task_that_leads_out_is_outside(self):
        os.symlink('/etc', os.path.join(self.task, 'ln'))
        self.assertTrue(self.card(req('Edit', {'file_path': os.path.join(self.task, 'ln', 'hosts')}))['outside'])

    def test_kinds(self):
        self.assertEqual(self.card(req('Bash', {'command': 'npm test'}))['what'], 'run')
        self.assertEqual(self.card(req('WebFetch', {'url': 'https://example.com/x'}))['target'], 'https://example.com/x')
        self.assertEqual(self.card(req('WebSearch', {'query': 'q'}))['what'], 'open')
        self.assertEqual(self.card(req('Read', {'file_path': '/etc/hosts'}))['outside'], True)
        self.assertEqual((self.card(req('Glob', {}))['what'], self.card(req('Glob', {}))['outside']), ('read', False))
        c = self.card(req('mcp__deai__flow_edit', {'x': 1}))
        self.assertEqual((c['what'], c['tool'], c['server']), ('other', 'mcp__deai__flow_edit', 'deai'))
        self.assertEqual(self.card(req('Task'))['what'], 'other')

    def test_an_other_tool_shows_what_it_was_given(self):
        c = self.card(req('mcp__mail__send', {'to': 'a@example.invalid', 'body': 'Привіт'}))
        self.assertEqual((c['what'], c['server'], c['truncated']), ('other', 'mail', False))
        self.assertIn('mcp__mail__send', c['target'])
        self.assertIn('a@example.invalid', c['target'])
        self.assertEqual(json.loads(c['full']), {'to': 'a@example.invalid', 'body': 'Привіт'})
        c = self.card(req('ExitPlanMode', {'plan': 'Step one\nStep two'}))
        self.assertEqual((c['target'], c['full']), ('Step one\nStep two', 'Step one\nStep two'))
        c = self.card(req('Task', {'prompt': 'x' * 900}))
        self.assertEqual((len(c['target']), c['truncated']), (ap.TARGET_MAX, True))
        self.assertIn('x' * 900, c['full'])
        c = self.card(req('Task', {'prompt': 'a\x00b' + 'y' * 5000}))
        self.assertNotIn('\x00', c['full'])
        self.assertLessEqual(len(c['full']), ap.TEXT_MAX)
        c = self.card(req('Whatever'))
        self.assertEqual((c['target'], c['truncated'], 'full' in c), ('Whatever', False, False))

    def test_a_tilde_path_is_expanded_before_the_inside_check(self):
        home = os.path.expanduser('~')
        c = self.card(req('Write', {'file_path': '~/.zshrc'}))
        self.assertEqual((c['outside'], c['target']), (True, os.path.join(home, '.zshrc')))
        self.assertEqual(self.d(req('Write', {'file_path': '~/.zshrc'}), always={'Write'})['route'], 'card')
        self.assertEqual(self.card(req('Read', {'file_path': '~'}))['outside'], True)
        self.assertEqual(self.card(req('Write', {'file_path': 'sub/~/a.css'}))['outside'], False)

    def test_buttons_are_the_three_kinds_only(self):
        self.assertEqual(self.card(req('Write'))['options'], ['allow_once', 'allow_always', 'reject_once'])

    def test_target_is_cleaned_and_capped_and_a_long_command_is_kept_in_full(self):
        c = self.card(req('Bash', {'command': 'ls\x00‮' + 'x' * 500}))
        self.assertNotIn('\x00', c['target'])
        self.assertNotIn('‮', c['target'])
        self.assertLessEqual(len(c['target']), ap.TARGET_MAX)
        cmd = 'echo ' + 'x' * 300 + ' && rm -rf build'
        c = self.card(req('Bash', {'command': cmd}))
        self.assertEqual(len(c['target']), ap.TARGET_MAX)
        self.assertIs(c['truncated'], True)
        self.assertEqual(c['full'], cmd)
        url = self.card(req('WebFetch', {'url': 'https://example.com/' + 'a' * 300}))
        self.assertTrue(url['truncated'] and url['full'].endswith('a'))

    def test_short_command_is_not_truncated_and_full_is_cleaned_and_capped(self):
        c = self.card(req('Bash', {'command': 'ls'}))
        self.assertEqual((c['truncated'], c['full']), (False, 'ls'))
        big = self.card(req('Bash', {'command': 'x' * 9000}))
        self.assertTrue(big['truncated'])
        self.assertEqual(len(big['full']), ap.TEXT_MAX)
        self.assertNotIn('\x00', self.card(req('Bash', {'command': 'a' * 250 + '\x00b'}))['full'])

    def test_edit_cards_have_no_full_text(self):
        c = self.card(req('Write', {'file_path': '/etc/hosts'}))
        self.assertNotIn('full', c)
        self.assertIs(c['truncated'], False)

    def test_parse_request(self):
        self.assertEqual(ap.parse_request({'tool_name': 'Write', 'input': {'a': 1}, 'tool_use_id': 'toolu_1'}), req('Write', {'a': 1}))
        self.assertEqual(ap.parse_request({'tool_name': 'Write'})['input'], {})
        for bad in (None, [], {}, {'tool_name': ''}, {'tool_name': 5}, {'tool_name': 'W', 'input': 'x'}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.parse_request(bad)


class Responses(unittest.TestCase):
    def test_allow_deny_and_always_shapes(self):
        self.assertEqual(ap.allow({'a': 1}), {'behavior': 'allow', 'updatedInput': {'a': 1}})
        self.assertEqual(ap.deny('no'), {'behavior': 'deny', 'message': 'no'})
        a = ap.allow_always({'a': 1}, 'Write')
        self.assertEqual(a['updatedInput'], {'a': 1})
        self.assertEqual(a['updatedPermissions'], [{'type': 'addRules', 'rules': [{'toolName': 'Write'}], 'behavior': 'allow', 'destination': 'session'}])
        self.assertEqual({r['destination'] for r in a['updatedPermissions']}, {'session'})

    def test_the_mcp_result_is_one_text_block_without_structured_content(self):
        for body in (ap.allow({'a': 1}), ap.deny('x'), ap.allow_always({}, 'Bash')):
            r = ap.mcp_result(body)
            self.assertEqual(list(r), ['content'])
            self.assertEqual(len(r['content']), 1)
            self.assertEqual(r['content'][0]['type'], 'text')
            self.assertEqual(json.loads(r['content'][0]['text']), body)

    def test_deny_message_is_cleaned_and_capped(self):
        self.assertNotIn('\x00', ap.deny('a\x00b')['message'])
        self.assertLessEqual(len(ap.deny('x' * 900)['message']), 500)

    def test_clean_text_and_modes(self):
        self.assertEqual(ap.clean_text('a\x00b​c\nd'), 'abc\nd')
        self.assertEqual(len(ap.clean_text('x' * 5000)), 4000)
        self.assertEqual(sorted(ap.UI_MODES.values()), ['acceptEdits', 'auto', 'manual', 'plan'])
        for bad in ('bypassPermissions', 'dontAsk', 'default'):
            self.assertNotIn(bad, ap.MODE_VALUES)
        self.assertEqual(ap.DEFAULT_MODE, 'acceptEdits')


QS = {'questions': [{'question': 'Style?', 'header': 'S', 'multiSelect': False, 'options': [{'label': 'a', 'description': 'A'}, {'label': 'b'}]},
                    {'question': 'Where?', 'header': 'W', 'multiSelect': True, 'options': [{'label': 'h'}, {'label': 'f'}]}]}


class Questions(unittest.TestCase):
    def setUp(self):
        self.ask = ap.parse_ask(QS)

    def test_parse(self):
        self.assertEqual([(q['key'], q['label'], q['multi'], q['custom'], [o['value'] for o in q['options']]) for q in self.ask['questions']],
                         [('question_0', 'Style?', False, True, ['a', 'b']), ('question_1', 'Where?', True, True, ['h', 'f'])])
        self.assertEqual(self.ask['questions'][0]['options'][0], {'value': 'a', 'label': 'a', 'description': 'A'})
        self.assertEqual(self.ask['raw'], QS['questions'])

    def test_a_single_choice_takes_exactly_one_of_an_option_or_other(self):
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'a', 'question_1': ['h']}), {'Style?': 'a', 'Where?': 'h'})
        self.assertEqual(ap.build_answers(self.ask, {'question_0_custom': ' mine ', 'question_1': ['h']})['Style?'], 'mine')
        for bad in ({'question_1': ['h']}, {'question_0': 'a', 'question_0_custom': 'x', 'question_1': ['h']}, {'question_0': 'zzz', 'question_1': ['h']},
                    {'question_0': ['a'], 'question_1': ['h']}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answers(self.ask, bad)

    def test_a_multi_choice_joins_labels_and_appends_other(self):
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'b', 'question_1': ['h', 'f']})['Where?'], 'h, f')
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'b', 'question_1': ['h'], 'question_1_custom': 'sidebar'})['Where?'], 'h, sidebar')
        self.assertEqual(ap.build_answers(self.ask, {'question_0': 'b', 'question_1_custom': 'sidebar'})['Where?'], 'sidebar')
        for bad in ({'question_0': 'b'}, {'question_0': 'b', 'question_1': 'h'}, {'question_0': 'b', 'question_1': ['h', 'zzz']}):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answers(self.ask, bad)
        with self.assertRaises(ap.PolicyError):
            ap.build_answers(self.ask, None)

    def test_the_allow_body_carries_the_questions_as_received_and_the_answers(self):
        body = ap.answer_body(self.ask, {'question_0': 'a', 'question_1': ['f']})
        self.assertEqual(body, {'behavior': 'allow', 'updatedInput': {'questions': QS['questions'], 'answers': {'Style?': 'a', 'Where?': 'f'}}})

    def test_other_text_is_cleaned_and_capped(self):
        out = ap.build_answers(self.ask, {'question_0_custom': 'a\x00b' + 'x' * 5000, 'question_1': ['h']})['Style?']
        self.assertNotIn('\x00', out)
        self.assertEqual(len(out), 4000)


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_policy 2>&1 | tail -6
```

Expected: `ModuleNotFoundError: No module named 'agent_policy'`.

- [ ] **Step 3: Implement**

Create `app/agent_policy.py`:

```python
"""Політика мосту дозволів і будівник відповідей (спека A3). Чисті функції: нічого не запускають, не пишуть, не читають мережу. stdlib.

Запит мосту — `{tool_name, input, tool_use_id}`. Міст НІКОЛИ не відмовляє сам: автоматично дозволено лише короткий список інструментів
`deai` і те, що дизайнер уже дозволив «Завжди для цього» в цьому чаті; усе інше (і шляхи поза задачею з позначкою) доходить до людини.
`AskUserQuestion` не йде крізь файлову політику: це картка питання.
"""
import json
import os
import re
import unicodedata

#: Режими композера → `--permission-mode` (`bypassPermissions` і `dontAsk` не пропонуємо).
UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto'}
MODE_VALUES = frozenset(UI_MODES.values())
DEFAULT_MODE = 'acceptEdits'
#: Інструменти `deai`, які канвас дозволяє сам (читання й відповіді на піни). `flow_edit`, `iteration_new`, `shoot`, `sync`, `publish` питають.
AUTO_TOOLS = frozenset({'state', 'guide', 'comments', 'flow_edits', 'tasks', 'pages', 'shot', 'comment_reply', 'comment_resolve',
                        'heartbeat', 'show'})
AUTO_SERVER = 'deai'
#: Імʼя інструмента в правилі «Завжди для цього» (звичайні й `mcp__сервер__інструмент`).
TOOL_NAME_RE = re.compile(r'[A-Za-z0-9_.:-]{1,200}')
TOOL_RE = re.compile(r'mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_]+)')
BUTTON_KINDS = ('allow_once', 'allow_always', 'reject_once')
EDIT_TOOLS = frozenset({'Write', 'Edit', 'MultiEdit', 'NotebookEdit'})
READ_TOOLS = frozenset({'Read', 'Glob', 'Grep', 'LS', 'NotebookRead'})
RUN_TOOLS = frozenset({'Bash', 'BashOutput', 'KillShell'})
OPEN_TOOLS = frozenset({'WebFetch', 'WebSearch'})
QUESTION_TOOL = 'AskUserQuestion'
TARGET_MAX = 200
TEXT_MAX = 4000
SKIP_MESSAGE = 'The designer skipped the question.'
DECLINE_MESSAGE = 'The designer declined this action.'
STOP_MESSAGE = 'Stopped by the designer'
UNREACHABLE_MESSAGE = 'Deai could not ask the designer'


class PolicyError(ValueError):
    pass


def clean_text(s, cap=TEXT_MAX):
    """Без керівних і форматних знаків (Unicode `Cc`/`Cf`, крім переносу рядка), не довше `cap`."""
    s = ''.join(ch for ch in str(s if s is not None else '') if ch == '\n' or unicodedata.category(ch) not in ('Cc', 'Cf'))
    return s if len(s) <= cap else s[:cap - 1] + '…'


def tool_parts(name):
    """`(сервер, інструмент)` для `mcp__<сервер>__<інструмент>`; решта — `(None, None)`."""
    m = TOOL_RE.fullmatch(name) if isinstance(name, str) else None
    return (m.group(1), m.group(2)) if m else (None, None)


def inside(path, root):
    """Шлях лежить у `root` (після `realpath`: `..` і симлінки не обходять межу)."""
    try:
        p, r = os.path.realpath(path), os.path.realpath(root)
        return os.path.commonpath([p, r]) == r
    except (ValueError, OSError, TypeError):
        return False


def parse_request(payload):
    """`{tool_name, input, tool_use_id}` з тіла запиту мосту; інакше `PolicyError('bad-request')`."""
    if not isinstance(payload, dict) or not isinstance(payload.get('tool_name'), str) or not payload['tool_name']:
        raise PolicyError('bad-request')
    inp = payload.get('input')
    if inp is None:
        inp = {}
    if not isinstance(inp, dict):
        raise PolicyError('bad-request')
    uid = payload.get('tool_use_id')
    return {'tool_name': payload['tool_name'][:200], 'input': inp, 'tool_use_id': uid[:100] if isinstance(uid, str) else None}


def resolve_path(path, task_dir):
    """Абсолютний шлях виклику: `~` розкривається (Claude Code теж розкриває його), відносний рахується від теки задачі."""
    p = os.path.expanduser(path)
    return p if os.path.isabs(p) else os.path.join(task_dir, p)


def _paths(req):
    inp = req['input']
    out = [inp[k] for k in ('file_path', 'notebook_path', 'path') if isinstance(inp.get(k), str) and inp[k]]
    return out


def is_outside(req, task_dir):
    """Хоч один шлях виклику лежить поза задачею."""
    return any(not inside(resolve_path(p, task_dir), task_dir) for p in _paths(req))


def _other_text(name, inp):
    """Інструмент без файлу й команди (`mcp__пошта__send`, `ExitPlanMode`, `Task`): людина бачить, ЩО йому передали. → (коротка ціль, повний текст)."""
    if not inp:
        return name, name
    if name == 'ExitPlanMode' and isinstance(inp.get('plan'), str):
        return inp['plan'], clean_text(inp['plan'], TEXT_MAX)
    try:
        body = json.dumps(inp, ensure_ascii=False)
    except (TypeError, ValueError):
        body = str(inp)
    return f'{name} {body}', clean_text(body, TEXT_MAX)


def describe(req, task_dir):
    """Картка дозволу: що (`edit|run|open|read|other`), ціль (відносний шлях, команда, адреса чи назва), поза задачею, повний текст."""
    name, inp = req['tool_name'], req['input']
    server, tool = tool_parts(name)
    what = ('edit' if name in EDIT_TOOLS else 'read' if name in READ_TOOLS else 'run' if name in RUN_TOOLS
            else 'open' if name in OPEN_TOOLS else 'other')
    paths, outside = _paths(req), False
    if what in ('edit', 'read') and paths:
        outside = is_outside(req, task_dir)
        first = resolve_path(paths[0], task_dir)
        target = first if outside else os.path.relpath(os.path.realpath(first), os.path.realpath(task_dir))
    elif what == 'run':
        target = inp.get('command') if isinstance(inp.get('command'), str) else name
    elif what == 'open':
        target = inp.get('url') if isinstance(inp.get('url'), str) else inp.get('query') if isinstance(inp.get('query'), str) else name
    elif what in ('edit', 'read'):
        target = '.'
    else:
        target, full_other = _other_text(name, inp)
    full = clean_text(target or '', TEXT_MAX) if what != 'other' else full_other
    card = {'what': what, 'target': clean_text(target or '', TARGET_MAX), 'outside': outside, 'tool': name,
            'server': server, 'toolUseId': req['tool_use_id'], 'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,
            'options': list(BUTTON_KINDS)}
    if what in ('run', 'open') or (what == 'other' and inp):
        card['full'] = full               # людина мусить бачити ВСЮ команду, перш ніж дозволити (до 4000 знаків)
    return card


def decide(req, *, task_dir, always=()):
    """`{'route': 'auto'|'question'|'card', …}`. Міст не відмовляє: `auto` — інструмент `deai` зі списку чи «Завжди для цього» цього чату
    (лише для виклику в межах задачі); `question` — `AskUserQuestion` (розбране питання в `ask`); решта — `card` для людини."""
    name = req['tool_name']
    if name == QUESTION_TOOL:
        return {'route': 'question', 'ask': parse_ask(req['input'])}
    server, tool = tool_parts(name)
    if server == AUTO_SERVER and tool in AUTO_TOOLS:
        return {'route': 'auto', 'why': 'deai'}
    if name in always and not is_outside(req, task_dir):
        return {'route': 'auto', 'why': 'always'}
    return {'route': 'card', 'card': describe(req, task_dir)}


# ---------- відповіді мосту: рівно ОДИН текстовий блок MCP, без `structuredContent` ----------

def allow(updated_input):
    return {'behavior': 'allow', 'updatedInput': updated_input}


def allow_always(updated_input, tool_name):
    """Дозволити й додати правило сесії для інструмента. Лише `destination: "session"`: інші місця пишуть у файли налаштувань дизайнера."""
    body = allow(updated_input)
    body['updatedPermissions'] = [{'type': 'addRules', 'rules': [{'toolName': tool_name}], 'behavior': 'allow', 'destination': 'session'}]
    return body


def deny(message):
    return {'behavior': 'deny', 'message': clean_text(message, 500)}


def mcp_result(body):
    """Відповідь MCP `tools/call`: один текстовий блок із JSON-тілом, без `structuredContent`."""
    return {'content': [{'type': 'text', 'text': json.dumps(body, ensure_ascii=False)}]}


# ---------- питання (`AskUserQuestion`) ----------

def parse_ask(inp):
    """`input` питання → `{'raw': [питання як отримані], 'questions': [{key, label, header, options:[{value, label, description}], multi, custom}]}`.
    Значення варіанта — його підпис: відповідь `answers` іде підписами. «Інше» (`custom`) є завжди."""
    raw = inp.get('questions') if isinstance(inp, dict) else None
    if not isinstance(raw, list) or not raw:
        raise PolicyError('not-a-question')
    qs = []
    for n, q in enumerate(raw):
        if not isinstance(q, dict) or not isinstance(q.get('question'), str):
            raise PolicyError('not-a-question')
        opts = []
        for o in q.get('options') if isinstance(q.get('options'), list) else ():
            if isinstance(o, dict) and isinstance(o.get('label'), str):
                label = clean_text(o['label'], 200)
                opts.append({'value': label, 'label': label, 'description': clean_text(o.get('description', ''), 500)})
        qs.append({'key': f'question_{n}', 'label': clean_text(q['question'], 500), 'header': clean_text(q.get('header', ''), 60),
                   'options': opts, 'multi': q.get('multiSelect') is True, 'custom': True})
    return {'raw': raw, 'questions': qs}


def build_answers(ask, answers):
    """Відповідь дизайнера → `{текст питання: рядок}`. `answers`: `{key: підпис | [підписи], 'key_custom': текст}`. Одиночний вибір — РІВНО одне
    з двох (варіант чи «Інше»); багатовибір — підписи через «, », «Інше» дописується; питання без відповіді й підпис поза варіантами —
    `PolicyError('bad-answer')`."""
    if not isinstance(answers, dict):
        raise PolicyError('bad-answer')
    out = {}
    for q, rawq in zip(ask['questions'], ask['raw']):
        key, allowed = q['key'], {o['value'] for o in q['options']}
        v, custom = answers.get(key), answers.get(f'{key}_custom')
        custom = clean_text(custom.strip(), TEXT_MAX) if isinstance(custom, str) and custom.strip() else None
        if q['multi']:
            labels = [] if v is None else v
            if not isinstance(labels, list) or not all(isinstance(x, str) and x in allowed for x in labels):
                raise PolicyError('bad-answer')
            parts = labels + ([custom] if custom else [])
            if not parts:
                raise PolicyError('bad-answer')
            out[rawq['question']] = ', '.join(parts)
        else:
            if (v is None) == (custom is None) or (v is not None and not (isinstance(v, str) and v in allowed)):
                raise PolicyError('bad-answer')
            out[rawq['question']] = custom if custom is not None else v
    return out


def answer_body(ask, answers):
    """`allow` з `updatedInput {questions (як отримані), answers}`."""
    return allow({'questions': ask['raw'], 'answers': build_answers(ask, answers)})
```

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_policy 2>&1 | tail -6
```

Expected: `Ran 26 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

Every route, card, response and answer guard must be killed.

Rows: `auto-allows-everything`, `auto-tool-list-widened`, `auto-server-unchecked`, `always-covers-outside`, `question-through-the-file-policy`, `outside-never`, `inside-no-realpath`, `card-truncated-never`, `card-full-dropped`, `text-keeps-control-chars`, `text-uncapped`, `modes-allow-bypass`, `always-destination-widened`, `mcp-result-structured`, `request-lenient`, `answer-accepts-any-label`, `answer-single-takes-both`, `answer-multi-not-a-list`, `answer-multi-any-label`, `answer-multi-join`, `answer-other-uncleaned`, `answer-body-drops-questions`, `question-parse-lenient`, `policy-other-shows-no-input`, `policy-other-never-truncated`, `policy-exitplan-not-special`, `policy-tilde-not-expanded`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" auto-allows-everything \
  auto-tool-list-widened \
  auto-server-unchecked \
  always-covers-outside \
  question-through-the-file-policy \
  outside-never \
  inside-no-realpath \
  card-truncated-never \
  card-full-dropped \
  text-keeps-control-chars \
  text-uncapped \
  modes-allow-bypass \
  always-destination-widened \
  mcp-result-structured \
  request-lenient \
  answer-accepts-any-label \
  answer-single-takes-both \
  answer-multi-not-a-list \
  answer-multi-any-label \
  answer-multi-join \
  answer-other-uncleaned \
  answer-body-drops-questions \
  question-parse-lenient \
  policy-other-shows-no-input \
  policy-other-never-truncated \
  policy-exitplan-not-special \
  policy-tilde-not-expanded
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_policy 2>&1 | tail -6
git status --short
git diff --stat -- app/agent_policy.py \
  tests/test_agent_policy.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_policy.py \
  tests/test_agent_policy.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): bridge policy and permission response builder" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_policy.py \
  tests/test_agent_policy.py
```

---

### Task 5: Permission bridge: wait registry, secret, stdio MCP server

**Dedicated reviewer: yes**

**Files:**
- Create: `app/agent_bridge.py`, `bin/deai-permission-mcp.py`, `tests/test_agent_bridge.py`, `tests/test_permission_mcp.py`
- Modify: `docs/agents/_internal.txt` (one line: the repo guard `tests/test_agent_guide_coverage.py` wants every `bin/` file described for agents or listed as internal)


Two halves of one bridge. **In the canvas process:** `Waits` is the registry of open asks (`open(kind, meta, closed_body)` → an item you can `wait()` on, `answer(key, body)`, `cancel_all(body, close=False)` answers every open ask at once, `reopen()`), and `Secret` is the per-chat secret (`new` at each spawn, `revoke` at stop/exit, constant-time `check`). A wait has NO timeout of its own: a designer may think for an hour. **In the `claude` process tree:** `bin/deai-permission-mcp.py` is a stdio MCP server with one tool, `approve`; `claude` starts it from `--mcp-config` and passes the environment `DEAI_PORT`, `DEAI_CHAT`, `DEAI_BRIDGE_SECRET` (set by the runner, Task 8). A call posts `{tool_name, input, tool_use_id}` to `http://127.0.0.1:<port>/api/agent/bridge` (the route itself is plan A2) with headers `X-Deai-Chat` and `X-Deai-Bridge-Secret`, blocks with no read timeout, and returns the body as exactly one MCP text block. ANY failure (no env, connection refused, non-200, not JSON, an unknown `behavior`) is a **deny** with the fixed text «Deai could not ask the designer»: a failing bridge must never become an allow. Calls run on their own threads so two asks do not block each other. Reads are bounded: a stdin line over `MAX` (20 MB) is drained and dropped (the call is denied when its id is visible in the first 512 bytes), a canvas answer is read with `read(MAX + 1)`; connecting has a 10 s timeout (`CONNECT_TIMEOUT_S`), waiting for the answer none. Two guards are accepted without a behavioural test: `hmac.compare_digest` against `==` (timing, not behaviour) and the `len(raw) > MAX` line next to `read(MAX + 1)` (a truncated JSON is a denial anyway; the read size itself is pinned by a test).

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_bridge.py`:

```python
"""Реєстр очікувань і секрет мосту дозволів (`app/agent_bridge.py`)."""
import os
import sys
import threading
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_bridge as ab  # noqa: E402

DENY = {'behavior': 'deny', 'message': 'stopped'}


class WaitsTest(unittest.TestCase):
    def test_create_wait_answer(self):
        w = ab.Waits()
        item = w.open('permission', {'x': 1}, DENY)
        box = {}
        t = threading.Thread(target=lambda: box.update(b=item.wait(5)))
        t.start()
        self.assertEqual([p.key for p in w.pending()], [item.key])
        self.assertIs(w.get(item.key, 'permission'), item)
        self.assertIsNone(w.get(item.key, 'ask'))
        self.assertTrue(w.answer(item.key, {'behavior': 'allow'}))
        t.join(5)
        self.assertEqual(box['b'], {'behavior': 'allow'})
        self.assertEqual(w.pending(), [])
        self.assertFalse(w.answer(item.key, {'behavior': 'allow'}), 'відповісти двічі не можна')

    def test_keys_are_unique(self):
        w = ab.Waits()
        self.assertEqual(len({w.open('permission', {}, DENY).key for _ in range(5)}), 5)

    def test_cancel_answers_every_open_ask_with_the_denial(self):
        w = ab.Waits()
        items = [w.open('permission', {}, DENY), w.open('ask', {}, DENY)]
        out = []
        threads = [threading.Thread(target=lambda i=i: out.append(i.wait(5))) for i in items]
        for t in threads:
            t.start()
        got = w.cancel_all(DENY)
        for t in threads:
            t.join(5)
        self.assertEqual((len(got), out), (2, [DENY, DENY]))
        self.assertEqual(w.pending(), [])

    def test_wait_has_no_timeout_of_its_own(self):
        w = ab.Waits()
        item = w.open('permission', {}, DENY)
        self.assertIsNone(item.wait(0.05))               # тайм-аут виклику (лише в тестах); сам запит лишається відкритим
        self.assertEqual(len(w.pending()), 1)

    def test_a_wait_without_a_limit_outlasts_a_slow_designer(self):
        w = ab.Waits()
        item = w.open('permission', {}, DENY)
        box = {}
        t = threading.Thread(target=lambda: box.update(b=item.wait()))
        t.start()
        threading.Timer(0.4, w.answer, (item.key, {'behavior': 'allow'})).start()
        t.join(5)
        self.assertEqual(box.get('b'), {'behavior': 'allow'})

    def test_a_closed_registry_answers_new_asks_at_once_until_it_is_reopened(self):
        w = ab.Waits()
        w.cancel_all(DENY, close=True)
        item = w.open('permission', {}, DENY)
        self.assertEqual(item.wait(0.05), DENY)
        self.assertEqual(w.pending(), [])
        w.reopen()
        self.assertIsNone(w.open('permission', {}, DENY).wait(0.01))


class SecretTest(unittest.TestCase):
    def test_new_check_revoke(self):
        s = ab.Secret()
        self.assertFalse(s.check('x'))
        a = s.new()
        self.assertGreaterEqual(len(a), 32)
        self.assertTrue(s.check(a))
        for bad in (None, '', a[:-1], a + 'x', 5, a.upper()):
            self.assertFalse(s.check(bad), bad)
        b = s.new()
        self.assertNotEqual(a, b)
        self.assertFalse(s.check(a))
        s.revoke()
        self.assertFalse(s.check(b))

    def test_a_non_ascii_guess_is_refused_not_an_exception(self):
        s = ab.Secret()
        s.new()
        self.assertFalse(s.check('хибний'))


if __name__ == '__main__':
    unittest.main()
```

Create `tests/test_permission_mcp.py`:

```python
"""Міст дозволів `bin/deai-permission-mcp.py`: справжній процес stdio MCP проти заглушки канваса (`POST /api/agent/bridge`)."""
import importlib.util
import io
import json
import os
import subprocess
import sys
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(os.path.dirname(HERE), 'bin', 'deai-permission-mcp.py')


class Canvas:
    def __init__(self, status=200, body=None, delay=0.0):
        outer = self
        self.seen, self.status, self.body, self.delay = [], status, body, delay

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                outer.seen.append((self.path, self.headers.get('X-Deai-Chat'), self.headers.get('X-Deai-Bridge-Secret'), payload))
                time.sleep(outer.delay)
                data = outer.body if isinstance(outer.body, bytes) else json.dumps(outer.body if outer.body is not None else {'behavior': 'allow', 'updatedInput': payload['input']}).encode()
                self.send_response(outer.status)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, args=(0.01,), daemon=True).start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class Server:
    def __init__(self, tc, port, env=None):
        e = dict(os.environ, DEAI_PORT=str(port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='sec-1')
        e.update(env or {})
        self.p = subprocess.Popen([sys.executable, '-B', SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=e, text=True, bufsize=1)
        tc.addCleanup(self.close)
        self.n = 0

    def close(self):
        try:
            self.p.stdin.close()
        except OSError:
            pass
        try:
            self.p.wait(5)
        except subprocess.TimeoutExpired:
            self.p.kill()
        self.p.stdout.close()

    def send(self, method, params=None, notify=False):
        self.n += 1
        msg = {'jsonrpc': '2.0', 'method': method, 'params': params or {}}
        if not notify:
            msg['id'] = self.n
        self.p.stdin.write(json.dumps(msg) + '\n')
        self.p.stdin.flush()
        return self.n

    def read(self):
        return json.loads(self.p.stdout.readline())

    def call(self, args):
        self.send('tools/call', {'name': 'approve', 'arguments': args})
        return self.read()


class Protocol(unittest.TestCase):
    def test_handshake_and_one_tool(self):
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        s.send('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}})
        r = s.read()
        self.assertEqual((r['id'], r['result']['protocolVersion'], r['result']['capabilities']), (1, '2025-06-18', {'tools': {}}))
        s.send('notifications/initialized', notify=True)
        s.send('tools/list')
        tools = s.read()['result']['tools']
        self.assertEqual([t['name'] for t in tools], ['approve'])
        self.assertEqual(tools[0]['inputSchema']['required'], ['tool_name', 'input'])
        s.send('ping')
        self.assertEqual(s.read()['result'], {})
        s.send('nope/nothing')
        self.assertEqual(s.read()['error']['code'], -32601)
        s.send('tools/call', {'name': 'other', 'arguments': {}})
        self.assertEqual(s.read()['error']['code'], -32602)

    def test_a_noise_line_is_skipped(self):
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        s.p.stdin.write('not json\n\n[1]\n')
        s.p.stdin.flush()
        s.send('ping')
        self.assertEqual(s.read()['result'], {})


class Calls(unittest.TestCase):
    def test_the_canvas_answer_comes_back_verbatim_as_one_text_block(self):
        body = {'behavior': 'allow', 'updatedInput': {'file_path': 'a'}, 'updatedPermissions': [{'type': 'addRules'}]}
        c = Canvas(body=body)
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        r = s.call({'tool_name': 'Write', 'input': {'file_path': 'a'}, 'tool_use_id': 'toolu_1'})
        self.assertEqual(list(r['result']), ['content'])
        self.assertEqual(len(r['result']['content']), 1)
        self.assertEqual(json.loads(r['result']['content'][0]['text']), body)
        self.assertEqual(c.seen, [('/api/agent/bridge', 'a-1', 'sec-1', {'tool_name': 'Write', 'input': {'file_path': 'a'}, 'tool_use_id': 'toolu_1'})])

    def test_the_call_waits_for_a_slow_designer_with_no_timeout_of_its_own(self):
        c = Canvas(delay=1.5)
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        t0 = time.monotonic()
        r = s.call({'tool_name': 'Write', 'input': {}})
        self.assertGreaterEqual(time.monotonic() - t0, 1.4)
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'allow')

    def test_parallel_calls_do_not_block_each_other(self):
        c = Canvas(delay=2.0)
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        t0 = time.monotonic()
        a, b = s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'A', 'input': {}}}), s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'B', 'input': {}}})
        got = {s.read()['id'], s.read()['id']}
        self.assertEqual(got, {a, b})
        self.assertLess(time.monotonic() - t0, 3.5)           # паралельно ≈ 2 с, послідовно було б ≈ 4 с

    def test_anything_but_a_clean_answer_is_a_denial_never_an_allow(self):
        DENY = {'behavior': 'deny', 'message': 'Deai could not ask the designer'}
        for status, body in ((403, {'ok': False, 'error': 'bridge-secret'}), (500, {'behavior': 'allow'}), (200, b'not json'), (200, {'behavior': 'maybe'}),
                             (200, {'nobehavior': 1}), (200, [1])):
            c = Canvas(status=status, body=body)
            s = Server(self, c.port)
            r = s.call({'tool_name': 'Write', 'input': {}})
            self.assertEqual(json.loads(r['result']['content'][0]['text']), DENY, (status, body))
            c.stop()

    def test_an_unreachable_canvas_and_missing_env_are_denials(self):
        c = Canvas()
        port = c.port
        c.stop()                                         # порт закрито
        for env in ({'DEAI_PORT': str(port)}, {'DEAI_PORT': 'x'}):
            s = Server(self, port, env)
            r = s.call({'tool_name': 'Write', 'input': {}})
            self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'deny')
        e = {k: v for k, v in os.environ.items() if k not in ('DEAI_PORT', 'DEAI_CHAT', 'DEAI_BRIDGE_SECRET')}
        p = subprocess.Popen([sys.executable, '-B', SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=e, text=True, bufsize=1)
        self.addCleanup(p.kill)
        p.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {}}}) + '\n')
        p.stdin.flush()
        self.assertEqual(json.loads(json.loads(p.stdout.readline())['result']['content'][0]['text'])['behavior'], 'deny')


def load_script():
    spec = importlib.util.spec_from_file_location('deai_permission_mcp', SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Limits(unittest.TestCase):
    """Верхні межі читання й тайм-аут зʼєднання перевіряються на самому модулі: 20 МБ у процес не тягнемо."""

    def setUp(self):
        self.mod = load_script()
        self.sent = []
        self.mod.send = self.sent.append

    def test_an_overlong_stdin_line_is_skipped_and_its_call_is_denied_while_the_next_is_served(self):
        self.mod.MAX = 200
        big = json.dumps({'jsonrpc': '2.0', 'id': 7, 'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'input': {'x': 'y' * 500}}}})
        stdin = io.StringIO(big + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 8, 'method': 'ping'}) + '\n')
        old = self.mod.sys.stdin
        self.mod.sys.stdin = stdin
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old
        self.assertEqual([m['id'] for m in self.sent], [7, 8])
        self.assertEqual(json.loads(self.sent[0]['result']['content'][0]['text'])['behavior'], 'deny')
        self.assertEqual(self.sent[1]['result'], {})

    def test_an_overlong_line_without_a_visible_id_is_dropped_quietly(self):
        self.mod.MAX = 100
        stdin = io.StringIO('x' * 300 + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}) + '\n')
        old = self.mod.sys.stdin
        self.mod.sys.stdin = stdin
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old
        self.assertEqual([m['id'] for m in self.sent], [1])

    def test_stdin_is_always_read_with_a_size_limit(self):
        sizes = []

        class Spy(io.StringIO):
            def readline(self, size=-1):
                sizes.append(size)
                return super().readline(size)
        self.mod.MAX = 100
        old = self.mod.sys.stdin
        self.mod.sys.stdin = Spy('x' * 300 + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'ping'}) + '\n')
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old
        self.assertTrue(sizes and all(isinstance(n, int) and 0 < n <= 101 for n in sizes), sizes)

    def test_an_overlong_canvas_answer_is_a_denial(self):
        big = json.dumps({'behavior': 'allow', 'updatedInput': {'x': 'y' * 500}}).encode()
        c = Canvas(body=big)
        self.addCleanup(c.stop)
        self.mod.MAX = 200
        with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
            out = json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}}))
        self.assertEqual(out['behavior'], 'deny')
        self.mod.MAX = 20 * 1024 * 1024
        with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
            self.assertEqual(json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}}))['behavior'], 'allow')

    def test_connecting_has_a_timeout_and_waiting_for_the_answer_has_none(self):
        seen = {}

        class Conn:
            def __init__(self, host, port, timeout=None):
                seen['timeout'] = timeout
                self.sock = type('S', (), {'settimeout': lambda s, v: seen.setdefault('after', v)})()

            def connect(self):
                pass

            def request(self, *a):
                pass

            def getresponse(self):
                return type('R', (), {'status': 200, 'read': lambda s, n=None: (seen.setdefault('read', n), b'{"behavior":"allow"}')[1]})()
        self.mod.http.client.HTTPConnection = Conn
        self.addCleanup(setattr, self.mod.http.client, 'HTTPConnection', __import__('http.client').client.HTTPConnection)
        with mock_env(DEAI_PORT='1', DEAI_CHAT='a', DEAI_BRIDGE_SECRET='s'):
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
        self.assertEqual((seen['timeout'], seen['after'], seen['read']), (self.mod.CONNECT_TIMEOUT_S, None, self.mod.MAX + 1))
        self.assertLessEqual(self.mod.CONNECT_TIMEOUT_S, 10)


class mock_env:
    def __init__(self, **kw):
        self.kw = kw

    def __enter__(self):
        self.old = {k: os.environ.get(k) for k in self.kw}
        os.environ.update(self.kw)

    def __exit__(self, *a):
        for k, v in self.old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_bridge tests.test_permission_mcp 2>&1 | tail -6
```

Expected: errors only: `No module named 'agent_bridge'` for the registry tests, and the MCP tests cannot start the missing script.

- [ ] **Step 3: Implement**

Create `app/agent_bridge.py`:

```python
"""Реєстр очікувань мосту дозволів (спека A3): запит від `bin/deai-permission-mcp.py` стає карткою, а потік маршруту чекає відповіді людини.

Тут лише очікування й секрет; що показати людині й що дозволити без неї, вирішує `agent_policy`, а події й стан чату веде `agent_runner`.
Сам маршрут HTTP (`POST /api/agent/bridge`) належить плану A2: він кличе `Chat.bridge_ask`. Реєстр може лише СТВОРИТИ запит і дочекатись відповіді;
відповісти на нього ззовні мосту не можна, тож агент не схвалить власний запит через цей маршрут. stdlib.
"""
import hmac
import itertools
import secrets
import threading


class BadSecret(Exception):
    """Невірний чи відсутній секрет мосту (маршрут відповідає 403 `bridge-secret`)."""


class Waiting:
    """Один відкритий запит: потік маршруту чекає `wait()`, відповідь дає `Waits.answer`."""

    def __init__(self, key, kind, meta):
        self.key, self.kind, self.meta = key, kind, meta
        self._event = threading.Event()
        self.body = None

    def wait(self, timeout=None):
        """Тіло відповіді мосту; без власного тайм-ауту (запит чекає, доки людина не відповість). `None` — тайм-аут виклику (лише в тестах)."""
        return self.body if self._event.wait(timeout) else None


class Waits:
    def __init__(self):
        self._lock = threading.Lock()
        self._open = {}
        self._ids = itertools.count(1)
        self._closed = False

    def open(self, kind, meta, closed_body):
        """Створити запит. Реєстр уже закрито (чат закрито) — `Waiting` із готовою відповіддю `closed_body`, нікого не чекаємо."""
        with self._lock:
            w = Waiting(f'r{next(self._ids)}', kind, meta)
            if self._closed:
                w.body = closed_body
                w._event.set()
                return w
            self._open[w.key] = w
        return w

    def get(self, key, kind=None):
        with self._lock:
            w = self._open.get(key)
        return w if w is not None and (kind is None or w.kind == kind) else None

    def answer(self, key, body):
        """Дати відповідь і прибрати запит. `False`, коли такого запиту нема (уже відповіли чи скасовано)."""
        with self._lock:
            w = self._open.pop(key, None)
        if w is None:
            return False
        w.body = body
        w._event.set()
        return True

    def cancel_all(self, body, close=False):
        """Відповісти на ВСІ відкриті запити (скасування: «Зупинено дизайнером»). `close=True` ще й закриває реєстр для нових. → список запитів."""
        with self._lock:
            items, self._open = list(self._open.values()), {}
            if close:
                self._closed = True
        for w in items:
            w.body = body
            w._event.set()
        return items

    def reopen(self):
        with self._lock:
            self._closed = False

    def pending(self):
        with self._lock:
            return list(self._open.values())


class Secret:
    """Секрет мосту: новий на кожен запуск процесу, порівняння сталого часу, після зупинки процесу не чинний."""

    def __init__(self):
        self._value = None
        self._lock = threading.Lock()

    def new(self):
        with self._lock:
            self._value = secrets.token_urlsafe(32)
            return self._value

    def revoke(self):
        with self._lock:
            self._value = None

    def check(self, given):
        with self._lock:
            want = self._value
        if want is None or not isinstance(given, str):
            return False
        return hmac.compare_digest(want.encode('utf-8'), given.encode('utf-8'))
```

Create `bin/deai-permission-mcp.py`:

```python
#!/usr/bin/env python3
"""Міст дозволів Deai: stdio-сервер MCP, який `claude` кличе як `--permission-prompt-tool` (`mcp__deai_perm__approve`). stdlib.

Кожен виклик `approve {tool_name, input, tool_use_id}` пересилається на локальний канвас (`POST /api/agent/bridge`) із секретом чату. Виклик
БЛОКУЄТЬСЯ, поки дизайнер не відповість (власного тайм-ауту нема), і повертає відповідь канваса дослівно ОДНИМ текстовим блоком. Канвас недоступний,
відповів не 200 чи не JSON-ом — відмова з простим повідомленням, ніколи не дозвіл. Оточення: DEAI_PORT, DEAI_CHAT, DEAI_BRIDGE_SECRET.
"""
import http.client
import json
import os
import re
import sys
import threading

MAX = 20 * 1024 * 1024                   # один рядок stdin і одна відповідь канваса: більше — відмова, а не пів гігабайта в памʼяті
CONNECT_TIMEOUT_S = 10                   # лише на зʼєднання; на відповідь тайм-ауту нема (людина думає скільки треба)
ID_RE = re.compile(r'"id"\s*:\s*(\d+|"[^"\\]{1,64}")')
DENY_TEXT = 'Deai could not ask the designer'
TOOL = {'name': 'approve', 'description': 'Ask the designer whether a tool call may run',
        'inputSchema': {'type': 'object', 'properties': {'tool_name': {'type': 'string'}, 'input': {'type': 'object'},
                                                         'tool_use_id': {'type': 'string'}}, 'required': ['tool_name', 'input']}}
OUT_LOCK = threading.Lock()


def send(obj):
    with OUT_LOCK:
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()


def deny_text():
    return json.dumps({'behavior': 'deny', 'message': DENY_TEXT})


def ask_canvas(arguments):
    """Текст відповіді канваса (JSON `{behavior: …}`) або відмова. Нічого з мережевих деталей назовні не просочується."""
    try:
        port = int(os.environ['DEAI_PORT'])
        headers = {'Content-Type': 'application/json', 'X-Deai-Chat': os.environ['DEAI_CHAT'], 'X-Deai-Bridge-Secret': os.environ['DEAI_BRIDGE_SECRET']}
        conn = http.client.HTTPConnection('127.0.0.1', port, timeout=CONNECT_TIMEOUT_S)
        conn.connect()
        conn.sock.settimeout(None)            # чекаємо людину скільки треба
        conn.request('POST', '/api/agent/bridge', json.dumps(arguments), headers)
        resp = conn.getresponse()
        raw = resp.read(MAX + 1)
        if len(raw) > MAX:
            return deny_text()
        text = raw.decode('utf-8')
        if resp.status != 200 or json.loads(text).get('behavior') not in ('allow', 'deny'):
            return deny_text()
        return text
    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова
        return deny_text()


def call(mid, params):
    args = params.get('arguments') if isinstance(params, dict) and isinstance(params.get('arguments'), dict) else {}
    send({'jsonrpc': '2.0', 'id': mid, 'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}]}})


def handle(msg):
    mid, method = msg.get('id'), msg.get('method')
    if method == 'initialize':
        proto = (msg.get('params') or {}).get('protocolVersion', '2025-06-18')
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'protocolVersion': proto, 'capabilities': {'tools': {}},
                                                      'serverInfo': {'name': 'deai_perm', 'version': '1'}}})
    elif method == 'tools/list':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'tools': [TOOL]}})
    elif method == 'tools/call':
        if (msg.get('params') or {}).get('name') != 'approve':
            send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32602, 'message': 'unknown tool'}})
        else:                                  # паралельні виклики інструментів: кожен чекає в своєму потоці
            threading.Thread(target=call, args=(mid, msg.get('params')), daemon=True).start()
    elif method == 'ping':
        send({'jsonrpc': '2.0', 'id': mid, 'result': {}})
    elif mid is not None:
        send({'jsonrpc': '2.0', 'id': mid, 'error': {'code': -32601, 'message': 'method not found'}})


def too_long(head):
    """Рядок довший за `MAX`: решту вичитано й відкинуто; на виклик відповідаємо відмовою, коли в початку рядка видно id."""
    m = ID_RE.search(head[:512])
    if m:
        send({'jsonrpc': '2.0', 'id': json.loads(m.group(1)), 'result': {'content': [{'type': 'text', 'text': deny_text()}]}})


def main():
    while True:
        line = sys.stdin.readline(MAX + 1)
        if not line:
            break
        if len(line) > MAX:
            head = line
            while line and not line.endswith('\n'):
                line = sys.stdin.readline(MAX)
            too_long(head)
            continue
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if isinstance(msg, dict):
            handle(msg)
    # stdin закрито: чекаємо виклики, що ще чекають людину, не варто — `claude` пішов, відповідати нікому


if __name__ == '__main__':
    main()
```

Make the script executable (`chmod +x bin/deai-permission-mcp.py`; the runner starts it through `python3`, but the repo keeps `bin/` scripts executable) and register it as an internal tool, because it is started by `claude` itself and is not a tool for agents or people. Append one line to `docs/agents/_internal.txt` (the file ends with a newline):

```bash
chmod +x bin/deai-permission-mcp.py
printf '%s\n' 'bin/deai-permission-mcp.py — the stdio permission bridge that `claude` itself starts from the agent-mode MCP config (not a tool for agents or people)' >> docs/agents/_internal.txt
```

Then run the repo guard that would otherwise turn red on the new `bin/` file:

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_guide_coverage 2>&1 | tail -4
```

Expected: `OK` (before the line is added, `test_every_bin_tool_is_described_or_internal` fails for `deai-permission-mcp.py`).


- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_bridge tests.test_permission_mcp 2>&1 | tail -6
```

Expected: `Ran 20 tests ... OK` (the MCP tests start the real script as a subprocess against a loopback stub on port 0).

- [ ] **Step 5: Mutation proof (full strictness)**

The secret, the failure-is-deny rule, the no-timeout rule, the one-text-block rule and the registry guards must be killed.

Rows: `bridge-secret-any`, `bridge-secret-never-revoked`, `bridge-secret-reused`, `bridge-cancel-leaves-asks-waiting`, `bridge-answer-twice`, `bridge-closed-registry-ignored`, `bridge-wait-times-out-by-itself`, `mcp-allows-on-failure`, `mcp-status-unchecked`, `mcp-behavior-unchecked`, `mcp-own-timeout`, `mcp-calls-serial`, `mcp-secret-not-sent`, `mcp-two-blocks`, `mcp-wrong-tool-accepted`, `mcp-stdin-unbounded`, `mcp-answer-unbounded`, `mcp-connect-without-timeout`, `mcp-long-line-call-not-denied`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" bridge-secret-any \
  bridge-secret-never-revoked \
  bridge-secret-reused \
  bridge-cancel-leaves-asks-waiting \
  bridge-answer-twice \
  bridge-closed-registry-ignored \
  bridge-wait-times-out-by-itself \
  mcp-allows-on-failure \
  mcp-status-unchecked \
  mcp-behavior-unchecked \
  mcp-own-timeout \
  mcp-calls-serial \
  mcp-secret-not-sent \
  mcp-two-blocks \
  mcp-wrong-tool-accepted \
  mcp-stdin-unbounded \
  mcp-answer-unbounded \
  mcp-connect-without-timeout \
  mcp-long-line-call-not-denied
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_bridge tests.test_permission_mcp 2>&1 | tail -6
git status --short
git diff --stat -- app/agent_bridge.py \
  bin/deai-permission-mcp.py \
  tests/test_agent_bridge.py \
  tests/test_permission_mcp.py \
  docs/agents/_internal.txt
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_bridge.py \
  bin/deai-permission-mcp.py \
  tests/test_agent_bridge.py \
  tests/test_permission_mcp.py \
  docs/agents/_internal.txt
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): permission bridge (wait registry, per-chat secret, stdio MCP approve tool)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_bridge.py \
  bin/deai-permission-mcp.py \
  tests/test_agent_bridge.py \
  tests/test_permission_mcp.py \
  docs/agents/_internal.txt
```

---

### Task 6: Store: agent defaults and the chat index

**Dedicated reviewer: no**

**Files:**
- Create: `app/agent_store.py`, `tests/test_agent_store.py`


Two small JSON files under `DEAI_HOME`: `agent.json` (decision 7: the defaults for new chats: provider, `model`, `effort`, `mode`; the `fast` option is gone from stage A) and `agent/chats.json` (the chat index, keyed by chat id; the field that used to be `acpSession` is now `sessionId`, the id `claude` reports in `system/init`). Writes go through the repo's `atomic_write_json` (temp file and rename; it does not fsync), the directory is 0700, a corrupt file reads as empty, unknown fields are dropped, previews are capped and cleaned with `agent_policy.clean_text`, the index is scoped by space and task, and a stored mode outside `MODE_VALUES` falls back to the default. Model, effort and session id must match `agent_stream.VALUE_RE` (a value like `--x` would make every new chat fail in `build_flags`), in the defaults, when reading `agent.json` and in `ChatIndex.update`. The index record also keeps `always`: the tool names of the «Завжди для цього» rule (`clean_always`: `TOOL_NAME_RE`, no repeats, at most `ALWAYS_MAX` = 50); the hub of plan A2 writes it back when the chat's rule set changes and passes it as `ChatSpec.always` when the chat is opened again.

- [ ] **Step 1: Write the tests first**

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
        for bad in ('bypassPermissions', 'dontAsk', 'default', '', None, 'ask'):
            with self.assertRaises(ValueError):
                d.set_mode(bad)
        self.assertEqual(d.get()['mode'], 'acceptEdits')

    def test_manual_is_a_valid_mode_and_fast_is_not_an_option(self):
        d = st.Defaults(self.home)
        d.set_mode('manual')
        self.assertEqual(d.get()['mode'], 'manual')
        with self.assertRaises(ValueError):
            d.set_option('claude', 'fast', 'on')                      # швидкого режиму в стадії A нема (claude 2.1.336 не має прапора)
        with open(os.path.join(self.home, 'agent.json'), 'w') as f:
            json.dump({'mode': 'plan', 'providers': {'claude': {'model': 'sonnet', 'fast': 'on'}}}, f)
        self.assertEqual(d.get()['providers'], {'claude': {'model': 'sonnet'}})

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
        row = ix.update(a['id'], title='First line\nsecond', preview='p' * 300, sessionId='sess-1', bogus='x')
        self.assertEqual((row['title'], len(row['preview']), row['sessionId']), ('First line', st.PREVIEW_MAX, 'sess-1'))
        self.assertNotIn('bogus', row)

    def test_a_value_that_would_become_a_flag_is_refused_everywhere(self):
        d = st.Defaults(self.home)
        for bad in ('--dangerously-skip-permissions', '-x', 'a b'):
            with self.assertRaises(ValueError, msg=bad):
                d.set_option('claude', 'model', bad)
        with open(os.path.join(self.home, 'agent.json'), 'w') as f:
            json.dump({'providers': {'claude': {'model': '--x', 'effort': 'high'}}}, f)
        self.assertEqual(d.get()['providers'], {'claude': {'effort': 'high'}})
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        row = ix.update(a['id'], sessionId='--print', model='--x', effort='a b', mode='bypassPermissions')
        self.assertEqual((row['sessionId'], row['model'], row['effort'], row['mode']), (None, None, None, 'plan'))
        row = ix.update(a['id'], sessionId='s-1', model='sonnet', effort=None, mode='manual')
        self.assertEqual((row['sessionId'], row['model'], row['effort'], row['mode']), ('s-1', 'sonnet', None, 'manual'))

    def test_the_always_rules_are_kept_cleaned_and_capped(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertEqual(a['always'], [])
        row = ix.update(a['id'], always=['Write', 'mcp__deai__flow_edit', 'Write', '--x y', '', 5, 'a' * 201, None])
        self.assertEqual(row['always'], ['Write', 'mcp__deai__flow_edit'])
        row = ix.update(a['id'], always=[f'T{i}' for i in range(80)])
        self.assertEqual(len(row['always']), st.ALWAYS_MAX)
        self.assertEqual(ix.update(a['id'], always='Write')['always'], [])
        self.assertEqual(st.ChatIndex(self.home).get(a['id'])['always'], [])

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

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_store 2>&1 | tail -6
```

Expected: `ModuleNotFoundError: No module named 'agent_store'`.

- [ ] **Step 3: Implement**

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
import agent_stream
from atomic_io import atomic_write_json

PROVIDERS = ('claude',)
OPTION_KEYS = ('model', 'effort')
PREVIEW_MAX = 120
ALWAYS_MAX = 50                       # правил «Завжди для цього» на чат
TITLE_MAX = 80


def _read(path, default):
    try:
        with open(path, encoding='utf-8') as f:
            data = json.load(f)
        return data if isinstance(data, type(default)) else default
    except (OSError, ValueError, RecursionError):
        return default


class Defaults:
    """`<DEAI_HOME>/agent.json`: `{version, mode, providers: {id: {model, effort}}}`. Режим — останній вибір дизайнера для НОВИХ чатів."""

    def __init__(self, home):
        self.path = os.path.join(home, 'agent.json')
        self._lock = threading.Lock()

    def get(self):
        raw = _read(self.path, {})
        mode = raw.get('mode') if raw.get('mode') in agent_policy.MODE_VALUES else agent_policy.DEFAULT_MODE
        provs = {}
        for pid, o in (raw.get('providers') or {}).items() if isinstance(raw.get('providers'), dict) else ():
            if pid in PROVIDERS and isinstance(o, dict):
                provs[pid] = {k: o[k] for k in OPTION_KEYS if isinstance(o.get(k), str) and agent_stream.VALUE_RE.fullmatch(o[k])}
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
        if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):
            raise ValueError('bad-option')
        with self._lock:
            doc = self.get()
            doc['providers'].setdefault(provider, {})[key] = value
            self._put(doc)


def clean_always(names):
    """Правила «Завжди для цього» (імена інструментів): лише коректні імена, без повторів, не більше `ALWAYS_MAX`; решта відкидається."""
    out = []
    for n in names if isinstance(names, (list, tuple)) else ():
        if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n) and n not in out:
            out.append(n)
    return out[:ALWAYS_MAX]


class ChatIndex:
    """`<DEAI_HOME>/agent/chats.json`: `{version, chats: [{id, space, task, provider, sessionId, title, createdAt, updatedAt, preview, model, effort, mode, always}]}`."""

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
        row = {'id': 'a-' + uuid.uuid4().hex[:12], 'space': space, 'task': task, 'provider': provider, 'sessionId': None, 'title': '',
               'createdAt': now, 'updatedAt': now, 'preview': '', 'model': model, 'effort': effort, 'mode': mode, 'always': []}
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
                elif k == 'always':
                    v = clean_always(v)
                elif k == 'mode':
                    if v not in agent_policy.MODE_VALUES:
                        continue
                elif k in ('sessionId', 'model', 'effort'):
                    if v is not None and not (isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v)):
                        continue                  # значення, що стало б прапором (`--x`), не записуємо: кожен новий чат падав би в `build_flags`
                else:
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

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_store 2>&1 | tail -6
```

Expected: `Ran 14 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

The mode, option and field whitelists, the task scoping and the preview cap must be killed; `default-mode-bypass` lives in `agent_policy.py` and is checked here because the store is where the default is consumed.

Rows: `default-mode-bypass`, `defaults-accept-any-mode`, `defaults-accept-any-option`, `defaults-fast-option-back`, `index-writes-unknown-fields`, `index-list-crosses-tasks`, `store-get-trusts-file-mode`, `store-preview-uncapped`, `store-option-length-only`, `store-update-flag-values`, `store-update-bad-mode`, `store-always-unchecked`, `store-always-uncapped`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" default-mode-bypass \
  defaults-accept-any-mode \
  defaults-accept-any-option \
  defaults-fast-option-back \
  index-writes-unknown-fields \
  index-list-crosses-tasks \
  store-get-trusts-file-mode \
  store-preview-uncapped \
  store-option-length-only \
  store-update-flag-values \
  store-update-bad-mode \
  store-always-unchecked \
  store-always-uncapped
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_store 2>&1 | tail -6
git status --short
git diff --stat -- app/agent_store.py \
  tests/test_agent_store.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_store.py \
  tests/test_agent_store.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): store for agent defaults and the chat index" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_store.py \
  tests/test_agent_store.py
```

---

### Task 7: Runtime: claude, version, login

**Dedicated reviewer: yes**

**Files:**
- Create: `app/agent_runtime.py`, `tests/test_agent_runtime.py`


What «Тут» needs to know before it starts: is there a `claude`, which version, is the designer logged in. `find_claude` looks on `PATH`, then in the usual install places, then asks a login shell (`zsh -lic 'command -v claude'`, 15 s limit, an absolute executable path only). The result is cached for 60 s with the probe; `snapshot(fresh=True)` looks again. `claude --version` and `claude auth status` run with the clean environment plus the claude directory first on `PATH`. The snapshot carries ONLY `loggedIn` and `authMethod` from the auth output: never the email or organisation. States: `ready`, `no-claude`, `not-logged-in`, `error`. A version other than the tested one (`2.1.336`) is a `warning` (`newer` or `older`), never a block. The test seam `DEAI_AGENT_CLAUDE_CMD` (a JSON argv) replaces `claude` only when `isolation.isolated()`; with the seam the snapshot is `ready` without probing. On Windows (`sys.platform` starts with `win`) the snapshot is `{state: 'error', ready: False, reason: 'platform', …}` and nothing runs (process groups, SIGINT and `ps` are POSIX-only); plan A3 maps `reason: 'platform'` to its text. `busy=` is kept as the sensor the hub (plan A2) passes; stage A does not use it.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_runtime.py`:

```python
"""Середовище режиму агента (`app/agent_runtime.py`): `claude`, версія, вхід — без мережі й без справжніх програм."""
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


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.calls = []
        self.version = '2.1.336 (Claude Code)\n'
        self.auth = (0, json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'ACCOUNT-MARKER', 'orgName': 'Org'}), '')

    def fake_run(self, argv, timeout, env=None, cwd=None):
        self.calls.append((argv, env))
        if argv[1:] == ['--version']:
            return 0, self.version, ''
        if argv[1:] == ['auth', 'status']:
            return self.auth
        return None, '', ''

    def runtime(self, **kw):
        args = dict(run=self.fake_run, environ={'PATH': '/usr/bin', 'ANTHROPIC_API_KEY': 'k', 'HOME': self.tmp}, which=lambda n: '/c/claude',
                    claude_candidates=(), login_shell_cmd=lambda n: '')
        args.update(kw)
        return rt.Runtime(**args)


class Pieces(unittest.TestCase):
    def test_parse_version_and_warning(self):
        self.assertEqual(rt.parse_version('2.1.336 (Claude Code)\n'), (2, 1, 336))
        for bad in ('', 'garbage', None, 'v2'):
            self.assertIsNone(rt.parse_version(bad), bad)
        self.assertIsNone(rt.version_warning((2, 1, 336)))
        self.assertEqual(rt.version_warning((2, 1, 337)), 'newer')
        self.assertEqual(rt.version_warning((2, 2, 0)), 'newer')
        self.assertEqual(rt.version_warning((3, 0, 0)), 'newer')
        self.assertEqual(rt.version_warning((2, 1, 335)), 'older')
        self.assertEqual(rt.version_warning((2, 0, 999)), 'older')
        self.assertEqual(rt.TESTED_VERSION, '2.1.336')

    def test_parse_auth_reads_only_two_fields(self):
        self.assertEqual(rt.parse_auth(json.dumps({'loggedIn': True, 'authMethod': 'claude.ai', 'email': 'ACCOUNT-MARKER-2'})), {'state': 'logged-in', 'method': 'claude.ai'})
        self.assertEqual(rt.parse_auth('{"loggedIn": false}'), {'state': 'logged-out', 'method': None})
        self.assertEqual(rt.parse_auth('nope')['state'], 'unknown')
        self.assertEqual(rt.parse_auth('{"loggedIn": "yes"}')['state'], 'unknown')
        self.assertIsNone(rt.parse_auth(json.dumps({'loggedIn': True, 'authMethod': 'x' * 50}))['method'])


class Snapshot(Base):
    def test_ready_with_the_tested_version_and_no_account_data(self):
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready'], snap['auth']), ('ready', True, {'state': 'logged-in', 'method': 'claude.ai'}))
        self.assertEqual(snap['claude'], {'found': True, 'path': '/c/claude', 'version': '2.1.336', 'tested': '2.1.336'})
        self.assertNotIn('warning', snap)
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(snap))
        self.assertNotIn('Org', json.dumps(snap))

    def test_a_newer_version_is_a_warning_and_never_a_block(self):
        self.version = '2.9.0 (Claude Code)'
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready'], snap['warning']), ('ready', True, 'newer'))
        self.version = '2.0.1 (Claude Code)'
        snap = self.runtime().snapshot(fresh=True)
        self.assertEqual((snap['ready'], snap['warning']), (True, 'older'))

    def test_states(self):
        self.assertEqual(self.runtime(which=lambda n: None).snapshot()['state'], 'no-claude')
        self.assertFalse(self.runtime(which=lambda n: None).snapshot()['ready'])
        self.auth = (1, json.dumps({'loggedIn': False}), '')
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready']), ('not-logged-in', False))
        self.auth = (1, '', '')                                     # без JSON, код 1: розлогінений
        self.assertEqual(self.runtime().snapshot()['state'], 'not-logged-in')
        self.auth = (0, 'garbage', '')                              # невідомо: вважаємо готовим, помилку покаже сам хід
        self.assertEqual(self.runtime().snapshot()['state'], 'ready')
        self.version = 'garbage'
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready']), ('error', False))
        self.assertNotIn('warning', snap)

    def test_the_probes_run_in_the_clean_env_with_the_claude_dir_first_on_path(self):
        self.runtime().snapshot()
        probes = [c for c in self.calls if c[0][0] == '/c/claude']
        self.assertEqual([c[0][1:] for c in probes], [['--version'], ['auth', 'status']])
        for argv, env in probes:
            self.assertIsNotNone(env, argv)
            self.assertFalse([k for k in env if k.startswith('ANTHROPIC_')], argv)
            self.assertEqual((env['HOME'], env['PATH'].split(':')[0]), (self.tmp, '/c'))

    def test_on_windows_nothing_runs_and_the_reason_is_the_platform(self):
        with mock.patch.object(rt.sys, 'platform', 'win32'):
            snap = self.runtime().snapshot()
            fresh = self.runtime(environ={rt.TEST_CMD_ENV: '["x"]'}).snapshot(fresh=True)
        for s in (snap, fresh):
            self.assertEqual((s['state'], s['ready'], s['reason'], s['claude']['found']), ('error', False, 'platform', False))
        self.assertEqual(self.calls, [])
        self.assertNotIn('reason', self.runtime().snapshot())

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

    def test_fresh_looks_again_and_so_does_the_claude_lookup(self):
        t, seen = [0], []

        def which(name):
            seen.append(name)
            return '/c/claude'
        r = self.runtime(clock=lambda: t[0], which=which)
        r.snapshot()
        r.find_claude()
        r.launch_argv()
        self.assertEqual(len(seen), 1, 'пошук `claude` живе стільки, скільки знімок')
        n = len(self.calls)
        r.snapshot(fresh=True)
        self.assertEqual(len(seen), 2)
        self.assertGreater(len(self.calls), n)
        t[0] = 100
        r.find_claude()
        self.assertEqual(len(seen), 3)

    def test_claude_lookup_order_path_then_usual_places_then_a_login_shell(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        c = os.path.join(d, 'claude')
        open(c, 'w').write('#!/bin/sh\n')
        os.chmod(c, 0o755)
        self.assertEqual(self.runtime(which=lambda n: None, claude_candidates=('/nonexistent/claude', c)).find_claude(), c)
        sh = []
        r = self.runtime(which=lambda n: None, login_shell_cmd=lambda n: sh.append(n) or c)
        self.assertEqual((r.find_claude(), sh), (c, ['claude']))
        old = os.getcwd()
        os.chdir(d)                                                  # тут `claude` існує й виконуваний: відносний шлях спрацював би, якби його не відсікали
        self.addCleanup(os.chdir, old)
        self.assertIsNone(self.runtime(which=lambda n: None, login_shell_cmd=lambda n: 'claude').find_claude())
        self.assertIsNone(self.runtime(which=lambda n: None, login_shell_cmd=lambda n: '/nonexistent/claude').find_claude())

    def test_the_login_shell_is_asked_the_right_question_with_a_15_second_limit(self):
        seen = []
        r = rt.Runtime(run=lambda argv, timeout, env=None, cwd=None: (seen.append((argv, timeout)), (0, 'noise\n/x/claude\n', ''))[1], environ={})
        self.assertEqual(r._login_shell('claude'), '/x/claude')
        self.assertEqual(seen, [(['zsh', '-lic', 'command -v claude'], 15)])

    def test_launch_argv_and_claude_path(self):
        r = self.runtime()
        self.assertEqual((r.launch_argv(), r.claude_path()), (['/c/claude'], '/c/claude'))
        self.assertIsNone(self.runtime(which=lambda n: None).launch_argv())

    def test_the_busy_sensor_is_kept_for_the_hub_wiring(self):
        self.assertEqual(self.runtime().busy(), 0)
        self.assertEqual(self.runtime(busy=lambda: 2).busy(), 2)

    def test_a_slow_probe_does_not_hold_the_lock(self):
        r = self.runtime()
        held = []
        real = r._probe

        def probe(fresh=False):
            held.append(r._lock.locked())
            return real(fresh)
        r._probe = probe
        r.snapshot()
        self.assertEqual(held, [False])


class Seam(Base):
    FAKE = json.dumps(['python3', '/x/fake.py', 's.json', '--'])

    def test_the_seam_replaces_claude_only_in_an_isolated_run(self):
        env = {'PATH': '/usr/bin', rt.TEST_CMD_ENV: self.FAKE}
        r = self.runtime(environ=env)
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            self.assertEqual(r.launch_argv(), ['python3', '/x/fake.py', 's.json', '--'])
            snap = r.snapshot()
            self.assertEqual((snap['state'], snap['ready'], snap['claude']['tested']), ('ready', True, '2.1.336'))
            self.assertIsNone(r.claude_path())
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '', 'DC_TASKS_FILE': ''}):
            self.assertEqual(r.launch_argv(), ['/c/claude'], 'поза ізольованим прогоном змінна не діє')
        self.assertEqual(self.calls, [])
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            for bad in ('not json', '[]', '[1]', '"x"', '{}'):
                self.assertEqual(self.runtime(environ={rt.TEST_CMD_ENV: bad}).launch_argv(), ['/c/claude'], bad)


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runtime 2>&1 | tail -6
```

Expected: `ModuleNotFoundError: No module named 'agent_runtime'`.

- [ ] **Step 3: Implement**

Create `app/agent_runtime.py`:

```python
"""Середовище режиму агента (спека A1): власний `claude` дизайнера, його версія й вхід. stdlib.

Нічого не ставиться й не завантажується: ні Node.js, ні адаптера, ні npm. З відповіді `claude auth status` читаються ЛИШЕ `loggedIn` і
`authMethod`: пошта й організація звідти не показуються, не логуються й не зберігаються. Вхід Deai не робить і токенів не читає.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time

import agent_proc
import isolation

CACHE_S = 60
TESTED_VERSION = '2.1.336'
CLAUDE_CANDIDATES = ('~/.local/bin/claude', '~/.claude/local/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude')
VERSION_RE = re.compile(r'^(\d+)\.(\d+)\.(\d+)')
#: Шов тестів: JSON-список argv замість `claude` (`[python, fake_claude.py, сценарій, …, '--']`); прапори `claude` дописує бігун. Чинний ЛИШЕ в
#: ізольованому прогоні (`isolation.isolated()`).
TEST_CMD_ENV = 'DEAI_AGENT_CLAUDE_CMD'


def run(argv, timeout, env=None, cwd=None):
    """`(код, stdout, stderr)`; не запустилось чи тайм-аут — `(None, '', '')`."""
    try:
        r = subprocess.run(argv, capture_output=True, text=True, timeout=timeout, env=env, cwd=cwd)
        return r.returncode, r.stdout, r.stderr
    except (OSError, subprocess.SubprocessError):
        return None, '', ''


def parse_version(text):
    """`(2, 1, 336)` із першого слова виводу `claude --version` (`2.1.336 (Claude Code)`); не розібрати — `None`."""
    words = (text or '').strip().split()
    m = VERSION_RE.match(words[0]) if words else None
    return tuple(int(x) for x in m.groups()) if m else None


def version_text(parsed):
    return '.'.join(str(x) for x in parsed)


def version_warning(parsed):
    """`'newer'` / `'older'` щодо перевіреної версії; збігається — `None`. Попередження, не блокування."""
    tested = parse_version(TESTED_VERSION)
    if parsed is None or parsed == tested:
        return None
    return 'newer' if parsed > tested else 'older'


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
    def __init__(self, *, run=run, environ=None, which=shutil.which, login_shell_cmd=None, claude_candidates=CLAUDE_CANDIDATES,
                 clock=time.monotonic, busy=None):
        self._run = run
        self._busy = busy or (lambda: 0)        # () -> скільки ходів агентів іде зараз (`agent_hub.Hub.busy`, план A2); у стадії A не використовується
        self._environ = environ if environ is not None else os.environ
        self._which = which
        self._login = login_shell_cmd or self._login_shell
        self._candidates = claude_candidates
        self._clock = clock
        self._claude_hit = None
        self._claude_lock = threading.Lock()      # окремий від `_lock`: пошук `claude` не чекає на знімок, і навпаки
        self._cache = None
        self._lock = threading.Lock()

    def busy(self):
        return self._busy()

    # ---------- знахідки ----------

    def _login_shell(self, name):
        """Крайній засіб: login+interactive zsh читає ~/.zshrc, де живуть nvm/volta (15 с)."""
        lines = [x.strip() for x in self._run(['zsh', '-lic', f'command -v {name}'], 15)[1].splitlines() if x.strip()]
        return lines[-1] if lines else ''

    def test_cmd(self):
        """Шов тестів: argv із `DEAI_AGENT_CLAUDE_CMD`, лише в ізольованому прогоні (інакше змінна ігнорується)."""
        raw = self._environ.get(TEST_CMD_ENV)
        if not raw or not isolation.isolated():
            return None
        try:
            argv = json.loads(raw)
        except ValueError:
            return None
        return argv if isinstance(argv, list) and argv and all(isinstance(x, str) for x in argv) else None

    def find_claude(self, fresh=False):
        """Шлях до `claude`. Знахідка живе стільки, скільки знімок (`CACHE_S`): шлях питає кожне відкриття чату, а для nvm/volta пошук — це
        login-shell на секунди. `fresh=True` шукає знову."""
        with self._claude_lock:
            hit = self._claude_hit
            if not fresh and hit is not None and self._clock() - hit[0] <= CACHE_S:
                return hit[1]
        p = self._find_claude_now()
        with self._claude_lock:
            self._claude_hit = (self._clock(), p)
        return p

    def _find_claude_now(self):
        p = self._which('claude')
        if p:
            return p
        for c in self._candidates:
            c = os.path.expanduser(c)
            if os.path.isfile(c) and os.access(c, os.X_OK):
                return c
        p = self._login('claude')
        return p if p and os.path.isabs(p) and os.access(p, os.X_OK) else None

    def launch_argv(self):
        """Початок команди запуску: `[claude]`; у тестах — шов. `None`, коли `claude` не знайдено."""
        t = self.test_cmd()
        if t:
            return t
        p = self.find_claude()
        return [p] if p else None

    def claude_path(self):
        return None if self.test_cmd() else self.find_claude()

    # ---------- стан ----------

    def _probe(self, fresh=False):
        claude = self.find_claude(fresh)
        cl, au, ok = {'found': False, 'path': None, 'version': None}, {'state': 'unknown', 'method': None}, False
        if claude:
            # той самий чистий конверт, що в процесу чату: ключ API з оточення не «залогінює» рядок; каталог `claude` першим у PATH
            clean = agent_proc.build_env(self._environ, [os.path.dirname(claude)])
            rc, out, _e = self._run([claude, '--version'], 10, env=clean)
            ver = parse_version(out)
            cl = {'found': True, 'path': claude, 'version': version_text(ver) if ver else None}
            ok = ver is not None
            rc, out, _e = self._run([claude, 'auth', 'status'], 10, env=clean)
            au = parse_auth(out)
            if au['state'] == 'unknown' and rc == 1 and not out.strip():
                au = {'state': 'logged-out', 'method': None}
        return cl, au, ok

    def snapshot(self, fresh=False):
        """`GET /api/agent/runtime`: `{state, ready, claude: {found, path, version, tested}, auth, warning?, reason?}`. `reason: 'platform'` — Windows. Стани: `ready`, `no-claude`,
        `not-logged-in`, `error` (`claude` є, а версію не прочитати). Повільні перевірки кешуються на 60 с."""
        if sys.platform.startswith('win'):          # групи процесів, SIGINT і `ps` — лише POSIX: режиму агента на Windows у стадії A нема, нічого не запускаємо
            return {'state': 'error', 'ready': False, 'reason': 'platform', 'claude': {'found': False, 'path': None, 'version': None, 'tested': TESTED_VERSION},
                    'auth': {'state': 'unknown', 'method': None}}
        if self.test_cmd():
            return {'state': 'ready', 'ready': True, 'claude': {'found': True, 'path': None, 'version': 'test', 'tested': TESTED_VERSION},
                    'auth': {'state': 'logged-in', 'method': None}}
        with self._lock:
            hit = self._cache
            stale = fresh or hit is None or self._clock() - hit[0] > CACHE_S
        if stale:                                  # повільна перевірка (до ~25 с) поза замком: сусідні виклики не чекають на неї
            probed = (self._clock(), self._probe(fresh))
            with self._lock:
                hit = self._cache = probed
        claude, auth, ok = hit[1]
        if not claude['found']:
            state = 'no-claude'
        elif not ok:
            state = 'error'
        elif auth['state'] == 'logged-out':
            state = 'not-logged-in'
        else:
            state = 'ready'
        out = {'state': state, 'ready': state == 'ready', 'claude': dict(claude, tested=TESTED_VERSION), 'auth': auth}
        warn = version_warning(parse_version(claude['version'])) if ok else None
        if warn:
            out['warning'] = warn
        return out
```

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runtime 2>&1 | tail -6
```

Expected: `Ran 15 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

The account-data guard, the cache, the lookup order, the clean probe environment, the seam isolation rule and the warning-is-not-a-block rule must be killed.

Rows: `runtime-parse-auth-leaks-email`, `runtime-cache-forever`, `runtime-seam-ignores-isolation`, `runtime-version-probe-inherits-env`, `runtime-auth-probe-inherits-env`, `runtime-probe-env-without-claude-dir`, `runtime-claude-path-uncached`, `runtime-fresh-ignored`, `runtime-fresh-not-passed`, `runtime-probe-under-the-lock`, `runtime-no-version-warning`, `runtime-warning-blocks`, `runtime-logged-out-by-exit-code-lost`, `runtime-relative-login-shell-path`, `runtime-seam-runs-the-probe`, `runtime-busy-sensor-dropped`, `runtime-windows-runs-probes`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runtime-parse-auth-leaks-email \
  runtime-cache-forever \
  runtime-seam-ignores-isolation \
  runtime-version-probe-inherits-env \
  runtime-auth-probe-inherits-env \
  runtime-probe-env-without-claude-dir \
  runtime-claude-path-uncached \
  runtime-fresh-ignored \
  runtime-fresh-not-passed \
  runtime-probe-under-the-lock \
  runtime-no-version-warning \
  runtime-warning-blocks \
  runtime-logged-out-by-exit-code-lost \
  runtime-relative-login-shell-path \
  runtime-seam-runs-the-probe \
  runtime-busy-sensor-dropped \
  runtime-windows-runs-probes
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runtime 2>&1 | tail -6
git status --short
git diff --stat -- app/agent_runtime.py \
  tests/test_agent_runtime.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_runtime.py \
  tests/test_agent_runtime.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): runtime check for claude (version, login, tested-version warning)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_runtime.py \
  tests/test_agent_runtime.py
```

---

### Task 8: Runner: one chat from spawn to close

**Dedicated reviewer: yes**

**Files:**
- Create: `app/agent_runner.py`, `tests/test_agent_runner.py`


One `Chat` per chat id; it is a state machine (`closed → starting → idle ↔ running ↔ waiting → closed/error`) over a `Stream`. It spawns lazily with `--resume <sessionId>` when the index has one (a resumed process that exits before `system/init` is the error kind `gone`), sets a fresh bridge secret and the bridge environment on every spawn, applies a config change (mode, model, effort) at the next turn by respawn only when it really changed, and stores it only when `system/init` confirms it. `run_turn(content, on_end)` writes one user line (the `sent` mark is set BEFORE the write, so an exit during the write belongs to the right turn); `cancel` answers every open ask with a denial FIRST and then sends SIGINT; the next turn respawns with `--resume`. `bridge_ask(secret, payload)` is the function the HTTP route of plan A2 calls; once «Стоп» was pressed and the turn is still `running`/`waiting` it answers with a denial at once (no new card in the gap before SIGINT lands). `pending()` returns the SAME payloads the `permission`/`ask` events carried (plus `request` and `type`), so a reloaded tab can rebuild its cards. `pid()` (the live process or `None`), `last_event_at()` (monotonic time of the last line, for the silent-agent rule of spec A8a) and `always()` (the tool names of the «Завжди» rule; seeded from `ChatSpec.always`) are public reads. `close()` is safe against a spawn in flight: `_spawn` refuses to start once closing and stops what it already started; a spawn that fails after the config file was written removes the file and revokes the secret; a spawn failure inside a turn is the error kind `process` and state `error`, exactly like in `open` (a failure never becomes `protocol`/`idle`); a process that dies before the line is written still ends the turn. `turn_end` is emitted BEFORE the chat becomes `idle` again (`on_end` runs after both), so the `running` of a new turn can never precede the `turn_end` of the old one: callers start the next turn after `idle`, not inside the `turn_end` handler. A SIGINTed process gets up to `interrupt_wait_s` to leave on its own before the next turn terminates it. Cleaned lines: `init` keeps only `mcp__deai*` tools plus a `toolCount` and the slash commands `compact`/`autocompact`/`context`; `result` keeps `permission_denials` as `[{tool_name, tool_use_id}]` only (never the input) and `modelUsage.contextWindow`, which also goes into `turn_end.contextWindow`. Lines from `claude` are cleaned before they reach the sink (`clean_line`: init reduced to a few fields, `result` whitelisted without its text, hooks, account and unknown lines dropped). Error kinds are a closed tuple with FIXED texts; the cause of a failure never reaches the UI or a log (carry-over 13). Descendants are snapshotted and reaped on every exit and on close. Idle-close after 15 minutes and the limit of 3 live processes belong to the hub of plan A2, not here.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_runner.py`:

```python
"""Чат агента (`app/agent_runner.py`) проти фальшивого `claude`: запуск, прапори, налаштування, хід, помилки, міст дозволів, скасування, процеси."""
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'app'))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import agent_bridge  # noqa: E402
import agent_policy  # noqa: E402
import agent_runner as ar  # noqa: E402
import agent_stream  # noqa: E402
import scenarios  # noqa: E402

SID = scenarios.SID


def wait_for(pred, timeout=10.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if pred():
            return True
        time.sleep(0.01)
    return False


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


class CanvasStub:
    """Те, що робитиме `POST /api/agent/bridge` плану A2: секрет у заголовку → `chat.bridge_ask` → тіло відповіді."""

    def __init__(self, chat_getter):
        stub = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get('Content-Length', 0))) or b'{}')
                stub.seen.append((self.path, self.headers.get('X-Deai-Chat'), body))
                try:
                    out, code = chat_getter().bridge_ask(self.headers.get('X-Deai-Bridge-Secret'), body), 200
                except agent_bridge.BadSecret:
                    out, code = {'ok': False, 'error': 'bridge-secret'}, 403
                except agent_policy.PolicyError:
                    out, code = {'ok': False, 'error': 'bad-request'}, 400
                data = json.dumps(out).encode()
                self.send_response(code)
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        self.seen = []
        self.httpd = ThreadingHTTPServer(('127.0.0.1', 0), H)
        self.httpd.daemon_threads = True
        self.port = self.httpd.server_address[1]
        threading.Thread(target=self.httpd.serve_forever, args=(0.01,), daemon=True).start()

    def stop(self):
        self.httpd.shutdown()
        self.httpd.server_close()


class Harness:
    def __init__(self, tc, scenario, *, session_id=None, spec=None, snapshot_s=0.05, grace_s=2.0, interrupt_wait_s=2.0, hooks_off=True, prompt='agent mode text'):
        self.home = tempfile.mkdtemp(prefix='agent-home-')
        self.task = os.path.join(self.home, 'task')
        os.makedirs(self.task)
        tc.addCleanup(shutil.rmtree, self.home, True)
        self.log, self.bgpid = os.path.join(self.home, 'fake.log'), os.path.join(self.home, 'bg.pid')
        self.events, self.lock = [], threading.Lock()
        self.scenario_path = scenarios.write_scenario(self.home, scenario)
        self.canvas = CanvasStub(lambda: self.chat)
        tc.addCleanup(self.canvas.stop)
        self.deps = ar.Deps(home=self.home, launch_argv=lambda: scenarios.seam_argv(self.scenario_path, self.log, self.bgpid), claude_path=lambda: '/usr/bin/claude',
                            mcp_servers=lambda: [{'name': 'deai', 'command': 'python3', 'args': ['x'], 'env': [{'name': 'DEAI_PORT', 'value': '1'}]}],
                            system_prompt=lambda: prompt, canvas_port=lambda: self.canvas.port, hooks_off=lambda: hooks_off, snapshot_s=snapshot_s, grace_s=grace_s,
                            interrupt_wait_s=interrupt_wait_s,
                            environ={'HOME': self.home, 'PATH': os.environ.get('PATH', ''), 'ANTHROPIC_API_KEY': 'sk-x', 'CLAUDE_CODE_ENTRYPOINT': 'x',
                                     'CLAUDE_FOO': '1', 'AI_AGENT': 'a', 'HTTPS_PROXY': 'http://proxy.example:3128'})
        self.spec = spec or ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir=self.task, session_id=session_id)
        self.spec.task_dir = self.task
        tc.addCleanup(self._reap)                                    # виконається ПІСЛЯ chat.close: те, що тест навмисно зламав (підмінений вихід), не лишається жити
        self.chat = ar.Chat(self.spec, self.deps, self.sink)
        tc.addCleanup(self.chat.close)

    def _reap(self):
        """Страховка тестів: фальшиві `claude` цього тесту (за каталогом, що належить лише йому) і фонова оболонка добиваються за PID."""
        out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
        pids = [int(line.split(None, 1)[0]) for line in out.splitlines() if self.home in line and 'fake_claude.py' in line]
        try:
            with open(self.bgpid, encoding='utf-8') as f:
                pids.append(int(f.read().strip()))
        except (OSError, ValueError):
            pass
        for pid in pids:
            try:
                os.kill(pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass

    def sink(self, kind, payload):
        with self.lock:
            self.events.append((kind, payload))

    def kinds(self):
        with self.lock:
            return [k for k, _ in self.events]

    def of(self, kind):
        with self.lock:
            return [p for k, p in self.events if k == kind]

    def wait_kind(self, kind, n=1, timeout=10.0):
        return wait_for(lambda: len(self.of(kind)) >= n, timeout)

    def records(self, kind=None):
        try:
            with open(self.log, encoding='utf-8') as f:
                rows = [json.loads(x) for x in f if x.strip()]
        except OSError:
            return []
        return [r for r in rows if kind is None or r['kind'] == kind]

    def argvs(self):
        return [r['msg'] for r in self.records('argv')]

    def flag(self, name, n=-1):
        a = self.argvs()[n]
        return a[a.index(name) + 1] if name in a else None

    def go(self, text='go', on_end=None):
        # `turn_end` виходить ПЕРЕД «вільний» (state idle): наступний хід починаємо, коли чат уже вільний
        wait_for(lambda: self.chat.state not in ('running', 'waiting', 'starting'), 5)
        self.chat.run_turn(text, on_end=on_end)


def bounded_ask(h, secret, payload):
    """`bridge_ask` у потоці: або тіло відповіді, або виняток; застряг (чекає людину) — `TimeoutError`, а не зависання тесту."""
    box = {}

    def call():
        try:
            box['r'] = h.chat.bridge_ask(secret, payload)
        except BaseException as e:  # noqa: BLE001
            box['e'] = e
    th = threading.Thread(target=call, daemon=True)
    th.start()
    th.join(2)
    if th.is_alive():
        h.chat._deny_all('test cleanup')
        th.join(2)
        raise TimeoutError('bridge_ask чекає людину')
    if 'e' in box:
        raise box['e']
    return box['r']


class Spawn(unittest.TestCase):
    def test_flags_env_and_mcp_config_of_a_new_chat(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        self.assertEqual(h.chat.state, 'idle')
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        a = h.argvs()[0]
        for pair in (('--input-format', 'stream-json'), ('--output-format', 'stream-json'), ('--permission-mode', 'acceptEdits'),
                     ('--permission-prompt-tool', 'mcp__deai_perm__approve'), ('--settings', '{"disableAllHooks":true}'), ('--append-system-prompt', 'agent mode text')):
            self.assertEqual(a[a.index(pair[0]) + 1], pair[1], pair[0])
        for flag in ('-p', '--verbose', '--include-partial-messages'):
            self.assertIn(flag, a)
        for flag in ('--resume', '--model', '--effort', '--strict-mcp-config'):
            self.assertNotIn(flag, a, flag)
        cfg_path = a[a.index('--mcp-config') + 1]
        self.assertEqual(oct(os.stat(cfg_path).st_mode & 0o777), '0o600')
        with open(cfg_path) as f:
            cfg = json.load(f)['mcpServers']
        self.assertEqual(sorted(cfg), ['deai', 'deai_perm'])
        self.assertEqual(cfg['deai']['env'], {'DEAI_PORT': '1'})
        self.assertEqual(sorted(cfg['deai_perm']['env']), ['DEAI_BRIDGE_SECRET', 'DEAI_CHAT', 'DEAI_PORT'])
        self.assertEqual(cfg['deai_perm']['env']['DEAI_PORT'], str(h.canvas.port))
        self.assertTrue(cfg['deai_perm']['args'][-1].endswith(os.path.join('bin', 'deai-permission-mcp.py')))
        self.assertEqual(h.records('cwd')[0]['msg'], os.path.realpath(h.task))

    def test_hooks_all_passes_no_settings_flag(self):
        h = Harness(self, 'handshake', hooks_off=False)
        h.chat.open()
        self.assertTrue(wait_for(lambda: h.argvs()))
        self.assertNotIn('--settings', h.argvs()[0])

    def test_stored_model_and_effort_become_flags_and_are_confirmed_by_init(self):
        spec = ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir='x', mode='plan', model='sonnet', effort='high')
        h = Harness(self, 'handshake', spec=spec)
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--model'), h.flag('--effort'), h.flag('--permission-mode')), ('sonnet', 'high', 'plan'))
        self.assertEqual((h.chat.current('model'), h.chat.current('effort'), h.chat.current('mode')), ('sonnet', 'high', 'plan'))

    def test_the_process_gets_the_clean_env(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        keys = h.records('env')[0]['msg']
        for k in ('ANTHROPIC_API_KEY', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_FOO', 'AI_AGENT', 'CLAUDE_CODE_EXECUTABLE'):
            self.assertNotIn(k, keys, k)
        self.assertIn('HTTPS_PROXY', keys)

    def test_the_directory_of_claude_is_first_on_the_path_of_the_process(self):
        h = Harness(self, 'handshake')
        h.deps.claude_path = lambda: '/opt/zz-claude-bin/claude'
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.records('path')[0]['msg'].split(':')[0], '/opt/zz-claude-bin')

    def test_open_twice_starts_one_process(self):
        h = Harness(self, 'handshake')
        ts = [threading.Thread(target=h.chat.open) for _ in range(3)]
        for t in ts:
            t.start()
        for t in ts:
            t.join(10)
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, len(h.argvs())), ('idle', 1))

    def test_failures_of_open_end_in_error_without_leaking_the_cause(self):
        for what in ('no_argv', 'bad_launch', 'mcp_raises', 'bad_value'):
            h = Harness(self, 'handshake')
            if what == 'no_argv':
                h.deps.launch_argv = lambda: None
            elif what == 'bad_launch':
                h.deps.launch_argv = lambda: ['/nonexistent/claude-SECRET-DETAIL']
            elif what == 'mcp_raises':
                h.deps.mcp_servers = lambda: 1 / 0
            else:
                h.spec.model = '--dangerously-skip-permissions'
            h.chat.open()
            self.assertEqual(h.chat.state, 'error', what)
            self.assertIsNone(h.chat._stream, what)
            err = h.of('error')[0]
            self.assertEqual((err['kind'], err['text']), ('process', ar.ERROR_TEXT['process']), what)
            self.assertNotIn('SECRET-DETAIL', json.dumps(h.events), what)
            self.assertNotIn('ZeroDivisionError', json.dumps(h.events), what)

    def test_init_may_come_at_process_start_or_with_the_turn(self):
        for name in ('init_start', 'handshake'):
            h = Harness(self, name)
            h.chat.open()
            h.go()
            self.assertTrue(h.wait_kind('turn_end'), name)
            self.assertEqual(h.spec.session_id, SID, name)
            self.assertEqual([p['model'] for p in h.of('line') if p.get('subtype') == 'init'], ['claude-default'], name)



class Turns(unittest.TestCase):
    def test_turn_streams_cleaned_lines_and_ends(self):
        h = Harness(self, 'turn_text')
        h.chat.open()
        ended = []
        h.go('hello', on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle' and ended))
        self.assertEqual(ended, ['completed'])
        types = [(p['type'], p.get('subtype')) for p in h.of('line')]
        self.assertEqual(types[0], ('system', 'init'))
        self.assertEqual(types[-1], ('result', 'success'))
        self.assertEqual({t for t, _ in types}, {'system', 'stream_event', 'assistant', 'user', 'result'})
        init = h.of('line')[0]
        self.assertEqual(sorted(init), ['model', 'permissionMode', 'session_id', 'slash_commands', 'subtype', 'toolCount', 'tools', 'type'])
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['error'], te['cancelled'], te['cost'], te['usage']['output_tokens']), ('completed', None, False, 0.0123, 16))
        self.assertEqual(h.of('config')[0]['sessionId'], SID)

    def test_noise_unknown_types_and_account_data_never_reach_the_stream(self):
        h = Harness(self, 'noise')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        blob = json.dumps(h.events)
        self.assertNotIn('ACCOUNT', blob)
        self.assertNotIn('hook_started', blob)
        self.assertNotIn('zzz', blob)
        self.assertEqual(h.of('turn_end')[0]['error'], None)
        s = h.chat._stream
        self.assertEqual((s.malformed, s.oversized), (2, 0))
        systems = [l for l in h.of('line') if l.get('type') == 'system']
        self.assertEqual([l.get('subtype') for l in systems], ['init'], 'з рядків system доходить лише init: акаунт, хуки та інше відкинуті')

    def test_a_second_turn_while_running_is_busy_and_a_bad_content_changes_nothing(self):
        h = Harness(self, 'long')
        h.chat.open()
        with self.assertRaises(ValueError):
            h.chat.run_turn([{'type': 'document'}])
        self.assertEqual(h.chat.state, 'idle')
        h.go()
        with self.assertRaises(ar.Busy):
            h.go('again')

    def test_second_turn_reuses_the_process(self):
        h = Harness(self, 'two_turns')
        h.chat.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(len(h.argvs()), 1)
        self.assertEqual(len(h.records('user')), 2)

    def test_image_blocks_reach_the_process_as_base64(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        png = 'iVBORw0KGgo='
        h.go([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': png}}, {'type': 'text', 'text': 'look'}])
        self.assertTrue(h.wait_kind('turn_end'))
        line = json.loads(h.records('user')[0]['msg'])
        self.assertEqual(line['message']['content'][0]['source']['data'], png)
        self.assertEqual(line['message']['content'][1], {'type': 'text', 'text': 'look'})

    def test_error_kinds_are_told_apart_and_text_is_fixed(self):
        for scenario, kind in (('auth_error', 'auth'), ('limit_error', 'limit'), ('billing_error', 'billing'), ('odd_error', 'protocol'), ('rate_other', 'limit')):
            h = Harness(self, scenario)
            h.chat.open()
            h.go()
            self.assertTrue(h.wait_kind('turn_end'), scenario)
            err = h.of('error')[0]
            self.assertEqual((err['kind'], err['text']), (kind, ar.ERROR_TEXT[kind]), scenario)
            self.assertEqual((h.chat.state, h.of('turn_end')[0]['error']), ('idle', kind), scenario)
            self.assertNotIn('Invalid API key', json.dumps(h.events), scenario)

    def test_a_limit_from_the_rate_event_marks_a_bland_error_but_only_for_its_own_turn(self):
        h = Harness(self, 'rate_then_odd')
        h.chat.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.rate['status'], 'rejected')
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(h.of('error')[0]['kind'], 'protocol', 'ліміт попереднього ходу не належить цій помилці')

    def test_classify_result_table(self):
        c = ar.classify_result
        self.assertIsNone(c({'is_error': False, 'result': 'Invalid API key'}))
        self.assertIsNone(c({'is_error': True, 'terminal_reason': 'aborted_streaming', 'result': 'x'}))
        self.assertEqual(c({'is_error': True, 'result': 'Credit balance is too low'}), 'billing')
        self.assertEqual(c({'is_error': True, 'result': 'boom'}, {'status': 'rejected'}), 'limit')
        self.assertEqual(c({'is_error': True, 'result': '5-hour limit reached'}), 'limit')
        self.assertEqual(c({'is_error': True, 'result': 'x', 'api_error_status': 401}), 'auth')
        self.assertEqual(c({'is_error': True, 'result': 'Please run /login'}), 'auth')
        self.assertEqual(c({'is_error': True, 'result': 'boom'}), 'protocol')
        self.assertTrue(set(ar.ERROR_TEXT) == set(ar.ERROR_KINDS))

    def test_crash_mid_turn(self):
        h = Harness(self, 'crash')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertEqual(h.of('error')[-1]['kind'], 'process')
        self.assertEqual((h.of('turn_end')[0]['stopReason'], h.of('turn_end')[0]['error']), ('error', 'process'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.chat.open()                                             # «Перезапустити»: `--resume` тієї ж сесії
        self.assertTrue(wait_for(lambda: len(h.argvs()) == 2))
        self.assertEqual((h.chat.state, h.flag('--resume')), ('idle', SID))

    def test_an_exit_during_the_write_belongs_to_the_turn_being_written(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        stream = h.chat._stream

        def send(line):
            h.chat._on_exit(stream, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
            raise agent_stream.StreamClosed()
        stream.send = send
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 3))
        self.assertEqual(h.of('turn_end')[0]['error'], 'process')

    def test_an_exit_that_lands_right_after_a_successful_write_is_still_this_turns(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        stream = h.chat._stream

        def send(line):                                                  # запис удався, а процес зник до того, як `send` повернувся
            h.chat._on_exit(stream, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        stream.send = send
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 3))
        self.assertEqual(h.of('turn_end')[0]['error'], 'process')

    def test_exit_without_a_result_is_a_process_error(self):
        h = Harness(self, 'no_result')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'process'))

    def test_a_resume_that_exits_before_init_is_gone(self):
        h = Harness(self, 'gone', session_id=SID)
        h.chat.open()
        self.assertTrue(h.wait_kind('error'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'gone'))
        self.assertEqual(h.flag('--resume'), SID)
        h2 = Harness(self, 'crash')
        h2.chat.open()
        h2.go()
        self.assertTrue(h2.wait_kind('turn_end'))
        self.assertEqual(h2.of('error')[0]['kind'], 'process', 'без --resume це не `gone`')

    def test_a_resumed_chat_works_and_keeps_its_session(self):
        h = Harness(self, 'handshake', session_id=SID)
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--resume'), h.spec.session_id, h.chat.state), (SID, SID, 'idle'))


class Config(unittest.TestCase):
    def test_a_changed_value_respawns_with_resume_and_new_flags_only_when_it_changed(self):
        h = Harness(self, 'two_turns')
        h.chat.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        pid = h.chat._stream.pid
        self.assertEqual(h.chat.set_config('mode', 'acceptEdits'), {'held': False})       # те саме значення: процес не чіпаємо
        self.assertEqual(h.chat._stream.pid, pid)
        self.assertEqual(h.chat.set_config('mode', 'plan'), {'held': False})
        self.assertTrue(wait_for(lambda: not alive(pid)))
        self.assertEqual(h.chat.current('mode'), 'acceptEdits', 'записується лише те, що процес підтвердив')
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.flag('--permission-mode'), h.flag('--resume')), (2, 'plan', SID))
        self.assertEqual(h.chat.current('mode'), 'plan')
        self.assertEqual(h.chat.set_config('model', 'haiku'), {'held': False})
        h.go('three')
        self.assertTrue(h.wait_kind('turn_end', 3))
        self.assertEqual((h.flag('--model'), h.chat.current('model')), ('haiku', 'haiku'))

    def test_a_change_during_a_turn_is_held_until_it_ends(self):
        h = Harness(self, 'long')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        self.assertEqual(h.chat.set_config('effort', 'high'), {'held': True})
        self.assertEqual(h.chat.held, {'effort': 'high'})
        self.assertTrue(alive(pid))
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.held, h.chat.state), ({}, 'idle'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(h.flag('--effort'), 'high')

    def test_bad_values_are_refused(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        for cid, v in (('mode', 'bypassPermissions'), ('mode', 'dontAsk'), ('mode', 'default'), ('model', '--dangerously'), ('model', ''), ('model', 5),
                       ('effort', 'a b'), ('fast', 'on'), ('nope', 'x')):
            with self.assertRaises(ValueError, msg=(cid, v)):
                h.chat.set_config(cid, v)

    def test_a_model_the_init_does_not_confirm_is_not_stored(self):
        h = Harness(self, 'init_other_model')
        h.chat.open()
        h.chat.set_config('model', 'sonnet')
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertIsNone(h.spec.model)
        self.assertEqual(h.of('config')[-1]['actual']['model'], 'claude-other')

    def test_a_mode_the_init_does_not_confirm_fails_the_chat(self):
        h = Harness(self, 'init_other_mode')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'protocol'))
        self.assertIsNone(h.chat._stream)

    def test_the_cli_default_mode_name_is_accepted_for_manual(self):
        spec = ar.ChatSpec(chat_id='a-test', space='s1', task='t1', task_dir='x', mode='manual')
        h = Harness(self, 'handshake', spec=spec)
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--permission-mode'), h.chat.state, h.chat.current('mode')), ('manual', 'idle', 'manual'))


def start_turn(tc, scenario, **kw):
    h = Harness(tc, scenario, **kw)
    h.chat.open()
    h.go()
    return h


def card(h, n=1):
    tc_ok = h.wait_kind('permission', n)
    return h.of('permission')[n - 1] if tc_ok else None


def fake_bridge_answers(h):
    return {r['kind'].split(':', 1)[1]: r['msg'] for r in h.records() if r['kind'].startswith('bridge:')}


class Asks(unittest.TestCase):
    def test_a_write_in_the_task_reaches_the_designer_and_allow_once_reaches_the_agent(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        self.assertEqual((c['what'], c['target'], c['outside'], c['options']), ('edit', 'a.css', False, ['allow_once', 'allow_always', 'reject_once']))
        self.assertEqual(h.chat.state, 'waiting')
        self.assertEqual(h.chat.pending(), [dict(c, type='permission')])
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end'))
        got = fake_bridge_answers(h)['toolu_1']
        self.assertEqual((got['blocks'], got['keys']), (1, ['content']))
        self.assertEqual(got['body'], {'behavior': 'allow', 'updatedInput': {'file_path': os.path.realpath(h.task) + '/a.css', 'content': 'x'}})
        self.assertEqual(h.of('permission.done')[0]['outcome'], 'allow_once')
        self.assertEqual(h.chat.pending(), [])

    def test_deai_read_and_answer_tools_are_allowed_without_a_card_and_the_others_ask(self):
        h = start_turn(self, 'perm_deai')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [])
        self.assertEqual(fake_bridge_answers(h)['toolu_d']['body']['behavior'], 'allow')
        h2 = start_turn(self, 'perm_flow_edit')
        self.assertIsNotNone(card(h2))
        self.assertEqual(card(h2)['what'], 'other')

    def test_a_path_outside_the_task_is_a_card_marked_outside_and_is_never_denied_by_the_bridge(self):
        h = start_turn(self, 'perm_outside')
        c = card(h)
        self.assertEqual((c['outside'], c['target']), (True, '/etc/deai-outside.txt'))
        h.chat.answer_permission(c['request'], 'reject_once')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body'], {'behavior': 'deny', 'message': agent_policy.DECLINE_MESSAGE})

    def test_allow_always_adds_only_a_session_rule_and_survives_a_respawn(self):
        h = start_turn(self, 'perm_two_writes')
        c = card(h)
        h.chat.answer_permission(c['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        body = fake_bridge_answers(h)['toolu_1']['body']
        self.assertEqual(body['updatedPermissions'], [{'type': 'addRules', 'rules': [{'toolName': 'Write'}], 'behavior': 'allow', 'destination': 'session'}])
        self.assertEqual(len(h.of('permission')), 1, 'другий Write пішов за правилом сесії, не питаючи')
        h.chat.set_config('mode', 'plan')                                   # перезапуск процесу: правило сесії Claude Code зникло, правило моста лишилось
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'perm_write'), h.log)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(len(h.of('permission')), 1, '«Завжди для цього» тримає міст у межах чату')
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body']['behavior'], 'allow')

    def test_allow_always_does_not_cover_a_path_outside_the_task(self):
        h = start_turn(self, 'perm_write')
        h.chat.answer_permission(card(h)['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'perm_outside'), h.log)
        h.chat.set_config('mode', 'plan')
        h.go('again')
        c = card(h, 2)
        self.assertEqual(c['outside'], True)

    def test_an_answer_with_an_unoffered_kind_keeps_the_ask_open_and_an_unknown_one_is_a_keyerror(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        with self.assertRaises(agent_policy.PolicyError):
            h.chat.answer_permission(c['request'], 'reject_always')
        with self.assertRaises(KeyError):
            h.chat.answer_permission('nope', 'allow_once')
        with self.assertRaises(KeyError):
            h.chat.answer_question(c['request'], 'accept', {})
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_permission(c['request'], 'reject_once')
        self.assertTrue(wait_for(lambda: h.chat.state == 'running' or h.of('turn_end')), 'відповів на останній запит — знову «працює», а не вічне «чекає»')
        with self.assertRaises(KeyError):
            h.chat.answer_permission(c['request'], 'allow_once')

    def test_a_permission_key_is_not_a_question_key_and_back(self):
        h = start_turn(self, 'ask')
        self.assertTrue(h.wait_kind('ask'))
        with self.assertRaises(KeyError):
            h.chat.answer_permission(h.of('ask')[0]['request'], 'allow_once')
        self.assertEqual(h.chat.state, 'waiting')

    def test_after_the_last_answer_the_state_is_running_again_while_the_turn_goes_on(self):
        h = start_turn(self, 'perm_slow')
        c = card(h)
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(wait_for(lambda: h.chat.state == 'running', 1.0))
        self.assertTrue(h.wait_kind('turn_end', 1, 6))

    def test_question_card_answer_and_validation(self):
        h = start_turn(self, 'ask')
        self.assertTrue(h.wait_kind('ask'))
        ask = h.of('ask')[0]
        self.assertEqual([(q['key'], q['label'], q['multi'], q['custom'], [o['value'] for o in q['options']]) for q in ask['questions']],
                         [('question_0', 'Which style?', False, True, ['accent', 'ghost']), ('question_1', 'Where?', True, True, ['header', 'footer'])])
        for bad in ({'question_0': 'neon', 'question_1': ['header']}, {'question_0': 'accent'}, {'question_0': 'accent', 'question_0_custom': 'x', 'question_1': ['header']}):
            with self.assertRaises(agent_policy.PolicyError, msg=bad):
                h.chat.answer_question(ask['request'], 'accept', bad)
        self.assertEqual(h.chat.state, 'waiting')
        h.chat.answer_question(ask['request'], 'accept', {'question_0_custom': 'round ghost', 'question_1': ['header', 'footer']})
        self.assertTrue(h.wait_kind('turn_end'))
        body = fake_bridge_answers(h)['toolu_q']['body']
        self.assertEqual(body['behavior'], 'allow')
        self.assertEqual(body['updatedInput']['answers'], {'Which style?': 'round ghost', 'Where?': 'header, footer'})
        self.assertEqual(body['updatedInput']['questions'], scenarios.QUESTIONS)

    def test_skipping_a_question_denies_with_the_message(self):
        h = start_turn(self, 'ask')
        self.assertTrue(h.wait_kind('ask'))
        h.chat.answer_question(h.of('ask')[0]['request'], 'decline')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(fake_bridge_answers(h)['toolu_q']['body'], {'behavior': 'deny', 'message': agent_policy.SKIP_MESSAGE})

    def refused(self, h, given, payload, exc, msg=None):
        """`bridge_ask` має відмовити одразу; якщо він застряг (чекає людину), це збій тесту, а не зависання."""
        box = {}

        def call():
            try:
                box['r'] = h.chat.bridge_ask(given, payload)
            except BaseException as e:  # noqa: BLE001
                box['e'] = e
        th = threading.Thread(target=call, daemon=True)
        th.start()
        th.join(2)
        if th.is_alive():
            h.chat._deny_all('test cleanup')
            th.join(2)
            self.fail(f'bridge_ask чекає людину замість відмови: {msg}')
        self.assertIsInstance(box.get('e'), exc, msg)

    def test_a_wrong_secret_and_a_bad_request_are_refused(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        secret = h.chat._secret._value
        for given in (None, '', 'x', secret + 'x', secret[:-1]):
            self.refused(h, given, {'tool_name': 'Write', 'input': {}}, agent_bridge.BadSecret, given)
        for bad in (None, [], {}, {'tool_name': 5}, {'tool_name': 'Write', 'input': 'x'}):
            self.refused(h, secret, bad, agent_policy.PolicyError, bad)
        self.assertEqual(h.chat.pending(), [])

    def test_the_secret_is_new_on_every_spawn_and_dead_after_the_process_is_gone(self):
        h = start_turn(self, 'handshake')
        self.assertTrue(h.wait_kind('turn_end'))
        first = h.chat._secret._value
        self.assertTrue(first)
        h.chat.set_config('mode', 'plan')
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        self.assertIsNone(h.chat._secret._value)
        self.refused(h, first, {'tool_name': 'Write', 'input': {}}, agent_bridge.BadSecret)
        h.go('again')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertNotEqual(h.chat._secret._value, first)


class Cancel(unittest.TestCase):
    def test_a_long_turn_stops_with_sigint_and_the_next_turn_resumes(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        self.assertTrue(h.chat.cancel())
        self.assertTrue(h.wait_kind('turn_end'))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled'], te['error']), ('aborted_streaming', True, None))
        self.assertEqual((h.chat.state, h.of('error')), ('idle', []))
        self.assertTrue(wait_for(lambda: not alive(pid)))
        self.assertTrue(wait_for(lambda: h.chat._secret._value is None), 'секрет мосту не чинний, щойно процес пішов')
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.go('after')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual((len(h.argvs()), h.flag('--resume'), h.of('turn_end')[1]['stopReason']), (2, SID, 'completed'))

    def test_cancel_denies_every_open_ask_before_it_interrupts(self):
        h = start_turn(self, 'long_perm')
        c = card(h)
        order = []
        real = h.chat._stream.interrupt
        h.chat._stream.interrupt = lambda: (order.append(('interrupt', len(h.chat.pending()))), real())
        self.assertTrue(h.chat.cancel())
        self.assertTrue(h.wait_kind('turn_end'))
        done = h.of('permission.done')
        self.assertEqual((len(done), done[0]['request'], done[0]['outcome']), (1, c['request'], 'cancelled'))
        self.assertEqual(fake_bridge_answers(h)['toolu_1']['body'], {'behavior': 'deny', 'message': agent_policy.STOP_MESSAGE})
        self.assertEqual(order, [('interrupt', 0)], 'до SIGINT усі запити вже відхилено')
        self.assertEqual(h.chat.pending(), [])

    def test_cancel_before_the_line_is_written_writes_nothing(self):
        h = Harness(self, 'long')
        h.chat.open()
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda: (gate.wait(8), real())[1]
        h.go()
        self.assertTrue(h.chat.cancel())
        gate.set()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.records('user'), [])
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled']), ('aborted_streaming', True))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))

    def test_cancel_when_idle_or_after_the_process_is_gone_is_a_noop_or_safe(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        self.assertFalse(h.chat.cancel())
        h2 = start_turn(self, 'long')
        self.assertTrue(h2.wait_kind('line', 3))
        h2.chat._stream = None
        self.assertTrue(h2.chat.cancel())

    def test_a_process_that_ignores_sigint_is_terminated_after_the_wait(self):
        h = Harness(self, 'ignore_int', interrupt_wait_s=0.3, grace_s=0.5)
        h.chat.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        t0 = time.monotonic()
        h.chat.cancel()
        self.assertTrue(wait_for(lambda: not alive(pid), 6))
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertLess(time.monotonic() - t0, 6)
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled'], te['error'], h.of('error')), ('aborted_streaming', True, None, []), 'вихід після «Стоп» — не збій')

    def test_a_process_that_ignores_sigint_and_sigterm_is_killed(self):
        h = Harness(self, 'ignore_both', interrupt_wait_s=0.2, grace_s=0.3)
        h.chat.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        h.chat.cancel()
        self.assertTrue(wait_for(lambda: not alive(pid), 6))


class Processes(unittest.TestCase):
    def _start_bg(self, h):
        h.chat.open()
        h.go()
        self.assertTrue(wait_for(lambda: os.path.exists(h.bgpid) and open(h.bgpid).read().strip()))
        pid = int(open(h.bgpid).read())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        return pid

    def test_a_background_shell_is_reaped_on_stop_and_on_close(self):
        h = Harness(self, 'bg_shell')
        pid = self._start_bg(h)
        time.sleep(0.3)                                  # знімок нащадків (кожні 0,05 с у тесті)
        h.chat.cancel()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: not alive(pid)), 'нащадок мусить померти разом зі зупинкою ходу')

    def test_snapshots_find_a_shell_that_outlives_a_crashed_process(self):
        h = Harness(self, 'bg_crash', snapshot_s=0.05)
        pid = self._start_bg(h)
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertTrue(wait_for(lambda: not alive(pid)), 'оболонку, що пережила `claude`, знайшли знімки')

    def test_close_does_not_wait_for_a_shell_that_ignores_sigterm_and_holds_the_pipe(self):
        h = Harness(self, 'bg_hold', grace_s=0.5)
        pid = self._start_bg(h)
        time.sleep(0.3)
        t0 = time.monotonic()
        h.chat.close()
        self.assertLess(time.monotonic() - t0, 5)
        self.assertEqual(h.chat.state, 'closed')

    def test_our_own_stop_is_not_reported_as_a_crash_and_close_ends_a_running_turn(self):
        h = Harness(self, 'long')
        h.chat.open()
        ended = []
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        h.chat.close()
        self.assertFalse(alive(pid))
        self.assertEqual((h.chat.state, h.of('error'), ended), ('closed', [], ['aborted_streaming']))
        self.assertEqual(h.of('turn_end')[0]['cancelled'], True)
        self.assertFalse(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-test.mcp.json')))

    def test_close_denies_open_asks_and_a_late_ask_gets_a_denial_not_a_card(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        secret = h.chat._secret._value
        h.chat.close()
        self.assertEqual(h.of('permission.done')[0]['request'], c['request'])
        self.assertEqual(h.chat.pending(), [])
        h.chat._secret._value = secret                       # секрет уже відкликано; перевіряємо саме закритий реєстр
        box = {}
        th = threading.Thread(target=lambda: box.update(b=h.chat.bridge_ask(secret, {'tool_name': 'Write', 'input': {'file_path': 'a'}})), daemon=True)
        th.start()
        th.join(3)
        self.assertFalse(th.is_alive(), 'запит до закритого чату не чекає людину')
        self.assertEqual(box['b']['behavior'], 'deny')
        self.assertEqual(len(h.of('permission')), 1)


class Internals(unittest.TestCase):
    """Гонки, які важко відтворити процесом: перевіряємо їх напряму."""

    def test_the_exit_of_an_old_process_does_not_fail_a_turn_that_was_never_sent_to_it(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        old = h.chat._stream
        h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event()}        # хід ще чекає запуску нового процесу
        h.chat.state = 'running'
        h.chat._on_exit(old, {'code': 0, 'saw_init': True, 'saw_result': True, 'stopping': True, 'malformed': 0, 'oversized': 0})
        self.assertEqual(([k for k in h.kinds() if k in ('error', 'turn_end')], h.chat._stream), ([], None))
        self.assertFalse(h.chat._turn['done'])

    def test_a_stopped_process_that_is_still_dying_is_not_reused_for_the_next_turn(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        old = h.chat._stream
        stopped = []
        real_stop = old.stop
        old.stopping = True                                                            # SIGINT уже надіслано, процес ще живий
        old.stop = lambda: (stopped.append(1), real_stop())
        fresh = h.chat._ensure_stream()
        self.assertEqual((stopped, fresh is old), ([1], False))
        self.assertTrue(fresh.alive())

    def test_a_held_change_stops_an_idle_process_when_the_turn_ends_normally(self):
        h = Harness(self, 'slow_turn')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        self.assertEqual(h.chat.set_config('model', 'haiku'), {'held': True})
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: not alive(pid)), 'простій процес із чужими прапорами зупинено; новий запуститься з --resume')
        self.assertEqual((h.chat.state, h.chat.held), ('idle', {}))

    def test_a_config_change_while_starting_is_held_and_applied_after_open(self):
        h = Harness(self, 'handshake')
        h.chat.state = 'starting'
        self.assertEqual(h.chat.set_config('effort', 'low'), {'held': True})
        h.chat.state = 'closed'
        h.chat.open()
        self.assertEqual((h.chat.state, h.chat.held), ('idle', {}))
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.flag('--effort'), 'low')


class Review(unittest.TestCase):
    """Правки за рецензією: гонки закриття й запуску, збої запуску, зовнішні поля подій, порядок кінця ходу."""

    def cfg(self, h):
        return os.path.join(h.home, 'agent', 'run', h.spec.chat_id + '.mcp.json')

    def test_close_during_a_respawn_leaves_no_process_and_no_user_line(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        self.assertTrue(wait_for(lambda: h.argvs()))
        built = []
        real_init = agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (built.append(1), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat._stop_process()                                         # наступний хід мусить запускати процес наново
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda: (gate.wait(8), real())[1]
        h.go()
        h.chat.close()
        gate.set()
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled']), ('aborted_streaming', True))
        time.sleep(0.3)
        self.assertEqual((built, len(h.argvs())), ([], 1), 'після закриття другий процес навіть не запускали')
        self.assertEqual(h.records('user'), [])
        self.assertEqual((h.chat.state, h.of('error')), ('closed', []))
        self.assertFalse(os.path.exists(self.cfg(h)))

    def test_a_closing_chat_stops_the_process_it_just_obtained_and_writes_nothing(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        pid = h.chat.pid()
        gate = threading.Event()
        real = h.chat._ensure_stream

        def ensure():
            s = real()
            h.chat._closing = True                                     # `close` пройшов між запуском і записом (імітуємо, не зупиняючи процес)
            return s
        h.chat._ensure_stream = ensure
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        self.assertEqual(h.records('user'), [])
        self.assertTrue(wait_for(lambda: not alive(pid)))
        gate.set()

    def test_open_racing_with_close_does_not_leave_a_process(self):
        h = Harness(self, 'handshake')
        gate = threading.Event()
        real = h.deps.launch_argv

        def slow_argv():
            gate.wait(8)
            return real()
        h.deps.launch_argv = slow_argv
        th = threading.Thread(target=h.chat.open, daemon=True)
        th.start()
        self.assertTrue(wait_for(lambda: h.chat.state == 'starting'))
        h.chat.close()
        gate.set()
        th.join(5)
        self.assertEqual((h.chat.state, h.argvs(), h.of('error')), ('closed', [], []))
        self.assertFalse(os.path.exists(self.cfg(h)))

    def test_a_process_that_dies_before_the_line_is_written_still_ends_the_turn(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        ended = []
        real = h.chat._ensure_stream

        def ensure():
            s = real()
            os.kill(s.pid, signal.SIGKILL)
            wait_for(lambda: h.chat._stream is None, 5)                # обробник виходу вже відпрацював і хід ще не бачив
            return s
        h.chat._ensure_stream = ensure
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['error']), ('error', 'process'))
        self.assertEqual((ended, h.chat.state), (['error'], 'error'))
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'], 'помилка одна, не дві')

    def test_a_spawn_failure_in_a_turn_is_a_process_error_like_in_open(self):
        h = Harness(self, 'handshake')
        h.chat.open()
        h.chat._stop_process()
        h.deps.launch_argv = lambda: ['/nonexistent/claude-SECRET-DETAIL']
        ended = []
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['error']), ('error', 'process'))
        self.assertEqual((h.chat.state, ended, [e['kind'] for e in h.of('error')]), ('error', ['error'], ['process']))
        self.assertNotIn('SECRET-DETAIL', json.dumps(h.events))

    def test_the_config_file_with_the_secret_is_removed_when_the_start_fails_and_when_the_process_exits(self):
        h = Harness(self, 'handshake')
        h.deps.launch_argv = lambda: ['/nonexistent/claude-x']
        h.chat.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertFalse(os.path.exists(self.cfg(h)))
        self.assertIsNone(h.chat._secret._value)
        h2 = Harness(self, 'crash')
        h2.chat.open()
        self.assertTrue(os.path.exists(self.cfg(h2)))
        h2.go()
        self.assertTrue(h2.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: not os.path.exists(self.cfg(h2))), 'процес вийшов: файл із секретом прибрано')

    def test_a_failure_after_the_process_started_stops_it(self):
        h = Harness(self, 'handshake')
        real = agent_stream.Stream.start

        def boom(self):
            raise RuntimeError('boom')
        agent_stream.Stream.start = boom
        self.addCleanup(setattr, agent_stream.Stream, 'start', real)
        h.chat.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertFalse(os.path.exists(self.cfg(h)))
        self.assertIsNone(h.chat._secret._value)
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'])
        time.sleep(1.0)                                                # процес стартував (Popen вдався), читача нема: живим він лишатися не має
        self.assertEqual([p for p in (int(r['msg']) for r in h.records('pid')) if alive(p)], [])

    def test_init_and_result_lines_carry_only_what_the_ui_needs(self):
        h = Harness(self, 'denials')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        lines = h.of('line')
        init = lines[0]
        self.assertEqual((init['tools'], init['toolCount'], init['slash_commands']), (['mcp__deai__state'], 5, ['compact', 'context']))
        res = lines[-1]
        self.assertEqual(res['permission_denials'], [{'tool_name': 'Write', 'tool_use_id': 'toolu_9'}])
        self.assertEqual(res['modelUsage'], {'contextWindow': 200000})
        self.assertNotIn('PRIVATE-MARKER', json.dumps(h.events))
        te = h.of('turn_end')[0]
        self.assertEqual((te['contextWindow'], te['denials']), (200000, 1))

    def test_a_context_window_that_is_not_a_number_is_dropped(self):
        self.assertIsNone(ar.context_window({}))
        self.assertIsNone(ar.context_window({'modelUsage': {'m': {'contextWindow': '200000'}, 'n': {'contextWindow': True}, 'o': 5}}))
        self.assertEqual(ar.context_window({'modelUsage': {'a': {'contextWindow': 200000}, 'b': {'contextWindow': 1000000}}}), 1000000)

    def test_turn_end_comes_before_the_chat_is_idle_again(self):
        h = Harness(self, 'turn_text')
        h.chat.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        with h.lock:
            seq = [(k, p.get('state') if k == 'state' else None) for k, p in h.events]
        self.assertLess(seq.index(('turn_end', None)), len(seq) - 1 - seq[::-1].index(('state', 'idle')))
        i_end = seq.index(('turn_end', None))
        self.assertNotIn(('state', 'idle'), seq[:i_end][seq.index(('state', 'running')):], 'до turn_end цього ходу «idle» не видно')

    def test_an_ask_in_the_gap_after_stop_is_denied_at_once(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        h.chat._stream.interrupt = lambda: None                        # SIGINT «ще в дорозі»
        self.assertTrue(h.chat.cancel())
        body = bounded_ask(h, secret, {'tool_name': 'Write', 'input': {'file_path': os.path.join(h.task, 'a.css')}})
        self.assertEqual(body['behavior'], 'deny')
        self.assertEqual((h.of('permission'), h.chat.pending()), ([], []))

    def test_a_process_that_was_interrupted_gets_time_to_leave_on_its_own(self):
        h = Harness(self, 'slow_abort')
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('line', 2))
        self.assertTrue(h.chat.cancel())
        fresh = h.chat._ensure_stream()
        self.assertTrue(wait_for(lambda: len(h.argvs()) == 2))
        self.assertEqual(h.records('term'), [], 'SIGTERM не посланий: процес вийшов сам, скинувши сесію')
        self.assertTrue(fresh.alive())

    def test_pid_is_the_live_process_or_none(self):
        h = Harness(self, 'handshake')
        self.assertIsNone(h.chat.pid())
        h.chat.open()
        pid = h.chat.pid()
        self.assertTrue(isinstance(pid, int) and alive(pid))
        self.assertTrue(wait_for(lambda: h.records('pid')))
        self.assertEqual(pid, int(h.records('pid')[0]['msg']))
        real = h.chat._stream.alive
        h.chat._stream.alive = lambda: False                           # процес уже мертвий, а потік ще не прибрано
        self.assertIsNone(h.chat.pid())
        h.chat._stream.alive = real
        h.chat._stream.stop()
        self.assertTrue(wait_for(lambda: h.chat.pid() is None))
        self.assertFalse(alive(pid))

    def test_last_event_at_moves_with_every_line(self):
        h = Harness(self, 'two_turns')
        t0 = time.monotonic()
        self.assertLessEqual(h.chat.last_event_at(), t0)
        h.chat.open()
        opened = h.chat.last_event_at()
        self.assertGreaterEqual(opened, t0)
        time.sleep(0.05)
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertGreater(h.chat.last_event_at(), opened)

    def test_always_is_readable_seeded_and_survives_a_new_chat_object(self):
        h = Harness(self, 'perm_write', spec=ar.ChatSpec(chat_id='a-seed', space='s', task='t', task_dir='x', always=('Write',)))
        self.assertEqual(h.chat.always(), ['Write'])
        h.chat.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [], 'правило з ChatSpec.always діє з першого запиту')
        h2 = Harness(self, 'perm_write')
        h2.chat.open()
        h2.go()
        c = card(h2)
        self.assertEqual(h2.chat.always(), [])
        h2.chat.answer_permission(c['request'], 'allow_always')
        self.assertEqual(h2.chat.always(), ['Write'])
        self.assertTrue(h2.wait_kind('turn_end'))

    def test_pending_returns_the_card_payloads_of_both_kinds(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        self.assertEqual(h.chat.pending(), [dict(c, type='permission')])
        h.chat.answer_permission(c['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end'))
        h2 = start_turn(self, 'ask')
        self.assertTrue(h2.wait_kind('ask'))
        a = h2.of('ask')[0]
        p = h2.chat.pending()
        self.assertEqual(p, [dict(a, type='ask')])
        self.assertEqual(p[0]['questions'][0]['key'], 'question_0')


class Privacy(unittest.TestCase):
    def test_pin_text_never_reaches_the_log_or_events_of_the_runner(self):
        h = Harness(self, 'turn_text')
        h.chat.open()
        secret = 'ULTRA-SECRET-PIN-TEXT'
        h.go(secret)
        self.assertTrue(h.wait_kind('turn_end'))
        h.chat.close()
        log_dir = os.path.join(h.home, 'logs')
        blob = ''.join(open(os.path.join(log_dir, n), errors='replace').read() for n in os.listdir(log_dir)) if os.path.isdir(log_dir) else ''
        self.assertNotIn(secret, blob)
        self.assertNotIn(secret, json.dumps(h.events))
        self.assertIn(secret, json.dumps(h.records('user')), 'сам агент текст отримав: інакше перевірка вище порожня')

    def test_the_cause_of_a_failed_launch_is_never_logged_or_sent(self):
        h = Harness(self, 'handshake')
        h.deps.launch_argv = lambda: ['/nonexistent/claude-SECRET-DETAIL']
        h.chat.open()
        self.assertNotIn('SECRET-DETAIL', json.dumps(h.events))


class Install(unittest.TestCase):
    def test_the_real_lookup_finds_a_claude_on_path_and_the_runner_drives_it(self):
        """Фальшивий `claude` у PATH (обгортка): справжнє знаходження, `--version`, `auth status` і ціле коло ходу — без шва."""
        import agent_runtime
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        log = os.path.join(d, 'fake.log')
        scenarios.install(os.path.join(d, 'bin'), scenarios.write_scenario(d, 'handshake'), log)
        env = {'HOME': d, 'PATH': os.path.join(d, 'bin') + ':' + os.environ['PATH']}
        rt = agent_runtime.Runtime(environ=env, which=lambda n: shutil.which(n, path=env['PATH']))
        snap = rt.snapshot()
        self.assertEqual((snap['state'], snap['claude']['version'], snap['auth']['state']), ('ready', '2.1.336', 'logged-in'))
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(snap))
        task = os.path.join(d, 'task')
        os.makedirs(task)
        events = []
        canvas = CanvasStub(lambda: chat)
        self.addCleanup(canvas.stop)
        spec = ar.ChatSpec(chat_id='a-x', space='s', task='t', task_dir=task)
        chat = ar.Chat(spec, ar.Deps(home=d, launch_argv=rt.launch_argv, claude_path=rt.claude_path, mcp_servers=lambda: [], system_prompt=lambda: 'p',
                                     canvas_port=lambda: canvas.port, environ=env), lambda k, p: events.append(k))
        self.addCleanup(chat.close)
        chat.open()
        chat.run_turn('hi')
        self.assertTrue(wait_for(lambda: 'turn_end' in events))
        self.assertEqual(spec.session_id, SID)


if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run them red**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runner 2>&1 | tail -8
```

Expected: `ModuleNotFoundError: No module named 'agent_runner'`.

- [ ] **Step 3: Implement**

Create `app/agent_runner.py`:

```python
"""Чат агента: один процес `claude -p` (stream-json) на чат, його життя, міст дозволів, ходи (спека A2, A3). stdlib.

Модуль не знає ні про пачки, ні про SSE, ні про слоти машини: події віддає в `sink(kind, payload)`, а те, що йому потрібне ззовні (команда запуску,
шлях `claude`, сервери MCP, системний промпт, порт канваса), бере з `Deps`. Усе це підключає вузол агента (план A2).

Події `sink`: `state`, `error {kind, text}`, `config`, `line` (очищений рядок stream-json), `permission`/`ask` (картка) і `.done`, `turn_end`, `closed`.
"""
import dataclasses
import os
import sys
import threading
import time

import agent_bridge
import agent_policy
import agent_proc
import agent_stream

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_KEYS = ('model', 'effort', 'mode')
#: Закритий перелік видів помилок чату. `gone` — розмови з таким id у `claude` нема (`--resume`).
ERROR_KINDS = ('auth', 'limit', 'billing', 'process', 'protocol', 'gone')
#: Текст помилки в подіях — завжди з цієї таблиці: ні клас винятку, ні його текст, ні текст відповіді `claude` у UI не потрапляють.
ERROR_TEXT = {'auth': 'Not logged in to Claude Code', 'limit': 'Usage limit reached', 'billing': 'Billing problem with the Claude account',
              'process': 'claude stopped', 'protocol': 'Unexpected answer from claude', 'gone': 'The conversation is gone'}
#: Що `system/init` каже про режим, який ми просили прапором (`manual` Claude Code може назвати `default`).
MODE_INIT = {'manual': ('manual', 'default'), 'acceptEdits': ('acceptEdits',), 'plan': ('plan',), 'auto': ('auto',)}
PASS_TYPES = ('stream_event', 'assistant', 'user', 'rate_limit_event')
RESULT_KEYS = ('type', 'subtype', 'is_error', 'session_id', 'total_cost_usd', 'usage', 'terminal_reason', 'stop_reason', 'num_turns')
#: Слеш-команди, які бачить UI (спека A3a); решта списку (скіли, плагіни дизайнера) назовні не йде.
SLASH_ALLOWED = ('compact', 'autocompact', 'context')


class Busy(Exception):
    pass


class SpawnFail(Exception):
    def __init__(self, kind):
        super().__init__(kind)
        self.kind = kind


@dataclasses.dataclass
class ChatSpec:
    chat_id: str
    space: str
    task: str
    task_dir: str
    session_id: object = None
    provider: str = 'claude'
    mode: str = agent_policy.DEFAULT_MODE
    model: object = None
    effort: object = None
    always: tuple = ()                    # «Завжди для цього»: імена інструментів; вузол агента (A2) дописує їх у індекс чатів і подає назад при відновленні


@dataclasses.dataclass
class Deps:
    home: str                       # <DEAI_HOME>
    launch_argv: object             # () -> [argv] | None: початок команди (`[claude]`; у тестах — фальшивий `claude`)
    claude_path: object             # () -> шлях claude | None (його каталог іде першим у PATH процесу)
    mcp_servers: object             # () -> [{name, command, args, env:[{name, value}]}]: сервери Deai (`deai`)
    system_prompt: object           # () -> текст для `--append-system-prompt`
    canvas_port: object             # () -> порт канваса, куди міст дозволів шле запити
    hooks_off: object = lambda: True    # () -> чи вимкнені хуки в цьому просторі (`--settings '{"disableAllHooks":true}'`)
    version: str = '0'
    snapshot_s: float = 5.0
    grace_s: float = agent_proc.STOP_GRACE_S
    interrupt_wait_s: float = agent_proc.INTERRUPT_WAIT_S
    environ: object = None          # шов тестів; типово os.environ
    bridge_script: object = None    # шлях до `bin/deai-permission-mcp.py`; типово з репозиторію


def classify_result(res, rate=None):
    """Рядок `result` → вид помилки (`auth | limit | billing | protocol`) або `None`, коли хід не збійний (зупинка теж не збій). Евристика за
    текстом і станом ліміту; невідоме — `protocol`."""
    if not res.get('is_error') or res.get('terminal_reason') == 'aborted_streaming':
        return None
    text = str(res.get('result') or '').lower()
    status = str((rate or {}).get('status') or '').lower()
    if any(w in text for w in ('billing', 'credit', 'payment')):
        return 'billing'
    if status in ('rejected', 'exceeded') or any(w in text for w in ('limit reached', 'usage limit', 'rate limit', 'quota')):
        return 'limit'
    if res.get('api_error_status') in (401, 403) or any(w in text for w in ('invalid api key', '/login', 'authenticat', 'unauthorized')):
        return 'auth'
    return 'protocol'


def _names(v):
    return [x for x in v if isinstance(x, str)] if isinstance(v, list) else []


def context_window(res):
    """Найбільше `modelUsage.<модель>.contextWindow` рядка `result` (для лічильника контексту); `None`, коли нема."""
    mu = res.get('modelUsage') if isinstance(res.get('modelUsage'), dict) else {}
    vals = [m.get('contextWindow') for m in mu.values() if isinstance(m, dict) and isinstance(m.get('contextWindow'), int) and not isinstance(m.get('contextWindow'), bool)]
    return max(vals) if vals else None


def clean_line(obj):
    """Що з рядка stdout іде далі: `system/init` — лише потрібні поля (без плагінів, агентів, шляхів), чотири відомі типи — як є, решта (`system/*` з
    хуками й акаунтом, невідоме) відкидається."""
    t = obj.get('type')
    if t == 'system':
        if obj.get('subtype') != 'init':
            return None
        tools = _names(obj.get('tools'))
        ours = [n for n in tools if n.startswith('mcp__deai')]
        return {'type': 'system', 'subtype': 'init', 'session_id': obj.get('session_id'), 'model': obj.get('model'),
                'permissionMode': obj.get('permissionMode'), 'tools': ours, 'toolCount': len(tools),
                'slash_commands': [n for n in _names(obj.get('slash_commands')) if n in SLASH_ALLOWED]}
    if t == 'result':                         # текст відповіді вже прийшов рядками assistant; тут лише службові поля (текст помилки в UI не йде)
        out = {k: obj[k] for k in RESULT_KEYS if k in obj}
        out['permission_denials'] = [{'tool_name': str(d.get('tool_name'))[:200], 'tool_use_id': d.get('tool_use_id') if isinstance(d.get('tool_use_id'), str) else None}
                                     for d in (obj.get('permission_denials') or []) if isinstance(d, dict)]       # без `tool_input`: там шляхи й вміст файлів
        cw = context_window(obj)
        if cw:
            out['modelUsage'] = {'contextWindow': cw}
        return out
    return obj if t in PASS_TYPES else None


class Chat:
    def __init__(self, spec, deps, sink):
        self.spec, self.deps, self.sink = spec, deps, sink
        self.state = 'closed'
        self.held = {}                        # налаштування, змінені під час ходу: застосуємо після нього
        self.rate = None
        self.last_active = time.monotonic()
        self._lock = threading.RLock()
        self._bridge = agent_bridge.Waits()
        self._secret = agent_bridge.Secret()
        self._always = set(spec.always or ())  # «Завжди для цього»: імена інструментів; переживає перезапуск процесу, а через `ChatSpec.always` — і закриття чату
        self._want = {}                       # нові значення налаштувань: застосуються при наступному запуску процесу
        self._used = {}                       # прапори поточного процесу
        self._stream = None
        self._cfg_path = None
        self._closing = False
        self._cancelled = False
        self._turn = None
        self._last_event = time.monotonic()    # коли від процесу востаннє надійшов рядок (правило «агент мовчить», спека A8a)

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

    def current(self, config_id):
        """Підтверджене значення налаштування (`model`, `effort`, `mode`): записується в чат лише після `system/init` процесу, запущеного з ним."""
        return getattr(self.spec, config_id, None) if config_id in CONFIG_KEYS else None

    # ---------- запуск ----------

    def open(self):
        """Запустити процес (`claude`, з `--resume`, коли є id сесії). Хід може почати лише чат у стані `idle`."""
        with self._lock:
            if self.state not in ('closed', 'error'):
                return                        # другий `open` не запускає другий процес
            self._closing = False
            self._bridge.reopen()
            self.state = 'starting'           # у тому ж замку: два одночасні `open` не пройдуть обидва
        self._emit('state', {'state': 'starting'})
        try:
            self._spawn()
        except SpawnFail as e:
            if not self._closing:             # `close` встиг раніше за запуск: це не збій, чат закрито
                self._fail(e.kind)
            return
        except Exception:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо
            if not self._closing:
                self._fail('process')
            return
        self.last_active = time.monotonic()
        with self._lock:
            ok = self.state == 'starting'     # процес міг уже вийти (немає сесії): тоді стан виставив обробник виходу
        if ok:
            self._set_state('idle')
            self._apply_held()

    def _flags_for(self):
        eff = {k: self._want.get(k, getattr(self.spec, k)) for k in CONFIG_KEYS}
        return eff

    def _spawn(self):
        with self._lock:
            if self._closing:                 # `close` вже пройшов: нового процесу не буде
                raise SpawnFail('process')
        argv = self.deps.launch_argv()
        if not argv:
            raise SpawnFail('process')
        claude = self.deps.claude_path()
        env = agent_proc.build_env(self.deps.environ if self.deps.environ is not None else os.environ, [os.path.dirname(claude)] if claude else [])
        script = self.deps.bridge_script or os.path.join(ROOT, 'bin', 'deai-permission-mcp.py')
        perm = {'command': sys.executable, 'args': ['-B', script],
                'env': {'DEAI_PORT': str(self.deps.canvas_port()), 'DEAI_CHAT': self.spec.chat_id, 'DEAI_BRIDGE_SECRET': self._secret.new()}}
        cfg_path = os.path.join(self.deps.home, 'agent', 'run', self.spec.chat_id + '.mcp.json')
        stream = None
        try:
            agent_stream.write_private_json(cfg_path, agent_stream.mcp_config(self.deps.mcp_servers(), perm))
            with self._lock:
                self._cfg_path = cfg_path     # ОДРАЗУ після запису: збій далі не лишає файл із живим секретом
            used = self._flags_for()
            resume = self.spec.session_id
            flags = agent_stream.build_flags(mode=used['mode'], mcp_config=cfg_path, model=used['model'], effort=used['effort'], resume=resume,
                                             hooks_off=bool(self.deps.hooks_off()), append_prompt=self.deps.system_prompt())
            log = os.path.join(self.deps.home, 'logs', f'agent-{self.spec.chat_id}.log')
            holder = []
            stream = agent_stream.Stream(list(argv) + flags, env, self.spec.task_dir, log, lambda o: self._on_line(holder[0], o),
                                         lambda i: self._on_exit(holder[0], i), name='agent-' + self.spec.chat_id,
                                         interrupt_wait=self.deps.interrupt_wait_s, grace=self.deps.grace_s)
            holder.append(stream)
            stream.resumed = bool(resume)
            with self._lock:
                if self._closing:             # `close` пройшов між запуском і записом потоку
                    raise SpawnFail('process')
                self._stream, self._used = stream, used
                self._last_event = time.monotonic()
            stream.start()
        except BaseException:
            self._secret.revoke()
            self._drop_cfg()
            if stream is not None:
                with self._lock:
                    if self._stream is stream:
                        self._stream = None
                stream.stop()                 # процес уже міг стартувати: не лишаємо живого `claude` без власника
            raise

    def _fail(self, kind):
        self._stop_process()
        self._deny_all(agent_policy.STOP_MESSAGE)
        self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
        self._set_state('error')

    def _stop_process(self):
        with self._lock:                      # «Стоп», хід і закриття можуть зупиняти процес одночасно: другий уже нічого не знайде
            s, self._stream = self._stream, None
        self._secret.revoke()
        if s is not None:
            s.stop()
        self._drop_cfg()

    def _drop_cfg(self):
        p, self._cfg_path = self._cfg_path, None
        if p:
            try:
                os.remove(p)
            except OSError:
                pass

    # ---------- налаштування ----------

    def _check_config(self, config_id, value):
        if config_id not in CONFIG_KEYS:
            raise ValueError('bad-config')
        if config_id == 'mode':
            ok = value in agent_policy.MODE_VALUES
        else:
            ok = isinstance(value, str) and bool(agent_stream.VALUE_RE.fullmatch(value))
        if not ok:
            raise ValueError('bad-config')

    def set_config(self, config_id, value):
        """Змінити режим, модель чи рівень міркування. Застосується до наступного ходу: тоді процес запускається наново з `--resume` і новими прапорами
        (лише коли значення справді змінилось). Під час ходу — відкласти до його кінця (`mode` змінив би політику посеред ходу). → `{'held': bool}`.
        Хибне значення — `ValueError('bad-config')`."""
        self._check_config(config_id, value)
        with self._lock:
            if self.state in ('running', 'waiting', 'starting'):
                self.held[config_id] = value
                held = True
            else:
                held = False
                self._want[config_id] = value
        self._emit('config', self._config_payload())
        if not held:
            self._restart_if_changed()
        return {'held': held}

    def _changed(self):
        """Бажане значення відрізняється від прапорів живого процесу."""
        return any(self._want.get(k, self._used.get(k)) != self._used.get(k) for k in CONFIG_KEYS)

    def _restart_if_changed(self):
        """Простій процес із чужими прапорами зупиняється; новий запуститься з `--resume` на наступному ході."""
        with self._lock:
            stale = self._stream is not None and self._changed() and self.state == 'idle'
        if stale:
            self._stop_process()

    def _apply_held(self):
        with self._lock:
            held, self.held = self.held, {}
            self._want.update(held)
        self._restart_if_changed()
        if held:
            self._emit('config', self._config_payload())

    def _config_payload(self):
        s = self.spec
        return {'sessionId': s.session_id, 'mode': s.mode, 'model': s.model, 'effort': s.effort, 'held': dict(self.held), 'pending': dict(self._want)}

    # ---------- вхідне від claude ----------

    def _on_line(self, stream, obj):
        if stream is not self._stream:
            return                            # рядок процесу, що вже не поточний
        self._last_event = time.monotonic()
        t = obj.get('type')
        if t == 'system' and obj.get('subtype') == 'init':
            if not self._on_init(obj):
                return
        elif t == 'rate_limit_event' and isinstance(obj.get('rate_limit_info'), dict):
            info = obj['rate_limit_info']
            self.rate = {k: info.get(k) for k in ('status', 'resetsAt', 'rateLimitType')}
        clean = clean_line(obj)
        if clean is not None:
            self._emit('line', clean)
        if t == 'result':
            self._on_result(obj)

    def _on_init(self, obj):
        """`system/init` підтверджує, з чим процес запустився. Режим, якого ми не просили, — чат не працює в ньому: процес зупиняється, помилка."""
        used = self._used
        if obj.get('permissionMode') not in MODE_INIT.get(used.get('mode'), ()):
            threading.Thread(target=self._mode_mismatch, name='agent-mode-fail', daemon=True).start()
            return False
        model = obj.get('model')
        with self._lock:
            if isinstance(obj.get('session_id'), str):
                self.spec.session_id = obj['session_id']
            self.spec.mode = used['mode']
            if used.get('model') and isinstance(model, str) and used['model'] in model:      # записуємо лише підтверджене
                self.spec.model = used['model']
            if used.get('effort'):
                self.spec.effort = used['effort']
            self._want = {k: v for k, v in self._want.items() if v != used.get(k)}
        self._emit('config', dict(self._config_payload(), actual={'model': model, 'mode': obj.get('permissionMode')}))
        return True

    def _mode_mismatch(self):
        self._fail('protocol')
        self._finish_turn('error', error='protocol', crashed=True)

    def _on_result(self, obj):
        kind = classify_result(obj, self.rate)
        reason = obj.get('terminal_reason') if isinstance(obj.get('terminal_reason'), str) else ('error' if kind else 'completed')
        if kind:
            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
        self._finish_turn(reason, error=kind, result=obj)

    def _on_exit(self, stream, info):
        with self._lock:
            current = stream is self._stream
        if current:
            self._secret.revoke()
            self._deny_all(agent_policy.STOP_MESSAGE)
        try:
            stream.proc.reaper.reap()         # фонові оболонки, що пережили `claude`, знайшли знімки
        except Exception:  # noqa: BLE001
            pass
        if not current or self._closing:
            return
        with self._lock:
            t = self._turn
            turn = t if t is not None and not t['done'] and t.get('sent') is stream else None      # хід, що ніс саме цей процес
            self._stream = None
        self._drop_cfg()
        gone = stream.resumed and not info['saw_init'] and not info['stopping']
        if turn is not None:
            if self._cancelled:               # «Стоп» до того, як `claude` устиг відповісти: хід закінчується скасованим, не збоєм
                self._finish_turn('aborted_streaming', cancelled=True)
                return
            kind = 'gone' if gone else 'process'
            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
            self._set_state('error')
            self._finish_turn('error', error=kind, crashed=True)
        elif gone:
            self._emit('error', {'kind': 'gone', 'text': ERROR_TEXT['gone']})
            self._set_state('error')
        elif info['code'] not in (0, None) and not info['stopping']:
            self._emit('error', {'kind': 'process', 'text': ERROR_TEXT['process']})
            self._set_state('error')

    # ---------- хід ----------

    def run_turn(self, content, on_end=None):
        """Почати хід у фоні. `content` — текст чи блоки `text`/`image` (base64). `Busy`, коли чат не вільний. `on_end(stopReason)` — по завершенні."""
        agent_stream.user_line(content)       # хибний вміст — `ValueError` ДО зміни стану
        with self._lock:
            if self.state != 'idle':
                raise Busy(self.state)
            self.state = 'running'
            self._cancelled = False
            self.rate = None                  # ліміт, побачений у попередньому ході, не належить помилці цього
            self._turn = {'done': False, 'on_end': on_end, 'stop': threading.Event()}
            turn = self._turn
        self._emit('state', {'state': 'running'})
        t = threading.Thread(target=self._send_turn, args=(content, turn), name='agent-turn-' + self.spec.chat_id, daemon=True)
        t.start()
        return t

    def _ensure_stream(self):
        with self._lock:
            s = self._stream
            if s is not None and s.alive() and not s.stopping:
                return s
        if s is not None:                     # зупинений (SIGINT) процес: даємо йому вийти самому (скинути сесію на диск), лише тоді добиваємо
            deadline = time.monotonic() + self.deps.interrupt_wait_s
            while s.alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            self._stop_process()
        self._spawn()
        return self._stream

    def _snapshots(self, stop, stream):
        while not stop.wait(self.deps.snapshot_s):
            try:
                stream.proc.reaper.remember(stream.pid)
            except Exception:  # noqa: BLE001
                pass

    def _send_turn(self, content, turn):
        try:
            line = agent_stream.user_line(content)
        except Exception:  # noqa: BLE001
            self._emit('error', {'kind': 'protocol', 'text': ERROR_TEXT['protocol']})
            self._finish_turn('error', error='protocol')
            return
        kind = None
        try:
            stream = self._ensure_stream()
        except SpawnFail as e:
            kind = e.kind
        except Exception:  # noqa: BLE001 — будь-який збій запуску: так само, як у `open` (рядок помилки з «Повторити»), без тексту причини
            kind = 'process'
        if kind is not None:
            if self._closing:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            else:
                self._fail(kind)
                self._finish_turn('error', error=kind, crashed=True)
            return
        try:
            with self._lock:
                cancelled, closing = self._cancelled, self._closing
            if closing:                       # `close` пройшов, поки ми запускали процес: ніхто його вже не зупинить — зупиняємо тут
                self._stop_process()
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
                return
            if cancelled:                     # «Стоп» прийшов до запису: нічого не пишемо, хід закінчується скасованим
                self._finish_turn('aborted_streaming', cancelled=True)
                return
            threading.Thread(target=self._snapshots, args=(turn['stop'], stream), name='agent-snap', daemon=True).start()
            turn['sent'] = stream             # ДО запису: вихід процесу посеред запису теж належить цьому ходу
            stream.send(line)
        except agent_stream.StreamClosed:
            # Процес помер до відмітки `sent` (або це саме запис): обробник виходу такий хід не бачить — закінчуємо його тут (ідемпотентно)
            if self._closing:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            elif self._cancelled:
                self._finish_turn('aborted_streaming', cancelled=True)
            else:
                with self._lock:
                    reported = self.state == 'error'
                if not reported:
                    self._emit('error', {'kind': 'process', 'text': ERROR_TEXT['process']})
                    self._set_state('error')
                self._finish_turn('error', error='process', crashed=True)
        except Exception:  # noqa: BLE001 — будь-яка інша збійна відповідь не лишає хід «біжучим»: він усе одно закінчується й звільняє слот
            self._emit('error', {'kind': 'protocol', 'text': ERROR_TEXT['protocol']})
            self._finish_turn('error', error='protocol')

    def _finish_turn(self, reason, error=None, cancelled=False, result=None, crashed=False):
        with self._lock:
            t = self._turn
            if t is None or t['done']:
                return
            t['done'] = True
            cancelled = cancelled or self._cancelled
        t['stop'].set()
        self._deny_all(agent_policy.STOP_MESSAGE)
        payload = {'stopReason': reason, 'error': error, 'cancelled': cancelled}
        if isinstance(result, dict):
            u = result.get('usage') if isinstance(result.get('usage'), dict) else {}
            payload['usage'] = {k: u[k] for k in ('input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens') if isinstance(u.get(k), int)}
            payload['cost'] = result.get('total_cost_usd') if isinstance(result.get('total_cost_usd'), (int, float)) else None
            payload['denials'] = len(result.get('permission_denials') or [])
            payload['contextWindow'] = context_window(result)
        self._emit('turn_end', payload)           # СПЕРШУ кінець ходу, потім «вільний»: `running` нового ходу не може випередити `turn_end` старого
        if not crashed and not self._closing:
            self.last_active = time.monotonic()
            self._settle_idle()
        if t['on_end']:
            try:
                t['on_end'](reason)
            except Exception:  # noqa: BLE001
                pass

    def _settle_idle(self):
        """Кінець ходу: чат вільний, і відкладені налаштування діють (простій процес із чужими прапорами зупиняється)."""
        with self._lock:
            if self.state in ('running', 'waiting'):
                self.state = 'idle'
        self._emit('state', {'state': 'idle'})
        self._apply_held()

    def cancel(self):
        """Стоп: спершу відповісти відмовою на всі відкриті запити мосту, тоді SIGINT процесові. → чи було що скасовувати."""
        with self._lock:
            if self.state not in ('running', 'waiting'):
                return False
            self._cancelled = True
            stream = self._stream
        self._deny_all(agent_policy.STOP_MESSAGE)
        if stream is not None and stream.alive():
            stream.interrupt()
        return True

    # ---------- міст дозволів ----------

    def bridge_ask(self, secret, payload):
        """Викликає маршрут `POST /api/agent/bridge` (план A2) із потоку запиту: перевіряє секрет, вирішує за політикою й, коли треба, чекає людину.
        → тіло відповіді мосту (`allow` / `deny`). `BadSecret` — 403, `PolicyError('bad-request')` — 400."""
        if not self._secret.check(secret):
            raise agent_bridge.BadSecret()
        req = agent_policy.parse_request(payload)
        with self._lock:
            stopped = self._cancelled and self.state in ('running', 'waiting')
            always = frozenset(self._always)
        if stopped:                           # «Стоп» уже натиснуто, SIGINT ще в дорозі: нова картка нікому не потрібна
            return agent_policy.deny(agent_policy.STOP_MESSAGE)
        d = agent_policy.decide(req, task_dir=self.spec.task_dir, always=always)
        if d['route'] == 'auto':
            return agent_policy.allow(req['input'])
        kind = 'ask' if d['route'] == 'question' else 'permission'
        card = d['card'] if kind == 'permission' else {'questions': d['ask']['questions'], 'toolUseId': req['tool_use_id']}
        w = self._bridge.open(kind, {'req': req, 'ask': d.get('ask'), 'payload': card}, agent_policy.deny(agent_policy.STOP_MESSAGE))
        if w.body is None:
            with self._lock:
                was = self.state
            if was == 'running':
                self._set_state('waiting')
            self._emit(kind, dict(card, request=w.key))
        return w.wait()

    def pending(self):
        """Відкриті запити до дизайнера: `[{request, type, …}]`; решта полів — ТІ САМІ, що були в події `permission`/`ask` (картка), щоб перезавантажена
        вкладка відновила картки."""
        return [dict(w.meta['payload'], request=w.key, type=w.kind) for w in self._bridge.pending()]

    def pid(self):
        """pid живого процесу `claude` чату або `None` (процес вийшов чи ще не запущено)."""
        with self._lock:
            s = self._stream
        return s.pid if s is not None and s.alive() else None

    def last_event_at(self):
        """`time.monotonic()` останнього рядка від процесу (чи його запуску): для правила «агент мовчить» (спека A8a)."""
        return self._last_event

    def always(self):
        """Імена інструментів, дозволених «Завжди для цього» в цьому чаті (вузол агента зберігає їх в індексі чатів)."""
        with self._lock:
            return sorted(self._always)

    def _done(self, key, typ, outcome):
        with self._lock:
            empty = not self._bridge.pending()
            waiting = self.state == 'waiting'
        self._emit(typ + '.done', {'request': key, 'outcome': outcome})
        if empty and waiting:
            self._set_state('running')

    def answer_permission(self, key, kind):
        """`kind`: `allow_once | allow_always | reject_once`. Невідомий вид — `PolicyError('bad-option')`, запит лишається відкритим."""
        if kind not in agent_policy.BUTTON_KINDS:
            raise agent_policy.PolicyError('bad-option')
        w = self._bridge.get(key, 'permission')
        if w is None:
            raise KeyError(key)
        req = w.meta['req']
        if kind == 'allow_once':
            body = agent_policy.allow(req['input'])
        elif kind == 'allow_always':
            body = agent_policy.allow_always(req['input'], req['tool_name'])
            with self._lock:
                self._always.add(req['tool_name'])
        else:
            body = agent_policy.deny(agent_policy.DECLINE_MESSAGE)
        if not self._bridge.answer(key, body):
            raise KeyError(key)
        self._done(key, 'permission', kind)

    def answer_question(self, key, action, answers=None):
        """`action`: `accept` (з `answers`), `decline` чи `cancel` (питання пропущено). Хибна відповідь — `PolicyError`, питання лишається відкритим."""
        if action not in ('accept', 'decline', 'cancel'):
            raise agent_policy.PolicyError('bad-action')
        w = self._bridge.get(key, 'ask')
        if w is None:
            raise KeyError(key)
        body = agent_policy.answer_body(w.meta['ask'], answers or {}) if action == 'accept' else agent_policy.deny(agent_policy.SKIP_MESSAGE)
        if not self._bridge.answer(key, body):
            raise KeyError(key)
        self._done(key, 'ask', action)

    def _deny_all(self, message, close=False):
        """Відповісти відмовою на ВСІ відкриті запити мосту (скасування, кінець ходу, вихід процесу, закриття)."""
        for w in self._bridge.cancel_all(agent_policy.deny(message), close=close):
            self._emit(w.kind + '.done', {'request': w.key, 'outcome': 'cancelled'})
        with self._lock:
            waiting = self.state == 'waiting'
        if waiting:
            self._set_state('running')

    # ---------- закриття ----------

    def close(self, reason='closed'):
        """Зупинити чат: відповісти на запити, SIGTERM групі, SIGKILL після пільги, прибрати фонові оболонки."""
        with self._lock:
            self._closing = True
        self._deny_all(agent_policy.STOP_MESSAGE, close=True)
        self._stop_process()
        self._finish_turn('aborted_streaming', cancelled=True, crashed=True)      # хід, що йшов, закінчується скасованим: `on_end` звільняє слот
        self._set_state('closed')
        self._emit('closed', {'reason': reason})
```

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runner 2>&1 | tail -8
```

Expected: `Ran 74 tests ... OK`, about ten seconds. If a test is flaky, fix the test with a bounded wait (`wait_for`), never a longer sleep.

- [ ] **Step 5: Mutation proof (full strictness)**

Spawn flags, resume, the secret lifecycle, config confirmation, cancel order, the stop-before-write rule, the error-text rule, the clean-line rules and the process cleanup must be killed. Run this block alone: it is the heaviest of the plan (one test run per row).

Rows: `runner-hooks-always-off`, `runner-never-resumes`, `runner-secret-not-in-the-bridge-env`, `runner-secret-survives-the-stop`, `runner-secret-survives-the-exit`, `runner-mode-not-confirmed`, `runner-model-stored-unconfirmed`, `runner-always-respawns`, `runner-never-respawns`, `runner-config-not-held`, `runner-held-never-applied`, `runner-held-no-restart`, `runner-bypass-allowed`, `runner-model-unchecked`, `runner-second-turn-allowed`, `runner-bad-content-after-state-change`, `runner-cancel-when-idle-true`, `runner-cancel-skips-the-denials`, `runner-cancel-no-sigint`, `runner-writes-after-a-stop`, `runner-answer-kind-unchecked`, `runner-always-not-kept`, `runner-secret-unchecked`, `runner-gone-not-detected`, `runner-stop-reported-as-crash`, `runner-exit-fails-a-turn-not-sent-to-it`, `runner-sent-marked-after-the-write`, `runner-rate-not-kept`, `runner-rate-not-reset`, `runner-limit-from-text-only`, `runner-account-lines-pass`, `runner-init-unreduced`, `runner-unknown-lines-pass`, `runner-result-text-passes`, `runner-error-text-leaks-the-cause`, `runner-open-twice-starts-two`, `runner-open-lets-an-exception-out`, `runner-no-snapshots`, `runner-exit-without-cleanup`, `runner-close-leaves-the-turn-open`, `runner-close-keeps-the-registry-open`, `runner-logs-the-prompt`, `runner-reuses-a-dying-process`, `runner-crash-keeps-the-state`, `runner-answers-pass-an-unknown-request`, `runner-back-to-running-forgotten`, `runner-env-not-extended`, `runner-spawn-after-close`, `runner-spawn-installs-after-close`, `runner-cfg-path-recorded-late`, `runner-spawn-failure-keeps-secret-file`, `runner-spawn-failure-leaves-the-process`, `runner-send-after-close`, `runner-open-failure-after-close-is-an-error`, `runner-closed-spawn-failure-reported`, `runner-dead-before-write-hangs-the-turn`, `runner-dead-before-write-double-error`, `runner-spawn-failure-in-a-turn-is-protocol`, `runner-interrupted-process-not-waited-for`, `runner-idle-before-turn-end`, `runner-init-tools-unfiltered`, `runner-init-slash-unfiltered`, `runner-denials-keep-input`, `runner-model-usage-passes-whole`, `runner-context-window-not-in-turn-end`, `runner-context-window-accepts-bool`, `runner-ask-after-stop-gets-a-card`, `runner-pid-of-a-dead-process`, `runner-last-event-never-moves`, `runner-always-not-seeded`, `runner-pending-ids-only`, `runner-pending-payload-not-kept`.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-hooks-always-off \
  runner-never-resumes \
  runner-secret-not-in-the-bridge-env \
  runner-secret-survives-the-stop \
  runner-secret-survives-the-exit \
  runner-mode-not-confirmed \
  runner-model-stored-unconfirmed \
  runner-always-respawns \
  runner-never-respawns \
  runner-config-not-held \
  runner-held-never-applied \
  runner-held-no-restart \
  runner-bypass-allowed \
  runner-model-unchecked \
  runner-second-turn-allowed \
  runner-bad-content-after-state-change \
  runner-cancel-when-idle-true \
  runner-cancel-skips-the-denials \
  runner-cancel-no-sigint \
  runner-writes-after-a-stop \
  runner-answer-kind-unchecked \
  runner-always-not-kept \
  runner-secret-unchecked \
  runner-gone-not-detected \
  runner-stop-reported-as-crash \
  runner-exit-fails-a-turn-not-sent-to-it \
  runner-sent-marked-after-the-write \
  runner-rate-not-kept \
  runner-rate-not-reset \
  runner-limit-from-text-only \
  runner-account-lines-pass \
  runner-init-unreduced \
  runner-unknown-lines-pass \
  runner-result-text-passes \
  runner-error-text-leaks-the-cause \
  runner-open-twice-starts-two \
  runner-open-lets-an-exception-out \
  runner-no-snapshots \
  runner-exit-without-cleanup \
  runner-close-leaves-the-turn-open \
  runner-close-keeps-the-registry-open \
  runner-logs-the-prompt \
  runner-reuses-a-dying-process \
  runner-crash-keeps-the-state \
  runner-answers-pass-an-unknown-request \
  runner-back-to-running-forgotten \
  runner-env-not-extended \
  runner-spawn-after-close \
  runner-spawn-installs-after-close \
  runner-cfg-path-recorded-late \
  runner-spawn-failure-keeps-secret-file \
  runner-spawn-failure-leaves-the-process \
  runner-send-after-close \
  runner-open-failure-after-close-is-an-error \
  runner-closed-spawn-failure-reported \
  runner-dead-before-write-hangs-the-turn \
  runner-dead-before-write-double-error \
  runner-spawn-failure-in-a-turn-is-protocol \
  runner-interrupted-process-not-waited-for \
  runner-idle-before-turn-end \
  runner-init-tools-unfiltered \
  runner-init-slash-unfiltered \
  runner-denials-keep-input \
  runner-model-usage-passes-whole \
  runner-context-window-not-in-turn-end \
  runner-context-window-accepts-bool \
  runner-ask-after-stop-gets-a-card \
  runner-pid-of-a-dead-process \
  runner-last-event-never-moves \
  runner-always-not-seeded \
  runner-pending-ids-only \
  runner-pending-payload-not-kept
```

Expected: every line `killed`, no `BAD-ANCHOR`, no `TIMEOUT`, no `SURVIVED`, no `ORPHAN`. Anything else is a missing or unbounded test: fix the test, never the mutation.

- [ ] **Step 6: Commit**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runner 2>&1 | tail -8
git status --short
git diff --stat -- app/agent_runner.py \
  tests/test_agent_runner.py
```

Expected: the tests are green AGAIN (the mutation step edits files in place and restores them; a leftover mutant would turn them red), `git status --short` lists only the files of this task, and `git diff --stat` shows no change you did not make. Only then:

```bash
git add -- app/agent_runner.py \
  tests/test_agent_runner.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): runner for one chat (spawn, resume, confirmed config, cancel, bridge asks, error kinds)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent_runner.py \
  tests/test_agent_runner.py
```

---

### Task 9: Gate

**Dedicated reviewer: yes** (one reviewer for the whole plan: the combined diff against `$BASE`, with the checklist of Step 5.)

- [ ] **Step 1: The whole suite, as in Task 0 Step 2**

```bash
python3 -B -m unittest discover -s tests 2>&1 | tail -4
python3 -B -m unittest discover -s bin -p 'test_*.py' 2>&1 | tail -3
python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -3
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: every run `OK` except the failures already listed in Task 0 Step 2 (and nothing else); the `tests` count is the Task 0 count plus 198 (the nine new files: 15 + 24 + 10 + 26 + 20 + 14 + 15 + 74); node `# fail 0`. The repo's own guards (`tests/test_no_network.py`, the Cyrillic-literal and hygiene checks) are part of this run: they must stay green with the new files in place.

- [ ] **Step 2: The full mutation table (everything, one process at a time)**

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" all 2>&1 | tee "$MUT/all.log" | grep -v '^killed'
echo "mutate-exit=${PIPESTATUS[0]}"
grep -c '^killed' "$MUT/all.log"
```

Run it in the FOREGROUND of a normal shell, never as `nohup … &` (a backgrounded shell makes SIGINT ignored for every child, which changes what the signal tests see). Expected: nothing is printed except `mutate-exit=0` and a count of `190` `killed` lines; no `SURVIVED`, `BAD-ANCHOR`, `TIMEOUT`, `ORPHAN`. A `TIMEOUT` is NOT a kill: bound the test and run the row again. Do not run two mutation processes at once.

- [ ] **Step 3: Nothing left running**

```bash
ps -axo pid=,command= | grep -E "fake_claude|deai-permission-mcp|signal.SIG_IGN|sleep 300" | grep -v grep || echo "none"
```

Expected: `none`. If anything of ours is listed, stop it by PID (never by pattern).

- [ ] **Step 4: Hygiene of the diff (public repo)**

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"; BASE="$(cat "$MUT/base.sha")"
git diff --name-only "$BASE" | grep -vE '^docs/' | while read f; do grep -nE '/Us''ers/|/ho''me/|@[A-Za-z0-9.-]+\.(com|org|ua|net)' "$f" && echo "HIT in $f"; done; echo scan-done
git diff --stat "$BASE" | tail -3
git status --porcelain
```

Expected: no `HIT`, then `scan-done`; the stat shows only the files of this plan; the status is empty (or only untracked files outside the plan). `noreply` commit trailers are not in the files.

- [ ] **Step 5: Reviewer checklist (the dedicated reviewer answers each line with evidence)**

1. `claude` is never started by a test except through the fake (`grep -rn "claude" tests/test_agent_*.py` shows only seams and fixtures).
2. The environment of the child is built from nothing (`build_env`) and contains no `ANTHROPIC_*`, `CLAUDE_*`, `AI_AGENT`.
3. `--permission-mode` can never be `bypassPermissions` or `dontAsk` (`MODES`, `MODE_VALUES`, the mutation rows `stream-bypass-offered`, `modes-allow-bypass`, `default-mode-bypass`).
4. The bridge answer is one text block; every failure path is a deny; the secret is checked in constant time and revoked at stop and exit.
5. SIGINT goes to the process, escalation to the group, only after a stated wait; no `pkill`/`killall` anywhere.
6. No error text, log line or event carries an exception, a path or text from `claude` (`ERROR_TEXT`, `clean_line`, the Privacy tests).
7. No local path, user name, host or email in any file of the diff.

- [ ] **Step 6: Report to the controller**

Report: the commit SHAs of Tasks 1–8, the test counts per file and in total, the mutation count (`190`, all killed), and the interface list of this plan for the controller to hand to plans A2–A5. Nothing is pushed: the controller decides.

---

## Appendix A: mutation script (outside the repo)

Save as `$MUT/mutate.py` (`MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"`) and run from the repo root: `python3 -B "$MUT/mutate.py" <name>... | all`. Each row replaces ONE fragment (the fragment must occur exactly once, otherwise the result is `BAD-ANCHOR`), runs the named tests under a throwaway `HOME` and `DEAI_HOME`, and always restores the file. `killed` is the only good result. `TIMEOUT` is not a kill. After the run the script lists orphan processes of its own (fake `claude`, signal-ignoring children) and fails if any appeared. If a fragment of a task drifts when you adapt the code, fix the anchor to the new text: never loosen the test.

```python
"""Mutation runner (kept OUTSIDE the repo): `python3 -B "$MUT/mutate.py" <name>... | all`, run from the repo root.
Each mutation replaces ONE fragment, runs the named test command, expects it to go RED, and always restores the file.
killed = good. SURVIVED = the guard is fictional: add a test, never weaken the mutation. BAD-ANCHOR = the code drifted: fix the anchor.
TIMEOUT = the run hung: NOT a kill (a hang proves nothing); make the test bounded."""
import os
import shutil
import subprocess
import sys
import tempfile

U = ['python3', '-B', '-m', 'unittest']
ST, PO, PR, BR, RN, RT, PL, SC, FK, MC = ('tests.test_agent_stream', 'tests.test_agent_proc', 'tests.test_agent_store', 'tests.test_agent_bridge',
                                          'tests.test_agent_runner', 'tests.test_agent_runtime', 'tests.test_agent_policy', 'tests.test_agent_store',
                                          'tests.test_fake_claude', 'tests.test_permission_mcp')
PRX = 'tests.test_agent_proc'
RNC = lambda *classes: [f'tests.test_agent_runner.{c}' for c in classes]  # noqa: E731
M = {}


def row(name, path, old, new, tests):
    M[name] = (path, old, new, U + list(tests))


S, P, L, B, R, T, X, F = ('app/agent_stream.py', 'app/agent_proc.py', 'app/agent_policy.py', 'app/agent_bridge.py', 'app/agent_runner.py', 'app/agent_runtime.py',
                          'app/agent_store.py', 'bin/deai-permission-mcp.py')

# ---- agent_stream ----
row('stream-bypass-offered', S, "MODES = ('manual', 'acceptEdits', 'plan', 'auto')", "MODES = ('manual', 'acceptEdits', 'plan', 'auto', 'bypassPermissions')", [ST + '.Flags'])
row('stream-value-unchecked', S, "    for v in (model, effort):\n        if v is not None and not (isinstance(v, str) and VALUE_RE.fullmatch(v)):\n            raise ValueError('bad-value')", "    for v in (model, effort):\n        pass", [ST + '.Flags'])
row('stream-resume-unchecked', S, "    if resume is not None and not (isinstance(resume, str) and VALUE_RE.fullmatch(resume)):\n        raise ValueError('bad-session')", "    pass", [ST + '.Flags'])
row('stream-hooks-flag-dropped', S, "        flags += ['--settings', HOOKS_OFF]", "        pass", [ST + '.Flags'])
row('stream-prompt-uncapped', S, "    if len(raw) <= limit:\n        return text", "    if True:\n        return text", [ST + '.Flags'])
row('stream-cap-counts-characters', S, "cut = raw[:limit - len(mark.encode('utf-8'))].decode('utf-8', 'ignore')", "cut = text[:limit - 5]", [ST + '.Flags'])
row('stream-config-not-private', S, "os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)", "os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o666)", [ST + '.Flags'])
row('stream-strict-mcp', S, "flags += ['--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]", "flags += ['--strict-mcp-config', '--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]", [ST + '.Flags'])
row('stream-image-unchecked', S, "    if not (isinstance(src, dict) and src.get('type') == 'base64' and src.get('media_type') in IMAGE_TYPES and isinstance(src.get('data'), str)):\n        return False", "    if not isinstance(src, dict):\n        return False", [ST + '.UserLine'])
row('stream-other-blocks-pass', S, "            else:\n                raise ValueError('bad-content')\n        if not blocks:", "            else:\n                blocks.append(b)\n        if not blocks:", [ST + '.UserLine'])
row('stream-extra-fields-kept', S, "blocks.append({'type': 'text', 'text': b['text']})", "blocks.append(b)", [ST + '.UserLine'])
row('stream-noise-not-counted', S, "        except ValueError:\n            self.malformed += 1                       # не JSON", "        except ValueError:\n            pass                       # не JSON", [ST + '.Proc'])
row('stream-line-cap-off', S, "                if len(line) > MAX_LINE:             # рядок задовгий", "                if False:             # рядок задовгий", [ST + '.Proc'])
row('stream-exit-before-the-tail', S, "        self._drained.wait(EXIT_DRAIN_S)", "        pass", [ST + '.Proc'])
row('stream-exit-held-by-a-descendant', S, "        self._drained.wait(EXIT_DRAIN_S)", "        self._drained.wait()", [ST + '.Proc'])
row('stream-own-stop-looks-like-a-crash', S, "    def stop(self):\n        \"\"\"Закриття: SIGTERM групі, SIGKILL після пільги, фонові оболонки прибрано.\"\"\"\n        self.stopping = True", "    def stop(self):\n        \"\"\"Закриття: SIGTERM групі, SIGKILL після пільги, фонові оболонки прибрано.\"\"\"\n        self.stopping = False", [ST + '.Proc'])
row('stream-session-id-lost', S, "                self.session_id = obj['session_id']", "                pass", [ST + '.Proc'])

# ---- agent_proc ----
row('env-leak-anthropic', P, "env = {k: environ[k] for k in ENV_PASS + PROXY_VARS if k in environ and environ[k] != ''}", "env = dict(environ)", [PRX + '.Env'])
row('env-path-not-deduped', P, "        if d and d not in dirs:\n", "        if d:\n", [PRX + '.Env'])
row('stop-no-sigkill', P, "            self._killpg(signal.SIGKILL)", "            pass", [PRX + '.Process'])
row('reaper-ignores-lstart', P, "if row is not None and row[1] == lstart:", "if row is not None:", [PRX + '.Reaper'])
row('stop-skips-reap', P, "        self.reaper.reap()\n        # Закриття НЕ блокує", "        pass\n        # Закриття НЕ блокує", [PRX + '.Process'])
row('stop-skips-remember', P, "        try:\n            self.reaper.remember(self.pid)                 # останній знімок", "        try:\n            pass                 # останній знімок", [PRX + '.Process'])
row('close-blocking', P, "            threading.Thread(target=_close, args=(stream,), name='agent-pipe-close', daemon=True).start()", "            _close(stream)", [PRX + '.Process'])
row('stop-closes-stdin-inline', P, "        threading.Thread(target=_close, args=(self.popen.stdin,), name='agent-stdin-close', daemon=True).start()\n        self._killpg(signal.SIGTERM)", "        self.popen.stdin.close()\n        self._killpg(signal.SIGTERM)", [PRX + '.Process'])
row('log-never-rotates', P, "os.path.getsize(self.path) + len(data) > self.cap", "False", [PRX + '.Log'])
row('interrupt-hits-the-group', P, "os.kill(self.popen.pid, signal.SIGINT)", "os.killpg(self.popen.pid, signal.SIGINT)", [PRX + '.Process'])
row('interrupt-no-escalation', P, "        if self.alive():\n            self.stop(grace)\n        else:", "        if False:\n            self.stop(grace)\n        else:", [PRX + '.Process'])
row('interrupt-no-cleanup', P, "        else:\n            self.reaper.reap()", "        else:\n            pass", [PRX + '.Process'])

# ---- agent_policy ----
row('auto-allows-everything', L, "    if server == AUTO_SERVER and tool in AUTO_TOOLS:", "    if True:", [PL + '.Routes'])
row('auto-tool-list-widened', L, "'heartbeat', 'show'})", "'heartbeat', 'show', 'flow_edit', 'iteration_new'})", [PL + '.Routes'])
row('auto-server-unchecked', L, "    if server == AUTO_SERVER and tool in AUTO_TOOLS:", "    if tool in AUTO_TOOLS:", [PL + '.Routes'])
row('always-covers-outside', L, "    if name in always and not is_outside(req, task_dir):", "    if name in always:", [PL + '.Routes'])
row('question-through-the-file-policy', L, "    if name == QUESTION_TOOL:\n        return {'route': 'question'", "    if False:\n        return {'route': 'question'", [PL + '.Routes'])
row('outside-never', L, "        outside = is_outside(req, task_dir)\n", "        outside = False\n", [PL + '.Cards'])
row('inside-no-realpath', L, "        p, r = os.path.realpath(path), os.path.realpath(root)\n        return os.path.commonpath([p, r]) == r", "        p, r = os.path.abspath(path), os.path.abspath(root)\n        return os.path.commonpath([p, r]) == r", [PL + '.Cards', PL + '.Routes'])
row('card-truncated-never', L, "'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,", "'truncated': False,", [PL + '.Cards'])
row('card-full-dropped', L, "        card['full'] = full ", "        pass ", [PL + '.Cards'])
row('text-keeps-control-chars', L, "unicodedata.category(ch) not in ('Cc', 'Cf')", "True", [PL + '.Cards', PL + '.Responses'])
row('text-uncapped', L, "return s if len(s) <= cap else s[:cap - 1] + '…'", "return s", [PL + '.Cards', PL + '.Responses'])
row('modes-allow-bypass', L, "UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto'}", "UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto', 'bypass': 'bypassPermissions'}", [PL + '.Responses'])
row('always-destination-widened', L, "'behavior': 'allow', 'destination': 'session'}]", "'behavior': 'allow', 'destination': 'localSettings'}]", [PL + '.Responses'])
row('mcp-result-structured', L, "return {'content': [{'type': 'text', 'text': json.dumps(body, ensure_ascii=False)}]}", "return {'content': [{'type': 'text', 'text': json.dumps(body, ensure_ascii=False)}], 'structuredContent': body}", [PL + '.Responses'])
row('request-lenient', L, "    if not isinstance(payload, dict) or not isinstance(payload.get('tool_name'), str) or not payload['tool_name']:\n        raise PolicyError('bad-request')", "    if not isinstance(payload, dict):\n        raise PolicyError('bad-request')", [PL + '.Cards'])
row('answer-accepts-any-label', L, "or (v is not None and not (isinstance(v, str) and v in allowed)):", ":", [PL + '.Questions'])
row('answer-single-takes-both', L, "if (v is None) == (custom is None) or", "if (v is None and custom is None) or", [PL + '.Questions'])
row('answer-multi-not-a-list', L, "if not isinstance(labels, list) or not all(isinstance(x, str) and x in allowed for x in labels):", "if False:", [PL + '.Questions'])
row('answer-multi-any-label', L, "not all(isinstance(x, str) and x in allowed for x in labels)", "False", [PL + '.Questions'])
row('answer-multi-join', L, "out[rawq['question']] = ', '.join(parts)", "out[rawq['question']] = ','.join(parts)", [PL + '.Questions'])
row('answer-other-uncleaned', L, "custom = clean_text(custom.strip(), TEXT_MAX) if isinstance(custom, str) and custom.strip() else None", "custom = custom.strip() if isinstance(custom, str) and custom.strip() else None", [PL + '.Questions'])
row('answer-body-drops-questions', L, "return allow({'questions': ask['raw'], 'answers': build_answers(ask, answers)})", "return allow({'answers': build_answers(ask, answers)})", [PL + '.Questions'])
row('question-parse-lenient', L, "        if not isinstance(q, dict) or not isinstance(q.get('question'), str):\n            raise PolicyError('not-a-question')", "        if not isinstance(q, dict):\n            raise PolicyError('not-a-question')", [PL + '.Routes'])

# ---- agent_bridge ----
row('bridge-secret-any', B, "        return hmac.compare_digest(want.encode('utf-8'), given.encode('utf-8'))", "        return True", [BR + '.SecretTest', RN + '.Asks'])
row('bridge-secret-never-revoked', B, "    def revoke(self):\n        with self._lock:\n            self._value = None", "    def revoke(self):\n        with self._lock:\n            pass", [BR + '.SecretTest'])
row('bridge-secret-reused', B, "            self._value = secrets.token_urlsafe(32)", "            self._value = self._value or secrets.token_urlsafe(32)", [BR + '.SecretTest'])
row('bridge-cancel-leaves-asks-waiting', B, "        for w in items:\n            w.body = body\n            w._event.set()\n        return items", "        return items", [BR + '.WaitsTest'])
row('bridge-answer-twice', B, "            w = self._open.pop(key, None)\n        if w is None:\n            return False", "            w = self._open.get(key)\n        if w is None:\n            return False", [BR + '.WaitsTest'])
row('bridge-closed-registry-ignored', B, "            if self._closed:\n                w.body = closed_body", "            if False:\n                w.body = closed_body", [BR + '.WaitsTest'])
row('bridge-wait-times-out-by-itself', B, "        return self.body if self._event.wait(timeout) else None", "        return self.body if self._event.wait(timeout or 0.05) else None", [BR + '.WaitsTest'])

# ---- bin/deai-permission-mcp.py ----
row('mcp-allows-on-failure', F, "    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова\n        return deny_text()", "    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова\n        return json.dumps({'behavior': 'allow', 'updatedInput': arguments.get('input', {})})", [MC + '.Calls'])
row('mcp-status-unchecked', F, "if resp.status != 200 or json.loads(text).get('behavior') not in ('allow', 'deny'):", "if json.loads(text).get('behavior') not in ('allow', 'deny'):", [MC + '.Calls'])
row('mcp-behavior-unchecked', F, "or json.loads(text).get('behavior') not in ('allow', 'deny'):", "or False:", [MC + '.Calls'])
row('mcp-own-timeout', F, "        conn.sock.settimeout(None)            # чекаємо людину скільки треба", "        conn.sock.settimeout(1)", [MC + '.Calls'])
row('mcp-calls-serial', F, "            threading.Thread(target=call, args=(mid, msg.get('params')), daemon=True).start()", "            call(mid, msg.get('params'))", [MC + '.Calls'])
row('mcp-secret-not-sent', F, ", 'X-Deai-Bridge-Secret': os.environ['DEAI_BRIDGE_SECRET']}", "}", [MC + '.Calls'])
row('mcp-two-blocks', F, "'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}]}", "'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}], 'structuredContent': {}}", [MC + '.Calls'])
row('mcp-wrong-tool-accepted', F, "if (msg.get('params') or {}).get('name') != 'approve':", "if False:", [MC + '.Protocol'])

# ---- agent_store ----
row('default-mode-bypass', 'app/agent_policy.py', "DEFAULT_MODE = 'acceptEdits'", "DEFAULT_MODE = 'bypassPermissions'", ['tests.test_agent_policy.Responses', 'tests.test_agent_store'])
row('defaults-accept-any-mode', X, "        if mode not in agent_policy.MODE_VALUES:\n            raise ValueError('bad-mode')", "        if False:\n            raise ValueError('bad-mode')", ['tests.test_agent_store'])
row('defaults-accept-any-option', X, "if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):", "if not isinstance(value, str):", ['tests.test_agent_store'])
row('defaults-fast-option-back', X, "OPTION_KEYS = ('model', 'effort')", "OPTION_KEYS = ('model', 'effort', 'fast')", ['tests.test_agent_store'])
row('index-writes-unknown-fields', X, "                else:\n                    continue\n                row[k] = v", "                else:\n                    pass\n                row[k] = v", ['tests.test_agent_store'])
row('index-list-crosses-tasks', X, "if r.get('space') == space and r.get('task') == task]", "if r.get('space') == space]", ['tests.test_agent_store'])
row('store-get-trusts-file-mode', X, "mode = raw.get('mode') if raw.get('mode') in agent_policy.MODE_VALUES else agent_policy.DEFAULT_MODE", "mode = raw.get('mode') or agent_policy.DEFAULT_MODE", ['tests.test_agent_store'])
row('store-preview-uncapped', X, "v = agent_policy.clean_text(str(v or ''), PREVIEW_MAX)", "v = str(v or '')", ['tests.test_agent_store'])

# ---- agent_runner ----
row('runner-hooks-always-off', R, "hooks_off=bool(self.deps.hooks_off())", "hooks_off=True", RNC('Spawn'))
row('runner-never-resumes', R, "model=used['model'], effort=used['effort'], resume=resume,", "model=used['model'], effort=used['effort'], resume=None,", RNC('Spawn', 'Cancel'))
row('runner-secret-not-in-the-bridge-env', R, "'DEAI_BRIDGE_SECRET': self._secret.new()}}", "'DEAI_BRIDGE_SECRET': 'fixed'}}", RNC('Spawn', 'Asks'))
row('runner-secret-survives-the-stop', R, "        self._secret.revoke()\n        if s is not None:\n            s.stop()", "        if s is not None:\n            s.stop()", RNC('Asks'))
row('runner-secret-survives-the-exit', R, "        if current:\n            self._secret.revoke()\n            self._deny_all(agent_policy.STOP_MESSAGE)", "        if current:\n            self._deny_all(agent_policy.STOP_MESSAGE)", RNC('Cancel'))
row('runner-mode-not-confirmed', R, "        if obj.get('permissionMode') not in MODE_INIT.get(used.get('mode'), ()):", "        if False:", RNC('Config'))
row('runner-model-stored-unconfirmed', R, "if used.get('model') and isinstance(model, str) and used['model'] in model:", "if used.get('model'):", RNC('Config'))
row('runner-always-respawns', R, "        return any(self._want.get(k, self._used.get(k)) != self._used.get(k) for k in CONFIG_KEYS)", "        return True", RNC('Config'))
row('runner-never-respawns', R, "        return any(self._want.get(k, self._used.get(k)) != self._used.get(k) for k in CONFIG_KEYS)", "        return False", RNC('Config'))
row('runner-config-not-held', R, "            if self.state in ('running', 'waiting', 'starting'):\n                self.held[config_id] = value", "            if False:\n                self.held[config_id] = value", RNC('Config', 'Internals'))
row('runner-held-never-applied', R, "            self._want.update(held)\n", "            pass\n", RNC('Config'))
row('runner-held-no-restart', R, "        self._restart_if_changed()\n        if held:", "        if held:", RNC('Internals'))
row('runner-bypass-allowed', R, "            ok = value in agent_policy.MODE_VALUES\n", "            ok = True\n", RNC('Config'))
row('runner-model-unchecked', R, "            ok = isinstance(value, str) and bool(agent_stream.VALUE_RE.fullmatch(value))", "            ok = True", RNC('Config'))
row('runner-second-turn-allowed', R, "            if self.state != 'idle':\n                raise Busy(self.state)", "            if False:\n                raise Busy(self.state)", RNC('Turns'))
row('runner-bad-content-after-state-change', R, "        agent_stream.user_line(content)       # хибний вміст — `ValueError` ДО зміни стану\n", "", RNC('Turns'))
row('runner-cancel-when-idle-true', R, "            if self.state not in ('running', 'waiting'):\n                return False\n            self._cancelled = True", "            if False:\n                return False\n            self._cancelled = True", RNC('Cancel'))
row('runner-cancel-skips-the-denials', R, "        self._deny_all(agent_policy.STOP_MESSAGE)\n        if stream is not None and stream.alive():", "        if stream is not None and stream.alive():", RNC('Cancel'))
row('runner-cancel-no-sigint', R, "            stream.interrupt()\n        return True", "            pass\n        return True", RNC('Cancel'))
row('runner-writes-after-a-stop', R, "            if cancelled:                     # «Стоп» прийшов до запису", "            if False:                     # «Стоп» прийшов до запису", RNC('Cancel'))
row('runner-answer-kind-unchecked', R, "        if kind not in agent_policy.BUTTON_KINDS:\n            raise agent_policy.PolicyError('bad-option')", "        pass", RNC('Asks'))
row('runner-always-not-kept', R, "                self._always.add(req['tool_name'])", "                pass", RNC('Asks'))
row('runner-secret-unchecked', R, "        if not self._secret.check(secret):\n            raise agent_bridge.BadSecret()", "        pass", RNC('Asks'))
row('runner-gone-not-detected', R, "        gone = stream.resumed and not info['saw_init'] and not info['stopping']", "        gone = False", RNC('Turns'))
row('runner-stop-reported-as-crash', R, "            if self._cancelled:               # «Стоп» до того, як `claude` устиг відповісти", "            if False:               # «Стоп» до того, як `claude` устиг відповісти", RNC('Cancel'))
row('runner-exit-fails-a-turn-not-sent-to-it', R, "turn = t if t is not None and not t['done'] and t.get('sent') is stream else None", "turn = t if t is not None and not t['done'] else None", RNC('Internals'))
row('runner-sent-marked-after-the-write', R, "            turn['sent'] = stream             # ДО запису: вихід процесу посеред запису теж належить цьому ходу\n            stream.send(line)", "            stream.send(line)\n            turn['sent'] = stream", RNC('Turns'))
row('runner-rate-not-kept', R, "            self.rate = {k: info.get(k) for k in ('status', 'resetsAt', 'rateLimitType')}", "            pass", RNC('Turns'))
row('runner-rate-not-reset', R, "            self.rate = None                  # ліміт", "            pass                  # ліміт", RNC('Turns'))
row('runner-limit-from-text-only', 'app/agent_runner.py', "    if status in ('rejected', 'exceeded') or any(", "    if any(", RNC('Turns'))
row('runner-account-lines-pass', R, "        if obj.get('subtype') != 'init':\n            return None", "        if False:\n            return None", RNC('Turns'))
row('runner-init-unreduced', R, "        return {'type': 'system', 'subtype': 'init', 'session_id': obj.get('session_id'), 'model': obj.get('model'),\n                'permissionMode': obj.get('permissionMode'), 'tools': ours, 'toolCount': len(tools),\n                'slash_commands': [n for n in _names(obj.get('slash_commands')) if n in SLASH_ALLOWED]}", "        return obj", RNC('Turns'))
row('runner-unknown-lines-pass', R, "    return obj if t in PASS_TYPES else None", "    return obj", RNC('Turns'))
row('runner-result-text-passes', R, "        out = {k: obj[k] for k in RESULT_KEYS if k in obj}", "        out = dict(obj)", RNC('Turns'))
row('runner-error-text-leaks-the-cause', R, "        except Exception:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо\n            if not self._closing:\n                self._fail('process')", "        except Exception as e:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо\n            self._emit('error', {'kind': 'process', 'text': repr(e)})\n            if not self._closing:\n                self._fail('process')", RNC('Spawn'))
row('runner-open-twice-starts-two', R, "            if self.state not in ('closed', 'error'):\n                return                        # другий", "            if False:\n                return                        # другий", RNC('Spawn'))
row('runner-open-lets-an-exception-out', R, "        except Exception:  # noqa: BLE001 — будь-який інший збій запуску", "        except KeyError:  # noqa: BLE001 — будь-який інший збій запуску", RNC('Spawn'))
row('runner-no-snapshots', R, "                stream.proc.reaper.remember(stream.pid)", "                pass", RNC('Processes'))
row('runner-exit-without-cleanup', R, "        try:\n            stream.proc.reaper.reap()         # фонові оболонки", "        try:\n            pass         # фонові оболонки", RNC('Processes'))
row('runner-close-leaves-the-turn-open', R, "        self._finish_turn('aborted_streaming', cancelled=True, crashed=True)      # хід, що йшов", "        pass      # хід, що йшов", RNC('Processes'))
row('runner-close-keeps-the-registry-open', R, "        self._deny_all(agent_policy.STOP_MESSAGE, close=True)", "        self._deny_all(agent_policy.STOP_MESSAGE, close=False)", RNC('Processes'))
row('runner-logs-the-prompt', R, "            stream.send(line)\n        except agent_stream.StreamClosed:", "            stream.proc.log.write(line.encode('utf-8'))\n            stream.send(line)\n        except agent_stream.StreamClosed:", RNC('Privacy'))
row('runner-reuses-a-dying-process', R, "            if s is not None and s.alive() and not s.stopping:\n                return s", "            if s is not None and s.alive():\n                return s", RNC('Internals'))
row('runner-crash-keeps-the-state', R, "            kind = 'gone' if gone else 'process'\n            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})\n            self._set_state('error')", "            kind = 'gone' if gone else 'process'\n            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})", RNC('Turns'))
row('runner-answers-pass-an-unknown-request', R, "        w = self._bridge.get(key, 'permission')\n        if w is None:\n            raise KeyError(key)", "        w = self._bridge.get(key)\n        if w is None:\n            raise KeyError(key)", RNC('Asks'))
row('runner-back-to-running-forgotten', R, "        if empty and waiting:\n            self._set_state('running')", "        if False:\n            self._set_state('running')", RNC('Asks'))
row('runner-env-not-extended', R, "[os.path.dirname(claude)] if claude else [])", "[])", RNC('Spawn', 'Install'))

# ---- agent_runtime ----
row('runtime-parse-auth-leaks-email', T, "return {'state': 'logged-in' if d['loggedIn'] else 'logged-out', 'method': m if isinstance(m, str) and len(m) <= 40 else None}", "return {'state': 'logged-in' if d['loggedIn'] else 'logged-out', 'method': m, 'email': d.get('email')}", [RT + '.Pieces', RT + '.Snapshot'])
row('runtime-cache-forever', T, "            stale = fresh or hit is None or self._clock() - hit[0] > CACHE_S", "            stale = fresh or hit is None", [RT + '.Snapshot'])
row('runtime-seam-ignores-isolation', T, "if not raw or not isolation.isolated():", "if not raw:", [RT + '.Seam'])
row('runtime-version-probe-inherits-env', T, "self._run([claude, '--version'], 10, env=clean)", "self._run([claude, '--version'], 10)", [RT + '.Snapshot'])
row('runtime-auth-probe-inherits-env', T, "self._run([claude, 'auth', 'status'], 10, env=clean)", "self._run([claude, 'auth', 'status'], 10)", [RT + '.Snapshot'])
row('runtime-probe-env-without-claude-dir', T, "agent_proc.build_env(self._environ, [os.path.dirname(claude)])", "agent_proc.build_env(self._environ)", [RT + '.Snapshot'])
row('runtime-claude-path-uncached', T, "            if not fresh and hit is not None and self._clock() - hit[0] <= CACHE_S:\n                return hit[1]", "            if False:\n                return hit[1]", [RT + '.Snapshot'])
row('runtime-fresh-ignored', T, "if not fresh and hit is not None and self._clock() - hit[0] <= CACHE_S:", "if hit is not None and self._clock() - hit[0] <= CACHE_S:", [RT + '.Snapshot'])
row('runtime-fresh-not-passed', T, "        claude = self.find_claude(fresh)\n        cl, au", "        claude = self.find_claude()\n        cl, au", [RT + '.Snapshot'])
row('runtime-probe-under-the-lock', T, "            probed = (self._clock(), self._probe(fresh))\n            with self._lock:\n                hit = self._cache = probed", "            with self._lock:\n                probed = (self._clock(), self._probe(fresh))\n                hit = self._cache = probed", [RT + '.Snapshot'])
row('runtime-no-version-warning', T, "    return 'newer' if parsed > tested else 'older'", "    return None", [RT + '.Pieces', RT + '.Snapshot'])
row('runtime-warning-blocks', T, "'ready': state == 'ready', 'claude': dict(claude, tested=TESTED_VERSION)", "'ready': state == 'ready' and version_warning(parse_version(claude['version'])) is None, 'claude': dict(claude, tested=TESTED_VERSION)", [RT + '.Snapshot'])
row('runtime-logged-out-by-exit-code-lost', T, "            if au['state'] == 'unknown' and rc == 1 and not out.strip():", "            if False:", [RT + '.Snapshot'])
row('runtime-relative-login-shell-path', T, "return p if p and os.path.isabs(p) and os.access(p, os.X_OK) else None", "return p if p and os.access(p, os.X_OK) else None", [RT + '.Snapshot'])
row('runtime-seam-runs-the-probe', T, "        if self.test_cmd():\n            return {'state': 'ready'", "        if False:\n            return {'state': 'ready'", [RT + '.Seam'])
row('runtime-busy-sensor-dropped', T, "    def busy(self):\n        return self._busy()", "    def busy(self):\n        return 0", [RT + '.Snapshot'])

# ---- review round 1 ----
row('stream-image-size-uncapped', S, "return 0 < len(data) <= MAX_IMAGE_B64 and B64_RE.fullmatch(data) is not None", "return len(data) > 0 and B64_RE.fullmatch(data) is not None", [ST + '.UserLine'])
row('stream-image-charset-unchecked', S, "return 0 < len(data) <= MAX_IMAGE_B64 and B64_RE.fullmatch(data) is not None", "return 0 < len(data) <= MAX_IMAGE_B64", [ST + '.UserLine'])
row('stream-image-count-uncapped', S, "                if images > MAX_IMAGES:", "                if False:", [ST + '.UserLine'])
row('stream-handler-exception-kills-the-reader', S, "        except Exception:  # noqa: BLE001 — обробник не валить читача\n            pass", "        except KeyError:  # noqa: BLE001 — обробник не валить читача\n            pass", [ST + '.Proc'])
row('stream-send-after-stop-writes', S, "            if self.stopping and not self.proc.alive():\n                raise StreamClosed()", "            if False:\n                raise StreamClosed()", [ST + '.Proc'])
row('stream-interrupt-not-marked', S, "        self.stopping = True\n        self.proc.interrupt(self._interrupt_wait, self._grace)", "        self.proc.interrupt(self._interrupt_wait, self._grace)", [ST + '.Proc'])
row('proc-descendants-flat', P, "                out[k] = table[k][1]\n                todo.append(k)", "                out[k] = table[k][1]", [PRX + '.Descendants', PRX + '.Reaper', PRX + '.Process'])
row('env-keeps-empty-values', P, "if k in environ and environ[k] != ''}", "if k in environ}", [PRX + '.Env'])
row('interrupt-no-gone-guard', P, "        except (ProcessLookupError, PermissionError):\n            return\n        threading.Thread(target=self._escalate", "        except PermissionError:\n            return\n        threading.Thread(target=self._escalate", [PRX + '.Process'])
row('policy-other-shows-no-input', L, "    if what in ('run', 'open') or (what == 'other' and inp):", "    if what in ('run', 'open'):", [PL + '.Cards'])
row('policy-other-never-truncated', L, "'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,", "'truncated': what in ('run', 'open') and len(full) > TARGET_MAX,", [PL + '.Cards'])
row('policy-exitplan-not-special', L, "    if name == 'ExitPlanMode' and isinstance(inp.get('plan'), str):", "    if False:", [PL + '.Cards'])
row('policy-tilde-not-expanded', L, "    p = os.path.expanduser(path)\n    return p if os.path.isabs(p) else os.path.join(task_dir, p)", "    p = path\n    return p if os.path.isabs(p) else os.path.join(task_dir, p)", [PL + '.Cards'])
row('mcp-stdin-unbounded', F, "        line = sys.stdin.readline(MAX + 1)", "        line = sys.stdin.readline()", [MC + '.Limits'])
row('mcp-answer-unbounded', F, "        raw = resp.read(MAX + 1)", "        raw = resp.read()", [MC + '.Limits'])
row('mcp-connect-without-timeout', F, "timeout=CONNECT_TIMEOUT_S)", "timeout=None)", [MC + '.Limits'])
row('mcp-long-line-call-not-denied', F, "    if m:\n        send(", "    if False:\n        send(", [MC + '.Limits'])
row('store-option-length-only', X, "or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):", "or not isinstance(value, str) or not 0 < len(value) <= 80:", ['tests.test_agent_store'])
row('store-update-flag-values', X, "                    if v is not None and not (isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v)):\n                        continue", "                    pass", ['tests.test_agent_store'])
row('store-update-bad-mode', X, "                    if v not in agent_policy.MODE_VALUES:\n                        continue", "                    pass", ['tests.test_agent_store'])
row('store-always-unchecked', X, "if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n) and n not in out:", "if True:", ['tests.test_agent_store'])
row('store-always-uncapped', X, "    return out[:ALWAYS_MAX]", "    return out", ['tests.test_agent_store'])
row('runtime-windows-runs-probes', T, "        if sys.platform.startswith('win'):", "        if False:", [RT + '.Snapshot'])
row('runner-spawn-after-close', R, "        with self._lock:\n            if self._closing:                 # `close` вже пройшов: нового процесу не буде\n                raise SpawnFail('process')", "        with self._lock:\n            pass", RNC('Review'))
row('runner-spawn-installs-after-close', R, "                if self._closing:             # `close` пройшов між запуском і записом потоку\n                    raise SpawnFail('process')", "                if False:\n                    raise SpawnFail('process')", RNC('Review'))
row('runner-cfg-path-recorded-late', R, "                self._cfg_path = cfg_path     # ОДРАЗУ після запису: збій далі не лишає файл із живим секретом", "                pass", RNC('Review'))
row('runner-spawn-failure-keeps-secret-file', R, "        except BaseException:\n            self._secret.revoke()\n            self._drop_cfg()", "        except BaseException:\n            pass", RNC('Review'))
row('runner-spawn-failure-leaves-the-process', R, "                stream.stop()                 # процес уже міг стартувати", "                pass                 # процес уже міг стартувати", RNC('Review'))
row('runner-send-after-close', R, "            if closing:                       # `close` пройшов, поки ми запускали процес: ніхто його вже не зупинить — зупиняємо тут", "            if False:                       # `close` пройшов, поки ми запускали процес", RNC('Review'))
row('runner-open-failure-after-close-is-an-error', R, "            if not self._closing:             # `close` встиг раніше за запуск: це не збій, чат закрито\n                self._fail(e.kind)", "            if True:\n                self._fail(e.kind)", RNC('Review'))
row('runner-closed-spawn-failure-reported', R, "            if self._closing:\n                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)\n            else:\n                self._fail(kind)", "            if False:\n                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)\n            else:\n                self._fail(kind)", RNC('Review'))
row('runner-dead-before-write-hangs-the-turn', R, "                self._finish_turn('error', error='process', crashed=True)\n        except Exception:  # noqa: BLE001 — будь-яка інша збійна відповідь", "                pass\n        except Exception:  # noqa: BLE001 — будь-яка інша збійна відповідь", RNC('Review'))
row('runner-dead-before-write-double-error', R, "                    reported = self.state == 'error'", "                    reported = False", RNC('Review'))
row('runner-spawn-failure-in-a-turn-is-protocol', R, "            kind = 'process'\n        if kind is not None:", "            kind = 'protocol'\n        if kind is not None:", RNC('Review'))
row('runner-interrupted-process-not-waited-for', R, "            while s.alive() and time.monotonic() < deadline:", "            while False:", RNC('Review'))
row('runner-idle-before-turn-end', R, "        self._emit('turn_end', payload)           # СПЕРШУ кінець ходу, потім «вільний»", "        self._settle_idle()\n        self._emit('turn_end', payload)           # СПЕРШУ кінець ходу, потім «вільний»", RNC('Review'))
row('runner-init-tools-unfiltered', R, "'permissionMode': obj.get('permissionMode'), 'tools': ours,", "'permissionMode': obj.get('permissionMode'), 'tools': tools,", RNC('Review'))
row('runner-init-slash-unfiltered', R, "'slash_commands': [n for n in _names(obj.get('slash_commands')) if n in SLASH_ALLOWED]}", "'slash_commands': _names(obj.get('slash_commands'))}", RNC('Review'))
row('runner-denials-keep-input', R, "'tool_use_id': d.get('tool_use_id') if isinstance(d.get('tool_use_id'), str) else None}", "'tool_use_id': d.get('tool_use_id') if isinstance(d.get('tool_use_id'), str) else None, 'tool_input': d.get('tool_input')}", RNC('Review'))
row('runner-model-usage-passes-whole', R, "            out['modelUsage'] = {'contextWindow': cw}", "            out['modelUsage'] = obj.get('modelUsage')", RNC('Review'))
row('runner-context-window-not-in-turn-end', R, "            payload['contextWindow'] = context_window(result)", "            pass", RNC('Review'))
row('runner-context-window-accepts-bool', R, " and not isinstance(m.get('contextWindow'), bool)]", "]", RNC('Review'))
row('runner-ask-after-stop-gets-a-card', R, "        if stopped:                           # «Стоп» уже натиснуто", "        if False:                           # «Стоп» уже натиснуто", RNC('Review'))
row('runner-pid-of-a-dead-process', R, "        return s.pid if s is not None and s.alive() else None", "        return s.pid if s is not None else None", RNC('Review'))
row('runner-last-event-never-moves', R, "        self._last_event = time.monotonic()\n        t = obj.get('type')", "        t = obj.get('type')", RNC('Review'))
row('runner-always-not-seeded', R, "self._always = set(spec.always or ())", "self._always = set()", RNC('Review'))
row('runner-pending-ids-only', R, "        return [dict(w.meta['payload'], request=w.key, type=w.kind) for w in self._bridge.pending()]", "        return [{'request': w.key, 'type': w.kind} for w in self._bridge.pending()]", RNC('Review', 'Asks'))
row('runner-pending-payload-not-kept', R, "{'req': req, 'ask': d.get('ask'), 'payload': card}", "{'req': req, 'ask': d.get('ask'), 'payload': {}}", RNC('Review'))

# ---- fixtures ----
SCN = 'tests/fixtures/claude/scenarios.py'
row('fixture-has-an-email', SCN, "text('Done ', 'it')", "text('Done ', 'a@b.org')", [FK + '.Scrub'])
row('fixture-has-a-local-path', SCN, "'<TASK>/index.html'", "'/Us' 'ers/x/index.html'", [FK + '.Scrub'])
row('fixture-has-a-real-uuid', SCN, "    'handshake': {'turns': [[text('Hello')]]},", "    'handshake': {'sid': '3f2b8c1e-9d4a-4f6b-8c7d-1a2b3c4d5e6f', 'turns': [[text('Hello')]]},", [FK + '.Scrub'])
row('fixture-has-an-unknown-op', SCN, "    'handshake': {'turns': [[text('Hello')]]},", "    'handshake': {'turns': [[text('Hello'), {'op': 'nope'}]]},", [FK + '.Scrub'])

MARKERS = ('fake_claude.py', 'signal.SIG_IGN', 'time.sleep(300)', 'sleep 300', 'deai-permission-mcp.py')


def run_one(name):
    path, old, new, cmd = M[name]
    src = open(path, encoding='utf-8').read()
    if src.count(old) != 1:
        return 'BAD-ANCHOR'
    open(path, 'w', encoding='utf-8').write(src.replace(old, new))
    env = dict(os.environ, HOME=tempfile.mkdtemp(prefix='mut-home-'), DEAI_HOME=tempfile.mkdtemp(prefix='mut-deai-'))     # жодна мутація не торкається справжнього дому
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=240, env=env)
    except subprocess.TimeoutExpired:
        return 'TIMEOUT'
    finally:
        open(path, 'w', encoding='utf-8').write(src)
        for k in ('HOME', 'DEAI_HOME'):
            shutil.rmtree(env[k], ignore_errors=True)
    return 'killed' if r.returncode != 0 else 'SURVIVED'


def orphans():
    """Процеси, які мутований код міг лишити живими (фальшиві `claude`, нащадки, що ігнорують SIGTERM). Збіг лише за початком команди `python`/`sleep`."""
    out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
    found = []
    for line in out.splitlines():
        parts = line.split(None, 1)
        if len(parts) == 2 and parts[0] != str(os.getpid()) and parts[1].startswith(('python', sys.executable, 'sleep')) and any(m in parts[1] for m in MARKERS):
            found.append(line.strip())
    return found


if __name__ == '__main__':
    names = list(M) if sys.argv[1:] == ['all'] else sys.argv[1:]
    before = {line.split(None, 1)[0] for line in orphans()}          # живі до початку: чужий паралельний прогін, не наш сирота
    bad = 0
    for n in names:
        res = run_one(n)
        print(f'{res:11} {n}', flush=True)
        bad += res != 'killed'
    left = [line for line in orphans() if line.split(None, 1)[0] not in before]
    for line in left:
        print('ORPHAN      ' + line)
    sys.exit(1 if bad or left else 0)
```

## Appendix B: scenario and wire reference

The fake `claude` of Task 3 prints the shapes below (they come from the 11.12 spike; the recordings themselves stay outside the repository). A contract test against a real `claude` is NOT part of this plan: it is a later hand step (plan A3 checklist), because the project rule is no real `claude` in tests.

| Line | Shape the code relies on |
|---|---|
| Input | `{"type":"user","message":{"role":"user","content":<string or [text/image blocks]>}}`, one JSON per line |
| `system/init` | `session_id`, `model`, `permissionMode`, `tools`, `slash_commands`; emitted with every turn (the runner also accepts one at process start) |
| `stream_event` | `event.delta` of type `text_delta` or `thinking_delta` (only with `--include-partial-messages`) |
| `assistant` / `user` | `tool_use` and `tool_result` blocks |
| `result` | `subtype`, `is_error`, `terminal_reason`, `stop_reason`, `usage`, `total_cost_usd`, `permission_denials`; abort after SIGINT: `error_during_execution`, `is_error true`, `aborted_streaming`, the process exits 0 |
| `rate_limit_event` | `rate_limit_info.status` (`rejected` maps to the error kind `limit`) |
| Permission tool | MCP `tools/call approve {tool_name, input, tool_use_id}` → ONE text block with JSON `{"behavior":"allow","updatedInput":…}` or `{"behavior":"deny","message":…}`; allow-always adds `updatedPermissions [{"type":"addRules","rules":[{"toolName":…}],"behavior":"allow","destination":"session"}]` |
| Resume of an unknown session | stderr `No conversation found…`, exit 1, no `system/init` |

## Hand contract check (plan A3 checklist: one real `claude`, by hand, never in tests)

1. `system/init.permissionMode` for `auto` and `plan` (`MODE_INIT` assumes the same word; `manual` may come as `default`).
2. Exit code and stderr of `--resume` with an unknown session id (the `gone` heuristic: a resumed process that exits before `init`).
3. The multi-select answer format of `AskUserQuestion` (`", "`-joined labels).
4. The shape of `rate_limit_event` when rejected, and the wording of limit/auth/billing errors against `classify_result`.
5. SIGINT: exit code 0 and an immediate `--resume` right after it (the `slow_abort` scenario assumes a clean exit).
6. `~` in `file_path` (Claude Code's own expansion against `resolve_path`).
7. That `--permission-mode manual` and the four modes are accepted by the installed version, and that `contextWindow` is present in `modelUsage`.

## Open points the plan does not settle (for the controller)

1. The items of the hand contract check above are pinned by the fake, not by a real `claude`. The multi-select answer format and the «session gone» heuristic are the weakest.
2. «Завжди для цього» is kept two ways: Deai keeps the tool name in `Chat._always` (so a path outside the task still reaches a card), and `claude` also receives the session-scoped `addRules`. The `claude` rule has no path scope: after an «always» for `Write`, `claude` itself may stop asking for a `Write` outside the task. Deai only sees what `claude` still asks about.
3. A background shell started by a tool that ignores SIGTERM survives `stop`; the reaper only sends SIGTERM to the recorded descendants (documented limit, tested with a cooperative child).
4. Numbers the spec does not give, set by this plan for the spec pass: `MAX_IMAGE_B64 = 7 000 000` characters per image, `MAX_IMAGES = 20` per line, the bridge `MAX = 20 MB`, `ALWAYS_MAX = 50`, `INTERRUPT_WAIT_S = 5`, `STOP_GRACE_S = 5`.
5. The `.tmp`-free atomic write used by the store (`atomic_write_json`) does not fsync: a power cut can lose the last write of `agent.json` or `chats.json`; accepted for defaults and an index that can be rebuilt.
6. Windows has no agent mode in stage A (`reason: 'platform'`); the spec pass adds the line.
