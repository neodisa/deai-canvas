# Flow map
Flow map of an iteration: flows, screens and arrows in `flow.json`, and how to describe, mark and check them.

The flow map shows how an iteration works as a set of flows: screens as boxes, transitions as arrows that start at the
element the user clicks. It lives in `iterations/<itN>/flow.json`; no file means no flow described yet. Every call acts on
one task: send the header `X-Canvas-Task: <task-id>` (or the `/t/<task-id>` prefix); without it, on the current task.
The designer reads the flow on the canvas and comments on the mockup in words; you write the file.

## The model

Task, then iterations, then flows (folders, any depth), then pages. A flow is a canvas of steps: a screen (a page,
maybe in a state), a decision, a nested flow, exactly one Start and at least one Finish. Start and Finish are nodes. There is
no "key" flow, no trigger and no goal field. A page may stand in many flows and in different states.

## The method

Go in this order: tasks, flows, main path, decisions, edge-case states, anatomy, check.

1. List what the user is trying to do: one flow per task.
2. Draw the main path from Start to Finish first (`path` lists its node ids; without it the shortest path over `go` and
   `branch` edges is used).
3. Add decisions (a `decision` node with exactly two `branch` edges, labelled with the answers).
4. Add edge-case states under their screens (empty, error, modal, menu).
5. Mark the elements the arrows start from (below), fill `pages.<id>.data` with what each page shows.
6. Re-shoot (topic `shots`) so the marks reach the geometry, then run the check and fix what it says.

## Screen anatomy

Under each frame the canvas builds five layers from the edges, the marks in the page and `pages.<id>.data`:

| Layer | What is there | Where it comes from |
|---|---|---|
| Data | chips with data names | `pages.<id>.data`: a list of strings |
| Fields | what the user types or picks | elements with `data-flow-role="input"` |
| Transitions | element, then target | edges leaving the screen except `back`; marked `go` elements with no edge ("leads nowhere"); `when` edges with no element |
| In place | actions that do not navigate (sort, filter, expand) | elements with `data-flow-role="inplace"` |
| Exit | back, close, Esc | `back` edges, elements with `data-flow-role="exit"` |

Hiding a layer in the "Show" menu changes the view only; it is never written to the file.

## Marking elements

In the page put `data-flow-el="<name>"` on the element an arrow starts from, and optionally
`data-flow-role="go|exit|input|inplace"`. Without a role it comes from the edge (`back` gives `exit`, anything else `go`); a
marked element with no edge counts as `go`.

- The name is unique within a page; with a duplicate the first VISIBLE element wins (a hidden mobile copy that comes first
  does not hide the visible one). Kebab-case `[a-z0-9-]` is advised, not checked.
- The element must be in the static HTML of the shot and visible with a non-zero size in the default-width frame. A hidden
  or zero-size element is kept with `"r": null`; the arrow then starts at the frame edge.
- Limits per page: 500 marked elements (the first win), a name longer than 128 characters is ignored (not cut, since an
  edge `el` must match it exactly), `role` is cut to 32 characters.
- A `<button>` with `data-flow-el` gives an arrow in the flow but leads nowhere inside the frame. For a click in the frame to
  open a screen the shot needs `<a href="../<id>/index.html">` (a relative path inside the iteration).
- **Where an edge `el` is looked up:** on the page of the node or state the edge LEAVES FROM (the buttons of a modal are
  marked in the shot of the modal, not of its parent).
- Events without an element (timer, network, an external action): an edge `kind: "when"` with a `when` text ("if ...").
  Do not use a `go` without `el` for them: the check would take it for a missing element. A step that only prepares the
  scene for a demo and is not a user transition is not an edge at all.
- Optional edge field `gesture`: `"context"` is a right click (the canvas shows "Right-click" before the label); absent is a
  plain click or tap. An unknown value is kept as a string and shown as text.

## States: one form only

A state that belongs to a screen (menu, modal, empty, error) goes under the screen: `"states": [{"id": "taken", "page":
"signup-taken"}]` (or `{"id", "state": {…}}`, exactly one of the two), and edges use `"to": "n-signup#taken"` /
`"from": "n-signup#taken"`. A state that is a step of the flow itself is a separate node `{"page": "<state id>"}`. Never both
forms for one page in one flow: the check says `dup-frame`. Targets are any openable page or state of `pages.json`, not a folder.

