# Agent mode: the canvas runs the agent — design

Date: 07.12.2026. Status: **reviewed by the owner 07.12** («Остальное почитал, вроде бы окей»); his answers to the open questions are in decision 7 and A2.

**Transport decision, 11.12.2026 (owner-approved rule, spike passed):** stage A drives the designer's own `claude` CLI directly in headless stream-json mode. The ACP adapter is dropped from stage A (no Node.js 22, no npm install, no adapter update flow). ACP stays an option for stage E (other providers), decided per provider then. The evidence is the stream-json spike (11.12), §4b. §4 and §4a describe the dropped ACP path and stay as history.

The design is approved through prototypes outside the repository:
- `refs/deai-agent-mode-v5-2026-12-07/` (93 states, UA/EN; the map is `ia.md`);
- earlier v2–v4 next to it;
- the island's agent · count · send control: the owner chose variant B «Зрощена» (07.12), `refs/deai-island-send-variants-2026-12-07/decision.md`; stage B is built on it.

The owner reviewed v5 on 07.12: «в целом нравится, можно начинать планы по разработке». His last remarks on v5 are folded in here, and there will be no v6.

Related:
- `2026-12-04-agent-interaction-design.md` (comment without a mode, addressee in the field);
- `2026-12-04-agent-connect-design.md`, `2026-12-04-agent-state-hook-design.md`, `2026-12-04-deai-mcp-design.md`;
- the 20.10 draft «agents in the canvas» and its 09.11 policy addendum. Both are untracked; this spec supersedes their protocol decision and keeps their policy rules.

## 1. What the owner wants

- **Start the agent's work from the canvas.** No terminal, no separate window. The designer leaves comments on the mockup, sends them, watches the agent work and sees the result on the mockup.
- **Batches are the native behaviour.**
  - A comment to the agent does not start the agent; it joins a batch.
  - One send starts one run for the whole batch, because running each comment separately is expensive in tokens.
  - While the agent works, new comments collect into the next batch.
- **Two ways of working.**
  - **«Тут»** (EN Inside): the canvas runs the agent.
  - **«Зовні»** (EN Outside): the designer's own agent window, connected with hooks and MCP, as today.
  - The names stay for now («оставим инсайд аутсайд, а там посмотрим»).
- **Model choice.** Model, thinking level and provider are chosen in the canvas. Claude Code comes first. Other providers follow; a new chat in the same task can use another provider.
- **Nothing that exists is lost.** Team comments, the comment modes, the inspector, module tools and feedback all stay where the designer expects them.

## 2. What exists today

- **The commenter.** Pins addressed to the agent (`local`) or to the team (`project`); the addressee switch sits in the comment field.
  - Agent pins live in `<task dir>/.dc-local-comments.json`. The file is untracked (`TASK_IGNORE`).
- **The agent side.** The agent answers pins through MCP (`comment_reply`, `comment_resolve`) or `bin/inbox.py`, the single locked writer of replies.
  - Hooks report state: `agent_state.build` writes the three lines.
  - The island pill shows heartbeats (`CLAUDE_BEATS`; 0.43.1 added hook beats with a space).
- **The right panel `#agent-panel`.** Rendered by `flow-edits-view.js`, it shows pins, team items assigned to the agent, flow edits and tuner items as cards with actions (edit, done/reopen, take back, show).
- **The server.** `serve.py` is a stdlib `ThreadingHTTPServer`. It has no streaming route yet, and the UI polls (island 5 s, iteration stamp 2 s).
  - Child processes follow one precedent: `Popen(start_new_session=True)`, a watchdog `SIGTERM` to the group, then `SIGKILL` (`_killpg`, `_arm_hard_kill`).
  - `node` is found by `_node_bin`. The `claude` binary is never located today.
- **Agent mode has no code.** The ACP spike (07.12, outside the repo) proved one protocol path with Claude Code (§4, dropped on 11.12). The stream-json spike (11.12) proved the path stage A uses (§4b).

## 3. Decisions

Owner-approved (07.12):

1. **Agent mode drives the designer's own `claude` directly in stream-json** (owner-approved rule, spike passed 11.12; this replaces the ACP decision of 07.12).
   - One `claude -p --input-format stream-json --output-format stream-json` process per chat, started by the canvas server (A2). Only documented flags and formats are used. Stage A uses no undocumented stdin control message.
   - It is the designer's own installed `claude`, so the version, login, skills and plugins are the ones the designer has in the terminal. There is no adapter, no Node.js requirement, no npm install and no adapter update flow in stage A.
   - ACP stays an option for stage E (other providers), decided per provider then.
   - The cost of the designer's full setup is in §4b: about 3–4 s from start to the first text, and about 55k cache-creation tokens per fresh process.
   - Stage A keeps the skills and plugins, because the designer's skills (for example the design-system builders) are part of the value.
   - **Hooks and skills are the designer's choice per space** (owner, 08.12; A3a). By default the designer's personal hooks are switched off in canvas agents and no skill is switched on. It concerns only «Тут»; «Зовні» stays exactly as in the terminal.
   - The «lean» option, project settings only, becomes a choice in stage D (space context).
2. **Batches are native.**
   - A pin to the agent in «Тут» joins the batch. One send means one prompt.
   - The pin form has one action, «Додати» (Enter). ⌘Enter adds and sends, keyboard only.
3. **The names are «Тут» / «Зовні»** (Inside / Outside), for now.
4. **Space context** (stage D): project folders are read-only for the agent; selected skills mean «work with these», and the other skills stay available.
5. **Providers.** Claude Code first. Switching provider starts a new chat in the same task, and the old one goes to history.
6. **Separate tasks.**
   - Dark shell surfaces: the right panel's DS colour becomes the colour of the whole shell. This is its own small task.
   - The island send control: variant B «Зрощена», chosen 07.12 (stage B).

Defaults I take (the owner can overturn any):

7. **The permission mode sticks as the designer's default** (owner, 07.12: «то, что человек ставит, то остается и в новых задачах»; asked again the same day: «умолчание для новых», not «сразу везде»).
   - The designer's last choice is the default for every NEW chat in every task and space. It lives in `<DEAI_HOME>/agent.json` (`{version, mode, providers: {<id>: {model, effort, fast}}}`, written atomically).
   - Changing the mode in a chat changes that chat (from its next turn) and the default. Chats that already exist keep their own mode, shown in their composer and changed there with one click. So switching to «Авто» for one quick task never makes agents in other tasks or spaces start running commands without asking.
   - The first value on a new machine is «Правки» (Claude Code `acceptEdits`): edits inside the working folders are accepted; commands and anything outside the task ask.
   - The designer can pick «Питати» (manual), «Правки», «План» or «Авто». `bypassPermissions` is not offered.
   - The runner never relies on the CLI's own default mode: it passes `--permission-mode` with the chat's mode on every spawn (A2). A chat stores its mode in its index entry.
   - **Model and thinking level work the same way** (fast mode is not in stage A: `claude` 2.1.336 has no flag for it): the last choice per provider becomes the default for new chats, and an existing chat keeps its own.
8. **Process limits.** One `claude` process per chat. At most 3 turns run at once on the machine; a 4th waits in a machine queue (A8a). Idle processes close after 15 minutes, or earlier when a waiting turn needs the slot (oldest idle first); a closed chat reopens with `--resume <session id>` (A2).
9. **The way of working is per space and per machine,** in the space's record in `<DEAI_HOME>/spaces.json`. A new space starts in «Тут» when agent mode is ready on this machine, otherwise in «Зовні».
10. **Deai keeps its own event journal per chat, and a small chat index** (title, time, preview). The journal is what the UI shows when a closed chat reopens. The agent's own memory comes from `claude --resume <session id>`. Deai never reads Claude Code's transcript files (`~/.claude/projects/…`), whose format is not a contract.
11. **Agent output is untrusted text.** It is always escaped and rendered by a minimal in-house renderer (paragraphs, lists, inline and block code, links as text). Markdown libraries are not vendored in stage A.

## 4. Facts from the ACP spike (07.12)

*This section describes the ACP path, dropped on 11.12 (see §4b). It stays as history.*

These were the facts the ACP design rested on. Step 0 (§11) re-checked the open ones before the plan.

- **The flow.**
  1. `initialize` (protocolVersion 1). The answer includes `loadSession: true`, MCP capabilities http/sse/acp and `authMethods: []`.
  2. `session/new {cwd, mcpServers:[{name, command, args, env:[{name, value}]}]}` answers in about 1 s.
  3. `session/prompt`.
- **The stream.** `session/update` with these kinds:
  - `agent_message_chunk`, `agent_thought_chunk`;
  - `tool_call`, `tool_call_update`;
  - `usage_update`;
  - `session_info_update`, `available_commands_update`, `config_option_update`.
- **Config options** returned by `session/new`:
  - `model`: Default / Opus 5.5 / Fable 5.2 / Sonnet 5.5 / Haiku 5.5;
  - `effort`: category `thought_level`, values default / low / medium / high / xhigh / max;
  - `fast`: off / on;
  - `ultracode`: off / on;
  - `mode`: default / acceptEdits / plan / auto / bypassPermissions; the default is `auto`.
  - Changing any of them goes through `session/set_config_option {sessionId, configId, value}`. In ACP v2 the separate `session/set_mode` is gone, so Deai uses config options for everything, including mode.
- **Permissions.** `session/request_permission` offers allow-once, allow-always and reject.
  - **Edit requests carry no `_meta.claudeCode.toolName`.** The policy must key on the request's `kind` and `locations`.
- **Cancel.** `session/cancel` returns `stopReason: "cancelled"` within 0.03 s.
- **Session capabilities:** additionalDirectories, systemPrompt, list, resume, delete, fork, close.
  - In v1, `session/load` replays the history and `session/resume` reattaches without replaying.
- **What loads.** By default the designer's whole setup; see 4a.
- **The install footprint.** The adapter installed with `--omit=optional --ignore-scripts` is about 76 MB, without its bundled ~400 MB binary. It works with `CLAUDE_CODE_EXECUTABLE` pointing at the user's `claude`.
- **Transcripts.** Claude Code writes each session to `~/.claude/projects/<cwd>/`. `cleanupPeriodDays` (30 by default) deletes old ones. The UI says nothing about that.

### 4a. Facts from step 0 (07.12)

*This section describes the ACP path, dropped on 11.12 (see §4b). It stays as history.*

Adapter 0.115.0, Claude Code 2.1.336, node 22, the owner's login, Haiku. The recordings are kept outside the repo, because they hold paths, session ids and the account's email.

