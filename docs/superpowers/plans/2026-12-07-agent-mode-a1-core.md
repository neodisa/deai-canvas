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
| `agent_runtime.Runtime(run=…, environ=…, which=…, busy=…)` | `app/agent_runtime.py` | `snapshot(fresh=False)` → `{state, ready, claude: {found, path, version, tested}, auth: {state, method}, warning?, reason?, seam?}` (copies: a caller that changes the result does not change the cache; `seam: True` only while the test seam is in effect; a failed auth probe is `auth.state: 'unknown'` with `ready` still true, and plan A3 shows it as unknown, never as logged in); on Windows `{state: 'error', ready: False, reason: 'platform'}` and nothing runs (plan A3 maps `reason: 'platform'` to its text); `launch_argv()` → `[claude]` or `None`; `claude_path()` (both `None` on Windows without running anything); `busy()` (the sensor the hub passes; unused in stage A). Test seam: `DEAI_AGENT_CLAUDE_CMD` (a JSON argv, honoured only when `isolation.isolated()`; the runner appends the `claude` flags). |
| `agent_runner.Deps(home, launch_argv, claude_path, mcp_servers, system_prompt, canvas_port, hooks_off=…, version, snapshot_s, grace_s, interrupt_wait_s, environ, bridge_script)` | `app/agent_runner.py` | What a `Chat` needs from outside (all callables except the numbers and `environ`). `mcp_servers()` keeps the ACP-era record list `[{name, command, args, env:[{name, value}]}]`. `image_root` and `before_prompt` of the first version are gone. |
| `agent_runner.ChatSpec(chat_id, space, task, task_dir, session_id=None, provider='claude', mode, model, effort, always=())` | same | `acp_session` is now `session_id`; `fast` is gone. `always` is a tuple of tool names (the «Завжди для цього» rule): the hub reads `Chat.always()` after a change, stores it in the chat index record (`always`, Task 6) and passes it back here when the chat is opened again, so the rule survives idle-close and a restart. |
| `Chat.open() / run_turn(content, on_end) / cancel() / close() / set_config(id, value) / answer_permission(req, kind) / answer_question(req, action, answers) / pending() / bridge_ask(secret, payload)` | same | `content` is a text or a list of `text` / base64 `image` blocks. **Nothing here blocks the caller:** `open()` and `close()` do their work on a worker thread and RETURN that thread (callers may `join()` it; the outcome of `open()` arrives as state events, `idle` or `error`), and the sink MUST be non-blocking (an enqueue only): events are emitted under the chat's reentrant emit lock. `bridge_ask` is what the `POST /api/agent/bridge` route (plan A2) calls: `BadSecret` → 403 `bridge-secret`, `PolicyError` → 400, otherwise 200 with the returned body as JSON. An ask while no turn is live is the ONE case where the bridge denies on its own (`NO_TURN_MESSAGE`, no card, spec deviation 1 below). |
| `Chat.pid()`, `Chat.last_event_at()`, `Chat.always()` | same | `pid()`: the pid of the live `claude` process or `None`; `last_event_at()`: `time.monotonic()` of the last line from the process (or of the spawn), for the silent-agent rule of spec A8a; `always()`: sorted tool names of the «Завжди» rule. |
| `Chat.pending()` | same | `[{request, type, …}]`: the SAME payloads the `permission` / `ask` events carried (card fields, or `questions` and `toolUseId`) plus `request` and `type`, so a reloaded tab can rebuild its cards. |
| Sink events | same | `state`, `error {kind, text}`, `config`, `line` (a cleaned stream-json object), `permission` / `ask` (+ `.done`), `turn_end {stopReason, error, cancelled}` (+ `usage`, `cost`, `denials`, `contextWindow` when a `result` line arrived). `turn_end` is emitted BEFORE the chat is `idle` again and before `on_end` runs: start the next turn after `idle` (or from `on_end`), never inside the `turn_end` handler, `closed`. |
| `agent_runner.ERROR_KINDS`, `ERROR_TEXT` | same | `('auth', 'limit', 'billing', 'process', 'protocol', 'gone')`; fixed texts. `gone` needs a resumed process that exits with a non-zero code before `system/init` (code 0 before init is no error: the next turn respawns with `--resume`). |
| `agent_store.Defaults`, `ChatIndex` | `app/agent_store.py` | `sessionId` replaces `acpSession`; the `fast` option is gone; the index record has `always` (list of tool names, `clean_always`, at most 50). Model, effort and session id must match `agent_stream.VALUE_RE`; chat ids match `CHAT_ID_RE` (`a-` and 12 hex digits); `create` raises `ValueError` for a bad space, task, provider, mode, model or effort; every index row is normalised on read. |
| `agent_policy.UI_MODES`, `MODE_VALUES`, `DEFAULT_MODE`, `AUTO_TOOLS`, `NEVER_ALWAYS`, `clean_text`, `TOOL_NAME_RE`, `answer_body` | `app/agent_policy.py` | UI mode → `--permission-mode`: `ask`→`manual`, `edits`→`acceptEdits`, `plan`, `auto`. |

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


One `claude` process per chat. This layer knows nothing about stream-json: it builds the clean environment (never `ANTHROPIC_*`, `CLAUDE_*` or `AI_AGENT`; only a short list of variables plus proxies), starts the child in its own session, keeps a rotating stderr log with its own thread, takes `ps` snapshots of descendants (matched by pid AND start time, so a recycled pid is never killed), and stops cleanly: `interrupt` sends SIGINT to the process itself (spec A2: the process answers a SIGINT with an aborted result and exits 0), then after `INTERRUPT_WAIT_S` escalates to `stop` (close stdin, SIGTERM to the group, SIGKILL after `STOP_GRACE_S`). Nothing here blocks the caller: pipe closing and the escalation run on daemon threads. Test note: a child started from a backgrounded shell inherits SIGINT as «ignored», so every child that must react to SIGINT installs its handler explicitly and tells the parent when it is ready (a handshake line), never a sleep. **Built-code details (review round f4183985).** `interrupt` and `stop` on a process that already exited send no signal and remember no pid (a `poll()` guard). `stop` ends with `_sweep()`: SIGTERM to the recorded descendants (kept in the snapshot), `SWEEP_PAUSE_S` = 0.3 s, then SIGKILL for the survivors, so a background shell that ignores SIGTERM does not outlive the chat (`Reaper.reap(sig=SIGTERM, keep=False)`); a failed `ps` restores the previous snapshot. The stderr log files are 0600. The environment whitelist also passes `ALL_PROXY`/`all_proxy` and `SSL_CERT_FILE`, `SSL_CERT_DIR`, `NODE_EXTRA_CA_CERTS`. `interrupt` and `stop` block, so the runner calls them from worker threads.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_proc.py`:

```python
"""Процес `claude` (`app/agent_proc.py`): чисте оточення, групи процесів, SIGKILL після пільги, збір нащадків без чужих pid, журнал із ротацією."""
import os
import shutil
import signal
import stat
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
                                    'no_proxy': 'q', 'LC_ALL': 'C', 'RANDOM': 'z', 'TMPDIR': '/t', 'ALL_PROXY': 'a', 'all_proxy': 'b', 'SSL_CERT_FILE': 'f',
                                    'SSL_CERT_DIR': 'd', 'NODE_EXTRA_CA_CERTS': 'n'})
        self.assertEqual(env, {'HOME': '/h', 'PATH': '/bin', 'HTTPS_PROXY': 'p', 'no_proxy': 'q', 'LC_ALL': 'C', 'TMPDIR': '/t', 'ALL_PROXY': 'a',
                               'all_proxy': 'b', 'SSL_CERT_FILE': 'f', 'SSL_CERT_DIR': 'd', 'NODE_EXTRA_CA_CERTS': 'n'})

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

    def test_a_failed_ps_does_not_lose_the_recorded_set(self):
        r = agent_proc.Reaper(ps=lambda: {})
        r._seen = {123456: 'Mon Jan  1 00:00:00 1990'}
        self.assertEqual(r.reap(), [])
        self.assertEqual(r._seen, {123456: 'Mon Jan  1 00:00:00 1990'})

    def test_keep_leaves_the_recorded_set_for_a_second_pass(self):
        victim = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(victim.kill)
        table = agent_proc._ps()
        r = agent_proc.Reaper(ps=lambda: table)
        r._seen = {victim.pid: table[victim.pid][1]}
        self.assertEqual(r.reap(signal.SIGCONT, keep=True), [victim.pid])
        self.assertEqual(r.reap(signal.SIGKILL), [victim.pid])
        victim.wait(5)
        self.assertEqual(r.reap(), [])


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

    @staticmethod
    def ready(p, timeout=8.0):
        """Рядок «готовий» від дитини (обробники вже стоять); читання з обмеженням за часом."""
        box = []
        t = threading.Thread(target=lambda: box.append(p.popen.stdout.readline()), daemon=True)
        t.start()
        t.join(timeout)
        if not box or not box[0]:
            raise AssertionError('дитина не сказала «готовий»')
        return box[0]

    def test_sigterm_ignoring_process_gets_sigkill(self):
        p = self.proc('import signal,sys,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint(1, flush=True)\nsys.stdin.readline()\nwhile True: time.sleep(1)')
        self.ready(p)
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


    def test_a_term_ignoring_descendant_that_holds_the_pipe_does_not_block_stop_and_is_killed(self):
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint("r", flush=True)\ntime.sleep(60)'
        script = ('import subprocess,sys\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], start_new_session=True, stdout=subprocess.PIPE)\n'
                  'k.stdout.readline()\n'                                              # нащадок уже ігнорує SIGTERM
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(self.ready(p))
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))         # страховка: лише після перевірок нижче
        eof = threading.Event()
        threading.Thread(target=lambda: (p.popen.stdout.read(), eof.set()), daemon=True).start()
        t0 = time.monotonic()
        p.stop(grace=0.5)
        self.assertLess(time.monotonic() - t0, 5, 'SIGTERM нащадок ігнорує й тримає трубу: закриття труб не сміє чекати на нього')
        self.assertFalse(p.alive())
        self.assertTrue(wait_for(lambda: not alive(pid), 3), 'другий прохід зачистки мусить убити нащадка SIGKILL-ом')
        self.assertTrue(eof.wait(3), 'читач stdout мусить дістати EOF: труба більше ніхто не тримає')

    def test_a_descendant_that_survives_the_sweep_and_holds_the_pipe_still_does_not_block_stop(self):
        child = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\nprint("r", flush=True)\ntime.sleep(60)'
        script = ('import subprocess,sys\n'
                  f'k = subprocess.Popen([sys.executable, "-c", {child!r}], start_new_session=True)\n'
                  'print(k.pid, flush=True)\n'
                  'sys.stdin.readline()\n')
        p = self.proc(script)
        pid = int(self.ready(p))
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        p.reaper.reap = lambda *a, **k: []                 # зачистка нікого не дістала (знімок не побачив нащадка): труба лишається зайнятою
        t0 = time.monotonic()
        p.stop(grace=0.3)
        self.assertLess(time.monotonic() - t0, 5, 'закриття труб не сміє чекати на нащадка, якого зачистка не дістала')
        self.assertTrue(alive(pid))

    def test_interrupt_and_stop_of_a_reaped_process_send_nothing_to_its_pid(self):
        p = self.proc('pass')
        p.popen.wait(5)
        calls, remembered = [], []
        real_kill, real_killpg = os.kill, os.killpg
        os.kill = lambda pid, sig: calls.append(('kill', pid, sig))
        os.killpg = lambda pid, sig: calls.append(('killpg', pid, sig))
        self.addCleanup(setattr, os, 'kill', real_kill)
        self.addCleanup(setattr, os, 'killpg', real_killpg)
        p.reaper.remember = lambda pid: remembered.append(pid)
        p.interrupt(wait=0.1, grace=0.1)
        p.stop(grace=0.1)
        time.sleep(0.2)
        self.assertEqual([c for c in calls if c[1] == p.pid], [], 'pid мертвого процесу міг дістатись чужій групі')
        self.assertEqual(remembered, [])

    def test_stop_of_a_reaped_process_still_reaps_the_earlier_snapshots(self):
        p = self.proc('pass')
        p.popen.wait(5)
        victim = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)'])
        self.addCleanup(victim.kill)
        p.reaper._seen = {victim.pid: agent_proc._ps()[victim.pid][1]}
        p.stop(grace=0.1)
        self.assertTrue(wait_for(lambda: victim.poll() is not None, 3))

    def test_interrupt_survives_a_process_that_vanishes_between_the_check_and_the_signal(self):
        p = self.proc('import time\nprint(1, flush=True)\ntime.sleep(60)')
        self.ready(p)
        real = os.kill

        def gone(pid, sig):
            if pid == p.pid and sig == signal.SIGINT:
                raise ProcessLookupError()
            return real(pid, sig)
        os.kill = gone
        self.addCleanup(setattr, os, 'kill', real)
        p.interrupt(wait=0.1, grace=0.1)           # не кидає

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

    def test_log_files_are_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        old = os.umask(0o022)
        self.addCleanup(os.umask, old)
        log = agent_proc.RotatingLog(os.path.join(d, 'l.log'), cap=100)
        for _ in range(3):
            log.write(b'x' * 60)
        for path in (log.path, log.path + '.1'):
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600, path)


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

Блокування: `interrupt()` робить знімок `ps` (обмежений його тайм-аутом), а `stop()` може чекати до `grace` + очікування після SIGKILL + `ps`
+ коротку паузу між двома проходами зачистки. Обидва викликає робочий потік runner, а не потік обробника подій.
"""
import os
import signal
import subprocess
import threading
import time

ENV_PASS = ('HOME', 'USER', 'LOGNAME', 'SHELL', 'PATH', 'LANG', 'TMPDIR', 'LC_ALL')
PROXY_VARS = ('HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy', 'ALL_PROXY', 'all_proxy',
              'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS')       # проксі та кореневі сертифікати корпоративного TLS-проксі (не секрети)
LOG_CAP = 1024 * 1024
SWEEP_PAUSE_S = 0.3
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
                # 0o600: stderr `claude` може містити дані облікового запису
                with os.fdopen(os.open(self.path, os.O_APPEND | os.O_CREAT | os.O_WRONLY, 0o600), 'ab') as f:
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

    def reap(self, sig=signal.SIGTERM, keep=False):
        """Сигнал кожному запамʼятованому, чий pid досі живий із ТИМ САМИМ часом старту (свіжого знімка мертвого лідера не береться).
        Повертає список pid, яким сигнал пішов. `keep=True` лишає запамʼятоване для другого проходу (SIGKILL вцілілим).
        Коли `ps` не відповів (порожня таблиця), запамʼятоване не губиться."""
        with self._lock:
            seen = dict(self._seen)
            if not keep:
                self._seen = {}
        table = self._ps()
        if not table and seen:
            with self._lock:
                self._seen.update(seen)
            return []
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
        зупинка (SIGTERM групі, SIGKILL після `grace`). Сам знімок `ps` блокує на його тайм-аут; чекає й добиває окремий потік.
        Для вже завершеного процесу нічого не робить: його pid міг дістатись чужому процесові (іншому `claude`)."""
        if self.popen.poll() is not None:
            return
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
            self._sweep()

    def stop(self, grace=STOP_GRACE_S):
        """Закрити stdin, SIGTERM групі, SIGKILL після `grace`; потім прибрати фонових нащадків (SIGTERM, а вцілілим SIGKILL).
        Блокує до `grace` + очікування після SIGKILL + `ps` + пауза зачистки. Для вже завершеного процесу не шле нічого його pid-у
        (pid міг дістатись чужому процесові) і не робить нового знімка: нащадків і членів групи мертвого лідера гасить лише зачистка
        за знімками, зробленими, поки він жив."""
        if self.popen.poll() is None:
            try:
                self.reaper.remember(self.pid)             # останній знімок — поки `claude` ще живий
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
        self._sweep()
        # Закриття НЕ блокує: фоновий нащадок, що тримає кінець труби, лишив би `close()` чекати на замок читача, поки сам не завершиться.
        for stream in (self.popen.stdout, self.popen.stderr):
            threading.Thread(target=_close, args=(stream,), name='agent-pipe-close', daemon=True).start()

    def _sweep(self):
        """Два проходи за запамʼятованими (pid, lstart): SIGTERM, коротка пауза, SIGKILL тим, хто вцілів (ігнорує SIGTERM й тримає трубу)."""
        if self.reaper.reap(signal.SIGTERM, keep=True):
            time.sleep(SWEEP_PAUSE_S)
        self.reaper.reap(signal.SIGKILL)

    def _killpg(self, sig):
        if self.popen.poll() is not None:                  # лідер уже пожатий: pid/pgid міг дістатись чужій групі
            return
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

Expected: `Ran 22 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

Each guard (the env whitelist, the pid+lstart match, SIGKILL after the grace, reaping, the non-blocking close, rotation, SIGINT to the process and not the group, the escalation) must be killed.

Rows (24): `env-leak-anthropic`, `env-path-not-deduped`, `stop-no-sigkill`, `reaper-ignores-lstart`, `stop-skips-reap`, `stop-skips-remember`, `close-blocking`, `stop-closes-stdin-inline`, `log-never-rotates`, `interrupt-hits-the-group`, `interrupt-no-escalation`, `interrupt-no-cleanup`, `proc-descendants-flat`, `env-keeps-empty-values`, `interrupt-no-gone-guard`, `interrupt-no-poll-guard`, `stop-no-poll-guard`, `killpg-no-poll-guard`, `sweep-no-sigkill-pass`, `sweep-term-forgets-the-set`, `reap-loses-set-on-failed-ps`, `reap-keep-ignored`, `log-not-private`, `env-ca-and-all-proxy-dropped`.

One call per block below (at most ten rows each, in the foreground, never two at once).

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
  interrupt-hits-the-group
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" interrupt-no-escalation \
  interrupt-no-cleanup \
  proc-descendants-flat \
  env-keeps-empty-values \
  interrupt-no-gone-guard \
  interrupt-no-poll-guard \
  stop-no-poll-guard \
  killpg-no-poll-guard \
  sweep-no-sigkill-pass \
  sweep-term-forgets-the-set
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" reap-loses-set-on-failed-ps \
  reap-keep-ignored \
  log-not-private \
  env-ca-and-all-proxy-dropped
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


`Stream` starts `claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages …` through the process layer. It owns the command (`build_flags`: mode is one of `manual|acceptEdits|plan|auto`, never a bypass; model/effort/session values must match a strict pattern so a value can never become a flag; hooks off through `--settings`; MCP config is NOT strict so the designer's own servers stay), the MCP config file (0600), the user line (a text or a list of `text` and base64 `image` blocks; nothing else), MAX_IMAGE_B64 = 7 000 000 characters per image and MAX_IMAGES = 20 per line (the spec gives no numbers: listed for the spec pass; the length is checked BEFORE any parsing and the characters by a regular expression, never by decoding, which would double the memory); and a reader thread that frames stdout lines (bounded line length, malformed and oversized lines counted and skipped). `start()` is separate from the constructor so the owner can record the stream before the first line can arrive. The exit watcher gives the reader `EXIT_DRAIN_S` to read the tail, so a descendant holding the pipe cannot hold back the exit, and calls `on_exit(info)` exactly once with `code`, `signal`, `saw_init`, `saw_result`, `stopping`, counters. **Built-code details (review rounds 6257f8e3, 67843210).** The reader never dies on a line: `_dispatch` counts `ValueError`/`RecursionError`/`MemoryError` as a malformed line and `_read` wraps every handler call, so a handler exception is counted in `handler_errors` (part of the exit info) and the reader goes on. Contract: no `on_line` call starts after `on_exit` has been called; the exit waits for a reader that is still inside `on_line`, at most `EXIT_BUSY_MAX_S` = 30 s (a parse step counts as busy), and later lines are dropped and counted as `late`. The user line is pure ASCII (`json.dumps(..., ensure_ascii=True)`, so lone surrogates and U+2028/U+2029 become valid escapes); `cap_prompt` drops lone surrogates and `\0` before capping; the whole line is capped by `MAX_LINE_BYTES` = 30 000 000 (text counts six per character, base64 as is; the ~60 byte envelope is outside the cap) and raises `too-large`; a message with no text and no images raises `empty`; an image's base64 length must be a multiple of four. `build_flags` and `mcp_config` raise `ValueError('bad-config')` for a `mcp_config` path that is not a string, not absolute or starts with `-`, and for a server without a string `command`, an `args` that is not a list of strings or an env entry without string `name`/`value`. `write_private_json` writes a unique temp file (`O_EXCL|O_NOFOLLOW`, 0600, `fchmod`, `fsync`) and `os.replace`s it, so a pre-existing 0644 file or symlink is replaced, never written through; the directory is tightened to 0700; the temp file is removed on any error and the descriptor is closed when `fchmod` fails. `--system-prompt-snapshot` (on by default in `claude` 2.1.336) records the system prompt with `--append-system-prompt` on the first request and reuses it on every resume: the flag is NOT emitted (an older CLI would reject it) and the append text is fixed for the life of a conversation; anything that changes between turns goes into the user line (comment at `build_flags`). The post-gate round (94b7aa62) made the exit-drain guard deterministic: the test gates the reader until the process is reaped, so `stream-exit-before-the-tail` is killed every time.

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

    def test_a_control_character_and_a_lone_surrogate_never_reach_the_flag(self):
        out = st.cap_prompt('x\0y\ud800')
        self.assertNotIn('\0', out)
        out.encode('utf-8')                                    # без самотнього сурогата
        self.assertEqual(out, 'xy?')
        big = ('ж\0' * 20000) + '\ud800'
        capped = st.cap_prompt(big)
        self.assertNotIn('\0', capped)
        self.assertLessEqual(len(capped.encode('utf-8')), st.APPEND_PROMPT_MAX)

    def test_the_mcp_config_path_must_be_an_absolute_string_that_is_not_a_flag(self):
        for bad in ('-x', '--print', 'rel/cfg.json', 'cfg.json', '', None, 5, ['/a']):
            with self.assertRaises(ValueError, msg=bad):
                self.flags(mcp_config=bad)

    def test_the_mcp_config_refuses_malformed_servers(self):
        perm = {'command': 'python3'}
        for bad in ({'name': 'a'}, {'name': 'a', 'command': 5}, {'name': 'a', 'command': ''}, {'name': 'a', 'command': 'c', 'args': 'x'},
                    {'name': 'a', 'command': 'c', 'args': ['x', 5]}, {'name': 'a', 'command': 'c', 'env': {'A': '1'}},
                    {'name': 'a', 'command': 'c', 'env': [{'name': 'A'}]}, {'name': 'a', 'command': 'c', 'env': [{'name': 'A', 'value': 1}]},
                    {'name': 'a', 'command': 'c', 'env': [{'name': 5, 'value': '1'}]}, {'name': 'a', 'command': 'c', 'env': ['A=1']},
                    {'command': 'c'}):
            with self.assertRaises(ValueError, msg=bad):
                st.mcp_config([bad], perm)
        with self.assertRaises(ValueError):
            st.mcp_config([], {'command': 5})
        with self.assertRaises(ValueError):
            st.mcp_config([], {})
        for bad_perm in (None, 5, {'command': 'c', 'env': {'A': 1}}, {'command': 'c', 'env': {5: 'a'}}, {'command': 'c', 'args': 'x'}):
            with self.assertRaises(ValueError, msg=bad_perm):
                st.mcp_config([], bad_perm)

    def test_an_existing_file_is_replaced_and_ends_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'c.json')
        open(p, 'w').write('old')
        os.chmod(p, 0o644)
        st.write_private_json(p, {'a': 3})
        self.assertEqual((oct(os.stat(p).st_mode & 0o777), json.load(open(p))), ('0o600', {'a': 3}))
        self.assertEqual(os.listdir(d), ['c.json'])

    def test_a_symlink_at_the_path_is_replaced_and_its_target_untouched(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        target = os.path.join(d, 'target.txt')
        open(target, 'w').write('keep')
        p = os.path.join(d, 'c.json')
        os.symlink(target, p)
        st.write_private_json(p, {'a': 4})
        self.assertFalse(os.path.islink(p))
        self.assertEqual((open(target).read(), json.load(open(p))), ('keep', {'a': 4}))

    def test_the_directory_ends_private(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        sub = os.path.join(d, 'sub')
        os.mkdir(sub, 0o755)
        os.chmod(sub, 0o755)
        st.write_private_json(os.path.join(sub, 'c.json'), {})
        self.assertEqual(oct(os.stat(sub).st_mode & 0o777), '0o700')

    def test_a_failed_fchmod_leaks_no_descriptor_and_no_temp_file(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'c.json')
        fds = []
        real_open, real_fchmod = os.open, os.fchmod

        def spy(*a, **k):
            fd = real_open(*a, **k)
            fds.append(fd)
            return fd

        def boom(fd, mode):
            raise OSError('boom')
        os.open, os.fchmod = spy, boom
        try:
            with self.assertRaises(OSError):
                st.write_private_json(p, {'a': 1})
        finally:
            os.open, os.fchmod = real_open, real_fchmod
        self.assertEqual(len(fds), 1)
        with self.assertRaises(OSError):
            os.fstat(fds[0])                                   # descriptor закрито
        self.assertEqual(os.listdir(d), [])

    def test_a_failed_write_leaves_no_temp_file_and_the_old_content(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        p = os.path.join(d, 'c.json')
        st.write_private_json(p, {'a': 1})
        with self.assertRaises(TypeError):
            st.write_private_json(p, {'a': object()})
        self.assertEqual((os.listdir(d), json.load(open(p))), (['c.json'], {'a': 1}))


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
            with self.assertRaises(ValueError, msg=bad) as c:
                st.user_line(bad)
            self.assertEqual(str(c.exception), 'bad-content', bad)

    def test_image_size_and_count_are_capped_before_any_decoding(self):
        img = lambda data: {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}}  # noqa: E731
        ok = img('A' * st.MAX_IMAGE_B64)
        self.assertEqual(len(json.loads(st.user_line([ok]))['message']['content']), 1)
        for bad in (img('A' * (st.MAX_IMAGE_B64 + 4)), img('AAAA=A'), img('AA AA'), img('====')):
            with self.assertRaises(ValueError, msg=bad['source']['data'][:12]):
                st.user_line([bad])
        many = [img(PNG)] * st.MAX_IMAGES
        self.assertEqual(len(json.loads(st.user_line(many))['message']['content']), st.MAX_IMAGES)
        with self.assertRaises(ValueError):
            st.user_line(many + [img(PNG)])
        self.assertEqual(len(json.loads(st.user_line(many + [{'type': 'text', 'text': 'a'}]))['message']['content']), st.MAX_IMAGES + 1)

    def test_base64_length_must_be_a_multiple_of_four(self):
        img = lambda data: [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': data}}]  # noqa: E731
        self.assertEqual(len(json.loads(st.user_line(img('AAAA')))['message']['content']), 1)
        for bad in ('A', 'AAA', 'AAAAA', 'AAAAAAA', 'iVBORw0KGgo'):     # знаки допустимі, довжина не кратна 4
            with self.assertRaises(ValueError, msg=bad):
                st.user_line(img(bad))

    def test_the_line_is_pure_ascii_whatever_the_text(self):
        for text in ('a\ud800b', 'a\u2028b\u2029c\u0085d', 'жук', 'x\0y'):
            line = st.user_line(text)
            self.assertTrue(line.isascii(), repr(text))
            self.assertNotIn('\n', line)
            self.assertEqual(json.loads(line)['message']['content'], text)
        line = st.user_line([{'type': 'text', 'text': 'a\ud800\u2028'}])
        self.assertTrue(line.isascii())
        line.encode('utf-8')

    def test_the_whole_line_is_capped(self):
        a = 'A' * st.MAX_IMAGE_B64
        img = {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': a}}
        self.assertLessEqual(4 * st.MAX_IMAGE_B64, st.MAX_LINE_BYTES)
        self.assertGreater(5 * st.MAX_IMAGE_B64, st.MAX_LINE_BYTES)
        self.assertEqual(len(json.loads(st.user_line([img] * 4))['message']['content']), 4)
        with self.assertRaises(ValueError) as c:
            st.user_line([img] * 5)
        self.assertEqual(str(c.exception), 'too-large')
        with self.assertRaises(ValueError) as c:
            st.user_line('x' * (st.MAX_LINE_BYTES + 1))
        self.assertEqual(str(c.exception), 'too-large')
        with self.assertRaises(ValueError) as c:
            st.user_line([img] * 4 + [{'type': 'text', 'text': 'y' * (st.MAX_LINE_BYTES - 4 * st.MAX_IMAGE_B64 + 1)}])
        self.assertEqual(str(c.exception), 'too-large')

    def test_the_cap_counts_the_escaped_size_of_text(self):
        for text in ('ж' * 6_000_000, '\ud800' * 6_000_000):            # кожен знак стає шестизнаковою послідовністю `\\uXXXX`
            with self.assertRaises(ValueError, msg=text[:1]) as c:
                st.user_line(text)
            self.assertEqual(str(c.exception), 'too-large')
        with self.assertRaises(ValueError) as c:
            st.user_line([{'type': 'text', 'text': 'ж' * 6_000_000}])
        self.assertEqual(str(c.exception), 'too-large')
        edge = st.user_line('a' * (st.MAX_LINE_BYTES // 6))
        self.assertLessEqual(len(edge), st.MAX_LINE_BYTES)
        with self.assertRaises(ValueError):
            st.user_line('a' * (st.MAX_LINE_BYTES // 6 + 1))
        worst = st.user_line('ж' * (st.MAX_LINE_BYTES // 6))
        self.assertLessEqual(len(worst), st.MAX_LINE_BYTES + 100)       # межа — на вміст; обгортка `{"type":"user",…}` додає кілька десятків байтів

    def test_a_message_with_no_text_and_no_image_is_empty(self):
        for bad in ('', [{'type': 'text', 'text': ''}], [{'type': 'text', 'text': ''}, {'type': 'text', 'text': ''}]):
            with self.assertRaises(ValueError, msg=bad) as c:
                st.user_line(bad)
            self.assertEqual(str(c.exception), 'empty')
        only_image = [{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': PNG}}]
        self.assertEqual(len(json.loads(st.user_line(only_image))['message']['content']), 1)
        self.assertEqual(len(json.loads(st.user_line(only_image + [{'type': 'text', 'text': ''}]))['message']['content']), 2)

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
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"b"}\\n\')', on_line=on_line)
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((seen, s.malformed, s.handler_errors), (['a', 'b'], 0, 1))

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

    def test_the_exit_waits_for_the_reader_to_drain_the_tail_of_a_process_that_already_exited(self):
        """Дітвора вийшла, а читача тримає затвор: без очікування вичитки `_exited` ставиться раніше, ніж читач бодай торкнувся хвоста."""
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 5.0
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        gate, waited = threading.Event(), threading.Event()

        class GatedOut:
            def __init__(self, real):
                self.real = real

            def readline(self, *a):
                gate.wait(10)
                return self.real.readline(*a)

            def __getattr__(self, name):
                return getattr(self.real, name)

        class SpyDrained(threading.Event):
            def wait(self, timeout=None):
                waited.set()                                # спостерігач виходу дійшов до очікування вичитки
                return super().wait(timeout)

        s = st.Stream([sys.executable, '-B', '-c', 'import sys\nsys.stdout.write(\'{"type":"result"}\\n\')'], {'PATH': os.environ['PATH']}, self.d,
                      os.path.join(self.d, 'k.log'), self.lines.append, lambda info: (self.lines_at_exit.append(len(self.lines)), self.exits.append(info)), name='t')
        self.addCleanup(self._kill, s)
        self.addCleanup(gate.set)
        s.proc.popen.stdout = GatedOut(s.proc.popen.stdout)
        s._drained = SpyDrained()
        s.start()
        self.assertTrue(wait_for(lambda: s.proc.popen.poll() is not None, 10), 'процес вийшов, хвіст ще в трубі')
        self.assertTrue(wait_for(lambda: waited.is_set() or s._exited, 10), 'спостерігач виходу дійшов до рішення')
        gate.set()
        self.assertTrue(wait_for(lambda: self.exits, 10))
        self.assertEqual((self.lines, self.lines_at_exit, s.late, self.exits[0]['late']), ([{'type': 'result'}], [1], 0, 0))

    def test_the_exit_waits_for_a_reader_that_is_still_busy_with_the_last_line(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.05
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        entered, release = threading.Event(), threading.Event()

        def slow(o):                                           # читач ще обробляє рядок, а процес уже вийшов і пільга вичитки сплила
            entered.set()
            release.wait(8)
            self.lines.append(o)
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')', on_line=slow)
        self.assertTrue(entered.wait(8))
        time.sleep(0.4)
        self.assertEqual(self.exits, [], 'вихід не сповіщено, поки обробник рядка ще працює')
        release.set()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((self.lines_at_exit, len(self.lines)), ([1], 1))

    def test_a_handler_that_never_returns_holds_the_exit_only_for_the_bound(self):
        old = (st.EXIT_DRAIN_S, st.EXIT_BUSY_MAX_S)
        st.EXIT_DRAIN_S, st.EXIT_BUSY_MAX_S = 0.05, 0.3
        self.addCleanup(lambda: setattr(st, 'EXIT_DRAIN_S', old[0]) or setattr(st, 'EXIT_BUSY_MAX_S', old[1]))
        release = threading.Event()
        self.addCleanup(release.set)
        self.stream('import sys\nsys.stdout.write(\'{"type":"result"}\\n\')', on_line=lambda o: release.wait(30))
        self.assertTrue(wait_for(lambda: self.exits, 5), 'обробник завис, а вихід усе одно сповіщено після межі')

    def test_the_tail_behind_a_slow_line_is_still_delivered_before_the_exit(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.05
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        entered, release = threading.Event(), threading.Event()

        def on_line(o):
            if o['type'] == 'a':
                entered.set()
                release.wait(8)
            self.lines.append(o)
        self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"result"}\\n\')', on_line=on_line)
        self.assertTrue(entered.wait(8))
        time.sleep(0.3)
        release.set()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], self.lines_at_exit), (['a', 'result'], [2]))

    def test_a_line_still_being_parsed_when_the_drain_expires_is_delivered(self):
        old = st.EXIT_DRAIN_S
        st.EXIT_DRAIN_S = 0.05
        self.addCleanup(setattr, st, 'EXIT_DRAIN_S', old)
        entered, release = threading.Event(), threading.Event()
        real = st.json.loads

        def slow(line, *a, **k):
            if b'"slow"' in line:
                entered.set()
                release.wait(8)
            return real(line, *a, **k)
        st.json.loads = slow
        self.addCleanup(setattr, st.json, 'loads', real)
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"slow"}\\n\')')
        self.assertTrue(entered.wait(8))
        time.sleep(0.4)
        self.assertEqual(self.exits, [], 'розбір рядка ще триває: вихід не сповіщено')
        release.set()
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.late, self.lines_at_exit), (['slow'], 0, [1]))

    def test_no_line_is_delivered_after_the_exit(self):
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        s._dispatch(b'{"type":"late"}\n')
        self.assertEqual(([o['type'] for o in self.lines], s.late), (['a'], 1))
        self.assertEqual(self.exits[0]['late'], 0)

    def test_a_late_init_line_changes_nothing(self):
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        s._dispatch(b'{"type":"system","subtype":"init","session_id":"late-id"}\n')
        s._dispatch(b'{"type":"result"}\n')
        self.assertEqual((s.saw_init, s.saw_result, s.session_id, s.late), (False, False, None, 2))

    def test_deep_nesting_is_one_malformed_line_and_the_reader_goes_on(self):
        s = self.stream('import sys\nsys.stdout.write("[" * 200000 + "\\n" + \'{"type":"good"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.malformed), (['good'], 1))
        self.assertEqual(self.exits[0]['malformed'], 1)

    def test_dispatch_itself_survives_a_recursion_error(self):
        s = self.stream('import time\ntime.sleep(60)')
        s._dispatch(b'[' * 200000 + b'\n')
        self.assertEqual(s.malformed, 1)

    def test_an_unexpected_error_in_one_line_does_not_stop_the_reader(self):
        real = st.json.loads

        def boom(line, *a, **k):
            if b'"boom"' in line:
                raise KeyError('boom')
            return real(line, *a, **k)
        st.json.loads = boom
        self.addCleanup(setattr, st.json, 'loads', real)
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"boom"}\\n{"type":"good"}\\n\')')
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual(([o['type'] for o in self.lines], s.malformed), (['good'], 1))

    def test_handler_errors_are_counted(self):
        def on_line(o):
            raise RuntimeError('boom')
        s = self.stream('import sys\nsys.stdout.write(\'{"type":"a"}\\n{"type":"b"}\\n\')', on_line=on_line)
        self.assertTrue(wait_for(lambda: self.exits))
        self.assertEqual((s.handler_errors, self.exits[0]['handler_errors']), (2, 2))

    def test_an_exit_handler_error_is_counted(self):
        def on_exit(info):
            raise RuntimeError('boom')
        s = st.Stream([sys.executable, '-B', '-c', 'pass'], {'PATH': os.environ['PATH']}, self.d, os.path.join(self.d, 'k.log'), self.lines.append, on_exit, name='t')
        self.addCleanup(self._kill, s)
        s.start()
        self.assertTrue(wait_for(lambda: s.handler_errors == 1))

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
import time

import agent_proc

MAX_LINE = 16 * 1024 * 1024        # один рядок stdout (інструмент може повернути великий результат)
APPEND_PROMPT_MAX = 24000          # байтів у `--append-system-prompt`: нижче за найтісніший ліміт ОС (Windows — 32 767 знаків на всю команду)
EXIT_BUSY_MAX_S = 30.0             # скільки найдовше чекаємо вихід, поки читач ще всередині `on_line`
MAX_LINE_BYTES = 30_000_000        # весь рядок користувача: сума довжин тексту й base64 усіх зображень (до будь-якого json.dumps)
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
    text = text.replace('\0', '').encode('utf-8', 'replace').decode('utf-8')     # без NUL (argv) і самотніх сурогатів
    raw = text.encode('utf-8')
    if len(raw) <= limit:
        return text
    mark = '\n[…]'
    cut = raw[:limit - len(mark.encode('utf-8'))].decode('utf-8', 'ignore')
    return cut + mark


def build_flags(*, mode, mcp_config, model=None, effort=None, resume=None, hooks_off=True, append_prompt=None):
    """Прапори `claude` після імені програми. Режим, модель і рівень міркування — прапори КОЖНОГО запуску (спека A2): чат не покладається
    на режим CLI за замовчуванням. Значення перевіряються: рядок, що починається з `-`, не став би прапором."""
    # `--system-prompt-snapshot` (типово ввімкнений у claude 2.1.336) запамʼятовує системний промпт разом з `--append-system-prompt` на першому запиті
    # розмови й повторює його при кожному наступному запиті й `--resume`, хоч би наступний запуск передав інший текст: доданий текст фіксований
    # на розмову. Прапор не передаємо (старіший CLI відхилив би невідому опцію).
    if mode not in MODES:
        raise ValueError('bad-mode')
    if not (isinstance(mcp_config, str) and os.path.isabs(mcp_config) and not mcp_config.startswith('-')):
        raise ValueError('bad-config')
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


def _strs(v):
    return isinstance(v, list) and all(isinstance(x, str) for x in v)


def _server(command, args, env):
    if not (isinstance(command, str) and command):
        raise ValueError('bad-config')
    if args is not None and not _strs(args):
        raise ValueError('bad-config')
    return {'command': command, 'args': list(args or []), 'env': env}


def mcp_config(servers, perm):
    """Вміст `--mcp-config`: сервери Deai (`[{name, command, args, env:[{name, value}]}]`) і міст дозволів `perm = {command, args, env:{…}}`.
    Не `--strict-mcp-config`: власні сервери дизайнера вантажаться, як у терміналі. Хибна форма запису — `ValueError('bad-config')`."""
    out = {}
    for s in servers or ():
        if not (isinstance(s, dict) and isinstance(s.get('name'), str) and s['name']):
            raise ValueError('bad-config')
        env = s.get('env') or []
        if not (isinstance(env, list) and all(isinstance(e, dict) and isinstance(e.get('name'), str) and isinstance(e.get('value'), str) for e in env)):
            raise ValueError('bad-config')
        out[s['name']] = _server(s.get('command'), s.get('args'), {e['name']: e['value'] for e in env})
    if not isinstance(perm, dict):
        raise ValueError('bad-config')
    penv = perm.get('env') or {}
    if not (isinstance(penv, dict) and all(isinstance(k, str) and isinstance(v, str) for k, v in penv.items())):
        raise ValueError('bad-config')
    out[PERM_SERVER] = _server(perm.get('command'), perm.get('args'), dict(penv))
    return {'mcpServers': out}


def write_private_json(path, doc):
    """Файл конфігу лише для власника (у ньому секрет мосту): пишеться в унікальний тимчасовий файл (0600, O_EXCL, без переходу за посиланням)
    у тій самій теці й підміняє `path` атомарно; наявний файл чи символічне посилання на місці `path` замінюються, а не відкриваються.
    Тека — приватна тека запусків викликача: її права звужуються до 0700."""
    d = os.path.dirname(path)
    os.makedirs(d, mode=0o700, exist_ok=True)
    os.chmod(d, 0o700)
    tmp = os.path.join(d, '.%s.%d.%s.tmp' % (os.path.basename(path), os.getpid(), os.urandom(4).hex()))
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    try:
        try:
            os.fchmod(fd, 0o600)
            f = os.fdopen(fd, 'w', encoding='utf-8')
        except BaseException:
            os.close(fd)                              # fdopen ще не став власником дескриптора
            raise
        with f:
            json.dump(doc, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def user_line(content):
    """Рядок stdin (без кінцевого `\\n`): `content` — текст або список блоків `{"type":"text"}` / `{"type":"image","source":{base64…}}`.
    Інші блоки й чужі типи зображень — `ValueError('bad-content')`: у процес іде тільки те, що задокументовано."""
    if isinstance(content, str):
        blocks, size = content, 6 * len(content)
        if size == 0:
            raise ValueError('empty')
    else:
        blocks, images, size, text_len = [], 0, 0, 0
        for b in content if isinstance(content, list) else ():
            if isinstance(b, dict) and b.get('type') == 'text' and isinstance(b.get('text'), str):
                blocks.append({'type': 'text', 'text': b['text']})
                size += 6 * len(b['text'])                 # найгірший випадок екранування в ASCII: `\\uXXXX`
                text_len += len(b['text'])
            elif isinstance(b, dict) and b.get('type') == 'image' and _image_ok(b.get('source')):
                images += 1
                if images > MAX_IMAGES:
                    raise ValueError('bad-content')
                size += len(b['source']['data'])
                blocks.append({'type': 'image', 'source': {'type': 'base64', 'media_type': b['source']['media_type'], 'data': b['source']['data']}})
            else:
                raise ValueError('bad-content')
        if not blocks:
            raise ValueError('bad-content')
        if text_len == 0 and images == 0:
            raise ValueError('empty')
    if size > MAX_LINE_BYTES:
        raise ValueError('too-large')                 # верхня межа розміру ASCII-рядка (текст — по 6 за знак), до json.dumps: задовгий рядок не збираємо
    # ASCII-рядок: самотній сурогат, U+2028/U+2029/U+0085 стають коректними екранованими послідовностями; у stdin йдуть лише ASCII-байти
    return json.dumps({'type': 'user', 'message': {'role': 'user', 'content': blocks}}, ensure_ascii=True)


def _image_ok(src):
    if not (isinstance(src, dict) and src.get('type') == 'base64' and src.get('media_type') in IMAGE_TYPES and isinstance(src.get('data'), str)):
        return False
    data = src['data']
    # довжину перевіряємо ДО будь-якого розбору, а розбір — регулярним виразом, не декодуванням: декодування подвоїло б памʼять
    return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None


class Stream:
    """Процес + читач stdout + писар stdin. `on_line(obj)` кличеться з потоку читача для кожного розібраного JSON-обʼєкта; `on_exit(info)` — один
    раз, коли процес завершився (після того, як читач устиг вичитати хвіст, але не довше `EXIT_DRAIN_S`: нащадок може тримати кінець труби;
    поки читач усередині `on_line`, чекаємо далі, не довше `EXIT_BUSY_MAX_S`).

    Контракт: жоден виклик `on_line` не починається після того, як викликано `on_exit`; рядки, що надійшли пізніше, відкидаються й
    рахуються в `late`. Винятки обробників не валять читача, їх лічить `handler_errors`; виняток з `on_exit` лічиться вже після того, як
    інформацію про вихід зібрано, тож у цій інформації його немає."""

    def __init__(self, argv, env, cwd, log_path, on_line, on_exit, name='agent', interrupt_wait=agent_proc.INTERRUPT_WAIT_S,
                 grace=agent_proc.STOP_GRACE_S):
        self._on_line, self._on_exit = on_line, on_exit
        self._interrupt_wait, self._grace = interrupt_wait, grace
        self.session_id = None
        self.saw_init = False
        self.saw_result = False
        self.malformed = 0
        self.oversized = 0
        self.late = 0                               # рядки, що надійшли після сповіщення про вихід (відкинуті)
        self.handler_errors = 0                     # винятки з `on_line` / `on_exit`
        self._glock = threading.Lock()
        self._busy = False                          # читач усередині `on_line`
        self._exited = False                        # `on_exit` уже ось-ось буде викликано: нові рядки не віддаємо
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
                with self._glock:
                    self._busy = True                # розбір і обробка рядка: вихід чекає, поки читач їх закінчить
                try:
                    if len(line) > MAX_LINE:         # рядок задовгий: вичитуємо до кінця й пропускаємо
                        self.oversized += 1
                        while line and not line.endswith(b'\n'):
                            line = stream.readline(MAX_LINE)
                        continue
                    try:
                        self._dispatch(line)
                    except Exception:  # noqa: BLE001 — один дивний рядок не зупиняє читача
                        self.malformed += 1
                finally:
                    self._busy = False
        except (OSError, ValueError):
            pass
        finally:
            self._drained.set()
            agent_proc._close(stream)               # читач — власник stdout: закриває, коли вичитав (EOF) чи впав

    def _dispatch(self, line):
        try:
            obj = json.loads(line)
        except (ValueError, RecursionError, MemoryError):
            self.malformed += 1                       # не JSON (чи вкладеність/розмір, яких розбір не витримав) (шум у stdout): рахуємо, не падаємо
            return
        if not isinstance(obj, dict):
            self.malformed += 1
            return
        with self._glock:
            if self._exited:
                self.late += 1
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
            self.handler_errors += 1

    def _watch(self):
        """Процес завершився — навіть коли фоновий нащадок тримає його stdout (тоді читач EOF не побачив би ніколи)."""
        rc = self.proc.popen.wait()
        threading.Thread(target=agent_proc._close, args=(self.proc.popen.stdin,), name='agent-stdin-close', daemon=True).start()
        deadline = time.monotonic() + EXIT_BUSY_MAX_S
        while True:                                   # читач ще всередині `on_line`: його рядок (і хвіст за ним) віддаємо раніше за вихід
            self._drained.wait(EXIT_DRAIN_S)
            with self._glock:
                if not self._busy or time.monotonic() >= deadline:
                    self._exited = True
                    break
        info = {'code': rc, 'signal': -rc if rc < 0 else None, 'saw_init': self.saw_init, 'saw_result': self.saw_result,
                'stopping': self.stopping, 'malformed': self.malformed, 'oversized': self.oversized, 'late': self.late,
                'handler_errors': self.handler_errors}
        try:
            self._on_exit(info)
        except Exception:  # noqa: BLE001
            self.handler_errors += 1
```

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_stream 2>&1 | tail -6
```

Expected: `Ran 48 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

Each flag guard, the value checks, the prompt cap, the config privacy, the image check and the reader bounds must be killed.

Rows (55): `stream-bypass-offered`, `stream-value-unchecked`, `stream-resume-unchecked`, `stream-hooks-flag-dropped`, `stream-prompt-uncapped`, `stream-cap-counts-characters`, `stream-config-not-private`, `stream-strict-mcp`, `stream-image-unchecked`, `stream-other-blocks-pass`, `stream-extra-fields-kept`, `stream-noise-not-counted`, `stream-line-cap-off`, `stream-exit-before-the-tail`, `stream-exit-held-by-a-descendant`, `stream-own-stop-looks-like-a-crash`, `stream-session-id-lost`, `stream-image-size-uncapped`, `stream-image-charset-unchecked`, `stream-image-count-uncapped`, `stream-handler-exception-kills-the-reader`, `stream-send-after-stop-writes`, `stream-interrupt-not-marked`, `stream-image-length-not-multiple-of-four`, `stream-dispatch-recursion-uncaught`, `stream-reader-wrapper-off`, `stream-line-not-ascii`, `stream-prompt-nul-kept`, `stream-prompt-surrogate-raises`, `stream-config-tmp-is-the-path`, `stream-dir-not-chmod`, `stream-config-temp-leaked`, `stream-mcp-path-unchecked`, `stream-line-too-large-unchecked`, `stream-empty-list-message-allowed`, `stream-empty-string-allowed`, `stream-size-ignores-images`, `stream-size-ignores-text`, `stream-mcp-command-unchecked`, `stream-mcp-args-unchecked`, `stream-mcp-env-unchecked`, `stream-mcp-name-unchecked`, `stream-mcp-perm-type-unchecked`, `stream-mcp-perm-env-unchecked`, `stream-exit-ignores-busy-reader`, `stream-busy-wait-unbounded`, `stream-line-after-exit-delivered`, `stream-size-text-counted-unescaped`, `stream-size-string-counted-unescaped`, `stream-parse-not-busy`, `stream-fd-leaked-on-failed-fchmod`, `stream-line-handler-errors-uncounted`, `stream-exit-handler-errors-uncounted`, `fix-mode-sets-drift-stream`, `fix-stream-late-init-mutates`.

One call per block below (at most ten rows each, in the foreground, never two at once).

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
  stream-other-blocks-pass
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" stream-extra-fields-kept \
  stream-noise-not-counted \
  stream-line-cap-off \
  stream-exit-before-the-tail \
  stream-exit-held-by-a-descendant \
  stream-own-stop-looks-like-a-crash \
  stream-session-id-lost \
  stream-image-size-uncapped \
  stream-image-charset-unchecked \
  stream-image-count-uncapped
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" stream-handler-exception-kills-the-reader \
  stream-send-after-stop-writes \
  stream-interrupt-not-marked \
  stream-image-length-not-multiple-of-four \
  stream-dispatch-recursion-uncaught \
  stream-reader-wrapper-off \
  stream-line-not-ascii \
  stream-prompt-nul-kept \
  stream-prompt-surrogate-raises \
  stream-config-tmp-is-the-path
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" stream-dir-not-chmod \
  stream-config-temp-leaked \
  stream-mcp-path-unchecked \
  stream-line-too-large-unchecked \
  stream-empty-list-message-allowed \
  stream-empty-string-allowed \
  stream-size-ignores-images \
  stream-size-ignores-text \
  stream-mcp-command-unchecked \
  stream-mcp-args-unchecked
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" stream-mcp-env-unchecked \
  stream-mcp-name-unchecked \
  stream-mcp-perm-type-unchecked \
  stream-mcp-perm-env-unchecked \
  stream-exit-ignores-busy-reader \
  stream-busy-wait-unbounded \
  stream-line-after-exit-delivered \
  stream-size-text-counted-unescaped \
  stream-size-string-counted-unescaped \
  stream-parse-not-busy
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" stream-fd-leaked-on-failed-fchmod \
  stream-line-handler-errors-uncounted \
  stream-exit-handler-errors-uncounted \
  fix-mode-sets-drift-stream \
  fix-stream-late-init-mutates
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


A stdlib script that behaves like `claude -p` in stream-json mode, driven by a scenario file: it prints the shapes recorded in the 11.12 spike (`system/init` with every turn, `stream_event` deltas only when `--include-partial-messages` is present, `assistant` tool_use, `user` tool_result, `result`), answers `--version` and `auth status`, aborts a turn on SIGINT with `error_during_execution` / `aborted_streaming` and exits 0, prints `No conversation found` and exits 1 for a resume of an unknown session, can ignore SIGINT/SIGTERM, and, for a `tool` op with `permission`, starts the REAL `bin/deai-permission-mcp.py` from the `--mcp-config` it was given and calls `approve` like `claude` would (so the bridge is tested end to end). It records argv, env, `PATH`, its own pid, cwd, user lines, SIGTERM and bridge answers to a log. Scenario switches: `int_delay` (seconds the process needs to leave after SIGINT), `denials` (the `result` carries a refused call with private input, to prove it is stripped), and every `result` carries `modelUsage.<model>.contextWindow`. `scenarios.py` holds the scenario table and the helpers (`write_scenario`, `seam_argv` for `DEAI_AGENT_CLAUDE_CMD`, `install` for a PATH wrapper). The fixtures are already scrubbed: `<TASK>` instead of a path, a fixed UUID, no real account data (a test pins this). **Built-code details (review rounds f26d1bcc, 52b6d7c3, 785913fc).** The fake installs its SIGINT/SIGTERM handlers first and then logs `ready` as the first log row (tests wait for it with a bounded poll, never a sleep); a lifetime cap of 120 s (`cap_s`, exit 97) and an orphan check (parent changed: exit 96) keep a forgotten fake from living on; `bgshell` sleeps 60 s. It refuses to run without `-p`, `--input-format stream-json`, `--output-format stream-json` and `--verbose`, with a `--permission-mode` outside `manual|acceptEdits|plan|auto|default`, or (when a tool op needs the bridge) without `--permission-prompt-tool mcp__deai_perm__approve`: exit 1 with a stderr message. Blank stdin lines are skipped; a line that is not a user message is logged `bad-input` and exits 1 (assumed behaviour of the real CLI: on the hand checklist). The shapes follow the spike: every `result` carries `api_error_status`, `duration_ms`, `num_turns`; an aborted turn emits the interrupted user line and a `result` with `result: null`; `thinking` also emits an `assistant` line with a thinking block and a fixed signature; with `--include-partial-messages` the full envelope is emitted (`message_start`, per block `content_block_start`, deltas, `content_block_stop`, `message_delta`, `message_stop`, each with `uuid` and `session_id`); `modelUsage` is keyed by the model string of `init`. The scenario flag `noise` (default off, so other tests keep exact lines) replays the real noise lines: `hook_started`/`hook_response` (only when hooks are not disabled), `ui_log`, `status`, `thinking_tokens`, `rate_limit_event`, `task_summary`, `post_turn_summary` and a trailing `task_summary` after the `result`. The bridge answer contract is checked: an `allow` without an `updatedInput` object, or an ask answer without `questions` (list) and `answers` (object), is logged `bridge-bad` and surfaces as an error `tool_result`; the fake closes the bridge on exit and logs `bridge-no-eof` (and kills it) if it ignores EOF. It dumps its stacks on SIGUSR1 (`faulthandler`), and the signal tests of `test_fake_claude.py` report them through a `wait_exit` helper when a process does not end.

The fake needs `bin/deai-permission-mcp.py` (Task 5) only for the scenarios that call the bridge; those are exercised in Tasks 5 and 8. Until then they are not run.

- [ ] **Step 1: Write the tests first**

Create `tests/test_fake_claude.py`:

```python
"""Фальшивий `claude` (`tests/fixtures/claude/`): сценарії вичищені від особистого, а сам він грає записані в спайку форми stream-json."""
import json
import os
import re
import shlex
import select
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, 'fixtures', 'claude'))
import scenarios  # noqa: E402

FAKE_DIR = os.path.join(HERE, 'fixtures', 'claude')
BASE = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']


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


STUB = r"""
import json, os, sys, time
body = os.environ.get('STUB_BODY', '{}')
for line in sys.stdin:
    m = json.loads(line)
    if os.environ.get('STUB_HANG'):
        continue
    if 'id' not in m:
        continue
    if m['method'] == 'initialize':
        res = {'protocolVersion': '2025-06-18', 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'stub', 'version': '0'}}
    elif m['method'] == 'tools/list':
        res = {'tools': [{'name': 'approve', 'inputSchema': {'type': 'object'}}]}
    else:
        res = {'content': [{'type': 'text', 'text': body}]}
    sys.stdout.write(json.dumps({'jsonrpc': '2.0', 'id': m['id'], 'result': res}) + '\n')
    sys.stdout.flush()
if os.environ.get('STUB_NOEOF'):
    time.sleep(30)
"""


class Run(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.d, True)
        self.log = os.path.join(self.d, 'fake.log')

    def argv(self, scenario, flags=(), base=True):
        return scenarios.seam_argv(scenarios.write_scenario(self.d, scenario), self.log) + (BASE if base else []) + list(flags)

    def spawn(self, scenario, flags=(), base=True):
        p = subprocess.Popen(self.argv(scenario, flags, base), stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, cwd=self.d, text=True, bufsize=1)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        return p

    def rows(self):
        with open(self.log) as f:
            return [json.loads(x) for x in f]

    def wait_ready(self, timeout=5):
        """Чекає рядок `ready` у журналі (обробники сигналів уже стоять) і повертає pid; без фіксованих пауз."""
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if os.path.exists(self.log):
                for r in self.rows():
                    if r['kind'] == 'ready':
                        return r['msg']
            time.sleep(0.01)
        self.fail('no ready row')

    def wait_exit(self, p, timeout):
        """`p.wait` після сигналу. Якщо фальшивий не вийшов: SIGUSR1 (стеки з faulthandler), стек і останні рядки журналу в повідомленні, вбивство за pid."""
        try:
            return p.wait(timeout)
        except subprocess.TimeoutExpired:
            pass
        pid = p.pid
        p.send_signal(signal.SIGUSR1)
        fd = p.stderr.fileno()
        dump, end = b'', time.monotonic() + 2
        while time.monotonic() < end:
            ready, _, _ = select.select([fd], [], [], 0.1)
            if ready:
                chunk = os.read(fd, 65536)
                if not chunk:
                    break
                dump += chunk
        try:
            rows = [json.dumps(r) for r in self.rows()][-20:]
        except (OSError, ValueError):
            rows = ['(no log)']
        self.kill_pid(pid)
        try:
            p.wait(2)
        except subprocess.TimeoutExpired:
            pass
        self.fail('the fake is still alive %s s after the signal\n--- stacks (SIGUSR1) ---\n%s\n--- last log rows ---\n%s' % (timeout, dump.decode('utf-8', 'replace'), '\n'.join(rows)))

    def send(self, p, text='go'):
        p.stdin.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': text}}) + '\n')
        p.stdin.flush()

    def turn(self, p, text='go'):
        self.send(p, text)
        out = []
        guard = threading.Timer(20, p.kill)                # хід, що завис, не вішає тест
        guard.start()
        self.addCleanup(guard.cancel)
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

    def orphan(self, scenario, flags=(), env=''):
        """Запускає фальшивого з файлу на stdin у фоні оболонки, що виходить після його `ready`: він осиротів. Повертає pid (зупинка — за ним)."""
        infile = os.path.join(self.d, 'in.txt')
        with open(infile, 'w') as f:
            f.write(json.dumps({'type': 'user', 'message': {'role': 'user', 'content': 'go'}}) + '\n')
        # оболонка живе, доки фальшивий не запише `ready` (тоді він уже запамʼятав свого батька), і лише тоді виходить: він осиротів
        cmd = (env + shlex.join(self.argv(scenario, flags)) + ' < ' + shlex.quote(infile) + ' > /dev/null 2>&1 & i=0; while [ ! -s ' + shlex.quote(self.log)
               + ' ] && [ $i -lt 100 ]; do sleep 0.1; i=$((i+1)); done')
        subprocess.run(['sh', '-c', cmd], cwd=self.d, timeout=10)
        pid = self.wait_ready()
        self.addCleanup(self.kill_pid, pid)
        return pid

    @staticmethod
    def kill_pid(pid):
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass

    @staticmethod
    def gone(pid, timeout=8):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            try:
                os.kill(pid, 0)
            except ProcessLookupError:
                return True
            time.sleep(0.05)
        return False

    def stub_config(self, body=None, hang=False, noeof=False):
        stub = os.path.join(self.d, 'stub.py')
        with open(stub, 'w') as f:
            f.write(STUB)
        env = {'STUB_BODY': json.dumps(body) if body is not None else '{}'}
        if hang:
            env['STUB_HANG'] = '1'
        if noeof:
            env['STUB_NOEOF'] = '1'
        cfg = os.path.join(self.d, 'mcp.json')
        with open(cfg, 'w') as f:
            json.dump({'mcpServers': {'deai_perm': {'command': sys.executable, 'args': ['-B', stub], 'env': env}}}, f)
        return ['--mcp-config', cfg, '--permission-prompt-tool', 'mcp__deai_perm__approve']

    def test_the_shapes_of_a_plain_turn(self):
        p = self.spawn('turn_text', ['--include-partial-messages', '--model', 'haiku', '--permission-mode', 'manual'])
        lines = self.turn(p)
        self.assertEqual([(o['type'], o.get('subtype')) for o in lines if o['type'] != 'stream_event'],
                         [('system', 'init'), ('assistant', None), ('assistant', None), ('user', None), ('assistant', None), ('result', 'success')])
        init = lines[0]
        self.assertEqual((init['model'], init['permissionMode'], init['session_id'], init['claude_code_version']), ('claude-haiku', 'default', scenarios.SID, '2.1.336'))
        deltas = [o['event']['delta'] for o in lines if o['type'] == 'stream_event' and o['event']['type'] == 'content_block_delta']
        self.assertEqual([d['type'] for d in deltas], ['thinking_delta', 'signature_delta', 'input_json_delta', 'text_delta', 'text_delta'])
        result = lines[-1]
        self.assertEqual((result['is_error'], result['terminal_reason'], result['stop_reason']), (False, 'completed', 'end_turn'))
        p.stdin.close()
        self.assertEqual(p.wait(5), 0)

    def test_the_partial_envelope_follows_the_real_order(self):
        p = self.spawn('turn_text', ['--include-partial-messages'])
        lines = self.turn(p)

        def tag(o):
            if o['type'] == 'stream_event':
                e = o['event']
                if e['type'] == 'content_block_start':
                    return 'start:%d:%s' % (e['index'], e['content_block']['type'])
                if e['type'] == 'content_block_delta':
                    return 'delta:%d:%s' % (e['index'], e['delta']['type'])
                if e['type'] == 'content_block_stop':
                    return 'stop:%d' % e['index']
                return e['type']
            if o['type'] == 'assistant':
                return 'assistant:' + o['message']['content'][0]['type']
            return o['type']
        self.assertEqual([tag(o) for o in lines[1:]], [
            'message_start', 'start:0:thinking', 'delta:0:thinking_delta', 'delta:0:signature_delta', 'assistant:thinking', 'stop:0',
            'start:1:tool_use', 'delta:1:input_json_delta', 'assistant:tool_use', 'stop:1', 'message_delta', 'message_stop', 'user',
            'message_start', 'start:0:text', 'delta:0:text_delta', 'delta:0:text_delta', 'assistant:text', 'stop:0', 'message_delta', 'message_stop', 'result'])
        events = [o for o in lines if o['type'] == 'stream_event']
        self.assertEqual(len({o['uuid'] for o in events}), len(events))
        for o in events:
            self.assertEqual((o['session_id'], o['parent_tool_use_id']), (scenarios.SID, None))
            self.assertTrue(o['api_message_id'].startswith('msg_'))
        deltas = [o['event'] for o in events if o['event']['type'] == 'message_delta']
        self.assertEqual([(d['delta']['stop_reason'], 'output_tokens' in d['usage']) for d in deltas], [('tool_use', True), ('end_turn', True)])
        ids = [o['message']['id'] for o in lines if o['type'] == 'assistant']
        self.assertEqual((ids[0], ids[1] == ids[0], ids[2] != ids[0]), (ids[0], True, True))
        thinking = [o['message']['content'][0] for o in lines if o['type'] == 'assistant'][0]
        self.assertEqual((thinking['type'], thinking['thinking'], bool(thinking['signature'])), ('thinking', '', True))

    def test_thinking_gives_an_assistant_line_without_the_partial_flag_too(self):
        p = self.spawn('turn_text')
        lines = self.turn(p)
        self.assertNotIn('stream_event', [o['type'] for o in lines])
        first = [o for o in lines if o['type'] == 'assistant'][0]['message']['content'][0]
        self.assertEqual((first['type'], first['thinking'], bool(first['signature'])), ('thinking', '', True))

    def test_result_shapes(self):
        p = self.spawn('init_other_model', ['--model', 'haiku'])
        lines = self.turn(p)
        res = lines[-1]
        self.assertIsNone(res['api_error_status'])
        self.assertIsInstance(res['duration_ms'], int)
        self.assertEqual(res['num_turns'], 1)
        self.assertEqual(list(res['modelUsage']), [lines[0]['model']])
        self.assertEqual(list(res['modelUsage']), ['claude-other'])
        p2 = self.spawn('handshake', ['--model', 'haiku'])
        l2 = self.turn(p2)
        self.assertEqual(list(l2[-1]['modelUsage']), ['claude-haiku'])

    def test_without_the_partial_flag_there_are_no_stream_events_and_init_comes_with_every_turn(self):
        p = self.spawn('two_turns')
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

    def test_sigint_in_a_long_turn_gives_the_interrupted_line_and_the_aborted_result_and_exit_zero(self):
        p = self.spawn('long')
        self.send(p)
        while json.loads(p.stdout.readline()).get('type') != 'assistant':
            pass
        p.send_signal(signal.SIGINT)
        user = json.loads(p.stdout.readline())
        self.assertEqual((user['type'], user['message']['role'], user['message']['content']), ('user', 'user', [{'type': 'text', 'text': '[Request interrupted by user]'}]))
        self.assertNotIn('tool_use_id', json.dumps(user['message']))
        self.assertEqual(user['session_id'], scenarios.SID)
        res = json.loads(p.stdout.readline())
        self.assertEqual((res['type'], res['subtype'], res['is_error'], res['terminal_reason']), ('result', 'error_during_execution', True, 'aborted_streaming'))
        self.assertIsNone(res['result'])
        self.assertEqual(self.wait_exit(p, 5), 0)

    def test_sigint_right_after_the_ready_row_exits_quietly(self):
        p = self.spawn('handshake')
        self.wait_ready()
        p.send_signal(signal.SIGINT)
        self.assertEqual(self.wait_exit(p, 5), 0)
        self.assertEqual(p.stderr.read(), '')

    def test_wait_exit_reports_the_stack_of_a_fake_that_does_not_exit(self):
        p = self.spawn({'turns': [[{'op': 'wait'}]]})
        self.wait_ready()
        self.send(p)
        with self.assertRaises(AssertionError) as cm:
            self.wait_exit(p, 0.3)
        self.assertIn('op_wait', str(cm.exception))
        self.assertIn('"kind": "user"', str(cm.exception))
        self.assertIsNotNone(p.poll())

    def test_sigterm_right_after_the_ready_row_exits_143_and_is_logged(self):
        p = self.spawn('handshake')
        self.wait_ready()
        p.send_signal(signal.SIGTERM)
        self.assertEqual(self.wait_exit(p, 5), 143)
        self.assertEqual([r['kind'] for r in self.rows() if r['kind'] == 'term'], ['term'])

    def test_the_lifetime_cap_ends_a_forgotten_process(self):
        p = self.spawn({'cap_s': 1, 'turns': [[{'op': 'wait'}]]})
        self.send(p)
        self.assertEqual(p.wait(8), 97)

    def test_the_default_cap_is_two_minutes(self):
        self.assertEqual(__import__('fake_claude').CAP_S, 120)

    def test_an_orphaned_wait_ends_by_itself(self):
        pid = self.orphan({'turns': [[{'op': 'wait'}]]})
        self.assertTrue(self.gone(pid), 'the fake outlived its parent')

    def test_an_orphan_waiting_for_the_bridge_ends_by_itself(self):
        flags = self.stub_config(hang=True)
        pid = self.orphan('perm_write', flags)
        self.assertTrue(self.gone(pid), 'the fake waits for the bridge forever')

    def test_an_unknown_session_on_resume_prints_the_error_and_exits_before_init(self):
        p = self.spawn('gone', ['--resume', 'abc'])
        self.assertEqual(p.wait(5), 1)
        self.assertEqual(p.stdout.read(), '')
        self.assertIn('No conversation found', p.stderr.read())

    def test_resume_keeps_the_session_id(self):
        p = self.spawn('handshake', ['--resume', 'sess-9'])
        self.assertEqual(self.turn(p)[0]['session_id'], 'sess-9')

    def test_the_log_records_ready_first_then_argv_env_cwd_and_the_user_lines(self):
        p = self.spawn('handshake', ['--model', 'x'])
        self.turn(p, 'ULTRA')
        rows = self.rows()
        self.assertEqual([r['kind'] for r in rows], ['ready', 'argv', 'env', 'path', 'pid', 'cwd', 'user'])
        self.assertEqual(rows[0]['msg'], rows[4]['msg'])
        self.assertEqual(rows[1]['msg'], BASE + ['--model', 'x'])
        self.assertIn('ULTRA', rows[6]['msg'])

    # ---------- шум, як у справжнього ----------

    def kinds(self, lines):
        return [(o['type'], o.get('subtype')) for o in lines]

    def test_noise_is_off_by_default(self):
        p = self.spawn('turn_text')
        types = {o['type'] for o in self.turn(p)}
        self.assertEqual(types, {'system', 'assistant', 'user', 'result'})

    def test_noise_replays_the_recorded_order(self):
        sc = {'noise': True, 'turns': [[{'op': 'thinking', 'text': 'hmm'}, {'op': 'text', 'chunks': ['hi']}], [{'op': 'text', 'chunks': ['two']}]]}
        p = self.spawn(sc)
        lines = self.turn(p)
        # хвостовий task_summary приходить ПІСЛЯ result: читаємо ще один рядок
        guard = threading.Timer(5, p.kill)                 # рядок, що не прийшов, не повісить тест
        guard.start()
        try:
            lines.append(json.loads(p.stdout.readline()))
        finally:
            guard.cancel()
        self.assertEqual(self.kinds(lines), [
            ('system', 'hook_started'), ('system', 'hook_started'), ('system', 'hook_response'), ('system', 'hook_response'), ('system', 'ui_log'),
            ('system', 'init'), ('system', 'status'), ('system', 'thinking_tokens'), ('assistant', None), ('assistant', None),
            ('rate_limit_event', None), ('system', 'task_summary'), ('system', 'post_turn_summary'), ('result', 'success'), ('system', 'task_summary')])
        self.assertIsNone(lines[-1]['detail'])
        self.assertEqual(lines[6]['status'], 'requesting')
        rl = lines[10]
        self.assertEqual(sorted(rl), ['rate_limit_info', 'session_id', 'type', 'uuid', 'written_at'])
        self.assertEqual(sorted(rl['rate_limit_info']), ['isUsingOverage', 'overageDisabledReason', 'overageStatus', 'rateLimitType', 'resetsAt', 'status', 'unifiedWindows'])
        second = self.turn(p, 'again')
        self.assertEqual(self.kinds(second)[:2], [('system', 'init'), ('system', 'status')])      # хуки лише до першого init

    def test_noise_without_hooks_has_no_hook_response(self):
        p = self.spawn({'noise': True, 'turns': [[{'op': 'text', 'chunks': ['hi']}]]}, ['--settings', '{"disableAllHooks":true}'])
        kinds = self.kinds(self.turn(p))
        self.assertNotIn(('system', 'hook_response'), kinds)
        self.assertEqual(kinds.count(('system', 'hook_started')), 2)

    def test_the_rate_op_carries_the_full_real_field_set(self):
        p = self.spawn('limit_error')
        lines = self.turn(p)
        rl = [o for o in lines if o['type'] == 'rate_limit_event'][0]
        self.assertEqual(rl['rate_limit_info']['status'], 'rejected')
        self.assertEqual(sorted(rl['rate_limit_info']['unifiedWindows']), ['five_hour', 'seven_day'])
        self.assertTrue(rl['uuid'] and rl['session_id'])

    # ---------- міст: контракт відповіді ----------

    def tool_results(self, lines):
        return [b for o in lines if o['type'] == 'user' and isinstance(o['message']['content'], list) for b in o['message']['content'] if b.get('type') == 'tool_result']

    def run_bridge(self, scenario, body):
        p = self.spawn(scenario, self.stub_config(body))
        lines = self.turn(p)
        p.stdin.close()
        self.assertEqual(p.wait(10), 0)
        return lines

    def test_a_good_allow_goes_through(self):
        lines = self.run_bridge('perm_write', {'behavior': 'allow', 'updatedInput': {'file_path': 'a'}})
        self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [None])
        self.assertNotIn('bridge-bad', [r['kind'] for r in self.rows()])

    def test_allow_without_updated_input_is_a_tool_error(self):
        for body in ({'behavior': 'allow'}, {'behavior': 'allow', 'updatedInput': ['x']}, {'behavior': 'allow', 'updatedInput': None}):
            os.remove(self.log) if os.path.exists(self.log) else None
            lines = self.run_bridge('perm_write', body)
            self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [True], body)
            self.assertIn('bridge-bad', [r['kind'] for r in self.rows()], body)

    def test_a_bridge_that_ignores_eof_is_logged_and_killed(self):
        p = self.spawn('perm_write', self.stub_config({'behavior': 'allow', 'updatedInput': {'file_path': 'a'}}, noeof=True))
        self.turn(p)
        p.stdin.close()
        self.assertEqual(p.wait(15), 0)
        rows = [r for r in self.rows() if r['kind'] == 'bridge-no-eof']
        self.assertEqual(len(rows), 1)
        self.assertTrue(self.gone(rows[0]['msg'], 3), 'the stuck bridge was left alive')

    def test_a_bridge_that_exits_on_eof_is_not_logged(self):
        self.run_bridge('perm_write', {'behavior': 'allow', 'updatedInput': {'file_path': 'a'}})
        self.assertNotIn('bridge-no-eof', [r['kind'] for r in self.rows()])

    def test_a_deny_stays_a_deny(self):
        lines = self.run_bridge('perm_write', {'behavior': 'deny', 'message': 'no'})
        self.assertEqual([(r.get('is_error'), r['content']) for r in self.tool_results(lines)], [(True, 'no')])
        self.assertNotIn('bridge-bad', [r['kind'] for r in self.rows()])

    def test_an_answer_needs_questions_and_answers(self):
        good = {'behavior': 'allow', 'updatedInput': {'questions': scenarios.QUESTIONS, 'answers': {'Which style?': 'accent'}}}
        lines = self.run_bridge('ask', good)
        self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [None])
        for bad in ({'behavior': 'allow', 'updatedInput': {'questions': scenarios.QUESTIONS}},
                    {'behavior': 'allow', 'updatedInput': {'answers': {}}},
                    {'behavior': 'allow', 'updatedInput': {'questions': scenarios.QUESTIONS, 'answers': ['x']}}):
            os.remove(self.log)
            lines = self.run_bridge('ask', bad)
            self.assertEqual([r.get('is_error') for r in self.tool_results(lines)], [True], bad)
            self.assertIn('bridge-bad', [r['kind'] for r in self.rows()], bad)

    def test_a_wrong_permission_prompt_tool_exits_one_before_the_bridge_starts(self):
        cfg = self.stub_config({'behavior': 'allow', 'updatedInput': {}})
        p = self.spawn('perm_write', cfg[:2] + ['--permission-prompt-tool', 'mcp__other__approve'])
        self.send(p)
        self.assertEqual(p.wait(10), 1)
        self.assertIn('--permission-prompt-tool', p.stderr.read())
        self.assertNotIn('perm-tool', [r['kind'] for r in self.rows()])

    # ---------- вхід і прапори ----------

    def test_blank_lines_are_skipped_and_are_not_a_turn(self):
        p = self.spawn('two_turns')
        p.stdin.write('\n   \n')
        p.stdin.flush()
        first = self.turn(p, 'a')
        self.assertEqual([o['message']['content'][0]['text'] for o in first if o['type'] == 'assistant'], ['one'])
        self.assertEqual([r['kind'] for r in self.rows()].count('user'), 1)

    def test_a_line_of_the_wrong_shape_exits_one(self):
        for bad in ('not json', '[1]', json.dumps({'type': 'control_request'}), json.dumps({'type': 'user', 'message': 'hi'}),
                    json.dumps({'type': 'user', 'message': {'role': 'assistant', 'content': 'x'}})):
            os.path.exists(self.log) and os.remove(self.log)
            p = self.spawn('handshake')
            p.stdin.write(bad + '\n')
            p.stdin.flush()
            self.assertEqual(p.wait(5), 1, bad)
            self.assertEqual(p.stdout.read(), '', bad)
            self.assertIn('input', p.stderr.read(), bad)
            self.assertIn('bad-input', [r['kind'] for r in self.rows()], bad)

    def test_the_print_flag_is_required(self):
        p = self.spawn('handshake', [f for f in BASE if f != '-p'], base=False)
        self.assertEqual(p.wait(5), 1)
        self.assertIn('-p', p.stderr.read())
        self.assertEqual(p.stdout.read(), '')

    def test_a_missing_stream_flag_exits_one(self):
        for gone in ('--input-format', '--output-format'):
            flags = list(BASE)
            i = flags.index(gone)
            del flags[i:i + 2]
            p = self.spawn('handshake', flags, base=False)
            self.assertEqual(p.wait(5), 1, gone)
            self.assertIn(gone, p.stderr.read())
            self.assertEqual(p.stdout.read(), '')
        p = self.spawn('handshake', [f for f in BASE if f != '--verbose'], base=False)
        self.assertEqual(p.wait(5), 1)
        self.assertIn('--verbose', p.stderr.read())

    def test_only_the_known_permission_modes_start(self):
        for mode in ('manual', 'acceptEdits', 'plan', 'auto', 'default'):
            p = self.spawn('handshake', ['--permission-mode', mode])
            self.assertEqual(self.turn(p)[-1]['type'], 'result', mode)
            p.stdin.close()
            self.assertEqual(p.wait(5), 0, mode)
        for mode in ('bypassPermissions', 'dontAsk', ''):
            p = self.spawn('handshake', ['--permission-mode', mode])
            self.assertEqual(p.wait(5), 1, mode)
            self.assertIn('--permission-mode', p.stderr.read())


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
import faulthandler
import json
import os
import select
import signal
import subprocess
import sys
import threading
import time

SID = '00000000-0000-4000-8000-0000000000a1'
SIG = 'FAKE-SIGNATURE'                       # підпис блоку thinking: у справжнього довгий base64, тут фіксований
PERM_TOOL = 'mcp__deai_perm__approve'        # єдине ім'я інструмента дозволів, яке приймає фальшивий (як справжній отримає від бігуна)
# Припущення (перевірити вручну на справжньому CLI): ці п'ять значень — допустимі режими; `manual` і `auto` у справжнього не підтверджені.
MODES = ('manual', 'acceptEdits', 'plan', 'auto', 'default')
CAP_S = 120                                  # стеля життя процесу: тест, що забув його зупинити, не лишає сироту надовго
WRITTEN = '2026-01-01T00:00:00.000Z'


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
        self.ppid0 = os.getppid()     # батько на старті: зміна батька = осиротіли (на macOS і Linux це reparent)
        self.model = self.flag('--model')
        self.mode = self.flag('--permission-mode')
        self.resume = self.flag('--resume')
        self.sid = self.resume or scenario.get('sid') or SID
        self.rules = set()            # правила сесії від «allow always» (як справжній Claude Code: наступний виклик без запитання)
        self.bridge = None
        self.rbuf = b''
        self.rid = 0                  # id запитів JSON-RPC до моста
        self.msgn = 0                 # лічильник повідомлень асистента
        self.uidn = 0                 # лічильник uuid
        self.msg = None               # відкрите повідомлення асистента: {'id', 'index'}
        self.turn = 0
        self.inited = False
        self.pre_done = False         # шум до першого init (хуки) грається лише раз
        self.partial = '--include-partial-messages' in flags
        self.noise = bool(scenario.get('noise'))

    def flag(self, name):
        return self.flags[self.flags.index(name) + 1] if name in self.flags and self.flags.index(name) + 1 < len(self.flags) else None

    def log(self, kind, msg):
        if self.logpath:
            with open(self.logpath, 'a', encoding='utf-8') as f:
                f.write(json.dumps({'kind': kind, 'msg': msg}) + '\n')

    def die(self, why):
        """Повідомлення в stderr і вихід 1, до будь-якого виводу. Для поганого рядка stdin це припущення (перевірити вручну на справжньому CLI); для прапорів — типова поведінка."""
        self.log('bad-flag' if why.startswith('flag:') else 'bad-input', why)
        sys.stderr.write('Error: ' + why + '\n')
        sys.exit(1)

    def emit(self, obj):
        sys.stdout.write(json.dumps(obj) + '\n')
        sys.stdout.flush()

    def uid(self):
        self.uidn += 1
        return '00000000-0000-4000-8000-%012x' % (0x1000 + self.uidn)

    def sub(self, v):
        if isinstance(v, str):
            return v.replace('<TASK>', self.cwd)
        if isinstance(v, list):
            return [self.sub(x) for x in v]
        if isinstance(v, dict):
            return {k: self.sub(x) for k, x in v.items()}
        return v

    def model_name(self):
        """Те саме імʼя, що показує `init.model` (і за ним ключ `modelUsage`)."""
        return (self.sc.get('init') or {}).get('model') or (('claude-' + self.model) if self.model else 'claude-default')

    def hooks_off(self):
        try:
            return json.loads(self.flag('--settings') or '{}').get('disableAllHooks') is True
        except (ValueError, AttributeError):
            return False

    # ---------- рядки ----------

    def sysrow(self, subtype, **kw):
        obj = {'type': 'system', 'subtype': subtype}
        obj.update(kw)
        obj.update({'uuid': self.uid(), 'session_id': self.sid, 'written_at': WRITTEN})
        self.emit(obj)

    def pre_init_noise(self):
        """Те, що справжній `claude` друкує до першого `init`: хуки старту й повідомлення плагіна."""
        ids = [self.uid(), self.uid()]
        for hid in ids:
            self.sysrow('hook_started', hook_id=hid, hook_name='SessionStart:startup', hook_event='SessionStart')
        if not self.hooks_off():                   # припущення (перевірити вручну на справжньому CLI): з вимкненими хуками `hook_response` немає
            for hid in ids:
                self.sysrow('hook_response', hook_id=hid, hook_name='SessionStart:startup', hook_event='SessionStart', output='', stdout='', stderr='',
                            exit_code=0, outcome='success')
        self.sysrow('ui_log', plugin='some-plugin', text='its prompt.context hook was skipped.')

    def init(self):
        if self.noise and not self.pre_done:
            self.pre_init_noise()
        self.pre_done = True
        model = self.flag('--model')
        mode = 'default' if self.mode == 'manual' else self.mode
        obj = {'type': 'system', 'subtype': 'init', 'cwd': self.cwd, 'session_id': self.sid, 'tools': ['Read', 'Write', 'Bash', 'AskUserQuestion', 'mcp__deai__state'],
               'mcp_servers': [{'name': 'deai', 'status': 'connected'}], 'model': ('claude-' + model) if model else 'claude-default',
               'permissionMode': mode, 'slash_commands': ['compact', 'context', 'some-skill'], 'apiKeySource': 'none',
               'claude_code_version': '2.1.336', 'plugins': [{'name': 'x', 'path': '/p'}], 'agents': ['a']}
        obj.update(self.sc.get('init') or {})
        self.emit(obj)
        self.inited = True
        if self.noise:
            self.sysrow('status', status='requesting')

    def se(self, event):
        """`stream_event` (лише з `--include-partial-messages`) у справжній обгортці."""
        if self.partial:
            obj = {'type': 'stream_event', 'event': event, 'session_id': self.sid, 'parent_tool_use_id': None, 'uuid': self.uid()}
            if self.msg:
                obj['api_message_id'] = self.msg['id']
            self.emit(obj)

    def usage(self):
        return {'input_tokens': 4, 'cache_creation_input_tokens': 10, 'cache_read_input_tokens': 20, 'output_tokens': 16}

    def open_msg(self):
        if self.msg is None:
            self.msgn += 1
            self.msg = {'id': f'msg_fake_{self.msgn}', 'index': 0}
            self.se({'type': 'message_start', 'message': {'model': self.model_name(), 'id': self.msg['id'], 'type': 'message', 'role': 'assistant', 'content': [],
                                                          'stop_reason': None, 'stop_sequence': None, 'usage': self.usage()}})

    def close_msg(self, stop='end_turn'):
        if self.msg is not None:
            self.se({'type': 'message_delta', 'delta': {'stop_reason': stop, 'stop_sequence': None}, 'usage': self.usage()})
            self.se({'type': 'message_stop'})
            self.msg = None

    def assistant(self, blocks):
        self.emit({'type': 'assistant', 'message': {'model': self.model_name(), 'id': self.msg['id'], 'type': 'message', 'role': 'assistant', 'content': blocks},
                   'parent_tool_use_id': None, 'session_id': self.sid})

    def block(self, start, deltas, final):
        """Один блок повідомлення в порядку справжнього: start, дельти, рядок `assistant`, stop."""
        self.open_msg()
        i = self.msg['index']
        self.msg['index'] += 1
        self.se({'type': 'content_block_start', 'index': i, 'content_block': start})
        for d in deltas:
            self.se({'type': 'content_block_delta', 'index': i, 'delta': d})
        self.assistant([final])
        self.se({'type': 'content_block_stop', 'index': i})

    def tool_use(self, tid, name, inp):
        self.block({'type': 'tool_use', 'id': tid, 'name': name, 'input': {}}, [{'type': 'input_json_delta', 'partial_json': json.dumps(inp)}],
                   {'type': 'tool_use', 'id': tid, 'name': name, 'input': inp})
        self.close_msg('tool_use')

    def tool_result(self, tid, text, error):
        block = {'type': 'tool_result', 'tool_use_id': tid, 'content': text}
        if error:
            block['is_error'] = True
        self.emit({'type': 'user', 'message': {'role': 'user', 'content': [block]}, 'parent_tool_use_id': None, 'session_id': self.sid})

    def rate_event(self, status='allowed'):
        info = {'status': status, 'resetsAt': 1796985000, 'rateLimitType': 'five_hour', 'overageStatus': 'rejected', 'overageDisabledReason': 'org_level_disabled',
                'isUsingOverage': False,
                'unifiedWindows': {'five_hour': {'utilization': 0.05, 'resetsAt': 1796985000, 'status': status},
                                   'seven_day': {'utilization': 0.01, 'resetsAt': 1797573600, 'status': 'allowed'}}}
        self.emit({'type': 'rate_limit_event', 'rate_limit_info': info, 'uuid': self.uid(), 'session_id': self.sid, 'written_at': WRITTEN})

    def result(self, abort=False, error=None, text='done'):
        obj = {'type': 'result', 'subtype': 'success', 'is_error': False, 'result': text, 'session_id': self.sid, 'total_cost_usd': 0.0123,
               'usage': self.usage(), 'permission_denials': ([{'tool_name': 'Write', 'tool_use_id': 'toolu_9', 'tool_input': {'file_path': 'PRIVATE-MARKER', 'content': 'x'}}] if self.sc.get('denials') else []),
               'modelUsage': {self.model_name(): {'inputTokens': 4, 'outputTokens': 16, 'costUSD': 0.0123, 'contextWindow': 200000, 'webSearchRequests': 0}},
               'terminal_reason': 'completed', 'stop_reason': 'end_turn', 'num_turns': 1, 'api_error_status': None, 'duration_ms': 1234, 'duration_api_ms': 800,
               'uuid': self.uid()}
        if abort:
            obj.update({'subtype': 'error_during_execution', 'is_error': True, 'result': None, 'terminal_reason': 'aborted_streaming', 'stop_reason': None})
        elif error:
            obj.update({'is_error': True, 'subtype': 'success', 'result': {'auth': 'Invalid API key · Please run /login', 'limit': '5-hour limit reached ∙ resets 3pm',
                                                                           'billing': 'Credit balance is too low', 'other': 'Something odd happened'}[error]})
        self.emit(obj)

    def abort_turn(self):
        """SIGINT посеред ходу: рядок «перервано користувачем», закриття відкритого повідомлення, `result` із `aborted_streaming`."""
        self.emit({'type': 'user', 'message': {'role': 'user', 'content': [{'type': 'text', 'text': '[Request interrupted by user]'}]},
                   'parent_tool_use_id': None, 'session_id': self.sid, 'uuid': self.uid()})
        self.close_msg(None)
        self.result(abort=True)

    # ---------- міст дозволів ----------

    def start_bridge(self):
        cfg = json.load(open(self.flag('--mcp-config'), encoding='utf-8'))['mcpServers']['deai_perm']
        self.log('perm-tool', self.flag('--permission-prompt-tool'))
        env = dict(os.environ)
        env.update(cfg.get('env') or {})
        self.bridge = subprocess.Popen([cfg['command']] + cfg['args'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
        self.rpc('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'fake', 'version': '0'}})
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'method': 'notifications/initialized'}).encode() + b'\n')
        self.bridge.stdin.flush()
        self.rpc('tools/list', {})

    def bridge_line(self):
        """Рядок від моста з обмеженим очікуванням: щопівсекунди дивиться, чи не осиротіли (батько пішов), щоб не висіти вічно."""
        fd = self.bridge.stdout.fileno()
        while b'\n' not in self.rbuf:
            if os.getppid() != self.ppid0:
                os._exit(96)
            ready, _, _ = select.select([fd], [], [], 0.5)
            if ready:
                chunk = os.read(fd, 65536)
                if not chunk:
                    raise RuntimeError('bridge gone')
                self.rbuf += chunk
        line, self.rbuf = self.rbuf.split(b'\n', 1)
        return line.decode('utf-8')

    def rpc(self, method, params):
        self.rid += 1
        self.bridge.stdin.write(json.dumps({'jsonrpc': '2.0', 'id': self.rid, 'method': method, 'params': params}).encode() + b'\n')
        self.bridge.stdin.flush()
        while True:
            msg = json.loads(self.bridge_line())
            if msg.get('id') == self.rid:
                return msg

    def ask_bridge(self, name, inp, tid, question=False):
        if self.flag('--permission-prompt-tool') != PERM_TOOL:
            self.die('flag: --permission-prompt-tool must be ' + PERM_TOOL)
        if self.bridge is None:
            self.start_bridge()
        msg = self.rpc('tools/call', {'name': 'approve', 'arguments': {'tool_name': name, 'input': inp, 'tool_use_id': tid}})
        content = msg['result']['content']
        body = json.loads(content[0]['text'])
        self.log('bridge:' + tid, {'blocks': len(content), 'keys': sorted(msg['result']), 'body': body})
        if not isinstance(body, dict):
            bad = True
        elif body.get('behavior') == 'allow':
            ui = body.get('updatedInput')
            bad = not isinstance(ui, dict) or (question and not (isinstance(ui.get('questions'), list) and isinstance(ui.get('answers'), dict)))
        else:
            bad = False
        if bad:                                    # таку відповідь справжній `claude` відхилить, тож вона вийде помилкою інструмента
            self.log('bridge-bad', body)
            self.tool_result(tid, 'permission response invalid', True)
            return None
        return body

    def stop_bridge(self):
        if self.bridge is not None:
            try:
                self.bridge.stdin.close()
            except OSError:
                pass
            try:
                self.bridge.wait(2)
            except subprocess.TimeoutExpired:      # міст не вийшов за EOF: прибираємо свого нащадка
                self.log('bridge-no-eof', self.bridge.pid)
                self.bridge.kill()
                self.bridge.wait(1)

    # ---------- хід ----------

    def op_text(self, op):
        self.block({'type': 'text', 'text': ''}, [{'type': 'text_delta', 'text': c} for c in op['chunks']], {'type': 'text', 'text': ''.join(op['chunks'])})

    def op_thinking(self, op):
        if self.noise:
            self.sysrow('thinking_tokens', estimated_tokens=50, estimated_tokens_delta=50)
        self.block({'type': 'thinking', 'thinking': '', 'signature': ''}, [{'type': 'thinking_delta', 'thinking': op['text']}, {'type': 'signature_delta', 'signature': SIG}],
                   {'type': 'thinking', 'thinking': '', 'signature': SIG})

    def op_sleep(self, op):
        time.sleep(op['s'])

    def op_wait(self, op):
        while True:
            time.sleep(0.05)
            if os.getppid() != self.ppid0:         # батько пішов: нікому нас зупиняти
                os._exit(96)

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
        self.rate_event(op.get('status', 'allowed'))

    def op_bgshell(self, op):
        if op.get('hold'):                     # нащадок у своїй сесії, що ігнорує SIGTERM і тримає наш stdout
            code = 'import signal,time\nsignal.signal(signal.SIGTERM, signal.SIG_IGN)\ntime.sleep(60)'
            p = subprocess.Popen([sys.executable, '-B', '-c', code], start_new_session=True, stdout=sys.stdout.fileno())
        else:
            p = subprocess.Popen(['sleep', '60'], start_new_session=True, stdout=subprocess.DEVNULL)
        if self.bgpid:
            open(self.bgpid, 'w').write(str(p.pid))

    def op_result(self, op):
        self.close_msg()
        self.result(error=op['error'])
        self.skip_result = True

    def op_no_result(self, op):
        sys.exit(0)

    def op_tool(self, op):
        name, inp, tid = op['name'], op['input'], op['id']
        self.tool_use(tid, name, inp)
        if op.get('permission') and name not in self.rules:
            body = self.ask_bridge(name, inp, tid)
            if body is None:
                return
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
        self.tool_use(tid, 'AskUserQuestion', inp)
        body = self.ask_bridge('AskUserQuestion', inp, tid, question=True)
        if body is None:
            return
        self.tool_result(tid, json.dumps(body['updatedInput']['answers']) if body['behavior'] == 'allow' else body['message'], body['behavior'] == 'deny')

    # ---------- головний цикл ----------

    def run(self):
        self.skip_result = False
        cap = threading.Timer(self.sc.get('cap_s', CAP_S), os._exit, (97,))
        cap.daemon = True
        cap.start()
        if self.flags[:1] == ['--version']:
            print(self.sc.get('version', '2.1.336 (Claude Code)'))
            return
        if self.flags[:2] == ['auth', 'status']:              # справжній `claude auth status`: JSON, із поштою акаунта (її ніхто не мусить показувати)
            logged = self.sc.get('logged_in', True)
            print(json.dumps({'loggedIn': logged, 'authMethod': 'claude.ai' if logged else None, 'email': 'ACCOUNT-MARKER@example.invalid'}))
            sys.exit(0 if logged else 1)

        def on_int(_s, _f):
            if not self.sc.get('ignore_int'):
                time.sleep(self.sc.get('int_delay', 0))          # `claude` скидає сесію на диск, перш ніж вийти
                raise Aborted()

        def on_term(_s, _f):
            self.log('term', 'SIGTERM')
            sys.exit(143)
        signal.signal(signal.SIGINT, on_int)
        signal.signal(signal.SIGTERM, signal.SIG_IGN if self.sc.get('ignore_term') else on_term)
        faulthandler.register(signal.SIGUSR1, all_threads=True)       # діагностика: SIGUSR1 друкує стеки всіх потоків у stderr (вивід у stdout не міняє)
        self.log('ready', os.getpid())
        try:
            self.serve()
        except Aborted:
            sys.exit(0)                        # SIGINT, коли хід не йде: тихий вихід
        finally:
            self.stop_bridge()

    def check_flags(self):
        if '-p' not in self.flags:
            self.die('flag: -p is required')
        for name, want in (('--input-format', 'stream-json'), ('--output-format', 'stream-json')):
            if self.flag(name) != want:
                self.die(f'flag: {name} {want} is required')
        if '--verbose' not in self.flags:
            self.die('flag: --verbose is required')
        if self.mode is not None and self.mode not in MODES:
            self.die('flag: bad --permission-mode ' + self.mode)

    def user_line(self, line):
        """Рядок із stdin: порожній пропускається (не хід), чужої форми — вихід 1: це припущення (перевірити вручну на справжньому CLI)."""
        if not line.strip():
            return False
        try:
            o = json.loads(line)
        except ValueError:
            o = None
        if not (isinstance(o, dict) and o.get('type') == 'user' and isinstance(o.get('message'), dict) and o['message'].get('role') == 'user'):
            self.die('input: expected {"type":"user","message":{"role":"user",...}}')
        return True

    def serve(self):
        self.log('argv', self.flags)
        self.log('env', sorted(os.environ))
        self.log('path', os.environ.get('PATH', ''))
        self.log('pid', os.getpid())
        self.log('cwd', self.cwd)
        self.check_flags()
        if self.resume and self.sc.get('resume') == 'gone':
            sys.stderr.write(f'No conversation found with session ID: {self.resume}\n')
            sys.exit(1)
        if self.sc.get('init_at') == 'start':
            self.init()
        turns = self.sc['turns']
        while True:
            line = sys.stdin.readline()
            if not line:
                return
            if not self.user_line(line):
                continue
            self.log('user', line.rstrip('\n'))
            ops = turns[min(self.turn, len(turns) - 1)]
            self.turn += 1
            self.skip_result = False
            try:
                self.run_turn_ops(ops)
            except Aborted:
                self.abort_turn()
                sys.exit(0)

    def run_turn_ops(self, ops):
        if self.sc.get('init_at', 'turn') == 'turn':
            self.init()
        for op in ops:
            getattr(self, 'op_' + op['op'])(self.sub(op))
            if self.skip_result:
                return
        self.close_msg()
        if self.noise:
            self.rate_event()
            self.sysrow('task_summary', detail='Working')
            self.sysrow('post_turn_summary', summarizes_uuid=self.uid(), status_category='completed', status_detail='done', needs_action='')
        self.result()
        if self.noise:
            self.sysrow('task_summary', detail=None)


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

Expected: `Ran 35 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

The fixture-scrub guards must be killed (a planted email, local path, real UUID or unknown op turns `Scrub` red).

Rows (35): `fake-ready-before-handlers`, `fake-no-lifetime-cap`, `fake-lifetime-cap-default-grows`, `fake-wait-ignores-orphaning`, `fake-bridge-wait-ignores-orphaning`, `fake-allow-without-updated-input-accepted`, `fake-updated-input-type-unchecked`, `fake-answer-shape-unchecked`, `fake-bad-bridge-answer-is-not-an-error`, `fake-wrong-permission-tool-accepted`, `fake-bad-input-accepted`, `fake-blank-line-is-a-turn`, `fake-missing-stream-flag-accepted`, `fake-missing-verbose-accepted`, `fake-bad-permission-mode-accepted`, `fake-noise-always-on`, `fake-hooks-off-ignored`, `fake-trailing-summary-before-result`, `fake-abort-without-the-interrupted-line`, `fake-abort-result-has-text`, `fake-model-usage-key-fixed`, `fake-message-stop-dropped`, `fake-block-stop-dropped`, `fake-stream-uuid-constant`, `fake-thinking-line-missing-without-partial`, `fake-bridge-no-eof-not-logged`, `fake-stuck-bridge-not-killed`, `fake-bridge-request-unflushed`, `fake-print-flag-not-required`, `fake-orphan-never-detected`, `fake-no-stack-dump-on-sigusr1`, `fixture-has-an-email`, `fixture-has-a-local-path`, `fixture-has-a-real-uuid`, `fixture-has-an-unknown-op`.

One call per block below (at most ten rows each, in the foreground, never two at once).

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fake-ready-before-handlers \
  fake-no-lifetime-cap \
  fake-lifetime-cap-default-grows \
  fake-wait-ignores-orphaning \
  fake-bridge-wait-ignores-orphaning \
  fake-allow-without-updated-input-accepted \
  fake-updated-input-type-unchecked \
  fake-answer-shape-unchecked \
  fake-bad-bridge-answer-is-not-an-error \
  fake-wrong-permission-tool-accepted
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fake-bad-input-accepted \
  fake-blank-line-is-a-turn \
  fake-missing-stream-flag-accepted \
  fake-missing-verbose-accepted \
  fake-bad-permission-mode-accepted \
  fake-noise-always-on \
  fake-hooks-off-ignored \
  fake-trailing-summary-before-result \
  fake-abort-without-the-interrupted-line \
  fake-abort-result-has-text
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fake-model-usage-key-fixed \
  fake-message-stop-dropped \
  fake-block-stop-dropped \
  fake-stream-uuid-constant \
  fake-thinking-line-missing-without-partial \
  fake-bridge-no-eof-not-logged \
  fake-stuck-bridge-not-killed \
  fake-bridge-request-unflushed \
  fake-print-flag-not-required \
  fake-orphan-never-detected
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fake-no-stack-dump-on-sigusr1 \
  fixture-has-an-email \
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


Pure functions, no I/O. `decide(req, task_dir, always)` returns a route: `auto` (a listed read-only Deai tool, or a tool the designer chose «Завжди для цього» for, never for a path outside the task), `question` (`AskUserQuestion`), or `card`. **The bridge never denies on its own** (spec 08833de1): a write outside the task is shown on a card marked `outside`, and the designer decides. `describe` builds the card (kind, cleaned target, `outside`, `truncated` + `full` text for a long command, URL or any other tool, the three buttons). A tool that is neither a file nor a command (`mcp__mail__send`, `ExitPlanMode`, `Task`) shows WHAT it was given: `full` is its input as JSON (cleaned, 4000 characters), `target` a short preview (for `ExitPlanMode` the plan itself). A `~` in a path is expanded before the inside check (Claude Code expands it too), so `Write ~/.zshrc` is a card marked `outside`, never an auto-allow. `TOOL_NAME_RE` (tool names of the «Завжди» rule) lives here and is used by the store. The response builder returns exactly what `claude` accepts back from a permission-prompt tool: one MCP text block holding JSON, `allow` with `updatedInput`, `allow_always` adding one session-scoped `addRules` entry by tool name, `deny` with a message. `AskUserQuestion` answers become `updatedInput {questions, answers}` keyed by the question text; a single choice is exactly an option XOR a custom text, a multi choice joins the labels with `", "`. UI modes map to `--permission-mode`: `ask`→`manual`, `edits`→`acceptEdits`, `plan`, `auto`; the default is `acceptEdits`; no bypass mode exists. **Built-code details (review rounds 47e16d1d, e254387b, 3ce7265c, f86a81e1, 94b7aa62).** `decide(req, *, task_dir, always=())` takes `always` as a collection of names (made a frozenset). Tabs are kept by `clean_text`. The card `target` of an `outside` card is the real path of the first outside path (on macOS the resolved real path, which can differ from the path as written); a non-string path, and an absolute, `~` or `..` `pattern` of `Glob` (only `Glob`: a `Grep` pattern is content, not a place), count as outside. `parse_ask` keeps the ORIGINAL label as the option `value` (the display `label` is cleaned) and rejects duplicate question texts; `build_answers` cleans custom text before the empty check; `answer_body(ask, answers)` builds the `updatedInput` body. A card with `full` text carries `overflow: True` when the raw text was longer than `TEXT_MAX`. `TOOL_NAME_RE` starts with a letter (`--x` can never be a tool name). `NEVER_ALWAYS = {'ExitPlanMode'}`: `decide` never auto-allows it, `allow_always` refuses it with `PolicyError('bad-request')`, `clean_always` (store) drops it. `clean_text` slices its input to `cap * 2` characters BEFORE filtering (a 15 MB string is cleaned fast) and appends `…` whenever anything was cut or filtered away, so the mark survives heavy filtering. `UNREACHABLE_MESSAGE` (here) and `DENY_TEXT` (the MCP script) are pinned equal by a test that loads the script by file location, and so is the one-text-block shape of `mcp_result`.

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


class RoutesReview(Base):
    def test_always_given_as_a_str_is_not_a_substring_test(self):
        self.assertNotEqual(self.d(req('Wr'), always='Write')['route'], 'auto')
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a')}), always='Write')['route'], 'card')

    def test_a_non_string_path_counts_as_outside(self):
        self.assertEqual(self.d(req('Write', {'file_path': ['/etc']}), always={'Write'})['route'], 'card')
        c = self.d(req('Write', {'file_path': ['/etc']}))['card']
        self.assertTrue(c['outside'])
        self.assertEqual(self.d(req('Write', {'file_path': 5}), always={'Write'})['route'], 'card')
        self.assertEqual(self.d(req('Write', {'file_path': ''}), always={'Write'})['route'], 'auto')

    def test_a_glob_pattern_that_leaves_the_task_counts_as_outside(self):
        for tool in ('Glob',):
            for pat in ('/etc/*', '~/x', '../x', 'a/../b', 'a\\..\\b'):
                d = self.d(req(tool, {'pattern': pat}), always={tool})
                self.assertEqual(d['route'], 'card', (tool, pat))
                self.assertTrue(d['card']['outside'], (tool, pat))
            for pat in ('**/*.css', 'a..b', 'src/*.js'):
                self.assertEqual(self.d(req(tool, {'pattern': pat}), always={tool})['route'], 'auto', (tool, pat))
        self.assertEqual(self.d(req('Write', {'pattern': '/etc/*'}), always={'Write'})['route'], 'auto')

    def test_a_grep_pattern_is_content_not_a_location(self):
        inside_dir = os.path.join(self.task, 'src')
        for pat in ('/api/', '~x', '../y', '/etc/*'):
            self.assertEqual(self.d(req('Grep', {'pattern': pat, 'path': inside_dir}), always={'Grep'})['route'], 'auto', pat)
            self.assertFalse(self.d(req('Grep', {'pattern': pat, 'path': inside_dir}))['card']['outside'], pat)
        self.assertEqual(self.d(req('Grep', {'pattern': 'x', 'path': '/etc'}), always={'Grep'})['route'], 'card')

    def test_a_sibling_directory_that_shares_the_prefix_is_outside(self):
        sibling = self.task + '2'
        os.mkdir(sibling)
        self.addCleanup(shutil.rmtree, sibling, True)
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(sibling, 'x')}), always={'Write'})['route'], 'card')
        self.assertTrue(self.d(req('Write', {'file_path': os.path.join(sibling, 'x')}))['card']['outside'])

    def test_a_nul_byte_in_a_path_is_a_card(self):
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a\x00b')}), always={'Write'})['route'], 'card')
        self.assertFalse(ap.inside(os.path.join(self.task, 'a\x00b'), self.task))


class Cards(Base):
    def card(self, r):
        return self.d(r)['card']

    def test_edit_inside_is_relative_and_outside_is_flagged(self):
        c = self.card(req('Edit', {'file_path': os.path.join(self.task, 'iterations', 'it1', 'styles.css')}))
        self.assertEqual((c['what'], c['target'], c['outside']), ('edit', os.path.join('iterations', 'it1', 'styles.css'), False))
        c = self.card(req('Write', {'file_path': '/etc/hosts'}))
        self.assertEqual((c['target'], c['outside']), (os.path.realpath('/etc/hosts'), True))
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
        self.assertEqual((c['outside'], c['target']), (True, os.path.realpath(os.path.join(home, '.zshrc'))))
        self.assertEqual(self.d(req('Write', {'file_path': '~/.zshrc'}), always={'Write'})['route'], 'card')
        self.assertEqual(self.card(req('Read', {'file_path': '~'}))['outside'], True)
        self.assertEqual(self.card(req('Write', {'file_path': 'sub/~/a.css'}))['outside'], False)

    def test_the_card_shows_the_real_path_of_the_first_outside_path(self):
        c = self.card(req('Edit', {'file_path': 'a', 'path': '/etc/x'}))
        self.assertEqual((c['target'], c['outside']), (os.path.realpath('/etc/x'), True))
        c = self.card(req('Write', {'file_path': os.path.join(self.task, '..', 'etc')}))
        self.assertEqual((c['target'], c['outside']), (os.path.join(os.path.dirname(self.task), 'etc'), True))
        os.symlink('/etc', os.path.join(self.task, 'ln'))
        c = self.card(req('Write', {'file_path': os.path.join(self.task, 'ln', 'hosts')}))
        self.assertEqual((c['target'], c['outside']), (os.path.realpath('/etc/hosts'), True))
        c = self.card(req('Glob', {'pattern': '/etc/*'}))
        self.assertEqual((c['target'], c['outside']), ('/etc/*', True))

    def test_a_tab_in_a_command_is_kept(self):
        self.assertEqual(ap.clean_text('curl\thttp://x'), 'curl\thttp://x')
        self.assertEqual(self.card(req('Bash', {'command': 'curl\thttp://x\r\nrm'}))['full'], 'curl\thttp://x\nrm')

    def test_overflow_marks_a_command_longer_than_the_cap(self):
        self.assertFalse(self.card(req('Bash', {'command': 'x' * ap.TEXT_MAX}))['overflow'])
        self.assertTrue(self.card(req('Bash', {'command': 'x' * (ap.TEXT_MAX + 1)}))['overflow'])
        self.assertTrue(self.card(req('WebFetch', {'url': 'u' * (ap.TEXT_MAX + 1)}))['overflow'])
        self.assertTrue(self.card(req('Task', {'prompt': 'p' * 5000}))['overflow'])
        self.assertTrue(self.card(req('ExitPlanMode', {'plan': 'p' * 5000}))['overflow'])
        self.assertFalse(self.card(req('Task', {'prompt': 'p'}))['overflow'])
        self.assertNotIn('overflow', self.card(req('Write', {'file_path': '/etc/hosts'})))
        self.assertNotIn('overflow', self.card(req('Whatever')))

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


class ToolNames(unittest.TestCase):
    def test_a_tool_name_starts_with_a_letter(self):
        for ok in ('Write', 'Bash', 'Glob', 'mcp__deai__page_open', 'mcp__server__tool', 'a', 'Read.v2'):
            self.assertTrue(ap.TOOL_NAME_RE.fullmatch(ok), ok)
        for bad in ('--x', '_x', '-', '1x', '.x', ':x', '', 'a b', 'a' * 201):
            self.assertIsNone(ap.TOOL_NAME_RE.fullmatch(bad), bad)

    def test_clean_always_drops_names_that_could_pass_for_a_flag(self):
        import agent_store
        self.assertEqual(agent_store.clean_always(['--x', 'Write', '_x']), ['Write'])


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

    def test_the_option_value_is_the_original_label_and_only_the_display_is_cleaned(self):
        ask = ap.parse_ask({'questions': [{'question': 'Q', 'options': [{'label': 'a\u200bb'}, {'label': 'x' * 300}]}]})
        o = ask['questions'][0]['options']
        self.assertEqual((o[0]['value'], o[0]['label']), ('a\u200bb', 'ab'))
        self.assertEqual((len(o[1]['value']), len(o[1]['label'])), (300, 200))
        self.assertEqual(ap.build_answers(ask, {'question_0': 'a\u200bb'}), {'Q': 'a\u200bb'})
        self.assertEqual(ap.build_answers(ask, {'question_0': 'x' * 300}), {'Q': 'x' * 300})
        for bad in ('ab', 'x' * 200):
            with self.assertRaises(ap.PolicyError, msg=bad):
                ap.build_answers(ask, {'question_0': bad})

    def test_two_questions_with_the_same_text_are_refused(self):
        with self.assertRaises(ap.PolicyError) as cm:
            ap.parse_ask({'questions': [{'question': 'Q', 'options': [{'label': 'a'}]}, {'question': 'Q', 'options': [{'label': 'b'}]}]})
        self.assertEqual(str(cm.exception), 'bad-request')

    def test_a_custom_text_that_is_empty_after_cleaning_is_refused(self):
        with self.assertRaises(ap.PolicyError, msg='single'):
            ap.build_answers(self.ask, {'question_0_custom': '\x00', 'question_1': ['h']})
        with self.assertRaises(ap.PolicyError, msg='single with option'):
            ap.build_answers(self.ask, {'question_0': 'a', 'question_0_custom': '\x00', 'question_1': ['h']})
        with self.assertRaises(ap.PolicyError, msg='multi'):
            ap.build_answers(self.ask, {'question_0': 'a', 'question_1': ['h'], 'question_1_custom': '\u200b\x00'})
        with self.assertRaises(ap.PolicyError, msg='multi only'):
            ap.build_answers(self.ask, {'question_0': 'a', 'question_1_custom': '\x00'})

    def test_other_text_is_cleaned_and_capped(self):
        out = ap.build_answers(self.ask, {'question_0_custom': 'a\x00b' + 'x' * 5000, 'question_1': ['h']})['Style?']
        self.assertNotIn('\x00', out)
        self.assertEqual(len(out), 4000)


class PostGate(Base):
    def test_always_never_covers_the_plan_exit_even_when_the_list_says_so(self):
        d = self.d(req('ExitPlanMode', {'plan': 'p'}), always=('ExitPlanMode', 'Write'))
        self.assertEqual(d['route'], 'card')
        self.assertEqual(self.d(req('Write', {'file_path': os.path.join(self.task, 'a.css'), 'content': 'x'}), always=('ExitPlanMode', 'Write'))['route'], 'auto')

    def test_allow_always_refuses_a_name_that_never_gets_a_rule(self):
        with self.assertRaises(ValueError) as cm:
            ap.allow_always({}, 'ExitPlanMode')
        self.assertEqual(str(cm.exception), 'bad-request')
        self.assertEqual(ap.allow_always({}, 'Write')['updatedPermissions'][0]['rules'], [{'toolName': 'Write'}])

    def test_the_ellipsis_marks_a_text_cut_before_filtering_even_when_it_then_fits(self):
        out = ap.clean_text('\x00' * 5000 + 'x' * 4000)
        self.assertEqual(out, 'x' * 3000 + '…')
        self.assertEqual(ap.clean_text('\x00' * 100 + 'x' * 10), 'x' * 10)         # не обрізано: без знака
        self.assertEqual(ap.clean_text('x' * 4000), 'x' * 4000)


class PlanReviewPins(unittest.TestCase):
    def test_the_bridge_script_and_the_policy_say_the_same_thing(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location('deai_permission_mcp_pin', os.path.join(ROOT, 'bin', 'deai-permission-mcp.py'))
        script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(script)
        self.assertEqual(script.DENY_TEXT, ap.UNREACHABLE_MESSAGE)
        body = json.loads(script.deny_text())
        self.assertEqual(body, ap.deny(ap.UNREACHABLE_MESSAGE))
        sent = []
        script.send = sent.append
        script.ask_canvas = lambda args: script.deny_text()
        script.call(7, {'arguments': {}})
        self.assertEqual(sent, [{'jsonrpc': '2.0', 'id': 7, 'result': ap.mcp_result(body)}])

    def test_exit_plan_mode_never_gets_an_always_rule(self):
        self.assertEqual(ap.NEVER_ALWAYS, frozenset({'ExitPlanMode'}))

    def test_cleaning_a_huge_text_is_bounded(self):
        import time
        t0 = time.monotonic()
        out = ap.clean_text('x' * 15_000_000)
        self.assertEqual((len(out), out[-1]), (ap.TEXT_MAX, '…'))
        card = ap.describe(req('Bash', {'command': 'y' * 15_000_000}), '/tmp')
        self.assertEqual((card['overflow'], card['truncated'], len(card['full'])), (True, True, ap.TEXT_MAX))
        self.assertLess(time.monotonic() - t0, 0.2)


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
TOOL_NAME_RE = re.compile(r'[A-Za-z][A-Za-z0-9_.:-]{0,199}')
TOOL_RE = re.compile(r'mcp__([A-Za-z0-9_-]+?)__([A-Za-z0-9_]+)')
BUTTON_KINDS = ('allow_once', 'allow_always', 'reject_once')
#: Інструменти, для яких «Завжди для цього» стає дозволом на раз: вихід з плану щоразу вирішує людина.
NEVER_ALWAYS = frozenset({'ExitPlanMode'})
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
    """Без керівних і форматних знаків (Unicode `Cc`/`Cf`, крім переносу рядка й табуляції), не довше `cap`."""
    raw = str(s if s is not None else '')
    cut = len(raw) > cap * 2                  # відрізано ще до фільтра: знак «…» лишається, навіть коли відфільтроване вже вміщується
    s = ''.join(ch for ch in raw[:cap * 2] if ch in '\n\t' or unicodedata.category(ch) not in ('Cc', 'Cf'))
    return s if len(s) <= cap and not cut else s[:cap - 1] + '…'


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


PATH_KEYS = ('file_path', 'notebook_path', 'path')
PATTERN_TOOLS = frozenset({'Glob'})      # у `Grep` `pattern` — регулярка по ВМІСТУ, а не місце: місце в `path`


def _paths(req):
    inp = req['input']
    out = [inp[k] for k in PATH_KEYS if isinstance(inp.get(k), str) and inp[k]]
    return out


def _odd_outside(req):
    """Значення, яке не вдається звести до шляху в задачі: шлях не рядком, або `pattern` у `Glob` (абсолютний, з `~` чи з сегментом `..`).
    Повертає те, що показати на картці, або `None`."""
    inp = req['input']
    for k in PATH_KEYS:
        v = inp.get(k)
        if v and not isinstance(v, str):
            return str(v)
    pat = inp.get('pattern')
    if req['tool_name'] in PATTERN_TOOLS and isinstance(pat, str) and pat \
            and (os.path.isabs(pat) or pat.startswith('~') or '..' in re.split(r'[\\/]', pat)):
        return pat
    return None


def _real(path):
    """`realpath`, що не падає на дивному шляху (NUL тощо): тоді шлях як є."""
    try:
        return os.path.realpath(path)
    except (ValueError, OSError):
        return path


def _outside_paths(req, task_dir):
    return [p for p in _paths(req) if not inside(resolve_path(p, task_dir), task_dir)]


def is_outside(req, task_dir):
    """Хоч один шлях виклику лежить поза задачею (або не зводиться до шляху: див. `_odd_outside`)."""
    return bool(_outside_paths(req, task_dir)) or _odd_outside(req) is not None


def _other_text(name, inp):
    """Інструмент без файлу й команди (`mcp__пошта__send`, `ExitPlanMode`, `Task`): людина бачить, ЩО йому передали. → (коротка ціль, повний текст, довжина сирого тексту)."""
    if not inp:
        return name, name, len(name)
    if name == 'ExitPlanMode' and isinstance(inp.get('plan'), str):
        return inp['plan'], clean_text(inp['plan'], TEXT_MAX), len(inp['plan'])
    try:
        body = json.dumps(inp, ensure_ascii=False)
    except (TypeError, ValueError):
        body = str(inp)
    return f'{name} {body}', clean_text(body, TEXT_MAX), len(body)


def describe(req, task_dir):
    """Картка дозволу: що (`edit|run|open|read|other`), ціль (відносний шлях, команда, адреса чи назва), поза задачею, повний текст."""
    name, inp = req['tool_name'], req['input']
    server, tool = tool_parts(name)
    what = ('edit' if name in EDIT_TOOLS else 'read' if name in READ_TOOLS else 'run' if name in RUN_TOOLS
            else 'open' if name in OPEN_TOOLS else 'other')
    paths, outside, raw_len = _paths(req), False, 0
    if what in ('edit', 'read'):
        outs, odd = _outside_paths(req, task_dir), _odd_outside(req)
        outside = bool(outs) or odd is not None
    if what in ('edit', 'read') and (paths or outside):
        if outs:
            target = _real(resolve_path(outs[0], task_dir))     # справжній шлях першого виходу за межі, не сирий рядок
        elif outside:
            target = odd
        else:
            target = os.path.relpath(os.path.realpath(resolve_path(paths[0], task_dir)), os.path.realpath(task_dir))
    elif what == 'run':
        target = inp.get('command') if isinstance(inp.get('command'), str) else name
        raw_len = len(target)
    elif what == 'open':
        target = inp.get('url') if isinstance(inp.get('url'), str) else inp.get('query') if isinstance(inp.get('query'), str) else name
        raw_len = len(target)
    elif what in ('edit', 'read'):
        target = '.'
    else:
        target, full_other, raw_len = _other_text(name, inp)
    full = clean_text(target or '', TEXT_MAX) if what != 'other' else full_other
    card = {'what': what, 'target': clean_text(target or '', TARGET_MAX), 'outside': outside, 'tool': name,
            'server': server, 'toolUseId': req['tool_use_id'], 'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,
            'options': list(BUTTON_KINDS)}
    if what in ('run', 'open') or (what == 'other' and inp):
        card['full'] = full               # людина мусить бачити ВСЮ команду, перш ніж дозволити (до 4000 знаків)
        card['overflow'] = raw_len > TEXT_MAX   # довше за ліміт: людина бачить НЕ все, інтерфейс мусить це позначити
    return card


def decide(req, *, task_dir, always=()):
    """`{'route': 'auto'|'question'|'card', …}`. Міст не відмовляє: `auto` — інструмент `deai` зі списку чи «Завжди для цього» цього чату
    (лише для виклику в межах задачі); `question` — `AskUserQuestion` (розбране питання в `ask`); решта — `card` для людини."""
    always = frozenset(always or ())          # рядок не має стати перевіркою підрядка
    name = req['tool_name']
    if name == QUESTION_TOOL:
        return {'route': 'question', 'ask': parse_ask(req['input'])}
    server, tool = tool_parts(name)
    if server == AUTO_SERVER and tool in AUTO_TOOLS:
        return {'route': 'auto', 'why': 'deai'}
    if name in always and name not in NEVER_ALWAYS and not is_outside(req, task_dir):
        return {'route': 'auto', 'why': 'always'}
    return {'route': 'card', 'card': describe(req, task_dir)}


# ---------- відповіді мосту: рівно ОДИН текстовий блок MCP, без `structuredContent` ----------

def allow(updated_input):
    return {'behavior': 'allow', 'updatedInput': updated_input}


def allow_always(updated_input, tool_name):
    """Дозволити й додати правило сесії для інструмента. Лише `destination: "session"`: інші місця пишуть у файли налаштувань дизайнера."""
    if tool_name in NEVER_ALWAYS:
        raise PolicyError('bad-request')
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
    Значення варіанта — його ПЕРВІСНИЙ підпис (його claude звіряє): відповідь `answers` іде підписами; чистий `label` лише для показу. «Інше» (`custom`) є завжди."""
    raw = inp.get('questions') if isinstance(inp, dict) else None
    if not isinstance(raw, list) or not raw:
        raise PolicyError('not-a-question')
    qs, seen = [], set()
    for n, q in enumerate(raw):
        if not isinstance(q, dict) or not isinstance(q.get('question'), str):
            raise PolicyError('not-a-question')
        if q['question'] in seen:
            raise PolicyError('bad-request')       # два питання з однаковим текстом злилися б у `answers`
        seen.add(q['question'])
        opts = []
        for o in q.get('options') if isinstance(q.get('options'), list) else ():
            if isinstance(o, dict) and isinstance(o.get('label'), str):
                opts.append({'value': o['label'], 'label': clean_text(o['label'], 200), 'description': clean_text(o.get('description', ''), 500)})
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
        if isinstance(custom, str) and custom.strip():
            custom = clean_text(custom.strip(), TEXT_MAX)
            if not custom.strip():
                raise PolicyError('bad-answer')    # лишилися самі керівні знаки: порожнє «Інше»
        else:
            custom = None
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

Expected: `Ran 46 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

Every route, card, response and answer guard must be killed.

Rows (54): `auto-allows-everything`, `auto-tool-list-widened`, `auto-server-unchecked`, `always-covers-outside`, `question-through-the-file-policy`, `outside-never`, `inside-no-realpath`, `card-truncated-never`, `card-full-dropped`, `text-keeps-control-chars`, `text-uncapped`, `modes-allow-bypass`, `always-destination-widened`, `mcp-result-structured`, `request-lenient`, `answer-accepts-any-label`, `answer-single-takes-both`, `answer-multi-not-a-list`, `answer-multi-any-label`, `answer-multi-join`, `answer-other-uncleaned`, `answer-body-drops-questions`, `question-parse-lenient`, `default-mode-bypass`, `policy-other-shows-no-input`, `policy-other-never-truncated`, `policy-exitplan-not-special`, `policy-tilde-not-expanded`, `policy-tab-stripped`, `policy-card-path-not-real`, `policy-card-first-path-only`, `policy-nonstring-path-inside`, `policy-pattern-widened-to-grep`, `policy-pattern-unchecked`, `policy-pattern-dotdot-ignored`, `policy-pattern-tilde-ignored`, `policy-always-str-substring`, `policy-ask-value-cleaned`, `policy-ask-duplicate-question`, `policy-custom-empty-after-clean`, `policy-overflow-never`, `policy-overflow-from-capped-text`, `policy-inside-startswith`, `policy-inside-nul-raises`, `policy-real-nul-raises`, `policy-tool-name-leading-char-free`, `fix-policy-unreachable-drift`, `fix-mode-sets-drift-policy`, `fix-never-always-empty`, `fix-clean-text-unsliced`, `fix2-decide-always-ignores-never`, `fix2-allow-always-accepts-never`, `fix3-ellipsis-lost-after-filtering`, `fix3-ellipsis-always`.

One call per block below (at most ten rows each, in the foreground, never two at once).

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
  text-keeps-control-chars
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" text-uncapped \
  modes-allow-bypass \
  always-destination-widened \
  mcp-result-structured \
  request-lenient \
  answer-accepts-any-label \
  answer-single-takes-both \
  answer-multi-not-a-list \
  answer-multi-any-label \
  answer-multi-join
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" answer-other-uncleaned \
  answer-body-drops-questions \
  question-parse-lenient \
  default-mode-bypass \
  policy-other-shows-no-input \
  policy-other-never-truncated \
  policy-exitplan-not-special \
  policy-tilde-not-expanded \
  policy-tab-stripped \
  policy-card-path-not-real
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" policy-card-first-path-only \
  policy-nonstring-path-inside \
  policy-pattern-widened-to-grep \
  policy-pattern-unchecked \
  policy-pattern-dotdot-ignored \
  policy-pattern-tilde-ignored \
  policy-always-str-substring \
  policy-ask-value-cleaned \
  policy-ask-duplicate-question \
  policy-custom-empty-after-clean
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" policy-overflow-never \
  policy-overflow-from-capped-text \
  policy-inside-startswith \
  policy-inside-nul-raises \
  policy-real-nul-raises \
  policy-tool-name-leading-char-free \
  fix-policy-unreachable-drift \
  fix-mode-sets-drift-policy \
  fix-never-always-empty \
  fix-clean-text-unsliced
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fix2-decide-always-ignores-never \
  fix2-allow-always-accepts-never \
  fix3-ellipsis-lost-after-filtering \
  fix3-ellipsis-always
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


Two halves of one bridge. **In the canvas process:** `Waits` is the registry of open asks (`open(kind, meta, closed_body)` → an item you can `wait()` on, `answer(key, body)`, `cancel_all(body, close=False)` answers every open ask at once, `reopen()`), and `Secret` is the per-chat secret (`new` at each spawn, `revoke` at stop/exit, constant-time `check`). A wait has NO timeout of its own: a designer may think for an hour. **In the `claude` process tree:** `bin/deai-permission-mcp.py` is a stdio MCP server with one tool, `approve`; `claude` starts it from `--mcp-config` and passes the environment `DEAI_PORT`, `DEAI_CHAT`, `DEAI_BRIDGE_SECRET` (set by the runner, Task 8). A call posts `{tool_name, input, tool_use_id}` to `http://127.0.0.1:<port>/api/agent/bridge` (the route itself is plan A2) with headers `X-Deai-Chat` and `X-Deai-Bridge-Secret`, blocks with no read timeout, and returns the body as exactly one MCP text block. ANY failure (no env, connection refused, non-200, not JSON, an unknown `behavior`) is a **deny** with the fixed text «Deai could not ask the designer»: a failing bridge must never become an allow. Calls run on their own threads so two asks do not block each other. Reads are bounded: a stdin line over `MAX` (20 MB) is drained and dropped (the call is denied when its id is visible in the first 512 bytes), a canvas answer is read with `read(MAX + 1)`; connecting has a 10 s timeout (`CONNECT_TIMEOUT_S`), waiting for the answer none. Two guards are accepted without a behavioural test: `hmac.compare_digest` against `==` (timing, not behaviour) and the `len(raw) > MAX` line next to `read(MAX + 1)` (a truncated JSON is a denial anyway; the read size itself is pinned by a test). **Built-code details (review rounds 7f5e37d4, 68e2c2bb, 3ce7265c).** The script finds the top-level `id` of an over-long line from the head (`HEAD_ID_RE`, which also accepts a leading `"jsonrpc":"2.0",`) or the tail (`TAIL_ID_RE`) so the call can be denied; stdin is read as UTF-8 with `errors='replace'` (one bad byte does not end the bridge); an `allow` answer without an `updatedInput` object is a deny; connections are closed; a `BrokenPipeError` on stdout is guarded; `call` catches `(OSError, ValueError)` at shutdown. The tests assert that `close()` ends the script with return code 0, that a call pending at exit is answered, and that the secret never appears in the script's output; the stubs are released by Events, never sleeps.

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
    def __init__(self, status=200, body=None, gate=None, barrier=None):
        outer = self
        self.seen, self.status, self.body, self.gate, self.barrier = [], status, body, gate, barrier

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                payload = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                outer.seen.append((self.path, self.headers.get('X-Deai-Chat'), self.headers.get('X-Deai-Bridge-Secret'), payload))
                if outer.barrier is not None:                  # відповіді віддаються, лише коли надійшли ОБИДВА запити
                    outer.barrier.wait(5)
                if outer.gate is not None:
                    outer.gate.wait(10)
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
    def __init__(self, tc, port, env=None, drop=()):
        e = dict(os.environ, DEAI_PORT=str(port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='sec-1')
        e.update(env or {})
        for k in drop:
            e.pop(k, None)
        self.p = subprocess.Popen([sys.executable, '-B', SCRIPT], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=e)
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
            self.p.wait()
            self.p.stdout.close()
            self.p.stderr.close()
            raise AssertionError('the bridge did not exit after stdin was closed')
        self.p.stdout.close()
        self.p.stderr.close()
        if self.p.returncode != 0:
            raise AssertionError(f'the bridge exited with {self.p.returncode}')

    def send(self, method, params=None, notify=False):
        self.n += 1
        msg = {'jsonrpc': '2.0', 'method': method, 'params': params or {}}
        if not notify:
            msg['id'] = self.n
        self.p.stdin.write((json.dumps(msg) + '\n').encode('utf-8'))
        self.p.stdin.flush()
        return self.n

    def read(self):
        return json.loads(self.p.stdout.readline().decode('utf-8'))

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
        s.p.stdin.write(b'not json\n\n[1]\n')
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
        gate = threading.Event()
        c = Canvas(gate=gate)
        self.addCleanup(c.stop)
        self.addCleanup(gate.set)
        s = Server(self, c.port)
        threading.Timer(1.3, gate.set).start()            # людина «думає» довше за будь-який тайм-аут у 1 с
        r = s.call({'tool_name': 'Write', 'input': {}})
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'allow')

    def test_parallel_calls_do_not_block_each_other(self):
        c = Canvas(barrier=threading.Barrier(2))          # відповідь дадуть, лише коли надійдуть ОБИДВА запити: послідовний міст не дійде до другого
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        a, b = s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'A', 'input': {}}}), s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'B', 'input': {}}})
        rs = [s.read(), s.read()]
        self.assertEqual({r['id'] for r in rs}, {a, b})
        self.assertEqual([json.loads(r['result']['content'][0]['text'])['behavior'] for r in rs], ['allow', 'allow'])

    def test_anything_but_a_clean_answer_is_a_denial_never_an_allow(self):
        DENY = {'behavior': 'deny', 'message': 'Deai could not ask the designer'}
        for status, body in ((403, {'ok': False, 'error': 'bridge-secret'}), (500, {'behavior': 'allow', 'updatedInput': {}}), (200, b'not json'), (200, {'behavior': 'maybe'}),
                             (200, {'nobehavior': 1}), (200, [1]), (200, {'behavior': 'allow'}), (200, {'behavior': 'allow', 'updatedInput': 'x'}),
                             (200, {'behavior': 'allow', 'updatedInput': [1]})):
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
        s = Server(self, port, drop=('DEAI_PORT', 'DEAI_CHAT', 'DEAI_BRIDGE_SECRET'))
        self.assertEqual(json.loads(s.call({'tool_name': 'Write', 'input': {}})['result']['content'][0]['text'])['behavior'], 'deny')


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
                return type('R', (), {'status': 200, 'read': lambda s, n=None: (seen.setdefault('read', n), b'{"behavior":"allow","updatedInput":{}}')[1]})()

            def close(self):
                seen['closed'] = seen.get('closed', 0) + 1
        self.mod.http.client.HTTPConnection = Conn
        self.addCleanup(setattr, self.mod.http.client, 'HTTPConnection', __import__('http.client').client.HTTPConnection)
        with mock_env(DEAI_PORT='1', DEAI_CHAT='a', DEAI_BRIDGE_SECRET='s'):
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
        self.assertEqual((seen['timeout'], seen['after'], seen['read']), (self.mod.CONNECT_TIMEOUT_S, None, self.mod.MAX + 1))
        self.assertLessEqual(self.mod.CONNECT_TIMEOUT_S, 10)

    def test_the_connection_is_closed_on_success_and_on_failure(self):
        closed = []

        class Conn:
            fail = False

            def __init__(self, host, port, timeout=None):
                self.sock = type('S', (), {'settimeout': lambda s, v: None})()

            def connect(self):
                if Conn.fail:
                    raise OSError('refused')

            def request(self, *a):
                pass

            def getresponse(self):
                return type('R', (), {'status': 200, 'read': lambda s, n=None: b'{"behavior":"allow","updatedInput":{}}'})()

            def close(self):
                closed.append(1)
        self.mod.http.client.HTTPConnection = Conn
        self.addCleanup(setattr, self.mod.http.client, 'HTTPConnection', __import__('http.client').client.HTTPConnection)
        with mock_env(DEAI_PORT='1', DEAI_CHAT='a', DEAI_BRIDGE_SECRET='s'):
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
            Conn.fail = True
            self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})
        self.assertEqual(len(closed), 2)

    def _run(self, text):
        old = self.mod.sys.stdin
        self.mod.sys.stdin = io.StringIO(text)
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin = old

    def test_an_overlong_line_with_its_id_last_is_denied_by_that_id(self):
        self.mod.MAX = 200
        big = json.dumps({'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'input': {'x': 'y' * 700}}}, 'jsonrpc': '2.0', 'id': 9})
        self._run(big + '\n' + json.dumps({'jsonrpc': '2.0', 'id': 10, 'method': 'ping'}) + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9, 10])
        self.assertEqual(json.loads(self.sent[0]['result']['content'][0]['text'])['behavior'], 'deny')

    def test_the_tail_is_kept_across_chunks_even_when_the_last_chunk_is_tiny(self):
        self.mod.MAX = 200
        n = 700
        while True:                                        # довжина рядка без \n = 201 + 200k: останній шматок це лише \n
            body = json.dumps({'method': 'tools/call', 'params': {'x': 'y' * n}, 'jsonrpc': '2.0', 'id': 9})
            if len(body) % 200 == 1:
                break
            n += 1
        self._run(body + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9])

    def test_a_nested_id_in_the_head_is_never_taken_for_the_call_id(self):
        self.mod.MAX = 200
        big = json.dumps({'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'input': {'id': 7, 'x': 'y' * 700}}}, 'jsonrpc': '2.0', 'id': 9})
        self._run(big + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9])
        self.sent.clear()
        nested_only = json.dumps({'method': 'tools/call', 'params': {'arguments': {'input': {'id': 7, 'x': 'y' * 700}}}})
        self._run(nested_only + '\n')
        self.assertEqual(self.sent, [], 'без id на верхньому рівні нікому нічого не відповідаємо')
        tail_nested = json.dumps({'method': 'tools/call', 'params': {'arguments': {'input': {'x': 'y' * 700, 'id': 7}}}})
        self._run(tail_nested + '\n')
        self.assertEqual(self.sent, [], 'id у кінці, але вкладений: не відповідаємо')

    def test_a_nested_object_ending_in_an_id_does_not_steal_the_deny_of_an_overlong_call(self):
        self.mod.MAX = 200
        line = ('{"method": "tools/call", "jsonrpc": "2.0", "params": {"name": "approve", "arguments": {"input": {"x": "' + 'y' * 700 + '", "id": 99}}}, "id": 9}')
        self.assertTrue(line.endswith('"id": 99}}}, "id": 9}'))
        self._run(line + '\n')
        self.assertEqual([m['id'] for m in self.sent], [9])
        self.assertEqual(json.loads(self.sent[0]['result']['content'][0]['text'])['behavior'], 'deny')

    def test_stdio_is_switched_to_utf8_with_unix_newlines(self):
        calls = {}

        def spy(name, base):
            class S(base):
                def reconfigure(self, **kw):
                    calls[name] = kw
            return S

        old_in, old_out = self.mod.sys.stdin, self.mod.sys.stdout
        self.mod.sys.stdin, self.mod.sys.stdout = spy('in', io.StringIO)(''), spy('out', io.StringIO)()
        try:
            self.mod.main()
        finally:
            self.mod.sys.stdin, self.mod.sys.stdout = old_in, old_out
        self.assertEqual(calls, {'in': {'encoding': 'utf-8', 'errors': 'replace'}, 'out': {'encoding': 'utf-8', 'newline': '\n'}})

    def test_a_write_to_a_gone_client_is_swallowed(self):
        def broken(obj):
            raise BrokenPipeError('gone')
        self.mod.send = broken
        self.mod.ask_canvas = lambda a: self.mod.deny_text()
        self.mod.call(1, {'arguments': {}})                # не кидає: інакше потік-демон падає з трасуванням

    def test_a_write_after_stdout_was_closed_is_swallowed(self):
        def closed(obj):
            raise ValueError('I/O operation on closed file')
        self.mod.send = closed
        self.mod.ask_canvas = lambda a: self.mod.deny_text()
        self.mod.call(1, {'arguments': {}})

    def test_an_allow_without_a_dict_updated_input_is_a_denial(self):
        for body in ({'behavior': 'allow'}, {'behavior': 'allow', 'updatedInput': None}, {'behavior': 'allow', 'updatedInput': 'x'}):
            c = Canvas(body=body)
            with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
                out = json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}}))
            c.stop()
            self.assertEqual(out['behavior'], 'deny', body)
        c = Canvas(body={'behavior': 'deny', 'message': 'no'})
        with mock_env(DEAI_PORT=str(c.port), DEAI_CHAT='a-1', DEAI_BRIDGE_SECRET='s'):
            self.assertEqual(json.loads(self.mod.ask_canvas({'tool_name': 'Write', 'input': {}})), {'behavior': 'deny', 'message': 'no'})
        c.stop()


class Process(unittest.TestCase):
    def test_closing_stdin_ends_the_process_even_with_a_call_nobody_answers(self):
        import socket
        srv = socket.socket()
        srv.bind(('127.0.0.1', 0))
        srv.listen(1)
        self.addCleanup(srv.close)
        got = threading.Event()
        held = []

        def accept():
            conn, _ = srv.accept()
            held.append(conn)
            conn.recv(65536)
            got.set()
        threading.Thread(target=accept, daemon=True).start()
        self.addCleanup(lambda: [c.close() for c in held])
        s = Server(self, srv.getsockname()[1])
        s.send('tools/call', {'name': 'approve', 'arguments': {'tool_name': 'Write', 'input': {}}})
        self.assertTrue(got.wait(5), 'запит дійшов до «канваса», який мовчить')
        s.p.stdin.close()
        self.assertEqual(s.p.wait(3), 0)

    def test_a_failing_canvas_never_puts_the_secret_on_stdout_or_stderr(self):
        secret = 'sec-LEAK-CHECK-9f3a7c'
        c = Canvas()
        dead = c.port
        c.stop()
        for target in (dead, None):
            canvas = Canvas(status=500, body={'behavior': 'allow', 'updatedInput': {}}) if target is None else None
            s = Server(self, target if target is not None else canvas.port, {'DEAI_BRIDGE_SECRET': secret})
            r = s.call({'tool_name': 'Write', 'input': {}})
            self.assertEqual(json.loads(r['result']['content'][0]['text'])['behavior'], 'deny')
            s.p.stdin.close()
            out, err = s.p.stdout.read(), s.p.stderr.read()
            s.p.wait(5)
            self.assertNotIn(secret.encode(), out + err)
            self.assertNotIn(secret, json.dumps(r))
            if canvas:
                canvas.stop()


class Utf8Stdio(unittest.TestCase):
    def test_a_malformed_stdin_byte_does_not_end_the_bridge(self):
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port)
        bad = b'{"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "approve", "arguments": {"tool_name": "Write", "input": {"t": "a\xffb"}}}}\n'
        s.p.stdin.write(bad)
        s.p.stdin.flush()
        r = s.read()
        self.assertEqual(r['id'], 4)
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['updatedInput'], {'t': 'a\ufffdb'})
        s.send('ping')
        self.assertEqual(s.read()['result'], {})
        self.assertIsNone(s.p.poll(), 'міст живий')

    def test_non_ascii_round_trips_under_the_c_locale(self):
        text = 'Запис «ґанок» ✓ — тест'
        c = Canvas()
        self.addCleanup(c.stop)
        s = Server(self, c.port, {'LC_ALL': 'C', 'LANG': 'C', 'PYTHONUTF8': '0', 'PYTHONCOERCECLOCALE': '0'}, drop=('PYTHONIOENCODING', 'LC_CTYPE'))
        s.p.stdin.write((json.dumps({'jsonrpc': '2.0', 'id': 5, 'method': 'tools/call', 'params': {'name': 'approve', 'arguments': {'tool_name': 'Write', 'input': {'t': text}}}}, ensure_ascii=False) + '\n').encode('utf-8'))
        s.p.stdin.flush()
        r = s.read()
        self.assertEqual(json.loads(r['result']['content'][0]['text'])['updatedInput'], {'t': text})
        self.assertEqual(c.seen[0][3]['input']['t'], text)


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
ID = r'"id"\s*:\s*(-?\d+|"[^"\\]{1,64}")'
HEAD_ID_RE = re.compile(r'^\{\s*(?:"jsonrpc"\s*:\s*"2\.0"\s*,\s*)?' + ID)        # id першим полем верхнього рівня (після необовʼязкового jsonrpc)
TAIL_ID_RE = re.compile(ID + r'\s*\}\s*$')       # id останнім полем верхнього рівня (SDK може писати method, params, jsonrpc, id)
HEAD_LEN, TAIL_LEN = 512, 256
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
    conn = None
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
        obj = json.loads(text)
        if resp.status != 200 or not isinstance(obj, dict) or obj.get('behavior') not in ('allow', 'deny'):
            return deny_text()
        if obj['behavior'] == 'allow' and not isinstance(obj.get('updatedInput'), dict):   # дозвіл без updatedInput claude не прийме: це відмова
            return deny_text()
        return text
    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова
        return deny_text()
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:  # noqa: BLE001
                pass


def call(mid, params):
    args = params.get('arguments') if isinstance(params, dict) and isinstance(params.get('arguments'), dict) else {}
    try:
        send({'jsonrpc': '2.0', 'id': mid, 'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}]}})
    except (OSError, ValueError):             # `claude` уже пішов (розірваний канал чи закритий stdout при завершенні): відповідати нікому
        pass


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


def too_long(head, tail):
    """Рядок довший за `MAX`: решту вичитано й відкинуто (лишено лише початок і кінець). Відмовою відповідаємо, тільки коли id видно на верхньому
    рівні: першим полем (можливо після `jsonrpc`) у початку або останнім у кінці. Обмеження: id посередині довгого рядка не знайти, тоді рядок мовчки відкидається."""
    m = HEAD_ID_RE.search(head[:HEAD_LEN]) or TAIL_ID_RE.search(tail)
    if m:
        send({'jsonrpc': '2.0', 'id': json.loads(m.group(1)), 'result': {'content': [{'type': 'text', 'text': deny_text()}]}})


def main():
    for stream, opts in ((sys.stdin, {'encoding': 'utf-8', 'errors': 'replace'}), (sys.stdout, {'encoding': 'utf-8', 'newline': '\n'})):
        if hasattr(stream, 'reconfigure'):    # Windows і C-локаль: інакше не-ASCII ламає протокол
            stream.reconfigure(**opts)
    while True:
        line = sys.stdin.readline(MAX + 1)
        if not line:
            break
        if len(line) > MAX:
            head, tail = line[:HEAD_LEN], line[-TAIL_LEN:]
            while line and not line.endswith('\n'):
                line = sys.stdin.readline(MAX)
                tail = (tail + line)[-TAIL_LEN:]
            too_long(head, tail)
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

Make the script executable (the runner starts it through `python3`, but the repo keeps `bin/` scripts executable; this is the one step that sets a file mode, not content):

```bash
chmod +x bin/deai-permission-mcp.py
```

Register it as an internal tool, because it is started by `claude` itself and is not a tool for agents or people. Append one line to `docs/agents/_internal.txt` (the file ends with a newline; the line is added without a blank line before it):

**Append lines: `docs/agents/_internal.txt`**

```text
bin/deai-permission-mcp.py — the stdio permission bridge that `claude` itself starts from the agent-mode MCP config (not a tool for agents or people)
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

Expected: `Ran 33 tests ... OK` (8 registry tests and 25 MCP tests; the MCP tests start the real script as a subprocess against a loopback stub on port 0).

- [ ] **Step 5: Mutation proof (full strictness)**

The secret, the failure-is-deny rule, the no-timeout rule, the one-text-block rule and the registry guards must be killed.

Rows (34): `bridge-secret-any`, `bridge-secret-never-revoked`, `bridge-secret-reused`, `bridge-cancel-leaves-asks-waiting`, `bridge-answer-twice`, `bridge-closed-registry-ignored`, `bridge-wait-times-out-by-itself`, `mcp-allows-on-failure`, `mcp-status-unchecked`, `mcp-behavior-unchecked`, `mcp-own-timeout`, `mcp-calls-serial`, `mcp-secret-not-sent`, `mcp-two-blocks`, `mcp-wrong-tool-accepted`, `mcp-stdin-unbounded`, `mcp-answer-unbounded`, `mcp-connect-without-timeout`, `mcp-long-line-call-not-denied`, `mcp-long-line-id-anywhere`, `mcp-long-line-tail-ignored`, `mcp-long-line-tail-not-kept`, `mcp-long-line-tail-unanchored`, `mcp-call-threads-block-exit`, `mcp-conn-not-closed`, `mcp-stdout-not-utf8`, `mcp-stdin-not-utf8`, `mcp-stdin-strict-decoding`, `mcp-send-oserror-uncaught`, `mcp-send-valueerror-uncaught`, `mcp-allow-without-updated-input`, `mcp-leaks-secret-on-failure`, `fix-script-deny-text-drift`, `fix-script-result-shape-drift`.

One call per block below (at most ten rows each, in the foreground, never two at once).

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
  mcp-behavior-unchecked
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" mcp-own-timeout \
  mcp-calls-serial \
  mcp-secret-not-sent \
  mcp-two-blocks \
  mcp-wrong-tool-accepted \
  mcp-stdin-unbounded \
  mcp-answer-unbounded \
  mcp-connect-without-timeout \
  mcp-long-line-call-not-denied \
  mcp-long-line-id-anywhere
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" mcp-long-line-tail-ignored \
  mcp-long-line-tail-not-kept \
  mcp-long-line-tail-unanchored \
  mcp-call-threads-block-exit \
  mcp-conn-not-closed \
  mcp-stdout-not-utf8 \
  mcp-stdin-not-utf8 \
  mcp-stdin-strict-decoding \
  mcp-send-oserror-uncaught \
  mcp-send-valueerror-uncaught
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" mcp-allow-without-updated-input \
  mcp-leaks-secret-on-failure \
  fix-script-deny-text-drift \
  fix-script-result-shape-drift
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


Two small JSON files under `DEAI_HOME`: `agent.json` (decision 7: the defaults for new chats: provider, `model`, `effort`, `mode`; the `fast` option is gone from stage A) and `agent/chats.json` (the chat index, keyed by chat id; the field that used to be `acpSession` is now `sessionId`, the id `claude` reports in `system/init`). Writes go through the repo's `atomic_write_json` (temp file and rename; it does not fsync), the directory is 0700, a corrupt file reads as empty, unknown fields are dropped, previews are capped and cleaned with `agent_policy.clean_text`, the index is scoped by space and task, and a stored mode outside `MODE_VALUES` falls back to the default. Model, effort and session id must match `agent_stream.VALUE_RE` (a value like `--x` would make every new chat fail in `build_flags`), in the defaults, when reading `agent.json` and in `ChatIndex.update`. The index record also keeps `always`: the tool names of the «Завжди для цього» rule (`clean_always`: `TOOL_NAME_RE`, no repeats, at most `ALWAYS_MAX` = 50); the hub of plan A2 writes it back when the chat's rule set changes and passes it as `ChatSpec.always` when the chat is opened again. **Built-code details (review rounds b53b83dc, 3ce7265c, f86a81e1, 94b7aa62).** Every index row is normalised on read (`_all`): a row without a string `id` matching `CHAT_ID_RE`, or with a non-string `space`, `task` or `provider`, is dropped; `createdAt`/`updatedAt` are ints (not bool) or 0; `mode` is a string in `MODE_VALUES` or the default; `model`, `effort` and `sessionId` match `VALUE_RE` or are `None`; `always` goes through `clean_always`; `title` is the FIRST line only; unknown keys are dropped, so `get()`, `list()` and `update()` never see or write a bad value. `create` validates and raises `ValueError`. Every mode check is `isinstance(m, str) and m in MODE_VALUES` (a list or dict in `agent.json` reads as the defaults; `set_mode([])` and `update(id, mode=[])` raise `ValueError`, while `update(mode=<invalid string>)` skips the field). One module-level lock serves every `Defaults` and `ChatIndex` instance. `update(title=…)` sets the title only while it is empty. The `agent/` directory is tightened to 0700. `clean_always` also drops `NEVER_ALWAYS` names.

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_store.py`:

```python
"""Умовчання нових чатів і індекс чатів (`app/agent_store.py`)."""
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'app'))
import agent_store as st  # noqa: E402
import atomic_io  # noqa: E402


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
        calls = []

        def spy(path, data, *a, **k):
            calls.append(path)
            return atomic_io.atomic_write_json(path, data, *a, **k)
        with mock.patch.object(st, 'atomic_write_json', spy):
            st.Defaults(self.home).set_mode('auto')
            st.ChatIndex(self.home).create('s', 't', 'claude', mode='plan')
        self.assertEqual(len(calls), 2)                                  # обидва сховища пишуть лише через atomic_write_json
        self.assertEqual(sorted(os.listdir(self.home)), ['agent', 'agent.json'])
        self.assertEqual(os.listdir(os.path.join(self.home, 'agent')), ['chats.json'])

    def test_an_unhashable_mode_is_not_a_crash(self):
        for bad in ([], {}):
            with open(os.path.join(self.home, 'agent.json'), 'w') as f:
                json.dump({'mode': bad}, f)
            self.assertEqual(st.Defaults(self.home).get()['mode'], 'acceptEdits')
            with self.assertRaises(ValueError):
                st.Defaults(self.home).set_mode(bad)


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

    def _write_index(self, rows):
        ix = st.ChatIndex(self.home)
        os.makedirs(os.path.dirname(ix.path), exist_ok=True)
        with open(ix.path, 'w') as f:
            json.dump({'version': 1, 'chats': rows}, f)
        return ix

    def test_a_stored_title_keeps_only_its_first_line(self):
        ix = self._write_index([{'id': 'a-0000000000a1', 'space': 's', 'task': 't', 'provider': 'claude', 'title': 'first\nsecond\nthird'}])
        self.assertEqual(ix.get('a-0000000000a1')['title'], 'first')
        ix = self._write_index([{'id': 'a-0000000000a1', 'space': 's', 'task': 't', 'provider': 'claude', 'title': '\n\n  \nlast'}])
        self.assertEqual(ix.get('a-0000000000a1')['title'].strip(), 'last')

    def test_every_row_is_normalised_on_read_and_never_written_back_dirty(self):
        good = {'id': 'a-0000000000a1', 'space': 's', 'task': 't', 'provider': 'claude', 'updatedAt': 50}
        bad = {'id': 'a-0000000000b1', 'space': 's', 'task': 't', 'provider': 'claude', 'updatedAt': 'x', 'createdAt': True, 'mode': 'bypassPermissions',
               'model': '--x', 'effort': 5, 'sessionId': '--print', 'always': 'Write', 'title': 7, 'preview': ['p'], 'bogus': 'y'}
        ix = self._write_index([good, bad, {'id': 'a-0000000000c1', 'space': ['x'], 'task': 't', 'provider': 'claude'}, {'id': 'a-0000000000d1', 'space': 's', 'task': 't'},
                                {'id': 5, 'space': 's', 'task': 't', 'provider': 'claude'}, 'junk', {'space': 's'}])
        self.assertEqual([r['id'] for r in ix.list('s', 't')], ['a-0000000000a1', 'a-0000000000b1'])                  # рядки без валідних space/task/provider/id відкинуті; сортування не падає
        row = ix.get('a-0000000000b1')
        self.assertEqual((row['updatedAt'], row['createdAt'], row['mode'], row['model'], row['effort'], row['sessionId'], row['always'], row['title'], row['preview']),
                         (0, 0, 'acceptEdits', None, None, None, [], '', ''))
        self.assertNotIn('bogus', row)
        self.assertEqual(ix.update('a-0000000000b1', preview='ok')['mode'], 'acceptEdits')
        with open(ix.path) as f:
            saved = json.load(f)['chats']
        self.assertEqual([r['id'] for r in saved], ['a-0000000000a1', 'a-0000000000b1'])
        self.assertTrue(all('bogus' not in r and r['mode'] in ('acceptEdits',) and r['model'] is None for r in saved))

    def test_create_validates_its_arguments(self):
        ix = st.ChatIndex(self.home)
        for kw in ({'space': ['s']}, {'task': 5}, {'provider': None}, {'mode': 'bypassPermissions'}, {'mode': []}, {'mode': {}}, {'mode': None},
                   {'model': '--x'}, {'effort': 'a b'}, {'model': 5}):
            args = {'space': 's', 'task': 't', 'provider': 'claude', 'mode': 'plan'}
            args.update(kw)
            with self.assertRaises(ValueError, msg=str(kw)):
                ix.create(args.pop('space'), args.pop('task'), args.pop('provider'), **args)
        self.assertEqual(ix.list('s', 't'), [])
        row = ix.create('s', 't', 'claude', mode='manual', model='sonnet', effort='high')
        self.assertEqual((row['mode'], row['model'], row['effort']), ('manual', 'sonnet', 'high'))

    def test_an_unhashable_mode_is_refused_by_update(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        for bad in ([], {}):
            self.assertEqual(ix.update(a['id'], mode=bad)['mode'], 'plan')          # як і будь-який чужий режим: поле пропущено

    def test_two_instances_on_one_home_lose_no_row(self):
        barrier = threading.Barrier(2)

        def work(n):
            ix = st.ChatIndex(self.home)
            barrier.wait()
            for _ in range(40):
                ix.create('s', 't%d' % n, 'claude', mode='plan')
        ts = [threading.Thread(target=work, args=(n,)) for n in (0, 1)]
        for t in ts:
            t.start()
        for t in ts:
            t.join()
        ix = st.ChatIndex(self.home)
        self.assertEqual((len(ix.list('s', 't0')), len(ix.list('s', 't1'))), (40, 40))

    def test_the_title_is_set_once(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertEqual(ix.update(a['id'], title='A')['title'], 'A')
        self.assertEqual(ix.update(a['id'], title='B')['title'], 'A')
        self.assertEqual(ix.update(a['id'], preview='p')['title'], 'A')

    def test_a_loose_existing_directory_is_tightened(self):
        os.makedirs(os.path.join(self.home, 'agent'))
        os.chmod(os.path.join(self.home, 'agent'), 0o755)
        st.ChatIndex(self.home).create('s', 't', 'claude', mode='plan')
        self.assertEqual(oct(os.stat(os.path.join(self.home, 'agent')).st_mode & 0o777), '0o700')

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
        with open(ix.path, 'w') as f:
            f.write('{not json')
        self.assertEqual(ix.list('s', 't'), [])
        self.assertEqual(ix.create('s', 't', 'claude', mode='plan')['space'], 's')


class ChatIdShape(Base):
    def test_created_ids_match_the_shape_and_other_ids_are_dropped_on_read(self):
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        self.assertTrue(st.CHAT_ID_RE.fullmatch(a['id']), a['id'])
        self.assertEqual(st.CHAT_ID_RE.pattern, 'a-[0-9a-f]{12}')
        rows = json.load(open(ix.path))['chats']
        for bad in ('../x', 'a-test', 'a-' + 'G' * 12, ''):
            rows.append(dict(a, id=bad))
        with open(ix.path, 'w') as f:
            json.dump({'version': 1, 'chats': rows}, f)
        self.assertEqual([r['id'] for r in ix.list('s', 't')], [a['id']])
        self.assertIsNone(ix.get('../x'))


class NeverAlways(Base):
    def test_the_plan_exit_is_cleaned_out_of_any_always_list(self):
        self.assertEqual(st.clean_always(['ExitPlanMode', 'Write', 'ExitPlanMode']), ['Write'])
        ix = st.ChatIndex(self.home)
        a = ix.create('s', 't', 'claude', mode='plan')
        rows = json.load(open(ix.path))['chats']
        rows[0]['always'] = ['ExitPlanMode', 'Bash']
        with open(ix.path, 'w') as f:
            json.dump({'version': 1, 'chats': rows}, f)
        self.assertEqual(ix.get(a['id'])['always'], ['Bash'])
        self.assertEqual(ix.update(a['id'], always=['ExitPlanMode', 'Edit'])['always'], ['Edit'])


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
import re
import threading
import time
import uuid

import agent_policy
import agent_stream
from atomic_io import atomic_write_json

PROVIDERS = ('claude',)
OPTION_KEYS = ('model', 'effort')
PREVIEW_MAX = 120
CHAT_ID_RE = re.compile(r'a-[0-9a-f]{12}')       # рівно те, що робить `ChatIndex.create`
ALWAYS_MAX = 50                       # правил «Завжди для цього» на чат
TITLE_MAX = 80
_LOCK = threading.Lock()              # один на всі екземпляри: хаб може створити їх кілька, а записи рідкісні


def _mode_ok(m):
    return isinstance(m, str) and m in agent_policy.MODE_VALUES        # нехешований режим (`[]`, `{}`) — не збій, а відмова


def _value_ok(v):
    return isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v) is not None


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
        self._lock = _LOCK

    def get(self):
        raw = _read(self.path, {})
        mode = raw.get('mode') if _mode_ok(raw.get('mode')) else agent_policy.DEFAULT_MODE
        provs = {}
        for pid, o in (raw.get('providers') or {}).items() if isinstance(raw.get('providers'), dict) else ():
            if pid in PROVIDERS and isinstance(o, dict):
                provs[pid] = {k: o[k] for k in OPTION_KEYS if isinstance(o.get(k), str) and agent_stream.VALUE_RE.fullmatch(o[k])}
        return {'version': 1, 'mode': mode, 'providers': provs}

    def _put(self, doc):
        os.makedirs(os.path.dirname(self.path), mode=0o700, exist_ok=True)
        atomic_write_json(self.path, doc)

    def set_mode(self, mode):
        if not _mode_ok(mode):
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
        if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n) and n not in agent_policy.NEVER_ALWAYS and n not in out:
            out.append(n)
    return out[:ALWAYS_MAX]


class ChatIndex:
    """`<DEAI_HOME>/agent/chats.json`: `{version, chats: [{id, space, task, provider, sessionId, title, createdAt, updatedAt, preview, model, effort, mode, always}]}`."""

    def __init__(self, home, clock=time.time):
        self.path = os.path.join(home, 'agent', 'chats.json')
        self._lock = _LOCK
        self._clock = clock

    def _all(self):
        raw = _read(self.path, {})
        rows = raw.get('chats') if isinstance(raw.get('chats'), list) else []
        return [n for n in (self._norm(r) for r in rows) if n is not None]

    @staticmethod
    def _norm(r):
        """Рядок індексу з диска не довіряємо: перебудований лише зі знайомих ключів; без валідних id/space/task/provider — відкинуто."""
        if not isinstance(r, dict) or any(not isinstance(r.get(k), str) for k in ('id', 'space', 'task', 'provider')) or not CHAT_ID_RE.fullmatch(r['id']):
            return None
        num = lambda v: v if isinstance(v, int) and not isinstance(v, bool) else 0  # noqa: E731
        return {'id': r['id'], 'space': r['space'], 'task': r['task'], 'provider': r['provider'],
                'sessionId': r['sessionId'] if _value_ok(r.get('sessionId')) else None,
                'title': agent_policy.clean_text(r['title'].strip().splitlines()[0] if r['title'].strip() else '', TITLE_MAX) if isinstance(r.get('title'), str) else '',
                'createdAt': num(r.get('createdAt')), 'updatedAt': num(r.get('updatedAt')),
                'preview': agent_policy.clean_text(r['preview'], PREVIEW_MAX) if isinstance(r.get('preview'), str) else '',
                'model': r['model'] if _value_ok(r.get('model')) else None, 'effort': r['effort'] if _value_ok(r.get('effort')) else None,
                'mode': r['mode'] if _mode_ok(r.get('mode')) else agent_policy.DEFAULT_MODE, 'always': clean_always(r.get('always'))}

    def _save(self, rows):
        d = os.path.dirname(self.path)
        os.makedirs(d, mode=0o700, exist_ok=True)
        os.chmod(d, 0o700)                    # тека могла існувати вільнішою
        atomic_write_json(self.path, {'version': 1, 'chats': rows})

    def list(self, space, task):
        """Чати задачі, свіжі першими."""
        rows = [r for r in self._all() if r.get('space') == space and r.get('task') == task]
        return sorted(rows, key=lambda r: r.get('updatedAt') or 0, reverse=True)

    def get(self, chat_id):
        return next((r for r in self._all() if r['id'] == chat_id), None)

    def create(self, space, task, provider, *, mode, model=None, effort=None):
        if not all(isinstance(v, str) for v in (space, task, provider)) or not _mode_ok(mode) \
                or any(v is not None and not _value_ok(v) for v in (model, effort)):
            raise ValueError('bad-chat')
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
                    if row['title']:
                        continue                  # назва ставиться один раз
                    v = agent_policy.clean_text(str(v or '').strip().splitlines()[0] if str(v or '').strip() else '', TITLE_MAX)
                elif k == 'always':
                    v = clean_always(v)
                elif k == 'mode':
                    if not _mode_ok(v):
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

Expected: `Ran 24 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

The mode, option and field whitelists, the task scoping and the preview cap must be killed; `default-mode-bypass` guards `DEFAULT_MODE` in `agent_policy.py`, so it is run with Task 4 (the store only consumes the default). The rows are listed once, by the file they mutate.

Rows (33): `defaults-accept-any-mode`, `defaults-accept-any-option`, `defaults-fast-option-back`, `index-writes-unknown-fields`, `index-list-crosses-tasks`, `store-get-trusts-file-mode`, `store-preview-uncapped`, `store-title-multiline-kept-on-read`, `store-option-length-only`, `store-update-flag-values`, `store-update-bad-mode`, `store-always-unchecked`, `store-always-uncapped`, `store-rows-trusted-on-read`, `store-norm-key-types-unchecked`, `store-norm-int-unchecked`, `store-norm-bool-is-int`, `store-norm-mode-unchecked`, `store-norm-model-unchecked`, `store-norm-session-unchecked`, `store-norm-always-unchecked`, `store-norm-preview-uncleaned`, `store-create-unvalidated`, `store-create-mode-unchecked`, `store-create-model-unchecked`, `store-create-types-unchecked`, `store-mode-unhashable-crash`, `store-lock-per-instance`, `store-title-overwritten`, `store-dir-not-tightened`, `fix-chat-id-re-loose`, `fix-store-norm-id-shape-unchecked`, `fix2-clean-always-keeps-plan-exit`.

One call per block below (at most ten rows each, in the foreground, never two at once).

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" defaults-accept-any-mode \
  defaults-accept-any-option \
  defaults-fast-option-back \
  index-writes-unknown-fields \
  index-list-crosses-tasks \
  store-get-trusts-file-mode \
  store-preview-uncapped \
  store-title-multiline-kept-on-read \
  store-option-length-only \
  store-update-flag-values
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" store-update-bad-mode \
  store-always-unchecked \
  store-always-uncapped \
  store-rows-trusted-on-read \
  store-norm-key-types-unchecked \
  store-norm-int-unchecked \
  store-norm-bool-is-int \
  store-norm-mode-unchecked \
  store-norm-model-unchecked \
  store-norm-session-unchecked
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" store-norm-always-unchecked \
  store-norm-preview-uncleaned \
  store-create-unvalidated \
  store-create-mode-unchecked \
  store-create-model-unchecked \
  store-create-types-unchecked \
  store-mode-unhashable-crash \
  store-lock-per-instance \
  store-title-overwritten \
  store-dir-not-tightened
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fix-chat-id-re-loose \
  fix-store-norm-id-shape-unchecked \
  fix2-clean-always-keeps-plan-exit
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


What «Тут» needs to know before it starts: is there a `claude`, which version, is the designer logged in. `find_claude` looks on `PATH`, then in the usual install places, then asks a login shell (`zsh -lic 'command -v claude'`, 15 s limit, an absolute executable path only). The result is cached for 60 s with the probe; `snapshot(fresh=True)` looks again. `claude --version` and `claude auth status` run with the clean environment plus the claude directory first on `PATH`. The snapshot carries ONLY `loggedIn` and `authMethod` from the auth output: never the email or organisation. States: `ready`, `no-claude`, `not-logged-in`, `error`. A version other than the tested one (`2.1.336`) is a `warning` (`newer` or `older`), never a block. The test seam `DEAI_AGENT_CLAUDE_CMD` (a JSON argv) replaces `claude` only when `isolation.isolated()`; with the seam the snapshot is `ready` without probing. On Windows (`sys.platform` starts with `win`) the snapshot is `{state: 'error', ready: False, reason: 'platform', …}` and nothing runs (process groups, SIGINT and `ps` are POSIX-only); plan A3 maps `reason: 'platform'` to its text. `busy=` is kept as the sensor the hub (plan A2) passes; stage A does not use it. **Built-code details (review rounds 56bffa12, 388dc33a, f86a81e1).** A `which` hit counts only when it is an absolute, existing, executable file (`./claude` or a bare `claude` from a `PATH` that holds `.` or an empty entry falls through to the candidates), `which` gets the injected `PATH`, and a login-shell hit must also be a file. Every probe and the login shell run with `stdin=DEVNULL`; the login shell runs in its own session and a timeout kills the whole group (`killpg`, guarded against `ProcessLookupError` and `PermissionError`), so nothing `.zshrc` started is left; undecodable output is replaced; a second `communicate` timeout kills, closes the pipes and waits. A failed `claude auth status` probe keeps `ready` true with `auth.state: 'unknown'` on purpose (the turn then shows `claude`'s own error; plan A3 must show it as unknown). Concurrent readers of a stale cache may each probe (bounded, never under a lock; a later result may replace an earlier one). `snapshot()` returns copies. `launch_argv()` and `claude_path()` return `None` on Windows. With the test seam in effect the snapshot adds `seam: True` (the state stays visible; the gate itself is unchanged).

- [ ] **Step 1: Write the tests first**

Create `tests/test_agent_runtime.py`:

```python
"""Середовище режиму агента (`app/agent_runtime.py`): `claude`, версія, вхід — без мережі й без справжніх програм."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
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
        os.makedirs(os.path.join(self.tmp, 'bin'))
        self.claude = os.path.join(self.tmp, 'bin', 'claude')
        open(self.claude, 'w').write('#!/bin/sh\n')
        os.chmod(self.claude, 0o755)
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
        args = dict(run=self.fake_run, environ={'PATH': '/usr/bin', 'ANTHROPIC_API_KEY': 'k', 'HOME': self.tmp}, which=lambda n, path=None: self.claude,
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
        self.assertEqual(snap['claude'], {'found': True, 'path': self.claude, 'version': '2.1.336', 'tested': '2.1.336'})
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
        self.assertEqual(self.runtime(which=lambda n, path=None: None).snapshot()['state'], 'no-claude')
        self.assertFalse(self.runtime(which=lambda n, path=None: None).snapshot()['ready'])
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
        probes = [c for c in self.calls if c[0][0] == self.claude]
        self.assertEqual([c[0][1:] for c in probes], [['--version'], ['auth', 'status']])
        for argv, env in probes:
            self.assertIsNotNone(env, argv)
            self.assertFalse([k for k in env if k.startswith('ANTHROPIC_')], argv)
            self.assertEqual((env['HOME'], env['PATH'].split(':')[0]), (self.tmp, os.path.dirname(self.claude)))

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

        def which(name, path=None):
            seen.append(name)
            return self.claude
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
        self.assertEqual(self.runtime(which=lambda n, path=None: None, claude_candidates=('/nonexistent/claude', c)).find_claude(), c)
        sh = []
        r = self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: sh.append(n) or c)
        self.assertEqual((r.find_claude(), sh), (c, ['claude']))
        old = os.getcwd()
        os.chdir(d)                                                  # тут `claude` існує й виконуваний: відносний шлях спрацював би, якби його не відсікали
        self.addCleanup(os.chdir, old)
        self.assertIsNone(self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: 'claude').find_claude())
        self.assertIsNone(self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: '/nonexistent/claude').find_claude())
        self.assertIsNone(self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: d).find_claude(), 'каталог має X_OK, але не файл')

    def test_the_login_shell_is_asked_the_right_question_with_a_15_second_limit(self):
        seen = []
        r = rt.Runtime(run=lambda argv, timeout, env=None, cwd=None: (seen.append((argv, timeout)), (0, 'noise\n/x/claude\n', ''))[1], environ={})
        self.assertEqual(r._login_shell('claude'), '/x/claude')
        self.assertEqual(seen, [(['zsh', '-lic', 'command -v claude'], 15)])

    def test_launch_argv_and_claude_path(self):
        r = self.runtime()
        self.assertEqual((r.launch_argv(), r.claude_path()), ([self.claude], self.claude))
        self.assertIsNone(self.runtime(which=lambda n, path=None: None).launch_argv())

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

    def test_a_failed_auth_probe_keeps_ready_with_auth_unknown(self):
        # свідомо: не змогли спитати про вхід — це не «розлогінений»; хід покаже власну помилку `claude`, а `auth.state` лишається 'unknown' (інтерфейс показує як є)
        self.auth = (None, '', '')
        snap = self.runtime().snapshot()
        self.assertEqual((snap['state'], snap['ready'], snap['auth']), ('ready', True, {'state': 'unknown', 'method': None}))

    def test_the_snapshot_hands_out_copies_not_the_cache(self):
        r = self.runtime()
        s = r.snapshot()
        s['auth']['state'] = 'hacked'
        s['claude']['path'] = 'hacked'
        again = r.snapshot()
        self.assertEqual(again['auth']['state'], 'logged-in')
        self.assertEqual(again['claude']['path'], self.claude)

    def test_which_gets_the_injected_path_not_the_real_one(self):
        seen = []

        def which(name, path=None):
            seen.append(path)
            return self.claude
        self.runtime(environ={'PATH': '/injected/bin', 'HOME': self.tmp}, which=which).find_claude()
        self.assertEqual(seen, ['/injected/bin'])

    def test_a_relative_or_non_file_which_hit_is_never_run(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        c = os.path.join(d, 'claude')
        open(c, 'w').write('#!/bin/sh\n')
        os.chmod(c, 0o755)
        old = os.getcwd()
        os.chdir(d)                                                  # у cwd є виконуваний `claude`: відносний збіг (`.` у PATH) спрацював би
        self.addCleanup(os.chdir, old)
        for hit in ('claude', './claude'):
            r = self.runtime(which=lambda n, path=None, h=hit: h)
            self.assertIsNone(r.find_claude(), hit)
            self.assertEqual(self.calls, [])
        self.assertIsNone(self.runtime(which=lambda n, path=None: d).find_claude(), 'каталог має X_OK, але не файл')
        self.assertEqual(self.runtime(which=lambda n, path=None: 'claude', claude_candidates=(c,)).find_claude(), c, 'далі йдуть звичні місця')

    def test_the_login_shell_is_called_outside_the_claude_lock(self):
        held = []
        holder = []
        r = self.runtime(which=lambda n, path=None: None, login_shell_cmd=lambda n: held.append(holder[0]._claude_lock.locked()) or '')
        holder.append(r)
        r.find_claude()
        self.assertEqual(held, [False])

    def test_on_windows_launch_argv_and_claude_path_run_nothing(self):
        seen = []
        with mock.patch.object(rt.sys, 'platform', 'win32'):
            r = self.runtime(which=lambda n, path=None: seen.append(n) or self.claude, environ={rt.TEST_CMD_ENV: '["x"]'})
            with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
                self.assertEqual((r.launch_argv(), r.claude_path()), (None, None))
            r2 = self.runtime(which=lambda n, path=None: seen.append(n) or self.claude)
            self.assertEqual((r2.launch_argv(), r2.claude_path()), (None, None))
        self.assertEqual((seen, self.calls), ([], []))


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
            self.assertEqual(r.launch_argv(), [self.claude], 'поза ізольованим прогоном змінна не діє')
        self.assertEqual(self.calls, [])
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            for bad in ('not json', '[]', '[1]', '"x"', '{}'):
                self.assertEqual(self.runtime(environ={rt.TEST_CMD_ENV: bad}).launch_argv(), [self.claude], bad)

    def test_the_snapshot_shows_when_the_seam_is_in_effect(self):
        env = {'PATH': '/usr/bin', rt.TEST_CMD_ENV: self.FAKE}
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '1'}):
            self.assertIs(self.runtime(environ=env).snapshot().get('seam'), True)
            self.assertNotIn('seam', self.runtime(environ={'PATH': '/usr/bin'}).snapshot())
        with mock.patch.dict(os.environ, {'DC_NO_OVERVIEW': '', 'DC_TASKS_FILE': ''}):
            self.assertNotIn('seam', self.runtime(environ=env).snapshot())


class DefaultRun(unittest.TestCase):
    def test_the_child_gets_a_closed_stdin(self):
        r, w = os.pipe()                                             # власний stdin сервера — відкритий канал без даних: успадкований, він ніколи не дав би EOF
        saved = os.dup(0)
        os.dup2(r, 0)
        try:
            rc, out, _e = rt.run([sys.executable, '-c', 'import sys; print(repr(sys.stdin.read()))'], 5)
        finally:
            os.dup2(saved, 0)
            for fd in (r, w, saved):
                os.close(fd)
        self.assertEqual((rc, out.strip()), (0, "''"))

    def test_a_timeout_kills_the_whole_group_not_only_the_leader(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        pidfile = os.path.join(d, 'pid')
        script = f'sleep 20 >/dev/null 2>&1 & echo $! > "{pidfile}"; wait'
        self.assertEqual(rt.run(['sh', '-c', script], 1), (None, '', ''))
        pid = int(open(pidfile).read())

        def alive():
            try:
                os.kill(pid, 0)
                return True
            except ProcessLookupError:
                return False
        for _ in range(40):
            if not alive():
                break
            time.sleep(0.05)
        still = alive()
        if still:
            os.kill(pid, 9)                                          # прибрати залишок за PID (мутант)
        self.assertFalse(still, 'онук, що його породила оболонка, лишився жити')


    def test_undecodable_output_is_replaced_not_raised(self):
        rc, out, _e = rt.run([sys.executable, '-c', 'import sys; sys.stdout.buffer.write(b"a\\xffb")'], 5)
        self.assertEqual((rc, out), (0, 'a\ufffdb'))

    def test_a_permission_error_from_killpg_is_swallowed(self):
        real = os.killpg

        def killpg(pid, sig):
            real(pid, sig)
            raise PermissionError('group of an exited, unreaped leader')
        with mock.patch.object(rt.os, 'killpg', killpg):
            self.assertEqual(rt.run(['sleep', '20'], 0.5), (None, '', ''))

    def test_a_pipe_holder_outside_the_group_does_not_leave_the_leader_unreaped(self):
        d = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, d, True)
        pidfile = os.path.join(d, 'pid')
        code = ('import os, subprocess, sys, time\n'
                'g = subprocess.Popen([sys.executable, "-c", "import os, time; os.setsid(); time.sleep(20)"])\n'
                f'open({pidfile!r}, "w").write(str(g.pid))\n'
                'time.sleep(20)\n')
        made = []
        real = subprocess.Popen

        def popen(*a, **k):
            made.append(real(*a, **k))
            return made[-1]
        with mock.patch.object(rt, 'KILL_WAIT_S', 0.5), mock.patch.object(rt.subprocess, 'Popen', popen):
            t0 = time.monotonic()
            try:
                self.assertEqual(rt.run([sys.executable, '-c', code], 1.5), (None, '', ''))
            finally:
                try:
                    os.kill(int(open(pidfile).read()), 9)            # онук поза групою: прибрати за PID
                except (OSError, ValueError):
                    pass
        self.assertLess(time.monotonic() - t0, 10)
        self.assertIsNotNone(made[0].returncode, 'лідер не прибраний (зомбі)')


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
import signal
import subprocess
import sys
import threading
import time

import agent_proc
import isolation

CACHE_S = 60
TESTED_VERSION = '2.1.336'
KILL_WAIT_S = 5                              # скільки чекати на кінець каналів після SIGKILL групи
CLAUDE_CANDIDATES = ('~/.local/bin/claude', '~/.claude/local/claude', '/opt/homebrew/bin/claude', '/usr/local/bin/claude')
VERSION_RE = re.compile(r'^(\d+)\.(\d+)\.(\d+)')
#: Шов тестів: JSON-список argv замість `claude` (`[python, fake_claude.py, сценарій, …, '--']`); прапори `claude` дописує бігун. Чинний ЛИШЕ в
#: ізольованому прогоні (`isolation.isolated()`).
TEST_CMD_ENV = 'DEAI_AGENT_CLAUDE_CMD'


def run(argv, timeout, env=None, cwd=None):
    """`(код, stdout, stderr)`; не запустилось чи тайм-аут — `(None, '', '')`."""
    # stdin закритий (дитина не читає з терміналу сервера); власна сесія: на тайм-аут вбивається ВСЯ група (login-shell породжує процеси з .zshrc)
    try:
        proc = subprocess.Popen(argv, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors='replace', env=env, cwd=cwd,
                                start_new_session=True)
    except (OSError, subprocess.SubprocessError):
        return None, '', ''
    try:
        out, err = proc.communicate(timeout=timeout)
        return proc.returncode, out, err
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):     # macOS: група вийшлого, ще не прибраного лідера дає PermissionError
            pass
        try:
            proc.communicate(timeout=KILL_WAIT_S)
        except subprocess.TimeoutExpired:                 # канал тримає нащадок поза групою (setsid): лідера все одно прибираємо
            proc.kill()
            for f in (proc.stdout, proc.stderr):
                try:
                    f.close()
                except OSError:
                    pass
            try:
                proc.wait(2)
            except subprocess.TimeoutExpired:
                pass
        except (OSError, subprocess.SubprocessError):
            pass
        return None, '', ''
    except OSError:
        return None, '', ''


def _windows():
    return sys.platform.startswith('win')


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
        p = self._which('claude', path=self._environ.get('PATH'))
        if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK):   # відносний збіг (`.` чи порожній елемент PATH) не запускаємо
            return p
        for c in self._candidates:
            c = os.path.expanduser(c)
            if os.path.isfile(c) and os.access(c, os.X_OK):
                return c
        p = self._login('claude')
        return p if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK) else None

    def launch_argv(self):
        """Початок команди запуску: `[claude]`; у тестах — шов. `None`, коли `claude` не знайдено."""
        if _windows():
            return None
        t = self.test_cmd()
        if t:
            return t
        p = self.find_claude()
        return [p] if p else None

    def claude_path(self):
        if _windows():
            return None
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
            # не змогли розібрати відповідь (не JSON, тайм-аут): `auth.state` лишається 'unknown', а стан — `ready`: помилку покаже сам хід `claude`;
            # інтерфейс (A3) показує 'unknown' як є, не як «залогінений»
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
                    'auth': {'state': 'logged-in', 'method': None}, 'seam': True}      # шов видно: «готово» тут не від справжнього `claude`
        with self._lock:
            hit = self._cache
            stale = fresh or hit is None or self._clock() - hit[0] > CACHE_S
        # Без single-flight: паралельні читачі протухлого кешу можуть пробувати кожен (обмежено 10 с на пробу, не під замком; пізніший результат
        # замінює ранній). Хаб (A2) викликає `snapshot()` рідко.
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
        out = {'state': state, 'ready': state == 'ready', 'claude': dict(claude, tested=TESTED_VERSION), 'auth': dict(auth)}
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

Expected: `Ran 27 tests ... OK`.

- [ ] **Step 5: Mutation proof (full strictness)**

The account-data guard, the cache, the lookup order, the clean probe environment, the seam isolation rule and the warning-is-not-a-block rule must be killed.

Rows (31): `runtime-parse-auth-leaks-email`, `runtime-cache-forever`, `runtime-seam-ignores-isolation`, `runtime-version-probe-inherits-env`, `runtime-auth-probe-inherits-env`, `runtime-probe-env-without-claude-dir`, `runtime-claude-path-uncached`, `runtime-fresh-ignored`, `runtime-fresh-not-passed`, `runtime-probe-under-the-lock`, `runtime-no-version-warning`, `runtime-warning-blocks`, `runtime-logged-out-by-exit-code-lost`, `runtime-relative-login-shell-path`, `runtime-seam-runs-the-probe`, `runtime-busy-sensor-dropped`, `runtime-windows-runs-probes`, `runtime-which-relative-hit`, `runtime-which-directory-hit`, `runtime-login-directory-hit`, `runtime-probe-stdin-inherited`, `runtime-timeout-kills-leader-only`, `runtime-snapshot-aliases-auth-cache`, `runtime-which-ignores-injected-path`, `runtime-launch-argv-runs-on-windows`, `runtime-claude-path-runs-on-windows`, `runtime-login-shell-under-the-lock`, `runtime-run-strict-decoding`, `runtime-killpg-permission-error-raised`, `runtime-pipe-holder-leader-never-reaped`, `fix-seam-invisible`.

One call per block below (at most ten rows each, in the foreground, never two at once).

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
  runtime-probe-under-the-lock
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runtime-no-version-warning \
  runtime-warning-blocks \
  runtime-logged-out-by-exit-code-lost \
  runtime-relative-login-shell-path \
  runtime-seam-runs-the-probe \
  runtime-busy-sensor-dropped \
  runtime-windows-runs-probes \
  runtime-which-relative-hit \
  runtime-which-directory-hit \
  runtime-login-directory-hit
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runtime-probe-stdin-inherited \
  runtime-timeout-kills-leader-only \
  runtime-snapshot-aliases-auth-cache \
  runtime-which-ignores-injected-path \
  runtime-launch-argv-runs-on-windows \
  runtime-claude-path-runs-on-windows \
  runtime-login-shell-under-the-lock \
  runtime-run-strict-decoding \
  runtime-killpg-permission-error-raised \
  runtime-pipe-holder-leader-never-reaped
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fix-seam-invisible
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


One `Chat` per chat id; it is a state machine (`closed → starting → idle ↔ running ↔ waiting → closed/error`) over a `Stream`. It spawns lazily with `--resume <sessionId>` when the index has one (a resumed process that exits before `system/init` is the error kind `gone`), sets a fresh bridge secret and the bridge environment on every spawn, applies a config change (mode, model, effort) at the next turn by respawn only when it really changed, and stores it only when `system/init` confirms it. `run_turn(content, on_end)` writes one user line (the `sent` mark is set BEFORE the write, so an exit during the write belongs to the right turn); `cancel` answers every open ask with a denial FIRST and then sends SIGINT; the next turn respawns with `--resume`. `bridge_ask(secret, payload)` is the function the HTTP route of plan A2 calls; once «Стоп» was pressed and the turn is still `running`/`waiting` it answers with a denial at once (no new card in the gap before SIGINT lands). `pending()` returns the SAME payloads the `permission`/`ask` events carried (plus `request` and `type`), so a reloaded tab can rebuild its cards. `pid()` (the live process or `None`), `last_event_at()` (monotonic time of the last line, for the silent-agent rule of spec A8a) and `always()` (the tool names of the «Завжди» rule; seeded from `ChatSpec.always`) are public reads. `close()` is safe against a spawn in flight: `_spawn` refuses to start once closing and stops what it already started; a spawn that fails after the config file was written removes the file and revokes the secret; a spawn failure inside a turn is the error kind `process` and state `error`, exactly like in `open` (a failure never becomes `protocol`/`idle`); a process that dies before the line is written still ends the turn. `turn_end` is emitted BEFORE the chat becomes `idle` again (`on_end` runs after both), so the `running` of a new turn can never precede the `turn_end` of the old one: callers start the next turn after `idle`, not inside the `turn_end` handler. A SIGINTed process gets up to `interrupt_wait_s` to leave on its own before the next turn terminates it. Cleaned lines: `init` keeps only `mcp__deai*` tools plus a `toolCount` and the slash commands `compact`/`autocompact`/`context`; `result` keeps `permission_denials` as `[{tool_name, tool_use_id}]` only (never the input) and `modelUsage.contextWindow`, which also goes into `turn_end.contextWindow`. Lines from `claude` are cleaned before they reach the sink (`clean_line`: init reduced to a few fields, `result` whitelisted without its text, hooks, account and unknown lines dropped). Error kinds are a closed tuple with FIXED texts; the cause of a failure never reaches the UI or a log (carry-over 13). Descendants are snapshotted and reaped on every exit and on close. Idle-close after 15 minutes and the limit of 3 live processes belong to the hub of plan A2, not here. **Built-code details (review rounds ec7fbe1e, 1524a673, f86a81e1, 94b7aa62).** `Chat.__init__` raises `ValueError('bad-chat')` for an id that does not match `CHAT_ID_RE`. `open()` and `close()` never block: the stopper join and `_spawn` run on a worker thread that is returned, and the outcome arrives as state events. State changes are atomic: `_cas_state(expected, new)` checks and sets under one lock and emits in state order, from under the reentrant `_elock` (taken before `_lock`, never under it; the bridge lock is a leaf), so a `close()` between `open()`'s check and set leaves the chat `closed`, an exit leaves it `error`, and an ask that arrives after its turn ended gets no `waiting` and no card. `_epoch` is bumped by every `close()` and `open()`: `_spawn` and `_send_turn` capture it on entry and re-check it under the lock that registers the stream (`Superseded` stops the stream they created and registers nothing), so one chat never has two processes and a cancelled turn is never written to a process; a pending `_spawn` is serialised by `_spawn_lock` and `open()` does not clear `_closing` while popped stoppers are still being joined. A stale exit never touches the next process: `_on_exit` decides `current = stream is self._stream` in ONE lock block and only then revokes the secret, denies all asks, drops the config file and changes state; a stale stream's exit only reaps its own process. `_to_error` emits exactly one `error` event per chat (`_mode_mismatch`, `_fail` and the exit paths use it, scoped to their own stream). An ask with no live turn is denied with `NO_TURN_MESSAGE` and no card (spec deviation 1); an ask whose card was emitted after its own `.done` emits `.done` again. `answer_permission` validates the tool name with `TOOL_NAME_RE` (a bad name degrades to allow-once), adds to the «Завжди» set only after `_bridge.answer(...)` returned True, and never for `NEVER_ALWAYS` (`allow_always` on `ExitPlanMode` is an allow-once: no `updatedPermissions`, not remembered). `set_config` refuses a non-string mode (`ValueError('bad-config')`, never a `TypeError` on an unhashable value). `system/init` replaces the stored session id only when it is a string that matches `VALUE_RE`. A resumed process that exits before `init` is `gone` only with a non-zero exit code; code 0 before `init` is no error (the next turn respawns with `--resume`). The `_snapshots` loop stops when the stream is no longer alive and never remembers the pid of an ended process. The mode sets of `agent_stream.MODES`, `agent_policy.MODE_VALUES` and `agent_runner.MODE_INIT` are pinned equal by a test. The `system` noise lines (hooks, `ui_log`, `status`, `thinking_tokens`, `task_summary`, `post_turn_summary`) never reach the sink: `clean_line` keeps only `init` (reduced), `stream_event`, `assistant`, `user`, `rate_limit_event` and `result`.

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
        self.spec = spec or ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir=self.task, session_id=session_id)
        self.spec.task_dir = self.task
        tc.addCleanup(self._reap)                                    # виконається ПІСЛЯ chat.close: те, що тест навмисно зламав (підмінений вихід), не лишається жити
        self.chat = ar.Chat(self.spec, self.deps, self.sink)
        tc.addCleanup(self._close)

    def open(self):
        """`Chat.open` не блокує: тест чекає на потік запуску, а далі перевіряє стан."""
        t = self.chat.open()
        if t is not None:
            t.join(20)
        return t

    def _close(self):
        t = self.chat.close()                                          # зупинка процесу йде в робочому потоці: тест чекає на нього, а не лишає його напризволяще
        if t is not None:
            t.join(15)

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
        h.open()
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
        h.open()
        self.assertTrue(wait_for(lambda: h.argvs()))
        self.assertNotIn('--settings', h.argvs()[0])

    def test_stored_model_and_effort_become_flags_and_are_confirmed_by_init(self):
        spec = ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', mode='plan', model='sonnet', effort='high')
        h = Harness(self, 'handshake', spec=spec)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--model'), h.flag('--effort'), h.flag('--permission-mode')), ('sonnet', 'high', 'plan'))
        self.assertEqual((h.chat.current('model'), h.chat.current('effort'), h.chat.current('mode')), ('sonnet', 'high', 'plan'))

    def test_the_process_gets_the_clean_env(self):
        h = Harness(self, 'handshake')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        keys = h.records('env')[0]['msg']
        for k in ('ANTHROPIC_API_KEY', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_FOO', 'AI_AGENT', 'CLAUDE_CODE_EXECUTABLE'):
            self.assertNotIn(k, keys, k)
        self.assertIn('HTTPS_PROXY', keys)

    def test_the_directory_of_claude_is_first_on_the_path_of_the_process(self):
        h = Harness(self, 'handshake')
        h.deps.claude_path = lambda: '/opt/zz-claude-bin/claude'
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.records('path')[0]['msg'].split(':')[0], '/opt/zz-claude-bin')

    def test_open_twice_starts_one_process(self):
        h = Harness(self, 'handshake')
        ts = [threading.Thread(target=h.open) for _ in range(3)]
        for t in ts:
            t.start()
        for t in ts:
            t.join(10)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, len(h.argvs())), ('idle', 1))
        self.assertEqual([p['state'] for p in h.of('state')].count('starting'), 1, 'другий open — не новий запуск (і не нова подія)')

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
            h.open()
            self.assertEqual(h.chat.state, 'error', what)
            self.assertIsNone(h.chat._stream, what)
            err = h.of('error')[0]
            self.assertEqual((err['kind'], err['text']), ('process', ar.ERROR_TEXT['process']), what)
            self.assertNotIn('SECRET-DETAIL', json.dumps(h.events), what)
            self.assertNotIn('ZeroDivisionError', json.dumps(h.events), what)

    def test_init_may_come_at_process_start_or_with_the_turn(self):
        for name in ('init_start', 'handshake'):
            h = Harness(self, name)
            h.open()
            h.go()
            self.assertTrue(h.wait_kind('turn_end'), name)
            self.assertEqual(h.spec.session_id, SID, name)
            self.assertEqual([p['model'] for p in h.of('line') if p.get('subtype') == 'init'], ['claude-default'], name)



class Turns(unittest.TestCase):
    def test_turn_streams_cleaned_lines_and_ends(self):
        h = Harness(self, 'turn_text')
        h.open()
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
        h.open()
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
        h.open()
        with self.assertRaises(ValueError):
            h.chat.run_turn([{'type': 'document'}])
        self.assertEqual(h.chat.state, 'idle')
        h.go()
        with self.assertRaises(ar.Busy):
            h.go('again')

    def test_second_turn_reuses_the_process(self):
        h = Harness(self, 'two_turns')
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertEqual(len(h.argvs()), 1)
        self.assertEqual(len(h.records('user')), 2)

    def test_image_blocks_reach_the_process_as_base64(self):
        h = Harness(self, 'handshake')
        h.open()
        png = 'iVBORw0KGgo='
        h.go([{'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': png}}, {'type': 'text', 'text': 'look'}])
        self.assertTrue(h.wait_kind('turn_end'))
        line = json.loads(h.records('user')[0]['msg'])
        self.assertEqual(line['message']['content'][0]['source']['data'], png)
        self.assertEqual(line['message']['content'][1], {'type': 'text', 'text': 'look'})

    def test_error_kinds_are_told_apart_and_text_is_fixed(self):
        for scenario, kind in (('auth_error', 'auth'), ('limit_error', 'limit'), ('billing_error', 'billing'), ('odd_error', 'protocol'), ('rate_other', 'limit')):
            h = Harness(self, scenario)
            h.open()
            h.go()
            self.assertTrue(h.wait_kind('turn_end'), scenario)
            err = h.of('error')[0]
            self.assertEqual((err['kind'], err['text']), (kind, ar.ERROR_TEXT[kind]), scenario)
            self.assertEqual((h.chat.state, h.of('turn_end')[0]['error']), ('idle', kind), scenario)
            self.assertNotIn('Invalid API key', json.dumps(h.events), scenario)

    def test_a_limit_from_the_rate_event_marks_a_bland_error_but_only_for_its_own_turn(self):
        h = Harness(self, 'rate_then_odd')
        h.open()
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
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.chat.state, 'error')
        self.assertEqual(h.of('error')[-1]['kind'], 'process')
        self.assertEqual((h.of('turn_end')[0]['stopReason'], h.of('turn_end')[0]['error']), ('error', 'process'))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'handshake'), h.log)
        h.open()                                             # «Перезапустити»: `--resume` тієї ж сесії
        self.assertTrue(wait_for(lambda: len(h.argvs()) == 2))
        self.assertEqual((h.chat.state, h.flag('--resume')), ('idle', SID))

    def test_an_exit_during_the_write_belongs_to_the_turn_being_written(self):
        h = Harness(self, 'handshake')
        h.open()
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
        h.open()
        stream = h.chat._stream

        def send(line):                                                  # запис удався, а процес зник до того, як `send` повернувся
            h.chat._on_exit(stream, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        stream.send = send
        h.go()
        self.assertTrue(h.wait_kind('turn_end', 1, 3))
        self.assertEqual(h.of('turn_end')[0]['error'], 'process')

    def test_exit_without_a_result_is_a_process_error(self):
        h = Harness(self, 'no_result')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'process'))

    def test_a_resume_that_exits_before_init_is_gone(self):
        h = Harness(self, 'gone', session_id=SID)
        h.open()
        self.assertTrue(h.wait_kind('error'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'gone'))
        self.assertEqual(h.flag('--resume'), SID)
        h2 = Harness(self, 'crash')
        h2.open()
        h2.go()
        self.assertTrue(h2.wait_kind('turn_end'))
        self.assertEqual(h2.of('error')[0]['kind'], 'process', 'без --resume це не `gone`')

    def test_a_resumed_chat_works_and_keeps_its_session(self):
        h = Harness(self, 'handshake', session_id=SID)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--resume'), h.spec.session_id, h.chat.state), (SID, SID, 'idle'))


class Config(unittest.TestCase):
    def test_a_changed_value_respawns_with_resume_and_new_flags_only_when_it_changed(self):
        h = Harness(self, 'two_turns')
        h.open()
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
        h.open()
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
        h.open()
        for cid, v in (('mode', 'bypassPermissions'), ('mode', 'dontAsk'), ('mode', 'default'), ('model', '--dangerously'), ('model', ''), ('model', 5),
                       ('effort', 'a b'), ('fast', 'on'), ('nope', 'x'), ('mode', []), ('mode', {})):
            with self.assertRaises(ValueError, msg=(cid, v)):
                h.chat.set_config(cid, v)

    def test_a_model_the_init_does_not_confirm_is_not_stored(self):
        h = Harness(self, 'init_other_model')
        h.open()
        h.chat.set_config('model', 'sonnet')
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertIsNone(h.spec.model)
        self.assertEqual(h.of('config')[-1]['actual']['model'], 'claude-other')

    def test_a_mode_the_init_does_not_confirm_fails_the_chat(self):
        h = Harness(self, 'init_other_mode')
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.chat.state, h.of('error')[0]['kind']), ('error', 'protocol'))
        self.assertIsNone(h.chat._stream)

    def test_the_cli_default_mode_name_is_accepted_for_manual(self):
        spec = ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', mode='manual')
        h = Harness(self, 'handshake', spec=spec)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual((h.flag('--permission-mode'), h.chat.state, h.chat.current('mode')), ('manual', 'idle', 'manual'))


def start_turn(tc, scenario, **kw):
    h = Harness(tc, scenario, **kw)
    h.open()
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
        self.assertEqual((c['outside'], c['target']), (True, os.path.realpath('/etc/deai-outside.txt')))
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
        h.open()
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
        h.open()
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (gate.wait(8), real(epoch))[1]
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
        h.open()
        self.assertFalse(h.chat.cancel())
        h2 = start_turn(self, 'long')
        self.assertTrue(h2.wait_kind('line', 3))
        h2.chat._stream = None
        self.assertTrue(h2.chat.cancel())

    def test_a_process_that_ignores_sigint_is_terminated_after_the_wait(self):
        h = Harness(self, 'ignore_int', interrupt_wait_s=0.3, grace_s=0.5)
        h.open()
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
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        h.chat.cancel()
        self.assertTrue(wait_for(lambda: not alive(pid), 6))


class Processes(unittest.TestCase):
    def _start_bg(self, h):
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: os.path.exists(h.bgpid) and open(h.bgpid).read().strip()))
        pid = int(open(h.bgpid).read())
        self.addCleanup(lambda: alive(pid) and os.kill(pid, signal.SIGKILL))
        return pid

    def test_a_background_shell_is_reaped_on_stop_and_on_close(self):
        h = Harness(self, 'bg_shell')
        pid = self._start_bg(h)
        self.assertTrue(wait_for(lambda: pid in h.chat._stream.proc.reaper._seen), 'знімок нащадків зроблено')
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
        self.assertTrue(wait_for(lambda: pid in h.chat._stream.proc.reaper._seen), 'знімок нащадків зроблено')
        t0 = time.monotonic()
        h.chat.close()
        self.assertLess(time.monotonic() - t0, 5)
        self.assertEqual(h.chat.state, 'closed')

    def test_our_own_stop_is_not_reported_as_a_crash_and_close_ends_a_running_turn(self):
        h = Harness(self, 'long')
        h.open()
        ended = []
        h.go(on_end=ended.append)
        self.assertTrue(h.wait_kind('line', 3))
        pid = h.chat._stream.pid
        h.chat.close()
        self.assertTrue(wait_for(lambda: not alive(pid), 6), 'close не блокує: процес іде в робочому потоці')
        self.assertEqual((h.chat.state, h.of('error'), ended), ('closed', [], ['aborted_streaming']))
        self.assertEqual(h.of('turn_end')[0]['cancelled'], True)
        self.assertFalse(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-00000000000a.mcp.json')))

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
        h.open()
        old = h.chat._stream
        h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event()}        # хід ще чекає запуску нового процесу
        h.chat.state = 'running'
        h.chat._on_exit(old, {'code': 0, 'saw_init': True, 'saw_result': True, 'stopping': True, 'malformed': 0, 'oversized': 0})
        self.assertEqual(([k for k in h.kinds() if k in ('error', 'turn_end')], h.chat._stream), ([], None))
        self.assertFalse(h.chat._turn['done'])

    def test_a_stopped_process_that_is_still_dying_is_not_reused_for_the_next_turn(self):
        h = Harness(self, 'handshake')
        h.open()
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
        h.open()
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
        h.open()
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
        h.open()
        self.assertTrue(wait_for(lambda: h.argvs()))
        built = []
        real_init = agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (built.append(1), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat._stop_process()                                         # наступний хід мусить запускати процес наново
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (gate.wait(8), real(epoch))[1]
        h.go()
        h.chat.close()
        gate.set()
        self.assertTrue(h.wait_kind('turn_end', 1, 5))
        te = h.of('turn_end')[0]
        self.assertEqual((te['stopReason'], te['cancelled']), ('aborted_streaming', True))
        time.sleep(0.15)
        self.assertEqual((built, len(h.argvs())), ([], 1), 'після закриття другий процес навіть не запускали')
        self.assertEqual(h.records('user'), [])
        self.assertEqual((h.chat.state, h.of('error')), ('closed', []))
        self.assertFalse(os.path.exists(self.cfg(h)))

    def test_a_closing_chat_stops_the_process_it_just_obtained_and_writes_nothing(self):
        h = Harness(self, 'handshake')
        h.open()
        pid = h.chat.pid()
        gate = threading.Event()
        real = h.chat._ensure_stream

        def ensure(epoch=None):
            s = real(epoch)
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
        th = h.chat.open()
        self.assertTrue(wait_for(lambda: h.chat.state == 'starting'))
        h.chat.close()
        gate.set()
        th.join(5)
        self.assertEqual((h.chat.state, h.argvs(), h.of('error')), ('closed', [], []))
        self.assertFalse(os.path.exists(self.cfg(h)))

    def test_a_process_that_dies_before_the_line_is_written_still_ends_the_turn(self):
        h = Harness(self, 'handshake')
        h.open()
        ended = []
        real = h.chat._ensure_stream

        def ensure(epoch=None):
            s = real(epoch)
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
        h.open()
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
        h.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertFalse(os.path.exists(self.cfg(h)))
        self.assertIsNone(h.chat._secret._value)
        h2 = Harness(self, 'crash')
        h2.open()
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
        pids, real_init = [], agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (real_init(self, *a, **k), pids.append(self.proc.pid))[0]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.open()
        self.assertEqual(h.chat.state, 'error')
        self.assertFalse(os.path.exists(self.cfg(h)))
        self.assertIsNone(h.chat._secret._value)
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'])
        self.assertEqual(len(pids), 1)                                 # процес стартував (Popen вдався), читача нема: живим він лишатися не має
        self.assertTrue(wait_for(lambda: not alive(pids[0]), 8))

    def test_init_and_result_lines_carry_only_what_the_ui_needs(self):
        h = Harness(self, 'denials')
        h.open()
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
        h.open()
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
        h.open()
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
        h.open()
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
        h.open()
        opened = h.chat.last_event_at()
        self.assertGreaterEqual(opened, t0)
        time.sleep(0.05)
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertGreater(h.chat.last_event_at(), opened)

    def test_always_is_readable_seeded_and_survives_a_new_chat_object(self):
        h = Harness(self, 'perm_write', spec=ar.ChatSpec(chat_id='a-00000000000b', space='s', task='t', task_dir='x', always=('Write',)))
        self.assertEqual(h.chat.always(), ['Write'])
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [], 'правило з ChatSpec.always діє з першого запиту')
        h2 = Harness(self, 'perm_write')
        h2.open()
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


def ask_async(h, secret, payload):
    """`bridge_ask` у потоці, що чекає людину: `(потік, коробка)`; відповідь чи виняток потрапляє в коробку."""
    box = {}

    def call():
        try:
            box['r'] = h.chat.bridge_ask(secret, payload)
        except BaseException as e:  # noqa: BLE001
            box['e'] = e
    th = threading.Thread(target=call, daemon=True)
    th.start()
    return th, box


WRITE_IN_TASK = lambda h: {'tool_name': 'Write', 'input': {'file_path': os.path.join(h.task, 'a.css'), 'content': 'x'}}  # noqa: E731


class Additions(unittest.TestCase):
    """Додатки контролера до завдання 8: одна помилка на чат, шум справжнього `claude`, сигнали не на потоці виклику, міст не переживає процес,
    `allow` лише з політики, `always` не потрапляє в argv."""

    # ---------- 1. чат, що вже повідомив про помилку, не повідомляє про другу ----------

    def test_an_exit_in_a_chat_that_already_reported_an_error_reports_no_second_one(self):
        for branch in ('turn', 'gone', 'code'):
            for already in (False, True):
                h = Harness(self, 'handshake', session_id=SID if branch == 'gone' else None)
                h.open()
                stream = h.chat._stream
                if branch == 'turn':
                    h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event(), 'sent': stream}
                    h.chat.state = 'error' if already else 'running'
                else:
                    h.chat.state = 'error' if already else 'idle'
                info = {'code': 1, 'signal': None, 'saw_init': branch != 'gone', 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0}
                h.chat._on_exit(stream, info)
                want = [] if already else [{'turn': 'process', 'gone': 'gone', 'code': 'process'}[branch]]
                self.assertEqual([e['kind'] for e in h.of('error')], want, (branch, already))
                self.assertEqual(h.chat.state, 'error', (branch, already))
                if branch == 'turn':
                    self.assertEqual(h.of('turn_end')[0]['error'], 'process', 'хід усе одно закінчується')
                stream.stop()

    # ---------- 2. шум справжнього claude ----------

    def test_the_noise_of_the_real_claude_does_not_break_a_turn_the_state_or_the_turn_end(self):
        sc = {'noise': True, 'turns': [[{'op': 'thinking', 'text': 'hmm'}, {'op': 'text', 'chunks': ['hi']}], [{'op': 'text', 'chunks': ['two']}]]}
        h = Harness(self, sc)
        h.open()
        h.go('one')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        self.assertEqual(h.of('error'), [])
        self.assertEqual([(t['stopReason'], t['error'], t['cancelled']) for t in h.of('turn_end')], [('completed', None, False)] * 2)
        self.assertEqual([(t['cost'], t['usage']['output_tokens']) for t in h.of('turn_end')], [(0.0123, 16)] * 2, 'хід закінчує рядок result, а не рядок шуму')
        with h.lock:
            order = [k if k == 'turn_end' else (p['type'], p.get('subtype')) for k, p in h.events if k == 'turn_end' or (k == 'line' and p['type'] == 'result')]
        self.assertEqual(order, [('result', 'success'), 'turn_end'] * 2)
        with h.lock:
            seq = [(k, p.get('state') if k == 'state' else None) for k, p in h.events]
        self.assertEqual(seq.count(('turn_end', None)), 2)
        self.assertEqual([x for x in seq if x[0] == 'state'], [('state', 'starting'), ('state', 'idle'), ('state', 'running'), ('state', 'idle'), ('state', 'running'), ('state', 'idle')])
        kinds = [(p['type'], p.get('subtype')) for p in h.of('line')]
        self.assertEqual(kinds.count(('system', 'init')), 2)
        self.assertEqual(kinds.count(('result', 'success')), 2)
        self.assertIn(('rate_limit_event', None), kinds, 'ліміт доходить до слухача')
        self.assertEqual({t for t, _ in kinds}, {'system', 'stream_event', 'assistant', 'result', 'rate_limit_event'})
        blob = json.dumps(h.events)
        for dropped in ('hook_started', 'hook_response', 'ui_log', 'task_summary', 'post_turn_summary', 'thinking_tokens', 'requesting'):
            self.assertNotIn(dropped, blob, dropped)
        s = h.chat._stream
        self.assertEqual((s.malformed, s.oversized, s.handler_errors), (0, 0, 0))

    # ---------- 3. interrupt / stop / close — не на потоці виклику ----------

    def slow(self, obj, name, seen, delay=0.8):
        real = getattr(obj, name)

        def wrapped(*a, **k):
            seen.append(threading.current_thread())
            time.sleep(delay)
            return real(*a, **k)
        setattr(obj, name, wrapped)

    def test_cancel_never_signals_on_the_calling_thread(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        pid, seen = h.chat._stream.pid, []
        self.slow(h.chat._stream, 'interrupt', seen)
        t0 = time.monotonic()
        self.assertTrue(h.chat.cancel())
        self.assertLess(time.monotonic() - t0, 0.4, 'cancel повертається одразу')
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        self.assertTrue(h.wait_kind('turn_end', 1, 10))
        self.assertTrue(wait_for(lambda: not alive(pid), 6))

    def test_a_cancelled_process_is_marked_stopping_before_the_worker_signals_it(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        stream, seen = h.chat._stream, []
        self.slow(stream, 'interrupt', seen)
        self.assertTrue(h.chat.cancel())
        self.assertTrue(stream.stopping, 'наступний хід не бере цей процес, хоч сигнал іще в дорозі')
        self.assertFalse(h.chat._ensure_stream() is stream)
        self.assertTrue(h.wait_kind('turn_end', 1, 10))

    def test_a_process_that_ignores_sigint_does_not_hold_the_cancel_call(self):
        h = Harness(self, 'ignore_int', interrupt_wait_s=1.0, grace_s=0.5)
        h.open()
        h.go()
        self.assertTrue(wait_for(lambda: h.records('user')))
        pid = h.chat._stream.pid
        t0 = time.monotonic()
        self.assertTrue(h.chat.cancel())
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertTrue(alive(pid), 'SIGINT проігноровано, ескалація ще попереду: її веде робочий потік')
        self.assertTrue(wait_for(lambda: not alive(pid), 8))
        self.assertTrue(h.wait_kind('turn_end', 1, 8))
        self.assertEqual(h.of('error'), [])

    def test_close_never_stops_the_process_on_the_calling_thread_and_hands_back_the_worker(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        pid, seen = h.chat._stream.pid, []
        self.slow(h.chat._stream, 'stop', seen)
        t0 = time.monotonic()
        worker = h.chat.close()
        self.assertLess(time.monotonic() - t0, 0.4, 'close повертається одразу')
        self.assertEqual(h.chat.state, 'closed')
        self.assertIsInstance(worker, threading.Thread)
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        worker.join(10)
        self.assertFalse(alive(pid))
        self.assertIsNone(h.chat.close(), 'другий close: зупиняти нічого')

    def test_a_config_restart_never_stops_the_process_on_the_calling_thread(self):
        h = start_turn(self, 'two_turns')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        pid, seen = h.chat._stream.pid, []
        self.slow(h.chat._stream, 'stop', seen)
        t0 = time.monotonic()
        self.assertEqual(h.chat.set_config('mode', 'plan'), {'held': False})
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        self.assertTrue(wait_for(lambda: not alive(pid), 6))

    def test_a_failed_start_after_the_process_began_stops_it_off_the_calling_thread(self):
        h = Harness(self, 'handshake')
        seen = []
        real_start, real_stop = agent_stream.Stream.start, agent_stream.Stream.stop

        def boom(self):
            raise RuntimeError('boom')

        def slow_stop(self):
            seen.append(threading.current_thread())
            time.sleep(0.6)
            return real_stop(self)
        agent_stream.Stream.start, agent_stream.Stream.stop = boom, slow_stop
        self.addCleanup(setattr, agent_stream.Stream, 'start', real_start)
        self.addCleanup(setattr, agent_stream.Stream, 'stop', real_stop)
        t0 = time.monotonic()
        h.open()
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertEqual(h.chat.state, 'error')
        self.assertTrue(wait_for(lambda: seen))
        self.assertIsNot(seen[0], threading.current_thread())
        self.assertTrue(wait_for(lambda: [p for p in (int(r['msg']) for r in h.records('pid')) if alive(p)] == [], 8))

    def test_a_new_process_is_not_started_while_the_old_one_is_still_being_stopped(self):
        h = start_turn(self, 'two_turns')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        done, seen = threading.Event(), []
        real_stop = h.chat._stream.stop
        h.chat._stream.stop = lambda: (time.sleep(0.8), real_stop(), done.set())
        real_init = agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (seen.append(done.is_set()), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat.set_config('mode', 'plan')
        h.go('two')
        self.assertTrue(h.wait_kind('turn_end', 2, 10))
        self.assertEqual(seen, [True], 'новий процес запущено лише після того, як старий пішов')

    # ---------- 4. міст не переживає процес ----------

    def _two_open_asks(self, h):
        secret = h.chat._secret._value
        card(h)                                                        # справжній запит фальшивого `claude`: картка + потік маршруту
        th, box = ask_async(h, secret, WRITE_IN_TASK(h))
        self.assertTrue(wait_for(lambda: len(h.chat.pending()) == 2))
        return secret, [p['request'] for p in h.chat.pending()], th, box

    def _bridge_is_dead(self, h, secret, th, box, requests):
        th.join(5)
        self.assertFalse(th.is_alive(), 'потік маршруту не чекає людину, коли процесу вже нема')
        self.assertEqual(box['r'], {'behavior': 'deny', 'message': agent_policy.STOP_MESSAGE})
        self.assertEqual(sorted(d['request'] for d in h.of('permission.done')), sorted(requests))
        self.assertEqual({d['outcome'] for d in h.of('permission.done')}, {'cancelled'})
        self.assertEqual(h.chat.pending(), [])
        self.assertIsNone(h.chat._secret._value)
        before = len(h.of('permission'))
        h.chat._secret._value = secret                                 # секрет відкликано; перевіряємо саме закритий реєстр
        late, lbox = ask_async(h, secret, WRITE_IN_TASK(h))
        late.join(3)
        self.assertFalse(late.is_alive(), 'запит до закритого реєстру не чекає людину')
        self.assertEqual(lbox['r']['behavior'], 'deny')
        self.assertEqual(len(h.of('permission')), before, 'нова картка не з’явилась')

    def test_a_process_exit_releases_every_bridge_wait_and_closes_the_registry(self):
        h = start_turn(self, 'perm_write')
        secret, requests, th, box = self._two_open_asks(h)
        os.kill(h.chat.pid(), signal.SIGKILL)
        self.assertTrue(h.wait_kind('turn_end', 1, 8))
        self._bridge_is_dead(h, secret, th, box, requests)

    def test_stopping_the_process_releases_every_bridge_wait_and_closes_the_registry(self):
        h = start_turn(self, 'perm_write')
        secret, requests, th, box = self._two_open_asks(h)
        worker = h.chat._stop_process()
        self._bridge_is_dead(h, secret, th, box, requests)
        worker.join(10)

    def test_an_exit_without_a_turn_still_releases_the_waits_and_closes_the_registry(self):
        h = Harness(self, 'handshake')
        h.open()
        stream = h.chat._stream
        w = h.chat._bridge.open('permission', {'req': {}, 'ask': None, 'payload': {}}, agent_policy.deny(agent_policy.STOP_MESSAGE))
        h.chat._on_exit(stream, {'code': 0, 'signal': None, 'saw_init': True, 'saw_result': True, 'stopping': True, 'malformed': 0, 'oversized': 0})
        self.assertEqual(w.wait(3), {'behavior': 'deny', 'message': agent_policy.STOP_MESSAGE})
        self.assertTrue(h.chat._bridge._closed)
        self.assertIsNone(h.chat._secret._value)
        self.assertEqual(h.of('permission.done')[0]['request'], w.key)
        stream.stop()

    def test_the_next_spawn_opens_the_registry_again(self):
        h = start_turn(self, 'perm_write')
        c = card(h)
        h.chat.answer_permission(c['request'], 'reject_once')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        h.chat.set_config('mode', 'plan')                              # остановка закрила реєстр
        self.assertTrue(wait_for(lambda: h.chat._stream is None))
        h.deps.launch_argv = lambda: scenarios.seam_argv(scenarios.write_scenario(h.home, 'perm_write'), h.log)
        h.go('again')
        c2 = card(h, 2)
        self.assertIsNotNone(c2, 'другий процес — знову справжня картка, а не миттєва відмова зачиненого реєстру')
        h.chat.answer_permission(c2['request'], 'allow_once')
        self.assertTrue(h.wait_kind('turn_end', 2))

    # ---------- 5. allow — лише з політики ----------

    def test_the_runner_never_builds_an_allow_body_by_hand(self):
        with open(ar.__file__, encoding='utf-8') as f:
            src = f.read()
        self.assertNotIn('behavior', src)
        self.assertNotIn('updatedInput', src)
        self.assertNotIn('updatedPermissions', src)

    def test_every_allow_body_of_every_route_carries_a_dict_updated_input(self):
        h = start_turn(self, 'long')                                   # запит поза ходом — відмова, тож хід має йти
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        auto = bounded_ask(h, secret, {'tool_name': 'mcp__deai__state'})  # noqa
        self.assertEqual(auto, {'behavior': 'allow', 'updatedInput': {}}, 'без input теж є updatedInput')
        self.assertEqual(bounded_ask(h, secret, {'tool_name': 'mcp__deai__state', 'input': {'a': 1}}), {'behavior': 'allow', 'updatedInput': {'a': 1}})
        for kind in ('allow_once', 'allow_always'):
            th, box = ask_async(h, secret, WRITE_IN_TASK(h))
            self.assertTrue(wait_for(lambda: h.chat.pending()))
            h.chat.answer_permission(h.chat.pending()[0]['request'], kind)
            th.join(3)
            self.assertIsInstance(box['r'].get('updatedInput'), dict, kind)
            self.assertEqual(box['r']['behavior'], 'allow', kind)
        th, box = ask_async(h, secret, {'tool_name': agent_policy.QUESTION_TOOL, 'input': {'questions': scenarios.QUESTIONS}})
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        h.chat.answer_question(h.chat.pending()[0]['request'], 'accept', {'question_0': 'accent', 'question_1': ['header']})
        th.join(3)
        self.assertEqual(box['r']['behavior'], 'allow')
        self.assertIsInstance(box['r']['updatedInput'], dict)
        self.assertEqual(box['r']['updatedInput']['answers'], {'Which style?': 'accent', 'Where?': 'header'})
        self.assertEqual(h.chat.always(), ['Write'])
        again = bounded_ask(h, secret, WRITE_IN_TASK(h))                                        # правило «Завжди»: auto-маршрут теж через політику
        self.assertEqual(again, agent_policy.allow(WRITE_IN_TASK(h)['input']))

    # ---------- 6. always не потрапляє в argv ----------

    def test_always_entries_never_reach_the_command_line_or_the_config_file(self):
        names = ('Write', 'Bash', 'mcp__deai__flow_edit')
        spec = ar.ChatSpec(chat_id='a-00000000000a', space='s1', task='t1', task_dir='x', always=names)
        h = Harness(self, 'perm_write', spec=spec)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(h.of('permission'), [], 'правило діє: Write у межах задачі не питає')
        a = h.argvs()[0]
        for flag in ('--allowedTools', '--allowed-tools', '--disallowedTools', '--disallowed-tools', '--tools'):
            self.assertNotIn(flag, a, flag)
        for name in names:
            self.assertFalse([x for x in a if name in x], name)
        with open(a[a.index('--mcp-config') + 1]) as f:
            cfg = f.read()
        for name in names:
            self.assertNotIn(name, cfg, name)
        self.assertEqual(h.chat.always(), sorted(names))


def live_fakes(h):
    out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
    return [int(line.split(None, 1)[0]) for line in out.splitlines() if h.home in line and 'fake_claude.py' in line]


class ReviewFixes(unittest.TestCase):
    """Правки за рецензією завдання 8: застарілий вихід, один процес на чат крізь `close`+`open`, атомарні зміни стану, `open` не блокує, дрібниці."""

    def hold_stop(self):
        """`Stream.stop` чекає на подію: зупинка попереднього процесу «ще триває»."""
        release = threading.Event()
        real = agent_stream.Stream.stop
        agent_stream.Stream.stop = lambda self: (release.wait(20), real(self))[1]
        self.addCleanup(setattr, agent_stream.Stream, 'stop', real)
        self.addCleanup(release.set)
        return release

    # ---------- 1. застарілий вихід ----------

    def test_a_stale_exit_never_touches_the_next_process(self):
        h = Harness(self, 'handshake')
        h.open()
        a = h.chat._stream
        entered, gate, finished = threading.Event(), threading.Event(), threading.Event()
        real = a.proc.reaper.reap
        a.proc.reaper.reap = lambda *x, **k: (entered.set(), gate.wait(15), real(*x, **k), finished.set())[2]
        self.addCleanup(gate.set)
        os.kill(a.pid, signal.SIGKILL)
        self.assertTrue(entered.wait(8), 'вихід A дійшов до зачистки нащадків')
        self.assertTrue(wait_for(lambda: h.chat.state == 'error'), 'стан виставлено ДО зачистки, а не після неї')
        h.open()                                                       # наступний процес B, поки вихід A ще завис у зачистці
        self.assertEqual(h.chat.state, 'idle')
        b, secret = h.chat.pid(), h.chat._secret._value
        self.assertTrue(b and secret)
        gate.set()
        self.assertTrue(finished.wait(8))
        time.sleep(0.1)
        self.assertEqual((h.chat.pid(), h.chat._secret._value, h.chat.state), (b, secret, 'idle'))
        self.assertTrue(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-00000000000a.mcp.json')), 'файл B на місці')
        self.assertFalse(h.chat._bridge._closed, 'реєстр B відкритий')
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'], 'одна помилка, від A')

    def test_a_stale_exit_of_a_process_that_is_not_current_touches_nothing(self):
        h = Harness(self, 'handshake')
        h.open()
        old = h.chat._stream
        h.chat._stop_process().join(10)                                # A відчеплено, чат запускає B
        h.chat._ensure_stream()
        b, secret = h.chat.pid(), h.chat._secret._value
        h.chat._on_exit(old, {'code': 1, 'signal': None, 'saw_init': True, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        self.assertEqual((h.chat.pid(), h.chat._secret._value, h.chat.state, h.chat._bridge._closed), (b, secret, 'idle', False))
        self.assertEqual(h.of('error'), [])
        self.assertTrue(os.path.exists(os.path.join(h.home, 'agent', 'run', 'a-00000000000a.mcp.json')))

    # ---------- 2. один процес на чат крізь close + open ----------

    def test_close_then_open_during_a_pending_spawn_leaves_one_process_and_writes_nothing_for_the_cancelled_turn(self):
        h = Harness(self, {'turns': [[scenarios.text('x')], [scenarios.text('y')]]}, grace_s=3.0)
        h.open()
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        release = self.hold_stop()
        built, real_init = [], agent_stream.Stream.__init__
        agent_stream.Stream.__init__ = lambda self, *a, **k: (built.append(1), real_init(self, *a, **k))[1]
        self.addCleanup(setattr, agent_stream.Stream, '__init__', real_init)
        h.chat.set_config('effort', 'high')                            # простій процес із чужими прапорами: його зупинка висить
        h.chat.run_turn('t2')                                          # хід чекає в запуску, поки A піде
        self.assertTrue(wait_for(lambda: h.chat._spawn_lock.locked()))
        h.chat.close()
        w = h.chat.open()
        time.sleep(0.2)
        self.assertEqual((len(h.argvs()), h.chat.state), (1, 'starting'), 'поки попередній процес іде, нового нема')
        release.set()
        w.join(20)
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 10))
        self.assertTrue(wait_for(lambda: len(live_fakes(h)) == 1, 10), live_fakes(h))
        self.assertEqual((len(built), len(h.argvs())), (1, 2), 'запуск лише один: від open, застарілий хід навіть не стартував процес')
        self.assertEqual(len(h.records('user')), 1, 'скасований хід не записано жодному процесові')
        self.assertEqual(h.of('error'), [])

    def test_a_turn_that_was_closed_is_never_written_even_when_a_fresh_process_is_there(self):
        h = Harness(self, 'two_turns')
        h.open()
        gate = threading.Event()
        real = h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (gate.wait(10), real(epoch))[1]
        h.chat.run_turn('lost')
        h.chat.close()
        h.open()
        gate.set()
        self.assertTrue(h.wait_kind('turn_end', 1, 8))
        time.sleep(0.2)
        self.assertEqual(h.records('user'), [])
        self.assertEqual((h.chat.state, len(live_fakes(h))), ('idle', 1))

    def test_a_spawn_that_was_superseded_while_it_launched_registers_nothing(self):
        h = Harness(self, 'handshake')
        gates, calls = [threading.Event(), threading.Event()], []
        real = h.deps.launch_argv

        def slow():
            calls.append(1)
            gates[len(calls) - 1].wait(10)
            return real()
        h.deps.launch_argv = slow
        self.addCleanup(gates[0].set)
        self.addCleanup(gates[1].set)
        a = h.chat.open()                                              # запуск завис у `launch_argv`
        self.assertTrue(wait_for(lambda: len(calls) == 1))
        h.chat.close()
        b = h.chat.open()                                              # чекає на замок запуску
        gates[0].set()
        a.join(20)
        self.assertTrue(wait_for(lambda: len(calls) == 2, 10), 'другий запуск дійшов до команди')
        self.assertIsNone(h.chat._stream, 'застарілий запуск нічого не зареєстрував')
        gates[1].set()
        b.join(20)
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 10))
        self.assertTrue(wait_for(lambda: len(live_fakes(h)) == 1, 10), live_fakes(h))
        self.assertEqual(h.chat.pid(), live_fakes(h)[0])
        self.assertEqual(h.of('error'), [])

    def test_stop_and_fail_leave_a_chat_alone_when_it_is_no_longer_the_one_that_asked(self):
        h = Harness(self, 'handshake')
        h.open()
        pid, epoch = h.chat.pid(), h.chat._epoch
        self.assertIs(h.chat._stop_process(only=object()), False)
        self.assertIs(h.chat._stop_process(epoch=epoch - 1), False)
        h.chat._fail('process', epoch=epoch - 1)
        self.assertEqual((h.chat.pid(), h.chat.state, h.of('error')), (pid, 'idle', []))
        self.assertTrue(h.chat._secret._value)

    # ---------- 3. зміни стану атомарні ----------

    def test_close_or_an_exit_between_the_spawn_and_the_idle_keeps_their_state(self):
        for what in ('close', 'error'):
            h = Harness(self, 'handshake')
            real = h.chat._spawn

            def spawn(epoch=None, real=real, what=what, h=h):
                s = real(epoch)
                h.chat.close() if what == 'close' else h.chat._to_error('process')
                return s
            h.chat._spawn = spawn
            h.open()
            self.assertEqual(h.chat.state, {'close': 'closed', 'error': 'error'}[what], what)

    def test_an_ask_after_its_turn_ended_gets_no_card_and_no_waiting(self):
        h = start_turn(self, 'handshake')
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertTrue(wait_for(lambda: h.chat.state == 'idle'))
        secret = h.chat._secret._value
        self.assertEqual(bounded_ask(h, secret, WRITE_IN_TASK(h)), agent_policy.deny(ar.NO_TURN_MESSAGE), 'зрозуміла відмова, а не «зупинено дизайнером»')
        self.assertEqual((h.of('permission'), h.chat.pending(), h.chat.state), ([], [], 'idle'))
        h2 = start_turn(self, 'long')                                  # стан ще `running`, а хід уже закінчено
        self.assertTrue(h2.wait_kind('line', 2))
        secret2 = h2.chat._secret._value
        h2.chat._turn['done'] = True
        self.assertEqual(bounded_ask(h2, secret2, WRITE_IN_TASK(h2)), agent_policy.deny(ar.NO_TURN_MESSAGE))
        self.assertEqual((h2.of('permission'), h2.chat.pending(), h2.chat.state), ([], [], 'running'))

    # ---------- другий круг рецензії ----------

    def test_a_mismatched_init_of_a_replaced_stream_leaves_the_new_process_and_turn_alone(self):
        h = Harness(self, 'long')
        h.open()
        a = h.chat._stream
        h.chat._stop_process().join(10)                                # A замінено: наступний хід запустить B
        h.go()
        self.assertTrue(h.wait_kind('line', 2))
        b, secret, turn = h.chat.pid(), h.chat._secret._value, h.chat._turn
        self.assertTrue(b and a.pid != b)
        h.chat._on_init({'type': 'system', 'subtype': 'init', 'permissionMode': 'bypassPermissions'}, a)
        h.chat._mode_mismatch(a)
        time.sleep(0.2)
        self.assertEqual((h.chat.pid(), h.chat._secret._value, h.chat.state, h.chat._turn is turn and turn['done']), (b, secret, 'running', False))
        self.assertEqual(h.of('error'), [])

    def test_ensure_stream_with_a_stale_epoch_is_superseded_and_touches_nothing(self):
        h = Harness(self, 'long', interrupt_wait_s=0.2)
        h.open()
        epoch0 = h.chat._epoch
        h.chat.close().join(10)
        h.open()
        s2 = h.chat._stream
        s2.stopping = True
        with self.assertRaises(ar.Superseded):
            h.chat._ensure_stream(epoch0)
        self.assertEqual((h.chat._stream is s2, live_fakes(h)), (True, [s2.pid]))

    def test_a_turn_hands_its_own_epoch_to_ensure_stream(self):
        h = Harness(self, 'handshake')
        h.open()
        seen, real = [], h.chat._ensure_stream
        h.chat._ensure_stream = lambda epoch=None: (seen.append(epoch), real(epoch))[1]
        epoch = h.chat._epoch
        h.go()
        self.assertTrue(h.wait_kind('turn_end'))
        self.assertEqual(seen, [epoch])

    def test_a_spawn_over_a_registered_stream_stops_the_old_one(self):
        h = Harness(self, 'long')
        h.open()
        old = h.chat._stream
        new = h.chat._spawn()
        self.assertTrue(wait_for(lambda: not alive(old.pid), 8), 'старий процес не лишився без власника')
        self.assertEqual((h.chat._stream is new, live_fakes(h)), (True, [new.pid]))

    def test_a_close_racing_an_open_does_not_overwrite_it(self):
        for point in ('_stop_process', '_finish_turn'):                # крок close, на якому він «застряг», поки йде open
            h = Harness(self, 'handshake')
            h.open()
            h.chat._to_error('process')                                # open дозволено лише з closed/error
            first = h.chat._stream
            entered, gate = threading.Event(), threading.Event()
            real = getattr(h.chat, point)
            box = []

            def hooked(*a, real=real, h=h, entered=entered, gate=gate, box=box, **k):
                if threading.current_thread() is box[0] and not entered.is_set():
                    entered.set()
                    gate.wait(10)
                return real(*a, **k)
            setattr(h.chat, point, hooked)
            self.addCleanup(gate.set)
            th = threading.Thread(target=h.chat.close)
            box.append(th)
            th.start()
            self.assertTrue(entered.wait(8), point)
            w = h.chat.open()
            self.assertTrue(wait_for(lambda: point == '_finish_turn' or h.chat._stream is not first, 10))
            gate.set()
            th.join(10)
            w.join(20)
            self.assertTrue(wait_for(lambda: h.chat.state == 'idle', 10), (point, h.chat.state))
            self.assertTrue(wait_for(lambda: len(live_fakes(h)) == 1, 10), (point, live_fakes(h)))
            self.assertEqual(h.chat.pid(), live_fakes(h)[0], point)
            self.assertNotIn('closed', h.kinds(), point)

    def test_a_mode_mismatch_does_not_finish_a_turn_that_was_not_sent_to_that_stream(self):
        h = Harness(self, 'handshake')
        h.open()
        a = h.chat._stream
        turn = h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event()}
        h.chat._mode_mismatch(a)
        self.assertEqual((h.chat.state, turn['done']), ('error', False))

    # ---------- 4. open не блокує ----------

    def test_open_returns_at_once_while_a_previous_stop_is_still_running(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 3))
        release = self.hold_stop()
        h.chat.close()
        t0 = time.monotonic()
        w = h.chat.open()
        self.assertLess(time.monotonic() - t0, 0.4)
        self.assertIsInstance(w, threading.Thread)
        self.assertEqual(h.chat.state, 'starting')
        self.assertIsNone(h.chat.open(), 'другий open: нічого запускати')
        release.set()
        w.join(20)
        self.assertEqual(h.chat.state, 'idle')

    # ---------- 5. дрібниці ----------

    def test_ensure_stream_returns_the_stream_that_spawn_created(self):
        h = Harness(self, 'handshake')
        h.open()
        h.chat._stop_process().join(10)
        real = h.chat._spawn
        box = []
        h.chat._spawn = lambda epoch=None: (box.append(real(epoch)), h.chat._stop_process(), box[-1])[2]
        self.assertIs(h.chat._ensure_stream(), box[0])

    def test_fail_and_a_mode_mismatch_report_one_error_per_chat(self):
        h = Harness(self, 'handshake')
        h.open()
        a = h.chat._stream
        h.chat._mode_mismatch(a)
        h.chat._mode_mismatch(a)
        h.chat._fail('process')
        self.assertEqual([e['kind'] for e in h.of('error')], ['protocol'])
        self.assertEqual(h.chat.state, 'error')

    # ---------- 6. «Завжди» ----------

    def test_always_only_for_a_name_that_fits_a_rule_and_only_after_the_answer_was_taken(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        th, box = ask_async(h, secret, {'tool_name': '-x--evil', 'input': {}})
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        h.chat.answer_permission(h.chat.pending()[0]['request'], 'allow_always')
        th.join(3)
        self.assertEqual(box['r'], {'behavior': 'allow', 'updatedInput': {}}, 'без updatedPermissions')
        self.assertEqual(h.chat.always(), [])
        self.assertEqual(h.of('permission.done')[-1]['outcome'], 'allow_once')
        th, box = ask_async(h, secret, {'tool_name': 'Fancy_Tool-1', 'input': {}})
        self.assertTrue(wait_for(lambda: h.chat.pending()))
        key = h.chat.pending()[0]['request']
        real = h.chat._bridge.answer
        h.chat._bridge.answer = lambda k, b: False                     # відповідь не прийнято (вже скасовано)
        with self.assertRaises(KeyError):
            h.chat.answer_permission(key, 'allow_always')
        self.assertEqual(h.chat.always(), [], 'правило не з’являється, коли відповідь не прийнято')
        h.chat._bridge.answer = real
        h.chat.answer_permission(key, 'allow_always')
        th.join(3)
        self.assertEqual(h.chat.always(), ['Fancy_Tool-1'])

    # ---------- 7. картка після власного .done ----------

    def test_a_card_whose_wait_was_answered_before_it_was_emitted_is_closed_again(self):
        h = start_turn(self, 'long')
        self.assertTrue(h.wait_kind('line', 2))
        secret = h.chat._secret._value
        real = h.chat._emit

        def emit(kind, payload=None):
            if kind == 'permission':
                h.chat._deny_all('cancel in the gap')                  # скасування між перевіркою й подією картки
            return real(kind, payload)
        h.chat._emit = emit
        th, box = ask_async(h, secret, WRITE_IN_TASK(h))
        th.join(5)
        self.assertFalse(th.is_alive())
        with h.lock:
            seq = [(k, p.get('request')) for k, p in h.events if k in ('permission', 'permission.done')]
        self.assertEqual([k for k, _ in seq], ['permission.done', 'permission', 'permission.done'], 'картка завершується після появи')
        self.assertEqual(len({r for _, r in seq}), 1)

    # ---------- 8. знімки мертвого pid ----------

    def test_snapshots_stop_when_the_process_is_gone(self):
        h = Harness(self, 'long', snapshot_s=0.02)
        h.open()
        stream = h.chat._stream
        calls = []
        real = stream.proc.reaper.remember
        stream.proc.reaper.remember = lambda pid: (calls.append(pid), real(pid))[1]
        h.go()
        self.assertTrue(wait_for(lambda: len(calls) >= 2, 5))
        stream.alive = lambda: False                                   # процес «щойно завершився»
        time.sleep(0.1)                                                # (один можливий знімок у польоті)
        n = len(calls)
        time.sleep(0.25)
        self.assertEqual(len(calls), n, 'після кінця процесу знімків нема')


class Privacy(unittest.TestCase):
    def test_pin_text_never_reaches_the_log_or_events_of_the_runner(self):
        h = Harness(self, 'turn_text')
        h.open()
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
        h.open()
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
        rt = agent_runtime.Runtime(environ=env, which=lambda n, path=None: shutil.which(n, path=path or env['PATH']))
        snap = rt.snapshot()
        self.assertEqual((snap['state'], snap['claude']['version'], snap['auth']['state']), ('ready', '2.1.336', 'logged-in'))
        self.assertNotIn('ACCOUNT-MARKER', json.dumps(snap))
        task = os.path.join(d, 'task')
        os.makedirs(task)
        events = []
        canvas = CanvasStub(lambda: chat)
        self.addCleanup(canvas.stop)
        spec = ar.ChatSpec(chat_id='a-00000000000c', space='s', task='t', task_dir=task)
        chat = ar.Chat(spec, ar.Deps(home=d, launch_argv=rt.launch_argv, claude_path=rt.claude_path, mcp_servers=lambda: [], system_prompt=lambda: 'p',
                                     canvas_port=lambda: canvas.port, environ=env), lambda k, p: events.append(k))
        self.addCleanup(chat.close)
        chat.open().join(20)
        chat.run_turn('hi')
        self.assertTrue(wait_for(lambda: 'turn_end' in events))
        self.assertEqual(spec.session_id, SID)


class PlanReviewFixes(unittest.TestCase):
    """Правки плану-огляду A1: сесія лише з валідного init, «Завжди» не для виходу з плану, `gone` лише після збійного виходу, форма id чату."""

    def test_an_init_with_a_session_id_that_could_pass_for_a_flag_does_not_replace_a_good_one(self):
        for bad in ('-x', 'a b', '', 5):
            sc = {'init': {'session_id': bad}, 'turns': [[{'op': 'text', 'chunks': ['hi']}], [{'op': 'text', 'chunks': ['two']}]]}
            h = Harness(self, sc, session_id=SID)
            h.open()
            h.go('one')
            self.assertTrue(h.wait_kind('turn_end'), bad)
            self.assertEqual(h.spec.session_id, SID, bad)
            h.chat.set_config('mode', 'plan')
            self.assertTrue(wait_for(lambda: h.chat._stream is None))
            h.go('two')
            self.assertTrue(h.wait_kind('turn_end', 2), bad)
            self.assertEqual(h.flag('--resume'), SID, bad)

    def test_always_on_exit_plan_mode_is_an_allow_once(self):
        sc = {'turns': [[{'op': 'tool', 'id': 'toolu_p', 'name': 'ExitPlanMode', 'input': {'plan': 'p'}, 'permission': True, 'result': 'ok'},
                         {'op': 'text', 'chunks': ['ok']}]]}
        h = start_turn(self, sc)
        c = card(h)
        self.assertEqual(c['tool'], 'ExitPlanMode')
        h.chat.answer_permission(c['request'], 'allow_always')
        self.assertTrue(h.wait_kind('turn_end'))
        body = fake_bridge_answers(h)['toolu_p']['body']
        self.assertEqual(body['behavior'], 'allow')
        self.assertNotIn('updatedPermissions', body)
        self.assertEqual(h.chat.always(), [])
        self.assertEqual(h.of('permission.done')[0]['outcome'], 'allow_once')

    def test_a_pre_init_exit_with_code_zero_is_a_process_error_not_gone(self):
        h = Harness(self, 'handshake', session_id=SID)
        h.open()
        stream = h.chat._stream
        h.chat._turn = {'done': False, 'on_end': None, 'stop': threading.Event(), 'sent': stream}
        h.chat.state = 'running'
        h.chat._on_exit(stream, {'code': 0, 'signal': None, 'saw_init': False, 'saw_result': False, 'stopping': False, 'malformed': 0, 'oversized': 0})
        self.assertEqual([e['kind'] for e in h.of('error')], ['process'])
        stream.stop()

    def test_a_chat_id_outside_the_index_shape_is_refused(self):
        for bad in ('../x', 'a-test', 'a-' + '0' * 11, 'a-' + '0' * 13, 'A-' + '0' * 12, ''):
            with self.assertRaises(ValueError, msg=bad) as cm:
                ar.Chat(ar.ChatSpec(chat_id=bad, space='s', task='t', task_dir='x'), ar.Deps(home='h', launch_argv=lambda: None, claude_path=lambda: None,
                        mcp_servers=lambda: [], system_prompt=lambda: '', canvas_port=lambda: 1), lambda k, p: None)
            self.assertEqual(str(cm.exception), 'bad-chat')

    def test_the_mode_sets_agree(self):
        self.assertEqual(set(agent_stream.MODES), set(agent_policy.MODE_VALUES))
        self.assertEqual(set(ar.MODE_INIT), set(agent_policy.MODE_VALUES))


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
import agent_store
import agent_stream

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_KEYS = ('model', 'effort', 'mode')
#: Закритий перелік видів помилок чату. `gone` — розмови з таким id у `claude` нема (`--resume`).
ERROR_KINDS = ('auth', 'limit', 'billing', 'process', 'protocol', 'gone')
#: Текст помилки в подіях — завжди з цієї таблиці: ні клас винятку, ні його текст, ні текст відповіді `claude` у UI не потрапляють.
ERROR_TEXT = {'auth': 'Not logged in to Claude Code', 'limit': 'Usage limit reached', 'billing': 'Billing problem with the Claude account',
              'process': 'claude stopped', 'protocol': 'Unexpected answer from claude', 'gone': 'The conversation is gone'}
#: Відповідь мосту на запит поза живим ходом (картки нікому не потрібні).
NO_TURN_MESSAGE = 'No active turn in Deai: ask again during the next turn.'
#: Що `system/init` каже про режим, який ми просили прапором (`manual` Claude Code може назвати `default`).
MODE_INIT = {'manual': ('manual', 'default'), 'acceptEdits': ('acceptEdits',), 'plan': ('plan',), 'auto': ('auto',)}
PASS_TYPES = ('stream_event', 'assistant', 'user', 'rate_limit_event')
RESULT_KEYS = ('type', 'subtype', 'is_error', 'session_id', 'total_cost_usd', 'usage', 'terminal_reason', 'stop_reason', 'num_turns')
#: Слеш-команди, які бачить UI (спека A3a); решта списку (скіли, плагіни дизайнера) назовні не йде.
SLASH_ALLOWED = ('compact', 'autocompact', 'context')


class Busy(Exception):
    pass


class Superseded(Exception):
    """Запуск чи хід, чий `close`/`open` відбувся, поки він чекав: він нічого не реєструє й нічого не чіпає в чаті."""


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
        if not (isinstance(spec.chat_id, str) and agent_store.CHAT_ID_RE.fullmatch(spec.chat_id)):
            raise ValueError('bad-chat')       # id іде в імена файлів і логів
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
        self._elock = threading.RLock()       # зміни стану + їх події: беруться ДО `_lock`, ніколи під ним (слухач подій може звертатись до чату)
        self._spawn_lock = threading.Lock()   # одночасно виконується один запуск процесу
        self._epoch = 0                       # +1 на кожен `close` і `open`: запуск чи хід із давнішою епохою нічого не реєструє
        self._stoppers = []                   # потоки, що зупиняють процеси цього чату (`Proc.stop` блокує): новий запуск чекає на них
        self._last_event = time.monotonic()    # коли від процесу востаннє надійшов рядок (правило «агент мовчить», спека A8a)

    # ---------- стан і події ----------

    def _emit(self, kind, payload=None):
        try:
            self.sink(kind, payload)
        except Exception:  # noqa: BLE001 — слухач подій не валить чат
            pass

    def _set_state(self, state):
        with self._elock:
            with self._lock:
                if self.state == state:
                    return
                self.state = state
            self._emit('state', {'state': state})

    def _cas_state(self, expected, new, guard=None):
        """Перевірка й зміна стану під одним замком (подія — у порядку змін). `expected` — стан чи кортеж станів; `guard()` кличеться під замком чату.
        → чи стан тепер `new` саме через цю зміну чи вже був ним; `False`, коли умова не виконана."""
        if isinstance(expected, str):
            expected = (expected,)
        with self._elock:
            with self._lock:
                if self.state not in expected or (guard is not None and not guard()):
                    return False
                if self.state == new:
                    return True
                self.state = new
            self._emit('state', {'state': new})
        return True

    def _to_error(self, kind):
        """Стан `error` з ОДНІЄЮ подією помилки на чат: чат, що вже в `error`, не повідомляє про другу."""
        with self._elock:
            with self._lock:
                first = self.state != 'error'
                self.state = 'error'
            if first:
                self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
                self._emit('state', {'state': 'error'})

    def current(self, config_id):
        """Підтверджене значення налаштування (`model`, `effort`, `mode`): записується в чат лише після `system/init` процесу, запущеного з ним."""
        return getattr(self.spec, config_id, None) if config_id in CONFIG_KEYS else None

    # ---------- запуск ----------

    def open(self):
        """Запустити процес (`claude`, з `--resume`, коли є id сесії). НЕ блокує: стан `starting` виставлено одразу, пошук зупинки попереднього
        процесу й сам запуск ідуть у робочому потоці, який і повертаємо (`None`, коли чат уже запущено); результат — подія стану (`idle` чи
        `error`). Хід може почати лише чат у стані `idle`. Жоден публічний виклик `Chat` не блокує: кому потрібно дочекатись (`open`, `close`),
        робить `.join()` повернутого потоку."""
        with self._elock:
            with self._lock:
                if self.state not in ('closed', 'error'):
                    return None               # другий `open` не запускає другий процес
                self._closing = False
                self._epoch += 1
                epoch = self._epoch
                self._bridge.reopen()
                self.state = 'starting'       # у тому ж замку: два одночасні `open` не пройдуть обидва
            self._emit('state', {'state': 'starting'})
        return self._worker(lambda: self._open_run(epoch), 'agent-open-' + self.spec.chat_id)

    def _open_run(self, epoch):
        try:
            self._spawn(epoch)
        except Superseded:
            return                            # `close`/`open` відбулися, поки ми чекали: чат уже не наш
        except SpawnFail as e:
            if not self._closing:             # `close` встиг раніше за запуск: це не збій, чат закрито
                self._fail(e.kind, epoch)
            return
        except Exception:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо
            if not self._closing:
                self._fail('process', epoch)
            return
        self.last_active = time.monotonic()
        # процес міг уже вийти (немає сесії): тоді стан виставив обробник виходу; `close` теж не має бути перекритим
        if self._cas_state('starting', 'idle', guard=lambda: not self._closing and self._epoch == epoch):
            self._apply_held()

    def _flags_for(self):
        eff = {k: self._want.get(k, getattr(self.spec, k)) for k in CONFIG_KEYS}
        return eff

    def _spawn(self, epoch=None):
        """Запустити процес і зареєструвати його; → потік. Епоха, що змінилась (`close`/`open`), — `Superseded`, `close` — `SpawnFail`."""
        with self._lock:
            if epoch is None:
                epoch = self._epoch
        with self._spawn_lock:                # один запуск за раз: застарілий не псує файл і секрет наступного
            return self._spawn_locked(epoch)

    def _spawn_locked(self, epoch):
        with self._lock:
            pending = list(self._stoppers)
        for t in pending:                     # попередній процес (`--resume` читає сесію, яку він ще дописує) мусить піти до запуску нового
            t.join(self.deps.grace_s + 15.0)
        with self._lock:
            if self._closing:                 # `close` вже пройшов: нового процесу не буде
                raise SpawnFail('process')
            if epoch != self._epoch:          # `close` + `open` відбулися, поки ми чекали: процес запускає вже `open`
                raise Superseded()
            self._stoppers = [x for x in self._stoppers if x.is_alive()]
            self._bridge.reopen()             # новий процес — нове життя реєстру (його закривають вихід і зупинка попереднього)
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
                if epoch != self._epoch:
                    raise Superseded()
                old, self._stream, self._used = self._stream, stream, used
                self._last_event = time.monotonic()
            if old is not None:               # процес, якого ніхто вже не веде, не лишаємо жити
                self._stop_in_worker(old)
            stream.start()
            return stream
        except BaseException:
            self._secret.revoke()
            self._drop_cfg()
            if stream is not None:
                with self._lock:
                    if self._stream is stream:
                        self._stream = None
                self._stop_in_worker(stream)  # процес уже міг стартувати: не лишаємо живого `claude` без власника
            raise

    def _fail(self, kind, epoch=None):
        if self._stop_process(epoch=epoch) is False:
            return                            # чат уже не той, що запускався
        self._to_error(kind)

    def _worker(self, fn, name):
        """`Proc.interrupt()` і `Proc.stop()` блокують (сигнали з очікуванням): ніколи не на потоці виклику (потік запиту, потік під замком чату)."""
        t = threading.Thread(target=fn, name=name, daemon=True)
        t.start()
        return t

    def _stop_in_worker(self, stream):
        t = self._worker(stream.stop, 'agent-stop-' + self.spec.chat_id)
        with self._lock:
            self._stoppers = [x for x in self._stoppers if x.is_alive()] + [t]
        return t

    def _stop_process(self, epoch=None, only=None):
        """Зупинити поточний процес і закрити міст: секрет відкликано, відкриті запити відхилено, реєстр закрито, файл із секретом прибрано (усе під
        одним замком із відчепленням потоку). Сама зупинка (SIGTERM, пільга, SIGKILL) іде в робочому потоці; його й повертаємо (`None`, коли
        зупиняти нічого). `epoch`/`only`: зупиняти лише коли чат ще тієї епохи / процес ще той самий (інакше `False`, нічого не чіпаємо)."""
        with self._lock:                      # «Стоп», хід і закриття можуть зупиняти процес одночасно: другий уже нічого не знайде
            if (epoch is not None and epoch != self._epoch) or (only is not None and self._stream is not only):
                return False
            s, self._stream = self._stream, None
            self._secret.revoke()
            items = self._bridge.cancel_all(agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)      # жодне очікування мосту не переживає процес
            self._drop_cfg()
        self._announce(items)
        return self._stop_in_worker(s) if s is not None else None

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
            ok = isinstance(value, str) and value in agent_policy.MODE_VALUES        # нехешоване значення (`[]`, `{}`) — відмова, не TypeError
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
            s = self._stream
            stale = s is not None and self._changed() and self.state == 'idle'
        if stale:
            self._stop_process(only=s)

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
            if not self._on_init(obj, stream):
                return
        elif t == 'rate_limit_event' and isinstance(obj.get('rate_limit_info'), dict):
            info = obj['rate_limit_info']
            self.rate = {k: info.get(k) for k in ('status', 'resetsAt', 'rateLimitType')}
        clean = clean_line(obj)
        if clean is not None:
            self._emit('line', clean)
        if t == 'result':
            self._on_result(obj)

    def _on_init(self, obj, stream):
        """`system/init` підтверджує, з чим процес запустився. Режим, якого ми не просили, — чат не працює в ньому: процес зупиняється, помилка."""
        used = self._used
        if obj.get('permissionMode') not in MODE_INIT.get(used.get('mode'), ()):
            threading.Thread(target=self._mode_mismatch, args=(stream,), name='agent-mode-fail', daemon=True).start()
            return False
        model = obj.get('model')
        with self._lock:
            sid = obj.get('session_id')
            if isinstance(sid, str) and agent_stream.VALUE_RE.fullmatch(sid):        # id, що став би прапором чи пробілом, не замінює добрий
                self.spec.session_id = sid
            self.spec.mode = used['mode']
            if used.get('model') and isinstance(model, str) and used['model'] in model:      # записуємо лише підтверджене
                self.spec.model = used['model']
            if used.get('effort'):
                self.spec.effort = used['effort']
            self._want = {k: v for k, v in self._want.items() if v != used.get(k)}
        self._emit('config', dict(self._config_payload(), actual={'model': model, 'mode': obj.get('permissionMode')}))
        return True

    def _mode_mismatch(self, stream):
        """Лише для процесу, що ще поточний: init замінного процесу не чіпає ні нового процесу, ні нового ходу."""
        if self._stop_process(only=stream) is False:
            return
        self._to_error('protocol')
        with self._lock:
            t = self._turn
            mine = t is not None and not t['done'] and t.get('sent') is stream
        if mine:
            self._finish_turn('error', error='protocol', crashed=True)

    def _on_result(self, obj):
        kind = classify_result(obj, self.rate)
        reason = obj.get('terminal_reason') if isinstance(obj.get('terminal_reason'), str) else ('error' if kind else 'completed')
        if kind:
            self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
        self._finish_turn(reason, error=kind, result=obj)

    def _on_exit(self, stream, info):
        """Вихід процесу. Чи він ще поточний, вирішується в ОДНОМУ замку з усім, чим він володів (потік, секрет, реєстр, файл, стан): застарілий вихід
        (чат уже має наступний процес чи закритий) не чіпає нічого, окрім прибирання власних нащадків."""
        turn = kind = None
        items = []
        with self._elock:
            with self._lock:
                current = stream is self._stream
                if current:
                    self._stream = None
                    self._secret.revoke()
                    items = self._bridge.cancel_all(agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)   # очікування мосту не переживає процес
                    self._drop_cfg()
                    t = self._turn
                    turn = t if t is not None and not t['done'] and t.get('sent') is stream else None      # хід, що ніс саме цей процес
                    cancelled = self._cancelled
                    gone = stream.resumed and not info['saw_init'] and not info['stopping'] and info['code'] != 0     # вихід із кодом 0 до init — не «сесію втрачено»
                    if turn is not None:
                        kind = None if cancelled else ('gone' if gone else 'process')       # «Стоп» до відповіді `claude` — не збій
                    elif gone:
                        kind = 'gone'
                    elif info['code'] not in (0, None) and not info['stopping']:
                        kind = 'process'
                    if kind is not None:
                        first = self.state != 'error'                          # чат, що вже повідомив про помилку, не повідомляє про другу
                        self.state = 'error'
            if current:
                self._announce(items)
                if kind is not None and first:
                    self._emit('error', {'kind': kind, 'text': ERROR_TEXT[kind]})
                    self._emit('state', {'state': 'error'})
        try:
            stream.proc.reaper.reap()         # фонові оболонки, що пережили `claude`, знайшли знімки
        except Exception:  # noqa: BLE001
            pass
        if turn is not None:
            if kind is None:
                self._finish_turn('aborted_streaming', cancelled=True)
            else:
                self._finish_turn('error', error=kind, crashed=True)

    # ---------- хід ----------

    def run_turn(self, content, on_end=None):
        """Почати хід у фоні. `content` — текст чи блоки `text`/`image` (base64). `Busy`, коли чат не вільний. `on_end(stopReason)` — по завершенні."""
        agent_stream.user_line(content)       # хибний вміст — `ValueError` ДО зміни стану
        with self._elock:
            with self._lock:
                if self.state != 'idle':
                    raise Busy(self.state)
                self.state = 'running'
                self._cancelled = False
                self.rate = None              # ліміт, побачений у попередньому ході, не належить помилці цього
                self._turn = {'done': False, 'on_end': on_end, 'stop': threading.Event()}
                turn = self._turn
            self._emit('state', {'state': 'running'})
        t = threading.Thread(target=self._send_turn, args=(content, turn), name='agent-turn-' + self.spec.chat_id, daemon=True)
        t.start()
        return t

    def _ensure_stream(self, epoch=None):
        """Живий процес чату або новий. `epoch` — епоха, яку вхопив хід (`None`: поточна)."""
        with self._lock:
            if epoch is None:
                epoch = self._epoch
            s = self._stream
            if s is not None and s.alive() and not s.stopping:
                return s
        if s is not None:                     # зупинений (SIGINT) процес: даємо йому вийти самому (скинути сесію на диск), лише тоді добиваємо
            deadline = time.monotonic() + self.deps.interrupt_wait_s
            while s.alive() and time.monotonic() < deadline:
                time.sleep(0.02)
            if self._stop_process(epoch=epoch, only=s) is False:
                with self._lock:
                    moved = self._epoch != epoch
                if moved:                 # (інакше процес просто вже пішов сам)
                    raise Superseded()    # чат уже не той, для якого хід запускає процес
        return self._spawn(epoch)

    def _snapshots(self, stop, stream):
        while not stop.wait(self.deps.snapshot_s):
            if not stream.alive():            # pid завершеного процесу міг дістатись чужому: знімків після його кінця не робимо
                return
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
        with self._lock:
            epoch = self._epoch
        try:
            stream = self._ensure_stream(epoch)
        except Superseded:                    # `close`/`open` відбулися, поки ми чекали запуск: хід скасовано, нічого не пишемо
            self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            return
        except SpawnFail as e:
            kind = e.kind
        except Exception:  # noqa: BLE001 — будь-який збій запуску: так само, як у `open` (рядок помилки з «Повторити»), без тексту причини
            kind = 'process'
        if kind is not None:
            if self._closing or self._epoch != epoch:
                self._finish_turn('aborted_streaming', cancelled=True, crashed=True)
            else:
                self._fail(kind, epoch)
                self._finish_turn('error', error=kind, crashed=True)
            return
        try:
            with self._lock:
                cancelled, closing = self._cancelled, self._closing
                live = turn is self._turn and not turn['done']
            if not live:                      # хід уже закінчено (`close`, а то й `open` після нього): ніщо не пишеться, процес належить чату
                return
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
                self._to_error('process')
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
        with self._elock:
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
            stream.stopping = True            # одразу: наступний хід не має взяти цей процес, поки робочий потік ще шле йому сигнали
            self._worker(stream.interrupt, 'agent-interrupt-' + self.spec.chat_id)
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
            def turn_live():
                t = self._turn
                return t is not None and not t['done']
            if not self._cas_state(('running', 'waiting'), 'waiting', guard=turn_live):
                self._bridge.answer(w.key, agent_policy.deny(NO_TURN_MESSAGE))      # хід уже скінчився: картка нікому не потрібна
                return w.wait()
            self._emit(kind, dict(card, request=w.key))
            if w.body is not None:            # відповідь (скасування) прийшла між перевіркою й карткою: картка не лишається без закриття
                self._emit(kind + '.done', {'request': w.key, 'outcome': 'cancelled'})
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
        self._emit(typ + '.done', {'request': key, 'outcome': outcome})
        self._cas_state('waiting', 'running', guard=lambda: not self._bridge.pending())

    def answer_permission(self, key, kind):
        """`kind`: `allow_once | allow_always | reject_once`. Невідомий вид — `PolicyError('bad-option')`, запит лишається відкритим."""
        if kind not in agent_policy.BUTTON_KINDS:
            raise agent_policy.PolicyError('bad-option')
        w = self._bridge.get(key, 'permission')
        if w is None:
            raise KeyError(key)
        req = w.meta['req']
        if kind == 'allow_always' and (not agent_policy.TOOL_NAME_RE.fullmatch(req['tool_name']) or req['tool_name'] in agent_policy.NEVER_ALWAYS):
            kind = 'allow_once'               # «Завжди» лише для імені, що годиться в правило й не є виходом з плану; інакше — дозвіл на раз
        if kind == 'allow_once':
            body = agent_policy.allow(req['input'])
        elif kind == 'allow_always':
            body = agent_policy.allow_always(req['input'], req['tool_name'])
        else:
            body = agent_policy.deny(agent_policy.DECLINE_MESSAGE)
        if not self._bridge.answer(key, body):
            raise KeyError(key)
        if kind == 'allow_always':
            with self._lock:
                self._always.add(req['tool_name'])        # правило — лише після того, як відповідь справді прийнято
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

    def _announce(self, items):
        """Закрити картки запитів, на які мост уже відповів скасуванням; чат, що чекав, знову «працює»."""
        for w in items:
            self._emit(w.kind + '.done', {'request': w.key, 'outcome': 'cancelled'})
        self._cas_state('waiting', 'running')

    def _deny_all(self, message, close=False):
        """Відповісти відмовою на ВСІ відкриті запити мосту (скасування, кінець ходу, закриття)."""
        self._announce(self._bridge.cancel_all(agent_policy.deny(message), close=close))

    # ---------- закриття ----------

    def close(self, reason='closed'):
        """Зупинити чат: відповісти на запити, SIGTERM групі, SIGKILL після пільги, прибрати фонові оболонки. Не блокує: зупинка процесу йде в робочому
        потоці, який і повертаємо (`None`, коли процесу не було): кому потрібно дочекатись, робить `.join()`."""
        with self._lock:
            self._closing = True
            self._epoch += 1
            epoch = self._epoch
        stopper = self._stop_process(epoch=epoch) or None      # відкриті запити мосту відхиляє й реєстр закриває вона (секрет, картки, потоки маршруту)
        self._finish_turn('aborted_streaming', cancelled=True, crashed=True)      # хід, що йшов, закінчується скасованим: `on_end` звільняє слот
        if self._cas_state(('closed', 'starting', 'idle', 'running', 'waiting', 'error'), 'closed', guard=lambda: self._epoch == epoch):
            self._emit('closed', {'reason': reason})          # `open` між нашим кроком і цим не перекривається: тоді чат уже не закритий
        return stopper
```

- [ ] **Step 4: Run them green**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -W ignore::ResourceWarning -m unittest "$@"; }
ptest tests.test_agent_runner 2>&1 | tail -8
```

Expected: `Ran 115 tests ... OK`, about twenty seconds. If a test is flaky, fix the test with a bounded wait (`wait_for`), never a longer sleep.

- [ ] **Step 5: Mutation proof (full strictness)**

Spawn flags, resume, the secret lifecycle, config confirmation, cancel order, the stop-before-write rule, the error-text rule, the clean-line rules and the process cleanup must be killed. Run this block alone: it is the heaviest of the plan (one test run per row).

Rows (126): `runner-hooks-always-off`, `runner-never-resumes`, `runner-secret-not-in-the-bridge-env`, `runner-mode-not-confirmed`, `runner-model-stored-unconfirmed`, `runner-always-respawns`, `runner-never-respawns`, `runner-config-not-held`, `runner-held-never-applied`, `runner-held-no-restart`, `runner-bypass-allowed`, `runner-model-unchecked`, `runner-bad-content-after-state-change`, `runner-cancel-when-idle-true`, `runner-cancel-skips-the-denials`, `runner-writes-after-a-stop`, `runner-answer-kind-unchecked`, `runner-always-not-kept`, `runner-secret-unchecked`, `runner-gone-not-detected`, `runner-exit-fails-a-turn-not-sent-to-it`, `runner-sent-marked-after-the-write`, `runner-rate-not-kept`, `runner-limit-from-text-only`, `runner-account-lines-pass`, `runner-init-unreduced`, `runner-unknown-lines-pass`, `runner-result-text-passes`, `runner-open-lets-an-exception-out`, `runner-no-snapshots`, `runner-exit-without-cleanup`, `runner-close-leaves-the-turn-open`, `runner-logs-the-prompt`, `runner-reuses-a-dying-process`, `runner-answers-pass-an-unknown-request`, `runner-env-not-extended`, `runner-cancel-no-sigint`, `runner-spawn-failure-leaves-the-process`, `runner-noise-line-ends-the-turn`, `runner-rate-event-dropped-from-the-stream`, `runner-cancel-interrupts-on-the-calling-thread`, `runner-cancel-marks-the-stream-late`, `runner-close-stops-on-the-calling-thread`, `runner-config-restart-stops-on-the-calling-thread`, `runner-failed-start-stops-on-the-calling-thread`, `runner-spawn-does-not-wait-for-the-dying-process`, `runner-stoppers-not-tracked`, `runner-spawn-keeps-the-registry-closed`, `runner-auto-allow-hand-built`, `runner-once-allow-hand-built`, `runner-always-allow-hand-built`, `runner-question-allow-hand-built`, `runner-hand-built-allow-with-input-only-in-source`, `runner-always-reaches-argv`, `runner-always-reaches-the-config-file`, `runner-exit-error-doubled`, `runner-exit-always-current`, `runner-spawn-ignores-the-epoch`, `runner-spawn-registers-a-superseded-stream`, `runner-spawn-not-serialised`, `runner-send-ignores-a-finished-turn`, `runner-open-blocks`, `runner-open-sets-idle-unconditionally`, `runner-cas-ignores-the-expected-state`, `runner-ask-ignores-a-finished-turn`, `runner-ask-waiting-from-any-state`, `runner-card-not-closed-after-the-gap`, `runner-always-name-unchecked`, `runner-always-added-before-the-answer`, `runner-snapshot-of-a-dead-pid`, `runner-ensure-rereads-the-stream`, `runner-fail-reports-twice`, `runner-stop-ignores-only`, `runner-stop-ignores-the-epoch`, `runner-fail-ignores-the-epoch`, `runner-second-turn-allowed`, `runner-stop-reported-as-crash`, `runner-rate-not-reset`, `runner-error-text-leaks-the-cause`, `runner-open-twice-starts-two`, `runner-back-to-running-forgotten`, `runner-secret-survives-the-stop`, `runner-secret-survives-the-exit`, `runner-stop-keeps-the-registry-open`, `runner-stop-leaves-the-asks-open`, `runner-crash-keeps-the-state`, `runner-open-failure-after-close-is-an-error`, `runner-dead-before-write-double-error`, `runner-exit-keeps-the-registry-open`, `runner-exit-leaves-the-asks-open`, `runner-spawn-installs-after-close`, `runner-mismatch-ignores-the-stream`, `runner-mismatch-finishes-any-turn`, `runner-spawn-orphans-the-old-stream`, `runner-close-overwrites-a-newer-open`, `runner-close-stops-a-newer-process`, `runner-no-turn-message`, `runner-any-system-line-is-an-init`, `runner-close-returns-no-worker`, `runner-ensure-takes-its-own-epoch`, `runner-spawn-after-close`, `runner-cfg-path-recorded-late`, `runner-spawn-failure-keeps-secret-file`, `runner-send-after-close`, `runner-dead-before-write-hangs-the-turn`, `runner-spawn-failure-in-a-turn-is-protocol`, `runner-interrupted-process-not-waited-for`, `runner-idle-before-turn-end`, `runner-init-tools-unfiltered`, `runner-init-slash-unfiltered`, `runner-denials-keep-input`, `runner-model-usage-passes-whole`, `runner-context-window-not-in-turn-end`, `runner-context-window-accepts-bool`, `runner-ask-after-stop-gets-a-card`, `runner-pid-of-a-dead-process`, `runner-last-event-never-moves`, `runner-always-not-seeded`, `runner-pending-ids-only`, `runner-pending-payload-not-kept`, `fix-mode-unhashable-raises-typeerror`, `fix-init-session-id-unchecked`, `fix-mode-sets-drift-init`, `fix-runner-ignores-never-always`, `fix-chat-init-id-unchecked`, `fix-gone-ignores-exit-code`.

One call per block below (at most ten rows each, in the foreground, never two at once).

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-hooks-always-off \
  runner-never-resumes \
  runner-secret-not-in-the-bridge-env \
  runner-mode-not-confirmed \
  runner-model-stored-unconfirmed \
  runner-always-respawns \
  runner-never-respawns \
  runner-config-not-held \
  runner-held-never-applied \
  runner-held-no-restart
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-bypass-allowed \
  runner-model-unchecked \
  runner-bad-content-after-state-change \
  runner-cancel-when-idle-true \
  runner-cancel-skips-the-denials \
  runner-writes-after-a-stop \
  runner-answer-kind-unchecked \
  runner-always-not-kept \
  runner-secret-unchecked \
  runner-gone-not-detected
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-exit-fails-a-turn-not-sent-to-it \
  runner-sent-marked-after-the-write \
  runner-rate-not-kept \
  runner-limit-from-text-only \
  runner-account-lines-pass \
  runner-init-unreduced \
  runner-unknown-lines-pass \
  runner-result-text-passes \
  runner-open-lets-an-exception-out \
  runner-no-snapshots
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-exit-without-cleanup \
  runner-close-leaves-the-turn-open \
  runner-logs-the-prompt \
  runner-reuses-a-dying-process \
  runner-answers-pass-an-unknown-request \
  runner-env-not-extended \
  runner-cancel-no-sigint \
  runner-spawn-failure-leaves-the-process \
  runner-noise-line-ends-the-turn \
  runner-rate-event-dropped-from-the-stream
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-cancel-interrupts-on-the-calling-thread \
  runner-cancel-marks-the-stream-late \
  runner-close-stops-on-the-calling-thread \
  runner-config-restart-stops-on-the-calling-thread \
  runner-failed-start-stops-on-the-calling-thread \
  runner-spawn-does-not-wait-for-the-dying-process \
  runner-stoppers-not-tracked \
  runner-spawn-keeps-the-registry-closed \
  runner-auto-allow-hand-built \
  runner-once-allow-hand-built
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-always-allow-hand-built \
  runner-question-allow-hand-built \
  runner-hand-built-allow-with-input-only-in-source \
  runner-always-reaches-argv \
  runner-always-reaches-the-config-file \
  runner-exit-error-doubled \
  runner-exit-always-current \
  runner-spawn-ignores-the-epoch \
  runner-spawn-registers-a-superseded-stream \
  runner-spawn-not-serialised
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-send-ignores-a-finished-turn \
  runner-open-blocks \
  runner-open-sets-idle-unconditionally \
  runner-cas-ignores-the-expected-state \
  runner-ask-ignores-a-finished-turn \
  runner-ask-waiting-from-any-state \
  runner-card-not-closed-after-the-gap \
  runner-always-name-unchecked \
  runner-always-added-before-the-answer \
  runner-snapshot-of-a-dead-pid
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-ensure-rereads-the-stream \
  runner-fail-reports-twice \
  runner-stop-ignores-only \
  runner-stop-ignores-the-epoch \
  runner-fail-ignores-the-epoch \
  runner-second-turn-allowed \
  runner-stop-reported-as-crash \
  runner-rate-not-reset \
  runner-error-text-leaks-the-cause \
  runner-open-twice-starts-two
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-back-to-running-forgotten \
  runner-secret-survives-the-stop \
  runner-secret-survives-the-exit \
  runner-stop-keeps-the-registry-open \
  runner-stop-leaves-the-asks-open \
  runner-crash-keeps-the-state \
  runner-open-failure-after-close-is-an-error \
  runner-dead-before-write-double-error \
  runner-exit-keeps-the-registry-open \
  runner-exit-leaves-the-asks-open
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-spawn-installs-after-close \
  runner-mismatch-ignores-the-stream \
  runner-mismatch-finishes-any-turn \
  runner-spawn-orphans-the-old-stream \
  runner-close-overwrites-a-newer-open \
  runner-close-stops-a-newer-process \
  runner-no-turn-message \
  runner-any-system-line-is-an-init \
  runner-close-returns-no-worker \
  runner-ensure-takes-its-own-epoch
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-spawn-after-close \
  runner-cfg-path-recorded-late \
  runner-spawn-failure-keeps-secret-file \
  runner-send-after-close \
  runner-dead-before-write-hangs-the-turn \
  runner-spawn-failure-in-a-turn-is-protocol \
  runner-interrupted-process-not-waited-for \
  runner-idle-before-turn-end \
  runner-init-tools-unfiltered \
  runner-init-slash-unfiltered
```

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" runner-denials-keep-input \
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

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" fix-mode-unhashable-raises-typeerror \
  fix-init-session-id-unchecked \
  fix-mode-sets-drift-init \
  fix-runner-ignores-never-always \
  fix-chat-init-id-unchecked \
  fix-gone-ignores-exit-code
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

Expected: every run `OK` except the failures already listed in Task 0 Step 2 (and nothing else); the `tests` count is the Task 0 count plus 350 (the nine new test files: 22 + 48 + 35 + 46 + 8 + 25 + 24 + 27 + 115 = 350; the bridge and MCP files together are the 33 of Task 5); node `# fail 0`. The repo's own guards (`tests/test_no_network.py`, the Cyrillic-literal and hygiene checks) are part of this run: they must stay green with the new files in place.

- [ ] **Step 2: The full mutation table (everything, one process at a time)**

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"
python3 -B "$MUT/mutate.py" --anchors
python3 -B "$MUT/mutate.py" all 2>&1 | tee "$MUT/all.log" | grep -v '^killed'
echo "mutate-exit=${PIPESTATUS[0]}"
grep -c '^killed' "$MUT/all.log"
```

`--anchors` runs no test: it must print `392 rows, 0 bad anchors`. The `all` run takes well over an hour; where a single shell call is limited to ten minutes, run the rows of the eight Step 5 lists instead, in batches of at most ten names per call (one process at a time, every call in the foreground), and collect the output lines into `$MUT/all.log`.

Run it in the FOREGROUND of a normal shell, never as `nohup … &` (a backgrounded shell makes SIGINT ignored for every child, which changes what the signal tests see). Expected: nothing is printed except `mutate-exit=0` and a count of `392` `killed` lines; no `SURVIVED`, `BAD-ANCHOR`, `TIMEOUT`, `ORPHAN`. A `TIMEOUT` is NOT a kill: bound the test and run the row again. Do not run two mutation processes at once.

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

Report: the commit SHAs of Tasks 1–8, the test counts per file and in total, the mutation count (`392`, all killed), and the interface list of this plan for the controller to hand to plans A2–A5. Nothing is pushed: the controller decides.

---

## Review rounds (implementation)

A1 was built in two worktrees and gated on 11.12.2026 (`94b7aa62`). One line per fix round, mapped to the tasks whose code it changed; the built code of every round is already in the blocks above.

- T1 `f4183985`: Task 1 (no signals to a reaped pid, SIGKILL sweep, `_seen` restore, 0600 logs, env whitelist).
- T3 `f26d1bcc`, `52b6d7c3`, `785913fc`: Task 3 (ready row first, lifetime cap, real result/thinking/partial shapes, `noise`, bridge contract, input and flag checks, stack dump on SIGUSR1).
- T4 `47e16d1d`, `e254387b`: Task 4 (tabs kept, real outside path, odd and glob paths, raw answer labels, overflow mark, `Glob`-only pattern check).
- T5 `7f5e37d4`, `68e2c2bb`: Task 5 (id from head or tail of an over-long line, exit and secret tests, closed connections, UTF-8 stdio, `allow` needs `updatedInput`).
- T6 `b53b83dc`: Task 6 (rows normalised on read, `create` validates, unhashable modes, one lock, title set once, 0700 directory).
- T7 `56bffa12`, `388dc33a`: Task 7 (absolute executable `claude` only, no inherited stdin, login shell killed as a group, copies from the cache, injected `PATH`, Windows).
- T2 `6257f8e3`, `67843210`: Task 2 (a bad line never kills the reader, ASCII-safe user lines, private config written safely, size caps weighted for ASCII escapes, no line after exit, handler errors counted, `len % 4` for images).
- Final-pass minors `3ce7265c`: Task 4 (`TOOL_NAME_RE` starts with a letter), Task 5 (`call` catches `ValueError`, nested id at the tail), Task 6 (title first line only).
- T8 `ec7fbe1e`, `1524a673`: Task 8 (stale exit, one process per chat across close and open, atomic state, non-blocking `open()`, one error per chat, `NO_TURN_MESSAGE`, always after a taken answer, card after its own `.done`).
- Plan-wide `f86a81e1` (PW1–PW10): PW1 unhashable mode, PW2 session id from `init`, PW6 `NEVER_ALWAYS`, PW8 chat id shape, PW9 `gone` needs a failed exit: Task 8; PW3 `seam: True`: Task 7; PW4 deny text and `mcp_result` pinned, PW5 mode sets pinned, PW7 bounded text cleaning: Tasks 4 and 8; PW8 `CHAT_ID_RE` and the row filter: Task 6; PW10 `_exited` check first: Task 2.
- Post-gate `94b7aa62`: Task 2 (deterministic exit-drain test), Tasks 4 and 6 (`NEVER_ALWAYS` in `decide`, `allow_always`, `clean_always`), Task 4 (the `…` mark after heavy filtering).

## Spec deviations (what the built code does differently from the spec)

1. **The bridge denies on its own in one case:** an ask while the chat has no live turn (a background agent or shell asking between turns) is denied with `NO_TURN_MESSAGE`, with no card. Spec A3 says the bridge never denies on its own; whether a real `claude` can ask outside a turn is on the hand checklist.
2. **`--system-prompt-snapshot` is not used:** the append text is fixed per conversation (see Task 2), and the spec lines that put changing guidance into the system prompt are carried by the user line instead.
3. **`clean_line` drops every `system` line except `init`** (hooks, `ui_log`, `status`, `thinking_tokens`, `task_summary`, `post_turn_summary`); `rate_limit_event` is kept. The normaliser of plan A2 must not expect the dropped lines.
4. **«Завжди для цього» is never offered for `ExitPlanMode`:** an approval of the plan is always allow-once (not in the spec).
5. **`gone` is only a resumed process that exits before `init` with a non-zero code;** code 0 before `init` is no error and the next turn respawns. A process killed by a signal (negative code) still reads as `gone` (open: hand check 2 and plan A4).
6. **Auth probe failure keeps `ready`** with `auth.state: 'unknown'` instead of blocking the turn.
7. **Limits the spec does not give** (set here): `MAX_IMAGE_B64`, `MAX_IMAGES`, `MAX_LINE_BYTES`, the bridge `MAX`, `ALWAYS_MAX`, `INTERRUPT_WAIT_S`, `STOP_GRACE_S`, `EXIT_DRAIN_S`, `EXIT_BUSY_MAX_S`.
8. **The normaliser is plan A2's** (spec §5/A5 implies A1): A1 only cleans lines.

## Appendix A: mutation script (outside the repo)

Save as `$MUT/mutate.py` (`MUT="${TMPDIR:-/tmp}/deai-agent-a1-mut"`) and run from the repo root: `python3 -B "$MUT/mutate.py" <name>... | all | --anchors`. The table has **392 rows**, listed once, grouped by the file each row mutates (Task 1: 24, Task 2: 55, Task 3: 35, Task 4: 54, Task 5: 34, Task 6: 33, Task 7: 31, Task 8: 126; the per-task lists of Step 5 are exactly these groups). Each row replaces ONE fragment (the fragment must occur exactly once, otherwise the result is `BAD-ANCHOR`), runs the named tests under a throwaway `HOME` and `DEAI_HOME`, and always restores the file. `killed` is the only good result. `TIMEOUT` is not a kill. `--anchors` runs no test: it only checks that every fragment occurs exactly once in its file. After the run the script lists orphan processes of its own (fake `claude`, signal-ignoring children) and fails if any appeared. If a fragment of a task drifts when you adapt the code, fix the anchor to the new text: never loosen the test. The table is the one the A1 gate ran (post-gate state, 94b7aa62): the rows of the two worktrees A1 was built in, the plan-wide fix round and the post-gate round, merged into one script.

````python
"""Mutation runner (kept OUTSIDE the repo): `python3 -B "$MUT/mutate.py" <name>... | all | --anchors`, run from the repo root.
`--anchors` runs no test: it only checks that every row's fragment occurs exactly once in its file.
Each mutation replaces ONE fragment, runs the named test command, expects it to go RED, and always restores the file.
killed = good. SURVIVED = the guard is fictional: add a test, never weaken the mutation. BAD-ANCHOR = the code drifted: fix the anchor.
TIMEOUT = the run hung: NOT a kill (a hang proves nothing); make the test bounded.
Run it to the end and in the FOREGROUND: an interrupted run can leave a file mutated (`git diff` shows it)."""
import os
import shutil
import subprocess
import sys
import tempfile

U = ['python3', '-B', '-m', 'unittest']
M = {}


def row(name, path, old, new, tests):
    M[name] = (path, old, new, U + list(tests))


S, P, L, B, R, T, X, F = ('app/agent_stream.py', 'app/agent_proc.py', 'app/agent_policy.py', 'app/agent_bridge.py', 'app/agent_runner.py', 'app/agent_runtime.py',
                          'app/agent_store.py', 'bin/deai-permission-mcp.py')
FK_, SC_ = ('tests/fixtures/claude/fake_claude.py', 'tests/fixtures/claude/scenarios.py')


# ---- app/agent_proc.py ----
row('env-leak-anthropic', P, "env = {k: environ[k] for k in ENV_PASS + PROXY_VARS if k in environ and environ[k] != ''}", 'env = dict(environ)', ['tests.test_agent_proc.Env'])
row('env-path-not-deduped', P, '        if d and d not in dirs:\n', '        if d:\n', ['tests.test_agent_proc.Env'])
row('stop-no-sigkill', P, '            self._killpg(signal.SIGKILL)', '            pass', ['tests.test_agent_proc.Process'])
row('reaper-ignores-lstart', P, 'if row is not None and row[1] == lstart:', 'if row is not None:', ['tests.test_agent_proc.Reaper'])
row('stop-skips-reap', P, '        self._sweep()\n        # Закриття НЕ блокує', '        pass\n        # Закриття НЕ блокує', ['tests.test_agent_proc.Process'])
row('stop-skips-remember', P, '            try:\n                self.reaper.remember(self.pid)             # останній знімок', '            try:\n                pass             # останній знімок', ['tests.test_agent_proc.Process'])
row('close-blocking', P, "            threading.Thread(target=_close, args=(stream,), name='agent-pipe-close', daemon=True).start()", '            _close(stream)', ['tests.test_agent_proc.Process'])
row('stop-closes-stdin-inline', P, "        threading.Thread(target=_close, args=(self.popen.stdin,), name='agent-stdin-close', daemon=True).start()\n        self._killpg(signal.SIGTERM)", '        self.popen.stdin.close()\n        self._killpg(signal.SIGTERM)', ['tests.test_agent_proc.Process'])
row('log-never-rotates', P, 'os.path.getsize(self.path) + len(data) > self.cap', 'False', ['tests.test_agent_proc.Log'])
row('interrupt-hits-the-group', P, 'os.kill(self.popen.pid, signal.SIGINT)', 'os.killpg(self.popen.pid, signal.SIGINT)', ['tests.test_agent_proc.Process'])
row('interrupt-no-escalation', P, '        if self.alive():\n            self.stop(grace)\n        else:', '        if False:\n            self.stop(grace)\n        else:', ['tests.test_agent_proc.Process'])
row('interrupt-no-cleanup', P, '        else:\n            self._sweep()', '        else:\n            pass', ['tests.test_agent_proc.Process'])
row('proc-descendants-flat', P, '                out[k] = table[k][1]\n                todo.append(k)', '                out[k] = table[k][1]', ['tests.test_agent_proc.Descendants', 'tests.test_agent_proc.Reaper', 'tests.test_agent_proc.Process'])
row('env-keeps-empty-values', P, "if k in environ and environ[k] != ''}", 'if k in environ}', ['tests.test_agent_proc.Env'])
row('interrupt-no-gone-guard', P, '        except (ProcessLookupError, PermissionError):\n            return\n        threading.Thread(target=self._escalate', '        except PermissionError:\n            return\n        threading.Thread(target=self._escalate', ['tests.test_agent_proc.Process'])
row('interrupt-no-poll-guard', P, '        if self.popen.poll() is not None:\n            return\n        try:\n            self.reaper.remember(self.pid)', '        try:\n            self.reaper.remember(self.pid)', ['tests.test_agent_proc.Process'])
row('stop-no-poll-guard', P, '        if self.popen.poll() is None:\n            try:\n                self.reaper.remember(self.pid)', '        if True:\n            try:\n                self.reaper.remember(self.pid)', ['tests.test_agent_proc.Process'])
row('killpg-no-poll-guard', P, '        if self.popen.poll() is not None:                  # лідер уже пожатий: pid/pgid міг дістатись чужій групі\n            return\n', '', ['tests.test_agent_proc.Process'])
row('sweep-no-sigkill-pass', P, '        self.reaper.reap(signal.SIGKILL)', '        pass', ['tests.test_agent_proc.Process'])
row('sweep-term-forgets-the-set', P, 'if self.reaper.reap(signal.SIGTERM, keep=True):', 'if self.reaper.reap(signal.SIGTERM):', ['tests.test_agent_proc.Process'])
row('reap-loses-set-on-failed-ps', P, '        if not table and seen:', '        if False:', ['tests.test_agent_proc.Reaper'])
row('reap-keep-ignored', P, '            if not keep:\n                self._seen = {}', '            if True:\n                self._seen = {}', ['tests.test_agent_proc.Reaper'])
row('log-not-private', P, 'os.O_APPEND | os.O_CREAT | os.O_WRONLY, 0o600)', 'os.O_APPEND | os.O_CREAT | os.O_WRONLY, 0o666)', ['tests.test_agent_proc.Log'])
row('env-ca-and-all-proxy-dropped', P, "'ALL_PROXY', 'all_proxy',\n              'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS')", "'x_none')", ['tests.test_agent_proc.Env'])

# ---- app/agent_stream.py ----
row('stream-bypass-offered', S, "MODES = ('manual', 'acceptEdits', 'plan', 'auto')", "MODES = ('manual', 'acceptEdits', 'plan', 'auto', 'bypassPermissions')", ['tests.test_agent_stream.Flags'])
row('stream-value-unchecked', S, "    for v in (model, effort):\n        if v is not None and not (isinstance(v, str) and VALUE_RE.fullmatch(v)):\n            raise ValueError('bad-value')", '    for v in (model, effort):\n        pass', ['tests.test_agent_stream.Flags'])
row('stream-resume-unchecked', S, "    if resume is not None and not (isinstance(resume, str) and VALUE_RE.fullmatch(resume)):\n        raise ValueError('bad-session')", '    pass', ['tests.test_agent_stream.Flags'])
row('stream-hooks-flag-dropped', S, "        flags += ['--settings', HOOKS_OFF]", '        pass', ['tests.test_agent_stream.Flags'])
row('stream-prompt-uncapped', S, '    if len(raw) <= limit:\n        return text', '    if True:\n        return text', ['tests.test_agent_stream.Flags'])
row('stream-cap-counts-characters', S, "cut = raw[:limit - len(mark.encode('utf-8'))].decode('utf-8', 'ignore')", 'cut = text[:limit - 5]', ['tests.test_agent_stream.Flags'])
row('stream-config-not-private', S, '        os.fchmod(fd, 0o600)', '        os.fchmod(fd, 0o644)', ['tests.test_agent_stream.Flags'])
row('stream-strict-mcp', S, "flags += ['--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]", "flags += ['--strict-mcp-config', '--mcp-config', mcp_config, '--permission-prompt-tool', PERM_TOOL_FULL]", ['tests.test_agent_stream.Flags'])
row('stream-image-unchecked', S, "    if not (isinstance(src, dict) and src.get('type') == 'base64' and src.get('media_type') in IMAGE_TYPES and isinstance(src.get('data'), str)):\n        return False", '    if not isinstance(src, dict):\n        return False', ['tests.test_agent_stream.UserLine'])
row('stream-other-blocks-pass', S, "            else:\n                raise ValueError('bad-content')\n        if not blocks:", '            else:\n                blocks.append(b)\n        if not blocks:', ['tests.test_agent_stream.UserLine'])
row('stream-extra-fields-kept', S, "blocks.append({'type': 'text', 'text': b['text']})", 'blocks.append(b)', ['tests.test_agent_stream.UserLine'])
row('stream-noise-not-counted', S, '        except (ValueError, RecursionError, MemoryError):\n            self.malformed += 1                       # не JSON', '        except (ValueError, RecursionError, MemoryError):\n            pass                       # не JSON', ['tests.test_agent_stream.Proc'])
row('stream-line-cap-off', S, '                    if len(line) > MAX_LINE:         # рядок задовгий', '                    if False:         # рядок задовгий', ['tests.test_agent_stream.Proc'])
row('stream-exit-before-the-tail', S, '            self._drained.wait(EXIT_DRAIN_S)\n            with self._glock:', '            with self._glock:', ['tests.test_agent_stream.Proc.test_the_exit_waits_for_the_reader_to_drain_the_tail_of_a_process_that_already_exited'])
row('stream-exit-held-by-a-descendant', S, '            self._drained.wait(EXIT_DRAIN_S)\n            with self._glock:', '            self._drained.wait()\n            with self._glock:', ['tests.test_agent_stream.Proc'])
row('stream-own-stop-looks-like-a-crash', S, '    def stop(self):\n        """Закриття: SIGTERM групі, SIGKILL після пільги, фонові оболонки прибрано."""\n        self.stopping = True', '    def stop(self):\n        """Закриття: SIGTERM групі, SIGKILL після пільги, фонові оболонки прибрано."""\n        self.stopping = False', ['tests.test_agent_stream.Proc'])
row('stream-session-id-lost', S, "                self.session_id = obj['session_id']", '                pass', ['tests.test_agent_stream.Proc'])
row('stream-image-size-uncapped', S, 'return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None', 'return len(data) > 0 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None', ['tests.test_agent_stream.UserLine'])
row('stream-image-charset-unchecked', S, 'return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None', 'return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0', ['tests.test_agent_stream.UserLine'])
row('stream-image-count-uncapped', S, '                if images > MAX_IMAGES:', '                if False:', ['tests.test_agent_stream.UserLine'])
row('stream-handler-exception-kills-the-reader', S, '        except Exception:  # noqa: BLE001 — обробник не валить читача\n            self.handler_errors += 1', '        except KeyError:  # noqa: BLE001 — обробник не валить читача\n            self.handler_errors += 1', ['tests.test_agent_stream.Proc'])
row('stream-send-after-stop-writes', S, '            if self.stopping and not self.proc.alive():\n                raise StreamClosed()', '            if False:\n                raise StreamClosed()', ['tests.test_agent_stream.Proc'])
row('stream-interrupt-not-marked', S, '        self.stopping = True\n        self.proc.interrupt(self._interrupt_wait, self._grace)', '        self.proc.interrupt(self._interrupt_wait, self._grace)', ['tests.test_agent_stream.Proc'])
row('stream-image-length-not-multiple-of-four', S, 'return 0 < len(data) <= MAX_IMAGE_B64 and len(data) % 4 == 0 and B64_RE.fullmatch(data) is not None', 'return 0 < len(data) <= MAX_IMAGE_B64 and B64_RE.fullmatch(data) is not None', ['tests.test_agent_stream.UserLine'])
row('stream-dispatch-recursion-uncaught', S, 'except (ValueError, RecursionError, MemoryError):', 'except ValueError:', ['tests.test_agent_stream.Proc'])
row('stream-reader-wrapper-off', S, '                except Exception:  # noqa: BLE001 — один дивний рядок', '                except OSError:  # noqa: BLE001 — один дивний рядок', ['tests.test_agent_stream.Proc'])
row('stream-line-not-ascii', S, 'ensure_ascii=True)', 'ensure_ascii=False)', ['tests.test_agent_stream.UserLine'])
row('stream-prompt-nul-kept', S, "text = text.replace('\\0', '').encode('utf-8', 'replace')", "text = text.encode('utf-8', 'replace')", ['tests.test_agent_stream.Flags'])
row('stream-prompt-surrogate-raises', S, "'\\0', '').encode('utf-8', 'replace')", "'\\0', '').encode('utf-8')", ['tests.test_agent_stream.Flags'])
row('stream-config-tmp-is-the-path', S, "    tmp = os.path.join(d, '.%s.%d.%s.tmp' % (os.path.basename(path), os.getpid(), os.urandom(4).hex()))", '    tmp = path', ['tests.test_agent_stream.Flags'])
row('stream-dir-not-chmod', S, '    os.chmod(d, 0o700)\n', '    pass\n', ['tests.test_agent_stream.Flags'])
row('stream-config-temp-leaked', S, '        try:\n            os.unlink(tmp)\n        except OSError:\n            pass\n        raise', '        raise', ['tests.test_agent_stream.Flags'])
row('stream-mcp-path-unchecked', S, "    if not (isinstance(mcp_config, str) and os.path.isabs(mcp_config) and not mcp_config.startswith('-')):\n        raise ValueError('bad-config')", '    pass', ['tests.test_agent_stream.Flags'])
row('stream-line-too-large-unchecked', S, '    if size > MAX_LINE_BYTES:', '    if False:', ['tests.test_agent_stream.UserLine'])
row('stream-empty-list-message-allowed', S, '        if text_len == 0 and images == 0:', '        if False:', ['tests.test_agent_stream.UserLine'])
row('stream-empty-string-allowed', S, '        if size == 0:', '        if False:', ['tests.test_agent_stream.UserLine'])
row('stream-size-ignores-images', S, "                size += len(b['source']['data'])\n", '', ['tests.test_agent_stream.UserLine'])
row('stream-size-ignores-text', S, "                size += 6 * len(b['text'])                 # найгірший випадок екранування в ASCII: `\\\\uXXXX`\n", '', ['tests.test_agent_stream.UserLine'])
row('stream-mcp-command-unchecked', S, '    if not (isinstance(command, str) and command):', '    if False:', ['tests.test_agent_stream.Flags'])
row('stream-mcp-args-unchecked', S, '    if args is not None and not _strs(args):', '    if False:', ['tests.test_agent_stream.Flags'])
row('stream-mcp-env-unchecked', S, "        if not (isinstance(env, list) and all(isinstance(e, dict) and isinstance(e.get('name'), str) and isinstance(e.get('value'), str) for e in env)):", '        if False:', ['tests.test_agent_stream.Flags'])
row('stream-mcp-name-unchecked', S, "        if not (isinstance(s, dict) and isinstance(s.get('name'), str) and s['name']):", '        if False:', ['tests.test_agent_stream.Flags'])
row('stream-mcp-perm-type-unchecked', S, '    if not isinstance(perm, dict):', '    if False:', ['tests.test_agent_stream.Flags'])
row('stream-mcp-perm-env-unchecked', S, '    if not (isinstance(penv, dict) and all(isinstance(k, str) and isinstance(v, str) for k, v in penv.items())):', '    if False:', ['tests.test_agent_stream.Flags'])
row('stream-exit-ignores-busy-reader', S, '                if not self._busy or time.monotonic() >= deadline:', '                if True:', ['tests.test_agent_stream.Proc'])
row('stream-busy-wait-unbounded', S, '                if not self._busy or time.monotonic() >= deadline:', '                if not self._busy:', ['tests.test_agent_stream.Proc'])
row('stream-line-after-exit-delivered', S, '            if self._exited:\n                self.late += 1\n                return', '            if False:\n                self.late += 1\n                return', ['tests.test_agent_stream.Proc'])
row('stream-size-text-counted-unescaped', S, "                size += 6 * len(b['text'])", "                size += len(b['text'])", ['tests.test_agent_stream.UserLine'])
row('stream-size-string-counted-unescaped', S, '        blocks, size = content, 6 * len(content)', '        blocks, size = content, len(content)', ['tests.test_agent_stream.UserLine'])
row('stream-parse-not-busy', S, '                with self._glock:\n                    self._busy = True', '                with self._glock:\n                    pass', ['tests.test_agent_stream.Proc'])
row('stream-fd-leaked-on-failed-fchmod', S, '            os.close(fd)                              # fdopen', '            pass                              # fdopen', ['tests.test_agent_stream.Flags'])
row('stream-line-handler-errors-uncounted', S, '        except Exception:  # noqa: BLE001 — обробник не валить читача\n            self.handler_errors += 1', '        except Exception:  # noqa: BLE001 — обробник не валить читача\n            pass', ['tests.test_agent_stream.Proc'])
row('stream-exit-handler-errors-uncounted', S, '        except Exception:  # noqa: BLE001\n            self.handler_errors += 1', '        except Exception:  # noqa: BLE001\n            pass', ['tests.test_agent_stream.Proc'])
row('fix-mode-sets-drift-stream', S, "MODES = ('manual', 'acceptEdits', 'plan', 'auto')", "MODES = ('manual', 'acceptEdits', 'plan', 'auto', 'dontAsk')", ['tests.test_agent_runner.PlanReviewFixes.test_the_mode_sets_agree'])
row('fix-stream-late-init-mutates', S, "        with self._glock:\n            if self._exited:\n                self.late += 1\n                return\n        if obj.get('type') == 'system' and obj.get('subtype') == 'init':\n            self.saw_init = True\n            if isinstance(obj.get('session_id'), str):\n                self.session_id = obj['session_id']\n        elif obj.get('type') == 'result':\n            self.saw_result = True\n", "        if obj.get('type') == 'system' and obj.get('subtype') == 'init':\n            self.saw_init = True\n            if isinstance(obj.get('session_id'), str):\n                self.session_id = obj['session_id']\n        elif obj.get('type') == 'result':\n            self.saw_result = True\n        with self._glock:\n            if self._exited:\n                self.late += 1\n                return\n", ['tests.test_agent_stream.Proc.test_a_late_init_line_changes_nothing'])

# ---- tests/fixtures/claude/fake_claude.py ----
row('fake-ready-before-handlers', FK_, "        signal.signal(signal.SIGINT, on_int)\n        signal.signal(signal.SIGTERM, signal.SIG_IGN if self.sc.get('ignore_term') else on_term)\n        faulthandler.register(signal.SIGUSR1, all_threads=True)       # діагностика: SIGUSR1 друкує стеки всіх потоків у stderr (вивід у stdout не міняє)\n        self.log('ready', os.getpid())\n", "        faulthandler.register(signal.SIGUSR1, all_threads=True)       # діагностика: SIGUSR1 друкує стеки всіх потоків у stderr (вивід у stdout не міняє)\n        self.log('ready', os.getpid())\n        time.sleep(0.3)\n        signal.signal(signal.SIGINT, on_int)\n        signal.signal(signal.SIGTERM, signal.SIG_IGN if self.sc.get('ignore_term') else on_term)\n", ['tests.test_fake_claude'])
row('fake-no-lifetime-cap', FK_, '        cap.start()\n', '        pass\n', ['tests.test_fake_claude'])
row('fake-lifetime-cap-default-grows', FK_, 'CAP_S = 120', 'CAP_S = 1200', ['tests.test_fake_claude'])
row('fake-wait-ignores-orphaning', FK_, '            if os.getppid() != self.ppid0:         # батько пішов: нікому нас зупиняти\n                os._exit(96)\n', '            pass\n', ['tests.test_fake_claude'])
row('fake-bridge-wait-ignores-orphaning', FK_, '            if os.getppid() != self.ppid0:\n                os._exit(96)\n            ready, _, _ =', '            ready, _, _ =', ['tests.test_fake_claude'])
row('fake-allow-without-updated-input-accepted', FK_, "bad = not isinstance(ui, dict) or (question and not (isinstance(ui.get('questions'), list) and isinstance(ui.get('answers'), dict)))", 'bad = False', ['tests.test_fake_claude'])
row('fake-updated-input-type-unchecked', FK_, 'bad = not isinstance(ui, dict) or (question', 'bad = ui is None or (question', ['tests.test_fake_claude'])
row('fake-answer-shape-unchecked', FK_, "(question and not (isinstance(ui.get('questions'), list) and isinstance(ui.get('answers'), dict)))", 'False', ['tests.test_fake_claude'])
row('fake-bad-bridge-answer-is-not-an-error', FK_, "self.tool_result(tid, 'permission response invalid', True)", "self.tool_result(tid, 'permission response invalid', False)", ['tests.test_fake_claude'])
row('fake-wrong-permission-tool-accepted', FK_, "if self.flag('--permission-prompt-tool') != PERM_TOOL:", 'if False:', ['tests.test_fake_claude'])
row('fake-bad-input-accepted', FK_, "        if not (isinstance(o, dict) and o.get('type') == 'user' and isinstance(o.get('message'), dict) and o['message'].get('role') == 'user'):", '        if False:', ['tests.test_fake_claude'])
row('fake-blank-line-is-a-turn', FK_, '        if not line.strip():\n            return False\n', '', ['tests.test_fake_claude'])
row('fake-missing-stream-flag-accepted', FK_, '            if self.flag(name) != want:', '            if False:', ['tests.test_fake_claude'])
row('fake-missing-verbose-accepted', FK_, "        if '--verbose' not in self.flags:", '        if False:', ['tests.test_fake_claude'])
row('fake-bad-permission-mode-accepted', FK_, '        if self.mode is not None and self.mode not in MODES:', '        if False:', ['tests.test_fake_claude'])
row('fake-noise-always-on', FK_, "self.noise = bool(scenario.get('noise'))", 'self.noise = True', ['tests.test_fake_claude'])
row('fake-hooks-off-ignored', FK_, '        if not self.hooks_off():', '        if True:', ['tests.test_fake_claude'])
row('fake-trailing-summary-before-result', FK_, "        self.result()\n        if self.noise:\n            self.sysrow('task_summary', detail=None)", "        if self.noise:\n            self.sysrow('task_summary', detail=None)\n        self.result()", ['tests.test_fake_claude'])
row('fake-abort-without-the-interrupted-line', FK_, "'[Request interrupted by user]'", "'[x]'", ['tests.test_fake_claude'])
row('fake-abort-result-has-text', FK_, "'is_error': True, 'result': None,", "'is_error': True,", ['tests.test_fake_claude'])
row('fake-model-usage-key-fixed', FK_, "'modelUsage': {self.model_name(): {", "'modelUsage': {'claude-default': {", ['tests.test_fake_claude'])
row('fake-message-stop-dropped', FK_, "            self.se({'type': 'message_stop'})\n", '', ['tests.test_fake_claude'])
row('fake-block-stop-dropped', FK_, "        self.se({'type': 'content_block_stop', 'index': i})\n", '', ['tests.test_fake_claude'])
row('fake-stream-uuid-constant', FK_, "'parent_tool_use_id': None, 'uuid': self.uid()}\n            if self.msg:", "'parent_tool_use_id': None, 'uuid': SID}\n            if self.msg:", ['tests.test_fake_claude'])
row('fake-thinking-line-missing-without-partial', FK_, "                   {'type': 'thinking', 'thinking': '', 'signature': SIG})", "                   {'type': 'text', 'text': ''})", ['tests.test_fake_claude'])
row('fake-bridge-no-eof-not-logged', FK_, "                self.log('bridge-no-eof', self.bridge.pid)\n", '                pass\n', ['tests.test_fake_claude'])
row('fake-stuck-bridge-not-killed', FK_, '                self.bridge.kill()\n                self.bridge.wait(1)\n', '                pass\n', ['tests.test_fake_claude'])
row('fake-bridge-request-unflushed', FK_, "'params': params}).encode() + b'\\n')\n        self.bridge.stdin.flush()\n", "'params': params}).encode() + b'\\n')\n", ['tests.test_fake_claude'])
row('fake-print-flag-not-required', FK_, "        if '-p' not in self.flags:", '        if False:', ['tests.test_fake_claude'])
row('fake-orphan-never-detected', FK_, '            if os.getppid() != self.ppid0:         # батько', '            if False:         # батько', ['tests.test_fake_claude'])
row('fake-no-stack-dump-on-sigusr1', FK_, '        faulthandler.register(signal.SIGUSR1, all_threads=True)', '        pass  # (', ['tests.test_fake_claude'])

# ---- tests/fixtures/claude/scenarios.py ----
row('fixture-has-an-email', SC_, "text('Done ', 'it')", "text('Done ', 'a@b.org')", ['tests.test_fake_claude.Scrub'])
row('fixture-has-a-local-path', SC_, "'<TASK>/index.html'", "'/Us' 'ers/x/index.html'", ['tests.test_fake_claude.Scrub'])
row('fixture-has-a-real-uuid', SC_, "    'handshake': {'turns': [[text('Hello')]]},", "    'handshake': {'sid': '3f2b8c1e-9d4a-4f6b-8c7d-1a2b3c4d5e6f', 'turns': [[text('Hello')]]},", ['tests.test_fake_claude.Scrub'])
row('fixture-has-an-unknown-op', SC_, "    'handshake': {'turns': [[text('Hello')]]},", "    'handshake': {'turns': [[text('Hello'), {'op': 'nope'}]]},", ['tests.test_fake_claude.Scrub'])

# ---- app/agent_policy.py ----
row('auto-allows-everything', L, '    if server == AUTO_SERVER and tool in AUTO_TOOLS:', '    if True:', ['tests.test_agent_policy.Routes'])
row('auto-tool-list-widened', L, "'heartbeat', 'show'})", "'heartbeat', 'show', 'flow_edit', 'iteration_new'})", ['tests.test_agent_policy.Routes'])
row('auto-server-unchecked', L, '    if server == AUTO_SERVER and tool in AUTO_TOOLS:', '    if tool in AUTO_TOOLS:', ['tests.test_agent_policy.Routes'])
row('always-covers-outside', L, '    if name in always and name not in NEVER_ALWAYS and not is_outside(req, task_dir):', '    if name in always and name not in NEVER_ALWAYS:', ['tests.test_agent_policy.Routes'])
row('question-through-the-file-policy', L, "    if name == QUESTION_TOOL:\n        return {'route': 'question'", "    if False:\n        return {'route': 'question'", ['tests.test_agent_policy.Routes'])
row('outside-never', L, '        outside = bool(outs) or odd is not None\n', '        outside = False\n', ['tests.test_agent_policy.Cards'])
row('inside-no-realpath', L, '        p, r = os.path.realpath(path), os.path.realpath(root)\n        return os.path.commonpath([p, r]) == r', '        p, r = os.path.abspath(path), os.path.abspath(root)\n        return os.path.commonpath([p, r]) == r', ['tests.test_agent_policy.Cards', 'tests.test_agent_policy.Routes'])
row('card-truncated-never', L, "'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,", "'truncated': False,", ['tests.test_agent_policy.Cards'])
row('card-full-dropped', L, "        card['full'] = full ", '        pass ', ['tests.test_agent_policy.Cards'])
row('text-keeps-control-chars', L, "unicodedata.category(ch) not in ('Cc', 'Cf')", 'True', ['tests.test_agent_policy.Cards', 'tests.test_agent_policy.Responses'])
row('text-uncapped', L, "return s if len(s) <= cap and not cut else s[:cap - 1] + '…'", 'return s', ['tests.test_agent_policy.Cards', 'tests.test_agent_policy.Responses'])
row('modes-allow-bypass', L, "UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto'}", "UI_MODES = {'ask': 'manual', 'edits': 'acceptEdits', 'plan': 'plan', 'auto': 'auto', 'bypass': 'bypassPermissions'}", ['tests.test_agent_policy.Responses'])
row('always-destination-widened', L, "'behavior': 'allow', 'destination': 'session'}]", "'behavior': 'allow', 'destination': 'localSettings'}]", ['tests.test_agent_policy.Responses'])
row('mcp-result-structured', L, "return {'content': [{'type': 'text', 'text': json.dumps(body, ensure_ascii=False)}]}", "return {'content': [{'type': 'text', 'text': json.dumps(body, ensure_ascii=False)}], 'structuredContent': body}", ['tests.test_agent_policy.Responses'])
row('request-lenient', L, "    if not isinstance(payload, dict) or not isinstance(payload.get('tool_name'), str) or not payload['tool_name']:\n        raise PolicyError('bad-request')", "    if not isinstance(payload, dict):\n        raise PolicyError('bad-request')", ['tests.test_agent_policy.Cards'])
row('answer-accepts-any-label', L, 'or (v is not None and not (isinstance(v, str) and v in allowed)):', ':', ['tests.test_agent_policy.Questions'])
row('answer-single-takes-both', L, 'if (v is None) == (custom is None) or', 'if (v is None and custom is None) or', ['tests.test_agent_policy.Questions'])
row('answer-multi-not-a-list', L, 'if not isinstance(labels, list) or not all(isinstance(x, str) and x in allowed for x in labels):', 'if False:', ['tests.test_agent_policy.Questions'])
row('answer-multi-any-label', L, 'not all(isinstance(x, str) and x in allowed for x in labels)', 'False', ['tests.test_agent_policy.Questions'])
row('answer-multi-join', L, "out[rawq['question']] = ', '.join(parts)", "out[rawq['question']] = ','.join(parts)", ['tests.test_agent_policy.Questions'])
row('answer-other-uncleaned', L, '            custom = clean_text(custom.strip(), TEXT_MAX)\n', '            custom = custom.strip()\n', ['tests.test_agent_policy.Questions'])
row('answer-body-drops-questions', L, "return allow({'questions': ask['raw'], 'answers': build_answers(ask, answers)})", "return allow({'answers': build_answers(ask, answers)})", ['tests.test_agent_policy.Questions'])
row('question-parse-lenient', L, "        if not isinstance(q, dict) or not isinstance(q.get('question'), str):\n            raise PolicyError('not-a-question')", "        if not isinstance(q, dict):\n            raise PolicyError('not-a-question')", ['tests.test_agent_policy.Routes'])
row('default-mode-bypass', L, "DEFAULT_MODE = 'acceptEdits'", "DEFAULT_MODE = 'bypassPermissions'", ['tests.test_agent_policy.Responses', 'tests.test_agent_store'])
row('policy-other-shows-no-input', L, "    if what in ('run', 'open') or (what == 'other' and inp):", "    if what in ('run', 'open'):", ['tests.test_agent_policy.Cards'])
row('policy-other-never-truncated', L, "'truncated': what in ('run', 'open', 'other') and len(full) > TARGET_MAX,", "'truncated': what in ('run', 'open') and len(full) > TARGET_MAX,", ['tests.test_agent_policy.Cards'])
row('policy-exitplan-not-special', L, "    if name == 'ExitPlanMode' and isinstance(inp.get('plan'), str):", '    if False:', ['tests.test_agent_policy.Cards'])
row('policy-tilde-not-expanded', L, '    p = os.path.expanduser(path)\n    return p if os.path.isabs(p) else os.path.join(task_dir, p)', '    p = path\n    return p if os.path.isabs(p) else os.path.join(task_dir, p)', ['tests.test_agent_policy.Cards'])
row('policy-tab-stripped', L, "if ch in '\\n\\t' or unicodedata", "if ch == '\\n' or unicodedata", ['tests.test_agent_policy.Cards'])
row('policy-card-path-not-real', L, 'target = _real(resolve_path(outs[0], task_dir))', 'target = resolve_path(outs[0], task_dir)', ['tests.test_agent_policy.Cards'])
row('policy-card-first-path-only', L, 'target = _real(resolve_path(outs[0], task_dir))', 'target = _real(resolve_path(paths[0], task_dir))', ['tests.test_agent_policy.Cards'])
row('policy-nonstring-path-inside', L, '        if v and not isinstance(v, str):', '        if False:', ['tests.test_agent_policy.RoutesReview'])
row('policy-pattern-widened-to-grep', L, "PATTERN_TOOLS = frozenset({'Glob'})", "PATTERN_TOOLS = frozenset({'Glob', 'Grep'})", ['tests.test_agent_policy.RoutesReview'])
row('policy-pattern-unchecked', L, "if req['tool_name'] in PATTERN_TOOLS and isinstance(pat, str)", 'if False and isinstance(pat, str)', ['tests.test_agent_policy.RoutesReview'])
row('policy-pattern-dotdot-ignored', L, "or '..' in re.split(", "or False and '..' in re.split(", ['tests.test_agent_policy.RoutesReview'])
row('policy-pattern-tilde-ignored', L, "or pat.startswith('~')", 'or False', ['tests.test_agent_policy.RoutesReview'])
row('policy-always-str-substring', L, '    always = frozenset(always or ())', '    always = always or ()', ['tests.test_agent_policy.RoutesReview'])
row('policy-ask-value-cleaned', L, "opts.append({'value': o['label'], 'label'", "opts.append({'value': clean_text(o['label'], 200), 'label'", ['tests.test_agent_policy.Questions'])
row('policy-ask-duplicate-question', L, "        if q['question'] in seen:", '        if False:', ['tests.test_agent_policy.Questions'])
row('policy-custom-empty-after-clean', L, '            if not custom.strip():', '            if False:', ['tests.test_agent_policy.Questions'])
row('policy-overflow-never', L, "card['overflow'] = raw_len > TEXT_MAX", "card['overflow'] = False", ['tests.test_agent_policy.Cards'])
row('policy-overflow-from-capped-text', L, "card['overflow'] = raw_len > TEXT_MAX", "card['overflow'] = len(full) > TEXT_MAX", ['tests.test_agent_policy.Cards'])
row('policy-inside-startswith', L, 'return os.path.commonpath([p, r]) == r', 'return p.startswith(r)', ['tests.test_agent_policy.RoutesReview'])
row('policy-inside-nul-raises', L, '    except (ValueError, OSError, TypeError):\n        return False', '    except (OSError, TypeError):\n        return False', ['tests.test_agent_policy.RoutesReview'])
row('policy-real-nul-raises', L, '    except (ValueError, OSError):\n        return path', '    except OSError:\n        return path', ['tests.test_agent_policy.RoutesReview'])
row('policy-tool-name-leading-char-free', L, "TOOL_NAME_RE = re.compile(r'[A-Za-z][A-Za-z0-9_.:-]{0,199}')", "TOOL_NAME_RE = re.compile(r'[A-Za-z0-9_.:-]{1,200}')", ['tests.test_agent_policy.ToolNames'])
row('fix-policy-unreachable-drift', L, "UNREACHABLE_MESSAGE = 'Deai could not ask the designer'", "UNREACHABLE_MESSAGE = 'Deai could not ask the designer.'", ['tests.test_agent_policy.PlanReviewPins'])
row('fix-mode-sets-drift-policy', L, "'auto': 'auto'}", "'auto': 'auto', 'free': 'dontAsk'}", ['tests.test_agent_runner.PlanReviewFixes.test_the_mode_sets_agree'])
row('fix-never-always-empty', L, "NEVER_ALWAYS = frozenset({'ExitPlanMode'})", 'NEVER_ALWAYS = frozenset()', ['tests.test_agent_policy.PlanReviewPins', 'tests.test_agent_runner.PlanReviewFixes.test_always_on_exit_plan_mode_is_an_allow_once'])
row('fix-clean-text-unsliced', L, 'for ch in raw[:cap * 2] if', 'for ch in raw if', ['tests.test_agent_policy.PlanReviewPins.test_cleaning_a_huge_text_is_bounded'])
row('fix2-decide-always-ignores-never', L, 'if name in always and name not in NEVER_ALWAYS and not is_outside(req, task_dir):', 'if name in always and not is_outside(req, task_dir):', ['tests.test_agent_policy.PostGate'])
row('fix2-allow-always-accepts-never', L, "    if tool_name in NEVER_ALWAYS:\n        raise PolicyError('bad-request')\n", '', ['tests.test_agent_policy.PostGate'])
row('fix3-ellipsis-lost-after-filtering', L, "return s if len(s) <= cap and not cut else s[:cap - 1] + '…'", "return s if len(s) <= cap else s[:cap - 1] + '…'", ['tests.test_agent_policy.PostGate'])
row('fix3-ellipsis-always', L, "return s if len(s) <= cap and not cut else s[:cap - 1] + '…'", "return s[:cap - 1] + '…'", ['tests.test_agent_policy.PostGate'])

# ---- app/agent_bridge.py ----
row('bridge-secret-any', B, "        return hmac.compare_digest(want.encode('utf-8'), given.encode('utf-8'))", '        return True', ['tests.test_agent_bridge.SecretTest', 'tests.test_agent_runner.Asks'])
row('bridge-secret-never-revoked', B, '    def revoke(self):\n        with self._lock:\n            self._value = None', '    def revoke(self):\n        with self._lock:\n            pass', ['tests.test_agent_bridge.SecretTest'])
row('bridge-secret-reused', B, '            self._value = secrets.token_urlsafe(32)', '            self._value = self._value or secrets.token_urlsafe(32)', ['tests.test_agent_bridge.SecretTest'])
row('bridge-cancel-leaves-asks-waiting', B, '        for w in items:\n            w.body = body\n            w._event.set()\n        return items', '        return items', ['tests.test_agent_bridge.WaitsTest'])
row('bridge-answer-twice', B, '            w = self._open.pop(key, None)\n        if w is None:\n            return False', '            w = self._open.get(key)\n        if w is None:\n            return False', ['tests.test_agent_bridge.WaitsTest'])
row('bridge-closed-registry-ignored', B, '            if self._closed:\n                w.body = closed_body', '            if False:\n                w.body = closed_body', ['tests.test_agent_bridge.WaitsTest'])
row('bridge-wait-times-out-by-itself', B, '        return self.body if self._event.wait(timeout) else None', '        return self.body if self._event.wait(timeout or 0.05) else None', ['tests.test_agent_bridge.WaitsTest'])

# ---- bin/deai-permission-mcp.py ----
row('mcp-allows-on-failure', F, '    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова\n        return deny_text()', "    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова\n        return json.dumps({'behavior': 'allow', 'updatedInput': arguments.get('input', {})})", ['tests.test_permission_mcp.Calls'])
row('mcp-status-unchecked', F, "if resp.status != 200 or not isinstance(obj, dict) or obj.get('behavior') not in ('allow', 'deny'):", "if not isinstance(obj, dict) or obj.get('behavior') not in ('allow', 'deny'):", ['tests.test_permission_mcp.Calls'])
row('mcp-behavior-unchecked', F, "or obj.get('behavior') not in ('allow', 'deny'):", 'or False:', ['tests.test_permission_mcp.Calls'])
row('mcp-own-timeout', F, '        conn.sock.settimeout(None)            # чекаємо людину скільки треба', '        conn.sock.settimeout(1)', ['tests.test_permission_mcp.Calls'])
row('mcp-calls-serial', F, "            threading.Thread(target=call, args=(mid, msg.get('params')), daemon=True).start()", "            call(mid, msg.get('params'))", ['tests.test_permission_mcp.Calls'])
row('mcp-secret-not-sent', F, ", 'X-Deai-Bridge-Secret': os.environ['DEAI_BRIDGE_SECRET']}", '}', ['tests.test_permission_mcp.Calls'])
row('mcp-two-blocks', F, "'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}]}", "'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}], 'structuredContent': {}}", ['tests.test_permission_mcp.Calls'])
row('mcp-wrong-tool-accepted', F, "if (msg.get('params') or {}).get('name') != 'approve':", 'if False:', ['tests.test_permission_mcp.Protocol'])
row('mcp-stdin-unbounded', F, '        line = sys.stdin.readline(MAX + 1)', '        line = sys.stdin.readline()', ['tests.test_permission_mcp.Limits'])
row('mcp-answer-unbounded', F, '        raw = resp.read(MAX + 1)', '        raw = resp.read()', ['tests.test_permission_mcp.Limits'])
row('mcp-connect-without-timeout', F, 'timeout=CONNECT_TIMEOUT_S)', 'timeout=None)', ['tests.test_permission_mcp.Limits'])
row('mcp-long-line-call-not-denied', F, '    if m:\n        send(', '    if False:\n        send(', ['tests.test_permission_mcp.Limits'])
row('mcp-long-line-id-anywhere', F, 'HEAD_ID_RE = re.compile(r\'^\\{\\s*(?:"jsonrpc"\\s*:\\s*"2\\.0"\\s*,\\s*)?\' + ID)', 'HEAD_ID_RE = re.compile(ID)', ['tests.test_permission_mcp.Limits'])
row('mcp-long-line-tail-ignored', F, 'HEAD_ID_RE.search(head[:HEAD_LEN]) or TAIL_ID_RE.search(tail)', 'HEAD_ID_RE.search(head[:HEAD_LEN])', ['tests.test_permission_mcp.Limits'])
row('mcp-long-line-tail-not-kept', F, '                tail = (tail + line)[-TAIL_LEN:]', '                tail = line[-TAIL_LEN:]', ['tests.test_permission_mcp.Limits'])
row('mcp-long-line-tail-unanchored', F, "TAIL_ID_RE = re.compile(ID + r'\\s*\\}\\s*$')", 'TAIL_ID_RE = re.compile(ID)', ['tests.test_permission_mcp.Limits'])
row('mcp-call-threads-block-exit', F, "args=(mid, msg.get('params')), daemon=True).start()", "args=(mid, msg.get('params')), daemon=False).start()", ['tests.test_permission_mcp.Process'])
row('mcp-conn-not-closed', F, '        if conn is not None:\n            try:\n                conn.close()', '        if False:\n            try:\n                conn.close()', ['tests.test_permission_mcp.Limits'])
row('mcp-stdout-not-utf8', F, "(sys.stdout, {'encoding': 'utf-8', 'newline': '\\n'})", '(sys.stdout, {})', ['tests.test_permission_mcp.Limits'])
row('mcp-stdin-not-utf8', F, "(sys.stdin, {'encoding': 'utf-8', 'errors': 'replace'})", '(sys.stdin, {})', ['tests.test_permission_mcp.Limits', 'tests.test_permission_mcp.Utf8Stdio'])
row('mcp-stdin-strict-decoding', F, "'errors': 'replace'", "'errors': 'strict'", ['tests.test_permission_mcp.Utf8Stdio'])
row('mcp-send-oserror-uncaught', F, '    except (OSError, ValueError):             # `claude` уже пішов', '    except ZeroDivisionError:                           # `claude` уже пішов', ['tests.test_permission_mcp.Limits'])
row('mcp-send-valueerror-uncaught', F, '    except (OSError, ValueError):             # `claude` уже пішов', '    except OSError:             # `claude` уже пішов', ['tests.test_permission_mcp.Limits'])
row('mcp-allow-without-updated-input', F, "        if obj['behavior'] == 'allow' and not isinstance(obj.get('updatedInput'), dict):", '        if False:', ['tests.test_permission_mcp.Calls', 'tests.test_permission_mcp.Limits'])
row('mcp-leaks-secret-on-failure', F, '    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова\n        return deny_text()\n    finally:', "    except Exception:  # noqa: BLE001 — будь-який збій (нема каналу, не JSON, нема змінних) — відмова\n        return json.dumps({'behavior': 'deny', 'message': DENY_TEXT + ' ' + os.environ.get('DEAI_BRIDGE_SECRET', '')})\n    finally:", ['tests.test_permission_mcp.Process'])
row('fix-script-deny-text-drift', F, "DENY_TEXT = 'Deai could not ask the designer'", "DENY_TEXT = 'Deai could not ask the designer.'", ['tests.test_agent_policy.PlanReviewPins'])
row('fix-script-result-shape-drift', F, "'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}]}", "'result': {'content': [{'type': 'text', 'text': ask_canvas(args)}], 'structuredContent': {}}", ['tests.test_agent_policy.PlanReviewPins'])

# ---- app/agent_store.py ----
row('defaults-accept-any-mode', X, "        if not _mode_ok(mode):\n            raise ValueError('bad-mode')", "        if False:\n            raise ValueError('bad-mode')", ['tests.test_agent_store'])
row('defaults-accept-any-option', X, 'if provider not in PROVIDERS or key not in OPTION_KEYS or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):', 'if not isinstance(value, str):', ['tests.test_agent_store'])
row('defaults-fast-option-back', X, "OPTION_KEYS = ('model', 'effort')", "OPTION_KEYS = ('model', 'effort', 'fast')", ['tests.test_agent_store'])
row('index-writes-unknown-fields', X, '                else:\n                    continue\n                row[k] = v', '                else:\n                    pass\n                row[k] = v', ['tests.test_agent_store'])
row('index-list-crosses-tasks', X, "if r.get('space') == space and r.get('task') == task]", "if r.get('space') == space]", ['tests.test_agent_store'])
row('store-get-trusts-file-mode', X, "mode = raw.get('mode') if _mode_ok(raw.get('mode')) else agent_policy.DEFAULT_MODE", "mode = raw.get('mode') or agent_policy.DEFAULT_MODE", ['tests.test_agent_store'])
row('store-preview-uncapped', X, "v = agent_policy.clean_text(str(v or ''), PREVIEW_MAX)", "v = str(v or '')", ['tests.test_agent_store'])
row('store-title-multiline-kept-on-read', X, "'title': agent_policy.clean_text(r['title'].strip().splitlines()[0] if r['title'].strip() else '', TITLE_MAX)", "'title': agent_policy.clean_text(r['title'], TITLE_MAX)", ['tests.test_agent_store.Index'])
row('store-option-length-only', X, 'or not isinstance(value, str) or not agent_stream.VALUE_RE.fullmatch(value):', 'or not isinstance(value, str) or not 0 < len(value) <= 80:', ['tests.test_agent_store'])
row('store-update-flag-values', X, '                    if v is not None and not (isinstance(v, str) and agent_stream.VALUE_RE.fullmatch(v)):\n                        continue', '                    pass', ['tests.test_agent_store'])
row('store-update-bad-mode', X, '                    if not _mode_ok(v):\n                        continue', '                    pass', ['tests.test_agent_store'])
row('store-always-unchecked', X, 'if isinstance(n, str) and agent_policy.TOOL_NAME_RE.fullmatch(n) and n not in agent_policy.NEVER_ALWAYS and n not in out:', 'if True:', ['tests.test_agent_store'])
row('store-always-uncapped', X, '    return out[:ALWAYS_MAX]', '    return out', ['tests.test_agent_store'])
row('store-rows-trusted-on-read', X, '        return [n for n in (self._norm(r) for r in rows) if n is not None]', "        return [r for r in rows if isinstance(r, dict) and isinstance(r.get('id'), str)]", ['tests.test_agent_store'])
row('store-norm-key-types-unchecked', X, "if not isinstance(r, dict) or any(not isinstance(r.get(k), str) for k in ('id', 'space', 'task', 'provider')) or not CHAT_ID_RE.fullmatch(r['id']):", "if not isinstance(r, dict) or not isinstance(r.get('id'), str) or not CHAT_ID_RE.fullmatch(r['id']):", ['tests.test_agent_store'])
row('store-norm-int-unchecked', X, "'updatedAt': num(r.get('updatedAt'))", "'updatedAt': r.get('updatedAt')", ['tests.test_agent_store'])
row('store-norm-bool-is-int', X, 'num = lambda v: v if isinstance(v, int) and not isinstance(v, bool) else 0', 'num = lambda v: v if isinstance(v, int) else 0', ['tests.test_agent_store'])
row('store-norm-mode-unchecked', X, "'mode': r['mode'] if _mode_ok(r.get('mode')) else agent_policy.DEFAULT_MODE", "'mode': r.get('mode')", ['tests.test_agent_store'])
row('store-norm-model-unchecked', X, "'model': r['model'] if _value_ok(r.get('model')) else None", "'model': r.get('model')", ['tests.test_agent_store'])
row('store-norm-session-unchecked', X, "'sessionId': r['sessionId'] if _value_ok(r.get('sessionId')) else None", "'sessionId': r.get('sessionId')", ['tests.test_agent_store'])
row('store-norm-always-unchecked', X, "'always': clean_always(r.get('always'))}", "'always': r.get('always')}", ['tests.test_agent_store'])
row('store-norm-preview-uncleaned', X, "'preview': agent_policy.clean_text(r['preview'], PREVIEW_MAX) if isinstance(r.get('preview'), str) else '',", "'preview': r.get('preview'),", ['tests.test_agent_store'])
row('store-create-unvalidated', X, "        if not all(isinstance(v, str) for v in (space, task, provider)) or not _mode_ok(mode) \\\n                or any(v is not None and not _value_ok(v) for v in (model, effort)):\n            raise ValueError('bad-chat')", "        if False:\n            raise ValueError('bad-chat')", ['tests.test_agent_store'])
row('store-create-mode-unchecked', X, ' or not _mode_ok(mode) \\\n                or any(v is not None', ' \\\n                or any(v is not None', ['tests.test_agent_store'])
row('store-create-model-unchecked', X, '                or any(v is not None and not _value_ok(v) for v in (model, effort)):', '                or False:', ['tests.test_agent_store'])
row('store-create-types-unchecked', X, '        if not all(isinstance(v, str) for v in (space, task, provider)) or not _mode_ok(mode) \\', '        if not _mode_ok(mode) \\', ['tests.test_agent_store'])
row('store-mode-unhashable-crash', X, '    return isinstance(m, str) and m in agent_policy.MODE_VALUES', '    return m in agent_policy.MODE_VALUES', ['tests.test_agent_store'])
row('store-lock-per-instance', X, "        self.path = os.path.join(home, 'agent', 'chats.json')\n        self._lock = _LOCK", "        self.path = os.path.join(home, 'agent', 'chats.json')\n        self._lock = threading.Lock()", ['tests.test_agent_store'])
row('store-title-overwritten', X, "                    if row['title']:\n                        continue                  # назва ставиться один раз\n", '', ['tests.test_agent_store'])
row('store-dir-not-tightened', X, '        os.chmod(d, 0o700)                    # тека могла існувати вільнішою\n', '', ['tests.test_agent_store'])
row('fix-chat-id-re-loose', X, "CHAT_ID_RE = re.compile(r'a-[0-9a-f]{12}')", "CHAT_ID_RE = re.compile(r'a-.*')", ['tests.test_agent_store.ChatIdShape', 'tests.test_agent_runner.PlanReviewFixes.test_a_chat_id_outside_the_index_shape_is_refused'])
row('fix-store-norm-id-shape-unchecked', X, " or not CHAT_ID_RE.fullmatch(r['id']):", ':', ['tests.test_agent_store.ChatIdShape'])
row('fix2-clean-always-keeps-plan-exit', X, ' and n not in agent_policy.NEVER_ALWAYS and n not in out:', ' and n not in out:', ['tests.test_agent_store.NeverAlways'])

# ---- app/agent_runtime.py ----
row('runtime-parse-auth-leaks-email', T, "return {'state': 'logged-in' if d['loggedIn'] else 'logged-out', 'method': m if isinstance(m, str) and len(m) <= 40 else None}", "return {'state': 'logged-in' if d['loggedIn'] else 'logged-out', 'method': m, 'email': d.get('email')}", ['tests.test_agent_runtime.Pieces', 'tests.test_agent_runtime.Snapshot'])
row('runtime-cache-forever', T, '            stale = fresh or hit is None or self._clock() - hit[0] > CACHE_S', '            stale = fresh or hit is None', ['tests.test_agent_runtime.Snapshot'])
row('runtime-seam-ignores-isolation', T, 'if not raw or not isolation.isolated():', 'if not raw:', ['tests.test_agent_runtime.Seam'])
row('runtime-version-probe-inherits-env', T, "self._run([claude, '--version'], 10, env=clean)", "self._run([claude, '--version'], 10)", ['tests.test_agent_runtime.Snapshot'])
row('runtime-auth-probe-inherits-env', T, "self._run([claude, 'auth', 'status'], 10, env=clean)", "self._run([claude, 'auth', 'status'], 10)", ['tests.test_agent_runtime.Snapshot'])
row('runtime-probe-env-without-claude-dir', T, 'agent_proc.build_env(self._environ, [os.path.dirname(claude)])', 'agent_proc.build_env(self._environ)', ['tests.test_agent_runtime.Snapshot'])
row('runtime-claude-path-uncached', T, '            if not fresh and hit is not None and self._clock() - hit[0] <= CACHE_S:\n                return hit[1]', '            if False:\n                return hit[1]', ['tests.test_agent_runtime.Snapshot'])
row('runtime-fresh-ignored', T, 'if not fresh and hit is not None and self._clock() - hit[0] <= CACHE_S:', 'if hit is not None and self._clock() - hit[0] <= CACHE_S:', ['tests.test_agent_runtime.Snapshot'])
row('runtime-fresh-not-passed', T, '        claude = self.find_claude(fresh)\n        cl, au', '        claude = self.find_claude()\n        cl, au', ['tests.test_agent_runtime.Snapshot'])
row('runtime-probe-under-the-lock', T, '            probed = (self._clock(), self._probe(fresh))\n            with self._lock:\n                hit = self._cache = probed', '            with self._lock:\n                probed = (self._clock(), self._probe(fresh))\n                hit = self._cache = probed', ['tests.test_agent_runtime.Snapshot'])
row('runtime-no-version-warning', T, "    return 'newer' if parsed > tested else 'older'", '    return None', ['tests.test_agent_runtime.Pieces', 'tests.test_agent_runtime.Snapshot'])
row('runtime-warning-blocks', T, "'ready': state == 'ready', 'claude': dict(claude, tested=TESTED_VERSION)", "'ready': state == 'ready' and version_warning(parse_version(claude['version'])) is None, 'claude': dict(claude, tested=TESTED_VERSION)", ['tests.test_agent_runtime.Snapshot'])
row('runtime-logged-out-by-exit-code-lost', T, "            if au['state'] == 'unknown' and rc == 1 and not out.strip():", '            if False:', ['tests.test_agent_runtime.Snapshot'])
row('runtime-relative-login-shell-path', T, 'return p if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK) else None', 'return p if p and os.path.isfile(p) and os.access(p, os.X_OK) else None', ['tests.test_agent_runtime.Snapshot'])
row('runtime-seam-runs-the-probe', T, "        if self.test_cmd():\n            return {'state': 'ready'", "        if False:\n            return {'state': 'ready'", ['tests.test_agent_runtime.Seam'])
row('runtime-busy-sensor-dropped', T, '    def busy(self):\n        return self._busy()', '    def busy(self):\n        return 0', ['tests.test_agent_runtime.Snapshot'])
row('runtime-windows-runs-probes', T, "        if sys.platform.startswith('win'):", '        if False:', ['tests.test_agent_runtime.Snapshot'])
row('runtime-which-relative-hit', T, 'if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK):   # відносний', 'if p and os.path.isfile(p) and os.access(p, os.X_OK):   # відносний', ['tests.test_agent_runtime.Snapshot'])
row('runtime-which-directory-hit', T, 'if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK):   # відносний', 'if p and os.path.isabs(p) and os.access(p, os.X_OK):   # відносний', ['tests.test_agent_runtime.Snapshot'])
row('runtime-login-directory-hit', T, 'return p if p and os.path.isabs(p) and os.path.isfile(p) and os.access(p, os.X_OK) else None', 'return p if p and os.path.isabs(p) and os.access(p, os.X_OK) else None', ['tests.test_agent_runtime.Snapshot'])
row('runtime-probe-stdin-inherited', T, 'stdin=subprocess.DEVNULL, ', '', ['tests.test_agent_runtime.DefaultRun'])
row('runtime-timeout-kills-leader-only', T, 'os.killpg(proc.pid, signal.SIGKILL)', 'proc.kill()', ['tests.test_agent_runtime.DefaultRun'])
row('runtime-snapshot-aliases-auth-cache', T, "'auth': dict(auth)}", "'auth': auth}", ['tests.test_agent_runtime.Snapshot'])
row('runtime-which-ignores-injected-path', T, "self._which('claude', path=self._environ.get('PATH'))", "self._which('claude')", ['tests.test_agent_runtime.Snapshot'])
row('runtime-launch-argv-runs-on-windows', T, '        if _windows():\n            return None\n        t = self.test_cmd()', '        t = self.test_cmd()', ['tests.test_agent_runtime.Snapshot'])
row('runtime-claude-path-runs-on-windows', T, '        if _windows():\n            return None\n        return None if self.test_cmd()', '        return None if self.test_cmd()', ['tests.test_agent_runtime.Snapshot'])
row('runtime-login-shell-under-the-lock', T, '        p = self._find_claude_now()\n        with self._claude_lock:\n            self._claude_hit = (self._clock(), p)', '        with self._claude_lock:\n            p = self._find_claude_now()\n            self._claude_hit = (self._clock(), p)', ['tests.test_agent_runtime.Snapshot'])
row('runtime-run-strict-decoding', T, "text=True, errors='replace', env=env", 'text=True, env=env', ['tests.test_agent_runtime.DefaultRun'])
row('runtime-killpg-permission-error-raised', T, 'except (ProcessLookupError, PermissionError):', 'except ProcessLookupError:', ['tests.test_agent_runtime.DefaultRun'])
row('runtime-pipe-holder-leader-never-reaped', T, '            proc.kill()\n            for f in (proc.stdout, proc.stderr):\n                try:\n                    f.close()\n                except OSError:\n                    pass\n            try:\n                proc.wait(2)\n            except subprocess.TimeoutExpired:\n                pass\n', '            pass\n', ['tests.test_agent_runtime.DefaultRun'])
row('fix-seam-invisible', T, "'auth': {'state': 'logged-in', 'method': None}, 'seam': True}", "'auth': {'state': 'logged-in', 'method': None}}", ['tests.test_agent_runtime.Seam'])

# ---- app/agent_runner.py ----
row('runner-hooks-always-off', R, 'hooks_off=bool(self.deps.hooks_off())', 'hooks_off=True', ['tests.test_agent_runner.Spawn'])
row('runner-never-resumes', R, "model=used['model'], effort=used['effort'], resume=resume,", "model=used['model'], effort=used['effort'], resume=None,", ['tests.test_agent_runner.Spawn', 'tests.test_agent_runner.Cancel'])
row('runner-secret-not-in-the-bridge-env', R, "'DEAI_BRIDGE_SECRET': self._secret.new()}}", "'DEAI_BRIDGE_SECRET': 'fixed'}}", ['tests.test_agent_runner.Spawn', 'tests.test_agent_runner.Asks'])
row('runner-mode-not-confirmed', R, "        if obj.get('permissionMode') not in MODE_INIT.get(used.get('mode'), ()):", '        if False:', ['tests.test_agent_runner.Config'])
row('runner-model-stored-unconfirmed', R, "if used.get('model') and isinstance(model, str) and used['model'] in model:", "if used.get('model'):", ['tests.test_agent_runner.Config'])
row('runner-always-respawns', R, '        return any(self._want.get(k, self._used.get(k)) != self._used.get(k) for k in CONFIG_KEYS)', '        return True', ['tests.test_agent_runner.Config'])
row('runner-never-respawns', R, '        return any(self._want.get(k, self._used.get(k)) != self._used.get(k) for k in CONFIG_KEYS)', '        return False', ['tests.test_agent_runner.Config'])
row('runner-config-not-held', R, "            if self.state in ('running', 'waiting', 'starting'):\n                self.held[config_id] = value", '            if False:\n                self.held[config_id] = value', ['tests.test_agent_runner.Config', 'tests.test_agent_runner.Internals'])
row('runner-held-never-applied', R, '            self._want.update(held)\n', '            pass\n', ['tests.test_agent_runner.Config'])
row('runner-held-no-restart', R, '        self._restart_if_changed()\n        if held:', '        if held:', ['tests.test_agent_runner.Internals'])
row('runner-bypass-allowed', R, 'ok = isinstance(value, str) and value in agent_policy.MODE_VALUES', 'ok = True', ['tests.test_agent_runner.Config'])
row('runner-model-unchecked', R, '            ok = isinstance(value, str) and bool(agent_stream.VALUE_RE.fullmatch(value))', '            ok = True', ['tests.test_agent_runner.Config'])
row('runner-bad-content-after-state-change', R, '        agent_stream.user_line(content)       # хибний вміст — `ValueError` ДО зміни стану\n', '', ['tests.test_agent_runner.Turns'])
row('runner-cancel-when-idle-true', R, "            if self.state not in ('running', 'waiting'):\n                return False\n            self._cancelled = True", '            if False:\n                return False\n            self._cancelled = True', ['tests.test_agent_runner.Cancel'])
row('runner-cancel-skips-the-denials', R, '        self._deny_all(agent_policy.STOP_MESSAGE)\n        if stream is not None and stream.alive():', '        if stream is not None and stream.alive():', ['tests.test_agent_runner.Cancel'])
row('runner-writes-after-a-stop', R, '            if cancelled:                     # «Стоп» прийшов до запису', '            if False:                     # «Стоп» прийшов до запису', ['tests.test_agent_runner.Cancel'])
row('runner-answer-kind-unchecked', R, "        if kind not in agent_policy.BUTTON_KINDS:\n            raise agent_policy.PolicyError('bad-option')", '        pass', ['tests.test_agent_runner.Asks'])
row('runner-always-not-kept', R, "                self._always.add(req['tool_name'])", '                pass', ['tests.test_agent_runner.Asks'])
row('runner-secret-unchecked', R, '        if not self._secret.check(secret):\n            raise agent_bridge.BadSecret()', '        pass', ['tests.test_agent_runner.Asks'])
row('runner-gone-not-detected', R, "        gone = stream.resumed and not info['saw_init'] and not info['stopping']", '        gone = False', ['tests.test_agent_runner.Turns'])
row('runner-exit-fails-a-turn-not-sent-to-it', R, "turn = t if t is not None and not t['done'] and t.get('sent') is stream else None", "turn = t if t is not None and not t['done'] else None", ['tests.test_agent_runner.Internals'])
row('runner-sent-marked-after-the-write', R, "            turn['sent'] = stream             # ДО запису: вихід процесу посеред запису теж належить цьому ходу\n            stream.send(line)", "            stream.send(line)\n            turn['sent'] = stream", ['tests.test_agent_runner.Turns'])
row('runner-rate-not-kept', R, "            self.rate = {k: info.get(k) for k in ('status', 'resetsAt', 'rateLimitType')}", '            pass', ['tests.test_agent_runner.Turns'])
row('runner-limit-from-text-only', R, "    if status in ('rejected', 'exceeded') or any(", '    if any(', ['tests.test_agent_runner.Turns'])
row('runner-account-lines-pass', R, "        if obj.get('subtype') != 'init':\n            return None", '        if False:\n            return None', ['tests.test_agent_runner.Turns'])
row('runner-init-unreduced', R, "        return {'type': 'system', 'subtype': 'init', 'session_id': obj.get('session_id'), 'model': obj.get('model'),\n                'permissionMode': obj.get('permissionMode'), 'tools': ours, 'toolCount': len(tools),\n                'slash_commands': [n for n in _names(obj.get('slash_commands')) if n in SLASH_ALLOWED]}", '        return obj', ['tests.test_agent_runner.Turns'])
row('runner-unknown-lines-pass', R, '    return obj if t in PASS_TYPES else None', '    return obj', ['tests.test_agent_runner.Turns'])
row('runner-result-text-passes', R, '        out = {k: obj[k] for k in RESULT_KEYS if k in obj}', '        out = dict(obj)', ['tests.test_agent_runner.Turns'])
row('runner-open-lets-an-exception-out', R, '        except Exception:  # noqa: BLE001 — будь-який інший збій запуску', '        except KeyError:  # noqa: BLE001 — будь-який інший збій запуску', ['tests.test_agent_runner.Spawn'])
row('runner-no-snapshots', R, '                stream.proc.reaper.remember(stream.pid)', '                pass', ['tests.test_agent_runner.Processes'])
row('runner-exit-without-cleanup', R, '        try:\n            stream.proc.reaper.reap()         # фонові оболонки', '        try:\n            pass         # фонові оболонки', ['tests.test_agent_runner.Processes'])
row('runner-close-leaves-the-turn-open', R, "        self._finish_turn('aborted_streaming', cancelled=True, crashed=True)      # хід, що йшов", '        pass      # хід, що йшов', ['tests.test_agent_runner.Processes'])
row('runner-logs-the-prompt', R, '            stream.send(line)\n        except agent_stream.StreamClosed:', "            stream.proc.log.write(line.encode('utf-8'))\n            stream.send(line)\n        except agent_stream.StreamClosed:", ['tests.test_agent_runner.Privacy'])
row('runner-reuses-a-dying-process', R, '            if s is not None and s.alive() and not s.stopping:\n                return s', '            if s is not None and s.alive():\n                return s', ['tests.test_agent_runner.Internals'])
row('runner-answers-pass-an-unknown-request', R, "        w = self._bridge.get(key, 'permission')\n        if w is None:\n            raise KeyError(key)", '        w = self._bridge.get(key)\n        if w is None:\n            raise KeyError(key)', ['tests.test_agent_runner.Asks'])
row('runner-env-not-extended', R, '[os.path.dirname(claude)] if claude else [])', '[])', ['tests.test_agent_runner.Spawn', 'tests.test_agent_runner.Install'])
row('runner-cancel-no-sigint', R, "            self._worker(stream.interrupt, 'agent-interrupt-' + self.spec.chat_id)\n        return True", '            pass\n        return True', ['tests.test_agent_runner.Cancel'])
row('runner-spawn-failure-leaves-the-process', R, '                self._stop_in_worker(stream)  # процес уже міг', '                pass  # процес уже міг', ['tests.test_agent_runner.Review', 'tests.test_agent_runner.Additions.test_a_failed_start_after_the_process_began_stops_it_off_the_calling_thread'])
row('runner-noise-line-ends-the-turn', R, "        if t == 'result':\n            self._on_result(obj)", "        if t in ('result', 'system'):\n            self._on_result(obj)", ['tests.test_agent_runner.Additions.test_the_noise_of_the_real_claude_does_not_break_a_turn_the_state_or_the_turn_end'])
row('runner-rate-event-dropped-from-the-stream', R, "PASS_TYPES = ('stream_event', 'assistant', 'user', 'rate_limit_event')", "PASS_TYPES = ('stream_event', 'assistant', 'user')", ['tests.test_agent_runner.Additions.test_the_noise_of_the_real_claude_does_not_break_a_turn_the_state_or_the_turn_end'])
row('runner-cancel-interrupts-on-the-calling-thread', R, "            self._worker(stream.interrupt, 'agent-interrupt-' + self.spec.chat_id)\n", '            stream.interrupt()\n', ['tests.test_agent_runner.Additions.test_cancel_never_signals_on_the_calling_thread'])
row('runner-cancel-marks-the-stream-late', R, '            stream.stopping = True            # одразу', '            pass            # одразу', ['tests.test_agent_runner.Additions.test_a_cancelled_process_is_marked_stopping_before_the_worker_signals_it'])
row('runner-close-stops-on-the-calling-thread', R, "        t = self._worker(stream.stop, 'agent-stop-' + self.spec.chat_id)\n", "        stream.stop()\n        t = self._worker(lambda: None, 'x')\n", ['tests.test_agent_runner.Additions.test_close_never_stops_the_process_on_the_calling_thread_and_hands_back_the_worker'])
row('runner-config-restart-stops-on-the-calling-thread', R, "        t = self._worker(stream.stop, 'agent-stop-' + self.spec.chat_id)\n", "        stream.stop()\n        t = self._worker(lambda: None, 'x')\n", ['tests.test_agent_runner.Additions.test_a_config_restart_never_stops_the_process_on_the_calling_thread'])
row('runner-failed-start-stops-on-the-calling-thread', R, "        t = self._worker(stream.stop, 'agent-stop-' + self.spec.chat_id)\n", "        stream.stop()\n        t = self._worker(lambda: None, 'x')\n", ['tests.test_agent_runner.Additions.test_a_failed_start_after_the_process_began_stops_it_off_the_calling_thread'])
row('runner-spawn-does-not-wait-for-the-dying-process', R, '            t.join(self.deps.grace_s + 15.0)', '            pass', ['tests.test_agent_runner.Additions.test_a_new_process_is_not_started_while_the_old_one_is_still_being_stopped'])
row('runner-stoppers-not-tracked', R, '            self._stoppers = [x for x in self._stoppers if x.is_alive()] + [t]', '            pass', ['tests.test_agent_runner.Additions.test_a_new_process_is_not_started_while_the_old_one_is_still_being_stopped'])
row('runner-spawn-keeps-the-registry-closed', R, '            self._bridge.reopen()             # новий процес', '            pass             # новий процес', ['tests.test_agent_runner.Additions.test_the_next_spawn_opens_the_registry_again'])
row('runner-auto-allow-hand-built', R, "            return agent_policy.allow(req['input'])\n", "            return {'behavior': 'allow'}\n", ['tests.test_agent_runner.Additions.test_the_runner_never_builds_an_allow_body_by_hand', 'tests.test_agent_runner.Additions.test_every_allow_body_of_every_route_carries_a_dict_updated_input'])
row('runner-once-allow-hand-built', R, "        if kind == 'allow_once':\n            body = agent_policy.allow(req['input'])", "        if kind == 'allow_once':\n            body = {'behavior': 'allow'}", ['tests.test_agent_runner.Additions.test_the_runner_never_builds_an_allow_body_by_hand', 'tests.test_agent_runner.Additions.test_every_allow_body_of_every_route_carries_a_dict_updated_input'])
row('runner-always-allow-hand-built', R, "            body = agent_policy.allow_always(req['input'], req['tool_name'])", "            body = {'behavior': 'allow'}", ['tests.test_agent_runner.Additions.test_the_runner_never_builds_an_allow_body_by_hand', 'tests.test_agent_runner.Additions.test_every_allow_body_of_every_route_carries_a_dict_updated_input'])
row('runner-question-allow-hand-built', R, "agent_policy.answer_body(w.meta['ask'], answers or {}) if action == 'accept'", "{'behavior': 'allow', 'answers': answers} if action == 'accept'", ['tests.test_agent_runner.Additions.test_the_runner_never_builds_an_allow_body_by_hand', 'tests.test_agent_runner.Additions.test_every_allow_body_of_every_route_carries_a_dict_updated_input'])
row('runner-hand-built-allow-with-input-only-in-source', R, "            return agent_policy.allow(req['input'])\n", "            return {'behavior': 'allow', 'updatedInput': req['input']}\n", ['tests.test_agent_runner.Additions.test_the_runner_never_builds_an_allow_body_by_hand'])
row('runner-always-reaches-argv', R, 'append_prompt=self.deps.system_prompt())', "append_prompt=self.deps.system_prompt() + ' ' + ' '.join(self._always))", ['tests.test_agent_runner.Additions.test_always_entries_never_reach_the_command_line_or_the_config_file'])
row('runner-always-reaches-the-config-file', R, "'DEAI_CHAT': self.spec.chat_id,", "'DEAI_CHAT': self.spec.chat_id, 'DEAI_ALWAYS': ','.join(self._always),", ['tests.test_agent_runner.Additions.test_always_entries_never_reach_the_command_line_or_the_config_file'])
row('runner-exit-error-doubled', R, "                        first = self.state != 'error'                          # чат", '                        first = True                          # чат', ['tests.test_agent_runner.Additions.test_an_exit_in_a_chat_that_already_reported_an_error_reports_no_second_one'])
row('runner-exit-always-current', R, '                current = stream is self._stream\n                if current:', '                current = True\n                if current:', ['tests.test_agent_runner.ReviewFixes.test_a_stale_exit_of_a_process_that_is_not_current_touches_nothing'])
row('runner-spawn-ignores-the-epoch', R, '            if epoch != self._epoch:          # `close` + `open`', '            if False:          # `close` + `open`', ['tests.test_agent_runner.ReviewFixes.test_close_then_open_during_a_pending_spawn_leaves_one_process_and_writes_nothing_for_the_cancelled_turn'])
row('runner-spawn-registers-a-superseded-stream', R, '                if epoch != self._epoch:\n                    raise Superseded()', '                if False:\n                    raise Superseded()', ['tests.test_agent_runner.ReviewFixes.test_a_spawn_that_was_superseded_while_it_launched_registers_nothing'])
row('runner-spawn-not-serialised', R, '        with self._spawn_lock:                # один запуск за раз: застарілий не псує файл і секрет наступного\n            return self._spawn_locked(epoch)', '        return self._spawn_locked(epoch)', ['tests.test_agent_runner.ReviewFixes.test_close_then_open_during_a_pending_spawn_leaves_one_process_and_writes_nothing_for_the_cancelled_turn', 'tests.test_agent_runner.ReviewFixes.test_a_spawn_that_was_superseded_while_it_launched_registers_nothing'])
row('runner-send-ignores-a-finished-turn', R, '            if not live:                      # хід уже закінчено', '            if False:                      # хід уже закінчено', ['tests.test_agent_runner.ReviewFixes.test_a_turn_that_was_closed_is_never_written_even_when_a_fresh_process_is_there'])
row('runner-open-blocks', R, "        return self._worker(lambda: self._open_run(epoch), 'agent-open-' + self.spec.chat_id)", "        self._open_run(epoch)\n        return self._worker(lambda: None, 'x')", ['tests.test_agent_runner.ReviewFixes.test_open_returns_at_once_while_a_previous_stop_is_still_running'])
row('runner-open-sets-idle-unconditionally', R, "        if self._cas_state('starting', 'idle', guard=lambda: not self._closing and self._epoch == epoch):", "        if (self._set_state('idle') or True):", ['tests.test_agent_runner.ReviewFixes.test_close_or_an_exit_between_the_spawn_and_the_idle_keeps_their_state'])
row('runner-cas-ignores-the-expected-state', R, '                if self.state not in expected or (guard is not None and not guard()):', '                if guard is not None and not guard():', ['tests.test_agent_runner.ReviewFixes.test_close_or_an_exit_between_the_spawn_and_the_idle_keeps_their_state'])
row('runner-ask-ignores-a-finished-turn', R, "'waiting', guard=turn_live):", "'waiting'):", ['tests.test_agent_runner.ReviewFixes.test_an_ask_after_its_turn_ended_gets_no_card_and_no_waiting'])
row('runner-ask-waiting-from-any-state', R, "if not self._cas_state(('running', 'waiting'), 'waiting', guard=turn_live):", "if not self._cas_state(('running', 'waiting', 'idle'), 'waiting'):", ['tests.test_agent_runner.ReviewFixes.test_an_ask_after_its_turn_ended_gets_no_card_and_no_waiting'])
row('runner-card-not-closed-after-the-gap', R, '            if w.body is not None:            # відповідь', '            if False:            # відповідь', ['tests.test_agent_runner.ReviewFixes.test_a_card_whose_wait_was_answered_before_it_was_emitted_is_closed_again'])
row('runner-always-name-unchecked', R, "if kind == 'allow_always' and (not agent_policy.TOOL_NAME_RE.fullmatch(req['tool_name']) or req['tool_name'] in agent_policy.NEVER_ALWAYS):", "if kind == 'allow_always' and req['tool_name'] in agent_policy.NEVER_ALWAYS:", ['tests.test_agent_runner.ReviewFixes.test_always_only_for_a_name_that_fits_a_rule_and_only_after_the_answer_was_taken'])
row('runner-always-added-before-the-answer', R, "        if not self._bridge.answer(key, body):\n            raise KeyError(key)\n        if kind == 'allow_always':", "        if kind == 'allow_always':\n            with self._lock:\n                self._always.add(req['tool_name'])\n        if not self._bridge.answer(key, body):\n            raise KeyError(key)\n        if False:", ['tests.test_agent_runner.ReviewFixes.test_always_only_for_a_name_that_fits_a_rule_and_only_after_the_answer_was_taken'])
row('runner-snapshot-of-a-dead-pid', R, '            if not stream.alive():            # pid', '            if False:            # pid', ['tests.test_agent_runner.ReviewFixes.test_snapshots_stop_when_the_process_is_gone'])
row('runner-ensure-rereads-the-stream', R, '        return self._spawn(epoch)\n', '        self._spawn(epoch)\n        return self._stream\n', ['tests.test_agent_runner.ReviewFixes.test_ensure_stream_returns_the_stream_that_spawn_created'])
row('runner-fail-reports-twice', R, "                first = self.state != 'error'\n                self.state = 'error'\n            if first:", "                first = True\n                self.state = 'error'\n            if first:", ['tests.test_agent_runner.ReviewFixes.test_fail_and_a_mode_mismatch_report_one_error_per_chat'])
row('runner-stop-ignores-only', R, 'or (only is not None and self._stream is not only):', 'or False:', ['tests.test_agent_runner.ReviewFixes.test_stop_and_fail_leave_a_chat_alone_when_it_is_no_longer_the_one_that_asked'])
row('runner-stop-ignores-the-epoch', R, 'if (epoch is not None and epoch != self._epoch) or', 'if False or', ['tests.test_agent_runner.ReviewFixes.test_stop_and_fail_leave_a_chat_alone_when_it_is_no_longer_the_one_that_asked'])
row('runner-fail-ignores-the-epoch', R, '        if self._stop_process(epoch=epoch) is False:', '        if self._stop_process() is False:', ['tests.test_agent_runner.ReviewFixes.test_stop_and_fail_leave_a_chat_alone_when_it_is_no_longer_the_one_that_asked'])
row('runner-second-turn-allowed', R, "                if self.state != 'idle':\n                    raise Busy(self.state)", '                if False:\n                    raise Busy(self.state)', ['tests.test_agent_runner.Turns'])
row('runner-stop-reported-as-crash', R, "kind = None if cancelled else ('gone' if gone else 'process')", "kind = ('gone' if gone else 'process')", ['tests.test_agent_runner.Cancel'])
row('runner-rate-not-reset', R, '                self.rate = None              # ліміт', '                pass              # ліміт', ['tests.test_agent_runner.Turns'])
row('runner-error-text-leaks-the-cause', R, "        except Exception:  # noqa: BLE001 — будь-який інший збій запуску (немає claude, сервер MCP упав): процес не лишаємо, текст не віддаємо\n            if not self._closing:\n                self._fail('process', epoch)", "        except Exception as e:  # noqa: BLE001\n            self._emit('error', {'kind': 'process', 'text': repr(e)})\n            if not self._closing:\n                self._fail('process', epoch)", ['tests.test_agent_runner.Spawn', 'tests.test_agent_runner.Review'])
row('runner-open-twice-starts-two', R, "                if self.state not in ('closed', 'error'):\n                    return None               # другий", '                if False:\n                    return None               # другий', ['tests.test_agent_runner.Spawn'])
row('runner-back-to-running-forgotten', R, "        self._cas_state('waiting', 'running', guard=lambda: not self._bridge.pending())", '        pass', ['tests.test_agent_runner.Asks'])
row('runner-secret-survives-the-stop', R, '            self._secret.revoke()\n            items = self._bridge.cancel_all(', '            items = self._bridge.cancel_all(', ['tests.test_agent_runner.Asks', 'tests.test_agent_runner.Additions.test_stopping_the_process_releases_every_bridge_wait_and_closes_the_registry'])
row('runner-secret-survives-the-exit', R, '                    self._secret.revoke()\n                    items = self._bridge.cancel_all(', '                    items = self._bridge.cancel_all(', ['tests.test_agent_runner.Cancel', 'tests.test_agent_runner.Additions.test_a_process_exit_releases_every_bridge_wait_and_closes_the_registry'])
row('runner-stop-keeps-the-registry-open', R, 'agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)      # жодне очікування мосту не переживає процес', 'agent_policy.deny(agent_policy.STOP_MESSAGE), close=False)      # жодне очікування мосту не переживає процес', ['tests.test_agent_runner.Additions.test_stopping_the_process_releases_every_bridge_wait_and_closes_the_registry'])
row('runner-stop-leaves-the-asks-open', R, 'items = self._bridge.cancel_all(agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)      # жодне очікування мосту не переживає процес', 'items = []  #', ['tests.test_agent_runner.Additions.test_stopping_the_process_releases_every_bridge_wait_and_closes_the_registry'])
row('runner-crash-keeps-the-state', R, "                        self.state = 'error'\n            if current:\n                self._announce(items)", '                        pass\n            if current:\n                self._announce(items)', ['tests.test_agent_runner.Turns'])
row('runner-open-failure-after-close-is-an-error', R, '            if not self._closing:             # `close` встиг раніше за запуск: це не збій, чат закрито\n                self._fail(e.kind, epoch)', '            if True:\n                self._fail(e.kind)', ['tests.test_agent_runner.Review'])
row('runner-dead-before-write-double-error', R, "                first = self.state != 'error'\n                self.state = 'error'\n            if first:", "                first = True\n                self.state = 'error'\n            if first:", ['tests.test_agent_runner.Review'])
row('runner-exit-keeps-the-registry-open', R, 'agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)   # очікування мосту не переживає процес', 'agent_policy.deny(agent_policy.STOP_MESSAGE), close=False)   # очікування мосту не переживає процес', ['tests.test_agent_runner.Additions.test_an_exit_without_a_turn_still_releases_the_waits_and_closes_the_registry', 'tests.test_agent_runner.Additions.test_a_process_exit_releases_every_bridge_wait_and_closes_the_registry'])
row('runner-exit-leaves-the-asks-open', R, 'items = self._bridge.cancel_all(agent_policy.deny(agent_policy.STOP_MESSAGE), close=True)   # очікування мосту не переживає процес', 'items = []  #', ['tests.test_agent_runner.Additions.test_an_exit_without_a_turn_still_releases_the_waits_and_closes_the_registry', 'tests.test_agent_runner.Additions.test_a_process_exit_releases_every_bridge_wait_and_closes_the_registry'])
row('runner-spawn-installs-after-close', R, "                if self._closing:             # `close` пройшов між запуском і записом потоку\n                    raise SpawnFail('process')\n                if epoch != self._epoch:\n                    raise Superseded()", '                pass', ['tests.test_agent_runner.Review'])
row('runner-mismatch-ignores-the-stream', R, "        if self._stop_process(only=stream) is False:\n            return\n        self._to_error('protocol')", "        self._stop_process()\n        self._to_error('protocol')", ['tests.test_agent_runner.ReviewFixes.test_a_mismatched_init_of_a_replaced_stream_leaves_the_new_process_and_turn_alone'])
row('runner-mismatch-finishes-any-turn', R, "mine = t is not None and not t['done'] and t.get('sent') is stream", "mine = t is not None and not t['done']", ['tests.test_agent_runner.ReviewFixes.test_a_mode_mismatch_does_not_finish_a_turn_that_was_not_sent_to_that_stream'])
row('runner-spawn-orphans-the-old-stream', R, '            if old is not None:               # процес, якого ніхто вже не веде, не лишаємо жити\n                self._stop_in_worker(old)', '            pass', ['tests.test_agent_runner.ReviewFixes.test_a_spawn_over_a_registered_stream_stops_the_old_one'])
row('runner-close-overwrites-a-newer-open', R, "'closed', guard=lambda: self._epoch == epoch):", "'closed'):", ['tests.test_agent_runner.ReviewFixes.test_a_close_racing_an_open_does_not_overwrite_it'])
row('runner-close-stops-a-newer-process', R, '        stopper = self._stop_process(epoch=epoch) or None', '        stopper = self._stop_process() or None', ['tests.test_agent_runner.ReviewFixes.test_a_close_racing_an_open_does_not_overwrite_it'])
row('runner-no-turn-message', R, 'agent_policy.deny(NO_TURN_MESSAGE))      # хід', 'agent_policy.deny(agent_policy.STOP_MESSAGE))      # хід', ['tests.test_agent_runner.ReviewFixes.test_an_ask_after_its_turn_ended_gets_no_card_and_no_waiting'])
row('runner-any-system-line-is-an-init', R, "        if t == 'system' and obj.get('subtype') == 'init':\n            if not self._on_init(obj, stream):", "        if t == 'system':\n            if not self._on_init(obj, stream):", ['tests.test_agent_runner.Additions.test_the_noise_of_the_real_claude_does_not_break_a_turn_the_state_or_the_turn_end'])
row('runner-close-returns-no-worker', R, '        return stopper', '        return None', ['tests.test_agent_runner.Additions.test_close_never_stops_the_process_on_the_calling_thread_and_hands_back_the_worker'])
row('runner-ensure-takes-its-own-epoch', R, '            stream = self._ensure_stream(epoch)\n', '            stream = self._ensure_stream()\n', ['tests.test_agent_runner.ReviewFixes.test_a_turn_hands_its_own_epoch_to_ensure_stream'])
row('runner-spawn-after-close', R, "            if self._closing:                 # `close` вже пройшов: нового процесу не буде\n                raise SpawnFail('process')\n            if epoch != self._epoch:          # `close` + `open` відбулися, поки ми чекали: процес запускає вже `open`\n                raise Superseded()", '            pass', ['tests.test_agent_runner.Review'])
row('runner-cfg-path-recorded-late', R, '                self._cfg_path = cfg_path     # ОДРАЗУ після запису: збій далі не лишає файл із живим секретом', '                pass', ['tests.test_agent_runner.Review'])
row('runner-spawn-failure-keeps-secret-file', R, '        except BaseException:\n            self._secret.revoke()\n            self._drop_cfg()', '        except BaseException:\n            pass', ['tests.test_agent_runner.Review'])
row('runner-send-after-close', R, '            if closing:                       # `close` пройшов, поки ми запускали процес: ніхто його вже не зупинить — зупиняємо тут', '            if False:                       # `close` пройшов, поки ми запускали процес', ['tests.test_agent_runner.Review'])
row('runner-dead-before-write-hangs-the-turn', R, "                self._finish_turn('error', error='process', crashed=True)\n        except Exception:  # noqa: BLE001 — будь-яка інша збійна відповідь", '                pass\n        except Exception:  # noqa: BLE001 — будь-яка інша збійна відповідь', ['tests.test_agent_runner.Review'])
row('runner-spawn-failure-in-a-turn-is-protocol', R, "            kind = 'process'\n        if kind is not None:", "            kind = 'protocol'\n        if kind is not None:", ['tests.test_agent_runner.Review'])
row('runner-interrupted-process-not-waited-for', R, '            while s.alive() and time.monotonic() < deadline:', '            while False:', ['tests.test_agent_runner.Review'])
row('runner-idle-before-turn-end', R, "        self._emit('turn_end', payload)           # СПЕРШУ кінець ходу, потім «вільний»", "        self._settle_idle()\n        self._emit('turn_end', payload)           # СПЕРШУ кінець ходу, потім «вільний»", ['tests.test_agent_runner.Review'])
row('runner-init-tools-unfiltered', R, "'permissionMode': obj.get('permissionMode'), 'tools': ours,", "'permissionMode': obj.get('permissionMode'), 'tools': tools,", ['tests.test_agent_runner.Review'])
row('runner-init-slash-unfiltered', R, "'slash_commands': [n for n in _names(obj.get('slash_commands')) if n in SLASH_ALLOWED]}", "'slash_commands': _names(obj.get('slash_commands'))}", ['tests.test_agent_runner.Review'])
row('runner-denials-keep-input', R, "'tool_use_id': d.get('tool_use_id') if isinstance(d.get('tool_use_id'), str) else None}", "'tool_use_id': d.get('tool_use_id') if isinstance(d.get('tool_use_id'), str) else None, 'tool_input': d.get('tool_input')}", ['tests.test_agent_runner.Review'])
row('runner-model-usage-passes-whole', R, "            out['modelUsage'] = {'contextWindow': cw}", "            out['modelUsage'] = obj.get('modelUsage')", ['tests.test_agent_runner.Review'])
row('runner-context-window-not-in-turn-end', R, "            payload['contextWindow'] = context_window(result)", '            pass', ['tests.test_agent_runner.Review'])
row('runner-context-window-accepts-bool', R, " and not isinstance(m.get('contextWindow'), bool)]", ']', ['tests.test_agent_runner.Review'])
row('runner-ask-after-stop-gets-a-card', R, '        if stopped:                           # «Стоп» уже натиснуто', '        if False:                           # «Стоп» уже натиснуто', ['tests.test_agent_runner.Review'])
row('runner-pid-of-a-dead-process', R, '        return s.pid if s is not None and s.alive() else None', '        return s.pid if s is not None else None', ['tests.test_agent_runner.Review'])
row('runner-last-event-never-moves', R, "        self._last_event = time.monotonic()\n        t = obj.get('type')", "        t = obj.get('type')", ['tests.test_agent_runner.Review'])
row('runner-always-not-seeded', R, 'self._always = set(spec.always or ())', 'self._always = set()', ['tests.test_agent_runner.Review'])
row('runner-pending-ids-only', R, "        return [dict(w.meta['payload'], request=w.key, type=w.kind) for w in self._bridge.pending()]", "        return [{'request': w.key, 'type': w.kind} for w in self._bridge.pending()]", ['tests.test_agent_runner.Review', 'tests.test_agent_runner.Asks'])
row('runner-pending-payload-not-kept', R, "{'req': req, 'ask': d.get('ask'), 'payload': card}", "{'req': req, 'ask': d.get('ask'), 'payload': {}}", ['tests.test_agent_runner.Review'])
row('fix-mode-unhashable-raises-typeerror', R, 'ok = isinstance(value, str) and value in agent_policy.MODE_VALUES', 'ok = value in agent_policy.MODE_VALUES', ['tests.test_agent_runner.Config.test_bad_values_are_refused'])
row('fix-init-session-id-unchecked', R, 'if isinstance(sid, str) and agent_stream.VALUE_RE.fullmatch(sid):', 'if isinstance(sid, str):', ['tests.test_agent_runner.PlanReviewFixes.test_an_init_with_a_session_id_that_could_pass_for_a_flag_does_not_replace_a_good_one'])
row('fix-mode-sets-drift-init', R, "'auto': ('auto',)}", "'auto': ('auto',), 'dontAsk': ('dontAsk',)}", ['tests.test_agent_runner.PlanReviewFixes.test_the_mode_sets_agree'])
row('fix-runner-ignores-never-always', R, " or req['tool_name'] in agent_policy.NEVER_ALWAYS):", '):', ['tests.test_agent_runner.PlanReviewFixes.test_always_on_exit_plan_mode_is_an_allow_once'])
row('fix-chat-init-id-unchecked', R, "if not (isinstance(spec.chat_id, str) and agent_store.CHAT_ID_RE.fullmatch(spec.chat_id)):\n            raise ValueError('bad-chat')", "if False:\n            raise ValueError('bad-chat')", ['tests.test_agent_runner.PlanReviewFixes.test_a_chat_id_outside_the_index_shape_is_refused'])
row('fix-gone-ignores-exit-code', R, "and not info['stopping'] and info['code'] != 0", "and not info['stopping']", ['tests.test_agent_runner.PlanReviewFixes.test_a_pre_init_exit_with_code_zero_is_a_process_error_not_gone'])


def run_one(name):
    path, old, new, cmd = M[name]
    if not os.path.isfile(path):
        return 'BAD-ANCHOR'                  # a file that is not there is a drifted anchor, not a crash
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


MARKERS = ('fake_claude.py', 'signal.SIG_IGN', 'time.sleep(300)', 'sleep 300', 'time.sleep(60)', 'stub.py', 'deai-permission-mcp.py')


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
    if sys.argv[1:] == ['--anchors']:
        drifted = [n for n, (path, old, _new, _cmd) in M.items() if not os.path.isfile(path) or open(path, encoding='utf-8').read().count(old) != 1]
        for n in drifted:
            print('BAD-ANCHOR  ' + n)
        print(f'{len(M)} rows, {len(drifted)} bad anchors')
        sys.exit(1 if drifted else 0)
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
````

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
3. A background shell started by a tool that ignores SIGTERM is killed by the SIGKILL pass of `stop` (`_sweep`), but only if it was recorded in a `ps` snapshot while the chat lived: a descendant that escaped every snapshot survives. A pipe holder outside the process group cannot hold back the exit (`EXIT_DRAIN_S`).
4. Numbers the spec does not give, set by this plan for the spec pass: `MAX_IMAGE_B64 = 7 000 000` characters per image, `MAX_IMAGES = 20` per line, the bridge `MAX = 20 MB`, `ALWAYS_MAX = 50`, `INTERRUPT_WAIT_S = 5`, `STOP_GRACE_S = 5`, `MAX_LINE_BYTES = 30 000 000`, `EXIT_BUSY_MAX_S = 30`, `SWEEP_PAUSE_S = 0.3`, `EXIT_DRAIN_S = 1`.
5. The `.tmp`-free atomic write used by the store (`atomic_write_json`) does not fsync: a power cut can lose the last write of `agent.json` or `chats.json`; accepted for defaults and an index that can be rebuilt.
6. Windows has no agent mode in stage A (`reason: 'platform'`); the spec pass adds the line.
