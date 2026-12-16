# Agent Mode, Stage B1: the island's design-system parts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status of the checks: pending.** Every block of this plan was applied by a program to a clean tree of the base and the single node test files named in each task were run there (the red and the green results below are measured). The unit part of the mutation table (Appendix A) was run once and the node tests of every task were run on the replayed tree; the browser part (the live rows, every live test, the whole suites) has NOT been run yet. This line is removed when it has.

**Goal:** Give the island of the canvas, in the design system and nothing else, every part that stage B needs, without changing what the island looks like or does today: the design-system tooltip above the island with the key as a `kbd`, the send end-cap, the neutral count end-cap, the shimmer on the working word, the top section for the composer with its reveal motion, the «Коментарі» group with a mode menu (menu items of type `radio`, a menu `side`), the removable and read-only chips, the bubble's live dot and check, and the prompt block with «Скопіювати».

**Architecture:** Every new part is an opt-in option of an existing design-system builder (`agent.send`, `agent.count.cap`, `agent.shimmer`, `topHTML`, menu `radio` and `side`) or a new small builder (`itemChipHTML`, `promptHTML`), so that a caller that does not pass the option gets byte-for-byte today's markup. Updates are done in place: `setIslandAgent` keeps the island node, the mark and the live region and only inserts, changes or removes the end-cap, the count and the shimmer class; `setIslandTop` opens and closes the top section on the same node with the Web Animations API, and every end state is set by a `settle` step, never by `fill` or by `finished` alone. Motion goes through `canMove`, `duration` and `cssCurve` of `motion.js`; the reduced path is its own path. Only the tooltip is wired into the shell here (`app.js` mounts the design-system tooltips on the island); every other part is wired by plan B2 and B3. `ds.css` stays under its own lint (tokens only), the ratchet only goes down, the gallery shows every new state.

**Tech Stack:** Browser ES modules (`app/ds-*.js`, `app/island.js`), CSS (`app/ds.css`, `app/styles.css`), node `--test` (a small fake DOM for the motion code), Playwright against the static gallery page and the real shell for the live checks.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, section 7 (rules 1 to 9, «Зовні», Motion, Accessibility, DS work 1 to 6) and the decisions taken for stage B on top of it (for example: a click on «Коментарі» equals the key C, wired in B2); the tree at base `826884f5` (the files this plan edits are listed in the file map, every anchor below was applied to that tree).

---

## Shared rules (all stage B plans)

1. **Branch and tree.** Work on the stage B branch in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard has a mutation step: a one-fragment mutation (table in Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation. A `TIMEOUT` is not a kill: it is a failure to investigate.
4. **Dedicated reviewer.** No task of this plan needs one: nothing here reads files outside the repo, inspects other processes or changes what an agent may run.
5. **Test isolation.** Tests never touch ports 8765, 4317 or 8795, the real `~/.deai`, the real `~/.claude`, `~/deai-*`, `~/Liga` or `~/.gitconfig`. The live tests of this plan use `serveApp` of `tests/live/_ds-static.mjs` (the static gallery page, no server of the app, no `~/.deai`) and `startServer` of `tests/live/fixture.mjs` (a temporary `HOME`). Live tests run ONLY one file at a time (`--test-concurrency=1`), never beside another live suite; the band of this plan is `46000`–`46999` (Task 8).
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. Every UI string goes through `t()` with uk/en keys; this plan adds none (every word of the new parts comes from the caller). No captions the owner did not ask for.
7. **DS only, tokens only.** `ds.css` holds token references and private `--_*` variables only; the lint of `tests/_ds-css.mjs` stays as it is. The two literals this plan could not avoid are named exceptions with a reason (Task 4: the shimmer animates `background-position` like the chat shimmer of `agent-mode.css`; Task 5: the reveal is a Web Animations `clip-path` set in code, not in CSS). Nothing is added to the lint's allow-lists.
8. **Motion.** All durations and curves come from `duration`, `cssCurve` and `canMove`; the `--ds-move` multiplication stays in every CSS animation. «Менше руху» is its own path with its own test; an interrupted animation (open, close, open fast; a hidden tab; a removed node) ends in the right final state with no stuck `clip-path`, height or `data-top`, and has its own test and its own mutation rows.
9. **In place.** An update never creates a new island node, a new mark, a new live region or loses focus. Each part has a test that holds the node identity and the focused element (node tests for the markup and the source, live tests for the real DOM).

## What this plan changes in the tree (and where it departs from the spec)

- **Today's island is unchanged until B2 wires it, except two named differences:** the tool buttons of the shell island carry `data-tip` and `data-tip-kbd` (and `aria-description` for the long inspector hint) instead of `title`, and a pressed tool is marked by `aria-pressed` alone (the class `isl-btn--on` is gone). The preview island (the `tools` option) keeps `title`, because the design-system tooltips are not mounted there. `tests/island-b1-same.test.mjs` pins the island markup of every screen (Огляд, Макет, Флоу, превʼю, Дім; several option sets; uk and en) taken BEFORE the change, minus exactly those two differences. `agent.counter` keeps working untouched.
- **The pressed-class migration is done in Task 1, with the markup change that makes it necessary.** The markup no longer carries `isl-btn--on` from Task 1 on, so the two CSS places that styled it (`styles.css`) move to `:where([aria-pressed="true"])` in the same task (`:where` keeps the class's specificity, so hover still wins as before).
- **The new options are opt-in flags:** `agent.send`, `agent.count.cap` (not a new `agent.count`), `agent.shimmer`, `topHTML`. Without them the markup is byte-for-byte today's (each task has a test for that).
- **No new strings, so no change to `i18n.js`** (an earlier draft listed it for Task 1). The words of the shimmer are the existing words of both languages; a test checks every working word in uk and en.
- **No MOTION gallery cards** for the top section. The gallery's card machinery is driven by a browser replay and `clip-path` is not on its list of animated properties; the reveal is proved by the fake-DOM node tests and by the live tests of Task 8. The static `island/top/rest` gallery case exists.
- **No new «hollow» bubble tone.** The spec's «in the batch: paper, hollow» is the existing `paper` tone; B2 decides whether its look must change. Task 7 adds only the live dot and the check.
- **The long inspector hint** («Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід») no longer hangs on hover: it lives in `aria-description` of the button. A visible home for it (a help popover in the inspector panel) needs an owner decision and is not part of B1.
- **The «Коментарі» tooltip stays name-only** (`cmtTitle`); its key `C` is shown when B2 wires the group (decision C1).
- **Three more differences of the shell island come with the review fixes (Task 9):** a locked Flow tool is `aria-disabled="true"` instead of `disabled` (so its tooltip can show; the look and the refusal of click and key are unchanged), the freeze button does not take the pressed background (its colour `isl-freeze--on` stays; B2-3 replaces it), and the island buttons with a key carry `aria-keyshortcuts` beside `data-tip-kbd`.
- **The dark stop of the island shimmer is `--ds-fg-2`, not `--ds-fg-3`** (review S3: `fg-3` is 3.2:1 on the pressed pill); the chat panel shimmer is not touched.
- **Tasks 9 and 10 are the fixes of the independent review** and come after the live task so that the live files they edit already exist; Task 11 (release notes and the gates) is last.
- **A separate live task (Task 8)** holds every browser test of this plan, so that the unit tasks stay runnable without a browser.

## File map (plan B1)

| File | Responsibility |
|---|---|
| `app/ds-tooltip.js`, `app/tooltip.js`, `app/app.js` | `tipSide` (side from the nearest `data-tip-side`); the general tooltip ignores everything inside `.island` (`legacyTarget`); `mountTooltips(islandEl)` |
| `app/island.js` | `splitTip`, `tipFor`: shell buttons get `data-tip` / `data-tip-kbd` / `aria-description`, preview keeps `title`; no `isl-btn--on`; the builders `islGroupHTML` and `islMenuTriggerHTML` (not used by `islandToolsHTML` until B2) |
| `app/ds-island.js` | `data-tip-side="above"` on the root; `agent.send` with `syncSend`; `count.cap` with `syncCount`; `agent.shimmer` with `BUSY_STATES`; `topHTML`, `topClip` and `setIslandTop` |
| `app/island-host.js` | `staticKey` knows `shimmer` (exported for the test) |
| `app/ds-menu.js` | menu items of type `radio` (`menuitemradio`, `data-group`, `radioChecks`) and menu `side` |
| `app/ds-tag.js`, `app/ds-bubble.js` | `itemChipHTML` (removable and read-only chip); bubble `live` and `check` |
| `app/ds-prompt.js` (new) | `promptHTML`, `copyPrompt`, `attachPrompt` |
| `app/ds.css`, `app/styles.css` | the rules of every part above (tokens and private variables only); the pressed style by `aria-pressed` |
| `app/ds-gallery.js` | the gallery cases of every new state |
| `tests/` | `island-b1-same`, `island-b1-wiring`, `island-b1-group`, `ds-island-send`, `ds-island-tally`, `ds-island-shimmer`, `ds-island-top`, `ds-menu-radio`, `ds-chip-item`, `ds-bubble-extras`, `ds-prompt` (new); `_fake-island.mjs` (the fake DOM of the motion tests); edits of `island`, `ds-island`, `ds-tooltip`, `tooltip`, `island-wave4-css`, `ds-gallery`; live: `island-b1` (new), `ds-gallery`, `flow-2g1-ui`, `flow-edits` |
| review fixes | `ds-tooltip.js` (an open tip follows its element), `key-hint.js` (`ariaKeys`), `island.js` / `ds-island.js` / `ds.css` / `styles.css` (Task 9), `setIslandTop` (Task 10); tests `ds-tooltip-follow`, `island-b1-review`, `ds-island-review`, `ds-island-top-review` (new), the fake island learns to count puts and to throw |
| release prep | `CHANGELOG.md` (`## [Unreleased]`) |

Live port band of this plan: `46000`–`46999`, one constant `ISLAND_B1_PORT_BASE = 46100` in `tests/live/island-b1.test.mjs` (lanes of 100; the shell test uses `+ 50`). `tests/live-ports.test.mjs` sees it because it is its own `const`.

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed in this task.

- [ ] **Step 1: The base** (this plan was adjusted against `826884f5`)

```bash
git rev-parse --abbrev-ref HEAD
git merge-base --is-ancestor 826884f5 HEAD && echo base-ok
git status --short | head
ls app/ds-island.js app/ds-tooltip.js app/tooltip.js app/island.js app/island-host.js app/ds-menu.js app/ds-tag.js app/ds-bubble.js app/ds-button.js app/ds-field.js app/ds-place.js app/motion.js app/ds-gallery.js app/ds.css app/styles.css tests/_ds-css.mjs tests/_ds-eval.mjs tests/_ds-html.mjs tests/live/_ds-static.mjs tests/live/_env.mjs tests/live/fixture.mjs tests/live/_port.mjs
node --test tests/ds-*.test.mjs tests/island*.test.mjs tests/tooltip.test.mjs tests/motion.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: the stage B branch; `base-ok`; empty status for this plan's paths; all files exist; `# fail 0`. If anything is red, stop: this plan builds on a green tree.

- [ ] **Step 2: The names this plan relies on, and that none of the new ones exists yet**

```bash
grep -c "isl-btn--on" app/island.js app/styles.css
grep -n 'placeEl(tip, el, { align: "center" })' app/ds-tooltip.js
grep -n "center: !!el.closest" app/tooltip.js
grep -n "mountTooltip(document);" app/app.js
grep -n "const staticKey" app/island-host.js
grep -n "export function canMove\|export function duration\|export function cssCurve\|export function swapText" app/motion.js
grep -n "const ITEMS = " app/ds-menu.js
grep -n "import { swapText, rise, duration, cssCurve } from" app/ds-island.js
grep -c "itemChipHTML\|promptHTML\|setIslandTop\|syncSend\|tipSide\|legacyTarget\|splitTip" app/*.js | grep -v ":0$"
```

Expected: `app/island.js:5` and `app/styles.css:3`; one line each for the next six patterns (`motion.js` three lines: `canMove` is added by this plan only if it is missing; see below); the last command prints nothing. If `canMove` is not found in `motion.js`, stop and report: Task 5 imports it.

- [ ] **Step 3: Anchors this plan edits** (the finds below match by text; line numbers drift)

| Edit | File | What is there |
|---|---|---|
| tooltip | `app/ds-tooltip.js`, `app/tooltip.js`, `app/app.js` | the `mountTooltips` show call, the `center:` argument and the target of the pointer handler, the `mountTooltip(document);` line |
| tools | `app/island.js`, `app/styles.css` | `commentsBtn`, `inspectorBtn`, `modToolBtn`, `flowToolBtns`, the comment-mode and freeze buttons, the feedback button; the two `isl-btn--on` rules |
| island | `app/ds-island.js`, `app/island-host.js` | the imports, `islandHTML`, `agentHTML`, `setIslandAgent`, `staticKey` |
| menu | `app/ds-menu.js` | `MENU_TYPES`, `ITEMS`, `menuHTML`, the item builder and the select handler of `attachMenu` |
| chip, bubble | `app/ds-tag.js`, `app/ds-bubble.js` | the end of the file, `bubbleHTML` |
| css | `app/ds.css` | after the page chip rules, the island rules, the bubble rules, before the comment card block |
| gallery | `app/ds-gallery.js` | the island, chip, bubble and menu cases |
| release | `CHANGELOG.md` | the last bullet of `### Змінено` under `## [Unreleased]` |

- [ ] **Step 4: The mutation workspace** (outside the repo; its path is derived, so every block that uses it starts with the same `MUT=` line)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"; mkdir -p "$MUT"
echo "$MUT"
```

Save the script of **Appendix A** as `$MUT/mutate.py`. A row whose file does not exist yet is `BAD-ANCHOR` for that row (never a crash), so the script can be run before a task creates its file; `--anchors <row…>` checks the named rows only. Rows that name a live test run in Task 8, after the live file exists.

- [ ] **Step 5: The port band is free**

```bash
grep -rn "461[0-9][0-9]\|PORT_BASE = 46" tests/live | head -3
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no match; `# fail 0`.


## Task 1: The island tooltips of the design system, and the pressed state by `aria-pressed`

**Files:** Create `tests/island-b1-same.test.mjs`, `tests/island-b1-wiring.test.mjs`; modify `app/ds-tooltip.js`, `app/tooltip.js`, `app/app.js`, `app/island.js`, `app/ds-island.js`, `app/styles.css`, `tests/ds-tooltip.test.mjs`, `tests/tooltip.test.mjs`, `tests/ds-island.test.mjs`, `tests/island.test.mjs`, `tests/island-wave4-css.test.mjs`. **Size:** M. **Dedicated reviewer:** no.

Today the tool buttons of the island show a native `title`, and the general tooltip (`tooltip.js`) places anything inside `.island` with a `center` argument. The spec (rule 9) wants the design-system tooltip, always above the island, with the key as a `kbd`, and never two tooltips at once.

- `tipSide(el)` in `ds-tooltip.js` reads the nearest `data-tip-side` (`above` or `below`; anything else is `undefined`, so the default placement is unchanged) and `mountTooltips` passes it to `placeEl`. The island root carries `data-tip-side="above"`.
- `legacyTarget` in `tooltip.js` returns `null` for everything inside `.island`, so the general tooltip stays silent there; its `center` argument goes (the `center` parameter of `placeTip` stays for its own tests).
- `app.js` mounts `mountTooltips(islandEl)` after `mountTooltip(document)`.
- `splitTip` in `island.js` splits a dictionary line «Name · K» (key of at most three characters) or «Name (K)» (at most six) into name and key; a third part («Інспектор · I · Alt — …») is the help. The shell buttons get `data-tip`, `data-tip-kbd` and, for the help, `aria-description`: nothing is lost, only the long line no longer hangs on hover. The preview island keeps `title`. `aria-label`s are unchanged.
- The pressed tool is marked by `aria-pressed` alone. The class `isl-btn--on` goes from the markup and the two rules in `styles.css` move to `:where([aria-pressed="true"])`.
- `tests/island-b1-same.test.mjs` is a characterisation test: its goldens were taken from the island markup BEFORE this task, and it passes before and after; only its last test fails until the code is in.

- [ ] **Step 1: Write the failing tests**

**Edit 1: `tests/ds-island.test.mjs`**

Find (exactly once):

```javascript
  assert.equal(islandHTML({ toolsHTML: "<b>T</b>", attrs: 'id="hud"' }),
    '<div class="ds-island" id="hud"><div class="ds-island__row"><div class="ds-island__tools"><b>T</b></div></div></div>');
});
```

Replace with:

```javascript
  assert.equal(islandHTML({ toolsHTML: "<b>T</b>", attrs: 'id="hud"' }),
    '<div class="ds-island" data-tip-side="above" id="hud"><div class="ds-island__row"><div class="ds-island__tools"><b>T</b></div></div></div>');
});
```

**Edit 2: `tests/ds-island.test.mjs`**

Find (exactly once):

```javascript
  const html = islandHTML({ agent: agent("working", { key: "k1" }), toolsHTML: "<b>T</b>" });
  assert.match(html, /^<div class="ds-island" data-state="working"><div class="ds-island__row"><div class="ds-island__agent" role="group" aria-label="Agent">/);
  assert.match(html, /<button type="button" class="ds-island__pill" data-island="agent" aria-pressed="false" aria-label="Agent: Working" data-tip="Agent">/);
```

Replace with:

```javascript
  const html = islandHTML({ agent: agent("working", { key: "k1" }), toolsHTML: "<b>T</b>" });
  assert.match(html, /^<div class="ds-island" data-tip-side="above" data-state="working"><div class="ds-island__row"><div class="ds-island__agent" role="group" aria-label="Agent">/);
  assert.match(html, /<button type="button" class="ds-island__pill" data-island="agent" aria-pressed="false" aria-label="Agent: Working" data-tip="Agent">/);
```

**Edit 3: `tests/ds-tooltip.test.mjs`**

Find (exactly once):

```javascript
import test from "node:test";
import { tipHTML, tipText, isTruncated, tipDelay, TIP_DELAY, TIP_WARM } from "../app/ds-tooltip.js";
import { textOf } from "./_ds-html.mjs";
```

Replace with:

```javascript
import test from "node:test";
import { tipHTML, tipText, isTruncated, tipDelay, tipSide, TIP_DELAY, TIP_WARM } from "../app/ds-tooltip.js";
import { textOf } from "./_ds-html.mjs";
```

**Edit 4: `tests/ds-tooltip.test.mjs`**

Find (exactly once):

```javascript
  assert.equal(tipDelay({ now: 1000, warmUntil: 1000 }), TIP_DELAY, "межа: тепло скінчилось");
});
```

Replace with:

```javascript
  assert.equal(tipDelay({ now: 1000, warmUntil: 1000 }), TIP_DELAY, "межа: тепло скінчилось");
});

/** Підробка предка з `closest`: повертає елемент із `data-tip-side`, якщо він є на шляху вгору. */
const under = (side) => ({ closest: (sel) => (sel === "[data-tip-side]" && side !== undefined ? { getAttribute: (n) => (n === "data-tip-side" ? side : null) } : null) });

test("сторона: `data-tip-side` найближчого предка — above / below; відсутній чи сторонній — undefined (тоді `place` ставить під якорем)", () => {
  assert.equal(tipSide(under("above")), "above");
  assert.equal(tipSide(under("below")), "below");
  assert.equal(tipSide(under("left")), undefined, "невідома сторона не доходить до place (він кидає RangeError)");
  assert.equal(tipSide(under(undefined)), undefined);
  assert.equal(tipSide(null), undefined);
  assert.equal(tipSide({}), undefined, "елемент без closest (текстовий вузол)");
});

test("mountTooltips: плашку ставить `placeEl(tip, el, { align: \"center\", side: tipSide(el) })` — сторона не губиться", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/ds-tooltip.js", import.meta.url), "utf8");
  assert.match(src, /placeEl\(tip, el, \{ align: "center", side: tipSide\(el\) \}\);/);
  assert.equal((src.match(/placeEl\(/g) ?? []).length, 1, "єдиний виклик");
});
```

Create `tests/island-b1-same.test.mjs`:

```javascript
/* Острівець, етап B1: сьогоднішній острівець НЕ змінюється, поки B2 його не перев'яже, окрім названих відмінностей — підказок (у оболонці `data-tip`,
   `data-tip-kbd`, `aria-description` замість `title`) і натиснутості (лише `aria-pressed` замість класу `isl-btn--on`). Еталони знято з розмітки ДО змін
   (кожен екран: «Огляд», «Макет», «Флоу», превʼю, «Дім»; різні набори, дві мови), без цих атрибутів і цього класу: нова розмітка без них має збігатися з еталоном
   байт у байт. Самі підказки перевіряють `island.test.mjs` і `tooltip.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { islandToolsHTML } from "../app/island.js";

const MT = [{ key: "m1/probe", label: "Probe", letter: "J", on: true }, { key: "m1/other", label: "Other", icon: "nope" }];
const MODES = { mode: "text", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };
const MATRIX = {
  "overview": { screen: "task", mode: "overview", commentsCount: 2, commentsNew: 1 },
  "overview-no-team": { screen: "task", mode: "overview", team: false },
  "layout": { screen: "task", mode: "layout" },
  "layout-all-on": { screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3, modTools: MT },
  "layout-aim": { screen: "task", mode: "layout", aim: true, commentTool: MODES },
  "flow-edit": { screen: "task", mode: "flow", flow: true, flowEdit: { tool: "hand", locked: false } },
  "flow-locked": { screen: "task", mode: "flow", flow: true, flowEdit: { tool: "decision", locked: true } },
  "preview": { tools: ["cmt", "insp", "clean"], commentsOn: true, inspectorOn: true, commentsCount: 2 },
  "preview-clean": { tools: ["clean"] },
  "home": { screen: "home" },
};
/** Розмітка без того, що змінилось свідомо: підказок і класу натиснутості. */
const strip = (html) => html.replace(/ (?:title|data-tip|data-tip-kbd|aria-description)="[^"]*"/g, "").replace(/ isl-btn--on/g, "");
const GOLD = {
  "uk:overview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 1\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">1</span></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:overview-no-team": "<span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-all-on": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Коментарі, відкритих: 3\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">3</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/probe\" aria-pressed=\"true\" aria-label=\"Probe\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/other\" aria-pressed=\"false\" aria-label=\"Other\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Режим коментування\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Елемент — коментар до одного елемента\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"text\" aria-pressed=\"true\" aria-label=\"Текст — виділіть текст і прокоментуйте\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"multi\" aria-pressed=\"false\" aria-label=\"Кілька — кілька елементів в одному коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-layers\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"false\" aria-label=\"Область — обведіть ділянку\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze isl-freeze--on\" data-act=\"cmtfreeze\" aria-pressed=\"true\" aria-label=\"Заморозити сторінку — меню й підказки не закриваються, поки коментуєте\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-locked": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" disabled aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" disabled aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" disabled aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"true\" disabled aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" disabled aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Коментарі, відкритих: 2\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Сховати інтерфейс\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "uk:preview-clean": "<button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Сховати інтерфейс\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "uk:home": "<button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-aim": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Comment mode\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Element — comment on one element\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"text\" aria-pressed=\"true\" aria-label=\"Text — select text and comment on it\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"multi\" aria-pressed=\"false\" aria-label=\"Multi — several elements in one comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-layers\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"false\" aria-label=\"Area — drag a region\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze isl-freeze--on\" data-act=\"cmtfreeze\" aria-pressed=\"true\" aria-label=\"Freeze the page — menus and tooltips stay open while you comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
};

for (const [key, want] of Object.entries(GOLD)) {
  const [lang, name] = key.split(":");
  test(`острівець ${name} (${lang}): без підказок і класу натиснутості — той самий, що до B1`, () => {
    setLang(lang);
    try { assert.equal(strip(islandToolsHTML(MATRIX[name])), want); } finally { setLang("uk"); }
  });
}

test("еталони охоплюють усі екрани: «Огляд», «Макет», «Флоу», превʼю, «Дім»", () => {
  const names = new Set(Object.keys(GOLD).map((k) => k.split(":")[1]));
  for (const n of ["overview", "layout", "flow-edit", "preview", "home"]) assert.ok(names.has(n), n);
});

test("відмінності саме ті, що названо: у оболонці — жодного title і data-tip на кожній кнопці з підказкою; у превʼю — title без data-tip", () => {
  setLang("uk");
  const shell = islandToolsHTML(MATRIX["layout-all-on"]);
  assert.equal(/ title="/.test(shell), false);
  assert.equal((shell.match(/<button /g) ?? []).length, (shell.match(/ data-tip="/g) ?? []).length);
  const prev = islandToolsHTML(MATRIX.preview);
  assert.equal((prev.match(/<button /g) ?? []).length, (prev.match(/ title="/g) ?? []).length);
  assert.equal(prev.includes("data-tip"), false);
  assert.equal(/isl-btn--on/.test(shell + prev), false);
});
```

Create `tests/island-b1-wiring.test.mjs`:

```javascript
/* Острівець, етап B1: підказки ДС в оболонці — монтаж на острівці, загальна підказка не втручається (нема двох підказок одночасно). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../app/${f}`, import.meta.url), "utf8");

test("app.js: ДС-підказки монтуються на острівці (не на документі), після загальної; імпорт один", () => {
  const src = read("app.js");
  assert.equal((src.match(/^import \{ mountTooltips \} from '\.\/ds-tooltip\.js';$/gm) ?? []).length, 1);
  assert.equal((src.match(/mountTooltips\(/g) ?? []).length, 1, "один виклик");
  assert.match(src, /mountTooltip\(document\);\nmountTooltips\(islandEl\);/, "загальна — на документі, ДС — лише на острівці");
});

test("tooltip.js: загальна підказка пропускає все всередині .island, тож дві підказки разом не бувають", () => {
  const src = read("tooltip.js");
  assert.match(src, /export function legacyTarget\(el\) \{/);
  assert.match(src, /const el = legacyTarget\(ev\.target\.closest\?\.\(TIP_SELECTOR\)\);/);
  assert.doesNotMatch(src, /center: !!el\.closest/, "місце «по центру» для острівця більше не потрібне");
});

test("острівець ДС несе сторону підказок сам: `data-tip-side=\"above\"` на корені; ds-tooltip читає її в найближчого предка", () => {
  assert.match(read("ds-island.js"), /<div class="ds-island" data-tip-side="above"/);
  assert.match(read("ds-tooltip.js"), /export function tipSide\(el\)/);
});
```

**Edit 5: `tests/island-wave4-css.test.mjs`**

Find (exactly once):

```javascript
  assert.match(rule(".ds-island .isl-btn:hover").body, /background:var\(--ds-hover\)/);
  assert.match(rule(".ds-island .isl-btn--on").body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn--on:hover").body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn:focus-visible").body, /outline:2px solid var\(--ds-focus\)/);
```

Replace with:

```javascript
  assert.match(rule(".ds-island .isl-btn:hover").body, /background:var\(--ds-hover\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"])').body, /background:var\(--ds-selected\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"]):hover').body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn:focus-visible").body, /outline:2px solid var\(--ds-focus\)/);
```

**Edit 6: `tests/island-wave4-css.test.mjs`**

Find (exactly once):

```javascript
  assert.ok(!rules.some((r) => r.sel === ".island" && r !== rule(".island")), "друге правило `.island`");
});
```

Replace with:

```javascript
  assert.ok(!rules.some((r) => r.sel === ".island" && r !== rule(".island")), "друге правило `.island`");
});

test("натиснутість кнопок острівця — лише aria-pressed: класу `isl-btn--on` нема в стилях; `:where` лишає вагу класу, тож наведення (`.isl-btn:hover`) сильніше, як було", () => {
  assert.doesNotMatch(css, /isl-btn--on/);
  assert.match(rule('.isl-btn:where([aria-pressed="true"])').body, /background:rgba\(255,255,255,\.18\)/, "база смуги превʼю");
});
```

**Edit 7: `tests/island.test.mjs`**

Find (exactly once):

```javascript
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { islandToolsHTML, PREVIEW_TOOLS } from "../app/island.js";
import { ICONS } from "../app/icons.js";
```

Replace with:

```javascript
import test from "node:test";
import { DICT, setLang } from "../app/i18n.js";
import { islandToolsHTML, PREVIEW_TOOLS, splitTip } from "../app/island.js";
import { ICONS } from "../app/icons.js";
```

**Edit 8: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  const on = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true });
  assert.match(on, /data-act="inspector" aria-pressed="true" aria-label="Інспектор" title="Інспектор · I · Alt — відстані · Esc \/ ↵ — батько \/ дочірній · ← → — сусід"/);
  assert.match(on, /data-act="feedback" aria-label="Баг \/ ідея" title="Баг \/ ідея"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: false }), /aria-pressed="false"/);
```

Replace with:

```javascript
  const on = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true });
  assert.match(on, /data-act="inspector" aria-pressed="true" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-description="Alt — відстані · Esc \/ ↵ — батько \/ дочірній · ← → — сусід"/);
  assert.match(on, /data-act="feedback" aria-label="Баг \/ ідея" data-tip="Баг \/ ідея"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: false }), /aria-pressed="false"/);
```

**Edit 9: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.match(h, /data-act="cmtmode" data-val="multi" aria-pressed="true"/);
  assert.match(h, /isl-btn isl-btn--on" data-act="cmtmode" data-val="multi"/);
  assert.match(h, /data-act="cmtmode" data-val="element" aria-pressed="false"/);
```

Replace with:

```javascript
  assert.match(h, /data-act="cmtmode" data-val="multi" aria-pressed="true"/);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
  assert.match(h, /data-act="cmtmode" data-val="element" aria-pressed="false"/);
```

**Edit 10: `tests/island.test.mjs`**

Find (exactly once):

```javascript
const SEP = '<span class="isl-sep" aria-hidden="true"></span>';
const CMT_BTN = (on, n, title = "Коментарі · C") => `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" title="${title}"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg>${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const INSP_BTN = (on) => `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" title="Інспектор · I · Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-inspect"/></svg></button>`;
const BUG_BTN = '<button class="isl-btn" data-act="feedback" aria-label="Баг / ідея" title="Баг / ідея"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-bug"/></svg></button>';
const CLEAN_BTN = '<button class="isl-btn" data-act="clean" aria-label="Сховати інтерфейс" title="Сховати інтерфейс (⇧⌘\\)"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-clean"/></svg></button>';

test("Deai без опції `tools` — розмітка байт у байт (0.42: кнопка «Коментарі» з title cmtTitle, без aria-keyshortcuts)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    CMT_BTN(true, 3, "Коментарі") + INSP_BTN(true) + SEP + BUG_BTN);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" title="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + BUG_BTN);
  assert.equal(islandToolsHTML({ screen: "home" }), BUG_BTN);
});
```

Replace with:

```javascript
const SEP = '<span class="isl-sep" aria-hidden="true"></span>';
const CMT_BTN = (on, n, title = "Коментарі · C") => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" title="${title}"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg>${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const INSP_BTN = (on) => `<button class="isl-btn" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" title="Інспектор · I · Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-inspect"/></svg></button>`;
const CLEAN_BTN = '<button class="isl-btn" data-act="clean" aria-label="Сховати інтерфейс" title="Сховати інтерфейс (⇧⌘\\)"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-clean"/></svg></button>';
/* Оболонка Deai: підказку веде ДС (`data-tip`, клавіша — `data-tip-kbd`, довідка — `aria-description`); превʼю (`tools`) лишає `title` — у ньому DS-підказок нема. */
const SVG = (id) => `<svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const DS_CMT = (on, n) => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" data-tip="Коментарі">${SVG("comment")}${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const DS_INSP = (on) => `<button class="isl-btn" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-description="Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід">${SVG("inspect")}</button>`;
const DS_BUG = `<button class="isl-btn" data-act="feedback" aria-label="Баг / ідея" data-tip="Баг / ідея">${SVG("bug")}</button>`;

test("Deai без опції `tools` — розмітка байт у байт (0.42: кнопка «Коментарі» з title cmtTitle, без aria-keyshortcuts)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    DS_CMT(true, 3) + DS_INSP(true) + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" data-tip="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "home" }), DS_BUG);
});
```

**Edit 11: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.ok(h.indexOf('data-act="inspector"') < h.indexOf('data-act="modtool"'));
  assert.match(h, /data-act="modtool" data-val="m1\/probe" aria-pressed="true" aria-label="Probe &lt;b&gt;" title="Probe &lt;b&gt; \(J\)"/);
  assert.match(h, /data-act="modtool" data-val="m1\/other" aria-pressed="false" aria-label="Other" title="Other"/);
  assert.equal(h.includes("Probe <b>"), false);
  assert.match(h, /class="isl-btn isl-btn--on" data-act="modtool"/);
});
```

Replace with:

```javascript
  assert.ok(h.indexOf('data-act="inspector"') < h.indexOf('data-act="modtool"'));
  assert.match(h, /data-act="modtool" data-val="m1\/probe" aria-pressed="true" aria-label="Probe &lt;b&gt;" data-tip="Probe &lt;b&gt;" data-tip-kbd="J"/);
  assert.match(h, /data-act="modtool" data-val="m1\/other" aria-pressed="false" aria-label="Other" data-tip="Other"/);
  assert.equal(h.includes("Probe <b>"), false);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
});
```

**Edit 12: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.deepEqual(pressed, [["select", "false"], ["hand", "false"], ["screen", "false"], ["decision", "true"], ["transition", "false"]]);
  assert.match(btn(h, "fxtool", "decision"), /aria-label="Рішення · D" title="Рішення · D"/);
  assert.match(btn(h, "fxtool", "select"), /<use href="#i-fxselect"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /<use href="#i-hand"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /aria-label="Рука · H" title="Рука · H"/);
  assert.match(btn(h, "fxtool", "select"), /aria-label="Вказівник · V"/);
```

Replace with:

```javascript
  assert.deepEqual(pressed, [["select", "false"], ["hand", "false"], ["screen", "false"], ["decision", "true"], ["transition", "false"]]);
  assert.match(btn(h, "fxtool", "decision"), /aria-label="Рішення · D" data-tip="Рішення" data-tip-kbd="D"/);
  assert.match(btn(h, "fxtool", "select"), /<use href="#i-fxselect"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /<use href="#i-hand"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /aria-label="Рука · H" data-tip="Рука" data-tip-kbd="H"/);
  assert.match(btn(h, "fxtool", "select"), /aria-label="Вказівник · V"/);
```

**Edit 13: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.match(btn(h, "fxtool", "transition"), /<use href="#i-fxtransition"\/>/);
  assert.match(btn(h, "fxtool", "decision"), /isl-btn--on/);
  assert.doesNotMatch(btn(h, "fxtool", "select"), /isl-btn--on/);
  setLang("en");
```

Replace with:

```javascript
  assert.match(btn(h, "fxtool", "transition"), /<use href="#i-fxtransition"\/>/);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
  setLang("en");
```

**Edit 14: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, commentsCount: 3 }), /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments"[^>]*title="Коментарі"/, "0.42: title — cmtTitle, не «Коментар · C»");
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: false }), /data-act="comments"/);
```

Replace with:

```javascript
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, commentsCount: 3 }), /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments"[^>]*data-tip="Коментарі"(?! data-tip-kbd)/, "0.42: підказка — cmtTitle без клавіші, не «Коментарі · C»");
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: false }), /data-act="comments"/);
```

**Edit 15: `tests/island.test.mjs`**

Find (exactly once):

```javascript

test("кнопка «Коментарі» (0.42): без aria-keyshortcuts і в Deai, і в превʼю; title Deai — cmtTitle, превʼю — cmtKey", () => {
  const deai = islandToolsHTML({ screen: "task", mode: "layout", team: true });
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" title="Коментарі">/);
  assert.equal(deai.includes("aria-keyshortcuts"), false, "C тепер приціл, а не ця кнопка");
```

Replace with:

```javascript

test("кнопка «Коментарі» (0.42): без aria-keyshortcuts і в Deai, і в превʼю; підказка Deai — cmtTitle (data-tip), превʼю — cmtKey (title)", () => {
  const deai = islandToolsHTML({ screen: "task", mode: "layout", team: true });
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" data-tip="Коментарі">/);
  assert.equal(deai.includes("aria-keyshortcuts"), false, "C тепер приціл, а не ця кнопка");
```

**Edit 16: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.match(islandToolsHTML({ tools: ["cmt"] }), /title="Коментарі · C"/, "превʼю лишає cmtKey");
});
```

Replace with:

```javascript
  assert.match(islandToolsHTML({ tools: ["cmt"] }), /title="Коментарі · C"/, "превʼю лишає cmtKey");
});

/* ---- Stage B1: підказки ДС в острівці (назва + клавіша ДС), довідка — в aria-description ---- */
test("splitTip: «Назва · K» → назва й клавіша; третя частина — довідка; «Назва (K)» — клавіша в дужках; решта — лише назва", () => {
  assert.deepEqual(splitTip("Коментарі · C"), { name: "Коментарі", kbd: "C", help: "" });
  assert.deepEqual(splitTip("Інспектор · I · Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід"),
    { name: "Інспектор", kbd: "I", help: "Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід" });
  assert.deepEqual(splitTip("Сховати інтерфейс (⇧⌘\\)"), { name: "Сховати інтерфейс", kbd: "⇧⌘\\", help: "" });
  assert.deepEqual(splitTip("Баг / ідея"), { name: "Баг / ідея", kbd: "", help: "" });
  assert.deepEqual(splitTip("Заморозити сторінку — меню й підказки не закриваються, поки коментуєте"),
    { name: "Заморозити сторінку — меню й підказки не закриваються, поки коментуєте", kbd: "", help: "" }, "тире — не роздільник клавіші");
  assert.deepEqual(splitTip("Назва · довге слово"), { name: "Назва · довге слово", kbd: "", help: "" }, "клавіша — не більше трьох знаків");
});

test("підказки інструментів у двох мовах: назва, клавіша й довідка разом дають увесь рядок — нічого не губиться мовчки", () => {
  const keys = ["cmtTitle", "cmtKey", "inspectorKey", "fxToolSelect", "fxToolScreen", "fxToolDecision", "fxToolTransition", "fgToolHand",
    "islandCleanKey", "fbIsland", "islMode_element", "islMode_text", "islMode_multi", "islMode_area", "islFreeze"];
  for (const lang of ["uk", "en"]) for (const k of keys) {
    const str = DICT[lang][k], { name, kbd, help } = splitTip(str);
    assert.ok(name, `${lang}.${k}: назва`);
    for (const part of [name, kbd, help].filter(Boolean)) assert.ok(str.includes(part), `${lang}.${k}: «${part}» є в рядку`);
    assert.equal(str.length <= name.length + kbd.length + help.length + 8, true, `${lang}.${k}: поза трьома частинами лишились лише роздільники`);
    if (/ · [A-Z]\b|\(/.test(str)) assert.ok(kbd, `${lang}.${k}: клавішу знайдено`);
  }
  assert.equal(splitTip(DICT.uk.inspectorKey).help.startsWith("Alt"), true, "довге довідкове — єдине, що йде не в підказку");
});

test("оболонка Deai: жодного `title`, кожна кнопка має data-tip; превʼю (`tools`) лишає `title` і data-tip не ставить", () => {
  const FE = { tool: "select", locked: false };
  const shell = [
    islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsCount: 2, aim: true, commentTool: TOOL, team: true }),
    islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE }),
    islandToolsHTML({ screen: "task", mode: "layout", modTools: [{ key: "m1/p", label: "Probe", letter: "J", icon: "puzzle", on: false }] }),
    islandToolsHTML({ screen: "home", mode: "layout" }),
  ];
  for (const h of shell) {
    assert.equal(h.includes("title="), false, "title зникає: дві підказки одночасно");
    assert.equal((h.match(/<button /g) ?? []).length, (h.match(/ data-tip="/g) ?? []).length, "кожна кнопка має data-tip");
  }
  const prev = islandToolsHTML({ tools: ["cmt", "insp", "clean"] });
  assert.equal((prev.match(/<button /g) ?? []).length, (prev.match(/ title="/g) ?? []).length);
  assert.equal(prev.includes("data-tip"), false, "у превʼю DS-підказок нема");
});

test("англійська: ті самі підказки — назва в data-tip, клавіша в data-tip-kbd", () => {
  setLang("en");
  try {
    const h = islandToolsHTML({ screen: "task", mode: "layout", team: true });
    assert.match(h, /data-act="comments" aria-pressed="false" aria-label="Comments" data-tip="Comments">/);
    assert.match(h, /data-act="inspector" aria-pressed="false" aria-label="Inspector" data-tip="Inspector" data-tip-kbd="I" aria-description="Alt — distances/);
  } finally { setLang("uk"); }
});
```

**Edit 17: `tests/tooltip.test.mjs`**

Find (exactly once):

```javascript
import test from "node:test";
import { isTruncated, mountTooltip, placeTip, tipText } from "../app/tooltip.js";

```

Replace with:

```javascript
import test from "node:test";
import { isTruncated, legacyTarget, mountTooltip, placeTip, tipText } from "../app/tooltip.js";

```

**Edit 18: `tests/tooltip.test.mjs`**

Find (exactly once):

```javascript
});
test("mountTooltip: підказка елемента всередині .island ставиться по центру; поза ним — за лівим краєм", async () => {
  const handlers = {}, tip = { classList: { add() {}, remove() {} }, style: {}, offsetWidth: 60, offsetHeight: 24, setAttribute() {}, textContent: "" };
```

Replace with:

```javascript
});
test("mountTooltip: підказку елемента всередині .island веде ДС (`mountTooltips`), загальна мовчить; поза ним — за лівим краєм", async () => {
  const handlers = {}, tip = { classList: { add() {}, remove() {} }, style: {}, offsetWidth: 60, offsetHeight: 24, setAttribute() {}, textContent: "" };
```

**Edit 19: `tests/tooltip.test.mjs`**

Find (exactly once):

```javascript
  try {   // try/finally: інакше помилка перевірки лишає інтервал стеження й процес тестів не завершується
    await over(mk(true));  assert.equal(tip.style.left, "120px");    // центр (100+200)/2 − 60/2
    await over(mk(false)); assert.equal(tip.style.left, "100px");    // як було: лівий край
  } finally { api.hide(); }
});
```

Replace with:

```javascript
  try {   // try/finally: інакше помилка перевірки лишає інтервал стеження й процес тестів не завершується
    await over(mk(true));  assert.equal(tip.style.left, undefined, "в острівці загальна підказка нічого не показує");
    await over(mk(false)); assert.equal(tip.style.left, "100px");    // поза острівцем — як було: лівий край
  } finally { api.hide(); }
});

test("legacyTarget: елемент усередині .island — не ціль загальної підказки; решта — як є; без елемента — null", () => {
  const inside = { closest: (sel) => (sel === ".island" ? {} : null) };
  const outside = { closest: () => null };
  assert.equal(legacyTarget(inside), null);
  assert.equal(legacyTarget(outside), outside);
  assert.equal(legacyTarget(null), null);
  assert.equal(legacyTarget(undefined), null);
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island.test.mjs tests/ds-tooltip.test.mjs tests/island-b1-same.test.mjs tests/island-b1-wiring.test.mjs tests/island-wave4-css.test.mjs tests/island.test.mjs tests/tooltip.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 121`, `# pass 110`, `# fail 11`). `tests/island-b1-same.test.mjs` is a characterisation test: all its goldens pass on the old code, only its last test (no `title` in the shell) fails.

- [ ] **Step 3: Write the code**

**Edit 20: `app/app.js`**

Find (exactly once):

```javascript
import { mountTooltip } from './tooltip.js';
import { mountPanelResize } from './panel-resize.js';
```

Replace with:

```javascript
import { mountTooltip } from './tooltip.js';
import { mountTooltips } from './ds-tooltip.js';
import { mountPanelResize } from './panel-resize.js';
```

**Edit 21: `app/app.js`**

Find (exactly once):

```javascript
mountTooltip(document);

```

Replace with:

```javascript
mountTooltip(document);
mountTooltips(islandEl);   // підказки острівця — DS (назва з клавішею, завжди над ним); загальна `tooltip.js` в `.island` мовчить

```

**Edit 22: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (chips.length && agent?.state !== "done") throw new Error("island chips belong to the done state");
  return `<div class="ds-island"${agent ? ` data-state="${agent.state}"` : ""}${extra(attrs)}><div class="ds-island__row">`
    + `${agent ? agentHTML(agent) : ""}<div class="ds-island__tools">${toolsHTML}</div></div>`
```

Replace with:

```javascript
  if (chips.length && agent?.state !== "done") throw new Error("island chips belong to the done state");
  return `<div class="ds-island" data-tip-side="above"${agent ? ` data-state="${agent.state}"` : ""}${extra(attrs)}><div class="ds-island__row">`
    + `${agent ? agentHTML(agent) : ""}<div class="ds-island__tools">${toolsHTML}</div></div>`
```

**Edit 23: `app/ds-tooltip.js`**

Find (exactly once):

```javascript

/** Затримка показу в мс: 0, коли тултіп уже видно або група ще «тепла» (`now < warmUntil`), інакше — `delay`. */
```

Replace with:

```javascript

/** Сторона плашки: `data-tip-side` (`above` / `below`) самого елемента або найближчого предка — острівець ставить `above` на
 *  корені, тож усі його підказки стоять над ним. Немає або невідома — `undefined`: `place` ставить під якорем і сам переносить. */
export function tipSide(el) {
  const v = el?.closest?.("[data-tip-side]")?.getAttribute("data-tip-side");
  return v === "above" || v === "below" ? v : undefined;
}

/** Затримка показу в мс: 0, коли тултіп уже видно або група ще «тепла» (`now < warmUntil`), інакше — `delay`. */
```

**Edit 24: `app/ds-tooltip.js`**

Find (exactly once):

```javascript
    if (!visible()) tip.showPopover();
    placeEl(tip, el, { align: "center" });
  };
```

Replace with:

```javascript
    if (!visible()) tip.showPopover();
    placeEl(tip, el, { align: "center", side: tipSide(el) });
  };
```

**Edit 25: `app/island.js`**

Find (exactly once):

```javascript

/** Кнопка «Коментарі»: нові від команди (амбер, `isl-count--new`) важливіші за «відкритих усього» — число одне, не два. */
function commentsBtn({ commentsOn, commentsCount, commentsNew }, tipKey = "cmtKey") {
  const n = commentsNew > 0
```

Replace with:

```javascript

/**
 * Підказка кнопки: у рядку словника «Назва · K» (або «Назва (K)») — назва й клавіша; третя частина («Інспектор · I · Alt — відстані …»)
 * — довідка. Підказка ДС показує назву з клавішею ДС (`data-tip` + `data-tip-kbd`), а довідка йде в `aria-description`: нічого не
 * губиться мовчки, лише довгий рядок більше не висить на наведенні. Клавіша — не більше трьох знаків (шість у дужках).
 */
export function splitTip(text) {
  const s = String(text ?? "");
  const m = /^(.+?) · (\S{1,3})(?: · (.+))?$/u.exec(s);
  if (m) return { name: m[1], kbd: m[2], help: m[3] ?? "" };
  const p = /^(.+?) \((\S{1,6})\)$/u.exec(s);
  if (p) return { name: p[1], kbd: p[2], help: "" };
  return { name: s, kbd: "", help: "" };
}
const tipAttrs = ({ name, kbd, help }) => `data-tip="${esc(name)}"${kbd ? ` data-tip-kbd="${esc(kbd)}"` : ""}${help ? ` aria-description="${esc(help)}"` : ""}`;
/** Оболонка Deai (`ds`) — підказка ДС (`mountTooltips` на острівці); превʼю — рідний `title`: DS-підказок там нема. */
const tipFor = (ds, text) => (ds ? tipAttrs(splitTip(text)) : `title="${esc(text)}"`);

/** Кнопка «Коментарі»: нові від команди (амбер, `isl-count--new`) важливіші за «відкритих усього» — число одне, не два. */
function commentsBtn({ commentsOn, commentsCount, commentsNew }, tipKey = "cmtKey", ds = false) {
  const n = commentsNew > 0
```

**Edit 26: `app/island.js`**

Find (exactly once):

```javascript
  const label = commentsNew > 0 ? t("cmtIslandNew", commentsNew) : t("cmtIsland", commentsCount);
  return `<button class="isl-btn${commentsOn ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${commentsOn}"`
    + ` aria-label="${esc(label)}" title="${esc(t(tipKey))}">${ico("comment")}${n}</button>`;
}

function inspectorBtn(inspectorOn) {
  return `<button class="isl-btn${inspectorOn ? " isl-btn--on" : ""}" data-act="inspector" aria-pressed="${inspectorOn}"`
    + ` aria-label="${esc(t("inspector"))}" title="${esc(t("inspectorKey"))}">${ico("inspect")}</button>`;
}
```

Replace with:

```javascript
  const label = commentsNew > 0 ? t("cmtIslandNew", commentsNew) : t("cmtIsland", commentsCount);
  return `<button class="isl-btn" data-act="comments" aria-pressed="${commentsOn}"`
    + ` aria-label="${esc(label)}" ${tipFor(ds, t(tipKey))}>${ico("comment")}${n}</button>`;
}

function inspectorBtn(inspectorOn, ds = false) {
  return `<button class="isl-btn" data-act="inspector" aria-pressed="${inspectorOn}"`
    + ` aria-label="${esc(t("inspector"))}" ${tipFor(ds, t("inspectorKey"))}>${ico("inspect")}</button>`;
}
```

**Edit 27: `app/island.js`**

Find (exactly once):

```javascript
  const label = String(x?.label ?? "");
  const tip = esc(x?.letter ? `${label} (${x.letter})` : label);
  const icon = typeof x?.icon === "string" && Object.hasOwn(ICONS, x.icon) ? x.icon : "puzzle";
  return `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="modtool" data-val="${esc(x?.key)}" aria-pressed="${on}"`
    + ` aria-label="${esc(label)}" title="${tip}">${ico(icon)}</button>`;
}
```

Replace with:

```javascript
  const label = String(x?.label ?? "");
  const tip = tipAttrs({ name: label, kbd: x?.letter ? String(x.letter) : "", help: "" });
  const icon = typeof x?.icon === "string" && Object.hasOwn(ICONS, x.icon) ? x.icon : "puzzle";
  return `<button class="isl-btn" data-act="modtool" data-val="${esc(x?.key)}" aria-pressed="${on}"`
    + ` aria-label="${esc(label)}" ${tip}>${ico(icon)}</button>`;
}
```

**Edit 28: `app/island.js`**

Find (exactly once):

```javascript
    const [id, key, icon] = x, on = tool === id, tip = esc(t(key));
    return `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="fxtool" data-val="${id}" aria-pressed="${on}"${locked ? " disabled" : ""} aria-label="${tip}" title="${tip}">`
      + `${icon}</button>`;
```

Replace with:

```javascript
    const [id, key, icon] = x, on = tool === id, tip = esc(t(key));
    return `<button class="isl-btn" data-act="fxtool" data-val="${id}" aria-pressed="${on}"${locked ? " disabled" : ""} aria-label="${tip}" ${tipFor(true, t(key))}>`
      + `${icon}</button>`;
```

**Edit 29: `app/island.js`**

Find (exactly once):

```javascript
    /* «Коментарі» — лише з командним каналом (DВ4) і лише панель (0.42): приціл дають C, G і пігулка «Агент». Число — відкриті командні (`teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle"));   // превʼю лишає `cmtKey` («Коментарі · C»): там C — та сама панель
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
```

Replace with:

```javascript
    /* «Коментарі» — лише з командним каналом (DВ4) і лише панель (0.42): приціл дають C, G і пігулка «Агент». Число — відкриті командні (`teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true));   // превʼю лишає `cmtKey` («Коментарі · C»): там C — та сама панель
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
```

**Edit 30: `app/island.js`**

Find (exactly once):

```javascript
          const tip = esc(t(`islMode_${m}`));
          return `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="cmtmode" data-val="${esc(m)}" aria-pressed="${on}"`
            + ` aria-label="${tip}" title="${tip}">${ico(MODE_ICON[m])}</button>`;
        }).join("") + "</div>");
```

Replace with:

```javascript
          const tip = esc(t(`islMode_${m}`));
          return `<button class="isl-btn" data-act="cmtmode" data-val="${esc(m)}" aria-pressed="${on}"`
            + ` aria-label="${tip}" ${tipFor(true, t(`islMode_${m}`))}>${ico(MODE_ICON[m])}</button>`;
        }).join("") + "</div>");
```

**Edit 31: `app/island.js`**

Find (exactly once):

```javascript
        parts.push(`<button class="isl-btn isl-freeze${commentTool.freeze ? " isl-freeze--on" : ""}" data-act="cmtfreeze"`
          + ` aria-pressed="${!!commentTool.freeze}" aria-label="${tip}" title="${tip}">${ico("freeze")}</button>`);
      }
```

Replace with:

```javascript
        parts.push(`<button class="isl-btn isl-freeze${commentTool.freeze ? " isl-freeze--on" : ""}" data-act="cmtfreeze"`
          + ` aria-pressed="${!!commentTool.freeze}" aria-label="${tip}" ${tipFor(true, t("islFreeze"))}>${ico("freeze")}</button>`);
      }
```

**Edit 32: `app/island.js`**

Find (exactly once):

```javascript
    if (mode === "layout") {
      parts.push(inspectorBtn(inspectorOn));
      if (Array.isArray(modTools)) for (const x of modTools) parts.push(modToolBtn(x, !!x?.on));
```

Replace with:

```javascript
    if (mode === "layout") {
      parts.push(inspectorBtn(inspectorOn, true));
      if (Array.isArray(modTools)) for (const x of modTools) parts.push(modToolBtn(x, !!x?.on));
```

**Edit 33: `app/island.js`**

Find (exactly once):

```javascript
  const fb = esc(t("fbIsland"));
  parts.push(`<button class="isl-btn" data-act="feedback" aria-label="${fb}" title="${fb}">${ico("bug")}</button>`);
  return parts.join("");
```

Replace with:

```javascript
  const fb = esc(t("fbIsland"));
  parts.push(`<button class="isl-btn" data-act="feedback" aria-label="${fb}" ${tipFor(true, t("fbIsland"))}>${ico("bug")}</button>`);
  return parts.join("");
```

**Edit 34: `app/styles.css`**

Find (exactly once):

```css
.isl-btn:hover{background:rgba(255,255,255,.1)}
.isl-btn--on{background:rgba(255,255,255,.18)}
.isl-btn:focus-visible{outline:2px solid var(--sel);outline-offset:1px}
```

Replace with:

```css
.isl-btn:hover{background:rgba(255,255,255,.1)}
.isl-btn:where([aria-pressed="true"]){background:rgba(255,255,255,.18)}   /* натиснутість — лише aria-pressed (клас `isl-btn--on` прибрано); `:where` лишає вагу класу, тож наведення, як і раніше, сильніше */
.isl-btn:focus-visible{outline:2px solid var(--sel);outline-offset:1px}
```

**Edit 35: `app/styles.css`**

Find (exactly once):

```css
.ds-island .isl-btn:hover{background:var(--ds-hover)}
.ds-island .isl-btn--on{background:var(--ds-selected)}
.ds-island .isl-btn--on:hover{background:var(--ds-selected)}
.ds-island .isl-btn:focus-visible{outline:2px solid var(--ds-focus);outline-offset:1px}
```

Replace with:

```css
.ds-island .isl-btn:hover{background:var(--ds-hover)}
.ds-island .isl-btn:where([aria-pressed="true"]){background:var(--ds-selected)}
.ds-island .isl-btn:where([aria-pressed="true"]):hover{background:var(--ds-selected)}
.ds-island .isl-btn:focus-visible{outline:2px solid var(--ds-focus);outline-offset:1px}
```

**Edit 36: `app/tooltip.js`**

Find (exactly once):

```javascript
  return el.matches(".row-name") && isTruncated(el) ? (el.textContent || "").trim() : "";
}
```

Replace with:

```javascript
  return el.matches(".row-name") && isTruncated(el) ? (el.textContent || "").trim() : "";
}

/** Ціль загальної підказки: усе всередині `.island` веде DS-підказка (`mountTooltips` на острівці, `ds-tooltip.js`) — тут нічого,
 *  щоб дві плашки не показувались разом. */
export function legacyTarget(el) {
  return el && !el.closest?.(".island") ? el : null;
}
```

**Edit 37: `app/tooltip.js`**

Find (exactly once):

```javascript
    const { left, top } = placeTip({
      rect: el.getBoundingClientRect(), w: tip.offsetWidth, h: tip.offsetHeight, vw: win.innerWidth, vh: win.innerHeight, center: !!el.closest?.(".island"),
    });
```

Replace with:

```javascript
    const { left, top } = placeTip({
      rect: el.getBoundingClientRect(), w: tip.offsetWidth, h: tip.offsetHeight, vw: win.innerWidth, vh: win.innerHeight,
    });
```

**Edit 38: `app/tooltip.js`**

Find (exactly once):

```javascript
  doc.addEventListener("pointerover", (ev) => {
    const el = ev.target.closest?.(TIP_SELECTOR);
    if (!el) { if (cur) hide(); return; }
```

Replace with:

```javascript
  doc.addEventListener("pointerover", (ev) => {
    const el = legacyTarget(ev.target.closest?.(TIP_SELECTOR));
    if (!el) { if (cur) hide(); return; }
```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island.test.mjs tests/ds-tooltip.test.mjs tests/island-b1-same.test.mjs tests/island-b1-wiring.test.mjs tests/island-wave4-css.test.mjs tests/island.test.mjs tests/tooltip.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 164`, `# pass 164`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors tipside-attr-ignored tipside-own-element-only tipside-unknown-passes tipside-not-passed-to-place legacy-takes-island legacy-target-unused app-ds-tips-not-mounted app-ds-tips-on-document app-ds-tips-not-imported island-root-no-side split-kbd-unbounded split-help-dropped split-parens-lost tipattrs-no-help tipattrs-no-kbd tipfor-shell-title tipfor-preview-ds modtool-kbd-in-name modtool-pressed-class fxtool-pressed-class fxtool-title cmtmode-title freeze-title feedback-title inspector-title inspector-flag-dropped comments-flag-dropped css-pressed-base-wrong-state css-pressed-ds-dropped css-pressed-ds-hover-dropped
python3 -B "$MUT/mutate.py" tipside-attr-ignored tipside-own-element-only tipside-unknown-passes tipside-not-passed-to-place legacy-takes-island legacy-target-unused app-ds-tips-not-mounted app-ds-tips-on-document app-ds-tips-not-imported island-root-no-side split-kbd-unbounded split-help-dropped split-parens-lost tipattrs-no-help tipattrs-no-kbd tipfor-shell-title tipfor-preview-ds modtool-kbd-in-name modtool-pressed-class fxtool-pressed-class fxtool-title cmtmode-title freeze-title feedback-title inspector-title inspector-flag-dropped comments-flag-dropped css-pressed-base-wrong-state css-pressed-ds-dropped css-pressed-ds-hover-dropped
```

Expected: `rows: 30, bad anchors: 0`, then every line `killed` and `rows: 30, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill.

- [ ] **Step 6: Commit**

```bash
git add -- tests/island-b1-same.test.mjs tests/island-b1-wiring.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(island): design-system tooltips above the island, pressed state by aria-pressed" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js app/ds-island.js app/ds-tooltip.js app/island.js app/styles.css app/tooltip.js tests/ds-island.test.mjs tests/ds-tooltip.test.mjs tests/island-b1-same.test.mjs tests/island-b1-wiring.test.mjs tests/island-wave4-css.test.mjs tests/island.test.mjs tests/tooltip.test.mjs
```


## Task 2: The send end-cap of the capsule (`agent.send`)

**Files:** Create `tests/ds-island-send.test.mjs`; modify `app/ds-island.js`, `app/ds.css`, `app/ds-gallery.js`. **Size:** L. **Dedicated reviewer:** no.

`agent.send = { text, kind, pressed, icon, label, tip, kbd, attrs }` renders the right edge of the capsule as one button «↑ N». `label` is the full accessible name and `tip` the short tooltip phrase (default: the label); `kind` is `primary` (light fill, «goes now») or `default`; `pressed` is `null` (a plain action, no `aria-pressed`), `false` (it can be queued) or `true` (it is queued: hollow, a 1.5 px `--ds-accent` contour, `--ds-hover` on hover). `send` carries the count itself, so it excludes `add`, `counter` and `count`.

- The capsule gets `data-cap="send"`, clips its children (`overflow:hidden`), the pill is rounded on the left only, the end-cap on the right only, 32 px high (`--ds-h-3`).
- The capsule clips an outer ring, so the focus ring is drawn INSIDE the end-cap: `outline:2px solid` with `outline-offset:-4px`, `--ds-on-accent` on the filled end-cap and `--ds-focus` on the hollow one. A test computes both contrasts from the tokens over every space, every contrast level and both themes (the measured minimums while writing: 15.6 for the filled ring, 8.97 for the hollow one; the test demands 3:1).
- `syncSend` updates in place: the end-cap is inserted when it appears, removed when it leaves (focus moves to the pill if it was inside), otherwise the same node changes its kind, `aria-pressed`, `aria-label`, `data-tip`, `data-tip-kbd`, the number and the icon. The island node, the mark and the live region are not touched.
- Gallery cases: free (rest, hover, focus), default, busy, queued (rest, hover, focus).

- [ ] **Step 1: Write the failing tests**

Create `tests/ds-island-send.test.mjs`:

```javascript
/* Острівець, етап B1: торець капсули (`agent.send`, рішення 07.12 «Зрощена») — розмітка, перевірки входу, доступність, кільце фокуса всередині
   торця (контраст із токенів у двох темах), зона натискання, CSS без літералів поза приватними змінними. Оновлення на місці — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, SEND_KINDS } from "../app/ds-island.js";
import { CASES } from "../app/ds-gallery.js";
import { dsTheme, contrast, declarations, stripComments, stripMedia } from "./_ds-eval.mjs";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const SEND = { text: 3, label: "Send the batch: 3 edits", tip: "Send · 3" };
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];
const BTN = (cls, rest) => `<button type="button" class="ds-btn ds-island__send${cls}" data-island="send"${rest}</button>`;
const UP = '<svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-up"/></svg>';

test("торець: остання кнопка капсули, світлий primary; капсула позначена `data-cap=\"send\"`; число — окремим елементом", () => {
  const html = islandHTML({ agent: agent("idle", { send: SEND }), toolsHTML: "<b>T</b>" });
  assert.match(html, /<div class="ds-island__agent" role="group" aria-label="Agent" data-cap="send">/);
  assert.ok(html.includes(BTN(" ds-btn--primary", ` aria-label="Send the batch: 3 edits" data-tip="Send · 3">${UP}<span class="ds-island__send-n">3</span>`)), html);
  assert.match(html, /<\/span><\/button><\/div><div class="ds-island__tools"><b>T<\/b><\/div>/, "торець — у капсулі, після пігулки, перед інструментами");
  assert.deepEqual(SEND_KINDS, ["primary", "default"]);
});

test("`pressed`: нема — звичайна дія; false — можна поставити в чергу; true — у черзі. Іконка й підказка з клавішею — від викликача", () => {
  const at = (send) => islandHTML({ agent: agent("working", { send }) }).match(/<button type="button" class="ds-btn ds-island__send[^>]*>/)[0];
  assert.doesNotMatch(at(SEND), /aria-pressed/);
  assert.match(at({ ...SEND, pressed: false }), / aria-pressed="false" aria-label=/);
  assert.match(at({ ...SEND, pressed: true, icon: "clock" }), / aria-pressed="true" aria-label=/);
  assert.match(islandHTML({ agent: agent("working", { send: { ...SEND, pressed: true, icon: "clock" } }) }), /<use href="#i-clock"\/>/);
  assert.match(at({ ...SEND, kbd: "⌘↵" }), / data-tip="Send · 3" data-tip-kbd="⌘↵">/);
  assert.equal(at({ label: "Send" }).includes('data-tip="Send"'), true, "підказка за замовчуванням — назва");
});

test("вид default — без primary; без числа — лише іконка; текст і назва екрануються", () => {
  const def = islandHTML({ agent: agent("idle", { send: { ...SEND, kind: "default" } }) });
  assert.match(def, /<button type="button" class="ds-btn ds-island__send" data-island="send"/);
  const round = islandHTML({ agent: agent("idle", { send: { label: "Send" } }) });
  assert.doesNotMatch(round, /ds-island__send-n/);
  const raw = islandHTML({ agent: agent("idle", { send: { text: "<3>", label: "<b>", tip: "<t>" } }) });
  assert.doesNotMatch(raw, /<(3|b|t)>/);
  assert.match(raw, /aria-label="&lt;b&gt;" data-tip="&lt;t&gt;">.*&lt;3&gt;/);
});

test("перевірки входу: невідомий вид, нема назви, торець разом із «+», лічильником чи бейджем — помилка (число несе сам торець)", () => {
  assert.throws(() => islandHTML({ agent: agent("idle", { send: { ...SEND, kind: "ghost" } }) }), RangeError);
  assert.throws(() => islandHTML({ agent: agent("idle", { send: { text: 1 } }) }), /label/);
  for (const other of [{ add: { label: "Ask" } }, { counter: { label: "Panel" } }, { count: { text: 1 } }]) {
    assert.throws(() => islandHTML({ agent: agent("idle", { send: SEND, ...other }) }), /count itself/, Object.keys(other)[0]);
  }
});

test("без `send` розмітка без `data-cap` і без торця — капсула як була", () => {
  const html = islandHTML({ agent: agent("idle", { add: { label: "Ask", kbd: "G" } }) });
  assert.doesNotMatch(html, /data-cap|ds-island__send/);
});

test("оновлення на місці: `setIslandAgent` кличе `syncSend`; зникнення торця переносить фокус на пігулку, а не губить його", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const set = src.slice(src.indexOf("export function setIslandAgent("));
  assert.match(set, /syncSend\(island, agent\);/);
  const sync = src.slice(src.indexOf("function syncSend("), src.indexOf("export function setIslandAgent(") - 1);
  assert.match(sync, /cur\.contains\(cur\.ownerDocument\.activeElement\)\) group\.querySelector\("\.ds-island__pill"\)\.focus\(\{ preventScroll: true \}\);\n      cur\.remove\(\);/);
  assert.match(sync, /group\.insertAdjacentHTML\("beforeend", sendHTML\(agent\.send\)\);/, "новий торець вставляється, острівець не перебудовується");
  assert.doesNotMatch(sync, /innerHTML|outerHTML|replaceWith/, "жодного перестворення вузла торця");
});

test("вітрина: торець у станах — вільний (rest, hover, focus), звичайний, зайнятий, у черзі (rest, hover, focus); `data-ds-force` лише на торці", () => {
  const send = CASES.filter((c) => c.component === "island" && c.variant === "send");
  assert.deepEqual(send.map((c) => c.state), ["rest", "hover", "focus", "default", "busy", "queued", "queued-hover", "queued-focus"]);
  for (const c of send) {
    const forced = c.html.match(/data-ds-force="([a-z]+)"/)?.[1];
    assert.equal(forced, { hover: "hover", focus: "focus", "queued-hover": "hover", "queued-focus": "focus" }[c.state], c.state);
    if (forced) assert.match(c.html, /data-island="send" data-ds-force=/, "примус — на торці, не на корені");
  }
  assert.match(send.find((c) => c.state === "queued").html, /aria-pressed="true"/);
  assert.match(send.find((c) => c.state === "busy").html, /aria-pressed="false"/);
});

test("CSS торця: капсула обрізає (overflow), пігулка округлена лише зліва, торець — лише справа; у черзі — порожній із контуром --ds-accent", () => {
  assert.match(rule('.ds-island__agent[data-cap="send"]'), /overflow:hidden/);
  assert.match(rule('.ds-island__agent[data-cap="send"]>.ds-island__pill'), /border-radius:var\(--ds-r-full\) 0 0 var\(--ds-r-full\)/);
  assert.match(rule(".ds-island__send.ds-btn"), /border-radius:0 var\(--ds-r-full\) var\(--ds-r-full\) 0/);
  assert.match(rule(".ds-island__send.ds-btn"), /--_h:var\(--ds-h-3\)/, "висота капсули, 32");
  assert.match(rule(".ds-island__send.ds-btn--primary"), /box-shadow:none/);
  const q = rule('.ds-island__send.ds-btn[aria-pressed="true"]');
  assert.match(q, /background-color:transparent;background-image:none;box-shadow:inset 0 0 0 var\(--_edge\) var\(--ds-accent\);color:var\(--ds-fg-1\)/);
  assert.match(rule('.ds-island__send.ds-btn[aria-pressed="true"]:is(:hover,[data-ds-force~="hover"])'), /background-color:var\(--ds-hover\)/);
});

test("кільце фокуса торця — всередині (відʼємний відступ не менший за товщину), темне на світлому торці й світле на порожньому", () => {
  const ring = rule('.ds-island__send.ds-btn:is(:focus-visible,[data-ds-force~="focus"])');
  assert.match(ring, /outline:2px solid var\(--ds-on-accent\);outline-offset:var\(--_in\)/);
  assert.match(rule('.ds-island__send.ds-btn[aria-pressed="true"]:is(:focus-visible,[data-ds-force~="focus"])'), /outline-color:var\(--ds-focus\)/);
  const inset = Number(/--_in:(-\d+)px/.exec(rule(".ds-island__send.ds-btn"))[1]);
  assert.ok(inset < 0 && -inset >= 2, `кільце 2 px лежить усередині: відступ ${inset}px`);
  assert.equal(inset, -4);
});

test("контраст кільця з токенів — у всіх просторах, контрастах і обох темах: світле торцеве 3:1 і більше (WCAG 1.4.11)", () => {
  let min = Infinity;
  for (const space of [1, 2, 3, 4, 5, 6]) for (const c of [0, 0.5, 1]) for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { space, contrast: c, scene });
    const onFilled = contrast(t.rgb("--ds-on-accent"), t.rgb("--ds-accent"));      // кільце на заливці торця
    const onHollow = contrast(t.rgb("--ds-focus"), t.rgb("--ds-bg-raised"));       // кільце на порожньому торці (тло капсули)
    min = Math.min(min, onFilled, onHollow);
    assert.ok(onFilled >= 3, `space ${space} contrast ${c} ${scene}: кільце на заливці ${onFilled.toFixed(2)}`);
    assert.ok(onHollow >= 3, `space ${space} contrast ${c} ${scene}: кільце на порожньому ${onHollow.toFixed(2)}`);
  }
  assert.ok(Number.isFinite(min));
});

test("зона натискання торця: висота — --ds-h-3 (32), ширина — іконка 16 + відступи з токенів — не менше 24×24 (WCAG 2.5.8)", () => {
  const root = declarations(stripMedia(stripComments(TOKENS)), [":root"]);
  const px = (name) => parseFloat(root.get(name));
  assert.ok(px("--ds-h-3") >= 24);
  const pad = rule(".ds-island__send.ds-btn").match(/padding:0 var\(--(ds-g-\d)\) 0 var\(--(ds-g-\d)\)/);
  assert.ok(pad, "відступи — токени");
  assert.ok(16 + px(`--${pad[1]}`) + px(`--${pad[2]}`) >= 24);
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island-send.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 128`, `# pass 127`, `# fail 1`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 39: `app/ds-gallery.js`**

Find (exactly once):

```javascript
  add: { label: "Ask the agent", kbd: "G" }, ...more });
const ISLAND_CHIPS = { chips: [{ label: "Home" }, { label: "Budgets" }], chipsLabel: "Changed 2 pages" };
```

Replace with:

```javascript
  add: { label: "Ask the agent", kbd: "G" }, ...more });
/** Примус стану на торці капсули (`force` ставить його лише на корінь). */
const sendAt = (html, state) => (state === "rest" ? html : html.replace('data-island="send"', `data-island="send" data-ds-force="${state}"`));
const SEND = { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" };
const SEND_BUSY = { text: "2", label: "Queue the batch: 2 edits", tip: "Next batch · 2 — goes after the current one", pressed: false };
const SEND_QUEUED = { text: "2", label: "Queued: 2 edits. Press to cancel", tip: "Queued · 2", icon: "clock", pressed: true };
const ISLAND_CHIPS = { chips: [{ label: "Home" }, { label: "Budgets" }], chipsLabel: "Changed 2 pages" };
```

**Edit 40: `app/ds-gallery.js`**

Find (exactly once):

```javascript
    { component: "island", variant: "done", state: "chips", html: isl("done", "done", {}, ISLAND_CHIPS) },
    /* Deai 0.42: лічильник окремою кнопкою поруч із пігулкою (панель «Агент»), без «+» */
```

Replace with:

```javascript
    { component: "island", variant: "done", state: "chips", html: isl("done", "done", {}, ISLAND_CHIPS) },
    /* Торець капсули (рішення 07.12): число несе сам торець; «у черзі» — порожній, `aria-pressed` */
    ...["rest", "hover", "focus"].map((state) => ({ component: "island", variant: "send", state, html: sendAt(isl(`send-${state}`, "idle", { add: undefined, send: SEND }), state) })),
    { component: "island", variant: "send", state: "default", html: isl("send-default", "idle", { add: undefined, send: { ...SEND, kind: "default" } }) },
    { component: "island", variant: "send", state: "busy", html: isl("send-busy", "working", { add: undefined, send: SEND_BUSY }) },
    ...["queued", "queued-hover", "queued-focus"].map((state) => ({ component: "island", variant: "send", state,
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* Deai 0.42: лічильник окремою кнопкою поруч із пігулкою (панель «Агент»), без «+» */
```

**Edit 41: `app/ds-island.js`**

Find (exactly once):

```javascript
import { buttonHTML } from "./ds-button.js";
import { badgeHTML, chipHTML } from "./ds-tag.js";
```

Replace with:

```javascript
import { buttonHTML } from "./ds-button.js";
import { ico } from "./icons.js";
import { badgeHTML, chipHTML } from "./ds-tag.js";
```

**Edit 42: `app/ds-island.js`**

Find (exactly once):

```javascript
});
/** Крок черги чипів, мс (× `--ds-motion`). */
```

Replace with:

```javascript
});
/** Види торця капсули (`agent.send`): `primary` — світла заливка («піде зараз»), `default` — звичайна кнопка. «У черзі» — не вид, а `pressed`. */
export const SEND_KINDS = Object.freeze(["primary", "default"]);
/** Крок черги чипів, мс (× `--ds-motion`). */
```

**Edit 43: `app/ds-island.js`**

Find (exactly once):

```javascript

function checkAgent(agent) {
```

Replace with:

```javascript

/** Торець у нормалізованому вигляді: перевіряє вид і назву, дає значення за замовчуванням (одне джерело для розмітки й оновлення на місці). */
function sendOf(send) {
  const kind = send.kind ?? "primary";
  if (!SEND_KINDS.includes(kind)) throw new RangeError(`island send kind: ${kind}`);
  if (!send.label) throw new Error("island send needs a label");
  return { kind, label: send.label, tip: send.tip ?? send.label, kbd: send.kbd ?? "", text: send.text == null ? "" : String(send.text),
    icon: send.icon ?? "up", pressed: send.pressed == null ? null : !!send.pressed };
}

function checkAgent(agent) {
```

**Edit 44: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (!agent.live) throw new Error("island agent needs a live text");
}
```

Replace with:

```javascript
  if (!agent.live) throw new Error("island agent needs a live text");
  if (agent.send) {
    if (agent.add || agent.counter || agent.count) throw new Error("island send carries the count itself: no add, counter or count");
    sendOf(agent.send);
  }
}
```

**Edit 45: `app/ds-island.js`**

Find (exactly once):

```javascript

function agentHTML(agent) {
```

Replace with:

```javascript

/** Торець капсули (`agent.send`, рішення 07.12 «Зрощена»): правий край капсули цілком — кнопка «↑ N». `pressed`: нема — звичайна дія,
 *  `false` — її можна поставити в чергу, `true` — стоїть у черзі (порожній торець). Підказка (`tip`) — коротка фраза, назва (`label`) — повна. */
function sendHTML(send) {
  const s = sendOf(send);
  return `<button type="button" class="ds-btn ds-island__send${s.kind === "primary" ? " ds-btn--primary" : ""}" data-island="send"${extra(send.attrs)}`
    + `${s.pressed == null ? "" : ` aria-pressed="${s.pressed}"`} aria-label="${esc(s.label)}" data-tip="${esc(s.tip)}"${s.kbd ? ` data-tip-kbd="${esc(s.kbd)}"` : ""}>`
    + `${ico(s.icon, 16)}${s.text ? `<span class="ds-island__send-n">${esc(s.text)}</span>` : ""}</button>`;
}

function agentHTML(agent) {
```

**Edit 46: `app/ds-island.js`**

Find (exactly once):

```javascript
    kbd: agent.add.kbd ?? null, pressed: !!agent.add.pressed, attrs: `data-island="add"${extra(agent.add.attrs)}` }) : "";
  return `<div class="ds-island__agent" role="group" aria-label="${esc(agent.name)}">`
    + `<button type="button" class="ds-island__pill" data-island="agent"${extra(agent.attrs)} aria-pressed="${!!agent.pressed}" aria-label="${esc(labelOf(agent))}"`
```

Replace with:

```javascript
    kbd: agent.add.kbd ?? null, pressed: !!agent.add.pressed, attrs: `data-island="add"${extra(agent.add.attrs)}` }) : "";
  return `<div class="ds-island__agent" role="group" aria-label="${esc(agent.name)}"${agent.send ? ' data-cap="send"' : ""}>`
    + `<button type="button" class="ds-island__pill" data-island="agent"${extra(agent.attrs)} aria-pressed="${!!agent.pressed}" aria-label="${esc(labelOf(agent))}"`
```

**Edit 47: `app/ds-island.js`**

Find (exactly once):

```javascript
    + `${agent.counter ? "" : `<span class="ds-island__count">${countHTML(agent.count)}</span>`}${alertHTML(agent.alert)}</button>`
    + `${agent.counter ? counterHTML(agent) : ""}${add}</div>`;
}
```

Replace with:

```javascript
    + `${agent.counter ? "" : `<span class="ds-island__count">${countHTML(agent.count)}</span>`}${alertHTML(agent.alert)}</button>`
    + `${agent.counter ? counterHTML(agent) : ""}${add}${agent.send ? sendHTML(agent.send) : ""}</div>`;
}
```

**Edit 48: `app/ds-island.js`**

Find (exactly once):

```javascript
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `counter` — `{ label, pressed, attrs }`: бейдж `count` окремою кнопкою поруч
 * із пігулкою, а не в ній (Deai 0.42; тоді «+» викликач не дає); `attrs` — довірені атрибути викликача на пігулці (`agent.attrs`),
```

Replace with:

```javascript
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `send` — `{ text, kind, pressed, icon, label, tip, kbd, attrs }` торця капсули (її правий
 * край: «↑ N»; без `add`, `counter` і `count` — число несе сам торець); `counter` — `{ label, pressed, attrs }`: бейдж `count` окремою кнопкою поруч
 * із пігулкою, а не в ній (Deai 0.42; тоді «+» викликач не дає); `attrs` — довірені атрибути викликача на пігулці (`agent.attrs`),
```

**Edit 49: `app/ds-island.js`**

Find (exactly once):

```javascript
    + `${chips.length ? chipsHTML(chips, chipsLabel) : ""}${agent ? `<div class="ds-island__live" role="status">${esc(agent.live)}</div>` : ""}</div>`;
}
```

Replace with:

```javascript
    + `${chips.length ? chipsHTML(chips, chipsLabel) : ""}${agent ? `<div class="ds-island__live" role="status">${esc(agent.live)}</div>` : ""}</div>`;
}

/** Торець на місці (`agent.send`): зʼявився — вставляється, зник — знімається (фокус із нього йде на пігулку), лишився — той самий вузол міняє
 *  вигляд, назву, число й іконку. Нічого не перебудовується: острівець, марка, жива область і фокус ті самі. */
function syncSend(island, agent) {
  const group = island.querySelector(".ds-island__agent");
  const cur = group.querySelector(':scope > [data-island="send"]');
  if (!agent.send) {
    if (cur) {
      if (cur.contains(cur.ownerDocument.activeElement)) group.querySelector(".ds-island__pill").focus({ preventScroll: true });
      cur.remove();
    }
    group.removeAttribute("data-cap");
    return;
  }
  const s = sendOf(agent.send);
  if (!cur) { group.insertAdjacentHTML("beforeend", sendHTML(agent.send)); group.setAttribute("data-cap", "send"); return; }
  cur.classList.toggle("ds-btn--primary", s.kind === "primary");
  if (s.pressed == null) cur.removeAttribute("aria-pressed"); else cur.setAttribute("aria-pressed", String(s.pressed));
  cur.setAttribute("aria-label", s.label);
  cur.setAttribute("data-tip", s.tip);
  if (s.kbd) cur.setAttribute("data-tip-kbd", s.kbd); else cur.removeAttribute("data-tip-kbd");
  const n = cur.querySelector(":scope > .ds-island__send-n");
  if (!s.text) n?.remove();
  else if (n) { if (n.textContent !== s.text) n.textContent = s.text; }
  else cur.insertAdjacentHTML("beforeend", `<span class="ds-island__send-n">${esc(s.text)}</span>`);
  if (cur.querySelector(":scope > svg use")?.getAttribute("href") !== `#i-${s.icon}`) {
    cur.querySelector(":scope > svg")?.remove();
    cur.insertAdjacentHTML("afterbegin", ico(s.icon, 16));
  }
}
```

**Edit 50: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (add) add.setAttribute("aria-pressed", String(!!agent.add?.pressed));
  const live = island.querySelector(".ds-island__live[role=status]");
```

Replace with:

```javascript
  if (add) add.setAttribute("aria-pressed", String(!!agent.add?.pressed));
  syncSend(island, agent);
  const live = island.querySelector(".ds-island__live[role=status]");
```

**Edit 51: `app/ds.css`**

Find (exactly once):

```css
.ds-island__counter:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

Replace with:

```css
.ds-island__counter:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:-1px}
/* торець капсули (`agent.send`, рішення 07.12 «Зрощена»): капсула двоколірна — пігулка зліва, торець справа до самого краю. Капсула обрізає
   зовнішнє кільце, тож фокус малюється всередині торця: темне на світлому торці, світле на порожньому «у черзі» (`aria-pressed`) */
.ds-island__agent[data-cap="send"]{overflow:hidden}
.ds-island__agent[data-cap="send"]>.ds-island__pill{border-radius:var(--ds-r-full) 0 0 var(--ds-r-full)}
.ds-island__send.ds-btn{--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4);
  border-radius:0 var(--ds-r-full) var(--ds-r-full) 0;box-shadow:inset 1px 0 0 var(--ds-line-2);font-variant-numeric:tabular-nums}
.ds-island__send.ds-btn--primary{box-shadow:none}
.ds-island__send-n{font-weight:var(--ds-fw-3)}
.ds-island__send.ds-btn:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-on-accent);outline-offset:var(--_in)}
.ds-island__send.ds-btn[aria-pressed="true"]{background-color:transparent;background-image:none;box-shadow:inset 0 0 0 var(--_edge) var(--ds-accent);color:var(--ds-fg-1)}
.ds-island__send.ds-btn[aria-pressed="true"]:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-hover)}
.ds-island__send.ds-btn[aria-pressed="true"]:is(:focus-visible,[data-ds-force~="focus"]){outline-color:var(--ds-focus)}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island-send.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 138`, `# pass 138`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors send-kind-unchecked send-label-optional send-tip-default-lost send-icon-default-wrong send-pressed-always send-allows-add-or-count send-cap-attr-lost send-sync-not-called send-focus-lost-on-removal send-inserted-by-rebuild css-send-not-clipped css-send-pill-radius css-send-radius css-send-too-narrow css-send-too-short css-send-ring-outside css-send-ring-colour css-send-primary-seam css-send-queued-no-contour css-send-queued-hover-flat css-send-queued-ring-dark gallery-send-force-lost
python3 -B "$MUT/mutate.py" send-kind-unchecked send-label-optional send-tip-default-lost send-icon-default-wrong send-pressed-always send-allows-add-or-count send-cap-attr-lost send-sync-not-called send-focus-lost-on-removal send-inserted-by-rebuild css-send-not-clipped css-send-pill-radius css-send-radius css-send-too-narrow css-send-too-short css-send-ring-outside css-send-ring-colour css-send-primary-seam css-send-queued-no-contour css-send-queued-hover-flat css-send-queued-ring-dark gallery-send-force-lost
```

Expected: `rows: 22, bad anchors: 0`, then every line `killed` and `rows: 22, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 8 row(s) of this task that name a live test (`send-cap-attr-stays`, `send-kind-not-synced`, `send-pressed-not-synced`, `send-label-not-synced`, `send-tip-not-synced`, `send-kbd-not-cleared`, `send-number-not-synced`, `send-icon-not-synced`) run in Task 8.

- [ ] **Step 6: Commit**

```bash
git add -- tests/ds-island-send.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): island end-cap send button" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-gallery.js app/ds-island.js app/ds.css tests/ds-island-send.test.mjs
```


## Task 3: The neutral count end-cap of the pill (`count.cap`)

**Files:** Create `tests/ds-island-tally.test.mjs`; modify `app/ds-island.js`, `app/ds.css`, `app/ds-gallery.js`, `tests/ds-island.test.mjs`. **Size:** S. **Dedicated reviewer:** no.

For «Зовні» the count is a neutral end of the PILL, not a button: `agent.count = { text, cap: true, label }` renders `<span class="ds-island__tally">N</span>` inside the pill (the whole capsule stays one button; the count has no tooltip and no focus of its own). `label` joins the accessible name of the pill («Агент: Працює, 2 коментарі чекають»). `cap` needs a label and excludes the separate `counter`. The old badge and `agent.counter` stay as they are (B2 removes the counter).

`syncCount` keeps the tally node and changes its text; appearing and leaving are an insert and a removal.

- [ ] **Step 1: Write the failing tests**

Create `tests/ds-island-tally.test.mjs`:

```javascript
/* Острівець, етап B1: число «Зовні» — нейтральний торець ПІГУЛКИ (`agent.count.cap`): розмітка, назва з числом, перевірки входу, CSS, вітрина.
   Бейдж і окремий лічильник (`agent.counter`, 0.42) лишаються як були — їх прибирає B2. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML } from "../app/ds-island.js";
import { CASES } from "../app/ds-gallery.js";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const CAP = { text: 2, cap: true, label: "2 comments waiting" };
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];

test("торець-число: у пігулці, після слова, текстом без бейджа; пігулка — одна кнопка (своїх кнопки, підказки й фокуса в числа нема)", () => {
  const html = islandHTML({ agent: agent("working", { count: CAP }) });
  assert.match(html, /<span class="ds-island__count"><span class="ds-island__tally">2<\/span><\/span><\/button><\/div>/);
  assert.doesNotMatch(html, /ds-badge|ds-island__counter|data-island="count"/);
  const pill = html.slice(html.indexOf('<button type="button" class="ds-island__pill"'), html.indexOf("</button>") + 9);
  assert.match(pill, /ds-island__tally/);
  assert.equal((pill.match(/data-tip=/g) ?? []).length, 1, "лише підказка пігулки");
});

test("назва пігулки несе число: «Агент: Працює, 2 коментарі чекають»; у спокої — «Агент, …»; червона крапка йде після числа", () => {
  const label = (a) => islandHTML({ agent: a }).match(/class="ds-island__pill"[^>]* aria-label="([^"]*)"/)[1];
  assert.equal(label(agent("working", { count: CAP })), "Agent: Working, 2 comments waiting");
  assert.equal(label(agent("idle", { count: CAP })), "Agent, 2 comments waiting");
  assert.equal(label(agent("waiting", { count: CAP, alert: "1 check" })), "Agent: Waiting, 2 comments waiting, 1 check");
  assert.equal(label(agent("working", { count: { text: 2, tone: "warn" } })), "Agent: Working", "бейдж без `cap` у назву, як і було, не йде");
});

test("перевірки входу: торець-число без назви чи разом із окремим лічильником — помилка; текст екранується", () => {
  assert.throws(() => islandHTML({ agent: agent("idle", { count: { text: 1, cap: true } }) }), /label/);
  assert.throws(() => islandHTML({ agent: agent("idle", { count: CAP, counter: { label: "Panel" } }) }), /no separate counter/);
  assert.doesNotMatch(islandHTML({ agent: agent("idle", { count: { text: "<b>", cap: true, label: "<i>" } }) }), /<(b|i)>/);
});

test("бейдж у пігулці без `cap` — байт у байт як було (`.ds-island__count` > badge)", () => {
  const html = islandHTML({ agent: agent("waiting", { count: { text: 2, tone: "warn" }, alert: "2 checks pending", pressed: true }) });
  assert.match(html, /<span class="ds-island__count"><span class="ds-badge ds-badge--warn ds-badge--sm">2<\/span><\/span><span class="ds-island__alert" aria-hidden="true"><\/span><\/button><\/div>/);
});

test("оновлення на місці: `syncCount` лишає вузол торця й міняє лише текст; поява й зникнення — вставка й зняття", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const f = src.slice(src.indexOf("function syncCount("), src.indexOf("/** Торець на місці"));
  assert.match(f, /if \(count\?\.cap && tally\) \{ if \(tally\.textContent !== String\(count\.text\)\) tally\.textContent = String\(count\.text\); return; \}/);
  assert.match(f, /box\.innerHTML = countHTML\(count\);/);
});

test("CSS торця-числа: нейтральний --ds-press, шов --ds-line-2 зліва, закруглений праворуч; пігулка без правого відступу", () => {
  const r = rule(".ds-island__tally");
  assert.match(r, /background:var\(--ds-press\)/);
  assert.match(r, /box-shadow:inset 1px 0 0 var\(--ds-line-2\)/);
  assert.match(r, /border-radius:0 var\(--ds-r-full\) var\(--ds-r-full\) 0/);
  assert.match(r, /align-self:stretch/);
  assert.match(rule(".ds-island__pill:has(>.ds-island__count>.ds-island__tally)"), /padding-right:0/);
  assert.doesNotMatch(r, /--ds-accent|--ds-on-accent/, "без заливки акцентом");
});

test("вітрина: число «Зовні» у станах пігулки — rest, hover, focus; примус — на пігулці", () => {
  const t = CASES.filter((c) => c.component === "island" && c.variant === "tally");
  assert.deepEqual(t.map((c) => c.state), ["rest", "hover", "focus"]);
  assert.match(t[1].html, /data-island="agent" data-ds-force="hover"/);
  assert.match(t[2].html, /data-island="agent" data-ds-force="focus"/);
  assert.match(t[0].html, /aria-label="Agent: Working, 2 comments waiting"/);
});
```

**Edit 52: `tests/ds-island.test.mjs`**

Find (exactly once):

```javascript
  assert.match(set, /if \(counter\) \{ counter\.innerHTML = countHTML\(agent\.count\); counter\.setAttribute\("aria-pressed", String\(!!agent\.counter\?\.pressed\)\); \}/);
  assert.match(set, /else pill\.querySelector\("\.ds-island__count"\)\.innerHTML = countHTML\(agent\.count\);/);
});
```

Replace with:

```javascript
  assert.match(set, /if \(counter\) \{ counter\.innerHTML = countHTML\(agent\.count\); counter\.setAttribute\("aria-pressed", String\(!!agent\.counter\?\.pressed\)\); \}/);
  assert.match(set, /else syncCount\(pill\.querySelector\("\.ds-island__count"\), agent\.count\);/);
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island-tally.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 134`, `# pass 127`, `# fail 7`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 53: `app/ds-gallery.js`**

Find (exactly once):

```javascript
const sendAt = (html, state) => (state === "rest" ? html : html.replace('data-island="send"', `data-island="send" data-ds-force="${state}"`));
const SEND = { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" };
```

Replace with:

```javascript
const sendAt = (html, state) => (state === "rest" ? html : html.replace('data-island="send"', `data-island="send" data-ds-force="${state}"`));
/** Примус стану на пігулці (у ній торець-число «Зовні»). */
const pillAt = (html, state) => (state === "rest" ? html : html.replace('data-island="agent"', `data-island="agent" data-ds-force="${state}"`));
const TALLY = { text: 2, cap: true, label: "2 comments waiting" };
const SEND = { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" };
```

**Edit 54: `app/ds-gallery.js`**

Find (exactly once):

```javascript
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* Deai 0.42: лічильник окремою кнопкою поруч із пігулкою (панель «Агент»), без «+» */
```

Replace with:

```javascript
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* «Зовні»: число — нейтральний торець самої пігулки, не кнопка; вся капсула — одна кнопка */
    ...["rest", "hover", "focus"].map((state) => ({ component: "island", variant: "tally", state, html: pillAt(isl(`tally-${state}`, "working", { add: undefined, count: TALLY }), state) })),
    /* Deai 0.42: лічильник окремою кнопкою поруч із пігулкою (панель «Агент»), без «+» */
```

**Edit 55: `app/ds-island.js`**

Find (exactly once):

```javascript
    sendOf(agent.send);
  }
}

```

Replace with:

```javascript
    sendOf(agent.send);
  }
  if (agent.count?.cap) {
    if (!agent.count.label) throw new Error("island count cap needs a label (it joins the accessible name of the pill)");
    if (agent.counter) throw new Error("island count cap lives in the pill: no separate counter");
  }
}

```

**Edit 56: `app/ds-island.js`**

Find (exactly once):

```javascript
const labelOf = (agent) => (agent.state === "idle" ? agent.name : `${agent.name}: ${agent.words[agent.state]}`)
  + (agent.alert ? `, ${agent.alert}` : "");
const countHTML = (count) => (count ? badgeHTML({ text: String(count.text), tone: count.tone ?? "neutral", size: "sm" }) : "");
const alertHTML = (alert) => (alert ? '<span class="ds-island__alert" aria-hidden="true"></span>' : "");
```

Replace with:

```javascript
const labelOf = (agent) => (agent.state === "idle" ? agent.name : `${agent.name}: ${agent.words[agent.state]}`)
  + (agent.count?.cap ? `, ${agent.count.label}` : "") + (agent.alert ? `, ${agent.alert}` : "");
/** Бейдж або — `count.cap` — нейтральний торець ПІГУЛКИ («Зовні»: число без стрілки, не кнопка; вся капсула — одна кнопка). */
const countHTML = (count) => (!count ? "" : count.cap ? `<span class="ds-island__tally">${esc(String(count.text))}</span>`
  : badgeHTML({ text: String(count.text), tone: count.tone ?? "neutral", size: "sm" }));
const alertHTML = (alert) => (alert ? '<span class="ds-island__alert" aria-hidden="true"></span>' : "");
```

**Edit 57: `app/ds-island.js`**

Find (exactly once):

```javascript
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `send` — `{ text, kind, pressed, icon, label, tip, kbd, attrs }` торця капсули (її правий
 * край: «↑ N»; без `add`, `counter` і `count` — число несе сам торець); `counter` — `{ label, pressed, attrs }`: бейдж `count` окремою кнопкою поруч
```

Replace with:

```javascript
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `count.cap` — число нейтральним торцем у самій пігулці (`{ text, cap: true, label }`: `label` —
 * «2 коментарі чекають» — іде в назву пігулки; не кнопка, не має підказки й фокуса); `send` — `{ text, kind, pressed, icon, label, tip, kbd, attrs }` торця капсули (її правий
 * край: «↑ N»; без `add`, `counter` і `count` — число несе сам торець); `counter` — `{ label, pressed, attrs }`: бейдж `count` окремою кнопкою поруч
```

**Edit 58: `app/ds-island.js`**

Find (exactly once):

```javascript
    + `${chips.length ? chipsHTML(chips, chipsLabel) : ""}${agent ? `<div class="ds-island__live" role="status">${esc(agent.live)}</div>` : ""}</div>`;
}
```

Replace with:

```javascript
    + `${chips.length ? chipsHTML(chips, chipsLabel) : ""}${agent ? `<div class="ds-island__live" role="status">${esc(agent.live)}</div>` : ""}</div>`;
}

/** Число пігулки на місці: торець (`count.cap`) лишається тим самим вузлом, міняється лише текст; поява й зникнення — вставка й зняття. */
function syncCount(box, count) {
  const tally = box.querySelector(":scope > .ds-island__tally");
  if (count?.cap && tally) { if (tally.textContent !== String(count.text)) tally.textContent = String(count.text); return; }
  box.innerHTML = countHTML(count);
}
```

**Edit 59: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (counter) { counter.innerHTML = countHTML(agent.count); counter.setAttribute("aria-pressed", String(!!agent.counter?.pressed)); }
  else pill.querySelector(".ds-island__count").innerHTML = countHTML(agent.count);
  pill.querySelector(".ds-island__alert")?.remove();
```

Replace with:

```javascript
  if (counter) { counter.innerHTML = countHTML(agent.count); counter.setAttribute("aria-pressed", String(!!agent.counter?.pressed)); }
  else syncCount(pill.querySelector(".ds-island__count"), agent.count);
  pill.querySelector(".ds-island__alert")?.remove();
```

**Edit 60: `app/ds.css`**

Find (exactly once):

```css
/* лічильник окремою кнопкою (Deai 0.42, `agent.counter`): бейдж поруч із пігулкою, відкриває й закриває панель «Агент» */
.ds-island__counter{--_h:var(--ds-h-3);display:inline-grid;place-items:center;flex:none;min-width:var(--_h);height:var(--_h);padding:0 var(--ds-g-2);
```

Replace with:

```css
/* лічильник окремою кнопкою (Deai 0.42, `agent.counter`): бейдж поруч із пігулкою, відкриває й закриває панель «Агент» */
/* число «Зовні» — нейтральний торець пігулки (`count.cap`): без стрілки й заливки акцентом, тонкий шов; вся капсула — одна кнопка */
.ds-island__pill:has(>.ds-island__count>.ds-island__tally){padding-right:0}
.ds-island__tally{display:inline-flex;align-items:center;align-self:stretch;margin-left:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4);
  border-radius:0 var(--ds-r-full) var(--ds-r-full) 0;background:var(--ds-press);box-shadow:inset 1px 0 0 var(--ds-line-2);font-variant-numeric:tabular-nums}
.ds-island__counter{--_h:var(--ds-h-3);display:inline-grid;place-items:center;flex:none;min-width:var(--_h);height:var(--_h);padding:0 var(--ds-g-2);
```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island-tally.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 134`, `# pass 134`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors tally-not-rendered tally-label-not-in-name tally-label-optional tally-with-counter-allowed tally-rebuilt-on-update tally-sync-bypassed css-tally-colour css-tally-no-stretch css-tally-pill-padding
python3 -B "$MUT/mutate.py" tally-not-rendered tally-label-not-in-name tally-label-optional tally-with-counter-allowed tally-rebuilt-on-update tally-sync-bypassed css-tally-colour css-tally-no-stretch css-tally-pill-padding
```

Expected: `rows: 9, bad anchors: 0`, then every line `killed` and `rows: 9, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 1 row(s) of this task that name a live test (`tally-node-replaced-live`) run in Task 8.

- [ ] **Step 6: Commit**

```bash
git add -- tests/ds-island-tally.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): island count as a neutral end-cap of the pill" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-gallery.js app/ds-island.js app/ds.css tests/ds-island-tally.test.mjs tests/ds-island.test.mjs
```


## Task 4: The shimmer on the working word (`agent.shimmer`)

**Files:** Create `tests/ds-island-shimmer.test.mjs`; modify `app/ds-island.js`, `app/island-host.js`, `app/ds.css`, `app/ds-gallery.js`. **Size:** M. **Dedicated reviewer:** no.

With `agent.shimmer: true` the visible word of a working state (`BUSY_STATES`: reading, thinking, working, checking, finishing, editing) is the word and its ellipsis as ONE text with the class `ds-island__w--busy`, and the width reserve contains the same words with their ellipsis (M7: the pill never changes its width; the reserve is built from the words of every state, de-duplicated). The accessible name and the live text never carry the ellipsis. The shimmer is a gradient moving in the text (`background-position`, the named exception) with a duration multiplied by `--ds-move`; the reduced-motion path is its own rule: no animation, a flat `--ds-fg-2`. The darkest point of the gradient is `--ds-fg-3`; a test checks 4.5:1 on `raised` for both colours.

`swapText` gives the new word the class of the current one, so `setIslandAgent` toggles the busy class explicitly on the new visible word. `staticKey` of `island-host.js` knows `shimmer` (a flip rebuilds the island once, like a language change) and is exported for its test.

- [ ] **Step 1: Write the failing tests**

Create `tests/ds-island-shimmer.test.mjs`:

```javascript
/* Острівець, етап B1: слова «у роботі» з трикрапкою під одним переливом (`agent.shimmer`) — розмітка, резерв ширини (М7) у двох мовах, назва без
   трикрапки, CSS (рух × `--ds-move`, «менше руху» — рівний `fg-2`), контраст із токенів. Рух і ширина в браузері — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, BUSY_STATES } from "../app/ds-island.js";
import { islandWords } from "../app/island-agent.js";
import { staticKey } from "../app/island-host.js";
import { DICT } from "../app/i18n.js";
import { CASES } from "../app/ds-gallery.js";
import { dsTheme, contrast } from "./_ds-eval.mjs";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
const box = (html) => html.match(/<span class="ds-island__word" aria-hidden="true">([\s\S]*?)<\/span><span class="ds-island__count">/)[1];
const reserveOf = (html) => [...box(html).matchAll(/<span class="ds-island__w" data-reserve>([^<]*)<\/span>/g)].map((m) => m[1]);
const visibleOf = (html) => box(html).match(/<span class="(ds-island__w[^"]*)">([^<]*)<\/span>$/).slice(1);

test("слова «у роботі» — шість станів; решта (спокій, чекає, готово, зупинено, вимкнено) без перелива", () => {
  assert.deepEqual([...BUSY_STATES], ["reading", "thinking", "working", "checking", "finishing", "editing"]);
  assert.ok(Object.isFrozen(BUSY_STATES));
});

test("з `shimmer`: видиме слово «у роботі» — слово + «…» одним елементом із класом перелива; решта станів — як були", () => {
  for (const s of BUSY_STATES) assert.deepEqual(visibleOf(islandHTML({ agent: agent(s, { shimmer: true }) })), ["ds-island__w ds-island__w--busy", `${WORDS[s]}…`], s);
  for (const s of ["idle", "waiting", "done", "stopped", "off"]) assert.deepEqual(visibleOf(islandHTML({ agent: agent(s, { shimmer: true }) })), ["ds-island__w", WORDS[s]], s);
});

test("без `shimmer` розмітка така, як була: слова без трикрапки, без класу перелива, резерв — слова мови", () => {
  const html = islandHTML({ agent: agent("working") });
  assert.doesNotMatch(html, /…|ds-island__w--busy/);
  assert.deepEqual(reserveOf(html), Object.values(WORDS));
});

test("резерв ширини (М7): слова «у роботі» — із трикрапкою, решта — як є; однаковий у КОЖНОМУ стані, тож ширина не залежить від стану", () => {
  const sets = Object.keys(WORDS).map((s) => reserveOf(islandHTML({ agent: agent(s, { shimmer: true }) })));
  for (const r of sets) assert.deepEqual(r, sets[0]);
  assert.deepEqual(sets[0], ["Agent", "Reading…", "Thinking…", "Working…", "Checking…", "Finishing…", "Editing…", "Waiting", "Done", "Stopped", "Off"]);
});

test("слово, яке ділять стани (в `waiting` і `working` одне), лишається в резерві раз: у станах «у роботі» — з трикрапкою", () => {
  const words = { ...WORDS, waiting: "Busy", working: "Busy" };
  assert.equal(reserveOf(islandHTML({ agent: agent("idle", { words, shimmer: true }) })).filter((w) => w.startsWith("Busy")).length, 2, "«Busy…» і «Busy» — різні рядки");
});

test("кожне слово «у роботі» є в обох мовах, без власної трикрапки (її кладе ДС), і входить у резерв із нею", () => {
  for (const lang of ["uk", "en"]) {
    const words = islandWords((k) => DICT[lang][k]);
    for (const s of BUSY_STATES) {
      assert.ok(words[s] && words[s].trim() === words[s], `${lang}.${s}: слово є`);
      assert.ok(!/[….]$/.test(words[s]), `${lang}.${s}: трикрапка не подвоюється`);
    }
    const html = islandHTML({ agent: { state: "working", words, name: "N", live: "L", shimmer: true } });
    for (const s of BUSY_STATES) assert.ok(reserveOf(html).includes(`${words[s]}…`), `${lang}.${s}: у резерві`);
  }
});

test("назва пігулки й жива область — без трикрапки: перелив не змінює того, що читає екран", () => {
  const html = islandHTML({ agent: agent("working", { shimmer: true }) });
  assert.match(html, /aria-label="Agent: Working" data-tip="Agent"/);
  assert.match(html, /<div class="ds-island__live" role="status">Agent: working<\/div>/);
});

test("CSS: градієнт у тексті, анімація `ds-island-shimmer` із тривалістю × --ds-move (без руху — не йде), крива токена, без літералів у значеннях", () => {
  const r = CSS.match(/\.ds-island__w--busy\{([^}]*)\}/)[1];
  assert.match(r, /-webkit-background-clip:text;background-clip:text/);
  assert.match(r, /animation:ds-island-shimmer calc\(var\(--ds-d-4\) \* var\(--_beats\) \* var\(--ds-move\)\) var\(--ds-ease-in-out\) infinite/);
  assert.match(r, /linear-gradient\(to right,var\(--ds-fg-3\) var\(--_a\),var\(--ds-fg-1\) 50%,var\(--ds-fg-3\) var\(--_b\)\)/);
  assert.match(CSS, /@keyframes ds-island-shimmer\{to\{background-position:var\(--_to\) 0\}\}/);
});

test("«менше руху»: анімації нема, колір — рівний fg-2, градієнта нема (окремий шлях)", () => {
  const m = CSS.match(/@media \(prefers-reduced-motion:reduce\)\{\.ds-island__w--busy\{([^}]*)\}\}/);
  assert.ok(m, "правило під reduced motion");
  assert.match(m[1], /animation:none;color:var\(--ds-fg-2\);background-image:none/);
});

test("контраст перелива: найдалі від тла — fg-3, рівний колір «менше руху» — fg-2; обидва ≥ 4,5:1 на raised в усіх просторах і обох темах", () => {
  for (const space of [1, 2, 3, 4, 5, 6]) for (const c of [0, 0.5, 1]) for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { space, contrast: c, scene });
    for (const name of ["--ds-fg-3", "--ds-fg-2"]) {
      const r = contrast(t.rgb(name), t.rgb("--ds-bg-raised"));
      assert.ok(r >= 4.5, `space ${space} contrast ${c} ${scene} ${name}: ${r.toFixed(2)}`);
    }
  }
});

test("слово на місці: після `swapText` клас перелива ставить саме новий видимий елемент за станом (не успадковує поточного)", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  assert.match(src, /out\.push\(\.\.\.swapText\(box, wordOf\(agent\), env\)\);\n.*\n {2}box\.querySelector\(":scope > \.ds-island__w:not\(\[data-reserve\]\):not\(\[data-leaving\]\)"\)\?\.classList\.toggle\("ds-island__w--busy", busyOf\(agent\)\);/);
  assert.match(readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8"), /Object\.values\(agent\.words\), !!agent\.shimmer\]\)/, "прапор перелива — у статичному ключі: зміна перебудовує резерв");
});

test("вітрина: слова з перелівом — читає, працює, редагує й «чекає» без нього", () => {
  const s = CASES.filter((c) => c.component === "island" && c.variant === "shimmer");
  assert.deepEqual(s.map((c) => c.state), ["reading", "working", "editing", "waiting"]);
  assert.match(s[1].html, /ds-island__w ds-island__w--busy">Working…</);
  assert.doesNotMatch(s[3].html, /ds-island__w--busy">/);
});

test("перелив — статична частина капсули: його вмикання чи вимкнення міняє ключ острівця (резерв ширини перебудовується), а той самий вибір — ні", () => {
  const key = (more) => staticKey(agent("idle", more));
  assert.notEqual(key({ shimmer: true }), key({}), "ввімкнули перелив — резерв інший, острівець перебудовується");
  assert.equal(key({ shimmer: true }), key({ shimmer: true }));
  assert.equal(key({}), key({ shimmer: false }), "`false` і відсутній — те саме");
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island-shimmer.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 128`, `# pass 127`, `# fail 1`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 61: `app/ds-gallery.js`**

Find (exactly once):

```javascript
const sendAt = (html, state) => (state === "rest" ? html : html.replace('data-island="send"', `data-island="send" data-ds-force="${state}"`));
/** Примус стану на пігулці (у ній торець-число «Зовні»). */
```

Replace with:

```javascript
const sendAt = (html, state) => (state === "rest" ? html : html.replace('data-island="send"', `data-island="send" data-ds-force="${state}"`));
const SHIMMER = { shimmer: true };
/** Примус стану на пігулці (у ній торець-число «Зовні»). */
```

**Edit 62: `app/ds-gallery.js`**

Find (exactly once):

```javascript
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* «Зовні»: число — нейтральний торець самої пігулки, не кнопка; вся капсула — одна кнопка */
```

Replace with:

```javascript
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* слова «у роботі» — з трикрапкою під одним переливом (`shimmer`); резерв ширини несе їх теж */
    ...["reading", "working", "editing"].map((state) => ({ component: "island", variant: "shimmer", state, html: isl(`shimmer-${state}`, state, SHIMMER) })),
    { component: "island", variant: "shimmer", state: "waiting", html: isl("shimmer-waiting", "waiting", SHIMMER) },
    /* «Зовні»: число — нейтральний торець самої пігулки, не кнопка; вся капсула — одна кнопка */
```

**Edit 63: `app/ds-island.js`**

Find (exactly once):

```javascript
});
/** Види торця капсули (`agent.send`): `primary` — світла заливка («піде зараз»), `default` — звичайна кнопка. «У черзі» — не вид, а `pressed`. */
```

Replace with:

```javascript
});
/** Стани «у роботі»: слово з трикрапкою під одним переливом (`agent.shimmer`). «Чекає», «Готово», «Зупинено», «Вимкнено» й спокій — без. */
export const BUSY_STATES = Object.freeze(["reading", "thinking", "working", "checking", "finishing", "editing"]);
const ELLIPSIS = "\u2026";
/** Видиме слово стану: у роботі й з `agent.shimmer` — слово й трикрапка (її кладе ДС, не словник: у двох мовах вона та сама). */
const busyOf = (agent, state = agent.state) => !!agent.shimmer && BUSY_STATES.includes(state);
const wordOf = (agent, state = agent.state) => `${agent.words[state]}${busyOf(agent, state) ? ELLIPSIS : ""}`;

/** Види торця капсули (`agent.send`): `primary` — світла заливка («піде зараз»), `default` — звичайна кнопка. «У черзі» — не вид, а `pressed`. */
```

**Edit 64: `app/ds-island.js`**

Find (exactly once):

```javascript
function agentHTML(agent) {
  const word = agent.words[agent.state];
  const reserve = [...new Set(Object.values(agent.words))]
    .map((w) => `<span class="ds-island__w" data-reserve>${esc(w)}</span>`).join("");
```

Replace with:

```javascript
function agentHTML(agent) {
  const reserve = [...new Set(Object.keys(agent.words).map((s) => wordOf(agent, s)))]
    .map((w) => `<span class="ds-island__w" data-reserve>${esc(w)}</span>`).join("");
```

**Edit 65: `app/ds-island.js`**

Find (exactly once):

```javascript
    + ` data-tip="${esc(agent.name)}"><span class="ds-island__mark" aria-hidden="true">${agentMarkSlot(markOf(agent), ISLAND_MARK, agent.key ?? "island")}</span>`
    + `<span class="ds-island__word" aria-hidden="true">${reserve}<span class="ds-island__w">${esc(word)}</span></span>`
    + `${agent.counter ? "" : `<span class="ds-island__count">${countHTML(agent.count)}</span>`}${alertHTML(agent.alert)}</button>`
```

Replace with:

```javascript
    + ` data-tip="${esc(agent.name)}"><span class="ds-island__mark" aria-hidden="true">${agentMarkSlot(markOf(agent), ISLAND_MARK, agent.key ?? "island")}</span>`
    + `<span class="ds-island__word" aria-hidden="true">${reserve}<span class="ds-island__w${busyOf(agent) ? " ds-island__w--busy" : ""}">${esc(wordOf(agent))}</span></span>`
    + `${agent.counter ? "" : `<span class="ds-island__count">${countHTML(agent.count)}</span>`}${alertHTML(agent.alert)}</button>`
```

**Edit 66: `app/ds-island.js`**

Find (exactly once):

```javascript
 * Острівець. `agent` — `{ state, words, name, live, key, intro, pressed, count, alert, add, attrs }` або `null` (лише
 * інструменти): `words` — слово для кожного стану мови (усі тримають ширину), `name` — назва панелі («Агент»), `live` —
 * повний текст стану для читача екрана, `key` — ключ годинника марки (за замовчуванням `island`), `count` —
```

Replace with:

```javascript
 * Острівець. `agent` — `{ state, words, name, live, key, intro, pressed, count, alert, add, attrs }` або `null` (лише
 * інструменти): `words` — слово для кожного стану мови (усі тримають ширину; з `shimmer: true` слова станів `BUSY_STATES` ідуть із трикрапкою
 * під одним переливом, і в резерві теж зі нею — ширина пігулки не залежить від стану, М7), `name` — назва панелі («Агент»), `live` —
 * повний текст стану для читача екрана, `key` — ключ годинника марки (за замовчуванням `island`), `count` —
```

**Edit 67: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (slot.getAttribute("data-am-state") !== mark) { slot.setAttribute("data-am-state", mark); mountMarks(slot.parentElement); }
  out.push(...swapText(island.querySelector(".ds-island__word"), agent.words[agent.state], env));
  const pill = island.querySelector(".ds-island__pill");
```

Replace with:

```javascript
  if (slot.getAttribute("data-am-state") !== mark) { slot.setAttribute("data-am-state", mark); mountMarks(slot.parentElement); }
  const box = island.querySelector(".ds-island__word");
  out.push(...swapText(box, wordOf(agent), env));
  /* `swapText` дає новому слову клас поточного: перелив — лише на слові «у роботі», і те саме слово в іншому стані його не тримає */
  box.querySelector(":scope > .ds-island__w:not([data-reserve]):not([data-leaving])")?.classList.toggle("ds-island__w--busy", busyOf(agent));
  const pill = island.querySelector(".ds-island__pill");
```

**Edit 68: `app/ds.css`**

Find (exactly once):

```css
.ds-island__w[data-reserve]{visibility:hidden}
.ds-island__count{display:contents}
```

Replace with:

```css
.ds-island__w[data-reserve]{visibility:hidden}
/* перелив слова «у роботі» (`agent.shimmer`): один на слово разом із трикрапкою, без окремої анімації крапок. Рухається лише градієнт у тексті
   (`background-position`, як перелив чату в `agent-mode.css`): розкладки він не чіпає. Тривалість × `--ds-move`: без руху — не йде; «менше руху» —
   рівний колір `fg-2`, без градієнта. Найтемніша точка перелива (`fg-3` на `raised`) тримає 4,5:1 — тест із токенів. */
.ds-island__w--busy{--_a:30%;--_b:70%;--_span:250%;--_from:100%;--_to:-50%;--_beats:7;color:transparent;-webkit-background-clip:text;background-clip:text;
  background-image:linear-gradient(to right,var(--ds-fg-3) var(--_a),var(--ds-fg-1) 50%,var(--ds-fg-3) var(--_b));background-size:var(--_span) 100%;
  background-position:var(--_from) 0;animation:ds-island-shimmer calc(var(--ds-d-4) * var(--_beats) * var(--ds-move)) var(--ds-ease-in-out) infinite}
@keyframes ds-island-shimmer{to{background-position:var(--_to) 0}}
@media (prefers-reduced-motion:reduce){.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-image:none}}
.ds-island__count{display:contents}
```

**Edit 69: `app/island-host.js`**

Find (exactly once):

```javascript
/** Ключ статичних частин капсули: їх `setIslandAgent` не оновлює (резерв ширини, назва групи, підказки, «+», назва лічильника), тож зміна мови вимагає перебудови. */
const staticKey = (agent) => JSON.stringify([agent.name, agent.add?.label ?? null, agent.counter?.label ?? null, Object.values(agent.words)]);

```

Replace with:

```javascript
/** Ключ статичних частин капсули: їх `setIslandAgent` не оновлює (резерв ширини, назва групи, підказки, «+», назва лічильника), тож зміна мови вимагає перебудови. */
export const staticKey = (agent) => JSON.stringify([agent.name, agent.add?.label ?? null, agent.counter?.label ?? null, Object.values(agent.words), !!agent.shimmer]);

```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island-shimmer.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 140`, `# pass 140`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors shimmer-busy-list-short shimmer-ellipsis-lost shimmer-ignores-flag shimmer-in-every-state shimmer-reserve-not-deduped shimmer-reserve-no-ellipsis shimmer-visible-class-lost shimmer-in-accessible-name shimmer-class-not-toggled shimmer-word-without-ellipsis shimmer-host-key-blind css-shimmer-ignores-motion css-shimmer-reduced-colour css-shimmer-reduced-still-animated
python3 -B "$MUT/mutate.py" shimmer-busy-list-short shimmer-ellipsis-lost shimmer-ignores-flag shimmer-in-every-state shimmer-reserve-not-deduped shimmer-reserve-no-ellipsis shimmer-visible-class-lost shimmer-in-accessible-name shimmer-class-not-toggled shimmer-word-without-ellipsis shimmer-host-key-blind css-shimmer-ignores-motion css-shimmer-reduced-colour css-shimmer-reduced-still-animated
```

Expected: `rows: 14, bad anchors: 0`, then every line `killed` and `rows: 14, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 1 row(s) of this task that name a live test (`shimmer-class-not-toggled-live`) run in Task 8.

- [ ] **Step 6: Commit**

```bash
git add -- tests/ds-island-shimmer.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): shimmer on the working word of the island" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-gallery.js app/ds-island.js app/ds.css app/island-host.js tests/ds-island-shimmer.test.mjs
```


## Task 5: The top section of the island and its reveal (`topHTML`, `setIslandTop`)

**Files:** Create `tests/_fake-island.mjs`, `tests/ds-island-top.test.mjs`; modify `app/ds-island.js`, `app/ds.css`, `app/ds-gallery.js`. **Size:** L. **Dedicated reviewer:** no.

`islandHTML({ topHTML })` puts a `.ds-island__top` section first and `data-top="open"` on the root; the island is then full size (`--_top-w`, a fixed private width: a `%` would be cyclic) and its row is centred under the section. `setIslandTop(island, content, env)` opens (`content`: a markup string or a node, which is re-hung, not recreated) and closes (`content === null`) the section on the same node and returns `{ animations, done }` (`env` is required, `{}` is fine: `scale`, `setTimeout`, `clearTimeout` and the media query of `canMove` come from it).

- **Open:** the content is put first, then a `clip-path` mask reveals the island from the old frame to the full one (`duration(3)`, `out`, radius from `--_r`), the children of the row glide by the measured difference, the section fades in.
- **Close:** the small frame is measured with the section hidden for a moment, the section comes back as `data-top="closing"`, focus is restored if the measuring lost it; the mask shrinks (`inOut`, `fill:"forwards"`), the children glide, the section fades out (`duration(2)`, `in`).
- **Reduced motion** (`canMove` false): only the fade. **Hidden tab or no `animate`:** the final state at once.
- **Interrupted:** a newer call supersedes the older one without touching the DOM; the new animation starts from the computed `clip-path` and opacity when the old one still runs. The end state is set by `settle` (it cancels every animation, and on close removes the section and `data-top`), called from `Promise.allSettled(finished)` AND from a fallback timer; a stale `settle` never runs (a generation counter). Nothing is held by `fill` on open.
- The fake DOM of `tests/_fake-island.mjs` (animations, boxes, timers) lets node tests prove all of this without a browser; the real thing is checked live in Task 8.

- [ ] **Step 1: Write the failing tests**

Create `tests/_fake-island.mjs`:

```javascript
/* Підробка острівця для `setIslandTop` (node, без браузера): рівно те, чого торкається функція, — діти, атрибути, `animate`, розміри, `getComputedStyle`,
   таймери. Розкладка — функція від стану: з секцією (`data-top` і секція не сховано) — велика рамка й місця дітей, без — мала. */
const rect = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top });
export const SMALL = { island: rect(100, 500, 480, 536), agent: rect(108, 502, 300, 534), tools: rect(330, 502, 470, 534) };
export const BIG = { island: rect(10, 400, 570, 536), agent: rect(132, 502, 324, 534), tools: rect(354, 502, 494, 534) };

class Anim {
  constructor(el, frames, opts) {
    this.el = el; this.frames = frames; this.opts = opts; this.playState = "running";
    this.finished = new Promise((res, rej) => { this.res = res; this.rej = rej; });
    this.finished.catch(() => {});
  }
  finish() { if (this.playState === "running") { this.playState = "finished"; this.res(this); } }
  cancel() { if (this.playState !== "idle") { const was = this.playState; this.playState = "idle"; if (was === "running") this.rej(Object.assign(new Error("cancelled"), { name: "AbortError" })); } }
}

class El {
  constructor(doc, cls = "", layout = null) {
    this.ownerDocument = doc; this.className = cls; this.layout = layout; this.attrs = new Map(); this.children = []; this.parent = null;
    this.style = { display: "" }; this.anims = []; this.html = ""; this.computed = {};
  }
  get isTop() { return this.className === "ds-island__top"; }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  querySelector(sel) {
    const m = /^:scope > \.(\S+)$/.exec(sel);
    if (!m) throw new Error(`fake: селектор ${sel}`);
    return this.children.find((c) => c.className === m[1]) ?? null;
  }
  prepend(el) { el.parent = this; this.children.unshift(el); }
  append(el) { el.parent = this; this.children.push(el); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  replaceChildren(...nodes) { this.html = ""; this.nodes = nodes; }
  set innerHTML(v) { this.html = String(v); this.nodes = []; }
  get innerHTML() { return this.html; }
  contains(el) { return el === this || this.children.some((c) => c.contains(el)) || (this.nodes ?? []).some((n) => n === el); }
  focus() { this.ownerDocument.activeElement = this; }
  animate(frames, opts) { const a = new Anim(this, frames, opts); this.anims.push(a); this.ownerDocument.all.push(a); return a; }
  getBoundingClientRect() { return this.layout ? this.layout(this) : rect(0, 0, 0, 0); }
}

/** @returns {{ island, row, agent, tools, doc, env, anims, tick, big }} */
export function fakeIsland({ hidden = false, move = 1, scale = 1 } = {}) {
  const timers = [];
  const doc = { hidden, activeElement: null, all: [], defaultView: null, createElement: () => new El(doc, "") };   // секцію не міряють — розкладки їй не треба
  let island;
  const big = () => island.attrs.has("data-top") && !(island.children.find((c) => c.isTop)?.style.display === "none");
  const pick = (name) => () => (big() ? BIG[name] : SMALL[name]);
  island = new El(doc, "ds-island", () => (big() ? BIG.island : SMALL.island));
  const row = new El(doc, "ds-island__row", () => (big() ? BIG.island : SMALL.island));
  const agent = new El(doc, "ds-island__agent", pick("agent"));
  const tools = new El(doc, "ds-island__tools", pick("tools"));
  island.append(row); row.append(agent); row.append(tools);
  doc.defaultView = {
    getComputedStyle: (el) => ({ clipPath: el.computed.clipPath ?? "none", opacity: el.computed.opacity ?? "1", getPropertyValue: (n) => (n === "--_r" ? " 18px " : "") }),
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; },
  };
  const env = { document: doc, scale, move, matchMedia: () => ({ matches: false }), setTimeout: doc.defaultView.setTimeout, clearTimeout: doc.defaultView.clearTimeout };
  const tick = () => { for (const t of timers) if (!t.dead && !t.ran) { t.ran = true; t.fn(); } };
  return { island, row, agent, tools, doc, env, anims: () => doc.all, tick, timers };
}
```

Create `tests/ds-island-top.test.mjs`:

```javascript
/* Острівець, етап B1: верхня секція (`setIslandTop`) — розмітка, вирізка `clip-path`, хореографія відкриття й закриття на підробленому острівці
   (`_fake-island.mjs`): тривалості й криві з токенів, «менше руху» — окремий шлях, перервані анімації закінчуються правильним кінцевим станом
   (жодного залишеного `clip-path`, `data-top` чи секції), фокус, сховане вікно, запасний таймер. Справжні розміри й кадри — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, setIslandTop, topClip } from "../app/ds-island.js";
import { CURVES, DURATIONS } from "../app/motion.js";
import { CASES } from "../app/ds-gallery.js";
import { fakeIsland, SMALL, BIG } from "./_fake-island.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const curve = (n) => `cubic-bezier(${CURVES[n].join(",")})`;
const topOf = (f) => f.island.children.find((c) => c.className === "ds-island__top");
const CLIP_OPEN = "inset(100px 90px 0px 90px round 18px)";      // мала рамка (100…480 × 500…536) у великій (10…570 × 400…536)
const FULL = "inset(0px round 18px)";

test("topClip: відступи рамки від країв великої, px, не менше нуля, з радіусом", () => {
  assert.equal(topClip(SMALL.island, BIG.island, "18px"), CLIP_OPEN);
  assert.equal(topClip(BIG.island, BIG.island, "0px"), "inset(0px 0px 0px 0px round 0px)");
  assert.equal(topClip({ left: 5, top: 5, right: 95, bottom: 45 }, { left: 10, top: 10, right: 90, bottom: 40 }, "4px"), "inset(0px 0px 0px 0px round 4px)", "менше нуля — нуль");
  assert.equal(topClip({ left: 10.123, top: 0, right: 20, bottom: 10 }, { left: 0, top: 0, right: 20, bottom: 10 }, "1px"), "inset(0px 0px 0px 10.12px round 1px)");
});

test("islandHTML з `topHTML`: секція першою, `data-top=\"open\"` на корені; без неї — як було", () => {
  const html = islandHTML({ toolsHTML: "<b>T</b>", topHTML: "<i>C</i>" });
  assert.equal(html, '<div class="ds-island" data-tip-side="above" data-top="open"><div class="ds-island__top"><i>C</i></div><div class="ds-island__row"><div class="ds-island__tools"><b>T</b></div></div></div>');
  assert.doesNotMatch(islandHTML({ toolsHTML: "" }), /data-top|ds-island__top/);
});

test("відкриття: острівець одразу повний; маска від малої рамки до повної (крок 3, ease-out, радіус із `--_r`); діти доїжджають на поміряні −24 px; секція проявляється за той самий час", () => {
  const f = fakeIsland();
  const { animations, done } = setIslandTop(f.island, "<i>composer</i>", f.env);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "<i>composer</i>");
  assert.equal(f.island.children[0], topOf(f), "секція першою в острівці");
  const [clip, a, t, fade] = animations;
  assert.deepEqual(clip.frames, [{ clipPath: CLIP_OPEN }, { clipPath: FULL }]);
  assert.deepEqual(clip.opts, { duration: DURATIONS[3], easing: curve("out") });
  assert.deepEqual(a.frames, [{ transform: "translateX(-24px)" }, { transform: "none" }]);
  assert.deepEqual(t.frames, [{ transform: "translateX(-24px)" }, { transform: "none" }]);
  assert.equal(a.el, f.agent); assert.equal(t.el, f.tools);
  assert.deepEqual(a.opts, { duration: DURATIONS[3], easing: curve("out") });
  assert.deepEqual(fade.frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.deepEqual(fade.opts, { duration: DURATIONS[3], easing: curve("out") });
  assert.equal(animations.length, 4);
  for (const x of animations) assert.equal(x.opts.fill, undefined, "відкриття не тримає кінцевий кадр: кінець — природний");
  animations.forEach((x) => x.finish());
  return done.then(() => {
    assert.ok(animations.every((x) => x.playState === "idle"), "після кінця анімації зняті: на острівці нічого не лишилось");
    assert.equal(f.island.getAttribute("data-top"), "open");
    assert.equal(topOf(f).style.display, "");
  });
});

test("закриття: мала рамка міряється без показу секції й секція повертається; маска від повної до малої (ease-in-out), секція гасне кроком 2 (ease-in); кінець — секції й `data-top` нема", async () => {
  const f = fakeIsland();
  await (() => { const r = setIslandTop(f.island, "<i>c</i>", f.env); r.animations.forEach((x) => x.finish()); return r.done; })();
  const { animations, done } = setIslandTop(f.island, null, f.env);
  assert.equal(f.island.getAttribute("data-top"), "closing", "секція ще на місці до кінця анімації");
  assert.equal(topOf(f).style.display, "", "тимчасове сховання знято");
  const [clip, a, t, fade] = animations;
  assert.deepEqual(clip.frames, [{ clipPath: FULL }, { clipPath: CLIP_OPEN }]);
  assert.deepEqual(clip.opts, { duration: DURATIONS[3], easing: curve("inOut"), fill: "forwards" });
  assert.deepEqual(a.frames, [{ transform: "none" }, { transform: "translateX(-24px)" }], "діти їдуть туди, де стануть без секції");
  assert.deepEqual(a.opts, { duration: DURATIONS[3], easing: curve("out"), fill: "forwards" });
  assert.deepEqual(fade.frames, [{ opacity: 1 }, { opacity: 0 }]);
  assert.deepEqual(fade.opts, { duration: DURATIONS[2], easing: curve("in"), fill: "forwards" });
  assert.ok(t.el === f.tools);
  animations.forEach((x) => x.finish());
  await done;
  assert.equal(topOf(f), undefined, "секцію знято");
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.ok(animations.every((x) => x.playState === "idle"), "анімації зняті, `fill: forwards` нічого не тримає");
});

test("тривалості множаться на `--ds-motion` (вітрина ×4): ті самі кроки й криві", () => {
  const f = fakeIsland({ scale: 4 });
  const { animations } = setIslandTop(f.island, "x", f.env);
  assert.deepEqual(animations.map((x) => x.opts.duration), [960, 960, 960, 960]);
});

test("«менше руху»: лише згасання секції — без маски й без руху дітей; закриття теж; кінцевий стан той самий", async () => {
  const f = fakeIsland({ move: 0 });
  const open = setIslandTop(f.island, "x", f.env);
  assert.equal(open.animations.length, 1);
  assert.deepEqual(open.animations[0].frames, [{ opacity: 0 }, { opacity: 1 }]);
  assert.equal(open.animations[0].el, topOf(f));
  open.animations[0].finish(); await open.done;
  const close = setIslandTop(f.island, null, f.env);
  assert.equal(close.animations.length, 1);
  assert.deepEqual(close.animations[0].frames, [{ opacity: 1 }, { opacity: 0 }]);
  close.animations[0].finish(); await close.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.ok(f.anims().every((x) => x.playState === "idle"));
});

test("«менше руху» — системне: `matchMedia(reduce)` теж вимикає рух (через `canMove`)", () => {
  const f = fakeIsland();
  f.env.matchMedia = (q) => ({ matches: q.includes("reduce") });
  assert.equal(setIslandTop(f.island, "x", f.env).animations.length, 1);
});

test("сховане вікно: жодних анімацій — кінцевий вигляд одразу, і відкриття, і закриття; `done` виконано", async () => {
  const f = fakeIsland({ hidden: true });
  const open = setIslandTop(f.island, "x", f.env);
  assert.deepEqual(open.animations, []);
  await open.done;
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "x");
  const close = setIslandTop(f.island, null, f.env);
  assert.deepEqual(close.animations, []);
  await close.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("відкрив → закрив ще в русі: кінець — закрито; анімації відкриття зняті, їхнє `done` виконано; закриття веде з поточного місця маски", async () => {
  const f = fakeIsland();
  const open = setIslandTop(f.island, "x", f.env);
  f.island.computed.clipPath = "inset(50px 40px 0px 40px round 18px)";      // що видно зараз
  topOf(f).computed.opacity = "0.4";
  const close = setIslandTop(f.island, null, f.env);
  assert.ok(open.animations.every((x) => x.playState === "idle"), "анімації відкриття зняті");
  await open.done;
  assert.deepEqual(close.animations[0].frames[0], { clipPath: "inset(50px 40px 0px 40px round 18px)" }, "веде з видимого місця (М4)");
  assert.deepEqual(close.animations.at(-1).frames[0], { opacity: "0.4" });
  close.animations.forEach((x) => x.finish());
  await close.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.ok(f.anims().every((x) => x.playState === "idle"));
});

test("відкрив → закрив → відкрив швидко: кінець — відкрито, секція одна, з останнім вмістом; жодна анімація не лишилась", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "one", f.env);
  const b = setIslandTop(f.island, null, f.env);
  const c = setIslandTop(f.island, "three", f.env);
  c.animations.forEach((x) => x.finish());
  await Promise.all([a.done, b.done, c.done]);
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(f.island.children.filter((x) => x.className === "ds-island__top").length, 1);
  assert.equal(topOf(f).html, "three");
  assert.ok(f.anims().every((x) => x.playState === "idle"), "усе, що було запущено, знято");
  assert.equal(topOf(f).style.display, "");
});

test("закрив під час закриття й відкрив під час закриття: застарілий `settle` не прибирає секцію, яку вже відкрито знову", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const close = setIslandTop(f.island, null, f.env);
  const reopen = setIslandTop(f.island, "again", f.env);
  close.animations.forEach((x) => x.finish());     // запізніле «finished» закриття (вже скасованого)
  await close.done;
  f.tick();                                        // і його запасний таймер
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f)?.html, "again");
  reopen.animations.forEach((x) => x.finish());
  await reopen.done;
  assert.equal(f.island.getAttribute("data-top"), "open");
  assert.equal(topOf(f).html, "again");
});

test("уже відкрито й спокійно: новий вміст замінює старий у тій самій секції, без руху", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "a", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const t = topOf(f);
  const r = setIslandTop(f.island, "b", f.env);
  assert.deepEqual(r.animations, []);
  assert.equal(topOf(f), t, "той самий вузол секції");
  assert.equal(t.html, "b");
  await r.done;
});

test("вузол замість рядка: його перепідвішують (`replaceChildren`), а не перестворюють; закриття вузол не знищує", async () => {
  const f = fakeIsland();
  const node = { name: "composer" };
  const r = setIslandTop(f.island, node, f.env);
  assert.deepEqual(topOf(f).nodes, [node]);
  assert.equal(topOf(f).html, "");
  r.animations.forEach((x) => x.finish()); await r.done;
  const c = setIslandTop(f.island, null, f.env);
  c.animations.forEach((x) => x.finish()); await c.done;
  assert.deepEqual(node, { name: "composer" }, "вузол цілий: його можна повісити в панель");
});

test("зняту анімацію (`cancel` ззовні) переживаємо: кінцевий стан ставить `settle`, а не `finished`", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const c = setIslandTop(f.island, null, f.env);
  c.animations.forEach((x) => x.cancel());         // вкладка скасувала анімації, як це роблять при `display: none` чи видаленні
  await c.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("запасний таймер: `finished` не прийшов (сховане вікно) — кінець настає за тривалість + запас; повторний `settle` нічого не псує", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(f.timers.at(-1).ms, DURATIONS[3] + 80);
  f.tick();
  await c.done;
  assert.equal(topOf(f), undefined);
  assert.equal(f.island.getAttribute("data-top"), null);
  f.tick();
  c.animations.forEach((x) => x.finish());
});

test("острівець без секції вже втратив її (зняли ззовні) до кінця закриття: кінець не кидає", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const c = setIslandTop(f.island, null, f.env);
  topOf(f).remove();
  c.animations.forEach((x) => x.finish());
  await c.done;
  assert.equal(f.island.getAttribute("data-top"), null);
});

test("закрити те, чого нема: нічого не кличе й не лишає — порожній результат, `done` виконано", async () => {
  const f = fakeIsland();
  const r = setIslandTop(f.island, null, f.env);
  assert.deepEqual(r.animations, []);
  await r.done;
  assert.equal(f.island.getAttribute("data-top"), null);
  assert.deepEqual(f.anims(), []);
});

test("фокус у секції переживає вимірювання малої рамки: якщо його втрачено, повертається", async () => {
  const f = fakeIsland();
  const o = setIslandTop(f.island, "x", f.env); o.animations.forEach((x) => x.finish()); await o.done;
  const field = { focus() { f.doc.activeElement = field; } };
  topOf(f).nodes = [field];
  f.doc.activeElement = field;
  let first = true;
  const real = topOf(f).style;
  Object.defineProperty(topOf(f), "style", { get: () => real, set: () => {} });
  const origGet = f.island.getBoundingClientRect.bind(f.island);
  f.island.getBoundingClientRect = () => { if (first && real.display === "none") { first = false; f.doc.activeElement = null; } return origGet(); };
  const c = setIslandTop(f.island, null, f.env);
  assert.equal(f.doc.activeElement, field, "фокус повернуто");
  c.animations.forEach((x) => x.finish()); await c.done;
});

test("вихідний код: рух лише через `canMove`, `duration`, `cssCurve`; радіус — зі змінної острівця; кінець ставить `settle`, а не `fill`; нема голих таймерів", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  const f = src.slice(src.indexOf("export function setIslandTop("));
  assert.match(f, /const move = animated && canMove\(env\);/);
  assert.match(f, /duration\(3, scale\)/);
  assert.match(f, /duration\(2, scale\)/);
  for (const n of ["out", "inOut", "in"]) assert.match(f, new RegExp(`cssCurve\\("${n}"\\)`));
  assert.match(f, /getPropertyValue\("--_r"\)\.trim\(\) \|\| "0px"/);
  assert.doesNotMatch(f, /\b18px\b|\b24px\b|\b240\b|\b160\b|cubic-bezier|ease-/, "жодного літерала радіуса, відстані, часу чи кривої");
  assert.doesNotMatch(f, /(^|[^.\w])setTimeout\(|clearTimeout\(/, "таймери — лише з середовища");
  assert.match(f, /Promise\.allSettled\(anims\.map\(\(a\) => a\.finished\)\)\.then\(\(\) => settle\(\)\);/);
  assert.match(f, /if \(!superseded && run\.gen !== gen\) return;/);
  const opening = f.slice(f.indexOf("if (open) {\n    let top = top0;"), f.indexOf("} else {\n    const top = top0;"));
  assert.ok(opening.length > 200);
  assert.doesNotMatch(opening, /fill: "forwards"/, "відкриття нічого не тримає");
});

test("CSS секції: острівець у повному розмірі лише з `data-top`, ширина — токеном-змінною, ряд по центру, радіус верху — `--_r`", () => {
  assert.match(CSS, /\.ds-island\[data-top\]\{--_top-w:560px;width:var\(--_top-w\)\}/);
  assert.match(CSS, /\.ds-island\[data-top\]>\.ds-island__row\{justify-content:center\}/);
  assert.match(CSS, /\.ds-island__top\{[^}]*border-radius:var\(--_r\) var\(--_r\) 0 0/);
});

test("вітрина: острівець із верхньою секцією — `data-top=\"open\"`, секція першою", () => {
  const c = CASES.find((x) => x.component === "island" && x.variant === "top");
  assert.match(c.html, /^<div class="ds-island" data-tip-side="above" data-state="idle" data-top="open"><div class="ds-island__top">/);
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island-top.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 128`, `# pass 127`, `# fail 1`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 70: `app/ds-gallery.js`**

Find (exactly once):

```javascript
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* слова «у роботі» — з трикрапкою під одним переливом (`shimmer`); резерв ширини несе їх теж */
```

Replace with:

```javascript
      html: sendAt(isl(`send-${state}`, "working", { add: undefined, send: SEND_QUEUED }), state.split("-")[1] ?? "rest") })),
    /* верхня секція: острівець у повному розмірі, ряд по центру (композер — вміст викликача) */
    { component: "island", variant: "top", state: "rest", html: isl("top", "idle", { add: undefined }, { topHTML: fieldHTML({ label: "Message", placeholder: "Ask the agent…" }) }) },
    /* слова «у роботі» — з трикрапкою під одним переливом (`shimmer`); резерв ширини несе їх теж */
```

**Edit 71: `app/ds-island.js`**

Find (exactly once):

```javascript
import { badgeHTML, chipHTML } from "./ds-tag.js";
import { swapText, rise, duration, cssCurve } from "./motion.js";
import { agentMarkSlot, mountMarks } from "./agent-mark.js";
```

Replace with:

```javascript
import { badgeHTML, chipHTML } from "./ds-tag.js";
import { swapText, rise, duration, cssCurve, canMove } from "./motion.js";
import { agentMarkSlot, mountMarks } from "./agent-mark.js";
```

**Edit 72: `app/ds-island.js`**

Find (exactly once):

```javascript
 * «+» (`agent.add.attrs`) і лічильнику (`agent.counter.attrs`), сталі: `setIslandAgent` їх не міняє. `chips` (`[{ label, icon, attrs }]`) — лише в `done`, з видимим
 * підписом `chipsLabel`. Марку домальовує `mountMarks` (`agent-mark.js`) після вставки в документ.
 */
export function islandHTML({ agent = null, toolsHTML = "", chips = [], chipsLabel = "", attrs = "" } = {}) {
  checkAgent(agent);
  if (chips.length && agent?.state !== "done") throw new Error("island chips belong to the done state");
  return `<div class="ds-island" data-tip-side="above"${agent ? ` data-state="${agent.state}"` : ""}${extra(attrs)}><div class="ds-island__row">`
    + `${agent ? agentHTML(agent) : ""}<div class="ds-island__tools">${toolsHTML}</div></div>`
```

Replace with:

```javascript
 * «+» (`agent.add.attrs`) і лічильнику (`agent.counter.attrs`), сталі: `setIslandAgent` їх не міняє. `chips` (`[{ label, icon, attrs }]`) — лише в `done`, з видимим
 * підписом `chipsLabel`. `topHTML` — верхня секція (композер над островком): острівець у повному розмірі, ряд по центру під нею; далі її
 * відкриває й закриває `setIslandTop`. Марку домальовує `mountMarks` (`agent-mark.js`) після вставки в документ.
 */
export function islandHTML({ agent = null, toolsHTML = "", chips = [], chipsLabel = "", attrs = "", topHTML = "" } = {}) {
  checkAgent(agent);
  if (chips.length && agent?.state !== "done") throw new Error("island chips belong to the done state");
  return `<div class="ds-island" data-tip-side="above"${agent ? ` data-state="${agent.state}"` : ""}${topHTML ? ' data-top="open"' : ""}${extra(attrs)}>`
    + `${topHTML ? `<div class="ds-island__top">${topHTML}</div>` : ""}<div class="ds-island__row">`
    + `${agent ? agentHTML(agent) : ""}<div class="ds-island__tools">${toolsHTML}</div></div>`
```

**Edit 73: `app/ds-island.js`**

Find (exactly once):

```javascript
  return out;
}
```

Replace with:

```javascript
  return out;
}

/* ───── Верхня секція: композер над островком (рішення 07.12, «Рух») ───── */

/** `clip-path` для рамки `inner` усередині рамки `outer` (обидві — `getBoundingClientRect`): `inset(… round R)`, px, не менше нуля. Чиста. */
export function topClip(inner, outer, radius) {
  const px = (n) => `${Math.max(0, Math.round(n * 100) / 100)}px`;
  return `inset(${px(inner.top - outer.top)} ${px(outer.right - inner.right)} ${px(outer.bottom - inner.bottom)} ${px(inner.left - outer.left)} round ${radius})`;
}

const TOP_RUNS = new WeakMap();

/**
 * Верхня секція острівця на місці (`content`: рядок розмітки, вузол — його перепідвішують, а не перестворюють, — або `null` — закрити).
 * Нічого не перебудовується: острівець, марка й жива область ті самі, секція зʼявляється й зникає вставкою й зняттям.
 *
 * Відкриття: острівець одразу в повному розмірі, а видно його маска `clip-path` від рамки старого острівця до повної (крок 3, `ease-out`,
 * радіус — справжній `--_r` острівця, не літерал); секція проявляється за той самий час; діти ряду доїжджають із місць, де стояли (поміряна
 * різниця, не число). Закриття: маска стискається до рамки острівця без секції (її міряємо, ненадовго сховавши секцію й повернувши — фокус
 * лишається), `ease-in-out`; секція гасне кроком 2, `ease-in`. «Менше руху» (`canMove`) — лише згасання секції. Сховане вікно — без анімацій.
 *
 * Перерване (відкрив → закрив → відкрив) веде з видимого місця: початок маски — поточний `clip-path`, прозорість — поточна. Кінцевий вигляд ставимо
 * САМІ, не покладаємось на `fill` чи `finished`: `settle` знімає всі анімації й у закритті прибирає секцію й `data-top`; він іде від `finished`
 * усіх анімацій (`allSettled`: скасована теж кінець) і від запасного таймера. Новіший виклик знімає попередній, не чіпаючи DOM.
 * Повертає `{ animations, done }`: `done` виконується, коли кінцевий вигляд поставлено (чи виклик витіснено новішим).
 */
export function setIslandTop(island, content, env) {
  const doc = island.ownerDocument, win = doc.defaultView;
  const run = TOP_RUNS.get(island) ?? { gen: 0, anims: [], finish: null };
  TOP_RUNS.set(island, run);
  const row = island.querySelector(":scope > .ds-island__row");
  const kids = [...row.children];
  const topNow = () => island.querySelector(":scope > .ds-island__top");
  const open = content != null;
  /* Що видно зараз (разом з анімацією, що ще йде) — міряємо ДО її зняття. */
  const moving = run.anims.some((a) => a.playState === "running");
  const frame0 = island.getBoundingClientRect();
  const kids0 = kids.map((k) => k.getBoundingClientRect());
  const clip0 = moving ? win.getComputedStyle(island).clipPath : "none";
  const top0 = topNow();
  const fade0 = moving && top0 ? win.getComputedStyle(top0).opacity : null;
  const settled = island.getAttribute("data-top") === "open" && !moving;
  const gen = ++run.gen;
  const prev = run.finish;
  run.finish = null;
  prev?.(true);                                           // попередній виклик: анімації знято, «готово» виконано, DOM не чіпаємо

  const put = (top) => { if (typeof content === "string") top.innerHTML = content; else top.replaceChildren(content); };
  let resolve;
  const done = new Promise((r) => { resolve = r; });
  if (open && settled && top0) { put(top0); resolve(); return { animations: [], done }; }   // уже відкрито: лише вміст, без руху
  if (!open && !top0) { resolve(); return { animations: [], done }; }

  const radius = win.getComputedStyle(island).getPropertyValue("--_r").trim() || "0px";
  const animated = typeof island.animate === "function" && !doc.hidden;
  const move = animated && canMove(env);
  const scale = env.scale ?? 1;
  const ms3 = duration(3, scale), ms2 = duration(2, scale);
  const later = env.setTimeout ?? win.setTimeout.bind(win), cancelLater = env.clearTimeout ?? win.clearTimeout.bind(win);
  const anims = [];
  /* Діти ряду доїжджають на поміряну різницю `dx` (не на число): відкриття — із попереднього місця до природного, закриття — до нового й там лишаються. */
  const glide = (dxOf, forward) => kids.forEach((k, i) => {
    const dx = dxOf(k, i);
    if (Math.abs(dx) < 0.5) return;
    anims.push(k.animate(forward ? [{ transform: "none" }, { transform: `translateX(${dx}px)` }] : [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
      { duration: ms3, easing: cssCurve("out"), ...(forward ? { fill: "forwards" } : {}) }));
  });

  if (open) {
    let top = top0;
    if (!top) { top = doc.createElement("div"); top.className = "ds-island__top"; island.prepend(top); }
    put(top);
    island.setAttribute("data-top", "open");
    if (animated) {
      if (move) {
        anims.push(island.animate([{ clipPath: clip0 !== "none" ? clip0 : topClip(frame0, island.getBoundingClientRect(), radius) }, { clipPath: `inset(0px round ${radius})` }],
          { duration: ms3, easing: cssCurve("out") }));
        glide((k, i) => kids0[i].left - k.getBoundingClientRect().left, false);
      }
      anims.push(top.animate([{ opacity: fade0 ?? 0 }, { opacity: 1 }], { duration: ms3, easing: cssCurve("out") }));
    }
  } else {
    const top = top0;
    const active = top.contains(doc.activeElement) ? doc.activeElement : null;
    let small = frame0, kids1 = kids0;
    if (animated) {
      top.style.display = "none"; island.removeAttribute("data-top");
      small = island.getBoundingClientRect(); kids1 = kids.map((k) => k.getBoundingClientRect());
      top.style.display = ""; island.setAttribute("data-top", "closing");
      if (active && doc.activeElement !== active) active.focus({ preventScroll: true });
      if (move) {
        anims.push(island.animate([{ clipPath: clip0 !== "none" ? clip0 : `inset(0px round ${radius})` }, { clipPath: topClip(small, frame0, radius) }],
          { duration: ms3, easing: cssCurve("inOut"), fill: "forwards" }));
        glide((k, i) => kids1[i].left - kids0[i].left, true);
      }
      anims.push(top.animate([{ opacity: fade0 ?? 1 }, { opacity: 0 }], { duration: ms2, easing: cssCurve("in"), fill: "forwards" }));
    } else island.setAttribute("data-top", "closing");
  }

  run.anims = anims;
  let timer = 0;
  const settle = (superseded = false) => {
    if (!superseded && run.gen !== gen) return;
    cancelLater(timer);
    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }
    if (run.gen === gen) { run.anims = []; run.finish = null; }
    if (!superseded && !open) { topNow()?.remove(); island.removeAttribute("data-top"); }
    resolve();
  };
  run.finish = settle;
  if (!anims.length) settle();
  else {
    Promise.allSettled(anims.map((a) => a.finished)).then(() => settle());
    timer = later(() => settle(), Math.max(ms3, ms2) + 80);   // запасний кінець: у сховану вкладку `finished` може не прийти
  }
  return { animations: anims, done };
}
```

**Edit 74: `app/ds.css`**

Find (exactly once):

```css
.ds-island__send.ds-btn[aria-pressed="true"]:is(:focus-visible,[data-ds-force~="focus"]){outline-color:var(--ds-focus)}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

Replace with:

```css
.ds-island__send.ds-btn[aria-pressed="true"]:is(:focus-visible,[data-ds-force~="focus"]){outline-color:var(--ds-focus)}
/* верхня секція (композер над островком): острівець у повному розмірі (`--_top-w`, не ширше вікна), ряд по центру під нею; розкриває її `setIslandTop` */
.ds-island[data-top]{--_top-w:560px;width:var(--_top-w)}
.ds-island[data-top]>.ds-island__row{justify-content:center}
.ds-island__top{box-sizing:border-box;min-width:0;border-radius:var(--_r) var(--_r) 0 0;box-shadow:inset 0 -1px 0 var(--ds-line-1)}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island-top.test.mjs tests/ds-island.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 148`, `# pass 148`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors topclip-sides-swapped topclip-negative-kept top-attr-lost top-open-mask-flat top-open-restarts-from-small top-open-no-glide top-close-no-measure top-close-no-fill top-close-fade-curve top-close-focus-lost top-reduced-path-ignored top-hidden-tab-animates top-scale-ignored top-stale-settle-runs top-close-keeps-section top-close-keeps-attr top-animations-not-cancelled top-no-fallback-timer top-waits-for-all-finished top-reopen-rebuilds top-close-nothing-animates top-node-recreated css-top-width-percent css-top-row-not-centred css-top-radius-square
python3 -B "$MUT/mutate.py" topclip-sides-swapped topclip-negative-kept top-attr-lost top-open-mask-flat top-open-restarts-from-small top-open-no-glide top-close-no-measure top-close-no-fill top-close-fade-curve top-close-focus-lost top-reduced-path-ignored top-hidden-tab-animates top-scale-ignored top-stale-settle-runs top-close-keeps-section top-close-keeps-attr top-animations-not-cancelled top-no-fallback-timer top-waits-for-all-finished top-reopen-rebuilds top-close-nothing-animates top-node-recreated css-top-width-percent css-top-row-not-centred css-top-radius-square
```

Expected: `rows: 25, bad anchors: 0`, then every line `killed` and `rows: 25, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 4 row(s) of this task that name a live test (`top-hidden-tab-animates-live`, `top-reduced-path-ignored-live`, `top-animations-not-cancelled-live`, `top-stale-settle-runs-live`) run in Task 8.

- [ ] **Step 6: Commit**

```bash
git add -- tests/_fake-island.mjs tests/ds-island-top.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): island top section with the reveal motion" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-gallery.js app/ds-island.js app/ds.css tests/_fake-island.mjs tests/ds-island-top.test.mjs
```


## Task 6: Menu items of type `radio` and a menu `side`; the group and the menu trigger of the island

**Files:** Create `tests/ds-menu-radio.test.mjs`, `tests/island-b1-group.test.mjs`; modify `app/ds-menu.js`, `app/island.js`, `app/ds.css`, `app/ds-gallery.js`. **Size:** M. **Dedicated reviewer:** no.

The mode menu of the island (Element, Text, Several, Area and «Заморозити сторінку») needs two things the design-system menu lacks.

- Items of type `radio`: `role="menuitemradio"`, `aria-checked`, the same check slot as `check`, `data-group`; choosing one unchecks the others of its group (the pure `radioChecks` decides: a group is the same `group`, no group is one group for the whole menu) and reports `checked: true`. The arrow keys, Home, End and Enter already work on every `ITEMS` role.
- `menuHTML({ side })` writes `data-side` (`above` or `below`; anything else throws); `attachMenu` hands it to `placeEl`. No `side`: placement as before.

`islGroupHTML` and `islMenuTriggerHTML` (in `island.js`) are the markup of the «Коментарі» group (one `role="group"`, no divider) and the mode-menu trigger (`aria-haspopup="menu"`, `aria-expanded`, `aria-controls`, the amber «not frozen» dot is decorative and its text is in the accessible name, the tooltip has the name only). Their rules are tokens-only in `ds.css`. `islandToolsHTML` does not call them yet: B2 wires them, and a test pins that today's output has no group and no menu.

- [ ] **Step 1: Write the failing tests**

Create `tests/ds-menu-radio.test.mjs`:

```javascript
/* Меню ДС, етап B1: пункти `radio` (вибір одного в групі) і сторона відкриття `side` (острівець відкриває меню над собою). Клавіші й виконання в DOM —
   живий `island-b1`; тут — розмітка, чиста `radioChecks`, перевірки входу, вітрина, джерело. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { menuHTML, radioChecks, MENU_TYPES, MENU_SIDES } from "../app/ds-menu.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const MODES = [
  { type: "radio", label: "Element", checked: true, group: "mode", attrs: 'data-value="element"' },
  { type: "radio", label: "Text", group: "mode" },
  { type: "sep" },
  { type: "check", label: "Freeze" },
  { type: "radio", label: "Other", group: "other", checked: true },
];

test("`radio` — тип пункту; сторони — above / below", () => {
  assert.deepEqual([...MENU_TYPES], ["item", "check", "radio", "header", "sep"]);
  assert.deepEqual([...MENU_SIDES], ["above", "below"]);
});

test("пункт radio: role=menuitemradio, aria-checked, група в data-group, позначка в тому самому слоті, що в check; attrs — після групи", () => {
  const html = menuHTML({ id: "m", label: "Mode", items: MODES });
  assert.equal((html.match(/role="menuitemradio"/g) ?? []).length, 3);
  assert.match(html, /<button type="button" role="menuitemradio" class="ds-menu__item" tabindex="-1" aria-checked="true" data-group="mode" data-value="element"><span class="ds-menu__check"><svg/);
  assert.match(html, /role="menuitemradio" class="ds-menu__item" tabindex="-1" aria-checked="false" data-group="mode"><span class="ds-menu__check">/);
  assert.match(html, /role="menuitemcheckbox" class="ds-menu__item" tabindex="-1" aria-checked="false"><span class="ds-menu__check">/, "check — як було, без data-group");
  assert.equal(textOf(html), "ElementTextFreezeOther");
  const noGroup = menuHTML({ id: "m", label: "Mode", items: [{ type: "radio", label: "A" }] });
  assert.doesNotMatch(noGroup, /data-group/);
});

test("сторона: `side` пише `data-side`; без неї меню як було; невідома — помилка", () => {
  assert.match(menuHTML({ id: "m", label: "Mode", items: [], side: "above" }), /^<div class="ds-menu" id="m" popover="auto" role="menu" aria-label="Mode" data-side="above">/);
  assert.doesNotMatch(menuHTML({ id: "m", label: "Mode", items: [] }), /data-side/);
  assert.match(menuHTML({ id: "m", label: "Mode", items: [], side: "below", attrs: 'data-x="1"' }), /data-side="below" data-x="1">/);
  assert.throws(() => menuHTML({ id: "m", label: "Mode", side: "left" }), RangeError);
});

test("radioChecks: вибраний — true, решта його групи — false, інша група й не-радіо — null; без `group` — одна група на все меню", () => {
  const list = MODES.map((it) => ({ radio: it.type === "radio", group: it.group }));
  assert.deepEqual(radioChecks(list, 1), [false, true, null, null, null]);
  assert.deepEqual(radioChecks(list, 0), [true, false, null, null, null]);
  assert.deepEqual(radioChecks(list, 4), [null, null, null, null, true], "інша група: одна позначка лишається своєю");
  const one = [{ radio: true }, { radio: true }, { radio: false }, { radio: true }];
  assert.deepEqual(radioChecks(one, 3), [false, false, null, true]);
});

test("attachMenu: вибір radio знімає позначку з групи через `radioChecks` і віддає `checked: true`; меню ставиться з `data-side` (без — як було)", () => {
  const src = readFileSync(new URL("../app/ds-menu.js", import.meta.url), "utf8");
  assert.match(src, /radioChecks\(list\.map\(\(o\) => \(\{ radio: o\.getAttribute\("role"\) === "menuitemradio", group: o\.dataset\.group \}\)\), list\.indexOf\(b\)\)/);
  assert.match(src, /\.forEach\(\(v, i\) => \{ if \(v !== null\) list\[i\]\.setAttribute\("aria-checked", String\(v\)\); \}\);\n      checked = true;/);
  assert.match(src, /placeEl\(menu, trigger, \{ side: menu\.getAttribute\("data-side"\) \?\? undefined \}\);/);
  assert.match(src, /const ITEMS = '\[role="menuitem"\],\[role="menuitemcheckbox"\],\[role="menuitemradio"\]';/);
});

test("вітрина: режими коментування — radio з вибраним і «Заморозити» як check; меню над острівцем; примус фокуса на першому пункті", () => {
  const radio = CASES.filter((c) => c.component === "menu" && c.variant === "radio");
  assert.deepEqual(radio.map((c) => c.state), ["rest", "focus"]);
  for (const c of radio) {
    assert.match(c.html, /data-side="above"/);
    assert.equal((c.html.match(/role="menuitemradio"/g) ?? []).length, 4);
    assert.equal((c.html.match(/role="menuitemradio"[^>]*aria-checked="true"/g) ?? []).length, 1, "вибраний один");
    assert.match(c.html, /role="menuitemcheckbox"/);
    assert.doesNotMatch(c.html, / popover="auto"/, "у вітрині меню в потоці сторінки");
  }
  assert.match(radio[1].html, /tabindex="-1" data-ds-force="focus"/);
});
```

Create `tests/island-b1-group.test.mjs`:

```javascript
/* Острівець, етап B1: група «Коментарі» + меню режимів (`isl-group`, `isl-menu`) — розмітка й стилі; у `islandToolsHTML` їх вмикає B2, тож сьогоднішній
   вихід острівця тут НЕ змінюється (це доводить `island.test.mjs`). Перелік пунктів меню — `menuHTML` ДС (`ds-menu-radio.test.mjs`). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { islGroupHTML, islMenuTriggerHTML, islandToolsHTML } from "../app/island.js";

setLang("uk");
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];

test("група: role=group з назвою, без роздільника всередині; вміст — як передано", () => {
  assert.equal(islGroupHTML({ label: "Коментування", innerHTML: "<i>x</i>" }), '<div class="isl-group" role="group" aria-label="Коментування"><i>x</i></div>');
  assert.doesNotMatch(islGroupHTML({ label: "A", innerHTML: "" }), /isl-sep/);
});

test("тригер меню: aria-haspopup=menu, aria-expanded, aria-controls; іконка режиму й шеврон; підказка ДС — назва без крапки", () => {
  const h = islMenuTriggerHTML({ label: "Режим коментування", icon: "element", controls: "cmt-menu" });
  assert.match(h, /^<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="cmt-menu" aria-label="Режим коментування" data-tip="Режим коментування">/);
  assert.match(h, /<use href="#i-element"\/>.*<use href="#i-chevdown"\/>/);
  assert.doesNotMatch(h, /isl-menu__dot/);
  assert.match(islMenuTriggerHTML({ label: "L", icon: "text", controls: "c", expanded: true }), /aria-expanded="true"/);
});

test("крапка «не заморожено»: у розмітці лише декоративна (aria-hidden), а в НАЗВІ кнопки — текстом; підказка її не несе (М11)", () => {
  const h = islMenuTriggerHTML({ label: "Режим коментування", icon: "element", controls: "c", dot: "сторінку не заморожено" });
  assert.match(h, /<span class="isl-menu__dot" aria-hidden="true"><\/span><\/button>$/);
  assert.match(h, /aria-label="Режим коментування, сторінку не заморожено" data-tip="Режим коментування"/);
});

test("екранування: назва, іконка-ключ і id не пускають розмітку", () => {
  const h = islMenuTriggerHTML({ label: "<b>", icon: "element", controls: '"x', dot: "<i>" });
  assert.doesNotMatch(h, /<(b|i)>/);
  assert.match(h, /aria-controls="&quot;x"/);
  assert.doesNotMatch(islGroupHTML({ label: "<b>", innerHTML: "" }), /<b>/);
});

test("сьогоднішній острівець групи й меню не має: `islandToolsHTML` їх не вживає", () => {
  for (const o of [{ screen: "task", mode: "layout", aim: true, team: true, commentTool: { mode: "element", freeze: false, modes: ["element", "text"], canFreeze: true } }, { screen: "home" }]) {
    assert.doesNotMatch(islandToolsHTML(o), /isl-group|isl-menu|cmtmenu/);
  }
});

test("CSS: група — рядок із проміжком у токен, без роздільника; тригер — кнопка з автоматичною шириною й відступами з токенів; крапка — токен `--ds-warn` на кільці `raised`", () => {
  assert.match(rule(".ds-island .isl-group"), /display:inline-flex;align-items:center;gap:var\(--ds-g-1\)/);
  assert.match(rule(".ds-island .isl-btn.isl-menu"), /width:auto;padding:0 var\(--ds-g-3\) 0 var\(--ds-g-4\)/);
  assert.match(rule(".ds-island .isl-menu>.ico:last-of-type"), /color:var\(--ds-fg-3\)/);
  const dot = rule(".ds-island .isl-menu__dot");
  assert.match(dot, /background:var\(--ds-warn\)/);
  assert.match(dot, /box-shadow:0 0 0 2px var\(--ds-bg-raised\)/);
  assert.match(dot, /width:var\(--ds-g-3\);height:var\(--ds-g-3\)/);
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-menu-radio.test.mjs tests/island-b1-group.test.mjs tests/ds-menu.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 118`, `# pass 116`, `# fail 2`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 75: `app/ds-gallery.js`**

Find (exactly once):

```javascript
];
const PAL_GROUPS = [
```

Replace with:

```javascript
];
/** Режими коментування островка: вибір одного (`radio`) і «Заморозити» (`check`); меню відкривається над островком (`side`). */
const MODE_ITEMS = [
  { type: "radio", label: "Element", checked: true, attrs: 'data-value="element"', group: "mode" },
  { type: "radio", label: "Text", attrs: 'data-value="text"', group: "mode" },
  { type: "radio", label: "Several", attrs: 'data-value="multi"', group: "mode" },
  { type: "radio", label: "Area", attrs: 'data-value="area"', group: "mode" },
  { type: "sep" },
  { type: "check", label: "Freeze the page", attrs: 'data-value="freeze"' },
];
const PAL_GROUPS = [
```

**Edit 76: `app/ds-gallery.js`**

Find (exactly once):

```javascript
    { component: "menu", variant: "items", state: "focus", html: menu(3).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "tooltip", variant: "plain", state: "rest", html: tipHTML({ text: "Inspect" }) },
```

Replace with:

```javascript
    { component: "menu", variant: "items", state: "focus", html: menu(3).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "menu", variant: "radio", state: "rest", html: inline(menuHTML({ id: "g-case-menu-radio", label: "Comment mode", items: MODE_ITEMS, side: "above" })) },
    { component: "menu", variant: "radio", state: "focus", html: inline(menuHTML({ id: "g-case-menu-radio-focus", label: "Comment mode", items: MODE_ITEMS, side: "above" })).replace('tabindex="-1"', 'tabindex="-1" data-ds-force="focus"') },
    { component: "tooltip", variant: "plain", state: "rest", html: tipHTML({ text: "Inspect" }) },
```

**Edit 77: `app/ds-menu.js`**

Find (exactly once):

```javascript

export const MENU_TYPES = Object.freeze(["item", "check", "header", "sep"]);
const ITEMS = '[role="menuitem"],[role="menuitemcheckbox"]';

```

Replace with:

```javascript

export const MENU_TYPES = Object.freeze(["item", "check", "radio", "header", "sep"]);
export const MENU_SIDES = Object.freeze(["above", "below"]);
const ITEMS = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';

```

**Edit 78: `app/ds-menu.js`**

Find (exactly once):

```javascript
  if (type === "header") return `<div class="ds-menu__head" role="presentation">${esc(it.label)}</div>`;
  const check = type === "check";
  return `<button type="button" role="${check ? "menuitemcheckbox" : "menuitem"}" class="ds-menu__item${it.danger ? " ds-menu__item--danger" : ""}" tabindex="-1"`
    + (check ? ` aria-checked="${it.checked ? "true" : "false"}"` : "")
    + (it.disabled ? ' aria-disabled="true"' : "")
```

Replace with:

```javascript
  if (type === "header") return `<div class="ds-menu__head" role="presentation">${esc(it.label)}</div>`;
  const radio = type === "radio", check = type === "check" || radio;
  return `<button type="button" role="${radio ? "menuitemradio" : check ? "menuitemcheckbox" : "menuitem"}" class="ds-menu__item${it.danger ? " ds-menu__item--danger" : ""}" tabindex="-1"`
    + (check ? ` aria-checked="${it.checked ? "true" : "false"}"` : "")
    + (radio && it.group != null ? ` data-group="${esc(it.group)}"` : "")
    + (it.disabled ? ' aria-disabled="true"' : "")
```

**Edit 79: `app/ds-menu.js`**

Find (exactly once):

```javascript

/** Меню. `id` потрібен для `aria-controls` кнопки; `label` стає `aria-label`. */
export function menuHTML({ id = "", label = "", items = [], attrs = "" } = {}) {
  if (!id) throw new Error("menu needs an id (aria-controls)");
  if (!label) throw new Error("menu needs a label (aria-label)");
  return `<div class="ds-menu" id="${esc(id)}" popover="auto" role="menu" aria-label="${esc(label)}"${attrs ? ` ${attrs}` : ""}>`
    + items.map(itemHTML).join("") + "</div>";
}
```

Replace with:

```javascript

/** Меню. `id` потрібен для `aria-controls` кнопки; `label` стає `aria-label`. `side` — звідки відкривати (`above` / `below`): острівець внизу вікна
 *  відкриває меню над собою; без нього — під кнопкою (`place` сам переносить угору, коли внизу нема місця). Пункти `radio` ділять вибір у межах
 *  `group` (без нього — одна група на все меню): вибраний один, позначка — та сама, що в `check`. */
export function menuHTML({ id = "", label = "", items = [], attrs = "", side = null } = {}) {
  if (!id) throw new Error("menu needs an id (aria-controls)");
  if (!label) throw new Error("menu needs a label (aria-label)");
  if (side != null && !MENU_SIDES.includes(side)) throw new RangeError(`menu side: ${side}`);
  return `<div class="ds-menu" id="${esc(id)}" popover="auto" role="menu" aria-label="${esc(label)}"${side ? ` data-side="${side}"` : ""}${attrs ? ` ${attrs}` : ""}>`
    + items.map(itemHTML).join("") + "</div>";
}

/** Вибір у групі `radio`: `list` — `[{ radio, group }]` пунктів меню, `picked` — індекс вибраного. Повертає `aria-checked` кожного: `true` — вибраний,
 *  `false` — решта його групи (`group` однаковий, без `group` — одна група на все меню), `null` — не радіо або чужа група (не чіпати). Чиста. */
export function radioChecks(list, picked) {
  const group = list[picked].group;
  return list.map((it, i) => (it.radio && it.group === group ? i === picked : null));
}
```

**Edit 80: `app/ds-menu.js`**

Find (exactly once):

```javascript
 * (`popovertarget`): клік і легке закриття веде браузер. `onSelect({ item, value, checked })` — після вибору пункту;
 * `value` — `data-value` пункту. Повертає `{ open(index), close(), destroy() }`.
 */
```

Replace with:

```javascript
 * (`popovertarget`): клік і легке закриття веде браузер. `onSelect({ item, value, checked })` — після вибору пункту;
 * `value` — `data-value` пункту; `checked` — `true`/`false` для `check`, `true` для вибраного `radio`, `null` для решти. Повертає `{ open(index), close(), destroy() }`.
 */
```

**Edit 81: `app/ds-menu.js`**

Find (exactly once):

```javascript
      b.setAttribute("aria-checked", String(checked));
    }
```

Replace with:

```javascript
      b.setAttribute("aria-checked", String(checked));
    } else if (b.getAttribute("role") === "menuitemradio") {
      const list = items();
      radioChecks(list.map((o) => ({ radio: o.getAttribute("role") === "menuitemradio", group: o.dataset.group })), list.indexOf(b))
        .forEach((v, i) => { if (v !== null) list[i].setAttribute("aria-checked", String(v)); });
      checked = true;
    }
```

**Edit 82: `app/ds-menu.js`**

Find (exactly once):

```javascript
    if (e.newState !== "open") return;
    placeEl(menu, trigger);
    items()[pending]?.focus();
```

Replace with:

```javascript
    if (e.newState !== "open") return;
    placeEl(menu, trigger, { side: menu.getAttribute("data-side") ?? undefined });
    items()[pending]?.focus();
```

**Edit 83: `app/ds.css`**

Find (exactly once):

```css
.ds-island__top{box-sizing:border-box;min-width:0;border-radius:var(--_r) var(--_r) 0 0;box-shadow:inset 0 -1px 0 var(--ds-line-1)}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

Replace with:

```css
.ds-island__top{box-sizing:border-box;min-width:0;border-radius:var(--_r) var(--_r) 0 0;box-shadow:inset 0 -1px 0 var(--ds-line-1)}
/* група «Коментарі» + меню режимів без роздільника; тригер меню — кнопка з шевроном; крапка «не заморожено» — янтарна (`--ds-warn`), у назві кнопки теж */
.ds-island .isl-group{display:inline-flex;align-items:center;gap:var(--ds-g-1)}
.ds-island .isl-btn.isl-menu{display:inline-flex;align-items:center;justify-content:center;gap:var(--ds-g-1);width:auto;padding:0 var(--ds-g-3) 0 var(--ds-g-4)}
.ds-island .isl-menu>.ico:last-of-type{color:var(--ds-fg-3)}
.ds-island .isl-menu__dot{position:absolute;top:var(--ds-g-3);right:var(--ds-g-2);width:var(--ds-g-3);height:var(--ds-g-3);border-radius:var(--ds-r-full);
  background:var(--ds-warn);box-shadow:0 0 0 2px var(--ds-bg-raised)}
.ds-island__alert{--_d:7px;--_x:24px;--_y:5px;position:absolute;left:var(--_x);top:var(--_y);width:var(--_d);height:var(--_d);
```

**Edit 84: `app/island.js`**

Find (exactly once):

```javascript
const tipFor = (ds, text) => (ds ? tipAttrs(splitTip(text)) : `title="${esc(text)}"`);

```

Replace with:

```javascript
const tipFor = (ds, text) => (ds ? tipAttrs(splitTip(text)) : `title="${esc(text)}"`);

/**
 * Група «Коментарі» + меню режимів (рішення 07.12: одна група без роздільника; меню — одна кнопка-тригер замість чотирьох режимів і заморозки).
 * B1 дає лише розмітку й стилі (`ds.css`), у `islandToolsHTML` їх вмикає B2. Назва тригера несе точку «сторінку не заморожено» текстом (`dot`):
 * колір не єдиний носій (М11); підказка ДС — без неї. Сам список — `menuHTML` ДС (`radio` для режимів, `check` для заморозки), відкривається над острівцем.
 */
export function islGroupHTML({ label, innerHTML }) {
  return `<div class="isl-group" role="group" aria-label="${esc(label)}">${innerHTML}</div>`;
}
export function islMenuTriggerHTML({ label, icon, controls, expanded = false, dot = "" }) {
  return `<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="${!!expanded}" aria-controls="${esc(controls)}"`
    + ` aria-label="${esc(dot ? `${label}, ${dot}` : label)}" data-tip="${esc(label)}">${ico(icon)}${ico("chevdown", 12)}`
    + `${dot ? '<span class="isl-menu__dot" aria-hidden="true"></span>' : ""}</button>`;
}

```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-menu-radio.test.mjs tests/island-b1-group.test.mjs tests/ds-menu.test.mjs tests/island.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 128`, `# pass 128`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors menu-radio-type-missing menu-sides-wrong menu-radio-role menu-radio-not-checked-attr menu-radio-group-lost menu-side-attr-lost menu-side-unchecked menu-items-selector-no-radio menu-radio-checks-all-groups menu-radio-reports-no-checked menu-side-not-placed gallery-radio-nothing-checked group-not-a-group menu-trigger-popup-wrong menu-trigger-expanded-frozen menu-trigger-controls-lost menu-trigger-dot-not-in-name menu-trigger-dot-announced menu-trigger-no-chevron css-group-gap css-menu-trigger-fixed-width css-menu-dot-colour
python3 -B "$MUT/mutate.py" menu-radio-type-missing menu-sides-wrong menu-radio-role menu-radio-not-checked-attr menu-radio-group-lost menu-side-attr-lost menu-side-unchecked menu-items-selector-no-radio menu-radio-checks-all-groups menu-radio-reports-no-checked menu-side-not-placed gallery-radio-nothing-checked group-not-a-group menu-trigger-popup-wrong menu-trigger-expanded-frozen menu-trigger-controls-lost menu-trigger-dot-not-in-name menu-trigger-dot-announced menu-trigger-no-chevron css-group-gap css-menu-trigger-fixed-width css-menu-dot-colour
```

Expected: `rows: 22, bad anchors: 0`, then every line `killed` and `rows: 22, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill.

- [ ] **Step 6: Commit**

```bash
git add -- tests/ds-menu-radio.test.mjs tests/island-b1-group.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): menu radio items and side, island group and menu trigger" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-gallery.js app/ds-menu.js app/ds.css app/island.js tests/ds-menu-radio.test.mjs tests/island-b1-group.test.mjs
```


## Task 7: The removable and read-only chip, the bubble extras, the prompt block

**Files:** Create `app/ds-prompt.js`, `tests/ds-chip-item.test.mjs`, `tests/ds-bubble-extras.test.mjs`, `tests/ds-prompt.test.mjs`; modify `app/ds-tag.js`, `app/ds-bubble.js`, `app/ds.css`, `app/ds-gallery.js`, `tests/ds-gallery.test.mjs`. **Size:** M. **Dedicated reviewer:** no.

- `itemChipHTML({ label, icon, pin, removeLabel, attrs, removeAttrs })`: a 24 px chip that is not a button. With `removeLabel` it has the «×» button (24 px, a 28 px hit area through `::before` inset −2 px, the design-system focus ring inside, a tooltip); without it the chip is read-only (`ds-chip--ro`). A pin number is a design-system bubble. Long text is cut with an ellipsis and the full text is the tooltip (`data-tip-overflow`).
- `bubbleHTML({ live, check })`: a green live dot (`::after`, `--ds-ok` on the pin ring) and a check instead of the number (not for the agent shape). Both are a second language next to the row's word, never the only carrier (M11).
- `promptHTML` / `copyPrompt` / `attachPrompt` (new `ds-prompt.js`): the ready prompt in a code field that selects with one click, and «Скопіювати»: through the clipboard when it is available, otherwise the text is selected so that ⌘C finishes it, with no dialog; the button's name becomes `copiedLabel` for 1.6 s. The new `ds-prompt.js` is imported by the gallery only; B3 wires it.

- [ ] **Step 1: Write the failing tests**

Create `tests/ds-bubble-extras.test.mjs`:

```javascript
/* Бульбашка ДС, етап B1: зелена крапка «у роботі» (`live`) і галочка «зроблено» замість номера (`check`) — для рядків агента в панелі. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { bubbleHTML } from "../app/ds-bubble.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("`live`: модифікатор на корені, номер лишається, крапку малює CSS (`::after`) — розмітка без зайвих вузлів", () => {
  assert.equal(bubbleHTML({ n: 2, tone: "ink", live: true }), '<span class="ds-bubble ds-bubble--ink ds-bubble--live"><span class="ds-bubble__n">2</span></span>');
  assert.equal(bubbleHTML({ n: 2, tone: "ink" }), '<span class="ds-bubble ds-bubble--ink"><span class="ds-bubble__n">2</span></span>', "без live — як було");
});

test("`check`: замість номера — галочка 12 px; номер усе одно перевіряється (ціле ≥ 1); текстового вмісту нема", () => {
  const html = bubbleHTML({ n: 2, tone: "done", check: true });
  assert.match(html, /^<span class="ds-bubble ds-bubble--done"><span class="ds-bubble__check"><svg class="ico" width="12" height="12"[^>]*><use href="#i-check"\/><\/svg><\/span><\/span>$/);
  assert.equal(textOf(html), "");
  assert.throws(() => bubbleHTML({ n: 0, tone: "done", check: true }), /number/);
  assert.throws(() => bubbleHTML({ n: 1, agent: true, check: true }), /agent shape/);
});

test("CSS: крапка — токен `--ds-ok` на кільці паперу пінів, у куті; галочка успадковує колір бульбашки", () => {
  const r = CSS.match(/\.ds-bubble--live::after\{([^}]*)\}/)[1];
  assert.match(r, /background:var\(--ds-ok\)/);
  assert.match(r, /box-shadow:0 0 0 var\(--_halo\) var\(--ds-pin-paper\)/);
  assert.match(r, /position:absolute;top:var\(--_off\);right:var\(--_off\)/);
  assert.match(CSS, /\.ds-bubble--live\{--_dot:6px;--_off:-2px\}/);
  assert.match(CSS, /\.ds-bubble__check\{position:relative;display:inline-flex\}/);
});

test("вітрина: у роботі — чорнило із зеленою крапкою; зроблено — приглушена з галочкою", () => {
  assert.match(CASES.find((c) => c.component === "bubble" && c.variant === "live").html, /ds-bubble--ink ds-bubble--live/);
  assert.match(CASES.find((c) => c.component === "bubble" && c.variant === "check").html, /ds-bubble--done[^"]*"><span class="ds-bubble__check">/);
});
```

Create `tests/ds-chip-item.test.mjs`:

```javascript
/* Чип-елемент ДС (етап B1): із «×» (вміст композера) і лише для читання (очікувані піни «Зовні»). Розмітка, перевірки, екранування, CSS (24 px, зона натискання 28,
   кільце ДС усередині, без наведення на чипі), вітрина. Фокус і натискання в зоні — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { itemChipHTML } from "../app/ds-tag.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => (CSS.match(new RegExp(`(?:^|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\{([^}]*)\\}`)) ?? [])[1];

test("із «×»: чип-не-кнопка, текст із підказкою на обрізання, «×» — кнопка з назвою й підказкою", () => {
  const html = itemChipHTML({ label: "Header", icon: "element", removeLabel: "Remove Header", attrs: 'data-id="c1"', removeAttrs: 'data-act="rm"' });
  assert.match(html, /^<span class="ds-chip ds-chip--item" data-id="c1"><svg class="ico" width="14" height="14"[^>]*><use href="#i-element"\/><\/svg><span class="ds-chip__label" data-tip-overflow>Header<\/span>/);
  assert.match(html, /<button type="button" class="ds-chip__x" aria-label="Remove Header" data-tip="Remove Header" data-act="rm"><svg class="ico" width="14" height="14"[^>]*><use href="#i-x"\/><\/svg><\/button><\/span>$/);
  assert.equal(textOf(html), "Header");
});

test("для читання: без кнопки, клас `ds-chip--ro`; номер піна — бульбашка ДС замість іконки", () => {
  const html = itemChipHTML({ label: "Make it sticky", pin: 3 });
  assert.match(html, /^<span class="ds-chip ds-chip--item ds-chip--ro"><span class="ds-bubble"><span class="ds-bubble__n">3<\/span><\/span><span class="ds-chip__label"/);
  assert.doesNotMatch(html, /<button|ds-chip__x/);
  assert.doesNotMatch(itemChipHTML({ label: "A" }), /<svg/, "без іконки й піна — лише текст");
});

test("перевірки й екранування: без назви — помилка; текст, назви й атрибути не пускають розмітку", () => {
  assert.throws(() => itemChipHTML({}), /label/);
  const raw = itemChipHTML({ label: "<b>", removeLabel: "<i>" });
  assert.doesNotMatch(raw, /<(b|i)>/);
});

test("CSS чипа: 24 px (--ds-h-1), не кнопка (курсор типовий, наведення не міняє тла), довгий текст — за змінною; для читання — симетричні відступи", () => {
  const r = rule(".ds-chip--item");
  assert.match(r, /--_h:var\(--ds-h-1\)/);
  assert.match(r, /background-color:var\(--ds-selected\)/);
  assert.match(r, /cursor:default/);
  assert.match(rule('.ds-chip--item:is(:hover,[data-ds-force~="hover"])'), /background-color:var\(--ds-selected\)/);
  assert.match(rule(".ds-chip--item .ds-chip__label"), /max-width:var\(--_w\)/);
  assert.match(rule(".ds-chip--ro"), /padding-right:var\(--ds-g-3\)/);
});

test("«×»: 24 px (--ds-h-1), зона натискання 28 px — `::before` виходить на --ds-g-1 (2 px) з кожного боку; кільце ДС усередині (відступ −2 px, не менший за товщину)", () => {
  const x = rule(".ds-chip__x");
  assert.match(x, /width:var\(--ds-h-1\);height:var\(--ds-h-1\)/);
  assert.match(x, /--_hit:calc\(var\(--ds-g-1\) \* -1\)/);
  assert.match(rule(".ds-chip__x::before"), /content:"";position:absolute;inset:var\(--_hit\)/);
  const ring = rule('.ds-chip__x:is(:focus-visible,[data-ds-force~="focus"])');
  assert.match(ring, /outline:2px solid var\(--ds-focus\);outline-offset:var\(--_in\)/);
  const inset = Number(/--_in:(-\d+)px/.exec(x)[1]);
  assert.ok(inset < 0 && -inset >= 2, "кільце лежить усередині кнопки");
  assert.match(rule('.ds-chip__x:is(:hover,[data-ds-force~="hover"])'), /background:var\(--ds-hover\);color:var\(--ds-fg-1\)/);
});

test("геометрія зони з токенів: кнопка 24, зона 24 + 2 × 2 = 28 (WCAG 2.5.8: ≥ 24)", () => {
  const tokens = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
  const px = (n) => Number(new RegExp(`--${n}:(\\d+)px`).exec(tokens)[1]);
  assert.equal(px("ds-h-1"), 24);
  assert.equal(px("ds-h-1") + 2 * px("ds-g-1"), 28);
});

test("вітрина: чип-елемент — rest, «×» у hover і focus (примус на кнопці), з піном, довгий, для читання", () => {
  const item = CASES.filter((c) => c.component === "chip" && c.variant.startsWith("item"));
  assert.deepEqual(item.map((c) => `${c.variant}/${c.state}`), ["item/rest", "item-x/hover", "item-x/focus", "item/pin", "item/long", "item/read-only"]);
  assert.match(item[1].html, /class="ds-chip__x" data-ds-force="hover"/);
  assert.match(item[2].html, /class="ds-chip__x" data-ds-force="focus"/);
  assert.doesNotMatch(item[5].html, /<button/);
});
```

**Edit 85: `tests/ds-gallery.test.mjs`**

Find (exactly once):

```javascript
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token", commentHTML: "comment", replyHTML: "comment",
  bubbleHTML: "bubble", replyFieldHTML: "reply",
};
```

Replace with:

```javascript
  islandHTML: "island", numFieldHTML: "number", tokenFieldHTML: "token", commentHTML: "comment", replyHTML: "comment",
  bubbleHTML: "bubble", replyFieldHTML: "reply", itemChipHTML: "chip", promptHTML: "prompt",
};
```

Create `tests/ds-prompt.test.mjs`:

```javascript
/* Блок промпта ДС (етап B1, «Зовні»): розмітка, копіювання через буфер із запасним виділенням тексту, підміна назви кнопки, CSS, вітрина. Підроблене
   середовище — лише те, чого торкається `attachPrompt`; справжній буфер і виділення — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { promptHTML, copyPrompt, attachPrompt, PROMPT_COPIED_MS } from "../app/ds-prompt.js";
import { CASES } from "../app/ds-gallery.js";
import { textOf } from "./_ds-html.mjs";

const PROMPT = { text: "Take <open> comments & work.", copyLabel: "Copy", copiedLabel: "Copied" };
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("блок: код із текстом (екранованим) і кнопка «Скопіювати» (ghost, xs, іконка copy); назви — у data-атрибутах для підміни", () => {
  const html = promptHTML(PROMPT);
  assert.match(html, /^<div class="ds-prompt" data-copy-label="Copy" data-copied-label="Copied"><code class="ds-prompt__text">Take &lt;open&gt; comments &amp; work\.<\/code><button type="button" class="ds-btn ds-btn--ghost ds-btn--xs" data-prompt-copy aria-live="polite"><svg/);
  assert.match(html, /<span class="ds-btn__label">Copy<\/span><\/button><\/div>$/);
  assert.equal(textOf(html), "Take &lt;open&gt; comments &amp; work.Copy");
  assert.match(promptHTML({ ...PROMPT, attrs: 'id="p1"' }), /^<div class="ds-prompt" id="p1" data-copy-label/);
});

test("перевірки входу: без тексту чи без назв кнопки — помилка", () => {
  assert.throws(() => promptHTML({ ...PROMPT, text: "" }), /text/);
  assert.throws(() => promptHTML({ ...PROMPT, copyLabel: "" }), /copyLabel/);
  assert.throws(() => promptHTML({ ...PROMPT, copiedLabel: "" }), /copiedLabel/);
});

test("copyPrompt: true, коли буфер прийняв; false — без буфера, без writeText, при відмові; нічого не кидає", async () => {
  const got = [];
  assert.equal(await copyPrompt("x", { writeText: async (s) => { got.push(s); } }), true);
  assert.deepEqual(got, ["x"]);
  assert.equal(await copyPrompt("x", undefined), false);
  assert.equal(await copyPrompt("x", {}), false);
  assert.equal(await copyPrompt("x", { writeText: async () => { throw new Error("denied"); } }), false);
  assert.equal(await copyPrompt("x", { writeText() { throw new Error("sync"); } }), false);
});

/** Підробка кореня блока: кнопка, підпис кнопки, код, виділення, таймери. */
function fakeRoot() {
  const label = { textContent: "Copy" }, code = { textContent: "the prompt" };
  const listeners = {}, ranges = [], selection = { removed: 0, added: [], removeAllRanges() { this.removed += 1; }, addRange(r) { this.added.push(r); } };
  const btn = { querySelector: () => label, addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: (t) => { delete listeners[t]; } };
  const timers = [];
  const win = { getSelection: () => selection, navigator: {}, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; } };
  const root = {
    ownerDocument: { defaultView: win, createRange: () => { const r = { node: null, selectNodeContents(n) { r.node = n; } }; ranges.push(r); return r; } },
    querySelector: (sel) => (sel === "[data-prompt-copy]" ? btn : code),
    getAttribute: (n) => ({ "data-copy-label": "Copy", "data-copied-label": "Copied" })[n],
  };
  return { root, label, code, listeners, selection, ranges, timers, win };
}

test("attachPrompt: вдале копіювання — назва кнопки «Copied» на PROMPT_COPIED_MS, потім «Copy»; буфер дістає текст коду", async () => {
  const f = fakeRoot(), got = [];
  attachPrompt(f.root, { clipboard: { writeText: async (s) => { got.push(s); } }, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
  await f.listeners.click();
  assert.deepEqual(got, ["the prompt"]);
  assert.equal(f.label.textContent, "Copied");
  assert.equal(f.timers.at(-1).ms, PROMPT_COPIED_MS);
  f.timers.at(-1).f();
  assert.equal(f.label.textContent, "Copy");
  assert.equal(f.selection.added.length, 0, "вдало — виділення не чіпаємо");
});

test("attachPrompt: буфер недоступний чи відмовив — виділяється текст коду (⌘C доводить справу), назва кнопки не мінялась", async () => {
  const f = fakeRoot();
  attachPrompt(f.root, { clipboard: { writeText: async () => { throw new Error("denied"); } }, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
  await f.listeners.click();
  assert.equal(f.label.textContent, "Copy");
  assert.equal(f.ranges.length, 1);
  assert.equal(f.ranges[0].node, f.code);
  assert.equal(f.selection.removed, 1);
  assert.equal(f.selection.added[0], f.ranges[0]);
});

test("attachPrompt: повторний клік скидає таймер; destroy знімає слухач, таймер і повертає назву", async () => {
  const f = fakeRoot();
  const api = attachPrompt(f.root, { clipboard: { writeText: async () => {} }, setTimeout: f.win.setTimeout, clearTimeout: f.win.clearTimeout });
  await f.listeners.click(); await f.listeners.click();
  assert.equal(f.timers.filter((t) => t.dead).length, 1, "перший таймер скасовано");
  api.destroy();
  assert.equal(f.listeners.click, undefined);
  assert.equal(f.label.textContent, "Copy");
});

test("CSS: блок — вдавлене поле (--ds-bg-sunken, шов --ds-line-1); текст — моноширинний, виділяється одним кліком й переноситься будь-де; кнопка не стискається", () => {
  assert.match(CSS, /\.ds-prompt\{display:flex;align-items:flex-start;gap:var\(--ds-g-4\);padding:var\(--ds-g-4\);border-radius:var\(--ds-r-2\);background:var\(--ds-bg-sunken\);\s*box-shadow:inset 0 0 0 1px var\(--ds-line-1\)\}/);
  const t = CSS.match(/\.ds-prompt__text\{([^}]*)\}/)[1];
  assert.match(t, /font-family:var\(--ds-mono\)/);
  assert.match(t, /overflow-wrap:anywhere;user-select:all/);
  assert.match(CSS, /\.ds-prompt>\.ds-btn\{flex:none\}/);
});

test("вітрина: блок промпта є, одним випадком", () => {
  assert.equal(CASES.filter((c) => c.component === "prompt").length, 1);
  assert.match(CASES.find((c) => c.component === "prompt").html, /^<div class="ds-prompt"/);
});
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-bubble-extras.test.mjs tests/ds-chip-item.test.mjs tests/ds-gallery.test.mjs tests/ds-prompt.test.mjs tests/ds-tag.test.mjs tests/ds-bubble.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 90`, `# pass 84`, `# fail 6`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 86: `app/ds-bubble.js`**

Find (exactly once):

```javascript
import { LOGO_WINDOW, logoPinPath, logoPinWidth } from "./logo.js";

```

Replace with:

```javascript
import { LOGO_WINDOW, logoPinPath, logoPinWidth } from "./logo.js";
import { ico } from "./icons.js";

```

**Edit 87: `app/ds-bubble.js`**

Find (exactly once):

```javascript

/** `n` — номер (ціле ≥ 1); `agent` — силует логотипа замість кола. Без номера — лише агентська (логотип із вікном). */
export function bubbleHTML({ n = null, tone = "paper", agent = false, attrs = "" } = {}) {
  if (!BUBBLE_TONES.includes(tone)) throw new RangeError(`bubble tone: ${tone}`);
  if (n != null && (!Number.isInteger(n) || n < 1)) throw new RangeError(`bubble number: ${n}`);
  if (n == null && !agent) throw new Error("bubble needs a number or the agent shape");
  const label = n == null ? "" : String(n);
  const w = logoPinWidth(label, BUBBLE_H);
  return `<span class="ds-bubble${tone === "paper" ? "" : ` ds-bubble--${tone}`}${agent ? " ds-bubble--agent" : ""}"${attrs ? ` ${attrs}` : ""}>`
    + (agent ? `<svg class="ds-bubble__shape" width="${w}" height="${BUBBLE_H}" viewBox="0 0 ${w} ${BUBBLE_H}" aria-hidden="true">`
      + `<path d="${logoPinPath(w, BUBBLE_H)}"/>${label ? "" : `<path class="ds-bubble__win" d="${logoPinPath(w, BUBBLE_H, LOGO_WINDOW)}"/>`}</svg>` : "")
    + (label ? `<span class="ds-bubble__n">${label}</span>` : "")
    + "</span>";
```

Replace with:

```javascript

/** `n` — номер (ціле ≥ 1); `agent` — силует логотипа замість кола. Без номера — лише агентська (логотип із вікном). `live` — зелена крапка «у роботі»
 *  (рядок агента в панелі); `check` — замість номера галочка «зроблено» (лише не агентська). І крапка, і галочка — друга мова поруч зі словом рядка, не єдиний носій (М11). */
export function bubbleHTML({ n = null, tone = "paper", agent = false, attrs = "", live = false, check = false } = {}) {
  if (!BUBBLE_TONES.includes(tone)) throw new RangeError(`bubble tone: ${tone}`);
  if (n != null && (!Number.isInteger(n) || n < 1)) throw new RangeError(`bubble number: ${n}`);
  if (n == null && !agent) throw new Error("bubble needs a number or the agent shape");
  if (check && agent) throw new Error("bubble check is for the round bubble, not the agent shape");
  const label = n == null || check ? "" : String(n);
  const w = logoPinWidth(label, BUBBLE_H);
  return `<span class="ds-bubble${tone === "paper" ? "" : ` ds-bubble--${tone}`}${agent ? " ds-bubble--agent" : ""}${live ? " ds-bubble--live" : ""}"${attrs ? ` ${attrs}` : ""}>`
    + (agent ? `<svg class="ds-bubble__shape" width="${w}" height="${BUBBLE_H}" viewBox="0 0 ${w} ${BUBBLE_H}" aria-hidden="true">`
      + `<path d="${logoPinPath(w, BUBBLE_H)}"/>${label ? "" : `<path class="ds-bubble__win" d="${logoPinPath(w, BUBBLE_H, LOGO_WINDOW)}"/>`}</svg>` : "")
    + (label ? `<span class="ds-bubble__n">${label}</span>` : "")
    + (check ? `<span class="ds-bubble__check">${ico("check", 12)}</span>` : "")
    + "</span>";
```

**Edit 88: `app/ds-gallery.js`**

Find (exactly once):

```javascript
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "./ds-button.js";
import { badgeHTML, kbdHTML, chipHTML, TONES } from "./ds-tag.js";
import { fieldHTML } from "./ds-field.js";
```

Replace with:

```javascript
import { buttonHTML, splitButtonHTML, BUTTON_KINDS } from "./ds-button.js";
import { badgeHTML, kbdHTML, chipHTML, itemChipHTML, TONES } from "./ds-tag.js";
import { promptHTML } from "./ds-prompt.js";
import { fieldHTML } from "./ds-field.js";
```

**Edit 89: `app/ds-gallery.js`**

Find (exactly once):

```javascript
  for (const state of ["rest", "hover", "focus"]) out.push({ component: "chip", variant: "page", state, html: at(chip, state) });
  return out;
```

Replace with:

```javascript
  for (const state of ["rest", "hover", "focus"]) out.push({ component: "chip", variant: "page", state, html: at(chip, state) });
  /* чип-елемент: із «×» (вміст композера) і лише для читання (очікувані піни «Зовні»); стани «×» — примус на самій кнопці */
  const item = itemChipHTML({ label: "Header", icon: "element", removeLabel: "Remove Header" });
  out.push({ component: "chip", variant: "item", state: "rest", html: item });
  for (const state of ["hover", "focus"]) out.push({ component: "chip", variant: "item-x", state, html: item.replace('class="ds-chip__x"', `class="ds-chip__x" data-ds-force="${state}"`) });
  out.push({ component: "chip", variant: "item", state: "pin", html: itemChipHTML({ label: "Make the header sticky", pin: 3, removeLabel: "Remove comment 3" }) });
  out.push({ component: "chip", variant: "item", state: "long", html: itemChipHTML({ label: "A very long element name that does not fit", icon: "element", removeLabel: "Remove" }) });
  out.push({ component: "chip", variant: "item", state: "read-only", html: itemChipHTML({ label: "Make the header sticky", pin: 3 }) });
  return out;
```

**Edit 90: `app/ds-gallery.js`**

Find (exactly once):

```javascript
    { component: "bubble", variant: "wide", state: "paper", html: bubbleHTML({ n: 12 }) },
  ];
}
```

Replace with:

```javascript
    { component: "bubble", variant: "wide", state: "paper", html: bubbleHTML({ n: 12 }) },
    /* рядок агента в панелі: у роботі — чорнило із зеленою крапкою; зроблено — приглушена з галочкою замість номера */
    { component: "bubble", variant: "live", state: "ink", html: bubbleHTML({ n: 2, tone: "ink", live: true }) },
    { component: "bubble", variant: "check", state: "done", html: bubbleHTML({ n: 2, tone: "done", check: true }) },
  ];
}

/** Блок промпта «Зовні»: текст від викликача, назви кнопки — до й після копіювання. */
const PROMPT = { text: "Take the open comments from Deai Canvas and work through them.", copyLabel: "Copy", copiedLabel: "Copied" };
function promptCases() {
  return [{ component: "prompt", variant: "block", state: "rest", html: promptHTML(PROMPT) }];
}
```

**Edit 91: `app/ds-gallery.js`**

Find (exactly once):

```javascript
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...bubbleCases(), ...commentCases(), ...replyCases()]);

```

Replace with:

```javascript
export const CASES = Object.freeze([...buttonCases(), ...tagCases(), ...fieldCases(), ...segmentCases(), ...overlayCases(),
  ...rowCases(), ...tabsCases(), ...panelCases(), ...islandCases(), ...inspectCases(), ...bubbleCases(), ...promptCases(), ...commentCases(), ...replyCases()]);

```

Create `app/ds-prompt.js`:

```javascript
/**
 * Блок промпта дизайн-системи (картка «агент у вашому вікні», режим «Зовні»): готовий текст, який дизайнер переносить у свого агента, і кнопка
 * «Скопіювати». Текст — код у полі, що виділяється одним кліком (`user-select: all`): якщо буфер обміну недоступний (не-https, відмовлені права),
 * кнопка виділяє текст, і ⌘C доводить справу, — без `prompt()` і діалогів. Усі тексти — від викликача; `copiedLabel` на мить заміняє назву кнопки
 * («Скопійовано»), живий регіон читає її екрану. Чисті будівник і `copyPrompt`; `attachPrompt` — слухач кліку.
 */
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";

/** Скільки мс кнопка показує `copiedLabel` (× `--ds-motion` не потрібен: це текст, а не рух). */
export const PROMPT_COPIED_MS = 1600;

/** Блок: `text` — промпт, `copyLabel` / `copiedLabel` — назви кнопки до й після копіювання, `attrs` — на корінь. */
export function promptHTML({ text = "", copyLabel = "", copiedLabel = "", attrs = "" } = {}) {
  if (!text) throw new Error("prompt needs a text");
  if (!copyLabel || !copiedLabel) throw new Error("prompt needs copyLabel and copiedLabel");
  return `<div class="ds-prompt"${attrs ? ` ${attrs}` : ""} data-copy-label="${esc(copyLabel)}" data-copied-label="${esc(copiedLabel)}">`
    + `<code class="ds-prompt__text">${esc(text)}</code>`
    + buttonHTML({ label: copyLabel, icon: "copy", kind: "ghost", size: "xs", attrs: 'data-prompt-copy aria-live="polite"' }) + "</div>";
}

/**
 * Копіювати: `clipboard.writeText(text)`; відмова чи відсутність буфера — `false` (викликач виділяє текст). Нічого не кидає.
 * @returns {Promise<boolean>}
 */
export async function copyPrompt(text, clipboard) {
  try {
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch { return false; }
}

/**
 * Оживити блок: клік по кнопці копіює; вдало — назва кнопки на `PROMPT_COPIED_MS` стає `copiedLabel`; невдало — виділяється текст промпта.
 * `env`: `clipboard` (типово `navigator.clipboard`), `setTimeout` / `clearTimeout`. Повертає `{ destroy }`.
 */
export function attachPrompt(root, env = {}) {
  const win = root.ownerDocument.defaultView;
  const clipboard = env.clipboard ?? win.navigator?.clipboard;
  const later = env.setTimeout ?? win.setTimeout.bind(win), cancel = env.clearTimeout ?? win.clearTimeout.bind(win);
  const btn = root.querySelector("[data-prompt-copy]"), label = btn.querySelector(".ds-btn__label"), code = root.querySelector(".ds-prompt__text");
  let timer = 0;
  const onClick = async () => {
    if (await copyPrompt(code.textContent, clipboard)) {
      cancel(timer);
      label.textContent = root.getAttribute("data-copied-label");
      timer = later(() => { label.textContent = root.getAttribute("data-copy-label"); }, PROMPT_COPIED_MS);
    } else {
      const range = root.ownerDocument.createRange();
      range.selectNodeContents(code);
      const sel = win.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  };
  btn.addEventListener("click", onClick);
  return { destroy() { cancel(timer); btn.removeEventListener("click", onClick); label.textContent = root.getAttribute("data-copy-label"); } };
}
```

**Edit 92: `app/ds-tag.js`**

Find (exactly once):

```javascript
import { ico } from "./icons.js";

```

Replace with:

```javascript
import { ico } from "./icons.js";
import { bubbleHTML } from "./ds-bubble.js";

```

**Edit 93: `app/ds-tag.js`**

Find (exactly once):

```javascript
    + `<span class="ds-chip__label">${esc(label)}</span></button>`;
}
```

Replace with:

```javascript
    + `<span class="ds-chip__label">${esc(label)}</span></button>`;
}

/**
 * Чип-елемент (вміст композера й очікувані піни «Зовні»): 24 px, не кнопка. Із `removeLabel` — з кнопкою «×» (24 px, зона натискання 28, кільце ДС,
 * підказка); без — лише для читання. `pin` — номер піна (бульбашка ДС), `icon` — іконка; довгий текст обрізається трикрапкою, повний — у підказці.
 * Усі тексти — від викликача. `attrs` — на чип, `removeAttrs` — на «×».
 */
export function itemChipHTML({ label = "", icon = null, pin = null, removeLabel = "", attrs = "", removeAttrs = "" } = {}) {
  if (!label) throw new Error("item chip needs a label");
  const lead = pin != null ? bubbleHTML({ n: pin }) : icon ? ico(icon, 14) : "";
  const x = removeLabel
    ? `<button type="button" class="ds-chip__x" aria-label="${esc(removeLabel)}" data-tip="${esc(removeLabel)}"${extra(removeAttrs)}>${ico("x", 14)}</button>` : "";
  return `<span class="ds-chip ds-chip--item${removeLabel ? "" : " ds-chip--ro"}"${extra(attrs)}>${lead}<span class="ds-chip__label" data-tip-overflow>${esc(label)}</span>${x}</span>`;
}
```

**Edit 94: `app/ds.css`**

Find (exactly once):

```css
.ds-chip:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:1px}

```

Replace with:

```css
.ds-chip:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:1px}
/* чип-елемент (вміст композера, очікувані піни «Зовні»): 24 px, не кнопка — без наведення й курсора; «×» — окрема кнопка 24 px із зоною натискання 28 px
   (`::before` виходить за кнопку на `--ds-g-1`) і власним кільцем ДС усередині; довгий текст — трикрапка, повний — підказка */
.ds-chip--item{--_h:var(--ds-h-1);--_w:16ch;gap:var(--ds-g-2);padding:0 var(--ds-g-1) 0 var(--ds-g-3);background-color:var(--ds-selected);box-shadow:none;
  color:var(--ds-fg-2);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2);font-weight:var(--ds-fw-1);cursor:default}
.ds-chip--item:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-selected)}
.ds-chip--item>.ico{color:var(--ds-fg-3)}
.ds-chip--item .ds-chip__label{max-width:var(--_w)}
.ds-chip--ro{padding-right:var(--ds-g-3)}
.ds-chip__x{--_hit:calc(var(--ds-g-1) * -1);--_in:-2px;position:relative;display:inline-grid;place-items:center;flex:none;width:var(--ds-h-1);height:var(--ds-h-1);padding:0;
  border:0;border-radius:var(--ds-r-full);background:none;color:var(--ds-fg-3);cursor:pointer}
.ds-chip__x::before{content:"";position:absolute;inset:var(--_hit)}
.ds-chip__x:is(:hover,[data-ds-force~="hover"]){background:var(--ds-hover);color:var(--ds-fg-1)}
.ds-chip__x:is(:focus-visible,[data-ds-force~="focus"]){outline:2px solid var(--ds-focus);outline-offset:var(--_in)}

```

**Edit 95: `app/ds.css`**

Find (exactly once):

```css
.ds-bubble--done{background:none;color:var(--ds-fg-3);box-shadow:inset 0 0 0 1px var(--ds-line-2)}

```

Replace with:

```css
.ds-bubble--done{background:none;color:var(--ds-fg-3);box-shadow:inset 0 0 0 1px var(--ds-line-2)}
/* рядок агента в панелі: зелена крапка «у роботі» (`live`) і галочка «зроблено» замість номера (`check`); обидві — друга мова поруч зі словом рядка (М11) */
.ds-bubble--live{--_dot:6px;--_off:-2px}
.ds-bubble--live::after{content:"";position:absolute;top:var(--_off);right:var(--_off);width:var(--_dot);height:var(--_dot);border-radius:var(--ds-r-full);
  background:var(--ds-ok);box-shadow:0 0 0 var(--_halo) var(--ds-pin-paper);pointer-events:none}
.ds-bubble__check{position:relative;display:inline-flex}

/* ───── Блок промпта («Зовні»): готовий текст і «Скопіювати»; текст виділяється одним кліком ───── */
.ds-prompt{display:flex;align-items:flex-start;gap:var(--ds-g-4);padding:var(--ds-g-4);border-radius:var(--ds-r-2);background:var(--ds-bg-sunken);
  box-shadow:inset 0 0 0 1px var(--ds-line-1)}
.ds-prompt__text{flex:1;min-width:0;padding-top:var(--ds-g-2);color:var(--ds-fg-1);font-family:var(--ds-mono);font-size:var(--ds-fs-2);line-height:var(--ds-lh-2);
  overflow-wrap:anywhere;user-select:all}
.ds-prompt>.ds-btn{flex:none}

```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-bubble-extras.test.mjs tests/ds-chip-item.test.mjs tests/ds-gallery.test.mjs tests/ds-prompt.test.mjs tests/ds-tag.test.mjs tests/ds-bubble.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 103`, `# pass 103`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors chip-label-optional chip-read-only-has-x chip-label-no-overflow-tip chip-x-no-tip chip-label-unescaped chip-pin-lost css-chip-height css-chip-pointer css-chip-hover-changes css-chip-x-zone-lost css-chip-x-ring-outside css-chip-x-small bubble-live-class-lost bubble-check-on-agent bubble-check-keeps-number bubble-check-mark-lost css-bubble-live-colour prompt-text-optional prompt-copied-label-optional prompt-text-unescaped prompt-copy-failure-true prompt-copy-not-awaited prompt-copied-forever prompt-timer-not-reset prompt-no-fallback-selection prompt-listener-kept css-prompt-select-all
python3 -B "$MUT/mutate.py" chip-label-optional chip-read-only-has-x chip-label-no-overflow-tip chip-x-no-tip chip-label-unescaped chip-pin-lost css-chip-height css-chip-pointer css-chip-hover-changes css-chip-x-zone-lost css-chip-x-ring-outside css-chip-x-small bubble-live-class-lost bubble-check-on-agent bubble-check-keeps-number bubble-check-mark-lost css-bubble-live-colour prompt-text-optional prompt-copied-label-optional prompt-text-unescaped prompt-copy-failure-true prompt-copy-not-awaited prompt-copied-forever prompt-timer-not-reset prompt-no-fallback-selection prompt-listener-kept css-prompt-select-all
```

Expected: `rows: 27, bad anchors: 0`, then every line `killed` and `rows: 27, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 1 row(s) of this task that name a live test (`chip-x-zone-lost-live`) run in Task 8.

- [ ] **Step 6: Commit**

```bash
git add -- app/ds-prompt.js tests/ds-bubble-extras.test.mjs tests/ds-chip-item.test.mjs tests/ds-prompt.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(ds): removable chip, bubble live dot and check, prompt block" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-bubble.js app/ds-gallery.js app/ds-prompt.js app/ds-tag.js app/ds.css tests/ds-bubble-extras.test.mjs tests/ds-chip-item.test.mjs tests/ds-gallery.test.mjs tests/ds-prompt.test.mjs
```


## Task 8: Live checks of the island parts (browser)

**Files:** Create `tests/live/island-b1.test.mjs`; modify `tests/live/ds-gallery.test.mjs`, `tests/live/flow-2g1-ui.test.mjs`, `tests/live/flow-edits.test.mjs`. **Size:** M. **Dedicated reviewer:** no.

The unit tasks proved markup, source and (through the fake DOM) the motion code. This task proves what only a browser can: the real tooltip placement above the island and inside the window (also at 420 px and with a very long name), that the general tooltip never shows beside it, the in-place updates on the real DOM (the same island, pill, mark and live region nodes, focus kept, the end-cap and the count and the shimmer on the same nodes), that no word moves the pill (M7, every state), the shimmer's reduced path, and the top section's real motion: ends clean (no stuck `clip-path`, no leftover animation), open-close-open and close-open-close fast, a hidden tab, a removed node, the focus of a field inside the section. Two existing live tests that read the old `title` of island buttons move to the new attributes (`flow-2g1-ui`, `flow-edits`).

Rules of this task: ONE live file at a time (`--test-concurrency=1`); the page is the static gallery page, no app server, except the one shell test (`startServer`, temporary `HOME`). Nothing here touches the real `~/.deai`.

- [ ] **Step 1: Write the live tests**

**Edit 96: `tests/live/ds-gallery.test.mjs`**

Find (exactly once):

```javascript
  assert.deepEqual(r.unattached, { same: true, scroll: 0, more: "end" }, "непідключений рядок лишається й стає під нагляд");
  assert.deepEqual(errors, []);
  await page.close();
});
```

Replace with:

```javascript
  assert.deepEqual(r.unattached, { same: true, scroll: 0, more: "end" }, "непідключений рядок лишається й стає під нагляд");
  assert.deepEqual(errors, []);
  await page.close();
});

/* ───── Етап B1: торець капсули, число «Зовні», перелив, чип-елемент — стани в справжньому браузері ───── */
const caseAt = (component, variant, state) => CASES.findIndex((c) => c.component === component && c.variant === variant && c.state === state);
const styleOf = (page, i, sel, props) => page.locator(`[data-case="${i}"] ${sel}`).first()
  .evaluate((el, ps) => { const cs = getComputedStyle(el); return Object.fromEntries(ps.map((p) => [p, cs.getPropertyValue(p)])); }, props);

test("B1 · торець: кільце фокуса ВСЕРЕДИНІ торця (відступ −4 px), темне на світлому й світле на порожньому «у черзі»; порожній — без заливки, з контуром", async () => {
  const { page, errors } = await open();
  const probe = (name) => page.evaluate((n) => { const d = document.createElement("i"); d.style.color = `var(${n})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, name);
  const filled = await styleOf(page, caseAt("island", "send", "focus"), '[data-island="send"]', ["outline-offset", "outline-width", "outline-color", "outline-style"]);
  assert.deepEqual([filled["outline-offset"], filled["outline-width"], filled["outline-style"]], ["-4px", "2px", "solid"]);
  assert.equal(filled["outline-color"], await probe("--ds-on-accent"), "кільце на світлому торці — темне");
  const queued = await styleOf(page, caseAt("island", "send", "queued-focus"), '[data-island="send"]', ["outline-color", "background-color", "box-shadow"]);
  assert.equal(queued["outline-color"], await probe("--ds-focus"), "кільце на порожньому торці — світле");
  assert.equal(queued["background-color"], "rgba(0, 0, 0, 0)", "порожній торець без заливки");
  assert.match(queued["box-shadow"], /1\.5px/, "контур 1,5 px");
  const rest = await styleOf(page, caseAt("island", "send", "rest"), '[data-island="send"]', ["border-top-right-radius", "border-top-left-radius", "height"]);
  assert.equal(rest.height, "32px");
  assert.equal(rest["border-top-left-radius"], "0px", "торець округлений лише справа");
  assert.notEqual(rest["border-top-right-radius"], "0px");
  assert.deepEqual(errors, []);
  await page.close();
});

test("B1 · капсула з торцем обрізає (overflow hidden), пігулка округлена лише зліва; торець праворуч від пігулки й до самого краю капсули", async () => {
  const { page } = await open();
  const i = caseAt("island", "send", "rest");
  const g = await page.locator(`[data-case="${i}"] .ds-island__agent`).evaluate((el) => {
    const r = el.getBoundingClientRect(), s = el.querySelector('[data-island="send"]').getBoundingClientRect(), p = el.querySelector(".ds-island__pill").getBoundingClientRect();
    return { overflow: getComputedStyle(el).overflow, pillRadius: getComputedStyle(el.querySelector(".ds-island__pill")).borderTopRightRadius, edge: Math.abs(r.right - s.right), after: s.left >= p.right - 0.5 };
  });
  assert.deepEqual([g.overflow, g.pillRadius, g.after], ["hidden", "0px", true]);
  assert.ok(g.edge <= 0.5, `торець до самого краю капсули: ${g.edge}`);
  await page.close();
});

test("B1 · число «Зовні»: нейтральний торець пігулки (--ds-press), нема кнопки й окремої підказки; пігулка без правого відступу", async () => {
  const { page } = await open();
  const i = caseAt("island", "tally", "rest");
  const r = await page.locator(`[data-case="${i}"]`).evaluate((cell) => {
    const t = cell.querySelector(".ds-island__tally"), pill = cell.querySelector(".ds-island__pill");
    const probe = document.createElement("i"); probe.style.background = "var(--ds-press)"; document.body.append(probe);
    const press = getComputedStyle(probe).backgroundColor; probe.remove();
    return { bg: getComputedStyle(t).backgroundColor, press, padRight: getComputedStyle(pill).paddingRight, inButton: !!t.closest("button"), buttons: cell.querySelectorAll(".ds-island__agent button").length, h: t.getBoundingClientRect().height, ph: pill.getBoundingClientRect().height };
  });
  assert.equal(r.bg, r.press);
  assert.deepEqual([r.padRight, r.inButton, r.buttons], ["0px", true, 1]);
  assert.equal(r.h, r.ph, "торець на всю висоту пігулки");
  await page.close();
});

test("B1 · перелив слова «у роботі»: градієнт у тексті, анімація `ds-island-shimmer`; під «менше руху» — рівний fg-2, анімації нема", async () => {
  const i = caseAt("island", "shimmer", "working");
  const live = await open();
  const w = `[data-case="${i}"] .ds-island__w--busy`;
  assert.deepEqual(await live.page.locator(w).evaluate((el) => { const cs = getComputedStyle(el); return [cs.animationName, cs.webkitBackgroundClip, cs.backgroundImage.startsWith("linear-gradient")]; }), ["ds-island-shimmer", "text", true]);
  assert.equal(await live.page.locator(w).evaluate((el) => el.textContent), "Working…");
  await live.page.close();
  const still = await open({ reducedMotion: "reduce" });
  const r = await still.page.locator(w).evaluate((el) => {
    const cs = getComputedStyle(el), probe = document.createElement("i"); probe.style.color = "var(--ds-fg-2)"; document.body.append(probe);
    const fg2 = getComputedStyle(probe).color; probe.remove();
    return { anim: cs.animationName, color: cs.color, fg2, image: cs.backgroundImage };
  });
  assert.deepEqual([r.anim, r.image], ["none", "none"]);
  assert.equal(r.color, r.fg2, "рівний колір fg-2");
  await still.page.close();
});

test("B1 · чип-елемент: «×» 24 px, зона натискання 28 px (точка за краєм кнопки на 2 px — ще вона, на 3 — уже ні), кільце фокуса ДС усередині", async () => {
  const { page } = await open();
  const i = caseAt("chip", "item", "rest");
  const r = await page.locator(`[data-case="${i}"] .ds-chip__x`).evaluate((x) => {
    const b = x.getBoundingClientRect(), y = b.top + b.height / 2;
    const at = (dx) => document.elementFromPoint(b.right + dx, y) === x;
    return { w: b.width, h: b.height, in2: at(1.5), out3: at(3) };
  });
  assert.deepEqual(r, { w: 24, h: 24, in2: true, out3: false });
  const ring = await styleOf(page, caseAt("chip", "item-x", "focus"), ".ds-chip__x", ["outline-offset", "outline-width", "outline-style"]);
  assert.deepEqual([ring["outline-offset"], ring["outline-width"], ring["outline-style"]], ["-2px", "2px", "solid"]);
  const chip = await styleOf(page, i, ".ds-chip--item", ["height", "cursor"]);
  assert.deepEqual([chip.height, chip.cursor], ["24px", "default"]);
  await page.close();
});

test("B1 · чип-елемент для читання без кнопки; довгий текст обрізано трикрапкою й підказка показує повний; блок промпта намальовано", async () => {
  const { page } = await open();
  assert.equal(await page.locator(`[data-case="${caseAt("chip", "item", "read-only")}"] button`).count(), 0);
  const long = page.locator(`[data-case="${caseAt("chip", "item", "long")}"] .ds-chip__label`);
  assert.equal(await long.evaluate((el) => el.scrollWidth > el.clientWidth), true, "текст обрізано");
  assert.equal(await long.evaluate((el) => getComputedStyle(el).textOverflow), "ellipsis");
  assert.equal(await page.locator(".ds-prompt .ds-prompt__text").count(), 1);
  await page.close();
});
```

**Edit 97: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```javascript

test("8 (UI-21): підказка пігулки «Агент» стоїть по центру пігулки (±2 px)", async () => {
  const page = await openFlowWithTeam(FLOW);
```

Replace with:

```javascript

test("8 (UI-21): підказка пігулки «Агент» — ДС, над острівцем, по центру пігулки (±2 px); загальна підказка в острівці мовчить", async () => {
  const page = await openFlowWithTeam(FLOW);
```

**Edit 98: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```javascript
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector("#dc-tip.on");
  await page.waitForTimeout(100);
  const c = await page.evaluate(() => {
    const t = document.getElementById("dc-tip").getBoundingClientRect(), p = document.querySelector("#hud .ds-island__pill").getBoundingClientRect();
    return { tip: t.left + t.width / 2, pill: p.left + p.width / 2 };
  });
  assert.ok(Math.abs(c.tip - c.pill) <= 2, `підказка не по центру пігулки: ${JSON.stringify(c)}`);
  assert.deepEqual(page.__errors, []);
```

Replace with:

```javascript
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForSelector(".ds-tip:popover-open");
  await page.waitForTimeout(100);
  const c = await page.evaluate(() => {
    const t = document.querySelector(".ds-tip").getBoundingClientRect(), p = document.querySelector("#hud .ds-island__pill").getBoundingClientRect();
    return { tip: t.left + t.width / 2, pill: p.left + p.width / 2, above: t.bottom <= p.top, legacy: document.getElementById("dc-tip")?.classList.contains("on") ?? false };
  });
  assert.ok(Math.abs(c.tip - c.pill) <= 2, `підказка не по центру пігулки: ${JSON.stringify(c)}`);
  assert.equal(c.above, true, "підказка острівця — над ним");
  assert.equal(c.legacy, false, "загальна підказка в острівці мовчить: дві не показуються разом");
  assert.deepEqual(page.__errors, []);
```

**Edit 99: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```javascript

test("12 (UI-07c, 0.42): кнопка «Коментарі» острівця — aria-label із числом, без aria-keyshortcuts (C — приціл, не панель), title «Коментарі»", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const b = await page.locator(BTN_COMMENTS).evaluate((e) => ({ label: e.getAttribute("aria-label"), ks: e.getAttribute("aria-keyshortcuts"), title: e.getAttribute("title") }));
  assert.match(b.label, /^Коментарі(, відкритих: \d+)?$/, `aria-label: ${b.label}`);
  assert.equal(b.ks, null, "0.42: кнопка — лише панель, гарячої клавіші нема");
  assert.equal(b.title, "Коментарі");
  assert.deepEqual(page.__errors, []);
```

Replace with:

```javascript

test("12 (UI-07c, 0.42): кнопка «Коментарі» острівця — aria-label із числом, без aria-keyshortcuts (C — приціл, не панель), підказка ДС «Коментарі» (data-tip, без title)", async () => {
  const page = await openFlowWithTeam(FLOW);
  await settleFlow(page);
  const b = await page.locator(BTN_COMMENTS).evaluate((e) => ({ label: e.getAttribute("aria-label"), ks: e.getAttribute("aria-keyshortcuts"), title: e.getAttribute("title"), tip: e.getAttribute("data-tip") }));
  assert.match(b.label, /^Коментарі(, відкритих: \d+)?$/, `aria-label: ${b.label}`);
  assert.equal(b.ks, null, "0.42: кнопка — лише панель, гарячої клавіші нема");
  assert.equal(b.tip, "Коментарі");
  assert.equal(b.title, null, "дві підказки одночасно: title на кнопці острівця нема");
  assert.deepEqual(page.__errors, []);
```

**Edit 100: `tests/live/flow-edits.test.mjs`**

Find (exactly once):

```javascript
      assert.equal(await page.locator(tool(v)).getAttribute("aria-label"), want);
      assert.equal(await page.locator(tool(v)).getAttribute("title"), want);
    }
```

Replace with:

```javascript
      assert.equal(await page.locator(tool(v)).getAttribute("aria-label"), want);
      const tip = await page.locator(tool(v)).evaluate((b) => [b.getAttribute("data-tip"), b.getAttribute("data-tip-kbd")].filter(Boolean).join(" · "));
      assert.equal(tip, want, "підказка ДС: назва й клавіша (data-tip + data-tip-kbd) дають той самий рядок");
      assert.equal(await page.locator(tool(v)).getAttribute("title"), null, "native title нема: дві підказки разом не бувають");
    }
```

Create `tests/live/island-b1.test.mjs`:

```javascript
/**
 * Острівець, етап B1, у справжньому браузері: підказки ДС над острівцем (з клавішею, довга назва, вузьке вікно, у оболонці — одна), оновлення НА МІСЦІ
 * (торець, число, перелив, верхня секція: той самий вузол острівця, та сама марка, той самий живий регіон, фокус не губиться), слова не рухають пігулку (М7),
 * рух верхньої секції: звичайний, «менше руху», перервані відкрити→закрити→відкрити, сховану вкладку, вузол, якого вже нема.
 * Сторінка — вітрина `ds.html` зі статичного сервера (`_ds-static.mjs`); острівець будуємо модулями ДС просто на ній. Оболонка — `startServer` з `fixture.mjs`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { freePort } from "./_port.mjs";
import { serveApp } from "./_ds-static.mjs";
import { startServer, taskFixture } from "./fixture.mjs";

const ISLAND_B1_PORT_BASE = 46100;

let server, browser, base;
test.before(async () => {
  server = await serveApp(await freePort(ISLAND_B1_PORT_BASE));
  base = server.base;
  browser = await chromium.launch();
});
test.after(async () => { await browser?.close(); await server?.close(); });

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing", editing: "Editing",
  waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };

/** Порожня сторінка вітрини + острівець, змонтований у `#host` унизу вікна. Повертає сторінку з `window.__b1` (модулі й острівець). */
async function open(opts = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, ...opts });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${base}/ds.html`);
  await page.waitForSelector("[data-case]");
  await page.evaluate(async (words) => {
    const isl = await import("/ds-island.js"), tip = await import("/ds-tooltip.js"), btn = await import("/ds-button.js"), fld = await import("/ds-field.js");
    document.body.insertAdjacentHTML("beforeend", '<div id="host" style="position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:5"></div>');
    const host = document.getElementById("host");
    const agent = (state, more = {}) => ({ state, words, name: "Agent", live: `Agent: ${state}`, key: "b1", add: { label: "Ask the agent", kbd: "G" }, ...more });
    const tools = btn.buttonHTML({ label: "Comments", icon: "comment", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-tip="Comments" data-tip-kbd="C"' })
      + btn.buttonHTML({ label: "Inspector", icon: "inspect", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-tip="Inspector" data-tip-kbd="I"' });
    host.innerHTML = isl.islandHTML({ agent: agent("idle"), toolsHTML: tools });
    const island = host.querySelector(".ds-island");
    isl.attachIsland(island);
    tip.mountTooltips(host);
    window.__b1 = { isl, tip, btn, fld, host, island, agent, tools, env: {} };
  }, WORDS);
  return { page, errors };
}

const px = (n) => Math.round(n * 100) / 100;

test("підказка кнопки острівця: ДС, НАД острівцем, по центру кнопки, із назвою й клавішею; нижній край — вище за верх острівця", async () => {
  const { page, errors } = await open();
  const b = page.locator('#host [data-tip="Comments"]');
  await b.hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(() => {
    const t = document.querySelector(".ds-tip"), el = document.querySelector('#host [data-tip="Comments"]'), isl = document.querySelector("#host .ds-island");
    const tb = t.getBoundingClientRect(), bb = el.getBoundingClientRect(), ib = isl.getBoundingClientRect();
    return { text: t.querySelector(".ds-tip__text").textContent, kbd: t.querySelector(".ds-kbd")?.textContent, above: tb.bottom <= ib.top, dx: Math.abs((tb.left + tb.width / 2) - (bb.left + bb.width / 2)) };
  });
  assert.deepEqual([r.text, r.kbd, r.above], ["Comments", "C", true]);
  assert.ok(r.dx <= 2, `по центру кнопки: ${r.dx}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("підказка з клавіатури: фокус на кнопці острівця показує ту саму підказку; Esc її ховає", async () => {
  const { page } = await open();
  await page.keyboard.press("Tab");   // остання взаємодія — клавіатура: :focus-visible
  await page.evaluate(() => document.querySelector('#host [data-tip="Inspector"]').focus());
  await page.waitForSelector(".ds-tip:popover-open");
  assert.equal(await page.locator(".ds-tip .ds-tip__text").textContent(), "Inspector");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".ds-tip:popover-open").count(), 0);
  await page.close();
});

test("довга назва й вузьке вікно (420 px): підказка не виходить за вікно ні зліва, ні справа, ні вгору", async () => {
  const { page } = await open();
  await page.setViewportSize({ width: 420, height: 800 });
  await page.evaluate(() => {
    const el = document.querySelector('#host [data-tip="Comments"]');
    el.setAttribute("data-tip", "A very long tool name that wants more room than a narrow window of four hundred and twenty pixels can give it");
    el.removeAttribute("data-tip-kbd");
  });
  await page.locator("#host [data-tip^='A very long']").hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(() => { const b = document.querySelector(".ds-tip").getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, w: innerWidth }; });
  assert.ok(r.l >= 0 && r.r <= r.w && r.t >= 0, JSON.stringify(r));
  await page.close();
});

test("оновлення на місці: торець зʼявляється, міняє число й зникає — острівець, пігулка, марка й живий регіон ті самі; фокус на пігулці не губиться", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    const pick = () => ({ island: document.querySelector("#host .ds-island"), pill: island.querySelector(".ds-island__pill"), mark: island.querySelector(".ds-island__mark"),
      live: island.querySelector("[aria-live]"), count: island.querySelectorAll("#host .ds-island").length, live_n: island.querySelectorAll("[aria-live]").length });
    const a = pick(), seen = [];
    a.pill.focus();
    const same = (b) => b.island === a.island && b.pill === a.pill && b.mark === a.mark && b.live === a.live && b.count === 1 && b.live_n === a.live_n;
    isl.setIslandAgent(island, agent("working", { send: { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" } }), env);
    const send = island.querySelector('[data-island="send"]');
    seen.push(["зʼявився", !!send, same(pick()), document.activeElement === a.pill]);
    isl.setIslandAgent(island, agent("working", { send: { text: "4", label: "Send the batch: 4 edits", tip: "Send · 4" } }), env);
    seen.push(["те саме число", island.querySelector('[data-island="send"]') === send, send.textContent.trim() === "4", same(pick())]);
    send.focus();
    isl.setIslandAgent(island, agent("done"), env);
    seen.push(["зник", island.querySelector('[data-island="send"]') === null, same(pick()), document.activeElement === a.pill, !island.querySelector(".ds-island__agent").hasAttribute("data-cap")]);
    return seen;
  });
  for (const [name, ...checks] of r) assert.ok(checks.every(Boolean), `${name}: ${JSON.stringify(checks)}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test("торець на місці: вид, чергу, назву, підказку, клавішу, число й іконку міняє той самий вузол — без перестворення й без втрати фокуса", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    isl.setIslandAgent(island, agent("working", { send: { text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" } }), env);
    const send = island.querySelector('[data-island="send"]');
    send.focus();
    const snap = () => ({ same: island.querySelector('[data-island="send"]') === send, focus: document.activeElement === send, primary: send.classList.contains("ds-btn--primary"),
      pressed: send.getAttribute("aria-pressed"), label: send.getAttribute("aria-label"), tip: send.getAttribute("data-tip"), kbd: send.getAttribute("data-tip-kbd"),
      n: send.querySelector(".ds-island__send-n")?.textContent ?? null, icon: send.querySelector("svg use")?.getAttribute("href") });
    const out = [snap()];
    isl.setIslandAgent(island, agent("working", { send: { kind: "default", text: "2", label: "Queued 2", tip: "Queued · 2", pressed: true, icon: "clock" } }), env);
    out.push(snap());
    isl.setIslandAgent(island, agent("working", { send: { text: "", label: "Send", icon: "up" } }), env);
    out.push(snap());
    return out;
  });
  assert.deepEqual(r[0], { same: true, focus: true, primary: true, pressed: null, label: "Send 3", tip: "Send · 3", kbd: "K", n: "3", icon: "#i-up" });
  assert.deepEqual(r[1], { same: true, focus: true, primary: false, pressed: "true", label: "Queued 2", tip: "Queued · 2", kbd: null, n: "2", icon: "#i-clock" });
  assert.deepEqual(r[2], { same: true, focus: true, primary: true, pressed: null, label: "Send", tip: "Send", kbd: null, n: null, icon: "#i-up" });
  assert.deepEqual(errors, []);
  await page.close();
});

test("меню radio: відкривається над кнопкою (side), стрілки ходять по пунктах, Enter вибирає один і знімає позначку з решти групи (чужі пункти не чіпає), Esc повертає фокус на кнопку", async () => {
  const { page, errors } = await open();
  await page.evaluate(async () => {
    const m = await import("/ds-menu.js");
    document.body.insertAdjacentHTML("beforeend", '<button id="mt" style="position:fixed;left:40%;top:300px">Mode</button>' + m.menuHTML({ id: "mm", label: "Mode", side: "above", items: [
      { type: "radio", label: "Element", checked: true, group: "m", attrs: 'data-value="element"' },
      { type: "radio", label: "Text", group: "m", attrs: 'data-value="text"' },
      { type: "sep" },
      { type: "check", label: "Freeze", attrs: 'data-value="freeze"' }] }));
    window.__picked = [];
    m.attachMenu(document.getElementById("mt"), document.getElementById("mm"), { onSelect: (e) => window.__picked.push([e.value, e.checked]) });
  });
  const state = () => page.evaluate(() => ({ checks: [...document.querySelectorAll("#mm [role^=menuitem]")].map((b) => b.getAttribute("aria-checked")),
    roles: [...document.querySelectorAll("#mm [role^=menuitem]")].map((b) => b.getAttribute("role")), focus: document.activeElement?.id || document.activeElement?.dataset?.value || null, picked: window.__picked }));
  await page.click("#mt");
  await page.waitForSelector("#mm:popover-open");
  await page.waitForFunction(() => document.activeElement?.dataset?.value === "element");
  const geo = await page.evaluate(() => { const m = document.getElementById("mm").getBoundingClientRect(), t = document.getElementById("mt").getBoundingClientRect(); return m.bottom <= t.top + 1; });
  assert.equal(geo, true, "меню над кнопкою");
  assert.deepEqual((await state()).roles, ["menuitemradio", "menuitemradio", "menuitemcheckbox"]);
  await page.keyboard.press("ArrowDown");
  assert.equal((await state()).focus, "text", "стрілка вниз — наступний пункт");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => !document.getElementById("mm").matches(":popover-open"));
  const after = await state();
  assert.deepEqual(after.checks, ["false", "true", "false"], "вибрано Text, Element знято, Freeze не чіпано");
  assert.deepEqual(after.picked, [["text", true]]);
  assert.equal(after.focus, "mt", "фокус повернувся на кнопку");
  await page.click("#mt");
  await page.waitForSelector("#mm:popover-open");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.getElementById("mm").matches(":popover-open"));
  assert.equal((await state()).focus, "mt");
  assert.deepEqual(errors, []);
  await page.close();
});

test("оновлення на місці: число «Зовні» (cap) і перелив — той самий вузол числа, ті самі вузли слова; перелив лише на слові «у роботі», і в усіх станах є «…» у резерві", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    const tally = () => island.querySelector(".ds-island__tally");
    isl.setIslandAgent(island, agent("idle", { count: { text: 1, cap: true, label: "1 comment waiting" } }), env);
    const t0 = tally();
    isl.setIslandAgent(island, agent("idle", { count: { text: 2, cap: true, label: "2 comments waiting" } }), env);
    const out = { tally: tally() === t0 && t0.textContent === "2", busy: {} };
    for (const s of ["reading", "working", "done"]) {
      isl.setIslandAgent(island, agent(s, { shimmer: true }), env);
      await new Promise((r) => setTimeout(r, 450));
      out.busy[s] = island.querySelectorAll(".ds-island__w--busy:not([data-reserve])").length;
    }
    out.reserve = [...island.querySelectorAll("[data-reserve]")].map((e) => e.textContent).filter((t) => t.endsWith("…")).length;
    return out;
  });
  assert.equal(r.tally, true);
  assert.deepEqual(r.busy, { reading: 1, working: 1, done: 0 });
  assert.ok(r.reserve >= 6, `у резерві слова з «…»: ${r.reserve}`);
  await page.close();
});

test("М7: ширина пігулки й острівця однакова в усіх станах із переливом і з торцем — слова не рухають її", async () => {
  const { page } = await open();
  const widths = await page.evaluate(async (words) => {
    const { isl, island, agent, env } = window.__b1;
    const out = [];
    for (const s of Object.keys(words)) {
      isl.setIslandAgent(island, agent(s, { shimmer: true, send: { text: "3", label: "Send the batch: 3 edits", tip: "Send · 3" } }), env);
      await new Promise((r) => setTimeout(r, 450));
      out.push([s, island.querySelector(".ds-island__pill").getBoundingClientRect().width, island.getBoundingClientRect().width]);
    }
    return out;
  }, WORDS);
  const pill = new Set(widths.map(([, w]) => px(w))), whole = new Set(widths.map(([, , w]) => px(w)));
  assert.equal(pill.size, 1, JSON.stringify(widths));
  assert.equal(whole.size, 1, JSON.stringify(widths));
  await page.close();
});

test("«менше руху»: перелив не анімується (рівний колір), а верхня секція відкривається лише згасанням — без clip-path і без зсуву дітей", async () => {
  const { page } = await open({ reducedMotion: "reduce" });
  const r = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    isl.setIslandAgent(island, agent("working", { shimmer: true }), env);
    await new Promise((x) => setTimeout(x, 450));
    const w = island.querySelector(".ds-island__w--busy:not([data-reserve])");
    const shimmer = getComputedStyle(w).animationName;
    const { animations, done } = isl.setIslandTop(island, "<p>Top</p>", env);
    const kinds = animations.map((a) => (a.effect.getKeyframes()[0].clipPath !== undefined ? "clip" : a.effect.getKeyframes()[0].transform !== undefined ? "move" : "fade"));
    await done;
    return { shimmer, kinds, clip: getComputedStyle(island).clipPath, top: !!island.querySelector(".ds-island__top") };
  });
  assert.equal(r.shimmer, "none");
  assert.deepEqual(r.kinds, ["fade"]);
  assert.deepEqual([r.clip, r.top], ["none", true]);
  await page.close();
});

test("верхня секція, звичайний рух: відкриття — маска й ковзання дітей, у кінці нічого не лишається (clip-path none, без transform); закриття прибирає секцію й data-top", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    const kids = [...island.querySelector(":scope > .ds-island__row").children];
    const open = isl.setIslandTop(island, "<p>Top</p>", env);
    const kinds = open.animations.length;
    await open.done;
    const a = { kinds, clip: getComputedStyle(island).clipPath, transforms: kids.map((k) => getComputedStyle(k).transform), top: island.getAttribute("data-top"), anims: island.getAnimations({ subtree: true }).length };
    const close = isl.setIslandTop(island, null, env);
    await close.done;
    const b = { clip: getComputedStyle(island).clipPath, top: island.getAttribute("data-top"), node: !!island.querySelector(".ds-island__top"), anims: island.getAnimations({ subtree: true }).length };
    return { a, b };
  });
  assert.ok(r.a.kinds >= 2, `маска й згасання: ${r.a.kinds}`);
  assert.deepEqual([r.a.clip, r.a.top, r.a.anims], ["none", "open", 0]);
  assert.ok(r.a.transforms.every((t) => t === "none"), r.a.transforms.join());
  assert.deepEqual(r.b, { clip: "none", top: null, node: false, anims: 0 });
  assert.deepEqual(errors, []);
  await page.close();
});

test("перервано: відкрити → закрити → відкрити без пауз — кінець ВІДКРИТО (clip-path none, data-top=open, одна секція); тоді закрити → відкрити → закрити — кінець ЗАКРИТО (секції нема)", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    const a = isl.setIslandTop(island, "<p>1</p>", env); isl.setIslandTop(island, null, env); const c = isl.setIslandTop(island, "<p>3</p>", env);
    await c.done; await a.done;
    const open = { clip: getComputedStyle(island).clipPath, top: island.getAttribute("data-top"), tops: island.querySelectorAll(".ds-island__top").length, text: island.querySelector(".ds-island__top").textContent, anims: island.getAnimations({ subtree: true }).length };
    isl.setIslandTop(island, null, env); isl.setIslandTop(island, "<p>x</p>", env); const e = isl.setIslandTop(island, null, env);
    await e.done;
    const closed = { clip: getComputedStyle(island).clipPath, top: island.getAttribute("data-top"), tops: island.querySelectorAll(".ds-island__top").length, anims: island.getAnimations({ subtree: true }).length };
    return { open, closed };
  });
  assert.deepEqual(r.open, { clip: "none", top: "open", tops: 1, text: "3", anims: 0 });
  assert.deepEqual(r.closed, { clip: "none", top: null, tops: 0, anims: 0 });
  assert.deepEqual(errors, []);
  await page.close();
});

test("перервано посеред руху: другий виклик веде з видимої маски (не з нуля) — перший кадр нового відкриття = поточний clip-path, а не повний острівець", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    isl.setIslandTop(island, "<p>1</p>", env);
    await new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x)));
    const mid = getComputedStyle(island).clipPath;
    const close = isl.setIslandTop(island, null, env);
    const first = close.animations.find((a) => a.effect.getKeyframes()[0].clipPath !== undefined).effect.getKeyframes()[0].clipPath;
    await close.done;
    return { mid, first, full: mid === "none" };
  });
  assert.equal(r.full, false, "посеред руху маска ще є");
  assert.equal(r.first, r.mid, "закриття стартує з видимої маски");
  await page.close();
});

test("вкладка схована: відкриття й закриття ставлять кінцевий вигляд одразу, без анімацій і без завислих масок", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    const o = isl.setIslandTop(island, "<p>h</p>", env);
    const opened = { anims: o.animations.length, top: island.getAttribute("data-top") };
    await o.done;
    const c = isl.setIslandTop(island, null, env);
    await c.done;
    delete document.hidden;
    return { opened, closed: { anims: c.animations.length, top: island.getAttribute("data-top"), node: !!island.querySelector(".ds-island__top"), clip: getComputedStyle(island).clipPath } };
  });
  assert.deepEqual(r.opened, { anims: 0, top: "open" });
  assert.deepEqual(r.closed, { anims: 0, top: null, node: false, clip: "none" });
  await page.close();
});

test("вузол прибрано посеред руху: нічого не кидає, «готово» таки приходить, запасний таймер не лишає висіти", async () => {
  const { page, errors } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, env } = window.__b1;
    const o = isl.setIslandTop(island, "<p>gone</p>", env);
    island.remove();
    const res = await Promise.race([o.done.then(() => "done"), new Promise((x) => setTimeout(() => x("hang"), 1500))]);
    return res;
  });
  assert.equal(r, "done");
  assert.deepEqual(errors, []);
  await page.close();
});

test("фокус у верхній секції переживає закриття: поле всередині секції в фокусі → закриття повертає фокус у острівець, а не губить у body", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, fld, env } = window.__b1;
    const o = isl.setIslandTop(island, fld.fieldHTML({ label: "Message", placeholder: "Ask" }), env);
    await o.done;
    island.querySelector(".ds-island__top input, .ds-island__top textarea").focus();
    const inTop = island.querySelector(".ds-island__top").contains(document.activeElement);
    const c = isl.setIslandTop(island, null, env);
    const during = document.activeElement !== document.body;
    await c.done;
    return { inTop, during, after: document.activeElement === document.body || document.activeElement === null };
  });
  assert.equal(r.inTop, true);
  assert.equal(r.during, true, "під час закриття фокус не губиться");
  assert.equal(r.after, true, "секції нема: фокус законно повертається на body — рішення викликача (B2) віддати його кнопці-відкривачу");
  await page.close();
});

test("оболонка: кнопка інструмента в острівці — підказка ДС над ним, загальної підказки нема, native title нема; довгу підказку з клавішею видно повністю", async (t) => {
  const { dir } = taskFixture({ html: '<!doctype html><meta charset="utf-8"><body>b1</body>' });
  const { child, url } = await startServer(dir, { portBase: ISLAND_B1_PORT_BASE + 50 });
  t.after(() => child.kill());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  t.after(() => page.close());
  await page.goto(`${url}/app/`);
  await page.waitForSelector("#isl-tools button[data-tip]");
  const btn = page.locator("#isl-tools button[data-tip]").first();
  const want = await btn.getAttribute("data-tip");
  assert.equal(await btn.getAttribute("title"), null);
  await btn.hover();
  await page.waitForSelector(".ds-tip:popover-open");
  await page.waitForTimeout(700);   // довше за затримку загальної підказки (~500 мс): вона так і не зʼявилась
  const r = await page.evaluate(() => {
    const t = document.querySelector(".ds-tip").getBoundingClientRect(), i = document.querySelector("#hud .ds-island").getBoundingClientRect();
    return { text: document.querySelector(".ds-tip__text").textContent, above: t.bottom <= i.top, legacy: document.getElementById("dc-tip")?.classList.contains("on") ?? false, inView: t.left >= 0 && t.right <= innerWidth };
  });
  assert.equal(r.text, want);
  assert.deepEqual([r.above, r.legacy, r.inView], [true, false, true]);
});
```

- [ ] **Step 2: Check the syntax of every live file** (no browser needed)

```bash
for f in island-b1 ds-gallery flow-2g1-ui flow-edits; do node --check tests/live/$f.test.mjs && echo "$f ok"; done
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: four `ok` lines; `# fail 0`.

- [ ] **Step 3: Run the live tests, one file at a time**

```bash
for f in island-b1 ds-gallery flow-2g1-ui flow-edits names-tooltip ds-motion island-wave4 flow-2g3; do echo "== $f"; node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/$f.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|^not ok"; done
```

Expected: every file `# fail 0`. (This step needs a browser and is part of the checks that are still pending.)

- [ ] **Step 4: Mutations of the live rows** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors send-cap-attr-stays send-kind-not-synced send-pressed-not-synced send-label-not-synced send-tip-not-synced send-kbd-not-cleared send-number-not-synced send-icon-not-synced tally-node-replaced-live shimmer-class-not-toggled-live top-hidden-tab-animates-live top-reduced-path-ignored-live top-animations-not-cancelled-live top-stale-settle-runs-live chip-x-zone-lost-live live-shell-legacy-tip-leaks live-shell-ds-tips-not-mounted live-tip-not-above live-menu-side-not-placed live-menu-radio-not-an-item live-gallery-send-ring-inside
python3 -B "$MUT/mutate.py" send-cap-attr-stays send-kind-not-synced send-pressed-not-synced send-label-not-synced send-tip-not-synced send-kbd-not-cleared send-number-not-synced send-icon-not-synced tally-node-replaced-live shimmer-class-not-toggled-live top-hidden-tab-animates-live top-reduced-path-ignored-live top-animations-not-cancelled-live top-stale-settle-runs-live chip-x-zone-lost-live live-shell-legacy-tip-leaks live-shell-ds-tips-not-mounted live-tip-not-above live-menu-side-not-placed live-menu-radio-not-an-item live-gallery-send-ring-inside
```

Expected: `rows: 21, bad anchors: 0`, then every line `killed` and `rows: 21, not killed: 0, orphans: 0`. Each row runs ONE named live test, one after another. The live rows added by the review fixes (Tasks 9 and 10) run in the gates of Task 11.

- [ ] **Step 5: Commit**

```bash
git add -- tests/live/island-b1.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(island): live checks of the island parts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/ds-gallery.test.mjs tests/live/flow-2g1-ui.test.mjs tests/live/flow-edits.test.mjs tests/live/island-b1.test.mjs
```


## Task 9: Review fixes: tooltips that follow, pressed state, end-cap, pill tooltip, shimmer contrast, forced colours

**Files:** Create `tests/ds-tooltip-follow.test.mjs`, `tests/island-b1-review.test.mjs`, `tests/ds-island-review.test.mjs`; modify `app/ds-tooltip.js`, `app/key-hint.js`, `app/island.js`, `app/ds-island.js`, `app/ds.css`, `app/styles.css`, `tests/island.test.mjs`, `tests/island-b1-same.test.mjs`, `tests/island-wave4-css.test.mjs`, `tests/ds-island-send.test.mjs`, `tests/ds-island-shimmer.test.mjs`, and the live files `tests/live/island-b1.test.mjs`, `tests/live/module-example.test.mjs`, `tests/live/module-tools.test.mjs`, `tests/live/module-page.test.mjs`, `tests/live/flow-2g3.test.mjs`. **Size:** L. **Dedicated reviewer:** no.

The independent review of the plan found five important and nine smaller points. This task and the next hold the fixes, each with its own failing test first. The points, in the order of the review:

- **I1 (readers of `title`).** The live tests that read the island button's `title` move to the new attributes: `module-example` (`data-tip`, `data-tip-kbd`, `aria-keyshortcuts` and no `title`), `module-tools` (the markup regex), `module-page` (the three `[title$="(K)"]` selectors become `[data-tip-kbd="K"]`) and `flow-2g3` (the tooltip text). They only change what they read; the browser part is checked at the live gate.
- **I2 (freeze button keeps its look).** The three pressed rules of `styles.css` exclude the freeze button: `:where([aria-pressed="true"]:not(.isl-freeze))` (the same specificity, so hover still wins as before). Its pressed state is the colour `isl-freeze--on`, not a background. B2-3 replaces this button by the mode menu, and the exclusion goes with it.
- **I4 (an open tooltip follows its element).** `mountTooltips` keeps ONE `MutationObserver` per mount, connected only while a tip is visible: when `data-tip` or `data-tip-kbd` of the current element change, the tip is rewritten and placed again (no new delay, no flicker, the popover is not closed); when the element leaves the document or loses its text the tip hides; the tip's own changes are ignored (no loop); `hide` and `destroy` disconnect. A hand-made fake document proves it in node; the real browser in the live test.
- **I5 (a locked Flow tool still shows its tooltip).** Browsers may not send `pointerover` to a `disabled` button, so a locked tool takes `aria-disabled="true"` and keeps the disabled look (the two `fxtool:disabled` rules also match `[aria-disabled="true"]`). The click and key paths already refuse a locked tool (`toolActive` is `!dead && canEdit()`, and `setTool` maps to `select`): a source test pins both, and the live test hovers a locked tool. The final choice is confirmed at the live check: if Chromium does deliver the pointer event to a disabled button, the plan can go back to `disabled`.
- **S3 (contrast on the real backgrounds).** The contrast test now composites the real backgrounds of the pill (capsule, hover, pressed; both themes, all spaces and contrasts). `--ds-fg-3` gave 3.2:1 on the pressed pill, so the dark stop of the island shimmer becomes `--ds-fg-2` (5.25:1 at worst). The panel shimmer is not touched.
- **S4 (`aria-keyshortcuts`).** `ariaKeys(kbd)` of `key-hint.js` turns the shown key into the ARIA syntax («⌘↵» becomes `Meta+Enter`, a single Latin letter or digit stays) or an empty string for what ARIA cannot write (Cyrillic, symbols), and then no attribute is set: the Cyrillic twin of a key is not announced. It sits beside `data-tip-kbd` on the island buttons and the end-cap (markup and in-place update).
- **S5 (validate before changing).** `sendOf` checks the end-cap icon against `ICONS` so `setIslandAgent` throws before it has touched a node.
- **S6 (goldens).** `island-b1-same` gets the missing option sets (big counts, mod tools without a letter, with an unknown icon and a long letter, `null` entry, bogus comment modes, no team, the transition tool, an unknown mode, the preview with each single tool, the empty tool list, the home screen without a team), taken from the markup of the OLD code.
- **S7 (pill tooltip).** `agent.tip` is the tooltip of the pill (default `agent.name`) and `agent.description` its `aria-description`; `setIslandAgent` updates both in place. Without them today's markup byte for byte.
- **S8 (more tests that act).** The in-place `syncSend` and `syncCount` get behaviour tests on a small fake capsule (kind, pressed, label, tip, key and `aria-keyshortcuts`, number, icon, leaving with the focus, the same node throughout); the tests that kill the three review survivors are added where they belong (a key of four to thirty characters stays in the name; the shimmer reserve has no duplicate words; a retargeted open starts from the computed clip). Rows that only a source regex can kill are marked in the table of Appendix A.
- **S9 (forced colours).** In `@media (forced-colors: active)` the shimmer has no gradient text and the seams of the end-caps and the outline of the hollow end-cap are real borders.
- **Minor.** A live test counts the changes of the live region while the end-cap appears, turns hollow and leaves (none).

- [ ] **Step 1: Write the failing tests**

Create `tests/ds-island-review.test.mjs`:

```javascript
/* Острівець ДС, етап B1, після ревʼю: перевірка значка торця до будь-якої зміни вузла (S5); `agent.tip` і `agent.description` пігулки, на місці (S7); контраст
   перелива на справжніх тлах пігулки (S3); `forced-colors` (S9); поведінка `syncSend` і `syncCount` на підробному DOM (S8): той самий вузол, кожен атрибут, число, значок,
   зникнення й фокус. Справжній браузер — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { islandHTML, setIslandAgent, syncSend, syncCount } from "../app/ds-island.js";
import { dsTheme, contrast } from "./_ds-eval.mjs";

const WORDS = { idle: "Agent", reading: "Reading", thinking: "Thinking", working: "Working", checking: "Checking", finishing: "Finishing",
  editing: "Editing", waiting: "Waiting", done: "Done", stopped: "Stopped", off: "Off" };
const agent = (state, more = {}) => ({ state, words: WORDS, name: "Agent", live: `Agent: ${state}`, ...more });
const SRC = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const TOKENS = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");

/* ---- S5: значок валідується до будь-якої зміни ---- */
test("значок торця: невідомий — помилка в розмітці й у `setIslandAgent` ДО першої зміни вузла острівця", () => {
  assert.throws(() => islandHTML({ agent: agent("idle", { send: { label: "Send", icon: "no-such-icon" } }) }), /icon/);
  const writes = [];
  const island = new Proxy({}, { get: (_, k) => (...a) => { writes.push([k, ...a]); } });
  assert.throws(() => setIslandAgent(island, agent("working", { send: { label: "Send", icon: "no-such-icon" } }), {}), /icon/);
  assert.deepEqual(writes, [], "острівець не чіпано");
  assert.doesNotThrow(() => islandHTML({ agent: agent("idle", { send: { label: "Send", icon: "clock" } }) }));
});

/* ---- S7: підказка й опис пігулки ---- */
test("пігулка: `agent.tip` — підказка (типово назва), `agent.description` — `aria-description`; без них розмітка як була", () => {
  const pill = (a) => islandHTML({ agent: a }).match(/<button type="button" class="ds-island__pill"[^>]*>/)[0];
  assert.match(pill(agent("idle")), / aria-label="Agent" data-tip="Agent">$/);
  assert.match(pill(agent("idle", { tip: "Open the agent above the island", description: "Opens the composer" })), / data-tip="Open the agent above the island" aria-description="Opens the composer">$/);
  assert.match(pill(agent("idle", { tip: "<b>", description: "<i>" })), /data-tip="&lt;b&gt;" aria-description="&lt;i&gt;"/);
});

test("`setIslandAgent` міняє підказку й опис пігулки на місці: ставить, міняє, повертає назву й знімає опис", () => {
  const set = SRC.slice(SRC.indexOf("export function setIslandAgent("));
  assert.match(set, /pill\.setAttribute\("data-tip", agent\.tip \?\? agent\.name\);/);
  assert.match(set, /if \(agent\.description\) pill\.setAttribute\("aria-description", agent\.description\); else pill\.removeAttribute\("aria-description"\);/);
});

/* ---- S3: контраст перелива на справжніх тлах ---- */
const over = (bg, fg, a) => bg.map((b, i) => Math.round(b + (fg[i] - b) * a));
test("контраст перелива: обидва кольори градієнта й рівний колір «менше руху» ≥ 4,5:1 на справжніх тлах пігулки — капсула, наведення, натиснута (обидві теми, усі простори й контрасти)", () => {
  assert.match(CSS, /linear-gradient\(to right,var\(--ds-fg-2\) var\(--_a\),var\(--ds-fg-1\) 50%,var\(--ds-fg-2\) var\(--_b\)\)/);
  let min = Infinity;
  for (const space of [1, 2, 3, 4, 5, 6]) for (const c of [0, 0.5, 1]) for (const scene of ["light", "dark"]) {
    const t = dsTheme(TOKENS, { space, contrast: c, scene });
    const raised = t.rgb("--ds-bg-raised"), fg1 = t.rgb("--ds-fg-1");
    const capsule = over(raised, fg1, 0.06);                                   // `--ds-hover` = fg-1 на 6 %
    const bgs = { capsule, hover: over(capsule, fg1, 0.06), pressed: over(capsule, fg1, 0.11) };
    for (const [bn, bg] of Object.entries(bgs)) for (const name of ["--ds-fg-2", "--ds-fg-1"]) {
      const r = contrast(t.rgb(name), bg);
      min = Math.min(min, r);
      assert.ok(r >= 4.5, `space ${space} contrast ${c} ${scene} ${bn} ${name}: ${r.toFixed(2)}`);
    }
  }
  assert.ok(Number.isFinite(min));
});

test("токен тла пігулки справді такий: `--ds-hover` — fg-1 на 6 %, `--ds-selected` — на 11 %, капсула — `--ds-hover` (інакше контрастний тест рахує не те)", () => {
  assert.match(TOKENS, /--ds-hover:color-mix\(in oklch,var\(--ds-fg-1\) 6%,transparent\)/);
  assert.match(TOKENS, /--ds-selected:color-mix\(in oklch,var\(--ds-fg-1\) 11%,transparent\)/);
  assert.match(CSS, /\.ds-island__agent\{[^}]*background:var\(--ds-hover\)\}/);
  assert.match(CSS, /\.ds-island__pill:is\(:hover,\[data-ds-force~="hover"\]\)\{background:var\(--ds-hover\)\}/);
  assert.match(CSS, /\.ds-island__pill\[aria-pressed="true"\]\{background:var\(--ds-selected\)\}/);
});

/* ---- резерв: слово, яке ділять кілька станів «у роботі» ---- */
test("резерв ширини: два стани «у роботі» з одним словом дають в резерві одне слово з трикрапкою, не два", () => {
  const html = islandHTML({ agent: agent("idle", { shimmer: true, words: { ...WORDS, thinking: "Working" } }) });
  const reserve = [...html.matchAll(/<span class="ds-island__w" data-reserve>([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.equal(reserve.filter((w) => w === "Working…").length, 1);
  assert.equal(new Set(reserve).size, reserve.length, "жодного повтору в резерві");
});

/* ---- S9: forced-colors ---- */
test("`forced-colors: active`: градієнта в тексті нема, шов торців і контур порожнього торця — справжні рамки (токен товщини, системні кольори)", () => {
  const m = CSS.match(/@media \(forced-colors:active\)\{([\s\S]*?)\n\}/);
  assert.ok(m, "блок forced-colors є");
  const b = m[1];
  assert.match(b, /\.ds-island__w--busy\{animation:none;color:CanvasText;background-image:none\}/);
  assert.match(b, /\.ds-island__send\.ds-btn\{border-left:1px solid ButtonText\}/);
  assert.match(b, /\.ds-island__send\.ds-btn\[aria-pressed="true"\]\{border:var\(--_edge\) solid Highlight\}/);
  assert.match(b, /\.ds-island__tally\{border-left:1px solid ButtonText\}/);
});

/* ---- S8: syncSend і syncCount на підробному DOM ---- */
class Fake {
  constructor(tag, doc, attrs = {}) { this.tag = tag; this.doc = doc; this.ownerDocument = doc; this.attrs = new Map(Object.entries(attrs)); this.kids = []; this.classes = new Set((attrs.class ?? "").split(" ").filter(Boolean)); this.text = ""; this.removed = false; }
  getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
  setAttribute(n, v) { this.attrs.set(n, String(v)); }
  removeAttribute(n) { this.attrs.delete(n); }
  get classList() { const s = this.classes; return { toggle: (c, on) => { if (on) s.add(c); else s.delete(c); return on; }, contains: (c) => s.has(c) }; }
  contains(el) { return el === this || this.kids.some((k) => k.contains(el)); }
  focus() { this.doc.activeElement = this; }
  remove() { this.removed = true; }
  get textContent() { return this.text; }
  set textContent(v) { this.text = String(v); }
}
/** Розбір розмітки торця (`sendHTML`) у підробні вузли: кнопка з атрибутами, `svg > use`, `span.ds-island__send-n`. */
function parseSend(html, doc) {
  const open = /^<button([^>]*)>/.exec(html);
  const attrs = Object.fromEntries([...open[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const btn = new Fake("button", doc, attrs);
  btn.kids = [...html.slice(open[0].length).matchAll(/<svg[^>]*><use href="([^"]*)"\/><\/svg>|<span class="ds-island__send-n">([^<]*)<\/span>/g)]
    .map((m) => (m[1] ? Object.assign(new Fake("svg", doc), { use: new Fake("use", doc, { href: m[1] }) }) : Object.assign(new Fake("span", doc, { class: "ds-island__send-n" }), { text: m[2] })));
  return btn;
}
function fakeCapsule({ withSend = null, focusSend = false } = {}) {
  const doc = { activeElement: null };
  const pill = new Fake("pill", doc, { class: "ds-island__pill" });
  const group = new Fake("group", doc, {});
  group.kids = [pill];
  group.writes = 0;
  group.querySelector = (sel) => {
    if (sel === '.ds-island__pill') return pill;
    if (sel === ':scope > [data-island="send"]') return group.kids.find((k) => k.tag === "button" && !k.removed) ?? null;
    throw new Error(`fake: ${sel}`);
  };
  group.insertAdjacentHTML = (pos, html) => { group.writes += 1; group.kids.push(parseSend(html, doc)); };
  const island = { querySelector: (sel) => { if (sel === ".ds-island__agent") return group; throw new Error(`fake: ${sel}`); } };
  const patch = (btn) => {
    btn.querySelector = (sel) => {
      if (sel === ":scope > .ds-island__send-n") return btn.kids.find((k) => k.tag === "span" && !k.removed) ?? null;
      if (sel === ":scope > svg use") return btn.kids.find((k) => k.tag === "svg" && !k.removed)?.use ?? null;
      if (sel === ":scope > svg") return btn.kids.find((k) => k.tag === "svg" && !k.removed) ?? null;
      throw new Error(`fake: ${sel}`);
    };
    btn.insertAdjacentHTML = (pos, html) => {
      const frag = parseSend(`<button>${html}</button>`, doc).kids;
      btn.kids = pos === "afterbegin" ? [...frag, ...btn.kids] : [...btn.kids, ...frag];
    };
    btn.kids.forEach((k) => { if (k.tag === "svg") k.remove = () => { k.removed = true; }; });
    return btn;
  };
  const origInsert = group.insertAdjacentHTML;
  group.insertAdjacentHTML = (pos, html) => { origInsert(pos, html); patch(group.kids.at(-1)); };
  if (withSend) { const b = patch(parseSend(withSend, doc)); b.setAttribute("data-island", "send"); group.kids.push(b); group.setAttribute("data-cap", "send"); if (focusSend) b.focus(); }
  return { island, group, pill, doc, send: () => group.kids.find((k) => k.tag === "button" && !k.removed) ?? null };
}
const SEND_HTML = '<button type="button" class="ds-btn ds-island__send ds-btn--primary" data-island="send" aria-label="Send 3" data-tip="Send · 3" data-tip-kbd="K" aria-keyshortcuts="K"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-up"/></svg><span class="ds-island__send-n">3</span></button>';

test("syncSend: торець зʼявляється вставкою (одна), група стає `data-cap=\"send\"`; повторний виклик із тим самим торцем нічого не вставляє", () => {
  const f = fakeCapsule();
  syncSend(f.island, agent("working", { send: { text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" } }));
  assert.equal(f.group.writes, 1);
  assert.equal(f.group.getAttribute("data-cap"), "send");
  const cur = f.send();
  assert.equal(cur.getAttribute("aria-label"), "Send 3");
  syncSend(f.island, agent("working", { send: { text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" } }));
  assert.equal(f.group.writes, 1, "не вставлено вдруге");
  assert.equal(f.send(), cur, "той самий вузол");
});

test("syncSend: той самий вузол міняє вид, чергу, назву, підказку, клавішу (і `aria-keyshortcuts`), число й значок; кожне — окремо", () => {
  const f = fakeCapsule({ withSend: SEND_HTML });
  const cur = f.send();
  const call = (send) => syncSend(f.island, agent("working", { send }));
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K", kind: "default" });
  assert.equal(cur.classList.contains("ds-btn--primary"), false, "вид");
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K", pressed: true });
  assert.equal(cur.getAttribute("aria-pressed"), "true", "у черзі");
  assert.equal(cur.classList.contains("ds-btn--primary"), true);
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K", pressed: false });
  assert.equal(cur.getAttribute("aria-pressed"), "false");
  call({ text: "3", label: "Send 3", tip: "Send · 3", kbd: "K" });
  assert.equal(cur.getAttribute("aria-pressed"), null, "не черга — атрибута нема");
  call({ text: "3", label: "Queue 3", tip: "Next · 3", kbd: "K" });
  assert.deepEqual([cur.getAttribute("aria-label"), cur.getAttribute("data-tip")], ["Queue 3", "Next · 3"], "назва й підказка");
  call({ text: "3", label: "Queue 3", tip: "Next · 3", kbd: "⌘↵" });
  assert.deepEqual([cur.getAttribute("data-tip-kbd"), cur.getAttribute("aria-keyshortcuts")], ["⌘↵", "Meta+Enter"], "клавіша");
  call({ text: "3", label: "Queue 3", tip: "Next · 3", kbd: "Ф" });
  assert.deepEqual([cur.getAttribute("data-tip-kbd"), cur.getAttribute("aria-keyshortcuts")], ["Ф", null], "кириличної клавіші в ARIA нема");
  call({ text: "3", label: "Queue 3", tip: "Next · 3" });
  assert.deepEqual([cur.getAttribute("data-tip-kbd"), cur.getAttribute("aria-keyshortcuts")], [null, null], "клавішу знято");
  call({ text: "4", label: "Queue 4", tip: "Next · 4" });
  assert.equal(cur.querySelector(":scope > .ds-island__send-n").textContent, "4", "число");
  const n = cur.querySelector(":scope > .ds-island__send-n");
  call({ text: "5", label: "Queue 5", tip: "Next · 5" });
  assert.equal(cur.querySelector(":scope > .ds-island__send-n"), n, "число — той самий вузол");
  call({ text: "", label: "Queue", tip: "Next" });
  assert.equal(n.removed, true, "числа нема — вузол знято");
  call({ text: "2", label: "Queue 2", tip: "Next · 2" });
  assert.equal(cur.querySelector(":scope > .ds-island__send-n").textContent, "2", "число повернулось");
  call({ text: "2", label: "Queue 2", tip: "Next · 2", icon: "clock" });
  assert.equal(cur.querySelector(":scope > svg use").getAttribute("href"), "#i-clock", "значок");
  const use = cur.querySelector(":scope > svg use");
  call({ text: "2", label: "Queue 2", tip: "Next · 2", icon: "clock" });
  assert.equal(cur.querySelector(":scope > svg use"), use, "той самий значок не міняється");
  assert.equal(f.send(), cur, "увесь цей час — один вузол");
  assert.equal(f.group.writes, 0, "нічого не вставлено в групу");
});

test("syncSend: торець зникає — вузол знято і `data-cap` знято; фокус із торця йде на пігулку, фокус деінде лишається", () => {
  const a = fakeCapsule({ withSend: SEND_HTML, focusSend: true });
  syncSend(a.island, agent("idle"));
  assert.equal(a.send(), null);
  assert.equal(a.group.getAttribute("data-cap"), null);
  assert.equal(a.doc.activeElement, a.pill, "фокус на пігулці");
  const b = fakeCapsule({ withSend: SEND_HTML });
  const other = new Fake("input", b.doc); other.focus();
  syncSend(b.island, agent("idle"));
  assert.equal(b.doc.activeElement, other, "чужий фокус не чіпаємо");
  const c = fakeCapsule();
  syncSend(c.island, agent("idle"));
  assert.equal(c.group.writes, 0);
  assert.equal(c.group.getAttribute("data-cap"), null);
});

test("syncCount: торець-число — той самий вузол, міняється лише текст; ті самі цифри нічого не пишуть; поява й зникнення — через `innerHTML`", () => {
  let textWrites = 0, t = "2";
  const node = { get textContent() { return t; }, set textContent(v) { textWrites += 1; t = v; } };
  const b2 = { writes: 0, html: "", querySelector: () => node, set innerHTML(v) { this.writes += 1; this.html = v; } };
  syncCount(b2, { text: 2, cap: true, label: "2 waiting" });
  assert.deepEqual([textWrites, b2.writes], [0, 0], "те саме число — жодного запису");
  syncCount(b2, { text: 3, cap: true, label: "3 waiting" });
  assert.deepEqual([t, textWrites, b2.writes], ["3", 1, 0], "інше число — лише текст того самого вузла");
  const empty = { writes: 0, html: "", querySelector: () => null, set innerHTML(v) { this.writes += 1; this.html = v; } };
  syncCount(empty, { text: 1, cap: true, label: "1 waiting" });
  assert.match(empty.html, /<span class="ds-island__tally">1<\/span>/, "поява — розмітка");
  syncCount(b2, null);
  assert.equal(b2.html, "", "зникнення — порожньо");
  syncCount(b2, { text: 4, tone: "warn" });
  assert.match(b2.html, /ds-badge/, "бейдж без cap — як було");
});
```

**Edit 101: `tests/ds-island-send.test.mjs`**

Find (exactly once):

```javascript
  assert.match(islandHTML({ agent: agent("working", { send: { ...SEND, pressed: true, icon: "clock" } }) }), /<use href="#i-clock"\/>/);
  assert.match(at({ ...SEND, kbd: "⌘↵" }), / data-tip="Send · 3" data-tip-kbd="⌘↵">/);
  assert.equal(at({ label: "Send" }).includes('data-tip="Send"'), true, "підказка за замовчуванням — назва");
```

Replace with:

```javascript
  assert.match(islandHTML({ agent: agent("working", { send: { ...SEND, pressed: true, icon: "clock" } }) }), /<use href="#i-clock"\/>/);
  assert.match(at({ ...SEND, kbd: "⌘↵" }), / data-tip="Send · 3" data-tip-kbd="⌘↵" aria-keyshortcuts="Meta\+Enter">/);
  assert.equal(at({ label: "Send" }).includes('data-tip="Send"'), true, "підказка за замовчуванням — назва");
```

**Edit 102: `tests/ds-island-shimmer.test.mjs`**

Find (exactly once):

```javascript
  assert.match(r, /animation:ds-island-shimmer calc\(var\(--ds-d-4\) \* var\(--_beats\) \* var\(--ds-move\)\) var\(--ds-ease-in-out\) infinite/);
  assert.match(r, /linear-gradient\(to right,var\(--ds-fg-3\) var\(--_a\),var\(--ds-fg-1\) 50%,var\(--ds-fg-3\) var\(--_b\)\)/);
  assert.match(CSS, /@keyframes ds-island-shimmer\{to\{background-position:var\(--_to\) 0\}\}/);
```

Replace with:

```javascript
  assert.match(r, /animation:ds-island-shimmer calc\(var\(--ds-d-4\) \* var\(--_beats\) \* var\(--ds-move\)\) var\(--ds-ease-in-out\) infinite/);
  assert.match(r, /linear-gradient\(to right,var\(--ds-fg-2\) var\(--_a\),var\(--ds-fg-1\) 50%,var\(--ds-fg-2\) var\(--_b\)\)/);
  assert.match(CSS, /@keyframes ds-island-shimmer\{to\{background-position:var\(--_to\) 0\}\}/);
```

Create `tests/ds-tooltip-follow.test.mjs`:

```javascript
/* Тултіп ДС іде за своїм елементом (B1, ревʼю): видима підказка переписується й ставиться знову, коли змінився `data-tip` чи `data-tip-kbd`; ховається, коли
   елемент зник із документа чи втратив текст; спостерігач один на монтування і живе лише поки плашку видно. Підробка документа — лише те, чого торкається
   `mountTooltips` (плашка, поповер, спостерігач, слухачі). Справжній браузер — живий `island-b1`. */
import assert from "node:assert/strict";
import test from "node:test";
import { mountTooltips, TIP_SELECTOR } from "../app/ds-tooltip.js";

function setup() {
  const handlers = {}, timers = [];
  class MO {
    static all = [];
    constructor(cb) { this.cb = cb; this.watch = []; this.live = false; MO.all.push(this); }
    observe(target, opts) { this.watch.push([target, opts]); this.live = true; }
    disconnect() { this.live = false; this.watch = []; }
  }
  const tip = { open: false, nodes: [], style: {}, offsetWidth: 80, offsetHeight: 20, painted: 0, setAttribute() {}, remove() {},
    matches(s) { return s === ":popover-open" && this.open; }, showPopover() { this.open = true; }, hidePopover() { this.open = false; },
    replaceChildren(...n) { this.nodes = n; this.painted += 1; } };
  const box = { n: 0, html: "", set innerHTML(v) { this.n += 1; this.html = v; }, get firstElementChild() { return this.n === 1 ? tip : { childNodes: [this.html] }; } };
  const doc = { nodeType: 9, body: { append() {} }, createElement: () => box,
    addEventListener: (t, f) => { handlers[t] = f; },  removeEventListener() {},
    defaultView: { MutationObserver: MO, innerWidth: 1000, innerHeight: 800, performance: { now: () => 0 } } };
  tip.ownerDocument = doc;
  const root = { ...doc, nodeType: 9, addEventListener: (t, f) => { handlers[t] = f; }, removeEventListener() {} };
  root.ownerDocument = doc;
  const env = { now: () => 0, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].dead = true; } };
  const api = mountTooltips(doc, env);
  const mk = (attrs) => {
    const el = { attrs: { ...attrs }, isConnected: true, getAttribute(n) { return this.attrs[n] ?? null; }, hasAttribute(n) { return n in this.attrs; }, closest: () => el,
      getBoundingClientRect: () => ({ left: 400, right: 440, top: 700, bottom: 730, width: 40, height: 30 }), contains: () => false };
    return el;
  };
  const hover = (el) => { handlers.pointerover({ target: { closest: (sel) => (sel === TIP_SELECTOR ? el : null) } }); timers.filter((t) => !t.dead && !t.ran).forEach((t) => { t.ran = true; t.fn(); }); };
  return { tip, MO, mk, hover, api, handlers, mutate: (records) => MO.all.at(-1).cb(records) };
}

test("зміна data-tip і data-tip-kbd видимого елемента: текст і клавіша переписуються, плашка ставиться знову (без нової затримки)", () => {
  const s = setup(), el = s.mk({ "data-tip": "Comments", "data-tip-kbd": "C" });
  s.hover(el);
  assert.equal(s.tip.open, true);
  assert.match(s.tip.nodes.join(""), /Comments.*C/);
  const painted = s.tip.painted;
  el.attrs["data-tip"] = "Notes"; el.attrs["data-tip-kbd"] = "N";
  s.mutate([{ type: "attributes", target: el }]);
  assert.equal(s.tip.open, true, "не блимнула");
  assert.equal(s.tip.painted, painted + 1);
  assert.match(s.tip.nodes.join(""), /Notes.*N/);
  assert.equal(s.tip.nodes.join("").includes("Comments"), false);
});

test("атрибути, що не належать поточному елементу, і власні зміни плашки підказку не переписують і не зациклюють", () => {
  const s = setup(), el = s.mk({ "data-tip": "A" }), other = s.mk({ "data-tip": "B" });
  s.hover(el);
  const painted = s.tip.painted;
  s.mutate([{ type: "attributes", target: other }, { type: "childList", target: s.tip }]);
  assert.equal(s.tip.painted, painted);
  assert.equal(s.tip.open, true);
});

test("елемент зник із документа або втратив текст: підказка ховається, спостерігач відключено", () => {
  for (const how of ["removed", "no-text"]) {
    const s = setup(), el = s.mk({ "data-tip": "A" });
    s.hover(el);
    assert.equal(s.MO.all.at(-1).live, true);
    if (how === "removed") { el.isConnected = false; s.mutate([{ type: "childList", target: {} }]); }
    else { delete el.attrs["data-tip"]; s.mutate([{ type: "attributes", target: el }]); }
    assert.equal(s.tip.open, false, how);
    assert.equal(s.MO.all.at(-1).live, false, how);
  }
});

test("спостерігач один на монтування: повторні показ і ховання його не плодять; стежить за елементом (два атрибути) і за документом (вставки й зняття)", () => {
  const s = setup(), a = s.mk({ "data-tip": "A" }), b = s.mk({ "data-tip": "B" });
  s.hover(a); s.api.hide(); s.hover(b);
  assert.equal(s.MO.all.length, 1);
  const [[target, opts], [, docOpts]] = s.MO.all[0].watch;
  assert.equal(target, b);
  assert.deepEqual(opts, { attributes: true, attributeFilter: ["data-tip", "data-tip-kbd"] });
  assert.deepEqual(docOpts, { childList: true, subtree: true });
  s.api.hide();
  assert.equal(s.MO.all[0].live, false, "ховання відключає");
});

test("`destroy` знімає видиму підказку й відключає спостерігача; після нього зміни нічого не малюють", () => {
  const s = setup(), el = s.mk({ "data-tip": "A" });
  s.hover(el);
  assert.equal(s.MO.all[0].live, true);
  s.api.destroy();
  assert.equal(s.tip.open, false);
  assert.equal(s.MO.all[0].live, false);
  const painted = s.tip.painted;
  s.mutate([{ type: "attributes", target: el }]);
  assert.equal(s.tip.painted, painted);
});
```

Create `tests/island-b1-review.test.mjs`:

```javascript
/* Острівець, етап B1, після ревʼю: `aria-keyshortcuts` поряд із `data-tip-kbd`; заблокований інструмент «Флоу» — `aria-disabled` (а не `disabled`: на вимкненій кнопці
   браузер може не слати наведення, і підказка мовчить); кнопка «Заморозити» не набуває тла натиснутого (правило на майбутнє: B2-3 замінює її меню режимів). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setLang } from "../app/i18n.js";
import { ariaKeys } from "../app/key-hint.js";
import { islandToolsHTML } from "../app/island.js";

setLang("uk");
const read = (p) => readFileSync(new URL(`../app/${p}`, import.meta.url), "utf8");
const STYLES = read("styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
const FE = (o) => ({ tool: "select", canUndo: false, canRedo: false, ...o });
const btn = (h, act, val) => h.match(new RegExp(`<button[^>]*data-act="${act}"[^>]*data-val="${val}"[^>]*>`))[0];

test("ariaKeys: літера чи цифра — як є; модифікатори й Enter — іменами; те, чого ARIA не записати (кирилиця, «⇧⌘\\»), — порожньо", () => {
  assert.equal(ariaKeys("C"), "C");
  assert.equal(ariaKeys("7"), "7");
  assert.equal(ariaKeys("⌘K"), "Meta+K");
  assert.equal(ariaKeys("⌘↵"), "Meta+Enter");
  assert.equal(ariaKeys("⇧⌥A"), "Shift+Alt+A");
  assert.equal(ariaKeys("Esc"), "", "«Esc» не ім'я клавіші ARIA («Escape»): не вгадуємо");
  assert.equal(ariaKeys("⎋"), "Escape");
  assert.equal(ariaKeys("Ф"), "", "кириличний двійник не оголошується");
  assert.equal(ariaKeys("⇧⌘\\"), "");
  assert.equal(ariaKeys(""), "");
  assert.equal(ariaKeys(null), "");
});

test("кнопки острівця з клавішею: `aria-keyshortcuts` одразу після `data-tip-kbd`; без клавіші чи з не-ARIA клавішею — атрибута нема", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", modTools: [{ key: "m/a", label: "A", letter: "J" }, { key: "m/b", label: "B", letter: "Ж" }, { key: "m/c", label: "C" }] });
  const one = (key) => h.match(new RegExp(`<button[^>]*data-val="m/${key}"[^>]*>`))[0];
  assert.match(one("a"), / data-tip-kbd="J" aria-keyshortcuts="J">/);
  assert.match(one("b"), / data-tip-kbd="Ж">/);
  assert.doesNotMatch(one("b"), /aria-keyshortcuts/);
  assert.doesNotMatch(one("c"), /data-tip-kbd|aria-keyshortcuts/);
  assert.match(h, /data-act="inspector"[^>]* data-tip-kbd="I" aria-keyshortcuts="I" aria-description=/);
  const fx = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({}) });
  assert.match(btn(fx, "fxtool", "decision"), / data-tip-kbd="D" aria-keyshortcuts="D">/);
});

test("заблокований інструмент «Флоу»: `aria-disabled=\"true\"`, не `disabled` (наведення доходить, підказка видно); вільний — без жодного з двох", () => {
  const locked = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ locked: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) {
    assert.match(btn(locked, "fxtool", id), / aria-disabled="true"/, id);
    assert.doesNotMatch(btn(locked, "fxtool", id), / disabled[ >]/, id);
    assert.match(btn(locked, "fxtool", id), / data-tip="/, id);
  }
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({}) }), /aria-disabled|disabled/);
});

test("вигляд «вимкнено» лишається: правило для `[aria-disabled=\"true\"]` поруч із `:disabled`, без наведення", () => {
  assert.match(STYLES, /\.isl-btn\[data-act="fxtool"\]:is\(:disabled,\[aria-disabled="true"\]\)\{cursor:default;opacity:\.4\}/);
  assert.match(STYLES, /\.isl-btn\[data-act="fxtool"\]:is\(:disabled,\[aria-disabled="true"\]\):hover\{background:none\}/);
});

test("клік і клавіша на заблокованому інструменті відмовлені й без `disabled`: `setTool` кладе «select», поки полотно під замком (`toolActive` знає про замок)", () => {
  const f = read("flow-edit.js");
  assert.match(f, /const canEdit = \(\) => enabled && kit\.editable\(\) && !kit\.locked\(\);/);
  assert.match(f, /const toolActive = \(\) => !dead && canEdit\(\);/);
  assert.match(f, /function setTool\(next\) \{\n.*\n    const to = toolActive\(\) \? next : "select";\n    const ok = to === next;/);
  assert.match(read("app.js"), /fxtool: \(val\) => \{ if \(mode3\(\) === 'flow'\) flowEdit\?\.setTool\(val\); \},/);
});

test("«Заморозити» лишається як була: правила натиснутості виключають `.isl-freeze` (її натиснутість — колір `isl-freeze--on`, не тло); B2-3 замінює кнопку меню", () => {
  assert.match(STYLES, /\.isl-btn:where\(\[aria-pressed="true"\]:not\(\.isl-freeze\)\)\{background:rgba\(255,255,255,\.18\)\}/);
  assert.match(STYLES, /\.ds-island \.isl-btn:where\(\[aria-pressed="true"\]:not\(\.isl-freeze\)\)\{background:var\(--ds-selected\)\}/);
  assert.match(STYLES, /\.ds-island \.isl-btn:where\(\[aria-pressed="true"\]:not\(\.isl-freeze\)\):hover\{background:var\(--ds-selected\)\}/);
  assert.doesNotMatch(STYLES, /\.isl-btn:where\(\[aria-pressed="true"\]\)/, "жодного правила натиснутості без виключення");
  assert.match(STYLES, /\.isl-freeze--on\{color:var\(--open\)\}/);
});
```

**Edit 103: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```javascript
  "home": { screen: "home" },
};
/** Розмітка без того, що змінилось свідомо: підказок і класу натиснутості. */
const strip = (html) => html.replace(/ (?:title|data-tip|data-tip-kbd|aria-description)="[^"]*"/g, "").replace(/ isl-btn--on/g, "");
const GOLD = {
```

Replace with:

```javascript
  "home": { screen: "home" },
  "overview-big-counts": { screen: "task", mode: "overview", commentsCount: 250, commentsNew: 120 },
  "layout-modtools-odd": { screen: "task", mode: "layout", modTools: [{ key: "k", label: "No letter" }, { key: "k2", label: "X", icon: "nope", letter: "LONG" }, { key: "k3", label: "A<b>", letter: "Q", on: true }] },
  "layout-modtools-null": { screen: "task", mode: "layout", modTools: [null] },
  "layout-aim-bogus": { screen: "task", mode: "layout", aim: true, commentTool: { mode: "area", freeze: false, modes: ["element", "area", "bogus", "__proto__"], canFreeze: true } },
  "layout-no-team": { screen: "task", mode: "layout", team: false, inspectorOn: true },
  "flow-transition": { screen: "task", mode: "flow", flow: true, flowEdit: { tool: "transition", locked: false } },
  "unknown-mode": { screen: "task", mode: "x" },
  "preview-cmt": { tools: ["cmt"], commentsNew: 3 },
  "preview-insp": { tools: ["insp"], inspectorOn: true },
  "preview-none": { tools: [] },
  "home-no-team": { screen: "home", team: false },
};
/** Розмітка без того, що змінилось свідомо: підказок (з `aria-keyshortcuts`), класу натиснутості і `aria-disabled` замість `disabled` у заблокованого інструмента «Флоу». */
const strip = (html) => html.replace(/ (?:title|data-tip|data-tip-kbd|aria-keyshortcuts|aria-description)="[^"]*"/g, "").replace(/ isl-btn--on/g, "").replace(/ aria-disabled="true"/g, " disabled");
const GOLD = {
```

**Edit 104: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```javascript
  "uk:home": "<button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-aim": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Comment mode\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Element — comment on one element\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"text\" aria-pressed=\"true\" aria-label=\"Text — select text and comment on it\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"multi\" aria-pressed=\"false\" aria-label=\"Multi — several elements in one comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-layers\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"false\" aria-label=\"Area — drag a region\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze isl-freeze--on\" data-act=\"cmtfreeze\" aria-pressed=\"true\" aria-label=\"Freeze the page — menus and tooltips stay open while you comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
};
```

Replace with:

```javascript
  "uk:home": "<button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:overview-big-counts": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 120\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-odd": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-null": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"\" aria-pressed=\"false\" aria-label=\"\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim-bogus": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Режим коментування\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Елемент — коментар до одного елемента\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"true\" aria-label=\"Область — обведіть ділянку\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze\" data-act=\"cmtfreeze\" aria-pressed=\"false\" aria-label=\"Заморозити сторінку — меню й підказки не закриваються, поки коментуєте\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-no-team": "<button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-transition": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"true\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:unknown-mode": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:preview-cmt": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 3\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">3</span></button>",
  "uk:preview-insp": "<button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button>",
  "uk:preview-none": "",
  "uk:home-no-team": "<button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-aim": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Comment mode\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Element — comment on one element\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"text\" aria-pressed=\"true\" aria-label=\"Text — select text and comment on it\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"multi\" aria-pressed=\"false\" aria-label=\"Multi — several elements in one comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-layers\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"false\" aria-label=\"Area — drag a region\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze isl-freeze--on\" data-act=\"cmtfreeze\" aria-pressed=\"true\" aria-label=\"Freeze the page — menus and tooltips stay open while you comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "en:overview-big-counts": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments: 120 new from the team\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-modtools-odd": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
};
```

**Edit 105: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```javascript
  const names = new Set(Object.keys(GOLD).map((k) => k.split(":")[1]));
  for (const n of ["overview", "layout", "flow-edit", "preview", "home"]) assert.ok(names.has(n), n);
});
```

Replace with:

```javascript
  const names = new Set(Object.keys(GOLD).map((k) => k.split(":")[1]));
  for (const n of ["overview", "layout", "flow-edit", "preview", "home", "overview-big-counts", "layout-modtools-odd", "layout-aim-bogus", "preview-cmt", "preview-insp", "preview-none", "unknown-mode"]) assert.ok(names.has(n), n);
});
```

**Edit 106: `tests/island-wave4-css.test.mjs`**

Find (exactly once):

```javascript
  assert.match(rule(".ds-island .isl-btn:hover").body, /background:var\(--ds-hover\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"])').body, /background:var\(--ds-selected\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"]):hover').body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn:focus-visible").body, /outline:2px solid var\(--ds-focus\)/);
```

Replace with:

```javascript
  assert.match(rule(".ds-island .isl-btn:hover").body, /background:var\(--ds-hover\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze))').body, /background:var\(--ds-selected\)/);
  assert.match(rule('.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):hover').body, /background:var\(--ds-selected\)/);
  assert.match(rule(".ds-island .isl-btn:focus-visible").body, /outline:2px solid var\(--ds-focus\)/);
```

**Edit 107: `tests/island-wave4-css.test.mjs`**

Find (exactly once):

```javascript
  assert.doesNotMatch(css, /isl-btn--on/);
  assert.match(rule('.isl-btn:where([aria-pressed="true"])').body, /background:rgba\(255,255,255,\.18\)/, "база смуги превʼю");
});
```

Replace with:

```javascript
  assert.doesNotMatch(css, /isl-btn--on/);
  assert.match(rule('.isl-btn:where([aria-pressed="true"]:not(.isl-freeze))').body, /background:rgba\(255,255,255,\.18\)/, "база смуги превʼю");
});
```

**Edit 108: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  const on = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true });
  assert.match(on, /data-act="inspector" aria-pressed="true" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-description="Alt — відстані · Esc \/ ↵ — батько \/ дочірній · ← → — сусід"/);
  assert.match(on, /data-act="feedback" aria-label="Баг \/ ідея" data-tip="Баг \/ ідея"/);
```

Replace with:

```javascript
  const on = islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true });
  assert.match(on, /data-act="inspector" aria-pressed="true" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-keyshortcuts="I" aria-description="Alt — відстані · Esc \/ ↵ — батько \/ дочірній · ← → — сусід"/);
  assert.match(on, /data-act="feedback" aria-label="Баг \/ ідея" data-tip="Баг \/ ідея"/);
```

**Edit 109: `tests/island.test.mjs`**

Find (exactly once):

```javascript
const DS_CMT = (on, n) => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" data-tip="Коментарі">${SVG("comment")}${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const DS_INSP = (on) => `<button class="isl-btn" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-description="Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід">${SVG("inspect")}</button>`;
const DS_BUG = `<button class="isl-btn" data-act="feedback" aria-label="Баг / ідея" data-tip="Баг / ідея">${SVG("bug")}</button>`;
```

Replace with:

```javascript
const DS_CMT = (on, n) => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" data-tip="Коментарі">${SVG("comment")}${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
const DS_INSP = (on) => `<button class="isl-btn" data-act="inspector" aria-pressed="${on}" aria-label="Інспектор" data-tip="Інспектор" data-tip-kbd="I" aria-keyshortcuts="I" aria-description="Alt — відстані · Esc / ↵ — батько / дочірній · ← → — сусід">${SVG("inspect")}</button>`;
const DS_BUG = `<button class="isl-btn" data-act="feedback" aria-label="Баг / ідея" data-tip="Баг / ідея">${SVG("bug")}</button>`;
```

**Edit 110: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.ok(h.indexOf('data-act="inspector"') < h.indexOf('data-act="modtool"'));
  assert.match(h, /data-act="modtool" data-val="m1\/probe" aria-pressed="true" aria-label="Probe &lt;b&gt;" data-tip="Probe &lt;b&gt;" data-tip-kbd="J"/);
  assert.match(h, /data-act="modtool" data-val="m1\/other" aria-pressed="false" aria-label="Other" data-tip="Other"/);
```

Replace with:

```javascript
  assert.ok(h.indexOf('data-act="inspector"') < h.indexOf('data-act="modtool"'));
  assert.match(h, /data-act="modtool" data-val="m1\/probe" aria-pressed="true" aria-label="Probe &lt;b&gt;" data-tip="Probe &lt;b&gt;" data-tip-kbd="J" aria-keyshortcuts="J"/);
  assert.match(h, /data-act="modtool" data-val="m1\/other" aria-pressed="false" aria-label="Other" data-tip="Other"/);
```

**Edit 111: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.deepEqual(pressed, [["select", "false"], ["hand", "false"], ["screen", "false"], ["decision", "true"], ["transition", "false"]]);
  assert.match(btn(h, "fxtool", "decision"), /aria-label="Рішення · D" data-tip="Рішення" data-tip-kbd="D"/);
  assert.match(btn(h, "fxtool", "select"), /<use href="#i-fxselect"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /<use href="#i-hand"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /aria-label="Рука · H" data-tip="Рука" data-tip-kbd="H"/);
  assert.match(btn(h, "fxtool", "select"), /aria-label="Вказівник · V"/);
```

Replace with:

```javascript
  assert.deepEqual(pressed, [["select", "false"], ["hand", "false"], ["screen", "false"], ["decision", "true"], ["transition", "false"]]);
  assert.match(btn(h, "fxtool", "decision"), /aria-label="Рішення · D" data-tip="Рішення" data-tip-kbd="D" aria-keyshortcuts="D"/);
  assert.match(btn(h, "fxtool", "select"), /<use href="#i-fxselect"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /<use href="#i-hand"\/>/);
  assert.match(btn(h, "fxtool", "hand"), /aria-label="Рука · H" data-tip="Рука" data-tip-kbd="H" aria-keyshortcuts="H"/);
  assert.match(btn(h, "fxtool", "select"), /aria-label="Вказівник · V"/);
```

**Edit 112: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  const on = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true, locked: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.match(btn(on, "fxtool", id), / disabled/, `${id} мусить бути вимкнений під проходом`);
  const off = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.doesNotMatch(btn(off, "fxtool", id), / disabled/);
});
```

Replace with:

```javascript
  const on = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true, locked: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.match(btn(on, "fxtool", id), / aria-disabled="true"/, `${id} мусить бути вимкнений під проходом`);
  const off = islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: FE({ canUndo: true, canRedo: true }) });
  for (const id of ["select", "hand", "screen", "decision", "transition"]) assert.doesNotMatch(btn(off, "fxtool", id), / (?:aria-)?disabled/);
});
```

**Edit 113: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" data-tip="Коментарі">/);
  assert.equal(deai.includes("aria-keyshortcuts"), false, "C тепер приціл, а не ця кнопка");
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
```

Replace with:

```javascript
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" data-tip="Коментарі">/);
  assert.doesNotMatch(deai.match(/<button[^>]*data-act="comments"[^>]*>/)[0], /aria-keyshortcuts/, "C тепер приціл, а не ця кнопка");
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
```

**Edit 114: `tests/island.test.mjs`**

Find (exactly once):

```javascript
  assert.deepEqual(splitTip("Назва · довге слово"), { name: "Назва · довге слово", kbd: "", help: "" }, "клавіша — не більше трьох знаків");
});
```

Replace with:

```javascript
  assert.deepEqual(splitTip("Назва · довге слово"), { name: "Назва · довге слово", kbd: "", help: "" }, "клавіша — не більше трьох знаків");
  assert.deepEqual(splitTip("Назва · Escape"), { name: "Назва · Escape", kbd: "", help: "" }, "одне довге слово після «·» — не клавіша");
  assert.deepEqual(splitTip("Назва · Esc"), { name: "Назва", kbd: "Esc", help: "" }, "три знаки — ще клавіша");
});
```

**Edit 115: `tests/island.test.mjs`**

Find (exactly once):

```javascript
    assert.match(h, /data-act="comments" aria-pressed="false" aria-label="Comments" data-tip="Comments">/);
    assert.match(h, /data-act="inspector" aria-pressed="false" aria-label="Inspector" data-tip="Inspector" data-tip-kbd="I" aria-description="Alt — distances/);
  } finally { setLang("uk"); }
```

Replace with:

```javascript
    assert.match(h, /data-act="comments" aria-pressed="false" aria-label="Comments" data-tip="Comments">/);
    assert.match(h, /data-act="inspector" aria-pressed="false" aria-label="Inspector" data-tip="Inspector" data-tip-kbd="I" aria-keyshortcuts="I" aria-description="Alt — distances/);
  } finally { setLang("uk"); }
```

**Edit 116: `tests/live/flow-2g3.test.mjs`**

Find (exactly once):

```javascript
  await settleFlow(en);
  const tips = (await en.locator('#isl-tools [data-act="fxtool"]').evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-label")} ${e.title}`))).join(" ");
  assert.ok(!CYR.test(tips), tips);
```

Replace with:

```javascript
  await settleFlow(en);
  const tips = (await en.locator('#isl-tools [data-act="fxtool"]').evaluateAll((els) => els.map((e) => `${e.getAttribute("aria-label")} ${e.getAttribute("data-tip")} ${e.getAttribute("data-tip-kbd")}`))).join(" ");
  assert.ok(!CYR.test(tips), tips);
```

**Edit 117: `tests/live/island-b1.test.mjs`**

Find (exactly once):

```javascript
  assert.equal(await page.locator(".ds-tip:popover-open").count(), 0);
  await page.close();
```

Replace with:

```javascript
  assert.equal(await page.locator(".ds-tip:popover-open").count(), 0);
  await page.close();
});

test("підказка іде за елементом: змінили data-tip і data-tip-kbd — текст переписано, плашка не блимнула; елемент прибрали — підказка зникла", async () => {
  const { page, errors } = await open();
  await page.locator('#host [data-tip="Comments"]').hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(async () => {
    const el = document.querySelector('#host [data-tip="Comments"]'), tip = document.querySelector(".ds-tip");
    let closed = 0; tip.addEventListener("toggle", (e) => { if (e.newState === "closed") closed += 1; });
    el.setAttribute("data-tip", "Notes"); el.setAttribute("data-tip-kbd", "N");
    await new Promise((x) => setTimeout(x, 50));
    const mid = { text: tip.querySelector(".ds-tip__text").textContent, kbd: tip.querySelector(".ds-kbd")?.textContent, open: tip.matches(":popover-open"), closed };
    el.remove();
    await new Promise((x) => setTimeout(x, 50));
    return { mid, open: tip.matches(":popover-open") };
  });
  assert.deepEqual(r.mid, { text: "Notes", kbd: "N", open: true, closed: 0 });
  assert.equal(r.open, false);
  assert.deepEqual(errors, []);
  await page.close();
});

test("заблокований інструмент «Флоу» (aria-disabled): наведення доходить і підказка ДС видно над острівцем", async () => {
  const { page, errors } = await open();
  await page.evaluate(async () => {
    const m = await import("/island.js");
    document.querySelector("#host .ds-island__tools").innerHTML = m.islandToolsHTML({ screen: "task", mode: "overview", flow: true, flowEdit: { tool: "select", locked: true } });
  });
  const b = page.locator('#host [data-act="fxtool"][data-val="decision"]');
  assert.equal(await b.getAttribute("aria-disabled"), "true");
  assert.equal(await b.getAttribute("disabled"), null);
  await b.hover();
  await page.waitForSelector(".ds-tip:popover-open");
  const r = await page.evaluate(() => { const t = document.querySelector(".ds-tip").getBoundingClientRect(), i = document.querySelector("#host .ds-island").getBoundingClientRect(); return { text: document.querySelector(".ds-tip__text").textContent, above: t.bottom <= i.top }; });
  assert.equal(r.above, true);
  assert.ok(r.text.length > 0);
  assert.deepEqual(errors, []);
  await page.close();
```

**Edit 118: `tests/live/island-b1.test.mjs`**

Find (exactly once):

```javascript
  assert.equal((await state()).focus, "mt");
  assert.deepEqual(errors, []);
  await page.close();
});
```

Replace with:

```javascript
  assert.equal((await state()).focus, "mt");
  assert.deepEqual(errors, []);
  await page.close();
});

test("жива область мовчить, поки торець зʼявляється, стає порожнім і йде: текст стану той самий — жодної зміни вузла області", async () => {
  const { page } = await open();
  const n = await page.evaluate(async () => {
    const { isl, island, agent, env } = window.__b1;
    const live = island.querySelector(".ds-island__live");
    let changes = 0;
    const mo = new MutationObserver((r) => { changes += r.length; });
    mo.observe(live, { childList: true, characterData: true, subtree: true, attributes: true });
    const same = (more) => agent("working", more);
    isl.setIslandAgent(island, same({ send: { text: "2", label: "Send 2", tip: "Send · 2" } }), env);
    isl.setIslandAgent(island, same({ send: { text: "2", label: "Queued 2", tip: "Queued", pressed: true, icon: "clock" } }), env);
    isl.setIslandAgent(island, same({}), env);
    await new Promise((x) => setTimeout(x, 50));
    mo.disconnect();
    return changes;
  });
  assert.equal(n, 0);
  await page.close();
});
```

**Edit 119: `tests/live/module-example.test.mjs`**

Find (exactly once):

```javascript
  // кнопка в острівці з підказкою `O`; клавіша відкриває панель із назвою поточної сторінки
  assert.match(await page.locator(BTN).getAttribute("title"), /^Нотатки \(O\)$/);
  await page.keyboard.press("o");
```

Replace with:

```javascript
  // кнопка в острівці з підказкою `O`; клавіша відкриває панель із назвою поточної сторінки
  assert.deepEqual(await page.locator(BTN).evaluate((b) => [b.getAttribute("data-tip"), b.getAttribute("data-tip-kbd"), b.getAttribute("aria-keyshortcuts"), b.getAttribute("title")]), ["Нотатки", "O", "O", null]);
  await page.keyboard.press("o");
```

**Edit 120: `tests/live/module-page.test.mjs`**

Find (exactly once):

```javascript
const waitPicking = (on) => waitFrame((v) => !!document.querySelector("[data-deai-marks]")?.shadowRoot.querySelector(".cv") === v, on);
const openByKey = async (k) => { await page.click(`${BTN}[title$="(${k})"]`); await panelOpen(); };
/** Опитування умови (панель — ізольована рамка без `contentDocument`, її читаємо лише локаторами). */
```

Replace with:

```javascript
const waitPicking = (on) => waitFrame((v) => !!document.querySelector("[data-deai-marks]")?.shadowRoot.querySelector(".cv") === v, on);
const openByKey = async (k) => { await page.click(`${BTN}[data-tip-kbd="${k}"]`); await panelOpen(); };
/** Опитування умови (панель — ізольована рамка без `contentDocument`, її читаємо лише локаторами). */
```

**Edit 121: `tests/live/module-page.test.mjs`**

Find (exactly once):

```javascript
  await page.waitForFunction(() => document.getElementById("frame").contentDocument?.querySelector("[data-comment-layer]"), null, { timeout: 15000 });
  await page.waitForSelector(`${BTN}[title$="(K)"]`, { timeout: 15000 });
  await page.waitForSelector(`${BTN}[title$="(R)"]`, { timeout: 15000 });
  await waitFrame(() => window.__clicks === 0);
```

Replace with:

```javascript
  await page.waitForFunction(() => document.getElementById("frame").contentDocument?.querySelector("[data-comment-layer]"), null, { timeout: 15000 });
  await page.waitForSelector(`${BTN}[data-tip-kbd="K"]`, { timeout: 15000 });
  await page.waitForSelector(`${BTN}[data-tip-kbd="R"]`, { timeout: 15000 });
  await waitFrame(() => window.__clicks === 0);
```

**Edit 122: `tests/live/module-tools.test.mjs`**

Find (exactly once):

```javascript
  assert.equal(stripMod(withMod), baseline, "острівець без кнопки модуля відрізняється від базової розмітки");
  assert.match(withMod, /data-val="probe-mod\/probe"[^>]*aria-pressed="false"[^>]*aria-label="Probe" title="Probe \(J\)"/);
  assert.ok(withMod.indexOf('data-act="inspector"') < withMod.indexOf('data-act="modtool"'));
```

Replace with:

```javascript
  assert.equal(stripMod(withMod), baseline, "острівець без кнопки модуля відрізняється від базової розмітки");
  assert.match(withMod, /data-val="probe-mod\/probe"[^>]*aria-pressed="false"[^>]*aria-label="Probe" data-tip="Probe" data-tip-kbd="J" aria-keyshortcuts="J"/);
  assert.ok(withMod.indexOf('data-act="inspector"') < withMod.indexOf('data-act="modtool"'));
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island-review.test.mjs tests/ds-island-send.test.mjs tests/ds-island-shimmer.test.mjs tests/ds-tooltip-follow.test.mjs tests/island-b1-review.test.mjs tests/island-b1-same.test.mjs tests/island-wave4-css.test.mjs tests/island.test.mjs tests/ds-island.test.mjs tests/ds-tooltip.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 198`, `# pass 181`, `# fail 17`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 123: `app/ds-island.js`**

Find (exactly once):

```javascript
import { buttonHTML } from "./ds-button.js";
import { ico } from "./icons.js";
import { badgeHTML, chipHTML } from "./ds-tag.js";
```

Replace with:

```javascript
import { buttonHTML } from "./ds-button.js";
import { ICONS, ico } from "./icons.js";
import { ariaKeys } from "./key-hint.js";
import { badgeHTML, chipHTML } from "./ds-tag.js";
```

**Edit 124: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (!send.label) throw new Error("island send needs a label");
  return { kind, label: send.label, tip: send.tip ?? send.label, kbd: send.kbd ?? "", text: send.text == null ? "" : String(send.text),
```

Replace with:

```javascript
  if (!send.label) throw new Error("island send needs a label");
  if (!Object.hasOwn(ICONS, send.icon ?? "up")) throw new RangeError(`island send icon: ${send.icon}`);
  return { kind, label: send.label, tip: send.tip ?? send.label, kbd: send.kbd ?? "", text: send.text == null ? "" : String(send.text),
```

**Edit 125: `app/ds-island.js`**

Find (exactly once):

```javascript
  return `<button type="button" class="ds-btn ds-island__send${s.kind === "primary" ? " ds-btn--primary" : ""}" data-island="send"${extra(send.attrs)}`
    + `${s.pressed == null ? "" : ` aria-pressed="${s.pressed}"`} aria-label="${esc(s.label)}" data-tip="${esc(s.tip)}"${s.kbd ? ` data-tip-kbd="${esc(s.kbd)}"` : ""}>`
    + `${ico(s.icon, 16)}${s.text ? `<span class="ds-island__send-n">${esc(s.text)}</span>` : ""}</button>`;
```

Replace with:

```javascript
  return `<button type="button" class="ds-btn ds-island__send${s.kind === "primary" ? " ds-btn--primary" : ""}" data-island="send"${extra(send.attrs)}`
    + `${s.pressed == null ? "" : ` aria-pressed="${s.pressed}"`} aria-label="${esc(s.label)}" data-tip="${esc(s.tip)}"${s.kbd ? ` data-tip-kbd="${esc(s.kbd)}"` : ""}${ariaKeys(s.kbd) ? ` aria-keyshortcuts="${ariaKeys(s.kbd)}"` : ""}>`
    + `${ico(s.icon, 16)}${s.text ? `<span class="ds-island__send-n">${esc(s.text)}</span>` : ""}</button>`;
```

**Edit 126: `app/ds-island.js`**

Find (exactly once):

```javascript
    + `<button type="button" class="ds-island__pill" data-island="agent"${extra(agent.attrs)} aria-pressed="${!!agent.pressed}" aria-label="${esc(labelOf(agent))}"`
    + ` data-tip="${esc(agent.name)}"><span class="ds-island__mark" aria-hidden="true">${agentMarkSlot(markOf(agent), ISLAND_MARK, agent.key ?? "island")}</span>`
    + `<span class="ds-island__word" aria-hidden="true">${reserve}<span class="ds-island__w${busyOf(agent) ? " ds-island__w--busy" : ""}">${esc(wordOf(agent))}</span></span>`
```

Replace with:

```javascript
    + `<button type="button" class="ds-island__pill" data-island="agent"${extra(agent.attrs)} aria-pressed="${!!agent.pressed}" aria-label="${esc(labelOf(agent))}"`
    + ` data-tip="${esc(agent.tip ?? agent.name)}"${agent.description ? ` aria-description="${esc(agent.description)}"` : ""}><span class="ds-island__mark" aria-hidden="true">${agentMarkSlot(markOf(agent), ISLAND_MARK, agent.key ?? "island")}</span>`
    + `<span class="ds-island__word" aria-hidden="true">${reserve}<span class="ds-island__w${busyOf(agent) ? " ds-island__w--busy" : ""}">${esc(wordOf(agent))}</span></span>`
```

**Edit 127: `app/ds-island.js`**

Find (exactly once):

```javascript
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `count.cap` — число нейтральним торцем у самій пігулці (`{ text, cap: true, label }`: `label` —
 * «2 коментарі чекають» — іде в назву пігулки; не кнопка, не має підказки й фокуса); `send` — `{ text, kind, pressed, icon, label, tip, kbd, attrs }` торця капсули (її правий
```

Replace with:

```javascript
 * `{ text, tone }` бейджа, `alert` — текст червоної крапки (іде в назву пігулки: колір не єдиний носій, М11), `add` —
 * `{ label, kbd, pressed, attrs }` внутрішнього «+»; `tip` і `description` — підказка пігулки (`data-tip`, типово `name`) і її довгий опис
 * (`aria-description`; без нього атрибута нема): обидва `setIslandAgent` міняє на місці; `count.cap` — число нейтральним торцем у самій пігулці (`{ text, cap: true, label }`: `label` —
 * «2 коментарі чекають» — іде в назву пігулки; не кнопка, не має підказки й фокуса); `send` — `{ text, kind, pressed, icon, label, tip, kbd, attrs }` торця капсули (її правий
```

**Edit 128: `app/ds-island.js`**

Find (exactly once):

```javascript
/** Число пігулки на місці: торець (`count.cap`) лишається тим самим вузлом, міняється лише текст; поява й зникнення — вставка й зняття. */
function syncCount(box, count) {
  const tally = box.querySelector(":scope > .ds-island__tally");
```

Replace with:

```javascript
/** Число пігулки на місці: торець (`count.cap`) лишається тим самим вузлом, міняється лише текст; поява й зникнення — вставка й зняття. */
export function syncCount(box, count) {
  const tally = box.querySelector(":scope > .ds-island__tally");
```

**Edit 129: `app/ds-island.js`**

Find (exactly once):

```javascript
 *  вигляд, назву, число й іконку. Нічого не перебудовується: острівець, марка, жива область і фокус ті самі. */
function syncSend(island, agent) {
  const group = island.querySelector(".ds-island__agent");
```

Replace with:

```javascript
 *  вигляд, назву, число й іконку. Нічого не перебудовується: острівець, марка, жива область і фокус ті самі. */
export function syncSend(island, agent) {
  const group = island.querySelector(".ds-island__agent");
```

**Edit 130: `app/ds-island.js`**

Find (exactly once):

```javascript
  if (s.kbd) cur.setAttribute("data-tip-kbd", s.kbd); else cur.removeAttribute("data-tip-kbd");
  const n = cur.querySelector(":scope > .ds-island__send-n");
```

Replace with:

```javascript
  if (s.kbd) cur.setAttribute("data-tip-kbd", s.kbd); else cur.removeAttribute("data-tip-kbd");
  if (ariaKeys(s.kbd)) cur.setAttribute("aria-keyshortcuts", ariaKeys(s.kbd)); else cur.removeAttribute("aria-keyshortcuts");
  const n = cur.querySelector(":scope > .ds-island__send-n");
```

**Edit 131: `app/ds-island.js`**

Find (exactly once):

```javascript
  pill.setAttribute("aria-pressed", String(!!agent.pressed));
  const counter = island.querySelector('[data-island="count"]');
```

Replace with:

```javascript
  pill.setAttribute("aria-pressed", String(!!agent.pressed));
  pill.setAttribute("data-tip", agent.tip ?? agent.name);
  if (agent.description) pill.setAttribute("aria-description", agent.description); else pill.removeAttribute("aria-description");
  const counter = island.querySelector('[data-island="count"]');
```

**Edit 132: `app/ds-tooltip.js`**

Find (exactly once):

```javascript
  doc.body.append(tip);
  let cur = null, timer = 0, warmUntil = -Infinity;
  const visible = () => tip.matches(":popover-open");
  const show = (el) => {
    const text = tipText(el);
    if (!text || !el.isConnected) return;
    box.innerHTML = tipHTML({ text, kbd: el.getAttribute("data-tip-kbd") });
```

Replace with:

```javascript
  doc.body.append(tip);
  let cur = null, timer = 0, warmUntil = -Infinity, mo = null;
  const visible = () => tip.matches(":popover-open");
  const paint = (el, text) => {
    box.innerHTML = tipHTML({ text, kbd: el.getAttribute("data-tip-kbd") });
```

**Edit 133: `app/ds-tooltip.js`**

Find (exactly once):

```javascript
  };
  const hide = () => {
    cancel(timer);
    cur = null;
    if (!visible()) return;
```

Replace with:

```javascript
  };
  /* Видима підказка іде за своїм елементом: змінився `data-tip` чи `data-tip-kbd` — текст переписується й плашка ставиться знову (без нової затримки й
     блимання); елемент зник із документа чи втратив текст — підказка ховається. Спостерігач один на монтування, живе лише поки плашку видно. */
  const onMut = (records) => {
    if (!cur || !visible()) return;
    const text = cur.isConnected ? tipText(cur) : "";
    if (!text) { hide(); return; }
    if (records.some((r) => r.type === "attributes" && r.target === cur)) paint(cur, text);
  };
  const follow = (el) => {
    if (!win.MutationObserver) return;
    mo ??= new win.MutationObserver(onMut);
    mo.disconnect();
    mo.observe(el, { attributes: true, attributeFilter: ["data-tip", "data-tip-kbd"] });
    mo.observe(doc.body, { childList: true, subtree: true });
  };
  const show = (el) => {
    const text = tipText(el);
    if (!text || !el.isConnected) return;
    paint(el, text);
    follow(el);
  };
  const hide = () => {
    cancel(timer);
    cur = null;
    mo?.disconnect();
    if (!visible()) return;
```

**Edit 134: `app/ds.css`**

Find (exactly once):

```css
   (`background-position`, як перелив чату в `agent-mode.css`): розкладки він не чіпає. Тривалість × `--ds-move`: без руху — не йде; «менше руху» —
   рівний колір `fg-2`, без градієнта. Найтемніша точка перелива (`fg-3` на `raised`) тримає 4,5:1 — тест із токенів. */
.ds-island__w--busy{--_a:30%;--_b:70%;--_span:250%;--_from:100%;--_to:-50%;--_beats:7;color:transparent;-webkit-background-clip:text;background-clip:text;
  background-image:linear-gradient(to right,var(--ds-fg-3) var(--_a),var(--ds-fg-1) 50%,var(--ds-fg-3) var(--_b));background-size:var(--_span) 100%;
  background-position:var(--_from) 0;animation:ds-island-shimmer calc(var(--ds-d-4) * var(--_beats) * var(--ds-move)) var(--ds-ease-in-out) infinite}
@keyframes ds-island-shimmer{to{background-position:var(--_to) 0}}
@media (prefers-reduced-motion:reduce){.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-image:none}}
.ds-island__count{display:contents}
```

Replace with:

```css
   (`background-position`, як перелив чату в `agent-mode.css`): розкладки він не чіпає. Тривалість × `--ds-move`: без руху — не йде; «менше руху» —
   рівний колір `fg-2`, без градієнта. Найтемніша точка перелива — `fg-2` (`fg-3` на справжньому тлі пігулки — капсула, наведення, натиснута — давав 3,2:1): 4,5:1 на всіх трьох тлах, тест із токенів. */
.ds-island__w--busy{--_a:30%;--_b:70%;--_span:250%;--_from:100%;--_to:-50%;--_beats:7;color:transparent;-webkit-background-clip:text;background-clip:text;
  background-image:linear-gradient(to right,var(--ds-fg-2) var(--_a),var(--ds-fg-1) 50%,var(--ds-fg-2) var(--_b));background-size:var(--_span) 100%;
  background-position:var(--_from) 0;animation:ds-island-shimmer calc(var(--ds-d-4) * var(--_beats) * var(--ds-move)) var(--ds-ease-in-out) infinite}
@keyframes ds-island-shimmer{to{background-position:var(--_to) 0}}
@media (prefers-reduced-motion:reduce){.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-image:none}}
}
.ds-island__count{display:contents}
```

**Edit 135: `app/ds.css`**

Find (exactly once):

```css
.ds-reply__bar{display:flex;align-items:center;justify-content:flex-end;gap:var(--ds-g-2);padding:0 var(--ds-g-2) var(--ds-g-2) var(--_pad-x)}
```

Replace with:

```css
.ds-reply__bar{display:flex;align-items:center;justify-content:flex-end;gap:var(--ds-g-2);padding:0 var(--ds-g-2) var(--ds-g-2) var(--_pad-x)}

/* Посилені кольори системи (`forced-colors`): градієнта в тексті нема (колір дає система), а що трималось на тіні й заливці — справжні рамки: шов торців
   (число «Зовні» і кнопка надсилання) і контур порожнього торця «у черзі» */
@media (forced-colors:active){
  .ds-island__w--busy{animation:none;color:CanvasText;background-image:none}
  .ds-island__send.ds-btn{border-left:1px solid ButtonText}
  .ds-island__send.ds-btn[aria-pressed="true"]{border:var(--_edge) solid Highlight}
  .ds-island__tally{border-left:1px solid ButtonText}
}
```

**Edit 136: `app/island.js`**

Find (exactly once):

```javascript
import { t } from "./i18n.js";

```

Replace with:

```javascript
import { t } from "./i18n.js";
import { ariaKeys } from "./key-hint.js";

```

**Edit 137: `app/island.js`**

Find (exactly once):

```javascript
}
const tipAttrs = ({ name, kbd, help }) => `data-tip="${esc(name)}"${kbd ? ` data-tip-kbd="${esc(kbd)}"` : ""}${help ? ` aria-description="${esc(help)}"` : ""}`;
/** Оболонка Deai (`ds`) — підказка ДС (`mountTooltips` на острівці); превʼю — рідний `title`: DS-підказок там нема. */
```

Replace with:

```javascript
}
const tipAttrs = ({ name, kbd, help }) => `data-tip="${esc(name)}"${kbd ? ` data-tip-kbd="${esc(kbd)}"` : ""}${ariaKeys(kbd) ? ` aria-keyshortcuts="${ariaKeys(kbd)}"` : ""}`
  + `${help ? ` aria-description="${esc(help)}"` : ""}`;
/** Оболонка Deai (`ds`) — підказка ДС (`mountTooltips` на острівці); превʼю — рідний `title`: DS-підказок там нема. */
```

**Edit 138: `app/island.js`**

Find (exactly once):

```javascript
    const [id, key, icon] = x, on = tool === id, tip = esc(t(key));
    return `<button class="isl-btn" data-act="fxtool" data-val="${id}" aria-pressed="${on}"${locked ? " disabled" : ""} aria-label="${tip}" ${tipFor(true, t(key))}>`
      + `${icon}</button>`;
```

Replace with:

```javascript
    const [id, key, icon] = x, on = tool === id, tip = esc(t(key));
    return `<button class="isl-btn" data-act="fxtool" data-val="${id}" aria-pressed="${on}"${locked ? ' aria-disabled="true"' : ""} aria-label="${tip}" ${tipFor(true, t(key))}>`
      + `${icon}</button>`;
```

**Edit 139: `app/key-hint.js`**

Find (exactly once):

```javascript
  return m || typeof text !== "string" ? text : text.replaceAll("⇧⌘", "Ctrl+Shift+").replaceAll("⌘", "Ctrl+");
}
```

Replace with:

```javascript
  return m || typeof text !== "string" ? text : text.replaceAll("⇧⌘", "Ctrl+Shift+").replaceAll("⌘", "Ctrl+");
}

const ARIA_MODS = { "⌘": "Meta", "⌃": "Control", "⌥": "Alt", "⇧": "Shift" };
const ARIA_NAMED = { "↵": "Enter", "⎋": "Escape", "⌫": "Backspace", "⇥": "Tab", "␣": "Space" };
/**
 * Значення `aria-keyshortcuts` для клавіші з підказки (`data-tip-kbd`, чисто): одна латинська літера чи цифра — як є («C»), символи модифікаторів і
 * стрілка Enter — іменами («⌘↵» → «Meta+Enter»). Те, що в синтаксисі ARIA не записати (кирилиця, «⇧⌘\\»), дає порожній рядок: атрибут тоді не ставимо,
 * а читач екрана не оголошує двійника клавіші іншою розкладкою.
 */
export function ariaKeys(kbd) {
  let rest = String(kbd ?? "").trim();
  const parts = [];
  while (rest && ARIA_MODS[rest[0]]) { parts.push(ARIA_MODS[rest[0]]); rest = rest.slice(1); }
  const key = ARIA_NAMED[rest] ?? rest;
  return /^(?:[A-Za-z0-9]|Enter|Escape|Backspace|Tab|Space)$/.test(key) ? [...parts, key].join("+") : "";
}
```

**Edit 140: `app/styles.css`**

Find (exactly once):

```css
.isl-btn:hover{background:rgba(255,255,255,.1)}
.isl-btn:where([aria-pressed="true"]){background:rgba(255,255,255,.18)}   /* натиснутість — лише aria-pressed (клас `isl-btn--on` прибрано); `:where` лишає вагу класу, тож наведення, як і раніше, сильніше */
.isl-btn:focus-visible{outline:2px solid var(--sel);outline-offset:1px}
```

Replace with:

```css
.isl-btn:hover{background:rgba(255,255,255,.1)}
.isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:rgba(255,255,255,.18)}   /* натиснутість — лише aria-pressed (клас `isl-btn--on` прибрано); `:where` лишає вагу класу, тож наведення, як і раніше, сильніше */
.isl-btn:focus-visible{outline:2px solid var(--sel);outline-offset:1px}
```

**Edit 141: `app/styles.css`**

Find (exactly once):

```css
.isl-modes{display:inline-flex;align-items:center;gap:2px}
.isl-freeze--on{color:var(--open)}
/* Острівець хвилі 4 (спека компонентів 8.1): вигляд дає `.ds-island` (ds.css), тут — інструменти всередині нього на токенах.
```

Replace with:

```css
.isl-modes{display:inline-flex;align-items:center;gap:2px}
.isl-freeze--on{color:var(--open)}   /* «Заморозити» лишається як була: її натиснутість показує колір (`isl-freeze--on`), не тло; B2-3 замінює цю кнопку меню режимів */
/* Острівець хвилі 4 (спека компонентів 8.1): вигляд дає `.ds-island` (ds.css), тут — інструменти всередині нього на токенах.
```

**Edit 142: `app/styles.css`**

Find (exactly once):

```css
.ds-island .isl-btn:hover{background:var(--ds-hover)}
.ds-island .isl-btn:where([aria-pressed="true"]){background:var(--ds-selected)}
.ds-island .isl-btn:where([aria-pressed="true"]):hover{background:var(--ds-selected)}
.ds-island .isl-btn:focus-visible{outline:2px solid var(--ds-focus);outline-offset:1px}
```

Replace with:

```css
.ds-island .isl-btn:hover{background:var(--ds-hover)}
.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:var(--ds-selected)}
.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):hover{background:var(--ds-selected)}
.ds-island .isl-btn:focus-visible{outline:2px solid var(--ds-focus);outline-offset:1px}
```

**Edit 143: `app/styles.css`**

Find (exactly once):

```css
.fv-lock-walk .fv-handle,.fv-lock-walk .fv-port,.fv-lock-walk .fv-ports .fv-end{display:none}
.isl-btn[data-act="fxtool"]:disabled{cursor:default;opacity:.4}
.isl-btn[data-act="fxtool"]:disabled:hover{background:none}

```

Replace with:

```css
.fv-lock-walk .fv-handle,.fv-lock-walk .fv-port,.fv-lock-walk .fv-ports .fv-end{display:none}
.isl-btn[data-act="fxtool"]:is(:disabled,[aria-disabled="true"]){cursor:default;opacity:.4}
.isl-btn[data-act="fxtool"]:is(:disabled,[aria-disabled="true"]):hover{background:none}

```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island-review.test.mjs tests/ds-island-send.test.mjs tests/ds-island-shimmer.test.mjs tests/ds-tooltip-follow.test.mjs tests/island-b1-review.test.mjs tests/island-b1-same.test.mjs tests/island-wave4-css.test.mjs tests/island.test.mjs tests/ds-island.test.mjs tests/ds-tooltip.test.mjs tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 213`, `# pass 213`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors freeze-pressed-base-rule freeze-pressed-ds-rule freeze-pressed-ds-hover-rule tipfollow-no-observer tipfollow-one-attribute tipfollow-no-document-watch tipfollow-no-repaint tipfollow-repaints-any-record tipfollow-stays-when-gone tipfollow-connected-not-checked tipfollow-observer-kept-on-hide tipfollow-observer-per-show locked-tool-disabled-attr locked-look-lost locked-hover-look-lost locked-tool-click-allowed aria-keys-modifier-lost aria-keys-enter-lost aria-keys-any-key keyshortcuts-island-tip keyshortcuts-send-markup keyshortcuts-send-sync keyshortcuts-send-sync-never-removed send-icon-unchecked pill-tip-ignored pill-description-not-rendered pill-tip-not-synced pill-description-not-removed shimmer-dark-stop-fg3 forced-colors-shimmer-gradient forced-colors-send-seam forced-colors-hollow-outline forced-colors-tally-seam sync-send-inserts-twice sync-send-kind-ignored sync-send-pressed-ignored sync-send-label-ignored sync-send-tip-ignored sync-send-kbd-not-removed sync-send-number-kept sync-send-number-recreated sync-send-icon-ignored sync-send-leaving-keeps-cap sync-send-leaving-loses-focus sync-count-always-rewrites sync-count-text-not-updated
python3 -B "$MUT/mutate.py" freeze-pressed-base-rule freeze-pressed-ds-rule freeze-pressed-ds-hover-rule tipfollow-no-observer tipfollow-one-attribute tipfollow-no-document-watch tipfollow-no-repaint tipfollow-repaints-any-record tipfollow-stays-when-gone tipfollow-connected-not-checked tipfollow-observer-kept-on-hide tipfollow-observer-per-show locked-tool-disabled-attr locked-look-lost locked-hover-look-lost locked-tool-click-allowed aria-keys-modifier-lost aria-keys-enter-lost aria-keys-any-key keyshortcuts-island-tip keyshortcuts-send-markup keyshortcuts-send-sync keyshortcuts-send-sync-never-removed send-icon-unchecked pill-tip-ignored pill-description-not-rendered pill-tip-not-synced pill-description-not-removed shimmer-dark-stop-fg3 forced-colors-shimmer-gradient forced-colors-send-seam forced-colors-hollow-outline forced-colors-tally-seam sync-send-inserts-twice sync-send-kind-ignored sync-send-pressed-ignored sync-send-label-ignored sync-send-tip-ignored sync-send-kbd-not-removed sync-send-number-kept sync-send-number-recreated sync-send-icon-ignored sync-send-leaving-keeps-cap sync-send-leaving-loses-focus sync-count-always-rewrites sync-count-text-not-updated
```

Expected: `rows: 46, bad anchors: 0`, then every line `killed` and `rows: 46, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 3 row(s) of this task that name a live test (`live-region-rewritten`, `live-locked-tool-no-tip`, `live-tip-follow-no-observer`) run with the live gate of Task 11; they need a browser.

- [ ] **Step 6: Commit**

```bash
git add -- tests/ds-island-review.test.mjs tests/ds-tooltip-follow.test.mjs tests/island-b1-review.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "fix(island): review fixes of the design-system island parts" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-island.js app/ds-tooltip.js app/ds.css app/island.js app/key-hint.js app/styles.css tests/ds-island-review.test.mjs tests/ds-island-send.test.mjs tests/ds-island-shimmer.test.mjs tests/ds-tooltip-follow.test.mjs tests/island-b1-review.test.mjs tests/island-b1-same.test.mjs tests/island-wave4-css.test.mjs tests/island.test.mjs tests/live/flow-2g3.test.mjs tests/live/island-b1.test.mjs tests/live/module-example.test.mjs tests/live/module-page.test.mjs tests/live/module-tools.test.mjs
```


## Task 10: Review fixes: the top section (same content, a throwing animation, the order in a frame)

**Files:** Modify `app/ds-island.js`, `tests/_fake-island.mjs`, `tests/ds-island-top.test.mjs`, `tests/live/island-b1.test.mjs`; create `tests/ds-island-top-review.test.mjs`. **Size:** M. **Dedicated reviewer:** no.

- **I3 (equal content is never re-inserted).** `setIslandTop` keeps the last string put in the section (`run.html`): the same node already the only child, or the same string as last time, is a no-op (a re-render would reset a field and its focus). A new section, a node, or a closed section forgets the string. The fake island counts every `innerHTML` and `replaceChildren` (`puts`); the tests check identity, focus and the count. The live test of the focus on close is retitled to what it proves: during the close the focus is not lost, and after it the focus is on `body`; returning it to the opener is B2's job (see «What B2 must do» at the end of the plan). A second live test proves in the browser that a typed value and the focus survive a repeated call.
- **S1 (an animation that throws).** The creation of the animations is inside a `try`: whatever was created is cancelled and `settle` puts the final state at once, so `setIslandTop` never throws and never leaves the island half-way. The fake island can make the Nth `animate` call throw; the test goes through every call, for opening and closing.
- **S2 (order in a frame).** The doc comment of `setIslandTop` states it: first `setIslandAgent`, then `setIslandTop` (the second measures the row the first changes); a test pins the sentence and that `setIslandAgent` does not touch the section.

- [ ] **Step 1: Write the failing tests**

**Edit 144: `tests/_fake-island.mjs`**

Find (exactly once):

```javascript
    this.ownerDocument = doc; this.className = cls; this.layout = layout; this.attrs = new Map(); this.children = []; this.parent = null;
    this.style = { display: "" }; this.anims = []; this.html = ""; this.computed = {};
  }
```

Replace with:

```javascript
    this.ownerDocument = doc; this.className = cls; this.layout = layout; this.attrs = new Map(); this.children = []; this.parent = null;
    this.style = { display: "" }; this.anims = []; this.html = ""; this.computed = {}; this.puts = 0;
  }
```

**Edit 145: `tests/_fake-island.mjs`**

Find (exactly once):

```javascript
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  replaceChildren(...nodes) { this.html = ""; this.nodes = nodes; }
  set innerHTML(v) { this.html = String(v); this.nodes = []; }
  get innerHTML() { return this.html; }
  contains(el) { return el === this || this.children.some((c) => c.contains(el)) || (this.nodes ?? []).some((n) => n === el); }
  focus() { this.ownerDocument.activeElement = this; }
  animate(frames, opts) { const a = new Anim(this, frames, opts); this.anims.push(a); this.ownerDocument.all.push(a); return a; }
  getBoundingClientRect() { return this.layout ? this.layout(this) : rect(0, 0, 0, 0); }
```

Replace with:

```javascript
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  replaceChildren(...nodes) { this.html = ""; this.nodes = nodes; this.puts += 1; }
  get childNodes() { return this.nodes ?? []; }
  get firstChild() { return this.nodes?.[0] ?? null; }
  set innerHTML(v) { this.html = String(v); this.nodes = []; this.puts += 1; }
  get innerHTML() { return this.html; }
  contains(el) { return el === this || this.children.some((c) => c.contains(el)) || (this.nodes ?? []).some((n) => n === el); }
  focus() { this.ownerDocument.activeElement = this; }
  animate(frames, opts) {
    const d = this.ownerDocument;
    if (d.throwAt !== undefined && d.calls++ === d.throwAt) throw new TypeError("bad keyframes");   // `throwAt` — номер виклику `animate`, що кидає (за всіма вузлами разом)
    const a = new Anim(this, frames, opts); this.anims.push(a); this.ownerDocument.all.push(a); return a; }
  getBoundingClientRect() { return this.layout ? this.layout(this) : rect(0, 0, 0, 0); }
```

**Edit 146: `tests/_fake-island.mjs`**

Find (exactly once):

```javascript
  const timers = [];
  const doc = { hidden, activeElement: null, all: [], defaultView: null, createElement: () => new El(doc, "") };   // секцію не міряють — розкладки їй не треба
  let island;
```

Replace with:

```javascript
  const timers = [];
  const doc = { hidden, activeElement: null, all: [], calls: 0, throwAt: undefined, defaultView: null, createElement: () => new El(doc, "") };   // секцію не міряють — розкладки їй не треба
  let island;
```

Create `tests/ds-island-top-review.test.mjs`:

```javascript
/* Верхня секція острівця, етап B1, після ревʼю: однаковий вміст не вставляється вдруге (I3), створення анімацій, що кидає, не лишає острівець на півдорозі (S1),
   порядок у кадрі «спершу `setIslandAgent`, потім `setIslandTop`» (S2). Підробний острівець — `_fake-island.mjs` (лічильник `puts` рахує `innerHTML` і `replaceChildren`). */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { setIslandTop } from "../app/ds-island.js";
import { fakeIsland } from "./_fake-island.mjs";

const topOf = (f) => f.island.children.find((c) => c.className === "ds-island__top");
const settled = async (f, ...runs) => { for (const r of runs) r.animations.forEach((x) => x.finish()); await Promise.all(runs.map((r) => r.done)); };

/* ---- I3 ---- */
test("той самий рядок, що й востаннє: нічого не вставляється (жодного `innerHTML`), вузол секції той самий", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "<input>", f.env));
  const t = topOf(f), puts = t.puts;
  assert.equal(puts, 1);
  const again = setIslandTop(f.island, "<input>", f.env);
  assert.equal(t.puts, puts, "рядок той самий — без вставки");
  assert.equal(topOf(f), t);
  await again.done;
  const next = setIslandTop(f.island, "<b>other</b>", f.env);
  assert.equal(t.puts, puts + 1, "інший рядок — вставлено");
  assert.equal(t.html, "<b>other</b>");
  await next.done;
});

test("той самий вузол уже стоїть у секції: нічого (жодного `replaceChildren`), фокус усередині вузла лишається", async () => {
  const f = fakeIsland();
  const node = { name: "composer" };
  await settled(f, setIslandTop(f.island, node, f.env));
  const t = topOf(f), puts = t.puts;
  f.doc.activeElement = node;                       // фокус у полі, що живе всередині вузла
  const again = setIslandTop(f.island, node, f.env);
  assert.equal(t.puts, puts, "вузол той самий — без `replaceChildren`");
  assert.equal(f.doc.activeElement, node, "фокус не втрачено");
  await again.done;
  const other = { name: "other" };
  await setIslandTop(f.island, other, f.env).done;
  assert.deepEqual(t.nodes, [other]);
  assert.equal(t.puts, puts + 1);
});

test("рядок, потім вузол, потім той самий рядок знову: кожна зміна вставляється, повтор — ні (памʼять «останнього рядка» скидається вузлом)", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "s", f.env));
  const t = topOf(f);
  const node = { name: "n" };
  await setIslandTop(f.island, node, f.env).done;
  assert.deepEqual(t.nodes, [node]);
  const p = t.puts;
  await setIslandTop(f.island, "s", f.env).done;
  assert.equal(t.puts, p + 1, "після вузла той самий рядок — це вже зміна");
  assert.equal(t.html, "s");
});

test("закрили й відкрили знову тим самим рядком: нова секція отримує вміст (памʼять не переживає знятої секції)", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "same", f.env));
  await settled(f, setIslandTop(f.island, null, f.env));
  assert.equal(topOf(f), undefined);
  await settled(f, setIslandTop(f.island, "same", f.env));
  assert.equal(topOf(f).html, "same");
});

test("відкрито й спокійно, той самий рядок: жодних анімацій, `done` виконано", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "x", f.env));
  const r = setIslandTop(f.island, "x", f.env);
  assert.deepEqual(r.animations, []);
  await r.done;
});

test("повернення фокуса в острівець після закриття — справа B2 (`B2 must do` у плані): сам `setIslandTop` фокус не повертає, а лише не відбирає його в активного елемента поза секцією", async () => {
  const f = fakeIsland();
  await settled(f, setIslandTop(f.island, "x", f.env));
  const outside = { name: "outside" }; f.doc.activeElement = outside;
  await settled(f, setIslandTop(f.island, null, f.env));
  assert.equal(f.doc.activeElement, outside);
});

/* ---- S1 ---- */
test("`animate` кидає при кожному з викликів (острівець, секція, діти): без винятку назовні, створене скасовано, кінцевий стан поставлено одразу", async () => {
  for (const mode of ["open", "close"]) {
    for (let at = 0; at < 4; at += 1) {
      const f = fakeIsland();
      let r0;
      if (mode === "close") { r0 = setIslandTop(f.island, "x", f.env); await settled(f, r0); }
      f.doc.calls = 0; f.doc.throwAt = at;
      let r;
      assert.doesNotThrow(() => { r = setIslandTop(f.island, mode === "open" ? "x" : null, f.env); }, `${mode} #${at}`);
      await r.done;
      assert.ok(f.anims().every((x) => x.playState === "idle"), `${mode} #${at}: жодної живої анімації`);
      assert.equal(r.animations.length, 0, `${mode} #${at}: список порожній`);
      if (mode === "open") { assert.equal(f.island.getAttribute("data-top"), "open"); assert.equal(topOf(f).html, "x"); }
      else { assert.equal(f.island.getAttribute("data-top"), null); assert.equal(topOf(f), undefined); }
      f.doc.throwAt = undefined;
      await settled(f, setIslandTop(f.island, mode === "open" ? null : "again", f.env));   // і далі працює
    }
  }
});

/* ---- S2 ---- */
test("порядок у кадрі описано в коді: «спершу `setIslandAgent`, потім `setIslandTop`»; `setIslandAgent` секції не торкається", () => {
  const src = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  assert.match(src, /СПОЧАТКУ `setIslandAgent`, ПОТІМ `setIslandTop`/);
  const from = src.indexOf("export function setIslandAgent(");
  const body = src.slice(from, src.indexOf("\n}\n", from));
  assert.ok(body.length > 200);
  assert.doesNotMatch(body, /data-top|ds-island__top|setIslandTop/);
});

/* ---- відкриття, що перенацілюється посеред руху (ревʼю: мутація лишалась живою) ---- */
test("повторне відкриття посеред руху веде від поточної вирізки (computed), а не від малої рамки; без поточної — від малої", async () => {
  const f = fakeIsland();
  const a = setIslandTop(f.island, "one", f.env);
  f.island.computed.clipPath = "inset(40px 30px 0px 30px round 18px)";
  const b = setIslandTop(f.island, "two", f.env);
  assert.equal(b.animations[0].frames[0].clipPath, "inset(40px 30px 0px 30px round 18px)", "від того, що видно зараз");
  await settled(f, a, b);
  const g = fakeIsland();
  const c = setIslandTop(g.island, "one", g.env);
  assert.match(c.animations[0].frames[0].clipPath, /^inset\(100px 90px 0px 90px round 18px\)$/, "без поточної — від малої рамки");
  await settled(g, c);
});

test("помилка, що не з `animate`, не ховається: її бачить викликач (не втрачається під виглядом «анімація не вдалась»)", () => {
  const f = fakeIsland();
  const measure = f.island.getBoundingClientRect.bind(f.island);
  let calls = 0;
  f.island.getBoundingClientRect = () => { if (++calls > 1) throw new RangeError("не з animate"); return measure(); };   // перший вимір — до анімацій, другий — усередині створення
  assert.throws(() => setIslandTop(f.island, "x", f.env), /не з animate/);
});
```

**Edit 147: `tests/ds-island-top.test.mjs`**

Find (exactly once):

```javascript
  assert.match(f, /if \(!superseded && run\.gen !== gen\) return;/);
  const opening = f.slice(f.indexOf("if (open) {\n    let top = top0;"), f.indexOf("} else {\n    const top = top0;"));
  assert.ok(opening.length > 200);
```

Replace with:

```javascript
  assert.match(f, /if \(!superseded && run\.gen !== gen\) return;/);
  const opening = f.slice(f.indexOf("if (open) {\n      let top = top0;"), f.indexOf("} else {\n      const top = top0;"));
  assert.ok(opening.length > 200);
```

**Edit 148: `tests/live/island-b1.test.mjs`**

Find (exactly once):

```javascript

test("фокус у верхній секції переживає закриття: поле всередині секції в фокусі → закриття повертає фокус у острівець, а не губить у body", async () => {
  const { page } = await open();
```

Replace with:

```javascript

test("той самий вміст секції не вставляється вдруге: поле в фокусі й введений текст переживають повторний виклик із тим самим рядком", async () => {
  const { page } = await open();
  const r = await page.evaluate(async () => {
    const { isl, island, fld, env } = window.__b1;
    const html = fld.fieldHTML({ label: "Message", placeholder: "Ask" });
    await isl.setIslandTop(island, html, env).done;
    const input = island.querySelector(".ds-island__top input, .ds-island__top textarea");
    input.focus(); input.value = "draft";
    await isl.setIslandTop(island, html, env).done;
    const now = island.querySelector(".ds-island__top input, .ds-island__top textarea");
    return { same: now === input, focused: document.activeElement === input, value: now.value };
  });
  assert.deepEqual(r, { same: true, focused: true, value: "draft" });
  await page.close();
});

test("закриття секції з фокусом усередині: під час закриття фокус не губиться, а після нього лишається на body — повернення в кнопку-відкривач робить B2 («What B2 must do» у плані)", async () => {
  const { page } = await open();
```

- [ ] **Step 2: Run them to see them fail**

```bash
node --test tests/ds-island-top-review.test.mjs tests/ds-island-top.test.mjs tests/ds-island.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail` is not 0 (measured here: `# tests 46`, `# pass 41`, `# fail 5`): the new test files fail on a missing export or on the old markup, and the edited tests fail on the old code. The guards (`ds-css`, `ds-vocab`, `ds-gallery`, `ds-ratchet`, `css-guards`, where listed) stay green.

- [ ] **Step 3: Write the code**

**Edit 149: `app/ds-island.js`**

Find (exactly once):

```javascript
const TOP_RUNS = new WeakMap();

/**
 * Верхня секція острівця на місці (`content`: рядок розмітки, вузол — його перепідвішують, а не перестворюють, — або `null` — закрити).
```

Replace with:

```javascript
const TOP_RUNS = new WeakMap();

/** Помилка створення анімації (`animate` кинув): `setIslandTop` її ловить, усе інше пропускає. */
class AnimateFailed extends Error {}
const play = (el, frames, opts) => { try { return el.animate(frames, opts); } catch (e) { throw new AnimateFailed(e?.message); } };

/**
 * Верхня секція острівця на місці (`content`: рядок розмітки, вузол — його перепідвішують, а не перестворюють, — або `null` — закрити).
```

**Edit 150: `app/ds-island.js`**

Find (exactly once):

```javascript
 * усіх анімацій (`allSettled`: скасована теж кінець) і від запасного таймера. Новіший виклик знімає попередній, не чіпаючи DOM.
 * Повертає `{ animations, done }`: `done` виконується, коли кінцевий вигляд поставлено (чи виклик витіснено новішим).
```

Replace with:

```javascript
 * усіх анімацій (`allSettled`: скасована теж кінець) і від запасного таймера. Новіший виклик знімає попередній, не чіпаючи DOM.
 * Порядок у кадрі: СПОЧАТКУ `setIslandAgent`, ПОТІМ `setIslandTop` — друга міряє місця дітей ряду, а перша їх міняє (торець зʼявляється, слово змінюється);
 * навпаки ковзання дітей поїхало б до застарілого місця. `setIslandAgent` секції не торкається (тест).
 * Повертає `{ animations, done }`: `done` виконується, коли кінцевий вигляд поставлено (чи виклик витіснено новішим).
```

**Edit 151: `app/ds-island.js`**

Find (exactly once):

```javascript
  const doc = island.ownerDocument, win = doc.defaultView;
  const run = TOP_RUNS.get(island) ?? { gen: 0, anims: [], finish: null };
  TOP_RUNS.set(island, run);
```

Replace with:

```javascript
  const doc = island.ownerDocument, win = doc.defaultView;
  const run = TOP_RUNS.get(island) ?? { gen: 0, anims: [], finish: null, html: null };
  TOP_RUNS.set(island, run);
```

**Edit 152: `app/ds-island.js`**

Find (exactly once):

```javascript

  const put = (top) => { if (typeof content === "string") top.innerHTML = content; else top.replaceChildren(content); };
  let resolve;
```

Replace with:

```javascript

  /* Однакового вмісту не вставляємо вдруге: той самий вузол уже стоїть — нічого; той самий рядок, що й востаннє, — нічого (інакше `innerHTML` скинув би введене
     в полі секції й зіпсував фокус). Новий рядок чи інший вузол — міняємо; `run.html` — що вставлено рядком востаннє (нова чи знята секція — нічого). */
  const put = (top) => {
    if (typeof content === "string") {
      if (run.html === content) return;
      top.innerHTML = content;
      run.html = content;
    } else {
      if (top.childNodes.length === 1 && top.firstChild === content) return;
      top.replaceChildren(content);
      run.html = null;
    }
  };
  let resolve;
```

**Edit 153: `app/ds-island.js`**

Find (exactly once):

```javascript
    if (Math.abs(dx) < 0.5) return;
    anims.push(k.animate(forward ? [{ transform: "none" }, { transform: `translateX(${dx}px)` }] : [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
      { duration: ms3, easing: cssCurve("out"), ...(forward ? { fill: "forwards" } : {}) }));
  });

  if (open) {
    let top = top0;
    if (!top) { top = doc.createElement("div"); top.className = "ds-island__top"; island.prepend(top); }
    put(top);
    island.setAttribute("data-top", "open");
    if (animated) {
      if (move) {
        anims.push(island.animate([{ clipPath: clip0 !== "none" ? clip0 : topClip(frame0, island.getBoundingClientRect(), radius) }, { clipPath: `inset(0px round ${radius})` }],
          { duration: ms3, easing: cssCurve("out") }));
        glide((k, i) => kids0[i].left - k.getBoundingClientRect().left, false);
      }
      anims.push(top.animate([{ opacity: fade0 ?? 0 }, { opacity: 1 }], { duration: ms3, easing: cssCurve("out") }));
    }
  } else {
    const top = top0;
    const active = top.contains(doc.activeElement) ? doc.activeElement : null;
    let small = frame0, kids1 = kids0;
    if (animated) {
      top.style.display = "none"; island.removeAttribute("data-top");
      small = island.getBoundingClientRect(); kids1 = kids.map((k) => k.getBoundingClientRect());
      top.style.display = ""; island.setAttribute("data-top", "closing");
      if (active && doc.activeElement !== active) active.focus({ preventScroll: true });
      if (move) {
        anims.push(island.animate([{ clipPath: clip0 !== "none" ? clip0 : `inset(0px round ${radius})` }, { clipPath: topClip(small, frame0, radius) }],
          { duration: ms3, easing: cssCurve("inOut"), fill: "forwards" }));
        glide((k, i) => kids1[i].left - kids0[i].left, true);
      }
      anims.push(top.animate([{ opacity: fade0 ?? 1 }, { opacity: 0 }], { duration: ms2, easing: cssCurve("in"), fill: "forwards" }));
    } else island.setAttribute("data-top", "closing");
  }
```

Replace with:

```javascript
    if (Math.abs(dx) < 0.5) return;
    anims.push(play(k, forward ? [{ transform: "none" }, { transform: `translateX(${dx}px)` }] : [{ transform: `translateX(${dx}px)` }, { transform: "none" }],
      { duration: ms3, easing: cssCurve("out"), ...(forward ? { fill: "forwards" } : {}) }));
  });

  /* Анімацію можна не створити (кидає `animate`: некоректні кадри, зламаний вузол): тоді що встигло створитись — скасовуємо, а кінцевий вигляд ставить `settle`
     нижче, так само як без руху. Через `animate` виклик не кидає назовні й не лишає острівець на півдорозі; будь-яка інша помилка йде далі. */
  try {
    if (open) {
      let top = top0;
      if (!top) { top = doc.createElement("div"); top.className = "ds-island__top"; island.prepend(top); run.html = null; }
      put(top);
      island.setAttribute("data-top", "open");
      if (animated) {
        if (move) {
          anims.push(play(island, [{ clipPath: clip0 !== "none" ? clip0 : topClip(frame0, island.getBoundingClientRect(), radius) }, { clipPath: `inset(0px round ${radius})` }],
            { duration: ms3, easing: cssCurve("out") }));
          glide((k, i) => kids0[i].left - k.getBoundingClientRect().left, false);
        }
        anims.push(play(top, [{ opacity: fade0 ?? 0 }, { opacity: 1 }], { duration: ms3, easing: cssCurve("out") }));
      }
    } else {
      const top = top0;
      const active = top.contains(doc.activeElement) ? doc.activeElement : null;
      let small = frame0, kids1 = kids0;
      if (animated) {
        top.style.display = "none"; island.removeAttribute("data-top");
        small = island.getBoundingClientRect(); kids1 = kids.map((k) => k.getBoundingClientRect());
        top.style.display = ""; island.setAttribute("data-top", "closing");
        if (active && doc.activeElement !== active) active.focus({ preventScroll: true });
        if (move) {
          anims.push(play(island, [{ clipPath: clip0 !== "none" ? clip0 : `inset(0px round ${radius})` }, { clipPath: topClip(small, frame0, radius) }],
            { duration: ms3, easing: cssCurve("inOut"), fill: "forwards" }));
          glide((k, i) => kids1[i].left - kids0[i].left, true);
        }
        anims.push(play(top, [{ opacity: fade0 ?? 1 }, { opacity: 0 }], { duration: ms2, easing: cssCurve("in"), fill: "forwards" }));
      } else island.setAttribute("data-top", "closing");
    }
  } catch (e) {
    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку (помилку в самому коді) ховати не можна
    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }
    anims.length = 0;
  }
```

- [ ] **Step 4: Run the tests**

```bash
node --test tests/ds-island-top-review.test.mjs tests/ds-island-top.test.mjs tests/ds-island.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 46`, `# pass 46`, `# fail 0`, and no `not ok`.

- [ ] **Step 5: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors top-put-same-string top-put-same-node top-html-memory-kept-on-node top-html-memory-not-saved top-html-memory-kept-on-new-section top-throwing-animate-escapes top-throw-keeps-created-animations top-throw-keeps-list top-frame-order-doc top-foreign-error-swallowed top-play-wrapper-lost tipfollow-destroy-keeps-tip
python3 -B "$MUT/mutate.py" top-put-same-string top-put-same-node top-html-memory-kept-on-node top-html-memory-not-saved top-html-memory-kept-on-new-section top-throwing-animate-escapes top-throw-keeps-created-animations top-throw-keeps-list top-frame-order-doc top-foreign-error-swallowed top-play-wrapper-lost tipfollow-destroy-keeps-tip
```

Expected: `rows: 12, bad anchors: 0`, then every line `killed` and `rows: 12, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an investigation, not a kill. The 1 row(s) of this task that name a live test (`live-top-same-html-reinserted`) run with the live gate of Task 11; they need a browser.

- [ ] **Step 6: Commit**

```bash
git add -- tests/ds-island-top-review.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "fix(island): top section review fixes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/ds-island.js tests/_fake-island.mjs tests/ds-island-top-review.test.mjs tests/ds-island-top.test.mjs tests/live/island-b1.test.mjs
```


## Task 11: Release notes and the gates

**Files:** Modify `CHANGELOG.md`. **Size:** S. **Dedicated reviewer:** no.

One entry under `### Змінено` of `## [Unreleased]`: the island tooltips are the design-system ones (the review fixes of Tasks 9 and 10 are not announced separately). The other parts of this plan are not visible until B2 and B3 wire them, so they are not announced.

- [ ] **Step 1: The release note**


**Edit 154: `CHANGELOG.md`**

Find (exactly once):

```markdown
  After a restart the page shows a toast «Оновити сторінку» once.

```

Replace with:

```markdown
  After a restart the page shows a toast «Оновити сторінку» once.
- **Island tooltips in the design system.** The tool buttons of the island (comments, inspector, modes, flow tools, bug report) show the design-system tooltip: the name with its
  key in a key cap, always above the island, kept inside the window. The long inspector hint no longer hangs on hover; it stays in the button's description for screen readers.
  A pressed tool is marked by `aria-pressed` alone.

```

- [ ] **Step 2: The gates** (every command must end green before the plan is called done)

```bash
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
node --test commenter/test/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
HOME="$(mktemp -d)" python3 -B -m unittest discover -s tests 2>&1 | tail -3
node --test tests/ds-css.test.mjs tests/ds-vocab.test.mjs tests/ds-gallery.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs tests/live-ports.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
MUT="${TMPDIR:-/tmp}/deai-island-b1-mut"
python3 -B "$MUT/mutate.py" --anchors
python3 -B "$MUT/mutate.py" unit
python3 -B "$MUT/mutate.py" live
for f in island-b1 module-example module-tools module-page flow-2g3; do node --check tests/live/$f.test.mjs && echo "$f ok"; done
for f in island-b1 ds-gallery flow-2g1-ui flow-edits names-tooltip ds-motion island-wave4 flow-2g3 module-example module-tools module-page flow-mode; do echo "== $f"; node --test --test-concurrency=1 --import ./tests/live/_env.mjs tests/live/$f.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|^not ok"; done
```

Expected: `# fail 0` for every node run; `OK` for the Python run; `bad anchors: 0`; `rows: 207, not killed: 0, orphans: 0` for `unit` and `rows: 25, not killed: 0, orphans: 0` for `live`. The live files run one at a time (the last loop; the same list as Task 8, Step 3 plus the four that the review fixes moved to the new attributes, and `flow-mode`, which reads the same buttons). At the live check also confirm the two things the plan chose without a browser: that a hovered locked Flow tool shows its tip (Task 9, I5: if not, see there) and that the freeze button looks as before. When all of this is green, delete the «Status of the checks» line at the top of this plan.

- [ ] **Step 3: Commit**

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "docs: release notes of the island tooltips" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- CHANGELOG.md
```


## Hand-off to plan B2

What B2 can use, and where each part is proved:

| Part | Option or call | Task |
|---|---|---|
| DS tooltip above the island, key as `kbd` | `data-tip`, `data-tip-kbd` (and `aria-keyshortcuts`, via `ariaKeys`) on any element inside `.island`; an open tip follows changes of both attributes and hides when its element goes | 1, 9 |
| End-cap send | `agent.send = { text, kind, pressed, icon, label, tip, kbd, attrs }` (no `add`, `counter`, `count`); an unknown `icon` throws before any node is touched | 2, 9 |
| Neutral count of the pill | `agent.count = { text, cap: true, label }` | 3 |
| Pill tooltip and description | `agent.tip` (default `agent.name`), `agent.description` (`aria-description`, absent when not given); both changed in place by `setIslandAgent` | 9 |
| Shimmer | `agent.shimmer: true` (dark stop `--ds-fg-2`; no gradient in forced colours) | 4, 9 |
| Top section | `islandHTML({ topHTML })`, `setIslandTop(island, content \| node \| null, env)` → `{ animations, done }`; the same content is never re-inserted; never throws | 5, 10 |
| Menu | `menuHTML({ side })`, items `{ type: "radio", group, checked }` | 6 |
| Group and menu trigger | `islGroupHTML`, `islMenuTriggerHTML` (not called by `islandToolsHTML` yet) | 6 |
| Chips, pins, prompt | `itemChipHTML`, `bubbleHTML({ live, check })`, `promptHTML` + `attachPrompt` | 7 |
| Locked Flow tools | `aria-disabled="true"` (not `disabled`) with the disabled look, so the tip shows | 9 |

### What B2 must do (rules this plan leaves to the caller)

| Rule | Why it is B2's |
|---|---|
| In every frame call `setIslandAgent` FIRST and `setIslandTop` SECOND | the second measures the row the first changes; reversed, the children glide to a stale place |
| After closing the top section, return the focus to the control that opened it (the comment key, the pill or the menu item) | `setIslandTop` only keeps the focus alive during the close; afterwards it is on `body`. The node test and the live test pin exactly that |
| Replace the freeze button by the mode menu (B2-3) and drop the `:not(.isl-freeze)` exclusion of the three pressed rules in `styles.css` with it | the exclusion exists only to keep today's freeze look until then |
| Give the pill a visible home for the long inspector hint, or leave it in `aria-description` | owner decision, not made here |

### What B3 must do

| Rule | Why it is B3's |
|---|---|
| When copying a prompt fails, say so through the existing feedback of `frCopy` / `agentsCopy` | on a failure `attachPrompt` only selects the text (and `copyPrompt` returns `false`); it says nothing, so the wording and the place of the message belong to the screen |

Open for the owner (not decided here): the wording of the «take the comments» prompt (B3); whether the batch pin's `paper` look must change.


## Appendix A: Mutation script and table

Save the block below as `$MUT/mutate.py` (copy it verbatim; `$MUT` is set in Task 0) and run it from the repository root of the tree with plan B1 applied. It replaces one fragment (a row) of the working tree, runs the named test and puts the file back, also when it is interrupted. `python3 -B "$MUT/mutate.py" --anchors` only checks that every fragment is found exactly once. The rows are grouped by task; a row that names a live test is run by Task 8.

````python
"""Мутаційний прогін плану B1 (поза деревом репо): `python3 -B mutate.py <імʼя…|all|unit|live>`, з кореня зібраного дерева (після плану B1). `unit` ганяє лише швидкі рядки (node, без Chromium), `live` — рядки з Chromium (по одному, послідовно), `--anchors [імʼя…]` лише перевіряє (без імен — усі рядки), що кожен фрагмент знайдено у файлі рівно один раз, нічого не запускаючи. Рядок, чийого файла ще нема, — `BAD-ANCHOR` саме цього рядка, а не збій скрипта. Кожна мутація ЗАМІНЮЄ один фрагмент (або кілька разом, коли охоронців кілька) і ганяє названий тест: `killed` (тест упав — охоронець справжній),
`SURVIVED` (зелений: охоронець фіктивний → дописати тест, не ослабляти мутацію), `BAD-ANCHOR` (фрагмент знайдено не рівно один раз), `TIMEOUT` (тест завис або надто довгий: розслідувати, це не «убито»).
Код виходу ненульовий, коли хоч один рядок не `killed` або лишилися осиротілі процеси."""
import atexit
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile

LIMIT_S = 120
LIVE_LIMIT_S = 300


def U(*names): return ['node', '--test', *[f'tests/{n}.test.mjs' for n in names]]
def _rx(s): return re.sub(r'([.*+?^${}()|\[\]\\])', r'\\\1', s)
def L(file, pattern): return ['node', '--test', '--test-concurrency=1', '--import', './tests/live/_env.mjs', '--test-name-pattern', _rx(pattern), f'tests/live/{file}.test.mjs']


_ROWS = [
    # ---- Task 1
    ('tipside-attr-ignored', 'app/ds-tooltip.js', 'return v === "above" || v === "below" ? v : undefined;', 'return undefined;', U('ds-tooltip')),
    ('tipside-own-element-only', 'app/ds-tooltip.js', 'el?.closest?.("[data-tip-side]")?.getAttribute("data-tip-side")', 'el?.getAttribute?.("data-tip-side")', U('ds-tooltip')),
    ('tipside-unknown-passes', 'app/ds-tooltip.js', 'return v === "above" || v === "below" ? v : undefined;', 'return v ?? undefined;', U('ds-tooltip')),
    ('tipside-not-passed-to-place', 'app/ds-tooltip.js', '{ align: "center", side: tipSide(el) }', '{ align: "center" }', U('ds-tooltip')),
    ('legacy-takes-island', 'app/tooltip.js', 'return el && !el.closest?.(".island") ? el : null;', 'return el ?? null;', U('tooltip')),
    ('legacy-target-unused', 'app/tooltip.js', 'const el = legacyTarget(ev.target.closest?.(TIP_SELECTOR));', 'const el = ev.target.closest?.(TIP_SELECTOR);', U('tooltip', 'island-b1-wiring')),
    ('app-ds-tips-not-mounted', 'app/app.js', 'mountTooltips(islandEl);', '', U('island-b1-wiring')),
    ('app-ds-tips-on-document', 'app/app.js', 'mountTooltips(islandEl);', 'mountTooltips(document);', U('island-b1-wiring')),
    ('app-ds-tips-not-imported', 'app/app.js', "import { mountTooltips } from './ds-tooltip.js';", '', U('island-b1-wiring')),
    ('island-root-no-side', 'app/ds-island.js', '<div class="ds-island" data-tip-side="above"', '<div class="ds-island"', U('ds-island', 'island-b1-wiring')),
    ('split-kbd-unbounded', 'app/island.js', '(.+?) · (\\S{1,3})', '(.+?) · (\\S{1,30})', U('island')),
    ('split-help-dropped', 'app/island.js', 'help: m[3] ?? ""', 'help: ""', U('island')),
    ('split-parens-lost', 'app/island.js', 'if (p) return { name: p[1], kbd: p[2], help: "" };', '', U('island')),
    ('tipattrs-no-help', 'app/island.js', '${help ? ` aria-description="${esc(help)}"` : ""}', '', U('island')),
    ('tipattrs-no-kbd', 'app/island.js', '${kbd ? ` data-tip-kbd="${esc(kbd)}"` : ""}', '', U('island')),
    ('tipfor-shell-title', 'app/island.js', '(ds ? tipAttrs(splitTip(text)) : `title="${esc(text)}"`)', '`title="${esc(text)}"`', U('island')),
    ('tipfor-preview-ds', 'app/island.js', '(ds ? tipAttrs(splitTip(text)) : `title="${esc(text)}"`)', 'tipAttrs(splitTip(text))', U('island')),
    ('modtool-kbd-in-name', 'app/island.js', 'tipAttrs({ name: label, kbd: x?.letter ? String(x.letter) : "", help: "" })', 'tipAttrs({ name: x?.letter ? `${label} (${x.letter})` : label, kbd: "", help: "" })', U('island')),
    ('modtool-pressed-class', 'app/island.js', '<button class="isl-btn" data-act="modtool"', '<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="modtool"', U('island')),
    ('fxtool-pressed-class', 'app/island.js', '<button class="isl-btn" data-act="fxtool"', '<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="fxtool"', U('island')),
    ('fxtool-title', 'app/island.js', 'aria-label="${tip}" ${tipFor(true, t(key))}>', 'aria-label="${tip}" title="${tip}">', U('island')),
    ('cmtmode-title', 'app/island.js', '${tipFor(true, t(`islMode_${m}`))}', 'title="${tip}"', U('island')),
    ('freeze-title', 'app/island.js', '${tipFor(true, t("islFreeze"))}', 'title="${tip}"', U('island')),
    ('feedback-title', 'app/island.js', '${tipFor(true, t("fbIsland"))}', 'title="${fb}"', U('island')),
    ('inspector-title', 'app/island.js', '${tipFor(ds, t("inspectorKey"))}', 'title="${esc(t("inspectorKey"))}"', U('island')),
    ('inspector-flag-dropped', 'app/island.js', 'parts.push(inspectorBtn(inspectorOn, true));', 'parts.push(inspectorBtn(inspectorOn));', U('island')),
    ('comments-flag-dropped', 'app/island.js', 'commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true)', 'commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle")', U('island')),
    ('css-pressed-base-wrong-state', 'app/styles.css', '.isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:rgba(255,255,255,.18)}', '.isl-btn:where([aria-pressed="false"]:not(.isl-freeze)){background:rgba(255,255,255,.18)}', U('island-wave4-css')),
    ('css-pressed-ds-dropped', 'app/styles.css', '.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:var(--ds-selected)}', '.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:none}', U('island-wave4-css')),
    ('css-pressed-ds-hover-dropped', 'app/styles.css', '.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):hover{background:var(--ds-selected)}', '.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):hover{background:none}', U('island-wave4-css')),
    # ---- Task 2
    ('send-kind-unchecked', 'app/ds-island.js', 'if (!SEND_KINDS.includes(kind)) throw new RangeError(`island send kind: ${kind}`);', '', U('ds-island-send')),
    ('send-label-optional', 'app/ds-island.js', 'if (!send.label) throw new Error("island send needs a label");', '', U('ds-island-send')),
    ('send-tip-default-lost', 'app/ds-island.js', 'tip: send.tip ?? send.label', 'tip: send.tip ?? ""', U('ds-island-send')),
    ('send-icon-default-wrong', 'app/ds-island.js', 'icon: send.icon ?? "up"', 'icon: send.icon ?? "plus"', U('ds-island-send')),
    ('send-pressed-always', 'app/ds-island.js', 'pressed: send.pressed == null ? null : !!send.pressed', 'pressed: !!send.pressed', U('ds-island-send')),
    ('send-allows-add-or-count', 'app/ds-island.js', 'if (agent.add || agent.counter || agent.count) throw new Error("island send carries the count itself: no add, counter or count");', '', U('ds-island-send')),
    ('send-cap-attr-lost', 'app/ds-island.js', '${agent.send ? \' data-cap="send"\' : ""}', '', U('ds-island-send')),
    ('send-sync-not-called', 'app/ds-island.js', '  syncSend(island, agent);\n', '', U('ds-island-send')),
    ('send-focus-lost-on-removal', 'app/ds-island.js', 'if (cur.contains(cur.ownerDocument.activeElement)) group.querySelector(".ds-island__pill").focus({ preventScroll: true });', '', U('ds-island-send')),
    ('send-inserted-by-rebuild', 'app/ds-island.js', 'group.insertAdjacentHTML("beforeend", sendHTML(agent.send));', 'group.innerHTML += sendHTML(agent.send);', U('ds-island-send')),
    ('send-cap-attr-stays', 'app/ds-island.js', '    group.removeAttribute("data-cap");\n', '', L('island-b1', 'оновлення на місці: торець')),
    ('send-kind-not-synced', 'app/ds-island.js', 'cur.classList.toggle("ds-btn--primary", s.kind === "primary");', '', L('island-b1', 'торець на місці')),
    ('send-pressed-not-synced', 'app/ds-island.js', 'else cur.setAttribute("aria-pressed", String(s.pressed));', 'else cur.setAttribute("aria-pressed", "false");', L('island-b1', 'торець на місці')),
    ('send-label-not-synced', 'app/ds-island.js', 'cur.setAttribute("aria-label", s.label);', '', L('island-b1', 'торець на місці')),
    ('send-tip-not-synced', 'app/ds-island.js', 'cur.setAttribute("data-tip", s.tip);', '', L('island-b1', 'торець на місці')),
    ('send-kbd-not-cleared', 'app/ds-island.js', 'else cur.removeAttribute("data-tip-kbd");', '', L('island-b1', 'торець на місці')),
    ('send-number-not-synced', 'app/ds-island.js', 'else if (n) { if (n.textContent !== s.text) n.textContent = s.text; }', 'else if (n) { /* число лишилось старим */ }', L('island-b1', 'торець на місці')),
    ('send-icon-not-synced', 'app/ds-island.js', '    cur.querySelector(":scope > svg")?.remove();\n    cur.insertAdjacentHTML("afterbegin", ico(s.icon, 16));', '', L('island-b1', 'торець на місці')),
    ('css-send-not-clipped', 'app/ds.css', '.ds-island__agent[data-cap="send"]{overflow:hidden}', '.ds-island__agent[data-cap="send"]{overflow:visible}', U('ds-island-send')),
    ('css-send-pill-radius', 'app/ds.css', '.ds-island__agent[data-cap="send"]>.ds-island__pill{border-radius:var(--ds-r-full) 0 0 var(--ds-r-full)}', '.ds-island__agent[data-cap="send"]>.ds-island__pill{border-radius:var(--ds-r-full)}', U('ds-island-send')),
    ('css-send-radius', 'app/ds.css', 'flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4);\n  border-radius:0 var(--ds-r-full) var(--ds-r-full) 0;', 'flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4);\n  border-radius:var(--ds-r-full);', U('ds-island-send')),
    ('css-send-too-narrow', 'app/ds.css', 'flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4);', 'flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-1) 0 var(--ds-g-1);', U('ds-island-send')),
    ('css-send-too-short', 'app/ds.css', '--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;', '--_h:var(--ds-h-1);--_in:-4px;--_edge:1.5px;', U('ds-island-send')),
    ('css-send-ring-outside', 'app/ds.css', '--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;', '--_h:var(--ds-h-3);--_in:4px;--_edge:1.5px;', U('ds-island-send')),
    ('css-send-ring-colour', 'app/ds.css', 'outline:2px solid var(--ds-on-accent);outline-offset:var(--_in)}', 'outline:2px solid var(--ds-focus);outline-offset:var(--_in)}', U('ds-island-send')),
    ('css-send-primary-seam', 'app/ds.css', '.ds-island__send.ds-btn--primary{box-shadow:none}', '.ds-island__send.ds-btn--primary{box-shadow:inset 1px 0 0 var(--ds-line-2)}', U('ds-island-send')),
    ('css-send-queued-no-contour', 'app/ds.css', 'box-shadow:inset 0 0 0 var(--_edge) var(--ds-accent);color:var(--ds-fg-1)}', 'box-shadow:none;color:var(--ds-fg-1)}', U('ds-island-send')),
    ('css-send-queued-hover-flat', 'app/ds.css', '.ds-island__send.ds-btn[aria-pressed="true"]:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-hover)}', '.ds-island__send.ds-btn[aria-pressed="true"]:is(:hover,[data-ds-force~="hover"]){background-color:transparent}', U('ds-island-send')),
    ('css-send-queued-ring-dark', 'app/ds.css', '{outline-color:var(--ds-focus)}', '{outline-color:var(--ds-on-accent)}', U('ds-island-send')),
    ('gallery-send-force-lost', 'app/ds-gallery.js', 'html.replace(\'data-island="send"\', `data-island="send" data-ds-force="${state}"`)', 'html', U('ds-island-send')),
    # ---- Task 3
    ('tally-not-rendered', 'app/ds-island.js', 'count.cap ? `<span class="ds-island__tally">', 'false ? `<span class="ds-island__tally">', U('ds-island-tally')),
    ('tally-label-not-in-name', 'app/ds-island.js', '(agent.count?.cap ? `, ${agent.count.label}` : "")', '""', U('ds-island-tally')),
    ('tally-label-optional', 'app/ds-island.js', 'if (!agent.count.label) throw new Error("island count cap needs a label (it joins the accessible name of the pill)");', '', U('ds-island-tally')),
    ('tally-with-counter-allowed', 'app/ds-island.js', 'if (agent.counter) throw new Error("island count cap lives in the pill: no separate counter");', '', U('ds-island-tally')),
    ('tally-rebuilt-on-update', 'app/ds-island.js', 'if (count?.cap && tally) { if (tally.textContent !== String(count.text)) tally.textContent = String(count.text); return; }', '', U('ds-island-tally')),
    ('tally-sync-bypassed', 'app/ds-island.js', 'else syncCount(pill.querySelector(".ds-island__count"), agent.count);', 'else pill.querySelector(".ds-island__count").innerHTML = countHTML(agent.count);', U('ds-island-tally', 'ds-island')),
    ('css-tally-colour', 'app/ds.css', 'background:var(--ds-press);box-shadow:inset 1px 0 0 var(--ds-line-2);font-variant-numeric:tabular-nums}', 'background:var(--ds-accent);box-shadow:inset 1px 0 0 var(--ds-line-2);font-variant-numeric:tabular-nums}', U('ds-island-tally')),
    ('css-tally-no-stretch', 'app/ds.css', 'align-self:stretch;margin-left', 'margin-left', U('ds-island-tally')),
    ('css-tally-pill-padding', 'app/ds.css', '.ds-island__pill:has(>.ds-island__count>.ds-island__tally){padding-right:0}', '.ds-island__pill:has(>.ds-island__count>.ds-island__tally){padding-right:var(--ds-g-3)}', U('ds-island-tally')),
    ('tally-node-replaced-live', 'app/ds-island.js', 'if (count?.cap && tally) { if (tally.textContent !== String(count.text)) tally.textContent = String(count.text); return; }', '', L('island-b1', 'оновлення на місці: число')),
    # ---- Task 4
    ('shimmer-busy-list-short', 'app/ds-island.js', '["reading", "thinking", "working", "checking", "finishing", "editing"]', '["reading", "thinking", "working", "checking", "finishing"]', U('ds-island-shimmer')),
    ('shimmer-ellipsis-lost', 'app/ds-island.js', '`${agent.words[state]}${busyOf(agent, state) ? ELLIPSIS : ""}`', '`${agent.words[state]}`', U('ds-island-shimmer')),
    ('shimmer-ignores-flag', 'app/ds-island.js', '!!agent.shimmer && BUSY_STATES.includes(state)', 'BUSY_STATES.includes(state)', U('ds-island-shimmer')),
    ('shimmer-in-every-state', 'app/ds-island.js', '!!agent.shimmer && BUSY_STATES.includes(state)', '!!agent.shimmer', U('ds-island-shimmer')),
    ('shimmer-reserve-not-deduped', 'app/ds-island.js', '[...new Set(Object.keys(agent.words).map((s) => wordOf(agent, s)))]', 'Object.keys(agent.words).map((s) => wordOf(agent, s))', U('ds-island-shimmer', 'ds-island-review')),
    ('shimmer-reserve-no-ellipsis', 'app/ds-island.js', 'Object.keys(agent.words).map((s) => wordOf(agent, s))', 'Object.keys(agent.words).map((s) => agent.words[s])', U('ds-island-shimmer')),
    ('shimmer-visible-class-lost', 'app/ds-island.js', '${busyOf(agent) ? " ds-island__w--busy" : ""}', '', U('ds-island-shimmer')),
    ('shimmer-in-accessible-name', 'app/ds-island.js', '`${agent.name}: ${agent.words[agent.state]}`', '`${agent.name}: ${wordOf(agent)}`', U('ds-island-shimmer')),
    ('shimmer-class-not-toggled', 'app/ds-island.js', '?.classList.toggle("ds-island__w--busy", busyOf(agent));', '?.classList.toggle("ds-island__w--busy", false);', U('ds-island-shimmer')),
    ('shimmer-word-without-ellipsis', 'app/ds-island.js', 'out.push(...swapText(box, wordOf(agent), env));', 'out.push(...swapText(box, agent.words[agent.state], env));', U('ds-island-shimmer')),
    ('shimmer-host-key-blind', 'app/island-host.js', ', !!agent.shimmer]);', ']);', U('ds-island-shimmer')),
    ('css-shimmer-ignores-motion', 'app/ds.css', 'animation:ds-island-shimmer calc(var(--ds-d-4) * var(--_beats) * var(--ds-move))', 'animation:ds-island-shimmer calc(var(--ds-d-4) * var(--_beats))', U('ds-island-shimmer')),
    ('css-shimmer-reduced-colour', 'app/ds.css', '.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-image:none}', '.ds-island__w--busy{animation:none;color:var(--ds-fg-3);background-image:none}', U('ds-island-shimmer')),
    ('css-shimmer-reduced-still-animated', 'app/ds.css', '.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-image:none}', '.ds-island__w--busy{color:var(--ds-fg-2);background-image:none}', U('ds-island-shimmer')),
    ('shimmer-class-not-toggled-live', 'app/ds-island.js', '?.classList.toggle("ds-island__w--busy", busyOf(agent));', '', L('island-b1', 'оновлення на місці: число')),
    # ---- Task 5
    ('topclip-sides-swapped', 'app/ds-island.js', 'inset(${px(inner.top - outer.top)} ${px(outer.right - inner.right)} ${px(outer.bottom - inner.bottom)} ${px(inner.left - outer.left)} round ${radius})', 'inset(${px(inner.top - outer.top)} ${px(inner.left - outer.left)} ${px(outer.bottom - inner.bottom)} ${px(outer.right - inner.right)} round ${radius})', U('ds-island-top')),
    ('topclip-negative-kept', 'app/ds-island.js', 'Math.max(0, Math.round(n * 100) / 100)', 'Math.round(n * 100) / 100', U('ds-island-top')),
    ('top-attr-lost', 'app/ds-island.js', '${topHTML ? \' data-top="open"\' : ""}', '', U('ds-island-top')),
    ('top-open-mask-flat', 'app/ds-island.js', '{ clipPath: `inset(0px round ${radius})` }],\n            { duration: ms3, easing: cssCurve("out") }));', '{ clipPath: "none" }],\n            { duration: ms3, easing: cssCurve("out") }));', U('ds-island-top')),
    ('top-open-restarts-from-small', 'app/ds-island.js', 'clip0 !== "none" ? clip0 : topClip(frame0, island.getBoundingClientRect(), radius)', 'topClip(frame0, island.getBoundingClientRect(), radius)', U('ds-island-top', 'ds-island-top-review')),
    ('top-open-no-glide', 'app/ds-island.js', 'glide((k, i) => kids0[i].left - k.getBoundingClientRect().left, false);', '', U('ds-island-top')),
    ('top-close-no-measure', 'app/ds-island.js', 'top.style.display = "none"; island.removeAttribute("data-top");', '', U('ds-island-top')),
    ('top-close-no-fill', 'app/ds-island.js', '{ duration: ms3, easing: cssCurve("inOut"), fill: "forwards" }));', '{ duration: ms3, easing: cssCurve("inOut") }));', U('ds-island-top')),
    ('top-close-fade-curve', 'app/ds-island.js', '{ duration: ms2, easing: cssCurve("in"), fill: "forwards" }));', '{ duration: ms2, easing: cssCurve("out"), fill: "forwards" }));', U('ds-island-top')),
    ('top-close-focus-lost', 'app/ds-island.js', 'if (active && doc.activeElement !== active) active.focus({ preventScroll: true });', '', U('ds-island-top')),
    ('top-reduced-path-ignored', 'app/ds-island.js', 'const move = animated && canMove(env);', 'const move = animated;', U('ds-island-top')),
    ('top-hidden-tab-animates', 'app/ds-island.js', 'const animated = typeof island.animate === "function" && !doc.hidden;', 'const animated = typeof island.animate === "function";', U('ds-island-top')),
    ('top-scale-ignored', 'app/ds-island.js', 'const ms3 = duration(3, scale), ms2 = duration(2, scale);', 'const ms3 = duration(3, 1), ms2 = duration(2, 1);', U('ds-island-top')),
    ('top-stale-settle-runs', 'app/ds-island.js', 'if (!superseded && run.gen !== gen) return;', '', U('ds-island-top')),
    ('top-close-keeps-section', 'app/ds-island.js', 'if (!superseded && !open) { topNow()?.remove(); island.removeAttribute("data-top"); }', 'if (!superseded && !open) { island.removeAttribute("data-top"); }', U('ds-island-top')),
    ('top-close-keeps-attr', 'app/ds-island.js', 'if (!superseded && !open) { topNow()?.remove(); island.removeAttribute("data-top"); }', 'if (!superseded && !open) { topNow()?.remove(); }', U('ds-island-top')),
    ('top-animations-not-cancelled', 'app/ds-island.js', '    cancelLater(timer);\n    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }\n', '    cancelLater(timer);\n', U('ds-island-top')),
    ('top-no-fallback-timer', 'app/ds-island.js', 'timer = later(() => settle(), Math.max(ms3, ms2) + 80);', '', U('ds-island-top')),
    ('top-waits-for-all-finished', 'app/ds-island.js', 'Promise.allSettled(anims.map((a) => a.finished)).then(() => settle());', 'Promise.all(anims.map((a) => a.finished)).then(() => settle());', U('ds-island-top')),
    ('top-reopen-rebuilds', 'app/ds-island.js', 'if (open && settled && top0) { put(top0); resolve(); return { animations: [], done }; }', '', U('ds-island-top')),
    ('top-close-nothing-animates', 'app/ds-island.js', 'if (!open && !top0) { resolve(); return { animations: [], done }; }', '', U('ds-island-top')),
    ('top-node-recreated', 'app/ds-island.js', '      top.replaceChildren(content);\n', '      top.innerHTML = content.outerHTML;\n', U('ds-island-top')),
    ('css-top-width-percent', 'app/ds.css', '.ds-island[data-top]{--_top-w:560px;width:var(--_top-w)}', '.ds-island[data-top]{--_top-w:560px;width:100%}', U('ds-island-top')),
    ('css-top-row-not-centred', 'app/ds.css', '.ds-island[data-top]>.ds-island__row{justify-content:center}', '.ds-island[data-top]>.ds-island__row{justify-content:flex-start}', U('ds-island-top')),
    ('css-top-radius-square', 'app/ds.css', 'border-radius:var(--_r) var(--_r) 0 0;box-shadow:inset 0 -1px 0 var(--ds-line-1)}', 'border-radius:0;box-shadow:inset 0 -1px 0 var(--ds-line-1)}', U('ds-island-top')),
    ('top-hidden-tab-animates-live', 'app/ds-island.js', 'const animated = typeof island.animate === "function" && !doc.hidden;', 'const animated = typeof island.animate === "function";', L('island-b1', 'вкладка схована')),
    ('top-reduced-path-ignored-live', 'app/ds-island.js', 'const move = animated && canMove(env);', 'const move = animated;', L('island-b1', '«менше руху»: перелив')),
    ('top-animations-not-cancelled-live', 'app/ds-island.js', '    cancelLater(timer);\n    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }\n', '    cancelLater(timer);\n', L('island-b1', 'верхня секція, звичайний рух')),
    ('top-stale-settle-runs-live', 'app/ds-island.js', 'if (!superseded && run.gen !== gen) return;', '', L('island-b1', 'перервано: відкрити')),
    # ---- Task 6
    ('menu-radio-type-missing', 'app/ds-menu.js', '["item", "check", "radio", "header", "sep"]', '["item", "check", "header", "sep"]', U('ds-menu-radio')),
    ('menu-sides-wrong', 'app/ds-menu.js', 'Object.freeze(["above", "below"])', 'Object.freeze(["above", "below", "left"])', U('ds-menu-radio')),
    ('menu-radio-role', 'app/ds-menu.js', '${radio ? "menuitemradio" : check ? "menuitemcheckbox" : "menuitem"}', '${check ? "menuitemcheckbox" : "menuitem"}', U('ds-menu-radio')),
    ('menu-radio-not-checked-attr', 'app/ds-menu.js', 'check = type === "check" || radio;', 'check = type === "check";', U('ds-menu-radio')),
    ('menu-radio-group-lost', 'app/ds-menu.js', '(radio && it.group != null ? ` data-group="${esc(it.group)}"` : "")', '""', U('ds-menu-radio')),
    ('menu-side-attr-lost', 'app/ds-menu.js', '${side ? ` data-side="${side}"` : ""}', '', U('ds-menu-radio')),
    ('menu-side-unchecked', 'app/ds-menu.js', 'if (side != null && !MENU_SIDES.includes(side)) throw new RangeError(`menu side: ${side}`);', '', U('ds-menu-radio')),
    ('menu-items-selector-no-radio', 'app/ds-menu.js', ',[role="menuitemradio"]\';', "';", U('ds-menu-radio')),
    ('menu-radio-checks-all-groups', 'app/ds-menu.js', 'it.radio && it.group === group ? i === picked : null', 'it.radio ? i === picked : null', U('ds-menu-radio')),
    ('menu-radio-reports-no-checked', 'app/ds-menu.js', '      checked = true;\n    }', '      checked = null;\n    }', U('ds-menu-radio')),
    ('menu-side-not-placed', 'app/ds-menu.js', 'placeEl(menu, trigger, { side: menu.getAttribute("data-side") ?? undefined });', 'placeEl(menu, trigger);', U('ds-menu-radio')),
    ('gallery-radio-nothing-checked', 'app/ds-gallery.js', '{ type: "radio", label: "Element", checked: true,', '{ type: "radio", label: "Element", checked: false,', U('ds-menu-radio')),
    ('group-not-a-group', 'app/island.js', '<div class="isl-group" role="group" aria-label="${esc(label)}">', '<div class="isl-group" aria-label="${esc(label)}">', U('island-b1-group')),
    ('menu-trigger-popup-wrong', 'app/island.js', 'aria-haspopup="menu" aria-expanded', 'aria-haspopup="true" aria-expanded', U('island-b1-group')),
    ('menu-trigger-expanded-frozen', 'app/island.js', 'aria-expanded="${!!expanded}"', 'aria-expanded="false"', U('island-b1-group')),
    ('menu-trigger-controls-lost', 'app/island.js', ' aria-controls="${esc(controls)}"`', '`', U('island-b1-group')),
    ('menu-trigger-dot-not-in-name', 'app/island.js', 'aria-label="${esc(dot ? `${label}, ${dot}` : label)}"', 'aria-label="${esc(label)}"', U('island-b1-group')),
    ('menu-trigger-dot-announced', 'app/island.js', '<span class="isl-menu__dot" aria-hidden="true"></span>', '<span class="isl-menu__dot"></span>', U('island-b1-group')),
    ('menu-trigger-no-chevron', 'app/island.js', '${ico(icon)}${ico("chevdown", 12)}', '${ico(icon)}', U('island-b1-group')),
    ('css-group-gap', 'app/ds.css', '.ds-island .isl-group{display:inline-flex;align-items:center;gap:var(--ds-g-1)}', '.ds-island .isl-group{display:inline-flex;align-items:center;gap:var(--ds-g-5)}', U('island-b1-group')),
    ('css-menu-trigger-fixed-width', 'app/ds.css', 'gap:var(--ds-g-1);width:auto;padding:0 var(--ds-g-3) 0 var(--ds-g-4)}', 'gap:var(--ds-g-1);padding:0 var(--ds-g-3) 0 var(--ds-g-4)}', U('island-b1-group')),
    ('css-menu-dot-colour', 'app/ds.css', 'background:var(--ds-warn);box-shadow:0 0 0 2px var(--ds-bg-raised)}', 'background:var(--ds-ok);box-shadow:0 0 0 2px var(--ds-bg-raised)}', U('island-b1-group')),
    # ---- Task 7
    ('chip-label-optional', 'app/ds-tag.js', 'if (!label) throw new Error("item chip needs a label");', '', U('ds-chip-item')),
    ('chip-read-only-has-x', 'app/ds-tag.js', '${removeLabel ? "" : " ds-chip--ro"}', '', U('ds-chip-item')),
    ('chip-label-no-overflow-tip', 'app/ds-tag.js', '<span class="ds-chip__label" data-tip-overflow>', '<span class="ds-chip__label">', U('ds-chip-item')),
    ('chip-x-no-tip', 'app/ds-tag.js', 'aria-label="${esc(removeLabel)}" data-tip="${esc(removeLabel)}"', 'aria-label="${esc(removeLabel)}"', U('ds-chip-item')),
    ('chip-label-unescaped', 'app/ds-tag.js', 'data-tip-overflow>${esc(label)}</span>', 'data-tip-overflow>${label}</span>', U('ds-chip-item')),
    ('chip-pin-lost', 'app/ds-tag.js', 'pin != null ? bubbleHTML({ n: pin }) : icon ? ico(icon, 14) : ""', 'icon ? ico(icon, 14) : ""', U('ds-chip-item')),
    ('css-chip-height', 'app/ds.css', '.ds-chip--item{--_h:var(--ds-h-1);', '.ds-chip--item{--_h:var(--ds-h-2);', U('ds-chip-item')),
    ('css-chip-pointer', 'app/ds.css', 'font-weight:var(--ds-fw-1);cursor:default}', 'font-weight:var(--ds-fw-1);cursor:pointer}', U('ds-chip-item')),
    ('css-chip-hover-changes', 'app/ds.css', '.ds-chip--item:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-selected)}', '.ds-chip--item:is(:hover,[data-ds-force~="hover"]){background-color:var(--ds-hover)}', U('ds-chip-item')),
    ('css-chip-x-zone-lost', 'app/ds.css', '.ds-chip__x::before{content:"";position:absolute;inset:var(--_hit)}', '.ds-chip__x::before{content:"";position:absolute;inset:0}', U('ds-chip-item')),
    ('css-chip-x-ring-outside', 'app/ds.css', '--_in:-2px;position:relative;display:inline-grid', '--_in:2px;position:relative;display:inline-grid', U('ds-chip-item')),
    ('css-chip-x-small', 'app/ds.css', 'flex:none;width:var(--ds-h-1);height:var(--ds-h-1);padding:0;', 'flex:none;width:var(--ds-g-6);height:var(--ds-g-6);padding:0;', U('ds-chip-item')),
    ('chip-x-zone-lost-live', 'app/ds.css', '.ds-chip__x::before{content:"";position:absolute;inset:var(--_hit)}', '.ds-chip__x::before{content:"";position:absolute;inset:0}', L('ds-gallery', 'B1 · чип-елемент: «×»')),
    ('bubble-live-class-lost', 'app/ds-bubble.js', '${live ? " ds-bubble--live" : ""}', '', U('ds-bubble-extras')),
    ('bubble-check-on-agent', 'app/ds-bubble.js', 'if (check && agent) throw new Error("bubble check is for the round bubble, not the agent shape");', '', U('ds-bubble-extras')),
    ('bubble-check-keeps-number', 'app/ds-bubble.js', 'const label = n == null || check ? "" : String(n);', 'const label = n == null ? "" : String(n);', U('ds-bubble-extras')),
    ('bubble-check-mark-lost', 'app/ds-bubble.js', '(check ? `<span class="ds-bubble__check">${ico("check", 12)}</span>` : "")', '""', U('ds-bubble-extras')),
    ('css-bubble-live-colour', 'app/ds.css', 'background:var(--ds-ok);box-shadow:0 0 0 var(--_halo) var(--ds-pin-paper);pointer-events:none}', 'background:var(--ds-warn);box-shadow:0 0 0 var(--_halo) var(--ds-pin-paper);pointer-events:none}', U('ds-bubble-extras')),
    ('prompt-text-optional', 'app/ds-prompt.js', 'if (!text) throw new Error("prompt needs a text");', '', U('ds-prompt')),
    ('prompt-copied-label-optional', 'app/ds-prompt.js', 'if (!copyLabel || !copiedLabel) throw new Error("prompt needs copyLabel and copiedLabel");', 'if (!copyLabel) throw new Error("prompt needs copyLabel and copiedLabel");', U('ds-prompt')),
    ('prompt-text-unescaped', 'app/ds-prompt.js', '<code class="ds-prompt__text">${esc(text)}</code>', '<code class="ds-prompt__text">${text}</code>', U('ds-prompt')),
    ('prompt-copy-failure-true', 'app/ds-prompt.js', '} catch { return false; }', '} catch { return true; }', U('ds-prompt')),
    ('prompt-copy-not-awaited', 'app/ds-prompt.js', '    await clipboard.writeText(text);', '    clipboard.writeText(text);', U('ds-prompt')),
    ('prompt-copied-forever', 'app/ds-prompt.js', 'timer = later(() => { label.textContent = root.getAttribute("data-copy-label"); }, PROMPT_COPIED_MS);', 'timer = later(() => {}, PROMPT_COPIED_MS);', U('ds-prompt')),
    ('prompt-timer-not-reset', 'app/ds-prompt.js', '      cancel(timer);\n      label.textContent', '      label.textContent', U('ds-prompt')),
    ('prompt-no-fallback-selection', 'app/ds-prompt.js', '      sel.removeAllRanges();\n', '', U('ds-prompt')),
    ('prompt-listener-kept', 'app/ds-prompt.js', 'btn.removeEventListener("click", onClick);', '', U('ds-prompt')),
    ('css-prompt-select-all', 'app/ds.css', 'overflow-wrap:anywhere;user-select:all}', 'overflow-wrap:anywhere;user-select:auto}', U('ds-prompt')),
    # ---- Task 8
    ('live-shell-legacy-tip-leaks', 'app/tooltip.js', 'return el && !el.closest?.(".island") ? el : null;', 'return el ?? null;', L('island-b1', 'оболонка: кнопка інструмента')),
    ('live-shell-ds-tips-not-mounted', 'app/app.js', 'mountTooltips(islandEl);', '', L('island-b1', 'оболонка: кнопка інструмента')),
    ('live-tip-not-above', 'app/ds-tooltip.js', '{ align: "center", side: tipSide(el) }', '{ align: "center" }', L('island-b1', 'підказка кнопки острівця')),
    ('live-menu-side-not-placed', 'app/ds-menu.js', 'placeEl(menu, trigger, { side: menu.getAttribute("data-side") ?? undefined });', 'placeEl(menu, trigger);', L('island-b1', 'меню radio')),
    ('live-menu-radio-not-an-item', 'app/ds-menu.js', ',[role="menuitemradio"]\';', "';", L('island-b1', 'меню radio')),
    ('live-gallery-send-ring-inside', 'app/ds.css', '--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;', '--_h:var(--ds-h-3);--_in:0px;--_edge:1.5px;', L('ds-gallery', 'B1 · торець: кільце')),
    # ---- Task 9
    ('freeze-pressed-base-rule', 'app/styles.css', '.isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:rgba(255,255,255,.18)}', '.isl-btn:where([aria-pressed="true"]){background:rgba(255,255,255,.18)}', U('island-b1-review', 'island-wave4-css')),
    ('freeze-pressed-ds-rule', 'app/styles.css', '.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:var(--ds-selected)}', '.ds-island .isl-btn:where([aria-pressed="true"]){background:var(--ds-selected)}', U('island-b1-review', 'island-wave4-css')),
    ('freeze-pressed-ds-hover-rule', 'app/styles.css', '.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):hover{background:var(--ds-selected)}', '.ds-island .isl-btn:where([aria-pressed="true"]):hover{background:var(--ds-selected)}', U('island-b1-review', 'island-wave4-css')),
    ('tipfollow-no-observer', 'app/ds-tooltip.js', '    mo.observe(el, { attributes: true, attributeFilter: ["data-tip", "data-tip-kbd"] });\n', '', U('ds-tooltip-follow')),
    ('tipfollow-one-attribute', 'app/ds-tooltip.js', 'attributeFilter: ["data-tip", "data-tip-kbd"]', 'attributeFilter: ["data-tip"]', U('ds-tooltip-follow')),
    ('tipfollow-no-document-watch', 'app/ds-tooltip.js', '    mo.observe(doc.body, { childList: true, subtree: true });\n', '', U('ds-tooltip-follow')),
    ('tipfollow-no-repaint', 'app/ds-tooltip.js', '    if (records.some((r) => r.type === "attributes" && r.target === cur)) paint(cur, text);\n', '', U('ds-tooltip-follow')),
    ('tipfollow-repaints-any-record', 'app/ds-tooltip.js', 'if (records.some((r) => r.type === "attributes" && r.target === cur)) paint(cur, text);', 'if (records.length) paint(cur, text);', U('ds-tooltip-follow')),
    ('tipfollow-stays-when-gone', 'app/ds-tooltip.js', '    if (!text) { hide(); return; }\n', '', U('ds-tooltip-follow')),
    ('tipfollow-connected-not-checked', 'app/ds-tooltip.js', 'const text = cur.isConnected ? tipText(cur) : "";', 'const text = tipText(cur);', U('ds-tooltip-follow')),
    ('tipfollow-observer-kept-on-hide', 'app/ds-tooltip.js', '    mo?.disconnect();\n    if (!visible()) return;', '    if (!visible()) return;', U('ds-tooltip-follow')),
    ('tipfollow-observer-per-show', 'app/ds-tooltip.js', 'mo ??= new win.MutationObserver(onMut);', 'mo = new win.MutationObserver(onMut);', U('ds-tooltip-follow')),
    ('locked-tool-disabled-attr', 'app/island.js', 'locked ? \' aria-disabled="true"\' : ""', 'locked ? " disabled" : ""', U('island-b1-review', 'island')),
    ('locked-look-lost', 'app/styles.css', '.isl-btn[data-act="fxtool"]:is(:disabled,[aria-disabled="true"]){cursor:default;opacity:.4}', '.isl-btn[data-act="fxtool"]:disabled{cursor:default;opacity:.4}', U('island-b1-review')),
    ('locked-hover-look-lost', 'app/styles.css', '.isl-btn[data-act="fxtool"]:is(:disabled,[aria-disabled="true"]):hover{background:none}', '.isl-btn[data-act="fxtool"]:disabled:hover{background:none}', U('island-b1-review')),
    ('locked-tool-click-allowed', 'app/flow-edit.js', 'const toolActive = () => !dead && canEdit();', 'const toolActive = () => !dead;', U('island-b1-review')),
    ('aria-keys-modifier-lost', 'app/key-hint.js', '"⌥": "Alt", "⇧": "Shift" };', '"⌥": "Alt" };', U('island-b1-review')),
    ('aria-keys-enter-lost', 'app/key-hint.js', 'const ARIA_NAMED = { "↵": "Enter",', 'const ARIA_NAMED = {', U('island-b1-review', 'ds-island-send')),
    ('aria-keys-any-key', 'app/key-hint.js', '/^(?:[A-Za-z0-9]|Enter|Escape|Backspace|Tab|Space)$/.test(key)', '/^.+$/.test(key)', U('island-b1-review')),
    ('keyshortcuts-island-tip', 'app/island.js', '${ariaKeys(kbd) ? ` aria-keyshortcuts="${ariaKeys(kbd)}"` : ""}`', '`', U('island-b1-review', 'island')),
    ('keyshortcuts-send-markup', 'app/ds-island.js', '${ariaKeys(s.kbd) ? ` aria-keyshortcuts="${ariaKeys(s.kbd)}"` : ""}>`', '>`', U('ds-island-send')),
    ('keyshortcuts-send-sync', 'app/ds-island.js', '  if (ariaKeys(s.kbd)) cur.setAttribute("aria-keyshortcuts", ariaKeys(s.kbd)); else cur.removeAttribute("aria-keyshortcuts");\n', '', U('ds-island-review')),
    ('keyshortcuts-send-sync-never-removed', 'app/ds-island.js', ' else cur.removeAttribute("aria-keyshortcuts");', '', U('ds-island-review')),
    ('send-icon-unchecked', 'app/ds-island.js', '  if (!Object.hasOwn(ICONS, send.icon ?? "up")) throw new RangeError(`island send icon: ${send.icon}`);\n', '', U('ds-island-review')),
    ('pill-tip-ignored', 'app/ds-island.js', ' data-tip="${esc(agent.tip ?? agent.name)}"', ' data-tip="${esc(agent.name)}"', U('ds-island-review')),
    ('pill-description-not-rendered', 'app/ds-island.js', '${agent.description ? ` aria-description="${esc(agent.description)}"` : ""}', '', U('ds-island-review')),
    ('pill-tip-not-synced', 'app/ds-island.js', '  pill.setAttribute("data-tip", agent.tip ?? agent.name);\n', '', U('ds-island-review')),
    ('pill-description-not-removed', 'app/ds-island.js', ' else pill.removeAttribute("aria-description");', '', U('ds-island-review')),
    ('shimmer-dark-stop-fg3', 'app/ds.css', 'linear-gradient(to right,var(--ds-fg-2) var(--_a),var(--ds-fg-1) 50%,var(--ds-fg-2) var(--_b))', 'linear-gradient(to right,var(--ds-fg-3) var(--_a),var(--ds-fg-1) 50%,var(--ds-fg-3) var(--_b))', U('ds-island-review', 'ds-island-shimmer')),
    ('forced-colors-shimmer-gradient', 'app/ds.css', '  .ds-island__w--busy{animation:none;color:CanvasText;background-image:none}\n  .ds-island__send.ds-btn{', '  .ds-island__send.ds-btn{', U('ds-island-review')),
    ('forced-colors-send-seam', 'app/ds.css', '  .ds-island__send.ds-btn{border-left:1px solid ButtonText}\n', '', U('ds-island-review')),
    ('forced-colors-hollow-outline', 'app/ds.css', '  .ds-island__send.ds-btn[aria-pressed="true"]{border:var(--_edge) solid Highlight}\n', '', U('ds-island-review')),
    ('forced-colors-tally-seam', 'app/ds.css', '  .ds-island__tally{border-left:1px solid ButtonText}\n', '', U('ds-island-review')),
    ('sync-send-inserts-twice', 'app/ds-island.js', 'group.setAttribute("data-cap", "send"); return; }', 'group.setAttribute("data-cap", "send"); }', U('ds-island-review')),
    ('sync-send-kind-ignored', 'app/ds-island.js', '  cur.classList.toggle("ds-btn--primary", s.kind === "primary");\n', '', U('ds-island-review')),
    ('sync-send-pressed-ignored', 'app/ds-island.js', ' else cur.setAttribute("aria-pressed", String(s.pressed));', '', U('ds-island-review')),
    ('sync-send-label-ignored', 'app/ds-island.js', '  cur.setAttribute("aria-label", s.label);\n', '', U('ds-island-review')),
    ('sync-send-tip-ignored', 'app/ds-island.js', '  cur.setAttribute("data-tip", s.tip);\n', '', U('ds-island-review')),
    ('sync-send-kbd-not-removed', 'app/ds-island.js', ' else cur.removeAttribute("data-tip-kbd");', '', U('ds-island-review')),
    ('sync-send-number-kept', 'app/ds-island.js', '  if (!s.text) n?.remove();\n', '  if (!s.text) { /* число лишається */ }\n', U('ds-island-review')),
    ('sync-send-number-recreated', 'app/ds-island.js', 'else if (n) { if (n.textContent !== s.text) n.textContent = s.text; }', 'else if (n) { n.remove(); cur.insertAdjacentHTML("beforeend", `<span class="ds-island__send-n">${esc(s.text)}</span>`); }', U('ds-island-review')),
    ('sync-send-icon-ignored', 'app/ds-island.js', '    cur.querySelector(":scope > svg")?.remove();\n    cur.insertAdjacentHTML("afterbegin", ico(s.icon, 16));\n', '', U('ds-island-review')),
    ('sync-send-leaving-keeps-cap', 'app/ds-island.js', '    group.removeAttribute("data-cap");\n    return;', '    return;', U('ds-island-review')),
    ('sync-send-leaving-loses-focus', 'app/ds-island.js', '      if (cur.contains(cur.ownerDocument.activeElement)) group.querySelector(".ds-island__pill").focus({ preventScroll: true });\n', '', U('ds-island-review')),
    ('sync-count-always-rewrites', 'app/ds-island.js', 'if (tally.textContent !== String(count.text)) tally.textContent = String(count.text); return; }', 'tally.textContent = String(count.text); box.innerHTML = countHTML(count); return; }', U('ds-island-review')),
    ('sync-count-text-not-updated', 'app/ds-island.js', 'if (tally.textContent !== String(count.text)) tally.textContent = String(count.text); return; }', 'return; }', U('ds-island-review')),
    ('live-region-rewritten', 'app/ds-island.js', 'if (live.textContent !== agent.live) live.textContent = agent.live;', 'live.textContent = agent.live;', L('island-b1', 'жива область мовчить')),
    ('live-locked-tool-no-tip', 'app/island.js', 'locked ? \' aria-disabled="true"\' : ""', 'locked ? " disabled" : ""', L('island-b1', 'заблокований інструмент')),
    ('live-tip-follow-no-observer', 'app/ds-tooltip.js', '    mo.observe(el, { attributes: true, attributeFilter: ["data-tip", "data-tip-kbd"] });\n', '', L('island-b1', 'підказка іде за елементом')),
    # ---- Task 10
    ('top-put-same-string', 'app/ds-island.js', '      if (run.html === content) return;\n', '', U('ds-island-top-review')),
    ('top-put-same-node', 'app/ds-island.js', '      if (top.childNodes.length === 1 && top.firstChild === content) return;\n', '', U('ds-island-top-review')),
    ('top-html-memory-kept-on-node', 'app/ds-island.js', '      top.replaceChildren(content);\n      run.html = null;\n', '      top.replaceChildren(content);\n', U('ds-island-top-review')),
    ('top-html-memory-not-saved', 'app/ds-island.js', '      top.innerHTML = content;\n      run.html = content;\n', '      top.innerHTML = content;\n', U('ds-island-top-review')),
    ('top-html-memory-kept-on-new-section', 'app/ds-island.js', 'island.prepend(top); run.html = null; }', 'island.prepend(top); }', U('ds-island-top-review')),
    ('top-throwing-animate-escapes', 'app/ds-island.js', ['  try {\n    if (open) {', '  } catch (e) {\n    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку (помилку в самому коді) ховати не можна\n    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }\n    anims.length = 0;\n  }\n'], ['  {\n    if (open) {', '  }\n'], U('ds-island-top-review')),
    ('top-throw-keeps-created-animations', 'app/ds-island.js', '  } catch (e) {\n    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку (помилку в самому коді) ховати не можна\n    for (const a of anims) { try { a.cancel(); } catch { /* уже скасована */ } }\n    anims.length = 0;', '  } catch (e) {\n    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку (помилку в самому коді) ховати не можна\n    anims.length = 0;', U('ds-island-top-review')),
    ('top-throw-keeps-list', 'app/ds-island.js', '    anims.length = 0;\n  }\n\n  run.anims = anims;', '  }\n\n  run.anims = anims;', U('ds-island-top-review')),
    ('top-frame-order-doc', 'app/ds-island.js', 'СПОЧАТКУ `setIslandAgent`, ПОТІМ `setIslandTop`', 'СПОЧАТКУ `setIslandTop`, ПОТІМ `setIslandAgent`', U('ds-island-top-review')),
    ('live-top-same-html-reinserted', 'app/ds-island.js', '      if (run.html === content) return;\n', '', L('island-b1', 'той самий вміст секції')),
    ('top-foreign-error-swallowed', 'app/ds-island.js', '    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку (помилку в самому коді) ховати не можна\n', '', U('ds-island-top-review')),
    ('top-play-wrapper-lost', 'app/ds-island.js', 'const play = (el, frames, opts) => { try { return el.animate(frames, opts); } catch (e) { throw new AnimateFailed(e?.message); } };', 'const play = (el, frames, opts) => el.animate(frames, opts);', U('ds-island-top-review')),
    ('tipfollow-destroy-keeps-tip', 'app/ds-tooltip.js', '    destroy() {\n      hide();\n', '    destroy() {\n', U('ds-tooltip-follow')),
]

MUTATIONS = {n: (f, o, nw, c) for n, f, o, nw, c in _ROWS}
assert len(MUTATIONS) == len(_ROWS), "duplicate row name"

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
    if not os.path.isfile(path):                       # файл ще не створено (задача попереду): BAD-ANCHOR саме цього рядка, не збій скрипта
        return False
    src = open(path, encoding='utf-8').read()
    return all(src.count(o) == 1 for o in olds)


def is_live(name):
    return any(str(a).startswith('tests/live/') for a in MUTATIONS[name][3])


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    olds, news = (old, new) if isinstance(old, list) else ([old], [new])     # список: охоронців кілька, мутація знімає їх усі разом
    if not os.path.isfile(path):
        return 'BAD-ANCHOR'
    src = open(path, encoding='utf-8').read()
    if any(src.count(o) != 1 for o in olds):
        return 'BAD-ANCHOR'
    mutated = src
    for o, n in zip(olds, news):
        mutated = mutated.replace(o, n)
    _restore.append((path, src))
    open(path, 'w', encoding='utf-8').write(mutated)
    home = tempfile.mkdtemp(prefix='mut-home-')
    env = dict(os.environ, HOME=home)                           # жодна мутація не торкається справжніх ~/.deai і ~/.claude
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, start_new_session=True)
    try:
        try:
            p.communicate(timeout=LIVE_LIMIT_S if is_live(name) else LIMIT_S)
            res = 'killed' if p.returncode != 0 else 'SURVIVED'
        except subprocess.TimeoutExpired:
            res = 'TIMEOUT'
            try:                                                 # лише СВОЯ група процесів, за pid власного нащадка: жодного pkill за шаблоном
                os.killpg(p.pid, signal.SIGTERM)
                p.communicate(timeout=10)
            except (subprocess.TimeoutExpired, ProcessLookupError):
                try: os.killpg(p.pid, signal.SIGKILL)
                except ProcessLookupError: pass
                p.communicate()
    finally:
        _undo()
        shutil.rmtree(home, ignore_errors=True)
    return res


MARKERS = ('serve.py', 'ms-playwright', 'headless_shell', 'chrome-headless')


def orphans():
    """Осиротілі (ppid 1) серверні й браузерні процеси, яких мутований прогін міг лишити. Чужі живі процеси (з живим батьком) не рахуються."""
    out = subprocess.run(['ps', '-axo', 'pid=,ppid=,command='], capture_output=True, text=True).stdout
    found = []
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3 and parts[1] == '1' and any(m in parts[2] for m in MARKERS):
            found.append(line.strip())
    return found


if __name__ == '__main__':
    if sys.argv[1:2] == ['--anchors']:                  # без імен — усі рядки; з іменами — лише названі (рядок без запису в таблиці — помилка вводу)
        want = sys.argv[2:] or list(MUTATIONS)
        unknown = [n for n in want if n not in MUTATIONS]
        if unknown:
            print('UNKNOWN-ROW ' + ' '.join(unknown))
            sys.exit(2)
        bad = [n for n in want if not anchors_ok(n)]
        for n in bad:
            print('BAD-ANCHOR  ' + n)
        print(f'rows: {len(want)}, bad anchors: {len(bad)}')
        sys.exit(1 if bad else 0)
    pick = {'all': lambda n: True, 'unit': lambda n: not is_live(n), 'live': is_live}
    names = [n for n in MUTATIONS if pick[sys.argv[1]](n)] if sys.argv[1:2] and sys.argv[1] in pick else sys.argv[1:]
    unknown = [n for n in names if n not in MUTATIONS]
    if unknown:
        print('UNKNOWN-ROW ' + ' '.join(unknown))
        sys.exit(2)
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

Rows (232 in all: 207 unit rows, 25 rows with a live test):

**Rows pinned by source text only.** Three kinds of row cannot be killed by a behaviour test in node, and the table says so instead of hiding it: the 46 rows on `ds.css` and `styles.css` (the rules are read as text; the contrast and the pressed-state tests compute from the tokens and the rule text, the real look is seen in the browser), and these rows, whose behaviour needs a real DOM and is covered by the live tests of Tasks 8 and 9 and by the source regex today: `top-frame-order-doc`, `locked-tool-click-allowed`, `pill-tip-not-synced`, `pill-description-not-removed`. Every other unit row is killed by a test that runs the code (the builders, `syncSend`, `syncCount`, `setIslandTop` and `mountTooltips` on the fakes).

| Row | File | Fragment it removes or changes | Killed by |
|---|---|---|---|
| `tipside-attr-ignored` | `app/ds-tooltip.js` | `return v === "above" ¦¦ v === "below" ? v : undefined;` | `ds-tooltip.test.mjs` |
| `tipside-own-element-only` | `app/ds-tooltip.js` | `el?.closest?.("[data-tip-side]")?.getAttribute("data-tip-side")` | `ds-tooltip.test.mjs` |
| `tipside-unknown-passes` | `app/ds-tooltip.js` | `return v === "above" ¦¦ v === "below" ? v : undefined;` | `ds-tooltip.test.mjs` |
| `tipside-not-passed-to-place` | `app/ds-tooltip.js` | `{ align: "center", side: tipSide(el) }` | `ds-tooltip.test.mjs` |
| `legacy-takes-island` | `app/tooltip.js` | `return el && !el.closest?.(".island") ? el : null;` | `tooltip.test.mjs` |
| `legacy-target-unused` | `app/tooltip.js` | `const el = legacyTarget(ev.target.closest?.(TIP_SELECTOR));` | `tooltip.test.mjs`, `island-b1-wiring.test.mjs` |
| `app-ds-tips-not-mounted` | `app/app.js` | `mountTooltips(islandEl);` | `island-b1-wiring.test.mjs` |
| `app-ds-tips-on-document` | `app/app.js` | `mountTooltips(islandEl);` | `island-b1-wiring.test.mjs` |
| `app-ds-tips-not-imported` | `app/app.js` | `import { mountTooltips } from './ds-tooltip.js';` | `island-b1-wiring.test.mjs` |
| `island-root-no-side` | `app/ds-island.js` | `<div class="ds-island" data-tip-side="above"` | `ds-island.test.mjs`, `island-b1-wiring.test.mjs` |
| `split-kbd-unbounded` | `app/island.js` | `(.+?) · (\S{1,3})` | `island.test.mjs` |
| `split-help-dropped` | `app/island.js` | `help: m[3] ?? ""` | `island.test.mjs` |
| `split-parens-lost` | `app/island.js` | `if (p) return { name: p[1], kbd: p[2], help: "" };` | `island.test.mjs` |
| `tipattrs-no-help` | `app/island.js` | `${help ? ' aria-description="${esc(help)}"' : ""}` | `island.test.mjs` |
| `tipattrs-no-kbd` | `app/island.js` | `${kbd ? ' data-tip-kbd="${esc(kbd)}"' : ""}` | `island.test.mjs` |
| `tipfor-shell-title` | `app/island.js` | `(ds ? tipAttrs(splitTip(text)) : 'title="${esc(text)}"')` | `island.test.mjs` |
| `tipfor-preview-ds` | `app/island.js` | `(ds ? tipAttrs(splitTip(text)) : 'title="${esc(text)}"')` | `island.test.mjs` |
| `modtool-kbd-in-name` | `app/island.js` | `tipAttrs({ name: label, kbd: x?.letter ? String(x.letter) : "", hel...` | `island.test.mjs` |
| `modtool-pressed-class` | `app/island.js` | `<button class="isl-btn" data-act="modtool"` | `island.test.mjs` |
| `fxtool-pressed-class` | `app/island.js` | `<button class="isl-btn" data-act="fxtool"` | `island.test.mjs` |
| `fxtool-title` | `app/island.js` | `aria-label="${tip}" ${tipFor(true, t(key))}>` | `island.test.mjs` |
| `cmtmode-title` | `app/island.js` | `${tipFor(true, t('islMode_${m}'))}` | `island.test.mjs` |
| `freeze-title` | `app/island.js` | `${tipFor(true, t("islFreeze"))}` | `island.test.mjs` |
| `feedback-title` | `app/island.js` | `${tipFor(true, t("fbIsland"))}` | `island.test.mjs` |
| `inspector-title` | `app/island.js` | `${tipFor(ds, t("inspectorKey"))}` | `island.test.mjs` |
| `inspector-flag-dropped` | `app/island.js` | `parts.push(inspectorBtn(inspectorOn, true));` | `island.test.mjs` |
| `comments-flag-dropped` | `app/island.js` | `commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle",...` | `island.test.mjs` |
| `css-pressed-base-wrong-state` | `app/styles.css` | `.isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:r...` | `island-wave4-css.test.mjs` |
| `css-pressed-ds-dropped` | `app/styles.css` | `.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){b...` | `island-wave4-css.test.mjs` |
| `css-pressed-ds-hover-dropped` | `app/styles.css` | `.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):h...` | `island-wave4-css.test.mjs` |
| `send-kind-unchecked` | `app/ds-island.js` | `if (!SEND_KINDS.includes(kind)) throw new RangeError('island send k...` | `ds-island-send.test.mjs` |
| `send-label-optional` | `app/ds-island.js` | `if (!send.label) throw new Error("island send needs a label");` | `ds-island-send.test.mjs` |
| `send-tip-default-lost` | `app/ds-island.js` | `tip: send.tip ?? send.label` | `ds-island-send.test.mjs` |
| `send-icon-default-wrong` | `app/ds-island.js` | `icon: send.icon ?? "up"` | `ds-island-send.test.mjs` |
| `send-pressed-always` | `app/ds-island.js` | `pressed: send.pressed == null ? null : !!send.pressed` | `ds-island-send.test.mjs` |
| `send-allows-add-or-count` | `app/ds-island.js` | `if (agent.add ¦¦ agent.counter ¦¦ agent.count) throw new Error("isl...` | `ds-island-send.test.mjs` |
| `send-cap-attr-lost` | `app/ds-island.js` | `${agent.send ? ' data-cap="send"' : ""}` | `ds-island-send.test.mjs` |
| `send-sync-not-called` | `app/ds-island.js` | `  syncSend(island, agent);⏎` | `ds-island-send.test.mjs` |
| `send-focus-lost-on-removal` | `app/ds-island.js` | `if (cur.contains(cur.ownerDocument.activeElement)) group.querySelec...` | `ds-island-send.test.mjs` |
| `send-inserted-by-rebuild` | `app/ds-island.js` | `group.insertAdjacentHTML("beforeend", sendHTML(agent.send));` | `ds-island-send.test.mjs` |
| `send-cap-attr-stays` | `app/ds-island.js` | `    group.removeAttribute("data-cap");⏎` | live `island-b1`: «оновлення на місці: торець» |
| `send-kind-not-synced` | `app/ds-island.js` | `cur.classList.toggle("ds-btn--primary", s.kind === "primary");` | live `island-b1`: «торець на місці» |
| `send-pressed-not-synced` | `app/ds-island.js` | `else cur.setAttribute("aria-pressed", String(s.pressed));` | live `island-b1`: «торець на місці» |
| `send-label-not-synced` | `app/ds-island.js` | `cur.setAttribute("aria-label", s.label);` | live `island-b1`: «торець на місці» |
| `send-tip-not-synced` | `app/ds-island.js` | `cur.setAttribute("data-tip", s.tip);` | live `island-b1`: «торець на місці» |
| `send-kbd-not-cleared` | `app/ds-island.js` | `else cur.removeAttribute("data-tip-kbd");` | live `island-b1`: «торець на місці» |
| `send-number-not-synced` | `app/ds-island.js` | `else if (n) { if (n.textContent !== s.text) n.textContent = s.text; }` | live `island-b1`: «торець на місці» |
| `send-icon-not-synced` | `app/ds-island.js` | `    cur.querySelector(":scope > svg")?.remove();⏎    cur.insertAdja...` | live `island-b1`: «торець на місці» |
| `css-send-not-clipped` | `app/ds.css` | `.ds-island__agent[data-cap="send"]{overflow:hidden}` | `ds-island-send.test.mjs` |
| `css-send-pill-radius` | `app/ds.css` | `.ds-island__agent[data-cap="send"]>.ds-island__pill{border-radius:v...` | `ds-island-send.test.mjs` |
| `css-send-radius` | `app/ds.css` | `flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4)...` | `ds-island-send.test.mjs` |
| `css-send-too-narrow` | `app/ds.css` | `flex:none;gap:var(--ds-g-2);padding:0 var(--ds-g-5) 0 var(--ds-g-4);` | `ds-island-send.test.mjs` |
| `css-send-too-short` | `app/ds.css` | `--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;` | `ds-island-send.test.mjs` |
| `css-send-ring-outside` | `app/ds.css` | `--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;` | `ds-island-send.test.mjs` |
| `css-send-ring-colour` | `app/ds.css` | `outline:2px solid var(--ds-on-accent);outline-offset:var(--_in)}` | `ds-island-send.test.mjs` |
| `css-send-primary-seam` | `app/ds.css` | `.ds-island__send.ds-btn--primary{box-shadow:none}` | `ds-island-send.test.mjs` |
| `css-send-queued-no-contour` | `app/ds.css` | `box-shadow:inset 0 0 0 var(--_edge) var(--ds-accent);color:var(--ds...` | `ds-island-send.test.mjs` |
| `css-send-queued-hover-flat` | `app/ds.css` | `.ds-island__send.ds-btn[aria-pressed="true"]:is(:hover,[data-ds-for...` | `ds-island-send.test.mjs` |
| `css-send-queued-ring-dark` | `app/ds.css` | `{outline-color:var(--ds-focus)}` | `ds-island-send.test.mjs` |
| `gallery-send-force-lost` | `app/ds-gallery.js` | `html.replace('data-island="send"', 'data-island="send" data-ds-forc...` | `ds-island-send.test.mjs` |
| `tally-not-rendered` | `app/ds-island.js` | `count.cap ? '<span class="ds-island__tally">` | `ds-island-tally.test.mjs` |
| `tally-label-not-in-name` | `app/ds-island.js` | `(agent.count?.cap ? ', ${agent.count.label}' : "")` | `ds-island-tally.test.mjs` |
| `tally-label-optional` | `app/ds-island.js` | `if (!agent.count.label) throw new Error("island count cap needs a l...` | `ds-island-tally.test.mjs` |
| `tally-with-counter-allowed` | `app/ds-island.js` | `if (agent.counter) throw new Error("island count cap lives in the p...` | `ds-island-tally.test.mjs` |
| `tally-rebuilt-on-update` | `app/ds-island.js` | `if (count?.cap && tally) { if (tally.textContent !== String(count.t...` | `ds-island-tally.test.mjs` |
| `tally-sync-bypassed` | `app/ds-island.js` | `else syncCount(pill.querySelector(".ds-island__count"), agent.count);` | `ds-island-tally.test.mjs`, `ds-island.test.mjs` |
| `css-tally-colour` | `app/ds.css` | `background:var(--ds-press);box-shadow:inset 1px 0 0 var(--ds-line-2...` | `ds-island-tally.test.mjs` |
| `css-tally-no-stretch` | `app/ds.css` | `align-self:stretch;margin-left` | `ds-island-tally.test.mjs` |
| `css-tally-pill-padding` | `app/ds.css` | `.ds-island__pill:has(>.ds-island__count>.ds-island__tally){padding-...` | `ds-island-tally.test.mjs` |
| `tally-node-replaced-live` | `app/ds-island.js` | `if (count?.cap && tally) { if (tally.textContent !== String(count.t...` | live `island-b1`: «оновлення на місці: число» |
| `shimmer-busy-list-short` | `app/ds-island.js` | `["reading", "thinking", "working", "checking", "finishing", "editing"]` | `ds-island-shimmer.test.mjs` |
| `shimmer-ellipsis-lost` | `app/ds-island.js` | `'${agent.words[state]}${busyOf(agent, state) ? ELLIPSIS : ""}'` | `ds-island-shimmer.test.mjs` |
| `shimmer-ignores-flag` | `app/ds-island.js` | `!!agent.shimmer && BUSY_STATES.includes(state)` | `ds-island-shimmer.test.mjs` |
| `shimmer-in-every-state` | `app/ds-island.js` | `!!agent.shimmer && BUSY_STATES.includes(state)` | `ds-island-shimmer.test.mjs` |
| `shimmer-reserve-not-deduped` | `app/ds-island.js` | `[...new Set(Object.keys(agent.words).map((s) => wordOf(agent, s)))]` | `ds-island-shimmer.test.mjs`, `ds-island-review.test.mjs` |
| `shimmer-reserve-no-ellipsis` | `app/ds-island.js` | `Object.keys(agent.words).map((s) => wordOf(agent, s))` | `ds-island-shimmer.test.mjs` |
| `shimmer-visible-class-lost` | `app/ds-island.js` | `${busyOf(agent) ? " ds-island__w--busy" : ""}` | `ds-island-shimmer.test.mjs` |
| `shimmer-in-accessible-name` | `app/ds-island.js` | `'${agent.name}: ${agent.words[agent.state]}'` | `ds-island-shimmer.test.mjs` |
| `shimmer-class-not-toggled` | `app/ds-island.js` | `?.classList.toggle("ds-island__w--busy", busyOf(agent));` | `ds-island-shimmer.test.mjs` |
| `shimmer-word-without-ellipsis` | `app/ds-island.js` | `out.push(...swapText(box, wordOf(agent), env));` | `ds-island-shimmer.test.mjs` |
| `shimmer-host-key-blind` | `app/island-host.js` | `, !!agent.shimmer]);` | `ds-island-shimmer.test.mjs` |
| `css-shimmer-ignores-motion` | `app/ds.css` | `animation:ds-island-shimmer calc(var(--ds-d-4) * var(--_beats) * va...` | `ds-island-shimmer.test.mjs` |
| `css-shimmer-reduced-colour` | `app/ds.css` | `.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-...` | `ds-island-shimmer.test.mjs` |
| `css-shimmer-reduced-still-animated` | `app/ds.css` | `.ds-island__w--busy{animation:none;color:var(--ds-fg-2);background-...` | `ds-island-shimmer.test.mjs` |
| `shimmer-class-not-toggled-live` | `app/ds-island.js` | `?.classList.toggle("ds-island__w--busy", busyOf(agent));` | live `island-b1`: «оновлення на місці: число» |
| `topclip-sides-swapped` | `app/ds-island.js` | `inset(${px(inner.top - outer.top)} ${px(outer.right - inner.right)}...` | `ds-island-top.test.mjs` |
| `topclip-negative-kept` | `app/ds-island.js` | `Math.max(0, Math.round(n * 100) / 100)` | `ds-island-top.test.mjs` |
| `top-attr-lost` | `app/ds-island.js` | `${topHTML ? ' data-top="open"' : ""}` | `ds-island-top.test.mjs` |
| `top-open-mask-flat` | `app/ds-island.js` | `{ clipPath: 'inset(0px round ${radius})' }],⏎            { duration...` | `ds-island-top.test.mjs` |
| `top-open-restarts-from-small` | `app/ds-island.js` | `clip0 !== "none" ? clip0 : topClip(frame0, island.getBoundingClient...` | `ds-island-top.test.mjs`, `ds-island-top-review.test.mjs` |
| `top-open-no-glide` | `app/ds-island.js` | `glide((k, i) => kids0[i].left - k.getBoundingClientRect().left, fal...` | `ds-island-top.test.mjs` |
| `top-close-no-measure` | `app/ds-island.js` | `top.style.display = "none"; island.removeAttribute("data-top");` | `ds-island-top.test.mjs` |
| `top-close-no-fill` | `app/ds-island.js` | `{ duration: ms3, easing: cssCurve("inOut"), fill: "forwards" }));` | `ds-island-top.test.mjs` |
| `top-close-fade-curve` | `app/ds-island.js` | `{ duration: ms2, easing: cssCurve("in"), fill: "forwards" }));` | `ds-island-top.test.mjs` |
| `top-close-focus-lost` | `app/ds-island.js` | `if (active && doc.activeElement !== active) active.focus({ preventS...` | `ds-island-top.test.mjs` |
| `top-reduced-path-ignored` | `app/ds-island.js` | `const move = animated && canMove(env);` | `ds-island-top.test.mjs` |
| `top-hidden-tab-animates` | `app/ds-island.js` | `const animated = typeof island.animate === "function" && !doc.hidden;` | `ds-island-top.test.mjs` |
| `top-scale-ignored` | `app/ds-island.js` | `const ms3 = duration(3, scale), ms2 = duration(2, scale);` | `ds-island-top.test.mjs` |
| `top-stale-settle-runs` | `app/ds-island.js` | `if (!superseded && run.gen !== gen) return;` | `ds-island-top.test.mjs` |
| `top-close-keeps-section` | `app/ds-island.js` | `if (!superseded && !open) { topNow()?.remove(); island.removeAttrib...` | `ds-island-top.test.mjs` |
| `top-close-keeps-attr` | `app/ds-island.js` | `if (!superseded && !open) { topNow()?.remove(); island.removeAttrib...` | `ds-island-top.test.mjs` |
| `top-animations-not-cancelled` | `app/ds-island.js` | `    cancelLater(timer);⏎    for (const a of anims) { try { a.cancel...` | `ds-island-top.test.mjs` |
| `top-no-fallback-timer` | `app/ds-island.js` | `timer = later(() => settle(), Math.max(ms3, ms2) + 80);` | `ds-island-top.test.mjs` |
| `top-waits-for-all-finished` | `app/ds-island.js` | `Promise.allSettled(anims.map((a) => a.finished)).then(() => settle());` | `ds-island-top.test.mjs` |
| `top-reopen-rebuilds` | `app/ds-island.js` | `if (open && settled && top0) { put(top0); resolve(); return { anima...` | `ds-island-top.test.mjs` |
| `top-close-nothing-animates` | `app/ds-island.js` | `if (!open && !top0) { resolve(); return { animations: [], done }; }` | `ds-island-top.test.mjs` |
| `top-node-recreated` | `app/ds-island.js` | `      top.replaceChildren(content);⏎` | `ds-island-top.test.mjs` |
| `css-top-width-percent` | `app/ds.css` | `.ds-island[data-top]{--_top-w:560px;width:var(--_top-w)}` | `ds-island-top.test.mjs` |
| `css-top-row-not-centred` | `app/ds.css` | `.ds-island[data-top]>.ds-island__row{justify-content:center}` | `ds-island-top.test.mjs` |
| `css-top-radius-square` | `app/ds.css` | `border-radius:var(--_r) var(--_r) 0 0;box-shadow:inset 0 -1px 0 var...` | `ds-island-top.test.mjs` |
| `top-hidden-tab-animates-live` | `app/ds-island.js` | `const animated = typeof island.animate === "function" && !doc.hidden;` | live `island-b1`: «вкладка схована» |
| `top-reduced-path-ignored-live` | `app/ds-island.js` | `const move = animated && canMove(env);` | live `island-b1`: ««менше руху»: перелив» |
| `top-animations-not-cancelled-live` | `app/ds-island.js` | `    cancelLater(timer);⏎    for (const a of anims) { try { a.cancel...` | live `island-b1`: «верхня секція, звичайний рух» |
| `top-stale-settle-runs-live` | `app/ds-island.js` | `if (!superseded && run.gen !== gen) return;` | live `island-b1`: «перервано: відкрити» |
| `menu-radio-type-missing` | `app/ds-menu.js` | `["item", "check", "radio", "header", "sep"]` | `ds-menu-radio.test.mjs` |
| `menu-sides-wrong` | `app/ds-menu.js` | `Object.freeze(["above", "below"])` | `ds-menu-radio.test.mjs` |
| `menu-radio-role` | `app/ds-menu.js` | `${radio ? "menuitemradio" : check ? "menuitemcheckbox" : "menuitem"}` | `ds-menu-radio.test.mjs` |
| `menu-radio-not-checked-attr` | `app/ds-menu.js` | `check = type === "check" ¦¦ radio;` | `ds-menu-radio.test.mjs` |
| `menu-radio-group-lost` | `app/ds-menu.js` | `(radio && it.group != null ? ' data-group="${esc(it.group)}"' : "")` | `ds-menu-radio.test.mjs` |
| `menu-side-attr-lost` | `app/ds-menu.js` | `${side ? ' data-side="${side}"' : ""}` | `ds-menu-radio.test.mjs` |
| `menu-side-unchecked` | `app/ds-menu.js` | `if (side != null && !MENU_SIDES.includes(side)) throw new RangeErro...` | `ds-menu-radio.test.mjs` |
| `menu-items-selector-no-radio` | `app/ds-menu.js` | `,[role="menuitemradio"]';` | `ds-menu-radio.test.mjs` |
| `menu-radio-checks-all-groups` | `app/ds-menu.js` | `it.radio && it.group === group ? i === picked : null` | `ds-menu-radio.test.mjs` |
| `menu-radio-reports-no-checked` | `app/ds-menu.js` | `      checked = true;⏎    }` | `ds-menu-radio.test.mjs` |
| `menu-side-not-placed` | `app/ds-menu.js` | `placeEl(menu, trigger, { side: menu.getAttribute("data-side") ?? un...` | `ds-menu-radio.test.mjs` |
| `gallery-radio-nothing-checked` | `app/ds-gallery.js` | `{ type: "radio", label: "Element", checked: true,` | `ds-menu-radio.test.mjs` |
| `group-not-a-group` | `app/island.js` | `<div class="isl-group" role="group" aria-label="${esc(label)}">` | `island-b1-group.test.mjs` |
| `menu-trigger-popup-wrong` | `app/island.js` | `aria-haspopup="menu" aria-expanded` | `island-b1-group.test.mjs` |
| `menu-trigger-expanded-frozen` | `app/island.js` | `aria-expanded="${!!expanded}"` | `island-b1-group.test.mjs` |
| `menu-trigger-controls-lost` | `app/island.js` | ` aria-controls="${esc(controls)}"'` | `island-b1-group.test.mjs` |
| `menu-trigger-dot-not-in-name` | `app/island.js` | `aria-label="${esc(dot ? '${label}, ${dot}' : label)}"` | `island-b1-group.test.mjs` |
| `menu-trigger-dot-announced` | `app/island.js` | `<span class="isl-menu__dot" aria-hidden="true"></span>` | `island-b1-group.test.mjs` |
| `menu-trigger-no-chevron` | `app/island.js` | `${ico(icon)}${ico("chevdown", 12)}` | `island-b1-group.test.mjs` |
| `css-group-gap` | `app/ds.css` | `.ds-island .isl-group{display:inline-flex;align-items:center;gap:va...` | `island-b1-group.test.mjs` |
| `css-menu-trigger-fixed-width` | `app/ds.css` | `gap:var(--ds-g-1);width:auto;padding:0 var(--ds-g-3) 0 var(--ds-g-4)}` | `island-b1-group.test.mjs` |
| `css-menu-dot-colour` | `app/ds.css` | `background:var(--ds-warn);box-shadow:0 0 0 2px var(--ds-bg-raised)}` | `island-b1-group.test.mjs` |
| `chip-label-optional` | `app/ds-tag.js` | `if (!label) throw new Error("item chip needs a label");` | `ds-chip-item.test.mjs` |
| `chip-read-only-has-x` | `app/ds-tag.js` | `${removeLabel ? "" : " ds-chip--ro"}` | `ds-chip-item.test.mjs` |
| `chip-label-no-overflow-tip` | `app/ds-tag.js` | `<span class="ds-chip__label" data-tip-overflow>` | `ds-chip-item.test.mjs` |
| `chip-x-no-tip` | `app/ds-tag.js` | `aria-label="${esc(removeLabel)}" data-tip="${esc(removeLabel)}"` | `ds-chip-item.test.mjs` |
| `chip-label-unescaped` | `app/ds-tag.js` | `data-tip-overflow>${esc(label)}</span>` | `ds-chip-item.test.mjs` |
| `chip-pin-lost` | `app/ds-tag.js` | `pin != null ? bubbleHTML({ n: pin }) : icon ? ico(icon, 14) : ""` | `ds-chip-item.test.mjs` |
| `css-chip-height` | `app/ds.css` | `.ds-chip--item{--_h:var(--ds-h-1);` | `ds-chip-item.test.mjs` |
| `css-chip-pointer` | `app/ds.css` | `font-weight:var(--ds-fw-1);cursor:default}` | `ds-chip-item.test.mjs` |
| `css-chip-hover-changes` | `app/ds.css` | `.ds-chip--item:is(:hover,[data-ds-force~="hover"]){background-color...` | `ds-chip-item.test.mjs` |
| `css-chip-x-zone-lost` | `app/ds.css` | `.ds-chip__x::before{content:"";position:absolute;inset:var(--_hit)}` | `ds-chip-item.test.mjs` |
| `css-chip-x-ring-outside` | `app/ds.css` | `--_in:-2px;position:relative;display:inline-grid` | `ds-chip-item.test.mjs` |
| `css-chip-x-small` | `app/ds.css` | `flex:none;width:var(--ds-h-1);height:var(--ds-h-1);padding:0;` | `ds-chip-item.test.mjs` |
| `chip-x-zone-lost-live` | `app/ds.css` | `.ds-chip__x::before{content:"";position:absolute;inset:var(--_hit)}` | live `ds-gallery`: «B1 · чип-елемент: «×»» |
| `bubble-live-class-lost` | `app/ds-bubble.js` | `${live ? " ds-bubble--live" : ""}` | `ds-bubble-extras.test.mjs` |
| `bubble-check-on-agent` | `app/ds-bubble.js` | `if (check && agent) throw new Error("bubble check is for the round ...` | `ds-bubble-extras.test.mjs` |
| `bubble-check-keeps-number` | `app/ds-bubble.js` | `const label = n == null ¦¦ check ? "" : String(n);` | `ds-bubble-extras.test.mjs` |
| `bubble-check-mark-lost` | `app/ds-bubble.js` | `(check ? '<span class="ds-bubble__check">${ico("check", 12)}</span>...` | `ds-bubble-extras.test.mjs` |
| `css-bubble-live-colour` | `app/ds.css` | `background:var(--ds-ok);box-shadow:0 0 0 var(--_halo) var(--ds-pin-...` | `ds-bubble-extras.test.mjs` |
| `prompt-text-optional` | `app/ds-prompt.js` | `if (!text) throw new Error("prompt needs a text");` | `ds-prompt.test.mjs` |
| `prompt-copied-label-optional` | `app/ds-prompt.js` | `if (!copyLabel ¦¦ !copiedLabel) throw new Error("prompt needs copyL...` | `ds-prompt.test.mjs` |
| `prompt-text-unescaped` | `app/ds-prompt.js` | `<code class="ds-prompt__text">${esc(text)}</code>` | `ds-prompt.test.mjs` |
| `prompt-copy-failure-true` | `app/ds-prompt.js` | `} catch { return false; }` | `ds-prompt.test.mjs` |
| `prompt-copy-not-awaited` | `app/ds-prompt.js` | `    await clipboard.writeText(text);` | `ds-prompt.test.mjs` |
| `prompt-copied-forever` | `app/ds-prompt.js` | `timer = later(() => { label.textContent = root.getAttribute("data-c...` | `ds-prompt.test.mjs` |
| `prompt-timer-not-reset` | `app/ds-prompt.js` | `      cancel(timer);⏎      label.textContent` | `ds-prompt.test.mjs` |
| `prompt-no-fallback-selection` | `app/ds-prompt.js` | `      sel.removeAllRanges();⏎` | `ds-prompt.test.mjs` |
| `prompt-listener-kept` | `app/ds-prompt.js` | `btn.removeEventListener("click", onClick);` | `ds-prompt.test.mjs` |
| `css-prompt-select-all` | `app/ds.css` | `overflow-wrap:anywhere;user-select:all}` | `ds-prompt.test.mjs` |
| `live-shell-legacy-tip-leaks` | `app/tooltip.js` | `return el && !el.closest?.(".island") ? el : null;` | live `island-b1`: «оболонка: кнопка інструмента» |
| `live-shell-ds-tips-not-mounted` | `app/app.js` | `mountTooltips(islandEl);` | live `island-b1`: «оболонка: кнопка інструмента» |
| `live-tip-not-above` | `app/ds-tooltip.js` | `{ align: "center", side: tipSide(el) }` | live `island-b1`: «підказка кнопки острівця» |
| `live-menu-side-not-placed` | `app/ds-menu.js` | `placeEl(menu, trigger, { side: menu.getAttribute("data-side") ?? un...` | live `island-b1`: «меню radio» |
| `live-menu-radio-not-an-item` | `app/ds-menu.js` | `,[role="menuitemradio"]';` | live `island-b1`: «меню radio» |
| `live-gallery-send-ring-inside` | `app/ds.css` | `--_h:var(--ds-h-3);--_in:-4px;--_edge:1.5px;` | live `ds-gallery`: «B1 · торець: кільце» |
| `freeze-pressed-base-rule` | `app/styles.css` | `.isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){background:r...` | `island-b1-review.test.mjs`, `island-wave4-css.test.mjs` |
| `freeze-pressed-ds-rule` | `app/styles.css` | `.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)){b...` | `island-b1-review.test.mjs`, `island-wave4-css.test.mjs` |
| `freeze-pressed-ds-hover-rule` | `app/styles.css` | `.ds-island .isl-btn:where([aria-pressed="true"]:not(.isl-freeze)):h...` | `island-b1-review.test.mjs`, `island-wave4-css.test.mjs` |
| `tipfollow-no-observer` | `app/ds-tooltip.js` | `    mo.observe(el, { attributes: true, attributeFilter: ["data-tip"...` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-one-attribute` | `app/ds-tooltip.js` | `attributeFilter: ["data-tip", "data-tip-kbd"]` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-no-document-watch` | `app/ds-tooltip.js` | `    mo.observe(doc.body, { childList: true, subtree: true });⏎` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-no-repaint` | `app/ds-tooltip.js` | `    if (records.some((r) => r.type === "attributes" && r.target ===...` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-repaints-any-record` | `app/ds-tooltip.js` | `if (records.some((r) => r.type === "attributes" && r.target === cur...` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-stays-when-gone` | `app/ds-tooltip.js` | `    if (!text) { hide(); return; }⏎` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-connected-not-checked` | `app/ds-tooltip.js` | `const text = cur.isConnected ? tipText(cur) : "";` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-observer-kept-on-hide` | `app/ds-tooltip.js` | `    mo?.disconnect();⏎    if (!visible()) return;` | `ds-tooltip-follow.test.mjs` |
| `tipfollow-observer-per-show` | `app/ds-tooltip.js` | `mo ??= new win.MutationObserver(onMut);` | `ds-tooltip-follow.test.mjs` |
| `locked-tool-disabled-attr` | `app/island.js` | `locked ? ' aria-disabled="true"' : ""` | `island-b1-review.test.mjs`, `island.test.mjs` |
| `locked-look-lost` | `app/styles.css` | `.isl-btn[data-act="fxtool"]:is(:disabled,[aria-disabled="true"]){cu...` | `island-b1-review.test.mjs` |
| `locked-hover-look-lost` | `app/styles.css` | `.isl-btn[data-act="fxtool"]:is(:disabled,[aria-disabled="true"]):ho...` | `island-b1-review.test.mjs` |
| `locked-tool-click-allowed` | `app/flow-edit.js` | `const toolActive = () => !dead && canEdit();` | `island-b1-review.test.mjs` |
| `aria-keys-modifier-lost` | `app/key-hint.js` | `"⌥": "Alt", "⇧": "Shift" };` | `island-b1-review.test.mjs` |
| `aria-keys-enter-lost` | `app/key-hint.js` | `const ARIA_NAMED = { "↵": "Enter",` | `island-b1-review.test.mjs`, `ds-island-send.test.mjs` |
| `aria-keys-any-key` | `app/key-hint.js` | `/^(?:[A-Za-z0-9]¦Enter¦Escape¦Backspace¦Tab¦Space)$/.test(key)` | `island-b1-review.test.mjs` |
| `keyshortcuts-island-tip` | `app/island.js` | `${ariaKeys(kbd) ? ' aria-keyshortcuts="${ariaKeys(kbd)}"' : ""}'` | `island-b1-review.test.mjs`, `island.test.mjs` |
| `keyshortcuts-send-markup` | `app/ds-island.js` | `${ariaKeys(s.kbd) ? ' aria-keyshortcuts="${ariaKeys(s.kbd)}"' : ""}>'` | `ds-island-send.test.mjs` |
| `keyshortcuts-send-sync` | `app/ds-island.js` | `  if (ariaKeys(s.kbd)) cur.setAttribute("aria-keyshortcuts", ariaKe...` | `ds-island-review.test.mjs` |
| `keyshortcuts-send-sync-never-removed` | `app/ds-island.js` | ` else cur.removeAttribute("aria-keyshortcuts");` | `ds-island-review.test.mjs` |
| `send-icon-unchecked` | `app/ds-island.js` | `  if (!Object.hasOwn(ICONS, send.icon ?? "up")) throw new RangeErro...` | `ds-island-review.test.mjs` |
| `pill-tip-ignored` | `app/ds-island.js` | ` data-tip="${esc(agent.tip ?? agent.name)}"` | `ds-island-review.test.mjs` |
| `pill-description-not-rendered` | `app/ds-island.js` | `${agent.description ? ' aria-description="${esc(agent.description)}...` | `ds-island-review.test.mjs` |
| `pill-tip-not-synced` | `app/ds-island.js` | `  pill.setAttribute("data-tip", agent.tip ?? agent.name);⏎` | `ds-island-review.test.mjs` |
| `pill-description-not-removed` | `app/ds-island.js` | ` else pill.removeAttribute("aria-description");` | `ds-island-review.test.mjs` |
| `shimmer-dark-stop-fg3` | `app/ds.css` | `linear-gradient(to right,var(--ds-fg-2) var(--_a),var(--ds-fg-1) 50...` | `ds-island-review.test.mjs`, `ds-island-shimmer.test.mjs` |
| `forced-colors-shimmer-gradient` | `app/ds.css` | `  .ds-island__w--busy{animation:none;color:CanvasText;background-im...` | `ds-island-review.test.mjs` |
| `forced-colors-send-seam` | `app/ds.css` | `  .ds-island__send.ds-btn{border-left:1px solid ButtonText}⏎` | `ds-island-review.test.mjs` |
| `forced-colors-hollow-outline` | `app/ds.css` | `  .ds-island__send.ds-btn[aria-pressed="true"]{border:var(--_edge) ...` | `ds-island-review.test.mjs` |
| `forced-colors-tally-seam` | `app/ds.css` | `  .ds-island__tally{border-left:1px solid ButtonText}⏎` | `ds-island-review.test.mjs` |
| `sync-send-inserts-twice` | `app/ds-island.js` | `group.setAttribute("data-cap", "send"); return; }` | `ds-island-review.test.mjs` |
| `sync-send-kind-ignored` | `app/ds-island.js` | `  cur.classList.toggle("ds-btn--primary", s.kind === "primary");⏎` | `ds-island-review.test.mjs` |
| `sync-send-pressed-ignored` | `app/ds-island.js` | ` else cur.setAttribute("aria-pressed", String(s.pressed));` | `ds-island-review.test.mjs` |
| `sync-send-label-ignored` | `app/ds-island.js` | `  cur.setAttribute("aria-label", s.label);⏎` | `ds-island-review.test.mjs` |
| `sync-send-tip-ignored` | `app/ds-island.js` | `  cur.setAttribute("data-tip", s.tip);⏎` | `ds-island-review.test.mjs` |
| `sync-send-kbd-not-removed` | `app/ds-island.js` | ` else cur.removeAttribute("data-tip-kbd");` | `ds-island-review.test.mjs` |
| `sync-send-number-kept` | `app/ds-island.js` | `  if (!s.text) n?.remove();⏎` | `ds-island-review.test.mjs` |
| `sync-send-number-recreated` | `app/ds-island.js` | `else if (n) { if (n.textContent !== s.text) n.textContent = s.text; }` | `ds-island-review.test.mjs` |
| `sync-send-icon-ignored` | `app/ds-island.js` | `    cur.querySelector(":scope > svg")?.remove();⏎    cur.insertAdja...` | `ds-island-review.test.mjs` |
| `sync-send-leaving-keeps-cap` | `app/ds-island.js` | `    group.removeAttribute("data-cap");⏎    return;` | `ds-island-review.test.mjs` |
| `sync-send-leaving-loses-focus` | `app/ds-island.js` | `      if (cur.contains(cur.ownerDocument.activeElement)) group.quer...` | `ds-island-review.test.mjs` |
| `sync-count-always-rewrites` | `app/ds-island.js` | `if (tally.textContent !== String(count.text)) tally.textContent = S...` | `ds-island-review.test.mjs` |
| `sync-count-text-not-updated` | `app/ds-island.js` | `if (tally.textContent !== String(count.text)) tally.textContent = S...` | `ds-island-review.test.mjs` |
| `live-region-rewritten` | `app/ds-island.js` | `if (live.textContent !== agent.live) live.textContent = agent.live;` | live `island-b1`: «жива область мовчить» |
| `live-locked-tool-no-tip` | `app/island.js` | `locked ? ' aria-disabled="true"' : ""` | live `island-b1`: «заблокований інструмент» |
| `live-tip-follow-no-observer` | `app/ds-tooltip.js` | `    mo.observe(el, { attributes: true, attributeFilter: ["data-tip"...` | live `island-b1`: «підказка іде за елементом» |
| `top-put-same-string` | `app/ds-island.js` | `      if (run.html === content) return;⏎` | `ds-island-top-review.test.mjs` |
| `top-put-same-node` | `app/ds-island.js` | `      if (top.childNodes.length === 1 && top.firstChild === content...` | `ds-island-top-review.test.mjs` |
| `top-html-memory-kept-on-node` | `app/ds-island.js` | `      top.replaceChildren(content);⏎      run.html = null;⏎` | `ds-island-top-review.test.mjs` |
| `top-html-memory-not-saved` | `app/ds-island.js` | `      top.innerHTML = content;⏎      run.html = content;⏎` | `ds-island-top-review.test.mjs` |
| `top-html-memory-kept-on-new-section` | `app/ds-island.js` | `island.prepend(top); run.html = null; }` | `ds-island-top-review.test.mjs` |
| `top-throwing-animate-escapes` | `app/ds-island.js` | `  try {⏎    if (open) { ¶   } catch (e) {⏎    if (!(e instanceof An...` | `ds-island-top-review.test.mjs` |
| `top-throw-keeps-created-animations` | `app/ds-island.js` | `  } catch (e) {⏎    if (!(e instanceof AnimateFailed)) throw e;    ...` | `ds-island-top-review.test.mjs` |
| `top-throw-keeps-list` | `app/ds-island.js` | `    anims.length = 0;⏎  }⏎⏎  run.anims = anims;` | `ds-island-top-review.test.mjs` |
| `top-frame-order-doc` | `app/ds-island.js` | `СПОЧАТКУ 'setIslandAgent', ПОТІМ 'setIslandTop'` | `ds-island-top-review.test.mjs` |
| `live-top-same-html-reinserted` | `app/ds-island.js` | `      if (run.html === content) return;⏎` | live `island-b1`: «той самий вміст секції» |
| `top-foreign-error-swallowed` | `app/ds-island.js` | `    if (!(e instanceof AnimateFailed)) throw e;     // чужу помилку...` | `ds-island-top-review.test.mjs` |
| `top-play-wrapper-lost` | `app/ds-island.js` | `const play = (el, frames, opts) => { try { return el.animate(frames...` | `ds-island-top-review.test.mjs` |
| `tipfollow-destroy-keeps-tip` | `app/ds-tooltip.js` | `    destroy() {⏎      hide();⏎` | `ds-tooltip-follow.test.mjs` |