## The file

    {"version": 3,
     "pages": {"home": {"data": ["balance", "transactions[]"]}},
     "flows": [{"id": "first-run", "title": "First run",
       "nodes": [{"id": "start", "kind": "start"},
                 {"id": "n-welcome", "page": "welcome", "label": "Welcome", "pos": {"col": 1, "row": 0}},
                 {"id": "n-signup", "page": "signup", "states": [{"id": "taken", "page": "signup-taken"}]},
                 {"id": "d-email", "kind": "decision", "label": "Email already used?"},
                 {"id": "n-home", "page": "home", "state": {"state": "empty"}},
                 {"id": "end", "kind": "end"}],
       "edges": [{"from": "start", "to": "n-welcome"},
                 {"from": "n-welcome", "el": "create", "to": "n-signup", "label": "Create account"},
                 {"from": "n-signup", "el": "continue", "to": "d-email"},
                 {"from": "d-email", "to": "n-signup#taken", "kind": "branch", "label": "Yes"},
                 {"from": "d-email", "to": "n-home", "kind": "branch", "label": "No"},
                 {"from": "n-signup#taken", "el": "back", "to": "n-signup", "kind": "back"},
                 {"from": "n-home", "to": "end"}],
       "path": ["start", "n-welcome", "n-signup", "d-email", "n-home", "end"]}]}

- `version` is `3`. Flow `id` and node `id` (unique within the flow) are required; ids starting with `__` are reserved.
  A flow may have `title`, `parent` (the id of another flow: nesting) and `path`.
- Node kinds: `screen` (default; `page`, optional `state` as URL parameters, `label`, `states`, `pos` `{col, row}` with
  integers from 0), `start` (exactly one), `end` (at least one), `decision` (`label`), `sub` (`flow`: the id of the flow it
  opens). The URL parameter names `it`, `page`, `bare`, `ch`, `v`, `host` are reserved.
- Edge kinds: `go` (default: a click; `el`, optional `gesture`), `when` (`when` text), `branch` (only from a `decision`;
  `label` is the answer), `back`. Optional: `label`, `route` (`elbow`, `curve`, `straight`). An edge from a node or state to
  itself is dropped with a problem (`n#st` to `n` is fine). Loops are allowed.
- Every problem the canvas finds in the file (a missing page, a duplicate id, an unknown kind) is kept and the rest is read.
  The problems come back in `report.problems` of `POST /api/shoot`, and `bin/shoot.mjs` prints them as `FLOW.JSON:` lines.
  Pages in no flow are shown as "not in a flow".
- **From version 1.** A file without `version` is read as v1: a lane without an `id` gets an invented one, and the `pos` the
  owner set stays. Your first write is already `"version": 3`.
- **Needs Deai 0.41 or later.** Older canvases (0.40 and below) do not know `version` and show a v3 file as a heap of
  problems. Do not put a v3 file into a shared space before the team has updated.

## Read and save

    GET http://127.0.0.1:8765/api/flow?it=itN

`{"flow": {…}, "rev": "<revision>"}`; `{"flow": null, "rev": ""}` when there is no file; `{"flow": null, "rev": "…", "error":
"…"}` when the file cannot be read or is not an object (the `rev` is of the broken bytes, so you can overwrite it). A bad
`it` is `400`.

    POST http://127.0.0.1:8765/api/flow-save {"it": "itN", "flow": {"version": 3, "flows": [ … ]}, "rev": "<revision>"}

Replaces the whole file with the object `flow` and answers `{"ok": true, "rev": "<new revision>"}`.

- `400` when `flow` is not an object; `400` with `"code": "bad-flow"` when `flow.flows` is not a list (v1 and v3 alike; checked
  before `rev`, nothing is written); `400` with `"code": "missing-rev"` when `rev` is absent or not a string.
- `409` with `"code": "stale"` and the current `rev`: the file changed since you read it; read it again, merge, repeat.
- `409` with `"code": "downgrade"`: the file on disk has a newer version than the body (a v3 file and a body without
  `"version": 3`); send `"version": 3`.
- `{"ok": false, "error": "…"}` (status 200) when the file could not be written; it is not changed.
- `history` (optional string, canvas only): the text of the owner's edit for the iteration history. After a successful write the canvas commits `flow.json` with it and the answer carries `"history": {"sha"}` (`null` when nothing was committed). Do not send it; pin your own write with `POST /api/autosync {}` (topic `iterations`).
- The canvas puts the previous content into `flow.json.bak` on every write. It is one generation only: the next write replaces it.

**Regenerating.** Write ONLY through `POST /api/flow-save`, with `rev`. Never write the file directly: the designer may have
set `pos` and a direct write skips the revision and every guard. When you generate again keep `pos` and everything the owner
set: read the current file, merge your nodes and edges by id, do not replace the file whole (you append, you do not rewrite).

