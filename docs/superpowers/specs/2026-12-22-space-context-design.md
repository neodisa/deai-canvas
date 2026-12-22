# Space context: project folders, skills, pipeline, instructions

Date: 22.12.2026. Stage D of agent mode. Plan D1 builds the data, the settings section, the context block and the «Зовні» way (the agent in the designer's
own window). Plan D2 builds «Тут» and the chip in the agent panel.

## Goal

A designer says once, for a space: these are my project folders, work with these skills, this is my pipeline, these are my instructions. Every new session
of an agent in that space starts with it.

## Decisions

| Id | Decision |
|---|---|
| D-1 | The context is personal and per machine: it lives in `<DEAI_HOME>/spaces.json`. Never in `space.json`, `AGENTS.md`, `CLAUDE.md` or a project folder |
| D-2 | Deai never writes into a project folder or into the designer's user-level Claude files |
| D-3 | At most 10 folders, 20 skills, 4000 characters of instructions, 5000 characters of block. Every cut is named to the agent («+N more») and to the designer |
| D-4 | Names, paths and descriptions read from disk are data: cleaned, one line each, never able to look like a line of the block |
| D-5 | A token estimate (≈) stands in the head of the section; warning colour from 20000 |
| D-6 | A folder that is gone is not passed, is shown as missing and comes back by itself |
| D-7 | The chip of the agent panel is D2. An empty context has no chip |
| D-8 | Hooks and skills switches of the agent mode stay as they are. The context says what to work with; the other skills stay available |
| D-9 | Project folders are read only for the agent. The rule covers the edit tools, not shell commands, and the interface does not promise more |

## Data

`context` of a space in the registry: `{rev, folders: [absolute real paths], skills: [{name, from}], pipeline: {name, from} | null, notes}`.
`from` is `user`, `plugin:<name>` or one of `folders`. The pipeline is one of `skills`. `contextWritten` records which entries of
`.claude/settings.local.json` are ours. A space without a folder has no context.

Refused folders: not absolute, missing, not a folder, unreadable, not answering within the time limit, the home folder or above, hidden or system folders,
the space or a task folder or inside one, around the space or a task folder, a name with glob characters or control characters, a repeat under another name.

## What Deai writes

| Where | What | When |
|---|---|---|
| `<DEAI_HOME>/spaces.json` | `context`, `contextWritten` | a change in Settings |
| answer of the start hook (no file) | the block, before the live guide | every session start of a connected client |
| `GET /api/agent-guide` and the MCP `guide` tool (no file) | the block, before the guide | on request |
| `<space>/.claude/settings.local.json` | `permissions.additionalDirectories` and `permissions.deny` (`Edit(//<folder>/**)`), our entries only | Claude Code connected; also when something of ours must be taken back |

A file shared through git, a file of another repository and a file that is not valid JSON are left as they are, and the designer is told. Entries the designer
wrote stay byte for byte; adding and then removing ours gives the file back as it was. «Відключити» removes ours.

## The block

English, like the state lines. Fixed lines of ours; every foreign value in JSON quotes inside one of them; every line of the designer's instructions starts
with `>`, so no closing mark exists to forge. Order: header, pipeline, skills (with the path of each `SKILL.md`), folders (with «read its `CLAUDE.md`»),
order of precedence (Deai mechanics, then the designer's instructions, then a project's `CLAUDE.md`), instructions. The canvas's own agent gets nothing from
the hook: D2 gives it the block at process start. No context: every answer is byte for byte what it was.

## Settings section «Контекст»

Instructions first, then folders, then skills; the pipeline is a badge on one skill row. Every change is saved at once, the instructions after a pause and on
leaving the field; unsaved text survives a reload; a save from another window is never overwritten silently. A missing folder or skill marks the section in
the navigation. The command of «Запуск агента» gets `--add-dir` for each available folder, with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1`.

## API

- `GET /api/space-context?space=` — stored context, what was found on disk, token estimate, cuts, state of the settings file, limits.
- `POST /api/space-context {space, op, …}` — one change: `folder-add`, `folder-remove`, `folder-move`, `skill-add`, `skill-remove`, `pipeline`, `notes`
  (with `base`, the text the writer saw). Refusals are codes; `notes-conflict` carries the stored text.
- `GET /api/space-skills?space=` — what can be added, grouped by source.

Absolute paths appear only in these answers to our own page. They are not in a publication, in a shared file of the space, in team comments or in a log.

## Out of scope

Context of one task; a context shared with a team; «Тут» and the chip (D2); finding folders automatically; installing skills or plugins.

## Not measured

Whether `CLAUDE.md` of an added folder is loaded with the variable above, and how Claude Code matches the deny rule, is to be checked once with the real
client before the release.
