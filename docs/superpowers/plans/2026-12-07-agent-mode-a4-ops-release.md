# Agent Mode, Stage A4: Settings, Background Ask, Update-Busy, Full Live Suite and Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish stage A around the panel of plan A3: the «Режим агента» screen in Settings with install polling, one toast for a question waiting in a background task, the update dialog that waits for (or stops) working agents, the end-to-end live suite of the spec's A9, and release 0.44.0 with its hand checklist against the real adapter.

**Architecture:** Machine-level pieces (Settings screen, ask toast, update dialog) live in `app.js` next to a small holder (`agmRt`) because Settings and the dialog open where no task controller exists. Their rules are pure functions in `agent-chat-model.js` and `update-model.js` with unit tests; the glue is thin and proven by the live suite. The release is a script (outside the repo) plus a hand checklist.

**Tech Stack:** Browser ES modules; node `--test`; Playwright against the fake ACP agent; Python stdlib for the release script.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, sections A1 (runtime UI), A8a (parallel work), A9 (tests), A10 (release); the A2 routes `runtime`, `asks`, `update-when-idle`, `update-stop`; the review findings F10, F11, F14, F17, F21–F25 and the controller's decisions. **Plan A3 is already implemented** (its head is the starting point; Task 0 checks it).

---

## Shared rules (all stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard and route gets a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation.
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch the update path (it stops processes) or the release. After the commit of such a task a second agent reviews that task's diff alone, and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, `~/.claude` settings, `~/deai-*`, `~/Liga` or `~/.gitconfig`. Live tests use `boot` of `tests/live/_agent-kit.mjs` (`startServer(…, { spaces })`: temporary `HOME` and `DEAI_HOME`), no network, no real `claude`, no real adapter. The update is NEVER applied by a test: the server is isolated, so `apply` refuses without the seam `DEAI_UPDATE_TEST_APPLY`, and the tests stub only the answer of `GET /api/update`. Run Python with `python3 -B`. The canvas server has no SIGTERM handler: the fake agent exits because its stdin closes, so live tests assert by parent pid that no `fake_agent.py` child of the canvas pid remains.
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. Every UI string goes through `t()` with uk/en keys. No captions the owner did not ask for, no raw error codes in the UI.
7. **DS only.** Settings use the existing `.set-row`/`.ctl` patterns; the update dialog keeps its own plain buttons; the toast is the shell's `toast(msg, { action })`. No new component.

## File map (plan A4)

| File | Responsibility |
|---|---|
| `app/settings-model.js`, `app/connections-view.js`, `app/agent-views.js` | The «Режим агента» section of Settings (`settingsAgentHTML`), one row in the `.set-row` pattern, actions via `data-th="rt"` |
| `app/agent-chat-model.js` | `askToasts` (one toast per background question), `stashBack`/`takeBack` (queue texts that did not go) |
| `app/agent-mode.js` | `prefill(text)` — the returned text lands in the composer before what is typed |
| `app/update-model.js`, `app/update-view.js` | Dialog code `agents`, `effectiveBlocked`, `idleStep`; the two actions «Оновити, коли закінчать» / «Зупинити й оновити» |
| `app/app.js` | Machine-level runtime holder and install polling, `pollAgentAsks`, the update dialog glue, `agmApplyBack` |
| `app/i18n.js` | `setSecAgent`, `agmAskElsewhere`, `agmAskGo`, `upAgents_*` |
| `tests/fixtures/acp/scenarios/` | `hold_5s` (a turn that ends by itself after 5 s), `hold_cancel` (a turn that waits for cancel) |
| tests | `agent-settings`, `agent-asks-back`, `agent-update-busy` unit tests; appended cases in `agent-mode`, `settings-model`, `connections-view`, `connections-wiring`, `whats-new-data`; live `agent-flows.test.mjs` |
| release | `CHANGELOG.md`, `app/whats-new.json`, `README.md`, `package.json` — by the script of Task 7 |

Live port band of this plan: `42000`–`43199`, eleven separate `*_PORT_BASE` constants in `tests/live/agent-flows.test.mjs` plus one for the settings install test (plan A3 owns `40000`–`40999`; `tests/live-ports.test.mjs` sees every constant because each is its own `const … PORT_BASE = …;` line).

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed in this task.

- [ ] **Step 1: A3 is in the tree and green**

```bash
git rev-parse --abbrev-ref HEAD
git status --short | head
ls app/agent-mode.js app/agent-views.js app/agent-chat-model.js app/agent-client.js tests/live/_agent-kit.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
node --test --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs 2>&1 | grep -E "^# (pass|fail)" 
```

Expected: `feat/agent-mode`; empty status for this plan's paths; all files exist; `# fail 0` twice. If the live run is red, stop.

- [ ] **Step 2: The A2 routes this plan calls**

```bash
grep -n "'/api/agent/runtime'\|'/api/agent/asks'\|'/api/agent/update-when-idle'\|'/api/agent/update-stop'" app/serve.py | head -4
grep -n "dc-up-restart-told\|function waitForRestart\|async function openUpdateDialog\|window.__dcWhatsNewCheck" app/app.js
grep -rn "PORT_BASE = 4[23][0-9][0-9][0-9]" tests/live | wc -l
```

Expected: the machine routes are listed in `_AGENT_MACHINE`; the four app.js names exist once each; the band count is `0` (the band is free).

- [ ] **Step 3: Anchors this plan edits** (line numbers at the A3 head)

| Edit | File | Line | What is there |
|---|---|---|---|
| sections | `app/settings-model.js` | 6, 16 | `SECTIONS` and the `app` item of `ITEMS` |
| older guards | `tests/settings-model.test.mjs`, `tests/connections-view.test.mjs`, `tests/connections-wiring.test.mjs` | 6, 17 / 684 / 493 | the section list, «шість кнопок навігації», the pinned `csec` line |
| runtime action keys | `app/agent-views.js` | 32, 45 | the `arr` helper, the inline action map of `runtimeRowHTML` |
| settings view | `app/connections-view.js` | 36, 268 | the `settings-model` import, `if (sec === "app")` |
| controller | `app/agent-mode.js` | 89 | `setText(v) { … }` |
| update model | `app/update-model.js` | 49, 57 | the doc comment before `codeKey`, `blockedHelp` |
| update view | `app/update-view.js` | 16, 86, 98 | the import, `const off`, the `data-a="ok"` button |
| holder and settings glue | `app/app.js` | 367, 6753, 6563, 6669, 6850 | `agentsSt`, `loadAgents()` in `loadConn`, `case 'csec'`, `connView`, `agentsAction` |
| imports | `app/app.js` | 47, 92 | `agent-mode` import, `update-model` import list |
| ask poll | `app/app.js` | 9386, 9434, 9450 | the news comment, `setInterval(pollClaudeAll …)`, the `visibilitychange` handler |
| back texts | `app/app.js` | 3397 | `agm.init();` in `agmEnsure` |
| update dialog | `app/app.js` | 5018, 5067, 5077, 5090 | `waitForRestart` comment, `askForm(() => updateDialogHTML({`, the copy click listener, `async onSubmit` |
| strings | `app/i18n.js` | 1014, 2919 | `setSecKeys` in uk and en |

- [ ] **Step 4: The mutation workspace** (outside the repo)

```bash
export MUT="${TMPDIR:-/tmp}/deai-agent-a4-mut"
mkdir -p "$MUT"
echo "$MUT" 
```

## Task 1: Strings

**Files:** Modify `app/i18n.js`. **Dedicated reviewer:** no.

New keys: `setSecAgent` («Режим агента», the Settings navigation item), `agmAskElsewhere(task)` and `agmAskGo` (the background toast), `upAgents_why`, `upAgents_idle`, `upAgents_stop`, `upAgents_waiting` (the update dialog). The runtime row reuses the A3 keys (`agmRtTitle`, the state texts, `agmRtInstall`, `agmRtUpdate`, `agmRtRetry`, `agmRtRecheck`).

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
  agmAskElsewhere: (task) => `Агент чекає відповіді в задачі «${task}»`,
  agmAskGo: 'Перейти',
  upAgents_why: 'Працюють агенти режиму «Тут». Оновлення можна відкласти до їхнього завершення або зупинити їх.',
  upAgents_idle: 'Оновити, коли закінчать',
  upAgents_stop: 'Зупинити й оновити',
  upAgents_waiting: 'Оновлення почнеться, щойно агенти закінчать роботу.',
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
  agmAskElsewhere: (task) => `An agent is waiting for your answer in task «${task}»`,
  agmAskGo: 'Go there',
  upAgents_why: 'Agents of the «Inside» mode are working. You can postpone the update until they finish, or stop them.',
  upAgents_idle: 'Update when they finish',
  upAgents_stop: 'Stop them and update',
  upAgents_waiting: 'The update will start as soon as the agents finish.',
```

- [ ] **Step 2: Run the parity guards**

Run: `node --test tests/i18n*.test.mjs tests/no-cyrillic*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"`

Expected: `# fail 0`.

- [ ] **Step: Commit**

```bash
git add -- app/i18n.js
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): strings for Settings, background ask and the update dialog" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/i18n.js
```

## Task 2: Settings screen «Режим агента» (F10, F25)

