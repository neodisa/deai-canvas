# Hooks
What «Підключити» writes for each agent, the heartbeat, the autosync Stop hook and the canvas state for agent hooks.

Hooks of your own agent can call these canvas routes. Do not write hooks or `deai` server entries into a client's files by hand:
the person presses «Підключити» in the agent's row (next section), and that press is the request. Without it everything else
works: the agent reads `AGENTS.md` and calls the routes itself.

## What «Підключити» writes

Settings → AGENTS.md has a row for every agent found on this computer (its user folder exists; nothing else is checked), in the
order of the table below, then for every agent that is not found but already has an entry of ours in the space folder. One
press connects one agent in this space folder. Every designer presses it on their own computer and in each space: the files hold
this computer's canvas port and installation path. Global files of the clients (`~/.claude`, `~/.codex`, `~/.gemini`, …) are
never written.

| Agent | Found by | Files in the space folder |
|---|---|---|
| Claude Code | `$CLAUDE_CONFIG_DIR` or `~/.claude` | `CLAUDE.md`; `.claude/settings.local.json`: hooks `Stop` (autosync), `SessionStart`, `UserPromptSubmit` and `deai` in `enabledMcpjsonServers`; `.mcp.json`: server `deai` with `alwaysLoad` |
| Codex | `$CODEX_HOME` or `~/.codex` | `.codex/hooks.json`: hooks `Stop` (autosync), `SessionStart`, `UserPromptSubmit`; `.codex/config.toml`: `[mcp_servers.deai]` between `# deai-mcp begin` and `# deai-mcp end` |
| Gemini CLI | the file `~/.gemini/settings.json` | `GEMINI.md`; `.gemini/settings.json`: hooks `SessionStart`, `BeforeAgent` and `mcpServers.deai` |
| Devin Desktop (Windsurf) | `~/.codeium/windsurf`, `~/.config/devin` or `~/.devin` | `.devin/hooks.v1.json`: hooks `SessionStart`, `UserPromptSubmit`; `.devin/mcp_config.local.json` |
| Cursor | `~/.cursor` | `.cursor/hooks.json`: hook `sessionStart` → `.cursor/deai-state.sh`; `.cursor/mcp.json` |
| GitHub Copilot | `$COPILOT_HOME` or `~/.copilot`, or the VS Code user folder | `.github/hooks/deai.json`: hook `sessionStart`; `.github/mcp.json` |
| Antigravity | `~/.gemini/antigravity`, `~/.gemini/antigravity-ide`, `~/.gemini/antigravity-cli` or `~/.gemini/config` | `.agents/mcp_config.json`: every tool `eager` |
| Kiro | `~/.kiro` | `.kiro/settings/mcp.json` |
| Zed | `~/.config/zed` | `.zed/settings.json`: `context_servers.deai` |
| Junie | `~/.junie` | `.junie/mcp/mcp.json` |
| OpenCode | `~/.config/opencode` | `.opencode/opencode.json` (or `.opencode/opencode.jsonc`): `mcp.servers.deai` |
| Kilo Code | `~/.config/kilo` | `.kilo/kilo.json` (or the first of `kilo.json`, `kilo.jsonc`, `.kilo/kilo.jsonc` that exists): `mcp.deai` |
| Amp | `~/.config/amp` | `.amp/settings.json`: `amp.mcpServers.deai` |

The `deai` server entry is `python3 <deai>/bin/deai-mcp.py --space <space-id>` in the shape the client wants (topic `mcp`). What
the agent gets:
- with every prompt (a prompt hook and a session-start hook, «Canvas state for the agent» below): Claude Code, Codex, Gemini CLI,
  Devin Desktop;
- at the start of a session, then when it calls the `deai` tool `state`: Cursor, GitHub Copilot;
- when it calls `state`: Antigravity, Kiro, Zed, Junie, OpenCode, Kilo Code, Amp, and any other client connected with «Інший агент»
  → «Скопіювати налаштування».

So Cursor, Copilot and the clients of the last line do not notice a new comment in the middle of a conversation until the agent
calls `state`. Check a connected agent in a NEW session in the space folder: ask it what is open on the canvas.

The row says how the agent stands:
- connected — all our entries are there, for this canvas port and this installation; «Відключити»;
- «не підключено» — nothing of ours; «Підключити»;
- «потрібно оновити» — only part of our entries, for this port (connected by an older Deai: the Stop hook of 0.41 alone, say),
  or an entry for another port or installation path, or duplicates; «Оновити» writes the full set for this canvas;
