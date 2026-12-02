# Deai Canvas UI Pack — wave 4: the Visual v2 island goes into the real app

> **For agentic workers:** use superpowers:subagent-driven-development or superpowers:executing-plans, task by task. Steps use `- [ ]` checkboxes.

**Goal.** Replace today's app island (dark `.island` wrapper, `#claude-hud` status tile, old "Agent" pill group in `island.js`) with the design-system island (`app/ds-island.js`, `islandHTML` plus `setIslandAgent`). All agent states live only in the «Агент» capsule (v4 mark plus a word). The old left status tile goes away visually. A visually hidden `role="status"` region announces once per real change. The intro plays for 2440 ms at session start. The capsule has a fixed width and height `--ds-h-island`. A one-line scrolling "Changed pages" chip row appears in `done`.

**Architecture.**
- Pure model `app/island-agent.js`: spec 8.1 "first match wins" table, words from i18n, chips. It is unit-tested and has no DOM.
- Thin DOM host `app/island-host.js`: one `islandHTML` mount at boot, then only `setIslandAgent`. After every mount and update it puts `data-act="agent"` / `data-act="askagent"` on the DS pill and "+", so the existing `#hud` click delegation, focus return and about 20 live tests keep working. This is a bridge until DS can emit the attributes itself (see Needs from DS).
- `island.js` keeps only the tools (`.isl-btn`), and its preview path stays byte-for-byte.
- `.island` in `styles.css` shrinks to a positioning wrapper. Tool buttons get token-based overrides scoped as `.ds-island .isl-btn`. The base `.isl-*` rules stay, because the preview bar uses them.
- The capsule is hidden on the «Задачі» screen by CSS. Toast and notice are lifted when the chip row is visible.

**Tech stack.** Vanilla ES modules, node:test unit tests, Playwright live tests, CSS tokens (`tokens.css`, `ds.css`), Python serve.py (untouched).

**Branch.** `feat/island-wave4` from `aeb716b`.

## Controller decisions on the open questions (01.12.2026) — override the tasks below

1. **`off` source:** as proposed. The Claude Code hook state `missing` for the current space AND no fresh heartbeat. A few tens of ms of `appear` before `off` are acceptable.
2. **Flow-edit rows:** keep ALL agent sources (`summaryOfSources`), as the old pill did. No behaviour change.
3. **Done chips lifetime:** keep the chips for the WHOLE `done` state. Snapshot the `recentPages` set at the transition into `done` on the client, and clear it when the state leaves `done`. Add a unit test for the snapshot and a mutation proof.
4. **Sizes:** accepted. Tools 32 and "+" 28 inside the 36 row. DS may give room later.
5. **Chips label:** «Змінені сторінки» / «Changed pages» with no count. The owner approved it in the prototype, and his rule is no extra text.
6. **Home screen («Задачі»):** keep the capsule hidden and its live region muted, as the old HUD was.
7. **`appear` length:** do not hard-code a guess. Before Task 3, read the v4 `appear` track duration from `agent-mark.js` (`__tracks()` hook). If it differs from 2440, use the spec's 2440 for the island intro window and record the difference in the plan's notes for the DS owner. The live test D tolerance stays as written.

8. **2440 confirmed by DS.** It is the computed end of the hybrid `appear` track: `__tracks().hybrid.appear.end === 2440` on aeb716b. Keep 2440 in `island-agent.js`, and add a unit test pinning it to `__tracks().hybrid.appear.end`, so a change in the mark's appear length goes red. DS will later export `ISLAND_INTRO_MS` from ds-island.js (island 2c); switch to that when it lands.
9. **"Ask the agent" label without the key:** add a new i18n key (UK/EN) holding the label only, and pass `add: { label, kbd: "G" }`. The tooltip draws the key from `data-tip-kbd`. Leave `ptAskTip` for its existing users.

Base: before Task 1, merge the then-current `feat/visual-v2-int` into this branch (merge, never rebase).

## Shell helpers (paste in each shell session; the commands below assume them)

```bash
# commit identity comes from the session brief; never write names or paths into repo files
gc() { local msg="$1"; shift; git -c user.name="$DC_GIT_NAME" -c user.email="$DC_GIT_EMAIL" commit -m "$msg" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- "$@"; }
# one live file per command, under the lock (ports 8765 and 4317 are never used)
live() { until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 10; done; local H; H=$(mktemp -d); HOME="$H" node --test --import ./tests/live/_env.mjs "$1"; local rc=$?; rmdir /tmp/deai-live.lock; return $rc; }
```

- New files need `git add -- <path>` before `gc` (never `git add -A`).
- zsh globbing breaks `grep --include=*.js`, so quote the globs or use `bash -c '…'`.
- Mutation proofs run after the task commit and are reverted with `git checkout -- <file>`.
- Do not edit `app/agent-mark.js`, `app/ds-*.js`, `app/ds.css`, CHANGELOG or VERSION.

## File map

| File | Action | Why |
|---|---|---|
| `tests/_island-words.mjs` | create | spec 3.2 poses and words as literals, shared by unit and live tests |
| `app/i18n.js` | modify | add 10 state words plus `islChanged` (UK/EN); later remove `claudeWorking`, `claude_waiting/blocked/done`, `ageMin` |
| `app/island-agent.js` | create | pure: `islandStateOf`, `islandWords`, `islandAgentModel`, `changedChips`, `INTRO_MS`, `PHASE_STATE` |
| `app/island-host.js` | create | DOM: `mountIsland`, `updateIsland`, `data-act` bridge |
| `app/index.html` | modify | link `ds.css`; `#hud > .island` becomes an empty wrapper; drop `#claude-hud` and static `#isl-tools` |
| `app/app.js` | modify | mount, `paintIslandAgent`, hook state, `paintClaude` slimmed, recent-pages repaint, focus returns |
| `app/island.js` | modify | drop `agentBtn`, `askBtn`, the group and the leading separator, the `agent` param, the `agent-mark` import |
| `app/claude-status.js` | modify | delete `islandParts`, `ISLAND_SHELL`; keep `badgeFor`, `applyBadge` |
| `app/styles.css` | modify | slim `.island`; additive token rules; delete dead claude/agent rules |
| `tests/_ds-ratchet.json` | modify | re-snapshot, own commit |
| `tests/island-agent.test.mjs` | create | unit: table, words, model, chips |
| `tests/island-wave4-css.test.mjs` | create | static CSS contract |
| `tests/island-v2-wiring.test.mjs` | create | guard: old names do not return |
| `tests/live/island-wave4.test.mjs` | create | live in the app: state table, announcements, intro, heights (runway contract), chips, tools, flow rows, screenshots |
| `tests/ds-wiring.test.mjs`, `tests/island.test.mjs`, `tests/claude-status.test.mjs`, `tests/css-guards.test.mjs`, `tests/flow-2g1ui-css.test.mjs` | modify | unit updates |
| about 14 files in `tests/live/` | modify | selectors (list in Task 6) |

Untouched on purpose:
- `app/ext-shell.js` and `app/ext-bar.js`. The preview renders its tools in `#bar .ext-tools` and has no `#hud` or island. `ext-shell.test.mjs` already asserts this.
- `app/serve.py` `SHELL_MODULES` and `PAGES_PREVIEW_PAGE`. `ds.css` and `ds-island.js` are not shipped to the preview.
- `app/sw.js`. The service worker is network-only, so there is no cache list to update.
- `app/shell-palette.js` (⌘K). It has no island reference.
- `app/tooltip.js`. It centres tips via `closest(".island")`, and the wrapper keeps that class.

---

## Task 1: inventory of every consumer, baseline, branch (no commit)

**Files:** none changed.

- [ ] **Step 1: branch**

```bash
git switch -c feat/island-wave4 aeb716b && git status --short | head -3
```
Expected: `Switched to a new branch 'feat/island-wave4'`, clean tree.

- [ ] **Step 2: grep every consumer**

```bash
bash -c 'grep -rnE "claudeHud|paintClaude|claude-hud|isl-claude|claude-island|claude-dot|claude-age|lbl-claude|islandParts|ISLAND_SHELL|claudeWorking|claude_(waiting|blocked|done)|ageMin|isl-agent|isl-agentgrp|ap-(q|n|w|t)\b|isl-tools|data-act=.(agent|askagent)|\.island\b|#hud" app tests --include="*.js" --include="*.mjs" --include="*.html" --include="*.css" --include="*.py" | grep -v "^app/vendor/\|^app/modules/\|^tests/fixtures/"' | cut -c1-170
```
Expected: matches exactly the inventory below. A new hit outside it means stop and extend the inventory before going on.

- [ ] **Step 2b: baseline**

```bash
node --test tests/*.test.mjs 2>&1 | tail -6
python3 -B -m unittest discover -s tests 2>&1 | tail -3
node -e "import('./tests/_ds-ratchet.mjs').then(async m=>console.log(JSON.stringify(m.countLiterals((await import('node:fs')).readFileSync('app/styles.css','utf8')))))"
```
Expected: all green. Ratchet baseline: `{"font-size":319,"radius":177,"shadow":77,"duration":16,"easing":10,"z-index":35,"color":69,"uppercase":18}`.

**Inventory: what changes per consumer**

| Consumer (aeb716b) | Today | Change |
|---|---|---|
| `app/index.html:22-25` | `#hud > .island > #claude-hud.isl-claude[role=status] + #isl-tools` | `.island` is an empty positioning wrapper. `#isl-tools` is created by the host inside `.ds-island__tools`. `ds.css` is linked after `tokens.css`. |
| `app/app.js:36` | imports `ISLAND_SHELL, applyBadge, badgeFor, islandParts` | import `applyBadge, badgeFor` only; add `browserEnv`, `island-agent`, `island-host`. |
| `app/app.js:1253-1255` | `hudEl`, `islTools`, `islandEl` (`.island`) | mount the DS island first, then read `islTools`. Do not read late `let`s here (TDZ). |
| `app/app.js:1329-1342` `paintIsland` | passes `agent:{…}` to `islandToolsHTML`, `mountMarks(islTools)` | drop both; set `islandReady = true; paintIslandAgent()`. |
| `app/app.js:3184, 3287` | focus `islTools.querySelector('[data-act="agent"]')` | `islandEl.querySelector(…)` (the pill moved out of `#isl-tools`). |
| `app/app.js:5017` | `hudEl.addEventListener('click', onChromeClick)` | unchanged: works through the `data-act` bridge; chips use `data-act="page"`. |
| `app/app.js:8720-8760, 8823, 8834, 8846` | `claudeHud`, `paintClaude` fills the tile | `paintClaude` = `paintIslandAgent()` plus the Dock badge; callers unchanged. |
| `app/app.js:~8895` | `paintRecentDots()` on recent-set change | also `paintIslandAgent()` (chips follow `recentPages`). |
| `app/app.js:5434` `claudeWorkingOn` | task-delete helper | unrelated, keep. |
| `app/claude-status.js` | `islandParts`, `ISLAND_SHELL`, `.claude-age` text | delete both. `.claude-age` is dropped per the owner. Spec 8.1 leaves it to the controller, so there is no conflict. |
| `app/island.js` | `agentBtn`, `askBtn`, `.isl-agentgrp`, separator after it | removed; tools only; preview (`tools`) path byte-for-byte. |
| `app/i18n.js:882-886, 2657-2661` | `claudeWorking`, `claude_*`, `ageMin` | removed; 10 word keys plus `islChanged` added. |
| `app/styles.css:217-251, 2729-2742, 2943-2946` | `.island` dark pill, `.isl-claude`, `.claude-*`, `.isl-agent*`, `.ap-*`, `.isl-agentgrp`, `.isl-agent-add` | slim `.island`; delete the dead rules; keep base `.isl-btn/.isl-sep/.isl-count/.isl-modes` (preview). |
| `app/tooltip.js:47` | `closest(".island")` | unchanged (wrapper keeps the class). |
| `app/ext-shell.js`, `ext-bar.js`, `serve.py` | no island | unchanged; guarded in Tasks 4 and 7. |
| `tests/island.test.mjs` | pill, group, `askagent`, `ap-*` assertions | rewrite (Task 5). |
| `tests/claude-status.test.mjs:8,58-93` | `islandParts`, `ISLAND_SHELL` | delete those tests (Task 7). |
| `tests/css-guards.test.mjs:1075-1078, 1093` | `.isl-agent`, `.ap-*` rules | delete those asserts (Task 7). |
| `tests/flow-2g1ui-css.test.mjs:58-60` | `.isl-agent-add` 36px, `.island{background:var(--s1)}` | replace (Task 7). |
| `tests/shell-bar.test.mjs:344-351` | comment about `#claude-hud`; regexp "no claude-island in the bar" | keep the regexp, fix the comment (Task 7). |
| `tests/ds-wiring.test.mjs` | tokens before styles | add `ds.css` order plus "preview does not ship ds" (Task 4). |
| live: `claude-status`, `tabs`, `shell-bar`, `ext-shell`, `pin-tools`, `agent-sources`, `flow-edits`, `flow-2g1`, `flow-2g1-ui`, `flow-2c-e2e`, `overview-comments` | selectors `#claude-hud …`, `#isl-tools [data-act=agent|askagent]`, `.ap-*`, `.isl-agent*` | Task 6. |
| live, no change expected: `comments-team`, `frame-nav-commenter` (`#hud [data-act=…]`), `comments-panel`, `module-tools` (`#hud .island` rect), `pwa`, `shell-palette`, `clean-view` | | re-run in Task 9. |

