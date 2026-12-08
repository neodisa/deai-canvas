# Agent Mode, Stage A4: Settings, Background Ask, Update-Busy, Full Live Suite and Stage A Release Prep Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish stage A around the panel of plan A3: the «Режим агента» section of Settings (runtime rows, built so plan A5 can add the per-space parts below them), one toast and one Dock badge for questions waiting in background tasks, the update dialog that waits for (or stops) working agents and never loses the outcome, the end-to-end live suite of the spec's A9, and the release prep of stage A (CHANGELOG bullets under `## [Unreleased]`, gates, the hand checklist). The version bump and the release commit are NOT here: stages A and B ship together (spec A10).

**Architecture:** Machine-level pieces (Settings section, ask poll and badge, update dialog) live in `app.js` next to a small holder (`agmRt`) because Settings and the dialog open where no task controller exists. Their rules are pure functions in `agent-chat-model.js`, `claude-status.js` and `update-model.js` with unit tests; the glue is thin and proven by the live suite. The update outcome (refused, manual restart, new process) comes from the server (`idleUpdate` of A2), never from guessing. The release prep is a CHANGELOG edit, a guard test and a hand checklist.

**Tech Stack:** Browser ES modules; node `--test`; Playwright against the fake ACP agent; Python stdlib for the mutation runner.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, sections A1 (runtime UI), A3a (the section's placement), A8a (parallel work), A9 (tests), A10 (release); the A2 routes `runtime` (full and `?busy=1`), `asks`, `update-when-idle`, `update-stop` and the `idleUpdate` state; the A3 panel (`onStale`, the controller key `space|task`, «Тут» always selectable); the review findings F10, F11, F14, F17, F21–F25 of round 1 and 1–23 of round 2, and the controller's decisions. **Plans A1, A2 and A3 are already implemented**; their head is the starting point (Task 0 checks it).

---

## Shared rules (all stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard and route gets a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation. A `TIMEOUT` is not a kill: it is a failure to investigate.
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch the update path (it stops processes) or the release. After the commit of such a task a second agent reviews that task's diff alone, and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, `~/.claude` settings, `~/deai-*`, `~/Liga` or `~/.gitconfig`. Live tests use `boot` of `tests/live/_agent-kit.mjs` (`startServer(…, { spaces })`: temporary `HOME` and `DEAI_HOME`), no network, no real `claude`, no real adapter, no probe of `claude` or of a login shell: a test that wants an unready environment passes `DEAI_AGENT_RUNTIME_FAKE=<state>` (A2's isolated-only seam), and a test that wants a ready one passes a scenario (the adapter seam makes the runtime ready without probing). The update is NEVER applied by a test: the server is isolated, so `apply` refuses without the seam `DEAI_UPDATE_TEST_APPLY`; the tests stub the answers of `GET /api/update`, of `GET /api/agent/runtime` and of the two update POST routes, and one test proves that the real routes refuse. The canvas server handles SIGTERM and SIGHUP since A2, but the fake agent also exits when its stdin closes, so live tests still assert by parent pid that no `fake_agent.py` child of the canvas pid remains. Run Python with `python3 -B`.
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. Every UI string goes through `t()` with uk/en keys. No captions the owner did not ask for (the spec's own texts are fine), no raw error codes or tool names in the UI.
7. **DS only.** Settings use the existing `.set-row`/`.ctl` patterns; the update dialog keeps its own plain buttons; toasts are the DS toast, `showToast(dsToastHost(), {…})`, as `pollAgentShow` does. No new component.

## File map (plan A4)

| File | Responsibility |
|---|---|
| `app/settings-model.js`, `app/connections-view.js`, `app/agent-views.js` | The «Режим агента» section of Settings, in the SPACE group next to AGENTS.md: `agentSectionHTML` renders a list of parts (`AGENT_SECTION_PARTS`; the first is the runtime row `settingsAgentHTML`; plan A5 appends the per-space parts below it), actions via `data-th="rt"` |
| `app/agent-chat-model.js` | `askToasts` and `askToastPlan` (one toast per fresh background ask), `stashBack`/`takeBack` (queue texts that did not go), `installPollStep` |
| `app/claude-status.js` | `badgeFor(view, asks)`: the ONE function that decides the Dock badge from the open task's beat and the asks total |
| `app/agent-mode.js` | `prefill(text)`: the returned text lands in the composer before what is typed |
| `app/update-model.js`, `app/update-view.js`, `app/styles.css` | Dialog code `agents`, `effectiveBlocked`, `idleStep`; the two actions «Оновити, коли закінчать» / «Зупинити й оновити» on their own wrapping row |
| `app/app.js` | Machine-level runtime holder with seq guard and install polling, `pollAgentAsks` (toast and badge), the update dialog glue and watcher, `agmApplyBack` |
| `app/i18n.js` | `setSecAgent`, `agmRtChecking`, `agmAsk*`, `upAgents_*`, `upIdleLate` |
| `tests/fixtures/acp/scenarios/` | `hold_12s` (a turn that ends by itself after 12 s); the existing `quiet` waits for a cancel |
| tests | `agent-settings`, `agent-asks-back`, `agent-update-busy` unit tests; appended cases in `agent-mode`, `claude-status`, `settings-model`, `connections-view`, `connections-wiring`, `whats-new-data`; live `agent-flows.test.mjs` |
| release prep | `CHANGELOG.md` (`## [Unreleased]`), `tests/whats-new-data.test.mjs`, the hand checklist and the gates |

Live port band of this plan: `42000`–`43199`, twelve separate `*_PORT_BASE` constants in `tests/live/agent-flows.test.mjs` (plan A3 owns `40000`–`40999`; `tests/live-ports.test.mjs` sees every constant because each is its own `const … PORT_BASE = …;` line). Tests of one file run one after another, so several tests may share one constant.

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed in this task.

- [ ] **Step 1: A3 is in the tree and green**

```bash
git rev-parse --abbrev-ref HEAD
git status --short | head
ls app/agent-mode.js app/agent-views.js app/agent-chat-model.js app/agent-client.js tests/live/_agent-kit.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: `feat/agent-mode`; empty status for this plan's paths; all files exist; `# fail 0` twice. If the live run is red, stop.

- [ ] **Step 2: The A1, A2 and A3 names this plan relies on**

```bash
grep -n "_AGENT_MACHINE\|DEAI_AGENT_RUNTIME_FAKE\|_IDLE_UPDATE\|busy') == \['1'\]" app/serve.py | head -8
grep -n "idleUpdate\|def update_when_idle\|def working" app/serve.py app/agent_hub.py | head -6
grep -n "const agmClient\|function agmStale\|function agmEnsure\|function waitForRestart\|async function openUpdateDialog\|window.__dcWhatsNewCheck\|^const BAR_ACTIONS" app/app.js
grep -n "export const isStale\|    key,$\|prefill" app/agent-mode.js
grep -n "export function asksByTask\|^const arr" app/agent-chat-model.js
grep -rn "PORT_BASE = 4[23][0-9][0-9][0-9]" tests/live | wc -l
```

Expected: the machine routes are listed in `_AGENT_MACHINE`, the seam name and `_IDLE_UPDATE` exist, `idleUpdate` is added to the full `runtime` answer, `update_when_idle` and `working` exist; every app.js name exists once; `isStale` and `key` exist in the controller and `prefill` does NOT yet; `asksByTask` and `arr` exist; the band count is `0` (the band is free). A name that is missing means the earlier plan is not (fully) implemented: stop and report.

- [ ] **Step 3: Anchors this plan edits** (line numbers at the A1+A2+A3 head; re-read them, the finds below match by text, not by line)

| Edit | File | Line | What is there |
|---|---|---|---|
| sections | `app/settings-model.js` | 6, 15 | `SECTIONS` and the `agents` item of `ITEMS` |
| older guards | `tests/settings-model.test.mjs`, `tests/connections-view.test.mjs`, `tests/connections-wiring.test.mjs` | 6 / 684 / 493 | the section list, «шість кнопок навігації», the pinned `csec` line |
| runtime views | `app/agent-views.js` | 41, 56, 61-62 | the `arr` helper, the inline action map and the inline adapter-error text of `runtimeRowHTML` |
| settings view | `app/connections-view.js` | 36, 268 | the `settings-model` import, `if (sec === "app")` |
| controller | `app/agent-mode.js` | 158 | `setText(v) { … }` |
| badge | `app/claude-status.js` | 15, 26 | `badgeFor`, `applyBadge` |
| update model | `app/update-model.js` | 50, 56 | `codeKey`, `blockedHelp` |
| update view | `app/update-view.js` | 16, 81, 86, 96 | the import, the `why` line, `const off`, the button row |
| css | `app/styles.css` | 424 | `.up .up-st` |
| imports | `app/app.js` | 47, 49, 94 | `agent-mode` import, `agent-views` import, `update-model` import list |
| holder and settings glue | `app/app.js` | 373, 6597, 6703, 6787 | `agentsSt`, `case 'csec'`, `connView`, `loadAgents()` in `loadConn` |
| badge and polls | `app/app.js` | 9387, 9473-9474, `visibilitychange` near 9490 | `paintClaude`, the start-up polls, the handler |
| back texts | `app/app.js` | 3409 | `agm.init();` in `agmEnsure` |
| update dialog | `app/app.js` | 5054, 5101, 5124 | `waitForRestart`, `askForm(() => updateDialogHTML({`, `async onSubmit` |
| strings | `app/i18n.js` | 1014, 2927 | `setSecKeys` in uk and en |

- [ ] **Step 4: The mutation workspace** (outside the repo; its path is derived, so every block that uses it starts with the same `MUT=` line)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"; mkdir -p "$MUT"
echo "$MUT"
```

Save the script of **Appendix A** as `$MUT/mutate.py`. The plan of stage A3 keeps its own runner in its own directory (`deai-agent-a3-mut`); a gate that runs it re-derives that path in the same block.

## Task 1: Strings

**Files:** Modify `app/i18n.js`. **Dedicated reviewer:** no.

New keys: `setSecAgent` («Режим агента», the Settings navigation item), `agmRtChecking` (the Settings row while the state is being read), `agmAskPerm(task)`, `agmAskQuest(task)`, `agmAskAway`, `agmAskMany(n)` and `agmAskGo` (the background toast: the spec's own wording «Агент у задачі «…» чекає дозволу» with the action «Відкрити»; a question says «відповіді»; a task whose title is not known, for example in another space, gets the neutral text instead of a raw id), `upAgents_why(n)`, `upAgents_idle`, `upAgents_stop`, `upAgents_waiting` (the update dialog; spec A8a: «Агенти працюють у N задачах») and `upIdleLate` (the 30-minute wait of the background update ended, the update is still waiting). The Settings row reuses the A3 keys (`agmRtTitle`, the state texts, `agmRtInstall`, `agmRtUpdate`, `agmRtRetry`, `agmRtRecheck`, `agmRtCopyCmd`, `agmRtLoginHow`, `agmRtUnknown`, the adapter-error sentences).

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
```

- [ ] **Step 2: Run the parity guards**

Run: `node --test tests/i18n*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: `# fail 0` (the files are `i18n.test.mjs`, `i18n-keys.test.mjs`, `i18n-literals.test.mjs` and the three feature guards).

- [ ] **Step: Commit**

```bash
git add -- app/i18n.js
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): strings for Settings, background ask and the update dialog" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/i18n.js
```

## Task 2: Settings section «Режим агента» (F10, F25, round-2 11 and 19)

**Why.** Settings is a SCREEN opened on «Домі», where no task and therefore no controller exists, so the runtime snapshot is kept in a machine-level holder in `app.js` (`agmRt`). Per the owner (spec A1 and A3a) the section lives in the SPACE group («Простір · {імʼя}») next to AGENTS.md; its first rows are the runtime rows, which belong to the machine and look the same in every space. The per-space parts of A3a («Хуки», «Скіли») are plan A5's: this task renders the section body as a list of parts (`AGENT_SECTION_PARTS`, one function per part, the first is the runtime row) so A5 appends below without touching the runtime row, and it implements none of them.

The row is never blank. While nothing is read yet it says «Перевіряю середовище…» (no buttons); when the first read failed it says «Стан невідомий» with «Повторити». The state is re-read at every entry into Settings (also when the remembered section is already `agent`) and on a click on the section; concurrent reads are ordered by a sequence number, so a slower older answer never overwrites a newer one; the screen repaints only when the state or the adapter changed; while the state is `installing` it is polled every 2 s (`installPollStep`: at most 150 times, stops when another state arrives, when the section is left, or when the page's token went stale). The row speaks one language with the panel's card: the same state texts, the same action map (`RT_ACTION_KEYS`) and the same adapter-error sentences (one function, `adapterWhy`, used by both), a «Скопіювати команду» for «not logged in» (`data-th="rt"` value `copy`, through the same `frCopy` helper as A3), and the `busy` answer of `runtime/install` shown as the same sentence. Two older guards that pin the section list and the `csec` line are updated in the same commit.

**Files:** Modify `app/settings-model.js`, `app/agent-views.js`, `app/agent-chat-model.js`, `app/connections-view.js`, `app/app.js`, `tests/settings-model.test.mjs`, `tests/connections-view.test.mjs`, `tests/connections-wiring.test.mjs`; Create `tests/agent-settings.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests**

Create `tests/agent-settings.test.mjs`:

```js
// «Режим агента» у налаштуваннях (A4): розділ у групі простору поруч з AGENTS.md, рядок середовища в розмітці `.set-row`, частини розділу, кнопки `data-th="rt"`, опит встановлення.
import assert from "node:assert/strict";
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { connPageHTML } from "../app/connections-view.js";
import { AGENT_SECTION_PARTS, LOGIN_CMD, agentSectionHTML, runtimeRowHTML, settingsAgentHTML } from "../app/agent-views.js";
import { INSTALL_POLL_MAX, installPollStep } from "../app/agent-chat-model.js";
import { SECTIONS, navItems, readSec } from "../app/settings-model.js";

const EVIL = '<img src=x onerror=alert(1)>"\'';
const SP = { id: "studio", name: "Studio", path: "/u/work/studio", capabilities: { publish: null, comments: null, tokens: null } };
const view = (o = {}) => ({ space: SP, list: [], failed: null, busy: new Map(), sec: "agent", ...o });
const STATE_KEYS = {
  ready: "agmRtReady", "no-node": "agmRtNoNode", "old-node": "agmRtOldNode", "not-installed": "agmRtNotInstalled", "needs-update": "agmRtNeedsUpdate",
  installing: "agmRtInstalling", error: "agmRtError", "no-claude": "agmRtNoClaude", "not-logged-in": "agmRtNotLoggedIn",
};
const acts = (h) => [...h.matchAll(/data-th="rt" data-v="(\w+)"/g)].map((m) => m[1]);

test.beforeEach(() => setLang("uk"));

test("розділ «Режим агента» — у групі ПРОСТОРУ відразу після AGENTS.md; читається зі сховища", () => {
  assert.ok(SECTIONS.includes("agent"));
  assert.equal(readSec("agent"), "agent");
  const it = navItems();
  assert.deepEqual(it.map((x) => x.id).slice(2, 5), ["agents", "agent", "app"]);
  assert.deepEqual(it.find((x) => x.id === "agent"), { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" });
  for (const lang of ["uk", "en"]) assert.equal(typeof DICT[lang].setSecAgent, "string", lang);
});

test("рядок середовища: кожен стан — своїм текстом і своєю дією", () => {
  const want = {
    ready: [], "no-node": ["recheck"], "old-node": ["recheck"], "not-installed": ["install", "recheck"], "needs-update": ["install", "recheck"],
    installing: [], error: ["install", "recheck"], "no-claude": ["recheck"], "not-logged-in": ["copy", "recheck"],
  };
  for (const [state, key] of Object.entries(STATE_KEYS)) {
    const h = settingsAgentHTML({ state, adapter: {} });
    assert.match(h, /class="set-row" data-state="/);
    assert.ok(h.includes(`data-state="${state}"`), state);
    assert.ok(h.includes(DICT.uk[key]), `${state}: текст «${DICT.uk[key]}»`);
    assert.deepEqual(acts(h), state === "ready" ? ["recheck"] : want[state], state);
  }
  assert.match(settingsAgentHTML({ state: "not-installed" }), /data-v="install"[^>]*>Встановити</);
  assert.match(settingsAgentHTML({ state: "needs-update" }), /data-v="install"[^>]*>Оновити</);
  assert.match(settingsAgentHTML({ state: "error" }), /data-v="install"[^>]*>Повторити</);
});

test("не залогінений: команда входу видна й має кнопку «Скопіювати команду»", () => {
  const h = settingsAgentHTML({ state: "not-logged-in" });
  assert.ok(h.includes(LOGIN_CMD) && h.includes(DICT.uk.agmRtLoginHow));
  assert.match(h, /data-th="rt" data-v="copy"[^>]*>Скопіювати команду</);
});

test("готовий: версія адаптера; помилка адаптера — реченням, а не кодом; невідомий рядок npm екранується", () => {
  assert.match(settingsAgentHTML({ state: "ready", adapter: { version: "0.115.0" } }), /0\.115\.0/);
  for (const [code, key] of [["no-pin", "agmRtErrNoPin"], ["adapter-missing", "agmRtErrMissing"], ["write-failed", "agmRtErrWrite"], ["busy", "agmRtErrBusy"]]) {
    for (const state of ["error", "needs-update"]) {
      const h = settingsAgentHTML({ state, adapter: { error: code } });
      assert.ok(h.includes(DICT.uk[key]), `${state}/${code}`);
      assert.ok(!h.includes(`· ${code}`), "сирий код не показується");
    }
  }
  const evil = settingsAgentHTML({ state: "error", adapter: { error: EVIL } });
  assert.doesNotMatch(evil, /<img/i, "текст помилки адаптера екранується");
  assert.doesNotMatch(settingsAgentHTML({ state: "ready", adapter: { version: EVIL } }), /<img/i, "версія адаптера теж екранується");
  assert.doesNotMatch(settingsAgentHTML({ state: "ready", adapter: { error: "no-pin" } }), /Ця збірка Deai/, "у готовому стані причина не показується");
  assert.equal(adapterWhyLike(runtimeRowHTML({ state: "error", adapter: { error: "no-pin" } })), adapterWhyLike(settingsAgentHTML({ state: "error", adapter: { error: "no-pin" } })), "панель і налаштування кажуть одне");
});
const adapterWhyLike = (h) => (h.match(/Ця збірка Deai[^<]*/) || [""])[0];

test("англійська: тексти й кнопки з англійського словника", () => {
  setLang("en");
  const h = settingsAgentHTML({ state: "not-installed" });
  assert.ok(h.includes(DICT.en.agmRtNotInstalled) && h.includes(DICT.en.agmRtInstall));
});

test("стан від сервера — дані: імена з прототипу не валять розмітку, невідомий стан читається «невідомо»", () => {
  for (const state of ["constructor", "__proto__", "toString", "weird", 3, null]) {
    const h = settingsAgentHTML({ state, adapter: {} });
    assert.match(h, /data-state="unknown"/, String(state));
    assert.ok(h.includes(DICT.uk.agmRtUnknown) && acts(h).join() === "recheck", String(state));
  }
  assert.doesNotThrow(() => settingsAgentHTML({ state: "error", adapter: { error: "constructor" } }));
  assert.doesNotThrow(() => settingsAgentHTML({ state: "error", adapter: "x" }));
});

test("ще не прочитано — рядок «Перевіряю…» без кнопок; читання не вдалось — «Стан невідомий» і «Повторити»", () => {
  const loading = settingsAgentHTML(null);
  assert.match(loading, /data-state="loading"/);
  assert.ok(loading.includes(DICT.uk.agmRtChecking));
  assert.deepEqual(acts(loading), []);
  const failed = settingsAgentHTML(null, { failed: true });
  assert.match(failed, /data-state="failed"/);
  assert.ok(failed.includes(DICT.uk.agmRtUnknown));
  assert.match(failed, /data-th="rt" data-v="recheck"[^>]*>Повторити</);
  assert.equal(settingsAgentHTML(undefined, { failed: false }).includes("data-state=\"loading\""), true);
});

test("розділ — список частин: перша частина — рядок середовища, наступні плани дописують свої нижче", () => {
  assert.equal(typeof AGENT_SECTION_PARTS[0], "function");
  const first = agentSectionHTML({ runtime: { state: "ready", adapter: { version: "1.2.3" } } });
  assert.match(first, /data-state="ready"/);
  AGENT_SECTION_PARTS.push(() => '<div id="later-part"></div>');
  try {
    const h = agentSectionHTML({ runtime: { state: "ready", adapter: {} } });
    assert.ok(h.indexOf('data-state="ready"') < h.indexOf('id="later-part"'), "додана частина стоїть НИЖЧЕ рядка середовища");
  } finally { AGENT_SECTION_PARTS.pop(); }
  assert.doesNotMatch(agentSectionHTML({ runtime: null }), /later-part/);
});

test("сторінка налаштувань: навігація, заголовок, рядок середовища; кнопки середовища лише в цьому розділі", () => {
  const h = connPageHTML(view({ runtime: { state: "ready", adapter: { version: "1.2.3" } } }));
  assert.match(h, /<h1 class="th-h" id="cn-title">Режим агента<\/h1>/);
  assert.match(h, /class="set-row" data-state="ready"/);
  assert.match(h, /data-th="csec" data-v="agent" aria-current="page"/);
  assert.ok(h.indexOf('data-v="agents"') < h.indexOf('data-v="agent"') && h.indexOf('data-v="agent"') < h.indexOf("Застосунок</h6>"), "кнопка стоїть у групі простору після AGENTS.md");
  assert.doesNotMatch(connPageHTML(view({ sec: "app", general: {} })), /data-th="rt"/);
  assert.match(connPageHTML(view({ runtime: null })), /data-state="loading"/, "перший малюнок до відповіді — не порожній");
  assert.match(connPageHTML(view({ runtime: null, runtimeFailed: true })), /data-state="failed"/);
});

test("опит встановлення: триває, лише поки стан `installing`, розділ відкритий і не вийшов ліміт", () => {
  assert.equal(INSTALL_POLL_MAX, 150);
  assert.equal(installPollStep({ ticks: 1, state: "installing", open: true }), "continue");
  assert.equal(installPollStep({ ticks: 1, state: "ready", open: true }), "stop", "інший стан — кінець");
  assert.equal(installPollStep({ ticks: 1, state: undefined, open: true }), "stop");
  assert.equal(installPollStep({ ticks: 1, state: "installing", open: false }), "stop", "розділ покинули");
  assert.equal(installPollStep({ ticks: INSTALL_POLL_MAX - 1, state: "installing", open: true }), "continue");
  assert.equal(installPollStep({ ticks: INSTALL_POLL_MAX, state: "installing", open: true }), "stop", "стеля 150 кроків");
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

- [ ] **Step 2: Run them and watch them fail**

Run: `node --test tests/agent-settings.test.mjs tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs`

Expected: FAIL (`settingsAgentHTML` is not exported; the section `agent` is unknown; the pinned `csec` line does not match yet).

- [ ] **Step 3: Implement**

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

**Edit 9: `app/agent-views.js`.** The shared action map.

Find (exactly once):

```js
const arr = (x) => (Array.isArray(x) ? x : []);
/** Номер піна для бульбашки
```

Replace with:

```js
/** Дія кнопки за станом середовища: поставити, оновити, повторити (решта станів дії над адаптером не мають). Той самий набір у панелі й у налаштуваннях. */
const RT_ACTION_KEYS = Object.freeze({ "not-installed": "agmRtInstall", "needs-update": "agmRtUpdate", error: "agmRtRetry" });
const arr = (x) => (Array.isArray(x) ? x : []);
/** Номер піна для бульбашки
```

**Edit 10: `app/agent-views.js`.**

Find (exactly once):

```js
  const label = own({ "not-installed": "agmRtInstall", "needs-update": "agmRtUpdate", error: "agmRtRetry" }, state, null);
```

Replace with:

```js
  const label = own(RT_ACTION_KEYS, state, null);
```

**Edit 11: `app/agent-views.js`.** One function for the adapter's reason, used by the panel's card and by Settings.

Find (exactly once):

```js
    ? `<span class="agc-rt__why">${esc(Object.hasOwn(ADAPTER_ERROR_KEYS, adapter.error) ? tr(ADAPTER_ERROR_KEYS[adapter.error]) : short(adapter.error, 160))}</span>` : "";
```

Replace with:

```js
    ? `<span class="agc-rt__why">${esc(adapterWhy(adapter.error))}</span>` : "";
```

**Append: `app/agent-views.js`.**

```js
/** Причина відмови адаптера простою мовою: відомий код — своїм реченням, решта — останній рядок npm (в один рядок). Одна функція для картки панелі й для налаштувань. */
function adapterWhy(code) {
  return Object.hasOwn(ADAPTER_ERROR_KEYS, code) ? tr(ADAPTER_ERROR_KEYS[code]) : short(code, 160);
}

/**
 * Рядок середовища в налаштуваннях (рівень МАШИНИ: налаштування відкриваються на «Домі», де контролера задачі нема). Той самий стан, ті самі речення й та сама мапа дій, що в картці
 * панелі, але в розмітці `.set-row` решти розділів; кнопки несуть `data-th="rt"` (`install`, `copy`, `recheck`; їх клікає `app.js`, поза панеллю агента). Рядок не буває порожнім:
 * `snap` ще немає — «Перевіряю…» без кнопок; читання не вдалось (`failed`) — «Стан невідомий» і «Повторити». Стан від сервера — дані: невідомий (і імена з прототипу) читається «невідомо».
 */
export function settingsAgentHTML(snap, { failed = false } = {}) {
  const btn = (v, text, cls) => `<button type="button" class="ctl ${cls}" data-th="rt" data-v="${v}">${esc(text)}</button>`;
  const row = (state, lead, buttons) => `<div class="set-rows"><div class="set-row" data-state="${esc(state)}"><div class="set-row-l"><span class="set-row-t">${esc(tr("agmRtTitle"))}</span>`
    + `<span class="set-row-s" role="status">${lead}</span></div><div class="set-row-a">${buttons}</div></div></div>`;
  if (!snap || typeof snap !== "object") {
    return failed ? row("failed", esc(tr("agmRtUnknown")), btn("recheck", tr("agmRtRetry"), "ctl--pri")) : row("loading", esc(tr("agmRtChecking")), "");
  }
  const state = typeof snap.state === "string" && Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown";
  const adapter = snap.adapter && typeof snap.adapter === "object" ? snap.adapter : {};
  const label = own(RT_ACTION_KEYS, state, null);
  const why = (state === "error" || state === "needs-update") && typeof adapter.error === "string" && adapter.error ? esc(adapterWhy(adapter.error)) : "";
  const detail = state === "ready" && typeof adapter.version === "string" && adapter.version ? esc(adapter.version)
    : state === "not-logged-in" ? `${esc(tr("agmRtLoginHow"))} <code class="agc-code">${esc(LOGIN_CMD)}</code>` : why;
  const buttons = (label ? btn("install", tr(label), "ctl--pri") : "") + (state === "not-logged-in" ? btn("copy", tr("agmRtCopyCmd"), "ctl--pri") : "")
    + (state === "installing" ? "" : btn("recheck", tr("agmRtRecheck"), "ctl--out"));
  return row(state, esc(tr(own(RUNTIME_KEYS, state, "agmRtUnknown"))) + (detail ? ` · ${detail}` : ""), buttons);
}

/**
 * Частини розділу «Режим агента» згори вниз; кожна — функція `(v) => HTML` над видом сторінки налаштувань. Перша — рядок середовища (воно одне на машину). Частини для простору
 * («Хуки», «Скіли», спека A3a) дописує план A5 НИЖЧЕ: нова частина — новий елемент цього списку, рядок середовища не міняється.
 */
export const AGENT_SECTION_PARTS = [(v) => settingsAgentHTML(v.runtime, { failed: v.runtimeFailed === true })];
export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) => part(v || {})).join("");
```

**Append: `app/agent-chat-model.js`.**

```js
/** Опит встановлення (налаштування й панель): не довше 150 кроків по 2 с, лише поки стан `installing` і розділ відкритий. → `"continue" | "stop"`. */
export const INSTALL_POLL_MAX = 150;
export const installPollStep = ({ ticks, state, open }) => (open && state === "installing" && ticks < INSTALL_POLL_MAX ? "continue" : "stop");
```

**Edit 12: `app/connections-view.js`.**

Find (exactly once):

```js
import { navItems, readSec, trustWaitingOf } from "./settings-model.js";
```

Replace with:

```js
import { navItems, readSec, trustWaitingOf } from "./settings-model.js";
import { agentSectionHTML } from "./agent-views.js";
```

**Edit 13: `app/connections-view.js`.**

Find (exactly once):

```js
  if (sec === "app") return wrap(generalBodyHTML(v.general));
```

Replace with:

```js
  if (sec === "app") return wrap(generalBodyHTML(v.general));
  if (sec === "agent") return wrap(agentSectionHTML(v));
```

Now the glue in `app.js` for Settings: the imports, the holder, the load on entry, the section switch, the action case, the view model and the functions.

**Edit 14: `app/app.js`.**

Find (exactly once):

```js
import { LOGIN_CMD } from './agent-views.js';
```

Replace with:

```js
import { LOGIN_CMD, errorText } from './agent-views.js';
import { installPollStep } from './agent-chat-model.js';
```

**Edit 15: `app/app.js`.**

Find (exactly once):

```js
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
```

Replace with:

```js
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
/* Середовище агента на рівні МАШИНИ: «Режим агента» в налаштуваннях відкривається на «Домі», де контролера задачі (`agm`) нема. `data` — `GET /api/agent/runtime` (`null` — ще не читали),
   `failed` — перше читання не вдалось, `seq` упорядковує відповіді (спізніла не затирає свіжу), `timer` — опит встановлення (кожні 2 с, `installPollStep`). Оголошено ТУТ, бо `connView`
   читає його з першого `paintHome`. `agmUiStale` — токен UI застарів (канвас перезапущено): тост «Оновити сторінку» один, його показує `onStale` клієнта, а опити машини далі мовчать. */
const agmRt = { data: null, failed: false, seq: 0, timer: 0, ticks: 0 };
let agmUiStale = false;
const agmUiDead = (e) => { if (e?.code === 'ui-token') { agmUiStale = true; return true; } return false; };
```

**Edit 16: `app/app.js`.**

Find (exactly once):

```js
  loadAgents();
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
```

Replace with:

```js
  loadAgents();
  agmRtLoad(true);   // «Режим агента»: середовище перечитується при кожному вході в налаштування (також коли памʼятається саме цей розділ)
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
```

**Edit 17: `app/app.js`.**

Find (exactly once):

```js
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'upd') pollUpdate(); } break;
      case 'ag': agentsAction(v, b); break;
```

Replace with:

```js
      case 'csec': if (readSec(v) !== connSec) { setConnSec(v); paintHome(); if (connSec === 'agents') loadAgents(); if (connSec === 'agent') agmRtLoad(true); if (connSec === 'upd') pollUpdate(); } break;
      case 'ag': agentsAction(v, b); break;
      case 'rt': agmRtAction(v); break;
```

**Edit 18: `app/app.js`.**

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

**Edit 19: `app/app.js`.**

Find (exactly once):

```js
/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`;
```

Replace with:

```js
/** Що в знімку середовища видно в рядку: стан і адаптер (решта — `busy`, `idleUpdate` — перемальовки не потребує). */
const rtSig = (d) => JSON.stringify(d ? [d.state, d.adapter] : null);
/**
 * Одне читання середовища (`fresh` — без кешу сервера). Відповіді впорядковує `seq`: спізніла відповідь старішого запиту не затирає свіжішу. Перемальовка — лише коли рядок
 * справді змінився. Збій без жодного знімка — «Стан невідомий» з «Повторити»; збій при вже наявному знімку лишає його. `ui-token` — тост уже показано, тут мовчимо.
 */
async function agmRtRead(fresh) {
  const seq = ++agmRt.seq;
  let next;
  try { next = await agmClient.machineGet(fresh ? 'runtime?fresh=1' : 'runtime'); } catch (e) {
    if (agmUiDead(e) || seq !== agmRt.seq) return;
    if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repaintSettingsSec('agent'); }
    return;
  }
  if (seq !== agmRt.seq) return;
  const changed = agmRt.failed || rtSig(next) !== rtSig(agmRt.data);
  agmRt.data = next; agmRt.failed = false;
  if (changed) repaintSettingsSec('agent');
}
async function agmRtLoad(fresh) {
  if (agmRt.failed) { agmRt.failed = false; repaintSettingsSec('agent'); }   // «Повторити»: знову рядок «Перевіряю…»
  await agmRtRead(fresh);
  agmRtPoll();
}
/** Поки середовище `installing`, його стан перечитується кожні 2 с: до іншого стану, до ліміту (`installPollStep`), до виходу з розділу чи до застарілого токена. */
function agmRtPoll() {
  if (agmRt.timer || agmRt.data?.state !== 'installing') return;
  agmRt.ticks = 0;
  agmRt.timer = setInterval(async () => {
    agmRt.ticks += 1;
    await agmRtRead(true);
    const open = connOpen() && connSec === 'agent';
    if (agmUiStale || installPollStep({ ticks: agmRt.ticks, state: agmRt.data?.state, open }) === 'stop') { clearInterval(agmRt.timer); agmRt.timer = 0; }
  }, 2000);
}
/** `data-th="rt"`: «Встановити / Оновити / Повторити» (`runtime/install` лише стартує потік, далі опит), «Скопіювати команду» входу й «Перевірити знову». */
async function agmRtAction(v) {
  if (v === 'copy') { frCopy(LOGIN_CMD, 'upCopied'); return; }
  if (v === 'install') {
    let r = null;
    try { r = await agmClient.machinePost('runtime/install', {}); } catch (e) { if (!agmUiDead(e)) toast(errorText(e?.code)); }
    await agmRtLoad(true);
    if (r?.result === 'busy') toast(errorText('install-busy'));   // агенти ще працюють: те саме речення, що в картці панелі
  } else if (v === 'recheck') await agmRtLoad(true);
}

/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`;
```

- [ ] **Step 4: Run them and watch them pass**

Run: `node --check app/app.js && node --test tests/agent-settings.test.mjs tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-views.test.mjs tests/i18n*.test.mjs`

Expected: no syntax error; all tests pass (the panel's runtime card still passes after the shared action map and `adapterWhy`).

- [ ] **Step: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
python3 -B "$MUT/mutate.py" settings-section-missing settings-nav-item-missing settings-nav-item-wrong-group settings-view-section-empty views-settings-no-install views-settings-recheck-while-installing views-settings-detail-unescaped views-rt-update-action-missing views-settings-state-from-prototype views-settings-adapter-error-raw views-settings-copy-missing views-settings-loading-blank views-settings-failed-no-retry views-section-parts-not-listed model-install-poll-no-cap model-install-poll-ignores-section model-install-poll-ignores-state views-adapter-why-not-shared
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line. A line `SURVIVED` means a missing test: add the test, never weaken the mutation. (The glue rows of this task, `app-settings-*`, run in Task 6 with the live suite.)

- [ ] **Step: Commit**

```bash
git add -- app/settings-model.js app/agent-views.js app/agent-chat-model.js app/connections-view.js app/app.js tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-settings.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): «Режим агента» section in the space group of Settings with install polling" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/settings-model.js app/agent-views.js app/agent-chat-model.js app/connections-view.js app/app.js tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-settings.test.mjs
```

## Task 3: Background ask toast, Dock badge and queue texts that came back (pure parts)

**Why.** `askToasts(asks, current, seen)` decides which questions deserve a toast: not the current task's (its card is in the panel; `current` is `null` when no panel shows a task, so then nothing is excluded), each ask once (an ask that disappears is forgotten), keyed by space/task/request because task ids repeat across spaces, tolerant of garbage. `askToastPlan` turns the fresh asks of one poll into ONE toast (the shell shows one toast at a time, so several fresh asks are aggregated, never dropped): a single ask names its task (the title, never a raw id; a title that is not known gives the neutral text), several asks give «Агенти чекають у N задачах»; the action «Відкрити» goes only to a task of the CURRENT space. The runner's `waiting` beat already lights the tab dot (F11), so only the toast and the badge are added. `badgeFor(view, asks)` is the ONE function behind the Dock badge (spec A8a): the number of waiting asks wins; with no ask the open task's beat decides as before (carry-over 7). `stashBack`/`takeBack` keep the queue texts that `update-stop` returns (`back: [{space, task, text}]`) in `localStorage` keyed like the controller (`space|task`), hand each task its own text once and never lose it to another space; `agm.prefill(text)` puts it into the composer before whatever is typed.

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

Run: `node --test tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/claude-status.test.mjs`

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
    if (!a || typeof a !== "object" || `${a.space}/${a.task}` === cur) continue;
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

Run: `node --test tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/agent-chat-model.test.mjs tests/claude-status.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
python3 -B "$MUT/mutate.py" model-ask-toast-includes-current model-ask-toast-repeats model-ask-toast-key-ignores-space model-ask-toast-garbage-crashes model-ask-toast-excludes-without-current model-toast-title-raw-id model-toast-many-not-aggregated model-toast-question-as-permission model-toast-go-other-space model-back-not-removed-after-take model-back-other-space-taken model-back-empty-kept model-back-not-joined mode-prefill-after-typed mode-prefill-no-repaint status-badge-asks-ignored status-badge-asks-lose-to-beat status-badge-asks-not-integer status-badge-number-not-applied
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line.

- [ ] **Step: Commit**

```bash
git add -- app/agent-chat-model.js app/agent-mode.js app/claude-status.js tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/claude-status.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): background ask toast plan, one Dock badge function and returned queue texts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent-mode.js app/claude-status.js tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/claude-status.test.mjs
```

## Task 4: Update blocked by agents (model, view, layout)

**Why (F14, round-2 1, 12, 13).** The updater reports only `busy` when the sensor (`_update_busy`) says agents work; it cannot say why. The dialog therefore asks the LIGHT read `GET /api/agent/runtime?busy=1` (A2: `{busy, tasks}`, no probe of node or `claude`, so the dialog never waits for a cold check) and maps `busy` to its own code `agents` (`effectiveBlocked`), a code of the DIALOG, deliberately not in `KNOWN_CODES`, which mirrors the server contract. For `agents` the dialog shows «Агенти працюють у N задачах» and replaces the dead «Оновити» by two actions on their own row that wraps: the safe «Оновити, коли закінчать» first (it is also the form's default submit), then «Зупинити й оновити» in the existing destructive style `cv-ask-danger`. `idleStep` is the poll step after either action: it reads what the SERVER says about the outcome (`idleUpdate` of A2) and the new process: a new `boot` means the new process is up (`reload`), `failed` carries the code of the refusal (`refused`), `manual-restart` (Windows, or `execv` failed in the same process) means «restart by hand» (`manual`), the deadline means `give-up`, otherwise `wait`. The apply itself is done by the SERVER; A2's pre-check means a refusal answers `409 {code}` WITHOUT stopping anything.

**Files:** Modify `app/update-model.js`, `app/update-view.js`, `app/styles.css`; Create `tests/agent-update-busy.test.mjs` (the app.js wiring tests are appended in Task 5).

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
import { AGENTS_CODE, IDLE_WAIT_MS, KNOWN_CODES, RESTART_DEADLINE_MS, agentTasks, agentsBusy, blockedHelp, effectiveBlocked, idleStep } from "../app/update-model.js";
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

test("легке читання `runtime?busy=1`: агенти працюють, лише коли `busy` > 0; задач — не менше однієї", () => {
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
  for (const lang of ["uk", "en"]) for (const k of ["upAgents_why", "upAgents_idle", "upAgents_stop", "upAgents_waiting", "upIdleLate", "agmAskPerm", "agmAskQuest", "agmAskAway", "agmAskMany", "agmAskGo"]) assert.ok(DICT[lang][k] !== undefined, `${lang}.${k}`);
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
  assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a", restart_failed: true }, { state: "restarting", code: null }), { step: "manual" }, "execv не вдався в тому ж процесі");
  for (const state of ["none", "applying", "restarting"]) assert.deepEqual(idleStep(ctx(1000), { ok: true, boot: "a" }, { state, code: null }), { step: "wait" }, state);
  assert.deepEqual(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "a" }, { state: "waiting" }), { step: "give-up" });
  assert.deepEqual(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "b" }, null), { step: "reload" }, "новий процес важливіший за дедлайн");
  assert.deepEqual(idleStep(ctx(RESTART_DEADLINE_MS + 1, RESTART_DEADLINE_MS), { ok: true, boot: "a" }, null), { step: "give-up" }, "у відкритому діалозі своя, коротка стеля");
  assert.deepEqual(idleStep(ctx(RESTART_DEADLINE_MS + 1), { ok: true, boot: "a" }, null), { step: "wait" }, "без `limit` — 30 хвилин");
});

test("сервер не бреше про «рестарт загублено»: відмова й ручний перезапуск мають окремі кроки, а `app.js` їх розрізняє", () => {
  assert.match(appJs, /out\.step === 'refused'/);
  assert.match(appJs, /out\.step === 'manual'/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-update-busy.test.mjs`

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
 * (`{busy, tasks}`: без проби node і `claude`) і підміняє код сам. Це код ДІАЛОГУ, не контракту сервера: у `KNOWN_CODES` його нема.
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
 * `o` — що вийшло з `GET /api/update`: `{ok:false}` (сервер лежить: рестарт саме йде) або `{ok:true, boot, restart_failed}`; `idle` — `idleUpdate` з `GET /api/agent/runtime` (стан застосування,
 * який веде СЕРВЕР: `none|waiting|applying|restarting|manual-restart|failed` + `code`) чи `null`. → `{step}`:
 * `reload` (новий процес), `refused` (+ `code`: застосування відмовило), `manual` (оновлення на диску, перезапуск вручну), `give-up` (стеля), `wait`.
 */
export function idleStep(ctx, o, idle) {
  const resp = o && o.ok === true ? o : null;
  if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return { step: "reload" };
  if (resp && resp.boot === ctx.prevBoot && resp.restart_failed === true) return { step: "manual" };
  const st = idle && typeof idle === "object" ? idle.state : null;
  if (st === "failed") return { step: "refused", code: typeof idle.code === "string" && idle.code ? idle.code : "error" };
  if (st === "manual-restart") return { step: "manual" };
  if (ctx.now - ctx.startedAt > (ctx.limit ?? IDLE_WAIT_MS)) return { step: "give-up" };
  return { step: "wait" };
}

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

- [ ] **Step 4: Run it and the existing update tests**

Run: `node --test tests/agent-update-busy.test.mjs tests/update-model.test.mjs tests/update-view.test.mjs tests/i18n*.test.mjs`

Expected: all tests pass (the server-contract guard `KNOWN_CODES` is unchanged).

- [ ] **Step: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
python3 -B "$MUT/mutate.py" update-agents-code-always update-agents-help-missing update-agents-busy-any-number update-agent-tasks-zero update-idle-never-reloads update-idle-refused-ignored update-idle-refused-no-code update-idle-manual-ignored update-idle-restart-failed-ignored update-idle-no-deadline update-idle-limit-ignored update-view-agent-buttons-missing update-view-stop-first update-view-stop-not-danger update-view-ok-stays-visible update-view-agents-with-restart-failed update-view-agents-count-lost update-css-row-not-wrapping
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line.

- [ ] **Step: Commit**

```bash
git add -- app/update-model.js app/update-view.js app/styles.css tests/agent-update-busy.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): the update dialog offers to wait for or stop working agents" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/update-model.js app/update-view.js app/styles.css tests/agent-update-busy.test.mjs
```

## Task 5: `app.js` glue for the ask toast, the Dock badge, the update dialog and the returned texts

**Why.** Everything here has a pure rule from Tasks 3–4; the glue is thin:
- `pollAgentAsks` runs on the island's 5 s interval, once at start-up and on `visibilitychange`, ALWAYS (also in a hidden window, and with one tab: a turn keeps running after its tab is closed, and an ask can sit in another space; `GET asks` creates the agent node lazily and cheaply, so there is no guard to hide behind). It stores the asks total for the single badge function `paintBadge` (the Dock badge is looked at exactly when the window is hidden, see the ⛔ comment at `paintClaude`'s polls), and ONLY the toast part is gated by visibility. Out-of-order answers are dropped by a sequence number; the poll stops for good on `ui-token` (the one «Оновити сторінку» toast is A3's `onStale`). It dedupes with `askToasts`, passes `current: null` on the «Задачі» screen and in «Огляд»/«Флоу» (no panel shows the task), takes the task title from the open tabs, the task list of the current space or the «Задачі» cards (never a raw id), and shows ONE DS toast (`showToast(dsToastHost(), …)` like `pollAgentShow`, 10 minutes) with «Відкрити» (`BAR_ACTIONS.tab`) only for a task of the current space.
- The update dialog asks the LIGHT `runtime?busy=1` when the answer is a bare `busy`, shows the two actions, and on a click runs `agentsUpdate`: a fresh boot id first (no request without it), then the route. `409` means the update cannot apply and NOTHING was stopped (A2's pre-check): the dialog stays open with the human text of the code. Otherwise one watcher (`idleLoop`) follows the SERVER's word (`idleUpdate`) and the boot id: in the open dialog every second (60 s), in the background every 3 s (30 minutes). Outcomes: a new process (the dialog may reload, the user is waiting; in the background there is NO automatic reload: the composer may hold text, so the same «Оновити сторінку» toast as A3), `refused` (the code's text), `manual` (restart by hand), the 30-minute give-up (its own wording: the update is still waiting; there is no way to cancel `update-when-idle`, a restart can come hours later). For `stop` the returned texts go to the store and, at once, into the composer of the live controller; they stay in the store only while a reload is coming (the dialog waits for a new process), and are dropped from it as soon as it is clear the page stays.
- `agmEnsure` applies the stored text of the task being opened right after `init`, by the controller's own key.

**Files:** Modify `app/app.js`, `tests/agent-update-busy.test.mjs`.

**Dedicated reviewer:** yes — the dialog stops processes and the update outcome is shown from here.

- [ ] **Step 1: Write the failing wiring tests** (appended to the Task 4 file; source-text checks pin the call shapes, the behaviour is proven by the live suite of Task 6)

**Append: `tests/agent-update-busy.test.mjs`.**

```js
test("проводка в app.js: діалог питає ЛЕГКЕ `runtime?busy=1`, дві дії йдуть маршрутами оновлення, свіжий boot — перед запитом, 409 не мовчить", () => {
  assert.match(appJs, /info\.blocked === 'busy'[^\n]*machineGet\('runtime\?busy=1'\)/);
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

test("проводка в app.js: фоновий наглядач не перезавантажує сторінку сам — лише тост «Оновити сторінку»", () => {
  const fn = /async function watchIdleUpdate[\s\S]*?\n}\n/.exec(appJs)[0];
  assert.match(fn, /agmStale\(\)/);
  assert.doesNotMatch(fn, /location\.reload/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-update-busy.test.mjs`

Expected: FAIL in the three `проводка в app.js` tests (none of the wiring exists yet).

- [ ] **Step 3: Implement** (in this order)

**Edit 31: `app/app.js`.** The imports (the line from Task 2 grows).

Find (exactly once):

```js
import { installPollStep } from './agent-chat-model.js';
```

Replace with:

```js
import { BACK_KEY, asksByTask, askToastPlan, askToasts, installPollStep, stashBack, takeBack } from './agent-chat-model.js';
```

**Edit 32: `app/app.js`.**

Find (exactly once):

```js
  RESTART_POLL_MS, UPDATE_POLL_MS, blockedHelp, bootBefore, codeOfBody, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
```

Replace with:

```js
  IDLE_WAIT_MS, RESTART_DEADLINE_MS, RESTART_POLL_MS, UPDATE_POLL_MS, agentTasks, agentsBusy, blockedHelp, bootBefore, codeOfBody, effectiveBlocked, idleStep, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
```

**Edit 33: `app/app.js`.** The holder of the asks poll (declared early: `paintClaude(true)` runs at start-up).

Find (exactly once):

```js
const agmRt = { data: null, failed: false, seq: 0, timer: 0, ticks: 0 };
```

Replace with:

```js
const agmRt = { data: null, failed: false, seq: 0, timer: 0, ticks: 0 };
/* Запити агентів, що чекають дизайнера (всі задачі всіх просторів): `agmAsksTotal` — число для бейджа Dock (його єдиний письменник — `paintBadge`), `agmAskSeen` — запити, про які вже був тост,
   `agmAsksSeq` — номер останнього опиту (відповідь, що спізнилась, відкидається). */
let agmAskSeen = new Set(), agmAsksSeq = 0, agmAsksTotal = 0;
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
   дешево. Лише тост — тільки коли вікно видиме. Текст запиту в тост не йде. «Відкрити» — лише для задачі цього ж простору. */
const ASK_TOAST_MS = 10 * 60 * 1000;
const AGM_NOTE_MS = 20000;
/** DS-тост із хрестиком: запит чи підсумок оновлення важливі, 4 с мало (як `pollAgentShow`, а не однорядковий `toast`). */
function agmNote(text, action = null, onAction = () => {}, ms = AGM_NOTE_MS) {
  showToast(dsToastHost(), { text, action, closeLabel: t('agShowClose'), ms, onAction });
}
/** Назва задачі запиту: вкладка, список задач цього простору, картки «Задач»; чужий простір чи невідома задача — порожньо (сирий id не показуємо). */
function agmAskTitle(a) {
  const mine = a.space === (spaceNow()?.id ?? '');
  const hit = tabs.find((x) => x.id === a.task && (x.space ?? '') === a.space)
    || (mine ? (curTaskList?.tasks || []).find((x) => x.id === a.task) || (homeData?.mine || []).find((x) => x.id === a.task) : null);
  return typeof hit?.title === 'string' ? hit.title.trim() : '';
}
async function pollAgentAsks() {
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
  const out = askToasts(asks, !homeOpen && agmAllowed() ? { space: sp, task: currentTaskId } : null, agmAskSeen);
  agmAskSeen = out.seen;
  const plan = askToastPlan(out.fresh, { here: sp, titleOf: agmAskTitle });
  if (plan) agmNote(t(plan.key, plan.arg), plan.go ? t('agmAskGo') : null, () => BAR_ACTIONS.tab(plan.go), ASK_TOAST_MS);
}
/* Нові командні на ІНШИХ вкладках (поправка 17)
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
```

Replace with:

```js
    /* Оновлення стоїть на голому `busy`: коли це агенти режиму «Тут», діалог пропонує «Оновити, коли закінчать» і «Зупинити й оновити» замість глухої відмови. Читання легке (`busy=1`: без проби node і
       `claude`), тож діалог не чекає холодної перевірки. */
    let light = null;
    if (info.blocked === 'busy') { try { light = await agmClient.machineGet('runtime?busy=1'); } catch (e) { agmUiDead(e); light = null; } }
    let agentsAct = '';
    await askForm(() => updateDialogHTML({
      current: info.current, latest: info.latest, blocked: effectiveBlocked(info.blocked, agentsBusy(light)), agentTasks: agentTasks(light), state: info.state, reason: info.reason,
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
        if (agentsAct) { const act = agentsAct; agentsAct = ''; return agentsUpdate(act, info, status); }
        status(t('upApplying'));
```

**Edit 43: `app/app.js`.** The update flow and its watcher.

Find (exactly once):

```js
/** Чекає, поки піднімається НОВИЙ процес сервера
```

Replace with:

```js
/**
 * «Зупинити й оновити» (`stop`) / «Оновити, коли агенти закінчать» (`idle`). Спершу СВІЖИЙ boot (без нього запит не йде). Сервер перевіряє, чи оновлення взагалі можливе, ДО того як щось зупиняти: відмова — `409 {code}`,
 * агенти не зачеплені, діалог лишається з текстом коду. Далі ЄДИНИЙ наглядач (`idleLoop`) слухає сервер (`idleUpdate`) і boot. `stop` ще й повертає тексти черги, що не пішли (`back`): вони йдуть у сховище й одразу в поле
 * живого контролера. Агенти ще працюють (`waiting`) → діалог закривається, наглядач живе в тлі, сторінку сам не перезавантажує. Ні → діалог чекає (1 с, до хвилини): новий процес — перезавантаження (там забере текст новий
 * контролер, тож у сховищі він лишається), відмова чи ручний перезапуск — текст у діалозі. Повертає текст помилки (діалог лишається) або `undefined`.
 */
async function agentsUpdate(kind, info, status) {
  const prevBoot = bootBefore(await fetchUpdate());
  if (!prevBoot) return t('upErrNoAnswer');
  let r;
  try { r = await agmClient.machinePost(kind === 'stop' ? 'update-stop' : 'update-when-idle', {}); } catch (e) {
    if (agmUiDead(e)) return undefined;                                  // тост «Оновити сторінку» вже показано
    const code = e?.status === 409 ? codeOfBody(e.body) : null;
    return code ? updateErrText(code, info.latest) : t('upErrNoAnswer');
  }
  if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(localStorage.getItem(BACK_KEY), r?.back)); } catch (e) { /* без сховища тексти лишились б лише в діалозі */ } }
  if (r?.waiting) { agmApplyBack(agm); watchIdleUpdate(prevBoot, info.latest); agmNote(t('upAgents_waiting')); return undefined; }
  agmApplyBack(agm, true);
  status(t('upApplying'));
  const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS);
  status('');
  if (out.step === 'reload') { status(t('upDone')); location.reload(); return undefined; }
  agmDropBack(agm);
  if (out.step === 'refused') { pollUpdate(); return updateErrText(out.code, info.latest); }
  return t(out.step === 'manual' ? 'upRestartManual' : 'upRestartLost');
}
/** Один крок наглядача: свіжий стан оновлення (boot) і, поки процес той самий, слово сервера про застосування (`idleUpdate`). */
async function idleProbe(ctx) {
  const u = await fetchUpdate();
  let idle = null;
  if (!(u && u.boot !== ctx.prevBoot) && !agmUiStale) {
    try { idle = (await agmClient.machineGet('runtime'))?.idleUpdate ?? null; } catch (e) { agmUiDead(e); }
  }
  return idleStep({ ...ctx, now: Date.now() }, u ? { ok: true, boot: u.boot, restart_failed: u.restart_failed } : { ok: false }, idle);
}
/** Опитує, доки не буде результату (новий процес, відмова, ручний перезапуск, стеля `limit`); кроки послідовні. */
async function idleLoop(prevBoot, everyMs, limit) {
  const startedAt = Date.now();
  for (;;) {
    await new Promise((res) => setTimeout(res, everyMs));
    const out = await idleProbe({ prevBoot, startedAt, limit });
    if (out.step !== 'wait') return out;
  }
}
let idleWatching = false;
/** Наглядач після «Оновити, коли агенти закінчать» (діалог закрито): кожні 3 с, до 30 хв (`IDLE_WAIT_MS`), один на сторінку. Сторінку сам НЕ перезавантажує (у полі може бути текст): новий процес — той самий тост «Оновити сторінку», що й у
 *  застарілого токена. Відмову й ручний перезапуск каже текстом; стеля — окремим текстом (оновлення ще чекає, скасувати `update-when-idle` не можна: перезапуск може прийти й за години). */
async function watchIdleUpdate(prevBoot, latest) {
  if (idleWatching) return;
  idleWatching = true;
  try {
    const out = await idleLoop(prevBoot, 3000, IDLE_WAIT_MS);
    if (out.step === 'reload') agmStale();
    else if (out.step === 'refused') agmNote(updateErrText(out.code, latest));
    else if (out.step === 'manual') agmNote(t('upRestartManual'));
    else agmNote(t('upIdleLate'));
  } finally { idleWatching = false; }
}

/** Чекає, поки піднімається НОВИЙ процес сервера
```

- [ ] **Step 4: Syntax check and the whole unit suite**

Run: `node --check app/app.js && node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: no syntax error; `# fail 0`.

- [ ] **Step: Commit**

```bash
git add -- app/app.js tests/agent-update-busy.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): shell glue for the ask toast, the Dock badge, the update dialog and returned texts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/agent-update-busy.test.mjs
```

The glue rows of the mutation table (`app-*`) run after the live suite exists: Task 6.

## Task 6: The full live suite (spec A9, F17)

**Why.** Each test boots its own isolated machine with the fake agent and drives the real shell. Two scenarios are used: the existing `quiet` (the turn waits for `session/cancel`) and the new `hold_12s` (the turn ends by itself after 12 s: time for the «agent» to close a pin through the real MCP server, with a margin for a loaded machine; the fake agent has no «wait for a file» op and none is added).
1. A batch of two pins → send → results per pin: the pin the agent closed through MCP is `resolved` in the task's comments, the other comes back with «Повторити».
2. Stop beside send; «Зупинено»; «Працює…» gone.
3. Crash: card, «Перезапустити», card gone.
4. Runtime not installed (`DEAI_AGENT_RUNTIME_FAKE`, no probe): «Тут» is selectable and shows the runtime card; a send is refused by the server and no adapter starts (a fake adapter IS configured, so this is not vacuous); the Settings section stands in the space group.
5. Three tasks run, the 4th waits («Чекає вільного місця») and starts by itself after one is cancelled.
6. A real question in a task whose tab is not open (one tab only): one toast with the task title and «Відкрити»; no repeat; the next ask toasts again; the Dock badge counts the ask.
7. Stubbed asks: two fresh asks in one poll give ONE aggregated toast; a late older answer never overwrites the badge; a dismissed toast does not return; asks gone return the badge to the open task's beat (one writer).
8. A hidden window still counts the badge but shows no toast; when visible again a toast comes; an ask in another space has the neutral text and no action; an ask in the OPEN task gives no toast, but gives one when the home screen is open.
9. A stale token stops the poller (one toast, no more requests).
10. An external agent's beat (real MCP `heartbeat`) → the warning at the send button.
11. «Зовні» mid-turn keeps the turn alive; «Тут» shows it working.
12. Deleting a task with a running turn: the answer is `ok`, no fake agent child remains.
13. The update dialog with working agents (the answers of `GET /api/update`, of the full `GET runtime` and of the update POSTs stubbed AFTER the shell loaded; a request interceptor present during navigation would strip the token): count of tasks, the two actions in the right order and style; «Оновити, коли закінчать» closes the dialog with a toast, does not stop the turn, and when the server reports the refusal the watcher shows its text and stops.
14. The same, the new process appears: no automatic reload, the «Оновити сторінку» toast, the click reloads.
15. «Зупинити й оновити» refused by the server (a `409` before anything stopped: the text of the code in the dialog, nothing stashed, the composer empty; then a later refusal of the apply: the queue text back in the composer, gone from the store).
16. «Зупинити й оновити» with a new process: the text is in the composer at once, survives the reload in the store and lands in the composer of its task after it.
17. Guards: no fresh boot → no request, the «Сервер не відповів» text; the REAL routes refuse (`409`, nothing stopped, the turn runs) and the real `update-apply` never answers `202`.
18. Settings: read on entry (also when the section is remembered) and on click (at once, while the older slow read is still on its way), an older slow answer never overwrites a newer one, `installing` shows no buttons and the row updates by itself to `ready`, the row is not repainted while nothing changed.
19. Batch pins marked `inBatch` for an external agent (MCP `comments`) and not counted as waiting in the state lines; taking a pin out of the batch flips both.
20. Settings: a read that fails with no snapshot gives «Стан невідомий» and «Повторити»; installing while agents work shows the sentence, not a code.
21. The update watcher: a manual restart has its own text; a second «Оновити, коли закінчать» does not multiply the polls.

**Files:** Create `tests/fixtures/acp/scenarios/hold_12s.ndjson`, `tests/live/agent-flows.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the scenario and the tests**

Create `tests/fixtures/acp/scenarios/hold_12s.ndjson`:

```json
# хід триває 12 с і закінчується сам: за цей час тест (агент) закриває пін через MCP; запас на навантажену машину
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"sleep": 12},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Done."}, "messageId": "msg_01"}}}},
  {"reply": {"stopReason": "end_turn"}}
]}
```

Create `tests/live/agent-flows.test.mjs`:

```js
/**
 * Режим агента «Тут» (A4): наскрізні сценарії спеки A9 проти ПІДРОБНОГО ACP-агента: жодного справжнього `claude`, адаптера чи мережі. Кожен тест піднімає свою ізольовану машину (`boot` з `_agent-kit.mjs`:
 * тимчасові `HOME` і `DEAI_HOME`, порти 42000+; ні 8765, ні 4317, ні справжній `~/.deai`). Стан середовища «не встановлено» дає шов `DEAI_AGENT_RUNTIME_FAKE` (без проби `claude`).
 *   1 пачка → відправка → результати → пін закрито на макеті (агент закриває його через MCP, поки хід іде)      11 «Зовні» під час ходу: хід живий, «Тут» повертає працюючий чат
 *   2 «Зупинити»: хід скасовано, у чаті «Зупинено»                                                              12 видалення задачі з ходом, що йде: нащадків підробного агента не лишається
 *   3 збій адаптера: картка «Перезапустити», після неї чат живий                                                13 оновлення стоїть на агентах: число задач, дві дії, «Оновити, коли закінчать», відмова з текстом
 *   4 середовище не встановлено: «Тут» обирається, картка замість чату, відправка відмовлена, адаптер не стартує   14 те саме, новий процес: без самоперезавантаження, тост «Оновити сторінку»
 *   5 черга: три задачі працюють, четвертий хід чекає й стартує сам                                              15 «Зупинити й оновити» відмовлено: текст коду в діалозі, текст черги в полі й зник зі сховища
 *   6 справжній запит у задачі без вкладки: тост з назвою й «Відкрити», без повтору, бейдж                       16 «Зупинити й оновити», новий процес: текст у полі одразу й після перезавантаження
 *   7 запити (підміна): один тост на кілька, спізніла відповідь бейдж не скидає, закритий тост не вертається     17 охоронці: без boot запиту нема; справжні маршрути відмовляють і нічого не зупиняють
 *   8 приховане вікно: бейдж є, тоста нема; чужий простір — без дії                                              18 налаштування: читання при вході й кліку, порядок відповідей, опит встановлення, без зайвих перемальовок
 *   9 застарілий токен зупиняє опит запитів                                                                      19 піни пачки: `inBatch` для зовнішнього агента, три рядки стану їх не лічать
 *  10 агент у вікні дизайнера (удар MCP) → попередження біля кнопки відправки
 *  20 налаштування: читання не вдалось без знімка («Повторити»); поставити, поки працюють агенти — речення
 *  21 наглядач оновлення: ручний перезапуск має свій текст; повторне «Оновити, коли закінчать» не множить опити
 * Оновлення в тестах 13–16 і 21 ніколи не застосовується: сервер ізольований, а `apply` без шва `DEAI_UPDATE_TEST_APPLY` відмовляє; відповіді `GET /api/update`, повного `GET runtime` і POST-маршрутів оновлення підміняє `page.route`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { DICT } from "../../app/i18n.js";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, P, ROOT, addPin, batchOf, boot as bootKit, field, goTask, openInside, openInsideRaw, persisted, send } from "./_agent-kit.mjs";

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
const INSTALL_PORT_BASE = 43100;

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
const kids = (server) => spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n")
  .filter((l) => l.includes("fake_agent.py") && l.trim().split(/\s+/)[1] === String(server.child.pid));
const typeAndSend = async (page, text) => { await field(page).fill(text); await send(page).click(); };
const working = (page) => page.locator(`${P} .agc-work`);
const toastText = (page) => page.locator(".ds-toast .ds-toast__text");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Бейдж Dock перехоплюється на сторінці: усе, що виклали в `navigator.setAppBadge`/`clearAppBadge`, лягає в `window.__badge` (`"dot"` — без аргументу). */
const spyBadge = (page) => page.evaluate(() => {
  window.__badge = [];
  navigator.setAppBadge = (n) => { window.__badge.push(n === undefined ? "dot" : n); return Promise.resolve(); };
  navigator.clearAppBadge = () => { window.__badge.push("clear"); return Promise.resolve(); };
});
const badgeNow = (page) => page.evaluate(() => window.__badge.at(-1));
/** Опит запитів «зараз»: те саме, що робить повернення до вікна (`visibilitychange`). */
const poll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const askStub = (space, task, request, type = "permission") => ({ space, task, chat: `c-${task}`, request, type, title: "" });

test("1: пачка з двох пінів → відправка → результати по пінах → закритий агентом пін закритий на макеті, незакритий вертається з «Повторити»", async (t) => {
  const { server, page } = await boot(t, RESULTS_PORT_BASE, "hold_12s");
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
  const { page } = await boot(t, STOP_PORT_BASE, "quiet");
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

test("3: адаптер упав посеред ходу — картка «Агент зупинився» з «Перезапустити»; після перезапуску картки нема", async (t) => {
  const { page } = await boot(t, CRASH_PORT_BASE, "crash");
  await openInside(page);
  await typeAndSend(page, "почни");
  const card = page.locator(`${P} .agc-card--crash`);
  await card.waitFor({ timeout: 25000 });
  await card.locator('[data-agm-act="restart"]').click();
  await card.waitFor({ state: "detached", timeout: 25000 });
  assert.deepEqual(page.__errors, []);
});

test("4: середовище не встановлено — «Тут» обирається й показує картку замість чату; відправку відмовлено, адаптер не стартує; у налаштуваннях розділ стоїть у групі простору", async (t) => {
  const { server, page } = await boot(t, MISSING_PORT_BASE, "turn_text", ["t1"], { DEAI_AGENT_RUNTIME_FAKE: "not-installed" });
  await openInsideRaw(page);
  assert.equal(await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).isDisabled(), false, "«Тут» вибирається в будь-якому стані середовища");
  await page.waitForSelector(`${P} .agc-rt[data-state="not-installed"]`, { timeout: 20000 });
  assert.equal(await page.locator(`${P} [data-agm="composer"] .ds-reply__ta`).count(), 0, "замість чату й поля — картка");
  const sent = await apiRaw(page, "t1", "POST", "send", { text: "x" });
  assert.notEqual(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.ok, false);
  await sleep(1500);
  assert.equal(kids(server).length, 0, "адаптер не стартував, хоча підробний адаптер у цьому сервері налаштовано");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  const row = page.locator(".set-main .set-row[data-state]");
  await row.waitFor({ timeout: 15000 });
  assert.equal(await row.getAttribute("data-state"), "not-installed");
  assert.deepEqual(await row.locator("[data-th='rt']").evaluateAll((els) => els.map((e) => e.dataset.v)), ["install", "recheck"]);
  const order = await page.evaluate(() => {
    const nav = [...document.querySelectorAll(".set-nav > *")].map((e) => (e.tagName === "H6" ? `h:${e.textContent.trim()}` : e.dataset.v));
    return nav;
  });
  assert.ok(order.indexOf("agents") + 1 === order.indexOf("agent") && order.indexOf("agent") < order.findIndex((x) => String(x).startsWith("h:Застосунок")), `розділ у групі простору після AGENTS.md: ${order.join()}`);
  await row.locator('[data-th="rt"][data-v="recheck"]').click();
  await page.waitForTimeout(800);
  assert.equal(await row.getAttribute("data-state"), "not-installed");
  assert.deepEqual(page.__errors, []);
});

test("5: три задачі працюють, четвертий хід чекає вільного місця («Чекає вільного місця») і стартує сам, щойно одна закінчилась", async (t) => {
  const { page } = await boot(t, SLOTS_PORT_BASE, "quiet", ["t1", "t2", "t3", "t4"]);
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

test("6: справжній запит у задачі без вкладки — один тост з назвою задачі й «Відкрити»; повтору нема; відповідь дає наступний запит і новий тост; Dock-бейдж рахує запит", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "permission", ["t1", "t2"]);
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
  const ans = await api(page, "t2", "POST", "permission", { chat: asks[0].chat, request: asks[0].request, option: "allow_once" });
  assert.equal(ans.ok, true, JSON.stringify(ans));
  const until = Date.now() + 30000;                                                                // сценарій шле наступний запит: новий ключ — новий тост
  while (!(await page.locator(".ds-toast").count()) && Date.now() < until) { await poll(page); await page.waitForTimeout(1200); }
  assert.equal(await toastText(page).textContent(), UK.agmAskPerm("Задача t2"));
  await page.locator('.ds-toast [data-ds-toast="action"]').click();
  await page.waitForFunction(() => document.querySelector("#tabs [data-act='tab'][data-val='t2'][aria-selected='true'], #tabs [data-act='tab'][data-val='t2'].on, #tabs [data-act='tab'][data-val='t2'][aria-current]") !== null, null, { timeout: 20000 });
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

test("8: приховане вікно рахує бейдж, але не показує тост; коли вікно знову видиме — тост; запит у чужому просторі — нейтральний текст без дії", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1"]);
  await spyBadge(page);
  let asksNow = [askStub("other-space", "t9", "r9")];
  await page.route(/\/api\/agent\/asks$/, (route) => route.fulfill({ json: { ok: true, asks: asksNow } }));
  await page.evaluate(() => Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }));
  await page.waitForFunction(() => window.__badge.at(-1) === 1, null, { timeout: 15000 });         // опит йде й у прихованому вікні (інтервал 5 с)
  assert.equal(await page.locator(".ds-toast").count(), 0, "у прихованому вікні тосту нема");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 15000 });
  assert.equal(await toastText(page).textContent(), UK.agmAskAway, "назви задачі з чужого простору нема — нейтральний текст, не id");
  assert.equal(await page.locator('.ds-toast [data-ds-toast="action"]').count(), 0, "у чужий простір «Відкрити» не веде");
  await page.locator('.ds-toast [data-ds-toast="close"]').click();
  await page.locator(".ds-toast").waitFor({ state: "detached" });
  asksNow = [askStub("studio", "t1", "r1")];                                                       // запит у ВІДКРИТІЙ задачі: її картка в панелі, тост зайвий
  await poll(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(".ds-toast").count(), 0, "запит відкритої задачі тосту не дає");
  await page.click('[data-act="home"]');                                                           // екран «Домівка»: панелі нема, запит тієї ж задачі — свіжий
  await poll(page);
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("9: застарілий токен зупиняє опит запитів: один тост «Оновити сторінку», запитів більше нема", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "turn_text", ["t1"]);
  let n = 0;
  await page.route(/\/api\/agent\/asks$/, (route) => { n += 1; return route.fulfill({ status: 403, json: { ok: false, error: "ui-token" } }); });
  await poll(page);
  await page.waitForFunction(() => document.querySelector(".ds-toast"), null, { timeout: 15000 });
  assert.equal(await toastText(page).textContent(), UK.agmErrToken);
  const after = n;
  assert.ok(after >= 1 && after <= 2, `запитів до зупинки: ${after}`);
  await page.waitForTimeout(11000);                                                                // два періоди опиту
  assert.equal(n, after, "після застарілого токена опит мовчить");
  assert.equal(await page.locator(".ds-toast").count(), 1, "тост один");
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
  const { page } = await boot(t, MIDWAY_PORT_BASE, "quiet");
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

test("12: видалення задачі з ходом, що йде — хід зупинено, нащадків підробного агента не лишилось, відповідь успішна", async (t) => {
  const { server, page } = await boot(t, DELETE_PORT_BASE, "quiet", ["t1", "t2"]);
  await openInside(page);
  await typeAndSend(page, "працюй");
  await working(page).waitFor({ timeout: 20000 });
  assert.equal(kids(server).length, 1, "адаптер працює");
  const del = await page.evaluate(async () => (await fetch("/api/task-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "t1" }) })).json());
  assert.equal(del.ok, true, JSON.stringify(del));
  const until = Date.now() + 15000;
  while (kids(server).length && Date.now() < until) await sleep(250);
  assert.equal(kids(server).length, 0, "після видалення задачі її агента нема");
});

/** Підміна відповідей оновлення. Об'єкт `u` міняється посеред тесту: `boot` (інший = новий процес), `noBoot`, `idle` (слово сервера про застосування), `post` (відповідь маршрутів оновлення). */
const updState = (o = {}) => ({ boot: "stub-boot", noBoot: false, idle: { state: "waiting", code: null }, post: { ok: true, waiting: true, back: [] }, ...o });
async function stubUpdate(page, u) {
  await page.route("**/api/update", (route) => (route.request().method() === "GET"
    ? route.fulfill({ json: { ok: true, current: "0.43.1", latest: "99.0.0", available: true, state: "ok", reason: "", checked_at: 1760000000, blocked: "busy", ...(u.noBoot ? {} : { boot: u.boot }), restart_failed: false } })
    : route.continue()));
  await page.route(/\/api\/agent\/runtime$/, (route) => route.fulfill({ json: { ok: true, state: "ready", ready: true, adapter: { state: "ready", version: "test", error: null }, busy: 1, idleUpdate: u.idle } }));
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
const runtimeGets = (page) => { const c = { n: 0 }; page.on("request", (r) => { if (r.method() === "GET" && /\/api\/agent\/runtime$/.test(r.url())) c.n += 1; }); return c; };
const refusedText = (code) => `${UK[`upCode_${code}`]} ${code === "dirty" ? "git stash" : ""}`.trim();

test("13: оновлення стоїть на агентах — число задач, безпечна дія першою, «Оновити, коли закінчать» закриває діалог, хід не зупинено, відмова сервера показується текстом і наглядач зупиняється", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "quiet");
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
  const [fb, sb] = [await form.boundingBox(), await form.locator('[data-up-act="stop"]').boundingBox()];
  assert.ok(sb.x >= fb.x && sb.x + sb.width <= fb.x + fb.width + 1, "кнопки не вилазять за картку");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/update-/.test(r.url())) posts.push(new URL(r.url()).pathname); });
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  assert.deepEqual(posts, ["/api/agent/update-when-idle"]);
  assert.equal(await toastText(page).textContent(), UK.upAgents_waiting);
  assert.ok((await api(page, "t1", "GET", "batch")).turns.some((x) => x.state === "running"), "хід досі йде");
  const gets = runtimeGets(page);
  u.idle = { state: "failed", code: "dirty" };                                                     // сервер не зміг застосувати: наглядач каже це текстом
  await page.waitForFunction((txt) => document.querySelector(".ds-toast__text")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  const seen = gets.n;
  await page.waitForTimeout(7000);
  assert.ok(gets.n - seen <= 1, "після результату наглядач зупиняється");
  assert.deepEqual(page.__errors, []);
});

test("14: те саме, але з'явився новий процес — сторінка САМА не перезавантажується, є тост «Оновити сторінку», клік перезавантажує", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "quiet");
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
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "quiet");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ status: 409, post: { ok: false, code: "dirty" }, idle: { state: "failed", code: "dirty" } });
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="stop"]').click();                                              // відмова ДО зупинки (409): текст коду в діалозі, нічого не повернулось і не лежить
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null);
  assert.equal(await field(page).inputValue(), "");
  u.status = 200; u.post = { ok: true, waiting: false, back: [{ space: "studio", task: "t1", text: "другий у черзі" }] };   // тепер сервер зупинив чергу, а застосування потім відмовило
  const posted = page.waitForRequest((r) => r.method() === "POST" && /\/api\/agent\/update-stop$/.test(r.url()));
  await form.locator('[data-up-act="stop"]').click();
  await posted;
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 15000 });
  assert.match(await field(page).inputValue(), /другий у черзі/, "текст черги повернувся в поле живої задачі, не чекаючи перезавантаження");
  await page.waitForFunction((txt) => document.querySelector("[data-form-error]")?.textContent === txt, refusedText("dirty"), { timeout: 15000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "сторінка лишилась — зі сховища текст зник");
  assert.equal(await form.isVisible(), true, "діалог лишився відкритим");
  assert.deepEqual(page.__errors, []);
});

