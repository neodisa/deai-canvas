# Agent Mode, Stage A3: The «Тут» Panel (UI) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the «Агент» panel its «Тут» way: the pin batch as chips with ×, a docked composer on the DS reply field, the chat with «Працює…», «Деталі», permission and question cards, per-pin results with «Повторити», crash and silence cards, the status segment «Чат · Відкриті · В роботі · Готові» next to the ways tabs in the head, and the runtime card — all driven by the A1/A2 back end, fully tested against the fake `claude` of A1 (stream-json).

**Architecture:** Pure modules first (`agent-chat-model`, `agent-render`, `agent-answers`, `agent-views`), then the token'd client with bounded stream recovery, then a controller per task (`agent-mode`) that owns the stream, the batch and every route, then thin glue in `app.js` behind a persistent two-child mount (`.ag-cards` for today's cards, `.agc-host` for chat and composer). Nothing of the 0.43 panel is removed: «Зовні» is today's panel unchanged.

**Tech Stack:** Browser ES modules without a build step; node `--test` for units; Playwright (Chromium) for the live suite against the fake `claude` of A1 (`tests/fixtures/claude/`, reached through the seam `DEAI_AGENT_CLAUDE_CMD`); the existing DS builders (`buttonHTML`, `menuHTML`/`attachMenu`, `segmentHTML`/`attachSegment`, `chipHTML`, `bubbleHTML`, `replyFieldHTML`/`attachReplyField`, toast, tooltip) — no new component.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, sections A4 (batches), A5 (events), A6 (API), A7 (UI), A8, A8a, A9; the implemented A1 and A2 (this plan is implemented on `feat/agent-mode` AFTER the A2 gate, Task 9, so their code is in the tree; Task 0 checks that by facts, not by hashes) — the wire is whatever their code and tests say, and where the spec and A2 disagree on the wire A2 wins while the spec wins on UX (their code is already in the tree when this plan starts); the review findings F1–F25 of round 1 and the controller's decisions (every item of the spec's UI list is done in stage A; the split is A3 = panel, A4 = settings, background ask, update-busy, full live suite, release). The visual reference for cards, turn line, queue line, result list and status segment is the approved v5 prototype (the controller has it; it is never copied into the repo).

---

## Shared rules (all stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard and route gets a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation.
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch the token, the stream, the send path or the controller lifecycle. After the commit of such a task a second agent reviews that task's diff alone, and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, `~/.claude` settings, `~/deai-*`, `~/Liga` or `~/.gitconfig`. Live tests use `startServer(…, { spaces })` (temporary `HOME` and `DEAI_HOME`; the seam `DEAI_AGENT_CLAUDE_CMD` is honoured only when `isolation.isolated()` holds, and `DC_TASKS_FILE`/`DC_NO_OVERVIEW` of `startServer` make it hold; the seam `DEAI_AGENT_RUNTIME_FAKE` drives the runtime states `ready`, `no-claude`, `not-logged-in`, `error` under the same lock), no network, no real `claude`. Run Python with `python3 -B` (a stale `.pyc` hides a mutation). A2 Task 6 makes the canvas server turn SIGTERM and SIGHUP into a normal exit (children are stopped by `atexit`), and the fake `claude` also exits (code 96) when its parent changes; live tests still assert by parent pid that no `fake_claude.py` child of the canvas pid remains after the server is stopped. Stop processes by PID, never with `pkill` by pattern.
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. Every UI string goes through `t()` with uk/en keys (`agm…`). No captions or placeholders the owner did not ask for (`aria-label` only), no raw error codes or tool names in the UI.
7. **DS only.** Markup is built from the existing DS builders and tokens. CSS has no hex colour, no pixel size other than 1px/2px, no literal duration, no `box-shadow`, no `z-index` (the CSS guard of Task 7 enforces it). Class prefix `agc-` (the old `.agm*` classes belong to the AGENTS.md viewer).

## File map (plan A3)

| File | Responsibility |
|---|---|
| `app/agent-chat-model.js` | Pure chat state: events → rows (text, thoughts, tools, permission and ask cards, turn ends, silence), `reset`/`history reload`, `gone`, activity line, results, queue keys, send rule, background asks |
| `app/agent-client.js` | Token'd client (`X-Deai-UI`; the first `403 ui-token` calls `onStale` once and throws, no second request), task and machine routes, SSE with the token in the query, bounded reconnect that probes the token first (a stale token emits `{type:'stale'}`, no retries), parking of the stream while the tab is hidden; exports `EVENT_TYPES` |
| `app/agent-render.js` | Minimal safe rendering of agent text (escape, inline code, code blocks, links as text) |
| `app/agent-answers.js` | Pure `readAnswers(card)`: the `answers` object of the `answer` route (free text goes to `<key>_custom`) |
| `app/agent-views.js` | Pure markup: ways tabs, status segment, runtime card (claude and login state only), config menus (model table kept in Deai, modes from `agent_policy`), chips, composer, queue row, permission/ask cards, «Працює…», «Деталі», results, silence and crash cards, chat |
| `app/agent-mode.js` | Controller per task: stream, batch, reconcile of new pins, every route, runtime recheck, external-agent poll, repaint parts |
| `app/agent-mode.css` | `.agc-*` styles from DS tokens only |
| `app/flow-edits-view.js`, `app/agent-sources.js` | Panel slots (`lead`, `statusHTML`, `tab`), tab filters and counts; `inBatch` pins are not «waiting» |
| `app/shell-bar.js` | `barFocusSelector`: the key of the focused bar control (Task 12 Step 1b, a pre-existing bug found by the gates) |
| `app/serve.py`, `app/sw.js` | The shell token also for navigations fetched by the service worker; the worker does not intercept frame navigations (`iframe`, `frame`, `object`, `embed`) |
| `app/app.js`, `app/index.html`, `app/i18n.js` | Persistent mount, controller lifecycle and gating, delegated events, strings |
| tests | `agent-chat-model`, `agent-client`, `agent-render`, `agent-answers`, `agent-views`, `agent-mode-css`, `agent-mode` unit tests; appended cases in `flow-edits-view`, `agent-sources` and `shell-bar`; `test_agent_shell_sw.py`; a case in `pwa` (the worker skips frame navigations); live `_agent-kit.mjs`, `agent-mode.test.mjs`, `agent-shell.test.mjs` |

Live port band of this plan: `40000`–`40999`, one `*_PORT_BASE` constant per test (`startServer` takes `portBase + hrtime % 100`, so every base owns a hundred ports; `tests/live-ports.test.mjs` sees the constants because each is a separate `const … PORT_BASE = …;` line in a test file).

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed in this task.

- [ ] **Step 1: Branch, tree and the A1/A2 code**

```bash
git rev-parse --abbrev-ref HEAD
git status --short | head
git log --oneline -1
ls app/agent_hub.py app/agent_routes.py app/agent_events.py app/agent_batch.py app/agent_host.py app/agent_runtime.py app/agent_runner.py app/agent_policy.py tests/fixtures/claude/fake_claude.py tests/fixtures/claude/scenarios.py
grep -c "Sec-Fetch-Dest" app/serve.py
```

Baseline of this plan: HEAD contains A1 and A2 Tasks 1–9 (the A2 gate). No commit hash is pinned; check the facts below, and if one is missing stop (A2 is not implemented yet):

```bash
ls app/agent_host.py tests/test_agent_http.py
grep -n "_IDLE_UPDATE\|update-when-idle\|update-stop" app/serve.py | head
grep -n "'type': 'config'" app/agent_*.py | head -3
grep -n "task-moved" app/agent_*.py | head -3
```

Expected: both files exist; `serve.py` has `_IDLE_UPDATE` and the routes `update-when-idle` and `update-stop`; the `config` event carries `sessionId`, `model`, `mode`, `effort`, `held`, `pending`; the `closed` reasons include `task-moved`. Then expected: `feat/agent-mode`; an empty status for the paths of this plan; all files listed; the last count is `2` on the A1+A2 tree (the docstring of `_app_shell` and its condition; A2 adds no further use; measured on the applied tree). Task 1 adds one comment line that names the header, so the count is `3` after Task 1.

- [ ] **Step 2: Baseline is green**

```bash
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
python3 -B -m unittest discover -s tests -p "test_agent_*.py" 2>&1 | tail -3
```

Expected: `# fail 0`; the Python run ends with `OK`. If either is red, stop: this plan builds on a green A2. The gate recipe is the per-group one-command recipe of A2 Task 0 (group the suites as that task does and run each group as one command, with `python3 -B`, a throwaway `HOME` and a throwaway `DEAI_HOME`).

- [ ] **Step 3: The DS builders this plan uses exist**

```bash
grep -n "^export function \(replyFieldHTML\|attachReplyField\|growReply\)\|^export const replyKey\|^export function replyKey" app/ds-reply.js
grep -n "^export function \(chipHTML\|bubbleHTML\|segmentHTML\|attachSegment\|menuHTML\|attachMenu\|buttonHTML\)" app/ds-*.js
grep -n "import { attachReplyField, growReply, replyFieldHTML }" app/app.js
```

Expected: one hit per name (`replyKey` may be a `const` or a function) and exactly one `import { attachReplyField, growReply, replyFieldHTML }` line in `app.js` (the `comment-pins-wiring` guard pins that exact line, so this plan adds `replyKey` on a separate import line).

- [ ] **Step 4: Live harness facts**

```bash
grep -n "spaces" tests/live/fixture.mjs | head -5
grep -rln "PORT_BASE = 40[0-9][0-9][0-9]" tests/live | grep -v "tests/live/agent-mode.test.mjs\|tests/live/agent-shell.test.mjs"
node -e "const {chromium}=require('playwright');chromium.launch().then(b=>b.close()).then(()=>console.log('chromium ok'))" 
python3 -B -c "import sys; sys.path.insert(0, 'tests/fixtures/claude'); import scenarios; print([n for n in ('turn_text', 'perm_two_writes', 'ask', 'long_perm') if n in scenarios.SCENARIOS])"
grep -n "'type': 'user', 'text': turn\['text'\]" app/agent_hub.py
```

Expected: `startServer` documents the `spaces` option; the `PORT_BASE` grep prints NOTHING (no other live file uses the 40000–40999 band; this plan's own two files are excluded, and A3 itself makes a raw count non-zero); `chromium ok`; the four scenario names this plan's live tests use are all printed; the last grep finds ONE line (carry-over 11: the journal's `user` event carries the designer's own text, `turn['text']`, with the pins as a separate field — the English batch preamble lives only in the prompt, so replayed user rows need no special rendering, and Task 3 pins that). If Chromium is missing, run the unit steps only and report that the live steps were not run.

- [ ] **Step 5: Anchors this plan edits** (line numbers measured on the A1+A2 tree; each find block of Tasks 1, 2, 6, 7, 8, 10, 11 (Step 0) and 12 (Step 1b) must match exactly once, and Task 10's blocks are what the stage-A4 plan builds on)

| Edit | File | Line | What is there |
|---|---|---|---|
| 1 | `app/serve.py` | 7315 | `_app_shell`: `if self.headers.get('Sec-Fetch-Dest') == 'document':` |
| 2, 3 | `app/i18n.js` | 1953, 3753 | the uk and en `agTitle` keys (the `agm*` blocks go before them) |
| 29, 30 | `app/ds-segment.js` | 7, 19 | the `icons.js` import and the item label line (badge slot) |
| 4, 5 | `app/index.html` | 30, 11 | `<aside id="agent-panel" …>` and the `styles.css` link |
| 6 | `tests/flow-edits-view.test.mjs` | 12 | the import list of the test |
| 9, 10 | `app/agent-sources.js` | 26, 38 | `itemOf(c, source, { t, lookup, me })` and the item object |
| 11–17 | `app/flow-edits-view.js` | 188, 226, 311, 317, 320, 334, 338 | counts, `clean` rule, `panelHTML` head, top, scope, `done` fold, body |
| 18, 19 | `app/app.js` | 42, 45 | `flow-edits-view` import list, `agent-mark` import |
| 20 | `app/app.js` | 195 | `const agentUi = newUiState();` |
| 21 | `app/app.js` | 3298 | `function agentResetState()` (called from `resetPerTaskState`, about 1947) |
| 22, 23 | `app/app.js` | 3312, 3314 | the memo key `k`, `commentItems(cmtSnap, …)` |
| 24 | `app/app.js` | 3342 | `function paintAgent(force = false)` |
| 25, 26 | `app/app.js` | 3414, 3538 | `disposeAgentPanel(agentEl)`, `bindAgentPanel(agentEl, …)` |
| 27 | `app/app.js` | 2665 | `function cmtNewsUpdate()` |
| 28 | `app/app.js` | 9184 | `function paintClaude(force = false)` |
| 31 | `app/app.js` | 3397 | `openAgent`: `agentOpen = true;` |
| 32 | `app/app.js` | 3428 | `agentScope`: `if (agentOpen) {…}` |
| 33–38 | `tests/live/fixture.mjs` | 12, 17, 157, 184, 199, 207 | the `node:os` import, the `ROOT` line, `startServer`: `cfgDir` line, the `DEAI_NO_UPDATE_CHECK` line, the end of the `iso` conditional, the `res.ok` return (Task 11 Step 0) |
| 1a, 1b, 1c | `tests/pwa.test.mjs`, `app/serve.py`, `app/sw.js` | 296, 7343, 50 | the «відповідь сервера 500» test (the frame test goes before it), the `_app_shell` docstring, the navigation check of the `fetch` handler |
| 30a | `tests/ds-segment.test.mjs` | 30 | the end of the last test of the file |
| 32a, 32b | `app/app.js` | 3534, 5973 | `onAgentEvent`: the `fe-search` / `fe-unscope` line; the task-delete path: `showNoTask(); noTask = true` |
| 39 | `tests/shell-bar.test.mjs` | 5 | the `shell-bar.js` import |
| 40–42 | `tests/live/iterations-list.test.mjs` | 293, 295, 319 | the dot test: `const want1`, the wait after the click, `openList(page)` before the it2 assertion |
| 43 | `app/shell-bar.js` | 117 | the end of `spaceChip` (the pure key goes after it) |
| 44–46 | `app/app.js` | 40, 1622, 1641 | the `shell-bar.js` import, `paintBar`: `const a0 = …`, the line above «Меню рядка ітерації» |

Other `app.js` landmarks the glue relies on (not edited): `openPinInAgent` 2826, `agentSeenOpen` 3354, `agentBadges` 3368, `dsToastHost` 9318, `frCopy` 372, the `cmtSnap` assignments (3703, 3708, 3712, 3724, 3743, 3748, 3912) that Task 10 watches through `snapMark`. If a line differs on your tree, the find text is what counts; a find block that matches zero or two times is a stop.

- [ ] **Step 6: The mutation workspace** (outside the repo; created once)

```bash
export MUT="${TMPDIR:-/tmp}/deai-agent-a3-mut"
mkdir -p "$MUT"
echo "$MUT" 
```

Expected: the directory path prints. Appendix A tells where `$MUT/mutate.py` comes from; it is not needed before Task 3.

## Task 1: The shell token survives the service worker

**Why.** Found while validating this plan: after the first visit `app/sw.js` controls every navigation and fetches `/app/` itself. That request arrives with `Sec-Fetch-Mode: navigate` but `Sec-Fetch-Dest: empty`, so the A2 rule «token only for `Dest: document`» withholds the token on every reload. The panel would work once and then answer `403 ui-token` forever. The widened rule is exactly that pair: `Mode: navigate` WITH `Dest: empty` (the worker's own navigation fetch). Page scripts cannot forge either header (`Sec-` names are forbidden to scripts, and `fetch` is mode `cors`). A framed shell never gets the token, and the reason is NOT the frame's own `Dest` alone: a navigation into an `iframe`, `frame`, `object` or `embed` that the worker intercepted and re-fetched would reach the server as `Mode: navigate` + `Dest: empty`, exactly like the worker's own document navigation. So `app/sw.js` does not intercept those four destinations (the browser then sends them natively with their own `Sec-Fetch-Dest`, which never gets the token), and the shell is also `X-Frame-Options: DENY`. The two together keep a framed shell tokenless. The same fact is why a stale token can only be recovered by a page reload (Task 4, Task 10): a script's own `fetch('/app/')` is mode `cors` and the shell then carries no token.

**Files:** Modify `app/serve.py`, `app/sw.js`, `tests/pwa.test.mjs`; Create `tests/test_agent_shell_sw.py` (the live proof is `tests/live/agent-shell.test.mjs`, Task 11).

**Dedicated reviewer:** yes — it widens the condition of the token guard.

- [ ] **Step 1: Write the failing test**


Create `tests/test_agent_shell_sw.py`:

```python
"""Оболонка `/app/` і service worker: після першого візиту навігацію тягне `app/sw.js` (`fetch` запиту навігації) — заголовки приходять як `Sec-Fetch-Mode: navigate`
при `Sec-Fetch-Dest: empty`. Токен UI мусить лягти й туди (інакше кожне перезавантаження лишало б панель «Агент» без токена), а скрипт сторінки його й надалі не отримує."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_agent_http as base  # noqa: E402

# Модульні фікстури A2 (тека сценаріїв підробного `claude`, захист справжнього `~/.deai`) живуть у `test_agent_http`: без них `base.Http.setUp` падає на `scenario()`.
setUpModule = base.setUpModule
tearDownModule = base.tearDownModule


class ShellServiceWorker(base.Http):
    def test_navigation_fetched_by_the_service_worker_carries_the_token(self):
        r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Site': 'same-origin'})
        self.assertIn('<meta name="deai-ui"', html)
        self.assertEqual(r.getheader('Cache-Control'), 'no-store')
        self.assertEqual(r.getheader('X-Frame-Options'), 'DENY')

    def test_a_plain_document_navigation_still_carries_the_token(self):
        r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none'})
        self.assertIn('<meta name="deai-ui"', html)

    def test_page_scripts_and_curl_still_get_no_token(self):
        for h in ({}, {'Sec-Fetch-Mode': 'cors', 'Sec-Fetch-Dest': 'empty'}, {'Sec-Fetch-Mode': 'same-origin', 'Sec-Fetch-Dest': 'empty'},
                  {'Sec-Fetch-Mode': 'no-cors', 'Sec-Fetch-Dest': 'script'}, {'Sec-Fetch-Mode': 'websocket'}):
            r, html = self.shell(headers=h)
            self.assertEqual(r.status, 200)
            self.assertNotIn('deai-ui', html, h)

    def test_a_navigation_into_a_frame_never_gets_the_token(self):
        """`Mode: navigate` сам по собі токена не дає: навігація, що веде в рамку (`iframe`, `frame`, `object`, `embed`), і навігація без `Dest` — ні."""
        for dest in ('iframe', 'frame', 'object', 'embed'):
            r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': dest, 'Sec-Fetch-Site': 'same-origin'})
            self.assertEqual(r.status, 200)
            self.assertNotIn('deai-ui', html, dest)
        r, html = self.shell(headers={'Sec-Fetch-Mode': 'navigate'})
        self.assertNotIn('deai-ui', html, 'навігація без `Dest`')


if __name__ == '__main__':
    unittest.main()
```

**Edit 1a: `tests/pwa.test.mjs`.** The worker leaves frame navigations alone (found by the dedicated review: without this the claim «a framed shell gets no token» was true only without the worker). Test names are Ukrainian, like the file's others.

Find (exactly once):

```js
test("sw: відповідь сервера 500 теж іде як є — офлайн-сторінка лише для НЕдосяжного сервера", async () => {
```

Replace with:

```js
test("sw: навігацію в рамку (iframe, frame, object, embed) не перехоплює — йде нативно зі своїм Dest, документну все ще відповідає", async () => {
  const was = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async () => { fetched += 1; return new Response("<html>canvas</html>"); };
  try {
    for (const destination of ["iframe", "frame", "object", "embed"]) {
      const ev = fetchEvent(navRequest({ destination }));
      handlers.fetch(ev);
      assert.equal(ev.responded, null, `навігацію в ${destination} перехоплено: сервер побачив би Dest: empty і віддав би токен`);
    }
    assert.equal(fetched, 0, "worker тягнув навігацію в рамку сам");
    const doc = fetchEvent(navRequest({ destination: "document" }));
    handlers.fetch(doc);
    assert.ok(doc.responded, "документну навігацію не перехоплено");
    await doc.responded;
    assert.equal(fetched, 1);
  } finally { globalThis.fetch = was; }
});

test("sw: відповідь сервера 500 теж іде як є — офлайн-сторінка лише для НЕдосяжного сервера", async () => {
```

- [ ] **Step 2: Run it and watch it fail**

Run: `python3 -B -m unittest discover -s tests -p test_agent_shell_sw.py` and `node --test tests/pwa.test.mjs`

Expected: FAIL in `test_navigation_fetched_by_the_service_worker_carries_the_token` (no `deai-ui` meta) and in the new `sw:` frame test (the unchanged `sw.js` answers the frame navigation). The tests for a document navigation, for `Dest` iframe, frame, object and embed (with `Mode: navigate`), and for a plain script `fetch` already pass: they pin what must NOT change.

- [ ] **Step 3: Implement**

**Edit 1: `app/serve.py`.**

Find (exactly once):

```python
        if self.headers.get('Sec-Fetch-Dest') == 'document':
            html = html.replace('</head>', f'<meta name="deai-ui" content="{UI_TOKEN}">\n</head>', 1)
```

Replace with:

```python
        # Навігація браузера: `Sec-Fetch-Dest: document`, а коли оболонку тягне service worker (`app/sw.js`, після першого візиту — завжди) — `Sec-Fetch-Mode: navigate` при
        # `Dest: empty`. Заголовки ставить лише браузер; скрипт сторінки (`fetch`: режим `cors`) їх підробити не може, а навігацію в рамку (`iframe`, `frame`, `object`, `embed`) `app/sw.js` не перехоплює — вона приходить зі своїм `Dest`.
        if self.headers.get('Sec-Fetch-Dest') == 'document' or (self.headers.get('Sec-Fetch-Mode') == 'navigate' and self.headers.get('Sec-Fetch-Dest') == 'empty'):
            html = html.replace('</head>', f'<meta name="deai-ui" content="{UI_TOKEN}">\n</head>', 1)
```

**Edit 1b: `app/serve.py`.** The docstring of `_app_shell` names both navigations (keep the literal `Sec-Fetch-Dest` on that SAME first line: the count in Task 0 is by lines).

Find (exactly once):

```python
ЛИШЕ навігації браузера (`Sec-Fetch-Dest: document`): `curl`
```

Replace with:

```python
ЛИШЕ навігації браузера (`Sec-Fetch-Dest: document`) або тій, яку тягне service worker (`Mode: navigate` + `Dest: empty`): `curl`
```

**Edit 1c: `app/sw.js`.** The worker never intercepts a navigation into a frame. Use an include list: do NOT write `!== "document"` (the existing mocks in `tests/pwa.test.mjs` carry no `destination`).

Find (exactly once):

```js
  if (req.mode !== "navigate" || req.method !== "GET") return;
```

Replace with:

```js
  if (req.mode !== "navigate" || req.method !== "GET") return;
  if (["iframe", "frame", "object", "embed"].includes(req.destination)) return;   // навігацію в рамку worker не перехоплює: вона йде нативно зі своїм `Sec-Fetch-Dest`, і сервер не віддасть у рамку токен UI (A3)
```

- [ ] **Step 4: Run it and watch it pass**

Run: `python3 -B -m unittest discover -s tests -p test_agent_shell_sw.py && python3 -B -m unittest tests.test_agent_http 2>&1 | tail -3 && node --test tests/pwa.test.mjs 2>&1 | grep -E "^# (pass|fail)" && grep -c "Sec-Fetch-Dest" app/serve.py`

Expected: `Ran 4 tests … OK` (document, service-worker navigation, frame/script negatives, plain fetch), then the A2 HTTP suite `OK` (its `test_shell_carries_the_ui_token_for_a_browser_navigation_only` still sees no token for `Dest: empty` without `Mode: navigate`), `# fail 0` for the `pwa` tests, and the last count is `3` (the docstring, the comment above the condition, the condition).

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" shell-token-only-for-document shell-token-for-any-navigate sw-frame-navigation-intercepted
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/serve.py app/sw.js tests/pwa.test.mjs tests/test_agent_shell_sw.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "fix(agent): the shell token also reaches navigations fetched by the service worker" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/serve.py app/sw.js tests/pwa.test.mjs tests/test_agent_shell_sw.py
```

## Task 2: Strings (`agm*` keys, uk and en)

**Files:** Modify `app/i18n.js`.

**Dedicated reviewer:** no.

The panel's strings come first so every later test can render real text. Names follow `agm…`; the error keys cover the route error codes of A2 (`busy`, `limit`, `empty`, `no-chat`, `not-found`, `runtime-not-ready`, `process`, `auth`, `task-missing`, `ui-token`) and every `error.kind` of the stream (A1 `ERROR_KINDS`: `auth`, `limit`, `billing`, `process`, `protocol`, `gone`; A2 adds `task-missing`); everything else falls back to one generic line — a code is never shown. The runtime card has one text per state it can show (claude missing, claude does not start, platform, logged in, logged out, auth unknown, busy line); the adapter, node and install texts of the ACP plan are gone. The model names are product names and stay out of the string table (Task 6 keeps them in one constant). There is no placeholder key: the composer field has an `aria-label` only (F20).

- [ ] **Step 1: Add the keys**


**Edit 2: `app/i18n.js`.** Ukrainian block (inserted before `agTitle`).

Find (exactly once):

```js
  agTitle: 'Агент',
```

Replace with:

```js
  agTitle: 'Агент',
  /* agent-mode: розмітка «Тут» (agent-views.js) */
  agmWaysLabel: 'Спосіб роботи',
  agmWayInside: 'Тут: агент працює в канвасі',
  agmWayOutside: 'Зовні: вікно вашого агента',
  agmTabsLabel: 'Розділи агента',
  agmTabChat: 'Чат',
  agmTabOpen: 'Відкриті',
  agmTabWork: 'В роботі',
  agmTabDone: 'Готові',
  agmRtTitle: 'Агент у канвасі',
  agmRtReady: 'Готово',
  agmRtNoClaude: 'Не знайдено Claude Code',
  agmRtBadClaude: 'Claude Code не запускається',
  agmRtPlatform: 'Агент у канвасі поки що недоступний у цій системі',
  agmRtLoggedIn: 'Claude Code: ви ввійшли',
  agmRtNotLoggedIn: 'Claude Code: увійдіть у свій акаунт',
  agmRtAuthUnknown: 'Claude Code: вхід не перевірено',
  agmRtUnknown: 'Стан невідомий',
  agmRtRecheck: 'Перевірити знову',
  agmRtBusy: (n) => `Агенти зараз працюють: ${n}`,
  agmRtLoginHow: 'Відкрийте термінал і виконайте',
  agmRtCopyCmd: 'Скопіювати команду',
  agmAfterTurn: 'з наступного ходу',
  agmInputLabel: 'Повідомлення агенту',
  agmChipsLabel: 'Пачка пінів',
  agmBatchRemove: 'Прибрати з пачки',
  agmSend: 'Відправити',
  agmStop: 'Стоп',
  agmModelMenu: 'Модель',
  agmSecModel: 'Модель',
  agmSecEffort: 'Зусилля',
  agmModeMenu: 'Режим',
  agmModeManual: 'Питати',
  agmModeAcceptEdits: 'Правки',
  agmModePlan: 'План',
  agmModeAuto: 'Авто',
  agmExternalWarn: 'У цій задачі вже працює агент у вашому вікні',
  agmQueueSlot: 'Чекає вільного місця: вже працюють три агенти',
  agmQueueTask: 'Чекає: у цій задачі агент ще працює',
  agmQueueTaskChat: (name) => `Чекає: у чаті «${name}» агент ще працює`,
  agmQueueNext: (n) => `Наступна пачка · ${n}`,
  agmQueueCancel: 'Зняти з черги',
  agmWorking: 'Працює…',
  agmActRead: 'Читає',
  agmActEdit: 'Правка',
  agmActDelete: 'Видаляє',
  agmActMove: 'Переносить',
  agmActSearch: 'Шукає',
  agmActExecute: 'Виконує',
  agmActFetch: 'Відкриває адресу',
  agmActThink: 'Думає',
  agmActOther: 'Працює',
  agmDetails: (n) => `Деталі · ${n}`,
  agmWhatEdit: 'Змінити файл',
  agmWhatRun: 'Виконати команду',
  agmWhatOpen: 'Відкрити адресу',
  agmWhatRead: 'Прочитати',
  agmWhatSearch: 'Шукати',
  agmWhatOther: 'Дія',
  agmAllowOnce: 'Дозволити',
  agmAllowAlways: 'Завжди для цього',
  agmReject: 'Відхилити',
  agmOutside: 'Поза межами цієї задачі',
  agmShowFull: 'Показати всю команду',
  agmShowAll: 'Показати все',
  agmDenied: 'Відхилено',
  agmAllowed: 'Дозволено',
  agmAskAccept: 'Відповісти',
  agmAskDecline: 'Пропустити',
  agmAskCustom: 'Своя відповідь',
  agmAnswered: 'Відповідь надіслано',
  agmSkipped: 'Пропущено',
  agmToolStopped: 'зупинено',
  agmTurnDone: 'Готово',
  agmTurnStopped: 'Зупинено',
  agmBridgeDenied: 'Deai не зміг запитати вас про дозвіл',
  agmRetry: 'Повторити',
  agmSilent: (m) => `Агент мовчить ${m} хв`,
  agmSilentStop: 'Зупинити',
  agmSilentWait: 'Чекати далі',
  agmCrash: 'Агент зупинився',
  agmRestart: 'Перезапустити',
  agmResDone: 'Закрито',
  agmResQuestion: 'Питання до вас',
  agmResBack: 'Повернуто в пачку',
  agmResDeleted: 'Видалено',
  agmPinEdited: 'змінено після відправки',
  agmErrAuth: 'Claude Code не авторизований: увійдіть у свій акаунт',
  agmErrLimit: 'Ліміт використання вичерпано: зачекайте або змініть акаунт у терміналі',
  agmErrBilling: 'Проблема з оплатою акаунта Claude: зачекайте або змініть акаунт у терміналі',
  agmErrProcess: 'Агент зупинився',
  agmErrGone: 'Розмову вже не відкрити',
  agmErrProtocol: 'Помилка зв’язку з агентом',
  agmErrBusy: 'Агент уже працює над цією задачею',
  agmErrUpdating: 'Канвас оновлюється — відправте ще раз після перезапуску',
  agmErrSlots: 'Усі місця зайняті: дочекайтесь, поки закінчить інший агент',
  agmErrEmpty: 'Нічого відправляти',
  agmErrNoChat: 'Розмову не знайдено',
  agmErrTaskMissing: 'Папку задачі не знайдено',
  agmErrIncomplete: 'Дайте відповідь на кожне питання',
  agmEffLow: 'Низьке',
  agmEffMedium: 'Середнє',
  agmEffHigh: 'Високе',
  agmEffXhigh: 'Дуже високе',
  agmEffMax: 'Максимальне',
  agmDelete: 'Видалити',
  agmDeleteAsk: 'Видалити розмову назавжди? Її не можна буде відновити.',
  agmErrNotReady: 'Агент ще не готовий',
  agmErrToken: 'Канвас перезапущено: оновіть сторінку',
  agmReload: 'Оновити сторінку',
  agmErrGeneric: 'Не вдалося виконати дію',
```

**Edit 3: `app/i18n.js`.** English block, the same keys.

Find (exactly once):

```js
  agTitle: 'Agent',
```

Replace with:

```js
  agTitle: 'Agent',
  /* agent-mode: markup of «Inside» (agent-views.js) */
  agmWaysLabel: 'Way of working',
  agmWayInside: 'Inside: the agent works in the canvas',
  agmWayOutside: 'Outside: your own agent window',
  agmTabsLabel: 'Agent sections',
  agmTabChat: 'Chat',
  agmTabOpen: 'Open',
  agmTabWork: 'In progress',
  agmTabDone: 'Done',
  agmRtTitle: 'Agent in the canvas',
  agmRtReady: 'Ready',
  agmRtNoClaude: 'Claude Code was not found',
  agmRtBadClaude: 'Claude Code does not start',
  agmRtPlatform: 'The agent in the canvas is not available on this system yet',
  agmRtLoggedIn: 'Claude Code: you are signed in',
  agmRtNotLoggedIn: 'Claude Code: sign in to your account',
  agmRtAuthUnknown: 'Claude Code: sign-in not checked',
  agmRtUnknown: 'State unknown',
  agmRtRecheck: 'Check again',
  agmRtBusy: (n) => `Agents are working right now: ${n}`,
  agmRtLoginHow: 'Open a terminal and run',
  agmRtCopyCmd: 'Copy the command',
  agmAfterTurn: 'from the next turn',
  agmInputLabel: 'Message to the agent',
  agmChipsLabel: 'Pin batch',
  agmBatchRemove: 'Remove from the batch',
  agmSend: 'Send',
  agmStop: 'Stop',
  agmModelMenu: 'Model',
  agmSecModel: 'Model',
  agmSecEffort: 'Effort',
  agmModeMenu: 'Mode',
  agmModeManual: 'Ask',
  agmModeAcceptEdits: 'Edits',
  agmModePlan: 'Plan',
  agmModeAuto: 'Auto',
  agmExternalWarn: 'An agent is already working in your own window on this task',
  agmQueueSlot: 'Waiting for a free slot: three agents are already working',
  agmQueueTask: 'Waiting: an agent is still working on this task',
  agmQueueTaskChat: (name) => `Waiting: an agent is still working in the chat “${name}”`,
  agmQueueNext: (n) => `Next batch · ${n}`,
  agmQueueCancel: 'Remove from the queue',
  agmWorking: 'Working…',
  agmActRead: 'Reading',
  agmActEdit: 'Editing',
  agmActDelete: 'Deleting',
  agmActMove: 'Moving',
  agmActSearch: 'Searching',
  agmActExecute: 'Running',
  agmActFetch: 'Opening an address',
  agmActThink: 'Thinking',
  agmActOther: 'Working',
  agmDetails: (n) => `Details · ${n}`,
  agmWhatEdit: 'Change a file',
  agmWhatRun: 'Run a command',
  agmWhatOpen: 'Open an address',
  agmWhatRead: 'Read',
  agmWhatSearch: 'Search',
  agmWhatOther: 'Action',
  agmAllowOnce: 'Allow',
  agmAllowAlways: 'Always for this',
  agmReject: 'Reject',
  agmOutside: 'Outside this task',
  agmShowFull: 'Show the full command',
  agmShowAll: 'Show all',
  agmDenied: 'Rejected',
  agmAllowed: 'Allowed',
  agmAskAccept: 'Answer',
  agmAskDecline: 'Skip',
  agmAskCustom: 'Your own answer',
  agmAnswered: 'Answer sent',
  agmSkipped: 'Skipped',
  agmToolStopped: 'stopped',
  agmTurnDone: 'Done',
  agmTurnStopped: 'Stopped',
  agmBridgeDenied: 'Deai could not ask you for permission',
  agmRetry: 'Retry',
  agmSilent: (m) => `The agent has been silent for ${m} min`,
  agmSilentStop: 'Stop',
  agmSilentWait: 'Keep waiting',
  agmCrash: 'The agent stopped',
  agmRestart: 'Restart',
  agmResDone: 'Closed',
  agmResQuestion: 'A question for you',
  agmResBack: 'Back in the batch',
  agmResDeleted: 'Deleted',
  agmPinEdited: 'edited after sending',
  agmErrAuth: 'Claude Code is not signed in: sign in to your account',
  agmErrLimit: 'The usage limit is reached: wait or switch account in the terminal',
  agmErrBilling: 'There is a billing problem with the Claude account: wait or switch account in the terminal',
  agmErrProcess: 'The agent stopped',
  agmErrGone: 'The conversation can no longer be opened',
  agmErrProtocol: 'Communication error with the agent',
  agmErrBusy: 'An agent is already working on this task',
  agmErrUpdating: 'The canvas is updating — send again after it restarts',
  agmErrSlots: 'All slots are taken: wait for another agent to finish',
  agmErrEmpty: 'Nothing to send',
  agmErrNoChat: "The conversation wasn't found",
  agmErrTaskMissing: 'The task folder was not found',
  agmErrIncomplete: 'Answer every question',
  agmEffLow: 'Low',
  agmEffMedium: 'Medium',
  agmEffHigh: 'High',
  agmEffXhigh: 'Extra high',
  agmEffMax: 'Max',
  agmDelete: 'Delete',
  agmDeleteAsk: 'Delete the conversation for good? It cannot be restored.',
  agmErrNotReady: 'The agent is not ready yet',
  agmErrToken: 'The canvas was restarted: reload the page',
  agmReload: 'Reload the page',
  agmErrGeneric: 'The action failed',
```

- [ ] **Step 2: Run the existing i18n guards**

Run: `node --test tests/i18n*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: `# fail 0`. The guards are `tests/i18n-literals.test.mjs` (no Cyrillic literal outside `i18n.js`) and the key-parity guard (uk and en carry the same keys); there is no `no-cyrillic*` file. Count the keys: `grep -c "^  agm[A-Za-z]*:" app/i18n.js` prints `220` (110 `agm*` keys in the uk block and 110 in the en block, the 110th being `agmBridgeDenied`, the line for a permission request that the bridge could not deliver, Task 3 `bridgeDenied` and Task 6).

- [ ] **Step: Commit**

```bash
git add -- app/i18n.js
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): panel strings for the «Тут» way" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/i18n.js
```

## Task 3: Chat model (`app/agent-chat-model.js`)

**Why.** Everything the panel shows about a chat is derived here, without DOM, so it is testable with plain events. F15: `reset` (the stream frame sent to a client the ring has overrun, or ahead of the ring after a canvas restart) wipes the displayed rows but KEEPS the config — the whole ring follows and may no longer contain it; `history{phase:'reload'}` (appended before the replay of Deai's own journal when a closed chat is reopened) drops the displayed history and keeps state, config and usage, and the events that follow carry `replay: true`; `gone` (the conversation's transcript is lost) is not a crash. I3: `partsFor(type)` says which part of the panel an event repaints (`chat`, `composer`): an event that draws nothing (`usage`, `commands`, `plan`, `closed`) repaints nothing, so it can no longer wipe a half-answered question card. A2 facts the model follows: the stream has no `title` event and no `pending` tool status; `config` is `{sessionId, model, mode, effort, held, pending, tools}` (`tools` is ignored); `usage` is `{used, size, cost?, rate?}`; a `turn` end carries `usage`, `cost`, `denials`, `contextWindow` (stored, never drawn); a replayed `error` is history and never sets `gone`; a standalone `protocol` error is non-fatal and draws no row; the open cards of a reloaded tab come from the chats row's `pending` list through `seedPending`, which is idempotent and never reopens a request that a `.done` already closed. `markAnswering` marks a permission or ask row pending the moment its button is clicked (I10), the user row keeps its `turn` id (the «змінено після відправки» mark is tied to the running turn), and `resultKey` and `resultCounts` read only OWN keys (a result named `constructor` is not a result). `stateSeen` (F8, G3) is `false` in `newChat()`, set by a `state` or a `closed` event and cleared again by `reset` (which re-creates the chat): it tells the controller (Task 9 `seed`) whether a live state event came since the reset, so the chat's `state` is taken from the chats row only when none did and an older row can never overwrite a newer event. `bridgeDenied(row)` with `BRIDGE_DENIED_TEXT` (J4) is true for a FAILED tool row whose `tail` carries the denial text of the permission bridge (`DENY_TEXT` of `bin/deai-permission-mcp.py`, «Deai could not ask the designer»); Task 6 draws one line `agmBridgeDenied` for it outside «Деталі» (spec A8: the chat shows it). The model stays pure: a guard test (the last test of the file, the shape of the one in `tests/agent-sources.test.mjs`) fails when the module gets a Cyrillic literal, DOM, `fetch`, storage, a timer or an import; the row `model-not-pure` proves it.

**Files:** Create `app/agent-chat-model.js`, `tests/agent-chat-model.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing test**


Create `tests/agent-chat-model.test.mjs`:

```js
// Модель чату агента: злиття шматків, картки інструментів, запити, підсумки ходу.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { newChat, applyEvent, seedPending, openAsks, queueKey, resultKey, resultCounts, canSend, notWaiting, asksByTask, dismissSilent, activity, groupRows, crashed, pinResults, partsFor, markAnswering } from "../app/agent-chat-model.js";

const run = (evs) => evs.reduce((c, e) => applyEvent(c, e), newChat());

test("шматки одного повідомлення зливаються, чужого id — ні", () => {
  const c = run([{ type: "text", id: "m1", text: "Привіт" }, { type: "text", id: "m1", text: ", світе" }, { type: "text", id: "m2", text: "ще" }]);
  assert.deepEqual(c.rows.map((r) => r.text), ["Привіт, світе", "ще"]);
});

test("роздум і текст з одним id — різні рядки", () => {
  const c = run([{ type: "thought", id: "m1", text: "a" }, { type: "text", id: "m1", text: "b" }]);
  assert.deepEqual(c.rows.map((r) => r.kind), ["thought", "text"]);
});

test("картка інструмента оновлюється на місці, не дублюється", () => {
  const c = run([{ type: "tool", id: "x", kind: "read", title: "Read", status: "in_progress" }, { type: "tool", id: "x", kind: "read", title: "Read a", status: "completed" }]);
  assert.equal(c.rows.length, 1);
  assert.equal(c.rows[0].status, "completed");
  assert.equal(c.rows[0].title, "Read a");
});

test("запит відкритий, доки не прийде .done", () => {
  const c = run([{ type: "permission", request: "r1", target: "Bash" }, { type: "ask", request: "r2" }]);
  assert.equal(openAsks(c).length, 2);
  applyEvent(c, { type: "permission.done", request: "r1", outcome: "allow_once" });
  assert.deepEqual(openAsks(c).map((r) => r.request), ["r2"]);
});

test("done без картки не падає й не створює рядка (запит без живого ходу A2 відхиляє без події: картки й `.done` для нього нема)", () => {
  assert.doesNotThrow(() => run([{ type: "ask.done", request: "nope" }]));
  for (const t of ["ask.done", "permission.done"]) assert.equal(run([{ type: t, request: "nope", outcome: "cancelled" }]).rows.length, 0, t);
});

test("запит із тим самим id двічі (подія потоку й рядок `pending` чату) — одна картка; закриту `.done` не відкриває знову", () => {
  const c = run([{ type: "permission", request: "r1", what: "run", target: "ls" }, { type: "permission", request: "r1", what: "run", target: "ls" }]);
  assert.equal(c.rows.length, 1);
  applyEvent(c, { type: "permission.done", request: "r1", outcome: "allow_once" });
  applyEvent(c, { type: "permission", request: "r1", what: "run", target: "ls" });
  assert.deepEqual([c.rows.length, c.rows[0].answered], [1, "allow_once"], "повтор події не воскрешає закриту картку");
});

test("перезавантажена вкладка відновлює відкриті картки з рядка чату (`pending`: ті самі поля, що й подія, + `request` і `type`); повторний засів нічого не дублює", () => {
  const pending = [{ request: "r1", type: "permission", what: "edit", target: "a.css", outside: false, tool: "Edit", toolUseId: "tu1", truncated: false, options: [] },
    { request: "q1", type: "ask", questions: [{ key: "question_1", label: "Яку?", options: [{ value: "A", label: "A" }], multi: false, custom: true }] }, { request: "x", type: "nope" }, null];
  const c = newChat();
  seedPending(c, pending);
  seedPending(c, pending);
  assert.deepEqual(c.rows.map((r) => [r.kind, r.request]), [["permission", "r1"], ["ask", "q1"]]);
  assert.deepEqual(openAsks(c).map((r) => r.request), ["r1", "q1"]);
  assert.doesNotThrow(() => seedPending(c, undefined));
  applyEvent(c, { type: "ask.done", request: "q1", outcome: "accept" });
  seedPending(c, pending);
  assert.equal(c.rows.find((r) => r.request === "q1").answered, "accept", "засів не відкриває вже закритий запит");
});

test("кінець ходу несе результати; start відкриває хід", () => {
  const c = run([{ type: "turn", phase: "start" }]);
  assert.equal(c.turnOpen, true);
  applyEvent(c, { type: "turn", phase: "end", state: "partial", results: { "c-1": "done", "c-2": "back" } });
  assert.equal(c.turnOpen, false);
  assert.deepEqual(resultCounts(c.rows.at(-1).results), { done: 1, question: 0, back: 1, deleted: 0 });
});

test("reset чистить рядки й стан, але лишає налаштування (старе `config` могло випасти з кільця)", () => {
  const c = run([{ type: "text", id: "m", text: "x" }, { type: "state", state: "running" }, { type: "config", sessionId: "s1", model: "sonnet", mode: "plan", effort: "high", held: { model: "opus" }, pending: {}, tools: ["Bash"] }]);
  assert.equal(c.state, "running");
  assert.equal(c.config.held.model, "opus");
  applyEvent(c, { type: "reset" });
  assert.equal(c.rows.length, 0);
  assert.equal(c.state, "closed");
  assert.equal(c.config.held.model, "opus");
  assert.deepEqual([c.config.model, c.config.mode, c.config.effort, c.config.sessionId], ["sonnet", "plan", "high", "s1"]);
});

test("history reload: показана історія скидається (рядки, відкритий хід, запити), стан і налаштування лишаються; повтор іде за ним", () => {
  const c = run([{ type: "user", text: "old" }, { type: "turn", phase: "start" }, { type: "permission", request: "r1", what: "run", options: [] },
    { type: "state", state: "idle" }, { type: "config", model: "sonnet", mode: "manual", effort: null, held: {}, pending: {} }]);
  assert.equal(c.turnOpen, true);
  applyEvent(c, { type: "history", phase: "reload" });
  assert.deepEqual([c.rows.length, c.turnOpen, openAsks(c).length, c.state, c.config.model], [0, false, 0, "idle", "sonnet"]);
  applyEvent(c, { type: "user", text: "old", replay: true });
  applyEvent(c, { type: "text", id: "m", text: "again" });
  assert.deepEqual(c.rows.map((r) => r.kind), ["user", "text"]);
  applyEvent(c, { type: "history", phase: "other" });
  assert.equal(c.rows.length, 2, "незнайома фаза нічого не чистить");
});

test("налаштування чату: модель, режим, зусилля, відкладені `held` і `pending`; `tools` і `options` інтерфейсу не потрібні (A2 їх не шле, `tools` ігноруємо)", () => {
  const c = run([{ type: "config", sessionId: "s1", model: "opus", mode: "acceptEdits", effort: "max", held: { mode: "plan" }, pending: { model: "haiku" }, tools: ["Bash", "Edit"] }]);
  assert.deepEqual(c.config, { sessionId: "s1", model: "opus", mode: "acceptEdits", effort: "max", held: { mode: "plan" }, pending: { model: "haiku" } });
  assert.equal("tools" in c.config, false);
  const d = run([{ type: "config", held: null, pending: 5 }]);
  assert.deepEqual([d.config.held, d.config.pending, d.config.model], [{}, {}, null]);
});

test("`usage` несе {used, size, cost, rate}; кінець ходу — usage, cost, denials, contextWindow: усе зберігається, нічого не малюється", () => {
  const c = run([{ type: "usage", used: 10, size: 100, cost: { amount: 0.007, currency: "USD" }, rate: { kind: "five_hour" } }, { type: "turn", phase: "start", id: "t1" },
    { type: "turn", phase: "end", id: "t1", state: "idle", results: {}, usage: { used: 12, size: 100 }, cost: { amount: 0.01, currency: "USD" }, denials: [{ tool: "Bash" }], contextWindow: 200000 }]);
  assert.deepEqual(c.usage, { used: 10, size: 100, cost: { amount: 0.007, currency: "USD" }, rate: { kind: "five_hour" } });
  const end = c.rows[0];
  assert.deepEqual([end.usage, end.cost.amount, end.denials.length, end.contextWindow], [{ used: 12, size: 100 }, 0.01, 1, 200000]);
  assert.deepEqual(run([{ type: "usage", used: 1, size: 2 }]).usage, { used: 1, size: 2, cost: null, rate: null });
});

test("`commands` зберігаються (для A4), `closed` пам'ятає причину; `task-moved` — тиха причина без рядка в чаті", () => {
  const c = run([{ type: "commands", commands: [{ name: "compact", description: "d" }, { nope: 1 }] }, { type: "closed", reason: "task-moved" }]);
  assert.deepEqual(c.commands, [{ name: "compact", description: "d" }]);
  assert.deepEqual([c.state, c.closedReason, c.rows.length], ["closed", "task-moved", 0]);
  applyEvent(c, { type: "state", state: "idle" });
  assert.equal(c.closedReason, null, "перший живий стан знімає причину");
});

test("повтор історії: помилка з `replay` — це ІСТОРІЯ, а не стан чату (не `gone`, не збій); жива помилка з тим самим видом — як раніше", () => {
  const c = run([{ type: "state", state: "error" }, { type: "error", kind: "gone", replay: true }, { type: "error", kind: "process", replay: true }]);
  assert.equal(c.gone, false, "повтор `gone` не робить розмову втраченою");
  assert.equal(crashed(c), true, "стан задає лише жива подія `state`, а не повтор помилки");
  assert.deepEqual(c.rows.map((r) => [r.kind, r.errKind, r.replay]), [["error", "gone", true], ["error", "process", true]]);
  const live = run([{ type: "state", state: "error" }, { type: "error", kind: "gone" }]);
  assert.equal(live.gone, true);
  const inTurn = run([{ type: "turn", phase: "start" }, { type: "error", kind: "limit", replay: true }, { type: "turn", phase: "end", error: "limit", results: {} }]);
  assert.deepEqual(inTurn.rows.map((r) => r.kind), ["turnEnd"], "повтор у ході теж іде в підсумок ходу");
});

test("незавершений хід у повторі приходить закритим від хаба: інструмент `stopped`, кінець ходу `failed` з `process` — це історія збою, не відкритий хід", () => {
  const c = run([{ type: "history", phase: "reload" }, { type: "user", text: "go", turn: "t1", replay: true }, { type: "turn", phase: "start", id: "t1", replay: true },
    { type: "tool", id: "a", kind: "edit", title: "Edit", status: "in_progress", replay: true }, { type: "tool", id: "a", kind: "edit", title: "Edit", status: "stopped", replay: true },
    { type: "turn", phase: "end", id: "t1", state: "failed", error: "process", results: {}, replay: true }]);
  assert.equal(c.turnOpen, false);
  assert.equal(activity(c), null);
  assert.deepEqual([c.rows[1].status, c.rows[2].state, c.rows[2].error.errKind], ["stopped", "failed", "process"]);
});

test("рядок користувача з повтору — це власний текст дизайнера й піни (англійська преамбула пачки живе лише в промпті, у журнал `user` вона не потрапляє)", () => {
  const c = run([{ type: "user", text: "Збільшити кнопку", turn: "t1", replay: true, pins: [{ id: "c-1", n: 1, text: "a" }] }]);
  assert.deepEqual([c.rows[0].text, c.rows[0].pins.length, c.rows[0].replay], ["Збільшити кнопку", 1, true]);
});

test("окрема помилка `protocol` рядка не створює й стану не міняє; `.done` без картки закриває запит наперед: застарілий `pending` його не відкриє", () => {
  const c = run([{ type: "state", state: "idle" }, { type: "error", kind: "protocol", text: "-32603" }]);
  assert.deepEqual([c.rows.length, c.state, c.pendingError, c.gone], [0, "idle", null, false]);
  const d = run([{ type: "turn", phase: "start" }, { type: "error", kind: "protocol" }, { type: "turn", phase: "end", error: "protocol", results: {} }]);
  assert.equal(d.rows[0].error.errKind, "protocol", "хід, що закінчився помилкою протоколу, її несе сам");
  const e = newChat();
  applyEvent(e, { type: "permission.done", request: "r1", outcome: "allow_once" });
  seedPending(e, [{ request: "r1", type: "permission", what: "run", options: [] }]);
  assert.equal(e.rows.length, 0, "запит уже закрито: застарілий список його не воскрешає");
});

test("сміттєві події ігноруються", () => {
  const c = run([null, 5, { type: "nope" }, {}]);
  assert.equal(c.rows.length, 0);
});

test("ключі підписів черги: слот, задача, нічого", () => {
  assert.equal(queueKey({ state: "queued", reason: "slot" }), "agmQueueSlot");
  assert.equal(queueKey({ state: "queued", reason: "task" }), "agmQueueTask");
  assert.equal(queueKey({ state: "running" }), null);
  assert.equal(queueKey(null), null);
});

test("результати пінів мають свої ключі; імена з прототипу (`constructor`, `__proto__`) — не результат (M1)", () => {
  assert.equal(resultKey("back"), "agmResBack");
  assert.equal(resultKey("x"), null);
  for (const k of ["constructor", "toString", "__proto__", "hasOwnProperty"]) assert.equal(resultKey(k), null, k);
  assert.deepEqual(resultCounts({ a: "constructor", b: "__proto__", c: "done" }), { done: 1, question: 0, back: 0, deleted: 0 });
});

test("відправка: потрібен готовий рантайм і що слати", () => {
  assert.equal(canSend({ pending: 1, ready: true }), true);
  assert.equal(canSend({ pending: 1, ready: false }), false);
  assert.equal(canSend({ text: "  ", ready: true }), false);
  assert.equal(canSend({ text: "go", ready: true }), true);
  assert.equal(canSend({ ready: true, queuedTurn: true }), true);
});

test("пін у пачці чи ході не рахується «очікує агента»", () => {
  const b = { pending: ["c-1"], turns: [{ pins: ["c-2"] }] };
  assert.equal(notWaiting("c-1", b), true);
  assert.equal(notWaiting("c-2", b), true);
  assert.equal(notWaiting("c-3", b), false);
  assert.equal(notWaiting("c-1", null), false);
});

test("крапки вкладок — задачі з запитами, крім поточної", () => {
  const r = asksByTask([{ space: "s", task: "a" }, { space: "s", task: "b" }, { space: "s", task: "b" }], { space: "s", task: "a" });
  assert.deepEqual(r.dots, ["s/b"]);
  assert.equal(r.total, 3);
});

test("одна невдача — один рядок: помилка під час ходу іде в підсумок ходу, поза ходом — окремий рядок", () => {
  const c = run([{ type: "turn", phase: "start" }, { type: "error", kind: "limit", text: "x" }, { type: "turn", phase: "end", error: "limit", results: {} }]);
  assert.deepEqual(c.rows.map((r) => r.kind), ["turnEnd"]);
  assert.equal(c.rows[0].error.errKind, "limit");
  assert.equal(c.pendingError, null);
  const d = run([{ type: "error", kind: "process", text: "gone" }]);
  assert.deepEqual(d.rows.map((r) => [r.kind, r.errKind]), [["error", "process"]]);
  const e = run([{ type: "turn", phase: "start" }, { type: "turn", phase: "end", error: "process", results: {} }]);
  assert.equal(e.rows[0].error.errKind, "process");
  const f = run([{ type: "turn", phase: "start" }, { type: "turn", phase: "end", results: {} }]);
  assert.equal(f.rows[0].error, null);
});

test("картка дозволу зберігає повну команду й прапорець обрізання", () => {
  const c = run([{ type: "permission", request: "r1", what: "run", target: "ab", truncated: true, full: "abcdef", options: [] }]);
  assert.deepEqual([c.rows[0].truncated, c.rows[0].full], [true, "abcdef"]);
});

test("reset лишає позначку розриву для клієнта", () => {
  const c = run([{ type: "text", id: "m", text: "x" }, { type: "reset" }]);
  assert.equal(c.gap, true);
});

test("«Чекати далі» знімає кнопки картки мовчання, рядок лишається", () => {
  const c = run([{ type: "silent", minutes: 20 }]);
  assert.equal(c.rows[0].dismissed, false);
  dismissSilent(c);
  assert.deepEqual([c.rows.length, c.rows[0].dismissed], [1, true]);
});

test("активність: останній незавершений (`in_progress`) інструмент поточного ходу; `stopped`, `failed` і кінець ходу — нічого (статусу `pending` нема)", () => {
  assert.equal(activity(run([{ type: "user", text: "go" }, { type: "tool", id: "a", kind: "edit", status: "stopped" }])), null);
  const c = run([{ type: "user", text: "go" }, { type: "tool", id: "a", kind: "read", title: "Read a.css", status: "completed" },
    { type: "tool", id: "b", kind: "edit", title: "Edit b.css", status: "in_progress", locations: ["b.css"] }]);
  assert.deepEqual(activity(c), { kind: "edit", title: "Edit b.css", where: "b.css" });
  applyEvent(c, { type: "turn", phase: "end", results: {} });
  assert.equal(activity(c), null);
  assert.equal(activity(run([{ type: "user", text: "go" }, { type: "tool", id: "a", kind: "read", status: "completed" }])), null);
});

test("службові рядки між видимими зливаються в один блок «Деталі»", () => {
  const c = run([{ type: "user", text: "go" }, { type: "thought", id: "t", text: "hm" }, { type: "tool", id: "a", kind: "read", status: "completed" },
    { type: "text", id: "m", text: "ok" }, { type: "tool", id: "b", kind: "edit", status: "completed" }]);
  assert.deepEqual(groupRows(c.rows).map((b) => [b.kind, b.rows ? b.rows.length : 0]), [["user", 0], ["details", 2], ["text", 0], ["details", 1]]);
});

test("результати пінів ходу: номер, текст і результат; без результату — null", () => {
  const u = { kind: "user", pins: [{ id: "c-1", n: 1, text: "a" }, { id: "c-2", n: 2, text: "b" }] };
  assert.deepEqual(pinResults(u, { "c-1": "done" }), [{ id: "c-1", n: 1, text: "a", result: "done" }, { id: "c-2", n: 2, text: "b", result: null }]);
  assert.deepEqual(pinResults(null, {}), []);
});

test("чат у помилці — «впав»", () => {
  assert.equal(crashed(run([{ type: "state", state: "error" }])), true);
  assert.equal(crashed(run([{ type: "state", state: "idle" }])), false);
});

test("розмова, якої вже нема (`gone`): це не збій процесу, поки не зміниться стан; новий стан помилки знову збій", () => {
  const c = run([{ type: "state", state: "error" }]);
  assert.equal(crashed(c), true, "упав процес: «Перезапустити»");
  const g = run([{ type: "state", state: "error" }, { type: "error", kind: "gone", text: "" }]);
  assert.equal(g.gone, true);
  assert.equal(crashed(g), false, "запису розмови нема: перезапуск не допоможе");
  const h = run([{ type: "error", kind: "gone", text: "" }, { type: "state", state: "ready" }, { type: "state", state: "error" }]);
  assert.equal(h.gone, false, "ознака `gone` скидається першим станом без помилки");
  assert.equal(crashed(h), true);
});

test("рядок користувача лишає id ходу (за ним картка позначає зміни піна після відправки)", () => {
  const c = run([{ type: "user", text: "go", turn: "t7", pins: [{ id: "a", n: 1, text: "x" }] }, { type: "user", text: "old", replay: true }]);
  assert.deepEqual(c.rows.map((r) => r.turn), ["t7", null]);
});

test("які частини панелі міняє подія: чат, композер, обидва чи жодної (usage, commands, plan, closed — нічого)", () => {
  assert.deepEqual(partsFor("text"), ["chat"]);
  assert.deepEqual(partsFor("tool"), ["chat"]);
  assert.deepEqual(partsFor("permission"), ["chat"]);
  assert.deepEqual(partsFor("silent"), ["chat"]);
  assert.deepEqual(partsFor("turn"), ["chat", "composer"]);
  assert.deepEqual(partsFor("state"), ["chat", "composer"]);
  assert.deepEqual(partsFor("user"), ["chat", "composer"]);
  assert.deepEqual(partsFor("config"), ["composer"]);
  for (const t of ["usage", "title", "commands", "plan", "closed", "nope", undefined, "constructor"]) assert.deepEqual(partsFor(t), [], String(t));       // `title` A2 не шле: рядка для нього нема
});

test("запит «в дорозі»: картка закрита одразу, підсумок приходить подією; невдалий запит повертає її; закриту не чіпаємо", () => {
  const c = run([{ type: "permission", request: "r1", options: [] }, { type: "ask", request: "q1" }]);
  assert.equal(markAnswering(c, "permission", "r1"), true);
  assert.equal(c.rows[0].answered, "pending");
  assert.equal(markAnswering(c, "permission", "r1"), false, "другий клік картку вже не бере");
  assert.deepEqual(openAsks(c).map((r) => r.request), ["q1"], "картка «в дорозі» не рахується відкритою");
  markAnswering(c, "permission", "r1", false);
  assert.equal(c.rows[0].answered, null);
  applyEvent(c, { type: "permission.done", request: "r1", outcome: "allow_once" });
  assert.equal(markAnswering(c, "permission", "r1"), false, "закритій картці `pending` не ставимо");
  markAnswering(c, "permission", "r1", false);
  assert.equal(c.rows[0].answered, "allow_once", "повернення не чіпає вже закриту картку");
  assert.equal(markAnswering(c, "ask", "nope"), false);
});

test("модель чату чиста: без кириличних літералів, DOM, мережі, сховищ, таймерів та імпортів", () => {
  const src = readFileSync(new URL("../app/agent-chat-model.js", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(?<!:)\/\/[^\n]*/g, "");
  assert.doesNotMatch(src, /["'`][^"'`\n]*[а-яіїєґА-ЯІЇЄҐ][^"'`\n]*["'`]/);
  assert.doesNotMatch(src, /\bfetch\s*\(|\bdocument\b|\bwindow\b|\blocalStorage\b|\bsessionStorage\b|\bsetTimeout\b|\bsetInterval\b|^\s*import\b/m);
});

test("stateSeen: нова модель — false, подія `state` ставить true, `reset` повертає false", () => {
  assert.equal(newChat().stateSeen, false);
  const c = run([{ type: "state", state: "running" }]);
  assert.equal(c.stateSeen, true);
  assert.equal(applyEvent(c, { type: "reset" }).stateSeen, false);
});

test("stateSeen: подія `closed` теж рахується баченим станом", () => {
  const c = run([{ type: "reset" }, { type: "closed", reason: "idle" }]);
  assert.equal(c.stateSeen, true);
  assert.equal(c.state, "closed");
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-chat-model.test.mjs`

Expected: FAIL (`Cannot find module '../app/agent-chat-model.js'`).

- [ ] **Step 3: Implement**

Create `app/agent-chat-model.js`:

```js
// Модель чату агента: потік подій сервера → список рядків для розмітки. Чиста: ні DOM, ні мережі. Рядків UI тут нема (лише ключі для `t()`).
// Події (A2): text|thought{id,text} · user{text,turn,pins,replay?} · tool{id,kind,title,status:in_progress|completed|failed|stopped,fold,tail} · plan · permission|ask{request,…}
//       · permission.done|ask.done{request,outcome} · turn{phase:'start'|'end',id,state,error,results,usage,cost,denials,contextWindow} · state{state} · error{kind,text}
//       · config{sessionId,model,mode,effort,held,pending,tools} · usage{used,size,cost,rate} · commands · silent · closed{reason} · history{phase:'reload'} · reset.
// `history reload` хаб кладе перед повтором власного журналу Deai (відкриття закритого чату): показана історія скидається, повтор (`replay:true`) іде за ним. `reset` — кадр потоку:
// клієнт відстав за кільце, і ВСЕ кільце йде за ним, тож чат перебудовується з нуля. Події `title` у стрімі нема, `think`/`switch_mode` теж, статусу `pending` у інструмента нема.
const arr = (x) => (Array.isArray(x) ? x : []);

export const newChat = () => ({ rows: [], byId: new Map(), closedReq: new Set(), state: "closed", usage: null, config: null, commands: [], closedReason: null, open: new Set(), turnOpen: false, pendingError: null, gap: false, gone: false, stateSeen: false });
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});

/** Накопичити подію в стані чату (мутує й повертає `chat`). `reset` — чистий аркуш: клієнт відстав за кільце й перечитує потік із нуля. */
export function applyEvent(chat, ev) {
  if (!ev || typeof ev !== "object") return chat;
  const push = (row) => { chat.rows.push(row); return row; };
  switch (ev.type) {
    case "reset": return Object.assign(chat, newChat(), { gap: true, config: chat.config });   // налаштування лишаються: старе `config` могло випасти з кільця
    case "history": {
      // повтор історії: рядки, відкриті запити й невдача ходу — про старий показ; стан, налаштування й лічильник лишаються
      if (ev.phase === "reload") Object.assign(chat, { rows: [], byId: new Map(), turnOpen: false, pendingError: null });
      break;
    }
    case "user": push({ kind: "user", text: String(ev.text || ""), pins: arr(ev.pins), replay: !!ev.replay, turn: ev.turn || null }); break;
    case "text": case "thought": {
      const last = chat.rows[chat.rows.length - 1];
      if (last && last.kind === ev.type && last.id === ev.id && ev.id) last.text += String(ev.text || "");
      else push({ kind: ev.type, id: ev.id || null, text: String(ev.text || "") });
      break;
    }
    case "tool": {
      const row = chat.byId.get("tool:" + ev.id);
      if (row) Object.assign(row, { title: ev.title, status: ev.status, tail: ev.tail, fold: !!ev.fold, locations: arr(ev.locations) });
      else chat.byId.set("tool:" + ev.id, push({ kind: "tool", id: ev.id, tool: ev.kind, title: ev.title, status: ev.status, tail: ev.tail, fold: !!ev.fold, locations: arr(ev.locations) }));
      break;
    }
    case "permission": case "ask": {
      if (chat.byId.has(ev.type + ":" + ev.request)) break;          // подія потоку й рядок `pending` чату — одна картка; закриту `.done` не відкриваємо знову
      chat.byId.set(ev.type + ":" + ev.request, push(Object.assign({ kind: ev.type, answered: null }, ev)));
      break;
    }
    case "permission.done": case "ask.done": {
      const row = chat.byId.get(ev.type.split(".")[0] + ":" + ev.request);
      if (row) row.answered = ev.outcome || "done";
      chat.closedReq.add(String(ev.request));                    // `.done` без картки (запит без живого ходу A2 відхиляє мовчки) рядка не створює, але запит закритий: застарілий `pending` його не відкриє
      break;
    }
    case "turn":
      chat.turnOpen = ev.phase === "start";
      if (ev.phase === "end") {
        // одна невдача — один рядок: помилка, що прийшла під час ходу, іде в підсумок ходу, а не окремою карткою
        const had = chat.pendingError;
        const err = ev.error ? (had || { errKind: String(ev.error), text: "" }) : null;
        chat.pendingError = null;
        // Збій ДО ходу (немає `turn start`): окремий рядок `error` уже стоїть в історії (для `gone` — з «Видалити»), а підсумок ходу приходить з тим самим видом помилки.
        // Підсумок позначаємо `dup` і не малюємо: один збій — ОДИН алерт.
        const last = chat.rows[chat.rows.length - 1];
        const dup = !!(err && !had && last && last.kind === "error" && last.errKind === err.errKind);
        // `usage`, `cost`, `denials`, `contextWindow` — про хід: зберігаємо (їх читає A4), нічого не малюємо
        push({ kind: "turnEnd", dup, state: ev.state || null, error: err, cancelled: !!ev.cancelled, results: ev.results || {}, turn: ev.id || null,
          usage: ev.usage || null, cost: ev.cost || null, denials: arr(ev.denials), contextWindow: ev.contextWindow || null });
      }
      break;
    case "state": chat.stateSeen = true; chat.state = String(ev.state || ""); chat.closedReason = null; if (chat.state !== "error") chat.gone = false; break;
    case "error": {
      const e = { errKind: String(ev.kind || ""), text: String(ev.text || "") };
      if (e.errKind === "protocol") break;                       // окрема помилка протоколу не фатальна й нічого не малює (контролер пише `console.warn`); хід, що нею закінчився, несе власний `error` у `turn`
      // Помилка з повтору журналу — ІСТОРІЯ: вона не робить розмову `gone` і не ставить чат у живий збій (повтор приходить і для давно вирішених невдач).
      if (e.errKind === "gone" && !ev.replay) chat.gone = true;   // розмову вже не відкрити (транскрипт зник): «Перезапустити» не допоможе, лише «Видалити»
      if (chat.turnOpen) chat.pendingError = e;                 // піде в підсумок ходу
      else push(Object.assign({ kind: "error", replay: !!ev.replay }, e));
      break;
    }
    // Налаштування чату (A2: без `options`, без швидкого режиму). `held` — відкладене до наступного ходу, `pending` — запитане й ще не застосоване; `tools` інтерфейсу не потрібні.
    case "config": chat.config = { sessionId: ev.sessionId || null, model: ev.model || null, mode: ev.mode || null, effort: ev.effort || null, held: obj(ev.held), pending: obj(ev.pending) }; break;
    case "usage": chat.usage = { used: ev.used, size: ev.size, cost: ev.cost || null, rate: ev.rate || null }; break;
    case "commands": chat.commands = arr(ev.commands).filter((c) => c && typeof c.name === "string").map((c) => ({ name: c.name, description: String(c.description || "") })); break;
    case "closed": chat.stateSeen = true; chat.state = "closed"; chat.closedReason = String(ev.reason || "closed"); break;     // `task-moved` — тихе перевідкриття (рядка в чаті нема)
    case "silent": push({ kind: "silent", minutes: ev.minutes | 0, dismissed: false }); break;
    default: break;
  }
  return chat;
}

/**
 * Які частини панелі міняє подія SSE: `chat` (історія), `composer` (кнопки, меню, пачка). Подія, що нічого не малює (`usage`, `title`, `commands`, `plan`),
 * не перемальовує нічого: інакше кожна з них стирала б недообрану картку питання (радіо, свій текст).
 */
const CHAT_EVENTS = new Set(["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "silent", "history", "reset"]);
const COMPOSER_EVENTS = new Set(["turn", "state", "config", "reset", "history", "user"]);
export const partsFor = (type) => [...(CHAT_EVENTS.has(type) ? ["chat"] : []), ...(COMPOSER_EVENTS.has(type) ? ["composer"] : [])];

/** Відновити відкриті картки з рядка чату (`pending`: поля події + `request` і `type`) — після перезавантаження вкладки, `reset` і `history reload`. Ідемпотентно. */
export function seedPending(chat, pending) {
  for (const p of arr(pending)) {
    if (!p || (p.type !== "permission" && p.type !== "ask") || typeof p.request !== "string" || chat.closedReq.has(p.request)) continue;
    applyEvent(chat, Object.assign({}, p));
  }
  return chat;
}

/** Картка запиту «в дорозі»: кнопки зникають одразу (другий клік не шле другий запит), підсумок прийде подією `.done`; `on: false` повертає картку, коли запит не вдався. */
export function markAnswering(chat, type, request, on = true) {
  const row = chat.byId.get(type + ":" + request);
  if (!row) return false;
  if (on) { if (row.answered !== null) return false; row.answered = "pending"; }
  else if (row.answered === "pending") row.answered = null;
  return true;
}

/** Відкриті запити до дизайнера в цьому чаті (картки без відповіді). */
export const openAsks = (chat) => chat.rows.filter((r) => (r.kind === "permission" || r.kind === "ask") && r.answered === null);

/** Ключ підпису рядка черги: чому хід ще не стартував. */
export const queueKey = (turn) => (!turn || turn.state !== "queued" ? null : turn.reason === "task" ? "agmQueueTask" : "agmQueueSlot");

/** Ключ підпису результату піна (`done|question|back|deleted`). */
const RESULT_KEYS = Object.freeze({ done: "agmResDone", question: "agmResQuestion", back: "agmResBack", deleted: "agmResDeleted" });
export const resultKey = (r) => (Object.hasOwn(RESULT_KEYS, r) ? RESULT_KEYS[r] : null);        // `constructor` і подібні — не результат (прототип не годиться)

/** Підсумок ходу для рядка під чатом: скільки пінів у якому результаті. */
export function resultCounts(results) {
  const out = { done: 0, question: 0, back: 0, deleted: 0 };
  for (const v of Object.values(results || {})) if (Object.hasOwn(out, v)) out[v] += 1;
  return out;
}

/** Чи можна відправити: є що слати, рантайм готовий. */
export const canSend = ({ pending = 0, text = "", ready = false, queuedTurn = false }) => !!ready && (pending > 0 || String(text).trim() !== "" || queuedTurn);

/** Піни, що не мають лічитися «очікує агента», коли вони в пачці/ході (щоб Dock-бейдж не брехав). */
export const notWaiting = (pinId, batch) => !!batch && (arr(batch.pending).includes(pinId) || arr(batch.turns).some((t) => arr(t.pins).includes(pinId)));

/** Відкриті запити на всій машині → крапка вкладки задачі та тост фонової задачі. */
export function asksByTask(asks, current) {
  const by = new Map();
  for (const a of arr(asks)) { const k = a.space + "/" + a.task; by.set(k, (by.get(k) || 0) + 1); }
  const cur = current ? current.space + "/" + current.task : null;
  return { dots: [...by.keys()].filter((k) => k !== cur), total: arr(asks).length };
}

/** Скинути картку «Агент мовчить» («Чекати далі»): рядок лишається в історії, кнопки зникають. */
export function dismissSilent(chat) {
  for (const r of chat.rows) if (r.kind === "silent") r.dismissed = true;
  return chat;
}

/** Що агент робить просто зараз: останній інструмент без завершення → `{kind, title, where}`; інакше `null`. */
export function activity(chat) {
  for (let i = chat.rows.length - 1; i >= 0; i--) {
    const r = chat.rows[i];
    if (r.kind === "user" || r.kind === "turnEnd") return null;
    if (r.kind === "tool" && r.status === "in_progress") return { kind: r.tool || "other", title: r.title || "", where: arr(r.locations)[0] || "" };
  }
  return null;
}

/** Рядки чату → блоки показу: службові рядки (інструменти й роздуми) між видимими об'єднуються в один блок «Деталі». */
export function groupRows(rows) {
  const out = [];
  for (const r of arr(rows)) {
    if (r.kind === "tool" || r.kind === "thought") {
      const last = out[out.length - 1];
      if (last && last.kind === "details") last.rows.push(r);
      else out.push({ kind: "details", rows: [r], key: "d" + out.length });
    } else out.push(r);
  }
  return out;
}

/** Текст відмови моста дозволів (`DENY_TEXT` у `bin/deai-permission-mcp.py`): міст не зміг спитати дизайнера, і Claude Code повертає його як помилку інструмента. Хвіст результату (`tail` події `tool`) його несе. */
export const BRIDGE_DENIED_TEXT = "Deai could not ask the designer";
export const bridgeDenied = (row) => !!row && row.kind === "tool" && row.status === "failed" && String(row.tail || "").includes(BRIDGE_DENIED_TEXT);

/** Чат у помилці процесу (адаптер упав) — картка «Перезапустити». Розмова, якої вже нема (`gone`), перезапуску не має: рядок помилки пропонує «Видалити». */
export const crashed = (chat) => chat.state === "error" && !chat.gone;

/** Результати пінів останнього відправленого ходу: `[{id, n, text, result}]` за рядком `user` і `results` кінця ходу. */
export function pinResults(userRow, results) {
  return arr(userRow && userRow.pins).map((p) => ({ id: p.id, n: p.n, text: p.text || "", result: (results || {})[p.id] || null }));
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `node --test tests/agent-chat-model.test.mjs`

Expected: all tests pass, `# fail 0` (the last one is the purity guard).

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" model-text-not-merged model-tool-duplicates model-ask-never-closes model-send-ignores-runtime model-batch-pin-counts-waiting model-asks-include-current model-error-shown-twice model-silent-not-dismissed model-details-not-merged model-activity-ignores-open-tool model-crash-never model-reset-keeps-rows model-history-reload-ignored model-reset-drops-config model-gone-still-crash model-gone-not-cleared model-user-turn-lost model-parts-all-chat model-parts-no-composer model-result-key-proto model-counts-proto model-answering-not-pending model-answering-never-reverts model-seed-dupes model-seed-reopens-closed model-done-forgotten model-replay-error-gone model-protocol-row model-closed-reason-lost model-closed-reason-stays model-config-model-lost model-config-held-shared model-usage-cost-lost model-turn-extras-lost model-commands-ignored model-pre-turn-error-twice model-not-pure model-state-seen-missing model-closed-not-seen
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/agent-chat-model.js tests/agent-chat-model.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): pure chat model for the «Тут» panel" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-chat-model.js tests/agent-chat-model.test.mjs
```

## Task 4: Client with token and stream recovery (`app/agent-client.js`)

**Why.** The UI token lives in `<meta name="deai-ui">` and goes in the `X-Deai-UI` header; the SSE `EventSource` cannot set headers, so it takes the token in the query string. After a canvas restart the token changes, and a NEW token reaches the page only through a NAVIGATION (a page-script `fetch('/app/')` is mode `cors`, so the shell carries no token for it): re-reading the shell cannot help, only a page reload can. So the client takes `onStale`: the first `403 ui-token` calls it once and throws (no second request, B1), and the shell shows ONE DS toast with the action «Оновити сторінку» (`location.reload()`; never an automatic reload, the field may hold text). A stream that ends (`readyState 2`) first probes the light `runtime?busy=1`: on `ui-token` it emits `{type:'stale'}` and stops (a crash card would be a lie: the agent is alive); otherwise it reopens with bounded backoff (1 s doubling to 30 s, at most 8 tries), emitting a local `reset` before every reopen so the controller wipes what it shows and takes the whole ring again (a new `EventSource` cannot send `Last-Event-ID`), and after the last failed try a synthetic `state: error` with `local: true`. A tab that stays hidden for more than 30 s closes the stream and reopens it (with the local `reset`) when it becomes visible again (M7: the browser allows only six connections per address). The reconnect probe is generation-guarded: `park()` bumps a counter, and a probe that was already in flight when the tab parked (and may have been reopened since) finds the counter changed and does nothing, so it can neither open a stream while the client is parked nor leave two live `EventSource`s (rows `client-probe-after-park`, `client-park-keeps-probe`). Every `/api/agent/*` route answers a JSON object, so a `200` without JSON is a failure, `AgentError(status, "bad-body")`, never a success (row `client-ok-without-body`). The client has no `token()` getter: nothing outside it needs the token, and an accessor would only widen its surface. A browser that reconnects by itself (`readyState 0`) keeps `Last-Event-ID`. `EVENT_TYPES` must list every event name the server emits — an `EventSource` silently drops names nobody listens to — and a test parses the A2 sources for them.

**Files:** Create `app/agent-client.js`, `tests/agent-client.test.mjs`.

**Dedicated reviewer:** yes — token handling and reconnect.

- [ ] **Step 1: Write the failing test**


Create `tests/agent-client.test.mjs`:

```js
// Клієнт режиму агента: токен у заголовку, одне повторення після `ui-token`, шляхи задачі й машини, потік SSE.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createClient, AgentError, BACKOFF_BASE_MS, BACKOFF_MAX_MS, MAX_RECONNECTS, HIDDEN_PARK_MS, EVENT_TYPES } from "../app/agent-client.js";

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

function rig(responses, token = "tok-1") {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return responses.shift(); };
  let stale = 0;
  const client = createClient({ fetchFn, EventSourceCtor: FakeES, readToken: () => token, onStale: () => { stale += 1; }, doc: null });
  return { client, calls, stale: () => stale };
}

class FakeES {
  static last = null;
  static all = [];
  constructor(url) { this.url = url; this.handlers = {}; this.closed = false; this.readyState = 1; FakeES.last = this; FakeES.all.push(this); }
  addEventListener(t, f) { this.handlers[t] = f; }
  close() { this.closed = true; }
}

test("запит несе X-Deai-UI, POST — JSON-тіло", async () => {
  const { client, calls } = rig([reply(200, { ok: true, chats: [] })]);
  await client.taskPost("t1", "send", { text: "go" });
  assert.equal(calls[0].url, "/t/t1/api/agent/send");
  assert.equal(calls[0].init.headers["X-Deai-UI"], "tok-1");
  assert.equal(calls[0].init.body, '{"text":"go"}');
});

test("шлях задачі кодує імʼя, шлях машини — без префікса", async () => {
  const { client, calls } = rig([reply(200, { ok: true }), reply(200, { ok: true })]);
  await client.taskGet("a b/c", "batch");
  await client.machineGet("runtime");
  assert.equal(calls[0].url, "/t/a%20b%2Fc/api/agent/batch");
  assert.equal(calls[1].url, "/api/agent/runtime");
});

test("ui-token: `onStale` кличеться один раз, запит НЕ повторюється, помилка — `ui-token` (новий токен дає лише навігація)", async () => {
  const { client, calls, stale } = rig([reply(403, { ok: false, error: "ui-token" }), reply(403, { ok: false, error: "ui-token" })]);
  await assert.rejects(() => client.machineGet("runtime"), (e) => e instanceof AgentError && e.code === "ui-token" && e.status === 403);
  assert.equal(calls.length, 1, "жодного другого запиту");
  assert.equal(stale(), 1);
  await assert.rejects(() => client.taskPost("t", "send", {}), (e) => e.code === "ui-token");
  assert.equal(calls.length, 2, "кожен запит іде один раз");
  assert.equal(stale(), 1, "тост про застарілу сторінку — один, а не по одному на кожен запит");
});

test("чужа відмова (foreign-origin) не веде до `onStale` і не повторюється", async () => {
  const { client, calls, stale } = rig([reply(403, { ok: false, error: "foreign-origin" })]);
  await assert.rejects(() => client.machineGet("runtime"), (e) => e.status === 403 && e.code === "foreign-origin");
  assert.equal(calls.length, 1);
  assert.equal(stale(), 0);
});

test("`onStale`, що кидає виняток, запит не валить: помилка все одно `ui-token`", async () => {
  const client = createClient({ fetchFn: async () => reply(403, { ok: false, error: "ui-token" }), EventSourceCtor: FakeES, readToken: () => "t", onStale: () => { throw new Error("toast"); }, doc: null });
  await assert.rejects(() => client.machineGet("runtime"), (e) => e.code === "ui-token");
});

test("ok:false у тілі з кодом 200 теж помилка з кодом сервера", async () => {
  const { client } = rig([reply(200, { ok: false, error: "busy" })]);
  await assert.rejects(() => client.taskPost("t", "chat", {}), (e) => e.code === "busy");
});

test("потік: токен і чат у рядку запиту, події розібрані, close закриває", () => {
  const { client } = rig([]);
  const got = [];
  const close = client.stream("t1", "a-1", (ev) => got.push(ev));
  const es = FakeES.last;
  assert.equal(es.url, "/t/t1/api/agent/events?chat=a-1&token=tok-1");
  es.handlers.text({ data: '{"type":"text","text":"hi"}' });
  es.handlers.reset({ data: '{"type":"reset"}' });
  es.handlers.history({ data: '{"type":"history","phase":"reload"}' });         // без слухача `history` EventSource ці кадри мовчки губить
  es.handlers.text({ data: "{зіпсовано" });                      // не падає
  assert.deepEqual(got.map((e) => e.type), ["text", "reset", "history"]);
  close();
  assert.equal(es.closed, true);
});

// ── відновлення потоку (F15): токен у рядку запиту, після рестарту канваса 403 закриває EventSource назавжди ──
function streamRig({ probe = () => reply(200, { ok: true, busy: 0 }), doc = null } = {}) {
  FakeES.all = [];
  const timers = [];
  const probes = [];
  let stale = 0;
  const client = createClient({
    fetchFn: async (url) => { probes.push(url); return probe(); }, EventSourceCtor: FakeES, readToken: () => "tok-1", onStale: () => { stale += 1; }, doc,
    setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: (h) => { timers[h].live = false; },
  });
  const got = [];
  const close = client.stream("t1", "a-1", (ev) => got.push(ev));
  const fire = async () => { const t = timers.filter((x) => x.live).pop(); t.live = false; await t.fn(); };
  return { got, close, timers, fire, probes, stale: () => stale };
}

test("потік: закрито назавжди (readyState 2) → легка проба `runtime?busy=1`, локальне reset, новий потік", async () => {
  const r = streamRig();
  const es = FakeES.last;
  es.readyState = 2;
  es.onerror();
  assert.equal(es.closed, true);
  assert.equal(r.timers.length, 1);
  assert.equal(r.timers[0].ms, BACKOFF_BASE_MS);
  await r.fire();
  assert.deepEqual(r.probes, ["/api/agent/runtime?busy=1"], "перед повтором — легка проба, не важка перевірка середовища");
  assert.equal(FakeES.all.length, 2);
  assert.equal(FakeES.last.url, "/t/t1/api/agent/events?chat=a-1&token=tok-1");
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
});

test("потік: проба відповіла `ui-token` → подія `stale`, нових спроб і нового потоку нема (токен застарів, лише перезавантаження допоможе)", async () => {
  const r = streamRig({ probe: () => reply(403, { ok: false, error: "ui-token" }) });
  FakeES.last.readyState = 2; FakeES.last.onerror();
  await r.fire();
  assert.deepEqual(r.got, [{ type: "stale" }], "жодного reset і жодної картки збою");
  assert.equal(FakeES.all.length, 1, "новий потік не відкривається");
  assert.equal(r.timers.filter((x) => x.live).length, 0, "нового таймера повтору нема");
  assert.equal(r.stale(), 1, "`onStale` — один раз (через пробу)");
});

test("потік: проба не дійшла (канвас ще піднімається) → повтор іде далі, як було", async () => {
  const r = streamRig({ probe: () => { throw new TypeError("network"); } });
  FakeES.last.readyState = 2; FakeES.last.onerror();
  await r.fire();
  assert.equal(FakeES.all.length, 2);
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
});

test("потік: readyState 0 — браузер перепідключається сам, ми не втручаємось", () => {
  const r = streamRig();
  FakeES.last.readyState = 0;
  FakeES.last.onerror();
  assert.equal(r.timers.length, 0);
  assert.equal(FakeES.all.length, 1);
});

test("потік: затримка подвоюється до стелі, спроб не більше MAX_RECONNECTS, далі — state error", async () => {
  const r = streamRig();
  const delays = [];
  for (let i = 0; i < MAX_RECONNECTS; i++) {
    FakeES.last.readyState = 2;
    FakeES.last.onerror();
    delays.push(r.timers[r.timers.length - 1].ms);
    await r.fire();
  }
  assert.equal(delays[1], BACKOFF_BASE_MS * 2);
  assert.ok(delays.every((d) => d <= BACKOFF_MAX_MS));
  assert.equal(delays[delays.length - 1], Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (MAX_RECONNECTS - 1)));
  const before = r.timers.length;
  FakeES.last.readyState = 2;
  FakeES.last.onerror();
  assert.equal(r.timers.length, before, "після ліміту нового таймера нема");
  assert.deepEqual(r.got.at(-1), { type: "state", state: "error", local: true });
});

test("потік: успішна подія скидає лічильник спроб", async () => {
  const r = streamRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  await r.fire();
  FakeES.last.handlers.text({ data: '{"type":"text","text":"x"}' });
  FakeES.last.readyState = 2; FakeES.last.onerror();
  assert.equal(r.timers.at(-1).ms, BACKOFF_BASE_MS);
});

test("потік: close() скасовує запланований повтор і не відкриває новий потік", async () => {
  const r = streamRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  r.close();
  assert.equal(r.timers[0].live, false);
  const n = FakeES.all.length;
  await r.timers[0].fn();                                        // навіть якщо таймер таки спрацював
  assert.equal(FakeES.all.length, n);
});


// ── вкладка, прихована довше HIDDEN_PARK_MS, не тримає зʼєднання (браузер дає лише 6 на адресу); видима — відкриває потік знову ──
function fakeDoc(hidden = false) {
  const d = { hidden, fn: null, removed: 0, addEventListener(t, f) { if (t === "visibilitychange") d.fn = f; }, removeEventListener() { d.removed += 1; } };
  return d;
}

test("прихована вкладка: через HIDDEN_PARK_MS потік закрито; видима — потік відкрито знову з локальним reset (оболонка перечитає пачку й острівець)", () => {
  const doc = fakeDoc();
  const r = streamRig({ doc });
  const es = FakeES.last;
  doc.hidden = true; doc.fn();
  assert.equal(r.timers.at(-1).ms, HIDDEN_PARK_MS);
  assert.equal(es.closed, false, "до спливу часу потік живий");
  r.timers.at(-1).live = false; r.timers.at(-1).fn();
  assert.equal(es.closed, true);
  assert.equal(FakeES.all.length, 1);
  doc.hidden = false; doc.fn();
  assert.equal(FakeES.all.length, 2);
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
  assert.equal(FakeES.last.url, "/t/t1/api/agent/events?chat=a-1&token=tok-1");
});

test("прихована вкладка, що повернулась до спливу часу: потік не чіпали, таймер знято", () => {
  const doc = fakeDoc();
  const r = streamRig({ doc });
  doc.hidden = true; doc.fn();
  const t = r.timers.at(-1);
  doc.hidden = false; doc.fn();
  assert.equal(t.live, false);
  assert.equal(FakeES.all.length, 1);
  assert.deepEqual(r.got, []);
});

test("потік відкрито в прихованій вкладці: відлік починається одразу; close() знімає слухача й таймер", () => {
  const doc = fakeDoc(true);
  const r = streamRig({ doc });
  assert.equal(r.timers.at(-1).ms, HIDDEN_PARK_MS);
  r.close();
  assert.equal(doc.removed, 1);
  assert.equal(r.timers.at(-1).live, false);
  assert.equal(FakeES.last.closed, true);
});

test("закритий потік на видимість не реагує", () => {
  const doc = fakeDoc();
  const r = streamRig({ doc });
  r.close();
  doc.hidden = true; doc.fn();
  doc.hidden = false; doc.fn();
  assert.equal(FakeES.all.length, 1);
});

test("кожен тип події, який віддає сервер, має слухача EventSource (кадр без слухача браузер мовчки губить)", () => {
  const src = ["agent_hub.py", "agent_events.py", "agent_routes.py"].map((f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8")).join("\n");
  const sent = new Set([...src.matchAll(/'type': '([a-z.]+)'/g)].map((m) => m[1]));
  for (const t of ["text", "thought", "state", "closed", "permission", "ask", "permission.done", "ask.done"]) sent.add(t);   // ці типи збираються не літералом (`feed`, `_emit`, `typ + '.done'`)
  assert.ok(sent.size >= 15, "розбір джерел знайшов типи: " + [...sent].join());
  assert.deepEqual([...sent].filter((t) => !EVENT_TYPES.includes(t)), []);
  assert.deepEqual(EVENT_TYPES.filter((t) => !sent.has(t) && t !== "reset"), [], "слухач для типу, якого сервер не шле, — це лишній слух: перевірте A2");
});

// ── пробне читання, що ще летить, коли вкладку паркують (I-1): його відповідь не має права відкривати потік ──
function pendingProbeRig() {
  FakeES.all = [];
  const timers = [];
  const doc = fakeDoc();
  let resolveProbe = null;
  let stale = 0;
  const client = createClient({
    fetchFn: () => new Promise((resolve) => { resolveProbe = () => resolve(reply(200, { ok: true, busy: 0 })); }), EventSourceCtor: FakeES, readToken: () => "tok-1", onStale: () => { stale += 1; }, doc,
    setTimer: (fn, ms) => { timers.push({ fn, ms, live: true }); return timers.length - 1; }, clearTimer: (h) => { timers[h].live = false; },
  });
  const got = [];
  const close = client.stream("t1", "a-1", (ev) => got.push(ev));
  const fireLast = () => { const t = timers.filter((x) => x.live).pop(); t.live = false; return t.fn(); };
  return { got, close, doc, timers, fireLast, resolve: () => resolveProbe() };
}

test("пробне читання, що летить, поки вкладку паркують, потоку не відкриває", async () => {
  const r = pendingProbeRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  const retrying = r.fireLast();                                 // таймер повтору спрацював: проба летить
  r.doc.hidden = true; r.doc.fn();
  r.fireLast();                                                  // таймер паркування
  r.resolve();
  await retrying;
  assert.equal(FakeES.all.length, 1, "новий потік не відкрито");
  assert.deepEqual(r.got, [], "після паркування reset не йде");
  assert.ok(FakeES.all.every((e) => e.closed));
});

test("після паркування й повернення вкладки старе пробне читання другого потоку не відкриває", async () => {
  const r = pendingProbeRig();
  FakeES.last.readyState = 2; FakeES.last.onerror();
  const retrying = r.fireLast();
  r.doc.hidden = true; r.doc.fn();
  r.fireLast();
  r.doc.hidden = false; r.doc.fn();
  assert.equal(FakeES.all.length, 2, "повернення відкрило рівно один потік");
  assert.deepEqual(r.got, [{ type: "reset", local: true }]);
  r.resolve();
  await retrying;
  assert.equal(FakeES.all.length, 2, "старе пробне читання нового потоку не відкрило");
  assert.equal(FakeES.all.filter((e) => !e.closed).length, 1);
  assert.deepEqual(r.got, [{ type: "reset", local: true }], "другого reset нема");
});

test("відповідь 200 без JSON — збій `bad-body`, а не успіх", async () => {
  let stale = 0;
  const client = createClient({ fetchFn: async () => ({ status: 200, ok: true, json: async () => { throw new SyntaxError("no json"); } }), EventSourceCtor: FakeES, readToken: () => "t", onStale: () => { stale += 1; }, doc: null });
  await assert.rejects(() => client.machineGet("runtime"), (e) => e instanceof AgentError && e.code === "bad-body" && e.status === 200);
  assert.equal(stale, 0);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-client.test.mjs`

Expected: FAIL (`Cannot find module '../app/agent-client.js'`).

- [ ] **Step 3: Implement**

Create `app/agent-client.js`:

```js
// Клієнт режиму агента: запити з токеном UI, маршрути задачі `/t/<задача>/api/agent/…` і SSE через `EventSource` (заголовків він не вміє — токен іде в рядку запиту).
// Рестарт канваса міняє токен, а новий токен дає лише НАВІГАЦІЯ: скрипт сторінки його з `/app/` не дістає (`fetch` — режим `cors`, оболонка без токена). Тому після
// `403 ui-token` клієнт нічого не повторює, а один раз кличе `onStale` (застосунок показує тост «Оновити сторінку»); автоматично сторінку не перезавантажуємо — у полі може бути текст.
// Чистий: `fetch`, `EventSource`, документ і джерело токена приходять ззовні (`createClient`), тому ні DOM, ні мережі на імпорті.

export class AgentError extends Error {
  constructor(status, code, body) { super(code || `http-${status}`); this.status = status; this.code = code || null; this.body = body || null; }
}

export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 30000;
export const MAX_RECONNECTS = 8;
/** Потік, що пів хвилини лежить у прихованій вкладці, закривається (браузер дає лише 6 зʼєднань на адресу на всі вкладки); видимою вкладка відкриває його знову. */
export const HIDDEN_PARK_MS = 30000;
/** Типи подій, на які `EventSource` має слухачів: кадр типу, якого тут нема, браузер мовчки губить (перевіряє тест проти джерел сервера). */
export const EVENT_TYPES = ["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "config", "usage", "commands", "plan", "silent", "closed", "history", "reset"];   // `title` A2 не шле (назву чату дає хаб рядком чату)

export function createClient({ fetchFn, EventSourceCtor, readToken, onStale = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (h) => clearTimeout(h), doc = typeof document !== "undefined" ? document : null }) {
  const token = readToken();
  let stale = false;

  async function once(method, url, body) {
    const headers = { "X-Deai-UI": token || "" };
    if (method === "POST") headers["Content-Type"] = "application/json";
    const res = await fetchFn(url, { method, headers, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { res, data };
  }

  async function call(method, url, body) {
    const { res, data } = await once(method, url, body);
    if (res.status === 403 && data && data.error === "ui-token") {
      /* канвас перезапустили: токен тепер інший, а новий дістає лише навігація. Повтор запиту нічого б не дав, тож його нема: один раз повідомляємо застосунку. */
      if (!stale) { stale = true; try { onStale(); } catch { /* тост не мусить валити запит */ } }
      throw new AgentError(res.status, "ui-token", data);
    }
    if (!res.ok || (data && data.ok === false)) throw new AgentError(res.status, data && data.error, data);
    if (data === null) throw new AgentError(res.status, "bad-body", null);   // кожен маршрут агента відповідає JSON: порожня чи не-JSON відповідь 200 — це збій, не успіх
    return data;
  }

  const taskUrl = (task, path) => `/t/${encodeURIComponent(task)}/api/agent/${path}`;
  const machineUrl = (path) => `/api/agent/${path}`;

  return {
    taskGet: (task, path) => call("GET", taskUrl(task, path)),
    taskPost: (task, path, body) => call("POST", taskUrl(task, path), body),
    machineGet: (path) => call("GET", machineUrl(path)),
    machinePost: (path, body) => call("POST", machineUrl(path), body),
    /**
     * Потік подій чату. `onEvent(ev)` на кожну подію. `EventSource`, що закрився назавжди (`readyState 2`), відкривається знову (1, 2, 4… до 30 с, не більше
     * `MAX_RECONNECTS` спроб підряд), але СПЕРШУ легке читання `runtime?busy=1`: відмова `ui-token` означає застарілий токен — тоді повторів нема, лише подія
     * `{type: "stale"}` (картка збою тут була б брехнею: агент живий). Новий потік повторює кільце з нуля (`Last-Event-ID` новому `EventSource` задати не можна),
     * тому перед ним іде локальне `reset` — модель чату чиста. Не вдалося — подія `state: error`. Вкладка, прихована довше `HIDDEN_PARK_MS`, потік закриває
     * і відкриває знову, коли знову видима (так само з локальним `reset`: оболонка перечитує пачку й острівець). → `close()`.
     */
    stream(task, chat, onEvent) {
      let es = null, closed = false, tries = 0, timer = null, parked = false, hiddenTimer = null, gen = 0;   // gen — покоління: паркування робить застарілим пробне читання, що ще летить
      const emit = (ev) => { try { onEvent(ev); } catch { /* зіпсований кадр не валить потік */ } };
      const open = () => {
        es = new EventSourceCtor(`${taskUrl(task, "events")}?chat=${encodeURIComponent(chat)}&token=${encodeURIComponent(token || "")}`);
        for (const type of EVENT_TYPES) {
          es.addEventListener(type, (m) => { tries = 0; try { emit(JSON.parse(m.data)); } catch { /* зіпсований кадр */ } });
        }
        es.onerror = () => {
          if (closed || es.readyState !== 2) return;             // 0 = браузер перепідключається сам, із `Last-Event-ID`
          es.close();
          retry();
        };
      };
      const retry = () => {
        if (closed) return;
        if (tries >= MAX_RECONNECTS) { emit({ type: "state", state: "error", local: true }); return; }   // `local`: не подія сервера — потік здався
        const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** tries);
        tries += 1;
        const my = gen;
        timer = setTimer(async () => {
          timer = null;
          if (closed) return;
          try { await call("GET", machineUrl("runtime?busy=1")); } catch (e) {
            if (e && e.code === "ui-token") { if (!closed) emit({ type: "stale" }); return; }   // токен застарів: нове з'єднання знову дістало б 403, лише перезавантаження сторінки допоможе
            /* канвас ще не піднявся: спробуємо далі */
          }
          if (closed || my !== gen) return;   // поки летіло пробне читання, вкладку припаркували (і, може, вже відкрили знову): цей повтор застарів
          emit({ type: "reset", local: true });
          open();
        }, delay);
      };
      const hidden = () => !!(doc && doc.hidden);
      const park = () => {
        hiddenTimer = null;
        if (closed || parked || !hidden()) return;
        parked = true;
        gen += 1;
        if (timer != null) { clearTimer(timer); timer = null; }
        if (es) { es.close(); es = null; }
      };
      const onVisibility = () => {
        if (closed) return;
        if (hidden()) { if (hiddenTimer == null && !parked) hiddenTimer = setTimer(park, HIDDEN_PARK_MS); return; }
        if (hiddenTimer != null) { clearTimer(hiddenTimer); hiddenTimer = null; }
        if (parked) { parked = false; tries = 0; emit({ type: "reset", local: true }); open(); }
      };
      if (doc) doc.addEventListener("visibilitychange", onVisibility);
      open();
      if (hidden()) onVisibility();
      return () => {
        closed = true;
        if (doc) doc.removeEventListener("visibilitychange", onVisibility);
        if (timer != null) clearTimer(timer);
        if (hiddenTimer != null) clearTimer(hiddenTimer);
        if (es) es.close();
      };
    },
  };
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `node --test tests/agent-client.test.mjs`

Expected: all tests pass (including the parity test against `agent_hub.py`, `agent_events.py` and `agent_routes.py`, and the two park tests with a gated probe). `grep -n "\.token()" app tests` finds nothing.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" client-token-not-sent client-never-retries client-stream-no-token client-reconnect-unbounded client-reconnect-no-local-reset client-reconnect-no-backoff-cap client-reconnect-on-connecting client-close-keeps-timer client-history-event-not-listened client-stale-retries client-stale-calls-every-time client-stale-never-calls client-stream-probe-skipped client-stream-stale-silent client-stream-stale-keeps-retrying client-hidden-never-parks client-hidden-parks-at_once client-visible-no-reopen client-visible-no-reset client-visible-keeps-park-timer client-close-keeps-visibility-listener client-title-listened client-probe-after-park client-park-keeps-probe client-ok-without-body
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/agent-client.js tests/agent-client.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): token'd client with bounded stream recovery" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-client.js tests/agent-client.test.mjs
```

## Task 5: Agent text rendering and question answers

**Why.** Agent text is untrusted: it is escaped first and only inline code, fenced blocks and links-as-text are recognised (a link is shown as `label (url)`, never an anchor). `readAnswers` is the pure function behind the question card (F4) and builds `answers` in the exact shape of A1 `agent_policy.build_answers` (the A2 `answer` route hands it through): the keys are `question_0`, `question_1`, … (zero-based), the value of a choice is the option's `value` (the ORIGINAL label that `claude` compares, not the cleaned display label), a free-text «Інше» goes to `<key>_custom`, a single choice carries EXACTLY ONE of the two (a typed text wins over a ticked radio; sending both is `bad-answer`), a multi choice sends the array of values plus an optional custom text, and an unanswered question is omitted — which the server refuses, so `answersComplete` says whether every question has an answer before the request leaves. I3: `snapshotAsks(root)` and `restoreAsks(root, snap)` carry the half-chosen radios, checkboxes and typed custom text across a chat repaint, keyed by request id, question key and value (two cards never share a key). A custom answer is cleaned the way the server's `clean_text` does it before it counts: Unicode `Cc` and `Cf` characters except `\n` and `\t` are dropped, then it is trimmed, so a «Інше» made only of such characters is NOT an answer (`answersComplete` stays false and the card stays unsent instead of the designer getting a generic `bad-answer` error; row `answers-custom-keeps-control-chars`).

**Files:** Create `app/agent-render.js`, `app/agent-answers.js`, `tests/agent-render.test.mjs`, `tests/agent-answers.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests**


Create `tests/agent-render.test.mjs`:

````js
// Рендерер тексту агента: абзаци, списки, код, посилання текстом — і жодного HTML з вхідного тексту.
import assert from "node:assert/strict";
import test from "node:test";
import { renderText } from "../app/agent-render.js";

test("порожній і пробільний текст — нічого", () => {
  assert.equal(renderText(""), "");
  assert.equal(renderText("  \n "), "");
  assert.equal(renderText(null), "");
});

test("абзаци розділені порожнім рядком, переноси всередині — <br>", () => {
  assert.equal(renderText("a\nb\n\nc"), '<p class="agc-p">a<br>b</p><p class="agc-p">c</p>');
});

test("маркований і нумерований списки", () => {
  assert.equal(renderText("- one\n- two"), '<ul class="agc-list"><li>one</li><li>two</li></ul>');
  assert.equal(renderText("1. one\n2) two"), '<ol class="agc-list"><li>one</li><li>two</li></ol>');
});

test("змішаний блок із дефісами й рядком без дефіса — абзац, не список", () => {
  assert.match(renderText("- one\ntwo"), /^<p class="agc-p">/);
});

test("рядковий код екранується і не розбирається далі", () => {
  assert.equal(renderText("use `<b>x</b>` now"), '<p class="agc-p">use <code class="agc-code">&lt;b&gt;x&lt;/b&gt;</code> now</p>');
});

test("блок коду зберігає вміст і не розбирає розмітку всередині", () => {
  assert.equal(renderText("```js\nlet a = '<i>';\n```"), `<pre class="agc-pre"><code>let a = '&lt;i&gt;';</code></pre>`);
});

test("посилання — лише текстом: ні <a>, ні href", () => {
  const out = renderText("see [docs](https://example.com/x?a=1&b=2) now");
  assert.equal(out, '<p class="agc-p">see docs (https://example.com/x?a=1&amp;b=2) now</p>');
  assert.doesNotMatch(out, /<a[\s>]|href=/i);
});

test("javascript: і data: адреси теж лише текст", () => {
  const out = renderText("[x](javascript:alert(1)) [y](data:text/html;base64,AAAA)");
  assert.doesNotMatch(out, /<a[\s>]|href=|<script/i);
});

test("XSS: теги, атрибути, SVG, обробники — усе екрановано", () => {
  const evil = '<img src=x onerror=alert(1)><script>alert(2)</script><svg onload=alert(3)> "quoted" \'single\'';
  const out = renderText(evil);
  assert.doesNotMatch(out, /<img|<script|<svg/i);
  assert.match(out, /&lt;img/);
  for (const bad of ["- " + evil, "1. " + evil, "`" + evil + "`", "```\n" + evil + "\n```", "[" + evil + "](http://x)"]) {
    assert.doesNotMatch(renderText(bad), /<(img|script|svg)/i, bad);
  }
});

test("незакритий блок коду й незакритий бектік не падають і не гублять текст", () => {
  assert.match(renderText("```\nopen"), /open/);
  assert.match(renderText("a `open"), /a `open/);
});

test("текст до й після блоку коду зберігається", () => {
  const out = renderText("before\n\n```\ncode\n```\n\nafter");
  assert.match(out, /^<p class="agc-p">before<\/p><pre/);
  assert.match(out, /<\/pre><p class="agc-p">after<\/p>$/);
});
````

Create `tests/agent-answers.test.mjs`:

```js
// Відповіді картки питання: вільний текст у `<ключ>_custom`, невибране не йде, множинний вибір — масивом.
import assert from "node:assert/strict";
import test from "node:test";
import { answerOf, answersComplete, readAnswers, snapshotAsks, restoreAsks } from "../app/agent-answers.js";

test("вибір одного: РІВНО одне з двох (A1 `build_answers`): значення варіанта або власний текст у `<ключ>_custom`; вписаний текст перемагає позначений радіо", () => {
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: ["a"], custom: "" }), { q0: "a" });
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: ["a"], custom: "  my own " }), { q0_custom: "my own" }, "обидва разом сервер відхилив би (`bad-answer`)");
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: [], custom: "only text" }), { q0_custom: "only text" });
});

test("множинний вибір: масив значень + власний текст разом (A1 дописує «Інше» до підписів)", () => {
  assert.deepEqual(answerOf({ key: "question_1", multi: true, selected: ["h", "f"], custom: "ще й це" }), { question_1: ["h", "f"], question_1_custom: "ще й це" });
  assert.deepEqual(answerOf({ key: "question_1", multi: true, selected: [], custom: "лише своє" }), { question_1_custom: "лише своє" });
});

test("значення поля — ПЕРВІСНИЙ підпис варіанта (`value`), а не очищений `label`: відповідь іде тим, що звіряє claude", () => {
  const card = { querySelectorAll: () => [{ dataset: { key: "question_0", multi: "0" }, querySelectorAll: () => [{ value: "Round\u202e (rec.)" }], querySelector: () => null }] };
  assert.deepEqual(readAnswers(card), { question_0: "Round\u202e (rec.)" });
});

test("answersComplete: кожне питання має вибір чи власний текст; порожні питання сервер відхилив би", () => {
  const qs = [{ key: "question_0" }, { key: "question_1" }];
  assert.equal(answersComplete(qs, { question_0: "a", question_1_custom: "x" }), true);
  assert.equal(answersComplete(qs, { question_0: "a" }), false);
  assert.equal(answersComplete(qs, { question_0: "a", question_1: [] }), false, "порожній масив — не відповідь");
  assert.equal(answersComplete([], {}), false, "питань нема — відповідати нічого");
  assert.equal(answersComplete(null, {}), false);
});

test("нічого не вибрано й тексту нема — питання в тілі немає (а не порожній рядок)", () => {
  assert.deepEqual(answerOf({ key: "q0", multi: false, selected: [], custom: "" }), {});
  assert.deepEqual(answerOf({ key: "q0", multi: true, selected: [], custom: "   " }), {});
});

test("множинний вибір — масив; одиночний бере перше значення", () => {
  assert.deepEqual(answerOf({ key: "q1", multi: true, selected: ["h", "f"] }), { q1: ["h", "f"] });
  assert.deepEqual(answerOf({ key: "q1", multi: false, selected: ["h", "f"] }), { q1: "h" });
});

// підробне дерево: лише те, що читає `readAnswers`
const fs = (key, multi, values, custom) => ({
  dataset: { key, multi: multi ? "1" : "0" },
  querySelectorAll: () => values.map((v) => ({ value: v })),
  querySelector: () => (custom === undefined ? null : { value: custom }),
});

test("readAnswers збирає всі набори картки", () => {
  const card = { querySelectorAll: () => [fs("question_0", false, ["ghost"], "but round"), fs("question_1", true, ["header"]), fs("question_2", false, [], "")] };
  assert.deepEqual(readAnswers(card), { question_0_custom: "but round", question_1: ["header"] }, "питання 0: вписаний текст перемагає позначене");
  assert.deepEqual(readAnswers(null), {});
});

// підробне дерево для знімка: картка → набори → поля
const inp = (value, checked = false) => ({ value, checked });
const set = (key, inputs, custom = null) => ({ dataset: { key }, querySelectorAll: () => inputs, querySelector: () => custom });
const ask = (request, sets) => ({ dataset: { request }, querySelectorAll: () => sets });
const tree = (cards) => ({ querySelectorAll: () => cards });

test("знімок і відновлення: вибране й вписане переживають перемальовку; картки двох запитів не плутаються", () => {
  const before = tree([
    ask("r1", [set("question_0", [inp("a", true), inp("b")], { value: "my own" }), set("question_1", [inp("x", true), inp("y", true)])]),
    ask("r2", [set("question_0", [inp("a"), inp("b", true)], { value: "" })]),
  ]);
  const snap = snapshotAsks(before);
  assert.deepEqual(snap, { "r1|question_0|v|a": true, "r1|question_0|c": "my own", "r1|question_1|v|x": true, "r1|question_1|v|y": true, "r2|question_0|v|b": true });
  const fresh = [[inp("a"), inp("b")], [inp("x"), inp("y")], [inp("a"), inp("b")]];
  const custom = { value: "" };
  restoreAsks(tree([ask("r1", [set("question_0", fresh[0], custom), set("question_1", fresh[1])]), ask("r2", [set("question_0", fresh[2], { value: "" })])]), snap);
  assert.deepEqual(fresh.map((l) => l.map((i) => i.checked)), [[true, false], [true, true], [false, true]]);
  assert.equal(custom.value, "my own");
});

test("знімок без дерева, без карток чи без знімка не падає й нічого не міняє", () => {
  assert.deepEqual(snapshotAsks(null), {});
  assert.deepEqual(snapshotAsks(tree([])), {});
  const i = inp("a");
  assert.doesNotThrow(() => restoreAsks(tree([ask("r1", [set("q", [i])])]), null));
  restoreAsks(null, {});
  assert.equal(i.checked, false);
});

test("власний текст із самих керівних і форматних знаків — не відповідь (як `clean_text` сервера: без Cc/Cf, крім \\n і \\t)", () => {
  assert.deepEqual(answerOf({ key: "q", multi: false, selected: [], custom: "‮​ " }), {});
  assert.equal(answersComplete([{ key: "q" }], answerOf({ key: "q", multi: false, selected: [], custom: "‮​ " })), false);
  assert.deepEqual(answerOf({ key: "q", multi: false, selected: [], custom: " ‮так " }), { q_custom: "так" });
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `node --test tests/agent-render.test.mjs tests/agent-answers.test.mjs`

Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

Create `app/agent-render.js`:

````js
// Мінімальний власний рендерер тексту агента (спека, рішення 11): абзаци, списки, рядковий і блоковий код, посилання ЛИШЕ текстом.
// Вихід агента — ненадійний текст: УСЕ екрануємо до розмітки, жодного HTML із вхідного тексту, жодного `<a>`, жодних `href`/`src`.
// Бібліотек Markdown нема (етап A). Чистий модуль: ні DOM, ні мережі.
import { esc } from "./esc.js";

const FENCE = /^```[^\n`]*\n([\s\S]*?)\n?```$/;

/** Рядкова розмітка вже ЕКРАНОВАНОГО тексту: `код` і посилання `[підпис](адреса)` як «підпис (адреса)» простим текстом. */
function inline(raw) {
  let out = "";
  let i = 0;
  while (i < raw.length) {
    const tick = raw.indexOf("`", i);
    if (tick < 0) { out += links(raw.slice(i)); break; }
    const end = raw.indexOf("`", tick + 1);
    if (end < 0) { out += links(raw.slice(i)); break; }
    out += links(raw.slice(i, tick)) + `<code class="agc-code">${esc(raw.slice(tick + 1, end))}</code>`;
    i = end + 1;
  }
  return out;
}

function links(raw) {
  return esc(raw).replace(/\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g, (_m, label, url) => `${label} (${url})`);
}

/** Текст агента → безпечний HTML. Абзаци розділені порожнім рядком; рядки з `- `, `* ` чи `1. ` — список; блок ``` — код. */
export function renderText(text) {
  const src = String(text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!src) return "";
  // блоки коду вирізаємо першими: їхній вміст не розбирається далі
  const parts = [];
  let rest = src;
  for (;;) {
    const open = rest.indexOf("```");
    if (open < 0) { parts.push({ t: "md", s: rest }); break; }
    const close = rest.indexOf("```", open + 3);
    if (close < 0) { parts.push({ t: "md", s: rest }); break; }
    if (open > 0) parts.push({ t: "md", s: rest.slice(0, open) });
    parts.push({ t: "code", s: rest.slice(open, close + 3) });
    rest = rest.slice(close + 3);
    if (!rest.trim()) break;
  }
  return parts.map((p) => (p.t === "code" ? codeBlock(p.s) : paragraphs(p.s))).join("");
}

function codeBlock(block) {
  const m = FENCE.exec(block);
  return `<pre class="agc-pre"><code>${esc(m ? m[1] : block.replace(/^```|```$/g, ""))}</code></pre>`;
}

function paragraphs(md) {
  return md.split(/\n{2,}/).map((chunk) => {
    const lines = chunk.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) return "";
    const bullet = lines.every((l) => /^\s*[-*]\s+\S/.test(l));
    const numbered = lines.every((l) => /^\s*\d+[.)]\s+\S/.test(l));
    if (bullet || numbered) {
      const tag = bullet ? "ul" : "ol";
      return `<${tag} class="agc-list">` + lines.map((l) => `<li>${inline(l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ""))}</li>`).join("") + `</${tag}>`;
    }
    return `<p class="agc-p">${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
````

Create `app/agent-answers.js`:

```js
// Відповіді картки питання → тіло `answer` для сервера. Чистий: читає лише `querySelectorAll`, `dataset`, `value`, `checked` переданої картки,
// тож перевіряється підробним деревом. Правило сервера (`agent_policy.build_answer`): значення — лише з перелічених варіантів, вільний текст — у полі
// `<ключ>_custom`, невибране питання в тіло НЕ потрапляє.
const FIELD = "fieldset[data-key]";

/** Один набір полів: `{key, multi, selected:[…значення], custom}` → частина тіла. */
export function answerOf({ key, multi, selected, custom }) {
  const out = {};
  const sel = (selected || []).filter((v) => typeof v === "string" && v !== "");
  const text = typeof custom === "string" ? custom.replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === "\n" || ch === "\t" ? ch : "")).trim() : "";   // як `clean_text` сервера: без керівних і форматних знаків (крім \n і \t) — інакше «Інше» з самих таких знаків пройшло б тут і впало б там `bad-answer`
  // одиночний вибір — РІВНО одне з двох (A1 `build_answers`): вписаний текст — явна відповідь, тож він перемагає позначений радіо; багатовибір — обидва
  if (sel.length && !(text && !multi)) out[key] = multi ? sel : sel[0];
  if (text) out[key + "_custom"] = text;
  return out;
}

/** Чи кожне питання картки має відповідь (варіант або власний текст): сервер питання без відповіді відхиляє (`bad-answer`), тож без цього запит не йде. */
export function answersComplete(questions, body) {
  if (!Array.isArray(questions) || !questions.length || !body) return false;
  return questions.every((q) => {
    const v = body[q.key];
    return (Array.isArray(v) ? v.length > 0 : typeof v === "string" && v !== "") || (typeof body[q.key + "_custom"] === "string" && body[q.key + "_custom"] !== "");
  });
}

/** Усі набори картки питання. */
export function readAnswers(card) {
  const body = {};
  if (!card || typeof card.querySelectorAll !== "function") return body;
  for (const fs of card.querySelectorAll(FIELD)) {
    const selected = [...fs.querySelectorAll("input:checked")].map((i) => i.value);
    const c = fs.querySelector(".agc-custom");
    Object.assign(body, answerOf({ key: fs.dataset.key, multi: fs.dataset.multi === "1", selected, custom: c ? c.value : "" }));
  }
  return body;
}

/**
 * Недообрані відповіді ВСІХ карток питань у `root` (чат): `{ "<запит>|<ключ>|v|<значення>": true, "<запит>|<ключ>|c": "<свій текст>" }`. Чат перемальовується цілим,
 * тож без цього вибір радіо чи вписаний текст зникав би з будь-якою подією. Ключ несе id запиту: картки двох запитів не плутаються.
 */
const OPT = 'input[type="radio"],input[type="checkbox"]';
export function snapshotAsks(root) {
  const snap = {};
  if (!root || typeof root.querySelectorAll !== "function") return snap;
  for (const card of root.querySelectorAll(".agc-card--ask")) {
    for (const fs of card.querySelectorAll(FIELD)) {
      const base = `${card.dataset.request}|${fs.dataset.key}`;
      for (const i of fs.querySelectorAll(OPT)) if (i.checked) snap[`${base}|v|${i.value}`] = true;
      const c = fs.querySelector(".agc-custom");
      if (c && c.value) snap[`${base}|c`] = c.value;
    }
  }
  return snap;
}

/** Повернути знімок `snapshotAsks` у свіжо намальовані картки (їхній ключ — той самий запит, ключ питання й значення). */
export function restoreAsks(root, snap) {
  if (!root || typeof root.querySelectorAll !== "function" || !snap) return;
  for (const card of root.querySelectorAll(".agc-card--ask")) {
    for (const fs of card.querySelectorAll(FIELD)) {
      const base = `${card.dataset.request}|${fs.dataset.key}`;
      for (const i of fs.querySelectorAll(OPT)) if (snap[`${base}|v|${i.value}`] === true) i.checked = true;
      const c = fs.querySelector(".agc-custom");
      if (c && typeof snap[`${base}|c`] === "string") c.value = snap[`${base}|c`];
    }
  }
}
```

- [ ] **Step 4: Run them and watch them pass**

Run: `node --test tests/agent-render.test.mjs tests/agent-answers.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" render-text-unescaped render-inline-code-unescaped render-link-becomes-anchor render-block-unescaped answers-custom-into-main-key answers-single-both answers-multi-no-custom answers-incomplete-ok answers-unselected-sent answers-snapshot-ignores-checked answers-restore-no-custom answers-restore-no-checked answers-snapshot-key-no-request answers-custom-keeps-control-chars
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/agent-render.js app/agent-answers.js tests/agent-render.test.mjs tests/agent-answers.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): safe agent text rendering and question answers" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-render.js app/agent-answers.js tests/agent-render.test.mjs tests/agent-answers.test.mjs
```

## Task 6: Views (`app/agent-views.js`)

**Why.** All markup is pure and escapes every datum. What the tests pin down:
- Config menus follow the A2 `config` event `{sessionId, model, mode, effort, held, pending, tools}` — there is no `options` list, no `title` event and no fast mode, and `config.tools` is ignored. The model list is a short table kept in Deai (`MODELS`: the display names of the spec with the `--model` aliases `opus`, `fable`, `sonnet`, `haiku`; no id is invented here — the aliases `sonnet`, `haiku` and `opus` appear in the A1/A2 tests, `fable` is the spec's name and is a hand check of A9's contract test), the effort values are the `--effort` values of the spec (`low`, `medium`, `high`, `xhigh`, `max`; «default» cannot be set through the route, which wants a string value) as their own section, and the modes are the UI modes of `agent_policy` (`manual`, `acceptEdits`, `plan`, `auto`) labelled through `t()` («Питати / Правки / План / Авто»; `bypass` is never offered). A value the user changed during a turn (`held`) or that waits for the next spawn (`pending` different from the applied one) shows as the new value marked «з наступного ходу».
- The runtime card has only what the stream-json runtime can say: A1 `snapshot` `{state, ready, claude, auth, warning?, reason?, seam?}` plus the A2 fields `busy` (running plus queued turns) and `idleUpdate` (A4's). It shows: `no-claude` (not found), `error` (claude is found but does not start; with `reason: 'platform'` — Windows — its own sentence and no button), the login state (`auth.state`: logged in, logged out with the sentence «Відкрийте термінал і виконайте» + `claude auth login` in a code chip + a copy button, or `unknown` — «not checked», never «not logged in»), and the busy line when `busy` is above zero. `seam: true` (the test seam is active) shows NO text: the card gets `data-seam="1"` and the controller writes one `console.warn` per page load. There is no node, adapter or install row, button or sentence (carry-over 3, 4, 10 are obsolete). A failed first read shows its own card with «Перевірити знову» (I11).
- «Тут» is never disabled (carry-over 1): `waysHTML` has no readiness input; the controller puts the runtime card in place of the chat and the composer. The status segment draws DS badges next to «Відкриті», «В роботі» and «Готові» (I9, spec A7; the segment gained a `badge` item field, zero draws nothing). The «Авто» mode leaves a permanent quiet mark on the mode button (`data-agm-mode="auto"`, I9), a value held for the next turn is marked «з наступного ходу» (I9, spec A8a), the limit, billing and `task-missing` errors have their own sentences (I9, spec A8), a queued turn that waits for another chat names it (carry-over 8), and the edited pin's row in a running turn says «змінено після відправки» (carry-over 5).
- I8: the text of an `error` event is never printed for `process`, `protocol` or `gone`; the sentence stands by the error kind (`own()` lookups: an unknown or prototype key falls back to the generic sentence), and every kind of A1 `ERROR_KINDS` plus A2's `task-missing` has one. A standalone `protocol` error is non-fatal: no row (the controller writes a `console.warn`), and a `gone` row that came from the journal replay is history, so it has no «Видалити». A tool called `mcp__…`, `server.tool` or `server-tool` is shown as the action word only. Every radio group has a name unique per card (`agc-q-<request>-<i>`), a chip's text is capped, and a card whose answer is on its way is rendered without buttons.
- J4 (spec A8: «the chat shows it»): when the permission bridge could not ask the designer, Claude Code returns the denial as the result of the tool, which would otherwise be visible only inside the folded «Деталі». `chatHTML` draws ONE visible line `agmBridgeDenied` («Deai не зміг запитати вас про дозвіл», an `agc-turn--err` alert) per turn, right after the first «Деталі» block of that turn that holds a failed tool row with the denial text (`bridgeDenied`, Task 3); a new `user` row starts a new turn, a non-failed row or a row without the text draws nothing (rows `views-bridge-denied-missing`, `-any-status`, `-per-block`, `-no-turn-reset`).
- The composer is `replyFieldHTML` (no placeholder, `aria-label` only), the batch as `chipHTML` with × (`data-agm-act="batch-remove"`), the send button with the batch count INSIDE it («↑ N»), Stop beside send while a turn runs, send queues the next batch, and the «Наступна пачка · N» row with × (`queue-cancel`); a hook beat from an external agent adds a tooltip warning, it never blocks.
- Permission cards show only the buttons the card offers (A1 `options` is a list of strings: `allow_once`, `allow_always`, `reject_once` → «Дозволити», «Завжди для цього», «Відхилити»; «Завжди» means every call of that tool and carries no caption about a path scope). «Завжди» is hidden for `ExitPlanMode` (A1 `NEVER_ALWAYS`) and when the human cannot see the whole call (`truncated` or `overflow`). `full` (the command, the address, the input JSON of an `other` tool, or the plan text of `ExitPlanMode`) is behind a DS expander, escaped (F19): «Показати всю команду» for a command or an address, «Показати все» for `other`. Question cards read through `readAnswers` (the option `value` is the original label that `claude` compares) and the card says it is not ready until every question has an answer.
- «Працює…» with the current activity in words, «Деталі» (tools and thoughts, no raw `server.tool` names), per-pin results as numbered bubbles with «Повторити» only for pins that came back, the silence card («Зупинити» / «Чекати далі»), the crash card («Перезапустити») and, for a conversation that is gone, an error row with «Видалити» instead; one failure renders once.

**Files:** Create `app/agent-views.js`, `tests/agent-views.test.mjs`; Modify `app/ds-segment.js` and `tests/ds-segment.test.mjs` (the `badge` item field, Edits 29, 30 and 30a).

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing test**


Create `tests/agent-views.test.mjs`:

```js
// Розмітка режиму агента: екранування, режими без bypass, кнопки дозволів лише за запропонованими видами, композер, черга, середовище,
// «Працює…», «Деталі», результати по пінах, мовчання, збій. Налаштування — у формі події `config` (A2): {sessionId, model, mode, effort, held, pending}.
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import {
  UI_MODES, MODELS, EFFORTS, LOGIN_CMD, errorText, errorLineHTML, runtimeRowHTML, loadFailedHTML, waysHTML, statusHTML, modelMenuHTML, modeMenuHTML, chipsHTML, composerHTML, queueRowHTML,
  permissionCardHTML, askCardHTML, workingHTML, detailsHTML, turnEndHTML, silentCardHTML, crashCardHTML, messageHTML, chatHTML,
} from "../app/agent-views.js";
import { newChat, applyEvent } from "../app/agent-chat-model.js";

setLang("en");
const EVIL = '<img src=x onerror=alert(1)>"\'';
const clean = (html) => { assert.doesNotMatch(html, /<img/i); return html; };
const DISABLED_SEND = /disabled[^>]*data-agm-act="send"|data-agm-act="send"[^>]*disabled/;

// подія A2 `config`: що застосовано (model, mode, effort), що відкладено на наступний хід (`held`) і що чекає наступного запуску процесу (`pending`)
const CONFIG = { sessionId: "s1", model: "opus", mode: "plan", effort: "high", held: {}, pending: {}, tools: ["Bash"] };
const cfg = (patch) => ({ ...CONFIG, ...patch });

// знімок A1 `Runtime.snapshot()` (+ A2 `busy`): {state, ready, claude:{found,path,version,tested}, auth:{state,method}, reason?, seam?}
const SNAP = (state, extra = {}) => ({
  state, ready: state === "ready", claude: { found: state !== "no-claude", path: "/x/claude", version: "2.1.0", tested: "2.1.0" },
  auth: { state: state === "not-logged-in" ? "logged-out" : "logged-in", method: null }, ...extra,
});

test("середовище: кожен стан A1 має свій підпис і дію (claude не знайдено, не запускається, платформа, не увійшли, готово)", () => {
  const ok = runtimeRowHTML(SNAP("ready"));
  assert.match(ok, /Ready/); assert.match(ok, /2\.1\.0/); assert.match(ok, /you are signed in/); assert.match(ok, /rt-recheck/);
  const nc = runtimeRowHTML(SNAP("no-claude"));
  assert.match(nc, /Claude Code was not found/); assert.match(nc, /rt-recheck/);
  const bad = runtimeRowHTML(SNAP("error"));
  assert.match(bad, /Claude Code does not start/); assert.match(bad, /rt-recheck/);
  const win = runtimeRowHTML(SNAP("error", { reason: "platform" }));
  assert.match(win, /not available on this system/); assert.doesNotMatch(win, /does not start/); assert.doesNotMatch(win, /data-agm-act/, "на цій системі перевіряти знову нічого");
  assert.match(runtimeRowHTML(SNAP("not-logged-in")), /sign in to your account/);
});

test("середовище: ні вузла, ні адаптера, ні встановлення (carry-over 3, 4, 10 застаріли): жодного такого рядка, кнопки чи дії", () => {
  for (const s of ["ready", "no-claude", "error", "not-logged-in", "no-node", "installing", "needs-update", "not-installed"]) {
    const h = runtimeRowHTML({ ...SNAP(s), adapter: { error: "no-pin", version: "0.1" } });
    assert.doesNotMatch(h, /rt-install|adapter|Node\.js|Install|Update|Retry|npm/i, s);
  }
});

test("середовище: картка НІКОЛИ не друкує сирий текст знімка: `warning`, `error.text`, шлях до `claude` (F-11); лише підписи `t()` і рядок версії", () => {
  const h = runtimeRowHTML({ state: "ready", ready: true, warning: "RAW-WARNING <img src=x onerror=1>", error: { text: "RAW-ERROR" }, claude: { found: true, path: "/opt/secret/bin/claude", version: "9.9.9" },
    auth: { state: "logged-in", method: "RAW-METHOD" } });
  assert.match(h, /9\.9\.9/, "версію показуємо");
  assert.doesNotMatch(h, /RAW-WARNING|RAW-ERROR|RAW-METHOD|\/opt\/secret|<img/, "сирого тексту й шляху нема");
  const e = runtimeRowHTML({ state: "error", ready: false, warning: "RAW-WARNING", error: { text: "RAW-ERROR" }, claude: { found: true, path: "/opt/secret/bin/claude" } });
  assert.doesNotMatch(e, /RAW-WARNING|RAW-ERROR|\/opt\/secret/);
});

test("середовище: вхід невідомий (`auth.state: unknown`) — «не перевірено», а НЕ «не увійшли»; вхід є — «ви ввійшли»; вийшли — команда з копіюванням", () => {
  const unknown = runtimeRowHTML(SNAP("ready", { auth: { state: "unknown", method: null } }));
  assert.match(unknown, /sign-in not checked/); assert.doesNotMatch(unknown, /sign in to your account|rt-copy|claude auth login/);
  const out = runtimeRowHTML(SNAP("ready", { auth: { state: "logged-out", method: null } }));
  assert.match(out, /sign in to your account/); assert.match(out, /rt-copy/);
  assert.doesNotMatch(runtimeRowHTML(SNAP("ready")), /sign-in not checked|rt-copy/);
});

test("середовище: рядок зайнятості — лише коли ходи йдуть (`busy` > 0); без числа чи з нулем його нема", () => {
  assert.match(runtimeRowHTML(SNAP("ready", { busy: 2 })), /Agents are working right now: 2/);
  for (const busy of [0, undefined, null, -1, "x"]) assert.doesNotMatch(runtimeRowHTML(SNAP("ready", { busy })), /working right now|agc-rt__busy/, String(busy));
});

test("середовище: шов `seam` не має видимого тексту — лише `data-seam` на картці; решта розмітки та сама", () => {
  const seam = runtimeRowHTML(SNAP("ready", { seam: true }));
  assert.match(seam, /<div class="agc-rt" data-state="ready" data-seam="1">/);
  assert.equal(seam.replace(' data-seam="1"', ""), runtimeRowHTML(SNAP("ready")));
  assert.doesNotMatch(runtimeRowHTML(SNAP("ready")), /data-seam/); assert.doesNotMatch(runtimeRowHTML(SNAP("ready", { seam: false })), /data-seam/);
});

test("середовище: «не увійшли» — речення з командою `claude auth login` і кнопка «Скопіювати команду»; інші стани її не мають", () => {
  const h = runtimeRowHTML(SNAP("not-logged-in"));
  assert.match(h, /Open a terminal and run <code class="agc-code">claude auth login<\/code>/);
  assert.equal(LOGIN_CMD, "claude auth login");
  assert.match(h, /data-agm-act="rt-copy"[^>]*>[^]*Copy the command|Copy the command[^]*data-agm-act="rt-copy"/);
  assert.match(h, /rt-recheck/);
  for (const s of ["ready", "no-claude", "error"]) assert.doesNotMatch(runtimeRowHTML(SNAP(s)), /rt-copy|claude auth login/, s);
});

test("початкове читання не вдалось: один рядок помилки й «Перевірити знову», без сирого коду", () => {
  const h = loadFailedHTML();
  assert.match(h, /The action failed/); assert.match(h, /data-agm-act="rt-recheck"/); assert.match(h, /role="alert"/);
});

test("середовище: невідомий і ворожий стан не падають і не друкують себе", () => {
  assert.match(runtimeRowHTML(null), /State unknown/);
  clean(runtimeRowHTML({ state: EVIL }));
  assert.match(runtimeRowHTML({ state: EVIL }), /State unknown/);
  for (const k of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {          // M1: імена з прототипу не ключі
    assert.doesNotThrow(() => runtimeRowHTML({ state: k }), k);
    assert.match(runtimeRowHTML({ state: k }), /State unknown/, k);
  }
  assert.doesNotThrow(() => runtimeRowHTML({ state: "ready", auth: 5, claude: "x" }));
});

test("вкладки способу: «Тут» обирається завжди (середовище не готове — картка замість чату), без вимкнених пунктів і пояснень", () => {
  for (const html of [waysHTML({ way: "outside" }), waysHTML({ way: "inside" }), waysHTML({ way: "outside", ready: false })]) {
    assert.doesNotMatch(html, /disabled/); assert.doesNotMatch(html, /not ready|ds-seg__why/);
    assert.match(html, /data-value="inside"/); assert.match(html, /data-value="outside"/);
  }
  assert.match(waysHTML({ way: "inside" }), /aria-checked="true"[^>]*data-value="inside"/);
});

test("смуга статусів: Чат · Відкриті · В роботі · Готові; число — бейджем ДС, лише коли не нуль", () => {
  const h = statusHTML({ tab: "open", counts: { open: 3, work: 0, done: 12 } });
  for (const w of ["Chat", "<span>Open</span>", "<span>In progress</span>", "<span>Done</span>"]) assert.ok(h.includes(w), w);
  assert.match(h, /<span>Open<\/span><span class="ds-badge ds-badge--sm">3<\/span>/);
  assert.match(h, /<span>Done<\/span><span class="ds-badge ds-badge--sm">12<\/span>/);
  assert.equal((h.match(/class="ds-badge /g) || []).length, 2, "лише два бейджі: «В роботі» й «Чат» нуля не малюють");
  assert.doesNotMatch(h, /In progress<\/span><span class="ds-badge/);
  assert.match(h, /aria-checked="true"[^>]*data-value="open"/);
});

test("таблиця моделей лежить у Deai (не береться з потоку): імена зі спеки, значення — псевдоніми `--model`; зусилля — значення `--effort` без «default», якого маршрут не прийме", () => {
  assert.deepEqual(MODELS.map((m) => m.id), ["opus", "fable", "sonnet", "haiku"]);
  assert.deepEqual(MODELS.map((m) => m.name), ["Opus 5.5", "Fable 5.2", "Sonnet 5.5", "Haiku 5.5"]);
  assert.deepEqual([...EFFORTS], ["low", "medium", "high", "xhigh", "max"]);
});

test("меню моделі: на кнопці коротке імʼя поточної моделі; усередині секції «Модель» і «Зусилля»; галочки з `config`; швидкого режиму нема", () => {
  const h = modelMenuHTML(CONFIG);
  assert.match(h, /<span class="ds-btn__label">Opus 5\.5<\/span>/);
  assert.match(h, /Model<\/div>/); assert.match(h, /Effort<\/div>/);
  assert.match(h, /aria-checked="true"[^>]*data-config="model" data-value="opus"/);
  assert.match(h, /aria-checked="true"[^>]*data-config="effort" data-value="high"/);
  assert.match(h, /aria-checked="false"[^>]*data-config="model" data-value="sonnet"/);
  for (const v of ["fable", "haiku"]) assert.match(h, new RegExp(`data-config="model" data-value="${v}"`));
  for (const v of ["low", "medium", "xhigh", "max"]) assert.match(h, new RegExp(`data-config="effort" data-value="${v}"`));
  assert.match(h, />Extra high</);
  assert.doesNotMatch(h, /Fast|fast|ultracode/i, "швидкого режиму в потоці A2 нема: жодного сліду (рядка, пункту, секції)");
  assert.doesNotMatch(h, /data-value="default"/, "«default» не можна поставити через маршрут");
});

test("меню моделі: повне id моделі з потоку (`claude-sonnet-5-5`) показується назвою з таблиці; зовсім чужа модель — коротким рядком, без галочки; порожня — «Model»", () => {
  const full = modelMenuHTML(cfg({ model: "claude-sonnet-5-5" }));
  assert.match(full, /<span class="ds-btn__label">Sonnet 5\.5<\/span>/);
  assert.match(full, /aria-checked="true"[^>]*data-config="model" data-value="sonnet"/);
  const odd = modelMenuHTML(cfg({ model: "weird-x" + EVIL }));
  clean(odd); assert.match(odd, /weird-x/); assert.doesNotMatch(odd, /aria-checked="true"[^>]*data-config="model"/);
  assert.match(modelMenuHTML(cfg({ model: null })), /<span class="ds-btn__label">Model<\/span>/);
  assert.equal(modelMenuHTML(null), "");
});

test("меню режиму: наші підписи, без bypass і без значень поза UI_MODES, поточний — з `config.mode`", () => {
  const h = modeMenuHTML(CONFIG);
  for (const w of ["Ask", "Edits", "Plan", "Auto"]) assert.ok(h.includes(w), w);
  assert.doesNotMatch(h, /bypassPermissions/); assert.doesNotMatch(h, /Bypass/); assert.doesNotMatch(h, /data-value="default"/);
  assert.match(h, /aria-checked="true"[^>]*data-value="plan"/);
  assert.match(h, /<span class="ds-btn__label">Plan<\/span>/);
  assert.deepEqual([...UI_MODES], ["manual", "acceptEdits", "plan", "auto"]);
  assert.match(modeMenuHTML(cfg({ mode: "bypassPermissions" })), /<span class="ds-btn__label">Ask<\/span>/, "чужий режим показується як «Питати», не як bypass");
  assert.equal(modeMenuHTML(null), "");
  const empty = { sessionId: null, model: null, mode: null, effort: null, held: {}, pending: {} };      // чат ще не створено: меню видно, значень нема (F-2)
  const mh = modeMenuHTML(empty);
  assert.match(mh, /<span class="ds-btn__label">Mode<\/span>/); assert.doesNotMatch(mh, /data-agm-mode="manual"/, "режиму не вигадуємо");
  assert.match(modelMenuHTML(empty), /<span class="ds-btn__label">Model<\/span>/, "без моделі — просто «Модель», без підпису «за замовчуванням»");
});

test("режим «Авто»: постійна тиха позначка на кнопці (`data-agm-mode`), `aria-label` називає режим; інші режими позначки не мають", () => {
  const h = modeMenuHTML(cfg({ mode: "auto" }));
  assert.match(h, /data-agm-menu="mode"[^>]*data-agm-mode="auto"/); assert.match(h, /aria-label="Mode: Auto"/);
  assert.match(modeMenuHTML(CONFIG), /data-agm-mode="plan"/); assert.match(modeMenuHTML(CONFIG), /aria-label="Mode: Plan"/);
  assert.match(modeMenuHTML(cfg({ held: { mode: "auto" } })), /data-agm-mode="auto"/, "показаний режим (з наступного ходу) теж позначений");
});

test("відкладене (`held`) і чекаюче наступного запуску (`pending`, не те, що застосовано) показано на кнопці й галочці «з наступного ходу»; `pending` рівне застосованому — не показуємо", () => {
  for (const patch of [{ held: { model: "sonnet" } }, { pending: { model: "sonnet" } }]) {
    const h = modelMenuHTML(cfg(patch));
    assert.match(h, /Sonnet 5\.5 · from the next turn/);
    assert.match(h, /aria-checked="true"[^>]*data-config="model" data-value="sonnet"/);
    assert.match(h, /aria-checked="false"[^>]*data-config="model" data-value="opus"/);
  }
  assert.doesNotMatch(modelMenuHTML(cfg({ pending: { model: "opus" } })), /from the next turn/);
  assert.match(modelMenuHTML(cfg({ held: { effort: "max" } })), /Opus 5\.5 · from the next turn/, "відкладене зусилля теж позначає кнопку моделі (меню одне)");
  assert.match(modeMenuHTML(cfg({ held: { mode: "auto" } })), /Auto · from the next turn/);
});

test("композер: поле ДС без плейсхолдера (лише aria-label), меню з налаштувань, чипи пачки", () => {
  const h = composerHTML({ config: CONFIG, pins: [{ id: "p1", n: 3, text: "Make it " + EVIL }], text: "go", ready: true });
  clean(h);
  assert.match(h, /class="ds-reply[^"]*"/); assert.match(h, /data-agm="field"/);
  assert.match(h, /aria-label="Message to the agent"/); assert.doesNotMatch(h, /placeholder=/);
  assert.match(h, /data-agm-act="batch-remove" data-pin="p1"/); assert.match(h, /#3 Make it/);
  assert.match(h, /data-agm-menu="model"/); assert.match(h, /data-agm-menu="mode"/);
  assert.doesNotMatch(h, DISABLED_SEND);
});

test("композер: відправка вимкнена без готового середовища чи без вмісту; пачка без тексту відправляється", () => {
  assert.match(composerHTML({ ready: false, text: "go" }), DISABLED_SEND);
  assert.match(composerHTML({ ready: true, text: "  " }), DISABLED_SEND);
  assert.doesNotMatch(composerHTML({ ready: true, text: "", pins: [{ id: "p", n: 1 }] }), DISABLED_SEND);
});

test("композер під час ходу: «Стоп» ПОРУЧ із «Відправити» (відправка ставить наступну пачку в чергу)", () => {
  const h = composerHTML({ ready: true, running: true, text: "next" });
  assert.match(h, /data-agm-act="cancel"/); assert.doesNotMatch(h, DISABLED_SEND); assert.match(h, /data-agm-act="send"/);
  assert.doesNotMatch(composerHTML({ ready: true, running: false, text: "x" }), /data-agm-act="cancel"/);
  assert.match(composerHTML({ ready: true, text: "x", externalWorking: true }), /data-tip="Send\. An agent is already working in your own window/);
  assert.match(composerHTML({ ready: true, text: "x", pins: [{ id: "p", n: 1 }], externalWorking: true }), /data-tip="An agent is already working in your own window/);
  assert.doesNotMatch(composerHTML({ ready: true, text: "x" }), /already working/);
});

test("чипи: порожня пачка — нічого", () => { assert.equal(chipsHTML([]), ""); assert.equal(chipsHTML(null), ""); });

test("чип пінa, якого знімок ще не знає (без номера): без «#?», лише початок тексту; з номером — «#n текст»", () => {
  const h = chipsHTML([{ id: "p1", n: null, text: "Make it blue" }, { id: "p2", n: 4, text: "Two" }]);
  assert.doesNotMatch(h, /#\?/); assert.doesNotMatch(h, /#null|#undefined/);
  assert.match(h, /ds-chip__label">Make it blue</); assert.match(h, /ds-chip__label">#4 Two</);
  assert.match(h, /aria-label="Remove from the batch"/); assert.match(h, /aria-label="Remove from the batch: #4"/);
  assert.match(chipsHTML([{ id: "p3", n: 5, text: "x".repeat(60) }]), new RegExp(`ds-chip__label">#5 x{23}…<`), "довгий текст у чипі обрізано (чип не росте за рядок)");
});

test("рядок черги за задачею називає чат, чий хід триває (назва; без назви — звичайна назва чату); за слотом лишає старий підпис", () => {
  const named = queueRowHTML({ state: "queued", reason: "task", pins: ["a"], waitingFor: { chat: "a-1", title: "Fix the header " + EVIL } });
  clean(named);
  assert.match(named, /still working in the chat “Fix the header/); assert.doesNotMatch(named, /still working on this task/);
  assert.match(queueRowHTML({ state: "queued", reason: "task", pins: [], waitingFor: { chat: "a-1", title: "  " } }), /still working in the chat “Chat”/);
  assert.match(queueRowHTML({ state: "queued", reason: "task", pins: [], waitingFor: null }), /Waiting: an agent is still working on this task/);
  assert.match(queueRowHTML({ state: "queued", reason: "slot", pins: [], waitingFor: { chat: "a-1", title: "X" } }), /free slot/);
  assert.doesNotMatch(queueRowHTML({ state: "queued", reason: "slot", pins: [], waitingFor: { chat: "a-1", title: "X" } }), /“X”/);
});

test("рядок черги: «Наступна пачка · N», причина, зняття; не в черзі — порожньо", () => {
  const q = queueRowHTML({ state: "queued", reason: "task", pins: ["a", "b"] });
  assert.match(q, /Next batch · 2/); assert.match(q, /still working/); assert.match(q, /queue-cancel/);
  assert.match(queueRowHTML({ state: "queued", reason: "slot", pins: [] }), /free slot/);
  assert.doesNotMatch(queueRowHTML({ state: "queued", reason: "slot", pins: [] }), /Next batch/);
  assert.equal(queueRowHTML({ state: "running" }), "");
  assert.equal(queueRowHTML(null), "");
});

// карта A1 `describe()`: `options` — РЯДКИ видів кнопок (не обʼєкти)
const PERM = { request: "r1", what: "run", target: "ls " + EVIL, options: ["allow_once", "allow_always", "reject_once"], tool: "mcp__server__tool_x" };

test("картка дозволу: лише запропоновані кнопки, ціль екранована, сирих імен інструментів немає", () => {
  const all = permissionCardHTML(PERM);
  clean(all);
  for (const k of ["allow_once", "allow_always", "reject_once"]) assert.match(all, new RegExp(`data-option="${k}"`));
  for (const w of [">Allow<", ">Always for this<", ">Reject<"]) assert.ok(all.includes(w), w);
  assert.doesNotMatch(all, /tool_x/);
  assert.doesNotMatch(all, /agc-card__hint|folder|path/i, "«Завжди» — кожен виклик цього інструмента, без обіцянки про шлях і без підпису");
  const some = permissionCardHTML({ ...PERM, options: ["allow_once", "bypass"] });
  assert.match(some, /allow_once/); assert.doesNotMatch(some, /allow_always|reject_once|bypass/);
  assert.match(permissionCardHTML({ ...PERM, answered: "reject_once" }), /Rejected/);
  assert.match(permissionCardHTML({ ...PERM, outside: true }), /Outside this task/);
});

test("картка дозволу: відповідь «в дорозі» — кнопок уже нема, підсумку ще нема; прототипні імена (`constructor`) не валять розмітку (M1)", () => {
  const h = permissionCardHTML({ ...PERM, answered: "pending" });
  assert.doesNotMatch(h, /data-agm-act="perm"/); assert.doesNotMatch(h, /agc-card__done/);
  for (const k of ["constructor", "__proto__", "toString"]) {
    assert.doesNotThrow(() => permissionCardHTML({ ...PERM, what: k, options: [k, "allow_once"] }), k);
    const x = permissionCardHTML({ ...PERM, what: k, options: [k, "allow_once"] });
    assert.match(x, /Action/); assert.equal((x.match(/data-agm-act="perm"/g) || []).length, 1, k);
  }
});

test("картка дозволу з обрізаною командою: повна команда під розгортанням (екранована), «завжди» не пропонуємо", () => {
  const h = permissionCardHTML({ ...PERM, truncated: true, full: "delete-all " + EVIL });
  clean(h);
  assert.match(h, /<details class="agc-card__full">/); assert.match(h, /delete-all/);
  assert.doesNotMatch(h, /data-option="allow_always"/);
  assert.match(h, /data-option="allow_once"/);
  assert.doesNotMatch(permissionCardHTML(PERM), /<details/);
});

test("`ExitPlanMode`: «Завжди» нема (A1 `NEVER_ALWAYS`), текст плану екранований; довгий план — під «Показати все»", () => {
  const plan = "1. Fix the header " + EVIL;
  const h = permissionCardHTML({ ...PERM, what: "other", tool: "ExitPlanMode", target: plan, full: plan, truncated: false });
  clean(h);
  assert.doesNotMatch(h, /data-option="allow_always"/); assert.match(h, /data-option="allow_once"/); assert.match(h, /data-option="reject_once"/);
  assert.match(h, /Fix the header/); assert.doesNotMatch(h, /<details/);
  const long = permissionCardHTML({ ...PERM, what: "other", tool: "ExitPlanMode", target: "1. Fix", full: "1. Fix the header " + EVIL + " and more", truncated: true });
  clean(long);
  assert.match(long, /<details class="agc-card__full"><summary>Show all<\/summary>/); assert.match(long, /and more/);
  assert.doesNotMatch(long, /data-option="allow_always"/);
});

test("картка `other` несе `full` (JSON входу) і `truncated`: розгортання «Показати все» (команда й адреса — «Показати всю команду»); «Завжди» зникає, коли людина не бачить усього (`truncated`, `overflow`)", () => {
  const other = { ...PERM, what: "other", tool: "mcp__mail__send", target: "mcp__mail__send {}", full: '{"to":"x"}', truncated: true };
  const h = permissionCardHTML(other);
  assert.match(h, /<summary>Show all<\/summary>/); assert.doesNotMatch(h, /Show the full command/); assert.doesNotMatch(h, /data-option="allow_always"/);
  assert.match(permissionCardHTML({ ...PERM, truncated: true, full: "x" }), /<summary>Show the full command<\/summary>/);
  assert.match(permissionCardHTML({ ...other, truncated: false }), /data-option="allow_always"/, "коротке й видиме все — «Завжди» є");
  assert.doesNotMatch(permissionCardHTML({ ...other, truncated: false, overflow: true }), /data-option="allow_always"/, "довше за ліміт: людина бачить не все");
  assert.doesNotMatch(permissionCardHTML({ ...other, truncated: false, full: undefined }), /<details/);
});

test("картка «поза задачею» лишає позначку й для `other` та `ExitPlanMode`", () => {
  assert.match(permissionCardHTML({ ...PERM, what: "other", outside: true }), /Outside this task/);
});

test("картка питання: значення лише з варіантів, власна відповідь окремим полем, усе екрановано", () => {
  const h = askCardHTML({ request: "q1", message: EVIL, questions: [{ key: "question_0", label: EVIL, custom: true, options: [{ value: "a", label: EVIL }] }, { key: "question_1", label: "Pick", multi: true, options: [{ value: "x", label: "X" }] }] });
  clean(h);
  assert.match(h, /<fieldset class="agc-q" data-key="question_0" data-multi="0">/); assert.match(h, /type="checkbox"/); assert.match(h, /class="agc-custom"/);
  assert.match(h, /ask-accept/); assert.match(h, /ask-decline/);
  assert.match(askCardHTML({ request: "q", questions: [], answered: "accept" }), /Answer sent/);
});

test("картка питання: значення поля — ПЕРВІСНИЙ підпис (`value`), показується очищений `label`; багатовибір — прапорці", () => {
  const h = askCardHTML({ request: "q1", questions: [{ key: "question_0", label: "Pick", multi: true, custom: true, options: [{ value: "Round\u202e (rec.)", label: "Round (rec.)" }] }] });
  assert.match(h, /type="checkbox"[^>]*value="Round\u202e \(rec\.\)"/); assert.match(h, /<span>Round \(rec\.\)<\/span>/);
});

test("картка питання: імʼя групи радіо несе id запиту — радіо двох карток не зливаються в одну групу; відповідь «в дорозі» — без кнопок", () => {
  const q = (request) => askCardHTML({ request, questions: [{ key: "question_0", label: "Pick", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }] }] });
  const names = (h) => [...h.matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(names(q("r1")), ["agc-q-r1-0", "agc-q-r1-0"]);
  assert.notDeepEqual(names(q("r1")), names(q("r2")));
  assert.match(askCardHTML({ request: "x" + EVIL, questions: [{ key: "k", label: "L", options: [{ value: "a", label: "A" }] }] }), /name="agc-q-x&lt;img/);
  const pending = askCardHTML({ request: "r1", questions: [], answered: "pending" });
  assert.doesNotMatch(pending, /data-agm-act/); assert.doesNotMatch(pending, /agc-card__done/);
});

test("«Працює…»: підпис, дія й місце; без дії — лише підпис", () => {
  const w = workingHTML({ kind: "edit", title: "Edit " + EVIL, where: "index.html" });
  clean(w);
  assert.match(w, /Working…/); assert.match(w, /Editing/); assert.match(w, /index\.html/);
  assert.doesNotMatch(workingHTML(null), /agc-work__what/);
  assert.match(workingHTML({ kind: "weird" }), />Working</);
  for (const k of ["constructor", "__proto__", "toString"]) { assert.doesNotThrow(() => workingHTML({ kind: k }), k); assert.match(workingHTML({ kind: k }), />Working</); }
});

test("«Працює…»: внутрішня назва інструмента (`mcp__…`, `сервер.дія`) не друкується — лише слово дії та місце", () => {
  for (const title of ["mcp__deai__flow_edit", "deai.flow_edit", "deai-flow-edit"]) {
    const w = workingHTML({ kind: "edit", title, where: "index.html" });
    assert.doesNotMatch(w, /mcp__|deai|flow_edit/, title); assert.match(w, /Editing: index\.html/); assert.match(w, /Editing/);
  }
  assert.match(workingHTML({ kind: "execute", title: "ls -la" }), /Running: ls -la/);
});

test("«Деталі»: інструменти без сирих імен, роздуми всередині, службові згорнуті не рахуються", () => {
  const rows = [
    { kind: "tool", tool: "execute", title: "ls -la", status: "completed", fold: false },
    { kind: "tool", tool: "other", title: "mcp__deai__heartbeat", status: "completed", fold: true },
    { kind: "thought", text: "thinking " + EVIL },
    { kind: "tool", tool: "edit", title: "Edit file", status: "stopped", fold: false },
  ];
  const h = detailsHTML(rows);
  clean(h);
  assert.match(h, /Details · 3/); assert.match(h, /ls -la/); assert.match(h, /stopped/);
  assert.doesNotMatch(h, /heartbeat/); assert.doesNotMatch(h, /execute/);
  assert.equal(detailsHTML([{ kind: "tool", fold: true, title: "x" }]), "");
});

test("«Деталі»: внутрішні назви (`mcp__сервер__дія`, `сервер.дія`) замінює слово дії; звичайні назви лишаються; прототипні види не валять", () => {
  const h = detailsHTML([
    { kind: "tool", tool: "edit", title: "mcp__deai__flow_edit", status: "completed", fold: false },
    { kind: "tool", tool: "search", title: "deai.comments", status: "completed", fold: false },
    { kind: "tool", tool: "constructor", title: "mcp__x__y", status: "completed", fold: false },
    { kind: "tool", tool: "read", title: "Read a.css", status: "completed", fold: false },
  ]);
  assert.doesNotMatch(h, /mcp__|deai|flow_edit|comments/);
  assert.match(h, /agc-tool__title">Editing</); assert.match(h, /agc-tool__title">Searching</); assert.match(h, /agc-tool__title">Working</); assert.match(h, /Read a\.css/);
});

test("кінець ходу: помилка — один рядок; зупинено; результати по пінах із «Повторити» лише для повернених", () => {
  const user = { kind: "user", pins: [{ id: "a", n: 1, text: "One" }, { id: "b", n: 2, text: "Two " + EVIL }, { id: "c", n: 3, text: "Three" }] };
  const h = turnEndHTML({ kind: "turnEnd", results: { a: "done", b: "back", c: "question" } }, user);
  clean(h);
  assert.match(h, /Closed/); assert.match(h, /Back in the batch/); assert.match(h, /A question for you/);
  assert.equal((h.match(/data-agm-act="retry"/g) || []).length, 1);
  assert.match(h, /data-agm-act="retry" data-pin="b"/);
  const err = turnEndHTML({ kind: "turnEnd", error: { errKind: "auth", text: "401" } }, user);
  assert.equal((err.match(/role="alert"/g) || []).length, 1); assert.match(err, /not signed in/); assert.doesNotMatch(err, /agc-results/);
  assert.doesNotMatch(err, /401/, "сирий текст адаптера не друкуємо");
  assert.match(turnEndHTML({ kind: "turnEnd", cancelled: true }, user), /Stopped/);
  assert.match(turnEndHTML({ kind: "turnEnd", results: {} }, { kind: "user", pins: [] }), />Done</);
});

test("помилка ходу не друкує текст адаптера ні для якого виду: імена винятків і внутрішні коди лишаються поза UI (I8)", () => {
  const user = { kind: "user", pins: [] };
  for (const [errKind, text] of [["process", "OSError"], ["process", "chat did not open"], ["protocol", "-32603 Internal error"], ["gone", "-32002 missing"], ["limit", "429 rate_limit"], ["billing", "402"], ["auth", "401"], ["weird", "TypeError"]]) {
    const turn = turnEndHTML({ kind: "turnEnd", error: { errKind, text } }, user);
    const msg = messageHTML({ kind: "error", errKind, text });
    for (const h of [turn, msg]) { assert.ok(!h.includes(text), `${errKind}: ${text}`); assert.doesNotMatch(h, /agc-turn__why/); }
  }
  for (const k of ["constructor", "__proto__", "toString"]) {
    assert.doesNotThrow(() => turnEndHTML({ kind: "turnEnd", error: { errKind: k } }, user), k);
    assert.match(messageHTML({ kind: "error", errKind: k }), /Communication error/, k);
  }
});

test("«Агент мовчить»: «Зупинити» і «Чекати далі», після вибору кнопок нема", () => {
  const h = silentCardHTML({ kind: "silent", minutes: 20, dismissed: false });
  assert.match(h, /silent for 20 min/); assert.match(h, /data-agm-act="cancel"/); assert.match(h, /silent-wait/);
  assert.doesNotMatch(silentCardHTML({ kind: "silent", minutes: 20, dismissed: true }), /data-agm-act/);
});

test("збій процесу: «Перезапустити»", () => { assert.match(crashCardHTML(), /data-agm-act="restart"/); });

test("повідомлення: текст дизайнера й агента екрановано; номери пінів", () => {
  const u = messageHTML({ kind: "user", text: EVIL, pins: [{ id: "p", n: 4, text: EVIL }] });
  clean(u); assert.match(u, /ds-bubble__n">4</); assert.match(u, /agc-ubr__t">&lt;img/);
  clean(messageHTML({ kind: "text", text: EVIL }));
  clean(messageHTML({ kind: "error", errKind: "limit", text: EVIL }));
  assert.match(messageHTML({ kind: "error", errKind: "weird" }), /Communication error/);
});

test("повідомлення ходу, що йде: пін, змінений після відправки, має позначку «змінено після відправки»; чужі піни й завершений хід — ні", () => {
  const c = newChat();
  for (const ev of [{ type: "user", text: "go", turn: "t1", pins: [{ id: "a", n: 1, text: "One" }, { id: "b", n: 2, text: "Two" }] }, { type: "turn", phase: "start" }]) applyEvent(c, ev);
  const h = chatHTML(c, { edited: ["b"] });
  assert.equal((h.match(/agc-ubr__edit/g) || []).length, 1);
  assert.match(h, /Two<\/span><span class="agc-ubr__edit">edited after sending<\/span>/);
  assert.doesNotMatch(chatHTML(c, { edited: [] }), /agc-ubr__edit/); assert.doesNotMatch(chatHTML(c), /agc-ubr__edit/);
  applyEvent(c, { type: "turn", phase: "end", results: {} });
  assert.doesNotMatch(chatHTML(c, { edited: ["b"] }), /agc-ubr__edit/, "хід завершено: позначки нема (пін знову в пачці)");
  const d = newChat();
  for (const ev of [{ type: "user", text: "old", turn: "t0", pins: [{ id: "b", n: 2, text: "Two" }] }, { type: "turn", phase: "end", results: {} },
    { type: "user", text: "new", turn: "t1", pins: [{ id: "c", n: 3, text: "Three" }] }, { type: "turn", phase: "start" }]) applyEvent(d, ev);
  assert.doesNotMatch(chatHTML(d, { edited: ["b"] }), /agc-ubr__edit/, "лише повідомлення ходу, що йде");
});

test("чат: службові рядки злито в «Деталі», «Працює…» поки хід іде, збій — картка, результати — по пінах", () => {
  const c = newChat();
  for (const ev of [
    { type: "user", text: "hi", pins: [{ id: "a", n: 1, text: "One" }] }, { type: "turn", phase: "start" },
    { type: "tool", id: "t1", kind: "read", title: "Read a.html", status: "completed", locations: [] },
    { type: "text", id: "x", text: "Done." },
    { type: "tool", id: "t2", kind: "edit", title: "Edit a.html", status: "in_progress", locations: ["a.html"] },
    { type: "thought", id: "m", text: "hmm" },
  ]) applyEvent(c, ev);
  const h = chatHTML(c);
  assert.equal((h.match(/<details class="agc-details">/g) || []).length, 2, "службові рядки по обидва боки тексту — два блоки");
  assert.match(h, /Working…/); assert.match(h, /Editing/); assert.match(h, /Done\./);
  applyEvent(c, { type: "turn", phase: "end", results: { a: "done" } });
  applyEvent(c, { type: "state", state: "error" });
  const h2 = chatHTML(c);
  assert.doesNotMatch(h2, /Working…/); assert.match(h2, /data-agm-act="restart"/); assert.match(h2, /Closed/);
});

test("коди помилок маршрутів → i18n; сирий код не показуємо", () => {
  assert.match(errorText("busy"), /already working/); assert.match(errorText("updating"), /canvas is updating/); assert.doesNotMatch(errorText("updating"), /updating"|error/); assert.match(errorText("runtime-not-ready"), /not ready/); assert.match(errorText("ui-token"), /reload the page/);
  for (const [code, re] of [["limit", /slots are taken/], ["empty", /Nothing to send/], ["no-chat", /wasn't found/], ["not-found", /wasn't found/], ["process", /stopped/], ["auth", /not signed in/]]) assert.match(errorText(code), re, code);
  for (const code of ["bad-config", "bad-option", "bad-answer", "bad-way", "foreign-origin", "body-too-large", "init"]) assert.equal(errorText(code), "The action failed", code);
  assert.equal(errorText("weird-code"), "The action failed");
  assert.equal(errorText(undefined), "The action failed");
  for (const k of ["constructor", "__proto__", "toString", "hasOwnProperty"]) assert.equal(errorText(k), "The action failed", k);   // M1: ім'я з прототипу не ключ
  assert.match(errorText("task-missing"), /task folder was not found/); assert.match(errorText("answer-incomplete"), /Answer every question/);
  assert.equal(errorText("install-busy"), "The action failed", "маршруту встановлення нема: його код — звичайна невідома відмова");
});

test("рядок помилки дії екранує, а не вирізає символи: апостроф англійського рядка лишається (M2)", () => {
  assert.match(errorLineHTML("no-chat"), /The conversation wasn't found/);
  assert.match(errorLineHTML("no-chat"), /role="alert"/);
  assert.match(errorLineHTML("whatever"), /The action failed/);
});

test("кожен вид `error.kind` має людське речення без коду й без тексту помилки; `task-missing` — «Папку задачі не знайдено» (дій нема: спека їх не дає)", () => {
  const user = { kind: "user", pins: [] };
  const want = { auth: /not signed in/, limit: /usage limit/, billing: /billing problem/, process: /agent stopped/, gone: /can no longer be opened/, "task-missing": /task folder was not found/ };
  for (const [kind, re] of Object.entries(want)) {
    const turn = turnEndHTML({ kind: "turnEnd", error: { errKind: kind, text: "RAW-" + kind } }, user);
    const row = messageHTML({ kind: "error", errKind: kind, text: "RAW-" + kind });
    for (const h of [turn, row]) { assert.match(h, re, kind); assert.doesNotMatch(h, /RAW-|task-missing|errKind/, kind); }
  }
  assert.match(turnEndHTML({ kind: "turnEnd", error: { errKind: "protocol" } }, user), /Communication error/, "хід, що закінчився помилкою протоколу, — речення");
  assert.doesNotMatch(messageHTML({ kind: "error", errKind: "task-missing" }), /data-agm-act/, "кнопки спека не дає");
});

test("окрема помилка `protocol` (не завершила хід) нічого не показує; `gone` з повтору журналу — історія, без «Видалити»; жива `gone` — з «Видалити»", () => {
  assert.equal(messageHTML({ kind: "error", errKind: "protocol", text: "-32603" }), "");
  const replayed = messageHTML({ kind: "error", errKind: "gone", replay: true });
  assert.match(replayed, /can no longer be opened/); assert.doesNotMatch(replayed, /chat-delete-ask/);
  assert.match(messageHTML({ kind: "error", errKind: "gone", replay: false }), /chat-delete-ask/);
});

test("збій у повторі: хід закрито хабом (`state: failed`, `error: process`) — рядок збою в історії, не «Працює…» і не «Перезапустити»", () => {
  const c = newChat();
  for (const ev of [{ type: "history", phase: "reload" }, { type: "user", text: "go", turn: "t1", replay: true, pins: [{ id: "a", n: 1, text: "One" }] }, { type: "turn", phase: "start", id: "t1", replay: true },
    { type: "tool", id: "x", kind: "edit", title: "Edit", status: "stopped", replay: true }, { type: "turn", phase: "end", id: "t1", state: "failed", error: "process", results: {}, replay: true }]) applyEvent(c, ev);
  const h = chatHTML(c);
  assert.match(h, /The agent stopped/); assert.match(h, /stopped<\/span>/); assert.doesNotMatch(h, /Working…|data-agm-act="restart"/);
});

test("міст дозволів не зміг спитати (A8): один видимий рядок на хід поза «Деталями»; лише для невдалого інструмента з цим текстом; новий хід — свій рядок", () => {
  const DENY = "Deai could not ask the designer";
  const turn = (id, tools) => [{ type: "user", text: "go", turn: id }, { type: "turn", phase: "start", id },
    ...tools.flatMap(([tid, status, tail]) => [{ type: "tool", id: tid, kind: "edit", title: "Edit a.html", status: "in_progress", tail: "" }, { type: "tool", id: tid, kind: "edit", title: "Edit a.html", status, tail }]),
    { type: "turn", phase: "end", id, state: "completed", results: {} }];
  const build = (...evs) => { const c = newChat(); for (const ev of evs.flat()) applyEvent(c, ev); return chatHTML(c); };
  const lines = (h) => h.split("Deai could not ask you for permission").length - 1;
  const one = build(turn("t1", [["x", "failed", DENY], ["y", "failed", DENY]]));
  assert.equal(lines(one), 1, "дві відмови в одному блоці «Деталі» — один рядок");
  assert.doesNotMatch(one.replace(/<details[\s\S]*?<\/details>/g, ""), /Edit a\.html/);
  assert.match(one.replace(/<details[\s\S]*?<\/details>/g, ""), /Deai could not ask you for permission/, "рядок стоїть поза блоком «Деталі»");
  const split = build([{ type: "user", text: "go", turn: "t1" }, { type: "tool", id: "a", kind: "edit", title: "Edit", status: "failed", tail: DENY }, { type: "text", id: "m1", text: "Trying again" },
    { type: "tool", id: "b", kind: "edit", title: "Edit", status: "failed", tail: DENY }]);
  assert.equal(lines(split), 1, "дві відмови в двох блоках «Деталі» одного ходу — теж один рядок");
  assert.equal(lines(build(turn("t1", [["x", "completed", DENY]]))), 0, "успішний інструмент, що лише цитує текст, — не відмова моста");
  assert.equal(lines(build(turn("t1", [["x", "failed", "Permission denied"]]))), 0);
  assert.equal(lines(build(turn("t1", [["x", "failed", DENY]]), turn("t2", [["z", "failed", DENY]]))), 2, "кожен хід має свій рядок");
});

test("текст ліміту й оплати радить дочекатись або змінити акаунт у терміналі (спека A8)", () => {
  const user = { kind: "user", pins: [] };
  for (const kind of ["limit", "billing"]) {
    const h = turnEndHTML({ kind: "turnEnd", error: { errKind: kind } }, user);
    assert.match(h, /wait or switch account in the terminal/, kind);
  }
});

test("«Відправити» несе число пачки всередині («↑ N»), а не лише підпис; без пачки — кругла кнопка зі стрілкою", () => {
  const n = composerHTML({ ready: true, pins: [{ id: "a", n: 1 }, { id: "b", n: 2 }, { id: "c", n: 3 }] });
  assert.match(n, /data-agm-act="send" aria-label="Send: 3"/); assert.match(n, /#i-up"\/>[\s\S]*<span class="ds-btn__label">3<\/span>/);
  const none = composerHTML({ ready: true, text: "x" });
  assert.match(none, /ds-btn--icon[^>]*aria-label="Send"/); assert.doesNotMatch(none, /<span class="ds-btn__label">\d/);
});

test("блок черги над композером: заголовок «Наступна пачка · N» з ×, рядки пінів (номер і текст), причина без пінів", () => {
  const q = { state: "queued", reason: "task", pins: ["a", "b"] };
  const h = composerHTML({ ready: true, queued: q, queuedPins: [{ id: "a", n: 1, text: "One " + EVIL }, { id: "b", n: 2, text: "Two" }] });
  clean(h);
  assert.ok(h.indexOf("agc-queue") < h.indexOf('data-agm="composer"'), "блок черги стоїть над полем");
  assert.match(h, /<span class="agc-queue__n">Next batch · 2<\/span>/); assert.match(h, /data-agm-act="queue-cancel"/);
  assert.equal((h.match(/class="agc-q-row"/g) || []).length, 2); assert.match(h, /agc-q-row__t">One &lt;img/);
  assert.doesNotMatch(composerHTML({ ready: true, queued: null }), /agc-queue/);
  assert.doesNotMatch(composerHTML({ ready: true, queued: { state: "running" } }), /agc-queue/);
});

test("помилка «розмови вже не відкрити» (gone): без тексту адаптера, з «Видалити», без «Перезапустити»", () => {
  const h = messageHTML({ kind: "error", errKind: "gone", text: "-32002 " + EVIL });
  clean(h);
  assert.match(h, /can no longer be opened/); assert.match(h, /data-agm-act="chat-delete-ask"/); assert.doesNotMatch(h, /-32002/);
  assert.doesNotMatch(messageHTML({ kind: "error", errKind: "limit", text: "x" }), /chat-delete-ask/);
  const c = newChat();
  applyEvent(c, { type: "error", kind: "gone", text: "x" });
  applyEvent(c, { type: "state", state: "error" });
  assert.doesNotMatch(chatHTML(c), /data-agm-act="restart"/); assert.match(chatHTML(c), /chat-delete-ask/);
  applyEvent(c, { type: "state", state: "idle" });
  applyEvent(c, { type: "state", state: "error" });
  assert.match(chatHTML(c), /data-agm-act="restart"/, "після нового збою процесу «Перезапустити» повертається");
});

test("збій ДО ходу (`error gone` → `state error` → `turn end error:gone`, без `turn start` і без `user`) — ОДИН алерт, і він лишає «Видалити» (F-1)", () => {
  const c = [{ type: "error", kind: "gone", text: "x" }, { type: "state", state: "error" }, { type: "turn", phase: "end", error: "gone", state: "failed" }].reduce((a, e) => applyEvent(a, e), newChat());
  const h = chatHTML(c);
  assert.equal((h.match(/role="alert"/g) || []).length, 1, "один алерт, а не два");
  assert.match(h, /data-agm-act="chat-delete-ask"/);
  const d = [{ type: "turn", phase: "start" }, { type: "error", kind: "limit", text: "x" }, { type: "turn", phase: "end", error: "limit", state: "failed" }].reduce((a, e) => applyEvent(a, e), newChat());
  assert.equal((chatHTML(d).match(/role="alert"/g) || []).length, 1, "збій під час ходу — як і був: один підсумок");
  const e = [{ type: "error", kind: "limit", text: "x" }, { type: "turn", phase: "end", error: "auth", state: "failed" }].reduce((a, x) => applyEvent(a, x), newChat());
  assert.equal((chatHTML(e).match(/role="alert"/g) || []).length, 2, "інший вид помилки — окремий збій, а не дубль");
  const pr = [{ type: "error", kind: "process", text: "x" }, { type: "state", state: "error" }, { type: "turn", phase: "end", error: "process", state: "failed" }].reduce((a, x) => applyEvent(a, x), newChat());
  const ph = chatHTML(pr);
  assert.equal((ph.match(/role="alert"/g) || []).length, 1, "збій процесу до ходу — теж ОДИН алерт: картка збою з «Перезапустити» (M-1)");
  assert.match(ph, /data-agm-act="restart"/);
  const ps = [{ type: "error", kind: "process", text: "x" }, { type: "turn", phase: "end", error: "process", state: "failed" }].reduce((a, x) => applyEvent(a, x), newChat());
  assert.equal((chatHTML(ps).match(/role="alert"/g) || []).length, 1, "без `state error` картки збою нема: лишається окремий рядок");
});

test("результати пінів: бульбашка з номером, текст, результат; питання — тон «ask»; без номера — лише силует", () => {
  const user = { kind: "user", pins: [{ id: "a", n: 1, text: "One" }, { id: "b", text: "No number" }, { id: "c", n: 3, text: "Three" }] };
  const h = turnEndHTML({ kind: "turnEnd", results: { a: "done", b: "back", c: "question" } }, user);
  assert.equal((h.match(/class="ds-bubble /g) || []).length, 3);
  assert.match(h, /ds-bubble--ask[^]*Three/); assert.match(h, /ds-bubble__n">1</); assert.doesNotMatch(h, /ds-bubble__n">undefined|ds-bubble__n">null/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-views.test.mjs`

Expected: FAIL (`Cannot find module '../app/agent-views.js'`).

- [ ] **Step 3: Implement**

Create `app/agent-views.js`:

```js
// Розмітка режиму агента («Тут»): вкладки способу (у шапці панелі), смуга статусів, середовище, чат (повідомлення, «Працює…», «Деталі», результати
// по пінах, картки дозволів і питань, мовчання, збій), композер і рядок черги. Чиста: лише рядки HTML зі збірників ДС (`ds-button`, `ds-menu`,
// `ds-segment`, `ds-tag`, `ds-reply`) і `t()`; ні DOM, ні мережі. Вихід агента — ненадійний текст: усе йде через `esc` чи `renderText`.
// Дії кнопок — `data-agm-act`; клік, клавіші й меню прив'язує `app.js`. Класи — `agc-*` (`agm*` уже займає переглядач AGENTS.md).
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { menuHTML } from "./ds-menu.js";
import { segmentHTML } from "./ds-segment.js";
import { chipHTML } from "./ds-tag.js";
import { bubbleHTML } from "./ds-bubble.js";
import { replyFieldHTML } from "./ds-reply.js";
import { renderText } from "./agent-render.js";
import { activity, bridgeDenied, canSend, crashed, groupRows, queueKey, resultKey } from "./agent-chat-model.js";

/** Команда входу, яку картка середовища показує й копіює (фіксований текст, не дані). */
export const LOGIN_CMD = "claude auth login";
/** Режими, які композер пропонує: UI-режими `agent_policy` (`UI_MODES`: manual, acceptEdits, plan, auto). `bypassPermissions` не пропонуємо ніколи. */
export const UI_MODES = Object.freeze(["manual", "acceptEdits", "plan", "auto"]);
const MODE_KEYS = Object.freeze({ manual: "agmModeManual", acceptEdits: "agmModeAcceptEdits", plan: "agmModePlan", auto: "agmModeAuto" });
/**
 * Таблиця моделей лежить тут, а не приходить із потоку (A2 не шле списку варіантів): імена — зі спеки, значення — псевдоніми `--model`.
 * Єдине місце правди; чи приймає їх справжній `claude`, перевіряє контрактний тест A9 (псевдоніми `opus`, `sonnet`, `haiku` є в тестах A1/A2, `fable` — ім'я зі спеки: звірити руками).
 */
export const MODELS = Object.freeze([{ id: "opus", name: "Opus 5.5" }, { id: "fable", name: "Fable 5.2" }, { id: "sonnet", name: "Sonnet 5.5" }, { id: "haiku", name: "Haiku 5.5" }]);
/** Значення `--effort` зі спеки; «default» маршрут `config` не приймає (значення — рядок), тож його не пропонуємо. */
export const EFFORTS = Object.freeze(["low", "medium", "high", "xhigh", "max"]);
const EFFORT_KEYS = Object.freeze({ low: "agmEffLow", medium: "agmEffMedium", high: "agmEffHigh", xhigh: "agmEffXhigh", max: "agmEffMax" });
const BUTTON_KINDS = Object.freeze({ allow_once: "agmAllowOnce", allow_always: "agmAllowAlways", reject_once: "agmReject" });
/** Усі види `error.kind` потоку: A1 `ERROR_KINDS` (`auth`, `limit`, `billing`, `process`, `protocol`, `gone`) і `task-missing` з A2. Текст помилки не друкується для жодного. */
const ERROR_KEYS = Object.freeze({ auth: "agmErrAuth", limit: "agmErrLimit", billing: "agmErrBilling", process: "agmErrProcess", gone: "agmErrGone", protocol: "agmErrProtocol", "task-missing": "agmErrTaskMissing" });
/** Власна властивість мапи чи запасне значення: `k in MAP` і `MAP[k]` пускають імена з прототипу (`constructor`), а `t()` на невідомому ключі кидає виняток — один дивний рядок з даних валив би весь чат. */
const own = (map, key, fallback) => (typeof key === "string" && Object.hasOwn(map, key) ? map[key] : fallback);
/** Назва інструмента, що виглядає як внутрішня (`mcp__сервер__дія`, `сервер.дія`, `сервер-дія`): людині показуємо слово дії. */
const RAW_TITLE = /^mcp__|^\w+(?:[.-]\w+)+$/;
const rawTitle = (t) => RAW_TITLE.test(String(t || "").trim());
/** Коди відмов маршрутів A2 → ключі рядків (сирий код дизайнерові не показуємо). Решта кодів (`bad-*`, `foreign-origin`, `body-too-large`) — «Не вдалося виконати дію». */
const ROUTE_ERRORS = Object.freeze({
  busy: "agmErrBusy", updating: "agmErrUpdating", limit: "agmErrSlots", empty: "agmErrEmpty", "no-chat": "agmErrNoChat", "not-found": "agmErrNoChat", "runtime-not-ready": "agmErrNotReady",
  process: "agmErrProcess", auth: "agmErrAuth", "task-missing": "agmErrTaskMissing", "answer-incomplete": "agmErrIncomplete", "ui-token": "agmErrToken",
});
const ACT_KEYS = Object.freeze({ read: "agmActRead", edit: "agmActEdit", delete: "agmActDelete", move: "agmActMove", search: "agmActSearch", execute: "agmActExecute", fetch: "agmActFetch", think: "agmActThink" });
/** Стан рантайму A1 → ключ рядка (лише те, що вміє стрім-рантайм: ні вузла, ні адаптера, ні встановлення). */
const RUNTIME_KEYS = Object.freeze({ ready: "agmRtReady", "no-claude": "agmRtNoClaude", error: "agmRtBadClaude", "not-logged-in": "agmRtNotLoggedIn" });
const arr = (x) => (Array.isArray(x) ? x : []);
/** Номер піна для бульбашки: ціле ≥ 1, інакше — бульбашка без номера (лише силует агента). */
const num = (n) => (Number.isInteger(Number(n)) && Number(n) >= 1 ? Number(n) : null);
const bubble = (n, tone = "ink") => bubbleHTML({ n: num(n), tone, agent: true });
const short = (s, n) => { const x = String(s || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };

/** Підпис помилки дії: код сервера → рядок i18n (сирий код дизайнерові не показуємо). */
export const errorText = (code) => tr(own(ROUTE_ERRORS, code, "agmErrGeneric"));
/** Рядок помилки дії під чатом (екранований: мапа рядків статична, але лапка в майбутньому англійському рядку не мусить зникати). */
export const errorLineHTML = (code) => `<div class="agc-turn agc-turn--err" role="alert">${esc(errorText(code))}</div>`;

/**
 * Картка «Середовище» зі знімка A1 `{state, ready, claude, auth, reason?, seam?}` + A2 `busy`: claude не знайдено / не запускається (на Windows — `reason: 'platform'`, без кнопок),
 * вхід (є / нема з командою й копіюванням / не перевірено — `auth.state: unknown` НЕ «не увійшли») і рядок зайнятості. Шов `seam` тексту не має: лише `data-seam`.
 */
export function runtimeRowHTML(snap) {
  const s = snap && typeof snap === "object" ? snap : {};
  const state = typeof s.state === "string" && Object.hasOwn(RUNTIME_KEYS, s.state) ? s.state : "unknown";
  const platform = state === "error" && s.reason === "platform";
  const auth = s.auth && typeof s.auth.state === "string" ? s.auth.state : "unknown";
  const loggedOut = state === "not-logged-in" || (state === "ready" && auth === "logged-out");
  const key = platform ? "agmRtPlatform" : own(RUNTIME_KEYS, state, "agmRtUnknown");
  const act = (loggedOut ? buttonHTML({ label: tr("agmRtCopyCmd"), kind: "primary", size: "sm", attrs: 'data-agm-act="rt-copy"' }) : "")
    + (platform ? "" : buttonHTML({ label: tr("agmRtRecheck"), kind: "line", size: "sm", attrs: 'data-agm-act="rt-recheck"' }));
  const version = s.claude && typeof s.claude.version === "string" ? s.claude.version : "";
  const detail = loggedOut ? `<span class="agc-rt__why">${esc(tr("agmRtLoginHow"))} <code class="agc-code">${esc(LOGIN_CMD)}</code></span>`
    : state === "ready" ? `${version ? `<span class="agc-rt__ver">${esc(short(version, 40))}</span>` : ""}<span class="agc-rt__why">${esc(tr(auth === "logged-in" ? "agmRtLoggedIn" : "agmRtAuthUnknown"))}</span>` : "";
  const busy = Number.isInteger(s.busy) && s.busy > 0 ? `<span class="agc-rt__busy">${esc(tr("agmRtBusy", s.busy))}</span>` : "";
  return `<div class="agc-rt" data-state="${esc(state)}"${s.seam === true ? ' data-seam="1"' : ""}><span class="agc-rt__name">${esc(tr("agmRtTitle"))}</span>`
    + `<span class="agc-rt__state" role="status">${esc(tr(loggedOut && state === "ready" ? "agmRtNotLoggedIn" : key))}</span>${detail}${busy}<span class="agc-rt__acts">${act}</span></div>`;
}

/** Початкове читання (чати, пачка) не вдалося, і це триває: один рядок помилки й «Перевірити знову» (повторює читання). */
export function loadFailedHTML() {
  return `<div class="agc-card agc-card--crash" role="alert"><div class="agc-card__head">${esc(tr("agmErrGeneric"))}</div>`
    + `<div class="agc-card__acts">${buttonHTML({ label: tr("agmRtRecheck"), kind: "line", size: "sm", attrs: 'data-agm-act="rt-recheck"' })}</div></div>`;
}

/** Вкладки способу «Тут» / «Зовні» (у шапці панелі, перед пошуком). «Тут» можна обрати в будь-якому стані середовища: вибір запамʼятовується, а замість чату стоїть картка середовища. */
export function waysHTML({ way = "outside" } = {}) {
  return segmentHTML({
    label: tr("agmWaysLabel"), size: "sm", value: way,
    items: [
      { value: "inside", icon: "agent", tip: tr("agmWayInside") },
      { value: "outside", icon: "ext", tip: tr("agmWayOutside") },
    ],
    attrs: 'data-agm="ways"',
  });
}

/** Смуга статусів «Чат · Відкриті · В роботі · Готові»; біля розділу — бейдж ДС із числом, коли воно не нуль. */
export function statusHTML({ tab = "chat", counts = {} } = {}) {
  return segmentHTML({
    label: tr("agmTabsLabel"), size: "sm", value: tab,
    items: [
      { value: "chat", label: tr("agmTabChat") },
      { value: "open", label: tr("agmTabOpen"), badge: counts.open | 0 },
      { value: "work", label: tr("agmTabWork"), badge: counts.work | 0 },
      { value: "done", label: tr("agmTabDone"), badge: counts.done | 0 },
    ],
    attrs: 'data-agm="tabs"',
  });
}

/** Показане значення налаштування: відкладене під час ходу (`held`) → чекає наступного запуску (`pending`) → застосоване; позначка «з наступного ходу», коли воно не застосоване. */
function shownOf(config, key) {
  const cfg = config || {};
  const held = cfg.held && typeof cfg.held === "object" ? cfg.held[key] : null;
  const pend = cfg.pending && typeof cfg.pending === "object" ? cfg.pending[key] : null;
  const cur = cfg[key] ?? null;
  const value = held ?? pend ?? cur;
  return { value, later: held != null || (pend != null && pend !== cur) };
}
/** Назва моделі з таблиці: значення (`sonnet`) чи повне id з потоку (`claude-sonnet-5-5` містить `sonnet`); чужа модель — `null` (покажемо коротким рядком). */
const modelOf = (v) => MODELS.find((m) => typeof v === "string" && v.toLowerCase().includes(m.id)) || null;

function triggerHTML(id, label, later, extra = "") {
  return buttonHTML({ label: later ? `${label} · ${tr("agmAfterTurn")}` : label, kind: "ghost", size: "xs", attrs: `data-agm-menu="${esc(id)}" popovertarget="agc-menu-${esc(id)}"${extra ? ` ${extra}` : ""}` });
}

/** Меню моделі: на кнопці — коротке імʼя поточної моделі (з таблиці Deai); усередині секції «Модель» і «Зусилля»; галочки з події `config`. Швидкого режиму нема (A2 його не шле). */
export function modelMenuHTML(config) {
  if (!config || typeof config !== "object") return "";
  const model = shownOf(config, "model");
  const effort = shownOf(config, "effort");
  const known = modelOf(model.value);
  const items = [{ type: "header", label: tr("agmSecModel") }];
  for (const m of MODELS) items.push({ type: "check", label: m.name, checked: known ? known.id === m.id : false, attrs: `data-agm-act="config" data-config="model" data-value="${esc(m.id)}"` });
  items.push({ type: "sep" }, { type: "header", label: tr("agmSecEffort") });
  for (const v of EFFORTS) items.push({ type: "check", label: tr(EFFORT_KEYS[v]), checked: v === effort.value, attrs: `data-agm-act="config" data-config="effort" data-value="${esc(v)}"` });
  const name = known ? known.name : model.value ? short(model.value, 24) : tr("agmModelMenu");
  return triggerHTML("model", name, model.later || effort.later) + menuHTML({ id: "agc-menu-model", label: tr("agmModelMenu"), items });
}

/** Меню режиму: «Питати / Правки / План / Авто» (підписи наші); значень поза `UI_MODES` не пропонуємо ніколи, чужий поточний показуємо як «Питати». */
export function modeMenuHTML(config) {
  if (!config || typeof config !== "object") return "";
  const mode = shownOf(config, "mode");
  const shown = mode.value == null ? null : UI_MODES.includes(mode.value) ? mode.value : "manual";     // чату ще нема (`null`): режиму не вигадуємо — кнопка називає меню, галочок нема
  const items = UI_MODES.map((v) => ({ type: "check", label: tr(MODE_KEYS[v]), checked: v === shown, attrs: `data-agm-act="config" data-config="mode" data-value="${esc(v)}"` }));
  const name = shown ? tr(MODE_KEYS[shown]) : tr("agmModeMenu");
  /* «Авто» (дозволи не питаються) лишає на кнопці постійну тиху позначку: `data-agm-mode="auto"` малює крапку зі стилю, а `aria-label` називає режим словами. */
  return triggerHTML("mode", name, mode.later, `data-agm-mode="${esc(shown ?? "")}" aria-label="${esc(`${tr("agmModeMenu")}: ${name}`)}"`)
    + menuHTML({ id: "agc-menu-mode", label: tr("agmModeMenu"), items });
}

/** Чипи пачки: `#n` і початок тексту, клік знімає пін із пачки. `pins` — `[{id, n, text}]` (пін береться з джерела `agent-sources`). */
export function chipsHTML(pins) {
  const list = arr(pins);
  if (!list.length) return "";
  /* Поки знімок коментарів не знає піна, номера нема: чип без «#?», лише початок тексту. */
  return `<div class="agc-chips" role="group" aria-label="${esc(tr("agmChipsLabel"))}">${list.map((p) => chipHTML({
    label: `${num(p.n) ? `#${num(p.n)} ` : ""}${short(p.text, 24)}`.trim(), icon: "x",
    attrs: `data-agm-act="batch-remove" data-pin="${esc(p.id)}" aria-label="${esc(tr("agmBatchRemove"))}${num(p.n) ? `: #${num(p.n)}` : ""}"`,
  })).join("")}</div>`;
}

/**
 * Композер: чипи пачки, поле ДС (`replyFieldHTML`: його власний підвал сховано стилем, бо «Відправити» живе в рядку нижче й відправляє й без тексту, коли в пачці є піни),
 * меню моделі й режиму з налаштувань адаптера, «Відправити» з числом пачки ВСЕРЕДИНІ («↑ N») і, поки хід іде, «Стоп» ПОРУЧ: відправка тоді ставить наступну
 * пачку в чергу. Блок черги стоїть над полем, зростаючи з ним в одну форму. Підказок у полі нема: лише `aria-label` (`replyFieldHTML` вимагає непорожній
 * `placeholder`, тож атрибут знімається після побудови).
 */
export function composerHTML({ config = null, pins = [], text = "", ready = false, running = false, queued = null, queuedPins = [], externalWorking = false } = {}) {
  const n = arr(pins).length;
  const can = canSend({ pending: n, text, ready, queuedTurn: !!queued });
  const label = tr("agmInputLabel");
  const field = replyFieldHTML({ id: "agc", value: text, placeholder: label, sendLabel: tr("agmSend"), cancelLabel: tr("agmStop"), open: true, attrs: 'data-agm="field"' })
    .replace(` placeholder="${esc(label)}"`, "");
  const menus = config ? modelMenuHTML(config) + modeMenuHTML(config) : "";
  const stop = running ? buttonHTML({ label: tr("agmStop"), icon: "stop", iconOnly: true, kind: "line", attrs: 'data-agm-act="cancel"' }) : "";
  const warn = externalWorking ? tr("agmExternalWarn") : "";
  const sendLabel = n > 0 ? `${tr("agmSend")}: ${n}` : tr("agmSend");
  const send = n > 0
    ? buttonHTML({ label: String(n), icon: "up", kind: "primary", disabled: !can, attrs: `data-agm-act="send" aria-label="${esc(sendLabel)}" data-tip="${esc(warn || sendLabel)}"` })
    : buttonHTML({ label: warn ? `${sendLabel}. ${warn}` : sendLabel, icon: "up", iconOnly: true, kind: "primary", disabled: !can, attrs: 'data-agm-act="send"' });
  return `<div class="agc-cwrap">${queueRowHTML(queued, queuedPins)}<div class="agc-composer" data-agm="composer">${chipsHTML(pins)}${field}`
    + `<div class="agc-bar">${menus}<span class="agc-bar__sp"></span>${stop}${send}</div></div></div>`;
}

/**
 * Блок черги над композером (v5): «Наступна пачка · N» (хід чекає, поки йде попередній) з × і рядки пінів (номер і текст), або причина, чому хід ще не
 * стартував. `queuedPins` — `[{id, n, text}]` пінів цього ходу з довідника.
 */
export function queueRowHTML(turn, pins = []) {
  const key = queueKey(turn);
  if (!key) return "";
  const n = arr(turn.pins).length;
  const head = n > 0 ? `<span class="agc-queue__n">${esc(tr("agmQueueNext", n))}</span>` : "";
  const wf = turn.waitingFor && typeof turn.waitingFor === "object" ? turn.waitingFor : null;       // хід чекає, поки в цій задачі доїде інший чат: називаємо його
  const why = key === "agmQueueTask" && wf ? tr("agmQueueTaskChat", typeof wf.title === "string" && wf.title.trim() ? short(wf.title, 40) : tr("agmTabChat")) : tr(key);
  const rows = arr(pins).map((p) => `<div class="agc-q-row">${bubble(p.n)}<span class="agc-q-row__t">${esc(short(p.text, 80))}</span></div>`).join("");
  return `<div class="agc-queue" role="group" aria-label="${esc(n > 0 ? tr("agmQueueNext", n) : why)}"><div class="agc-queue__h">${head}<span class="agc-queue__why">${esc(why)}</span>`
    + buttonHTML({ label: tr("agmQueueCancel"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="queue-cancel"' }) + `</div>${rows}</div>`;
}

/** Картка дозволу: що саме агент хоче зробити, поза межами задачі — застереження; кнопки лише з видів, які запит запропонував. */
export function permissionCardHTML(row) {
  const long = row.truncated === true && typeof row.full === "string";          // ціль обрізано в рядку картки: людина бачить усе під розгортанням
  /* «Завжди для цього» — кожен виклик цього інструмента. Його нема для виходу з плану (A1 `NEVER_ALWAYS`) і коли людина не бачить виклику цілком (обрізано чи довше за ліміт). `options` — рядки видів (A1 `describe`). */
  const noAlways = row.tool === "ExitPlanMode" || long || row.overflow === true;
  const kinds = arr(row.options).map((o) => (o && typeof o === "object" ? o.kind : o)).filter((k) => typeof k === "string" && Object.hasOwn(BUTTON_KINDS, k) && !(noAlways && k === "allow_always"));
  const what = own({ edit: "agmWhatEdit", run: "agmWhatRun", open: "agmWhatOpen", read: "agmWhatRead", search: "agmWhatSearch" }, row.what, "agmWhatOther");
  /* Відповідь вже в дорозі (`pending`): кнопок нема, підсумок покаже подія `.done`; другий клік не шле другий запит. */
  const buttons = row.answered === "pending" ? ""
    : row.answered ? `<span class="agc-card__done">${esc(tr(row.answered === "reject_once" || row.answered === "cancelled" ? "agmDenied" : "agmAllowed"))}</span>`
    : kinds.map((k) => buttonHTML({ label: tr(BUTTON_KINDS[k]), kind: k === "allow_once" ? "primary" : k === "reject_once" ? "line" : "ghost", size: "sm",
      attrs: `data-agm-act="perm" data-request="${esc(row.request)}" data-option="${esc(k)}"` })).join("");
  return `<div class="agc-card agc-card--perm" data-request="${esc(row.request)}"><div class="agc-card__head">${esc(tr(what))}</div>`
    + `<code class="agc-card__target">${esc(row.target || "")}</code>`
    + (long ? `<details class="agc-card__full"><summary>${esc(tr(row.what === "other" ? "agmShowAll" : "agmShowFull"))}</summary><code class="agc-card__target">${esc(row.full)}</code></details>` : "")
    + (row.outside ? `<div class="agc-card__warn">${esc(tr("agmOutside"))}</div>` : "")
    + `<div class="agc-card__acts">${buttons}</div></div>`;
}

/** Картка питання (`elicitation`, форма): варіанти як є, власна відповідь окремим полем, «Відповісти»/«Пропустити». */
export function askCardHTML(row) {
  const qs = arr(row.questions).map((q, i) => {
    const type = q.multi ? "checkbox" : "radio";
    /* Ім'я групи радіо несе id запиту: відповіджена картка лишається в чаті, і спільне імʼя з'єднало б радіо двох карток в одну групу (вибір в одній скидав би іншу). */
    const opts = arr(q.options).map((o) => `<label class="agc-opt"><input type="${type}" name="agc-q-${esc(row.request)}-${i}" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join("");
    const custom = q.custom ? `<input class="agc-custom" type="text" maxlength="500" aria-label="${esc(tr("agmAskCustom"))}">` : "";
    return `<fieldset class="agc-q" data-key="${esc(q.key)}" data-multi="${q.multi ? "1" : "0"}"><legend>${esc(q.label)}</legend>${opts}${custom}</fieldset>`;
  }).join("");
  const acts = row.answered === "pending" ? "" : row.answered ? `<span class="agc-card__done">${esc(tr(row.answered === "accept" ? "agmAnswered" : "agmSkipped"))}</span>`
    : buttonHTML({ label: tr("agmAskAccept"), kind: "primary", size: "sm", attrs: `data-agm-act="ask-accept" data-request="${esc(row.request)}"` })
      + buttonHTML({ label: tr("agmAskDecline"), kind: "line", size: "sm", attrs: `data-agm-act="ask-decline" data-request="${esc(row.request)}"` });
  return `<div class="agc-card agc-card--ask" data-request="${esc(row.request)}">${row.message ? `<div class="agc-card__head">${esc(row.message)}</div>` : ""}${qs}<div class="agc-card__acts">${acts}</div></div>`;
}

/** «Працює…» з мерехтінням (одне над словом і трьома крапками, як в острівці) і поточною дією (останній незавершений інструмент): що саме й де. */
export function workingHTML(act) {
  const what = act ? tr(own(ACT_KEYS, act.kind, "agmActOther")) : "";
  const where = act ? [rawTitle(act.title) ? "" : act.title, act.where].filter(Boolean).map((x) => short(x, 60)).join(" · ") : "";   // внутрішня назва (`mcp__…`) — лише слово дії, без неї
  return `<div class="agc-work" role="status"><span class="agc-work__t">${esc(tr("agmWorking"))}</span>`
    + (act ? `<span class="agc-work__what">${esc(what)}${where ? `: ${esc(where)}` : ""}</span>` : "") + `</div>`;
}

/** Блок «Деталі · N»: службові рядки ходу (інструменти — назва дії; внутрішні назви `mcp__…` і `сервер.дія` замінює слово дії; роздуми). Згорнутий; службові інструменти пропущено. */
export function detailsHTML(rows) {
  const items = arr(rows).filter((r) => !(r.kind === "tool" && r.fold));
  if (!items.length) return "";
  const body = items.map((r) => r.kind === "thought" ? `<div class="agc-thought">${renderText(r.text)}</div>`
    : `<div class="agc-tool" data-status="${esc(r.status || "")}"><span class="agc-tool__title">${esc(rawTitle(r.title) || !r.title ? tr(own(ACT_KEYS, r.tool, "agmActOther")) : r.title)}</span>${r.status === "stopped" ? `<span class="agc-tool__stop">${esc(tr("agmToolStopped"))}</span>` : ""}</div>`).join("");
  return `<details class="agc-details"><summary>${esc(tr("agmDetails", items.length))}</summary>${body}</details>`;
}

/** Кінець ходу: помилка (одним рядком), «зупинено» або результати по пінах останнього повідомлення з «Повторити» для повернених у пачку. */
export function turnEndHTML(row, userRow) {
  /* Тексту помилки адаптера (`error.text`) не показуємо ніколи: імена винятків і внутрішні коди — не для дизайнера. Речення стоїть за видом помилки. */
  if (row.error) return `<div class="agc-turn agc-turn--err" role="alert">${esc(tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol")))}</div>`;
  if (row.cancelled) return `<div class="agc-turn">${esc(tr("agmTurnStopped"))}</div>`;
  const pins = arr(userRow && userRow.pins);
  if (!pins.length) return `<div class="agc-turn">${esc(tr("agmTurnDone"))}</div>`;
  const li = pins.map((p) => {
    const r = (row.results || {})[p.id] || null;
    const key = resultKey(r);
    const again = r === "back" ? buttonHTML({ label: tr("agmRetry"), kind: "ghost", size: "xs", attrs: `data-agm-act="retry" data-pin="${esc(p.id)}"` }) : "";
    return `<li class="agc-res${r ? ` agc-res--${esc(r)}` : ""}">${bubble(p.n, r === "question" ? "ask" : "ink")}<span class="agc-res__t">${esc(short(p.text, 80))}</span>`
      + `<span class="agc-res__s">${key ? esc(tr(key)) : ""}</span>${again}</li>`;
  }).join("");
  return `<ul class="agc-results">${li}</ul>`;
}

/** Картка «Агент мовчить N хв»: «Зупинити» або «Чекати далі» (після відповіді кнопки зникають). */
export function silentCardHTML(row) {
  const acts = row.dismissed ? "" : `<div class="agc-card__acts">${buttonHTML({ label: tr("agmSilentStop"), kind: "line", size: "sm", attrs: 'data-agm-act="cancel"' })}`
    + `${buttonHTML({ label: tr("agmSilentWait"), kind: "ghost", size: "sm", attrs: 'data-agm-act="silent-wait"' })}</div>`;
  return `<div class="agc-card agc-card--silent"><div class="agc-card__head">${esc(tr("agmSilent", row.minutes))}</div>${acts}</div>`;
}

/** Картка збою процесу агента з «Перезапустити» (історію чату Claude Code підніме сам). */
export function crashCardHTML() {
  return `<div class="agc-card agc-card--crash" role="alert"><div class="agc-card__head">${esc(tr("agmCrash"))}</div>`
    + `<div class="agc-card__acts">${buttonHTML({ label: tr("agmRestart"), kind: "primary", size: "sm", attrs: 'data-agm-act="restart"' })}</div></div>`;
}

/** Повідомлення чату за видом рядка моделі; `ctx.userRow` — останнє повідомлення дизайнера (для результатів пінів). */
export function messageHTML(row, ctx = {}) {
  switch (row.kind) {
    case "user": return `<div class="agc-msg agc-msg--user">${row.text ? `<div class="agc-user">${esc(row.text)}</div>` : ""}${row.pins && row.pins.length
      ? `<div class="agc-ub">${row.pins.map((p) => `<div class="agc-ubr">${bubble(p.n)}<span class="agc-ubr__t">${esc(p.text || "")}</span>`
        + `${ctx.edited && ctx.edited.has(p.id) ? `<span class="agc-ubr__edit">${esc(tr("agmPinEdited"))}</span>` : ""}</div>`).join("")}</div>` : ""}</div>`;
    case "text": return `<div class="agc-msg agc-msg--agent">${renderText(row.text)}</div>`;
    case "permission": return permissionCardHTML(row);
    case "ask": return askCardHTML(row);
    case "turnEnd": return row.dup ? "" : turnEndHTML(row, ctx.userRow);
    case "error":
      if (row.errKind === "protocol") return "";                                   // окрема помилка протоколу не завершила хід: нічого не показуємо (контролер пише `console.warn`)
      return `<div class="agc-turn agc-turn--err" role="alert">${esc(tr(own(ERROR_KEYS, row.errKind, "agmErrProtocol")))}`
      + `${row.errKind === "gone" && !row.replay ? buttonHTML({ label: tr("agmDelete"), kind: "line", size: "sm", attrs: 'data-agm-act="chat-delete-ask"' }) : ""}</div>`;
    case "silent": return silentCardHTML(row);
    default: return "";
  }
}

/**
 * Весь чат: блоки по порядку (службові рядки злито в «Деталі»), «Працює…» поки хід іде, картка збою наприкінці. `edited` — id пінів, текст яких змінили
 * після відправки: їхній рядок у повідомленні ходу, що йде, каже «змінено після відправки» (агент тримає старий текст).
 */
export function chatHTML(chat, { edited = [] } = {}) {
  let userRow = null;
  const lastUser = [...chat.rows].reverse().find((r) => r.kind === "user");
  const mark = chat.turnOpen && edited.length ? new Set(edited) : null;
  const crash = crashed(chat);
  // Збій процесу ДО ходу: останній рядок — окремий `error process`, а картка збою (з «Перезапустити») каже те саме. Лишаємо ОДИН алерт — картку збою, бо вона несе дію.
  // (`gone` не має картки збою: там лишається окремий рядок із «Видалити»; інші види помилок картку не замінюють.)
  const tail = [...chat.rows].reverse().find((r) => !(r.kind === "turnEnd" && r.dup));
  const absorbed = crash && tail && tail.kind === "error" && tail.errKind === "process" ? tail : null;
  let deniedShown = false;                                                         // один рядок «міст не зміг спитати» на хід: після блоку «Деталі», де стоїть відмова
  const out = groupRows(chat.rows).map((b) => {
    if (b === absorbed) return "";
    if (b.kind === "details") {
      const denied = !deniedShown && b.rows.some(bridgeDenied);
      if (denied) deniedShown = true;
      return detailsHTML(b.rows) + (denied ? `<div class="agc-turn agc-turn--err" role="alert">${esc(tr("agmBridgeDenied"))}</div>` : "");
    }
    if (b.kind === "user") { userRow = b; deniedShown = false; }
    return messageHTML(b, { userRow, edited: b === lastUser ? mark : null });
  });
  if (chat.turnOpen) out.push(workingHTML(activity(chat)));
  if (crash) out.push(crashCardHTML());
  return out.join("");
}
```

**Edit 29: `app/ds-segment.js`.** The status segment carries DS badges (spec A7: «`ds-segment` with DS badges»). An item may have a `badge` (a number or a short text; `0`, an empty value and `null` draw nothing): the item draws `badgeHTML({ size: "sm" })` after its label. Nothing else of the segment changes, so every existing segment renders byte for byte as before.

Find (exactly once):

```js
import { ico } from "./icons.js";
```

Replace with:

```js
import { ico } from "./icons.js";
import { badgeHTML } from "./ds-tag.js";
```

**Edit 30: `app/ds-segment.js`.**

Find (exactly once):

```js
      + (it.label ? `<span>${esc(it.label)}</span>` : "")
```

Replace with:

```js
      + (it.label ? `<span>${esc(it.label)}</span>` : "")
      + (it.badge ? badgeHTML({ text: String(it.badge), size: "sm" }) : "")      // число біля розділу (0, "" і null не малюються)
```

**Edit 30a: `tests/ds-segment.test.mjs`.** Added right after the last test of the file (no blank line between, as committed).

Find (exactly once):

```js
  assert.equal(segKey([{ value: "a", disabled: true }], "a", "ArrowRight"), null);
});
```

Replace with:

```js
  assert.equal(segKey([{ value: "a", disabled: true }], "a", "ArrowRight"), null);
});
test("пункт із `badge`: бейдж ДС 18 px після підпису; 0, порожнє й null не малюють нічого; решта розмітки без змін", () => {
  const items = (badge) => [{ value: "a", label: "Open", badge }, { value: "b", label: "Done" }];
  const html = segmentHTML({ label: "Tabs", size: "sm", items: items(3), value: "a" });
  assert.match(html, /<span>Open<\/span><span class="ds-badge ds-badge--sm">3<\/span><\/button>/);
  for (const none of [0, "", null, undefined]) assert.doesNotMatch(segmentHTML({ label: "Tabs", size: "sm", items: items(none), value: "a" }), /ds-badge/, String(none));
  assert.equal(segmentHTML({ label: "Tabs", size: "sm", items: items(0), value: "a" }), segmentHTML({ label: "Tabs", size: "sm", items: [{ value: "a", label: "Open" }, { value: "b", label: "Done" }], value: "a" }));
  assert.match(segmentHTML({ label: "Tabs", items: [{ value: "a", label: "<b>", badge: "<i>" }], value: "a" }), /&lt;i&gt;/);
});
```

- [ ] **Step 4: Run it and watch it pass**

Run: `node --test tests/agent-views.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" views-bypass-offered views-perm-offers-unrequested views-truncated-offers-always views-full-unescaped views-truncated-no-expander views-ask-label-unescaped views-user-text-unescaped views-folded-tool-shown views-stop-missing-while-running views-placeholder-returns views-config-reads-wrong-field views-held-ignored views-retry-for-every-pin views-silent-buttons-stay views-crash-card-missing views-working-line-missing views-chip-cannot-remove views-queue-count-missing views-error-codes-unmapped views-gone-no-delete views-user-rows-text-missing views-external-tip-missing views-error-code-proto views-radio-name-shared views-perm-pending-keeps-buttons views-ask-pending-keeps-buttons views-queue-waitingfor-ignored views-chip-text-uncapped views-auto-marker-missing views-held-marker-missing views-raw-title-in-working views-raw-title-in-details views-error-text-shown views-error-kind-proto views-edited-mark-missing views-edited-mark-after-turn views-edited-mark-on-old-messages views-login-copy-missing views-login-command-missing views-loadfailed-no-recheck views-limit-billing-generic views-status-no-badges segment-badge-zero-drawn segment-badge-never views-exitplan-offers-always views-overflow-offers-always views-showall-label-missing views-pending-ignored views-pending-equal-marked views-model-fullid-unmatched views-effort-section-missing views-mode-foreign-shown views-runtime-seam-attr-missing views-runtime-auth-unknown-as-logged-out views-runtime-platform-recheck views-runtime-busy-missing views-runtime-bad-claude-as-missing views-protocol-row-shown views-task-missing-unmapped views-ask-value-is-label views-dup-row-rendered model-pre-turn-process-error-twice views-null-mode-invented views-updating-unmapped rt-card-prints-raw-warning views-bridge-denied-missing views-bridge-denied-per-block views-bridge-denied-no-turn-reset views-bridge-denied-any-status
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/agent-views.js tests/agent-views.test.mjs app/ds-segment.js tests/ds-segment.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): pure views for chat, composer, cards and runtime" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-views.js tests/agent-views.test.mjs app/ds-segment.js tests/ds-segment.test.mjs
```

## Task 7: Stylesheet and the persistent mount

**Why.** `renderAgentPanel` rewrites `innerHTML`, so anything appended to `#agent-panel` would be wiped on every paint (F7). The panel becomes a column of two children created once in `index.html`: `.ag-cards` (the only target of `renderAgentPanel`, `bindAgentPanel` and `disposeAgentPanel`, wired in Task 10) and `.agc-host` (chat and composer). The stylesheet is DS-token only; a guard test reads the CSS and fails on a hex colour, a pixel size other than 1px/2px, a literal duration, `box-shadow` or `z-index`, on a view class without a rule, on a rule whose class no markup emits (J5: dead rules do not stay; `.agc-top` and `.agc-turn__why` were removed for that), and on a missing `<link>`. J2: the status segment (three items with their badges) must fit the 308 px panel. Measured live at the real panel width it overflowed (the segment needed 335–363 px against 283 available), so the bar's side padding is the token `--ds-g-4` and the items sit on `padding: 0 var(--ds-g-2); gap: var(--ds-g-2)` (a DS token, no literal): 286 to 291 px of 291 with 12/12/12 in the badges; with 99 in all three it is 2 px over (a known limit, hand check). Live test 36 measures it (Task 11) and the row `css-statusbar-items-default-padding` removes the item rule, which brings the default padding back.

**Files:** Create `app/agent-mode.css`, `tests/agent-mode-css.test.mjs`; Modify `app/index.html`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing test**


Create `tests/agent-mode-css.test.mjs`:

```js
// CSS режиму агента: кожен клас розмітки має правило, і в правилах лише токени ДС (жодних літералів кольору, кегля, радіуса, тіні, тривалості).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(ROOT, f), "utf8");
const css = read("app/agent-mode.css");
const used = new Set();
for (const f of ["app/agent-views.js", "app/agent-render.js"]) {
  for (const m of read(f).matchAll(/class="([^"$]*)/g)) for (const c of m[1].split(/\s+/)) if (c.startsWith("agc-")) used.add(c);
}
for (const r of ["done", "question", "back", "deleted"]) used.add("agc-res--" + r);          // `agc-res--${r}` збирається в рантаймі

test("кожен клас agc-* з розмітки має правило в agent-mode.css", () => {
  const missing = [...used].filter((c) => !new RegExp("\\." + c + "(?![\\w-])").test(css));       // точний клас, а не префікс іншого (`.agc-queue` ≠ `.agc-queue__n`)
  assert.deepEqual(missing, []);
});

test("кожне правило .agc-* має розмітку, що видає його клас (мертві правила не лишаються)", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
  const dead = [...new Set([...body.matchAll(/\.(agc-[\w-]+)/g)].map((m) => m[1]))].filter((c) => !used.has(c) && !new RegExp("(?<![\\w-])" + c + "(?![\\w-])").test(markup));
  assert.deepEqual(dead, []);
});

test("правила не вживають літералів: лише var(--ds-*), 0, 1px і 2px", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, "hex-колір");
  assert.doesNotMatch(body, /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/, "кольорова функція");
  assert.doesNotMatch(body, /[^\w-](?:[3-9]|\d{2,})\.?\d*px\b/, "піксельний літерал, крім 1px і 2px");
  assert.doesNotMatch(body, /\d\.?\d*m?s\b(?![\w-])/, "тривалість");
  assert.doesNotMatch(body, /box-shadow|z-index/, "тіні й z-index не потрібні цій розмітці");
  for (const m of body.matchAll(/(?:animation|transition)\s*:([^;}]*)/g)) if (m[1].trim() !== "none") assert.match(m[1], /var\(--ds-d-\d\)/, "рух лише через токен тривалості: " + m[1]);
});

test("жоден клас agc-* не містить слова pin (запобіжник principle6)", () => {
  assert.deepEqual([...used].filter((c) => /pin/i.test(c)), []);
});

test("чипи пачки мають стелю висоти з прокруткою: пачка без ліміту не виштовхує чат (M4)", () => {
  assert.match(css, /\.agc-chips\{[^}]*max-height:calc\(var\(--ds-h-2\)\*4\)[^}]*overflow:auto/);
});

test("«Авто» лишає на кнопці режиму постійну тиху позначку: крапка з токенів (спека A3)", () => {
  assert.match(css, /\[data-agm-mode="auto"\]::after\{[^}]*background:var\(--ds-warn\)/);
  assert.match(read("app/agent-views.js"), /data-agm-mode=/);
});

test("оболонка підключає файл", () => {
  assert.match(read("app/index.html"), /<link rel="stylesheet" href="agent-mode\.css">/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-mode-css.test.mjs`

Expected: FAIL (`ENOENT … agent-mode.css`).

- [ ] **Step 3: Implement**

Create `app/agent-mode.css`:

```css
/* Режим агента «Тут» (agent-views.js): лише токени ДС, жодних літералів кольору, кегля, радіуса, тіні й тривалості (рух — лише через `--ds-d-*`).
   Панель `#agent-panel` — колонка: `.ag-cards` (шапка, смуга статусів, картки правок) і `.agc-host` (середовище, чат, черга, композер). */
.ag-cards{display:flex;flex-direction:column;flex:1;min-height:0}
.agc-host{flex:none;min-height:0;display:flex;flex-direction:column}
.insp.ag:not([data-agc-tab="chat"]):not([data-agc-fail]) .agc-host{display:none}
.insp.ag[data-agc-tab="chat"] .ag-cards{flex:none}
.insp.ag[data-agc-tab="chat"] .ag-cards .ag-body{display:none}
.insp.ag[data-agc-tab="chat"] .agc-host{flex:1}
.agc-statusbar{flex:none;padding:0 var(--ds-g-4) var(--ds-g-3)}
/* Чотири вкладки з лічильниками не вміщуються в панель зі штатними відступами пунктів (на одній цифрі сегмент ~335 при 283): тісніші пункти — підписи й лічильники цілі */
.agc-statusbar .ds-seg__item{padding:0 var(--ds-g-2);gap:var(--ds-g-2)}
.agc-chat{flex:1;min-height:0;overflow:auto;padding:var(--ds-g-3) 0}

.agc-rt{display:flex;align-items:center;flex-wrap:wrap;gap:var(--ds-g-3);margin:var(--ds-g-3) var(--ds-g-5);padding:var(--ds-g-4);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-2);background:var(--ds-bg-raised)}
.agc-rt__name{color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agc-rt__state{color:var(--ds-fg-2);font-size:var(--ds-fs-3);flex:1}
.agc-rt[data-state="ready"] .agc-rt__state{color:var(--ds-ok)}
.agc-rt__ver{color:var(--ds-fg-3);font-family:var(--ds-mono);font-size:var(--ds-fs-2)}
.agc-rt__busy{color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agc-rt__why{flex-basis:100%;color:var(--ds-fg-3);font-size:var(--ds-fs-2);overflow-wrap:anywhere}
.agc-rt__acts{display:flex;gap:var(--ds-g-2)}

.agc-composer{flex:none;display:flex;flex-direction:column;gap:var(--ds-g-3);padding:var(--ds-g-4) var(--ds-g-5);border-top:1px solid var(--ds-line-1);background:var(--ds-bg-panel)}
.agc-composer .ds-reply__foot{display:none}
.agc-chips{display:flex;flex-wrap:wrap;gap:var(--ds-g-2);max-height:calc(var(--ds-h-2)*4);overflow:auto}
.agc-bar{display:flex;align-items:center;gap:var(--ds-g-2);flex-wrap:wrap}
.agc-bar__sp{flex:1}
.agc-bar [data-agm-mode="auto"]::after{content:"";flex:none;width:var(--ds-g-2);height:var(--ds-g-2);border-radius:50%;background:var(--ds-warn)}
.agc-cwrap{flex:none;display:flex;flex-direction:column}
.agc-cwrap:has(.agc-queue) .agc-composer{border-top:0}
.agc-queue{display:grid;gap:var(--ds-g-1);margin:0 var(--ds-g-5);padding:var(--ds-g-2);border-radius:var(--ds-r-3) var(--ds-r-3) 0 0;background:var(--ds-bg-sunken);border:1px solid var(--ds-line-1);border-bottom:0;color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agc-queue__h{display:flex;align-items:center;gap:var(--ds-g-3);padding:0 var(--ds-g-3)}
.agc-queue__n{color:var(--ds-fg-1);font-weight:var(--ds-fw-2)}
.agc-queue__why{flex:1;min-width:0}
.agc-q-row{display:flex;align-items:center;gap:var(--ds-g-2);min-height:var(--ds-h-2);padding-left:var(--ds-g-3);min-width:0}
.agc-q-row__t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.agc-msg{padding:var(--ds-g-2) var(--ds-g-5);color:var(--ds-fg-1);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);overflow-wrap:anywhere}
.agc-msg--user{display:flex;flex-direction:column;gap:var(--ds-g-2);align-items:flex-end}
.agc-user{max-width:85%;padding:var(--ds-g-3) var(--ds-g-4);border-radius:var(--ds-r-2);background:var(--ds-bg-raised);white-space:pre-wrap}
.agc-ub{display:grid;gap:var(--ds-g-3);max-width:85%}
.agc-ubr{display:flex;align-items:flex-start;gap:var(--ds-g-3)}
.agc-ubr .ds-bubble{flex:none;margin-top:1px}
.agc-ubr__t{flex:1;min-width:0;overflow-wrap:anywhere;text-align:start}
.agc-ubr__edit{flex:none;color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agc-msg--agent{max-width:100%}
.agc-p{margin:0 0 var(--ds-g-4)}
.agc-list{margin:0 0 var(--ds-g-4);padding-left:var(--ds-g-6)}
.agc-code{padding:0 var(--ds-g-2);border-radius:var(--ds-r-1);background:var(--ds-bg-sunken);font-family:var(--ds-mono);font-size:var(--ds-fs-2)}
.agc-pre{margin:0 0 var(--ds-g-4);padding:var(--ds-g-4);overflow:auto;border-radius:var(--ds-r-2);background:var(--ds-bg-sunken);font-family:var(--ds-mono);font-size:var(--ds-fs-2)}

.agc-work{display:flex;gap:var(--ds-g-3);align-items:baseline;padding:var(--ds-g-2) var(--ds-g-5);font-size:var(--ds-fs-3)}
.agc-work__t{color:transparent;background:linear-gradient(90deg,var(--ds-fg-3) 40%,var(--ds-fg-1) 50%,var(--ds-fg-3) 60%) 100% 0/250% 100% no-repeat;-webkit-background-clip:text;background-clip:text;animation:agc-shimmer calc(var(--ds-d-4)*5) linear infinite}
@keyframes agc-shimmer{from{background-position:100% 0}to{background-position:0 0}}
@media (prefers-reduced-motion:reduce){.agc-work__t{animation:none;color:var(--ds-fg-2);background:none}}
.agc-work__what{color:var(--ds-fg-3);font-size:var(--ds-fs-2);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.agc-details{margin:0 var(--ds-g-5);color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agc-details summary{cursor:pointer;padding:var(--ds-g-2) 0}
.agc-tool{display:flex;gap:var(--ds-g-3);padding:var(--ds-g-1) 0}
.agc-tool__title{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agc-tool[data-status="failed"] .agc-tool__title{color:var(--ds-fg-2)}
.agc-tool__stop{color:var(--ds-fg-2)}
.agc-thought{padding:var(--ds-g-2) 0;color:var(--ds-fg-3)}

.agc-card{display:flex;flex-direction:column;gap:var(--ds-g-3);margin:var(--ds-g-3) var(--ds-g-5);padding:var(--ds-g-4);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-2);background:var(--ds-bg-raised)}
.agc-card--perm{border-inline-start:2px solid var(--ds-accent)}
.agc-card--ask{border-inline-start:2px solid var(--ds-pick)}
.agc-card--silent,.agc-card--crash{border-inline-start:2px solid var(--ds-warn)}
.agc-card__head{color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agc-card__target{padding:var(--ds-g-3);border-radius:var(--ds-r-1);background:var(--ds-bg-sunken);font-family:var(--ds-mono);font-size:var(--ds-fs-2);overflow-wrap:anywhere}
.agc-card__full{color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agc-card__full summary{cursor:pointer;padding:var(--ds-g-2) 0}
.agc-card__warn{color:var(--ds-fg-1);font-size:var(--ds-fs-2)}
.agc-card__acts{display:flex;gap:var(--ds-g-3);flex-wrap:wrap}
.agc-card__done{color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agc-q{margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:var(--ds-g-3)}
.agc-q legend{padding:0;color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agc-opt{display:flex;align-items:center;gap:var(--ds-g-3);color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agc-custom{padding:var(--ds-g-3) var(--ds-g-4);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-1);background:var(--ds-bg-base);color:var(--ds-fg-1);font:inherit}

.agc-turn{display:flex;gap:var(--ds-g-3);flex-wrap:wrap;margin:var(--ds-g-3) var(--ds-g-5);color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agc-turn--err{color:var(--ds-fg-1)}
.agc-results{list-style:none;margin:var(--ds-g-3) var(--ds-g-5);padding:0;display:grid;gap:var(--ds-g-2)}
.agc-res{display:flex;align-items:center;gap:var(--ds-g-3);min-height:var(--ds-h-2);padding:var(--ds-g-2) var(--ds-g-4);border-radius:var(--ds-r-2);background:var(--ds-bg-sunken);font-size:var(--ds-fs-2);color:var(--ds-fg-2)}
.agc-res .ds-bubble{flex:none}
.agc-res__s{flex:none}
.agc-res__t{flex:1;min-width:0;overflow-wrap:anywhere;color:var(--ds-fg-1)}
.agc-res--done .agc-res__s{color:var(--ds-ok)}
.agc-res--question .agc-res__s{color:var(--ds-fg-1)}
.agc-res--back .agc-res__s,.agc-res--deleted .agc-res__s{color:var(--ds-fg-3)}
```

**Edit 4: `app/index.html`.** The two persistent children.

Find (exactly once):

```html
<aside id="agent-panel" class="insp ag" hidden aria-label="Агент"></aside>
```

Replace with:

```html
<aside id="agent-panel" class="insp ag" hidden aria-label="Агент"><div class="ag-cards"></div><div class="agc-host"></div></aside>
```

**Edit 5: `app/index.html`.** The stylesheet link.

Find (exactly once):

```html
<link rel="stylesheet" href="styles.css">
```

Replace with:

```html
<link rel="stylesheet" href="styles.css">
<link rel="stylesheet" href="agent-mode.css">
```

- [ ] **Step 4: Run it and watch it pass**

Run: `node --test tests/agent-mode-css.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" css-literal-color css-rule-missing css-not-linked css-motion-literal css-statusbar-items-default-padding css-dead-rule-left
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/agent-mode.css app/index.html tests/agent-mode-css.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): DS-token stylesheet and the persistent panel mount" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-mode.css app/index.html tests/agent-mode-css.test.mjs
```

## Task 8: Panel slots, status tabs and `inBatch`

**Why.** The head of the panel gets two slots (`ui.lead`: the ways tabs go BEFORE search and close; `ui.statusHTML`: the status segment under the head) and a filter `ui.tab` that maps the tabs to today's cards: «Відкриті» = new, «В роботі» = working, «Готові» = done (the done fold opens by itself). `tabCounts` feeds the segment's badges and `tabOfKey(model, key)` says which tab holds a card, so a focus or a scope can switch the segment to it (I2). `tabForSearch(model)` (J3) is the tab a search must land on when it is typed under «Чат» (where the cards are not shown): the first tab with matches in the order open, in work, done, and `open` when nothing matches (row `panel-search-tab-order`); the counts of the model already follow the query. A pin in the batch or in a running turn is not «waiting for the agent»: `commentItems` marks it `inBatch` and the counts, the `clean` state and the island do not count it (F13). A panel without slots renders exactly as in 0.43 — an assertion compares the old markup byte for byte.

**Files:** Modify `app/flow-edits-view.js`, `app/agent-sources.js`, `tests/flow-edits-view.test.mjs`, `tests/agent-sources.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests** (appended to the existing files)


**Edit 6: `tests/flow-edits-view.test.mjs`.** Add `tabCounts`, `tabOfKey` and `tabForSearch` to the import of the test.

Find (exactly once):

```js
routePanelEvent, toastKeyFor,
```

Replace with:

```js
routePanelEvent, toastKeyFor, tabCounts, tabOfKey, tabForSearch,
```

**Append: `tests/flow-edits-view.test.mjs`.**

```js
/* ═══ Режим «Тут»: слоти шапки, смуга статусів і фільтр секцій (панель без слотів — як була) ═══ */
const ALL = () => M([E("e1", { status: "new" }), E("e2", { status: "done" }), E("e3", { status: "done" }), E("e4", { status: "new", replies: [AGENT()] }), E("e5", { status: "working" })]);

test("слоти «Тут»: без lead, statusHTML і tab розмітка не змінюється", () => {
  const m = ALL();
  const base = HT(m);
  assert.doesNotMatch(base, /agc-statusbar|data-agm=/);
  assert.equal(HT(m, Object.assign(newUiState(), { lead: "", statusHTML: "", tab: undefined })), base);
  assert.equal(HT(m, Object.assign(newUiState(), { tab: "chat" })), base, "вкладка «Чат» секцій не фільтрує (їх ховає стиль)");
});

test("слоти «Тут»: lead стоїть у шапці перед пошуком і закриттям, смуга — під шапкою й перед тілом", () => {
  const ui = Object.assign(newUiState(), { lead: '<i id="LEAD"></i>', statusHTML: '<i id="STAT"></i>' });
  const html = HT(ALL(), ui);
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('id="LEAD"') > at('class="ag-title"'));
  assert.ok(at('id="LEAD"') < at('data-ag="search"'));
  assert.ok(at('data-ag="search"') < at('data-ag="close"'));
  assert.ok(at('class="agc-statusbar"') > at('data-ag="close"') && at('id="STAT"') < at('class="ag-body"'));
  assert.doesNotMatch(HT(ALL(), Object.assign(newUiState(), { lead: 5, statusHTML: null })), /LEAD|agc-statusbar/, "не рядок — слот ігнорується");
});

test("вкладки: відкриті — нові й ті, що чекають; в роботі — лише працює; готові — лише готові (розгорнуті); порожня — «нічого»", () => {
  const m = ALL();
  const open = HT(m, Object.assign(newUiState(), { tab: "open" }));
  assert.match(open, /data-it="e1"/); assert.match(open, /data-it="e4"/); assert.doesNotMatch(open, /data-it="e2"/); assert.doesNotMatch(open, /data-it="e5"/, "працює — не «відкрита»");
  const done = HT(m, Object.assign(newUiState(), { tab: "done" }));
  assert.match(done, /data-it="e2"/); assert.match(done, /data-it="e3"/); assert.doesNotMatch(done, /data-it="e1"/);
  const work = HT(m, Object.assign(newUiState(), { tab: "work" }));
  assert.match(work, /data-it="e5"/); assert.doesNotMatch(work, /data-it="e1"|data-it="e4"|data-it="e2"/);
  const none = HT(M([E("e1", { status: "new" })]), Object.assign(newUiState(), { tab: "work" }));
  assert.doesNotMatch(none, /data-it=/);
  assert.match(none, new RegExp(t("agNone")));
});

test("лічильники смуги: відкриті, в роботі, готові", () => {
  assert.deepEqual(tabCounts(ALL()), { open: 2, work: 1, done: 2 });
});

test("вкладка картки: нові й ті, що чекають, — «відкриті»; працює — «в роботі»; закриті — «готові»; чужий ключ — null", () => {
  const m = ALL();
  assert.deepEqual(["flow:e1", "flow:e4", "flow:e5", "flow:e2", "flow:e3", "flow:nope", "nope"].map((k) => tabOfKey(m, k)), ["open", "open", "work", "done", "done", null, null]);
});

test("вкладка для пошуку з «Чату»: перша зі збігами — відкриті, в роботі, готові; збігів нема — відкриті", () => {
  assert.equal(tabForSearch(ALL()), "open");
  assert.equal(tabForSearch(M([E("e5", { status: "working" }), E("e2", { status: "done" })])), "work", "відкритих нема: в роботі раніше за готові");
  assert.equal(tabForSearch(M([E("e2", { status: "done" })])), "done");
  assert.equal(tabForSearch(M([])), "open", "збігів нема ніде: відкриті");
});

test("пін у пачці «Тут» не рахується «очікує агента» (острівець), але лишається в списку й не дає «чисто»", () => {
  const item = (id, inBatch) => ({ key: "pin:" + id, source: "pin", id, n: 1, at: 1, type: "pin", state: "new", title: "T", where: "", flow: "", nodes: [], edge: null, diff: null,
    thread: [], last: "", askFirst: false, canUndo: false, canHistory: false, canEdit: true, canClose: true, canReopen: false, canTakeBack: false, canReset: false,
    overridden: false, edit: null, page: "", inBatch, haystack: "t" });
  const mk = (...items) => panelModel({ sources: [{ source: "pin", items }], checks: [], lookup: L, me: "Я" });
  const m = mk(item("a", true), item("b", false));
  assert.equal(m.counts.open, 1); assert.equal(m.counts.shown, 2);
  assert.equal(m.sections.queue.length, 2, "обидва видно в списку");
  const only = mk(item("a", true));
  assert.equal(only.counts.open, 0); assert.equal(only.empty, null, "є що показати — «чисто» не пишемо");
  assert.equal(summaryOfSources([{ source: "pin", items: [item("a", true)] }], [], null, L, t).open, 0);
});
```

**Append: `tests/agent-sources.test.mjs`.**

```js
test("inBatch: лише піни агента, яких назвала пачка «Тут»; без довідника — завжди false", () => {
  const cs = [C({ id: "a" }), C({ id: "b" }), C({ id: "t", _aud: "project", meta: { version: "1/welcome", assignee: "claude" } })];
  const r = commentItems(snap(...cs), { t, lookup: LOOK, me: "Я", inBatch: (id) => id === "a" || id === "t" });
  assert.deepEqual(r.pin.map((x) => [x.id, x.inBatch]), [["a", true], ["b", false]]);
  assert.equal(r.team[0].inBatch, false, "командні в пачку не потрапляють");
  assert.equal(run(C({ id: "a" })).pin[0].inBatch, false);
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `node --test tests/flow-edits-view.test.mjs tests/agent-sources.test.mjs`

Expected: FAIL (`tabCounts` is not exported; `inBatch` is missing).

- [ ] **Step 3: Implement**

**Edit 9: `app/agent-sources.js`.** `itemOf` takes `inBatch`.

Find (exactly once):

```js
function itemOf(c, source, { t, lookup, me }) {
```

Replace with:

```js
function itemOf(c, source, { t, lookup, me, inBatch = null }) {
```

**Edit 10: `app/agent-sources.js`.** The item carries the flag.

Find (exactly once):

```js
    key: `${source}:${c.id}`, source, id: c.id, n: c.n, at: stampMs(c.ts), type: source, state, title: str(c.text), where,
```

Replace with:

```js
    key: `${source}:${c.id}`, source, id: c.id, n: c.n, at: stampMs(c.ts), type: source, state, title: str(c.text), where,
    inBatch: source === "pin" && typeof inBatch === "function" && inBatch(c.id) === true,                 // піни в пачці чи в ході режиму «Тут»: острівець не рахує їх «очікує агента»
```

**Edit 11: `app/flow-edits-view.js`.**

Find (exactly once):

```js
  const counts = {
    open: open.length, awaiting:
```

Replace with:

```js
  const waiting = open.filter((i) => !(i.state === "new" && i.inBatch === true));   // пін у пачці «Тут» — не «чекає агента», але в списку лишається
  const counts = {
    open: waiting.length, shown: open.length, awaiting:
```

**Edit 12: `app/flow-edits-view.js`.**

Find (exactly once):

```js
counts.open === 0 ? "clean" : null;
```

Replace with:

```js
counts.shown === 0 ? "clean" : null;
```

**Edit 13: `app/flow-edits-view.js`.**

Find (exactly once):

```js
/** Усе тіло панелі рядком (для тестів і для `renderAgentPanel`). */
export function panelHTML(model, t, ui) {
```

Replace with:

```js
/** Лічильники смуги статусів режиму «Тут»: відкриті (чекають і нові), в роботі, готові. */
export function tabCounts(model) {
  const s = model.sections;
  return { open: s.awaiting.length + s.queue.filter((i) => i.state === "new").length, work: s.queue.filter((i) => i.state === "working").length, done: s.done.length };
}

/** Вкладка смуги статусів, де живе картка `key` (фокус із піна й скоуп з бейджа перемикають смугу на неї, щоб картка була видима): `open`, `work`, `done` чи `null`. */
export function tabOfKey(model, key) {
  const s = model.sections;
  if (s.awaiting.some((i) => i.key === key)) return "open";
  const q = s.queue.find((i) => i.key === key);
  if (q) return q.state === "working" ? "work" : "open";
  return s.done.some((i) => i.key === key) ? "done" : null;
}

/** Вкладка, на яку пошук переносить з «Чату» (картки лежать під вкладками статусів): перша зі збігами в порядку відкриті → в роботі → готові; збігів нема — відкриті. Лічильники моделі вже враховують запит. */
export function tabForSearch(model) {
  const c = tabCounts(model);
  return c.open > 0 ? "open" : c.work > 0 ? "work" : c.done > 0 ? "done" : "open";
}

/** Секції під вкладку смуги статусів (`ui.tab`): `open`, `work`, `done`; будь-що інше (і `chat`) — без фільтра. Чек-ліст і «осиротілі» лише без фільтра. */
function tabSections(s, tab) {
  if (tab === "open") return { ...s, queue: s.queue.filter((i) => i.state === "new"), checks: [], orphans: 0, done: [] };
  if (tab === "work") return { ...s, awaiting: [], queue: s.queue.filter((i) => i.state === "working"), checks: [], orphans: 0, done: [] };
  if (tab === "done") return { ...s, awaiting: [], queue: [], checks: [], orphans: 0 };
  return s;
}

/** Усе тіло панелі рядком (для тестів і для `renderAgentPanel`). Слоти режиму «Тут»: `ui.lead` (вкладки способу в шапці, перед пошуком), `ui.statusHTML`
 *  (смуга статусів під шапкою), `ui.tab` (фільтр секцій). Без слотів розмітка така сама, як була. */
export function panelHTML(model, t, ui) {
```

**Edit 14: `app/flow-edits-view.js`.**

Find (exactly once):

```js
  const top = `<div class="ag-top">${mark}${head}<button class="ag-ib" type="button" data-ag="search"
```

Replace with:

```js
  const lead = typeof ui.lead === "string" ? ui.lead : "";
  const top = `<div class="ag-top">${mark}${head}${lead}<button class="ag-ib" type="button" data-ag="search"
```

**Edit 15: `app/flow-edits-view.js`.**

Find (exactly once):

```js
  const s = model.sections;
  const parts = [];
  if (model.empty) parts.push(
```

Replace with:

```js
  const s = tabSections(model.sections, ui.tab);
  const tabbed = ui.tab === "open" || ui.tab === "work" || ui.tab === "done";
  const status = typeof ui.statusHTML === "string" && ui.statusHTML ? `<div class="agc-statusbar">${ui.statusHTML}</div>` : "";
  const parts = [];
  if (tabbed && s.awaiting.length + s.queue.length + s.done.length === 0) parts.push(`<div class="ag-empty">${agentMarkSlot("idle", 26, "agent-empty")}<span>${esc(t("agNone"))}</span></div>`);
  else if (!tabbed && model.empty) parts.push(
```

**Edit 16: `app/flow-edits-view.js`.**

Find (exactly once):

```js
    const open = ui.doneOpen || model.forceDone;
```

Replace with:

```js
    const open = ui.doneOpen || model.forceDone || ui.tab === "done";
```

**Edit 17: `app/flow-edits-view.js`.**

Find (exactly once):

```js
  return `${top}${scope}<div class="ag-body">
```

Replace with:

```js
  return `${top}${scope}${status}<div class="ag-body">
```

- [ ] **Step 4: Run them and watch them pass**

Run: `node --test tests/flow-edits-view.test.mjs tests/agent-sources.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" sources-inbatch-ignored panel-counts-include-batch panel-clean-with-batch-pins panel-lead-ignored panel-status-bar-ignored panel-tab-open-shows-working panel-tab-done-stays-folded panel-tab-work-shows-new panel-tab-of-key-working panel-tab-of-key-done panel-search-tab-order
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/flow-edits-view.js app/agent-sources.js tests/flow-edits-view.test.mjs tests/agent-sources.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): panel head slots, status tabs and batch pins out of the waiting counts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/flow-edits-view.js app/agent-sources.js tests/flow-edits-view.test.mjs tests/agent-sources.test.mjs
```

## Task 9: Controller (`app/agent-mode.js`)

**Why.** One controller per `space|task` key (I1: `isStale(ctl, key)`) owns: the stream (opened only when the way is «Тут», the runtime is ready and a chat exists), the batch (`GET batch` after turn, reset and history events), and every route. Behaviours the tests pin down:
- New chat: `chat {action:'new'}` answers `{chat: <row>}`; the id is `.chat.id` (F3) — the SSE URL never contains `[object Object]`.
- First read (I4, I11, A-I3, A-M3): the chats and the batch are read with one `Promise.allSettled` and applied as soon as BOTH have settled; the runtime is a separate request (`startRuntime`, at most one in flight) that is applied whenever it arrives, also after `load()` returned, with `ensureStream`, `reopenIfClosed` and a repaint (a cold runtime probe takes up to 30 s and must not hold the way, the counters or the island; its failure blocks nothing, and a late answer after `dispose()` changes nothing). A failed read retries up to `INIT_TRIES` times with `INIT_RETRY_MS` between them, then the panel shows the load-failure card and «Перевірити знову» re-runs the read. `loaded` depends on the chats and the batch only, and `leadHTML()` is `""` until it is true: the ways tabs appear only when the real way is known (before that «Зовні» would show as active for a space stored as «Тут»). A `ui-token` rejection in ANY of the first reads makes the controller dead and stops the retries: the body is the stale line, not the load-failure card, because a retry can never succeed (rows `mode-init-retries-after-stale`, `mode-stale-shows-retry-card`, `mode-load-waits-for-runtime`, `mode-lead-before-load`, `mode-late-runtime-no-stream`).
- Not ready (carry-over 1): the body is the runtime card INSTEAD of the chat, the composer is empty, the stream is not opened, and the choice of «Тут» is stored all the same.
- Stale token (B1, F7, G2): the stream's `{type:'stale'}` event stops the stream and keeps the error `ui-token` (a line, no crash card); the shell shows the toast (Task 10). The controller is then FINISHED (`dead`): the poll, `reconcile`, `reloadBatch`, `ensureStream` and `reopenIfClosed` do nothing, every `act` except the local ones (tabs, dismissing the silence card) returns at once, and a later click does not clear the line. The same happens after a `403 ui-token` on any route and, through `swallow`, on a read whose failure is otherwise ignored on purpose (the poll's batch read, `reloadBatch`, the batch re-read after an accepted POST). `swallow` is the one helper for those reads: any other error stays swallowed, a stale token is final.
- Closed conversation (carry-over 6, rewritten): when the panel is shown, the tab is «Чат», the environment is ready, the way is «Тут» and the current chat has `live === 'closed'` with a `sessionId`, `chat {action:'open', chat}` is posted once per chat per page load (`openedChats` lives in the shell). The replay comes from Deai's own journal by the stream: `history {phase:'reload'}` first, then the events with `replay: true`. A replayed `error` is history and never puts the chat into a live error state; a replayed turn that was unfinished arrives closed by the hub (running tools `stopped`, a synthetic `turn` end `state: 'failed'`, error `process`) and shows as failed history. A `closed` event with the reason `task-moved` reopens the chat quietly (no text, one reopen per move); other reasons only close it.
- Open cards after a reload (carry-over of the A2 `pending` list): the chats row carries `pending` (the open permission and question cards, the same fields as the events plus `request` and `type`), so a reloaded tab, a `reset` and a `history reload` rebuild the cards from it (`seedPending`); a request is never shown twice and a request already closed by a `.done` is not reopened by a stale list. A request that was asked with no live turn is denied by the runner without any event, so the UI has no path for it.
- Cards (I10): a permission or question card is marked pending at once; a second click sends nothing; a failure returns the card; `not-found` counts as success (the request is already closed elsewhere).
- Edited pins (carry-over 5): `edited` from the batch view is kept and is part of `sigOf`, as is `waitingFor` of a queued turn (carry-over 8).
- Send: double click is ignored while a request is in flight; the way and the sends are serialised (F2, F3, G1): a `way` click is ignored while another `way` or a send is in flight, a send does not go while the way is switching or is «Зовні» (`canSendNow` is false there), and an ignored `way` click still repaints the head (`changed(["head"])`, also when the controller is dead), because the DS segment has already moved its own pressed state and must be redrawn from `st.way`; what was sent leaves the field only after the server accepted it, and only that: the sent text is cut off the start of the field (leading whitespace dropped), text typed during the request stays, and a text edited so that it no longer starts with the sent one is kept as it is (A-M4); a failure keeps the text and shows one human line; «Повторити» re-adds the pin and sends.
- `queue {cancel:true}` answers `{back}`: its text goes into the composer BEFORE what is typed, its pins return to the batch.
- `config` answers `{held}`: `held: true` shows the value as waiting for the turn end, not as a failure; the next `config` event of the chat is the truth.
- The runtime is read with the first load and again by «Перевірити знову» (`runtime?fresh=1`); there is no install route, no install polling and no timer (carry-over 3, 4, 10 are obsolete). The test seam (`snapshot.seam`) writes ONE `console.warn` per page load (the set of warned seams is injected, like `openedChats`) and shows no text; a standalone `protocol` error also writes only a `console.warn`.
- Questions: «Відповісти» sends only when every question has an answer (`answersComplete`); otherwise one human line («Дайте відповідь на кожне питання») and nothing is sent, so the server never has to refuse with `bad-answer`.
- Reconcile (F13): a pin the designer leaves in «Тут» joins the batch from the SHELL (the commenter iframe has no token). The first live snapshot is the baseline (the server adopted the open pins itself); afterwards every open agent pin not seen before is added once; a pin removed with × stays an open comment and is not re-added; «Зовні» adds nothing; a snapshot that is not live (frame loading, foreign task) decides nothing.
- External agent: the warning comes from the SERVER flag `external` (a hook or MCP beat of another agent), polled at most every 4 s; the runner's own beats do not count.
- Races closed by the implementation review (F1, F4–F8): no stream opens when the way flipped to «Зовні» (or the environment fell) while the chats were being read (`openStream` re-checks after its await); batch reads run in parallel and only the NEWEST answer is applied (`batchSeq`); a failed batch re-read after an accepted POST (`way`, `send`/`retry`, `queue-cancel`, `batch-add`, `batch-remove`) is not a failure, so the text is cleared and a `way` switch still opens or closes the stream (`loadBatch().catch(swallow)`); «Перезапустити» posts ONE `open` (the `opening` set) and marks the chat opened only after it succeeded; after `reset` the chat's `state` comes back from the chats row when no `state` or `closed` event was seen since (`stateSeen`, Task 3).
- `history reload` and `reset` re-read the batch and repaint every part; `chat-delete` closes the stream and clears the chat; a way switch posts the machine route with the space and re-baselines.

- Images (change item 9): A3 has no image handling of its own — the pin screenshots reach the agent through A2's prompt builder (`'blocks'`, with the fallback to `'paths'` when a line would break A1's caps: `agent_stream.MAX_IMAGE_B64 = 7_000_000` base64 characters per image and `MAX_IMAGES = 20` per stream line, both checked against the A2 code on 11.12). The composer, the chips and every route body are unchanged by that, so there is nothing to add or test here; a guard would only pin A2's own tests.

**Files:** Create `app/agent-mode.js`, `tests/agent-mode.test.mjs`.

**Dedicated reviewer:** yes — send path, reconcile and lifecycle.

- [ ] **Step 1: Write the failing test**


Create `tests/agent-mode.test.mjs`:

```js
// Контролер режиму агента проти підробного клієнта: кожна дія — маршрут і тіло запиту; потік, черга відправки, перевірка середовища, дві фази стану.
import test from "node:test";
import assert from "node:assert/strict";
import { setLang } from "../app/i18n.js";
import { errorLineHTML } from "../app/agent-views.js";
import { createAgentMode, isStale, POLL_MIN_MS, INIT_TRIES, INIT_RETRY_MS } from "../app/agent-mode.js";

setLang("en");

// Підробний клієнт у формі справжніх відповідей A2: `chat {action:new}` → `{chat:<рядок індексу>}`, `runtime` → знімок A1.
function fake({ runtime = [{ state: "ready", ready: true }], way = "inside", current = "c1", chats = [], batch = { pending: ["p1"], turns: [] }, failOn = null, failCode = "busy", replies = {}, runtimeFails = false, chatsFail = 0 } = {}) {
  const calls = [];
  const rt = [...runtime];
  let streamCb = null, stopped = 0, chatsLeft = chatsFail;
  const client = {
    machineGet: async (p) => { calls.push(["mget", p]); if (runtimeFails) throw new Error("probe"); return rt.length > 1 ? rt.shift() : rt[0]; },
    machinePost: async (p, b) => { calls.push(["mpost", p, b]); return p === "way" ? { way: b.way } : p in replies ? replies[p] : {}; },
    taskGet: async (t, p) => {
      calls.push(["get", p]);
      if (p === "chats" && chatsLeft > 0) { chatsLeft -= 1; throw new Error("down"); }
      return p === "chats" ? { chats, current, way } : { ...batch };
    },
    taskPost: async (t, p, b) => {
      calls.push(["post", p, b]);
      if (failOn === p) { const e = new Error("x"); e.code = failCode; throw e; }
      return p in replies ? replies[p] : p === "chat" ? { chat: { id: "c9" } } : {};
    },
    stream: (t, c, cb) => { calls.push(["stream", c]); streamCb = cb; return () => { stopped += 1; }; },
  };
  return { client, calls, batch, replies, emit: (ev) => streamCb(ev), stopped: () => stopped, body: (route) => (calls.find((x) => x[0] === "post" && x[1] === route) || [])[2], count: (kind, route) => calls.filter((x) => x[0] === kind && x[1] === route).length };
}
const tick = () => new Promise((r) => setImmediate(r));
const mk = (f, extra = {}) => createAgentMode({ client: f.client, task: "a", space: "S", sleep: async () => {}, ...extra });

test("init: читає середовище, спосіб, чат і пачку; потік відкриває лише коли «Тут» і середовище готове", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  assert.equal(c.state.way, "inside");
  assert.equal(c.pendingCount(), 1);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"));
  const g = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const d = mk(g);
  await d.init();
  assert.ok(!g.calls.some((x) => x[0] === "stream"), "без готового середовища потоку нема");
  assert.match(d.bodyHTML(), /agc-rt/);
  assert.doesNotMatch(d.bodyHTML(), /agc-msg|agc-work/, "картка середовища стоїть ЗАМІСТЬ чату");
  assert.equal(d.composerHTML(), "", "композера нема, поки середовище не готове");
  const h = fake({ way: "outside" });
  await mk(h).init();
  assert.ok(!h.calls.some((x) => x[0] === "stream"), "«Зовні» — потоку нема");
});

test("потік не готується, поки середовище не готове: перемикання на «Тут» не перечитує чати й не скидає модель чату", async () => {
  const f = fake({ way: "outside", runtime: [{ state: "no-claude", ready: false }] });
  const c = mk(f);
  await c.init();
  const chatsBefore = f.count("get", "chats");
  const chat = c.state.chat;
  await c.act("way", { value: "inside" });
  await tick();
  assert.equal(c.state.way, "inside");
  assert.equal(f.count("get", "chats"), chatsBefore, "без готового середовища `openStream` не стартує: зайвого читання чатів нема");
  assert.equal(c.state.chat, chat, "модель чату не скинуто");
  assert.ok(!f.calls.some((x) => x[0] === "stream"));
});

test("частини розмітки: «Зовні» — порожні тіло й композер, смуга статусів лише для «Тут»", async () => {
  const f = fake({ way: "outside" });
  const c = mk(f);
  await c.init();
  assert.equal(c.bodyHTML(), ""); assert.equal(c.composerHTML(), ""); assert.equal(c.statusBarHTML(), "");
  assert.match(c.leadHTML(), /data-agm="ways"/);
  const g = fake();
  const d = mk(g);
  await d.init();
  assert.match(d.statusBarHTML(), /data-agm="tabs"/); assert.match(d.composerHTML(), /data-agm="composer"/);
});

test("send: чат створюється, коли його нема (id з `.chat.id`), потік відкривається з цим id, текст очищається", async () => {
  const f = fake({ current: null });
  const c = mk(f);
  await c.init();
  c.setText("do it");
  await c.act("send");
  assert.deepEqual(f.calls.filter((x) => x[0] === "post").map((x) => x[1]), ["chat", "send"]);
  assert.deepEqual(f.body("chat"), { action: "new" });
  assert.deepEqual(f.body("send"), { text: "do it", chat: "c9" });
  assert.deepEqual(f.calls.find((x) => x[0] === "stream"), ["stream", "c9"]);
  assert.equal(c.state.text, "");
});

test("send: гілки canSend — порожньо без пачки, не готове середовище, пачка без тексту", async () => {
  const empty = fake({ batch: { pending: [], turns: [] } });
  const a = mk(empty); await a.init(); a.setText("   "); await a.act("send");
  assert.equal(empty.count("post", "send"), 0, "нема що слати");
  const notReady = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const b = mk(notReady); await b.init(); b.setText("go"); await b.act("send");
  assert.equal(notReady.count("post", "send"), 0, "середовище не готове");
  const batchOnly = fake();
  const c = mk(batchOnly); await c.init(); await c.act("send");
  assert.deepEqual(batchOnly.body("send"), { text: "", chat: "c1" });
  const queuedOnly = fake({ batch: { pending: [], turns: [{ state: "queued", pins: [] }] } });
  const d = mk(queuedOnly); await d.init(); await d.act("send");
  assert.equal(queuedOnly.count("post", "send"), 1, "хід у черзі можна «розбудити» відправкою");
});

test("під час ходу відправка не заблокована (ставить наступну пачку в чергу), «Стоп» іде в cancel", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "turn", phase: "start" });
  assert.equal(c.running(), true);
  c.setText("next");
  await c.act("send");
  assert.deepEqual(f.body("send"), { text: "next", chat: "c1" });
  await c.act("cancel");
  assert.equal(f.count("post", "cancel"), 1);
});

test("дії карток: дозвіл, відповідь на питання (answers), пропуск, налаштування — маршрут і тіло", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "permission", request: "r1", options: ["allow_once"], what: "run", target: "ls" });
  assert.equal(c.asks(), 1);
  await c.act("perm", { request: "r1", option: "allow_once" });
  assert.deepEqual(f.body("permission"), { chat: "c1", request: "r1", option: "allow_once" });
  f.emit({ type: "ask", request: "q1", questions: [{ key: "question_0", label: "A?", options: [{ value: "a", label: "A" }], multi: false, custom: true }] });
  await c.act("ask-accept", { request: "q1", answers: { question_0: "a" } });
  assert.deepEqual(f.body("answer"), { chat: "c1", request: "q1", action: "accept", answers: { question_0: "a" } });
  await c.act("ask-decline", { request: "q2" });
  assert.deepEqual(f.calls.filter((x) => x[0] === "post" && x[1] === "answer").at(-1)[2], { chat: "c1", request: "q2", action: "decline" });
  await c.act("config", { config: "mode", value: "plan" });
  assert.deepEqual(f.body("config"), { chat: "c1", configId: "mode", value: "plan" });
});

test("пачка: додати, зняти (чип), зняти з черги, повторити (додає пін і відправляє без тексту)", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  await c.act("batch-add", { ids: ["p7"] });
  assert.deepEqual(f.body("batch"), { add: ["p7"] });
  await c.act("batch-remove", { pin: "p1" });
  assert.deepEqual(f.calls.filter((x) => x[0] === "post" && x[1] === "batch").at(-1)[2], { remove: ["p1"] });
  await c.act("queue-cancel");
  assert.deepEqual(f.body("queue"), { cancel: true });
  await c.act("retry", { pin: "p3" });
  const posts = f.calls.filter((x) => x[0] === "post").map((x) => x.slice(1));
  assert.deepEqual(posts.at(-2), ["batch", { add: ["p3"] }]);
  assert.deepEqual(posts.at(-1), ["send", { text: "", chat: "c1" }]);
});

test("чипи пачки беруть дані пінів із довідника, `inBatch` знає пачку й ходи", async () => {
  const f = fake({ batch: { pending: ["p1"], turns: [{ state: "running", pins: ["p2"] }] } });
  const c = mk(f, { pinInfo: (ids) => ids.map((id) => ({ id, n: 5, text: "Hello" })) });
  await c.init();
  assert.match(c.composerHTML(), /#5 Hello/);
  assert.equal(c.inBatch("p1"), true); assert.equal(c.inBatch("p2"), true); assert.equal(c.inBatch("p9"), false);
});

test("перезапуск: чат відкривається знову й потік перевідкривається; «Чекати далі» знімає кнопки без запиту", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "silent", minutes: 20 });
  assert.match(c.bodyHTML(), /silent-wait/);
  await c.act("silent-wait");
  assert.doesNotMatch(c.bodyHTML(), /silent-wait/);
  f.emit({ type: "state", state: "error" });
  assert.match(c.bodyHTML(), /data-agm-act="restart"/);
  const streams = f.count("stream", "c1") || f.calls.filter((x) => x[0] === "stream").length;
  await c.act("restart");
  assert.deepEqual(f.body("chat"), { action: "open", chat: "c1" });
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, streams + 1);
});

test("спосіб: машинний маршрут із простором; «Зовні» закриває потік, «Тут» відкриває; вкладка — локально, без запиту", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  await c.act("way", { value: "outside" });
  assert.deepEqual(f.calls.find((x) => x[0] === "mpost" && x[1] === "way")[2], { space: "S", way: "outside" });
  assert.equal(f.stopped(), 1);
  const before = f.calls.length;
  await c.act("tab", { value: "open" });
  assert.equal(c.tab(), "open"); assert.equal(f.calls.length, before);
  await c.act("tab", { value: "__proto__" });
  assert.equal(c.tab(), "chat", "невідома вкладка не стає станом");
  await c.act("tab", { value: "open" });
  await c.act("way", { value: "inside" });
  assert.equal(c.tab(), "chat");
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 2);
});

test("події: хід і скидання перечитують пачку, текст — ні; перемальовка іде частинами", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  const gets = () => f.count("get", "batch");
  const n0 = gets();
  f.emit({ type: "text", id: "m", text: "hi" });
  assert.equal(gets(), n0);
  assert.equal(parts.at(-1), "chat");
  f.emit({ type: "turn", phase: "end", results: {} });
  await tick();
  assert.equal(gets(), n0 + 1);
  f.emit({ type: "reset" });
  await tick();
  assert.equal(gets(), n0 + 2);
  assert.ok(parts.includes("chat+composer"));
});

test("помилка сервера лишає код і текст з i18n (сирого коду немає), а не кидає виняток", async () => {
  const f = fake({ failOn: "send" });
  const c = mk(f);
  await c.init();
  c.setText("x");
  await c.act("send");
  assert.equal(c.state.error, "busy");
  assert.match(c.bodyHTML(), /already working/); assert.doesNotMatch(c.bodyHTML(), />busy</);
  await c.act("cancel");
  assert.equal(c.state.error, null, "успішна дія знімає помилку");
});

// ── середовище: знімок A1 + `busy` A2; шов `seam` — лише `console.warn`; встановлення й опитування нема (carry-over 3, 4, 10 застаріли) ──
test("середовище: ні `runtime/install`, ні опитування: жодної дії встановлення, жодного таймера; стан `error` (claude не запускається) — картка з «Перевірити знову»", async () => {
  const f = fake({ runtime: [{ state: "error", ready: false, claude: { found: true } }] });
  const c = mk(f);
  await c.init();
  assert.match(c.bodyHTML(), /Claude Code does not start/); assert.match(c.bodyHTML(), /rt-recheck/);
  assert.equal(f.count("mpost", "runtime/install"), 0);
  await c.act("rt-install");                                    // чужої дії контролер не знає: нічого не шле
  assert.equal(f.calls.filter((x) => x[0] === "mpost").length, 0);
  assert.equal(c.state.error, null);
});

test("середовище: рядок зайнятості `busy` із знімка (A2) видно в картці; без нього — нема", async () => {
  const f = fake({ runtime: [{ state: "no-claude", ready: false, busy: 2 }] });
  const c = mk(f); await c.init();
  assert.match(c.bodyHTML(), /Agents are working right now: 2/);
  const g = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const d = mk(g); await d.init();
  assert.doesNotMatch(d.bodyHTML(), /working right now/);
});

test("шов `seam`: ОДИН `console.warn` на завантаження сторінки (для всіх контролерів і для перевірки знову), на картці лише `data-seam`, жодного видимого тексту", async () => {
  const warns = [];
  const warned = new Set();
  const f = fake({ runtime: [{ state: "no-claude", ready: false }, { state: "no-claude", ready: false, seam: true }] });
  const c = mk(f, { warn: (...a) => warns.push(a.join(" ")), warned });
  await c.init();
  assert.equal(warns.length, 0, "знімок без шва — без попередження");
  await c.act("rt-recheck");
  assert.equal(warns.length, 1, "шов зʼявився при «Перевірити знову»: попередження");
  assert.match(warns[0], /seam/);
  await c.act("rt-recheck");
  assert.equal(warns.length, 1, "повторне читання не пише вдруге");
  const d = mk(fake({ runtime: [{ state: "ready", ready: true, seam: true }] }), { warn: (...a) => warns.push(a.join(" ")), warned });
  await d.init();
  assert.equal(warns.length, 1, "новий контролер тієї ж сторінки теж мовчить");
  assert.match(c.bodyHTML(), /data-seam="1"/); assert.doesNotMatch(c.bodyHTML().replace(/data-seam="1"/, ""), /seam/i);
  const own = [];
  await mk(fake({ runtime: [{ state: "ready", ready: true, seam: true }] }), { warn: (...a) => own.push(a.join(" ")), warned: new Set() }).init();
  assert.equal(own.length, 1, "перше читання теж пише попередження");
});

test("rt-recheck перечитує без кешу; після dispose зміни більше не малюються, потік закрито", async () => {
  const f = fake({ runtime: [{ state: "no-claude", ready: false }, { state: "ready", ready: true }] });
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  await c.init();
  await c.act("rt-recheck");
  assert.ok(f.calls.some((x) => x[0] === "mget" && x[1] === "runtime?fresh=1"));
  assert.equal(c.state.runtime.ready, true);
  const g = fake();
  const seen = [];
  const d = mk(g, { onChange: (p) => seen.push(p) });
  await d.init();
  d.dispose();
  assert.equal(g.stopped(), 1);
  const n = seen.length;
  g.emit({ type: "text", id: "x", text: "late" });
  assert.equal(seen.length, n, "після dispose перемальовки нема");
  await d.act("batch-remove", { pin: "p1" });                      // дія, що застала dispose посеред шляху, теж не малює
  assert.equal(seen.length, n, "запізніла дія після dispose перемальовки не дає");
});

test("batchSig міняється з пачкою; canSendNow іде за текстом і середовищем", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  const c = mk(f);
  await c.init();
  const a = c.batchSig();
  assert.equal(c.canSendNow(), false);
  c.setText("x");
  assert.equal(c.canSendNow(), true);
  f.batch.pending = ["p1"];                                      // сервер тепер віддає пачку з піном
  await c.act("batch-add", { ids: ["p1"] });
  assert.notEqual(c.batchSig(), a);
  const turn = (title) => ({ id: "t1", state: "queued", reason: "task", pins: ["p1"], waitingFor: { chat: "c2", title } });
  f.batch.turns = [turn("One")];
  await c.act("batch-add", { ids: ["p1"] });
  const w1 = c.batchSig();
  f.batch.turns = [turn("Two")];
  await c.act("batch-add", { ids: ["p1"] });
  assert.notEqual(c.batchSig(), w1, "інший чат, якого чекає хід, міняє підпис (рядок черги називає його)");
  const g = fake({ runtime: [{ state: "no-claude", ready: false }] });
  const d = mk(g);
  await d.init();
  d.setText("x");
  assert.equal(d.canSendNow(), false);
});

test("події, що міняють кнопки й меню (state, config, user, turn), перемальовують композер; текст — лише чат; usage, commands, plan, closed — нічого", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  for (const [ev, want] of [[{ type: "state", state: "running" }, "chat+composer"], [{ type: "config", model: "opus", mode: "plan", effort: null, held: {}, pending: {} }, "composer"],
    [{ type: "user", text: "x", pins: [] }, "chat+composer"], [{ type: "text", id: "t", text: "x" }, "chat"], [{ type: "thought", id: "u", text: "x" }, "chat"]]) {
    f.emit(ev);
    assert.equal(parts.at(-1), want, ev.type);
  }
  for (const ev of [{ type: "usage", used: 1, size: 9 }, { type: "commands", commands: [] }, { type: "plan", entries: [] }]) {
    const n = parts.length;
    f.emit(ev);
    assert.equal(parts.length, n, `${ev.type}: нічого не перемальовується (інакше недообрана картка питання зникала б)`);
  }
});

// ── відправка, що не губить набране; черга з поверненням тексту; відкладені налаштування; чужий агент; нові піни; видалення чату ──
test("відправка: збій лишає текст у полі; успіх очищає лише те, що відправили (дописане за цей час лишається)", async () => {
  const bad = fake({ failOn: "send" });
  const a = mk(bad); await a.init(); a.setText("keep me"); await a.act("send");
  assert.equal(a.state.text, "keep me", "відправка не вдалась — набране не пропало");
  const f = fake();
  const c = mk(f); await c.init(); c.setText("one");
  const done = c.act("send");
  c.setText("one and more");                                    // дописано, поки запит у дорозі
  await done;
  assert.equal(c.state.text, "and more", "відправлене зникає, дописане лишається (A-M4)");
});

test("подвійний клік «Відправити»: другий запит не йде, поки перший у дорозі", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  const c = mk(f); await c.init(); c.setText("go");
  const first = c.act("send"), second = c.act("send");
  await Promise.all([first, second]);
  assert.equal(f.count("post", "send"), 1);
  assert.equal(c.canSendNow(), false, "поле порожнє й пачка пуста — нічого слати");
});

test("× на рядку черги: текст знятого ходу повертається в поле (перед набраним), пачка перечитується", async () => {
  const f = fake({ replies: { queue: { back: { id: "t2", text: "second batch note", pins: ["p5"] } } } });
  const c = mk(f); await c.init();
  c.setText("typing");
  const n0 = f.count("get", "batch");
  await c.act("queue-cancel");
  assert.equal(c.state.text, "second batch note\ntyping");
  assert.equal(f.count("get", "batch"), n0 + 1);
  const g = fake({ replies: { queue: { back: null } } });
  const d = mk(g); await d.init(); d.setText("keep");
  await d.act("queue-cancel");
  assert.equal(d.state.text, "keep", "нічого не було в черзі — поле не чіпаємо");
});

test("налаштування під час ходу (held:true): показано як «після ходу», а не як збій; без held — стан не міняється; подія `config` — істина", async () => {
  const f = fake({ replies: { config: { held: true } } });
  const c = mk(f); await c.init();
  f.emit({ type: "config", sessionId: "s1", model: "opus", mode: "plan", effort: "high", held: {}, pending: {}, tools: ["Bash"] });
  await c.act("config", { config: "model", value: "sonnet" });
  assert.equal(c.state.error, null);
  assert.equal(c.state.chat.config.held.model, "sonnet");
  assert.match(c.composerHTML(), /Sonnet 5\.5 · from the next turn/);
  f.emit({ type: "config", sessionId: "s1", model: "sonnet", mode: "plan", effort: "high", held: {}, pending: {} });
  assert.doesNotMatch(c.composerHTML(), /from the next turn/, "сервер застосував: позначки нема");
  const g = fake({ replies: { config: { held: false } } });
  const d = mk(g); await d.init();
  g.emit({ type: "config", model: "opus", mode: "plan", effort: "high", held: {}, pending: {} });
  await d.act("config", { config: "model", value: "opus" });
  assert.deepEqual(d.state.chat.config.held, {});
  assert.deepEqual(g.body("config"), { chat: "c1", configId: "model", value: "opus" });
});

test("чужий агент у вікні дизайнера: прапорець приходить із пачки сервера, опит міняє композер лише коли щось змінилось", async () => {
  const f = fake({ batch: { pending: [], turns: [], external: false } });
  const parts = [];
  let clock = 0;
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")), now: () => clock });
  await c.init();
  assert.doesNotMatch(c.composerHTML(), /already working/);
  f.batch.external = true;
  parts.length = 0;
  await c.poll();
  assert.deepEqual(parts, ["composer"]);
  assert.equal(c.external(), true);
  const gets = f.count("get", "batch");
  await c.poll();
  assert.equal(f.count("get", "batch"), gets, "частіше, ніж раз на POLL_MIN_MS, сервер не опитуємо");
  clock += POLL_MIN_MS;
  await c.poll();
  assert.deepEqual(parts, ["composer"], "нічого не змінилось — нічого не малюємо");
  f.batch.pending = ["p9"];                                      // пачку змінили в іншому вікні
  clock += POLL_MIN_MS;
  await c.poll();
  assert.equal(parts.at(-1), "head+chat+composer"); assert.equal(c.pendingCount(), 1);
  c.dispose();
  const n = f.calls.length;
  clock += POLL_MIN_MS;
  await c.poll();
  assert.equal(f.calls.length, n, "після dispose опиту нема");
});

test("нові піни після перемикання на «Тут» лягають у пачку один раз; × пін не повертає; «Зовні» і неготовий контролер нічого не додають", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  let open = ["p1", "p2"];
  const c = mk(f, { openPins: () => open });
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0, "контролер ще не завантажено");
  await c.init();
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0, "що було відкритим на старті, пачка взяла сама");
  open = ["p1", "p2", "p3"];
  await c.reconcile();
  assert.deepEqual(f.body("batch"), { add: ["p3"] });
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 1, "той самий набір вдруге не додається");
  await c.act("batch-remove", { pin: "p1" });                     // × на чипі: пін лишається відкритим коментарем
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 2, "лише remove, повторного add нема");
  open = ["p2", "p3"]; await c.reconcile();                       // p1 закрито
  open = ["p1", "p2", "p3"]; await c.reconcile();                 // і відкрито знову: це новий пін для пачки
  assert.deepEqual(f.calls.filter((x) => x[0] === "post" && x[1] === "batch").at(-1)[2], { add: ["p1"] });
  await c.act("way", { value: "outside" });
  open = [...open, "p8"]; await c.reconcile();
  assert.ok(!f.calls.some((x) => x[0] === "post" && x[1] === "batch" && x[2].add && x[2].add.includes("p8")), "у «Зовні» піни в пачку не йдуть");
});

test("повернення в «Тут»: перелік відкритих пінів береться наново, без доливання того, що сервер уже взяв", async () => {
  const f = fake({ way: "outside", batch: { pending: [], turns: [] } });
  let open = ["p1"];
  const c = mk(f, { openPins: () => open });
  await c.init();
  open = ["p1", "p2"];
  await c.act("way", { value: "inside" });
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0, "p1 і p2 сервер додав сам при перемиканні");
});

test("history reload і reset перечитують пачку й перемальовують усі частини; історія чату скидається", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  f.emit({ type: "user", text: "old", pins: [] });
  const n0 = f.count("get", "batch");
  f.emit({ type: "history", phase: "reload" });
  await tick();
  assert.equal(c.state.chat.rows.length, 0);
  assert.equal(f.count("get", "batch"), n0 + 1);
  assert.equal(parts.at(-1), "head+chat+composer");
});

test("розмови вже нема (gone): «Видалити» шле delete, потік закрито, чат порожній і новий чат створиться при відправці", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  f.emit({ type: "error", kind: "gone", text: "x" }); f.emit({ type: "state", state: "error" });
  await c.act("chat-delete");
  assert.deepEqual(f.body("chat"), { action: "delete", chat: "c1" });
  assert.equal(f.stopped(), 1); assert.equal(c.state.chatId, null); assert.equal(c.state.chat.rows.length, 0);
  c.setText("again");
  await c.act("send");
  assert.deepEqual(f.calls.filter((x) => x[0] === "post").slice(-2).map((x) => x[1]), ["chat", "send"]);
  assert.equal(f.calls.filter((x) => x[0] === "post" && x[1] === "chat").at(-1)[2].action, "new");
});

test("запис про чат на помилці process: рядок «агент зупинився» один, «Перезапустити» один", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  f.emit({ type: "turn", phase: "start" });
  f.emit({ type: "error", kind: "process", text: "claude stopped" });
  f.emit({ type: "turn", phase: "end", error: "process", state: "failed", results: {} });
  f.emit({ type: "state", state: "error" });
  const h = c.bodyHTML();
  assert.equal((h.match(/role="alert"/g) || []).length, 2, "один рядок збою ходу й одна картка перезапуску");
  assert.equal((h.match(/data-agm-act="restart"/g) || []).length, 1);
});

test("знімок коментарів не живий (openPins дає null): ні додавання, ні базового переліку; перелік береться з першого живого знімка", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  let open = null;
  const c = mk(f, { openPins: () => open });
  await c.init();
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0);
  open = ["p1", "p2"];
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0, "перший живий знімок — це база, а не «нові піни»");
  open = null; await c.reconcile();
  open = ["p1", "p2"]; await c.reconcile();
  assert.equal(f.count("post", "batch"), 0, "знімок моргнув (null) і повернувся тим самим — пінів у пачку не доливаємо");
  open = ["p1", "p2", "p3"]; await c.reconcile();
  assert.deepEqual(f.body("batch"), { add: ["p3"] });
});

test("у «Зовні» нові піни не йдуть у пачку навіть після другого виклику; піни, що зʼявились між перемиканням на «Тут» і першим знімком, лягають у пачку", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  let open = ["p1"];
  const c = mk(f, { openPins: () => open });
  await c.init();
  await c.act("way", { value: "outside" });
  await c.reconcile();
  open = ["p1", "p2"]; await c.reconcile();
  open = ["p1", "p2", "p3"]; await c.reconcile();
  assert.equal(f.calls.filter((x) => x[0] === "post" && x[1] === "batch" && x[2].add).length, 0, "«Зовні»: жодного add");
  open = ["p1"];
  await c.act("way", { value: "inside" });
  open = ["p1", "p9"];
  await c.reconcile();
  assert.deepEqual(f.calls.filter((x) => x[0] === "post" && x[1] === "batch" && x[2].add).at(-1)[2], { add: ["p9"] }, "базова лінія знята при перемиканні: пін після неї новий");
});

// ── читання на старті: паралельне, зі збоєм середовища окремо від чатів; повтор і «Перевірити знову» ──
test("перше читання: середовище, чати й пачка йдуть паралельно; збій середовища не блокує чати й пачку (`loaded` — від них)", async () => {
  const order = [];
  const f = fake({ runtimeFails: true });
  const base = f.client;
  const slow = { ...base, machineGet: async (p) => { order.push("rt-start"); await new Promise((r) => setTimeout(r, 15)); order.push("rt-end"); return base.machineGet(p); },
    taskGet: async (t, p) => { order.push(p + "-start"); await new Promise((r) => setTimeout(r, 5)); order.push(p + "-end"); return base.taskGet(t, p); } };
  const c = createAgentMode({ client: slow, task: "a", space: "S", sleep: async () => {} });
  await c.init();
  assert.equal(c.loaded(), true, "`loaded` не чекає проби середовища (A-I3)");
  await new Promise((r) => setTimeout(r, 40));                  // проба закінчується вже ПІСЛЯ init
  assert.deepEqual(order.slice(0, 3), ["rt-start", "chats-start", "batch-start"], "всі три читання стартують разом, не по черзі");
  assert.ok(order.indexOf("chats-start") < order.indexOf("rt-end") && order.indexOf("batch-start") < order.indexOf("rt-end"), "чати й пачка не чекають кінця читання середовища (I4: Promise.all)");
  assert.ok(order.indexOf("batch-start") < order.indexOf("chats-end"), "чати й пачка теж читаються разом, не по черзі");
  assert.equal(c.loaded(), true); assert.equal(c.pendingCount(), 1); assert.equal(c.way(), "inside");
  assert.match(c.bodyHTML(), /State unknown/); assert.match(c.bodyHTML(), /rt-recheck/);
});

test("перше читання не вдалось: до INIT_TRIES спроб із паузою INIT_RETRY_MS; поки не вдалось — рядок помилки й «Перевірити знову»; потім усе як звичайно", async () => {
  const f = fake({ chatsFail: 2 });
  const sleeps = [], seen = [];
  const c = mk(f, { sleep: async (ms) => { sleeps.push(ms); seen.push(c.bodyHTML()); }, onChange: () => {} });
  await c.init();
  assert.deepEqual(sleeps, [INIT_RETRY_MS, INIT_RETRY_MS], "дві паузи між трьома спробами");
  assert.equal(c.loaded(), true);
  assert.ok(seen.every((h) => /The action failed/.test(h) && /data-agm-act="rt-recheck"/.test(h)), "між спробами видно помилку й кнопку");
  assert.equal(f.count("get", "chats"), INIT_TRIES);
  assert.doesNotMatch(c.bodyHTML(), /The action failed/);
});

test("перше читання не вдалось остаточно: повторів не більше INIT_TRIES; «Перевірити знову» повторює читання й відкриває потік", async () => {
  const f = fake({ chatsFail: 3 });
  const c = mk(f);
  await c.init();
  assert.equal(f.count("get", "chats"), INIT_TRIES);
  assert.equal(c.loaded(), false);
  assert.match(c.bodyHTML(), /The action failed/); assert.equal(c.composerHTML(), "", "без чатів нічого відправляти");
  assert.equal(c.hostWanted(), true, "спосіб невідомий, але хост із рядком помилки потрібен"); assert.equal(c.loadFailed(), true);
  await c.act("rt-recheck");
  assert.equal(c.loaded(), true);
  assert.equal(f.count("get", "chats"), INIT_TRIES + 1);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"));
  assert.doesNotMatch(c.bodyHTML(), /The action failed/);
  assert.equal(c.loadFailed(), false); assert.equal(c.hostWanted(), true, "«Тут» — хост лишається");
});

// ── «Тут» обирається в будь-якому стані середовища ──
test("середовище не готове: «Тут» обирається (спосіб запамʼятовується), замість чату — картка, композера нема, потік закрито; готовність відкриває потік", async () => {
  const f = fake({ way: "outside", runtime: [{ state: "no-claude", ready: false }, { state: "ready", ready: true }] });
  const c = mk(f);
  await c.init();
  await c.act("way", { value: "inside" });
  assert.deepEqual(f.calls.find((x) => x[0] === "mpost" && x[1] === "way")[2], { space: "S", way: "inside" });
  assert.equal(c.way(), "inside");
  assert.match(c.bodyHTML(), /agc-rt/); assert.doesNotMatch(c.bodyHTML(), /agc-msg/); assert.equal(c.composerHTML(), "");
  assert.match(c.statusBarHTML(), /data-agm="tabs"/);
  assert.ok(!f.calls.some((x) => x[0] === "stream"));
  await c.act("rt-recheck");
  assert.equal(c.ready(), true);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"), "після готовності потік чату відкрито");
  assert.match(c.composerHTML(), /data-agm="composer"/);
});

test("налаштування видно ДО першої події `config`: з рядка чату; події `config` замінюють засів (F-2)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "idle", model: "sonnet", mode: "acceptEdits", effort: "high" }] });
  const c = mk(f);
  await c.init();
  assert.deepEqual(c.state.chat.config, { sessionId: null, model: "sonnet", mode: "acceptEdits", effort: "high", held: {}, pending: {} });
  assert.match(c.composerHTML(), /data-agm-menu="model"/); assert.match(c.composerHTML(), /data-agm-mode="acceptEdits"/);
  f.emit({ type: "config", sessionId: "s1", model: "opus", mode: "plan", effort: "low", held: {}, pending: {} });
  assert.equal(c.state.chat.config.mode, "plan", "подія замінює засів");
});

test("свіжа задача без чату: меню видно без значень; ПЕРШЕ відкриття меню створює чат рівно один раз і засіває з повернутого рядка (F-2)", async () => {
  const f = fake({ current: null, chats: [], replies: { chat: { chat: { id: "c9", model: "sonnet", mode: "plan", effort: "medium" } } } });
  const c = mk(f);
  await c.init();
  const h = c.composerHTML();
  assert.match(h, /data-agm-menu="model"/); assert.match(h, /data-agm-menu="mode"/);
  assert.doesNotMatch(h, /data-agm-mode="(manual|plan|auto|acceptEdits)"/, "типових значень інтерфейс не вигадує");
  assert.equal(f.count("post", "chat"), 0, "відкриття сторінки чату не створює");
  await Promise.all([c.act("menu-open"), c.act("menu-open")]);
  await c.act("menu-open");
  assert.equal(f.count("post", "chat"), 1, "чат створено один раз");
  assert.deepEqual(f.body("chat"), { action: "new" });
  assert.equal(c.state.chatId, "c9");
  assert.equal(c.state.chat.config.mode, "plan", "засів із повернутого рядка");
  assert.ok(!f.calls.some((x) => x[0] === "post" && x[1] === "send"), "жодного ходу: процес не стартує");
});

test("чат зник (`no-chat`, `not-found` на маршруті чату): `chats` перечитано, `chatId` скинуто, потік закрито, застряглого повідомлення нема; `not-found` картки — як було (F-3)", async () => {
  const f = fake({ failOn: "send", failCode: "no-chat" });
  const c = mk(f);
  await c.init();
  c.setText("hi");
  const before = f.count("get", "chats");
  await c.act("send");
  assert.equal(c.state.chatId, null); assert.equal(f.stopped(), 1, "потік закрито");
  assert.ok(f.count("get", "chats") > before, "список чатів перечитано");
  assert.equal(c.state.error, null); assert.doesNotMatch(c.bodyHTML(), /role="alert"/);
  const g = fake({ failOn: "config", failCode: "not-found" });
  const d = mk(g);
  await d.init();
  await d.act("config", { config: "mode", value: "plan" });
  assert.equal(d.state.chatId, null, "`not-found` на маршруті чату — чату вже нема");
  const h = fake({ failOn: "permission", failCode: "not-found" });
  const e = mk(h);
  await e.init();
  h.emit({ type: "permission", request: "r1", what: "run", target: "ls", options: ["allow_once"] });
  await e.act("perm", { request: "r1", option: "allow_once" });
  assert.equal(e.state.chatId, "c1", "`not-found` картки — запит уже закритий, чат на місці");
});

test("видалення чату з `busy` (хаб не видаляє чат із ходом у черзі чи в роботі): потік і чат на місці, людина бачить речення про зайнятість (F-3)", async () => {
  const f = fake({ failOn: "chat", failCode: "busy" });
  const c = mk(f);
  await c.init();
  await c.act("chat-delete");
  assert.equal(c.state.chatId, "c1"); assert.equal(f.stopped(), 0, "потік не закрито");
  assert.equal(c.state.error, "busy");
  assert.match(c.bodyHTML(), /role="alert"/);
});

test("повтор журналу не перечитує пачку (100 повторених ходів — не більше 2 запитів), а живі події зливаються в один запит у польоті й один відкладений (F-4)", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  const base = f.count("get", "batch");
  for (let i = 0; i < 100; i++) f.emit({ type: "turn", phase: "end", state: "idle", replay: true });
  f.emit({ type: "reset", replay: true }); f.emit({ type: "history", phase: "reload", replay: true });
  await tick();
  assert.ok(f.count("get", "batch") - base <= 2, `повтор: ${f.count("get", "batch") - base}`);
  assert.equal(f.count("get", "batch"), base, "повтор не читає пачку взагалі (а не лише зливає читання)");
  assert.equal(f.count("get", "chats"), 1, "повтор не перечитує чати");
  let gate; const wait = new Promise((r) => { gate = r; });
  const orig = f.client.taskGet;
  f.client.taskGet = async (t, p) => { if (p === "batch") { f.calls.push(["get", "batch"]); await wait; return { pending: [], turns: [] }; } return orig(t, p); };
  const live = f.count("get", "batch");
  for (let i = 0; i < 100; i++) f.emit({ type: "turn", phase: "end", state: "idle" });
  gate(); await tick(); await tick(); await tick();
  assert.ok(f.count("get", "batch") - live <= 2, `живі: ${f.count("get", "batch") - live}`);
});

test("потік, що відкривається знову, засівається зі СВІЖИХ чатів, а не з рядка в пам'яті (F-7)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "idle", pending: [] }] });
  const c = mk(f);
  await c.init();
  const orig = f.client.taskGet;
  f.client.taskGet = async (t, p) => (p === "chats" ? { chats: [{ id: "c1", live: "idle", pending: [{ request: "r9", type: "permission", what: "run", target: "ls", options: ["allow_once"] }] }], current: "c1", way: "inside" } : orig(t, p));
  await c.act("restart");
  assert.match(c.bodyHTML(), /data-request="r9"/, "картка зі свіжого рядка чату");
});

test("невдалий `chat open` повторюється: чат потрапляє в `openedChats` лише після успіху (F-8)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "closed", sessionId: "s1" }] });
  const orig = f.client.taskPost; let n = 0;
  f.client.taskPost = async (t, p, b) => { if (p === "chat" && b.action === "open" && n++ === 0) { f.calls.push(["post", p, b]); throw new Error("net"); } return orig(t, p, b); };
  const opened = new Set();
  const c = mk(f, { openedChats: opened });
  await c.init();
  c.setShown(true);
  await tick(); await tick();
  assert.equal(n, 1); assert.equal(opened.has("c1"), false, "невдачу не відмічено як відкриту");
  await c.act("tab", { value: "chat" });
  await tick(); await tick();
  assert.equal(n, 2, "наступний показ повторює `open`"); assert.equal(opened.has("c1"), true);
  await c.act("tab", { value: "chat" }); await tick();
  assert.equal(n, 2, "після успіху — вже не повторюємо");
});

test("відправка під час оновлення канвасу (`409 updating`): текст лишається в полі, в історію нічого не додається, людина бачить одне коротке речення (A2 Task 7)", async () => {
  const f = fake({ failOn: "send", failCode: "updating" });
  const c = mk(f);
  await c.init();
  c.setText("keep me");
  const rows = c.state.chat.rows.length;
  await c.act("send");
  assert.equal(c.state.text, "keep me", "текст не втрачено");
  assert.equal(c.state.chat.rows.length, rows, "в історію нічого не додано");
  assert.equal(c.state.error, "updating");
  assert.match(c.bodyHTML(), /canvas is updating/); assert.doesNotMatch(c.bodyHTML(), />updating</);
  assert.equal(c.state.chatId, "c1", "чат на місці: це не `no-chat`");
});

test("вибір у меню ДО першої відправки видно: чати перечитано й налаштування засіяно зі свіжого рядка, потоку не відкрито, значення локально не пишемо (I-1)", async () => {
  const f = fake({ current: null, chats: [], replies: { chat: { chat: { id: "c9", model: "sonnet", mode: "plan", effort: "medium" } } } });
  const row = { id: "c9", live: "idle", model: "sonnet", mode: "plan", effort: "medium" };
  const orig = f.client.taskGet, post = f.client.taskPost;
  f.client.taskGet = async (t, p) => { if (p === "chats" && f.count("post", "chat")) { f.calls.push(["get", p]); return { chats: [{ ...row }], current: "c9", way: "inside" }; } return orig(t, p); };
  f.client.taskPost = async (t, p, b) => { if (p === "config") { f.calls.push(["post", p, b]); row[b.configId] = b.value; return { held: false }; } return post(t, p, b); };
  const c = mk(f);
  await c.init();
  await c.act("menu-open");
  const before = f.count("get", "chats");
  await c.act("config", { config: "mode", value: "auto" });
  assert.match(c.composerHTML(), /data-agm-mode="auto"/, "кнопка показує вибране значення");
  assert.equal(f.count("get", "chats") - before, 1, "одне перечитування чатів на вибір");
  await c.act("config", { config: "model", value: "opus" });
  assert.match(c.composerHTML(), /<span class="ds-btn__label">Opus/, "друга зміна теж");
  assert.equal(f.count("get", "chats") - before, 2);
  assert.equal(f.count("post", "config"), 2); assert.ok(!f.calls.some((x) => x[0] === "stream"), "потік не відкривався");
});

test("два тригери одночасно (`setShown` і `tab`) відкривають закритий чат ОДИН раз (I-2); невдалий `open` усе одно повторюється", async () => {
  const f = fake({ chats: [{ id: "c1", live: "closed", sessionId: "s1" }] });
  const orig = f.client.taskPost; let gate; const wait = new Promise((r) => { gate = r; });
  f.client.taskPost = async (t, p, b) => { if (p === "chat" && b.action === "open") { f.calls.push(["post", p, b]); await wait; return {}; } return orig(t, p, b); };
  const c = mk(f, { openedChats: new Set() });
  await c.init();
  c.setShown(true); const a = c.act("tab", { value: "chat" });
  gate(); await a; await tick();
  assert.equal(f.calls.filter((x) => x[0] === "post" && x[1] === "chat").length, 1, "рівно один `chat open`");
});

test("`closed` з причиною `deleted` (чат видалило інше вікно): чати перечитано, `chatId` скинуто, потік закрито, тексту немає; `task-moved` лишається тихим (M-2)", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  const before = f.count("get", "chats");
  f.emit({ type: "closed", reason: "deleted" });
  await tick(); await tick();
  assert.equal(c.state.chatId, null); assert.equal(f.stopped(), 1);
  assert.ok(f.count("get", "chats") > before); assert.equal(c.state.error, null); assert.doesNotMatch(c.bodyHTML(), /role="alert"/);
  const g = fake();
  const d = mk(g);
  await d.init();
  g.emit({ type: "closed", reason: "deleted", replay: true });
  await tick();
  assert.equal(d.state.chatId, "c1", "повтор журналу чат не скидає");
});

test("«Відповісти» без відповіді на кожне питання нічого не шле (сервер відхилив би `bad-answer`): один людський рядок; повна відповідь іде; «Пропустити» не вимагає відповіді", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  f.emit({ type: "ask", request: "q1", questions: [{ key: "question_0", label: "A?", options: [{ value: "x", label: "X" }], multi: false, custom: true }, { key: "question_1", label: "B?", options: [{ value: "y", label: "Y" }], multi: true, custom: true }] });
  await c.act("ask-accept", { request: "q1", answers: { question_0: "x" } });
  assert.equal(f.count("post", "answer"), 0); assert.equal(c.state.error, "answer-incomplete");
  assert.match(c.bodyHTML(), /Answer every question/); assert.match(c.bodyHTML(), /data-agm-act="ask-accept"/, "картка лишилась відкритою");
  await c.act("ask-accept", { request: "q1", answers: { question_0: "x", question_1: ["y"] } });
  assert.deepEqual(f.body("answer"), { chat: "c1", request: "q1", action: "accept", answers: { question_0: "x", question_1: ["y"] } });
  assert.equal(c.state.error, null);
  f.emit({ type: "ask", request: "q2", questions: [{ key: "question_0", label: "C?", options: [], multi: false, custom: true }] });
  await c.act("ask-decline", { request: "q2" });
  assert.deepEqual(f.calls.filter((x) => x[1] === "answer").at(-1)[2], { chat: "c1", request: "q2", action: "decline" });
});

test("окрема помилка `protocol` (не завершила хід) — лише `console.warn` один раз: ні рядка в чаті, ні перемальовки; повтор журналу не пише нічого", async () => {
  const warns = [];
  const f = fake();
  const parts = [];
  const c = mk(f, { warn: (...a) => warns.push(a.join(" ")), onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  const n = parts.length;
  f.emit({ type: "error", kind: "protocol" });
  assert.equal(warns.length, 1); assert.match(warns[0], /protocol/);
  assert.equal(c.state.chat.rows.length, 0); assert.doesNotMatch(c.bodyHTML(), /Communication error/);
  f.emit({ type: "error", kind: "protocol", replay: true });
  assert.equal(warns.length, 1, "повтор — історія");
  assert.equal(parts.length, n, "нічого не перемальовано");
});

// ── відкриті картки з рядка чату (`pending`), журнал Deai, `closed task-moved` ──
const PEND = [{ request: "r1", type: "permission", what: "run", target: "ls", options: ["allow_once", "allow_always", "reject_once"], tool: "Bash", outside: false, toolUseId: "tu1", truncated: false },
  { request: "q1", type: "ask", questions: [{ key: "question_0", label: "A?", options: [{ value: "x", label: "X" }], multi: false, custom: true }], toolUseId: "tu2" }];

test("перезавантажена вкладка: відкриті картки беруться з рядка чату (`pending`); ті самі запити з кільця потоку не дублюють їх", async () => {
  const f = fake({ chats: [{ id: "c1", sessionId: "s", live: "waiting", pending: PEND }] });
  const c = mk(f); await c.init();
  assert.equal(c.asks(), 2);
  assert.match(c.bodyHTML(), /data-agm-act="perm"/); assert.match(c.bodyHTML(), /data-agm-act="ask-accept"/);
  f.emit({ type: "permission", request: "r1", what: "run", target: "ls", options: ["allow_once"] });
  assert.equal(c.asks(), 2, "один запит — одна картка");
  await c.act("perm", { request: "r1", option: "allow_always" });
  assert.deepEqual(f.body("permission"), { chat: "c1", request: "r1", option: "allow_always" });
});

test("`reset` і `history reload` перечитують чати й відновлюють відкриті картки; `.done`, що встиг раніше, їх не воскрешає", async () => {
  const chats = [{ id: "c1", sessionId: "s", live: "waiting", pending: PEND }];
  const f = fake({ chats });
  const c = mk(f); await c.init();
  const reads = f.count("get", "chats");
  f.emit({ type: "reset" });
  assert.equal(c.asks(), 0, "reset стер усе: картки повернуться після читання");
  await tick();
  assert.equal(f.count("get", "chats"), reads + 1); assert.equal(c.asks(), 2);
  f.emit({ type: "history", phase: "reload" }); await tick();
  assert.equal(c.asks(), 2);
  f.emit({ type: "reset" });
  f.emit({ type: "permission.done", request: "r1", outcome: "allow_once" });          // `.done` приходить раніше за відповідь читання, яка ще бачить запит відкритим
  await tick();
  assert.deepEqual([c.asks(), c.state.chat.rows.some((r) => r.request === "r1")], [1, false]);
});

test("повтор журналу: помилка з `replay` — історія (чат не стає «впалим», `gone` не ставиться); незавершений хід приходить закритим хабом і малюється як збій", async () => {
  const f = fake();
  const c = mk(f); await c.init();
  for (const ev of [{ type: "history", phase: "reload" }, { type: "error", kind: "gone", replay: true }, { type: "user", text: "go", turn: "t1", replay: true, pins: [] }, { type: "turn", phase: "start", id: "t1", replay: true },
    { type: "tool", id: "x", kind: "edit", title: "Edit", status: "stopped", replay: true },
    { type: "turn", phase: "end", id: "t1", state: "failed", error: "process", results: {}, replay: true }]) f.emit(ev);
  assert.equal(c.state.chat.gone, false); assert.equal(c.running(), false);
  assert.doesNotMatch(c.bodyHTML(), /data-agm-act="restart"|chat-delete-ask|Working…/, "ні «Перезапустити», ні «Видалити»: це історія");
  assert.match(c.bodyHTML(), /The agent stopped/); assert.match(c.bodyHTML(), /can no longer be opened/);
});

test("`closed` з причиною `task-moved`: чат тихо відкривається наново один раз (без тексту); інша причина — лише закриття, панель мовчить", async () => {
  const chats = [{ id: "c1", sessionId: "s", live: "idle" }];
  const f = fake({ chats });
  const c = mk(f, { openedChats: new Set(["c1"]) });
  await c.init(); c.setShown(true);
  f.emit({ type: "closed", reason: "closed" }); await tick();
  assert.equal(f.count("post", "chat"), 0, "інша причина — не перевідкриваємо");
  f.emit({ type: "closed", reason: "task-moved" }); await tick();
  assert.deepEqual(f.body("chat"), { action: "open", chat: "c1" });
  assert.doesNotMatch(c.bodyHTML(), /moved|task-moved/);
  assert.equal(c.state.error, null);
  const g = fake({ chats: [{ id: "c1", sessionId: "s", live: "idle" }], failOn: "chat", failCode: "task-missing" });
  const d = mk(g, { openedChats: new Set() }); await d.init(); d.setShown(true);
  g.emit({ type: "closed", reason: "task-moved" }); await tick();
  assert.equal(d.state.error, "task-missing"); assert.match(d.bodyHTML(), /The task folder was not found/);
});

// ── картка запиту закривається одразу; повторний клік не шле другого запиту; not-found — успіх ──
test("«Дозволити» двічі: кнопки зникають одразу, запит один; невдача повертає картку; `not-found` — успіх (запит уже закрито)", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  f.emit({ type: "permission", request: "r1", options: ["allow_once"], what: "run", target: "ls" });
  parts.length = 0;
  const first = c.act("perm", { request: "r1", option: "allow_once" });
  assert.equal(parts[0], "chat", "картку перемальовано ДО відповіді сервера");
  assert.doesNotMatch(c.bodyHTML(), /data-agm-act="perm"/);
  await c.act("perm", { request: "r1", option: "allow_once" });
  await first;
  assert.equal(f.count("post", "permission"), 1, "другий клік другого запиту не шле");
  const bad = fake({ failOn: "permission", failCode: "process" });
  const d = mk(bad); await d.init();
  bad.emit({ type: "permission", request: "r2", options: ["allow_once"], what: "run", target: "ls" });
  await d.act("perm", { request: "r2", option: "allow_once" });
  assert.equal(d.state.error, "process");
  assert.match(d.bodyHTML(), /data-agm-act="perm"/, "запит не вдався: кнопки повернулися");
  const gone = fake({ failOn: "answer", failCode: "not-found" });
  const e = mk(gone); await e.init();
  gone.emit({ type: "ask", request: "q1", questions: [{ key: "question_0", label: "A?", options: [{ value: "x", label: "X" }], multi: false, custom: true }] });
  await e.act("ask-accept", { request: "q1", answers: { question_0: "x" } });
  assert.equal(e.state.error, null, "`not-found` для картки — не помилка");
  assert.doesNotMatch(e.bodyHTML(), /data-agm-act="ask-accept"/, "картка лишається закритою до події `.done`");
  gone.emit({ type: "ask.done", request: "q1", outcome: "accept" });
  assert.match(e.bodyHTML(), /Answer sent/);
  const other = fake({ failOn: "cancel", failCode: "not-found" });
  const g = mk(other); await g.init(); await g.act("cancel");
  assert.equal(g.state.error, "not-found", "поза картками `not-found` лишається помилкою");
});

// ── ключ контролера (I1), знімок коментарів (I6), застарілий токен, потік, закритий чат ──
test("контролер має ключ простір|задача; `isStale` каже, коли він чужий", () => {
  const f = fake();
  const c = mk(f, { key: "S|a" });
  assert.equal(c.key, "S|a");
  assert.equal(isStale(c, "S|a"), false); assert.equal(isStale(c, "S|b"), true); assert.equal(isStale(c, "T|a"), true); assert.equal(isStale(null, "S|a"), false);
});

test("перелік відкритих пінів — зі знімка, який змінився після створення контролера: знімок попередньої задачі не стає базою (інакше всі піни нової задачі «свіжі»)", async () => {
  const f = fake({ batch: { pending: [], turns: [] } });
  let mark = { snap: "old-task" };
  let open = ["x1", "x2"];                                          // піни ПОПЕРЕДНЬОЇ задачі: знімок ще не оновився
  const c = mk(f, { openPins: () => open, snapMark: () => mark });
  await c.init();
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0);
  mark = { snap: "new-task" }; open = ["p1", "p2"];               // рамка перезавантажилась: прийшов знімок нової задачі
  await c.reconcile();
  assert.equal(f.count("post", "batch"), 0, "перший свіжий знімок — база, а не 2 «нові» піни");
  open = ["p1", "p2", "p3"];
  await c.reconcile();
  assert.deepEqual(f.body("batch"), { add: ["p3"] });
});

test("застарілий токен: подія `stale` — рядок «оновіть сторінку», потік закрито, картки збою нема; відправка відкриє потік наново", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "stale" });
  assert.equal(c.state.error, "ui-token"); assert.equal(f.stopped(), 1);
  assert.match(c.bodyHTML(), /reload the page/); assert.doesNotMatch(c.bodyHTML(), /data-agm-act="restart"|The agent stopped/);
  assert.equal(c.state.chat.state, "closed");
});

test("потік здався після всіх спроб (локальний `state: error`): `st.stop` не лишається «живим» — відправка відкриє потік наново (M5); подія сервера `state: error` потік не закриває", async () => {
  const f = fake();
  const c = mk(f);
  await c.init();
  f.emit({ type: "state", state: "error" });
  assert.equal(f.stopped(), 0, "збій процесу — потік лишається (картка «Перезапустити»)");
  f.emit({ type: "state", state: "error", local: true });
  assert.equal(f.stopped(), 1);
  c.setText("again");
  await c.act("send");
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 2, "потік відкрито знову");
});

// ── закрита розмова, на яку дивляться, відкривається наново (власний журнал Deai: `history reload`, далі повтор з `replay:true`) ──
test("«Чат» у «Тут» дивиться на закриту розмову з `sessionId`: `chat open` один раз на чат за завантаження сторінки; інакше — ні", async () => {
  const chats = [{ id: "c1", sessionId: "sess", live: "closed" }];
  const opened = new Set();
  const f = fake({ chats });
  const c = mk(f, { openedChats: opened });
  await c.init();
  assert.equal(f.count("post", "chat"), 0, "панель ще не видима");
  c.setShown(true);
  await tick();
  assert.deepEqual(f.body("chat"), { action: "open", chat: "c1" });
  c.setShown(false); c.setShown(true);
  await tick();
  assert.equal(f.count("post", "chat"), 1, "вдруге той самий чат не відкривається");
  const g = fake({ chats });
  const d = mk(g, { openedChats: opened });
  await d.init(); d.setShown(true); await tick();
  assert.equal(g.count("post", "chat"), 0, "набір відкритих живе в оболонці — і новий контролер тієї ж сторінки його знає");
  const h = fake({ chats: chats.map((r) => ({ ...r, live: "closed" })), failOn: "chat" });                    // відкриття не вдалось: чат лишається закритим, але повторювати його при кожній перемальовці не можна
  const e = mk(h, { openedChats: new Set() });
  await e.init();
  e.setShown(true); await tick();
  assert.equal(h.count("post", "chat"), 1, "один показ — один запит: без цикла повторів");
  e.setShown(false); e.setShown(true); await tick();
  assert.equal(h.count("post", "chat"), 2, "невдалий `open` повторюється при наступному показі (F-8)");
});

test("закриту розмову не відкриваємо: без сесії, жива, не «Чат», не «Тут», середовище не готове, панель закрита", async () => {
  const none = async (opts, setup) => {
    const f = fake(opts.f || {});
    const c = mk(f, opts.c || {});
    await c.init();
    if (setup) await setup(c);
    c.setShown(true); await tick();
    return f.count("post", "chat");
  };
  assert.equal(await none({ f: { chats: [{ id: "c1", sessionId: null, live: "closed" }] } }), 0, "чат ще без розмови (`sessionId` порожній): нічого відкривати");
  assert.equal(await none({ f: { chats: [{ id: "c1", sessionId: "s", live: "idle" }] } }), 0, "чат живий");
  assert.equal(await none({ f: { chats: [{ id: "c1", sessionId: "s", live: "closed" }] } }, (c) => c.act("tab", { value: "open" })), 0, "дивляться на іншу вкладку, не на «Чат»");
  assert.equal(await none({ f: { way: "outside", chats: [{ id: "c1", sessionId: "s", live: "closed" }] } }), 0, "«Зовні»");
  assert.equal(await none({ f: { runtime: [{ state: "no-claude", ready: false }], chats: [{ id: "c1", sessionId: "s", live: "closed" }] } }), 0, "середовище не готове");
  const f = fake({ chats: [{ id: "c1", sessionId: "s", live: "closed" }] });
  const c = mk(f); await c.init(); await c.act("tab", { value: "open" });
  c.setShown(true); await tick();
  await c.act("tab", { value: "chat" });
  assert.equal(f.count("post", "chat"), 1, "повернулись на «Чат» — тоді відкриваємо");
});

// ── пачка: змінений пін і чат, який чекає ──
test("`edited` із пачки: впливає на підпис і малюється в повідомленні ходу, що йде; зміна пачки при опиті перемальовує й чат", async () => {
  const f = fake({ batch: { pending: [], turns: [], edited: [] } });
  const parts = [];
  let clock = 0;
  const c = mk(f, { now: () => clock, onChange: (p) => parts.push(p.join("+")) });
  await c.init();
  f.emit({ type: "user", text: "go", turn: "t1", pins: [{ id: "a", n: 1, text: "One" }] });
  f.emit({ type: "turn", phase: "start" });
  const sig = c.batchSig();
  assert.doesNotMatch(c.bodyHTML(), /agc-ubr__edit/);
  f.batch.edited = ["a"];
  clock += POLL_MIN_MS; parts.length = 0;
  await c.poll();
  assert.notEqual(c.batchSig(), sig, "підпис пачки знає про змінені піни");
  assert.match(c.bodyHTML(), /agc-ubr__edit">edited after sending</);
  assert.equal(parts.at(-1), "head+chat+composer");
});

test("рядок черги за задачею називає чат із `waitingFor` (назва; без назви — «Чат»); за слотом — як було", async () => {
  const f = fake({ batch: { pending: [], turns: [{ id: "t2", state: "queued", reason: "task", pins: ["p2"], waitingFor: { chat: "c0", title: "Fix the header" } }] } });
  const c = mk(f);
  await c.init();
  assert.match(c.composerHTML(), /still working in the chat “Fix the header”/);
  const g = fake({ batch: { pending: [], turns: [{ id: "t2", state: "queued", reason: "task", pins: [], waitingFor: { chat: "c0", title: "" } }] } });
  const d = mk(g); await d.init();
  assert.match(d.composerHTML(), /still working in the chat “Chat”/);
  const h = fake({ batch: { pending: [], turns: [{ id: "t2", state: "queued", reason: "slot", pins: [], waitingFor: null }] } });
  const e = mk(h); await e.init();
  assert.match(e.composerHTML(), /free slot/);
  const sig = (x) => x.batchSig();
  assert.notEqual(sig(c), sig(d), "назва чату входить у підпис");
});

// ---- Виправлення після ревʼю (F1–F8): гонки й життєвий цикл. Клієнт із «воротами»: відповідь затримується ПІСЛЯ того, як підробка її порахувала й записала виклик.
function defer() { let res; const p = new Promise((a) => { res = a; }); return Object.assign(p, { res }); }
function gated(f) {
  const gates = {}, fails = {};
  for (const [m, pre] of [["machinePost", "mpost:"], ["taskGet", "get:"], ["taskPost", "post:"]]) {
    const o = f.client[m];
    f.client[m] = async (...a) => {
      const k = pre + (m === "machinePost" ? a[0] : a[1]);
      const g = gates[k];
      const r = await o(...a);
      if (g) await g;
      if (fails[k]) throw Object.assign(new Error("net"), typeof fails[k] === "string" ? { code: fails[k] } : {});
      return r;
    };
  }
  f.hold = (k) => (gates[k] = defer());
  f.unhold = (k) => { delete gates[k]; };
  f.fail = (k, on = true) => { fails[k] = on; };
  f.live = () => f.calls.filter((x) => x[0] === "stream").length - f.stopped();
  return f;
}
const openPosts = (f) => f.calls.filter((x) => x[0] === "post" && x[1] === "chat" && x[2] && x[2].action === "open").length;

test("F1: потік не відкривається, якщо поки читали чати, дизайнер перемкнув на «Зовні»", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  assert.equal(f.live(), 1);
  const g = f.hold("get:chats");
  const r = c.act("restart");
  await tick(); await tick();
  f.unhold("get:chats");
  await c.act("way", { value: "outside" });
  g.res();
  await r; await tick();
  assert.equal(c.state.way, "outside");
  assert.equal(f.live(), 0, "після «Зовні» живих потоків нема");
});

test("F2: два перемикання «способу» підряд — один запит", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  const g = f.hold("mpost:way");
  const a = c.act("way", { value: "outside" }), b = c.act("way", { value: "inside" });
  await tick();
  g.res();
  await Promise.all([a, b]);
  assert.equal(f.count("mpost", "way"), 1);
});

test("F2: перемикання не йде, поки відправка в дорозі", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("hi");
  const g = f.hold("post:send");
  const s = c.act("send");
  await tick();
  const w = c.act("way", { value: "outside" });
  await tick();
  g.res();
  await Promise.all([s, w]);
  assert.equal(f.count("mpost", "way"), 0);
});

test("F3: відправка не йде, поки перемикання «способу» в дорозі", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  const g = f.hold("mpost:way");
  const w = c.act("way", { value: "outside" });
  await tick();
  c.setText("hi");
  const s = c.act("send");
  await tick();
  g.res();
  await Promise.all([w, s]);
  assert.equal(f.count("post", "send"), 0);
});

test("F3: у «Зовні» відправка не йде, а «Відправити» неактивна", async () => {
  const f = fake({ way: "outside" });
  const c = mk(f);
  await c.init();
  c.setText("hi");
  assert.equal(c.canSendNow(), false);
  await c.act("send");
  assert.equal(f.count("post", "send"), 0);
});

test("F4: пізніша відповідь старішого читання пачки не затирає новішу", async () => {
  const f = gated(fake());
  let t = 0;
  const c = mk(f, { now: () => (t += 10000) });
  await c.init();
  const g = f.hold("get:batch");
  const pl = c.poll();
  await tick();
  f.unhold("get:batch");
  f.batch.pending = [];
  f.batch.turns = [{ id: "t1", state: "running", pins: ["p1"] }];
  c.setText("go");
  await c.act("send");
  assert.equal(c.pendingCount(), 0);
  g.res();
  await pl;
  assert.equal(c.pendingCount(), 0, "старіша відповідь (pending [p1]) не повертає пін");
});

test("F5: прийнята відправка, а перечитування пачки не вдалось — без помилки, текст очищено", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("go");
  f.fail("get:batch");
  await c.act("send");
  assert.equal(f.count("post", "send"), 1);
  assert.equal(c.state.error, null);
  assert.equal(c.state.text, "");
});

test("F5: перемикання на «Зовні» прийнято, перечитування пачки впало — потік усе одно закрито", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  assert.equal(f.live(), 1);
  f.fail("get:batch");
  await c.act("way", { value: "outside" });
  assert.equal(c.state.way, "outside");
  assert.equal(f.live(), 0);
});

test("F6: подвійне «Перезапустити» — один `open`", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  const g = f.hold("post:chat");
  const a = c.act("restart"), b = c.act("restart");
  await tick();
  g.res();
  await Promise.all([a, b]);
  assert.equal(openPosts(f), 1);
});

test("F6: невдалий «Перезапустити» не позначає чат відкритим — наступний показ повторює `open`", async () => {
  const oc = new Set();
  const f = fake({ chats: [{ id: "c1", live: "closed", sessionId: "s", pending: [] }], failOn: "chat", failCode: "busy" });
  const c = mk(f, { openedChats: oc });
  await c.init();
  await c.act("restart");
  assert.ok(!oc.has("c1"));
  c.setShown(true);
  await tick(); await tick();
  assert.equal(openPosts(f), 2, "restart і повтор при показі");
});

test("F7: після `stale` контролер нічого не просить у сервера", async () => {
  const f = fake();
  let t = 0, ids = ["x"];
  const c = mk(f, { now: () => (t += 10000), openPins: () => ids });
  await c.init();
  f.emit({ type: "stale" });
  const n0 = f.calls.length;
  ids = ["x", "y"];
  await c.poll();
  await c.reconcile();
  f.emit({ type: "turn", phase: "end", state: "done" });
  await tick(); await tick();
  c.setText("hi");
  await c.act("send");
  assert.deepEqual(f.calls.slice(n0), []);
  assert.equal(c.state.error, "ui-token");
});

test("F7: після 403 `ui-token` наступна дія нічого не шле й не стирає рядок", async () => {
  const f = fake({ failOn: "send", failCode: "ui-token" });
  const c = mk(f);
  await c.init();
  c.setText("hi");
  await c.act("send");
  assert.equal(c.state.error, "ui-token");
  await c.act("cancel");
  assert.equal(f.count("post", "cancel"), 0);
  assert.equal(c.state.error, "ui-token");
});

test("F8: після `reset` стан чату береться з рядка чату (події `state` могло не бути)", async () => {
  const f = fake({ chats: [{ id: "c1", live: "error", sessionId: "s", pending: [] }] });
  const c = mk(f);
  await c.init();
  f.emit({ type: "reset" });
  await tick(); await tick();
  assert.equal(c.state.chat.state, "error");
  assert.match(c.bodyHTML(), /agc-card--crash/);
});

test("F8: нова подія `state` після `reset` сильніша за старіший рядок із запізнілого читання чатів", async () => {
  const f = gated(fake({ chats: [{ id: "c1", live: "idle", sessionId: "s", pending: [] }] }));
  const c = mk(f);
  await c.init();
  const g = f.hold("get:chats");
  f.emit({ type: "reset" });
  await tick();
  f.unhold("get:chats");
  f.emit({ type: "state", state: "running" });
  g.res();
  await tick(); await tick();
  assert.equal(c.state.chat.state, "running");
});

test("G1: ігноровану кнопку «способу» (відправка в дорозі) перемальовано в шапці, спосіб не змінився", async () => {
  const f = gated(fake());
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  await c.init();
  c.setText("hi");
  const g = f.hold("post:send");
  const s = c.act("send");
  await tick();
  parts.length = 0;
  await c.act("way", { value: "outside" });
  assert.ok(parts.some((p) => p.includes("head")), "шапку перемальовано");
  assert.equal(c.way(), "inside");
  assert.equal(f.count("mpost", "way"), 0);
  g.res();
  await s;
});

test("G1: після `stale` кнопка «способу» теж перемальовує шапку й нічого не шле", async () => {
  const f = fake();
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  await c.init();
  f.emit({ type: "stale" });
  parts.length = 0;
  const n0 = f.calls.length;
  await c.act("way", { value: "outside" });
  assert.ok(parts.some((p) => p.includes("head")));
  assert.deepEqual(f.calls.slice(n0), []);
});

test("G2: `ui-token` на читанні пачки робить контролер мертвим", async () => {
  const f = gated(fake());
  let t = 0, ids = ["x"];
  const c = mk(f, { now: () => (t += 10000), openPins: () => ids });
  await c.init();
  f.fail("get:batch", "ui-token");
  await c.poll();
  assert.equal(c.state.error, "ui-token");
  const n0 = f.calls.length;
  ids = ["x", "y"];
  await c.poll();
  await c.reconcile();
  c.setText("hi");
  await c.act("send");
  assert.deepEqual(f.calls.slice(n0), []);
  assert.equal(c.state.error, "ui-token");
});

// ---- Виправлення після ревʼю Task 10 (фаза A): перше читання не чекає проби середовища; застарілий токен на першому читанні — остаточний; відправка прибирає лише відправлене.
function gateRuntime(f) {
  const g = defer(), o = f.client.machineGet;
  f.client.machineGet = async (...a) => { const r = await o(...a); await g; return r; };
  return g;
}

test("A-I3: чати й пачка застосовуються без очікування проби середовища; вкладки способу не бреше до цього", async () => {
  const f = fake({ way: "inside" });
  const g = gateRuntime(f);
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  assert.equal(c.leadHTML(), "", "поки чати не прочитано, спосіб невідомий — вкладок нема");
  const p = c.init();
  await tick(); await tick(); await tick();
  assert.equal(c.loaded(), true);
  assert.equal(c.way(), "inside");
  assert.equal(c.pendingCount(), 1);
  assert.ok(parts.length > 0, "перемальовка без проби середовища");
  assert.match(c.leadHTML(), /data-agm="ways"/);
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 0, "потоку ще нема: середовище не готове");
  parts.length = 0;
  g.res(); await p; await tick();
  assert.equal(c.state.runtime.ready, true);
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 1, "прихід середовища відкриває потік");
  assert.ok(parts.length > 0, "і перемальовує");
});

test("A-I3: після dispose пізня відповідь середовища нічого не міняє й не викликає", async () => {
  const f = fake();
  const g = gateRuntime(f);
  const parts = [];
  const c = mk(f, { onChange: (p) => parts.push(p) });
  const p = c.init();
  await tick(); await tick(); await tick();
  c.dispose();
  parts.length = 0;
  g.res(); await p; await tick();
  assert.equal(c.state.runtime, null);
  assert.deepEqual(parts, []);
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 0);
});

test("A-M3: `ui-token` на першому читанні робить контролер мертвим: без повторів і без картки «Перевірити знову»", async () => {
  const f = gated(fake());
  f.fail("get:chats", "ui-token");
  const c = mk(f);
  await c.init();
  assert.equal(f.count("get", "chats"), 1, "жодних повторів");
  assert.equal(c.state.error, "ui-token");
  assert.equal(c.hostWanted(), true, "хост із рядком про застарілий токен видно");
  assert.doesNotMatch(c.bodyHTML(), /agc-fail|rt-recheck/, "картки повтору нема");
  assert.equal(c.bodyHTML(), errorLineHTML("ui-token"));
  const n0 = f.calls.length;
  await c.act("rt-recheck");
  assert.deepEqual(f.calls.slice(n0), [], "мертвий контролер нічого не просить");
});

test("A-M4: відправка прибирає лише відправлений початок; дописане за час запиту лишається", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("привіт");
  const g = f.hold("post:send");
  const a = c.act("send");
  await tick(); await tick();
  c.setText("привіт ще");
  g.res(); await a;
  assert.equal(c.state.text, "ще");
});

test("A-M4: змінений (не на початку) текст лишається як є; звичайна відправка очищає поле", async () => {
  const f = gated(fake());
  const c = mk(f);
  await c.init();
  c.setText("привіт");
  const g = f.hold("post:send");
  const a = c.act("send");
  await tick(); await tick();
  c.setText("інакше");
  g.res(); await a;
  assert.equal(c.state.text, "інакше");
  const f2 = fake();
  const d = mk(f2);
  await d.init();
  d.setText("привіт"); await d.act("send");
  assert.equal(d.state.text, "");
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-mode.test.mjs`

Expected: FAIL (`Cannot find module '../app/agent-mode.js'`).

- [ ] **Step 3: Implement**

Create `app/agent-mode.js`:

```js
// Контролер режиму агента («Тут»): тримає стан (середовище, спосіб, чат, пачка, текст композера), ходить у сервер через клієнт і віддає
// розмітку ЧАСТИНАМИ (шапка, тіло чату, композер) — кожна перемальовується окремо, щоб потік SSE не знищував меню, IME й прокрутку.
// Чистий: ні DOM, ні `window`; клієнт, планувальник опитування й довідники пінів приходять ззовні, тому весь потік перевіряється у node.
// `app.js` лише вставляє частини в панель, передає кліки (`act`) і не лізе в стан. Вихід агента — ненадійний текст: екранує розмітка.
// Синк після ходу (AI-коміт, GitLab, дашборд) робить СЕРВЕР для задачі ходу: тут його не викликаємо, інакше він пройшов би двічі.
import { newChat, applyEvent, seedPending, openAsks, notWaiting, canSend, dismissSilent, partsFor, markAnswering } from "./agent-chat-model.js";
import { answersComplete } from "./agent-answers.js";
import { waysHTML, statusHTML, runtimeRowHTML, loadFailedHTML, composerHTML, chatHTML, errorLineHTML } from "./agent-views.js";

export const INIT_TRIES = 3;                                      // перше читання чатів і пачки: стільки спроб, між ними INIT_RETRY_MS
export const INIT_RETRY_MS = 2000;
const SEAM_WARNED = new Set();                                    // шов `DEAI_AGENT_CLAUDE_CMD` попереджає один раз на завантаження сторінки (спільна множина модуля; тести дають свою)
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const POLL_MIN_MS = 4000;                                // `poll()` ходить на сервер не частіше: його кличе таймер острівця
const RELOAD_BATCH = new Set(["turn", "reset", "history"]);      // після них пачка на сервері могла змінитись (хід закінчився, повернулись піни)
const TABS = new Set(["chat", "open", "work", "done"]);
const CHAT_ACTS = new Set(["send", "config", "restart", "chat-delete"]);   // дії, чий `not-found` означає «чату вже нема» (а не «запиту вже нема»)
const CARD_ACTS = Object.freeze({ perm: "permission", "ask-accept": "ask", "ask-decline": "ask" });
const RELOAD_CHATS = (ev) => ev.type === "reset" || (ev.type === "history" && ev.phase === "reload");   // ринг перечитано: відкриті картки беремо з рядка чату наново
const sigOf = (b) => JSON.stringify({ p: b.pending, t: b.turns.map((x) => [x.id, x.state, x.pins, x.reason, x.waitingFor || null]), e: b.edited });
const arr = (x) => (Array.isArray(x) ? x : []);

/** Контролер, створений для іншої задачі чи простору, не годиться: ключ `простір|задача` не збігається (`resetPerTaskState` мовчить про `currentTaskId` до кінця читань). */
export const isStale = (ctl, key) => !!ctl && ctl.key !== key;

export function createAgentMode({
  client, task, space = "", key = "", onChange = () => {}, pinInfo = () => [], openPins = () => null, snapMark = null, now = () => Date.now(),
  sleep = defaultSleep, openedChats = new Set(), warn = (...a) => console.warn(...a), warned = SEAM_WARNED,
}) {
  const st = {
    runtime: null, way: "outside", chatId: null, chats: [], chat: newChat(), batch: { pending: [], turns: [], external: false, edited: [] }, text: "", error: null, stop: null,
    tab: "chat", counts: {}, sending: false, waying: false, opening: false, loaded: false, loadFailed: false, loading: false, shown: false, known: null, polledAt: -Infinity,
  };
  let disposed = false;
  let dead = false;   // токен застарів: новий дає лише перезавантаження сторінки, тож контролер більше нічого не просить і рядок «оновіть сторінку» не зникає
  /* Знімок коментарів ОБОЛОНКИ на мить створення контролера міг бути ще від попередньої задачі (він скидається лише коли рамка перезавантажилась): перелік відкритих
     пінів вважаємо живим, лише коли знімок із того часу змінився. Без `snapMark` (тести) — завжди живий. */
  const mark0 = typeof snapMark === "function" ? snapMark() : undefined;
  const liveIds = () => (typeof snapMark === "function" && snapMark() === mark0 ? null : openPins());
  const ready = () => !!(st.runtime && st.runtime.ready);
  const usable = () => ready() && st.loaded;
  const queued = () => st.batch.turns.find((t) => t.state === "queued") || null;
  const changed = (parts = ["head", "chat", "composer"]) => { if (!disposed) { try { onChange(parts); } catch { /* перемальовка не валить контролер */ } } };
  const guard = async (fn) => { try { st.error = null; return await fn(); } catch (e) { st.error = (e && e.code) || "error"; if (st.error === "ui-token") { dead = true; closeStream(); } return null; } };
  /** Збій читання, який ми свідомо ковтаємо (пачку оновить наступний опит), — крім застарілого токена: тоді контролер «мертвий», як після події `stale`. */
  const swallow = (e) => { if (!dead && e && e.code === "ui-token") { dead = true; st.error = "ui-token"; closeStream(); changed(["chat"]); } };
  const baseline = () => { const ids = liveIds(); st.known = Array.isArray(ids) ? new Set(ids) : null; };
  /** Знімок рантайму з шовом `seam` (тест-режим `DEAI_AGENT_CLAUDE_CMD`): без видимого тексту, лише одне попередження в консолі на завантаження сторінки. */
  const noteSeam = () => { if (st.runtime && st.runtime.seam === true && !warned.has("seam")) { warned.add("seam"); warn("agent: the test seam DEAI_AGENT_CLAUDE_CMD is active (seam)"); } };
  const rowOf = () => st.chats.find((c) => c && c.id === st.chatId) || null;
  /** Відкриті запити чату (рядок чату): після перезавантаження вкладки, `reset` і `history reload` картки відновлюються з нього. */
  const seed = () => {
    const r = rowOf();
    if (!r) return;
    if (!st.chat.stateSeen && typeof r.live === "string" && r.live) st.chat.state = r.live;   // події `state` після `reset` ще не було (могла випасти з кільця): стан — з рядка чату; новіша подія його не перетре
    // Меню налаштувань видно ДО першої події `config`: беремо значення з рядка чату (так їх записав хаб; своїх типових значень інтерфейс не має). Подія `config` пізніше замінить це.
    if (!st.chat.config) st.chat.config = { sessionId: r.sessionId || null, model: r.model || null, mode: r.mode || null, effort: r.effort || null, held: {}, pending: {} };
    seedPending(st.chat, r.pending);
  };
  const EMPTY_CONFIG = Object.freeze({ sessionId: null, model: null, mode: null, effort: null, held: {}, pending: {} });   // чату ще нема: меню видно, значень нема
  let creating = null;
  /** Чат задачі створюється, коли дизайнер уперше відкриває меню налаштувань чи відправляє: `chat {action:'new'}` лише пише рядок із типовими значеннями хаба (процес не стартує). */
  const ensureChat = () => (st.chatId ? Promise.resolve() : (creating ||= (async () => {
    try {
      const r = await client.taskPost(task, "chat", { action: "new" });
      st.chatId = r.chat.id;
      st.chats = [...st.chats.filter((c) => c && c.id !== r.chat.id), r.chat];
      seed();
    } finally { creating = null; }
  })()));
  /** Чат зник (`no-chat`, `not-found` на маршруті чату): панель не лишається з мертвим `chatId` і відкритим потоком. */
  async function lostChat() {
    closeStream(); st.chatId = null; st.chat = newChat();
    try { await reloadChats(); } catch { /* список перечитається згодом */ }
    st.error = null;
  }
  let batchBusy = false, batchAgain = false;
  /** Перечитування пачки зливається: один запит у польоті й один відкладений прапорець (сотня подій поспіль не дає сотні запитів). */
  function reloadBatch() {
    if (dead) return;
    if (batchBusy) { batchAgain = true; return; }
    batchBusy = true;
    loadBatch().then(() => changed(["head", "chat", "composer"]), swallow).finally(() => { batchBusy = false; if (batchAgain) { batchAgain = false; reloadBatch(); } });
  }
  async function reloadChats() {
    const c = await client.taskGet(task, "chats");
    if (disposed) return;
    st.chats = arr(c.chats);
    seed();
  }

  let batchSeq = 0;
  async function loadBatch() {
    const my = ++batchSeq;                                         // читання пачки йдуть паралельно (опит, відправка, реконсиляція): береться лише найновіша відповідь
    const b = await client.taskGet(task, "batch");
    if (!disposed && my === batchSeq) st.batch = { pending: arr(b.pending), turns: arr(b.turns), external: b.external === true, edited: arr(b.edited) };
  }
  function closeStream() { if (st.stop) st.stop(); st.stop = null; }
  /** `fresh` — перечитати чати ПЕРЕД засівом: рядок чату в пам'яті міг застаріти (відкриті картки й налаштування беремо зі свіжого). Перше читання (`load`) щойно прочитало чати: `fresh: false`. */
  async function openStream(fresh = true) {
    if (st.opening) return;
    st.opening = true;
    try {
      closeStream();
      st.chat = newChat();
      if (fresh) { try { await reloadChats(); } catch { /* лишаємо те, що є */ } }
      if (disposed || st.way !== "inside" || !ready()) return;   // поки читали чати, дизайнер перемкнув на «Зовні» (чи середовище впало): потоку не відкриваємо
      seed();
      st.stop = st.chatId ? client.stream(task, st.chatId, (ev) => controller.onEvent(ev)) : null;
    } finally { st.opening = false; }
  }
  /** Потік чату — лише коли «Тут», середовище готове й чат є (і ще не відкритий): викликається після кожної зміни, що могла це дозволити. */
  function ensureStream(fresh = true) { if (!disposed && !dead && st.way === "inside" && ready() && st.chatId && !st.stop && !st.opening) openStream(fresh); }
  /**
   * «Чат» у «Тут» показує розмову, що закрита (канвас перезапускали, чат закрили): її відкриває `chat {action:'open'}` — один раз на чат за завантаження сторінки
   * (`openedChats` живе в оболонці), коли панель видима, вкладка — «Чат» і середовище готове. Повтор власного журналу Deai приходить потоком (`history reload`, далі події з `replay:true`).
   */
  const opening = new Set();                                      // чати, чий `open` ще в дорозі (подвійний виклик не шле другий запит)
  async function reopenIfClosed() {
    if (disposed || dead || !st.shown || st.way !== "inside" || st.tab !== "chat" || !usable() || !st.chatId) return;
    const row = st.chats.find((c) => c && c.id === st.chatId);
    if (!row || row.live !== "closed" || !row.sessionId || openedChats.has(row.id)) return;
    if (opening.has(row.id)) return;
    opening.add(row.id);
    let ok = false;
    // У `openedChats` чат потрапляє ЛИШЕ після успішного `open`: невдалий (мережа, `busy`) повторюється при наступному показі панелі чи вкладки.
    try { await guard(async () => { await client.taskPost(task, "chat", { action: "open", chat: row.id }); row.live = "starting"; ok = true; }); } finally { opening.delete(row.id); }
    if (ok) openedChats.add(row.id);
    ensureStream();
    changed(["composer"]);
  }
  /**
   * Перше читання: середовище, чати й пачка ПАРАЛЕЛЬНО, але чати й пачка застосовуються, щойно прийшли ОБИДВІ, не чекаючи проби середовища (холодна проба — до ~30 с — не тримає
   * ні спосіб, ні лічильники острівця); середовище застосовується, коли б не прийшло (`startRuntime`). Збій середовища не блокує решту; `loaded` дають лише чати й пачка.
   * `ui-token` у будь-якому читанні робить контролер мертвим. → `true`, коли чати й пачку прочитано.
   */
  let rtPending = false;
  function startRuntime() {
    if (rtPending || disposed || dead) return;
    rtPending = true;
    client.machineGet("runtime").then((v) => {
      rtPending = false;
      if (disposed || dead || !v) return;
      st.runtime = v; noteSeam(); ensureStream(false); reopenIfClosed(); changed();
    }, (e) => { rtPending = false; if (!disposed) swallow(e); });
  }
  async function load(withRuntime = true) {
    if (withRuntime) startRuntime();
    const [chats, batch] = await Promise.allSettled([client.taskGet(task, "chats"), client.taskGet(task, "batch")]);
    if (disposed) return false;
    for (const r of [chats, batch]) if (r.status === "rejected") swallow(r.reason);
    if (dead) return false;
    if (chats.status !== "fulfilled" || batch.status !== "fulfilled") return false;
    const c = chats.value, b = batch.value;
    st.way = c.way || "outside";
    st.chatId = c.current || null;
    st.chats = arr(c.chats);
    st.batch = { pending: arr(b.pending), turns: arr(b.turns), external: b.external === true, edited: arr(b.edited) };
    st.loaded = true;
    st.loadFailed = false;
    if (st.way === "inside") baseline();                      // що вже лежить відкритим, сервер взяв у пачку сам (перший перегляд у «Тут»)
    ensureStream(false);
    noteSeam();
    reopenIfClosed();
    return true;
  }

  const controller = {
    state: st,
    key,
    /** Перше читання з обмеженим повтором (`INIT_TRIES` спроб, `INIT_RETRY_MS` між ними); до успіху панель показує рядок помилки й «Перевірити знову». */
    async init() {
      if (st.loading) return;
      st.loading = true;
      try {
        for (let i = 0; i < INIT_TRIES && !disposed; i++) {
          if (await load(!st.runtime)) break;
          if (dead) break;                                        // токен застарів: повтор нічого не дасть, панель покаже рядок «оновіть сторінку»
          st.loadFailed = true;
          changed();
          if (i < INIT_TRIES - 1) await sleep(INIT_RETRY_MS);
        }
      } finally { st.loading = false; }
      changed();
    },
    /** Подія SSE → модель чату. `turn`, `reset` і `history` перечитують пачку: хід міг закінчитися, поки клієнт відставав. Перемальовується лише те, що подія міняє. */
    onEvent(ev) {
      if (disposed || !ev || typeof ev !== "object") return;
      if (ev.type === "stale") {                                  // токен застарів: нове з'єднання знову дістало б 403, лише перезавантаження сторінки допоможе (тост — в оболонці)
        dead = true; st.error = "ui-token"; closeStream(); changed(["chat"]);
        return;
      }
      if (ev.type === "error" && ev.kind === "protocol") {          // не фатальна: нічого не показуємо й не перемальовуємо (перемальовка стерла б недообрану картку питання), лише консоль
        if (!ev.replay) warn("agent: protocol error (non-fatal)");
        return;
      }
      applyEvent(st.chat, ev);
      if (ev.type === "state" && ev.local === true) closeStream();     // потік здався після всіх спроб: `st.stop` більше не «живий», відправка відкриє його наново
      if (ev.type === "closed" && ev.reason === "task-moved") {         // задачу перенесли: чат тихо відкривається наново (без тексту), один раз на перенесення
        const row = rowOf();
        if (row) { row.live = "closed"; openedChats.delete(row.id); reopenIfClosed(); }
      }
      if (ev.type === "closed" && ev.reason === "deleted" && !ev.replay) {   // чат видалили (інше вікно): та сама дорога, що й «чат зник» (F-3), без жодного тексту
        lostChat().then(() => changed(["chat", "composer"]), () => {});
        return;
      }
      // Повтор журналу (`replay`) не перечитує нічого: сто повторених ходів не дають сотні запитів; живі події зливаються в один запит.
      if (!ev.replay && RELOAD_CHATS(ev)) reloadChats().then(() => changed(["chat", "composer"]), () => {});
      if (!ev.replay && RELOAD_BATCH.has(ev.type)) reloadBatch();
      const parts = partsFor(ev.type);
      if (parts.length) changed(parts);
    },
    dispose() { disposed = true; closeStream(); },
    way: () => st.way,
    /** Хост (чат і композер) потрібен у «Тут» і поки перше читання не вдалось: тоді в ньому рядок помилки з «Перевірити знову». */
    hostWanted: () => st.way === "inside" || (!st.loaded && (st.loadFailed || dead)),
    loadFailed: () => !st.loaded && st.loadFailed,
    running: () => st.chat.turnOpen,
    pendingCount: () => st.batch.pending.length,
    /** Підпис пачки й ходів: ключ мемо моделі панелі (піни в пачці не рахуються «очікує агента»). Прапорець `external` сюди не входить. */
    batchSig: () => sigOf(st.batch),
    /** Чи активна «Відправити» просто зараз (для оновлення кнопки без перемальовки поля при наборі). */
    canSendNow: () => st.way === "inside" && !st.waying && !st.sending && canSend({ pending: st.batch.pending.length, text: st.text, ready: usable(), queuedTurn: !!queued() }),
    asks: () => openAsks(st.chat).length,
    inBatch: (pinId) => notWaiting(pinId, st.batch),
    setText(v) { st.text = String(v || ""); },
    setCounts(c) { st.counts = c || {}; },
    /** Панель видима? Закрита панель не відкриває закриті чати (їх дивляться, а не фонові). */
    setShown(on) { const v = !!on; if (st.shown === v) return; st.shown = v; reopenIfClosed(); },
    tab: () => st.tab,
    ready,
    loaded: () => st.loaded,
    external: () => st.batch.external,

    /** Опит «чужий агент у вікні дизайнера й пачка з іншого вікна»: перечитує пачку, перемальовує лише коли щось змінилось. */
    async poll() {
      if (disposed || dead || st.way !== "inside" || !st.loaded || now() - st.polledAt < POLL_MIN_MS) return;
      st.polledAt = now();
      const before = sigOf(st.batch), ext = st.batch.external;
      try { await loadBatch(); } catch (e) { swallow(e); return; }
      if (sigOf(st.batch) !== before) changed(["head", "chat", "composer"]);   // пачка міняє й чат: позначка «змінено після відправки» живе в ньому
      else if (st.batch.external !== ext) changed(["composer"]);
    },
    /**
     * Піни, що з'явилися в задачі ПІСЛЯ перемикання на «Тут» (дизайнер залишив ще пін агента), лягають у пачку — один раз кожен. `openPins()` — id усіх
     * відкритих пінів агента зі знімка; те, що вже було відкритим на старті, пачка взяла сама, а прибраний з пачки × пін лишається відкритим коментарем
     * і вдруге не додається (множина `known` — це відкриті піни минулого виклику). Знімок, що ще не змінився від створення контролера, — чужий: нічого не вирішуємо.
     */
    async reconcile() {
      if (dead || disposed || st.way !== "inside" || !st.loaded) return;
      const ids = liveIds();
      if (!Array.isArray(ids)) return;                        // знімок коментарів не живий (рамка вантажиться, знімок чужий): нічого не вирішуємо
      if (!st.known) { st.known = new Set(ids); return; }
      const fresh = ids.filter((id) => !st.known.has(id));
      st.known = new Set(ids);
      if (fresh.length) await controller.act("batch-add", { ids: fresh });
    },

    /** Шапка: вкладки способу (йдуть у шапку панелі) і смуга статусів (лише для «Тут»). */
    leadHTML: () => (st.loaded ? waysHTML({ way: st.way }) : ""),   // спосіб відомий лише після читання чатів: до того вкладки показали б «Зовні» для простору в «Тут»
    statusBarHTML: () => (st.way === "inside" ? statusHTML({ tab: st.tab, counts: st.counts }) : ""),
    /** Тіло: збій першого читання — рядок помилки; середовище не готове — його картка ЗАМІСТЬ чату; інакше чат. Помилка дії — рядком під ним. */
    bodyHTML() {
      if (!st.loaded && dead) return errorLineHTML("ui-token");           // застарілий токен на першому читанні: рядок «оновіть сторінку», не картка повтору
      if (!st.loaded && st.loadFailed) return loadFailedHTML();           // спосіб невідомий (чати не прочитано): рядок помилки стоїть у хості в будь-якому способі
      if (st.way !== "inside") return "";
      const line = st.error ? errorLineHTML(st.error) : "";
      if (!ready()) return (st.runtime || st.loaded ? runtimeRowHTML(st.runtime) : "") + line;
      return chatHTML(st.chat, { edited: st.batch.edited }) + line;
    },
    composerHTML() {
      if (st.way !== "inside" || !usable()) return "";
      const q = queued();
      return composerHTML({ config: st.chat.config || EMPTY_CONFIG, pins: pinInfo(st.batch.pending), text: st.text, ready: true, running: st.chat.turnOpen,
        queued: q, queuedPins: q ? pinInfo(q.pins || []) : [], externalWorking: st.batch.external });
    },

    /** Дія кнопки (`data-agm-act`) → запит. `data` — `dataset` елемента плюс зібрані відповіді форми питання. */
    async act(name, data = {}) {
      if (name === "tab") { st.tab = TABS.has(data.value) ? data.value : "chat"; changed(["head"]); if (st.tab === "chat") reopenIfClosed(); return; }
      if (name === "silent-wait") { dismissSilent(st.chat); changed(["chat"]); return; }
      if (dead) { if (name === "way") changed(["head"]); return; }
      if (name === "menu-open") { await guard(ensureChat); return; }          // перше відкриття меню створює чат; перемальовки нема (вона закрила б меню, що відкривається)
      if (name === "way") { if (st.waying || st.sending) { changed(["head"]); return; } st.waying = true; }   // перемикання не перекриває друге перемикання чи відправку (відповіді прийшли б не в тому порядку); проігноване — перемальовуємо шапку: сегмент уже пересунувся сам
      const sends = name === "send" || name === "retry";
      if (sends) {
        if (st.sending || st.waying || st.way !== "inside") return;   // подвійний клік, перемикання в дорозі чи «Зовні»: відправка не йде
        if (name === "send" && !canSend({ pending: st.batch.pending.length, text: st.text, ready: usable(), queuedTurn: !!queued() })) return;
        if (name === "retry" && !usable()) return;
        st.sending = true;
      }
      /* Картка дозволу чи питання закривається ОДРАЗУ (кнопки зникають, повторний клік другого запиту не шле); невдалий запит повертає її. */
      const card = Object.hasOwn(CARD_ACTS, name) ? CARD_ACTS[name] : null;
      if (name === "ask-accept") {                                // сервер відхилив би питання без відповіді (`bad-answer`): не шлемо, картка лишається відкритою
        const askRow = st.chat.byId.get("ask:" + data.request);
        if (!askRow || askRow.answered !== null) return;
        if (!answersComplete(askRow.questions, data.answers)) { st.error = "answer-incomplete"; changed(["chat"]); return; }
      }
      if (card) {
        const row = st.chat.byId.get(card + ":" + data.request);
        if (row && row.answered !== null) return;
        markAnswering(st.chat, card, data.request);
        changed(["chat"]);
      }
      let failed = false;
      try {
        await guard(async () => {
          try {
            await run(name, data);
          } catch (e) {
            if (card && e && e.code === "not-found") return;     // запит уже закритий (друге вікно, власний подвійний клік): підсумок прийде подією
            failed = true;
            throw e;
          }
        });
      } finally { if (sends) st.sending = false; if (name === "way") st.waying = false; }
      if (st.error === "no-chat" || (st.error === "not-found" && CHAT_ACTS.has(name))) await lostChat();
      if (card && failed) markAnswering(st.chat, card, data.request, false);
      changed();
    },
  };

  async function run(name, data) {
    switch (name) {
      case "way": {
        const r = await client.machinePost("way", { space, way: data.value });
        st.way = r.way;
        if (st.way === "inside") st.tab = "chat";
        await loadBatch().catch(swallow);
        if (st.way === "inside") baseline(); else st.known = null;
        if (st.way === "inside") { ensureStream(); reopenIfClosed(); } else closeStream();
        break;
      }
      case "send": case "retry": {
        if (name === "retry") await client.taskPost(task, "batch", { add: [data.pin] });
        const text = name === "send" ? st.text : "";          // текст береться ДО будь-якого очікування: дописане за час запиту лишається в полі
        await ensureChat();
        if (!st.stop) await openStream();
        await client.taskPost(task, "send", { text, chat: st.chatId });
        if (name === "send" && st.text.startsWith(text)) st.text = st.text.slice(text.length).replace(/^\s+/, "");   // відправлене зникає з поля; дописане за час запиту лишається (без провідних пробілів)
        await loadBatch().catch(swallow);   // запит уже прийнято: збій перечитування пачки не помилка — наступний опит чи подія її оновлять
        break;
      }
      case "cancel": await client.taskPost(task, "cancel", {}); break;
      case "queue-cancel": {
        const r = await client.taskPost(task, "queue", { cancel: true });
        const back = r && r.back;                            // текст зі знятого ходу вертається в поле, піни — в пачку (їх повертає сервер)
        if (back && typeof back.text === "string" && back.text.trim()) st.text = st.text.trim() ? `${back.text}\n${st.text}` : back.text;
        await loadBatch().catch(swallow);
        break;
      }
      case "perm": await client.taskPost(task, "permission", { chat: st.chatId, request: data.request, option: data.option }); break;
      case "ask-accept": await client.taskPost(task, "answer", { chat: st.chatId, request: data.request, action: "accept", answers: data.answers || {} }); break;
      case "ask-decline": await client.taskPost(task, "answer", { chat: st.chatId, request: data.request, action: "decline" }); break;
      case "config": {
        await ensureChat();
        const r = await client.taskPost(task, "config", { chat: st.chatId, configId: data.config, value: data.value });
        if (r && r.held === true && st.chat.config) {       // під час ходу налаштування чекає його кінця: на кнопці «з наступного ходу», а не помилка
          st.chat.config = { ...st.chat.config, held: { ...(st.chat.config.held || {}), [data.config]: data.value } };
        } else if (!st.stop) {
          // Потоку нема (вибір до першої відправки): подія `config` нікуди не прийшла, а відповідь маршруту несе лише `held`. Значення лежить у рядку чату (його записав хаб): перечитуємо чати
          // й засіваємо з СВІЖОГО рядка. Локально значення не пишемо — єдине джерело сервер (правило F-2). З відкритим потоком подія `config` уже все оновила: удруге не застосовуємо.
          await reloadChats();
          if (rowOf()) { st.chat.config = null; seed(); }
        }
        break;
      }
      case "batch-add": await client.taskPost(task, "batch", { add: data.ids || [] }); await loadBatch().catch(swallow); break;
      case "batch-remove": await client.taskPost(task, "batch", { remove: data.ids || (data.pin ? [data.pin] : []) }); await loadBatch().catch(swallow); break;
      case "restart": {
        const id = st.chatId;
        if (!id || opening.has(id)) break;                         // подвійний клік: другий `open` не йде (хаб двічі повторив би журнал)
        opening.add(id);
        try { await client.taskPost(task, "chat", { action: "open", chat: id }); } finally { opening.delete(id); }
        openedChats.add(id);                                       // лише після успішного `open`, як у `reopenIfClosed`
        await openStream();
        break;
      }
      case "chat-delete":
        await client.taskPost(task, "chat", { action: "delete", chat: st.chatId });
        closeStream(); st.chatId = null; st.chat = newChat();
        break;
      case "rt-recheck": {
        try { st.runtime = await client.machineGet("runtime?fresh=1"); } catch (e) { if (st.loaded) throw e; }
        if (!st.loaded && !st.loading) { st.loading = true; try { st.loadFailed = !(await load(false)); } finally { st.loading = false; } }   // перше читання не вдалось — «Перевірити знову» повторює його
        noteSeam();
        ensureStream();
        break;
      }
      default: break;
    }
  }
  return controller;
}
```

- [ ] **Step 4: Run it and watch it pass**

Run: `node --test tests/agent-mode.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" mode-streams-while-not-ready mode-send-skips-chat-create mode-chat-id-is-the-row mode-text-not-cleared mode-error-swallowed mode-way-keeps-stream mode-turn-no-reload mode-dispose-leaks-stream mode-paints-after-dispose mode-perm-wrong-field mode-cansend-ignored mode-retry-skips-batch-add mode-restart-no-open mode-cancel-wrong-route mode-queue-cancel-payload mode-answers-dropped mode-config-wrong-field mode-batch-remove-ignores-pin mode-way-route-no-space mode-batch-sig-constant mode-send-failure-loses-text mode-double-send mode-queue-back-ignored mode-config-held-ignored mode-poll-unthrottled mode-external-flag-ignored mode-reconcile-readds-removed mode-reconcile-null-snapshot mode-reconcile-adds-in-outside mode-baseline-missing-on-way mode-chat-delete-keeps-stream mode-history-no-reload mode-key-ignored mode-load-serial mode-clears-text-typed-meanwhile mode-init-no-retry mode-load-failure-not-flagged mode-recheck-no-reload mode-body-chat-when-not-ready mode-composer-when-not-ready mode-load-failed-hidden mode-stale-ignored mode-stale-keeps-stream mode-reopen-never mode-reopen-hidden-panel mode-reopen-other-tab mode-card-not-pending mode-card-double-click mode-card-notfound-failure mode-card-failed-stays-pending mode-reconcile-ignores-snapshot-mark mode-tab-unchecked mode-edited-not-in-sig mode-waitingfor-not-in-sig mode-seam-warns-twice mode-seam-never-warns mode-protocol-repaints mode-protocol-replay-warns mode-seed-never mode-reset-no-chats-reload mode-task-moved-no-reopen mode-task-moved-any-reason mode-answers-incomplete-sent mode-recheck-seam-silent mode-config-not-seeded-from-row mode-menu-open-posts-twice mode-menu-open-creates-no-chat mode-lost-chat-strands-the-panel mode-busy-delete-drops-the-chat mode-replay-reloads-per-turn mode-live-reloads-uncoalesced mode-seed-from-stale-chats mode-open-marked-before-success mode-updating-loses-the-text mode-config-pick-not-reflected mode-reopen-twice mode-deleted-close-ignored mode-stream-opens-after-way-outside mode-way-not-serialised mode-way-during-send mode-send-during-way mode-send-outside mode-can-send-outside mode-batch-late-overwrites mode-send-ok-batch-fail-errors mode-way-batch-fail-keeps-stream mode-restart-twice mode-restart-fail-marks-opened mode-send-keeps-sent-prefix mode-load-waits-for-runtime mode-lead-before-load mode-late-runtime-no-stream mode-init-retries-after-stale mode-stale-shows-retry-card mode-stale-keeps-polling mode-stale-act-still-posts mode-reset-state-not-from-row mode-way-ignored-no-repaint mode-way-dead-no-repaint mode-batch-ui-token-swallowed
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- app/agent-mode.js tests/agent-mode.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): per-task controller for the «Тут» way" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-mode.js tests/agent-mode.test.mjs
```

## Task 10: `app.js` wiring

**Why.** Fifteen edits (Edits 18–28, 31, 32, 32a and 32b), every anchor read from the real file (Task 0, Step 5). What each one does:

- Imports (the DS `replyKey` on its own line, because `comment-pins-wiring` pins the exact `attachReplyField, growReply, replyFieldHTML` line), the `tabCounts`, `tabOfKey` and `tabForSearch` imports, and `LOGIN_CMD`.
- Mount constants and the token'd client: `agentCards`, `agentHost`, `agmClient` (`readToken` from the meta, `onStale`). **A page script can never get a fresh token** (`fetch('/app/')` is mode `cors`, and the shell then carries none: Task 1 and live test `agent-shell` prove it), so a stale token (the canvas restarted) is recovered only by a page reload: `onStale` shows ONE DS toast with the action «Оновити сторінку» (`location.reload()`); the page is never reloaded by itself because the composer may hold text.
- Lifecycle (F8, I1): `agentResetState` (called by `resetPerTaskState` on every task or space change) calls `agmDrop`, so a controller never outlives its task; `paintAgent` calls `agmEnsure()` BEFORE its early return, so the island counters follow the new task even with the panel closed. `resetPerTaskState` assigns `currentTaskId` only AFTER its network reads, so a paint inside that gap used to build a controller for the OLD task and keep it for good: the controller carries the key `space|task` and `agmEnsure` drops one whose key no longer matches. `agmAllowed` gates the whole mode: a task is open, the space has a folder (not the implicit space), and the mode is the plain layout page (not Overview, not Flow). The unsent draft survives a round trip (C-I2, H2): `agmDrafts` is a Map keyed by the controller key `space|task`, MEMORY ONLY (never storage); `agmDrop` saves the field's text when it is non-empty and NOT while a send is in flight (a text that is being sent must never come back, or it would go out twice; text typed during that send is lost on the switch, on purpose), `agmEnsure` restores it into the new controller of the same key and deletes the entry, and the shell's task-delete path deletes the entry of a deleted task (it must not come alive when the task is restored from the trash). `agmDrop` and the host's `replaceChildren` branch also reset `agmComposing` (C-M2: a textarea removed in the middle of a composition must not leave the repaint blocked for good).
- The memo key of `agentModel` includes the controller's batch signature, and `commentItems` receives `inBatch`, so batch pins leave the waiting counts.
- `paintAgent` paints the head slots, `renderAgentPanel` writes only into `.ag-cards`, and the host parts (chat, composer) repaint separately, coalesced into one animation frame; the chat scrolls to the bottom only when it was near it, an unanswered question card keeps what the designer picked (`snapshotAsks`/`restoreAsks`), and no repaint touches a field being composed (IME `compositionstart/end` is respected), and the animation-frame repaint tolerates a controller that `paintAgent(true)` has just dropped (`if (!agm) return`, C-M1). Keyboard focus survives the repaints (C-I4): before a head, composer or card repaint `agmFocusKey()` remembers WHAT had the focus (a segment item by `data-agm` and `data-value`, a menu trigger or an item of its menu by `data-agm-menu`, a card button by `data-agm-act` plus `data-option` and `data-request`; the composer's textarea keeps its own selection) and `agmRefocus(key)` focuses the same new node afterwards unless the focus already sits on a live element of the panel. The key exists only when the focus WAS inside the panel before the repaint, so a focus that was elsewhere is never pulled in. A composer repaint is DEFERRED while a composition is running or a composer DS menu is open (J1, found with a natural trigger: the batch re-read at the end of a turn repainted the composer and destroyed an open model or mode menu under the designer); the part is kept in `agmParts`, and a `toggle` listener (capture phase, because `toggle` does not bubble) runs the deferred repaint when the menu closes. `agcFail` (the attribute that keeps the host visible with the failure line even in «Зовні») is `!agm.loaded() && agm.hostWanted()`, so it holds for a failed first read AND for a controller made dead by a stale token during it (C-M3b). The head segments are kept in a module array and destroyed before every card repaint (M3). A `head` repaint also repaints the island and the badges (I5): the batch changed, so «очікує агента» changed.
- A focus (`openAgent({focus})`, from a pin, a cluster or the hover popover) or a scope (`agentScope`) in «Тут» first switches the status tab to the one that holds the card (`tabOfKey`: `open`, `work`, `done`; a scope is `open`), otherwise the card sits under the hidden «Чат» tab and the click shows nothing (I2).
- Actions on `[data-agm-act]` go through ONE function, `agmDispatch(el)`: the delegated `click` listener of the host calls it for everything except menu items, and the menus call it from `onSelect` (below). `chat-delete-ask` asks for confirmation (deleting a conversation is irreversible) before `chat-delete`, and the confirmation is bound (C-I1) to the controller AND the chat it was opened for: `const ctl = agm, id = ctl.state.chatId` is captured before `askYesNo`, and the answer acts only when `agm === ctl && ctl.state.chatId === id` (another task, or another chat of the same controller, in the meantime means nothing is deleted).
- The composer is the DS field: `attachReplyField(agentHost, { enterSends: true, … })` plus a capture-phase `keydown` for Enter in an EMPTY field (the DS field sends only with text, a batch without text must send).
- Menus (F12, fixed by the keyboard-menu round): every `[data-agm-menu]` trigger gets `attachMenu(trigger, popover, { onSelect })` and `onSelect` calls `agmDispatch` for the chosen item; `attachMenu` swallows the click of a KEYBOARD choice (Enter or Space), so a delegated click alone would never see it, while a mouse choice reaches both. The delegated host listener therefore SKIPS `.ds-menu` items (otherwise a config change would be posted twice). The ways and status segments use `attachSegment`.
- Search under «Чат» (J3): the cards live under the status tabs, so a search typed while «Тут» shows the «Чат» tab would show nothing. `onAgentEvent` handles the panel's `fe-search` by `agmSearchTab(query)`: a non-empty query switches to `tabForSearch(agentModel())` (the first tab with matches), only for the way «Тут» on the tab «Чат»; clearing the query does not switch back.
- `cmtNewsUpdate` calls `agmReconcile`; `paintClaude` calls `agmExternalSync` (the island's existing timer drives the external-agent poll). The comment snapshot the reconcile reads is passed to the controller as `snapMark: () => cmtSnap`: the shell clears it only when the frame reloads, so the controller ignores it until it has changed since the controller was created (I6; each assignment makes a new object, so identity does the counting without touching the nine assignment sites).
- «Скопіювати команду» in the runtime card (`rt-copy`) copies `LOGIN_CMD` with the shell's existing `frCopy` helper (the clipboard first, a human toast on refusal; done key `upCopied`). A4's Settings row reuses the same helper.
- Test hooks, in the style of the existing `window.__dc*`: `__dcAgm` (key, task, way of the held controller) and `__dcAgmPaint` (one `paintAgent()`) and `__dcAgmChat` (one chat repaint, the thing a stream event does).

**Files:** Modify `app/app.js`; Create `tests/agent-mode-drop.test.mjs` (Step 1a).

**Dedicated reviewer:** yes — lifecycle, gating and the send path in the shell.

- [ ] **Step 1: Apply the edits** (in this order)


**Edit 18: `app/app.js`.**

Find (exactly once):

```js
routePanelEvent, showTarget, toastKeyFor, OWNER_AUTHOR } from './flow-edits-view.js';
```

Replace with:

```js
routePanelEvent, showTarget, toastKeyFor, tabCounts, tabOfKey, tabForSearch, OWNER_AUTHOR } from './flow-edits-view.js';
```

**Edit 19: `app/app.js`.**

Find (exactly once):

```js
import { agentMarkSlot, disposeAgentMarks, mountMarks } from './agent-mark.js';
```

Replace with:

```js
import { agentMarkSlot, disposeAgentMarks, mountMarks } from './agent-mark.js';
import { createClient as createAgentClient } from './agent-client.js';
import { createAgentMode, isStale } from './agent-mode.js';
import { readAnswers, snapshotAsks, restoreAsks } from './agent-answers.js';
import { LOGIN_CMD } from './agent-views.js';
import { attachMenu } from './ds-menu.js';
import { attachSegment } from './ds-segment.js';
import { replyKey } from './ds-reply.js';   // окремий рядок: охоронець `comment-pins-wiring` чекає точний імпорт `attachReplyField, growReply, replyFieldHTML`
```

**Edit 20: `app/app.js`.**

Find (exactly once):

```js
const agentUi = newUiState();
```

Replace with:

```js
const agentUi = newUiState();
/* Панель «Агент» — колонка з двох ПОСТІЙНИХ дітей (створені в `index.html`, їх ніхто не перебудовує): `.ag-cards` — єдина ціль `renderAgentPanel`,
   `bindAgentPanel` і `disposeAgentPanel` (вони переписують `innerHTML`); `.agc-host` — чат і композер режиму «Тут». */
const agentCards = agentEl.querySelector('.ag-cards');
const agentHost = agentEl.querySelector('.agc-host');
/* Режим «Тут» (A3): клієнт із токеном UI й контролер поточної задачі. Контролер живе, поки відкрита ця задача; створює й знімає його `agmEnsure`/`agmDrop`.
   Токен міняється з кожним стартом канваса, а новий дає лише НАВІГАЦІЯ: `fetch('/app/')` з скрипта токена не бачить. Тому застарілий токен (`403 ui-token`) — це один тост
   «Оновити сторінку» (`onStale`), а не повтор запиту. */
const AGM_STALE_TOAST_MS = 20000;
const agmClient = createAgentClient({
  fetchFn: (u, o) => fetch(u, o),
  EventSourceCtor: EventSource,
  readToken: () => document.querySelector('meta[name="deai-ui"]')?.content || null,
  onStale: () => agmStale(),
});
let agm = null, agmHeadSig = '', agmFrame = 0, agmComposing = false;
const agmParts = new Set();
const agmSegs = [];            // живі сегменти шапки (способи, статуси): знімаються перед кожною перемальовкою карток (`ResizeObserver` на кожну перемальовку не копиться)
const agmDrafts = new Map();    // непослана чернетка композера за ключем контролера `простір|задача`: лише памʼять сторінки, у сховище не пишеться (C-I2)
const agmOpened = new Set();   // чати, які ЦЯ сторінка вже відкривала наново (`chat open`, повтор журналу): один раз на чат, поки сторінку не перезавантажили
```

**Edit 21: `app/app.js`.**

Find (exactly once):

```js
function agentResetState() {
```

Replace with:

```js
function agentResetState() {
  agmDrop();   // «Тут»: контролер, потік і піни пачки — про попередню задачу
```

**Edit 22: `app/app.js`.**

Find (exactly once):

```js
  const k = [editsRaw, flowRaw, flowParsedNow, flowId, mode3(), cmtSnap, tn, panelPages, picked, me, t('agTitle')];
```

Replace with:

```js
  const k = [editsRaw, flowRaw, flowParsedNow, flowId, mode3(), cmtSnap, tn, panelPages, picked, me, t('agTitle'), agm ? agm.batchSig() : ''];
```

**Edit 23: `app/app.js`.**

Find (exactly once):

```js
  const ci = commentItems(cmtSnap, { t, lookup: agentLookup, me });
```

Replace with:

```js
  const ci = commentItems(cmtSnap, { t, lookup: agentLookup, me, inBatch: agm ? (id) => agm.inBatch(id) : null });
```

**Edit 24: `app/app.js`.**

Find (exactly once):

```js
function paintAgent(force = false) {
  if (!agentOpen) return;
  agentEl.setAttribute('aria-label', t('agTitle'));
  const model = agentModel();
  if (!force && agentPainted === model) return;
  agentPainted = model;
  renderAgentPanel(agentEl, model, t, agentUi);
  agentSeenOpen();
}
```

Replace with:

```js
function paintAgent(force = false) {
  agmEnsure();   // ДО раннього виходу: після перемикання задачі контролер мусить бути від НОВОЇ, навіть коли панель закрита (лічильники острівця)
  if (agm) agm.setShown(agentOpen);
  if (!agentOpen) return;
  agentEl.setAttribute('aria-label', t('agTitle'));
  const model = agentModel();
  agmHead(model);
  const sig = `${agentUi.lead}|${agentUi.statusHTML}|${agentUi.tab}`;
  if (!force && agentPainted === model && agmHeadSig === sig) return;
  agentPainted = model;
  agmHeadSig = sig;
  const fk = agmFocusKey();
  agmDestroySegs();
  renderAgentPanel(agentCards, model, t, agentUi);
  agmAttachHead();
  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); }
  agmRefocus(fk);
  agentSeenOpen();
}

/* ═══ Режим агента «Тут» (A3) ═══ */
/** «Тут» пропонуємо лише в просторі з текою на звичайній сторінці задачі: не в неявному просторі (шар просторів вимкнено → `spaceNow()` дає `null`; запис без `path`
 *  теж не годиться), не в «Огляді» й не у «Флоу». Публічні превʼю цей `app.js` не вантажать. Поза цими умовами вкладок способу нема, а панель працює як працювала. */
function agmAllowed() {
  const sp = spaceNow();
  return !!currentTaskId && !!sp && !!sp.path && mode3() === 'layout';
}
/** Піни пачки для чипів композера: номер і текст беремо з джерела панелі (`agentSources`). */
function agmPinInfo(ids) {
  const pins = agentSources()[1].items;
  return ids.map((id) => { const p = pins.find((x) => x.id === id); return { id, n: p ? p.n : null, text: p ? p.title : '' }; });
}
/** Контролер поточної задачі й простору. Інша задача чи інший простір — `resetPerTaskState` → `agentResetState` → `agmDrop`. Але `resetPerTaskState` міняє `currentTaskId` ЛИШЕ після своїх
 *  читань (`await loadTune()`), а `agmDrop` стоїть ДО них: перемальовка в цій щілині бачить `agm === null` і СТАРУ задачу, створила б контролер старої задачі — і без ключа тримала б його
 *  вічно (відправка йшла б у попередню задачу). Ключ `простір|задача` розрізняє: контролер, чий ключ уже не збігається, знімається тут. */
function agmEnsure() {
  if (!agmAllowed()) { if (agm) agmDrop(); return null; }
  const key = `${spaceNow().id}|${currentTaskId}`;
  if (isStale(agm, key)) agmDrop();
  if (agm) return agm;
  agm = createAgentMode({ client: agmClient, task: currentTaskId, space: spaceNow().id, key, pinInfo: agmPinInfo, openPins: agmOpenPins, snapMark: () => cmtSnap,
    openedChats: agmOpened, onChange: (parts) => agmSchedule(parts) });
  const draft = agmDrafts.get(key);
  if (draft !== undefined) { agm.setText(draft); agmDrafts.delete(key); }
  agm.init();
  return agm;
}
function agmDrop() {
  if (agm && agm.state.text && !agm.state.sending) agmDrafts.set(agm.key, agm.state.text);   // текст, що саме відправляється, чернеткою не стає: інакше він повернувся б у поле й пішов удруге
  agmComposing = false;
  if (agm) agm.dispose();
  agm = null; agmHeadSig = '';
  agmParts.clear();
  if (agmFrame) { cancelAnimationFrame(agmFrame); agmFrame = 0; }
  agmDestroySegs();
  agentUi.lead = ''; agentUi.statusHTML = ''; agentUi.tab = undefined;
  delete agentEl.dataset.agcTab; delete agentEl.dataset.agcFail;
  agentHost.replaceChildren();
}
/** Токен UI застарів (канвас перезапущено): новий токен дає лише навігація. Один тост із дією «Оновити сторінку»; сам сторінку не перезавантажуємо: у полі композера може бути текст. */
function agmStale() {
  showToast(dsToastHost(), { text: t('agmErrToken'), action: t('agmReload'), closeLabel: t('agShowClose'), onAction: () => location.reload(), ms: AGM_STALE_TOAST_MS });
}
/** «Тут»: картки лежать під вкладками смуги статусів, а фокус з піна й скоуп з бейджа мусять бути видимі, тож смуга перемикається на вкладку картки (відкриті, в роботі, готові; скоуп — відкриті). */
function agmFocusTab(focus, scope) {
  if (!agm) return;
  const tab = typeof focus === 'string' && focus !== '' ? tabOfKey(agentModel(), focus) : scope ? 'open' : null;
  if (tab) agm.act('tab', { value: tab });
}
/** «Тут», вкладка «Чат»: картки лежать під вкладками статусів, тож пошук там нічого не показав би — непорожній запит переносить на першу вкладку зі збігами (`tabForSearch`). Очищення запиту назад не повертає. */
function agmSearchTab(query) {
  if (!agm || agm.way() !== 'inside' || agm.tab() !== 'chat' || String(query ?? '').trim() === '') return;
  agm.act('tab', { value: tabForSearch(agentModel()) });
}
/** Перемальовки зливаються в один кадр: SSE шле десятки подій за секунду. */
function agmSchedule(parts) {
  for (const p of parts) agmParts.add(p);
  if (agmFrame) return;
  agmFrame = requestAnimationFrame(() => {
    agmFrame = 0;
    const ps = new Set(agmParts);
    agmParts.clear();
    agmPaintParts(ps);
  });
}
function agmPaintParts(ps) {
  if (!agm) return;
  if (ps.has('head')) { paintIsland(); agentBadges(); paintAgent(true); }   // пачка змінилась: лічильник «очікує агента» на острівці й бейджі на полотні — теж
  if (!agm) return;
  if (!agm.hostWanted()) { agentHost.replaceChildren(); agmComposing = false; return; }
  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); return; }
  if (ps.has('chat')) agmPaintChat();
  if (ps.has('composer')) agmPaintComposer();
}
/** Шапка: вкладки способу — у шапку панелі (`ui.lead`), смуга статусів — під нею (`ui.statusHTML`), вкладка фільтрує картки (`ui.tab`). */
function agmHead(model) {
  const inside = !!agm && agm.way() === 'inside';
  if (agm) agm.setCounts(tabCounts(model));
  agentUi.lead = agm ? agm.leadHTML() : '';
  agentUi.statusHTML = inside ? agm.statusBarHTML() : '';
  agentUi.tab = inside ? agm.tab() : undefined;
  if (inside) agentEl.dataset.agcTab = agm.tab(); else delete agentEl.dataset.agcTab;
  if (agm && !agm.loaded() && agm.hostWanted()) agentEl.dataset.agcFail = '1'; else delete agentEl.dataset.agcFail;   // перше читання не вдалось: хост з рядком помилки видно навіть у «Зовні»
}
/** Сегменти шапки оживають після кожної перемальовки карток (вони живуть у `.ag-cards`); їхні ручки лежать у `agmSegs` і знімаються перед наступною. */
function agmAttachHead() {
  const ways = agentCards.querySelector('[data-agm="ways"]');
  if (ways && agm) agmSegs.push(attachSegment(ways, { onChange: (value) => agm.act('way', { value }) }));
  const tabs = agentCards.querySelector('[data-agm="tabs"]');
  if (tabs && agm) agmSegs.push(attachSegment(tabs, { onChange: (value) => agm.act('tab', { value }) }));
}
function agmDestroySegs() { while (agmSegs.length) agmSegs.pop().destroy(); }
/** Каркас хоста — один раз, поки він потрібен («Тут» чи рядок помилки першого читання); `true`, якщо щойно створено. */
function agmMountHost() {
  if (!agm || !agm.hostWanted()) return false;
  if (agentHost.firstElementChild) return false;
  agentHost.innerHTML = '<div class="agc-chat" data-agm="chat"></div><div data-agm="composer-slot"></div>';
  return true;
}
/** Чат: прокрутка вниз лише коли читач і так унизу; розгорнуті «Деталі» й розгортання повної команди (за порядковим номером) та недообрані відповіді карток питань (за запитом, ключем і значенням) переживають перемальовку. */
function agmPaintChat() {
  const el = agentHost.querySelector('[data-agm="chat"]');
  if (!el || !agm) return;
  const opened = [...el.querySelectorAll('details')].map((d) => d.open);
  const picked = snapshotAsks(el);
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
  const fk = agmFocusKey();
  el.innerHTML = agm.bodyHTML();
  el.querySelectorAll('details').forEach((d, i) => { if (opened[i]) d.open = true; });
  restoreAsks(el, picked);
  if (near) el.scrollTop = el.scrollHeight;
  agmRefocus(fk);
}
/** Композер: перемальовується лише на події, що міняють кнопки, меню чи пачку, — не на кожен символ. Поки йде набір IME, поле не чіпаємо. */
function agmPaintComposer() {
  const slot = agentHost.querySelector('[data-agm="composer-slot"]');
  if (!slot || !agm) return;
  if (agmComposing || slot.querySelector('.ds-menu:popover-open')) { agmParts.add('composer'); return; }   // IME чи відкрите меню (його вузол знищила б перемальовка, наприклад кінець ходу): відкладаємо, а коли меню закриється, `toggle` нижче її доганяє
  const old = slot.querySelector('.ds-reply__ta');
  const keep = old && document.activeElement === old ? [old.selectionStart, old.selectionEnd] : null;
  const fk = agmFocusKey();
  slot.innerHTML = agm.composerHTML();
  const ta = slot.querySelector('.ds-reply__ta');
  if (ta) {
    growReply(ta);
    if (keep) { ta.focus({ preventScroll: true }); try { ta.setSelectionRange(keep[0], keep[1]); } catch (e) { /* без виділення */ } }
  }
  /* Меню: дію пункту шле `onSelect` самого `attachMenu` — і для миші, і для Enter/Space (клавіатурний шлях `attachMenu` гасить клік). Делегований клік хоста пункти меню ПРОПУСКАЄ (інакше налаштування пішло б двічі). */
  for (const trg of slot.querySelectorAll('[data-agm-menu]')) {
    const menu = slot.querySelector('#' + CSS.escape(trg.getAttribute('popovertarget') || ''));
    if (menu) attachMenu(trg, menu, { onSelect: ({ item }) => { if (item.dataset.agmAct) agmDispatch(item); } });
    trg.addEventListener('click', () => { if (agm) agm.act('menu-open'); });   // перше відкриття меню створює чат задачі, якого ще нема (значення меню — з його рядка)
  }
  agmRefocus(fk);
}
/** Клавіатурний фокус переживає перемальовку (C-I4): перед нею запамʼятовуємо, ЩО саме було у фокусі (сегмент, меню, кнопка картки), після неї — повертаємо його на такий самий новий вузол. Поле композера має власне збереження виділення. */
function agmFocusKey() {
  const a = document.activeElement;
  if (!a || !agentEl.contains(a) || a.matches?.('.ds-reply__ta')) return null;
  const q = (v) => String(v).replace(/["\\]/g, '\\$&');
  const seg = a.closest?.('[data-agm="ways"], [data-agm="tabs"]');
  if (seg && a.dataset.value !== undefined) return `[data-agm="${seg.dataset.agm}"] [data-value="${q(a.dataset.value)}"]`;
  const menu = a.closest?.('.ds-menu');
  const trg = a.closest?.('[data-agm-menu]') || (menu && menu.id ? agentHost.querySelector(`[popovertarget="${q(menu.id)}"]`) : null);
  if (trg?.dataset.agmMenu) return `[data-agm-menu="${q(trg.dataset.agmMenu)}"]`;
  const act = a.closest?.('[data-agm-act]');
  if (!act) return null;
  const req = act.dataset.request ?? act.closest('[data-request]')?.dataset.request;
  return `[data-agm-act="${q(act.dataset.agmAct)}"]${act.dataset.option ? `[data-option="${q(act.dataset.option)}"]` : ''}${req ? `[data-request="${q(req)}"]` : ''}`;
}
function agmRefocus(key) {
  if (!key) return;
  const a = document.activeElement;
  if (a && a !== document.body && a.isConnected && agentEl.contains(a)) return;
  agentEl.querySelector(key)?.focus({ preventScroll: true });
}

/** Id відкритих пінів агента зі знімка коментарів — для контролера (`null`, коли знімок не живий: рамка ще вантажиться чи знімок чужий). Закриті (`done`) не рахуємо. */
function agmOpenPins() {
  if (!cmtSnap || !frameCmtReady || cmtSurface() !== 'frame') return null;
  return commentItems(cmtSnap, { t, lookup: agentLookup, me: myName() }).pin.filter((i) => i.state !== 'done').map((i) => i.id);
}
/** Новий пін агента після перемикання на «Тут» лягає в пачку (кожну зміну знімка розбирає сам контролер: один раз на пін, × не відміняється). Коментатор живе в рамці без
 *  токена UI, тож POST `batch` іде ЗВІДСИ, з оболонки: рамка лише оновлює знімок, а оболонка його вже слухає (`cmtNewsUpdate`). */
function agmReconcile() {
  if (agm) agm.reconcile();
}
/** Чужий агент (вікно дизайнера) працює в цій задачі — композер попереджає: прапорець дає сервер (`external` у пачці), опит іде на тому ж таймері, що й острівець. */
function agmExternalSync() {
  if (agm && agentOpen) agm.poll();
}
window.__dcAgm = () => (agm ? { key: agm.key, task: currentTaskId, way: agm.way() } : null);   // живі тести: контролер якої задачі тримає панель
window.__dcAgmPaint = () => paintAgent();
window.__dcAgmChat = () => agmPaintChat();   // живі тести: перемальовка чату без події (недообрана відповідь мусить пережити її)
```

**Edit 25: `app/app.js`.**

Find (exactly once):

```js
  disposeAgentPanel(agentEl);
  agentEl.hidden = true;
```

Replace with:

```js
  disposeAgentPanel(agentCards);
  agmDestroySegs();
  if (agm) agm.setShown(false);
  agentEl.hidden = true;
```

**Edit 26: `app/app.js`.**

Find (exactly once):

```js
bindAgentPanel(agentEl, { ui: agentUi, onEvent: (ev) => { onAgentEvent(ev); }, rerender: () => paintAgent(true) });
agentEl.setAttribute('aria-label', t('agTitle'));
```

Replace with:

```js
bindAgentPanel(agentCards, { ui: agentUi, onEvent: (ev) => { onAgentEvent(ev); }, rerender: () => paintAgent(true) });
agentEl.setAttribute('aria-label', t('agTitle'));
/* «Тут»: делеговані події хоста (чат і композер). Клік — лише по елементах із `data-agm-act`; відповіді форми питання читає чиста `readAnswers`. */
/** Дія елемента `data-agm-act` хоста: один шлях і для делегованого кліку, і для вибору пункту меню (мишею чи клавіатурою). */
function agmDispatch(el) {
  if (!el || !agm || el.disabled) return;
  const data = { ...el.dataset };
  if (el.dataset.agmAct === 'ask-accept') data.answers = readAnswers(el.closest('.agc-card'));
  if (el.dataset.agmAct === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }   // фіксована команда входу: буфер, а при відмові — людський тост
  if (el.dataset.agmAct === 'chat-delete-ask') {   // видалення розмови необоротне (Claude Code стирає її запис): спершу питаємо
    const ctl = agm, id = ctl.state.chatId;   // підтвердження стосується ЦЬОГО контролера й ЦІЄЇ розмови: інша задача чи чат за час діалогу — не видаляємо
    askYesNo(t('agmDeleteAsk'), { danger: true }).then((ok) => { if (ok && agm === ctl && ctl.state.chatId === id) agm.act('chat-delete'); });
    return;
  }
  agm.act(el.dataset.agmAct, data);
}
agentHost.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-agm-act]');
  if (!el || !agm || !agentHost.contains(el)) return;
  if (el.closest('.ds-menu')) return;   // пункти меню веде `attachMenu` (`onSelect`): клік мишею й Enter/Space йдуть одним шляхом, делегований клік їх не дублює
  agmDispatch(el);
});
/* Поле композера — DS-поле відповіді: `attachReplyField` дає відкриття на фокус, ріст, Enter (без Shift), ⌘/Ctrl+Enter й Esc; чернетка йде в контролер, відправка — його `send`. */
attachReplyField(agentHost, {
  enterSends: true,
  onDraft: (_id, text) => { agm?.setText(text); const b = agentHost.querySelector('[data-agm-act="send"]'); if (b && agm) b.disabled = !agm.canSendNow(); },
  onSend: () => { agm?.act('send'); },
});
/* Enter у ПОРОЖНЬОМУ полі з пачкою пінів: `attachReplyField` без тексту не відправляє, а пачка без тексту відправляється — тож це робить перехоплювач (фаза занурення). */
agentHost.addEventListener('keydown', (e) => {
  if (!agm || !e.target.matches?.('.ds-reply__ta') || e.target.value.trim() !== '') return;
  if (replyKey(e, { enterSends: true }) === 'send') { e.preventDefault(); agm.act('send'); }
}, true);
agentHost.addEventListener('compositionstart', () => { agmComposing = true; });
agentHost.addEventListener('compositionend', () => { agmComposing = false; if (agmParts.size) agmSchedule([]); });
agentHost.addEventListener('toggle', (e) => { if (e.newState === 'closed' && e.target.matches?.('.ds-menu') && agmParts.size) agmSchedule([]); }, true);   // `toggle` не спливає — ловимо в фазі занурення: меню закрилось, відкладена перемальовка композера виконується
```

**Edit 27: `app/app.js`.**

Find (exactly once):

```js
function cmtNewsUpdate() {
```

Replace with:

```js
function cmtNewsUpdate() {
  agmReconcile();   // «Тут»: новий пін агента після перемикання лягає в пачку
```

**Edit 28: `app/app.js`.**

Find (exactly once):

```js
function paintClaude(force = false) {
  paintIslandAgent();
```

Replace with:

```js
function paintClaude(force = false) {
  paintIslandAgent();
  agmExternalSync();
```

**Edit 31: `app/app.js`.** A focus in «Тут» switches the status tab first (I2).

Find (exactly once):

```js
  agentOpen = true;
  agentEl.hidden = false;
```

Replace with:

```js
  agmFocusTab(focus, scope);   // «Тут»: картка фокусу чи скоупу лежить під вкладкою смуги статусів — перемикаємо на неї, щоб її було видно
  agentOpen = true;
  agentEl.hidden = false;
```

**Edit 32: `app/app.js`.** The same for a scope while the panel is already open.

Find (exactly once):

```js
  if (agentOpen) { agentUi.scope = scope; paintAgent(true); agentBadges(true); } else openAgent({ scope });
```

Replace with:

```js
  if (agentOpen) { agentUi.scope = scope; agmFocusTab(undefined, scope); paintAgent(true); agentBadges(true); } else openAgent({ scope });
```

**Edit 32a: `app/app.js`.** The shell, not the controller, moves the status tab when a search is typed under «Чат» (J3): the panel itself has already set `ui` and repainted. `agmSearchTab` is the function added with Edit 24.

Find (exactly once):

```js
  if (ev?.type === 'fe-search' || ev?.type === 'fe-unscope') return null;   // `ui` і перемальовку вже зробила сама панель
```

Replace with:

```js
  if (ev?.type === 'fe-search') { agmSearchTab(ev.query); return null; }   // `ui` і перемальовку вже зробила сама панель
  if (ev?.type === 'fe-unscope') return null;
```

**Edit 32b: `app/app.js`.** A draft of a task that is deleted must not come back when the task is restored from the trash (C-I2; the state reset above may just have saved it).

Find (exactly once):

```js
    else { await showNoTask(); noTask = true; }
  }
```

Replace with:

```js
    else { await showNoTask(); noTask = true; }
  }
  if (spaceId) agmDrafts.delete(`${spaceId}|${id}`);   // чернетка видаленої задачі не оживає, коли її повертають з кошика (після скидання стану: `agmDrop` міг її щойно зберегти)
```

- [ ] **Step 1a: The test of `agmDrop` without a browser** (the flag of a composition in progress is cleared by `agmDrop` and, when the host is not wanted, by `agmPaintParts`; the live test 21 sees only the second one and only if it comes in time, so the first guard is proven here, by a test that does not depend on time: `agmDrop` is cut out of `app.js` by its markers and run on stubs, as in `tests/agent-behaviour-glue.test.mjs`)

Create `tests/agent-mode-drop.test.mjs`:

```js
// `agmDrop` (A3, `app/app.js`): що робить скидання контролера режиму агента, доведено БЕЗ браузера й без часу. Функція вирізається з `app.js` за маркерами й виконується на заглушках
// (як `agent-behaviour-glue.test.mjs`); маркер не знайдено — тест ПАДАЄ. Прапорець складання тексту (IME) скидає і `agmDrop`, і `agmPaintParts` (коли хоста не треба): живий тест 21 бачить лише
// другий, і то якщо той устигне, тож перший доводиться тут.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const SRC = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const i = SRC.indexOf("function agmDrop() {");
assert.ok(i >= 0, "у app.js нема `function agmDrop() {`");
const j = SRC.indexOf("\n}\n", i);
assert.ok(j > i, "у app.js нема кінця `agmDrop`");
const BODY = SRC.slice(i, j + 3);
const make = new Function("deps", `const { agmDrafts, agmParts, agmDestroySegs, agentUi, agentEl, agentHost, cancelAnimationFrame, init } = deps;
let agm = init.agm, agmHeadSig = 'sig', agmFrame = init.frame, agmComposing = init.composing;
${BODY}
return { drop: agmDrop, get: () => ({ agm, agmHeadSig, agmFrame, agmComposing }) };`);

function setup({ composing = true, text = "half-typed", sending = false, withAgm = true, frame = 7 } = {}) {
  const st = { disposed: 0, cleared: 0, cancelled: [], segs: 0 };
  const agm = withAgm ? { key: "k1", state: { text, sending }, dispose: () => { st.disposed += 1; } } : null;
  const deps = {
    agmDrafts: new Map(), agmParts: new Set(["composer", "head"]), agmDestroySegs: () => { st.segs += 1; },
    agentUi: { lead: "x", statusHTML: "y", tab: "chat" }, agentEl: { dataset: { agcTab: "chat", agcFail: "1" } },
    agentHost: { replaceChildren: () => { st.cleared += 1; } }, cancelAnimationFrame: (f) => st.cancelled.push(f),
    init: { agm, frame, composing },
  };
  return { ...make(deps), deps, st };
}

test("скидання посеред складання тексту: прапорець знято, контролер знищено ОДИН раз, частини й кадр очищено, хост спорожнено", () => {
  const e = setup();
  e.drop();
  const s = e.get();
  assert.deepEqual([s.agmComposing, s.agm, s.agmHeadSig, s.agmFrame], [false, null, "", 0]);
  assert.deepEqual([e.st.disposed, e.st.cleared, e.st.segs, e.st.cancelled], [1, 1, 1, [7]]);
  assert.equal(e.deps.agmParts.size, 0);
  assert.deepEqual([e.deps.agentUi.lead, e.deps.agentUi.statusHTML, e.deps.agentUi.tab], ["", "", undefined]);
  assert.deepEqual(e.deps.agentEl.dataset, {});
});

test("чернетка зберігається, а текст, що саме відправляється, чернеткою не стає", () => {
  const kept = setup();
  kept.drop();
  assert.equal(kept.deps.agmDrafts.get("k1"), "half-typed");
  const sent = setup({ sending: true });
  sent.drop();
  assert.equal(sent.deps.agmDrafts.size, 0);
  const empty = setup({ text: "" });
  empty.drop();
  assert.equal(empty.deps.agmDrafts.size, 0);
});

test("без контролера скидання теж знімає прапорець і не падає; кадру нема — нічого не скасовується", () => {
  const e = setup({ withAgm: false, frame: 0 });
  assert.doesNotThrow(() => e.drop());
  assert.equal(e.get().agmComposing, false);
  assert.deepEqual([e.st.disposed, e.st.cancelled], [0, []]);
});
```

- [ ] **Step 2: Syntax check and the whole unit suite**

Run: `node --check app/app.js && node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: no syntax error; `# fail 0`.

The live proof of this task is Task 11 (panel, gating, lifecycle, menus, token, batch).

- [ ] **Step: Commit**

```bash
git add -- app/app.js tests/agent-mode-drop.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): wire the «Тут» panel into the shell" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/agent-mode-drop.test.mjs
```

## Task 11: Live suite for the panel

**Why.** The fake `claude` of A1 (`tests/fixtures/claude/`, stream-json) drives the real shell through the seam `DEAI_AGENT_CLAUDE_CMD` (an argv list as JSON, honoured only when `isolation.isolated()` holds); the runtime states come from `DEAI_AGENT_RUNTIME_FAKE` (`ready`, `no-claude`, `not-logged-in`, `error`). No fake ACP agent and no adapter variable exist any more. Every test boots its own isolated machine (`boot` in `_agent-kit.mjs`: `startServer(…, { spaces })`, temporary `HOME` and `DEAI_HOME`, a guard that fails if the real `~/.deai` changed) and waits for the composer (not for an enabled tab: «Тут» is never disabled, carry-over 1) before typing (F24).
1. A turn: the field has no placeholder, send is disabled without text, «Працює…» then the scenario's answer, tool rows folded into «Деталі».
2. Permissions: a loop over every card of the scenario — only the offered buttons, each closed, the turn ends.
3. Question: card, choose, «Відповісти», card closed.
4. Ways and tabs: «Зовні» hides the chat, «Відкриті» shows today's cards, «Чат» returns; no ways in Overview.
5. Stale token (B1): `page.route` answers EVERY `send` with `403 ui-token`; exactly one request leaves, one DS toast with the action «Оновити сторінку» appears, the page does not reload by itself and the field keeps its text; after `unroute` and a click on the action the page reloads and a send works.
6. Isolation: after the server stops no child of the fake agent remains (by parent pid).
7. Mode menu: one item click posts exactly ONE `config` request (a doubled `onSelect` would post two), the labels are ours, no `bypass`.
8. Task switch: the previous task's chat is gone and a send goes to the NEW task's route.
9. (counter wait tightened to 3 s so a pin that wrongly counted as waiting is caught) A pin left in «Тут» joins the batch from the shell; the chip has ×; × keeps the pin an open comment and it is not re-added; Enter in the empty field sends the batch; the message shows the pin rows; the unresolved pin comes back with «Повторити»; the island counter does not count batch pins.
10. The environment is not ready (`DEAI_AGENT_RUNTIME_FAKE=not-logged-in`, the A2 seam): «Тут» stays enabled, the runtime card stands in place of chat and composer, the login command is in the card and the copy button puts it on the clipboard, «Перевірити знову» asks the runtime again.
11. A pin selected in the mockup (the comment layer's own `select` message) switches the status segment to «Відкриті» so its card is visible (I2).
12. A failed first read of the chats (route aborted) shows the load-failure card with «Перевірити знову» (I11) instead of an empty chat; after the route is restored the button loads the chat.
Test 9 also pins carry-over 14 (the pin marker IS drawn in the frame: the comment layer lives in a shadow root that a page-side `querySelectorAll` cannot see, so it is no gap). Test 8 also asserts the controller key `space|task` (I1) through the `__dcAgm` hook. Tests 11, 12 and 13 reuse bases already owned by this file (one base per file is enough: tests of one file run one after another), because A3's band `40000`–`40999` holds ten hundred-port lanes and all ten are taken.
13. A reload while a permission card is open (`long_perm`): one card, never two, and it still answers (the stream's ring replays the request, so the `pending` seeding guard is killed by the unit rows `mode-seed-never` and `model-seed-*`, not by this live test).
14. A page opened WITHOUT `quietAgentsOffer` and without a seam, twice: no offer dialog, the shim `claude` that the fixture puts FIRST on the server's `PATH` was never called (`calls.log` absent or empty), no `.claude` and no `.claude.json` in the run's `HOME`, `GET /api/agent/runtime` answers `no-claude`, and `command -v claude` with the child's `PATH` finds the shim. This is proven without ever running the real `claude`: with the guard removed, A1 `Runtime._find_claude_now` (it looks in `PATH` first and returns that hit) finds the shim, and the shim writes `calls.log`.
15. An explicit `DEAI_AGENT_RUNTIME_FAKE: ""` is honoured as given (the explicit `env` is spread AFTER the default, so a truthiness check instead of `!== undefined` is behaviourally identical and has no row; the test pins the observable promise) (the default does not silently come back; the runtime then reaches the shim, never the real `claude`), and a server started without any isolation option gets a throwaway `DEAI_HOME`, never the real `~/.deai`.
16. `agent-shell.test.mjs`: the token survives the service worker (Task 1), and a page-script `fetch('/app/')` still gets no token.

The implementation reviews of Task 10 (Phase C, C-I1 to C-M5 and the gap tests), of Tasks 10 and 11 together (H1–H4) and the final review against spec A7 (J1–J3) added tests 17 to 37 to the same file (each one was red against the code without its fix; the `guardRealDeai()` test stays LAST):
17. Delete confirmation (C-I1): the task is switched while the dialog is open, the answer is «так»: no `chat delete` request, both chats still exist.
18. The unsent draft survives a round trip through Overview and a task switch and back, in page memory only (C-I2).
19. Keyboard focus on the status segment survives the repaint of the head (C-I4; the wait is for the old node to be detached, not a sleep).
20. Focus on a menu button survives the composer repaint at the end of a turn, and a keyboard choice leaves it on the button (C-I4).
21. A composition (IME) that never ended because the field was removed does not block the composer after Overview (C-M2).
22. Reopening the panel shows the chat scrolled to the end (C-M5). It is green without a code change; a mutant would need a code path that does not exist, so the scroll in Safari/WebKit is a HAND check.
23. A stale token on the FIRST read of the chats: the «оновіть сторінку» line is visible even in «Зовні», there is no «Перевірити знову» and no further `/api/agent/` request (C-M3b).
24. Shift+Enter inserts a newline and sends nothing. 25. Two quick Enters give exactly ONE `send` request. 26. In «Зовні» no stream opens and the batch is not polled after the first read (the test pokes the badge channel to trigger a poll). 27. In Overview there is no `/api/agent/` request. 28. In the implicit space (no spaces layer) there is none either; this test starts its server with its own throwaway `HOME` (H1: `DEAI_HOME: ""` otherwise falls back to the real `~/.deai`). 29. Agent text that contains markup stays text: a `data-agm-act` button in it is not drawn, and a click on it does nothing.
30. The same stuck composition after «Зовні» (the host was replaced, the field removed).
31. A mode choice by keyboard (ArrowDown, Enter) posts exactly ONE `config` request (a11y); the mouse is test 7. It is deterministic: it waits for the focus to be on a menu item and for two animation frames. The two flakes of this test were the test's own race (`menu.waitFor(visible)` returns before the asynchronous `toggle` handler of `attachMenu` has focused the first item, and an ArrowDown inside that window reopens the menu from the trigger), not a defect of the shell: the first hypothesis, a composer repaint under the open menu, was refuted by a probe, and the real defect it pointed at is test 35.
32. A text that is being sent never becomes a draft (H2): switch to Overview and back in the middle of a gated send, the field is empty, the fake has exactly one `user` row. 33. The draft of a deleted task does not come alive when the task is restored from the trash (H2).
34. The delete confirmation is bound to its CHAT too (C-I1, second half): while the dialog is open the conversation is replaced on the server and the controller follows it; the answer deletes nothing.
35. A mode menu opened by keyboard while the agent works survives the END of the turn (J1; a custom two-turn scenario, so the repaint comes from the natural trigger, the batch re-read, and not from a forced one): the same menu, the focus on «План», Esc lets the deferred repaint through with no request, Enter in the second turn gives exactly one `config` request.
36. The status segment fits the panel (J2): all three badges non-zero, the segment's box inside the panel's content box, no label clipped (`scrollWidth <= clientWidth`), at the real panel width.
37. Search typed under «Чат» lands on the first status tab with matches (open, in work, done), «Відкриті» when nothing matches (J3).

**Files:** Create `tests/live/_agent-kit.mjs`, `tests/live/agent-mode.test.mjs`, `tests/live/agent-shell.test.mjs`; Modify `tests/live/fixture.mjs` (carry-over 15, Step 0).

**Dedicated reviewer:** no.

- [ ] **Step 0: Keep the existing live suite green (carry-over 15; do this FIRST)**

**Found.** With A1+A2+A3 applied, `tests/live/agent-interaction.test.mjs` failed 8 of its 11 tests, the 20 tests of `canvas.test.mjs` after its first one, and the tests of `autoshoot`, `bar-centre`, `aim-polish`, `agent-task-edit` and `agent-connect` failed too, all with «`<div class="cv-ask-scrim">` intercepts pointer events» or a missing element behind it. The dialog is the 0.42 offer «Підключити агента до простору «…»?» (`.cv-ask-scrim .ao`, the row `data-state="missing"`, the buttons «Підключити» and «Не зараз»). Bisected on 11.12: it is NOT Task 1 (the token) but the A3 page itself. Since A3 the controller reads `GET /api/agent/runtime` on every page load; without a seam the A1 runtime then RUNS the real `claude` (`--version`, the login check), and that program writes `~/.claude` and `~/.claude.json` into the run's `HOME`. The next read of `GET /api/agents-md` sees `~/.claude`, marks Claude Code as `detected`, and the shell opens the offer once per space and version (`dc-agents-offer:<space>`) over the second page of every test. (The probe also breaks the hermetic rule: a fixture started WITHOUT the `spaces` option keeps the developer's own `HOME`, so a real `claude` would touch the developer's real `~/.claude`.) The offer itself is a real feature with its own tests (`agents-offer.test.mjs`); the fault is the shared fixture, which lets a real `claude` run. Fix it in that ONE place, so EVERY live test (existing and new) starts a server that never runs `claude`:

**Edit 33: `tests/live/fixture.mjs`** (the imports and the shared throwaway home).

Find (exactly once):

```js
import { tmpdir } from "node:os";
```

Replace with:

```js
import { homedir, tmpdir } from "node:os";
```

**Edit 34: `tests/live/fixture.mjs`**.

Find (exactly once):

```js
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
```

Replace with:

```js
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let sharedHome = null;
/** Одна тимчасова домівка `.deai` на процес тестів — для серверів без ізоляції, коли прогон не дав власної (див. `legacyHome`). */
const throwawayHome = () => (sharedHome ??= realpathSync(mkdtempSync(path.join(tmpdir(), "dc-live-deai-"))));
```

**Edit 35: `tests/live/fixture.mjs`** (a shim and a throwaway bin dir for EVERY server).

Find (exactly once):

```js
  const cfgDir = mkdtempSync(path.join(tmpdir(), "dc-live-cfg-"));
```

Replace with:

```js
  const cfgDir = mkdtempSync(path.join(tmpdir(), "dc-live-cfg-"));
  /* ⛔ Справжній `claude` для живого тесту недосяжний. A1 `Runtime._find_claude_now` (app/agent_runtime.py) спершу дивиться в `PATH` (`shutil.which`, абсолютний виконуваний
     збіг) і повертає його, не доходячи до `~/.local/bin`, Homebrew чи оболонки входу. Тому тека з заглушкою `claude`, поставлена НА ПОЧАТОК `PATH` дочірнього сервера,
     перекриває справжній `claude`, навіть якщо знято всі інші запобіжники: заглушка дописує свої аргументи в `calls.log` і виходить із кодом 1. Тест читає `calls.log`. */
  const claudeBin = path.join(cfgDir, "bin");
  mkdirSync(claudeBin);
  writeFileSync(path.join(claudeBin, "claude"), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${claudeBin}/calls.log"\nexit 1\n`);
  chmodSync(path.join(claudeBin, "claude"), 0o755);
  const childPath = `${claudeBin}${path.delimiter}${(env.PATH ?? process.env.PATH) || ""}`;
  /* Сервер без ізоляції (без `spaces`/`liga`/`supabase`/`machine`) раніше успадковував `DEAI_HOME` прогону, а без нього — справжній `~/.deai`. Тепер: явний `env.DEAI_HOME`; інакше `DEAI_HOME` прогону, ЯКЩО він не справжній
     `~/.deai` (рекомендований запуск — з тимчасовим); інакше ОДНА тимчасова домівка на процес тестів (спільна між серверами файла: старі тести покладаються на збережений між серверами стан, свіжа домівка на кожен сервер
     повертала б їм вітальні діалоги). `HOME` не чіпаємо (git і старі тести). */
  const legacyHome = env.DEAI_HOME ?? (process.env.DEAI_HOME && path.resolve(process.env.DEAI_HOME) !== path.resolve(homedir(), ".deai") ? process.env.DEAI_HOME : throwawayHome());
```

**Edit 36: `tests/live/fixture.mjs`** (the seam default).

Find (exactly once):

```js
      DEAI_NO_UPDATE_CHECK: "1", DEAI_FEEDBACK_URL: "", DEAI_FEEDBACK_KEY: "",
```

Replace with:

```js
      DEAI_NO_UPDATE_CHECK: "1", DEAI_FEEDBACK_URL: "", DEAI_FEEDBACK_KEY: "",
      /* ⛔ Справжнього `claude` у живих тестах нема: з A3 кожне завантаження сторінки читає `GET /api/agent/runtime`, а справжній рантайм запускає `claude` (він пише `~/.claude`
         і `~/.claude.json` у домівку прогону → у просторі зʼявляється «знайдений» Claude Code і діалог «Підключити агента» накриває кожен тест, що його не гасить). Тест, якому потрібен інший стан,
         шле власний шов у `env` — навіть порожній рядок: перевірка `!== undefined`, а не «правдивість». */
      ...(env.DEAI_AGENT_CLAUDE_CMD !== undefined || env.DEAI_AGENT_RUNTIME_FAKE !== undefined ? {} : { DEAI_AGENT_RUNTIME_FAKE: "no-claude" }),
```

**Edit 37: `tests/live/fixture.mjs`** (the legacy home and the PATH).

Find (exactly once):

```js
      } : {}),
      ...env,
    },
    stdio: "ignore",
```

Replace with:

```js
      } : { DEAI_HOME: legacyHome }),
      ...env,
      PATH: childPath,                                  // заглушка `claude` — ПЕРША в `PATH` (після `...env`: його власний `PATH` уже врахований у `childPath`)
    },
    stdio: "ignore",
```

**Edit 38: `tests/live/fixture.mjs`** (what the caller can read back).

Find (exactly once):

```js
      if (res.ok) return { child, url, tasksFile, ...(iso ? { home: iso.home, deaiHome: iso.deaiHome, spaces: iso.spaces, legacyFile: tasksFile } : {}) };
```

Replace with:

```js
      if (res.ok) return { child, url, tasksFile, claudeBin, childPath, ...(iso ? { home: iso.home, deaiHome: iso.deaiHome, spaces: iso.spaces, legacyFile: tasksFile } : { deaiHome: legacyHome }) };
```

(`isolation.isolated()` holds in every fixture server because `DC_TASKS_FILE` is always set, so the seam is honoured; a test that sets `DEAI_AGENT_CLAUDE_CMD` gets the runtime of the fake `claude`, a test that sets `DEAI_AGENT_RUNTIME_FAKE` gets that state. The shim is the second line of defence: it is what makes the guard provable without ever running the real `claude`.)

Run `node --test --import ./tests/live/_env.mjs tests/live/agent-interaction.test.mjs tests/live/canvas.test.mjs tests/live/autoshoot.test.mjs tests/live/bar-centre.test.mjs tests/live/aim-polish.test.mjs tests/live/agent-task-edit.test.mjs tests/live/agent-connect.test.mjs`: `# fail 0`. Then run the WHOLE existing live suite once (`node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/*.test.mjs`, one browser at a time); a failure with another cause is reported, not hidden. Test 14 of `agent-mode.test.mjs` pins this fixture default. `quietAgentsOffer` stays as it is in the files that already use it (they test the offer's neighbours) and in A3's own `boot`.

- [ ] **Step 1: Write the kit and the tests**


Create `tests/live/_agent-kit.mjs`:

```js
/**
 * Спільне для живих тестів панелі «Агент»: ізольований канвас із ПІДРОБНИМ `claude` з A1 (`startServer(…, { spaces })`: тимчасові `HOME` і `DEAI_HOME`;
 * шов `DEAI_AGENT_CLAUDE_CMD` діє лише в ізольованому прогоні, а під ногами без `spaces` був би справжній `~/.deai`), відкриття «Тут», поле й кнопка відправки,
 * пін агента й читання пачки. Номерів портів тут нема: бази стоять у самих файлах (`live-ports.test.mjs` бачить їх лише там).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VIEW, stop, waitBarReady, quietAgentsOffer } from "./_spaces-kit.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
/**
 * Значення `DEAI_AGENT_CLAUDE_CMD` для сценарію підробного `claude` (назви — `SCENARIOS` у `tests/fixtures/claude/scenarios.py`): сценарій і журнал лежать у новій тимчасовій теці,
 * початок команди дає `seam_argv` (бігун дописує прапори `claude` після `--`). Нічого, крім Python з фікстур, не запускається.
 */
export function FAKE(scenario) {
  const dir = mkdtempSync(path.join(tmpdir(), "deai-a3-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], sys.argv[3]), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, scenario], { encoding: "utf8" }).trim();
}
export const MOCKUP = (p) => `<!doctype html><html><body><h1>${p}</h1></body></html>`;
export const COUNTER = ".ds-island__counter";
export const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
export const P = "#agent-panel";

/** `scenario` — назва сценарію підробного `claude` (`SCENARIOS`); `null` — без шва команди (стан рантайму тоді задає `env.DEAI_AGENT_RUNTIME_FAKE`). `env` дописується до оточення сервера. */
export async function boot(browser, t, portBase, scenario, taskIds = ["t1"], env = {}, { quiet = true } = {}) {
  const tasks = Object.fromEntries(taskIds.map((id) => [id, { dir: taskFixture({ html: MOCKUP }).dir, title: `Задача ${id}` }]));
  const server = await startServer(null, {
    portBase, env: { ...(scenario ? { DEAI_AGENT_CLAUDE_CMD: FAKE(scenario) } : {}), ...env },
    spaces: [{ name: "Studio", id: "studio", color: "space-2", tasks }],
  });
  t.after(() => stop(server.child));
  assert.ok(path.resolve(server.deaiHome).startsWith(path.resolve(tmpdir())) || path.resolve(server.deaiHome).startsWith("/private" + path.resolve(tmpdir())), "DEAI_HOME ізольований у тимчасовій теці");
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  if (quiet) await quietAgentsOffer(context);       // `quiet: false` — як відкривають сторінку старі тести (тест 14)
  const page = await context.newPage();
  page.__errors = [];
  page.__warns = [];                               // `console.warn` сторінки: шов `DEAI_AGENT_CLAUDE_CMD` пише одне попередження, а на картці тексту не має
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  page.on("console", (m) => { if (m.type() === "warning") page.__warns.push(m.text()); });
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  return { server, page, context, dirs: Object.fromEntries(Object.entries(tasks).map(([id, x]) => [id, x.dir])) };
}

/** Відкрити панель «Агент», обрати «Тут» і чекати поля відправки. Вкладка «Тут» не вимикається ніколи: коли середовище не готове, замість чату стоїть картка рантайму (тоді поля нема, а чекати його не треба — `openInsideRaw`). */
export async function openInsideRaw(page) {
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).click();
}
export async function openInside(page) {
  await openInsideRaw(page);
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
}
export const field = (page) => page.locator(`${P} [data-agm="composer"] .ds-reply__ta`);
export const send = (page) => page.locator(`${P} [data-agm-act="send"]`);

/** Перейти на задачу через «Задачі» (вкладка нової задачі стає активною), дочекатися панелі «Агент» цієї задачі; перемикання закриває панель, тож її відкриваємо знову. */
export async function goTask(page, id) {
  await page.click('#tabs [data-act="home"]');
  await page.click(`#tasks-home .th-card[data-id="${id}"]`);
  await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-selected='true'], #tabs [data-act='tab'][data-val='${v}'].on, #tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id, { timeout: 15000 }).catch(() => {});
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
}

/** Пін агента з прицілу `G`: клік по рамці, текст, Enter. Рамка коментатора токена UI не має: у пачку пін кладе оболонка (`reconcile`). */
export async function addPin(page, text, y) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  const b = await page.locator("#frame").boundingBox();
  await page.mouse.move(b.x + 120, b.y + y); await page.mouse.down(); await page.mouse.up();
  const ta = page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose textarea");
  await ta.fill(text);
  await ta.press("Enter");
}
/** Коментатор спершу вантажить знімок, а пін у файл задачі пише ПІСЛЯ нього: чип у пачці з'являється раніше, ніж пін лежить на диску. Відправляти варто, коли він уже там. */
export async function persisted(page, text, timeout = 20000) {
  const until = Date.now() + timeout;
  for (;;) {                                       // опит у Node: `waitForFunction` з async-предикатом не чекає проміса й повертається одразу
    const found = await page.evaluate(async (w) => {
      const r = await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
      const j = await r.json();
      return (Array.isArray(j) ? j : j.comments ?? []).some((c) => String(c.text).includes(w));
    }, text);
    if (found) return;
    if (Date.now() > until) throw new Error(`пін «${text}» не ліг у файл задачі за ${timeout} мс`);
    await new Promise((r) => setTimeout(r, 150));
  }
}
export const batchOf = async (page, task = "t1") => (await page.evaluate(async (t) => {
  const r = await fetch(`/t/${t}/api/agent/batch`, { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } });
  return r.json();
}, task)).pending;
```

Create `tests/live/agent-mode.test.mjs`:

```js
/**
 * Режим агента «Тут» (A3, панель) проти ПІДРОБНОГО `claude` з A1 (stream-json): жодного справжнього `claude` чи мережі. Кожен тест піднімає ізольовану
 * машину (`startServer(…, { spaces })`: тимчасові `HOME` і `DEAI_HOME`, інакше шов `DEAI_AGENT_CLAUDE_CMD` ігнорується й під ногами був би справжній
 * `~/.deai`) і відкриває `/app/` звичайного простору з однією задачею.
 *   1 хід: поле без плейсхолдера, «Відправити» вимкнено без тексту → текст → «Працює…» → відповідь сценарію, службові рядки в «Деталях»
 *   2 дозвіл: ЦИКЛ по всіх картках сценарію `perm_two_writes` (їх кілька підряд): лише запропоновані кнопки, кожну закрито, хід завершено
 *   3 питання: картка → вибір варіанта (переживає перемальовку чату) → «Відповісти» → картка закрита
 *   4 спосіб і вкладки: «Зовні» ховає чат, вкладка «Відкриті» показує картки правок, «Чат» повертає; «Огляд» не має способів зовсім
 *   5 токен: КОЖНА відправка отримує `403 ui-token` (page.route) → рівно один запит, один тост «Оновити сторінку», сторінка сама не перезавантажена; після кліку по дії відправка працює
 *   7 меню налаштувань: пункт «План» шле ОДИН запит `config` (меню без `onSelect`), меню закривається, режим називають наші підписи, а не імена адаптера
 *   8 перемикання задачі: контролер (ключ `простір|задача`) і чат — НОВОЇ задачі (чат попередньої не лишається, відправка йде маршрутом нової)
 *   6 ізоляція: `DEAI_HOME` лежить під тимчасовою теку, жодного нащадка підробного агента після зупинки сервера
 *  10 середовище не готове: «Тут» не вимкнено, картка рантайму замість чату, команда входу копіюється
 *  11 вибір піна в макеті вмикає вкладку статусу; 12 збій читання чатів — картка з «Перевірити знову»
 *  14 фікстура герметична: заглушка `claude` на початку `PATH` не викликана, діалог «Підключити агента» не накриває сторінку (carry-over 15, F-6); 15 явний порожній шов і тимчасова домівка `.deai` (F-5)
 *  13 перезавантаження з відкритим запитом: картка лишається одна й відповідь доходить (охоронець засіву `pending` — одиничні тести: потік сам повторює запит із кільця, тож живий тест його не вбиває)
 *   9 пачка: пін, залишений у «Тут», лягає в пачку з ОБОЛОНКИ (рамка коментатора токена не має), чип із ×; × лишає пін відкритим коментарем і вдруге його не додає; пін у пачці не «чекає агента» на острівці
 * Кожен тест чекає поля відправки (вкладка «Тут» не вимикається ніколи). Файл закінчується `guardRealDeai()`: це ОСТАННІЙ тест модуля (carry-over 18).
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import os, { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { VIEW, guardRealDeai, quietAgentsOffer, stop, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, MODE, MOCKUP, P, ROOT, addPin, batchOf, boot as bootKit, field, goTask, openInside, openInsideRaw, persisted, send } from "./_agent-kit.mjs";

const TURN_PORT_BASE = 40000;
const PERM_PORT_BASE = 40100;
const ASK_PORT_BASE = 40200;
const WAY_PORT_BASE = 40300;
const TOKEN_PORT_BASE = 40400;
const ISO_PORT_BASE = 40500;
const MENU_PORT_BASE = 40600;
const SWITCH_PORT_BASE = 40700;
const CHIPS_PORT_BASE = 40800;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });
const boot = (...a) => bootKit(browser, ...a);

test("1: хід — поле без плейсхолдера, «Відправити» вмикається текстом, відповідь сценарію в чаті, службові рядки згорнуті", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  assert.equal(await field(page).getAttribute("placeholder"), null, "підказок у полі нема: лише aria-label");
  assert.ok(await field(page).getAttribute("aria-label"));
  assert.equal(await send(page).isDisabled(), true, "без тексту й пачки відправка вимкнена");
  // Меню налаштувань видно ДО першого ходу й до створення чату (F-2); перше відкриття меню створює чат рівно один раз, ходу при цьому нема
  const chatsOf = () => page.evaluate(async () => {
    const r = await fetch("/t/t1/api/agent/chats", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
    return (await r.json()).chats.length;
  });
  assert.equal(await page.locator(`${P} [data-agm-menu="model"]`).isVisible(), true, "меню моделі видно до першого ходу");
  assert.equal(await page.locator(`${P} [data-agm-menu="mode"]`).isVisible(), true, "меню режиму видно до першого ходу");
  assert.equal(await chatsOf(), 0, "відкриття панелі чату не створює");
  await page.locator(`${P} [data-agm-menu="model"]`).click();
  const until = Date.now() + 8000;
  while (Date.now() < until && (await chatsOf()) !== 1) await page.waitForTimeout(100);
  assert.equal(await chatsOf(), 1, "перше відкриття меню створило чат");
  await page.keyboard.press("Escape");
  await field(page).fill("do it");
  assert.equal(await send(page).isDisabled(), false);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  assert.ok((await page.textContent(`${P} .agc-msg--agent`)).trim().length > 0);
  await page.waitForSelector(`${P} .agc-user`);
  assert.equal(await field(page).inputValue(), "", "текст очищено після відправки");
  assert.equal(page.__warns.filter((w) => /seam/.test(w)).length, 1, "шов тест-режиму: одне попередження в консолі на завантаження сторінки");
  assert.equal(await page.locator(`${P} .agc-rt`).count(), 0, "готове середовище картки не показує (шов тексту не має)");
  assert.deepEqual(page.__errors, []);
});

test("2: дозволи — цикл по всіх картках сценарію: лише запропоновані кнопки, кожну закрито, хід завершується", async (t) => {
  const { page } = await boot(t, PERM_PORT_BASE, "perm_two_writes");
  await openInside(page);
  await field(page).fill("run it");
  await send(page).click();
  const open = `${P} .agc-card--perm:not(:has(.agc-card__done))`;
  let answered = 0;
  for (let i = 0; i < 8; i++) {
    const card = page.locator(open).first();
    try { await card.waitFor({ timeout: i === 0 ? 20000 : 6000 }); } catch { break; }
    const kinds = await card.locator("[data-agm-act='perm']").evaluateAll((els) => els.map((e) => e.dataset.option));
    assert.ok(kinds.length > 0 && kinds.every((o) => ["allow_once", "allow_always", "reject_once"].includes(o)), kinds.join());
    const request = await card.getAttribute("data-request");           // `card` — вибірка «ще не закрита»: після кліку вона вже інша, тож далі тримаємось id запиту
    await card.locator(`[data-option="${kinds.includes("reject_once") && i % 2 ? "reject_once" : "allow_once"}"]`).click();
    await page.locator(`${P} .agc-card--perm[data-request="${request}"] .agc-card__done`).waitFor({ timeout: 10000 });
    answered += 1;
  }
  assert.ok(answered >= 2, `картки пройдено: ${answered}`);
  assert.equal(await page.locator(open).count(), 0, "незакритих карток не лишилось");
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("3: питання — картка з двома питаннями (одне з вибором, одне з кількома), «Відповісти» не йде, поки не відповіли на обидва; тоді картка закрита", async (t) => {
  const { page } = await boot(t, ASK_PORT_BASE, "ask");
  await openInside(page);
  await field(page).fill("ask me");
  await send(page).click();
  const card = page.locator(`${P} .agc-card--ask`).first();
  await card.waitFor({ timeout: 20000 });
  await card.locator('input[type="radio"]').first().check();
  await page.evaluate(() => window.__dcAgmChat());                 // перемальовка чату (так діє будь-яка подія потоку): недообраний варіант її переживає
  assert.equal(await card.locator('input[type="radio"]').first().isChecked(), true, "вибір радіо не зник після перемальовки чату");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/answer$/.test(new URL(r.url()).pathname)) posts.push(JSON.parse(r.postData())); });
  await card.locator('[data-agm-act="ask-accept"]').click();       // друге питання без відповіді: сервер відхилив би, тож запит не йде, лишається один рядок
  await page.waitForTimeout(600);
  assert.equal(posts.length, 0, "не на всі питання відповіли: запиту нема");
  assert.match(await page.locator(`${P} .agc-turn--err`).textContent(), /Дайте відповідь на кожне питання/);
  await card.locator('input[type="checkbox"]').first().check();
  await card.locator('[data-agm-act="ask-accept"]').click();
  await page.waitForFunction(() => true);
  await card.locator(".agc-card__done").waitFor({ timeout: 10000 });
  assert.equal(posts.length, 1);
  assert.deepEqual(Object.keys(posts[0].answers), ["question_0", "question_1"], "ключі як в A1 `build_answers`");
  assert.equal(posts[0].answers.question_0, "accent", "значення — підпис варіанта");
  assert.deepEqual(posts[0].answers.question_1, ["header"]);
  assert.deepEqual(page.__errors, []);
});

test("4: «Зовні» ховає чат, вкладка «Відкриті» показує картки, «Чат» повертає; в «Огляді» способів нема", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await openInside(page);
  assert.equal(await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).getAttribute("aria-checked"), "true");
  await page.click(`${P} [data-agm="tabs"] [data-value="open"]`);
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "open");
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).isVisible(), false, "на вкладці «Відкриті» композера не видно");
  assert.equal(await page.locator(`${P} .ag-body`).isVisible(), true);
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await page.waitForSelector(`${P} [data-agm="composer"]`, { state: "visible" });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && !document.querySelector('#agent-panel [data-agm="tabs"]'));
  assert.equal(await page.locator(`${P} .ag-body`).isVisible(), true, "«Зовні» — звичайна панель правок");
  await page.click(`${P} [data-agm="ways"] [data-value="inside"]`);
  await page.waitForSelector(`${P} [data-agm="composer"]`);
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="ways"]'), null, { timeout: 10000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "в «Огляді» агента «Тут» нема");
  assert.deepEqual(page.__errors, []);
});

test("5: застарілий токен — кожна відправка отримує 403 ui-token: один запит, один тост із дією, жодного автоперезавантаження; після «Оновити сторінку» усе працює", async (t) => {
  const { page } = await boot(t, TOKEN_PORT_BASE, "turn_text");
  await openInside(page);
  const sends = [];
  let navs = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
  await page.route("**/api/agent/send", async (route) => {
    sends.push(route.request().headers()["x-deai-ui"]);
    await route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ ok: false, error: "ui-token" }) });
  });
  await field(page).fill("again");
  await field(page).press("Enter");                                 // Enter без Shift відправляє (`replyKey` з `enterSends`)
  const toast = page.locator(".ds-toasts .ds-toast");
  await toast.waitFor({ timeout: 10000 });
  await page.waitForTimeout(1200);                                  // жодного другого запиту й жодного тихого повтору
  assert.equal(sends.length, 1, "рівно один запит: токен застарів, повторювати нічого");
  assert.equal(await toast.count(), 1, "один тост");
  assert.match(await toast.textContent(), /оновіть сторінку/i);
  assert.equal(await toast.locator('[data-ds-toast="action"]').textContent().then((x) => x.trim()), "Оновити сторінку");
  assert.equal(navs, 0, "сторінку само не перезавантажено (у полі може бути текст)");
  assert.equal(await field(page).inputValue(), "again", "текст у полі лишився");
  await page.unroute("**/api/agent/send");
  await page.evaluate(() => { window.__beforeReload = true; });
  await toast.locator('[data-ds-toast="action"]').click();         // «Оновити сторінку» → location.reload(): нова навігація несе свіжий токен
  await page.waitForFunction(() => window.__beforeReload === undefined, null, { timeout: 15000 });   // сторінка справді перезавантажилась (мітка зникла)
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await openInside(page);
  await field(page).fill("after reload");
  await field(page).press("Enter");
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  assert.equal(page.__errors.filter((e) => !/ui-token/.test(e)).length, 0, "інших помилок сторінки нема");
});

test("6: ізоляція — після зупинки сервера нащадків підробного claude немає", async (t) => {
  const { server, page } = await boot(t, ISO_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  const pid = server.child.pid;
  const kids = () => spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n")
    .filter((l) => /fake_claude\.py/.test(l) && new RegExp(`^\\s*\\d+\\s+${pid}\\s`).test(l));
  assert.ok(kids().length >= 1, "поки сервер живий, підробний claude — його дитина");
  /* A2 Task 6: SIGTERM і SIGHUP — нормальний вихід сервера (дітей зупиняє `atexit`); підробний claude, чий батько зник, виходить сам (код 96) — тому чекаємо, а не припускаємо. */
  await stop(server.child);
  let left = kids();
  for (let i = 0; i < 40 && left.length; i++) { await new Promise((r) => setTimeout(r, 250)); left = kids(); }
  assert.deepEqual(left, [], "після зупинки сервера нащадків claude не лишилось");
});

test("7: меню режиму — пункт шле один запит config, меню закривається, підписи режимів наші (без bypass)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi");
  await send(page).click();
  const trigger = page.locator(`${P} [data-agm-menu="mode"]`);
  await trigger.waitFor({ timeout: 20000 });
  // Меню видно від самого початку (F-2), а кінець ходу перемальовує композер і закрив би відкрите меню: чекаємо кінця ходу, потім відкриваємо.
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/config$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  await trigger.click();
  const menu = page.locator(`${P} #agc-menu-mode`);
  await menu.waitFor({ state: "visible" });
  const labels = await menu.locator(".ds-menu__label").allTextContents();
  assert.deepEqual(labels, ["Питати", "Правки", "План", "Авто"], "наші підписи, без bypassPermissions");
  await menu.locator('[data-value="plan"]').click();
  await page.waitForFunction(() => !document.querySelector("#agent-panel #agc-menu-mode:popover-open"), null, { timeout: 5000 });
  await page.waitForTimeout(800);
  assert.equal(posts.length, 1, "рівно один запит config на один клік по пункту");
  assert.deepEqual(JSON.parse(posts[0]), { chat: JSON.parse(posts[0]).chat, configId: "mode", value: "plan" });
  assert.deepEqual(page.__errors, []);
});

test("8: перемикання задачі — чат попередньої зникає, відправка йде маршрутом нової", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("from t1");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 });
  await goTask(page, "t2");
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-user").length === 0, null, { timeout: 10000 });
  assert.deepEqual(await page.evaluate(() => window.__dcAgm()), { key: "studio|t2", task: "t2", way: "inside" }, "контролер під ключем «простір|задача» нової задачі (I1)");
  const urls = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/send$/.test(new URL(r.url()).pathname)) urls.push(new URL(r.url()).pathname); });
  await field(page).fill("from t2");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  assert.deepEqual(urls, ["/t/t2/api/agent/send"], "відправка пішла маршрутом ПОТОЧНОЇ задачі");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 1, "у чаті лише повідомлення нової задачі");
  assert.deepEqual(page.__errors, []);
});

test("9: пін, залишений у «Тут», сам лягає в пачку (чип із ×); × лишає його відкритим коментарем і вдруге не додає; на острівці він не «чекає агента»", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  const chips = page.locator(`${P} [data-agm-act="batch-remove"]`);
  assert.equal(await chips.count(), 0, "пачка порожня, чипів нема");
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  await addPin(page, "Перша правка", Math.round(h1.y - box.y + h1.height / 2));      // клік по заголовку макета: пін має елемент, до якого прив'язується
  await chips.first().waitFor({ timeout: 15000 });
  /* Carry-over 14: маркер піна в рамці є — це НЕ прогалина A3. Шар коментатора живе в shadow-DOM (`[data-comment-layer]`), тому `querySelectorAll` зі сторінки його не бачить, а локатор Playwright бачить.
     Маркера нема лише в піна, поставленого в порожнє місце сторінки (без елемента, до якого прив'язати), — так само й поза режимом «Тут»; решта цього тесту ставить саме такі піни. */
  await page.locator("#frame").contentFrame().locator("[data-comment-layer] .pin:not(.draft)").first().waitFor({ state: "attached", timeout: 10000 });
  await addPin(page, "Друга правка", 160);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 2, null, { timeout: 15000 });
  assert.equal((await batchOf(page)).length, 2, "сервер тримає обидва піни в пачці");
  assert.match((await chips.first().textContent()), /Перша правка/);
  assert.match((await page.locator(`${P} [data-agm-act="send"]`).getAttribute("aria-label")), /2$/, "число пачки всередині кнопки");
  assert.equal((await page.locator(`${P} [data-agm-act="send"] .ds-btn__label`).textContent()).trim(), "2");
  const counter = (want, timeout = 10000) => page.waitForFunction(([sel, w]) => document.querySelector(sel)?.textContent.trim() === w, [`${COUNTER} .ds-badge`, want], { timeout });
  await counter("0", 3000);                                      // піни в пачці не рахуються «очікує агента»
  await chips.first().click();                                   // × на першому чипі
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 1);
  assert.equal((await batchOf(page)).length, 1);
  await page.click(`${P} [data-agm="tabs"] [data-value="open"]`);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel .ag-it[data-src="pin"]').length === 2);
  await counter("1");                                            // знятий з пачки пін знову «чекає агента»
  await page.waitForTimeout(1500);
  assert.equal((await batchOf(page)).length, 1, "× не відміняється наступним знімком коментарів");
  await persisted(page, "Друга правка");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  // the panel repaints right after a tab switch; the focus only counts once it stays on the field
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="chat"]')?.getAttribute("aria-checked") === "true");
  for (let i = 0; i < 20; i++) {
    await field(page).focus();
    await page.waitForTimeout(150);
    if (await page.evaluate(() => document.activeElement?.classList?.contains("ds-reply__ta"))) break;
  }
  await field(page).press("Enter");                              // Enter у ПОРОЖНЬОМУ полі відправляє пачку (перехоплювач, `attachReplyField` без тексту мовчить)
  await page.waitForSelector(`${P} .agc-ubr`, { timeout: 12000 });
  assert.match(await page.locator(`${P} .agc-ubr__t`).first().textContent(), /Друга правка/, "повідомлення дизайнера показує піни рядками з текстом");
  const back = page.locator(`${P} .agc-res--back`);
  await back.waitFor({ timeout: 20000 });                        // підроблений агент пін не закрив: він повертається в пачку з «Повторити»
  assert.match(await back.textContent(), /Повернуто в пачку/);
  await back.locator('[data-agm-act="retry"]').waitFor();
  assert.equal((await batchOf(page)).length, 1, "повернений пін знову в пачці");
  assert.deepEqual(page.__errors, []);
});

test("13: сторінку перезавантажили, поки агент чекає дозволу: відкрита картка лишається одна (кільце потоку й рядок чату `pending` її не дублюють); відповідь доходить, хід завершується", async (t) => {
  const { page } = await boot(t, PERM_PORT_BASE, "long_perm");
  await openInside(page);
  await field(page).fill("write it");
  await send(page).click();
  const open = `${P} .agc-card--perm:not(:has(.agc-card__done))`;
  await page.locator(open).first().waitFor({ timeout: 20000 });
  const request = await page.locator(open).first().getAttribute("data-request");
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await openInside(page);
  const card = page.locator(`${P} .agc-card--perm[data-request="${request}"]`);
  await card.waitFor({ timeout: 20000 });
  assert.equal(await page.locator(`${P} .agc-card--perm`).count(), 1, "одна картка: рядок чату й кільце потоку не дублюють її");
  await card.locator('[data-option="allow_once"]').click();
  await card.locator(".agc-card__done").waitFor({ timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("14: фікстура герметична: завантаження сторінки не запускає `claude` (заглушка на початку `PATH` не викликана, домівка без `.claude`), рантайм каже `no-claude`, діалог «Підключити агента» не зʼявляється (carry-over 15, F-6)", async (t) => {
  const { page, server } = await boot(t, WAY_PORT_BASE, null, ["t1"], {}, { quiet: false });   // БЕЗ `quietAgentsOffer` і без шва: так відкривають сторінку всі старі тести
  await page.reload();                                                    // друге завантаження: саме на ньому спрацьовувала пропозиція
  await waitBarReady(page, 15000);
  await page.waitForTimeout(2500);
  assert.equal(await page.locator(".cv-ask-scrim").count(), 0, "пропозиція «Підключити агента» не накриває сторінку");
  const calls = path.join(server.claudeBin, "calls.log");
  assert.equal(existsSync(calls) ? readFileSync(calls, "utf8") : "", "", "заглушка `claude` не викликана жодного разу: рантайм її навіть не шукав");
  assert.equal(existsSync(path.join(server.home, ".claude")), false, "тека `.claude` у домівці прогону не зʼявилась");
  assert.equal(existsSync(path.join(server.home, ".claude.json")), false);
  const state = await page.evaluate(async () => {                         // з сторінки: сервер вимагає `Origin` і токен оболонки
    const r = await fetch("/api/agent/runtime", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
    return (await r.json()).state;
  });
  assert.equal(state, "no-claude", "стан задає шов фікстури, а не машина розробника");
  // заглушка — ПЕРША в `PATH` дочірнього процесу: `command -v claude` у такому `PATH` знаходить саме її (A1 `_find_claude_now` бере перший збіг із `PATH`)
  const found = spawnSync("sh", ["-c", "command -v claude"], { env: { PATH: server.childPath }, encoding: "utf8" }).stdout.trim();
  assert.equal(found, path.join(server.claudeBin, "claude"));
  assert.ok(server.childPath.startsWith(server.claudeBin + path.delimiter));
});

test("15: порожній шов, переданий явно, виконується саме так (не «правдивість»); сервер без ізоляції має тимчасову домівку `.deai`, а не справжню (F-5)", async (t) => {
  const { page, server } = await boot(t, WAY_PORT_BASE, null, ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "" }, { quiet: true });
  const state = await page.evaluate(async () => {
    const r = await fetch("/api/agent/runtime?fresh=1", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
    return (await r.json()).state;
  });
  assert.notEqual(state, "no-claude", "явний порожній шов не підміняється типовим: рантайм шукав `claude` — і знайшов заглушку");
  const calls = path.join(server.claudeBin, "calls.log");
  assert.ok(existsSync(calls) && readFileSync(calls, "utf8").length > 0, "саме заглушка (а не справжній `claude`) відповіла на пошук");
  const { dir } = taskFixture({ html: (title) => `<!DOCTYPE html><html><body><h1>${title}</h1></body></html>` });
  const saved = process.env.DEAI_HOME;
  delete process.env.DEAI_HOME;                                           // як запуск без `DEAI_HOME`: сервер без ізоляції мусить дістати тимчасову домівку, а не успадкувати чужу
  let legacy;
  try { legacy = await startServer(dir, { portBase: WAY_PORT_BASE }); } finally { if (saved !== undefined) process.env.DEAI_HOME = saved; }   // без `spaces`/`liga`/`supabase`/`machine`
  t.after(() => stop(legacy.child));
  assert.ok(path.resolve(legacy.deaiHome).startsWith(path.resolve(tmpdir())) || path.resolve(legacy.deaiHome).startsWith("/private" + path.resolve(tmpdir())), "домівка `.deai` — у тимчасовій теці");
  assert.notEqual(path.resolve(legacy.deaiHome), path.resolve(os.homedir(), ".deai"), "це не справжній `~/.deai`");
  assert.ok(existsSync(legacy.deaiHome) && readdirSync(legacy.deaiHome).length > 0, "сервер справді пише в цю домівку");
});

test("10: середовище не готове — «Тут» не вимкнено, замість чату й поля стоїть картка рантайму; команда входу лежить у картці й копіюється; «Перевірити знову» перечитує", async (t) => {
  const { page, context } = await boot(t, WAY_PORT_BASE, null, ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "not-logged-in" });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await openInsideRaw(page);
  const card = page.locator(`${P} .agc-rt`);
  await card.waitFor({ timeout: 15000 });
  assert.equal(await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).isDisabled(), false, "«Тут» не вимикається");
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "поля відправки нема, поки середовище не готове");
  assert.match(await card.textContent(), /claude auth login/, "команда входу в картці");
  await page.locator(`${P} [data-agm-act="rt-copy"]`).click();
  const until = Date.now() + 5000;                                 // опит у Node: `waitForFunction` з async-предикатом не чекає проміса
  let clip = "";
  while (Date.now() < until && clip !== "claude auth login") { clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => "")); if (clip !== "claude auth login") await page.waitForTimeout(100); }
  assert.equal(clip, "claude auth login", "команду входу скопійовано в буфер");
  assert.doesNotMatch(await card.textContent(), /not-logged-in|logged-out|ENOENT/, "сирих кодів стану в картці нема");
  const rechecks = [];
  page.on("request", (r) => { if (/\/api\/agent\/runtime/.test(r.url())) rechecks.push(r.url()); });
  await page.locator(`${P} [data-agm-act="rt-recheck"]`).click();
  await page.waitForFunction(() => true);
  await page.waitForTimeout(800);
  assert.ok(rechecks.length >= 1, "«Перевірити знову» питає рантайм");
  assert.deepEqual(page.__errors, []);
});

test("11: фокус чи скоуп у «Тут» вмикає вкладку статусу — вибір піна в макеті показує його картку без ручного перемикання", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  await addPin(page, "Скоуп-пін", 60);
  await page.locator(`${P} [data-agm-act="batch-remove"]`).first().waitFor({ timeout: 15000 });
  await persisted(page, "Скоуп-пін");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="chat"]')?.getAttribute("aria-checked") === "true");
  const id = await page.evaluate(() => window.__dcCmtSnap()?.comments?.find((c) => /Скоуп-пін/.test(c.text))?.id);
  assert.ok(id, "пін у знімку коментарів оболонки");
  await page.evaluate((pin) => document.querySelector("#frame").contentWindow.eval(`parent.postMessage({ type: "dc-comments", ev: "select", id: ${JSON.stringify(pin)} }, location.origin)`), id);   // той самий лист, що шле шар коментатора при виборі піна
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="open"]')?.getAttribute("aria-checked") === "true", null, { timeout: 8000 });
  await page.waitForSelector(`${P} .ag-it[data-src="pin"]`, { timeout: 8000 });
  assert.deepEqual(page.__errors, []);
});

test("12: збій завантаження чатів — картка з «Перевірити знову», не порожній чат; після відновлення мережі чат зʼявляється", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await page.route(/\/t\/[^/]+\/api\/agent\/chats/, (route) => route.abort());
  await page.reload();                                             // контролер створюється при вході на задачу: нове читання чатів упирається в обрив
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.locator(COUNTER).click();                             // спосіб невідомий (чати не прочитано) — «Зовні»: рядок помилки мусить бути видно й там
  const again = page.locator(`${P} [data-agm-act="rt-recheck"]`);
  await again.waitFor({ timeout: 25000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"]`).count(), 0, "без чатів поля нема");
  await page.unroute(/\/t\/[^/]+\/api\/agent\/chats/);
  await again.click();
  await page.waitForSelector(`${P} [data-agm="composer"] .ds-reply__ta`, { timeout: 20000 });
});

/* ── Phase C (fixes of the Task 10 review): the shell glue in app.js ─────────────────────────────── */
const FAKE_DOC = (doc) => {                                         // власний сценарій підробного `claude` (JSON) замість названого
  const dir = mkdtempSync(path.join(tmpdir(), "deai-a3-claude-"));
  const code = "import json, sys; sys.path.insert(0, sys.argv[1]); import scenarios as s; print(json.dumps(s.seam_argv(s.write_scenario(sys.argv[2], json.loads(sys.argv[3])), sys.argv[2] + '/claude.log')))";
  return execFileSync("python3", ["-B", "-c", code, path.join(ROOT, "tests/fixtures/claude"), dir, JSON.stringify(doc)], { encoding: "utf8" }).trim();
};
const agentReqs = (page) => { const reqs = []; page.on("request", (r) => { if (/\/api\/agent\//.test(r.url())) reqs.push(`${r.method()} ${new URL(r.url()).pathname}`); }); return reqs; };
const turnDone = (page) => page.waitForFunction(() => !document.querySelector("#agent-panel .agc-work"), null, { timeout: 20000 });
const chatCount = (page, task) => page.evaluate(async (tk) => {
  const r = await fetch(`/t/${tk}/api/agent/chats`, { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } });
  return (await r.json()).chats.length;
}, task);

test("17: підтвердження видалення розмови стосується свого контролера й чату: задачу перемкнули, поки діалог відкритий, — запиту delete нема, обидві розмови на місці (C-I1)", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("from t1"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await goTask(page, "t2");
  await field(page).fill("from t2"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await goTask(page, "t1");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/chat$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  // кнопка «Видалити» живе в рядку помилки `gone`; вузол з тим самим `data-agm-act` у хості проходить ТІЄЮ САМОЮ делегованою дорогою
  await page.evaluate(() => { const b = document.createElement("button"); b.setAttribute("data-agm-act", "chat-delete-ask"); b.textContent = "x"; document.querySelector('#agent-panel [data-agm="chat"]').append(b); b.click(); });   // вузол і клік — в одному кроці: перемальовка чату не встигає його зняти
  await page.waitForSelector(".cv-ask [data-a='ok']");
  await page.evaluate(() => {                                       // перемикання задачі при відкритому діалозі (клік у DOM: підкладка діалогу перехоплює вказівник)
    document.querySelector('#tabs [data-act="home"]').click();
  });
  await page.waitForSelector('#tasks-home .th-card[data-id="t2"]');
  await page.evaluate(() => document.querySelector('#tasks-home .th-card[data-id="t2"]').click());
  await page.waitForFunction(() => window.__dcAgm?.()?.task === "t2", null, { timeout: 15000 });
  await page.locator(".cv-ask [data-a='ok']").click();
  await page.waitForTimeout(1200);
  assert.deepEqual(posts.filter((p) => /delete/.test(p)), [], "видалення не пішло: діалог питав про іншу розмову");
  assert.equal(await chatCount(page, "t1"), 1, "розмова першої задачі на місці");
  assert.equal(await chatCount(page, "t2"), 1, "розмова другої задачі на місці");
  assert.deepEqual(page.__errors, []);
});

test("18: непослана чернетка переживає «Огляд» і перемикання задачі туди й назад — лише в памʼяті сторінки (C-I2)", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await field(page).fill("чернетка, яку не послано");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="ways"]'), null, { timeout: 10000 });
  await page.click(MODE("layout"));
  await openInside(page);
  assert.equal(await field(page).inputValue(), "чернетка, яку не послано", "після «Огляду» чернетка на місці");
  assert.equal(await send(page).isDisabled(), false, "і «Відправити» вмикається нею");
  await goTask(page, "t2");
  await goTask(page, "t1");
  assert.equal(await field(page).inputValue(), "чернетка, яку не послано", "після перемикання задачі туди й назад");
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  assert.equal(stored.includes("чернетка"), false, "у сховище браузера чернетка не пишеться");
  assert.deepEqual(page.__errors, []);
});

test("19: клавіатурний фокус на сегменті вкладок статусу переживає перемальовку шапки (C-I4)", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await openInside(page);
  const tabs = `${P} [data-agm="tabs"]`;
  await page.locator(`${tabs} [data-value="chat"]`).focus();
  const onSegment = (want) => page.evaluate((w) => { const a = document.activeElement; return !!a?.closest?.('#agent-panel [data-agm="tabs"]') && a.classList.contains("ds-seg__item") && a.dataset.value === w; }, want);
  const mark = () => page.evaluate(() => { window.__oldSeg = document.activeElement; });
  const repainted = () => page.waitForFunction(() => window.__oldSeg && !window.__oldSeg.isConnected, null, { timeout: 8000 });   // шапку перемальовано: старий вузол знято з DOM
  await mark();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "open", null, { timeout: 8000 });
  await repainted();
  assert.equal(await onSegment("open"), true, "після ArrowRight фокус на пункті «Відкриті»");
  await mark();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => document.querySelector("#agent-panel")?.dataset.agcTab === "work", null, { timeout: 8000 });
  await repainted();
  assert.equal(await onSegment("work"), true, "і далі по ArrowRight");
  assert.deepEqual(page.__errors, []);
});

test("20: фокус на кнопці меню переживає перемальовку композера (кінець ходу), а вибір пункту з клавіатури лишає його на кнопці (C-I4)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "slow_turn");
  await openInside(page);
  const trigger = page.locator(`${P} [data-agm-menu="mode"]`);
  const onTrigger = () => page.evaluate(() => !!document.activeElement?.matches?.('#agent-panel [data-agm-menu="mode"]'));
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-work`, { timeout: 20000 });
  await trigger.focus();                                            // фокус на кнопці меню, поки йде хід: його кінець перемалює композер
  assert.equal(await onTrigger(), true);
  const mark = () => page.evaluate(() => { window.__oldTrg = document.querySelector('#agent-panel [data-agm-menu="mode"]'); });
  const repainted = () => page.waitForFunction(() => window.__oldTrg && !window.__oldTrg.isConnected, null, { timeout: 8000 });   // композер перемальовано: старий вузол знято з DOM
  await mark();
  await turnDone(page);
  await repainted();
  assert.equal(await onTrigger(), true, "після перемальовки композера фокус на кнопці меню, а не на body");
  await page.keyboard.press("Enter");                               // відкриття меню з клавіатури, вибір пункту — теж
  await mark();
  const menu = page.locator(`${P} #agc-menu-mode`);
  await menu.waitFor({ state: "visible" });
  await menu.locator('[data-value="plan"]').focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("#agent-panel #agc-menu-mode:popover-open"), null, { timeout: 5000 });
  await repainted();
  assert.equal(await onTrigger(), true, "після вибору пункту з клавіатури фокус на кнопці меню");
  assert.deepEqual(page.__errors, []);
});

test("21: композиція IME, що не скінчилась (поле зняли), не глушить композер після «Огляду» (C-M2)", async (t) => {
  const { page } = await boot(t, ISO_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).focus();
  await page.evaluate(() => document.querySelector("#agent-panel .ds-reply__ta").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="ways"]'), null, { timeout: 10000 });
  await page.click(MODE("layout"));
  await openInside(page);
  await field(page).fill("hi");
  assert.equal(await send(page).isDisabled(), false);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  assert.equal(await field(page).inputValue(), "", "композер перемальовано після відправки (поле очищено)");
  assert.deepEqual(page.__errors, []);
});

test("22: повторне відкриття панелі показує чат прокрученим до кінця (C-M5)", async (t) => {
  const para = (n) => ({ op: "text", chunks: [`Абзац ${n}: ` + "довгий рядок відповіді агента ".repeat(14)] });
  const { page } = await boot(t, TURN_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [Array.from({ length: 40 }, (_, i) => para(i + 1))] }) });
  await openInside(page);
  await field(page).fill("long"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  const atEnd = () => page.evaluate(() => { const c = document.querySelector('#agent-panel [data-agm="chat"]'); return { over: c.scrollHeight > c.clientHeight + 200, bottom: c.scrollHeight - c.scrollTop - c.clientHeight < 8 }; });
  await page.waitForFunction(() => { const c = document.querySelector('#agent-panel [data-agm="chat"]'); return c.scrollHeight > c.clientHeight + 200; }, null, { timeout: 10000 });
  assert.deepEqual(await atEnd(), { over: true, bottom: true }, "після ходу чат внизу");
  await page.locator(COUNTER).click();
  await page.locator(P).waitFor({ state: "hidden" });
  await page.locator(COUNTER).click();
  await page.locator(P).waitFor({ state: "visible" });
  await page.waitForTimeout(500);
  assert.deepEqual(await atEnd(), { over: true, bottom: true }, "після закриття й відкриття панелі останній рядок на виду");
  assert.deepEqual(page.__errors, []);
});

test("23: застарілий токен на першому читанні чатів: рядок «оновіть сторінку» видно навіть у «Зовні», без «Перевірити знову» й без нових запитів (C-M3b)", async (t) => {
  const { page } = await boot(t, TOKEN_PORT_BASE, "turn_text");
  await page.route(/\/t\/[^/]+\/api\/agent\/chats/, (route) => route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ ok: false, error: "ui-token" }) }));
  const reqs = agentReqs(page);
  await page.reload();
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.locator(COUNTER).click();
  const line = page.locator(`${P} .agc-turn--err`);
  await line.waitFor({ state: "visible", timeout: 12000 });
  assert.match(await line.textContent(), /оновіть сторінку/i);
  assert.equal(await page.locator(`${P} [data-agm-act="rt-recheck"]`).count(), 0, "картки повтору нема: токен повтором не лікується");
  await page.waitForTimeout(800);
  const seen = reqs.length;
  await page.waitForTimeout(3000);
  assert.equal(reqs.length, seen, `нових запитів до агента нема: ${reqs.slice(seen).join()}`);
});

test("24: Shift+Enter вставляє новий рядок і нічого не відправляє", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/send$/.test(new URL(r.url()).pathname)) posts.push(1); });
  await field(page).fill("перший");
  await field(page).press("Shift+Enter");
  await field(page).pressSequentially("другий");
  await page.waitForTimeout(700);
  assert.equal(await field(page).inputValue(), "перший\nдругий");
  assert.equal(posts.length, 0, "запиту send нема");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("25: два швидкі Enter дають рівно один запит send", async (t) => {
  const { page } = await boot(t, TURN_PORT_BASE, "turn_text");
  await openInside(page);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/send$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  await field(page).fill("once");
  await field(page).focus();
  await Promise.all([page.keyboard.press("Enter"), page.keyboard.press("Enter")]);
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await page.waitForTimeout(800);
  assert.equal(posts.length, 1, "один запит на два Enter");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("26: у «Зовні» потік не відкривається й опитування пачки після першого читання нема", async (t) => {
  const { page, context } = await boot(t, WAY_PORT_BASE, "turn_text");
  await context.addInitScript(() => { window.__es = 0; const E = window.EventSource; window.EventSource = class extends E { constructor(...a) { super(...a); window.__es += 1; } }; });
  await page.reload();
  await waitBarReady(page, 15000);
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P} [data-agm="ways"]`, { timeout: 15000 });
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && window.__dcAgm?.()?.way === "outside");
  await page.waitForTimeout(1200);
  const reqs = agentReqs(page);
  const es = await page.evaluate(() => window.__es);
  // опит пачки живе на `paintClaude` (його викликає зміна стану Claude чи лист каналу бейджа): б'ємо в нього явно, інакше без зміни стану опит не настає ніколи
  await page.evaluate(() => { const ch = new BroadcastChannel("deai-canvas-badge"); ch.postMessage("tick"); setTimeout(() => ch.close(), 1000); });
  await page.waitForTimeout(3500);
  assert.deepEqual(reqs, [], "жодного запиту до агента в «Зовні»");
  assert.equal(await page.evaluate(() => window.__es), es, "нових EventSource нема");
  assert.deepEqual(page.__errors, []);
});

test("27: в «Огляді» запитів до /api/agent/ нема", async (t) => {
  const { page } = await boot(t, WAY_PORT_BASE, "turn_text");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="ways"]'), null, { timeout: 10000 });
  await page.waitForTimeout(600);
  const reqs = agentReqs(page);
  if (await page.locator(P).isHidden()) await page.locator(COUNTER).click();
  await page.waitForTimeout(6500);
  assert.deepEqual(reqs, [], "в «Огляді» контролер не живе й агента не питають");
  assert.deepEqual(page.__errors, []);
});

test("28: у неявному просторі (без шару просторів) запитів до /api/agent/ нема", async (t) => {
  const { dir } = taskFixture({ html: MOCKUP });
  const legacy = await startServer(dir, { portBase: WAY_PORT_BASE, env: { DEAI_HOME: "", HOME: mkdtempSync(path.join(tmpdir(), "deai-a3-home-")) } });   // `DC_TASKS_FILE` без `DEAI_HOME` — шар просторів вимкнено: неявний простір (`spaceNow()` без `path`)
  t.after(() => stop(legacy.child));
  const context = await browser.newContext({ viewport: VIEW });
  t.after(() => context.close());
  await quietAgentsOffer(context);                                  // пропозиція «Підключити агента» не накриває сторінку (як у `boot`)
  const page = await context.newPage();
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e.message ?? e)));
  const reqs = agentReqs(page);
  await page.goto(`${legacy.url}/app/`);
  await waitBarReady(page, 15000);
  assert.equal((await (await fetch(`${legacy.url}/api/spaces`)).json()).off, true, "шар просторів справді вимкнено");
  await page.locator(COUNTER).click();
  await page.waitForTimeout(6500);
  assert.deepEqual(reqs, [], "без простору «Тут» не пропонується й агента не питають");
  assert.deepEqual(page.__errors, []);
});

test("29: розмітка в тексті агента лишається текстом: кнопка з data-agm-act не зʼявляється, клік по ній нічого не робить", async (t) => {
  const evil = '<button data-agm-act="chat-delete-ask" id="evil">x</button><img src=x onerror="window.__pwn=1">';
  const { page } = await boot(t, TURN_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [[{ op: "text", chunks: [`Привіт ${evil} кінець`] }]] }) });
  await openInside(page);
  await field(page).fill("go"); await send(page).click();
  const msg = page.locator(`${P} .agc-msg--agent`);
  await msg.waitFor({ timeout: 20000 }); await turnDone(page);
  assert.ok((await msg.textContent()).includes("<button"), "розмітка надрукована як текст");
  assert.equal(await page.locator(`${P} #evil, ${P} [data-agm-act="chat-delete-ask"]`).count(), 0, "справжньої кнопки нема");
  assert.equal(await page.locator(`${P} .agc-msg--agent img`).count(), 0);
  await msg.click({ position: { x: 20, y: 10 } });
  await page.waitForTimeout(600);
  assert.equal(await page.locator(".cv-ask").count(), 0, "діалог видалення не відкрився");
  assert.equal(await page.evaluate(() => window.__pwn), undefined);
  assert.deepEqual(page.__errors, []);
});


test("30: композиція IME, що не скінчилась, не глушить композер і після «Зовні» (хост замінено, поле зняли) (C-M2)", async (t) => {
  const { page } = await boot(t, ISO_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).focus();
  await page.evaluate(() => document.querySelector("#agent-panel .ds-reply__ta").dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await page.click(`${P} [data-agm="ways"] [data-value="outside"]`);
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="composer"]') && window.__dcAgm?.()?.way === "outside");
  await openInside(page);
  await field(page).fill("hi");
  assert.equal(await send(page).isDisabled(), false);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  assert.equal(await field(page).inputValue(), "", "композер перемальовано після відправки (поле очищено)");
  assert.deepEqual(page.__errors, []);
});

test("31: вибір пункту меню режиму з клавіатури (ArrowDown, Enter) шле рівно один запит config (a11y); мишею — теж один (тест 7)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));   // кінець ходу перемалював композер за подією: дочекатися кадру, а не спати
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/config$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  await page.locator(`${P} [data-agm-menu="mode"]`).focus();
  await page.keyboard.press("ArrowDown");
  const menu = page.locator(`${P} #agc-menu-mode`);
  await menu.waitFor({ state: "visible" });
  /* Меню видно раніше, ніж його `toggle` (асинхронний) переносить фокус на перший пункт: стрілка, що прийшла в це вікно, їде з кнопки й знову відкриває меню з першого пункту — послідовність зсувається (причина збою 3 з 100 прогонів). Чекаємо фокуса на пункті. */
  await page.waitForFunction(() => !!document.activeElement?.closest?.("#agent-panel #agc-menu-mode"), null, { timeout: 5000 });
  const onValue = () => page.evaluate(() => document.activeElement?.dataset?.value ?? null);
  for (let i = 0; i < 4 && (await onValue()) !== "plan"; i++) await page.keyboard.press("ArrowDown");
  assert.equal(await onValue(), "plan", "фокус на пункті «План»");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.querySelector("#agent-panel #agc-menu-mode:popover-open"), null, { timeout: 5000 });
  await page.waitForTimeout(900);
  assert.equal(posts.length, 1, "рівно один запит config на один вибір з клавіатури");
  assert.equal(JSON.parse(posts[0]).value, "plan");
  assert.equal(JSON.parse(posts[0]).configId, "mode");
  assert.deepEqual(page.__errors, []);
});

test("32: текст, що саме відправляється, не стає чернеткою: перемкнули в «Огляд» і назад посеред відправки — поле порожнє, повідомлення одне", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "slow_turn");
  await openInside(page);
  await field(page).fill("перше");
  let release; const gate = new Promise((r) => { release = r; });
  let held = false; const sends = [];
  await page.route("**/api/agent/send", async (route) => { held = true; sends.push(1); await gate; await route.continue(); });
  await send(page).click();
  await page.waitForFunction(() => true);
  const until = Date.now() + 8000;
  while (!held && Date.now() < until) await page.waitForTimeout(50);
  assert.equal(held, true, "запит відправки утримано: відправка триває");
  await page.click(MODE("overview"));
  await page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm="ways"]'), null, { timeout: 10000 });
  await page.click(MODE("layout"));
  release();                                                        // маршрут лишається: після `gate` він лише пропускає запити
  await openInside(page);
  await page.waitForSelector(`${P} .agc-user`, { timeout: 20000 });
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await page.waitForTimeout(600);
  assert.equal(await field(page).inputValue(), "", "відправлений текст у поле не повернувся");
  assert.equal(await page.locator(`${P} .agc-user`).count(), 1, "у чаті одне повідомлення дизайнера");
  assert.equal(sends.length, 1, "один запит відправки");
  assert.deepEqual(page.__errors, []);
});

test("33: чернетка видаленої задачі не оживає, коли її повертають з кошика", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text", ["t1", "t2"]);
  await openInside(page);
  await goTask(page, "t2");
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  await field(page).fill("чернетка видаленої");
  await goTask(page, "t1");                                         // вихід із t2 зберігає чернетку під ключем `studio|t2`
  await page.click('#tabs [data-act="home"]');
  const card = '#tasks-home .th-card[data-id="t2"]';
  await page.waitForSelector(card);
  await page.focus(card);
  await page.keyboard.press("Delete");
  await page.waitForSelector(`${card} .cfm-yes`);
  await page.click(`${card} .cfm-yes`);
  await page.waitForSelector('#cv-toast.show [data-act="undo"]');
  await page.click('#cv-toast [data-act="undo"]');
  await page.waitForSelector(card);
  await goTask(page, "t2");
  assert.equal(await field(page).inputValue(), "", "чернетка видаленої й повернутої задачі не повернулась");
  assert.deepEqual(page.__errors, []);
});

test("34: підтвердження видалення стосується свого ЧАТУ: поки діалог відкритий, розмову замінили на сервері й контролер це побачив — запиту delete нема, нова розмова на місці (C-I1)", async (t) => {
  const { page } = await boot(t, SWITCH_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("hi"); await send(page).click();
  await page.waitForSelector(`${P} .agc-msg--agent`, { timeout: 20000 }); await turnDone(page);
  const call = (body) => page.evaluate(async (b) => {
    const r = await fetch("/t/t1/api/agent/chat", { method: "POST", headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "", "Content-Type": "application/json" }, body: JSON.stringify(b) });
    return r.json();
  }, body);
  const chats = () => page.evaluate(async () => (await (await fetch("/t/t1/api/agent/chats", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content || "" } })).json()));
  const before = await chats();
  const oldId = before.current;
  assert.ok(oldId, "є поточна розмова");
  await page.evaluate(() => { const b = document.createElement("button"); b.setAttribute("data-agm-act", "chat-delete-ask"); b.textContent = "x"; document.querySelector('#agent-panel [data-agm="chat"]').append(b); b.click(); });
  await page.waitForSelector(".cv-ask [data-a='ok']");
  await call({ action: "delete", chat: oldId });                    // «друге вікно» замінило розмову: стару видалено, нову створено
  const fresh = await call({ action: "new" });
  const newId = fresh.chat.id;
  assert.notEqual(newId, oldId);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/chat$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  // контролер дізнається про зміну, коли його запит упирається в зниклу розмову: відправка з кроком у DOM (підкладка діалогу перехоплює вказівник)
  await page.evaluate(() => { const ta = document.querySelector("#agent-panel .ds-reply__ta"); ta.value = "again"; ta.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector('#agent-panel [data-agm-act="send"]').click(); });
  await page.waitForFunction(() => document.querySelectorAll("#agent-panel .agc-user").length === 0, null, { timeout: 10000 });
  await page.locator(".cv-ask [data-a='ok']").click();
  await page.waitForTimeout(1200);
  assert.deepEqual(posts.filter((p) => /delete/.test(p)), [], "видалення не пішло: діалог питав про розмову, якої вже нема");
  assert.equal((await chats()).chats.some((c) => c.id === newId), true, "нова розмова на місці");
  assert.deepEqual(page.__errors, []);
});

test("35: меню режиму, відкрите з клавіатури, поки агент працює, переживає кінець ходу (J1): те саме меню, фокус на «План»; Esc доганяє відкладену перемальовку, Enter шле рівно один запит config", async (t) => {
  const turn = [{ op: "text", chunks: ["x"] }, { op: "sleep", s: 2.5 }];
  const { page } = await boot(t, MENU_PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: FAKE_DOC({ turns: [turn, turn] }) });
  await openInside(page);
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/config$/.test(new URL(r.url()).pathname)) posts.push(r.postData()); });
  const onValue = () => page.evaluate(() => document.activeElement?.dataset?.value ?? null);
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const composerIdle = () => page.waitForFunction(() => !document.querySelector('#agent-panel [data-agm-act="cancel"]') && !!document.querySelector('#agent-panel [data-agm-act="send"]'), null, { timeout: 8000 });
  /** Хід іде; меню режиму відкрито з клавіатури на «План»; хід закінчується сам — його кінець перемальовує чат і композер. */
  const menuAcrossTurnEnd = async () => {
    await field(page).fill("hi"); await send(page).click();
    await page.waitForSelector(`${P} .agc-work`, { timeout: 20000 });
    await page.locator(`${P} [data-agm-menu="mode"]`).focus();
    await page.keyboard.press("ArrowDown");
    await page.locator(`${P} #agc-menu-mode`).waitFor({ state: "visible" });
    await page.waitForFunction(() => !!document.activeElement?.closest?.("#agent-panel #agc-menu-mode"), null, { timeout: 5000 });   // `toggle` переносить фокус на пункт асинхронно
    for (let i = 0; i < 4 && (await onValue()) !== "plan"; i++) await page.keyboard.press("ArrowDown");
    assert.equal(await onValue(), "plan", "фокус на пункті «План»");
    await page.evaluate(() => { window.__oldMenu = document.querySelector("#agent-panel #agc-menu-mode"); });
    assert.equal(await page.locator(`${P} .agc-work`).count(), 1, "хід ще йде, поки меню відкрите (передумова)");
    await turnDone(page);
    await frames();
    assert.equal(await page.evaluate(() => window.__oldMenu.isConnected && window.__oldMenu.matches(":popover-open")), true, "кінець ходу не знищив відкрите меню");
    assert.equal(await onValue(), "plan", "фокус лишився на пункті меню");
  };
  await menuAcrossTurnEnd();
  await page.keyboard.press("Escape");                              // закриття без вибору: відкладена перемальовка виконується
  await page.waitForFunction(() => window.__oldMenu && !window.__oldMenu.isConnected, null, { timeout: 5000 });
  await composerIdle();                                              // композер показує стан після ходу: «Зупинити» зникла, «Відправити» є
  assert.deepEqual(posts, [], "Esc нічого не шле");
  await menuAcrossTurnEnd();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.__oldMenu && !window.__oldMenu.isConnected, null, { timeout: 5000 });
  await composerIdle();
  await page.waitForTimeout(600);
  assert.equal(posts.length, 1, "рівно один запит config на один вибір");
  assert.equal(JSON.parse(posts[0]).value, "plan");
  assert.deepEqual(page.__errors, []);
});

test("36: смуга статусів у «Тут» вміщується в панель: усі три лічильники ненульові, сегмент у межах вмісту панелі, жоден підпис не обрізано (J2)", async (t) => {
  const { page } = await boot(t, MENU_PORT_BASE, "turn_text");
  await openInside(page);
  await page.evaluate(async () => {                                  // справжня розмітка смуги з лічильниками у два знаки (гірший випадок), справжній CSS панелі
    const m = await import("/app/agent-views.js");
    document.querySelector("#agent-panel .agc-statusbar").innerHTML = m.statusHTML({ tab: "chat", counts: { open: 12, work: 12, done: 12 } });
  });
  const m = await page.evaluate(() => {
    const panel = document.querySelector("#agent-panel");
    const bar = panel.querySelector(".agc-statusbar");
    const seg = bar.querySelector(".ds-seg");
    const cs = getComputedStyle(bar);
    const pr = panel.getBoundingClientRect(), br = bar.getBoundingClientRect(), sr = seg.getBoundingClientRect();
    const items = [...seg.querySelectorAll(".ds-seg__item")].map((i) => ({ value: i.dataset.value, badge: i.querySelector(".ds-badge")?.textContent.trim() ?? null, sw: i.scrollWidth, cw: i.clientWidth,
      labelClipped: [...i.querySelectorAll("span")].some((x) => x.scrollWidth > x.clientWidth + 0.5) }));
    return { panelL: pr.left, panelR: pr.right, innerL: br.left + parseFloat(cs.paddingLeft), innerR: br.right - parseFloat(cs.paddingRight), segL: sr.left, segR: sr.right, segW: sr.width, items };
  });
  assert.deepEqual(m.items.map((i) => i.badge), [null, "12", "12", "12"], "лічильники трьох вкладок ненульові (у «Чат» його нема)");
  assert.ok(m.segL >= m.innerL - 0.5 && m.segR <= m.innerR + 0.5, `сегмент у межах вмісту панелі: ${JSON.stringify({ segL: m.segL, segR: m.segR, innerL: m.innerL, innerR: m.innerR })}`);
  assert.ok(m.segL >= m.panelL && m.segR <= m.panelR, "і в межах самої панелі");
  for (const i of m.items) assert.ok(i.sw <= i.cw + 0.5 && !i.labelClipped, `підпис «${i.value}» не обрізано: ${JSON.stringify(i)}`);
  assert.deepEqual(page.__errors, []);
});

test("37: пошук, набраний на вкладці «Чат», показує результат: першу вкладку статусів зі збігами (відкриті, в роботі, готові); без збігів — відкриті; очищення назад не вертає (J3)", async (t) => {
  const { page } = await boot(t, CHIPS_PORT_BASE, "turn_text");
  await openInside(page);
  const tabOn = (v) => page.waitForFunction((x) => document.querySelector(`#agent-panel [data-agm="tabs"] [data-value="${x}"]`)?.getAttribute("aria-checked") === "true", v, { timeout: 8000 });
  const chips = page.locator(`${P} [data-agm-act="batch-remove"]`);
  await addPin(page, "Альфа-пін", 60);
  await chips.first().waitFor({ timeout: 15000 });
  await addPin(page, "Омега-пін", 160);
  await page.waitForFunction(() => document.querySelectorAll('#agent-panel [data-agm-act="batch-remove"]').length === 2, null, { timeout: 15000 });
  await persisted(page, "Альфа-пін"); await persisted(page, "Омега-пін");
  await page.click(`${P} [data-agm="tabs"] [data-value="open"]`);
  const omega = page.locator(`${P} .ag-it[data-src="pin"]`).filter({ hasText: "Омега-пін" });
  await omega.waitFor({ timeout: 8000 });
  await omega.hover();
  await omega.locator("[data-close]").click();                       // «Омега» закрито: вона готова, «Альфа» відкрита
  await page.waitForFunction(() => document.querySelector('#agent-panel [data-agm="tabs"] [data-value="done"] .ds-badge')?.textContent.trim() === "1", null, { timeout: 8000 });
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await tabOn("chat");
  await page.click(`${P} [data-ag="search"]`);
  await page.locator(`${P} .ag-q`).fill("Альфа");
  await tabOn("open");
  await page.locator(`${P} .ag-it[data-src="pin"]`).filter({ hasText: "Альфа-пін" }).waitFor({ timeout: 8000 });
  assert.equal(await page.locator(`${P} .ag-q`).evaluate((e) => document.activeElement === e), true, "поле пошуку лишилось у фокусі: набір триває");
  await page.locator(`${P} .ag-q`).press("Escape");                  // очищення запиту
  await page.waitForTimeout(300);
  await tabOn("open");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await tabOn("chat");
  await page.click(`${P} [data-ag="search"]`);
  await page.locator(`${P} .ag-q`).fill("Омега");
  await tabOn("done");
  await page.locator(`${P} .ag-it[data-src="pin"]`).filter({ hasText: "Омега-пін" }).waitFor({ timeout: 8000 });
  await page.locator(`${P} .ag-q`).press("Escape");
  await page.click(`${P} [data-agm="tabs"] [data-value="chat"]`);
  await tabOn("chat");
  await page.click(`${P} [data-ag="search"]`);
  await page.locator(`${P} .ag-q`).fill("нічого-такого");
  await tabOn("open");                                               // збігів нема ніде: відкриті
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();                                                   // ОСТАННІЙ тест модуля: справжній `~/.deai` не зʼявився і не змінився
```

Create `tests/live/agent-shell.test.mjs`:

```js
/**
 * Токен UI й service worker (A3): першу сторінку оболонка отримує з токеном завжди, а ПІСЛЯ реєстрації `app/sw.js` навігацію тягне сам worker (заголовки `Mode: navigate`,
 * `Dest: empty`). Без токена в такій відповіді панель «Агент» мертва до першого ж перезавантаження: кожен запит 403 `ui-token`, а `fetch('/app/')` зі сторінки (режим
 * `cors`) токена не бачить — ось чому одужання від застарілого токена одне: перезавантажити сторінку (тост «Оновити сторінку»). Тест відкриває оболонку, чекає, поки worker візьме сторінку під контроль, перезавантажує її й питає маршрут агента.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { boot as bootKit } from "./_agent-kit.mjs";

const SHELL_PORT_BASE = 40900;

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

const probe = (page) => page.evaluate(async () => {
  const meta = document.querySelector('meta[name="deai-ui"]')?.content ?? null;
  const r = await fetch("/api/agent/runtime", { headers: { "X-Deai-UI": meta ?? "" } });
  return { meta: !!meta, status: r.status };
});

test("1: перезавантаження під контролем service worker усе ще несе токен UI, а `fetch` сторінки його не отримує", async (t) => {
  const { server, page } = await bootKit(browser, t, SHELL_PORT_BASE, "turn_text");
  assert.deepEqual(await probe(page), { meta: true, status: 200 }, "перший візит");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });   // після першого перезавантаження worker уже керує сторінкою
  await page.reload();
  await page.waitForSelector(".ds-island__counter", { timeout: 15000 });
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true, "навігацію веде worker");
  assert.deepEqual(await probe(page), { meta: true, status: 200 }, "перезавантаження під worker");
  const viaFetch = await page.evaluate(async () => (await (await fetch("/app/", { cache: "no-store" })).text()).includes('name="deai-ui"'));
  assert.equal(viaFetch, false, "скрипт сторінки токена з оболонки не дістає");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();                                                   // ОСТАННІЙ тест модуля
```

- [ ] **Step 2: Run them**

Run: `node --test --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs 2>&1 | grep -E "^(not )?ok|^# (pass|fail)"`

Expected: every test `ok`, `# fail 0`: 37 in `agent-mode.test.mjs` (the 36 numbered tests 1 to 15 and 17 to 37 above, plus the last test, the guard that the real `~/.deai` did not change; number 16 of the list is the `agent-shell` file) and 2 in `agent-shell.test.mjs`. A single flaky test is a defect to fix, not to retry: run the file three times (the final gates ran it five times).

- [ ] **Step 3: The port guard and the live mutations**

Run: `node --test tests/live-ports.test.mjs`

Expected: both tests pass (the nine `*_PORT_BASE` constants of `agent-mode.test.mjs` and the one of `agent-shell.test.mjs` are in `40000`–`40999` and ≥100 apart).

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" app-menu-fires-twice app-gate-overview-open app-cards-render-wipes-host app-host-visible-on-every-tab app-enter-does-not-send app-send-button-stays-disabled app-controller-survives-task-switch app-reconcile-not-wired app-host-hidden-on-load-failure app-chat-repaint-forgets-answers app-stale-no-toast app-stale-auto-reloads app-focus-no-tab app-login-copy-dead app-menu-open-not-wired fixture-seam-default-dropped fixture-shim-not-first-on-path fixture-legacy-real-deai-home app-menu-keyboard-dead app-delete-ask-ctl-unbound app-delete-ask-chat-unbound app-draft-saved-while-sending app-draft-kept-after-task-delete live-shift-enter-sends live-send-guard-no-sending live-poll-in-outside app-gate-implicit-space app-draft-not-restored app-draft-not-saved app-focus-head-not-restored app-focus-menu-not-restored app-composing-not-reset-on-drop app-composing-not-reset-on-host-replace app-fail-flag-load-failed-only app-search-stays-on-chat app-composer-repaint-closes-menu app-menu-close-no-flush
```

Expected: every line says `killed`, the last line reports `not killed: 0, orphans: 0`. `SURVIVED` means a missing test: add the test, never weaken the mutation. `BAD-ANCHOR` means the fragment no longer matches exactly once: fix the row, not the code. `TIMEOUT` is NOT a kill (I7: a hung test proves nothing): find out why it hangs.

- [ ] **Step: Commit**

```bash
git add -- tests/live/_agent-kit.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): live suite for the «Тут» panel against the fake claude" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/_agent-kit.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs tests/live/fixture.mjs
```

## Task 12: All mutations and the gates

**Measured note (reviewer, 11.12.2026, Task 1).** Through the service worker the shell saw 6 navigations of `Sec-Fetch-Mode: navigate`, `Sec-Fetch-Dest: empty`, `Sec-Fetch-Site: same-origin`, so the `Dest == 'empty'` branch of Task 1 is exercised; both shell-token rows are killed.

**Dedicated reviewer:** no. Final review of the whole plan: after this task one agent reviews the diff of Tasks 1–11 against the spec's A7 list.

- [ ] **Step 1: The full mutation run** (when executing from the pre-A3 base, apply Step 1b first: two of the 306 rows belong to it)

```bash
python3 -B "$MUT/mutate.py" all
```

Expected: `306` result lines, all `killed` (no `SURVIVED`, no `BAD-ANCHOR`, no `TIMEOUT`), then `rows: 306, not killed: 0, orphans: 0` (no `serve.py`, `fake_claude.py` or Chromium process left behind by a mutated run; a mutation that hangs is reported as `TIMEOUT`, never as a kill).

- [ ] **Step 1b: Gate finding (a pre-existing bug, found by the whole-live comparison of Step 2)**

**Why.** The file-by-file comparison of the live suite (the base export against A3, Step 2) found one test that fails with A3 and does not fail the same way on the base: `iterations-list` «крапка «у превʼю» в рядку: лише позначає…» loses the keyboard focus on the row's dot. The bug is PRE-EXISTING and belongs to no task of this plan: after a click on the dot the shell repaints the bar (`bar.innerHTML = …`, which destroys the focused node), and the `load` event of the reloaded frame calls `paintBar()` a second time ~15 ms later, so the focus falls to `body`. The controller's probe (an instrumented copy in both exports) showed the identical focus loss on the base tree. A3 only makes it visible: since Task 1 the worker no longer intercepts frame navigations, so the frame loads sooner and the test loses the race every time, while on the base it lost it only sometimes. The fix is small and generic: `paintBar` remembers WHAT had the keyboard focus inside `#bar` (`barFocusSelector`: the tag and its `data-*` identity) and, after the repaint, focuses the same new node, but only when the focus fell to `body`, to nothing, or to a detached node (a focus outside the bar is never taken). Tests first: the unit test of the pure key, then the live tests (a condition wait for the frame's `load`, never a sleep, plus a test that an outside button with the same key keeps its focus).

**Files:** Modify `app/shell-bar.js`, `app/app.js`, `tests/shell-bar.test.mjs`, `tests/live/iterations-list.test.mjs`.

**Edit 39: `tests/shell-bar.test.mjs`.** Import the new pure function.

Find (exactly once):

```js
import { barModel } from "../app/bar-model.js";
import { barHTML, initials, trashLeft } from "../app/shell-bar.js";
import { DICT, setLang, t } from "../app/i18n.js";
```

Replace with:

```js
import { barModel } from "../app/bar-model.js";
import { barHTML, barFocusSelector, initials, trashLeft } from "../app/shell-bar.js";
import { DICT, setLang, t } from "../app/i18n.js";
```

**Append: `tests/shell-bar.test.mjs`.**

```js
test("ключ фокуса смуги: тег і data-* ідентичність; лапка екранується; без data-* або без елемента — null", () => {
  const el = (tag, attrs) => ({ localName: tag, getAttribute: (a) => (Object.hasOwn(attrs, a) ? attrs[a] : null) });
  assert.equal(barFocusSelector(el("button", { "data-act": "itpub", "data-val": "it1", class: "x" })), 'button[data-act="itpub"][data-val="it1"]');
  assert.equal(barFocusSelector(el("button", { "data-dd": "iter" })), 'button[data-dd="iter"]');
  assert.equal(barFocusSelector(el("input", { "data-val": 'a"b\\c' })), 'input[data-val="a\\"b\\\\c"]');
  assert.equal(barFocusSelector(el("div", {})), null);
  assert.equal(barFocusSelector(null), null);
});
```

**Edit 40: `tests/live/iterations-list.test.mjs`.** The click on the dot must wait for the frame reload that follows it (a condition, not a sleep), then the focus is asserted.

Find (exactly once):

```js
  const want1 = !before.it1;
  await dot("it1").click();
```

Replace with:

```js
  const want1 = !before.it1;
  await page.evaluate(() => { window.__frameLoads = 0; document.getElementById("frame").addEventListener("load", () => { window.__frameLoads += 1; }); });
  await dot("it1").click();
```

**Edit 41: `tests/live/iterations-list.test.mjs`.** Wait for the reload before reading the dot.

Find (exactly once):

```js
  await page.waitForFunction((on) => document.querySelector('#bar .it-row[data-it="it1"] .it-pub')?.classList.contains("on") === on, want1);
  const after = await pubs();
```

Replace with:

```js
  await page.waitForFunction((on) => document.querySelector('#bar .it-row[data-it="it1"] .it-pub')?.classList.contains("on") === on, want1);
  /* Перемикання перезавантажує рамку, а її `load` ще раз малює смугу: фокус на крапці мусить пережити й це. Чекаємо перезавантаження за умовою (не всі прогони його мають — тоді просто йдемо далі). */
  await page.waitForFunction(() => window.__frameLoads > 0, null, { timeout: 4000 }).catch(() => {});
  const after = await pubs();
```

**Edit 42: `tests/live/iterations-list.test.mjs`.** A second pre-existing race of the same file (a toggle from the menu still in flight): wait for the dot by condition.

Find (exactly once):

```js
  await openList(page);
  assert.equal(await dot("it2").evaluate((e) => e.classList.contains("on")), !c0, "крапка поточного рядка не пішла за меню");
```

Replace with:

```js
  await openList(page);
  await page.waitForFunction((on) => document.querySelector('#bar .it-row[data-it="it2"] .it-pub')?.classList.contains("on") === on, !c0, { timeout: 8000 })   // перемикання з меню ще летить: чекаємо за умовою, а не читаємо відразу
    .catch(() => {});
  assert.equal(await dot("it2").evaluate((e) => e.classList.contains("on")), !c0, "крапка поточного рядка не пішла за меню");
```

**Append: `tests/live/iterations-list.test.mjs`.**

```js
test("смуга не краде фокус: фокус поза нею (навіть на елементі з таким самим ключем) переживає перезавантаження рамки на місці", async (t) => {
  const { page } = await boot(t, { count: 2 });
  await page.evaluate(() => {
    const x = document.createElement("button");
    x.id = "outside-focus"; x.setAttribute("data-dd", "iter"); x.textContent = "x";   // ключ збігається з кнопкою переліку ітерацій у смузі
    document.body.append(x); x.focus();
    window.__frameLoads = 0; document.getElementById("frame").addEventListener("load", () => { window.__frameLoads += 1; });
    document.getElementById("frame").contentWindow.location.reload();
  });
  await page.waitForFunction(() => window.__frameLoads > 0, null, { timeout: 10000 });
  assert.equal(await page.evaluate(() => document.activeElement?.id), "outside-focus", "фокус поза смугою лишився на місці");
});
```

Run the tests now and watch them fail: `node --test tests/shell-bar.test.mjs` (`barFocusSelector` is not exported) and, with a browser, `node --test --import ./tests/live/_env.mjs tests/live/iterations-list.test.mjs` (the dot test fails with «фокус не на тій самій крапці»). The whole `iterations-list` file has two failures that the base has too («екран «Задачі»: картки без ідентифікаторів» and «історія: меню рядка → панель…»; the dot test also needs the tests before it to have run: an order dependency of the base); only the dot tests and «смуга не краде фокус» are ours.

**Edit 43: `app/shell-bar.js`.** The pure key of the focused bar control (tag plus `data-*` identity; a quote or a backslash in a value is escaped; no element or no `data-*` gives `null`).

Find (exactly once):

```js
    ${open ? ddSpaces(state) : ""}
  </div>`;
}

```

Replace with:

```js
    ${open ? ddSpaces(state) : ""}
  </div>`;
}

/** Ключ керованого елемента смуги для відновлення фокуса після перемальовки (`bar.innerHTML` знищує вузол): тег і його `data-*`-ідентичність (`data-act`, `data-val`, `data-dd`, …); без жодного — `null`. */
const FOCUS_ATTRS = ["data-act", "data-val", "data-dd", "data-it", "data-id", "data-f"];
export function barFocusSelector(el) {
  if (!el || typeof el.getAttribute !== "function") return null;
  const parts = FOCUS_ATTRS.map((a) => [a, el.getAttribute(a)]).filter(([, v]) => v !== null);
  if (!parts.length) return null;
  return String(el.localName) + parts.map(([a, v]) => `[${a}="${String(v).replace(/["\\]/g, "\\$&")}"]`).join("");
}

```

**Edit 44: `app/app.js`.** The import.

Find (exactly once):

```js
import { CAPTURE_DELAY_MS, captureToFigma, loadCapture } from './figma-capture.js';
import { barHTML } from './shell-bar.js';
import { histHTML } from './iter-history-view.js';
```

Replace with:

```js
import { CAPTURE_DELAY_MS, captureToFigma, loadCapture } from './figma-capture.js';
import { barHTML, barFocusSelector } from './shell-bar.js';
import { histHTML } from './iter-history-view.js';
```

**Edit 45: `app/app.js`.** `paintBar` remembers the key only when the focus is INSIDE `#bar`.

Find (exactly once):

```js
  const a0 = document.activeElement;
  const tplFoc = a0 && a0.dataset && a0.dataset.f && bar.contains(a0) && a0.closest('.tpl-ed')
```

Replace with:

```js
  const a0 = document.activeElement;
  const barFocus = a0 && a0 !== document.body && bar.contains(a0) ? barFocusSelector(a0) : null;   // фокус СТОЯВ у смузі: після перемальовки (опит, `load` рамки) повертаємо його на такий самий новий вузол
  const tplFoc = a0 && a0.dataset && a0.dataset.f && bar.contains(a0) && a0.closest('.tpl-ed')
```

**Edit 46: `app/app.js`.** …and restores it only when the focus fell to `body`, to nothing or to a detached node (the rename, template and space handling above run first and are untouched).

Find (exactly once):

```js
  }
  /* Меню рядка ітерації — праворуч від переліку на висоті рядка (`position:fixed`, не обрізається прокруткою `.dd`). */
```

Replace with:

```js
  }
  if (barFocus && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) bar.querySelector(barFocus)?.focus({ preventScroll: true });   // фокус пропав разом зі старим вузлом; чужий фокус (поза смугою) не забираємо
  /* Меню рядка ітерації — праворуч від переліку на висоті рядка (`position:fixed`, не обрізається прокруткою `.dd`). */
```

Run: `node --check app/app.js && node --test tests/shell-bar.test.mjs`, then the live file as above (with the browser, a throwaway `HOME` and `DEAI_HOME`): everything is green except the two base failures. The mutations of this step run the WHOLE `iterations-list` file through the guard `il_guard.py` (Appendix A), because the dot test cannot run alone (it needs the tests before it):

```bash
python3 -B "$MUT/mutate.py" app-bar-repaint-drops-focus app-bar-refocus-steals
```

Expected: both `killed`. Commit (a separate commit of the same plan, subject «fix(shell): the bar keeps keyboard focus when the frame reloads»):

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "fix(shell): the bar keeps keyboard focus when the frame reloads" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/shell-bar.js app/app.js tests/shell-bar.test.mjs tests/live/iterations-list.test.mjs
```

- [ ] **Step 2: Gates**

```bash
node --check app/app.js
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
# Python: the per-group recipe of Task 0 (the whole discover takes ~22 minutes; groups under 9 minutes each, plus bin and app), always `python3 -B`, a throwaway HOME and DEAI_HOME
python3 -B -m unittest tests.test_agent_shell_sw tests.test_agent_http tests.test_agent_routes 2>&1 | tail -3
node --test --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs tests/live/agents-md.test.mjs 2>&1 | grep -E "^# (pass|fail)"
# the whole live suite: FILE BY FILE (one file per command, a fresh throwaway HOME and DEAI_HOME for each), once on the pre-A3 export and once on this tree
for f in tests/live/*.test.mjs; do node --test --import ./tests/live/_env.mjs "$f" 2>&1 | grep -E "^# (pass|fail)|^not ok"; done
grep -rn "/Users/\|/home/" app/agent-*.js app/agent-mode.css tests/agent-*.test.mjs tests/live/_agent-kit.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs tests/test_agent_shell_sw.py | wc -l
git status --short
```

Expected: no syntax error; unit `# tests 4562`, `# pass 4562`, `# fail 0` (measured at the end of A3; the count moves with the repository); Python `OK`; live `# fail 0` for the three named files: `agent-mode` runs 37 tests (the 36 numbered ones and the guard), `agent-shell` 2, and `agents-md` is the neighbour that owns the old `.agm` classes and must stay green; the path count is `0`; the status shows only files that are not part of this plan.

**The whole live suite: method and the known pre-existing failures.** The suite is run FILE BY FILE (a fresh `HOME` and `DEAI_HOME` per file, files one after another, never in parallel), once on an export of the pre-A3 base and once on this tree. The criterion is NO pass-to-fail change between the two. A file that fails only with A3 is re-run ALONE, twice, on both trees: if it fails the same way on both, it is pre-existing. Measured at the end of A3 (141 files with A3, 139 on the base), the files that fail on BOTH trees are an environment- or flake-related set of 20: `canvas`, `commenter-shot-local`, `comments-panel`, `flow-comments`, `flow-edits`, `flow-mode`, `flow-walk`, `gitlab-pull-older`, `island-wave4`, `iterations-list`, `pin-click-scroll`, `pin-tools`, `publish-not-task-link`, `settings-nav`, `spaces`, `tabs`, `tasks-home`, `teams-mute`, `update-apply`, `update`. Findings that were checked one by one:
- `comments-panel`: 0 of 37 on both trees (the base times out): the boot cannot find `#hud [data-act="comments"]`, the suite is out of sync with the island.
- `aim-polish` test 6 (the aim in «Флоу»): fails the same way on both when run alone, twice (the wait for the aim at the same step).
- `iterations-list`: «екран «Задачі»: картки без ідентифікаторів» and «історія: меню рядка → панель…» fail on both, and the dot-in-preview test depends on the tests before it (an order dependency that also fails alone on the base). The one failure that WAS A3-only, the focus lost on the dot, is the pre-existing race fixed in Step 1b; after it the file has exactly the two base failures.
- `tabs` test 7 fails on both.
- `flow-mode` and `pin-tools` differ by flaky tests (the base had more failures, never fewer).
Any other difference is a finding to report, not to retry away.

- [ ] **Step 2b: Hand checks before the release (BLOCKING)**

The model alias `fable` stays in `MODELS`. Before the release a person confirms it with the real `claude` (`claude --model fable`, one short turn, by hand — never from a test). If it fails, remove `fable` from `MODELS` and from the model-menu test before the release. When `config.model` is null the model button shows only «Модель» (no «за замовчуванням»: `default` cannot be set through the route).

Hand checks that stay OPEN after the A3 gates (none of them blocks the A3 commit; the first one blocks nothing but is the only claim of Task 1 without a live proof):
- A live check that a FRAMED `/app/` under an ACTIVE service worker gets no token was never written. Task 1 proves the two halves separately (`pwa`: the worker does not intercept frame navigations; `test_agent_shell_sw.py`: the server withholds the token from every other `Dest`), and the live test 1 of `agent-shell` proves that a normal reload keeps the token, but no test puts the shell into an `iframe` while the worker is active. The assumption behind `sw.js` (the browser gives `FetchEvent.request.destination` as `iframe`, `frame`, `object` or `embed` for those navigations) is therefore a hand check in a real browser.
- IME: composition in the composer with a real input method (Ukrainian or any other); Playwright cannot type through an IME.
- With the real `claude`: open «Тут» once and send a turn; make the permission bridge unreachable (for example restart the canvas in the middle of a turn) and see «Deai не зміг запитати вас про дозвіл» (J4 was verified only on the A2 event shape).
- Scroll position after reopening the panel in Safari/WebKit (live test 22 relies on Chromium keeping `scrollTop` across `hidden`).
- Status segment with 99 in all three badges: 2 px over the panel (the known limit of J2); the badge counts under a search follow the filter by decision; the «Готові» tab shows an inert fold toggle.
- Owner decisions from the final review, none implemented: the «taken by the canvas agent» mark on cards (spec A8a; its visual form needs a prototype), error lines instead of cards, the round «↑ N» send button against the prototype, the «Готово» line, the shimmer.

- [ ] **Step 3: Hand-off to A4**

Plan A4 starts from this commit. It relies on: the controller without `prefill` (A4 adds it), the `agent-mode.css` queue block, `_agent-kit.mjs` (`boot`, `openInside`, `openInsideRaw`, `addPin`, `persisted`, `batchOf`, `goTask`), the live port band `40000`–`40999` being taken, and the following changes of round 2 (A4 must follow them):
- the client option `reloadToken` is gone: `createClient({ …, onStale })`; token recovery is a page reload behind the toast «Оновити сторінку» (the shell's `agmStale`), there is no automatic reload and no second request after a `403 ui-token`;
- `createAgentMode({ …, key, snapMark, openedChats })`: the controller is keyed `space|task` and `init()` is a bounded retry (it resolves after the first successful read or after `INIT_TRIES` failures);
- the runtime card is the controller's `bodyHTML()` in place of the chat; `runtimeRowHTML(snapshot)` takes the A1 snapshot plus the A2 `busy` and has the buttons `rt-copy` (login command) and `rt-recheck` only — there is no `rt-install`, no `runtime/install` route, no install polling, no `every` option of `createAgentMode` and no adapter or node row (carry-over 3, 4, 10 are obsolete, so A4's Settings must not add any); `app.js` handles `rt-copy` with `frCopy`, so A4 reuses that helper and needs no second copy handler for the login command; the card marks the test seam with `data-seam` only;
- the chat model has no `title` event or field and no `options` list: `chat.config` is `{sessionId, model, mode, effort, held, pending}`; the model table (`MODELS`, `EFFORTS`) and the UI modes (`UI_MODES`: `manual`, `acceptEdits`, `plan`, `auto`) live in `agent-views.js`; there is no fast mode anywhere — A4's Settings defaults come from the same table;
- `chat.usage` is `{used, size, cost, rate}`, the `turnEnd` row stores `usage`, `cost`, `denials`, `contextWindow` and `chat.commands` holds the command list: all stored, none drawn — A4's context ring and the `/compact` popover read them; `chat.closedReason` and the quiet `task-moved` reopen are in the controller;
- `createAgentMode` takes `warn` and `warned` (the one `console.warn` per page load for the seam) and keeps the `pending` cards of the chats row (`seedPending`): A4's background ask can read the same list for tasks that are not open;
- the question card sends `answers` in the A1 `build_answers` shape (`question_N`, `question_N_custom`, original option labels) and `answersComplete` gates the send; the permission card has no «Завжди» for `ExitPlanMode` and when `truncated` or `overflow`;
- the live suite drives the fake `claude` (`FAKE(scenario)` in `_agent-kit.mjs` builds `DEAI_AGENT_CLAUDE_CMD` from `scenarios.py`), `DEAI_AGENT_RUNTIME_FAKE` drives the runtime state, and `guardRealDeai()` is the LAST test of each A3 live file (A4's files already do this); `fixture.mjs` now starts every live server with `DEAI_AGENT_RUNTIME_FAKE=no-claude` unless the test sets a seam (no real `claude` runs in any live test; without it the offer «Підключити агента» covers existing tests);
- `triggerHTML(id, label, held, extra)` has a fourth parameter, `waysHTML({ way })` has no readiness input, `statusHTML` takes `counts` for the DS badges.
- re-review changes the A4 can rely on (round 5): a menu pick BEFORE the first send (no open stream) now reloads the chats and re-seeds `chat.config` from the fresh row, so the buttons show the pick (the `config` route answers only `{held}`; with a stream open the `config` event does it, no double apply); `closed {reason:"deleted"}` for the current chat takes the F-3 `lostChat()` path (chats reloaded, `chatId` cleared, stream closed, no text) and `task-moved` stays the quiet re-open; concurrent re-open triggers produce ONE `chat open` POST (`opening` set, a failed `open` is still retried); a pre-turn `process` failure shows ONE alert (the crash card with «Перезапустити» absorbs the standalone `error process` row; `gone` keeps its standalone row with «Видалити»). `chatHTML` renders nothing for the absorbed row, so A4 code that walks `chat.rows` must not assume every `error` row is drawn.
- round 6 (implementation reviews), A4 can rely on:
  - client: no `token()` getter on it (the token never leaves the client); a `200` without JSON is `AgentError(status, "bad-body")`; the stream's retry has a park generation, so a probe in flight cannot reopen a parked stream.
  - controller: `waying` serialises the way switch (an ignored click repaints the head), and sends go only while the way is «Тут»; `dead` (a stale token) covers a `403 ui-token` on any route, on the first read and, through `swallow`, on a batch-only read; `leadHTML()` is `""` until `loaded`; `startRuntime` applies the runtime whenever it arrives, and `loaded` does not wait for it; what was sent is cut off the START of the field (`startsWith` plus slice), text typed meanwhile stays; «Перезапустити» is guarded by `opening` and marks the chat opened only after success; `init` stops its retries on `dead`; the chat's `state` comes back from the chats row after `reset` unless a `state` or `closed` event was seen (`stateSeen`).
  - shell: `agmDispatch` is the one action path, called by the delegated click (menu items skipped) and by the menus' `onSelect`; `agmDrafts` (memory only, not saved while a send is in flight, deleted with the task); `agmFocusKey`/`agmRefocus`; `agcFail = !loaded() && hostWanted()`; the delete confirmation is bound to the controller and the chat; `tabForSearch`/`agmSearchTab` move the tab for a search typed under «Чат»; the status-bar padding tokens; the composer repaint is deferred while a composer menu is open or a composition runs, and the `toggle` listener flushes it.
  - `answerOf` drops `Cc`/`Cf` characters like the server's `clean_text`; `sw.js` skips frame navigations; `bridgeDenied` (the failed-tool row with the bridge's denial text) and the line `agmBridgeDenied`; `barFocusSelector` in `shell-bar.js`.
  - live `agent-mode` tests 1 to 37 (36 numbered plus the guard) and `iterations-list` with the focus test; the mutation table has 306 rows.

## Self-review

**Spec A7 coverage.** Panel head with ways tabs before search and close — Tasks 6, 8, 10. Status segment with DS badges — Tasks 6, 8. Chat (pin rows, minimal rendering, «Працює…» with shimmer and activity, «Деталі», permission card, per-pin results, error cards) — Tasks 3, 5, 6, 7. Docked composer (chips with ×, the DS field, «↑ N» inside the send button, Stop beside send, send queues, config menus from the `config` event (the Deai-side model table, UI modes and efforts), the «Авто» mark, the held value «з наступного ходу») — Tasks 6, 9, 10. «Зовні» unchanged — Tasks 8, 10, live test 4. Hover popover and addressee untouched; «Додати» on an agent pin joins the batch — Tasks 9, 10, live test 9. The runtime card in place of the chat with the login command and its copy button — Tasks 6, 9, live test 10. Strings — Task 2.

**Review findings, round 1.** F1 Task 6 (option shape in the view and in the fixture) · F2 Task 6 · F3 Task 9 · F4 Task 5 · F5 Task 7 (`agc-`) · F6 Task 11 (`boot`) · F7 Tasks 7, 10 · F8 Task 10 · F9 Task 9 · F12 Task 10, live test 7 · F13 Tasks 3, 6, 8, 9, 10 · F15 Tasks 3, 4, 9 · F16 superseded by B1 · F18 Task 9 (a unit test and a mutation row per route) · F19 Task 6 · F20 Tasks 2, 6, 10 · F22 live test 6 · F23 the nine constants · F24 `openInside`. Settings (F10), background ask (F11), update-busy (F14), the full live suite (F17), the release (F21) and the port band of A4 are in plan A4.

**Review findings, round 2.** B1 Tasks 4, 9, 10, live test 5 (`onStale`, the toast, no auto-reload, rows `client-stale-*`, `mode-stale-*`, `app-stale-*`) · I1 Tasks 9, 10, live test 8 (`space|task`) · I2 Tasks 8, 10, live test 11 (`tabOfKey`, `agmFocusTab`) · I3 Tasks 3, 5, 10 (`partsFor`, unique radio names, snapshot and restore, live test 3) · I4 Task 9 (plain `runtime` polling plus one `fresh=1`, `Promise.allSettled` first read) · I5–I7 the validation (`TIMEOUT` is not a kill, own-group kill, orphan report, restore at exit) · I8 Tasks 6, 3 (no `error.text`, raw titles, `own()` lookups, negative assertions) · I9 Tasks 6, 8, 10 (Авто mark, login card and copy button, badges, limit and billing text, held mark) · I10 Tasks 3, 9 · I11 Tasks 6, 9, live tests 10 and 12 · M1–M5 accepted and done where they touch this plan · M6 is a hand check of A4 · M7 Task 4 (parking of the stream) · carry-over 1–6 and 8–10 as noted in Tasks 0, 1, 6, 9.

**Review round 3 (11.12): adjustment to the implemented stream-json A1 (94b7aa62) and the A2 plan (6a8c14d5).** The ACP adapter, node and install rows are gone; the runtime card reads the A1 snapshot plus `busy`; the menus follow the A2 `config` event; permission cards use the A1 option strings and `full`/`truncated`/`overflow`; question cards send `answers` in the A1 shape; the chat is rebuilt from the A2 journal and the `pending` list of the chats row; all A1 error kinds plus `task-missing` have human sentences; `closed task-moved` reopens quietly; the fake `claude` and the two seams replace the fake ACP agent; the live suite (carry-over 15) first stops the shared fixture from running a real `claude`, then runs against the fake one. Where A2 and the spec differ on the wire A2 wins; on UX the spec wins (rows in Appendix A: every new guard has one).

**Review round 5 (14.12): re-review decisions.** I-1 Task 9 (menu pick before the first send reloads the chats and re-seeds the config; row `mode-config-pick-not-reflected`) · I-2 Task 9 (row `mode-reopen-twice`) · M-1 Tasks 5, 6 (one alert for a pre-turn `process` failure; row `model-pre-turn-process-error-twice`) · M-2 Task 9 (`closed deleted` takes the lost-chat path; row `mode-deleted-close-ignored`) · M-3 Task 0 Step 4 (port band checked by fact).

**Review round 4 (11.12): fresh review decisions.** F-1 one alert for a failure before the turn (`dup` turn-end row); F-2 menus visible before the first `config` event (seeded from the chat row, or empty for a task with no chat; the first menu open creates the chat once); F-3 a lost chat resets the panel, a `busy` delete keeps everything; F-4 replay causes no reload and live reloads coalesce; F-5 `!== undefined` seam default and a throwaway `DEAI_HOME` for servers without isolation (`HOME` untouched); F-6 a `claude` shim first on every fixture server's `PATH` proves the guard without running the real `claude`; F-7 fresh chats before seeding; F-8 `chat open` marked only after success; F-9 model button «Модель» when null, `fable` hand check before release; F-10 note only; F-11 raw-free runtime card; F-13 Task 0 by facts. A2 Task 7 adds `409 updating` on send: mapped into the generic route-error path (`ROUTE_ERRORS`), so the text stays in the field and nothing enters the history.

**Review round 6 (implementation reviews, 11–14.12).** Task 1 I-1 and M-2 (the worker skips frame navigations, the docstring and the comment of `_app_shell`) · Task 3 M-1 (the purity guard of the chat model) · Task 4 I-1, M-3, M-4 (park generation of the reconnect probe, `bad-body`, no `token()`) · Task 5 M-1 (`answerOf` cleans `Cc`/`Cf` like `clean_text`) · Task 9 F1–F8 (no stream after the way flipped, serialised way and sends, newest batch wins, a failed re-read after an accepted POST is no failure, guarded restart, a stale token is final, chat state from the row after `reset`) · Task 9b G1–G3 (an ignored way click repaints the head, `swallow` makes a stale token on a batch-only read final, `closed` counts as a seen state) · Task 10 Phase A (A-I3 the first read does not wait for the runtime, `leadHTML` empty until loaded; A-M3 a stale token on the first read; A-M4 only the sent prefix leaves the field) and the keyboard-menu fix (`agmDispatch` and the menus' `onSelect`) · Task 10 Phase C (C-I1 the bound delete confirmation, C-I2 drafts, C-I4 focus, C-M1, C-M2, C-M3b, C-M5, the gap tests, live tests 17–34) · H1–H4 (test 28's own home, no draft while sending, drafts deleted with the task, a killing row or a hand check for every gap test) · J1–J5 (the open-menu deferral with its natural-trigger test 35, the status bar fits, search from «Чат», the bridge-denial line, dead CSS removed with the reverse check) · the bar-focus gate finding (Task 12 Step 1b, a pre-existing bug).

**M-6 (accepted, a note).** The «три агенти» copy is tied to the A2 limit constant, 3 (agents at once); the string and the constant must change together.

**Two nits left from the Task 4 delta check (accepted, no change).** (1) The title of the I-2 test («…a failed open is retried») promises more than the test does: only F-8's own test and its row `mode-open-marked-before-success` cover the retry after a failed `open`; the I-2 row `mode-reopen-twice` covers the single `open`. (2) An `auth`, `limit` or `billing` error with `state: error` and no `turn start` before it could give two alerts (the error row and the turn-end row); the runner emits those errors only inside a started turn, so it cannot happen with the real runner, and the one pre-turn case that does exist, a `process` failure, is absorbed into the crash card.

**Spec deviations.** The spec names `agent-chat-view.js` and `agent-composer.js`; this plan keeps one pure `agent-views.js` because the chat, the composer and the cards share their helpers. The spec's «send button beside a badge» in the prototype notes is superseded by the spec text: the count is INSIDE the button. Built differently from the spec, or not built (all recorded in Step 2b as owner decisions or hand checks): the mark «taken by the canvas agent» on cards (A8a) is not drawn; errors are lines in the chat, not cards; the send button is not round (the count is inside it, as the spec text says); the runtime row's «newer claude» warning belongs to A4 Settings; the status segment uses tighter padding tokens than the DS default so that three badges fit the panel; a search typed under «Чат» switches the status tab (a decision of the final review, the spec is silent); the unsent draft is kept in page memory across Overview and task switches, but not while it is being sent (the spec is silent); the bridge's denial gets its own visible line outside «Деталі» (A8: «the chat shows it»); the shell token is withheld from framed shells by `sw.js` skipping frame navigations plus `X-Frame-Options`, not by the frame's `Dest` alone (spec A3, reworded). One guard has two protectors by design: the task switch drops the controller explicitly (`resetPerTaskState`) AND `agmEnsure` drops one whose key differs; the row `app-controller-survives-task-switch` removes both together (either alone is invisible to the user).

## Appendix A: Mutation script and table

Save the first block below as `$MUT/mutate.py` and the second as `$MUT/il_guard.py` (copy both verbatim; the script finds the guard next to itself, so no local path is written into it) and run `mutate.py` from the repository root. The table after the blocks is generated from the script (306 rows, one per `MUTATIONS` entry, in the script's order). It replaces one fragment (a row may name several, removed together when two guards protect one thing) in a file, runs the named test command with a throw-away `HOME` and `DEAI_HOME` in its OWN process group, expects a red result and restores the file (also at exit, on Ctrl-C and on SIGTERM). Results: `killed`; `SURVIVED` (a missing test); `BAD-ANCHOR` (the fragment does not match exactly once); `TIMEOUT` (the run was killed by its own PID group after a limit: a hang is NOT a kill, I7; `HANG_IS_RED` is the explicit, normally empty, exception list). At the end it lists the orphaned (parent pid 1) `serve.py`, `fake_claude.py`, Chromium and SIGTERM-ignoring processes that appeared during the run. The live rows (`app-*`, the CSS host rules) need Chromium and take up to a minute each. No pattern kill is ever used.

````python
"""Мутаційний прогін плану A3 (поза деревом репо): `python3 -B mutate.py <імʼя…|all>`, з кореня зібраного дерева. Кожна мутація ЗАМІНЮЄ один фрагмент у файлі, ганяє вказаний тест,
очікує ПАДІННЯ й повертає файл назад. Результат: `killed` (тест червоний), `SURVIVED` (зелений: охоронець фіктивний → дописати тест, не ослабляти мутацію),
`BAD-ANCHOR` (фрагмент знайдено не рівно один раз), `TIMEOUT` (тест завис або не вклався в ліміт: лічиться ЗА ПРОВАЛ, червоним його робить лише `HANG_IS_RED` — рядок,
де зависання І Є очікуваним падінням). Код виходу ненульовий, коли хоч один рядок не `killed` або лишилися осиротілі процеси."""
import atexit
import os
import shutil
import signal
import subprocess
import sys
import tempfile

LIMIT_S = 120
HANG_IS_RED = set()          # імена рядків, де завислий тест є червоним: зараз порожньо (кожен рядок падає сам)


def U(name): return ['node', '--test', f'tests/{name}.test.mjs']
def L(n): return ['node', '--test', '--import', './tests/live/_env.mjs', '--test-name-pattern', f'^{n}:', 'tests/live/agent-mode.test.mjs']


IL = ['python3', '-B', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'il_guard.py')]   # весь файл; червоні лише наші тести (два тести бази ігноруються)
PYT = ['python3', '-B', '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_agent_shell_sw.py']
MUTATIONS = {
    'render-text-unescaped': ('app/agent-render.js', 'return esc(raw).replace(', 'return raw.replace(', U('agent-render')),
    'render-inline-code-unescaped': ('app/agent-render.js', '<code class="agc-code">${esc(raw.slice(tick + 1, end))}</code>', '<code class="agc-code">${raw.slice(tick + 1, end)}</code>', U('agent-render')),
    'render-link-becomes-anchor': ('app/agent-render.js', '=> `${label} (${url})`', '=> `<a href="${url}">${label}</a>`', U('agent-render')),
    'render-block-unescaped': ('app/agent-render.js', '<pre class="agc-pre"><code>${esc(m ? m[1] : block.replace(/^```|```$/g, ""))}</code></pre>', '<pre class="agc-pre"><code>${m ? m[1] : block}</code></pre>', U('agent-render')),
    'model-not-pure': ('app/agent-chat-model.js', 'const arr = (x) =>', 'const _dom = () => document.body; const arr = (x) =>', U('agent-chat-model')),
    'model-state-seen-missing': ('app/agent-chat-model.js', 'case "state": chat.stateSeen = true; chat.state', 'case "state": chat.state', U('agent-chat-model')),
    'model-closed-not-seen': ('app/agent-chat-model.js', 'case "closed": chat.stateSeen = true; chat.state', 'case "closed": chat.state', U('agent-chat-model')),
    'model-text-not-merged': ('app/agent-chat-model.js', 'last.id === ev.id && ev.id', 'false', U('agent-chat-model')),
    'model-tool-duplicates': ('app/agent-chat-model.js', 'if (row) Object.assign', 'if (false) Object.assign', U('agent-chat-model')),
    'model-ask-never-closes': ('app/agent-chat-model.js', 'if (row) row.answered', 'if (false) row.answered', U('agent-chat-model')),
    'model-send-ignores-runtime': ('app/agent-chat-model.js', '!!ready && (', 'true && (', U('agent-chat-model')),
    'model-batch-pin-counts-waiting': ('app/agent-chat-model.js', 'arr(batch.pending).includes(pinId) ||', '', U('agent-chat-model')),
    'model-asks-include-current': ('app/agent-chat-model.js', '.filter((k) => k !== cur)', '.filter(() => true)', U('agent-chat-model')),
    'model-error-shown-twice': ('app/agent-chat-model.js', 'if (chat.turnOpen) chat.pendingError = e;', 'if (false) chat.pendingError = e;', U('agent-chat-model')),
    'model-silent-not-dismissed': ('app/agent-chat-model.js', 'r.dismissed = true;', '', U('agent-chat-model')),
    'model-details-not-merged': ('app/agent-chat-model.js', 'if (last && last.kind === "details") last.rows.push(r);', 'if (false) last.rows.push(r);', U('agent-chat-model')),
    'model-activity-ignores-open-tool': ('app/agent-chat-model.js', 'if (r.kind === "tool" && r.status === "in_progress") return', 'if (r.kind === "tool" && false) return', U('agent-chat-model')),
    'model-crash-never': ('app/agent-chat-model.js', 'chat.state === "error"', 'false', U('agent-chat-model')),
    'model-reset-keeps-rows': ('app/agent-chat-model.js', 'Object.assign(chat, newChat(), { gap: true, config: chat.config })', 'chat', U('agent-chat-model')),
    'answers-custom-into-main-key': ('app/agent-answers.js', 'if (text) out[key + "_custom"] = text;', 'if (text) out[key] = text;', U('agent-answers')),
    'answers-unselected-sent': ('app/agent-answers.js', 'if (sel.length && !(text && !multi)) out[key] = multi ? sel : sel[0];', 'out[key] = multi ? sel : sel[0];', U('agent-answers')),
    'client-token-not-sent': ('app/agent-client.js', 'const headers = { "X-Deai-UI": token || "" };', 'const headers = {};', U('agent-client')),
    'client-never-retries': ('app/agent-client.js', 'if (res.status === 403 && data && data.error === "ui-token") {', 'if (false) {', U('agent-client')),
    'client-stream-no-token': ('app/agent-client.js', '&token=${encodeURIComponent(token || "")}', '', U('agent-client')),
    'client-reconnect-unbounded': ('app/agent-client.js', 'if (tries >= MAX_RECONNECTS) {', 'if (false) {', U('agent-client')),
    'client-reconnect-no-local-reset': ('app/agent-client.js', '          emit({ type: "reset", local: true });\n          open();\n        }, delay);', '          open();\n        }, delay);', U('agent-client')),
    'client-reconnect-no-backoff-cap': ('app/agent-client.js', 'Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** tries)', 'BACKOFF_BASE_MS * 2 ** tries', U('agent-client')),
    'client-reconnect-on-connecting': ('app/agent-client.js', 'if (closed || es.readyState !== 2) return;', 'if (closed) return;', U('agent-client')),
    'client-close-keeps-timer': ('app/agent-client.js', 'if (timer != null) clearTimer(timer);', '', U('agent-client')),
    'views-bypass-offered': ('app/agent-views.js', 'Object.freeze(["manual", "acceptEdits", "plan", "auto"]);', 'Object.freeze(["manual", "acceptEdits", "plan", "auto", "bypassPermissions"]);', U('agent-views')),
    'views-perm-offers-unrequested': ('app/agent-views.js', 'typeof k === "string" && Object.hasOwn(BUTTON_KINDS, k) && !(noAlways', 'typeof k === "string" && true && !(noAlways', U('agent-views')),
    'views-truncated-offers-always': ('app/agent-views.js', 'const noAlways = row.tool === "ExitPlanMode" || long || row.overflow === true;', 'const noAlways = row.tool === "ExitPlanMode" || row.overflow === true;', U('agent-views')),
    'views-full-unescaped': ('app/agent-views.js', '${esc(row.full)}', '${row.full}', U('agent-views')),
    'views-truncated-no-expander': ('app/agent-views.js', 'const long = row.truncated === true && typeof row.full === "string";', 'const long = false;', U('agent-views')),
    'views-ask-label-unescaped': ('app/agent-views.js', '<legend>${esc(q.label)}</legend>', '<legend>${q.label}</legend>', U('agent-views')),
    'views-user-text-unescaped': ('app/agent-views.js', '<div class="agc-user">${esc(row.text)}</div>', '<div class="agc-user">${row.text}</div>', U('agent-views')),
    'views-folded-tool-shown': ('app/agent-views.js', 'filter((r) => !(r.kind === "tool" && r.fold))', 'filter(() => true)', U('agent-views')),
    'views-stop-missing-while-running': ('app/agent-views.js', 'const stop = running ?', 'const stop = false ?', U('agent-views')),
    'views-placeholder-returns': ('app/agent-views.js', '\n    .replace(` placeholder="${esc(label)}"`, "");', ';', U('agent-views')),
    'views-config-reads-wrong-field': ('app/agent-views.js', 'const cur = cfg[key] ?? null;', 'const cur = cfg[key + "X"] ?? null;', U('agent-views')),
    'views-held-ignored': ('app/agent-views.js', 'const value = held ?? pend ?? cur;', 'const value = pend ?? cur;', U('agent-views')),
    'views-retry-for-every-pin': ('app/agent-views.js', 'const again = r === "back" ?', 'const again = r ?', U('agent-views')),
    'views-silent-buttons-stay': ('app/agent-views.js', 'const acts = row.dismissed ? ""', 'const acts = false ? ""', U('agent-views')),
    'views-crash-card-missing': ('app/agent-views.js', 'if (crash) out.push(crashCardHTML());', '', U('agent-views')),
    'views-working-line-missing': ('app/agent-views.js', 'if (chat.turnOpen) out.push(workingHTML(activity(chat)));', '', U('agent-views')),
    'views-chip-cannot-remove': ('app/agent-views.js', 'data-agm-act="batch-remove"', 'data-agm-act="noop"', U('agent-views')),
    'views-queue-count-missing': ('app/agent-views.js', '${esc(tr("agmQueueNext", n))}', '', U('agent-views')),
    'css-literal-color': ('app/agent-mode.css', '.agc-rt__ver{color:var(--ds-fg-3)', '.agc-rt__ver{color:#0a0', U('agent-mode-css')),
    'css-rule-missing': ('app/agent-mode.css', '.agc-q-row{', '.agc-q-rowx{', U('agent-mode-css')),
    'css-not-linked': ('app/index.html', '<link rel="stylesheet" href="agent-mode.css">', '', U('agent-mode-css')),
    'css-motion-literal': ('app/agent-mode.css', 'animation:agc-shimmer calc(var(--ds-d-4)*5) linear infinite', 'animation:agc-shimmer 2s linear infinite', U('agent-mode-css')),
    'mode-streams-while-not-ready': ('app/agent-mode.js', 'st.way === "inside" && ready() && st.chatId && !st.stop && !st.opening) openStream(fresh); }', 'st.way === "inside" && st.chatId && !st.stop && !st.opening) openStream(fresh); }', U('agent-mode')),
    'mode-send-skips-chat-create': ('app/agent-mode.js', '        await ensureChat();\n        if (!st.stop) await openStream();', '        if (!st.stop) await openStream();', U('agent-mode')),
    'mode-chat-id-is-the-row': ('app/agent-mode.js', 'st.chatId = r.chat.id;', 'st.chatId = r.chat;', U('agent-mode')),
    'mode-text-not-cleared': ('app/agent-mode.js', 'if (name === "send" && st.text.startsWith(text)) st.text = st.text.slice(text.length).replace(/^\\s+/, "");', '', U('agent-mode')),
    'mode-error-swallowed': ('app/agent-mode.js', 'st.error = (e && e.code) || "error";', 'st.error = null;', U('agent-mode')),
    'mode-way-keeps-stream': ('app/agent-mode.js', 'else closeStream();', 'else {}', U('agent-mode')),
    'mode-turn-no-reload': ('app/agent-mode.js', 'new Set(["turn", "reset", "history"])', 'new Set(["reset", "history"])', U('agent-mode')),
    'mode-dispose-leaks-stream': ('app/agent-mode.js', 'dispose() { disposed = true; closeStream();', 'dispose() { disposed = true;', U('agent-mode')),
    'mode-paints-after-dispose': ('app/agent-mode.js', 'if (!disposed) { try { onChange(parts); }', 'if (true) { try { onChange(parts); }', U('agent-mode')),
    'mode-perm-wrong-field': ('app/agent-mode.js', 'option: data.option }', 'option: data.request }', U('agent-mode')),
    'mode-cansend-ignored': ('app/agent-mode.js', 'if (name === "send" && !canSend(', 'if (false && !canSend(', U('agent-mode')),
    'mode-retry-skips-batch-add': ('app/agent-mode.js', 'if (name === "retry") await client.taskPost(task, "batch", { add: [data.pin] });', '', U('agent-mode')),
    'mode-restart-no-open': ('app/agent-mode.js', 'try { await client.taskPost(task, "chat", { action: "open", chat: id }); } finally { opening.delete(id); }', 'try { } finally { opening.delete(id); }', U('agent-mode')),
    'mode-cancel-wrong-route': ('app/agent-mode.js', 'case "cancel": await client.taskPost(task, "cancel", {});', 'case "cancel": await client.taskPost(task, "queue", {});', U('agent-mode')),
    'mode-queue-cancel-payload': ('app/agent-mode.js', 'await client.taskPost(task, "queue", { cancel: true });', 'await client.taskPost(task, "queue", {});', U('agent-mode')),
    'mode-answers-dropped': ('app/agent-mode.js', 'answers: data.answers || {} }', 'answers: {} }', U('agent-mode')),
    'mode-config-wrong-field': ('app/agent-mode.js', 'configId: data.config', 'configId: data.value', U('agent-mode')),
    'mode-batch-remove-ignores-pin': ('app/agent-mode.js', 'data.ids || (data.pin ? [data.pin] : [])', 'data.ids || []', U('agent-mode')),
    'mode-way-route-no-space': ('app/agent-mode.js', '{ space, way: data.value }', '{ space: "", way: data.value }', U('agent-mode')),
    'mode-batch-sig-constant': ('app/agent-mode.js', 'batchSig: () => sigOf(st.batch),', 'batchSig: () => "",', U('agent-mode')),
    'sources-inbatch-ignored': ('app/agent-sources.js', 'inBatch: source === "pin" && typeof inBatch === "function" && inBatch(c.id) === true,', 'inBatch: false,', U('agent-sources')),
    'panel-counts-include-batch': ('app/flow-edits-view.js', 'const waiting = open.filter((i) => !(i.state === "new" && i.inBatch === true));', 'const waiting = open;', U('flow-edits-view')),
    'panel-clean-with-batch-pins': ('app/flow-edits-view.js', 'counts.shown === 0 ? "clean"', 'counts.open === 0 ? "clean"', U('flow-edits-view')),
    'panel-lead-ignored': ('app/flow-edits-view.js', '${mark}${head}${lead}<button', '${mark}${head}<button', U('flow-edits-view')),
    'panel-status-bar-ignored': ('app/flow-edits-view.js', '${top}${scope}${status}<div class="ag-body">', '${top}${scope}<div class="ag-body">', U('flow-edits-view')),
    'panel-tab-open-shows-working': ('app/flow-edits-view.js', 'queue: s.queue.filter((i) => i.state === "new"), checks: [], orphans: 0, done: [] };', 'queue: s.queue, checks: [], orphans: 0, done: [] };', U('flow-edits-view')),
    'panel-tab-done-stays-folded': ('app/flow-edits-view.js', 'model.forceDone || ui.tab === "done";', 'model.forceDone;', U('flow-edits-view')),
    'panel-tab-work-shows-new': ('app/flow-edits-view.js', 'queue: s.queue.filter((i) => i.state === "working"), checks: [], orphans: 0, done: [] };', 'queue: s.queue, checks: [], orphans: 0, done: [] };', U('flow-edits-view')),
    'app-menu-fires-twice': ('app/app.js', "if (el.closest('.ds-menu')) return;", "", L('7')),
    'app-menu-keyboard-dead': ('app/app.js', "if (menu) attachMenu(trg, menu, { onSelect: ({ item }) => { if (item.dataset.agmAct) agmDispatch(item); } });", "if (menu) attachMenu(trg, menu);", L('31')),
    'app-gate-overview-open': ('app/app.js', "&& mode3() === 'layout';", ';', L('4')),
    'app-cards-render-wipes-host': ('app/app.js', 'renderAgentPanel(agentCards, model, t, agentUi);', 'renderAgentPanel(agentEl, model, t, agentUi);', L('1')),
    'app-host-visible-on-every-tab': ('app/agent-mode.css', '.insp.ag:not([data-agc-tab="chat"]):not([data-agc-fail]) .agc-host{display:none}\n', '', L('4')),
    'app-enter-does-not-send': ('app/app.js', "if (replyKey(e, { enterSends: true }) === 'send') { e.preventDefault(); agm.act('send'); }", "if (replyKey(e, { enterSends: false }) === 'send') { e.preventDefault(); agm.act('send'); }", L('9')),
    'app-send-button-stays-disabled': ('app/app.js', 'if (b && agm) b.disabled = !agm.canSendNow();', 'if (b && agm) b.disabled = true;', L('1')),
    'app-controller-survives-task-switch': ('app/app.js', ['  agmDrop();   // «Тут»: контролер, потік і піни пачки — про попередню задачу\n', '  if (isStale(agm, key)) agmDrop();\n'], ['', ''], L('8')),
    'model-history-reload-ignored': ('app/agent-chat-model.js', 'if (ev.phase === "reload") Object.assign', 'if (false) Object.assign', U('agent-chat-model')),
    'model-reset-drops-config': ('app/agent-chat-model.js', ', config: chat.config });', ' });', U('agent-chat-model')),
    'model-gone-still-crash': ('app/agent-chat-model.js', 'export const crashed = (chat) => chat.state === "error" && !chat.gone;', 'export const crashed = (chat) => chat.state === "error";', U('agent-chat-model')),
    'model-gone-not-cleared': ('app/agent-chat-model.js', 'if (chat.state !== "error") chat.gone = false;', '', U('agent-chat-model')),
    'client-history-event-not-listened': ('app/agent-client.js', '"closed", "history", "reset"]', '"closed", "reset"]', U('agent-client')),
    'views-error-codes-unmapped': ('app/agent-views.js', 'own(ROUTE_ERRORS, code, "agmErrGeneric")', '(ROUTE_ERRORS[code] ?? code)', U('agent-views')),
    'views-gone-no-delete': ('app/agent-views.js', '${row.errKind === "gone" && !row.replay ?', '${false ?', U('agent-views')),
    'views-user-rows-text-missing': ('app/agent-views.js', '<span class="agc-ubr__t">${esc(p.text || "")}</span>', '', U('agent-views')),
    'views-external-tip-missing': ('app/island-agent.js', 'tip: n > 0 ? warn || label : label,', 'tip: label,', U('island-send-model')),
    'mode-send-failure-loses-text': ('app/agent-mode.js', 'await client.taskPost(task, "send", { text, chat: st.chatId });\n        if (name === "send" && st.text.startsWith(text)) st.text = st.text.slice(text.length).replace(/^\\s+/, "");', 'st.text = "";\n        await client.taskPost(task, "send", { text, chat: st.chatId });', U('agent-mode')),
    'mode-double-send': ('app/agent-mode.js', '        if (st.sending || st.waying || st.way !== "inside") return;   //', '        //', U('agent-mode')),
    'mode-queue-back-ignored': ('app/agent-mode.js', 'if (back && typeof back.text === "string" && back.text.trim())', 'if (false)', U('agent-mode')),
    'mode-config-held-ignored': ('app/agent-mode.js', 'if (r && r.held === true && st.chat.config) {', 'if (false) {', U('agent-mode')),
    'mode-poll-unthrottled': ('app/agent-mode.js', ' || now() - st.polledAt < POLL_MIN_MS) return;', ') return;', U('agent-mode')),
    'mode-external-flag-ignored': ('app/agent-mode.js', 'else if (st.batch.external !== ext) changed(["composer"]);', '', U('agent-mode')),
    'mode-reconcile-readds-removed': ('app/agent-mode.js', '      st.known = new Set(ids);\n      if (fresh.length)', '      if (fresh.length)', U('agent-mode')),
    'mode-reconcile-null-snapshot': ('app/agent-mode.js', '      if (!Array.isArray(ids)) return;', '      if (!Array.isArray(ids)) { st.known = new Set(); return; }', U('agent-mode')),
    'mode-reconcile-adds-in-outside': ('app/agent-mode.js', 'if (dead || disposed || st.way !== "inside" || !st.loaded) return;\n      const ids', 'if (dead || disposed || !st.loaded) return;\n      const ids', U('agent-mode')),
    'mode-baseline-missing-on-way': ('app/agent-mode.js', 'if (st.way === "inside") baseline(); else st.known = null;', 'st.known = null;', U('agent-mode')),
    'mode-chat-delete-keeps-stream': ('app/agent-mode.js', 'closeStream(); st.chatId = null; st.chat = newChat();\n        break;', 'st.chatId = null; st.chat = newChat();\n        break;', U('agent-mode')),
    'mode-history-no-reload': ('app/agent-mode.js', 'const RELOAD_BATCH = new Set(["turn", "reset", "history"]);', 'const RELOAD_BATCH = new Set(["turn", "reset"]);', U('agent-mode')),
    'app-reconcile-not-wired': ('app/app.js', '  agmReconcile();   // «Тут»: новий пін агента після перемикання лягає в пачку\n', '', L('9')),
    'shell-token-only-for-document': ('app/serve.py', " or (self.headers.get('Sec-Fetch-Mode') == 'navigate' and self.headers.get('Sec-Fetch-Dest') == 'empty'):", ':', PYT),
    'client-stale-retries': ('app/agent-client.js', '      throw new AgentError(res.status, "ui-token", data);', '      await once(method, url, body);\n      throw new AgentError(res.status, "ui-token", data);', U('agent-client')),
    'client-stale-calls-every-time': ('app/agent-client.js', 'if (!stale) { stale = true;', 'if (true) { stale = true;', U('agent-client')),
    'client-stale-never-calls': ('app/agent-client.js', 'try { onStale(); }', 'try { }', U('agent-client')),
    'client-stream-probe-skipped': ('app/agent-client.js', 'try { await call("GET", machineUrl("runtime?busy=1")); }', 'try { }', U('agent-client')),
    'client-stream-stale-silent': ('app/agent-client.js', 'if (!closed) emit({ type: "stale" }); return; }', 'return; }', U('agent-client')),
    'client-stream-stale-keeps-retrying': ('app/agent-client.js', 'if (!closed) emit({ type: "stale" }); return; }', 'if (!closed) emit({ type: "stale" }); }', U('agent-client')),
    'client-hidden-never-parks': ('app/agent-client.js', 'hiddenTimer = setTimer(park, HIDDEN_PARK_MS);', 'hiddenTimer = null;', U('agent-client')),
    'client-hidden-parks-at_once': ('app/agent-client.js', 'hiddenTimer = setTimer(park, HIDDEN_PARK_MS);', 'hiddenTimer = setTimer(park, 0);', U('agent-client')),
    'client-visible-no-reopen': ('app/agent-client.js', 'if (parked) { parked = false; tries = 0; emit({ type: "reset", local: true }); open(); }', 'if (parked) { parked = false; }', U('agent-client')),
    'client-visible-no-reset': ('app/agent-client.js', 'if (parked) { parked = false; tries = 0; emit({ type: "reset", local: true }); open(); }', 'if (parked) { parked = false; tries = 0; open(); }', U('agent-client')),
    'client-visible-keeps-park-timer': ('app/agent-client.js', 'if (hiddenTimer != null) { clearTimer(hiddenTimer); hiddenTimer = null; }', '', U('agent-client')),
    'client-close-keeps-visibility-listener': ('app/agent-client.js', '        if (doc) doc.removeEventListener("visibilitychange", onVisibility);\n', '', U('agent-client')),
    'model-user-turn-lost': ('app/agent-chat-model.js', 'replay: !!ev.replay, turn: ev.turn || null }', 'replay: !!ev.replay, turn: null }', U('agent-chat-model')),
    'model-parts-all-chat': ('app/agent-chat-model.js', 'CHAT_EVENTS.has(type) ? ["chat"] : []', '["chat"]', U('agent-chat-model')),
    'model-parts-no-composer': ('app/agent-chat-model.js', 'COMPOSER_EVENTS.has(type) ? ["composer"] : []', '[]', U('agent-chat-model')),
    'model-result-key-proto': ('app/agent-chat-model.js', 'Object.hasOwn(RESULT_KEYS, r) ? RESULT_KEYS[r] : null', 'RESULT_KEYS[r] ?? null', U('agent-chat-model')),
    'model-counts-proto': ('app/agent-chat-model.js', 'if (Object.hasOwn(out, v)) out[v] += 1;', 'out[v] += 1;', U('agent-chat-model')),
    'model-answering-not-pending': ('app/agent-chat-model.js', 'if (row.answered !== null) return false; row.answered = "pending"; }', 'if (row.answered !== null) return false; }', U('agent-chat-model')),
    'model-answering-never-reverts': ('app/agent-chat-model.js', '  else if (row.answered === "pending") row.answered = null;\n', '', U('agent-chat-model')),
    'answers-snapshot-ignores-checked': ('app/agent-answers.js', 'if (i.checked) snap[', 'if (true) snap[', U('agent-answers')),
    'answers-restore-no-custom': ('app/agent-answers.js', 'if (c && typeof snap[`${base}|c`] === "string") c.value = snap[`${base}|c`];', '', U('agent-answers')),
    'answers-restore-no-checked': ('app/agent-answers.js', 'if (snap[`${base}|v|${i.value}`] === true) i.checked = true;', '', U('agent-answers')),
    'answers-snapshot-key-no-request': ('app/agent-answers.js', 'for (const fs of card.querySelectorAll(FIELD)) {\n      const base = `${card.dataset.request}|${fs.dataset.key}`;\n      for (const i of fs.querySelectorAll(OPT)) if (i.checked)', 'for (const fs of card.querySelectorAll(FIELD)) {\n      const base = `${fs.dataset.key}`;\n      for (const i of fs.querySelectorAll(OPT)) if (i.checked)', U('agent-answers')),
    'views-error-code-proto': ('app/agent-views.js', 'own(ROUTE_ERRORS, code, "agmErrGeneric")', '(ROUTE_ERRORS[code] || "agmErrGeneric")', U('agent-views')),
    'views-radio-name-shared': ('app/agent-views.js', 'name="agc-q-${esc(row.request)}-${i}"', 'name="agc-q-${i}"', U('agent-views')),
    'views-perm-pending-keeps-buttons': ('app/agent-views.js', 'const buttons = row.answered === "pending" ? ""', 'const buttons = false ? ""', U('agent-views')),
    'views-ask-pending-keeps-buttons': ('app/agent-views.js', 'const acts = row.answered === "pending" ? "" : row.answered ?', 'const acts = false ? "" : row.answered ?', U('agent-views')),
    'views-queue-waitingfor-ignored': ('app/agent-chat-model.js', 'key === "agmQueueTask" && wf ?', 'false ?', U('agent-views')),
    'views-chip-text-uncapped': ('app/agent-views.js', 'const text = short(p.text, 24) || "\\u2026";', 'const text = p.text || "\\u2026";', U('agent-views')),
    'views-auto-marker-missing': ('app/agent-views.js', '`data-agm-mode="${esc(shown ?? "")}" aria-label=', '`aria-label=', U('agent-views')),
    'views-held-marker-missing': ('app/agent-views.js', 'label: later ? `${label} · ${tr("agmAfterTurn")}` : label,', 'label,', U('agent-views')),
    'views-raw-title-in-working': ('app/agent-views.js', 'rawTitle(act.title) ? "" : act.title', 'act.title', U('agent-views')),
    'views-raw-title-in-details': ('app/agent-views.js', 'rawTitle(r.title) || !r.title ?', '!r.title ?', U('agent-views')),
    'views-error-text-shown': ('app/agent-views.js', 'esc(tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol")))', 'esc(row.error.text || tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol")))', U('agent-views')),
    'views-error-kind-proto': ('app/agent-views.js', 'tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol"))', 'tr(ERROR_KEYS[row.error.errKind] || "agmErrProtocol")', U('agent-views')),
    'views-edited-mark-missing': ('app/agent-views.js', '${ctx.edited && ctx.edited.has(p.id) ?', '${false ?', U('agent-views')),
    'views-edited-mark-after-turn': ('app/agent-views.js', 'const mark = chat.turnOpen && edited.length ?', 'const mark = edited.length ?', U('agent-views')),
    'views-edited-mark-on-old-messages': ('app/agent-views.js', 'edited: b === lastUser ? mark : null', 'edited: mark', U('agent-views')),
    'views-login-copy-missing': ('app/agent-views.js', 'const act = (loggedOut ? buttonHTML({ label: tr("agmRtCopyCmd")', 'const act = (false ? buttonHTML({ label: tr("agmRtCopyCmd")', U('agent-views')),
    'views-login-command-missing': ('app/agent-views.js', ' <code class="agc-code">${esc(LOGIN_CMD)}</code>', '', U('agent-views')),
    'views-loadfailed-no-recheck': ('app/agent-views.js', '    + `<div class="agc-card__acts">${buttonHTML({ label: tr("agmRtRecheck"), kind: "line", size: "sm", attrs: \'data-agm-act="rt-recheck"\' })}</div></div>`;\n}', '    + `</div>`;\n}', U('agent-views')),
    'views-limit-billing-generic': ('app/agent-views.js', 'limit: "agmErrLimit", billing: "agmErrBilling",', 'limit: "agmErrProtocol", billing: "agmErrProtocol",', U('agent-views')),
    'views-status-no-badges': ('app/agent-views.js', '{ value: "open", label: tr("agmTabOpen"), badge: counts.open | 0 }', '{ value: "open", label: tr("agmTabOpen") }', U('agent-views')),
    'segment-badge-zero-drawn': ('app/ds-segment.js', '(it.badge ? badgeHTML', '(it.badge != null ? badgeHTML', U('ds-segment')),
    'segment-badge-never': ('app/ds-segment.js', '(it.badge ? badgeHTML({ text: String(it.badge), size: "sm" }) : "")', '""', U('ds-segment')),
    'mode-key-ignored': ('app/agent-mode.js', '!!ctl && ctl.key !== key', '!!ctl && false', U('agent-mode')),
    'mode-load-serial': ('app/agent-mode.js', 'const [chats, batch] = await Promise.allSettled([client.taskGet(task, "chats"), client.taskGet(task, "batch")]);', 'const chats = (await Promise.allSettled([client.taskGet(task, "chats")]))[0];\n    const batch = (await Promise.allSettled([client.taskGet(task, "batch")]))[0];', U('agent-mode')),
    'mode-clears-text-typed-meanwhile': ('app/agent-mode.js', 'if (name === "send" && st.text.startsWith(text)) st.text = st.text.slice(text.length).replace(/^\\s+/, "");', 'if (name === "send") st.text = "";', U('agent-mode')),
    'mode-init-no-retry': ('app/agent-mode.js', 'for (let i = 0; i < INIT_TRIES && !disposed; i++) {', 'for (let i = 0; i < 1 && !disposed; i++) {', U('agent-mode')),
    'mode-load-failure-not-flagged': ('app/agent-mode.js', '          st.loadFailed = true;\n          changed();', '          changed();', U('agent-mode')),
    'mode-recheck-no-reload': ('app/agent-mode.js', 'if (!st.loaded && !st.loading) { st.loading = true; try { st.loadFailed = !(await load(false)); } finally { st.loading = false; } }', '', U('agent-mode')),
    'mode-body-chat-when-not-ready': ('app/agent-mode.js', '      if (!ready()) return (st.runtime || st.loaded ? runtimeRowHTML(st.runtime) : "") + line;\n', '', U('agent-mode')),
    'mode-composer-when-not-ready': ('app/agent-mode.js', 'if (st.way !== "inside" || !usable()) return "";', 'if (st.way !== "inside") return "";', U('agent-mode')),
    'mode-load-failed-hidden': ('app/agent-mode.js', '      if (!st.loaded && st.loadFailed) return loadFailedHTML();', '', U('agent-mode')),
    'mode-stale-ignored': ('app/agent-mode.js', 'if (ev.type === "stale") {', 'if (false) {', U('agent-mode')),
    'mode-stale-keeps-stream': ('app/agent-mode.js', '        dead = true; st.error = "ui-token"; closeStream(); changed(["chat"]);', '        dead = true; st.error = "ui-token"; changed(["chat"]);', U('agent-mode')),
    'mode-reopen-never': ('app/agent-mode.js', 'if (!row || row.live !== "closed" || !row.sessionId || openedChats.has(row.id)) return;', 'return;', U('agent-mode')),
    'mode-reopen-hidden-panel': ('app/agent-mode.js', 'if (disposed || dead || !st.shown || st.way !== "inside"', 'if (disposed || dead || st.way !== "inside"', U('agent-mode')),
    'mode-reopen-other-tab': ('app/agent-mode.js', 'st.tab !== "chat" || !usable()', '!usable()', U('agent-mode')),
    'mode-card-not-pending': ('app/agent-mode.js', '        markAnswering(st.chat, card, data.request);\n        changed(["chat"]);\n', '        changed(["chat"]);\n', U('agent-mode')),
    'mode-card-double-click': ('app/agent-mode.js', '        if (row && row.answered !== null) return;\n', '', U('agent-mode')),
    'mode-card-notfound-failure': ('app/agent-mode.js', 'if (card && e && e.code === "not-found") return;', '', U('agent-mode')),
    'mode-card-failed-stays-pending': ('app/agent-mode.js', '      if (card && failed) markAnswering(st.chat, card, data.request, false);\n', '', U('agent-mode')),
    'mode-reconcile-ignores-snapshot-mark': ('app/agent-mode.js', '(typeof snapMark === "function" && snapMark() === mark0 ? null : openPins())', 'openPins()', U('agent-mode')),
    'mode-tab-unchecked': ('app/agent-mode.js', 'TABS.has(data.value) ? data.value : "chat"', 'data.value', U('agent-mode')),
    'mode-edited-not-in-sig': ('app/agent-mode.js', ', e: b.edited }', ' }', U('agent-mode')),
    'mode-waitingfor-not-in-sig': ('app/agent-mode.js', ', x.waitingFor || null]', ']', U('agent-mode')),
    'sw-frame-navigation-intercepted': ('app/sw.js', '  if (["iframe", "frame", "object", "embed"].includes(req.destination)) return;', '', U('pwa')),
    'shell-token-for-any-navigate': ('app/serve.py', " and self.headers.get('Sec-Fetch-Dest') == 'empty'):", '):', PYT),
    'app-host-hidden-on-load-failure': ('app/agent-mode.css', ':not([data-agc-tab="chat"]):not([data-agc-fail]) .agc-host{display:none}', ':not([data-agc-tab="chat"]) .agc-host{display:none}', L('12')),
    'app-chat-repaint-forgets-answers': ('app/app.js', '  restoreAsks(el, picked);\n', '', L('3')),
    'app-stale-no-toast': ('app/app.js', 'onAction: () => location.reload(),', 'onAction: () => {},', L('5')),
    'app-stale-auto-reloads': ('app/app.js', 'function agmStale() {', 'function agmStale() { setTimeout(() => location.reload(), 300);', L('5')),
    'app-focus-no-tab': ('app/app.js', '  agmFocusTab(focus, scope);   // «Тут»: картка фокусу чи скоупу лежить під вкладкою смуги статусів — перемикаємо на неї, щоб її було видно\n', '', L('11')),
    'model-pre-turn-error-twice': ('app/agent-chat-model.js', 'const dup = !!(err && !had && last && last.kind === "error" && last.errKind === err.errKind);', 'const dup = false;', U('agent-views')),
    'views-dup-row-rendered': ('app/agent-views.js', 'case "turnEnd": return row.dup ? "" : turnEndHTML(row, ctx.userRow);', 'case "turnEnd": return turnEndHTML(row, ctx.userRow);', U('agent-views')),
    'views-null-mode-invented': ('app/agent-views.js', 'const shown = mode.value == null ? null : UI_MODES.includes(mode.value) ? mode.value : "manual";', 'const shown = UI_MODES.includes(mode.value) ? mode.value : "manual";', U('agent-views')),
    'views-updating-unmapped': ('app/agent-views.js', 'busy: "agmErrBusy", updating: "agmErrUpdating", limit:', 'busy: "agmErrBusy", limit:', U('agent-views')),
    'rt-card-prints-raw-warning': ('app/agent-views.js', '${detail}${busy}<span class="agc-rt__acts">', '${detail}${busy}${esc(String(s.warning || ""))}<span class="agc-rt__acts">', U('agent-views')),
    'mode-config-not-seeded-from-row': ('app/agent-mode.js', 'if (!st.chat.config) st.chat.config = {', 'if (false) st.chat.config = {', U('agent-mode')),
    'mode-menu-open-posts-twice': ('app/agent-mode.js', '(creating ||= (async () => {', '(creating = (async () => {', U('agent-mode')),
    'mode-menu-open-creates-no-chat': ('app/agent-mode.js', 'if (name === "menu-open") { await guard(ensureChat); return; }', 'if (name === "menu-open") { return; }', U('agent-mode')),
    'mode-lost-chat-strands-the-panel': ('app/agent-mode.js', 'if (st.error === "no-chat" || (st.error === "not-found" && CHAT_ACTS.has(name))) await lostChat();', '', U('agent-mode')),
    'mode-busy-delete-drops-the-chat': ('app/agent-mode.js', 'await client.taskPost(task, "chat", { action: "delete", chat: st.chatId });\n        closeStream();', 'closeStream(); await client.taskPost(task, "chat", { action: "delete", chat: st.chatId });\n       ', U('agent-mode')),
    'mode-replay-reloads-per-turn': ('app/agent-mode.js', 'if (!ev.replay && RELOAD_BATCH.has(ev.type)) reloadBatch();', 'if (RELOAD_BATCH.has(ev.type)) reloadBatch();', U('agent-mode')),
    'mode-live-reloads-uncoalesced': ('app/agent-mode.js', 'if (batchBusy) { batchAgain = true; return; }', '', U('agent-mode')),
    'mode-seed-from-stale-chats': ('app/agent-mode.js', 'if (fresh) { try { await reloadChats(); } catch { /* лишаємо те, що є */ } }', '', U('agent-mode')),
    'mode-open-marked-before-success': ('app/agent-mode.js', 'if (ok) openedChats.add(row.id);', 'openedChats.add(row.id);', U('agent-mode')),
    'mode-updating-loses-the-text': ('app/agent-mode.js', '        st.sending = true;\n      }', '        st.sending = true;\n        if (name === "send") st.text = "";\n      }', U('agent-mode')),
    'fixture-seam-default-dropped': ('tests/live/fixture.mjs', '...(env.DEAI_AGENT_CLAUDE_CMD !== undefined || env.DEAI_AGENT_RUNTIME_FAKE !== undefined ? {} : { DEAI_AGENT_RUNTIME_FAKE: "no-claude" }),', '...{},', L('14')),
    'fixture-shim-not-first-on-path': ('tests/live/fixture.mjs', 'const childPath = `${claudeBin}${path.delimiter}${(env.PATH ?? process.env.PATH) || ""}`;', 'const childPath = `${(env.PATH ?? process.env.PATH) || ""}${path.delimiter}${claudeBin}`;', L('14')),
    'fixture-legacy-real-deai-home': ('tests/live/fixture.mjs', '} : { DEAI_HOME: legacyHome }),', '} : {}),', L('15')),
    'app-delete-ask-ctl-unbound': ('app/app.js', "if (ok && agm === ctl && ctl.state.chatId === id) agm.act('chat-delete')", "if (ok && ctl.state.chatId === id) agm.act('chat-delete')", L('17')),
    'app-delete-ask-chat-unbound': ('app/app.js', "if (ok && agm === ctl && ctl.state.chatId === id) agm.act('chat-delete')", "if (ok && agm === ctl) agm.act('chat-delete')", L('34')),
    'app-draft-saved-while-sending': ('app/app.js', "agm.state.text && !agm.state.sending) agmDrafts.set", "agm.state.text) agmDrafts.set", L('32')),
    'app-draft-kept-after-task-delete': ('app/app.js', "if (spaceId) agmDrafts.delete(`${spaceId}|${id}`);", "", L('33')),
    'live-shift-enter-sends': ('app/ds-reply.js', 'return enterSends && !e.shiftKey && !e.altKey ? "send" : null;', 'return enterSends && !e.altKey ? "send" : null;', L('24')),
    'live-send-guard-no-sending': ('app/agent-mode.js', 'if (st.sending || st.waying || st.way !== "inside") return;   // подвійний клік', 'if (st.waying || st.way !== "inside") return;   // подвійний клік', L('25')),
    'live-poll-in-outside': ('app/agent-mode.js', 'if (disposed || dead || st.way !== "inside" || !st.loaded || now() - st.polledAt', 'if (disposed || dead || !st.loaded || now() - st.polledAt', L('26')),
    'app-gate-implicit-space': ('app/app.js', "return !!currentTaskId && !!sp && !!sp.path && mode3() === 'layout';", "return !!currentTaskId && mode3() === 'layout';", L('28')),
    'app-draft-not-restored': ('app/app.js', "  if (draft !== undefined) { agm.setText(draft); agmDrafts.delete(key); }\n", "", L('18')),
    'app-draft-not-saved': ('app/app.js', "  if (agm && agm.state.text && !agm.state.sending) agmDrafts.set(agm.key, agm.state.text);", "", L('18')),
    'app-focus-head-not-restored': ('app/app.js', "  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); }\n  agmRefocus(fk);\n", "  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); }\n", L('19')),
    'app-focus-menu-not-restored': ('app/app.js', "  }\n  agmRefocus(fk);\n}\n/** Клавіатурний фокус", "  }\n}\n/** Клавіатурний фокус", L('20')),
    'app-composing-not-reset-on-drop': ('app/app.js', "  agmComposing = false;\n  if (agm) agm.dispose();", "  if (agm) agm.dispose();", U('agent-mode-drop')),
    'app-composing-not-reset-on-host-replace': ('app/app.js', "agentHost.replaceChildren(); agmComposing = false; return; }", "agentHost.replaceChildren(); return; }", L('30')),
    'app-fail-flag-load-failed-only': ('app/app.js', "if (agm && !agm.loaded() && agm.hostWanted()) agentEl.dataset.agcFail = '1';", "if (agm?.loadFailed()) agentEl.dataset.agcFail = '1';", L('23')),
    'app-menu-open-not-wired': ('app/app.js', "trg.addEventListener('click', () => { if (agm) agm.act('menu-open'); });", '', L('1')),
    'model-pre-turn-process-error-twice': ('app/agent-views.js', '    if (b === absorbed) return "";\n', '', U('agent-views')),
    'mode-config-pick-not-reflected': ('app/agent-mode.js', 'await reloadChats();\n          if (rowOf()) { st.chat.config = null; seed(); }', '', U('agent-mode')),
    'mode-reopen-twice': ('app/agent-mode.js', 'if (opening.has(row.id)) return;', '', U('agent-mode')),
    'mode-deleted-close-ignored': ('app/agent-mode.js', 'if (ev.type === "closed" && ev.reason === "deleted" && !ev.replay) {', 'if (false) {', U('agent-mode')),
    'mode-stream-opens-after-way-outside': ('app/agent-mode.js', 'if (disposed || st.way !== "inside" || !ready()) return;', 'if (disposed || !ready()) return;', U('agent-mode')),
    'mode-way-not-serialised': ('app/agent-mode.js', 'if (st.waying || st.sending) { changed(["head"]); return; } st.waying = true;', 'if (st.sending) { changed(["head"]); return; } st.waying = true;', U('agent-mode')),
    'mode-way-during-send': ('app/agent-mode.js', 'if (st.waying || st.sending) { changed(["head"]); return; } st.waying = true;', 'if (st.waying) { changed(["head"]); return; } st.waying = true;', U('agent-mode')),
    'mode-send-during-way': ('app/agent-mode.js', 'if (st.sending || st.waying || st.way !== "inside") return;', 'if (st.sending || st.way !== "inside") return;', U('agent-mode')),
    'mode-send-outside': ('app/agent-mode.js', 'if (st.sending || st.waying || st.way !== "inside") return;', 'if (st.sending || st.waying) return;', U('agent-mode')),
    'mode-can-send-outside': ('app/agent-mode.js', 'canSendNow: () => st.way === "inside" && !st.waying && !st.sending', 'canSendNow: () => !st.waying && !st.sending', U('agent-mode')),
    'mode-batch-late-overwrites': ('app/agent-mode.js', 'if (!disposed && my === batchSeq) st.batch', 'if (!disposed) st.batch', U('agent-mode')),
    'mode-send-ok-batch-fail-errors': ('app/agent-mode.js', 'await loadBatch().catch(swallow);   // запит уже прийнято', 'await loadBatch();   // запит уже прийнято', U('agent-mode')),
    'mode-way-batch-fail-keeps-stream': ('app/agent-mode.js', '        await loadBatch().catch(swallow);\n        if (st.way === "inside") baseline();', '        await loadBatch();\n        if (st.way === "inside") baseline();', U('agent-mode')),
    'mode-restart-twice': ('app/agent-mode.js', 'if (!id || opening.has(id)) break;', 'if (!id) break;', U('agent-mode')),
    'mode-restart-fail-marks-opened': ('app/agent-mode.js', '        opening.add(id);\n        try { await client.taskPost(task, "chat", { action: "open", chat: id });', '        openedChats.add(id); opening.add(id);\n        try { await client.taskPost(task, "chat", { action: "open", chat: id });', U('agent-mode')),
    'mode-send-keeps-sent-prefix': ('app/agent-mode.js', 'if (name === "send" && st.text.startsWith(text)) st.text = st.text.slice(text.length).replace(/^\\s+/, "");', 'if (name === "send" && st.text === text) st.text = "";', U('agent-mode')),
    'mode-load-waits-for-runtime': ('app/agent-mode.js', 'if (withRuntime) startRuntime();', 'if (withRuntime) await client.machineGet("runtime").then((v) => { if (v) st.runtime = v; }, () => {});', U('agent-mode')),
    'mode-lead-before-load': ('app/agent-mode.js', 'leadHTML: () => (st.loaded ? waysHTML({ way: st.way }) : ""),', 'leadHTML: () => (true ? waysHTML({ way: st.way }) : ""),', U('agent-mode')),
    'mode-late-runtime-no-stream': ('app/agent-mode.js', 'st.runtime = v; noteSeam(); ensureStream(false); reopenIfClosed(); changed();', 'st.runtime = v; noteSeam(); reopenIfClosed(); changed();', U('agent-mode')),
    'mode-init-retries-after-stale': ('app/agent-mode.js', '          if (dead) break;                                        // токен застарів', '          if (false) break;                                        // токен застарів', U('agent-mode')),
    'mode-stale-shows-retry-card': ('app/agent-mode.js', 'if (!st.loaded && dead) return errorLineHTML("ui-token");', 'if (false) return errorLineHTML("ui-token");', U('agent-mode')),
    'mode-stale-keeps-polling': ('app/agent-mode.js', 'if (disposed || dead || st.way !== "inside" || !st.loaded || now()', 'if (disposed || st.way !== "inside" || !st.loaded || now()', U('agent-mode')),
    'mode-stale-act-still-posts': ('app/agent-mode.js', '      if (dead) { if (name === "way") changed(["head"]); return; }\n', '', U('agent-mode')),
    'mode-reset-state-not-from-row': ('app/agent-mode.js', '    if (!st.chat.stateSeen && typeof r.live === "string" && r.live) st.chat.state = r.live;', '', U('agent-mode')),
    'mode-way-ignored-no-repaint': ('app/agent-mode.js', '{ changed(["head"]); return; } st.waying = true;', 'return; st.waying = true;', U('agent-mode')),
    'mode-way-dead-no-repaint': ('app/agent-mode.js', 'if (dead) { if (name === "way") changed(["head"]); return; }', 'if (dead) return;', U('agent-mode')),
    'mode-batch-ui-token-swallowed': ('app/agent-mode.js', 'if (!dead && e && e.code === "ui-token")', 'if (false)', U('agent-mode')),
    'app-login-copy-dead': ('app/app.js', "if (el.dataset.agmAct === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }", "if (el.dataset.agmAct === 'rt-copy') { return; }", L('10')),
    'panel-tab-of-key-working': ('app/flow-edits-view.js', 'if (q) return q.state === "working" ? "work" : "open";', 'if (q) return "open";', U('flow-edits-view')),
    'panel-tab-of-key-done': ('app/flow-edits-view.js', 'return s.done.some((i) => i.key === key) ? "done" : null;', 'return "open";', U('flow-edits-view')),
    'views-exitplan-offers-always': ('app/agent-views.js', 'const noAlways = row.tool === "ExitPlanMode" || long || row.overflow === true;', 'const noAlways = long || row.overflow === true;', U('agent-views')),
    'views-overflow-offers-always': ('app/agent-views.js', 'const noAlways = row.tool === "ExitPlanMode" || long || row.overflow === true;', 'const noAlways = row.tool === "ExitPlanMode" || long;', U('agent-views')),
    'views-showall-label-missing': ('app/agent-views.js', 'row.what === "other" ? "agmShowAll" : "agmShowFull"', '"agmShowFull"', U('agent-views')),
    'views-pending-ignored': ('app/agent-views.js', 'const value = held ?? pend ?? cur;', 'const value = held ?? cur;', U('agent-views')),
    'views-pending-equal-marked': ('app/agent-views.js', 'pend != null && pend !== cur', 'pend != null', U('agent-views')),
    'views-model-fullid-unmatched': ('app/agent-views.js', 'MODELS.find((m) => typeof v === "string" && v.toLowerCase().includes(m.id))', 'null', U('agent-views')),
    'views-effort-section-missing': ('app/agent-views.js', 'items.push({ type: "sep" }, { type: "header", label: tr("agmSecEffort") });', '', U('agent-views')),
    'views-mode-foreign-shown': ('app/agent-views.js', 'mode.value == null ? null : UI_MODES.includes(mode.value) ? mode.value : "manual";', 'mode.value ?? null;', U('agent-views')),
    'views-runtime-seam-attr-missing': ('app/agent-views.js', '${s.seam === true ? \' data-seam="1"\' : ""}', '', U('agent-views')),
    'views-runtime-auth-unknown-as-logged-out': ('app/agent-views.js', '(state === "ready" && auth === "logged-out")', '(state === "ready" && auth !== "logged-in")', U('agent-views')),
    'views-runtime-platform-recheck': ('app/agent-views.js', '(platform ? "" : buttonHTML({ label: tr("agmRtRecheck")', '(false ? "" : buttonHTML({ label: tr("agmRtRecheck")', U('agent-views')),
    'views-runtime-busy-missing': ('app/agent-views.js', 'const busy = Number.isInteger(s.busy) && s.busy > 0 ?', 'const busy = false ?', U('agent-views')),
    'views-runtime-bad-claude-as-missing': ('app/agent-views.js', 'error: "agmRtBadClaude"', 'error: "agmRtNoClaude"', U('agent-views')),
    'views-protocol-row-shown': ('app/agent-views.js', 'if (row.errKind === "protocol") return "";', '', U('agent-views')),
    'views-task-missing-unmapped': ('app/agent-views.js', 'protocol: "agmErrProtocol", "task-missing": "agmErrTaskMissing" });', 'protocol: "agmErrProtocol" });', U('agent-views')),
    'views-ask-value-is-label': ('app/agent-views.js', 'value="${esc(o.value)}"><span>', 'value="${esc(o.label)}"><span>', U('agent-views')),
    'model-seed-dupes': ('app/agent-chat-model.js', 'if (chat.byId.has(ev.type + ":" + ev.request)) break;', '', U('agent-chat-model')),
    'model-seed-reopens-closed': ('app/agent-chat-model.js', 'typeof p.request !== "string" || chat.closedReq.has(p.request)) continue;', 'typeof p.request !== "string") continue;', U('agent-chat-model')),
    'model-done-forgotten': ('app/agent-chat-model.js', 'chat.closedReq.add(String(ev.request));', '', U('agent-chat-model')),
    'model-replay-error-gone': ('app/agent-chat-model.js', 'if (e.errKind === "gone" && !ev.replay) chat.gone = true;', 'if (e.errKind === "gone") chat.gone = true;', U('agent-chat-model')),
    'model-protocol-row': ('app/agent-chat-model.js', 'if (e.errKind === "protocol") break;', '', U('agent-chat-model')),
    'model-closed-reason-lost': ('app/agent-chat-model.js', 'chat.closedReason = String(ev.reason || "closed"); break;', 'break;', U('agent-chat-model')),
    'model-closed-reason-stays': ('app/agent-chat-model.js', 'chat.state = String(ev.state || ""); chat.closedReason = null;', 'chat.state = String(ev.state || "");', U('agent-chat-model')),
    'model-config-model-lost': ('app/agent-chat-model.js', 'model: ev.model || null, mode: ev.mode || null', 'model: null, mode: ev.mode || null', U('agent-chat-model')),
    'model-config-held-shared': ('app/agent-chat-model.js', 'held: obj(ev.held), pending: obj(ev.pending) }; break;', 'held: ev.held, pending: ev.pending }; break;', U('agent-chat-model')),
    'model-usage-cost-lost': ('app/agent-chat-model.js', 'chat.usage = { used: ev.used, size: ev.size, cost: ev.cost || null,', 'chat.usage = { used: ev.used, size: ev.size, cost: null,', U('agent-chat-model')),
    'model-turn-extras-lost': ('app/agent-chat-model.js', 'usage: ev.usage || null, cost: ev.cost || null, denials: arr(ev.denials), contextWindow: ev.contextWindow || null });', '});', U('agent-chat-model')),
    'model-commands-ignored': ('app/agent-chat-model.js', 'case "commands": chat.commands = arr(ev.commands)', 'case "commands": chat.commands = arr([])', U('agent-chat-model')),
    'answers-custom-keeps-control-chars': ('app/agent-answers.js', '.replace(/[\\p{Cc}\\p{Cf}]/gu, (ch) => (ch === "\\n" || ch === "\\t" ? ch : ""))', '', U('agent-answers')),
    'answers-single-both': ('app/agent-answers.js', 'if (sel.length && !(text && !multi)) out[key] = multi ? sel : sel[0];', 'if (sel.length) out[key] = multi ? sel : sel[0];', U('agent-answers')),
    'answers-multi-no-custom': ('app/agent-answers.js', 'if (text) out[key + "_custom"] = text;', 'if (text && !multi) out[key + "_custom"] = text;', U('agent-answers')),
    'answers-incomplete-ok': ('app/agent-answers.js', 'return questions.every((q) => {', 'return questions.some((q) => {', U('agent-answers')),
    'mode-seam-warns-twice': ('app/agent-mode.js', '!warned.has("seam")', 'true', U('agent-mode')),
    'mode-seam-never-warns': ('app/agent-mode.js', 'warn("agent: the test seam DEAI_AGENT_CLAUDE_CMD is active (seam)");', '', U('agent-mode')),
    'mode-protocol-repaints': ('app/agent-mode.js', '        if (!ev.replay) warn("agent: protocol error (non-fatal)");\n        return;', '        if (!ev.replay) warn("agent: protocol error (non-fatal)");', U('agent-mode')),
    'mode-protocol-replay-warns': ('app/agent-mode.js', 'if (!ev.replay) warn("agent: protocol', 'if (true) warn("agent: protocol', U('agent-mode')),
    'mode-seed-never': ('app/agent-mode.js', '      seed();\n      st.stop = st.chatId', '      st.stop = st.chatId', U('agent-mode')),
    'mode-reset-no-chats-reload': ('app/agent-mode.js', 'if (!ev.replay && RELOAD_CHATS(ev)) reloadChats()', 'if (false) reloadChats()', U('agent-mode')),
    'mode-task-moved-no-reopen': ('app/agent-mode.js', 'openedChats.delete(row.id); reopenIfClosed(); }', 'openedChats.delete(row.id); }', U('agent-mode')),
    'mode-task-moved-any-reason': ('app/agent-mode.js', 'ev.type === "closed" && ev.reason === "task-moved"', 'ev.type === "closed"', U('agent-mode')),
    'mode-answers-incomplete-sent': ('app/agent-mode.js', 'if (!answersComplete(askRow.questions, data.answers)) {', 'if (false) {', U('agent-mode')),
    'mode-recheck-seam-silent': ('app/agent-mode.js', '        noteSeam();\n        ensureStream();\n        break;', '        ensureStream();\n        break;', U('agent-mode')),
    'client-probe-after-park': ('app/agent-client.js', 'if (closed || my !== gen) return;', 'if (closed) return;', U('agent-client')),
    'client-park-keeps-probe': ('app/agent-client.js', 'parked = true;\n        gen += 1;\n', 'parked = true;\n', U('agent-client')),
    'client-ok-without-body': ('app/agent-client.js', '    if (data === null) throw new AgentError(res.status, "bad-body", null);', '', U('agent-client')),
    'client-title-listened': ('app/agent-client.js', '"config", "usage", "commands", "plan"', '"config", "usage", "title", "commands", "plan"', U('agent-client')),
    'app-search-stays-on-chat': ('app/app.js', "if (ev?.type === 'fe-search') { agmSearchTab(ev.query); return null; }", "if (ev?.type === 'fe-search') { return null; }", L('37')),
    'panel-search-tab-order': ('app/flow-edits-view.js', 'c.open > 0 ? "open" : c.work > 0 ? "work" : c.done > 0 ? "done" : "open"', 'c.done > 0 ? "done" : c.work > 0 ? "work" : "open"', U('flow-edits-view')),
    'views-bridge-denied-missing': ('app/agent-views.js', 'const denied = !deniedShown && b.rows.some(bridgeDenied);', 'const denied = false;', U('agent-views')),
    'views-bridge-denied-per-block': ('app/agent-views.js', 'if (denied) deniedShown = true;', '', U('agent-views')),
    'views-bridge-denied-no-turn-reset': ('app/agent-views.js', 'if (b.kind === "user") { userRow = b; deniedShown = false; }', 'if (b.kind === "user") { userRow = b; }', U('agent-views')),
    'views-bridge-denied-any-status': ('app/agent-chat-model.js', 'row.kind === "tool" && row.status === "failed" && String(row.tail', 'row.kind === "tool" && String(row.tail', U('agent-views')),
    'css-statusbar-items-default-padding': ('app/agent-mode.css', '.agc-statusbar .ds-seg__item{padding:0 var(--ds-g-2);gap:var(--ds-g-2)}', '', L('36')),
    'app-composer-repaint-closes-menu': ('app/app.js', "if (agmComposing || slot.querySelector('.ds-menu:popover-open')) {", "if (agmComposing) {", L('35')),
    'app-menu-close-no-flush': ('app/app.js', "if (e.newState === 'closed' && e.target.matches?.('.ds-menu') && agmParts.size) agmSchedule([]);", "", L('35')),
    'app-bar-repaint-drops-focus': ('app/app.js', "if (barFocus && (!document.activeElement ||", "if (false && barFocus && (!document.activeElement ||", IL),
    'app-bar-refocus-steals': ('app/app.js', ["const barFocus = a0 && a0 !== document.body && bar.contains(a0) ? barFocusSelector(a0) : null;", "if (barFocus && (!document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected)) bar.querySelector(barFocus)"], ["const barFocus = a0 && a0 !== document.body ? barFocusSelector(a0) : null;", "if (barFocus) bar.querySelector(barFocus)"], IL),
    'css-dead-rule-left': ('app/agent-mode.css', '.agc-q-row{', '.agc-dead-rule{display:flex}\n.agc-q-row{', U('agent-mode-css')),
}


_restore = []          # [(path, original)]: файл, що зараз мутований, повертається на місце навіть при Ctrl-C чи SIGTERM


def _undo():
    while _restore:
        path, orig = _restore.pop()
        open(path, 'w', encoding='utf-8').write(orig)


atexit.register(_undo)
for _sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
    signal.signal(_sig, lambda *_: sys.exit(130))


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    olds, news = (old, new) if isinstance(old, list) else ([old], [new])     # список: охоронців кілька, мутація знімає їх усі разом
    src = open(path, encoding='utf-8').read()
    if any(src.count(o) != 1 for o in olds):
        return 'BAD-ANCHOR'
    mutated = src
    for o, n in zip(olds, news):
        mutated = mutated.replace(o, n)
    _restore.append((path, src))
    open(path, 'w', encoding='utf-8').write(mutated)
    home, deai = tempfile.mkdtemp(prefix='mut-home-'), tempfile.mkdtemp(prefix='mut-deai-')
    env = dict(os.environ, HOME=home, DEAI_HOME=deai)           # жодна мутація не торкається справжнього ~/.deai
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, start_new_session=True)
    try:
        try:
            p.communicate(timeout=LIMIT_S)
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
    names = list(MUTATIONS) if sys.argv[1:] == ['all'] else sys.argv[1:]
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

**The guard `il_guard.py`** runs the WHOLE `tests/live/iterations-list.test.mjs` file and exits 1 only when one of OUR tests is red (the dot-in-preview tests and «смуга не краде фокус»). It exists because the file has two failures of its own on the base tree («екран «Задачі»: картки без ідентифікаторів» and «історія: меню рядка → панель…») that would otherwise count as kills, and because the dot test cannot run alone (it depends on the tests before it). Only the two rows of Task 12 Step 1b use it.

````python
"""Whole iterations-list live file; exit 1 only when one of OUR tests is red (the two base failures, `історія: меню рядка` and `екран «Задачі»`, are ignored)."""
import re, subprocess, sys
p = subprocess.run(['node', '--test', '--import', './tests/live/_env.mjs', 'tests/live/iterations-list.test.mjs'], capture_output=True, text=True)
bad = [m for m in re.findall(r'^not ok \d+ - (.*)$', p.stdout, re.M) if m.startswith(('крапка «у превʼю»', 'смуга не краде'))]
print('\n'.join(bad))
sys.exit(1 if bad else 0)
````

| Row | File | Fragment replaced | Killed by |
|---|---|---|---|
| `render-text-unescaped` | `app/agent-render.js` | `return esc(raw).replace(` | `agent-render.test.mjs` |
| `render-inline-code-unescaped` | `app/agent-render.js` | `<code class="agc-code">${esc(raw.slice(tick + 1, end))}</code>` | `agent-render.test.mjs` |
| `render-link-becomes-anchor` | `app/agent-render.js` | `=> `${label} (${url})`` | `agent-render.test.mjs` |
| `render-block-unescaped` | `app/agent-render.js` | `<pre class="agc-pre"><code>${esc(m ? m[1] : block.replace(/^```//```$/g…` | `agent-render.test.mjs` |
| `model-not-pure` | `app/agent-chat-model.js` | `const arr = (x) =>` | `agent-chat-model.test.mjs` |
| `model-state-seen-missing` | `app/agent-chat-model.js` | `case "state": chat.stateSeen = true; chat.state` | `agent-chat-model.test.mjs` |
| `model-closed-not-seen` | `app/agent-chat-model.js` | `case "closed": chat.stateSeen = true; chat.state` | `agent-chat-model.test.mjs` |
| `model-text-not-merged` | `app/agent-chat-model.js` | `last.id === ev.id && ev.id` | `agent-chat-model.test.mjs` |
| `model-tool-duplicates` | `app/agent-chat-model.js` | `if (row) Object.assign` | `agent-chat-model.test.mjs` |
| `model-ask-never-closes` | `app/agent-chat-model.js` | `if (row) row.answered` | `agent-chat-model.test.mjs` |
| `model-send-ignores-runtime` | `app/agent-chat-model.js` | `!!ready && (` | `agent-chat-model.test.mjs` |
| `model-batch-pin-counts-waiting` | `app/agent-chat-model.js` | `arr(batch.pending).includes(pinId) ////` | `agent-chat-model.test.mjs` |
| `model-asks-include-current` | `app/agent-chat-model.js` | `.filter((k) => k !== cur)` | `agent-chat-model.test.mjs` |
| `model-error-shown-twice` | `app/agent-chat-model.js` | `if (chat.turnOpen) chat.pendingError = e;` | `agent-chat-model.test.mjs` |
| `model-silent-not-dismissed` | `app/agent-chat-model.js` | `r.dismissed = true;` | `agent-chat-model.test.mjs` |
| `model-details-not-merged` | `app/agent-chat-model.js` | `if (last && last.kind === "details") last.rows.push(r);` | `agent-chat-model.test.mjs` |
| `model-activity-ignores-open-tool` | `app/agent-chat-model.js` | `if (r.kind === "tool" && r.status === "in_progress") return` | `agent-chat-model.test.mjs` |
| `model-crash-never` | `app/agent-chat-model.js` | `chat.state === "error"` | `agent-chat-model.test.mjs` |
| `model-reset-keeps-rows` | `app/agent-chat-model.js` | `Object.assign(chat, newChat(), { gap: true, config: chat.config })` | `agent-chat-model.test.mjs` |
| `answers-custom-into-main-key` | `app/agent-answers.js` | `if (text) out[key + "_custom"] = text;` | `agent-answers.test.mjs` |
| `answers-unselected-sent` | `app/agent-answers.js` | `if (sel.length && !(text && !multi)) out[key] = multi ? sel : sel[0];` | `agent-answers.test.mjs` |
| `client-token-not-sent` | `app/agent-client.js` | `const headers = { "X-Deai-UI": token //// "" };` | `agent-client.test.mjs` |
| `client-never-retries` | `app/agent-client.js` | `if (res.status === 403 && data && data.error === "ui-token") {` | `agent-client.test.mjs` |
| `client-stream-no-token` | `app/agent-client.js` | `&token=${encodeURIComponent(token //// "")}` | `agent-client.test.mjs` |
| `client-reconnect-unbounded` | `app/agent-client.js` | `if (tries >= MAX_RECONNECTS) {` | `agent-client.test.mjs` |
| `client-reconnect-no-local-reset` | `app/agent-client.js` | `          emit({ type: "reset", local: true });           open();      …` | `agent-client.test.mjs` |
| `client-reconnect-no-backoff-cap` | `app/agent-client.js` | `Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** tries)` | `agent-client.test.mjs` |
| `client-reconnect-on-connecting` | `app/agent-client.js` | `if (closed //// es.readyState !== 2) return;` | `agent-client.test.mjs` |
| `client-close-keeps-timer` | `app/agent-client.js` | `if (timer != null) clearTimer(timer);` | `agent-client.test.mjs` |
| `views-bypass-offered` | `app/agent-views.js` | `Object.freeze(["manual", "acceptEdits", "plan", "auto"]);` | `agent-views.test.mjs` |
| `views-perm-offers-unrequested` | `app/agent-views.js` | `typeof k === "string" && Object.hasOwn(BUTTON_KINDS, k) && !(noAlways` | `agent-views.test.mjs` |
| `views-truncated-offers-always` | `app/agent-views.js` | `const noAlways = row.tool === "ExitPlanMode" //// long //// row.overflo…` | `agent-views.test.mjs` |
| `views-full-unescaped` | `app/agent-views.js` | `${esc(row.full)}` | `agent-views.test.mjs` |
| `views-truncated-no-expander` | `app/agent-views.js` | `const long = row.truncated === true && typeof row.full === "string";` | `agent-views.test.mjs` |
| `views-ask-label-unescaped` | `app/agent-views.js` | `<legend>${esc(q.label)}</legend>` | `agent-views.test.mjs` |
| `views-user-text-unescaped` | `app/agent-views.js` | `<div class="agc-user">${esc(row.text)}</div>` | `agent-views.test.mjs` |
| `views-folded-tool-shown` | `app/agent-views.js` | `filter((r) => !(r.kind === "tool" && r.fold))` | `agent-views.test.mjs` |
| `views-stop-missing-while-running` | `app/agent-views.js` | `const stop = running ?` | `agent-views.test.mjs` |
| `views-placeholder-returns` | `app/agent-views.js` | `     .replace(` placeholder="${esc(label)}"`, "");` | `agent-views.test.mjs` |
| `views-config-reads-wrong-field` | `app/agent-views.js` | `const cur = cfg[key] ?? null;` | `agent-views.test.mjs` |
| `views-held-ignored` | `app/agent-views.js` | `const value = held ?? pend ?? cur;` | `agent-views.test.mjs` |
| `views-retry-for-every-pin` | `app/agent-views.js` | `const again = r === "back" ?` | `agent-views.test.mjs` |
| `views-silent-buttons-stay` | `app/agent-views.js` | `const acts = row.dismissed ? ""` | `agent-views.test.mjs` |
| `views-crash-card-missing` | `app/agent-views.js` | `if (crash) out.push(crashCardHTML());` | `agent-views.test.mjs` |
| `views-working-line-missing` | `app/agent-views.js` | `if (chat.turnOpen) out.push(workingHTML(activity(chat)));` | `agent-views.test.mjs` |
| `views-chip-cannot-remove` | `app/agent-views.js` | `data-agm-act="batch-remove"` | `agent-views.test.mjs` |
| `views-queue-count-missing` | `app/agent-views.js` | `${esc(tr("agmQueueNext", n))}` | `agent-views.test.mjs` |
| `css-literal-color` | `app/agent-mode.css` | `.agc-rt__ver{color:var(--ds-fg-3)` | `agent-mode-css.test.mjs` |
| `css-rule-missing` | `app/agent-mode.css` | `.agc-q-row{` | `agent-mode-css.test.mjs` |
| `css-not-linked` | `app/index.html` | `<link rel="stylesheet" href="agent-mode.css">` | `agent-mode-css.test.mjs` |
| `css-motion-literal` | `app/agent-mode.css` | `animation:agc-shimmer calc(var(--ds-d-4)*5) linear infinite` | `agent-mode-css.test.mjs` |
| `mode-streams-while-not-ready` | `app/agent-mode.js` | `st.way === "inside" && ready() && st.chatId && !st.stop && !st.opening)…` | `agent-mode.test.mjs` |
| `mode-send-skips-chat-create` | `app/agent-mode.js` | `        await ensureChat();         if (!st.stop) await openStream();` | `agent-mode.test.mjs` |
| `mode-chat-id-is-the-row` | `app/agent-mode.js` | `st.chatId = r.chat.id;` | `agent-mode.test.mjs` |
| `mode-text-not-cleared` | `app/agent-mode.js` | `if (name === "send" && st.text.startsWith(text)) st.text = st.text.slic…` | `agent-mode.test.mjs` |
| `mode-error-swallowed` | `app/agent-mode.js` | `st.error = (e && e.code) //// "error";` | `agent-mode.test.mjs` |
| `mode-way-keeps-stream` | `app/agent-mode.js` | `else closeStream();` | `agent-mode.test.mjs` |
| `mode-turn-no-reload` | `app/agent-mode.js` | `new Set(["turn", "reset", "history"])` | `agent-mode.test.mjs` |
| `mode-dispose-leaks-stream` | `app/agent-mode.js` | `dispose() { disposed = true; closeStream();` | `agent-mode.test.mjs` |
| `mode-paints-after-dispose` | `app/agent-mode.js` | `if (!disposed) { try { onChange(parts); }` | `agent-mode.test.mjs` |
| `mode-perm-wrong-field` | `app/agent-mode.js` | `option: data.option }` | `agent-mode.test.mjs` |
| `mode-cansend-ignored` | `app/agent-mode.js` | `if (name === "send" && !canSend(` | `agent-mode.test.mjs` |
| `mode-retry-skips-batch-add` | `app/agent-mode.js` | `if (name === "retry") await client.taskPost(task, "batch", { add: [data…` | `agent-mode.test.mjs` |
| `mode-restart-no-open` | `app/agent-mode.js` | `try { await client.taskPost(task, "chat", { action: "open", chat: id })…` | `agent-mode.test.mjs` |
| `mode-cancel-wrong-route` | `app/agent-mode.js` | `case "cancel": await client.taskPost(task, "cancel", {});` | `agent-mode.test.mjs` |
| `mode-queue-cancel-payload` | `app/agent-mode.js` | `await client.taskPost(task, "queue", { cancel: true });` | `agent-mode.test.mjs` |
| `mode-answers-dropped` | `app/agent-mode.js` | `answers: data.answers //// {} }` | `agent-mode.test.mjs` |
| `mode-config-wrong-field` | `app/agent-mode.js` | `configId: data.config` | `agent-mode.test.mjs` |
| `mode-batch-remove-ignores-pin` | `app/agent-mode.js` | `data.ids //// (data.pin ? [data.pin] : [])` | `agent-mode.test.mjs` |
| `mode-way-route-no-space` | `app/agent-mode.js` | `{ space, way: data.value }` | `agent-mode.test.mjs` |
| `mode-batch-sig-constant` | `app/agent-mode.js` | `batchSig: () => sigOf(st.batch),` | `agent-mode.test.mjs` |
| `sources-inbatch-ignored` | `app/agent-sources.js` | `inBatch: source === "pin" && typeof inBatch === "function" && inBatch(c…` | `agent-sources.test.mjs` |
| `panel-counts-include-batch` | `app/flow-edits-view.js` | `const waiting = open.filter((i) => !(i.state === "new" && i.inBatch ===…` | `flow-edits-view.test.mjs` |
| `panel-clean-with-batch-pins` | `app/flow-edits-view.js` | `counts.shown === 0 ? "clean"` | `flow-edits-view.test.mjs` |
| `panel-lead-ignored` | `app/flow-edits-view.js` | `${mark}${head}${lead}<button` | `flow-edits-view.test.mjs` |
| `panel-status-bar-ignored` | `app/flow-edits-view.js` | `${top}${scope}${status}<div class="ag-body">` | `flow-edits-view.test.mjs` |
| `panel-tab-open-shows-working` | `app/flow-edits-view.js` | `queue: s.queue.filter((i) => i.state === "new"), checks: [], orphans: 0…` | `flow-edits-view.test.mjs` |
| `panel-tab-done-stays-folded` | `app/flow-edits-view.js` | `model.forceDone //// ui.tab === "done";` | `flow-edits-view.test.mjs` |
| `panel-tab-work-shows-new` | `app/flow-edits-view.js` | `queue: s.queue.filter((i) => i.state === "working"), checks: [], orphan…` | `flow-edits-view.test.mjs` |
| `app-menu-fires-twice` | `app/app.js` | `if (el.closest('.ds-menu')) return;` | live `agent-mode.test.mjs` (`^7:`) |
| `app-menu-keyboard-dead` | `app/app.js` | `if (menu) attachMenu(trg, menu, { onSelect: ({ item }) => { if (item.da…` | live `agent-mode.test.mjs` (`^31:`) |
| `app-gate-overview-open` | `app/app.js` | `&& mode3() === 'layout';` | live `agent-mode.test.mjs` (`^4:`) |
| `app-cards-render-wipes-host` | `app/app.js` | `renderAgentPanel(agentCards, model, t, agentUi);` | live `agent-mode.test.mjs` (`^1:`) |
| `app-host-visible-on-every-tab` | `app/agent-mode.css` | `.insp.ag:not([data-agc-tab="chat"]):not([data-agc-fail]) .agc-host{disp…` | live `agent-mode.test.mjs` (`^4:`) |
| `app-enter-does-not-send` | `app/app.js` | `if (replyKey(e, { enterSends: true }) === 'send') { e.preventDefault();…` | live `agent-mode.test.mjs` (`^9:`) |
| `app-send-button-stays-disabled` | `app/app.js` | `if (b && agm) b.disabled = !agm.canSendNow();` | live `agent-mode.test.mjs` (`^1:`) |
| `app-controller-survives-task-switch` | `app/app.js` | `  agmDrop();   // «Тут»: контролер, потік і піни пачки — про попередню …` | live `agent-mode.test.mjs` (`^8:`) |
| `model-history-reload-ignored` | `app/agent-chat-model.js` | `if (ev.phase === "reload") Object.assign` | `agent-chat-model.test.mjs` |
| `model-reset-drops-config` | `app/agent-chat-model.js` | `, config: chat.config });` | `agent-chat-model.test.mjs` |
| `model-gone-still-crash` | `app/agent-chat-model.js` | `export const crashed = (chat) => chat.state === "error" && !chat.gone;` | `agent-chat-model.test.mjs` |
| `model-gone-not-cleared` | `app/agent-chat-model.js` | `if (chat.state !== "error") chat.gone = false;` | `agent-chat-model.test.mjs` |
| `client-history-event-not-listened` | `app/agent-client.js` | `"closed", "history", "reset"]` | `agent-client.test.mjs` |
| `views-error-codes-unmapped` | `app/agent-views.js` | `own(ROUTE_ERRORS, code, "agmErrGeneric")` | `agent-views.test.mjs` |
| `views-gone-no-delete` | `app/agent-views.js` | `${row.errKind === "gone" && !row.replay ?` | `agent-views.test.mjs` |
| `views-user-rows-text-missing` | `app/agent-views.js` | `<span class="agc-ubr__t">${esc(p.text //// "")}</span>` | `agent-views.test.mjs` |
| `views-external-tip-missing` | `app/island-agent.js` | `tip: n > 0 ? warn \|\| label : label,` | `island-send-model.test.mjs` |
| `mode-send-failure-loses-text` | `app/agent-mode.js` | `await client.taskPost(task, "send", { text, chat: st.chatId });        …` | `agent-mode.test.mjs` |
| `mode-double-send` | `app/agent-mode.js` | `        if (st.sending //// st.waying //// st.way !== "inside") return;…` | `agent-mode.test.mjs` |
| `mode-queue-back-ignored` | `app/agent-mode.js` | `if (back && typeof back.text === "string" && back.text.trim())` | `agent-mode.test.mjs` |
| `mode-config-held-ignored` | `app/agent-mode.js` | `if (r && r.held === true && st.chat.config) {` | `agent-mode.test.mjs` |
| `mode-poll-unthrottled` | `app/agent-mode.js` | ` //// now() - st.polledAt < POLL_MIN_MS) return;` | `agent-mode.test.mjs` |
| `mode-external-flag-ignored` | `app/agent-mode.js` | `else if (st.batch.external !== ext) changed(["composer"]);` | `agent-mode.test.mjs` |
| `mode-reconcile-readds-removed` | `app/agent-mode.js` | `      st.known = new Set(ids);       if (fresh.length)` | `agent-mode.test.mjs` |
| `mode-reconcile-null-snapshot` | `app/agent-mode.js` | `      if (!Array.isArray(ids)) return;` | `agent-mode.test.mjs` |
| `mode-reconcile-adds-in-outside` | `app/agent-mode.js` | `if (dead //// disposed //// st.way !== "inside" //// !st.loaded) return…` | `agent-mode.test.mjs` |
| `mode-baseline-missing-on-way` | `app/agent-mode.js` | `if (st.way === "inside") baseline(); else st.known = null;` | `agent-mode.test.mjs` |
| `mode-chat-delete-keeps-stream` | `app/agent-mode.js` | `closeStream(); st.chatId = null; st.chat = newChat();         break;` | `agent-mode.test.mjs` |
| `mode-history-no-reload` | `app/agent-mode.js` | `const RELOAD_BATCH = new Set(["turn", "reset", "history"]);` | `agent-mode.test.mjs` |
| `app-reconcile-not-wired` | `app/app.js` | `  agmReconcile();   // «Тут»: новий пін агента після перемикання лягає …` | live `agent-mode.test.mjs` (`^9:`) |
| `shell-token-only-for-document` | `app/serve.py` | ` or (self.headers.get('Sec-Fetch-Mode') == 'navigate' and self.headers.…` | `test_agent_shell_sw.py` |
| `client-stale-retries` | `app/agent-client.js` | `      throw new AgentError(res.status, "ui-token", data);` | `agent-client.test.mjs` |
| `client-stale-calls-every-time` | `app/agent-client.js` | `if (!stale) { stale = true;` | `agent-client.test.mjs` |
| `client-stale-never-calls` | `app/agent-client.js` | `try { onStale(); }` | `agent-client.test.mjs` |
| `client-stream-probe-skipped` | `app/agent-client.js` | `try { await call("GET", machineUrl("runtime?busy=1")); }` | `agent-client.test.mjs` |
| `client-stream-stale-silent` | `app/agent-client.js` | `if (!closed) emit({ type: "stale" }); return; }` | `agent-client.test.mjs` |
| `client-stream-stale-keeps-retrying` | `app/agent-client.js` | `if (!closed) emit({ type: "stale" }); return; }` | `agent-client.test.mjs` |
| `client-hidden-never-parks` | `app/agent-client.js` | `hiddenTimer = setTimer(park, HIDDEN_PARK_MS);` | `agent-client.test.mjs` |
| `client-hidden-parks-at_once` | `app/agent-client.js` | `hiddenTimer = setTimer(park, HIDDEN_PARK_MS);` | `agent-client.test.mjs` |
| `client-visible-no-reopen` | `app/agent-client.js` | `if (parked) { parked = false; tries = 0; emit({ type: "reset", local: t…` | `agent-client.test.mjs` |
| `client-visible-no-reset` | `app/agent-client.js` | `if (parked) { parked = false; tries = 0; emit({ type: "reset", local: t…` | `agent-client.test.mjs` |
| `client-visible-keeps-park-timer` | `app/agent-client.js` | `if (hiddenTimer != null) { clearTimer(hiddenTimer); hiddenTimer = null;…` | `agent-client.test.mjs` |
| `client-close-keeps-visibility-listener` | `app/agent-client.js` | `        if (doc) doc.removeEventListener("visibilitychange", onVisibili…` | `agent-client.test.mjs` |
| `model-user-turn-lost` | `app/agent-chat-model.js` | `replay: !!ev.replay, turn: ev.turn //// null }` | `agent-chat-model.test.mjs` |
| `model-parts-all-chat` | `app/agent-chat-model.js` | `CHAT_EVENTS.has(type) ? ["chat"] : []` | `agent-chat-model.test.mjs` |
| `model-parts-no-composer` | `app/agent-chat-model.js` | `COMPOSER_EVENTS.has(type) ? ["composer"] : []` | `agent-chat-model.test.mjs` |
| `model-result-key-proto` | `app/agent-chat-model.js` | `Object.hasOwn(RESULT_KEYS, r) ? RESULT_KEYS[r] : null` | `agent-chat-model.test.mjs` |
| `model-counts-proto` | `app/agent-chat-model.js` | `if (Object.hasOwn(out, v)) out[v] += 1;` | `agent-chat-model.test.mjs` |
| `model-answering-not-pending` | `app/agent-chat-model.js` | `if (row.answered !== null) return false; row.answered = "pending"; }` | `agent-chat-model.test.mjs` |
| `model-answering-never-reverts` | `app/agent-chat-model.js` | `  else if (row.answered === "pending") row.answered = null; ` | `agent-chat-model.test.mjs` |
| `answers-snapshot-ignores-checked` | `app/agent-answers.js` | `if (i.checked) snap[` | `agent-answers.test.mjs` |
| `answers-restore-no-custom` | `app/agent-answers.js` | `if (c && typeof snap[`${base}//c`] === "string") c.value = snap[`${base…` | `agent-answers.test.mjs` |
| `answers-restore-no-checked` | `app/agent-answers.js` | `if (snap[`${base}//v//${i.value}`] === true) i.checked = true;` | `agent-answers.test.mjs` |
| `answers-snapshot-key-no-request` | `app/agent-answers.js` | `for (const fs of card.querySelectorAll(FIELD)) {       const base = `${…` | `agent-answers.test.mjs` |
| `views-error-code-proto` | `app/agent-views.js` | `own(ROUTE_ERRORS, code, "agmErrGeneric")` | `agent-views.test.mjs` |
| `views-radio-name-shared` | `app/agent-views.js` | `name="agc-q-${esc(row.request)}-${i}"` | `agent-views.test.mjs` |
| `views-perm-pending-keeps-buttons` | `app/agent-views.js` | `const buttons = row.answered === "pending" ? ""` | `agent-views.test.mjs` |
| `views-ask-pending-keeps-buttons` | `app/agent-views.js` | `const acts = row.answered === "pending" ? "" : row.answered ?` | `agent-views.test.mjs` |
| `views-queue-waitingfor-ignored` | `app/agent-chat-model.js` | `key === "agmQueueTask" && wf ?` | `agent-views.test.mjs` |
| `views-chip-text-uncapped` | `app/agent-views.js` | `const text = short(p.text, 24) \|\| "\u2026";` | `agent-views.test.mjs` |
| `views-auto-marker-missing` | `app/agent-views.js` | ``data-agm-mode="${esc(shown ?? "")}" aria-label=` | `agent-views.test.mjs` |
| `views-held-marker-missing` | `app/agent-views.js` | `label: later ? `${label} · ${tr("agmAfterTurn")}` : label,` | `agent-views.test.mjs` |
| `views-raw-title-in-working` | `app/agent-views.js` | `rawTitle(act.title) ? "" : act.title` | `agent-views.test.mjs` |
| `views-raw-title-in-details` | `app/agent-views.js` | `rawTitle(r.title) //// !r.title ?` | `agent-views.test.mjs` |
| `views-error-text-shown` | `app/agent-views.js` | `esc(tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol")))` | `agent-views.test.mjs` |
| `views-error-kind-proto` | `app/agent-views.js` | `tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol"))` | `agent-views.test.mjs` |
| `views-edited-mark-missing` | `app/agent-views.js` | `${ctx.edited && ctx.edited.has(p.id) ?` | `agent-views.test.mjs` |
| `views-edited-mark-after-turn` | `app/agent-views.js` | `const mark = chat.turnOpen && edited.length ?` | `agent-views.test.mjs` |
| `views-edited-mark-on-old-messages` | `app/agent-views.js` | `edited: b === lastUser ? mark : null` | `agent-views.test.mjs` |
| `views-login-copy-missing` | `app/agent-views.js` | `const act = (loggedOut ? buttonHTML({ label: tr("agmRtCopyCmd")` | `agent-views.test.mjs` |
| `views-login-command-missing` | `app/agent-views.js` | ` <code class="agc-code">${esc(LOGIN_CMD)}</code>` | `agent-views.test.mjs` |
| `views-loadfailed-no-recheck` | `app/agent-views.js` | `    + `<div class="agc-card__acts">${buttonHTML({ label: tr("agmRtReche…` | `agent-views.test.mjs` |
| `views-limit-billing-generic` | `app/agent-views.js` | `limit: "agmErrLimit", billing: "agmErrBilling",` | `agent-views.test.mjs` |
| `views-status-no-badges` | `app/agent-views.js` | `{ value: "open", label: tr("agmTabOpen"), badge: counts.open // 0 }` | `agent-views.test.mjs` |
| `segment-badge-zero-drawn` | `app/ds-segment.js` | `(it.badge ? badgeHTML` | `ds-segment.test.mjs` |
| `segment-badge-never` | `app/ds-segment.js` | `(it.badge ? badgeHTML({ text: String(it.badge), size: "sm" }) : "")` | `ds-segment.test.mjs` |
| `mode-key-ignored` | `app/agent-mode.js` | `!!ctl && ctl.key !== key` | `agent-mode.test.mjs` |
| `mode-load-serial` | `app/agent-mode.js` | `const [chats, batch] = await Promise.allSettled([client.taskGet(task, "…` | `agent-mode.test.mjs` |
| `mode-clears-text-typed-meanwhile` | `app/agent-mode.js` | `if (name === "send" && st.text.startsWith(text)) st.text = st.text.slic…` | `agent-mode.test.mjs` |
| `mode-init-no-retry` | `app/agent-mode.js` | `for (let i = 0; i < INIT_TRIES && !disposed; i++) {` | `agent-mode.test.mjs` |
| `mode-load-failure-not-flagged` | `app/agent-mode.js` | `          st.loadFailed = true;           changed();` | `agent-mode.test.mjs` |
| `mode-recheck-no-reload` | `app/agent-mode.js` | `if (!st.loaded && !st.loading) { st.loading = true; try { st.loadFailed…` | `agent-mode.test.mjs` |
| `mode-body-chat-when-not-ready` | `app/agent-mode.js` | `      if (!ready()) return (st.runtime //// st.loaded ? runtimeRowHTML(…` | `agent-mode.test.mjs` |
| `mode-composer-when-not-ready` | `app/agent-mode.js` | `if (st.way !== "inside" //// !usable()) return "";` | `agent-mode.test.mjs` |
| `mode-load-failed-hidden` | `app/agent-mode.js` | `      if (!st.loaded && st.loadFailed) return loadFailedHTML();` | `agent-mode.test.mjs` |
| `mode-stale-ignored` | `app/agent-mode.js` | `if (ev.type === "stale") {` | `agent-mode.test.mjs` |
| `mode-stale-keeps-stream` | `app/agent-mode.js` | `        dead = true; st.error = "ui-token"; closeStream(); changed(["ch…` | `agent-mode.test.mjs` |
| `mode-reopen-never` | `app/agent-mode.js` | `if (!row //// row.live !== "closed" //// !row.sessionId //// openedChat…` | `agent-mode.test.mjs` |
| `mode-reopen-hidden-panel` | `app/agent-mode.js` | `if (disposed //// dead //// !st.shown //// st.way !== "inside"` | `agent-mode.test.mjs` |
| `mode-reopen-other-tab` | `app/agent-mode.js` | `st.tab !== "chat" //// !usable()` | `agent-mode.test.mjs` |
| `mode-card-not-pending` | `app/agent-mode.js` | `        markAnswering(st.chat, card, data.request);         changed(["c…` | `agent-mode.test.mjs` |
| `mode-card-double-click` | `app/agent-mode.js` | `        if (row && row.answered !== null) return; ` | `agent-mode.test.mjs` |
| `mode-card-notfound-failure` | `app/agent-mode.js` | `if (card && e && e.code === "not-found") return;` | `agent-mode.test.mjs` |
| `mode-card-failed-stays-pending` | `app/agent-mode.js` | `      if (card && failed) markAnswering(st.chat, card, data.request, fa…` | `agent-mode.test.mjs` |
| `mode-reconcile-ignores-snapshot-mark` | `app/agent-mode.js` | `(typeof snapMark === "function" && snapMark() === mark0 ? null : openPi…` | `agent-mode.test.mjs` |
| `mode-tab-unchecked` | `app/agent-mode.js` | `TABS.has(data.value) ? data.value : "chat"` | `agent-mode.test.mjs` |
| `mode-edited-not-in-sig` | `app/agent-mode.js` | `, e: b.edited }` | `agent-mode.test.mjs` |
| `mode-waitingfor-not-in-sig` | `app/agent-mode.js` | `, x.waitingFor //// null]` | `agent-mode.test.mjs` |
| `sw-frame-navigation-intercepted` | `app/sw.js` | `  if (["iframe", "frame", "object", "embed"].includes(req.destination))…` | `pwa.test.mjs` |
| `shell-token-for-any-navigate` | `app/serve.py` | ` and self.headers.get('Sec-Fetch-Dest') == 'empty'):` | `test_agent_shell_sw.py` |
| `app-host-hidden-on-load-failure` | `app/agent-mode.css` | `:not([data-agc-tab="chat"]):not([data-agc-fail]) .agc-host{display:none}` | live `agent-mode.test.mjs` (`^12:`) |
| `app-chat-repaint-forgets-answers` | `app/app.js` | `  restoreAsks(el, picked); ` | live `agent-mode.test.mjs` (`^3:`) |
| `app-stale-no-toast` | `app/app.js` | `onAction: () => location.reload(),` | live `agent-mode.test.mjs` (`^5:`) |
| `app-stale-auto-reloads` | `app/app.js` | `function agmStale() {` | live `agent-mode.test.mjs` (`^5:`) |
| `app-focus-no-tab` | `app/app.js` | `  agmFocusTab(focus, scope);   // «Тут»: картка фокусу чи скоупу лежить…` | live `agent-mode.test.mjs` (`^11:`) |
| `model-pre-turn-error-twice` | `app/agent-chat-model.js` | `const dup = !!(err && !had && last && last.kind === "error" && last.err…` | `agent-views.test.mjs` |
| `views-dup-row-rendered` | `app/agent-views.js` | `case "turnEnd": return row.dup ? "" : turnEndHTML(row, ctx.userRow);` | `agent-views.test.mjs` |
| `views-null-mode-invented` | `app/agent-views.js` | `const shown = mode.value == null ? null : UI_MODES.includes(mode.value)…` | `agent-views.test.mjs` |
| `views-updating-unmapped` | `app/agent-views.js` | `busy: "agmErrBusy", updating: "agmErrUpdating", limit:` | `agent-views.test.mjs` |
| `rt-card-prints-raw-warning` | `app/agent-views.js` | `${detail}${busy}<span class="agc-rt__acts">` | `agent-views.test.mjs` |
| `mode-config-not-seeded-from-row` | `app/agent-mode.js` | `if (!st.chat.config) st.chat.config = {` | `agent-mode.test.mjs` |
| `mode-menu-open-posts-twice` | `app/agent-mode.js` | `(creating ////= (async () => {` | `agent-mode.test.mjs` |
| `mode-menu-open-creates-no-chat` | `app/agent-mode.js` | `if (name === "menu-open") { await guard(ensureChat); return; }` | `agent-mode.test.mjs` |
| `mode-lost-chat-strands-the-panel` | `app/agent-mode.js` | `if (st.error === "no-chat" //// (st.error === "not-found" && CHAT_ACTS.…` | `agent-mode.test.mjs` |
| `mode-busy-delete-drops-the-chat` | `app/agent-mode.js` | `await client.taskPost(task, "chat", { action: "delete", chat: st.chatId…` | `agent-mode.test.mjs` |
| `mode-replay-reloads-per-turn` | `app/agent-mode.js` | `if (!ev.replay && RELOAD_BATCH.has(ev.type)) reloadBatch();` | `agent-mode.test.mjs` |
| `mode-live-reloads-uncoalesced` | `app/agent-mode.js` | `if (batchBusy) { batchAgain = true; return; }` | `agent-mode.test.mjs` |
| `mode-seed-from-stale-chats` | `app/agent-mode.js` | `if (fresh) { try { await reloadChats(); } catch { /* лишаємо те, що є *…` | `agent-mode.test.mjs` |
| `mode-open-marked-before-success` | `app/agent-mode.js` | `if (ok) openedChats.add(row.id);` | `agent-mode.test.mjs` |
| `mode-updating-loses-the-text` | `app/agent-mode.js` | `        st.sending = true;       }` | `agent-mode.test.mjs` |
| `fixture-seam-default-dropped` | `tests/live/fixture.mjs` | `...(env.DEAI_AGENT_CLAUDE_CMD !== undefined //// env.DEAI_AGENT_RUNTIME…` | live `agent-mode.test.mjs` (`^14:`) |
| `fixture-shim-not-first-on-path` | `tests/live/fixture.mjs` | `const childPath = `${claudeBin}${path.delimiter}${(env.PATH ?? process.…` | live `agent-mode.test.mjs` (`^14:`) |
| `fixture-legacy-real-deai-home` | `tests/live/fixture.mjs` | `} : { DEAI_HOME: legacyHome }),` | live `agent-mode.test.mjs` (`^15:`) |
| `app-delete-ask-ctl-unbound` | `app/app.js` | `if (ok && agm === ctl && ctl.state.chatId === id) agm.act('chat-delete')` | live `agent-mode.test.mjs` (`^17:`) |
| `app-delete-ask-chat-unbound` | `app/app.js` | `if (ok && agm === ctl && ctl.state.chatId === id) agm.act('chat-delete')` | live `agent-mode.test.mjs` (`^34:`) |
| `app-draft-saved-while-sending` | `app/app.js` | `agm.state.text && !agm.state.sending) agmDrafts.set` | live `agent-mode.test.mjs` (`^32:`) |
| `app-draft-kept-after-task-delete` | `app/app.js` | `if (spaceId) agmDrafts.delete(`${spaceId}//${id}`);` | live `agent-mode.test.mjs` (`^33:`) |
| `live-shift-enter-sends` | `app/ds-reply.js` | `return enterSends && !e.shiftKey && !e.altKey ? "send" : null;` | live `agent-mode.test.mjs` (`^24:`) |
| `live-send-guard-no-sending` | `app/agent-mode.js` | `if (st.sending //// st.waying //// st.way !== "inside") return;   // по…` | live `agent-mode.test.mjs` (`^25:`) |
| `live-poll-in-outside` | `app/agent-mode.js` | `if (disposed //// dead //// st.way !== "inside" //// !st.loaded //// no…` | live `agent-mode.test.mjs` (`^26:`) |
| `app-gate-implicit-space` | `app/app.js` | `return !!currentTaskId && !!sp && !!sp.path && mode3() === 'layout';` | live `agent-mode.test.mjs` (`^28:`) |
| `app-draft-not-restored` | `app/app.js` | `  if (draft !== undefined) { agm.setText(draft); agmDrafts.delete(key);…` | live `agent-mode.test.mjs` (`^18:`) |
| `app-draft-not-saved` | `app/app.js` | `  if (agm && agm.state.text && !agm.state.sending) agmDrafts.set(agm.ke…` | live `agent-mode.test.mjs` (`^18:`) |
| `app-focus-head-not-restored` | `app/app.js` | `  if (agmMountHost()) { agmPaintChat(); agmPaintComposer(); }   agmRefo…` | live `agent-mode.test.mjs` (`^19:`) |
| `app-focus-menu-not-restored` | `app/app.js` | `  }   agmRefocus(fk); } /** Клавіатурний фокус` | live `agent-mode.test.mjs` (`^20:`) |
| `app-composing-not-reset-on-drop` | `app/app.js` | `  agmComposing = false;   if (agm) agm.dispose();` | `agent-mode-drop.test.mjs` (a node test, no browser: the live test 21 depends on time when only this guard is removed) |
| `app-composing-not-reset-on-host-replace` | `app/app.js` | `agentHost.replaceChildren(); agmComposing = false; return; }` | live `agent-mode.test.mjs` (`^30:`) |
| `app-fail-flag-load-failed-only` | `app/app.js` | `if (agm && !agm.loaded() && agm.hostWanted()) agentEl.dataset.agcFail =…` | live `agent-mode.test.mjs` (`^23:`) |
| `app-menu-open-not-wired` | `app/app.js` | `trg.addEventListener('click', () => { if (agm) agm.act('menu-open'); });` | live `agent-mode.test.mjs` (`^1:`) |
| `model-pre-turn-process-error-twice` | `app/agent-views.js` | `    if (b === absorbed) return ""; ` | `agent-views.test.mjs` |
| `mode-config-pick-not-reflected` | `app/agent-mode.js` | `await reloadChats();           if (rowOf()) { st.chat.config = null; se…` | `agent-mode.test.mjs` |
| `mode-reopen-twice` | `app/agent-mode.js` | `if (opening.has(row.id)) return;` | `agent-mode.test.mjs` |
| `mode-deleted-close-ignored` | `app/agent-mode.js` | `if (ev.type === "closed" && ev.reason === "deleted" && !ev.replay) {` | `agent-mode.test.mjs` |
| `mode-stream-opens-after-way-outside` | `app/agent-mode.js` | `if (disposed //// st.way !== "inside" //// !ready()) return;` | `agent-mode.test.mjs` |
| `mode-way-not-serialised` | `app/agent-mode.js` | `if (st.waying //// st.sending) { changed(["head"]); return; } st.waying…` | `agent-mode.test.mjs` |
| `mode-way-during-send` | `app/agent-mode.js` | `if (st.waying //// st.sending) { changed(["head"]); return; } st.waying…` | `agent-mode.test.mjs` |
| `mode-send-during-way` | `app/agent-mode.js` | `if (st.sending //// st.waying //// st.way !== "inside") return;` | `agent-mode.test.mjs` |
| `mode-send-outside` | `app/agent-mode.js` | `if (st.sending //// st.waying //// st.way !== "inside") return;` | `agent-mode.test.mjs` |
| `mode-can-send-outside` | `app/agent-mode.js` | `canSendNow: () => st.way === "inside" && !st.waying && !st.sending` | `agent-mode.test.mjs` |
| `mode-batch-late-overwrites` | `app/agent-mode.js` | `if (!disposed && my === batchSeq) st.batch` | `agent-mode.test.mjs` |
| `mode-send-ok-batch-fail-errors` | `app/agent-mode.js` | `await loadBatch().catch(swallow);   // запит уже прийнято` | `agent-mode.test.mjs` |
| `mode-way-batch-fail-keeps-stream` | `app/agent-mode.js` | `        await loadBatch().catch(swallow);         if (st.way === "insid…` | `agent-mode.test.mjs` |
| `mode-restart-twice` | `app/agent-mode.js` | `if (!id //// opening.has(id)) break;` | `agent-mode.test.mjs` |
| `mode-restart-fail-marks-opened` | `app/agent-mode.js` | `        opening.add(id);         try { await client.taskPost(task, "cha…` | `agent-mode.test.mjs` |
| `mode-send-keeps-sent-prefix` | `app/agent-mode.js` | `if (name === "send" && st.text.startsWith(text)) st.text = st.text.slic…` | `agent-mode.test.mjs` |
| `mode-load-waits-for-runtime` | `app/agent-mode.js` | `if (withRuntime) startRuntime();` | `agent-mode.test.mjs` |
| `mode-lead-before-load` | `app/agent-mode.js` | `leadHTML: () => (st.loaded ? waysHTML({ way: st.way }) : ""),` | `agent-mode.test.mjs` |
| `mode-late-runtime-no-stream` | `app/agent-mode.js` | `st.runtime = v; noteSeam(); ensureStream(false); reopenIfClosed(); chan…` | `agent-mode.test.mjs` |
| `mode-init-retries-after-stale` | `app/agent-mode.js` | `          if (dead) break;                                        // то…` | `agent-mode.test.mjs` |
| `mode-stale-shows-retry-card` | `app/agent-mode.js` | `if (!st.loaded && dead) return errorLineHTML("ui-token");` | `agent-mode.test.mjs` |
| `mode-stale-keeps-polling` | `app/agent-mode.js` | `if (disposed //// dead //// st.way !== "inside" //// !st.loaded //// no…` | `agent-mode.test.mjs` |
| `mode-stale-act-still-posts` | `app/agent-mode.js` | `      if (dead) { if (name === "way") changed(["head"]); return; } ` | `agent-mode.test.mjs` |
| `mode-reset-state-not-from-row` | `app/agent-mode.js` | `    if (!st.chat.stateSeen && typeof r.live === "string" && r.live) st.…` | `agent-mode.test.mjs` |
| `mode-way-ignored-no-repaint` | `app/agent-mode.js` | `{ changed(["head"]); return; } st.waying = true;` | `agent-mode.test.mjs` |
| `mode-way-dead-no-repaint` | `app/agent-mode.js` | `if (dead) { if (name === "way") changed(["head"]); return; }` | `agent-mode.test.mjs` |
| `mode-batch-ui-token-swallowed` | `app/agent-mode.js` | `if (!dead && e && e.code === "ui-token")` | `agent-mode.test.mjs` |
| `app-login-copy-dead` | `app/app.js` | `if (el.dataset.agmAct === 'rt-copy') { frCopy(LOGIN_CMD, 'upCopied'); r…` | live `agent-mode.test.mjs` (`^10:`) |
| `panel-tab-of-key-working` | `app/flow-edits-view.js` | `if (q) return q.state === "working" ? "work" : "open";` | `flow-edits-view.test.mjs` |
| `panel-tab-of-key-done` | `app/flow-edits-view.js` | `return s.done.some((i) => i.key === key) ? "done" : null;` | `flow-edits-view.test.mjs` |
| `views-exitplan-offers-always` | `app/agent-views.js` | `const noAlways = row.tool === "ExitPlanMode" //// long //// row.overflo…` | `agent-views.test.mjs` |
| `views-overflow-offers-always` | `app/agent-views.js` | `const noAlways = row.tool === "ExitPlanMode" //// long //// row.overflo…` | `agent-views.test.mjs` |
| `views-showall-label-missing` | `app/agent-views.js` | `row.what === "other" ? "agmShowAll" : "agmShowFull"` | `agent-views.test.mjs` |
| `views-pending-ignored` | `app/agent-views.js` | `const value = held ?? pend ?? cur;` | `agent-views.test.mjs` |
| `views-pending-equal-marked` | `app/agent-views.js` | `pend != null && pend !== cur` | `agent-views.test.mjs` |
| `views-model-fullid-unmatched` | `app/agent-views.js` | `MODELS.find((m) => typeof v === "string" && v.toLowerCase().includes(m.…` | `agent-views.test.mjs` |
| `views-effort-section-missing` | `app/agent-views.js` | `items.push({ type: "sep" }, { type: "header", label: tr("agmSecEffort")…` | `agent-views.test.mjs` |
| `views-mode-foreign-shown` | `app/agent-views.js` | `mode.value == null ? null : UI_MODES.includes(mode.value) ? mode.value …` | `agent-views.test.mjs` |
| `views-runtime-seam-attr-missing` | `app/agent-views.js` | `${s.seam === true ? ' data-seam="1"' : ""}` | `agent-views.test.mjs` |
| `views-runtime-auth-unknown-as-logged-out` | `app/agent-views.js` | `(state === "ready" && auth === "logged-out")` | `agent-views.test.mjs` |
| `views-runtime-platform-recheck` | `app/agent-views.js` | `(platform ? "" : buttonHTML({ label: tr("agmRtRecheck")` | `agent-views.test.mjs` |
| `views-runtime-busy-missing` | `app/agent-views.js` | `const busy = Number.isInteger(s.busy) && s.busy > 0 ?` | `agent-views.test.mjs` |
| `views-runtime-bad-claude-as-missing` | `app/agent-views.js` | `error: "agmRtBadClaude"` | `agent-views.test.mjs` |
| `views-protocol-row-shown` | `app/agent-views.js` | `if (row.errKind === "protocol") return "";` | `agent-views.test.mjs` |
| `views-task-missing-unmapped` | `app/agent-views.js` | `protocol: "agmErrProtocol", "task-missing": "agmErrTaskMissing" });` | `agent-views.test.mjs` |
| `views-ask-value-is-label` | `app/agent-views.js` | `value="${esc(o.value)}"><span>` | `agent-views.test.mjs` |
| `model-seed-dupes` | `app/agent-chat-model.js` | `if (chat.byId.has(ev.type + ":" + ev.request)) break;` | `agent-chat-model.test.mjs` |
| `model-seed-reopens-closed` | `app/agent-chat-model.js` | `typeof p.request !== "string" //// chat.closedReq.has(p.request)) conti…` | `agent-chat-model.test.mjs` |
| `model-done-forgotten` | `app/agent-chat-model.js` | `chat.closedReq.add(String(ev.request));` | `agent-chat-model.test.mjs` |
| `model-replay-error-gone` | `app/agent-chat-model.js` | `if (e.errKind === "gone" && !ev.replay) chat.gone = true;` | `agent-chat-model.test.mjs` |
| `model-protocol-row` | `app/agent-chat-model.js` | `if (e.errKind === "protocol") break;` | `agent-chat-model.test.mjs` |
| `model-closed-reason-lost` | `app/agent-chat-model.js` | `chat.closedReason = String(ev.reason //// "closed"); break;` | `agent-chat-model.test.mjs` |
| `model-closed-reason-stays` | `app/agent-chat-model.js` | `chat.state = String(ev.state //// ""); chat.closedReason = null;` | `agent-chat-model.test.mjs` |
| `model-config-model-lost` | `app/agent-chat-model.js` | `model: ev.model //// null, mode: ev.mode //// null` | `agent-chat-model.test.mjs` |
| `model-config-held-shared` | `app/agent-chat-model.js` | `held: obj(ev.held), pending: obj(ev.pending) }; break;` | `agent-chat-model.test.mjs` |
| `model-usage-cost-lost` | `app/agent-chat-model.js` | `chat.usage = { used: ev.used, size: ev.size, cost: ev.cost //// null,` | `agent-chat-model.test.mjs` |
| `model-turn-extras-lost` | `app/agent-chat-model.js` | `usage: ev.usage //// null, cost: ev.cost //// null, denials: arr(ev.den…` | `agent-chat-model.test.mjs` |
| `model-commands-ignored` | `app/agent-chat-model.js` | `case "commands": chat.commands = arr(ev.commands)` | `agent-chat-model.test.mjs` |
| `answers-custom-keeps-control-chars` | `app/agent-answers.js` | `.replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === "\n" //// ch === "\t" ? ch…` | `agent-answers.test.mjs` |
| `answers-single-both` | `app/agent-answers.js` | `if (sel.length && !(text && !multi)) out[key] = multi ? sel : sel[0];` | `agent-answers.test.mjs` |
| `answers-multi-no-custom` | `app/agent-answers.js` | `if (text) out[key + "_custom"] = text;` | `agent-answers.test.mjs` |
| `answers-incomplete-ok` | `app/agent-answers.js` | `return questions.every((q) => {` | `agent-answers.test.mjs` |
| `mode-seam-warns-twice` | `app/agent-mode.js` | `!warned.has("seam")` | `agent-mode.test.mjs` |
| `mode-seam-never-warns` | `app/agent-mode.js` | `warn("agent: the test seam DEAI_AGENT_CLAUDE_CMD is active (seam)");` | `agent-mode.test.mjs` |
| `mode-protocol-repaints` | `app/agent-mode.js` | `        if (!ev.replay) warn("agent: protocol error (non-fatal)");     …` | `agent-mode.test.mjs` |
| `mode-protocol-replay-warns` | `app/agent-mode.js` | `if (!ev.replay) warn("agent: protocol` | `agent-mode.test.mjs` |
| `mode-seed-never` | `app/agent-mode.js` | `      seed();       st.stop = st.chatId` | `agent-mode.test.mjs` |
| `mode-reset-no-chats-reload` | `app/agent-mode.js` | `if (!ev.replay && RELOAD_CHATS(ev)) reloadChats()` | `agent-mode.test.mjs` |
| `mode-task-moved-no-reopen` | `app/agent-mode.js` | `openedChats.delete(row.id); reopenIfClosed(); }` | `agent-mode.test.mjs` |
| `mode-task-moved-any-reason` | `app/agent-mode.js` | `ev.type === "closed" && ev.reason === "task-moved"` | `agent-mode.test.mjs` |
| `mode-answers-incomplete-sent` | `app/agent-mode.js` | `if (!answersComplete(askRow.questions, data.answers)) {` | `agent-mode.test.mjs` |
| `mode-recheck-seam-silent` | `app/agent-mode.js` | `        noteSeam();         ensureStream();         break;` | `agent-mode.test.mjs` |
| `client-probe-after-park` | `app/agent-client.js` | `if (closed //// my !== gen) return;` | `agent-client.test.mjs` |
| `client-park-keeps-probe` | `app/agent-client.js` | `parked = true;         gen += 1; ` | `agent-client.test.mjs` |
| `client-ok-without-body` | `app/agent-client.js` | `    if (data === null) throw new AgentError(res.status, "bad-body", nul…` | `agent-client.test.mjs` |
| `client-title-listened` | `app/agent-client.js` | `"config", "usage", "commands", "plan"` | `agent-client.test.mjs` |
| `app-search-stays-on-chat` | `app/app.js` | `if (ev?.type === 'fe-search') { agmSearchTab(ev.query); return null; }` | live `agent-mode.test.mjs` (`^37:`) |
| `panel-search-tab-order` | `app/flow-edits-view.js` | `c.open > 0 ? "open" : c.work > 0 ? "work" : c.done > 0 ? "done" : "open"` | `flow-edits-view.test.mjs` |
| `views-bridge-denied-missing` | `app/agent-views.js` | `const denied = !deniedShown && b.rows.some(bridgeDenied);` | `agent-views.test.mjs` |
| `views-bridge-denied-per-block` | `app/agent-views.js` | `if (denied) deniedShown = true;` | `agent-views.test.mjs` |
| `views-bridge-denied-no-turn-reset` | `app/agent-views.js` | `if (b.kind === "user") { userRow = b; deniedShown = false; }` | `agent-views.test.mjs` |
| `views-bridge-denied-any-status` | `app/agent-chat-model.js` | `row.kind === "tool" && row.status === "failed" && String(row.tail` | `agent-views.test.mjs` |
| `css-statusbar-items-default-padding` | `app/agent-mode.css` | `.agc-statusbar .ds-seg__item{padding:0 var(--ds-g-2);gap:var(--ds-g-2)}` | live `agent-mode.test.mjs` (`^36:`) |
| `app-composer-repaint-closes-menu` | `app/app.js` | `if (agmComposing //// slot.querySelector('.ds-menu:popover-open')) {` | live `agent-mode.test.mjs` (`^35:`) |
| `app-menu-close-no-flush` | `app/app.js` | `if (e.newState === 'closed' && e.target.matches?.('.ds-menu') && agmPar…` | live `agent-mode.test.mjs` (`^35:`) |
| `app-bar-repaint-drops-focus` | `app/app.js` | `if (barFocus && (!document.activeElement ////` | live `iterations-list.test.mjs` (whole file, `il_guard.py`) |
| `app-bar-refocus-steals` | `app/app.js` | `const barFocus = a0 && a0 !== document.body && bar.contains(a0) ? barFo…` | live `iterations-list.test.mjs` (whole file, `il_guard.py`) |
| `css-dead-rule-left` | `app/agent-mode.css` | `.agc-q-row{` | `agent-mode-css.test.mjs` |