---

## Task 2: i18n words (UK/EN)

**Files:** create `tests/_island-words.mjs`, `tests/island-words.test.mjs`; modify `app/i18n.js`.

- [ ] **Step 1: shared spec literals**

```js
// tests/_island-words.mjs
/* Таблиця 3.2 спеки компонентів — літерал у тесті, а не імпорт з app/: зламана таблиця в коді мусить червоніти. */
export const SPEC_POSE = { idle: "idle", reading: "scan", thinking: "think", working: "work", checking: "search", finishing: "write",
  editing: "fix", waiting: "ask", done: "done", stopped: "error", off: "off" };
export const SPEC_WORDS = {
  en: { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
    editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" },
  uk: { idle: "Агент", reading: "Читає", thinking: "Думає", working: "Працює", checking: "Перевіряє", finishing: "Завершує",
    editing: "Редагує", waiting: "Чекає", done: "Готово", stopped: "Зупинено", off: "Вимкнено" },
};
export const SPEC_NAME = { en: "Agent", uk: "Агент" };
export const SPEC_CHANGED = { en: "Changed pages", uk: "Змінені сторінки" };
```

- [ ] **Step 2: failing test**

```js
// tests/island-words.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { SPEC_WORDS, SPEC_CHANGED } from "./_island-words.mjs";

const KEY = { reading: "islWordReading", thinking: "islWordThinking", working: "islWordWorking", checking: "islWordChecking",
  finishing: "islWordFinishing", editing: "islWordEditing", waiting: "islWordWaiting", done: "islWordDone", stopped: "islWordStopped", off: "islWordOff" };

for (const lang of ["uk", "en"]) {
  test(`слова станів острівця (${lang}) — таблиця 3.2; «спокій» бере назву панелі`, () => {
    for (const [state, key] of Object.entries(KEY)) assert.equal(DICT[lang][key], SPEC_WORDS[lang][state], `${lang}.${key}`);
    assert.equal(DICT[lang].agTitle, SPEC_WORDS[lang].idle);
    assert.equal(DICT[lang].islChanged, SPEC_CHANGED[lang]);
  });
}
```

- [ ] **Step 3: run, expect red**

```bash
node --test tests/island-words.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: `# fail 2`.

- [ ] **Step 4: add keys.** In `app/i18n.js` insert directly after the `ageMin:` line in the UK block (about line 886) and again in the EN block (about 2661). The old keys stay until Task 7.

```js
  islWordReading: 'Читає', islWordThinking: 'Думає', islWordWorking: 'Працює', islWordChecking: 'Перевіряє', islWordFinishing: 'Завершує',
  islWordEditing: 'Редагує', islWordWaiting: 'Чекає', islWordDone: 'Готово', islWordStopped: 'Зупинено', islWordOff: 'Вимкнено',
  islChanged: 'Змінені сторінки',
```
EN block:
```js
  islWordReading: 'Reading', islWordThinking: 'Thinking', islWordWorking: 'Working', islWordChecking: 'Checking', islWordFinishing: 'Finishing',
  islWordEditing: 'Editing', islWordWaiting: 'Waiting', islWordDone: 'Done', islWordStopped: 'Stopped', islWordOff: 'Off',
  islChanged: 'Changed pages',
```

- [ ] **Step 5: green, plus the i18n guards**

```bash
node --test tests/island-words.test.mjs tests/i18n.test.mjs tests/i18n-keys.test.mjs tests/i18n-literals.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: `# fail 0`.

- [ ] **Step 6: commit**

```bash
git add -- tests/_island-words.mjs tests/island-words.test.mjs
gc "i18n(острівець): слова станів агента й підпис «Змінені сторінки» (UK, EN)" app/i18n.js tests/_island-words.mjs tests/island-words.test.mjs
```

- [ ] **Step 7: mutation proof.** Change `islWordWaiting: 'Чекає'` to `'Чекає…'` in UK, run `node --test tests/island-words.test.mjs`. Expected: red on `uk.islWordWaiting`. Then `git checkout -- app/i18n.js`.

---

## Task 3: pure model `app/island-agent.js`

**Files:** create `app/island-agent.js`, `tests/island-agent.test.mjs`.

- [ ] **Step 1: failing test**

```js
// tests/island-agent.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { DICT } from "../app/i18n.js";
import { ISLAND_STATES, islandHTML } from "../app/ds-island.js";
import { INTRO_MS, PHASE_STATE, changedChips, islandAgentModel, islandStateOf, islandWords } from "../app/island-agent.js";
import { SPEC_WORDS, SPEC_NAME, SPEC_CHANGED } from "./_island-words.mjs";

const tr = (lang) => (key, ...a) => { const v = DICT[lang][key]; if (v === undefined) throw new Error(key); return typeof v === "function" ? v(...a) : v; };
const W = (state, phase) => ({ state: "working", phase, note: "", age_s: 4 });

/* таблиця 8.1 спеки — рядок за рядком; перемагає перший, що збігся */
const TABLE = [
  ["агента не налаштовано", { setupMissing: true, view: W("working", "dev") }, "off"],
  ["сесія blocked", { view: { state: "blocked" } }, "stopped"],
  ["сесія blocked сильніша за правки, що чекають", { view: { state: "blocked" }, flowAwaiting: true }, "stopped"],
  ["сесія waiting", { view: { state: "waiting" } }, "waiting"],
  ["правки Флоу чекають відповіді", { flowAwaiting: true }, "waiting"],
  ["правки, що чекають, сильніші за working", { flowAwaiting: true, view: W("working", "design") }, "waiting"],
  ["working / understanding", { view: W("working", "understanding") }, "reading"],
  ["working / design", { view: W("working", "design") }, "thinking"],
  ["working / dev", { view: W("working", "dev") }, "working"],
  ["working / checks", { view: W("working", "checks") }, "checking"],
  ["working / fixation", { view: W("working", "fixation") }, "finishing"],
  ["working без фази", { view: { state: "working" } }, "working"],
  ["working з невідомою фазою", { view: W("working", "zzz") }, "working"],
  ["невідомий стан сервера — як «працює»", { view: { state: "щось-нове" } }, "working"],
  ["сесія working сильніша за правки в роботі", { view: W("working", "checks"), flowWorking: true }, "checking"],
  ["правки Флоу в роботі", { flowWorking: true }, "editing"],
  ["правки в роботі сильніші за done", { flowWorking: true, view: { state: "done" } }, "editing"],
  ["done", { view: { state: "done" } }, "done"],
  ["інакше", {}, "idle"],
  ["порожній вид", { view: { state: null } }, "idle"],
];
for (const [name, input, want] of TABLE) test(`стан острівця: ${name} → ${want}`, () => assert.equal(islandStateOf(input), want));

test("кожна фаза сервера має стан, і кожен стан — відомий острівцю DS", () => {
  assert.deepEqual({ ...PHASE_STATE }, { understanding: "reading", design: "thinking", dev: "working", checks: "checking", fixation: "finishing" });
  for (const [, input] of TABLE) assert.ok(Object.hasOwn(ISLAND_STATES, islandStateOf(input)));
});

for (const lang of ["uk", "en"]) {
  test(`слова (${lang}): усі 11 станів, рівно за таблицею 3.2`, () => assert.deepEqual(islandWords(tr(lang)), SPEC_WORDS[lang]));

  test(`модель (${lang}): назва, слово, жива область, бейдж, крапка, «+»`, () => {
    const m = islandAgentModel({ state: "waiting", t: tr(lang), awaiting: 2, open: 5, alert: true, pressed: true, addPressed: true });
    assert.equal(m.name, SPEC_NAME[lang]);
    assert.equal(m.live, `${SPEC_NAME[lang]}: ${SPEC_WORDS[lang].waiting}`);
    assert.deepEqual(m.count, { text: 2, tone: "warn" });
    assert.equal(m.alert, DICT[lang].agNoticed);
    assert.deepEqual(m.add, { label: DICT[lang].ptAskTip, kbd: null, pressed: true });
    assert.equal(m.pressed, true);
    assert.equal(m.key, "island");
    assert.equal(islandAgentModel({ state: "idle", t: tr(lang) }).live, SPEC_NAME[lang], "у спокої жива область — лише назва");
  });
}

test("бейдж: бурштиновий = чекають; без них нейтральний = відкриті; нуль — нічого", () => {
  const t = tr("uk");
  assert.deepEqual(islandAgentModel({ state: "idle", t, awaiting: 1, open: 3 }).count, { text: 1, tone: "warn" });
  assert.deepEqual(islandAgentModel({ state: "idle", t, awaiting: 0, open: 3 }).count, { text: 3, tone: "neutral" });
  assert.equal(islandAgentModel({ state: "idle", t }).count, null);
  assert.equal(islandAgentModel({ state: "idle", t }).alert, null);
});

test("чипи — лише в done, з підписом; вік стану (`.claude-age`) у моделі нема", () => {
  const t = tr("en"), chips = [{ label: "Home", icon: "page", attrs: "" }];
  assert.deepEqual(islandAgentModel({ state: "working", t, chips }).chips, []);
  const done = islandAgentModel({ state: "done", t, chips });
  assert.deepEqual(done.chips, chips);
  assert.equal(done.chipsLabel, SPEC_CHANGED.en);
  assert.ok(!("age" in done));
});

test("intro: 2440 мс (спека 8.1); модель віддає прапор як є", () => {
  assert.equal(INTRO_MS, 2440);
  assert.equal(islandAgentModel({ state: "idle", t: tr("uk"), intro: true }).intro, true);
  assert.equal(islandAgentModel({ state: "idle", t: tr("uk") }).intro, false);
});

test("модель проходить islandHTML для кожного стану й обох мов (контракт з компонентом)", () => {
  for (const lang of ["uk", "en"]) for (const state of Object.keys(ISLAND_STATES)) {
    const m = islandAgentModel({ state, t: tr(lang), chips: state === "done" ? [{ label: "A", icon: "page", attrs: "" }] : [] });
    assert.match(islandHTML({ agent: m, toolsHTML: "", chips: m.chips, chipsLabel: m.chipsLabel }), new RegExp(`data-state="${state}"`));
  }
});

test("changedChips: порядок дерева, лише змінені, id екрановано, дія — відкрити сторінку", () => {
  const flat = [{ page: { id: "a", name: "A" } }, { page: { id: 'b"x', name: "B" } }, { page: { id: "c", name: "C" } }];
  assert.deepEqual(changedChips(new Set(['b"x', "a"]), flat), [
    { label: "A", icon: "page", attrs: 'data-act="page" data-val="a"' },
    { label: "B", icon: "page", attrs: 'data-act="page" data-val="b&quot;x"' }]);
  assert.deepEqual(changedChips(new Set(), flat), []);
});
```