test("16: «Зупинити й оновити», новий процес — текст у полі одразу, у сховищі до перезавантаження й у полі своєї задачі після нього", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "quiet");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  const u = updState({ post: { ok: true, waiting: false, back: [{ space: "studio", task: "t1", text: "другий у черзі" }] }, idle: { state: "restarting", code: null } });
  const form = await openUpdate(page, u);
  await form.locator('[data-up-act="stop"]').click();
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 10000 });
  assert.match(await page.evaluate(() => localStorage.getItem("deai.agentBack") ?? ""), /другий у черзі/, "поки перезавантаження попереду, текст лежить і в сховищі");
  await Promise.all([page.waitForEvent("load", { timeout: 20000 }), (async () => { await sleep(1500); u.boot = "new-boot"; })()]);   // наглядач бачить новий процес і перезавантажує діалогове очікування
  await waitBarReady(page, 15000);
  await page.locator(COUNTER).click();
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 20000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "новий контролер забрав текст");
  assert.deepEqual(page.__errors, []);
});

test("17: охоронці — без свіжого boot запиту нема; справжні маршрути відмовляють (409), нічого не зупиняють, а `update-apply` не відповідає 202", async (t) => {
  const { page } = await boot(t, UPDSTOP_PORT_BASE, "quiet");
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

test("18: «Режим агента» в налаштуваннях — читається при вході й кліку; спізніла відповідь не затирає свіжу; поки ставиться, кнопок нема й рядок сам доходить до «готово» без зайвих перемальовок; при повторному вході перечитується", async (t) => {
  const { page } = await boot(t, INSTALL_PORT_BASE, "turn_text");
  let phase = "ready", slowFirst = true, calls = 0;
  const snap = (state) => ({ ok: true, busy: 0, state, ready: state === "ready", adapter: { state: state === "installing" ? "installing" : state === "not-installed" ? "not-installed" : "ready", version: "9.9.9", error: null } });
  await page.route(/\/api\/agent\/runtime(\?|$)/, async (route) => {                              // `runtime/install` не збігається: після `runtime` стоїть `/`
    calls += 1;
    if (slowFirst && route.request().url().includes("fresh=1")) {                                  // вхід у налаштування: повільна СТАРА відповідь «installing»
      slowFirst = false;
      await sleep(2500);
      return route.fulfill({ json: snap("installing") });
    }
    return route.fulfill({ json: snap(phase) });
  });
  await page.click('[data-act="settings"]');                                                       // читання №1 (при вході): затримане
  await page.click('.set-nav [data-v="agent"]');                                                   // читання №2 (клік): одразу «готово»
  const row = page.locator(".set-main .set-row[data-state]");
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "ready", null, { timeout: 1500 });   // читання №2 (клік) — одразу; повільне №1 ще в дорозі
  await page.waitForTimeout(3300);                                                                 // повільна старша відповідь уже прийшла
  assert.equal(await row.getAttribute("data-state"), "ready", "спізніла відповідь не затирає свіжу");
  phase = "installing";
  await row.locator('[data-th="rt"][data-v="recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "installing", null, { timeout: 10000 });
  assert.equal(await row.locator("[data-th='rt']").count(), 0, "поки ставиться, кнопок нема");
  await row.evaluate((e) => { e.dataset.mark = "1"; });
  const at = calls;
  await page.waitForTimeout(4600);                                                                 // два опити по 2 с
  assert.ok(calls >= at + 2, `опит іде сам: ${calls - at}`);
  assert.equal(await row.getAttribute("data-mark"), "1", "стан не змінився — рядок не перемальовується");
  phase = "ready";
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "ready", null, { timeout: 10000 });
  assert.match(await row.textContent(), /9\.9\.9/);
  await page.click('[data-act="settings"]');                                                       // вийти з налаштувань
  await page.waitForSelector(".set-nav", { state: "hidden" });
  phase = "not-installed";
  await page.click('[data-act="settings"]');                                                       // знову: розділ памʼятається, кліку по ньому нема — перечитується сам при вході
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "not-installed", null, { timeout: 10000 });
  assert.deepEqual(page.__errors, []);
});