**Why.** Settings is a SCREEN opened on «Домі», where no task and therefore no controller exists, so the runtime snapshot is kept in a machine-level holder in `app.js` (`agmRt`). The screen is a new section `agent` in the «Застосунок» group after «Загальне», rendered in the `.set-row` pattern by `settingsAgentHTML` (the same states and actions as the panel's card, from one shared action map). Actions go through `data-th="rt"` (`install`, `recheck`). The state is re-read at every entry into Settings (also when the remembered section is already `agent`), and while it is `installing` it is polled every 2 s, at most 150 times, until another state or until Settings close. Two older guards that pin the section list and the `csec` line are updated in the same commit.

**Files:** Modify `app/settings-model.js`, `app/agent-views.js`, `app/connections-view.js`, `app/app.js`, `tests/settings-model.test.mjs`, `tests/connections-view.test.mjs`, `tests/connections-wiring.test.mjs`; Create `tests/agent-settings.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests**


Create `tests/agent-settings.test.mjs`:

```js
// «Режим агента» в налаштуваннях (A4): розділ у лівій навігації, рядок середовища в розмітці `.set-row`, кнопки `data-th="rt"`.
import assert from "node:assert/strict";
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { connPageHTML } from "../app/connections-view.js";
import { settingsAgentHTML } from "../app/agent-views.js";
import { SECTIONS, navItems, readSec } from "../app/settings-model.js";

const EVIL = '<img src=x onerror=alert(1)>"\'';
const SP = { id: "studio", name: "Studio", path: "/u/work/studio", capabilities: { publish: null, comments: null, tokens: null } };
const view = (o = {}) => ({ space: SP, list: [], failed: null, busy: new Map(), sec: "agent", ...o });

test.beforeEach(() => setLang("uk"));

test("розділ «Режим агента» стоїть у групі «Застосунок» після «Загальне» і читається зі сховища", () => {
  assert.ok(SECTIONS.includes("agent"));
  assert.equal(readSec("agent"), "agent");
  const it = navItems();
  assert.deepEqual(it.map((x) => x.id).slice(3, 6), ["app", "agent", "upd"]);
  assert.deepEqual(it.find((x) => x.id === "agent"), { group: "app", id: "agent", icon: "agent", labelKey: "setSecAgent" });
  for (const lang of ["uk", "en"]) assert.equal(typeof DICT[lang].setSecAgent, "string", lang);
});

test("рядок середовища: стан простою мовою, кнопка за станом, «Перевірити знову» крім часу встановлення", () => {
  const ni = settingsAgentHTML({ state: "not-installed" });
  assert.match(ni, /class="set-row"/);
  assert.match(ni, /data-th="rt" data-v="install"/);
  assert.match(ni, /data-th="rt" data-v="recheck"/);
  const ok = settingsAgentHTML({ state: "ready", adapter: { version: "0.115.0" } });
  assert.match(ok, /0\.115\.0/);
  assert.doesNotMatch(ok, /data-v="install"/, "готове середовище не просить установки");
  const ins = settingsAgentHTML({ state: "installing" });
  assert.doesNotMatch(ins, /data-v="recheck"|data-v="install"/, "поки ставиться, кнопок нема");
  const nu = settingsAgentHTML({ state: "needs-update" });
  assert.match(nu, /data-v="install"/);
  const er = settingsAgentHTML({ state: "error", adapter: { error: EVIL } });
  assert.match(er, /data-v="install"/);
  assert.doesNotMatch(er, /<img/i, "текст помилки адаптера екранується");
});

test("невідомий стан читається «невідомо», а не падає; стану ще нема — порожньо", () => {
  assert.match(settingsAgentHTML({ state: "weird" }), /data-state="unknown"/);
  assert.equal(settingsAgentHTML(null), "");
  assert.equal(settingsAgentHTML({}), "");
});

test("сторінка налаштувань: розділ «agent» малює рядок середовища під заголовком розділу", () => {
  const h = connPageHTML(view({ runtime: { state: "ready", adapter: { version: "1.2.3" } } }));
  assert.match(h, /<h1 class="th-h" id="cn-title">Режим агента<\/h1>/);
  assert.match(h, /class="set-row"/);
  assert.match(h, /data-th="csec" data-v="agent" aria-current="page"/);
  assert.doesNotMatch(connPageHTML(view({ sec: "app", general: {} })), /data-th="rt"/, "в інших розділах кнопок середовища нема");
});
```

**Edit 3: `tests/settings-model.test.mjs`.**

Find (exactly once):

```js
  assert.deepEqual(SECTIONS, ["space", "mods", "agents", "app", "upd", "keys"]);
```

Replace with:

```js
  assert.deepEqual(SECTIONS, ["space", "mods", "agents", "app", "agent", "upd", "keys"]);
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
  assert.deepEqual(it.map((x) => x.id), ["space", "mods", "agents", "app", "agent", "upd", "keys"]);
  assert.deepEqual(it.map((x) => x.group), ["space", "space", "space", "app", "app", "app", "app"]);
  assert.deepEqual(it.map((x) => x.icon), ["palette", "puzzle", "doc", "desktop", "agent", "refresh", "keyboard"]);
  assert.deepEqual(it.map((x) => x.labelKey),
    ["setSecSpace", "setSecMods", "setSecAgents", "setSecApp", "setSecAgent", "setSecUpd", "setSecKeys"]);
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
export const SECTIONS = ["space", "mods", "agents", "app", "agent", "upd", "keys"];
```

**Edit 8: `app/settings-model.js`.**

Find (exactly once):

```js
  { group: "app", id: "app", icon: "desktop", labelKey: "setSecApp" },
```

Replace with:

```js
  { group: "app", id: "app", icon: "desktop", labelKey: "setSecApp" },
  { group: "app", id: "agent", icon: "agent", labelKey: "setSecAgent" },
```

**Edit 9: `app/agent-views.js`.**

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
  const label = { "not-installed": "agmRtInstall", "needs-update": "agmRtUpdate", error: "agmRtRetry" }[state];
```

Replace with:

```js
  const label = RT_ACTION_KEYS[state];
```

**Append: `app/agent-views.js`.**

```js
/**
 * Розділ «Режим агента» в налаштуваннях (рівень машини: налаштування відкриваються на «Домі», де контролера задачі нема). Той самий стан і ті самі кнопки, що
 * в картці панелі, але в розмітці `.set-row` решти розділів; кнопки несуть `data-th="rt"` (їх клікає `app.js`, поза панеллю агента). Стан ще не прочитано — порожньо.
 */
export function settingsAgentHTML(snap) {
  if (!snap || typeof snap.state !== "string") return "";
  const state = snap.state;
  const adapter = snap.adapter || {};
  const detail = state === "ready" && adapter.version ? adapter.version : state === "error" && adapter.error ? short(adapter.error, 160) : "";
  const label = RT_ACTION_KEYS[state];
  const btn = (v, text, cls) => `<button type="button" class="ctl ${cls}" data-th="rt" data-v="${v}">${esc(text)}</button>`;
  const acts = (label ? btn("install", tr(label), "ctl--pri") : "") + (state === "installing" ? "" : btn("recheck", tr("agmRtRecheck"), "ctl--out"));
  const lead = tr(RUNTIME_KEYS[state] || "agmRtUnknown") + (detail ? ` · ${detail}` : "");
  return `<div class="set-rows"><div class="set-row" data-state="${esc(RUNTIME_KEYS[state] ? state : "unknown")}"><div class="set-row-l"><span class="set-row-t">${esc(tr("agmRtTitle"))}</span>`
    + `<span class="set-row-s" role="status">${esc(lead)}</span></div><div class="set-row-a">${acts}</div></div></div>`;
}
```

**Edit 12: `app/connections-view.js`.**

Find (exactly once):

```js
import { navItems, readSec, trustWaitingOf } from "./settings-model.js";
```

Replace with:

```js
import { navItems, readSec, trustWaitingOf } from "./settings-model.js";
import { settingsAgentHTML } from "./agent-views.js";
```

**Edit 13: `app/connections-view.js`.**

Find (exactly once):

```js
  if (sec === "app") return wrap(generalBodyHTML(v.general));
```

Replace with:

```js
  if (sec === "app") return wrap(generalBodyHTML(v.general));
  if (sec === "agent") return wrap(settingsAgentHTML(v.runtime));
```

Now the glue in `app.js` for Settings (the holder, the load on entry, the section switch, the action case, the view model and the two functions):

**Edit 14: `app/app.js`.**

Find (exactly once):

```js
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
```

Replace with:

```js
const agentsSt = { spaceId: null, data: null, busy: false, seq: 0 };
/* Середовище агента на рівні МАШИНИ: «Режим агента» в налаштуваннях відкривається на «Домі», де контролера задачі (`agm`) нема. `data` — `GET /api/agent/runtime`;
   `timer` — опит встановлення (кожні 2 с, не довше 5 хв). Оголошено ТУТ, бо `connView` читає його з першого `paintHome`. `agmAskSeen` — запити, про які вже був тост. */
const agmRt = { data: null, timer: 0, ticks: 0 };
let agmAskSeen = new Set();
```

**Edit 15: `app/app.js`.**

Find (exactly once):

```js
  loadAgents();
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
```

Replace with:

```js
  loadAgents();
  agmRtLoad(false);   // «Режим агента»: стан середовища перечитується при кожному вході в налаштування
  try {
    const r = await api(`/api/modules?space=${encodeURIComponent(sp.id)}`);
```

**Edit 16: `app/app.js`.**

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

**Edit 17: `app/app.js`.**

Find (exactly once):

```js
agents: agentsSt.data, agentsBusy: agentsSt.busy,
  general:
```

Replace with:

```js
agents: agentsSt.data, agentsBusy: agentsSt.busy, runtime: agmRt.data,
  general:
```

**Edit 18: `app/app.js`.**

Find (exactly once):

```js
/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`;
```

Replace with:

```js
/** Середовище агента для налаштувань (`fresh` — без кешу сервера). Поки воно `installing`, стан перечитується кожні 2 с: до іншого стану, 5 хвилин, закриття налаштувань. */
async function agmRtLoad(fresh) {
  try { agmRt.data = await agmClient.machineGet(fresh ? 'runtime?fresh=1' : 'runtime'); } catch (e) { return; }
  repaintSettingsSec('agent');
  if (agmRt.data?.state !== 'installing' || agmRt.timer) return;
  agmRt.ticks = 0;
  agmRt.timer = setInterval(async () => {
    agmRt.ticks += 1;
    try { agmRt.data = await agmClient.machineGet('runtime?fresh=1'); } catch (e) { /* лишаємо попередній знімок */ }
    repaintSettingsSec('agent');
    if (agmRt.data?.state !== 'installing' || agmRt.ticks >= 150 || !connOpen()) { clearInterval(agmRt.timer); agmRt.timer = 0; }
  }, 2000);
}
/** `data-th="rt"`: «Встановити / Оновити / Повторити» (`runtime/install` лише стартує потік, далі опит) і «Перевірити знову». */
async function agmRtAction(v) {
  if (v === 'install') {
    try { await agmClient.machinePost('runtime/install', {}); } catch (e) { toast(t('agmErrGeneric')); }
    await agmRtLoad(true);
  } else if (v === 'recheck') await agmRtLoad(true);
}

/** Кнопки розділу «AGENTS.md» (`data-th="ag"`, `data-v`;
```

- [ ] **Step 4: Run them and watch them pass**

Run: `node --check app/app.js && node --test tests/agent-settings.test.mjs tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-views.test.mjs`

Expected: no syntax error; all tests pass (the panel's runtime card still passes after the shared action map).

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" settings-section-missing settings-nav-item-missing settings-view-section-empty views-settings-no-install views-settings-recheck-while-installing views-settings-detail-unescaped views-rt-update-action-missing
```

Expected: every line says `killed`, no `ORPHAN` line. A line `SURVIVED` means a missing test: add the test, never weaken the mutation.

- [ ] **Step: Commit**

```bash
git add -- app/settings-model.js app/agent-views.js app/connections-view.js app/app.js tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-settings.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): «Режим агента» screen in Settings with install polling" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/settings-model.js app/agent-views.js app/connections-view.js app/app.js tests/settings-model.test.mjs tests/connections-view.test.mjs tests/connections-wiring.test.mjs tests/agent-settings.test.mjs
```

## Task 3: Background ask toast and queue texts that came back (pure parts)

**Why.** `askToasts(asks, current, seen)` decides which questions deserve a toast: not the current task's (its card is in the panel), each question once (a question that disappears is forgotten, so the next one of that task toasts again), keyed by space/task/request because task ids repeat across spaces, tolerant of garbage. The runner's `waiting` beat already lights the tab dot, so only the toast is added (F11). `stashBack`/`takeBack` keep the queue texts that `update-stop` returns (`back: [{space, task, text}]`) in `localStorage` — the page reloads after an update, so a variable in memory would lose them — and hand each task its own text once; `agm.prefill(text)` puts it into the composer before whatever is typed.

**Files:** Modify `app/agent-chat-model.js`, `app/agent-mode.js`, `tests/agent-mode.test.mjs`; Create `tests/agent-asks-back.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the failing tests**


Create `tests/agent-asks-back.test.mjs`:

```js
// Тост про запит у фонові задачі й тексти черги, що повертаються після «Зупинити й оновити» (A4): чисті функції моделі чату.
import assert from "node:assert/strict";
import test from "node:test";
import { askToasts, stashBack, takeBack } from "../app/agent-chat-model.js";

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

test("тексти черги: складаються по задачах, забираються лише своєю задачею, порожні відкидаються", () => {
  let raw = stashBack(null, [{ space: "s", task: "t1", text: "перше" }, { space: "s", task: "t2", text: "інше" }, { space: "s", task: "t3", text: "  " }]);
  raw = stashBack(raw, [{ space: "s", task: "t1", text: "друге" }]);
  const a = takeBack(raw, "s", "t1");
  assert.equal(a.text, "перше\nдруге");
  const b = takeBack(a.rest, "s", "t2");
  assert.equal(b.text, "інше");
  assert.equal(b.rest, null, "нічого не лишилось — ключ зі сховища прибирається");
  assert.equal(takeBack(raw, "x", "t1").text, "", "чужий простір із тим самим id задачі нічого не забирає");
});

test("тексти черги: зіпсований вміст сховища не валить", () => {
  assert.equal(takeBack("{not json", "s", "t").text, "");
  assert.equal(takeBack("42", "s", "t").text, "");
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

- [ ] **Step 2: Run them and watch them fail**

Run: `node --test tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs`

Expected: FAIL (`askToasts` is not exported; `prefill` is not a function).

- [ ] **Step 3: Implement**

**Append: `app/agent-chat-model.js`.**

```js
/**
 * Тост про запит у ФОНОВІЙ задачі: `{fresh, seen}`. `fresh` — запити не з поточної задачі, яких ще не показували (`seen` — ключі минулого виклику);
 * `seen` — ключі, що лишились у списку (запит, що зник, забувається, тож новий запит тієї ж задачі знову дасть тост). Ключ — простір/задача/запит:
 * ідентифікатори задач повторюються між просторами.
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

/** Ключ сховища для текстів черги, що не пішли (`update-stop` → `back`): сторінка після оновлення перезавантажується, тож змінна в памʼяті тексти б втратила. */
export const BACK_KEY = "deai.agentBack";

/** Дописати `back` (`[{space, task, text}]`) до збереженого; той самий простір і задача — тексти йдуть підряд. Повертає рядок для сховища. */
export function stashBack(raw, back) {
  let list = [];
  try { list = JSON.parse(raw || "[]"); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  for (const b of arr(back)) {
    if (!b || typeof b.text !== "string" || !b.text.trim()) continue;
    const at = list.find((x) => x && x.space === b.space && x.task === b.task);
    if (at) at.text = `${at.text}\n${b.text}`;
    else list.push({ space: String(b.space || ""), task: String(b.task || ""), text: b.text });
  }
  return JSON.stringify(list);
}

/** Забрати текст ЦІЄЇ задачі зі збереженого: `{text, rest}` (`rest` — рядок для сховища без неї, `null` — нічого не лишилось). */
export function takeBack(raw, space, task) {
  let list = [];
  try { list = JSON.parse(raw || "[]"); } catch { list = []; }
  if (!Array.isArray(list)) list = [];
  const mine = list.filter((x) => x && x.space === space && x.task === task);
  const rest = list.filter((x) => !(x && x.space === space && x.task === task));
  return { text: mine.map((x) => x.text).join("\n"), rest: rest.length ? JSON.stringify(rest) : null };
}
```

**Edit 21: `app/agent-mode.js`.**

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

- [ ] **Step 4: Run them and watch them pass**

Run: `node --test tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs tests/agent-chat-model.test.mjs`

Expected: all tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" model-ask-toast-includes-current model-ask-toast-repeats model-ask-toast-key-ignores-space model-ask-toast-garbage-crashes model-back-not-removed-after-take model-back-other-space-taken model-back-empty-kept model-back-not-joined mode-prefill-after-typed mode-prefill-no-repaint
```

Expected: every line says `killed`, no `ORPHAN` line. A line `SURVIVED` means a missing test: add the test, never weaken the mutation.

- [ ] **Step: Commit**

```bash
git add -- app/agent-chat-model.js app/agent-mode.js tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): background ask toast rule and returned queue texts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent-mode.js tests/agent-asks-back.test.mjs tests/agent-mode.test.mjs
```

## Task 4: Update blocked by agents (model and view)

**Why (F14).** The updater reports only `busy` when the sensor (`_update_busy`) says agents work; it cannot say why. The dialog therefore asks `GET /api/agent/runtime` (`busy` = running turns plus queue) and maps `busy` to its own code `agents` (`effectiveBlocked`) — a code of the DIALOG, deliberately not in `KNOWN_CODES`, which mirrors the server contract. For `agents` the dialog shows the reason and replaces the dead «Оновити» by two actions. `idleStep` is the poll step after «Оновити, коли агенти закінчать» once the dialog is closed: a new `boot` means the new process is up (reload), 30 minutes without it means give up. The apply itself is done by the SERVER: `update-when-idle` runs it when no turn and no queue is left, `update-stop` cancels the turns first and returns the queue texts as `back`.

**Files:** Modify `app/update-model.js`, `app/update-view.js`; Create `tests/agent-update-busy.test.mjs` (the app.js wiring test is appended in Task 5).

**Dedicated reviewer:** yes — the stop-and-update path stops working agents.

- [ ] **Step 1: Write the failing test**


Create `tests/agent-update-busy.test.mjs`:

```js
// Оновлення, що стоїть на працюючих агентах (A4): код діалогу `agents`, дві дії замість глухої «Оновити», крок опиту після відкладеного оновлення.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DICT, setLang } from "../app/i18n.js";
import { AGENTS_CODE, IDLE_WAIT_MS, KNOWN_CODES, blockedHelp, effectiveBlocked, idleStep } from "../app/update-model.js";
import { updateDialogHTML } from "../app/update-view.js";

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const appJs = readFileSync(path.join(APP, "app.js"), "utf8");
test.beforeEach(() => setLang("uk"));

test("`busy` від сервера стає кодом `agents` лише коли працюють агенти; інші коди й інше `busy` — як є", () => {
  assert.equal(effectiveBlocked("busy", true), AGENTS_CODE);
  assert.equal(effectiveBlocked("busy", false), "busy");
  assert.equal(effectiveBlocked("dirty", true), "dirty", "інша причина не підміняється");
  assert.equal(effectiveBlocked(null, true), null);
  assert.ok(!KNOWN_CODES.includes(AGENTS_CODE), "це код діалогу, не контракту сервера");
});

test("довідка до `agents`: свій ключ у обох словниках, без команди", () => {
  const h = blockedHelp(AGENTS_CODE, "0.2.0");
  assert.deepEqual([h.key, h.command], ["upAgents_why", undefined]);
  for (const lang of ["uk", "en"]) for (const k of ["upAgents_why", "upAgents_idle", "upAgents_stop", "upAgents_waiting", "agmAskElsewhere", "agmAskGo"]) assert.ok(DICT[lang][k] !== undefined, `${lang}.${k}`);
});

test("діалог при `agents`: дві дії, глуха «Оновити» ховається; при звичайному `busy` і без блоку дій нема", () => {
  const h = updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked: AGENTS_CODE });
  assert.match(h, /data-up-act="stop"[^>]*>Зупинити й оновити</);
  assert.match(h, /data-up-act="idle"[^>]*>Оновити, коли закінчать</);
  assert.match(h, /data-a="ok"[^>]*hidden/, "«Оновити» не показується: замість неї дві дії");
  assert.match(h, /Працюють агенти/);
  for (const blocked of ["busy", null, "dirty"]) assert.doesNotMatch(updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked }), /data-up-act/, String(blocked));
  assert.doesNotMatch(updateDialogHTML({ current: "0.1.0", latest: "0.2.0", blocked: AGENTS_CODE, restartFailed: true }), /data-up-act/, "після невдалого перезапуску лишається лише порада");
});

test("крок опиту після відкладеного оновлення: новий boot — перезавантаження, дедлайн — відмова, інакше чекаємо", () => {
  const ctx = (now) => ({ prevBoot: "a", startedAt: 0, now });
  assert.equal(idleStep(ctx(1000), { ok: true, boot: "b" }), "reload");
  assert.equal(idleStep(ctx(1000), { ok: true, boot: "a" }), "wait", "той самий процес");
  assert.equal(idleStep(ctx(1000), { ok: false }), "wait", "сервер лежить: рестарт іде");
  assert.equal(idleStep(ctx(1000), null), "wait");
  assert.equal(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "a" }), "give-up");
  assert.equal(idleStep(ctx(IDLE_WAIT_MS + 1), { ok: true, boot: "b" }), "reload", "новий процес важливіший за дедлайн");
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-update-busy.test.mjs`

Expected: FAIL (`AGENTS_CODE` is not exported).

- [ ] **Step 3: Implement**

**Edit 22: `app/update-model.js`.**

Find (exactly once):

```js
/** Ключ словника для коду відмови. Невідомий код
```

Replace with:

```js
/**
 * Оновлення стоїть, бо працюють агенти режиму «Тут». Сервер каже лише `busy` (датчик знає причину, оновлювач — ні), тому діалог питає `GET /api/agent/runtime`
 * (`busy` — скільки ходів і черг) і підміняє код сам. Це код ДІАЛОГУ, не контракту сервера: у `KNOWN_CODES` його нема.
 */
export const AGENTS_CODE = "agents";
export const effectiveBlocked = (blocked, agentsBusy) => (blocked === "busy" && agentsBusy === true ? AGENTS_CODE : blocked);

/** Скільки чекати, поки агенти закінчать, перш ніж облишити («Оновити, коли закінчать»): 30 хвилин. */
export const IDLE_WAIT_MS = 30 * 60 * 1000;
/**
 * Крок опиту після «Оновити, коли агенти закінчать» (діалог уже закрито). `ctx = {prevBoot, startedAt, now}`; `o` — що вийшло з `GET /api/update`:
 * `{ok:false}` (сервер лежить: рестарт саме йде) або `{ok:true, boot}`. Новий `boot` → `reload`; дедлайн → `give-up`; інакше `wait`.
 */
export function idleStep(ctx, o) {
  const resp = o && o.ok === true ? o : null;
  if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return "reload";
  if (ctx.now - ctx.startedAt > IDLE_WAIT_MS) return "give-up";
  return "wait";
}

/** Ключ словника для коду відмови. Невідомий код
```

**Edit 23: `app/update-model.js`.**

Find (exactly once):

```js
  const c = typeof code === "string" ? code : "";
  const out = { key: codeKey(c)
```

Replace with:

```js
  const c = typeof code === "string" ? code : "";
  if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE };
  const out = { key: codeKey(c)
```

**Edit 24: `app/update-view.js`.**

Find (exactly once):

```js
import { blockedHelp, notesReasonClass, notesToBlocks } from "./update-model.js";
```

Replace with:

```js
import { AGENTS_CODE, blockedHelp, notesReasonClass, notesToBlocks } from "./update-model.js";
```

**Edit 25: `app/update-view.js`.**

Find (exactly once):

```js
  const off = !!(help || restart || x.applying);
```

Replace with:

```js
  /* Агенти режиму «Тут» ще працюють: «Оновити» глуха, замість неї дві дії (`data-up-act`; їх клікає `openUpdateDialog`). */
  const agents = help && help.code === AGENTS_CODE && !restart && !x.applying;
  const off = !!(help || restart || x.applying);
```

**Edit 26: `app/update-view.js`.**

Find (exactly once):

```js
      <button type="submit" data-a="ok"${off ? " disabled" : ""}${restart ? " hidden" : ""}${off && !x.applying ? ' aria-describedby="up-why"' : ""}>${esc(t(x.applying ? "upApplying" : "upApply"))}</button>
```

Replace with:

```js
      ${agents ? `<button type="submit" data-up-act="stop">${esc(t("upAgents_stop"))}</button><button type="submit" data-up-act="idle">${esc(t("upAgents_idle"))}</button>` : ""}
      <button type="submit" data-a="ok"${off ? " disabled" : ""}${restart || agents ? " hidden" : ""}${off && !x.applying ? ' aria-describedby="up-why"' : ""}>${esc(t(x.applying ? "upApplying" : "upApply"))}</button>
```

- [ ] **Step 4: Run it and the existing update tests**

Run: `node --test tests/agent-update-busy.test.mjs tests/update-model.test.mjs`

Expected: all tests pass (the server-contract guard `KNOWN_CODES` is unchanged).

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" update-agents-code-always update-agents-help-missing update-idle-never-reloads update-idle-no-deadline update-view-agent-buttons-missing update-view-ok-stays-visible update-view-agents-with-restart-failed
```

Expected: every line says `killed`, no `ORPHAN` line. A line `SURVIVED` means a missing test: add the test, never weaken the mutation.

- [ ] **Step: Commit**

```bash
git add -- app/update-model.js app/update-view.js tests/agent-update-busy.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): the update dialog offers to wait for or stop working agents" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/update-model.js app/update-view.js tests/agent-update-busy.test.mjs
```

## Task 5: `app.js` glue for the ask toast, the update dialog and the returned texts

**Why.** Everything here has a pure rule from Tasks 3–4; the glue is thin:
- `pollAgentAsks` runs on the island's existing 5 s interval and on `visibilitychange`, only when the window is visible and more than one tab is open (with a single tab no background task exists, and the poll would create the agent node for nothing). It dedupes with `askToasts`, takes the task title from `tabs`, and offers «Перейти» (`BAR_ACTIONS.tab`) only for a task of the current space. It lives next to `pollClaudeAll` but is separate, because that function returns early without tabs or on an unchanged snapshot (F11).
- The update dialog asks `runtime` when the answer is a bare `busy`, shows the two actions, and on a click runs `agentsUpdate`: a fresh boot id first (no request without it), then the route. If nothing works any more the normal wait for the new process follows; if agents still work the dialog closes with a toast and `watchIdleUpdate` waits (3 s steps, `idleStep`) and reloads the page when the new process is up. For `stop` the returned texts go to the store before anything else happens.
- `agmEnsure` applies the stored text of the task being opened right after `init`.

**Files:** Modify `app/app.js`, `tests/agent-update-busy.test.mjs`.

**Dedicated reviewer:** yes — the dialog stops processes and the page reloads itself.

- [ ] **Step 1: Write the failing wiring test** (appended to the Task 4 file)


**Append: `tests/agent-update-busy.test.mjs`.**

```js
test("проводка в app.js: діалог питає `runtime`, дві дії йдуть маршрутами оновлення, тексти черги — у сховище", () => {
  assert.match(appJs, /info\.blocked === 'busy'[^\n]*machineGet\('runtime'\)/);
  assert.match(appJs, /machinePost\(kind === 'stop' \? 'update-stop' : 'update-when-idle', \{\}\)/);
  assert.match(appJs, /if \(kind === 'stop'\)[^\n]*stashBack\(/);
  assert.match(appJs, /agmApplyBack\(agm\)/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node --test tests/agent-update-busy.test.mjs`

Expected: FAIL in `проводка в app.js` (none of the wiring exists yet).

- [ ] **Step 3: Implement** (in this order)

**Edit 27: `app/app.js`.**

Find (exactly once):

```js
  RESTART_POLL_MS, UPDATE_POLL_MS, blockedHelp, bootBefore, codeOfBody, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
```

Replace with:

```js
  RESTART_POLL_MS, UPDATE_POLL_MS, blockedHelp, bootBefore, codeOfBody, effectiveBlocked, idleStep, nextUpdateInfo, pillModel, waitRestart,
} from './update-model.js';
```

**Edit 28: `app/app.js`.**

Find (exactly once):

```js
import { createAgentMode } from './agent-mode.js';
```

Replace with:

```js
import { createAgentMode } from './agent-mode.js';
import { BACK_KEY, askToasts, stashBack, takeBack } from './agent-chat-model.js';
```

**Edit 29: `app/app.js`.**

Find (exactly once):

```js
setInterval(pollClaudeAll, CLAUDE_EVERY_MS);
```

Replace with:

```js
setInterval(pollClaudeAll, CLAUDE_EVERY_MS);
setInterval(pollAgentAsks, CLAUDE_EVERY_MS);
```

**Edit 30: `app/app.js`.**

Find (exactly once):

```js
  if (document.visibilityState === 'visible') { paintClaude(true); pollClaude(); pollClaudeAll(); pollTabNews(); }
```

Replace with:

```js
  if (document.visibilityState === 'visible') { paintClaude(true); pollClaude(); pollClaudeAll(); pollTabNews(); pollAgentAsks(); }
```

**Edit 31: `app/app.js`.**

Find (exactly once):

```js
/* Нові командні на ІНШИХ вкладках (поправка 17)
```

Replace with:

```js
/* Запити агента режиму «Тут» у ФОНОВИХ задачах (дозвіл чи питання чекають, поки дизайнер в іншій): ОДИН тост на запит. Крапку на вкладці вже світить серцебиття ходу
   `waiting`, тож тут лише тост; `pollClaudeAll` для цього не годиться (виходить рано без вкладок і зі збігом знімка). Лише коли вікно видиме й вкладок більше однієї (інакше
   фонових задач нема, а запит створив би вузол агента даремно). Текст запиту в тост не йде: лише назва задачі. «Перейти» — лише для задач цього ж простору. */
async function pollAgentAsks() {
  if (document.visibilityState !== 'visible' || tabs.length < 2) return;
  let r;
  try { r = await agmClient.machineGet('asks'); } catch (e) { return; }
  const sp = spaceNow()?.id ?? '';
  const out = askToasts(r?.asks, { space: sp, task: currentTaskId }, agmAskSeen);
  agmAskSeen = out.seen;
  for (const a of out.fresh) {
    const title = tabs.find((x) => x.id === a.task && (x.space ?? '') === a.space)?.title || a.task;
    toast(t('agmAskElsewhere', title), a.space === sp ? { action: { label: t('agmAskGo'), run: () => BAR_ACTIONS.tab(a.task) } } : {});
  }
}
/* Нові командні на ІНШИХ вкладках (поправка 17)
```

**Edit 32: `app/app.js`.**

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
/** Тексти черги, що не пішли («Зупинити й оновити»), чекають у сховищі до відкриття СВОЄЇ задачі: тоді лягають у поле й зі сховища зникають. */
function agmApplyBack(ctl) {
  let raw = null;
  try { raw = localStorage.getItem(BACK_KEY); } catch (e) { return; }
  const got = takeBack(raw, spaceNow()?.id ?? '', currentTaskId);
  if (!got.text) return;
  ctl.prefill(got.text);
  try { if (got.rest) localStorage.setItem(BACK_KEY, got.rest); else localStorage.removeItem(BACK_KEY); } catch (e) { /* без сховища текст лишиться в полі */ }
}
```

**Edit 33: `app/app.js`.**

Find (exactly once):

```js
    await askForm(() => updateDialogHTML({
      current: info.current, latest: info.latest, blocked: info.blocked, state: info.state, reason: info.reason,
```

Replace with:

```js
    /* Оновлення стоїть на голому `busy`: коли це агенти режиму «Тут», діалог пропонує «Оновити, коли закінчать» і «Зупинити й оновити» замість глухої відмови. */
    let agentsBusy = false;
    if (info.blocked === 'busy') { try { agentsBusy = (await agmClient.machineGet('runtime')).busy > 0; } catch (e) { agentsBusy = false; } }
    const blockedNow = effectiveBlocked(info.blocked, agentsBusy);
    let agentsAct = '';
    await askForm(() => updateDialogHTML({
      current: info.current, latest: info.latest, blocked: blockedNow, state: info.state, reason: info.reason,
```

**Edit 34: `app/app.js`.**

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

**Edit 35: `app/app.js`.**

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

**Edit 36: `app/app.js`.**

Find (exactly once):

```js
/** Чекає, поки піднімається НОВИЙ процес сервера
```

Replace with:

```js
/**
 * «Зупинити й оновити» (`stop`) / «Оновити, коли агенти закінчать» (`idle`). Сервер сам застосує оновлення, щойно не лишиться ходів і черги (`update-stop` ще й знімає їх, а тексти
 * черги, що не пішли, вертає в `back`: вони чекають у сховищі до відкриття СВОЇХ задач). Агентів уже нема → звичайне очікування нового процесу; ще є → діалог закривається з тостом,
 * а `watchIdleUpdate` перезавантажить сторінку, щойно піднімається новий процес. Повертає текст помилки (діалог лишається) або `undefined`.
 */
async function agentsUpdate(kind, info, status) {
  const prevBoot = bootBefore(await fetchUpdate());
  if (!prevBoot) return t('upErrNoAnswer');
  let r;
  try { r = await agmClient.machinePost(kind === 'stop' ? 'update-stop' : 'update-when-idle', {}); } catch (e) { return t('upErrNoAnswer'); }
  if (kind === 'stop') { try { localStorage.setItem(BACK_KEY, stashBack(localStorage.getItem(BACK_KEY), r?.back)); } catch (e) { /* без сховища тексти лишились б лише в діалозі */ } }
  if (r?.waiting) { watchIdleUpdate(prevBoot); toast(t('upAgents_waiting')); return undefined; }
  status(t('upApplying'));
  const step = await waitForRestart(prevBoot, info.latest);
  status('');
  if (step === 'done') { status(t('upDone')); location.reload(); return undefined; }
  return t(step === 'manual' ? 'upRestartManual' : 'upRestartLost');
}
let idleWatching = false;
/** Опит після «Оновити, коли агенти закінчать»: кожні 3 с, не довше 30 хв (`idleStep`). Новий процес сервера → перезавантаження сторінки. */
async function watchIdleUpdate(prevBoot) {
  if (idleWatching) return;
  idleWatching = true;
  const startedAt = Date.now();
  try {
    for (;;) {
      await new Promise((res) => setTimeout(res, 3000));
      const u = await fetchUpdate();
      const step = idleStep({ prevBoot, startedAt, now: Date.now() }, u ? { ok: true, boot: u.boot } : { ok: false });
      if (step === 'reload') { location.reload(); return; }
      if (step === 'give-up') { toast(t('upRestartLost')); return; }
    }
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
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): shell glue for the ask toast, the update dialog and returned texts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/agent-update-busy.test.mjs
```

## Task 6: The full live suite (spec A9, F17)

**Why.** Each test boots its own isolated machine with the fake agent and drives the real shell. Two new scenarios: `hold_5s` (the turn ends by itself after 5 s — time for the «agent» to close a pin through the real MCP server) and `hold_cancel` (the turn waits for `session/cancel`).
1. A batch of two pins → send → results per pin: the pin the agent closed through MCP is `resolved` in the task's comments, the other comes back with «Повторити».
2. Stop beside send; «Зупинено»; «Працює…» gone.
3. Crash: card, «Перезапустити», card gone.
4. Runtime missing (no seam): «Тут» disabled; the Settings row; with the way already «Тут» the panel shows the runtime card and send is disabled; the section is remembered and loads on entry.
5. Three tasks run, the 4th waits («Чекає вільного місця») and starts by itself after one is cancelled.
6. A question in a background task: no polling with one tab; one toast with «Перейти»; no repeat.
7. An external agent's beat (real MCP `heartbeat`) → the warning at the send button.
8. «Зовні» mid-turn keeps the turn alive; «Тут» shows it working.
9. Deleting a task with a running turn: the answer is `ok`, no fake agent child remains.
10. The update dialog with working agents (the answer of `GET /api/update` stubbed AFTER the shell loaded; a request interceptor present during navigation would strip the token): «Оновити, коли закінчать» posts `update-when-idle`, closes the dialog with a toast and does not stop the turn.
11. «Зупинити й оновити» posts `update-stop`; the queue text waits in the store and lands in the composer of its task after a reload.
12. Settings install polling: `runtime` stubbed as `installing`, then `ready`; no buttons while installing; the row updates by itself.

**Files:** Create `tests/fixtures/acp/scenarios/hold_5s.ndjson`, `tests/fixtures/acp/scenarios/hold_cancel.ndjson`, `tests/live/agent-flows.test.mjs`.

**Dedicated reviewer:** no.

- [ ] **Step 1: Write the scenarios and the tests**


Create `tests/fixtures/acp/scenarios/hold_5s.ndjson`:

```json
# хід триває 5 с і закінчується сам: за цей час тест (агент) закриває пін через MCP
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"sleep": 5},
  {"notify": {"method": "session/update", "params": {"sessionId": "<SID>", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "Done."}, "messageId": "msg_01"}}}},
  {"reply": {"stopReason": "end_turn"}}
]}
```

Create `tests/fixtures/acp/scenarios/hold_cancel.ndjson`:

```json
# хід триває, доки клієнт не скасує його (кнопка «Зупинити», оновлення, видалення задачі)
{"include": "handshake"}
{"on": "session/prompt", "do": [
  {"wait": "session/cancel"},
  {"reply": {"stopReason": "cancelled"}}
]}
```

Create `tests/live/agent-flows.test.mjs`:

```js
/**
 * Режим агента «Тут» (A4): наскрізні сценарії спеки A9 проти ПІДРОБНОГО ACP-агента: жодного справжнього `claude`, адаптера чи мережі. Кожен тест піднімає свою ізольовану
 * машину (`boot` з `_agent-kit.mjs`: тимчасові `HOME` і `DEAI_HOME`, порти 42000+; ні 8765, ні 4317, ні справжній `~/.deai`).
 *   1 пачка → відправка → результати → пін закрито на макеті (агент закриває його через MCP, поки хід іде)
 *   2 «Зупинити»: хід скасовано, у чаті «Зупинено»
 *   3 збій адаптера: картка «Перезапустити», після неї чат живий
 *   4 середовище не встановлено: «Тут» вимкнено, у налаштуваннях рядок «Режим агента» з кнопкою, у панелі (спосіб уже «Тут») картка; відправка вимкнена
 *   5 чергa: три задачі працюють, четвертий хід чекає вільного місця й стартує сам, щойно один закінчився
 *   6 запит у фоновій задачі: один тост із «Перейти», без повтору
 *   7 агент у вікні дизайнера (удар MCP) → попередження біля кнопки відправки
 *   8 перемикання способу під час ходу: хід доходить до кінця, «Тут» повертає працюючий чат
 *   9 видалення задачі з ходом, що йде: нащадків підробного агента не лишається
 *  10 оновлення стоїть на агентах: «Оновити, коли закінчать» закриває діалог з тостом і ходу не зупиняє
 *  11 «Зупинити й оновити»: хід зупинено, текст черги, що не пішов, чекає в сховищі до відкриття своєї задачі
 *  12 налаштування: поки середовище `installing`, рядок без кнопок і сам оновлюється кожні 2 с до `ready` (інсталяцію з мережі тест не запускає: відповідь `runtime` підмінено)
 * Оновлення в тестах 10–11 ніколи не застосовується: сервер ізольований, а `apply` без шва `DEAI_UPDATE_TEST_APPLY` відмовляє; відповідь `GET /api/update` підміняє `page.route`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai, stop, waitBarReady } from "./_spaces-kit.mjs";
import { P, ROOT, addPin, batchOf, boot as bootKit, field, goTask, openInside, persisted, send } from "./_agent-kit.mjs";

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

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });
guardRealDeai();
const boot = (...a) => bootKit(browser, ...a);

const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
/** Виклик інструмента справжнього `bin/deai-mcp.py` (stdio) — так агент закриває пін чи подає удар; порт канваса — з `canvas.json` цієї «машини». */
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome };
  delete env.DEAI_PORT;
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split("\n").map((l) => JSON.parse(l)).find((l) => l.id === 2).result;
}
/** Піни задачі, як їх тримає сервер (`GET local-comments`): стан на макеті. */
const pinsOf = async (page, task = "t1") => page.evaluate(async (t) => {
  const j = await (await fetch(`/t/${t}/api/local-comments`, { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json();
  return Array.isArray(j) ? j : j.comments ?? [];
}, task);
/** Запит маршруту агента ЗІ СТОРІНКИ (токен UI з мети оболонки): так само, як це робить сама панель. */
const api = (page, task, method, route, body) => page.evaluate(async ([t, m, r, b]) => {
  const res = await fetch(t ? `/t/${t}/api/agent/${r}` : `/api/agent/${r}`, { method: m, headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "", ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined });
  return res.json();
}, [task, method, route, body ?? null]);
const kids = (server) => spawnSync("ps", ["-axo", "pid=,ppid=,command="], { encoding: "utf8" }).stdout.split("\n")
  .filter((l) => l.includes("fake_agent.py") && l.trim().split(/\s+/)[1] === String(server.child.pid));
const typeAndSend = async (page, text) => { await field(page).fill(text); await send(page).click(); };
const working = (page) => page.locator(`${P} .agc-work`);

test("1: пачка з двох пінів → відправка → результати по пінах → закритий агентом пін закритий на макеті, незакритий вертається з «Повторити»", async (t) => {
  const { server, page } = await boot(t, RESULTS_PORT_BASE, "hold_5s");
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
  await page.waitForSelector(`${P} .agc-res--done`, { timeout: 30000 });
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
  const { page } = await boot(t, STOP_PORT_BASE, "hold_cancel");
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

test("4: середовище не встановлено — «Тут» вимкнено; у налаштуваннях «Режим агента» з кнопкою; коли спосіб уже «Тут», у панелі картка, а відправка вимкнена", async (t) => {
  const { server, page } = await boot(t, MISSING_PORT_BASE, null);
  await page.locator(".ds-island__counter").click();
  await page.waitForSelector(`${P}:not([hidden]) [data-agm="ways"]`);
  assert.equal(await page.locator(`${P} [data-agm="ways"] [data-value="inside"]`).isDisabled(), true, "«Тут» вимкнено, поки середовище не готове");
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  const row = page.locator(".set-main .set-row[data-state]");
  await row.waitFor({ timeout: 15000 });
  assert.notEqual(await row.getAttribute("data-state"), "ready");
  await row.locator('[data-th="rt"][data-v="recheck"]').waitFor();
  const way = await api(page, null, "POST", "way", { space: "studio", way: "inside" });          // спосіб «Тут» міг лишитись із часів, коли середовище було готове
  assert.equal(way.way, "inside");
  await page.goto(`${server.url}/app/`);                                                           // нова оболонка: контролер читає спосіб «Тут»
  await waitBarReady(page, 15000);
  await page.locator(".ds-island__counter").click();
  await page.waitForSelector(`${P} .agc-rt[data-state]`, { timeout: 20000 });
  assert.notEqual(await page.locator(`${P} .agc-rt`).getAttribute("data-state"), "ready");
  assert.equal(await send(page).isDisabled(), true, "відправка вимкнена");
  assert.equal(kids(server).length, 0, "адаптер не стартував");
  await page.click('[data-act="settings"]');                                                       // розділ памʼятається: рядок середовища читається при самому вході, без кліку по навігації
  await page.locator(".set-main .set-row[data-state]").waitFor({ timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("5: три задачі працюють, четвертий хід чекає вільного місця («Чекає вільного місця») і стартує сам, щойно одна закінчилась", async (t) => {
  const { page } = await boot(t, SLOTS_PORT_BASE, "hold_cancel", ["t1", "t2", "t3", "t4"]);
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

test("6: запит у фоновій задачі — один тост із «Перейти»; без повтору; «Перейти» веде до задачі із запитом", async (t) => {
  const { page } = await boot(t, ASKS_PORT_BASE, "permission", ["t1", "t2"]);
  const polled = [];
  page.on("request", (r) => { if (/\/api\/agent\/asks/.test(r.url())) polled.push(r.url()); });
  await openInside(page);
  await page.waitForTimeout(6500);                                                                 // довше за період опиту (5 с)
  assert.equal(polled.length, 0, "одна вкладка — фонових задач нема, опит запитів не йде (і вузол агента не створюється даремно)");
  await typeAndSend(page, "дай команду");
  await page.waitForSelector(`${P} .agc-card--perm`, { timeout: 25000 });
  await page.waitForFunction(async () => (await (await fetch("/api/agent/asks", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json()).asks.length > 0, null, { timeout: 25000 });
  await goTask(page, "t2");
  const toast = page.locator("#cv-toast.show");
  await toast.waitFor({ timeout: 20000 });
  assert.match(await toast.textContent(), /Агент чекає відповіді в задачі «Задача t1»/);
  assert.equal(await toast.locator("[data-act='undo']").textContent(), "Перейти");
  await toast.locator("[data-act='undo']").click();
  await page.waitForFunction(() => document.querySelector("#tabs [data-act='tab'][data-val='t1'][aria-selected='true'], #tabs [data-act='tab'][data-val='t1'].on, #tabs [data-act='tab'][data-val='t1'][aria-current]") !== null, null, { timeout: 20000 });
  await page.waitForTimeout(13000);                                                                // два опити поспіль: той самий запит удруге тосту не дає
  assert.equal(await page.locator("#cv-toast.show").count(), 0);
  assert.deepEqual(page.__errors, []);
});

test("7: агент у вікні дизайнера (удар MCP) — біля кнопки відправки з'являється попередження, а хід не блокується", async (t) => {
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

test("8: «Зовні» під час ходу не зупиняє його; повернення в «Тут» показує працюючий чат", async (t) => {
  const { page } = await boot(t, MIDWAY_PORT_BASE, "hold_cancel");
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

test("9: видалення задачі з ходом, що йде — хід зупинено, нащадків підробного агента не лишилось, відповідь успішна", async (t) => {
  const { server, page } = await boot(t, DELETE_PORT_BASE, "hold_cancel", ["t1", "t2"]);
  await openInside(page);
  await typeAndSend(page, "працюй");
  await working(page).waitFor({ timeout: 20000 });
  assert.equal(kids(server).length, 1, "адаптер працює");
  const del = await page.evaluate(async () => (await fetch("/api/task-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "t1" }) })).json());
  assert.equal(del.ok, true, JSON.stringify(del));
  const until = Date.now() + 15000;
  while (kids(server).length && Date.now() < until) await new Promise((r) => setTimeout(r, 250));
  assert.equal(kids(server).length, 0, "після видалення задачі її агента нема");
});

/** `GET /api/update` з підміненою відповіддю: нова версія є, а блокує оновлення лише `busy` (справжній сервер у цій теці заблокований git-станом раніше). */
const stubUpdate = (page) => page.route("**/api/update", (route) => (route.request().method() === "GET"
  ? route.fulfill({ json: { ok: true, current: "0.43.1", latest: "99.0.0", available: true, state: "ok", reason: "", checked_at: 1760000000, blocked: "busy", boot: "stub-boot", restart_failed: false } })
  : route.continue()));
async function openUpdate(page) {
  await stubUpdate(page);                                                                          // ПІСЛЯ завантаження оболонки: з перехопленням запитів навігація втрачає токен UI
  await page.evaluate(() => window.__dcWhatsNewCheck());                                           // той самий опит оновлення, що й на старті
  await page.waitForSelector("#tabs .upd-pill", { timeout: 20000 });
  await page.click("#tabs .upd-pill");
  const form = page.locator(".cv-ask-pop form.up");
  await form.waitFor({ timeout: 15000 });
  return form;
}

test("10: оновлення стоїть на агентах — «Оновити, коли закінчать» закриває діалог з тостом, хід не зупинено", async (t) => {
  const { page } = await boot(t, IDLE_PORT_BASE, "hold_cancel");
  await openInside(page);
  await typeAndSend(page, "довго");
  await working(page).waitFor({ timeout: 20000 });
  const form = await openUpdate(page);
  assert.match(await form.locator(".up-why").textContent(), /Працюють агенти/);
  assert.equal(await form.locator('[data-up-act="stop"]').isVisible(), true);
  assert.equal(await form.locator('button[data-a="ok"]').isVisible(), false, "глуха «Оновити» схована");
  const posts = [];
  page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/update-/.test(r.url())) posts.push(new URL(r.url()).pathname); });
  await form.locator('[data-up-act="idle"]').click();
  await page.locator(".cv-ask-pop").waitFor({ state: "detached", timeout: 15000 });
  assert.deepEqual(posts, ["/api/agent/update-when-idle"]);
  assert.match(await page.locator("#cv-toast.show").textContent(), /Оновлення почнеться/);
  const view = await api(page, "t1", "GET", "batch");
  assert.ok(view.turns.some((x) => x.state === "running"), "хід досі йде");
  assert.deepEqual(page.__errors, []);
});

test("11: «Зупинити й оновити» — хід і черга зняті, текст черги чекає в сховищі й лягає в поле своєї задачі після перезавантаження", async (t) => {
  const { server, page } = await boot(t, UPDSTOP_PORT_BASE, "hold_cancel");
  await openInside(page);
  await typeAndSend(page, "перший");
  await working(page).waitFor({ timeout: 20000 });
  await typeAndSend(page, "другий у черзі");
  await page.locator(`${P} .agc-queue`).waitFor({ timeout: 20000 });
  const form = await openUpdate(page);
  const posted = page.waitForRequest((r) => r.method() === "POST" && /\/api\/agent\/update-stop$/.test(r.url()));
  await form.locator('[data-up-act="stop"]').click();
  await posted;
  await page.waitForFunction(() => /другий у черзі/.test(localStorage.getItem("deai.agentBack") ?? ""), null, { timeout: 15000 });
  await page.unrouteAll();                                                                         // підміна оновлення більше не потрібна: оболонку наново — з токеном
  await page.goto(`${server.url}/app/`);
  await waitBarReady(page, 15000);
  await page.locator(".ds-island__counter").click();
  await page.waitForFunction(() => /другий у черзі/.test(document.querySelector("#agent-panel .ds-reply__ta")?.value ?? ""), null, { timeout: 20000 });
  assert.equal(await page.evaluate(() => localStorage.getItem("deai.agentBack")), null, "текст забрано зі сховища");
  assert.deepEqual(page.__errors, []);
});

test("12: «Режим агента» в налаштуваннях — поки середовище ставиться, рядок без кнопок і сам доходить до «готово»", async (t) => {
  const { page } = await boot(t, INSTALL_PORT_BASE, "turn_text");
  let phase = "installing";
  await page.route(/\/api\/agent\/runtime/, (route) => route.fulfill({ json: { ok: true, busy: 0, ...(phase === "installing" ? { state: "installing", adapter: {} } : { state: "ready", adapter: { version: "9.9.9" } }) } }));
  await page.click('[data-act="settings"]');
  await page.click('.set-nav [data-v="agent"]');
  const row = page.locator(".set-main .set-row[data-state]");
  await row.waitFor({ timeout: 15000 });
  assert.equal(await row.getAttribute("data-state"), "installing");
  assert.equal(await row.locator("[data-th='rt']").count(), 0, "поки ставиться, кнопок нема");
  phase = "ready";
  await page.waitForFunction(() => document.querySelector(".set-main .set-row[data-state]")?.dataset.state === "ready", null, { timeout: 15000 });   // опит кожні 2 с, без кліку
  assert.match(await row.textContent(), /9\.9\.9/);
  assert.deepEqual(page.__errors, []);
});
```

- [ ] **Step 2: Run the suite** (one heavy process at a time; about three minutes)

Run: `node --test --import ./tests/live/_env.mjs tests/live/agent-flows.test.mjs 2>&1 | grep -E "^(not )?ok|^# (pass|fail)"`

Expected: 13 lines `ok` (the isolation guard and tests 1–12), `# fail 0`. Run it three times: a flaky test is a defect.

- [ ] **Step 3: Port guard and the live mutations**

Run: `node --test tests/live-ports.test.mjs`

Expected: both tests pass.

- [ ] **Step: Mutations** (script and table: Appendix A; `$MUT` is set in Task 0)

```bash
python3 -B "$MUT/mutate.py" app-update-runtime-not-asked app-update-stop-text-not-stashed app-update-route-swapped app-update-back-not-applied app-ask-poll-not-scheduled app-ask-poll-without-tab-guard app-settings-not-loaded-on-open app-settings-install-not-polled
```

Expected: every line says `killed`, no `ORPHAN` line. A line `SURVIVED` means a missing test: add the test, never weaken the mutation.

- [ ] **Step: Commit**

```bash
git add -- tests/fixtures/acp/scenarios/hold_5s.ndjson tests/fixtures/acp/scenarios/hold_cancel.ndjson tests/live/agent-flows.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent): end-to-end live suite for agent mode (spec A9)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/acp/scenarios/hold_5s.ndjson tests/fixtures/acp/scenarios/hold_cancel.ndjson tests/live/agent-flows.test.mjs
```

## Task 7: Release 0.44.0

**Why.** The version, the CHANGELOG section, the «What's new» record (the file is oldest-first, so the record is APPENDED at the END — F21; the guard test checks the order), the README status line and roadmap item. Scope: stage A. If stage B (the island unit) ships in the same release, its bullets are added to the same CHANGELOG section and its items to the same record BEFORE the release commit.

**Files:** Modify `package.json`, `CHANGELOG.md`, `app/whats-new.json`, `README.md`, `tests/whats-new-data.test.mjs`.

**Dedicated reviewer:** yes — release content and the hand checklist.

- [ ] **Step 1: The guard first**


**Edit 37: `tests/whats-new-data.test.mjs`.**

Find (exactly once):

```js
test("whats-new.json: запис цієї партії (0.43.0) є", () => { assert.ok(DATA["0.43.0"], "нема запису 0.43.0"); });
```

Replace with:

```js
test("whats-new.json: запис цієї партії (0.43.0) є", () => { assert.ok(DATA["0.43.0"], "нема запису 0.43.0"); });

test("whats-new.json: запис режиму агента (0.44.0) є, стоїть ОСТАННІМ (файл — від старих до нових) і має групу «new»", () => {
  assert.ok(DATA["0.44.0"], "нема запису 0.44.0");
  assert.equal(Object.keys(DATA).at(-1), "0.44.0", "новий запис дописується в кінець");
  assert.ok(DATA["0.44.0"].uk.groups.some((g) => g.kind === "new"));
});
```

Run: `node --test tests/whats-new-data.test.mjs` — Expected: FAIL (`нема запису 0.44.0`).

- [ ] **Step 2: Save the script as `$MUT/release.py` and run it from the repository root**

```python
"""Release 0.44.0 bookkeeping, run from the repository root: version, CHANGELOG section, the «What's new» record (APPENDED at the END: the file is
oldest-first), README status line and roadmap item. Idempotence guard: refuses to run twice."""
import datetime
import json
import re

VERSION = "0.44.0"
TODAY = datetime.date.today().strftime("%d.%m.%Y")


def read(p):
    return open(p, encoding="utf-8").read()


def write(p, s):
    open(p, "w", encoding="utf-8").write(s)


pkg = read("package.json")
assert f'"version": "{VERSION}"' not in pkg, "already released"
assert re.search(r'"version": "0\.43\.1"', pkg), "package.json is not at 0.43.1"
write("package.json", pkg.replace('"version": "0.43.1"', f'"version": "{VERSION}"', 1))

CHANGELOG = f"""## [{VERSION}] — {TODAY}

Agent mode, the «Тут» way: the «Агент» panel can run Claude Code itself. Leave agent pins on the mockup, press send, and watch the agent work on them,
answer its questions and see, pin by pin, what came back. Deai installs the adapter on your click and never touches your Claude login.

### Додано
- **The «Тут» way in the «Агент» panel.** Two tabs in the panel head switch between «Тут» (the agent runs inside the canvas) and «Зовні» (today's panel,
  unchanged). A status line «Чат · Відкриті · В роботі · Готові» sits under the head; «Відкриті», «В роботі» and «Готові» are today's cards, filtered by state.
- **A batch of pins.** An agent pin left in «Тут» joins the batch as a numbered chip with ×; × keeps the pin an open comment. The send button shows the batch
  count inside it; while a turn runs, Stop sits beside it and send queues the next batch («Наступна пачка · N»). Pins of the batch no longer count as
  «waiting for the agent» on the island.
- **A chat with the agent.** «Працює…» with the current activity in words, «Деталі» for tool calls and thoughts, permission and question cards inline, an
  error card for auth, limit, billing and process failures, «Перезапустити» after a crash and «Зупинити» / «Чекати далі» when the agent goes silent.
  At the end of a turn every pin shows its result — closed, a question for you, back in the batch with «Повторити», or deleted.
- **Composer.** The DS reply field with the batch chips, the mode menu (Питати / Правки / План / Авто) and the model menu with the thinking level and fast
  mode as sections. The agent never runs with permissions skipped.
- **Parallel work.** Up to three agents work at once on different tasks; a fourth turn waits for a free slot and starts by itself. A second send on a running
  task is queued behind it. When an agent of yours works in the same task from your own window, the send button warns you.
- **Settings → «Режим агента».** The state of the environment (node, adapter, `claude`, login) with the one action that fits: install, update or retry. The
  adapter is installed from the public npm registry only when you click.
- **One toast per question from a background task.** When an agent in another task waits for your answer, a toast names the task and offers «Перейти».

### Змінено
- **The update waits for the agents.** While agents work, the update dialog offers «Оновити, коли закінчать» (the update starts by itself when no turn and
  no queue is left) and «Зупинити й оновити» (turns are stopped; a text that had not been sent goes back into the field of its task).
"""
cl = read("CHANGELOG.md")
head, sep, rest = cl.partition("## [0.43.1]")
assert sep, "CHANGELOG has no 0.43.1 section"
write("CHANGELOG.md", head + CHANGELOG + "\n" + sep + rest)

NEW = {
    "date": TODAY,
    "uk": {
        "lead": "Агент працює просто в канвасі: залишили піни, натиснули «Відправити» — і він береться за правки.",
        "groups": [
            {"kind": "new", "items": [
                {"t": "Режим «Тут» у панелі «Агент».", "d": "Піни агента лягають у пачку, «Відправити» віддає її Claude Code, а результати видно по кожному піну."},
                {"t": "Чат із агентом.", "d": "«Працює…», дозволи й питання, «Зупинити» та «Перезапустити» — не виходячи з канваса."},
                {"t": "«Режим агента» в налаштуваннях.", "d": "Стан середовища й одна кнопка: встановити, оновити або повторити."},
            ]},
            {"kind": "changed", "items": [
                {"t": "Оновлення чекає агентів.", "d": "Якщо агенти працюють, можна «Оновити, коли закінчать» або «Зупинити й оновити»."},
            ]},
        ],
    },
    "en": {
        "lead": "The agent works right in the canvas: leave pins, press send, and it gets on with the edits.",
        "groups": [
            {"kind": "new", "items": [
                {"t": "The «Inside» way in the «Agent» panel.", "d": "Agent pins join a batch, send hands it to Claude Code, and you see the result for every pin."},
                {"t": "A chat with the agent.", "d": "«Working…», permissions and questions, Stop and Restart — without leaving the canvas."},
                {"t": "«Agent mode» in Settings.", "d": "The state of the environment and one button: install, update or retry."},
            ]},
            {"kind": "changed", "items": [
                {"t": "The update waits for the agents.", "d": "While agents work you can «Update when they finish» or «Stop them and update»."},
            ]},
        ],
    },
}
wn = json.loads(read("app/whats-new.json"))
assert VERSION not in wn
wn[VERSION] = NEW
write("app/whats-new.json", json.dumps(wn, ensure_ascii=False, indent=2) + "\n")

readme = read("README.md")
old_status = "**Beta.** Version 0.43.1 (07.12.2026), pre-1.0,"
assert old_status in readme, "README status line changed"
readme = readme.replace(old_status, f"**Beta.** Version {VERSION} ({TODAY}), pre-1.0,", 1)
old_item = ("7. **Agent mode** (next) — the agent listens to the canvas and picks up a comment as soon as you send it; later, Deai starts\n"
            "   the agent itself.\n")
assert old_item in readme, "README roadmap item 7 changed"
readme = readme.replace(old_item, (
    "7. ✅ **Agent mode** (0.44) — the «Тут» way of the «Агент» panel: Deai starts Claude Code itself (through the Agent Client Protocol adapter,\n"
    "   installed on your click), sends a batch of pins and shows the answers, permissions and per-pin results in the panel.\n"), 1)
write("README.md", readme)
print("released", VERSION, TODAY)
```

```bash
python3 -B "$MUT/release.py"
git diff --stat -- package.json CHANGELOG.md README.md app/whats-new.json
```

Expected: `released 0.44.0 <today's date>`; the diff touches only the four files; a second run stops at `already released`.

- [ ] **Step 3: The licence line (controller input)**

The controller supplies the licence sentence for the Agent Client Protocol adapter (it is installed from npm on the designer's click and is not redistributed by Deai). Add it VERBATIM as the last bullet of the `## License` section of `README.md`, then check:

```bash
grep -n "claude-agent-acp" README.md | head -3
```

Expected: at least one hit inside the `## License` section. Do not invent the wording: if the controller has not supplied it, leave this step open and report it.

- [ ] **Step 3b: Consistency**

```bash
node -e "
const v=require('./package.json').version;
const w=Object.keys(require('./app/whats-new.json')).at(-1);
const c=require('fs').readFileSync('CHANGELOG.md','utf8').match(/^## \[([0-9.]+)\]/m)[1];
const r=require('fs').readFileSync('README.md','utf8').includes('Version '+v);
console.log(v,w,c,r)"
node --test tests/whats-new-data.test.mjs 2>&1 | grep -E "^# (pass|fail)"
python3 -B -m unittest tests.test_release_notes tests.test_updater_notes 2>&1 | tail -3
```

Expected: `0.44.0 0.44.0 0.44.0 true`; `# fail 0`; the Python tests end with `OK` (the CHANGELOG section parses for the release notes and the update dialog).

- [ ] **Step 4: Hand checklist with the REAL adapter** (never in CI; the designer's machine, a real Claude login; record the result in the release PR)

1. Settings → «Режим агента»: «Адаптер не встановлено» → «Встановити» (network) → the row shows the install in progress without buttons and then «Готово» with the version; the install log is under `<DEAI_HOME>/logs`.
2. On a machine without a Claude login: the row names the state and nothing logs in on the designer's behalf; Deai never calls the adapter's `logout` and never reads credentials.
3. A task with three agent pins in «Тут»: the chips with ×, send, the stream, one permission card (allow once), the turn end, the result per pin; the AI commit and the push of the turn-end sync happen once (the UI never calls the sync).
4. Stop in the middle of a turn: «Зупинено», no leftover `claude` process (`ps -axo pid,ppid,command | grep claude`).
5. Kill the adapter process in the middle of a turn: the crash card → «Перезапустити» → the conversation continues (`session/load`).
6. Restart the canvas while a chat is open: the panel recovers by itself (new token, no duplicated rows, the whole history replayed once).
7. Two windows on one task: an agent of yours in the terminal on the same task → the warning at the send button; a send is still possible.
8. Update dialog with a running turn (needs a newer release tag on the remote): both actions appear; «Зупинити й оновити» returns the unsent queue text to its task's field after the restart.
9. Quit the canvas with a running turn: no adapter or `claude` process survives.
10. The whole `~/.deai/agent` tree holds no token, no e-mail and no organisation name (grep for the account e-mail).

- [ ] **Step 5: Release gates**

```bash
node --check app/app.js
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
python3 -B -m unittest discover -s tests -p "test_*.py" 2>&1 | tail -3
node --test --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs tests/live/agent-shell.test.mjs tests/live/agent-flows.test.mjs 2>&1 | grep -E "^# (pass|fail)"
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
python3 -B "$MUT/mutate.py" all
grep -rn "/Users/\|/home/" app/agent-*.js app/update-*.js tests/agent-*.test.mjs tests/live/_agent-kit.mjs tests/live/agent-*.test.mjs tests/test_agent_shell_sw.py CHANGELOG.md | wc -l
git status --short
```

Expected: no syntax error; unit and live `# fail 0`; Python `OK`; ports `# pass 2`; the mutation run prints only `killed` (A4's table; the A3 table was run at the end of plan A3 and must be re-run once: `python3 -B "$MUT_A3/mutate.py" all`); the path count is `0`; the status shows only the release files.

- [ ] **Step 6: Commit**

```bash
git add -- package.json CHANGELOG.md README.md app/whats-new.json tests/whats-new-data.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "chore(release): 0.44.0 — agent mode «Тут»" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- package.json CHANGELOG.md README.md app/whats-new.json tests/whats-new-data.test.mjs
```

The tag, the push and the GitHub release are the controller's step, not this plan's.

## Self-review

**Spec coverage.** A1 runtime UI in Settings (state, one fitting action, refresh on entry) — Task 2. A8a «a background ask raising the tab dot and one toast» — the dot is the runner's `waiting` beat (A2), the toast is Tasks 3, 5, live 6. A8a «the updater refusing to restart while a turn runs» — A2 (server) plus the dialog of Tasks 4, 5, live 10–11. A8a parallel work: three tasks and a 4th waiting — live 5; external agent's beat — live 7; way switch mid-turn — live 8; task delete with a running turn — live 9; a second chat on a running task is queued — A2 hub tests (the panel shows it as the «Наступна пачка» row, A3 live 9). A9 live list: batch → send → results → resolved — live 1; stop, crash, runtime-missing, queue — live 2, 3, 4, 5. A10 release — Task 7.

**Review findings.** F10 Task 2 · F11 Tasks 3, 5 · F14 Tasks 4, 5 (unit and live) · F17 Task 6 · F21 Task 7 (append at the END, guard test) · F22 live 4, 9 (parent-pid scan) · F23 twelve separate `*_PORT_BASE` constants · F24 `openInside` of the kit · F25 «screen», not «dialog».

**Known limits.** The panel's counters follow the commenter's own poll: a pin an agent closed through MCP stays «Відкриті» until the commenter refreshes, so live 1 asserts the stored status, not the tab badge. `Hub.stop_task` can hold a task delete for up to 10 s; live 9 waits for the answer. After `update-when-idle` the server applies the update itself; if the apply is refused (dirty checkout, other operation) no new process appears and `watchIdleUpdate` gives up after 30 minutes with the «restart lost» toast.

## Appendix A: Mutation script and table

Save the block below as `$MUT/mutate.py` (copy it verbatim) and run it from the repository root. Rows that start with `L(` run the live file and need Chromium; each takes one to three minutes.


```python
"""Мутаційний прогін плану A4 (поза деревом репо): `python3 -B mutate4.py <імʼя|all>`. Кожна мутація ЗАМІНЮЄ один фрагмент у файлі, ганяє вказану команду, очікує ПАДІННЯ й повертає файл назад.
«Вижила» (тест зелений) = охоронець фіктивний → дописати тест, не ослабляти мутацію. «ORPHAN» наприкінці = мутований код лишив фальшивого агента живим."""
import os
import shutil
import subprocess
import sys
import tempfile

NODE = ['node', '--test']
LIVE = ['node', '--test', '--import', './tests/live/_env.mjs']


def U(*files):
    return NODE + [f'tests/{f}.test.mjs' for f in files]


def L(pattern):
    return LIVE + ['--test-name-pattern', pattern, 'tests/live/agent-flows.test.mjs']


V = 'app/agent-views.js'
CM = 'app/agent-chat-model.js'
AM = 'app/agent-mode.js'
UM = 'app/update-model.js'
UV = 'app/update-view.js'
AP = 'app/app.js'
MUTATIONS = {
    'settings-section-missing': ('app/settings-model.js', '["space", "mods", "agents", "app", "agent", "upd", "keys"]', '["space", "mods", "agents", "app", "upd", "keys"]', U('settings-model', 'agent-settings')),
    'settings-nav-item-missing': ('app/settings-model.js', '  { group: "app", id: "agent", icon: "agent", labelKey: "setSecAgent" },\n', '', U('settings-model', 'agent-settings')),
    'settings-view-section-empty': ('app/connections-view.js', 'if (sec === "agent") return wrap(settingsAgentHTML(v.runtime));', 'if (sec === "agent") return wrap("");', U('agent-settings')),
    'views-settings-no-install': (V, '(label ? btn("install", tr(label), "ctl--pri") : "")', '("")', U('agent-settings')),
    'views-settings-recheck-while-installing': (V, '(state === "installing" ? "" : btn("recheck"', '(false ? "" : btn("recheck"', U('agent-settings')),
    'views-settings-detail-unescaped': (V, '<span class="set-row-s" role="status">${esc(lead)}</span>', '<span class="set-row-s" role="status">${lead}</span>', U('agent-settings')),
    'views-rt-update-action-missing': (V, '"needs-update": "agmRtUpdate", error: "agmRtRetry" });\nconst arr', 'error: "agmRtRetry" });\nconst arr', U('agent-settings', 'agent-views')),
    'model-ask-toast-includes-current': (CM, '|| `${a.space}/${a.task}` === cur) continue;', ') continue;', U('agent-asks-back')),
    'model-ask-toast-repeats': (CM, 'if (!seen.has(key)) fresh.push(', 'if (true) fresh.push(', U('agent-asks-back')),
    'model-ask-toast-key-ignores-space': (CM, 'const key = `${a.space}/${a.task}/${a.request}`;', 'const key = `${a.task}/${a.request}`;', U('agent-asks-back')),
    'model-ask-toast-garbage-crashes': (CM, 'if (!a || typeof a !== "object" ||', 'if (!a ||', U('agent-asks-back')),
    'model-back-not-removed-after-take': (CM, 'rest: rest.length ? JSON.stringify(rest) : null };', 'rest: raw };', U('agent-asks-back')),
    'model-back-other-space-taken': (CM, 'const mine = list.filter((x) => x && x.space === space && x.task === task);', 'const mine = list.filter((x) => x && x.task === task);', U('agent-asks-back')),
    'model-back-empty-kept': (CM, 'if (!b || typeof b.text !== "string" || !b.text.trim()) continue;', 'if (!b || typeof b.text !== "string") continue;', U('agent-asks-back')),
    'model-back-not-joined': (CM, 'if (at) at.text = `${at.text}\\n${b.text}`;', 'if (at) at.text = b.text;', U('agent-asks-back')),
    'mode-prefill-after-typed': (AM, 'st.text = st.text.trim() ? `${s}\\n${st.text}` : s;', 'st.text = st.text.trim() ? `${st.text}\\n${s}` : s;', U('agent-mode')),
    'mode-prefill-no-repaint': (AM, '      st.text = st.text.trim() ? `${s}\\n${st.text}` : s;\n      changed(["composer"]);', '      st.text = st.text.trim() ? `${s}\\n${st.text}` : s;', U('agent-mode')),
    'update-agents-code-always': (UM, 'blocked === "busy" && agentsBusy === true ? AGENTS_CODE', 'blocked === "busy" ? AGENTS_CODE', U('agent-update-busy')),
    'update-agents-help-missing': (UM, '  if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE };\n', '', U('agent-update-busy')),
    'update-idle-never-reloads': (UM, 'if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return "reload";', '', U('agent-update-busy')),
    'update-idle-no-deadline': (UM, 'if (ctx.now - ctx.startedAt > IDLE_WAIT_MS) return "give-up";', '', U('agent-update-busy')),
    'update-view-agent-buttons-missing': (UV, '${agents ? `<button type="submit" data-up-act="stop">', '${false ? `<button type="submit" data-up-act="stop">', U('agent-update-busy')),
    'update-view-ok-stays-visible': (UV, '${restart || agents ? " hidden" : ""}', '${restart ? " hidden" : ""}', U('agent-update-busy')),
    'update-view-agents-with-restart-failed': (UV, 'help.code === AGENTS_CODE && !restart && !x.applying', 'help.code === AGENTS_CODE && !x.applying', U('agent-update-busy')),
    'app-update-runtime-not-asked': (AP, "if (info.blocked === 'busy') { try {", 'if (false) { try {', U('agent-update-busy')),
    'app-update-stop-text-not-stashed': (AP, "if (kind === 'stop') { try { localStorage.setItem(", 'if (false) { try { localStorage.setItem(', L('^11:')),
    'app-update-route-swapped': (AP, "kind === 'stop' ? 'update-stop' : 'update-when-idle'", "kind === 'stop' ? 'update-when-idle' : 'update-stop'", L('^1[01]:')),
    'app-update-back-not-applied': (AP, '  agmApplyBack(agm);\n', '', L('^11:')),
    'app-ask-poll-not-scheduled': (AP, 'setInterval(pollAgentAsks, CLAUDE_EVERY_MS);\n', '', L('^6:')),
    'app-ask-poll-without-tab-guard': (AP, "|| tabs.length < 2) return;\n  let r;\n  try { r = await agmClient.machineGet('asks')", "|| false) return;\n  let r;\n  try { r = await agmClient.machineGet('asks')", L('^6:')),
    'app-settings-not-loaded-on-open': (AP, '  agmRtLoad(false);   // «Режим агента»', '  // «Режим агента»', L('^4:')),
    'app-settings-install-not-polled': (AP, "  if (agmRt.data?.state !== 'installing' || agmRt.timer) return;\n", '  return;\n', L('^12:')),
}


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    src = open(path, encoding='utf-8').read()
    if src.count(old) != 1:
        return 'BAD-ANCHOR'
    open(path, 'w', encoding='utf-8').write(src.replace(old, new))
    env = dict(os.environ, HOME=tempfile.mkdtemp(prefix='mut-home-'), DEAI_HOME=tempfile.mkdtemp(prefix='mut-deai-'))     # жодна мутація не торкається справжнього дому
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=240, env=env)
    except subprocess.TimeoutExpired:
        return 'killed'          # a hang is red too: the mutation broke termination
    finally:
        open(path, 'w', encoding='utf-8').write(src)
        for k in ('HOME', 'DEAI_HOME'):
            shutil.rmtree(env[k], ignore_errors=True)
    return 'killed' if r.returncode != 0 else 'SURVIVED'


MARKERS = ('fake_agent.py', 'signal.SIG_IGN', 'time.sleep(300)')


def orphans():
    """Процеси, які мутований код міг лишити живими (фальшиві агенти, нащадки, що ігнорують SIGTERM). Збіг лише за початком команди `python`."""
    out = subprocess.run(['ps', '-axo', 'pid=,command='], capture_output=True, text=True).stdout
    found = []
    for line in out.splitlines():
        parts = line.split(None, 1)
        if len(parts) == 2 and parts[0] != str(os.getpid()) and parts[1].startswith(('python', sys.executable)) and any(m in parts[1] for m in MARKERS):
            found.append(line.strip())
    return found


if __name__ == '__main__':
    names = list(MUTATIONS) if sys.argv[1:] == ['all'] else sys.argv[1:]
    bad = 0
    for n in names:
        res = run_one(n)
        print(f'{res:11} {n}', flush=True)
        bad += res != 'killed'
    left = orphans()
    for line in left:
        print('ORPHAN      ' + line)
    sys.exit(1 if bad or left else 0)
```

| Row | File | Fragment replaced | Killed by |
|---|---|---|---|
| `settings-section-missing` | `app/settings-model.js` | `["space", "mods", "agents", "app", "agent", "upd", "keys"]` | `settings-model.test.mjs agent-settings.test.mjs` |
| `settings-nav-item-missing` | `app/settings-model.js` | `{ group: "app", id: "agent", icon: "agent", labelKey: "setSecAgent" },` | `settings-model.test.mjs agent-settings.test.mjs` |
| `settings-view-section-empty` | `app/connections-view.js` | `if (sec === "agent") return wrap(settingsAgentHTML(v.runtime));` | `agent-settings.test.mjs` |
| `views-settings-no-install` | `app/agent-views.js` | `(label ? btn("install", tr(label), "ctl--pri") : "")` | `agent-settings.test.mjs` |
| `views-settings-recheck-while-installing` | `app/agent-views.js` | `(state === "installing" ? "" : btn("recheck"` | `agent-settings.test.mjs` |
| `views-settings-detail-unescaped` | `app/agent-views.js` | `<span class="set-row-s" role="status">${esc(lead)}</span>` | `agent-settings.test.mjs` |
| `views-rt-update-action-missing` | `app/agent-views.js` | `"needs-update": "agmRtUpdate", error: "agmRtRetry" }); const arr` | `agent-settings.test.mjs agent-views.test.mjs` |
| `model-ask-toast-includes-current` | `app/agent-chat-model.js` | `// `${a.space}/${a.task}` === cur) continue;` | `agent-asks-back.test.mjs` |
| `model-ask-toast-repeats` | `app/agent-chat-model.js` | `if (!seen.has(key)) fresh.push(` | `agent-asks-back.test.mjs` |
| `model-ask-toast-key-ignores-space` | `app/agent-chat-model.js` | `const key = `${a.space}/${a.task}/${a.request}`;` | `agent-asks-back.test.mjs` |
| `model-ask-toast-garbage-crashes` | `app/agent-chat-model.js` | `if (!a // typeof a !== "object" //` | `agent-asks-back.test.mjs` |
| `model-back-not-removed-after-take` | `app/agent-chat-model.js` | `rest: rest.length ? JSON.stringify(rest) : null };` | `agent-asks-back.test.mjs` |
| `model-back-other-space-taken` | `app/agent-chat-model.js` | `const mine = list.filter((x) => x && x.space === space && x.task === t…` | `agent-asks-back.test.mjs` |
| `model-back-empty-kept` | `app/agent-chat-model.js` | `if (!b // typeof b.text !== "string" // !b.text.trim()) continue;` | `agent-asks-back.test.mjs` |
| `model-back-not-joined` | `app/agent-chat-model.js` | `if (at) at.text = `${at.text}\n${b.text}`;` | `agent-asks-back.test.mjs` |
| `mode-prefill-after-typed` | `app/agent-mode.js` | `st.text = st.text.trim() ? `${s}\n${st.text}` : s;` | `agent-mode.test.mjs` |
| `mode-prefill-no-repaint` | `app/agent-mode.js` | `st.text = st.text.trim() ? `${s}\n${st.text}` : s;       changed(["com…` | `agent-mode.test.mjs` |
| `update-agents-code-always` | `app/update-model.js` | `blocked === "busy" && agentsBusy === true ? AGENTS_CODE` | `agent-update-busy.test.mjs` |
| `update-agents-help-missing` | `app/update-model.js` | `if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE…` | `agent-update-busy.test.mjs` |
| `update-idle-never-reloads` | `app/update-model.js` | `if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoo…` | `agent-update-busy.test.mjs` |
| `update-idle-no-deadline` | `app/update-model.js` | `if (ctx.now - ctx.startedAt > IDLE_WAIT_MS) return "give-up";` | `agent-update-busy.test.mjs` |
| `update-view-agent-buttons-missing` | `app/update-view.js` | `${agents ? `<button type="submit" data-up-act="stop">` | `agent-update-busy.test.mjs` |
| `update-view-ok-stays-visible` | `app/update-view.js` | `${restart // agents ? " hidden" : ""}` | `agent-update-busy.test.mjs` |
| `update-view-agents-with-restart-failed` | `app/update-view.js` | `help.code === AGENTS_CODE && !restart && !x.applying` | `agent-update-busy.test.mjs` |
| `app-update-runtime-not-asked` | `app/app.js` | `if (info.blocked === 'busy') { try {` | `agent-update-busy.test.mjs` |
| `app-update-stop-text-not-stashed` | `app/app.js` | `if (kind === 'stop') { try { localStorage.setItem(` | `./live/_env.mjs live/agent-flows.test.mjs (`^11:`)` |
| `app-update-route-swapped` | `app/app.js` | `kind === 'stop' ? 'update-stop' : 'update-when-idle'` | `./live/_env.mjs live/agent-flows.test.mjs (`^1[01]:`)` |
| `app-update-back-not-applied` | `app/app.js` | `agmApplyBack(agm);` | `./live/_env.mjs live/agent-flows.test.mjs (`^11:`)` |
| `app-ask-poll-not-scheduled` | `app/app.js` | `setInterval(pollAgentAsks, CLAUDE_EVERY_MS);` | `./live/_env.mjs live/agent-flows.test.mjs (`^6:`)` |
| `app-ask-poll-without-tab-guard` | `app/app.js` | `// tabs.length < 2) return;   let r;   try { r = await agmClient.machi…` | `./live/_env.mjs live/agent-flows.test.mjs (`^6:`)` |
| `app-settings-not-loaded-on-open` | `app/app.js` | `agmRtLoad(false);   // «Режим агента»` | `./live/_env.mjs live/agent-flows.test.mjs (`^4:`)` |
| `app-settings-install-not-polled` | `app/app.js` | `if (agmRt.data?.state !== 'installing' // agmRt.timer) return;` | `./live/_env.mjs live/agent-flows.test.mjs (`^12:`)` |