- [ ] **Step 2: red**

```bash
node --test tests/island-agent.test.mjs 2>&1 | grep -E "^# (pass|fail)|Cannot find"
```
Expected: module not found.

- [ ] **Step 3: implement**

```js
// app/island-agent.js
/**
 * Капсула «Агент» застосунку (спека компонентів 8.1, хвиля 4). Чисті функції: стан острівця за таблицею «перемагає перший рядок,
 * що збігся», слова й тексти з i18n, чипи змінених сторінок. Ні DOM, ні мережі, ні глобалів — `t` приходить параметром.
 * Кириличних рядкових літералів тут нема (`tests/i18n-literals.test.mjs`). Віку стану (`.claude-age`) нема: власник 01.12.2026.
 */
import { esc } from "./esc.js";

/** Довжина `appear` марки: `intro` на початку сесії, мс (спека 8.1). */
export const INTRO_MS = 2440;

/** Фаза конвеєра сервера (`CLAUDE_PHASES` у serve.py) → стан острівця. */
export const PHASE_STATE = Object.freeze({
  understanding: "reading", design: "thinking", dev: "working", checks: "checking", fixation: "finishing",
});
const SESSION = ["working", "waiting", "blocked", "done"];

/**
 * Стан острівця. `view` — `/api/claude-status` (`{state, phase}`); `flowAwaiting` / `flowWorking` — правки агента чекають
 * відповіді / в роботі (`summaryOfSources`); `setupMissing` — агента не налаштовано. Невідомий стан сесії — як «працює»
 * (так само, як бейдж Dock: `badgeFor`). Порядок рядків — таблиця 8.1.
 */
export function islandStateOf({ view = null, flowAwaiting = false, flowWorking = false, setupMissing = false } = {}) {
  const s = view && view.state ? (SESSION.includes(view.state) ? view.state : "working") : null;
  if (setupMissing) return "off";
  if (s === "blocked") return "stopped";
  if (s === "waiting") return "waiting";
  if (flowAwaiting) return "waiting";
  if (s === "working") return Object.hasOwn(PHASE_STATE, view.phase) ? PHASE_STATE[view.phase] : "working";
  if (flowWorking) return "editing";
  if (s === "done") return "done";
  return "idle";
}

/** Слово кожного стану поточної мови (усі йдуть у резерв ширини капсули). */
export function islandWords(t) {
  return {
    idle: t("agTitle"), reading: t("islWordReading"), thinking: t("islWordThinking"), working: t("islWordWorking"),
    checking: t("islWordChecking"), finishing: t("islWordFinishing"), editing: t("islWordEditing"), waiting: t("islWordWaiting"),
    done: t("islWordDone"), stopped: t("islWordStopped"), off: t("islWordOff"),
  };
}

/** Чипи «Змінені сторінки»: сторінки з `recent` (Set id) у порядку дерева; дія — та сама, що в рядка панелі. */
export function changedChips(recent, flat) {
  return flat.filter((f) => recent.has(f.page.id)).map((f) => ({
    label: String(f.page.name), icon: "page", attrs: `data-act="page" data-val="${esc(f.page.id)}"`,
  }));
}

/**
 * Модель `agent` для `islandHTML` / `setIslandAgent`. Бейдж: бурштиновий — чекають відповіді, інакше нейтральний — відкриті.
 * Червона крапка несе текст («Полотно помітило»), що йде в назву пігулки. «+» — той самий підпис, що й раніше (з «· G»).
 * Чипи лише в `done`. Жива область: у спокої — назва, інакше «назва: слово».
 */
export function islandAgentModel({ state, t, intro = false, pressed = false, awaiting = 0, open = 0, alert = false, addPressed = false, chips = [] }) {
  const words = islandWords(t);
  const name = t("agTitle");
  return {
    state, words, name,
    live: state === "idle" ? name : `${name}: ${words[state]}`,
    key: "island", intro: !!intro, pressed: !!pressed,
    count: awaiting > 0 ? { text: awaiting, tone: "warn" } : open > 0 ? { text: open, tone: "neutral" } : null,
    alert: alert ? t("agNoticed") : null,
    add: { label: t("ptAskTip"), kbd: null, pressed: !!addPressed },
    chips: state === "done" ? chips : [], chipsLabel: t("islChanged"),
  };
}
```

- [ ] **Step 4: green**

```bash
node --test tests/island-agent.test.mjs tests/i18n-literals.test.mjs tests/i18n-keys.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: `# fail 0`.

- [ ] **Step 5: commit**

```bash
git add -- app/island-agent.js tests/island-agent.test.mjs
gc "feat(острівець): модель капсули «Агент» — стан за таблицею 8.1, слова, бейдж, чипи змінених сторінок" app/island-agent.js tests/island-agent.test.mjs
```

- [ ] **Step 6: mutation proofs** (one at a time, each followed by `git checkout -- app/island-agent.js`):

| Mutation | Expected red |
|---|---|
| move `if (flowAwaiting) return "waiting";` above `if (s === "blocked")` | `сесія blocked сильніша за правки, що чекають` |
| `design: "reading"` in `PHASE_STATE` | `working / design`, `кожна фаза сервера має стан` |
| `INTRO_MS = 2000` | `intro: 2440 мс` |
| `chips: chips` unconditionally | `чипи — лише в done` |
| `setupMissing` moved below `done` | `агента не налаштовано` |

---

## Task 4: `ds.css` link, additive CSS, toast clearance

**Files:** modify `app/index.html` (link only), `app/styles.css` (additive); tests `tests/ds-wiring.test.mjs`, create `tests/island-wave4-css.test.mjs`.

- [ ] **Step 1: failing tests.** Append to `tests/ds-wiring.test.mjs`:

```js
test("інструмент: index.html вантажить ds.css після tokens.css і перед styles.css (острівець хвилі 4)", () => {
  const src = read("index.html");
  before(src, '<link rel="stylesheet" href="tokens.css">', '<link rel="stylesheet" href="ds.css">', "app/index.html");
  before(src, '<link rel="stylesheet" href="ds.css">', '<link rel="stylesheet" href="styles.css">', "app/index.html");
});

test("превʼю: ds.css і ds-*.js не їдуть у publish/shell/, обгортка превʼю не має острівця (інструменти — у смузі)", () => {
  const src = read("serve.py");
  const m = src.match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/);
  assert.ok(m);
  assert.doesNotMatch(m[1], /'ds[-.]/);
  const page = src.match(/PAGES_PREVIEW_PAGE = """([\s\S]*?)"""/)[1];
  assert.doesNotMatch(page, /ds\.css|id="hud"|class="island"/);
});
```
Create `tests/island-wave4-css.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { countLiterals } from "./_ds-ratchet.mjs";

const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const mine = rules.filter((r) => /\.ds-island|\.island:empty|:has\(.*ds-island/.test(r.sel));
const rule = (sel) => rules.find((r) => r.sel === sel);

test("правила острівця хвилі 4 є й пишуть лише токени (жодного літерала кольору, кегля, радіуса, тіні, часу, кривої)", () => {
  assert.ok(mine.length >= 8, `знайдено лише ${mine.length} правил`);
  const text = mine.map((r) => `${r.sel}{${r.body}}`).join("\n");
  assert.deepEqual(countLiterals(text), { "font-size": 0, radius: 0, shadow: 0, duration: 0, easing: 0, "z-index": 0, color: 0, uppercase: 0 });
});

test("інструменти всередині ds-island: токенні наведення/натиснуте/фокус/роздільник; наведення миттєве (М1)", () => {
  assert.match(rule(".ds-island .isl-btn:hover").body, /background:var\(--ds-hover\)/);
  assert.match(rule(".ds-island .isl-btn--on").body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn--on:hover").body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn:focus-visible").body, /outline:2px solid var\(--ds-focus\)/);
  assert.match(rule(".ds-island .isl-sep").body, /background:var\(--ds-line-2\)/);
  assert.match(rule(".ds-island .isl-btn").body, /width:var\(--ds-h-3\)[^}]*height:var\(--ds-h-3\)/);
  for (const r of mine) assert.doesNotMatch(r.body, /transition/, r.sel);
});

test("«Задачі»: капсула, чипи й жива область сховані, роздільник перед інструментами знято", () => {
  assert.match(rule("body.home-open .ds-island__agent,body.home-open .ds-island__chips,body.home-open .ds-island__live").body, /display:none/);
  assert.match(rule("body.home-open .ds-island__agent+.ds-island__tools").body, /margin-left:0[^}]*padding-left:0[^}]*box-shadow:none/);
});

test("тост і плашка піднімаються на --ds-h-island-chips, поки рядок чипів видно (не в чистому перегляді й не на «Задачах»)", () => {
  const toast = rules.find((r) => /\.cv-toast$/.test(r.sel) && /:has\(/.test(r.sel));
  const notice = rules.find((r) => /\.cv-notice$/.test(r.sel) && /:has\(/.test(r.sel));
  assert.ok(toast && notice, "правил підйому нема");
  assert.match(toast.body, /bottom:calc\(64px \+ var\(--ds-h-island-chips\)\)/);
  assert.match(notice.body, /bottom:calc\(106px \+ var\(--ds-h-island-chips\)\)/);
  assert.match(toast.sel, /:not\(\.cv-clean\)/);
  assert.match(toast.sel, /body:not\(\.home-open\)/);
});

test("база .isl-btn лишилась недоторканою — її вживає смуга превʼю (ext-bar)", () => {
  assert.match(rule(".isl-btn:hover").body, /background:rgba\(255,255,255,\.1\)/);
  assert.match(rule(".isl-sep").body, /width:1px/);
});
```

- [ ] **Step 2: red**

```bash
node --test tests/ds-wiring.test.mjs tests/island-wave4-css.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: failures for ds.css order and the missing rules.

- [ ] **Step 3: `index.html`.** Insert `<link rel="stylesheet" href="ds.css">` between the `tokens.css` and `styles.css` links.

- [ ] **Step 4: `styles.css`.** Insert after the `.isl-freeze--on{…}` rule (about line 243). Keep the base rules above it.

```css
/* Острівець хвилі 4 (спека компонентів 8.1): вигляд дає `.ds-island` (ds.css), тут — інструменти всередині нього на токенах.
   База `.isl-btn` вище лишається: її вживає смуга превʼю. Наведення миттєве (М1). */