- **Runtime.**
  - The adapter needs node `>=22` (`engines.node`). Without optional dependencies (the 8 platform binaries) it is 76 MB, with no bundled `claude`.
- **Login.** `claude auth status` prints JSON by default.
  - Logged in: exit 0 and `loggedIn: true`. Logged out: exit 1 and `loggedIn: false`. Keychain does not leak into another `HOME` or `CLAUDE_CONFIG_DIR`.
  - That JSON and the adapter's `auth/status_update` notification carry the account email and organisation.
  - `initialize` advertises `auth.logout`.
- **System prompt.** `session/new.systemPrompt = {mode: "append", content: [{type: "text", text}]}` reaches the model. `_meta.systemPrompt.append` works too.
- **The `deai` MCP server** works when passed in `session/new.mcpServers`.
  - It exposes 16 tools as `mcp__deai__<name>`. They are deferred, so the model first calls the built-in `ToolSearch`.
  - MCP permission requests carry `_meta.claudeCode.toolName` and `mcpServer.name`. Edit requests do not.
  - In «Питати» mode, `comment_reply` asks for permission.
- **Prompt content.** `image` and `embeddedContext` are supported.
  - An image block is written by the adapter to a temp file outside the task, which the model then `Read`s.
  - The `tool_call_update` repeats the whole base64.
  - An embedded `resource` is read inline.
- **Session capabilities:** `list, delete, resume, close, fork, title, status, options, additionalDirectories`, plus `_meta.claudeCode.promptQueueing` and `_meta.steering`.
- **Config options:**

  | Option | Note |
  |---|---|
  | `model` | also lists older ids |
  | `effort` | category `thought_level` |
  | `fast` | category `speed`; absent for Haiku |
  | `ultracode` | |
  | `mode` | |
  | `agent` | the user's plugin agents |

  - The `set_config_option` response returns the full list and is the truth.
  - The echoes `current_mode_update` and `config_option_update` come only for some changes and can be stale. `mode=plan` can switch the model.
  - A bad value gives `-32602`.
  - `set_config_option` is accepted during a turn, and `mode` then takes effect at once.
- **`session/load`** after an adapter restart replays the history in about 0.5 s.
  - It sends `user_message_chunk`, `agent_message_chunk`, `tool_call` with `tool_call_update`, `session_info_update` and `usage_update`.
  - Thoughts and permission history are not replayed.
  - A missing transcript gives `-32002 Resource not found`. `cwd` is not checked on load.
- **History.**
  - `session/list` without `cwd` returns every session on the machine, from all projects. With `cwd` it returns only that folder's sessions.
  - `session/delete` deletes the transcript file.
  - `session_info_update.title` arrives after the first turn.
- **Questions.** Claude's question tool is removed unless `initialize` declares `clientCapabilities.elicitation.form`. With it, a question is the client request `elicitation/create`, never a permission:
  - `{mode: "form", toolCallId, message, requestedSchema}`, with `question_N` fields whose options are a `oneOf`;
  - `question_N_custom` for «Інше»;
  - multi-select questions as arrays.
  - The answer is `{action: "accept" | "decline" | "cancel", content}`.
- **Usage.** `usage_update {used, size, cost?, _meta}`.
  - `_meta` carries `_claude/rateLimit` with `status`, `resetsAt` and `rateLimitType`.
  - `size` can change mid-session. `cost` comes only on the last update of a turn; a trivial Haiku turn costs about $0.007.
  - A fresh session starts at about 35k tokens used.
  - The commands include `compact`, `autocompact` (`[auto|<tokens>]`), `context` and `usage`, among about 250 entries: the user's skills.
