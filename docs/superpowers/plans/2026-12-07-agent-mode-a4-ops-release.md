# Agent Mode, Stage A4: Settings, Background Ask, Update-Busy, Full Live Suite and Stage A Release Prep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish stage A around the panel of plan A3: the «Режим агента» section of Settings (the same runtime card as the panel: `claude` found or not, the login state, copy of the login command, recheck; built so plan A5 can add the per-space parts below it), one toast and one Dock badge for questions waiting in background tasks, the update dialog that waits for (or stops) working agents and says in words what happened to the update, the end-to-end live suite of the spec's A9 against the fake `claude`, and the release prep of stage A (CHANGELOG bullets under `## [Unreleased]`, the scope guard, gates, the hand checklist). The version bump and the release commit are NOT here: stages A and B ship together (spec A10).

**Architecture:** Machine-level pieces (Settings section, ask poll and badge, update dialog) live in `app.js` next to a small holder (`agmRt`) because Settings and the dialog open where no task controller exists. Their rules are pure functions in `agent-views.js`, `agent-chat-model.js`, `claude-status.js` and `update-model.js` with unit tests; the glue is thin and proven by the live suite. The update outcome (waiting, applying, restarting, refused, manual restart, new process) comes from the server (`idleUpdate` of A2, read from the LIGHT `runtime?busy=1` answer), never from guessing. The release prep is a CHANGELOG edit, a guard test and a hand checklist.

**Tech Stack:** Browser ES modules; node `--test`; Playwright against the fake `claude` of A1 (stream-json; no adapter, no Node.js, no network); Python stdlib for the mutation runner.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, stage A (A1 runtime UI, A3a placement of the section, A8a parallel work, A9 tests, A10 release); the IMPLEMENTED A1 and A2 code (`app/serve.py`: `_IDLE_UPDATE` with its states, the routes `update-when-idle`, `update-stop`, `runtime` full and `runtime?busy=1`, `asks`; `app/agent_hub.py`; `app/agent_runtime.py`; `tests/fixtures/claude/`) and the «Hand-off to A4» step of plan A3 (`runtimeRowHTML`, the buttons `rt-copy` and `rt-recheck`, `frCopy`, `createClient({ onStale })`, the controller key `space|task`, `_agent-kit.mjs`, the fixture rules). Where the spec and the code disagree on the wire, the code wins; on UX the spec wins (the spec still has ACP leftovers: config option lists, fast mode, an adapter row). **Plans A1, A2 and A3 are already implemented**; their head is the starting point (Task 0 checks it by facts, not by hashes).

---

## Shared rules (all stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard and route gets a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation. A `TIMEOUT` is not a kill: it is a failure to investigate. A row whose file does not exist yet is `BAD-ANCHOR` for that row, never a crash.
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch the update path (it stops processes) or the release. After the commit of such a task a second agent reviews that task's diff alone, and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, `~/.claude*`, `~/.codex`, `~/.cursor`, `~/.gemini`, `~/deai-*`, `~/Liga` or `~/.gitconfig`. EVERY command of this plan (unit, Python, `discover -s bin`, `discover -s app`, node, live, the mutation runner) runs with a throwaway `HOME` and a throwaway `DEAI_HOME`: Task 0 Step 1 defines the shell function `iso` once, and every Run line of Tasks 1 to 7 starts with it (define it again at the top of a new shell; a Run line without it is a defect of the plan). Live tests use `boot` of `tests/live/_agent-kit.mjs` (plan A3: `startServer(…, { spaces })` with temporary `HOME` and `DEAI_HOME`, the `claude` shim FIRST on the server's `PATH`, `DEAI_AGENT_RUNTIME_FAKE=no-claude` unless the test sets a seam, `FAKE(scenario)` builds the fake `claude` of A1 from `tests/fixtures/claude/scenarios.py`), no network, no real `claude`, no probe of a login shell: a test that wants an unready environment passes `DEAI_AGENT_RUNTIME_FAKE=<state>` (`no-claude`, `not-logged-in`, `error`; also `ready`), a test that wants a turn passes a scenario name. The update is NEVER applied by a test: the server is isolated, so `apply` refuses without the seam `DEAI_UPDATE_TEST_APPLY`; the tests stub the answers of `GET /api/update`, of the LIGHT `GET /api/agent/runtime?busy=1` and of the two update POST routes (AFTER the shell loaded: an interceptor present during navigation strips the UI token), and one test proves that the real routes refuse. The canvas server stops its children on SIGTERM and SIGHUP and the fake `claude` exits when its parent changes, but live tests still assert by parent pid that no `fake_claude.py` child of the canvas pid remains. Processes are stopped by PID, never by a pattern. Run Python with `python3 -B`. Live runs are never concurrent: one browser at a time, one live command at a time.
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. Every UI string goes through `t()` with uk/en keys. No captions the owner did not ask for (the spec's own texts are fine), no raw error codes or tool names in the UI.
7. **DS only.** Settings reuse the existing `.set-rows`/`.set-row` shell around the card of plan A3 (`runtimeRowHTML`); the update dialog keeps its own plain buttons; toasts are the DS toast, `showToast(dsToastHost(), {…})`, as `pollAgentShow` does. No new component.
8. **No adapter, nothing installed.** Stage A runs the designer's own `claude`. This plan has no install or update-adapter flow, no route or button for one, no lockfile, no Node.js check, no `adapter.error` code and no sentence for one, no README licence line, no fake ACP agent or adapter environment variable and no `every` polling option. The scope guard of Task 7 keeps it that way.
9. **A3's mutation table keeps running.** The release gate runs the runner of plan A3 again, so no edit of this plan may remove or rewrite a fragment that an A3 row anchors on (Task 0 Step 5 checks `--anchors` of A3's runner on the tree with this plan applied; this plan adds lines AROUND A3's lines and never inside them).

## File map (plan A4)

| File | Responsibility |
|---|---|
| `app/settings-model.js`, `app/connections-view.js`, `app/agent-views.js`, `app/styles.css` | The «Режим агента» section of Settings, in the SPACE group next to AGENTS.md: `agentSectionHTML` renders a list of parts (`AGENT_SECTION_PARTS`; the first is `settingsAgentHTML`, the card of A3's `runtimeRowHTML` inside the `.set-row` shell; plan A5 appends the per-space parts below it). No install flow, no defaults of model, thinking level or mode, no fast mode |
| `app/agent-chat-model.js` | `askToasts` and `askToastPlan` (one toast per fresh background ask), `stashBack`/`takeBack` (queue texts that did not go) |
| `app/claude-status.js` | `badgeFor(view, asks)`: the ONE function that decides the Dock badge from the open task's beat and the asks total |
| `app/agent-mode.js` | `prefill(text)`: the returned text lands in the composer before what is typed |
| `app/update-model.js`, `app/update-view.js`, `app/styles.css` | Dialog code `agents`, `effectiveBlocked`, `idleStep` (no reload without a known boot) and `idlePhase` over every state of `idleUpdate`, `idleBlocksActions`, `idleFailHelp`; the two actions «Оновити, коли закінчать» / «Зупинити й оновити» on their own wrapping row |
| `app/serve.py`, `tests/test_agent_http.py` | One A2 line, built with the update dialog: `update-stop` stops the turns only while the update is `waiting` (a second «Зупинити й оновити» past `waiting` would stop agents for an update that cannot move on), and its test |
| `app/app.js` | Machine-level runtime holder with seq guard (`agmRt`), the Settings glue (`agmRtLoad`, `agmRtAction`), `pollAgentAsks` (toast and badge), the update dialog glue and watcher, `agmApplyBack` |
| `app/i18n.js` | `setSecAgent`, `agmRtChecking`, `agmAsk*`, `upAgents_*`, `upIdleLate`, `upIdleRestarting`, `upIdleFailed`, `agmRtWarnNewer`, `agmRtWarnOlder` |
| `tests/fixtures/claude/fake_claude.py`, `scenarios.py`, `tests/test_fake_claude.py` | the fake op `hold` (the turn holds until the test creates the file `<log>.release`) and the scenario `hold_release`; the existing `long` waits for a stop |
| tests | `agent-settings`, `agent-asks-back`, `agent-update-busy`, `agent-stage-a-scope` unit tests; appended cases in `agent-mode`, `claude-status`, `settings-model`, `connections-view`, `connections-wiring`, `whats-new-data`, `test_fake_claude`; live `agent-flows.test.mjs` (25 tests) |
| release prep | `CHANGELOG.md` (`## [Unreleased]`), `tests/whats-new-data.test.mjs`, the hand checklist and the gates |

Live port band of this plan: `42000`–`43199`, twelve separate `*_PORT_BASE` constants in `tests/live/agent-flows.test.mjs` (plan A3 owns `40000`–`40999`; `tests/live-ports.test.mjs` sees every constant because each is its own `const … PORT_BASE = …;` line). Tests of one file run one after another, so several tests may share one constant.

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed in this task. This plan is implemented AFTER the gate of plan A3: A1, A2 and A3 are in the tree, and Task 0 checks that by facts (files and symbols), never by hashes.

- [ ] **Step 1: The tree has A1, A2 and A3, and is green**

Define the isolation helper once (every Run line of this plan starts with `iso`) and record the commit this plan starts from: the live gate of Task 6 and Task 7 measures its baseline on it.

```bash
iso() { env HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" PYTHONDONTWRITEBYTECODE=1 "$@"; }
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"; mkdir -p "$MUT"
git rev-parse HEAD > "$MUT/a4-base.sha"
```

```bash
git rev-parse --abbrev-ref HEAD
git status --short | head
ls app/agent_hub.py app/agent_routes.py app/agent_runtime.py app/agent_runner.py app/agent_stream.py app/agent_events.py app/agent_policy.py bin/deai-permission-mcp.py tests/fixtures/claude/fake_claude.py tests/fixtures/claude/scenarios.py
ls app/agent-mode.js app/agent-views.js app/agent-chat-model.js app/agent-client.js app/agent-mode.css tests/live/_agent-kit.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs
```

Run the two commands below through `iso` (rule 5):

```bash
iso node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
iso node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: `feat/agent-mode`; an empty status for this plan's paths; every file exists; `# fail 0` twice. If the live run is red, stop. (A cheap alternative to the second command while another agent uses the browser: run only the unit line and report that the live line was not run.)

- [ ] **Step 2: The A1, A2 and A3 names this plan relies on**

```bash
grep -n "^_IDLE_UPDATE\|^_IDLE_ACTIVE\|^_AGENT_MACHINE\|^RUNTIME_FAKE_ENV\|^_FAKE_STATES\|def _agent_update\|def _idle_update_go\|def _set_idle_update\|q.get('busy') == \['1'\]" app/serve.py
grep -n idleUpdate app/serve.py
grep -n "def asks\|def busy\|def working\|def update_when_idle\|def begin_update\|def end_update\|def stop_all\|raise HubError('updating')" app/agent_hub.py
grep -n "def snapshot" app/agent_runtime.py
grep -n "^export function runtimeRowHTML\|^export const LOGIN_CMD\|^export const MODELS\|^export const EFFORTS\|^export const UI_MODES\|^export const errorText" app/agent-views.js
grep -n "^export function asksByTask\|^export function seedPending" app/agent-chat-model.js
grep -n "^export function createClient\|onStale" app/agent-client.js | head -4
grep -n "^export function createAgentMode\|^export const isStale\|    key,$\|setText(v)\|prefill" app/agent-mode.js
grep -n "^export function FAKE\|^export async function boot\|^export async function openInside\|^export async function openInsideRaw\|^export async function addPin\|^export async function persisted\|^export const batchOf\|^export async function goTask" tests/live/_agent-kit.mjs
grep -n "const agmClient\|function agmStale\|function agmEnsure\|function agmAllowed\|function agmDrop\|async function frCopy\|window.__dcWhatsNewCheck\|^const BAR_ACTIONS\|function waitForRestart\|async function openUpdateDialog\|import { LOGIN_CMD }" app/app.js
grep -n "DEAI_AGENT_RUNTIME_FAKE" tests/live/fixture.mjs
grep -c "reloadToken" app/app.js app/agent-client.js app/agent-mode.js
grep -rn "PORT_BASE = 4[23][0-9][0-9][0-9]" tests/live | wc -l
```

Expected: the machine routes are listed in `_AGENT_MACHINE`, `_IDLE_UPDATE` and `_IDLE_ACTIVE` exist, the seam `RUNTIME_FAKE_ENV` and its four states exist, `idleUpdate` is in `serve.py` as the comment of `_IDLE_UPDATE` and as exactly two code lines, the light `runtime?busy=1` answer and the full `runtime` answer (the match is by content, never by line number), `asks`, `busy`, `working`, `update_when_idle`, `begin_update`, `end_update`, `stop_all` and the `updating` refusal exist in the hub; `runtimeRowHTML`, `LOGIN_CMD`, `MODELS`, `EFFORTS`, `UI_MODES` and `errorText` are exported by `agent-views.js`; `asksByTask` and `seedPending` by the chat model; the client takes `onStale`; `isStale` and `key` exist in the controller and `setText` stands where Task 3 edits, but `prefill` does NOT yet; the kit exports `FAKE`, `boot`, `openInside`, `openInsideRaw`, `addPin`, `persisted`, `batchOf` and `goTask`; every `app.js` name exists once; the fixture knows the runtime seam; every `reloadToken` count is `0` (the option is gone: A3 uses `onStale`); the band count is `0` (the band is free). A name that is missing means an earlier plan is not (fully) implemented: stop and report.

- [ ] **Step 3: What the A2 answers look like** (this plan builds on these shapes; none is invented)

```bash
sed -n '/^_IDLE_UPDATE/,/^_AGENT_MACHINE/p' app/serve.py
grep -n "idleUpdate\|'tasks': hub.working()" app/serve.py
grep -n "'space': e.space, 'task': e.task, 'chat': e.id" app/agent_hub.py
```

Expected, in words: `GET /api/agent/runtime?busy=1` answers `{ok, busy, tasks: [{space, task}], idleUpdate}` without any probe of `claude`; `idleUpdate` is `{state, code}` with `state` one of `none`, `waiting`, `applying`, `restarting`, `manual-restart`, `failed` (`code` set for `failed`: an updater code such as `dirty`, `busy`, `error`, or `restart-failed`, or `nothing-to-update`); `POST update-when-idle` and `POST update-stop` answer `{ok: true, waiting, back}` (`back` is `[{space, task, text}]`, empty for `update-when-idle`) or `409 {ok: false, code}` BEFORE anything is stopped; in the state `manual-restart` (and in `applying` and `restarting`) the answer is `{ok, waiting: false}` and says nothing else, so the dialog reads `idleUpdate`; `GET /api/agent/asks` answers `{asks: [{space, task, chat, request, type, title}]}` with `type` `permission` or `ask` (`title` is the text of the request: it never goes into a toast); while an update applies the hub refuses `send` with `409 updating` (plan A3 shows its sentence in the composer).

- [ ] **Step 4: Anchors this plan edits** (line numbers measured on the A1+A2+A3 tree; re-read them, the finds below match by text, not by line)

Every Find block of this plan matches exactly ONCE in the tree after A3 (the applier of the controller, or a careful read, proves it; a block that does not match means an earlier plan drifted: stop and report). The fragments this plan edits, by text:

| File | What the edits anchor on |
|---|---|
| `app/app.js` | the holder `const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };`; `loadAgents();` before the modules read; `case 'csec'` of `wireHome`; the first lines of the delegated click (`const b = ev.target.closest('[data-th]');`); the `connView` literal (`agents: agentsSt.data, agentsBusy: agentsSt.busy,`); the comment of the AGENTS.md buttons; the `badgeFor(claudeView)` pair of lines in `paintClaude`; the comment `/* Нові командні на ІНШИХ вкладках (поправка 17)`; `setInterval(pollClaudeAll, CLAUDE_EVERY_MS);`; the three start-up lines `paintClaude(true); pollClaude(); pollClaudeAll();`; the `visibilitychange` handler; `agm.init(); return agm;` in `agmEnsure`; the `askForm(() => updateDialogHTML({` call, its first `form.addEventListener('click'`, and `async onSubmit(_values, ctl) {`; the comment `/** Чекає, поки піднімається НОВИЙ процес сервера`; the import lines of `agent-views.js` and `update-model.js` |
| `app/settings-model.js`, `app/connections-view.js`, `app/agent-views.js`, `app/styles.css` | `SECTIONS`, the `agents` nav item, the `app` section branch of the page, an append to `agent-views.js`, the `.up .up-st` rule |
| `app/agent-chat-model.js`, `app/agent-mode.js`, `app/claude-status.js` | an append to the chat model; `setText(v)` of the controller (no `prefill` yet); `badgeFor(view)` and the number branch of `applyBadge` |
| `app/update-model.js`, `app/update-view.js` | the comment `/** Ключ словника для коду відмови. Невідомий код`, the `const why = restart` block and the `cv-ask-row` row of the dialog |
| `app/i18n.js` | the `setSecKeys` pair (uk and en); every new key is added next to it |
| tests | `SECTIONS` and the nav asserts of `settings-model.test.mjs`; the six-buttons case of `connections-view.test.mjs`; the `csec` regex of `connections-wiring.test.mjs`; the badge cases of `claude-status.test.mjs`; the `0.43.0` line of `whats-new-data.test.mjs`; the `ignore_both` row of `tests/fixtures/claude/scenarios.py`; `CHANGELOG.md` before `## [0.43.1]` |

An edit here never rewrites a line that plan A3 or A1/A2 wrote and that an A3 mutation row anchors on; where this plan needs a neighbour of such a line it adds its own lines next to it (Step 5 proves it with A3's runner).

- [ ] **Step 5: The mutation workspaces** (outside the repo; each path is derived, so every block that uses one starts with the same `MUT=` line)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"; mkdir -p "$MUT"
MUT_A2="${TMPDIR:-/tmp}/deai-agent-a2-mut"
MUT_A3="${TMPDIR:-/tmp}/deai-agent-a3-mut"
echo "$MUT" "$MUT_A2" "$MUT_A3"
```

Save the script of **Appendix A** as `$MUT/mutate.py`. Plans A2 and A3 keep their own runners in `$MUT_A2` and `$MUT_A3` (save them again from their Appendices if a reboot lost them; the release gate runs both tables again). Before Task 1, and again after Task 5 and at the release gate, check that this plan never rewrote a line that an A3 row anchors on:

```bash
iso python3 -B - <<'EOF'
import importlib.util, os
spec = importlib.util.spec_from_file_location('m3', os.path.join(os.environ.get('TMPDIR') or '/tmp', 'deai-agent-a3-mut', 'mutate.py'))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
bad = []
for n, (p, o, _n, _c) in m.MUTATIONS.items():
    try: src = open(p, encoding='utf-8').read()
    except FileNotFoundError: bad.append(n); continue
    if any(src.count(x) != 1 for x in (o if isinstance(o, list) else [o])): bad.append(n)
print(f'A3 rows: {len(m.MUTATIONS)}, bad anchors: {len(bad)}', *bad)
EOF
iso python3 -B "$MUT/mutate.py" --anchors
```

Expected before Task 1: `bad anchors: 0` for A3 (the count of A3 rows is whatever its Appendix says, `243` at the time of writing) and `BAD-ANCHOR` lines for most rows of A4 (their files and fragments do not exist yet: a row whose file is missing is reported, never a crash). After Task 5: both end with `bad anchors: 0` for the rows of the tasks done so far.

## Task 1: Strings

**Files:** Modify `app/i18n.js`. **Dedicated reviewer:** no.

New keys: `setSecAgent` («Режим агента», the Settings navigation item), `agmRtChecking` (the Settings row while the state is being read), `agmAskPerm(task)`, `agmAskQuest(task)`, `agmAskAway`, `agmAskMany(n)` and `agmAskGo` (the background toast: the spec's own wording «Агент у задачі «…» чекає дозволу» with the action «Відкрити»; a question says «відповіді»; a task whose title is not known, for example in another space, gets the neutral text instead of a raw id), `upAgents_why(n)`, `upAgents_idle`, `upAgents_stop`, `upAgents_waiting` (the update dialog; spec A8a: «Агенти працюють у N задачах»), `upIdleLate` (the 30-minute wait of the background update ended, the update is still waiting), `upIdleRestarting` (the update is installed and the canvas restarts: the state `restarting` of `idleUpdate`) and `upIdleFailed` (the one generic sentence for a refusal whose code the dialog does not know: the raw code is never shown). The Settings row reuses the keys of plan A3 and adds none for the environment (`agmRtTitle`, the state texts `agmRtReady`, `agmRtNoClaude`, `agmRtBadClaude`, `agmRtNotLoggedIn`, `agmRtPlatform`, `agmRtUnknown`, `agmRtLoggedIn`, `agmRtAuthUnknown`, `agmRtBusy`, `agmRtLoginHow`, `agmRtCopyCmd`, `agmRtRecheck`); the text of the existing `upRestartManual` is the sentence for `manual-restart`.

- [ ] **Step 1: Add the keys**

**Edit 1: `app/i18n.js`.** Ukrainian.

Find (exactly once):

```js
  setSecKeys: 'Гарячі клавіші',
```

Replace with:

```js
  setSecKeys: 'Гарячі клавіші',
  setSecAgent: 'Режим агента',
  agmRtChecking: 'Перевіряю середовище…',
  agmAskPerm: (task) => `Агент у задачі «${task}» чекає дозволу`,
  agmAskQuest: (task) => `Агент у задачі «${task}» чекає відповіді`,
  agmAskAway: 'Агент в іншій задачі чекає вашої відповіді',
  agmAskMany: (n) => `Агенти чекають у ${n} ${plural(n, 'задачі', 'задачах', 'задачах')}`,
  agmAskGo: 'Відкрити',
  upAgents_why: (n) => `Агенти працюють у ${n} ${plural(n, 'задачі', 'задачах', 'задачах')}`,
  upAgents_idle: 'Оновити, коли закінчать',
  upAgents_stop: 'Зупинити й оновити',
  upAgents_waiting: 'Оновлення почнеться, щойно агенти закінчать роботу.',
  upIdleLate: 'Оновлення ще чекає на агентів: воно почнеться, щойно вони закінчать.',
  upIdleRestarting: 'Оновлення встановлено, Deai Canvas перезапускається…',
  upIdleFailed: 'Оновлення не вдалося. Спробуйте ще раз пізніше.',
  agmRtWarnNewer: (v, tested) => `Claude Code${v ? ` ${v}` : ''} новіший за перевірений${tested ? ` (${tested})` : ''}. Агент працює, але може поводитись інакше.`,
  agmRtWarnOlder: (v, tested) => `Claude Code${v ? ` ${v}` : ''} старіший за перевірений${tested ? ` (${tested})` : ''}. Агент може працювати не повністю.`,
```

**Edit 2: `app/i18n.js`.** English.

Find (exactly once):

```js
  setSecKeys: 'Keyboard shortcuts',
```

Replace with:

```js
  setSecKeys: 'Keyboard shortcuts',
  setSecAgent: 'Agent mode',
  agmRtChecking: 'Checking the environment…',
  agmAskPerm: (task) => `The agent in task «${task}» is waiting for permission`,
  agmAskQuest: (task) => `The agent in task «${task}» is waiting for your answer`,
  agmAskAway: 'An agent in another task is waiting for your answer',
  agmAskMany: (n) => `Agents are waiting in ${n} ${n === 1 ? 'task' : 'tasks'}`,
  agmAskGo: 'Open',
  upAgents_why: (n) => `Agents are working in ${n} ${n === 1 ? 'task' : 'tasks'}`,
  upAgents_idle: 'Update when they finish',
  upAgents_stop: 'Stop them and update',
  upAgents_waiting: 'The update will start as soon as the agents finish.',
  upIdleLate: 'The update is still waiting for the agents: it starts as soon as they finish.',
  upIdleRestarting: 'The update is installed, Deai Canvas is restarting…',
  upIdleFailed: 'The update failed. Try again later.',
  agmRtWarnNewer: (v, tested) => `Claude Code${v ? ` ${v}` : ''} is newer than the tested one${tested ? ` (${tested})` : ''}. The agent works, but may behave differently.`,
  agmRtWarnOlder: (v, tested) => `Claude Code${v ? ` ${v}` : ''} is older than the tested one${tested ? ` (${tested})` : ''}. The agent may not work fully.`,
```

- [ ] **Step 2: Run the parity guards**

Run: `iso node --test tests/i18n*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: `# fail 0` (the files are `i18n.test.mjs`, `i18n-keys.test.mjs`, `i18n-literals.test.mjs` and the three feature guards).

- [ ] **Step: Commit**

```bash
git add -- app/i18n.js
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): strings for Settings, background ask and the update dialog" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/i18n.js
```

## Task 2: Settings section «Режим агента» (F10, F25, round-2 11 and 19)

**Why.** Settings is a SCREEN opened on «Домі», where no task and therefore no controller exists, so the runtime snapshot is kept in a machine-level holder in `app.js` (`agmRt`). Per the owner (spec A1 and A3a) the section lives in the SPACE group («Простір · {імʼя}») next to AGENTS.md; its first row is the runtime row, which belongs to the machine and looks the same in every space. The per-space parts of A3a («Хуки», «Скіли») are plan A5's: this task renders the section body as a list of parts (`AGENT_SECTION_PARTS`, one function per part, the first is the runtime row) so A5 appends below without touching the runtime row, and it implements none of them.

The runtime `warning` (A1 `version_warning`: `newer` or `older` than the tested version, present only when `claude` was found and runs; spec: a newer version gives a quiet warning on the runtime row and send stays enabled) has its home HERE, because A3's panel shows the runtime card only while the environment is not ready: `settingsAgentHTML` adds one quiet line under the card (`.agc-rt__warn`, `role="note"`, grey text, no buttons, no red), only for state `ready` and only for the two known values, with the installed and tested versions from the snapshot (escaped); the repaint signature `rtSig` holds `claude.tested` and `warning` next to the installed version (review M-2), so a warning that changes repaints the card without a page reload. Two decisions: the spec defines only `newer`, so the `older` text («може працювати не повністю») is a judgement this plan adds (A1 reports `older` too, and a silent mismatch would be worse); and the warning is hidden in `not-logged-in` and every other state but `ready`, although A1 sets it there too: the login card has priority, one thing to do at a time. The fake runtime seam (`DEAI_AGENT_RUNTIME_FAKE`) has four states and cannot carry `warning`, so the live check is test 18, which stubs the runtime route with a snapshot that has it.

The row is the card of plan A3 and nothing else: `settingsAgentHTML(snapshot)` puts `runtimeRowHTML(snapshot)` (the A1 snapshot plus the A2 `busy`) into the `.set-rows` / `.set-row` shell of the other sections, so the states, the sentences, the `auth.state == 'unknown'` reading «вхід не перевірено» (never «не увійшли»), the login command and the buttons are the same as in the panel by construction: `rt-copy` («Скопіювати команду», only when the login is missing) and `rt-recheck` («Перевірити знову», not on Windows), both `data-agm-act`. There is no node row, no adapter row, no install, no update-adapter, no model, thinking-level or mode default and no fast mode: the defaults are written by the composer's `config` route (it needs a chat) and no route of A2 reads or sets them without one, so Settings has nothing to show (a guard test keeps it that way). While nothing is read yet the row says «Перевіряю середовище…» (no buttons); when the first read failed it shows the card in the state «невідомо» with «Перевірити знову». The state is read FRESH (the probe starts `claude --version` and `claude auth status`) only while the «Режим агента» section is the one shown: on entry into Settings with the remembered section `agent` (`loadConn`), on a click on the section (`csec`) and on «Перевірити знову» (review I-1); every other `loadConn` call (retry, module check, a space switch, the drawer write) starts nothing. Concurrent reads are ordered by a sequence number, so a slower older answer never overwrites a newer one, and the screen repaints only when what the card shows changed. There is nothing to poll: the state changes only when the designer acts. The clicks are handled where the other Settings buttons are (the delegated click of the home screen): `rt-copy` calls the SAME `frCopy(LOGIN_CMD, 'upCopied')` as the panel (no second clipboard code), `rt-recheck` reads the runtime again. Two older guards that pin the section list and the `csec` line are updated in the same commit.

**Files:** Modify `app/settings-model.js`, `app/agent-views.js`, `app/connections-view.js`, `app/app.js`, `app/styles.css`, `app/agent-mode.css`, `tests/settings-model.test.mjs`, `tests/connections-view.test.mjs`, `tests/connections-wiring.test.mjs`, `tests/live/settings-nav.test.mjs`; Create `tests/agent-settings.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests**

Create `tests/agent-settings.test.mjs`:

```js
// «Режим агента» у налаштуваннях (A4): розділ у групі простору поруч з AGENTS.md; рядок середовища — ТА САМА картка, що в панелі (`runtimeRowHTML`), в оболонці `.set-row`; кнопки `data-agm-act`; частини розділу.
import assert from "node:assert/strict";
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { connPageHTML } from "../app/connections-view.js";
import { AGENT_SECTION_PARTS, LOGIN_CMD, agentSectionHTML, runtimeRowHTML, settingsAgentHTML } from "../app/agent-views.js";
import { SECTIONS, navItems, readSec } from "../app/settings-model.js";

const EVIL = '<img src=x onerror=alert(1)>"\'';
const SP = { id: "studio", name: "Studio", path: "/u/work/studio", capabilities: { publish: null, comments: null, tokens: null } };
const view = (o = {}) => ({ space: SP, list: [], failed: null, busy: new Map(), sec: "agent", ...o });
// знімок A1 `Runtime.snapshot()` (+ A2 `busy`): {state, ready, claude:{found,path,version,tested}, auth:{state,method}, reason?, seam?}
const SNAP = (state, extra = {}) => ({
  state, ready: state === "ready", claude: { found: state !== "no-claude", path: "/x/claude", version: "2.1.0", tested: "2.1.0" },
  auth: { state: state === "not-logged-in" ? "logged-out" : "logged-in", method: null }, ...extra,
});
const acts = (h) => [...h.matchAll(/data-agm-act="([\w-]+)"/g)].map((m) => m[1]);

test.beforeEach(() => setLang("uk"));

test("розділ «Режим агента» — у групі ПРОСТОРУ відразу після AGENTS.md; читається зі сховища", () => {
  assert.ok(SECTIONS.includes("agent"));
  assert.equal(readSec("agent"), "agent");
  const it = navItems();
  assert.deepEqual(it.map((x) => x.id).slice(2, 5), ["agents", "agent", "app"]);
  assert.deepEqual(it.find((x) => x.id === "agent"), { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" });
  for (const lang of ["uk", "en"]) assert.equal(typeof DICT[lang].setSecAgent, "string", lang);
});

test("рядок середовища — та сама картка, що в панелі: кожен стан A1 має свою дію, розмітка збігається з `runtimeRowHTML`", () => {
  const want = { ready: ["rt-recheck"], "no-claude": ["rt-recheck"], error: ["rt-recheck"], "not-logged-in": ["rt-copy", "rt-recheck"] };
  for (const [state, a] of Object.entries(want)) {
    const h = settingsAgentHTML(SNAP(state));
    assert.match(h, /class="set-row" data-state="/);
    assert.ok(h.includes(`data-state="${state}"`), state);
    assert.ok(h.includes(runtimeRowHTML(SNAP(state))), `${state}: розмітка — та сама, що в панелі`);
    assert.deepEqual(acts(h), a, state);
  }
  const win = settingsAgentHTML(SNAP("error", { reason: "platform" }));
  assert.deepEqual(acts(win), [], "на цій системі перевіряти знову нічого");
  assert.ok(win.includes(DICT.uk.agmRtPlatform));
  assert.ok(settingsAgentHTML(SNAP("no-claude")).includes(DICT.uk.agmRtNoClaude));
});

test("попередження про версію `claude`: тихий рядок під карткою (без кнопок, стан не змінюється), лише для `newer`/`older` і лише коли все готово; без `warning` рядка нема; версії екрановані", () => {
  const ver = (v) => ({ claude: { found: true, path: "/x/claude", version: v, tested: "2.1.0" } });
  for (const [warning, key] of [["newer", "agmRtWarnNewer"], ["older", "agmRtWarnOlder"]]) {
    for (const lang of ["uk", "en"]) {
      setLang(lang);
      const h = settingsAgentHTML(SNAP("ready", { warning, ...ver("2.9.0") }));
      assert.ok(h.includes(DICT[lang][key]("2.9.0", "2.1.0")), `${warning} ${lang}: текст із версіями`);
      assert.match(h, /<div class="agc-rt__warn" role="note">/);
      assert.match(h, /data-state="ready"/, "попередження не міняє стан");
      assert.deepEqual(acts(h), ["rt-recheck"], "і не додає кнопок");
    }
  }
  setLang("uk");
  assert.doesNotMatch(settingsAgentHTML(SNAP("ready")), /agc-rt__warn/, "без `warning` рядка нема");
  assert.doesNotMatch(settingsAgentHTML(SNAP("ready", { warning: "bogus" })), /agc-rt__warn/, "чужого значення не показуємо");
  assert.doesNotMatch(settingsAgentHTML(SNAP("no-claude", { warning: "newer" })), /agc-rt__warn/, "лише коли все готово");
  const evil = settingsAgentHTML(SNAP("ready", { warning: "newer", ...ver(EVIL) }));
  assert.ok(!evil.includes("<img"), "версія зі знімка екранується");
  assert.ok(settingsAgentHTML(SNAP("ready", { warning: "newer", claude: { found: true, path: "/x" } })).includes("agc-rt__warn"), "без версій у знімку — текст без чисел");
});

test("ні вузла, ні адаптера, ні встановлення: давні стани читаються «невідомо», кнопки встановлення чи оновлення нема", () => {
  for (const state of ["no-node", "old-node", "not-installed", "needs-update", "installing"]) {
    const h = settingsAgentHTML({ ...SNAP("ready"), state, adapter: { state, version: "0.1", error: "no-pin" } });
    assert.match(h, /class="set-row" data-state="unknown"/, state);
    assert.ok(h.includes(DICT.uk.agmRtUnknown), state);
    assert.doesNotMatch(h, /rt-install|data-th="rt"|adapter|Node\.js|npm|Встановити|Оновити/i, state);
    assert.deepEqual(acts(h), ["rt-recheck"], state);
  }
});

test("вхід невідомий (`auth.state: unknown`) — «не перевірено», а НЕ «не увійшли», без кнопки копіювання; вхід є — «ви ввійшли»", () => {
  const unknown = settingsAgentHTML(SNAP("ready", { auth: { state: "unknown", method: null } }));
  assert.ok(unknown.includes(DICT.uk.agmRtAuthUnknown) && /не перевірено/.test(unknown));
  assert.ok(!unknown.includes(DICT.uk.agmRtNotLoggedIn) && !unknown.includes(LOGIN_CMD));
  assert.deepEqual(acts(unknown), ["rt-recheck"]);
  assert.ok(settingsAgentHTML(SNAP("ready")).includes(DICT.uk.agmRtLoggedIn));
});

test("не залогінений: команда входу видна й має кнопку «Скопіювати команду»; решта станів її не мають", () => {
  const h = settingsAgentHTML(SNAP("not-logged-in"));
  assert.ok(h.includes(LOGIN_CMD) && h.includes(DICT.uk.agmRtLoginHow));
  assert.match(h, /data-agm-act="rt-copy"[^>]*>[^]*Скопіювати команду|Скопіювати команду[^]*data-agm-act="rt-copy"/);
  for (const s of ["ready", "no-claude", "error"]) assert.doesNotMatch(settingsAgentHTML(SNAP(s)), /rt-copy|claude auth login/, s);
});

test("рядок зайнятості: лише коли ходи йдуть (`busy` > 0)", () => {
  assert.ok(settingsAgentHTML(SNAP("ready", { busy: 2 })).includes(DICT.uk.agmRtBusy(2)));
  for (const busy of [0, undefined, null, -1, "x"]) assert.doesNotMatch(settingsAgentHTML(SNAP("ready", { busy })), /agc-rt__busy/, String(busy));
});

test("англійська: тексти й кнопки з англійського словника", () => {
  setLang("en");
  const h = settingsAgentHTML(SNAP("not-logged-in"));
  assert.ok(h.includes(DICT.en.agmRtNotLoggedIn) && h.includes(DICT.en.agmRtCopyCmd) && h.includes(DICT.en.agmRtRecheck));
});

test("стан від сервера — дані: імена з прототипу й розмітка у версії не валять рядок і не друкують себе", () => {
  for (const state of ["constructor", "__proto__", "toString", "weird", 3, null, EVIL]) {
    const h = settingsAgentHTML({ state, claude: { version: "1" }, auth: { state: "logged-in" } });
    assert.match(h, /class="set-row" data-state="unknown"/, String(state));
    assert.doesNotMatch(h, /<img/i, String(state));
    assert.deepEqual(acts(h), ["rt-recheck"], String(state));
  }
  assert.doesNotMatch(settingsAgentHTML(SNAP("ready", { claude: { found: true, version: EVIL } })), /<img/i, "версія `claude` екранується");
  assert.doesNotThrow(() => settingsAgentHTML({ state: "ready", auth: 5, claude: "x" }));
});

test("ще не прочитано — рядок «Перевіряю…» без кнопок; читання не вдалось — картка «невідомо» з «Перевірити знову»", () => {
  const loading = settingsAgentHTML(null);
  assert.match(loading, /data-state="loading"/);
  assert.ok(loading.includes(DICT.uk.agmRtChecking));
  assert.deepEqual(acts(loading), []);
  const failed = settingsAgentHTML(null, { failed: true });
  assert.match(failed, /data-state="failed"/);
  assert.ok(failed.includes(DICT.uk.agmRtUnknown));
  assert.deepEqual(acts(failed), ["rt-recheck"]);
  assert.equal(settingsAgentHTML(undefined, { failed: false }).includes('data-state="loading"'), true);
});

test("розділ — список частин: перша частина — рядок середовища, наступні плани дописують свої нижче", () => {
  assert.equal(typeof AGENT_SECTION_PARTS[0], "function");
  assert.match(agentSectionHTML({ runtime: SNAP("ready") }), /data-state="ready"/);
  AGENT_SECTION_PARTS.push(() => '<div id="later-part"></div>');
  try {
    const h = agentSectionHTML({ runtime: SNAP("ready") });
    assert.ok(h.indexOf('data-state="ready"') < h.indexOf('id="later-part"'), "додана частина стоїть НИЖЧЕ рядка середовища");
  } finally { AGENT_SECTION_PARTS.pop(); }
  assert.doesNotMatch(agentSectionHTML({ runtime: null }), /later-part/);
});

test("сторінка налаштувань: навігація, заголовок, картка середовища; кнопки середовища лише в цьому розділі", () => {
  const h = connPageHTML(view({ runtime: SNAP("ready") }));
  assert.match(h, /<h1 class="th-h" id="cn-title">Режим агента<\/h1>/);
  assert.match(h, /class="set-row" data-state="ready"/);
  assert.match(h, /data-th="csec" data-v="agent" aria-current="page"/);
  assert.ok(h.indexOf('data-v="agents"') < h.indexOf('data-v="agent"') && h.indexOf('data-v="agent"') < h.indexOf("Застосунок</h6>"), "кнопка стоїть у групі простору після AGENTS.md");
  assert.doesNotMatch(connPageHTML(view({ sec: "app", general: {} })), /data-agm-act/);
  assert.match(connPageHTML(view({ runtime: null })), /data-state="loading"/, "перший малюнок до відповіді — не порожній");
  assert.match(connPageHTML(view({ runtime: null, runtimeFailed: true })), /data-state="failed"/);
});

test("розділ не пропонує ні моделі, ні глибини, ні режиму за замовчуванням, ні швидкого режиму: їх ставить композер, а `config` потребує чату", () => {
  for (const runtime of [SNAP("ready"), SNAP("not-logged-in"), null]) {
    const h = connPageHTML(view({ runtime }));
    assert.doesNotMatch(h, /data-agm-menu|data-agm="|Opus|Sonnet|Haiku|Fable|\bfast\b/i);
  }
});
```

**Edit 3: `tests/settings-model.test.mjs`.**

Find (exactly once):

```js
  assert.deepEqual(SECTIONS, ["space", "mods", "agents", "app", "upd", "keys"]);
```

Replace with:

```js
  assert.deepEqual(SECTIONS, ["space", "mods", "agents", "agent", "app", "upd", "keys"]);
```

**Edit 4: `tests/settings-model.test.mjs`.**

Find (exactly once):

```js
  assert.deepEqual(it.map((x) => x.id), ["space", "mods", "agents", "app", "upd", "keys"]);
  assert.deepEqual(it.map((x) => x.group), ["space", "space", "space", "app", "app", "app"]);
  assert.deepEqual(it.map((x) => x.icon), ["palette", "puzzle", "doc", "desktop", "refresh", "keyboard"]);
  assert.deepEqual(it.map((x) => x.labelKey),
    ["setSecSpace", "setSecMods", "setSecAgents", "setSecApp", "setSecUpd", "setSecKeys"]);
```

Replace with:

```js
  assert.deepEqual(it.map((x) => x.id), ["space", "mods", "agents", "agent", "app", "upd", "keys"]);
  assert.deepEqual(it.map((x) => x.group), ["space", "space", "space", "space", "app", "app", "app"]);
  assert.deepEqual(it.map((x) => x.icon), ["palette", "puzzle", "doc", "agent", "desktop", "refresh", "keyboard"]);
  assert.deepEqual(it.map((x) => x.labelKey),
    ["setSecSpace", "setSecMods", "setSecAgents", "setSecAgent", "setSecApp", "setSecUpd", "setSecKeys"]);
```

**Edit 5: `tests/connections-view.test.mjs`.**

Find (exactly once):

```js
test("каркас: шість кнопок навігації, дві групи, aria-current лише на поточному розділі", () => {
  const h = connPageHTML(view({ sec: "mods" }));
  assert.equal((h.match(/class="nav-i"/g) || []).length, 6);
```

Replace with:

```js
test("каркас: сім кнопок навігації, дві групи, aria-current лише на поточному розділі", () => {
  const h = connPageHTML(view({ sec: "mods" }));
  assert.equal((h.match(/class="nav-i"/g) || []).length, 7);
```

**Edit 6: `tests/connections-wiring.test.mjs`.**

Find (exactly once):

```js
if \(connSec === 'agents'\) loadAgents\(\); if \(connSec === 'upd'\) pollUpdate\(\); \} break;/);
```

Replace with:

```js
if \(connSec === 'agents'\) loadAgents\(\); if \(connSec === 'agent'\) agmRtLoad\(true\); if \(connSec === 'upd'\) pollUpdate\(\); \} break;/);
```

**Edit 6b: `tests/live/settings-nav.test.mjs`.** The old live test counts the navigation buttons: there are seven now (found by running the whole live suite).

Find (exactly once):

```js
  assert.equal(await page.locator(".set-nav .nav-i").count(), 6);
```

Replace with:

```js
  assert.equal(await page.locator(".set-nav .nav-i").count(), 7);
```

**Append: `tests/connections-wiring.test.mjs`.** The delegated click of the home screen handles the card's two buttons.

```js
test("налаштування «Режим агента»: кнопки картки (`data-agm-act`) обробляє клік екрана «Дім»; копіювання — через ТОЙ САМИЙ `frCopy`, що в панелі", () => {
  const wire = fnc("wireHome");
  assert.match(wire, /const rt = ev\.target\.closest\('\[data-agm-act\]'\);\n {4}if \(rt && connOpen\(\)\) \{ agmRtAction\(rt\.dataset\.agmAct\); return; \}/);
  assert.ok(wire.indexOf("closest('[data-agm-act]')") < wire.indexOf("closest('[data-th]')"), "картка середовища обробляється до `data-th`");
  const body = fnc("agmRtAction");
  assert.match(body, /frCopy\(LOGIN_CMD, 'upCopied'\)/);
  assert.doesNotMatch(body, /navigator\.clipboard/, "другого обробника копіювання нема");
});

test("налаштування «Режим агента»: мертвий токен (`ui-token`) не лишає рядок на «Перевіряю…» — без знімка читання ставить `failed`, і порядок відповідей тут не важить", () => {
  const body = fnc("agmRtRead");
  assert.match(body, /if \(!agmUiDead\(e\) && seq !== agmRt\.seq\) return;/, "стара відповідь відкидається, мертвий токен — завжди кінець");
  assert.match(body, /if \(agmRt\.data === null && !agmRt\.failed\) \{ agmRt\.failed = true; repaintSettingsSec\('agent'\); \}/);
});

test("налаштування «Режим агента»: `loadConn` (повтор, перевірка модуля, перемикання простору…) питає середовище лише коли показано розділ «Режим агента»; знімок для перемальовки бачить `warning` і `claude.tested`", () => {
  const body = fnc("loadConn");
  assert.match(body, /\n {2}if \(connSec === 'agent'\) agmRtLoad\(true\);\n/, "свіже читання (запуск `claude`) лише в розділі «Режим агента»");
  assert.equal((body.match(/agmRtLoad\(/g) || []).length, 1, "жодного безумовного читання");
  assert.match(src, /const rtSig = \(d\) => JSON\.stringify\(d \? \[[^\]]*d\.claude\?\.tested[^\]]*d\.warning[^\]]*\] : null\);/, "змінене попередження перемальовується без перезавантаження");
});
```

**Edit 7: `app/settings-model.js`.**

Find (exactly once):

```js
export const SECTIONS = ["space", "mods", "agents", "app", "upd", "keys"];
```

Replace with:

```js
export const SECTIONS = ["space", "mods", "agents", "agent", "app", "upd", "keys"];
```

**Edit 8: `app/settings-model.js`.**

Find (exactly once):

```js
  { group: "space", id: "agents", icon: "doc", labelKey: "setSecAgents" },
```

Replace with:

```js
  { group: "space", id: "agents", icon: "doc", labelKey: "setSecAgents" },
  { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" },
```

**Append: `app/agent-views.js`.** Only an append: no line of plan A3 in this file is touched.

```js
/** Тихе попередження про версію `claude` (A1: `warning` `newer`/`older` у знімку лише коли `claude` знайдено й запускається): рядок під карткою, без кнопок і без червоного, відправку не чіпає (спека: «новіша версія — тихе попередження на рядку середовища»). Версії — зі знімка, екрановані; чужого значення `warning` не показуємо. */
function rtWarnHTML(snap, state) {
  const key = snap && state === "ready" ? ({ newer: "agmRtWarnNewer", older: "agmRtWarnOlder" })[snap.warning] : null;
  if (!key) return "";
  const v = typeof snap.claude?.version === "string" ? snap.claude.version : "";
  const tested = typeof snap.claude?.tested === "string" ? snap.claude.tested : "";
  return `<div class="agc-rt__warn" role="note">${esc(tr(key, v, tested))}</div>`;
}

/**
 * Рядок середовища в налаштуваннях (рівень МАШИНИ: налаштування відкриваються на «Домі», де контролера задачі нема). ТА САМА картка, що в панелі (`runtimeRowHTML`: стани A1, вхід, «Скопіювати команду» і
 * «Перевірити знову» з `data-agm-act`), лише в оболонці `.set-rows` / `.set-row` решти розділів, тож тексти, дії й читання `auth.state: unknown` («не перевірено») збігаються з панеллю за побудовою. `snap` ще немає —
 * рядок «Перевіряю…» без кнопок; читання не вдалось (`failed`) — картка в стані «невідомо» з «Перевірити знову». Стан від сервера — дані: невідомий (і імена з прототипу) читається «невідомо» в `runtimeRowHTML`.
 */
export function settingsAgentHTML(snap, { failed = false } = {}) {
  const row = (state, inner) => `<div class="set-rows"><div class="set-row" data-state="${esc(state)}">${inner}${rtWarnHTML(snap, state)}</div></div>`;
  if (!snap || typeof snap !== "object") {
    return failed ? row("failed", runtimeRowHTML(null)) : row("loading", `<span class="agc-rt__state" role="status">${esc(tr("agmRtChecking"))}</span>`);
  }
  const state = typeof snap.state === "string" && Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown";
  return row(state, runtimeRowHTML(snap));
}

/**
 * Частини розділу «Режим агента» згори вниз; кожна — функція `(v) => HTML` над видом сторінки налаштувань. Перша — рядок середовища (воно одне на машину). Частини для простору
 * («Хуки», «Скіли», спека A3a) дописує план A5 НИЖЧЕ: нова частина — новий елемент цього списку, рядок середовища не міняється.
 */
export const AGENT_SECTION_PARTS = [(v) => settingsAgentHTML(v.runtime, { failed: v.runtimeFailed === true })];
export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) => part(v || {})).join("");
```

**Edit 9: `app/connections-view.js`.**

Find (exactly once):

```js
import { navItems, readSec, trustWaitingOf } from "./settings-model.js";
```

Replace with:

```js
import { navItems, readSec, trustWaitingOf } from "./settings-model.js";
import { agentSectionHTML } from "./agent-views.js";
```

**Edit 10: `app/connections-view.js`.**

Find (exactly once):

```js
  if (sec === "app") return wrap(generalBodyHTML(v.general));
```

Replace with:

```js
  if (sec === "app") return wrap(generalBodyHTML(v.general));
  if (sec === "agent") return wrap(agentSectionHTML(v));
```

**Edit 11: `app/styles.css`.** The card sits in the row of Settings without its own panel chrome.

Find (exactly once):

```css
.up .up-st{margin:0;font-size:13px;color:var(--mid)}
```

Replace with:

```css
.up .up-st{margin:0;font-size:13px;color:var(--mid)}
.set-row>.agc-rt{flex:1;margin:0;padding:0;border:0;background:none}
```

(The `.up .cv-ask-row` rule of Task 4 goes right after it: two separate edits of one file are fine.)

Now the glue in `app.js` for Settings: the holder, the load on entry, the section switch, the click, the view model and the functions. Nothing of plan A3 is rewritten: the imports of A3 (`LOGIN_CMD` from `agent-views.js`, `agmClient`) are used as they are.

**Edit 11b: `app/agent-mode.css`.** The quiet version warning under the runtime card (DS tokens only: the literal ratchet and the `agc-*` rule guard watch this file).

Find (exactly once):

```css
.agc-rt__why{flex-basis:100%;color:var(--ds-fg-3);font-size:var(--ds-fs-2);overflow-wrap:anywhere}
```

Replace with:

```css
.agc-rt__why{flex-basis:100%;color:var(--ds-fg-3);font-size:var(--ds-fs-2);overflow-wrap:anywhere}
.agc-rt__warn{flex-basis:100%;margin:0;color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
```

**Edit 12: `app/app.js`.**

Find (exactly once):

```js
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
```

Replace with:

```js
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
/* Середовище агента на рівні МАШИНИ: «Режим агента» в налаштуваннях відкривається на «Домі», де контролера задачі (`agm`) нема. `data` — `GET /api/agent/runtime` (`null` — ще не читали),
   `failed` — перше читання не вдалось, `seq` упорядковує відповіді (спізніла не затирає свіжу). Оголошено ТУТ, бо `connView` читає його з першого `paintHome`. `agmUiStale` — токен UI застарів
   (канвас перезапущено): тост «Оновити сторінку» один, його показує `onStale` клієнта, а опити машини далі мовчать. */
const agmRt = { data: null, failed: false, seq: 0 };
let agmUiStale = false;
const agmUiDead = (e) => { if (e?.code === 'ui-token') { agmUiStale = true; return true; } return false; };
```

**Edit 13: `app/app.js`.**

Find (exactly once):

```js
  loadAgents();
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
```

Replace with:

```js
  loadAgents();
  /* «Режим агента»: середовище перечитується свіжо (запуск `claude`) лише коли показано саме цей розділ: вхід із памʼятним розділом тут, перемикання на нього — у `csec`; інші виклики `loadConn` (повтор, перевірка модуля, інший простір) `claude` не запускають. */
  if (connSec === 'agent') agmRtLoad(true);
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
```

**Edit 14: `app/app.js`.**

Find (exactly once):

```js
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'upd') pollUpdate(); } break;
```

Replace with:

```js
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'agent') agmRtLoad(true); if (connSec === 'upd') pollUpdate(); } break;
```

**Edit 15: `app/app.js`.** The card's buttons (`data-agm-act`, the same as in the panel) are clicked on the home screen, so the delegated click handles them BEFORE the `data-th` buttons.

Find (exactly once):

```js
    const b = ev.target.closest('[data-th]');
    if (!b) return;
    const v = b.dataset.v;
    /* Пункт меню: спершу меню геть, потім дія. «⋯» — тогл (меню тієї ж картки закривається). */
```

Replace with:

```js
    /* «Режим агента» (A4): кнопки картки середовища, ті самі `data-agm-act`, що в панелі: «Скопіювати команду» й «Перевірити знову». */
    const rt = ev.target.closest('[data-agm-act]');
    if (rt && connOpen()) { agmRtAction(rt.dataset.agmAct); return; }
    const b = ev.target.closest('[data-th]');
    if (!b) return;
    const v = b.dataset.v;
    /* Пункт меню: спершу меню геть, потім дія. «⋯» — тогл (меню тієї ж картки закривається). */
```

**Edit 16: `app/app.js`.**

Find (exactly once):

```js
agents: agentsSt.data, agentsBusy: agentsSt.busy,
  general:
```

Replace with:

```js
agents: agentsSt.data, agentsBusy: agentsSt.busy, runtime: agmRt.data, runtimeFailed: agmRt.failed,
  general:
```

**Edit 17: `app/app.js`.**

Find (exactly once):

```js
/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`;
```

Replace with:

```js
/** Що в знімку середовища видно в картці: стан, причина, вхід, версія (встановлена й перевірена), попередження про версію, зайнятість і шов (решта — `idleUpdate`, шлях — перемальовки не потребує). */
const rtSig = (d) => JSON.stringify(d ? [d.state, d.reason, d.auth?.state, d.claude?.version, d.claude?.tested, d.warning, d.busy, d.seam] : null);
/**
 * Одне читання середовища (`fresh` — без кешу сервера). Відповіді впорядковує `seq`: спізніла відповідь старішого запиту не затирає свіжішу. Перемальовка — лише коли картка справді змінилась. Збій без жодного
 * знімка — картка «невідомо» з «Перевірити знову»; збій при вже наявному знімку лишає його. `ui-token` — тост уже показано, тут мовчимо, але рядок НЕ лишається на «Перевіряю…»: токен мертвий, читання не повернеться, тож без знімка
 * картка «невідомо» (і порядок відповідей тут не важить: мертвий токен — завжди кінець).
 */
async function agmRtRead(fresh) {
  const seq = ++agmRt.seq;
  let next;
  try { next = await agmClient.machineGet(fresh ? 'runtime?fresh=1' : 'runtime'); } catch (e) {
    if (!agmUiDead(e) && seq !== agmRt.seq) return;
    if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repaintSettingsSec('agent'); }
    return;
  }
  if (seq !== agmRt.seq) return;
  const changed = agmRt.failed || rtSig(next) !== rtSig(agmRt.data);
  agmRt.data = next; agmRt.failed = false;
  if (changed) repaintSettingsSec('agent');
}
async function agmRtLoad(fresh) {
  if (agmRt.failed) { agmRt.failed = false; repaintSettingsSec('agent'); }   // «Перевірити знову»: знову рядок «Перевіряю…»
  await agmRtRead(fresh);
}
/** Кнопки картки в налаштуваннях (`data-agm-act`): «Скопіювати команду» входу (той самий `frCopy`, що в панелі) і «Перевірити знову». */
async function agmRtAction(act) {
  if (act === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }
  if (act === 'rt-recheck') await agmRtLoad(true);
}

/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`;
```

- [ ] **Step 2: Run them and watch them fail**

Run: `iso node --test tests/agent-settings.test.mjs tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs`

Expected: FAIL (`settingsAgentHTML` is not exported; the section `agent` is unknown; the pinned `csec` line and the new wiring test do not match yet).

- [ ] **Step 3: Implement**

Apply the edits above (7 to 17), in that order.

- [ ] **Step 4: Run them and watch them pass**

Run: `iso node --check app/app.js && iso node --test tests/agent-settings.test.mjs tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-views.test.mjs tests/i18n*.test.mjs`

Expected: no syntax error; all tests pass (the panel's runtime card is untouched: this task appended to `agent-views.js`).

- [ ] **Step: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
iso python3 -B "$MUT/mutate.py" settings-section-missing settings-nav-item-missing settings-nav-item-wrong-group settings-view-section-empty views-settings-row-not-card views-settings-state-from-prototype views-settings-loading-blank
iso python3 -B "$MUT/mutate.py" views-settings-failed-no-retry views-section-parts-not-listed views-settings-defaults-added views-settings-no-prefix-state wiring-settings-click-not-wired wiring-settings-csec-no-load wiring-settings-own-clipboard wiring-settings-dead-token-spins views-settings-warning-missing views-settings-warning-unescaped views-settings-warning-any-state views-settings-warning-any-value wiring-settings-probe-any-section settings-rtsig-ignores-warning
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line. A line `SURVIVED` means a missing test: add the test, never weaken the mutation. (The glue rows of this task, `app-settings-*`, run in Task 6 with the live suite.)

- [ ] **Step: Commit**

```bash
git add -- app/settings-model.js app/agent-views.js app/connections-view.js app/app.js app/styles.css app/agent-mode.css tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/live/settings-nav.test.mjs tests/agent-settings.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): «Режим агента» section in the space group of Settings from the runtime card of the panel" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/settings-model.js app/agent-views.js app/connections-view.js app/app.js app/styles.css app/agent-mode.css tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/live/settings-nav.test.mjs tests/agent-settings.test.mjs
```

## Task 3: Background ask toast, Dock badge and queue texts that came back (pure parts)

**Why.** The source is the machine-level `GET /api/agent/asks` of A2: `{asks: [{space, task, chat, request, type, title}]}`, `type` being `permission` or `ask` (`title` is the text of the request and never goes into a toast). It is built by the hub from the same events that fill each chat's `pending` list, so a task that is not open needs no read of its own chats (that route is task-scoped and the machine has no list of the tasks that hold a live chat); when the designer opens the task, plan A3's controller seeds the card from the chats row (`seedPending`), and a live test compares the toast's request with the `data-request` of that card. `askToasts(asks, current, seen)` decides which questions deserve a toast: not the current task's while its card is in front of the designer (`current` is `null` when the card is not visible: the panel is closed, on «Зовні» or on another screen; then nothing is excluded), each ask once (an ask that disappears is forgotten), keyed by space/task/request because task ids repeat across spaces, tolerant of garbage. `askToastPlan` turns the fresh asks of one poll into ONE toast (the shell shows one toast at a time, so several fresh asks are aggregated, never dropped): a single ask names its task (the title, never a raw id; a title that is not known gives the neutral text), several asks give «Агенти чекають у N задачах»; the action «Відкрити» goes only to a task of the CURRENT space. The runner's `waiting` beat already lights the tab dot (F11), so only the toast and the badge are added. `badgeFor(view, asks)` is the ONE function behind the Dock badge (spec A8a): the number of waiting asks wins; with no ask the open task's beat decides as before (carry-over 7). `stashBack`/`takeBack` keep the queue texts that `update-stop` returns (`back: [{space, task, text}]`) in `localStorage` keyed like the controller (`space|task`), hand each task its own text once and never lose it to another space; `agm.prefill(text)` puts it into the composer before whatever is typed.

**Files:** Modify `app/agent-chat-model.js`, `app/agent-mode.js`, `app/claude-status.js`, `tests/agent-mode.test.mjs`, `tests/claude-status.test.mjs`; Create `tests/agent-asks-back.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests**

Create `tests/agent-asks-back.test.mjs`:

```js
// Тост про запит у фонових задачах, число для бейджа й тексти черги, що повертаються після «Зупинити й оновити» (A4): чисті функції моделі чату.
import assert from "node:assert/strict";
import test from "node:test";
import { askToastPlan, askToasts, stashBack, takeBack } from "../app/agent-chat-model.js";

const A = (space, task, request, type = "permission") => ({ space, task, request, type, chat: "c", title: "T" });

test("тост: запити не з поточної задачі, кожен один раз; запит, що зник, забувається", () => {
  const cur = { space: "s", task: "t1" };
  const r1 = askToasts([A("s", "t1", "r0"), A("s", "t2", "r1")], cur, new Set());
  assert.deepEqual(r1.fresh.map((x) => x.key), ["s/t2/r1"], "запит поточної задачі тосту не дає");
  const r2 = askToasts([A("s", "t2", "r1")], cur, r1.seen);
  assert.deepEqual(r2.fresh, [], "той самий запит удруге тосту не дає");
  const r3 = askToasts([], cur, r2.seen);
  assert.equal(r3.seen.size, 0, "запит зник — ключ забуто");
  const r4 = askToasts([A("s", "t2", "r1")], cur, r3.seen);
  assert.equal(r4.fresh.length, 1, "той самий ключ після зникнення — знову новий");
});

test("тост: без поточної задачі (екран «Задачі», «Огляд», «Флоу») не виключається нічого", () => {
  const r = askToasts([A("s", "t1", "r0"), A("s", "t2", "r1")], null, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["s/t1/r0", "s/t2/r1"]);
});

test("тост: картка видна лише для чату, який показує панель: запит ІНШОГО чату тієї ж задачі тост дає, запит показаного чату — ні", () => {
  const asks = [{ ...A("s", "t1", "r0"), chat: "shown" }, { ...A("s", "t1", "r1"), chat: "other" }];
  const r = askToasts(asks, { space: "s", task: "t1", chat: "shown" }, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["s/t1/r1"]);
  const none = askToasts(asks, { space: "s", task: "t1", chat: "" }, new Set());      // панель без чату: жодна картка не видна
  assert.equal(none.fresh.length, 2);
});

test("тост: однакові id задач у різних просторах — різні запити", () => {
  const r = askToasts([A("a", "t1", "r1"), A("b", "t1", "r1")], { space: "a", task: "t1" }, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["b/t1/r1"]);
});

test("тост: однакові id задач у двох ЧУЖИХ просторах — два запити, не один", () => {
  const r = askToasts([A("a", "t1", "r1"), A("b", "t1", "r1")], { space: "z", task: "t9" }, new Set());
  assert.deepEqual(r.fresh.map((x) => x.key), ["a/t1/r1", "b/t1/r1"]);
});

test("тост: сміття замість списку не падає", () => {
  assert.deepEqual(askToasts(null, null, new Set()).fresh, []);
  assert.deepEqual(askToasts([null, 3, "x"], { space: "s", task: "t" }, new Set()).fresh.length, 0);
});

test("текст тосту: один запит називає задачу, питання — «відповіді», невідома назва — нейтрально, кілька — одним рядком із числом", () => {
  const titleOf = (a) => ({ t2: "Головна", t3: "  " }[a.task] ?? "");
  const fresh = (...xs) => xs.map((a) => ({ key: "k", ...a }));
  assert.deepEqual(askToastPlan(fresh(A("s", "t2", "r")), { here: "s", titleOf }), { key: "agmAskPerm", arg: "Головна", go: "t2" });
  assert.deepEqual(askToastPlan(fresh(A("s", "t2", "r", "ask")), { here: "s", titleOf }), { key: "agmAskQuest", arg: "Головна", go: "t2" });
  assert.deepEqual(askToastPlan(fresh(A("s", "t3", "r")), { here: "s", titleOf }), { key: "agmAskAway", arg: undefined, go: "t3" }, "порожня назва — нейтральний текст, не id");
  assert.deepEqual(askToastPlan(fresh(A("s", "t9", "r")), { here: "s", titleOf }), { key: "agmAskAway", arg: undefined, go: "t9" });
  assert.deepEqual(askToastPlan(fresh(A("s", "t2", "r"), A("s", "t3", "r")), { here: "s", titleOf }), { key: "agmAskMany", arg: 2, go: "t2" });
  assert.equal(askToastPlan([], { here: "s", titleOf }), null);
  assert.equal(askToastPlan(null, { here: "s", titleOf }), null);
  assert.equal(askToastPlan([null, 3], { here: "s", titleOf }), null);
});

test("тост: «Відкрити» — лише в задачу ЦЬОГО простору; з кількох береться перша своя", () => {
  const titleOf = () => "Задача";
  assert.equal(askToastPlan([A("other", "t9", "r")], { here: "s", titleOf }).go, null, "чужий простір — без дії");
  assert.equal(askToastPlan([A("other", "t9", "r"), A("s", "t4", "r")], { here: "s", titleOf }).go, "t4");
  assert.equal(askToastPlan([A("other", "t9", "r"), A("other", "t8", "r")], { here: "s", titleOf }).go, null);
});

test("тексти черги: складаються по задачах, забираються лише своєю задачею (ключ `простір|задача`), порожні відкидаються", () => {
  let raw = stashBack(null, [{ space: "s", task: "t1", text: "перше" }, { space: "s", task: "t2", text: "інше" }, { space: "s", task: "t3", text: "  " }]);
  raw = stashBack(raw, [{ space: "s", task: "t1", text: "друге" }]);
  const a = takeBack(raw, "s|t1");
  assert.equal(a.text, "перше\nдруге");
  const b = takeBack(a.rest, "s|t2");
  assert.equal(b.text, "інше");
  assert.equal(b.rest, null, "нічого не лишилось — ключ зі сховища прибирається");
  assert.equal(takeBack(raw, "x|t1").text, "", "чужий простір із тим самим id задачі нічого не забирає");
  assert.equal(takeBack(raw, "s|t3").text, "");
});

test("тексти черги: дві задачі в сховищі, забрано одну — друга лишається", () => {
  const raw = stashBack(null, [{ space: "s", task: "t1", text: "а" }, { space: "s", task: "t2", text: "б" }]);
  const got = takeBack(raw, "s|t2");
  assert.equal(got.text, "б");
  assert.deepEqual(JSON.parse(got.rest).map((x) => x.task), ["t1"]);
});

test("тексти черги: зіпсований вміст сховища не валить", () => {
  assert.equal(takeBack("{not json", "s|t").text, "");
  assert.equal(takeBack("42", "s|t").text, "");
  assert.equal(JSON.parse(stashBack("{oops", [{ space: "s", task: "t", text: "x" }]))[0].text, "x");
});
```

**Append: `tests/agent-mode.test.mjs`.** The controller test.

```js
test("prefill: текст, що повернувся з черги, лягає в поле ПЕРЕД набраним; порожній нічого не міняє; поле перемальовується", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  c.prefill("   ");
  assert.equal(c.state.text, "");
  c.prefill("з черги");
  assert.equal(c.state.text, "з черги");
  assert.equal(parts.at(-1), "composer");
  assert.ok(c.composerHTML().includes("з черги"), "поле малюється зі стану контролера: перемальовка, яку оболонка відклала через відкрите меню композера (A3, раунд 6), доставить текст, коли меню закриється");
  c.setText("моє");
  c.prefill("ще");
  assert.equal(c.state.text, "ще\nмоє");
});
```

**Append: `tests/claude-status.test.mjs`.** The badge.

```js
test("badgeFor: запити агента, що чекають, дають ЧИСЛО й мають перевагу над ударом відкритої задачі; без запитів — як було", () => {
  assert.equal(badgeFor({ state: "working" }, 2), 2);
  assert.equal(badgeFor({ state: "done" }, 3), 3);
  assert.equal(badgeFor(null, 1), 1);
  assert.equal(badgeFor({ state: "waiting" }, 0), "one", "нуль запитів — бейдж за ударом");
  assert.equal(badgeFor({ state: "working" }), "dot");
  for (const junk of [undefined, null, NaN, -1, 1.5, "3", {}]) assert.equal(badgeFor({ state: "done" }, junk), "none", `сміття ${String(junk)} запитом не вважається`);
});

test("applyBadge: число — setAppBadge(n); невалідне число й невідомий вид знімають бейдж", () => {
  const n = fakeNav();
  applyBadge(n, 3);
  applyBadge(n, 1);
  applyBadge(n, 0);
  applyBadge(n, 2.5);
  assert.deepEqual(n.calls, [["set", 3], ["set", 1], ["clear"], ["clear"]]);
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `iso node --test tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/claude-status.test.mjs`

Expected: FAIL (`askToasts`/`askToastPlan` are not exported; `prefill` is not a function; `badgeFor` ignores the second argument).

- [ ] **Step 3: Implement**

**Append: `app/agent-chat-model.js`.**

```js
/**
 * Тост про запити у ФОНОВИХ задачах: `{fresh, seen}`. `fresh` — запити не з поточної задачі, яких ще не показували (`seen` — ключі минулого виклику; `current` `null` — нічого не виключається);
 * `seen` — ключі, що лишились у списку (запит, що зник, забувається). Ключ — простір/задача/запит: ідентифікатори задач повторюються між просторами.
 */
export function askToasts(asks, current, seen) {
  const cur = current ? `${current.space}/${current.task}` : null;
  const now = new Set();
  const fresh = [];
  for (const a of arr(asks)) {
    if (!a || typeof a !== "object") continue;
    if (`${a.space}/${a.task}` === cur && (current.chat == null || a.chat === current.chat)) continue;   // картка видна лише для чату, який показує панель: запит іншого чату тієї ж задачі тосту потребує
    const key = `${a.space}/${a.task}/${a.request}`;
    now.add(key);
    if (!seen.has(key)) fresh.push({ key, space: a.space, task: a.task, request: a.request, type: a.type });
  }
  return { fresh, seen: now };
}

/**
 * ОДИН тост на опит: `{key, arg, go}` або `null`, коли свіжих нема. `key` — ключ словника (`agmAskPerm`/`agmAskQuest` з назвою задачі, `agmAskAway`, коли назви нема — сирий id не показуємо,
 * `agmAskMany` з числом, коли свіжих кілька: тост у оболонці один, тож кілька запитів не губляться, а складаються). `go` — задача для «Відкрити»: лише з ЦЬОГО простору (`here`), перша така.
 */
export function askToastPlan(fresh, { here = "", titleOf = () => "" } = {}) {
  const list = arr(fresh).filter((a) => a && typeof a === "object");
  if (!list.length) return null;
  const near = list.find((a) => a.space === here) || null;
  const go = near ? near.task : null;
  if (list.length > 1) return { key: "agmAskMany", arg: list.length, go };
  const title = String(titleOf(list[0]) || "").trim();
  if (!title) return { key: "agmAskAway", arg: undefined, go };
  return { key: list[0].type === "ask" ? "agmAskQuest" : "agmAskPerm", arg: title, go };
}

/** Ключ сховища для текстів черги, що не пішли (`update-stop` → `back`): сторінка після оновлення перезавантажується, тож змінна в памʼяті тексти б втратила. */
export const BACK_KEY = "deai.agentBack";

const readBack = (raw) => {
  let list = [];
  try { list = JSON.parse(raw || "[]"); } catch { list = []; }
  return Array.isArray(list) ? list : [];
};
const backKey = (x) => `${x.space}|${x.task}`;

/** Дописати `back` (`[{space, task, text}]`) до збереженого; той самий простір і задача — тексти йдуть підряд. Повертає рядок для сховища. */
export function stashBack(raw, back) {
  const list = readBack(raw);
  for (const b of arr(back)) {
    if (!b || typeof b.text !== "string" || !b.text.trim()) continue;
    const at = list.find((x) => x && backKey(x) === backKey(b));
    if (at) at.text = `${at.text}\n${b.text}`;
    else list.push({ space: String(b.space || ""), task: String(b.task || ""), text: b.text });
  }
  return JSON.stringify(list);
}

/** Забрати текст ЦІЄЇ задачі зі збереженого (`key` — ключ контролера `простір|задача`): `{text, rest}` (`rest` — рядок для сховища без неї, `null` — нічого не лишилось). */
export function takeBack(raw, key) {
  const list = readBack(raw);
  const mine = list.filter((x) => x && backKey(x) === key);
  const rest = list.filter((x) => !(x && backKey(x) === key));
  return { text: mine.map((x) => x.text).join("\n"), rest: rest.length ? JSON.stringify(rest) : null };
}
```

**Edit 20: `app/agent-mode.js`.**

Find (exactly once):

```js
    setText(v) { st.text = String(v || ""); },
```

Replace with:

```js
    setText(v) { st.text = String(v || ""); },
    /** Текст, що повернувся з зупиненої черги («Зупинити й оновити»): лягає в поле ПЕРЕД тим, що вже набрано. */
    prefill(text) {
      const s = String(text || "");
      if (!s.trim()) return;
      st.text = st.text.trim() ? `${s}\n${st.text}` : s;
      changed(["composer"]);
    },
```

**Edit 21: `app/claude-status.js`.** The badge is decided in ONE place.

Find (exactly once):

```js
export function badgeFor(view) {
  const st = view && view.state;
```

Replace with:

```js
export function badgeFor(view, asks = 0) {
  if (Number.isInteger(asks) && asks > 0) return asks;           // запити агента режиму «Тут» чекають дизайнера: бейдж рахує їх (число), що б не казав удар відкритої задачі
  const st = view && view.state;
```

**Edit 22: `app/claude-status.js`.**

Find (exactly once):

```js
    if (kind === "dot") p = nav.setAppBadge();
```

Replace with:

```js
    if (Number.isInteger(kind) && kind > 0) p = nav.setAppBadge(kind);
    else if (kind === "dot") p = nav.setAppBadge();
```

- [ ] **Step 4: Run them and watch them pass**

Run: `iso node --test tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/agent-chat-model.test.mjs tests/claude-status.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
iso python3 -B "$MUT/mutate.py" model-ask-toast-includes-current model-ask-toast-chat-ignored model-ask-toast-repeats model-ask-toast-key-ignores-space model-ask-toast-garbage-crashes model-ask-toast-excludes-without-current model-toast-title-raw-id model-toast-many-not-aggregated model-toast-question-as-permission model-toast-go-other-space model-back-not-removed-after-take model-back-other-space-taken model-back-empty-kept model-back-not-joined mode-prefill-after-typed mode-prefill-no-repaint status-badge-asks-ignored status-badge-asks-lose-to-beat status-badge-asks-not-integer status-badge-number-not-applied
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line.

- [ ] **Step: Commit**

```bash
git add -- app/agent-chat-model.js app/agent-mode.js app/claude-status.js tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/claude-status.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): background ask toast plan, one Dock badge function and returned queue texts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent-mode.js app/claude-status.js tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/claude-status.test.mjs
```

## Task 4: Update blocked by agents (model, view, layout)

**Why (F14, round-2 1, 12, 13).** The updater reports only `busy` when the sensor (`_update_busy`) says agents work; it cannot say why. The dialog therefore asks the LIGHT read `GET /api/agent/runtime?busy=1` (A2: `{ok, busy, tasks, idleUpdate}`, no probe of `claude` or of the login, so the dialog never waits for a cold check) and maps `busy` to its own code `agents` (`effectiveBlocked`), a code of the DIALOG, deliberately not in `KNOWN_CODES`, which mirrors the server contract. For `agents` the dialog shows «Агенти працюють у N задачах» and replaces the dead «Оновити» by two actions on their own row that wraps: the safe «Оновити, коли закінчать» first (it is also the form's default submit), then «Зупинити й оновити» in the existing destructive style `cv-ask-danger`. While an update applies, the hub refuses sends with `409 updating` (plan A3 shows its sentence in the composer); nothing in this dialog offers a send.

`idleStep` is the poll step after either action. It reads what the SERVER says about the outcome (`idleUpdate` of A2) and the boot id of the process, and knows every state the UI can see:

| `idleUpdate` | What the UI does |
|---|---|
| `none`, `waiting` | wait (agents still work, or the apply has not started yet) |
| `applying` | wait; the dialog status says «Оновлюю…» |
| `restarting` | wait; the dialog status and the background toast say `upIdleRestarting` (a human sentence); a new boot then means `reload` |
| `manual-restart` | `manual`: the sentence `upRestartManual` («Перезапустіть Deai Canvas вручну…»). A2 answers `update-when-idle` with `{ok, waiting: false}` and nothing else in this state, so the dialog and the watcher MUST show it themselves; the two actions are hidden afterwards |
| `failed` + `restart-failed` | `manual` too: the update is on disk, the restart did not happen (the same sentence) |
| `failed` + a known updater code (`dirty`, `busy`, `diverged`, …) | `refused` with the sentence of that code (`upCode_*`; `dirty` and `diverged` carry their command) |
| `failed` + any other code (`no-git`, a code of a later release, nothing) | `refused` with the ONE generic sentence `upIdleFailed`; the raw code is never shown (`idleFailHelp`) |

A new `boot` means the new process is up (`reload`), but only when the dialog KNOWS the boot it started from (`prevBoot` is a non-empty string): without it neither `reload` nor the `restart_failed` branch fires (review K1; the same guard `bootBefore` gives `restartStep`). The deadline means `give-up`, otherwise `wait`. A past-`waiting` state has no action left: the pure `idleBlocksActions(idle)` is true for `applying`, `restarting`, `manual-restart` and `failed` + `restart-failed`, false for the rest (review K2); Task 5 reads it when the dialog opens, so a second «Зупинити й оновити» is never offered for an update that cannot move on. The SERVER does the same for a request that still arrives: `update-stop` stops the turns only while the update is `waiting` (Edit 30b). The apply itself is done by the SERVER; A2's pre-check means a refusal answers `409 {code}` WITHOUT stopping anything, and the dialog shows the same sentences for it.

**Files:** Modify `app/update-model.js`, `app/update-view.js`, `app/styles.css`, `app/serve.py`, `tests/test_agent_http.py`; Create `tests/agent-update-busy.test.mjs` (the app.js wiring tests are appended in Task 5).

**Dedicated reviewer:** yes — the stop-and-update path stops working agents.

- [ ] **Step 1: Write the failing test**

Create `tests/agent-update-busy.test.mjs`:

```js
// Оновлення, що стоїть на працюючих агентах (A4): код діалогу `agents`, дві дії замість глухої «Оновити», крок опиту після відкладеного оновлення, розкладка кнопок.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DICT, setLang, t } from "../app/i18n.js";
import { AGENTS_CODE, IDLE_WAIT_MS, KNOWN_CODES, RESTART_DEADLINE_MS, agentTasks, agentsBusy, blockedHelp, effectiveBlocked, idleBlocksActions, idleFailHelp, idlePhase, idleStep } from "../app/update-model.js";
import { updateDialogHTML } from "../app/update-view.js";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const appJs = readFileSync(path.join(APP, "app.js"), "utf8");
const css = readFileSync(path.join(APP, "styles.css"), "utf8");
test.beforeEach(() => setLang("uk"));

test("`busy` від сервера стає кодом `agents` лише коли працюють агенти; інші коди й інше `busy` — як є", () => {
  assert.equal(effectiveBlocked("busy", true), AGENTS_CODE);
  assert.equal(effectiveBlocked("busy", false), "busy");
  assert.equal(effectiveBlocked("dirty", true), "dirty", "інша причина не підміняється");
  assert.equal(effectiveBlocked(null, true), null);
  assert.ok(!KNOWN_CODES.includes(AGENTS_CODE), "це код діалогу, не контракту сервера");
});

test("легке читання `runtime?busy=1` (`{busy, tasks, idleUpdate}`): агенти працюють, лише коли `busy` > 0; задач — не менше однієї", () => {
  assert.equal(agentsBusy({ ok: true, busy: 2, tasks: [{}, {}] }), true);
  for (const x of [{ busy: 0 }, { busy: "2" }, { busy: -1 }, null, undefined, {}, "busy"]) assert.equal(agentsBusy(x), false, JSON.stringify(x));
  assert.equal(agentTasks({ busy: 3, tasks: [{ space: "s", task: "a" }, { space: "s", task: "b" }] }), 2);
  assert.equal(agentTasks({ busy: 1, tasks: [] }), 1, "хід є, а список порожній — одна задача, не нуль");
  assert.equal(agentTasks(null), 1);
  assert.equal(agentTasks({ busy: 1, tasks: "x" }), 1);
});

test("довідка до `agents`: свій ключ у обох словниках, без команди", () => {
  const h = blockedHelp(AGENTS_CODE, "0.2.0");
  assert.deepEqual([h.key, h.command], ["upAgents_why", undefined]);
  for (const lang of ["uk", "en"]) for (const k of ["upAgents_why", "upAgents_idle", "upAgents_stop", "upAgents_waiting", "upIdleLate", "upIdleRestarting", "upIdleFailed", "agmAskPerm", "agmAskQuest", "agmAskAway", "agmAskMany", "agmAskGo"]) assert.ok(DICT[lang][k] !== undefined, `${lang}.${k}`);
});

test("текст «Агенти працюють у N задачах» — за правилами числівника", () => {
  assert.equal(t("upAgents_why", 1), "Агенти працюють у 1 задачі");
  assert.equal(t("upAgents_why", 2), "Агенти працюють у 2 задачах");
  assert.equal(t("upAgents_why", 5), "Агенти працюють у 5 задачах");
  assert.equal(t("upAgents_why", 21), "Агенти працюють у 21 задачі");
  assert.equal(t("agmAskMany", 3), "Агенти чекають у 3 задачах");
  setLang("en");
  assert.equal(t("upAgents_why", 1), "Agents are working in 1 task");
  assert.equal(t("upAgents_why", 4), "Agents are working in 4 tasks");
});

const dlg = (o = {}) => updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked: AGENTS_CODE, agentTasks: 3, ...o });

test("діалог при `agents`: число задач, безпечна дія ПЕРШОЮ, руйнівна — у стилі небезпеки, глуха «Оновити» схована", () => {
  const h = dlg();
  assert.ok(h.includes("Агенти працюють у 3 задачах"));
  const idle = h.indexOf('data-up-act="idle"');
  const stop = h.indexOf('data-up-act="stop"');
  assert.ok(idle > 0 && stop > idle, "«Оновити, коли закінчать» стоїть перед «Зупинити й оновити»");
  assert.match(h, /<button type="submit" data-up-act="idle">Оновити, коли закінчать</);
  assert.match(h, /<button type="submit" class="cv-ask-danger" data-up-act="stop">Зупинити й оновити</);
  assert.ok(idle < h.indexOf('data-a="ok"'), "перша кнопка відправки форми (її бере Enter) — безпечна");
  assert.match(h, /data-a="ok"[^>]*hidden/, "«Оновити» не показується: замість неї дві дії");
  assert.match(h, /data-a="ok"[^>]*disabled/);
  assert.ok(/<div class="cv-ask-row"><button type="submit" data-up-act="idle">/.test(h), "дві дії — на власному рядку, безпечна перша");
});

test("діалог: без числа задач читається «в 1 задачі»; при звичайному `busy`, без блоку й при `dirty` дій нема", () => {
  assert.ok(dlg({ agentTasks: undefined }).includes("Агенти працюють у 1 задачі"));
  for (const blocked of ["busy", null, "dirty"]) assert.doesNotMatch(updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked }), /data-up-act/, String(blocked));
  assert.doesNotMatch(dlg({ restartFailed: true }), /data-up-act/, "після невдалого перезапуску лишається лише порада");
  assert.doesNotMatch(dlg({ applying: true }), /data-up-act/, "поки оновлюється, дій нема");
});

test("розкладка: рядок кнопок діалогу оновлення переноситься, а не вилазить за картку", () => {
  assert.match(css, /\.up \.cv-ask-row\{flex-wrap:wrap\}/);
  assert.match(css, /\.cv-ask button\.cv-ask-danger\{background:var\(--bad\)/, "стиль небезпеки, який бере «Зупинити й оновити», існує");
});

test("крок після оновлення: новий boot — перезавантаження; відмова сервера — з кодом; ручний перезапуск; дедлайн; інакше чекаємо", () => {
  const ctx = (now, limit) => ({ prevBoot: "a", startedAt: 0, now, ...(limit ? { limit } : {}) });
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "b" }, null), { step: "reload" });
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "waiting", code: null }), { step: "wait" }, "той самий процес, оновлення чекає");
  assert.deepEqual(idleStep(ctx(1000), { ok: false }, null), { step: "wait" }, "сервер лежить: рестарт іде");
  assert.deepEqual(idleStep(ctx(1000), null, undefined), { step: "wait" });
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "failed", code: "dirty" }), { step: "refused", code: "dirty" }, "відмову бачимо одразу, не через 30 хв");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "failed", code: null }), { step: "refused", code: "error" }, "код невідомий — `error`");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "manual-restart", code: null }), { step: "manual" }, "Windows: оновлення на диску, перезапуск вручну");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state: "failed", code: "restart-failed" }), { step: "manual" }, "перезапуск не вдався: оновлення на диску, той самий текст «перезапустіть вручну», а не код відмови");
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a", restart_failed: true }, { state: "restarting", code: null }), { step: "manual" }, "execv не вдався в тому ж процесі");
  for (const state of ["none", "applying", "restarting"]) assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state, code: null }), { step: "wait" }, state);
  assert.deepEqual(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "a" }, { state: "waiting" }), { step: "give-up" });
  assert.deepEqual(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "b" }, null), { step: "reload" }, "новий процес важливіший за дедлайн");
  assert.deepEqual(idleStep(ctx(RESTART_DEADLINE_MS + 1, RESTART_DEADLINE_MS), { ok: true, boot: "a" }, null), { step: "give-up" }, "у відкритому діалозі своя, коротка стеля");
  assert.deepEqual(idleStep(ctx(RESTART_DEADLINE_MS + 1), { ok: true, boot: "a" }, null), { step: "wait" }, "без `limit` — 30 хвилин");
});

test("фаза опиту: `applying` і `restarting` називаються, решта (`none`, `waiting`, сміття) — «чекаємо»", () => {
  assert.equal(idlePhase({ state: "applying", code: null }), "applying");
  assert.equal(idlePhase({ state: "restarting", code: null }), "restarting");
  for (const x of [{ state: "waiting" }, { state: "none" }, { state: "failed", code: "dirty" }, { state: "manual-restart" }, {}, null, undefined, "restarting", { state: 3 }]) assert.equal(idlePhase(x), "waiting", JSON.stringify(x));
});

test("відмова відкладеного оновлення: відомий код — свій текст (з командою для `dirty` і `diverged`), решта — ОДНЕ загальне речення без коду", () => {
  assert.deepEqual([idleFailHelp("dirty", "0.2.0").key, idleFailHelp("dirty", "0.2.0").command], ["upCode_dirty", "git stash"]);
  assert.equal(idleFailHelp("diverged", "0.2.0").command, "git merge v0.2.0");
  for (const code of KNOWN_CODES) assert.equal(idleFailHelp(code, "0.2.0").key, `upCode_${code.replace(/-/g, "_")}`, code);
  for (const code of ["no-git", "restart-failed", "brand-new-code", "", null, undefined, 7, "constructor", "__proto__"]) {
    const h = idleFailHelp(code, "0.2.0");
    assert.equal(h.key, "upIdleFailed", String(code));
    assert.equal(h.command, undefined);
  }
  for (const lang of ["uk", "en"]) { setLang(lang); assert.doesNotMatch(t("upIdleFailed"), /код|code/i, lang); }
});

test("діалог не пропонує відправку, поки оновлення чекає чи застосовується: жодної дії відправки, жодного «все одно», лише дві дії оновлення", () => {
  const h = dlg();
  assert.doesNotMatch(h, /data-agm-act|data-act="send"/);
  assert.doesNotMatch(h.replace(/<[^>]*>/g, " "), /відправ|надіслат|send anyway|\bsend\b|все одно/i, "ні кнопки, ні речення «відправити все одно»");
  assert.deepEqual([...h.matchAll(/data-up-act="(\w+)"/g)].map((m) => m[1]), ["idle", "stop"]);
  for (const lang of ["uk", "en"]) for (const k of ["upAgents_why", "upAgents_idle", "upAgents_stop", "upAgents_waiting", "upIdleLate", "upIdleRestarting", "upIdleFailed"]) {
    const text = typeof DICT[lang][k] === "function" ? DICT[lang][k](2) : DICT[lang][k];
    assert.doesNotMatch(text, /відправ|надіслат|send anyway|\bsend\b/i, `${lang}.${k}`);
  }
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `iso node --test tests/agent-update-busy.test.mjs`

Expected: FAIL (`AGENTS_CODE` is not exported).

- [ ] **Step 3: Implement**

**Edit 23: `app/update-model.js`.**

Find (exactly once):

```js
/** Ключ словника для коду відмови. Невідомий код
```

Replace with:

```js
/**
 * Оновлення стоїть, бо працюють агенти режиму «Тут». Сервер каже лише `busy` (датчик знає причину, оновлювач — ні), тому діалог питає легке `GET /api/agent/runtime?busy=1`
 * (`{busy, tasks, idleUpdate}`: без проби `claude` і входу) і підміняє код сам. Це код ДІАЛОГУ, не контракту сервера: у `KNOWN_CODES` його нема.
 */
export const AGENTS_CODE = "agents";
export const effectiveBlocked = (blocked, agentsAreBusy) => (blocked === "busy" && agentsAreBusy === true ? AGENTS_CODE : blocked);
/** Агенти працюють: у легкому читанні `busy` (ходи й черга) — додатне число. */
export const agentsBusy = (light) => !!light && Number.isInteger(light.busy) && light.busy > 0;
/** У скількох задачах працюють агенти (для «Агенти працюють у N задачах»); не менше однієї: хід є, а список може бути порожнім. */
export const agentTasks = (light) => Math.max(1, Array.isArray(light && light.tasks) ? light.tasks.length : 0);

/** Скільки чекати, поки агенти закінчать, перш ніж облишити («Оновити, коли закінчать», діалог уже закрито): 30 хвилин. */
export const IDLE_WAIT_MS = 30 * 60 * 1000;
/**
 * Крок опиту після «Оновити, коли закінчать» чи «Зупинити й оновити». `ctx = {prevBoot, startedAt, now, limit?}` (`limit` — стеля очікування, типово 30 хв; у відкритому діалозі — `RESTART_DEADLINE_MS`);
 * `o` — що вийшло з `GET /api/update`: `{ok:false}` (сервер лежить: рестарт саме йде) або `{ok:true, boot, restart_failed}`; `idle` — `idleUpdate` з легкого `GET /api/agent/runtime?busy=1` (стан застосування,
 * який веде СЕРВЕР: `none|waiting|applying|restarting|manual-restart|failed` + `code`) чи `null`. → `{step}`:
 * `reload` (новий процес), `refused` (+ `code`: застосування відмовило), `manual` (оновлення на диску, перезапуск вручну: `manual-restart` і `failed` з кодом `restart-failed`), `give-up` (стеля), `wait`.
 * Стан `manual-restart` — єдина відповідь сервера на `update-when-idle` у цьому стані (`{ok, waiting:false}` без решти), тож «перезапустіть вручну» каже інтерфейс.
 */
export function idleStep(ctx, o, idle) {
  const resp = o && o.ok === true ? o : null;
  const known = typeof ctx.prevBoot === "string" && ctx.prevBoot !== "";      // без відомого boot «новий процес» не вгадуємо
  if (known && resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return { step: "reload" };
  if (known && resp && resp.boot === ctx.prevBoot && resp.restart_failed === true) return { step: "manual" };
  const st = idle && typeof idle === "object" ? idle.state : null;
  if (st === "failed") return idle.code === "restart-failed" ? { step: "manual" } : { step: "refused", code: typeof idle.code === "string" && idle.code ? idle.code : "error" };
  if (st === "manual-restart") return { step: "manual" };
  if (ctx.now - ctx.startedAt > (ctx.limit ?? IDLE_WAIT_MS)) return { step: "give-up" };
  return { step: "wait" };
}
/** Що зараз робить застосування за `idleUpdate`: `applying` («Оновлюю…»), `restarting` («канвас перезапускається») чи `waiting` (все інше: агенти ще працюють, застосування не почалось). */
export const idlePhase = (idle) => (idle && typeof idle === "object" && (idle.state === "applying" || idle.state === "restarting") ? idle.state : "waiting");
/** Оновлення вже пішло далі за «чекає» (застосовується, перезапуск, ручний перезапуск, перезапуск не вдався): діалог не пропонує жодної дії, повторне «Зупинити й оновити» нічого не дасть. */
export const idleBlocksActions = (idle) => !!idle && typeof idle === "object" && (idle.state === "applying" || idle.state === "restarting" || idle.state === "manual-restart" || (idle.state === "failed" && idle.code === "restart-failed"));
/**
 * Довідка до відмови ВІДКЛАДЕНОГО оновлення (`idleUpdate.code`, `409 {code}` маршрутів `update-when-idle` і `update-stop`): відомий код — своє речення (як `blockedHelp`, з командою для `dirty` і `diverged`),
 * решта (`no-git`, код наступного релізу, порожнє) — ОДНЕ загальне `upIdleFailed` БЕЗ коду: сирий код дизайнерові не показуємо. `{key, code?, command?}`.
 */
export const idleFailHelp = (code, latest) => (KNOWN_CODES.includes(code) ? blockedHelp(code, latest) : { key: "upIdleFailed" });

/** Ключ словника для коду відмови. Невідомий код
```

**Edit 24: `app/update-model.js`.**

Find (exactly once):

```js
  const out = { key: codeKey(c)
```

Replace with:

```js
  if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE };
  const out = { key: codeKey(c)
```

**Edit 25: `app/update-view.js`.**

Find (exactly once):

```js
import { blockedHelp, notesReasonClass, notesToBlocks } from "./update-model.js";
```

Replace with:

```js
import { AGENTS_CODE, blockedHelp, notesReasonClass, notesToBlocks } from "./update-model.js";
```

**Edit 26: `app/update-view.js`.**

Find (exactly once):

```js
  const off = !!(help || restart || x.applying);
```

Replace with:

```js
  /* Агенти режиму «Тут» ще працюють: «Оновити» глуха, замість неї дві дії на власному рядку (`data-up-act`; їх клікає `openUpdateDialog`). */
  const agents = !!help && help.code === AGENTS_CODE && !restart && !x.applying;
  const off = !!(help || restart || x.applying);
```

**Edit 27: `app/update-view.js`.** The count is read BEFORE `why` (a `const` is not readable before its declaration).

Find (exactly once):

```js
  const why = restart
    ? `<p class="up-why up-restart" id="up-why" role="alert">${ico("warn", 13)}<span>${esc(t("upRestartManual"))}</span></p>`
    : help
      ? `<p class="up-why" id="up-why" role="status">${ico("warn", 13)}<span>${esc(t(help.key, help.code))}</span></p>${cmd}`
      : "";
```

Replace with:

```js
  const agentN = Number.isInteger(x.agentTasks) && x.agentTasks > 0 ? x.agentTasks : 1;
  const why = restart
    ? `<p class="up-why up-restart" id="up-why" role="alert">${ico("warn", 13)}<span>${esc(t("upRestartManual"))}</span></p>`
    : help
      ? `<p class="up-why" id="up-why" role="status">${ico("warn", 13)}<span>${esc(t(help.key, help.code === AGENTS_CODE ? agentN : help.code))}</span></p>${cmd}`
      : "";
```

**Edit 28: `app/update-view.js`.** The safe action first (it is the form's default submit), the destructive one after it in the existing danger style; the row wraps.

Find (exactly once):

```js
    <div class="cv-ask-row">
      <button type="button" data-a="cancel" data-autofocus>
```

Replace with:

```js
    ${agents ? `<div class="cv-ask-row"><button type="submit" data-up-act="idle">${esc(t("upAgents_idle"))}</button><button type="submit" class="cv-ask-danger" data-up-act="stop">${esc(t("upAgents_stop"))}</button></div>` : ""}
    <div class="cv-ask-row">
      <button type="button" data-a="cancel" data-autofocus>
```

**Edit 29: `app/update-view.js`.**

Find (exactly once):

```js
      <button type="submit" data-a="ok"${off ? " disabled" : ""}${restart ? " hidden" : ""}
```

Replace with:

```js
      <button type="submit" data-a="ok"${off ? " disabled" : ""}${restart || agents ? " hidden" : ""}
```

**Edit 30: `app/styles.css`.**

Find (exactly once):

```css
.up .up-st{margin:0;font-size:13px;color:var(--mid)}
```

Replace with:

```css
.up .up-st{margin:0;font-size:13px;color:var(--mid)}
.up .cv-ask-row{flex-wrap:wrap}
```

**Edit 30b: `app/serve.py`.** (A2 server code, built here because the dialog's «Зупинити й оновити» is what calls it; decision S1 of the Task 3–4 review.) `update-stop` stops the turns only while the update is still `waiting`. After the update is applying, restarting or waiting for a manual restart, a second «Зупинити й оновити» would stop working agents for an update that cannot move on; the answer keeps its shape (`back: []`).

Find (exactly once):

```python
                back = hub.stop_all() if stop else []     # «чекати» можна змінити на «зупинити»: відкладений виклик піде, щойно ходів не стане
```

Replace with:

```python
                back = hub.stop_all() if stop and _IDLE_UPDATE['state'] == 'waiting' else []     # «чекати» можна змінити на «зупинити»: відкладений виклик піде, щойно ходів не стане; далі за «чекає» (застосовується, перезапуск, ручний перезапуск) агентів не чіпаємо
```

**Edit 30c: `tests/test_agent_http.py`.** Next to the existing update-stop test: in each state past `waiting` the POST does not call `stop_all` and the turn keeps running.

Find (exactly once):

```python
    def hold_apply(self, ups, outcome):
```

Replace with:

```python
    def test_stop_stops_agents_only_while_the_update_is_still_waiting(self):
        self.updater_mock()
        os.environ['DEAI_AGENT_CLAUDE_CMD'] = scenario('long_perm')
        self.call('POST', '/t/a/api/agent/send', {'text': 'go'})
        self.assertTrue(wait_for(lambda: serve._update_busy() == 'agents'))
        hub = serve._AGENT
        for state in ('applying', 'restarting', 'manual-restart'):          # оновлення вже пішло далі за «чекає»: «зупинити» агентів нічого б не дало
            serve._IDLE_UPDATE.update(state=state, code=None)
            with mock.patch.object(hub, 'stop_all', wraps=hub.stop_all) as stop_all:
                st, d = self.call('POST', '/api/agent/update-stop')
            self.assertEqual((st, d, stop_all.call_count), (200, {'ok': True, 'waiting': False, 'back': []}, 0), state)
            self.assertEqual(serve._update_busy(), 'agents', f'{state}: хід не зупинено')

    def hold_apply(self, ups, outcome):
```

- [ ] **Step 4: Run it and the existing update tests**

Run: `iso node --test tests/agent-update-busy.test.mjs tests/update-model.test.mjs tests/update-view.test.mjs tests/i18n*.test.mjs`

Expected: all tests pass (the server-contract guard `KNOWN_CODES` is unchanged).

Run: `iso python3 -B -m unittest tests.test_agent_http.UpdateDeferral 2>&1 | tail -3`. Expected: `OK` (the new test and the existing update-stop tests).

- [ ] **Step: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
iso python3 -B "$MUT/mutate.py" update-agents-code-always update-agents-help-missing update-agents-busy-any-number update-agent-tasks-zero update-idle-never-reloads update-idle-refused-ignored update-idle-refused-no-code update-idle-manual-ignored update-idle-restart-failed-ignored update-idle-restart-failed-code-refused update-idle-phase-not-named update-idle-phase-restarting-lost update-fail-help-raw-code update-fail-help-known-lost update-idle-no-deadline update-idle-limit-ignored update-view-agent-buttons-missing update-view-stop-first update-view-stop-not-danger update-view-ok-stays-visible update-view-agents-with-restart-failed update-view-agents-count-lost update-css-row-not-wrapping update-view-offers-send update-view-send-anyway-text update-stop-any-active-state update-idle-reload-without-boot update-idle-restart-failed-without-boot update-idle-blocks-nothing
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line.

- [ ] **Step: Commit**

```bash
git add -- app/update-model.js app/update-view.js app/styles.css app/serve.py tests/test_agent_http.py tests/agent-update-busy.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): the update dialog offers to wait for or stop working agents" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/update-model.js app/update-view.js app/styles.css app/serve.py tests/test_agent_http.py tests/agent-update-busy.test.mjs
```

## Task 5: `app.js` glue for the ask toast, the Dock badge, the update dialog and the returned texts

**Why.** Everything here has a pure rule from Tasks 3–4; the glue is thin:
- `pollAgentAsks` runs on the island's 5 s interval, once as soon as the space is known (`agmAsksFirstPoll`, right after the first `render()` of the page, when the task or the space is stored: a call at module start-up would always be a no-op, because `spacesResp` and `curTask` are still empty, and the Dock badge would lag by up to 5 s) and on `visibilitychange`, whenever the spaces layer is on (the ONE gate, the first line of the function, so every call site is covered: the layer is not known to be `off` (`spacesResp?.off`) and a space is known (`spaceNow()`: a page opened straight on a task has `spacesResp` still empty but the task carries its space, so `spacesResp` alone would silence every poll); the implicit space has no agent chat, `agmAllowed()` needs a space path, and A3 live test 28 forbids every `/api/agent/` request there), ALWAYS otherwise (also in a hidden window, and with one tab: a turn keeps running after its tab is closed, and an ask can sit in another space; `GET asks` is the hub's cheap machine-wide list, built from the same events that fill each chat's `pending` cards, so there is no guard to hide behind). It stores the asks total for the single badge function `paintBadge` (the Dock badge is looked at exactly when the window is hidden, see the ⛔ comment at `paintClaude`'s polls), and ONLY the toast part is gated by visibility. Out-of-order answers are dropped by a sequence number; the poll stops for good on `ui-token` (the one «Оновити сторінку» toast is A3's `onStale`, which never reloads by itself), and the same dead token zeroes the asks total and repaints the badge at once (`agmUiDead`: a poll that will never run again must not leave the last number in the Dock). It dedupes with `askToasts` and passes the open task as `current` ONLY while its card is in front of the designer (`agmCardVisible`: the panel is open on «Тут» of this task); with the panel closed, on «Зовні», on «Задачі», in «Огляд» or «Флоу» it passes `null`, so the designer gets the toast for the open task too. It takes the task title from the open tabs, the task list of the current space or the «Задачі» cards (never a raw id), ONLY for a task of the current space (`agmAskTitle` returns `''` first for any other space, so a tab or a list of another space whose task has the same id never lends its name), and shows ONE DS toast (`showToast(dsToastHost(), …)` like `pollAgentShow`, 10 minutes) with «Відкрити» (`BAR_ACTIONS.tab`) only for a task of the current space. The toast's request id is the id of the card that the panel of that task seeds from the chats row (`seedPending`); a live test compares the two.
- The update dialog asks the LIGHT `runtime?busy=1` whenever the answer is a bare `busy` or agent requests are allowed (`agmAllowed()`), and reads `idleUpdate` from it BEFORE it draws (review K2, T5 item 1): when `idleBlocksActions(idleUpdate)` the dialog offers no action at all, the same as `restartFailed`/`applying` (`manual-restart` and `failed` show `upRestartManual`, `applying` and `restarting` show «Оновлюю…»), and a submit of such a dialog never takes the old `update-apply` route (it returns the sentence). Otherwise it shows the two actions. The two buttons are submit buttons and `askForm` does not tell which one was pressed, so a click listener keeps the choice (`agentsAct`); `onSubmit` copies it and clears it BEFORE any `await` (review M-2), and a submit without a click (`requestSubmit()`, Enter) is «Оновити, коли закінчать», never «Зупинити». A click runs `agentsUpdate`: a fresh boot id first (no request without it), then the route. `409` means the update cannot apply and NOTHING was stopped (A2's pre-check): the dialog stays open with the human text of the code (`idleErrText`: a known code has its sentence, anything else the one generic sentence, never the raw code). A command that the sentence points at (`git stash`, `git merge v…`) is NEVER glued into the sentence: `idleErrCmd` gives it and `idleCmdShow` draws it as its own `.up-cmd` element under the error line (the same code-and-«Копіювати» element the reason block of the dialog uses); a background toast carries the sentence only, and the dialog opened again shows the reason with its command. Otherwise one watcher (`idleLoop`) follows the SERVER's word (`idleUpdate`, read from the same light answer) and the boot id: in the open dialog every second (60 s), in the background every 3 s (30 minutes). Outcomes: a new process (NO automatic reload anywhere, in the open dialog or in the background: drafts and the composer text live only in memory, so both paths end in the same «Оновити сторінку» toast as A3, `agmStale`; the dialog writes no status of its own for it, because it closes before one could be painted; review I-1), `refused` (the sentence of the code), `manual` (`manual-restart` and `restart-failed`: the sentence `upRestartManual`, the dialog hides its actions), the phase `restarting` (the sentence `upIdleRestarting` in the dialog status, once as a toast in the background), the 30-minute give-up (its own wording: the update is still waiting; there is no way to cancel `update-when-idle`, a restart can come hours later). For `stop` the returned texts go to the store and, at once, into the composer of the live controller; they stay in the store until the reload that the designer makes from the toast (the new controller takes them there) and are dropped from it as soon as it is clear the page stays. When the store cannot be written, the text of the open task (`agm.key`) goes straight into its field (`agm.prefill`); the texts of other tasks cannot be kept, which is acceptable (review M-1). Sending while the update applies is refused by the hub with `409 updating` and A3 says so in the composer; this dialog never offers a send.
- `agmEnsure` applies the stored text of the task being opened right after `init`, by the controller's own key.

**Files:** Modify `app/app.js`, `tests/agent-update-busy.test.mjs`.

**Dedicated reviewer:** yes — the dialog stops processes and the update outcome is shown from here.

- [ ] **Step 1: Write the failing wiring tests** (appended to the Task 4 file; source-text checks pin the call shapes, the behaviour is proven by the live suite of Task 6)

**Append: `tests/agent-update-busy.test.mjs`.**

```js
test("крок після оновлення: без відомого `prevBoot` («новий процес» не вгадується) перезавантаження й «перезапуск не вдався» не спрацьовують", () => {
  for (const prevBoot of [null, undefined, "", 5]) {
    const ctx = { prevBoot, startedAt: 0, now: 1000 };
    assert.deepEqual(idleStep(ctx, { ok: true, boot: "x" }, null), { step: "wait" }, `reload без boot: ${String(prevBoot)}`);
    assert.deepEqual(idleStep(ctx, { ok: true, boot: prevBoot, restart_failed: true }, null), { step: "wait" }, `restart_failed без boot: ${String(prevBoot)}`);
  }
  assert.deepEqual(idleStep({ prevBoot: "a", startedAt: 0, now: 1000 }, { ok: true, boot: "b" }, null), { step: "reload" });
  assert.deepEqual(idleStep({ prevBoot: "a", startedAt: 0, now: 1000 }, { ok: true, boot: "a", restart_failed: true }, null), { step: "manual" });
});

test("дії діалогу блокуються, коли оновлення пішло далі за «чекає»: `applying`, `restarting`, `manual-restart`, `failed` + `restart-failed`; решта — ні", () => {
  for (const x of [{ state: "applying" }, { state: "restarting" }, { state: "manual-restart" }, { state: "failed", code: "restart-failed" }]) assert.equal(idleBlocksActions(x), true, JSON.stringify(x));
  for (const x of [{ state: "none" }, { state: "waiting" }, { state: "failed", code: "dirty" }, { state: "failed" }, {}, null, undefined, "applying", { state: 3 }]) assert.equal(idleBlocksActions(x), false, JSON.stringify(x));
});

test("сервер не бреше про «рестарт загублено»: відмова й ручний перезапуск мають окремі кроки, а `app.js` їх розрізняє (діалог і наглядач)", () => {
  assert.match(appJs, /out\.step === 'refused'/);
  assert.match(appJs, /out\.step === 'manual'/);
  const dialog = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  const watcher = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  for (const [name, fn] of [["діалог", dialog], ["наглядач", watcher]]) {
    assert.match(fn, /out\.step === 'refused'/, name);
    assert.match(fn, /out\.step === 'manual'/, name);
  }
});

test("проводка в app.js: діалог питає ЛЕГКЕ `runtime?busy=1`, дві дії йдуть маршрутами оновлення, свіжий boot — перед запитом, 409 не мовчить і не друкує код", () => {
  assert.match(appJs, /info\.blocked === 'busy'[^\n]*machineGet\('runtime\?busy=1'\)/);
  assert.match(appJs, /return code \? idleErrText\(code, info\.latest\) : t\('upErrNoAnswer'\)/);
  assert.match(appJs, /machinePost\(kind === 'stop' \? 'update-stop' : 'update-when-idle', \{\}\)/);
  assert.match(appJs, /if \(!prevBoot\) return t\('upErrNoAnswer'\);\n {2}let r;\n {2}try \{ r = await agmClient\.machinePost/);
  assert.match(appJs, /e\?\.status === 409 \? codeOfBody\(e\.body\)/);
});

test("проводка в app.js: тексти черги — у сховище й одразу в поле живого контролера; у сховищі лишаються лише поки йде перезавантаження", () => {
  assert.match(appJs, /if \(kind === 'stop'\)[^\n]*stashBack\(/);
  assert.match(appJs, /agmApplyBack\(agm, true\)/);
  assert.match(appJs, /agmDropBack\(agm\)/);
  assert.match(appJs, /agmApplyBack\(agm\);\n {2}return agm;/);
});

test("проводка в app.js: фоновий наглядач не перезавантажує сторінку сам — лише тост «Оновити сторінку»; кожен стан сервера має своє речення", () => {
  const fn = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /agmStale\(\)/);
  assert.doesNotMatch(fn, /location\.reload/);
  assert.match(fn, /upIdleRestarting/);
  assert.match(fn, /out\.step === 'manual'[^\n]*upRestartManual/);
  assert.match(fn, /idleErrText\(out\.code, latest\)/);
  assert.match(fn, /else agmNote\(t\('upIdleLate'\)\)/, "стеля в 30 хвилин має своє речення (оновлення ще чекає), а не мовчання");
  assert.match(fn, /finally \{ idleWatching = false; \}/, "після результату прапор знято: нове «Оновити, коли закінчать» запускає нового наглядача");
});

test("проводка в app.js: крок наглядача читає `idleUpdate` з ЛЕГКОГО `runtime?busy=1` (без проби `claude`), а не з повного `runtime`", () => {
  const fn = /async function idleProbe[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /machineGet\('runtime\?busy=1'\)\)\?\.idleUpdate/);
  assert.doesNotMatch(fn, /machineGet\('runtime'\)/);
});

test("проводка в app.js: діалог показує фазу застосування й ховає дії після ручного перезапуску", () => {
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /idleLoop\(prevBoot, 1000, RESTART_DEADLINE_MS, \(p\) => status\(t\(p === 'restarting' \? 'upIdleRestarting' : 'upApplying'\)\)\)/);
  assert.match(fn, /out\.step === 'manual'[\s\S]*?setAttribute\('hidden', ''\)/);
  assert.match(fn, /idleErrText\(out\.code, info\.latest\)/);
  assert.doesNotMatch(fn, /updateErrText/, "сире слово коду сюди не потрапляє: `updateErrText` друкує невідомий код");
});

test("проводка в app.js: речення відмови й команда — окремо: речення без команди, команда окремим елементом `.up-cmd` із кнопкою копіювання, і нова дія знімає стару команду", () => {
  const sentence = /function idleErrText[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.doesNotMatch(sentence, /command/, "команда в речення не вклеюється");
  const show = /function idleCmdShow[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(show, /class="up-cmd" data-up-fail-cmd><code>\$\{esc\(command\)\}<\/code><button type="button" data-copy="\$\{esc\(command\)\}">/);
  assert.match(show, /\[data-form-error\]'\)\?\.insertAdjacentHTML\('afterend'/);
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /idleCmdShow\(ctl, ''\);/, "нова дія знімає команду попередньої відмови");
  assert.match(fn, /if \(code\) idleCmdShow\(ctl, idleErrCmd\(code, info\.latest\)\);/, "409: команда — під рядком помилки");
  assert.match(fn, /idleCmdShow\(ctl, idleErrCmd\(out\.code, info\.latest\)\); return idleErrText\(out\.code, info\.latest\);/, "відмова наглядача: те саме");
  const watcher = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.doesNotMatch(watcher, /idleErrCmd|idleCmdShow/, "тост — лише речення: діалог, відкритий знову, покаже причину з командою");
});

test("проводка в app.js: один письменник бейджа з обох входів; опит запитів лише кличе його", () => {
  assert.match(appJs, /function paintBadge\(force = false\) \{\n {2}const kind = badgeFor\(claudeView, agmAsksTotal\);/);
  assert.equal((appJs.match(/applyBadge\(navigator,/g) || []).length, 2, "`paintBadge` і скидання в `pagehide`");
  assert.doesNotMatch(/async function pollAgentAsks[\s\S]*?\n}\n/.exec(appJs)[0], /applyBadge|badgeFor/);
});

test("проводка в app.js: застарілий токен знімає число запитів і перемальовує бейдж (Dock не лишає останнє число зупиненого опиту)", () => {
  const line = /const agmUiDead = [^\n]*\n/.exec(appJs)[0];
  assert.match(line, /agmUiStale = true;/);
  assert.match(line, /if \(agmAsksTotal\) \{ agmAsksTotal = 0; paintBadge\(\); \}/);
});

test("проводка в app.js: тост про запит ВІДКРИТОЇ задачі глушиться лише коли її картка видна: панель відкрита на «Тут» цієї задачі", () => {
  const poll = /async function pollAgentAsks[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(poll, /^async function pollAgentAsks\(\) \{\n  if \(spacesResp\?\.off \|\| !spaceNow\(\)\) return;/, "опит питає, лише коли шар просторів не вимкнено й простір відомий: перший рядок тіла");
  const first = /function agmAsksFirstPoll[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(first, /agmAsksFirst \|\| spacesResp\?\.off \|\| !spaceNow\(\)/);
  assert.match(first, /agmAsksFirst = true;\n  pollAgentAsks\(\);/, "один раз, одразу");
  assert.match(appJs, /applyBootPlace\(loc\);\n    await render\(\);\n    agmAsksFirstPoll\(\);/, "перший опит — одразу після першого render() сторінки");
  assert.match(poll, /agmCardVisible\(\) \? \{ space: sp, task: currentTaskId, chat: agm\.state\.chatId \|\| '' \} : null/);
  const vis = /function agmCardVisible[^\n]*\n/.exec(appJs)[0];
  assert.match(vis, /agentOpen/);
  assert.match(vis, /agm\.way\(\) === 'inside'/);
  assert.match(vis, /!homeOpen/);
  assert.match(vis, /agmAllowed\(\)/);
});

test("діалог при відкритті читає `idleUpdate` з легкого `runtime?busy=1`: коли оновлення пішло далі за «чекає», жодних дій (як `restartFailed`/`applying`)", () => {
  assert.match(appJs, /const idleBlocked = idleBlocksActions\(light\?\.idleUpdate\);/);
  assert.match(appJs, /const idleManual = idleBlocked && /);
  assert.match(appJs, /sections: null, restartFailed: info\.restart_failed === true \|\| idleManual, applying: idleBusy,/);
  assert.match(appJs, /const agentsMode = agentsDialog && !idleBlocked;/);
  assert.match(appJs, /info\.blocked === 'busy' \|\| agmAllowed\(\)\) \{ try \{ light = await agmClient\.machineGet\('runtime\?busy=1'\)/, "легке читання — і без голого `busy`, але лише де агентні запити дозволені");
});

test("кнопки «Оновити, коли закінчать» і «Зупинити й оновити» — submit: відправка без кліку (Enter, `requestSubmit()`) ніколи не стає «Зупинити», а старий маршрут `update-apply` для діалогу агентів не запускається", () => {
  const i = appJs.indexOf("if (clicked || agentsMode) { return agentsUpdate(clicked || 'idle', info, status, ctl); }");
  assert.ok(i > 0, "без кліку — як «Оновити, коли закінчать»");
  const j = appJs.indexOf("if (agentsDialog) return idleManual ? t('upRestartManual') : t('upApplying');", i);
  assert.ok(j > i, "діалог агентів без дій не йде в старий шлях");
  assert.ok(j < appJs.indexOf("'/api/update-apply'", i), "перевірка стоїть ПЕРЕД старим маршрутом");
  assert.match(appJs, /const agentsDialog = effectiveBlocked\(info\.blocked, agentsBusy\(light\)\) === 'agents';/);
});

test("назва задачі для тосту: лише поточний простір шукає назву (вкладки й списки), чужий простір дає порожньо", () => {
  const fn = /function agmAskTitle[\s\S]*?\n}\n/.exec(appJs)[0];
  const i = fn.indexOf("if (!mine) return '';");
  assert.ok(i > 0, "чужий простір — одразу порожньо");
  assert.ok(i < fn.indexOf("tabs.find"), "перед пошуком по вкладках");
});

test("діалог агентів сторінку сам НЕ перезавантажує: новий процес — «Оновлення встановлено» й той самий тост «Оновити сторінку», що в наглядача; текст лишається в сховищі", () => {
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.doesNotMatch(fn, /location\.reload\(/);
  assert.match(fn, /if \(out\.step === 'reload'\) \{ agmStale\(\); return undefined; \}/);
  assert.doesNotMatch(fn, /upDone/, "діалог агентів не пише «перезавантажую сторінку»: він її не перезавантажує (і закривається одразу, статус не встигав би зʼявитись)");
  assert.match(fn, /agmApplyBack\(agm, true\);/, "текст лишається в сховищі до перезавантаження, яке робить сама людина");
});

test("тексти черги не губляться, коли сховища нема: свій текст іде просто в поле живого контролера", () => {
  const fn = /async function agentsUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /catch \(e\) \{[^\n]*`\$\{x\.space\}\|\$\{x\.task\}` === agm\?\.key[^\n]*if \(b\?\.text\) agm\.prefill\(b\.text\);/);
});

test("вибір дії не лишається «Зупинити»: `agentsAct` скидається на вході в `onSubmit`, до будь-якого `await`", () => {
  const i = appJs.indexOf("async onSubmit(_values, ctl) {\n");
  assert.ok(i > 0);
  const body = appJs.slice(i, appJs.indexOf("if (clicked || agentsMode)", i));
  assert.match(body, /const clicked = agentsAct;\n\s*agentsAct = '';/);
  assert.match(appJs, /if \(clicked \|\| agentsMode\) \{ return agentsUpdate\(clicked \|\| 'idle', info, status, ctl\); \}/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `iso node --test tests/agent-update-busy.test.mjs`

Expected: FAIL in every `проводка в app.js` test and in the first one, the moved test about `refused` and `manual` (none of the wiring exists yet).

- [ ] **Step 3: Implement** (in this order)

**Edit 31: `app/app.js`.** The import of the pure rules of Task 3 (a new line after the import of the panel's views; no line of A3 is rewritten).

Find (exactly once):

```js
import { LOGIN_CMD } from './agent-views.js';
```

Replace with:

```js
import { LOGIN_CMD } from './agent-views.js';
import { BACK_KEY, asksByTask, askToastPlan, askToasts, stashBack, takeBack } from './agent-chat-model.js';
```

**Edit 32: `app/app.js`.**

Find (exactly once):

```js
  RESTART_POLL_MS, UPDATE_POLL_MS, blockedHelp, bootBefore, codeOfBody, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
```

Replace with:

```js
  IDLE_WAIT_MS, RESTART_DEADLINE_MS, RESTART_POLL_MS, UPDATE_POLL_MS, agentTasks, agentsBusy, blockedHelp, bootBefore, codeOfBody, effectiveBlocked, idleBlocksActions, idleFailHelp, idlePhase, idleStep, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
```

**Edit 33: `app/app.js`.** The holder of the asks poll (declared right after the holder of Task 2, early: `paintClaude(true)` runs at start-up). The dead-token function of Task 2 grows one step: a dead token also zeroes the asks total and repaints the Dock badge, because the poll that fed it never runs again (`paintBadge` is a function declaration of Edit 34, hoisted).

Find (exactly once):

```js
const agmUiDead = (e) => { if (e?.code === 'ui-token') { agmUiStale = true; return true; } return false; };
```

Replace with:

```js
const agmUiDead = (e) => { if (e?.code === 'ui-token') { agmUiStale = true; if (agmAsksTotal) { agmAsksTotal = 0; paintBadge(); } return true; } return false; };
/* Запити агентів, що чекають дизайнера (всі задачі всіх просторів): `agmAsksTotal` — число для бейджа Dock (його єдиний письменник — `paintBadge`), `agmAskSeen` — запити, про які вже був тост,
   `agmAsksSeq` — номер останнього опиту (відповідь, що спізнилась, відкидається), `agmAsksFirst` — перший опит уже пішов (`agmAsksFirstPoll`). */
let agmAskSeen = new Set(), agmAsksSeq = 0, agmAsksTotal = 0, agmAsksFirst = false;
```

**Edit 34: `app/app.js`.** ONE function for the badge, from both inputs.

Find (exactly once):

```js
  const kind = badgeFor(claudeView);
  if (force || kind !== claudeBadge) { claudeBadge = kind; applyBadge(navigator, kind); }
}
```

Replace with:

```js
  paintBadge(force);
}
/** Бейдж Dock: ЄДИНЕ місце, що його ставить (`badgeFor`: число запитів агентів, що чекають, інакше удар відкритої задачі). Другого письменника нема: опит запитів лише кличе це. */
function paintBadge(force = false) {
  const kind = badgeFor(claudeView, agmAsksTotal);
  if (force || kind !== claudeBadge) { claudeBadge = kind; applyBadge(navigator, kind); }
}
```

**Edit 35: `app/app.js`.** The poll, the toast and the helpers.

Find (exactly once):

```js
/* Нові командні на ІНШИХ вкладках (поправка 17)
```

Replace with:

```js
/* Запити агента режиму «Тут» (дозвіл чи питання чекають, поки дизайнер деінде): число — на бейдж Dock, ОДИН тост на опит. Крапку на вкладці вже світить серцебиття ходу `waiting`. Опит іде ЗАВЖДИ, і в
   прихованому вікні (бейдж дивляться саме тоді; `pollClaude` так само), і з однією вкладкою (хід живе й після закриття вкладки, запит може бути в іншому просторі): `GET asks` вузол агента створює ліниво й
   дешево. Лише тост — тільки коли вікно видиме. Текст запиту в тост не йде. «Відкрити» — лише для задачі цього ж простору. Запит ПОТОЧНОЇ задачі тосту не дає лише поки його картка перед очима (`agmCardVisible`). */
const ASK_TOAST_MS = 10 * 60 * 1000;
const AGM_NOTE_MS = 20000;
/** DS-тост із хрестиком: запит чи підсумок оновлення важливі, 4 с мало (як `pollAgentShow`, а не однорядковий `toast`). */
function agmNote(text, action = null, onAction = () => {}, ms = AGM_NOTE_MS) {
  showToast(dsToastHost(), { text, action, closeLabel: t('agShowClose'), ms, onAction });
}
/** Назва задачі запиту: вкладка, список задач цього простору, картки «Задач»; чужий простір чи невідома задача — порожньо (сирий id не показуємо). */
function agmAskTitle(a) {
  const mine = a.space === (spaceNow()?.id ?? '');
  if (!mine) return '';   // назву шукає лише поточний простір: вкладки чи списки чужого простору не читаємо
  const hit = tabs.find((x) => x.id === a.task && (x.space ?? '') === a.space)
    || (curTaskList?.tasks || []).find((x) => x.id === a.task) || (homeData?.mine || []).find((x) => x.id === a.task);
  return typeof hit?.title === 'string' ? hit.title.trim() : '';
}
/** Картка запиту поточної задачі видима, коли панель відкрита на «Тут» цієї задачі й лише для чату, який вона показує (`chat` у запиті до `askToasts`). Закрита панель, «Зовні» чи інший екран картки не показують: тоді тост потрібен і для відкритої задачі. */
function agmCardVisible() { return agentOpen && !homeOpen && agmAllowed() && !!agm && agm.way() === 'inside'; }
async function pollAgentAsks() {
  if (spacesResp?.off || !spaceNow()) return;   // без шару просторів чи простору агентних чатів не буває (`agmAllowed()` потребує шляху простору): опит був би чистим шумом, а A3 живий тест 28 забороняє будь-який `/api/agent/`. `spacesResp` сам може бути порожнім на сторінці, відкритій прямо на задачі, тож шар «вимкнений» лише коли це відомо, а простір береться з `spaceNow()`
  if (agmUiStale) return;
  const seq = ++agmAsksSeq;
  let r;
  try { r = await agmClient.machineGet('asks'); } catch (e) { agmUiDead(e); return; }
  if (seq !== agmAsksSeq) return;
  const asks = Array.isArray(r?.asks) ? r.asks : [];
  const total = asksByTask(asks, null).total;
  if (total !== agmAsksTotal) { agmAsksTotal = total; paintBadge(); }
  if (document.visibilityState !== 'visible') return;
  const sp = spaceNow()?.id ?? '';
  const out = askToasts(asks, agmCardVisible() ? { space: sp, task: currentTaskId, chat: agm.state.chatId || '' } : null, agmAskSeen);
  agmAskSeen = out.seen;
  const plan = askToastPlan(out.fresh, { here: sp, titleOf: agmAskTitle });
  if (plan) agmNote(t(plan.key, plan.arg), plan.go ? t('agmAskGo') : null, () => BAR_ACTIONS.tab(plan.go), ASK_TOAST_MS);
}
/** ПЕРШИЙ опит — щойно простір відомий, а не за п'ять секунд. Виклик на старті модуля нічого не знає (`spacesResp` і `curTask` ще порожні, шлюз `pollAgentAsks` його завжди відкидає), тож перша правда — одразу після першого `render()` сторінки (ланцюг старту). Один раз; потім — інтервал і `visibilitychange`. Дві відповіді поспіль не дублюють тост: номер опиту відкидає ту, що спізнилась, а `askToasts` знає вже показане. */
function agmAsksFirstPoll() {
  if (agmAsksFirst || spacesResp?.off || !spaceNow()) return;
  agmAsksFirst = true;
  pollAgentAsks();
}
/* Нові командні на ІНШИХ вкладках (поправка 17)
```

**Edit 35b: `app/app.js`.** The first poll right after the first `render()` of the page (the task, or the space read by `loadSpaces` on a screen without a task, is stored by then). It sits in the start-up chain and not inside `render()` or `loadSpaces`, whose source the existing wiring tests slice and run.

Find (exactly once):

```js
    applyBootPlace(loc);
    await render();
```

Replace with:

```js
    applyBootPlace(loc);
    await render();
    agmAsksFirstPoll();
```

**Edit 36: `app/app.js`.**

Find (exactly once):

```js
setInterval(pollClaudeAll, CLAUDE_EVERY_MS);
```

Replace with:

```js
setInterval(pollClaudeAll, CLAUDE_EVERY_MS);
setInterval(pollAgentAsks, CLAUDE_EVERY_MS);
```

**Edit 37: `app/app.js`.**

Find (exactly once):

```js
paintClaude(true);
pollClaude();
pollClaudeAll();
```

Replace with:

```js
paintClaude(true);
pollClaude();
pollClaudeAll();
pollAgentAsks();
```

**Edit 38: `app/app.js`.**

Find (exactly once):

```js
  if (document.visibilityState === 'visible') { paintClaude(true); pollClaude(); pollClaudeAll(); pollTabNews(); }
```

Replace with:

```js
  if (document.visibilityState === 'visible') { paintClaude(true); pollClaude(); pollClaudeAll(); pollTabNews(); pollAgentAsks(); }
```

**Edit 39: `app/app.js`.** The back texts of the task being opened.

Find (exactly once):

```js
  agm.init();
  return agm;
}
```

Replace with:

```js
  agm.init();
  agmApplyBack(agm);
  return agm;
}
/* Тексти черги, що не пішли («Зупинити й оновити»), чекають у сховищі (`BACK_KEY`, ключ — як у контролера, `простір|задача`) до відкриття СВОЄЇ задачі. */
const agmBackRead = () => { try { return localStorage.getItem(BACK_KEY); } catch (e) { return null; } };
const agmBackWrite = (rest) => { try { if (rest) localStorage.setItem(BACK_KEY, rest); else localStorage.removeItem(BACK_KEY); } catch (e) { /* без сховища текст лишиться в полі */ } };
/** Текст цього контролера — у його поле. `keep` — сторінка ось-ось перезавантажиться: у сховищі текст лишається, його забере новий контролер; без `keep` він зі сховища зникає. */
function agmApplyBack(ctl, keep = false) {
  if (!ctl) return;
  const got = takeBack(agmBackRead(), ctl.key);
  if (!got.text) return;
  ctl.prefill(got.text);
  if (!keep) agmBackWrite(got.rest);
}
/** Сторінка лишається (оновлення не вдалось): текст цього контролера вже в полі, зі сховища він зникає (інакше повернувся б удруге при наступному відкритті задачі). */
function agmDropBack(ctl) { if (ctl) agmBackWrite(takeBack(agmBackRead(), ctl.key).rest); }
```

**Edit 40: `app/app.js`.** The dialog asks the light read.

Find (exactly once):

```js
    await askForm(() => updateDialogHTML({
      current: info.current, latest: info.latest, blocked: info.blocked, state: info.state, reason: info.reason,
      sections: null, restartFailed: info.restart_failed === true,
```

Replace with:

```js
    /* Оновлення стоїть на голому `busy`: коли це агенти режиму «Тут», діалог пропонує «Оновити, коли закінчать» і «Зупинити й оновити» замість глухої відмови. Читання легке (`busy=1`: без проби `claude`
       і входу), тож діалог не чекає холодної перевірки. */
    let light = null;
    if (info.blocked === 'busy' || agmAllowed()) { try { light = await agmClient.machineGet('runtime?busy=1'); } catch (e) { agmUiDead(e); light = null; } }
    /* Слово сервера при відкритті: оновлення вже пішло далі за «чекає» (застосовується, перезапуск, ручний перезапуск) — діалог не пропонує жодної дії, повторне «Зупинити й оновити» нічого б не дало. */
    const idleBlocked = idleBlocksActions(light?.idleUpdate);
    const idleManual = idleBlocked && (light.idleUpdate.state === 'manual-restart' || light.idleUpdate.state === 'failed');
    const idleBusy = idleBlocked && !idleManual;
    const agentsDialog = effectiveBlocked(info.blocked, agentsBusy(light)) === 'agents';
    const agentsMode = agentsDialog && !idleBlocked;
    let agentsAct = '';
    await askForm(() => updateDialogHTML({
      current: info.current, latest: info.latest, blocked: effectiveBlocked(info.blocked, agentsBusy(light)), agentTasks: agentTasks(light), state: info.state, reason: info.reason,
      sections: null, restartFailed: info.restart_failed === true || idleManual, applying: idleBusy,
```

**Edit 41: `app/app.js`.**

Find (exactly once):

```js
        form.addEventListener('click', async (ev) => {
          const b = ev.target.closest?.('[data-copy]');
          if (!b) return;
```

Replace with:

```js
        form.addEventListener('click', (ev) => { const u = ev.target.closest?.('[data-up-act]'); if (u) agentsAct = u.dataset.upAct; });
        form.addEventListener('click', async (ev) => {
          const b = ev.target.closest?.('[data-copy]');
          if (!b) return;
```

**Edit 42: `app/app.js`.**

Find (exactly once):

```js
      async onSubmit(_values, ctl) {
        status(t('upApplying'));
```

Replace with:

```js
      async onSubmit(_values, ctl) {
        const clicked = agentsAct;
        agentsAct = '';   // скидається одразу, до будь-якого `await`: пізніший програмний submit не підхопить застаріле «Зупинити»
        /* Дві дії — submit-кнопки, а `askForm` не каже, яка саме: її запамʼятав клік (`agentsAct`). Відправка без кліку (`requestSubmit()`) ніколи не стає «Зупинити»: це «Оновити, коли закінчать»; діалог агентів без дій у старий шлях `update-apply` не йде. */
        if (clicked || agentsMode) { return agentsUpdate(clicked || 'idle', info, status, ctl); }
        if (agentsDialog) return idleManual ? t('upRestartManual') : t('upApplying');
        status(t('upApplying'));
```

**Edit 43: `app/app.js`.** The update flow and its watcher.

Find (exactly once):

```js
/** Чекає, поки піднімається НОВИЙ процес сервера
```

Replace with:

```js
/** Текст відмови відкладеного оновлення: відомий код — своє речення, решта — одне загальне БЕЗ коду (`idleFailHelp`). Команду, на яку посилається речення (`git stash`, `git merge v…`), сюди НЕ вклеюємо: вона йде окремо (`idleErrCmd`). */
function idleErrText(code, latest) {
  const h = idleFailHelp(code, latest);
  return t(h.key, h.code);
}
/** Команда відмови або порожній рядок. */
const idleErrCmd = (code, latest) => idleFailHelp(code, latest).command || '';
/** Команда відмови — окремим елементом `.up-cmd` під рядком помилки діалогу (код і «Копіювати», як у блоці причини), а не в реченні; порожня команда знімає попередню. */
function idleCmdShow(ctl, command) {
  const form = ctl?.form;
  if (!form) return;
  form.querySelector('[data-up-fail-cmd]')?.remove();
  if (!command) return;
  form.querySelector('[data-form-error]')?.insertAdjacentHTML('afterend', `<div class="up-cmd" data-up-fail-cmd><code>${esc(command)}</code><button type="button" data-copy="${esc(command)}">${esc(t('upCopyCmd'))}</button></div>`);
}
/**
 * «Зупинити й оновити» (`stop`) / «Оновити, коли агенти закінчать» (`idle`). Спершу СВІЖИЙ boot (без нього запит не йде). Сервер перевіряє, чи оновлення взагалі можливе, ДО того як щось зупиняти: відмова — `409 {code}`,
 * агенти не зачеплені, діалог лишається з текстом коду. Далі ЄДИНИЙ наглядач (`idleLoop`) слухає сервер (`idleUpdate`) і boot. `stop` ще й повертає тексти черги, що не пішли (`back`): вони йдуть у сховище й одразу в поле
 * живого контролера. Агенти ще працюють (`waiting`) → діалог закривається, наглядач живе в тлі, сторінку сам не перезавантажує. Ні → діалог чекає (1 с, до хвилини): новий процес — перезавантаження (там забере текст новий
 * контролер, тож у сховищі він лишається), відмова чи ручний перезапуск — текст у діалозі (після ручного перезапуску дії оновлення ховаються). Повертає текст помилки (діалог лишається) або `undefined`.
 */
async function agentsUpdate(kind, info, status, ctl) {
  idleCmdShow(ctl, '');
  const prevBoot = bootBefore(await fetchUpdate());
  if (!prevBoot) return t('upErrNoAnswer');
  let r;
  try { r = await agmClient.machinePost(kind === 'stop' ? 'update-stop' : 'update-when-idle', {}); } catch (e) {
    if (agmUiDead(e)) return undefined;                                  // тост «Оновити сторінку» вже показано
    const code = e?.status === 409 ? codeOfBody(e.body) : null;
    if (code) idleCmdShow(ctl, idleErrCmd(code, info.latest));
    return code ? idleErrText(code, info.latest) : t('upErrNoAnswer');
  }
  if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(localStorage.getItem(BACK_KEY), r?.back)); } catch (e) { const b = (Array.isArray(r?.back) ? r.back : []).find((x) => `${x.space}|${x.task}` === agm?.key); if (b?.text) agm.prefill(b.text); /* без сховища зберегти можна лише текст відкритої задачі: він іде просто в її поле, чужі не збережуть */ } }
  if (r?.waiting) { agmApplyBack(agm); watchIdleUpdate(prevBoot, info.latest); agmNote(t('upAgents_waiting')); return undefined; }
  agmApplyBack(agm, true);
  status(t('upApplying'));
  const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS, (p) => status(t(p === 'restarting' ? 'upIdleRestarting' : 'upApplying')));
  status('');
  if (out.step === 'reload') { agmStale(); return undefined; }   // сторінку сам НЕ перезавантажуємо (чернетки й набране в полях живуть у памʼяті): той самий тост «Оновити сторінку», що в наглядача; текст лишається в сховищі
  agmDropBack(agm);
  if (out.step === 'refused') { pollUpdate(); idleCmdShow(ctl, idleErrCmd(out.code, info.latest)); return idleErrText(out.code, info.latest); }
  if (out.step === 'manual') { ctl?.form?.querySelectorAll('[data-up-act], button[data-a="ok"]').forEach((el) => el.setAttribute('hidden', '')); return t('upRestartManual'); }
  return t('upRestartLost');
}
/** Один крок наглядача: свіжий стан оновлення (boot) і, поки процес той самий, слово сервера про застосування (`idleUpdate`) з ЛЕГКОГО читання (без проби `claude`). `phase` — що робить застосування просто зараз. */
async function idleProbe(ctx) {
  const u = await fetchUpdate();
  let idle = null;
  if (!(u && u.boot !== ctx.prevBoot) && !agmUiStale) {
    try { idle = (await agmClient.machineGet('runtime?busy=1'))?.idleUpdate ?? null; } catch (e) { agmUiDead(e); }
  }
  const out = idleStep({ ...ctx, now: Date.now() }, u ? { ok: true, boot: u.boot, restart_failed: u.restart_failed } : { ok: false }, idle);
  return out.step === 'wait' ? { ...out, phase: idlePhase(idle) } : out;
}
/** Опитує, доки не буде результату (новий процес, відмова, ручний перезапуск, стеля `limit`); кроки послідовні. `onPhase(фаза)` — при зміні фази застосування (`waiting`, `applying`, `restarting`). */
async function idleLoop(prevBoot, everyMs, limit, onPhase = () => {}) {
  const startedAt = Date.now();
  let phase = '';
  for (;;) {
    await new Promise((res) => setTimeout(res, everyMs));
    const out = await idleProbe({ prevBoot, startedAt, limit });
    if (out.step !== 'wait') return out;
    if (out.phase !== phase) { phase = out.phase; onPhase(phase); }
  }
}
let idleWatching = false;
/** Наглядач після «Оновити, коли агенти закінчать» (діалог закрито): кожні 3 с, до 30 хв (`IDLE_WAIT_MS`), один на сторінку. Сторінку сам НЕ перезавантажує (у полі може бути текст): новий процес — той самий тост «Оновити сторінку», що й у
 *  застарілого токена. Фаза `restarting` — один тост, відмова й ручний перезапуск — текстом свого речення; стеля — окремим текстом (оновлення ще чекає, скасувати `update-when-idle` не можна: перезапуск може прийти й за години). */
async function watchIdleUpdate(prevBoot, latest) {
  if (idleWatching) return;
  idleWatching = true;
  try {
    const out = await idleLoop(prevBoot, 3000, IDLE_WAIT_MS, (p) => { if (p === 'restarting') agmNote(t('upIdleRestarting')); });
    if (out.step === 'reload') agmStale();
    else if (out.step === 'refused') agmNote(idleErrText(out.code, latest));
    else if (out.step === 'manual') agmNote(t('upRestartManual'));
    else agmNote(t('upIdleLate'));
  } finally { idleWatching = false; }
}

/** Чекає, поки піднімається НОВИЙ процес сервера
```

- [ ] **Step 4: Syntax check and the whole unit suite**

Run: `iso node --check app/app.js && iso node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: no syntax error; `# fail 0`.

- [ ] **Step: Mutations (the unit part of the glue rows; the live part runs in Task 6)**

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
iso python3 -B "$MUT/mutate.py" wiring-update-409-raw-code wiring-dialog-refused-raw-code wiring-watch-refused-raw-code wiring-watch-auto-reload wiring-watch-restarting-silent wiring-dialog-phase-lost wiring-idle-probe-full-runtime wiring-manual-actions-not-hidden wiring-badge-one-input wiring-badge-stale-kept wiring-watch-late-silent wiring-watch-flag-never-reset wiring-dialog-cmd-glued wiring-dialog-cmd-not-shown wiring-card-visible-ignores-panel wiring-card-visible-ignores-way wiring-card-visible-ignores-home wiring-card-visible-ignores-gate app-ask-never-suppressed wiring-dialog-idle-blocks-ignored wiring-dialog-submit-without-click-stops wiring-dialog-agents-falls-to-apply wiring-ask-title-other-space wiring-agents-dialog-auto-reload wiring-agents-back-lost-without-storage wiring-agents-act-not-reset wiring-agents-dialog-says-reloading
iso python3 -B "$MUT/mutate.py" --anchors
```

Expected: every line says `killed`; the `--anchors` run lists no `BAD-ANCHOR` for a row of Tasks 2 to 5 (the rows of Tasks 6 and 7 may still be `BAD-ANCHOR`: their files do not exist yet).

- [ ] **Step: Commit**

```bash
git add -- app/app.js tests/agent-update-busy.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): shell glue for the ask toast, the Dock badge, the update dialog and returned texts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/agent-update-busy.test.mjs
```

The live glue rows of the mutation table (`app-*`) run after the live suite exists: Task 6.
## Task 6: The full live suite (spec A9, F17)

**Why.** Each test boots its own isolated machine with the fake `claude` of A1 and drives the real shell, through the fixture of plan A3 (`boot` of `tests/live/_agent-kit.mjs`: a throwaway `HOME` and `DEAI_HOME`, the `claude` shim first on `PATH`, `DEAI_AGENT_RUNTIME_FAKE=no-claude` unless a test sets a seam, the fake `claude` chosen by `FAKE(scenario)`, which takes a scenario NAME of `tests/fixtures/claude/scenarios.py`). Scenarios used: the existing `long` (the turn waits until it is stopped), `perm_write` (one permission ask) and `perm_two_writes` (two asks one after the other), `crash`, `turn_text`, and the new `hold_release`: the turn holds until the TEST creates the file `<log>.release` (the new fake op `hold`, with its own Python test), so no clock decides how long the «agent» has to close a pin through the real MCP server and a loaded machine cannot flake test 1. The fake has no such op yet, so this plan adds it (a 12-second sleep would be a timing race, and a long sleep would make the test slow). A test that reads the fake's log (the `argv` of every start, the `user` lines) or releases a hold builds the command itself with `FAKE(scenario)` and hands it to `boot` as `DEAI_AGENT_CLAUDE_CMD` (`fakeWithLog` below). The tests:
1. A batch of two pins → send → results per pin: the pin the agent closed through MCP is `resolved` in the task's comments, the other comes back with «Повторити» (the turn holds until the test releases it).
2. Stop beside send; «Зупинено»; «Працює…» gone.
3. Crash: card, «Перезапустити», card gone.
4. The environment is not ready (`DEAI_AGENT_RUNTIME_FAKE=no-claude` WITH a scenario, so the fake `claude` IS configured and the check is not vacuous): «Тут» is selectable and shows the runtime card; a send is refused by the server (`runtime-not-ready`) and no `claude` starts; Settings stands in the space group and shows the same card with its one action (entry into Settings reads the environment only when the remembered section is `agent`; the click on the section starts the read, so the test waits for the row to reach `no-claude`).
5. Three tasks run, the 4th waits («Чекає вільного місця») and starts by itself after one is cancelled.
6. A real permission ask in a task whose tab is not open (one tab only): one toast with the task title and «Відкрити»; no repeat; the next ask toasts again; the Dock badge counts the ask; the request of the toast is the open card of that task's panel (the seed of `pending`); the tab of that task shows the «Чекає» dot while the designer looks at another task.
7. Stubbed asks: two fresh asks in one poll give ONE aggregated toast; a late older answer never overwrites the badge; a dismissed toast does not return; asks gone return the badge to the open task's beat (one writer).
8. A hidden window still counts the badge but shows no toast; when visible again a toast comes; an ask in another space has the neutral text and no action, and never borrows the title of an open tab or of a task of the current space that has the same task id; an ask for a task of THIS space whose title is nowhere (no tab, no list) has the neutral text WITH «Відкрити», and an ask whose task id equals the id of a tab of ANOTHER space does not take that tab's title; an ask in the OPEN task gives no toast ONLY while the panel is open on «Тут» of that task (the card is in front of the designer): with the panel closed, on «Зовні» or on the home screen the designer gets the toast.
9. A stale token stops the poller (one toast, no more requests), takes the number of asks off the Dock badge, and the Settings row ends on «Стан невідомий» with «Перевірити знову» instead of staying on «Перевіряю…».
10. An external agent's beat (real MCP `heartbeat`) → the warning at the send button.
11. «Зовні» mid-turn keeps the turn alive; «Тут» shows it working.
12. Deleting a task with a running turn: the answer is `ok`, no fake `claude` child remains.
13. The update dialog with working agents (the answers of `GET /api/update`, of the LIGHT `GET runtime?busy=1` and of the update POSTs stubbed AFTER the shell loaded; a request interceptor present during navigation would strip the token): count of tasks, the two actions in the right order and style; «Оновити, коли закінчать» closes the dialog with a toast, does not stop the turn, and when the server reports the refusal the watcher shows its text and stops.
14. The same, the new process appears: no automatic reload, the «Оновити сторінку» toast, the click reloads.
15. «Зупинити й оновити» refused by the server (a `409` before anything stopped: the sentence of the code in the dialog and the command it points at (`git stash`) as its own `.up-cmd` element, never inside the sentence; nothing stashed, the composer empty; then a later refusal of the apply: the queue text back in the composer, gone from the store).
16. «Зупинити й оновити» with a new process: the dialog opens while the server says `waiting` (past `waiting` it shows no action) and the server turns to `restarting` after the click; the text is in the composer at once; the page does NOT reload by itself (a marker set on `window` survives), the dialog never writes the status `upDone`, the toast «Оновити сторінку» comes, the text stays in the store until the toast is pressed and lands in the composer of its task after that reload.
17. Guards: no fresh boot → no request, the «Сервер не відповів» text; the REAL routes refuse (`409`, nothing stopped, the turn runs) and the real `update-apply` never answers `202`.
18. Settings: read on entry when the section is remembered (the test stores `deai.settingsSec=agent`, reloads and waits for the bar BEFORE it registers the route, because the section is read from storage once at load; it also waits for the entry `runtime?fresh=1` request before it changes the section, because `loadConn` looks at the section only after `loadSpaces`) and on a click on the section (at once, while the older slow read is still on its way), an older slow answer never overwrites a newer one, the row is not repainted while nothing changed, a re-entry reads again.
19. Batch pins marked `inBatch` for an external agent (MCP `comments`) and not counted as waiting in the state lines; taking a pin out of the batch flips both.
20. Settings: a read that fails with no snapshot gives «Стан невідомий» and «Перевірити знову»; a login that is missing shows the command and «Скопіювати команду», which puts the SAME command in the clipboard as the panel's.
21. The update watcher: a manual restart has its own text; a dialog opened while the server still says `manual-restart` shows no action and the sentence `upRestartManual` (closing it and setting `waiting` brings the actions back); a second «Оновити, коли закінчать» does not multiply the polls, and once the watcher has said its word a third one starts a NEW watcher.
22. The other states of the server (the dialog opens in `waiting`, the state changes after the click): `restarting` has its sentence in the dialog; a refusal with a code the UI does not know gives the one generic sentence WITHOUT the code; `restart-failed` gives the manual-restart sentence and hides the actions.
23. Stop, then the respawn after it (spec A9): «Зупинити» ends the turn («Зупинено»), the old `claude` is gone, the next send starts a NEW process whose `argv` carries `--resume` of the session of the first one, every send reaches the fake exactly once.
24. Two windows (two pages of one canvas): the permission card is in both, with the same request; each window opens ONE event stream; the answer given in one window closes the card in the other; the fake got ONE user line (no double send).
25. A second chat on a task whose turn is running (spec A8a): the hub queues its turn behind the first (`reason: task`, `waitingFor` names the first chat), the panel shows «Чекає: у чаті «…» агент ще працює», and when the first turn is stopped the second starts by itself (the test first waits until the first chat's turn is `running`: in the start window the store still says `queued`, and a send from another chat would merge into that turn).

Tests 23 to 25 and the tab dot of test 6 prove behaviour of the hub (A2) and the panel (A3) through the real stack; they add no guard of plan A4, so they have no mutation row (their proof is that they pass against the whole stack and fail on a build without it).

**Files:** Modify `tests/fixtures/claude/fake_claude.py`, `tests/fixtures/claude/scenarios.py`, `tests/test_fake_claude.py`, `tests/live/agent-mode.test.mjs` (test 27 only); Create `tests/live/agent-flows.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the scenario and the tests**

**Edit 44: `tests/fixtures/claude/scenarios.py`.** One more scenario in the table (the file stays scrubbed: `tests/test_fake_claude.py` validates every scenario and every op).

Find (exactly once):

```python
    'ignore_both': {'ignore_int': True, 'ignore_term': True, 'turns': [[{'op': 'wait'}]]},
}
```

Replace with:

```python
    'ignore_both': {'ignore_int': True, 'ignore_term': True, 'turns': [[{'op': 'wait'}]]},
    # хід стоїть, доки тест не створить файл `<журнал>.release`: за цей час тест (агент) закриває пін через MCP, годинник нічого не вирішує.
    # Файл-мітка лишається на диску, тож затримка одноразова на журнал: другий запуск із тим самим журналом уже не тримає хід.
    'hold_release': {'turns': [[text('Working'), {'op': 'hold'}, text('Done.')]]},
}
```

**Edit 44b: `tests/fixtures/claude/scenarios.py`.** The list of ops in the module docstring.

Find (exactly once):

```python
`ask`, `wait` (до SIGINT), `sleep`,
```

Replace with:

```python
`ask`, `wait` (до SIGINT), `hold` (до файла `<журнал>.release`), `sleep`,
```

**Edit 44c: `tests/fixtures/claude/fake_claude.py`.** The op `hold`: like `wait`, but the TEST ends it by creating a file next to the log (`--log`), so the end of a turn is decided by the test and not by a clock.

Find (exactly once):

```python
    def op_crash(self, op):
        os._exit(3)
```

Replace with:

```python
    def op_hold(self, op):
        """Стоїть, доки не з'явиться файл `<журнал>.release` (його створює тест): момент кінця ходу задає тест, а не годинник. Без журналу файла не буде — тоді, як `wait`, лише SIGINT чи стеля життя."""
        marker = (self.logpath + '.release') if self.logpath else None
        while not (marker and os.path.exists(marker)):
            time.sleep(0.05)
            if os.getppid() != self.ppid0:         # батько пішов: нікому нас зупиняти
                os._exit(96)

    def op_crash(self, op):
        os._exit(3)
```

**Edit 44d: `tests/test_fake_claude.py`.** The op has its own test, and two mutation rows (`fake-hold-returns-at-once`, `fake-hold-no-wait-ends-turn`).

Find (exactly once):

```python
    def test_the_default_cap_is_two_minutes(self):
```

Replace with:

```python
    def test_hold_waits_for_the_release_file_next_to_the_log_and_then_ends_the_turn(self):
        p = self.spawn({'turns': [[{'op': 'text', 'chunks': ['a']}, {'op': 'hold'}, {'op': 'text', 'chunks': ['b']}]]})
        self.wait_ready()
        released = []
        def release():
            released.append(time.monotonic())
            open(self.log + '.release', 'w').close()
        timer = threading.Timer(0.6, release)
        self.addCleanup(timer.cancel)
        timer.start()
        out = self.turn(p)
        done = time.monotonic()
        self.assertTrue(released, 'the turn ended before the release file existed')
        self.assertGreaterEqual(done, released[0], 'the result came before the release')
        self.assertEqual(out[-1].get('type'), 'result')
        p.stdin.close()
        self.assertEqual(self.wait_exit(p, 5), 0)

    def test_hold_without_a_release_ends_on_sigint_like_wait(self):
        p = self.spawn({'turns': [[{'op': 'hold'}]]})
        self.wait_ready()
        self.send(p)
        seen = []
        while select.select([p.stdout], [], [], 0.5)[0]:                    # everything the turn prints until it falls quiet
            line = p.stdout.readline()
            if not line:
                break
            seen.append(json.loads(line))
        self.assertIsNone(p.poll())
        self.assertEqual([x for x in seen if x.get('type') == 'result'], [], 'no result before the SIGINT: the hold really holds')
        p.send_signal(signal.SIGINT)
        self.assertEqual(self.wait_exit(p, 5), 0)

    def test_the_default_cap_is_two_minutes(self):
```

**Edit 44e: `tests/live/agent-mode.test.mjs`.** A3 live test 27 forbids every `/api/agent/` request on «Огляд». This plan's machine-level poll (background toast, Dock badge) runs there on purpose, so the test allows EXACTLY that one route and still forbids every other (an exact string compare, never a prefix; test 28, the implicit space, stays as it is: there the poll is gated off).

Find (exactly once):

```js
  assert.deepEqual(reqs, [], "в «Огляді» контролер не живе й агента не питають");
```

Replace with:

```js
  const ASKS = "GET /api/agent/asks";                              // опит запитів A4 (тост і бейдж): єдиний маршрут агента, дозволений в «Огляді»
  assert.deepEqual(reqs.filter((r) => r !== ASKS), [], "в «Огляді» контролер не живе й агента не питають, крім опиту запитів");
```

Run: `iso python3 -B -m unittest tests.test_fake_claude 2>&1 | tail -3`. Expected: `OK` (the validator accepts the new scenario and its op, and the two new tests pass). Two mutation rows prove them: `fake-hold-returns-at-once` the first test, `fake-hold-no-wait-ends-turn` the second (both put `while False:` in place of the wait).

Create `tests/live/agent-flows.test.mjs`:

```js
/**
 * Режим агента «Тут» (A4): наскрізні сценарії спеки A9 проти ПІДРОБНОГО `claude` з A1: жодного справжнього `claude` чи мережі. Кожен тест піднімає свою ізольовану машину (`boot` з `_agent-kit.mjs`: тимчасові `HOME` і `DEAI_HOME`,
 * заглушка `claude` перша в `PATH`, порти 42000+; ні 8765, ні 4317, ні справжній `~/.deai`). Стан середовища «`claude` не знайдено» дає шов `DEAI_AGENT_RUNTIME_FAKE` (без проби `claude`). `guardRealDeai()` стоїть ОСТАННІМ у файлі.
 *   1 пачка → відправка → результати → пін закрито на макеті (агент закриває його через MCP, поки хід іде)      12 видалення задачі з ходом, що йде: нащадків підробного `claude` не лишається
 *   2 «Зупинити»: хід скасовано, у чаті «Зупинено»                                                              13 оновлення стоїть на агентах: число задач, дві дії, «Оновити, коли закінчать», відмова з текстом
 *   3 збій процесу: картка «Перезапустити», після неї картки нема                                               14 те саме, новий процес: без самоперезавантаження, тост «Оновити сторінку»
 *   4 `claude` не знайдено: «Тут» обирається, картка замість чату, відправка відмовлена, процес не стартує         15 «Зупинити й оновити» відмовлено: текст коду в діалозі, текст черги в полі й зник зі сховища
 *   5 черга: три задачі працюють, четвертий хід чекає й стартує сам                                              16 «Зупинити й оновити», новий процес: текст у полі одразу й після перезавантаження
 *   6 справжній запит у задачі без вкладки: тост з назвою й «Відкрити», без повтору, бейдж, та сама картка       17 охоронці: без boot запиту нема; справжні маршрути відмовляють і нічого не зупиняють
 *   7 запити (підміна): один тост на кілька, спізніла відповідь бейдж не скидає, закритий тост не вертається     18 налаштування: читання при вході й кліку, порядок відповідей, без зайвих перемальовок
 *   8 приховане вікно: бейдж є, тоста нема; чужий простір — без дії                                              19 піни пачки: `inBatch` для зовнішнього агента, три рядки стану їх не лічать
 *   9 застарілий токен зупиняє опит запитів                                                                     20 налаштування: читання не вдалось; вхід не виконано — команда й «Скопіювати команду»
 *  10 агент у вікні дизайнера (удар MCP) → попередження біля кнопки відправки                                   21 наглядач оновлення: ручний перезапуск має свій текст; повторне «Оновити, коли закінчать» не множить опити
 *  11 «Зовні» під час ходу: хід живий, «Тут» повертає працюючий чат                                             22 стани сервера: `restarting`, невідомий код відмови (без коду в тексті), `restart-failed`
 *  23 «Зупинити» і відразу нова відправка: старий `claude` пішов, новий — з `--resume` тієї ж сесії, кожна відправка один раз
 *  24 два вікна одного канваса: картка в обох, відповідь в одному закриває її в другому, один потік на вікно, одна відправка
 *  25 другий чат у задачі, де йде хід: стає в чергу з назвою першого чату й стартує сам, коли перший зупинено
 * Ходи, що мусять тривати до команди тесту, тримає дія `hold` сценарію `hold_release` (файл `<журнал>.release`), а не годинник. Оновлення в тестах 13–16, 21 і 22 ніколи не застосовується: сервер ізольований, а `apply` без шва `DEAI_UPDATE_TEST_APPLY` відмовляє; відповіді `GET /api/update`, легкого `GET runtime?busy=1` і POST-маршрутів оновлення підміняє `page.route`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { DICT } from "../../app/i18n.js";
import { LOGIN_CMD } from "../../app/agent-views.js";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, FAKE, P, ROOT, addPin, batchOf, boot as bootKit, field, goTask, openInside, openInsideRaw, persisted, send } from "./_agent-kit.mjs";

const RESULTS_PORT_BASE = 42000;
const STOP_PORT_BASE = 42100;
const CRASH_PORT_BASE = 42200;
const MISSING_PORT_BASE = 42300;
const SLOTS_PORT_BASE = 42400;
const ASKS_PORT_BASE = 42500;
const EXTERNAL_PORT_BASE = 42600;
const MIDWAY_PORT_BASE = 42700;
const DELETE_PORT_BASE = 42800;
const IDLE_PORT_BASE = 42900;
const UPDSTOP_PORT_BASE = 43000;
const SETTINGS_PORT_BASE = 43100;

const UK = DICT.uk;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });
const boot = (...a) => bootKit(browser, ...a);

const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
/** Виклик інструмента справжнього `bin/deai-mcp.py` (stdio) — так агент закриває пін чи подає удар. Порт канваса задано ЯВНО (порт цього сервера): без нього при зникненні `canvas.json` інструмент
 *  пішов би на 8765, у справжній канвас розробника. */
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.id === 2).result;
}
const tokenOf = () => document.querySelector('meta[name="deai-ui"]')?.content ?? "";
/** Піни задачі, як їх тримає сервер (`GET local-comments`): стан на макеті. */
const pinsOf = async (page, task = "t1") => page.evaluate(async ([t, tokenSrc]) => {
  const j = await (await fetch(`/t/${t}/api/local-comments`, { headers: { "X-Deai-UI": new Function(`return (${tokenSrc})()`)() } })).json();
  return Array.isArray(j) ? j : j.comments ?? [];
}, [task, tokenOf.toString()]);
/** Запит маршруту агента ЗІ СТОРІНКИ (токен UI з мети оболонки): так само, як це робить сама панель. → `{status, body}`. */
const apiRaw = (page, task, method, route, body) => page.evaluate(async ([t, m, r, b, tokenSrc]) => {
  const res = await fetch(t ? `/t/${t}/api/agent/${r}` : `/api/agent/${r}`, { method: m, headers: { "X-Deai-UI": new Function(`return (${tokenSrc})()`)(), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return { status: res.status, body: await res.json() };
}, [task, method, route, body ?? null, tokenOf.toString()]);
const api = async (page, task, method, route, body) => (await apiRaw(page, task, method, route, body)).body;
/** Нащадки підробного `claude` цього сервера: за батьківським pid (не за шаблоном імені: чужих процесів не зачіпаємо). */
const kids = (server) => spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n")
  .filter((l) => l.includes("fake_claude.py") && l.trim().split(/\s+/)[1] === String(server.child.pid));
const typeAndSend = async (page, text) => { await field(page).fill(text); await send(page).click(); };
const working = (page) => page.locator(`${P} .agc-work`);
const toastText = (page) => page.locator(".ds-toast .ds-toast__text");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Pid-и нащадків підробного `claude` цього сервера (рядки `kids`). */
const pidsOf = (server) => kids(server).map((l) => l.trim().split(/\s+/)[0]);
/** Підробний `claude` із відомим журналом: `cmd` — значення `DEAI_AGENT_CLAUDE_CMD` (його дають `boot` з `scenario` `null` і `env`), `rows(kind)` — рядки журналу підробного (`argv` кожного запуску, `user`, `pid`),
 *  `release()` створює файл `<журнал>.release`, якого чекає дія `hold` сценарію `hold_release`. */
function fakeWithLog(scenario) {
  const cmd = FAKE(scenario);
  const argv = JSON.parse(cmd);
  const log = argv[argv.indexOf("--log") + 1];
  const rows = (kind) => (existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.kind === kind) : []);
  return { cmd, log, rows, release: () => writeFileSync(`${log}.release`, "") };
}
/** Бейдж Dock перехоплюється на сторінці: усе, що виклали в `navigator.setAppBadge`/`clearAppBadge`, лягає в `window.__badge` (`"dot"` — без аргументу). */
const spyBadge = (page) => page.evaluate(() => {
  window.__badge = [];
  navigator.setAppBadge = (n) => { window.__badge.push(n === undefined ? "dot" : n); return Promise.resolve(); };
  navigator.clearAppBadge = () => { window.__badge.push("clear"); return Promise.resolve(); };
});
const badgeNow = (page) => page.evaluate(() => window.__badge.at(-1));
/** Опит запитів «зараз»: те саме, що робить повернення до вікна (`visibilitychange`). */
const poll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const askStub = (space, task, request, type = "permission", chat = `c-${task}`) => ({ space, task, chat, request, type, title: "" });
const rtRow = (page) => page.locator(".set-main .set-row[data-state]");
const rtState = (page) => page.evaluate(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state ?? null);

test("1: пачка з двох пінів → відправка → результати по пінах → закритий агентом пін закритий на макеті, незакритий вертається з «Повторити»", async (t) => {
  const fake = fakeWithLog("hold_release");                                                       // хід стоїть, доки тест не створить файл-мітку: годинник нічого не вирішує
  const { server, page } = await boot(t, RESULTS_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  await openInside(page);
  await addPin(page, "Перша правка", 60);
  await page.locator(`${P} [data-agm-act="batch-remove"]`).first().waitFor({ timeout: 15000 });
  await addPin(page, "Друга правка", 160);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 2, null, { timeout: 15000 });
  await persisted(page, "Перша правка"); await persisted(page, "Друга правка");
  assert.equal((await batchOf(page)).length, 2);
  await send(page).click();
  await working(page).waitFor({ timeout: 20000 });
  const first = (await pinsOf(page)).find((c) => String(c.text).includes("Перша"));
  const r = mcpCall(server, "comment_resolve", { ids: [String(first.id).slice(0, 8)], reason: "готово" });          // агент закриває пін, поки хід іде
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  fake.release();                                                                                  // агент закінчив: хід може завершитись
  await page.waitForSelector(`${P} .agc-res--done`, { timeout: 40000 });
  assert.equal(await page.locator(`${P} .agc-res--done`).count(), 1);
  const back = page.locator(`${P} .agc-res--back`);
  await back.waitFor();
  assert.match(await back.textContent(), /Друга правка/);
  await back.locator('[data-agm-act="retry"]').waitFor();
  assert.equal(await working(page).count(), 0, "хід закінчився");
  const saved = await pinsOf(page);
  assert.deepEqual([saved.find((c) => String(c.text).includes("Перша")).status, saved.find((c) => String(c.text).includes("Друга")).status], ["resolved", "open"], "на макеті закритий лише перший");
  assert.deepEqual(page.__errors, []);
});

test("2: «Зупинити» поруч із відправкою — хід скасовано, у чаті «Зупинено», «Працює…» зникло", async (t) => {
  const { page } = await boot(t, STOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "роби");
  await working(page).waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForSelector(`${P} .agc-turn`, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-turn`).last().textContent(), /Зупинено/);
  await working(page).waitFor({ state: "detached", timeout: 10000 });
  assert.equal(await page.locator(`${P} [data-agm-act="cancel"]`).count(), 0, "кнопка «Зупинити» зникла разом з ходом");
  assert.deepEqual(page.__errors, []);
});

test("3: `claude` упав посеред ходу — картка «Агент зупинився» з «Перезапустити»; після перезапуску картки нема", async (t) => {
  const { page } = await boot(t, CRASH_PORT_BASE, "crash");
  await openInside(page);
  await typeAndSend(page, "почни");
  const card = page.locator(`${P} .agc-card--crash`);
  await card.waitFor({ timeout: 25000 });
  await card.locator('[data-agm-act="restart"]').click();
  await card.waitFor({ state: "detached", timeout: 25000 });
  assert.deepEqual(page.__errors, []);
});

test("4: `claude` не знайдено — «Тут» обирається й показує картку замість чату; відправку відмовлено, процес не стартує; у налаштуваннях та сама картка з однією дією, розділ у групі простору", async (t) => {
  const { server, page } = await boot(t, MISSING_PORT_BASE, "turn_text", ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "no-claude" });
  await openInsideRaw(page);
  assert.equal(await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).isDisabled(), false, "«Тут» вибирається в будь-якому стані середовища");
  await page.waitForSelector(`${P} .agc-rt[data-state="no-claude"]`, { timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).count(), 0, "замість чату й поля — картка");
  const sent = await apiRaw(page, "t1", "POST", "send", { text: "x" });
  assert.equal(sent.status, 409, JSON.stringify(sent.body));
  assert.equal(sent.body.ok, false);
  assert.equal(sent.body.error, "runtime-not-ready");
  await sleep(1500);
  assert.equal(kids(server).length, 0, "`claude` не стартував, хоча підробний `claude` у цьому сервері налаштовано");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  const row = rtRow(page);
  await row.waitFor({ timeout: 15000 });
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "no-claude", null, { timeout: 15000 });   // перехід у розділ читає середовище на кліку (до відповіді рядок «Перевіряю…»)
  assert.equal(await row.getAttribute("data-state"), "no-claude");
  assert.deepEqual(await row.locator("[data-agm-act]").evaluateAll((els) => els.map((e) => e.dataset.agmAct)), ["rt-recheck"], "одна дія, що пасує; ні вузла, ні адаптера, ні встановлення");
  assert.doesNotMatch(await row.textContent(), /Node|npm|adapter|адаптер|Встановити/i);
  const order = await page.evaluate(() => [...document.querySelectorAll(".set-nav > *")].map((e) => (e.tagName === "H6" ? `h:${e.textContent.trim()}` : e.dataset.v)));
  assert.ok(order.indexOf("agents") + 1 === order.indexOf("agent") && order.indexOf("agent") < order.findIndex((x) => String(x).startsWith("h:Застосунок")), `розділ у групі простору після AGENTS.md: ${order.join()}`);
  await row.locator('[data-agm-act="rt-recheck"]').click();
  await page.waitForTimeout(800);
  assert.equal(await row.getAttribute("data-state"), "no-claude");
  assert.deepEqual(page.__errors, []);
});

test("5: три задачі працюють, четвертий хід чекає вільного місця («Чекає вільного місця») і стартує сам, щойно одна закінчилась", async (t) => {
  const { page } = await boot(t, SLOTS_PORT_BASE, "long", ["t1", "t2", "t3", "t4"]);
  await openInside(page);
  for (const id of ["t1", "t2", "t3"]) {
    const c = await api(page, id, "POST", "chat", { action: "new" });
    const s = await api(page, id, "POST", "send", { text: `хід ${id}`, chat: c.chat.id });
    assert.equal(s.ok, true, JSON.stringify(s));
  }
  await goTask(page, "t4");
  await typeAndSend(page, "четвертий");
  const queue = page.locator(`${P} .agc-queue`);
  await queue.waitFor({ timeout: 20000 });
  assert.match(await queue.textContent(), /Чекає вільного місця/);
  assert.equal(await working(page).count(), 0, "четвертий ще не працює");
  const stopped = await api(page, "t1", "POST", "cancel", {});
  assert.equal(stopped.ok, true);
  await working(page).waitFor({ timeout: 30000 });
  await queue.waitFor({ state: "detached", timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("6: справжній запит у задачі без вкладки — один тост з назвою задачі й «Відкрити»; повтору нема; наступний запит — новий тост; Dock-бейдж рахує запит; картка запиту в панелі задачі та сама", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "perm_two_writes", ["t1", "t2"]);
  await spyBadge(page);
  const polled = [];
  page.on("request", (r) => { if (/\/api\/agent\/asks$/.test(r.url())) polled.push(r.url()); });
  const c = await api(page, "t2", "POST", "chat", { action: "new" });                              // вкладка t2 не відкрита, вкладка одна: запит однаково видно
  const s = await api(page, "t2", "POST", "send", { text: "дай команду", chat: c.chat.id });
  assert.equal(s.ok, true, JSON.stringify(s));
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 30000 });
  assert.equal(await toastText(page).textContent(), UK.agmAskPerm("Задача t2"), "назва задачі зі списку задач, не сирий id");
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').textContent(), UK.agmAskGo);
  assert.equal(await badgeNow(page), 1, "Dock-бейдж рахує запит");
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  const before = polled.length;
  for (let i = 0; i < 2; i++) { await poll(page); await page.waitForTimeout(700); }                // два опити поспіль: той самий запит удруге тосту не дає
  assert.ok(polled.length >= before + 2, "опит справді ішов");
  assert.equal(await page.locator(".ds-toast").count(), 0, "повтору нема");
  const asks = (await api(page, null, "GET", "asks")).asks;
  assert.equal(asks.length, 1);
  assert.deepEqual([asks[0].space, asks[0].task, asks[0].type], ["studio", "t2", "permission"], "форма запиту з A2");
  const ans = await api(page, "t2", "POST", "permission", { chat: asks[0].chat, request: asks[0].request, option: "allow_once" });
  assert.equal(ans.ok, true, JSON.stringify(ans));
  const until = Date.now() + 30000;                                                                // сценарій шле наступний запит: новий ключ — новий тост
  while (!(await page.locator(".ds-toast").count()) && Date.now() < until) { await poll(page); await page.waitForTimeout(1200); }
  assert.equal(await toastText(page).textContent(), UK.agmAskPerm("Задача t2"));
  const second = (await api(page, null, "GET", "asks")).asks[0].request;
  assert.notEqual(second, asks[0].request, "це вже другий запит");
  await page.locator('.ds-toast [data-ds-toast="action"]').click();
  await page.waitForFunction(() => document.querySelector("#tabs [data-act='tab'][data-val='t2'][aria-selected='true'], #tabs [data-act='tab'][data-val='t2'].on, #tabs [data-act='tab'][data-val='t2'][aria-current]") !== null, null, { timeout: 20000 });
  await openInside(page);
  await page.locator(`${P} .agc-card--perm[data-request="${second}"]:not(:has(.agc-card__done))`).waitFor({ timeout: 20000 });   // запит тосту = відкрита картка панелі (її сіє `pending` рядка чатів)
  await page.click("#tabs [data-act='tab'][data-val='t1']");                                      // дизайнер дивиться на іншу задачу, а запит у t2 ще чекає: вкладка t2 світить «Чекає» (серцебиття ходу `waiting`)
  await poll(page);
  await page.waitForSelector("#tabs [data-act='tab'][data-val='t2'] .tab-claude--waiting", { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("7: кілька свіжих запитів — ОДИН тост із числом; спізніла відповідь бейдж не скидає; закритий тост не вертається; запитів нема — бейдж знято", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1", "t2", "t3"]);
  await spyBadge(page);
  await page.route(/\/api\/claude-status$/, (route) => route.fulfill({ json: { state: "working" } }));   // відкрита задача «в роботі»: бейдж без запитів — крапка
  await poll(page);
  await page.waitForFunction(() => window.__badge.at(-1) === "dot", null, { timeout: 15000 });
  let mode = "none", held = false, release;
  const gate = new Promise((r) => { release = r; });
  await page.route(/\/api\/agent\/asks$/, async (route) => {
    const mine = mode;                                                                             // вміст відповіді визначає момент ЗАПИТУ
    if (!held) { held = true; await gate; }                                                        // перший запит затримано: його відповідь прийде ОСТАННЬОЮ
    await route.fulfill({ json: { ok: true, asks: mine === "two" ? [askStub("studio", "t2", "r2"), askStub("studio", "t3", "r3", "ask")] : [] } });
  });
  await poll(page);                                                                                // запит 1: затримано, відповідь «нічого»
  await page.waitForTimeout(300);
  mode = "two";
  await poll(page);                                                                                // запит 2: два запити
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 15000 });
  assert.equal(await toastText(page).textContent(), UK.agmAskMany(2), "один тост на кілька запитів");
  assert.equal(await badgeNow(page), 2);
  release();                                                                                       // тепер прийшла СТАРША відповідь («нічого»)
  await page.waitForTimeout(700);
  assert.equal(await badgeNow(page), 2, "спізніла відповідь не скидає бейдж");
  assert.equal(await page.locator(".ds-toast").count(), 1);
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  await poll(page);
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".ds-toast").count(), 0, "ті самі запити удруге тосту не дають");
  mode = "none";
  await poll(page);
  await page.waitForFunction(() => window.__badge.at(-1) === "dot", null, { timeout: 10000 });          // запитів нема — бейдж повертається до удару задачі, його ставить ТЕ САМЕ місце
  assert.deepEqual(page.__errors, []);
});

test("8: приховане вікно рахує бейдж, але не показує тост; коли вікно знову видиме — тост; запит у чужому просторі — нейтральний текст без дії, навіть з id відкритої вкладки; запит відкритої задачі тосту не дає лише поки її картка перед очима (панель відкрита, «Тут», цей чат)", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1"]);
  const shown = (await api(page, "t1", "POST", "chat", { action: "new" })).chat.id;                // чат, який покаже панель: його запити — «картка перед очима»
  await page.evaluate(() => {                                                                      // вкладка ЧУЖОГО простору з id, що збігається з id задачі цього простору: її назву для запиту тут не беремо
    const raw = JSON.parse(localStorage.getItem("dc-tabs") ?? '{"v":1,"tabs":[]}');
    raw.tabs.push({ id: "t55", space: "other-space", title: "Чужа вкладка" });
    localStorage.setItem("dc-tabs", JSON.stringify(raw));
  });
  const firstPoll = page.waitForRequest((r) => /\/api\/agent\/asks$/.test(r.url()), { timeout: 4000 });   // перший опит іде, щойно простір відомий, а не з інтервалом у 5 с
  await Promise.all([firstPoll, (async () => { await page.reload(); await waitBarReady(page, 15000); })()]);   // контролер читає чати при завантаженні: перечитати, щоб панель показала цей чат
  await spyBadge(page);
  let asksNow = [askStub("other-space", "t9", "r9")];
  await page.route(/\/api\/agent\/asks$/, (route) => route.fulfill({ json: { ok: true, asks: asksNow } }));
  const toast = page.locator(".ds-toast");
  const closeToast = async () => { await page.locator('.ds-toast [data-ds-toast="close"]').click(); await toast.waitFor({ state: "detached" }); };
  const toastIs = (txt) => page.waitForFunction((x) => document.querySelector(".ds-toast__text")?.textContent === x, txt, { timeout: 15000 });
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }));
  await page.waitForFunction(() => window.__badge.at(-1) === 1, null, { timeout: 15000 });         // опит йде й у прихованому вікні (інтервал 5 с)
  assert.equal(await toast.count(), 0, "у прихованому вікні тосту нема");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await toastIs(UK.agmAskAway);                                                                    // назви задачі з чужого простору нема — нейтральний текст, не id
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 0, "у чужий простір «Відкрити» не веде");
  await closeToast();
  asksNow = [askStub("other-space", "t1", "r8")];                                                  // id чужої задачі збігається з відкритою вкладкою й із задачею цього простору: їхню назву не беремо
  await poll(page);
  await toastIs(UK.agmAskAway);
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 0);
  await closeToast();
  asksNow = [askStub("studio", "t77", "r7")];                                                      // задача ЦЬОГО простору, назви якої ніде нема (ні вкладки, ні списку): нейтральний текст, не id, а «Відкрити» є
  await poll(page);
  await toastIs(UK.agmAskAway);
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 1, "задача цього простору: «Відкрити» є");
  await closeToast();
  asksNow = [askStub("studio", "t55", "r55")];                                                     // id збігається з вкладкою ІНШОГО простору: її назва («Чужа вкладка») не береться
  await poll(page);
  await toastIs(UK.agmAskAway);
  await closeToast();
  asksNow = [askStub("studio", "t1", "r1")];                                                       // запит ВІДКРИТОЇ задачі при закритій панелі: картки перед очима нема, тост потрібен
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await openInside(page);                                                                          // панель відкрита на «Тут» цієї задачі: картка перед очима, тост зайвий
  asksNow = [askStub("studio", "t1", "r2", "permission", shown)];
  await poll(page);
  await page.waitForTimeout(1500);
  assert.equal(await toast.count(), 0, "картка видна в панелі: тосту нема");
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);                               // «Зовні»: чату з карткою перед очима нема
  await field(page).waitFor({ state: "detached", timeout: 10000 });
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await field(page).waitFor({ timeout: 10000 });
  asksNow = [askStub("studio", "t1", "r3", "permission", shown)];
  await poll(page);
  await page.waitForTimeout(1500);
  assert.equal(await toast.count(), 0, "знову «Тут»: картка видна, тосту нема");
  asksNow = [askStub("studio", "t1", "r6", "permission", "other-chat")];                           // запит ІНШОГО чату тієї ж задачі: його картки перед очима нема, тост є
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await page.locator(COUNTER).click();                                                             // панель закрито, а спосіб лишився «Тут»: картка перед очима нема, тост є
  await page.locator(P).waitFor({ state: "hidden", timeout: 10000 });
  asksNow = [askStub("studio", "t1", "r5", "permission", shown)];
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  await closeToast();
  await page.click('[data-act="home"]');                                                           // екран «Задачі»: панелі нема, запит тієї ж задачі — свіжий
  asksNow = [askStub("studio", "t1", "r4")];
  await poll(page);
  await toastIs(UK.agmAskPerm("Задача t1"));
  assert.deepEqual(page.__errors, []);
});

test("9: застарілий токен зупиняє опит запитів: один тост «Оновити сторінку», запитів більше нема, число запитів знято з Dock-бейджа, а рядок середовища в налаштуваннях не висить на «Перевіряю…»", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1"]);
  await spyBadge(page);
  let dead = false, n = 0;
  await page.route(/\/api\/agent\/asks$/, (route) => {
    n += 1;
    return dead ? route.fulfill({ status: 403, json: { ok: false, error: "ui-token" } })
      : route.fulfill({ json: { ok: true, asks: [askStub("studio", "t2", "r2"), askStub("studio", "t3", "r3", "ask")] } });
  });
  await poll(page);
  await page.waitForFunction(() => window.__badge.at(-1) === 2, null, { timeout: 15000 });         // два запити: у Dock число
  dead = true;                                                                                     // канвас перезапущено: токен застарів
  await page.route(/\/api\/agent\/runtime(\?fresh=1)?$/, (route) => route.fulfill({ status: 403, json: { ok: false, error: "ui-token" } }));
  const before = n;
  await poll(page);
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, UK.agmErrToken, { timeout: 15000 });
  const after = n;
  assert.ok(after - before >= 1 && after - before <= 2, `запитів до зупинки: ${after - before}`);
  assert.equal(await badgeNow(page), "clear", "число запитів знято з бейджа: опит, що його годував, більше не прийде");
  await page.waitForTimeout(11000);                                                                // два періоди опиту
  assert.equal(n, after, "після застарілого токена опит мовчить");
  assert.equal(await page.locator(".ds-toast").count(), 1, "тост один");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "failed", null, { timeout: 15000 });
  assert.equal(await page.locator('.set-main .set-row [data-agm-act="rt-recheck"]').count(), 1, "замість вічного «Перевіряю…» — «Перевірити знову»");
  assert.deepEqual(page.__errors, []);
});

test("10: агент у вікні дизайнера (удар MCP) — біля кнопки відправки з'являється попередження, а хід не блокується", async (t) => {
  const { server, page } = await boot(t, EXTERNAL_PORT_BASE, "turn_text");
  await openInside(page);
  assert.doesNotMatch(await send(page).evaluate((e) => e.outerHTML), /у вашому вікні/);
  const hb = mcpCall(server, "heartbeat", { task: "t1", status: "in_progress", phase: "design" });
  assert.equal(hb.isError, undefined, hb.content?.[0]?.text);
  await page.waitForFunction(() => /у вашому вікні/.test(document.querySelector('#agent-panel [data-agm-act="send"]')?.outerHTML ?? ""), null, { timeout: 20000 });
  await typeAndSend(page, "все одно відправ");
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("11: «Зовні» під час ходу не зупиняє його; повернення в «Тут» показує працюючий чат", async (t) => {
  const { page } = await boot(t, MIDWAY_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-work").length === 0);
  const view = await api(page, "t1", "GET", "batch");
  assert.ok(view.turns.some((x) => x.state === "running"), "сервер тримає хід живим");
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await working(page).waitFor({ timeout: 20000 });
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForSelector(`${P} .agc-turn`, { timeout: 20000 });
  assert.deepEqual(page.__errors, []);
});

test("12: видалення задачі з ходом, що йде — хід зупинено, нащадків підробного `claude` не лишилось, відповідь успішна", async (t) => {
  const { server, page } = await boot(t, DELETE_PORT_BASE, "long", ["t1", "t2"]);
  await openInside(page);
  await typeAndSend(page, "працюй");
  await working(page).waitFor({ timeout: 20000 });
  assert.equal(kids(server).length, 1, "`claude` працює");
  const del = await page.evaluate(async () => (await fetch("/api/task-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "t1" }) })).json());
  assert.equal(del.ok, true, JSON.stringify(del));
  const until = Date.now() + 15000;
  while (kids(server).length && Date.now() < until) await sleep(250);
  assert.equal(kids(server).length, 0, "після видалення задачі її агента нема");
});

/** Підміна відповідей оновлення. Об'єкт `u` міняється посеред тесту: `boot` (інший = новий процес), `noBoot`, `idle` (слово сервера про застосування), `post` (відповідь маршрутів оновлення), `status`. */
const updState = (o = {}) => ({ boot: "stub-boot", noBoot: false, idle: { state: "waiting", code: null }, post: { ok: true, waiting: true, back: [] }, ...o });
async function stubUpdate(page, u) {
  await page.route("**/api/update", (route) => (route.request().method() === "GET"
    ? route.fulfill({ json: { ok: true, current: "0.43.1", latest: "99.0.0", available: true, state: "ok", reason: "", checked_at: 1760000000, blocked: "busy", ...(u.noBoot ? {} : { boot: u.boot }), restart_failed: false } })
    : route.continue()));
  await page.route(/\/api\/agent\/runtime\?busy=1$/, (route) => route.fulfill({ json: { ok: true, busy: 1, tasks: [{ space: "studio", task: "t1" }], idleUpdate: u.idle } }));
  await page.route(/\/api\/agent\/update-(when-idle|stop)$/, (route) => route.fulfill({ status: u.status ?? 200, json: u.post }));
}
async function openUpdate(page, u) {
  await stubUpdate(page, u);                                                                       // ПІСЛЯ завантаження оболонки: з перехопленням запитів навігація втрачає токен UI
  await page.evaluate(() => window.__dcWhatsNewCheck());                                           // той самий опит оновлення, що й на старті
  await page.waitForSelector("#tabs .upd-pill", { timeout: 20000 });
  await page.click("#tabs .upd-pill");
  const form = page.locator(".cv-ask-pop form.up");
  await form.waitFor({ timeout: 15000 });
  return form;
}
/** Скільки разів наглядач читав легке `runtime?busy=1` (його одне читання на крок). */
const lightGets = (page) => { const c = { n: 0 }; page.on("request", (r) => { if (r.method() === "GET" && /\/api\/agent\/runtime\?busy=1$/.test(r.url())) c.n += 1; }); return c; };
const refusedText = (code) => UK[`upCode_${code}`];                                              // лише речення: команду, на яку воно посилається, діалог малює окремим елементом

test("13: оновлення стоїть на агентах — число задач, безпечна дія першою, «Оновити, коли закінчать» закриває діалог, хід не зупинено, відмова сервера показується текстом і наглядач зупиняється", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  assert.equal((await form.locator(".up-why").textContent()).trim(), UK.upAgents_why(1), "число задач з легкого `runtime?busy=1`");
  const acts = await form.locator("[data-up-act]").evaluateAll((els) => els.map((e) => [e.dataset.upAct, e.className, e.type]));
  assert.deepEqual(acts.map((a) => a[0]), ["idle", "stop"], "безпечна дія першою");
  assert.match(acts[1][1], /cv-ask-danger/);
  assert.equal(await form.locator('button[data-a="ok"]').isVisible(), false, "глуха «Оновити» схована");
  assert.equal(await form.locator("[data-agm-act]").count(), 0, "діалог не пропонує відправки: хаб відмовляє в ній, поки оновлення застосовується");
  const [fb, sb] = [await form.boundingBox(), await form.locator('[data-up-act="stop"]').boundingBox()];
  assert.ok(sb.x >= fb.x && sb.x + sb.width <= fb.x + fb.width + 1, "кнопки не вилазять за картку");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/update-/.test(r.url())) posts.push(new URL(r.url()).pathname); });
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  assert.deepEqual(posts, ["/api/agent/update-when-idle"]);
  assert.equal(await toastText(page).textContent(), UK.upAgents_waiting);
  assert.ok((await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running"), "хід досі йде");
  const gets = lightGets(page);
  u.idle = { state: "failed", code: "dirty" };                                                     // сервер не зміг застосувати: наглядач каже це текстом
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  const seen = gets.n;
  await page.waitForTimeout(7000);
  assert.ok(gets.n - seen <= 1, "після результату наглядач зупиняється");
  assert.deepEqual(page.__errors, []);
});

test("14: те саме, але з'явився новий процес — сторінка САМА не перезавантажується, є тост «Оновити сторінку», клік перезавантажує", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  await page.evaluate(() => { window.__marker = 1; });
  u.boot = "new-boot";
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, UK.agmErrToken, { timeout: 15000 });
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').textContent(), UK.agmReload);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__marker), 1, "сторінка сама не перезавантажена: у полі міг бути текст");
  await Promise.all([page.waitForEvent("load"), page.locator('.ds-toast [data-ds-toast="action"]').click()]);
  assert.equal(await page.evaluate(() => window.__marker), undefined, "клік перезавантажив сторінку");
});

test("15: «Зупинити й оновити» відмовлено сервером — текст коду в діалозі, текст черги вже в полі й зник зі сховища", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ status: 409, post: { ok: false, code: "dirty" }, idle: { state: "failed", code: "dirty" } });
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="stop"]').click();                                              // відмова ДО зупинки (409): речення коду в діалозі, нічого не повернулось і не лежить
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  assert.equal(await form.locator("[data-up-fail-cmd] code").textContent(), "git stash", "команда — окремим елементом, не в реченні");
  assert.equal(await form.locator("[data-up-fail-cmd] [data-copy]").getAttribute("data-copy"), "git stash");
  assert.doesNotMatch(await form.locator("[data-form-error]").textContent(), /git stash/);
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null);
  assert.equal(await field(page).inputValue(), "");
  u.status = 200; u.post = { ok: true, waiting: false, back: [{ space: "studio", task: "t1", text: "другий у черзі" }] };   // тепер сервер зупинив чергу, а застосування потім відмовило
  const posted = page.waitForRequest((r) => r.method() === "POST" && /\/api\/agent\/update-stop$/.test(r.url()));
  await form.locator('[data-up-act="stop"]').click();
  await posted;
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 15000 });
  assert.match(await field(page).inputValue(), /другий у черзі/, "текст черги повернувся в поле живої задачі, не чекаючи перезавантаження");
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  assert.equal(await form.locator("[data-up-fail-cmd]").count(), 1, "команда відмови одна: нова дія зняла стару й показала свою");
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "сторінка лишилась — зі сховища текст зник");
  assert.equal(await form.isVisible(), true, "діалог лишився відкритим");
  assert.deepEqual(page.__errors, []);
});

test("16: «Зупинити й оновити», новий процес — текст у полі одразу, у сховищі до перезавантаження й у полі своєї задачі після нього", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ post: { ok: true, waiting: false, back: [{ space: "studio", task: "t1", text: "другий у черзі" }] } });
  const form = await openUpdate(page, u);                                                          // діалог відкрито в `waiting`: оновлення, що вже пішло далі, дій не показує (K2)
  await page.evaluate(() => {                                                                      // діалог закривається одразу після останнього статусу: записуємо, що вписано в `[data-up-status]`
    window.__upStatus = [];
    new MutationObserver((recs) => { for (const r of recs) if (r.target.matches?.("[data-up-status]")) for (const n of r.addedNodes) window.__upStatus.push(n.textContent); }).observe(document.body, { subtree: true, childList: true });
  });
  await form.locator('[data-up-act="stop"]').click();
  u.idle = { state: "restarting", code: null };                                                    // після кліку сервер уже за межами `waiting`
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 10000 });
  assert.match(await page.evaluate(() => localStorage.getItem("deai.agentBack") ?? ""), /другий у черзі/, "поки перезавантаження попереду, текст лежить і в сховищі");
  await page.evaluate(() => { window.__marker = 1; });
  await sleep(1500); u.boot = "new-boot";                                                          // діалогове очікування бачить новий процес: сторінку сам НЕ перезавантажує, а ставить той самий тост «Оновити сторінку», що й наглядач
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, UK.agmErrToken, { timeout: 20000 });
  const said = await page.evaluate(() => window.__upStatus);
  assert.ok(!said.includes(UK.upDone), `діалог не каже, що перезавантажує сторінку, якої він не перезавантажує: ${JSON.stringify(said)}`);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__marker), 1, "сторінка сама не перезавантажена");
  assert.match(await page.evaluate(() => localStorage.getItem("deai.agentBack") ?? ""), /другий у черзі/, "текст лежить у сховищі до перезавантаження, яке робить людина");
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), page.locator('.ds-toast [data-ds-toast="action"]').click()]);
  await waitBarReady(page, 15000);
  await page.locator(COUNTER).click();
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 20000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "новий контролер забрав текст");
  assert.deepEqual(page.__errors, []);
});

test("17: охоронці — без свіжого boot запиту нема; справжні маршрути відмовляють (409), нічого не зупиняють, а `update-apply` не відповідає 202", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/update-/.test(r.url())) posts.push(r.url()); });
  u.noBoot = true;                                                                                 // свіжого boot нема
  await form.locator('[data-up-act="idle"]').click();
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, UK.upErrNoAnswer, { timeout: 15000 });
  assert.deepEqual(posts, [], "без свіжого boot запит оновлення не йде");
  await page.click('.cv-ask-pop [data-a="cancel"]');
  await page.unrouteAll({ behavior: "ignoreErrors" });                                             // далі — СПРАВЖНІ маршрути ізольованого сервера
  for (const route of ["update-stop", "update-when-idle"]) {
    const r = await apiRaw(page, null, "POST", route);
    assert.equal(r.status, 409, `${route}: ${JSON.stringify(r.body)}`);
    assert.equal(typeof r.body.code, "string");
  }
  assert.ok((await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running"), "відмова не зупинила хід");
  const applied = await page.evaluate(async (tokenSrc) => {
    const res = await fetch("/api/update-apply", { method: "POST", headers: { "Content-Type": "application/json", "X-Deai-UI": new Function(`return (${tokenSrc})()`)() }, body: "{}" });
    return { status: res.status, body: await res.json().catch(() => null) };
  }, tokenOf.toString());
  assert.notEqual(applied.status, 202, `update-apply: ${JSON.stringify(applied.body)}`);
  assert.notEqual(applied.body?.ok, true);
  assert.deepEqual(page.__errors, []);
});

test("18: «Режим агента» в налаштуваннях — читається при вході й кліку; спізніла відповідь не затирає свіжу; рядок не перемальовується, поки нічого не змінилось; при повторному вході перечитується", async (t) => {
  const { page } = await boot(t, SETTINGS_PORT_BASE, "turn_text");
  await page.evaluate(() => localStorage.setItem("deai.settingsSec", "agent"));                    // розділ памʼятається: вхід у налаштування сам читає середовище (розділ береться зі сховища один раз, при завантаженні)
  await page.reload();
  await waitBarReady(page, 15000);                                                                 // і перезавантаження, і очікування — ДО `page.route`: читання при завантаженні не з'їдає `slowFirst`
  let phase = "ready", slowFirst = true, calls = 0, warn = null;
  const snap = (state) => ({ ok: true, busy: 0, state, ready: state === "ready", ...(warn ? { warning: warn } : {}), claude: { found: state !== "no-claude", path: "/x/claude", version: "9.9.9", tested: warn ? "2.1.0" : "9.9.9" }, auth: { state: state === "not-logged-in" ? "logged-out" : "logged-in", method: null } });
  await page.route(/\/api\/agent\/runtime(\?fresh=1)?$/, async (route) => {
    calls += 1;
    if (slowFirst && route.request().url().includes("fresh=1")) {                                  // вхід у налаштування: повільна СТАРА відповідь «не знайдено»
      slowFirst = false;
      await sleep(2500);
      return route.fulfill({ json: snap("no-claude") });
    }
    return route.fulfill({ json: snap(phase) });
  });
  const entry = page.waitForRequest((r) => /\/api\/agent\/runtime\?fresh=1$/.test(r.url()));     // `loadConn` дивиться на розділ лише ПІСЛЯ `await loadSpaces()`: швидкий клік по «mods» пропустив би читання при вході
  await page.click('[data-act="settings"]');                                                       // читання №1 (вхід із памʼятним розділом «Режим агента»): затримане
  await entry;                                                                                     // читання №1 уже пішло: лише тепер міняємо розділ
  await page.click('.set-nav [data-v="mods"]');
  await page.click('.set-nav [data-v="agent"]');                                                   // читання №2 (клік по розділу): одразу «готово»
  const row = rtRow(page);
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "ready", null, { timeout: 1500 });   // читання №2 — одразу; повільне №1 ще в дорозі
  await page.waitForTimeout(3300);                                                                 // повільна старша відповідь уже прийшла
  assert.equal(await row.getAttribute("data-state"), "ready", "спізніла відповідь не затирає свіжу");
  assert.match(await row.textContent(), /9\.9\.9/);
  await row.evaluate((e) => { e.dataset.mark = "1"; });
  const at = calls;
  await row.locator('[data-agm-act="rt-recheck"]').click();                                        // «Перевірити знову»: читання є, а стан той самий — рядок не перемальовується
  await sleep(1200);
  assert.ok(calls > at, "кнопка «Перевірити знову» читає ще раз");
  assert.equal(await row.getAttribute("data-mark"), "1", "стан не змінився — рядок не перемальовується");
  phase = "not-logged-in";
  await row.locator('[data-agm-act="rt-recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "not-logged-in", null, { timeout: 10000 });
  await page.click('[data-act="settings"]');                                                       // вийти з налаштувань
  await page.waitForSelector(".set-nav", { state: "hidden" });
  phase = "no-claude";
  await page.click('[data-act="settings"]');                                                       // знову: розділ памʼятається, кліку по ньому нема — перечитується сам при вході
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "no-claude", null, { timeout: 10000 });
  const warnLine = page.locator(".set-main .set-row .agc-rt__warn");
  assert.equal(await warnLine.count(), 0, "без `warning` рядка нема");
  warn = "newer"; phase = "ready";                                                                  // знімок A1: `claude` новіший за перевірений — тихе попередження, відправка не заблокована
  await rtRow(page).locator('[data-agm-act="rt-recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row .agc-rt__warn"), null, { timeout: 10000 });
  assert.equal(await warnLine.textContent(), UK.agmRtWarnNewer("9.9.9", "2.1.0"));
  assert.equal(await rtRow(page).getAttribute("data-state"), "ready", "попередження не міняє стан");
  assert.equal(await warnLine.locator("button").count(), 0, "у попередження нема кнопок");
  assert.deepEqual(page.__errors, []);
});

test("19: піни пачки позначені `inBatch` для зовнішнього агента й не лічаться «очікує агента» в трьох рядках стану; вийняті з пачки — повертаються", async (t) => {
  const { server, page } = await boot(t, RESULTS_PORT_BASE, "long");
  await openInside(page);
  await addPin(page, "Перша правка", 60);
  await persisted(page, "Перша правка");
  await page.locator(`${P} [data-agm-act="batch-remove"]`).first().waitFor({ timeout: 15000 });
  const inBatch = () => mcpCall(server, "comments", {}).structuredContent?.comments ?? JSON.parse(mcpCall(server, "comments", {}).content[0].text).comments;
  const line2 = async () => {
    const res = await fetch(`${server.url}/api/agent-state/claude/prompt/studio`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: "s-live", prompt: "x" }) });
    return (await res.json()).hookSpecificOutput.additionalContext.split("\n")[1] ?? "";
  };
  const pin = () => inBatch().find((c) => String(c.text).includes("Перша"));
  assert.equal(pin().inBatch, true, "агент канваса веде пін: зовнішній лишає його");
  assert.match(await line2(), /^Nothing is waiting for you in this task/, "пін у пачці не лічиться очікуваним");
  const id = pin().id;
  const out = await api(page, "t1", "POST", "batch", { remove: [id] });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(pin().inBatch, false, "вийнятий з пачки пін знову доступний зовнішньому агентові");
  assert.doesNotMatch(await line2(), /^Nothing is waiting for you in this task/, "…і знову лічиться очікуваним");
  assert.deepEqual(page.__errors, []);
});

test("20: «Режим агента»: читання не вдалось без знімка — «Стан невідомий» і «Перевірити знову»; вхід не виконано — команда входу й «Скопіювати команду», що кладе в буфер ТУ САМУ команду, що й панель", async (t) => {
  const { page, context } = await boot(t, SETTINGS_PORT_BASE, "long");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  let fail = true;
  await page.route(/\/api\/agent\/runtime(\?fresh=1)?$/, (route) => (fail ? route.abort()
    : route.fulfill({ json: { ok: true, busy: 0, state: "not-logged-in", ready: false, claude: { found: true, path: "/x/claude", version: "9.9.9", tested: "9.9.9" }, auth: { state: "logged-out", method: null } } })));
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "failed", null, { timeout: 15000 });
  assert.equal(await page.locator('.set-main .set-row [data-agm-act="rt-recheck"]').count(), 1, "«Перевірити знову» є");
  assert.match(await rtRow(page).textContent(), new RegExp(UK.agmRtUnknown));
  fail = false;
  await page.locator('.set-main .set-row [data-agm-act="rt-recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "not-logged-in", null, { timeout: 15000 });
  assert.match(await rtRow(page).textContent(), new RegExp(LOGIN_CMD), "команда входу видна");
  assert.deepEqual(await rtRow(page).locator("[data-agm-act]").evaluateAll((els) => els.map((e) => e.dataset.agmAct)), ["rt-copy", "rt-recheck"]);
  await page.locator('.set-main .set-row [data-agm-act="rt-copy"]').click();
  await page.waitForFunction((txt) => document.getElementById("cv-toast")?.textContent?.includes(txt), UK.upCopied, { timeout: 10000 });
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), LOGIN_CMD, "та сама команда, що в панелі");
  assert.deepEqual(page.__errors, []);
});

test("21: наглядач оновлення — ручний перезапуск має свій текст; повторне «Оновити, коли закінчать» не множить опити", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState();
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  await page.click("#tabs .upd-pill");                                                             // діалог знову: друге «Оновити, коли закінчать» наглядача не плодить
  await page.locator(".cv-ask-pop form.up").waitFor({ timeout: 15000 });
  await page.locator('.cv-ask-pop [data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  const gets = lightGets(page);
  await page.waitForTimeout(7000);
  assert.ok(gets.n <= 3, `один наглядач опитує раз на 3 с: ${gets.n} за 7 с`);
  u.idle = { state: "manual-restart", code: null };
  const manualToast = (txt) => page.waitForFunction((x) => [...document.querySelectorAll(".ds-toast__text")].some((e) => e.textContent === x), txt, { timeout: 15000 });
  await manualToast(UK.upRestartManual);
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  await page.click("#tabs .upd-pill");                                                             // сервер досі каже `manual-restart`: діалог не пропонує жодної дії й каже «перезапустіть вручну» (K2, пункт 1 «must honour»)
  const blocked = page.locator(".cv-ask-pop form.up");
  await blocked.waitFor({ timeout: 15000 });
  assert.equal(await blocked.locator("[data-up-act]:not([hidden])").count(), 0, "після ручного перезапуску дій оновлення нема");
  assert.equal(await blocked.locator('button[data-a="ok"]:not([hidden])').count(), 0);
  assert.equal((await blocked.locator(".up-why").textContent()).trim(), UK.upRestartManual, "речення заблокованого діалогу");
  await page.click('.cv-ask-pop [data-a="cancel"]');
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  u.idle = { state: "waiting", code: null };                                                       // сервер знову чекає: діалог знову пропонує дії
  await page.click("#tabs .upd-pill");                                                             // наглядач уже сказав своє й завершився: третє «Оновити, коли закінчать» запускає НОВОГО
  await page.locator(".cv-ask-pop form.up").waitFor({ timeout: 15000 });
  await page.locator('.cv-ask-pop [data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  u.idle = { state: "manual-restart", code: null };
  await manualToast(UK.upRestartManual);                                                           // новий наглядач знову читає слово сервера й каже те саме
  assert.deepEqual(page.__errors, []);
});

test("22: інші слова сервера — `restarting` має речення в діалозі; відмова з невідомим кодом дає ОДНЕ загальне речення БЕЗ коду; `restart-failed` дає «перезапустіть вручну» і ховає дії", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "long");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ post: { ok: true, waiting: false, back: [] } });
  const form = await openUpdate(page, u);                                                          // діалог відкрито в `waiting` (K2: далі за `waiting` дій нема)
  await form.locator('[data-up-act="idle"]').click();
  u.idle = { state: "restarting", code: null };                                                    // після кліку сервер застосовує оновлення
  await page.waitForFunction((txt) => document.querySelector("[data-up-status]")?.textContent === txt, UK.upIdleRestarting, { timeout: 15000 });
  u.idle = { state: "failed", code: "brand-new-code" };                                            // код, якого інтерфейс не знає: загальне речення, код не друкується
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, UK.upIdleFailed, { timeout: 15000 });
  assert.doesNotMatch(await page.locator("[data-form-error]").textContent(), /brand-new-code/);
  assert.equal(await form.isVisible(), true, "діалог лишився відкритим");
  u.idle = { state: "failed", code: "restart-failed" };                                            // оновлення на диску, перезапуск не вдався: ручний перезапуск
  await form.locator('[data-up-act="idle"]').click();
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, UK.upRestartManual, { timeout: 15000 });
  assert.equal(await form.locator("[data-up-act]:not([hidden])").count(), 0, "дії оновлення сховано");
  assert.equal(await form.locator('button[data-a="ok"]:not([hidden])').count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("23: «Зупинити» і відразу нова відправка — старий `claude` пішов, новий стартує з `--resume` тієї ж сесії, кожна відправка дійшла один раз", async (t) => {
  const fake = fakeWithLog("long");
  const { server, page } = await boot(t, STOP_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  assert.equal(pidsOf(server).length, 1, "`claude` працює");
  const old = pidsOf(server)[0];
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-turn").length >= 1, null, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-turn`).last().textContent(), /Зупинено/, "хід закінчився текстом «Зупинено»");
  await working(page).waitFor({ state: "detached", timeout: 10000 });
  const until = Date.now() + 15000;
  while (pidsOf(server).includes(old) && Date.now() < until) await sleep(250);
  assert.equal(pidsOf(server).includes(old), false, "процес зупиненого ходу пішов");
  await typeAndSend(page, "другий");                                                               // та сама розмова: новий процес
  await working(page).waitFor({ timeout: 20000 });
  const now = pidsOf(server);
  assert.equal(now.length, 1);
  assert.notEqual(now[0], old, "це новий процес, не старий");
  const starts = fake.rows("argv").map((r) => r.msg);
  assert.equal(starts.length, 2, "два запуски `claude`");
  assert.equal(starts[0].includes("--resume"), false, "перший — нова розмова");
  const at = starts[1].indexOf("--resume");
  assert.ok(at >= 0 && /^[0-9a-f-]{36}$/.test(starts[1][at + 1]), `другий запуск продовжує сесію першого: ${starts[1].join(" ")}`);
  assert.equal(fake.rows("user").length, 2, "кожна відправка дійшла до `claude` один раз");
  await page.locator(`${P} [data-agm-act="cancel"]`).click();
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-turn").length >= 2, null, { timeout: 20000 });
  assert.match(await page.locator(`${P} .agc-turn`).last().textContent(), /Зупинено/, "і другий хід — «Зупинено»");
  assert.deepEqual(page.__errors, []);
});

test("24: два вікна одного канваса — картка дозволу в обох, друге вікно перезавантажено посеред ходу й нічого не відправило, відповідь в одному закриває картку в другому, потік один на завантаження, відправка пішла один раз", async (t) => {
  const fake = fakeWithLog("perm_write");
  const { server, page: a, context } = await boot(t, MIDWAY_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  const streams = { a: 0, b: 0 };
  const watch = (p, k) => p.on("request", (r) => { if (/\/api\/agent\/events\?/.test(r.url())) streams[k] += 1; });
  watch(a, "a");
  await openInside(a);
  await typeAndSend(a, "пиши");
  const open = (p) => p.locator(`${P} .agc-card--perm:not(:has(.agc-card__done))`);
  await open(a).first().waitFor({ timeout: 25000 });
  const request = await open(a).first().getAttribute("data-request");
  const b = await context.newPage();                                                               // друге вікно того ж канваса (той самий контекст: той самий localStorage)
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  watch(b, "b");
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await openInside(b);
  await open(b).first().waitFor({ timeout: 25000 });
  assert.equal(await open(b).first().getAttribute("data-request"), request, "та сама картка в обох вікнах");
  assert.equal(await b.locator(`${P} .agc-card--perm`).count(), 1, "у другому вікні картка одна (рядок чату й повтор потоку не множать її)");
  assert.deepEqual([streams.a, streams.b], [1, 1], "один потік подій на вікно");
  streams.b = 0;                                                                                   // потоки рахуємо на завантаження сторінки: після перезавантаження B — його новий потік
  await b.reload();                                                                                // ход A ще йде: B не мусить ні відновити й відправити чужий текст (`deai.agentBack`), ні відправити щось сам
  await waitBarReady(b, 15000);
  await openInside(b);
  await open(b).first().waitFor({ timeout: 25000 });
  assert.equal(await open(b).first().getAttribute("data-request"), request, "після перезавантаження B та сама картка");
  assert.equal(streams.b, 1, "одне завантаження B — один потік");
  assert.equal(fake.rows("user").length, 1, "перезавантаження B нічого не відправило");
  await open(a).first().locator('[data-option="allow_once"]').click();
  await b.locator(`${P} .agc-card--perm[data-request="${request}"] .agc-card__done`).waitFor({ timeout: 15000 });   // відповідь у вікні A закрила картку у вікні B
  for (const p of [a, b]) await p.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 25000 });
  assert.equal(fake.rows("user").length, 1, "відправка пішла один раз: друге вікно (і після перезавантаження) нічого не відправляло");
  await b.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-turn").length >= 1, null, { timeout: 20000 });   // B показує результат ходу, не відправляючи
  assert.deepEqual([streams.a, streams.b], [1, 1], "потоки не перевідкривались");
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

test("25: другий чат у задачі, де йде хід, стає в чергу за ним — рядок називає перший чат; коли перший хід зупинено, другий стартує сам", async (t) => {
  const { page } = await boot(t, SLOTS_PORT_BASE, "long");
  await openInside(page);
  const c1 = await api(page, "t1", "POST", "chat", { action: "new" });
  const s1 = await api(page, "t1", "POST", "send", { text: "перший чат", chat: c1.chat.id });
  assert.equal(s1.ok, true, JSON.stringify(s1));
  // Передумова: другий чат стає в чергу за ХОДОМ, ЩО ВЖЕ ЙДЕ. У вікні старту сховище ще каже `queued`, і друга відправка зливається в цей хід (гонка хаба, її виправлено окремо).
  const until = Date.now() + 15000;
  let started = false;
  while (Date.now() < until && !started) {
    started = (await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running" && x.chat === c1.chat.id);
    if (!started) await sleep(100);
  }
  assert.ok(started, "перший хід чату мав стати running за 15 с");
  const c2 = await api(page, "t1", "POST", "chat", { action: "new" });
  assert.notEqual(c2.chat.id, c1.chat.id);
  const s2 = await api(page, "t1", "POST", "send", { text: "другий чат", chat: c2.chat.id });
  assert.equal(s2.ok, true, JSON.stringify(s2));
  const view = await api(page, "t1", "GET", "batch");
  const queued = view.turns.find((x) => x.state === "queued");
  assert.ok(queued, JSON.stringify(view.turns));
  assert.equal(queued.reason, "task", "причина — задача зайнята, а не вільних місць нема");
  assert.equal(queued.waitingFor.chat, c1.chat.id, "чекає чат, чий хід тримає задачу");
  await page.reload();                                                                             // поточний чат — другий: панель читає його чергу з пачки
  await waitBarReady(page, 15000);
  await openInside(page);
  const queue = page.locator(`${P} .agc-queue`);
  await queue.waitFor({ timeout: 20000 });
  assert.match(await queue.locator(".agc-queue__why").textContent(), /^Чекає: у чаті «[^»]+» агент ще працює$/, "рядок називає чат");
  assert.equal(await working(page).count(), 0, "другий хід ще не працює");
  const stopped = await api(page, "t1", "POST", "cancel", {});
  assert.equal(stopped.ok, true);
  await working(page).waitFor({ timeout: 30000 });
  await queue.waitFor({ state: "detached", timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
```

- [ ] **Step 2: Run the suite** (one heavy process at a time; about ten minutes)

Run: `iso node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-flows.test.mjs 2>&1 | grep -E "^(not )?ok|^# (pass|fail)"`

Expected: 26 lines `ok` (tests 1–25 and the isolation guard, registered LAST so it compares after every test has run), `# fail 0`. Run it three times: a flaky test is a defect. Then A3's own live files with this plan applied, one file at a time: `iso node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs` must end `# pass 37` (36 numbered tests plus the guard; tests 27 and 28 are the ones this plan's poll touches), then `agent-shell` and `agents-md`.

Then the whole live suite, one file at a time, on two `git archive` exports: the baseline and the head. The baseline is MEASURED, here and now, on the tree before this plan (A1, A2 and A3 implemented: the commit recorded in Task 0 Step 1), never copied from a list; the head is this plan applied and committed. There is no `git worktree add`: an export needs no git state, and the working tree stays free for the mutation runs.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
live_all() { for f in tests/live/*.test.mjs; do iso node --test --test-concurrency=1 --import ./tests/live/_env.mjs "$f" 2>&1 | grep -E "^not ok" | sed "s|^|$f: |"; done; }
for pair in "base:$(cat "$MUT/a4-base.sha")" "head:HEAD"; do
  name="${pair%%:*}"; rev="${pair#*:}"; mkdir -p "$MUT/$name"
  git archive "$rev" | tar -x -C "$MUT/$name"
  ln -sfn "$PWD/node_modules" "$MUT/$name/node_modules"
done
(cd "$MUT/base" && live_all) > "$MUT/live-base.txt"
(cd "$MUT/head" && live_all) > "$MUT/live-with.txt"
```

The whole suite runs once on each export, one file at a time (the two runs never overlap: the live suite is timing-sensitive). Criterion: NO test goes from pass to fail. A test that fails on both trees is baseline drift and is only recorded; a failure seen ONLY on the head is re-run alone, twice, on both trees before it counts (a failure that disappears alone is a flake of the whole run, a failure that stays on the head only is a defect). Record both failing lists in the release notes for the owner. (For orientation only, measured on 14.12.2026 on a baseline of this repository: twenty legacy files had failing tests, namely `canvas`, `commenter-shot-local`, `comments-panel`, `flow-comments`, `flow-edits`, `flow-mode`, `flow-walk`, `frame-nav-commenter`, `gitlab-pull-older`, `island-wave4`, `iterations-list`, `pin-click-scroll`, `pin-tools`, `settings-nav`, `spaces`, `tabs`, `tasks-home`, `teams-mute`, `update-apply` and `update`; the list is an expectation to compare, never a list to copy.)

- [ ] **Step 3: Port guard and the live mutations**

Run: `iso node --test tests/live-ports.test.mjs`

Expected: both tests pass.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
iso python3 -B "$MUT/mutate.py" fake-hold-returns-at-once fake-hold-no-wait-ends-turn
iso python3 -B "$MUT/mutate.py" live
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line. The live rows are the `app-*` glue rows of Tasks 2, 3 and 5 and two rows of this task: `app-dialog-idle-blocks-ignored` (test 21: the dialog opened at `manual-restart` shows no action) and `app-dialog-installed-text` (test 16: the dialog never writes `upDone`). The old row `app-ask-title-ignores-list-space` is RETIRED (see Appendix A): its target became dead code behind the early return of `agmAskTitle`.

- [ ] **Step: Commit**

```bash
git add -- tests/live/agent-flows.test.mjs tests/live/agent-mode.test.mjs tests/fixtures/claude/scenarios.py tests/fixtures/claude/fake_claude.py tests/test_fake_claude.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): end-to-end live suite for agent mode (spec A9)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/claude/scenarios.py tests/fixtures/claude/fake_claude.py tests/test_fake_claude.py tests/live/agent-flows.test.mjs tests/live/agent-mode.test.mjs
```

## Task 7: Stage A release prep

**Scope, said plainly.** Stages A and B ship together as one minor release (≈0.44.0, spec A10): the owner's value is the island send flow. So this task does NOT bump the version, does NOT add a `0.44.0` entry to `app/whats-new.json`, does NOT touch the README status line or roadmap and makes NO release commit: those belong to the LAST task of the stage B plan, which merges the `[Unreleased]` bullets written here with its own. This task prepares stage A for that: the CHANGELOG bullets of stage A under `## [Unreleased]` (the release script `release.py` of the stage B plan refuses to run twice, so the bullets must already be where it expects them), a guard that keeps `app/whats-new.json` in ascending order (the next release appends at the END, and the old guard `Object.keys(DATA).at(-1) === "0.44.0"` would have gone red as soon as 0.45.0 was appended), ONE hand checklist (the checks that only the real `claude` can answer: the contract of plan A1 and the few behaviours the fake cannot prove) and the gates of everything stage A added. Nothing is installed by stage A, so there is no licence line and no adapter anywhere (a guard test of this task keeps the stage free of the words).

**Files:** Modify `CHANGELOG.md`, `tests/whats-new-data.test.mjs`; Create `tests/agent-stage-a-scope.test.mjs`.

**Dedicated reviewer:** yes — release content, the scope guard and the hand checklist.

- [ ] **Step 1: The ordering guard first**

**Edit 45: `tests/whats-new-data.test.mjs`.**

Find (exactly once):

```js
test("whats-new.json: запис цієї партії (0.43.0) є", () => { assert.ok(DATA["0.43.0"], "нема запису 0.43.0"); });
```

Replace with:

```js
test("whats-new.json: запис цієї партії (0.43.0) є", () => { assert.ok(DATA["0.43.0"], "нема запису 0.43.0"); });

test("whats-new.json: файл — від старих до нових, версії строго зростають (новий запис дописується в КІНЕЦЬ)", () => {
  const keys = Object.keys(DATA);
  for (let i = 1; i < keys.length; i++) assert.ok(cmpVer(keys[i - 1], keys[i]) < 0, `${keys[i - 1]} має стояти перед ${keys[i]}`);
});
```

Run: `iso node --test tests/whats-new-data.test.mjs` — Expected: PASS (the data is ascending today; the guard exists so that a record added at the wrong end turns it red: mutation `whats-new-out-of-order`, run in Step 2).

- [ ] **Step 2: The scope guard of stage A**

Stage A is the first and the narrowest slice, and three things stay OUT of it on purpose: an adapter (the code runs the designer's own `claude`), the context ring with `/compact` (stage C: the spec draws it from `contextWindow` only when its size source is settled; if a ring is ever needed earlier it may use only `chat.usage` and `contextWindow`) and the old reload option of the client (`onStale` replaced it). One guard reads ALL the code of the app (every `.js`, `.mjs`, `.css`, `.html` and `.py` under `app/`, subfolders included, except `app/vendor` (foreign code) and `app/fonts`; `bin/*.py`; `package.json` and `package-lock.json`, because an adapter could arrive as a dependency) and fails when a word of those slips back in. Each pattern says where it is searched: `/compact`, the install route and the adapter names also in `.py`, the adapter name also in the package files, while auto-compact stays web-only, because `COMMANDS_ALLOWED` and `SLASH_ALLOWED` of the runtime legitimately contain `autocompact`. Every pattern has its own positive sample that the test must match (review I-3: a guard that catches nothing is worth nothing), the patterns accept the separators `-`, `_` and space (review I-2b), and the fast-mode check also covers `app/agent_*.py` (review M-7). Deliberately NOT guarded: `control_request` (`app/agent_stream.py` names it legitimately) and strings split in two (the guard stops honest scope creep, not an adversary).

Create `tests/agent-stage-a-scope.test.mjs`:

```js
// Охоронець стадії A: ні адаптера, ні встановлення, ні `/compact`, ні кільця контексту, ні давнього `reloadToken` у коді режиму агента (спека §8: кільце й `/compact` — стадія C; клієнт знає лише `onStale`).
// Дивиться на ВЕСЬ код застосунку: `app/**` (`.js`, `.mjs`, `.css`, `.html`, `.py`, з підтеками; пропускає лише `app/vendor` — чужий код — і `app/fonts` — шрифти), `bin/*.py` і `package.json` з `package-lock.json` (адаптер міг би прийти як залежність).
// Шаблони `/compact`, встановлення й адаптера шукаються й у `.py`; автостиснення — лише в веб-коді: `COMMANDS_ALLOWED` і `SLASH_ALLOWED` рантайму законно містять `autocompact`. Кожен шаблон має свій позитивний зразок: охоронець, що нічого не ловить, нічого не вартий.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const APP = new URL("../app/", import.meta.url);
const BIN = new URL("../bin/", import.meta.url);
const ROOT = new URL("../", import.meta.url);
const SKIP_DIRS = new Set(["vendor", "fonts"]);   // `app/vendor` — чужий код, `app/fonts` — шрифти: не код режиму агента
/** Усі файли з потрібними розширеннями під текою, з підтеками (крім `SKIP_DIRS`): `[мітка, текст]`, відсортовано. */
function walk(dir, label, exts) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) out.push(...walk(new URL(`${e.name}/`, dir), `${label}/${e.name}`, exts)); }
    else if (exts.some((x) => e.name.endsWith(x))) out.push([`${label}/${e.name}`, readFileSync(new URL(e.name, dir), "utf8")]);
  }
  return out;
}
const WEB = walk(APP, "app", [".js", ".mjs", ".css", ".html"]);
const PY = [...walk(APP, "app", [".py"]), ...walk(BIN, "bin", [".py"])];
const PKG = ["package.json", "package-lock.json"].map((f) => [f, readFileSync(new URL(f, ROOT), "utf8")]);
const SCOPES = { web: [WEB], code: [WEB, PY], all: [WEB, PY, PKG] };   // де шукати шаблон
const FORBIDDEN = [   // [шаблон, чому, де, позитивний зразок]
  [/\/compact/, "`/compact` не відправляється (стадія C)", "code", 'send("/compact")'],
  [/auto[-_ ]?compact/i, "перемикача автостиснення нема (стадія C)", "web", "const autoCompact = true;"],
  [/agc-ring/, "кільця контексту нема (стадія C)", "web", '<div class="agc-ring">'],
  [/rate[-_ ]?limit[-_ ]?meter/i, "лічильника ліміту нема (стадія C)", "web", "const rate_limit_meter = 1;"],
  [/skill[-_ ]?picker/i, "вибору скіла нема (стадія C)", "web", "const skill_picker = 1;"],
  [/runtime\/install/, "встановлення середовища нема: `claude` ставить дизайнер", "code", "_RT = '/api/agent/runtime/install'"],
  [/\brt[-_]?(install|update)\b/i, "кнопок «Встановити» й «Оновити» адаптера нема", "code", 'data-agm-act="rt_update"'],
  [/claude-(code|agent)-acp/, "адаптера нема", "all", '"@zed-industries/claude-code-acp": "^1"'],
  [/reload[-_ ]?token/i, "опція клієнта називається `onStale`", "web", "createClient({ reload_token: 1 })"],
];
const FAST = /\bfast\b|fastMode|fast_mode/i;

test("у коді стадії A немає адаптера, встановлення, `/compact`, кільця контексту, лічильника ліміту, вибору скіла й `reloadToken` (усюди, де цей шаблон має сенс)", () => {
  const names = (list) => list.map(([n]) => n);
  assert.ok(names(WEB).includes("app/agent-views.js") && names(WEB).includes("app/app.js"), "тест дивиться на правильну теку");
  assert.ok(names(PY).includes("app/agent_hub.py") && names(PY).includes("bin/deai-permission-mcp.py"), "і на `.py` обох тек");
  assert.ok(names(WEB).some((n) => /^app\/[^/]+\/[^/]+\.(js|mjs|css|html)$/.test(n)), "підтеки `app/` теж скануються");
  assert.ok(names(WEB).some((n) => n.endsWith(".html")), "і `.html`");
  assert.ok(!names(WEB).some((n) => n.startsWith("app/vendor/") || n.startsWith("app/fonts/")), "чужий код і шрифти пропущено");
  assert.deepEqual(names(PKG), ["package.json", "package-lock.json"]);
  for (const [re, why, where] of FORBIDDEN) for (const list of SCOPES[where]) for (const [name, src] of list) assert.doesNotMatch(src, re, `${name}: ${why}`);
});

test("кожен шаблон охоронця має позитивний зразок і ловить його", () => {
  for (const [re, why, , sample] of FORBIDDEN) assert.match(sample, re, why);
});

test("панель, налаштування й `app/agent_*.py` не мають швидкого режиму (його нема у `claude -p`; спека ще мала його від ACP)", () => {
  const read = (f) => WEB.find(([n]) => n === `app/${f}`)[1];
  const views = ["agent-views.js", "connections-view.js", "agent-mode.js", "agent-chat-model.js"].map(read).join("\n");
  assert.doesNotMatch(views, FAST);
  const agentPy = PY.filter(([n]) => /^app\/agent_[^/]*\.py$/.test(n));
  assert.ok(agentPy.length >= 5, "агентні `.py` знайдено");
  for (const [name, src] of agentPy) assert.doesNotMatch(src, FAST, name);
  for (const sample of ["fast", "const fastMode = 1", "fast_mode = True"]) assert.match(sample, FAST, sample);
});

test("`autocompact` у `.py` законний: його шаблон шукається лише в веб-коді, а `/compact` — і в `.py`", () => {
  const legit = "COMMANDS_ALLOWED = ('compact', 'autocompact')";
  for (const [re, , where] of FORBIDDEN) if (SCOPES[where].includes(PY)) assert.doesNotMatch(legit, re, `у \`.py\` законний рядок не ловиться: ${re}`);
  assert.ok(FORBIDDEN.some(([re, , where]) => re.test("autocompact") && where === "web"), "шаблон автостиснення — лише веб");
  assert.ok(FORBIDDEN.some(([re, , where]) => re.test('send("/compact")') && SCOPES[where].includes(PY)), "`/compact` у `.py` ловиться");
});
```

Run: `iso node --test tests/agent-stage-a-scope.test.mjs` — Expected: PASS.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
iso python3 -B "$MUT/mutate.py" scope-compact scope-adapter-install scope-ring scope-reload-token scope-fast-mode scope-install-route-py scope-adapter-name-py scope-compact-py scope-subdir scope-html scope-package-adapter scope-separator scope-fast-py whats-new-out-of-order
```

Expected: every line says `killed` (each `scope-*` row injects one forbidden word into one place the guard must see: `app/app.js`, `app/agent-views.js`, `app/agent_routes.py`, `app/agent_runner.py` (`scope-compact-py`, `scope-fast-py`), a subfolder file `app/pwa/icon-spec.mjs` (`scope-subdir`), `app/index.html` (`scope-html`), `package.json` (`scope-package-adapter`), a separator variant `skill_picker` (`scope-separator`) or `bin/deai-permission-mcp.py`; `whats-new-out-of-order` puts the oldest record under a newer version). Residual risk: a scope row that injects into prose could go red when that prose changes; then narrow the row, never weaken the guard.

- [ ] **Step 3: CHANGELOG bullets of stage A**

The bullets say only what the code does (dedicated review I-1, I-5 and the delta wordings W-1 to W-3). The guard bullet names the UI token that the agent routes the page calls need, the separate secret of the permission bridge of a running turn, the shell that hands the token only to a browser opening `/app/` itself, and says that it is not a wall against a local program that forges browser headers. Six user-visible behaviours that the first draft omitted sit in the existing bullets: the deleted conversation («Розмову вже не відкрити», «Видалити»), «Зняти з черги», «Завжди для цього» with the out-of-task warning, a mode or model changed mid-turn («з наступного ходу»), the chat that survives a restart of the canvas, and the tab dot. The limits (not on Windows yet; the Dock badge needs the installed app) are sentences of the intro, not a new `###` heading, so `release.py` and the notes parsers never meet an unknown heading.

**Edit 46: `CHANGELOG.md`.** A new `## [Unreleased]` section on top (the updater's release notes skip it: a section without a version and a date is not a release).

Find (exactly once):

```md
## [0.43.1] — 07.12.2026
```

Replace with:

```md
## [Unreleased]

Agent mode, the «Тут» way (stage A): the «Агент» panel can run Claude Code itself. Leave agent pins on the mockup, press send, and watch the agent work on them,
answer its questions and see, pin by pin, what came back. Deai runs your own `claude`, installs nothing and never touches your Claude login.
Not on Windows yet: there the panel says so and runs nothing. The Dock badge for waiting agents needs the installed app (the PWA); a plain browser tab does not show it.

### Додано
- **The «Тут» way in the «Агент» panel.** Two tabs in the panel head switch between «Тут» (the agent runs inside the canvas) and «Зовні» (today's panel,
  unchanged). A status line «Чат · Відкриті · В роботі · Готові» sits under the head; «Відкриті», «В роботі» and «Готові» are today's cards, filtered by state.
  «Тут» can be chosen in every state of the environment: when it is not ready, a card with the one fitting action stands where the chat would be.
- **A batch of pins.** An agent pin left in «Тут» joins the batch as a numbered chip with ×; × keeps the pin an open comment. The send button shows the batch
  count inside it; while a turn runs, Stop sits beside it and send queues the next batch («Наступна пачка · N»). A pin edited after it was sent is marked.
  Pins of the batch no longer count as «waiting for the agent» in the three state lines of the agent, and the MCP `comments` tool lists them with `inBatch`.
- **A chat with the agent.** «Працює…» with the current activity in words, «Деталі» for tool calls and thoughts, permission and question cards inline, an
  error card for auth, limit, billing and process failures, «Перезапустити» after a crash and «Зупинити» / «Чекати далі» when the agent goes silent. A conversation that
  Claude Code no longer has says «Розмову вже не відкрити» and offers «Видалити». A chat survives a restart of the canvas: it reopens with its history and its «Завжди для цього» choices when you
  come back to it.
  At the end of a turn every pin shows its result — closed, a question for you, back in the batch with «Повторити», or deleted.
- **Composer.** The DS reply field with the batch chips, the mode menu (Питати / Правки / План / Авто) and the model menu with the thinking level.
  The agent never runs with permissions skipped. A permission card offers «Завжди для цього» for a tool, and warns «Поза межами цієї задачі» when a path lies outside the task
  folder, where the «always» rule does not reach. A mode or model changed in the middle of a turn is marked «з наступного ходу» and applies from the next turn.
- **Parallel work.** Up to three agents work at once on different tasks; a fourth turn waits for a free slot and starts by itself. A second send on a running
  task is queued behind it and names the chat it waits for; «Зняти з черги» takes it back. When an agent of yours works in the same task from your own window, the send
  button warns you. A task whose agent waits for your answer lights «AI чекає на вас» on its tab.
- **Settings → «Режим агента».** A section in the space group of Settings, next to AGENTS.md. Its first row shows the state of the environment — whether Claude Code
  was found and whether you are logged in — with the one action that fits: check again, or copy the login command; a quiet note appears when your Claude Code is newer or
  older than the version Deai was tested with. The state is read when you open the section. Nothing is installed for you.
- **A background question is announced once.** When an agent in another task waits for you, one toast names the task and offers «Відкрити» (several waiting
  agents are announced by one toast with their number; a question in the task whose chat you are looking at gives no toast while its card is in front of you), and the
  Dock badge shows how many agents are waiting for you. A task whose agent waits for your answer shows an amber dot on its tab (screen readers say «AI чекає на вас»).

### Змінено
- **The update waits for the agents.** While agents work, the update dialog says in how many tasks and offers «Оновити, коли закінчать» (the update starts by itself when no
  turn and no queue is left) and «Зупинити й оновити» (turns are stopped; a text that had not been sent goes back into the field of its task). An update that cannot be
  applied is refused before anything is stopped, and the dialog says why in words. «Зупинити й оновити» stops turns only while the update is still waiting: once it installs,
  the dialog offers no action and says what is happening. While the update installs, the canvas says so; if it cannot restart itself, it tells you to restart it by hand.
  When the new process is up, whether the dialog is still open or was closed, a toast offers «Оновити сторінку»; the page never reloads itself over what you were typing,
  and a text that went back to its task survives the reload.
- **A guard on `/api/agent/*` and on the shell page.** The agent routes that the page calls need the UI token of the running canvas (`X-Deai-UI`, or a query token for the
  event stream); the permission bridge of a running turn uses its own secret per chat. The shell hands the token only to a browser opening `/app/` itself, not to a frame,
  a page script or a plain `curl`. This keeps the agents' own tools out of the routes; it is not a wall against a local program that forges browser headers.
  After a restart the page shows a toast «Оновити сторінку» once.

## [0.43.1] — 07.12.2026
```

- [ ] **Step 4: Hand checklist** (never in CI; the designer's machine, a real Claude login; record each result in the release PR. Each item says what to do and what passes.)

*Behaviour the fake cannot prove*

1. **Quit the canvas during a turn.** Do: start a long turn in «Тут», then quit the canvas (close it the normal way, or stop the server by its PID). Look: `ps -axo pid,ppid,command | grep "[c]laude"` and the same for the permission bridge. Passes: no `claude` and no `deai-permission-mcp` process of that canvas is left.
2. **The `fable` model alias with the real `claude` (BLOCKING).** Do: first run once by hand in a throwaway folder `claude -p --model fable --output-format stream-json --verbose "say ok"` and read the exit code and the `model` field of the first `system`/`init` line; then pick «Fable» in the model menu of a chat and send a one-line turn. Where to look in the canvas: the browser devtools, Network, the `events` request of the chat (an EventSource), the last `config` frame (fields `model`, `mode`, `pending`); the journal `<DEAI_HOME>/agent/journal-<chat>.jsonl` keeps the same `config` lines (`agent_journal.KEPT`). Passes: the command exits 0 and `init` names a model; the chat's turn ends normally, and the last `config` frame has `model` equal to the alias with `pending` no longer holding `model` (the runner records the model only after `init` confirmed it: its name contains the alias). Fails: `claude` rejects the alias (an «unknown model» text, a non-zero exit before `init`). On failure: remove the `{ id: "fable", … }` entry from `MODELS` in `app/agent-views.js` (and every test that names it) BEFORE the release; the alias is the name from the spec, `opus`, `sonnet` and `haiku` are the ones the unit tests pin. If the turn answered but `model` kept its old value and `pending` still holds the alias, record it as a follow-up for plan A1 (the confirmation is a text match on the `init` model name), not as a blocker.
3. **Service-worker navigation token.** Do: install the canvas as a PWA (or keep the service worker active), restart the canvas, open the app from the Dock icon (a navigation) and then press the toast «Оновити сторінку». Passes: the shell carries the NEW token (the panel loads, no second toast), the worker never serves an old shell with a dead token from its cache.
4. **A resumed process that dies before `init`.** Do: with a chat that has a session, send again and kill the new `claude` process of that turn with a signal before it prints its `init` line (for example `kill -9 <pid>` right after the send). The runner's condition for «the conversation is gone» is `stream.resumed and not info['saw_init'] and not info['stopping'] and info['code'] != 0` (`gone`, `app/agent_runner.py`), and a signal kill gives a NEGATIVE exit code in Python, which satisfies `!= 0`. Passes: the chat shows the process failure card («Перезапустити»), not «Розмову вже не відкрити». If it shows the `gone` card instead, record it as follow-up item 10 of plan A1 (`> 0` is the likely fix), not as a release blocker.
5. **A write outside the task after «Завжди».** Do: in «Авто» or «Питати», answer a write permission with «Завжди для цього» for a file inside the task, then let the agent write a path OUTSIDE the task folder (for example the system temp directory). Passes: the outside write still asks (the «always» rule never widens beyond the task folder), the card names the path and warns «Поза межами цієї задачі».

*Plan A1 contract checks (the facts the stream-json code rests on)*

6. **`init.permissionMode` for «Авто» and «План».** Do: in a throwaway task start a chat, pick «Авто» in the mode menu and send a one-line turn; repeat with «План» (a new chat for each). Where to look: the browser devtools, Network, the `events` request of the chat, the last `config` frame (`mode`, `pending`), or the same `config` line in `<DEAI_HOME>/agent/journal-<chat>.jsonl`. Passes: both chats start and answer with no `protocol` or failure card (a mode mismatch gives the generic `protocol` card), and the last `config` frame shows `mode` equal to the requested mode (`auto`, `plan`, what `UI_MODES` maps to) with `pending` no longer holding `mode`. Why this is enough: the runner compares `system/init.permissionMode` with the requested mode itself (`MODE_INIT` in `app/agent_runner.py`), stops the process with an error on a mismatch and writes `mode` into `config` only after `init` confirmed it. (The runner also puts the raw `init` values into an `actual` field of its own `config`, but the event normaliser `app/agent_events.py` copies only `sessionId`, `model`, `mode`, `effort`, `held` and `pending`, so `actual` reaches neither the stream nor the journal: do not look for it.)
7. **`--resume` of an unknown session.** Do: `claude -p --resume 00000000-0000-0000-0000-000000000000 --output-format stream-json --verbose "x"` in a throwaway folder. Passes: it exits non-zero, writes the «No conversation found» sentence to stderr and prints no `init`; this is what the runner's `gone` reads.
8. **Multi-select answer format.** Do: an agent question with a multi-select (the `ask` shape of the tool `AskUserQuestion`); answer two options and read what the agent says it received. Passes: it received the two labels joined by «, » (what `build_answers` sends). Also (review I-4c): answer another permission with «Відхилити», and another question with «Пропустити» and then with «Своя відповідь»; the agent reports the denial or the skip, does not loop, and the card shows the right state.
9. **`rate_limit_event` shape when the limit is rejected.** Do: read a real `rate_limit_event` line (any long session produces one with status `allowed`); if a limit is hit, read the rejected one. Passes: the fields are `rate_limit_info.status` and friends as the stream reader expects; `classify_result` says `limit` for the real wording.
10. **Limit and auth wording against `classify_result`.** Do: with the real `claude` logged out (or an expired login) send a turn; hit a usage limit if you can. Passes: the card says «ввійдіть» for the logged-out turn and the limit card for the limit; a wording `classify_result` does not know falls to `protocol` (the generic card), never to a wrong specific one.
11. **SIGINT exit 0, then an immediate `--resume`.** Do: press «Зупинити» in the middle of a turn, then send again at once. Passes: the stopped process exits with code 0 (not `gone`), and the next send resumes the same session without waiting.
12. **`~` in file paths.** Do: let the agent write `~/…` (a path under the home folder, outside the task). Passes: the permission card names the EXPANDED path and treats it as outside the task, exactly like the absolute form.

(The context check of plan A3, «does the dialog collapse», is a RUN check of that plan and is not repeated here. «Resume after a task move» is NOT on this list: `app/agent_hub.py` closes a chat with the reason `task-moved` only when the folder recorded for the task in the space's task file changes (`_follow_task`), and the canvas has no action that moves or renames a task folder (`task-rename` changes the title only), so no designer action can reach it; the hub's own test (`tests/test_agent_hub.py`, the `task-moved` close) and the chat model's unit test cover it.)

*Stage A as a whole*

13. («Тут» end to end with the real `claude`.) A task with three agent pins in «Тут»: the chips with ×, send, the stream, one permission card (allow once), the turn end, the result per pin; the AI commit and the push of the turn-end sync happen once (the UI never calls the sync).
14. Restart the canvas while a chat is open: one toast «Оновити сторінку»; one click reloads; the panel works again (new token, no duplicated rows) and the chat reopens with its history and its «Завжди для цього» choices. Then send again in the same chat (review I-4f): the agent remembers the context and the history replays once. Nothing reloads by itself.
15. Update dialog with a running turn (needs a newer release tag on the remote; a LOCAL bare repository as the remote works): the text names the number of tasks, both actions appear; «Зупинити й оновити» returns the unsent queue text to its task's field after the restart; with a dirty checkout the dialog says why in words and NO turn is stopped; on a machine where the canvas cannot restart itself it says to restart by hand.
16. A permission ask in a task you are NOT looking at: the tab shows an amber dot (a screen reader says «AI чекає на вас»), one toast names the task and offers «Відкрити», the Dock badge shows the number of waiting asks (also with the window hidden), and the badge clears when the ask is answered. The Dock badge needs the installed app (the PWA): a plain browser tab shows none, and that is not a defect.
17. The whole isolated `<DEAI_HOME>` (`agent.json`, `agent/`, `logs/agent-*.log`) holds no token, no e-mail and no organisation name (grep the whole tree for the account e-mail).

*The update dialog and the page (review D-4)*

18. **A dialog opened past `waiting`.** Do: bring the canvas to a state where an update has been applied and waits for a manual restart (or is restarting), then press the update pill. Passes: the dialog offers no action at all (neither «Оновити, коли закінчать», nor «Зупинити й оновити», nor «Оновити») and says in words to restart by hand (or that the update is installing); closing it and opening it again gives the same.
19. **«Зупинити й оновити» twice.** Do: with agents working, press «Зупинити й оновити» once, then open the dialog again and look for the button (or send the same request a second time by hand). Passes: the agents are stopped ONCE; the second press never stops anything (no button past `waiting`, and the server ignores the request).
20. **No `localStorage`.** Do: in a browser profile where the page cannot write `localStorage`, queue a text in the open task and another text in a different task, then press «Зупинити й оновити». Passes: the text of the open task is in its composer; the text of the other task is lost (by decision: only the open task can be saved without the store); nothing else breaks.
21. **A new process under an open dialog.** Do: press «Зупинити й оновити» (or let «Оновити, коли закінчать» run) while the dialog stays open, and wait for the new process; keep some unsent text in another composer. Passes: the toast «Оновити сторінку» appears, the page does NOT reload by itself, the unsent text is still there; pressing the toast reloads, and the text that went back to its task is in its composer.
22. **The version warning with a real `claude`.** Do: run Deai once with a `claude` NEWER than the tested version and once with an OLDER one, and open Settings → «Режим агента». Passes: a quiet grey note under the runtime card names both versions, with no button and no red; sending still works.

*Behaviours of the queue and the settings*

23. **A conversation Claude Code no longer has.** Do: delete the session file of a chat on the `claude` side, then reopen the chat. Passes: the card says «Розмову вже не відкрити» and offers «Видалити»; «Видалити» removes the chat.
24. **«Зняти з черги».** Do: while a turn runs, send a second batch so that it is queued, then press «Зняти з черги». Passes: the queued batch is gone, its pins are back, and the running turn goes on.
25. **A change in the middle of a turn.** Do: switch the mode or the model while a turn runs. Passes: the menu marks the change «з наступного ходу», the running turn is untouched and the next turn runs with the new value.
26. **Windows.** Do (only if a Windows machine is at hand): open the «Агент» panel on «Тут». Passes: the panel says that agent mode is not there yet on Windows and runs nothing.

*More checks with the real `claude` (review I-4; a, b, d, e, g, h, i are new; c is part of item 8 and f of item 14)*

27. **Discovery from the Dock (I-4a).** Do: install `claude` under nvm or volta, start the canvas from the Dock icon or `Canvas.app` (no login shell), and open Settings → «Режим агента». Passes: the card says the environment is ready, not «Не знайдено Claude Code».
28. **«План» end to end (I-4b).** Do: in «План» let the agent call `ExitPlanMode`. Passes: a plan card appears with no «Завжди»; allowing continues the turn; rejecting stops it.
29. **Hooks off in a connected space (I-4d).** Do: in a space that has the Deai hook, send a turn. Passes: no external-agent warning and no duplicate «Працює». This proves the real `claude` honours `--settings` with `disableAllHooks`.
30. **Every effort level (I-4e).** Do: run a turn at each level from low to max. Passes: each runs; a level the model rejects (xhigh, max) gives a clean card, not a raw error.
31. **A long real tool against the silent card (I-4g).** Do: let the agent run a 3-minute command, then a longer one. Passes: the 3-minute one shows no «Агент мовчить»; with the longer one the card appears and «Чекати далі» works.
32. **The Settings card with the real `claude auth status` (I-4h).** Do: open Settings → «Режим агента» logged in, then logged out. Passes: logged in reads «ви ввійшли»; logged out reads «увійдіть» with the copyable login command. (Item 10 covers turns only.)
33. **Four real tasks at once (I-4i).** Do: start a turn in four tasks. Passes: three run, the fourth waits and then starts by itself.

*Owner checks with the real window (the controller's pending list)*

The `fable` alias is item 2 (BLOCKING) and «Тут» end to end is item 13: both were on the controller's list and are merged there.

34. **IME composition in the composer.** Do: type with a Ukrainian or other input method and confirm a candidate with Enter. Passes: Enter inside an IME composition does not send; after the composition ends Enter sends as usual.
35. **Badge counts under search.** Do: with several chats, filter the panel with its search field. Passes: the counts in the status line follow the filter, and the owner confirms the filtered counts read right; clearing the search returns the full counts.
36. **The «Готові» tab fold toggle.** Do: look at the fold toggle shown on the «Готові» tab and press it. Passes: this is a decision, not a defect check: the toggle is inert today, and the owner decides to keep it or to remove it (record the decision in the release PR).
37. **Safari scroll after reopening a chat.** Do: in Safari, scroll a long chat up, switch to another chat and back, and close and reopen the panel. Passes: the scroll position is kept as in Chromium (the live test relies on Chromium keeping `scrollTop`); no jump to the top, no empty area.
38. **The bridge-denied line.** Do: with the real `claude`, restart the canvas in the middle of a turn that waits for a permission. Passes: the line «Deai не зміг запитати вас про дозвіл» shows on the tool row, the agent goes on with the denial and the turn does not hang.
39. **A framed `/app/` under an active worker gets no token.** Do: while a turn runs, open a page of your own that puts the canvas `/app/` in a frame. Passes: the frame receives no UI token: its agent requests are refused and it shows no working agent panel; the canvas window itself is untouched.
40. **The 99+ badge.** Do: raise a badge above 99 (stubbed asks or a test build) and look at the status line, the tab and the Dock. Passes: the badge reads «99+» and stays inside its shape.

*Owner design review (look and decide; no pass/fail)*

These need the owner's eye, and some need a prototype first (rule: prototype before design changes). Record the decision of each in the release PR.

- **M-1:** the «taken by the canvas agent» mark on cards (spec A8a). Needs a prototype first. (The pin-taken mark of the earlier draft of this list is this item.)
- **M-3:** error lines instead of cards.
- **M-4:** the round «↑ N» send button against prototype v5.
- **M-9:** the «Готово» line.
- **The shimmer:** the moving highlight of «Працює…» (it stops at the end of the turn and does not move with the system setting «reduce motion»).

- [ ] **Step 5: Release gates**

Every command below runs with its OWN throwaway `HOME` and `DEAI_HOME` (rule 5), including `discover -s bin`, `discover -s app`, node and the mutation runners. Define once per shell (the same `iso` as in Task 0 Step 1):

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
MUT_A2="${TMPDIR:-/tmp}/deai-agent-a2-mut"
MUT_A3="${TMPDIR:-/tmp}/deai-agent-a3-mut"
iso() { env HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" PYTHONDONTWRITEBYTECODE=1 "$@"; }
```

```bash
iso node --check app/app.js
iso node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
iso node --test commenter/test/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"
iso node tests/inspector-core.test.mjs
iso node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

The Python suite, in TWO processes of sorted modules (the groups of plans A1 to A4 are inside them; they are run again by name below), then the `bin` and `app` suites:

```bash
ALL="$(ls tests/test_*.py | sort | sed 's|/|.|; s|\.py$||')"
N="$(echo "$ALL" | wc -l)"
iso python3 -B -m unittest $(echo "$ALL" | head -n $((N / 2))) 2>&1 | tail -n 15
iso python3 -B -m unittest $(echo "$ALL" | tail -n +$((N / 2 + 1))) 2>&1 | tail -n 15
iso python3 -B -m unittest discover -s bin -p 'test_*.py' 2>&1 | tail -n 5
iso python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -n 5
```

The groups of this stage, each in its own process (a failure here that is green above means order dependence: investigate):

```bash
iso python3 -B -m unittest tests.test_fake_claude tests.test_agent_runtime tests.test_agent_runner tests.test_agent_stream tests.test_agent_policy tests.test_agent_bridge 2>&1 | tail -n 4
iso python3 -B -m unittest tests.test_agent_hub tests.test_agent_http tests.test_agent_batch tests.test_agent_routes tests.test_agent_events tests.test_agent_journal tests.test_update_api tests.test_updater_notes tests.test_release_notes 2>&1 | tail -n 4
```

(Run `ls tests/test_agent_*.py` and add any module this line misses: a group that stage A added and no gate runs is a hole.)

**Known failures to RE-VERIFY, never to add silently.** Three tests are known to fail on a clean checkout for reasons outside this stage; each must be run ALONE and read, and `test_tasks_overview` is run alone too, only as a check (it is NOT a known failure), and the result recorded in the release PR (a half of the Python suite that errors must be traced to one of them by name: an error that is none of them is a defect):

**The cause, found at the gate (15.12.2026).** All three come from the helper `iso`, not from the product (for `test_supabase_comments` the half run was read, not repeated without the export: its message names only the throwaway folder, which gained `update.json`): `iso` exports a throwaway `DEAI_HOME`, the guard `spaces_guard` then watches that folder as if it were a real registry, and any file the tests put there (`logs`, `update.json`) reads as "the real registry was touched"; the `OverviewSyncTest` test, which looks for a log file under `DEAI_HOME`, is red with the exported folder and green without it (measured on both trees; the path was not traced further). The real registry did not change in any run. Run these modules with only `HOME` thrown away (`env -u DEAI_HOME HOME="$(mktemp -d)" python3 -B -m unittest …`) and they are green.

- `test_legacy_comments`, the `tearDownModule`;
- `OverviewSyncTest.test_with_a_dashboard_record_child_starts_for_the_league_and_gets_no_config` (the class lives in `tests/test_legacy_comments.py`);
- `test_supabase_comments`, the `tearDownModule`. It is ORDER-DEPENDENT: in the second half of the sorted run it errors in `tearDownModule` after its neighbours have run, and alone it is green. So a red `tearDownModule (tests.test_supabase_comments)` in the half run is recorded as the known error, and the run alone decides whether it is a defect;

```bash
iso python3 -B -m unittest tests.test_legacy_comments 2>&1 | tail -n 6
iso python3 -B -m unittest tests.test_legacy_comments.OverviewSyncTest.test_with_a_dashboard_record_child_starts_for_the_league_and_gets_no_config 2>&1 | tail -n 6
iso python3 -B -m unittest tests.test_supabase_comments 2>&1 | tail -n 6
iso python3 -B -m unittest tests.test_tasks_overview 2>&1 | tail -n 6
```

`test_tasks_overview` is NOT a known failure: it is expected green, and a failure is a defect. Any other red test is a defect of this stage. A known one that turns green is recorded as good news and dropped from this list in the release PR; a new red one is never added to it.

The live suite (one browser at a time, one file at a time, once on each of two `git archive` exports exactly as in Task 6 Step 2: the baseline `$MUT/a4-base.sha` and the head; no `git worktree add`), the THREE mutation tables (A2, A3 and A4: the gate runs on the final code, and the A2 and A3 rows watch lines that stage A touched), the leaks and the hygiene greps. The mutation runs rewrite files in place, so nothing else may run in the working tree meanwhile, and `git status` must be clean after each table:

```bash
live_all() { for f in tests/live/*.test.mjs; do iso node --test --test-concurrency=1 --import ./tests/live/_env.mjs "$f" 2>&1 | grep -E "^not ok" | sed "s|^|$f: |"; done; }
for pair in "base:$(cat "$MUT/a4-base.sha")" "head:HEAD"; do
  name="${pair%%:*}"; rev="${pair#*:}"; mkdir -p "$MUT/$name"
  git archive "$rev" | tar -x -C "$MUT/$name"
  ln -sfn "$PWD/node_modules" "$MUT/$name/node_modules"
done
(cd "$MUT/base" && live_all) > "$MUT/live-base.txt"
(cd "$MUT/head" && live_all) > "$MUT/live-with.txt"
comm -13 <(sort "$MUT/live-base.txt") <(sort "$MUT/live-with.txt")
iso python3 -B "$MUT_A2/mutate.py" all
git status --short --untracked-files=no
iso python3 -B "$MUT_A3/mutate.py" all
git status --short --untracked-files=no
iso python3 -B "$MUT/mutate.py" all
git status --short --untracked-files=no
grep -c "claude-agent-acp" README.md
git ls-files -m -o --exclude-standard | grep -E "^(app|tests|docs|bin|README|CHANGELOG)" | xargs grep -ln "/Users/[a-z]\|/home/[a-z]" | wc -l
BASE="$(cat "${TMPDIR:-/tmp}/deai-agent-a1-mut/base.sha")"
git diff --name-only "$BASE"..HEAD | xargs grep -ln "/Users/[a-z]\|/home/[a-z]" 2>/dev/null | wc -l
git status --short
```

`$BASE` is the commit recorded in Task 0 of plan A1 (`deai-agent-a1-mut/base.sha`, outside the repository). The path greps cover everything stage A touched or added (`app/agent_*.py`, `app/agent-*.js`, `tests/test_agent_*.py`, `tests/fixtures/claude`, the docs and plans, the README and the CHANGELOG) because they list the changed and untracked files and the files changed since the base.

Expected: no syntax error; the node suites green (`# fail 0`); each Python process ends `OK` except for the known failures above, which are the ONLY red tests; the live suite: one run per export, one file at a time. Criterion: no test goes from pass to fail (the `comm` line prints nothing, or only names that pass the re-run rule of Task 6 Step 2: a failure seen only on the head is re-run alone, twice, on both trees); record both failing lists (`live-base.txt`, `live-with.txt`) in the release notes for the owner; ports `# pass 2`; the three mutation tables (A2's, A3's and A4's) print only `killed` and no `ORPHAN`, and each leaves `git status` clean; `grep -c "claude-agent-acp" README.md` prints `0` (no adapter, no licence line for one); the two path counts are `0`; the status shows only the files of this plan and no stray file. A reboot or a cleaned temp directory loses `$MUT`, `$MUT_A2` and `$MUT_A3`: save the scripts of the Appendices again before this step.

**Gate record (measured on the final code of stage A; every number below comes from the run of 15.12.2026; a later re-run replaces them, never from memory).** This is the ONE list of measured numbers of this plan; every other place only says what the run must show.

| Measure | Value |
|---|---|
| Head commit of the run | `5cde4304` (baseline `dcc220d8`), 15.12.2026. After the run one test assertion was added (`7a567211`, see the A2 row) |
| Node suite (`# pass` / `# fail`) | 4627 / 0; commenter 42 / 0; `inspector-core: OK`; live-ports 2 / 0 |
| Python half 1 / half 2 / `bin` / `app` / stage groups | 2852 tests (1 failure, 1 error) / 4453 tests (1 error, 3 skipped) / 226 OK / 170 OK / 1125 OK. The three reds are the artifact explained under «Known failures» |
| The three known failures alone (`test_legacy_comments`, the `OverviewSyncTest` test, `test_supabase_comments`) and the check `test_tasks_overview` | With `iso`: red, red, 149 OK. With only `HOME` thrown away: `test_legacy_comments` (the `OverviewSyncTest` test included) 53 OK on the baseline AND on the head. `test_tasks_overview` 81 OK |
| Live files run / failing files on the baseline / on the head / pass→fail | 141 on the baseline, 142 on the head (`agent-flows` 26 / 0 is new) / 20 / the same 20 / 0. Tests: 2006 pass on the baseline, 2033 on the head. Two files were repeated alone: `comments-panel` 0 / 37 on both trees (the same 37; the first wait of `boot` never sees the «Коментарі» button), `pin-tools` four more times on each tree: 2–4 failures on both, two of them constant and the rest (`М-1`, the Tab test and others) come and go on the baseline as well as on the head |
| Mutation table A2 (rows, killed, not killed) | 506 rows, 505 killed, 1 survived: `hub-send-without-anything`. The start-window fix had added a second emptiness check that hid the first one from its test. The code was right; `7a567211` adds the missing assertion and the row is killed (the A2 plan, last section, B2) |
| Mutation table A3 (rows, killed, not killed) | 307 rows, 307 killed, 0. Its one `ORPHAN` line is the updater of the installed Chrome browser, matched by the process pattern, not a process of the tests |
| Mutation table A4 (rows, killed, not killed; the table of Appendix A has 158 rows) | 158 rows, 158 killed, 0 |
| Path hygiene counts (changed files / since the base) | 0 / 0 |
| `grep -c "claude-agent-acp" README.md` | 0 |

The 20 live files that fail on both trees (before stage A's last part and after it; a separate task after the release brings them back to green): `canvas`, `commenter-shot-local`, `comments-panel`, `flow-comments`, `flow-edits`, `flow-mode`, `flow-walk`, `gitlab-pull-older`, `island-wave4`, `iterations-list`, `pin-click-scroll`, `pin-tools`, `publish-not-task-link`, `settings-nav`, `spaces`, `tabs`, `tasks-home`, `teams-mute`, `update-apply`, `update`.

- [ ] **Step 6: Commit**

```bash
git add -- CHANGELOG.md tests/whats-new-data.test.mjs tests/agent-stage-a-scope.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "docs(release): stage A bullets under [Unreleased], scope and ordering guards, hand checklist" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CHANGELOG.md tests/whats-new-data.test.mjs tests/agent-stage-a-scope.test.mjs
```

The version bump, the `0.44.0` entry of «What's new», the README status line and roadmap item, the tag, the push and the GitHub release are the stage B plan's last task and the controller's steps, not this plan's.

## Self-review

**Spec coverage.** A1 runtime UI in Settings (the state of `claude` and of the login, one fitting action, refresh on entry, the section in the space group next to AGENTS.md; the per-space parts are plan A5's) — Task 2. A8a «a background ask raising the tab dot, one toast with «Відкрити» and the Dock badge» — the dot is the runner's `waiting` beat (A2), the toast and the badge are Tasks 3, 5 and live 6–9. A8a «the updater refusing to restart while a turn runs, «Агенти працюють у N задачах», «Оновити, коли закінчать» or «Зупинити й оновити»» — A2 (server) plus the dialog of Tasks 4, 5 and live 13–17, 21, 22. A8a parallel work: three tasks and a 4th waiting — live 5; external agent's beat — live 10; way switch mid-turn — live 11; task delete with a running turn — live 12; a second chat on a running task is queued behind it — live 25 (the hub's `reason: task` and `waitingFor`, the panel's «Чекає: у чаті «…» агент ще працює» row, the start by itself). A8a «batch pins missing from the three state lines and marked `inBatch`» — live 19. A9 live list: batch → send → results → resolved — live 1; stop, crash, runtime-missing, queue — live 2, 3, 4, 5; the respawn after a stop — live 23; two windows — live 24; a background ask raising the tab dot — live 6. A10 — Task 7 (release prep; the release itself is stage B's last task).

**The adjustment to the stream-json transport.** (1) No adapter anywhere: no install or update flow, route or button, no lockfile, no licence line, no Node.js check, no `adapter.error` sentence, no fake ACP agent or adapter environment variable, no `every` polling option; the scope guard of Task 7 keeps it that way. (2) Settings is `settingsAgentHTML(snapshot)` around A3's `runtimeRowHTML` (the same buttons `rt-copy` through `frCopy` and `rt-recheck`; no second copy handler); `auth.state == 'unknown'` reads «не перевірено». (3) The update dialog is built on the real states of `idleUpdate`: `manual-restart`, `restarting`, `failed:*` each have a sentence through `t()`, an unknown `failed` code has the ONE generic sentence, and nothing in it offers a send (the hub answers `409 updating`); the light `runtime?busy=1` already carries `idleUpdate`, so no new route is needed (the carry-over item is satisfied by A2); the one server line this plan touches is the condition of `update-stop` (Edit 30b, review S1). (4) `onStale` replaces `reloadToken` everywhere. (5) ONE function (`badgeFor(view, asks)` in `claude-status.js`, written by `paintBadge`) computes the Dock badge from both inputs, asks total > 0 wins. (6) The background toast reads the hub's machine-wide `asks`; see the deviation below. (7) No `/compact`, no auto-compact toggle, no rate-limit meter, no skill picker, no context ring. (8) The live suite is A3's fixture, driven by `FAKE(scenario)`, `guardRealDeai()` last, own port band `42000`–`43199`. (9) Release prep: `[Unreleased]` only; the gate runs the whole Python suite in two sorted halves in addition to the groups, with a throwaway `HOME` and `DEAI_HOME` for every command, and re-verifies the three known failures alone (and runs `test_tasks_overview` alone as a check: it must be green). (10) One hand checklist. (11) Task 0 checks facts. (12) The mutation runner reports a row whose file does not exist yet as `BAD-ANCHOR` and takes named rows for `--anchors`.

**Review findings carried over.** Round 3 (review of the adjusted plan): the update tests of Task 4 no longer read glue that only Task 5 adds · the `idleUpdate` grep counts by content · live 23 to 25, the tab dot in 6 and the new asserts in 8, 9, 15 and 21 close the A9 live items · the live gate is a measured baseline against the tree with this plan (Tasks 6, 7) · the hand checks read the `config` frame, not a stderr log; the task-move check is dropped (no designer action reaches it); the `gone` wording is the runner's real condition · a dead token zeroes the Dock badge and ends the Settings row on «невідомо» · the scope guard reads `app/*.py` and `bin/*.py` for the adapter and install patterns · the open task's toast is suppressed only while its card is in front of the designer · `iso` is defined once and starts every Run line · `hold_release` replaces the timing-dependent `hold_12s` · the command of a refused update is its own element. Round 2 and earlier: F10 Task 2 · F11 Tasks 3, 5 · F14 Tasks 4, 5 (unit and live) · F17 Task 6 · F21 Task 7 (the ordering guard) · F22 live 4, 12 (parent-pid scan) · F23 twelve separate `*_PORT_BASE` constants · F24 `openInside` and `openInsideRaw` of the kit · F25 «section», not «dialog». Round 2: 1 (outcome of the update from the server, nothing stopped when it cannot apply) Tasks 4, 5, live 13–17, 22 · 2 (no auto-reload, texts into the live controller, the give-up wording, no cancel noted) Task 5, live 14–16, 21 · 3 (DS toast, aggregation, title) Tasks 3, 5, live 6–8 · 4 (always poll, one badge function, seq, stop on `ui-token`) Tasks 3, 5, live 7–9 · 5 (isolated runtime seam, no probe) live 4 · 6 (`guardRealDeai()` last) Task 6 · 7 (`hold_12s`) Task 6 · 8 (dedupe proof) live 6–7 · 9 (explicit port for MCP) Task 6 · 10 (missing mutations) the tables · 11 (Settings robustness and placement) Task 2, live 4, 18, 20 · 12 (layout, order, text) Task 4 · 13 (light read) Tasks 4, 5 · 14 (A9 gaps, release grouping) live 17, 19, Task 7 · 15 (gates) Task 7 · 16 (ordering guard) Task 7 · 17 (the i18n glob) Task 1.

**Review rounds (implementation, 14–15.12).** Each task was built test-first and reviewed; the findings that changed code or tests are folded into the task that owns the code above, so executing this plan from the pre-A4 base gives the built code. Map: T2 I-1 (the fresh runtime read only for the agent section) and M-2 (`rtSig` holds `warning` and `claude.tested`); T3/T4 S1 (`update-stop` stops turns only while `waiting`, Edit 30b/30c), K1 (`idleStep` needs a known boot), K2 (`idleBlocksActions`); T5 items 1/2/5 (the dialog reads `idleUpdate` on open, a submit without a click never stops, the title only for the current space), I-1 (no auto-reload in the agents dialog), M-1 (a failed store write prefills the open task), M-2 (`agentsAct` cleared before any `await`); T6 live adaptations of tests 4, 16, 18, 21, 22, test 8's two current-space asks, the M-1..M-3 review fixes (test 18 waits for the entry read, the one-shot `hold` marker is documented, test 27 loses a duplicate assertion) and test 25's wait for the first turn; T7 D-1..D-4 (the Python half-2 error named, the gate split, the stale dialog status, the hand-checklist gaps), I-1..I-5 (the guard bullet reworded, scope guard holes closed, a positive sample per pattern, the hand-checklist items, the missing behaviours in the bullets), M-6..M-8 and the delta wordings W-1..W-3. Two episodes are NOT in the code: the key `upInstalled` was added and removed again (the agents dialog closes before a status could be painted, so it writes none; the toast is the feedback), and `app-ask-title-ignores-list-space` is retired (its target became dead code). M-8: the subject of the original Task 7 commit says «hand checklist», but the checklist lives in this plan (Step 4), not in the repository tree. After the plan was written, a real race of the A2 hub (a send from another chat during the start window of a turn) was found by live test 25 and fixed in A2; the fix is not part of this plan, and test 25 only waits for the first turn to run.

**Deviations from the brief and conflicts with the spec (said, not hidden).**
- *Background toast source.* The brief reads the chats' `pending` cards for tasks that are not open. The machine has no list of the tasks that hold a live chat and the chats route is task-scoped, so this plan keeps the machine-wide `GET asks` (the hub builds it from the same events that fill `pending`) and PROVES the two agree: live 6 opens the task from the toast and compares the toast's request with the `data-request` of the card the panel seeds from `pending`. If the owner wants the literal reading, A2 needs a machine-level `chats?pending=1` route (a server change, not made here).
- *Settings defaults.* The spec's «default model and level in Settings» is stage E and the code has NO route that sets or reads the defaults without a chat (`config` needs `{chat, configId, value}`, and nothing reads `agent.json`). Settings therefore shows no model, thinking-level or mode controls; a guard test and the row `views-settings-defaults-added` keep it so. Plan A5 or E must add a route first.
- *Context ring and `/compact`.* Stage C (spec §8). The ring could be drawn only from `chat.usage` and `contextWindow`, and `contextWindow` is the largest `modelUsage.<model>.contextWindow` of the last `result`, which is known only AFTER a turn and may be absent; that size source is uncertain, so stage A draws nothing (and the guard fails if it appears).
- *The fake `hold` op.* The review asked for the timing of the old `hold_12s` to go. The fake had no «wait for a marker» mechanism, so this plan adds one tiny op (`hold`, released by a file next to the log, with its own Python test and mutation row) instead of a longer sleep, which would make test 1 slow and still race.
- *The `config` event has no `actual`.* The runner emits `actual` (the raw `init` model and mode) with `config`, but `app/agent_events.py` copies only `sessionId`, `model`, `mode`, `effort`, `held` and `pending`, so neither the stream nor the journal carries it: the hand checks read `mode`, `model` and `pending` of the `config` frame instead (a finding for plan A2, not changed here).
- *The spec's fast mode and config option lists* are ACP leftovers (`claude -p` has neither); the plan has neither, and says so in a guard.
- *The runtime is read when the section is shown.* The spec says the state is re-checked «when Settings opens». The probe starts `claude` twice, and `loadConn` also runs after module actions, so the fresh read happens only while the «Режим агента» section is the one shown (entry with that section remembered, a click on it, «Перевірити знову»); the spec sentence is changed to say so.
- *The version warning also covers `older`.* The spec names only a newer `claude`; the card also says «може працювати не повністю» for an older one, only in state `ready`.
- *The update dialog past `waiting`.* The spec says the dialog offers the two actions while agents work. Once the update is applying, restarting or waiting for a manual restart, the dialog offers no action and says what happens (`idleBlocksActions`), and the server stops turns only while `waiting`: a second «Зупинити й оновити» would stop agents for an update that cannot move on.
- *No automatic reload, anywhere.* In the open dialog and in the background the new process gives the same «Оновити сторінку» toast, because drafts and composer text live only in memory; the text that went back to its task stays in the store until the designer reloads. If the store cannot be written, only the open task's text is kept (its field), by decision.
- *Limits of stage A.* Not on Windows yet (the panel says so and runs nothing); the Dock badge for waiting agents needs the installed app (the PWA). Both are in the `[Unreleased]` intro.

**A3 hand-off points (re-review of plan A3) and this plan.** (1) A menu pick before the first send re-seeds `chat.config` from the chats row: A4 never writes config locally (Settings has no defaults; the `config` route answers only `{held}`). (2) A `closed deleted` event is handled by A3's `lostChat()`: A4 adds nothing. (3) Concurrent re-open triggers give one `chat open`: A4 opens no chat. (4) `chatHTML` may skip the standalone `error process` row while the crash card shows: no A4 code walks `chat.rows` (the toast and the badge read the hub's `asks`, the update dialog reads `runtime?busy=1`), so nothing here assumes that every `error` row is drawn.

**Known limits.** The panel's counters follow the commenter's own poll: a pin an agent closed through MCP stays «Відкриті» until the commenter refreshes, so live 1 asserts the stored status, not the tab badge. `Hub.stop_task` can hold a task delete for up to 10 s; live 12 waits for the answer. After `update-when-idle` the server applies the update itself; if the apply is refused (dirty checkout, other operation) the server says so (`idleUpdate`) and the watcher shows it (live 13, 21, 22). The `restart-failed` and `no-git` codes are not in the UI's list of known updater codes: the first has its own manual-restart sentence, the second falls to the generic sentence. The source-text wiring tests of `app.js` pin call shapes only, so each `wiring-*` row has a live twin where behaviour matters. A pending «Оновити, коли закінчать» cannot be cancelled (the spec does not ask for it). The runner counts a NEGATIVE exit code of a resumed process before `init` as `gone` (`info['code'] != 0`): the hand checklist item 4 looks at it. The 30-minute give-up toast of the update watcher (`upIdleLate`) is pinned by the source text of `app.js` and by the pure `idleStep` test, and no live test waits 30 minutes. A background toast of a refused update carries the sentence only; the command it points at is shown, as its own element, in the dialog (opened again it shows the reason with its command). The A1 helper `asksByTask` was unused before this plan; Task 5 uses its `total`.

**What this implies for plan A5.** A5 appends its per-space parts to `AGENT_SECTION_PARTS` (below the runtime row) and must not touch `settingsAgentHTML`; it reuses the toast host `agmNote` and the poll `pollAgentAsks` as they are; if A5 wants defaults in Settings it needs a route first (see above); it must keep the scope guard green (no `/compact`, no adapter words, no `reloadToken`); its live tests take a band outside `40000`–`40999` and `42000`–`43199`.

## Appendix A: Mutation script and table

Save the block below as `$MUT/mutate.py` (copy it verbatim; `$MUT` is set in Task 0) and run it from the repository root of the tree with A1, A2, A3 and A4 applied. It replaces one fragment (a row may name several, removed together when two guards protect one thing) in a file, runs the named test command (node, or `unittest` for a Python fixture row) with a throw-away `HOME` and `DEAI_HOME` in its OWN process group, expects a red result and restores the file (also at exit, on Ctrl-C and on SIGTERM). Results: `killed`; `SURVIVED` (a missing test); `BAD-ANCHOR` (the fragment does not match exactly once, or the file of the row does not exist yet: that is the row's result, never a crash of the run); `TIMEOUT` (the run was killed by its own PID group after a limit: a hang is NOT a kill; `HANG_IS_RED` is the explicit, normally empty, exception list). `python3 -B mutate.py --anchors` checks the anchors of ALL rows (no test runs) and `--anchors <row…>` checks the named rows only. `unit` runs the rows without a browser, `live` the rest. At the end the runner lists the orphaned (parent pid 1) `serve.py`, `fake_claude.py` and Chromium processes that appeared during the run. The `app-*` rows run one live test each (Chromium; up to a few minutes each). No pattern kill is ever used. The table below is generated from the script (same rows, same order): the row count of the table and of the script must be equal (`python3 -B mutate.py --anchors` prints the script's count).

````python
"""Мутаційний прогін плану A4 (поза деревом репо): `python3 -B mutate.py <імʼя…|all>`, з кореня зібраного дерева (після A1+A2+A3+A4). `python3 -B mutate.py unit` ганяє лише швидкі рядки, `live` — лише рядки з Chromium; `python3 -B mutate.py --anchors [імʼя…]` лише перевіряє,
що кожен фрагмент знайдено рівно один раз (рядок, чий файл ще не існує, — `BAD-ANCHOR` цього рядка, не збій). Кожна мутація ЗАМІНЮЄ один фрагмент у файлі, ганяє вказаний тест, очікує ПАДІННЯ й повертає файл назад. Результат: `killed` (тест червоний),
`SURVIVED` (зелений: охоронець фіктивний → дописати тест, не ослабляти мутацію), `BAD-ANCHOR` (фрагмент знайдено не рівно один раз), `TIMEOUT` (тест завис або не вклався в ліміт:
лічиться ЗА ПРОВАЛ, червоним його робить лише `HANG_IS_RED`). Код виходу ненульовий, коли хоч один рядок не `killed` або лишилися осиротілі процеси."""
import atexit
import os
import shutil
import signal
import subprocess
import sys
import tempfile

LIMIT_S = 120
LIVE_LIMIT_S = 300
HANG_IS_RED = set()          # імена рядків, де завислий тест є червоним: зараз порожньо


def U(*names): return ['node', '--test', *[f'tests/{n}.test.mjs' for n in names]]
def LM(n): return ['node', '--test', '--test-concurrency=1', '--import', './tests/live/_env.mjs', '--test-name-pattern', f'^{n}:', 'tests/live/agent-mode.test.mjs']   # A3's live file (tests 27, 28)
def L(n): return ['node', '--test', '--test-concurrency=1', '--import', './tests/live/_env.mjs', '--test-name-pattern', f'^{n}:', 'tests/live/agent-flows.test.mjs']
def PY(*names): return ['python3', '-B', '-m', 'unittest', *names]


SET = 'agent-settings'
ASK = 'agent-asks-back'
UPD = 'agent-update-busy'
MUTATIONS = {
    # ---- Task 2: розділ «Режим агента» в налаштуваннях
    'views-settings-row-not-card': ('app/agent-views.js', 'return row(state, runtimeRowHTML(snap));', 'return row(state, "");', U(SET)),
    'views-settings-state-from-prototype': ('app/agent-views.js', 'Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown";\n  return row(', '(snap.state in RUNTIME_KEYS) ? snap.state : "unknown";\n  return row(', U(SET)),
    'views-settings-loading-blank': ('app/agent-views.js', ': row("loading", `<span class="agc-rt__state" role="status">${esc(tr("agmRtChecking"))}</span>`);', ': row("loading", "");', U(SET)),
    'views-settings-failed-no-retry': ('app/agent-views.js', 'row("failed", runtimeRowHTML(null))', 'row("failed", "")', U(SET)),
    'views-section-parts-not-listed': ('app/agent-views.js', 'export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) => part(v || {})).join("");', 'export const agentSectionHTML = (v) => settingsAgentHTML((v || {}).runtime, { failed: (v || {}).runtimeFailed === true });', U(SET)),
    'views-settings-warning-missing': ('app/agent-views.js', '${inner}${rtWarnHTML(snap, state)}', '${inner}', U('agent-settings')),
    'views-settings-warning-unescaped': ('app/agent-views.js', '${esc(tr(key, v, tested))}', '${tr(key, v, tested)}', U('agent-settings')),
    'views-settings-warning-any-state': ('app/agent-views.js', 'snap && state === "ready" ?', 'snap ?', U('agent-settings')),
    'views-settings-warning-any-value': ('app/agent-views.js', '({ newer: "agmRtWarnNewer", older: "agmRtWarnOlder" })[snap.warning]', '"agmRtWarnNewer"', U('agent-settings')),
    'views-settings-defaults-added': ('app/agent-views.js', 'return row(state, runtimeRowHTML(snap));', 'return row(state, runtimeRowHTML(snap) + \'<span data-agm-menu="model">Opus</span>\');', U(SET)),
    'views-settings-no-prefix-state': ('app/connections-view.js', 'if (sec === "agent") return wrap(agentSectionHTML(v));', 'if (sec === "agent") return wrap(agentSectionHTML({ ...v, runtime: null }));', U(SET)),
    'wiring-settings-click-not-wired': ('app/app.js', 'if (rt && connOpen()) { agmRtAction(rt.dataset.agmAct); return; }', 'if (false) { agmRtAction(rt.dataset.agmAct); return; }', U('connections-wiring')),
    'wiring-settings-csec-no-load': ('app/app.js', "if (connSec === 'agent') { agmRtLoad(true); agbLoad(); } ", "if (connSec === 'agent') { agbLoad(); } ", U('connections-wiring')),
    'wiring-settings-own-clipboard': ('app/app.js', "  if (act === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }", "  if (act === 'rt-copy') { navigator.clipboard.writeText(LOGIN_CMD); return; }", U('connections-wiring')),
    'wiring-settings-probe-any-section': ('app/app.js', "  if (connSec === 'agent') agmRtLoad(true);\n", "  agmRtLoad(true);\n", U('connections-wiring')),
    'settings-rtsig-ignores-warning': ('app/app.js', "d.claude?.tested, d.warning, d.busy", "d.busy", U('connections-wiring')),
    'wiring-settings-dead-token-spins': ('app/app.js', '    if (!agmUiDead(e) && seq !== agmRt.seq) return;\n', '    if (agmUiDead(e) || seq !== agmRt.seq) return;\n', U('connections-wiring')),
    'app-settings-not-loaded-on-open': ('app/app.js', "  if (connSec === 'agent') agmRtLoad(true);\n", "  // «Режим агента»\n", L(18)),
    'app-settings-no-seq-guard': ('app/app.js', '  if (seq !== agmRt.seq) return;\n  const changed', '  const changed', L(18)),
    'app-settings-repaint-always': ('app/app.js', "  if (changed) repaintSettingsSec('agent');\n}", "  repaintSettingsSec('agent');\n}", L(18)),
    'app-settings-failed-no-state': ('app/app.js', "    if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repaintSettingsSec('agent'); }\n", '', L(20)),
    'app-settings-recheck-not-read': ('app/app.js', "  if (act === 'rt-recheck') await agmRtLoad(true);", "  if (act === 'rt-recheck') return;", L(20)),
    'app-settings-dead-token-spins': ('app/app.js', '    if (!agmUiDead(e) && seq !== agmRt.seq) return;\n', '    if (agmUiDead(e) || seq !== agmRt.seq) return;\n', L(9)),
    'settings-section-missing': ('app/settings-model.js', 'export const SECTIONS = ["space", "mods", "agents", "agent", "app", "upd", "keys"];', 'export const SECTIONS = ["space", "mods", "agents", "app", "upd", "keys"];', U(SET)),
    'settings-nav-item-missing': ('app/settings-model.js', '  { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" },\n', '', U(SET)),
    'settings-nav-item-wrong-group': ('app/settings-model.js', '{ group: "space", id: "agent", icon: "agent"', '{ group: "app", id: "agent", icon: "agent"', U(SET)),
    'settings-view-section-empty': ('app/connections-view.js', '  if (sec === "agent") return wrap(agentSectionHTML(v));\n', '', U(SET)),
    # ---- Task 3: тост і бейдж запитів, тексти черги
    'model-ask-toast-includes-current': ('app/agent-chat-model.js', 'if (`${a.space}/${a.task}` === cur && (current.chat == null || a.chat === current.chat)) continue;', 'if (false) continue;', U(ASK)),
    'model-ask-toast-chat-ignored': ('app/agent-chat-model.js', '(current.chat == null || a.chat === current.chat)', 'true', U(ASK)),
    'model-ask-toast-repeats': ('app/agent-chat-model.js', 'if (!seen.has(key)) fresh.push(', 'if (true) fresh.push(', U(ASK)),
    'model-ask-toast-key-ignores-space': ('app/agent-chat-model.js', 'const key = `${a.space}/${a.task}/${a.request}`;', 'const key = `${a.task}/${a.request}`;', U(ASK)),
    'model-ask-toast-garbage-crashes': ('app/agent-chat-model.js', '    if (!a || typeof a !== "object") continue;\n', '', U(ASK)),
    'model-ask-toast-excludes-without-current': ('app/agent-chat-model.js', 'if (`${a.space}/${a.task}` === cur && (current.chat == null || a.chat === current.chat)) continue;', 'if (`${a.space}/${a.task}` === cur || !cur) continue;', U(ASK)),
    'model-toast-title-raw-id': ('app/agent-chat-model.js', 'if (!title) return { key: "agmAskAway", arg: undefined, go };', 'if (!title) return { key: "agmAskPerm", arg: list[0].task, go };', U(ASK)),
    'model-toast-many-not-aggregated': ('app/agent-chat-model.js', '  if (list.length > 1) return { key: "agmAskMany", arg: list.length, go };\n', '', U(ASK)),
    'model-toast-question-as-permission': ('app/agent-chat-model.js', 'key: list[0].type === "ask" ? "agmAskQuest" : "agmAskPerm"', 'key: "agmAskPerm"', U(ASK)),
    'model-toast-go-other-space': ('app/agent-chat-model.js', 'const near = list.find((a) => a.space === here) || null;', 'const near = list[0] || null;', U(ASK)),
    'model-back-not-removed-after-take': ('app/agent-chat-model.js', 'rest: rest.length ? JSON.stringify(rest) : null', 'rest: list.length ? JSON.stringify(list) : null', U(ASK)),
    'model-back-other-space-taken': ('app/agent-chat-model.js', 'const mine = list.filter((x) => x && backKey(x) === key);', 'const mine = list.filter((x) => x && x.task === key.split("|")[1]);', U(ASK)),
    'model-back-empty-kept': ('app/agent-chat-model.js', 'if (!b || typeof b.text !== "string" || !b.text.trim()) continue;', 'if (!b || typeof b.text !== "string") continue;', U(ASK)),
    'model-back-not-joined': ('app/agent-chat-model.js', 'if (at) at.text = `${at.text}\\n${b.text}`;', 'if (at) at.text = b.text;', U(ASK)),
    'mode-prefill-after-typed': ('app/agent-mode.js', 'st.text = st.text.trim() ? `${s}\\n${st.text}` : s;', 'st.text = st.text.trim() ? `${st.text}\\n${s}` : s;', U('agent-mode')),
    'mode-prefill-no-repaint': ('app/agent-mode.js', '      if (key) drafts.set(key, st.text, flying);\n      changed(["composer"]);', '      if (key) drafts.set(key, st.text, flying);', U('agent-mode')),
    'status-badge-asks-ignored': ('app/claude-status.js', '  if (Number.isInteger(asks) && asks > 0) return asks;', '', U('claude-status')),
    'status-badge-asks-lose-to-beat': ('app/claude-status.js', ['  if (Number.isInteger(asks) && asks > 0) return asks;', '  if (st === "waiting" || st === "blocked") return "one";'], ['', '  if (st === "waiting" || st === "blocked") return "one";\n  if (asks > 0) return asks;'], U('claude-status')),
    'status-badge-asks-not-integer': ('app/claude-status.js', 'if (Number.isInteger(asks) && asks > 0) return asks;', 'if (asks > 0) return asks;', U('claude-status')),
    'status-badge-number-not-applied': ('app/claude-status.js', 'if (Number.isInteger(kind) && kind > 0) p = nav.setAppBadge(kind);', 'if (false) p = nav.setAppBadge(kind);', U('claude-status')),
    # ---- Task 4: діалог оновлення й агенти
    'update-idle-restart-failed-code-refused': ('app/update-model.js', 'return idle.code === "restart-failed" ? { step: "manual" } : {', 'return false ? { step: "manual" } : {', U(UPD)),
    'update-idle-phase-not-named': ('app/update-model.js', 'idle.state === "applying" || idle.state === "restarting") ? idle.state : "waiting"', 'false) ? idle.state : "waiting"', U(UPD)),
    'update-idle-phase-restarting-lost': ('app/update-model.js', '(idle.state === "applying" || idle.state === "restarting")', '(idle.state === "applying")', U(UPD)),
    'update-fail-help-raw-code': ('app/update-model.js', ': { key: "upIdleFailed" });', ': { key: "upCode_generic", code });', U(UPD)),
    'update-fail-help-known-lost': ('app/update-model.js', 'KNOWN_CODES.includes(code) ? blockedHelp(code, latest) :', 'false ? blockedHelp(code, latest) :', U(UPD)),
    'update-agents-code-always': ('app/update-model.js', 'blocked === "busy" && agentsAreBusy === true ? AGENTS_CODE : blocked', 'blocked === "busy" ? AGENTS_CODE : blocked', U(UPD)),
    'update-agents-help-missing': ('app/update-model.js', '  if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE };\n', '', U(UPD)),
    'update-agents-busy-any-number': ('app/update-model.js', 'Number.isInteger(light.busy) && light.busy > 0', 'Number.isInteger(light.busy)', U(UPD)),
    'update-agent-tasks-zero': ('app/update-model.js', 'Math.max(1, Array.isArray(light && light.tasks)', 'Math.max(0, Array.isArray(light && light.tasks)', U(UPD)),
    'update-idle-never-reloads': ('app/update-model.js', '  if (known && resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return { step: "reload" };\n', '', U(UPD)),
    'update-idle-refused-ignored': ('app/update-model.js', 'if (st === "failed") return', 'if (false) return', U(UPD)),
    'update-idle-refused-no-code': ('app/update-model.js', 'typeof idle.code === "string" && idle.code ? idle.code : "error"', '"error"', U(UPD)),
    'update-idle-manual-ignored': ('app/update-model.js', 'if (st === "manual-restart") return', 'if (false) return', U(UPD)),
    'update-idle-restart-failed-ignored': ('app/update-model.js', 'resp.restart_failed === true) return { step: "manual" };', 'false) return { step: "manual" };', U(UPD)),
    'update-idle-no-deadline': ('app/update-model.js', 'if (ctx.now - ctx.startedAt > (ctx.limit ?? IDLE_WAIT_MS))', 'if (false)', U(UPD)),
    'update-idle-limit-ignored': ('app/update-model.js', '(ctx.limit ?? IDLE_WAIT_MS)', 'IDLE_WAIT_MS', U(UPD)),
    'update-view-agent-buttons-missing': ('app/update-view.js', '${agents ? `<div class="cv-ask-row">', '${false ? `<div class="cv-ask-row">', U(UPD)),
    'update-view-stop-first': ('app/update-view.js', '<button type="submit" data-up-act="idle">${esc(t("upAgents_idle"))}</button><button type="submit" class="cv-ask-danger" data-up-act="stop">${esc(t("upAgents_stop"))}</button>', '<button type="submit" class="cv-ask-danger" data-up-act="stop">${esc(t("upAgents_stop"))}</button><button type="submit" data-up-act="idle">${esc(t("upAgents_idle"))}</button>', U(UPD)),
    'update-view-stop-not-danger': ('app/update-view.js', '<button type="submit" class="cv-ask-danger" data-up-act="stop">', '<button type="submit" data-up-act="stop">', U(UPD)),
    'update-view-ok-stays-visible': ('app/update-view.js', '${restart || agents ? " hidden" : ""}', '${restart ? " hidden" : ""}', U(UPD)),
    'update-view-agents-with-restart-failed': ('app/update-view.js', 'help.code === AGENTS_CODE && !restart && !x.applying;', 'help.code === AGENTS_CODE && !x.applying;', U(UPD)),
    'update-view-agents-count-lost': ('app/update-view.js', 'help.code === AGENTS_CODE ? agentN : help.code', 'help.code', U(UPD)),
    'update-css-row-not-wrapping': ('app/styles.css', '.up .cv-ask-row{flex-wrap:wrap}', '.up .cv-ask-row{}', U(UPD)),
    # ---- Task 5/6: проводка в app.js (їх вбиває жива або вихідна перевірка)
    'update-view-offers-send': ('app/update-view.js', '${esc(t("upAgents_stop"))}</button></div>', '${esc(t("upAgents_stop"))}</button><button type="button" data-agm-act="send">Send anyway</button></div>', U(UPD)),
    'update-view-send-anyway-text': ('app/update-view.js', '${esc(t("upAgents_stop"))}</button></div>', '${esc(t("upAgents_stop"))}</button><span>Все одно відправити</span></div>', U(UPD)),
    'wiring-update-409-raw-code': ('app/app.js', "return code ? idleErrText(code, info.latest) : t('upErrNoAnswer');", "return code ? updateErrText(code, info.latest) : t('upErrNoAnswer');", U(UPD)),
    'wiring-dialog-refused-raw-code': ('app/app.js', 'return idleErrText(out.code, info.latest); }', 'return updateErrText(out.code, info.latest); }', U(UPD)),
    'wiring-watch-refused-raw-code': ('app/app.js', "else if (out.step === 'refused') agmNote(idleErrText(out.code, latest));", "else if (out.step === 'refused') agmNote(updateErrText(out.code, latest));", U(UPD)),
    'wiring-watch-auto-reload': ('app/app.js', "if (out.step === 'reload') agmStale();", "if (out.step === 'reload') location.reload();", U(UPD)),
    'wiring-watch-restarting-silent': ('app/app.js', "(p) => { if (p === 'restarting') agmNote(t('upIdleRestarting')); }", '() => {}', U(UPD)),
    'wiring-dialog-phase-lost': ('app/app.js', "(p) => status(t(p === 'restarting' ? 'upIdleRestarting' : 'upApplying'))", "(p) => status(t('upApplying'))", U(UPD)),
    'wiring-idle-probe-full-runtime': ('app/app.js', "machineGet('runtime?busy=1'))?.idleUpdate", "machineGet('runtime'))?.idleUpdate", U(UPD)),
    'wiring-manual-actions-not-hidden': ('app/app.js', 'ctl?.form?.querySelectorAll(\'[data-up-act], button[data-a="ok"]\').forEach((el) => el.setAttribute(\'hidden\', \'\'));', '', U(UPD)),
    'wiring-badge-one-input': ('app/app.js', 'const kind = badgeFor(claudeView, agmAsksTotal);', 'const kind = badgeFor(claudeView);', U(UPD)),
    'wiring-badge-stale-kept': ('app/app.js', 'if (agmAsksTotal) { agmAsksTotal = 0; paintBadge(); } ', '', U(UPD)),
    'wiring-watch-late-silent': ('app/app.js', "    else agmNote(t('upIdleLate'));\n", '', U(UPD)),
    'wiring-watch-flag-never-reset': ('app/app.js', '} finally { idleWatching = false; }', '} finally { }', U(UPD)),
    'wiring-dialog-cmd-glued': ('app/app.js', '  const h = idleFailHelp(code, latest);\n  return t(h.key, h.code);', '  const h = idleFailHelp(code, latest);\n  return h.command ? `${t(h.key, h.code)} ${h.command}` : t(h.key, h.code);', U(UPD)),
    'wiring-dialog-cmd-not-shown': ('app/app.js', 'idleCmdShow(ctl, idleErrCmd(out.code, info.latest)); ', '', U(UPD)),
    'wiring-card-visible-ignores-panel': ('app/app.js', 'function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen', 'function agmCardVisible() { return !homeOpen', U(UPD)),
    'wiring-card-visible-ignores-home': ('app/app.js', '(agentOpen || islCardsOn) && !homeOpen && agmAllowed()', '(agentOpen || islCardsOn) && agmAllowed()', U(UPD)),
    'wiring-card-visible-ignores-gate': ('app/app.js', '!homeOpen && agmAllowed() && !!agm', '!homeOpen && !!agm', U(UPD)),
    'wiring-card-visible-ignores-way': ('app/app.js', "!!agm && agm.way() === 'inside'; }", '!!agm; }', U(UPD)),
    'app-idle-probe-ignores-phase': ('app/app.js', "return out.step === 'wait' ? { ...out, phase: idlePhase(idle) } : out;", 'return out;', L(22)),
    'app-dialog-unknown-code-raw': ('app/app.js', 'return idleErrText(out.code, info.latest); }', 'return String(out.code); }', L(22)),
    'app-dialog-manual-actions-visible': ('app/app.js', 'ctl?.form?.querySelectorAll(\'[data-up-act], button[data-a="ok"]\').forEach((el) => el.setAttribute(\'hidden\', \'\'));', '', L(22)),
    'app-update-conflict-silent': ('app/app.js', "    return code ? idleErrText(code, info.latest) : t('upErrNoAnswer');", '    return undefined;', L(15)),
    'app-update-watch-refused-ignored': ('app/app.js', "    else if (out.step === 'refused') agmNote(idleErrText(out.code, latest));\n", '', L(13)),
    'app-update-dialog-reloads-without-wait': ('app/app.js', "const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS, (p) => status(t(p === 'restarting' ? 'upIdleRestarting' : 'upApplying')));", "const out = { step: 'reload' };", L(15)),
    'app-ask-poll-not-scheduled': ('app/app.js', 'setInterval(pollAgentAsks, CLAUDE_EVERY_MS);\n', '', L(6)),
    'app-ask-poll-single-tab-guard': ('app/app.js', 'if (agmUiStale) return;\n  const seq = ++agmAsksSeq;', 'if (agmUiStale || tabs.length < 2) return;\n  const seq = ++agmAsksSeq;', L(6)),
    'app-ask-poll-hidden-skipped': ('app/app.js', 'if (agmUiStale) return;\n  const seq = ++agmAsksSeq;', "if (agmUiStale || document.visibilityState !== 'visible') return;\n  const seq = ++agmAsksSeq;", L(8)),
    'app-ask-toast-while-hidden': ('app/app.js', "  if (document.visibilityState !== 'visible') return;\n  const sp = spaceNow()?.id ?? '';\n  const out = askToasts(", "  const sp = spaceNow()?.id ?? '';\n  const out = askToasts(", L(8)),
    'app-ask-no-seq-guard': ('app/app.js', '  if (seq !== agmAsksSeq) return;\n  const asks = ', '  const asks = ', L(7)),
    'app-ask-poll-ignores-stale': ('app/app.js', 'if (agmUiStale) return;\n  const seq = ++agmAsksSeq;', 'const seq = ++agmAsksSeq;', L(9)),
    'app-ask-toast-go-other-space': ('app/app.js', '{ here: sp, titleOf: agmAskTitle }', '{ here: out.fresh[0]?.space ?? sp, titleOf: agmAskTitle }', L(8)),
    'app-ask-title-raw-id': ('app/app.js', "return typeof hit?.title === 'string' ? hit.title.trim() : '';", "return typeof hit?.title === 'string' ? hit.title.trim() : a.task;", L(8)),
    'app-ask-current-excluded-when-hidden': ('app/app.js', "agmCardVisible() ? { space: sp, task: currentTaskId, chat: agm.state.chatId || '' } : null", "{ space: sp, task: currentTaskId, chat: agm.state.chatId || '' }", L(8)),
    'app-settings-warning-missing': ('app/agent-views.js', '${inner}${rtWarnHTML(snap, state)}', '${inner}', L(18)),
    'app-asks-poll-without-spaces': ('app/app.js', 'async function pollAgentAsks() {\n  if (spacesResp?.off || !spaceNow()) return;', 'async function pollAgentAsks() {', LM(28)),
    'app-asks-first-poll-missing': ('app/app.js', '    await render();\n    agmAsksFirstPoll();', '    await render();', L(8)),
    'app-ask-never-suppressed': ('app/app.js', "agmCardVisible() ? { space: sp, task: currentTaskId, chat: agm.state.chatId || '' } : null", 'null', U(UPD)),
    'app-ask-card-visible-ignores-chat': ('app/app.js', "{ space: sp, task: currentTaskId, chat: agm.state.chatId || '' }", '{ space: sp, task: currentTaskId }', L(8)),
    'app-ask-card-visible-ignores-panel': ('app/app.js', 'function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen', 'function agmCardVisible() { return !homeOpen', L(8)),
    'app-ask-card-visible-ignores-way': ('app/app.js', "!!agm && agm.way() === 'inside'; }", '!!agm; }', L(8)),
    'app-ask-title-ignores-tab-space': ('app/app.js', "tabs.find((x) => x.id === a.task && (x.space ?? '') === a.space)", 'tabs.find((x) => x.id === a.task)', L(8)),
    # RETIRED 15.12.2026: 'app-ask-title-ignores-list-space' — its target `mine ? … : null` was dead code after `if (!mine) return ''` and was removed (refactor); the guard is the early return, pinned by `wiring-ask-title-other-space`.
    'app-badge-two-writers': ('app/app.js', 'if (total !== agmAsksTotal) { agmAsksTotal = total; paintBadge(); }', "if (total !== agmAsksTotal) { agmAsksTotal = total; applyBadge(navigator, total > 0 ? total : 'none'); }", L(7)),
    'app-update-light-read-missing': ('app/app.js', "if (info.blocked === 'busy' || agmAllowed()) { try { light = await", "if (false) { try { light = await", L(13)),
    'app-update-no-boot-guard': ('app/app.js', "  if (!prevBoot) return t('upErrNoAnswer');\n  let r;", '  let r;', L(17)),
    'app-update-stop-text-not-stashed': ('app/app.js', "if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(", "if (false) { try { localStorage.setItem(BACK_KEY, stashBack(", L(16)),
    'app-update-route-swapped': ('app/app.js', "kind === 'stop' ? 'update-stop' : 'update-when-idle'", "kind === 'stop' ? 'update-when-idle' : 'update-stop'", L(13)),
    'app-update-back-not-applied': ('app/app.js', '  agm.init();\n  agmApplyBack(agm);\n', '  agm.init();\n', L(16)),
    'app-update-back-live-missing': ('app/app.js', '  agmApplyBack(agm, true);\n  status(t(', '  status(t(', L(16)),
    'app-update-back-never-dropped': ('app/app.js', "  agmDropBack(agm);\n  if (out.step === 'refused')", "  if (out.step === 'refused')", L(15)),
    'app-update-back-not-kept-for-reload': ('app/app.js', '  agmApplyBack(agm, true);\n  status(t(', '  agmApplyBack(agm);\n  status(t(', L(16)),
    'app-update-watch-auto-reload': ('app/app.js', "if (out.step === 'reload') agmStale();", "if (out.step === 'reload') location.reload();", L(14)),
    'app-update-watch-manual-ignored': ('app/app.js', "    else if (out.step === 'manual') agmNote(t('upRestartManual'));\n", '', L(21)),
    'app-update-watch-single-flight': ('app/app.js', '  if (idleWatching) return;\n  idleWatching = true;', '  idleWatching = true;', L(21)),
    'app-badge-stale-kept': ('app/app.js', 'if (agmAsksTotal) { agmAsksTotal = 0; paintBadge(); } ', '', L(9)),
    'app-update-watch-flag-never-reset': ('app/app.js', '} finally { idleWatching = false; }', '} finally { }', L(21)),
    'app-dialog-cmd-not-shown': ('app/app.js', '    if (code) idleCmdShow(ctl, idleErrCmd(code, info.latest));\n', '', L(15)),
    # ---- Task 6: підробний `claude`
    'update-stop-any-active-state': ('app/serve.py', "if stop and _IDLE_UPDATE['state'] == 'waiting' else []", "if stop else []", PY('tests.test_agent_http.UpdateDeferral.test_stop_stops_agents_only_while_the_update_is_still_waiting')),
    'update-idle-reload-without-boot': ('app/update-model.js', 'if (known && resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot)', 'if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot)', U('agent-update-busy')),
    'update-idle-restart-failed-without-boot': ('app/update-model.js', 'if (known && resp && resp.boot === ctx.prevBoot && resp.restart_failed === true)', 'if (resp && resp.boot === ctx.prevBoot && resp.restart_failed === true)', U('agent-update-busy')),
    'update-idle-blocks-nothing': ('app/update-model.js', '(idle.state === "applying" || idle.state === "restarting" || idle.state === "manual-restart" || (idle.state === "failed" && idle.code === "restart-failed"))', 'false', U('agent-update-busy')),
    'wiring-dialog-idle-blocks-ignored': ('app/app.js', "const idleBlocked = idleBlocksActions(light?.idleUpdate);", "const idleBlocked = false;", U(UPD)),
    'app-dialog-idle-blocks-ignored': ('app/app.js', "const idleBlocked = idleBlocksActions(light?.idleUpdate);", "const idleBlocked = false;", L(21)),
    'wiring-dialog-submit-without-click-stops': ('app/app.js', "agentsUpdate(clicked || 'idle', info", "agentsUpdate(clicked || 'stop', info", U(UPD)),
    'wiring-dialog-agents-falls-to-apply': ('app/app.js', "        if (agentsDialog) return idleManual ? t('upRestartManual') : t('upApplying');\n", "", U(UPD)),
    'wiring-ask-title-other-space': ('app/app.js', "  if (!mine) return '';   // назву шукає лише поточний простір: вкладки чи списки чужого простору не читаємо\n", "", U(UPD)),
    'wiring-agents-dialog-auto-reload': ('app/app.js', "agmStale(); return undefined; }   // сторінку", "location.reload(); return undefined; }   // сторінку", U(UPD)),
    'wiring-agents-back-lost-without-storage': ('app/app.js', "if (b?.text) agm.prefill(b.text);", "if (false) agm.prefill(b.text);", U(UPD)),
    'wiring-agents-act-not-reset': ('app/app.js', "        agentsAct = '';   // скидається одразу", "        // скидається одразу", U(UPD)),
    'wiring-agents-dialog-says-reloading': ('app/app.js', "if (out.step === 'reload') { agmStale();", "if (out.step === 'reload') { status(t('upDone')); agmStale();", U(UPD)),
    'app-dialog-installed-text': ('app/app.js', "if (out.step === 'reload') { agmStale();", "if (out.step === 'reload') { status(t('upDone')); agmStale();", L(16)),
    'fake-hold-no-wait-ends-turn': ('tests/fixtures/claude/fake_claude.py', 'while not (marker and os.path.exists(marker)):', 'while False:', PY('tests.test_fake_claude.Run.test_hold_without_a_release_ends_on_sigint_like_wait')),
    'fake-hold-returns-at-once': ('tests/fixtures/claude/fake_claude.py', 'while not (marker and os.path.exists(marker)):', 'while False:', PY('tests.test_fake_claude.Run.test_hold_waits_for_the_release_file_next_to_the_log_and_then_ends_the_turn')),
    # ---- Task 7: охоронці стадії A
    'scope-compact': ('app/app.js', 'const AGM_NOTE_MS = 20000;', 'const AGM_NOTE_MS = 20000; const sendCompact = () => "/compact";', U('agent-stage-a-scope')),
    'scope-adapter-install': ('app/app.js', 'const AGM_NOTE_MS = 20000;', 'const AGM_NOTE_MS = 20000; const rtInstall = "runtime/install";', U('agent-stage-a-scope')),
    'scope-ring': ('app/app.js', 'const AGM_NOTE_MS = 20000;', 'const AGM_NOTE_MS = 20000; const ring = "agc-ring";', U('agent-stage-a-scope')),
    'scope-reload-token': ('app/app.js', 'const AGM_NOTE_MS = 20000;', 'const AGM_NOTE_MS = 20000; const reloadToken = 1;', U('agent-stage-a-scope')),
    'scope-compact-py': ('app/agent_runner.py', 'import dataclasses\n', 'import dataclasses\n_SEND = "/compact"\n', U('agent-stage-a-scope')),
    'scope-subdir': ('app/pwa/icon-spec.mjs', '/**\n * Специфікація значків', '/** /compact\n * Специфікація значків', U('agent-stage-a-scope')),
    'scope-html': ('app/index.html', '<head>', '<head><!-- agc-ring -->', U('agent-stage-a-scope')),
    'scope-package-adapter': ('package.json', '"private": true,', '"private": true, "x-acp": "claude-code-acp",', U('agent-stage-a-scope')),
    'scope-separator': ('app/app.js', 'const AGM_NOTE_MS = 20000;', 'const AGM_NOTE_MS = 20000; const skill_picker = 1;', U('agent-stage-a-scope')),
    'scope-fast-py': ('app/agent_runner.py', 'import dataclasses\n', 'import dataclasses\nfast_mode = 1\n', U('agent-stage-a-scope')),
    'scope-fast-mode': ('app/agent-views.js', 'export const MODELS = Object.freeze(', 'const fastMode = 1; export const MODELS = Object.freeze(', U('agent-stage-a-scope')),
    'scope-install-route-py': ('app/agent_routes.py', 'import agent_policy\n', "import agent_policy\n_RT_INSTALL = '/api/agent/runtime/install'\n", U('agent-stage-a-scope')),
    'scope-adapter-name-py': ('bin/deai-permission-mcp.py', 'import threading\n', "import threading\n_PKG = 'claude-agent-acp'\n", U('agent-stage-a-scope')),
    'whats-new-out-of-order': ('app/whats-new.json', '{\n  "0.42.0": {', '{\n  "0.99.0": {', U('whats-new-data')),
}


_restore = []          # [(path, original)]: файл, що зараз мутований, повертається на місце навіть при Ctrl-C чи SIGTERM


def _undo():
    while _restore:
        path, orig = _restore.pop()
        open(path, 'w', encoding='utf-8').write(orig)


atexit.register(_undo)
for _sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    signal.signal(_sig, lambda *_: sys.exit(130))


def anchors_ok(name):
    """Фрагмент(и) рядка знайдено рівно по одному разу? Файла ще нема (його створює пізніший крок плану) — `BAD-ANCHOR` ЦЬОГО рядка, а не збій прогону."""
    path, old, _new, _cmd = MUTATIONS[name]
    olds = old if isinstance(old, list) else [old]
    try:
        src = open(path, encoding='utf-8').read()
    except FileNotFoundError:
        return False
    return all(src.count(o) == 1 for o in olds)


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    olds, news = (old, new) if isinstance(old, list) else ([old], [new])     # список: охоронців кілька, мутація знімає їх усі разом
    if not anchors_ok(name):
        return 'BAD-ANCHOR'
    src = open(path, encoding='utf-8').read()
    mutated = src
    for o, n in zip(olds, news):
        mutated = mutated.replace(o, n)
    _restore.append((path, src))
    open(path, 'w', encoding='utf-8').write(mutated)
    home, deai = tempfile.mkdtemp(prefix='mut-home-'), tempfile.mkdtemp(prefix='mut-deai-')
    env = dict(os.environ, HOME=home, DEAI_HOME=deai)           # жодна мутація не торкається справжнього ~/.deai
    limit = LIVE_LIMIT_S if any('tests/live/' in c for c in cmd) else LIMIT_S
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, start_new_session=True)
    try:
        try:
            p.communicate(timeout=limit)
            res = 'killed' if p.returncode != 0 else 'SURVIVED'
        except subprocess.TimeoutExpired:
            res = 'killed' if name in HANG_IS_RED else 'TIMEOUT'
            try:                                                 # лише СВОЯ група процесів, за pid власного нащадка: жодного pkill за шаблоном
                os.killpg(p.pid, signal.SIGTERM)
                p.communicate(timeout=10)
            except (subprocess.TimeoutExpired, ProcessLookupError):
                try: os.killpg(p.pid, signal.SIGKILL)
                except ProcessLookupError: pass
                p.communicate()
    finally:
        _undo()
        for d in (home, deai):
            shutil.rmtree(d, ignore_errors=True)
    return res


MARKERS = ('serve.py', 'fake_claude.py', 'chrom', 'headless_shell', 'signal.SIG_IGN', 'time.sleep(300)')


def orphans():
    """Осиротілі (ppid 1) серверні, фальшиві-агентські й браузерні процеси, яких мутований прогін міг лишити. Чужі живі процеси (з живим батьком) сюди не потрапляють."""
    out = subprocess.run(['ps', '-axo', 'pid=,ppid=,command='], capture_output=True, text=True).stdout
    found = []
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3 and parts[1] == '1' and any(m in parts[2] for m in MARKERS):
            found.append(line.strip())
    return found


if __name__ == '__main__':
    if sys.argv[1:2] == ['--anchors']:                       # `--anchors` — усі рядки; `--anchors <імʼя…>` — лише названі
        want = sys.argv[2:] or list(MUTATIONS)
        unknown = [n for n in want if n not in MUTATIONS]
        for n in unknown:
            print('UNKNOWN-ROW ' + n)
        bad = [n for n in want if n in MUTATIONS and not anchors_ok(n)]
        for n in bad:
            print('BAD-ANCHOR  ' + n)
        print(f'rows: {len(want)}, bad anchors: {len(bad)}, unknown: {len(unknown)}')
        sys.exit(1 if bad or unknown else 0)
    is_live = lambda n: any('tests/live/' in c for c in MUTATIONS[n][3])
    pick = {'all': lambda n: True, 'unit': lambda n: not is_live(n), 'live': is_live}       # `unit` — лише швидкі рядки, `live` — рядки з Chromium
    names = [n for n in MUTATIONS if pick[sys.argv[1]](n)] if sys.argv[1:2] and sys.argv[1] in pick else sys.argv[1:]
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

| Row | File | Fragment replaced | Killed by |
|---|---|---|---|
| `views-settings-row-not-card` | `app/agent-views.js` | `return row(state, runtimeRowHTML(snap));` | `agent-settings.test.mjs` |
| `views-settings-state-from-prototype` | `app/agent-views.js` | `Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown"; retu…` | `agent-settings.test.mjs` |
| `views-settings-loading-blank` | `app/agent-views.js` | `: row("loading", '<span class="agc-rt__state" role="status">${esc(tr("…` | `agent-settings.test.mjs` |
| `views-settings-failed-no-retry` | `app/agent-views.js` | `row("failed", runtimeRowHTML(null))` | `agent-settings.test.mjs` |
| `views-section-parts-not-listed` | `app/agent-views.js` | `export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) …` | `agent-settings.test.mjs` |
| `views-settings-warning-missing` | `app/agent-views.js` | `${inner}${rtWarnHTML(snap, state)}` | `agent-settings.test.mjs` |
| `views-settings-warning-unescaped` | `app/agent-views.js` | `${esc(tr(key, v, tested))}` | `agent-settings.test.mjs` |
| `views-settings-warning-any-state` | `app/agent-views.js` | `snap && state === "ready" ?` | `agent-settings.test.mjs` |
| `views-settings-warning-any-value` | `app/agent-views.js` | `({ newer: "agmRtWarnNewer", older: "agmRtWarnOlder" })[snap.warning]` | `agent-settings.test.mjs` |
| `views-settings-defaults-added` | `app/agent-views.js` | `return row(state, runtimeRowHTML(snap));` | `agent-settings.test.mjs` |
| `views-settings-no-prefix-state` | `app/connections-view.js` | `if (sec === "agent") return wrap(agentSectionHTML(v));` | `agent-settings.test.mjs` |
| `wiring-settings-click-not-wired` | `app/app.js` | `if (rt && connOpen()) { agmRtAction(rt.dataset.agmAct); return; }` | `connections-wiring.test.mjs` |
| `wiring-settings-csec-no-load` | `app/app.js` | `if (connSec === 'agent') { agmRtLoad(true); agbLoad(); }` | `connections-wiring.test.mjs` |
| `wiring-settings-own-clipboard` | `app/app.js` | `if (act === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }` | `connections-wiring.test.mjs` |
| `wiring-settings-probe-any-section` | `app/app.js` | `if (connSec === 'agent') agmRtLoad(true);` | `connections-wiring.test.mjs` |
| `settings-rtsig-ignores-warning` | `app/app.js` | `d.claude?.tested, d.warning, d.busy` | `connections-wiring.test.mjs` |
| `wiring-settings-dead-token-spins` | `app/app.js` | `if (!agmUiDead(e) && seq !== agmRt.seq) return;` | `connections-wiring.test.mjs` |
| `app-settings-not-loaded-on-open` | `app/app.js` | `if (connSec === 'agent') agmRtLoad(true);` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-no-seq-guard` | `app/app.js` | `if (seq !== agmRt.seq) return; const changed` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-repaint-always` | `app/app.js` | `if (changed) repaintSettingsSec('agent'); }` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-failed-no-state` | `app/app.js` | `if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repai…` | `agent-flows.test.mjs` (live test 20) |
| `app-settings-recheck-not-read` | `app/app.js` | `if (act === 'rt-recheck') await agmRtLoad(true);` | `agent-flows.test.mjs` (live test 20) |
| `app-settings-dead-token-spins` | `app/app.js` | `if (!agmUiDead(e) && seq !== agmRt.seq) return;` | `agent-flows.test.mjs` (live test 9) |
| `settings-section-missing` | `app/settings-model.js` | `export const SECTIONS = ["space", "mods", "agents", "agent", "app", "u…` | `agent-settings.test.mjs` |
| `settings-nav-item-missing` | `app/settings-model.js` | `{ group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" …` | `agent-settings.test.mjs` |
| `settings-nav-item-wrong-group` | `app/settings-model.js` | `{ group: "space", id: "agent", icon: "agent"` | `agent-settings.test.mjs` |
| `settings-view-section-empty` | `app/connections-view.js` | `if (sec === "agent") return wrap(agentSectionHTML(v));` | `agent-settings.test.mjs` |
| `model-ask-toast-includes-current` | `app/agent-chat-model.js` | `if ('${a.space}/${a.task}' === cur && (current.chat == null \|\| a.cha…` | `agent-asks-back.test.mjs` |
| `model-ask-toast-chat-ignored` | `app/agent-chat-model.js` | `(current.chat == null \|\| a.chat === current.chat)` | `agent-asks-back.test.mjs` |
| `model-ask-toast-repeats` | `app/agent-chat-model.js` | `if (!seen.has(key)) fresh.push(` | `agent-asks-back.test.mjs` |
| `model-ask-toast-key-ignores-space` | `app/agent-chat-model.js` | `const key = '${a.space}/${a.task}/${a.request}';` | `agent-asks-back.test.mjs` |
| `model-ask-toast-garbage-crashes` | `app/agent-chat-model.js` | `if (!a \|\| typeof a !== "object") continue;` | `agent-asks-back.test.mjs` |
| `model-ask-toast-excludes-without-current` | `app/agent-chat-model.js` | `if ('${a.space}/${a.task}' === cur && (current.chat == null \|\| a.cha…` | `agent-asks-back.test.mjs` |
| `model-toast-title-raw-id` | `app/agent-chat-model.js` | `if (!title) return { key: "agmAskAway", arg: undefined, go };` | `agent-asks-back.test.mjs` |
| `model-toast-many-not-aggregated` | `app/agent-chat-model.js` | `if (list.length > 1) return { key: "agmAskMany", arg: list.length, go …` | `agent-asks-back.test.mjs` |
| `model-toast-question-as-permission` | `app/agent-chat-model.js` | `key: list[0].type === "ask" ? "agmAskQuest" : "agmAskPerm"` | `agent-asks-back.test.mjs` |
| `model-toast-go-other-space` | `app/agent-chat-model.js` | `const near = list.find((a) => a.space === here) \|\| null;` | `agent-asks-back.test.mjs` |
| `model-back-not-removed-after-take` | `app/agent-chat-model.js` | `rest: rest.length ? JSON.stringify(rest) : null` | `agent-asks-back.test.mjs` |
| `model-back-other-space-taken` | `app/agent-chat-model.js` | `const mine = list.filter((x) => x && backKey(x) === key);` | `agent-asks-back.test.mjs` |
| `model-back-empty-kept` | `app/agent-chat-model.js` | `if (!b \|\| typeof b.text !== "string" \|\| !b.text.trim()) continue;` | `agent-asks-back.test.mjs` |
| `model-back-not-joined` | `app/agent-chat-model.js` | `if (at) at.text = '${at.text}\n${b.text}';` | `agent-asks-back.test.mjs` |
| `mode-prefill-after-typed` | `app/agent-mode.js` | `st.text = st.text.trim() ? '${s}\n${st.text}' : s;` | `agent-mode.test.mjs` |
| `mode-prefill-no-repaint` | `app/agent-mode.js` | `if (key) drafts.set(key, st.text, flying); changed(["composer"]);` | `agent-mode.test.mjs` |
| `status-badge-asks-ignored` | `app/claude-status.js` | `if (Number.isInteger(asks) && asks > 0) return asks;` | `claude-status.test.mjs` |
| `status-badge-asks-lose-to-beat` | `app/claude-status.js` | `if (Number.isInteger(asks) && asks > 0) return asks;` + `if (st === "waiting" \|\| st === "blocked") return "one";` | `claude-status.test.mjs` |
| `status-badge-asks-not-integer` | `app/claude-status.js` | `if (Number.isInteger(asks) && asks > 0) return asks;` | `claude-status.test.mjs` |
| `status-badge-number-not-applied` | `app/claude-status.js` | `if (Number.isInteger(kind) && kind > 0) p = nav.setAppBadge(kind);` | `claude-status.test.mjs` |
| `update-idle-restart-failed-code-refused` | `app/update-model.js` | `return idle.code === "restart-failed" ? { step: "manual" } : {` | `agent-update-busy.test.mjs` |
| `update-idle-phase-not-named` | `app/update-model.js` | `idle.state === "applying" \|\| idle.state === "restarting") ? idle.sta…` | `agent-update-busy.test.mjs` |
| `update-idle-phase-restarting-lost` | `app/update-model.js` | `(idle.state === "applying" \|\| idle.state === "restarting")` | `agent-update-busy.test.mjs` |
| `update-fail-help-raw-code` | `app/update-model.js` | `: { key: "upIdleFailed" });` | `agent-update-busy.test.mjs` |
| `update-fail-help-known-lost` | `app/update-model.js` | `KNOWN_CODES.includes(code) ? blockedHelp(code, latest) :` | `agent-update-busy.test.mjs` |
| `update-agents-code-always` | `app/update-model.js` | `blocked === "busy" && agentsAreBusy === true ? AGENTS_CODE : blocked` | `agent-update-busy.test.mjs` |
| `update-agents-help-missing` | `app/update-model.js` | `if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE…` | `agent-update-busy.test.mjs` |
| `update-agents-busy-any-number` | `app/update-model.js` | `Number.isInteger(light.busy) && light.busy > 0` | `agent-update-busy.test.mjs` |
| `update-agent-tasks-zero` | `app/update-model.js` | `Math.max(1, Array.isArray(light && light.tasks)` | `agent-update-busy.test.mjs` |
| `update-idle-never-reloads` | `app/update-model.js` | `if (known && resp && typeof resp.boot === "string" && resp.boot !== ct…` | `agent-update-busy.test.mjs` |
| `update-idle-refused-ignored` | `app/update-model.js` | `if (st === "failed") return` | `agent-update-busy.test.mjs` |
| `update-idle-refused-no-code` | `app/update-model.js` | `typeof idle.code === "string" && idle.code ? idle.code : "error"` | `agent-update-busy.test.mjs` |
| `update-idle-manual-ignored` | `app/update-model.js` | `if (st === "manual-restart") return` | `agent-update-busy.test.mjs` |
| `update-idle-restart-failed-ignored` | `app/update-model.js` | `resp.restart_failed === true) return { step: "manual" };` | `agent-update-busy.test.mjs` |
| `update-idle-no-deadline` | `app/update-model.js` | `if (ctx.now - ctx.startedAt > (ctx.limit ?? IDLE_WAIT_MS))` | `agent-update-busy.test.mjs` |
| `update-idle-limit-ignored` | `app/update-model.js` | `(ctx.limit ?? IDLE_WAIT_MS)` | `agent-update-busy.test.mjs` |
| `update-view-agent-buttons-missing` | `app/update-view.js` | `${agents ? '<div class="cv-ask-row">` | `agent-update-busy.test.mjs` |
| `update-view-stop-first` | `app/update-view.js` | `<button type="submit" data-up-act="idle">${esc(t("upAgents_idle"))}</b…` | `agent-update-busy.test.mjs` |
| `update-view-stop-not-danger` | `app/update-view.js` | `<button type="submit" class="cv-ask-danger" data-up-act="stop">` | `agent-update-busy.test.mjs` |
| `update-view-ok-stays-visible` | `app/update-view.js` | `${restart \|\| agents ? " hidden" : ""}` | `agent-update-busy.test.mjs` |
| `update-view-agents-with-restart-failed` | `app/update-view.js` | `help.code === AGENTS_CODE && !restart && !x.applying;` | `agent-update-busy.test.mjs` |
| `update-view-agents-count-lost` | `app/update-view.js` | `help.code === AGENTS_CODE ? agentN : help.code` | `agent-update-busy.test.mjs` |
| `update-css-row-not-wrapping` | `app/styles.css` | `.up .cv-ask-row{flex-wrap:wrap}` | `agent-update-busy.test.mjs` |
| `update-view-offers-send` | `app/update-view.js` | `${esc(t("upAgents_stop"))}</button></div>` | `agent-update-busy.test.mjs` |
| `update-view-send-anyway-text` | `app/update-view.js` | `${esc(t("upAgents_stop"))}</button></div>` | `agent-update-busy.test.mjs` |
| `wiring-update-409-raw-code` | `app/app.js` | `return code ? idleErrText(code, info.latest) : t('upErrNoAnswer');` | `agent-update-busy.test.mjs` |
| `wiring-dialog-refused-raw-code` | `app/app.js` | `return idleErrText(out.code, info.latest); }` | `agent-update-busy.test.mjs` |
| `wiring-watch-refused-raw-code` | `app/app.js` | `else if (out.step === 'refused') agmNote(idleErrText(out.code, latest)…` | `agent-update-busy.test.mjs` |
| `wiring-watch-auto-reload` | `app/app.js` | `if (out.step === 'reload') agmStale();` | `agent-update-busy.test.mjs` |
| `wiring-watch-restarting-silent` | `app/app.js` | `(p) => { if (p === 'restarting') agmNote(t('upIdleRestarting')); }` | `agent-update-busy.test.mjs` |
| `wiring-dialog-phase-lost` | `app/app.js` | `(p) => status(t(p === 'restarting' ? 'upIdleRestarting' : 'upApplying'…` | `agent-update-busy.test.mjs` |
| `wiring-idle-probe-full-runtime` | `app/app.js` | `machineGet('runtime?busy=1'))?.idleUpdate` | `agent-update-busy.test.mjs` |
| `wiring-manual-actions-not-hidden` | `app/app.js` | `ctl?.form?.querySelectorAll('[data-up-act], button[data-a="ok"]').forE…` | `agent-update-busy.test.mjs` |
| `wiring-badge-one-input` | `app/app.js` | `const kind = badgeFor(claudeView, agmAsksTotal);` | `agent-update-busy.test.mjs` |
| `wiring-badge-stale-kept` | `app/app.js` | `if (agmAsksTotal) { agmAsksTotal = 0; paintBadge(); }` | `agent-update-busy.test.mjs` |
| `wiring-watch-late-silent` | `app/app.js` | `else agmNote(t('upIdleLate'));` | `agent-update-busy.test.mjs` |
| `wiring-watch-flag-never-reset` | `app/app.js` | `} finally { idleWatching = false; }` | `agent-update-busy.test.mjs` |
| `wiring-dialog-cmd-glued` | `app/app.js` | `const h = idleFailHelp(code, latest); return t(h.key, h.code);` | `agent-update-busy.test.mjs` |
| `wiring-dialog-cmd-not-shown` | `app/app.js` | `idleCmdShow(ctl, idleErrCmd(out.code, info.latest));` | `agent-update-busy.test.mjs` |
| `wiring-card-visible-ignores-panel` | `app/app.js` | `function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen` |
| `wiring-card-visible-ignores-home` | `app/app.js` | `(agentOpen || islCardsOn) && !homeOpen && agmAllowed()` |
| `wiring-card-visible-ignores-gate` | `app/app.js` | `!homeOpen && agmAllowed() && !!agm` | `agent-update-busy.test.mjs` |
| `wiring-card-visible-ignores-way` | `app/app.js` | `!!agm && agm.way() === 'inside'; }` | `agent-update-busy.test.mjs` |
| `app-idle-probe-ignores-phase` | `app/app.js` | `return out.step === 'wait' ? { ...out, phase: idlePhase(idle) } : out;` | `agent-flows.test.mjs` (live test 22) |
| `app-dialog-unknown-code-raw` | `app/app.js` | `return idleErrText(out.code, info.latest); }` | `agent-flows.test.mjs` (live test 22) |
| `app-dialog-manual-actions-visible` | `app/app.js` | `ctl?.form?.querySelectorAll('[data-up-act], button[data-a="ok"]').forE…` | `agent-flows.test.mjs` (live test 22) |
| `app-update-conflict-silent` | `app/app.js` | `return code ? idleErrText(code, info.latest) : t('upErrNoAnswer');` | `agent-flows.test.mjs` (live test 15) |
| `app-update-watch-refused-ignored` | `app/app.js` | `else if (out.step === 'refused') agmNote(idleErrText(out.code, latest)…` | `agent-flows.test.mjs` (live test 13) |
| `app-update-dialog-reloads-without-wait` | `app/app.js` | `const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS, (p) =>…` | `agent-flows.test.mjs` (live test 15) |
| `app-ask-poll-not-scheduled` | `app/app.js` | `setInterval(pollAgentAsks, CLAUDE_EVERY_MS);` | `agent-flows.test.mjs` (live test 6) |
| `app-ask-poll-single-tab-guard` | `app/app.js` | `if (agmUiStale) return; const seq = ++agmAsksSeq;` | `agent-flows.test.mjs` (live test 6) |
| `app-ask-poll-hidden-skipped` | `app/app.js` | `if (agmUiStale) return; const seq = ++agmAsksSeq;` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-toast-while-hidden` | `app/app.js` | `if (document.visibilityState !== 'visible') return; const sp = spaceNo…` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-no-seq-guard` | `app/app.js` | `if (seq !== agmAsksSeq) return; const asks =` | `agent-flows.test.mjs` (live test 7) |
| `app-ask-poll-ignores-stale` | `app/app.js` | `if (agmUiStale) return; const seq = ++agmAsksSeq;` | `agent-flows.test.mjs` (live test 9) |
| `app-ask-toast-go-other-space` | `app/app.js` | `{ here: sp, titleOf: agmAskTitle }` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-title-raw-id` | `app/app.js` | `return typeof hit?.title === 'string' ? hit.title.trim() : '';` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-current-excluded-when-hidden` | `app/app.js` | `agmCardVisible() ? { space: sp, task: currentTaskId, chat: agm.state.c…` | `agent-flows.test.mjs` (live test 8) |
| `app-settings-warning-missing` | `app/agent-views.js` | `${inner}${rtWarnHTML(snap, state)}` | `agent-flows.test.mjs` (live test 18) |
| `app-asks-poll-without-spaces` | `app/app.js` | `async function pollAgentAsks() { if (spacesResp?.off \|\| !spaceNow())…` | `agent-mode.test.mjs` (live test 28) |
| `app-asks-first-poll-missing` | `app/app.js` | `await render(); agmAsksFirstPoll();` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-never-suppressed` | `app/app.js` | `agmCardVisible() ? { space: sp, task: currentTaskId, chat: agm.state.c…` | `agent-update-busy.test.mjs` |
| `app-ask-card-visible-ignores-chat` | `app/app.js` | `{ space: sp, task: currentTaskId, chat: agm.state.chatId \|\| '' }` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-card-visible-ignores-panel` | `app/app.js` | `function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-card-visible-ignores-way` | `app/app.js` | `!!agm && agm.way() === 'inside'; }` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-title-ignores-tab-space` | `app/app.js` | `tabs.find((x) => x.id === a.task && (x.space ?? '') === a.space)` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-title-ignores-list-space` | RETIRED 15.12.2026 | its target `mine ? … : null` became dead code after `if (!mine) return ''` and was removed; the guard is the early return, pinned by `wiring-ask-title-other-space` | — |
| `app-badge-two-writers` | `app/app.js` | `if (total !== agmAsksTotal) { agmAsksTotal = total; paintBadge(); }` | `agent-flows.test.mjs` (live test 7) |
| `app-update-light-read-missing` | `app/app.js` | `if (info.blocked === 'busy' \|\| agmAllowed()) { try { light = await` | `agent-flows.test.mjs` (live test 13) |
| `app-update-no-boot-guard` | `app/app.js` | `if (!prevBoot) return t('upErrNoAnswer'); let r;` | `agent-flows.test.mjs` (live test 17) |
| `app-update-stop-text-not-stashed` | `app/app.js` | `if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(` | `agent-flows.test.mjs` (live test 16) |
| `app-update-route-swapped` | `app/app.js` | `kind === 'stop' ? 'update-stop' : 'update-when-idle'` | `agent-flows.test.mjs` (live test 13) |
| `app-update-back-not-applied` | `app/app.js` | `agm.init(); agmApplyBack(agm);` | `agent-flows.test.mjs` (live test 16) |
| `app-update-back-live-missing` | `app/app.js` | `agmApplyBack(agm, true); status(t(` | `agent-flows.test.mjs` (live test 16) |
| `app-update-back-never-dropped` | `app/app.js` | `agmDropBack(agm); if (out.step === 'refused')` | `agent-flows.test.mjs` (live test 15) |
| `app-update-back-not-kept-for-reload` | `app/app.js` | `agmApplyBack(agm, true); status(t(` | `agent-flows.test.mjs` (live test 16) |
| `app-update-watch-auto-reload` | `app/app.js` | `if (out.step === 'reload') agmStale();` | `agent-flows.test.mjs` (live test 14) |
| `app-update-watch-manual-ignored` | `app/app.js` | `else if (out.step === 'manual') agmNote(t('upRestartManual'));` | `agent-flows.test.mjs` (live test 21) |
| `app-update-watch-single-flight` | `app/app.js` | `if (idleWatching) return; idleWatching = true;` | `agent-flows.test.mjs` (live test 21) |
| `app-badge-stale-kept` | `app/app.js` | `if (agmAsksTotal) { agmAsksTotal = 0; paintBadge(); }` | `agent-flows.test.mjs` (live test 9) |
| `app-update-watch-flag-never-reset` | `app/app.js` | `} finally { idleWatching = false; }` | `agent-flows.test.mjs` (live test 21) |
| `app-dialog-cmd-not-shown` | `app/app.js` | `if (code) idleCmdShow(ctl, idleErrCmd(code, info.latest));` | `agent-flows.test.mjs` (live test 15) |
| `update-stop-any-active-state` | `app/serve.py` | `if stop and _IDLE_UPDATE['state'] == 'waiting' else []` | `test_agent_http.UpdateDeferral.test_stop_stops_agents_only_while_the_update_is_still_waiting` |
| `update-idle-reload-without-boot` | `app/update-model.js` | `if (known && resp && typeof resp.boot === "string" && resp.boot !== ct…` | `agent-update-busy.test.mjs` |
| `update-idle-restart-failed-without-boot` | `app/update-model.js` | `if (known && resp && resp.boot === ctx.prevBoot && resp.restart_failed…` | `agent-update-busy.test.mjs` |
| `update-idle-blocks-nothing` | `app/update-model.js` | `(idle.state === "applying" \|\| idle.state === "restarting" \|\| idle.…` | `agent-update-busy.test.mjs` |
| `wiring-dialog-idle-blocks-ignored` | `app/app.js` | `const idleBlocked = idleBlocksActions(light?.idleUpdate);` | `agent-update-busy.test.mjs` |
| `app-dialog-idle-blocks-ignored` | `app/app.js` | `const idleBlocked = idleBlocksActions(light?.idleUpdate);` | `agent-flows.test.mjs` (live test 21) |
| `wiring-dialog-submit-without-click-stops` | `app/app.js` | `agentsUpdate(clicked \|\| 'idle', info` | `agent-update-busy.test.mjs` |
| `wiring-dialog-agents-falls-to-apply` | `app/app.js` | `if (agentsDialog) return idleManual ? t('upRestartManual') : t('upAppl…` | `agent-update-busy.test.mjs` |
| `wiring-ask-title-other-space` | `app/app.js` | `if (!mine) return ''; // назву шукає лише поточний простір: вкладки чи…` | `agent-update-busy.test.mjs` |
| `wiring-agents-dialog-auto-reload` | `app/app.js` | `agmStale(); return undefined; } // сторінку` | `agent-update-busy.test.mjs` |
| `wiring-agents-back-lost-without-storage` | `app/app.js` | `if (b?.text) agm.prefill(b.text);` | `agent-update-busy.test.mjs` |
| `wiring-agents-act-not-reset` | `app/app.js` | `agentsAct = ''; // скидається одразу` | `agent-update-busy.test.mjs` |
| `wiring-agents-dialog-says-reloading` | `app/app.js` | `if (out.step === 'reload') { agmStale();` | `agent-update-busy.test.mjs` |
| `app-dialog-installed-text` | `app/app.js` | `if (out.step === 'reload') { agmStale();` | `agent-flows.test.mjs` (live test 16) |
| `fake-hold-no-wait-ends-turn` | `tests/fixtures/claude/fake_claude.py` | `while not (marker and os.path.exists(marker)):` | `test_fake_claude.Run.test_hold_without_a_release_ends_on_sigint_like_wait` |
| `fake-hold-returns-at-once` | `tests/fixtures/claude/fake_claude.py` | `while not (marker and os.path.exists(marker)):` | `test_fake_claude.Run.test_hold_waits_for_the_release_file_next_to_the_log_and_then_ends_the_turn` |
| `scope-compact` | `app/app.js` | `const AGM_NOTE_MS = 20000;` | `agent-stage-a-scope.test.mjs` |
| `scope-adapter-install` | `app/app.js` | `const AGM_NOTE_MS = 20000;` | `agent-stage-a-scope.test.mjs` |
| `scope-ring` | `app/app.js` | `const AGM_NOTE_MS = 20000;` | `agent-stage-a-scope.test.mjs` |
| `scope-reload-token` | `app/app.js` | `const AGM_NOTE_MS = 20000;` | `agent-stage-a-scope.test.mjs` |
| `scope-compact-py` | `app/agent_runner.py` | `import dataclasses` | `agent-stage-a-scope.test.mjs` |
| `scope-subdir` | `app/pwa/icon-spec.mjs` | `/** * Специфікація значків` | `agent-stage-a-scope.test.mjs` |
| `scope-html` | `app/index.html` | `<head>` | `agent-stage-a-scope.test.mjs` |
| `scope-package-adapter` | `package.json` | `"private": true,` | `agent-stage-a-scope.test.mjs` |
| `scope-separator` | `app/app.js` | `const AGM_NOTE_MS = 20000;` | `agent-stage-a-scope.test.mjs` |
| `scope-fast-py` | `app/agent_runner.py` | `import dataclasses` | `agent-stage-a-scope.test.mjs` |
| `scope-fast-mode` | `app/agent-views.js` | `export const MODELS = Object.freeze(` | `agent-stage-a-scope.test.mjs` |
| `scope-install-route-py` | `app/agent_routes.py` | `import agent_policy` | `agent-stage-a-scope.test.mjs` |
| `scope-adapter-name-py` | `bin/deai-permission-mcp.py` | `import threading` | `agent-stage-a-scope.test.mjs` |
| `whats-new-out-of-order` | `app/whats-new.json` | `{ "0.42.0": {` | `whats-new-data.test.mjs` |