.island:empty{display:none}
.ds-island .isl-tools{display:flex;align-items:center;gap:var(--ds-g-1)}
.ds-island .isl-btn{width:var(--ds-h-3);height:var(--ds-h-3);color:var(--ds-fg-1)}
.ds-island .isl-btn:hover{background:var(--ds-hover)}
.ds-island .isl-btn--on{background:var(--ds-selected)}
.ds-island .isl-btn--on:hover{background:var(--ds-selected)}
.ds-island .isl-btn:focus-visible{outline:2px solid var(--ds-focus);outline-offset:1px}
.ds-island .isl-sep{background:var(--ds-line-2)}
/* «Задачі»: стан агента — про макет, якого там нема */
body.home-open .ds-island__agent,body.home-open .ds-island__chips,body.home-open .ds-island__live{display:none}
body.home-open .ds-island__agent+.ds-island__tools{margin-left:0;padding-left:0;box-shadow:none}
/* рядок чипів (`done`) підіймає тост і плашку над собою */
html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .cv-toast{bottom:calc(64px + var(--ds-h-island-chips))}
html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .cv-notice{bottom:calc(106px + var(--ds-h-island-chips))}
```

- [ ] **Step 5: green and neighbours**

```bash
node --test tests/ds-wiring.test.mjs tests/island-wave4-css.test.mjs tests/css-guards.test.mjs tests/ds-ratchet.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: `# fail 0`. The ratchet does not rise, because the new rules use tokens only.

- [ ] **Step 6: commit**

```bash
git add -- tests/island-wave4-css.test.mjs
gc "style(острівець): ds.css у index.html, токенні правила інструментів у ds-island, ховання капсули на «Задачах», підйом тоста над рядком чипів" app/index.html app/styles.css tests/ds-wiring.test.mjs tests/island-wave4-css.test.mjs
```

- [ ] **Step 7: mutation proofs**

| Mutation | Expected red |
|---|---|
| remove the `ds.css` link | ds-wiring order test |
| add `transition:background .1s ease` to `.ds-island .isl-btn:hover` | the token-only test (duration and easing) and the "no transition" assertion |
| drop `body:not(.home-open)` from the toast `:has` selector | the toast rule test |
| delete the `body.home-open .ds-island__agent…` rule | the home test |

Run `git checkout -- app/styles.css app/index.html` after each.

---

## Task 5: switch the app to the DS island

**Files:** create `app/island-host.js`, `tests/live/island-wave4.test.mjs`; modify `app/index.html`, `app/app.js`, `app/island.js`, `app/styles.css` (the `.island` rules), `tests/island.test.mjs`, `tests/island-wave4-css.test.mjs`.

This is one atomic switch. Between its steps the live suite is red; it must be green at the commit.

- [ ] **Step 1: write the live test first (red).**

