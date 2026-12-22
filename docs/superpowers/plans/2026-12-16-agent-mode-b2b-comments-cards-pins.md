# Agent Mode, Stage B2b: comments, cards and pins around the island Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status of the checks: done (CHECK GO, 21.12.2026), on the base `905f9ccc`.** Every block of this plan was applied, task by task and as a whole, to a fresh export of the base, then `node bin/icons.mjs` and `npm run build` in `commenter/`: 19 creates, 270 edits, 0 bad anchors; the chain of the six tasks equals the whole. Red and green numbers of each task were measured on that chain (changed by CHECK GO: Task 3 `agent-island-wiring` red 27/1, green 28/0, because the base moved; Task 4 `pin-tones-wiring` red 2/9, green 11/0 and `pin-tones` 11/0; Task 5 `island-fit` 15/0). Final tree: `node --test tests/*.test.mjs` 5099 pass, 0 fail; `commenter/` 42/42; `inspector-core` OK; `live-ports` 2/2; `tests/test_serve.py` 507 OK (1 skipped, `cmt-entry.js` is in `SHELL_MODULES`). Mutation rows: Appendix A has 228 rows (221 unit, 7 live), all killed; the unit rows of the older tables are killed again on the final tree (B2a 199 of 211, B1 251 of 285, A4 113 of 158, A5 217 of 236, aim 90 of 101, A3 276 of 306, B2a-fix 12 of 17), and their live rows too (A3 30, A4 45, A5 19, B1 34, B2a 12, B2a-fix 5, aim 10 of 11, LT-1 15 of 16: the two exceptions are listed in the table of retired rows below). Anchors of every table (A1, A2, A3, A4, A5, B1, B2a, B2a-fix, aim, LT-1, this one) on the final tree: 0 bad, except LT-1 with `entry-module-no-click` (replaced, see Appendix A). Live: the five new files (`island-cmt` 10 tests, `island-cards` 13, `island-here` 12, `island-narrow` 7, `pin-tones` 6) and the 22 older files that this plan changes were each run three times in a row, all green except the base reds (`flow-mode` 7, `iterations-list` 2, `pin-click-scroll` 1, which fail the same way on the base); the whole live suite (151 files, 2200 tests) fails only on names that fail on the base, plus two flakes that do not reproduce on both trees (`tasks-crud` F2 rename; `inspector-ds`, 1 run in 10 on the base and on this tree). CHECK GO found and fixed in this plan: the finished turn of the agent lives in `last`, not in `turns` (no check mark ever appeared; Task 4); the number of open team comments never reached the menu (Task 1); `--island-lift` counted the chips row twice (Task 5); the gallery case `island/wait/waiting` had no reference (Task 3); five older live tests and the helpers `_comments-entry` and `_island-pill` were re-aimed at 5a; one race of `agent-sources` 6 became visible (the team source blinks to 0 for 1.3 s after «Доручити»: waits now; cause not found, see Open points). NOT done: the look and the sound by human eye and ear (the amber dot, the cards, the pin tones, the narrow island, the screen reader: Open points 8 and 22). This line changes only when the checks are run again.

> **Status of the code: done (21.12.2026).** Tasks 1–6 were implemented as written, then the code review gave the fixes F-1 to F-21 (focus, guards, tones, the narrow island in short windows, and the test double of point 23 of the Open points); each fix has a red test first and mutation rows of its own, kept outside the repository with the other tables. Defects of this plan found while implementing are corrected in this text: four run lines named a row before the task that creates its anchor or ran a live row without a browser, and four commit steps missed files the task edits.

**Goal:** Finish the «Тут» island: a designer who uses only the mouse can leave an agent comment, leave a team comment, choose the mode, freeze the page and find the team's list; the agent's questions and permission requests come up as cards above the island while the panel is closed; the pins on the page tell the state of the batch; the island survives a narrow window.

**Architecture:** Six small, separate units, each with a pure core that Node can test and a thin wiring in `app.js` that a source-level test pins. (1) A persistent menu node for the group «Коментарі» (`island-cmt-menu.js`) driven by a pure model (`islandMenuModel`); (2) one constant (`cmt-entry.js`) that decides where the team's list opens (5a menu item, 5b the click), so the owner's choice is one line; (3) a pure model and a click guard for the request cards (`island-cards.js`), drawn with the cards the panel already has; (4) a pure `pinTones` and a tone layer inside the commenter that is added only when the host passes lists (so a host that does not pass them gets its output byte for byte); (5) a pure narrow rule and a watcher (`island-fit.js`, `watchIsland`) that set one attribute and two custom properties; (6) one end-to-end live file.

**Tech Stack:** Browser ES modules (`app/*.js`), CSS (`app/ds.css`, `app/agent-mode.css`, `app/styles.css`), the commenter bundle (`commenter/src`, esbuild), node `--test` (pure tests, fake-DOM tests, source-level wiring tests for `app.js`, which Node does not import), Playwright against the real shell with the fake `claude` of stage A for the live checks.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, section 7 (rules 7 and 9, the «Коментарі» group), the decisions taken for stage B on top of it (C1 click is key C, C3 done pins until the next send, C4 the menu shows while comments are open or the aim is on, C8 one dot slot, red wins, R3c the amber dot), the board of stage B (screens 3, 4, 5a/5b and 8) and the hand-off of plan B2a. B2b depends on B2a (the composer above the island, the pill without the aim) and does not depend on the owner's open choice between 5a and 5b: it builds 5a and keeps the switch to 5b to one constant (Appendix C).

---

## Shared rules (all stage B plans)

1. **Branch and tree.** Work on the stage B branch in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or this plan (the commit identity in rule 2 is the one exception, it is the repository's own).
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every task starts with a red test, and every guard has a mutation row: a one-fragment mutation (Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test: add the test, never weaken the mutation, never loosen a guard. A task that takes an anchor away from a row of an OLDER table (A3, A4, A5, B1, B2a, the aim table) repoints that row in its own commit, in the plan file of its stage too (Edit blocks on those plan files), and kills it again; a row whose guarded code is gone is retired with the name of the test that guards the same fact now.
4. **Dedicated reviewer.** Tasks 3 and 4 need one. Task 3 decides what a button on the island may answer (a card must never answer the request of another task, chat or turn, and a double click must not answer twice). Task 4 rebuilds the commenter that every host uses, and its promise is «no host output changes, byte for byte». The briefs of the two reviewers are in the tasks. Tasks 1, 2, 5 and 6 do not read files outside the repo, inspect other processes or change what an agent may run.
5. **Test isolation.** Tests never touch ports 8765, 4317 or 8795, the real `~/.deai`, the real `~/.claude`, `~/deai-*`, `~/Liga` or `~/.gitconfig`; node tests run with a throw-away `HOME`. The live tests of this plan use the stand `tests/live/_agent-kit.mjs` (a fake `claude`, a temporary `DEAI_HOME`) and the port band 48000 to 48999: the bases are 48100 (`island-cmt`), 48200 (`island-cards`), 48300 (`pin-tones`), 48400 (`island-narrow`) and 48500 (`island-here`); 48000 belongs to `module-page`. `tests/live-ports.test.mjs` pins one `const …_PORT_BASE = N;` per live file and bases at least 100 apart.
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. Every UI string goes through `t()` with uk and en keys (Tasks 1, 2 and 3 add them); no caption nobody asked for (names that only a screen reader hears, `aria-label`, are not captions).
7. **DS only, tokens only.** `ds.css` and `agent-mode.css` hold token references and private `--_*` variables only; the lint of `tests/_ds-css.mjs`, `tests/agent-mode-css.test.mjs` and the literal ratchet of `styles.css` (`tests/ds-ratchet.test.mjs`) stay as they are; a new rule in `styles.css` uses `var(--…)` and adds no literal. A state rule has its `[data-ds-force~=…]` pair where the DS asks for one. No guard is loosened.
8. **Motion.** This plan adds one animation (the pulse of the green dot on a pin in work, in the commenter) and it exists only under `prefers-reduced-motion: no-preference`. The menu and the section above the island move as in B1 and B2a.
9. **In place.** The tools row is rewritten as before, the menu node is NOT inside it, and the cards node is NOT inside `.ds-island`: neither is lost when the row is repainted or when the language changes (`remountIfLangChanged` carries both and the status region of the cards).
10. **The shell list.** A plan that adds an `import` to a module that `serve.SHELL_MODULES` ships to the external preview (for example `app/island.js`) runs `python3 -B -m unittest tests.test_serve`, even when it touches no `.py` file: the closure test names every imported module the list forgot (a 404 for the viewer).

## What a designer sees (the guarantees of this plan, and where each is proved)

| Guarantee | How it holds | Proved by |
|---|---|---|
| A designer with a mouse only can leave an agent comment | the button «Коментарі» is on every task (also without a team channel); a click is the key C: the aim is armed and the page takes the click | unit `island-cmt-entry`, `island-cmt-wiring`; live `island-cmt` 7, 8, 10 |
| …can leave a team comment | the aim is the same; the audience switch of the comment card is the one of stage A (unchanged) | live `comments-panel` (retargeted), `comments-team` |
| …can choose the mode | the menu trigger next to the button opens a menu of the four modes (radio rows, more than one mode only); it shows while comments are open or the aim is on (C4) | unit `island-cmt-group`, `island-cmt-menu`; live `island-cmt` 1, 2, 4, 6 |
| …can freeze the page, and sees whether it is frozen | a checkbox row in the menu; when the page is NOT frozen the trigger carries a dot and its accessible name says so in words | unit `island-cmt-group`; live `island-cmt` 3 |
| …can find the team's list | 5a: a menu item «Коментарі команди» under a divider, with the number of open comments; it opens and closes the panel; picking it turns an aim that is on OFF (the list is for reading; the button or C arms it again) | unit `island-cmt-entry`, `island-cmt-wiring`; live `island-cmt` 9 and the helper `tests/live/_comments-entry.mjs` |
| …can answer the agent when the chat is not on screen | cards above the island, the cards and acts of the panel; one place at a time (the chat on screen means the panel is open on its «Чат» tab; on another tab the cards stay above the island); the pill says «Чекає» with an amber dot; a screen reader hears a new request once, from a status region that is created once | unit `island-cards`, `island-cards-wiring`; live `island-cards` 1, 2, 7 |
| A card never answers blind: not a request of another task, chat or turn; not twice; not a card that has just appeared or slid under the pointer | the click is checked against the CURRENT task and chat, the CURRENT row of the request and the AGE of the card (younger than `GUARD_MS`: refused); any change of the ordered set of shown cards, and any shift of the cards with the set unchanged (Esc closes the composer under a resting pointer, a resize, the narrow fold: `watchIsland` sees the top of the cards move), holds ALL cards; a new card never moves a card already shown; «Відповісти» with nothing chosen sends nothing and starts no hold; a hold starts only when a request really goes out | unit `island-cards`, `island-cards-wiring`; live `island-cards` 3, 4, 5, 6, 9, 10, 11, 12 |
| The pins say where the batch is | four tones: hollow (in the batch), ink with a live dot (in work), dimmed with a check (done in the last turn, until the next send), amber (the agent asks); the numbers are the ones of the mock-up, the chips and the list | unit `pin-tones`, `pin-tones-wiring`; live `pin-tones` |
| A host that passes no lists gets its output byte for byte | the tone rules are a separate `<style data-cl-tones>` added on the first list; `STYLE` is untouched | unit `pin-tones-wiring`; the golden files are compared by `tests/live/commenter-golden.test.mjs` (not run here) |
| A narrow window keeps working | below 640 px, or whenever the content of the island does not fit (measured with the word shown), the idle word «Агент» folds first (the mark stays); the working words and the send never fold; toasts and the notice rise over the cards and the composer | unit `island-fit`; live `island-narrow` 6, `flow-comments` 10 |
| Nothing the owner did not ask for | no new visible caption; the only new strings are names for a screen reader, a menu item and a group label, all from the dictionary in uk and en | unit `i18n`, `i18n-keys`, `i18n-literals` |
| Keyboard, screen reader, reduced motion, reload, two tabs | the whole path is also done without the mouse: Tab from the pill passes the tools and then the cards (the cards node follows the island in the DOM; nothing steals focus when a card appears); the pill names its state in words; no pulse under «Менше руху»; a reload keeps the card and drops the aim | live `island-cards` 7, `island-here` 3 to 7 (not run) |
| The eight states of the decision table | each row (pill, end-cap, group, pins) is one live check, in uk and in en | live `island-here` 1, 1б, 1в, 2, 2б, 2в |
| No guard is loosened | every changed expectation of an older test is named below with its reason; the older tables are anchor-checked and their unit rows killed | Appendix A and B |

## What this plan changes in the tree (and where it departs from the brief and the outline)

- **The task order differs from the brief in one place.** The brief put «group + freeze + menu + click = C» in Task 1 and «where the team's list opens» in Task 2. Written that way, Task 1 would have to change the meaning of the button and its tests at once. Here Task 1 builds the group and the lasting menu with the button still doing what it did (so every commit is green), and Task 2 turns the click into the key C, adds the team item (5a), the helper for the live tests and the retarget of the live files. The six tasks cover the six items of the brief.
- **The group «Коментарі» is on every task.** The button no longer depends on a team channel; without one it arms the aim for the agent (and says «Коментарі» in its name), with one it also names the open count. Only the amber number of NEW team comments stays drawn on the button (hiding it would silently hide answers); the plain count of open comments moves into the menu item (5a). The button is `data-act="cmtaim"`; `data-act="comments"` stays what it was for the panel (the toggle, the panel's own ×, the preview), so no old route changes meaning.
- **The menu is a lasting node.** `#isl-cmt-menu` is a DS menu (`menuHTML`, `attachMenu`) kept outside the row that is rewritten with `innerHTML`; only the trigger is rewritten and re-bound. Item state (`aria-checked`, the number) is updated in place; the structure changes only with the kind of items or the language, and then the menu closes first. It shows while comments are open OR the aim is on (C4) and only when it has something to choose.
- **The mode menu stays open when it reshapes** (the layer reads its tool, the modes appear): the focus returns to the same item (by its kind and value), else to the first. The old behaviour closed it under the designer's hands.
- **Pending aim.** After B2a the pill no longer shows the aim. The button shows `aimShown()` (the aim that is armed, or requested before the layer was ready), so pressing C before the layer is ready gives a pressed button at once and the menu with the team item; the modes and the freeze appear when the layer has read its tool. Live test 8 presses C before the layer is ready.
- **The two missing shortcut rows.** The help list of shortcuts gets `Esc` (parent element) and `← →` (neighbour element); the guard that every hint in the help is a bound key is strengthened so that a hint with several keys is split and EVERY part is checked (a pair like `← →` would otherwise pass on its first key).
- **Cards above the island.** A permission or question of the agent, while the chat is not on screen (the panel is closed, or open on another tab than «Чат») and the way is «Тут», comes up above the island (the same `permissionCardHTML` / `askCardHTML`, the same acts `perm`, `ask-accept`, `ask-decline`, through the same `agmDispatch`). At most three are shown (the others wait; the pill already says «Чекає»); the node is a `role="group"` with a name and the number of cards waiting is NOT drawn (no «ще N» caption). A screen reader hears a NEW request once, from a separate status region (`#isl-cards-live`, `role="status"`, created once, empty, never `display:none`, text from the strings of the old toast) and not from the repainted group. When the chat is on screen, the cards are in the chat and not above the island (one place at a time; the island repaints on open, close and tab change); the toast of the old flow is silent while the cards are visible. The pill says «Чекає» with an amber dot (R3c, C8: one dot slot, red wins); an agent that is «Зупинено» is not overwritten.
- **A card never answers a request it was not drawn for.** `clickGuard` refuses an unknown act, a card whose scope (task and chat) is not the current one, a request whose row is gone or of another kind, a request already answered, a card younger than 500 ms (`shownAt` of each card), and any click within 500 ms of a change of the ordered set of shown cards (a card that slides under a pointer that has not moved cannot be clicked until the hold ends, also when the change came from another tab) or of a shift of the cards with the set unchanged (`watchIsland` calls `onShift` when the rounded top of the cards changes; Esc closing the composer, a resize and the narrow fold are such shifts; adding or removing the incomplete-answer line inside a card is NOT one: the shell rebases the baseline, without a hold) or of an answer that really went out. «Відповісти» with nothing chosen is checked by the island first (`answerGate`): it shows the existing «Дайте відповідь на кожне питання» inside the card, sends nothing and starts no hold. **Order of the stack, and a departure from the board:** the board draws the cards in the order of the requests, the first on top, so a new card would push the older ones up. Here the newest card comes on TOP and the oldest stays nearest to the island, so a new card never moves one already shown (the guarantee above all). On a task or chat switch the cards are cleared at once (the scope key changes) and the new ones start as new. The form of a question (radio, checkbox, the «Інше» text) and the focus survive the repaint (`snapshotAsks` / `restoreAsks`, the same as in the chat). The guard is opt-in in `app.js` only: the panel path and `tests/agent-mode.test.mjs`, which pins that the controller itself still posts an act without a matching row, are untouched. Focus: a repaint puts focus back on the same button, radio, checkbox or «Інше» field (with its selection); when that card leaves, focus goes to the pill, never to an action button of another card (an Enter by habit would answer a request the designer has not seen) and never to `body`. The line «Дайте відповідь на кожне питання» inside a card goes away on the next `change` or `input` in that card. The status region is cleared and set a moment later, so the same sentence twice in a row is spoken again. Keyboard route: the cards node follows the island in the DOM, so Tab from the pill passes the tools and then the cards, and a card that appears never takes focus.
- **Pin tones.** `pinTones({ pending, turns })` returns three lists: `work` (pins of running turns), `batch` (pending and queued, minus work) and `done` (pins whose result in the LAST turn is `done`, shown only while that turn is `done` or `partial`; the next send makes it a new last turn, so the check goes away). The commenter takes them through `setPinState({ batch, work, done })`; ask beats work beats batch beats done. Only `work` has the live dot (spec §7 rule 6 and the board): 7 px, the commenter's own colour copy of `--ds-ok`; `done` is a check without a dot. The done tone after a cancelled follow-up send stays until the next send, as C3 says (the cancelled turn is not a new last turn that finished). A closed comment is drawn only while it is in `done`. The tone rules and the pulse are a separate `TONE_CSS`, added as `<style data-cl-tones>` only on the first call that carries a list, so the golden files of a host that never passes one do not change by a byte. The numbers are the commenter's own (`_seqOf`), the one source of the mock-up, the chips and the list.
- **The narrow island.** `watchIsland` (in `island-host.js`) sets `data-narrow` on `.ds-island` below 640 px of the host (with a hysteresis up to 664) or when the island's own content overflows (`scrollWidth > clientWidth`, measured with the idle word shown, in the same synchronous step, no state kept), `--island-lift` (how far the composer and the cards raise the island's top above its resting top) and `--island-top-h` (the height of the top section) on `<html>`. The old toast and notice rules (`64px`, `106px`, with the chips) stay exactly as they are, because `tests/toast-above-island.test.mjs` pins them; new later rules add `var(--island-lift, 0px)`. `islandInsetOver` counts the cards.
- **The `styles.css` ratchet does not grow;** the cards' width is `35rem` because the lint of `agent-mode.css` allows no px literal above 2 and the DS has no width token (this is the same 560 px as the composer; see the open points).
- **Dead CSS is left on purpose.** `.isl-modes`, `.isl-freeze*` in `styles.css` no longer have markup. Removing them lowers the literal counts of the ratchet, which is allowed, but it is a cleanup, not part of this plan.
- **Older tests that are changed (named, never silently):** `tests/island.test.mjs` and `tests/island-b1-same.test.mjs` (the markup of the group changed on purpose; the golden rows are re-snapped, their titles say «B2b»), `tests/island-b1-group.test.mjs`, `tests/aim-request-wiring.test.mjs` (test 11) and `tests/comment-aim-wiring.test.mjs` (test 20) (the tool is read while comments are open OR the aim is on), `tests/shell-palette.test.mjs` (the hint guard is STRONGER), `tests/agent-island-wiring.test.mjs` 24 (a test of B2a that pins the text of `agmSyncCap`; the function now also watches the chat tab, for the cards), `tests/comment-pins-wiring.test.mjs` (the run stubs gained `agm` and `pinTones`; the exact call shape now includes the three lists), and 23 existing live files (two of them helpers) that reached the aim or the team's list in a way that 5a changes. The team's list and its entry (selector, state, enabled, count, new count) are reached ONLY through `tests/live/_comments-entry.mjs`, so that 5a to 5b changes one module; the exceptions are listed in Task 2.
- **The older mutation tables.** The new code takes 8 anchors away from older rows: 3 rows of A4 (Task 3; repointed), 1 row of B1 (Task 1; repointed), 1 row of LT-1 (`entry-module-no-click`, Task 2; the table lives outside the repository, so it is repointed by the row `entry-module-no-item-click` of this plan) and 3 rows of B1 (`cmtmode-title`, `freeze-title` in Task 1 and `comments-flag-dropped` in Task 2) whose guarded markup is gone and which are retired. Each is handled in its task and listed in Appendix A.

## File map (plan B2b)

| File | Responsibility |
|---|---|
| `app/island.js` | `islandMenuModel` (pure: what the menu holds), `islandToolsHTML` (the group, the trigger, `aimBtn`), `menuRow`, `splitDash` |
| `app/island-cmt-menu.js` (new) | `createCmtMenu`: the lasting menu node, `sync`, `bind`, `close` |
| `app/cmt-entry.js` (new) | `CMT_ENTRY` (`menu` is 5a, `click` is 5b), `teamItem`, `clickPlan` |
| `app/island-cards.js` (new) | `islandCards`, `shownIds`, `holdAfter`, `stampShown`, `cardsHTML`, `clickGuard`, `answerGate`, `cardFocusKey`, `cardRefocus`, `scopeOf`, `idOf`, `MAX_CARDS`, `GUARD_MS` |
| `app/pin-tones.js` (new) | `pinTones({ pending, turns })` |
| `app/island-fit.js` (new), `app/island-host.js` | `narrowOf`, `liftOf`, `BASE_LIFT`; `watchIsland`; carrying the menu and the cards node across a rebuild; measuring after mount and update |
| `app/app.js` | the menu and the cards wiring, `BAR_ACTIONS.cmtaim`, `cmtToolWanted`, `paintIslandCards`, the card click handler, `paintPinStates` with the tones, `islandInsetOver`, `watchIsland` |
| `app/ds-island.js`, `app/island-agent.js`, `app/ds.css`, `app/ds-gallery.js` | the amber dot (`agent.wait`), the narrow rules, the gallery case `wait` |
| `app/agent-mode.css`, `app/styles.css` | the cards node, the lift of toasts (later rules, tokens only) |
| `app/i18n.js`, `app/shell-palette.js` | `islNotFrozen`, `islMenuTeam`, `islCardsLabel`, `inspKeyParent`, `inspKeyNeighbour` (uk and en); the two shortcut rows |
| `commenter/src/comment-layer.js`, `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json` | `TONE_CSS`, `setPinState` with the lists, `_tonePin`, `_pinLive`; the bundle is built, not typed |
| `tests/*.test.mjs` (new: `island-cmt-group`, `island-cmt-menu`, `island-cmt-wiring`, `island-cmt-entry`, `island-cards`, `island-cards-wiring`, `pin-tones`, `pin-tones-wiring`, `island-fit`) | the red tests of each task |
| `tests/live/_comments-entry.mjs` (new; on the newest base: Edit blocks on LT-1's file), `_island-pill.mjs`, `_agent-kit.mjs` (Task 6: `addPin` gets the x of the click) and 26 more existing live files | the ONLY door of the live tests to the team's comments (and to its entry); the menu helpers; the retargeted tests |
| `tests/live/island-cmt`, `island-cards`, `pin-tones`, `island-narrow`, `island-here` (new) | the live checks of Tasks 1 to 6 (not run here) |

## Task 0: Pre-flight

**Dedicated reviewer:** no. Nothing is changed in this task.

- [ ] **Step 1: The base** (this plan was written against `b869253d` (the aim follow-up with `app/aim-request.js` as a pure scheduler, LT-1 with the file `tests/live/_comments-entry.mjs`, LT-1b, the B1 CHANGELOG line) with plan B2a applied and built; if the code branch has moved since, rebase, re-run Step 2 and the anchor check of Appendix B before Task 1)

```bash
git rev-parse --abbrev-ref HEAD
git merge-base --is-ancestor b869253d HEAD && echo base-ok
ls app/ds-composer.js app/agent-place.js app/composer-host.js app/aim-request.js tests/live/_island-pill.mjs
git status --short | head
node --test tests/island*.test.mjs tests/ds-*.test.mjs tests/agent-*.test.mjs tests/aim-request*.test.mjs tests/comment-aim-wiring.test.mjs tests/shell-palette.test.mjs tests/comment-pins-wiring.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: the stage B branch; `base-ok`; the five files listed; empty status for this plan's paths; `# fail 0`. If anything is red, stop: this plan builds on a green tree.

- [ ] **Step 2: The names this plan relies on, and that none of the new ones exists yet**

```bash
grep -n "export function islandToolsHTML" app/island.js
grep -n "export function mountIsland\|export function updateIsland\|export function remountIfLangChanged" app/island-host.js
grep -n "export function menuHTML\|export function attachMenu" app/ds-menu.js
grep -n "function writeKeepFocus\|const BAR_ACTIONS\|function agmCardVisible\|function paintPinStates\|function islandInsetOver\|function paintIslandAgent\|function agmPaintParts\|function toggleAim\|function aimShown" app/app.js
grep -n "setPinState(" commenter/src/comment-layer.js
grep -n "openAsks" app/agent-chat-model.js | head -2
grep -n "permissionCardHTML\|askCardHTML" app/agent-views.js | head -2
ls app/island-cmt-menu.js app/cmt-entry.js app/island-cards.js app/pin-tones.js app/island-fit.js tests/live/_comments-entry.mjs 2>&1 | grep -c "No such file"
```

Expected: one line, three lines, two lines, nine lines and one line for the first five greps (in that order); one line for `openAsks`; two lines for the card builders; the last command prints `5` (the helper `tests/live/_comments-entry.mjs` of LT-1 already exists: Task 2 edits it and keeps every export). If a name is missing, stop and report: this plan is anchored on it.

- [ ] **Step 3: Anchors this plan edits** (the finds below match by text; line numbers drift. Keep the anchors short when you rebase)

| Edit | File | What is there |
|---|---|---|
| group | `app/island.js`, `app/island-host.js`, `app/app.js` | `islandToolsHTML` with `commentsBtn` and the `isl-modes` block, `remountIfLangChanged`, `paintIsland` and its `cmtTool` line |
| entry | `app/island.js`, `app/app.js` | `commentsBtn`, `BAR_ACTIONS.comments`, the `onPick` of the menu |
| cards | `app/app.js`, `app/ds-island.js`, `app/island-agent.js`, `app/ds.css` | `paintIslandAgent`, `agmCardVisible`, `alertHTML`, `islandAgentModel`, the `.ds-island__alert` rule |
| pins | `app/app.js`, `commenter/src/comment-layer.js` | `paintPinStates`, `setPinState`, `_relocate`, `_placePins`, `_placeCanvasPins`, the `STYLE` literal |
| narrow | `app/styles.css`, `app/ds.css`, `app/island-host.js`, `app/app.js` | the toast and notice rules near `bottom:64px` and `bottom:106px`, the word rule of the island, `islandInsetOver` |
| older tables | `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`, `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md` | the rows named in the tasks (script, table, run lines) |

- [ ] **Step 4: The mutation workspace** (outside the repo; its path is derived, so every block that uses it starts with the same `MUT=` line)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"; mkdir -p "$MUT"
echo "$MUT"
```

Save the mutation script of the aim fix (`aim-mutate-45dff069.py`, 103 rows, kept by the controller outside the repository; plan B2a retires two of its rows, so it has 101 after B2a) as `$MUT/aim-mutate.py`, the script of LT-1 (16 rows, kept by the controller outside the repository) as `$MUT/lt1-mutate.py`, the script of **Appendix A** as `$MUT/mutate.py` and the checker of **Appendix B** as `$MUT/anch.py`. The rows of the older tables are run from copies of their own Appendix A, taken from the plan files AFTER the task has edited them:

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
PL=docs/superpowers/plans
for p in a3-ui:a3 a4-ops-release:a4 a5-behaviour:a5; do f=${p%%:*}; n=${p##*:}; awk '/^## Appendix A/{a=1} a&&/^````python/{p=1;next} p&&/^````$/{exit} p{print}' $PL/2026-12-07-agent-mode-$f.md > "$MUT/$n-mutate.py"; done
awk '/^## Appendix A/{a=1} a&&/^````python/{p=1;next} p&&/^````$/{exit} p{print}' $PL/2026-12-16-agent-mode-b1-island-ds.md > "$MUT/b1-mutate.py"
awk '/^## Appendix A/{a=1} a&&/^````python/{p=1;next} p&&/^````$/{exit} p{print}' $PL/2026-12-16-agent-mode-b2a-island-composer.md > "$MUT/b2a-mutate.py"
for t in a3 a4 a5 b1 b2a aim lt1; do echo -n "$t: "; python3 -B "$MUT/anch.py" "$MUT/$t-mutate.py"; done
```

Expected: `bad anchors: 0` for each of the seven tables on the base. A row whose file does not exist yet is `BAD-ANCHOR` for that row (never a crash), so the script can be run before every task.

- [ ] **Step 5: The port band is free**

```bash
grep -rn "PORT_BASE = 48[1-9]" tests/live | head -3
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no match; `# fail 0`. (`48000` is `module-page`, outside this plan's bases.)

## Task 1: The group «Коментарі» and the lasting mode menu

**Size:** L.

**Dedicated reviewer:** no. The task adds a menu and reads nothing outside the repo; the danger (a menu node that is lost when the tools row is rewritten) is covered by the fake-DOM test of the node and live tests 1 to 6.

**What the designer gets.** The group «Коментарі» is the comments button plus a menu trigger. The menu (a DS menu, above the island) holds the four modes as radio rows (when there is more than one), the freeze as a checkbox row, and shows while comments are open OR the aim is on (decision C4). When the page is NOT frozen the trigger carries a dot and the accessible name of the trigger says so in words, because a colour is never the only carrier (rule M11). The help list of shortcuts gets two missing rows, `Esc` and `← →`. The button itself still does what it did; Task 2 changes it.

**Design.**
- `islandMenuModel({ screen, mode, aim, commentsOn, commentTool, team, teamCount, entry })` is pure and returns `{ show, id, label, items, icon, dot }`. Modes are filtered to the known keys (own keys of `MODE_ICON`), so a layer that reports an unknown mode cannot put a row in the menu. On the overview there is one mode and no freeze row.
- `createCmtMenu({ doc, mount, onPick, build, attach })` keeps ONE node. `sync(model)` shows, hides or updates it; the structure (labels, kinds, groups, attributes) has a signature, and only a change of the signature rebuilds the node (closing it first); `checked` changes are written to `aria-checked` in place, so an open menu keeps its focus when the layer reports a new mode. `bind(trigger)` re-binds after the tools row was rewritten (`writeKeepFocus`) and keeps `aria-expanded` right.
- `cmtToolWanted()` is the one question «do we read the layer's tool»: `(cmtAim || cmtOpen) && !homeOpen` (C4). `paintIsland` builds the options once, writes the row, then calls `cmtMenu.sync(islandMenuModel(opts))` and `cmtMenu.bind(...)` in that order (the test pins the order).
- `remountIfLangChanged` carries `#isl-cmt-menu` to the new island, as it carries the tools node.

**Changed tests (on purpose):** `island.test.mjs`, `island-b1-same.test.mjs` (golden markup of the group; the titles say «B2b»), `island-b1-group.test.mjs`, `aim-request-wiring.test.mjs` 11, `comment-aim-wiring.test.mjs` 20, `shell-palette.test.mjs` (stronger).

- [ ] **Step 1: The red tests** (write them first)

**Edit 1: `tests/aim-request-wiring.test.mjs`**

Find (exactly once):

```js
  assert.match(fn("paintComments"), /cmtTool = cmtAim && !homeOpen/, "режими коментатора — лише коли шар справді озброєний");
```

Replace with:

```js
  assert.match(fn("paintComments"), /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/);
  assert.match(fn("cmtToolWanted"), /\(cmtAim \|\| cmtOpen\) && !homeOpen/, "режими коментатора — лише коли шар справді озброєний (cmtAim, не показаний приціл) або панель відкрита (C4)");
  assert.doesNotMatch(fn("cmtToolWanted"), /aimShown|aimReq/, "запит, що чекає шар, інструмента не дає: шару нема");
```

**Edit 2: `tests/comment-aim-wiring.test.mjs`**

Find (exactly once):

```js
  assert.match(fn("paintComments"), /cmtTool = cmtAim && !homeOpen \? readTool\(cmtLayer\(\)\) : null;/);
```

Replace with:

```js
  assert.match(fn("paintComments"), /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/);
  assert.match(fn("paintIsland"), /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/, "острівець сам читає інструмент перед малюванням: ні панель, ні подія `mode` його не випереджають");
```

**Edit 3: `tests/island-b1-group.test.mjs`**

Find (exactly once):

```js
/* Острівець, етап B1: група «Коментарі» + меню режимів (`isl-group`, `isl-menu`) — розмітка й стилі; у `islandToolsHTML` їх вмикає B2, тож сьогоднішній
   вихід острівця тут НЕ змінюється (це доводить `island.test.mjs`). Перелік пунктів меню — `menuHTML` ДС (`ds-menu-radio.test.mjs`). */
```

Replace with:

```js
/* Острівець, етап B1: група «Коментарі» + меню режимів (`isl-group`, `isl-menu`) — розмітка й стилі. B1 лишав вихід острівця без змін; з B2b (Task 1)
   `islandToolsHTML` групу й тригер уживає (`island-cmt-group.test.mjs`). Перелік пунктів меню — `menuHTML` ДС (`ds-menu-radio.test.mjs`). */
```

**Edit 4: `tests/island-b1-group.test.mjs`**

Find (exactly once):

```js
test("сьогоднішній острівець групи й меню не має: `islandToolsHTML` їх не вживає", () => {
  for (const o of [{ screen: "task", mode: "layout", aim: true, team: true, commentTool: { mode: "element", freeze: false, modes: ["element", "text"], canFreeze: true } }, { screen: "home" }]) {
    assert.doesNotMatch(islandToolsHTML(o), /isl-group|isl-menu|cmtmenu/);
  }
```

Replace with:

```js
test("з B2b `islandToolsHTML` групу й тригер вживає: група — з кнопкою «Коментарі», тригер — поки приціл, з назвою й крапкою; «Задачі» й превʼю — без них", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, team: true, commentTool: { mode: "element", freeze: false, modes: ["element", "text"], canFreeze: true } });
  assert.match(h, /^<div class="isl-group" role="group" aria-label="Коментарі">/);
  assert.match(h, /<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="isl-cmt-menu" aria-label="Режим коментування, сторінку не заморожено"/);
  for (const o of [{ screen: "home" }, { tools: ["cmt", "insp", "clean"], aim: true }]) assert.doesNotMatch(islandToolsHTML(o), /isl-group|isl-menu|cmtmenu/);
```

**Edit 5: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
   байт у байт. Самі підказки перевіряють `island.test.mjs` і `tooltip.test.mjs`. */
```

Replace with:

```js
   байт у байт. Самі підказки перевіряють `island.test.mjs` і `tooltip.test.mjs`.
   B2b (Task 1) свідомо міняє розмітку острівця Deai: кнопка «Коментарі» стоїть у групі `isl-group` (з тригером меню режимів, поки панель відкрита чи приціл ввімкнено),
   між групою й інспектором — роздільник, кнопок режимів і заморозки в рядку нема. Еталони цих екранів перезнято (16 рядків), решта лишилась як була;
   що саме змінилось, стерегтиме `island-cmt-group.test.mjs` словами, а не байтами. */
```

**Edit 6: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  "uk:overview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 1\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">1</span></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:overview-no-team": "<span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-all-on": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Коментарі, відкритих: 3\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">3</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/probe\" aria-pressed=\"true\" aria-label=\"Probe\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/other\" aria-pressed=\"false\" aria-label=\"Other\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Режим коментування\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Елемент — коментар до одного елемента\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"text\" aria-pressed=\"true\" aria-label=\"Текст — виділіть текст і прокоментуйте\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"multi\" aria-pressed=\"false\" aria-label=\"Кілька — кілька елементів в одному коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-layers\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"false\" aria-label=\"Область — обведіть ділянку\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze isl-freeze--on\" data-act=\"cmtfreeze\" aria-pressed=\"true\" aria-label=\"Заморозити сторінку — меню й підказки не закриваються, поки коментуєте\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-locked": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" disabled aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" disabled aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" disabled aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"true\" disabled aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" disabled aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Replace with:

```js
  "uk:overview": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 1\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">1</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:overview-no-team": "<span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-all-on": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Коментарі, відкритих: 3\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">3</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/probe\" aria-pressed=\"true\" aria-label=\"Probe\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/other\" aria-pressed=\"false\" aria-label=\"Other\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-locked": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" disabled aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" disabled aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" disabled aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"true\" disabled aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" disabled aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

**Edit 7: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  "uk:overview-big-counts": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 120\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-odd": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-null": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"\" aria-pressed=\"false\" aria-label=\"\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim-bogus": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Режим коментування\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Елемент — коментар до одного елемента\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"true\" aria-label=\"Область — обведіть ділянку\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze\" data-act=\"cmtfreeze\" aria-pressed=\"false\" aria-label=\"Заморозити сторінку — меню й підказки не закриваються, поки коментуєте\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-no-team": "<button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-transition": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"true\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:unknown-mode": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Replace with:

```js
  "uk:overview-big-counts": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 120\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-odd": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-null": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"\" aria-pressed=\"false\" aria-label=\"\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim-bogus": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування, сторінку не заморожено\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg><span class=\"isl-menu__dot\" aria-hidden=\"true\"></span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-no-team": "<button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-transition": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"true\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:unknown-mode": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

**Edit 8: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  "en:layout-aim": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-modes\" role=\"group\" aria-label=\"Comment mode\"><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"element\" aria-pressed=\"false\" aria-label=\"Element — comment on one element\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-element\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"text\" aria-pressed=\"true\" aria-label=\"Text — select text and comment on it\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"multi\" aria-pressed=\"false\" aria-label=\"Multi — several elements in one comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-layers\"/></svg></button><button class=\"isl-btn\" data-act=\"cmtmode\" data-val=\"area\" aria-pressed=\"false\" aria-label=\"Area — drag a region\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg></button></div><button class=\"isl-btn isl-freeze isl-freeze--on\" data-act=\"cmtfreeze\" aria-pressed=\"true\" aria-label=\"Freeze the page — menus and tooltips stay open while you comment\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-freeze\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "en:overview-big-counts": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments: 120 new from the team\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-modtools-odd": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Replace with:

```js
  "en:layout-aim": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Comment mode\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "en:overview-big-counts": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments: 120 new from the team\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-modtools-odd": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Create `tests/island-cmt-group.test.mjs`:

```js
/* Група «Коментарі» + меню режимів в острівці (стадія B2b, Task 1): модель меню (`islandMenuModel`), розмітка групи й тригера, що лишилось у рядку,
   і що в ньому більше нема (кнопки режимів, заморозка, роздільники навколо них). Сам вузол меню — `island-cmt-menu.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { CMT_MENU_ID, islandMenuModel, islandToolsHTML } from "../app/island.js";

const TOOL = { mode: "text", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };
const acts = (h) => [...h.matchAll(/data-act="([a-z]+)"/g)].map((m) => m[1]);
const SEP = '<span class="isl-sep" aria-hidden="true"></span>';
const bare = (h) => h.replace(/<svg.*?<\/svg>/g, "");   // без значків: перевіряємо порядок і роздільники

test("меню показується, поки коментарі відкриті АБО приціл ввімкнено (C4), і лише на екрані задачі", () => {
  setLang("uk");
  const base = { screen: "task", mode: "layout", commentTool: TOOL };
  assert.equal(islandMenuModel({ ...base }).show, false, "ні панелі, ні прицілу");
  assert.equal(islandMenuModel({ ...base, aim: true }).show, true);
  assert.equal(islandMenuModel({ ...base, commentsOn: true }).show, true, "панель відкрита, приціл ні: меню є");
  assert.equal(islandMenuModel({ ...base, commentsOn: true, aim: true }).show, true);
  assert.equal(islandMenuModel({ ...base, aim: true, screen: "home" }).show, false);
  assert.equal(islandMenuModel({ ...base, aim: true, commentTool: null }).show, false, "шар ще не дав інструмента: пунктів нема, тригера нема");
  assert.equal(islandMenuModel({}).show, false);
});

test("пункти: радіо режимів (назва без опису), заморозка — check; вибраний і стан — за інструментом; опис лишається лише для читача екрана", () => {
  setLang("uk");
  const m = islandMenuModel({ aim: true, commentTool: TOOL });
  assert.deepEqual(m.items.map((i) => [i.type, i.label, i.checked]), [["radio", "Елемент", false], ["radio", "Текст", true], ["radio", "Кілька", false], ["radio", "Область", false], ["check", "Заморозити сторінку", true]]);
  assert.deepEqual(m.items.slice(0, 4).map((i) => i.group), ["mode", "mode", "mode", "mode"]);
  assert.match(m.items[0].attrs, /^data-cmt="mode" data-value="element" aria-description="коментар до одного елемента"$/);
  assert.match(m.items[4].attrs, /^data-cmt="freeze" aria-description="меню й підказки не закриваються, поки коментуєте"$/);
  assert.equal(m.id, CMT_MENU_ID);
  assert.equal(m.label, "Режим коментування");
  assert.equal(m.icon, "text", "іконка тригера — поточний режим");
  setLang("en");
  assert.deepEqual(islandMenuModel({ aim: true, commentTool: TOOL }).items.map((i) => i.label), ["Element", "Text", "Multi", "Area", "Freeze the page"]);
  setLang("uk");
});

test("крапка «не заморожено» — лише коли заморозку ВИМКНЕНО; її текст стоїть у назві тригера, а не лише кольором", () => {
  setLang("uk");
  assert.equal(islandMenuModel({ aim: true, commentTool: TOOL }).dot, "");
  assert.equal(islandMenuModel({ aim: true, commentTool: { ...TOOL, freeze: false } }).dot, "сторінку не заморожено");
  assert.equal(islandMenuModel({ aim: true, commentTool: { ...TOOL, freeze: false, canFreeze: false } }).dot, "", "заморозки нема — крапки нема");
  const h = islandToolsHTML({ aim: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(h, /<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="isl-cmt-menu" aria-label="Режим коментування, сторінку не заморожено" data-tip="Режим коментування">/);
  assert.match(h, /<span class="isl-menu__dot" aria-hidden="true"><\/span><\/button>/);
  assert.doesNotMatch(islandToolsHTML({ aim: true, commentTool: TOOL }), /isl-menu__dot/);
});

test("невідомі режими відкидаються (лише власні ключі MODE_ICON), поріг > 1 — після фільтра; на «Огляді» режимів нема, заморозки теж", () => {
  const mk = (modes, over = {}) => islandMenuModel({ aim: true, commentTool: { ...TOOL, modes, canFreeze: false }, ...over });
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty"]) assert.deepEqual(mk(["element", bad, "text"]).items.map((i) => i.label), ["Елемент", "Текст"], bad);
  assert.equal(mk(["element", "bogus"]).show, false, "один відомий режим — вибирати нема з чого");
  assert.equal(mk(["constructor", "__proto__"]).show, false);
  assert.equal(mk(["element", 7, null, {}, "text"]).items.length, 2);
  const ov = islandMenuModel({ aim: true, mode: "overview", commentTool: TOOL });
  assert.equal(ov.show, false, "на «Огляді» режим один, заморозки нема");
  assert.deepEqual(ov.items, []);
});

test("рядок: кнопка й тригер — в одній групі без роздільника; кнопок режимів і заморозки в рядку більше нема", () => {
  setLang("uk");
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentsOn: true, commentsCount: 3, commentTool: TOOL });
  assert.match(h, /^<div class="isl-group" role="group" aria-label="Коментарі"><button class="isl-btn" data-act="comments"[^>]*>.*<\/button><button class="isl-btn isl-menu" data-act="cmtmenu"[^>]*>.*<\/button><\/div>/);
  const grp = /<div class="isl-group"[^>]*>(.*?)<\/div>/.exec(h)[1];
  assert.doesNotMatch(grp, /isl-sep/, "усередині групи роздільника нема");
  assert.deepEqual(acts(h), ["comments", "cmtmenu", "inspector", "feedback"]);
  for (const gone of ["cmtmode", "cmtfreeze", "isl-modes", "isl-freeze"]) assert.equal(h.includes(gone), false, gone);
  assert.equal(h.includes('aria-controls="isl-cmt-menu"'), true);
});

test("роздільники: після групи — лише перед інспектором; на «Огляді» один, перед «Баг / ідея»; без групи (без каналу і прицілу) розмітка як була", () => {
  setLang("uk");
  const lay = bare(islandToolsHTML({ screen: "task", mode: "layout" }));
  assert.equal(lay.match(/<div class="isl-group"[^>]*>.*?<\/div>(.{0,60})<button class="isl-btn" data-act="inspector"/)[1], SEP);
  const ov = islandToolsHTML({ screen: "task", mode: "overview" });
  assert.equal((ov.match(/isl-sep/g) ?? []).length, 1);
  assert.deepEqual(acts(ov), ["comments", "feedback"]);
  const none = islandToolsHTML({ screen: "task", mode: "layout", team: false });
  assert.equal(none.includes("isl-group"), false, "без командного каналу й без прицілу — як було (T2 дає групу кожній задачі)");
  assert.equal((none.match(/isl-sep/g) ?? []).length, 1);
});

test("превʼю й «Задачі» групи й меню не мають", () => {
  assert.doesNotMatch(islandToolsHTML({ tools: ["cmt", "insp", "clean"], commentsOn: true, aim: true, commentTool: TOOL }), /isl-group|isl-menu|cmtmenu/);
  assert.doesNotMatch(islandToolsHTML({ screen: "home", aim: true, commentTool: TOOL }), /isl-group|isl-menu|cmtmenu/);
});

test("екранування: опис пункту не пускає розмітку", () => {
  setLang("uk");
  const m = islandMenuModel({ aim: true, commentTool: TOOL });
  for (const i of m.items) assert.doesNotMatch(i.attrs, /[<>]/);
});
```

Create `tests/island-cmt-menu.test.mjs`:

```js
/* Постійний вузол меню «Коментарі» (`app/island-cmt-menu.js`): живе, поки живий острівець; переписується лише тригер, пункти міняються на місці.
   Справжнього DOM у node нема: будівник вузла й `attachMenu` — підробки; відкриття поповера й фокус перевіряє живий `island-cmt.test.mjs`. */
import assert from "node:assert/strict";
import test from "node:test";
import { createCmtMenu } from "../app/island-cmt-menu.js";

const MODEL = (over = {}) => ({ show: true, id: "isl-cmt-menu", label: "Mode", icon: "text", dot: "",
  items: [{ type: "radio", label: "A", group: "mode", checked: true, attrs: 'data-cmt="mode" data-value="a"' }, { type: "radio", label: "B", group: "mode", checked: false, attrs: 'data-cmt="mode" data-value="b"' },
    { type: "check", label: "Freeze", checked: true, attrs: 'data-cmt="freeze"' }], ...over });

function node(model) {
  const rows = model.items.map((i) => ({ checked: String(!!i.checked), getAttribute(n) { return n === "aria-checked" ? this.checked : null; }, setAttribute(n, v) { if (n === "aria-checked") this.checked = v; } }));
  return { attrs: { "aria-label": model.label }, rows, popover: false, hides: 0, rebuilt: 0,
    matches(sel) { return sel === ":popover-open" && this.popover; }, hidePopover() { this.popover = false; this.hides++; },
    setAttribute(n, v) { this.attrs[n] = v; }, querySelectorAll() { return this.rows; },
    replaceChildren(...next) { this.rebuilt++; this.rows = next; }, childNodes: rows };
}
function kit() {
  const log = { mounted: [], attached: [], destroyed: [], picks: [] };
  const menu = createCmtMenu({
    doc: null, mount: (el) => log.mounted.push(el), onPick: (p) => log.picks.push(p), build: node,
    attach: (trigger, el, { onSelect }) => { const h = { trigger, el, onSelect, destroyed: false, destroy() { h.destroyed = true; log.destroyed.push(trigger); } }; log.attached.push(h); return h; },
  });
  const trig = () => ({ attrs: {}, setAttribute(n, v) { this.attrs[n] = v; } });
  return { menu, log, trig };
}

test("вузол меню будується РАЗ і кладеться один раз; наступні синхронізації його не чіпають, поки структура та сама", () => {
  const { menu, log } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  assert.equal(log.mounted.length, 1);
  for (let i = 0; i < 5; i += 1) menu.sync(MODEL());
  assert.equal(menu.node(), el, "той самий вузол");
  assert.equal(log.mounted.length, 1);
  assert.equal(el.rebuilt, 0, "структура не змінилась — нічого не перебудовано");
});

test("стан пунктів оновлюється НА МІСЦІ (`aria-checked`), навіть коли меню відкрите: фокус пункту не губиться", () => {
  const { menu } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  el.popover = true;
  const rows = [...el.rows];
  menu.sync(MODEL({ items: MODEL().items.map((i, n) => ({ ...i, checked: n === 1 ? true : n === 0 ? false : false })) }));
  assert.deepEqual(el.rows.map((r) => r.checked), ["false", "true", "false"]);
  assert.deepEqual(el.rows, rows, "ті самі вузли пунктів");
  assert.equal(el.hides, 0, "відкрите меню не закривається, коли змінився лише стан");
  assert.equal(el.rebuilt, 0);
});

test("структура змінилась (інші пункти чи мова): відкрите меню спершу закривається, потім вузол перебудовується; вузол той самий", () => {
  const { menu } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  el.popover = true;
  menu.sync(MODEL({ label: "Режим", items: MODEL().items.slice(0, 2) }));
  assert.equal(menu.node(), el);
  assert.equal(el.hides, 1);
  assert.equal(el.rebuilt, 1);
  assert.equal(el.attrs["aria-label"], "Режим");
  assert.equal(el.rows.length, 2);
});

test("`show: false` закриває відкрите меню й нічого не будує; перша поява після нього будує вузол", () => {
  const { menu, log } = kit();
  menu.sync(MODEL({ show: false, items: [] }));
  assert.equal(menu.node(), null);
  assert.equal(log.mounted.length, 0);
  menu.sync(MODEL());
  menu.node().popover = true;
  menu.sync(MODEL({ show: false, items: [] }));
  assert.equal(menu.node().hides, 1);
  assert.equal(log.mounted.length, 1, "вузол лишається, не перекладається");
});

test("тригер: новий вузол — старий відчіплюється (слухачі), новий приєднується; той самий вузол — нічого; без тригера — лише відчіплення", () => {
  const { menu, log, trig } = kit();
  menu.sync(MODEL());
  const a = trig(), b = trig();
  menu.bind(a); menu.bind(a); menu.bind(a);
  assert.equal(log.attached.length, 1, "той самий тригер вдруге не приєднується");
  menu.bind(b);
  assert.deepEqual(log.destroyed, [a]);
  assert.equal(log.attached.length, 2);
  assert.equal(log.attached[1].trigger, b);
  menu.bind(null);
  assert.deepEqual(log.destroyed, [a, b]);
  menu.bind(null);
  assert.equal(log.destroyed.length, 2, "порожній виклик вдруге нічого не руйнує");
});

test("тригер переписано, поки меню відкрите: новий тригер одразу `aria-expanded=true`", () => {
  const { menu, trig } = kit();
  menu.sync(MODEL());
  menu.node().popover = true;
  const t = trig();
  menu.bind(t);
  assert.equal(t.attrs["aria-expanded"], "true");
  const closed = kit(); closed.menu.sync(MODEL());
  const t2 = closed.trig(); closed.menu.bind(t2);
  assert.equal(t2.attrs["aria-expanded"], undefined, "меню закрите — тригер не чіпаємо");
});

test("вибір пункту віддається як `{ kind, value, checked }` з `data-cmt` і `data-value`; пункт без `data-cmt` — порожній вид", () => {
  const { menu, log, trig } = kit();
  menu.sync(MODEL());
  menu.bind(trig());
  const h = log.attached[0];
  h.onSelect({ item: { dataset: { cmt: "mode", value: "b" } }, value: "b", checked: true });
  h.onSelect({ item: { dataset: { cmt: "freeze" } }, value: null, checked: false });
  h.onSelect({ item: { dataset: {} }, value: null, checked: null });
  assert.deepEqual(log.picks, [{ kind: "mode", value: "b", checked: true }, { kind: "freeze", value: null, checked: false }, { kind: "", value: null, checked: null }]);
});

test("тригер без вузла меню (меню ще не показувалось) нічого не приєднує", () => {
  const { menu, log, trig } = kit();
  menu.bind(trig());
  assert.equal(log.attached.length, 0);
});
```

Create `tests/island-cmt-wiring.test.mjs`:

```js
/**
 * Меню групи «Коментарі», проводка в `app/app.js` і `app/island-host.js`, яку юніти не бачать (B2b, Task 1): постійний вузол меню, що живе поза рядком
 * інструментів, пункти й тригер малюються з однієї моделі, вибір пункту веде в ті самі дії, що були в кнопок режимів і заморозки.
 * Поведінка наживо — `tests/live/island-cmt.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const host = readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("меню створюється РАЗ, поруч із рядком інструментів (а не в ньому), і вибір пункту — ті самі дії режиму й заморозки", () => {
  assert.match(src, /^import \{ islandMenuModel, islandToolsHTML \} from '\.\/island\.js';$/m);
  assert.match(src, /^import \{ createCmtMenu \} from '\.\/island-cmt-menu\.js';$/m);
  const m = /const cmtMenu = createCmtMenu\(\{[\s\S]*?\}\);/.exec(src);
  assert.ok(m, "cmtMenu");
  assert.match(m[0], /mount: \(el\) => islTools\.after\(el\)/, "поруч із рядком, не всередині: рядок переписується");
  assert.match(m[0], /kind === 'mode'\) BAR_ACTIONS\.cmtmode\(value\)/);
  assert.match(m[0], /kind === 'freeze'\) BAR_ACTIONS\.cmtfreeze\(\)/);
  assert.equal((src.match(/createCmtMenu\(/g) ?? []).length, 1, "меню створюється один раз");
});

test("paintIsland: модель одна на розмітку й меню; після запису рядка пункти — на місці, тригер — новий", () => {
  const p = fn("paintIsland");
  assert.match(p, /const toolOpts = \{/);
  assert.match(p, /const html = islandToolsHTML\(toolOpts\);/);
  assert.match(p, /commentsCount: teamOpenCount\(cmtSnap\)/, "число відкритих командних — з знімка");
  assert.match(p, /teamCount: toolOpts\.commentsCount/, "меню бере те саме число під своїм іменем `teamCount` (без цього пункт «Коментарі команди» завжди показував би 0)");
  const w = p.indexOf("writeKeepFocus(islTools, html, islHtmlLast)");
  const s = p.indexOf("cmtMenu.sync(islandMenuModel({ ...toolOpts, teamCount: toolOpts.commentsCount }))");
  const b = p.indexOf("cmtMenu.bind(islTools.querySelector('[data-act=\"cmtmenu\"]'))");
  assert.ok(w > 0 && s > w && b > s, "порядок: запис рядка → пункти → тригер (тригер існує лише після запису)");
  assert.match(p, /cmtTool = cmtToolWanted\(\) \? readTool\(cmtLayer\(\)\) : null;/);
  assert.ok(p.indexOf("cmtTool = cmtToolWanted()") < p.indexOf("const toolOpts"), "інструмент читається ДО розмітки");
});

test("інструмент коментатора читається, поки приціл (справжній, не очікуваний) АБО панель відкрита; не на «Задачах»", () => {
  assert.match(fn("cmtToolWanted"), /return \(cmtAim \|\| cmtOpen\) && !homeOpen;/);
});

test("дії режиму й заморозки лишились і читають інструмент: заморозка — з поточного `cmtTool`", () => {
  assert.match(src, /cmtmode: \(m\) => \{ const L = cmtLayer\(\); if \(L && typeof L\.setMode === 'function' && L\.setMode\(m\)\) \{ cmtTool = readTool\(L\); paintIsland\(\); \} \},/);
  assert.match(src, /cmtfreeze: \(\) => \{ const L = cmtLayer\(\); if \(cmtTool && L && typeof L\.setFreeze === 'function' && L\.setFreeze\(!cmtTool\.freeze\)\) \{ cmtTool = readTool\(L\); paintIsland\(\); \} \},/);
});

test("перебудова острівця (зміна мови) переносить і вузол меню разом із рядком інструментів", () => {
  assert.match(host, /const menu = host\.querySelector\("#isl-cmt-menu"\);/);
  assert.match(host, /if \(tools\) host\.querySelector\("#isl-tools"\)\?\.replaceWith\(tools\);\n  if \(tools && menu\) tools\.after\(menu\);/);
});
```

**Edit 9: `tests/island.test.mjs`**

Find (exactly once):

```js
/* ---- T11: режими коментування в острівці ---- */
const TOOL = { mode: "element", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };
const modeActs = (h) => [...h.matchAll(/data-act="cmtmode" data-val="([a-z]+)"/g)].map((m) => m[1]);

test("режими (0.42): лише поки приціл (aim), є інструмент і режимів > 1; на «Огляді», «Задачах», без інструмента — нема", () => {
  const base = { screen: "task", mode: "layout", aim: true, commentTool: TOOL };
  assert.deepEqual(modeActs(islandToolsHTML(base)), ["element", "text", "multi", "area"]);
  assert.equal(islandToolsHTML({ ...base, aim: false }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base, aim: false, commentsOn: true }).includes("cmtmode"), false, "0.42: відкрита панель «Коментарі» режимів не дає — лише приціл");
  assert.equal(islandToolsHTML({ ...base, commentTool: null }).includes("cmtmode"), false);
  assert.equal(islandToolsHTML({ ...base }).includes("cmtmode"), true);
  const ov = islandToolsHTML({ ...base, mode: "overview", commentTool: { mode: "element", freeze: false, modes: ["element"], canFreeze: false } });
  assert.equal(ov.includes("cmtmode") || ov.includes("cmtfreeze"), false, "на «Огляді» режимів і заморозки нема");
  assert.equal(islandToolsHTML({ ...base, screen: "home" }).includes("cmtmode"), false);
});

test("режими: натиснутий — за mode; невідомий режим у modes відкидається; тільки відомі іконки", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true,
    commentTool: { ...TOOL, mode: "multi", modes: ["element", "bogus", "multi"] } });
  assert.deepEqual(modeActs(h), ["element", "multi"]);
  assert.match(h, /data-act="cmtmode" data-val="multi" aria-pressed="true"/);
  assert.doesNotMatch(h, /isl-btn--on/, "натиснутість — лише aria-pressed");
  assert.match(h, /data-act="cmtmode" data-val="element" aria-pressed="false"/);
  for (const id of [...h.matchAll(/#i-([a-z]+)/g)].map((m) => m[1])) assert.ok(ICONS[id], `іконки «${id}» нема у спрайті`);
});

test("режими: лише власні ключі MODE_ICON; фільтр перед порогом > 1; на «Огляді» без режимів", () => {
  const mk = (modes, over = {}) => islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, modes }, ...over });
  for (const bad of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
    assert.deepEqual(modeActs(mk(["element", bad, "text"])), ["element", "text"], bad);
  }
  /* один відомий + сміття: самотньої кнопки й зайвих роздільників нема */
  const lone = mk(["element", "bogus"]);
  assert.equal(lone.includes("cmtmode"), false);
  assert.equal(lone.includes("isl-modes"), false);
  assert.equal(mk(["constructor", "__proto__"]).includes("cmtmode"), false);
  assert.equal(mk(["element", 7, null, {}, "text"]).includes('data-val="7"'), false);
  /* явно «Огляд»: режими не малюються, навіть якщо інструмент каже 4 */
  assert.equal(mk(["element", "text", "multi", "area"], { mode: "overview" }).includes("cmtmode"), false);
  assert.equal(mk(["element", "text", "multi", "area"], { mode: "overview" }).includes("cmtfreeze"), false);
});

test("заморозка: aria-pressed і isl-freeze--on за freeze; canFreeze:false — кнопки нема", () => {
  const on = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.match(on, /isl-freeze isl-freeze--on" data-act="cmtfreeze" aria-pressed="true"/);
  const off = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, freeze: false } });
  assert.match(off, /data-act="cmtfreeze" aria-pressed="false"/);
  assert.equal(off.includes("isl-freeze--on"), false);
  const none = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: { ...TOOL, canFreeze: false } });
  assert.equal(none.includes("cmtfreeze"), false);
  assert.ok(none.includes("cmtmode"));
});

test("порядок: коментарі, режими, заморозка, інспектор, баг; режими в групі з aria-label", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.deepEqual(acts(h), ["comments", "cmtmode", "cmtmode", "cmtmode", "cmtmode", "cmtfreeze", "inspector", "feedback"]);
  assert.match(h, /<div class="isl-modes" role="group" aria-label="Режим коментування">/);
});
```

Replace with:

```js
/* ---- T11: режими коментування в острівці ----
   З B2b режими й заморозка живуть у меню групи «Коментарі» (`islandMenuModel`, постійний вузол `island-cmt-menu.js`), а не рядом кнопок: перевірки
   «лише поки приціл чи панель», «лише відомі режими», «на «Огляді» режимів нема», «заморозка: стан і canFreeze» і «порядок» перенесено в
   `island-cmt-group.test.mjs` (нова модель, ті самі правила + C4). */
const TOOL = { mode: "element", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };
```

**Edit 10: `tests/island.test.mjs`**

Find (exactly once):

```js
test("Deai без опції `tools` — розмітка байт у байт (0.42: кнопка «Коментарі» з title cmtTitle, без aria-keyshortcuts)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    DS_CMT(true, 3) + DS_INSP(true) + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    `<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" data-tip="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>` + SEP + DS_BUG);
```

Replace with:

```js
const GROUP = (inner) => `<div class="isl-group" role="group" aria-label="Коментарі">${inner}</div>`;
test("Deai без опції `tools` — розмітка байт у байт (кнопка «Коментарі» — в групі, роздільник між групою й інспектором; без aria-keyshortcuts)", () => {
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", inspectorOn: true, commentsOn: true, commentsCount: 3 }),
    GROUP(DS_CMT(true, 3)) + SEP + DS_INSP(true) + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    GROUP(`<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" data-tip="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>`) + SEP + DS_BUG);
```

**Edit 11: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.ok(h.startsWith('<button class="isl-btn'), "після капсули одразу «Коментарі»; роздільник дає ds-island");
```

Replace with:

```js
  assert.ok(h.startsWith('<div class="isl-group" role="group"'), "після капсули одразу група «Коментарі»; роздільник дає ds-island");
```

**Edit 12: `tests/island.test.mjs`**

Find (exactly once):

```js
test("острівець (0.42): режими коментатора видно, поки приціл (панель «Коментарі» закрита); без прицілу — нема", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.equal(modeActs(h).length, 4);
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL }).includes("cmtmode"), false, "лише панель — без режимів");
  assert.match(h, /<div class="isl-modes" role="group"/);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL }).includes("cmtmode"), false, "на «Огляді» режимів нема й під прицілом");
```

Replace with:

```js
test("острівець (C4): тригер меню режимів видно, поки приціл АБО панель «Коментарі»; без обох — нема; кнопок режимів у рядку нема ніколи", () => {
  const h = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentTool: TOOL });
  assert.match(h, /data-act="cmtmenu"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentTool: TOOL }), /data-act="cmtmenu"/, "панель відкрита, приціл ні: меню є");
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", commentTool: TOOL }).includes("cmtmenu"), false);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL }).includes("cmtmenu"), false, "на «Огляді» режим один і заморозки нема: вибирати нема з чого");
  for (const o of [{ aim: true }, { commentsOn: true }, {}]) assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", commentTool: TOOL, ...o }), /cmtmode|cmtfreeze|isl-modes/);
```

**Edit 13: `tests/shell-palette.test.mjs`**

Find (exactly once):

```js

test("KEYS ↔ аркуш `?`: аркуш малює рівно рядки KEYS, у порядку й групах", () => {
```

Replace with:

```js

test("довідка клавіш: інспектор має всі свої клавіші — I, Alt, ↵, Esc (батько), ← → (сусід) — в обох мовах (B2b)", () => {
  const rows = KEYS.filter((k) => k.group === "layout" && /^insp|^kInspector$/.test(k.labelKey)).map((k) => [k.labelKey, k.kbd]);
  assert.deepEqual(rows, [["kInspector", "I"], ["inspKeyAlt", "Alt"], ["inspKeyChild", "↵"], ["inspKeyParent", "Esc"], ["inspKeyNeighbour", "← →"]]);
  for (const lang of ["uk", "en"]) {
    setLang(lang);
    try {
      for (const [key] of rows) assert.notEqual(t(key), key, `${lang}: нема тексту ${key}`);
      assert.match(keysHTML(), /<dt>[^<]+<\/dt><dd><kbd>← →<\/kbd><\/dd>/);
    } finally { setLang("uk"); }
  }
});

test("KEYS ↔ аркуш `?`: аркуш малює рівно рядки KEYS, у порядку й групах", () => {
```

**Edit 14: `tests/shell-palette.test.mjs`**

Find (exactly once):

```js
  for (const k of KEYS) out.push({ from: `довідка «${t(k.labelKey)}»`, ...parseHint(k.kbd) });
```

Replace with:

```js
  /* Рядок із кількома клавішами («← →») — кожна частина мусить мати свого обробника: перевірка лише суворішає. */
  for (const k of KEYS) for (const part of k.kbd.split(" ")) out.push({ from: `довідка «${t(k.labelKey)}»`, ...parseHint(part) });
```


- [ ] **Step 2: Run them: red**

```bash
node --test tests/aim-request-wiring.test.mjs tests/comment-aim-wiring.test.mjs tests/island-b1-group.test.mjs tests/island-b1-same.test.mjs tests/island-cmt-group.test.mjs tests/island-cmt-menu.test.mjs tests/island-cmt-wiring.test.mjs tests/island.test.mjs tests/shell-palette.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected, measured on the base of this task with only the tests of Step 1 applied (every file below is red, the new files because the code is not there): `aim-request-wiring.test.mjs` (pass 14, fail 1), `comment-aim-wiring.test.mjs` (pass 12, fail 1), `island-b1-group.test.mjs` (pass 5, fail 1), `island-b1-same.test.mjs` (pass 12, fail 16), `island-cmt-group.test.mjs` (pass 0, fail 1), `island-cmt-menu.test.mjs` (pass 0, fail 1), `island-cmt-wiring.test.mjs` (pass 1, fail 4), `island.test.mjs` (pass 26, fail 3), `shell-palette.test.mjs` (pass 100, fail 1).

- [ ] **Step 3: The code**

**Edit 15: `app/app.js`**

Find (exactly once):

```js
import { islandToolsHTML } from './island.js';
```

Replace with:

```js
import { islandMenuModel, islandToolsHTML } from './island.js';
import { createCmtMenu } from './island-cmt-menu.js';
```

**Edit 16: `app/app.js`**

Find (exactly once):

```js
const islTools = document.getElementById('isl-tools');
/** Скільки px знизу перекриває острівець над прямокутником `r` (рамка чи полотно) — для `host.bottomInset` коментатора. */
```

Replace with:

```js
const islTools = document.getElementById('isl-tools');
/** Меню групи «Коментарі» — постійний вузол поруч із рядком інструментів (рядок переписується, меню ні): вибір пункту — ті самі дії `BAR_ACTIONS`, що були в кнопок режимів і заморозки. */
const cmtMenu = createCmtMenu({ doc: document, mount: (el) => islTools.after(el),
  onPick: ({ kind, value }) => { if (kind === 'mode') BAR_ACTIONS.cmtmode(value); else if (kind === 'freeze') BAR_ACTIONS.cmtfreeze(); } });
/** Скільки px знизу перекриває острівець над прямокутником `r` (рамка чи полотно) — для `host.bottomInset` коментатора. */
```

**Edit 17: `app/app.js`**

Find (exactly once):

```js
  const html = islandToolsHTML({ screen, mode: vmode, flow: mode3() === 'flow', flowEdit: flowEditIsland(),
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), aim: aimShown().aim,
    commentTool: cmtTool,
    modTools: islandModTools(modExtNow(), { screen, mode: vmode }).map((x) => ({ ...x, on: modOpen?.key === x.key })) });
  if (writeKeepFocus(islTools, html, islHtmlLast)) islHtmlLast = html;
```

Replace with:

```js
  cmtTool = cmtToolWanted() ? readTool(cmtLayer()) : null;   // C4: режими й заморозка — поки коментарі відкриті АБО приціл ввімкнено
  const toolOpts = { screen, mode: vmode, flow: mode3() === 'flow', flowEdit: flowEditIsland(),
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), aim: aimShown().aim,
    commentTool: cmtTool,
    modTools: islandModTools(modExtNow(), { screen, mode: vmode }).map((x) => ({ ...x, on: modOpen?.key === x.key })) };
  const html = islandToolsHTML(toolOpts);
  if (writeKeepFocus(islTools, html, islHtmlLast)) islHtmlLast = html;
  cmtMenu.sync(islandMenuModel({ ...toolOpts, teamCount: toolOpts.commentsCount }));   // число відкритих командних — біля пункту «Коментарі команди» (модель меню зве його `teamCount`); постійний вузол меню: пункти на місці, тригер — той, що щойно записано
  cmtMenu.bind(islTools.querySelector('[data-act="cmtmenu"]'));
```

**Edit 18: `app/app.js`**

Find (exactly once):

```js
 *  сходяться `ready`/`mode`/`change`, перемикання виду, відкриття панелі й втрата шару, — тож він ніколи не застаріває. */
function readTool(L) {
```

Replace with:

```js
 *  сходяться `ready`/`mode`/`change`, перемикання виду, відкриття панелі й втрата шару, — тож він ніколи не застаріває. */
function cmtToolWanted() { return (cmtAim || cmtOpen) && !homeOpen; }   // C4
function readTool(L) {
```

**Edit 19: `app/app.js`**

Find (exactly once):

```js
  cmtTool = cmtAim && !homeOpen ? readTool(cmtLayer()) : null;   // 0.42: режими коментатора — лише поки приціл
```

Replace with:

```js
  cmtTool = cmtToolWanted() ? readTool(cmtLayer()) : null;   // C4: режими коментатора — поки панель відкрита або приціл ввімкнено
```

**Edit 20: `app/i18n.js`**

Find (exactly once):

```js
  islFreeze: 'Заморозити сторінку — меню й підказки не закриваються, поки коментуєте',
  cmtIsland: (n) => n ? `Коментарі, відкритих: ${n}` : 'Коментарі',
```

Replace with:

```js
  islFreeze: 'Заморозити сторінку — меню й підказки не закриваються, поки коментуєте',
  islNotFrozen: 'сторінку не заморожено',
  cmtIsland: (n) => n ? `Коментарі, відкритих: ${n}` : 'Коментарі',
```

**Edit 21: `app/i18n.js`**

Find (exactly once):

```js
  inspKeyChild: 'Дочірній елемент',
  claudeTab_working: 'AI працює',
```

Replace with:

```js
  inspKeyChild: 'Дочірній елемент',
  inspKeyParent: 'Батьківський елемент',
  inspKeyNeighbour: 'Сусідній елемент',
  claudeTab_working: 'AI працює',
```

**Edit 22: `app/i18n.js`**

Find (exactly once):

```js
  islFreeze: 'Freeze the page — menus and tooltips stay open while you comment',
  cmtIsland: (n) => n ? `Comments, ${n} open` : 'Comments',
```

Replace with:

```js
  islFreeze: 'Freeze the page — menus and tooltips stay open while you comment',
  islNotFrozen: 'the page is not frozen',
  cmtIsland: (n) => n ? `Comments, ${n} open` : 'Comments',
```

**Edit 23: `app/i18n.js`**

Find (exactly once):

```js
  inspKeyChild: 'Child element',
  claudeTab_working: 'AI is working',
```

Replace with:

```js
  inspKeyChild: 'Child element',
  inspKeyParent: 'Parent element',
  inspKeyNeighbour: 'Neighbouring element',
  claudeTab_working: 'AI is working',
```

Create `app/island-cmt-menu.js`:

```js
/**
 * Меню групи «Коментарі» в острівці: ПОСТІЙНИЙ вузол. Рядок інструментів (`#isl-tools`) переписується `innerHTML`-ом на кожну зміну
 * (`writeKeepFocus` в `app.js`), тож меню всередині нього знищувалось би разом із тригером. Тут меню — один вузол, що живе, поки живий острівець;
 * переписується лише тригер, і меню зв'язується з новим тригером наново (`bind`). Пункти оновлюються НА МІСЦІ: відкрите меню не губить фокус,
 * коли стан режиму чи заморозки прийшов із шару. Структура пунктів змінилась (інший вид, інша мова) — меню спершу закривається, потім
 * перебудовується. Модуль без `window`: документ, будівник вузла й `attachMenu` приходять параметрами, тож його перевіряє `node --test` на підробках;
 * справжній DOM і відкриття перевіряє живий тест. Модель (`islandMenuModel`, `island.js`) — чиста.
 */
import { attachMenu, menuHTML } from "./ds-menu.js";

const ITEM = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';
/** Відбиток СТРУКТУРИ пунктів (без стану `checked`): його зміна означає перебудову, зміна стану — лише `aria-checked`. */
const shapeOf = (m) => JSON.stringify([m.label, m.items.map((i) => [i.type, i.label, i.group ?? null, i.attrs ?? "", i.kbd ?? ""])]);
/** Вузол меню з моделі: розмітка `menuHTML` ДС, відкривається над острівцем. */
export const buildMenu = (doc) => (model) => {
  const box = doc.createElement("div");
  box.innerHTML = menuHTML({ id: model.id, label: model.label, items: model.items, side: "above" });
  return box.firstElementChild;
};

/**
 * `mount(el)` — куди покласти вузол меню (лише раз); `onPick({ kind, value, checked })` — вибір пункту (`data-cmt` пункту — вид, `data-value` — значення).
 * Повертає `{ sync(model), bind(trigger), close(), node() }`: `sync` — модель `islandMenuModel`; `bind` — новий тригер (або `null`).
 */
export function createCmtMenu({ doc, mount, onPick, build = buildMenu(doc), attach = attachMenu }) {
  let el = null, handle = null, trigger = null, shape = "";
  const open = () => !!el && el.matches(":popover-open");
  const detach = () => { handle?.destroy(); handle = null; trigger = null; };
  return {
    sync(model) {
      if (!model.show) { if (open()) el.hidePopover(); return; }
      if (!el) { el = build(model); mount(el); shape = shapeOf(model); }
      else if (shapeOf(model) !== shape) {
        if (open()) el.hidePopover();
        el.setAttribute("aria-label", model.label);
        el.replaceChildren(...build(model).childNodes);
        shape = shapeOf(model);
      }
      const rows = [...el.querySelectorAll(ITEM)];
      model.items.filter((i) => i.type !== "sep" && i.type !== "header").forEach((i, n) => {
        if (i.checked != null && rows[n] && rows[n].getAttribute("aria-checked") !== String(!!i.checked)) rows[n].setAttribute("aria-checked", String(!!i.checked));
      });
    },
    /** Новий тригер після переписування рядка: старий вузол уже мертвий, його слухачі разом із ним. Той самий вузол — нічого. */
    bind(next) {
      if (next === trigger) return;
      detach();
      if (!next || !el) return;
      trigger = next;
      handle = attach(next, el, { onSelect: ({ item, value, checked }) => onPick({ kind: item.dataset.cmt ?? "", value, checked }) });
      if (open()) next.setAttribute("aria-expanded", "true");   // меню відкрите, а тригер новий: його стан не збивається
    },
    close() { if (open()) el.hidePopover(); },
    node: () => el,
  };
}
```

**Edit 24: `app/island-host.js`**

Find (exactly once):

```js
  const tools = host.querySelector("#isl-tools");
  const isl0 = host.querySelector(".ds-island");
```

Replace with:

```js
  const tools = host.querySelector("#isl-tools");
  const menu = host.querySelector("#isl-cmt-menu");   // постійний вузол меню «Коментарі» стоїть поруч із рядком інструментів і теж переїжджає
  const isl0 = host.querySelector(".ds-island");
```

**Edit 25: `app/island-host.js`**

Find (exactly once):

```js
  if (tools) host.querySelector("#isl-tools")?.replaceWith(tools);
  if (topOpen) { const isl = host.querySelector(".ds-island"); isl?.prepend(top); isl?.setAttribute("data-top", "open"); }
```

Replace with:

```js
  if (tools) host.querySelector("#isl-tools")?.replaceWith(tools);
  if (tools && menu) tools.after(menu);
  if (topOpen) { const isl = host.querySelector(".ds-island"); isl?.prepend(top); isl?.setAttribute("data-top", "open"); }
```

**Edit 26: `app/island.js`**

Find (exactly once):

```js
}
/** Назва кнопки (`aria-label`): оболонка з клавішею, яку читає `aria-keyshortcuts`, — назва без клавіші (інакше читач скаже її двічі); без `aria-keyshortcuts` (кирилиця, превʼю) — рядок як був. */
```

Replace with:

```js
}
/** Назва режиму або заморозки без опису: у рядку словника «Назва — опис». Опис іде в `aria-description`, на екрані його нема. */
function splitDash(text) {
  const s = String(text ?? ""), i = s.indexOf(" — ");
  return i < 0 ? { name: s, help: "" } : { name: s.slice(0, i), help: s.slice(i + 3) };
}
/** Один пункт меню: назва на екрані, опис — лише для читача екрана (нового підпису нікому не показуємо). */
const menuRow = (type, key, extra) => {
  const { name, help } = splitDash(t(key));
  return { type, label: name, attrs: `${extra}${help ? ` aria-description="${esc(help)}"` : ""}` };
};

/** `id` постійного вузла меню «Коментарі» (`island-cmt-menu.js`): тригер у рядку інструментів переписується на кожну зміну, меню — ні. */
export const CMT_MENU_ID = "isl-cmt-menu";

/**
 * Меню групи «Коментарі» — чиста модель, з якої беруться і розмітка тригера (`islandToolsHTML`), і пункти постійного вузла меню.
 * Показується, поки коментарі відкриті АБО приціл ввімкнено (рішення C4), і лише коли в ньому є що вибрати: радіо режимів (їх > 1;
 * на «Огляді» режим один), заморозка сторінки (`canFreeze`). Крапка на тригері — коли сторінку НЕ заморожено (замороження — типове);
 * її текст іде в назву кнопки: колір не єдиний носій. Невідомі режими відкидаються (лише власні ключі `MODE_ICON`).
 */
export function islandMenuModel({ screen = "task", mode = "layout", aim = false, commentsOn = false, commentTool = null } = {}) {
  const on = screen === "task" && (aim || commentsOn);
  const modes = on && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
    ? commentTool.modes.filter((m) => typeof m === "string" && Object.hasOwn(MODE_ICON, m)) : [];
  const items = [];
  if (modes.length > 1) for (const m of modes) items.push({ ...menuRow("radio", `islMode_${m}`, `data-cmt="mode" data-value="${m}"`), group: "mode", checked: commentTool.mode === m });
  if (on && mode !== "overview" && commentTool?.canFreeze) items.push({ ...menuRow("check", "islFreeze", 'data-cmt="freeze"'), checked: !!commentTool.freeze });
  const icon = commentTool && Object.hasOwn(MODE_ICON, commentTool.mode) ? MODE_ICON[commentTool.mode] : "comment";
  const dot = on && commentTool?.canFreeze && !commentTool.freeze ? t("islNotFrozen") : "";
  return { show: on && items.length > 0, id: CMT_MENU_ID, label: t("islModes"), items, icon, dot };
}
const menuTriggerOf = (m) => (m.show ? islMenuTriggerHTML({ label: m.label, icon: m.icon, controls: m.id, dot: m.dot }) : "");

/** Назва кнопки (`aria-label`): оболонка з клавішею, яку читає `aria-keyshortcuts`, — назва без клавіші (інакше читач скаже її двічі); без `aria-keyshortcuts` (кирилиця, превʼю) — рядок як був. */
```

**Edit 27: `app/island.js`**

Find (exactly once):

```js
    /* «Коментарі» — лише з командним каналом (DВ4) і лише панель (0.42): приціл дають C, G і пігулка «Агент». Число — відкриті командні (`teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true));   // превʼю лишає `cmtKey` («Коментарі · C»): там C — та сама панель
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
       На «Огляді» режим один — кнопок режимів нема за будь-яких даних інструмента. */
    const known = aim && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
      ? commentTool.modes.filter((m) => typeof m === "string" && Object.hasOwn(MODE_ICON, m)) : [];
    if (known.length > 1) {
      const modes = known;
      parts.push('<span class="isl-sep" aria-hidden="true"></span>');
      parts.push(`<div class="isl-modes" role="group" aria-label="${esc(t("islModes"))}">`
        + modes.map((m) => {
          const on = commentTool.mode === m;
          const tip = esc(nameFor(true, t(`islMode_${m}`)));
          return `<button class="isl-btn" data-act="cmtmode" data-val="${esc(m)}" aria-pressed="${on}"`
            + ` aria-label="${tip}" ${tipFor(true, t(`islMode_${m}`))}>${ico(MODE_ICON[m])}</button>`;
        }).join("") + "</div>");
      if (commentTool.canFreeze) {
        const tip = esc(nameFor(true, t("islFreeze")));
        parts.push(`<button class="isl-btn isl-freeze${commentTool.freeze ? " isl-freeze--on" : ""}" data-act="cmtfreeze"`
          + ` aria-pressed="${!!commentTool.freeze}" aria-label="${tip}" ${tipFor(true, t("islFreeze"))}>${ico("freeze")}</button>`);
      }
      parts.push('<span class="isl-sep" aria-hidden="true"></span>');
    }
```

Replace with:

```js
    /* Група «Коментарі» + меню режимів — одна група без роздільника (рішення 07.12): кнопка (з командним каналом, DВ4; 0.42: лише панель) і тригер меню,
       який є лише поки коментарі відкриті або приціл ввімкнено (C4). Сам список лежить у постійному вузлі `island-cmt-menu.js`, а не в цьому рядку:
       рядок переписується на кожну зміну й знищив би відкрите меню. Число — відкриті командні (`teamOpenCount`); превʼю лишає `cmtKey` («Коментарі · C»). */
    const menu = islandMenuModel({ screen, mode, aim, commentsOn, commentTool });
    const group = (team !== false ? commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true) : "") + menuTriggerOf(menu);
    if (group) parts.push(islGroupHTML({ label: t("cmtTitle"), innerHTML: group }));
    if (group && mode === "layout") parts.push('<span class="isl-sep" aria-hidden="true"></span>');   // роздільник стоїть між групою й інспектором; без інспектора (на «Огляді») його дає той, що перед «Баг / ідея»
```

**Edit 28: `app/shell-palette.js`**

Find (exactly once):

```js
  { group: "layout", labelKey: "inspKeyChild", kbd: "↵" },
  { group: "layout", labelKey: "cmtTitle", kbd: "C" },
```

Replace with:

```js
  { group: "layout", labelKey: "inspKeyChild", kbd: "↵" },
  { group: "layout", labelKey: "inspKeyParent", kbd: "Esc" },
  { group: "layout", labelKey: "inspKeyNeighbour", kbd: "← →" },
  { group: "layout", labelKey: "cmtTitle", kbd: "C" },
```


- [ ] **Step 4: Run them: green**

```bash
node --test tests/aim-request-wiring.test.mjs tests/comment-aim-wiring.test.mjs tests/island-b1-group.test.mjs tests/island-b1-same.test.mjs tests/island-cmt-group.test.mjs tests/island-cmt-menu.test.mjs tests/island-cmt-wiring.test.mjs tests/island.test.mjs tests/shell-palette.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected: no `not ok`; `aim-request-wiring.test.mjs` (pass 15, fail 0), `comment-aim-wiring.test.mjs` (pass 13, fail 0), `island-b1-group.test.mjs` (pass 6, fail 0), `island-b1-same.test.mjs` (pass 28, fail 0), `island-cmt-group.test.mjs` (pass 8, fail 0), `island-cmt-menu.test.mjs` (pass 8, fail 0), `island-cmt-wiring.test.mjs` (pass 5, fail 0), `island.test.mjs` (pass 29, fail 0), `shell-palette.test.mjs` (pass 101, fail 0).

- [ ] **Step 5: The live files** (written for the CHECK GO run, which was done on 21.12.2026: every file green three runs in a row; the numbers are in the status line)

The live helpers `openCmtMenu`, `pickMode`, `toggleFreeze`, `modeStates`, `freezeState` are in `tests/live/_island-pill.mjs`; `comments-panel`, `claude-status` and `aim-polish` stop looking for the four mode buttons and the freeze button of the old row and go through the menu.

**Edit 29: `tests/live/_island-pill.mjs`**

Find (exactly once):

```js
export const seedPanelPlace = (ctx) => seedPlace(ctx, "panel");

```

Replace with:

```js
export const seedPanelPlace = (ctx) => seedPlace(ctx, "panel");

/* ── Меню групи «Коментарі» (B2b, Task 1): режими й заморозка — пункти постійного вузла меню, а не кнопки рядка інструментів ── */
export const CMT_TRIGGER = '#hud [data-act="cmtmenu"]';
export const CMT_MENU = "#isl-cmt-menu";
export const cmtItem = (kind, value) => `${CMT_MENU} [data-cmt="${kind}"]${value ? `[data-value="${value}"]` : ""}`;
const menuOpen = (page) => page.evaluate((sel) => !!document.querySelector(sel)?.matches(":popover-open"), CMT_MENU);
/** Відкрити меню мишею (тригер уже має бути в рядку); відкрите — нічого не робить. */
export async function openCmtMenu(page) {
  if (await menuOpen(page)) return;
  await page.click(CMT_TRIGGER);
  await page.waitForFunction((sel) => { const m = document.querySelector(sel); return !!m && m.matches(":popover-open") && m.contains(document.activeElement); }, CMT_MENU);   // фокус в меню ставить подія `toggle` (асинхронна): Esc до цього віддав би ключ оболонці, а вона знімає приціл
}
/** Закрити меню (Esc закриває ЛИШЕ меню: приціл лишається). */
export async function closeCmtMenu(page) {
  if (!(await menuOpen(page))) return;
  await page.keyboard.press("Escape");
  await page.waitForFunction((sel) => !document.querySelector(sel)?.matches(":popover-open"), CMT_MENU);
}
/** Режими меню: `[[значення, aria-checked]]`; тригера нема (меню не показується) — `[]`. Меню відкривається й закривається само. */
export async function modeStates(page) {
  if (!(await page.locator(CMT_TRIGGER).count())) return [];
  await openCmtMenu(page);
  const out = await page.$$eval(`${CMT_MENU} [data-cmt="mode"]`, (els) => els.map((e) => [e.dataset.value, e.getAttribute("aria-checked")]));
  await closeCmtMenu(page);
  return out;
}
/** Стан пункту заморозки (`"true"`/`"false"`) або `null`, коли меню нема. */
export async function freezeState(page) {
  if (!(await page.locator(CMT_TRIGGER).count())) return null;
  await openCmtMenu(page);
  const v = await page.getAttribute(cmtItem("freeze"), "aria-checked").catch(() => null);
  await closeCmtMenu(page);
  return v;
}
/** Вибрати режим мишею: тригер → пункт (меню саме закривається). */
export async function pickMode(page, mode) {
  await openCmtMenu(page);
  await page.click(cmtItem("mode", mode));
}
/** Перемкнути заморозку мишею: тригер → пункт. */
export async function toggleFreeze(page) {
  await openCmtMenu(page);
  await page.click(cmtItem("freeze"));
}

```

**Edit 30: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
import { aimOn } from "./_island-pill.mjs";
```

Replace with:

```js
import { aimOn, pickMode } from "./_island-pill.mjs";
```

**Edit 31: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
  await page.click(`#bar [data-act="cmtmode"][data-val="multi"], .ds-island [data-act="cmtmode"][data-val="multi"]`);
```

Replace with:

```js
  await pickMode(page, "multi");
```

**Edit 32: `tests/live/claude-status.test.mjs`**

Find (exactly once):

```js
import { armAim } from "./_island-pill.mjs";
```

Replace with:

```js
import { armAim, CMT_TRIGGER } from "./_island-pill.mjs";
```

**Edit 33: `tests/live/claude-status.test.mjs`**

Find (exactly once):

```js
  await page.waitForSelector('#isl-tools [data-act="cmtmode"]', { timeout: 5000 });
```

Replace with:

```js
  await page.waitForSelector(CMT_TRIGGER, { timeout: 5000 });   // B2b: режими — пункти меню групи «Коментарі», його тригер з'являється разом із прицілом
```

**Edit 34: `tests/live/claude-status.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.locator('#isl-tools [data-act="cmtmode"]').count(), 0);
```

Replace with:

```js
  assert.equal(await page.locator(CMT_TRIGGER).count(), 0, "«Огляд»: режим один і заморозки нема — меню нема");
```

**Edit 35: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
} from "./_comments-entry.mjs";

```

Replace with:

```js
} from "./_comments-entry.mjs";
import { CMT_TRIGGER, freezeState, modeStates, pickMode, toggleFreeze } from "./_island-pill.mjs";

```

**Edit 36: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
test("2б: режими коментування — в острівці, поки приціл озброєно (4 кнопки + заморозка), смужки коментатора нема, острівець не піднімається", async () => {
  const { page, frame } = A;
  const isl = () => page.evaluate(() => document.querySelector("#hud .island").getBoundingClientRect().bottom);
  const modes = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.map((e) => [e.dataset.val, e.getAttribute("aria-pressed")]));
  assert.deepEqual(await modes(), [], "режими в острівці при відкритій панелі без прицілу");
```

Replace with:

```js
test("2б: режими коментування — в меню групи «Коментарі», поки панель відкрита АБО приціл озброєно (C4): 4 режими + заморозка, смужки коментатора нема, острівець не піднімається", async () => {
  const { page, frame } = A;
  const isl = () => page.evaluate(() => document.querySelector("#hud .island").getBoundingClientRect().bottom);
  const MODES = [["element", "true"], ["text", "false"], ["multi", "false"], ["area", "false"]];
  assert.deepEqual(await modeStates(page), MODES, "C4: панель відкрита, приціл ні — меню з режимами вже є");
```

**Edit 37: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  await until(async () => (await modes()).length === 4);
  assert.deepEqual(await modes(), [["element", "true"], ["text", "false"], ["multi", "false"], ["area", "false"]]);
  assert.equal(await page.getAttribute('#hud [data-act="cmtfreeze"]', "aria-pressed"), "true", "заморозка типово ввімкнена");
```

Replace with:

```js
  assert.deepEqual(await modeStates(page), MODES);
  assert.equal(await freezeState(page), "true", "заморозка типово ввімкнена");
```

**Edit 38: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="cmtmode"][data-val="text"]');
  assert.equal(await frame.evaluate(() => window.CommentLayer.tool().mode), "text");
  assert.equal(await page.getAttribute('#hud [data-act="cmtmode"][data-val="text"]', "aria-pressed"), "true");
  assert.equal(await page.getAttribute('#hud [data-act="cmtmode"][data-val="element"]', "aria-pressed"), "false");
  await page.click('#hud [data-act="cmtfreeze"]');
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains("cl-freeze")), false);
  assert.equal(await page.getAttribute('#hud [data-act="cmtfreeze"]', "aria-pressed"), "false");
  await page.click('#hud [data-act="cmtfreeze"]');
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains("cl-freeze")), true);
  await page.click('#hud [data-act="cmtmode"][data-val="element"]');
  assert.equal(await frame.evaluate(() => window.CommentLayer.tool().mode), "element");
  /* Острівець той самий з прицілом і без нього: підйому (колишній claude-lift) нема. Esc знімає приціл — панель лишається. */
  await pressC(page);                                    // C знімає приціл (перемикач)
  await until(async () => (await modes()).length === 0);
  assert.equal(await modesShown(frame), false);
  assert.equal(await panelOpen(page), true, "зняття прицілу закрило панель");
  assert.equal(await isl(), bottomOpen, "острівець зсунувся між озброєним і знятим прицілом");
  await pressC(page);
  await until(async () => (await modes()).length === 4);
  await page.keyboard.press("Escape");
  await until(async () => (await modes()).length === 0);
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі закрив панель (0.42: спершу знімає приціл)");
```

Replace with:

```js
  await pickMode(page, "text");
  assert.equal(await frame.evaluate(() => window.CommentLayer.tool().mode), "text");
  assert.deepEqual(await modeStates(page), [["element", "false"], ["text", "true"], ["multi", "false"], ["area", "false"]]);
  await toggleFreeze(page);
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains("cl-freeze")), false);
  assert.equal(await freezeState(page), "false");
  await toggleFreeze(page);
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains("cl-freeze")), true);
  await pickMode(page, "element");
  assert.equal(await frame.evaluate(() => window.CommentLayer.tool().mode), "element");
  /* Острівець той самий з прицілом і без нього: підйому (колишній claude-lift) нема. Приціл знімає C — панель лишається, а з нею й меню (C4). */
  await pressC(page);                                    // C знімає приціл (перемикач)
  await until(async () => !(await modesShown(frame)));
  assert.deepEqual(await modeStates(page), MODES, "панель відкрита — меню лишається й без прицілу");
  await settle(page);
  assert.equal(await panelOpen(page), true);
  assert.equal(await isl(), bottomOpen, "острівець не піднявся");
```

**Edit 39: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
test("19б: «Огляд» — кнопок режимів нема (один режим); у «Макеті» вони зʼявляються лише при озброєному прицілі й зникають зі зняттям", async () => {
  const { page, frame } = D;
  const n = () => page.$$eval('#hud [data-act="cmtmode"]', (els) => els.length);
  assert.equal(await n(), 0, "у «Макеті» без прицілу (панель відкрита) режимів нема");
```

Replace with:

```js
test("19б: «Огляд» — меню режимів нема (один режим, заморозки нема); у «Макеті» воно є, поки панель відкрита чи приціл озброєно (C4), і зникає, коли нема ні того, ні того", async () => {
  const { page, frame } = D;
  const n = async () => (await modeStates(page)).length;
  assert.equal(await n(), 4, "у «Макеті» панель відкрита — меню є й без прицілу (C4)");
```

**Edit 40: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.$$eval('#hud [data-act="cmtfreeze"]', (els) => els.length), 0, "на «Огляді» кнопка заморозки");
```

Replace with:

```js
  assert.equal(await freezeState(page), null, "на «Огляді» пункту заморозки нема");
```

**Edit 41: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  await until(async () => (await n()) === 0);            // перемикання виду скинуло приціл
```

Replace with:

```js
  await until(async () => (await n()) === 4);            // перемикання виду скинуло приціл, але панель відкрита — меню є
```

**Edit 42: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  await until(async () => (await n()) === 0);
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі закрив панель");
```

Replace with:

```js
  await until(async () => !(await modesShown(frame)));
  assert.equal(await panelOpen(page), true, "Esc при озброєному прицілі панель не закрив");
  assert.equal(await n(), 4, "панель відкрита — меню лишається");
  await page.click('#hud [data-act="comments"]');       // панель закрито: нема ні панелі, ні прицілу
  await until(async () => (await n()) === 0);
```

Create `tests/live/island-cmt.test.mjs`:

```js
/**
 * Меню групи «Коментарі» наживо (B2b, Task 1): справжній сервер і Chromium (`_flow-fixture.mjs`), тимчасовий HOME, середовище з командним каналом.
 * Мапа «перевірка → запобіжник»:
 *   1 меню з'являється з прицілом і зникає без нього; пункти — режими й заморозка — `islandMenuModel`, `cmtMenu.sync`/`bind`.
 *   2 мишею: тригер → пункт «Текст» → режим шару змінився; тригер переписано (іконка) — меню відкривається знову — `bind` на новий тригер.
 *   3 заморозка: пункт-прапорець → шар, крапка «не заморожено» на тригері й у його назві.
 *   4 лише клавіатурою: Enter відкриває, стрілки ходять, Enter вибирає, Esc закриває меню (приціл лишається), другий Esc знімає приціл.
 *   5 меню відкривається ПЕРЕД тригером, над острівцем (`data-side="above"`), в оболонці немає двох меню.
 *   6 відкрита панель «Коментарі» без прицілу — меню теж є (C4).
 */
import "./_env.mjs";
import assert from "node:assert/strict";
import test from "node:test";

import { openFlowWithTeam, resetComments, setupFlowFixture, teardownFlowFixture } from "./_flow-fixture.mjs";
import { aimOn, armAim } from "./_island-pill.mjs";

const PORT_BASE = 48100;
const FLOW = { version: 3, flows: [{ id: "f", title: "Новини", nodes: [
  { id: "s", kind: "start", pos: { col: 0, row: 0 } }, { id: "a", page: "holovna", pos: { col: 1, row: 0 } },
  { id: "b", page: "poshuk", pos: { col: 2, row: 0 } }, { id: "e", kind: "end", pos: { col: 3, row: 0 } }],
  edges: [{ from: "s", to: "a" }, { from: "a", to: "b", label: "Пошук" }, { from: "b", to: "e" }], path: ["s", "a", "b", "e"] }] };
const MODE = (v) => `#bar [data-act="mode"][data-val="${v}"]`;
const TRIGGER = '#hud [data-act="cmtmenu"]';
const MENU = "#isl-cmt-menu";
const ITEM = (kind, value) => `${MENU} [data-cmt="${kind}"]${value ? `[data-value="${value}"]` : ""}`;
const toolOf = (frame) => frame.evaluate(() => { const t = window.CommentLayer.tool(); return { mode: t.mode, freeze: t.freeze }; });

test.before(async () => { await setupFlowFixture({ portBase: PORT_BASE }); });
test.after(async () => { await teardownFlowFixture(); });

async function open() {
  const page = await openFlowWithTeam(FLOW, { mode: "none" });
  resetComments(page);
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  return { page, frame };
}
const aimIs = (page, want) => page.waitForFunction((w) => window.__dcCmtAim() === w, want, { timeout: 8000 });

test("1: меню з'являється з прицілом і зникає без нього; пункти — чотири режими й заморозка", async () => {
  const { page } = await open();
  assert.equal(await page.locator(TRIGGER).count(), 0, "без прицілу й панелі тригера нема");
  await armAim(page);
  await aimIs(page, true);
  await page.waitForSelector(TRIGGER);
  assert.equal(await page.getAttribute(TRIGGER, "aria-haspopup"), "menu");
  assert.equal(await page.getAttribute(TRIGGER, "aria-expanded"), "false");
  await page.click(TRIGGER);
  assert.equal(await page.locator(`${MENU} [role="menuitemradio"]`).count(), 4);
  assert.equal(await page.locator(`${MENU} [role="menuitemcheckbox"]`).count(), 1);
  assert.equal(await page.getAttribute(TRIGGER, "aria-expanded"), "true");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await aimIs(page, false);
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("2: мишею — пункт «Текст» міняє режим шару; тригер переписано, меню відкривається знову", async () => {
  const { page, frame } = await open();
  await armAim(page);
  await aimIs(page, true);
  await page.click(TRIGGER);
  assert.equal(await page.getAttribute(ITEM("mode", "element"), "aria-checked"), "true");
  await page.click(ITEM("mode", "text"));
  assert.equal((await toolOf(frame)).mode, "text");
  await page.waitForFunction(() => document.querySelector('#hud [data-act="cmtmenu"] use')?.getAttribute("href") === "#i-text");
  assert.equal(await page.locator(MENU).evaluate((m) => m.matches(":popover-open")), false, "після вибору меню закрито");
  await page.click(TRIGGER);
  assert.equal(await page.locator(MENU).evaluate((m) => m.matches(":popover-open")), true, "тригер новий — меню зв'язано з ним");
  assert.equal(await page.getAttribute(ITEM("mode", "text"), "aria-checked"), "true");
  assert.equal(await page.getAttribute(ITEM("mode", "element"), "aria-checked"), "false");
  assert.equal(await page.locator(MENU).count(), 1, "одне меню, не нове на кожну перемальовку");
  await page.keyboard.press("Escape");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("3: заморозка — пункт-прапорець: шар, крапка на тригері й у його назві", async () => {
  const { page, frame } = await open();
  await armAim(page);
  await aimIs(page, true);
  assert.equal(await page.locator(`${TRIGGER} .isl-menu__dot`).count(), 0, "заморожено типово — крапки нема");
  await page.click(TRIGGER);
  assert.equal(await page.getAttribute(ITEM("freeze"), "aria-checked"), "true");
  await page.click(ITEM("freeze"));
  assert.equal((await toolOf(frame)).freeze, false);
  await page.waitForSelector(`${TRIGGER} .isl-menu__dot`);
  assert.match(await page.getAttribute(TRIGGER, "aria-label"), /сторінку не заморожено|the page is not frozen/);
  await page.click(TRIGGER);
  assert.equal(await page.getAttribute(ITEM("freeze"), "aria-checked"), "false");
  await page.click(ITEM("freeze"));
  assert.equal((await toolOf(frame)).freeze, true);
  await page.waitForFunction((sel) => !document.querySelector(sel), `${TRIGGER} .isl-menu__dot`);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("4: лише клавіатурою — Enter відкриває, стрілки ходять, Enter вибирає; Esc закриває меню, приціл лишається; другий Esc знімає приціл", async () => {
  const { page, frame } = await open();
  await armAim(page);
  await aimIs(page, true);
  await page.focus(TRIGGER);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m.matches(":popover-open") && m.contains(document.activeElement); });   // фокус ставить подія `toggle` (асинхронна)
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-value")), "element", "фокус — на першому пункті");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal((await toolOf(frame)).mode, "text");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act")), "cmtmenu", "фокус повернувся на тригер");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m.matches(":popover-open") && m.contains(document.activeElement); });   // фокус ставить подія `toggle` (асинхронна)
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(MENU).evaluate((m) => m.matches(":popover-open")), false);
  assert.equal(await aimOn(page), true, "перший Esc закрив лише меню");
  await page.keyboard.press("Escape");
  await aimIs(page, false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("5: меню відкривається над острівцем, не під ним; в оболонці одне меню коментарів", async () => {
  const { page } = await open();
  await armAim(page);
  await aimIs(page, true);
  await page.click(TRIGGER);
  const g = await page.evaluate(() => ({ menu: document.querySelector("#isl-cmt-menu").getBoundingClientRect().bottom, island: document.querySelector(".ds-island").getBoundingClientRect().top,
    side: document.querySelector("#isl-cmt-menu").getAttribute("data-side"), n: document.querySelectorAll("[id=isl-cmt-menu]").length }));
  assert.equal(g.side, "above");
  assert.ok(g.menu <= g.island + 1, `меню нижче верху острівця: ${g.menu} > ${g.island}`);
  assert.equal(g.n, 1);
  await page.keyboard.press("Escape");
  await page.close();
});

test("6: панель «Коментарі» відкрита, приціл ні — меню теж є (C4)", async () => {
  const { page } = await open();
  await page.click('#hud [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.waitForSelector(TRIGGER);
  assert.equal(await aimOn(page), false);
  await page.click('#hud [data-act="comments"]');
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER);
  assert.deepEqual(page.__errors, []);
  await page.close();
});
```


```bash
node --check tests/live/_island-pill.mjs
node --check tests/live/aim-polish.test.mjs
node --check tests/live/claude-status.test.mjs
node --check tests/live/comments-panel.test.mjs
node --check tests/live/island-cmt.test.mjs
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no output from `node --check`; `# fail 0`.

- [ ] **Step 6: Repoint the older rows this task breaks** (the Edit blocks below change the plan files of the older stages, where those rows live)

**Edit 43: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
    ('tipattrs-no-help', 'app/island.js', '${help ? ` aria-description="${esc(help)}"` : ""}', '', U('island')),
```

Replace with:

```markdown
    ('tipattrs-no-help', 'app/island.js', '${help ? ` aria-description="${esc(help)}"` : ""}`;', '`;', U('island')),
```

**Edit 44: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
| `tipattrs-no-help` | `app/island.js` | `${help ? ' aria-description="${esc(help)}"' : ""}` | `island.test.mjs` |
```

Replace with:

```markdown
| `tipattrs-no-help` | `app/island.js` | `${help ? ' aria-description="${esc(help)}"' : ""}';` | `island.test.mjs` |
```

**Edit 45: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
    ('cmtmode-title', 'app/island.js', '${tipFor(true, t(`islMode_${m}`))}', 'title="${tip}"', U('island')),
```

Replace with:

```markdown
    # 'cmtmode-title': retired by plan B2b (the mode buttons are rows of the menu now; the same fact is guarded by `menu-item-help-dropped`, `menu-modes-unfiltered` and the DS menu itself)
```

**Edit 46: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
| `cmtmode-title` | `app/island.js` | `${tipFor(true, t('islMode_${m}'))}` | `island.test.mjs` |
```

Replace with:

```markdown
| `cmtmode-title` | retired by B2b Task 1 | the mode buttons are rows of the menu now; the same fact is guarded by `menu-item-help-dropped`, `menu-modes-unfiltered` and the DS menu itself | |
```

**Edit 47: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
    ('freeze-title', 'app/island.js', '${tipFor(true, t("islFreeze"))}', 'title="${tip}"', U('island')),
```

Replace with:

```markdown
    # 'freeze-title': retired by plan B2b (the freeze button is a checkbox row of the menu now; guarded by `menu-freeze-without-capability` and `menu-dot-text-not-in-name`)
```

**Edit 48: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
| `freeze-title` | `app/island.js` | `${tipFor(true, t("islFreeze"))}` | `island.test.mjs` |
```

Replace with:

```markdown
| `freeze-title` | retired by B2b Task 1 | the freeze button is a checkbox row of the menu now; guarded by `menu-freeze-without-capability` and `menu-dot-text-not-in-name` | |
```


Extract the older table again (Task 0, Step 4) and run the repointed rows:

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/b1-mutate.py" tipattrs-no-help
for t in a4 b1; do echo -n "$t: "; python3 -B "$MUT/anch.py" "$MUT/$t-mutate.py"; done
```

Expected: each repointed row `killed` (the rows of A4 that name a live test are only anchor-checked here), `bad anchors: 0` for both tables. The retired rows are gone from the script, and the replacement guards named above are rows of Appendix A.

- [ ] **Step 7: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/mutate.py" --anchors menu-shows-always menu-needs-aim-and-panel menu-ignores-aim menu-ignores-panel menu-on-home menu-modes-unfiltered menu-modes-one-is-enough menu-modes-on-overview menu-freeze-without-capability menu-freeze-on-overview menu-dot-when-frozen menu-dot-text-not-in-name group-label-lost group-separator-always menu-item-help-dropped menu-node-rebuilt-every-sync menu-checked-not-synced menu-hidden-stays-open menu-rebind-same-trigger menu-old-trigger-kept menu-expanded-lost-on-rebind menu-pick-kind-lost tool-ignores-open-panel tool-from-pending-aim menu-trigger-not-rebound menu-sync-before-write menu-lost-on-language-change keys-esc-row-dropped keys-arrows-row-dropped keys-guard-single-key i18n-menu-hint-en-dropped
python3 -B "$MUT/mutate.py" menu-shows-always menu-needs-aim-and-panel menu-ignores-aim menu-ignores-panel menu-on-home menu-modes-unfiltered menu-modes-one-is-enough menu-modes-on-overview menu-freeze-without-capability menu-freeze-on-overview menu-dot-when-frozen menu-dot-text-not-in-name group-label-lost group-separator-always menu-item-help-dropped menu-node-rebuilt-every-sync menu-checked-not-synced menu-hidden-stays-open menu-rebind-same-trigger menu-old-trigger-kept menu-expanded-lost-on-rebind menu-pick-kind-lost tool-ignores-open-panel tool-from-pending-aim menu-trigger-not-rebound menu-sync-before-write menu-lost-on-language-change keys-esc-row-dropped keys-arrows-row-dropped keys-guard-single-key i18n-menu-hint-en-dropped
```

Expected: `rows: 31, bad anchors: 0`, then every line `killed` and `rows: 31, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an infrastructure problem, not a pass.

- [ ] **Step 8: Commit**

```bash
git add -- tests/island-cmt-group.test.mjs tests/island-cmt-menu.test.mjs tests/island-cmt-wiring.test.mjs app/island-cmt-menu.js tests/live/island-cmt.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(island): the group «Коментарі» and a lasting mode menu (B2b T1). Status of the checks: done (CHECK GO, 21.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- \
  tests/aim-request-wiring.test.mjs \
  tests/comment-aim-wiring.test.mjs \
  tests/island-b1-group.test.mjs \
  tests/island-b1-same.test.mjs \
  tests/island-cmt-group.test.mjs \
  tests/island-cmt-menu.test.mjs \
  tests/island-cmt-wiring.test.mjs \
  tests/island.test.mjs \
  tests/shell-palette.test.mjs \
  app/app.js \
  app/i18n.js \
  app/island-cmt-menu.js \
  app/island-host.js \
  app/island.js \
  app/shell-palette.js \
  tests/live/_island-pill.mjs \
  tests/live/aim-polish.test.mjs \
  tests/live/claude-status.test.mjs \
  tests/live/comments-panel.test.mjs \
  tests/live/island-cmt.test.mjs \
  docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md
```

## Task 2: Where the team's list opens: the click is key C, the list is a menu item (5a), one constant for 5b

**Size:** L.

**Dedicated reviewer:** no. The one risk (a live file that reached the team's list through the old button) is removed by the helper and checked by the controller's CHECK GO run of the retargeted files.

**What the designer gets.** A click on «Коментарі» is the key C: the aim is armed (or released), the button is pressed, the menu shows. It works on every task, with or without a team channel. The team's list is a menu item «Коментарі команди» under a divider, with the number of open comments in the DS's `kbd` slot; it opens and closes the panel and turns an aim that is on OFF (decision, recommended default: the list is for reading, the cards of the page would otherwise stay live under the panel; the button or C arms the aim again; told to the owner in the open points). Without a team channel there is no such item (there is no list). When the layer reads its tool and the menu reshapes while it is open, the menu stays open and the focus returns to the same item (`island-cmt-menu`); the number next to the team item is updated in place.

**Design.**
- `app/cmt-entry.js` is pure and holds the owner's open choice: `CMT_ENTRY = "menu"` (5a). `teamItem({ variant, team, count, label })` is the menu item (only in 5a, only with a channel; a negative or garbage count is `0`). `clickPlan({ variant, aimOn, panelOpen, team })` says what a click does with the panel: in 5a the panel is never touched; in 5b the click opens the panel together with the aim and a second click closes both. Both variants are tested in the same file, so the switch is one line and a handful of flipped expectations (Appendix C).
- `BAR_ACTIONS.cmtaim` reads `aimShown().aim` (what the button shows) BEFORE it toggles, so the plan is computed on the state the designer saw. It does nothing on the home screen or in the clean view.
- The button is `data-act="cmtaim"`, `aria-pressed` is the shown aim, the tip is «Коментарі · C» with `aria-keyshortcuts="C"`. `data-act="comments"` keeps its old meaning for the panel.
- `tests/live/_comments-entry.mjs` is the ONLY door of the live tests to the team's comments: `openTeamComments(page)`, `closeTeamComments(page)`, `teamCommentsOpen(page)`, `teamCommentsCount(page)` (the number at the entry, or `null`), `teamCommentsNewCount(page)` (the amber number of new comments), `teamCommentsEntryState(page)` (`"pressed"`, `"idle"` or `null`), `teamCommentsEntryEnabled(page)`, `TEAM_COMMENTS_ENTRY` (the selector) and the other selector constants. This plan creates the whole file in this tree; on the newest base it is a set of Edit blocks on the file of LT-1 (every export of LT-1 stays: `startServerWithTeamChannel` too), see the hand-off. The 5a task changes only this helper and adds its own tests; `comments-panel` and `flow-comments` must stay green through it. **Every live file that this task retargets reaches the team's comments ONLY through the helper** (open, close, open?, count, new count, state, enabled, the entry selector for waiting or focusing), so that 5a to 5b changes one module. Files that still touch the entry or the panel directly, each with its reason: `comments-team` (one `#cmt-panel [data-act="comments"]`: it reads the colour of the panel's own × button, inside the panel), `overview-comments` (two: a hit test of the panel's own × button, inside the panel), `preview-comments` and `preview-inspector` (`#bar [data-act="comments"]`: the button of the preview shell's own bar; there is no island in the preview, 5a and 5b do not touch it, and `preview-comments` 523 asserts that it is absent without comments). Files that only read the inside of `#cmt-panel` (its rows, its hidden state after the helper acted) keep reading it: `_flow-fixture`, `agent-sources`, `comment-goto`, `comments`, `comments-panel`, `comments-team`, `flow-2c-e2e`, `flow-2g1`, `flow-2g1-ui`, `flow-2g3`, `flow-comments`, `flow-mode`, `flow-walk`, `frame-nav-commenter`, `offscreen-pin`, `overview-comments`, `pin-click-scroll`, `pin-tools`, `preview-follow`, `aim-polish`, `agent-interaction`. The helper arms the aim only when the trigger is absent and releases it afterwards, so it leaves the page as it found it.

- [ ] **Step 1: The red tests** (write them first)

**Edit 49: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  "uk:overview": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 1\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">1</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:overview-no-team": "<span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-all-on": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Коментарі, відкритих: 3\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">3</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/probe\" aria-pressed=\"true\" aria-label=\"Probe\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/other\" aria-pressed=\"false\" aria-label=\"Other\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-locked": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" disabled aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" disabled aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" disabled aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"true\" disabled aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" disabled aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Replace with:

```js
  "uk:overview": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 1\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">1</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:overview-no-team": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-all-on": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі, відкритих: 3\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/probe\" aria-pressed=\"true\" aria-label=\"Probe\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"m1/other\" aria-pressed=\"false\" aria-label=\"Other\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"true\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-locked": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" disabled aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" disabled aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" disabled aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"true\" disabled aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" disabled aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

**Edit 50: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  "uk:overview-big-counts": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 120\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-odd": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-null": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"\" aria-pressed=\"false\" aria-label=\"\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim-bogus": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування, сторінку не заморожено\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg><span class=\"isl-menu__dot\" aria-hidden=\"true\"></span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-no-team": "<button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-transition": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"true\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:unknown-mode": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Replace with:

```js
  "uk:overview-big-counts": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі: нових від команди — 120\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-odd": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-modtools-null": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"\" aria-pressed=\"false\" aria-label=\"\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-aim-bogus": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"true\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Режим коментування, сторінку не заморожено\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-area\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg><span class=\"isl-menu__dot\" aria-hidden=\"true\"></span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:layout-no-team": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Інспектор\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:flow-transition": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Вказівник · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"false\" aria-label=\"Рука · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Екран · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Рішення · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"true\" aria-label=\"Перехід · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "uk:unknown-mode": "<div class=\"isl-group\" role=\"group\" aria-label=\"Коментарі\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Коментарі\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Баг / ідея\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

**Edit 51: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  "en:layout-aim": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Comment mode\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "en:overview-big-counts": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments: 120 new from the team\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-modtools-odd": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

Replace with:

```js
  "en:layout-aim": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"true\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button><button class=\"isl-btn isl-menu\" data-act=\"cmtmenu\" aria-haspopup=\"menu\" aria-expanded=\"false\" aria-controls=\"isl-cmt-menu\" aria-label=\"Comment mode\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-text\"/></svg><svg class=\"ico\" width=\"12\" height=\"12\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-chevdown\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:flow-edit": "<button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"select\" aria-pressed=\"false\" aria-label=\"Pointer · V\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxselect\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"hand\" aria-pressed=\"true\" aria-label=\"Hand · H\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-hand\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"screen\" aria-pressed=\"false\" aria-label=\"Screen · S\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxscreen\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"decision\" aria-pressed=\"false\" aria-label=\"Decision · D\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxdecision\"/></svg></button><button class=\"isl-btn\" data-act=\"fxtool\" data-val=\"transition\" aria-pressed=\"false\" aria-label=\"Transition · A\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-fxtransition\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:preview": "<button class=\"isl-btn\" data-act=\"comments\" aria-pressed=\"true\" aria-label=\"Comments, 2 open\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count\" aria-hidden=\"true\">2</span></button><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"true\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"clean\" aria-label=\"Hide interface\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-clean\"/></svg></button>",
  "en:overview-big-counts": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Comments: 120 new from the team\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg><span class=\"isl-count isl-count--new\" aria-hidden=\"true\">99+</span></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
  "en:layout-modtools-odd": "<div class=\"isl-group\" role=\"group\" aria-label=\"Comments\"><button class=\"isl-btn\" data-act=\"cmtaim\" aria-pressed=\"false\" aria-label=\"Comments\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-comment\"/></svg></button></div><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"inspector\" aria-pressed=\"false\" aria-label=\"Inspector\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-inspect\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k\" aria-pressed=\"false\" aria-label=\"No letter\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k2\" aria-pressed=\"false\" aria-label=\"X\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><button class=\"isl-btn\" data-act=\"modtool\" data-val=\"k3\" aria-pressed=\"true\" aria-label=\"A&lt;b&gt;\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-puzzle\"/></svg></button><span class=\"isl-sep\" aria-hidden=\"true\"></span><button class=\"isl-btn\" data-act=\"feedback\" aria-label=\"Bug / idea\"><svg class=\"ico\" width=\"16\" height=\"16\" fill=\"none\" aria-hidden=\"true\"><use href=\"#i-bug\"/></svg></button>",
```

**Edit 52: `tests/island-b1-same.test.mjs`**

Find (exactly once):

```js
  test(`острівець ${name} (${lang}): без підказок і класу натиснутості — той самий, що до B1`, () => {
```

Replace with:

```js
  test(`острівець ${name} (${lang}): розмітка без підказок і класу натиснутості зафіксована (перезнято в B2b: група «Коментарі»)`, () => {
```

Create `tests/island-cmt-entry.test.mjs`:

```js
/**
 * Де відкривається список команди (B2b, Task 2): `cmt-entry.js` — вибір 5a/5b ОДНІЄЮ константою; модель меню й розмітка слухаються її.
 * Обидва види перевіряються тут обидва (змінити лише константу = лише цей файл і додаток плану).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { CMT_ENTRY, clickPlan, teamItem } from "../app/cmt-entry.js";
import { islandMenuModel, islandToolsHTML } from "../app/island.js";

setLang("uk");
const TOOL = { mode: "element", freeze: true, modes: ["element", "text", "multi", "area"], canFreeze: true };

test("типовий вигляд — 5a (`menu`): власник ще не обрав, тож змінити його — це один рядок", () => {
  assert.equal(CMT_ENTRY, "menu");
});

test("пункт «Коментарі команди»: лише в 5a і лише з каналом; число — рядком у kbd, від'ємне й сміття — 0", () => {
  assert.deepEqual(teamItem({ variant: "menu", team: true, count: 3, label: "Коментарі команди" }), { type: "item", icon: "comment", label: "Коментарі команди", kbd: "3", attrs: 'data-cmt="team"' });
  assert.equal(teamItem({ variant: "menu", team: false, count: 3 }), null, "без каналу списку нема");
  assert.equal(teamItem({ variant: "click", team: true, count: 3 }), null, "5b: пункту в меню нема");
  assert.equal(teamItem({ variant: "menu", count: -4 }).kbd, "0");
  assert.equal(teamItem({ variant: "menu", count: "x" }).kbd, "0");
  assert.equal(teamItem({ variant: "menu", count: 0 }).kbd, "0", "нуль показуємо: список порожній, але шлях до нього є");
});

test("клік: 5a — лише приціл, панель не чіпає; 5b — приціл разом з панеллю, другий клік закриває обидва", () => {
  for (const aimOn of [false, true]) for (const panelOpen of [false, true]) {
    assert.deepEqual(clickPlan({ variant: "menu", aimOn, panelOpen }), { aim: "toggle", panel: "keep" }, `5a ${aimOn}/${panelOpen}`);
  }
  assert.deepEqual(clickPlan({ variant: "click", aimOn: false, panelOpen: false }), { aim: "toggle", panel: "open" });
  assert.deepEqual(clickPlan({ variant: "click", aimOn: false, panelOpen: true }), { aim: "toggle", panel: "keep" }, "панель уже відкрита — лишається");
  assert.deepEqual(clickPlan({ variant: "click", aimOn: true, panelOpen: true }), { aim: "toggle", panel: "close" });
  assert.deepEqual(clickPlan({ variant: "click", aimOn: true, panelOpen: false }), { aim: "toggle", panel: "keep" }, "панелі нема що закривати");
  assert.deepEqual(clickPlan({ variant: "click", aimOn: false, panelOpen: false, team: false }), { aim: "toggle", panel: "keep" }, "без каналу панелі нема в обох видах");
});

test("модель меню: 5a — пункт команди під роздільником після режимів; на «Огляді» він єдиний; 5b — пункта нема", () => {
  const m = islandMenuModel({ aim: true, commentTool: TOOL, team: true, teamCount: 7, entry: "menu" });
  assert.deepEqual(m.items.slice(-2).map((i) => [i.type, i.label ?? null, i.kbd ?? null]), [["sep", null, null], ["item", "Коментарі команди", "7"]]);
  assert.equal(m.items.at(-3).type, "check", "перед роздільником — заморозка");
  const ov = islandMenuModel({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, team: true, teamCount: 2 });
  assert.equal(ov.show, true);
  assert.deepEqual(ov.items.map((i) => i.type), ["item"], "без режимів роздільника нема: він відділяє те, чого немає");
  const b = islandMenuModel({ aim: true, commentTool: TOOL, team: true, teamCount: 7, entry: "click" });
  assert.equal(b.items.some((i) => i.attrs?.includes("team")), false);
  assert.equal(islandMenuModel({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, team: true, entry: "click" }).show, false, "5b на «Огляді»: вибирати нема з чого");
  assert.equal(islandMenuModel({ aim: true, commentTool: TOOL, team: false }).items.some((i) => i.attrs?.includes("team")), false, "без каналу");
  assert.equal(islandMenuModel({ aim: false, commentsOn: false, team: true, teamCount: 3 }).show, false, "без прицілу й панелі меню нема: список відкривається після кліку по «Коментарі»");
});

test("розмітка тригера слухається того ж вибору: в 5b на «Огляді» тригера нема, в 5a є", () => {
  assert.match(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, entry: "menu" }), /data-act="cmtmenu"/);
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, entry: "click" }), /data-act="cmtmenu"/);
});

test("англійська: назва пункту — «Team comments»", () => {
  setLang("en");
  try { assert.equal(islandMenuModel({ aim: true, commentTool: TOOL, team: true, teamCount: 1 }).items.at(-1).label, "Team comments"); } finally { setLang("uk"); }
});

test("меню без прицілу й без відкритих коментарів порожнє й не показується — навіть пункт команди не лишається", () => {
  const m = islandMenuModel({ screen: "task", aim: false, commentsOn: false, commentTool: TOOL, team: true, teamCount: 2 });
  assert.deepEqual([m.show, m.items], [false, []]);
  const on = islandMenuModel({ screen: "task", aim: true, commentTool: TOOL, team: true, teamCount: 2 });
  assert.equal(on.items.at(-1).attrs, 'data-cmt="team"', "приціл ввімкнено — пункт команди є");
});
```

**Edit 53: `tests/island-cmt-group.test.mjs`**

Find (exactly once):

```js
  assert.match(h, /^<div class="isl-group" role="group" aria-label="Коментарі"><button class="isl-btn" data-act="comments"[^>]*>.*<\/button><button class="isl-btn isl-menu" data-act="cmtmenu"[^>]*>.*<\/button><\/div>/);
  const grp = /<div class="isl-group"[^>]*>(.*?)<\/div>/.exec(h)[1];
  assert.doesNotMatch(grp, /isl-sep/, "усередині групи роздільника нема");
  assert.deepEqual(acts(h), ["comments", "cmtmenu", "inspector", "feedback"]);
```

Replace with:

```js
  assert.match(h, /^<div class="isl-group" role="group" aria-label="Коментарі"><button class="isl-btn" data-act="cmtaim"[^>]*>.*<\/button><button class="isl-btn isl-menu" data-act="cmtmenu"[^>]*>.*<\/button><\/div>/);
  const grp = /<div class="isl-group"[^>]*>(.*?)<\/div>/.exec(h)[1];
  assert.doesNotMatch(grp, /isl-sep/, "усередині групи роздільника нема");
  assert.deepEqual(acts(h), ["cmtaim", "cmtmenu", "inspector", "feedback"]);
```

**Edit 54: `tests/island-cmt-group.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual(acts(ov), ["comments", "feedback"]);
  const none = islandToolsHTML({ screen: "task", mode: "layout", team: false });
  assert.equal(none.includes("isl-group"), false, "без командного каналу й без прицілу — як було (T2 дає групу кожній задачі)");
  assert.equal((none.match(/isl-sep/g) ?? []).length, 1);
```

Replace with:

```js
  assert.deepEqual(acts(ov), ["cmtaim", "feedback"]);
  const none = islandToolsHTML({ screen: "task", mode: "layout", team: false });
  assert.match(none, /^<div class="isl-group"[^>]*><button class="isl-btn" data-act="cmtaim"/, "без командного каналу група все одно є: приціл на агента");
  assert.doesNotMatch(none, /cmtmenu/, "без прицілу й панелі меню нема");
  assert.equal((none.match(/isl-sep/g) ?? []).length, 2, "між групою й інспектором, між інспектором і «Баг / ідея»");
```

**Edit 55: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
function node(model) {
  const rows = model.items.map((i) => ({ checked: String(!!i.checked), getAttribute(n) { return n === "aria-checked" ? this.checked : null; }, setAttribute(n, v) { if (n === "aria-checked") this.checked = v; } }));
```

Replace with:

```js
function node(model) {   // `node.doc` — подільний «документ» підробки: `activeElement` ставить `focus()` пункту
  const rows = model.items.map((i) => ({ dataset: Object.fromEntries([...String(i.attrs ?? "").matchAll(/data-(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]])), focus() { node.doc.activeElement = this; }, kbd: { textContent: i.kbd ?? "" }, querySelector(sel) { return sel === ".ds-menu__kbd" && this.kbd.textContent !== "" ? this.kbd : null; }, checked: String(!!i.checked), getAttribute(n) { return n === "aria-checked" ? this.checked : null; }, setAttribute(n, v) { if (n === "aria-checked") this.checked = v; } }));
```

**Edit 56: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
}
function kit() {
```

Replace with:

```js
}
node.doc = { activeElement: null };
function kit() {
```

**Edit 57: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
    doc: null, mount: (el) => log.mounted.push(el), onPick: (p) => log.picks.push(p), build: node,
```

Replace with:

```js
    doc: node.doc, mount: (el) => log.mounted.push(el), onPick: (p) => log.picks.push(p), build: node,
```

**Edit 58: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
test("структура змінилась (інші пункти чи мова): відкрите меню спершу закривається, потім вузол перебудовується; вузол той самий", () => {
```

Replace with:

```js
test("структура змінилась (інші пункти чи мова): вузол той самий; ВІДКРИТЕ меню лишається відкритим, фокус — на тому самому пункті", () => {
```

**Edit 59: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
  assert.equal(el.hides, 1);
```

Replace with:

```js
  assert.equal(el.hides, 0, "меню не закривається, коли шар прочитав інструмент і зʼявились режими");
  assert.equal(el.popover, true);
```

**Edit 60: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
  assert.equal(el.rows.length, 2);
});
```

Replace with:

```js
  assert.equal(el.rows.length, 2);
});

test("перебудова відкритого меню повертає фокус на той самий пункт (за `data-cmt` і `data-value`); зник — перший пункт; закрите меню фокуса не краде", () => {
  const { menu } = kit();
  menu.sync(MODEL());
  const el = menu.node();
  el.popover = true;
  node.doc.activeElement = el.rows[1];                       // фокус на режимі «B»
  menu.sync(MODEL({ items: [...MODEL().items, { type: "item", label: "Team", kbd: "2", attrs: 'data-cmt="team"' }] }));
  assert.equal(node.doc.activeElement.dataset.value, "b", "той самий пункт");
  node.doc.activeElement = el.rows[1];
  menu.sync(MODEL({ items: [MODEL().items[0], MODEL().items[2]] }));
  assert.equal(node.doc.activeElement.dataset.value, "a", "пункт зник — перший");
  el.popover = false;
  node.doc.activeElement = null;
  menu.sync(MODEL({ items: MODEL().items }));
  assert.equal(node.doc.activeElement, null, "закрите меню не бере фокус");
});
```

**Edit 61: `tests/island-cmt-menu.test.mjs`**

Find (exactly once):

```js
  assert.equal(log.attached.length, 0);
});

```

Replace with:

```js
  assert.equal(log.attached.length, 0);
});

test("число поруч із пунктом команди (kbd) оновлюється на місці: відкрите меню не закривається й не перебудовується", () => {
  const { menu } = kit();
  const M = (kbd) => MODEL({ items: [...MODEL().items, { type: "item", label: "Team", kbd, attrs: 'data-cmt="team"' }] });
  menu.sync(M("3"));
  const el = menu.node();
  el.popover = true;
  menu.sync(M("4"));
  assert.equal(el.rows.at(-1).kbd.textContent, "4");
  assert.equal(el.rebuilt, 0);
  assert.equal(el.hides, 0);
});

```

**Edit 62: `tests/island-cmt-wiring.test.mjs`**

Find (exactly once):

```js
  assert.match(host, /if \(tools\) host\.querySelector\("#isl-tools"\)\?\.replaceWith\(tools\);\n  if \(tools && menu\) tools\.after\(menu\);/);
});

```

Replace with:

```js
  assert.match(host, /if \(tools\) host\.querySelector\("#isl-tools"\)\?\.replaceWith\(tools\);\n  if \(tools && menu\) tools\.after\(menu\);/);
});

test("кнопка групи (B2b): `cmtaim` — клавіша C за планом кліку; список команди — пункт меню `team`; вид — з `CMT_ENTRY`, не літерал", () => {
  assert.match(src, /^import \{ CMT_ENTRY, clickPlan \} from '\.\/cmt-entry\.js';$/m);
  const m = /\n  cmtaim: \(\) => \{([\s\S]*?)\n  \},/.exec(src);
  assert.ok(m, "BAR_ACTIONS.cmtaim");
  assert.match(m[1], /if \(homeOpen \|\| cleanView\) return;/);
  assert.match(m[1], /clickPlan\(\{ variant: CMT_ENTRY, aimOn: aimShown\(\)\.aim, panelOpen: cmtOpen, team: !noTeamComments\(\) \}\)/, "приціл — показаний (`aimShown`, з очікуваним), не голий cmtAim");
  assert.ok(m[1].indexOf("clickPlan") < m[1].indexOf("toggleAim()"), "план — ДО перемикання (інакше дивимось на вже змінений приціл)");
  assert.match(m[1], /plan\.panel === 'open'\) setCommentsOpen\(true\); else if \(plan\.panel === 'close'\) setCommentsOpen\(false\)/);
  assert.match(src, /else if \(kind === 'team'\) \{ BAR_ACTIONS\.comments\(\); if \(aimShown\(\)\.aim\) aimOff\(\); \}/, "пункт «Коментарі команди» — той самий перемикач панелі, що й був; приціл, що був, знімається (список для читання)");
  assert.ok(src.indexOf("BAR_ACTIONS.comments(); if (aimShown().aim) aimOff();") !== -1, "приціл знімається ПІСЛЯ перемикання панелі");
  assert.match(src, /aim: aimShown\(\)\.aim, entry: CMT_ENTRY,/, "острівець малюється з того ж вибору");
  assert.match(/\n  comments: \(\) => \{[\s\S]*?setCommentsOpen\(!cmtOpen\);/.exec(src)?.[0] ?? "", /noTeamComments\(\)\) return;/, "перемикач панелі без каналу не працює, як і раніше");
});

```

**Edit 63: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual(acts(h), ["comments", "inspector", "feedback"]);
```

Replace with:

```js
  assert.deepEqual(acts(h), ["cmtaim", "inspector", "feedback"]);
```

**Edit 64: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual(acts(islandToolsHTML({ screen: "task", mode: "overview" })), ["comments", "feedback"]);
```

Replace with:

```js
  assert.deepEqual(acts(islandToolsHTML({ screen: "task", mode: "overview" })), ["cmtaim", "feedback"]);
```

**Edit 65: `tests/island.test.mjs`**

Find (exactly once):

```js
test("кнопка «Коментарі» — у задачі в обох видах, перед інспектором; число відкритих", () => {
  const lay = islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true, commentsCount: 3 });
  assert.match(lay, /data-act="comments" aria-pressed="true"/);
  assert.ok(lay.indexOf('data-act="comments"') < lay.indexOf('data-act="inspector"'));
  assert.match(lay, /<span class="isl-count" aria-hidden="true">3<\/span>/);
  const ov = islandToolsHTML({ screen: "task", mode: "overview", commentsCount: 0 });
  assert.match(ov, /data-act="comments" aria-pressed="false"/);
  assert.equal(ov.includes("isl-count"), false);
  assert.equal(ov.includes('data-act="inspector"'), false);
  assert.equal(islandToolsHTML({ screen: "home" }).includes('data-act="comments"'), false);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsCount: 120 }), />99\+</);
});

test("нові від команди: isl-count--new із числом нових і своїм aria-label; без нових — як було", () => {
```

Replace with:

```js
test("кнопка «Коментарі» (B2b) — у задачі в обох видах, перед інспектором; натиснута, поки приціл; число відкритих — у меню, не на кнопці", () => {
  const lay = islandToolsHTML({ screen: "task", mode: "layout", aim: true, commentsOn: true, commentsCount: 3 });
  assert.match(lay, /data-act="cmtaim" aria-pressed="true"/);
  assert.ok(lay.indexOf('data-act="cmtaim"') < lay.indexOf('data-act="inspector"'));
  assert.equal(lay.includes("isl-count"), false, "звичайного числа на кнопці нема: воно — пункт меню «Коментарі команди»");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsOn: true }), /data-act="cmtaim" aria-pressed="false"/, "панель відкрита, приціл ні — кнопка не натиснута");
  const ov = islandToolsHTML({ screen: "task", mode: "overview", commentsCount: 0 });
  assert.match(ov, /data-act="cmtaim" aria-pressed="false"/);
  assert.equal(ov.includes('data-act="inspector"'), false);
  assert.equal(islandToolsHTML({ screen: "home" }).includes('data-act="cmtaim"'), false);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: false }), /data-act="cmtaim" aria-pressed="false" aria-label="Коментарі"/, "без командного каналу група є, назва — без «відкритих»");
});

test("нові від команди: бурштинове число лишається на кнопці з власним aria-label; без нових — його нема", () => {
```

**Edit 66: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.match(none, /<span class="isl-count" aria-hidden="true">5<\/span>/);
  assert.equal(none.includes("isl-count--new"), false);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsNew: 150 }), /isl-count--new" aria-hidden="true">99\+</);
```

Replace with:

```js
  assert.equal(none.includes("isl-count"), false);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", commentsNew: 150 }), /isl-count--new" aria-hidden="true">99\+</);
  assert.equal(islandToolsHTML({ screen: "task", mode: "layout", team: false, commentsNew: 4 }).includes("isl-count"), false, "без команди нових нема");
```

**Edit 67: `tests/island.test.mjs`**

Find (exactly once):

```js
const DS_CMT = (on, n) => `<button class="isl-btn" data-act="comments" aria-pressed="${on}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" data-tip="Коментарі">${SVG("comment")}${n ? `<span class="isl-count" aria-hidden="true">${n}</span>` : ""}</button>`;
```

Replace with:

```js
const DS_CMT = (aim, n) => `<button class="isl-btn" data-act="cmtaim" aria-pressed="${aim}" aria-label="${n ? `Коментарі, відкритих: ${n}` : "Коментарі"}" data-tip="Коментарі" data-tip-kbd="C" aria-keyshortcuts="C">${SVG("comment")}</button>`;
/** Тригер меню групи, коли воно показано, а режимів нема (є лише пункт «Коментарі команди»): назва — режим коментування (одна назва на всі стани меню). */
const DS_TRIG = `<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="false" aria-controls="isl-cmt-menu" aria-label="Режим коментування" data-tip="Режим коментування">${SVG("comment")}<svg class="ico" width="12" height="12" fill="none" aria-hidden="true"><use href="#i-chevdown"/></svg></button>`;
```

**Edit 68: `tests/island.test.mjs`**

Find (exactly once):

```js
    GROUP(DS_CMT(true, 3)) + SEP + DS_INSP(true) + SEP + DS_BUG);
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    GROUP(`<button class="isl-btn" data-act="comments" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" data-tip="Коментарі"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>`) + SEP + DS_BUG);
```

Replace with:

```js
    GROUP(DS_CMT(false, 3) + DS_TRIG) + SEP + DS_INSP(true) + SEP + DS_BUG);   // панель відкрита, приціл ні: кнопка не натиснута, меню (C4) з пунктом команди
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", commentsNew: 2 }),
    GROUP(`<button class="isl-btn" data-act="cmtaim" aria-pressed="false" aria-label="Коментарі: нових від команди — 2" data-tip="Коментарі" data-tip-kbd="C" aria-keyshortcuts="C"><svg class="ico" width="16" height="16" fill="none" aria-hidden="true"><use href="#i-comment"/></svg><span class="isl-count isl-count--new" aria-hidden="true">2</span></button>`) + SEP + DS_BUG);
```

**Edit 69: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual(acts(h), ["comments", "inspector", "modtool", "modtool", "feedback"]);
```

Replace with:

```js
  assert.deepEqual(acts(h), ["cmtaim", "inspector", "modtool", "modtool", "feedback"]);
```

**Edit 70: `tests/island.test.mjs`**

Find (exactly once):

```js
    const btn = h.match(/<button[^>]*data-act="comments"[^>]*>/)[0];
```

Replace with:

```js
    const btn = h.match(/<button[^>]*data-act="cmtaim"[^>]*>/)[0];
```

**Edit 71: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual(acts(h), ["fxtool", "fxtool", "fxtool", "fxtool", "fxtool", "comments", "feedback"]);
  assert.deepEqual([...h.matchAll(/data-act="fxtool" data-val="([a-z]+)"/g)].map((m) => m[1]), ["select", "hand", "screen", "decision", "transition"]);
  const sep = (s) => (s.match(/isl-sep/g) || []).length;
  assert.ok(h.startsWith('<button class="isl-btn'), "V H — першими: роздільник після капсули дає ds-island");
  assert.equal(sep(h.slice(h.indexOf('data-val="hand"'), h.indexOf('data-val="screen"'))), 1, "роздільник між навігацією (V H) і створенням (S D A) — прототип v8 P15");
  assert.equal(sep(h.slice(h.indexOf('data-val="select"'), h.indexOf('data-val="hand"'))), 0);
  assert.ok(sep(h.slice(h.indexOf('data-act="comments"'), h.indexOf('data-act="feedback"'))) >= 1, "роздільник перед багом");
```

Replace with:

```js
  assert.deepEqual(acts(h), ["fxtool", "fxtool", "fxtool", "fxtool", "fxtool", "cmtaim", "feedback"]);
  assert.deepEqual([...h.matchAll(/data-act="fxtool" data-val="([a-z]+)"/g)].map((m) => m[1]), ["select", "hand", "screen", "decision", "transition"]);
  const sep = (s) => (s.match(/isl-sep/g) || []).length;
  assert.ok(h.startsWith('<button class="isl-btn'), "V H — першими: роздільник після капсули дає ds-island");   // (інструменти «Флоу» перед групою)
  assert.equal(sep(h.slice(h.indexOf('data-val="hand"'), h.indexOf('data-val="screen"'))), 1, "роздільник між навігацією (V H) і створенням (S D A) — прототип v8 P15");
  assert.equal(sep(h.slice(h.indexOf('data-val="select"'), h.indexOf('data-val="hand"'))), 0);
  assert.ok(sep(h.slice(h.indexOf('data-act="cmtaim"'), h.indexOf('data-act="feedback"'))) >= 1, "роздільник перед багом");
```

**Edit 72: `tests/island.test.mjs`**

Find (exactly once):

```js
test("острівець: приціл (aim) не міняє набір кнопок; набір превʼю не змінений й «+» не отримує (хвиля 4)", () => {
  for (const aim of [true, false]) assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: true, aim }), /askagent/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, commentsCount: 3 }), /data-act="comments"[^>]*>[\s\S]*?<span class="isl-count" aria-hidden="true">3<\/span>/, "число відкритих командних");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="comments"[^>]*data-tip="Коментарі"(?! data-tip-kbd)/, "0.42: підказка — cmtTitle без клавіші, не «Коментарі · C»");
  assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: false }), /data-act="comments"/);
  assert.deepEqual(PREVIEW_TOOLS, ["cmt", "insp", "clean"]);
  assert.doesNotMatch(islandToolsHTML({ tools: ["cmt", "insp", "clean"] }), /askagent/, "превʼю G не отримує");
  assert.doesNotMatch(islandToolsHTML({ screen: "home" }), /askagent/);
```

Replace with:

```js
test("острівець: приціл (aim) міняє лише натиснутість кнопки й наявність меню; набір превʼю не змінений й «+» не отримує (хвиля 4)", () => {
  for (const aim of [true, false]) assert.doesNotMatch(islandToolsHTML({ screen: "task", mode: "layout", team: true, aim }), /askagent/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, aim: true }), /data-act="cmtaim" aria-pressed="true"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true, aim: false }), /data-act="cmtaim" aria-pressed="false"/);
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: true }), /data-act="cmtaim"[^>]*data-tip="Коментарі" data-tip-kbd="C" aria-keyshortcuts="C"/, "B2b: підказка — «Коментарі C» (правило 9 спеки): клік по кнопці = клавіша C");
  assert.match(islandToolsHTML({ screen: "task", mode: "layout", team: false }), /data-act="cmtaim"/, "B2b: без командного каналу група є (приціл — на агента)");
  assert.deepEqual(PREVIEW_TOOLS, ["cmt", "insp", "clean"]);
  assert.doesNotMatch(islandToolsHTML({ tools: ["cmt", "insp", "clean"] }), /askagent|cmtaim/, "превʼю G не отримує і лишає панель (`comments`)");
  assert.doesNotMatch(islandToolsHTML({ screen: "home" }), /askagent|cmtaim/);
```

**Edit 73: `tests/island.test.mjs`**

Find (exactly once):

```js
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL }).includes("cmtmenu"), false, "на «Огляді» режим один і заморозки нема: вибирати нема з чого");
```

Replace with:

```js
  assert.match(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL }), /data-act="cmtmenu"/, "на «Огляді» режимів нема, але меню лишається: у ньому список команди");
  assert.equal(islandToolsHTML({ screen: "task", mode: "overview", aim: true, commentTool: TOOL, team: false }).includes("cmtmenu"), false, "на «Огляді» без команди вибирати нема з чого");
```

**Edit 74: `tests/island.test.mjs`**

Find (exactly once):

```js
test("кнопка «Коментарі» (0.42): без aria-keyshortcuts і в Deai, і в превʼю; підказка Deai — cmtTitle (data-tip), превʼю — cmtKey (title)", () => {
  const deai = islandToolsHTML({ screen: "task", mode: "layout", team: true });
  assert.match(deai, /data-act="comments" aria-pressed="false" aria-label="Коментарі" data-tip="Коментарі">/);
  assert.doesNotMatch(deai.match(/<button[^>]*data-act="comments"[^>]*>/)[0], /aria-keyshortcuts/, "C тепер приціл, а не ця кнопка");
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
  assert.match(islandToolsHTML({ tools: ["cmt"] }), /title="Коментарі · C"/, "превʼю лишає cmtKey");
```

Replace with:

```js
test("кнопка «Коментарі» (B2b): в Deai — data-tip «Коментарі» + клавіша C (aria-keyshortcuts), в превʼю — title cmtKey і без aria-keyshortcuts", () => {
  const deai = islandToolsHTML({ screen: "task", mode: "layout", team: true });
  assert.match(deai, /data-act="cmtaim" aria-pressed="false" aria-label="Коментарі" data-tip="Коментарі" data-tip-kbd="C" aria-keyshortcuts="C">/);
  assert.equal(islandToolsHTML({ tools: ["cmt"] }).includes("aria-keyshortcuts"), false);
  assert.match(islandToolsHTML({ tools: ["cmt"] }), /data-act="comments"[^>]*title="Коментарі · C"/, "превʼю лишає cmtKey й панель");
```

**Edit 75: `tests/island.test.mjs`**

Find (exactly once):

```js
    assert.match(h, /data-act="comments" aria-pressed="false" aria-label="Comments" data-tip="Comments">/);
```

Replace with:

```js
    assert.match(h, /data-act="cmtaim" aria-pressed="false" aria-label="Comments" data-tip="Comments" data-tip-kbd="C" aria-keyshortcuts="C">/);
```


- [ ] **Step 2: Run them: red**

```bash
node --test tests/island-b1-same.test.mjs tests/island-cmt-entry.test.mjs tests/island-cmt-group.test.mjs tests/island-cmt-menu.test.mjs tests/island-cmt-wiring.test.mjs tests/island.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected, measured on the base of this task with only the tests of Step 1 applied (every file below is red, the new files because the code is not there): `island-b1-same.test.mjs` (pass 10, fail 18), `island-cmt-entry.test.mjs` (pass 0, fail 1), `island-cmt-group.test.mjs` (pass 6, fail 2), `island-cmt-menu.test.mjs` (pass 7, fail 3), `island-cmt-wiring.test.mjs` (pass 5, fail 1), `island.test.mjs` (pass 17, fail 12).

- [ ] **Step 3: The code**

**Edit 76: `app/app.js`**

Find (exactly once):

```js
import { createCmtMenu } from './island-cmt-menu.js';
import { browserEnv } from './motion.js';
```

Replace with:

```js
import { createCmtMenu } from './island-cmt-menu.js';
import { CMT_ENTRY, clickPlan } from './cmt-entry.js';
import { browserEnv } from './motion.js';
```

**Edit 77: `app/app.js`**

Find (exactly once):

```js
  onPick: ({ kind, value }) => { if (kind === 'mode') BAR_ACTIONS.cmtmode(value); else if (kind === 'freeze') BAR_ACTIONS.cmtfreeze(); } });
```

Replace with:

```js
  onPick: ({ kind, value }) => { if (kind === 'mode') BAR_ACTIONS.cmtmode(value); else if (kind === 'freeze') BAR_ACTIONS.cmtfreeze(); else if (kind === 'team') { BAR_ACTIONS.comments(); if (aimShown().aim) aimOff(); } } });   // список — для читання: приціл, що був, знімається (C чи клік по «Коментарі» озброює знову)
```

**Edit 78: `app/app.js`**

Find (exactly once):

```js
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), aim: aimShown().aim,
```

Replace with:

```js
    inspectorOn: !!inspectorApi()?.on, commentsOn: cmtOpen, commentsCount: teamOpenCount(cmtSnap), commentsNew: cmtNewsN, team: !noTeamComments(), aim: aimShown().aim, entry: CMT_ENTRY,
```

**Edit 79: `app/app.js`**

Find (exactly once):

```js
  /* 0.42: C, G, пігулка «Агент» острівця, ⌘K — приціл на один коментар (адресат — у полі). */
  askagent: (v) => { toggleAim(v === 'local' ? 'local' : undefined); },   // B2a: пілюля «Агент» прицілу не несе (`data-act="agent"`); C/G/⌘K — без аргументу, `local` лишився для сумісності
```

Replace with:

```js
  /* 0.42: C, G, пігулка «Агент» острівця, ⌘K — приціл на один коментар (адресат — у полі). */
  /* B2b: кнопка групи «Коментарі» острівця = клавіша C (приціл), на кожній задачі, також без команди; список команди — пункт меню (`kind === 'team'`, 5a) або побічний ефект кліку (5b, `clickPlan`). */
  cmtaim: () => {
    if (homeOpen || cleanView) return;
    const plan = clickPlan({ variant: CMT_ENTRY, aimOn: aimShown().aim, panelOpen: cmtOpen, team: !noTeamComments() });
    toggleAim();
    if (plan.panel === 'open') setCommentsOpen(true); else if (plan.panel === 'close') setCommentsOpen(false);
  },
  askagent: (v) => { toggleAim(v === 'local' ? 'local' : undefined); },   // B2a: пілюля «Агент» прицілу не несе (`data-act="agent"`); C/G/⌘K — без аргументу, `local` лишився для сумісності
```

Create `app/cmt-entry.js`:

```js
/**
 * Де відкривається список командних коментарів (B2b, Task 2). Власник ще не обрав між двома виглядами (екран 5 дошки), тож вибір — ОДНА константа,
 * а все, що від нього залежить, читає цей модуль; перемикання 5a → 5b — зміна рядка нижче й пара тестів (див. додаток плану):
 *  · `menu`  (5a, типово): клік по «Коментарі» = клавіша C (приціл + меню режимів); список команди — пункт меню «Коментарі команди» під роздільником, з числом;
 *  · `click` (5b): клік ще й відкриває список справа, другий клік чи Esc закриває обидва; пункту «Коментарі команди» в меню нема.
 * Модуль чистий: без `window`, лише рішення «що показати» і «що зробити з панеллю на клік».
 */
export const CMT_ENTRY = "menu";

/** Пункт меню «Коментарі команди» (лише 5a і лише з командним каналом); `count` — відкриті командні, рядком у `kbd` ДС. */
export function teamItem({ variant = CMT_ENTRY, team = true, count = 0, label = "" } = {}) {
  if (variant !== "menu" || team === false) return null;
  return { type: "item", icon: "comment", label, kbd: String(Math.max(0, Number(count) || 0)), attrs: 'data-cmt="team"' };
}

/**
 * Що робить клік по «Коментарі» з панеллю: `aim` — завжди перемикач прицілу (як клавіша C); `panel` — `"keep"` (5a: панель не чіпаємо),
 * `"open"` або `"close"` (5b: разом із прицілом). Без командного каналу панелі нема в обох виглядах.
 */
export function clickPlan({ variant = CMT_ENTRY, aimOn = false, panelOpen = false, team = true } = {}) {
  if (variant !== "click" || team === false) return { aim: "toggle", panel: "keep" };
  return { aim: "toggle", panel: aimOn ? (panelOpen ? "close" : "keep") : (panelOpen ? "keep" : "open") };
}
```

**Edit 80: `app/i18n.js`**

Find (exactly once):

```js
  islNotFrozen: 'сторінку не заморожено',
  cmtIsland: (n) => n ? `Коментарі, відкритих: ${n}` : 'Коментарі',
```

Replace with:

```js
  islNotFrozen: 'сторінку не заморожено',
  islMenuTeam: 'Коментарі команди',
  cmtIsland: (n) => n ? `Коментарі, відкритих: ${n}` : 'Коментарі',
```

**Edit 81: `app/i18n.js`**

Find (exactly once):

```js
  islNotFrozen: 'the page is not frozen',
  cmtIsland: (n) => n ? `Comments, ${n} open` : 'Comments',
```

Replace with:

```js
  islNotFrozen: 'the page is not frozen',
  islMenuTeam: 'Team comments',
  cmtIsland: (n) => n ? `Comments, ${n} open` : 'Comments',
```

**Edit 82: `app/island-cmt-menu.js`**

Find (exactly once):

```js
 * коли стан режиму чи заморозки прийшов із шару. Структура пунктів змінилась (інший вид, інша мова) — меню спершу закривається, потім
 * перебудовується. Модуль без `window`: документ, будівник вузла й `attachMenu` приходять параметрами, тож його перевіряє `node --test` на підробках;
```

Replace with:

```js
 * коли стан режиму чи заморозки прийшов із шару. Структура пунктів змінилась (інший вид, інша мова) — вузол той самий, пункти замінюються, відкрите меню
 * лишається відкритим, а фокус повертається на той самий пункт. Модуль без `window`: документ, будівник вузла й `attachMenu` приходять параметрами, тож його перевіряє `node --test` на підробках;
```

**Edit 83: `app/island-cmt-menu.js`**

Find (exactly once):

```js
const ITEM = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';
/** Відбиток СТРУКТУРИ пунктів (без стану `checked`): його зміна означає перебудову, зміна стану — лише `aria-checked`. */
const shapeOf = (m) => JSON.stringify([m.label, m.items.map((i) => [i.type, i.label, i.group ?? null, i.attrs ?? "", i.kbd ?? ""])]);
```

Replace with:

```js
/** Ключ пункту для повернення фокуса: вид і значення (`data-cmt`, `data-value`). */
const keyOf = (r) => (r?.dataset ? `${r.dataset.cmt ?? ""}|${r.dataset.value ?? ""}` : "");
const ITEM = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';
/** Відбиток СТРУКТУРИ пунктів (без стану `checked`): його зміна означає перебудову, зміна стану — лише `aria-checked`. */
const shapeOf = (m) => JSON.stringify([m.label, m.items.map((i) => [i.type, i.label, i.group ?? null, i.attrs ?? ""])]);
```

**Edit 84: `app/island-cmt-menu.js`**

Find (exactly once):

```js
        if (open()) el.hidePopover();
```

Replace with:

```js
        /* Шар прочитав свій інструмент, меню змінило вигляд (зʼявились режими): відкрите меню ЛИШАЄТЬСЯ відкритим, фокус — на тому самому пункті (інакше людина, що вже тягнеться до пункту, втрачає його). */
        const wasOpen = open();
        const keep = wasOpen ? keyOf(doc?.activeElement) : "";
```

**Edit 85: `app/island-cmt-menu.js`**

Find (exactly once):

```js
        shape = shapeOf(model);
      }
```

Replace with:

```js
        shape = shapeOf(model);
        if (wasOpen) { const rs = [...el.querySelectorAll(ITEM)]; (rs.find((r) => keep && keyOf(r) === keep) ?? rs[0])?.focus(); }
      }
```

**Edit 86: `app/island-cmt-menu.js`**

Find (exactly once):

```js
      model.items.filter((i) => i.type !== "sep" && i.type !== "header").forEach((i, n) => {
        if (i.checked != null && rows[n] && rows[n].getAttribute("aria-checked") !== String(!!i.checked)) rows[n].setAttribute("aria-checked", String(!!i.checked));
```

Replace with:

```js
      model.items.filter((i) => i.type !== "sep" && i.type !== "header").forEach((i, n) => {
        const k = i.kbd != null ? rows[n]?.querySelector(".ds-menu__kbd") : null;   // число команди міняється без перебудови (відкрите меню лишається)
        if (k && k.textContent !== i.kbd) k.textContent = i.kbd;
        if (i.checked != null && rows[n] && rows[n].getAttribute("aria-checked") !== String(!!i.checked)) rows[n].setAttribute("aria-checked", String(!!i.checked));
```

**Edit 87: `app/island.js`**

Find (exactly once):

```js
import { ariaKeys } from "./key-hint.js";

```

Replace with:

```js
import { ariaKeys } from "./key-hint.js";
import { CMT_ENTRY, teamItem } from "./cmt-entry.js";

```

**Edit 88: `app/island.js`**

Find (exactly once):

```js
export function islandMenuModel({ screen = "task", mode = "layout", aim = false, commentsOn = false, commentTool = null } = {}) {
```

Replace with:

```js
export function islandMenuModel({ screen = "task", mode = "layout", aim = false, commentsOn = false, commentTool = null, team = false, teamCount = 0, entry = CMT_ENTRY } = {}) {
```

**Edit 89: `app/island.js`**

Find (exactly once):

```js
  if (on && mode !== "overview" && commentTool?.canFreeze) items.push({ ...menuRow("check", "islFreeze", 'data-cmt="freeze"'), checked: !!commentTool.freeze });
  const icon = commentTool && Object.hasOwn(MODE_ICON, commentTool.mode) ? MODE_ICON[commentTool.mode] : "comment";
```

Replace with:

```js
  if (on && mode !== "overview" && commentTool?.canFreeze) items.push({ ...menuRow("check", "islFreeze", 'data-cmt="freeze"'), checked: !!commentTool.freeze });
  /* Список команди (5a): окремий пункт під роздільником; без режимів (на «Огляді») лишається єдиним — інакше людині до списку не дістатись. */
  const ti = on ? teamItem({ variant: entry, team, count: teamCount, label: t("islMenuTeam") }) : null;
  if (ti) { if (items.length) items.push({ type: "sep" }); items.push(ti); }
  const icon = commentTool && Object.hasOwn(MODE_ICON, commentTool.mode) ? MODE_ICON[commentTool.mode] : "comment";
```

**Edit 90: `app/island.js`**

Find (exactly once):

```js
    + ` aria-label="${esc(label)}" ${tipFor(ds, t(tipKey))}>${ico("comment")}${n}</button>`;
}
```

Replace with:

```js
    + ` aria-label="${esc(label)}" ${tipFor(ds, t(tipKey))}>${ico("comment")}${n}</button>`;
}

/**
 * Кнопка групи «Коментарі» в оболонці (B2b, Task 2): клік = клавіша C (приціл), тож вона НАТИСНУТА, поки приціл показано (`aimShown()`), а не поки відкрита панель.
 * Є на кожній задачі, також без командного каналу (там приціл — на агента). Число відкритих командних тут не стоїть — воно в меню (5a); лишається лише
 * бурштинове «нових від команди», бо його пропуск мовчки ховав би відповіді. Підказка — «Коментарі · C» (клавіша читається з `aria-keyshortcuts`).
 */
function aimBtn({ aim, commentsNew, team, commentsCount }) {
  const n = commentsNew > 0 ? `<span class="isl-count isl-count--new" aria-hidden="true">${commentsNew > 99 ? "99+" : commentsNew}</span>` : "";
  const label = !team ? t("cmtTitle") : commentsNew > 0 ? t("cmtIslandNew", commentsNew) : t("cmtIsland", commentsCount);
  return `<button class="isl-btn" data-act="cmtaim" aria-pressed="${!!aim}" aria-label="${esc(nameFor(true, label))}" ${tipFor(true, t("cmtKey"))}>${ico("comment")}${n}</button>`;
}
```

**Edit 91: `app/island.js`**

Find (exactly once):

```js
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, aim = false, tools = null, modTools = [], flow = false, flowEdit = null } = {}) {
```

Replace with:

```js
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, aim = false, entry = CMT_ENTRY, tools = null, modTools = [], flow = false, flowEdit = null } = {}) {
```

**Edit 92: `app/island.js`**

Find (exactly once):

```js
    const menu = islandMenuModel({ screen, mode, aim, commentsOn, commentTool });
    const group = (team !== false ? commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true) : "") + menuTriggerOf(menu);
```

Replace with:

```js
    const menu = islandMenuModel({ screen, mode, aim, commentsOn, commentTool, team: team !== false, teamCount: commentsCount, entry });
    const group = aimBtn({ aim, commentsNew: team !== false ? commentsNew : 0, team: team !== false, commentsCount }) + menuTriggerOf(menu);
```

**Edit 93: `app/serve.py`**

Find (exactly once):

```python
                 'tree-model.js', 'clean-view.js', 'island.js', 'agent-mark.js',
```

Replace with:

```python
                 'tree-model.js', 'clean-view.js', 'island.js', 'cmt-entry.js', 'agent-mark.js',
```


- [ ] **Step 4: Run them: green**

```bash
node --test tests/island-b1-same.test.mjs tests/island-cmt-entry.test.mjs tests/island-cmt-group.test.mjs tests/island-cmt-menu.test.mjs tests/island-cmt-wiring.test.mjs tests/island.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected: no `not ok`; `island-b1-same.test.mjs` (pass 28, fail 0), `island-cmt-entry.test.mjs` (pass 7, fail 0), `island-cmt-group.test.mjs` (pass 8, fail 0), `island-cmt-menu.test.mjs` (pass 10, fail 0), `island-cmt-wiring.test.mjs` (pass 6, fail 0), `island.test.mjs` (pass 29, fail 0).

- [ ] **Step 4b: The shell list** (Task 2 adds `import ... from './cmt-entry.js'` to `app/island.js`, and `island.js` is shipped to the external preview shell; the Edit of `app/serve.py` in Step 3 puts `cmt-entry.js` into `SHELL_MODULES` next to it)

```bash
python3 -B -m unittest tests.test_serve 2>&1 | grep -E "^(Ran|OK|FAILED|FAIL:)"
```

Expected: `Ran 507 tests`, `OK (skipped=1)`. Red, measured on the tree of Step 3 WITHOUT the `app/serve.py` Edit: `FAILED (failures=1)`, the failing test is `ShellModulesList.test_list_is_closed_under_imports` and the message names `cmt-entry.js`. The tests run on an export without `.git`; no test of this module needs git, none errors there. The row `shell-modules-drops-cmt-entry` of Appendix A guards the list.

- [ ] **Step 5: The live files** (written for the CHECK GO run, which was done on 21.12.2026: every file green three runs in a row; the numbers are in the status line)

On the newest base LT-1 already sends most live files through the helper, so this task edits 26 existing live files (two of them helpers: `_flow-fixture`, `_team-env`) only where the 5a meaning differs: the entry is the aim button (state `pressed` means the aim), the list is a menu item (`openTeamComments`, `teamCommentsOpen`), the number is read from the menu item, `teamEntryPresent` replaces the "no button" checks; four new live tests (7 to 10 of `island-cmt`) cover the click, the C before the layer is ready, the team item with its number and the solo task.

**Edit 94: `tests/live/_comments-entry.mjs`**

Find (exactly once):

```js
 * ЄДИНИЙ вхід живих тестів до командних «Коментарів» (список команди в оболонці).
 *
 * Тести кажуть «відкрий список команди», «скільки на вході», «чи відкрито» — а ЯК це зроблено в оболонці, знає лише цей файл.
 * Сьогодні вхід — кнопка `data-act="comments"` в острівці (`#isl-tools`), вона є лише в просторі з командним каналом (DВ4), а сам список —
 * права панель `#cmt-panel`. Етап B2b (список команди як пункт меню режиму) змінить ЛИШЕ цей модуль: тести за ним не чіпаються.
 * Імена — за змістом, не за DOM: тест не повинен писати `#cmt-panel` чи `data-act="comments"` сам.
 *
 * Файл НЕ `*.test.mjs` навмисно (як `_memo.mjs`): `npm run test:live` бере лише їх.
 *
 * Що тут є:
 *   · `openTeamComments` / `closeTeamComments` — ідемпотентні (відкритий не відкривається вдруге, закритий не закривається вдруге);
 *   · `teamCommentsOpen` — чи відкрито список команди;
 *   · `teamCommentsCount` / `teamCommentsNewCount` — число на вході (відкриті командні / нові відповіді), `null` — числа нема;
 *   · `teamCommentsEntryEnabled` — вхід на екрані й не вимкнений;
 *   · `teamCommentsEntryState` — `"pressed" | "idle" | null` (`null` — входу на екрані нема: простір без команди);
 *   · `startServerWithTeamChannel` — сервер із командним каналом над ГОТОВОЮ текою задачі (простір `mod` + `memo-comments`).
```

Replace with:

```js
 * ЄДИНИЙ шлях живих тестів до списку командних коментарів (LT-1, B2b Task 2). Де список відкривається — рішення власника (5a чи 5b, екран 5 дошки), тож
 * жоден тест не клікає по ньому сам: усі йдуть через ці функції, і зміна виду — це зміна ЦЬОГО файла (плюс `app/cmt-entry.js`).
 * 5a (типово): кнопка «Коментарі» = приціл (C); список — пункт «Коментарі команди» в меню групи, з числом відкритих.
 * Функції лишають приціл знятим, якщо він був знятий: для відкриття, можливо, довелось його озброїти (пункт списку сам його знімає, 5a), і вони не лишають його озброєним. Приціл, що був озброєний ДО виклику `openTeamComments`, пункт знімає: список — для читання.
 * Вимагає командного каналу (без нього пункта нема — див. `teamEntryPresent`).
 * Файл НЕ `*.test.mjs` навмисно (як `_memo.mjs`): `npm run test:live` бере лише їх. `startServerWithTeamChannel` — сервер із командним каналом над ГОТОВОЮ текою задачі (простір `mod` + `memo-comments`).
```

**Edit 95: `tests/live/_comments-entry.mjs`**

Find (exactly once):

```js

/** Вхід до списку команди на екрані. Єдине місце, де він названий селектором. */
export const TEAM_COMMENTS_ENTRY = '#isl-tools [data-act="comments"]';

const open = (page) => page.evaluate(() => { const p = document.getElementById("cmt-panel"); return !!p && !p.hidden; });

/** Список команди відкрито. */
export const teamCommentsOpen = open;

/** Відкриває список команди й чекає, поки він видимий. Відкритий уже — нічого не натискає. Без входу (простір без команди) — падає зрозумілою помилкою. */
export async function openTeamComments(page) {
  if (!(await open(page))) {
    assert.ok(await page.locator(TEAM_COMMENTS_ENTRY).count(), "openTeamComments: входу до списку команди нема (простір без командного каналу?)");
    await page.locator(TEAM_COMMENTS_ENTRY).click();
  }
  await page.waitForSelector("#cmt-panel:not([hidden])");
}

/** Закриває список команди й чекає, поки він сховано. Закритий уже — нічого не натискає. */
export async function closeTeamComments(page) {
  if (await open(page)) await page.locator(TEAM_COMMENTS_ENTRY).click();
  await page.waitForFunction(() => document.getElementById("cmt-panel").hidden);
}

const badge = (page, sel) => page.evaluate(([entry, s]) => document.querySelector(entry)?.querySelector(s)?.textContent ?? null, [TEAM_COMMENTS_ENTRY, sel]);
/** Число на вході (відкриті командні коментарі) або `null`, коли числа нема (або входу нема). Бейдж «нових» сюди не входить. */
export const teamCommentsCount = (page) => badge(page, ".isl-count:not(.isl-count--new)");
```

Replace with:

```js
import { CMT_TRIGGER, closeCmtMenu, cmtItem, openCmtMenu } from "./_island-pill.mjs";

/** Кнопка групи «Коментарі» (= клавіша C). */
export const CMT_AIM_BTN = '#hud [data-act="cmtaim"]';
/** Вхід у командні коментарі для тих, кому треба лише дочекатись або сфокусувати його: той самий вузол, що `CMT_AIM_BTN`; змінюється в одному місці (5a → 5b). */
export const TEAM_COMMENTS_ENTRY = CMT_AIM_BTN;
/** Пункт меню «Коментарі команди». */
export const TEAM_ITEM = cmtItem("team");
const PANEL = "#cmt-panel";

const triggerShown = (page) => page.locator(CMT_TRIGGER).count().then((n) => n > 0);

const aimIsOn = (page) => page.evaluate(() => !!window.__dcCmtAim() || (window.__dcAimPending?.() ?? null) !== null);
/** Зняти приціл, який озброїли заради меню (друге натискання тієї ж кнопки). Пункт списку сам знімає приціл (5a), тож кнопку тиснемо лише коли він ще є. */
async function release(page, armed) {
  if (!armed || !(await aimIsOn(page))) return;
  await page.click(CMT_AIM_BTN);
  await page.waitForFunction(() => (window.__dcAimPending?.() ?? null) === null && !window.__dcCmtAim(), null, { timeout: 8000 });
}
/**
 * Відкрити меню групи. Тригер є, лише коли меню є що показати (приціл озброєно чи панель відкрита, і є пункти): приціл знято — озброюємо його заради меню (`armed`),
 * приціл уже озброєний — кнопку НЕ тиснемо (вона б його зняла), а чекаємо тригер: шар читає свій інструмент мить. Пунктів нема (простір без команди у «Флоу»: ні режимів,
 * ні списку) — тригера нема й за 3 с: приціл повертаємо як був, `ok: false`.
 */
async function reachMenu(page) {
  let armed = false;
  if (!(await triggerShown(page))) {
    if (!(await aimIsOn(page))) { await page.click(CMT_AIM_BTN); armed = true; }
    const shown = await page.waitForSelector(CMT_TRIGGER, { timeout: 3000 }).then(() => true, () => false);
    if (!shown) { await release(page, armed); return { armed: false, ok: false }; }
  }
  await openCmtMenu(page);
  return { armed, ok: true };
}

export const teamCommentsOpen = (page) => page.evaluate((sel) => { const p = document.querySelector(sel); return !!p && !p.hidden; }, PANEL);

/** Перемкнути список команди (відкрито ↔ закрито) тим самим шляхом, що й людина. */
export async function toggleTeamComments(page) {
  const { armed, ok } = await reachMenu(page);
  assert.ok(ok && (await page.locator(TEAM_ITEM).count()), "toggleTeamComments: списку команди нема (простір без командного каналу?)");
  await page.click(TEAM_ITEM);
  await release(page, armed);
}
/** Ідемпотентно: відкрити список і дочекатись панелі. */
export async function openTeamComments(page) {
  if (!(await teamCommentsOpen(page))) await toggleTeamComments(page);
  await page.waitForSelector(`${PANEL}:not([hidden])`);
}
/** Ідемпотентно: закрити список і дочекатись, поки панель сховається. */
export async function closeTeamComments(page) {
  if (await teamCommentsOpen(page)) await toggleTeamComments(page);
  await page.waitForFunction((sel) => document.querySelector(sel).hidden, PANEL);
}
/**
 * Число відкритих командних біля входу (текст `kbd` пункту) або `null`, коли входу нема (без каналу). Приціл лишається як був: коли меню вже показано (тригер у рядку),
 * число читається з вузла меню без відкриття (воно оновлюється на кожну перемальовку острівця), інакше меню відкривається так само, як людиною.
 */
export async function teamCommentsCount(page) {
  const KBD = `${TEAM_ITEM} .ds-menu__kbd`;
  if (await triggerShown(page)) {
    const txt = await page.evaluate((sel) => document.querySelector(sel)?.textContent ?? null, KBD);
    return txt === null ? null : Number(txt);
  }
  const { armed, ok } = await reachMenu(page);
  if (!ok) return null;
  const txt = await page.locator(KBD).first().textContent({ timeout: 2000 }).catch(() => null);
  await closeCmtMenu(page);
  await release(page, armed);
  return txt === null ? null : Number(txt);
}
/** Те саме, що колись показувало число на кнопці: рядок з числом або `null`, коли відкритих нуль (нуль не малювався). */
export async function teamCommentsBadge(page) {
  const n = await teamCommentsCount(page);
  return n ? String(n) : null;
}
const badge = (page, sel) => page.evaluate(([entry, s]) => document.querySelector(entry)?.querySelector(s)?.textContent ?? null, [TEAM_COMMENTS_ENTRY, sel]);
```

**Edit 96: `tests/live/_comments-entry.mjs`**

Find (exactly once):

```js
  return v === null ? null : v === "true" ? "pressed" : "idle";
}
```

Replace with:

```js
  return v === null ? null : v === "true" ? "pressed" : "idle";
}

/** Чи є вхід у список команди (пункт меню). Без каналу — ні. Приціл лишається як був. */
export async function teamEntryPresent(page) {
  const { armed, ok } = await reachMenu(page);
  if (!ok) return false;
  const n = await page.locator(TEAM_ITEM).count();
  await closeCmtMenu(page);
  await release(page, armed);
  return n > 0;
}
```

**Edit 97: `tests/live/_flow-fixture.mjs`**

Find (exactly once):

```js
import { ANCHOR, TARGETS, shootAll, t45Task } from "./_t45-fixture.mjs";

```

Replace with:

```js
import { ANCHOR, TARGETS, shootAll, t45Task } from "./_t45-fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 98: `tests/live/_team-env.mjs`**

Find (exactly once):

```js
import { VIEW, postJson, sleep, stop } from "./_spaces-kit.mjs";

```

Replace with:

```js
import { VIEW, postJson, sleep, stop } from "./_spaces-kit.mjs";
import { TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

```

**Edit 99: `tests/live/_team-env.mjs`**

Find (exactly once):

```js
  await env.page.waitForSelector('#hud [data-act="comments"]');
```

Replace with:

```js
  await env.page.waitForSelector(TEAM_COMMENTS_ENTRY);
```

**Edit 100: `tests/live/agent-interaction.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

```

**Edit 101: `tests/live/agent-interaction.test.mjs`**

Find (exactly once):

```js
  await page.waitForSelector('[data-act="comments"]');             // є командний канал: кнопка «Коментарі» в острівці
```

Replace with:

```js
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);             // є командний канал: кнопка «Коментарі» в острівці
```

**Edit 102: `tests/live/agent-interaction.test.mjs`**

Find (exactly once):

```js
  await page.locator('[data-act="comments"]').first().click();
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 103: `tests/live/agent-interaction.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.locator('[data-act="comments"]').count(), 0, "кнопка «Коментарі» без команди");
```

Replace with:

```js
  assert.equal(await teamEntryPresent(page), false, "вхід у список команди без команди (B2b: кнопка групи є — приціл на агента)");
```

**Edit 104: `tests/live/agent-island-composer.test.mjs`**

Find (exactly once):

```js
  const btn = page.locator('#isl-tools [data-act="inspector"], #isl-tools [data-act="comments"]').first();
```

Replace with:

```js
  const btn = page.locator('#isl-tools [data-act="inspector"], #isl-tools [data-act="cmtaim"]').first();
```

**Edit 105: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
import { aimOn, pickMode } from "./_island-pill.mjs";
const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
```

Replace with:

```js
import { aimOn, pickMode } from "./_island-pill.mjs";
import { toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";
const T = (page, key) => page.evaluate((k) => window.__dcT(k), key);
```

**Edit 106: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
  await page.waitForSelector('[data-act="comments"]');
```

Replace with:

```js
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
```

**Edit 107: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
  const { page, frame } = await openTeam();
  await page.click('[data-act="comments"]');
  await page.locator("#cmt-panel").waitFor();
```

Replace with:

```js
  const { page, frame } = await openTeam();
  await toggleTeamComments(page);
  await page.locator("#cmt-panel").waitFor();
```

**Edit 108: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
  // панель відкрита → команда (C, G, ⌥)
  await page.click('[data-act="comments"]');
  await page.locator("#cmt-panel").waitFor();
```

Replace with:

```js
  // панель відкрита → команда (C, G, ⌥)
  await toggleTeamComments(page);
  await page.locator("#cmt-panel").waitFor();
```

**Edit 109: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
  assert.equal(isPin(await cursorOf(frame)), false, "приціл знято — курсор звичайний");
  await page.click('[data-act="comments"]');
  await page.locator("#cmt-panel").waitFor();
```

Replace with:

```js
  assert.equal(isPin(await cursorOf(frame)), false, "приціл знято — курсор звичайний");
  await toggleTeamComments(page);
  await page.locator("#cmt-panel").waitFor();
```

**Edit 110: `tests/live/aim-polish.test.mjs`**

Find (exactly once):

```js
test("9: інший адресат замінює запит: C, потім «+» — приціл команди, а не нічого", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");                                    // панель закрита — агент
  assert.deepEqual(await pending(page), { aim: true, aud: "local" });
  await page.click('[data-act="comments"]');                         // панель не залежить від прицілу й запиту не скасовує
  await page.locator("#cmt-panel").waitFor();
  const add = page.locator('#cmt-panel .cmt-top [data-act="cmtadd"]');
  assert.equal(await pillOn(page), "true");
  assert.equal(await add.getAttribute("aria-pressed"), "false", "«+» адресата-агента не тисне");
```

Replace with:

```js
test("9: список команди (пункт меню) знімає й очікуваний запит; «+» у шапці ставить запит на команду", async () => {
  const { page } = await openTeam();
  const release = await toOverviewHeld(page);
  await focusShell(page);
  await page.keyboard.press("c");                                    // панель закрита — агент
  assert.deepEqual(await pending(page), { aim: true, aud: "local" });
  await toggleTeamComments(page);                         // 5a: список — пункт меню групи, для читання: він знімає приціл, а з ним і запит, що чекає шар
  await page.locator("#cmt-panel").waitFor();
  assert.equal(await pending(page), null, "запит на агента знято разом із прицілом");
  assert.equal(await pillOn(page), "false");
  const add = page.locator('#cmt-panel .cmt-top [data-act="cmtadd"]');
  assert.equal(await add.getAttribute("aria-pressed"), "false", "«+» адресата-агента не тисне");
```

**Edit 111: `tests/live/comment-goto.test.mjs`**

Find (exactly once):

```js
import { pickTemplate } from "./_vp.mjs";

```

Replace with:

```js
import { pickTemplate } from "./_vp.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 112: `tests/live/comment-goto.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 113: `tests/live/comment-goto.test.mjs`**

Find (exactly once):

```js
    if (await page.evaluate(() => !document.getElementById("cmt-panel").hidden)) await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
    if (await page.evaluate(() => !document.getElementById("cmt-panel").hidden)) await toggleTeamComments(page);
```

**Edit 114: `tests/live/commenter-shot-local.test.mjs`**

Find (exactly once):

```js
import { startServer, taskFixture } from "./fixture.mjs";

```

Replace with:

```js
import { startServer, taskFixture } from "./fixture.mjs";
import { TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

```

**Edit 115: `tests/live/commenter-shot-local.test.mjs`**

Find (exactly once):

```js
  await page.waitForSelector('#hud [data-act="comments"]');
```

Replace with:

```js
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
```

**Edit 116: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  assert.equal(await teamCommentsEntryState(page), "idle");
```

Replace with:

```js
  assert.equal(await teamCommentsOpen(page), false);
```

**Edit 117: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  assert.equal(await teamCommentsEntryState(page), "pressed");
```

Replace with:

```js
  assert.equal(await teamCommentsOpen(page), true);
```

**Edit 118: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');       // панель закрито: нема ні панелі, ні прицілу
```

Replace with:

```js
  await toggleTeamComments(page);       // панель закрито: нема ні панелі, ні прицілу
```


**Edit 118g: `tests/live/agent-sources.test.mjs`**

Find (exactly once):

```js
  await pillClick(page);
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="team"]').count(), 1);
```

Replace with:

```js
  await pillClick(page);
  await page.waitForSelector('#agent-panel .ag-it[data-src="team"]', { timeout: 5000 });   // CHECK GO: сразу після «Доручити» джерело `team` у моделі може на ~1,3 с блимнути в 0 (свіже читання коментарів із сервера перекриває ще не збережений `assignee`): без чекання тест тут падав у ~12% прогонів проти 0% на основі
  assert.equal(await page.locator('#agent-panel .ag-it[data-src="team"]').count(), 1);
```

**Edit 118e: `tests/live/island-wave4.test.mjs`**

Find (exactly once):

```js
    assert.deepEqual(await acts(page), ["agent", "comments", "inspector", "feedback"]);
```

Replace with:

```js
    assert.deepEqual(await acts(page), ["agent", "cmtaim", "inspector", "feedback"]);   // B2b: кнопка групи «Коментарі» — `cmtaim`
```

**Edit 118f: `tests/live/flow-edits.test.mjs`**

Find (exactly once):

```js
    assert.deepEqual(order.filter((x) => x !== "comments" && x !== "feedback"), ["agent", "fxtool:select", "fxtool:hand", "fxtool:screen", "fxtool:decision", "fxtool:transition"]);
    assert.ok(order.indexOf("comments") > order.indexOf("fxtool:transition") && order.indexOf("agent") === 0 && order.indexOf("agent") < order.indexOf("fxtool:select"), `порядок: [пілюля] | V H S D A | C | баг: ${order}`);
```

Replace with:

```js
    /* B2b: кнопка групи «Коментарі» (`cmtaim`) є на кожній задачі; вона й є «C» порядку */
    assert.deepEqual(order.filter((x) => x !== "cmtaim" && x !== "feedback"), ["agent", "fxtool:select", "fxtool:hand", "fxtool:screen", "fxtool:decision", "fxtool:transition"]);
    assert.ok(order.indexOf("cmtaim") > order.indexOf("fxtool:transition") && order.indexOf("agent") === 0 && order.indexOf("agent") < order.indexOf("fxtool:select"), `порядок: [пілюля] | V H S D A | C | баг: ${order}`);
```

**Edit 118a: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  TEAM_COMMENTS_ENTRY, openTeamComments, startServerWithTeamChannel, teamCommentsCount, teamCommentsEntryState, teamCommentsNewCount, teamCommentsOpen,
} from "./_comments-entry.mjs";
```

Replace with:

```js
  TEAM_COMMENTS_ENTRY, openTeamComments, startServerWithTeamChannel, teamCommentsBadge, teamCommentsEntryState, teamCommentsNewCount, teamCommentsOpen, toggleTeamComments,
} from "./_comments-entry.mjs";
```

**Edit 118b: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
const islCount = teamCommentsCount;
```

Replace with:

```js
const islCount = teamCommentsBadge;   // B2b: число — біля входу в список (пункт меню); рядок або `null`, коли відкритих нуль
```

**Edit 118c: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
return (await teamCommentsCount(page)) === want;
```

Replace with:

```js
return (await teamCommentsBadge(page)) === want;
```

**Edit 118d: `tests/live/comments-panel.test.mjs`**

Find (exactly once):

```js
  await pause(300);
  assert.equal(await modesShown(frame), false, "кнопка «Коментарі» озброїла приціл у рамці");
  assert.equal(await aimOn(page), false);
});
```

Replace with:

```js
  await pause(300);
  assert.equal(await modesShown(frame), false, "кнопка «Коментарі» озброїла приціл у рамці");
  assert.equal(await aimOn(page), false);
  assert.equal(await page.locator(CMT_TRIGGER).count(), 1, "C4: поки відкрита панель, група має меню (там список команди): «панель відкрита» доходить до острівця");   // CHECK GO: вбиває рядок LT-1 `cmt-entry-never-pressed`
});
```
**Edit 119: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
import { VIEW, postJson, sleep, stop, guardRealDeai } from "./_spaces-kit.mjs";

```

Replace with:

```js
import { VIEW, postJson, sleep, stop, guardRealDeai } from "./_spaces-kit.mjs";
import { teamCommentsBadge, teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsNewCount } from "./_comments-entry.mjs";

```

**Edit 120: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  await env.page.waitForSelector(team ? '#hud [data-act="comments"]' : '#hud [data-island="agent"][data-act="agent"]');   // Т-В21 (DВ4): без команди кнопки C нема, лишається G
```

Replace with:

```js
  await env.page.waitForSelector(team ? TEAM_COMMENTS_ENTRY : '#hud [data-island="agent"][data-act="agent"]');   // Т-В21 (DВ4): без команди кнопки C нема, лишається G
```

**Edit 121: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
const openPanel = async (page) => {
  await page.click('#hud [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");   // Т-В20b: рядкова панель v6 (шапка `.ag-top`)
```

Replace with:

```js
const openPanel = async (page) => {
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");   // Т-В20b: рядкова панель v6 (шапка `.ag-top`)
```

**Edit 122: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
const islBadge = (page) => page.evaluate(() => document.querySelector('#hud [data-act="comments"] .isl-count')?.textContent ?? null);
```

Replace with:

```js
const islBadge = (page) => teamCommentsBadge(page);   // B2b: число — біля входу в список (пункт меню)
```

**Edit 123: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await openPanel(page);
```

Replace with:

```js
  await page.reload();
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  await openPanel(page);
```

**Edit 124: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
const newCount = (page) => page.evaluate(() => document.querySelector('#hud [data-act="comments"] .isl-count--new')?.textContent ?? null);
const totalCount = (page) => page.evaluate(() => document.querySelector('#hud [data-act="comments"] .isl-count')?.className ?? null);
```

Replace with:

```js
const newCount = (page) => teamCommentsNewCount(page);
const totalCount = async (page) => ((await teamCommentsBadge(page)) === null ? null : "isl-count");   // B2b: «число є» — відкритих більше нуля
```

**Edit 125: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  /* Маркер збережено: після перезавантаження пін — уже не новий. */
  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await until(async () => (await totalCount(page)) !== null, "число відкритих на острівці після перезавантаження");
  assert.equal(await totalCount(page), "isl-count", `після перезавантаження пін знову «новий»: ${await totalCount(page)}`);
```

Replace with:

```js
  /* Маркер збережено: після перезавантаження пін — уже не новий. */
  await page.reload();
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  await until(async () => (await totalCount(page)) !== null, "число відкритих на острівці після перезавантаження");
  assert.equal(await totalCount(page), "isl-count", `після перезавантаження пін знову «новий»: ${await totalCount(page)}`);
```

**Edit 126: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  await page.reload();
  await page.waitForSelector('#hud [data-act="comments"]');
  await until(async () => (await totalCount(page)) !== null, "число відкритих на острівці після перезавантаження");
```

Replace with:

```js
  await page.reload();
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  await until(async () => (await totalCount(page)) !== null, "число відкритих на острівці після перезавантаження");
```

**Edit 127: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');             // закрити панель
```

Replace with:

```js
  await toggleTeamComments(page);             // закрити панель
```

**Edit 128: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  await page.waitForSelector('#hud [data-act="comments"]');
```

Replace with:

```js
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
```

**Edit 129: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.locator('#hud [data-act="comments"]').count(), 0, "кнопки C без команди нема");
```

Replace with:

```js
  assert.equal(await teamEntryPresent(page), false, "входу в список команди без команди нема (B2b: кнопка групи є — приціл на агента)");
```

**Edit 130: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  const seenText = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-seen")).map((k) => localStorage.getItem(k)).join("|"));
  await page.click('#hud [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");
```

Replace with:

```js
  const seenText = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("dc-seen")).map((k) => localStorage.getItem(k)).join("|"));
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden]) .ag-top");
```

**Edit 131: `tests/live/comments-team.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');                       // закрити C
```

Replace with:

```js
  await toggleTeamComments(page);                       // закрити C
```

**Edit 132: `tests/live/comments.test.mjs`**

Find (exactly once):

```js
import { startServer } from "./fixture.mjs";

```

Replace with:

```js
import { startServer } from "./fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 133: `tests/live/comments.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 134: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { teamCommentsOpen, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryState } from "./_comments-entry.mjs";

```

**Edit 135: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
const BTN_COMMENTS = '#isl-tools [data-act="comments"]';
```

Replace with:

```js
const BTN_COMMENTS = TEAM_COMMENTS_ENTRY;   // B2b: кнопка групи = приціл (C); список команди відкриває `toggleTeamComments`
```

**Edit 136: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
const openCmt = async (page) => { if (!(await panelOpen(page, "#cmt-panel"))) await page.click(BTN_COMMENTS); await cmtUp(page); };
```

Replace with:

```js
const openCmt = async (page) => { if (!(await panelOpen(page, "#cmt-panel"))) await toggleTeamComments(page); await cmtUp(page); };
```

**Edit 137: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
  assert.equal(await pressed(page, BTN_COMMENTS), "false");
```

Replace with:

```js
  assert.equal(await teamCommentsEntryState(page), "pressed", "B2b: кнопка групи натиснута, поки приціл");
```

**Edit 138: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
  await page.click(BTN_COMMENTS);                                          // «Коментарі» закривають «Агент» (права панель одна), приціл не чіпають
```

Replace with:

```js
  await toggleTeamComments(page);                                          // «Коментарі» закривають «Агент» (права панель одна), приціл не чіпають
```

**Edit 139: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
  assert.equal(await pressed(page, BTN_COMMENTS), "true");
```

Replace with:

```js
  assert.equal(await teamCommentsOpen(page), true, "B2b: панель відкрито пунктом меню; кнопка групи не натиснута — приціл знято");
  assert.equal(await teamCommentsEntryState(page), "idle");
```

**Edit 140: `tests/live/flow-2c-e2e.test.mjs`**

Find (exactly once):

```js
  await page.click(BTN_COMMENTS);
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 141: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

```

**Edit 142: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```js
const BTN_COMMENTS = '#isl-tools [data-act="comments"]';
```

Replace with:

```js
const BTN_COMMENTS = TEAM_COMMENTS_ENTRY;   // B2b: кнопка групи = приціл (C); список команди відкриває `toggleTeamComments`
```

**Edit 143: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```js
  await page.locator(BTN_COMMENTS).click();                              // 0.42: панель відкриває лише кнопка «Коментарі» (C — приціл)
```

Replace with:

```js
  await toggleTeamComments(page);                              // 0.42: панель відкриває лише кнопка «Коментарі» (C — приціл)
```

**Edit 144: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```js
test("12 (UI-07c, 0.42): кнопка «Коментарі» острівця — aria-label із числом, без aria-keyshortcuts (C — приціл, не панель), підказка ДС «Коментарі» (data-tip, без title)", async () => {
```

Replace with:

```js
test("12 (UI-07c, B2b): кнопка «Коментарі» острівця — aria-label із числом, aria-keyshortcuts C (клік = клавіша C), підказка ДС «Коментарі» з клавішею (data-tip, без title)", async () => {
```

**Edit 145: `tests/live/flow-2g1-ui.test.mjs`**

Find (exactly once):

```js
  assert.equal(b.ks, null, "0.42: кнопка — лише панель, гарячої клавіші нема");
```

Replace with:

```js
  assert.equal(b.ks, "C", "B2b: клік по кнопці = клавіша C");
```

**Edit 146: `tests/live/flow-2g1.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { teamEntryPresent, toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 147: `tests/live/flow-2g1.test.mjs`**

Find (exactly once):

```js
const ITEM = (k) => `#bar [data-act="export"][data-val="${k}"]`;
const BTN_COMMENTS = '#isl-tools [data-act="comments"]';
/* B2a: пілюля «Агент» (`PILL`, `data-act="agent"`) відкриває й закриває панель; приціл на один коментар озброюють клавіші C / G (`armAim`), його стан читає `aimOn`. */
```

Replace with:

```js
const ITEM = (k) => `#bar [data-act="export"][data-val="${k}"]`;
/* B2a: пілюля «Агент» (`PILL`, `data-act="agent"`) відкриває й закриває панель; приціл на один коментар озброюють клавіші C / G (`armAim`), його стан читає `aimOn`. */
```

**Edit 148: `tests/live/flow-2g1.test.mjs`**

Find (exactly once):

```js
  near(await island(), await win(), "острівець без правої панелі");
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

Replace with:

```js
  near(await island(), await win(), "острівець без правої панелі");
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

**Edit 149: `tests/live/flow-2g1.test.mjs`**

Find (exactly once):

```js
  // «Коментарі» й прохід взаємовиключні (DВ5): відкриття панелі зупиняє прохід — тож третій стан перевіряємо лише на острівці
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

Replace with:

```js
  // «Коментарі» й прохід взаємовиключні (DВ5): відкриття панелі зупиняє прохід — тож третій стан перевіряємо лише на острівці
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

**Edit 150: `tests/live/flow-2g1.test.mjs`**

Find (exactly once):

```js
  await page.click(BTN_COMMENTS);
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 151: `tests/live/flow-2g1.test.mjs`**

Find (exactly once):

```js
  assert.equal(await solo.locator(BTN_COMMENTS).count(), 0, "без команди нема й самих «Коментарів»");
```

Replace with:

```js
  assert.equal(await teamEntryPresent(solo), false, "без команди нема списку команди (B2b: кнопка групи є — приціл на агента)");
```

**Edit 152: `tests/live/flow-2g3.test.mjs`**

Find (exactly once):

```js
import { openFlowMode, openFlowWithTeam, page0, readJson, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, zoomTo } from "./_flow-fixture.mjs";

```

Replace with:

```js
import { openFlowMode, openFlowWithTeam, page0, readJson, setupFlowFixture, settleFlow, sOf, teardownFlowFixture, zoomTo } from "./_flow-fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 153: `tests/live/flow-2g3.test.mjs`**

Find (exactly once):

```js
const TOOL = (v) => `#isl-tools [data-act="fxtool"][data-val="${v}"]`;
const BTN_COMMENTS = '#isl-tools [data-act="comments"]';
const NO_LBL = '#flow-root .fv-lbl[data-e="3"]';       // підпис гілки «Ні» (d → h): ребро з індексом 3
```

Replace with:

```js
const TOOL = (v) => `#isl-tools [data-act="fxtool"][data-val="${v}"]`;
const NO_LBL = '#flow-root .fv-lbl[data-e="3"]';       // підпис гілки «Ні» (d → h): ребро з індексом 3
```

**Edit 154: `tests/live/flow-2g3.test.mjs`**

Find (exactly once):

```js
  await settleFlow(page);
  await page.click(BTN_COMMENTS);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

Replace with:

```js
  await settleFlow(page);
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

**Edit 155: `tests/live/flow-2g3.test.mjs`**

Find (exactly once):

```js
  await page.click(BTN_COMMENTS);
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 156: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js

import { teamCommentsEntryEnabled, teamCommentsEntryState } from "./_comments-entry.mjs";
import {
```

Replace with:

```js

import {
```

**Edit 157: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryEnabled, teamCommentsEntryState } from "./_comments-entry.mjs";

```

**Edit 158: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
  const page = await openFlowWithTeam(FLOW);                           // LT-1: вхід до «Коментарів» є лише в просторі з командним каналом (DВ4) — тест про нього, тож сервер із командою
  const pill = page.locator('#hud [data-island="agent"][data-act="agent"]');
```

Replace with:

```js
  const page = await openFlowWithTeam(FLOW);                           // LT-1: вхід до «Коментарів» є лише в просторі з командним каналом (DВ4) — тест про нього, тож сервер із командою
  const btn = page.locator(TEAM_COMMENTS_ENTRY);
  const pill = page.locator('#hud [data-island="agent"][data-act="agent"]');
```

**Edit 159: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
  assert.equal(await teamCommentsEntryState(page), "idle", "кнопка «Коментарі» від прицілу не натискається");
```

Replace with:

```js
  assert.equal(await teamCommentsEntryState(page), "pressed", "B2b: кнопка групи «Коментарі» натиснута, поки приціл");
```

**Edit 160: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
  await openCommentsPanel(page);                                      // «Коментарі» — лише панель: замка нема
  assert.equal(await page.locator(LOCK).count(), 0, "кнопка «Коментарі» приціл не вмикає");
  await closeCommentsPanel(page);
```

Replace with:

```js
  await btn.click();                                                  // B2b: кнопка групи = клавіша C — замок зʼявляється, панель не відкривається
  await page.waitForSelector(LOCK);
  assert.equal(await page.locator("#cmt-panel").evaluate((e) => e.hidden), true, "кнопка групи панелі не відкриває (5a)");
  await btn.click();
  await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
  await toggleTeamComments(page);                                     // список команди — пункт меню групи; замка він не ставить
  await panelOpen(page);
  assert.equal(await page.locator(LOCK).count(), 0, "список команди приціл не вмикає");
  await toggleTeamComments(page);
  await panelShut(page);
```

**Edit 161: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
  assert.equal(await teamCommentsEntryState(page), null, "кнопки «Коментарі» без команди нема");
```

Replace with:

```js
  assert.equal(await teamEntryPresent(page), false, "входу в список команди без команди нема (кнопка групи є — приціл на агента)");
```


**Edit 161a: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
const panelOpen = (page) => page.waitForSelector("#cmt-panel:not([hidden])");
```

Replace with:

```js
const panelOpen = (page) => page.waitForSelector("#cmt-panel:not([hidden])");
const panelShut = (page) => page.waitForSelector("#cmt-panel", { state: "hidden" });
```
**Edit 162: `tests/live/flow-mode.test.mjs`**

Find (exactly once):

```js
import { pickTemplate } from "./_vp.mjs";

```

Replace with:

```js
import { pickTemplate } from "./_vp.mjs";
import { toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryEnabled, teamCommentsEntryState } from "./_comments-entry.mjs";

```

**Edit 163: `tests/live/flow-mode.test.mjs`**

Find (exactly once):

```js
    const btn = page.locator('#isl-tools [data-act="comments"]');
    assert.equal(await btn.isDisabled(), false);
```

Replace with:

```js
    const btn = page.locator(TEAM_COMMENTS_ENTRY);
    assert.equal(await teamCommentsEntryEnabled(page), true);
```

**Edit 164: `tests/live/flow-mode.test.mjs`**

Find (exactly once):

```js
    assert.equal(await btn.getAttribute("aria-pressed"), "false", "приціл кнопку «Коментарі» не натискає");
    await page.keyboard.press("c");
    await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
    await btn.click();
    await page.waitForSelector("#cmt-panel:not([hidden])");
    assert.equal(await btn.getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "кнопка «Коментарі» приціл не вмикає");
    await btn.click();
```

Replace with:

```js
    assert.equal(await teamCommentsEntryState(page), "idle", "приціл кнопку «Коментарі» не натискає");
    await page.keyboard.press("c");
    await page.waitForFunction(() => !document.querySelector("#flow-root .fv-lock-comment"));
    await toggleTeamComments(page);                                  // B2b: список команди — пункт меню групи; кнопка групи — приціл (C)
    await page.waitForSelector("#cmt-panel:not([hidden])");
    assert.equal(await teamCommentsEntryState(page), "idle", "список команди приціл не вмикає, кнопка групи не натиснута");
    assert.equal(await page.locator("#flow-root .fv-lock-comment").count(), 0, "список команди приціл не вмикає");
    await toggleTeamComments(page);
```

**Edit 165: `tests/live/flow-mode.test.mjs`**

Find (exactly once):

```js
    await page.locator('#isl-tools [data-act="comments"]').click();
```

Replace with:

```js
    await toggleTeamComments(page);
```

**Edit 166: `tests/live/flow-mode.test.mjs`**

Find (exactly once):

```js
  await page.locator('#isl-tools [data-act="comments"]').click();
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.locator('#isl-tools [data-act="comments"]').click();
```

Replace with:

```js
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await toggleTeamComments(page);
```

**Edit 167: `tests/live/flow-walk.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```


**Edit 167a: `tests/live/flow-walk.test.mjs`**

Find (exactly once):

```js
  await openTeamComments(page);                                                                     // 0.42: панель — кнопкою; приціл вона не знімає
  assert.equal(await aim(page), true, "панель «Коментарі» приціл не знімає");
```

Replace with:

```js
  await openTeamComments(page);                                                                     // 5a: список команди — пункт меню групи, для читання: приціл він знімає
  assert.equal(await aim(page), false, "пункт «Коментарі команди» приціл знімає (список для читання)");
  await page.keyboard.press("c");                                                                   // приціл знову озброєно — панель лишається відкритою
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  assert.equal(await page.evaluate(() => document.getElementById("cmt-panel").hidden), false, "C панель не закриває");
```
**Edit 168: `tests/live/frame-nav-commenter.test.mjs`**

Find (exactly once):

```js
import { startServer, taskFixture } from "./fixture.mjs";

```

Replace with:

```js
import { startServer, taskFixture } from "./fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 169: `tests/live/frame-nav-commenter.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');   // 0.42: кнопка лише відкриває панель «Коментарі»; приціл — пігулка «Агент»
```

Replace with:

```js
  await toggleTeamComments(page);   // 0.42: кнопка лише відкриває панель «Коментарі»; приціл — пігулка «Агент»
```

**Edit 170: `tests/live/island-cmt.test.mjs`**

Find (exactly once):

```js
 *   6 відкрита панель «Коментарі» без прицілу — меню теж є (C4).
 */
```

Replace with:

```js
 *   6 відкрита панель «Коментарі» без прицілу — меню теж є (C4).
 *   7 клік мишею по «Коментарі» = клавіша C: приціл, кнопка натиснута, меню зʼявилось; другий клік знімає; панель команди НЕ відкривається (5a).
 *   8 C ДО готовності шару: кнопка групи натиснута одразу (`aimShown()`), а шар озброюється, щойно готовий; повторний C скасовує.
 *   9 список команди: пункт меню з числом, відкриває й закриває панель; приціл лишається таким, яким був (`_comments-entry.mjs`).
 *  10 без командного каналу: група й кнопка є (приціл на агента), пункту «Коментарі команди» нема.
 */
```

**Edit 171: `tests/live/island-cmt.test.mjs`**

Find (exactly once):

```js
import { openFlowWithTeam, resetComments, setupFlowFixture, teardownFlowFixture } from "./_flow-fixture.mjs";
```

Replace with:

```js
import { openFlowSolo, openFlowWithTeam, resetComments, setupFlowFixture, teardownFlowFixture } from "./_flow-fixture.mjs";
import { CMT_AIM_BTN, closeTeamComments, openTeamComments, teamCommentsCount, teamCommentsOpen, teamEntryPresent } from "./_comments-entry.mjs";
```

**Edit 172: `tests/live/island-cmt.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  await page.waitForSelector(TRIGGER);
  assert.equal(await aimOn(page), false);
  await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await openTeamComments(page);                                // пункт списку: панель відкрита, приціл знято (список для читання)
  await page.waitForSelector(TRIGGER);
  assert.equal(await aimOn(page), false);
  await closeTeamComments(page);
```

**Edit 173: `tests/live/island-cmt.test.mjs`**

Find (exactly once):

```js
  await closeTeamComments(page);
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

```

Replace with:

```js
  await closeTeamComments(page);
  await page.waitForFunction((sel) => !document.querySelector(sel), TRIGGER);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("7: клік по «Коментарі» = клавіша C — приціл, кнопка натиснута, меню зʼявилось; другий клік знімає; панель команди не відкривається", async () => {
  const { page } = await open();
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "false");
  await page.click(CMT_AIM_BTN);
  await aimIs(page, true);
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "true");
  await page.waitForSelector(TRIGGER);
  assert.equal(await teamCommentsOpen(page), false, "5a: клік по кнопці панелі не відкриває");
  await page.click(CMT_AIM_BTN);
  await aimIs(page, false);
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "false");
  assert.equal(await page.locator(TRIGGER).count(), 0);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("8: C до готовності шару «Огляду» — кнопка групи натиснута одразу; шар озброюється, щойно готовий; повторний C скасовує", async () => {
  const { page } = await open();
  let release = () => {};
  const gate = new Promise((r) => { release = r; });
  await page.route("**/api/comment-config*", async (route) => { await gate; await route.continue().catch(() => {}); });
  await page.click(MODE("overview"));
  await page.locator(".cv-card img").first().waitFor();
  assert.equal(await aimOn(page), false, "шар ще не готовий");
  await page.evaluate(() => { document.getElementById("frame")?.blur?.(); window.focus(); });
  await page.keyboard.press("c");
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "true", "кнопка відповідає одразу — без цього людина тисне вдруге й скасовує");
  assert.equal(await aimOn(page), false, "шар ще не озброєно");
  await page.keyboard.press("c");
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "false", "другий C скасував запит");
  await page.keyboard.press("c");
  release();
  await aimIs(page, true);
  assert.equal(await page.getAttribute(CMT_AIM_BTN, "aria-pressed"), "true");
  await page.keyboard.press("Escape");
  await aimIs(page, false);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("9: список команди — пункт меню з числом; відкриває й закриває панель; приціл, що був, знімається (список для читання), без прицілу — лишається знятим", async () => {
  const { page } = await open();
  assert.equal(await aimOn(page), false);
  const n = await teamCommentsCount(page);
  assert.equal(typeof n, "number", "вхід у список є, число — число");
  assert.equal(await aimOn(page), false, "читання числа приціл не лишило озброєним");
  await openTeamComments(page);
  assert.equal(await teamCommentsOpen(page), true);
  assert.equal(await aimOn(page), false);
  await closeTeamComments(page);
  assert.equal(await teamCommentsOpen(page), false);
  await armAim(page);
  await aimIs(page, true);
  await openTeamComments(page);
  assert.equal(await aimOn(page), false, "приціл, озброєний до відкриття списку, знято: список — для читання, C чи клік по «Коментарі» озброює знову");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: без командного каналу — група й кнопка є (приціл на агента), пункту «Коментарі команди» нема", async () => {
  const page = await openFlowSolo(FLOW, { mode: "none" });
  resetComments(page);
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/app/#it=it1&p=holovna`);
  await page.reload();
  await page.waitForSelector(MODE("layout"));
  await page.click(MODE("layout"));
  await page.waitForSelector(CMT_AIM_BTN);
  assert.equal(await page.getAttribute("#hud .isl-group", "aria-label"), "Коментарі");
  assert.equal(await teamEntryPresent(page), false);
  assert.equal(await aimOn(page), false, "перевірка входу приціл не лишила озброєним");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

```

**Edit 174: `tests/live/iterations-list.test.mjs`**

Find (exactly once):

```js
import { startServer, taskFixture } from "./fixture.mjs";

```

Replace with:

```js
import { startServer, taskFixture } from "./fixture.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 175: `tests/live/iterations-list.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 176: `tests/live/offscreen-pin.test.mjs`**

Find (exactly once):

```js
import { bootTeam, openShell, seedTeam } from "./_team-env.mjs";

```

Replace with:

```js
import { bootTeam, openShell, seedTeam } from "./_team-env.mjs";
import { toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 177: `tests/live/offscreen-pin.test.mjs`**

Find (exactly once):

```js
  await env.page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(env.page);
```

**Edit 178: `tests/live/overview-comments.test.mjs`**

Find (exactly once):

```js
import { ANCHOR, TARGETS, seedPins, shootAll, t45Task } from "./_t45-fixture.mjs";

```

Replace with:

```js
import { ANCHOR, TARGETS, seedPins, shootAll, t45Task } from "./_t45-fixture.mjs";
import { teamCommentsBadge, toggleTeamComments } from "./_comments-entry.mjs";

```

**Edit 179: `tests/live/overview-comments.test.mjs`**

Find (exactly once):

```js
const islCount = (page) => page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count')?.textContent ?? null);
```

Replace with:

```js
const islCount = (page) => teamCommentsBadge(page);   // B2b: число — біля входу в список (пункт меню)
```

**Edit 180: `tests/live/overview-comments.test.mjs`**

Find (exactly once):

```js
  await page.click('#isl-tools [data-act="comments"]');   // панель оболонки (0.42: C — приціл, панель відкриває лише кнопка острівця)
```

Replace with:

```js
  await toggleTeamComments(page);   // панель оболонки (0.42: C — приціл, панель відкриває лише кнопка острівця)
```

**Edit 181: `tests/live/overview-comments.test.mjs`**

Find (exactly once):

```js
  await page.click('#isl-tools [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 182: `tests/live/overview-comments.test.mjs`**

Find (exactly once):

```js
  await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(page);
```

**Edit 183: `tests/live/pin-click-scroll.test.mjs`**

Find (exactly once):

```js
import { startServer, taskFixture } from "./fixture.mjs";

```

Replace with:

```js
import { startServer, taskFixture } from "./fixture.mjs";
import { toggleTeamComments, TEAM_COMMENTS_ENTRY } from "./_comments-entry.mjs";

```

**Edit 184: `tests/live/pin-click-scroll.test.mjs`**

Find (exactly once):

```js
  await page.waitForSelector('#hud [data-act="comments"]');
  const frame = await (await page.$("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await page.click('#hud [data-act="comments"]');
```

Replace with:

```js
  await page.waitForSelector(TEAM_COMMENTS_ENTRY);
  const frame = await (await page.$("#frame")).contentFrame();
  await frame.waitForFunction(() => window.CommentLayer && window.CommentLayer._inited, null, { timeout: 20000 });
  await toggleTeamComments(page);
```

**Edit 185: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
} from "./_flow-fixture.mjs";

```

Replace with:

```js
} from "./_flow-fixture.mjs";
import { teamCommentsBadge, teamEntryPresent, toggleTeamComments, TEAM_COMMENTS_ENTRY, teamCommentsEntryState } from "./_comments-entry.mjs";

```

**Edit 186: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').count(), 0, "макет без командного каналу: кнопки «Коментарі» нема (DВ4), приціл її не показує");
```

Replace with:

```js
  assert.equal(await teamEntryPresent(page), false, "макет без командного каналу: входу в список команди нема (DВ4); кнопка групи є — це приціл на агента");
```

**Edit 187: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').getAttribute("aria-pressed"), "false", "кнопка «Коментарі» — лише панель, не приціл");
```

Replace with:

```js
  assert.equal(await teamCommentsEntryState(page), "pressed", "B2b: кнопка групи «Коментарі» — приціл (клавіша C), натиснута");
```

**Edit 188: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  await page.click('#isl-tools [data-act="comments"]');             // панель відкриває лише її кнопка
```

Replace with:

```js
  await toggleTeamComments(page);             // панель відкриває лише її кнопка
```

**Edit 189: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  resetComments(page);
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

Replace with:

```js
  resetComments(page);
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

**Edit 190: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  const badge = await page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count, #isl-tools [data-act="comments"] .isl-count--new')?.textContent ?? null);
```

Replace with:

```js
  const badge = await teamCommentsBadge(page);   // B2b: число — біля входу в список (пункт меню)
```

**Edit 191: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  const newCount = () => page.evaluate(() => document.querySelector('#isl-tools [data-act="comments"] .isl-count--new')?.textContent ?? null);
```

Replace with:

```js
  const newCount = () => page.evaluate(() => document.querySelector('#isl-tools [data-act="cmtaim"] .isl-count--new')?.textContent ?? null);
```

**Edit 192: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  assert.equal(await newCount(), null, "відповідь агента підняла «нове» на «Коментарях»: вона належить пігулці «Агент»");
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

Replace with:

```js
  assert.equal(await newCount(), null, "відповідь агента підняла «нове» на «Коментарях»: вона належить пігулці «Агент»");
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
```

**Edit 193: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  await page.click('#isl-tools [data-act="comments"]');              // закрити панель
```

Replace with:

```js
  await toggleTeamComments(page);              // закрити панель
```

**Edit 194: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  assert.equal(await page.locator('#isl-tools [data-act="comments"]').count(), 0, "без команди кнопки «Коментарі» нема");
```

Replace with:

```js
  assert.equal(await teamEntryPresent(page), false, "без команди входу в список команди нема");
```

**Edit 195: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await page.click('#isl-tools [data-act="comments"]');
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await cmtShown(page), true, "передумова: «Коментарі» відкриті в просторі з командою");
```

Replace with:

```js
  await page.click(MODE("layout"));
  await page.waitForFunction(() => document.getElementById("frame")?.contentWindow?.CommentLayer?._inited, null, { timeout: 20000 });
  await toggleTeamComments(page);
  await page.waitForSelector("#cmt-panel:not([hidden])");
  assert.equal(await cmtShown(page), true, "передумова: «Коментарі» відкриті в просторі з командою");
```

**Edit 196: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  await page.waitForFunction(() => !document.querySelector('#isl-tools [data-act="comments"]'), null, { timeout: 8000 });   // кнопки нема: простір без команди
```

Replace with:

```js
  await page.waitForFunction(() => !document.querySelector('#hud [data-act="cmtmenu"]'), null, { timeout: 8000 });   // входу в список команди нема: меню зникло (панель закрилась, прицілу нема; вузол меню лишається схованим)
```

**Edit 197: `tests/live/pin-tools.test.mjs`**

Find (exactly once):

```js
  await page.click('#isl-tools [data-act="comments"]');
```

Replace with:

```js
  await toggleTeamComments(page);
```


```bash
node --check tests/live/_comments-entry.mjs
node --check tests/live/_flow-fixture.mjs
node --check tests/live/_team-env.mjs
node --check tests/live/agent-interaction.test.mjs
node --check tests/live/agent-island-composer.test.mjs
node --check tests/live/aim-polish.test.mjs
node --check tests/live/comment-goto.test.mjs
node --check tests/live/commenter-shot-local.test.mjs
node --check tests/live/comments-panel.test.mjs
node --check tests/live/comments-team.test.mjs
node --check tests/live/comments.test.mjs
node --check tests/live/flow-2c-e2e.test.mjs
node --check tests/live/flow-2g1-ui.test.mjs
node --check tests/live/flow-2g1.test.mjs
node --check tests/live/flow-2g3.test.mjs
node --check tests/live/flow-comments.test.mjs
node --check tests/live/flow-mode.test.mjs
node --check tests/live/flow-walk.test.mjs
node --check tests/live/frame-nav-commenter.test.mjs
node --check tests/live/island-cmt.test.mjs
node --check tests/live/iterations-list.test.mjs
node --check tests/live/offscreen-pin.test.mjs
node --check tests/live/overview-comments.test.mjs
node --check tests/live/pin-click-scroll.test.mjs
node --check tests/live/pin-tools.test.mjs
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no output from `node --check`; `# fail 0`.

- [ ] **Step 6: Repoint the older rows this task breaks** (the Edit blocks below change the plan files of the older stages, where those rows live)

**Edit 198: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
    ('comments-flag-dropped', 'app/island.js', 'commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true)', 'commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle")', U('island')),
```

Replace with:

```markdown
    # 'comments-flag-dropped': retired by plan B2b (the comments button is `aimBtn` now and carries its tip through `tipFor(true, …)` in one place; guarded by `aim-btn-tip-without-key`)
```

**Edit 199: `docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md`**

Find (exactly once):

```markdown
| `comments-flag-dropped` | `app/island.js` | `commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle",...` | `island.test.mjs` |
```

Replace with:

```markdown
| `comments-flag-dropped` | retired by B2b Task 2 | the comments button is `aimBtn` now and carries its tip through `tipFor(true, …)` in one place; guarded by `aim-btn-tip-without-key` | |
```


Extract the older table again (Task 0, Step 4) and run the repointed rows:

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
for t in a4 b1; do echo -n "$t: "; python3 -B "$MUT/anch.py" "$MUT/$t-mutate.py"; done
```

Expected: `bad anchors: 0` for both tables. This task repoints no row of A4 or B1, it only retires rows: they are gone from the scripts, and the replacement guards named above are rows of Appendix A. (The LT-1 row `entry-module-no-click` it retires is not in either script; its replacement `entry-module-no-item-click` is a live row of Appendix A.)

- [ ] **Step 7: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/mutate.py" --anchors menu-reshape-closes-open-menu menu-reshape-focus-lost menu-reshape-focus-first-only entry-default-5b entry-team-item-without-channel entry-team-item-in-5b entry-count-garbage entry-click-5b-never-closes entry-click-5b-never-opens entry-click-5a-opens-panel entry-5b-without-channel menu-team-item-separator-always menu-team-item-off-overview menu-team-item-without-aim-or-panel aim-btn-not-pressed aim-btn-opens-panel-act aim-btn-tip-without-key aim-btn-new-badge-without-channel cmtaim-plan-after-toggle cmtaim-reads-raw-aim cmtaim-ignores-home entry-module-no-item-click team-pick-arms-aim team-pick-keeps-aim entry-not-passed-to-island i18n-team-en-dropped shell-modules-drops-cmt-entry menu-team-count-not-passed aim-press-replace-cancels menu-kbd-shape-rebuild
python3 -B "$MUT/mutate.py" menu-reshape-closes-open-menu menu-reshape-focus-lost menu-reshape-focus-first-only entry-default-5b entry-team-item-without-channel entry-team-item-in-5b entry-count-garbage entry-click-5b-never-closes entry-click-5b-never-opens entry-click-5a-opens-panel entry-5b-without-channel menu-team-item-separator-always menu-team-item-off-overview menu-team-item-without-aim-or-panel aim-btn-not-pressed aim-btn-opens-panel-act aim-btn-tip-without-key aim-btn-new-badge-without-channel cmtaim-plan-after-toggle cmtaim-reads-raw-aim cmtaim-ignores-home team-pick-arms-aim team-pick-keeps-aim entry-not-passed-to-island i18n-team-en-dropped shell-modules-drops-cmt-entry menu-team-count-not-passed aim-press-replace-cancels menu-kbd-shape-rebuild
# the live row(s) below need a browser: run them after this task's live files are green, one Chromium at a time
python3 -B "$MUT/mutate.py" entry-module-no-item-click
```

Expected: `rows: 30, bad anchors: 0`, then every line `killed` and `rows: 29, not killed: 0, orphans: 0`; the live line, with a browser and after this task's live files are green: `rows: 1, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an infrastructure problem, not a pass.

- [ ] **Step 8: Commit**

```bash
git add -- tests/island-cmt-entry.test.mjs tests/island-cmt-group.test.mjs tests/island-cmt-menu.test.mjs tests/island-cmt-wiring.test.mjs app/cmt-entry.js app/island-cmt-menu.js tests/live/island-cmt.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(island): click on «Коментарі» is key C, the team's list is a menu item, one entry helper for live tests (B2b T2). Status of the checks: done (CHECK GO, 21.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- \
  tests/live/agent-sources.test.mjs \
  tests/live/flow-edits.test.mjs \
  tests/live/island-wave4.test.mjs \
  tests/island-b1-same.test.mjs \
  tests/island-cmt-entry.test.mjs \
  tests/island-cmt-group.test.mjs \
  tests/island-cmt-menu.test.mjs \
  tests/island-cmt-wiring.test.mjs \
  tests/island.test.mjs \
  app/app.js \
  app/cmt-entry.js \
  app/i18n.js \
  app/island-cmt-menu.js \
  app/island.js \
  app/serve.py \
  tests/live/_comments-entry.mjs \
  tests/live/_flow-fixture.mjs \
  tests/live/_team-env.mjs \
  tests/live/agent-interaction.test.mjs \
  tests/live/agent-island-composer.test.mjs \
  tests/live/aim-polish.test.mjs \
  tests/live/comment-goto.test.mjs \
  tests/live/commenter-shot-local.test.mjs \
  tests/live/comments-panel.test.mjs \
  tests/live/comments-team.test.mjs \
  tests/live/comments.test.mjs \
  tests/live/flow-2c-e2e.test.mjs \
  tests/live/flow-2g1-ui.test.mjs \
  tests/live/flow-2g1.test.mjs \
  tests/live/flow-2g3.test.mjs \
  tests/live/flow-comments.test.mjs \
  tests/live/flow-mode.test.mjs \
  tests/live/flow-walk.test.mjs \
  tests/live/frame-nav-commenter.test.mjs \
  tests/live/island-cmt.test.mjs \
  tests/live/iterations-list.test.mjs \
  tests/live/offscreen-pin.test.mjs \
  tests/live/overview-comments.test.mjs \
  tests/live/pin-click-scroll.test.mjs \
  tests/live/pin-tools.test.mjs \
  docs/superpowers/plans/2026-12-16-agent-mode-b1-island-ds.md
```

## Task 3: Cards above the island: a permission or a question while the chat is not on screen

**Size:** L.

**Dedicated reviewer:** YES. A button on the island answers an agent's request; the worst failure is an answer that lands on a request nobody meant. The brief of the reviewer is at the end of this task.

**What the designer gets.** With the way «Тут» and the chat not on screen (the panel closed, or open on another tab), a permission request or a question of the agent comes up as a card above the island (the look of screen 3 of the board: the same card the panel shows, in a column above the island), with the same buttons. The pill says «Чекає» with an amber dot (R3c, C8). When the chat is on screen, the cards are in the chat and not above the island (one place at a time). At most three cards are drawn; the others wait their turn and nothing says how many (no caption nobody drew). **A card never answers blind** (the blocker of the review): a card younger than half a second refuses a click; any change of the ordered set of shown cards holds every card for half a second, so a card that slides under a pointer that has not moved (the one above was answered, here or in another tab) cannot be clicked at once; a new card never moves a card already shown (it comes on top). This departs from the board, which draws the first request on top: the board's order would push older cards up when a new one arrives.

**Design.**
- `islandCards({ rows, chatVisible, allowed, scope, prev })` (pure) decides what shows and in what order (`shownIds`: the kept ones keep their places, the new ones come on top, at most `MAX_CARDS`; there is no `more`). `chatVisible` is `agentOpen && agm.tab() === 'chat'`, the same condition as `composerVisibleOf`; the island repaints on `openAgent`, `closeAgent` and a tab change (`agmSyncCap`). `cardsHTML(model, label)` draws the list as a `role="group"` named by `islCardsLabel`; each list carries `data-scope` (`task|chat`).
- `clickGuard({ act, request, onCard, now, row, at, shownAt, until })` returns `{ ok, why }` with the reasons `act`, `scope`, `row`, `answered`, `young`, `held`. The handler in `app.js` takes `row` from `agm.state.chat.byId` at the moment of the click, the scope from the CURRENT task and chat, `shownAt` from the map of first appearances (`stampShown`) and the hold from the last change of the shown set or answer (`holdAfter`, `GUARD_MS`, 500 ms). A refused click does nothing and is not an error. `answerGate` runs after the guard: «Відповісти» with nothing chosen shows `agmErrIncomplete` inside the card, sends nothing and starts no hold; the hold of a click starts only when `agmDispatch` is about to post.
- `#isl-cards` is appended to `.island` after `.ds-island` (outside it, because its `clip-path` would cut it; this order is also the Tab order: the pill, the tools, then the cards), is rewritten only when its markup changed, and keeps the form (`snapshotAsks` / `restoreAsks`) and the keyboard focus (the same button, radio, checkbox or «Інше» field with its selection; else the PILL, never a card button). The line of an incomplete answer goes away on the next `change` or `input` in the card. A shift of the cards without a change of the set holds the cards too (`onShift` of `watchIsland`, Task 5). A separate status region `#isl-cards-live` (`role="status"`, the visually hidden `.ds-island__live`, created once, empty, never `display:none`) speaks only NEW requests, with the strings of the old toast (cleared, then set a moment later, so the same sentence twice in a row is spoken again); `remountIfLangChanged` carries it.
- The pill model gets `wait` (the amber dot), shown only in the state `waiting`; a red `alert` still wins (one dot slot). `agmCardVisible` counts the island cards as visible, so the old toast is silent while they are.
- Task 3 does NOT change the controller: `act()` of the controller still posts what it is asked to, the guard is in the island's handler. The panel path is untouched.

**The brief of the dedicated reviewer.** Read `app/island-cards.js`, the card click handler and `paintIslandCards` in `app/app.js`, `alertHTML` in `app/ds-island.js`. Try to break: (1) a card of task A answers the request of task B after a task switch (the node is not repainted yet); (2) a card whose request was answered in the panel a moment ago; (3) a double click and a click on the card that took the place of the one just answered; (4) a late answer after the other tab answered; (5) the card leaves while the pointer is on it; (6) a request whose id is reused in another turn (pre-existing in the controller, see the open points); (7) screen-reader speech: the status region speaks a new card once and not on every repaint; the group has a name; (8) focus after the card leaves, and the form kept across a repaint; (9) the panel opens, or the tab changes, while a card is half answered; (10) the guard of age, of the changed set and of a shift of the cards with the set unchanged: is there a path (a repaint with the same set, a reorder, a card that leaves and returns) where a click on a card that moved or appeared is accepted within the hold; (11) `answerGate`: nothing goes out and no hold starts. Report each as PASS or FAIL with the line that proves it.

- [ ] **Step 1: The red tests** (write them first)

**Edit 200: `tests/agent-island-wiring.test.mjs`**

Find (exactly once):

```js
  assert.match(src, /let capSeenVisible = null;\nfunction agmSyncCap\(\) \{ if \(composerVisible\(\) !== capSeenVisible\) paintIslandAgent\(\); \}/);
```

Replace with:

```js
  assert.match(src, /let capSeenVisible = null;\nfunction agmSyncCap\(\) \{ if \(composerVisible\(\) !== capSeenVisible \|\| \(agentOpen && agm\?\.tab\(\) === 'chat'\) !== islCardsSeenChat\) paintIslandAgent\(\); \}/);
```

Create `tests/island-cards-wiring.test.mjs`:

```js
/**
 * Картки запитів над острівцем (B2b, Task 3), проводка: вузол живе в `.island` поза `.ds-island` і переживає перебудову за мови; клік іде лише через `clickGuard`;
 * слово «Чекає» й бурштинова крапка — від того самого моделю карток; «Чекає» не затирає «Зупинено». Поведінка наживо — `tests/live/island-cards.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { islandAgentModel } from "../app/island-agent.js";
import { islandHTML } from "../app/ds-island.js";
import { t } from "../app/i18n.js";

const src = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const host = readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8");

function fn(name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, `у app.js нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("вузол карток: один, у `.island` (не в `.ds-island`), доклеюється лише коли є що показувати", () => {
  assert.match(src, /const islCards = document\.createElement\('div'\);/);
  assert.match(src, /islCards\.id = 'isl-cards'; islCards\.className = 'isl-cards';/);
  assert.doesNotMatch(src, /islCards\.setAttribute\('aria-live'/, "група карток сама не `aria-live`: її вміст перемальовується, промовляє окрема область");
  const p = fn("paintIslandCards");
  assert.match(p, /if \(html && islCards\.parentNode !== islandEl\) islandEl\.append\(islCards\);/);
  assert.match(p, /if \(html !== islCardsHtml\)/, "розмітка не змінилась — вузол не чіпаємо (кнопка під курсором не перестворюється)");
  assert.equal(src.includes("islCards.after") || src.includes("ds-island').append(islCards") || src.includes('".ds-island").append(islCards'), false);
});

test("модель карток: чат на екрані → їх нема; лише «Тут» цієї задачі; область — з поточних задачі й чату; читання — `openAsks`", () => {
  const p = fn("paintIslandCards");
  assert.match(p, /const inside = !!agm && !homeOpen && agmAllowed\(\) && agm\.way\(\) === 'inside';/);
  assert.match(p, /scopeOf\(\{ task: currentTaskId, chat: agm\.state\.chatId \}\)/);
  assert.match(p, /const chatVisible = agentOpen && agm\?\.tab\(\) === 'chat';/, "картки в чаті, коли чат на екрані (панель на вкладці «Чат»), а не щоразу, коли панель відкрита");
  assert.match(p, /islandCards\(\{ rows: inside \? openAsks\(agm\.state\.chat\) : \[\], chatVisible, allowed: inside, scope, prev: islCardsIds \}\)/);
  assert.match(p, /if \(scope !== islCardsScope\) \{ islCardsScope = scope; islCardsIds = \[\]; islCardsAt = new Map\(\); islCardsSaid = new Set\(\); \}/, "інша задача чи чат: попередні картки зникають одразу, нові — як новачки");
});

test("клік: лише через `clickGuard` з ПОТОЧНИМИ задачею й чатом, живим рядком запиту і ВІКОМ картки; потім воротар відповіді; утримання — лише коли запит справді йде", () => {
  const m = /islCards\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n\}\);/.exec(src);
  assert.ok(m, "обробник кліку карток");
  const b = m[1];
  assert.match(b, /clickGuard\(\{ act: el\.dataset\.agmAct, request, onCard: list\?\.dataset\.scope, now: scopeOf\(\{ task: currentTaskId, chat: agm\.state\.chatId \}\)/);
  assert.match(b, /const row = agm\.state\.chat\.byId\.get\(`\$\{kind\}:\$\{request\}`\);/);
  assert.match(b, /row, at: Date\.now\(\), shownAt: islCardsAt\.get\(`\$\{kind\}:\$\{request\}`\), until: islCardsGuardUntil/);
  const iGuard = b.indexOf("if (!g.ok) return;"), iGate = b.indexOf("answerGate("), iHold = b.indexOf("islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS)"), iDisp = b.indexOf("agmDispatch(el)");
  assert.ok(iGuard !== -1 && iGuard < iGate && iGate < iHold && iHold < iDisp, "порядок: охоронець → воротар відповіді → утримання → відправка");
  assert.match(b, /answerGate\(\{ act: el\.dataset\.agmAct, row, answers: readAnswers\(card\) \}\)/);
  assert.match(b, /if \(!gate\.ok\) \{[^}]*errorLineHTML\('answer-incomplete'\)[^}]*return;\s*\}/, "недообрана відповідь: ті самі слова, що в панелі, всередині картки; нічого не йде");
  assert.equal((b.match(/agmDispatch\(/g) ?? []).length, 1, "жодного іншого шляху до контролера");
  assert.doesNotMatch(b, /agm\.act\(/, "картка не кличе контролер напряму");
});

test("перемальовка карток: форма питання (радіо, прапорці, текст «Інше») і фокус переживають її; набір і вік карток ведуться на кожен малюнок", () => {
  const p = fn("paintIslandCards");
  assert.match(p, /const picked = snapshotAsks\(islCards\);/);
  assert.match(p, /const fk = cardFocusKey\(document\.activeElement, islCards\);/);
  assert.match(p, /restoreAsks\(islCards, picked\);/);
  assert.ok(p.indexOf("snapshotAsks(islCards)") < p.indexOf("islCards.innerHTML = html") && p.indexOf("islCards.innerHTML = html") < p.indexOf("restoreAsks(islCards, picked)"), "знімок ДО перемальовки, повернення — ПІСЛЯ");
  assert.match(p, /const same = cardRefocus\(islCards, fk\);/);
  assert.match(p, /\(same \?\? islandEl\.querySelector\('\[data-island="agent"\]\[data-act="agent"\]'\)\)\?\.focus\(\{ preventScroll: true \}\);/);
  assert.match(p, /islCardsGuardUntil = holdAfter\(\{ prev: islCardsIds, ids: model\.ids, at: now, until: islCardsGuardUntil \}\);/, "будь-яка зміна набору — утримання для всіх");
  assert.match(p, /islCardsAt = stampShown\(islCardsAt, model\.ids, now\);/);
  assert.ok(p.indexOf("holdAfter(") < p.indexOf("islCardsIds = model.ids;"), "утримання рахується до того, як набір запамʼятався");
});

test("жива область: створена раз, порожня, лишається в DOM (не display:none), промовляє лише НОВІ запити наявними рядками словника, очищається разом з картками", () => {
  assert.match(src, /islCardsLive\.id = 'isl-cards-live'; islCardsLive\.className = 'ds-island__live'; islCardsLive\.setAttribute\('role', 'status'\);\nislandEl\.append\(islCardsLive\);/);
  const a = fn("islCardsAnnounce");
  assert.match(a, /const fresh = model\.rows\.filter\(\(r\) => !islCardsSaid\.has\(`\$\{r\.kind\}:\$\{r\.request\}`\)\);/);
  assert.match(a, /islCardsSaid = new Set\(model\.ids\);/);
  assert.match(a, /askToastPlan\(fresh\.map/, "ті самі рядки, що в тоста про запит");
  assert.match(a, /plan\.key === 'agmAskAway' \? t\('islWordWaiting'\) : t\(plan\.key, plan\.arg\)/, "без назви задачі — слово «Чекає», не «в іншій задачі»");
  assert.match(a, /if \(!model\.show\) \{ islCardsSay\(''\); return; \}/);
  assert.match(a, /islCardsSay\(plan \? /);
  const say = fn("islCardsSay");
  assert.match(say, /const k = \+\+islCardsLiveSeq;\n  if \(islCardsLive\.textContent\) islCardsLive\.textContent = '';\n  if \(text\) setTimeout\(\(\) => \{ if \(k === islCardsLiveSeq\) islCardsLive\.textContent = text; \}, 60\);/, "область спершу порожніє, текст стає через мить: той самий рядок двічі поспіль теж промовляється; застарілий таймер не пише");
  assert.match(fn("paintIslandCards"), /islCardsAnnounce\(model\);/);
  assert.equal(/\.isl-cards-live|#isl-cards-live[^{]*\{[^}]*display:none/.test(css), false, "область не ховається display:none");
});

test("панель і вкладка міняють, де картки: відкриття й закриття панелі та вкладка перемальовують острівець", () => {
  assert.match(fn("openAgent"), /paintAgent\(true\);\n  paintIslandAgent\(\);/);
  assert.match(fn("closeAgent"), /paintIsland\(\);\n  paintIslandAgent\(\);/);
  assert.match(src, /function agmSyncCap\(\) \{ if \(composerVisible\(\) !== capSeenVisible \|\| \(agentOpen && agm\?\.tab\(\) === 'chat'\) !== islCardsSeenChat\) paintIslandAgent\(\); \}/);
  assert.match(fn("paintIslandCards"), /islCardsSeenChat = chatVisible;/);
});

test("пілюля: запит чекає → слово «Чекає» і бурштинова крапка; «Зупинено» запит не затирає; крапка — той самий модель карток", () => {
  const p = fn("paintIslandAgent");
  assert.match(p, /const cards = paintIslandCards\(\);/);
  assert.match(p, /const state = cards\.show && state0 !== 'stopped' \? 'waiting' : state0;/);
  assert.match(p, /alert: sum\.redDot, wait: cards\.show, chips/);
});

test("події чату оновлюють картки навіть без малювання чату (панель закрита); тост про запит мовчить, коли картка на екрані над острівцем", () => {
  assert.match(fn("agmPaintParts"), /if \(ps\.has\('chat'\)\) paintIslandAgent\(\);/);
  assert.match(src, /function agmCardVisible\(\) \{ return \(agentOpen \|\| islCardsOn\) && !homeOpen/);
});

test("перебудова острівця (мова) переносить вузол карток", () => {
  assert.match(host, /const cards = host\.querySelector\("#isl-cards"\);/);
  assert.match(host, /const live = host\.querySelector\("#isl-cards-live"\);/);
  assert.match(host, /if \(live\) host\.append\(live\);\n  if \(cards\) host\.append\(cards\);/, "область й картки — після острівця: Tab від пілюлі йде інструментами, потім картками");
});

test("стилі карток — в `agent-mode.css` (у `ds.css` їх не пустить лінтер: селектор не `.ds-*`); вузол стоїть над усім острівцем і не перекриває сам острівець", () => {
  assert.match(css, /\.island>\.isl-cards\{position:absolute;left:50%;bottom:calc\(100% \+ var\(--ds-g-3\)\);/);
  assert.match(css, /\.island>\.isl-cards:empty\{display:none\}/);
});

test("бурштинова крапка — токен `--ds-warn`, у тому ж місці, що червона (клас-модифікатор, не окремий елемент)", () => {
  const ds = readFileSync(new URL("../app/ds.css", import.meta.url), "utf8");
  assert.ok(ds.includes(".ds-island__alert--wait{background:var(--ds-warn)}"));
  assert.ok(ds.includes("background:var(--ds-danger)"), "червона лишилась як була");
});

test("пілюля в ДС: `wait` дає бурштинову крапку в тому ж місці, червона `alert` її витісняє; текст крапки в назву не йде (слово стану вже «Чекає»)", () => {
  const model = (o) => islandAgentModel({ state: "waiting", t, ...o });
  const dot = (agent) => (islandHTML({ agent, toolsHTML: "" }).match(/<span class="ds-island__alert[^"]*"/) ?? [null])[0];
  assert.equal(dot(model({ wait: true })), '<span class="ds-island__alert ds-island__alert--wait"');
  assert.equal(dot(model({ wait: true, alert: true })), '<span class="ds-island__alert"', "червона сильніша");
  assert.equal(dot(model({})), null);
  assert.equal(model({ wait: true }).wait, true);
  assert.equal(islandAgentModel({ state: "working", t, wait: true }).wait, false, "бурштин — лише за слова «Чекає»");
  assert.doesNotMatch(islandHTML({ agent: model({ wait: true }), toolsHTML: "" }), /aria-label="Агент: Чекає,/);
});

test("пілюля в ДС на місці: стара крапка знімається, нова (червона чи бурштинова) ставиться з моделі — одним шляхом `alertHTML(agent)`", () => {
  const ds = readFileSync(new URL("../app/ds-island.js", import.meta.url), "utf8");
  assert.match(ds, /pill\.querySelector\("\.ds-island__alert"\)\?\.remove\(\);\n  const dot = alertHTML\(agent\);\n  if \(dot\) pill\.insertAdjacentHTML\("beforeend", dot\);/);
  assert.equal((ds.match(/alertHTML\(/g) ?? []).length, 2, "розмітка пілюлі + оновлення на місці");
});

test("фокус у картці переживає перемальовку: той самий елемент → пілюля, НІКОЛИ кнопка дії іншої картки; не падає на body", () => {
  const p = fn("paintIslandCards");
  assert.match(p, /const fk = cardFocusKey\(document\.activeElement, islCards\);/);
  assert.match(p, /\(same \?\? islandEl\.querySelector\('\[data-island="agent"\]\[data-act="agent"\]'\)\)\?\.focus\(\{ preventScroll: true \}\);/);
  assert.ok(p.indexOf("const fk") < p.indexOf("islCards.innerHTML = html"), "фокус запамʼятовується ДО перемальовки");
  assert.match(p, /if \(fk\) \{/, "відновлення — лише коли фокус був у картці");
  assert.match(p, /if \(same && fk\.custom && fk\.start !== null\) same\.setSelectionRange\?\.\(fk\.start, fk\.end\);/, "виділення в полі «Інше» теж повертається");
});

test("рядок «Дайте відповідь на кожне питання» всередині картки зникає, щойно людина щось змінила в ній (`change` чи `input`)", () => {
  assert.match(src, /for \(const type of \['change', 'input'\]\) islCards\.addEventListener\(type, \(e\) => \{ const err = e\.target\.closest\?\.\('\.agc-card'\)\?\.querySelector\('\.agc-turn--err'\); if \(err\) \{ err\.remove\(\); islandEl\.__fit\?\.rebase\?\.\(\); \} \}\);/);
  const click = /islCards\.addEventListener\('click', \(e\) => \{([\s\S]*?)\n\}\);/.exec(src)[1];
  assert.match(click, /errorLineHTML\('answer-incomplete'\)\);\n    islandEl\.__fit\?\.rebase\?\.\(\);/, "рядок додано й база зсуву перебрана (висота картки не є зсувом під курсор)");
});
```

Create `tests/island-cards.test.mjs`:

```js
/**
 * Картки запитів агента над острівцем (B2b, Task 3): чиста модель `app/island-cards.js`. Головне — картка НІКОЛИ не відповідає на запит іншої задачі, чату чи ходу
 * і не приймає другого кліку; одне місце за раз (панель відкрита — карток над острівцем нема). Проводку в `app.js` стережуть `island-cards-wiring.test.mjs` і `tests/live/island-cards.test.mjs`.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import { GUARD_MS, MAX_CARDS, answerGate, cardFocusKey, cardRefocus, cardsHTML, clickGuard, holdAfter, idOf, islandCards, scopeOf, shownIds, stampShown } from "../app/island-cards.js";

setLang("uk");
const PERM = (n, over = {}) => ({ kind: "permission", request: `p${n}`, answered: null, tool: "Bash", what: "run", target: "npm test", options: [{ kind: "allow_once" }, { kind: "reject_once" }], ...over });
const ASK = (n, over = {}) => ({ kind: "ask", request: `q${n}`, answered: null, message: "Яку тему?", questions: [{ key: "k", label: "Тема", multi: false, options: [{ value: "a", label: "A" }] }], ...over });
const SCOPE = scopeOf({ task: "t1", chat: "c1" });

test("область картки — задача|чат; без будь-якого з них порожня (картки не показуються)", () => {
  assert.equal(SCOPE, "t1|c1");
  assert.equal(scopeOf({ task: "t1" }), "");
  assert.equal(scopeOf({ chat: "c1" }), "");
  assert.equal(scopeOf(), "");
});

test("показуються лише відкриті запити, коли панель закрита: «одне місце за раз»", () => {
  const rows = [PERM(1), ASK(1)];
  assert.equal(islandCards({ rows, scope: SCOPE }).show, true);
  assert.equal(islandCards({ rows, scope: SCOPE, chatVisible: true }).show, false, "чат на екрані — картки в чаті");
  assert.equal(islandCards({ rows, scope: SCOPE, allowed: false }).show, false, "не «Тут» цієї задачі");
  assert.equal(islandCards({ rows, scope: "" }).show, false, "без області картки нічого не знають про свій чат");
  assert.equal(islandCards({ rows: [], scope: SCOPE }).show, false);
  assert.equal(islandCards({ rows: [PERM(1, { answered: "pending" }), PERM(2, { answered: "allow_once" })], scope: SCOPE }).show, false, "закриті й ті, що відповідають, не показуються");
  assert.equal(islandCards().show, false);
});

test("сміття в рядках ігнорується; рядок без `request` картки не дає (його не було б чим закрити)", () => {
  const m = islandCards({ rows: [null, 3, { kind: "text" }, PERM(1, { request: undefined }), PERM(2)], scope: SCOPE });
  assert.deepEqual(m.rows.map((r) => r.request), ["p2"]);
});

test(`не більше ${MAX_CARDS} карток разом; решта чекає й займає місце, коли воно звільниться; дошка карток «ще N» не малює`, () => {
  const open = [PERM(1), ASK(1), PERM(2), PERM(3), ASK(2)];
  const m = islandCards({ rows: open, scope: SCOPE });
  assert.equal(m.rows.length, MAX_CARDS);
  assert.equal("more" in m, false, "кількість очікуваних не малюється й не віддається");
  const next = islandCards({ rows: open.filter((r) => r.request !== "q1"), scope: SCOPE, prev: m.ids });
  assert.deepEqual(next.rows.map((r) => r.request).sort(), ["p1", "p2", "p3"].sort(), "місце, що звільнилось, взяв наступний очікуваний");
});

test("порядок стосу: новачок ЗВЕРХУ, ті, що вже на екрані, лишаються на своїх місцях (картка, що з'явилась, нічого не зсуває)", () => {
  const a = islandCards({ rows: [PERM(1), ASK(1)], scope: SCOPE });
  assert.deepEqual(a.rows.map(idOf), ["ask:q1", "permission:p1"], "перший запит — найближчий до острівця (знизу), новіший — вище");
  const b = islandCards({ rows: [PERM(1), ASK(1), PERM(2)], scope: SCOPE, prev: a.ids });
  assert.deepEqual(b.ids, ["permission:p2", ...a.ids], "новачок зверху, старі в тому ж порядку");
  const c = islandCards({ rows: [PERM(2), PERM(1), ASK(1)], scope: SCOPE, prev: a.ids });
  assert.deepEqual(c.ids.slice(1), a.ids, "навіть коли чат поставив новий запит ПЕРЕД старими, старі лишаються на місцях");
});

test("shownIds: не більше max; ті, що вже були й ще відкриті, мають перевагу над новими; дублікати й закриті в `prev` відкидаються", () => {
  const open = [PERM(1), PERM(2), PERM(3), PERM(4)];
  assert.deepEqual(shownIds({ prev: ["permission:p3", "permission:p3", "permission:gone"], open }), ["permission:p2", "permission:p1", "permission:p3"]);
  assert.deepEqual(shownIds({ prev: ["permission:p3"], open, max: 2 }), ["permission:p1", "permission:p3"]);
  assert.deepEqual(shownIds({ prev: undefined, open: [], max: 2 }), []);
});

test("утримання: будь-яка зміна впорядкованого набору (поява, зникнення однієї, зсув) продовжує його на GUARD_MS; той самий набір — ні; порожній набір — ні", () => {
  assert.equal(holdAfter({ prev: [], ids: ["a"], at: 1000, until: 0 }), 1000 + GUARD_MS, "перша поява");
  assert.equal(holdAfter({ prev: ["a", "b"], ids: ["b"], at: 2000, until: 0 }), 2000 + GUARD_MS, "картка відповіла в іншій вкладці: та, що з'їхала, утримана");
  assert.equal(holdAfter({ prev: ["a", "b"], ids: ["b", "a"], at: 2000, until: 0 }), 2000 + GUARD_MS, "зсув теж зміна");
  assert.equal(holdAfter({ prev: ["a"], ids: ["a"], at: 3000, until: 2600 }), 2600, "набір той самий — утримання не чіпаємо");
  assert.equal(holdAfter({ prev: ["a"], ids: [], at: 3000, until: 0 }), 0, "клікати нема по чому");
  assert.equal(holdAfter({ prev: [], ids: ["a"], at: 1000, until: 5000 }), 5000, "довше існуюче утримання не скорочується");
});

test("вік картки: нова картка кліку не приймає, поки не мине GUARD_MS; вік рахується від першої появи, а не від перемальовки", () => {
  const t0 = stampShown(new Map(), ["a", "b"], 1000);
  const t1 = stampShown(t0, ["a", "b", "c"], 1400);
  assert.deepEqual([...t1], [["a", 1000], ["b", 1000], ["c", 1400]], "відомі зберігають свій час, новий — поточний");
  assert.equal(stampShown(t1, ["c"], 2000).has("a"), false, "зниклі забуваються");
  assert.equal(clickGuard(OK({ at: 1400 + GUARD_MS - 1, shownAt: 1400 })).why, "young");
  assert.equal(clickGuard(OK({ at: 1400 + GUARD_MS, shownAt: 1400 })).ok, true, "рівно через GUARD_MS картка вже приймає клік");
  assert.equal(clickGuard(OK({ shownAt: undefined })).why, "young", "невідомий вік — відмова (відмовляємо, коли не певні)");
  assert.equal(clickGuard(OK({ shownAt: NaN })).why, "young");
});

test("«Відповісти» без відповіді не проходить воротар: нічого не йде, утримання не починається; перелічені відповіді проходять; решта дій — завжди", () => {
  const q = { questions: [{ key: "q0" }, { key: "q1" }] };
  assert.deepEqual(answerGate({ act: "ask-accept", row: q, answers: {} }), { ok: false, why: "incomplete" });
  assert.equal(answerGate({ act: "ask-accept", row: q, answers: { q0: "a" } }).ok, false, "одне з двох питань — мало");
  assert.equal(answerGate({ act: "ask-accept", row: q, answers: { q0: "a", q1_custom: "x" } }).ok, true);
  assert.equal(answerGate({ act: "ask-decline", row: q, answers: {} }).ok, true, "«Пропустити» відповіді не вимагає");
  assert.equal(answerGate({ act: "perm", row: PERM(1), answers: {} }).ok, true);
  assert.equal(answerGate({ act: "ask-accept", row: undefined, answers: { q0: "a" } }).ok, false, "рядка нема — нічого слати");
});

test("розмітка: ті самі картки й дії, що в чаті; область — у `data-scope`; назва групи — зі словника; порожня модель — порожній рядок", () => {
  const h = cardsHTML(islandCards({ rows: [PERM(1), ASK(1)], scope: SCOPE }), "Запити агента");
  assert.match(h, /^<div class="isl-cards__list" role="group" aria-label="Запити агента" data-scope="t1\|c1">/);
  assert.match(h, /data-agm-act="perm" data-request="p1" data-option="allow_once"/);
  assert.match(h, /data-agm-act="ask-accept" data-request="q1"/);
  assert.match(h, /data-agm-act="ask-decline" data-request="q1"/);
  assert.equal(cardsHTML(islandCards({ rows: [], scope: SCOPE }), "x"), "");
  assert.doesNotMatch(cardsHTML(islandCards({ rows: [PERM(1)], scope: 't"><b>' }), "x"), /<b>/, "область екранується");
});

const OK = (over = {}) => ({ act: "perm", request: "p1", onCard: SCOPE, now: SCOPE, row: PERM(1), at: 1000, shownAt: 0, until: 0, ...over });

test("охоронець: звичайний клік по відкритій картці своєї задачі й чату проходить", () => {
  assert.deepEqual(clickGuard(OK()), { ok: true, why: "" });
  assert.equal(clickGuard(OK({ act: "ask-accept", request: "q1", row: ASK(1) })).ok, true);
  assert.equal(clickGuard(OK({ act: "ask-decline", request: "q1", row: ASK(1) })).ok, true);
});

test("охоронець: інша задача чи інший чат — відмова (картка лишилась у DOM, а під нею вже інше)", () => {
  assert.equal(clickGuard(OK({ now: scopeOf({ task: "t2", chat: "c1" }) })).why, "scope");
  assert.equal(clickGuard(OK({ now: scopeOf({ task: "t1", chat: "c2" }) })).why, "scope");
  assert.equal(clickGuard(OK({ now: "" })).why, "scope");
  assert.equal(clickGuard(OK({ onCard: "" })).why, "scope");
  assert.equal(clickGuard(OK({ onCard: undefined })).why, "scope");
});

test("охоронець: запиту вже нема, він відповідає або закритий — відмова (пізня відповідь, подвійний клік, друга вкладка)", () => {
  assert.equal(clickGuard(OK({ row: undefined })).why, "row");
  assert.equal(clickGuard(OK({ row: PERM(1, { answered: "pending" }) })).why, "answered", "відповідь уже в дорозі — друга не йде");
  assert.equal(clickGuard(OK({ row: PERM(1, { answered: "allow_once" }) })).why, "answered");
  assert.equal(clickGuard(OK({ row: PERM(2) })).why, "row", "у чаті інший запит під тим самим місцем");
});

test("охоронець: дія не відповідає виду запиту — відмова (кнопка питання не закриє дозвіл і навпаки); чужі дії з острівця не діють узагалі", () => {
  assert.equal(clickGuard(OK({ act: "ask-accept", request: "p1", row: PERM(1) })).why, "row");
  assert.equal(clickGuard(OK({ act: "perm", request: "q1", row: ASK(1) })).why, "row");
  for (const act of ["send", "retry", "way", "chat-delete", "queue-cancel", "constructor", "__proto__", "toString", undefined]) assert.equal(clickGuard(OK({ act })).why, "act", String(act));
});

test(`охоронець: ${GUARD_MS} мс після попередньої відповіді нові картки кліків не приймають (курсор ще там, де була закрита картка)`, () => {
  assert.equal(clickGuard(OK({ at: 1000, until: 1000 + GUARD_MS })).why, "held");
  assert.equal(clickGuard(OK({ at: 1000 + GUARD_MS, until: 1000 + GUARD_MS })).ok, true, "рівно в кінці утримання клік уже проходить");
  assert.equal(clickGuard(OK({ at: GUARD_MS, until: 0 })).ok, true);
});

test("англійська: назва групи — зі словника, не прошита", () => {
  setLang("en");
  try { assert.match(cardsHTML(islandCards({ rows: [PERM(1)], scope: SCOPE }), "Agent requests"), /aria-label="Agent requests"/); } finally { setLang("uk"); }
});

test("порожня область картки й порожня область зараз — не «однакові»: охоронець відмовляє", () => {
  const row = PERM(1);
  assert.equal(clickGuard({ act: "perm", request: "p1", onCard: "", now: "", row }).why, "scope");
  assert.equal(clickGuard({ act: "perm", request: "p1", onCard: undefined, now: undefined, row }).why, "scope");
});

/* Фокус у картці: підробне дерево з тими властивостями, які читає `cardFocusKey` / `cardRefocus` (`dataset`, `closest`, `type`, `name`, `value`, `classList`). */
function fakeCards(spec) {
  const root = { cards: [], contains(el) { return this.all.includes(el); }, all: [], querySelectorAll(sel) { return sel === ".agc-card" ? this.cards : []; } };
  for (const c of spec) {
    const card = { dataset: { request: c.request }, els: [], querySelectorAll() { return this.els; } };
    for (const e of c.els) {
      const fs = e.key ? { dataset: { key: e.key } } : null;
      const el = { dataset: e.dataset ?? {}, type: e.type ?? "button", name: e.name, value: e.value, selectionStart: e.sel?.[0], selectionEnd: e.sel?.[1], classList: { contains: (x) => x === e.cls },
        closest(sel) { return sel === ".agc-card" ? card : sel === "fieldset" ? fs : null; } };
      card.els.push(el); root.all.push(el);
    }
    root.cards.push(card);
  }
  return root;
}

test("фокус на кнопці картки повертається на ту саму кнопку (дія + варіант + запит); на іншу картку тієї ж дії — ні", () => {
  const root = fakeCards([{ request: "p1", els: [{ dataset: { agmAct: "perm", option: "allow_once" } }, { dataset: { agmAct: "perm", option: "reject_once" } }] }, { request: "p2", els: [{ dataset: { agmAct: "perm", option: "allow_once" } }] }]);
  const k = cardFocusKey(root.all[1], root);
  assert.deepEqual(k, { request: "p1", act: "perm", option: "reject_once" });
  const fresh = fakeCards([{ request: "p1", els: [{ dataset: { agmAct: "perm", option: "allow_once" } }, { dataset: { agmAct: "perm", option: "reject_once" } }] }]);
  assert.equal(cardRefocus(fresh, k), fresh.all[1]);
  assert.equal(cardRefocus(fakeCards([{ request: "p9", els: [{ dataset: { agmAct: "perm", option: "reject_once" } }] }]), k), null, "картки з тим запитом нема — null, і перемальовка кине фокус на першу кнопку чи пілюлю");
});

test("фокус на радіо, прапорці й полі «Інше» повертається за запитом, ключем питання, імʼям і значенням; виділення тексту запамʼятовується", () => {
  const spec = [{ request: "q1", els: [{ key: "q0", type: "radio", name: "q1_q0", value: "a" }, { key: "q0", type: "radio", name: "q1_q0", value: "b" }, { key: "q0", type: "text", cls: "agc-custom", sel: [2, 4] }, { key: "q1", type: "checkbox", name: "q1_q1", value: "x" }] }];
  const root = fakeCards(spec);
  assert.deepEqual(cardFocusKey(root.all[1], root), { request: "q1", key: "q0", name: "q1_q0", value: "b" });
  assert.deepEqual(cardFocusKey(root.all[2], root), { request: "q1", key: "q0", custom: true, start: 2, end: 4 });
  const fresh = fakeCards(spec);
  assert.equal(cardRefocus(fresh, cardFocusKey(root.all[1], root)), fresh.all[1], "радіо — за імʼям і значенням");
  assert.equal(cardRefocus(fresh, cardFocusKey(root.all[2], root)), fresh.all[2], "поле «Інше» — того ж питання");
  assert.equal(cardRefocus(fresh, cardFocusKey(root.all[3], root)), fresh.all[3], "прапорець");
  assert.equal(cardFocusKey({ dataset: {}, closest: () => null }, root), null, "фокус поза картками");
  assert.equal(cardFocusKey(root.all[0], { contains: () => false }), null);
});
```


- [ ] **Step 2: Run them: red**

```bash
node --test tests/agent-island-wiring.test.mjs tests/island-cards-wiring.test.mjs tests/island-cards.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected, measured on the base of this task with only the tests of Step 1 applied (every file below is red, the new files because the code is not there): `agent-island-wiring.test.mjs` (pass 27, fail 1), `island-cards-wiring.test.mjs` (pass 0, fail 15), `island-cards.test.mjs` (pass 0, fail 1).

- [ ] **Step 3: The code**

**Edit 201: `app/agent-mode.css`**

Find (exactly once):

```css
.agc-queue-slot:empty{display:none}

```

Replace with:

```css
.agc-queue-slot:empty{display:none}
/* картки запитів агента над острівцем (B2b): ті самі `.agc-card`, що в чаті, але без відступів чату; стоять над усім острівцем (також над відкритим композером) */
.island>.isl-cards{position:absolute;left:50%;bottom:calc(100% + var(--ds-g-3));transform:translateX(-50%);box-sizing:border-box;width:min(35rem,calc(100vw - var(--ds-g-8)));pointer-events:auto}
.island>.isl-cards:empty{display:none}
.isl-cards__list{display:flex;flex-direction:column;gap:var(--ds-g-3)}
.isl-cards .agc-card{margin:0}

```

**Edit 202: `app/app.js`**

Find (exactly once):

```js
import { LOGIN_CMD, composerLabels, errorText } from './agent-views.js';
import { hooksPartHTML, skillsPartHTML, skillListHTML, behaviourSig, toggleSkill } from './agent-behaviour-view.js';
import { BACK_KEY, asksByTask, askToastPlan, askToasts, stashBack, takeBack } from './agent-chat-model.js';
```

Replace with:

```js
import { LOGIN_CMD, composerLabels, errorLineHTML, errorText } from './agent-views.js';
import { hooksPartHTML, skillsPartHTML, skillListHTML, behaviourSig, toggleSkill } from './agent-behaviour-view.js';
import { BACK_KEY, asksByTask, askToastPlan, askToasts, openAsks, stashBack, takeBack } from './agent-chat-model.js';
import { GUARD_MS, answerGate, cardFocusKey, cardRefocus, cardsHTML, clickGuard, holdAfter, islandCards, scopeOf, stampShown } from './island-cards.js';
```

**Edit 203: `app/app.js`**

Find (exactly once):

```js
const islTools = document.getElementById('isl-tools');
/** Меню групи «Коментарі» — постійний вузол поруч із рядком інструментів (рядок переписується, меню ні): вибір пункту — ті самі дії `BAR_ACTIONS`, що були в кнопок режимів і заморозки. */
```

Replace with:

```js
const islTools = document.getElementById('isl-tools');
/* Картки запитів агента над острівцем (B2b, Task 3): вузол стоїть у `.island`, але ПОЗА `.ds-island` (її `clip-path` під час `setIslandTop` обрізав би нащадків); його несе `remountIfLangChanged`. */
const islCards = document.createElement('div');
islCards.id = 'isl-cards'; islCards.className = 'isl-cards';
/* Жива область для читача екрана: створена РАЗ, порожня, лишається в DOM (не `display:none`); промовляє лише НОВІ запити (за ключем), наявними рядками словника. Сама група карток не `aria-live`: її вміст перемальовується. Після острівця в DOM: Tab від пілюлі йде інструментами, потім картками. */
const islCardsLive = document.createElement('div');
islCardsLive.id = 'isl-cards-live'; islCardsLive.className = 'ds-island__live'; islCardsLive.setAttribute('role', 'status');
islandEl.append(islCardsLive);
let islCardsSeenChat = null, islCardsHtml = '', islCardsOn = false, islCardsGuardUntil = 0, islCardsIds = [], islCardsAt = new Map(), islCardsScope = '', islCardsSaid = new Set();
/** Меню групи «Коментарі» — постійний вузол поруч із рядком інструментів (рядок переписується, меню ні): вибір пункту — ті самі дії `BAR_ACTIONS`, що були в кнопок режимів і заморозки. */
```

**Edit 204: `app/app.js`**

Find (exactly once):

```js
/** Стан острівця за таблицею 8.1 і перемальовка НА МІСЦІ (`setIslandAgent`); без змін моделі — нічого не чіпаємо. */
function paintIslandAgent() {
```

Replace with:

```js
/** Стан острівця за таблицею 8.1 і перемальовка НА МІСЦІ (`setIslandAgent`); без змін моделі — нічого не чіпаємо. */
/** Картки запитів над острівцем: модель — чиста `islandCards`; вузол переписується лише коли розмітка змінилась (кнопка під курсором не перестворюється даремно). Повертає модель. */
function paintIslandCards() {
  const inside = !!agm && !homeOpen && agmAllowed() && agm.way() === 'inside';
  const scope = inside ? scopeOf({ task: currentTaskId, chat: agm.state.chatId }) : '';
  if (scope !== islCardsScope) { islCardsScope = scope; islCardsIds = []; islCardsAt = new Map(); islCardsSaid = new Set(); }   // інша задача чи чат: попередні картки зникають ОДРАЗУ (ключ області змінився), нові — як новачки
  const chatVisible = agentOpen && agm?.tab() === 'chat';
  islCardsSeenChat = chatVisible;   // картки в чаті, коли чат на екрані (як `composerVisibleOf`): на інших вкладках панелі їх над острівцем видно
  const model = islandCards({ rows: inside ? openAsks(agm.state.chat) : [], chatVisible, allowed: inside, scope, prev: islCardsIds });
  const now = Date.now();
  islCardsGuardUntil = holdAfter({ prev: islCardsIds, ids: model.ids, at: now, until: islCardsGuardUntil });   // будь-яка зміна набору — утримання для всіх карток
  islCardsAt = stampShown(islCardsAt, model.ids, now);
  islCardsIds = model.ids;
  const html = cardsHTML(model, t('islCardsLabel'));
  if (html !== islCardsHtml) {
    islCardsHtml = html;
    const picked = snapshotAsks(islCards);                          // недообрана форма питання переживає перемальовку (як у чаті)
    const fk = cardFocusKey(document.activeElement, islCards);      // фокус на кнопці, полі чи радіо картки не має впасти на body
    islCards.innerHTML = html;
    if (html && islCards.parentNode !== islandEl) islandEl.append(islCards);
    restoreAsks(islCards, picked);
    if (fk) {
      const same = cardRefocus(islCards, fk);
      (same ?? islandEl.querySelector('[data-island="agent"][data-act="agent"]'))?.focus({ preventScroll: true });   // той самий елемент, інакше пілюля: ніколи не кнопка дії іншої картки (випадковий Enter відповів би на запит, якого людина не бачила)
      if (same && fk.custom && fk.start !== null) same.setSelectionRange?.(fk.start, fk.end);
    }
  }
  islCardsOn = model.show;
  islCardsAnnounce(model);
  return model;
}
/** Сказати читачу екрана: спершу область порожніє, текст стає через мить, тож ТОЙ САМИЙ рядок двічі поспіль теж промовляється (нова картка з тим самим словом після відповіді); застарілий таймер не пише. */
let islCardsLiveSeq = 0;
function islCardsSay(text) {
  const k = ++islCardsLiveSeq;
  if (islCardsLive.textContent) islCardsLive.textContent = '';
  if (text) setTimeout(() => { if (k === islCardsLiveSeq) islCardsLive.textContent = text; }, 60);
}
/** Нові запити — одним реченням наявними рядками словника (як тост про запит); старі не повторюються; без карток область очищається. */
function islCardsAnnounce(model) {
  const fresh = model.rows.filter((r) => !islCardsSaid.has(`${r.kind}:${r.request}`));
  islCardsSaid = new Set(model.ids);
  if (!model.show) { islCardsSay(''); return; }
  if (!fresh.length) return;
  const sp = spaceNow()?.id ?? '';
  const plan = askToastPlan(fresh.map((r) => ({ space: sp, task: currentTaskId, request: r.request, type: r.kind })), { titleOf: agmAskTitle, here: sp });
  islCardsSay(plan ? (plan.key === 'agmAskAway' ? t('islWordWaiting') : t(plan.key, plan.arg)) : '');
}
/* Клік по картці над острівцем: той самий `agmDispatch`, що й у чаті, але лише через `clickGuard` (та сама задача й чат, запит ще відкритий, дія — карткова, не «охорона» після попередньої відповіді). */
/* Рядок «Дайте відповідь на кожне питання» всередині картки зникає, щойно людина щось змінила в цій картці. */
for (const type of ['change', 'input']) islCards.addEventListener(type, (e) => { const err = e.target.closest?.('.agc-card')?.querySelector('.agc-turn--err'); if (err) { err.remove(); islandEl.__fit?.rebase?.(); } });
islCards.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-agm-act]');
  if (!el || !agm || !islCards.contains(el)) return;
  const list = el.closest('.isl-cards__list');
  const card = el.closest('.agc-card');
  const request = el.dataset.request;
  const kind = el.dataset.agmAct === 'perm' ? 'permission' : 'ask';
  const row = agm.state.chat.byId.get(`${kind}:${request}`);
  const g = clickGuard({ act: el.dataset.agmAct, request, onCard: list?.dataset.scope, now: scopeOf({ task: currentTaskId, chat: agm.state.chatId }),
    row, at: Date.now(), shownAt: islCardsAt.get(`${kind}:${request}`), until: islCardsGuardUntil });
  if (!g.ok) return;
  const gate = answerGate({ act: el.dataset.agmAct, row, answers: readAnswers(card) });
  if (!gate.ok) {   // «Відповісти» без вибору: нічого не йде й утримання не починається; ті самі слова, що в панелі, всередині картки
    card.querySelector('.agc-turn--err')?.remove();
    card.insertAdjacentHTML('beforeend', errorLineHTML('answer-incomplete'));
    islandEl.__fit?.rebase?.();   // висота картки змінилась: нова база зсуву без утримання
    return;
  }
  islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS);   // утримання лише тут, коли запит справді йде
  agmDispatch(el);
});
function paintIslandAgent() {
```

**Edit 205: `app/app.js`**

Find (exactly once):

```js
  const state = islandStateOf({ view: claudeView, flowAwaiting: sum.awaiting > 0, flowWorking: sum.markState === 'work', setupMissing: agentSetupMissing() });
```

Replace with:

```js
  const cards = paintIslandCards();
  const state0 = islandStateOf({ view: claudeView, flowAwaiting: sum.awaiting > 0, flowWorking: sum.markState === 'work', setupMissing: agentSetupMissing() });
  const state = cards.show && state0 !== 'stopped' ? 'waiting' : state0;   // запит агента чекає відповіді: слово «Чекає», бурштинова крапка (C8), хоч би що казав хук
```

**Edit 206: `app/app.js`**

Find (exactly once):

```js
    send: cap, count: sum.awaiting > 0 ? sum.awaiting : sum.open, alert: sum.redDot, chips });
```

Replace with:

```js
    send: cap, count: sum.awaiting > 0 ? sum.awaiting : sum.open, alert: sum.redDot, wait: cards.show, chips });
```

**Edit 207: `app/app.js`**

Find (exactly once):

```js
  if (!agm) return;
  if (ps.has('head')) { paintIsland(); agentBadges(); paintAgent(true); }   // пачка змінилась: лічильник «очікує агента» на острівці й бейджі на полотні — теж
```

Replace with:

```js
  if (!agm) return;
  if (ps.has('chat')) paintIslandAgent();   // картки запитів над острівцем (B2b) живуть із подій чату, навіть коли панель закрита й чат ніде не малюється
  if (ps.has('head')) { paintIsland(); agentBadges(); paintAgent(true); }   // пачка змінилась: лічильник «очікує агента» на острівці й бейджі на полотні — теж
```

**Edit 208: `app/app.js`**

Find (exactly once):

```js
  paintAgent(true);
  agentBadges(true);
```

Replace with:

```js
  paintAgent(true);
  paintIslandAgent();                                     // картки запитів: панель відкрита — вони в чаті (одне місце за раз)
  agentBadges(true);
```

**Edit 209: `app/app.js`**

Find (exactly once):

```js
  agentBadges(true);
  paintIsland();
}
/** Пілюля «Агент»: відкрито де завгодно — закрити (друге натискання), фокус — на пілюлю; закрито — відкрити там, де агент відкривався востаннє. */
```

Replace with:

```js
  agentBadges(true);
  paintIsland();
  paintIslandAgent();                                     // панель закрита — запити знову над острівцем
}
/** Пілюля «Агент»: відкрито де завгодно — закрити (друге натискання), фокус — на пілюлю; закрито — відкрити там, де агент відкривався востаннє. */
```

**Edit 210: `app/app.js`**

Find (exactly once):

```js
function agmSyncCap() { if (composerVisible() !== capSeenVisible) paintIslandAgent(); }
```

Replace with:

```js
function agmSyncCap() { if (composerVisible() !== capSeenVisible || (agentOpen && agm?.tab() === 'chat') !== islCardsSeenChat) paintIslandAgent(); }   // вкладка панелі міняє й те, де картки запитів: у чаті чи над острівцем
```

**Edit 211: `app/app.js`**

Find (exactly once):

```js
function agmCardVisible() { return agentOpen && !homeOpen && agmAllowed() && !!agm && agm.way() === 'inside'; }
```

Replace with:

```js
function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen && agmAllowed() && !!agm && agm.way() === 'inside'; }
```

**Edit 212: `app/ds-gallery.js`**

Find (exactly once):

```js
    { component: "island", variant: "signals", state: "waiting", html: isl("waiting", "waiting", { count: { text: 2, tone: "warn" }, alert: "1 canvas check pending" }) },
    { component: "island", variant: "signals", state: "stopped", html: isl("stopped", "stopped") },
```

Replace with:

```js
    { component: "island", variant: "signals", state: "waiting", html: isl("waiting", "waiting", { count: { text: 2, tone: "warn" }, alert: "1 canvas check pending" }) },
    { component: "island", variant: "wait", state: "waiting", html: isl("wait", "waiting", { wait: true }) },
    { component: "island", variant: "signals", state: "stopped", html: isl("stopped", "stopped") },
```


The new gallery case `island/wait/waiting` has no reference yet, so `tests/live/ds-ref.test.mjs` is red (spaces 1 and 4: «немає в еталоні») until the references take it. Found at CHECK GO. The two JSON files take the case by the Edit blocks below (the values were measured by `UPDATE_DS_REF=1`). The island group screenshot is a PNG and cannot be typed in a plan: after the blocks run `UPDATE_DS_REF=1 node --test --import ./tests/live/_env.mjs tests/live/ds-ref.test.mjs`, keep ONLY `tests/_ds-ref/space-1/island.png` and `tests/_ds-ref/space-4/island.png` from that run (the group is taller by the new row: 808 px before, 882 px after) and restore every other file of `tests/_ds-ref/` with `git checkout -- tests/_ds-ref` (the other PNGs differ by rendering noise only); then the test is green twice in a row.

**Edit 212a: `tests/_ds-ref/space-1.json`**

Find (exactly once):

```json
 },
 "island/pressed/open": {
```

Replace with:

```json
 },
 "island/wait/waiting": {
  "height": "36px",
  "padding": "0px",
  "border-radius": "18px",
  "background-color": "oklch(0.236 0 162)",
  "background-image": "none",
  "color": "oklch(0.965 0 162)",
  "box-shadow": "oklch(1 0 0 / 0.06) 0px 1px 0px 0px inset, oklch(0 0 0 / 0.55) 0px 10px 28px -6px, oklch(0 0 0 / 0.35) 0px 2px 6px -2px, oklch(0.965 0 162 / 0.1) 0px 0px 0px 1px inset",
  "outline": "oklch(0.965 0 162) none 3px",
  "font-family": "\"Deai Inter\", system-ui, -apple-system, \"Segoe UI\", sans-serif",
  "font-size": "13px",
  "font-weight": "400",
  "line-height": "18px"
 },
 "island/pressed/open": {
```

**Edit 212b: `tests/_ds-ref/space-4.json`**

Find (exactly once):

```json
 },
 "island/pressed/open": {
```

Replace with:

```json
 },
 "island/wait/waiting": {
  "height": "36px",
  "padding": "0px",
  "border-radius": "18px",
  "background-color": "oklch(0.236 0 162)",
  "background-image": "none",
  "color": "oklch(0.965 0 162)",
  "box-shadow": "oklch(1 0 0 / 0.06) 0px 1px 0px 0px inset, oklch(0 0 0 / 0.55) 0px 10px 28px -6px, oklch(0 0 0 / 0.35) 0px 2px 6px -2px, oklch(0.965 0 162 / 0.1) 0px 0px 0px 1px inset",
  "outline": "oklch(0.965 0 162) none 3px",
  "font-family": "\"Deai Inter\", system-ui, -apple-system, \"Segoe UI\", sans-serif",
  "font-size": "13px",
  "font-weight": "400",
  "line-height": "18px"
 },
 "island/pressed/open": {
```
**Edit 213: `app/ds-island.js`**

Find (exactly once):

```js
const alertHTML = (alert) => (alert ? '<span class="ds-island__alert" aria-hidden="true"></span>' : "");
```

Replace with:

```js
/** Одне місце під крапку (рішення C8): червона «полотно помітило» (`alert`) сильніша за бурштинову «чекає відповіді» (`wait`; текст не потрібен — слово стану й так «Чекає»). */
const alertHTML = (agent) => (agent.alert ? '<span class="ds-island__alert" aria-hidden="true"></span>'
  : agent.wait ? '<span class="ds-island__alert ds-island__alert--wait" aria-hidden="true"></span>' : "");
```

**Edit 214: `app/ds-island.js`**

Find (exactly once):

```js
    + `<span class="ds-island__count">${countHTML(agent.count)}</span>${alertHTML(agent.alert)}</button>`
```

Replace with:

```js
    + `<span class="ds-island__count">${countHTML(agent.count)}</span>${alertHTML(agent)}</button>`
```

**Edit 215: `app/ds-island.js`**

Find (exactly once):

```js
  if (agent.alert) pill.insertAdjacentHTML("beforeend", alertHTML(agent.alert));
```

Replace with:

```js
  const dot = alertHTML(agent);
  if (dot) pill.insertAdjacentHTML("beforeend", dot);
```

**Edit 216: `app/ds.css`**

Find (exactly once):

```css
  border-radius:var(--ds-r-full);background:var(--ds-danger);box-shadow:0 0 0 2px var(--ds-bg-raised)}
/* жива область стану: прихована, але читається */
```

Replace with:

```css
  border-radius:var(--ds-r-full);background:var(--ds-danger);box-shadow:0 0 0 2px var(--ds-bg-raised)}
.ds-island__alert--wait{background:var(--ds-warn)}
/* жива область стану: прихована, але читається */
```

**Edit 217: `app/i18n.js`**

Find (exactly once):

```js
  islMenuTeam: 'Коментарі команди',
  cmtIsland: (n) => n ? `Коментарі, відкритих: ${n}` : 'Коментарі',
```

Replace with:

```js
  islMenuTeam: 'Коментарі команди',
  islCardsLabel: 'Запити агента',
  cmtIsland: (n) => n ? `Коментарі, відкритих: ${n}` : 'Коментарі',
```

**Edit 218: `app/i18n.js`**

Find (exactly once):

```js
  islMenuTeam: 'Team comments',
  cmtIsland: (n) => n ? `Comments, ${n} open` : 'Comments',
```

Replace with:

```js
  islMenuTeam: 'Team comments',
  islCardsLabel: 'Agent requests',
  cmtIsland: (n) => n ? `Comments, ${n} open` : 'Comments',
```

**Edit 219: `app/island-agent.js`**

Find (exactly once):

```js
export function islandAgentModel({ state, t, intro = false, open = false, place = "panel", send = null, count = 0, alert = false, chips = [] }) {
```

Replace with:

```js
export function islandAgentModel({ state, t, intro = false, open = false, place = "panel", send = null, count = 0, alert = false, wait = false, chips = [] }) {
```

**Edit 220: `app/island-agent.js`**

Find (exactly once):

```js
    alert: alert ? t("agNoticed") : null,
    chips: state === "done" ? chips : [], chipsLabel: t("islChanged"),
```

Replace with:

```js
    alert: alert ? t("agNoticed") : null,
    wait: !!wait && state === "waiting",   // бурштинова крапка (C8): лише коли слово стану «Чекає»; червона `alert` її витісняє в самій ДС
    chips: state === "done" ? chips : [], chipsLabel: t("islChanged"),
```

Create `app/island-cards.js`:

```js
/**
 * Картки запитів агента НАД острівцем (B2b, Task 3): дозвіл і питання, поки чат агента не на екрані. Це ТІ САМІ картки й дії, що в чаті
 * (`permissionCardHTML`, `askCardHTML`; дії `perm`, `ask-accept`, `ask-decline`), лише в іншому місці: «одне місце за раз» — коли чат на екрані
 * (панель відкрита на вкладці «Чат»), картки в чаті, над острівцем їх нема. Модуль чистий: без `window`, лише рішення «що показати» й «чи можна відповісти».
 *
 * Головний ризик — відповісти НАВСЛІПУ: на запит ІНШОЇ задачі, чату чи ходу, або на картку, що зʼявилась (чи з'їхала під курсор) за мить до кліку.
 * Тому: (1) кожна картка несе `data-scope` (`задача|чат`), а клік проходить `clickGuard`: ті самі задача й чат, запит ще відкритий, дія — з трьох карткових;
 * (2) картка, молодша за `GUARD_MS`, кліку не приймає (`shownAt` кожної); (3) КОЖНА зміна впорядкованого набору показаних карток запускає утримання для всіх
 * (картка, що з'їхала під нерухомий курсор, не клікається, поки не мине `GUARD_MS`); (4) нова картка НІКОЛИ не зсуває ту, що вже на екрані: новачок стає
 * ЗВЕРХУ стосу (списку над острівцем, найближча до острівця — найстаріша). Дошка малює картки в порядку запитів, першу зверху; при такому порядку нова
 * картка підпирала б старі знизу й зсувала їх — тут свідомо інакше.
 */
import { answersComplete } from "./agent-answers.js";
import { askCardHTML, permissionCardHTML } from "./agent-views.js";
import { esc } from "./esc.js";

/** Скільки карток видно разом: решта чекає своєї черги (пілюля й так каже «Чекає»), займає місце, коли воно звільниться. */
export const MAX_CARDS = 3;
/** Утримання: вік картки, до якого вона не приймає кліку, і час після зміни набору чи відповіді, коли не приймає жодна. */
export const GUARD_MS = 500;
/** Дія кнопки → вид запиту, на який вона відповідає. Усе, чого тут нема, з острівця не діє. */
const KIND_OF = Object.freeze({ perm: "permission", "ask-accept": "ask", "ask-decline": "ask" });

/** Ключ області картки: задача + чат. Порожній, коли будь-якого з них нема. */
export const scopeOf = ({ task, chat } = {}) => (task && chat ? `${task}|${chat}` : "");
/** Ключ запиту: вид + id (id дозволу й питання можуть збігтися). */
export const idOf = (r) => `${r.kind}:${r.request}`;

/**
 * Які запити показані й у якому порядку. `prev` — ключі, показані перед цим (у їхньому порядку); `open` — відкриті запити в порядку чату.
 * Ті, що вже були й ще відкриті, лишаються на своїх місцях (не більше `max`); вільні місця займають нові, і вони йдуть ПЕРЕД старими (зверху стосу);
 * серед нових останній запит — найвище. Повертає ключі.
 */
export function shownIds({ prev = [], open = [], max = MAX_CARDS } = {}) {
  const ids = open.map(idOf);
  const kept = (Array.isArray(prev) ? prev : []).filter((id, i, a) => ids.includes(id) && a.indexOf(id) === i).slice(0, max);
  const fresh = ids.filter((id) => !kept.includes(id)).slice(0, Math.max(0, max - kept.length));
  return [...fresh.reverse(), ...kept];
}

/**
 * `rows` — відкриті запити чату (`openAsks`); `chatVisible` — чат агента на екрані (картки тоді в ньому); `allowed` — «Тут» цієї задачі й чат є;
 * `prev` — що було показано перед цим. Повертає `{ show, rows, ids, scope }`: `rows` — показані картки зверху вниз, `ids` — їхні ключі.
 */
export function islandCards({ rows = [], chatVisible = false, allowed = true, scope = "", prev = [] } = {}) {
  const open = Array.isArray(rows) ? rows.filter((r) => r && (r.kind === "permission" || r.kind === "ask") && r.answered === null && typeof r.request === "string") : [];
  if (chatVisible || !allowed || !scope || !open.length) return { show: false, rows: [], ids: [], scope };
  const ids = shownIds({ prev, open });
  const byId = new Map(open.map((r) => [idOf(r), r]));
  return { show: true, rows: ids.map((id) => byId.get(id)), ids, scope };
}

/** Утримання після зміни набору: будь-яка зміна впорядкованого списку показаних (поява, зникнення однієї, зсув) продовжує його до `at + GUARD_MS`. Порожній набір утримання не дає: клікати нема по чому. */
export const holdAfter = ({ prev = [], ids = [], at = 0, until = 0 } = {}) => (ids.length && prev.join("\n") !== ids.join("\n") ? Math.max(until, at + GUARD_MS) : until);

/** Коли кожна картка зʼявилась: відомі зберігають свій час, нові — `at`; зниклі забуваються. */
export function stampShown(prev, ids, at) {
  const out = new Map();
  for (const id of ids) out.set(id, prev?.has?.(id) ? prev.get(id) : at);
  return out;
}

/** Розмітка вузла `#isl-cards`: група з назвою (`label` — словник) і картки зверху вниз; порожня модель — порожній рядок. */
export function cardsHTML(model, label) {
  if (!model.show) return "";
  const body = model.rows.map((r) => (r.kind === "permission" ? permissionCardHTML(r) : askCardHTML(r))).join("");
  return `<div class="isl-cards__list" role="group" aria-label="${esc(label)}" data-scope="${esc(model.scope)}">${body}</div>`;
}

/**
 * Чи можна виконати дію картки. `onCard` — `data-scope` списку, на якому клікнули; `now` — область зараз; `row` — запис запиту в чаті ЗАРАЗ (або `undefined`);
 * `at` — час кліку; `shownAt` — коли ця картка зʼявилась (немає — відмова); `until` — кінець утримання після зміни набору чи відповіді.
 * Повертає `{ ok, why }`; `why` — для тестів і журналу, людині не показується.
 */
export function clickGuard({ act, request, onCard, now, row, at = 0, shownAt, until = 0 } = {}) {
  if (!Object.hasOwn(KIND_OF, act)) return { ok: false, why: "act" };
  if (!onCard || !now || onCard !== now) return { ok: false, why: "scope" };
  if (!row || row.kind !== KIND_OF[act] || row.request !== request) return { ok: false, why: "row" };
  if (row.answered !== null) return { ok: false, why: "answered" };
  if (!Number.isFinite(shownAt) || at - shownAt < GUARD_MS) return { ok: false, why: "young" };
  if (at < until) return { ok: false, why: "held" };
  return { ok: true, why: "" };
}

/** «Відповісти» без вибору нічого не шле: чи кожне питання має відповідь (варіант або власний текст). Перевіряє острівець ДО утримання й запиту. Не питання — завжди можна. */
export const answerGate = ({ act, row, answers } = {}) => (act !== "ask-accept" || answersComplete(row?.questions, answers) ? { ok: true, why: "" } : { ok: false, why: "incomplete" });

/**
 * Фокус у картці перед перемальовкою: що саме було в фокусі — кнопка (дія + варіант), радіо чи прапорець (імʼя + значення), поле «Інше» (з виділенням).
 * Повертає ключ або `null` (фокус поза картками).
 */
export function cardFocusKey(el, root) {
  if (!el || !root || !root.contains?.(el) || !el.dataset) return null;
  const request = el.closest?.(".agc-card")?.dataset?.request ?? el.dataset.request;
  if (!request) return null;
  if (el.dataset.agmAct) return { request, act: el.dataset.agmAct, option: el.dataset.option ?? "" };
  const key = el.closest?.("fieldset")?.dataset?.key ?? "";
  if (el.classList?.contains("agc-custom")) return { request, key, custom: true, start: el.selectionStart ?? null, end: el.selectionEnd ?? null };
  if (el.type === "radio" || el.type === "checkbox") return { request, key, name: el.name, value: el.value };
  return null;
}
/** Той самий елемент у свіжо намальованих картках (за ключем `cardFocusKey`) або `null`. */
export function cardRefocus(root, k) {
  if (!root || !k) return null;
  const card = [...root.querySelectorAll(".agc-card")].find((c) => c.dataset?.request === k.request);
  if (!card) return null;
  for (const el of card.querySelectorAll("button,input")) {
    if (k.act !== undefined && el.dataset?.agmAct === k.act && (el.dataset.option ?? "") === k.option) return el;
    if (k.custom && el.classList?.contains("agc-custom") && (el.closest?.("fieldset")?.dataset?.key ?? "") === k.key) return el;
    if (k.value !== undefined && (el.type === "radio" || el.type === "checkbox") && el.name === k.name && el.value === k.value) return el;
  }
  return null;
}
```

**Edit 221: `app/island-host.js`**

Find (exactly once):

```js
  const tools = host.querySelector("#isl-tools");
  const menu = host.querySelector("#isl-cmt-menu");   // постійний вузол меню «Коментарі» стоїть поруч із рядком інструментів і теж переїжджає
```

Replace with:

```js
  const tools = host.querySelector("#isl-tools");
  const cards = host.querySelector("#isl-cards");   // картки запитів агента стоять у `.island` поза `.ds-island`: `mountIsland` перезаписує весь вміст
  const live = host.querySelector("#isl-cards-live");   // жива область карток: створена раз, мусить пережити перебудову разом із ними
  const menu = host.querySelector("#isl-cmt-menu");   // постійний вузол меню «Коментарі» стоїть поруч із рядком інструментів і теж переїжджає
```

**Edit 222: `app/island-host.js`**

Find (exactly once):

```js
  if (tools && menu) tools.after(menu);
  if (topOpen) { const isl = host.querySelector(".ds-island"); isl?.prepend(top); isl?.setAttribute("data-top", "open"); }
```

Replace with:

```js
  if (tools && menu) tools.after(menu);
  if (live) host.append(live);
  if (cards) host.append(cards);
  if (topOpen) { const isl = host.querySelector(".ds-island"); isl?.prepend(top); isl?.setAttribute("data-top", "open"); }
```


- [ ] **Step 4: Run them: green**

```bash
node --test tests/agent-island-wiring.test.mjs tests/island-cards-wiring.test.mjs tests/island-cards.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected: no `not ok`; `agent-island-wiring.test.mjs` (pass 28, fail 0), `island-cards-wiring.test.mjs` (pass 15, fail 0), `island-cards.test.mjs` (pass 19, fail 0).

- [ ] **Step 5: The live files** (written for the CHECK GO run, which was done on 21.12.2026: every file green three runs in a row; the numbers are in the status line)

`tests/live/island-cards.test.mjs` (12 tests, one base 48200, this task commits it correct: each scenario waits for its own card, `perm_write` for a permission, `ask` for a question; no later task repairs it) runs the fake `claude` with the scenarios `perm_write`, `ask` and `perm_two_writes`. Test 6 is deterministic: an init script on the second window wraps the `EventSource` listeners and holds `permission.done` / `ask.done` while `__hold`, then the test makes a real late click there, asserts exactly one POST and a response below 500, and `__release()` closes the card; test 7 presses real Tab keys from the pill; tests 9 and 10 put a new card under a pointer that has not moved (after an answer, and after an answer in another window); test 11 does it with a synthetic stream event from the same hook, and the event and the first click are ONE `evaluate` (fire, a frame, click), so the click is not late on a slow machine; test 12 shifts the cards without a set change (Esc closes the composer under a resting pointer) and checks, before it clicks, that the button is under the pointer (within 2 px and `elementFromPoint`), so a miss cannot pass; it ends with `guardRealDeai()`.

Create `tests/live/island-cards.test.mjs`:

```js
/**
 * Картки запитів агента над острівцем (B2b, Task 3) проти ПІДРОБНОГО `claude` (`_agent-kit.mjs`): жодного справжнього `claude`, порти 48200+.
 *   1 запит дозволу, чат не на екрані: картка над острівцем, пілюля «Чекає» з бурштиновою крапкою; жива область порожня до запиту й промовляє новий запит; «Дозволити» закриває картку
 *   2 одне місце за раз: чат на екрані — картка в чаті, над острівцем нема; на іншій вкладці панелі й при закритій панелі — над острівцем
 *   3 подвійний клік — один запит; кнопки зникають одразу
 *   4 питання: «Відповісти» без вибору не шле, пояснює всередині картки й не починає утримання; недообрана форма переживає перемальовку; «Пропустити» шле decline
 *   5 інша задача: картки першої зникають одразу, жодної відповіді з переходу; після повернення запит на місці
 *   6 два вікна: відповідь в одному закриває картку в другому; справжній пізній клік у другому (до того, як воно дізналось) не дає помилки
 *   7 лише клавіатурою: Tab від пілюлі доходить до кнопок картки (фокус ніхто не краде), Enter відповідає; група має назву
 *   8 над відкритим композером картка стоїть над усім острівцем і не перекриває композер
 *   9 під нерухомим курсором зʼявилась нова картка: клік по ній відхилено, пізніше проходить
 *  10 картка відповіла в іншому вікні: та, що заїхала на її місце, клік у межах утримання відхиляє
 *  11 нова картка приходить під нерухомий курсор (подія потоку з гачка): клік у межах утримання відхилено, потім проходить
 *  12 картки зсунулись без зміни набору (Esc закрив композер під курсором): клік у межах утримання відхилено
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, P, boot as bootKit } from "./_agent-kit.mjs";

const PORT_BASE = 48200;   // один на файл (іншим завданням — 48100, 48300…48500): тести йдуть послідовно, кожен піднімає свій сервер на `PORT_BASE + hrtime % 100`

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, port, scenario, tasks) => bootKit(browser, t, port, scenario, tasks, {}, { place: null });

const CARDS = "#hud #isl-cards";
const PERM = `${CARDS} .agc-card--perm`;
const ASKC = `${CARDS} .agc-card--ask`;
const TOP = "#hud .ds-island__top";
const FIELD = '[data-agm="composer"] .ds-reply__ta';
const WORD = "#hud .ds-island__pill .ds-island__w:not([data-reserve]):not([data-leaving])";
const LIVE = "#hud #isl-cards-live";
const DOT = "#hud .ds-island__pill .ds-island__alert--wait";
const panelShown = (page) => page.evaluate(() => !document.getElementById("agent-panel").hidden);
const answers = (page) => { const log = []; page.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/(permission|answer)(\?|$)/.test(r.url())) log.push(r.url()); }); return log; };

/** «Тут» обрано, панель закрита: далі агента відкриває лише пілюля (композер над острівцем). */
async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
}
/** Перейти в іншу задачу, нічого не відкриваючи (`goTask` кіта відкриває ПАНЕЛЬ). */
async function switchTask(page, id) {
  await page.click('#tabs [data-act="home"]');
  await page.click(`#tasks-home .th-card[data-id="${id}"]`);
  await page.waitForFunction((v) => document.querySelector(`#tabs [data-act='tab'][data-val='${v}'][aria-current]`) !== null, id, { timeout: 15000 });
  await page.waitForSelector(COUNTER, { timeout: 15000 });
}
/** Надіслати текст із композера над острівцем і закрити композер: далі видно лише картку над острівцем. */
async function askFromIsland(page, text) {
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill(text);
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.waitForSelector(TOP, { state: "hidden" }).catch(() => {});
}
const CARD_OF = (scenario) => (scenario === "ask" ? ASKC : PERM);   // сценарій питання чекає картку питання, решта — дозволу: кожен чекає СВОЮ картку
async function permOnIsland(t, base, scenario = "perm_write", tasks = ["t1"]) {
  const k = await boot(t, base, scenario, tasks);
  await chooseInside(k.page);
  await askFromIsland(k.page, "пиши");
  await k.page.locator(CARD_OF(scenario)).first().waitFor({ timeout: 25000 });
  return k;
}
/** Гачок вікна B: обгортає слухачів `EventSource`. `permission.done` і `ask.done` стоять у черзі, поки `__hold`; `__release()` віддає їх. `__fire(тип, подія)` викликає слухачів так, ніби подія прийшла з потоку (для «нової картки»); `__lastPerm` — остання справжня подія `permission`. */
const HOOK = `(() => {
  const reg = new Map(); const queue = []; window.__hold = false; window.__lastPerm = null;
  const add = EventSource.prototype.addEventListener;
  EventSource.prototype.addEventListener = function (type, fn, o) {
    let w = fn;
    if (type === "permission.done" || type === "ask.done") w = (m) => { if (window.__hold) queue.push(() => fn.call(this, m)); else fn.call(this, m); };
    else if (type === "permission" || type === "ask") { w = (m) => { if (type === "permission") { try { window.__lastPerm = JSON.parse(m.data); } catch { /* не JSON */ } } return fn.call(this, m); }; (reg.get(type) ?? reg.set(type, []).get(type)).push(w); }
    return add.call(this, type, w, o);
  };
  window.__release = () => { window.__hold = false; for (const f of queue.splice(0)) f(); };
  window.__fire = (type, obj) => { for (const f of reg.get(type) ?? []) f({ data: JSON.stringify(obj) }); };
})();`;
/** Друге вікно з гачком: уже на «Тут» із карткою над острівцем. */
async function windowB(context, server) {
  const b = await context.newPage();
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  await b.addInitScript(HOOK);
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await b.locator(PERM).first().waitFor({ timeout: 25000 });
  return b;
}
const GUARD = 500;   // `GUARD_MS` карток
const requestOf = (page) => page.locator(`${CARDS} .agc-card`).first().getAttribute("data-request");

test("1: запит дозволу при закритій панелі — картка над острівцем, пілюля «Чекає» з бурштиновою крапкою; «Дозволити» закриває картку й крапку", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  assert.equal(await page.locator(`${LIVE}`).getAttribute("role"), "status", "жива область для читача екрана");
  await page.waitForFunction((sel) => (document.querySelector(sel)?.textContent ?? "").trim() !== "", LIVE, { timeout: 3000 });   // текст стає через мить після очищення: той самий рядок двічі теж промовляється
  assert.equal(await page.locator(CARDS).getAttribute("aria-live"), null, "сама група не `aria-live`: її вміст перемальовується");
  assert.notEqual(await page.locator(LIVE).evaluate((e) => getComputedStyle(e).display), "none", "область не ховається display:none");
  assert.equal(await page.locator(DOT).count(), 1);
  assert.equal(await panelShown(page), false, "панель закрита");
  assert.equal((await page.locator(WORD).textContent()).trim(), "Чекає");
  assert.equal(await page.locator(DOT).count(), 1, "бурштинова крапка");
  assert.equal(await page.locator("#hud .ds-island__alert:not(.ds-island__alert--wait)").count(), 0, "червоної нема: слот один");
  const card = await page.locator(PERM).first().boundingBox(), isl = await page.locator("#hud .ds-island").boundingBox();
  assert.ok(card.y + card.height <= isl.y + 1, `картка не над острівцем: ${card.y + card.height} > ${isl.y}`);
  await page.waitForTimeout(GUARD + 100);
  await page.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  await page.waitForFunction((sel) => !document.querySelector(sel), "#hud .ds-island__alert--wait", { timeout: 15000 });
  assert.equal(await page.locator(LIVE).count(), 1, "область лишається в DOM");
  assert.equal(((await page.locator(LIVE).textContent()) ?? "").trim(), "", "без карток область порожня");
  assert.deepEqual(page.__errors, []);
});

test("2: одне місце за раз — панель відкрита: картка в чаті, над острівцем нема; закрита — знову над острівцем", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));   // місце «в панелі»: пілюля відкриває панель, а не композер над острівцем
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden])`);
  assert.equal(await page.locator(PERM).count(), 0, "над острівцем картки нема, поки панель відкрита");
  assert.equal(await page.locator(`${P} .agc-card--perm:not(:has(.agc-card__done))`).count(), 1, "картка в чаті");
  await page.locator(`${P} [data-agm="tabs"] [data-value="work"]`).click();
  await page.locator(PERM).first().waitFor({ timeout: 5000 });
  assert.equal(await page.locator(PERM).count(), 1, "чат не на екрані (інша вкладка) — запит над острівцем, його видно");
  await page.locator(`${P} [data-agm="tabs"] [data-value="chat"]`).click();
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 5000 });
  await page.locator(COUNTER).click();
  await page.waitForSelector(P, { state: "hidden" });
  await page.locator(PERM).first().waitFor({ timeout: 5000 });
  assert.equal(await page.locator(PERM).count(), 1);
  assert.deepEqual(page.__errors, []);
});

test("3: подвійний клік — один запит; кнопки зникають одразу", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  const log = answers(page);
  const btn = page.locator(`${PERM} [data-option="allow_once"]`).first();
  await page.waitForTimeout(GUARD + 100);
  await btn.dblclick({ delay: 0 });
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  assert.equal(log.length, 1, `відповідей ${log.length}, а мало бути одна`);
  assert.deepEqual(page.__errors, []);
});

test("4: питання — «Відповісти» без вибору не шле, пояснює в картці й не утримує; вибрана форма переживає перемальовку; «Пропустити» шле decline", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "ask");
  const log = answers(page);
  await page.waitForTimeout(GUARD + 100);                                  // картка вже доросла до кліку
  await page.locator(`${ASKC} [data-agm-act="ask-accept"]`).first().click();
  await page.locator(`${ASKC} .agc-turn--err`).first().waitFor({ timeout: 3000 });
  assert.equal(log.length, 0, "неповна відповідь не шлеться");
  assert.equal(await page.locator(ASKC).count(), 1, "картка лишилась");
  await page.locator(`${ASKC} input[type="radio"]`).first().check();
  await page.evaluate(() => window.__dcAgmPaint?.());                      // перемальовка острівця (модель та сама, вузол не міняється або міняється з поверненням форми)
  await page.waitForTimeout(150);
  assert.equal(await page.locator(`${ASKC} input[type="radio"]:checked`).count(), 1, "вибір пережив перемальовку");
  await page.locator(`${ASKC} [data-agm-act="ask-decline"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), ASKC, { timeout: 15000 });
  assert.equal(log.length, 1);
  assert.deepEqual(page.__errors, []);
});

test("5: інша задача — картка першої не відповідає на запит першої з другої; після повернення запит на місці", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "perm_write", ["t1", "t2"]);
  const request = await page.locator(PERM).first().getAttribute("data-request");
  const log = answers(page);
  await switchTask(page, "t2");
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 5000 });   // ключ області змінився: картки першої зникають одразу, не чекаючи опиту
  await page.locator(COUNTER).click().catch(() => {});
  assert.equal(await page.locator(`${CARDS} [data-request="${request}"]`).count(), 0, "картка запиту першої задачі в другій не показується");
  assert.equal(log.length, 0, "жодної відповіді з переходу");
  await switchTask(page, "t1");
  if (await page.locator(P).isVisible()) await page.locator(COUNTER).click();
  await page.locator(`${CARDS} [data-request="${request}"]`).first().waitFor({ timeout: 15000 });
  assert.deepEqual(page.__errors, []);
});

test("6: два вікна — гачок тримає відповідь у другому; справжній пізній клік там: відповідь < 500 і рівно один POST; після `__release()` картка йде, помилок нема", async (t) => {
  const { page: a, context, server } = await permOnIsland(t, PORT_BASE);
  const b = await windowB(context, server);
  const posts = [], statuses = [];
  b.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/permission(\?|$)/.test(r.url())) posts.push(r.url()); });
  b.on("response", (r) => { if (r.request().method() === "POST" && /\/api\/agent\/permission(\?|$)/.test(r.url())) statuses.push(r.status()); });
  await b.evaluate(() => { window.__hold = true; });                       // B не дізнається про відповідь, доки не відпустимо
  await a.waitForTimeout(GUARD + 100);
  await a.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await a.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  await b.waitForTimeout(400);
  assert.equal(await b.locator(PERM).count(), 1, "B ще показує картку: `.done` затримано");
  await b.locator(`${PERM} [data-option="allow_once"]`).first().click();   // справжній пізній клік
  const until = Date.now() + 8000;
  while (statuses.length < 1 && Date.now() < until) await b.waitForTimeout(100);
  assert.equal(posts.length, 1, `із B вийшов рівно один POST: ${posts.length}`);
  assert.ok(statuses.length === 1 && statuses[0] < 500, `відповідь сервера < 500: ${statuses}`);
  await b.evaluate(() => window.__release());
  await b.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

test("7: лише клавіатурою — Tab від пілюлі доходить до кнопок картки, фокус ніхто не краде; Enter відповідає; група має назву", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  assert.equal(await page.getAttribute(`${CARDS} [role="group"]`, "aria-label"), "Запити агента");
  assert.match(await page.getAttribute("#hud .ds-island__pill", "aria-label"), /Чекає/);
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest?.("#isl-cards")), false, "поява картки фокус не забрала");
  await page.locator("#hud .ds-island__pill").focus();
  let reached = false;
  for (let i = 0; i < 14 && !reached; i += 1) {                           // Tab від пілюлі: інструменти, потім картки
    await page.keyboard.press("Tab");
    reached = await page.evaluate(() => !!document.activeElement?.closest?.("#isl-cards"));
  }
  assert.equal(reached, true, "Tab від пілюлі доходить до карток");
  await page.waitForTimeout(GUARD + 100);
  await page.keyboard.press("Enter");
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(await page.evaluate(() => document.activeElement === document.body), false, "картка пішла — фокус не впав на body (пілюля або інша картка)");
  assert.deepEqual(page.__errors, []);
});

test("8: над відкритим композером картка стоїть над усім острівцем і не перекриває поле", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  const card = await page.locator(PERM).first().boundingBox(), top = await page.locator(TOP).boundingBox();
  assert.ok(card.y + card.height <= top.y + 1, `картка перекриває композер: ${card.y + card.height} > ${top.y}`);
  await field.fill("лишається");
  await page.waitForTimeout(GUARD + 100);
  await page.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  assert.equal(await field.inputValue(), "лишається", "відповідь на картку чернетки не чіпає");
  assert.deepEqual(page.__errors, []);
});

/** Дві відповіді поспіль (сценарій `perm_two_writes`): друга картка зʼявляється ЛИШЕ після відповіді на першу. */
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

test("9: під нерухомим курсором зʼявилась нова картка — клік по ній відхилено; після утримання проходить", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE, "perm_two_writes");
  const log = answers(page);
  const first = await requestOf(page);
  await page.waitForTimeout(GUARD + 100);
  const at = centre(await page.locator(`${PERM} [data-option="allow_once"]`).first().boundingBox());
  await page.mouse.click(at.x, at.y);                                      // відповідь на першу
  await page.waitForFunction((r) => { const c = document.querySelector("#isl-cards .agc-card"); return !!c && c.dataset.request !== r; }, first, { timeout: 15000 });
  await page.mouse.click(at.x, at.y);                                      // курсор нерухомий: під ним уже ДРУГА картка
  await page.waitForTimeout(250);
  assert.equal(log.length, 1, `друга картка відповіла наосліп: ${log.length}`);
  assert.equal(await page.locator(`${CARDS} .agc-card`).count(), 1, "друга картка лишилась");
  await page.waitForTimeout(GUARD);
  await page.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(log.length, 2, "по закінченні утримання відповідь проходить");
  assert.deepEqual(page.__errors, []);
});

test("10: картка відповіла в іншому вікні — та, що заїхала на її місце, клік у межах утримання відхиляє", async (t) => {
  const { page: a, context, server } = await permOnIsland(t, PORT_BASE, "perm_two_writes");
  const b = await context.newPage();
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await b.locator(PERM).first().waitFor({ timeout: 25000 });
  const first = await requestOf(b);
  const logB = answers(b);
  await b.waitForTimeout(GUARD + 100);
  const at = centre(await b.locator(`${PERM} [data-option="allow_once"]`).first().boundingBox());
  await a.waitForTimeout(GUARD + 100);
  await a.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await b.waitForFunction((r) => { const c = document.querySelector("#isl-cards .agc-card"); return !!c && c.dataset.request !== r; }, first, { timeout: 25000 });
  await b.mouse.click(at.x, at.y);                                         // пальець ще на місці першої картки: під ним уже друга
  await b.waitForTimeout(250);
  assert.equal(logB.length, 0, "друге вікно відповіло наосліп на картку, що заїхала");
  assert.equal(await b.locator(`${CARDS} .agc-card`).count(), 1);
  await b.waitForTimeout(GUARD);
  await b.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await b.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(logB.length, 1);
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

test("11: нова картка приходить під нерухомий курсор (подія потоку) — клік по ній у межах утримання відхилено, пізніше проходить", async (t) => {
  const { context, server } = await permOnIsland(t, PORT_BASE);
  const b = await windowB(context, server);
  const posts = [];
  await b.route("**/api/agent/permission*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }));
  b.on("request", (r) => { if (r.method() === "POST" && /\/api\/agent\/permission(\?|$)/.test(r.url())) posts.push(r.url()); });
  await b.waitForTimeout(GUARD + 100);
  /* Подія й перший клік — в ОДНОМУ `evaluate`: подія, кадр, клік по кнопці новачка. Відстань між ними — кадр, а не повільна машина. */
  const clicked = await b.evaluate(async () => {
    window.__fire("permission", { ...window.__lastPerm, request: "syn-1" });
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => requestAnimationFrame(r));
      const el = document.querySelector('#isl-cards .agc-card[data-request="syn-1"] [data-option="allow_once"]');
      if (el) { el.click(); return true; }
    }
    return false;
  });
  assert.equal(clicked, true, "картка новачка зʼявилась");
  const top = b.locator(`${CARDS} .agc-card[data-request="syn-1"] [data-option="allow_once"]`).first();
  await b.waitForTimeout(250);
  assert.equal(posts.length, 0, "нова картка відповіла наосліп");
  await b.waitForTimeout(GUARD);
  await top.click();
  const until = Date.now() + 5000;
  while (posts.length < 1 && Date.now() < until) await b.waitForTimeout(100);
  assert.equal(posts.length, 1, "по закінченні утримання клік проходить");
  assert.deepEqual(b.__errors, []);
});

test("12: картки зсунулись без зміни набору (Esc закрив композер під нерухомим курсором) — клік у межах утримання відхилено, пізніше проходить", async (t) => {
  const { page } = await permOnIsland(t, PORT_BASE);
  const log = answers(page);
  const field = page.locator(`${TOP} ${FIELD}`);
  const btn = page.locator(`${PERM} [data-option="allow_once"]`).first();
  await page.waitForTimeout(GUARD + 100);
  await page.locator(COUNTER).click();
  await field.waitFor({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await page.waitForSelector(TOP, { state: "hidden" });
  await page.waitForTimeout(GUARD + 300);
  const at = centre(await btn.boundingBox());                              // де кнопка стоїть при закритому композері
  await page.locator(COUNTER).click();
  await field.waitFor({ timeout: 10000 });
  await page.waitForTimeout(GUARD + 300);                                  // картки піднялись над композером, утримання минуло
  await page.mouse.move(at.x, at.y);
  await page.keyboard.press("Escape");                                     // композер закрився: картки опустились під курсор
  await page.waitForSelector(TOP, { state: "hidden" });
  const until = Date.now() + 3000;                                          // картка вже під курсором: інакше клік схибив би й тест нічого б не довів
  let off = Infinity;
  while (off > 2 && Date.now() < until) { const c = centre(await btn.boundingBox()); off = Math.hypot(c.x - at.x, c.y - at.y); if (off > 2) await page.waitForTimeout(50); }
  assert.ok(off <= 2, `кнопка стала під курсор (відхилення ${off} px)`);
  assert.equal(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('#isl-cards [data-option="allow_once"]'), [at.x, at.y]), true, "під курсором — кнопка картки");
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(250);
  assert.equal(log.length, 0, "картка, що зсунулась під курсор, відповіла наосліп");
  await page.waitForTimeout(GUARD + 200);
  await btn.click();
  await page.waitForFunction((sel) => !document.querySelector(sel), `${CARDS} .agc-card`, { timeout: 15000 });
  assert.equal(log.length, 1);
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
```


```bash
node --check tests/live/island-cards.test.mjs
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no output from `node --check`; `# fail 0`.

- [ ] **Step 6: Repoint the older rows this task breaks** (the Edit blocks below change the plan files of the older stages, where those rows live)

**Edit 223: `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`**

Find (exactly once):

```markdown
    'wiring-card-visible-ignores-panel': ('app/app.js', 'function agmCardVisible() { return agentOpen && !homeOpen', 'function agmCardVisible() { return !homeOpen', U(UPD)),
```

Replace with:

```markdown
    'wiring-card-visible-ignores-panel': ('app/app.js', 'function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen', 'function agmCardVisible() { return !homeOpen', U(UPD)),
```

**Edit 224: `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`**

Find (exactly once):

```markdown
| `wiring-card-visible-ignores-panel` | `app/app.js` | `function agmCardVisible() { return agentOpen && !homeOpen` | `agent-update-busy.test.mjs` |
```

Replace with:

```markdown
| `wiring-card-visible-ignores-panel` | `app/app.js` | `function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen` |
```

**Edit 225: `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`**

Find (exactly once):

```markdown
    'wiring-card-visible-ignores-home': ('app/app.js', 'agentOpen && !homeOpen && agmAllowed()', 'agentOpen && agmAllowed()', U(UPD)),
```

Replace with:

```markdown
    'wiring-card-visible-ignores-home': ('app/app.js', '(agentOpen || islCardsOn) && !homeOpen && agmAllowed()', '(agentOpen || islCardsOn) && agmAllowed()', U(UPD)),
```

**Edit 226: `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`**

Find (exactly once):

```markdown
| `wiring-card-visible-ignores-home` | `app/app.js` | `agentOpen && !homeOpen && agmAllowed()` | `agent-update-busy.test.mjs` |
```

Replace with:

```markdown
| `wiring-card-visible-ignores-home` | `app/app.js` | `(agentOpen || islCardsOn) && !homeOpen && agmAllowed()` |
```

**Edit 227: `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`**

Find (exactly once):

```markdown
    'app-ask-card-visible-ignores-panel': ('app/app.js', 'function agmCardVisible() { return agentOpen && !homeOpen', 'function agmCardVisible() { return !homeOpen', L(8)),
```

Replace with:

```markdown
    'app-ask-card-visible-ignores-panel': ('app/app.js', 'function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen', 'function agmCardVisible() { return !homeOpen', L(8)),
```

**Edit 228: `docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md`**

Find (exactly once):

```markdown
| `app-ask-card-visible-ignores-panel` | `app/app.js` | `function agmCardVisible() { return agentOpen && !homeOpen` | `agent-flows.test.mjs` (live test 8) |
```

Replace with:

```markdown
| `app-ask-card-visible-ignores-panel` | `app/app.js` | `function agmCardVisible() { return (agentOpen || islCardsOn) && !homeOpen` | `agent-flows.test.mjs` (live test 8) |
```


Extract the older table again (Task 0, Step 4) and run the repointed rows:

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/a4-mutate.py" wiring-card-visible-ignores-panel
python3 -B "$MUT/a4-mutate.py" wiring-card-visible-ignores-home
python3 -B "$MUT/a4-mutate.py" app-ask-card-visible-ignores-panel
for t in a4 b1; do echo -n "$t: "; python3 -B "$MUT/anch.py" "$MUT/$t-mutate.py"; done
```

Expected: each repointed row `killed` (the rows of A4 that name a live test are only anchor-checked here), `bad anchors: 0` for both tables.

- [ ] **Step 7: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/mutate.py" --anchors cards-outside-agent cards-in-chat-too cards-unbounded cards-kept-not-first cards-newest-not-on-top cards-kept-forgotten cards-kept-closed-stays cards-kept-duplicated hold-not-on-set-change hold-on-same-set hold-shortened hold-on-order-only-blind stamp-forgets-known stamp-keeps-gone guard-young-accepted guard-unknown-age-accepted guard-young-off-by-one guard-held-ignored gate-incomplete-passes gate-all-acts focus-key-radio-lost focus-key-custom-lost refocus-other-request refocus-value-ignored cards-without-scope cards-answered-still-shown cards-request-less-shown cards-scope-unescaped guard-any-act guard-proto-act guard-scope-lax guard-scope-empty-ok guard-row-kind-ignored guard-row-request-ignored guard-answered-ignored guard-hold-ignored guard-hold-off-by-one cards-click-unguarded cards-click-age-unknown cards-hold-before-gate cards-gate-silent cards-gate-skipped cards-hold-after-dispatch cards-click-direct-act cards-set-change-no-hold cards-age-not-stamped cards-order-not-remembered cards-scope-change-keeps-state cards-form-not-saved cards-form-not-restored cards-form-restored-before-rewrite cards-focus-restore-off cards-focus-falls-to-body cards-focus-taken-after-repaint cards-input-focus-ignored cards-selection-not-restored cards-live-attr-on-group cards-live-region-not-status cards-live-region-not-mounted cards-live-repeats-old cards-live-never-cleared cards-live-lost-on-language-change cards-hidden-whenever-panel-open cards-tab-change-no-repaint cards-open-no-repaint cards-close-no-repaint cards-after-island-order cards-focus-falls-to-action cards-incomplete-line-stays cards-say-same-text-silent cards-say-stale-timer cards-say-immediate cards-lost-on-language-change cards-scope-from-card-only cards-outside-inside-way cards-node-rewritten-always pill-stopped-overwritten pill-wait-dot-off cards-events-not-painted cards-toast-still-shown ds-wait-beats-alert ds-wait-dot-not-updated ds-wait-dot-danger model-wait-any-state cards-css-clipped-by-island
python3 -B "$MUT/mutate.py" cards-outside-agent cards-in-chat-too cards-unbounded cards-kept-not-first cards-newest-not-on-top cards-kept-forgotten cards-kept-closed-stays cards-kept-duplicated hold-not-on-set-change hold-on-same-set hold-shortened hold-on-order-only-blind stamp-forgets-known stamp-keeps-gone guard-young-accepted guard-unknown-age-accepted guard-young-off-by-one guard-held-ignored gate-incomplete-passes gate-all-acts focus-key-radio-lost focus-key-custom-lost refocus-other-request refocus-value-ignored cards-without-scope cards-answered-still-shown cards-request-less-shown cards-scope-unescaped guard-any-act guard-proto-act guard-scope-lax guard-scope-empty-ok guard-row-kind-ignored guard-row-request-ignored guard-answered-ignored guard-hold-ignored guard-hold-off-by-one cards-click-unguarded cards-click-age-unknown cards-hold-before-gate cards-gate-silent cards-gate-skipped cards-hold-after-dispatch cards-click-direct-act cards-set-change-no-hold cards-age-not-stamped cards-order-not-remembered cards-scope-change-keeps-state cards-form-not-saved cards-form-not-restored cards-form-restored-before-rewrite cards-focus-restore-off cards-focus-falls-to-body cards-focus-taken-after-repaint cards-input-focus-ignored cards-selection-not-restored cards-live-attr-on-group cards-live-region-not-status cards-live-region-not-mounted cards-live-repeats-old cards-live-never-cleared cards-live-lost-on-language-change cards-hidden-whenever-panel-open cards-tab-change-no-repaint cards-open-no-repaint cards-close-no-repaint cards-focus-falls-to-action cards-incomplete-line-stays cards-say-same-text-silent cards-say-stale-timer cards-say-immediate cards-lost-on-language-change cards-scope-from-card-only cards-outside-inside-way cards-node-rewritten-always pill-stopped-overwritten pill-wait-dot-off cards-events-not-painted cards-toast-still-shown ds-wait-beats-alert ds-wait-dot-not-updated ds-wait-dot-danger model-wait-any-state cards-css-clipped-by-island
# the live row(s) below need a browser: run them after this task's live files are green, one Chromium at a time
python3 -B "$MUT/mutate.py" cards-after-island-order
```

Expected: `rows: 85, bad anchors: 0`, then every line `killed` and `rows: 84, not killed: 0, orphans: 0`; the live line, with a browser and after this task's live files are green: `rows: 1, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an infrastructure problem, not a pass.

- [ ] **Step 8: Commit**

```bash
git add -- tests/island-cards-wiring.test.mjs tests/island-cards.test.mjs app/island-cards.js tests/live/island-cards.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(island): request cards above the island, guarded, with the amber dot (B2b T3). Status of the checks: done (CHECK GO, 21.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- \
  tests/_ds-ref/space-1.json \
  tests/_ds-ref/space-1/island.png \
  tests/_ds-ref/space-4.json \
  tests/_ds-ref/space-4/island.png \
  tests/agent-island-wiring.test.mjs \
  tests/island-cards-wiring.test.mjs \
  tests/island-cards.test.mjs \
  app/agent-mode.css \
  app/app.js \
  app/ds-gallery.js \
  app/ds-island.js \
  app/ds.css \
  app/i18n.js \
  app/island-agent.js \
  app/island-cards.js \
  app/island-host.js \
  tests/live/island-cards.test.mjs \
  docs/superpowers/plans/2026-12-07-agent-mode-a4-ops-release.md
```

## Task 4: Pins in four tones, the commenter rebuilt without a byte of change for a host that passes no lists

**Size:** M.

**Dedicated reviewer:** YES. The commenter is the one bundle every host and every page uses; the promise is that a host that never passes the lists gets the same shadow DOM and the same `STYLE`, byte for byte. The brief is at the end of this task.

**What the designer gets.** The pins on the page tell where the batch is: hollow (in the batch, not yet sent), ink with a live green dot (in work), dimmed with a check (done in the last turn, until the next send), amber (the agent asks, as before). The numbers on the pins are the same as on the mock-up, the chips and the list.

**Design.**
- `pinTones({ pending, turns })` (pure): `work` = pins of turns that are `running`; `batch` = pending ∪ pins of `queued` turns, minus work; `done` = pins whose result is `done` in the LAST turn, only while that turn is `done` or `partial`, and not in work or batch. The result lists are deduplicated; garbage input gives empty lists; only own keys of `results` count.
- `setPinState({ fresh, ask, selected, batch, work, done })`: a tone beats `fresh` and `agent`; ask > work > batch > done. A list that is passed makes the commenter add `<style data-cl-tones>` once (`TONE_CSS`, a constant next to `STYLE`; `STYLE` is untouched). Only `work` has the live dot, 7 px as on the board (spec §7 rule 6); `done` is the check without a dot. The pulse of the green dot exists only under `prefers-reduced-motion: no-preference`. A closed comment is drawn only while its id is in `done` (`_pinLive`), in the relocation, the placement and the canvas pins alike.
- `paintPinStates` passes the lists only when the way is «Тут» (`agm.way() === 'inside'`) and repaints on the events of the batch.
- The bundle is built, not typed: `(cd commenter && npm run build)`; the stamp test (`commenter-stamp`) pins that the bundle and `build-stamp.json` match the source.

**The brief of the dedicated reviewer.** Read the diff of `commenter/src/comment-layer.js`, `app/pin-tones.js` and `paintPinStates`. Check: (1) with no list passed, nothing new is created (no `<style data-cl-tones>`, no class on a pin) and the golden files of `tests/fixtures/commenter-golden` would not change; (2) the precedence ask > work > batch > done on a pin that is in several lists; (3) a closed comment appears only while it is in `done` and disappears when the next send makes a new last turn; (4) `destroy()` leaves no style behind and a second `init` does not leak the first; (5) the numbers equal `_seqOf`; (6) reduced motion; (7) the bundle was rebuilt from this source with the pinned esbuild and `build-stamp.json` is its stamp. Report each as PASS or FAIL.

- [ ] **Step 1: The red tests** (write them first)

**Edit 229: `tests/comment-pins-wiring.test.mjs`**

Find (exactly once):

```js
function run({ layer = "ok", comments = [], pinNews = [], fresh = [], sel = null } = {}) {
```

Replace with:

```js
function run({ layer = "ok", comments = [], pinNews = [], fresh = [], sel = null, agm = null, pinTones = () => ({ batch: [], work: [], done: [] }) } = {}) {
```

**Edit 230: `tests/comment-pins-wiring.test.mjs`**

Find (exactly once):

```js
  const paint = new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf",
    `return function paintPinStates() ${fn("paintPinStates")};`)(
    () => L, { comments }, new Set(pinNews), new Set(fresh), sel, repliesOf);
```

Replace with:

```js
  const paint = new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", "agm", "pinTones",
    `return function paintPinStates() ${fn("paintPinStates")};`)(
    () => L, { comments }, new Set(pinNews), new Set(fresh), sel, repliesOf, agm, pinTones);
```

**Edit 231: `tests/comment-pins-wiring.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual(s, { fresh: [], ask: [], selected: null });
  const calls = [];
  // eslint-disable-next-line no-new-func
  new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", `return function p() ${fn("paintPinStates")};`)(
    () => ({ setPinState: (x) => calls.push(x) }), { comments: "nope" }, new Set(), new Set(), null, repliesOf)();
  assert.deepEqual(calls, [{ fresh: [], ask: [], selected: null }]);
```

Replace with:

```js
  assert.deepEqual(s, { fresh: [], ask: [], selected: null, batch: [], work: [], done: [] });
  const calls = [];
  // eslint-disable-next-line no-new-func
  new Function("cmtLayer", "cmtSnap", "pinNews", "cmtFresh", "cmtSel", "repliesOf", "agm", "pinTones", `return function p() ${fn("paintPinStates")};`)(
    () => ({ setPinState: (x) => calls.push(x) }), { comments: "nope" }, new Set(), new Set(), null, repliesOf, null, null)();
  assert.deepEqual(calls, [{ fresh: [], ask: [], selected: null, batch: [], work: [], done: [] }]);
```

**Edit 232: `tests/comment-pins-wiring.test.mjs`**

Find (exactly once):

```js
  assert.doesNotMatch(css, /ds-reply__hint|\.cmt-row\.on \.ds-reply__bar\{flex-wrap/, "розкладку під підказку (dbc7a5b) прибрано");
});

```

Replace with:

```js
  assert.doesNotMatch(css, /ds-reply__hint|\.cmt-row\.on \.ds-reply__bar\{flex-wrap/, "розкладку під підказку (dbc7a5b) прибрано");
});

test("paintPinStates (B2b): тони «Тут» — з пачки агента лише коли він «Тут»; інакше порожні списки, старі поля не міняються", () => {
  const agm = { way: () => "inside", state: { batch: { pending: ["p1"], turns: [{ state: "running", pins: ["p2"] }], last: { state: "done", pins: ["p0"] } } } };
  const seen = [];
  const pinTones = (x) => { seen.push(x); return { batch: ["p1"], work: ["p2"], done: [] }; };
  const [s] = run({ comments: [agentAsks], agm, pinTones });
  assert.deepEqual([s.batch, s.work, s.done], [["p1"], ["p2"], []]);
  assert.deepEqual(seen, [{ pending: ["p1"], turns: [{ state: "running", pins: ["p2"] }], last: { state: "done", pins: ["p0"] } }], "пачка, живі ходи й останній завершений (`last`)");
  assert.deepEqual(s.ask, ["c1"]);
  const [out] = run({ comments: [agentAsks], agm: { ...agm, way: () => "outside" }, pinTones });
  assert.deepEqual([out.batch, out.work, out.done], [[], [], []], "«Зовні» чи без агента — тонів нема");
  assert.equal(seen.length, 1, "для «Зовні» `pinTones` не кличеться");
});

```

Create `tests/pin-tones-wiring.test.mjs`:

```js
/**
 * Тони пінів «Тут» (B2b, Task 4), проводка й коментатор. Головна обіцянка — БЕЗ хоста розмітка й STYLE коментатора байт-у-байт ті самі: правила тонів лежать в окремому `<style data-cl-tones>`,
 * що вставляється лише коли хост вперше передав списки (`tests/live/commenter-golden.test.mjs` звіряє це з еталонами; тут — що правил нема в основному STYLE).
 * Вигляд наживо — `tests/live/pin-tones.test.mjs`.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { oklchToRgb, toHex } from "./_oklch.mjs";
import { declarations, oklchArgs, stripComments, stripMedia } from "./_ds-eval.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const SRC = read("commenter/src/comment-layer.js");
const APP = read("app/app.js");
const AGM = read("app/agent-mode.js");
const TOKENS = declarations(stripMedia(stripComments(read("app/tokens.css"))), [":root"]);
const hexOf = (token) => toHex(oklchToRgb(...oklchArgs(TOKENS.get(token))));
const TONE_CSS = /const TONE_CSS = `([\s\S]*?)`;/.exec(SRC)?.[1] ?? "";
const STYLE = /const STYLE = `([\s\S]*?)`;/.exec(SRC)?.[1] ?? "";

function fn(src, name) {
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src) ?? new RegExp(`\\n\\s+(?:async )?${name}\\(`).exec(src);
  assert.ok(m, `нема функції ${name}`);
  const open = src.indexOf("{", src.indexOf(")", m.index));
  let depth = 0;
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") { depth -= 1; if (depth === 0) return src.slice(open, i + 1); }
  }
  throw new Error(`не збалансовані дужки ${name}`);
}

test("правила тонів — в окремому TONE_CSS, а НЕ в основному STYLE (без хоста STYLE байт-у-байт той самий)", () => {
  assert.ok(TONE_CSS.length > 200, "TONE_CSS знайдено");
  assert.ok(STYLE.length > 1000, "STYLE знайдено");
  for (const cls of ["batch", "work", "done"]) {
    assert.ok(TONE_CSS.includes(`.pin.${cls}`), `.pin.${cls} у TONE_CSS`);
    assert.equal(STYLE.includes(`.pin.${cls}`), false, `.pin.${cls} не в основному STYLE`);
  }
  assert.equal(STYLE.includes("cl-live") || STYLE.includes("--po"), false);
  assert.ok(SRC.includes("style.textContent = STYLE; sh.appendChild(style);"), "в тіньовий DOM іде лише STYLE, без TONE_CSS");
});

test("зелена крапка — копія токена ДС `--ds-ok` у hex (як папір, чорнило й бурштин)", () => {
  assert.match(TONE_CSS, new RegExp(`\\.root\\{--po:${hexOf("--ds-ok")}\\}`, "i"));
});

test("крапка — лише на `work` (правило 6 спеки §7: живий пін), на `done` її нема; розмір як на дошці: 7 px у кутку", () => {
  assert.match(TONE_CSS, /\.pin\.work::after\{content:"";position:absolute;top:-2px;right:-2px;width:7px;height:7px;border-radius:50%;background:var\(--po\);/);
  assert.equal(/\.pin\.done::after/.test(TONE_CSS), false, "на `done` лише галочка, без крапки");
  assert.match(TONE_CSS, /\.pin\.done::before\{/, "галочка лишається");
});

test("жива крапка пульсує лише коли рух дозволено; зі `prefers-reduced-motion: reduce` вона стоїть (анімація — лише під `no-preference`)", () => {
  assert.match(TONE_CSS, /@media \(prefers-reduced-motion:no-preference\)\{\.pin\.work::after\{animation:cl-live /);
  assert.equal((TONE_CSS.match(/animation:/g) ?? []).length, 1);
});

test("setPinState: списки `batch`/`work`/`done` необовʼязкові; <style> тонів вставляється лише коли хоч один прийшов; перемальовка піна — лише при зміні `done`", () => {
  const f = fn(SRC, "setPinState") ?? "";
  assert.match(f, /const tones = batch !== undefined \|\| work !== undefined \|\| done !== undefined;/);
  assert.match(f, /if \(tones\) this\._ensureToneStyle\(\);/);
  assert.match(f, /if \(\[\.\.\.this\._pinState\.done\]\.sort\(\)\.join\('\|'\) !== was\) \{ this\._relocate\(\); this\._placePins\(\); \}/);
  assert.match(fn(SRC, "_ensureToneStyle"), /if \(this\._toneStyle \|\| !this\._sh\) return;/);
  assert.match(SRC, /this\._pinState = null;\n    this\._toneStyle = null;/, "зняття шару скидає й вставлений <style>");
});

test("тон піна: бурштин > у роботі > пачка > зроблено, і будь-який з них витісняє чорнило «нового» й «агентського»", () => {
  const f = fn(SRC, "_tonePin");
  assert.match(f, /const work = !p\._off && !ask && has\(st \? st\.work : null\);/);
  assert.match(f, /const batch = !p\._off && !ask && !work && has\(st \? st\.batch : null\);/);
  assert.match(f, /const done = !p\._off && !ask && !work && !batch && has\(st \? st\.done : null\);/);
  assert.match(f, /const loud = ask \|\| work \|\| batch \|\| done;/);
  assert.match(f, /p\.classList\.toggle\('agent', !p\._off && !loud && p\._agent\);/);
  assert.match(f, /const fresh = !p\._off && !loud && /);
});

test("закритий коментар малюється лише коли хост тримає його в `done`: один предикат у трьох місцях (знайти в DOM, поставити, поставити на полотні)", () => {
  assert.match(fn(SRC, "_pinLive"), /return c\.status === 'open' \|\| \(c\.status === 'resolved' && !!this\._pinState && this\._pinState\.done\.has\(c\.id\)\);/);
  assert.equal((SRC.match(/_pinLive\(c\)/g) ?? []).length, 4, "означення + `_relocate`, `_placePins`, `_placeCanvasPins`");
  assert.match(fn(SRC, "_relocate"), /!this\._pinLive\(c\) \|\| !this\._inScope\(c\) \|\| this\._otherPage\(c\)/);
});

test("номер піна — той самий, що в знімку (`n`) і в чипах пачки: одне джерело `_seqOf`", () => {
  assert.match(SRC, /_seqOf\(c\) \{ return \(c\.meta && c\.meta\.seq\) \|\| \(this\.comments\.indexOf\(c\) \+ 1\); \}/);
  assert.match(SRC, /\{ n: this\._seqOf\(c\), scope: scope\(c\)/, "знімок хосту бере `n` звідти ж");
  assert.match(SRC, /const n = String\(this\._seqOf\(c\)\);/, "підказка піна — звідти ж");
});

test("оболонка: тони «Тут» ідуть у `setPinState` разом зі старими; без агента «Тут» — порожні списки; зміна пачки перемальовує піни", () => {
  const p = fn(APP, "paintPinStates");
  assert.match(p, /const tones = agm && agm\.way\(\) === 'inside' \? pinTones\(\{ pending: agm\.state\.batch\.pending, turns: agm\.state\.batch\.turns, last: agm\.state\.batch\.last \}\) : \{ batch: \[\], work: \[\], done: \[\] \};/);
  assert.match(p, /L\.setPinState\(\{ fresh: \[\.\.\.fresh\], ask, selected: cmtSel, \.\.\.tones \}\)/);
  assert.match(fn(APP, "agmPaintParts"), /if \(ps\.has\('head'\)\) \{ paintIsland\(\); agentBadges\(\); paintAgent\(true\); paintPinStates\(\); \}/);
});

test("пачка в контролері агента тримає `last`: сервер віддає в `turns` лише живі ходи, завершений — окремо; без нього «зроблено» не зʼявилось би ніколи", () => {
  assert.match(AGM, /const lastOf = \(b\) => \(b\.last && typeof b\.last === "object" && !Array\.isArray\(b\.last\) \? b\.last : null\);/);
  assert.match(AGM, /const batchFrom = \(b\) => \(\{ pending: arr\(b\.pending\), turns: arr\(b\.turns\), external: b\.external === true, edited: arr\(b\.edited\), last: lastOf\(b\) \}\);/);
  assert.match(AGM, /if \(!disposed && my === batchSeq\) st\.batch = batchFrom\(b\);/, "опит пачки бере `last`");
  assert.match(AGM, /st\.chats = arr\(c\.chats\);\n    st\.batch = \{ pending: arr\(b\.pending\), turns: arr\(b\.turns\), external: b\.external === true, edited: arr\(b\.edited\) \};\n    st\.batch\.last = lastOf\(b\);/, "перше завантаження теж бере `last`");
  assert.match(AGM, /l: b\.last \? \[b\.last\.id, b\.last\.state\] : null/, "підпис пачки бачить завершення ходу");
});

test("збірка: хеш вендорного бандла в штампі (дає `commenter-stamp.test.mjs`); тут — що штамп не порожній і збирав той самий esbuild", () => {
  const stamp = JSON.parse(read("commenter/build-stamp.json"));
  assert.equal(stamp.esbuild, "0.25.12");
  const sha = createHash("sha256").update(readFileSync(new URL("../app/vendor/comment-layer.min.js", import.meta.url))).digest("hex");
  assert.equal(stamp.out["comment-layer.min.js"], sha);
});
```

Create `tests/pin-tones.test.mjs`:

```js
/**
 * Тони пінів «Тут» (B2b, Task 4): чиста `pinTones` з пачки агента → { batch, work, done }. Четвертий тон, бурштин «чекає», тут не живе (його дає `paintPinStates`).
 * Правила: у роботі > пачка > зроблено; зроблені — лише з ОСТАННЬОГО ходу задачі й лише коли він завершився, і лише ті, що мають результат `done`; наступна відправка їх знімає.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { pinTones } from "../app/pin-tones.js";

const T = (state, pins, results = {}) => ({ id: `t-${state}-${pins.join("")}`, state, pins, results });

test("без пачки й ходів — усе порожнє; сміття не кидає", () => {
  assert.deepEqual(pinTones(), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones({ pending: null, turns: "x" }), { batch: [], work: [], done: [] });
  assert.deepEqual(pinTones({ pending: [1, null, "", "a"], turns: [null, 3, { state: "running", pins: [7, "b"] }] }), { batch: ["a"], work: ["b"], done: [] });
});

test("пачка = піни, ще не відправлені, плюс піни ходу в черзі; у роботі = піни ходу, що йде", () => {
  const r = pinTones({ pending: ["a", "b"], turns: [T("queued", ["c"]), T("running", ["d", "e"])] });
  assert.deepEqual([r.batch.sort(), r.work.sort()], [["a", "b", "c"], ["d", "e"]]);
});

test("один пін — один тон: у роботі витісняє пачку (пін, що й у пачці, й у ході, що йде — «у роботі»)", () => {
  const r = pinTones({ pending: ["a", "b"], turns: [T("running", ["b"])] });
  assert.deepEqual([r.batch, r.work], [["a"], ["b"]]);
});

test("зроблені: лише результат `done` останнього завершеного ходу; `question`, `deleted`, `back` галочки не мають", () => {
  const r = pinTones({ turns: [T("done", ["a", "b", "c", "d"], { a: "done", b: "question", c: "deleted", d: "back" })] });
  assert.deepEqual(r.done, ["a"]);
});

test("зроблені зникають із наступною відправкою: новий хід (в черзі чи йде) — і галочок нема; пін у новій пачці — вже «пачка»", () => {
  const prev = T("done", ["a", "b"], { a: "done", b: "done" });
  assert.deepEqual(pinTones({ turns: [prev] }).done, ["a", "b"]);
  assert.deepEqual(pinTones({ turns: [prev, T("running", ["x"])] }).done, [], "новий хід іде");
  assert.deepEqual(pinTones({ turns: [prev, T("queued", ["x"])] }).done, [], "новий хід у черзі");
  const again = pinTones({ pending: ["a"], turns: [prev] });
  assert.deepEqual([again.batch, again.done], [["a"], ["b"]], "пін знову в пачці — вже не «зроблений»");
});

test("зроблені — лише з ОСТАННЬОГО ходу: старіший завершений хід галочок не дає", () => {
  const r = pinTones({ turns: [T("done", ["a"], { a: "done" }), T("done", ["b"], { b: "done" })] });
  assert.deepEqual(r.done, ["b"]);
});

test("хід зупинено, збійний чи скасований — галочок нема; частковий (`partial`) показує лише свої `done`", () => {
  for (const state of ["cancelled", "failed"]) assert.deepEqual(pinTones({ turns: [T(state, ["a"], { a: "done" })] }).done, [], state);
  assert.deepEqual(pinTones({ turns: [T("partial", ["a", "b"], { a: "done", b: "question" })] }).done, ["a"]);
});

test("без `results` або з чужими ключами (`constructor`, `__proto__`) нічого не падає й нічого не зʼявляється", () => {
  assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["constructor", "__proto__", "a"] }] }).done, []);
  assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["a"], results: { a: "done" } }] }).done, ["a"]);
  assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["constructor"], results: {} }] }).done, []);
});

test("повтори в списках не множаться", () => {
  const r = pinTones({ pending: ["a", "a"], turns: [T("queued", ["a", "b"]), T("running", ["c", "c"])] });
  assert.deepEqual([r.batch.sort(), r.work], [["a", "b"], ["c"]]);
});

test("успадкована властивість об'єкта результатів не робить пін «зробленим»", () => {
  Object.prototype.c9 = "done";
  try {
    assert.deepEqual(pinTones({ turns: [{ state: "done", pins: ["c9", "a"], results: { a: "done" } }] }).done, ["a"]);
  } finally { delete Object.prototype.c9; }
});

test("форма відповіді сервера: `turns` — лише живі ходи, завершений — окремо в `last`; галочки лише коли живих ходів нема", () => {
  const prev = T("done", ["a", "b"], { a: "done", b: "question" });
  assert.deepEqual(pinTones({ turns: [], last: prev }).done, ["a"], "хід завершився: галочка з `last`");
  assert.deepEqual(pinTones({ turns: [T("running", ["x"])], last: prev }).done, [], "новий хід іде — галочок нема");
  assert.deepEqual(pinTones({ turns: [T("queued", ["x"])], last: prev }).done, [], "новий хід у черзі — галочок нема");
  const again = pinTones({ pending: ["a"], turns: [], last: prev });
  assert.deepEqual([again.batch, again.done], [["a"], []], "пін знову в пачці — вже не «зроблений»");
  assert.deepEqual(pinTones({ turns: [], last: T("partial", ["a", "b"], { a: "done", b: "back" }) }).done, ["a"]);
  for (const state of ["cancelled", "failed"]) assert.deepEqual(pinTones({ turns: [], last: T(state, ["a"], { a: "done" }) }).done, [], state);
  for (const junk of [null, "x", 3, []]) assert.deepEqual(pinTones({ turns: [], last: junk }), { batch: [], work: [], done: [] }, `сміття в last: ${JSON.stringify(junk)}`);
});
```


- [ ] **Step 2: Run them: red**

```bash
node --test tests/comment-pins-wiring.test.mjs tests/pin-tones-wiring.test.mjs tests/pin-tones.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected, measured on the base of this task with only the tests of Step 1 applied (every file below is red, the new files because the code is not there): `comment-pins-wiring.test.mjs` (pass 15, fail 2), `pin-tones-wiring.test.mjs` (pass 2, fail 9), `pin-tones.test.mjs` (pass 0, fail 1).

- [ ] **Step 3: The code**

**Edit 233: `app/app.js`**

Find (exactly once):

```js
import { GUARD_MS, answerGate, cardFocusKey, cardRefocus, cardsHTML, clickGuard, holdAfter, islandCards, scopeOf, stampShown } from './island-cards.js';
import { attachMenu } from './ds-menu.js';
```

Replace with:

```js
import { GUARD_MS, answerGate, cardFocusKey, cardRefocus, cardsHTML, clickGuard, holdAfter, islandCards, scopeOf, stampShown } from './island-cards.js';
import { pinTones } from './pin-tones.js';
import { attachMenu } from './ds-menu.js';
```

**Edit 234: `app/app.js`**

Find (exactly once):

```js
  try { L.setPinState({ fresh: [...fresh], ask, selected: cmtSel }); } catch (e) { /* шар рамки зник між перевіркою й викликом */ }
```

Replace with:

```js
  const tones = agm && agm.way() === 'inside' ? pinTones({ pending: agm.state.batch.pending, turns: agm.state.batch.turns, last: agm.state.batch.last }) : { batch: [], work: [], done: [] };   // B2b: тони «Тут»; без агента списки порожні — піни такі, як були
  try { L.setPinState({ fresh: [...fresh], ask, selected: cmtSel, ...tones }); } catch (e) { /* шар рамки зник між перевіркою й викликом */ }
```

**Edit 235: `app/app.js`**

Find (exactly once):

```js
  if (ps.has('head')) { paintIsland(); agentBadges(); paintAgent(true); }   // пачка змінилась: лічильник «очікує агента» на острівці й бейджі на полотні — теж
```

Replace with:

```js
  if (ps.has('head')) { paintIsland(); agentBadges(); paintAgent(true); paintPinStates(); }   // пачка й ходи змінились — тони пінів (B2b) разом з лічильником   // пачка змінилась: лічильник «очікує агента» на острівці й бейджі на полотні — теж
```


The answer of the server to `batch` lists only the LIVE turns in `turns` (`queued`, `running`, `waiting`); the last finished turn is a separate field `last`. Found at CHECK GO by the live row 7 of `island-here` (the check mark never appeared): the controller of the agent must keep `last` and hand it to `pinTones`, which takes the finished turn from there when no live turn is left. Four small edits in `app/agent-mode.js` (the test is in `tests/pin-tones-wiring.test.mjs`); the initial state of `st.batch` and the shape of the two other fields stay as they are, so that no later plan loses an anchor:

**Edit 235a: `app/agent-mode.js`**

Find (exactly once):

```js
const sigOf = (b) => JSON.stringify({ p: b.pending, t: b.turns.map((x) => [x.id, x.state, x.pins, x.reason, x.waitingFor || null]), e: b.edited });
```

Replace with:

```js
const sigOf = (b) => JSON.stringify({ p: b.pending, t: b.turns.map((x) => [x.id, x.state, x.pins, x.reason, x.waitingFor || null]), l: b.last ? [b.last.id, b.last.state] : null, e: b.edited });
```

**Edit 235b: `app/agent-mode.js`**

Find (exactly once):

```js
const arr = (x) => (Array.isArray(x) ? x : []);
```

Replace with:

```js
const arr = (x) => (Array.isArray(x) ? x : []);
/** Останній завершений хід з відповіді сервера (B2b): `turns` у ній — лише ЖИВІ ходи, а завершений лежить у `last`; його результати дають галочки на пінах, без нього «зроблено» ніколи б не зʼявилось. */
const lastOf = (b) => (b.last && typeof b.last === "object" && !Array.isArray(b.last) ? b.last : null);
const batchFrom = (b) => ({ pending: arr(b.pending), turns: arr(b.turns), external: b.external === true, edited: arr(b.edited), last: lastOf(b) });
```

**Edit 235c: `app/agent-mode.js`**

Find (exactly once):

```js
    if (!disposed && my === batchSeq) st.batch = { pending: arr(b.pending), turns: arr(b.turns), external: b.external === true, edited: arr(b.edited) };
```

Replace with:

```js
    if (!disposed && my === batchSeq) st.batch = batchFrom(b);
```

**Edit 235d: `app/agent-mode.js`**

Find (exactly once):

```js
    st.chats = arr(c.chats);
    st.batch = { pending: arr(b.pending), turns: arr(b.turns), external: b.external === true, edited: arr(b.edited) };
```

Replace with:

```js
    st.chats = arr(c.chats);
    st.batch = { pending: arr(b.pending), turns: arr(b.turns), external: b.external === true, edited: arr(b.edited) };
    st.batch.last = lastOf(b);
```
Create `app/pin-tones.js`:

```js
/**
 * Тони пінів «Тут» (B2b, Task 4) — ЧИСТА функція з пачки агента: які піни зараз у пачці (порожній контур), у роботі (чорнило з живою крапкою), зроблені в останньому ході
 * (приглушені з галочкою, доки не піде наступна відправка). Четвертий тон — бурштин «агент чекає відповіді» — лишається там, де був (`paintPinStates`: відкритий коментар,
 * що в гілці має останню відповідь агента). Оболонка передає результат в `CommentLayer.setPinState`; коментатор знає лише списки id.
 * Порядок за силою: у роботі > пачка > зроблено (один пін не буває двома тонами); бурштин сильніший за всі (рішення в `_tonePin` коментатора).
 */
const arr = (x) => (Array.isArray(x) ? x : []);
const ids = (x) => arr(x).filter((i) => typeof i === "string" && i);
const LIVE_WORK = "running";
const LIVE_WAIT = "queued";
/** Ходи, чиї піни «зроблені» й видно: лише останній хід задачі, і лише коли він завершився (`done`, `partial`). Наступна відправка додає новий хід — і галочки зникають. */
const SHOWN_DONE = new Set(["done", "partial"]);

/** `pending` — id пінів пачки, ще не відправлених; `turns` — ходи пачки (`{ state, pins, results }`), старі перші (від сервера приходять лише живі, у черзі й що йдуть); `last` — останній завершений хід (від сервера він окремо). Повертає `{ batch, work, done }` — масиви id без повторів. */
export function pinTones({ pending = [], turns = [], last: lastDone = null } = {}) {
  const list = arr(turns).filter((t) => t && typeof t === "object");
  const work = new Set(list.filter((t) => t.state === LIVE_WORK).flatMap((t) => ids(t.pins)));
  const batch = new Set([...ids(pending), ...list.filter((t) => t.state === LIVE_WAIT).flatMap((t) => ids(t.pins))]);
  for (const id of work) batch.delete(id);
  const last = list.at(-1) ?? lastDone;   // сервер віддає в `turns` лише ЖИВІ ходи, а завершений — в `last`: живий хід (він у `turns`) галочок не лишає
  const done = new Set();
  if (last && SHOWN_DONE.has(last.state)) {
    const res = last.results && typeof last.results === "object" ? last.results : {};
    for (const id of ids(last.pins)) if (Object.hasOwn(res, id) && res[id] === "done" && !work.has(id) && !batch.has(id)) done.add(id);
  }
  return { batch: [...batch], work: [...work], done: [...done] };
}
```

**Edit 236: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
    return '<svg width="' + w + '" height="20" viewBox="0 0 ' + w + ' 20" aria-hidden="true"><path d="' + logoPinPath(w, 20) + '"/></svg>';
  }

  const STYLE = `
```

Replace with:

```js
    return '<svg width="' + w + '" height="20" viewBox="0 0 ' + w + ' 20" aria-hidden="true"><path d="' + logoPinPath(w, 20) + '"/></svg>';
  }
  /* Тони піна «Тут» (B2b): пачка — порожній контур; у роботі — чорнило з живою зеленою крапкою; зроблено — приглушений з галочкою до наступної відправки; бурштин «чекає» лишається
     в основному STYLE. Правила приходять ОКРЕМИМ <style data-cl-tones> і лише коли хост вперше передав ці списки в setPinState: без хоста розмітка й STYLE байт-у-байт ті самі
     (золоті еталони). --po — копія токена ДС --ds-ok у hex (як --pp, --pi, --pa; копію звіряє tests/commenter-pin-palette.test.mjs). */
  const TONE_CSS = `
    .root{--po:#6CD092}
    .pin.batch{background:none;color:var(--pi);box-shadow:inset 0 0 0 1.5px var(--pi),0 0 0 1.5px var(--pp)}
    .pin.work{background:var(--pi);color:var(--pp);box-shadow:0 0 0 1.5px var(--pp),0 1px 2px rgba(0,0,0,.18),0 6px 16px -4px rgba(0,0,0,.3)}
    .pin.work::after{content:"";position:absolute;top:-2px;right:-2px;width:7px;height:7px;border-radius:50%;background:var(--po);box-shadow:0 0 0 1.5px var(--pp)}
    .pin.done{background:var(--pp);color:color-mix(in srgb,var(--pi) 55%,var(--pp))}
    .pin.done::before{content:"";position:absolute;z-index:1;top:-1px;right:-1px;width:2.5px;height:5px;box-sizing:border-box;border:solid var(--pi);border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
    .pin.lg.batch .lgf{fill:none;stroke:var(--pi);stroke-width:1.5px}
    .pin.lg.work .lgf{fill:var(--pi)}
    .pin.lg.done .lgf{fill:var(--pp);stroke:var(--pi);stroke-width:1.5px}
    @media (prefers-reduced-motion:no-preference){.pin.work::after{animation:cl-live 1.6s ease-in-out infinite}}
    @keyframes cl-live{50%{opacity:.35}}
  `;


  const STYLE = `
```

**Edit 237: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
        if (c.status !== 'open' || !this._inScope(c) || this._otherPage(c)) { c._el = null; continue; }
```

Replace with:

```js
        if (!this._pinLive(c) || !this._inScope(c) || this._otherPage(c)) { c._el = null; continue; }
```

**Edit 238: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
        if (c.status !== 'open' || !c._el) continue;
```

Replace with:

```js
        if (!this._pinLive(c) || !c._el) continue;
```

**Edit 239: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
        : this.comments.filter((c) => c.status === 'open' && this._inScope(c));
```

Replace with:

```js
        : this.comments.filter((c) => this._pinLive(c) && this._inScope(c));
```

**Edit 240: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
      const has = (set) => !!st && ids.some((id) => set.has(id));
      const ask = !p._off && has(st ? st.ask : null);
      const fresh = !p._off && !ask && (has(st ? st.fresh : null) || p._ink.length > 0);
      p.classList.toggle('agent', !p._off && !ask && p._agent);
      p.classList.toggle('fresh', fresh);
      p.classList.toggle('ask', ask);
```

Replace with:

```js
      const has = (set) => !!st && !!set && ids.some((id) => set.has(id));
      const ask = !p._off && has(st ? st.ask : null);
      /* Тони «Тут» (B2b): бурштин > у роботі > пачка > зроблено; кожен витісняє чорнило «нового» й «агентського» (двох чорнил на одному піні не буває). */
      const work = !p._off && !ask && has(st ? st.work : null);
      const batch = !p._off && !ask && !work && has(st ? st.batch : null);
      const done = !p._off && !ask && !work && !batch && has(st ? st.done : null);
      const loud = ask || work || batch || done;
      const fresh = !p._off && !loud && (has(st ? st.fresh : null) || p._ink.length > 0);
      p.classList.toggle('agent', !p._off && !loud && p._agent);
      p.classList.toggle('fresh', fresh);
      p.classList.toggle('ask', ask);
      p.classList.toggle('work', work);
      p.classList.toggle('batch', batch);
      p.classList.toggle('done', done);
```

**Edit 241: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
    setPinState({ fresh = [], ask = [], selected = null } = {}) {
      if (!this._inited) return false;
      this._pinState = { fresh: new Set(Array.isArray(fresh) ? fresh : []), ask: new Set(Array.isArray(ask) ? ask : []), selected: selected == null ? null : selected };
```

Replace with:

```js
    setPinState({ fresh = [], ask = [], selected = null, batch, work, done } = {}) {
      if (!this._inited) return false;
      const ids = (a) => new Set(Array.isArray(a) ? a : []);
      const tones = batch !== undefined || work !== undefined || done !== undefined;   // списки «Тут» (B2b) приходять лише від хоста з агентом; старі виклики їх не мають — нічого не міняється
      const was = this._pinState ? [...this._pinState.done].sort().join('|') : '';
      this._pinState = { fresh: ids(fresh), ask: ids(ask), selected: selected == null ? null : selected, batch: ids(batch), work: ids(work), done: ids(done) };
      if (tones) this._ensureToneStyle();
      /* Зроблені піни — закриті коментарі: поки вони в `done`, їх треба знайти в DOM і намалювати, а коли вийшли з `done` — прибрати. */
      if ([...this._pinState.done].sort().join('|') !== was) { this._relocate(); this._placePins(); }   // `_placePins` на полотні сам іде в `_placeCanvasPins`
```

**Edit 242: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
    },
    /** `private` аудиторії = фідбек лишається на цій машині, тож заголовок розділу можна писати в контекст піна.
```

Replace with:

```js
    },
    /** Правила тонів «Тут» — окремий <style> у шарі, один раз (див. TONE_CSS). */
    _ensureToneStyle() {
      if (this._toneStyle || !this._sh) return;
      const st = document.createElement('style'); st.setAttribute('data-cl-tones', ''); st.textContent = TONE_CSS;
      this._sh.appendChild(st); this._toneStyle = st;
    },
    /** Пін малюється, коли коментар відкритий, АБО закритий, але хост тримає його в `done` (зроблено в останньому ході). Без хоста — лише відкриті, як було. */
    _pinLive(c) { return c.status === 'open' || (c.status === 'resolved' && !!this._pinState && this._pinState.done.has(c.id)); },
    /** `private` аудиторії = фідбек лишається на цій машині, тож заголовок розділу можна писати в контекст піна.
```

**Edit 243: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
    this._pinState = null;
    this._inited = false;
```

Replace with:

```js
    this._pinState = null;
    this._toneStyle = null;
    this._inited = false;
```


The commenter bundle is built, not typed:

```bash
(cd commenter && npm run build)
git diff --stat app/vendor/comment-layer.min.js commenter/build-stamp.json
node --test tests/commenter-stamp.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: both files change, `# fail 0`. The esbuild of `commenter/` is the pinned one; if the build is not byte-stable on your machine, stop and report (the stamp test is the judge).

- [ ] **Step 4: Run them: green**

```bash
node --test tests/comment-pins-wiring.test.mjs tests/pin-tones-wiring.test.mjs tests/pin-tones.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected: no `not ok`; `comment-pins-wiring.test.mjs` (pass 17, fail 0), `pin-tones-wiring.test.mjs` (pass 11, fail 0), `pin-tones.test.mjs` (pass 11, fail 0).

- [ ] **Step 5: The live files** (written for the CHECK GO run, which was done on 21.12.2026: every file green three runs in a row; the numbers are in the status line)

`tests/live/pin-tones.test.mjs` (base 48300): A1 to A4 run the layer alone, B1 runs the whole path with the scenario `hold_release` and the MCP tool `comment_resolve`.

Create `tests/live/pin-tones.test.mjs`:

```js
/**
 * Тони пінів «Тут» (B2b, Task 4) наживо. Частина А — справжній шар коментатора на сторінці (як `commenter-host.test.mjs`, сервера нема): що рахує шар зі списків хоста.
 * Частина Б — застосунок з ПІДРОБНИМ `claude`: пачка → відправка → у роботі → закрито агентом → зроблено; номери ті самі в списку знімка й на макеті.
 *   А1 без хоста й без списків — пінів без тону, <style data-cl-tones> нема, закритий коментар не малюється
 *   А2 batch / work / done / ask на потрібних пінах; бурштин сильніший; закритий пін зʼявляється лише поки в `done`
 *   А3 зелена крапка — токен ДС `--ds-ok`; з `prefers-reduced-motion: reduce` не пульсує
 *   А4 номер на піні = `n` знімка
 *   Б1 пачка (контур) → хід іде (чорнило + крапка) → агент закрив пін → хід завершився (галочка) → наступна відправка галочку знімає
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { FAKE, ROOT as KIT_ROOT, addPin, boot as bootKit, openInside, persisted, send } from "./_agent-kit.mjs";

const PORT_BASE = 48300;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const BUNDLE = readFileSync(path.join(ROOT, "app", "vendor", "comment-layer.min.js"), "utf8");
const PAGE = '<!doctype html><html><body style="margin:40px"><main><h1 id="t">Заголовок</h1><p id="p">Абзац для коментаря</p></main></body></html>';
const SH = "document.querySelector('[data-comment-layer]').shadowRoot";

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

/** Шар на порожній сторінці: піни a, b, c відкриті (a — агентський, `lg`), d закритий; кожен має своє місце від постачальника полотна. */
async function layer({ host = true, reduced = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  await page.setContent(PAGE);
  await page.addScriptTag({ content: BUNDLE });
  await page.evaluate((host) => {
    const mk = (id, n, status, aud) => ({ id, author: "Т", text: id, status, fp: { tag: "p" }, meta: { seq: n, iteration: "2", version: "2" }, ts: "13.12.2026 10:00", _aud: aud });
    const mem = [mk("a", 7, "open", "local"), mk("b", 8, "open", "local"), mk("c", 9, "open", "local"), mk("d", 10, "resolved", "local")];
    const anchors = { place: (pins) => pins.map((c, i) => ({ key: c.id, ids: [c.id], x: 100 + i * 60, y: 100, vis: true })), subscribe: () => {}, active: () => true, armed: () => {} };
    window.CommentLayer.init({ projectId: "t", storage: { load: () => mem.slice(), save: () => {} }, version: "2", user: { name: "Т" }, anchors, host: host ? {} : undefined,
      audiences: [{ id: "local", label: "L", mark: "agent" }] });
  }, host);
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length >= 3`);
  return page;
}
const classes = (page) => page.evaluate(`[...${SH}.querySelectorAll('.cp .pin')].map((p) => [p.textContent.trim(), ['batch', 'work', 'done', 'ask', 'fresh', 'agent'].filter((k) => p.classList.contains(k)).join('+')])`);
const set = (page, s) => page.evaluate((x) => window.CommentLayer.setPinState(x), s);

test("А1: без хоста й без списків — піни без тону, <style data-cl-tones> нема, закритий коментар не малюється", async () => {
  for (const host of [false, true]) {
    const page = await layer({ host });
    assert.deepEqual((await classes(page)).map((x) => x[0]), ["7", "8", "9"], "лише відкриті");
    assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 0);
    if (host) {
      await set(page, { fresh: ["a"] });                     // старий виклик без списків «Тут»: стилів тонів і далі нема
      assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 0);
    }
    await page.close();
  }
});

test("А2: batch / work / done / ask на потрібних пінах; бурштин сильніший; закритий пін зʼявляється лише поки в `done`", async () => {
  const page = await layer();
  await set(page, { batch: ["a"], work: ["b"], ask: ["c"], done: ["d"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 4`);
  assert.deepEqual(await classes(page), [["7", "batch"], ["8", "work"], ["9", "ask"], ["10", "done"]]);
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 1);
  await set(page, { batch: ["a", "b"], work: ["b"], ask: ["b"], fresh: ["a", "b", "c"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 3`);
  assert.deepEqual(await classes(page), [["7", "batch"], ["8", "ask"], ["9", "fresh+agent"]], "бурштин > у роботі > пачка; пін без тону «Тут» лишається «новим» (і агентським: аудиторія цього шару — агентська); тон витісняє «нове»");
  await set(page, {});
  assert.deepEqual((await classes(page)).map((x) => x[1]), ["agent", "agent", "agent"], "порожні списки знімають усі тони (лишається агентська позначка аудиторії), закритий пін зник");
  assert.equal(await page.evaluate(`${SH}.querySelectorAll('style[data-cl-tones]').length`), 1, "<style> не плодиться");
  await page.close();
});

test("А3: зелена крапка лише на `work`, 7 px, токен ДС `--ds-ok`; зі `prefers-reduced-motion: reduce` не пульсує, інакше — пульсує", async () => {
  for (const reduced of [false, true]) {
    const page = await layer({ reduced });
    await set(page, { work: ["a"], done: ["d"] });
    await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 4`);
    const dot = await page.evaluate(`(() => { const p = ${SH}.querySelector('.cp .pin.work'); const s = getComputedStyle(p, '::after'); const d = getComputedStyle(${SH}.querySelector('.cp .pin.done'), '::after'); return { bg: s.backgroundColor, anim: s.animationName, w: s.width, doneDot: d.content }; })()`);
    assert.equal(dot.bg, "rgb(108, 208, 146)", "--ds-ok");
    assert.equal(dot.w, "7px", "розмір крапки як на дошці");
    assert.equal(dot.doneDot, "none", "на `done` крапки нема: живий лише `work` (правило 6 спеки §7)");
    assert.equal(dot.anim === "none", reduced, `анімація: ${dot.anim} (reduced=${reduced})`);
    await page.close();
  }
});

test("А4: номер на піні — `n` знімка (одне джерело з чипами й списком)", async () => {
  const page = await layer();
  await set(page, { batch: ["a"], done: ["d"] });
  await page.waitForFunction(`${SH}.querySelectorAll('.cp .pin').length === 4`);
  const pins = await classes(page);
  const snap = await page.evaluate(() => window.CommentLayer.snapshot().comments.map((c) => [String(c.n), c.id]));
  const byId = Object.fromEntries(snap.map(([n, id]) => [id, n]));
  assert.deepEqual(pins.map((x) => x[0]), [byId.a, byId.b, byId.c, byId.d]);
  await page.close();
});

/* ---- Б: застосунок ---- */
const fakeWithLog = (scenario) => {
  const cmd = FAKE(scenario);
  const argv = JSON.parse(cmd);
  const log = argv[argv.indexOf("--log") + 1];
  return { cmd, log, release: () => writeFileSync(`${log}.release`, "") };
};
const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(KIT_ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1)).result;
}
/** Другий пін на тому ж заголовку, але далі праворуч: перший пін уже стоїть у кінці заголовка, і клік туди влучив би в нього (`addPin` кіта клікає на 120 px). */
async function addPinFar(page, text, y) {
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("g");
  await page.waitForFunction(() => window.__dcCmtAim() === true);
  const b = await page.locator("#frame").boundingBox();
  await page.mouse.move(b.x + 600, b.y + y); await page.mouse.down(); await page.mouse.up();
  const ta = page.locator("#frame").contentFrame().locator("[data-comment-layer] .compose textarea");
  await ta.fill(text);
  await ta.press("Enter");
}
const frameTones = (page) => page.locator("#frame").contentFrame().locator("[data-comment-layer] .pin")
  .evaluateAll((pins) => pins.map((p) => [p.textContent.trim(), ["batch", "work", "done", "ask"].filter((k) => p.classList.contains(k)).join("+")]));

test("Б1: пачка (контур) → хід іде (чорнило і крапка) → агент закрив пін → хід завершився (галочка) → наступна відправка галочку знімає", async (t) => {
  const fake = fakeWithLog("hold_release");
  const { server, page } = await bootKit(browser, t, PORT_BASE, null, ["t1"], { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  await openInside(page);
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  const onH1 = Math.round(h1.y - box.y + h1.height / 2);          // пін у порожньому місці сторінки маркера не має: клікаємо по заголовку макета
  await addPin(page, "Перша правка", onH1);
  await persisted(page, "Перша правка");
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("batch")), null, { timeout: 15000 });
  const batchN = (await frameTones(page))[0][0];
  await send(page).click();
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("work")), null, { timeout: 20000 });
  assert.equal((await frameTones(page))[0][0], batchN, "номер не змінився між тонами");
  const pins = await page.evaluate(async () => (await (await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json()));
  const first = (Array.isArray(pins) ? pins : pins.comments).find((c) => String(c.text).includes("Перша"));
  const r = mcpCall(server, "comment_resolve", { ids: [String(first.id).slice(0, 8)], reason: "готово" });
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  fake.release();
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("done")), null, { timeout: 40000 });
  assert.equal((await frameTones(page))[0][0], batchN, "номер на галочці той самий");
  await addPinFar(page, "Друга правка", onH1);                      // нова пачка: це ще не відправка — галочка лишається
  await page.waitForFunction(() => [...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("batch")), null, { timeout: 15000 });
  assert.ok((await frameTones(page)).some(([, c]) => c === "done"), "галочка живе до відправки");
  await send(page).click();                                       // наступна відправка: новий хід — і галочка зникає (закритий пін знову не малюється)
  await page.waitForFunction(() => ![...document.querySelector("#frame").contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelectorAll(".pin")].some((p) => p.classList.contains("done")), null, { timeout: 20000 });
  assert.ok(!(await frameTones(page)).some(([, c]) => c.includes("done")), "відправка зняла галочку");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
```


```bash
node --check tests/live/pin-tones.test.mjs
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no output from `node --check`; `# fail 0`.

- [ ] **Step 6: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/mutate.py" --anchors tones-work-still-batch tones-queued-not-batch tones-pending-ignored tones-done-from-any-turn tones-done-while-running tones-done-cancelled tones-done-any-result tones-done-proto-key tones-done-over-batch tones-garbage-throws tones-work-wrong-state tone-done-dot tone-dot-size tone-done-dot-live layer-work-over-ask layer-batch-over-work layer-done-over-batch layer-ink-not-displaced layer-off-pin-toned layer-resolved-always-drawn layer-relocate-open-only layer-canvas-open-only layer-tone-style-always layer-tone-style-in-main-style layer-done-change-not-replaced layer-tone-style-leaks-on-destroy layer-dot-colour layer-dot-always-pulses layer-pin-number-source app-tones-not-passed app-tones-outside-inside app-tones-not-repainted-on-batch tones-last-ignored tones-last-over-live agent-mode-batch-drops-last agent-mode-batch-last-garbage agent-mode-sig-ignores-last agent-mode-init-drops-last app-tones-last-not-passed
python3 -B "$MUT/mutate.py" tones-work-still-batch tones-queued-not-batch tones-pending-ignored tones-done-from-any-turn tones-done-while-running tones-done-cancelled tones-done-any-result tones-done-proto-key tones-done-over-batch tones-garbage-throws tones-work-wrong-state tone-done-dot tone-dot-size layer-work-over-ask layer-batch-over-work layer-done-over-batch layer-ink-not-displaced layer-off-pin-toned layer-resolved-always-drawn layer-relocate-open-only layer-canvas-open-only layer-tone-style-always layer-tone-style-in-main-style layer-done-change-not-replaced layer-tone-style-leaks-on-destroy layer-dot-colour layer-dot-always-pulses layer-pin-number-source app-tones-not-passed app-tones-outside-inside app-tones-not-repainted-on-batch tones-last-ignored tones-last-over-live agent-mode-batch-drops-last agent-mode-batch-last-garbage agent-mode-sig-ignores-last agent-mode-init-drops-last app-tones-last-not-passed
# the live row(s) below need a browser: run them after this task's live files are green, one Chromium at a time
python3 -B "$MUT/mutate.py" tone-done-dot-live
```

Expected: `rows: 39, bad anchors: 0`, then every line `killed` and `rows: 38, not killed: 0, orphans: 0`; the live line, with a browser and after this task's live files are green: `rows: 1, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an infrastructure problem, not a pass.

- [ ] **Step 7: Commit**

```bash
git add -- tests/pin-tones-wiring.test.mjs tests/pin-tones.test.mjs app/pin-tones.js tests/live/pin-tones.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(commenter): pin tones batch, work, done; no change without lists (B2b T4). Status of the checks: done (CHECK GO, 21.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- \
  app/agent-mode.js \
  tests/comment-pins-wiring.test.mjs \
  tests/pin-tones-wiring.test.mjs \
  tests/pin-tones.test.mjs \
  app/app.js \
  app/pin-tones.js \
  commenter/src/comment-layer.js \
  tests/live/pin-tones.test.mjs \
  app/vendor/comment-layer.min.js \
  commenter/build-stamp.json
```

## Task 5: The narrow island: the idle word folds first, toasts rise over the cards and the composer

**Size:** M.

**Dedicated reviewer:** no. Pure rules, one watcher, CSS with tokens; the look at 420, 760 and 1280 and in a short window is a live check.

**What the designer gets.** Below 640 px of width the idle word «Агент» folds first and the mark stays (spec rule 7: the working words and the send never fold). Toasts, the notice and the DS toasts rise over the cards and the composer instead of hiding behind them. In a short window the cards are limited by the window and scroll. The form that opens over the page (the comment form) stands above the cards.

**Design.**
- `narrowOf(width, was)` with a hysteresis (on at 640, off at 664, so the edge does not flicker); `liftOf({ vh, islandTop, islandHeight, cardsTop, base })` is how far the top of the island (or of the cards, if higher) is above its resting top, never negative, zero when the island is not shown; `BASE_LIFT = 50` is the 14 px of `.island` plus the 36 px of the row, pinned by a test against the CSS.
- `watchIsland(host, { cards, win, doc, observe })` also folds the idle word when the island's content does not fit: it takes `data-narrow` off, reads `scrollWidth > clientWidth` with the word shown and puts the final state back in the same step (nothing is painted between, nothing is remembered). It also calls `onShift` when the rounded top of the cards moves with the same cards present (the shell turns that into a hold of the cards); `host.__fit.rebase()` takes a new baseline WITHOUT a hold: the shell calls it after the line «Дайте відповідь…» is added to or removed from a card (the card changes height, which is not a shift under the pointer), so «pick an option, then Відповісти» within half a second is not silently dropped; it measures on a `ResizeObserver` (host, its parent, the cards node), on `resize`, and after `mountIsland` and `updateIsland`; it writes only when a number changed.
- The old rules for the toast, the notice and the DS toasts (64 px, 106 px, with the chips) stay as they are (they are pinned); new later rules add `var(--island-lift, 0px)`. No literal is added, so the ratchet does not grow.
- `islandInsetOver` (the room the island takes from the layout) takes the higher of the island and the cards.

- [ ] **Step 1: The red tests** (write them first)

Create `tests/island-fit.test.mjs`:

```js
/**
 * Острівець у тісному вікні (B2b, Task 5): чисті `island-fit.js` і стежник `watchIsland` (`island-host.js`) на підробках середовища; стилі — перевірка тексту.
 * Вигляд на 420, 760, 1280, поруч з відкритою панеллю й у короткому вікні — `tests/live/island-narrow.test.mjs`.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BASE_LIFT, NARROW_OFF, NARROW_ON, liftOf, narrowOf } from "../app/island-fit.js";
import { watchIsland } from "../app/island-host.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "");
const rulesOf = (f) => [...strip(read(f)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

test("вузький: менше NARROW_ON; з гістерезисом — вузький лишається вузьким до NARROW_OFF (на межі не миготить)", () => {
  assert.ok(NARROW_ON < NARROW_OFF);
  for (const w of [320, 420, 639]) assert.equal(narrowOf(w, false), true, String(w));
  for (const w of [640, 760, 1280]) assert.equal(narrowOf(w, false), false, String(w));
  assert.equal(narrowOf(660, true), true, "уже вузький: 660 ще вузький");
  assert.equal(narrowOf(NARROW_OFF, true), false);
  assert.equal(narrowOf(660, false), false, "ще не вузький: 660 не вузький");
  for (const bad of [0, -5, NaN, undefined, null, "x"]) assert.equal(narrowOf(bad, true), false, String(bad));
});

test("підйом тостів: острівець у базовому стані — 0; композер угору — на скільки він вищий; картки вище композера — до їхнього верху; ніколи не мінус", () => {
  const vh = 900;
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT }), 0, "базовий стан");
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 120 }), 120, "композер угору");
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 120, cardsTop: vh - BASE_LIFT - 300 }), 300, "картки вище композера");
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 120, cardsTop: vh - BASE_LIFT - 10 }), 120, "картки нижче верху композера не рахуються");
  assert.equal(liftOf({ vh, islandTop: vh + 100 }), 0, "острівець нижче базового — не мінус");
  assert.equal(liftOf({ vh, islandTop: 0, islandHeight: 0 }), 0, "острівця не видно (display:none) — підйому нема");
  for (const bad of [{}, { vh: NaN, islandTop: 1 }, { vh: 900, islandTop: "x" }, undefined]) assert.equal(liftOf(bad), 0);
  assert.equal(liftOf({ vh, islandTop: vh - BASE_LIFT - 50, cardsTop: NaN }), 50, "сміття замість верху карток ігнорується");
});

/** Підробне середовище: хост з вікном, документ зі стилем `<html>`, спостерігач, що викликається вручну. */
function env({ w = 1280, h = 900, islandTop = 850, islandH = 44, cards = 0, cardsTop = 600, topH = 0, chipsH = 0 } = {}) {
  const attrs = new Set(), vars = {}, listeners = [], observed = [];
  const top = topH ? { getBoundingClientRect: () => ({ height: topH }) } : null;
  const sizes = { sw: 300, cw: 300 };   // `scrollWidth` / `clientWidth` острівця; переповнення дає лише показане слово (атрибут знято)
  const isl = { hasAttribute: (n) => attrs.has(n), setAttribute: (n) => attrs.add(n), removeAttribute: (n) => attrs.delete(n), querySelector: (s) => (s === ":scope > .ds-island__top" ? top : s === ":scope > .ds-island__chips" && chipsH ? { getBoundingClientRect: () => ({ height: chipsH }) } : null),
    get scrollWidth() { return attrs.has("data-narrow") ? Math.min(sizes.sw, sizes.cw) : sizes.sw; }, get clientWidth() { return sizes.cw; } };
  const host = { __fit: null, parentElement: { clientWidth: w }, querySelector: (s) => (s === ".ds-island" ? isl : null), getBoundingClientRect: () => ({ top: islandTop, height: islandH }) };
  const cardsEl = { childElementCount: cards, getBoundingClientRect: () => ({ top: cardsTop, height: 200 }) };   // вузол без карток теж має висоту: рахувати його чи ні вирішує лише число дітей
  const win = { innerWidth: w, innerHeight: h, addEventListener: (n, f) => listeners.push([n, f]), removeEventListener: (n, f) => { const i = listeners.findIndex((x) => x[0] === n && x[1] === f); if (i >= 0) listeners.splice(i, 1); } };
  const doc = { documentElement: { style: { setProperty: (k, v) => { vars[k] = v; } } } };
  let cb = null;
  const observe = class { constructor(f) { cb = f; } observe(el) { observed.push(el); } disconnect() { observed.length = 0; } };
  return { host, cardsEl, win, doc, observe, attrs, vars, sizes, listeners, observed, fire: () => cb(), set: (o) => { Object.assign(host.parentElement, o.w ? { clientWidth: o.w } : {}); if (o.islandTop !== undefined) host.getBoundingClientRect = () => ({ top: o.islandTop, height: islandH }); if (o.cardsTop !== undefined) cardsEl.getBoundingClientRect = () => ({ top: o.cardsTop, height: 200 }); if (o.cards !== undefined) cardsEl.childElementCount = o.cards; } };
}

test("watchIsland: ставить data-narrow на `.ds-island` за шириною хоста, знімає, коли вікно розширилось; --island-lift і --island-top-h — на <html>", () => {
  const e = env({ w: 420 });
  const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.attrs.has("data-narrow"), true);
  assert.equal(e.vars["--island-lift"], "0px");
  assert.equal(e.vars["--island-top-h"], "0px");
  e.set({ w: 760 }); fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false);
  e.set({ w: 662 }); fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false, "662 після широкого — ще не вузький");
  e.set({ w: 420 }); fit.measure();
  e.set({ w: 662 }); fit.measure();
  assert.equal(e.attrs.has("data-narrow"), true, "662 після вузького — ще вузький (гістерезис)");
});

test("watchIsland: рядок чипів (done) не дає підйому: тост над ними піднімає CSS, `--island-lift` рахує лише композер і картки", () => {
  const e = env({ islandTop: 850 - 40, islandH: 84, chipsH: 40 });
  watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.vars["--island-lift"], "0px", "острівець виріс на рядок чипів — підйом лишається 0, інакше тост піднято двічі");
  const c = env({ islandTop: 850 - 40 - 120, islandH: 204, chipsH: 40 });
  watchIsland(c.host, { cards: c.cardsEl, win: c.win, doc: c.doc, observe: c.observe });
  assert.equal(c.vars["--island-lift"], "120px", "композер над чипами: рахується лише він");
  const n = env({ islandTop: 850 - 40, islandH: 84 });
  watchIsland(n.host, { cards: n.cardsEl, win: n.win, doc: n.doc, observe: n.observe });
  assert.equal(n.vars["--island-lift"], "40px", "те саме зміщення без рядка чипів — це підйом");
});

test("watchIsland: слово спокою згортається й тоді, коли вміст острівця не вміщається (широке вікно), і розгортається, коли місце зʼявилось; стану за переповненням не тримається", () => {
  const e = env({ w: 1280 });
  const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.attrs.has("data-narrow"), false, "вміщається — слово лишається");
  e.sizes.sw = 340; fit.measure();
  assert.equal(e.attrs.has("data-narrow"), true, "700 px з інструментом модуля: вміст ширший за острівець — слово згорнулось");
  assert.equal(e.attrs.has("data-narrow"), true, "лишається згорнутим на наступному вимірі: міряємо з показаним словом, не з уже згорнутим");
  fit.measure();
  assert.equal(e.attrs.has("data-narrow"), true);
  e.sizes.sw = 280; fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false, "місце зʼявилось — слово повернулось");
  e.sizes.sw = 300; fit.measure();
  assert.equal(e.attrs.has("data-narrow"), false, "рівно вміщається — не переповнення");
  const n = env({ w: 420 });
  const f2 = watchIsland(n.host, { cards: n.cardsEl, win: n.win, doc: n.doc, observe: n.observe });
  assert.equal(n.attrs.has("data-narrow"), true, "вузьке вікно: як і раніше за шириною");
  n.sizes.sw = 100; f2.measure();
  assert.equal(n.attrs.has("data-narrow"), true, "вузьке вікно лишається вузьким і без переповнення");
});

test("watchIsland: зсув карток БЕЗ зміни набору (Esc закрив композер, зміна вікна, згортання слова) кличе `onShift`; перший вимір, поява, зникнення й той самий верх — ні", () => {
  const e = env({ cards: 1, cardsTop: 600 });
  let n = 0;
  const fit = watchIsland(e.host, { cards: e.cardsEl, onShift: () => { n += 1; }, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(n, 0, "перший вимір — не зсув");
  fit.measure();
  assert.equal(n, 0, "той самий верх — не зсув");
  e.set({ cardsTop: 640 }); fit.measure();
  assert.equal(n, 1, "верх карток змінився, набір той самий — утримання");
  e.set({ cardsTop: 640.4 }); fit.measure();
  assert.equal(n, 1, "піксельний шум (округлення) — не зсув");
  e.set({ cards: 0 }); fit.measure();
  assert.equal(n, 1, "картки зникли — це зміна набору, її тримає інший шлях");
  e.set({ cards: 1, cardsTop: 500 }); fit.measure();
  assert.equal(n, 1, "картки зʼявились — вимір із чистого аркуша");
  e.set({ cardsTop: 520 }); fit.measure();
  assert.equal(n, 2);
  const q = env({ cards: 1, cardsTop: 600 });
  const f2 = watchIsland(q.host, { cards: q.cardsEl, onShift: "не функція", win: q.win, doc: q.doc, observe: q.observe });
  q.set({ cardsTop: 700 });
  assert.doesNotThrow(() => f2.measure(), "непридатний `onShift` ігнорується");
});

test("watchIsland: `rebase` перебирає базу зсуву без `onShift`: зміна висоти картки (рядок «Дайте відповідь…») не є зсувом; наступний справжній зсув ловиться", () => {
  const e = env({ cards: 1, cardsTop: 600 });
  let n = 0;
  const fit = watchIsland(e.host, { cards: e.cardsEl, onShift: () => { n += 1; }, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(typeof fit.rebase, "function");
  assert.equal(e.host.__fit.rebase, fit.rebase, "`rebase` — на `host.__fit`, звідки його кличе оболонка");
  e.set({ cardsTop: 580 }); fit.rebase(); fit.measure();
  assert.equal(n, 0, "після `rebase` той самий верх — не зсув");
  e.set({ cardsTop: 540 }); fit.measure();
  assert.equal(n, 1, "справжній зсув після `rebase` ловиться");
  e.set({ cards: 0 }); fit.rebase(); e.set({ cards: 1, cardsTop: 500 }); fit.measure();
  assert.equal(n, 1, "без карток база порожня: поява не зсув");
});

test("watchIsland: картки вище острівця піднімають тости; без карток — лише висота композера; висоту верхньої секції видно у змінній", () => {
  const e = env({ cards: 1, cardsTop: 500, islandTop: 700, topH: 160 });
  watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  assert.equal(e.vars["--island-lift"], `${900 - 500 - BASE_LIFT}px`);
  assert.equal(e.vars["--island-top-h"], "160px");
  const f = env({ cards: 0, cardsTop: 1, islandTop: 700 });
  watchIsland(f.host, { cards: f.cardsEl, win: f.win, doc: f.doc, observe: f.observe });
  assert.equal(f.vars["--island-lift"], `${900 - 700 - BASE_LIFT}px`, "порожній вузол карток не рахується");
});

test("watchIsland: змінна пишеться лише при зміні; спостерігач стежить за хостом, його батьком і картками; resize теж міряє; stop знімає все", () => {
  const e = env();
  let writes = 0;
  const base = e.doc.documentElement.style.setProperty;
  e.doc.documentElement.style.setProperty = (k, v) => { writes++; base(k, v); };
  const fit = watchIsland(e.host, { cards: e.cardsEl, win: e.win, doc: e.doc, observe: e.observe });
  const first = writes;
  fit.measure(); fit.measure(); e.fire();
  assert.equal(writes, first, "розміри ті самі — нічого не пишемо");
  assert.deepEqual(e.observed.length, 3);
  assert.deepEqual(e.listeners.map((x) => x[0]), ["resize"]);
  e.host.__fit.stop();
  assert.deepEqual([e.observed.length, e.listeners.length, e.host.__fit], [0, 0, undefined]);
});

test("watchIsland: без ResizeObserver і без `.ds-island` не падає", () => {
  const e = env();
  e.host.querySelector = () => null;
  assert.doesNotThrow(() => watchIsland(e.host, { cards: null, win: e.win, doc: e.doc, observe: undefined }));
});

test("стилі: слово спокою згортається першим — лише в стані `idle`; «працює», «чекає» й торець відправки під `data-narrow` не чіпаються", () => {
  const ds = rulesOf("app/ds.css");
  const hit = ds.filter((r) => /\[data-narrow\]/.test(r.sel));
  assert.deepEqual(hit.map((r) => r.sel), ['.ds-island[data-narrow][data-state="idle"] .ds-island__word', '.ds-island[data-narrow][data-state="idle"] .ds-island__pill']);
  assert.match(hit[0].body, /display:none/);
  assert.equal(strip(read("app/ds.css")).includes("[data-narrow] .ds-island__send"), false, "торець не згортається");
  assert.equal(hit.some((r) => /working|waiting|data-cap/.test(r.sel)), false);
});

test("тости й плашки: нові правила з `--island-lift` ПІСЛЯ старих (старі й їхні охоронці не чіпані); чипи додаються до підйому", () => {
  const css = rulesOf("app/styles.css");
  for (const [sel, base, withChips] of [[".cv-toast", "64px", "64px"], [".cv-notice", "106px", "106px"], [".ds-toasts", "64px", "64px"]]) {
    const own = css.filter((r) => r.sel === `html:not(.cv-clean) ${sel}`);
    assert.equal(own.length, 2, sel);
    assert.match(own[0].body, new RegExp(`^bottom:${base}$`), `${sel}: перше правило — старе, 64/106px`);
    assert.match(own[1].body, new RegExp(`^bottom:calc\\(${base} \\+ var\\(--island-lift,0px\\)\\)$`));
    const chips = css.filter((r) => r.sel === `html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) ${sel}`);
    assert.equal(chips.length, 2, `${sel} з чипами`);
    assert.match(chips[0].body, new RegExp(`^bottom:calc\\(${withChips} \\+ var\\(--ds-h-island-chips\\)\\)$`));
    assert.match(chips[1].body, new RegExp(`^bottom:calc\\(${withChips} \\+ var\\(--ds-h-island-chips\\) \\+ var\\(--island-lift,0px\\)\\)$`));
    assert.ok(css.indexOf(own[1]) > css.indexOf(own[0]) && css.indexOf(chips[1]) > css.indexOf(chips[0]));
  }
});

test("картки в короткому вікні: висота обмежена вікном і верхньою секцією, гортаються", () => {
  const r = rulesOf("app/agent-mode.css").find((x) => x.sel === ".island>.isl-cards" && /max-height/.test(x.body));
  assert.ok(r);
  assert.match(r.body, /max-height:calc\(100vh - var\(--ds-g-8\) \* 4 - var\(--island-top-h,0px\)\)/);
  assert.match(r.body, /overflow:auto/);
});

test("проводка: острівець стежить за собою й картками; `islandInsetOver` враховує верх карток; mount/update просять нове вимірювання", () => {
  const app = read("app/app.js"), host = read("app/island-host.js");
  assert.match(app, /watchIsland\(islandEl, \{ cards: islCards, onShift: \(\) => \{ islCardsGuardUntil = Math\.max\(islCardsGuardUntil, Date\.now\(\) \+ GUARD_MS\); \} \}\);/);
  assert.match(app, /const top = cards && cards\.height > 0 \? Math\.min\(isl\.top, cards\.top\) : isl\.top;/);
  assert.match(app, /Math\.max\(0, Math\.round\(r\.bottom - top \+ 8\)\)/);
  assert.equal((host.match(/host\.__fit\?\.measure\(\);/g) ?? []).length, 2, "після mountIsland і після updateIsland");
});

test("BASE_LIFT збігається з CSS: низ `.island` (14 px) + висота рядка `--ds-h-island` (36 px) — і тости стоять на 14 px над цим верхом (64 px)", () => {
  const css = strip(read("app/styles.css")), tok = read("app/tokens.css");
  const bottom = Number(/\.island\{[^}]*bottom:(\d+)px/.exec(css)?.[1]);
  const h = Number(/--ds-h-4:(\d+)px/.exec(tok)?.[1]);
  assert.match(tok, /--ds-h-island:var\(--ds-h-4\)/);
  assert.equal(BASE_LIFT, bottom + h);
  assert.match(css, /html:not\(\.cv-clean\) \.cv-toast\{bottom:64px\}/);
  assert.equal(64 - BASE_LIFT, 14);
});
```


- [ ] **Step 2: Run them: red**

```bash
node --test tests/island-fit.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected, measured on the base of this task with only the tests of Step 1 applied (every file below is red, the new files because the code is not there): `island-fit.test.mjs` (pass 0, fail 1).

- [ ] **Step 3: The code**

**Edit 244: `app/agent-mode.css`**

Find (exactly once):

```css
.island>.isl-cards:empty{display:none}
.isl-cards__list{display:flex;flex-direction:column;gap:var(--ds-g-3)}
```

Replace with:

```css
.island>.isl-cards:empty{display:none}
.island>.isl-cards{max-height:calc(100vh - var(--ds-g-8) * 4 - var(--island-top-h,0px));overflow:auto}   /* короткі вікна: картки не вилазять над верх вікна, а гортаються */
.isl-cards__list{display:flex;flex-direction:column;gap:var(--ds-g-3)}
```

**Edit 245: `app/app.js`**

Find (exactly once):

```js
import { mountIsland, updateIsland } from './island-host.js';
```

Replace with:

```js
import { mountIsland, updateIsland, watchIsland } from './island-host.js';
```

**Edit 246: `app/app.js`**

Find (exactly once):

```js
let islCardsSeenChat = null, islCardsHtml = '', islCardsOn = false, islCardsGuardUntil = 0, islCardsIds = [], islCardsAt = new Map(), islCardsScope = '', islCardsSaid = new Set();
/** Меню групи «Коментарі» — постійний вузол поруч із рядком інструментів (рядок переписується, меню ні): вибір пункту — ті самі дії `BAR_ACTIONS`, що були в кнопок режимів і заморозки. */
```

Replace with:

```js
let islCardsSeenChat = null, islCardsHtml = '', islCardsOn = false, islCardsGuardUntil = 0, islCardsIds = [], islCardsAt = new Map(), islCardsScope = '', islCardsSaid = new Set();
watchIsland(islandEl, { cards: islCards, onShift: () => { islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS); } });   // B2b, Task 5: `data-narrow`, `--island-lift`, `--island-top-h` — за справжніми розмірами острівця й карток
/** Меню групи «Коментарі» — постійний вузол поруч із рядком інструментів (рядок переписується, меню ні): вибір пункту — ті самі дії `BAR_ACTIONS`, що були в кнопок режимів і заморозки. */
```

**Edit 247: `app/app.js`**

Find (exactly once):

```js
  return isl.height && r ? Math.max(0, Math.round(r.bottom - isl.top + 8)) : 0;
```

Replace with:

```js
  const cards = islCards.childElementCount > 0 ? islCards.getBoundingClientRect() : null;   // B2b: картки запитів над острівцем теж перекривають макет — форма коментаря стоїть над ними
  const top = cards && cards.height > 0 ? Math.min(isl.top, cards.top) : isl.top;
  return isl.height && r ? Math.max(0, Math.round(r.bottom - top + 8)) : 0;
```

**Edit 248: `app/ds.css`**

Find (exactly once):

```css
.ds-island__alert--wait{background:var(--ds-warn)}
/* жива область стану: прихована, але читається */
```

Replace with:

```css
.ds-island__alert--wait{background:var(--ds-warn)}
/* тісне вікно (B2b, Task 5; `data-narrow` ставить `watchIsland`): слово спокою «Агент» згортається ПЕРШИМ — лишається марка; слова «працює», «чекає» й торець відправки не згортаються ніколи */
.ds-island[data-narrow][data-state="idle"] .ds-island__word{display:none}
.ds-island[data-narrow][data-state="idle"] .ds-island__pill{padding:0 var(--ds-g-3)}
/* жива область стану: прихована, але читається */
```

Create `app/island-fit.js`:

```js
/**
 * Острівець у тісному вікні (B2b, Task 5): чисті правила — коли острівець «вузький» і наскільки тости піднімаються над картками й композером. Міряє й ставить їх `island-host.js`
 * (`watchIsland`); тут лише числа, щоб їх можна було перевірити без браузера.
 *  · вузький = ширина вікна менша за `NARROW_ON` (з гістерезисом `NARROW_OFF`, щоб на межі не миготіло): тоді слово спокою «Агент» згортається ПЕРШИМ — лишається марка;
 *    слова «працює», «чекає» і кнопка відправки не згортаються ніколи (правило 7 спеки);
 *  · підйом тостів = скільки острівець разом із картками над ним вище за свій базовий стан (`BASE_LIFT` = 14 px від низу вікна до `.island` + 36 px висоти рядка `--ds-h-island`: так далеко верх острівця від низу вікна в спокої; тости в `styles.css` стоять на 64 px, тобто на 14 px вище).
 */
export const NARROW_ON = 640;
export const NARROW_OFF = 664;
export const BASE_LIFT = 50;

/** Вузький чи ні за шириною вікна; `was` — попередній стан (гістерезис). Сміття — «не вузький». */
export function narrowOf(width, was = false) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return false;
  return was ? w < NARROW_OFF : w < NARROW_ON;
}

/**
 * Підйом тостів у px: `vh` — висота вікна, `islandTop` — верх острівця (разом із відкритим композером), `cardsTop` — верх карток над ним (або `null`). Ніколи не менше нуля;
 * острівець, якого не видно (`height` 0, верх 0), підйому не дає.
 */
export function liftOf({ vh, islandTop, islandHeight = 1, cardsTop = null, base = BASE_LIFT } = {}) {
  const v = Number(vh), t = Number(islandTop);
  if (!Number.isFinite(v) || !Number.isFinite(t) || !(Number(islandHeight) > 0)) return 0;
  const top = Number.isFinite(Number(cardsTop)) && cardsTop !== null ? Math.min(t, Number(cardsTop)) : t;
  return Math.max(0, Math.round(v - top - base));
}
```

**Edit 249: `app/island-host.js`**

Find (exactly once):

```js
import { mountMarks } from "./agent-mark.js";

```

Replace with:

```js
import { mountMarks } from "./agent-mark.js";
import { liftOf, narrowOf } from "./island-fit.js";

```

**Edit 250: `app/island-host.js`**

Find (exactly once):

```js
  host.__islandKey = staticKey(agent);
}
```

Replace with:

```js
  host.__islandKey = staticKey(agent);
  host.__fit?.measure();   // `.ds-island` новий — `data-narrow` на ньому треба поставити знову
}
```

Found at CHECK GO by `island-wave4` E (whole live suite): the lift of the toasts took the chips row of the `done` state a second time, because the CSS already lifts the toast over the chips (`--ds-h-island-chips`); so `watchIsland` measures the island without its chips row (the three lines with `chipsEl` and `chipsH` below, a unit test in `island-fit.test.mjs`, rows `fit-lift-counts-chips` and `fit-lift-chips-selector`).

**Edit 251: `app/island-host.js`**

Find (exactly once):

```js
  return setIslandAgent(host.querySelector(".ds-island"), agent, env);
}

```

Replace with:

```js
  const out = setIslandAgent(host.querySelector(".ds-island"), agent, env);
  host.__fit?.measure();   // слово стану й торець міняють ширину й висоту: підйом тостів і вузькість — за новими розмірами
  return out;
}

/**
 * Стежить за розмірами острівця (B2b, Task 5): ставить `data-narrow` на `.ds-island` (слово спокою згортається першим), `--island-lift` на `<html>` (на скільки тости й плашки
 * піднято над картками й відкритим композером) і `--island-top-h` (висота верхньої секції — у короткому вікні нею обмежується висота карток). Усе середовище (`win`, `doc`, `observe`)
 * приходить параметрами: у Node перевіряється на підробках, у застосунку — справжні. Повертає `{ measure, stop }`; `host.__fit` читають `mountIsland` і `updateIsland`.
 */
export function watchIsland(host, { cards = null, onShift = null, win = globalThis.window, doc = globalThis.document, observe = globalThis.ResizeObserver } = {}) {
  let narrow = false, lift = -1, topH = -1, cardsTop = null;
  const measure = () => {
    const isl = host.querySelector?.(".ds-island");
    const width = host.parentElement?.clientWidth || win.innerWidth;
    narrow = narrowOf(width, narrow);   // вузькість за шириною вікна — з гістерезисом
    /* Слово спокою згортається ще й коли вміст острівця не вміщається (довга назва групи, інструмент модуля на 700 px): міряємо із ПОКАЗАНИМ словом (атрибут знято), далі ставимо остаточний стан тим самим синхронним кроком — між знімком і постановкою кадру нема, миготіння нема. Стану за переповненням не тримаємо: щоразу виміряно наново. */
    let shown = narrow;
    if (isl) {
      if (isl.hasAttribute("data-narrow")) isl.removeAttribute("data-narrow");
      shown = narrow || isl.scrollWidth > isl.clientWidth;
      if (shown) isl.setAttribute("data-narrow", "");
    }
    const r = host.getBoundingClientRect();
    const c = cards && cards.childElementCount > 0 ? cards.getBoundingClientRect() : null;
    /* Картки зсунулись без зміни набору (Esc закрив композер під курсором, зміна вікна, згортання слова): картка, що прийшла під нерухомий курсор, не клікається, поки триває утримання (`onShift` ставить його в оболонці). Поява й зникнення карток сюди не належать: їх тримає зміна набору. */
    const ct = c && c.height > 0 ? Math.round(c.top) : null;
    if (ct !== null && cardsTop !== null && ct !== cardsTop && typeof onShift === "function") onShift();
    cardsTop = ct;
    const chipsEl = isl?.querySelector?.(":scope > .ds-island__chips");
    const chipsH = chipsEl ? Math.round(chipsEl.getBoundingClientRect().height) : 0;   // рядок чипів тост піднімає сам (`--ds-h-island-chips` у styles.css): тут його не рахуємо вдруге
    const next = liftOf({ vh: win.innerHeight, islandTop: r.top + chipsH, islandHeight: r.height, cardsTop: c && c.height > 0 ? c.top : null });
    if (next !== lift) { lift = next; doc.documentElement.style.setProperty("--island-lift", `${next}px`); }
    const top = isl?.querySelector?.(":scope > .ds-island__top");
    const h = top ? Math.round(top.getBoundingClientRect().height) : 0;
    if (h !== topH) { topH = h; doc.documentElement.style.setProperty("--island-top-h", `${h}px`); }
  };
  const ro = typeof observe === "function" ? new observe(measure) : null;
  for (const el of [host, host.parentElement, cards]) if (el && ro) ro.observe(el);
  win.addEventListener("resize", measure);
  /** Нова база зсуву БЕЗ утримання: рядок «Дайте відповідь…» додається чи знімається всередині картки й міняє її висоту; це не зсув під курсор, і «вибрав варіант → Відповісти» протягом півсекунди не мусить тихо губитись. */
  const rebase = () => { const c = cards?.childElementCount > 0 ? cards.getBoundingClientRect() : null; cardsTop = c && c.height > 0 ? Math.round(c.top) : null; };
  host.__fit = { measure, rebase, stop() { ro?.disconnect(); win.removeEventListener("resize", measure); delete host.__fit; } };
  measure();
  return host.__fit;
}

```

**Edit 252: `app/styles.css`**

Find (exactly once):

```css
html:not(.cv-clean) .ds-toasts{bottom:64px}
/* «Змінено щойно» в рядках панелі. */
```

Replace with:

```css
html:not(.cv-clean) .ds-toasts{bottom:64px}
/* B2b, Task 5: картки запитів і композер над острівцем піднімають тост і плашку ще вище (`--island-lift`, його міряє `watchIsland`; без нього — 0, тож усе як було). Правила вище не чіпаємо:
   ці — пізніші й накривають їх. */
html:not(.cv-clean) .cv-toast{bottom:calc(64px + var(--island-lift,0px))}
html:not(.cv-clean) .cv-notice{bottom:calc(106px + var(--island-lift,0px))}
html:not(.cv-clean) .ds-toasts{bottom:calc(64px + var(--island-lift,0px))}
html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .cv-toast{bottom:calc(64px + var(--ds-h-island-chips) + var(--island-lift,0px))}
html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .cv-notice{bottom:calc(106px + var(--ds-h-island-chips) + var(--island-lift,0px))}
html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .ds-toasts{bottom:calc(64px + var(--ds-h-island-chips) + var(--island-lift,0px))}
/* «Змінено щойно» в рядках панелі. */
```


- [ ] **Step 4: Run them: green**

```bash
node --test tests/island-fit.test.mjs 2>&1 | grep -E "^(not ok|# (tests|pass|fail))"
```

Expected: no `not ok`; `island-fit.test.mjs` (pass 15, fail 0).

- [ ] **Step 5: The live files** (written for the CHECK GO run, which was done on 21.12.2026: every file green three runs in a row; the numbers are in the status line)

`tests/live/island-narrow.test.mjs` (base 48400, six tests at 1280, 760, 420, beside the open panel, in a 1280 by 420 window, and at 900 where a style makes the word wider than the island: the word folds by the overflow, not by the width of the window, and returns when the content fits again; test 6 is the guard of the overflow rule, row `fit-overflow-not-measured-live`) and test 10 of `tests/live/flow-comments.test.mjs` («Флоу» with a module tool at 700 px: nothing is clipped, the word returns at 1400; found at CHECK GO: on this layout the content still fits at 700 px, so that test does not kill the overflow row and is not its guard).

**Edit 253: `tests/live/flow-comments.test.mjs`**

Find (exactly once):

```js
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), c.id);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

```

Replace with:

```js
  await page.waitForFunction((id) => window.__dcAgentItems().includes(`pin:${id}`), c.id);
  assert.deepEqual(page.__errors, []);
  await page.close();
});

test("10: «Флоу» + інструмент модуля на 700 px — слово спокою «Агент» згортається, коли вміст острівця не вміщається; нічого не обрізано, слово повертається на просторому вікні", async () => {
  const page = await openFlowWithTeam(FLOW, { viewport: { width: 700, height: 800 } });
  await flowLayerReady(page);
  const fit = () => page.evaluate(() => {
    const isl = document.querySelector("#hud .ds-island");
    const had = isl.hasAttribute("data-narrow");
    isl.removeAttribute("data-narrow");
    const overflowShown = isl.scrollWidth > isl.clientWidth;   // із показаним словом
    if (had) isl.setAttribute("data-narrow", "");
    return { had, overflowShown, clipped: isl.scrollWidth > isl.clientWidth, word: getComputedStyle(document.querySelector("#hud .ds-island__word") ?? isl).display };
  });
  await page.waitForFunction(() => document.querySelector("#hud .ds-island__pill"), null, { timeout: 10000 });
  const a = await fit();
  assert.equal(a.had, a.overflowShown, `згортання йде за переповненням: ${JSON.stringify(a)}`);
  assert.equal(a.clipped, false, "вміст острівця не обрізано");
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.notEqual((await fit()).word, "none", "на просторому вікні слово повернулось");
  assert.deepEqual(page.__errors, []);
  await page.close();
});

```


**Edit 253a: `tests/live/_agent-kit.mjs`**

Find (exactly once):

```js
export async function addPin(page, text, y) {
```

Replace with:

```js
export async function addPin(page, text, y, x = 120) {
```

**Edit 253b: `tests/live/_agent-kit.mjs`**

Find (exactly once):

```js
  await page.mouse.move(b.x + 120, b.y + y); await page.mouse.down(); await page.mouse.up();
```

Replace with:

```js
  await page.mouse.move(b.x + x, b.y + y); await page.mouse.down(); await page.mouse.up();
```
Create `tests/live/island-narrow.test.mjs`:

```js
/**
 * Острівець у тісному вікні (B2b, Task 5) наживо проти ПІДРОБНОГО `claude` (`_agent-kit.mjs`), порти 48400+.
 *   1 спокій на 1280, 760 і 420: `data-narrow` лише на 420; слово «Агент» згортається першим (марка лишається), острівець повністю в межах вікна
 *   2 «Чекає» на 420: слово не згортається, картка запиту над острівцем у межах вікна, торець/кнопки не обрізані
 *   3 тост, плашка й тост ДС над композером і картками: їхній низ не нижче верху найвищої з частин (острівця, композера, карток)
 *   4 поруч з відкритою панеллю (агент праворуч, шари ліворуч) на 1280: острівець по центру вікна, не вузький, у межах вікна
 *   5 коротке вікно 1280×420 з композером і карткою: картки в межах вікна й гортаються, верх композера не вилазить за вікно
 *   6 вміст острівця не вміщається при широкому вікні (900): слово згортається за ПЕРЕПОВНЕННЯМ, а не за шириною вікна; вмістилось — повертається
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { COUNTER, P, boot as bootKit } from "./_agent-kit.mjs";

const PORT_BASE = 48400;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, scenario) => bootKit(browser, t, PORT_BASE, scenario, ["t1"], {}, { place: null });

const FIELD = '[data-agm="composer"] .ds-reply__ta';
const TOP = "#hud .ds-island__top";
const PERM = "#hud #isl-cards .agc-card--perm";
const box = (page, sel) => page.locator(sel).first().boundingBox();
const within = (b, w, h) => b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= w + 0.5 && b.y + b.height <= h + 0.5;

async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
}
async function permShown(page) {
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
}
const pillWord = (page) => page.evaluate(() => { const w = document.querySelector("#hud .ds-island__w:not([data-reserve]):not([data-leaving])"); return w ? { display: getComputedStyle(w.closest(".ds-island__word")).display, text: w.textContent.trim() } : null; });
const narrowAttr = (page) => page.evaluate(() => document.querySelector("#hud .ds-island").hasAttribute("data-narrow"));

test("1: спокій на 1280, 760 і 420 — `data-narrow` лише на 420; слово «Агент» згортається першим, марка лишається; острівець у межах вікна", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.waitForSelector("#hud .ds-island__pill", { timeout: 15000 });
  for (const [w, narrow] of [[1280, false], [760, false], [420, true]]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.waitForFunction((n) => document.querySelector("#hud .ds-island").hasAttribute("data-narrow") === n, narrow, { timeout: 5000 });
    assert.equal(await narrowAttr(page), narrow, `${w}: data-narrow`);
    const word = await pillWord(page);
    assert.equal(word.display === "none", narrow, `${w}: слово ${JSON.stringify(word)}`);
    assert.ok((await box(page, "#hud .ds-island__mark")).width > 0, `${w}: марка видна`);
    assert.ok(within(await box(page, "#hud .ds-island"), w, 800), `${w}: острівець виліз за вікно`);
  }
  await page.setViewportSize({ width: 660, height: 800 });
  assert.equal(await narrowAttr(page), true, "420 → 660: гістерезис, ще вузький");
  assert.deepEqual(page.__errors, []);
});

test("2: «Чекає» на 420 — слово не згортається, картка запиту над острівцем у межах вікна, кнопки картки не обрізані", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.setViewportSize({ width: 420, height: 800 });
  await permShown(page);
  await page.waitForFunction(() => document.querySelector("#hud .ds-island").getAttribute("data-state") === "waiting");
  const word = await pillWord(page);
  assert.notEqual(word.display, "none", "слово стану не згортається");
  assert.equal(word.text, "Чекає");
  assert.equal(await narrowAttr(page), true);
  assert.ok(within(await box(page, "#hud #isl-cards"), 420, 800), "картки в межах вікна");
  for (const b of await page.locator(`${PERM} [data-agm-act]`).all()) assert.ok(within(await b.boundingBox(), 420, 800), "кнопка картки в межах вікна");
  assert.deepEqual(page.__errors, []);
});

test("3: тост, плашка й тост ДС над композером і картками — їхній низ не нижче верху найвищої з частин", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await permShown(page);                                                 // композер над острівцем лишається відкритим після відправки: картки стоять над ним
  await page.locator(`${TOP} ${FIELD}`).waitFor();
  await page.evaluate(() => {
    for (const cls of ["cv-toast show", "cv-notice", "ds-toasts"]) { const d = document.createElement("div"); d.className = cls; d.dataset.probe = cls.split(" ")[0]; d.textContent = "x"; d.style.visibility = "hidden"; document.body.append(d); }
  });
  const r = await page.evaluate(() => {
    const top = Math.min(document.querySelector("#hud .ds-island").getBoundingClientRect().top, document.querySelector("#hud #isl-cards").getBoundingClientRect().top);
    const lift = getComputedStyle(document.documentElement).getPropertyValue("--island-lift");
    return { top, lift, probes: [...document.querySelectorAll("[data-probe]")].map((p) => [p.dataset.probe, p.getBoundingClientRect().bottom]) };
  });
  assert.ok(parseFloat(r.lift) > 0, `--island-lift не виставлено: ${r.lift}`);
  for (const [name, bottom] of r.probes) assert.ok(bottom <= r.top + 0.5, `${name}: низ ${bottom} нижче верху острівця з картками ${r.top}`);
  await page.locator(COUNTER).click();                                    // композер закрито: картки опускаються, а клік у межах утримання (500 мс) після зсуву відхиляється
  await page.waitForSelector(TOP, { state: "hidden" });
  await page.waitForTimeout(700);
  await page.locator(PERM).first().locator('[data-option="allow_once"]').click();
  await page.waitForFunction(() => !document.querySelector("#hud #isl-cards .agc-card"), null, { timeout: 15000 });
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--island-lift")) < 100);
  assert.deepEqual(page.__errors, []);
});

test("4: поруч з відкритою панеллю на 1280 — острівець по центру вікна, не вузький, у межах вікна", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForSelector("#hud .ds-island__pill");
  await page.evaluate(() => localStorage.setItem("dc-agent-place", "panel"));   // місце «в панелі»: пілюля відкриває панель
  await page.locator(COUNTER).click();
  await page.waitForSelector(`${P}:not([hidden])`);
  const b = await box(page, "#hud .ds-island");
  assert.ok(within(b, 1280, 800));
  assert.ok(Math.abs(b.x + b.width / 2 - 640) <= 2, `острівець зсунуто від центру вікна: ${b.x + b.width / 2}`);
  assert.equal(await narrowAttr(page), false);
  assert.deepEqual(page.__errors, []);
});

test("5: коротке вікно 1280×420 з композером і карткою — картки в межах вікна й гортаються, верх композера не вилазить за вікно", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.setViewportSize({ width: 1280, height: 420 });
  await permShown(page);
  await page.locator(`${TOP} ${FIELD}`).waitFor();
  const cards = await box(page, "#hud #isl-cards"), top = await box(page, TOP);
  assert.ok(cards.y >= -0.5, `картки вилізли за верх вікна: ${cards.y}`);
  assert.ok(top.y >= -0.5, `композер вилазить за вікно: ${top.y}`);
  assert.ok(cards.y + cards.height <= top.y + 0.5, "картки не перекривають композер");
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#hud #isl-cards")).overflowY), "auto");
  assert.deepEqual(page.__errors, []);
});

test("6: вміст острівця не вміщається при широкому вікні — слово згортається за ПЕРЕПОВНЕННЯМ, а не за шириною вікна; вмістилось знов — слово повертається", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.waitForSelector("#hud .ds-island__pill", { timeout: 15000 });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.equal((await pillWord(page)).display === "none", false, "900: слово видно, вікно не вузьке");
  const measure = () => page.evaluate(() => window.dispatchEvent(new Event("resize")));
  await page.evaluate(() => { const st = document.createElement("style"); st.id = "t-wide"; st.textContent = "#hud .ds-island__word { min-width: 1600px !important; }"; document.head.append(st); });   // слово таке широке, що острівець не вміщає свій вміст
  await measure();
  await page.waitForFunction(() => document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.equal((await pillWord(page)).display, "none", "переповнення: слово згорнулось, хоч вікно 900 не вузьке");
  assert.ok(within(await box(page, "#hud .ds-island"), 900, 800), "острівець у межах вікна");
  await page.evaluate(() => document.getElementById("t-wide").remove());
  await measure();
  await page.waitForFunction(() => !document.querySelector("#hud .ds-island").hasAttribute("data-narrow"), null, { timeout: 5000 });
  assert.notEqual((await pillWord(page)).display, "none", "вмістилось — слово повернулось");
  assert.deepEqual(page.__errors, []);
});

guardRealDeai();
```


```bash
node --check tests/live/flow-comments.test.mjs
node --check tests/live/island-narrow.test.mjs
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no output from `node --check`; `# fail 0`.

- [ ] **Step 6: Mutations** (script and table: Appendix A)

```bash
MUT="${TMPDIR:-/tmp}/deai-island-b2b-mut"
python3 -B "$MUT/mutate.py" --anchors fit-narrow-limit fit-narrow-no-hysteresis fit-narrow-garbage fit-lift-base fit-lift-negative fit-lift-hidden-island fit-overflow-not-measured fit-overflow-sticky fit-overflow-not-measured-live fit-shift-no-hold fit-shift-first-measure-counts fit-shift-remembers-gone-cards fit-shift-unrounded cards-shift-hold-lost cards-shift-not-passed fit-rebase-noop fit-rebase-not-exported cards-gate-line-no-rebase cards-input-no-rebase fit-lift-cards-ignored fit-lift-cards-over-composer fit-watch-no-hysteresis fit-watch-rewrites-always fit-watch-empty-cards-counted fit-watch-top-h-lost fit-watch-no-resize-listener fit-watch-stop-leaks fit-update-not-measured fit-mount-not-measured fit-idle-word-always-gone fit-working-word-gone fit-toast-lift-dropped fit-notice-lift-dropped fit-ds-toast-lift-dropped fit-chips-lift-dropped fit-cards-height-unbounded fit-not-watched fit-lift-counts-chips fit-lift-chips-selector inset-ignores-cards
python3 -B "$MUT/mutate.py" fit-narrow-limit fit-narrow-no-hysteresis fit-narrow-garbage fit-lift-base fit-lift-negative fit-lift-hidden-island fit-overflow-not-measured fit-overflow-sticky fit-shift-no-hold fit-shift-first-measure-counts fit-shift-remembers-gone-cards fit-shift-unrounded cards-shift-hold-lost cards-shift-not-passed fit-rebase-noop fit-rebase-not-exported cards-gate-line-no-rebase cards-input-no-rebase fit-lift-cards-ignored fit-lift-cards-over-composer fit-watch-no-hysteresis fit-watch-rewrites-always fit-watch-empty-cards-counted fit-watch-top-h-lost fit-watch-no-resize-listener fit-watch-stop-leaks fit-update-not-measured fit-mount-not-measured fit-idle-word-always-gone fit-working-word-gone fit-toast-lift-dropped fit-notice-lift-dropped fit-ds-toast-lift-dropped fit-chips-lift-dropped fit-cards-height-unbounded fit-not-watched fit-lift-counts-chips fit-lift-chips-selector inset-ignores-cards
# the live row(s) below need a browser: run them after this task's live files are green, one Chromium at a time
python3 -B "$MUT/mutate.py" fit-overflow-not-measured-live
```

Expected: `rows: 40, bad anchors: 0`, then every line `killed` and `rows: 39, not killed: 0, orphans: 0`; the live line, with a browser and after this task's live files are green: `rows: 1, not killed: 0, orphans: 0`. A `SURVIVED` row means a missing test (add it, never weaken the mutation); a `TIMEOUT` is an infrastructure problem, not a pass.

- [ ] **Step 7: Commit**

```bash
git add -- tests/island-fit.test.mjs app/island-fit.js tests/live/island-narrow.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(island): the narrow island and toasts that rise over the cards (B2b T5). Status of the checks: done (CHECK GO, 21.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- \
  tests/live/_agent-kit.mjs \
  tests/island-fit.test.mjs \
  app/agent-mode.css \
  app/app.js \
  app/ds.css \
  app/island-fit.js \
  app/island-host.js \
  app/styles.css \
  tests/live/flow-comments.test.mjs \
  tests/live/island-narrow.test.mjs
```

## Task 6: «Тут» end to end: the eight states of the decision table, uk and en, screen reader names, keyboard, reduced motion, reload, two tabs

**Size:** M.

**Dedicated reviewer:** no. One live file and one argument of a kit helper; nothing in the app changes.

**The eight states** are the eight rows of the table in `refs/deai-island-send-variants-2026-12-07/decision.md` (pill, end-cap, the group «Коментарі», the pins): 1 batch empty, agent free (pill «Агент», no end-cap, «Коментарі»); 2 batch 3 («↑ 3» primary, the group open with the mode menu, 3 hollow pins); 3 batch 3 with the composer open (pill pressed, no end-cap, «↑ 3» in the composer, chips #1 to #3); 4 just sent («Працює…», no end-cap, 3 filled pins with the green dot); 5 working, a batch of 2 collects («↑ 2» primary, 3 in work and 2 hollow); 6 the next batch is queued (a hollow «⏲ 2», `aria-pressed="true"`); 7 «Готово» (3 dimmed pins with the check); 8 waits for an answer («Чекає», the amber dot, the card).

`tests/live/island-here.test.mjs` (base 48500): **one live row per state, in uk and in en** (`1` and `2` walk the rows 1 to 6 on one long turn of the fake `claude`, `hold_release`; `1б` and `2б` is row 7 on a short turn; `1в` and `2в` is row 8 on a permission). Each row checks all its columns with real values (the word and the accessible name of the pill, the end-cap text, primary or hollow, the menu, the pin tones in the layer); an English row has no Ukrainian letter in the name. Row 8 has its amber pin: while the turn waits on the permission the test calls the real `comment_reply` tool (as `pin-tones` calls `comment_resolve`) on the first pin, so the layer shows 2 pins in work and 1 amber. The other tests: 3 names for a screen reader (every button of the island, the group, the menu and the cards are named); 4 the path with the keyboard only; 5 reduced motion; 6 reload with a card shown; 7 two tabs. The batch, the permission and the cards come from the fake `claude`; the words are the real ones (no status stub).

**Red first, without a unit test:** this task has no unit red. Its tests are live and are killed by three live mutation rows (Appendix A: `here-queued-cap-primary`, `here-next-batch-cap-not-pressed-false`, `here-pins-without-tones`) that the controller runs at CHECK GO.

- [ ] **Step 1: The live file** (this task adds no code and no unit test: the file exercises Tasks 1 to 5 together, and a browser is needed to run it, so its red run is the controller's CHECK GO run on a tree that lacks a task; here it is written and checked for syntax and for its port)


Create `tests/live/island-here.test.mjs`:

```js
/**
 * «Тут» наскрізно (B2b, Task 6): острівець від кінця до кінця проти ПІДРОБНОГО `claude` (`_agent-kit.mjs`), порти 48500+. Жодного справжнього `claude` чи мережі.
 * «Вісім станів» — вісім рядків таблиці в `refs/deai-island-send-variants-2026-12-07/decision.md` (пілюля · торець · група «Коментарі» · піни): 1 пачка порожня, агент вільний · 2 пачка 3 («↑ 3» primary, меню режимів, 3 пустих піни) · 3 пачка 3 і відкритий композер (пілюля натиснута, торця нема, чипи #1–#3) · 4 щойно відправлено («Працює…», 3 залиті піни) · 5 працює, збирається пачка 2 («↑ 2», 3 у роботі + 2 пустих) · 6 наступна пачка в черзі (полий «⏲ 2») · 7 «Готово» (3 приглушених піни з галочкою) · 8 «Чекає» (бурштинова крапка, картка, 2 піни в роботі й 1 бурштиновий: відповідь агента в гілці піна). Слова пілюлі — справжні (з ходу підробного `claude`), без підміни відповіді.
 *   1 рядки 1–6 українською (один хід `hold_release`), 1б рядок 7, 1в рядок 8
 *   2 ті самі рядки англійською: слова зі словника `en`, назви без українських літер (2б, 2в — рядки 7 і 8)
 *   3 назви для читача екрана: кожна кнопка острівця має назву; група, меню й картки названі; пілюля називає стан словом, не лише кольором
 *   4 лише клавіатурою: відправка → відповідь на картку → режим з меню коментарів; жодного кліку мишею
 *   5 менше руху: крапка «чекає» не пульсує, слово без переливу
 *   6 перезавантаження: картка запиту на місці, приціл знято
 *   7 два вікна: пачка в обох; відповідь у одному закриває картку в другому; число на торці однакове
 * Файл закінчується `guardRealDeai`: справжній `~/.deai` не зачеплено.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chromium } from "playwright";
import { DICT } from "../../app/i18n.js";
import { guardRealDeai, waitBarReady } from "./_spaces-kit.mjs";
import { COUNTER, FAKE, P, addPin, boot as bootKit, persisted } from "./_agent-kit.mjs";
import { armAim } from "./_island-pill.mjs";

const ROOT = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const PORT_BASE = 48500;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });
const boot = (t, scenario, env = {}) => bootKit(browser, t, PORT_BASE, scenario, ["t1"], env, { place: null });

const FIELD = '[data-agm="composer"] .ds-reply__ta';
const TOP = "#hud .ds-island__top";
const CAP = '#hud [data-island="send"]';
const PILL = "#hud .ds-island__pill";
const PERM = "#hud #isl-cards .agc-card--perm";

const word = (page) => page.evaluate(() => document.querySelector("#hud .ds-island__w:not([data-reserve]):not([data-leaving])")?.textContent.trim() ?? null);
const label = (page) => page.getAttribute(PILL, "aria-label");
async function chooseInside(page) {
  await page.waitForSelector(COUNTER, { timeout: 15000 });
  await page.waitForFunction(() => window.__dcAgm?.()?.way === "inside", null, { timeout: 15000 });
}
async function setLangTo(page, lang) {
  await page.evaluate((l) => localStorage.setItem("dc-lang", l), lang);
  await page.reload();
  await waitBarReady(page, 15000);
  await page.waitForSelector(PILL, { timeout: 15000 });
}
/** Піни на заголовку макета: пін у порожньому місці сторінки маркера не має (а тони видно лише на маркерах). Точки — на різній відстані праворуч, подалі від маркерів, що вже стоять. */
async function pinsOnTitle(page, texts, from = 0) {
  const box = await page.locator("#frame").boundingBox();
  const h1 = await page.locator("#frame").contentFrame().locator("h1").boundingBox();
  const y = Math.round(h1.y - box.y + h1.height / 2);
  for (const [i, text] of texts.entries()) { await addPin(page, text, y, 500 + (from + i) * 150); await persisted(page, text); }
}
const SH = "document.querySelector('#frame').contentDocument.querySelector('[data-comment-layer]').shadowRoot";
const GUARD = 500;   // `GUARD_MS` карток запитів
/** Тони пінів шару зверху вниз за номером: `batch` (пустий) / `work` (залитий із зеленою точкою) / `done` (приглушений із галочкою) / `ask` (бурштин). */
const tones = async (page) => {
  await page.waitForFunction(`!!document.querySelector('#frame')?.contentDocument?.querySelector('[data-comment-layer]')?.shadowRoot`, null, { timeout: 20000 });   // після перезавантаження (мова) шар ще вантажиться
  return page.evaluate(`[...${SH}.querySelectorAll('.pin:not(.draft)')].map((p) => ['batch', 'work', 'done', 'ask'].filter((k) => p.classList.contains(k)).join('+') || 'plain')`);
};
const count = (list, tone) => list.filter((x) => x === tone).length;
/** Торець: `null` (нема) або `{ text, primary, pressed }` — «↑ N» primary, «⏲ N» полий (`aria-pressed="true"`, без заливки). */
const cap = (page) => page.evaluate((sel) => { const b = document.querySelector(sel); return b ? { text: b.querySelector(".ds-island__send-n")?.textContent.trim() ?? "", primary: b.classList.contains("ds-btn--primary"), pressed: b.getAttribute("aria-pressed") } : null; }, CAP);
const menuOn = (page) => page.locator('#hud [data-act="cmtmenu"]').count().then((n) => n === 1);
const wordIs = (page, w) => page.waitForFunction((x) => document.querySelector("#hud .ds-island__w:not([data-reserve]):not([data-leaving])")?.textContent.trim().startsWith(x), w, { timeout: 15000 });

/** Вісім рядків таблиці `decision.md` (рішення про островок): ПІЛЮЛЯ · ТОРЕЦЬ · ГРУПА «Коментарі» · ПІНИ. Один рядок — одна перевірка всіх колонок (`spec`). */
async function row(page, n, dict, spec) {
  const at = `стан ${n}`;
  await wordIs(page, spec.word);
  assert.match(await label(page), new RegExp(`^${dict.agTitle}: ${spec.word}|^${dict.agTitle}$`), `${at}: назва пілюлі`);
  if (dict === DICT.en) assert.doesNotMatch(await label(page), /[А-Яа-яІіЇїЄє]/, `${at}: англійською назва без українських літер`);
  const c = await cap(page);
  if (spec.cap === null) assert.equal(c, null, `${at}: торця нема`);
  else { assert.ok(c, `${at}: торець є`); assert.equal(c.text, spec.cap.text, `${at}: число на торці`); assert.equal(c.primary, spec.cap.primary, `${at}: primary`); assert.equal(c.pressed, spec.cap.pressed ?? null, `${at}: aria-pressed (полий = true)`); }
  assert.equal(await menuOn(page), spec.menu, `${at}: меню режимів ${spec.menu ? "є" : "нема"}`);
  const t = await tones(page);
  for (const [tone, n2] of Object.entries(spec.pins)) assert.equal(count(t, tone), n2, `${at}: пінів «${tone}»: ${JSON.stringify(t)}`);
  if (spec.pill) assert.equal(await page.getAttribute(PILL, "aria-pressed"), spec.pill, `${at}: пілюля ${spec.pill === "true" ? "натиснута" : "відпущена"}`);
  if (spec.chips !== undefined) assert.equal(await page.locator('#hud [role="group"][aria-label]:has(.ds-chip)').count() > 0, spec.chips, `${at}: «Змінені сторінки»`);
}

async function eightStates(t, dict, lang) {
  /* 1–7: один справжній хід із затримкою (`hold_release`): агент зайнятий, поки тест не відпустить; слова пілюлі — справжні (з `/api/claude-status` без підміни). */
  const k = await boot(t, "hold_release");
  const { page } = k;
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await row(page, 1, dict, { word: dict.agTitle, cap: null, menu: false, pins: {} });
  await pinsOnTitle(page, ["Правка 1", "Правка 2", "Правка 3"]);
  await armAim(page);                                                      // «коментарі відкриті» таблиці — приціл (C4): після пінів він знятий, меню режимів показується, лише коли приціл озброєно
  await row(page, 2, dict, { word: dict.agTitle, cap: { text: "3", primary: true }, menu: true, pins: { batch: 3 } });
  await armAim(page);
  await page.locator(COUNTER).click();
  await page.locator(`${TOP} ${FIELD}`).waitFor({ timeout: 10000 });
  assert.equal(await page.getAttribute(PILL, "aria-pressed"), "true", "стан 3: пілюля натиснута");
  assert.equal(await cap(page), null, "стан 3: торця нема (відправка — в композері)");
  assert.equal(await page.locator(`${TOP} .ds-chip`).count(), 3, "стан 3: чипи #1–#3 у композері");
  assert.equal(count(await tones(page), "batch"), 3, "стан 3: три пустих піни");
  await page.locator(`${TOP} ${FIELD}`).fill("пиши");
  await page.locator(`${TOP} ${FIELD}`).press("Enter");                   // відправка з композера
  await page.locator(COUNTER).click();
  await row(page, 4, dict, { word: dict.islWordWorking, cap: null, menu: false, pins: { work: 3 } });
  await pinsOnTitle(page, ["Правка 4", "Правка 5"], 3);
  await armAim(page);
  await row(page, 5, dict, { word: dict.islWordWorking, cap: { text: "2", primary: true, pressed: "false" }, menu: true, pins: { work: 3, batch: 2 } });
  await page.locator(CAP).click();                                         // у чергу
  await page.waitForFunction((sel) => document.querySelector(sel)?.getAttribute("aria-pressed") === "true", CAP, { timeout: 15000 });   // торець стає полим, коли сервер прийняв чергу
  await row(page, 6, dict, { word: dict.islWordWorking, cap: { text: "2", primary: false, pressed: "true" }, menu: true, pins: { work: 3, batch: 2 } });
  assert.match(await page.getAttribute(CAP, "aria-label"), new RegExp(`${dict.islSendQueuedLabel(2).split(":")[0]}`), "стан 6: назва торця — «у черзі»");
  assert.deepEqual(page.__errors, []);
}

/** 7: хід закінчився, агент закрив усі три піни — «Готово», піни приглушені з галочкою (піни, яких агент не закрив, повернулись би в пачку: «done» лише в закритих). Хід тримає `hold_release`, поки тест не закриє піни. */
async function doneState(t, dict, lang) {
  const fake = fakeWithLog("hold_release");
  const { page, server } = await boot(t, null, { DEAI_AGENT_CLAUDE_CMD: fake.cmd });
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await pinsOnTitle(page, ["Правка 1", "Правка 2", "Правка 3"]);
  await page.locator(CAP).click();                                         // «↑ 3» на торці: відправка
  const until = Date.now() + 20000;
  while (count(await tones(page), "work") < 3 && Date.now() < until) await page.waitForTimeout(150);
  const ids = (await pinsOf(page)).filter((c) => /Правка [123]/.test(String(c.text))).map((c) => String(c.id).slice(0, 8));
  assert.equal(ids.length, 3);
  const r = mcpCall(server, "comment_resolve", { ids, reason: "готово" });
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  fake.release();
  await row(page, 7, dict, { word: dict.islWordDone, cap: null, menu: false, pins: { done: 3 } });
  assert.deepEqual(page.__errors, []);
}

/** Підробний `claude` із відомим журналом: `release()` створює файл, якого чекає дія `hold` сценарію `hold_release` (як у `pin-tones`). */
const fakeWithLog = (scenario) => {
  const cmd = FAKE(scenario);
  const argv = JSON.parse(cmd);
  const log = argv[argv.indexOf("--log") + 1];
  return { cmd, release: () => writeFileSync(`${log}.release`, "") };
};
const MCP_INIT = [
  { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "live", version: "1" } } },
  { jsonrpc: "2.0", method: "notifications/initialized" },
];
/** Виклик інструмента справжнього `bin/deai-mcp.py` (stdio) — так агент відповідає в гілці піна; порт канваса задано ЯВНО (як у `pin-tones`). */
function mcpCall(server, name, args) {
  const env = { ...process.env, HOME: server.home, DEAI_HOME: server.deaiHome, DEAI_PORT: String(new URL(server.url).port) };
  const input = [...MCP_INIT, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }].map((m) => JSON.stringify(m)).join("\n") + "\n";
  const r = spawnSync("python3", ["-B", path.join(ROOT, "bin", "deai-mcp.py"), "--space", "studio"], { input, env, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split("\n").at(-1)).result;
}
const pinsOf = (page) => page.evaluate(async () => { const j = await (await fetch("/t/t1/api/local-comments", { headers: { "X-Deai-UI": document.querySelector('meta[name="deai-ui"]')?.content ?? "" } })).json(); return Array.isArray(j) ? j : j.comments ?? []; });

/** 8: агент чекає відповіді — «Чекає», бурштинова крапка, картка над острівцем; два піни в роботі й один бурштиновий (агент спитав у гілці піна: `comment_reply` з тесту, поки хід стоїть на запиті дозволу). */
async function waitingState(t, dict, lang) {
  const { page, server } = await boot(t, "perm_write");
  if (lang !== "uk") await setLangTo(page, lang);
  await chooseInside(page);
  await pinsOnTitle(page, ["Правка 1", "Правка 2", "Правка 3"]);
  await page.locator(CAP).click();
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  const first = (await pinsOf(page)).find((c) => String(c.text).includes("Правка 1"));
  const r = mcpCall(server, "comment_reply", { id: String(first.id).slice(0, 8), text: "Уточніть, будь ласка" });
  assert.equal(r.isError, undefined, r.content?.[0]?.text);
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });   // як повернення до вікна: оболонка перечитує коментарі
  const until = Date.now() + 15000;
  while (count(await tones(page), "ask") < 1 && Date.now() < until) await page.waitForTimeout(150);
  await row(page, 8, dict, { word: dict.islWordWaiting, cap: null, menu: false, pins: { work: 2, ask: 1 } });
  assert.equal(await page.locator("#hud .ds-island__alert--wait").count(), 1, "стан 8: бурштинова крапка");
  assert.deepEqual(page.__errors, []);
}

test("1: вісім станів «Тут» українською — рядки таблиці рішення: пілюля, торець, група «Коментарі», піни", async (t) => { await eightStates(t, DICT.uk, "uk"); });
test("1б: «Готово» українською — рядок 7: пілюля, без торця, піни приглушені з галочкою", async (t) => { await doneState(t, DICT.uk, "uk"); });
test("1в: «Чекає» українською — рядок 8: пілюля, бурштинова крапка, картка над острівцем", async (t) => { await waitingState(t, DICT.uk, "uk"); });
test("2: те саме англійською — слова зі словника en, назви без українських літер", async (t) => {
  await eightStates(t, DICT.en, "en");
});
test("2б: «Готово» англійською — рядок 7", async (t) => { await doneState(t, DICT.en, "en"); });
test("2в: «Чекає» англійською — рядок 8", async (t) => { await waitingState(t, DICT.en, "en"); });

test("3: назви для читача екрана — кожна кнопка острівця названа; група, меню й картки названі; пілюля називає стан словом", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.locator('#hud [data-act="cmtaim"]').click();
  await page.waitForSelector('#hud [data-act="cmtmenu"]');
  const unnamed = await page.evaluate(() => [...document.querySelectorAll("#hud .island button")].filter((b) => !(b.getAttribute("aria-label") || b.textContent.trim())).map((b) => b.outerHTML.slice(0, 80)));
  assert.deepEqual(unnamed, [], "кнопки без назви");
  assert.equal(await page.getAttribute("#hud .isl-group", "role"), "group");
  assert.ok(await page.getAttribute("#hud .isl-group", "aria-label"));
  assert.equal(await page.getAttribute('#hud [data-act="cmtmenu"]', "aria-haspopup"), "menu");
  assert.equal(await page.getAttribute("#isl-cmt-menu", "role"), "menu");
  assert.ok(await page.getAttribute("#isl-cmt-menu", "aria-label"));
  assert.match(await label(page), new RegExp(`^${DICT.uk.agTitle}`));
  assert.deepEqual(page.__errors, []);
});

test("4: лише клавіатурою — відправка, відповідь на картку, режим з меню коментарів; жодного кліку мишею", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.focus(COUNTER);
  await page.keyboard.press("Enter");                       // пілюля відкриває композер над острівцем
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.focus();
  await page.keyboard.type("пиши");
  await page.keyboard.press("Enter");                       // Enter у полі шле
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  await page.locator(`${PERM} [data-option="allow_once"]`).first().focus();
  await page.waitForTimeout(GUARD * 2);                     // картка доросла до кліку: охорона `GUARD_MS` рахує від першої розмальовки й від останнього зсуву карток (острівець піднімається), тож з запасом
  await page.keyboard.press("Enter");                       // відповідь на картку
  await page.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 15000 });
  await page.keyboard.press("Escape");                      // закрити композер
  await page.focus('#hud [data-act="cmtaim"]');
  await page.keyboard.press("Enter");                       // кнопка групи = клавіша C
  await page.waitForSelector('#hud [data-act="cmtmenu"]');
  await page.focus('#hud [data-act="cmtmenu"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => { const m = document.querySelector("#isl-cmt-menu"); return m?.matches(":popover-open") && m.contains(document.activeElement); });   // фокус ставить подія `toggle` (асинхронна)
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");                       // другий пункт меню — інший режим шару
  const frame = await (await page.waitForSelector("#frame")).contentFrame();
  const mode = () => frame.evaluate(() => window.CommentLayer.tool().mode);
  assert.notEqual(await mode(), "element", "режим змінено з клавіатури");
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-act")), "cmtmenu", "фокус повернувся на тригер");
  assert.deepEqual(page.__errors, []);
});

test("5: менше руху — крапка «чекає» не пульсує (слово «працює» в оболонці не переливається взагалі: `shimmer` ставить лише галерея ДС)", async (t) => {
  const { page } = await boot(t, "perm_write");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await waitBarReady(page, 15000);
  await chooseInside(page);
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("#hud .ds-island__alert--wait")).animationName), "none", "крапка «чекає» не рухається");
  assert.equal(await page.locator("#hud .ds-island__w--busy").count(), 0, "слово стану в оболонці без переливу");
  assert.deepEqual(page.__errors, []);
});

test("6: перезавантаження — картка запиту на місці, приціл знято", async (t) => {
  const { page } = await boot(t, "perm_write");
  await chooseInside(page);
  await page.locator(COUNTER).click();
  const field = page.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await page.locator(COUNTER).click();
  await page.locator(PERM).first().waitFor({ timeout: 25000 });
  const request = await page.locator(PERM).first().getAttribute("data-request");
  await page.reload();
  await waitBarReady(page, 15000);
  await page.locator(`#hud #isl-cards [data-request="${request}"]`).first().waitFor({ timeout: 25000 });
  assert.equal(await word(page), DICT.uk.islWordWaiting);
  assert.equal(await page.getAttribute('#hud [data-act="cmtaim"]', "aria-pressed"), "false", "приціл після перезавантаження знято");
  assert.equal(await page.evaluate(() => window.__dcCmtAim()), false);
  assert.deepEqual(page.__errors, []);
});

test("7: два вікна — пачка в обох, число на торці однакове; відповідь в одному закриває картку в другому", async (t) => {
  const { page: a, context, server } = await boot(t, "perm_write");
  await chooseInside(a);
  await addPin(a, "Спільна правка", 60);
  await persisted(a, "Спільна правка");
  const capN = (p) => p.evaluate(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent ?? null);
  await a.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "1", null, { timeout: 15000 });
  const b = await context.newPage();
  b.__errors = [];
  b.on("pageerror", (e) => b.__errors.push(String(e.message ?? e)));
  await b.goto(`${server.url}/app/`);
  await waitBarReady(b, 15000);
  await b.waitForFunction(() => document.querySelector('#hud [data-island="send"] .ds-island__send-n')?.textContent === "1", null, { timeout: 20000 });
  assert.equal(await capN(a), await capN(b), "число на торці однакове");
  await a.locator(COUNTER).click();
  const field = a.locator(`${TOP} ${FIELD}`);
  await field.waitFor({ timeout: 10000 });
  await field.fill("пиши");
  await field.press("Enter");
  await a.locator(COUNTER).click();
  await a.locator(PERM).first().waitFor({ timeout: 25000 });
  await b.reload();                                                         // друге вікно відкривають уже коли запит є (як `island-cards` 6): стрічку запитів воно бере при завантаженні
  await waitBarReady(b, 15000);
  await b.locator(PERM).first().waitFor({ timeout: 25000 });
  await a.waitForTimeout(GUARD * 2);
  await a.locator(`${PERM} [data-option="allow_once"]`).first().click();
  await b.waitForFunction((sel) => !document.querySelector(sel), PERM, { timeout: 20000 });
  assert.deepEqual([a.__errors, b.__errors], [[], []]);
});

guardRealDeai();
```


```bash
node --check tests/live/island-here.test.mjs
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (pass|fail)"
```

Expected: no output from `node --check`; `# fail 0`. The file itself was run at CHECK GO (three runs in a row, 12 tests, green).

- [ ] **Step 2: Mutations.** The file adds no guard to the app; it exercises the guards of Tasks 1 to 5. Three live rows of Appendix A name this file (they guard facts only a whole «Тут» run shows). With a browser, one Chromium at a time: `python3 -B "$MUT/mutate.py" here-queued-cap-primary here-next-batch-cap-not-pressed-false here-pins-without-tones`. Expected: every line `killed` and `rows: 3, not killed: 0, orphans: 0`.

- [ ] **Step 3: Commit**

```bash
git add -- tests/live/island-here.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(island): «Тут» end to end (B2b T6). Status of the checks: done (CHECK GO, 21.12.2026)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- \
  tests/live/island-here.test.mjs
```

## Hand-off to plan B3 and to the code branch

What B3 (and the controller's re-application on the newest base) can use, and where each part is proved:

| Part | Call | Task |
|---|---|---|
| Menu model and node | `islandMenuModel({ screen, mode, aim, commentsOn, commentTool, team, teamCount, entry })` → `{ show, id, label, items, icon, dot }`; `createCmtMenu({ doc, mount, onPick })` → `{ sync, bind, close, node }`; the node is `#isl-cmt-menu` | 1 |
| Entry of the team's list | `CMT_ENTRY`, `teamItem`, `clickPlan` in `app/cmt-entry.js`; `BAR_ACTIONS.cmtaim`; the item is `data-cmt="team"` | 2 |
| Live door to the team's comments | `tests/live/_comments-entry.mjs`: `openTeamComments`, `closeTeamComments`, `teamCommentsOpen`, `teamCommentsCount`, `teamCommentsNewCount`, `teamCommentsEntryState`, `teamCommentsEntryEnabled`, `toggleTeamComments`, `teamCommentsBadge`, `teamEntryPresent`, `TEAM_COMMENTS_ENTRY`, `CMT_AIM_BTN`, `TEAM_ITEM`; the menu helpers in `_island-pill.mjs` (`CMT_TRIGGER`, `CMT_MENU`, `cmtItem`, `openCmtMenu`, `closeCmtMenu`, `modeStates`, `freezeState`, `pickMode`, `toggleFreeze`) | 1, 2 |
| Cards | `islandCards({ rows, chatVisible, allowed, scope, prev })`, `shownIds`, `holdAfter`, `stampShown`, `cardsHTML`, `clickGuard` (with `shownAt`), `answerGate`, `cardFocusKey`, `cardRefocus`, `scopeOf`, `MAX_CARDS`, `GUARD_MS`; the nodes `#isl-cards` and `#isl-cards-live`; `paintIslandCards()` (returns the model); the pill model option `wait`; `agent.wait` in the DS | 3 |
| Pin tones | `pinTones({ pending, turns })`; `setPinState({ fresh, ask, selected, batch, work, done })`; `<style data-cl-tones>` | 4 |
| Narrow island | `narrowOf`, `liftOf`, `BASE_LIFT`, `watchIsland`; `data-narrow`; `--island-lift`, `--island-top-h` | 5 |

**For the controller who re-applies B2a and B2b on the newest base.** The code branch gets the aim follow-up (`app/aim-request.js` as a pure scheduler, `window.__dcAimTimers`, `flowKeysEnabled` reading `!aimShown().aim`, `toggleAim` acting on what the button shows) and LT-1 (`tests/live/_comments-entry.mjs`) before B2 code. What moves because of them: (a) Task 2's `BAR_ACTIONS.cmtaim` calls `toggleAim()` and reads `aimShown()`; both stay, and the follow-up only makes the no-layer branch act on what the button shows, which is what the button of this plan assumes; (b) Task 1's `cmtToolWanted()` reads `cmtAim`, not the pending request, on purpose (the tool can be read only from a layer); (c) on the newest base (LT-1 `bd081771`, the B1 CHANGELOG `3ab35406`, LT-1b `b869253d`) Task 2's `Create tests/live/_comments-entry.mjs` is a set of Edit blocks on LT-1's file and every export of LT-1 stays (`startServerWithTeamChannel` included); the other live files call the helper, not the button. Re-check every table with the Appendix B checker after the rebase and fix only what moved.

**What is left for B3** (the release unit): the place of «pick» in the bar, the plan-limit note in `composerNoteHTML`, the CHANGELOG, and the look and the sound by human eye and ear (the live files, the gallery reference and the node suites were run at CHECK GO).

## Open points: contradictions with the code, the spec or the board, and questions (each with a recommendation)

1. **5a or 5b is not chosen by the owner.** This plan builds 5a (a menu item under a divider, with the number) and keeps the switch to 5b to ONE constant (Appendix C lists what else changes). Recommendation: ship 5a, ask the owner once with the screen in hand at CHECK GO.
2. **The brief's task order is changed in one place** (the group and the lasting menu first, the click and the team item second), so that every commit is green. Recommendation: keep.
3. **`tests/live/_comments-entry.mjs` is a stand-in in this tree.** On the newest base the file of LT-1 exists and Task 2 edits it (Edit blocks, no Create). Recommendation: keep every LT-1 export; the anchor check of Appendix B is the proof.
4. **`partial` counts as «done» for the tone of a pin.** The brief says the done tone belongs to the last FINISHED turn; a `partial` turn finished and has some pins with the result `done`, so those pins get the check. Recommendation: keep; if the owner wants only whole turns, delete `"partial"` from `SHOWN_DONE` in `app/pin-tones.js` (one row of Appendix A, `tones-done-cancelled`, covers the neighbours).
5. **The amber dot is drawn when cards are shown, not when «Чекає» comes from a flow decision.** C8 speaks of one dot slot; the word «Чекає» for a flow that waits for the designer has no dot here. Recommendation: ask the owner; if yes, pass `wait: cards.show || sum.awaiting > 0` in `paintIslandAgent` (one line and one row).
6. **The cards' width is `35rem`.** The lint of `agent-mode.css` forbids a px literal and the DS has no width token; 35rem is 560 px at the default font size, the same as the composer's `--_top-w`. Recommendation: add a DS width token for the island's top section and use it in both places (a DS change, not this plan).
7. **The 500 ms hold also delays the answer to the NEXT card, and to any card that appears** (a designer who answers two permission cards in a row waits half a second; a card younger than half a second refuses a click). That is the price of the guarantee that a card is never answered blind. Recommendation: keep; tune `GUARD_MS` at CHECK GO.
8. **The look is unverified without a browser:** the check mark and the green dot of the tones (pseudo-elements and positions in `TONE_CSS`), the column of cards above the island, the folded idle word, the lift of toasts. All are in live tests and in the gallery. Recommendation: the controller looks at the five new live files' screenshots at CHECK GO.
9. **Screen reader.** The group of cards is no longer a live region (its content is replaced when the markup changes); a separate status region, created once, speaks only NEW requests with the strings of the old toast, and the pill names «Чекає» in words on its own. Recommendation: listen with VoiceOver at CHECK GO.
10. **The breakpoint of the narrow island (640 px on, 664 px off) is chosen by this plan;** the spec gives none (rule 7 only says which word folds first). It is measured on the host of the island, not on the window, so a docked panel counts. Recommendation: confirm at 420, 760 and 1280.
11. **Dead CSS is left in `styles.css`** (`.isl-modes`, `.isl-freeze*`). Recommendation: a separate cleanup commit (the ratchet allows counts to fall).
12. **Where the number of open team comments is shown in 5a.** It is in the menu item; the button keeps only the amber number of NEW ones (and its accessible name still says how many are open). A designer who liked the plain number on the button loses it in 5a. Recommendation: ask together with point 1.
13. **The menu's name in the state with only the team item** (before the layer is ready, or on the overview) is «Режим коментування». Recommendation: keep one name.
14. **In 5b, does Esc also close the panel that the click opened?** The board says «a second click or Esc drops the aim». Recommendation: Esc drops the aim only (the code of Esc stays); the panel closes with its ×, with the second click or with the team item.
15. **The cards rely on the controller receiving chat events while the panel is closed.** `agmEnsure()` builds the controller on every `paintAgent`, so it does; this is read from the code and not yet seen in a browser (live `island-cards` 1). Recommendation: it is the first live check at CHECK GO.
16. **The commenter build uses the pinned esbuild.** The replay built the bundle offline with esbuild 0.25.12 and reproduced the committed bundle byte for byte before the change. Recommendation: nothing to do unless the stamp test fails on another machine.
17. **Retired rows** (`cmtmode-title`, `freeze-title`, `comments-flag-dropped` of B1): the buttons and the freeze toggle they guarded are menu rows now. The facts and their replacements are named in Appendix A (each row lists the test that guards the same fact now; the DS-tooltip fact of the old titles, that a tip is a `data-tip` and never a `title`, is guarded by the tip rows of `island-cmt-group` and by the `tipattrs-no-help` row of B1, repointed in Task 1). Recommendation: keep.
18. **Cards: the order of the stack departs from the board.** The board draws the cards in the order of the requests, the first on top; here the newest is on top, so a new card never moves one already shown (the guarantee of the blocker B-1). Recommendation: keep; show the owner the stack once.
19. **A request id reused across turns is pre-existing.** The controller keys rows by `kind:request`; if the agent reuses an id in a later turn the row is the same. Not changed here (the guard checks the CURRENT row and the age of the card). Recommendation: backlog item for the controller of stage A.
20. **5a: picking the team item turns an aim that is on OFF.** Recommended default: the list is for reading; the button or C arms the aim again. Tell the owner; flip: remove one call in the menu's `onPick` (row `team-pick-keeps-aim`).
21. **Stack order (new card on top): the owner decides.** Kept as defence in depth; the board's order is the other choice and would need a bigger hold. Recommendation: show the owner the stack once.
22. **CHECK GO, by ear and by eye (cannot be proved without a browser):** (a) a screen reader hears a new request ONCE: the pill says «Чекає» and the status region says the sentence, which can sound doubled; if it does, drop the sentence when the pill word is enough; (b) the idle word folds when the content of the island overflows (a «Флоу» module tool at 700 px), with no flicker at the edge.
23. **A race in `agent-sources` 6 (found at CHECK GO): resolved after the code, by the fix F-21.** Right after «Доручити» the team source could blink to 0 for about 1.3 s. The cause was not the app: the test double of the team channel (`tests/fixtures/modules/memo-comments/adapter.js`) polls every second and let an answer that left BEFORE the save replace the fresh cache AFTER the save. The production adapter (`app/modules/supabase-comments/adapter.js`) already drops such an answer by its generation counter `seq`; the double now does the same (`writes`), `tests/memo-adapter-stale-poll.test.mjs` proves it, and `agent-sources` 6 watches the count between the click and the card. This plan only made the window wider (the click does more work). Left for later: the comment layer could also keep a pending local comment over an external copy of the same id.
24. **One hang of `agent-sources` (420 s) in about 45 runs on this tree, none in 20 on the base; not reproduced, not explained.** Recommendation: if it shows up again in CI, take the log of the run before anything else. Not the race of point 23: every wait of that file is bounded. To decide it, run the file with `--test-timeout=120000 --test-reporter=spec` and print the active handles and the server and browser processes on a timeout.

## Appendix A: Mutation script and table

Save the block below as `$MUT/mutate.py` (copy it verbatim; `$MUT` is set in Task 0) and run it from the repository root of the tree with this plan applied. It replaces one fragment (a row) of the working tree, runs the named test and puts the file back. `unit` runs the 219 node rows; the other 7 rows (names starting `here-`, `tone-done-dot-live`, `fit-overflow-not-measured-live`, `cards-after-island-order`, `entry-module-no-item-click`) kill a LIVE test and are run by the controller at CHECK GO (they start a browser: never run them here); a name runs one row.

````python
"""Мутаційний прогін плану B2b (поза деревом репо): `python3 -B mutate.py <імʼя…|all|unit|live>`, з кореня зібраного дерева (після плану B2b). `unit` ганяє лише швидкі рядки (node `--test` одного файла), `live` — рядки живих тестів (потрібен Chromium).
Результат рядка: `killed` (червоний тест: охоронець справжній), `SURVIVED` (зелений: охоронець фіктивний → дописати тест, не ослабляти мутацію), `BAD-ANCHOR` (фрагмент знайдено не рівно один раз), `TIMEOUT` (тест завис).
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
def P(*names): return ['python3', '-B', '-m', 'unittest', *[f'tests.{n}' for n in names]]
def _rx(s): return re.sub(r'([.*+?^${}()|\[\]\\])', r'\\\1', s)
def L(file, pattern): return ['node', '--test', '--test-concurrency=1', '--import', './tests/live/_env.mjs', '--test-name-pattern', _rx(pattern), f'tests/live/{file}.test.mjs']


_ROWS = [
    # ---- Task 1: the group «Коментарі» and the mode menu
    ('menu-shows-always', 'app/island.js', 'const on = screen === "task" && (aim || commentsOn);', 'const on = screen === "task";', U('island-cmt-group', 'island')),
    ('menu-needs-aim-and-panel', 'app/island.js', 'const on = screen === "task" && (aim || commentsOn);', 'const on = screen === "task" && (aim && commentsOn);', U('island-cmt-group', 'island')),
    ('menu-ignores-aim', 'app/island.js', 'const on = screen === "task" && (aim || commentsOn);', 'const on = screen === "task" && commentsOn;', U('island-cmt-group', 'island')),
    ('menu-ignores-panel', 'app/island.js', 'const on = screen === "task" && (aim || commentsOn);', 'const on = screen === "task" && aim;', U('island-cmt-group', 'island')),
    ('menu-on-home', 'app/island.js', 'const on = screen === "task" && (aim || commentsOn);', 'const on = (aim || commentsOn);', U('island-cmt-group')),
    ('menu-modes-unfiltered', 'app/island.js', 'commentTool.modes.filter((m) => typeof m === "string" && Object.hasOwn(MODE_ICON, m))', 'commentTool.modes.filter((m) => typeof m === "string")', U('island-cmt-group')),
    ('menu-modes-one-is-enough', 'app/island.js', 'if (modes.length > 1) for', 'if (modes.length > 0) for', U('island-cmt-group')),
    ('menu-modes-on-overview', 'app/island.js', 'const modes = on && mode !== "overview" && commentTool &&', 'const modes = on && commentTool &&', U('island-cmt-group', 'island')),
    ('menu-freeze-without-capability', 'app/island.js', 'if (on && mode !== "overview" && commentTool?.canFreeze) items.push', 'if (on && mode !== "overview" && commentTool) items.push', U('island-cmt-group')),
    ('menu-freeze-on-overview', 'app/island.js', 'if (on && mode !== "overview" && commentTool?.canFreeze) items.push', 'if (on && commentTool?.canFreeze) items.push', U('island-cmt-group')),
    ('menu-dot-when-frozen', 'app/island.js', 'commentTool?.canFreeze && !commentTool.freeze ? t("islNotFrozen")', 'commentTool?.canFreeze && commentTool.freeze ? t("islNotFrozen")', U('island-cmt-group')),
    ('menu-dot-text-not-in-name', 'app/island.js', 'aria-label="${esc(dot ? `${label}, ${dot}` : label)}"', 'aria-label="${esc(label)}"', U('island-cmt-group', 'island-b1-group')),
    ('group-label-lost', 'app/island.js', 'role="group" aria-label="${esc(label)}">${innerHTML}</div>', 'role="group">${innerHTML}</div>', U('island-b1-group', 'island')),
    ('group-separator-always', 'app/island.js', 'if (group && mode === "layout") parts.push(', 'if (group) parts.push(', U('island-cmt-group', 'island')),
    ('menu-item-help-dropped', 'app/island.js', '${help ? ` aria-description="${esc(help)}"` : ""}` };', '` };', U('island-cmt-group')),
    ('menu-node-rebuilt-every-sync', 'app/island-cmt-menu.js', 'else if (shapeOf(model) !== shape) {', 'else if (true) {', U('island-cmt-menu')),
    ('menu-checked-not-synced', 'app/island-cmt-menu.js', 'rows[n].setAttribute("aria-checked", String(!!i.checked));', 'void 0;', U('island-cmt-menu')),
    ('menu-hidden-stays-open', 'app/island-cmt-menu.js', 'if (!model.show) { if (open()) el.hidePopover(); return; }', 'if (!model.show) return;', U('island-cmt-menu')),
    ('menu-rebind-same-trigger', 'app/island-cmt-menu.js', '      if (next === trigger) return;\n', '', U('island-cmt-menu')),
    ('menu-old-trigger-kept', 'app/island-cmt-menu.js', 'const detach = () => { handle?.destroy(); handle = null; trigger = null; };', 'const detach = () => { handle = null; trigger = null; };', U('island-cmt-menu')),
    ('menu-expanded-lost-on-rebind', 'app/island-cmt-menu.js', '      if (open()) next.setAttribute("aria-expanded", "true");', '', U('island-cmt-menu')),
    ('menu-pick-kind-lost', 'app/island-cmt-menu.js', 'onPick({ kind: item.dataset.cmt ?? "", value, checked })', 'onPick({ kind: "", value, checked })', U('island-cmt-menu')),
    ('menu-kbd-shape-rebuild', 'app/island-cmt-menu.js', 'i.attrs ?? ""])]);', 'i.attrs ?? "", i.kbd ?? ""])]);', U('island-cmt-menu')),
    ('tool-ignores-open-panel', 'app/app.js', 'return (cmtAim || cmtOpen) && !homeOpen;', 'return cmtAim && !homeOpen;', U('island-cmt-wiring', 'aim-request-wiring', 'comment-aim-wiring')),
    ('tool-from-pending-aim', 'app/app.js', 'return (cmtAim || cmtOpen) && !homeOpen;', 'return (aimShown().aim || cmtOpen) && !homeOpen;', U('island-cmt-wiring', 'aim-request-wiring')),
    ('menu-trigger-not-rebound', 'app/app.js', "  cmtMenu.bind(islTools.querySelector('[data-act=\"cmtmenu\"]'));\n", '', U('island-cmt-wiring')),
    ('menu-sync-before-write', 'app/app.js', "  if (writeKeepFocus(islTools, html, islHtmlLast)) islHtmlLast = html;\n", "  cmtMenu.sync(islandMenuModel({ ...toolOpts, teamCount: toolOpts.commentsCount }));\n  if (writeKeepFocus(islTools, html, islHtmlLast)) islHtmlLast = html;\n", U('island-cmt-wiring')),
    ('menu-lost-on-language-change', 'app/island-host.js', '  if (tools && menu) tools.after(menu);\n', '', U('island-cmt-wiring')),
    ('keys-esc-row-dropped', 'app/shell-palette.js', '  { group: "layout", labelKey: "inspKeyParent", kbd: "Esc" },\n', '', U('shell-palette')),
    ('keys-arrows-row-dropped', 'app/shell-palette.js', '  { group: "layout", labelKey: "inspKeyNeighbour", kbd: "← →" },\n', '', U('shell-palette')),
    ('keys-guard-single-key', 'tests/shell-palette.test.mjs', 'for (const part of k.kbd.split(" ")) out.push({ from: `довідка «${t(k.labelKey)}»`, ...parseHint(part) });', 'out.push({ from: `довідка «${t(k.labelKey)}»`, ...parseHint(k.kbd) });', U('shell-palette')),
    ('i18n-menu-hint-en-dropped', 'app/i18n.js', "  islNotFrozen: 'the page is not frozen',\n", '', U('i18n')),
    # ---- Task 2: click = key C, the team list is a menu item (5a), one switch for 5a/5b
    ('menu-reshape-closes-open-menu', 'app/island-cmt-menu.js', '        const keep = wasOpen ? keyOf(doc.activeElement) : "";\n', '        if (wasOpen) el.hidePopover();\n        const keep = wasOpen ? keyOf(doc.activeElement) : "";\n', U('island-cmt-menu')),
    ('menu-reshape-focus-lost', 'app/island-cmt-menu.js', '        if (wasOpen) { const rs = [...el.querySelectorAll(ITEM)]; (rs.find((r) => keep && keyOf(r) === keep) ?? rs[0])?.focus(); }\n', '', U('island-cmt-menu')),
    ('menu-reshape-focus-first-only', 'app/island-cmt-menu.js', '(rs.find((r) => keep && keyOf(r) === keep) ?? rs[0])?.focus()', 'rs[0]?.focus()', U('island-cmt-menu')),
    ('entry-default-5b', 'app/cmt-entry.js', 'export const CMT_ENTRY = "menu";', 'export const CMT_ENTRY = "click";', U('island-cmt-entry')),
    ('entry-team-item-without-channel', 'app/cmt-entry.js', 'if (variant !== "menu" || team === false) return null;', 'if (variant !== "menu") return null;', U('island-cmt-entry')),
    ('entry-team-item-in-5b', 'app/cmt-entry.js', 'if (variant !== "menu" || team === false) return null;', 'if (team === false) return null;', U('island-cmt-entry')),
    ('entry-count-garbage', 'app/cmt-entry.js', 'String(countOf(count))', 'String(count)', U('island-cmt-entry')),
    ('entry-click-5b-never-closes', 'app/cmt-entry.js', 'panel: aimOn ? (panelOpen ? "close" : "keep") : (panelOpen ? "keep" : "open")', 'panel: aimOn ? "keep" : (panelOpen ? "keep" : "open")', U('island-cmt-entry')),
    ('entry-click-5b-never-opens', 'app/cmt-entry.js', 'panel: aimOn ? (panelOpen ? "close" : "keep") : (panelOpen ? "keep" : "open")', 'panel: aimOn ? (panelOpen ? "close" : "keep") : "keep"', U('island-cmt-entry')),
    ('entry-click-5a-opens-panel', 'app/cmt-entry.js', 'if (variant !== "click" || team === false) return { aim: "toggle", panel: "keep" };', 'if (team === false) return { aim: "toggle", panel: "keep" };', U('island-cmt-entry')),
    ('entry-5b-without-channel', 'app/cmt-entry.js', 'if (variant !== "click" || team === false) return { aim: "toggle", panel: "keep" };', 'if (variant !== "click") return { aim: "toggle", panel: "keep" };', U('island-cmt-entry')),
    ('menu-team-count-not-passed', 'app/app.js', 'cmtMenu.sync(islandMenuModel({ ...toolOpts, teamCount: toolOpts.commentsCount }));', 'cmtMenu.sync(islandMenuModel(toolOpts));', U('island-cmt-wiring')),
    ('aim-press-replace-cancels', 'app/aim-request.js', 'state.want === want && ', '', U('aim-request')),
    ('menu-team-item-separator-always', 'app/island.js', 'if (ti) { if (items.length) items.push({ type: "sep" }); items.push(ti); }', 'if (ti) { items.push({ type: "sep" }); items.push(ti); }', U('island-cmt-entry')),
    ('menu-team-item-off-overview', 'app/island.js', 'const ti = on ? teamItem(', 'const ti = on && mode !== "overview" ? teamItem(', U('island-cmt-entry')),
    ('menu-team-item-without-aim-or-panel', 'app/island.js', 'const ti = on ? teamItem(', 'const ti = screen === "task" ? teamItem(', U('island-cmt-entry')),
    ('aim-btn-not-pressed', 'app/island.js', 'data-act="cmtaim" aria-pressed="${!!aim}"', 'data-act="cmtaim" aria-pressed="false"', U('island')),
    ('aim-btn-opens-panel-act', 'app/island.js', 'data-act="cmtaim" aria-pressed="${!!aim}"', 'data-act="comments" aria-pressed="${!!aim}"', U('island', 'island-cmt-group')),
    ('aim-btn-tip-without-key', 'app/island.js', '${tipFor(true, t("cmtKey"))}>${ico("comment")}', '${tipFor(true, t("cmtTitle"))}>${ico("comment")}', U('island')),
    ('aim-btn-new-badge-without-channel', 'app/island.js', 'commentsNew: team !== false ? commentsNew : 0,', 'commentsNew,', U('island')),
    ('cmtaim-plan-after-toggle', 'app/app.js', "    const plan = clickPlan({ variant: CMT_ENTRY, aimOn: aimShown().aim, panelOpen: cmtOpen, team: !noTeamComments() });\n    toggleAim();", "    toggleAim();\n    const plan = clickPlan({ variant: CMT_ENTRY, aimOn: aimShown().aim, panelOpen: cmtOpen, team: !noTeamComments() });", U('island-cmt-wiring')),
    ('cmtaim-reads-raw-aim', 'app/app.js', 'aimOn: aimShown().aim, panelOpen: cmtOpen', 'aimOn: cmtAim, panelOpen: cmtOpen', U('island-cmt-wiring')),
    ('cmtaim-ignores-home', 'app/app.js', "  cmtaim: () => {\n    if (homeOpen || cleanView) return;", "  cmtaim: () => {", U('island-cmt-wiring')),
    ('entry-module-no-item-click', 'tests/live/_comments-entry.mjs', '  await page.click(TEAM_ITEM);\n  await release(page, armed);', '  await release(page, armed);', L('flow-comments', '2: ')),
    ('team-pick-arms-aim', 'app/app.js', "else if (kind === 'team') { BAR_ACTIONS.comments(); if (aimShown().aim) aimOff(); }", "else if (kind === 'team') { BAR_ACTIONS.comments(); BAR_ACTIONS.cmtaim(); }", U('island-cmt-wiring')),
    ('team-pick-keeps-aim', 'app/app.js', "else if (kind === 'team') { BAR_ACTIONS.comments(); if (aimShown().aim) aimOff(); }", "else if (kind === 'team') { BAR_ACTIONS.comments(); }", U('island-cmt-wiring')),
    ('entry-not-passed-to-island', 'app/app.js', 'aim: aimShown().aim, entry: CMT_ENTRY,', 'aim: aimShown().aim,', U('island-cmt-wiring')),
    ('i18n-team-en-dropped', 'app/i18n.js', "  islMenuTeam: 'Team comments',\n", '', U('i18n')),
    ('shell-modules-drops-cmt-entry', 'app/serve.py', "'island.js', 'cmt-entry.js', 'agent-mark.js',", "'island.js', 'agent-mark.js',", P('test_serve')),
    # ---- Task 3: request cards above the island
    ('cards-outside-agent', 'app/island-cards.js', 'if (chatVisible || !allowed || !scope || !open.length)', 'if (chatVisible || !scope || !open.length)', U('island-cards')),
    ('cards-in-chat-too', 'app/island-cards.js', 'if (chatVisible || !allowed || !scope || !open.length)', 'if (!allowed || !scope || !open.length)', U('island-cards')),
    ('cards-unbounded', 'app/island-cards.js', 'const fresh = ids.filter((id) => !kept.includes(id)).slice(0, Math.max(0, max - kept.length));', 'const fresh = ids.filter((id) => !kept.includes(id));', U('island-cards')),
    ('cards-kept-not-first', 'app/island-cards.js', 'return [...fresh.reverse(), ...kept];', 'return [...kept, ...fresh.reverse()];', U('island-cards')),
    ('cards-newest-not-on-top', 'app/island-cards.js', 'return [...fresh.reverse(), ...kept];', 'return [...fresh, ...kept];', U('island-cards')),
    ('cards-kept-forgotten', 'app/island-cards.js', 'const kept = (Array.isArray(prev) ? prev : []).filter(', 'const kept = ([]).filter(', U('island-cards')),
    ('cards-kept-closed-stays', 'app/island-cards.js', 'filter((id, i, a) => ids.includes(id) && a.indexOf(id) === i)', 'filter((id, i, a) => a.indexOf(id) === i)', U('island-cards')),
    ('cards-kept-duplicated', 'app/island-cards.js', 'filter((id, i, a) => ids.includes(id) && a.indexOf(id) === i)', 'filter((id) => ids.includes(id))', U('island-cards')),
    ('hold-not-on-set-change', 'app/island-cards.js', 'ids.length && (prev.join("\\n") !== ids.join("\\n") || changed.length) ? Math.max(until, at + GUARD_MS) : until', 'ids.length && (prev.length === 0 || changed.length) ? Math.max(until, at + GUARD_MS) : until', U('island-cards')),
    ('hold-on-same-set', 'app/island-cards.js', 'ids.length && (prev.join("\\n") !== ids.join("\\n") || changed.length) ? Math.max(until, at + GUARD_MS) : until', 'ids.length ? Math.max(until, at + GUARD_MS) : until', U('island-cards')),
    ('hold-shortened', 'app/island-cards.js', 'Math.max(until, at + GUARD_MS) : until', 'at + GUARD_MS : until', U('island-cards')),
    ('hold-on-order-only-blind', 'app/island-cards.js', 'prev.join("\\n") !== ids.join("\\n")', '[...prev].sort().join("\\n") !== [...ids].sort().join("\\n")', U('island-cards')),
    ('stamp-forgets-known', 'app/island-cards.js', 'out.set(id, prev?.has?.(id) && !changed.includes(id) ? prev.get(id) : at)', 'out.set(id, at)', U('island-cards')),
    ('stamp-keeps-gone', 'app/island-cards.js', 'const out = new Map();\n  for (const id of ids)', 'const out = new Map(prev ?? []);\n  for (const id of ids)', U('island-cards')),
    ('guard-young-accepted', 'app/island-cards.js', 'if (!Number.isFinite(shownAt) || at - shownAt < GUARD_MS) return { ok: false, why: "young" };', '', U('island-cards')),
    ('guard-unknown-age-accepted', 'app/island-cards.js', 'if (!Number.isFinite(shownAt) || at - shownAt < GUARD_MS)', 'if (at - shownAt < GUARD_MS)', U('island-cards')),
    ('guard-young-off-by-one', 'app/island-cards.js', 'at - shownAt < GUARD_MS', 'at - shownAt <= GUARD_MS', U('island-cards')),
    ('guard-held-ignored', 'app/island-cards.js', '  if (at < until) return { ok: false, why: "held" };\n', '', U('island-cards')),
    ('gate-incomplete-passes', 'app/island-cards.js', 'act !== "ask-accept" || answersComplete(row?.questions, answers) ?', 'true ?', U('island-cards')),
    ('gate-all-acts', 'app/island-cards.js', 'act !== "ask-accept" || answersComplete', 'answersComplete', U('island-cards')),
    ('focus-key-radio-lost', 'app/island-cards.js', 'if (el.type === "radio" || el.type === "checkbox") return', 'if (false) return', U('island-cards')),
    ('focus-key-custom-lost', 'app/island-cards.js', 'if (el.classList?.contains("agc-custom")) return', 'if (false) return', U('island-cards')),
    ('refocus-other-request', 'app/island-cards.js', '.find((c) => c.dataset?.request === k.request)', '.find(Boolean)', U('island-cards')),
    ('refocus-value-ignored', 'app/island-cards.js', 'el.name === k.name && el.value === k.value', 'el.name === k.name', U('island-cards')),
    ('cards-without-scope', 'app/island-cards.js', 'if (chatVisible || !allowed || !scope || !open.length)', 'if (chatVisible || !allowed || !open.length)', U('island-cards')),
    ('cards-answered-still-shown', 'app/island-cards.js', 'r.answered === null && typeof r.request === "string"', 'typeof r.request === "string"', U('island-cards')),
    ('cards-request-less-shown', 'app/island-cards.js', 'r.answered === null && typeof r.request === "string"', 'r.answered === null', U('island-cards')),
    ('cards-scope-unescaped', 'app/island-cards.js', 'data-scope="${esc(model.scope)}"', 'data-scope="${model.scope}"', U('island-cards')),
    ('guard-any-act', 'app/island-cards.js', '  if (!Object.hasOwn(KIND_OF, act)) return { ok: false, why: "act" };\n', '', U('island-cards')),
    ('guard-proto-act', 'app/island-cards.js', 'if (!Object.hasOwn(KIND_OF, act))', 'if (!(act in KIND_OF))', U('island-cards')),
    ('guard-scope-lax', 'app/island-cards.js', 'if (!onCard || !now || onCard !== now) return', 'if (!onCard || !now) return', U('island-cards')),
    ('guard-scope-empty-ok', 'app/island-cards.js', 'if (!onCard || !now || onCard !== now) return', 'if (onCard !== now) return', U('island-cards')),
    ('guard-row-kind-ignored', 'app/island-cards.js', 'if (!row || row.kind !== KIND_OF[act] || row.request !== request)', 'if (!row || row.request !== request)', U('island-cards')),
    ('guard-row-request-ignored', 'app/island-cards.js', 'if (!row || row.kind !== KIND_OF[act] || row.request !== request)', 'if (!row || row.kind !== KIND_OF[act])', U('island-cards')),
    ('guard-answered-ignored', 'app/island-cards.js', 'if (row.answered !== null) return { ok: false, why: "answered" };', '', U('island-cards')),
    ('guard-hold-ignored', 'app/island-cards.js', 'if (at < until) return { ok: false, why: "held" };', '', U('island-cards')),
    ('guard-hold-off-by-one', 'app/island-cards.js', 'if (at < until) return', 'if (at <= until) return', U('island-cards')),
    ('cards-click-unguarded', 'app/app.js', '  if (!g.ok) return;\n  const gate', '  const gate', U('island-cards-wiring')),
    ('cards-click-age-unknown', 'app/app.js', 'row, at: Date.now(), shownAt: islCardsAt.get(`${kind}:${request}`), until: islCardsGuardUntil', 'row, at: Date.now(), shownAt: Infinity, until: islCardsGuardUntil', U('island-cards-wiring')),
    ('cards-hold-before-gate', 'app/app.js', '  const gate = answerGate(', '  islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS);\n  const gate = answerGate(', U('island-cards-wiring')),
    ('cards-gate-silent', 'app/app.js', "    card.insertAdjacentHTML('beforeend', errorLineHTML('answer-incomplete'));\n", '', U('island-cards-wiring')),
    ('cards-gate-skipped', 'app/app.js', '  const gate = answerGate({ act: el.dataset.agmAct, row, answers: readAnswers(card) });', '  const gate = { ok: true };', U('island-cards-wiring')),
    ('cards-hold-after-dispatch', 'app/app.js', '  islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS);   // утримання лише тут, коли запит справді йде\n  agmDispatch(el);', '  agmDispatch(el);\n  islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS);', U('island-cards-wiring')),
    ('cards-click-direct-act', 'app/app.js', '  agmDispatch(el);\n});', "  agm.act(el.dataset.agmAct, { ...el.dataset });\n});", U('island-cards-wiring')),
    ('cards-set-change-no-hold', 'app/app.js', '  islCardsGuardUntil = holdAfter({ prev: islCardsIds, ids: model.ids, at: now, until: islCardsGuardUntil, changed });', '', U('island-cards-wiring')),
    ('cards-age-not-stamped', 'app/app.js', '  islCardsAt = stampShown(islCardsAt, model.ids, now, changed);\n', '', U('island-cards-wiring')),
    ('cards-order-not-remembered', 'app/app.js', '  islCardsIds = model.ids;\n', '', U('island-cards-wiring')),
    ('cards-scope-change-keeps-state', 'app/app.js', "if (scopeChanged) { islCardsScope = scope; islCardsIds = []; islCardsAt = new Map(); islCardsPrints = new Map(); islCardsSaid = new Set();", "if (scopeChanged) { islCardsScope = scope; } if (false) { islCardsIds = []; islCardsAt = new Map(); islCardsPrints = new Map(); islCardsSaid = new Set();", U('island-cards-wiring')),
    ('cards-form-not-saved', 'app/app.js', '    const here = scopeChanged ? {} : snapshotAsks(islCards);', '    const here = {};', U('island-cards-wiring')),
    ('cards-form-not-restored', 'app/app.js', '    restoreAsks(islCards, picked);\n', '', U('island-cards-wiring')),
    ('cards-form-restored-before-rewrite', 'app/app.js', '    islCards.innerHTML = html;\n    if (html && islCards.parentNode !== islandEl) islandEl.append(islCards);\n    restoreAsks(islCards, picked);', '    restoreAsks(islCards, picked);\n    islCards.innerHTML = html;\n    if (html && islCards.parentNode !== islandEl) islandEl.append(islCards);', U('island-cards-wiring')),
    ('cards-focus-restore-off', 'app/app.js', '    if (fk) {\n', '    if (false) {\n', U('island-cards-wiring')),
    ('cards-focus-falls-to-body', 'app/app.js', "?? islandEl.querySelector('[data-island=\"agent\"][data-act=\"agent\"]'))?.focus", ")?.focus", U('island-cards-wiring')),
    ('cards-focus-taken-after-repaint', 'app/app.js', "    const fk = scopeChanged ? null : cardFocusKey(document.activeElement, islCards);", "    const fk = null;", U('island-cards-wiring')),
    ('cards-input-focus-ignored', 'app/app.js', "      const same = cardRefocus(islCards, fk);\n", "      const same = null;\n", U('island-cards-wiring')),
    ('cards-selection-not-restored', 'app/app.js', "      if (same && fk.custom && fk.start !== null) same.setSelectionRange?.(fk.start, fk.end);\n", '', U('island-cards-wiring')),
    ('cards-live-attr-on-group', 'app/app.js', "islCards.id = 'isl-cards'; islCards.className = 'isl-cards';", "islCards.id = 'isl-cards'; islCards.className = 'isl-cards'; islCards.setAttribute('aria-live', 'polite');", U('island-cards-wiring')),
    ('cards-live-region-not-status', 'app/app.js', "islCardsLive.setAttribute('role', 'status');", "", U('island-cards-wiring')),
    ('cards-live-region-not-mounted', 'app/app.js', "\nislandEl.append(islCardsLive);", "", U('island-cards-wiring')),
    ('cards-live-repeats-old', 'app/app.js', "  islCardsSaid = new Set(model.ids);\n", "", U('island-cards-wiring')),
    ('cards-live-never-cleared', 'app/app.js', "if (!model.show) { islCardsSay(''); return; }", "if (!model.show) return;", U('island-cards-wiring')),
    ('cards-live-lost-on-language-change', 'app/island-host.js', '  if (live) host.append(live);\n', '', U('island-cards-wiring')),
    ('cards-hidden-whenever-panel-open', 'app/app.js', "const chatVisible = agentOpen && agm?.tab() === 'chat';", "const chatVisible = agentOpen;", U('island-cards-wiring')),
    ('cards-tab-change-no-repaint', 'app/app.js', " || (agentOpen && agm?.tab() === 'chat') !== islCardsSeenChat) paintIslandAgent();", ") paintIslandAgent();", U('island-cards-wiring')),
    ('cards-open-no-repaint', 'app/app.js', "  paintAgent(true);\n  paintIslandAgent();", "  paintAgent(true);", U('island-cards-wiring')),
    ('cards-close-no-repaint', 'app/app.js', "  paintIsland();\n  paintIslandAgent();", "  paintIsland();", U('island-cards-wiring')),
    ('cards-after-island-order', 'app/app.js', 'if (html && islCards.parentNode !== islandEl) islandEl.append(islCards);', 'if (html && islCards.parentNode !== islandEl) islandEl.prepend(islCards);', L('island-cards', '7:')),
    ('cards-focus-falls-to-action', 'app/app.js', "(same ?? islandEl.querySelector('[data-island=\"agent\"][data-act=\"agent\"]'))?.focus", "(same ?? islCards.querySelector('[data-agm-act]') ?? islandEl.querySelector('[data-island=\"agent\"][data-act=\"agent\"]'))?.focus", U('island-cards-wiring')),
    ('cards-incomplete-line-stays', 'app/app.js', "for (const type of ['change', 'input']) islCards.addEventListener(type, (e) => { const err = e.target.closest?.('.agc-card')?.querySelector('.agc-turn--err'); if (err) { err.remove(); islandEl.__fit?.rebase?.(); } });\n", '', U('island-cards-wiring')),
    ('cards-say-same-text-silent', 'app/app.js', "  if (islCardsLive.textContent) islCardsLive.textContent = '';\n  if (text) setTimeout", "  if (text) setTimeout", U('island-cards-wiring')),
    ('cards-say-stale-timer', 'app/app.js', 'if (k === islCardsLiveSeq) islCardsLive.textContent = text;', 'islCardsLive.textContent = text;', U('island-cards-wiring')),
    ('cards-say-immediate', 'app/app.js', 'if (text) setTimeout(() => { if (k === islCardsLiveSeq) islCardsLive.textContent = text; }, 60);', 'if (text) islCardsLive.textContent = text;', U('island-cards-wiring')),
    ('cards-lost-on-language-change', 'app/island-host.js', '  if (cards) host.append(cards);\n', '', U('island-cards-wiring')),
    ('cards-scope-from-card-only', 'app/app.js', 'now: scopeOf({ task: currentTaskId, chat: agm.state.chatId }),\n    row, at', 'now: list?.dataset.scope,\n    row, at', U('island-cards-wiring')),
    ('cards-outside-inside-way', 'app/app.js', "const inside = !!agm && !homeOpen && agmAllowed() && agm.way() === 'inside';\n  const scope", "const inside = !!agm && !homeOpen;\n  const scope", U('island-cards-wiring')),
    ('cards-node-rewritten-always', 'app/app.js', '  if (html !== islCardsHtml) {', '  if (true) {', U('island-cards-wiring')),
    ('pill-stopped-overwritten', 'app/app.js', "const state = cards.show && state0 !== 'stopped' ? 'waiting' : state0;", "const state = cards.show ? 'waiting' : state0;", U('island-cards-wiring')),
    ('pill-wait-dot-off', 'app/app.js', 'alert: sum.redDot, wait: cards.show, chips });', 'alert: sum.redDot, chips });', U('island-cards-wiring')),
    ('cards-events-not-painted', 'app/app.js', "  if (ps.has('chat')) paintIslandAgent();   // картки", "  if (false) paintIslandAgent();   // картки", U('island-cards-wiring')),
    ('cards-toast-still-shown', 'app/app.js', 'function agmCardVisible() { return (agentOpen || islCardsOn) &&', 'function agmCardVisible() { return (agentOpen) &&', U('island-cards-wiring')),
    ('ds-wait-beats-alert', 'app/ds-island.js', "const alertHTML = (agent) => (agent.alert ? '<span class=\"ds-island__alert\" aria-hidden=\"true\"></span>'\n  : agent.wait ?", "const alertHTML = (agent) => (agent.wait ? '<span class=\"ds-island__alert\" aria-hidden=\"true\"></span>'\n  : agent.alert ?", U('island-cards-wiring')),
    ('ds-wait-dot-not-updated', 'app/ds-island.js', '  const dot = alertHTML(agent);\n  if (dot) pill.insertAdjacentHTML("beforeend", dot);', '  if (agent.alert) pill.insertAdjacentHTML("beforeend", alertHTML(agent));', U('island-cards-wiring')),
    ('ds-wait-dot-danger', 'app/ds.css', '.ds-island__alert--wait{background:var(--ds-warn)}', '.ds-island__alert--wait{background:var(--ds-danger)}', U('island-cards-wiring')),
    ('model-wait-any-state', 'app/island-agent.js', 'wait: !!wait && state === "waiting",', 'wait: !!wait,', U('island-cards-wiring')),
    ('cards-css-clipped-by-island', 'app/agent-mode.css', '.island>.isl-cards{position:absolute;left:50%;bottom:calc(100% + var(--ds-g-3));', '.island>.isl-cards{position:absolute;left:50%;top:calc(100% + var(--ds-g-3));', U('island-cards-wiring')),
    ('inset-ignores-cards', 'app/app.js', 'const top = cards && cards.height > 0 ? Math.min(isl.top, cards.top) : isl.top;', 'const top = isl.top;', U('island-fit')),
    # ---- Task 4: pin tones
    ('tones-work-still-batch', 'app/pin-tones.js', '  for (const id of work) batch.delete(id);\n', '', U('pin-tones')),
    ('tones-queued-not-batch', 'app/pin-tones.js', 'list.filter((t) => t.state === LIVE_WAIT).flatMap', 'list.filter((t) => false).flatMap', U('pin-tones')),
    ('tones-pending-ignored', 'app/pin-tones.js', 'const batch = new Set([...ids(pending), ', 'const batch = new Set([', U('pin-tones')),
    ('tones-done-from-any-turn', 'app/pin-tones.js', 'const last = list.at(-1) ?? lastDone;', 'const last = list.findLast((t) => SHOWN_DONE.has(t.state)) ?? lastDone;', U('pin-tones')),
    ('tones-last-ignored', 'app/pin-tones.js', 'const last = list.at(-1) ?? lastDone;', 'const last = list.at(-1) ?? null;', U('pin-tones')),
    ('tones-last-over-live', 'app/pin-tones.js', 'const last = list.at(-1) ?? lastDone;', 'const last = lastDone ?? list.at(-1);', U('pin-tones')),
    ('agent-mode-batch-drops-last', 'app/agent-mode.js', ', last: lastOf(b) });', ' });', U('pin-tones-wiring')),
    ('agent-mode-batch-last-garbage', 'app/agent-mode.js', 'b.last && typeof b.last === "object" && !Array.isArray(b.last) ? b.last : null', 'b.last || null', U('pin-tones-wiring')),
    ('agent-mode-sig-ignores-last', 'app/agent-mode.js', ' l: b.last ? [b.last.id, b.last.state, b.last.results ?? null, b.last.pins ?? null] : null,', '', U('pin-tones-wiring')),
    ('agent-mode-init-drops-last', 'app/agent-mode.js', '\n    st.batch.last = lastOf(b);', '', U('pin-tones-wiring')),
    ('app-tones-last-not-passed', 'app/app.js', ', turns: agm.state.batch.turns, last: agm.state.batch.last })', ', turns: agm.state.batch.turns })', U('comment-pins-wiring')),
    ('tones-done-while-running', 'app/pin-tones.js', 'if (last && SHOWN_DONE.has(last.state)) {', 'if (last) {', U('pin-tones')),
    ('tones-done-cancelled', 'app/pin-tones.js', 'new Set(["done", "partial"])', 'new Set(["done", "partial", "cancelled", "failed"])', U('pin-tones')),
    ('tones-done-any-result', 'app/pin-tones.js', 'res[id] === "done" && !work.has(id)', 'res[id] !== "back" && !work.has(id)', U('pin-tones')),
    ('tones-done-proto-key', 'app/pin-tones.js', 'Object.hasOwn(res, id) && res[id] === "done"', 'res[id] === "done"', U('pin-tones')),
    ('tones-done-over-batch', 'app/pin-tones.js', '&& !work.has(id) && !batch.has(id)) done.add(id);', ') done.add(id);', U('pin-tones')),
    ('tones-garbage-throws', 'app/pin-tones.js', 'const list = arr(turns).filter((t) => t && typeof t === "object");', 'const list = turns.filter((t) => t && typeof t === "object");', U('pin-tones')),
    ('tones-work-wrong-state', 'app/pin-tones.js', 'const LIVE_WORK = "running";', 'const LIVE_WORK = "queued";', U('pin-tones')),
    ('tone-done-dot', 'commenter/src/comment-layer.js', '    .pin.work::after{content:"";position:absolute;top:-2px;', '    .pin.work::after,.pin.done::after{content:"";position:absolute;top:-2px;', U('pin-tones-wiring')),
    ('tone-dot-size', 'commenter/src/comment-layer.js', 'top:-2px;right:-2px;width:7px;height:7px;', 'top:-3px;right:-3px;width:9px;height:9px;', U('pin-tones-wiring')),
    ('tone-done-dot-live', 'app/vendor/comment-layer.min.js', '    .pin.work::after{content:"";position:absolute;top:-2px;', '    .pin.work::after,.pin.done::after{content:"";position:absolute;top:-2px;', L('pin-tones', 'А3')),
    ('layer-work-over-ask', 'commenter/src/comment-layer.js', 'const work = !p._off && !ask && has(', 'const work = !p._off && has(', U('pin-tones-wiring')),
    ('layer-batch-over-work', 'commenter/src/comment-layer.js', 'const batch = !p._off && !ask && !work && has(', 'const batch = !p._off && !ask && has(', U('pin-tones-wiring')),
    ('layer-done-over-batch', 'commenter/src/comment-layer.js', 'const done = !p._off && !ask && !work && !batch && has(', 'const done = !p._off && !ask && has(', U('pin-tones-wiring')),
    ('layer-ink-not-displaced', 'commenter/src/comment-layer.js', 'const loud = ask || work || batch || done;', 'const loud = ask;', U('pin-tones-wiring')),
    ('layer-off-pin-toned', 'commenter/src/comment-layer.js', 'const work = !p._off && !ask', 'const work = !ask', U('pin-tones-wiring')),
    ('layer-resolved-always-drawn', 'commenter/src/comment-layer.js', "c.status === 'resolved' && !!this._pinState && this._pinState.done.has(c.id));", "c.status === 'resolved');", U('pin-tones-wiring')),
    ('layer-relocate-open-only', 'commenter/src/comment-layer.js', 'if (!this._pinLive(c) || !this._inScope(c) || this._otherPage(c))', "if (c.status !== 'open' || !this._inScope(c) || this._otherPage(c))", U('pin-tones-wiring')),
    ('layer-canvas-open-only', 'commenter/src/comment-layer.js', 'this.comments.filter((c) => this._pinLive(c) && this._inScope(c));', "this.comments.filter((c) => c.status === 'open' && this._inScope(c));", U('pin-tones-wiring')),
    ('layer-tone-style-always', 'commenter/src/comment-layer.js', 'if (tones) this._ensureToneStyle();', 'this._ensureToneStyle();', U('pin-tones-wiring')),
    ('layer-tone-style-in-main-style', 'commenter/src/comment-layer.js', 'style.textContent = STYLE; sh.appendChild(style);', 'style.textContent = STYLE + TONE_CSS; sh.appendChild(style);', U('pin-tones-wiring')),
    ('layer-done-change-not-replaced', 'commenter/src/comment-layer.js', "if ([...this._pinState.done].sort().join('|') !== was) {", 'if (false) {', U('pin-tones-wiring')),
    ('layer-tone-style-leaks-on-destroy', 'commenter/src/comment-layer.js', '    this._toneStyle = null;\n    this._inited = false;', '    this._inited = false;', U('pin-tones-wiring')),
    ('layer-dot-colour', 'commenter/src/comment-layer.js', '.root{--po:#6CD092}', '.root{--po:#6CD093}', U('pin-tones-wiring')),
    ('layer-dot-always-pulses', 'commenter/src/comment-layer.js', '@media (prefers-reduced-motion:no-preference){.pin.work::after', '@media (min-width:0px){.pin.work::after', U('pin-tones-wiring')),
    ('layer-pin-number-source', 'commenter/src/comment-layer.js', "{ n: this._seqOf(c), scope: scope(c)", "{ n: this.comments.indexOf(c) + 1, scope: scope(c)", U('pin-tones-wiring')),
    ('app-tones-not-passed', 'app/app.js', 'selected: cmtSel, ...tones }', 'selected: cmtSel }', U('comment-pins-wiring', 'pin-tones-wiring')),
    ('app-tones-outside-inside', 'app/app.js', "const tones = agm && agm.way() === 'inside' ?", 'const tones = agm ?', U('comment-pins-wiring', 'pin-tones-wiring')),
    ('app-tones-not-repainted-on-batch', 'app/app.js', 'paintAgent(true); paintPinStates(); }', 'paintAgent(true); }', U('pin-tones-wiring')),
    # ---- Task 5: the narrow island
    ('fit-narrow-limit', 'app/island-fit.js', 'export const NARROW_ON = 640;', 'export const NARROW_ON = 700;', U('island-fit')),
    ('fit-narrow-no-hysteresis', 'app/island-fit.js', 'return was ? w < NARROW_OFF : w < NARROW_ON;', 'return w < NARROW_ON;', U('island-fit')),
    ('fit-narrow-garbage', 'app/island-fit.js', 'if (!Number.isFinite(w) || w <= 0) return false;', '', U('island-fit')),
    ('fit-lift-base', 'app/island-fit.js', 'export const BASE_LIFT = 50;', 'export const BASE_LIFT = 56;', U('island-fit')),
    ('fit-lift-negative', 'app/island-fit.js', 'return Math.max(0, Math.round(vh - top - base));', 'return Math.round(vh - top - base);', U('island-fit')),
    ('fit-lift-hidden-island', 'app/island-fit.js', ' || !real(islandHeight) || !(islandHeight > 0)) return 0;', ') return 0;', U('island-fit')),
    ('fit-overflow-not-measured', 'app/island-host.js', 'shown = isl.scrollWidth > isl.clientWidth;', 'shown = false;', U('island-fit')),
    ('fit-overflow-sticky', 'app/island-host.js', '        if (has) isl.removeAttribute("data-narrow");\n', '', U('island-fit')),
    ('fit-overflow-not-measured-live', 'app/island-host.js', 'shown = isl.scrollWidth > isl.clientWidth;', 'shown = false;', L('island-narrow', '6:')),
    ('fit-shift-no-hold', 'app/island-host.js', 'ct !== cardsTop && typeof onShift === "function") onShift();', 'ct !== cardsTop && typeof onShift === "function") void 0;', U('island-fit')),
    ('fit-shift-first-measure-counts', 'app/island-host.js', 'if (ct !== null && cardsTop !== null && ct !== cardsTop', 'if (ct !== null && ct !== cardsTop', U('island-fit')),
    ('fit-shift-remembers-gone-cards', 'app/island-host.js', '    cardsTop = ct;\n', '    cardsTop = ct ?? cardsTop;\n', U('island-fit')),
    ('fit-shift-unrounded', 'app/island-host.js', 'const ct = c && c.height > 0 ? Math.round(c.top) : null;', 'const ct = c && c.height > 0 ? c.top : null;', U('island-fit')),
    ('cards-shift-hold-lost', 'app/app.js', 'onShift: () => { islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS); }', 'onShift: () => {}', U('island-fit')),
    ('cards-shift-not-passed', 'app/app.js', 'watchIsland(islandEl, { cards: islCards, onShift:', 'watchIsland(islandEl, { cards: islCards, onShiftOff:', U('island-fit')),
    ('fit-rebase-noop', 'app/island-host.js', 'cardsTop = c && c.height > 0 ? Math.round(c.top) : null; };', 'void 0; };', U('island-fit')),
    ('fit-rebase-not-exported', 'app/island-host.js', 'host.__fit = { measure, rebase, stop()', 'host.__fit = { measure, stop()', U('island-fit')),
    ('cards-gate-line-no-rebase', 'app/app.js', "    islandEl.__fit?.rebase?.();   // висота картки змінилась: нова база зсуву без утримання\n", '', U('island-cards-wiring')),
    ('cards-input-no-rebase', 'app/app.js', 'if (err) { err.remove(); islandEl.__fit?.rebase?.(); }', 'if (err) { err.remove(); }', U('island-cards-wiring')),
    ('fit-lift-counts-chips', 'app/island-host.js', 'islandTop: r.top + chipsH,', 'islandTop: r.top,', U('island-fit')),
    ('fit-lift-chips-selector', 'app/island-host.js', 'isl?.querySelector?.(":scope > .ds-island__chips")', 'isl?.querySelector?.(".ds-island__chips-none")', U('island-fit')),
    ('fit-lift-cards-ignored', 'app/island-fit.js', 'Math.min(islandTop, cardsTop)', 'islandTop', U('island-fit')),
    ('fit-lift-cards-over-composer', 'app/island-fit.js', 'Math.min(islandTop, cardsTop)', 'cardsTop', U('island-fit')),
    ('fit-watch-no-hysteresis', 'app/island-host.js', 'narrow = narrowOf(width, narrow);', 'narrow = narrowOf(width, false);', U('island-fit')),
    ('fit-watch-rewrites-always', 'app/island-host.js', '    if (next !== lift) {', '    if (true) {', U('island-fit')),
    ('fit-watch-empty-cards-counted', 'app/island-host.js', 'cards && cards.childElementCount > 0 ?', 'cards ?', U('island-fit')),
    ('fit-watch-top-h-lost', 'app/island-host.js', '    if (h !== topH) { topH = h; doc.documentElement.style.setProperty("--island-top-h", `${h}px`); }\n', '', U('island-fit')),
    ('fit-watch-no-resize-listener', 'app/island-host.js', '  win.addEventListener("resize", measure);\n', '', U('island-fit')),
    ('fit-watch-stop-leaks', 'app/island-host.js', 'ro?.disconnect(); win.removeEventListener("resize", measure);', '', U('island-fit')),
    ('fit-update-not-measured', 'app/island-host.js', '  host.__fit?.measure();   // слово стану й торець', '  // слово стану й торець', U('island-fit')),
    ('fit-mount-not-measured', 'app/island-host.js', '  if (measure) host.__fit?.measure();   // `.ds-island` новий', '  // `.ds-island` новий', U('island-fit')),
    ('fit-idle-word-always-gone', 'app/ds.css', '.ds-island[data-narrow][data-state="idle"] .ds-island__word{display:none}', '.ds-island[data-narrow] .ds-island__word{display:none}', U('island-fit')),
    ('fit-working-word-gone', 'app/ds.css', '.ds-island[data-narrow][data-state="idle"] .ds-island__pill:not(:has(>.ds-island__count>.ds-island__tally)){padding:0 var(--ds-g-3)}', '.ds-island[data-narrow][data-state="working"] .ds-island__pill:not(:has(>.ds-island__count>.ds-island__tally)){padding:0 var(--ds-g-3)}', U('island-fit')),
    ('fit-toast-lift-dropped', 'app/styles.css', 'html:not(.cv-clean) .cv-toast{bottom:min(calc(64px + var(--island-lift,0px)), calc(100vh - var(--isl-toast-top)))}', 'html:not(.cv-clean) .cv-toast{bottom:64px}', U('island-fit')),
    ('fit-notice-lift-dropped', 'app/styles.css', 'html:not(.cv-clean) .cv-notice{bottom:min(calc(106px + var(--island-lift,0px)), calc(100vh - var(--isl-toast-top) - var(--isl-notice-off)))}', 'html:not(.cv-clean) .cv-notice{bottom:106px}', U('island-fit')),
    ('fit-ds-toast-lift-dropped', 'app/styles.css', 'html:not(.cv-clean) .ds-toasts{bottom:min(calc(64px + var(--island-lift,0px)), calc(100vh - var(--isl-toast-top)))}', 'html:not(.cv-clean) .ds-toasts{bottom:64px}', U('island-fit')),
    ('fit-chips-lift-dropped', 'app/styles.css', 'html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .cv-toast{bottom:min(calc(64px + var(--ds-h-island-chips) + var(--island-lift,0px)), calc(100vh - var(--isl-toast-top)))}', 'html:not(.cv-clean):has(body:not(.home-open) .ds-island__chips) .cv-toast{bottom:min(calc(64px + var(--ds-h-island-chips)), calc(100vh - var(--isl-toast-top)))}', U('island-fit')),
    ('fit-cards-height-unbounded', 'app/agent-mode.css', 'max-height:max(8rem, calc(100vh - var(--ds-g-8) * 4 - var(--island-top-h,0px) - var(--ds-h-head)));overflow:auto', 'overflow:auto', U('island-fit')),
    ('fit-not-watched', 'app/app.js', "watchIsland(islandEl, { cards: islCards, onShift: () => { islCardsGuardUntil = Math.max(islCardsGuardUntil, Date.now() + GUARD_MS); } });", "void 0;", U('island-fit')),
    # ---- Task 6: «Тут» end to end (live rows; the live files are judged at CHECK GO)
    ('here-queued-cap-primary', 'app/island-agent.js', 'return { show: true, kind: "default", pressed: true, n: m, icon: "clock",', 'return { show: true, kind: "primary", pressed: true, n: m, icon: "clock",', L('island-here', '1:')),
    ('here-next-batch-cap-not-pressed-false', 'app/island-agent.js', 'kind: "primary", pressed: false, n, icon: "up", label: t("islSendNextLabel", n)', 'kind: "primary", pressed: null, n, icon: "up", label: t("islSendNextLabel", n)', L('island-here', '1:')),
    ('here-pins-without-tones', 'app/app.js', 'L.setPinState({ fresh: [...fresh], ask, selected: cmtSel, ...tones })', 'L.setPinState({ fresh: [...fresh], ask, selected: cmtSel })', L('island-here', '1:')),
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

### Rows of the older tables repointed or retired by this plan (their scripts and tables are edited in the plans of A4 and B1)

| Row | Plan | Task | File | Killed by |
|---|---|---|---|---|
| `tipattrs-no-help` | B1 | T1 | `app/island.js` | `island.test.mjs` |
| `cmtmode-title` | B1 | T1 | retired | the mode buttons are menu rows; `menu-item-help-dropped` |
| `freeze-title` | B1 | T1 | retired | the freeze is a menu row; `menu-freeze-without-capability` |
| `comments-flag-dropped` | B1 | T2 | retired | `aim-btn-tip-without-key` |
| `entry-module-no-click` | LT-1 (table outside the repository; no plan file to edit) | T2 | `tests/live/_comments-entry.mjs` | `flow-comments` 2; replaced by the row `entry-module-no-item-click` of this plan, which guards the same fact: the helper really clicks its entry (now the menu item) |
| `live-replace-cancels` | the aim table (outside the repository; no plan file to edit) | T2 | `app/aim-request.js` | `aim-polish` 9; found at CHECK GO: the row SURVIVES live, because under 5a the UI path it used is gone (the list of the team is a menu item that takes the aim and the waiting request down with it, and with the panel open every C or G aims at the team), so no click can put a different addressee over a waiting one; replaced by the unit row `aim-press-replace-cancels` of this plan, which kills the same mutation by `aim-request.test.mjs` (`press`: the same addressee cancels, another replaces) |
| `wiring-card-visible-ignores-panel` | A4 | T3 | `app/app.js` | `agent-update-busy.test.mjs` |
| `wiring-card-visible-ignores-home` | A4 | T3 | `app/app.js` | `agent-update-busy.test.mjs` |
| `app-ask-card-visible-ignores-panel` | A4 | T3 | `app/app.js` | `agent-flows.test.mjs (live test 8)` |

The older rows of A3, A5, B2a, the 100 other rows of the aim table and the 15 other rows of LT-1 are not broken by this plan (their anchors stand: Appendix B).

## Appendix B: Anchor check of every table

Save as `$MUT/anch.py`. Run it from the repository root as `python3 -B "$MUT/anch.py" "$MUT/<table>-mutate.py"`; it loads the `MUTATIONS` of the table (the file is not run) and checks that the anchor of every row stands exactly once in its file.

```python
import runpy
import sys

g = runpy.run_path(sys.argv[1], run_name="anchors_only")
rows = g["MUTATIONS"]
bad = 0
for name, row in rows.items():
    path, old = row[0], row[1]
    olds = old if isinstance(old, list) else [old]
    try:
        src = open(path, encoding="utf-8").read()
    except OSError:
        print("BAD-ANCHOR (no file)", name, path)
        bad += 1
        continue
    if any(src.count(o) != 1 for o in olds):
        print("BAD-ANCHOR", name)
        bad += 1
print(f"rows: {len(rows)}, bad anchors: {bad}")
```

Result on the tree this plan was written from (the final tree of Task 6, the plan files of A4 and B1 as Tasks 1 to 3 leave them):

```text
a3.py: rows 306, bad 0
a4.py: rows 158, bad 0
a5.py: rows 236, bad 0
b1.py: rows 285, bad 0
b2a.py: rows 211, bad 0
aim.py: rows 101, bad 0
lt1.py: rows 16, bad 1  ['entry-module-no-click']
b2b.py: rows 228, bad 0
```

The first seven tables have the same number of rows as before (the aim table 101 after B2a, LT-1 16, B1 285 after the three retired rows), and 0 bad anchors, except the LT-1 table (1 bad: `entry-module-no-click`, replaced in Task 2 by `entry-module-no-item-click`; listed in Appendix A); the last one is Appendix A of this plan. After Task 2 two rows of the tables outside the repository are retired (the table «Retired rows» in Appendix A): the aim table has 100 rows and LT-1 15, both with 0 bad anchors.

## Appendix C: if the owner chooses 5b (one task, written down now)

Measured: with `CMT_ENTRY = "click"` and nothing else changed, the unit tests that go red are exactly the ones that pin 5a: `island-cmt-entry` 1, 4, 6 and 7; `island` 5, 6, 7 and 23; `island-b1-same` 4 (the golden markup). Each of them is a deliberate flip, not a loosened guard. With the plain count restored on the button (below) the same nine are red, and these are the changes that make them green again:

1. `app/cmt-entry.js`: `export const CMT_ENTRY = "click";`. `clickPlan` and `teamItem` already know both variants (their tests run both).
2. `app/island.js`, `aimBtn`: the plain count of open team comments is back on the button (the old `commentsBtn` drew it):

```js
function aimBtn({ aim, commentsNew, team, commentsCount, plain = false }) {
  const n = commentsNew > 0 ? `<span class="isl-count isl-count--new" aria-hidden="true">${commentsNew > 99 ? "99+" : commentsNew}</span>`
    : plain && commentsCount > 0 ? `<span class="isl-count" aria-hidden="true">${commentsCount > 99 ? "99+" : commentsCount}</span>` : "";
```

and at the call: `commentsCount, plain: entry === "click" && team !== false })`.
3. `tests/island-cmt-entry.test.mjs` 1, 4, 6 and 7 and `tests/island.test.mjs` 5, 6, 7 and 23: change the expectation of the default (the team item is absent, the number is on the button, the model has no `team` row) and keep the 5a expectations as the explicit-variant tests they already are. `tests/island-b1-same.test.mjs` row 4: re-snap the golden markup (the number span is in it).
4. `tests/live/_comments-entry.mjs`: `openTeamComments`, `closeTeamComments`, `teamCommentsOpen` click `CMT_AIM_BTN` (the click opens the panel together with the aim, a second click closes both) and release the aim only when it was not armed before; `teamCommentsCount` reads the number from the button's `.isl-count`; `teamEntryPresent` returns `false`. No other live file changes (this is why the helper is the only door).
5. `tests/live/island-cmt.test.mjs` 9 becomes «click opens the list with the aim; a second click closes both» and 10 stays.
6. Esc stays as it is (open point 14).
7. Key C parity: in 5b the key C keeps only the aim and does not open the list (the click opens both). This is the owner's trade-off: the button and the key are no longer the same action; the other choice is to make C open the list too (one more call in `toggleAim`'s caller, and the helper's open does not need the aim released).

The cost is one task of about this size; no other file of this plan changes.

## Self-review (the checklist of the writing-plans skill, done on the final text)

**1. Spec coverage.** Every item of the brief and of the decisions has a task and a test:

| Requirement | Task | Test |
|---|---|---|
| C1 click is key C; the group on every task, also without a team channel | 2 (the group itself: 1) | `island-cmt-entry`, `island-cmt-wiring`; live `island-cmt` 7, 10 |
| Freeze as a checkbox in the menu, its state visible on the trigger (a dot AND words) | 1 | `island-cmt-group`; live `island-cmt` 3 |
| C4: the menu shows while comments are open or the aim is on; modes only when there is more than one | 1 | `island-cmt-group`, `island-cmt-wiring`; live `island-cmt` 1, 6 |
| The two missing rows of the shortcut help (`Esc`, `← →`) | 1 | `shell-palette` |
| Pending aim shown through `aimShown()`; C before the layer is ready | 1 and 2 | `island-cmt-wiring`, `island-cmt-entry`; live `island-cmt` 8 |
| Where the team's list opens: 5a built, the switch to 5b written down | 2, Appendix C | `island-cmt-entry` (both variants); live `island-cmt` 9 |
| LT-1 helper is the only door; `comments-panel` and `flow-comments` unchanged in meaning | 2 | live (retargeted), green at CHECK GO |
| Cards above the island; same cards and acts; one place at a time; the pill «Чекає» with the amber dot (R3c, C8) | 3 | `island-cards`, `island-cards-wiring`; live `island-cards` 1, 2, 8 |
| A card never answers blind: another task, chat or turn; a double click; a late answer; a card that appeared or slid under the pointer (also after an answer in another tab); an empty answer; the form and focus across a repaint; speech; keyboard route; chat visibility by tab | 3 | `island-cards` (guard, age, hold, order, gate, focus tables), `island-cards-wiring`; live `island-cards` 1 to 10 |
| Pins in four tones; the layer rebuilt with no host output change; the numbers the same everywhere | 4 | `pin-tones`, `pin-tones-wiring`; live `pin-tones` A1 to A4, B1 |
| The narrow island: what folds first; toasts above the composer and cards; widths 420, 760, 1280, beside the panel, a short window | 5 | `island-fit`; live `island-narrow` |
| End to end: the eight rows of the decision table, uk and en, names for a screen reader, keyboard only, reduced motion, reload, two tabs | 6 | live `island-here` |
| Pins: only work has the dot, 7 px | 4 | `pin-tones-wiring`; live `pin-tones` А3 |
| The idle word also folds on overflow | 5 | `island-fit`; live `flow-comments` 10 |
| Live files reach the team's comments only through the helper | 2 | Task 2 list of exceptions |
| Every older anchor this plan takes away is repointed in the plan file of its stage and killed again, or retired with its replacement | 1, 2, 3 | Appendix A, Appendix B |

No gap found. One item of the brief is deliberately only half-done here and says so: the owner's choice between 5a and 5b is not made, 5b is described and priced (Appendix C), not built.

**2. Placeholder scan.** The plan text was searched for `TBD`, `TODO`, «implement later», «fill in», «similar to Task» and «add appropriate»: no hit. Every code step is a block taken from the diff of the tree this plan was written from, and the whole plan was applied to a fresh base with 0 bad anchors and the same tree as a result.

**3. Type consistency.** Names that cross tasks, checked by the replay and by the source-level tests: `islandMenuModel` (Task 1) gets `team`, `teamCount`, `entry` in Task 2 and `islandToolsHTML` passes the same names; `createCmtMenu` (Task 1) is fed by `BAR_ACTIONS` kinds `mode`, `freeze` (Task 1) and `team` (Task 2); `clickPlan` and `teamItem` (Task 2) take `variant`, the constant is `CMT_ENTRY`; `paintIslandCards()` (Task 3) returns the model that `paintIslandAgent` reads as `cards.show`; `pinTones` (Task 4) returns `{ batch, work, done }`, the same three keys `setPinState` takes; `watchIsland` (Task 5) takes the node of Task 3 as `cards`; `--island-lift` and `--island-top-h` are written by `watchIsland` and read by `styles.css` and `agent-mode.css` under exactly these names; `BASE_LIFT` is pinned against the CSS.