### Edits journal (API)

The owner's edits to the flow are recorded in `<iteration>/flow-edits.json` (personal: never copied, published or committed).

    GET http://127.0.0.1:8765/api/flow-edits?it=itN

`{"edits": [ … ], "rev": "<revision>"}`; `{"edits": [], "rev": ""}` when there is no file; `{"edits": null, "rev": "…", "error": "…"}`
when the file cannot be read. Read-only for you.

    POST http://127.0.0.1:8765/api/flow-edits {"it": "itN", "edits": [ … ], "rev": "<revision>"}

The canvas writes the journal with this; agents only read it (`409` `stale` / `unreadable` / `downgrade`, `400` for a record the owner may not write).
The body is capped at 8 MiB (`413` `body-too-large`, answered before the body is read).

    POST http://127.0.0.1:8765/api/flow-edits {"it": "itN", "reset": true, "rev": "<revision of the broken file>"}

Owner/canvas only, not for agents: the way out of an unreadable journal (`409` `unreadable` otherwise has none). If the file is
broken and `rev` is its current revision, the file is moved (never deleted) to `.flow-edits.broken-<UTC yyyymmddThhmmssZ>` in the
iteration folder (a numeric suffix is added on a name clash, nothing is overwritten; the copy is as personal as the journal) and the
answer is `{"ok": true, "edits": [], "rev": ""}`. Refused with `409`: `not-broken` (the journal reads fine, or there is no file),
`stale` (carries the current `rev`), `unreadable` (an I/O error: the content is unknown). Do not call it: repair the file by hand
or from `flow-edits.json.bak`, or leave it to the canvas.

    POST http://127.0.0.1:8765/api/flow-edit-reply {"it": "itN", "id": "fe_…", "status": "working|done", "text": "…"}

Your channel: set the status of one edit and/or add a reply to its thread (`done` needs a `text`). No `rev`; answers
`{"ok": true, "edit": {…}, "rev": "…"}`. The full edits section follows with the agent docs for edits.

## Check

    node <deai>/bin/flow-check.mjs --it itN [--url http://127.0.0.1:8765] [--task <task-id>] [--json]

The same checks the canvas draws, against the running canvas. `--task` sends `X-Canvas-Task`. Every problem is a line:
`FLOW.JSON: <reading problem>` or `CHECK <code> <flow>: <text>` (the flow is `-` for a page outside any flow); `--json` prints
`{"problems": [...], "checks": [...]}` instead. Exit code: `0` clean, `1` problems or checks found, `2` the canvas does not
answer (or `--it` is missing). No `flow.json` means nothing to check: silent, exit `0`. A flow with no nodes reports nothing.
Elements are judged by the geometry of the default-width frame only, and only when that frame has geometry.
The owner's drafts (`draft: true` on a flow, node or state) are not judged: a draft flow skips `no-start`, `many-start`, `no-end`, `start-alone`, `unreachable`, `dead-end` and `decision-branches`; a draft node or state skips `unreachable`, `dead-end`, `decision-branches` and `start-alone`.

| Code | Meaning | What to do |
|---|---|---|
| `no-start` | the flow has no Start node | add one `start` node |
| `many-start` | more than one Start | keep one |
| `no-end` | no Finish | add an `end` node |
| `start-alone` | Start has no outgoing edge | connect it to the first screen |
| `unreachable` | no path from the first Start to this screen or state | add the missing edge or remove the node |
| `dead-end` | a screen with no way out that is not a Finish, sub-flow or decision (states are never dead ends) | add an edge, or end it with a Finish |
| `decision-branches` | a decision without exactly two `branch` edges (a decision with no exits reports only this) | give it two labelled branches |
| `el-nowhere` | a marked `go` element that no edge leaves from | add the edge with that `el`, or give the element another role |
| `el-missing` | an edge `el` that is not on the page the edge leaves from | mark the element in that page and re-shoot, or fix the name |
| `dup-frame` | the same frame in two forms in one flow | keep one form (see "States: one form only") |
| `page-outside` | a page that is in no flow | put it into a flow |
| `anat-draft` | an anatomy item the owner added (`pages.<id>.anat`, `draft: true`, not `removing`) that is not built yet | build it, then drop its `draft` |

## Screenshots

The nodes and states are shot with the topic `shots`; a node with a `state` gets its own frame. The marks reach the geometry
only after a re-shoot. A shoot run ends with `FLOW CHECK: <n> — node bin/flow-check.mjs --it itN` when there is
something to check; it never changes the exit code of the run.