```js
// tests/live/island-wave4.test.mjs
/**
 * Острівець v2 у справжньому застосунку (спека компонентів 8.1, хвиля 4). Стан агента — лише в капсулі «Агент»:
 *   A таблиця станів: кожен стан дає марці позу, пігулці — слово (UK/EN) і назву, живій області — текст; ширина капсули стала;
 *   B одна оголошення на справжню зміну, жодного на перемальовку того самого стану; вузли не перестворюються;
 *   D intro: `appear` 2440 мс на початку сесії, не в `off`;
 *   E договір із полотном: рядок = --ds-h-island, рядок чипів = --ds-h-island-chips, один рядок, ширину не міняє;
 *     запас `--island-runway` = рядок + чипи + 2×12; тост піднято над чипами;
 *   F чипи = змінені сторінки, клік відкриває сторінку;
 *   G інструменти поруч із капсулою на місці й клікабельні; пігулка відкриває панель агента;
 *   H рядки «правки Флоу» таблиці 8.1: waiting, editing; пріоритет перед сесією;
 *   O `off`: хук не підключено й серцебиття нема; серцебиття сильніше.
 * Знімки (EN/UK, кожен стан): `DC_SHOT_DIR=<тека> live tests/live/island-wave4.test.mjs`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";
import { SPEC_POSE, SPEC_WORDS, SPEC_NAME, SPEC_CHANGED } from "../_island-words.mjs";

const PORT_BASE = 41000;
const SHOTS = process.env.DC_SHOT_DIR || null;
const PAGES = ["welcome", "home", "signup", "p4", "p5", "p6", "p7", "p8"];
const html = (id) => `<!doctype html><meta charset="utf-8"><title>${id}</title><body>${id}</body>`;
const FLOW = { version: 3, flows: [{ id: "a", title: "A", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "n1", page: "welcome", pos: { col: 1, row: 0 } }, { id: "n2", page: "home", pos: { col: 2, row: 0 } },
  { id: "n3", page: "signup", pos: { col: 3, row: 0 } }, { id: "e", kind: "end", pos: { col: 4, row: 0 } }],
  edges: [{ from: "s", to: "n1" }, { from: "n1", to: "n2", el: "go", label: "Go" }, { from: "n2", to: "n3" }, { from: "n3", to: "e" }], path: ["s", "n1", "n2", "n3", "e"] }] };
const edit = (id, n, patch = {}) => ({ id, n, kind: "relabel", flow: "a", target: { node: "n1", field: "label", next: "Привіт" }, text: `Правка ${n}`, why: "", status: "new",
  replies: [], by: "owner", at: "2026-11-28T10:00:00Z", prev: { value: "welcome" }, ...patch });
const QUESTION = [{ id: "fr_1", author: "AI", text: "Питання?", ts: "t", agent: true }];

let server, url, browser, it1;
test.before(async () => {
  const fx = taskFixture({ html, pages: PAGES });
  it1 = fx.it1;
  ({ child: server, url } = await startServer(fx.dir, { portBase: PORT_BASE }));
  browser = await chromium.launch();
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
});
test.after(async () => { await browser?.close(); server?.kill(); });

/** Що «каже» сервер: серцебиття, стан хука Claude Code, змінені сторінки. */
const ctl = { view: null, hook: "ok", recent: [] };
const sess = (state, phase) => ({ state, phase, note: "", age_s: 4 });
const SESSION = [["idle", null], ["reading", sess("working", "understanding")], ["thinking", sess("working", "design")],
  ["working", sess("working", "dev")], ["checking", sess("working", "checks")], ["finishing", sess("working", "fixation")],
  ["waiting", sess("waiting")], ["stopped", sess("blocked")], ["done", sess("done")]];

async function open({ lang = "uk", viewport = { width: 1440, height: 900 }, init = null } = {}) {
  const page = await browser.newPage({ viewport, reducedMotion: SHOTS ? "reduce" : "no-preference" });
  page.__errors = [];
  page.on("pageerror", (e) => page.__errors.push(String(e)));
  await page.addInitScript((l) => { try { localStorage.setItem("dc-lang", l); } catch { /* sandbox */ } }, lang);
  if (init) await page.addInitScript(init);
  const json = (route, body) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/claude-status", (route) => json(route, ctl.view ?? { state: null }));
  await page.route("**/api/agents-md*", (route) => json(route, { ok: true, claude: { state: "ok" }, hook: { state: ctl.hook } }));
  await page.route("**/api/it-stamp*", async (route) => { const r = await route.fetch(); const j = await r.json(); await route.fulfill({ response: r, json: { ...j, recent: ctl.recent } }); });
  await page.goto(`${url}/app/`);
  await page.waitForSelector("#pages-panel [data-page]", { timeout: 15000 });
  await page.waitForSelector("#hud .ds-island__pill");
  return page;
}
const poll = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const stateIs = (page, s) => page.waitForFunction((x) => document.querySelector("#hud .ds-island")?.dataset.state === x, s, { timeout: 9000 });
const introOver = (page) => page.waitForFunction(() => document.querySelector("#hud .ds-island__mark [data-am-slot]")?.dataset.amState !== "appear", null, { timeout: 8000 });
const read = (page) => page.evaluate(() => {
  const isl = document.querySelector("#hud .ds-island"), pill = isl.querySelector(".ds-island__pill");
  const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width * 100) / 100, h: Math.round(r.height * 100) / 100, x: r.x }; };
  return { state: isl.dataset.state, pose: pill.querySelector("[data-am-slot]").dataset.amState, label: pill.getAttribute("aria-label"),
    words: [...pill.querySelectorAll(".ds-island__w:not([data-reserve]):not([data-leaving])")].map((e) => e.textContent),
    live: isl.querySelector(".ds-island__live").textContent, capsule: box(isl.querySelector(".ds-island__agent")),
    row: box(isl.querySelector(".ds-island__row")), isl: box(isl) };
});
const token = (page, name) => page.evaluate((n) => { const d = document.createElement("div"); d.style.cssText = `position:absolute;visibility:hidden;height:var(${n})`;
  document.body.append(d); const h = d.getBoundingClientRect().height; d.remove(); return h; }, name);
const shoot = async (page, lang, name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(500);
  const v = page.viewportSize();
  await page.screenshot({ path: path.join(SHOTS, `island-${lang}-${name}.png`), clip: { x: v.width / 2 - 380, y: v.height - 150, width: 760, height: 150 } });
};
const acts = (page) => page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => e.dataset.act));
const flowFiles = (edits) => { writeFileSync(path.join(it1, "flow.json"), JSON.stringify(FLOW)); if (edits) writeFileSync(path.join(it1, "flow-edits.json"), JSON.stringify({ version: 1, edits })); };
const flowClean = () => { for (const n of ["flow.json", "flow-edits.json", "flow-edits.json.bak", ".flow-edits.lock"]) rmSync(path.join(it1, n), { force: true }); };
const openFlow = async (page) => { await page.click('#bar [data-act="mode"][data-val="flow"]'); await page.waitForSelector("#flow-root .fv-node"); };

for (const lang of ["uk", "en"]) {
  test(`A (${lang}): кожен стан — поза з таблиці 3.2, слово мови, назва «назва: слово», жива область; ширина капсули стала`, async () => {
    Object.assign(ctl, { view: null, hook: "ok", recent: [] });
    const page = await open({ lang });
    try {
      await introOver(page);
      const widths = new Set(), heights = new Set();
      for (const [state, view] of SESSION) {
        ctl.view = view; await poll(page); await stateIs(page, state); await page.waitForTimeout(450);
        const s = await read(page), word = SPEC_WORDS[lang][state], full = state === "idle" ? SPEC_NAME[lang] : `${SPEC_NAME[lang]}: ${word}`;
        assert.equal(s.pose, SPEC_POSE[state], `${state}: поза марки`);
        assert.deepEqual(s.words, [word], `${state}: видиме слово`);
        assert.equal(s.label, full, `${state}: назва пігулки`);
        assert.equal(s.live, full, `${state}: жива область`);
        widths.add(s.capsule.w); heights.add(s.row.h);
        await shoot(page, lang, state);
      }
      assert.equal(widths.size, 1, `ширина капсули скаче: ${[...widths]}`);
      assert.equal([...heights][0], await token(page, "--ds-h-island"), "рядок острівця = --ds-h-island");
      assert.deepEqual(page.__errors, []);
    } finally { await page.close(); }
  });
}

test("O: `off` — хук не підключено й серцебиття нема; свіже серцебиття доводить звʼязок і сильніше", async () => {
  for (const lang of ["uk", "en"]) {
    Object.assign(ctl, { view: null, hook: "missing", recent: [] });
    const page = await open({ lang });
    try {
      await stateIs(page, "off"); await introOver(page);
      const s = await read(page);
      assert.equal(s.pose, "off"); assert.deepEqual(s.words, [SPEC_WORDS[lang].off]);
      await shoot(page, lang, "off");
      ctl.view = sess("working", "dev"); await poll(page); await stateIs(page, "working");
    } finally { await page.close(); }
  }
});

test("B: одне оголошення на справжню зміну; жодного на перемальовку того самого стану; вузли не перестворюються", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open();
  try {
    await introOver(page);
    await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CanvasInspector, null, { timeout: 15000 });
    await page.evaluate(() => {
      const isl = document.querySelector("#hud .ds-island");
      window.__n = [isl, isl.querySelector(".ds-island__pill"), isl.querySelector(".ds-island__live"), isl.querySelector(".ds-island__word")];
      window.__live = 0;
      new MutationObserver((rs) => { window.__live += rs.length; }).observe(isl.querySelector(".ds-island__live"), { childList: true, characterData: true, subtree: true });
    });
    const n = () => page.evaluate(() => window.__live);
    ctl.view = sess("working", "dev"); await poll(page); await stateIs(page, "working"); await page.waitForTimeout(300);
    assert.equal(await n(), 1, "перша зміна — одне оголошення");
    for (let i = 0; i < 3; i++) await poll(page);
    ctl.view = { ...sess("working", "dev"), note: "інша нотатка", age_s: 99 }; await poll(page);
    await page.click('#hud [data-act="inspector"]'); await page.click('#hud [data-act="inspector"]');   // перемальовка інструментів
    await page.waitForTimeout(400);
    assert.equal(await n(), 1, "той самий стан, інші поля й перемальовка — нічого не оголошують");
    ctl.view = sess("waiting"); await poll(page); await stateIs(page, "waiting"); await page.waitForTimeout(300);
    assert.equal(await n(), 2, "справжня зміна — друге оголошення");
    assert.equal(await page.evaluate(() => {
      const isl = document.querySelector("#hud .ds-island");
      return [isl, isl.querySelector(".ds-island__pill"), isl.querySelector(".ds-island__live"), isl.querySelector(".ds-island__word")].every((el, i) => el === window.__n[i] && el.isConnected);
    }), true, "острівець перестворено");
  } finally { await page.close(); }
});

test("D: intro — `appear` 2440 мс на початку сесії, далі поза стану", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open({ init: () => {
    window.__poses = [];
    new MutationObserver(() => {
      const p = document.querySelector("#hud .ds-island__mark [data-am-slot]")?.dataset.amState, last = window.__poses.at(-1);
      if (p && (!last || last.p !== p)) window.__poses.push({ p, t: performance.now() });
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-am-state"] });
  } });
  try {
    await introOver(page);
    const [a, b] = await page.evaluate(() => window.__poses);
    assert.equal(a.p, "appear"); assert.equal(b.p, "idle");
    assert.ok(b.t - a.t >= 2440 && b.t - a.t <= 2800, `intro ${Math.round(b.t - a.t)} мс, чекали ≈2440`);
  } finally { await page.close(); }
});

test("E: договір із полотном — рядок = --ds-h-island, чипи = --ds-h-island-chips, один рядок, ширина й інструменти не рухаються; тост над чипами", async () => {
  Object.assign(ctl, { view: sess("working", "dev"), hook: "ok", recent: [] });
  const page = await open();
  try {
    await stateIs(page, "working"); await introOver(page);
    const [rowH, chipsH] = [await token(page, "--ds-h-island"), await token(page, "--ds-h-island-chips")];
    assert.deepEqual([rowH, chipsH], [36, 40], "токени змінились — договір із полотном перегляньте з контролером");
    const geo = () => page.evaluate(() => {
      const r = (el) => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, x: b.x }; };
      const c = document.querySelector("#hud .ds-island__chips");
      return { isl: r(document.querySelector("#hud .ds-island")), row: r(document.querySelector("#hud .ds-island__row")), tools: r(document.getElementById("isl-tools")),
        chips: c ? { ...r(c), scroll: c.scrollWidth > c.clientWidth, tops: [...c.querySelectorAll(".ds-chip")].map((e) => Math.round(e.getBoundingClientRect().top)), n: c.querySelectorAll(".ds-chip").length } : null };
    });
    const lifts = () => page.evaluate(() => { const mk = (cls) => { const d = document.createElement("div"); d.className = cls; document.body.appendChild(d); return d; };
      const toast = mk("cv-toast show"), notice = mk("cv-notice"); const out = { toast: getComputedStyle(toast).bottom, notice: getComputedStyle(notice).bottom }; toast.remove(); notice.remove(); return out; });
    const before = await geo();
    assert.equal(before.row.h, rowH, "рядок у спокої"); assert.equal(before.isl.h, rowH); assert.equal(before.chips, null);
    assert.deepEqual(await lifts(), { toast: "64px", notice: "106px" });
    ctl.view = sess("done"); ctl.recent = PAGES; await poll(page);
    await page.waitForFunction(() => document.querySelectorAll("#hud .ds-island__chips .ds-chip").length === 8, null, { timeout: 9000 });
    await page.waitForTimeout(600);
    const after = await geo();
    assert.equal(after.row.h, rowH, "рядок у done");
    assert.equal(after.chips.h, chipsH, "рядок чипів = --ds-h-island-chips");
    assert.equal(after.isl.h, rowH + chipsH, "острівець у done = рядок + чипи");
    assert.equal(after.isl.h + 2 * 12, rowH + chipsH + 24, "запас --island-runway = рядок + чипи + 2×12");
    assert.equal(new Set(after.chips.tops).size, 1, `чипи не в один рядок: ${after.chips.tops}`);
    assert.equal(after.chips.scroll, true, "вісім чипів мусять прокручуватись, а не розпирати острівець");
    assert.equal(after.isl.w, before.isl.w, "чипи розширили острівець");
    assert.equal(after.tools.x, before.tools.x, "інструменти зсунулись, коли прийшов done");
    assert.deepEqual(await lifts(), { toast: `${64 + chipsH}px`, notice: `${106 + chipsH}px` }, "тост не піднято над чипами");
    ctl.view = null; ctl.recent = []; await poll(page); await stateIs(page, "idle");
    await page.waitForFunction(() => !document.querySelector("#hud .ds-island__chips:not([data-leaving])"));
    await page.waitForTimeout(400);
    assert.deepEqual(await lifts(), { toast: "64px", notice: "106px" }, "тост лишився піднятим без чипів");
  } finally { await page.close(); }
});

for (const lang of ["uk", "en"]) {
  test(`F (${lang}): чипи — змінені сторінки з підписом; клік відкриває сторінку`, async () => {
    Object.assign(ctl, { view: sess("done"), hook: "ok", recent: ["home", "p5"] });
    const page = await open({ lang });
    try {
      await page.waitForFunction(() => document.querySelectorAll("#hud .ds-island__chips .ds-chip").length === 2, null, { timeout: 9000 });
      const names = await page.$$eval('#pages-panel [data-page="home"] .row-name, #pages-panel [data-page="p5"] .row-name', (els) => els.map((e) => e.textContent.trim()));
      assert.deepEqual(await page.$$eval("#hud .ds-island__chips .ds-chip", (els) => els.map((e) => e.textContent.trim())), names);
      assert.equal((await page.locator("#hud .ds-island__chips-label").textContent()).trim(), SPEC_CHANGED[lang]);
      await shoot(page, lang, "done-chips");
      await page.click('#hud .ds-island__chips .ds-chip[data-val="p5"]');
      await page.waitForSelector('#pages-panel [data-page="p5"][aria-selected="true"]', { timeout: 8000 });
    } finally { await page.close(); }
  });
}

test("G: інструменти поруч із капсулою на місці й клікабельні; пігулка відкриває панель агента; «+» озброює G", async () => {
  Object.assign(ctl, { view: null, hook: "ok", recent: [] });
  const page = await open();
  try {
    await page.waitForFunction(() => document.getElementById("frame").contentWindow?.CanvasInspector, null, { timeout: 15000 });
    assert.deepEqual(await acts(page), ["agent", "askagent", "comments", "inspector", "feedback"]);
    const small = await page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.act, Math.min(r.width, r.height)]; }).filter(([, m]) => m < 28));
    assert.deepEqual(small, [], "ціль кліку менша за 28");
    const pill = page.locator('#hud [data-act="agent"]');
    await pill.click(); await page.waitForSelector("#agent-panel:not([hidden])");
    assert.equal(await pill.getAttribute("aria-pressed"), "true");
    await pill.click(); await page.waitForSelector("#agent-panel", { state: "hidden" });
    assert.equal(await pill.getAttribute("aria-pressed"), "false");
    const add = page.locator('#hud [data-act="askagent"]');
    await add.click(); await page.waitForFunction(() => document.querySelector('#hud [data-act="askagent"]').getAttribute("aria-pressed") === "true");
    await add.click(); await page.waitForFunction(() => document.querySelector('#hud [data-act="askagent"]').getAttribute("aria-pressed") === "false");
    assert.deepEqual(page.__errors, []);
  } finally { await page.close(); }
});

test("H: правки Флоу — рядки таблиці 8.1: чекають → waiting (сильніше за сесію), в роботі → editing (слабше за сесію)", async () => {
  try {
    for (const lang of ["uk", "en"]) {
      Object.assign(ctl, { view: null, hook: "ok", recent: [] });
      flowFiles([edit("fe_aaaaaa", 1, { status: "working", replies: QUESTION })]);
      let page = await open({ lang }); await openFlow(page);
      await stateIs(page, "waiting");
      assert.equal((await page.locator("#hud .ds-island__count .ds-badge--warn").textContent()).trim(), "1");
      assert.equal((await read(page)).pose, "ask");
      await shoot(page, lang, "waiting-flow-edits");
      ctl.view = sess("working", "dev"); await poll(page); await page.waitForTimeout(600);
      assert.equal((await read(page)).state, "waiting", "правки, що чекають, сильніші за working");
      await page.close();

      ctl.view = null;
      flowFiles([edit("fe_bbbbbb", 1, { status: "working" })]);
      page = await open({ lang }); await openFlow(page);
      await stateIs(page, "editing");
      const s = await read(page);
      assert.equal(s.pose, SPEC_POSE.editing); assert.deepEqual(s.words, [SPEC_WORDS[lang].editing]);
      await shoot(page, lang, "editing");
      ctl.view = sess("working", "checks"); await poll(page); await stateIs(page, "checking");
      await page.close();
    }
  } finally { flowClean(); }
});
```

Run (expect red: no `.ds-island` yet):
```bash
live tests/live/island-wave4.test.mjs 2>&1 | grep -E "^# (pass|fail)|Timeout" | head -5
```

- [ ] **Step 2: failing unit test for `island.js` (tools only).** In `tests/island.test.mjs`:
  - Add:
```js
test("острівець застосунку: капсулу «Агент» малює ds-island — в інструментах її нема (хвиля 4)", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", team: true, gArmed: true, agent: { on: true, open: 3, awaiting: 1, markState: "work", red: true } });
  for (const gone of ['data-act="agent"', 'data-act="askagent"', "isl-agent", "isl-agentgrp", "ap-q", "ap-n", "ap-w", "data-am-slot"]) assert.ok(!h.includes(gone), gone);
  assert.ok(h.startsWith('<button class="isl-btn'), "після капсули одразу «Коментарі»; роздільник дає ds-island");
});
```
  - Update expectations: `acts(...)` lists drop `"agent","askagent"` (lines 12, 19, 110 and similar); line 14 becomes `assert.ok(h.lastIndexOf("isl-sep") > h.indexOf('data-act="inspector"'))` with no "after pill" separator assertion.
  - The "Deai без опції `tools`" byte test (line 124) becomes `CMT_BTN(true, 3, "Коментар · C") + INSP_BTN(true) + SEP + BUG_BTN` and `CMT_BTN… + BUG` variants. Delete `ASK_BTN`, `AGENT_BTN`, `GRP`.
  - Delete the tests at lines ~200-262 about the pill (`пігулка «Агент»…`), ~304-327 about `askagent` inside the group, and `UI-07` (~345). Keep the preview `tools:` tests and the "flow-2g1" tool tests, with the leading `agent` act removed from their `acts` lists.
  - The `«Флоу» з редагуванням: порядок` test now starts at `fxtool` (`V H | S D A | коментарі | баг`).