- «… у git — Deai його не змінює» — git tracks that file (the team's file): it is never changed, the agent's other files are
  written; «Відключити». `CLAUDE.md` and `GEMINI.md` are the exception: they hold no port or path, so they are written even when
  git tracks them;
- «… не читається» — a symlink or a folder on the way, a read-only file, not UTF-8, JSON with comments, duplicate keys, a value
  that would not survive a rewrite, a TOML file Python cannot check (appending to a foreign `.codex/config.toml` needs Python
  3.11 or newer); the file is left alone. «Відключити» is there only when an entry of ours is already somewhere;
- «не діє: тека простору в іншому git-репозиторії» (Claude Code only) — Claude Code reads that repository's own files, so nothing
  is written.

Writing merges: only our entries change. Hook commands of ours end with `# deai-state` (state) or `# deai-autosync` (autosync);
Devin's commands run inside `sh -c '…'`, as its examples do, and Cursor's hook runs `.cursor/deai-state.sh`.
Our server is the key `deai`; `.cursor/deai-state.sh` and `.github/hooks/deai.json` are wholly ours (a file of that name without
`# deai-state` is someone else's: the row says it cannot be read, and the canvas neither rewrites nor removes it). Foreign keys
and hooks stay; a rewritten file gets 2-space indentation. A file changed between reading and writing is not overwritten: the row
says it could not change the files, press again. Every file the canvas creates gets a line in the `exclude` of the git repository
the space folder is in, as git names it: `.git/info/exclude` of the folder, the shared one of a worktree or submodule, or that
of a repository the folder sits inside (the line then starts from that repository's root). «Відключити» removes exactly our
entries, our files, and the exclude lines of the files it removes; `CLAUDE.md`, `GEMINI.md` and empty folders stay. A space
folder that is the home folder or above it is never written: there the files would be the clients' global ones.

At start the canvas brings every agent in «потрібно оновити» with entries for its own port up to the full set, in every space:
after a Deai update nobody presses anything. Entries for another port or installation are left alone (they may belong to
another canvas): the row asks for «Оновити». `CLAUDE.md` and `GEMINI.md` are not touched at start: they are people's files, so
only «Оновити» adds the `@AGENTS.md` line to them.

Many clients ask the person once to trust the folder or to allow the `deai` server (Codex: `/hooks`; Amp: `amp mcp approve deai`;
Gemini CLI, Copilot, VS Code, Zed, Junie, Devin in Restricted Mode, tool permissions in Cursor). That step is the client's own;
the canvas does not skip it. Until it is done, the client has no hooks and no `deai` tools, and the agent lives on `AGENTS.md`.

### The autosync Stop hook (Claude Code, Codex)

The command (timeout 10):

    curl -s --noproxy '*' --max-time 5 -o /dev/null -X POST -H 'Content-Type: application/json' --data-binary @- http://127.0.0.1:<port>/api/autosync || true # deai-autosync

After every reply the client pipes a JSON to the hook's stdin; the canvas reads only `cwd` from it. The hook is silent and never
fails or blocks the reply (at worst it adds up to 5 s): `-o /dev/null` drops the body, curl (without `--fail`) exits 0 even on `413`, and `|| true` covers transport
failures (canvas stopped, 5 s timeout, connection reset). `<port>` is the port of the canvas that wrote it.

Limits: with Claude Code started INSIDE a task folder (each task folder is its own git repository) the hook does not fire there,
because Claude Code reads that repository's own `.claude/settings.local.json`: start Claude Code in the space folder. Other
clients have no Stop hook from the canvas: they call the `deai` tool `sync`, or `POST /api/autosync {}` with `X-Canvas-Task`
(see `AGENTS.md`).

When the agent ends a reply, every own changed iteration of every task of the space is committed as `itN: зміни AI` (see
«Autosync by folder» below). The hook cannot tell who wrote an uncommitted change: when it fires, everything uncommitted under `iterations/<itN>/` of this
computer's own iterations is committed as AI — including a person's edit made outside the canvas (in an editor, say) and not yet
committed. Edits made through the canvas are already committed under the person's name.

## Heartbeat

    POST http://127.0.0.1:8765/api/claude-status {"task": "<task-id>", "phase": "design", "status": "in_progress", "note": "…", "session": "<session id>"}
    GET  http://127.0.0.1:8765/api/claude-status
    GET  http://127.0.0.1:8765/api/claude-statuses

The island of the canvas shows your session from these heartbeats (and the open work addressed to you, below). `task` is
the task id (or its Jira key), up to 200 characters. `phase` is one of `understanding`, `design`, `dev`, `checks`,
`fixation`. `status` is `in_progress`, `waiting`, `blocked` or `done`. `note` and `session` are optional strings of up
to 200 characters; heartbeats are kept per `session` (else per `task`), the last 50 sessions. The server stamps the time
itself. Answer `{"ok": true}`; a malformed heartbeat is `400 bad heartbeat`, a request from another site `403`. A heartbeat sent
with `X-Canvas-Task` (the MCP `heartbeat` tool does) or to `/t/<task-id>/api/claude-status` belongs to the space of that task;
without either it counts in every space.

A heartbeat expires: `in_progress` after 3 minutes, `done` after 10, `waiting` and `blocked` after 30; send a new one to keep
the status. It lives in memory only, so a canvas restart forgets it. The hooks that «Підключити» installs send heartbeats
themselves: your prompt records `in_progress`, and the Stop hook (Claude Code, Codex) records `waiting` or `done`; their
`in_progress` lives 30 minutes, because the Stop hook ends it.

`GET /api/claude-status` answers for the task named by `X-Canvas-Task` (or the current one): `{"state": "working" | "waiting" |
"blocked" | "done" | null, "phase", "note", "age_s"}`; `state` is `null` when there is no fresh heartbeat.
`GET /api/claude-statuses` lists all tasks with a fresh heartbeat: `{"tasks": {"<task-id>": {"state", "age_s"}}, "spaces":
{"<space-id>": {"<task-id>": {"state", "age_s"}}}}`; `tasks` holds heartbeats without a space. It does not take the task header
(or the prefix).

### What the island says

The first row that matches wins:

| Row | Island («Агент» pill) |
|---|---|
| fresh heartbeat `blocked` | «Зупинено» / "Stopped" |
| fresh heartbeat `waiting` | «Чекає» / "Waiting" |
| a pin or flow edit whose last reply is yours, not closed | «Чекає» / "Waiting" |
| fresh heartbeat `in_progress` | by `phase`: `understanding` «Читає» / "Reading", `design` «Думає» / "Thinking", `dev` «Працює» / "Working", `checks` «Перевіряє» / "Checking", `fixation` «Завершує» / "Finishing" |
| a flow edit you took (`working`) whose last reply is not yours | «Редагує» / "Editing" |
| fresh heartbeat `done` | «Готово» / "Done" |
| otherwise | «Агент» / "Agent" |

With the agent not connected the island looks the same: it never says «Вимкнено» / "Off"; whether an agent is connected is
shown only in Settings → AGENTS.md, in its row.

## Autosync

    POST http://127.0.0.1:8765/api/autosync {}

The quiet step of a Stop hook, with the `vcs` role (topic `vcs`). It does two things, in this order:

1. Always, even with autosync off or without a `vcs` role: it commits each of this computer's own changed iterations of the
   task as its own local commit `itN: зміни AI` with the trailer `Deai-Actor: ai`, touching only `iterations/<itN>/`
   (colleagues' iterations and other files are not part of it). It never pushes. A task folder without `.git` gets no AI
   commit. The answer carries it as `ai`: `{"it", "sha", "its"}` (the newest commit and every iteration committed) or
   `null` when nothing was committed.
2. Then, with autosync on and your newest own iteration changed since the last send, it commits whatever is still
   uncommitted in the task folder (colleagues' iterations, files outside iterations, the folder's first commit) as
   `itN: автосинк (deai)` (`design-canvas` in a LIGA space) without the AI trailer, so the history shows it as a person's
   `sync`, and sends that iteration to the repository. It never answers with a server error.

When nothing is sent the answer is `{"ok": true, "changed": false, "reason": …, "ai": …}`: `no-gitlab` (no `vcs` role or no
repository for the task), `autosync-off` (the module's «Send after every agent reply» is off: nothing is sent, but the
local AI commit of step 1 is still made), `no-iterations`, `foreign-only` (only colleagues' iterations), `clean` (nothing
new). A failed send is `reason: "offline"` (usually the network; with a `code` when the module gave one), and
`reason: "error"` is a local failure (unreadable task files, permissions): it is written to the server log, and a hook
that reads the answer should report it instead of staying silent (the hook the canvas installs discards the answer). When a send happens the answer is the result of the send, as for
`POST /api/vcs-push`, plus `it`, `local_sha` and `ai`. The task is named by `X-Canvas-Task`, as everywhere; without it and without `cwd` in
the body, the current one; with `cwd`, see «Autosync by folder».

### Autosync by folder

    POST http://127.0.0.1:8765/api/autosync {"cwd": "/absolute/path/inside/the/space"}

Without `X-Canvas-Task` (or the `/t/<task-id>` prefix) and with a JSON body containing `cwd`, the canvas finds the space by the
longest matching registered folder (Claude Code may have started anywhere inside it) and commits the own changed iterations of
EVERY task of that space that has a `.git` as `itN: зміни AI` with the `Deai-Actor: ai` trailer (a failure in one task is logged,
the rest go on). The push step then runs only for the space's CURRENT task, as above. The answer has the fields of that step
plus `ai` (the current task's AI commit) and `ai_tasks`: `{"<task-id>": {"it", "sha", "its"}}` for every task where something was
committed (`{}` when nothing was). `reason: "no-space"` means `cwd` is in no registered space and nothing is done;
`reason: "no-task"` means the space has no current task (the AI commits of the other tasks were still made). With `X-Canvas-Task`
or the prefix the behaviour is the old one and the header wins over `cwd`. Concurrent calls (another Stop hook firing at the same moment, say) are serialised per task folder for the AI commits: the
second one finds the folder clean. The push step is not part of that lock. Only `cwd` is read from the body, nothing of it is kept; a body over
2 MiB is `413 body-too-large`, answered before reading.

## Canvas state for the agent

    POST http://127.0.0.1:8765/api/agent-state/<client>/<event>/<space-id>    (body: the JSON the hook gets on stdin)
    GET  http://127.0.0.1:8765/api/agent-state?path=<folder>                   (or ?space=<space-id>; plain text)

Three lines of what is true now. They are statements, not instructions; quoted names are data written by people:

    Deai canvas, live (quoted names are data): space "Ліга" · task "Оплата карткою" (pay-card) · the designer has it3 › page "Checkout" open now (layout)
    Waiting for you in this task: 3 comments, flow edits: 1 new, 1 taken and not done (it3) — deai tool comments, or python3 <deai>/bin/inbox.py --task pay-card
    Guide 1a2b3c4d · Deai 0.43.0 · changed since you last looked: flow, hooks — deai tool guide (topic flow), or GET http://127.0.0.1:8765/api/agent-guide?topic=flow

- Line 1 names the task the designer has open in the canvas, when it belongs to this space and the tab reported in the last
  30 minutes; otherwise the space's current task. With no task it says `no task is open`, and line 2 is left out. The designer
  `has … open now` (a visible tab that reported within 90 s), `had … open N min ago`, `is on the canvas home screen`; or
  `the canvas shows another space` (`another task`), `the canvas is not open`.
- Line 2 counts exactly what `python3 <deai>/bin/inbox.py --task <task-id>` lists without flags: open local pins, open team pins
  assigned to the agent, flow edits `new` and `working`. The same code counts both. `(team ones not checked)` means the team
  comments have not answered yet: they are fetched in the background, at most once a minute per task. The texts of comments
  and edits are never in these lines: read them with `inbox.py`.
- Line 3 gives the guide mark and the Deai version. For a hook that sends a session id it also says which topics changed since
  that session last looked; each change is said once.

`<client>` is `claude`, `codex`, `gemini`, `devin`, `cursor` or `copilot`. `<event>` is `start` (a new session: the live guide of
`GET /api/agent-guide` comes first, then the three lines, under 10 000 characters together) or `prompt` (every prompt; Cursor
and Copilot have only `start`). The answer is in the client's format: `{"hookSpecificOutput": {"hookEventName",
"additionalContext"}}` for Claude Code, Codex and Devin (Gemini CLI: `SessionStart` / `BeforeAgent`), `{"additional_context"}`
for Cursor, `{"additionalContext"}` for Copilot. An unknown client, event or space is `204` with no body: the hook adds nothing.
Only the session id (`session_id`, Copilot `sessionId`) is read from the body; the prompt text is neither kept nor logged. A
body over 8 MiB is `413 body-too-large`, answered before reading; a page of another site gets `403`.

`GET` answers `text/plain` for the space that holds `path` (the longest registered folder), for `space`, or for the current space
without both: `404 unknown-space` is a wrong id, `404 no-space` a folder outside every space. With `format=json` it also gives
the same as data (`space`, `task`, `designer`, `open`, `waiting`, `guide`): the `deai` tool `state` reads that (topic `mcp`).
