# Space context: project folders, skills, pipeline, instructions

Date: 22.12.2026. Stage D of agent mode, in three plans. D1 builds the data, the settings section, the context block and the «Зовні» way (the agent in the
designer's own window). D2 builds «Тут» and the chip in the agent panel. D3 builds «Знайти контекст», after D2. The look is version 2 of the context
prototype.

## Goal

A designer says once, for a space: what an agent has to know, which project folders it reads, which skills it works with and which one is the pipeline.
Every new session of an agent in that space starts with it.

## Decisions

| Id | Decision |
|---|---|
| D-1 | Folders, skills and the pipeline are personal and per machine: `<DEAI_HOME>/spaces.json`. Never `space.json`, `CLAUDE.md` or a project folder. The instructions are the designer's part of the space's `AGENTS.md`: one field, not two. The Deai block of that file is never touched |
| D-2 | Deai never writes into a project folder or into the designer's user-level Claude files |
| D-3 | At most 10 folders, 20 skills, 5000 characters of block. The instructions have no limit of their own (they are a file; above 64 KB they are shown read only). Every cut is named to the agent («+N more») and to the designer |
| D-4 | Names, paths and descriptions read from disk are data: cleaned, one line each, never able to look like a line of the block |
| D-5 | A token estimate (≈), `AGENTS.md` included, stands in the head of the section; warning colour from 20000 |
| D-6 | A folder that is gone is not passed, is shown as missing and comes back by itself |
| D-7 | The chip of the agent panel is D2. An empty context has no chip |
| D-8 | Hooks and skills switches of the agent mode stay as they are. The context says what to work with; the other skills stay available |
| D-9 | The pipeline is a badge on one of the chosen skills, not a section of its own. Project folders are read only for the agent: the rule covers the edit tools, not shell commands, and the interface does not promise more |
| D-10 | «Знайти контекст» is part of the stage (plan D3): folders the designer worked in with Claude Code, offered as a checklist, nothing added until confirmed. Local, read only, only on the press; of the history only folder paths and dates are read, never a conversation |

## Data

`context` of a space in the registry: `{rev, folders: [absolute real paths], skills: [{name, from}], pipeline: {name, from} | null}`.
`from` is `user`, `plugin:<name>` or one of `folders`. The pipeline is one of `skills`. `contextWritten` records which entries of
`.claude/settings.local.json` are ours. A space without a folder has no context.

Refused folders: not absolute, missing, not a folder, unreadable, not answering within the time limit, the home folder or above, hidden or system folders,
the space or a task folder or inside one, around the space or a task folder, a name with glob characters or control characters, a repeat under another name.

## Instructions: the designer's part of `AGENTS.md`

The field shows all text outside the Deai block. Without an edit not one byte of the file changes. The first edit of a file with text on both sides of the
block gathers it under the block, in order; text that is only above stays above. No file: it is created with the designer's text only, without a block,
which belongs to «Підключити». An emptied field leaves an empty part and never deletes the file. Line ends and a byte order mark are kept.

The atomic write, the check that the file did not change between reading and replacing, and the refusals are those of the `AGENTS.md` code: a link, not a
regular file, no permission, a block of a newer version; also text that is not UTF-8 or over 64 KB. These are shown read only, with the path of the file.
A save carries the hash of the designer's part it was loaded from. A difference gives «AGENTS.md змінено поза Deai» with «Взяти з файла» and «Залишити
моє»: a `git pull`, an editor, a second window, the section «AGENTS.md». An updated Deai block is not a difference. Nothing typed is lost in any case.

The instructions are in a file the space shares through git, by decision: they are not private. Folders and skills are.

## What Deai writes

| Where | What | When |
|---|---|---|
| `<DEAI_HOME>/spaces.json` | `context`, `contextWritten` | a change of folders, skills or the pipeline |
| `<space>/AGENTS.md` | the designer's part; the block is byte for byte | an edit of the field |
| answer of the start hook (no file) | the block, before the live guide | every session start of a connected client |
| `GET /api/agent-guide` and the MCP `guide` tool (no file) | the block, before the guide | on request |
| `<space>/.claude/settings.local.json` | `permissions.additionalDirectories` and `permissions.deny` (`Edit(//<folder>/**)`), our entries only | Claude Code connected; also when something of ours must be taken back |

A file shared through git, a file of another repository and a file that is not valid JSON are left as they are, and the designer is told. Entries the designer
wrote stay byte for byte; adding and then removing ours gives the file back as it was. «Відключити» removes ours.

## The block

English, like the state lines. Fixed lines of ours; every foreign value in JSON quotes inside one of them, so nothing read from disk can become a line.
Order: header, pipeline, skills (with the path of each `SKILL.md`), folders (with «read its `CLAUDE.md`»), order of precedence (Deai mechanics, then the
designer's instructions in `AGENTS.md`, then a project's `CLAUDE.md`). The instructions are not in the block: every agent reads `AGENTS.md` by itself or
through the pointer that «Підключити» writes. The canvas's own agent gets nothing from the hook: D2 gives it the block at process start. No folders and
no skills: every answer is byte for byte what it was.

## Settings section «Контекст»

Instructions, folders, skills. Beside «Інструкції» stands the state of saving («Зберігаю…», «Збережено», «Не збереглося» with «Повторити») and the
button «AGENTS.md» that opens that section. A folder row carries its weight in tokens; the pipeline is a badge on a skill row, «Зробити пайплайном» is
reachable by pointer, keyboard and touch. «Додати скіл» is the DS menu with a search field: groups «Мої», «Плагіни» and one per folder, a check mark, a
one line description; the field keeps the focus, arrows move, Enter switches, Esc returns to the button. Every change is saved at once, the instructions
after a pause and on leaving the field; unsaved text survives a reload. A missing folder or skill marks the section in the navigation. With nothing added
the section offers «Додати теку» and «Додати скіл»; D3 adds «Знайти контекст» there and in the head. The command of «Запуск агента» gets `--add-dir`
for each available folder, with `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1`.

## API

- `GET /api/space-context?space=` — stored folders, skills and pipeline, what was found on disk, token estimate, cuts, state of the settings file, limits.
- `POST /api/space-context {space, op, …}` — one change: `folder-add`, `folder-remove`, `folder-move`, `skill-add`, `skill-remove`, `pipeline`. Refusals
  are codes.
- `GET /api/space-instructions?space=` — the designer's part of `AGENTS.md`, its hash, whether it may be written and why not, the path.
- `POST /api/space-instructions {space, text, base}` — write it. Codes: `changed`, `marker`, `too-big`, `newer`, `unreadable`, `unwritable`, `not-utf8`.
- `GET /api/space-skills?space=` — what can be added, grouped by source.

Absolute paths appear only in these answers to our own page. Folder and skill paths are not in a publication, in a shared file of the space, in team
comments or in a log.

## Out of scope

Context of one task; a team context beyond what `AGENTS.md` already shares; «Тут» and the chip (D2); «Знайти контекст» (D3); installing skills or plugins.

## Not measured

Whether `CLAUDE.md` of an added folder is loaded with the variable above, and how Claude Code matches the deny rule, is to be checked once with the real
client before the release.