```bash
node --test tests/island.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: red until Step 4.

- [ ] **Step 3: host module.**

```js
// app/island-host.js
/**
 * Острівець застосунку: DOM-обгортка над `islandHTML` / `setIslandAgent` (спека компонентів 8.1). Будується РАЗ при старті;
 * далі міняється лише на місці — жива область не перестворюється, інакше оголошувалась би щоразу. Інструменти (`island.js`)
 * живуть у `#isl-tools` усередині `.ds-island__tools`.
 *
 * Міст до делегації `#hud` (`data-act` → `BAR_ACTIONS`): ds-island не дає `data-*` на пігулці й «+», тож їх ставимо тут,
 * після кожної вставки й оновлення (ідемпотентно). Це тимчасово — див. «Needs from DS».
 */
import { islandHTML, setIslandAgent } from "./ds-island.js";
import { mountMarks } from "./agent-mark.js";

const TOOLS = '<div id="isl-tools" class="isl-tools"></div>';

function bridge(host) {
  host.querySelector('[data-island="agent"]')?.setAttribute("data-act", "agent");
  host.querySelector('[data-island="add"]')?.setAttribute("data-act", "askagent");
}

/** Побудувати острівець у `host` (порожній `.island`). `agent` — модель `islandAgentModel`. */
export function mountIsland(host, agent) {
  host.innerHTML = islandHTML({ agent, toolsHTML: TOOLS, chips: agent.chips, chipsLabel: agent.chipsLabel });
  mountMarks(host);
  bridge(host);
}

/** Змінити стан на місці. Повертає масив анімацій `setIslandAgent`. */
export function updateIsland(host, agent, env) {
  const anims = setIslandAgent(host.querySelector(".ds-island"), agent, env);
  bridge(host);
  return anims;
}
```

- [ ] **Step 4: wire the app.**

`app/index.html`, replace lines 20-26 (comment and `#hud`):
```html
<!-- Острівець унизу робочої області (12.10.2026; інтерактивний — 0.25.0; Visual v2, хвиля 4): `.island` — лише розміщення,
     вміст (`.ds-island`: капсула «Агент» зі станом, інструменти в `#isl-tools`, рядок чипів у `done`, прихована жива область
     `role="status"`) будує `island-host.js`. Кнопки в живу область не входять. -->
<div id="hud" class="cv-hud"><div class="island" role="group" aria-label="Інструменти"></div></div>
```

`app/app.js`:
1. Line 36 → `import { applyBadge, badgeFor } from './claude-status.js';`. After the `island.js` import (line 85) add:
```js
import { browserEnv } from './motion.js';
import { INTRO_MS, changedChips, islandAgentModel, islandStateOf } from './island-agent.js';
import { mountIsland, updateIsland } from './island-host.js';
```
2. Replace lines 1253-1255:
```js
const hudEl = document.getElementById('hud');
const islandEl = hudEl.querySelector('.island');
/* Початок сесії: від нього рахується `intro` марки (спека 8.1). Острівець будуємо РАЗ, у спокої; далі — лише `updateIsland`
   (`paintIslandAgent`). Стан тут не читаємо: змінні нижче ще в TDZ. */
const islandBoot = performance.now();
const islandEnv = browserEnv();
mountIsland(islandEl, islandAgentModel({ state: 'idle', t, intro: true }));
const islTools = document.getElementById('isl-tools');
```
3. `paintIsland` (about line 1329): fix the doc line to say "сегмент Claude веде `paintIslandAgent`"; remove `const sum = agentSummary();`; remove `agent: { on: agentOpen, … },` from the `islandToolsHTML` call; replace `if (writeKeepFocus(islTools, html, islHtmlLast)) { islHtmlLast = html; mountMarks(islTools); }` with:
```js
  if (writeKeepFocus(islTools, html, islHtmlLast)) islHtmlLast = html;
  islandReady = true;
  paintIslandAgent();
```
4. Next to `let islHtmlLast = null;` (about line 1295) add `let islandReady = false; let islandAgentKey = '';`.
5. After `paintIsland` add:
```js
/* ===== Капсула «Агент» в острівці (спека 8.1) ===== */
/* «Агент не налаштовано» (рядок 1 таблиці): хук Claude Code цього простору не підключено І свіжого серцебиття нема (серцебиття
   доводить, що звʼязок є). Читаємо раз на простір з `GET /api/agents-md` (той самий, що в розділі «AGENTS.md»), але не через
   `agentsSt`: той перемальовує сторінку «Підключення». Збій чи невідомий стан — не `off`. */
const hookSt = { sid: null, state: null };
const agentSetupMissing = () => hookSt.state === 'missing' && !claudeView?.state;
function ensureHookState() {
  const sid = spaceNow()?.id ?? null;
  if (!sid || hookSt.sid === sid) return;
  hookSt.sid = sid; hookSt.state = null;
  api(`/api/agents-md?space=${encodeURIComponent(sid)}`).then((r) => {
    if (hookSt.sid !== sid) return;
    hookSt.state = typeof r?.hook?.state === 'string' ? r.hook.state : null;
    paintIslandAgent();
  }, () => {});
}
/** Стан острівця за таблицею 8.1 і перемальовка НА МІСЦІ (`setIslandAgent`); без змін моделі — нічого не чіпаємо. */
function paintIslandAgent() {
  if (!islandReady) return;
  ensureHookState();
  const sum = agentSummary();
  const state = islandStateOf({ view: claudeView, flowAwaiting: sum.awaiting > 0, flowWorking: sum.markState === 'work', setupMissing: agentSetupMissing() });
  const chips = state === 'done' ? changedChips(recentPages, flattenPages(panelPages)) : [];
  const agent = islandAgentModel({ state, t, intro: performance.now() - islandBoot < INTRO_MS, pressed: agentOpen,
    awaiting: sum.awaiting, open: sum.open, alert: sum.redDot, addPressed: gArmed(), chips });
  const key = JSON.stringify(agent);
  if (key === islandAgentKey) return;
  islandAgentKey = key;
  updateIsland(islandEl, agent, islandEnv);
}
setTimeout(paintIslandAgent, INTRO_MS + 50);   // intro скінчився: марка переходить у позу стану
```
6. Lines 3184 and 3287: `islTools.querySelector('[data-act="agent"]')` becomes `islandEl.querySelector('[data-act="agent"]')`.
7. Replace the comment block and `paintClaude` (about lines 8720-8746). Remove `const claudeHud = …`:
```js
/* Стан Claude (ідея 02.09.2026; острівець і бейдж — 12.10.2026; Visual v2 — стан у капсулі «Агент»). Сервер віддає статус лише
   поки серцебиття від мода pipeline-band свіже (TTL у `serve.claude_view`), тож тут ми нічого не «знімаємо» — просто питаємо.
   ⛔ Опит іде і в ПРИХОВАНОМУ вікні: … (решту коментаря про бейдж залишити як є) */
function paintClaude(force = false) {
  paintIslandAgent();
  const kind = badgeFor(claudeView);
  if (force || kind !== claudeBadge) { claudeBadge = kind; applyBadge(navigator, kind); }
}
```
8. In the `it-stamp` interval, directly after `paintRecentDots();` (about line 8897) add `paintIslandAgent();`.

`app/island.js`: drop the `agentMarkSlot` import, `askBtn`, `agentBtn`, the `agent = {}` option, and the `parts.push(\`<div class="isl-agentgrp…`)` line (the separator after the group goes with it). Update the header comment: "Капсула «Агент» і стан Claude живуть в `ds-island` (`island-host.js`); тут — лише інструменти".

`app/styles.css` (`.island` only; the dead claude/agent rules go in Task 7):
```css
/* було 218-220 */
.island{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:inline-flex;max-width:calc(100% - 28px);pointer-events:auto}
```
Delete the `@media (prefers-reduced-motion:reduce){.island{transition:none}…}` line (about 232) and `.island{background:var(--s1)}` (about 2943).

`tests/island-wave4-css.test.mjs` add:
```js
test("`.island` — лише розміщення: вигляд дає .ds-island; фону, тіні, радіуса, відступів, переходу нема ніде", () => {
  const b = rule(".island").body;
  assert.match(b, /position:absolute/); assert.match(b, /pointer-events:auto/);
  assert.doesNotMatch(b, /background|box-shadow|border-radius|padding|transition|color:/);
  assert.ok(!rules.some((r) => r.sel === ".island" && r !== rule(".island")), "друге правило `.island`");
});
```

- [ ] **Step 5: green**

```bash
node --test tests/island.test.mjs tests/island-wave4-css.test.mjs tests/css-guards.test.mjs tests/tooltip.test.mjs 2>&1 | grep -E "^# (pass|fail)"
live tests/live/island-wave4.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: `# fail 0` for both. The `css-guards` line-898 test (`.island{pointer-events:auto}`) must stay green.

If the first load throws a TDZ `ReferenceError` in `paintIslandAgent`, check that `islandReady` is declared before the first `paintClaude(true)` call. It is declared at about line 1295, so this should not happen.

If `editing` or `waiting` are not reached in H, inspect `await page.evaluate(() => window.__dcAgentItems())`. The assumed mapping is `status:"working"` without an agent question gives item state `working`, and with a question gives `awaiting`.

- [ ] **Step 6: commit**

```bash
git add -- app/island-host.js tests/live/island-wave4.test.mjs
gc "feat(острівець): застосунок будує острівець через islandHTML і міняє лише setIslandAgent; #claude-hud зникає з розмітки й app.js" app/island-host.js app/index.html app/app.js app/island.js app/styles.css tests/island.test.mjs tests/island-wave4-css.test.mjs tests/live/island-wave4.test.mjs
```

- [ ] **Step 7: mutation proofs.** Run `live tests/live/island-wave4.test.mjs` after each mutation, then `git checkout -- <file>`.

| Mutation | Expected red |
|---|---|
| in `paintIslandAgent`, `state` forced to `'idle'` | A, H |
| `updateIsland(…)` replaced with `mountIsland(islandEl, agent)` | B (identity and announcements) |
| `INTRO_MS = 1000` in `island-agent.js` | D (and the unit test) |
| add `.ds-island__row{height:44px}` to `styles.css` | A and E (row height) |
| add `.ds-island__chips{flex-wrap:wrap;width:auto}` to `styles.css` | E (one line and width) |
| delete the toast `:has` rules | E (toast) |
| delete the `body.home-open .ds-island__agent…` rule | `claude-status` F after Task 6 |
| make `bridge()` a no-op | G (`acts` list lacks `agent`/`askagent`) |
| `setupMissing` always `false` | O |

---

## Task 6: migrate the other live tests

**Files:** the live tests listed below. Run each file separately with `live <file>`.

- [ ] **Step 1: mechanical selector replacements** (BSD and GNU safe):

```bash
perl -pi -e 's/#isl-tools \[data-act="(agent|askagent)"\]/#hud [data-act="$1"]/g' \
  tests/live/overview-comments.test.mjs tests/live/agent-sources.test.mjs tests/live/pin-tools.test.mjs \
  tests/live/flow-2c-e2e.test.mjs tests/live/flow-edits.test.mjs tests/live/flow-2g1.test.mjs
perl -pi -e 's/\.ap-q\b/.ds-island__count .ds-badge--warn/g; s/\.ap-n\b/.ds-island__count .ds-badge:not(.ds-badge--warn)/g; s/\.ap-w\b/.ds-island__alert/g' \
  tests/live/agent-sources.test.mjs tests/live/flow-edits.test.mjs
git diff --stat -- tests/live
```
The badge, the dot and the mark slot are all inside the pill, so `${pill} …` selectors keep working.

- [ ] **Step 2: manual edits**