test("19: піни пачки позначені `inBatch` для зовнішнього агента й не лічаться «очікує агента» в трьох рядках стану; вийняті з пачки — повертаються", async (t) => {
  const { server, page } = await boot(t, RESULTS_PORT_BASE, "quiet");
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

test("20: «Режим агента»: читання не вдалось без знімка — «Стан невідомий» і «Повторити»; поставити, поки працюють агенти, — речення, а не код", async (t) => {
  const { page } = await boot(t, INSTALL_PORT_BASE, "quiet");
  let fail = true, state = "ready";
  await page.route(/\/api\/agent\/runtime(\?|$)/, (route) => (fail ? route.abort()
    : route.fulfill({ json: { ok: true, busy: 0, state, ready: state === "ready", adapter: { state, version: "9.9.9", error: null } } })));
  await page.route(/\/api\/agent\/runtime\/install$/, (route) => route.fulfill({ json: { ok: true, result: "busy" } }));
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "failed", null, { timeout: 15000 });
  assert.equal(await page.locator('.set-main .set-row [data-th="rt"][data-v="recheck"]').count(), 1, "«Повторити» є");
  assert.equal((await page.locator(".set-main .set-row .set-row-s").textContent()).trim(), UK.agmRtUnknown);
  fail = false; state = "not-installed";
  await page.locator('.set-main .set-row [data-th="rt"][data-v="recheck"]').click();
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "not-installed", null, { timeout: 15000 });
  await page.locator('.set-main .set-row [data-th="rt"][data-v="install"]').click();
  await page.waitForFunction((txt) => document.getElementById("cv-toast")?.textContent?.includes(txt), UK.agmRtErrBusy, { timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("21: наглядач оновлення — ручний перезапуск має свій текст; повторне «Оновити, коли закінчать» не множить опити", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "quiet");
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
  const gets = runtimeGets(page);
  await page.waitForTimeout(7000);
  assert.ok(gets.n <= 3, `один наглядач опитує раз на 3 с: ${gets.n} за 7 с`);
  u.idle = { state: "manual-restart", code: null };
  await page.waitForFunction((txt) => [...document.querySelectorAll(".ds-toast__text")].some((e) => e.textContent === txt), UK.upRestartManual, { timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
```

- [ ] **Step 2: Run the suite** (one heavy process at a time; about ten minutes)

Run: `node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/agent-flows.test.mjs 2>&1 | grep -E "^(not )?ok|^# (pass|fail)"`

Expected: 22 lines `ok` (tests 1–21 and the isolation guard, registered LAST so it compares after every test has run), `# fail 0`. Run it three times: a flaky test is a defect.

- [ ] **Step 3: Port guard and the live mutations**

Run: `node --test tests/live-ports.test.mjs`

Expected: both tests pass.

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
python3 -B "$MUT/mutate.py" app-settings-not-loaded-on-open app-settings-click-not-loaded app-settings-install-not-polled app-settings-no-seq-guard app-settings-repaint-always app-settings-failed-no-state app-settings-install-busy-silent app-ask-poll-not-scheduled app-ask-poll-single-tab-guard app-ask-poll-hidden-skipped app-ask-toast-while-hidden app-ask-no-seq-guard app-ask-poll-ignores-stale app-ask-toast-go-other-space app-ask-title-raw-id app-ask-current-excluded-on-home app-badge-two-writers app-update-light-read-missing app-update-no-boot-guard app-update-conflict-silent app-update-stop-text-not-stashed app-update-route-swapped app-update-back-not-applied app-update-back-live-missing app-update-back-never-dropped app-update-back-not-kept-for-reload app-update-watch-auto-reload app-update-watch-refused-ignored app-update-watch-manual-ignored app-update-watch-single-flight app-update-dialog-reloads-without-wait
```

Expected: every line says `killed`, none `SURVIVED`, `BAD-ANCHOR` or `TIMEOUT`, no `ORPHAN` line.

- [ ] **Step: Commit**

```bash
git add -- tests/fixtures/acp/scenarios/hold_12s.ndjson tests/live/agent-flows.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): end-to-end live suite for agent mode (spec A9)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/acp/scenarios/hold_12s.ndjson tests/live/agent-flows.test.mjs
```

## Task 7: Stage A release prep

**Scope, said plainly.** Stages A and B ship together as one minor release (≈0.44.0, spec A10): the owner's value is the island send flow. So this task does NOT bump the version, does NOT add a `0.44.0` entry to `app/whats-new.json`, does NOT touch the README status line or roadmap and makes NO release commit: those belong to the LAST task of the stage B plan, which merges the `[Unreleased]` bullets written here with its own. This task prepares stage A for that: the CHANGELOG bullets of stage A under `## [Unreleased]` (the release script `release.py` of the stage B plan refuses to run twice, so the bullets must already be where it expects them), a guard that keeps `app/whats-new.json` in ascending order (the next release appends at the END, and the old guard `Object.keys(DATA).at(-1) === "0.44.0"` would have gone red as soon as 0.45.0 was appended), the hand checklist against the real adapter and the gates of everything stage A added. The licence line of the adapter in the README is the controller's step (step 3 below).

**Files:** Modify `CHANGELOG.md`, `tests/whats-new-data.test.mjs`.

**Dedicated reviewer:** yes — release content and the hand checklist.

- [ ] **Step 1: The ordering guard first**

**Edit 44: `tests/whats-new-data.test.mjs`.**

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

Run: `node --test tests/whats-new-data.test.mjs` — Expected: PASS (the data is ascending today; the guard exists so that a record added at the wrong end turns it red: mutation `whats-new-out-of-order`).

- [ ] **Step 2: CHANGELOG bullets of stage A**

**Edit 45: `CHANGELOG.md`.** A new `## [Unreleased]` section on top (the updater's release notes skip it: a section without a version and a date is not a release).

Find (exactly once):

```md
## [0.43.1] — 07.12.2026
```

Replace with:

```md
## [Unreleased]

Agent mode, the «Тут» way (stage A): the «Агент» panel can run Claude Code itself. Leave agent pins on the mockup, press send, and watch the agent work on them,
answer its questions and see, pin by pin, what came back. Deai installs the adapter on your click and never touches your Claude login.

### Додано
- **The «Тут» way in the «Агент» panel.** Two tabs in the panel head switch between «Тут» (the agent runs inside the canvas) and «Зовні» (today's panel,
  unchanged). A status line «Чат · Відкриті · В роботі · Готові» sits under the head; «Відкриті», «В роботі» and «Готові» are today's cards, filtered by state.
  «Тут» can be chosen in every state of the environment: when it is not ready, a card with the one fitting action stands where the chat would be.
- **A batch of pins.** An agent pin left in «Тут» joins the batch as a numbered chip with ×; × keeps the pin an open comment. The send button shows the batch
  count inside it; while a turn runs, Stop sits beside it and send queues the next batch («Наступна пачка · N»). A pin edited after it was sent is marked.
  Pins of the batch no longer count as «waiting for the agent» in the three state lines of the agent, and the MCP `comments` tool lists them with `inBatch`.
- **A chat with the agent.** «Працює…» with the current activity in words, «Деталі» for tool calls and thoughts, permission and question cards inline, an
  error card for auth, limit, billing and process failures, «Перезапустити» after a crash and «Зупинити» / «Чекати далі» when the agent goes silent.
  At the end of a turn every pin shows its result — closed, a question for you, back in the batch with «Повторити», or deleted.
- **Composer.** The DS reply field with the batch chips, the mode menu (Питати / Правки / План / Авто) and the model menu with the thinking level and fast
  mode as sections. The agent never runs with permissions skipped.
- **Parallel work.** Up to three agents work at once on different tasks; a fourth turn waits for a free slot and starts by itself. A second send on a running
  task is queued behind it and names the chat it waits for. When an agent of yours works in the same task from your own window, the send button warns you.
- **Settings → «Режим агента».** A section in the space group of Settings, next to AGENTS.md. Its first rows show the state of the environment (node, adapter,
  `claude`, login) with the one action that fits: install, update, retry or copy the login command. The adapter is installed from the public npm registry only when you click.
- **A background question is announced once.** When an agent in another task waits for you, one toast names the task and offers «Відкрити» (several waiting
  agents are announced by one toast with their number), and the Dock badge shows how many agents are waiting for you.

### Змінено
- **The update waits for the agents.** While agents work, the update dialog says in how many tasks and offers «Оновити, коли закінчать» (the update starts by itself when no
  turn and no queue is left) and «Зупинити й оновити» (turns are stopped; a text that had not been sent goes back into the field of its task). An update that cannot be
  applied is refused before anything is stopped, and the dialog shows why. When the update starts after the dialog was closed, a toast offers «Оновити сторінку» once the new
  process is up; the page never reloads itself over what you were typing.
- **A new guard on `/api/agent/*` and on the shell page.** Every agent route needs the UI token of the running canvas (`X-Deai-UI`, or a query token for the event stream);
  the token reaches only a browser navigation to `/app/`, never a script, a frame or `curl`. After a restart the page shows a toast «Оновити сторінку» once.

## [0.43.1] — 07.12.2026
```

- [ ] **Step 3: The licence line (controller input)**

The controller supplies the licence sentence for the Agent Client Protocol adapter (it is installed from npm on the designer's click and is not redistributed by Deai) and adds it VERBATIM as the last bullet of the `## License` section of `README.md` as part of the release of stages A and B. This task does not invent the wording and does not touch the README. The gate for that line belongs to the release commit and reads (it must print `1` once the controller's line is in):

```bash
grep -c "claude-agent-acp" README.md
```

- [ ] **Step 4: Hand checklist with the REAL adapter** (never in CI; the designer's machine, a real Claude login; record the result in the release PR)

1. Settings → «Режим агента» (space group, next to AGENTS.md): «Адаптер не встановлено» → «Встановити» (network) → the row shows the install in progress without buttons and then «Готово» with the version; the install log is under `<DEAI_HOME>/logs`.
2. On a machine without a Claude login: the row names the state and offers «Скопіювати команду» (the login command lands in the clipboard); nothing logs in on the designer's behalf; Deai never calls the adapter's `logout` and never reads credentials.
3. A task with three agent pins in «Тут»: the chips with ×, send, the stream, one permission card (allow once), the turn end, the result per pin; the AI commit and the push of the turn-end sync happen once (the UI never calls the sync).
4. Stop in the middle of a turn: «Зупинено», no leftover `claude` process (`ps -axo pid,ppid,command | grep claude`).
5. Kill the adapter process in the middle of a turn: the crash card → «Перезапустити» → the conversation continues (`session/load`); then close the chat, leave the task, come back and look at the chat again: it reopens by itself with its history (`session/load` after the idle close).
6. Restart the canvas while a chat is open: a toast «Оновити сторінку» appears (once); one click reloads; the panel works again (new token, no duplicated rows, the whole history replayed once). Nothing reloads by itself.
7. Two windows on one task: an agent of yours in the terminal on the same task → the warning at the send button; a send is still possible.
8. Update dialog with a running turn (needs a newer release tag on the remote; a LOCAL bare repository as the remote works, the updater accepts local-path remotes): the text names the number of tasks, both actions appear; «Зупинити й оновити» returns the unsent queue text to its task's field after the restart. Also try the refusal: with a dirty checkout the dialog says why and NO turn is stopped.
9. «Оновити, коли закінчать» with a running turn, then close the dialog: the update starts by itself after the turn, a toast «Оновити сторінку» appears, nothing reloads by itself. There is no way to cancel a pending «Оновити, коли закінчать»: a restart can come hours later, and after 30 minutes the page only says the update is still waiting.
10. Quit the canvas with a running turn: no adapter or `claude` process survives.
11. The whole isolated `<DEAI_HOME>` (`agent.json`, `agent/`, `agents/`, `logs/agent-*.log`, the install log) holds no token, no e-mail and no organisation name (grep the whole tree for the account e-mail).
12. A permission ask in a task you are NOT looking at (another tab, or the «Задачі» screen): the tab dot says «Чекає», one toast names the task and offers «Відкрити», the Dock badge shows the number of waiting asks (also with the window hidden), and the badge clears when the ask is answered.
13. Replay (`session/load`) of past turns: do the designer's past turns show the English batch preamble as a designer message? If they do, plan A3 collapses `replay` user rows to the pin list (a follow-up fix, not a release blocker).

- [ ] **Step 5: Release gates**

```bash
MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
node --check app/app.js
npm test 2>&1 | tail -15
node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
python3 -B "$MUT/mutate.py" all
MUT_A3="${TMPDIR:-/tmp}/deai-agent-a3-mut"
python3 -B "$MUT_A3/mutate.py" all
git ls-files -m -o --exclude-standard | grep -E "^(app|tests|docs|bin|README|CHANGELOG)" | xargs grep -ln "/Users/[a-z]\|/home/[a-z]" | wc -l
BASE="$(cat "${TMPDIR:-/tmp}/deai-agent-a1-mut/base.sha")"
git diff --name-only "$BASE"..HEAD | xargs grep -ln "/Users/[a-z]\|/home/[a-z]" 2>/dev/null | wc -l
git status --short
```

`$BASE` is the commit recorded in Task 0 of plan A1 (`deai-agent-a1-mut/base.sha`, outside the repository). The path greps cover everything stage A touched or added — `app/agent_*.py`, `app/agent-*.js`, `tests/test_agent_*.py`, `tests/fixtures/acp`, the docs and plans, the README and the CHANGELOG — because they list the changed and untracked files and the files changed since the base.

Expected: no syntax error; `npm test` runs ALL its parts (node unit tests, the commenter tests, the inspector test, the Python tests of `tests`, `bin` and `app`) and ends green; the live suite (one file at a time) `# fail 0`; ports `# pass 2`; both mutation tables (A4's and A3's) print only `killed` and no `ORPHAN`; the two path counts are `0`; the status shows only the files of this plan and no stray file. A reboot or a cleaned temp directory loses `$MUT` and `$MUT_A3`: save the scripts of the Appendices again before this step.

- [ ] **Step 6: Commit**

```bash
git add -- CHANGELOG.md tests/whats-new-data.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "docs(release): stage A bullets under [Unreleased], whats-new ordering guard, hand checklist" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CHANGELOG.md tests/whats-new-data.test.mjs
```

The version bump, the `0.44.0` entry of «What's new», the README status line and roadmap item, the licence line, the tag, the push and the GitHub release are the stage B plan's last task and the controller's steps, not this plan's.

## Self-review

**Spec coverage.** A1 runtime UI in Settings (state, one fitting action, refresh on entry, the section in the space group next to AGENTS.md; the per-space parts are plan A5's) — Task 2. A8a «a background ask raising the tab dot, one toast with «Відкрити» and the Dock badge» — the dot is the runner's `waiting` beat (A2), the toast and the badge are Tasks 3, 5 and live 6–9. A8a «the updater refusing to restart while a turn runs, «Агенти працюють у N задачах», «Оновити, коли закінчать» or «Зупинити й оновити»» — A2 (server) plus the dialog of Tasks 4, 5 and live 13–17. A8a parallel work: three tasks and a 4th waiting — live 5; external agent's beat — live 10; way switch mid-turn — live 11; task delete with a running turn — live 12; a second chat on a running task is queued — A2 hub tests (the panel shows it as the «Наступна пачка» row, A3 live 9). A8a «batch pins missing from the three state lines and marked `inBatch`» — live 19. A9 live list: batch → send → results → resolved — live 1; stop, crash, runtime-missing, queue — live 2, 3, 4, 5. A10 — Task 7 (release prep; the release itself is stage B's last task).

**Review findings.** F10 Task 2 · F11 Tasks 3, 5 · F14 Tasks 4, 5 (unit and live) · F17 Task 6 · F21 Task 7 (the ordering guard) · F22 live 4, 12 (parent-pid scan) · F23 twelve separate `*_PORT_BASE` constants · F24 `openInside` and `openInsideRaw` of the kit · F25 «section», not «dialog». Round 2: 1 (outcome of the update from the server, nothing stopped when it cannot apply) Tasks 4, 5, live 13–17 · 2 (no auto-reload, texts into the live controller, the give-up wording, no cancel noted) Task 5, live 14–16, 21, checklist 9 · 3 (DS toast, aggregation, title) Tasks 3, 5, live 6–8 · 4 (always poll, one badge function, seq, stop on `ui-token`) Tasks 3, 5, live 7–9 · 5 (isolated runtime seam, no probe) Task 6 live 4 · 6 (`guardRealDeai()` last) Task 6 · 7 (`hold_12s`) Task 6 · 8 (dedupe proof) live 6–7 · 9 (explicit port for MCP) Task 6 · 10 (missing mutations) the tables · 11 (Settings robustness and placement) Task 2, live 4, 18, 20 · 12 (layout, order, text) Task 4 · 13 (light read) Tasks 4, 5 · 14 (A9 gaps, release grouping) live 17, 19, Task 7 · 15 (gates) Task 7 · 16 (ordering guard) Task 7 · 17 (the i18n glob) Task 1.

**Known limits.** The panel's counters follow the commenter's own poll: a pin an agent closed through MCP stays «Відкриті» until the commenter refreshes, so live 1 asserts the stored status, not the tab badge. `Hub.stop_task` can hold a task delete for up to 10 s; live 12 waits for the answer. After `update-when-idle` the server applies the update itself; if the apply is refused (dirty checkout, other operation) the server says so (`idleUpdate`) and the watcher shows it (live 13, 21). The watcher reads the FULL `runtime` answer, which can run the (cached, 60 s) check of node, `claude` and the login once a minute; a light read that also carries `idleUpdate` would avoid that (a suggestion for plan A2). The source-text wiring tests of `app.js` pin call shapes only, so the mutation `app-update-light-read-missing` is killed by the live suite through its text, not by behaviour alone. A pending «Оновити, коли закінчать» cannot be cancelled (the spec does not ask for it). The A1 helper `asksByTask` was unused before this plan; Task 5 uses its `total`.

## Appendix A: Mutation script and table

Save the block below as `$MUT/mutate.py` (copy it verbatim; `$MUT` is set in Task 0) and run it from the repository root of the tree with A1, A2, A3 and A4 applied. It replaces one fragment (a row may name several, removed together when two guards protect one thing) in a file, runs the named test command with a throw-away `HOME` and `DEAI_HOME` in its OWN process group, expects a red result and restores the file (also at exit, on Ctrl-C and on SIGTERM). Results: `killed`; `SURVIVED` (a missing test); `BAD-ANCHOR` (the fragment does not match exactly once); `TIMEOUT` (the run was killed by its own PID group after a limit: a hang is NOT a kill; `HANG_IS_RED` is the explicit, normally empty, exception list). `python3 -B mutate.py --anchors` checks the anchors alone (no test runs). At the end the runner lists the orphaned (parent pid 1) `serve.py`, `fake_agent.py` and Chromium processes that appeared during the run. The `app-*` rows run one live test each (Chromium; up to a few minutes each). No pattern kill is ever used.

````python
"""Мутаційний прогін плану A4 (поза деревом репо): `python3 -B mutate.py <імʼя…|all>`, з кореня зібраного дерева (після A1+A2+A3+A4). `python3 -B mutate.py unit` ганяє лише швидкі рядки, `live` — лише рядки з Chromium; `python3 -B mutate.py --anchors` лише перевіряє,
що кожен фрагмент знайдено рівно один раз. Кожна мутація ЗАМІНЮЄ один фрагмент у файлі, ганяє вказаний тест, очікує ПАДІННЯ й повертає файл назад. Результат: `killed` (тест червоний),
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
def L(n): return ['node', '--test', '--import', './tests/live/_env.mjs', '--test-name-pattern', f'^{n}:', 'tests/live/agent-flows.test.mjs']


SET = 'agent-settings'
ASK = 'agent-asks-back'
UPD = 'agent-update-busy'
MUTATIONS = {
    # ---- Task 2: розділ «Режим агента» в налаштуваннях
    'settings-section-missing': ('app/settings-model.js', 'export const SECTIONS = ["space", "mods", "agents", "agent", "app", "upd", "keys"];', 'export const SECTIONS = ["space", "mods", "agents", "app", "upd", "keys"];', U(SET)),
    'settings-nav-item-missing': ('app/settings-model.js', '  { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent" },\n', '', U(SET)),
    'settings-nav-item-wrong-group': ('app/settings-model.js', '{ group: "space", id: "agent", icon: "agent"', '{ group: "app", id: "agent", icon: "agent"', U(SET)),
    'settings-view-section-empty': ('app/connections-view.js', '  if (sec === "agent") return wrap(agentSectionHTML(v));\n', '', U(SET)),
    'views-settings-no-install': ('app/agent-views.js', 'const buttons = (label ? btn("install", tr(label), "ctl--pri") : "")', 'const buttons = ("")', U(SET)),
    'views-settings-recheck-while-installing': ('app/agent-views.js', '(state === "installing" ? "" : btn("recheck", tr("agmRtRecheck"), "ctl--out"))', '(false ? "" : btn("recheck", tr("agmRtRecheck"), "ctl--out"))', U(SET)),
    'views-settings-detail-unescaped': ('app/agent-views.js', 'adapter.version ? esc(adapter.version)\n    : state === "not-logged-in" ? `${esc(tr("agmRtLoginHow"))}', 'adapter.version ? adapter.version\n    : state === "not-logged-in" ? `${esc(tr("agmRtLoginHow"))}', U(SET)),
    'views-rt-update-action-missing': ('app/agent-views.js', '"needs-update": "agmRtUpdate", error: "agmRtRetry" });', 'error: "agmRtRetry" });', U(SET)),
    'views-settings-state-from-prototype': ('app/agent-views.js', 'Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown";\n  const adapter = snap.adapter', '(snap.state in RUNTIME_KEYS) ? snap.state : "unknown";\n  const adapter = snap.adapter', U(SET)),
    'views-settings-adapter-error-raw': ('app/agent-views.js', 'adapter.error ? esc(adapterWhy(adapter.error)) : "";', 'adapter.error ? esc(adapter.error) : "";', U(SET)),
    'views-settings-copy-missing': ('app/agent-views.js', ' + (state === "not-logged-in" ? btn("copy", tr("agmRtCopyCmd"), "ctl--pri") : "")', '', U(SET)),
    'views-settings-loading-blank': ('app/agent-views.js', ': row("loading", esc(tr("agmRtChecking")), "");', ': "";', U(SET)),
    'views-settings-failed-no-retry': ('app/agent-views.js', 'row("failed", esc(tr("agmRtUnknown")), btn("recheck", tr("agmRtRetry"), "ctl--pri"))', 'row("failed", esc(tr("agmRtUnknown")), "")', U(SET)),
    'views-section-parts-not-listed': ('app/agent-views.js', 'export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) => part(v || {})).join("");', 'export const agentSectionHTML = (v) => settingsAgentHTML((v || {}).runtime, { failed: (v || {}).runtimeFailed === true });', U(SET)),
    'model-install-poll-no-cap': ('app/agent-chat-model.js', 'state === "installing" && ticks < INSTALL_POLL_MAX ? "continue"', 'state === "installing" ? "continue"', U(SET)),
    'model-install-poll-ignores-section': ('app/agent-chat-model.js', '(open && state === "installing" && ticks', '(state === "installing" && ticks', U(SET)),
    'model-install-poll-ignores-state': ('app/agent-chat-model.js', '(open && state === "installing" && ticks', '(open && ticks', U(SET)),
    'views-adapter-why-not-shared': ('app/agent-views.js', '? `<span class="agc-rt__why">${esc(adapterWhy(adapter.error))}</span>` : "";', '? `<span class="agc-rt__why">${esc(adapter.error)}</span>` : "";', U(SET)),
    # ---- Task 3: тост і бейдж запитів, тексти черги
    'model-ask-toast-includes-current': ('app/agent-chat-model.js', '`${a.space}/${a.task}` === cur) continue;', 'false) continue;', U(ASK)),
    'model-ask-toast-repeats': ('app/agent-chat-model.js', 'if (!seen.has(key)) fresh.push(', 'if (true) fresh.push(', U(ASK)),
    'model-ask-toast-key-ignores-space': ('app/agent-chat-model.js', 'const key = `${a.space}/${a.task}/${a.request}`;', 'const key = `${a.task}/${a.request}`;', U(ASK)),
    'model-ask-toast-garbage-crashes': ('app/agent-chat-model.js', 'if (!a || typeof a !== "object" || `${a.space}/${a.task}` === cur) continue;', 'if (`${a.space}/${a.task}` === cur) continue;', U(ASK)),
    'model-ask-toast-excludes-without-current': ('app/agent-chat-model.js', '`${a.space}/${a.task}` === cur) continue;', '`${a.space}/${a.task}` === cur || !cur) continue;', U(ASK)),
    'model-toast-title-raw-id': ('app/agent-chat-model.js', 'if (!title) return { key: "agmAskAway", arg: undefined, go };', 'if (!title) return { key: "agmAskPerm", arg: list[0].task, go };', U(ASK)),
    'model-toast-many-not-aggregated': ('app/agent-chat-model.js', '  if (list.length > 1) return { key: "agmAskMany", arg: list.length, go };\n', '', U(ASK)),
    'model-toast-question-as-permission': ('app/agent-chat-model.js', 'key: list[0].type === "ask" ? "agmAskQuest" : "agmAskPerm"', 'key: "agmAskPerm"', U(ASK)),
    'model-toast-go-other-space': ('app/agent-chat-model.js', 'const near = list.find((a) => a.space === here) || null;', 'const near = list[0] || null;', U(ASK)),
    'model-back-not-removed-after-take': ('app/agent-chat-model.js', 'rest: rest.length ? JSON.stringify(rest) : null', 'rest: list.length ? JSON.stringify(list) : null', U(ASK)),
    'model-back-other-space-taken': ('app/agent-chat-model.js', 'const mine = list.filter((x) => x && backKey(x) === key);', 'const mine = list.filter((x) => x && x.task === key.split("|")[1]);', U(ASK)),
    'model-back-empty-kept': ('app/agent-chat-model.js', 'if (!b || typeof b.text !== "string" || !b.text.trim()) continue;', 'if (!b || typeof b.text !== "string") continue;', U(ASK)),
    'model-back-not-joined': ('app/agent-chat-model.js', 'if (at) at.text = `${at.text}\\n${b.text}`;', 'if (at) at.text = b.text;', U(ASK)),
    'mode-prefill-after-typed': ('app/agent-mode.js', 'st.text = st.text.trim() ? `${s}\\n${st.text}` : s;', 'st.text = st.text.trim() ? `${st.text}\\n${s}` : s;', U('agent-mode')),
    'mode-prefill-no-repaint': ('app/agent-mode.js', '`${s}\\n${st.text}` : s;\n      changed(["composer"]);', '`${s}\\n${st.text}` : s;', U('agent-mode')),
    'status-badge-asks-ignored': ('app/claude-status.js', '  if (Number.isInteger(asks) && asks > 0) return asks;', '', U('claude-status')),
    'status-badge-asks-lose-to-beat': ('app/claude-status.js', ['  if (Number.isInteger(asks) && asks > 0) return asks;', '  if (st === "waiting" || st === "blocked") return "one";'], ['', '  if (st === "waiting" || st === "blocked") return "one";\n  if (asks > 0) return asks;'], U('claude-status')),
    'status-badge-asks-not-integer': ('app/claude-status.js', 'if (Number.isInteger(asks) && asks > 0) return asks;', 'if (asks > 0) return asks;', U('claude-status')),
    'status-badge-number-not-applied': ('app/claude-status.js', 'if (Number.isInteger(kind) && kind > 0) p = nav.setAppBadge(kind);', 'if (false) p = nav.setAppBadge(kind);', U('claude-status')),
    # ---- Task 4: діалог оновлення й агенти
    'update-agents-code-always': ('app/update-model.js', 'blocked === "busy" && agentsAreBusy === true ? AGENTS_CODE : blocked', 'blocked === "busy" ? AGENTS_CODE : blocked', U(UPD)),
    'update-agents-help-missing': ('app/update-model.js', '  if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE };\n', '', U(UPD)),
    'update-agents-busy-any-number': ('app/update-model.js', 'Number.isInteger(light.busy) && light.busy > 0', 'Number.isInteger(light.busy)', U(UPD)),
    'update-agent-tasks-zero': ('app/update-model.js', 'Math.max(1, Array.isArray(light && light.tasks)', 'Math.max(0, Array.isArray(light && light.tasks)', U(UPD)),
    'update-idle-never-reloads': ('app/update-model.js', '  if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return { step: "reload" };\n', '', U(UPD)),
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
    'app-settings-not-loaded-on-open': ('app/app.js', '  agmRtLoad(true);   // «Режим агента»', '  // «Режим агента»', L(18)),
    'app-settings-click-not-loaded': ("app/app.js", "if (connSec === 'agent') agmRtLoad(true); ", '', L(18)),
    'app-settings-install-not-polled': ('app/app.js', '  await agmRtRead(fresh);\n  agmRtPoll();', '  await agmRtRead(fresh);', L(18)),
    'app-settings-no-seq-guard': ('app/app.js', '  if (seq !== agmRt.seq) return;\n  const changed', '  const changed', L(18)),
    'app-settings-repaint-always': ('app/app.js', "  if (changed) repaintSettingsSec('agent');\n}", "  repaintSettingsSec('agent');\n}", L(18)),
    'app-settings-failed-no-state': ('app/app.js', "    if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repaintSettingsSec('agent'); }\n", '', L(20)),
    'app-settings-install-busy-silent': ('app/app.js', "    if (r?.result === 'busy') toast(errorText('install-busy'));", '', L(20)),
    'app-ask-poll-not-scheduled': ('app/app.js', 'setInterval(pollAgentAsks, CLAUDE_EVERY_MS);\n', '', L(6)),
    'app-ask-poll-single-tab-guard': ('app/app.js', 'if (agmUiStale) return;\n  const seq = ++agmAsksSeq;', 'if (agmUiStale || tabs.length < 2) return;\n  const seq = ++agmAsksSeq;', L(6)),
    'app-ask-poll-hidden-skipped': ('app/app.js', 'if (agmUiStale) return;\n  const seq = ++agmAsksSeq;', "if (agmUiStale || document.visibilityState !== 'visible') return;\n  const seq = ++agmAsksSeq;", L(8)),
    'app-ask-toast-while-hidden': ('app/app.js', "  if (document.visibilityState !== 'visible') return;\n  const sp = spaceNow()?.id ?? '';\n  const out = askToasts(", "  const sp = spaceNow()?.id ?? '';\n  const out = askToasts(", L(8)),
    'app-ask-no-seq-guard': ('app/app.js', '  if (seq !== agmAsksSeq) return;\n  const asks = ', '  const asks = ', L(7)),
    'app-ask-poll-ignores-stale': ('app/app.js', 'if (agmUiStale) return;\n  const seq = ++agmAsksSeq;', 'const seq = ++agmAsksSeq;', L(9)),
    'app-ask-toast-go-other-space': ('app/app.js', '{ here: sp, titleOf: agmAskTitle }', '{ here: out.fresh[0]?.space ?? sp, titleOf: agmAskTitle }', L(8)),
    'app-ask-title-raw-id': ('app/app.js', "return typeof hit?.title === 'string' ? hit.title.trim() : '';", "return typeof hit?.title === 'string' ? hit.title.trim() : a.task;", L(8)),
    'app-ask-current-excluded-on-home': ('app/app.js', '!homeOpen && agmAllowed() ? { space: sp, task: currentTaskId } : null', '{ space: sp, task: currentTaskId }', L(8)),
    'app-badge-two-writers': ('app/app.js', 'if (total !== agmAsksTotal) { agmAsksTotal = total; paintBadge(); }', "if (total !== agmAsksTotal) { agmAsksTotal = total; applyBadge(navigator, total > 0 ? total : 'none'); }", L(7)),
    'app-update-light-read-missing': ('app/app.js', "if (info.blocked === 'busy') { try { light = await", "if (false) { try { light = await", L(13)),
    'app-update-no-boot-guard': ('app/app.js', "  if (!prevBoot) return t('upErrNoAnswer');\n  let r;", '  let r;', L(17)),
    'app-update-conflict-silent': ('app/app.js', "    return code ? updateErrText(code, info.latest) : t('upErrNoAnswer');", '    return undefined;', L(15)),
    'app-update-stop-text-not-stashed': ('app/app.js', "if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(", "if (false) { try { localStorage.setItem(BACK_KEY, stashBack(", L(16)),
    'app-update-route-swapped': ('app/app.js', "kind === 'stop' ? 'update-stop' : 'update-when-idle'", "kind === 'stop' ? 'update-when-idle' : 'update-stop'", L(13)),
    'app-update-back-not-applied': ('app/app.js', '  agm.init();\n  agmApplyBack(agm);\n', '  agm.init();\n', L(16)),
    'app-update-back-live-missing': ('app/app.js', '  agmApplyBack(agm, true);\n  status(t(', '  status(t(', L(16)),
    'app-update-back-never-dropped': ('app/app.js', "  agmDropBack(agm);\n  if (out.step === 'refused')", "  if (out.step === 'refused')", L(15)),
    'app-update-back-not-kept-for-reload': ('app/app.js', '  agmApplyBack(agm, true);\n  status(t(', '  agmApplyBack(agm);\n  status(t(', L(16)),
    'app-update-watch-auto-reload': ('app/app.js', "if (out.step === 'reload') agmStale();", "if (out.step === 'reload') location.reload();", L(14)),
    'app-update-watch-refused-ignored': ('app/app.js', "    else if (out.step === 'refused') agmNote(updateErrText(out.code, latest));\n", '', L(13)),
    'app-update-watch-manual-ignored': ('app/app.js', "    else if (out.step === 'manual') agmNote(t('upRestartManual'));\n", '', L(21)),
    'app-update-watch-single-flight': ('app/app.js', '  if (idleWatching) return;\n  idleWatching = true;', '  idleWatching = true;', L(21)),
    'app-update-dialog-reloads-without-wait': ('app/app.js', 'const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS);', "const out = { step: 'reload' };", L(15)),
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
    path, old, _new, _cmd = MUTATIONS[name]
    olds = old if isinstance(old, list) else [old]
    src = open(path, encoding='utf-8').read()
    return all(src.count(o) == 1 for o in olds)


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
    limit = LIVE_LIMIT_S if 'tests/live/agent-flows.test.mjs' in cmd else LIMIT_S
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


MARKERS = ('serve.py', 'fake_agent.py', 'chrom', 'headless_shell', 'signal.SIG_IGN', 'time.sleep(300)')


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
    if sys.argv[1:] == ['--anchors']:
        bad = [n for n in MUTATIONS if not anchors_ok(n)]
        for n in bad:
            print('BAD-ANCHOR  ' + n)
        print(f'rows: {len(MUTATIONS)}, bad anchors: {len(bad)}')
        sys.exit(1 if bad else 0)
    is_live = lambda n: 'tests/live/agent-flows.test.mjs' in MUTATIONS[n][3]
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
| `settings-section-missing` | `app/settings-model.js` | `export const SECTIONS = ["space", "mods", "agents", "agent", "app", "u…` | `agent-settings.test.mjs` |
| `settings-nav-item-missing` | `app/settings-model.js` | ` { group: "space", id: "agent", icon: "agent", labelKey: "setSecAgent"…` | `agent-settings.test.mjs` |
| `settings-nav-item-wrong-group` | `app/settings-model.js` | `{ group: "space", id: "agent", icon: "agent"` | `agent-settings.test.mjs` |
| `settings-view-section-empty` | `app/connections-view.js` | ` if (sec === "agent") return wrap(agentSectionHTML(v)); ` | `agent-settings.test.mjs` |
| `views-settings-no-install` | `app/agent-views.js` | `const buttons = (label ? btn("install", tr(label), "ctl--pri") : "")` | `agent-settings.test.mjs` |
| `views-settings-recheck-while-installing` | `app/agent-views.js` | `(state === "installing" ? "" : btn("recheck", tr("agmRtRecheck"), "ctl…` | `agent-settings.test.mjs` |
| `views-settings-detail-unescaped` | `app/agent-views.js` | `adapter.version ? esc(adapter.version) : state === "not-logged-in" ? '…` | `agent-settings.test.mjs` |
| `views-rt-update-action-missing` | `app/agent-views.js` | `"needs-update": "agmRtUpdate", error: "agmRtRetry" });` | `agent-settings.test.mjs` |
| `views-settings-state-from-prototype` | `app/agent-views.js` | `Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown"; cons…` | `agent-settings.test.mjs` |
| `views-settings-adapter-error-raw` | `app/agent-views.js` | `adapter.error ? esc(adapterWhy(adapter.error)) : "";` | `agent-settings.test.mjs` |
| `views-settings-copy-missing` | `app/agent-views.js` | ` + (state === "not-logged-in" ? btn("copy", tr("agmRtCopyCmd"), "ctl--…` | `agent-settings.test.mjs` |
| `views-settings-loading-blank` | `app/agent-views.js` | `: row("loading", esc(tr("agmRtChecking")), "");` | `agent-settings.test.mjs` |
| `views-settings-failed-no-retry` | `app/agent-views.js` | `row("failed", esc(tr("agmRtUnknown")), btn("recheck", tr("agmRtRetry")…` | `agent-settings.test.mjs` |
| `views-section-parts-not-listed` | `app/agent-views.js` | `export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) …` | `agent-settings.test.mjs` |
| `model-install-poll-no-cap` | `app/agent-chat-model.js` | `state === "installing" && ticks < INSTALL_POLL_MAX ? "continue"` | `agent-settings.test.mjs` |
| `model-install-poll-ignores-section` | `app/agent-chat-model.js` | `(open && state === "installing" && ticks` | `agent-settings.test.mjs` |
| `model-install-poll-ignores-state` | `app/agent-chat-model.js` | `(open && state === "installing" && ticks` | `agent-settings.test.mjs` |
| `views-adapter-why-not-shared` | `app/agent-views.js` | `? '<span class="agc-rt__why">${esc(adapterWhy(adapter.error))}</span>'…` | `agent-settings.test.mjs` |
| `model-ask-toast-includes-current` | `app/agent-chat-model.js` | `'${a.space}/${a.task}' === cur) continue;` | `agent-asks-back.test.mjs` |
| `model-ask-toast-repeats` | `app/agent-chat-model.js` | `if (!seen.has(key)) fresh.push(` | `agent-asks-back.test.mjs` |
| `model-ask-toast-key-ignores-space` | `app/agent-chat-model.js` | `const key = '${a.space}/${a.task}/${a.request}';` | `agent-asks-back.test.mjs` |
| `model-ask-toast-garbage-crashes` | `app/agent-chat-model.js` | `if (!a \|\| typeof a !== "object" \|\| '${a.space}/${a.task}' === cur)…` | `agent-asks-back.test.mjs` |
| `model-ask-toast-excludes-without-current` | `app/agent-chat-model.js` | `'${a.space}/${a.task}' === cur) continue;` | `agent-asks-back.test.mjs` |
| `model-toast-title-raw-id` | `app/agent-chat-model.js` | `if (!title) return { key: "agmAskAway", arg: undefined, go };` | `agent-asks-back.test.mjs` |
| `model-toast-many-not-aggregated` | `app/agent-chat-model.js` | ` if (list.length > 1) return { key: "agmAskMany", arg: list.length, go…` | `agent-asks-back.test.mjs` |
| `model-toast-question-as-permission` | `app/agent-chat-model.js` | `key: list[0].type === "ask" ? "agmAskQuest" : "agmAskPerm"` | `agent-asks-back.test.mjs` |
| `model-toast-go-other-space` | `app/agent-chat-model.js` | `const near = list.find((a) => a.space === here) \|\| null;` | `agent-asks-back.test.mjs` |
| `model-back-not-removed-after-take` | `app/agent-chat-model.js` | `rest: rest.length ? JSON.stringify(rest) : null` | `agent-asks-back.test.mjs` |
| `model-back-other-space-taken` | `app/agent-chat-model.js` | `const mine = list.filter((x) => x && backKey(x) === key);` | `agent-asks-back.test.mjs` |
| `model-back-empty-kept` | `app/agent-chat-model.js` | `if (!b \|\| typeof b.text !== "string" \|\| !b.text.trim()) continue;` | `agent-asks-back.test.mjs` |
| `model-back-not-joined` | `app/agent-chat-model.js` | `if (at) at.text = '${at.text}\n${b.text}';` | `agent-asks-back.test.mjs` |
| `mode-prefill-after-typed` | `app/agent-mode.js` | `st.text = st.text.trim() ? '${s}\n${st.text}' : s;` | `agent-mode.test.mjs` |
| `mode-prefill-no-repaint` | `app/agent-mode.js` | `'${s}\n${st.text}' : s; changed(["composer"]);` | `agent-mode.test.mjs` |
| `status-badge-asks-ignored` | `app/claude-status.js` | ` if (Number.isInteger(asks) && asks > 0) return asks;` | `claude-status.test.mjs` |
| `status-badge-asks-lose-to-beat` | `app/claude-status.js` | ` if (Number.isInteger(asks) && asks > 0) return asks; + if (st === "wa…` | `claude-status.test.mjs` |
| `status-badge-asks-not-integer` | `app/claude-status.js` | `if (Number.isInteger(asks) && asks > 0) return asks;` | `claude-status.test.mjs` |
| `status-badge-number-not-applied` | `app/claude-status.js` | `if (Number.isInteger(kind) && kind > 0) p = nav.setAppBadge(kind);` | `claude-status.test.mjs` |
| `update-agents-code-always` | `app/update-model.js` | `blocked === "busy" && agentsAreBusy === true ? AGENTS_CODE : blocked` | `agent-update-busy.test.mjs` |
| `update-agents-help-missing` | `app/update-model.js` | ` if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_COD…` | `agent-update-busy.test.mjs` |
| `update-agents-busy-any-number` | `app/update-model.js` | `Number.isInteger(light.busy) && light.busy > 0` | `agent-update-busy.test.mjs` |
| `update-agent-tasks-zero` | `app/update-model.js` | `Math.max(1, Array.isArray(light && light.tasks)` | `agent-update-busy.test.mjs` |
| `update-idle-never-reloads` | `app/update-model.js` | ` if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBo…` | `agent-update-busy.test.mjs` |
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
| `app-settings-not-loaded-on-open` | `app/app.js` | ` agmRtLoad(true); // «Режим агента»` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-click-not-loaded` | `app/app.js` | `if (connSec === 'agent') agmRtLoad(true); ` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-install-not-polled` | `app/app.js` | ` await agmRtRead(fresh); agmRtPoll();` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-no-seq-guard` | `app/app.js` | ` if (seq !== agmRt.seq) return; const changed` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-repaint-always` | `app/app.js` | ` if (changed) repaintSettingsSec('agent'); }` | `agent-flows.test.mjs` (live test 18) |
| `app-settings-failed-no-state` | `app/app.js` | ` if (agmRt.data === null && !agmRt.failed) { agmRt.failed = true; repa…` | `agent-flows.test.mjs` (live test 20) |
| `app-settings-install-busy-silent` | `app/app.js` | ` if (r?.result === 'busy') toast(errorText('install-busy'));` | `agent-flows.test.mjs` (live test 20) |
| `app-ask-poll-not-scheduled` | `app/app.js` | `setInterval(pollAgentAsks, CLAUDE_EVERY_MS); ` | `agent-flows.test.mjs` (live test 6) |
| `app-ask-poll-single-tab-guard` | `app/app.js` | `if (agmUiStale) return; const seq = ++agmAsksSeq;` | `agent-flows.test.mjs` (live test 6) |
| `app-ask-poll-hidden-skipped` | `app/app.js` | `if (agmUiStale) return; const seq = ++agmAsksSeq;` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-toast-while-hidden` | `app/app.js` | ` if (document.visibilityState !== 'visible') return; const sp = spaceN…` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-no-seq-guard` | `app/app.js` | ` if (seq !== agmAsksSeq) return; const asks = ` | `agent-flows.test.mjs` (live test 7) |
| `app-ask-poll-ignores-stale` | `app/app.js` | `if (agmUiStale) return; const seq = ++agmAsksSeq;` | `agent-flows.test.mjs` (live test 9) |
| `app-ask-toast-go-other-space` | `app/app.js` | `{ here: sp, titleOf: agmAskTitle }` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-title-raw-id` | `app/app.js` | `return typeof hit?.title === 'string' ? hit.title.trim() : '';` | `agent-flows.test.mjs` (live test 8) |
| `app-ask-current-excluded-on-home` | `app/app.js` | `!homeOpen && agmAllowed() ? { space: sp, task: currentTaskId } : null` | `agent-flows.test.mjs` (live test 8) |
| `app-badge-two-writers` | `app/app.js` | `if (total !== agmAsksTotal) { agmAsksTotal = total; paintBadge(); }` | `agent-flows.test.mjs` (live test 7) |
| `app-update-light-read-missing` | `app/app.js` | `if (info.blocked === 'busy') { try { light = await` | `agent-flows.test.mjs` (live test 13) |
| `app-update-no-boot-guard` | `app/app.js` | ` if (!prevBoot) return t('upErrNoAnswer'); let r;` | `agent-flows.test.mjs` (live test 17) |
| `app-update-conflict-silent` | `app/app.js` | ` return code ? updateErrText(code, info.latest) : t('upErrNoAnswer');` | `agent-flows.test.mjs` (live test 15) |
| `app-update-stop-text-not-stashed` | `app/app.js` | `if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(` | `agent-flows.test.mjs` (live test 16) |
| `app-update-route-swapped` | `app/app.js` | `kind === 'stop' ? 'update-stop' : 'update-when-idle'` | `agent-flows.test.mjs` (live test 13) |
| `app-update-back-not-applied` | `app/app.js` | ` agm.init(); agmApplyBack(agm); ` | `agent-flows.test.mjs` (live test 16) |
| `app-update-back-live-missing` | `app/app.js` | ` agmApplyBack(agm, true); status(t(` | `agent-flows.test.mjs` (live test 16) |
| `app-update-back-never-dropped` | `app/app.js` | ` agmDropBack(agm); if (out.step === 'refused')` | `agent-flows.test.mjs` (live test 15) |
| `app-update-back-not-kept-for-reload` | `app/app.js` | ` agmApplyBack(agm, true); status(t(` | `agent-flows.test.mjs` (live test 16) |
| `app-update-watch-auto-reload` | `app/app.js` | `if (out.step === 'reload') agmStale();` | `agent-flows.test.mjs` (live test 14) |
| `app-update-watch-refused-ignored` | `app/app.js` | ` else if (out.step === 'refused') agmNote(updateErrText(out.code, late…` | `agent-flows.test.mjs` (live test 13) |
| `app-update-watch-manual-ignored` | `app/app.js` | ` else if (out.step === 'manual') agmNote(t('upRestartManual')); ` | `agent-flows.test.mjs` (live test 21) |
| `app-update-watch-single-flight` | `app/app.js` | ` if (idleWatching) return; idleWatching = true;` | `agent-flows.test.mjs` (live test 21) |
| `app-update-dialog-reloads-without-wait` | `app/app.js` | `const out = await idleLoop(prevBoot, 1000, RESTART_DEADLINE_MS);` | `agent-flows.test.mjs` (live test 15) |