- **Hooks.** Project hooks at `cwd` fire, and their `session_id` equals the ACP session id.
  - The space folder's `.claude/settings.local.json`, where Deai installs its hooks, does NOT load when `cwd` is a task folder. The space's `.mcp.json` does.
  - User-level hooks fire, as in any session.
  - `_meta.claudeCode.options.settings = {disableAllHooks: true}` (the SDK's flag-settings layer) switches every hook off: project, user and plugin. The skills stay: the user's skill was still available, with 260 commands. Checked live on 07.12 after step 0.
- **What loads.**
  - By default `settingSources` is `["user", "project", "local"]`: the user's hooks, skills, plugins, MCP servers and CLAUDE.md. That costs about 1.1 GB per process tree (11–13 processes) and about 14k extra tokens per session.
  - `_meta.claudeCode.options.settingSources: ["project", "local"]` («lean») is honoured: 2 processes, about 0.43 GB and about 21k tokens at the start.
- **Cancel.** `stopReason: "cancelled"` comes within 0.05 s.
  - The running tool call ends `failed` with `_meta.claudeCode.nonExecutionKind: "user-rejected"`.
  - The transcript keeps the turn, with «[Request interrupted by user…]».
  - Tool statuses go pending → completed / failed; `in_progress` never appears.
  - **Background shell tasks the agent started survive the cancel, and even the adapter's stop.**
- **Concurrency.** Two concurrent turns ran fine.
  - 3 at once are safe on a 24 GB Mac: about 3.5 GB at peak with the full setup, about 1.3 GB lean.
  - An idle adapter still holds about 0.95 GB (lean: about 0.4 GB).

### 4b. Facts from the stream-json spike (11.12)

The facts stage A rests on. The stream-json spike (11.12) ran 12 real `claude` runs on Claude Code 2.1.336 (Haiku; one resumed on Sonnet). The recordings stay outside the repo, because they hold paths, session ids and the account's email. The rule agreed with the owner: switch only if every item works on documented flags and formats. Verdict: viable.

| Item | Result | Basis |
|---|---|---|
| Several turns in one process | works; `session_id` on every event; cost and usage on `result` | documented (`--input-format stream-json`) |
| Permission prompts through `--permission-prompt-tool` | allow after a 20 s wait wrote the file; deny with a message reached the agent as an error tool result; a policy deny outside the project folder was refused | documented |
| Stop through SIGINT | `result` in 0.03 s with `terminal_reason: aborted_streaming`, exit 0, session resumable; SIGTERM gives no `result` and exit 143 | documented |
| Stop through `priority: "now"` | aborts, but not cleanly (`subtype: success`, partial text) | documented, not used for stop |
| Stop through a stdin `control_request` | works | **wire format undocumented: not used** |
| `--resume <session id>` | recalled earlier context, also after a SIGINT-stopped turn; same session id | documented |
| Mode and model between turns | a respawn with `--resume` and new `--permission-mode` / `--model` showed in `system/init` | flags documented |
| Hooks off: `--settings '{"disableAllHooks":true}'` | project hook did not run; no hook events, user SessionStart hooks off too; skills and plugins still loaded | documented |
| Skills line in `--append-system-prompt` | reached the model verbatim | documented |
| Our MCP in `--mcp-config` | non-strict: ours plus the designer's 41 other servers; strict (`--strict-mcp-config`): only ours | documented |
| «Allow always» through `updatedPermissions` | a session-scoped rule: the second Write skipped the prompt tool | shape documented for hooks; inferred for this tool; harmless fallback: the tool is asked again |
| `AskUserQuestion` | arrives at the prompt tool as `tool_name: "AskUserQuestion"`; the answer returns through `updatedInput` | documented |
| Image input | a base64 image block in the user line was read | `SDKUserMessage.message` is a `MessageParam`; no CLI example; fallback: the file's path in the text |

**Timing and cost.**
- With the designer's full setup: about 3.2 s to `system/init` and about 4.4 s to the first text; a resumed turn about 2.3 s.
- With hooks off and strict MCP: about 0.4 s to `init`, about 3.5 s to the first text.
- About 55k cache-creation tokens per fresh process with a full setup.
- Not verified in the spike: slash commands (`/compact`, `/autocompact`) in a stream-json user line, the context window size for the ring, background shell tasks after SIGINT, whether a session-scoped «allow always» survives a respawn, multi-select answers.

**Formats.**
- Command, one process per chat:

```
claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages
  --model M --permission-mode P [--resume SID]
  --mcp-config <deai mcp json> --permission-prompt-tool mcp__<deai server>__<tool>
  [--settings '{"disableAllHooks":true}'] [--append-system-prompt "<text>"]
```

- `--permission-mode` choices in `claude --help` today: `manual`, `acceptEdits`, `plan`, `auto` (also `dontAsk` and `bypassPermissions`, which are not offered).
- Text line on stdin: `{"type":"user","message":{"role":"user","content":"text"}}`.
- Image line: `{"type":"user","message":{"role":"user","content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"…"}},{"type":"text","text":"…"}]}}`.
- Prompt tool request (the MCP `tools/call` arguments): `{"tool_name":"Write","input":{…},"tool_use_id":"toolu_…"}`.
- Prompt tool response: exactly ONE MCP text block, no `structuredContent`, whose text is JSON:
  - allow: `{"behavior":"allow","updatedInput":{…}}`;
  - allow always: the same plus `"updatedPermissions":[{"type":"addRules","rules":[{"toolName":"Write"}],"behavior":"allow","destination":"session"}]`. Only `destination: "session"` is ever used: other destinations write the designer's settings files. Without `ruleContent` the rule covers every call of that tool in the session; a path-scoped rule was not tested;
  - deny: `{"behavior":"deny","message":"…"}`.
- Question request: `{"tool_name":"AskUserQuestion","input":{"questions":[{"question":"…","header":"…","options":[{"label":"…","description":"…"}],"multiSelect":false}]},"tool_use_id":"toolu_…"}`. Response: `{"behavior":"allow","updatedInput":{"questions":[…as received…],"answers":{"<question text>":"<label>"}}}`.
- Stream line types used: `system/init` (session id, model, permission mode, tools), `stream_event` (text and thinking deltas), `assistant` (`tool_use`), `user` (`tool_result`), `result` (`usage`, `total_cost_usd`, `terminal_reason`, `permission_denials`), `rate_limit_event`.

## 5. Architecture

```
 UI (app/*.js)                    serve.py (stdlib)                                per chat
 ─────────────                    ─────────────────                                ────────
 composer / panel ─POST /api/agent/*─▶ agent routes ─▶ agent_runner.Chat ─stdin/stdout─▶ user's `claude -p` (stream-json)
   ▲  island pill                     (UI token,          │  normaliser                      │ MCP stdio          │ MCP stdio
   │  tab dots ◀─GET /api/claude-status (beats) ◀─────────┤  event ring buffer + journal     ▼                    ▼
   └─ SSE ◀──────GET /api/agent/events ◀──────────────────┘  batch store              bin/deai-mcp.py   bin/deai-permission-mcp.py
                                                     ▲                                (comment_reply…)   (blocks until the designer answers)
                                                     └────── POST /api/agent/bridge (per-chat secret) ◀─────────────┘
```

New modules (stdlib only):
- `app/agent_stream.py`: runs one `claude` process: builds the command, writes user lines to its stdin, reads stdout line by line, sends SIGINT. It holds the **normaliser**, which maps stream lines to the events of A5 and ignores unknown types. It knows nothing about Deai's batches.
- `bin/deai-permission-mcp.py`: the small stdio MCP server used as `--permission-prompt-tool` (A3).
- `app/agent_runtime.py`: finds `claude`, reads its version, checks login.
- `app/agent_runner.py`: chats. Each chat owns a process, its respawns, normalised events, the event journal, the permission policy, limits and heartbeats.
- `app/agent_batch.py`: the batch store and the prompt builder.
- `app/agent-views.js`: pure markup builders for the panel (chat, composer, cards, menus), like `flow-edits-view.js`. `app/agent-chat-model.js` turns events into chat rows; `app/agent-client.js` is the token'd client and stream; `app/agent-mode.js` is the controller per task.

## 6. Stage A — the core (this spec's main part; the first plan)

The result: a designer leaves agent pins, sends them from the docked composer in the right panel, and watches the agent work. They answer permission asks, can stop the agent, and see a result per pin. The island pill tells the truth. The floating island unit is stage B.

### A1. Runtime: claude and login

- **`claude`.** Found by a new `_claude_bin`:
  1. `shutil.which('claude')`;
  2. `~/.local/bin/claude`, `~/.claude/local/claude`, `/opt/homebrew/bin/claude`, `/usr/local/bin/claude`;
  3. `zsh -lic 'command -v claude'` with a 15 s timeout.
  - The version comes from `claude --version` with a 10 s timeout.
  - **Tested version:** 2.1.336. A contract test (A9) runs against the installed version. An unknown newer version shows a warning on the row, and does not block.
  - Nothing else is needed: no Node.js, no adapter, no install step, nothing downloaded.
- **Login.** Checked with `claude auth status` (10 s timeout). Exit 0 with `loggedIn: true` means logged in; exit 1 or `loggedIn: false` means logged out.
  - Only `loggedIn` and `authMethod` are read. The account email and organisation in that JSON are never shown, logged or stored.
  - Deai never calls `claude auth logout`.
  - Deai never shows a login form, never reads or stores tokens, and never reads Keychain or `~/.claude` credentials.
  - When the designer is logged out, the card says «Відкрийте термінал і виконайте `claude auth login`» with a copy button.
- **Status.** `GET /api/agent/runtime` returns `{claude: {path, version, tested}, auth: {state}, ready, warning?}`.
  - It is cached for 60 s, and re-checked when the «Режим агента» section of Settings is shown (on entry with that section remembered, and on a click on it) and after a failure. Other Settings sections, and the other reasons to reload the Settings data, start no check: a fresh check runs `claude` twice.
- **UI.** Settings gets a section «Режим агента» in the space group («Простір · {імʼя}»), next to AGENTS.md (owner, 08.12). Its first rows are, for the provider (stage A: Claude Code), two states: «Claude Code found» with its version, and «login». This row is the same on every space, because the runtime belongs to the machine; the rest of the section belongs to the space (A3a).
  - The row states are ready / no `claude` / not logged in / error. There is no node row, no adapter row and no install button.
  - The row has one action that fits the state: «Повторити» or «Скопіювати команду».
  - When the runtime is not ready, the panel's «Тут» tab shows the same row as a card. The «Тут» tab stays selectable in every runtime state; choosing it stores the way and shows the card where the chat and composer would be. No explanatory captions.

### A2. Runner: chats and processes

- **A chat** belongs to one task: `{id, space, task, provider, sessionId, title, createdAt, updatedAt, preview, model, effort, mode}`.
  - The index lives in `<DEAI_HOME>/agent/chats.json`. It is machine-local and written atomically under a lock; it never goes to `space.json` or git.
  - `title` is the first line of the first designer message. `preview` is the last agent text, 120 characters.
  - **The journal.** Each chat also has its own event journal in `<DEAI_HOME>/agent/`, the normalised events of A5 as the UI saw them, with base64 and large outputs already cut. It is what the UI shows when a closed chat reopens. It holds no account data, and pin texts only as the chat shows them.
- **The process.** One `claude` per chat, started by the canvas server: `Popen(..., cwd=<task folder>, stdin/stdout PIPE, stderr to a log, start_new_session=True)`:

```
claude -p --input-format stream-json --output-format stream-json --verbose --include-partial-messages
  --model M --permission-mode P [--effort E] [--resume SID]
  --mcp-config <deai mcp json> --permission-prompt-tool mcp__deai_perm__approve
  [--settings '{"disableAllHooks":true}'] [--append-system-prompt "<agent-mode text + live guide>"]
```

  - MCP is **not strict**: the designer's own MCP servers keep loading, as decision 1 says the designer's own setup loads. A strict mode would cut the cold start (§4b) and stays an option.
  - The mode `P` is one of `manual`, `acceptEdits`, `plan`, `auto` (A3). `--effort` is in `claude --help`; the contract test checks it.
  - A reader thread parses one JSON object per line. A writer lock serialises stdin. A user line is written only when no turn runs; queuing is Deai's (A4).
  - **Stop** is SIGINT to the chat's process. The turn ends with `terminal_reason: aborted_streaming` and the process exits 0. The next message respawns with `--resume`. If the process is still alive 5 s after SIGINT, the runner sends `SIGTERM` to the group and `SIGKILL` after 5 s more (the `_killpg` precedent). `priority: "now"` is not used for stop, and the undocumented stdin `control_request` messages are never used.
  - **Close** (idle, or on shutdown): `SIGTERM` to the group, `SIGKILL` after 5 s.
  - **Background shells.** In the ACP spike a background shell task the agent started survived cancel and stop; stream-json was not checked (§4b).
    - While a turn runs, the runner snapshots the process's descendants every 5 s, recording each PID with its start time.
    - On stop and on close, it sends `SIGTERM` to every recorded descendant that is still alive with the same start time. Matching the start time means a reused PID is never hit.
  - On server shutdown every chat process is stopped.
  - The process's stderr goes to `<DEAI_HOME>/logs/agent-<chat>.log`, capped at 1 MB and rotated once. Pin texts are never logged.
- **Clean environment.** The env is built from nothing, not copied and scrubbed:
  - passed: `HOME USER LOGNAME SHELL PATH LANG TMPDIR`, and `LC_ALL` if set;
  - passed: proxy variables (`HTTP(S)_PROXY`, `NO_PROXY`, lowercase too), because corporate networks need them.
  - **Never passed:**
    - `ANTHROPIC_*`: an inherited API key silently switches billing from the subscription to the key;
    - `CLAUDE_CODE_*`, `AI_AGENT`, `CLAUDE_*` from the canvas's own launcher. We never set our own `CLAUDE_CODE_ENTRYPOINT` (the policy addendum: a custom entrypoint broke billing elsewhere).
  - `CLAUDE_CONFIG_DIR` is out of scope; one account per machine in stage A.
- **The session.** There is no handshake: the first stdout line is `system/init`, with the session id, model, permission mode and tools. The runner stores the session id in the chat and turns the init into a `config` event.
  - `--mcp-config` carries two stdio servers:
    - `deai`: the same server «Підключити» writes (`bin/deai-mcp.py --space <id>`, env `DEAI_PORT`), passed explicitly because the space's hooks do not load in a task folder. Its env also sets `DEAI_AGENT_RUNNER=1`, which makes the `heartbeat` tool a no-op («the canvas reports your state»); otherwise an own-agent heartbeat would look like an external agent on the same task (A8a);
    - `deai_perm`: the permission bridge (A3). Its env carries the canvas port, the chat id and a per-chat secret, new on every spawn.
  - `--append-system-prompt` carries the agent-mode text (A4) and the live guide (`agent_guide.render_live`), the same the SessionStart hook gives. It is passed on every spawn, `--resume` included. Claude Code records the system prompt on a conversation's first request and resends that record on every later request and resume until the conversation is compacted (`--system-prompt-snapshot`, default `on`, per `claude --help`). So a resumed chat keeps the text it started with; anything that must follow a change mid-chat goes into the prompt of each turn instead (the skills line, A3a/A4). The argument length is capped (the plan sets the cap below the OS limit).
  - `--settings '{"disableAllHooks":true}'` is passed when the space's hooks are «Вимкнені» (the default), so no personal or plugin hook runs inside a canvas agent; no flag when they are «Усі» (A3a).
  - The chat's mode, model and effort are flags of every spawn.
- **Changing mode, model or effort.** The new value applies at the next turn: the runner stops the idle process and respawns it with `--resume` and the new flags (A8a). It respawns only when a value actually changed. A respawn costs about 3 s and fresh cache tokens (§4b).
- **Reopening a closed chat** (idle-closed, after a canvas restart, from history) spawns `claude --resume <session id>` for the agent, and replays the chat's own journal into the event stream for the UI (A5).
  - When the process exits before `system/init` because the session is gone, the chat shows «Розмову вже не відкрити» and offers «Видалити». The exact exit is pinned by the contract test.
- **Listing sessions.** Deai lists chats from its own index only.
- **Limits.** At most 3 live processes; idle close after 15 min without a turn. Both are constants, not settings, in stage A.
- **Threads.** Runner threads never use the request's thread-local space; space and task are passed explicitly. Server-side waits (SSE, the bridge route) live in request threads; see A5.

### A3. Permissions and safety

- **Modes in the composer**, mapped to `--permission-mode`:

| UI (uk / en) | `--permission-mode` |
|---|---|
| «Питати» / Ask | `manual` |
| «Правки» / Edits | `acceptEdits` (default) |
| «План» / Plan | `plan` |
| «Авто» / Auto | `auto` |

  - «Авто» shows a permanent quiet marker on the mode button while it is on.
- **The permission bridge.** Deai ships `bin/deai-permission-mcp.py`, a small stdio MCP server (Python stdlib). It is named in `--mcp-config` and given to `--permission-prompt-tool` as `mcp__deai_perm__approve`.
  - Each call `{tool_name, input, tool_use_id}` is forwarded to the canvas server, `POST /api/agent/bridge`, local, authenticated by the per-chat secret in the bridge's env (A2). The call blocks until the designer answers the card. The bridge has no timeout of its own (a 20 s wait was proven, §4b).
  - That route can only create an ask and wait for its answer. It can never answer one, so the agent cannot approve its own asks through it (see the guard below).
  - The answer is exactly ONE MCP text block, no `structuredContent`, with the JSON of 4b: allow `{"behavior":"allow","updatedInput":{…}}`; deny `{"behavior":"deny","message":"…"}`.
  - **Allow always** adds `"updatedPermissions":[{"type":"addRules","rules":[{"toolName":"…"}],"behavior":"allow","destination":"session"}]`. Only `destination: "session"` is ever sent: any other destination writes the designer's settings files. Whether Claude Code keeps the rule after a respawn is not verified, so the bridge's own per-chat list (below) is what makes «Завжди» hold.
- **Deai's policy** keys on `tool_name` and `input` (file tools carry their path in `input`). It is decided in the bridge, before any card. The bridge never denies on its own: it auto-allows a short list, and everything else reaches the designer. The one exception is an ask that arrives while the chat has no live turn (a background agent or shell asking between turns): it is denied at once with a fixed message and no card.
  - **Auto-allowed:**
    1. the canvas's own read and answer tools, `mcp__deai__<tool>` for `state, guide, comments, flow_edits, tasks, pages, shot, comment_reply, comment_resolve, heartbeat, show`. Without this, «Правки» would ask once per pin answer. `flow_edit`, `iteration_new`, `shoot`, `sync` and `publish` still ask;
    2. a call matching an «Завжди для цього» the designer already gave in this chat (the bridge keeps these per chat, by tool name, so they survive a respawn; never for `ExitPlanMode`: approving a plan is always a single allow).
  - Everything else reaches the designer as a permission card: inline in the chat, and above the island when the panel is closed (stage B).
  - The card says what and where in the designer's words: «Змінити файл `styles.css`», «Виконати команду `npm test`», «Відкрити сайт …». Paths are relative to the task, with «поза задачею» when outside it.
  - The buttons: «Дозволити» (allow), «Завжди для цього» (allow always: kept by the bridge for this chat, and sent to Claude Code as the session rule above), «Відхилити» (deny with a message the agent reads in its tool result).
  - A pending ask never times out. The pill says «Чекає».
- **Questions.** `AskUserQuestion` arrives through the same tool, and the bridge routes it to a question card, never through the file policy. The card shows the options. A multi-select question has checkboxes, and «Інше» is a text field.
  - «Відповісти» answers allow with `updatedInput {questions, answers: {"<question text>": "<label>"}}`, with the free text of «Інше» as the answer string. «Пропустити» answers deny with the message «The designer skipped the question.» The multi-select and «Інше» formats are pinned by the contract test (A9).
  - The card waits without a timeout, like a permission ask, and the pill says «Чекає».
- **On cancel,** the runner answers every open bridge call with deny (message «Stopped by the designer»), then sends SIGINT to the process (A2).
- **Guarding the agent-control routes.** The agent must not approve its own asks or start more agents through Deai's API.
  - Every POST under `/api/agent/` requires a local Origin and `Sec-Fetch-Site: same-origin`.
  - It also requires the header `X-Deai-UI: <token>`. The token is a random 32-byte value per server process, put into the shell HTML at load. The one exception is `POST /api/agent/bridge`, which the Python permission bridge calls with its per-chat secret instead of the browser headers.
  - The MCP server never gets the token, and the agent-mode text tells the agent the control API is not for it.
  - **The agent-mode text** (the system-prompt append) says, in English:
    - this is Deai Canvas agent mode, started by the designer, in task «…»;
    - start with the `deai` `state` tool;
    - the batch contract (A4): every pin gets an answer, `comment_resolve` when done, `comment_reply` with a question otherwise;
    - ask through the question tool;
    - the designer sees the canvas, not a terminal;
    - the canvas's `/api/agent/*` control routes are not for the agent and must never be called.
  - These routes go to the internal list, so the agent guide never documents them.
  - The token goes into the shell HTML only for a browser navigation: `Sec-Fetch-Dest: document`, or `Sec-Fetch-Mode: navigate` with `Sec-Fetch-Dest: empty` (the navigation the PWA service worker `app/sw.js` fetches after the first visit). A `curl` of `/app/` from the agent gets no token; neither does a page script (`Mode: cors`). A framed shell never gets it either, and not because of the frame's `Dest` alone: `app/sw.js` does not intercept `iframe`, `frame`, `object` and `embed` navigations (a worker re-fetch of one would look like its own document navigation, `Dest: empty`), so they go natively with their own `Sec-Fetch-Dest`, and the shell is `X-Frame-Options: DENY`.
  - The SSE token travels in the URL query, so it is redacted from the access log and from error records.
  - Honest limit: a local program running as the same user can still fetch the shell like a browser does, and same-origin mockup frames can read the parent page. This stops prompt-injected use of the API, not a deliberately malicious local program.
- **Pin texts in «Тут» are the designer's instructions to their own agent,** so they go into the prompt as requests.
  - They are cleaned of control and format characters (Unicode `Cc`/`Cf` except newline, as `deai_modules` already does) and capped at 4 000 characters each.
  - Team comments and file contents stay data, as today.

### A3a. Hooks and skills (per space)

Owner, 08.12: Deai is a general product, nothing in it is made for one team, and the section uses Claude Code's own terms, «Хуки» (Hooks) and «Скіли» (Skills), with no concepts of our own. The designer chooses them per space. Approved prototype: «Налаштування › Режим агента» (the controller has it).

- **«Хуки»: «Вимкнені» / «Усі».** A segment in the head of the «Хуки» part. Default «Вимкнені».
  - «Вимкнені» passes `--settings '{"disableAllHooks":true}'` (A2). «Усі» passes no flag, so every hook the designer's Claude Code would run in the terminal runs: user, project, local and plugin hooks.
  - There is no per-hook choice. Measured live on 08.12 on the ACP path (adapter 0.115.0, Claude Code 2.1.336); the stream-json spike (11.12) confirmed that `disableAllHooks` through `--settings` stops project and user hooks while skills and plugins still load: hooks in the SDK `managedSettings` never run; `allowManagedHooksOnly` there blocks every hook including flag-settings hooks; force-enabling a plugin through `managedSettings.enabledPlugins` does not keep its hooks; flag-settings hooks only add to the designer's hooks; `disableAllHooks` stops flag-settings hooks too. Claude Code's documentation says the same: one hook cannot be disabled while the others stay. Per-hook toggles would need Deai's own hook runner inside the agent process, which the owner declined (fragile against `claude` updates).
  - In «Усі» the part lists what will run: the hooks found in the designer's user settings and in the space's project and local settings (event + command), and the enabled plugins that have hooks (plugin id + events). The list is read-only; Deai only reads these files and never changes them.
  - A hook whose command reaches this canvas's API is marked «Канвас» with a tooltip. The canvas recognizes requests that come from its own agents: the client of the request is a descendant process of a `claude` process the canvas started (peer port → pid → parent chain; macOS and Linux; on Windows recognition is off, a documented fallback: nothing is recognised and requests are handled as before). Such a request, when it names no task (the shape of a hook call), is applied to the agent's task, never to the task open on screen; a call that names its task, such as the MCP `sync` tool, syncs that named task as before. `/api/autosync` from a hook syncs the agent's task (and skips the work when the turn-end sync of A4 already covers it), and a hook beat from an own agent is not taken as an external agent (A8a). This keeps a sync hook from pushing the wrong task without Deai knowing anything about that hook. A beat from the canvas agent's own hooks is deliberately not recorded. The hooks list shows what is configured, not a guarantee of what runs.
- **«Скіли»: the installed skills, each with a checkbox.** Default: none switched on.
  - The list holds the skills Claude Code would load for this designer: user skills and the skills of enabled plugins, each with its description and source («Ваш» / «Плагін …»). Switched-on skills come first. A search field in the head of the part filters by name and description; the head shows the number switched on.
  - A switched-off skill stays available to the agent as in the terminal; the switch only tells the agent what to use. Deai knows nothing about the skills. It adds one line at the top of every prompt it sends (A4): «Use these skills for this work: X, Y.» The skill names are cleaned (A3 pin-text rules) and capped. Being in each turn's prompt, not in the recorded system prompt (A2), a change reaches an open chat at its next turn.
- **Storage.** Per space and per machine, in the space's record in `<DEAI_HOME>/spaces.json` next to the way (decision 9): `agentHooks: "off" | "all"`, `agentSkills: [names]` (the switched-on skills). Each designer has their own; nothing is shared with the team.
- **When a change applies.** New chats take it at once. Both take effect from the next message of an open chat. The skills line is part of each turn's prompt. Hooks are a flag of the process, so the runner treats them like the model, the mode and the effort: at the start of a turn it compares the choice with the flag the process was started with, and an idle process started with the other flag is stopped and respawned with `--resume` (about 3 s, once). A running turn is never restarted for either.
- **Routes.** `GET /api/agent/behaviour?space=` → `{hooks, skills, found: {hooks:[{source,event,matcher,command,canvas}], plugins:[{id,events}], skills:[{name,source,desc}]}}`; `POST /api/agent/behaviour {space, hooks?, skills?}` → `{hooks, skills}`, under the UI token like every POST (A3). Unknown skill names are refused (`bad-skill`, 400), and so is a list whose skills line could not hold every name whole (`skills-full`, 400): the designer is never shown a skill as on that the agent would not be told about.

### A4. Batches

- **The store.** `<task dir>/.dc-agent-batch.json`, untracked and added to `TASK_IGNORE`. The server owns it: one writer, under a per-task lock, written atomically.

```json
{"v": 1,
 "pending": ["c-17", "c-19"],
 "turns": [{"id": "t-…", "chat": "a-…", "pins": ["c-12", "c-14"], "text": "…", "at": 1765123456,
            "state": "running", "results": {}}]}
```

  - `pending` is the batch: pin ids in the order added. A turn records what was sent.
  - `state` is one of `queued | running | done | partial | cancelled | failed`. `results` is `{pinId: "done" | "question" | "back" | "deleted"}`.
  - The newest 50 turns are kept.
- **What joins a batch.** In «Тут», a new agent pin joins `pending`. The app calls `POST /api/agent/batch {add: [id]}` after the commenter saves.
  - When a space switches to «Тут», its open agent pins that were never sent join `pending`. They were left for the agent anyway.
  - × on a batch chip removes the pin from `pending`; the pin stays an ordinary open comment.
  - Pins in «Зовні» never join a batch.
- **Send** (`POST /api/agent/send {chat?, text?}`) moves all of `pending` plus the composer text into a new turn.
  - Idle chat: the turn starts now.
  - Running chat: it becomes the one `queued` turn and starts when the running turn ends. Further sends merge into that queued turn.
  - × on the queue line cancels the queued turn, and its pins return to `pending`.
  - No chat yet: send creates one.
- **The prompt** is one stream-json user line whose content is a list of blocks: the designer's text first (if any), then one text block in English:

```
Batch of 3 comments from the designer. Do each one, then answer on its pin:
call comment_resolve with a one-line summary when it is done, or comment_reply with a question when you need the designer.
Never leave a pin without an answer.

1. Pin L12 · page "Головна" (it1 / index.html) · element: button "Додати витрату" (selector …)
   Request: "Кнопка має бути акцентною, з іконкою «+»"
2. …
```

  - Each pin's screenshot is added as a base64 image block in the same user line (4b). It comes from `.dc-local-shots/`, at most 6 images per turn. If the installed `claude` refuses image blocks, the fallback is to name the screenshot's path in the text: the file already sits in the task folder, and the agent reads it with `Read`.
  - Picked elements (stage B) go into the same message as «Context element» lines with the selector and a trimmed HTML snapshot.
- **Per-pin results at turn end.** The server reads the pins.
  - Resolved → `done`.
  - Last reply is the agent's → `question`.
  - Neither → `back`: the pin returns to `pending`, and the result list offers «Повторити».
  - Pin removed → `deleted`.
  - The turn becomes `done` when every pin is done or answered, otherwise `partial`.
  - Stop (cancel) → `cancelled`; unanswered pins go `back`.
- **A pin edited while its turn runs.** The agent keeps the old text. The row says «змінено після відправки» while the turn runs, and when that turn ends the pin joins `pending` again instead of counting as done.
- **A batch has no size cap.** Even a very large batch (over 50 pins) is one turn. This is a default.
- **Pin answers name the full pin id.**
  - `bin/inbox.py reply` and `resolve` print ids cut to 8 characters, and `comment_reply` / `comment_resolve` pass that text to the agent. In step 0 the agent doubted it had answered the right pin.
  - The MCP answers carry the full id and the pin's number. The CLI's own output stays as it is.
- **Turn end commits and syncs the edits** for the turn's own task and space, not the one open on screen.
  - It runs the same steps as `/api/autosync`: the AI commit (`_ai_commit_space`), then the GitLab push when that space's autosync setting is on, then the team dashboard update (`_overview_sync`) when the push changed something. These are factored into one helper that the route and the runner share.
  - The dashboard step targets the turn's space, not the request's or the active one. It keeps every gate of `_overview_sync` (`DC_NO_OVERVIEW`, no `dashboard` provider, a shared module in an isolated run) and its one-sync-per-space rule.
  - Hooks are off in canvas agents (decision 1, A2), so this is the only commit and sync after a turn.
  - A failure is logged by exception name, as `_ai_commit_space` does, and never blocks the turn's end.

### A5. Events, the stream, the island

- **The normaliser** (`app/agent_stream.py`) maps stdout lines to the events below. Unknown line types and fields are ignored.
  - `system/init` → `config` (session id, model, permission mode, tool names) and the chat's `sessionId`. Other `system` subtypes (hook events and the like) are ignored, and account data is never copied.
  - `stream_event` text and thinking deltas → `text` and `thought`.
  - `assistant` `tool_use` → `tool` pending; `user` `tool_result` → the same tool completed or failed (`is_error`).
  - `result` → `turn` end, with `stopReason` = `terminal_reason`, plus `usage` (`usage`, `total_cost_usd`) and `permission_denials`.
  - `rate_limit_event` → the limit data of `usage`, and the `limit` error.
- **Normalised events**, server to UI. Each has `seq`, `t` and `chat`:
  - turn events: `turn` (`start`/`end` with `stopReason` and `results`), `user` (the designer message with its pin list);
  - content: `text` (agent text, chunk-merged), `thought` (shown only under «Деталі»), `tool` (id, kind, human title, status, task-relative locations from the tool's input, a short output tail), `plan` (from the agent's todo tool call; the contract test pins it);
    - `ToolSearch` calls fold into «Деталі»;
    - base64 and large tool results are cut before the ring buffer and the journal;
    - a turn that ends `aborted_streaming` shows as «Зупинено», not as an error, and so does a tool call left without a result;
  - asks: `permission` and `permission.done`, `ask` and `ask.done` (from the permission bridge, A3);
  - session data: `usage` (the latest used / size, for the stage-C ring; the limit data feeds the limit error), `config` (the chat's model, mode and effort from `system/init`), `commands`;
    - `commands` is filtered to an allowlist: `compact`, `autocompact`, `context`, when `system/init` lists them (stage C). The user's skills are not listed;
    - account data, in `claude auth status` output or anywhere in the stream, is dropped: it carries the email;
  - lifecycle: `state` (`starting | idle | running | waiting | error | closed`), `error` (kind `auth | limit | billing | process | protocol | gone`, short text; `gone` = the session is missing on `--resume`), `silent` (no event for N minutes while running);
  - `history` with `phase: "reload"`: appended before a reopen. The UI drops the chat's displayed history; the replay of the chat's journal follows.
  - Stream frame `reset` (not a ring event): sent only to a reconnect whose `Last-Event-ID` the ring has overrun, or that is ahead of the ring (after a canvas restart). The whole ring follows it, and the UI rebuilds the chat from it. A fresh tab without `Last-Event-ID` gets the whole ring and no `reset`.
  - These event kinds describe what happened to a chat. They are separate from the HTTP error codes of the routes (A6).
- **The stream route.** `GET /api/agent/events?chat=<id>` with `Last-Event-ID`.
  - It replays from a per-chat ring buffer of 5 000 events, then streams.
  - Keepalive `: ping` every 15 s. Headers: `Content-Type: text/event-stream`, `Cache-Control: no-store`, no `Content-Length`.
  - The handler waits on the chat's condition with a timeout and never holds a runner lock while writing to the socket. A broken pipe ends it.
  - This is serve.py's first streaming route. The browser's `EventSource` reconnects by itself.
- **Island and tab dots** stay on the existing heartbeat pipe. The runner calls `record_beat(task, phase, status, sess=<session id from system/init>, source='runner', space=<id>)`:
  - running → `in_progress`, re-recorded every 60 s while running;
  - waiting for permission or an answer → `waiting`;
  - turn end → `done`;
  - error → `blocked`.
  - The pill, the tabs and the 5 s poll need no change.
  - Hooks are off in runner sessions by default (A2), so the runner's beats are then its sessions' only ones.

### A6. API

Every POST needs the UI token (A3), except the bridge route (per-chat secret, A3). Task-scoped routes take the task from `X-Canvas-Task`; machine routes go to `_MACHINE_ROUTES`.

| Route | Scope | What |
|---|---|---|
| `GET /api/agent/runtime` | machine | runtime state (A1) |
| `GET /api/agent/behaviour?space=` | space | the space's «Хуки» and «Скіли» choice (`{hooks, skills}`), plus what was found on the machine (`found`: hooks, plugins, skills); 404 `not-found` for an unknown space (A3a) |
| `POST /api/agent/behaviour` | space | `{space, hooks?, skills?}` (a missing field stays as it is) → `{hooks, skills}`; `bad-hooks` 400, `bad-skill` 400, `skills-full` 400, `not-found` 404 (A3a) |
| `GET /api/agent/chats` | task | the task's chats (index) |
| `POST /api/agent/chat` | task | `{action: new | open | close | delete}`; delete removes the chat's journal and index entry (Claude Code's own transcript stays), so the UI confirms first |
| `POST /api/agent/send` | task | send the batch and text (A4) |
| `POST /api/agent/cancel` | task | SIGINT to the chat's process for the running turn (A2) |
| `POST /api/agent/queue` | task | `{cancel: true}` drops the queued turn; returns `back` (its text and pins) so the UI puts them back into the composer |
| `POST /api/agent/permission` | task | `{chat, request, option}`; `option` is the option **kind** (`allow_once | allow_always | reject_once`), mapped by the runner to the bridge's allow, allow-always (session rule) and deny answers |
| `POST /api/agent/answer` | task | `{chat, request, action, answers?}` → the bridge's answer for `AskUserQuestion` (A3); the server builds `answers` from the question's listed labels, plus free text for «Інше» |
| `POST /api/agent/bridge` | chat | called by the permission bridge only, with the per-chat secret: creates an ask and blocks until it is answered (A3) |
| `GET /api/agent/asks` | machine | open asks in all tasks and spaces, for the tab dot and the toast (A8a) |
| `POST /api/agent/update-when-idle` | machine | the updater restarts when no turn runs (A8a) |
| `POST /api/agent/update-stop` | machine | stop every turn, then update (A8a); returns `back`: the queued texts that were dropped, per space and task, for the composers |
| `POST /api/agent/config` | task | `{chat, configId, value}` for `mode`, `model`, `effort`: stored in the chat's index entry, applied at the next turn by a respawn with `--resume` (A2); the value also becomes the default for new chats in `agent.json` (decision 7) |
| `GET /api/agent/batch` | task | `pending` and the live turns, for pin states and chips |
| `POST /api/agent/batch` | task | `{add | remove: [ids]}` |
| `GET /api/agent/events` | task | SSE (A5) |
| `POST /api/agent/way` | registry | `{space, way: "inside" | "outside"}` |

Errors use the existing `{ok: false, error}` shape with stable codes and HTTP statuses: 404 `no-chat`, `not-found`; 409 `busy`, `runtime-not-ready`, `updating`; 429 `limit`; 400 `empty`, `bad-config`, `bad-option`, `bad-answer`, `bad-way`, `bad-request` (a JSON body that is not an object), `bad-hooks`, `bad-skill`, `skills-full`; 401 `auth`; 403 `ui-token`, `foreign-origin`, `bridge-secret`; 413 `body-too-large`; 502 `process`. They answer a request. What went wrong inside a running chat travels as an `error` event (A5).

`GET /api/agent/chats` also returns the space's `way`. With no stored value, it is «Тут» when the runtime is ready, otherwise «Зовні» (decision 9).

### A7. UI in stage A

- **Panel head.** Ways as two icon tabs «Тут» / «Зовні» with DS tooltips, then search and close.
  - Stage A uses the existing `agent` and `ext` icons. The prototype's drawn icons (`draw-icons`) come with stage B.
  - Context and history buttons join in stages D and C.
- **Status segment** (`ds-segment` with DS badges), under the head: «Чат · Відкриті · В роботі · Готові».
  - «Відкриті / В роботі / Готові» are today's cards from `renderAgentPanel`, with all their actions, filtered by state. Nothing is removed.
  - «Чат» exists only in «Тут».
  - The tabs must not be cramped (owner's note on v5).
- **Chat** (`agent-views.js`):
  - The designer's message shows the numbered pins as rows with their text.
  - Agent text is escaped and rendered minimally.
  - While running, one line «Працює…» with the shimmer (the owner likes it; one shimmer over the word and its ellipsis, as on the island) and the current activity in human words, from the latest tool title.
  - «Деталі» folds out the tool calls and thoughts.
  - The permission card is inline. At turn end comes the per-pin result list with «Повторити» for the pins that came back.
  - Error cards: auth, limit, billing, process.
  - Before/after is stage C.
- **Docked composer** (`agent-views.js`), at the bottom of the panel in «Тут»:
  - the batch as numbered chips with ×, and the textarea;
  - the send button with the batch count INSIDE it (owner, 07.12): the round «↑ N» of stage B, rule 1;
  - while running, Stop sits beside send, and send queues the next batch (stage B, rule 5);
  - the mode menu, and the model menu with the thinking level (`effort`) as a section (no fast mode in stage A). The model list is a short table in Deai of what `--model` accepts, checked by the contract test (A9). The button shows a clean short name; the menu shows full names.
    - While a turn runs, a changed value shows marked «з наступного ходу» (A8a). After the respawn the menus follow the new `system/init`, which is the truth.
- **«Зовні»** is today's panel: the cards plus the «Підключити агента» card with the ready prompt. No chat, no composer. Stage B adds the «agent in your window» card at the panel's bottom and the counter end-cap on the island (stage B, «Зовні»).
- **Comment hover popover and addressee.** They stay exactly as in 0.43 (agent / comments). Only what happens after «Додати» on an agent pin changes in «Тут»: the pin joins the batch.
- **Strings.** Every string goes through `t()` with uk/en keys (the `ag…`/`agx…` prefixes). No captions the owner did not ask for.

### A8. Edge cases

- **Missing runtime parts.**
  - No `claude` / logged out: the runtime card. Send is disabled and its tooltip names the reason. There is no install flow.
  - A `claude` version newer than the tested one: a quiet warning on the runtime row. Send stays enabled.
  - `claude` missing from its path after it was ready (for example uninstalled): the spawn fails, an error row with «Повторити».
- **Errors during a turn.**
  - Logged out mid-session (auth error): an error card. The turn becomes `failed` and its pins go `back`.
  - Usage limit or billing error: told apart from other errors, with a card that says to wait or switch account in the terminal. The pins go `back`.
  - The `claude` process exits without a `result` (crash, SIGKILL): the turn becomes `failed`, the pins go `back`, and the chat offers «Перезапустити» (a respawn with `--resume`).
  - **Stop.** SIGINT ends the turn with `aborted_streaming` and the process exits. The next message, or the queued turn, respawns with `--resume` and takes about 3 s (A2).
  - **Stream schema drift.** An unknown line type is ignored. A missing field that the normaliser needs raises a `protocol` error with a one-line cause. The contract test (A9) is the guard when `claude` updates.
  - **The permission bridge cannot reach the canvas** (restart, stale secret): it answers deny with the message «Deai could not ask the designer», never allow. The turn goes on with that denial, and the chat shows it.
- **Restarts and parallel windows.**
  - Canvas restart mid-turn: children are stopped on shutdown. On start, a `running` turn in a batch file becomes `failed` (pins `back`), and its chat reopens with `claude --resume` on demand: when the designer looks at that chat («Чат» in «Тут»), or sends.
  - Two canvas windows on one task: one chat and one stream for both. Either can send, answer or stop.
  - Switching task while a turn runs: the turn goes on, and the island of the other task shows that task's own state.
- **Where agent mode is not offered.** Spaces without a folder (implicit), public previews, Overview and Flow get no agent mode in stage A. Comment tools there are unchanged.
- **Over the limit.** See A8a: a 4th turn waits in the machine queue instead of failing.

### A8a. Parallel work: several tasks, several agents, one task

The designer works on several tasks at once, with Claude Code now and other providers later. These are the rules.

**Across tasks (the normal case).**
- Each task has its own chat, batch and turn. Up to 3 turns run at once on the machine, in any tasks and any spaces, with any providers.
- **The 4th turn waits.** A send beyond the limit does not fail: the turn becomes `queued` with the reason `slot`. It starts by itself when a running turn ends, in send order. Its island and tab show «Чекає черги»; × on the queue line cancels it.
- **Memory.** Running turns count toward the limit; idle processes do not, but they are closed first, oldest idle first, when a waiting turn needs room. The limit is a constant, kept low because each running turn is a `claude` process tree with the designer's full setup.
- **Every task shows its own state.** The tab dots and the «Задачі» cards already show it, and with space-scoped beats (0.43.1) the same task id in two spaces does not cross-light.
- **Background asks.** A permission or question ask in a task the designer is not looking at:
  - the tab dot turns «Чекає»;
  - one DS toast appears with «Відкрити»: «Агент у задачі «…» чекає дозволу»; it is shown once per ask, never repeated;
  - the Dock badge counts the waiting asks;
  - the ask waits; it never auto-allows or times out.
- **Deleting a task** while its agent works: the existing «AI працює» question already guards deletion (it reads the same beats). On confirm, the turn is cancelled and the process stopped before the folder goes to the trash.
- **Renaming or moving a task** while its agent works: the turn goes on in the folder it started in. If the folder disappears, the turn fails, its pins go `back`, and the chat reopens in the new folder.

**Within one task.**
- **One running turn per task**, whatever the chat or provider, because two agents writing the same pages at once would overwrite each other.
  - A send in another chat of the same task while a turn runs becomes that task's `queued` turn and starts after it. The queue line names the chat it is waiting for.
- **One batch per task.** The batch belongs to the task, not to a chat, and goes to the task's current chat. The current chat is the last one opened or created.
- **Agent mode and the designer's own window on the same task.**
  - Both can be active: «Тут» in the canvas, and Claude Code in the designer's terminal connected by hooks.
  - When a hook beat for the same task arrives while a runner turn is running, the composer shows a quiet warning on the send button (tooltip «У цій задачі вже працює агент у вашому вікні»). The beats were made space-scoped in 0.43.1, so this check is exact.
  - The canvas does not block it, because it cannot stop the designer's terminal.
- **No double work on batch pins.**
  - In «Тут», pins in `pending` or in a running or queued turn are marked as taken by the canvas agent.
  - The three state lines (`agent_state.build`) do not count them as waiting work. The MCP `comments` tool lists them with `inBatch: true`, so an external agent leaves them alone.
  - The canvas agent itself gets them in its prompt and answers them by id.
- **Switching the way of working while a turn runs.**
  - «Тут» → «Зовні»: the running turn finishes. The pending batch dissolves into ordinary open agent pins, which the external agent then sees.
  - «Зовні» → «Тут»: open unsent agent pins join `pending` (A4).

**Settings during a turn.**
- **Model, thinking level and permission mode** changed while a turn runs apply from the next turn. The menu shows the new value marked «з наступного ходу».
  - The runner holds them. When the turn ends it respawns the process with `--resume` and the new flags (A2).
  - Changing the permission mode in the middle of a turn would change the policy under a running turn, so it never does.
- **Provider switch while a turn runs** is not offered: the provider section of the menu is disabled with the tooltip «Зупиніть або дочекайтесь кінця ходу». When idle, it opens a new chat (stage E).

**Canvas lifecycle.**
- **Self-update during turns.** The updater does not restart the canvas while any turn runs or is queued.
  - «Оновити» then says «Агенти працюють у N задачах» and offers «Оновити, коли закінчать» (the restart waits for the last turn) or «Зупинити й оновити».
  - Automatic update checks never restart over running turns.
  - While an update is being applied the hub starts nothing: a send answers 409 `updating`, a queued turn waits, and the flag stays set through the restart.
- **Sleep and wake.** The `claude` process survives sleep. The browser's `EventSource` reconnects and replays from `Last-Event-ID`; nothing is lost while the ring buffer holds it. If the buffer was overrun, the stream sends `reset` and the whole ring (A5); the chat shows what the ring holds, the latest part of the conversation.
- **A silent agent.** No events for 20 minutes while a turn is `running` (not waiting on an ask) shows «Агент мовчить 20 хв» on the turn with «Зупинити» and «Чекати далі». Nothing is killed automatically.

### A9. Tests

- **Hooks and skills (A3a).** «Вимкнені» passes `--settings '{"disableAllHooks":true}'`, «Усі» passes no such flag; the switched-on skills line is at the top of each turn's prompt, so a change of either reaches an open chat at its next turn (an idle process with the other hooks flag is respawned with `--resume`); an `/api/autosync` hook call (no named task) and a hook beat from a process under an own `claude` are applied to the agent's task and not taken as an external agent; the found-hooks list never writes the designer's files; the choice is per space and survives a restart.
- **A fake `claude`.** `tests/fixtures/claude/claude` (a Python stdlib script) goes first on `PATH` in temp `HOME`s and replaces the fake adapter. It speaks stream-json: it reads user lines, plays scripted scenarios, and starts the permission-bridge server named in `--mcp-config` and calls it, so the real bridge and the canvas route are exercised. Scenarios:
  - stream text deltas, tool use and results with paths, a permission ask (allow, allow always, deny), an `AskUserQuestion`;
  - SIGINT (a `result` with `aborted_streaming`, exit 0), a crash mid-turn, an auth error, a limit error (`rate_limit_event`);
  - `--resume` of a known session, a session that is gone, an unknown line type (ignored), an image block in the user line.
  - The scenarios replay the shapes recorded in the spike (4b). The recordings are scrubbed before they enter the repo: paths become `<TASK>`, ids become fixed UUIDs, and account data is dropped.
  - `DEAI_AGENT_RUNTIME_FAKE` keeps working. No real `claude` ever runs in CI, and `test_no_network` stays green.
- **Python.**
  - Stream framing: partial lines, interleaved event types. The normaliser: every mapping of A5, unknown types ignored.
  - Runner lifecycle and limits; the clean env (no `ANTHROPIC_*`/`CLAUDE_CODE_*` leak, proxies pass); the stop path (SIGINT, respawn with `--resume`, group kill after 5 s); a respawn only when a mode, model or effort value changed.
  - The permission bridge: the answer is one text block with no `structuredContent`; allow always carries only `destination: "session"`; deny carries its message; the bridge never denies on its own (outside-the-task paths reach a card marked «поза задачею»; the one exception is an ask with no live turn, which is denied without a card); a per-chat «Завжди для цього» is auto-allowed after a respawn; an unreachable canvas gives deny; a wrong or missing secret gets 403.
  - Policy by `tool_name` and `input`; the batch store (locks, transitions, `back`, queue merge, edit-while-running); the journal (write, cut, replay on reopen).
  - The prompt builder (numbering, sanitising, caps); SSE (replay from `Last-Event-ID`, keepalive, broken pipe).
  - Route guards: foreign origin 403, no UI token 403, curl without `Sec-Fetch-Site` 403. Beats from the runner.
- **Node.** The pure views (chat, composer, result list, runtime card), segment wiring, i18n parity and keys.
- **Live** (fake `claude`, temp `HOME`/`DEAI_HOME`, never ports 8765/4317):
  - a batch of 3 → send → stream → allow → turn end → results → pins resolved on the mockup;
  - stop and the respawn after it; crash; runtime-missing card; queue; two windows.
  - Parallel work (A8a):
    - three tasks running and a 4th waiting for a slot, starting by itself;
    - a background ask raising the tab dot and one toast;
    - a second chat on a running task queued behind it;
    - a hook beat on the same task showing the warning;
    - batch pins missing from the three state lines and marked `inBatch` in MCP `comments`;
    - the updater refusing to restart while a turn runs;
    - switching the way of working mid-turn;
    - deleting a task with a running turn.
- **Proof.** Every guard and policy check gets a mutation that turns a test red, run with `python3 -B`.
- **The real `claude`: an optional manual contract test**, a script run on release against the installed version, not in CI. It checks the `init` and `result` fields, the permission-tool formats (allow, allow always, deny, `AskUserQuestion`), SIGINT and `--resume`, an image block, `--effort`, and the `/compact` commands of stage C. A version outside the tested one shows the warning of A1.

### A10. Strictness and release

Stage A is the **full** level: processes, permissions and a new security token (since 11.12 there is no network install). The plan gets 2 review rounds, there is a reviewer per risky task, and live runs happen at the end.

A and B ship together as one minor release (≈0.44.0), because the owner's value is the island send flow. C, D and E follow as their own releases.

## 7. Stage B — the island unit

The source is the owner's choice of variant B «Зрощена», 07.12. The full decision, the 8-state table, the motion and the a11y labels are in `refs/deai-island-send-variants-2026-12-07/decision.md`. The bench is the `index.html` next to it; its shots are in `shots/`. Its own plan at the medium level; it ships with A as ≈0.44.0 (the owner wants it in this iteration).

**Anatomy, composer closed:**

```
[ capsule: (mark · state word) | ↑ N ]  |  [ Коментарі (N) · mode ▾ ]  |  [ Інспектор ]  |  [ Баг / ідея ]
```

- **The capsule** has two tones. The state pill is on the left. On the right is the end-cap send button «↑ N»:
  - it is the capsule's whole right edge: 32 px high, no inner padding, radius `0 full full 0`, light primary fill;
  - it exists only while the batch is not empty.
- **«Коментарі» and the mode menu are one group, with no divider** (owner, 07.12).
  - The mode menu holds Element / Text / Several / Area and «Заморозити сторінку».
  - It appears only while comments are open.
  - Its amber dot shows only when freeze is OFF (ON is the default).
- **A module button** appears only when a module brings its own tool. In Flow, Flow tools come first, as today.

**Rules:**

1. **Only one send is visible.**
   - Composer closed: send is the end-cap.
   - Composer open, above the island or in the right panel: send is the composer's round «↑ N».
   - Send does **not** fly between places (owner, 07.12: «это перескакивание кнопки… выглядит плохо»). On open, the end-cap simply leaves the capsule, and the round «↑ N» appears with its composer: with the clip-path reveal above the island, or with the panel's slide. On close, the end-cap returns to the capsule with no flight.
   - With an empty batch, the composer shows a round «↑» with no number, disabled until there is text.
2. **The count lives only inside the send button.** The 0.42 counter button next to the pill is removed, along with every other repeated number. The composer's numbered chips are the batch's contents, not a second counter.
3. **The pill says what happens now.**
   - «Агент» means idle.
   - «Працює…» and the other working words (Читає…, Думає…, Перевіряє…, Завершує…, Редагує…) carry the ellipsis as part of the word. One shimmer runs over the word and its ellipsis together; there is no separate dot animation (owner, 07.12).
   - «Чекає» means it waits for the designer.
   - «Готово» comes with the «Змінені сторінки» chips under the row.
   - The pill width never changes (M7): the width reserve includes the words with their ellipsis.
4. **The pill opens the agent where it was last used** (owner, 07.12): the composer above the island, or the right panel.
   - The pill stays pressed while the agent is open, and a second click closes it.
   - «В панель / В острівець» in the composer moves the agent and remembers the place.
   - The panel's × and «Згорнути» close it.
   - This is the way into the panel, replacing the counter button.
5. **The agent is busy and the next batch collects.**
   - The end-cap stays the same «↑ N» primary, because it is the same action: the canvas starts the batch after the running turn. Its tooltip reads «Наступна пачка · N — піде після поточної».
   - A click queues it. The end-cap becomes **hollow**: no fill, a 1.5 px `--ds-accent` outline, a clock, «⏲ N», `aria-pressed="true"`, and `--ds-hover` on hover. A filled end-cap means «goes now» and a hollow one means «waits», like a hollow pin in the batch. Dark was dropped because it read as disabled (Impeccable critique on the bench; the owner has not seen this yet and may overrule).
   - A second click cancels (`POST /api/agent/queue {cancel}`).
   - Nothing interrupts the running turn.
   - In the open composer the same applies to its round send. Stop sits beside it while a turn runs.
6. **Pins on the mockup** use the existing `ds-bubble` tones:

   | Pin state | Tone |
   |---|---|
   | in the batch | `paper`, hollow |
   | in work | `ink`, with a green live dot |
   | done | `done`, muted, with a check |
   | the agent asks about this pin | `ask`, amber |

   - The commenter gets a host hook to decorate pins by id. Without a host it behaves byte for byte as before.
7. **A narrow island** (a working width of about 420 px) gives up space in this order:
   - the idle word «Агент» collapses first, leaving the mark and its tooltip;
   - working words never collapse;
   - send never collapses.
8. **Send only concerns the agent batch.** A pin keeps its two addressees, as in 0.43: the agent (the pin joins the batch) and team comments.
9. **Every icon button has a tooltip, always above the island** (owner, 07.12: «это супер важно»).
   - This covers the pill (on a narrow island only its mark is left), the send end-cap, «Коментарі», the mode menu, «Інспектор», «Баг / ідея», the Flow tools, the composer buttons and the × on chips.
   - A key is shown as a DS `kbd` next to the name: «Коментарі C», «Інспектор I», «Вказівник V».
   - Tooltips use the DS `mountTooltips`, never `title`.

**«Зовні»: the designer's own agent in their own window** (owner, 07.12; decision.md, «Режим «Зовні»»; bench `#own`). Nothing is sent from the canvas: the agent takes the open comments by itself.

1. **The end-cap is a counter, not a button.**
   - It sits in the same place as B's send end-cap, but it is neutral: the number without an arrow, `--ds-press` background, and a 1 px inset seam in `--ds-line-2`.
   - It is part of the pill, and the whole capsule is one button that opens the agent. The counter has no tooltip and no focus of its own.
   - The pill's tooltip is «Відкрити агента над острівцем» or «… в панелі», following the remembered place (rule 4).
   - The pill's accessible name carries the count, e.g. «Агент: працює, 2 коментарі чекають».
2. **What it counts.** The agent comments that still wait: open agent pins that no agent has taken yet. Pins in work are not counted. With none waiting there is no end-cap.
3. **The pill is the same as in «Тут»:** Агент / Працює… / Чекає (amber dot) / Готово. In «Зовні» the state comes from the external agent's hooks (the 0.43.1 hook beats).
4. **In place of the composer, an «agent in your window» card.** It opens where the agent was last opened, above the island or at the bottom of the panel (rule 4). It has no input and no send. It holds:
   - **the status:** a green dot «Підключено · Claude Code», or a grey dot «Очікує підключення»;
   - **one line:** «Агент працює у вашому вікні. Перейдіть туди й скажіть:». When the agent is not connected: «Підключіть агента до простору:», followed by the agent rows (below);
   - **the ready prompt** in a field with «Скопіювати».
     - Connected: «Візьми відкриті коментарі з Deai Canvas і відпрацюй їх.»
     - Not connected: no prompt. The card shows the agent rows with «Підключити» from the 0.42 dialog «Підключити агента до простору», because the product already connects an agent in one click.
     - Final wording is settled in the stage-B plan; there is no accepted «take the comments» prompt in the product yet;
   - **the waiting pins:** above the island as read-only chips without ×; in the panel, rows with the state «в роботі» / «чекає» instead;
   - **the buttons:** «У панель» / «Згорнути», or «В острівець» in the panel, as on the composer.
5. **While the card or the panel is open there is no end-cap.** The number is visible in the chips or rows, just as send moves into the composer in «Тут».

**Motion.** All durations are DS tokens × `--ds-motion`.

| What | How |
|---|---|
| The composer opens above the island | the island lays out at full size and is revealed by a `clip-path` mask from the old island's frame, `d-3` 240 ms `ease-out`; the composer fades in over the same time |
| It closes | the mask shrinks, 240 ms `ease-in-out`; the composer fades out, `d-2` `ease-in` |
| The tool row | it does not re-layout: it stays centred while the composer is open. The pill and tools slide 24 px into the space freed by the end-cap, 240 ms `ease-out` |
| The right panel | slides in, 240 ms `ease-out`; slides out, 240 ms `ease-in-out` |
| Reduced motion | opacity crossfades only, no shimmer: the word with its ellipsis in `fg-2` |

**Accessibility** (the labels are in decision.md):
- The end-cap's `aria-label` follows its state: send N edits, queue N edits, or queued with `aria-pressed="true"`.
- The pill's name carries the state («Агент: Працює»). It has `aria-pressed` while the agent is open, and the 0.43 live region.
  - Its tooltip names the place, with the same text in `aria-description`: «Відкрити агента над острівцем» or «Відкрити агента в панелі», and «Закрити агента» while it is open.
- The end-cap draws its focus ring **inside**, because the capsule's `overflow: hidden` clips an outer ring, and a light ring on the light end-cap gave 1.52:1. The ring is 2 px with a −4 px offset: `--ds-on-accent` on the filled end-cap, `--ds-focus` on the hollow one.
- The × on composer chips is 24 px with a 28 px hit area (`::before`, inset −2 px) and the DS focus ring, not the browser's.
- «Коментарі» has `aria-pressed`. The mode menu has `aria-haspopup="menu"`, and its name includes the «not frozen» dot.

**DS work, done in the DS first and then used** (decision.md, «Пробелы ДС»; the cross-container flight is no longer needed):
1. `ds-island` gets an end-cap option, e.g. `agent.send = {text, kind, pressed, icon, label}`.
   - The capsule clips its children (`overflow: hidden`): the pill is rounded on the left, the end-cap on the right.
   - States: filled primary / hollow queued (`aria-pressed`) / default.
2. `ds-island` gets the shimmer on the state word with its ellipsis, as one text inside the width reserve. The prototype chat's separate running dots (`pm-dots`) are not carried over anywhere. Impeccable flags the shimmer as gradient text; that is a known false positive, and the owner chose it.
3. `ds-island` gets a top section for the composer, with the row centred under it.
4. An island button+menu group (`isl-group`, `isl-menu` from v5) with no divider. The pressed state of island tools moves to `aria-pressed` (today it is the class `isl-btn--on`).
5. `mountTooltips` gets an explicit side. Today it always places a tooltip below and flips it up only when there is no room. The island needs «above» always, e.g. `data-tip-side="above"` on the container. The bench has this as a patch in its copy of `ds/ds-tooltip.js`.
6. For «Зовні»:
   - `ds-island` gets a neutral counter end-cap inside the pill, e.g. `agent.count`;
   - the DS gets a prompt block with «Скопіювати»;
   - the chip gets a read-only variant without ×.

**Kept from v5:**
- **Two ways to select** do not conflict.
  - From the island tools (C, G, the mode menu) you get a **comment in context**: pin, form, batch or team.
  - From the composer's pick button you get a **link to the chat**: the element becomes a chip in the message (name, small thumbnail), with no pin and no form.
  - Both share the commenter's outline. The cursors differ: pin vs arrow. Only one aim is active at a time, and Esc cancels.
- **The permission card** also floats above the island when the panel is closed.

**Defaults taken on the bench's open questions** (the owner may overrule):
- In «Чекає» the pill gets an amber dot, on the pattern of the red «Полотно помітило» dot. It replaces the amber number of the removed counter, and is needed because background asks (A8a) must be visible at a glance.
- There is no Stop on the closed island, as in v5. Stop lives in the composer and the panel, one click away through the pill.
- Flow tools do not fit a narrow window even without send. This is already true in 0.43 and is left out of scope (section 14).

## 8. Stage C — the conversation

- **History.** The head's history button lists the task's chats by date (Today / Yesterday / Earlier) with title, time, preview, open and delete (inline confirm).
  - «Нова розмова» starts a new chat; the old one stays in history.
  - Open reopens the chat: `claude --resume <session id>` for the agent, and the chat's own journal for the UI history. Delete removes the chat's journal and index entry; Claude Code's own transcript is not touched (`cleanupPeriodDays` expires it).
  - Delete is visible on touch.
- **The context ring** comes from `usage` (used / size), with a hover state and tooltip.
  - Its popover has «Стиснути зараз», which runs `/compact`, and the «Стискати автоматично» toggle, which runs `/autocompact auto` or `/autocompact <tokens>` (4a). **To verify in stream-json:** the spike did not check that slash commands work in a stream-json user line, nor which of them `system/init` lists, nor where the context window size for the ring comes from.
  - A divider marks a compaction in the chat.
- **Before / after per turn.** Snapshots of the changed pages before and after the turn use the existing shot pipeline. Pages are found from the files that edit tool calls touched. «Було / Стало» is one card, and the default is «Стало».
- **Ask with options** ships in stage A (A3, `AskUserQuestion` through the permission bridge). Stage C only polishes it.
- **The queue line** «Наступна пачка · N» with ×, polished.

## 9. Stage D — space context

The draft spec waits outside the repo (`refs/deai-space-context-2026-12-07/docs/2026-12-07-space-context-design.md`, with research). It gets committed and planned at this stage, with the owner's two answers applied:
- **Project folders are read-only.** «Тут» gets deny rules `Edit(//<folder>/**)` and `Write(//<folder>/**)` in the process's flag settings (`--settings`; the exact flag is verified when the stage starts). «Зовні» gets them in `permissions.deny` of `.claude/settings.local.json`. Bash is not limited by this, which the spec says plainly.
- **Selected skills mean «work with these»;** the rest stay available.
- Folders go to the `claude` command as `--add-dir` (a flag in `claude --help`), with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` if it is still needed. The context block is appended to the agent-mode system prompt. The head's «Контекст» button is the same in both ways, with a new icon.

## 10. Stage E — other providers

- **Claude Code uses stream-json in stage A (decision 1). ACP is an option for the other providers,** decided per provider when the stage starts. The runner talks to a provider through a transport; each provider is a runtime row and a command. Candidates: Codex through its ACP adapter, Gemini CLI through its own ACP mode. Exact packages and flags are verified when the stage starts; nothing is assumed here.
- **The composer's model menu** gets a provider section on top, then the model, thinking level and fast mode.
- **Switching provider** opens a new chat in the same task. The pending batch, the open page and the space context go with it; the old chat goes to history.
  - Conversations do not transfer between providers. The designer can ask the old chat for a summary and paste it.
- **The default provider** is set in Settings › «Режим агента».
- **Providers differ, and the UI follows what each one offers.**
  - Menus are built from the chat's config options. A provider without a thinking level or fast mode simply has no such section.
  - Permission modes are built from the provider's `mode` option, mapped to the four designer modes where they match. Unmatched modes are shown with the provider's own names.
  - Pin screenshots are sent only to providers that accept image prompts.
  - Errors are normalised per provider into the same kinds (`auth | limit | billing | process | protocol`).
- **One provider hits a limit.** The error card offers «Нова розмова з іншим провайдером» when another provider is ready. The batch moves with it; the stuck chat stays in history.
- **Parallel work mixes providers freely:** Claude Code in one task, Codex in another. The machine limit counts turns, not providers.
- **History shows each chat's provider** (icon and name), and reopening a chat uses its own provider. If that provider's runtime is gone, the chat opens read-only from the canvas's index and says what is missing.
- **Login and runtime are per provider.** One provider being logged out never blocks another.

## 11. Step 0 — live checks before the plan of stage A

**Superseded 11.12.** Step 0 ran on the ACP path on 07.12 (with the owner's «yes»), and every item is answered in 4a. Stage A now uses stream-json, so the checks that count are those of the stream-json spike (4b). The list below stays as history: items about the adapter, `session/*` and ACP config options no longer apply.
- It ran the real adapter with the owner's login. Nothing was written into `~/.claude` settings.
- 18 transcripts of throwaway sessions stay in `~/.claude/projects`.

The checks were:

1. The adapter's `engines.node`, and its footprint without optional dependencies.
2. `claude auth status` output, logged in and logged out.
3. `systemPrompt` append: the exact field shape, and that the text reaches the model.
4. The `deai` MCP stdio server passed in `session/new`: tools listed and callable (`comment_reply` on a temp pin).
5. Prompt capabilities: image blocks (pin screenshots), embedded context.
6. `session/set_config_option` for `model`, `effort`, `mode` mid-session, and the `config_option_update` echo.
7. `session/load` after the adapter process restarts: full replay; and the error when the transcript is gone.
8. ACP delete and list for history; whether `session_info_update` gives a title.
9. How Claude's question tool surfaces (permission vs tool call vs nothing).
10. `usage_update` shape for the ring; `/compact` and any auto-compact command in `available_commands_update`.
11. Whether the space's own hooks (SessionStart, UserPromptSubmit, Stop) fire inside an ACP session started in the task folder, and whether the ACP session id equals Claude Code's session id (the hooks' `session_id`).
12. Cancel during a tool call, and what the transcript keeps.
13. Two adapter processes with turns in two task folders at once: memory and CPU per process, to confirm the limit of 3.
14. Whether `session/set_config_option` is accepted while a turn runs; A8a applies changes after the turn either way.

## 12. Policy: Anthropic's rules for third-party tools (from the 09.11 addendum, still binding)

- **The designer logs in to an unmodified `claude` through Anthropic's own flow.**
  - Deai never offers a Claude login, never stores or forwards tokens, never routes requests through anyone else's subscription, and never sets a custom `CLAUDE_CODE_ENTRYPOINT`.
- **A session always runs on the machine and account of the person who pressed send.**
  - Any future «team mode» where a colleague's run executes on someone else's subscription is not allowed. Shared machines would need an organisation API key under the commercial terms.
- **Limits and billing are shown honestly** (usage from the stream); rate-limit and billing errors are recognised separately.
- **Before giving agent mode to a team,** whoever owns the organisation's Claude account agrees to it.

це інформаційна довідка, не правнича консультація — звертайтесь до ліцензованого юриста

## 13. Separate small task: dark shell surfaces

The right panel uses the DS surface token (`--ds-bg-panel`), while the rest of the shell still uses the older shell colours. That is the mismatch the owner saw, and he wants the darker panel colour everywhere.

The task moves the shell's surfaces to the DS surface tokens. It starts with before/after screenshots of the main screens for the owner, prototype first, and has its own short spec. It does not depend on agent mode.

## 14. Out of scope

- Several accounts per provider (`CLAUDE_CONFIG_DIR`), an API-key mode and team mode.
- A task memory beyond what Claude Code keeps (the 20.10 draft's memory stage), parsing transcripts, and mirroring external sessions.
- Agent mode in Overview, Flow and public previews.
- Installing skills or plugins from Deai.
- The Flow tool row overflowing a narrow window (already so in 0.43).
- ACP for Claude Code, the adapter, a Node.js requirement and an npm install in stage A (dropped 11.12; ACP only for stage E providers).
- The undocumented stdin control messages of `claude` (`control_request` and the like): stop and changes are done with SIGINT and a respawn.

## 15. Answered questions (owner, 07.12)

1. **The default permission mode** → the designer's last choice becomes the default for new chats; existing chats keep their own (decision 7). «Правки» is only the first value on a new machine.
2. **The npm registry on designers' machines** → the owner could not say. **Superseded 11.12:** stage A installs nothing from npm, so no registry is needed. The earlier default, for the record:
   - Install from the public npm registry on the designer's click (A1).
   - Deai's own Overview snapshots already need `npm ci` from the same registry, so a designer whose snapshots work can reach it. The owner's machine reached it in the spike.
   - If the install fails, the runtime card says so in plain words, with «Повторити» and the error under «Деталі».
   - An offline package is built only if a designer actually hits this (YAGNI).