| File | Edit |
|---|---|
| `flow-edits.test.mjs` (about line 82) | `document.querySelector("#isl-tools button")?.dataset.act` becomes `document.querySelector("#hud button[data-act]")?.dataset.act`; "перша" now means first in `#hud`. The pill still has `[data-am-slot][data-am-key="island"][data-am-size="22"]` and `svg.am`. |
| `flow-2g1.test.mjs` (about 259-262) | `#isl-tools .isl-agentgrp [data-act="askagent"]` becomes `#hud .ds-island__agent [data-act="askagent"]`; the `:not(.isl-agentgrp …)` form becomes `:not(.ds-island__agent [data-act="askagent"])`. |
| `flow-2g1-ui.test.mjs` test 8 (about 334, 340) | `#isl-tools .isl-agent` becomes `#hud .ds-island__pill`. |
| `flow-2g1-ui.test.mjs` test 15 (about 457-459) | background of `.island` becomes `.ds-island` (still opaque). The "+" check becomes `#hud [data-island="add"]` and expects the DS contract `[28, 28]` (`ds-btn--sm`, icon only) with `borderTopWidth` `"0px"`. If it measures otherwise, report it as a DS fact, do not bend the test. The port assertion stays. |
| `tabs.test.mjs` 44, 175 | `islandActs = (page) => page.$$eval("#hud button[data-act]", (els) => els.filter((e) => e.offsetParent !== null).map((e) => e.dataset.act))`. Line 175 becomes `[...document.querySelectorAll("#hud button[data-act]")].filter((e) => e.offsetParent !== null).length === 4`. |
| `ext-shell.test.mjs` 356, 379 | add `.ds-island, .ds-island__agent` to the zero-count selector lists (the preview must never get the DS island). |
| `shell-bar.test.mjs` | no code change expected; the loop clicks `agent` and `askagent` through the bridge as before. |
| `claude-status.test.mjs` | see the snippets below. |

`claude-status.test.mjs`. Update the header comment: A/B/F/G/H/I now describe the island capsule.

Helper:
```js
const island = (page) => page.evaluate(() => document.querySelector("#hud .ds-island__live")?.textContent.trim() ?? null);
```
A+B becomes "the island is always there; the status is in the capsule":
```js
test("A+B: удар → капсула «Агент» показує стан; сервер сказав «згасло» → повертається «Агент» (острівець не зникає)", async (t) => {
  const { page, url } = await boot(t, 0);
  let stub = null;
  await page.route("**/api/claude-status", (route) => (stub
    ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(stub) }) : route.continue()));
  await page.goto(`${url}/app/`);
  await page.waitForSelector("#pages-panel [data-page]", { timeout: 15000 });
  assert.equal(await page.locator("#hud .ds-island").getAttribute("data-state"), "idle");
  const r = await fetch(`${url}/api/claude-status`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ task: "fixture", phase: "design", status: "in_progress", note: "Іт.1", session: "live" }) });
  assert.ok(r.ok);
  await page.waitForFunction(() => document.querySelector("#hud .ds-island")?.dataset.state === "thinking", null, { timeout: 12000 });
  assert.equal(await island(page), "Агент: Думає");
  assert.equal(await page.locator("#bar .claude-chip, #bar .claude-island, #claude-hud").count(), 0, "старий статус лишився");
  /* унизу й по центру ВІКНА — блок geo з `#hud .island` лишається як був */
  stub = { state: null };
  await page.waitForFunction(() => document.querySelector("#hud .ds-island")?.dataset.state === "idle", null, { timeout: 12000 });
  assert.equal(await island(page), "Агент");
});
```
F/G/H: replace every `#claude-hud .claude-island` with `#hud .ds-island__agent`. `shown()` stays the same with the new selector.
- In F the "Задачі" tail still holds: the capsule is `display:none` (so `shown()` is false), `#hud .island` count is 1, and the visible acts are `["feedback"]` (use the `islandActs` expression from `tabs.test.mjs`, not `.isl-btn`).
- In F the toast and notice base lifts `64px/106px` stay (no chips in `working`).

I is rewritten as "polling does not touch the live region":
```js
test("I: опит не пересотворює острівець — вузли ті самі, жива область мовчить, поки стан той самий (вік росте)", async (t) => {
  const { page, url } = await boot(t, 700);
  let n = 1;
  await page.route("**/api/claude-status", (route) => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ state: "working", phase: "design", note: "", age_s: n++ * 40 }) }));
  await page.goto(`${url}/app/`);
  await page.waitForFunction(() => document.querySelector("#hud .ds-island")?.dataset.state === "thinking", null, { timeout: 12000 });
  await page.evaluate(() => {
    const isl = document.querySelector("#hud .ds-island"), live = isl.querySelector(".ds-island__live");
    window.__isl = isl; window.__live = live; window.__muts = 0;
    new MutationObserver((r) => { window.__muts += r.length; }).observe(live, { childList: true, characterData: true, subtree: true });
  });
  await page.waitForTimeout(13000);   // щонайменше два опити (5 с) з іншим віком
  const kept = await page.evaluate(() => ({ isl: document.querySelector("#hud .ds-island") === window.__isl,
    live: document.querySelector("#hud .ds-island__live") === window.__live, muts: window.__muts }));
  assert.deepEqual(kept, { isl: true, live: true, muts: 0 }, "острівець пересотворено або жива область оголошувала без зміни стану");
});
```
The badge tests D/E/J/K/L/M stay as they are.

- [ ] **Step 3: run every touched file, one per command**

```bash
for f in claude-status tabs shell-bar ext-shell pin-tools agent-sources flow-edits flow-2g1 flow-2g1-ui flow-2c-e2e overview-comments; do echo "== $f"; live tests/live/$f.test.mjs 2>&1 | grep -E "^# (pass|fail)|not ok" ; done
```
Expected: each `# fail 0`. A failure that is not a selector but a behavioural difference (for example the old pill's `.isl-btn` size or a keyboard order) is a regression. Fix the app, not the test.

- [ ] **Step 4: commit**

```bash
gc "test(острівець): живі тести — капсула «Агент» у #hud, бейдж і крапка в ds-island, стан у капсулі замість таблички" tests/live/claude-status.test.mjs tests/live/tabs.test.mjs tests/live/shell-bar.test.mjs tests/live/ext-shell.test.mjs tests/live/pin-tools.test.mjs tests/live/agent-sources.test.mjs tests/live/flow-edits.test.mjs tests/live/flow-2g1.test.mjs tests/live/flow-2g1-ui.test.mjs tests/live/flow-2c-e2e.test.mjs tests/live/overview-comments.test.mjs
```

---

## Task 7: delete the legacy and guard it

**Files:** modify `app/claude-status.js`, `app/i18n.js`, `app/styles.css`, `app/island.js` (only if comments mention the old names), `tests/claude-status.test.mjs`, `tests/css-guards.test.mjs`, `tests/flow-2g1ui-css.test.mjs`, `tests/shell-bar.test.mjs` (comment); create `tests/island-v2-wiring.test.mjs`.

- [ ] **Step 1: failing guard**

```js
// tests/island-v2-wiring.test.mjs
/* Острівець v2 у застосунку (спека компонентів 8.1): старі вузли й імена не повертаються. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DICT } from "../app/i18n.js";

const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");
const LEGACY = /claudeHud|claude-hud|isl-claude|claude-island|claude-dot|claude-age|lbl-claude|islandParts|ISLAND_SHELL|claude-pulse/;

test("старий статус-табличка Claude зникла з розмітки, коду, стилів і словника", () => {
  for (const f of ["index.html", "app.js", "claude-status.js", "island.js", "styles.css", "i18n.js"]) assert.doesNotMatch(read(f), LEGACY, f);
  for (const lang of ["uk", "en"]) for (const k of ["claudeWorking", "claude_waiting", "claude_blocked", "claude_done", "ageMin"]) {
    assert.equal(DICT[lang][k], undefined, `${lang}.${k}`);
  }
});

test("стилі: правил старої пігулки (.isl-agent*, .ap-*) і групи нема", () => {
  assert.doesNotMatch(read("styles.css").replace(/\/\*[\s\S]*?\*\//g, ""), /\.(isl-agent|isl-agentgrp|isl-agent-add|ap-q|ap-n|ap-w|ap-t)\b/);
});

test("island.js: лише інструменти — пігулки й «+» агента в ньому нема, imports марки нема", () => {
  assert.doesNotMatch(read("island.js"), /isl-agent|agentBtn|askBtn|data-act="agent"|data-act="askagent"|agentMarkSlot/);
});

test("app.js: острівець будується раз і міняється лише через updateIsland; paintClaude кличе paintIslandAgent; intro з INTRO_MS", () => {
  const src = read("app.js");
  assert.match(src, /mountIsland\(islandEl, islandAgentModel\(/);
  assert.equal((src.match(/mountIsland\(/g) ?? []).length, 1, "острівець перебудовується");
  assert.match(src, /updateIsland\(islandEl, agent, islandEnv\)/);
  assert.match(src, /function paintClaude\(force = false\) \{\s*paintIslandAgent\(\);/);
  assert.match(src, /performance\.now\(\) - islandBoot < INTRO_MS/);
  assert.doesNotMatch(src, /islTools\.querySelector\('\[data-act="agent"\]'\)/, "пігулка не в #isl-tools");
});

test("превʼю не отримує острівця: ds.css, ds-*.js і island-host.js не їдуть у publish/shell/", () => {
  const m = read("serve.py").match(/SHELL_MODULES\s*=\s*\(([\s\S]*?)\)/)[1];
  assert.doesNotMatch(m, /'ds[-.]|island-host|island-agent/);
});
```
Run:
```bash
node --test tests/island-v2-wiring.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: red.

- [ ] **Step 2: remove the legacy**
  - `app/claude-status.js`: delete `islandParts` (with `STATES`, which is used only there), `ISLAND_SHELL`, the `t` import, and the header sentence about the island tile. The header says "бейдж на іконці… `#claude-hud` … в `app.js`" and becomes "опит `/api/claude-status` і `navigator` — в `app.js`; острівець — `island-agent.js`". Keep `badgeFor` and `applyBadge`.
  - `app/i18n.js`: delete `claudeWorking`, `claude_waiting`, `claude_blocked`, `claude_done`, `ageMin` in both blocks.
  - `app/styles.css`, delete:
    - `.isl-claude{…}`, `.isl-claude:empty{…}`, `.claude-island{…}`, `.claude-island .lbl-claude`, `.claude-island .claude-age`, `.claude-dot`, the four `.claude-island--*` rules and `@keyframes claude-pulse` (about lines 221-232);
    - `.isl-claude:not(:empty)+.isl-tools::before` (234), `body.home-open .isl-claude{display:none}` (250), `body.home-open .isl-tools::before{display:none}` (251);
    - inside the `/* flow-2b: Т-Б16 */` block: `.isl-btn.isl-agent`, `.isl-agent .am-slot`, `.isl-agent .ap-t`, `.isl-agent .ap-q,.isl-agent .ap-n`, `.isl-agent .ap-q`, `.isl-agent .ap-n`, `.isl-agent .ap-w`, `.isl-agentgrp*`, `.isl-btn.isl-agent-add*` (about 2729-2742);
    - `.isl-btn.isl-agent-add{…}` (about 2944), `.isl-btn.isl-agent-add:not(.isl-btn--on):hover{…}` (2945), `.isl-agentgrp{padding-right:0}` (2946).
    Keep `.fv-obadge*` and the other Т-Б16 rules. Run `grep -n "claude-\|isl-agent\|\.ap-" app/styles.css` and expect nothing.
  - `tests/claude-status.test.mjs`: the import becomes `import { applyBadge, badgeFor } from "../app/claude-status.js";`. Delete the tests at lines 58-93 (`islandParts: …` ×3 and `ISLAND_SHELL: …`). Keep the badge tests.
  - `tests/css-guards.test.mjs`: delete the four `.isl-agent .ap-*` assertions (about 1075-1078) and the `.isl-btn.isl-agent` `width:auto` assertion (1093). Keep the `.fv-obadge*` ones and the color-literal check. Keep lines 885-899.
  - `tests/flow-2g1ui-css.test.mjs` test "UI-07/09" becomes:
```js
test("UI-09: `.island` — лише розміщення (непрозорий фон дає .ds-island); порт — 1,7 px", () => {
  assert.doesNotMatch(block, /\.island\{[^}]*background/);
  assert.match(block, /\.fv-port\{[^}]*border-width:0[^}]*box-shadow:inset 0 0 0 1\.7px var\(--sel-ink\)/);
  assert.match(block, /\.fv-port\.on\{[^}]*box-shadow:inset 0 0 0 1\.7px var\(--sel-ink\)/);
});
```
  - `tests/shell-bar.test.mjs` (about 344): fix the comment ("стан Claude — у капсулі «Агент» острівця `#hud`"); keep the regexp.

- [ ] **Step 3: green, all unit**

```bash
node --test tests/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: `# fail 0`. If the ratchet test is red with "знімок завищений", that is expected: Task 8.

- [ ] **Step 4: commit (two commits)**

```bash
gc "refactor(острівець): прибрано islandParts, ISLAND_SHELL, ключі claude_*/ageMin і застарілі правила styles.css (.isl-claude, .claude-*, .isl-agent*, .ap-*)" app/claude-status.js app/i18n.js app/styles.css tests/claude-status.test.mjs tests/css-guards.test.mjs tests/flow-2g1ui-css.test.mjs tests/shell-bar.test.mjs
git add -- tests/island-v2-wiring.test.mjs
gc "test(острівець): охоронець — старі вузли, імена й ключі не повертаються; острівець будується раз" tests/island-v2-wiring.test.mjs
```

- [ ] **Step 5: mutation proofs** (after each: `git checkout -- <file>`)

| Mutation | Expected red |
|---|---|
| add `.claude-age{color:red}` to `styles.css` | legacy guard |
| re-add `export const ISLAND_SHELL = ""` to `claude-status.js` | legacy guard |
| re-add `claude_done: 'x'` to the UK block of `i18n.js` | dictionary guard |
| call `mountIsland(` a second time in `app.js` | "острівець перебудовується" |
| in `paintClaude` remove `paintIslandAgent();` | `paintClaude кличе …` |
| add `'ds-island.js',` to `SHELL_MODULES` | preview guard (also `ds-wiring`) |

---

## Task 8: ratchet re-snapshot (own commit)

**Files:** `tests/_ds-ratchet.json` only.

- [ ] **Step 1: see the drop**
```bash
node --test tests/ds-ratchet.test.mjs 2>&1 | grep -E "not ok|expected|actual|# (pass|fail)" | head
```
Expected: red "знімок завищений".
- [ ] **Step 2: update**
```bash
UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs 2>&1 | grep -E "^# (pass|fail)"
git diff -- tests/_ds-ratchet.json
```
Expected: every number is at or below baseline (`font-size 319`, `radius 177`, `shadow 77`, `duration 16`, `easing 10`, `z-index 35`, `color 69`, `uppercase 18`). `z-index` and `uppercase` are unchanged. `color`, `radius`, `shadow`, `duration`, `easing` and `font-size` go down. If any number is higher, a new rule used a literal: fix the rule, do not commit.
- [ ] **Step 3: rerun without the flag, then commit**
```bash
node --test tests/ds-ratchet.test.mjs 2>&1 | grep -E "^# (pass|fail)"
gc "chore(ds): знімок храповика після хвилі 4 — літерали старого острівця прибрано зі styles.css" tests/_ds-ratchet.json
```
- [ ] **Step 4: mutation proof.** Add `.x{font-size:14px}` to `styles.css`, run `node --test tests/ds-ratchet.test.mjs`. Expected: red (count above the snapshot). Then `git checkout -- app/styles.css`.

---

## Task 9: regression sweep (nothing elsewhere in the island regressed)

- [ ] **Step 1: unit and Python**
```bash
node --test tests/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"
python3 -B -m unittest discover -s tests 2>&1 | tail -3
node --test commenter/test/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```
Expected: all green, including `pwa.test.mjs` and `test_serve.py` (the `SHELL_MODULES` closure is unchanged, since `island.js` only lost an import).
- [ ] **Step 2: DS files untouched**
```bash
git diff --stat aeb716b -- app/agent-mark.js app/ds-*.js app/ds.css CHANGELOG.md VERSION
```
Expected: empty output.
- [ ] **Step 3: live, one file per command**
```bash
for f in island-wave4 claude-status tabs shell-bar ext-shell clean-view shell-palette pwa pin-tools agent-sources flow-edits flow-2g1 flow-2g1-ui flow-2c-e2e comments-team overview-comments comments-panel module-tools frame-nav-commenter feedback ds-gallery ds-motion ds-ref; do echo "== $f"; live tests/live/$f.test.mjs 2>&1 | grep -E "^# (pass|fail)|^not ok"; done
```
Expected: every file `# fail 0`.
- The tool-next-to-pill set (＋ target bug) is covered by `island-wave4` G, `tabs` 7 and `shell-bar`.
- Clean mode is covered by `claude-status` F and `clean-view`.
- The preview shell is covered by `ext-shell` (it asserts no `#hud`, `.island`, `.ds-island`).
- PWA is covered by `pwa`.
- ⌘K is covered by `shell-palette`.
- `ds-ref` is the gallery reference. It must stay unchanged because `ds.css` and the DS files are untouched.

---

## Task 10: final verification — screenshots of every state, EN and UK

**Files:** none changed (screenshots go to a temp dir outside the repo).

- [ ] **Step 1: capture.** The run uses an isolated server (fixture task, `startServer`) and a temp `HOME` (the `live` helper). It stubs the server answers for each state, as in the test.
```bash
SHOTS=$(mktemp -d); echo "$SHOTS"
DC_SHOT_DIR="$SHOTS" live tests/live/island-wave4.test.mjs 2>&1 | grep -E "^# (pass|fail)"
ls "$SHOTS"
```
Expected: `# fail 0` and these PNGs (reduced motion is on, so the marks sit in their static poses): `island-{uk,en}-{idle,reading,thinking,working,checking,finishing,waiting,stopped,done,off,done-chips,waiting-flow-edits,editing}.png`, 26 files.
- [ ] **Step 2: look at every PNG** with the Read tool. Check each against this list:
  - the capsule is one pill [mark · word · badge] plus a separate "+";
  - the word matches the table in spec 3.2 for that language;
  - the capsule has the same width in all 13 shots of a language (the gap before "+" grows for short words by design);
  - the old status tile is gone, with no "AI працює" text anywhere;
  - tools (comments, inspector, bug) sit right of a thin separator, are not clipped, and the focus ring is not cut;
  - `done-chips`: the label «Changed pages» / «Змінені сторінки» is visible, chips are in one row, and the island is 76 px tall with the toast clearance not needed;
  - the island is not pushed off-centre at 1440 px.
- [ ] **Step 3: narrow viewport.** Re-run Task 5's test body once at 760 px (temporarily change `viewport` in `open()` for one run; do not commit). The island must keep `max-width: calc(100% - 28px)`, the chips row must scroll, and the tools must not wrap. If tools clip at 760 px, record it in Open questions with a screenshot; do not patch `ds.css`.
- [ ] **Step 4: public-repo hygiene**
```bash
git diff aeb716b..HEAD | grep -nE "/Users/|/home/|\.local" ; git log aeb716b..HEAD --format=%B | grep -c "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git status --short
```
Expected: the first command prints nothing, the count equals the number of commits (9 including Task 8's), and `git status` is clean.
- [ ] **Step 5: runway contract.** The live assertion in `island-wave4` E is the guard for the later `--island-runway`. It checks `rendered row = --ds-h-island`, `chips row = --ds-h-island-chips` and `island in done = row + chips`, so `--island-runway = --ds-h-island + --ds-h-island-chips + 2×12` stays true. Re-confirm that E ran green in Step 1.

---

## Out of scope

- The `--island-runway` property itself and the stage reserve under the prototype frame (a later feature). Only the live assertion that keeps its inputs true is added here.
- Migrating the tool buttons (`.isl-btn`) to `ds-btn`, or any change to the tool set or its order.
- Preview shell (`ext-shell`, `ext-bar`, `serve.py`): no island there; `agent-mark.js` stays listed in `SHELL_MODULES` (harmless dead weight, the closure test only checks imports).
- The service worker (network-only) and manifest.
- Editing `agent-mark.js`, `ds-*.js`, `ds.css`, CHANGELOG, VERSION, the spec file.
- Persisting chips beyond the 120 s "recently changed" window.
- Any new captions or hints beyond the 10 requested words and the required chips label.

## Needs from DS (nothing is blocking; the plan works around each)

1. `agent.attrs` and `agent.add.attrs` (or `agent.pillAttrs`) so `islandHTML` can emit `data-act="agent"` / `data-act="askagent"` itself. Today `island-host.js` sets them after mount and update (`bridge`).
2. An exported intro constant (for example `ISLAND_INTRO_MS = 2440`, owned by `agent-mark.js`). Today `INTRO_MS` is duplicated in `island-agent.js` and pinned by a unit test.
3. An `islandHTML` / `setIslandAgent` way to show or hide the capsule (for example `agent: null` on update). Today the «Задачі» screen hides it with CSS in `styles.css`.
4. Tool slot sizing: `.ds-island .isl-btn` is overridden to 32 inside the 36 row, because legacy tool buttons are 36 and would touch the pill edge. Ideally a DS icon button in the tools slot.
5. A kbd-less "Ask the agent" label (the current string `ptAskTip` includes "· G", so the DS `kbd` is `null` and the tooltip keeps the old text).
6. `--island-runway` in `tokens.css`, when that feature lands.

## Open questions

1. **`off` source.** I treat "agent not configured" as: Claude Code hook state `missing` for the current space (`GET /api/agents-md`, read once per space) AND no fresh heartbeat. A heartbeat proves the link, so the literal "first row wins" is relaxed only in that wiring; the pure function follows the table. Is hook `missing` the right meaning, or is there another signal? Also: until the hook answer arrives, the intro `appear` pose may show for a few tens of ms before `off` appears.
2. **Flow-edit rows use all agent sources** (flow edits, pins, team comments, tuner) via `summaryOfSources`, exactly as the old pill's mark and badge did. Spec 8.1 says "правки Флоу". Do you want flow edits only?
3. **Done chips lifetime.** Chips come from `recentPages` (server window 120 s), so they vanish after two minutes even though `done` lasts up to 600 s. Keep, or keep chips for the whole `done`?
4. **Sizes.** Tool buttons shrink 36 to 32 and the "+" goes 36 to 28 (`ds-btn--sm`) inside the 36 px row; the old island was 44 px tall. Confirm this is acceptable, or DS should give room (see Needs 4).
5. **Chips label text.** I use «Changed pages» / «Змінені сторінки» with no count (the component requires a visible `chipsLabel`). Add a count ("Changed 2 pages")?
6. **Home screen.** The capsule is hidden by CSS and its live region muted on «Задачі», matching the old hidden HUD. Is that desired, or should the agent state stay announced there?
7. **`appear` length.** Spec says 2440 ms; I could not find that constant in `agent-mark.js`. Live test D measures 2440 to 2800 ms between the `appear` and `idle` poses. Please confirm with the DS owner that the mark's own `appear` walk really lasts 2440 ms.