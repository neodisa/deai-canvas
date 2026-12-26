# Agent mode, plan C2: «Що змінилось» (a picture before and after each turn)

> **For agentic workers:** implement task by task with superpowers:subagent-driven-development or superpowers:executing-plans. Steps use `- [ ]` checkboxes.
> Apply the code blocks exactly: every `Find` must match once. A block that does not apply means the tree moved: stop and report, do not improvise.
> **Tasks 4 and 5 are built and differ from their code blocks.** Do not apply them again; the code is the truth. Read «Built otherwise» before each.

> **Since (`71184e5b`):** Tasks 4 and 5 were built (`a20cd4fb`, `384f9ae0`) and changed by the commits listed in their «Built otherwise» sections. The lines below
> are the record of the plan text, not of the built code; the mutation rows of Appendix A are written against the plan text too.
>
> **Status of the checks.** Tasks 1, 1b, 2 and 3 are **built** (`feat/agent-mode-c` at `6f573aab`). Task 3b is **built**: `9d32a03c`, then `054963b4` and `e2ed5cac`
> (fixes of its review); its text here, replayed from `6f573aab`, gives the tree of `e2ed5cac` file by file. Tasks 4 and 5 are written against `e2ed5cac`.
> **Done on this text:** Tasks 3b, 4 and 5 replayed task by task from `6f573aab` (the red and green lines are recorded output); every block applies and every
> anchor matches once. On that tree: the whole node suite, 340 files, 5777 tests, green; every unit mutation row killed. Tasks 4 and 5 built by the same scripts on
> `e2ed5cac`: the shell, card, layer and agent tests green (979), the live file 35 of 35, every live mutation row killed. Python: the whole suite was run before the
> last changes of the shell (server code as here), green except the six `CommentsPublish` failures the base has too.
> After the re-check of Task 5: the task replayed again (green as recorded, its unit rows killed), the whole node suite green; the layout tried with the real
> styles (the old ones stick out 16 px at 300 px in Ukrainian, the new ones do not); case 25 green and its live row killed. Cases 21 to 25 were red before the
> fixes; 21 to 24 are green only on a local copy of Task 4 with the six points of its re-check, which this text does not carry yet.
> **Not done:** anything with the real `claude`; any browser but Chromium; a look at the card by eye; the hand checks.

**Goal:** after a turn that changed the open page, the conversation shows «Що змінилось»: the same region of the page before and after, and a button that
points at it on the mockup. Before that, the pictures the agent already gets for pins stop being wrong.

**Architecture:** the server records, at the start and at the end of each turn, the content stamp of every iteration. The window that sent the turn takes
both pictures from **hidden frames on the other name of the same server**: the shell runs on `localhost`, the frame loads from `127.0.0.1`. For the browser these
are two sites, so the hidden page has its own storage, channels and workers, and its own process. One picture is three frames, each new, under one
`navigator.locks` lock: our empty «room» page wipes the storage of that other name and fills it with the snapshot of the pair; the frame with the page
(`/commented?…&bare=1&shot=1`, without the comment layer, the inspector or the tuner) takes the picture; the room wipes again. Because the shell cannot see into a
frame of another site, the rules of the picture run **inside the frame**, in a driver the server adds; only plain data and the picture come out. A picture belongs
to a stamp: it counts only when the stamp of the iteration is the expected one before the load and after the answer. The server keeps the two files in
`.dc-local-shots/` and, when the stamps agree, adds one row of type `picture` to the journal of the conversation; the chat draws the card under the summary.

**Tech Stack:** Python standard library, browser ES modules, `node --test`, `unittest`, esbuild 0.25.12 for the two vendor bundles, html2canvas 1.4.1.

**Sources:** decisions E-1 to E-15 of the C2 brief as amended after the cold review (E-2, E-4, E-5, E-5a, E-6, E-8); the capture spike of 22.12.2026; prototype v5 (`pm-result`).

## How the canvas gets a clean page, and what this plan reuses

The Overview shots (`bin/shoot.mjs`) open `/commented?it=…&page=…&bare=1` in a headless browser: `bare=1` injects no comment layer and therefore no inspector
and no pins; tuner values live in the shell and are applied from outside to the visible frame only; a `/t/<task>/` prefix is allowed with `bare=1`. A hidden
frame uses the same address, so nothing has to be switched off. It differs from the shots in three ways: it runs in the designer's browser (same DPR and theme),
it does not ask for reduced motion, and it adds the capture code of the layer **without** `init`.

**Why the other name.** A first version loaded the frame from the origin of the shell and replaced `localStorage`, `sessionStorage`, the cookie accessor and
`BroadcastChannel` in the first document. A review showed that this covers only that document: a page that navigates itself, a nested `iframe`, a worker and
IndexedDB still reach the designer's real data and the visible frame. A spike then showed that loading from `127.0.0.1:PORT` under a shell on `localhost:PORT`
closes all of them at once, that the page stays alive when the frame is hidden with `filter:opacity(0)`, and that the pictures are byte for byte the same. The
server binds `127.0.0.1`, so a frame on that name is always ours (the other way round, `localhost` could be a stranger on `[::1]`). A shell opened under any other
name makes no card; the one link of the product that said `127.0.0.1` (`bin/state.py`) now says `localhost`.

**What `shot=1` adds** (only with `bare=1`): `app/shot-guard.js` first in the document, then the module `app/shot-driver.js`; and the header
`Content-Security-Policy: frame-ancestors http://localhost:PORT`, which the room page carries too, so no other page can frame them (the shot page adds
`frame-src 'none'; object-src 'none'`, so it loads no embedded pages). The guard keeps only what another
site does not give: a copy of `document.cookie` (cookies do not work in a cross-site frame), a seeded `Math.random`, `Date` starting at the time of send, the notes
for the picture (resources that failed, the kind of each canvas, the time of the last DOM change), muted sound, no new history entry (`pushState` acts as
`replaceState`, a push navigation is replaced), and a flag for a call to `localhost` that failed. Seed, clock and cookies of the pair arrive in the frame's `name`,
which the guard reads and clears before any script of the page. A guard that fails costs a card and nothing else.

## The decisions this plan builds

| Id | Decision, as built |
|---|---|
| E-1 | Task 1 repairs the capture on its own. The library is looked for as: `opts.shotLib`, the file beside the layer's script, the CDN of today last (a published page without the file, an injected bundle). Finite CSS animations and transitions go to their own end in the clone; everything the clone cannot finish keeps its value of this moment; the background is the one that really paints |
| E-2 | The anchor is the element of the topmost pin, found in both pictures by rule 2 and brought to the middle of all its scrollers (`scrollIntoView`) in both loads. Only when an element is **not found** does the search climb, at most 6 levels and to an ancestor no taller than the screen. Found but not shown (no size, transparent, hidden, off the page) or clipped by an ancestor with `overflow`: no card. A turn without pins: the first block with its own text on the screen, never inside a `fixed` or `sticky` block lower than the screen. Region: the pinned elements with a 24 px margin, at least 320×180, at most one screen high; «after» has the same size at the same offset from the anchor |
| E-3 | Elements are found only by «context rule 2» (`app/turn-picture.js`) with marks taken at send |
| E-4 | Both pictures come from fresh hidden frames on `127.0.0.1` under a shell on `localhost` (`filter:opacity(0)`, lowest layer, no pointer events, `aria-hidden`, `tabindex=-1`, `inert`, `sandbox="allow-scripts allow-same-origin"`, `autoplay 'none'`), one at a time across all canvas windows. For each picture: room (wipe and fill), page, room (wipe), under one `navigator.locks` lock; the wait for the lock has its own limit (30 s), `LIFE_MS` = 20 s counts inside it; the stamp requests each 20 s at most, the journal, the stored «before» and the post 10 s. The reload of the visible frame is not held. A page that still takes the typing is caught by the shell: its frame is removed, the focus goes back, no card (Task 4, the net) |
| E-5 | A picture belongs to (address, size, region, iteration stamp): the stamp is checked before the load and again **right after the first look** (a stamp only grows, so this covers the load), and what the agent writes during the second look does not count against it. **Two looks must agree**: at the first settled moment and again 8 s after load, whether the DOM changed or not; different: one more a second later; still different: no card. Endless animations are paused at the same `currentTime` in both. A «before» goes ahead of an «after» that has not started |
| E-5a | Left out. «Before» is taken once, at send. A turn in a queue whose page changed before it started gets no card (backlog, open point 2) |
| E-6 | Address, width, height, DPR and theme are equal by construction and still compared. «Equal» is at most 8 pixels differing by more than 6 in a channel: two renders of one page by one engine give the same bytes, so the tolerance only has to stay under the smallest real change (white to `#f4f4f5` is 11 to 12); 8 pixels is less than a 1 px line under a button |
| E-7 | No card when the region holds video, a frame or embed, WebGL, a CSS filter or backdrop filter, gradient text, or an image from another site that cannot be read with CORS |
| E-8 | Only the page that is open at send. The hidden frame could open the others: the next step, not built |
| E-10 | A `picture` row of the journal under the summary of its turn; `picture` is in `EVENT_TYPES`, else the browser drops the live frame |
| E-11, E-12 | The window that sent makes both: unfinished pairs, with marks, seed, clock and the snapshot of storage and cookies, live in its **memory** (a snapshot may hold a login). A reload of the shell drops them. During one picture the snapshot also lies, for seconds, in the storage of the other name in the same browser profile; it never goes through the server, an address, a log or the journal. Larger than 2 MB of storage and cookies together: no card. It reads the stamps from the journal of the turn's conversation (`GET /api/agent/turn`); a send merged into another conversation moves the pair there, also from the Overview or «Задачі»; a switch of the space drops it |
| E-13 | `.dc-local-shots/chg-<turn>-b.jpg` and `-a<n>.jpg`; 20 turns and 50 MB per task; removed with the conversation. Every picture address carries its task (`/t/<task>/…`) |
| E-14 | «Що змінилось»; «…: усі правки пачки» only when more than one pin's own element is found, shown and inside the region, and that is every pin of the turn. Segment «Було / Стало», «Стало» first. «Показати на макеті» goes to the page and the flow state that the picture shows |
| E-15 | A turn that only deletes files does not move the stamp: no card. Known limit |

## Shared rules

- Work on the stage C branch. One commit per task with the command of its last step. Do not push.
- Strictness FULL: the red test first, a mutation row for every guard, live tests for what only a browser shows.
- **A dedicated reviewer** (not the writer) for Task 2 (writes and deletes files, widens a body limit, injects a script) and Task 4 (runs the page of the mockup a second time in the designer's window).
- Tests run isolated, one file at a time: `env -u DEAI_HOME HOME="$(mktemp -d)" PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest tests.<module>` and
  `node --test tests/<name>.test.mjs`. Never the real `claude`, the canvas ports or the real home folders.
- The vendor bundles are built, never edited: `(cd commenter && node scripts/build.mjs)`. It needs `commenter/node_modules` with esbuild 0.25.12; if the tree
  has none, link the folder of a sibling tree of this repository. No install.
- Every string in uk and en, no caption the prototype lacks, DS parts and tokens only. Code comments in Ukrainian.

## Everything that can happen between send and the card

| What happens | Result |
|---|---|
| The designer scrolls, opens a menu, tunes, inspects, types a comment | Nothing: the pictures come from the hidden frame. The visible frame is never read after send |
| Switches page, iteration, task or conversation, opens the Overview or «Задачі» | The pair goes on: the entry carries its task, address and conversation |
| Switches the space | The pair is dropped |
| Hides the tab | No capture until it is visible; the pair waits |
| Resizes the window or changes the preview width or theme | The hidden frame keeps the size of send. A theme that the page takes from storage or the system and that now differs: no card |
| Sends again | A new pair. A send merged into a queued turn takes no new «before»: one picture per turn; the pair follows the turn to its conversation, and the total of pins comes from the server |
| The reply to a send is slow | «Before» starts after it; with none in 10 s it starts anyway |
| Two turns in the queue | If the first one writes before the second starts, the second has no card. A queued turn that is cancelled drops its pair and snapshot: at once in this window, at the next question for its stamps from another |
| The agent writes before «before» is ready | The stamp of the last look that differs is the one kept: a write before it, no card; after it, the card is made |
| Edits the file during the turn | The pair includes the edit: the card says what changed on the page |
| The file changes again after the turn, before «after» | The stamp is past the end stamp: the pair is dropped |
| The page adds data late, draws on a canvas after a request, runs a clock or a script animation | Two looks differ: the third decides, else no card |
| Too large, disk full, a bad answer, a load that fails | «Before»: the pair is dropped. «After»: three failures (too large: at once) and it is dropped. No loop |
| The server does not answer a question (stamp, journal, stored «before») | No strike: asked again at a later tick, until six hours |
| The server refuses the question for the stamp (4xx) | The pair is dropped at once |
| A turn that already has its picture row | `before` and `after` are refused: one card per turn |
| A message from another window moves the queued turn | The stamps are read, and the card written, in the conversation the turn has now |
| A turn over in the store with no `end` in the journal (a server restarted) | Asked every two seconds until six hours; no card |
| Reloads the canvas window or closes the tab | The pair is lost; the «before» file goes with pruning |
| Six hours pass without an end | The pair is dropped |
| The canvas is open under `127.0.0.1` or another name | No pair, no card |
| Two canvas windows take pictures at once | One after another under the lock; not free within 30 s: that try fails. The first stored «before» stays, the other window drops its pair |
| The window is closed while the storage of the other name is filled | The shell had noted on its own origin that the room is filled; the next shell that starts finds the note and wipes under the lock. Without the note nothing is loaded at the start |
| The page in the frame navigates to another document | No driver there: no card |
| A call of the page to `localhost` (its own server) fails in the frame | No card: both pictures would show an error the designer does not see |

## What the hidden frame costs

- **Per picture, three frames:** the room twice (a static page of ours) and the page once, kept at least 8 s and 20 s at most, one at a time. The page has its own
  process, so its work does not stall the canvas (spike: a page busy for 800 ms stalled the shell for 7 ms). The first load of the other name is about 150 ms,
  later ones about 40; a capture with its message is 72 to 90 ms.
- **While a picture is taken the frame runs a `requestAnimationFrame` loop and a 50 ms timer.** Without them a browser throttles an invisible cross-site frame: in
  the spike 14 of 48 captures took over a second, with them 0 of 144.
- **The page's code runs again, and so do its calls to servers.** Its storage is the other name's own, empty but for the snapshot, and wiped afterwards.
- **Sound** is muted; `alert`, popups and top navigation are blocked by the sandbox.
- **The clock of the hidden page is the time of send.** The «after» load happens minutes later with that time: a request signed with the time can be refused.
- **A page that depends on what the designer did** (a tab chosen by click and not in the address, a signed-in state kept in memory) shows its load state.

## Limits

- **A page of the mockup that styles `[inert]` or `:inert`** looks different in the hidden frame, the same in both loads.
- **The hidden page is not proven to take no typing.** The guard stops the usual calls (`focus()`, `showModal()`, `window.focus()`); a script that takes `inert` off,
  a `srcdoc` or `about:blank` frame, `parent.focus()` can still move the focus. The watch of the shell (Task 4) gives it back, by three rules: focus in a hidden frame;
  focus fallen from a visible frame to the shell's `body`; focus moved from an element of the shell into a visible frame; the last two without a gesture that can do it.
- **What the watch does not catch or undoes wrongly:** a page that aims `parent.frames[i].focus()` at a module panel (a frame it cannot read); a click whose focus never
  reaches the frame (there is no new place to return to); a focus that the shell itself puts into the visible frame by script more than 250 ms after the gesture is
  taken for a theft and undone (no such place in the app today).
- **Not measured for the holder:** that it survives a reload of the window, a restart of the server or ten minutes in a hidden tab; the focus in a field of the shell while a process starts.
- **A write before the first look gets no card.** Backlog: take the stamp at «ready» of the hidden page when nothing was loaded after it (helps heavy pages).
- **The pictures of the cards are not lazy:** 30 cards asked for 60 pictures once, a repaint of the chat took 6 ms. `loading="lazy"` is in the backlog.
- **Embedded pages of the mockup do not load in the hidden frame** (`frame-src`, `object-src`): their box stays, and a region with an embed has no card anyway (E-7).
- **The other name changes the origin of the page.** A call of the prototype to an address written out with `localhost` fails there: no card. A picture or a font of
  its own written out with `localhost` counts as foreign. A backend that allows only the origin `localhost` behaves the same way.
- **Seed, clock, cookie copy, mute and the history rules act in the first document only.** A nested `iframe` of the mockup that still lives there (`srcdoc`,
  `about:blank`) has the real clock and `Math.random`, and its history entries stay in the shell's Back button.
- **Calls to a server run twice more per turn.** Cookies the page sets for a server from the frame are partitioned cookies and are not wiped.
- **A browser with storage partitioning switched off** (a flag or a policy): no card in such a browser once the canvas was used under `127.0.0.1`. That storage is
  then the same one the room would fill, and the room never wipes what is not its own.
- **Anything else that writes into every frame** (a browser extension, a test harness) leaves a key in the empty storage before the room has made its mark: it is then
  not the room's, and there are never any cards in that profile.
- **A mockup opened directly on `127.0.0.1`**, without the canvas, in a browser with partitioning off, after a first card: its data there can be wiped (the mark
  is already made, and only the canvas opened under that name takes it away).
- **A prototype that deletes every IndexedDB database** also deletes the room's mark: what it left in that storage then has no mark, and there are no more cards
  in this profile until the site data of `127.0.0.1` is cleared.
- **A script of the prototype can listen to the messages of the driver** and send a forged picture. It can only affect its own card.
- **Only Chromium is tested.** `indexedDB.databases()` and the Navigation API are used; where the latter is missing, a push navigation adds its entry.
- **Attributes of `<head>` are lost** in the hidden frame (the script stands before it), the same in both loads.
- **An IndexedDB of the prototype is empty** in both pictures: the designer's data there is not copied.
- **A turn in a queue gets a card only if the page did not change before it started.** A turn never waits for a picture.
- **A turn that writes before the first look is done** has no card; the first look begins only after the reply to the send.
- **A page that takes the focus:** certain, no more cards of it in this window; guessed, this card is lost and the second guess lists it. A letter or two may be lost.
- **A message sent within some ten seconds after a result** may leave one of the two turns without a card: one picture is taken at a time.
- **A page that fetches its data late** and finds the agent's new one between the looks: the stamp has moved, so there is no «before».
- **A post of a picture that gets no answer** still costs one of the three tries.
- **The time of the pair is a whole second**, and runs on: milliseconds, and ids made from them, differ between the two loads.
- **What cannot be made equal** can give a card with a difference the turn did not make: `Math.random` drawn in the order in which requests answer, a timer slower
  than the looks, data from a server that changed between the loads, `crypto.getRandomValues`, an animated GIF, work in an iframe.
- **A clock or a script animation gives no card only when the two looks of one load differ**, or the page never settles.
- **No card** when the same image, style, script or font address loaded in one load and failed in the other; for a pin in a scroller that `scrollIntoView` does not
  bring into view; for a page that only changes what a script keeps in memory or IndexedDB; for the cases of E-7 and E-15.

## Old and new

- **Old journal, new canvas:** turns without stamps; no cards.
- **New journal, old canvas:** the reader keeps only known types, so the `picture` line is skipped; `stamps` on turn lines are extra keys.
- **Old window, new canvas:** the model ignores an unknown event; nothing is captured; `stamps` are ignored.
- **New window, old canvas** (not restarted after an update): the hidden page comes without the guard, so the load is refused and the pair is dropped after three failures.
- **Published previews** made before keep their old bundle; new builds carry the library and its licence next to the layer.

## Size and cost

- The library: 198 689 bytes, `app/vendor/html2canvas.min.js`, MIT licence beside it. The layer bundle grows by about 1.7 KB. `app/sw.js` caches nothing, so there is no file list to update.
- Disk: a region picture is 20 to 280 KB by the spike; the cap is 50 MB per task.
- The layer is loaded once per hidden frame (from the browser cache after the first).
- Main thread, from the spike: a button 62 to 80 ms in all, a screen 92 to 109 ms, a full page 294 to 312 ms with stretches up to 83 ms; «before» with 10 pins took 0.6 to 0.7 s with a longest gap of 5 to 12 ms.
  The rule «nothing blocks typing for more than about 50 ms» is therefore **not guaranteed** for large pages (open point 1). The plan limits it: idle time before each step, at most 4000 elements, a yield every 200 elements of the block scan, and one region, never the full page.
  Not measured: the colour rewrite over the whole clone and the pixel comparison of two large pictures. Live test 1 prints the longest tasks.

## Shared files with stage D

Changed since their common commit by both C2 (Tasks 3b to 5 over `6f573aab`) and `feat/agent-mode-d` (read at `bd277fe9`); tried with a merge in a scratch clone, nothing run on the merged tree:

- `CHANGELOG.md`: **conflict**, both add lines under [Unreleased]; keep both.
- `app/agent_routes.py`: **conflict**, Task 2 (built) adds `get_turn` right above `get`, D changed the signature of `get`; keep both.
- `app/serve.py`, `app/app.js` and the other shared files merge by themselves.

The commenter bundle and `commenter/build-stamp.json` are changed by C2 only; after any merge that touches `commenter/src`, rebuild them, never merge by hand.

## File map

| Task | Created | Changed |
|---|---|---|
| 1, 2, 3 (built) | see their sections | |
| 3b | `app/shot-driver.js`, `app/shot-room.html`, `app/shot-room.js`, `tests/shot-driver.test.mjs`, `tests/shot-room.test.mjs` | `SETUP.md`, `app/serve.py`, `app/shot-guard.js`, `app/templates/agents.md`, `bin/state.py`, `tests/shot-guard.test.mjs`, `tests/test_agent_http.py`, `tests/test_agents_md.py`, `tests/test_setup_md.py`, `tests/test_state.py` |
| 4 | `app/shot-wire.js`, `app/turn-shot-frames.js`, `app/turn-shot.js`, `tests/shot-wire.test.mjs`, `tests/turn-shot-frames.test.mjs`, `tests/turn-shot.test.mjs`, `tests/turn-wiring.test.mjs` | `app/agent-mode.js`, `app/agent_hub.py`, `app/app.js`, `app/turn-picture.js`, `app/vendor/comment-layer.min.js`, `commenter/build-stamp.json`, `commenter/src/comment-layer.js`, `commenter/src/shot-page.js`, `commenter/test/shot-page.test.mjs`, `commenter/test/shot-wiring.test.mjs`, `tests/test_agent_pictures.py`, `tests/turn-picture.test.mjs` |
| 5 | `app/turn-card.js`, `tests/live/agent-turn-picture.test.mjs`, `tests/turn-card.test.mjs` | `app/agent-chat-model.js`, `app/agent-mode.css`, `app/agent-views.js`, `app/app.js`, `app/i18n.js`, `tests/agent-card-guard.test.mjs`, `tests/agent-history-wiring.test.mjs`, `tests/agent-mode-css.test.mjs`, `tests/live-ports.test.mjs` |

## Task 0: Pre-flight

- [ ] The tree is the stage C branch at `e2ed5cac` or a child of it (Task 3b done: start at Task 4); `git status --porcelain` is empty.
- [ ] `ls commenter/node_modules/.bin/esbuild` answers; `node -p "require('./commenter/node_modules/esbuild/package.json').version"` says `0.25.12`.
- [ ] `node --test tests/commenter-stamp.test.mjs` is green (the bundles match the sources before anything changes).

## Task 1: The capture is repaired (BUILT, nothing to do)

Built on `feat/agent-mode-c` and reviewed in three rounds: `6fa95e53` (the first build), `746c61d2`, `08f8a8f5`; four commits after it bring the head to `f7af5b4e`, which Tasks 2 to 5 start from (a background larger than its box counts as covering; the flash of a pin's element is `element.animate()`, cancelled by `freezeEndless`; more tests). The code is
`commenter/src/shot-page.js` (ground colour, library sources, `freezeEndless`, `holdEndless`), `_shotLib` and `_captureShot` in `commenter/src/comment-layer.js`,
`normalizeClone` in `commenter/src/shot-colors.js`, `app/vendor/html2canvas.min.js` with its licence, `LAYER_SHOT_FILES` in `app/serve.py`, `PICTURE_LIMITS` in
`app/agent_batch.py`; its tests are `commenter/test/shot-page.test.mjs`, `commenter/test/shot-wiring.test.mjs` and `tests/test_shot_lib.py`. What differs from the
first design: everything the clone cannot finish by itself (endless, `element.animate()`, paused by the page, scroll timelines) is written at its value of the
moment; a gradient is the background only when it covers its box; the order in `onclone` is freeze, then normalise; the marks leave the page right after the clone.
Its mutation rows were run in its own rounds and are not repeated in Appendix A. Seen in a browser at `f115ac8a`: `a.timeline === document.timeline` holds for CSS animations, a finished `fill: forwards` `element.animate()` is listed, a `view()` timeline keeps its live value.

## Task 2: The server: stamps, the clean page, the picture route, storage (BUILT, nothing to do)

Built on `feat/agent-mode-c` with its fixes. `turn start` and `turn end` carry `stamps`, `GET /api/agent/turn` reads them, `POST /api/agent/picture` stores the two
pictures and adds the row, `bare=1&shot=1` puts `app/shot-guard.js` first in the document. Task 3b changes the guard and the page. Its mutation rows about the
server are not repeated in Appendix A.

## Task 3: What can be decided about a page (BUILT, nothing to do)

`app/turn-picture.js`: the mark of an element and finding it again, the anchor and the region of both pictures, what a rendering cannot show, when two pictures
differ, when a page is settled. From Task 3b on it runs **inside the hidden frame** (and, for the marks taken at send, in the shell).

## Task 3b: The hidden frame is another site: the server, a smaller guard, the room, the driver

**Dedicated reviewer:** yes (runs the page of the mockup in the designer's browser; deletes browser storage). **What the designer gets:** nothing visible yet.

**Design.**
- `app/shot-guard.js` is reduced (see «How the canvas gets a clean page»). It reads `{seed, at, cookie}` from the frame's `name` and clears it.
- **The hidden page takes less of the typing.** `focus()` and `select()` from it moved the designer's typing into nowhere, also out of the field of the commenter in
  the visible frame (1 character of 40 arrived in the browser); `inert` on the iframe does not stop that. The guard sets `document.documentElement.inert = true`
  before any script of the page, wraps `HTMLDialogElement.prototype.showModal` to set `this.inert = true` first (a modal dialog escapes the root) and makes
  `window.focus` do nothing (`inert` has no effect on a window). Tried in the browser for `focus()` and `showModal()`: 40 of 40; a capture with and without `inert`
  is byte for byte the same. **This is not a guarantee:** `parent.focus()`, `parent.frames[i].focus()` and a nested frame without an address still move the focus.
  The net under them is in the shell (Task 4).
- **No embedded pages.** The header of the shot page adds `frame-src 'none'; object-src 'none'`: a field in an embedded page would take the typing, and what it embeds
  would ask other servers a second time. The header of the room stays as it was.
- The driver obeys a trusted message only (`e.isTrusted`): a `message` made by a script of the page is not the shell. The guard compares the **whole document**
  (`documentElement.outerHTML`) around a capture: a class on `html` or `body` and a style in `head` are changes too.
- A link for a person says `localhost` (`app/templates/agents.md`, `SETUP.md`): the pictures exist only under it. The address for calls stays `127.0.0.1`.
- `app/shot-room.html` + `.js`: our page on the other name with no script of the prototype. It listens only to its parent, only from `http://localhost:<port>`,
  answers to that origin only, and does nothing as a top page. **It wipes only what is its own:** it keeps a mark in the partition (an empty IndexedDB database
  `dc-shot-room`; `localStorage.clear()` of a prototype does not touch it), made on an empty storage before the snapshot is written and spared by every wipe.
  Any storage, database, cache, worker or file and no mark: it touches nothing and answers `foreign`. `fill` wipes localStorage, sessionStorage, IndexedDB, Cache, service workers and the private file system (`navigator.storage.getDirectory()`) **of that
  partition**, then writes the snapshot.
- `app/shot-driver.js`: the same three rules of trust. It loads the comment layer (no `init`), says `ready`, takes **one** command `shoot` and answers once with
  `shot` or `miss` and a fixed code; right after its first look it also says `looked` with the same nonce, so that the shell can ask the stamp then. It waits for the page to settle, finds the anchor, looks twice, compares «after» with the stored «before», and keeps the
  frame awake. «Before» also returns marks taken anew from the element it found, so «after» is matched against a document of the same kind.

**Gone from the first version** (tests and mutation rows with them). In `tests/shot-guard.test.mjs`: «копія сховища», «прості властивості», «прототип Storage цього
вікна», «сховище не підмінилось», «cookieStore сховано»; the channel lines of the sound test. Rows: `c2-store-prop`, `c2-store-define`, `c2-store-delete`,
`c2-store-keys`, `c2-store-write`, `c2-store-remove`, `c2-store-proto`, `c2-store-own`, `c2-store-has`, `c2-store-closed`, `c2-store-session`, `c2-channel`,
`c2-cookie-shim`, `c2-cookie-store`, `c2-snap-load`, `c2-lv-storage` (now about the room), `c2-lv-state` (now about the pair). The other guard rows moved into this
task.

- [ ] **Step 1: tests**

Create `tests/shot-driver.test.mjs`:

```js
/* Водій прихованого кадру (C2): одна картинка — два погляди на живих елементах; назовні лише прості дані, відповідь лише оболонці. */
import assert from "node:assert/strict";
import test from "node:test";

import { AGAIN_MS, RECHECK_MS, browserEnv, keepAwake, remark, shoot, startDriver } from "../app/shot-driver.js";
import { chainOf, tagPath } from "../app/turn-picture.js";
import { el, fingerprint, page } from "./turn-picture-dom.mjs";

const WANT = { width: 1000, height: 700, dpr: 2, theme: "|light" };

/** Документ кадру з кнопкою. `w.time` — справжній годинник, його рухає лише `sleep`. */
function world() {
  const w = { time: 1_000_000, shots: [], ink: () => "", loads: true, capture: null, changes: () => 0 };
  const button = el("button", { rect: [100, 100, 200, 40] }, "Buy");
  w.button = button;
  w.win = page(el("body", {}, button));
  w.win.devicePixelRatio = 2;
  Object.defineProperty(w.win, "__dcChanged", { get: () => w.changes() });
  w.env = {
    win: w.win,
    now: () => w.time,
    sleep: async (ms) => { w.time += ms; },
    loads: async () => w.loads,
    changed: async (a, b) => a !== b,
    capture: async (box) => {
      w.shots.push({ at: w.time, box });
      return w.capture ? w.capture(box) : { full: `pic:${button.text}${w.ink()}` };
    },
  };
  return w;
}
const before = (w, more = {}) => ({ side: "before", chains: [chainOf(w.button, w.win, fingerprint(tagPath))], text: [], want: WANT, ms: 20000, ...more });
const run = (w, job) => shoot(job || before(w), w.env);
const after = async (w, more = {}) => {
  const got = await run(w);
  const spec = { side: "after", before: { box: got.box, rel: got.rel, chain: got.chain, inside: got.inside }, prior: got.full, resources: got.resources, want: WANT, ms: 20000, ...more };
  w.shots.length = 0;
  return spec;
};

test("два погляди: щойно сторінка стала і наприкінці 8 с, хоч DOM і не мінявся; назовні — картинка, ділянка і якір", async () => {
  const w = world();
  const started = w.time;
  const got = await run(w);
  assert.deepEqual([got.dc, got.full, got.inside, got.selector, got.chain.length, got.resources], ["shot", "pic:Buy", 1, "body > button:nth-of-type(1)", 1, {}]);
  assert.equal(w.shots.length, 2);
  assert.ok(w.shots[0].at - started < 2000);
  assert.ok(w.shots[1].at - started >= RECHECK_MS);
  assert.ok(got.box.w > 0 && got.rel.length === 1);
  assert.deepEqual(got, JSON.parse(JSON.stringify(got)), "лише прості дані");
});

test("погляди різні — ще один через мить: збіглись два останні — пишеться він, ні — картки нема", async () => {
  const late = world();
  const t0 = late.time;
  late.ink = () => (late.time - t0 > 3000 ? "+data" : "");
  assert.equal((await run(late)).full, "pic:Buy+data");
  assert.equal(late.shots.length, 3);
  assert.ok(late.shots[2].at - late.shots[1].at >= AGAIN_MS);
  const clock = world();
  clock.ink = () => ` ${clock.time}`;
  assert.deepEqual(await run(clock), { dc: "miss", code: "unstable" });
  assert.equal(clock.shots.length, 3);
});

test("«стало»: та сама ділянка; однакова з «було» — `same`; адреса, що впала лише раз, — `flaky`", async () => {
  const w = world();
  const spec = await after(w);
  assert.deepEqual(await run(w, spec), { dc: "miss", code: "same" });
  w.button.text = "Order";
  const got = await run(w, spec);
  assert.deepEqual([got.dc, got.full, got.selector, got.rel], ["shot", "pic:Order", "body > button:nth-of-type(1)", undefined]);
  assert.deepEqual(w.shots.at(-1).box, spec.before.box);
  w.win.__dcResources = () => ({ "http://c/a.png": false });
  assert.deepEqual(await run(w, { ...spec, resources: { "http://c/a.png": true } }), { dc: "miss", code: "flaky" });
});

test("невдалий виклик на `localhost` — картки нема, хоч картинки й збіглись", async () => {
  const w = world();
  w.win.__dcForeign = true;
  assert.deepEqual(await run(w), { dc: "miss", code: "localhost" });
});

test("інші DPR, тема чи розмір кадру — жодного знімка", async () => {
  for (const spoil of [{ dpr: 1 }, { theme: "|dark" }, { width: 375 }, { height: 500 }]) {
    const w = world();
    assert.deepEqual(await run(w, before(w, { want: { ...WANT, ...spoil } })), { dc: "miss", code: "look" });
    assert.equal(w.shots.length, 0);
  }
});

test("якоря нема, сховано, чого знімок не малює, порожній знімок — кожне своїм кодом", async () => {
  const gone = world();
  const spec = await after(gone);
  gone.win.document.body.children.length = 0;
  assert.deepEqual(await run(gone, spec), { dc: "miss", code: "anchor" });
  const hidden = world();
  const job = before(hidden);
  hidden.button.style.visibility = "hidden";
  assert.deepEqual(await run(hidden, job), { dc: "miss", code: "hidden" });
  const webgl = world();
  const canvas = el("canvas", { context: "webgl", rect: [100, 100, 50, 50] });
  canvas.parentElement = webgl.win.document.body;
  webgl.win.document.body.children.push(canvas);
  assert.deepEqual(await run(webgl), { dc: "miss", code: "blocked" });
  const foreign = world();
  foreign.loads = false;
  const img = el("img", { rect: [100, 100, 50, 50], src: "https://cdn.example/a.png" });
  img.parentElement = foreign.win.document.body;
  foreign.win.document.body.children.push(img);
  assert.deepEqual(await run(foreign), { dc: "miss", code: "blocked" });
  const failed = world();
  failed.capture = () => ({ miss: "render" });
  assert.deepEqual(await run(failed), { dc: "miss", code: "capture" });
  const thrown = world();
  thrown.capture = () => { throw new Error("boom"); };
  assert.deepEqual(await run(thrown), { dc: "miss", code: "capture" });
});

test("одна межа на все: сторінка, що не затихає, і завислий знімок — `time`", async () => {
  const busy = world();
  busy.changes = () => busy.time;
  assert.deepEqual(await run(busy), { dc: "miss", code: "time" });
  assert.equal(busy.shots.length, 0);
  const hung = world();
  hung.capture = () => new Promise(() => {});
  assert.deepEqual(await run(hung, before(hung, { ms: 700 })), { dc: "miss", code: "time" });
  assert.equal(hung.shots.length, 1, "межа настала саме на знімку");
});

test("тиша міряється справжнім годинником охоронця, а не зсунутим `Date` сторінки", () => {
  assert.equal(browserEnv({ __dcNow: () => 4242, setTimeout }).now(), 4242);
});

test("поки йде знімок, кадр має свій цикл кадрів і таймер; потім — ні", () => {
  const frames = [], timers = new Set();
  const stop = keepAwake({ requestAnimationFrame: (f) => frames.push(f), setInterval: () => { timers.add(7); return 7; }, clearInterval: (id) => timers.delete(id) });
  frames.shift()();
  assert.deepEqual([frames.length, timers.size], [1, 1]);
  stop();
  frames.shift()();
  assert.deepEqual([frames.length, timers.size], [0, 0]);
});

/** Кадр для звʼязку з оболонкою. */
function talk({ top = false } = {}) {
  const listeners = [], sent = [];
  const parent = { postMessage: (data, origin) => sent.push([data, origin]) };
  const win = { location: { port: "8766" }, addEventListener: (t, f) => listeners.push([t, f]), requestAnimationFrame: () => 1, setInterval: () => 1, clearInterval() {} };
  win.parent = top ? win : parent;
  const say = async (data, { source = parent, origin = "http://localhost:8766", isTrusted = true } = {}) => { for (const [t, f] of listeners) if (t === "message") await f({ data, source, origin, isTrusted }); };
  return { win, sent, say, listeners };
}

test("водій відповідає лише батьківській сторінці з точного походження оболонки, один раз, зі своїм nonce", async () => {
  const x = talk(), jobs = [];
  await startDriver(x.win, { ready: async () => {}, run: async (job) => { jobs.push(job); return { dc: "shot", full: "p" }; } });
  assert.deepEqual(x.sent, [[{ dc: "ready" }, "http://localhost:8766"]]);
  await x.say({ dc: "shoot", nonce: "n", job: 1 }, { source: {} });
  await x.say({ dc: "shoot", nonce: "n", job: 2 }, { origin: "http://127.0.0.1:8766" });
  await x.say({ dc: "other", nonce: "n" });
  await x.say({ dc: "shoot", nonce: "n", job: 5 }, { isTrusted: false });      // подію, яку зробив скрипт самої сторінки, водій не слухає
  assert.deepEqual(jobs, []);
  await x.say({ dc: "shoot", nonce: "n", job: 3 });
  await x.say({ dc: "shoot", nonce: "m", job: 4 });
  assert.deepEqual([jobs, x.sent.length, x.sent[1]], [[3], 2, [{ dc: "shot", full: "p", nonce: "n" }, "http://localhost:8766"]]);
});

test("збій водія — відповідь `capture`; шар не завантажився — мовчить; верхня сторінка — нічого не слухає", async () => {
  const x = talk();
  await startDriver(x.win, { ready: async () => {}, run: async () => { throw new Error("x"); } });
  await x.say({ dc: "shoot", nonce: "n", job: {} });
  assert.deepEqual(x.sent[1][0], { dc: "miss", code: "capture", nonce: "n" });
  const silent = talk();
  await startDriver(silent.win, { ready: async () => { throw new Error("layer"); }, run: async () => ({}) });
  assert.deepEqual(silent.sent, []);
  const top = talk({ top: true });
  await startDriver(top.win, { ready: async () => {}, run: async () => ({}) });
  assert.deepEqual([top.listeners, top.sent], [[], []]);
});

test("мітки «було» — з елемента, знайденого в прихованому документі, рівні — від нього; без відбитка чи елемента — як були", async () => {
  const w = world();
  const got = await run(w);
  const stale = [{ mark: { ...got.chain[0].mark, ctx: "видима сторінка" } }];
  const asked = [];
  w.win.document.querySelector = (sel) => { asked.push(sel); return sel === got.selector ? w.button : null; };
  const fp = fingerprint(tagPath);
  const fresh = remark(w.win, { ...got, chain: stale, rel: [{ level: 2, dx: 1, dy: 2 }, { level: 3, dx: 3, dy: 4 }] }, fp);
  assert.deepEqual([fresh.chain, fresh.rel, asked], [chainOf(w.button, w.win, fp), [{ level: 0, dx: 1, dy: 2 }, { level: 1, dx: 3, dy: 4 }], [got.selector]]);
  assert.equal(remark(w.win, got, undefined), got);
  assert.equal(remark(w.win, { ...got, selector: "body > i" }, fp).chain, got.chain);
});

test("знімок «було» віддає мітки заново, «стало» — ні", async () => {
  const w = world();
  w.env.marks = (got) => ({ ...got, chain: ["fresh"] });
  assert.deepEqual((await run(w)).chain, ["fresh"]);
});

test("якоря ще нема — водій чекає до 8-ї секунди: пізні дані ще можуть його повернути", async () => {
  const w = world();
  const spec = await after(w);
  const t0 = w.time;
  const list = w.win.document.body.children;
  const button = list.pop();
  const sleep = w.env.sleep;
  w.env.sleep = async (ms) => { await sleep(ms); if (w.time - t0 > 3000 && !list.length) { list.push(button); button.text = "Order"; } };
  assert.equal((await run(w, spec)).full, "pic:Order");
  list.length = 0;
  w.env.sleep = sleep;
  const t1 = w.time;
  assert.deepEqual(await run(w, spec), { dc: "miss", code: "anchor" });
  assert.ok(w.time - t1 >= RECHECK_MS);
});

test("сторінка змінилась під час знімка — це не погляд: водій чекає тиші й знімає знову", async () => {
  const w = world();
  const capture = w.env.capture;
  let shots = 0, changed = 0;
  w.changes = () => changed;
  w.env.capture = async (box) => { shots += 1; if (shots === 2) changed = w.time; return capture(box); };
  assert.equal((await run(w)).dc, "shot");
  assert.equal(shots, 3);
});

test("після першого погляду — один раз `looked`, ще до другого; без жодного погляду — ні разу", async () => {
  const w = world();
  const said = [];
  w.env.looked = () => said.push(w.shots.length);
  await run(w);
  assert.deepEqual(said, [1]);
  w.button.text = "";
  w.win.document.body.children.length = 0;
  said.length = 0;
  assert.equal((await run(w, { ...before(w), chains: [], text: [] })).dc, "miss");
  assert.deepEqual(said, []);
});

test("`looked` доходить до оболонки тим самим nonce ще перед відповіддю", async () => {
  const x = talk();
  await startDriver(x.win, { ready: async () => {}, run: async (job, looked) => { looked(); return { dc: "shot", full: "p" }; } });
  await x.say({ dc: "shoot", nonce: "n", job: 1 });
  assert.deepEqual(x.sent.slice(1), [[{ dc: "looked", nonce: "n" }, "http://localhost:8766"], [{ dc: "shot", full: "p", nonce: "n" }, "http://localhost:8766"]]);
});

test("водій не дає кадру дрімати, поки йде знімок, і спиняє це після — і після збою теж", async () => {
  for (const fails of [false, true]) {
    const x = talk(), timers = new Set(), frames = [];
    x.win.requestAnimationFrame = (f) => frames.push(f);
    x.win.setInterval = (f, ms) => { timers.add(ms); return ms; };
    x.win.clearInterval = (id) => timers.delete(id);
    let during;
    await startDriver(x.win, { ready: async () => {}, run: async () => { during = [[...timers], frames.length]; if (fails) throw new Error("x"); return { dc: "shot" }; } });
    assert.equal(timers.size, 0, "до команди — нічого");
    await x.say({ dc: "shoot", nonce: "n", job: 1 });
    frames.shift()?.();
    assert.deepEqual([during, [...timers], frames.length], [[[50], 1], [], 0]);
  }
});
```

**Edit 1: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
/* Охоронець прихованого кадру (C2): сховища — копії, канали німі, зміни DOM рахуються. Браузерну половину доводить живий тест. */
```

Replace with:

```js
/* Охоронець прихованого кадру (C2): копія cookie, однакові зерно й годинник, нотатки для знімка, жодного запису в історії. Сховища, канали й
 * воркери відділяє сам браузер (кадр — інший сайт): це доводить живий тест. */
```

**Edit 2: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js

/* Справжнє сховище браузера тут — клас із методами на прототипі: охоронець підміняє саме їх. */
function world() {
  class Storage {
    getItem(k) { return this.map.get(k) ?? null; }
    setItem(k, v) { this.writes.push(k); this.map.set(k, v); }
    removeItem(k) { this.writes.push(k); this.map.delete(k); }
    clear() { this.writes.push("*"); this.map.clear(); }
    key(i) { return [...this.map.keys()][i] ?? null; }
    get length() { return this.map.size; }
  }
  const real = (entries = {}) => Object.assign(new Storage(), { map: new Map(Object.entries(entries)), writes: [] });
  return { Storage, real };
}
/* Банка cookie браузера: акцесор на прототипі документа, як у справжньому. */
```

Replace with:

```js

/* Банка cookie браузера: акцесор на прототипі документа, як у справжньому. */
```

**Edit 3: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
function run({ local, session, frame, cookies, more = {} } = {}) {
  const { Storage, real } = world();
  const { Document, document } = documents("live=1");
  const snapshot = { local: Object.entries(local || {}), session: Object.entries(session || {}), cookie: cookies || "" };
```

Replace with:

```js
function run({ frame, cookies, name, more = {} } = {}) {
  const { Document, document } = documents("live=1");
```

**Edit 4: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  class Channel { postMessage() { throw new Error("справжній канал"); } }
  class Audio { resume() { return "real"; } }
  /* Справжні сховища й cookie кажуть ІНШЕ, ніж знімок: кадр їх не читає. */
  const originals = { local: real({ live: "1" }), session: real({ live: "1" }) };
  const w = { Storage, localStorage: originals.local, sessionStorage: originals.session, Date: class extends Date {}, Math: Object.create(Math),
    frameElement: { dataset: frame || {}, dcSnapshot: snapshot },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(t, o) { observed.push([this.fn, t, o]); } takeRecords() { return this.fn.pending || []; } disconnect() { off.push(1); } },
    Document, document, location: { pathname: "/t/a/commented", origin: "http://c" }, HTMLMediaElement: Media, BroadcastChannel: Channel, AudioContext: Audio,
    speechSynthesis: { speak: () => { throw new Error("голос"); } }, ...more };
  new Function("window", SRC)(w);
  return { w, observed, played, off, Media, Audio, Storage, Document, ...originals };
```

Replace with:

```js
  class Audio { resume() { return "real"; } }
  const w = { Date: class extends Date {}, Math: Object.create(Math), URL,
    name: name ?? JSON.stringify({ ...frame, cookie: cookies || "" }),
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(t, o) { observed.push([this.fn, t, o]); } takeRecords() { return this.fn.pending || []; } disconnect() { off.push(1); } },
    Document, document: Object.assign(document, { baseURI: "http://127.0.0.1:8766/it-assets/v1/" }), location: { pathname: "/t/a/commented", origin: "http://c" },
    HTMLMediaElement: Media, AudioContext: Audio, speechSynthesis: { speak: () => { throw new Error("голос"); } }, ...more };
  new Function("window", SRC)(w);
  return { w, observed, played, off, Media, Audio, Document };
```

**Edit 5: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
test("копія сховища: видно те, що було; методи, length і key — як у справжнього; назад нічого не пишеться", () => {
  const { w, local, session } = run({ local: { visits: "3", name: "Ann" }, session: { tab: "2" } });
  const s = w.localStorage;
  assert.deepEqual([s.getItem("visits"), s.length, s.key(1), s.key(9), w.sessionStorage.getItem("tab")], ["3", 2, "name", null, "2"]);
  s.setItem("visits", 4);
  s.removeItem("name");
  w.sessionStorage.clear();
  assert.deepEqual([s.getItem("visits"), s.getItem("name"), s.length, w.sessionStorage.length], ["4", null, 1, 0]);
  assert.deepEqual([local.writes, session.writes, [...local.map]], [[], [], [["live", "1"]]]);
  s.clear();
  assert.equal(s.length, 0);
});

test("прості властивості: присвоєння, delete, in, Object.keys — теж лише в копії", () => {
  const { w, local } = run({ local: { a: "1" } });
  const s = w.localStorage;
  s.foo = 1;
  assert.deepEqual([s.foo, s.a, s.nothing, "foo" in s, "a" in s, "zzz" in s, "getItem" in s], ["1", "1", undefined, true, true, false, true]);
  assert.deepEqual([Object.keys(s), { ...s }], [["a", "foo"], { a: "1", foo: "1" }]);
  delete s.a;
  Object.defineProperty(s, "b", { value: 2 });
  assert.deepEqual([Object.keys(s), s.getItem("b"), s.getItem("a")], [["foo", "b"], "2", null]);
  assert.deepEqual([local.writes, [...local.map]], [[], [["live", "1"]]]);
});

test("канал мовчить, звук вимкнений, зміни DOM позначаються", () => {
  const { w, observed, played, Media, Audio } = run();
  const ch = new w.BroadcastChannel("x");
  ch.postMessage("hi");
  ch.close();
  assert.equal(ch.name, "x");
```

Replace with:

```js
test("звук вимкнений, зміни DOM позначаються", () => {
  const { w, observed, played, Media, Audio } = run();
```

**Edit 6: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual([observed[0][1] === w.document, observed[0][2].subtree, observed[0][2].attributes], [true, true, true]);
});

test("прототип Storage цього вікна працює з копією: допоміжний метод, виклик через call і підмінений setItem", () => {
  const { w, local, Storage } = run({ local: { a: "1" } });
  assert.ok(w.localStorage instanceof Storage);
  Storage.prototype.getObj = function (k) { return JSON.parse(this.getItem(k)); };
  assert.equal(w.localStorage.getObj("a"), 1);
  Storage.prototype.setItem.call(w.localStorage, "b", 2);
  assert.equal(w.localStorage.getItem("b"), "2");
  const own = Storage.prototype.setItem, seen = [];
  Storage.prototype.setItem = function (k, v) { seen.push(k); own.call(this, k, `[${v}]`); };
  w.localStorage.setItem("c", 3);
  w.sessionStorage.setItem("d", 4);
  assert.deepEqual([seen, w.localStorage.getItem("c"), w.sessionStorage.getItem("d")], [["c", "d"], "[3]", "[4]"]);
  assert.deepEqual([local.writes, [...local.map]], [[], [["live", "1"]]]);
```

Replace with:

```js
  assert.ok(Math.abs(w.__dcNow() - Date.now()) < 1000, "справжній годинник для водія");
  assert.deepEqual([observed[0][1] === w.document, observed[0][2].subtree, observed[0][2].attributes], [true, true, true]);
```

**Edit 7: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  const one = run({ frame: { seed: "7", at: String(at) } }).w, two = run({ frame: { seed: "7", at: String(at) } }).w, other = run({ frame: { seed: "8", at: String(at) } }).w;
```

Replace with:

```js
  const one = run({ frame: { seed: 7, at } }).w, two = run({ frame: { seed: 7, at } }).w, other = run({ frame: { seed: 8, at } }).w;
```

**Edit 8: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  assert.ok(one.__dcChanged > at + 1000, "позначка зміни — справжнім годинником");
});
```

Replace with:

```js
  assert.ok(one.__dcChanged > at + 1000, "позначка зміни — справжнім годинником");
  assert.ok(one.__dcNow() > at + 1000);
});
```

**Edit 9: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  assert.equal(observed.length, 2);
});

test("сховище не підмінилось — сторінка зупинена й порожня, кадр не позначений: жоден її скрипт не пише в справжні сховища", () => {
  const { Storage, real } = world();
  const w = Object.defineProperty({ Storage, Date, ...documents() }, "localStorage", { value: real(), configurable: false });
  const done = [];
  w.stop = () => done.push("stop");
  w.document.documentElement = { replaceChildren: (...kids) => done.push(`empty:${kids.length}`) };
  new Function("window", SRC)(w);
  assert.equal(w.__dcChanged, undefined);
  assert.deepEqual(done, ["stop", "empty:0"]);
});
```

Replace with:

```js
  assert.equal(observed.length, 2);
});
```

**Edit 10: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  const { w } = run({ cookies: "sid=abc", frame: { seed: "1", at: String(at) } });
```

Replace with:

```js
  const { w } = run({ cookies: "sid=abc", frame: { seed: 1, at } });
```

**Edit 11: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual([w.document.cookie, w.document.writes, w.document.jar], ["sid=fresh", [], "live=1"]);
});

test("cookieStore сховано; акцесор cookie не підмінився — кадр не позначений", () => {
  assert.equal(run({ more: { cookieStore: { set() {} } } }).w.cookieStore, undefined);
  const { Storage, real } = world();
  class Document {}
  Object.defineProperty(Document.prototype, "cookie", { get: () => "", set() {}, configurable: false });
  const w = { Storage, Date, localStorage: real(), sessionStorage: real(), Document, document: new Document() };
  new Function("window", SRC)(w);
  assert.equal(w.__dcChanged, undefined);
});
```

Replace with:

```js
  assert.deepEqual([w.document.cookie, w.document.writes, w.document.jar], ["sid=fresh", [], "live=1"]);
});
```

**Edit 12: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js

test("полотно, віддане воркеру, позначене", () => {
```

Replace with:

```js

test("значення пари читаються з імені рамки, і скрипти сторінки їх уже не бачать; чуже імʼя — без значень", () => {
  const { w } = run({ cookies: "a=1", frame: { seed: 7, at: 5 } });
  assert.deepEqual([w.name, w.document.cookie], ["", "a=1"]);
  const odd = run({ name: "target-frame" }).w;
  assert.deepEqual([odd.name, odd.document.cookie, odd.Math.random === Math.random, odd.__dcChanged > 0], ["", "", true, true]);
  assert.equal(run({ name: "null" }).w.document.cookie, "");
});

test("акцесор cookie не підмінився — кадр не позначений, і його не знімуть", () => {
  class Document {}
  Object.defineProperty(Document.prototype, "cookie", { get: () => "", set() {}, configurable: false });
  const w = { Date, name: "", Document, document: new Document() };
  assert.throws(() => new Function("window", SRC)(w));
  assert.equal(w.__dcChanged, undefined);
});

test("історія: `pushState` діє як `replaceState`; перехід, що додав би запис, замінюється без запису", () => {
  class History { pushState() { return "push"; } replaceState() { return "replace"; } }
  const listeners = {}, replaced = [];
  run({ more: { History, navigation: { addEventListener: (t, f) => { listeners[t] = f; } }, location: { pathname: "/commented", origin: "http://c", replace: (u) => replaced.push(u) } } });
  assert.equal(new History().pushState(), "replace");
  const go = (more) => { let stopped = false; listeners.navigate({ navigationType: "push", cancelable: true, destination: { url: "http://c/next" }, preventDefault: () => { stopped = true; }, ...more }); return stopped; };
  assert.deepEqual([go({}), go({ navigationType: "replace" }), go({ navigationType: "traverse" }), go({ cancelable: false })], [true, false, false, false]);
  assert.deepEqual(replaced, ["http://c/next"]);
});

test("невдалий виклик на `localhost` (fetch і XHR) позначає кадр; вдалий і на інше імʼя — ні", async () => {
  class Xhr { open(method, url) { this.url = url; } addEventListener(t, f) { this[t] = f; } }
  const make = () => run({ more: { fetch: (input) => (String(input.url ?? input).includes("ok") ? Promise.resolve("yes") : Promise.reject(new Error("cors"))), XMLHttpRequest: class extends Xhr {} } }).w;
  const tick = () => new Promise((r) => setTimeout(r, 0));
  for (const [input, foreign] of [["http://localhost:3000/api", true], [{ url: "http://localhost:3000/api" }, true], ["http://localhost:3000/ok", undefined], ["data.json", undefined], ["https://cdn.example/x", undefined]]) {
    const w = make();
    await w.fetch(input).catch(() => {});
    await tick();
    assert.equal(w.__dcForeign, foreign, JSON.stringify(input));
  }
  const w = make();
  const near = new w.XMLHttpRequest(), far = new w.XMLHttpRequest();
  near.open("GET", "http://localhost:3000/api");
  far.open("GET", "/api");
  assert.deepEqual([near.url, typeof near.error, far.error], ["http://localhost:3000/api", "function", undefined]);
  near.error();
  assert.equal(w.__dcForeign, true);
});

test("полотно, віддане воркеру, позначене", () => {
```

**Edit 13: `tests/shot-guard.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual([w.__dcCanvas(c), w.__dcCanvas(bad)], ["offscreen", ""]);
});

```

Replace with:

```js
  assert.deepEqual([w.__dcCanvas(c), w.__dcCanvas(bad)], ["offscreen", ""]);
});

test("перехід тієї ж сторінки дістає ті самі значення пари: імʼя рамки вертається на час переходу", () => {
  const listeners = {};
  const { w } = run({ cookies: "a=1", frame: { seed: 7, at: 5 }, more: { addEventListener: (t, f) => { listeners[t] = f; } } });
  assert.equal(w.name, "");
  listeners.pagehide();
  assert.deepEqual(JSON.parse(w.name), { seed: 7, at: 5, cookie: "a=1" });
});

test("зміна сторінки під час знімка помітна після нього; знімок, що прибрав своє, — ні", () => {
  const { w } = run();
  w.document.documentElement = { outerHTML: "<html><head></head><body><p>a</p></body></html>" };
  w.__dcChanged = 0;
  w.__dcPause();
  w.__dcResume();
  assert.equal(w.__dcChanged, 0);
  /* Клас на `html` чи `body` і стиль у `head` — теж зміна сторінки: порівнюється весь документ. */
  for (const next of ["<html><head></head><body><p>b</p></body></html>", '<html class="dark"><head></head><body><p>b</p></body></html>', '<html class="dark"><head><style>p{}</style></head><body><p>b</p></body></html>']) {
    w.__dcChanged = 0;
    w.__dcPause();
    w.document.documentElement.outerHTML = next;
    w.__dcResume();
    assert.ok(w.__dcChanged > 0, next);
  }
});

test("`window.focus` у прихованій сторінці нічого не робить", () => {
  let taken = 0;
  const { w } = run({ more: { focus: () => { taken += 1; } } });
  w.focus();
  assert.equal(taken, 0);
});

test("прихована сторінка не бере фокус: корінь інертний, а модальний діалог стає інертним до показу", () => {
  const shown = [];
  class Dialog { showModal(x) { shown.push([this.inert, x]); return "ok"; } }
  const root = {};
  const { document } = documents("live=1");
  const { w } = run({ more: { HTMLDialogElement: Dialog, document: Object.assign(document, { baseURI: "http://127.0.0.1:8766/", documentElement: root }) } });
  assert.equal(root.inert, true);
  assert.deepEqual([new w.HTMLDialogElement().showModal(1), shown], ["ok", [[true, 1]]]);
});

```

Create `tests/shot-room.test.mjs`:

```js
/* Кімната прихованого кадру (C2): сховище іншого імені стирається дочиста й наповнюється лише на слово оболонки. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ROOM_MARK, fill, startRoom } from "../app/shot-room.js";

function store(log, name, entries) {
  const map = new Map(Object.entries(entries));
  return { map, get length() { return map.size; }, clear: () => { log.push(`${name}.clear`); map.clear(); }, setItem: (k, v) => map.set(k, String(v)) };
}
/** Сховище іншого імені: за замовчуванням наше (мітка є) і з чимось у кожному відсіку. */
function room({ top = false, broken = false, local = { old: "1" }, session = { old: "1" }, dbs = [ROOM_MARK, "app", "cart"], cached = ["v1"], workers = 1, opfs = ["notes"] } = {}) {
  const log = [], sent = [], listeners = [];
  const parent = { postMessage: (data, origin) => sent.push([data, origin]) };
  const held = new Set(dbs);
  const request = (run) => { const r = {}; queueMicrotask(() => { r.result = run(); if (broken) r.onerror(); else r.onsuccess(); }); return r; };
  const win = {
    location: { port: "8766" },
    localStorage: store(log, "local", local),
    sessionStorage: store(log, "session", session),
    indexedDB: {
      databases: async () => [...held].map((name) => ({ name })),
      open: (name) => request(() => { log.push(`open:${name}`); held.add(name); return { close: () => log.push(`close:${name}`) }; }),
      deleteDatabase: (name) => request(() => { log.push(`db:${name}`); held.delete(name); }),
    },
    caches: { keys: async () => cached, delete: async (k) => log.push(`cache:${k}`) },
    navigator: {
      serviceWorker: { getRegistrations: async () => Array.from({ length: workers }, () => ({ unregister: async () => log.push("worker") })) },
      storage: { getDirectory: async () => {
        if (opfs === null) throw new Error("denied");
        return { keys: async function* () { yield* [...opfs]; }, removeEntry: async (name, { recursive }) => { log.push(`file:${name}:${recursive}`); } };
      } },
    },
    addEventListener: (t, f) => listeners.push([t, f]),
  };
  win.parent = top ? win : parent;
  const say = async (data, { source = parent, origin = "http://localhost:8766" } = {}) => { for (const [, f] of listeners) await f({ data, source, origin }); };
  return { win, log, sent, say, listeners, held };
}
const EMPTY = { local: {}, session: {}, dbs: [], cached: [], workers: 0, opfs: [] };

test("порожнє: кімната ставить свою мітку ДО знімка й кладе його", async () => {
  const x = room(EMPTY);
  assert.equal(await fill(x.win, { local: [["todo", "open"]] }), true);
  assert.deepEqual(x.log, [`open:${ROOM_MARK}`, `close:${ROOM_MARK}`, "local.clear", "session.clear"]);
  assert.deepEqual([[...x.win.localStorage.map], [...x.held]], [[["todo", "open"]], [ROOM_MARK]]);
});

test("своє після `localStorage.clear()` макета: мітка лишилась, решта стирається", async () => {
  const x = room({ local: {}, session: {} });
  assert.equal(await fill(x.win, {}), true);
  assert.deepEqual([...x.held], [ROOM_MARK]);
});

test("чуже — що завгодно без мітки: нічого не зачеплено, оболонка чує `foreign`", async () => {
  for (const some of [{ local: { mine: "1" } }, { session: { mine: "1" } }, { dbs: ["mine"] }, { cached: ["mine"] }, { workers: 1 }, { opfs: ["mine"] }]) {
    const x = room({ ...EMPTY, ...some });
    startRoom(x.win);
    await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] });
    assert.deepEqual([x.log, x.sent[1][0]], [[], { dc: "filled", nonce: "n", ok: false, foreign: true }], JSON.stringify(some));
    assert.equal(x.win.localStorage.map.has("a"), false);
  }
});

test("заповнення: стерти сховища, бази, кеші й воркери, тоді покласти знімок", async () => {
  const x = room();
  await fill(x.win, { local: [["todo", "open"]], session: [["tab", "2"]] });
  assert.deepEqual(x.log, ["local.clear", "session.clear", "db:app", "db:cart", "cache:v1", "worker", "file:notes:true"]);
  assert.deepEqual([[...x.win.localStorage.map], [...x.win.sessionStorage.map]], [[["todo", "open"]], [["tab", "2"]]]);
  await fill(x.win, {});
  assert.deepEqual([x.win.localStorage.map.size, x.win.sessionStorage.map.size], [0, 0]);
});

test("кімната слухає лише батьківську сторінку з точного походження оболонки й відповідає їй тим самим nonce", async () => {
  const x = room();
  startRoom(x.win);
  assert.deepEqual(x.sent, [[{ dc: "room" }, "http://localhost:8766"]]);
  await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] }, { source: {} });
  await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] }, { origin: "http://127.0.0.1:8766" });
  await x.say({ dc: "other" });
  assert.deepEqual([x.log, x.sent.length], [[], 1]);
  await x.say({ dc: "fill", nonce: "n", local: [["a", "1"]] });
  assert.deepEqual(x.sent[1], [{ dc: "filled", nonce: "n", ok: true }, "http://localhost:8766"]);
  assert.equal(x.win.localStorage.map.get("a"), "1");
});

test("збій стирання — відповідь `ok: false`; верхня сторінка не робить нічого; на сторінці кімнати — жодного чужого скрипта", async () => {
  const x = room({ broken: true });
  startRoom(x.win);
  await x.say({ dc: "fill", nonce: "n" });
  assert.equal(x.sent[1][0].ok, false);
  const top = room({ top: true });
  startRoom(top.win);
  assert.deepEqual([top.listeners, top.sent], [[], []]);
  const html = readFileSync(new URL("../app/shot-room.html", import.meta.url), "utf8");
  assert.deepEqual(html.match(/<script[^>]*>/g), ['<script type="module" src="shot-room.js">']);
});

test("браузер без приватної файлової системи — кімната працює без неї", async () => {
  const x = room({ ...EMPTY, opfs: null });
  assert.equal(await fill(x.win, { local: [["a", "1"]] }), true);
});
```

**Edit 14: `tests/test_agent_http.py`**

Find (exactly once):

```python
        for part in ('this.muted = true', 'A.prototype.resume', 'w.BroadcastChannel =', 'copy(snapshot.local)', 'w.__dcPause'):      # охоронець — увесь файл
            self.assertIn(part, html)
```

Replace with:

```python
        for part in ('this.muted = true', 'A.prototype.resume', 'w.name = \'\';', 'H.pushState = H.replaceState', 'w.__dcPause'):      # охоронець — увесь файл
            self.assertIn(part, html)
        driver = '<script type="module" src="/app/shot-driver.js"></script>'
        self.assertIn('})(window);\n</script>' + driver, html, 'водій — одразу після охоронця')
        self.assertNotIn(driver, body('it=it1&page=main&bare=1')[1])

        def framers(path):
            conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
            conn.request('GET', path)
            r = conn.getresponse()
            r.read()
            return r.status, r.getheader('Content-Security-Policy')
        only = f'frame-ancestors http://localhost:{self.port}'
        # Сторінка знімка ще й не вантажить вкладених сторінок: вони забирали б набір у дизайнера й ходили б на чужі сервери вдруге.
        self.assertEqual(framers('/t/a/commented?it=it1&page=main&bare=1&shot=1'), (200, f"{only}; frame-src 'none'; object-src 'none'"),
                         'кадр вставить лише оболонка на localhost')
        self.assertEqual(framers('/app/shot-room.html'), (200, only))
        for path in ('/t/a/commented?it=it1&page=main&bare=1', '/commented?it=it1&page=main', '/app/shot-room.js'):
            self.assertEqual(framers(path), (200, None), path)
```

**Edit 15: `tests/test_agents_md.py`**

Find (exactly once):

```python
        self.assertNotIn('{version}', b)

```

Replace with:

```python
        self.assertNotIn('{version}', b)
        # Посилання для людини — лише `localhost`: картинки ходу є тільки в оболонці на ньому. Адреса для викликів лишається `127.0.0.1`.
        self.assertIn('at `http://127.0.0.1:8765` for your calls; the link for the designer is `http://localhost:8765/app/`', ' '.join(b.split()))
        self.assertNotIn('127.0.0.1:8765/app', b)

```

**Edit 16: `tests/test_setup_md.py`**

Find (exactly once):

```python

    def test_api_address_follows_the_prompt(self):
```

Replace with:

```python

    def test_the_link_for_a_person_says_localhost(self):
        step = self.md[self.md.index('### 11. Open the canvas'):self.md.index('### 12.')]
        self.assertIn('http://localhost:<port>/app/', step, 'порт названої адреси, але `localhost`')
        self.assertNotIn('<api>/app/`', step.split('another computer')[0])

    def test_api_address_follows_the_prompt(self):
```

**Edit 17: `tests/test_state.py`**

Find (exactly once):

```python
        self.assertIn('http://127.0.0.1:8766/app/', line)
```

Replace with:

```python
        self.assertIn('http://localhost:8766/app/', line, 'картинка ходу є лише в оболонці на localhost')
```

- [ ] **Step 2: red** (recorded). `shot-guard.test.mjs` 17 of 18 fail on the first guard; `shot-driver` and `shot-room`: no module. `test_agent_http` 1 failure (no driver in the page, no header), `test_state` 1 failure (the link).
- [ ] **Step 3: code**

**Edit 18: `SETUP.md`**

Find (exactly once):

```markdown
If the icon is installed: `open -a "Design Canvas"`. Otherwise: `open http://localhost:8765/app/` — or `<api>/app/` when the
prompt named another address (the icon opens `localhost` too, so the browser keeps one set of preferences).
```

Replace with:

```markdown
If the icon is installed: `open -a "Design Canvas"`. Otherwise: `open http://localhost:8765/app/`. When the prompt named another
address on this computer, keep its port and still say `localhost`: `open http://localhost:<port>/app/`. A link for a person always
says `localhost` here: the before and after pictures of a turn exist only under it, the icon opens it too, and the browser keeps one
set of preferences. Only for a canvas on another computer use `<api>/app/`.
```

**Edit 19: `app/serve.py`**

Find (exactly once):

```python
    """`app/shot-guard.js` тегом прихованого кадру знімка (C2): одразу після доктайпу на початку документа, а без нього — на самому початку (після BOM).
```

Replace with:

```python
    """`app/shot-guard.js` і водій `app/shot-driver.js` тегами прихованого кадру знімка (C2): одразу після доктайпу на початку документа, а без
    нього — на самому початку (після BOM). Охоронець — звичайний скрипт (раніше за всі скрипти сторінки), водій — модуль (виконається після розбору).
```

**Edit 20: `app/serve.py`**

Find (exactly once):

```python
        return f'{html[:at]}<script>{f.read()}</script>{html[at:]}'
```

Replace with:

```python
        return f'{html[:at]}<script>{f.read()}</script><script type="module" src="/app/shot-driver.js"></script>{html[at:]}'


def _shot_framers(port):
    """Хто має право вставити в себе прихований кадр знімка (C2): лише оболонка на `localhost` цього порту. Кадр вантажиться з `127.0.0.1`, тож для
    браузера це інший сайт; чужа сторінка на іншому локальному порту рамкою його не відкриє."""
    return f'frame-ancestors http://localhost:{port}'
```

**Edit 21: `app/serve.py`**

Find (exactly once):

```python
        # повернувся подвійний заголовок (issue Task 2, коміт bc56e67).
        buf = getattr(self, '_headers_buffer', [])
```

Replace with:

```python
        # повернувся подвійний заголовок (issue Task 2, коміт bc56e67).
        if getattr(self, 'path', '').split('?')[0] == '/app/shot-room.html':      # кімната прихованого кадру (C2)
            self.send_header('Content-Security-Policy', _shot_framers(self.server.server_address[1]))
        buf = getattr(self, '_headers_buffer', [])
```

**Edit 22: `app/serve.py`**

Find (exactly once):

```python
        # `shot=1` (C2, лише разом із `bare=1`): охоронець кадру для знімка — раніше за будь-який скрипт сторінки.
        if bare and q.get('shot', ['0'])[0] == '1':
```

Replace with:

```python
        # `shot=1` (C2, лише разом із `bare=1`): охоронець кадру для знімка — раніше за будь-який скрипт сторінки, і водій.
        shot = bare and q.get('shot', ['0'])[0] == '1'
        if shot:
```

**Edit 23: `app/serve.py`**

Find (exactly once):

```python
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)
```

Replace with:

```python
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        if shot:
            # І жодних вкладених сторінок (рамки, `object`, `embed`): поле в них забирало б набір дизайнера, а вбудоване питало б чужі сервери вдруге.
            self.send_header('Content-Security-Policy', _shot_framers(self.server.server_address[1]) + "; frame-src 'none'; object-src 'none'")
        self.end_headers()
        self.wfile.write(body)
```

Create `app/shot-driver.js`:

```js
/* Водій прихованого кадру знімка (C2): сервер вставляє його лише на `bare=1&shot=1`. Кадр — інший сайт, тож оболонка його DOM не бачить: усе, що
 * вирішується на живих елементах (якір, ділянка, «сторінка стала», чого знімок не покаже, два погляди, порівняння з «було»), і сам знімок — тут.
 * Назовні йдуть лише прості дані й картинка. Відповідає тільки батьківській сторінці з точного походження оболонки; відкрита верхньою сторінкою —
 * не робить нічого. */
import { blockers, chainOf, differs, flaky, planAfter, planBefore, settled, themeOf } from './turn-picture.js';

export const RECHECK_MS = 8000;
export const AGAIN_MS = 1000;
export const STEP_MS = 200;

/** Обіцянка, але не довше за `ms`: зависла картинка чи знімок не тримає кадр. */
const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('time')), Math.max(0, ms));
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

/** Мітки якоря заново, з елемента, ЗНАЙДЕНОГО в прихованому «було» (знайшли його ті самі суворі правила за мітками видимої сторінки): «стало»
 *  звіряється з таким самим документом, а не з видимим, де інші текст навколо, шар і стан. Рівні рахуються вже від знайденого. */
export function remark(win, got, fingerprint) {
  const el = fingerprint && got.selector ? win.document.querySelector(got.selector) : null;
  if (!el || !got.rel.length) return got;
  const base = got.rel[0].level;
  return { ...got, chain: chainOf(el, win, fingerprint), rel: got.rel.map((r) => ({ ...r, level: r.level - base })) };
}

/**
 * Одна картинка: ДВА погляди мусять збігтися — щойно сторінка стала і наприкінці 8 с (змінився DOM чи ні); не збіглись — ще один через мить, і досить.
 * `job` — `{side: 'before', chains, text}` чи `{side: 'after', before, prior, resources}`, обидва з `want` (вікно на відправці) і `ms` (межа).
 * `env`: `win`, `capture(box)` → `{full}`|`{miss}`, `loads(url)`, `changed(a, b)`, `sleep(ms)`, `now()`, `idle()`. `now` — СПРАВЖНІЙ годинник (`__dcNow`
 * охоронця): `Date` кадру зсунутий на час відправки пари, а позначка останньої зміни DOM (`__dcChanged`) — справжня.
 * → `{dc: 'shot', …}` або `{dc: 'miss', code}`.
 */
export async function shoot(job, { win, capture, loads, changed, sleep, now, idle = () => Promise.resolve(), marks = (got) => got, looked = () => {} }) {
  const miss = (code) => ({ dc: 'miss', code });
  const { want } = job;
  if (win.devicePixelRatio !== want.dpr || themeOf(win) !== want.theme || win.innerWidth !== want.width || win.innerHeight !== want.height) return miss('look');
  const loaded = now(), end = loaded + job.ms;
  let plan = null, scrolled = 0, due = loaded, looks = 0, last = null;
  const canShow = async (box) => {
    const found = await blockers(win, box, idle);
    if (found.why) return false;
    for (const url of found.images) if (!(await loads(url))) return false;
    return true;
  };
  try {
    while (now() < end) {
      if (now() >= due && settled(win, now(), Math.max(win.__dcChanged, scrolled))) {
        if (!plan) {
          plan = job.side === 'before' ? planBefore(job, win) : planAfter(job.before, win);
          if (!plan) {                                        // дані, що приходять пізно, змінюють і те, що навколо якоря: питаємо до 8-ї секунди
            if (now() >= loaded + RECHECK_MS) return miss('anchor');
            await sleep(STEP_MS);
            continue;
          }
          scrolled = now();                                  // прокрутка: даємо появі за скролом відпрацювати
          continue;
        }
        const aimed = plan.aim();
        if (!aimed) return miss('hidden');
        const got = job.side === 'before' ? marks(aimed) : aimed;          // тієї ж миті, що й приціл: між ними сторінка не міняється
        if (!(await within(canShow(got.box), end - now()))) return miss('blocked');
        const since = win.__dcChanged;
        const shot = await within(capture(got.box), end - now());
        if (!shot?.full) return miss('capture');
        if (win.__dcChanged !== since) { await sleep(STEP_MS); continue; }      // сторінка змінилась під час знімка: це не погляд, чекаємо тиші
        if (last !== null && !(await changed(last, shot.full))) {
          if (win.__dcForeign) return miss('localhost');
          const resources = win.__dcResources?.() || {};
          if (job.side === 'after') {
            if (flaky(job.resources, resources)) return miss('flaky');
            if (!(await changed(job.prior, shot.full))) return miss('same');     // змінилось щось інше, не ця ділянка
          }
          return { dc: 'shot', full: shot.full, resources, ...got };
        }
        last = shot.full;
        looks += 1;
        if (looks === 1) looked();                            // сторінку знято: оболонка питає відбиток зараз, а не коли прийде відповідь
        if (looks === 3) return miss('unstable');
        due = looks === 1 ? loaded + RECHECK_MS : now() + AGAIN_MS;
      }
      await sleep(STEP_MS);
    }
    return miss(looks >= 2 ? 'unstable' : 'time');
  } catch (e) { return miss(e?.message === 'time' ? 'time' : 'capture'); }
}

/** Поки йде знімок, кадр не повинен дрімати: без свого циклу кадрів і таймера браузер пригальмовує невидиму чужу рамку, і знімок тягнеться секундами. */
export function keepAwake(win) {
  let on = true;
  const frame = () => { if (on) win.requestAnimationFrame(frame); };
  win.requestAnimationFrame(frame);
  const timer = win.setInterval(() => {}, 50);
  return () => { on = false; win.clearInterval(timer); };
}

/** Звʼязок з оболонкою. `ready()` — шар знімка завантажено; `run(job)` → відповідь. */
export function startDriver(win, { ready, run }) {
  if (win.parent === win) return Promise.resolve();
  const shell = `http://localhost:${win.location.port}`;
  let taken = false;
  win.addEventListener('message', async (e) => {
    if (!e.isTrusted) return;                                                      // `message`, зроблений скриптом самої сторінки, — не оболонка
    if (e.source !== win.parent || e.origin !== shell || e.data?.dc !== 'shoot' || taken) return;
    taken = true;                                                                  // кадр одноразовий: один знімок
    const awake = keepAwake(win);
    let out;
    const looked = () => win.parent.postMessage({ dc: 'looked', nonce: e.data.nonce }, shell);
    try { out = await run(e.data.job, looked); } catch { out = { dc: 'miss', code: 'capture' }; }
    awake();
    win.parent.postMessage({ ...out, nonce: e.data.nonce }, shell);
  });
  return ready().then(() => win.parent.postMessage({ dc: 'ready' }, shell), () => {});
}

/* Браузерна половина: те, чого не перевірити без браузера. */
function layer(win) {
  return new Promise((resolve, reject) => {
    if (win.CommentLayer?._captureRegion) { resolve(); return; }
    const tag = win.document.createElement('script');
    tag.src = new URL('./vendor/comment-layer.min.js', import.meta.url).href;    // шар лише ДОДАЄТЬСЯ (без `init`): у ньому рендер ділянки
    tag.onload = () => resolve();
    tag.onerror = () => reject(new Error('layer'));
    win.document.head.appendChild(tag);
  });
}

const image = (win, src, cross) => new Promise((res) => {
  const img = new win.Image();
  if (cross) img.crossOrigin = 'anonymous';
  const timer = setTimeout(() => res(null), 4000);
  img.onload = () => { clearTimeout(timer); res(img); };
  img.onerror = () => { clearTimeout(timer); res(null); };
  img.src = src;
});

async function pixels(win, dataUrl) {
  const img = await image(win, dataUrl, false);
  if (!img) throw new Error('picture');
  const c = win.document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Залежності `shoot` у справжньому кадрі. */
export function browserEnv(win) {
  const sleep = (ms) => new Promise((res) => win.setTimeout(res, ms));
  return {
    win,
    sleep,
    now: () => win.__dcNow(),
    marks: (got) => remark(win, got, win.CommentLayer?._algo?.fingerprint),
    idle: () => sleep(16),
    loads: async (url) => !!(await image(win, url, true)),
    changed: async (a, b) => a !== b && differs(await pixels(win, a), await pixels(win, b)),
    capture: async (box) => {
      win.__dcPause?.();                                             // вузли самого знімка — не зміни сторінки
      try { return await win.CommentLayer._captureRegion(box); } finally { win.__dcResume?.(); }
    },
  };
}

if (typeof window !== 'undefined') startDriver(window, { ready: () => layer(window), run: (job, looked) => shoot(job, { ...browserEnv(window), looked }) });
```

**Edit 24: `app/shot-guard.js`**

Find (exactly once):

```js
 * Два завдання. Не чіпати рамку на екрані: вона того самого походження, тож запис у сховище чи повідомлення каналу дійшли б туди подією, — тому
 * сховища й cookie тут копії в памʼяті, канали німі, звук вимкнений. І щоб два завантаження давали ту саму картинку: `Math.random` із зерном пари, годинник
 * стартує з часу пари й далі йде (обидва значення канвас кладе на сам елемент кадру). Ще памʼятає час останньої зміни DOM (своїм, справжнім годинником). */
```

Replace with:

```js
 * Кадр живе під іншим імʼям того самого сервера (`127.0.0.1`, а оболонка на `localhost`): для браузера це інший сайт, і до сховищ, каналів, воркерів і
 * рамки на екрані він не дістає сам собою. Тут лишилось те, чого інший сайт не дає: копія `document.cookie` (cookie в чужій рамці не працюють),
 * однакові в обох завантаженнях `Math.random` і годинник, нотатки для знімка (що не завантажилось, вид полотен, час останньої зміни DOM, невдалий
 * виклик на `localhost`), вимкнений звук, жодного нового запису в історії. Фокус: корінь інертний, модальний діалог теж, `window.focus` порожній — звичайними
 * викликами сторінка набір не забирає. Це не повна гарантія: вкладена рамка чи скрипт, що знімає `inert`, можуть це обійти, тож остання сітка — в оболонці.
 * Збій тут коштує картки й нічого більше: без `__dcChanged` кадр не знімають.
 * Зерно, годинник і cookie пари канвас кладе в імʼя рамки; охоронець читає його й стирає раніше за будь-який скрипт сторінки. */
```

**Edit 25: `app/shot-guard.js`**

Find (exactly once):

```js
  /** Сховища: копія кожного на його ж обʼєкті з прототипом `Storage` цього вікна; методи прототипу працюють із копією за `this`, тож допоміжні
   *  методи сторінки, `Storage.prototype.setItem.call(localStorage, …)` і підмінений `setItem` поводяться як у браузері. */
  var copies = new WeakMap();
  var shimStorage = function () {
    var proto = w.Storage.prototype;
    var on = function (name, mine) {
      var original = proto[name];
      Object.defineProperty(proto, name, { configurable: true, enumerable: true, writable: true, value: function () {
        var map = copies.get(this);
        return map ? mine(map, arguments) : original.apply(this, arguments);
      } });
    };
    on('getItem', function (m, a) { var k = String(a[0]); return m.has(k) ? m.get(k) : null; });
    on('setItem', function (m, a) { m.set(String(a[0]), String(a[1])); });
    on('removeItem', function (m, a) { m.delete(String(a[0])); });
    on('clear', function (m) { m.clear(); });
    on('key', function (m, a) { var all = Array.from(m.keys()); return a[0] >= 0 && a[0] < all.length ? all[a[0]] : null; });
    var length = Object.getOwnPropertyDescriptor(proto, 'length');
    Object.defineProperty(proto, 'length', { configurable: true, enumerable: true, get: function () {
      var map = copies.get(this);
      return map ? map.size : length.get.call(this);
    } });
  };
  var copy = function (entries) {
    var map = new Map();
    for (var i = 0; entries && i < entries.length; i++) map.set(entries[i][0], entries[i][1]);
    var store = new Proxy(Object.create(w.Storage.prototype), {
      get: function (t, p, self) {
        if (typeof p === 'symbol' || p in t) return Reflect.get(t, p, self);       // методи прототипу (і додані сторінкою) мають перевагу, як у браузера
        return map.has(p) ? map.get(p) : undefined;
      },
      set: function (t, p, v) { if (typeof p !== 'symbol') map.set(p, String(v)); return true; },
      defineProperty: function (t, p, d) { if (typeof p !== 'symbol') map.set(p, String(d.value)); return true; },
      deleteProperty: function (t, p) { map.delete(p); return true; },
      has: function (t, p) { return p in t || map.has(p); },
      ownKeys: function () { return Array.from(map.keys()); },
      getOwnPropertyDescriptor: function (t, p) {
        return map.has(p) ? { value: map.get(p), writable: true, enumerable: true, configurable: true } : undefined;
      },
    });
    copies.set(store, map);
    return store;
  };
  /** `document.cookie` — теж копія (банка спільна з рамкою на екрані): читання з того, що сторінка бачила б, запис, строк, шлях і вилучення міняють лише
   *  її. Підмінено на прототипі цього вікна, тож і позичений сетер пише в копію. `cookieStore` сховано. Не вдалося — кадр не позначається. */
  var shimCookies = function () {
    var proto = w.Document.prototype;
    var real = Object.getOwnPropertyDescriptor(proto, 'cookie');
    var jar = new Map();
    String(snapshot.cookie || '').split(';').forEach(function (part) {
      var at = part.indexOf('='), name = at < 0 ? '' : part.slice(0, at).trim(), value = part.slice(at + 1).trim();
      if (at >= 0 || value) jar.set(name, value);
    });
    var write = function (text) {
      var parts = String(text).split(';'), first = parts.shift(), at = first.indexOf('=');
      var name = at < 0 ? '' : first.slice(0, at).trim(), value = first.slice(at + 1).trim(), attrs = {};
      parts.forEach(function (p) {
        var i = p.indexOf('=');
        attrs[(i < 0 ? p : p.slice(0, i)).trim().toLowerCase()] = i < 0 ? '' : p.slice(i + 1).trim();
      });
      var path = attrs.path, here = String((w.location && w.location.pathname) || '/').replace(/^\/t\/[^/]+/, '');     // шлях рамки на екрані — без префікса задачі
      if (path && path.charAt(0) === '/' && here !== path && here.indexOf(path.replace(/\/?$/, '/')) !== 0) return;  // такого сторінка тут не прочитала б
      var age = attrs['max-age'], gone = age !== undefined && age !== '' ? Number(age) <= 0 : Real.parse(attrs.expires || '') <= clock();
      if (gone) jar.delete(name); else jar.set(name, value);
    };
    Object.defineProperty(proto, 'cookie', { configurable: true, enumerable: true,
      get: function () {
        if (this !== w.document) return real.get.call(this);
        return Array.from(jar, function (c) { return c[0] ? c[0] + '=' + c[1] : c[1]; }).join('; ');
      },
      set: function (v) { if (this !== w.document) real.set.call(this, v); else write(v); } });
    if ('cookieStore' in w) {
      Object.defineProperty(w, 'cookieStore', { configurable: true, get: function () { return undefined; } });
    }
  };
  /* Знімок сховищ і cookie знято ОДИН раз, на відправці, і дано обом кадрам: те, що дизайнер змінив між завантаженнями (позначене завдання, лічильник),
   * не стане «роботою ходу». Справжні сховища кадр не читає взагалі. */
  var snapshot = (w.frameElement && w.frameElement.dcSnapshot) || {};
  try {
    var fakes = [['localStorage', copy(snapshot.local)], ['sessionStorage', copy(snapshot.session)]];
    shimStorage();
    shimCookies();
    fakes.forEach(function (f) { Object.defineProperty(w, f[0], { configurable: true, get: function () { return f[1]; } }); });
    w.BroadcastChannel = function (n) {
      var nothing = function () {};
      return { name: String(n), onmessage: null, onmessageerror: null, postMessage: nothing, close: nothing, addEventListener: nothing, removeEventListener: nothing,
        dispatchEvent: function () { return false; } };
    };
  } catch (e) {
    /* Сховище чи cookie не підмінились: жоден скрипт сторінки не сміє дійти до справжніх. Завантаження спинене, документ порожній, а без
     * `__dcChanged` канвас цей кадр не візьме. */
    try { w.stop(); w.document.documentElement.replaceChildren(); } catch (e2) { /* вікна без цього нема; кадр однаково не візьмуть */ }
    return;
```

Replace with:

```js
  var boot = {};
  try { boot = JSON.parse(w.name) || {}; } catch (e) { /* рамка без імені: значень пари нема */ }
  var named = w.name;
  w.name = '';
  /* Сторінка, що переходить сама на себе (маршрутизатор, `location.replace`), дістає ті самі значення пари: імʼя вертається на час переходу. */
  if (w.addEventListener) w.addEventListener('pagehide', function () { w.name = named; });

  /* Прихована сторінка не забирає набір у видимої (`focus()` з неї діяв і в полі коментатора на екрані; `inert` на самій рамці цього не спиняє):
     корінь інертний ще до її першого скрипта. Модальний діалог виходить з-під інертного кореня, тож стає інертним сам. На малюнок це не впливає. */
  var root = w.document.documentElement;
  if (root) root.inert = true;
  w.focus = function () {};                                                           // `inert` на вікно не діє
  var dialog = w.HTMLDialogElement && w.HTMLDialogElement.prototype;
  if (dialog && dialog.showModal) {
    var show = dialog.showModal;
    dialog.showModal = function () { this.inert = true; return show.apply(this, arguments); };
```

**Edit 26: `app/shot-guard.js`**

Find (exactly once):

```js
  var pair = (w.frameElement && w.frameElement.dataset) || {};
  if (pair.seed) {
    var state = Number(pair.seed) >>> 0;                   // mulberry32
```

Replace with:

```js
  /* `document.cookie` — копія: читання, запис, строк, шлях і вилучення міняють лише її. Підмінено на прототипі цього вікна, тож і позичений сетер пише
   * в копію. */
  var proto = w.Document.prototype, real = Object.getOwnPropertyDescriptor(proto, 'cookie'), jar = new Map();
  String(boot.cookie || '').split(';').forEach(function (part) {
    var at = part.indexOf('='), name = at < 0 ? '' : part.slice(0, at).trim(), value = part.slice(at + 1).trim();
    if (at >= 0 || value) jar.set(name, value);
  });
  var write = function (text) {
    var parts = String(text).split(';'), first = parts.shift(), at = first.indexOf('=');
    var name = at < 0 ? '' : first.slice(0, at).trim(), value = first.slice(at + 1).trim(), attrs = {};
    parts.forEach(function (p) {
      var i = p.indexOf('=');
      attrs[(i < 0 ? p : p.slice(0, i)).trim().toLowerCase()] = i < 0 ? '' : p.slice(i + 1).trim();
    });
    var path = attrs.path, here = String((w.location && w.location.pathname) || '/').replace(/^\/t\/[^/]+/, '');     // шлях рамки на екрані — без префікса задачі
    if (path && path.charAt(0) === '/' && here !== path && here.indexOf(path.replace(/\/?$/, '/')) !== 0) return;  // такого сторінка тут не прочитала б
    var age = attrs['max-age'], gone = age !== undefined && age !== '' ? Number(age) <= 0 : Real.parse(attrs.expires || '') <= clock();
    if (gone) jar.delete(name); else jar.set(name, value);
  };
  Object.defineProperty(proto, 'cookie', { configurable: true, enumerable: true,
    get: function () {
      if (this !== w.document) return real.get.call(this);
      return Array.from(jar, function (c) { return c[0] ? c[0] + '=' + c[1] : c[1]; }).join('; ');
    },
    set: function (v) { if (this !== w.document) real.set.call(this, v); else write(v); } });

  if (boot.seed !== undefined) {
    var state = Number(boot.seed) >>> 0;                   // mulberry32
```

**Edit 27: `app/shot-guard.js`**

Find (exactly once):

```js
  if (pair.at) {
    var shift = Number(pair.at) - realNow();
```

Replace with:

```js
  if (boot.at) {
    var shift = Number(boot.at) - realNow();
```

**Edit 28: `app/shot-guard.js`**

Find (exactly once):

```js
    }
  }

  /* Що завантажилось, а що ні (картинки, стилі, скрипти, шрифти): адреса, що впала лише в одному з двох завантажень, — не робота ходу. */
```

Replace with:

```js
    }
  }

  /* Записи історії цього кадру спільні з оболонкою й лишаються після нього: кожен — зайве натискання «Назад». `pushState` діє як `replaceState`, а
   * перехід, що додав би запис, замінюється таким самим без запису. */
  var H = w.History && w.History.prototype;
  if (H && H.replaceState) H.pushState = H.replaceState;
  if (w.navigation) w.navigation.addEventListener('navigate', function (e) {
    if (e.navigationType !== 'push' || !e.cancelable) return;
    e.preventDefault();
    w.location.replace(e.destination.url);
  });

  /* Під іншим імʼям міняється походження сторінки: виклик її власного бекенду на `localhost` тут не проходить, і обидві картинки показали б помилку,
   * якої дизайнер не бачить. Такий кадр картки не дає. */
  var onLocal = function (url) {
    try { return new w.URL(url, w.document.baseURI).hostname === 'localhost'; } catch (e) { return false; }
  };
  var failed = function () { w.__dcForeign = true; };
  var fetchReal = w.fetch;
  if (fetchReal) w.fetch = function (input) {
    var out = fetchReal.apply(this, arguments);
    if (onLocal(input && input.url !== undefined ? input.url : input)) out.then(null, failed);
    return out;
  };
  var X = w.XMLHttpRequest && w.XMLHttpRequest.prototype, open = X && X.open;
  if (open) X.open = function (method, url) {
    if (onLocal(url)) this.addEventListener('error', failed);
    return open.apply(this, arguments);
  };

  /* Що завантажилось, а що ні (картинки, стилі, скрипти, шрифти): адреса, що впала лише в одному з двох завантажень, — не робота ходу. */
```

**Edit 29: `app/shot-guard.js`**

Find (exactly once):

```js

  var mark = function () { w.__dcChanged = realNow(); };
  mark();
  var watcher = new w.MutationObserver(mark);
  var watch = function () { watcher.observe(w.document, { subtree: true, childList: true, attributes: true, characterData: true }); };
  watch();
  /* Знімок сам додає й прибирає вузли (html2canvas): на його час спостереження вимкнене. Зміни сторінки під час знімка ловить другий знімок. */
  w.__dcPause = function () { if (watcher.takeRecords().length) mark(); watcher.disconnect(); };
  w.__dcResume = watch;
  var P = w.HTMLMediaElement && w.HTMLMediaElement.prototype, play = P && P.play;
```

Replace with:

```js

  var P = w.HTMLMediaElement && w.HTMLMediaElement.prototype, play = P && P.play;
```

**Edit 30: `app/shot-guard.js`**

Find (exactly once):

```js
  if (w.speechSynthesis) w.speechSynthesis.speak = function () {};
})(window);
```

Replace with:

```js
  if (w.speechSynthesis) w.speechSynthesis.speak = function () {};

  w.__dcNow = realNow;                                                                // водій міряє тишу сторінки тим самим годинником
  var mark = function () { w.__dcChanged = realNow(); };
  mark();                                                                             // останнім: кадр із наполовину поставленим охоронцем не знімають
  var watcher = new w.MutationObserver(mark);
  var watch = function () { watcher.observe(w.document, { subtree: true, childList: true, attributes: true, characterData: true }); };
  watch();
  /* Знімок сам додає й прибирає вузли (html2canvas): на його час спостереження вимкнене. Та сторінка тим часом живе (ремонт знімка пускає її
     між картинками), тож після знімка весь документ порівнюється з тим, яким був (клас на `html`, стиль у `head` — теж): свої вузли знімок уже прибрав,
     різниця — зміна сторінки. */
  var held = null;
  var html = function () { return w.document.documentElement ? w.document.documentElement.outerHTML : ''; };
  w.__dcPause = function () { if (watcher.takeRecords().length) mark(); watcher.disconnect(); held = html(); };
  w.__dcResume = function () { if (held !== null && html() !== held) mark(); held = null; watch(); };
})(window);
```

Create `app/shot-room.html`:

```
<!doctype html>
<meta charset="utf-8">
<title>Deai</title>
<script type="module" src="shot-room.js"></script>
```

Create `app/shot-room.js`:

```js
/* Кімната прихованого кадру (C2): наша порожня сторінка на ІНШОМУ імені сервера (`127.0.0.1`), без жодного скрипта макета. Сховище цього імені під
 * оболонкою на `localhost` — окреме: кімната стирає його дочиста й кладе туди знімок пари, а після знімка стирає знову. Знімок приходить
 * повідомленням і ніколи не йде через сервер, адресу чи журнал.
 * Стирається ЛИШЕ своє. Без розділення сховищ це імʼя — сховище канваса, який хтось відкривав на `127.0.0.1`, тож кімната тримає в ньому власну
 * мітку (порожню базу: `localStorage.clear()` макета її не чіпає). Є що завгодно, а мітки нема, — не чіпає нічого. */

export const ROOM_MARK = 'dc-shot-room';

const done = (request) => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

/** Приватна файлова система цього імені; `null` — браузер її не дає, тоді й сторінка в ній нічого не лишила. */
const files = async (win) => { try { return await win.navigator.storage.getDirectory(); } catch { return null; } };
async function names(dir) {
  const out = [];
  if (dir) for await (const name of dir.keys()) out.push(name);
  return out;
}

/** Чи це сховище кімнати: мітка є — так; порожньо — стає ним (мітка ставиться ДО знімка); інакше чуже. */
async function ours(win) {
  const dbs = await win.indexedDB.databases();
  if (dbs.some((db) => db.name === ROOM_MARK)) return true;
  if (dbs.length || win.localStorage.length || win.sessionStorage.length || (await win.caches.keys()).length
    || (await win.navigator.serviceWorker.getRegistrations()).length || (await names(await files(win))).length) return false;
  (await done(win.indexedDB.open(ROOM_MARK))).close();
  return true;
}

/** Стерти все, що це імʼя зберігає (крім мітки), і покласти знімок; `false` — сховище чуже, нічого не зачеплено. Базу, яку ще тримає чужий документ,
 *  чекаємо: межу часу ставить той, хто кличе. */
export async function fill(win, { local = [], session = [] }) {
  if (!(await ours(win))) return false;
  win.localStorage.clear();
  win.sessionStorage.clear();
  for (const db of await win.indexedDB.databases()) if (db.name !== ROOM_MARK) await done(win.indexedDB.deleteDatabase(db.name));
  for (const key of await win.caches.keys()) await win.caches.delete(key);
  for (const registration of await win.navigator.serviceWorker.getRegistrations()) await registration.unregister();
  const dir = await files(win);
  for (const name of await names(dir)) await dir.removeEntry(name, { recursive: true });
  for (const [k, v] of local) win.localStorage.setItem(k, v);
  for (const [k, v] of session) win.sessionStorage.setItem(k, v);
  return true;
}

/** Слухає лише свою батьківську сторінку й лише з точного походження оболонки; відкрита верхньою сторінкою — не робить нічого. */
export function startRoom(win) {
  if (win.parent === win) return;
  const shell = `http://localhost:${win.location.port}`;
  win.addEventListener('message', async (e) => {
    if (e.source !== win.parent || e.origin !== shell || e.data?.dc !== 'fill') return;
    let reply = { ok: true };
    try { if (!(await fill(win, e.data))) reply = { ok: false, foreign: true }; } catch { reply = { ok: false }; }
    win.parent.postMessage({ dc: 'filled', nonce: e.data.nonce, ...reply }, shell);
  });
  win.parent.postMessage({ dc: 'room' }, shell);
}

if (typeof window !== 'undefined') startRoom(window);
```

**Edit 31: `app/templates/agents.md`**

Find (exactly once):

```markdown
The canvas runs on this computer at `http://127.0.0.1:8765` (the interface is at `/app/`). If the canvas runs on another
port, use the address shown in the designer's browser instead of `8765` in every URL below. Before your first canvas call
in a session, run `curl -sG http://127.0.0.1:8765/api/agent-guide --data-urlencode "path=$PWD" -d have={guide}` (in
Windows PowerShell write `curl.exe`). It says whether this guide is current and gives the live state: Deai version, the
space and its id, the current task, enabled modules. When this file is out of date it also gives the current guide:
follow that one. If it names no space, you are outside the space folder: `GET /api/spaces` lists the spaces with their
`path`; repeat the check with `-d space=<space-id>` instead of `path` (a 404 `unknown-space` is a wrong id). Any other
404 on this check means the canvas is older than this file: ask the designer to update Deai Canvas. If the canvas is not
running, ask the designer to start it (`python3 <deai>/app/serve.py`); `<deai>` is the installation folder: the check
prints `<deai>/docs/agents`, and `GET /api/agents-md?space=<space-id>` answers it in `paths.deai`. Some agents get a
short canvas state (it starts with `Deai canvas, live`) with every prompt or at the start of a session. Without it in
this session, call the `deai` tool `state` at the start and before you act on the canvas (no tools:
```

Replace with:

```markdown
The canvas runs on this computer at `http://127.0.0.1:8765` for your calls; the link for the designer is
`http://localhost:8765/app/`. If the canvas runs on another port, use the port of the address shown in the designer's browser
instead of `8765` in every URL below. Before your first canvas call in a session, run
`curl -sG http://127.0.0.1:8765/api/agent-guide --data-urlencode "path=$PWD" -d have={guide}` (in Windows PowerShell write
`curl.exe`). It says whether this guide is current and gives the live state: Deai version, the space and its id, the current task,
enabled modules. When this file is out of date it also gives the current guide: follow that one. If it names no space, you are
outside the space folder: `GET /api/spaces` lists the spaces with their `path`; repeat the check with `-d space=<space-id>`
instead of `path` (a 404 `unknown-space` is a wrong id). Any other 404 on this check means the canvas is older than this file: ask
the designer to update Deai Canvas. If the canvas is not running, ask the designer to start it (`python3 <deai>/app/serve.py`);
`<deai>` is the installation folder: the check prints `<deai>/docs/agents`, and `GET /api/agents-md?space=<space-id>` answers it
in `paths.deai`. Some agents get a short canvas state (it starts with `Deai canvas, live`) with every prompt or at the start of a
session. Without it in this session, call the `deai` tool `state` at the start and before you act on the canvas (no tools:
```

**Edit 32: `bin/state.py`**

Find (exactly once):

```python
        line += (f'\n  коментувати — у канвасі: http://127.0.0.1:{port}/app/ (вікно поточної '
```

Replace with:

```python
        line += (f'\n  коментувати — у канвасі: http://localhost:{port}/app/ (вікно поточної '
```

- [ ] **Step 4: green** (recorded). `shot-guard` 18, `shot-driver` 17, `shot-room` 7; `test_agent_http` 99, `test_state` 56.
- [ ] **Step 5: mutation rows** (80): `c2-mute c2-mute-event c2-seed c2-clock c2-clock-proto c2-clock-runs c2-mark-real c2-real-clock c2-pause c2-pause-keep c2-cookie-write c2-cookie-clock c2-cookie-age c2-cookie-path c2-res-fail c2-res-css c2-boot-clear c2-push c2-navigate c2-foreign-fetch c2-foreign-xhr c2-guard-flag c2-driver-tag c2-framers-shot c2-framers-room c2-framers-origin c2-link c2-room-top c2-room-origin c2-room-source c2-room-local c2-room-session c2-room-db c2-room-cache c2-room-worker c2-room-ok c2-look c2-theme c2-size c2-recheck c2-agree c2-again c2-life-capture c2-blocked c2-foreign c2-flaky c2-differ c2-real-time c2-awake c2-drv-top c2-drv-origin c2-drv-source c2-drv-once c2-drv-ready c2-offscreen c2-remark c2-remark-level c2-anchor-wait c2-name-back c2-changed-under c2-held c2-room-foreign c2-room-mark c2-room-spare c2-room-says c2-root-inert c2-root-modal c2-room-files c2-room-files-foreign c2-looked c2-looked-post c2-focus c2-trusted c2-outer c2-awake-start c2-awake-stop c2-awake-timer c2-awake-loop c2-frame-src c2-object-src`
- [ ] **Step 6: commit**

```bash
git add -- SETUP.md app/serve.py app/shot-driver.js app/shot-guard.js app/shot-room.html app/shot-room.js app/templates/agents.md bin/state.py tests/shot-driver.test.mjs tests/shot-guard.test.mjs tests/shot-room.test.mjs tests/test_agent_http.py tests/test_agents_md.py tests/test_setup_md.py tests/test_state.py
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): the hidden frame of a turn picture is another site" -m "Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>" -- SETUP.md app/serve.py app/shot-driver.js app/shot-guard.js app/shot-room.html app/shot-room.js app/templates/agents.md bin/state.py tests/shot-driver.test.mjs tests/shot-guard.test.mjs tests/shot-room.test.mjs tests/test_agent_http.py tests/test_agents_md.py tests/test_setup_md.py tests/test_state.py
```

## Built otherwise: Task 4 (up to `71184e5b`)

The text and blocks of Task 4 below are what it was built from. Where they differ from this list, the list and the code are right.

**The net (`watchFocus` in `app/turn-shot-frames.js`)**
- **One watch for the whole picture** (`4a1a1c4f`), not one for the page frame: from before the first room frame until 500 ms after the last frame; the next picture takes the same watch. Why: the focus was once seen
  to leave the mockup while a room frame was loading, with no net standing (all letters lost, cause not known).
- **What a catch does depends on who is there** (`4a1a1c4f`): a live page frame: frame removed, focus back, card lost, page blamed; up to 500 ms after it: focus back, a guess against the page, the picture stays;
  a room only: focus back, nobody blamed, the picture goes on. It catches again after a catch.
- **A gesture excuses** (`56856748`, `4a1a1c4f`, `e0f9d08d`) when it is at most 250 ms old **or newer than the previous look** (a click while the thread hung was undone, and the typing landed in the chat). A `pointerdown`
  in a visible frame excuses a move into a frame, not a fall to the shell's `body`, and cancels an earlier shell gesture for that. Space outside a text field is a gesture.
- **A click whose focus reached the frame is the place to return to** at once, without waiting for the next look (`4a1a1c4f`).
- **Not judged** (`667f681f`, `1ab82d06`, `e0f9d08d`): a move into a frame whose document cannot be read (a module panel); a click into an embed; a visible page that is loading or younger than 2 s and focuses something of its
  own (its `body` focused is still judged: `parent.frames[0].focus()`).
- **A guess and a certainty** (`667f681f`): focus in a hidden frame lists the page at once; the other two only the second time in the window.
- **No count of returns** (`4a1a1c4f` had three, `60d71b1e` and `e0f9d08d` removed them): a focus that could not be given back makes the watch forget the place, so nothing repeats.
- Gestures are heard on the window in the capture phase; listeners are keyed by the document, so a reloaded frame gets them again (`667f681f`).

**The pair**
- **«Before» starts after the reply to the send** (`e8745fd6`), which says whether the turn already has a pair; with no reply in 10 s it starts anyway. Why: ten sends into one queued turn take one picture, not ten.
- **The first stored «before» stays** (`667f681f`): the server refuses another with `stale`, also from a second window; that window's pair drops.
- **The stamp belongs to the look that is stored** (`667f681f`): the driver posts `looked` after every look that differs, and the shell keeps the answer to the last one.
- **No answer is no strike** (`e8745fd6`): to the stamp, the journal or the stored «before»; the pair goes to the back and its age ends it. **A 4xx answer to the stamp ends the pair** (`bc6df4b7`): the iteration or task is gone.
- **One picture row per turn** (`e8745fd6`): with the row in the journal the server refuses `after` as well.
- **The total of pins comes from the server** (`e8745fd6`): it knows what was merged from any window.
- **A turn gone from the store answers `not-found`** (`e8745fd6`): cancelled in another window, the pair and its snapshot go at once.
- **The conversation is the one the turn has now** (`71184e5b`): stamps are read and the card is written there, also when a message from another window moved the queued turn.

## Task 4: The window takes the two pictures

**Dedicated reviewer:** yes. **What the designer gets:** pairs are stored; no card yet.

**Design.** `app/turn-shot.js` owns when and what to take, with everything injected (page, frames, stamp, journal, post, storage, clock).
`app/turn-shot-frames.js` is the browser half: the lock over the three frames, the room, the frame with the page, the messages (accepted only from that frame, from
the other name, with the nonce), the check that the picture decodes, the note about a filled room. `app/shot-wire.js` checks type, size and shape of all that comes out of a frame; the
marks are passed through as plain data, not read. The controller calls the shell at one point, next to `send` (never awaited); the shell ticks every 2 s and takes at
most one «after» per tick. Marks of the pins are taken at send from the visible page with `marksOf`: started at once, never awaited by
«send», the element references kept only until they are done. `too-big` (or a failure) means no card. The layer gets `_captureRegion(box)`.

**When the stamp is asked.** The driver says `looked` after its first look; `take` passes it to `looked()` and the shell asks the stamp then, for «before» and
for «after». The short turn gets its card.

**One «before», no retake.** A failed or stale «before» drops the pair; a queued turn whose start stamp differs from the one of the picture is dropped; `tick`
only learns the stamps and takes «after». Gone with it (tests and rows): «готове «стало» — раніше за перезнімання», «перезнімання «було» ходу з черги»,
«черга: «було» перезнімається»; rows `c2-early`, `c2-retake`, `c2-snap-retake`, `c2-ready-first`, `c2-merged-off`, `c2-merged`; `shellWindow` of the controller.

**The net under the focus** (`watchFocus`). The root `inert` of the hidden page is not enough: `parent.focus()`, `parent.frames[i].focus()` and a nested frame
still move the focus. While a hidden frame **of a page** lives (never for the room) the shell polls every 10 ms; events alone lost 12 to 19 letters of 30 in the
trial, the poll 0 to 1. A theft is one of three things:
1. the focus is in the hidden frame;
2. it was in a visible frame that is still in the document and has not reloaded, and now it is on `body`;
3. it was on an element of the shell that is still there, and now it is in a visible frame.

2 and 3 only without a gesture in the last 250 ms (`pointerdown`, Tab, Enter, Escape, a key with a modifier), heard in the shell and in the documents of its
frames; a reloaded frame gets the listeners in the same tick. A move to a certain element of the shell, a repaint that removes the focused one, a reload and
another application in front are no theft. On a theft the frame is removed, the focus goes back (into open shadow roots too: the composer of the commenter lives
in one, which the trial did not have), there is no card, and no picture of that page (address without state and seed) any more in this window: the answer is
`focus`, listed in `NEVER`. `keepFocus` of the previous text, which gave the focus back and let the frame live, is gone.

**Left for later (backlog).** The «after» of one turn and the «before» of the queued one are the same page at the same moment: one frame could answer both with the
same pair of seed and time, and a turn in a queue would get its card.

**The room first, always.** The page is loaded only after `filled` with `ok: true` and the right nonce: never after a time-out, an error, `foreign` or another
answer. One hidden load without the room leaves the page's data in an empty storage without the mark, and that profile never gets a card again.

**The server takes a late «before»** (`app/agent_hub.py`, `picture`). The refusal after the end of the turn was its only guard while the shell had no stamp of
its own; now the proof is `got['before'] == start` in the «after» branch. «Before» is accepted while the turn has no `picture` row; with a row it stays `stale`.
An ended turn with a stored «before» and no row yet stays in `_pending` (the last 8 such turns), so pruning cannot take its file between the two posts.
The test `test_before_is_taken_while_the_turn_runs_and_never_after_it_ended_or_got_its_row` said the opposite: it is now
`test_before_is_taken_until_the_turn_has_its_row`. `test_the_route_hands_the_fields_to_the_hub` asserted 409 for that post: it asserts 200 now.

**A storage that is not ours.** `foreign` from the room means no card for this pair; the frame with the page is not opened. A canvas that is itself opened on
`127.0.0.1` deletes the room's mark: with partitioning off this is the same storage, and from then on it is not the room's alone.

**`marksOf` starts with a turn of the page** (`app/turn-picture.js` changes in this task): the first chain, too, is taken after `await turn()`, so the click on
«send» shows its effect first and never pays the budget. The elements are still the ones given at send.

**The capture lets the page run.** `repairClone` yields between pictures (and gets the area of the region, so that it spends its time only on what is in the
picture), so: the driver's frame loop and timer run until the capture has returned; the guard stops watching for the time of the capture and compares `body` after
it with what it was; a look during which the page changed does not count.

**The two captures share one function.** `_rasterize(h2c, node, under, options, skip, clonedRoot)` holds what the pin and the region must do the same way: the
ground, the freeze of the live page, in the clone the values first, the colours after and then `repairClone` (object-fit, masks, shadow roots: the one place where
`onclone` awaits), the marks gone right after the synchronous clone, one 8 s limit. The pin keeps its box rules in `clonedRoot`.

**One moment in the hidden frame.** `holdEndless` pauses every endless animation at `HELD_MS` and finishes every finite `element.animate()` that the page has not
paused. Finite CSS animations need nothing. What the page has paused and what runs on a scroll timeline stays.

- [ ] **Step 1: tests**

**Edit 1: `commenter/test/shot-page.test.mjs`**

Find (exactly once):

```js
test("у прихованому кадрі кожна анімація без кінця стає на паузу в ту саму мить; скінченні не чіпаються", () => {
  const anim = (iterations) => ({ paused: 0, currentTime: 5, pause() { this.paused += 1; }, effect: { getComputedTiming: () => ({ iterations }) } });
  const endless = anim(Infinity), once = anim(1);
  holdEndless({ getAnimations: () => [endless, once] });
  assert.deepEqual([endless.paused, endless.currentTime, once.paused, once.currentTime], [1, HELD_MS, 0, 5]);
```

Replace with:

```js
test("у прихованому кадрі обидва завантаження показують ту саму мить: без кінця — пауза, скінченна element.animate() — кінець; решту не чіпаємо", () => {
  const timeline = {};
  const anim = (iterations, more = {}) => ({ paused: 0, finished: 0, currentTime: 5, timeline, playState: "running",
    pause() { this.paused += 1; }, finish() { this.finished += 1; }, effect: { getComputedTiming: () => ({ iterations }) }, ...more });
  const endless = anim(Infinity), script = anim(1), css = anim(1, { animationName: "in" }), move = anim(1, { transitionProperty: "opacity" });
  const stopped = anim(1, { playState: "paused" }), scrolled = anim(1, { timeline: {} });
  const stuck = anim(1, { finish() { throw new Error("rate 0"); } }), after = anim(1);
  holdEndless({ timeline, getAnimations: () => [endless, script, css, move, stopped, scrolled, stuck, after] });
  assert.deepEqual([endless.paused, endless.currentTime, endless.finished], [1, HELD_MS, 0]);
  assert.deepEqual([script, css, move, stopped, scrolled, after].map((a) => a.finished), [1, 0, 0, 0, 0, 1]);
  assert.deepEqual([script.paused, script.currentTime], [0, 5]);
```

**Edit 2: `commenter/test/shot-wiring.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual([sheets[0].width, sheets[0].height, img.src.startsWith("data:")], [200, 80, true]);
});

```

Replace with:

```js
  assert.deepEqual([sheets[0].width, sheets[0].height, img.src.startsWith("data:")], [200, 80, true]);
});

/** Сторінка прихованого кадру: темна схема, пульс і вхід через `element.animate()` на блоці, свій шар поверх. */
function frameScene({ fails = false } = {}) {
  const html = el({ backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", colorScheme: "light dark" });
  const body = el({ backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none" }, { parentElement: html });
  const block = el({ animationName: "pulse", animationIterationCount: "infinite", getPropertyValue: () => "oklch(0.7 0.1 200)" }, { parentElement: body });
  const seen = { paused: 0, finished: 0 };
  const pulse = { animationName: "pulse", playState: "running", timeline: document.timeline, pause() { seen.paused += 1; },
    effect: { target: block, getComputedTiming: () => ({ iterations: Infinity }), getKeyframes: () => [{ offset: 0, color: "red" }] } };
  const entrance = { playState: "running", timeline: document.timeline, finish() { seen.finished += 1; },
    effect: { target: block, getComputedTiming: () => ({ iterations: 1 }), getKeyframes: () => [{ offset: 0, opacity: "0" }] } };
  animations.length = 0;
  animations.push(pulse, entrance);
  document.body = body; document.documentElement = html;
  window.matchMedia = () => ({ matches: true });
  window.html2canvas = (node, options) => {
    if (fails) throw new Error("boom");
    seen.node = node; seen.options = options; seen.held = [pulse.currentTime, seen.paused, seen.finished];
    seen.skips = ["data-comment-layer", "data-canvas-inspector", "class"].map((name) => options.ignoreElements({ hasAttribute: (a) => a === name }));
    const read = (n) => ({ getPropertyValue: (p) => n.set[p] || "" });
    const clone = el({}), cloneBody = el({});
    cloneBody.getElementsByTagName = () => { seen.repaired = (seen.repaired || 0) + 1; return []; };
    const doc = { createElement: () => ({}), head: { appendChild() {} }, documentElement: clone, body: cloneBody, defaultView: { getComputedStyle: read },
      querySelector: () => cloneBody, querySelectorAll: () => [] };
    return new Promise((resolve) => { seen.finish = () => { options.onclone(doc, clone); seen.clone = cloneBody.set; resolve(canvasEl()); }; });
  };
  return { html, block, seen };
}
const restore = () => { delete document.body; delete document.documentElement; window.matchMedia = () => ({ matches: false }); };

test("знімок ділянки: той самий порядок, що й у піна; темне полотно; анімації прихованого кадру стоять в одній миті", async () => {
  const { html, block, seen } = frameScene();
  const shot = layer()._captureRegion({ x: 10, y: 20, w: 300, h: 200 });
  await settle();
  assert.equal(seen.node, html);
  assert.deepEqual([seen.options.x, seen.options.y, seen.options.width, seen.options.height], [10, 20, 300, 200]);
  assert.equal(seen.options.backgroundColor, "rgb(18, 18, 18)");
  assert.deepEqual(seen.held, [1000, 1, 1], "пульс на паузі в спільній миті, вхід доведено до кінця ще до знімка");
  assert.deepEqual(seen.skips, [true, true, false]);
  assert.deepEqual(Object.keys(block.attrs), [], "мітки з живої сторінки знято одразу після клону");
  seen.finish();
  assert.deepEqual(await shot, { full: "data:image/jpeg;base64,eA==" });
  assert.equal(seen.repaired, 2, "вузли клона обходять двічі: нормалізація кольорів і ремонт — він і в знімку ділянки");
  assert.equal(seen.clone["animation-name"], "none");
  assert.equal(seen.clone.color, "rgba(1, 2, 3, 1)", "oklch з анімації переписано");
  restore();
});

test("знімок ділянки без бібліотеки чи з кинутою бібліотекою каже, чому картинки нема, і міток не лишає", async () => {
  const bad = frameScene({ fails: true });
  assert.deepEqual(await layer()._captureRegion({ x: 0, y: 0, w: 10, h: 10 }), { miss: "render" });
  assert.deepEqual(Object.keys(bad.block.attrs), []);
  const none = Object.assign(layer(), { _shotLib: async () => null });
  assert.deepEqual(await none._captureRegion({ x: 0, y: 0, w: 10, h: 10 }), { miss: "no-lib" });
  restore();
});

test("знімок ділянки каже ремонтові ділянку: картинку поза нею не чіпають", async () => {
  const { seen } = frameScene();
  const outside = Object.assign(el({}), { tagName: "IMG", getBoundingClientRect: () => ({ left: 900, top: 900, width: 10, height: 10 }) });
  const real = window.html2canvas;
  window.html2canvas = (node, options) => real(node, { ...options, onclone: (doc, clone) => {
    doc.body.getElementsByTagName = () => [outside];
    const read = doc.defaultView.getComputedStyle;
    doc.defaultView = { scrollX: 0, scrollY: 0, getComputedStyle: (n) => Object.assign(read(n), n === outside ? { objectFit: "cover" } : {}),
      Image: function () { seen.probed = true; this.decode = async () => {}; } };
    return options.onclone(doc, clone);
  } });
  const shot = layer()._captureRegion({ x: 10, y: 20, w: 300, h: 200 });
  await settle();
  seen.finish();
  await shot;
  assert.equal(seen.probed, undefined);
  restore();
});

```

Create `tests/shot-wire.test.mjs`:

```js
/* Що з відповіді прихованого кадру оболонка бере (C2): у ньому виконується сторінка макета. */
import assert from "node:assert/strict";
import test from "node:test";

import { FULL_MAX, NEVER, RETRY, cleanShot } from "../app/shot-wire.js";

const mark = { tag: "button", stableId: null, ids: 0, text: "buy", path: ["button"], ctx: "", twins: 1, exact: 1 };
const shot = (more = {}) => ({ dc: "shot", full: "data:image/jpeg;base64,AAAA", box: { x: 0, y: 1.5, w: 10, h: 10 }, selector: "body > button",
  resources: { "http://c/a.png": true }, rel: [{ level: 0, dx: -16, dy: -16 }], chain: [{ mark }], inside: 1, extra: "<script>", ...more });

test("«було» несе якір, «стало» — ні; зайве відкидається", () => {
  const before = cleanShot(shot(), "before");
  assert.deepEqual(Object.keys(before), ["full", "box", "selector", "resources", "rel", "chain", "inside"]);
  assert.deepEqual([before.chain, before.rel, before.box.y], [[{ mark }], [{ level: 0, dx: -16, dy: -16 }], 1.5]);
  assert.deepEqual(Object.keys(cleanShot(shot(), "after")), ["full", "box", "selector", "resources"]);
});

test("відомий код проходить, невідомий чи чуже повідомлення — `capture`", () => {
  for (const code of [...NEVER, ...RETRY]) assert.deepEqual(cleanShot({ dc: "miss", code }, "before"), { miss: code });
  for (const data of [null, "shot", { dc: "miss", code: "evil" }, { dc: "x" }]) assert.deepEqual(cleanShot(data, "before"), { miss: "capture" });
  assert.ok(RETRY.every((c) => !NEVER.includes(c)));
});

test("мітки проходять простими даними з усіма своїми полями, і лише в `mark`", () => {
  const got = cleanShot(shot({ chain: [{ mark: { ...mark, known: ["a"] }, el: "x" }] }), "before");
  assert.deepEqual(got.chain, [{ mark: { ...mark, known: ["a"] } }]);
});

test("тип, розмір і вигляд кожного поля", () => {
  const bad = [
    { full: "data:text/html,x" }, { full: 5 }, { full: "data:image/jpeg;base64," + "A".repeat(FULL_MAX) }, { box: null }, { box: { x: -1, y: 0, w: 1, h: 1 } },
    { box: { x: 0, y: 0, w: "1", h: 1 } }, { box: { x: 0, y: 0, w: Infinity, h: 1 } }, { selector: "a".repeat(501) }, { resources: { a: "yes" } },
    { resources: Object.fromEntries(Array.from({ length: 2001 }, (_, i) => [`u${i}`, true])) }, { rel: null }, { rel: [{ level: -1, dx: 0, dy: 0 }] },
    { chain: [{}] }, { chain: [{ mark: "x" }] }, { chain: "x" },
    { chain: Array.from({ length: 17 }, () => ({ mark })) }, { chain: [{ mark: { ...mark, text: "a".repeat(1_000_000) } }] }, { inside: 1.5 },
  ];
  for (const more of bad) assert.deepEqual(cleanShot(shot(more), "before"), { miss: "capture" }, JSON.stringify(more).slice(0, 80));
});
```

**Edit 3: `tests/test_agent_pictures.py`**

Find (exactly once):

```python

    def test_a_turn_that_changed_nothing_in_the_iteration_makes_no_card(self):
```

Replace with:

```python

    def test_a_late_before_is_stored_and_the_stamps_still_decide_about_the_card(self):
        hub, cid, tid = self.turn()
        self.assertEqual(hub.picture('s', 't', cid, tid, 'before', url()), {'stored': True})
        self.refused('stale', cid, tid, 'after', url(), dict(self.META, before=2.5))
        self.assertEqual(hub.picture('s', 't', cid, tid, 'after', url(), self.META), {'stored': True})
        self.assertEqual(len(self.rows(hub, cid)), 1)
        self.refused('stale', cid, tid, 'before', url())

    def test_an_ended_turn_with_a_before_and_no_row_yet_stays_pending_for_pruning(self):
        hub, cid, tid = self.turn()
        hub.picture('s', 't', cid, tid, 'before', url())
        later = hub.send('s', 't', 'more')
        self.assertTrue(self.finished('s', 't', later['id']))
        task_dir = self.host.task_dir('s', 't')
        self.assertIn(tid, hub._pending(task_dir))
        hub.picture('s', 't', cid, tid, 'after', url(), self.META)
        self.assertNotIn(tid, hub._pending(task_dir))

    def test_a_turn_that_changed_nothing_in_the_iteration_makes_no_card(self):
```

**Edit 4: `tests/test_agent_pictures.py`**

Find (exactly once):

```python
    def test_before_is_taken_while_the_turn_runs_and_never_after_it_ended_or_got_its_row(self):
```

Replace with:

```python
    def test_before_is_taken_until_the_turn_has_its_row(self):
```

**Edit 5: `tests/test_agent_pictures.py`**

Find (exactly once):

```python
        self.refused('stale', cid, t['id'], 'before', url(JPEG + b'new'))
        hub.journal.append(cid, {'type': 'picture', 'turn': t['id']})
```

Replace with:

```python
        self.assertEqual(hub.picture('s', 't', cid, t['id'], 'before', url(JPEG + b'new')), {'stored': True})   # кінець ходу не перешкода
        hub.journal.append(cid, {'type': 'picture', 'turn': t['id']})
        self.refused('stale', cid, t['id'], 'before', url(JPEG + b'late'))
```

**Edit 6: `tests/test_agent_pictures.py`**

Find (exactly once):

```python
        self.assertEqual(agent_routes.post(hub, None, 's', 't', 'picture', body)[0], 409)         # хід уже скінчився
        self.held(tid)
```

Replace with:

```python
        self.assertEqual(agent_routes.post(hub, None, 's', 't', 'picture', body)[0], 200)         # «було» скінченого ходу без рядка `picture` беруть
```

**Edit 7: `tests/turn-picture.test.mjs`**

Find (exactly once):

```js
  assert.deepEqual([got.why, got.chains.length, turns], ["", 2, 1]);
```

Replace with:

```js
  assert.deepEqual([got.why, got.chains.length, turns], ["", 2, 2]);
```

**Edit 8: `tests/turn-picture.test.mjs`**

Find (exactly once):

```js
  assert.equal(tasks, 2);
```

Replace with:

```js
  assert.equal(tasks, 3);
```

**Edit 9: `tests/turn-picture.test.mjs`**

Find (exactly once):

```js
  assert.equal(found(big({ class: "card", href: "/a" }, "i")), null, "дочірні теги");
});

```

Replace with:

```js
  assert.equal(found(big({ class: "card", href: "/a" }, "i")), null, "дочірні теги");
});

test("мітки починаються з ходу сторінки: у самому виклику не читається нічого", async () => {
  const body = el("body", {}, el("button", {}, "Buy"));
  let read = 0;
  const fp = fingerprint(tagPath);
  const pending = marksOf([body.children[0]], page(body), (n, r) => { read += 1; return fp(n, r); });
  assert.equal(read, 0);
  assert.equal((await pending).chains.length, 1);
});

```

Create `tests/turn-shot-frames.test.mjs`:

```js
/* Приховані кадри з боку оболонки (C2): замок на всі три кадри, стирання після будь-якого кінця, повернення фокуса, перевірка картинки. */
import assert from "node:assert/strict";
import test from "node:test";

import { GESTURE_MS, LOCK, createShotFrames, watchFocus } from "../app/turn-shot-frames.js";
import { ROOM_MARK } from "../app/shot-room.js";
import { NEVER } from "../app/shot-wire.js";

const FULL = "data:image/jpeg;base64,AAAA";
const emitter = () => {
  const on = {};
  return {
    on,
    addEventListener(t, f) { (on[t] ||= new Set()).add(f); },
    removeEventListener(t, f) { on[t]?.delete(f); },
    fire(t, e = {}) { for (const f of [...(on[t] || [])]) f(e); },
  };
};

/** Оболонка з рамками. `page(frame, message, say)` грає сторінку кадру; `room` — кімнату. Усе, що сталось, — у `log`. */
function world({ host = "localhost", page, room, decodes = true, held = false, stored = {}, timers } = {}) {
  const log = [], frames = [];
  const win = emitter();
  win.indexedDB = { deleteDatabase: (name) => log.push(`drop:${name}`) };
  const store = new Map(Object.entries(stored));
  const document = Object.assign(emitter(), {
    hasFocus: () => true,
    querySelectorAll: () => [],
    activeElement: null,
    body: { appendChild(el) { frames.push(el); log.push(`open:${el.src}`); queueMicrotask(() => { el.fire("load"); start(el); }); } },
    createElement: () => {
      const el = Object.assign(emitter(), { attrs: {}, dataset: {}, style: {}, setAttribute(k, v) { this.attrs[k] = v; }, blur() {}, remove() { log.push(`close:${this.src}`); } });
      el.contentWindow = { postMessage: (data, origin) => { el.sent = [data, origin]; log.push(`say:${data.dc}`); queueMicrotask(() => answer(el, data)); } };
      return el;
    },
  });
  const say = (el, data, { origin = "http://127.0.0.1:8766", source = el.contentWindow } = {}) => win.fire("message", { data, origin, source });
  const isRoom = (el) => el.src.endsWith("shot-room.html");
  const start = (el) => say(el, { dc: isRoom(el) ? "room" : "ready" });
  const filled = (el, m) => say(el, { dc: "filled", nonce: m.nonce, ok: true });
  const shot = (el, m) => say(el, { dc: "shot", nonce: m.nonce, full: FULL, box: { x: 0, y: 0, w: 1, h: 1 }, selector: "", resources: {}, rel: [], chain: [], inside: 0 });
  const answer = (el, data) => (isRoom(el) ? (room || filled) : (page || shot))(el, data, say);
  let ids = 0, queue = Promise.resolve();
  const locks = {
    request: (name, { signal }, job) => {
      log.push(`lock:${name}`);
      if (held) return new Promise((_, no) => {
        const alive = setInterval(() => {}, 10);                       // таймер `AbortSignal.timeout` сам процес не тримає
        signal.addEventListener("abort", () => { clearInterval(alive); no(new Error("abort")); });
      });
      const out = queue.then(job).finally(() => log.push("unlock"));
      queue = out.catch(() => {});
      return out;
    },
  };
  Object.assign(win, { document, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, location: { hostname: host, port: "8766" }, navigator: {}, setTimeout, clearTimeout, setInterval, clearInterval, performance, AbortSignal, ...timers,
    Image: class { get naturalWidth() { return 1; } async decode() { if (!decodes) throw new Error("bad"); } } });
  const api = createShotFrames({ win, locks, nonce: () => `n${++ids}`, lockMs: held ? 30 : undefined });
  return { api, log, frames, win, document, store };
}
const ARGS = { path: "/t/a/commented?bare=1&shot=1", width: 1000, height: 700, boot: { seed: 7, at: 5, cookie: "a=1" },
  snapshot: { local: [["k", "v"]], session: [] }, job: { side: "before", want: {} } };
const ROOM = "http://127.0.0.1:8766/app/shot-room.html", PAGE = "http://127.0.0.1:8766/t/a/commented?bare=1&shot=1";
const opened = (w) => w.log.filter((l) => l.startsWith("open"));

test("замок тримається всі три кадри: заповнити, зняти, стерти; кожен — нова рамка з адресою до вставки", async () => {
  const w = world();
  const got = await w.api.take(ARGS, 2000);
  assert.deepEqual([got.full, got.miss], [FULL, undefined]);
  assert.deepEqual(w.log, [`lock:${LOCK}`, `open:${ROOM}`, "say:fill", `close:${ROOM}`, `open:${PAGE}`, "say:shoot", `close:${PAGE}`,
    `open:${ROOM}`, "say:fill", `close:${ROOM}`, "unlock"]);
  const [fill, shot, wipe] = w.frames;
  assert.deepEqual([fill.sent[0].local, wipe.sent[0].local, wipe.sent[0].session], [[["k", "v"]], [], []]);
  assert.deepEqual([fill.sent[1], shot.sent[1]], ["http://127.0.0.1:8766", "http://127.0.0.1:8766"]);
  assert.equal(shot.name, JSON.stringify(ARGS.boot));
  assert.deepEqual([fill.name, wipe.name], [undefined, undefined]);
  assert.deepEqual([shot.sent[0].dc, shot.sent[0].job.side, shot.sent[0].job.ms > 0], ["shoot", "before", true]);
  assert.equal(JSON.stringify(shot.sent[0]).includes('"k"'), false, "знімок сховищ до сторінки повідомленням не йде");
});

test("рамка невидима, але жива: без кліків і фокуса, без діалогів і вікон", async () => {
  const w = world();
  await w.api.take(ARGS, 2000);
  const el = w.frames[1];
  assert.equal(el.style.cssText, "position:fixed;left:0;top:0;border:0;filter:opacity(0);pointer-events:none;z-index:-2147483647;width:1000px;height:700px");
  assert.deepEqual([el.attrs.sandbox, el.attrs["aria-hidden"], el.attrs.inert, el.tabIndex, el.attrs.allow], ["allow-scripts allow-same-origin", "true", "", -1, "autoplay 'none'"]);
});

test("кадр сторінки завис — `time`, і сховище все одно стирається", async () => {
  const w = world({ page: () => {} });
  assert.deepEqual(await w.api.take(ARGS, 60), { miss: "time" });
  assert.deepEqual(opened(w), [`open:${ROOM}`, `open:${PAGE}`, `open:${ROOM}`]);
  assert.equal(w.log.at(-1), "unlock");
});

test("сторінка пішла на інший документ — `gone`; сховище стирається", async () => {
  const w = world({ page: (el) => el.fire("load") });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "gone" });
  assert.equal(opened(w).length, 3);
});

test("кімната не заповнила — `room`, кадр сторінки не відкривається", async () => {
  const w = world({ room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false }) });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "room" });
  assert.equal(w.log.some((l) => l.includes("commented")), false);
});

test("чуже повідомлення не приймається: не та рамка, не те походження, не той nonce", async () => {
  const w = world({ page: (el, m, say) => {
    const fake = { dc: "miss", code: "look", nonce: m.nonce };
    say(el, fake, { source: {} });
    say(el, fake, { origin: "http://localhost:8766" });
    say(el, { ...fake, nonce: "other" });
    say(el, { dc: "miss", code: "anchor", nonce: m.nonce });
  } });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "anchor" });
});

test("рядок, що не розкодовується в картинку, не йде далі", async () => {
  assert.deepEqual(await world({ decodes: false }).api.take(ARGS, 2000), { miss: "capture" });
});

test("замок зайнятий довше за межу — `busy`, жодного кадру", async () => {
  const w = world({ held: true });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "busy" });
  assert.equal(w.frames.length, 0);
});

test("оболонка не під `localhost` — кадрів нема", async () => {
  const w = world({ host: "127.0.0.1" });
  assert.equal(w.api.can(), false);
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "look" });
  assert.equal(w.frames.length, 0);
  assert.equal(world().api.can(), true);
});

test("`looked` кадру сторінки кличе оболонку ще до відповіді; чужий nonce — ні", async () => {
  const said = [];
  const w = world({ page: (el, m, say) => {
    say(el, { dc: "looked", nonce: "other" });
    say(el, { dc: "looked", nonce: m.nonce });
    said.push("answer");
    say(el, { dc: "miss", code: "anchor", nonce: m.nonce });
  } });
  assert.deepEqual(await w.api.take({ ...ARGS, looked: () => said.push("looked") }, 2000), { miss: "anchor" });
  assert.deepEqual(said, ["looked", "answer"]);
});

test("нотатка про заповнену кімнату стоїть, доки сховище не стерте; стерлось — зникає", async () => {
  let during;
  const w = world({ page: (el, m, say) => { during = [...w.store.keys()]; say(el, { dc: "miss", code: "anchor", nonce: m.nonce }); } });
  await w.api.take(ARGS, 2000);
  assert.deepEqual([during, [...w.store.keys()]], [["dc-shot-filled"], []]);
  let filled = 0;
  const bad = world({ room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: ++filled === 1 }) });
  await bad.api.take(ARGS, 2000);
  assert.deepEqual([...bad.store.keys()], ["dc-shot-filled"], "стерти не вдалось — нотатка лишається");
});

test("оболонка, що стартує з нотаткою, стирає під замком; без нотатки не вантажить нічого", async () => {
  const w = world({ stored: { "dc-shot-filled": "1" } });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(w.log, [`lock:${LOCK}`, `open:${ROOM}`, "say:fill", `close:${ROOM}`, "unlock"]);
  assert.deepEqual([w.frames[0].sent[0].local, [...w.store.keys()]], [[], []]);
  const clean = world();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(clean.log, []);
});

test("чуже сховище: сторінку не відкривають, картці цієї пари не бути", async () => {
  const w = world({ room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false, foreign: true }) });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "foreign" });
  assert.equal(opened(w).includes(`open:${PAGE}`), false);
  assert.ok(NEVER.includes("foreign"));
});

test("канвас на `127.0.0.1` забирає мітку кімнати; на `localhost` її не чіпає", () => {
  assert.deepEqual(world({ host: "127.0.0.1" }).log, [`drop:${ROOM_MARK}`]);
  assert.deepEqual(world().log, []);
});

test("сторінку вантажать лише після `filled` з `ok: true` і тим самим nonce: мовчання, збій чи чужа відповідь — кадру нема", async () => {
  const answers = [() => {}, (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false }),
    (el, m, say) => say(el, { dc: "filled", nonce: m.nonce }), (el, m, say) => say(el, { dc: "filled", nonce: "other", ok: true }),
    (el) => el.fire("load")];
  for (const [i, room] of answers.entries()) {
    const w = world({ room });
    const got = await w.api.take(ARGS, 80);
    assert.ok(got.miss, `відповідь ${i}`);
    assert.equal(w.log.some((l) => l.includes("commented")), false, `відповідь ${i}`);
  }
});

/** Оболонка для сторожа: видима рамка `vis` з полем, поле оболонки `composer` і кнопка; годинник і тік — руками. */
function desk() {
  const log = [];
  let at = 0, tick = null;
  const doc = () => Object.assign(emitter(), { activeElement: null });
  const node = (name, extra = {}) => ({ name, tagName: "DIV", isConnected: true, focus() { log.push(`focus:${name}`); }, blur() { log.push(`blur:${name}`); }, remove() { log.push(`remove:${name}`); }, ...extra });
  const field = node("field");
  const vis = node("vis", { tagName: "IFRAME", contentDocument: Object.assign(doc(), { activeElement: field }), contentWindow: { focus: () => log.push("window:vis") } });
  const hidden = node("hidden", { tagName: "IFRAME" });
  const composer = node("composer"), button = node("button"), body = node("body");
  const document = Object.assign(emitter(), { body, activeElement: composer, front: true, hasFocus() { return this.front; }, querySelectorAll: () => [vis, hidden] });
  const win = { document, setInterval: (f) => { tick = f; return 1; }, clearInterval: () => { tick = null; } };
  return {
    log, document, vis, hidden, composer, button, body, field,
    start() { return watchFocus(win, hidden, { now: () => at, lost: () => log.push("lost") }); },
    /** Фокус перейшов на `el`, минув один тик. */
    to(el, ms = 10) { document.activeElement = el; at += ms; tick?.(); },
    gesture(doc_, e) { doc_.fire(e.type, e); },
    live: () => !!tick,
  };
}
const click = { type: "pointerdown" }, key = (k, more = {}) => ({ type: "keydown", key: k, ...more });

test("крадіжка: фокус у прихованій рамці — її прибрано, поле оболонки повернуто, сторож став", () => {
  const d = desk();
  d.start();
  d.to(d.composer);
  d.to(d.hidden);
  assert.deepEqual([d.log, d.live()], [["remove:hidden", "focus:composer", "lost"], false]);
});

test("крадіжка: з видимої рамки фокус пішов на `body` без жесту — назад у рамку й у те саме поле", () => {
  const d = desk();
  d.document.activeElement = d.vis;
  d.start();
  d.to(d.body);
  assert.deepEqual(d.log, ["remove:hidden", "focus:vis", "window:vis", "blur:field", "focus:field", "lost"]);
});

test("крадіжка: з поля оболонки фокус опинився у видимій рамці без жесту", () => {
  const d = desk();
  d.start();
  d.to(d.vis);
  assert.deepEqual(d.log, ["remove:hidden", "focus:composer", "lost"]);
});

test("поле в тіньовому корені видимої рамки повертається саме воно", () => {
  const d = desk();
  const deep = { focus: () => d.log.push("focus:deep"), blur() {} };
  d.vis.contentDocument.activeElement = { shadowRoot: { activeElement: deep }, focus: () => d.log.push("focus:host") };
  d.document.activeElement = d.vis;
  d.start();
  d.to(d.hidden);
  assert.deepEqual(d.log.filter((l) => l.startsWith("focus")), ["focus:vis", "focus:deep"]);
});

test("не крадіжка: клік, Tab, Enter, Escape, ⌘K — в оболонці чи у видимій рамці, і клік з поля в рамку й назад", () => {
  const moves = [["composer", "vis", "shell", click], ["composer", "vis", "frame", click], ["vis", "body", "frame", click], ["composer", "vis", "shell", key("Tab")],
    ["composer", "vis", "shell", key("Enter")], ["vis", "body", "frame", key("Escape")], ["composer", "vis", "shell", key("k", { metaKey: true })],
    ["composer", "vis", "frame", key("k", { ctrlKey: true })], ["composer", "vis", "shell", key("k", { altKey: true })]];
  for (const [from, to, where, e] of moves) {
    const d = desk();
    d.document.activeElement = d[from];
    d.start();
    d.gesture(where === "shell" ? d.document : d.vis.contentDocument, e);
    d.to(d[to]);
    d.to(d[to], GESTURE_MS * 4);
    assert.deepEqual(d.log, [], `${from} → ${to} ${where} ${e.key || e.type}`);
  }
});

test("звичайний набір — не жест, і жест старий понад межу вже не виправдовує", () => {
  for (const [e, ms] of [[key("x"), 10], [click, GESTURE_MS + 10]]) {
    const d = desk();
    d.start();
    d.gesture(d.document, e);
    d.to(d.vis, ms);
    assert.ok(d.log.includes("lost"), `${e.key || e.type} ${ms}`);
  }
});

test("не крадіжка: переміщення на певний елемент оболонки, перемальовка прибрала кнопку з фокусом, перезавантаження видимої рамки, інший застосунок", () => {
  const own = desk();
  own.start();
  own.to(own.button);
  own.to(own.composer);
  assert.deepEqual(own.log, []);
  const repaint = desk();
  repaint.document.activeElement = repaint.button;
  repaint.start();
  repaint.button.isConnected = false;
  repaint.to(repaint.body);
  repaint.to(repaint.vis);
  assert.deepEqual(repaint.log, []);
  const reload = desk();
  reload.document.activeElement = reload.vis;
  reload.start();
  reload.vis.contentDocument = Object.assign(emitter(), { activeElement: null });
  reload.to(reload.body);
  reload.to(reload.body, GESTURE_MS * 4);
  assert.deepEqual(reload.log, []);
  const away = desk();
  away.start();
  away.document.front = false;
  away.to(away.vis);
  away.to(away.body);
  assert.deepEqual(away.log, []);
});

test("новий документ видимої рамки дістає слухачів тим самим тиком; зупинка їх знімає", () => {
  const d = desk();
  const stop = d.start();
  const fresh = Object.assign(emitter(), { activeElement: null });
  d.vis.contentDocument = fresh;
  d.to(d.composer);
  d.gesture(fresh, click);
  d.to(d.vis);
  assert.deepEqual(d.log, []);
  stop();
  assert.deepEqual([fresh.on.pointerdown.size, d.document.on.keydown.size, d.live()], [0, 0, false]);
});

test("кадр, що забрав набір: картинки нема, кімнату стерто, і для цієї сторінки в цьому вікні кадрів більше нема", async () => {
  const w = world({ page: (el) => { w.document.activeElement = el; } });
  assert.deepEqual(await w.api.take(ARGS, 2000), { miss: "focus" });
  assert.equal(w.log.filter((l) => l === `open:${ROOM}`).length, 2);
  const before = w.log.length;
  assert.deepEqual(await w.api.take({ ...ARGS, path: ARGS.path + "&st=other#h" }, 2000), { miss: "focus" });
  assert.equal(w.log.length, before);
});

test("сторожа нема, поки живе лише кімната", async () => {
  let ticks = 0;
  const w = world({ timers: { setInterval: () => { ticks += 1; return 1; }, clearInterval() {} }, room: (el, m, say) => say(el, { dc: "filled", nonce: m.nonce, ok: false, foreign: true }) });
  await w.api.take(ARGS, 2000);
  assert.equal(ticks, 0);
});
```

Create `tests/turn-shot.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { LIFE_MS, SNAPSHOT_MAX, TRIES, createTurnShot, pictureAddress, pictureState, takeSnapshot } from "../app/turn-shot.js";
import { shoot } from "../app/shot-driver.js";
import { cleanShot } from "../app/shot-wire.js";
import { tagPath } from "../app/turn-picture.js";
import { el, fingerprint, page } from "./turn-picture-dom.mjs";

const TURN = "t-000000000001";
/** Картинка тут — рядок із написом кнопки, у вигляді, який пропускає `cleanShot`. */
const pic = (text) => `data:image/jpeg;base64,${text}`;

/** Сторінка на сервері: відбиток `w.stamp`, кнопка з піном. `load` щоразу віддає НОВИЙ документ із тим, що на диску. */
function world({ life, far: withFar = false, call } = {}) {
  const w = { time: 1_000_000, stamp: 1000, label: "Buy", posted: [], shots: [], pairs: [], loaded: [], closed: 0, loads: true, seen: true, space: "s", task: "a", said: { start: null, end: null }, asked: [] };
  w.life = life;
  w.call = call;
  w.local = new Map([["todo", "open"]]);
  w.pairsLeft = 0;
  w.far = withFar;
  const make = (opts = {}) => {
    const button = el("button", { rect: [100, 100, 200, 40] }, w.label);
    button.scrollIntoView = () => {};
    button.isConnected = true;
    const far = el("button", { rect: [100, 2000, 200, 40] }, "Far");
    far.isConnected = true;
    far.scrollIntoView = () => {};
    const win = page(el("body", {}, button, ...(w.far ? [far] : [])), opts);
    win.devicePixelRatio = 2;
    win.scrollTo = (x, y) => { win.scrollX = x; win.scrollY = y; };
    win.location = { origin: "http://canvas.test", pathname: "/commented", search: "?it=v1&page=main&host=1&tab=2", hash: "#x" };
    const keys = () => [...w.local.keys()];
    win.localStorage = { get length() { return w.local.size; }, key: (i) => keys()[i], getItem: (k) => w.local.get(k) };
    win.document.cookie = "sid=1";
    win.CommentLayer = { comments: [{ id: "c-1", _el: button }, ...(w.far ? [{ id: "c-2", _el: far }] : [])], _algo: { fingerprint: fingerprint(tagPath) } };
    return win;
  };
  w.visible = make();
  w.changes = () => 0;                      // час останньої зміни DOM прихованого кадру: (frame) => ms
  w.resources = () => ({});
  w.paint = () => ({});                     // що інакше в прихованому кадрі
  w.ink = () => "";                         // що на картинці, крім тексту кнопки: тікає, малюється пізніше
  w.capture = async (win, box) => { const label = win.document.body.children[0]?.textContent; w.shots.push({ box, label, at: w.time }); return { full: pic(`${label}${w.ink()}`) }; };
  /* Приховані кадри — справжній водій на новому документі: те, що в браузері роблять `turn-shot-frames.js` і `shot-driver.js`. */
  w.local_ = true;
  const frames = {
    can: () => w.local_,
    take: async ({ path, width, height, boot, snapshot, job, looked }, ms) => {
      w.pairs.push({ seed: boot.seed, at: boot.at, snapshot: { ...snapshot, cookie: boot.cookie }, ms });
      const at = w.time, win = make(w.paint());
      w.loaded.push([path, width, height]);
      win.__dcResources = () => w.resources(at);
      Object.defineProperty(win, "__dcChanged", { get: () => w.changes({ win, loaded: at }) });
      if (w.gone) win.document.body.children.length = 0;
      const reply = await shoot({ ...job, ms }, { win, now: () => w.time, sleep: async (step) => { w.time += step; }, loads: async () => w.loads,
        changed: async (a, b) => a !== b, capture: (box) => w.capture(win, box), looked: () => { looked?.(); w.onLooked?.(); } });
      w.closed += 1;
      return cleanShot(reply, job.side);
    },
  };
  w.shot = createTurnShot({
    page: () => ({ space: "s", task: w.task, it: "v1", page: "main", win: w.visible }),
    space: () => w.space,
    seed: () => 7,
    life: w.life,
    call: w.call,
    stamp: () => (w.hang ? new Promise(() => {}) : Promise.resolve(w.stamp)),
    frames,
    turnStamps: async (e) => { w.asked.push([e.task, e.chat, e.turn]); return w.saidBy?.[e.turn] || w.said; },
    post: async (entry, body) => { if (w.gate && body.side === "before") await w.gate; if (w.hangPost) await new Promise(() => {}); if (w.refuse) throw Object.assign(new Error("no"), { code: w.refuse }); w.posted.push(body); },
    pictureData: async () => { w.onPicture?.(); if (w.data) return w.data(); return w.posted.find((p) => p.side === "before")?.dataUrl ?? pic("Buy"); },
    visible: () => w.seen,
    report: (n) => { w.pairsLeft = n; },
    now: () => w.time,
  });
  return w;
}
const send = async (w, ids = ["c-1"]) => { await w.shot.sending(ids).sent({ id: TURN }, "a-1"); };
const sides = (w) => w.posted.map((b) => b.side);
/** Хід відбувся: сторінку змінено, журнал знає обидва відбитки. */
const turned = (w, from = 1000, to = 2000) => { w.stamp = to; w.label = "Order"; w.said = { start: { v1: from }, end: { v1: to } }; };
const left = (w) => w.pairsLeft;

test("адреса чистої копії: той самий запит і хеш, без host, із bare і shot, із задачею; чужий шлях — нема", () => {
  const loc = { pathname: "/commented", search: "?it=v1&page=main&host=1&tab=2", hash: "#x" };
  assert.equal(pictureAddress(loc, "a b"), "/t/a%20b/commented?it=v1&page=main&tab=2&bare=1&shot=1#x");
  assert.equal(pictureAddress({ pathname: "/it-assets/v1/index.html", search: "", hash: "" }, "a"), null);
});

test("обидві картинки — з чистого кадру того ж розміру; рамка на екрані на них не впливає", async () => {
  const w = world();
  await send(w);
  w.visible.document.body.children[0].text = "OPEN MENU";
  w.visible.scrollY = 900;
  turned(w);
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
  assert.deepEqual(w.shots.map((s) => s.label), ["Buy", "Buy", "Order", "Order"]);
  assert.deepEqual(w.loaded[0], ["/t/a/commented?it=v1&page=main&tab=2&bare=1&shot=1#x", 1000, 700]);
  assert.equal(w.closed, 2, "кадр прибрано після кожної картинки");
  const { meta } = w.posted[1];
  assert.deepEqual([meta.before, meta.after, meta.it, meta.page, meta.width, meta.pins, meta.total, meta.selector], [1000, 2000, "v1", "main", 1000, 1, 1, "body > button:nth-of-type(1)"]);
  assert.deepEqual([meta.state, meta.hash], ["tab=2", "#x"]);
  assert.equal(left(w), 0);
});

test("сторінка, що не затихає, не дає «було»: пару забуто, другої спроби нема", async () => {
  const w = world();
  w.changes = () => w.time;
  await send(w);
  w.said = { start: { v1: 1000 }, end: null };
  for (let i = 0; i < 3; i++) await w.shot.tick();
  assert.deepEqual([w.posted, left(w), w.loaded.length, w.closed], [[], 0, 1, 1]);
});

test("одна межа на все життя кадру: завислий знімок чи картинка з чужого сайту кадр не тримають", async () => {
  const w = world({ life: 3000 });
  let hung = 0;
  w.capture = () => { hung += 1; return new Promise(() => {}); };
  await send(w);
  assert.deepEqual([hung, w.posted, w.closed, left(w), w.pairs[0].ms], [1, [], 1, 0, 3000]);
});

test("обидва кадри пари дістають те саме зерно й той самий час — час відправки", async () => {
  const w = world();
  w.time += 1234;
  const sentAt = w.time;
  await send(w);
  turned(w);
  w.time += 100000;
  await w.shot.tick();
  assert.deepEqual(w.pairs.map((p) => [p.seed, p.at, p.ms]), [[7, Math.floor(sentAt / 1000) * 1000, LIFE_MS], [7, Math.floor(sentAt / 1000) * 1000, LIFE_MS]]);
});

test("стан флоу й хеш тієї адреси, без наших параметрів", () => {
  assert.deepEqual(pictureState({ search: "?it=v1&page=main&host=1&step=2&q=a%20b&ch=local", hash: "#x" }), { state: "step=2&q=a%20b", hash: "#x" });
  assert.deepEqual(pictureState({ search: "?it=v1&page=main", hash: "" }), { state: "", hash: "" });
});

test("один знімок сховищ і cookie на пару: зміни дизайнера під час ходу другий кадр не бачить", async () => {
  const w = world();
  await send(w);
  w.local.set("todo", "done");
  w.visible.document.cookie = "sid=2";
  turned(w);
  await w.shot.tick();
  const [a, b] = w.pairs.map((p) => p.snapshot);
  assert.deepEqual(a, b);
  assert.deepEqual(a, { local: [["todo", "open"]], session: [], cookie: "sid=1" });
});

test("знімок понад 2 МБ — картки нема; заборонене сховище — порожній", () => {
  const big = { localStorage: { length: 1, key: () => "k", getItem: () => "x".repeat(SNAPSHOT_MAX) }, document: { cookie: "" } };
  assert.equal(takeSnapshot(big), null);
  const w = world();
  w.local.set("k", "x".repeat(SNAPSHOT_MAX));
  w.shot.sending(["c-1"]).sent({ id: TURN }, "a-1");
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
  assert.deepEqual(takeSnapshot({ get localStorage() { throw new Error("no"); }, document: { cookie: "a=1" } }), { local: [], session: [], cookie: "a=1" });
});

test("та сама адреса впала лише в одному з двох завантажень — картки нема", async () => {
  const w = world();
  w.resources = () => ({ "http://c/a.png": w.stamp === 1000 });
  await send(w);
  turned(w);
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w)], [["before"], 0]);
});

test("запит відбитка, що завис, не тримає чергу кадрів довше за життя кадру", async () => {
  const w = world({ life: 30 });
  w.hang = true;
  await send(w);
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
});

test("пара з іншого простору забувається", async () => {
  const w = world();
  await send(w);
  w.space = "other";
  turned(w);
  await w.shot.tick();
  assert.deepEqual([left(w), w.loaded.length], [0, 1]);
});

test("повідомлення, злите в хід іншої розмови, переносить пару туди", async () => {
  const w = world();
  await send(w);
  await w.shot.sending([]).sent({ id: TURN }, "a-2");
  turned(w);
  await w.shot.tick();
  assert.deepEqual([w.asked[0][1], w.posted[1].chat, w.posted.length], ["a-2", "a-2", 2]);
});

test("агент записав раніше, ніж «було» готове, — картки нема", async () => {
  const w = world();
  w.capture = async () => { w.stamp = 1500; return { full: pic("x") }; };
  await send(w);
  w.said = { start: { v1: 1000 }, end: { v1: 2000 } };
  w.stamp = 2000;
  await w.shot.tick();
  await w.shot.tick();
  assert.deepEqual([w.posted, left(w)], [[], 0]);
});

test("поки хід іде чи в черзі, «стало» не знімається", async () => {
  const w = world();
  await send(w);
  await w.shot.tick();
  w.said = { start: { v1: 1000 }, end: null };
  await w.shot.tick();
  assert.equal(w.loaded.length, 1);
});

test("хід не змінив ітерацію — пару забуто без жодного кадру", async () => {
  const w = world();
  await send(w);
  turned(w, 1000, 1000);
  await w.shot.tick();
  assert.deepEqual([w.loaded.length, left(w)], [1, 0]);
});

test("відбитки питаються в розмови ХОДУ й задачі запису, хоч на екрані вже інша задача", async () => {
  const w = world();
  await send(w);
  w.task = "b";
  turned(w);
  await w.shot.tick();
  assert.deepEqual(w.asked[0], ["a", "a-1", TURN]);
  assert.deepEqual(sides(w), ["before", "after"]);
});

test("прихована вкладка чекає: жодного кадру, пара лишається", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.seen = false;
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 1, 1]);
  w.seen = true;
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
});

test("однакові картинки — картки нема", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.label = "Buy";
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w)], [["before"], 0]);
});

test("після перезавантаження оболонки пари нема: знімок сховищ жив лише в памʼяті", async () => {
  const w = world();
  await send(w);
  const again = world();
  turned(again);
  await again.shot.tick();
  assert.deepEqual([again.posted, again.loaded.length], [[], 0]);
});

test("відмова сервера прибирає пару одразу, обрив мережі — після трьох разів", async () => {
  for (const [code, loads] of [["stale", 2], ["too-large", 2], ["net", 1 + TRIES]]) {
    const w = world();
    await send(w);
    turned(w);
    w.refuse = code;
    for (let i = 0; i < TRIES + 2; i++) await w.shot.tick();
    assert.deepEqual([w.loaded.length, left(w)], [loads, 0], code);
  }
});

test("друга відправка в той самий хід черги пари не заводить удруге", async () => {
  const w = world();
  await send(w);
  await send(w, []);
  assert.deepEqual([sides(w), left(w)], [["before"], 1]);
});

test("без шару чи з чужою адресою відправка йде без картинки; злите повідомлення без сторінки пару все одно переносить", async () => {
  const w = world();
  w.visible.CommentLayer = null;
  await send(w);
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
  const v = world();
  v.visible.location.pathname = "/it-assets/v1/index.html";
  await send(v);
  assert.equal(v.loaded.length, 0);
  const merged = world();
  await send(merged);
  merged.visible.CommentLayer = null;                         // «Огляд»: сторінки нема
  await merged.shot.sending([]).sent({ id: TURN }, "a-2");
  turned(merged);
  await merged.shot.tick();
  assert.equal(merged.asked[0][1], "a-2");
});

test("файл змінився ще раз після ходу — кадр «стало» навіть не вантажиться, пару забуто", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.stamp = 3000;
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 1, 0]);
});

test("у «стало» якоря нема — пару забуто одразу, без повторів", async () => {
  const w = world();
  await send(w);
  turned(w);
  w.gone = true;
  for (let i = 0; i < 3; i++) await w.shot.tick();
  assert.deepEqual([w.loaded.length, left(w)], [2, 0]);
});

test("у картку йде число пінів, що в кадрі, і число пінів ходу", async () => {
  const w = world({ far: true });
  await send(w, ["c-1", "c-2"]);
  turned(w);
  await w.shot.tick();
  assert.deepEqual([w.posted[1].meta.pins, w.posted[1].meta.total], [1, 2]);
});

test("оболонка не під `localhost` — пари не заводяться, сховища не читаються", async () => {
  const w = world();
  w.local_ = false;
  await send(w);
  assert.deepEqual([w.loaded.length, left(w)], [0, 0]);
});

test("відправка не платить за мітки: у самому виклику жодна не знімається", async () => {
  const w = world();
  const algo = w.visible.CommentLayer._algo, real = algo.fingerprint;
  let read = 0;
  algo.fingerprint = (...a) => { read += 1; return real(...a); };
  const pending = w.shot.sending(["c-1"]);
  assert.equal(read, 0);
  await pending.sent({ id: TURN }, "a-1");
  assert.ok(read > 0);
  assert.deepEqual(sides(w), ["before"]);
});

test("завелика сторінка для міток — картки нема, жодного кадру, відправка йде своїм шляхом", async () => {
  const w = world();
  const body = w.visible.document.body;
  const many = Array.from({ length: 4001 }, () => el("i"));
  body.querySelectorAll = ((real) => (sel) => (sel === "*" ? many : real.call(body, sel)))(body.querySelectorAll);
  await send(w);
  assert.deepEqual([w.posted, w.loaded, left(w)], [[], [], 0]);
});

test("відбиток беруть одразу після першого погляду: агент, що пише під час другого, картку не відбирає", async () => {
  const w = world();
  w.onLooked = () => { w.onLooked = null; queueMicrotask(() => { w.stamp = 1500; }); };
  await send(w);
  assert.deepEqual([sides(w), left(w)], [["before"], 1]);
  const late = world();
  late.capture = async () => { late.stamp = 1500; return { full: pic("x") }; };       // записав ще до погляду: на картинці вже інше
  await send(late);
  assert.deepEqual([late.posted, left(late)], [[], 0]);
});

test("хід із черги, чию сторінку змінили до його старту, картки не має й кадрів не бере", async () => {
  const w = world();
  await send(w);
  w.stamp = 1500;
  w.said = { start: { v1: 1500 }, end: null };
  await w.shot.tick();
  assert.deepEqual([sides(w), w.loaded.length, left(w)], [["before"], 1, 0]);
});

test("«було» нової відправки йде перед «стало», яке ще не почалось", async () => {
  const w = world();
  await send(w);
  turned(w);
  let second;
  w.onPicture = () => { w.onPicture = null; second = w.shot.sending(["c-1"]); };
  await w.shot.tick();
  assert.deepEqual([w.loaded.length, left(w)], [1, 1], "«стало» відкладене");
  await second.sent({ id: "t-000000000002" }, "a-1");
  assert.equal(w.loaded.length, 2);
});

test("друге повідомлення в той самий хід черги додає свої піни до числа пінів ходу", async () => {
  const w = world({ far: true });
  await send(w, ["c-1"]);
  await send(w, ["c-2"]);
  turned(w);
  await w.shot.tick();
  assert.equal(w.posted[1].meta.total, 2);
});

test("знятий із черги хід забуває пару разом зі знімком одразу; чужий id нічого не чіпає", async () => {
  const w = world();
  await send(w);
  w.shot.cancelled("t-000000000009");
  assert.equal(left(w), 1);
  w.shot.cancelled(TURN);
  assert.equal(left(w), 0);
});

test("завислий журнал ходу, «було» з сервера чи запис не тримають наступні пари", async () => {
  for (const what of ["said", "data", "post"]) {
    const w = world({ call: 20 });
    if (what !== "post") await send(w); 
    turned(w);
    const hang = new Promise(() => {});
    if (what === "said") w.saidBy = { [TURN]: hang };
    if (what === "data") w.data = () => hang;
    if (what === "post") { w.stamp = 1000; w.label = "Buy"; w.hangPost = true; await send(w); assert.equal(left(w), 0); continue; }
    await w.shot.tick();
    w.saidBy = null; w.data = null;
    await w.shot.tick();
    assert.deepEqual(sides(w), ["before", "after"], what);
  }
});

test("хід скінчився, а «було» ще зберігається: тік чекає на нього, потім віддає «стало»", async () => {
  const w = world();
  let open;
  w.gate = new Promise((r) => { open = r; });
  const sent = send(w);
  await new Promise((r) => setTimeout(r, 20));
  turned(w);
  await w.shot.tick();
  assert.deepEqual([sides(w), left(w), w.asked.length], [[], 1, 0]);
  open();
  await sent;
  await w.shot.tick();
  assert.deepEqual(sides(w), ["before", "after"]);
});
```

Create `tests/turn-wiring.test.mjs`:

```js
/* Дві точки, де контролер режиму агента торкається картинки ходу (C2): відправка й події ходу. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { createAgentMode } from "../app/agent-mode.js";

const T = "t-000000000001";

function controller(turnShot, { reply = { turn: { id: T } }, queued = [] } = {}) {
  const posts = [];
  const client = {
    machineGet: async () => ({ state: "ready", ready: true }),
    machinePost: async () => ({}),
    taskGet: async (_t, p) => (p === "chats" ? { chats: [], current: "c1", way: "inside" } : { pending: ["p1"], turns: queued }),
    taskPost: async (_t, p, b) => { posts.push([p, b]); return p === "send" ? reply : {}; },
    stream: () => () => {},
  };
  return { c: createAgentMode({ client, task: "a", space: "S", sleep: async () => {}, turnShot }), posts };
}

test("відправка знімає «було» паралельно й не чекає на нього; піни — з пачки, для повтору — ще й той", async () => {
  const seen = [], done = [];
  const turnShot = { sending: (ids) => { seen.push([...ids]); return { sent: (t, chatId) => { done.push([t.id, chatId]); return new Promise(() => {}); } }; } };
  const x = controller(turnShot);
  await x.c.init();
  await x.c.act("send");
  await x.c.act("retry", { pin: "p9" });
  assert.deepEqual(seen, [["p1"], ["p1", "p9"]]);
  assert.deepEqual(done, [[T, "c1"], [T, "c1"]]);
  assert.equal(x.posts.filter(([p]) => p === "send").length, 2);
});

/* Проводка в `app.js`: без неї все вище — мертвий код. */
const APP = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
const wiring = APP.slice(APP.indexOf("const turnShot = createTurnShot({"));

test("оболонка: перезавантаження видимої рамки нічого не чекає; тік іде власним таймером", () => {
  assert.ok(!APP.includes("turnShot.holding"));
  assert.match(wiring, /setInterval\(\(\) => \{ turnShot\.tick\(\); \}, STAMP_EVERY_MS\);/);
  assert.match(APP, /\n    turnShot,\n    contexts: agmContextStore,/);
});

test("оболонка: в «Огляді» й на «Задачах» сторінки для знімка нема; відбиток, журнал і «було» питаються в задачі ЗАПИСУ", () => {
  assert.match(wiring, /if \(mode === 'canvas' \|\| homeOpen \|\| !picked \|\| !currentTaskId\) return null;/);
  for (const part of ["`/t/${encodeURIComponent(e.task)}/api/it-stamp?it=", "agmClient.taskGet(e.task, `turn?chat=", "`/t/${encodeURIComponent(e.task)}/api/local-shots/chg-"]) assert.ok(wiring.includes(part), part);
  assert.match(wiring, /frames: createShotFrames\(\{ win: window \}\),/);
  assert.match(APP, /space: \(\) => spaceNow\(\)\?\.id \?\? null,/);
});

test("знятий із черги хід каже про це картинці ходу", async () => {
  const gone = [];
  const turnShot = { sending: () => ({ sent: async () => {} }), cancelled: (id) => gone.push(id) };
  const x = controller(turnShot, { queued: [{ id: T, state: "queued", pins: [] }] });
  await x.c.init();
  await x.c.act("queue-cancel");
  assert.deepEqual(gone, [T]);
});
```

- [ ] **Step 2: red** (recorded). `turn-shot`, `turn-shot-frames`, `shot-wire`: no module. `turn-wiring` 4 failures, `turn-picture` 3 (marks start before a turn of the page). `test_agent_pictures` 1 failure and 3 errors (a late «before» is refused). `shot-wiring` 3 failures and `shot-page` 1: no `_captureRegion`, finite `element.animate()` not finished.
- [ ] **Step 3: code**

**Edit 10: `app/agent-mode.js`**

Find (exactly once):

```js
  contexts = createContextStore(), sleep = defaultSleep, onAnswered = () => {}, openedChats = new Set(), warn = (...a) => console.warn(...a), warned = SEAM_WARNED,
```

Replace with:

```js
  turnShot = null, contexts = createContextStore(), sleep = defaultSleep, onAnswered = () => {}, openedChats = new Set(), warn = (...a) => console.warn(...a), warned = SEAM_WARNED,
```

**Edit 11: `app/agent-mode.js`**

Find (exactly once):

```js
          const reply = await client.taskPost(task, "send", body);
```

Replace with:

```js
          /* «Було» знімається паралельно: відправка його не чекає (C2). */
          const shot = turnShot?.sending(name === "retry" ? [...st.batch.pending, data.pin] : st.batch.pending);
          const reply = await client.taskPost(task, "send", body);
          shot?.sent(reply?.turn, at.chat);
```

**Edit 12: `app/agent-mode.js`**

Find (exactly once):

```js
        const r = await client.taskPost(task, "queue", { cancel: true, ...(mine && mine.chat ? { chat: mine.chat } : {}) });
        const back = r && r.back;                            // текст зі знятого ходу вертається в поле, піни — в пачку (їх повертає сервер)
```

Replace with:

```js
        const r = await client.taskPost(task, "queue", { cancel: true, ...(mine && mine.chat ? { chat: mine.chat } : {}) });
        turnShot?.cancelled(mine.id);                        // знятий хід картки не матиме: пара зі знімком сховищ не чекає
        const back = r && r.back;                            // текст зі знятого ходу вертається в поле, піни — в пачку (їх повертає сервер)
```

**Edit 13: `app/agent_hub.py`**

Find (exactly once):

```python
"""
import os
```

Replace with:

```python
"""
import collections
import os
```

**Edit 14: `app/agent_hub.py`**

Find (exactly once):

```python
        self._queue = []                # [{'turn', 'space', 'task', 'chat', 'at'}], порядок відправлення
        self._reason = {}               # turn id → 'slot' | 'task'
```

Replace with:

```python
        self._queue = []                # [{'turn', 'space', 'task', 'chat', 'at'}], порядок відправлення
        self._awaiting = collections.deque(maxlen=8)   # ходи, чиє «було» лягло, а рядка `picture` ще нема: їхній файл чекає на «стало»
        self._reason = {}               # turn id → 'slot' | 'task'
```

**Edit 15: `app/agent_hub.py`**

Find (exactly once):

```python
            return {q['turn'] for q in self._queue} | {e.turn_id for e in self._entries.values() if e.turn_id} | set(last.values())
```

Replace with:

```python
            return {q['turn'] for q in self._queue} | {e.turn_id for e in self._entries.values() if e.turn_id} | set(last.values()) | set(self._awaiting)
```

**Edit 16: `app/agent_hub.py`**

Find (exactly once):

```python
                # «Було» на картці не міняється ніколи: хід, що скінчився чи вже має рядок `picture`, нового не бере.
                if any(ev.get('turn') == turn if ev.get('type') == 'picture' else ev.get('type') == 'turn' and ev.get('id') == turn and ev.get('phase') == 'end'
                       for ev in self.journal.replay(chat_id)):
                    raise HubError('stale')
                agent_pictures.save(task_dir, before, raw)
                agent_pictures.prune(task_dir, pending=self._pending(task_dir))
```

Replace with:

```python
                # Картинка на картці не міняється ніколи: хід, що вже має рядок `picture`, нового «було» не бере. Кінець ходу не перешкода: короткий хід
                # закінчується раніше, ніж «було» доходить, а що знято до правок, доводять відбитки (`got['before'] != start` нижче).
                if any(ev.get('type') == 'picture' and ev.get('turn') == turn for ev in self.journal.replay(chat_id)):
                    raise HubError('stale')
                agent_pictures.save(task_dir, before, raw)
                with self._lock:
                    self._awaiting.append(turn)
                agent_pictures.prune(task_dir, pending=self._pending(task_dir))
```

**Edit 17: `app/agent_hub.py`**

Find (exactly once):

```python
                   'pins': got['pins'], 'total': got['total'], 'box': got['box'], 'selector': got['selector'], 'state': got['state'], 'hash': got['hash']})
            agent_pictures.prune(task_dir, pending=self._pending(task_dir))
```

Replace with:

```python
                   'pins': got['pins'], 'total': got['total'], 'box': got['box'], 'selector': got['selector'], 'state': got['state'], 'hash': got['hash']})
            with self._lock:
                while turn in self._awaiting:
                    self._awaiting.remove(turn)
            agent_pictures.prune(task_dir, pending=self._pending(task_dir))
```

**Edit 18: `app/app.js`**

Find (exactly once):

```js
import { pinTones } from './pin-tones.js';
import { attachMenu } from './ds-menu.js';
```

Replace with:

```js
import { pinTones } from './pin-tones.js';
import { createTurnShot } from './turn-shot.js';
import { createShotFrames } from './turn-shot-frames.js';
import { attachMenu } from './ds-menu.js';
```

**Edit 19: `app/app.js`**

Find (exactly once):

```js
    onAnswered: () => pollAgentAsks(),                        // відповіли на картку: бейдж, тост і пілюля — одразу
    contexts: agmContextStore,
```

Replace with:

```js
    onAnswered: () => pollAgentAsks(),                        // відповіли на картку: бейдж, тост і пілюля — одразу
    turnShot,
    contexts: agmContextStore,
```

**Edit 20: `app/app.js`**

Find (exactly once):

```js
frame.addEventListener('load', () => dropNotice('frame-changed'));
setInterval(async () => {
```

Replace with:

```js
frame.addEventListener('load', () => dropNotice('frame-changed'));
/* Картка «Що змінилось» (C2): обидві картинки — з чистого прихованого кадру; тут лише те, що відкрито, відбиток, журнал ходу й запис. */
const turnShot = createTurnShot({
  page: () => {
    if (mode === 'canvas' || homeOpen || !picked || !currentTaskId) return null;
    try {
      const win = frame.contentWindow;
      return win?.document?.body ? { space: spaceNow().id, task: currentTaskId, it: picked, page: pickedPage || '', win } : null;
    } catch (e) { return null; }
  },
  stamp: async (e) => (await api(`/t/${encodeURIComponent(e.task)}/api/it-stamp?it=${encodeURIComponent(e.it)}`))?.stamp,
  turnStamps: (e) => agmClient.taskGet(e.task, `turn?chat=${encodeURIComponent(e.chat)}&turn=${encodeURIComponent(e.turn)}`),
  post: (e, body) => agmClient.taskPost(e.task, 'picture', body),
  pictureData: async (e) => {
    const res = await fetch(`/t/${encodeURIComponent(e.task)}/api/local-shots/chg-${e.turn}-b.jpg`);
    if (!res.ok) throw Object.assign(new Error('not-found'), { code: 'not-found' });
    const blob = await res.blob();
    return new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob); });
  },
  frames: createShotFrames({ win: window }),                      // знімають на іншому імені сервера: для браузера це інший сайт
  visible: () => document.visibilityState === 'visible',
  space: () => spaceNow()?.id ?? null,
  report: (n) => { document.body.dataset.turnPairs = String(n); },        // скільки пар ще чекають (видно живому тесту й у DevTools)
});
setInterval(() => { turnShot.tick(); }, STAMP_EVERY_MS);
setInterval(async () => {
```

Create `app/shot-wire.js`:

```js
/* Розмова оболонки з прихованим кадром (C2): коди відмов і те, що з відповіді кадру можна брати. У кадрі виконується сторінка макета, тож відповідь
 * перевіряється за типом, розміром і виглядом; усе зайве відкидається. */

/** Коди, після яких цій парі картки вже не бути. Решта (`RETRY`) — не вийшло цього разу. */
export const NEVER = ['look', 'anchor', 'hidden', 'blocked', 'unstable', 'localhost', 'flaky', 'same', 'gone', 'foreign', 'focus'];
export const RETRY = ['capture', 'time', 'busy', 'room'];
/** Картинка в base64: сервер бере не більше 2 МіБ байтів. */
export const FULL_MAX = 2790000;
const MARKS_MAX = 1000000;
const RESOURCES_MAX = 2000;

const num = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e7;
const str = (v, max) => typeof v === 'string' && v.length <= max;
const count = (v) => Number.isInteger(v) && v >= 0 && v < 1e6;

function box(b) {
  return b && ['x', 'y', 'w', 'h'].every((k) => num(b[k]) && b[k] >= 0) ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
}

function list(items, max, each) {
  if (!Array.isArray(items) || items.length > max) return null;
  const out = items.map(each);
  return out.every(Boolean) ? out : null;
}

/** Відповідь кадру → `{miss}` з відомим кодом, `{full, box, …}` з перевірених полів, або `{miss: 'capture'}` на все інше. `side` — чия це картинка:
 *  «було» несе ще й те, чим «стало» знайде те саме місце. */
export function cleanShot(data, side) {
  const bad = { miss: 'capture' };
  if (data?.dc === 'miss') return NEVER.includes(data.code) || RETRY.includes(data.code) ? { miss: data.code } : bad;
  if (data?.dc !== 'shot') return bad;
  const at = box(data.box);
  if (!str(data.full, FULL_MAX) || !data.full.startsWith('data:image/jpeg;base64,') || !at || !str(data.selector, 500)) return bad;
  const resources = Object.entries(data.resources && typeof data.resources === 'object' ? data.resources : {});
  if (resources.length > RESOURCES_MAX || !resources.every(([k, v]) => k.length <= 2000 && typeof v === 'boolean')) return bad;
  const out = { full: data.full, box: at, selector: data.selector, resources: Object.fromEntries(resources) };
  if (side !== 'before') return out;
  const rel = list(data.rel, 16, (r) => (r && count(r.level) && num(r.dx) && num(r.dy) ? { level: r.level, dx: r.dx, dy: r.dy } : null));
  /* Мітки оболонка не читає: вони вертаються тільки в кадр, тому їхні поля тут не перелічені (вигляд мітки росте в `turn-picture.js`). */
  const chain = list(data.chain, 16, (c) => (c?.mark && typeof c.mark === 'object' ? { mark: c.mark } : null));
  if (!rel || !chain || !count(data.inside)) return bad;
  const text = JSON.stringify(chain);
  return text.length > MARKS_MAX ? bad : { ...out, rel, chain: JSON.parse(text), inside: data.inside };
}
```

**Edit 21: `app/turn-picture.js`**

Find (exactly once):

```js
    if (chains.length) await turn();
```

Replace with:

```js
    await turn();                                             // і перед першим: клік «Надіслати» спершу показує свій наслідок
```

Create `app/turn-shot-frames.js`:

```js
/* Приховані кадри знімка з боку оболонки (C2): замок між вікнами канваса, кімната (заповнити сховище іншого імені й стерти його), кадр зі сторінкою,
 * розмова з ними. Один кадр за раз: кожен крок — НОВА рамка, адреса задана до вставки, тож в історії оболонки нема жодного запису.
 * Оболонка під іншим імʼям, ніж `localhost`, кадрів не робить: сервер слухає `127.0.0.1`, тож кадр на ньому завжди наш. */
import { cleanShot } from './shot-wire.js';

export const LOCK = 'dc-turn-shot';
export const WIPE_MS = 5000;
/** Скільки чекати на замок: інше вікно тримає його на всі свої три кадри. Час самого кадру рахується вже під замком. */
export const LOCK_MS = 30000;
/** Нотатка оболонки «кімната заповнена»: вікно, закрите посередині, її не зніме, і наступна оболонка зітре сховище сама. */
const NOTE = 'dc-shot-filled';
/** Мітка кімнати (`shot-room.js`). */
const ROOM_MARK = 'dc-shot-room';
/** Як часто дивитись, чи не забрала сторінка з прихованого кадру набір, і скільки після жесту дизайнера переміщення фокуса вважати його власним. */
export const WATCH_MS = 10;
export const GESTURE_MS = 250;
/** Жест, що може перенести фокус; звичайний набір тексту жестом не є. */
const gestureKey = (e) => e.type === 'pointerdown' || e.key === 'Tab' || e.key === 'Enter' || e.key === 'Escape' || e.metaKey || e.ctrlKey || e.altKey;
/** Елемент із фокусом, аж усередині відкритих тіньових коренів (поле коментатора живе в такому). */
const focused = (doc) => {
  let at = doc?.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at;
};
/** Рамка оболонки з доступним документом — чи `null`: чужу не читаємо. */
const inner = (el) => { try { return el.contentDocument || null; } catch { return null; } };
/** Сторінка за адресою кадру: відбитки стану, насіння й хеш її не розрізняють. */
const pageOf = (path) => {
  const url = new URL(path, 'http://page');
  return `${url.pathname}|${url.searchParams.get('it')}|${url.searchParams.get('page')}`;
};

/**
 * Сторож набору, доки живе прихований кадр сторінки `hidden`. Сам `inert` цього не тримає (`window.focus()`, вкладена рамка, `parent.focus()`), а подій
 * замало, тож це опитування. Крадіжка лише три: фокус у прихованій рамці; був у видимій рамці, вона на місці й не перезавантажена, а тепер на `body`;
 * був на елементі оболонки, а тепер у видимій рамці. Два останні — тільки без жесту дизайнера. Решта переміщень — його власні чи оболонки.
 * `lost()` кличеться один раз: рамку прибрано, фокус повернуто. → `stop()`.
 */
export function watchFocus(win, hidden, { lost, now = () => win.performance.now() }) {
  const { document } = win;
  const heard = new Set();
  let gesture = -Infinity, held = null, timer = 0;
  const touched = (e) => { if (gestureKey(e)) gesture = now(); };
  /* Видима рамка перезавантажується, коли агент пише: новий документ дістає слухачів тим самим тиком. */
  const listen = () => {
    for (const doc of [document, ...[...document.querySelectorAll('iframe')].filter((el) => el !== hidden).map(inner)]) {
      if (!doc || heard.has(doc)) continue;
      heard.add(doc);
      doc.addEventListener('pointerdown', touched, true);
      doc.addEventListener('keydown', touched, true);
    }
  };
  const remember = (el) => {
    const frame = el.tagName === 'IFRAME', doc = frame ? inner(el) : null;
    held = { el, frame, doc, at: frame ? focused(doc) : null };
  };
  const stop = () => {
    win.clearInterval(timer);
    for (const doc of heard) { doc.removeEventListener('pointerdown', touched, true); doc.removeEventListener('keydown', touched, true); }
    heard.clear();
  };
  const theft = (cur) => {
    if (cur === hidden) return true;
    if (!held || !held.el.isConnected || now() - gesture <= GESTURE_MS) return false;
    const nowhere = !cur || cur === document.body;
    if (held.frame) return nowhere && inner(held.el) === held.doc;                  // `parent.focus()`; перезавантаження рамки — не крадіжка
    return !nowhere && cur.tagName === 'IFRAME';                                   // `parent.frames[i].focus()`
  };
  const restore = () => {
    if (!held || !held.el.isConnected) return;
    held.el.focus({ preventScroll: true });
    if (!held.frame) return;
    held.el.contentWindow?.focus();
    held.at?.blur?.();
    held.at?.focus?.({ preventScroll: true });
  };
  const check = () => {
    listen();
    if (!document.hasFocus()) return;                                              // інший застосунок чи вікно: судити нема про що
    const cur = document.activeElement;
    if (theft(cur)) {
      stop();
      hidden.remove();
      restore();
      lost();
    } else if (cur && cur !== document.body) remember(cur);
    else held = null;                                                              // пішов на `body` сам: повертати нема куди
  };
  check();
  timer = win.setInterval(check, WATCH_MS);
  return stop;
}

const STYLE = 'position:fixed;left:0;top:0;border:0;filter:opacity(0);pointer-events:none;z-index:-2147483647';

export function createShotFrames({ win, locks = win.navigator.locks, nonce = () => win.crypto.randomUUID(), lockMs = LOCK_MS, now }) {
  const { document } = win;
  const stolen = new Set();                                    // сторінки, що забирали набір: у цьому вікні картинок для них більше нема
  const twin = () => (win.location.hostname === 'localhost' ? `http://127.0.0.1:${win.location.port}` : '');
  /* Канвас, відкритий на `127.0.0.1`, забирає мітку кімнати: без розділення сховищ це те саме сховище, і тепер воно не тільки її. */
  if (win.location.hostname === '127.0.0.1') win.indexedDB?.deleteDatabase(ROOM_MARK);

  /** Рамка з іншого імені, живе, доки йде `job(ask)`. `ask(match, ms, send)` чекає повідомлення від САМЕ цієї рамки з її походження; `send(post)`
   *  викликається одразу після підписки. Друге завантаження — сторінка пішла на документ без нашого водія. */
  async function inFrame(path, { width = 10, height = 10, name = '', watched = false }, job) {
    const origin = twin();
    const el = document.createElement('iframe');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    el.setAttribute('allow', "autoplay 'none'");
    el.setAttribute('inert', '');
    el.tabIndex = -1;
    el.dataset.turnShot = '';
    if (name) el.name = name;
    el.style.cssText = `${STYLE};width:${width}px;height:${height}px`;
    let waiting = null, loads = 0, left = false;
    const heard = (e) => {
      if (!waiting || e.source !== el.contentWindow || e.origin !== origin) return;
      if (waiting.match(e.data)) { const { resolve } = waiting; waiting = null; resolve(e.data); }
    };
    el.addEventListener('load', () => {
      loads += 1;
      if (loads > 1) { left = true; waiting?.reject(new Error('gone')); }
    });
    win.addEventListener('message', heard);
    const ask = (match, ms, send) => new Promise((resolve, reject) => {
      if (left) { reject(new Error('gone')); return; }
      const timer = win.setTimeout(() => { waiting = null; reject(new Error('time')); }, Math.max(0, ms));
      waiting = { match, resolve: (v) => { win.clearTimeout(timer); resolve(v); }, reject: (err) => { win.clearTimeout(timer); waiting = null; reject(err); } };
      send?.((message) => el.contentWindow.postMessage(message, origin));
    });
    el.src = origin + path;
    let taken = false, stop = null;
    document.body.appendChild(el);
    if (watched) stop = watchFocus(win, el, { now, lost: () => { taken = true; stolen.add(pageOf(path)); left = true; waiting?.reject(new Error('focus')); } });
    try {
      const out = await job(ask);
      if (taken) throw new Error('focus');
      return out;
    } finally {
      stop?.();
      win.removeEventListener('message', heard);
      el.remove();
    }
  }

  /** Кімната: стерти сховище іншого імені й покласти туди `snapshot`. */
  function room(snapshot, ms) {
    const end = Date.now() + ms;
    return inFrame('/app/shot-room.html', {}, async (ask) => {
      await ask((d) => d?.dc === 'room', end - Date.now());
      const id = nonce();
      const reply = await ask((d) => d?.dc === 'filled' && d.nonce === id, end - Date.now(), (post) => post({ dc: 'fill', nonce: id, ...snapshot }));
      if (reply.ok !== true) throw new Error(reply.foreign === true ? 'foreign' : 'room');
    });
  }

  const note = (on) => {
    try { if (on) win.localStorage.setItem(NOTE, '1'); else win.localStorage.removeItem(NOTE); } catch { /* сховище оболонки недоступне */ }
  };
  /** Стерти сховище іншого імені; нотатка зникає, коли стерто чи коли воно вже не наше. */
  const wipe = () => room({ local: [], session: [] }, WIPE_MS).then(() => note(false), (e) => { if (e?.message === 'foreign') note(false); });

  /** Картинка, яку можна показати: рядок правильного вигляду ще не картинка. */
  async function decodes(full) {
    const img = new win.Image();
    img.src = full;
    try { await img.decode(); } catch { return false; }
    return img.naturalWidth > 0;
  }

  /**
   * Одна картинка: `{path, width, height, boot: {seed, at, cookie}, snapshot: {local, session}, job, looked}` → перевірена відповідь кадру (`cleanShot`) або
   * `{miss}`. Замок спільний для всіх вікон канваса й тримається всі три кадри: сховище іншого імені в них одне. Після кадру сторінки, вдалого чи ні,
   * воно стирається; вікно, закрите посередині, лишає нотатку, за якою наступна оболонка стирає. `looked()` — водій уже раз подивився на сторінку.
   */
  async function take({ path, width, height, boot, snapshot, job, looked }, ms) {
    if (!twin()) return { miss: 'look' };
    if (stolen.has(pageOf(path))) return { miss: 'focus' };
    try {
      return await locks.request(LOCK, { signal: win.AbortSignal.timeout(lockMs) }, async () => {
        const end = Date.now() + ms;
        const left = () => end - Date.now();
        note(true);
        try {
          /* Сторінку вантажать ЛИШЕ після `filled` з `ok: true`: кадр без кімнати лишив би в порожньому сховищі дані без мітки, і воно стало б чужим назавжди. */
          try { await room(snapshot, left()); } catch (e) { return { miss: e?.message === 'foreign' ? 'foreign' : 'room' }; }
          const out = await inFrame(path, { width, height, name: JSON.stringify(boot), watched: true }, async (ask) => {
            await ask((d) => d?.dc === 'ready', left());
            const id = nonce();
            const reply = await ask((d) => {
              if (d?.dc === 'looked' && d.nonce === id) { looked?.(); return false; }
              return (d?.dc === 'shot' || d?.dc === 'miss') && d.nonce === id;
            }, left(),
              (post) => post({ dc: 'shoot', nonce: id, job: { ...job, ms: Math.max(0, left()) } }));
            return cleanShot(reply, job.side);
          });
          return out.full && !(await decodes(out.full)) ? { miss: 'capture' } : out;
        } catch (e) {
          return { miss: ['gone', 'focus'].includes(e?.message) ? e.message : 'time' };
        } finally {
          await wipe();
        }
      });
    } catch { return { miss: 'busy' }; }
  }

  /* Без нотатки на старті не вантажиться нічого. */
  let left = false;
  try { left = win.localStorage.getItem(NOTE) === '1'; } catch { /* так само */ }
  if (left && twin()) locks.request(LOCK, {}, wipe).catch(() => {});

  return { take, can: () => !!twin() };
}
```

Create `app/turn-shot.js`:

```js
/* Коли й що знімати для картки «Що змінилось» (C2). Обидві картинки беруться з ЧИСТОГО прихованого кадру на іншому імені сервера, не з рамки на
 * екрані: дизайнер її прокручує, відкриває меню, крутить тюнер. Картинка належить відбитку: знята лише тоді, коли відбиток ітерації той самий до
 * кадру й після ПЕРШОГО погляду водія (він тільки росте, тож такий самий був і під час завантаження); далі кадр лише порівнює вже завантажене.
 * Без власного DOM канваса: сторінку на екрані, кадр, мережу й годинник дають аргументи. Незавершені пари живуть лише в памʼяті вікна, що відправило
 * хід: у знімку сховищ може бути вхід. */
import { NEVER } from './shot-wire.js';
import { marksOf, textAnchor, themeOf } from './turn-picture.js';

/** Усе, що триває один кадр сторінки: заповнення сховища, завантаження, очікування, що стане, і знімки; і так само — запит відбитка. */
export const LIFE_MS = 20000;
/** Журнал ходу, збережене «було», запис картинки: довше не чекаємо, щоб один завислий запит не спинив усі пари. */
export const CALL_MS = 10000;
export const TRIES = 3;
export const KEPT = 20;
export const MAX_AGE_MS = 6 * 3600 * 1000;
/** Сховища й cookie разом, у знаках: більше — картки нема. */
export const SNAPSHOT_MAX = 2 * 1024 * 1024;
const HOPELESS = ['stale', 'not-found', 'no-chat', 'bad-request', 'too-large'];

/** Шлях чистої копії сторінки, що в рамці: той самий шлях, запит і хеш, без шару й інспектора (`bare=1`), з водієм кадру (`shot=1`), із задачею в
 *  префіксі. Не `/commented` (прототип переписав адресу, сирий файл) — `null`: таку сторінку заново не відкрити. */
export function pictureAddress(location, task) {
  if (!location.pathname.endsWith('/commented')) return null;
  const q = new URLSearchParams(location.search);
  q.delete('host');
  q.set('bare', '1');
  q.set('shot', '1');
  return `/t/${encodeURIComponent(task)}/commented?${q}${location.hash || ''}`;
}

/** Стан флоу й хеш тієї адреси: «Показати на макеті» веде саме в них. */
export function pictureState(location) {
  const q = new URLSearchParams(location.search);
  for (const k of ['it', 'page', 'host', 'bare', 'shot', 'ch']) q.delete(k);
  return { state: [...q].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&'), hash: location.hash || '' };
}

/** Що сторінка прочитала б зі сховищ і cookie ЦІЄЇ миті; `null` — завелике. */
export function takeSnapshot(win) {
  let size = 0;
  const read = (name) => {
    const out = [];
    try {
      const store = win[name];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i), v = store.getItem(k);
        size += k.length + v.length;
        out.push([k, v]);
      }
    } catch { /* сховище заборонене: сторінка його теж не прочитала б */ }
    return out;
  };
  const local = read('localStorage'), session = read('sessionStorage');
  let cookie = '';
  try { cookie = String(win.document.cookie || ''); } catch { /* так само */ }
  return size + cookie.length > SNAPSHOT_MAX ? null : { local, session, cookie };
}

/** Обіцянка, але не довше за `ms`. */
const within = (promise, ms) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('life')), Math.max(0, ms));
  promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});

/**
 * `page()` → `{space, task, it, page, win}` сторінки на екрані або `null` · `frames` — `{take, can}` (`turn-shot-frames.js`) ·
 * `stamp(entry)` → відбиток ітерації з сервера · `turnStamps(entry)` → `{start, end}` · `post(entry, body)` · `pictureData(entry)` → збережене «було» ·
 * `space()` · `report(n)` · `visible()`.
 */
export function createTurnShot({ page, frames, stamp, turnStamps, post, pictureData, space = () => null, report = () => {}, visible = () => true,
  now = () => Date.now(), seed = () => Math.floor(Math.random() * 4294967296), life = LIFE_MS, call = CALL_MS }) {
  let entries = [];
  const save = () => { entries = entries.slice(-KEPT); report(entries.length); };
  const drop = (e) => { entries = entries.filter((x) => x !== e); save(); };
  const fail = (e) => { e.fails += 1; if (e.fails >= TRIES) drop(e); else save(); };
  const taking = new Set();                                    // ходи, чиє «було» ще знімається
  let lane = Promise.resolve(), busy = false, befores = 0;     // `befores` — «було», що ще знімаються: вони йдуть перед «стало», яке не почалось
  /** Прихований кадр — один за раз. */
  const inLane = (job) => { const out = lane.then(job, job); lane = out.catch(() => {}); return out; };

  /** Одна картинка з чистого кадру. `want` — відбиток, якому вона мусить належати (`null` — будь-який, але сталий).
   *  → відповідь кадру з `stamp` · `{never}` — цій парі вже не бути · `{miss}` — не вийшло цього разу. */
  async function shoot(e, job, want) {
    const first = await within(stamp(e), life);
    if (typeof first !== 'number') return { miss: true };
    if (want !== null && first !== want) return { never: 'stamp' };
    const { local, session, cookie } = e.snapshot;
    let seen = null;                                             // відбиток у мить першого погляду: короткий хід пише вже під час другого
    const got = await frames.take({ path: e.address, width: e.width, height: e.height, boot: { seed: e.seed, at: e.at, cookie }, snapshot: { local, session },
      job: { ...job, want: { width: e.width, height: e.height, dpr: e.dpr, theme: e.theme } },
      looked: () => { seen ||= within(stamp(e), life).catch(() => null); } }, life);
    if (got.miss) return NEVER.includes(got.miss) ? { never: got.miss } : { miss: true };
    if ((await (seen || within(stamp(e), life))) !== first) return { never: 'stamp' };
    return { ...got, stamp: first };
  }

  const takeBefore = (e) => inLane(() => shoot(e, { side: 'before', chains: e.marks.chains, text: e.marks.text }, null));

  /** «Було» знімається один раз: пізніше сторінка вже інша, тож невдача — пари нема. */
  async function keep(e, job) {
    taking.add(e.turn);
    try {
      const r = await job;
      if (!entries.includes(e)) return;
      if (r.never || r.miss) return drop(e);
      await within(post(e, { chat: e.chat, turn: e.turn, side: 'before', dataUrl: r.full }), call);
      e.stamp = r.stamp;
      e.before = { box: r.box, rel: r.rel, chain: r.chain, inside: r.inside, resources: r.resources };
      save();
    } catch {
      drop(e);
    } finally { taking.delete(e.turn); }
  }

  /** Мітки пінів (чи першого тексту, коли пінів нема). Починаються тут же, у мить відправки, а доходять згодом: відправка їх не чекає. Посилання
   *  на елементи живуть лише тут. → `{ marks, taken }`: `taken` — причина, чому картки не буде, або порожньо. */
  function takeMarks(els, text, win, fingerprint) {
    const marks = { chains: [], text: [] };
    const taken = marksOf(text ? [text] : els, win, fingerprint).then((m) => {
      if (m.why) return m.why;
      if (text) marks.text = m.chains[0]; else marks.chains = m.chains;
      return '';
    }, () => 'marks');
    return { marks, taken };
  }

  /** Те, що треба запамʼятати про сторінку в мить відправки (синхронно: пізніше вона вже інша). */
  function readSpec(ids) {
    const p = frames.can() ? page() : null;
    const layer = p?.win.CommentLayer;
    if (!layer?._algo) return null;
    const { win } = p;
    const address = pictureAddress(win.location, p.task);
    const snapshot = address ? takeSnapshot(win) : null;
    if (!snapshot) return null;
    const els = (layer.comments || []).filter((c) => ids.includes(c.id) && c._el?.isConnected).map((c) => c._el);
    const text = els.length ? null : textAnchor(win);
    return { space: p.space, task: p.task, it: p.it, page: p.page, address, snapshot, ...pictureState(win.location), seed: seed(), at: Math.floor(now() / 1000) * 1000,
      width: win.innerWidth, height: win.innerHeight, dpr: win.devicePixelRatio, theme: themeOf(win),
      ...takeMarks(els, text, win, layer._algo.fingerprint),
      total: ids.length };
  }

  /** Відправка пішла: `ids` — піни пачки. Повертає те, чим її завершити; саму відправку ніщо тут не чекає. */
  function sending(ids) {
    const list = [...ids];
    let spec = null;
    try { spec = readSpec(list); } catch { spec = null; }        // картинка ніколи не ламає відправку
    /* Без сторінки («Огляд», «Задачі») нової пари нема, але наявна все одно переїжджає за злитим повідомленням. */
    let job = null;
    if (spec) {
      befores += 1;
      job = spec.taken.then((why) => (why ? { never: why } : takeBefore(spec))).catch(() => ({ miss: true }));
      job.then(() => { befores -= 1; });
    }
    return {
      sent(turn, chat) {
        if (!turn?.id) return Promise.resolve();
        const held = entries.find((e) => e.turn === turn.id);                  // друге повідомлення в той самий хід черги: пара вже є
        if (held) { held.total += list.length; if (chat) held.chat = chat; save(); return job ? job.then(() => {}) : Promise.resolve(); }   // злите в іншу розмову — пара за нею
        if (!spec) return Promise.resolve();
        const e = { ...spec, turn: turn.id, chat, stamp: null, before: null, end: null, fails: 0 };
        entries.push(e);
        save();
        return keep(e, job);
      },
    };
  }

  /** Хід знято з черги: пара зі знімком сховищ не чекає своїх шести годин. */
  function cancelled(turn) {
    const e = entries.find((x) => x.turn === turn);
    if (e) drop(e);
  }

  /** Старт і кінець ходу — з журналу розмови ХОДУ, хоч би яка розмова була на екрані. */
  async function learn(e) {
    const said = await within(turnStamps(e), call);
    if (!said?.start) return;                                    // хід ще в черзі
    const start = said.start[e.it];
    const end = said.end ? said.end[e.it] : null;
    /* Сторінку змінив хтось раніше, ніж хід почався (попередній хід черги), або хід не змінив цієї ітерації — картки нема. */
    if (start !== e.stamp || end === undefined || end === start) return drop(e);
    e.end = end;
    save();
  }

  /** Не більше одного кадру «стало» за виклик. */
  async function tick() {
    if (busy || !entries.length || !visible()) return;
    busy = true;
    let e = null;
    try {
      for (e of [...entries]) {
        if (now() - e.at > MAX_AGE_MS || (space() !== null && e.space !== space())) { drop(e); continue; }      // прострочена чи з іншого простору
        if (e.end === null && !taking.has(e.turn)) await learn(e);
      }
      e = entries.find((x) => !taking.has(x.turn) && x.end !== null);
      if (!e) return;
      const prior = await within(pictureData(e), call);
      if (befores) return;                                       // нова відправка: її «було» важливіше, «стало» почекає наступного виклику
      const r = await inLane(() => shoot(e, { side: 'after', before: e.before, prior, resources: e.before.resources }, e.end));
      if (r.never) return drop(e);                               // зокрема `same`: ця ділянка не змінилась
      if (r.miss) return fail(e);
      await within(post(e, { chat: e.chat, turn: e.turn, side: 'after', dataUrl: r.full,
        meta: { it: e.it, page: e.page, theme: e.theme, width: e.width, before: e.stamp, after: e.end, pins: e.before.inside, total: e.total, box: r.box, selector: r.selector, state: e.state, hash: e.hash } }), call);
      drop(e);
    } catch (err) {
      if (e && entries.includes(e)) { if (HOPELESS.includes(err?.code)) drop(e); else fail(e); }
    } finally { busy = false; }
  }

  return { sending, cancelled, tick };
}
```

**Edit 22: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
import { realBackground, shippedLib, libSources, freezeEndless, repairClone, FLASH_ID } from './shot-page.js';
```

Replace with:

```js
import { realBackground, shippedLib, libSources, freezeEndless, holdEndless, repairClone, FLASH_ID } from './shot-page.js';
```

**Edit 23: `commenter/src/comment-layer.js`**

Find (exactly once):

```js

    // target = an element. Element renders are the only html2canvas path that
```

Replace with:

```js

    // Порядок, спільний для обох знімків (піна й ділянки): тло з `under`, заморозка живої сторінки, у клоні спершу `clonedRoot` (рамка цілі),
    // тоді значення анімацій, кольори й ремонт того, чого бібліотека не малює; мітки з живої сторінки знімаються одразу після клону. `clonedRoot(doc, el)` повертає вузол, чиї
    // кольори переписати, або `null`, коли в клоні нема чого готувати. Кидає те саме, що й бібліотека.
    async _rasterize(h2c, node, under, options, skip, clonedRoot) {
      const toRgba = canvasColorConverter(document);
      let ground = '#ffffff';
      try {
        const prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
        ground = realBackground(under, (n) => getComputedStyle(n), toRgba, prefersDark);
      } catch (e) { /* білий, як було */ }
      let still = { apply() {}, undo() {} };
      const onclone = (doc, el) => {
        const root = clonedRoot(doc, el);
        if (!root) return;
        // Спершу значення анімацій, яких клон не доведе сам, бо серед них теж бувають сучасні кольори; потім переходи в клоні вимкнути, а
        // color-mix/oklab/oklch… переписати в rgba — html2canvas їх не розбирає.
        try { still.apply(doc); } catch (e) { /* збій заморозки не губить знімок, що вдався б і так */ }
        try { normalizeClone(doc, root, toRgba); } catch (e) { /* те саме для нормалізації */ }
        // Ділянка знімка в координатах вікна клона: ремонт не витрачає строк на те, чого в кадрі нема. Знімок елемента її не має: там це сама ціль.
        const view = doc.defaultView;
        const area = options.width ? { left: options.x - (view.scrollX || 0), top: options.y - (view.scrollY || 0), width: options.width, height: options.height } : undefined;
        return repairClone(doc, root, { scale: options.scale, area }).catch(() => { /* без ремонту знімок такий, як був */ });
      };
      try {
        try { still = freezeEndless(document, (n) => getComputedStyle(n)); } catch (e) { /* без заморозки, як було */ }
        let walked = false;
        const run = h2c(node, { ...options, backgroundColor: ground, ignoreElements: (n) => { walked = true; return skip(n); }, onclone });
        /* 1.4.1 обходить і клонує документ синхронно, ще в цьому виклику: мітки з живої сторінки знімаються одразу. Інша збірка, що обхід
           відклала (`walked` ще хибний), отримає їх цілими, а зніме `finally`. */
        if (walked) still.undo();
        return await raceTimeout(run, 8000);
      } finally { still.undo(); }
    },

    // Картинка ділянки сторінки для картки «Що змінилось» (C2), лише в прихованому кадрі: `box` — у координатах документа. `{ full }` або `{ miss }`.
    async _captureRegion(box) {
      try {
        const h2c = await this._shotLib();
        if (!h2c) return { miss: 'no-lib' };
        try { holdEndless(document); } catch (e) { /* без спільної миті два погляди не зійдуться, і картки не буде */ }
        const canvas = await this._rasterize(h2c, document.documentElement, document.body,
          { x: box.x, y: box.y, width: box.w, height: box.h, scale: shotScale(box.w, box.h, window.devicePixelRatio), useCORS: true, logging: false },
          (n) => !!n.hasAttribute && (n.hasAttribute('data-comment-layer') || n.hasAttribute('data-canvas-inspector')),
          (doc) => doc.body);
        if (canvas === SHOT_TIMEOUT) return { miss: 'timeout' };
        if (!canvas) return { miss: 'render' };
        return { full: await canvasToJpegDataUrl(fitCanvas(canvas, SHOT_FULL_MAX), 0.85) };
      } catch (e) { return { miss: 'render' }; }
    },

    // target = an element. Element renders are the only html2canvas path that
```

**Edit 24: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
        let ground = '#ffffff';
        try {
          const prefersDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
          ground = realBackground(target.parentElement || target, (n) => getComputedStyle(n), canvasColorConverter(document), prefersDark);
        } catch (e) { /* білий, як було */ }
        const base = { backgroundColor: ground, scale: shotScale(r.width, r.height, window.devicePixelRatio), useCORS: true, logging: false };
```

Replace with:

```js
        const base = { scale: shotScale(r.width, r.height, window.devicePixelRatio), useCORS: true, logging: false };
```

**Edit 25: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
        const onclone = (doc, el) => {
          if (!el || !el.style) return;
```

Replace with:

```js
        const clonedRoot = (doc, el) => {
          if (!el || !el.style) return null;
```

**Edit 26: `commenter/src/comment-layer.js`**

Find (exactly once):

```js
          // Спершу значення анімацій без кінця, бо серед них теж бувають сучасні кольори; потім переходи в клоні вимкнути, а color-mix/oklab/oklch…
          // переписати в rgba — html2canvas їх не розбирає.
          try { still.apply(doc); } catch (e) { /* збій заморозки не губить знімок, що вдався б і так */ }
          try { normalizeClone(doc, el, canvasColorConverter(document)); } catch (e) { /* те саме для нормалізації */ }
          return repairClone(doc, el, { scale: base.scale }).catch(() => { /* без ремонту знімок такий, як був */ });
        };
        let canvas, still = { apply() {}, undo() {} };
        try {
          try { still = freezeEndless(document, (n) => getComputedStyle(n)); } catch (e) { /* без заморозки, як було */ }
          const scope = shotScope(target, trim.roots);
          let walked = false;
          const run = h2c(target, { ...base, ignoreElements: (node) => { walked = true; return scope(node); }, onclone });
          /* 1.4.1 обходить і клонує документ синхронно, ще в цьому виклику: мітки з живої сторінки знімаються одразу. Інша збірка, що обхід
             відклала (`walked` ще хибний), отримає їх цілими, а зніме `finally`. */
          if (walked) still.undo();
          canvas = await raceTimeout(run, 8000);
        } catch (e) { return { miss: 'render' }; } finally { still.undo(); }
```

Replace with:

```js
          return el;
        };
        let canvas;
        try {
          canvas = await this._rasterize(h2c, target, target.parentElement || target, base, shotScope(target, trim.roots), clonedRoot);
        } catch (e) { return { miss: 'render' }; }
```

**Edit 27: `commenter/src/shot-page.js`**

Find (exactly once):

```js
/** Мить, у якій завмирає кожна анімація без кінця в ПРИХОВАНОМУ кадрі: обидва завантаження мають показати ту саму. */
```

Replace with:

```js
/** Прихований кадр: обидва завантаження мають показати ту саму мить, скільки б кожне не чекало на знімок. Анімація без кінця стає на паузу
 *  на `HELD_MS`; скінченна `element.animate()`, яку сторінка не спинила, доводиться до кінця (CSS-анімації й переходи доводить сам клон);
 *  спинені сторінкою та прокрутні не чіпаються: їхню мить задає сторінка. */
```

**Edit 28: `commenter/src/shot-page.js`**

Find (exactly once):

```js
    if (!a.effect || a.effect.getComputedTiming().iterations !== Infinity) continue;
    try { a.pause(); a.currentTime = HELD_MS; } catch (e) { /* анімація на шкалі прокрутки: її час і так визначає прокрутка */ }
```

Replace with:

```js
    if (!a.effect) continue;
    const endless = a.effect.getComputedTiming().iterations === Infinity;
    const css = a.animationName !== undefined || a.transitionProperty !== undefined;
    if (!endless && (css || a.timeline !== doc.timeline || a.playState === 'paused')) continue;
    try {
      if (endless) { a.pause(); a.currentTime = HELD_MS; } else a.finish();
    } catch (e) { /* анімація на шкалі прокрутки (її час і так визначає прокрутка) чи з нульовою швидкістю */ }
```

```bash
(cd commenter && node scripts/build.mjs)
```

- [ ] **Step 4: green** (recorded). `shot-wiring` 13, `shot-page` 26, `shot-repair` 26, `shot-colors` 9, `turn-shot` 35, `turn-shot-frames` 25, `shot-wire` 4, `turn-wiring` 4, `commenter-stamp` 2, `agent-context-chips` 15, `agent-review-fixes` 7, `agent-mode` 104, `turn-picture` 82; Python `test_agent_pictures` 29, `test_agent_hub` 162.
- [ ] **Step 5: mutation rows** (121): `c2-bare c2-shot-flag c2-host c2-task-address c2-stamp-before c2-never c2-fails c2-unchanged-it c2-hidden-tab c2-hopeless c2-pins-inside c2-pair c2-second c2-state c2-old c2-space c2-snap-once c2-snap-size c2-life-stamp c2-no-twin c2-wire-code c2-wire-kind c2-wire-size c2-wire-box c2-wire-after c2-twin c2-lock c2-fill-ok c2-msg-source c2-msg-origin c2-left c2-close c2-decode c2-hidden c2-sandbox c2-inert c2-send c2-retry-pin c2-tick c2-overview c2-stamp-task c2-option c2-space-wire c2-frames-wire c2-share-held c2-stuck-screen c2-share-order c2-share-marks c2-share-late c2-share-end c2-share-dark c2-region-hold c2-region-skip c2-hold-time c2-hold-pause c2-hold-script c2-hold-css c2-hold-scroll c2-hold-paused c2-lv-capture c2-lv-anchor c2-lv-late c2-lv-seed c2-lv-push c2-lv-storage c2-lv-state c2-lv-twin c2-lv-foreign c2-wire-mark c2-wire-plain c2-share-repair c2-marks-why c2-area c2-foreign-miss c2-foreign-never c2-disown c2-marks-first c2-lv-wipe-foreign c2-stamp-after c2-stamp-look c2-before-once c2-queue-moved c2-befores c2-held-total c2-moved c2-cancelled c2-call-journal c2-call-data c2-cancel-hook c2-wipe c2-msg-nonce c2-looked-call c2-note-set c2-note-keep c2-note-start c2-lv-inert c2-lv-look c2-room-first c2-after-waits c2-late-before c2-before-after-row c2-awaiting c2-net-off c2-net-hidden c2-net-body c2-net-reload c2-net-into c2-net-certain c2-net-gesture c2-net-typing c2-net-repaint c2-net-forget c2-net-front c2-net-back c2-net-inner c2-net-shadow c2-net-listen c2-net-page c2-net-never c2-lv-net c2-lv-net-reload`
- [ ] **Step 6: commit**

```bash
git add -- app/agent-mode.js app/agent_hub.py app/app.js app/shot-wire.js app/turn-picture.js app/turn-shot-frames.js app/turn-shot.js app/vendor/comment-layer.min.js commenter/build-stamp.json commenter/src/comment-layer.js commenter/src/shot-page.js commenter/test/shot-page.test.mjs commenter/test/shot-wiring.test.mjs tests/shot-wire.test.mjs tests/test_agent_pictures.py tests/turn-picture.test.mjs tests/turn-shot-frames.test.mjs tests/turn-shot.test.mjs tests/turn-wiring.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): the window takes the picture before and after a turn" -m "Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>" -- app/agent-mode.js app/agent_hub.py app/app.js app/shot-wire.js app/turn-picture.js app/turn-shot-frames.js app/turn-shot.js app/vendor/comment-layer.min.js commenter/build-stamp.json commenter/src/comment-layer.js commenter/src/shot-page.js commenter/test/shot-page.test.mjs commenter/test/shot-wiring.test.mjs tests/shot-wire.test.mjs tests/test_agent_pictures.py tests/turn-picture.test.mjs tests/turn-shot-frames.test.mjs tests/turn-shot.test.mjs tests/turn-wiring.test.mjs
```

## Built otherwise: Task 5 (up to `b743c1b8`)

- **The card sets its own text colour** (`1f70646e`): it inherited near-black from the panel onto a dark card, and the title could not be read.
- **The frame of the picture takes the proportion of the picture** (`cc788f73`), not a fixed 2:1: `box.w / box.h` of the row kept between 1.6 and 4.5 (`contain` beyond), 2:1 without a usable `box`; one value for both sides.
  Why: a wide, low region sat between two empty bands.
- **The holder** (`a741e4b5`): one empty hidden frame on the other host name per window, kept as long as the window lives. Why: when no process of that name exists, Chromium itself moves the focus as such a frame starts one,
  and a click into the mockup at that moment is lost. Letters lost over raw CDP, the click 0 to 50 ms after the insertion of the frame: without the holder 75 of 200 trials with the net off and 66 of 200 with it,
  with the holder 0 of 216 with the net off (and 0 of 24 whole pictures with it). It costs one more renderer, about 111 to 116 MB resident (shared memory included).
  It sits in a closed shadow root (`90b45915`); a holder that loads a second time is put anew, at most three times (`3c952a32`). `127.0.0.1` serves no worker script from the root or the app folder (`3c952a32`).
- **The net stays beside the holder:** it answers a page that takes the focus itself. The mutation that switches the whole net off is still killed.
- **The focus case drives the browser by raw CDP** (`faec5caa`, `tests/live/agent-turn-focus.test.mjs`): under Playwright the fault shows in about 7 % of trials against 37 % over raw CDP, too rarely for a guard that must be able to fail.
- **The short-turn case writes after the first look at the page** (`eca3dea8`; about 3.4 s after the send in the one measured run), not after a number of seconds: an earlier write gets no card, by design.
- **The card** (`3a86b30c`): a second «show» does not leave the outline on the element, a gone element means a scroll to the region, the buttons are named by side and card.

## Task 5: The card

**Dedicated reviewer:** no. **What the designer gets:** «Що змінилось» under the summary of the turn.

**Design.** The model inserts the row under the summary of its turn and replaces an older one; the view is DS segment and button plus two pictures in a box of fixed
proportion (2:1, so switching moves nothing); the chosen side survives a repaint. «Показати на макеті» goes to the page of the card first (the way a jump to a pin
does), then outlines the found element, else scrolls to the region. The live file is written here.
- The focus key of the panel carries `data-turn`, and the focus on «Було / Стало» survives a repaint as well.
- A picture that fails to load hides the card. The turn is remembered as gone (pruned) only when the server answers 404: nothing is drawn for it any more, so
  nothing jumps. Any other failure (the canvas restarts, a slow disk) is tried again at the next paint of the list.
- **`hidden` works on the card and inside it:** the classes of the DS set `display` and would beat the attribute, so the card has its own rule for `[hidden]`.
- **Narrow panel:** one column that may shrink, and the head wraps. Tried with the real styles at 300, 360 and 420 px, both languages, the longest title and the
  badge: nothing sticks out (the shell has a dark theme only).
- The picture button has an `aria-label` with the title of the card; no visible caption.
- When the page of the card is not the one on the screen, the header carries the badge of prototype v5, «Не відкрита».
- A click on the picture does what a click on a pin's picture does in the panel: the surface on the screen («Макет», «Огляд», «Флоу») shows it full size; where
  there is no such surface the picture is disabled.

- [ ] **Step 1: tests**

**Edit 1: `tests/agent-card-guard.test.mjs`**

Find (exactly once):

```js
  return { ...s, agm, chat, card, click };
}

test("дві відкриті картки: клік відповів на другу — той самий курсор на першій ще GUARD_MS нічого не дозволяє", () => {
```

Replace with:

```js
  return { ...s, agm, chat, card, click };
}

test("картинка ходу, що прийшла пізно, зсуває відкриту картку — утримання", () => {
  const s = shell(), id = "t-000000000001";
  for (const ev of [{ type: "user", text: "a", turn: id }, { type: "turn", phase: "start", id }, { type: "turn", phase: "end", id, results: {} }]) applyEvent(s.chat, ev);
  s.stamp(0); s.card("a"); s.stamp(10000);
  applyEvent(s.chat, { type: "picture", turn: id }); s.stamp(20000);
  assert.equal(s.click("a", 20100), false); assert.equal(s.click("a", 20000 + GUARD_MS), true);
});

test("дві відкриті картки: клік відповів на другу — той самий курсор на першій ще GUARD_MS нічого не дозволяє", () => {
```

**Edit 2: `tests/agent-history-wiring.test.mjs`**

Find (exactly once):

```js
  const given = { agm, agentHost: { querySelector: () => panel }, agmKeptAsks: null, agmPainted: null, agmLeft: null, agmAtEnd, agmCards: {}, agmStampCards: () => {}, agmFocusKey: () => null, agmRefocus: () => {}, openAsks, printsOf, pickedStillValid,
```

Replace with:

```js
  const given = { agm, agentHost: { querySelector: () => panel }, agmKeptAsks: null, agmPainted: null, agmLeft: null, agmAtEnd, agmCards: {}, agmStampCards: () => {}, attachPictures: () => {}, agmSides: new Map(), agmShotView: () => ({}), agmFocusKey: () => null, agmRefocus: () => {}, openAsks, printsOf, pickedStillValid,
```

**Edit 3: `tests/agent-mode-css.test.mjs`**

Find (exactly once):

```js
for (const f of ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js"]) {
```

Replace with:

```js
for (const f of ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js", "app/turn-card.js"]) {
```

**Edit 4: `tests/agent-mode-css.test.mjs`**

Find (exactly once):

```js
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
```

Replace with:

```js
  const markup = ["app/agent-views.js", "app/agent-render.js", "app/agent-history.js", "app/agent-ring.js", "app/turn-card.js", "app/agent-mode.js", "app/flow-edits-view.js", "app/app.js", "app/index.html"].map(read).join("\n");
```

**Edit 5: `tests/live-ports.test.mjs`**

Find (exactly once):

```js

test("бази портів живих тестів не перетинаються", () => {
```

Replace with:

```js

/* Оболонка на `localhost`: Chromium пробує `[::1]` першим, а сервер слухає лише `127.0.0.1`. Коли порт лежить у діапазоні вихідних зʼєднань (macOS і
 * Windows — з 49152, Linux — з 32768), ядро часом дає вихідний порт, рівний порту сервера: сокет зʼєднується сам із собою, замість модуля приходить
 * власний запит (`ERR_INVALID_HTTP_RESPONSE`), і канвас не піднімається. Це не повільна машина: межу очікування не підіймати, а порт брати нижчий. */
const SELF_CONNECT_FROM = 32768;
const OPENS_LOCALHOST = /replace\(\s*["']127\.0\.0\.1["']\s*,\s*["']localhost["']\s*\)|goto\([^)]*localhost/;

test("живий файл, що відкриває оболонку на `localhost`, тримає всі бази портів нижче 32768", () => {
  const files = readdirSync(LIVE).filter((x) => x.endsWith(".test.mjs") && OPENS_LOCALHOST.test(readFileSync(path.join(LIVE, x), "utf8")));
  assert.ok(files.includes("agent-turn-picture.test.mjs"), "свідок: регексп бачить відкриття на `localhost`");
  const high = bases().filter((b) => files.includes(b.file) && b.port + 99 >= SELF_CONNECT_FROM).map((b) => `${b.file}:${b.name} ${b.port}`);
  assert.deepEqual(high, [], `порт із діапазону вихідних зʼєднань:\n${high.join("\n")}`);
});

test("бази портів живих тестів не перетинаються", () => {
```

Create `tests/live/agent-turn-picture.test.mjs`:

```js
/**
 * «Що змінилось» (C2) у справжньому браузері проти ПІДРОБНОГО `claude`: те, чого без браузера не перевірити, — рендер ділянки, порівняння картинок,
 * прихований кадр і вигляд картки. Подію `picture` несе справжній `EventSource`. Файл макета править САМ тест, поки хід чекає дозволу: підробка файлів не пише.
 *   1 пін → відправка → правка файла → кінець ходу: картка з двома різними картинками, «Стало» першим, «Було» перемикається, найдовша задача головного потоку
 *   2 без піна й без правки файла: картки нема
 *   3 бібліотека знімка береться з Deai: жодного запиту назовні
 * Браузер — як у дизайнера: сховища чужих рамок РОЗДІЛЕНІ й невидимі вкладки пригальмовані (Playwright за замовчуванням вимикає і те, і те).
 * Оболонка відкрита на `localhost`, прихований кадр вантажиться з `127.0.0.1` того самого сервера.
 */
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { guardRealDeai } from "./_spaces-kit.mjs";
import { P, addPin, boot as bootKit, field, openInside, persisted, send } from "./_agent-kit.mjs";
import { waitBarReady } from "./_spaces-kit.mjs";

const CARD_PORT_BASE = 17100;
const LATE_PORT_BASE = 17200;
const BUSY_PORT_BASE = 17300;
const ABOVE_PORT_BASE = 17400;
const STORE_PORT_BASE = 17500;
const STATE_PORT_BASE = 17600;
const SPIN_PORT_BASE = 17700;
const SHUFFLE_PORT_BASE = 17800;
const DATE_PORT_BASE = 17900;
const CHART_PORT_BASE = 18100;
const CLOCK_PORT_BASE = 18200;
const SPIN_REAL_PORT_BASE = 18300;
const SHUFFLE_REAL_PORT_BASE = 18400;
const DATE_REAL_PORT_BASE = 18500;
const FOCUS_PORT_BASE = 18600;
const NONE_PORT_BASE = 18700;
const NAVIGATE_PORT_BASE = 18800;
const FOREIGN_PORT_BASE = 18900;
const IP_PORT_BASE = 21100;
const TINT_PORT_BASE = 21200;
const OPEN_PORT_BASE = 21300;
const TYPE_PORT_BASE = 21400;
const MODAL_PORT_BASE = 21500;
const SHORT_PORT_BASE = 21600;
const DENSE_PORT_BASE = 21700;
const THEFT_PORT_BASE = 21800;
const OWN_PORT_BASE = 21900;
const EMBED_PORT_BASE = 22100;
const LOADFOCUS_PORT_BASE = 22200;
const WINDOWS_PORT_BASE = 22300;
const DATA_PORT_BASE = 22400;
const BADGE_PORT_BASE = 22500;

/* Прапори Playwright, що роблять браузер НЕ таким, як у людини: розділення сховищ і гальмування фону вимкнені. Рядок мусить збігтися дослівно —
   інакше прапор лишиться, і тест 7 (дані дизайнера на `127.0.0.1` мусять пережити знімок) це покаже. */
const OFF = ["AvoidUnnecessaryBeforeUnloadCheckSync", "BoundaryEventDispatchTracksNodeRemoval", "DestroyProfileOnBrowserClose", "DialMediaRouteProvider",
  "GlobalMediaControls", "HttpsUpgrades", "LensOverlay", "MediaRouter", "PaintHolding", "ThirdPartyStoragePartitioning", "BlockOriginHeaderModificationOnRedirect",
  "Translate", "AutoDeElevate", "OptimizationHints", "msForceBrowserSignIn", "msEdgeUpdateLaunchServicesPreferredVersion"];
const LAUNCH = { channel: "chromium", ignoreDefaultArgs: ["--disable-features=" + OFF.join(","), "--disable-background-timer-throttling",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-popup-blocking", "--disable-ipc-flooding-protection"] };

let browser;
test.before(async () => { browser = await chromium.launch(LAUNCH); });
test.after(async () => { await browser?.close(); });
/** Як `boot` набору, але оболонка — на `localhost`: картинка ходу є лише там. */
const boot = (...a) => bootOn(browser, ...a);
async function bootOn(on, ...a) {
  const kit = await bootKit(on, ...a);
  kit.ip = kit.server.url;
  /* Набір сіє місце панелі в КОЖНУ рамку, і кімната побачила б чуже сховище; у браузері людини цього нема. */
  await kit.context.addInitScript(() => { if (location.pathname === "/app/shot-room.html") localStorage.removeItem("dc-agent-place"); });
  await kit.page.goto(`${kit.server.url.replace("127.0.0.1", "localhost")}/app/`);
  await waitBarReady(kit.page, 15000);
  return kit;
}

async function finishTurn(page) {
  const until = Date.now() + 20000;
  while (Date.now() < until && !(await page.locator(`${P} .agc-turn:not(.agc-turn--err)`).count())) {
    const allow = page.locator(`${P} .agc-card [data-agm-act="perm"]`).first();
    if (await allow.count()) await allow.click().catch(() => {});
    await page.waitForTimeout(700);
  }
}
const inFrame = (page) => page.frameLocator("#frame");

test("1: картка «Що змінилось» — дві різні картинки однієї ділянки, перемикач, без довгих задач", async (t) => {
  const { page, dirs } = await boot(t, CARD_PORT_BASE, "perm_two_writes");
  const outside = [];
  page.on("request", (r) => { const u = new URL(r.url()); if (/^https?:$/.test(u.protocol) && !["localhost", "127.0.0.1"].includes(u.hostname)) outside.push(u.hostname); });
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await page.evaluate(() => { window.__long = []; new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => e.duration))).observe({ entryTypes: ["longtask"] }); });
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);                              // «було» знято, перевірене й збережене, сховище іншого імені стерте
  writeFileSync(path.join(dirs.t1, "iterations", "it1", "holovna", "index.html"),
    '<!doctype html><html><body><h1 style="color:#c00;font-size:56px">holovna, changed</h1></body></html>');
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 30000 });
  assert.equal(await card.getAttribute("data-v"), "after");
  const shots = await card.locator("img").evaluateAll((imgs) => Promise.all(imgs.map(async (i) => ({ w: (await i.decode(), i.naturalWidth), src: i.getAttribute("src") }))));
  assert.equal(shots.length, 2);
  assert.ok(shots.every((s) => s.w > 0));
  await card.locator('[data-value="before"]').click();
  assert.equal(await card.getAttribute("data-v"), "before");
  assert.equal(await card.locator('img[data-side="after"]').isVisible(), false);
  await card.locator(".agc-shot__pic").click();                  // перегляд — той самий, що в картинки піна
  await inFrame(page).locator(".cllb img").waitFor();
  await inFrame(page).locator(".cllb").click();
  console.log("longest main-thread tasks, ms:", await page.evaluate(() => window.__long.sort((a, b) => b - a).slice(0, 5)));
  assert.deepEqual(outside, [], "бібліотека знімка — з Deai");
  assert.deepEqual(page.__errors, []);
});

test("2: хід, що не змінив макет, картки не дає", async (t) => {
  const { page } = await boot(t, NONE_PORT_BASE, "turn_text");
  await openInside(page);
  await field(page).fill("just answer");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-turn`, { timeout: 20000 });
  await page.waitForTimeout(8000);
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

const HEAD = '<!doctype html><html><body style="margin:0">';
const file = (dirs) => path.join(dirs.t1, "iterations", "it1", "holovna", "index.html");

/** Пін на сторінці з `body`, відправка; повертає, коли «було» вже збережене, а хід стоїть на дозволі. */
async function started(t, base, body, on = browser) {
  const kit = await bootOn(on, t, base, "perm_two_writes");
  writeFileSync(file(kit.dirs), HEAD + body);
  await kit.page.reload();
  await inFrame(kit.page).locator("h1").waitFor();
  await openInside(kit.page);
  await addPin(kit.page, "bigger title", 30, 40);
  await persisted(kit.page, "bigger title");
  await send(kit.page).click();
  await kit.page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await kit.page.waitForTimeout(13000);
  return kit;
}
const sizes = (card) => card.locator("img").evaluateAll((imgs) => Promise.all(imgs.map(async (i) => (await i.decode(), [i.naturalWidth, i.naturalHeight]))));
/** Скільки пікселів кожної картинки картки проходять `test` (вираз від `r`, `g`, `b`). */
const painted = (card, test) => card.locator("img").evaluateAll((imgs, expr) => Promise.all(imgs.map(async (i) => {
  await i.decode();
  const c = document.createElement("canvas");
  c.width = i.naturalWidth; c.height = i.naturalHeight;
  const g = c.getContext("2d");
  g.drawImage(i, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, hit = new Function("r", "g", "b", `return ${expr}`);
  let n = 0;
  for (let k = 0; k < d.length; k += 4) if (hit(d[k], d[k + 1], d[k + 2])) n += 1;
  return n;
})), test);

test("4: сторінка, що дописує дані пізно, дає картинку з даними — по одній на кожен бік", async (t) => {
  const late = (title) => `<h1>${title}</h1><ul id="u"></ul><script>setTimeout(()=>{u.innerHTML="<li style='height:40px;background:#000'>data</li>"},3000)</script>`;
  const { page, dirs } = await started(t, LATE_PORT_BASE, late("late"));
  const posts = [];
  page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
  writeFileSync(file(dirs), HEAD + late("late, changed"));
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  assert.deepEqual(posts, ["after"]);
  const black = await painted(page.locator(`${P} .agc-shot`), "r < 40 && g < 40 && b < 40");
  assert.ok(black.every((n) => n > 5000), `смуга даних є на обох картинках: ${black}`);
});

test("5: дизайнер прокручує й міняє видиму сторінку під час ходу — картинки про це не знають", async (t) => {
  const body = '<h1>title</h1><p style="height:600px">text</p><div style="height:1400px"></div>';
  const { page, dirs } = await started(t, BUSY_PORT_BASE, body);
  await inFrame(page).locator("body").evaluate((b) => { window.scrollTo(0, 900); b.style.background = "#00f"; });
  const scrolls = () => page.evaluate(() => [window.scrollX, window.scrollY, document.body.scrollTop, document.documentElement.scrollTop, document.querySelector("#frame").contentWindow.scrollY]);
  const still = await scrolls();
  writeFileSync(file(dirs), HEAD + body.replace("<h1>title", "<h1 style='color:#c00'>title"));
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 40000 });
  const blue = await card.locator('img[data-side="after"]').evaluate(async (i) => {
    await i.decode();
    const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const x = c.getContext("2d"); x.drawImage(i, 0, 0);
    const [r, g, b] = x.getImageData(2, 2, 1, 1).data;
    return b > 200 && r < 60 && g < 60;
  });
  assert.equal(blue, false, "тло, змінене у видимій рамці, в картинку не потрапило");
  assert.deepEqual((await scrolls()).slice(0, 4), still.slice(0, 4), "`scrollIntoView` прихованого кадру не прокрутив оболонку");
});

test("6: блок, вставлений вище піна, не зсуває картинку", async (t) => {
  const body = '<h1>title</h1><p style="height:600px">text</p>';
  const { page, dirs } = await started(t, ABOVE_PORT_BASE, body);
  writeFileSync(file(dirs), HEAD + '<div style="height:500px;background:#ccc">news</div>' + body.replace("<h1>title", "<h1 style='color:#c00'>title"));
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 40000 });
  const [before, after] = await sizes(card);
  assert.deepEqual(before, after);
  const red = await painted(card, "r > 150 && g < 60 && b < 60");
  assert.deepEqual(red.map((n) => n > 50), [false, true], `ділянка поїхала за піном: на «стало» — той самий заголовок, уже червоний (${red})`);
});

/* Сторінка пише всюди, куди дотягнеться, і підписує кожен запис тим, хто вона: прихований кадр (`127.0.0.1`) чи видима рамка (`localhost`). */
const WRITER = `<script>
  const who = location.hostname === "127.0.0.1" ? "hidden" : "visible";
  window.__got = [];
  addEventListener("storage", (e) => __got.push(e.key + ":" + e.newValue));
  new BroadcastChannel("v").onmessage = (e) => __got.push("bc:" + e.data);
  localStorage.setItem("by-" + who, "1");
  sessionStorage.setItem("by-" + who, "1");
  document.cookie = "who=" + who + "; path=/; max-age=3600";
  if (who === "hidden") document.cookie = "keep=; path=/; max-age=0";
  new BroadcastChannel("v").postMessage(who);
  indexedDB.open("app-" + who);
  const inner = document.createElement("iframe");
  inner.style.display = "none";                        // видиму рамку в ділянці знімок не малює: картки б не було
  inner.srcdoc = "<script>localStorage.setItem('nested-' + parent.who, '1'); parent.localStorage.setItem('parent-' + parent.who, '1')<\\/script>";
  window.who = who;
  document.body.append(inner);
  navigator.serviceWorker.register("sw.js").catch(() => {});
  if (who === "hidden") history.pushState({}, "", location.href);      // лише прихована: її запис і мусить не зʼявитись
</script>`;
const everything = () => new Promise(async (ok) => {
  ok({ keys: [...Object.keys(localStorage), ...Object.keys(sessionStorage)], dbs: (await indexedDB.databases()).map((d) => d.name), cookie: document.cookie,
    workers: (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope) });
});

test("7: прихована сторінка пише, вкладає рамку, реєструє воркер, додає історію — оболонка, видима рамка й дані дизайнера цього не бачать", async (t) => {
  const body = (title) => `<h1>${title}</h1>${WRITER}`;
  const { page, context, dirs, ip } = await boot(t, STORE_PORT_BASE, "perm_two_writes");
  writeFileSync(path.join(path.dirname(file(dirs)), "sw.js"), "self.addEventListener('install', () => self.skipWaiting());");
  /* Дані дизайнера на `127.0.0.1` (канвас відкривали й так): знімок стирає лише РОЗДІЛ сховища під оболонкою. */
  const own = await context.newPage();
  await own.goto(`${ip}/app/shot-room.html`);
  await own.evaluate(() => new Promise((ok) => { localStorage.setItem("mine", "1"); indexedDB.open("mine-db").onsuccess = ok; }));
  writeFileSync(file(dirs), HEAD + body("count"));
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await page.evaluate(() => {
    window.__heard = [];
    addEventListener("storage", (e) => window.__heard.push(e.key + ":" + e.newValue));
    new BroadcastChannel("v").onmessage = (e) => window.__heard.push("bc:" + e.data);
    document.cookie = "keep=1; path=/";
  });
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  const entries = await page.evaluate(() => history.length);
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);
  writeFileSync(file(dirs), HEAD + body("count, changed"));
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });              // картка є — обидва приховані кадри відпрацювали
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 40000 });
  const shell = await page.evaluate(everything);
  const visible = await inFrame(page).locator("body").evaluate(everything);
  for (const [where, got] of [["оболонка", shell], ["видима рамка", visible]]) {
    assert.deepEqual([...got.keys, ...got.dbs].filter((x) => /hidden/.test(x)), [], where);
    assert.ok(!got.cookie.includes("who=hidden"), `${where}: ${got.cookie}`);
  }
  assert.match(shell.cookie, /keep=1/, "вилучення з прихованого кадру справжньої банки не торкнулось");
  assert.ok(shell.keys.includes("nested-visible") && shell.keys.includes("parent-visible"), "вкладена рамка видимої сторінки таки пише");
  assert.deepEqual(await page.evaluate(() => window.__heard.filter((x) => x.includes("hidden"))), []);
  assert.deepEqual(await inFrame(page).locator("body").evaluate(() => window.__got.filter((x) => x.includes("hidden"))), []);
  const mine = await own.evaluate(everything);
  assert.ok(mine.keys.includes("mine") && mine.dbs.includes("mine-db"), JSON.stringify(mine));
  assert.deepEqual([...mine.keys, ...mine.dbs].filter((x) => /hidden/.test(x)), []);
  assert.deepEqual(mine.workers.filter((s) => s.includes("/it-assets/")), [], "воркер прихованої сторінки не виходить за розділ під оболонкою");      // воркер самого канваса (`/app/`) тут свій
  assert.equal(await page.evaluate(() => history.length) - entries, 0, "прихований кадр не додав жодного запису");
});

test("7б: прихована сторінка йде на документ без водія — картки нема, у сховищі оболонки нічого", async (t) => {
  const body = (title) => `<h1>${title}</h1><script>
    if (location.hostname === "127.0.0.1") { localStorage.setItem("left-hidden", "1"); setTimeout(() => location.replace("data.json"), 300); }
  </script>`;
  const { page, dirs } = await started(t, NAVIGATE_PORT_BASE, body("go"));
  writeFileSync(path.join(path.dirname(file(dirs)), "data.json"), "[1]");
  writeFileSync(file(dirs), HEAD + body("go, changed"));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("left-hidden")), null);
});

test("12: сторінка кличе бекенд на `localhost` і виклик не проходить — картки нема", async (t) => {
  const body = (color) => `<h1 style="color:${color}">api</h1><script>fetch("http://localhost:9/api").catch(() => {})</script>`;
  const { page, dirs } = await started(t, FOREIGN_PORT_BASE, body("#000"));
  writeFileSync(file(dirs), HEAD + body("#c00"));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

test("13: канвас, відкритий на `127.0.0.1`, кадрів не робить", async (t) => {
  const { page, dirs, ip } = await boot(t, IP_PORT_BASE, "perm_two_writes");
  await page.goto(`${ip}/app/`);
  await waitBarReady(page, 15000);
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(3000);
  assert.equal(await page.locator("iframe[data-turn-shot]").count(), 0);
  writeFileSync(file(dirs), HEAD + "<h1>changed</h1>");
  await finishTurn(page);
  await page.waitForTimeout(5000);
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

test("14: прихований кадр читає сховище, яке бачить сторінка на екрані: картинка показує стан дизайнера", async (t) => {
  const body = (title) => `<h1>${title}</h1><script>document.body.style.background = localStorage.getItem("tint") || "#fff"</script>`;
  const { page, dirs } = await boot(t, TINT_PORT_BASE, "perm_two_writes");
  writeFileSync(file(dirs), HEAD + body("tint"));
  await page.evaluate(() => localStorage.setItem("tint", "#00c800"));
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);
  writeFileSync(file(dirs), HEAD + body("tint, changed"));
  await finishTurn(page);
  const card = page.locator(`${P} .agc-shot`);
  await card.waitFor({ timeout: 40000 });
  for (const side of ["before", "after"]) {
    const rgb = await card.locator(`img[data-side="${side}"]`).evaluate(async (i) => {
      i.loading = "eager"; await i.decode();
      const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const x = c.getContext("2d"); x.drawImage(i, 0, 0);
      return [...x.getImageData(c.width - 3, c.height - 3, 1, 1).data.slice(0, 3)];
    });
    assert.ok(rgb[1] > 170 && rgb[0] < 40 && rgb[2] < 40, `${side}: ${rgb}`);
  }
});

/* Сторінки, які НЕ стоять на місці: два завантаження мусять дати ту саму картинку (охоронець кадру й два погляди), інакше картки нема. */
const LIVING = {
  spinner: '<div style="width:40px;height:40px;border:4px solid #000;border-top-color:#f00;animation:s 1s linear infinite"></div><style>@keyframes s{to{transform:rotate(360deg)}}</style>',
  shuffle: '<ul id="u"></ul><script>["a","b","c","d","e"].sort(()=>Math.random()-.5).forEach(x=>u.insertAdjacentHTML("beforeend","<li>"+x+"</li>"))</script>',
  date: '<p id="d"></p><script>d.textContent=new Date().toLocaleString("uk-UA",{dateStyle:"full",timeStyle:"short"})</script>',
  chart: '<canvas id="c" width="200" height="80"></canvas><script>fetch("data.json").then(r=>r.json()).then(a=>{const x=c.getContext("2d");a.forEach((v,i)=>x.fillRect(i*30,80-v,20,v))})</script>',
  clock: '<p id="k"></p><script>setInterval(()=>{k.textContent=new Date().toISOString()},200)</script>',
};
const living = (part, { title = "<h1>title</h1>", tail = "tail" } = {}) => `${title}${part}<div style="height:2000px"></div><p>${tail}</p>`;

/** Скільки карток дала зміна `change`: чекаємо, доки вікно саме забуде пару (зробило картку чи відмовилось). */
async function cards(t, base, kind, change) {
  const { page, dirs } = await boot(t, base, "perm_two_writes");
  writeFileSync(path.join(path.dirname(file(dirs)), "data.json"), "[20,60,40]");
  writeFileSync(file(dirs), HEAD + living(LIVING[kind]));
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(13000);
  writeFileSync(file(dirs), HEAD + living(LIVING[kind], change));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  await page.waitForTimeout(1000);
  return page.locator(`${P} .agc-shot`).count();
}
const OUTSIDE = { tail: "tail, changed" }, TITLE = { title: "<h1 style='color:#c00'>title</h1>" };

for (const [kind, base] of [["spinner", SPIN_PORT_BASE], ["shuffle", SHUFFLE_PORT_BASE], ["date", DATE_PORT_BASE], ["chart", CHART_PORT_BASE], ["clock", CLOCK_PORT_BASE]]) {
  test(`8: жива сторінка (${kind}), зміна поза ділянкою — картки нема`, async (t) => {
    assert.equal(await cards(t, base, kind, OUTSIDE), 0);
  });
}
for (const [kind, base] of [["spinner", SPIN_REAL_PORT_BASE], ["shuffle", SHUFFLE_REAL_PORT_BASE], ["date", DATE_REAL_PORT_BASE]]) {
  test(`9: жива сторінка (${kind}), справжня зміна в ділянці — картка є`, async (t) => {
    assert.equal(await cards(t, base, kind, TITLE), 1);
  });
}

test("10: прихований кадр з `autofocus` і `focus()` не забирає фокус із поля, де друкує дизайнер", async (t) => {
  const body = '<h1>title</h1><input autofocus><script>setTimeout(()=>document.querySelector("input").focus(),500)</script>';
  const { page, dirs } = await boot(t, FOCUS_PORT_BASE, "perm_two_writes");
  writeFileSync(file(dirs), HEAD + body);
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await page.waitForTimeout(1500);                               // видима сторінка теж кличе `focus()` за 500 мс: це її право, не кадру
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await send(page).click();
  await field(page).focus();
  await page.waitForSelector("iframe[data-turn-shot]", { state: "attached" });
  for (let i = 0; i < 20; i++) {
    assert.equal(await field(page).evaluate((el) => el === document.activeElement), true, `крок ${i}`);
    await page.waitForTimeout(300);
  }
});

test("11: те, що дизайнер змінив у сховищі й cookie під час ходу, «стало» не показує", async (t) => {
  /* Сторінка малює те, що лежить у сховищі й cookie, поруч із піном. Дизайнер «позначає завдання», хід міняє лише хвіст поза ділянкою: картки бути не може. */
  const body = (tail) => `<h1>todo</h1><p id="p"></p><div style="height:2000px"></div><p>${tail}</p><script>p.textContent = (localStorage.getItem("todo") || "open") + " " + document.cookie</script>`;
  const { page, dirs } = await started(t, STATE_PORT_BASE, body("tail"));
  await inFrame(page).locator("body").evaluate(() => { localStorage.setItem("todo", "done, three times over"); document.cookie = "visits=42; path=/"; });
  writeFileSync(file(dirs), HEAD + body("tail, changed"));
  await finishTurn(page);
  await page.waitForFunction(() => document.body.dataset.turnPairs === "0", null, { timeout: 100000 });
  assert.equal(await page.locator(`${P} .agc-shot`).count(), 0);
});

test("15: без розділення сховищ канвас, яким користувались на `127.0.0.1`, лишається цілим — картки нема", async (t) => {
  const open = await chromium.launch({ channel: "chromium" });       // прапори Playwright як є: розділення сховищ ВИМКНЕНЕ
  t.after(() => open.close());
  const { page, dirs, server } = await bootKit(open, t, OPEN_PORT_BASE, "perm_two_writes");
  await page.evaluate(() => new Promise((ok) => { localStorage.setItem("mine", "1"); indexedDB.open("mine-db").onsuccess = (e) => { e.target.result.close(); ok(); }; }));
  await page.goto(`${server.url.replace("127.0.0.1", "localhost")}/app/`);
  await waitBarReady(page, 15000);
  const asked = [], posted = [];
  page.on("request", (r) => { if (r.url().endsWith("/app/shot-room.html")) asked.push(r.url()); if (r.url().endsWith("/api/agent/picture")) posted.push(r.url()); });
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await send(page).click();
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(8000);
  writeFileSync(file(dirs), HEAD + "<h1>changed</h1>");
  await finishTurn(page);
  await page.waitForTimeout(5000);
  assert.ok(asked.length > 0, "кімнату відкривали");
  assert.deepEqual([posted, await page.locator(`${P} .agc-shot`).count()], [[], 0]);
  const own = await page.context().newPage();
  await own.goto(`${server.url}/app/shot-room.html`);
  assert.deepEqual(await own.evaluate(async () => [localStorage.getItem("mine"), (await indexedDB.databases()).map((d) => d.name).includes("mine-db")]), ["1", true]);
});

/* Прихована сторінка тягне фокус на себе таймером; дизайнер тим часом пише пін у видимій рамці (там живе поле коментатора). */
const GRABS = { "focus() і select()": [TYPE_PORT_BASE, "i.focus(); i.select();"], "showModal()": [MODAL_PORT_BASE, "if (!d.open) d.showModal(); m.focus(); m.select();"] };
for (const [name, [port, grab]] of Object.entries(GRABS)) {
  test(`16: прихована сторінка з ${name} не забирає набір у полі коментатора на екрані`, async (t) => {
    const body = `<h1>title</h1><p style="height:400px">text</p><input id="i" value="x"><dialog id="d"><input id="m" value="x"></dialog><script>if (location.hostname === "127.0.0.1") setInterval(() => { ${grab} }, 30)</script>`;
    const { page, dirs } = await boot(t, port, "perm_two_writes");
    writeFileSync(file(dirs), HEAD + body);
    await page.reload();
    await inFrame(page).locator("h1").waitFor();
    await openInside(page);
    await addPin(page, "bigger title", 30, 40);
    await persisted(page, "bigger title");
    const posts = [];
    page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
    await send(page).click();
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press("g");
    await page.waitForFunction(() => window.__dcCmtAim() === true);
    const b = await page.locator("#frame").boundingBox();
    await page.mouse.click(b.x + 60, b.y + 150);
    const own = inFrame(page).locator("[data-comment-layer] .compose textarea");
    await own.focus();
    await page.waitForSelector('iframe[data-turn-shot][src*="/commented"]', { state: "attached" });
    const text = "abcdefghij".repeat(4);
    await page.keyboard.type(text, { delay: 150 });
    assert.equal(await own.inputValue(), text);
    /* Корінь `inert` робить `focus()` порожнім: сторожеві нема чого ловити, і сторінка картки не втрачає. */
    await page.waitForTimeout(8000);
    assert.deepEqual(posts, ["before"]);
  });
}

test("17: короткий хід — файл змінено за 3 с після відправки — все одно дає картку", async (t) => {
  const { page, dirs } = await boot(t, SHORT_PORT_BASE, "perm_two_writes");
  writeFileSync(file(dirs), HEAD + "<h1>short</h1>");
  await page.reload();
  await inFrame(page).locator("h1").waitFor();
  await openInside(page);
  await addPin(page, "bigger title", 30, 40);
  await persisted(page, "bigger title");
  await send(page).click();
  await page.waitForTimeout(3000);
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>short, changed</h1>");
  await finishTurn(page);                                         // хід кінчається раніше, ніж «було» збережене
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
});

test("18: щільність 2 (прапор браузера, не емуляція): кадр бачить ту саму, що й оболонка, і картка є", async (t) => {
  const dense = await chromium.launch({ ...LAUNCH, args: ["--force-device-scale-factor=2", "--window-size=1440,900"] });
  t.after(() => dense.close());
  /* Емуляція `deviceScaleFactor` доходить лише до оболонки: чужа рамка лишається з 1, і водій відповідає `look`. */
  const real = { newContext: (o) => dense.newContext({ ...o, viewport: null }) };
  const { page, dirs } = await started(t, DENSE_PORT_BASE, "<h1>dense</h1>", real);
  assert.equal(await page.evaluate(() => window.devicePixelRatio), 2);
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>dense, changed</h1>");
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
});

/* Крадії набору: діють лише в прихованій копії (вона на `127.0.0.1`), видима сторінка на `localhost` поводиться чемно. */
const THIEVES = {
  "window.focus()": "window.focus(); document.getElementById('t').focus()",
  "вкладена рамка з полем": "const f = document.createElement('iframe'); f.srcdoc = \"<input><script>setTimeout(() => document.querySelector('input').focus(), 200)<\\/script>\"; document.body.appendChild(f)",
  "parent.focus()": "parent.focus()",
  "parent.frames[0].focus()": "parent.frames[0].focus()",
};
/** Клітинки, де переміщення нема: `window.focus` охоронець прихованої копії глушить, а «фокусувати» те, де дизайнер уже друкує, — не забрати. */
const HARMLESS = new Set(["window.focus()|поле оболонки", "window.focus()|поле видимої сторінки", "parent.focus()|поле оболонки", "parent.frames[0].focus()|поле видимої сторінки"]);
const thief = (way) => `<h1>title</h1><textarea id="t"></textarea><script>if (location.hostname === "127.0.0.1") addEventListener("load", () => setTimeout(() => { ${way} }, 500))</script>`;
const hiddenPage = 'iframe[data-turn-shot][src*="shot=1"]';
/** Прилади випадку 19: поки він зелений, нічого не друкують; на падінні кажуть, де був фокус, куди пішли літери, що вантажилось і що зробив сторож.
 *  Подія кожного документа (оболонка, видима й прихована рамки) летить у Node одразу, тож знятий кадр свого не забирає з собою. */
async function watched(context) {
  const lines = [];
  await context.exposeBinding("__dcEv", (_, line) => { lines.push(line); });
  await context.addInitScript(() => {
    const id = Math.random().toString(36).slice(2, 6);
    const ours = location.hostname === "localhost";
    const who = () => `${window === top ? "shell" : ours ? "visible" : "hidden"}:${location.pathname.split("/").slice(-2).join("/")}#${id}`;
    const tag = (el) => (!el || !el.tagName ? (el === window ? "window" : el === document ? "document" : String(el && el.nodeName))
      : el.tagName + (el.id ? `#${el.id}` : "") + (el.dataset?.agmAct ? `[${el.dataset.agmAct}]` : "") + (el.hasAttribute?.("data-turn-shot") ? "[turn-shot]" : ""));
    const active = () => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a; };
    const say = (what) => { try { window.__dcEv?.(`${Date.now()} ${who()} ${what} | active=${tag(active())} hasFocus=${document.hasFocus()}`)?.catch?.(() => {}); } catch { /* кадр уже знято */ } };
    for (const type of ["focus", "blur", "pointerdown", "keydown", "load", "pagehide", "DOMContentLoaded"]) {
      addEventListener(type, (e) => {
        if ((type === "load") && e.target !== document && e.target !== window && e.target?.tagName !== "IFRAME") return;
        say(`${type} ${tag(e.composedPath?.()[0] ?? e.target)}`);
      }, true);
    }
    say("start");
    if (!ours) return;
    const by = () => (new Error().stack.split("\n").slice(3).map((l) => l.trim().replace(/https?:\/\/[^/]+/, "")).find((l) => l.includes("/app/")) ?? "");
    for (const [proto, name] of [[HTMLElement.prototype, "focus"], [HTMLElement.prototype, "blur"], [Element.prototype, "remove"]]) {
      const real = proto[name];
      proto[name] = function (...a) { if (name !== "remove" || this.hasAttribute?.("data-turn-shot")) say(`call ${name}() on ${tag(this)} ${by()}`); return real.apply(this, a); };
    }
    const realWin = window.focus.bind(window);
    window.focus = () => { say(`call window.focus() ${by()}`); return realWin(); };
    new MutationObserver((list) => {
      for (const m of list) for (const [sign, nodes] of [["+", m.addedNodes], ["-", m.removedNodes]]) for (const n of nodes) if (n.tagName === "IFRAME") say(`${sign}iframe ${tag(n)} ${(n.getAttribute("src") ?? "").slice(0, 60)}`);
    }).observe(document, { childList: true, subtree: true });
  });
  return lines;
}
/** Звіт падіння: де фокус зараз і все, що сталось, з однаковими сусідніми рядками в один. */
async function story(page, lines) {
  const now = await page.evaluate(() => {
    const tag = (el) => (el ? el.tagName + (el.id ? `#${el.id}` : "") + (el.dataset?.agmAct ? `[${el.dataset.agmAct}]` : "") : "null");
    const d = document.querySelector("#frame").contentDocument, t = d?.querySelector("#t");
    return { shell: tag(document.activeElement), shellHas: document.hasFocus(), visible: tag(d?.activeElement), visibleHas: d?.hasFocus(), caret: t?.selectionStart, value: t?.value.length };
  });
  const t0 = Number(lines[0]?.split(" ")[0] ?? 0), out = [];
  for (const line of lines) {
    const [at, ...rest] = line.split(" "), text = rest.join(" ");
    const last = out[out.length - 1];
    if (last?.text === text) last.n += 1; else out.push({ at: Number(at) - t0, text, n: 1 });
  }
  return `${JSON.stringify(now)}\n${out.map((e) => `${e.at} ${e.text}${e.n > 1 ? ` ×${e.n}` : ""}`).join("\n")}`;
}

/** Пін, відправка на сторінці з `body`; не чекає на «було». */
async function sent(t, base, body) {
  const kit = await boot(t, base, "perm_two_writes");
  writeFileSync(file(kit.dirs), HEAD + body);
  const lines = await watched(kit.context);
  await kit.page.reload();
  await inFrame(kit.page).locator("h1").waitFor();
  await openInside(kit.page);
  await addPin(kit.page, "bigger title", 30, 40);
  await persisted(kit.page, "bigger title");
  const posts = [];
  kit.page.on("request", (r) => { if (r.url().endsWith("/api/agent/picture")) posts.push(r.postDataJSON().side); });
  await send(kit.page).click();
  return { ...kit, posts, lines };
}

for (const [name, way] of Object.entries(THIEVES)) {
  for (const where of ["поле оболонки", "поле видимої сторінки"]) {
    const harmless = HARMLESS.has(`${name}|${where}`);
    test(`19: крадій (${name}), набір у ${where}: щонайбільше одна літера мимо, ${harmless ? "забирати нема чого — «було» є" : "кадр прибрано, «було» нема"}`, async (t) => {
      const { page, posts, lines } = await sent(t, THEFT_PORT_BASE, thief(way));
      const target = where === "поле оболонки" ? field(page) : inFrame(page).locator("#t");
      await target.click();
      for (let i = 0; i < 60; i++) { await page.keyboard.type("x"); await page.waitForTimeout(60); }
      const got = (await target.inputValue()).length;
      if (got < 59) assert.fail(`дійшло ${got} з 60\n${await story(page, lines)}`);
      await page.waitForTimeout(10000);
      const seen = [posts, await page.locator(hiddenPage).count()], want = [harmless ? ["before"] : [], 0];
      if (JSON.stringify(seen) !== JSON.stringify(want)) assert.fail(`${JSON.stringify(seen)} замість ${JSON.stringify(want)}\n${await story(page, lines)}`);
    });
  }
}

test("20: власні переходи дизайнера й перезавантаження видимої рамки під час знімків — не крадіжка: картка є", async (t) => {
  const { page, dirs, posts } = await sent(t, OWN_PORT_BASE, '<h1>title</h1><textarea id="t"></textarea>');
  const inPage = inFrame(page).locator("#t");
  const moves = async () => {
    await page.locator(hiddenPage).waitFor({ state: "attached" });
    await field(page).click();
    await inPage.click();
    await field(page).click();
    await page.keyboard.press("Tab");
    await page.waitForTimeout(400);
    await inPage.click();
    await page.keyboard.type("abc");
  };
  await moves();
  await page.waitForFunction(() => !document.querySelector("iframe[data-turn-shot]"), null, { timeout: 30000 });
  assert.deepEqual(posts, ["before"]);
  writeFileSync(file(dirs), HEAD + '<h1 style="color:#c00">changed</h1><textarea id="t"></textarea>');
  /* Дозволяти, доки не зʼявиться кадр «стало»: `finishTurn` тут чекав би довше, ніж той кадр живе. */
  for (let i = 0; i < 100 && !(await page.locator(hiddenPage).count()); i++) {
    const allow = page.locator(`${P} .agc-card [data-agm-act="perm"]`).first();
    if (await allow.count()) await allow.click().catch(() => {});
    await page.waitForTimeout(300);
  }
  await inPage.click();
  await page.waitForTimeout(600);                                // жест уже старий: далі рамка перезавантажується без нього
  await page.evaluate(() => document.getElementById("frame").contentWindow.location.reload());
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  assert.deepEqual(posts, ["before", "after"]);
});

/** Чекати, доки гачок `ok()` стане правдою: відповіді сервера приходять, коли приходять. */
async function until(page, ok, ms = 30000) {
  for (const end = Date.now() + ms; !ok(); await page.waitForTimeout(200)) assert.ok(Date.now() < end, "не дочекались");
}
/** Записувати відправки картинок сторінки: тіло й статус відповіді. */
function watchPictures(page) {
  const seen = [];
  page.on("response", (r) => { if (r.url().endsWith("/api/agent/picture")) seen.push({ ...r.request().postDataJSON(), status: r.status() }); });
  return seen;
}

test("21: клік з поля оболонки у вбудовану рамку видимої сторінки — не крадіжка: «було» є", async (t) => {
  const embed = `<h1>title</h1><iframe id="e" srcdoc="<textarea></textarea>" style="position:fixed;right:0;bottom:0;width:300px;height:120px"></iframe>`;
  const { page, posts } = await sent(t, EMBED_PORT_BASE, embed);
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await field(page).click();
  await page.waitForTimeout(600);                                // попередній жест уже старий: клік у вбудовану рамку оболонка не чує
  await inFrame(page).frameLocator("#e").locator("textarea").click();
  await page.waitForTimeout(600);
  assert.equal(await page.locator(hiddenPage).count(), 1, "кадр живий");
  await until(page, () => posts.length);
  assert.deepEqual(posts, ["before"]);
});

test("22: сторінка, що фокусує своє поле за 200 мс після перезавантаження, поки курсор у полі оболонки, — не крадіжка: «було» є", async (t) => {
  const body = '<h1>title</h1><textarea id="t"></textarea><script>if (location.hostname === "localhost") addEventListener("load", () => setTimeout(() => document.getElementById("t").focus(), 200))</script>';
  const { page, posts } = await sent(t, LOADFOCUS_PORT_BASE, body);
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await field(page).click();
  await page.waitForTimeout(600);
  await page.evaluate(() => document.getElementById("frame").contentWindow.location.reload());
  await page.waitForTimeout(1500);
  assert.equal(await page.locator(hiddenPage).count(), 1, "кадр живий");
  await until(page, () => posts.length);
  assert.deepEqual(posts, ["before"]);
});

test("23: друге вікно того самого простору шле в хід, що чекає в черзі: перше «було» лишається", async (t) => {
  const { page, dirs, context } = await sent(t, WINDOWS_PORT_BASE, "<h1>title</h1>");
  const first = watchPictures(page);
  await page.waitForSelector(`${P} .agc-card [data-agm-act="perm"]`);
  await page.waitForTimeout(12000);                              // «було» ходу, що йде, вже віддане
  await addPin(page, "second pin", 200, 40);
  await persisted(page, "second pin");
  await send(page).click();
  await until(page, () => new Set(first.filter((p) => p.side === "before").map((p) => p.turn)).size === 2);
  const queued = first.filter((p) => p.side === "before").at(-1);
  const stored = () => readFileSync(path.join(dirs.t1, ".dc-local-shots", `chg-${queued.turn}-b.jpg`));
  const kept = stored();
  assert.equal(queued.status, 200);
  const other = await context.newPage();
  await other.setViewportSize({ width: 1100, height: 800 });     // інше вікно — інший розмір: його «було» було б іншими байтами
  await other.goto(page.url());
  await waitBarReady(other, 15000);
  const second = watchPictures(other);
  await openInside(other);
  await field(other).fill("and this too");
  await send(other).click();
  await until(other, () => second.length);
  assert.deepEqual([second[0].turn, second[0].side, second[0].status >= 400], [queued.turn, "before", true]);
  assert.ok(stored().equals(kept), "байти першого «було» ті самі");
});

test("24: сторінка дочитує дані за 3 с, а агент пише за 2 с: «було» не лягає", async (t) => {
  const body = (title) => `<h1>${title}</h1><ul id="u"></ul><script>if (location.hostname === "127.0.0.1") setTimeout(() => { u.innerHTML = "<li style='height:40px;background:#000'>data</li>" }, 3000)</script>`;
  const { page, dirs, posts } = await sent(t, DATA_PORT_BASE, body("data"));
  await page.locator(hiddenPage).waitFor({ state: "attached" });
  await page.waitForTimeout(2000);
  writeFileSync(file(dirs), HEAD + body("data, changed"));
  await page.locator(hiddenPage).waitFor({ state: "detached", timeout: 30000 });
  await page.waitForTimeout(2000);
  assert.deepEqual(posts, []);
});

test("25: бейдж «Не відкрита» видно лише на іншій сторінці; картка на 300 px нічого не випускає за край", async (t) => {
  const { page, dirs } = await started(t, BADGE_PORT_BASE, "<h1>badge</h1>");
  writeFileSync(file(dirs), HEAD + "<h1 style='color:#c00'>badge, changed</h1>");
  await finishTurn(page);
  await page.locator(`${P} .agc-shot`).waitFor({ timeout: 40000 });
  const badge = page.locator(`${P} .agc-shot [data-shot-off]`);
  const display = () => badge.evaluate((el) => getComputedStyle(el).display);
  await page.waitForTimeout(2500);
  assert.equal(await display(), "none", "сторінка картки відкрита");
  const row = page.locator('#pages-panel .row[data-page="poshuk"]');
  if (!(await row.isVisible())) await page.locator('#pages-panel [data-act="panel"]').first().click();
  await row.click();
  await page.locator(`${P} .agc-shot`).waitFor();
  await page.waitForTimeout(2500);
  assert.notEqual(await display(), "none", "на екрані інша сторінка");
  const out = await page.locator(`${P} .agc-shot`).evaluate((card) => {
    card.parentElement.style.width = "300px";
    const edge = card.getBoundingClientRect().right;
    return [card.scrollWidth - card.clientWidth, [...card.querySelectorAll("*")].filter((el) => el.getBoundingClientRect().right > edge + 0.5).map((el) => el.className)];
  });
  assert.deepEqual(out, [0, []]);
});

guardRealDeai();
```

Create `tests/turn-card.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

import { setLang } from "../app/i18n.js";
import { applyEvent, newChat, partsFor } from "../app/agent-chat-model.js";
import { chatHTML } from "../app/agent-views.js";
import { attachPictures, markPictures, pictureUrl } from "../app/turn-card.js";
import { createClient } from "../app/agent-client.js";

setLang("en");

const T = "t-000000000001", U = "t-000000000002";
const picture = (turn = T, n = 0, more = {}) => ({ type: "picture", task: "a b", turn, total: 1, before: `chg-${turn}-b.jpg`, after: `chg-${turn}-a${n}.jpg`, pins: 1, it: "v1", page: "main", box: { x: 0, y: 0, w: 320, h: 180 }, selector: "body > p:nth-of-type(1)", ...more });
function chat(...events) { const c = newChat(); for (const ev of events) applyEvent(c, ev); return c; }
const turn = (id) => [{ type: "user", text: "go", turn: id }, { type: "turn", phase: "start", id }, { type: "turn", phase: "end", id, results: {} }];
const kinds = (c) => c.rows.map((r) => r.kind);

test("картка стає під підсумком СВОГО ходу, хоч приходить після наступних", () => {
  const c = chat(...turn(T), ...turn(U), picture(T));
  assert.deepEqual(kinds(c), ["user", "turnEnd", "picture", "user", "turnEnd"]);
});

test("новіша картинка того ж ходу замінює попередню; без підсумку ходу картки нема", () => {
  const c = chat(...turn(T), picture(T, 0), picture(T, 1));
  assert.deepEqual(c.rows.filter((r) => r.kind === "picture").map((r) => r.after), [`chg-${T}-a1.jpg`]);
  assert.deepEqual(kinds(chat(...turn(T), picture(U))), ["user", "turnEnd"]);
  assert.ok(partsFor("picture").includes("chat"));
});

test("розмітка: назва, «Було / Стало» зі «Стало» першим, дві картинки, «Показати на макеті»", () => {
  const html = chatHTML(chat(...turn(T), picture()));
  assert.match(html, /class="agc-shot" data-turn="t-000000000001" data-it="v1" data-page="main" data-v="after" aria-label="What changed"/);
  assert.match(html, /data-agm-act="shot-zoom" data-turn="t-000000000001" aria-label="What changed"/);
  assert.match(html, /<span class="ds-badge ds-badge--sm" data-shot-off hidden>Not open<\/span>/);
  assert.match(html, /aria-checked="false"[^>]*data-value="before"[\s\S]*aria-checked="true"[^>]*data-value="after"/);
  assert.ok(html.includes(`src="/t/a%20b/api/local-shots/chg-${T}-b.jpg"`) && html.includes(`src="/t/a%20b/api/local-shots/chg-${T}-a0.jpg"`));
  assert.match(html, /data-agm-act="shot-zoom"/);
  assert.match(html, /data-agm-act="shot-show"[^>]*>[\s\S]*Show on the mockup/);
  assert.match(chatHTML(chat(...turn(T), picture(T, 0, { pins: 3, total: 3 }))), /What changed: all edits of the batch/);
  assert.doesNotMatch(chatHTML(chat(...turn(T), picture(T, 0, { pins: 2, total: 3 }))), /all edits of the batch/, "один пін поза кадром — не «усі»");
  setLang("uk");
  assert.match(chatHTML(chat(...turn(T), picture())), /Що змінилось[\s\S]*Було[\s\S]*Стало[\s\S]*Показати на макеті/);
  setLang("en");
});

test("чужа назва файла в журналі не стає адресою", () => {
  assert.equal(pictureUrl("a", "../x.jpg"), "");
  assert.equal(pictureUrl("a", "c-1.jpg"), "");
  assert.equal(pictureUrl("", `chg-${T}-b.jpg`), "");
  assert.doesNotMatch(chatHTML(chat(...turn(T), picture(T, 0, { before: "x\" onerror=\"1" }))), /agc-shot/);
});

test("після малювання: вибрана сторона переживає перемальовку; картинки без файла ховають картку", async () => {
  const handlers = [], picked = [];
  const img = { addEventListener: (_t, fn) => handlers.push(fn), getAttribute: () => "/t/a/api/local-shots/x.jpg" };
  const asked = [];
  const absent = async (url) => { asked.push(url); return true; };
  const card = { dataset: { turn: "t-00000000000f", v: "after" }, hidden: false, querySelector: () => ({}), querySelectorAll: () => [img, img] };
  const root = { querySelectorAll: () => [card] };
  const sides = new Map();
  let change;
  const attach = (_seg, { onChange }) => { change = onChange; return { select: (v) => { picked.push(v); onChange(v); } }; };
  attachPictures(root, sides, {}, attach, absent);
  assert.deepEqual([picked, card.dataset.v], [[], "after"]);
  change("before");
  assert.deepEqual([sides.get("t-00000000000f"), card.dataset.v], ["before", "before"]);
  card.dataset.v = "after";
  attachPictures(root, sides, {}, attach, absent);
  assert.deepEqual([picked, card.dataset.v], [["before"], "before"]);
  handlers[0]();
  assert.equal(card.hidden, true);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(asked, ["/t/a/api/local-shots/x.jpg"]);
  assert.doesNotMatch(chatHTML(chat(...turn("t-00000000000f"), picture("t-00000000000f"))), /agc-shot/, "картку без файла більше не малюють");
});

test("кадр `picture` доходить до картки через СПРАВЖНІЙ клієнт: без імені в EVENT_TYPES браузер мовчки губить його", () => {
  const handlers = {};
  class ES { constructor() { this.readyState = 1; } addEventListener(type, fn) { handlers[type] = fn; } close() {} }
  const client = createClient({ fetchFn: async () => ({}), EventSourceCtor: ES, readToken: () => "t", doc: null });
  const c = chat(...turn(T));
  client.stream("a", "c1", (ev) => applyEvent(c, ev));
  assert.ok(handlers.picture, "слухача типу picture нема");
  handlers.picture({ data: JSON.stringify(picture()) });
  assert.deepEqual(kinds(c), ["user", "turnEnd", "picture"]);
});

test("«Показати на макеті» з іншої сторінки чи з «Огляду»: спершу перехід, тоді обведення; перегляд бере картинку задачі картки", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const fn = app.slice(app.indexOf("async function agmShot(el)"), app.indexOf("const CARD_ACTS"));
  const go = fn.indexOf("await navigating(() => goTo("), show = fn.indexOf("flashSelector(");
  assert.ok(go > 0 && go < show);
  assert.match(fn, /if \(mode === 'canvas' \|\| picked !== row\.it \|\| pickedPage !== row\.page \|\| stateToHash\(pickedState\) !== stateToHash\(state\)\) \{/);
  assert.match(fn, /const state = stateFromHash\(row\.state\);/);
  assert.match(fn, /st: stateToHash\(state\)/);
  assert.match(fn, /pictureUrl\(row\.task, side\)/);
});

test("бейдж «Не відкрита» — коли на екрані інша сторінка; без кому показати картинку вона не кнопка", () => {
  const off = {}, pic = {};
  const card = { dataset: { it: "v1", page: "main" }, querySelector: (q) => (q === "[data-shot-off]" ? off : pic) };
  const root = { querySelectorAll: () => [card] };
  markPictures(root, { open: { it: "v1", page: "main" }, zoom: true });
  assert.deepEqual([off.hidden, pic.disabled], [true, false]);
  markPictures(root, { open: { it: "v1", page: "other" }, zoom: false });
  assert.deepEqual([off.hidden, pic.disabled], [false, true]);
  markPictures(root, {});
  assert.equal(off.hidden, false);
});

test("фокус на картці переживає перемальовку: ключ несе хід, і для «Було / Стало» теж; перегляд веде поверхня на екрані", () => {
  const app = readFileSync(new URL("../app/app.js", import.meta.url), "utf8");
  const key = app.slice(app.indexOf("function agmFocusKey()"), app.indexOf("function agmRefocus("));
  assert.match(key, /const shot = a\.closest\?\.\('\.agc-shot'\);/);
  assert.match(key, /\.agc-shot\[data-turn="\$\{q\(shot\.dataset\.turn\)\}"\]/);
  assert.match(app, /cmtLayer\(\)\?\._openLightbox\(pictureUrl\(row\.task, side\)\)/);
  assert.match(app, /setInterval\(agmShotMarks, STAMP_EVERY_MS\);/);
});

test("картинку забуто лише на 404: інший збій ховає картку до наступного малювання", async () => {
  const real = globalThis.fetch;
  const turnId = "t-00000000000a";
  const drawn = () => chatHTML(chat(...turn(turnId), picture(turnId))).includes("agc-shot");
  const fail = async (answer) => {
    const handlers = [], card = { dataset: { turn: turnId }, hidden: false, querySelector: () => ({}),
      querySelectorAll: () => [{ addEventListener: (_t, fn) => handlers.push(fn), getAttribute: () => "/x.jpg" }] };
    globalThis.fetch = answer;
    attachPictures({ querySelectorAll: () => [card] }, new Map(), {}, () => ({ select() {} }));
    handlers[0]();
    await new Promise((r) => setTimeout(r, 0));
    return [card.hidden, drawn()];
  };
  try {
    for (const answer of [async () => ({ status: 500, ok: false }), async () => ({ status: 200, ok: true }), async () => { throw new Error("net"); }]) {
      assert.deepEqual(await fail(answer), [true, true]);
    }
    assert.deepEqual(await fail(async () => ({ status: 404, ok: false })), [true, false]);
  } finally { globalThis.fetch = real; }
});

test("стилі картки: сховане лишається схованим, а вузька панель нічого не випускає за край", () => {
  const css = readFileSync(new URL("../app/agent-mode.css", import.meta.url), "utf8");
  assert.ok(css.includes(".agc-shot[hidden],.agc-shot [hidden]{display:none}"), "клас бейджа перебиває атрибут `hidden`");
  assert.match(css, /\.agc-shot\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /\.agc-shot__h\{[^}]*flex-wrap:wrap/);
  assert.match(css, /\.agc-shot__h>span:first-child\{flex:1 1 9em;min-width:0;overflow-wrap:anywhere\}/);
});
```

- [ ] **Step 2: red** (recorded). `turn-card.test.mjs`: cannot find `app/turn-card.js`. `agent-card-guard.test.mjs`: 1 failure, the new case lets the click through. `agent-mode-css.test.mjs`: no file `app/turn-card.js`.
- [ ] **Step 3: code**

**Edit 6: `app/agent-chat-model.js`**

Find (exactly once):

```js
    case "silent": push({ kind: "silent", minutes: ev.minutes | 0, dismissed: false }); break;
    default: break;
```

Replace with:

```js
    case "silent": push({ kind: "silent", minutes: ev.minutes | 0, dismissed: false }); break;
    /* Картинка ходу (C2) приходить пізніше за підсумок, а стоїть під СВОЇМ підсумком; новіша картинка того ж ходу замінює попередню. Підсумку нема (історія обрізана) — картки нема. */
    case "picture": {
      const row = { kind: "picture", task: String(ev.task || ""), turn: ev.turn, total: ev.total | 0, before: ev.before, after: ev.after, pins: ev.pins | 0, it: ev.it, page: ev.page, box: obj(ev.box), selector: String(ev.selector || ""), state: String(ev.state || ""), hash: String(ev.hash || "") };
      const old = chat.rows.findIndex((r) => r.kind === "picture" && r.turn === ev.turn);
      const end = chat.rows.findIndex((r) => r.kind === "turnEnd" && r.turn === ev.turn);
      if (old >= 0) chat.rows.splice(old, 1, row); else if (ev.turn && end >= 0) chat.rows.splice(end + 1, 0, row);
      break;
    }
    default: break;
```

**Edit 7: `app/agent-chat-model.js`**

Find (exactly once):

```js
const CHAT_EVENTS = new Set(["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "silent", "history", "reset", "compacted"]);
```

Replace with:

```js
const CHAT_EVENTS = new Set(["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "silent", "history", "reset", "compacted", "picture"]);
```

**Edit 8: `app/agent-mode.css`**

Find (exactly once):

```css
.agc-turn--err{color:var(--ds-fg-1)}
.agc-sep{display:flex;align-items:center;gap:var(--ds-g-4);margin:var(--ds-g-2) var(--ds-g-5);color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
```

Replace with:

```css
.agc-turn--err{color:var(--ds-fg-1)}
/* Картка ходу «Що змінилось» (C2, прототип `pm-result`). Коробка картинки сталої висоти: перемикання «Було / Стало» нічого нижче не зсуває. */
.agc-shot{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--ds-g-3);margin:var(--ds-g-3) var(--ds-g-5);padding:var(--ds-g-4);border:1px solid var(--ds-line-1);border-radius:var(--ds-r-3);background:var(--ds-bg-raised);min-width:0}
.agc-shot[hidden],.agc-shot [hidden]{display:none}
.agc-shot__h{display:flex;flex-wrap:wrap;align-items:center;gap:var(--ds-g-3);font-weight:var(--ds-fw-2)}
.agc-shot__h>span:first-child{flex:1 1 9em;min-width:0;overflow-wrap:anywhere}
.agc-shot__pic{display:block;width:100%;aspect-ratio:2/1;padding:0;border:1px solid var(--ds-line-2);border-radius:var(--ds-r-2);overflow:hidden;background:none;cursor:zoom-in}
.agc-shot__pic:disabled{cursor:default}
.agc-shot__pic img{width:100%;height:100%;object-fit:contain}
.agc-shot[data-v="after"] img[data-side="before"],.agc-shot[data-v="before"] img[data-side="after"]{display:none}
.agc-shot__a{display:flex;gap:var(--ds-g-2);flex-wrap:wrap}
.agc-sep{display:flex;align-items:center;gap:var(--ds-g-4);margin:var(--ds-g-2) var(--ds-g-5);color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
```

**Edit 9: `app/agent-views.js`**

Find (exactly once):

```js
import { ringHTML } from "./agent-ring.js";

```

Replace with:

```js
import { ringHTML } from "./agent-ring.js";
import { pictureHTML } from "./turn-card.js";

```

**Edit 10: `app/agent-views.js`**

Find (exactly once):

```js
    case "silent": return silentCardHTML(row);
    case "compacted": return compactedHTML();
```

Replace with:

```js
    case "silent": return silentCardHTML(row);
    case "picture": return pictureHTML(row, tr);
    case "compacted": return compactedHTML();
```

**Edit 11: `app/app.js`**

Find (exactly once):

```js
import { createShotFrames } from './turn-shot-frames.js';
import { attachMenu } from './ds-menu.js';
```

Replace with:

```js
import { createShotFrames } from './turn-shot-frames.js';
import { attachPictures, markPictures, pictureUrl } from './turn-card.js';
import { attachMenu } from './ds-menu.js';
```

**Edit 12: `app/app.js`**

Find (exactly once):

```js
  const order = agm.state.chat.rows.filter((r) => r.kind === 'permission' || r.kind === 'ask').map(idOf);      // з відповідженими: пізній підсумок теж міняє місця
```

Replace with:

```js
  const order = agm.state.chat.rows.filter((r) => r.kind === 'permission' || r.kind === 'ask' || r.kind === 'picture').map(idOf);      // з відповідженими: пізній підсумок теж міняє місця; картинка ходу, що прийшла пізно, зсуває відкриті картки
```

**Edit 13: `app/app.js`**

Find (exactly once):

```js
 *  Одне правило місця: інша розмова відкривається з кінця; та сама (перемальовка, інша вкладка, перелік і назад) — там, де читали: унизу лишається внизу, вище — на тому ж місці. */
let agmKeptAsks = null;      // вибране в картках питань, поки замість чату стоїть перелік розмов
```

Replace with:

```js
 *  Одне правило місця: інша розмова відкривається з кінця; та сама (перемальовка, інша вкладка, перелік і назад) — там, де читали: унизу лишається внизу, вище — на тому ж місці. */
const agmSides = new Map();   // яку сторону картки «Що змінилось» вибрано (переживає перемальовку)
let agmKeptAsks = null;      // вибране в картках питань, поки замість чату стоїть перелік розмов
```

**Edit 14: `app/app.js`**

Find (exactly once):

```js
  el.innerHTML = agm.bodyHTML();
  const isHist = !!el.querySelector('.agc-hist');
```

Replace with:

```js
  el.innerHTML = agm.bodyHTML();
  attachPictures(el, agmSides, agmShotView());
  const isHist = !!el.querySelector('.agc-hist');
```

**Edit 15: `app/app.js`**

Find (exactly once):

```js
let agmFocusIn = null;      // контейнер, що мав фокус перед перемальовкою
function agmFocusKey() {
```

Replace with:

```js
let agmFocusIn = null;      // контейнер, що мав фокус перед перемальовкою
/** Що картці «Що змінилось» треба знати про екран. */
function agmShotView() { return { open: picked && !homeOpen ? { it: picked, page: pickedPage || '' } : null, zoom: !!cmtLayer() }; }
function agmShotMarks() { markPictures(agentHost, agmShotView()); }
function agmFocusKey() {
```

**Edit 16: `app/app.js`**

Find (exactly once):

```js
  if (seg && a.dataset.value !== undefined) return `[data-agm="${seg.dataset.agm}"] [data-value="${q(a.dataset.value)}"]`;
  const menu = a.closest?.('.ds-menu');
```

Replace with:

```js
  if (seg && a.dataset.value !== undefined) return `[data-agm="${seg.dataset.agm}"] [data-value="${q(a.dataset.value)}"]`;
  const shot = a.closest?.('.agc-shot');
  if (shot) {                                                     // картка ходу: ключ несе хід, бо однакових кнопок у розмові багато
    agmFocusIn = agentEl;
    return `.agc-shot[data-turn="${q(shot.dataset.turn)}"] ${a.dataset.value !== undefined ? `[data-value="${q(a.dataset.value)}"]` : `[data-agm-act="${q(a.dataset.agmAct || '')}"]`}`;
  }
  const menu = a.closest?.('.ds-menu');
```

**Edit 17: `app/app.js`**

Find (exactly once):

```js
  if (!el || !agm || el.disabled) return;
  if (el.dataset.agmAct === 'pick') { composerPick?.toggle(); return; }
```

Replace with:

```js
  if (!el || !agm || el.disabled) return;
  if (el.dataset.agmAct.startsWith('shot-')) { agmShot(el); return; }
  if (el.dataset.agmAct === 'pick') { composerPick?.toggle(); return; }
```

**Edit 18: `app/app.js`**

Find (exactly once):

```js
  agm.act(el.dataset.agmAct, data);
}
```

Replace with:

```js
  agm.act(el.dataset.agmAct, data);
}
/* Картка «Що змінилось»: клік по картинці робить те саме, що клік по картинці піна (перегляд коментатора в рамці); «Показати на макеті» обводить
   перший знайдений елемент, а коли його нема — прокручує до ділянки. Пара живе лише для своєї сторінки: відкрито іншу — спершу перехід на неї. */
async function agmShot(el) {
  const row = agm.state.chat.rows.find((r) => r.kind === 'picture' && r.turn === el.dataset.turn);
  if (!row) return;
  if (el.dataset.agmAct === 'shot-zoom') {
    const side = el.closest('.agc-shot')?.dataset.v === 'before' ? row.before : row.after;
    cmtLayer()?._openLightbox(pictureUrl(row.task, side));                       // та поверхня, що показує знімок піна: «Макет», «Огляд», «Флоу»
    return;
  }
  const state = stateFromHash(row.state);                                        // стан флоу, який на картинці, а не типовий
  if (mode === 'canvas' || picked !== row.it || pickedPage !== row.page || stateToHash(pickedState) !== stateToHash(state)) {   // спершу туди, як стрибок до піна
    let pages = null;
    try { pages = (await api(`/api/iteration-pages?it=${encodeURIComponent(row.it)}`)).pages || []; } catch (e) { return; }
    if (!(curTask?.iterations || []).some((x) => x.id === row.it)
        || !flattenPages(pages).some((f) => f.kind !== 'folder' && f.page.id === row.page)) { toast(t('cmtGoGone')); return; }
    frameHash = row.hash ? { it: row.it, page: row.page, hash: row.hash } : null;
    await navigating(() => goTo({ ...curLoc(), it: row.it, p: row.page, st: stateToHash(state), h: null, m: null, v: null }));
  }
  if (row.selector) flashSelector(row.selector, row.it, row.page);
  else { try { frame.contentWindow.scrollTo({ top: Math.max(0, row.box.y - 24), behavior: 'smooth' }); } catch (e) { /* рамки нема */ } }
}
```

**Edit 19: `app/app.js`**

Find (exactly once):

```js
setInterval(() => { turnShot.tick(); }, STAMP_EVERY_MS);
setInterval(async () => {
```

Replace with:

```js
setInterval(() => { turnShot.tick(); }, STAMP_EVERY_MS);
setInterval(agmShotMarks, STAMP_EVERY_MS);       // бейдж і клікабельність картинки: перехід на іншу сторінку чат не перемальовує
setInterval(async () => {
```

**Edit 20: `app/i18n.js`**

Find (exactly once):

```js
  agmHistUntitled: 'Без назви',
  agmHistMore: (n) => `Показати ще · ${n}`,
```

Replace with:

```js
  agmHistUntitled: 'Без назви',
  agmShotTitle: 'Що змінилось',
  agmShotTitleAll: 'Що змінилось: усі правки пачки',
  agmShotBefore: 'Було',
  agmShotAfter: 'Стало',
  agmShotShow: 'Показати на макеті',
  agmShotOff: 'Не відкрита',
  agmHistMore: (n) => `Показати ще · ${n}`,
```

**Edit 21: `app/i18n.js`**

Find (exactly once):

```js
  agmHistUntitled: 'Untitled',
  agmHistMore: (n) => `Show more · ${n}`,
```

Replace with:

```js
  agmHistUntitled: 'Untitled',
  agmShotTitle: 'What changed',
  agmShotTitleAll: 'What changed: all edits of the batch',
  agmShotBefore: 'Before',
  agmShotAfter: 'After',
  agmShotShow: 'Show on the mockup',
  agmShotOff: 'Not open',
  agmHistMore: (n) => `Show more · ${n}`,
```

Create `app/turn-card.js`:

```js
/* Картка ходу «Що змінилось» (C2): розмітка (прототип `pm-result`: назва, сегмент «Було / Стало», «Стало» першим, дві картинки однієї ділянки,
 * «Показати на макеті», бейдж «Не відкрита») і її поведінка. Картинки лежать у теці задачі; нема файла (обрізано межею сховища) — картки нема. */
import { buttonHTML } from './ds-button.js';
import { badgeHTML } from './ds-tag.js';
import { segmentHTML, attachSegment } from './ds-segment.js';
import { esc } from './esc.js';

const NAME_RE = /^chg-t-[0-9a-f]{12}-(?:b|a[0-9])\.jpg$/;
/** Адреса картинки завжди несе задачу картки: два вікна можуть стояти на двох задачах. */
export const pictureUrl = (task, name) => (typeof task === 'string' && task && typeof name === 'string' && NAME_RE.test(name)
  ? `/t/${encodeURIComponent(task)}/api/local-shots/${name}` : '');

/** Ходи, чиєї картинки вже нема: їхню картку не малюємо взагалі, щоб вона не зʼявлялась і не зникала на кожній перемальовці. */
const gone = new Set();

/** Чи файла справді нема: памʼятаємо лише відповідь сервера 404. Перезапуск канваса чи повільний диск — спробуємо на наступному малюванні. */
const missing = (url) => fetch(url, { cache: 'no-store' }).then((r) => r.status === 404, () => false);

export function pictureHTML(row, tr) {
  const before = pictureUrl(row.task, row.before), after = pictureUrl(row.task, row.after);
  if (!before || !after || gone.has(row.turn)) return '';
  /* `pins` — лише ті, що в кадрі; «усі правки пачки» — коли це всі піни ходу. */
  const title = tr(row.pins > 1 && row.pins >= row.total ? 'agmShotTitleAll' : 'agmShotTitle');
  const turn = esc(row.turn);
  return `<section class="agc-shot" data-turn="${turn}" data-it="${esc(row.it)}" data-page="${esc(row.page)}" data-v="after" aria-label="${esc(title)}"><div class="agc-shot__h"><span>${esc(title)}</span>`
    + badgeHTML({ text: tr('agmShotOff'), tone: 'neutral', size: 'sm', attrs: 'data-shot-off hidden' })
    + segmentHTML({ label: title, size: 'sm', value: 'after', items: [{ value: 'before', label: tr('agmShotBefore') }, { value: 'after', label: tr('agmShotAfter') }] })
    + `</div><button type="button" class="agc-shot__pic" data-agm-act="shot-zoom" data-turn="${turn}" aria-label="${esc(title)}">`
    + `<img data-side="before" src="${before}" alt="${esc(tr('agmShotBefore'))}"><img data-side="after" src="${after}" alt="${esc(tr('agmShotAfter'))}"></button>`
    + `<div class="agc-shot__a">${buttonHTML({ label: tr('agmShotShow'), icon: 'eye', kind: 'line', size: 'sm', attrs: `data-agm-act="shot-show" data-turn="${turn}"` })}</div></section>`;
}

/** Те, що залежить від відкритого зараз: `open` — сторінка на екрані `{it, page}` чи `null`, `zoom` — чи є кому показати картинку на весь екран
 *  (нема — картинка не кнопка). Кличеться після малювання й тіком: перехід на іншу сторінку чат не перемальовує. */
export function markPictures(root, { open = null, zoom = false } = {}) {
  for (const card of root.querySelectorAll('.agc-shot')) {
    const off = card.querySelector('[data-shot-off]'), pic = card.querySelector('.agc-shot__pic');
    if (off) off.hidden = !!open && open.it === card.dataset.it && open.page === card.dataset.page;
    if (pic) pic.disabled = !zoom;
  }
}

/** Після кожного малювання чату: сегмент, вибрана сторона (переживає перемальовку в `sides`), бейдж і зникнення картки без файла. */
export function attachPictures(root, sides, view, attach = attachSegment, absent = missing) {
  for (const card of root.querySelectorAll('.agc-shot')) {
    const turn = card.dataset.turn;
    const seg = attach(card.querySelector('.ds-seg'), { onChange: (v) => { sides.set(turn, v); card.dataset.v = v; } });
    if (sides.get(turn) === 'before') { seg.select('before'); card.dataset.v = 'before'; }
    for (const img of card.querySelectorAll('img')) img.addEventListener('error', () => {
      card.hidden = true;
      absent(img.getAttribute('src')).then((yes) => { if (yes) gone.add(turn); });
    }, { once: true });
  }
  markPictures(root, view);
}
```

- [ ] **Step 4: green** (recorded). `turn-card` 11, `agent-card-guard` 12, `agent-history-wiring` 11, `agent-mode-css` 12, `agent-views` 63, `agent-chat-model` 44, `live-ports` 3, then the whole node suite.
- [ ] **Step 5: mutation rows** (26): `c2-under c2-replace c2-repaint c2-render c2-url c2-title c2-after-first c2-side c2-gone c2-guard c2-lv-attach c2-url-task c2-show-page c2-show-state c2-gone-memory c2-gone-404 c2-gone-net c2-hidden-css c2-narrow-grid c2-narrow-head c2-off-badge c2-zoom-none c2-pic-label c2-focus-turn c2-port-low c2-lv-badge`
- [ ] **Step 6: commit**

```bash
git add -- app/agent-chat-model.js app/agent-mode.css app/agent-views.js app/app.js app/i18n.js app/turn-card.js tests/agent-card-guard.test.mjs tests/agent-history-wiring.test.mjs tests/agent-mode-css.test.mjs tests/live-ports.test.mjs tests/live/agent-turn-picture.test.mjs tests/turn-card.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent): the «what changed» card" -m "Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent-mode.css app/agent-views.js app/app.js app/i18n.js app/turn-card.js tests/agent-card-guard.test.mjs tests/agent-history-wiring.test.mjs tests/agent-mode-css.test.mjs tests/live-ports.test.mjs tests/live/agent-turn-picture.test.mjs tests/turn-card.test.mjs
```

## Live scenarios (`tests/live/agent-turn-picture.test.mjs`)

**Ports below 32768.** The file opens the shell on `localhost`, where Chromium tries `[::1]` first and nothing listens (the server binds `127.0.0.1`). With a
port from the range of outgoing connections (from 49152 on macOS and Windows, from 32768 on Linux) the kernel now and then gives the socket that very port as
its source: it connects to itself, a module of the shell receives its own request (`ERR_INVALID_HTTP_RESPONSE`) and the canvas does not come up, about one load
in a hundred. Seen with the raw bytes of a network log, also without the card (`6f573aab`). `tests/live-ports.test.mjs` holds the rule: do not raise a time
limit instead. The canvas on its normal port 8765 is outside the range.

The card is proved with the real `EventSource`. The test rewrites the mockup file itself while a permission card waits. **The browser is a person's browser:**
Playwright switches off storage partitioning and the throttling of background frames by default; the file removes those flags (`ignoreDefaultArgs`). If a new
Playwright changes the list and partitioning stays off, case 7 shows it (the designer's data on `127.0.0.1` would be wiped). The pixel ratio is 1 (no `deviceScaleFactor` emulation: under it the frame of the other name reports 1 while the shell reports the emulated value, and the driver answers `look`). The whole file was run in the Chromium that Playwright ships, on Tasks 4 and 5 over `e2ed5cac`: 35 tests with the isolation check, all green (case 16 got
one more assert afterwards and was run again), and the live mutation rows one by one, all killed. The file needs the later commits of Task 3b (`054963b4` makes
`window.focus()` dead in the hidden page): on `9d32a03c` alone some cells of case 19 would expect the wrong thing.

1. A pin, a send, a rewrite, the end of the turn: a card with two loading pictures, «Стало» first, «Було» switches; no request leaves the machine.
2. A turn that changes nothing: no card.
4. A page that adds data 3 s after load: one «after» is posted, and both pictures show the data.
5. The designer scrolls and recolours the visible frame during the turn: the picture does not show it, the shell does not scroll.
6. A 500 px block inserted above the pin: both pictures have the same size and «after» shows the same heading, changed.
7. **The leak table of the spike.** A page writes localStorage, sessionStorage, IndexedDB and cookies, deletes a cookie, posts on a channel, lets a nested frame
   write, registers a service worker and pushes history. After the card the shell and the visible frame show nothing from the hidden one, the designer's own data on
   `127.0.0.1` is still there, and the shell's history did not grow.
7б. The hidden page leaves for a document without the driver: no card, nothing in the shell's storage.
8. A spinner, a list shuffled by `Math.random`, today's date, a chart on a canvas after a fetch, a clock: a change outside the region gives no card.
9. The first three of them with a real change in the region: a card.
10. A page with `autofocus` and `focus()`: the composer of the shell keeps the focus.
11. The designer changes storage and a cookie in the visible frame during the turn: «after» does not show it.
12. A page whose call to `localhost` fails: no card.
13. A canvas opened on `127.0.0.1`: no hidden frame, no card.
14. The page paints its background from localStorage: both pictures show the designer's value (the snapshot reaches the frame).
15. A browser with partitioning **off** and a key and a database in the storage of `127.0.0.1`: the room is asked, there is no picture and no card, both are still there.
16. The hidden page calls `focus()` and `select()` on a timer (and once `showModal()`): typing into the composer of the commenter in the visible frame arrives whole.
17. A turn that writes 3 s after send and ends at 4 s gets its card.
18. Ratio 2 through the browser flag `--force-device-scale-factor=2` and `viewport: null` (the emulation of `deviceScaleFactor` reaches only the shell): a card.
19. Four ways of taking the focus, typing into the composer of the shell and into a field of the visible page: at most one letter of 60 lost; where the focus
    moved, the frame is removed and no «before» is posted; where there is nothing to take (`window.focus()` is dead in the hidden page, or the designer already
    types where the page points) «before» is posted.
20. The designer's own moves (clicks between the composer and the page, Tab, typing) and a reload of the visible frame while «after» is taken: a card.
21. A click from the composer into a frame embedded in the visible page, more than 250 ms after the last gesture: no theft, «before» is posted.
22. The visible page focuses its own field 200 ms after a reload while the caret is in the composer: no theft, «before» is posted.
23. A second window of the same space sends into the queued turn: its «before» is refused, the stored bytes are the first ones.
24. The page reads data 3 s after load and the agent writes at 2 s: no «before».
25. The badge «Не відкрита» by its computed style: not shown on the open page of the card, shown on another page; the card at 300 px has nothing sticking out.

Cases 21 to 24 prove the six points of the re-check of Task 4 (`fix-plan-c2-task4-1`); the text of Task 4 does not carry them yet, so on a tree built from this
text alone they are red. The built tree has the six points (`667f681f`).

**For the implementer's live round: a time-out, explained since by «Ports below 32768» above.** In three of the runs of this file on a loaded machine one case stopped before its turn: after the
file of the mockup was rewritten and the canvas reloaded, the `h1` of the visible frame `#frame` was not visible within 30 s (case 7 once, case 8 «spinner» once),
and once the canvas tabs were not visible within 15 s (case 6). What the page showed in the failing runs was not captured. A later run of case 7 with a probe 3 s
after the reload passed and showed the frame on `/commented?…&host=1` with the whole document in it. Each case passed when run again. If it happens, save the
frame's `src`, its `outerHTML` and the console before closing: it is not shown to be load alone.

## Hand checks (the owner's stand, real `claude`, about 20 minutes)

1. A dark mockup with an entrance animation: pin, send. The picture of the pin in the agent's reading is dark and complete.
2. The card shows the same place before and after; «Показати на макеті» outlines the changed element.
3. **The cost on a heavy page:** before the send, paste into the console of the canvas window the lines below; send with one pin and type while the card is made.
   No visible stall, no sound, the cursor stays in the field.

   ```js
   new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.dataset?.turnShot === undefined) return; const t = performance.now();
     n.addEventListener('load', () => console.log(n.src, 'load, ms', Math.round(performance.now() - t)), { once: true }); }))).observe(document.body, { childList: true });
   new PerformanceObserver((l) => l.getEntries().forEach((e) => console.log('pause, ms', Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
   ```
4. Two turns in a row without waiting: each card shows its own change, or there is none.
5. Switch page during a turn, return: the card appears.
6. **In the browser you work in every day, not a test one:** a mockup that keeps a list in localStorage. Tick an item, send a change of the title. Both pictures
   show the ticked item; your list is as you left it. In DevTools, Application, no database or key from the hidden page appears under `localhost`.
7. Press «Back» once after a card: the canvas goes back exactly as without cards.
8. The same in Safari, if you use it: a card or no card, never an error or a lost list.
9. A canvas opened by the link `http://127.0.0.1:<port>/app/` makes no card; `start.command` and the installed app open `localhost`.
10. **A hidden tab:** send, go to another tab for ten minutes, come back: a card or none, no error; `document.querySelector('iframe[data-turn-shot]')` is `null` afterwards.
11. **A module panel:** send with a pin, and while the card is being made click from the chat into a module panel and type: the letters arrive in the panel.
12. **Back from another program:** open the canvas, switch to another program, come back and at once send with a pin; the first click into the mockup takes the typing.

## Open points (recommendation each)

1. **Heavy pages.** The frame has its own process, so typing is not expected to stall. Recommendation: ship, confirm with hand check 3 on the owner's mockups.
2. **A queued turn whose page changed has no card.** One frame for «after» of the turn and «before» of the next one (Task 4, backlog) would give it one. Recommendation: after the first real use.
3. **«A visit later»** is the same tab only. Recommendation: keep.
4. **Pages other than the open one** (E-8). The hidden frame can open them: recommended next step.
5. **Closed** (`cc788f73`): the card box was 2:1 for every card; the frame now takes the proportion of the picture.
6. **E-7 is conservative.** A 2d canvas passes; a canvas of another kind, or one handed to a worker, is known from the guard's note.
7. **Changes outside the iteration folder** do not move the stamp: no card. Same family as E-15.
8. **Not checked:** endless animations of pseudo-elements (they follow the finite rule), cross-origin CSS background images, `requestAnimationFrame` and scroll reveals in a hidden frame beyond the spike, Safari and Firefox.

## Self-review

- E-1 to E-15 each have a task and a test or a written limit; E-9 needs none.
- The page half of the capture (`_captureRegion`, `browserEnv`, the card's look) has no test without a browser: rows `c2-lv-…` and the live file cover it.
- Nothing here publishes, commits or reports the pictures: `.dc-local-shots/` is already in the task's `.gitignore` rules and publication copies iterations only.

## Appendix A: The mutation script (outside the repo: `$MUT/c2-mutate.py`)

227 rows, 16 of them live (`lv-`), one at a time. `python3 -B c2-mutate.py --anchors`, then `unit`, then `live`. Run from the root of the tree after Task 5.
A surviving row means a test is missing: write it, do not weaken the row.

````python
"""Мутаційний прогін плану C2 (поза деревом репо): `python3 -B mutate.py <імʼя…|all|unit|live>`, з кореня зібраного дерева (після плану C2). `unit` ганяє лише швидкі рядки (node `--test` одного файла), `live` — рядки живих тестів (потрібен Chromium).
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
def C(*names): return ['node', '--test', *[f'commenter/test/{n}.test.mjs' for n in names]]
def _rx(s): return re.sub(r'([.*+?^${}()|\[\]\\])', r'\\\1', s)
def P(*mods): return ['python3', '-B', '-m', 'unittest', *[f'tests.{m}' for m in mods]]
def L(file, pattern): return ['node', '--test', '--test-concurrency=1', '--import', './tests/live/_env.mjs', '--test-name-pattern', _rx(pattern), f'tests/live/{file}.test.mjs']


_ROWS = [
    ('c2-mute', 'app/shot-guard.js', 'if (play) P.play = function () { this.muted = true;', 'if (play) P.play = function () {', U('shot-guard')),
    ('c2-mute-event', 'app/shot-guard.js', 'e.target.muted = true;', '', U('shot-guard')),
    ('c2-seed', 'app/shot-guard.js', 'w.Math.random = function () {', 'w.Math.unused = function () {', U('shot-guard')),
    ('c2-clock', 'app/shot-guard.js', 'w.Date = Shifted;', '', U('shot-guard')),
    ('c2-clock-proto', 'app/shot-guard.js', 'Shifted.prototype = Real.prototype;', '', U('shot-guard')),
    ('c2-clock-runs', 'app/shot-guard.js', 'return realNow() + shift; };', 'return Number(boot.at); };', U('shot-guard')),
    ('c2-mark-real', 'app/shot-guard.js', 'var mark = function () { w.__dcChanged = realNow(); };', 'var mark = function () { w.__dcChanged = w.Date.now(); };', U('shot-guard')),
    ('c2-real-clock', 'app/shot-guard.js', 'w.__dcNow = realNow;', 'w.__dcNow = function () { return w.Date.now(); };', U('shot-guard')),
    ('c2-pause', 'app/shot-guard.js', 'watcher.disconnect(); held = html(); };', 'held = html(); };', U('shot-guard')),
    ('c2-pause-keep', 'app/shot-guard.js', 'if (watcher.takeRecords().length) mark(); ', '', U('shot-guard')),
    ('c2-cookie-write', 'app/shot-guard.js', 'else write(v); } });', 'else real.set.call(this, v); } });', U('shot-guard')),
    ('c2-cookie-clock', 'app/shot-guard.js', "Real.parse(attrs.expires || '') <= clock();", "Real.parse(attrs.expires || '') <= realNow();", U('shot-guard')),
    ('c2-cookie-age', 'app/shot-guard.js', "age !== undefined && age !== '' ? Number(age) <= 0 : ", '', U('shot-guard')),
    ('c2-cookie-path', 'app/shot-guard.js', '!== 0) return;', '!== 0) {}', U('shot-guard')),
    ('c2-res-fail', 'app/shot-guard.js', 'if (address && loaded.get(address) !== false) loaded.set(address, ok);', 'if (address) loaded.set(address, ok);', U('shot-guard')),
    ('c2-res-css', 'app/shot-guard.js', "if (r.initiatorType !== 'css') return;", 'return;', U('shot-guard')),
    ('c2-boot-clear', 'app/shot-guard.js', "w.name = '';", '', U('shot-guard')),
    ('c2-push', 'app/shot-guard.js', 'if (H && H.replaceState) H.pushState = H.replaceState;', '', U('shot-guard')),
    ('c2-navigate', 'app/shot-guard.js', "if (e.navigationType !== 'push' || !e.cancelable) return;", 'return;', U('shot-guard')),
    ('c2-foreign-fetch', 'app/shot-guard.js', 'out.then(null, failed);', '', U('shot-guard')),
    ('c2-foreign-xhr', 'app/shot-guard.js', "this.addEventListener('error', failed);", '', U('shot-guard')),
    ('c2-guard-flag', 'app/serve.py', "shot = bare and q.get('shot', ['0'])[0] == '1'", "shot = q.get('shot', ['0'])[0] == '1'", P('test_agent_http')),
    ('c2-driver-tag', 'app/serve.py', '<script type="module" src="/app/shot-driver.js"></script>{html[at:]}', '{html[at:]}', P('test_agent_http')),
    ('c2-framers-shot', 'app/serve.py', 'self.send_header(\'Content-Security-Policy\', _shot_framers(self.server.server_address[1]) + "; frame-src \'none\'; object-src \'none\'")', 'pass', P('test_agent_http')),
    ('c2-framers-room', 'app/serve.py', "if getattr(self, 'path', '').split('?')[0] == '/app/shot-room.html':", 'if False:', P('test_agent_http')),
    ('c2-framers-origin', 'app/serve.py', "return f'frame-ancestors http://localhost:{port}'", "return 'frame-ancestors *'", P('test_agent_http')),
    ('c2-link', 'bin/state.py', "http://localhost:{port}/app/", "http://127.0.0.1:{port}/app/", P('test_state')),
    ('c2-room-top', 'app/shot-room.js', 'if (win.parent === win) return;', '', U('shot-room')),
    ('c2-room-origin', 'app/shot-room.js', " || e.origin !== shell", '', U('shot-room')),
    ('c2-room-source', 'app/shot-room.js', "e.source !== win.parent || ", '', U('shot-room')),
    ('c2-room-local', 'app/shot-room.js', 'win.localStorage.clear();', '', U('shot-room')),
    ('c2-room-session', 'app/shot-room.js', 'win.sessionStorage.clear();', '', U('shot-room')),
    ('c2-room-db', 'app/shot-room.js', 'if (db.name !== ROOM_MARK) await done(win.indexedDB.deleteDatabase(db.name));', ';', U('shot-room')),
    ('c2-room-cache', 'app/shot-room.js', 'await win.caches.delete(key);', ';', U('shot-room')),
    ('c2-room-worker', 'app/shot-room.js', 'await registration.unregister();', ';', U('shot-room')),
    ('c2-room-ok', 'app/shot-room.js', 'catch { reply = { ok: false }; }', 'catch { }', U('shot-room')),
    ('c2-look', 'app/shot-driver.js', 'win.devicePixelRatio !== want.dpr || ', '', U('shot-driver')),
    ('c2-theme', 'app/shot-driver.js', ' || themeOf(win) !== want.theme', '', U('shot-driver')),
    ('c2-size', 'app/shot-driver.js', ' || win.innerWidth !== want.width || win.innerHeight !== want.height', '', U('shot-driver')),
    ('c2-recheck', 'app/shot-driver.js', 'due = looks === 1 ? loaded + RECHECK_MS : now() + AGAIN_MS;', 'due = now();', U('shot-driver')),
    ('c2-agree', 'app/shot-driver.js', 'if (last !== null && !(await changed(last, shot.full))) {', 'if (last !== null) {', U('shot-driver')),
    ('c2-again', 'app/shot-driver.js', "if (looks === 3) return miss('unstable');", "if (looks === 2) return miss('unstable');", U('shot-driver')),
    ('c2-life-capture', 'app/shot-driver.js', 'const shot = await within(capture(got.box), end - now());', 'const shot = await capture(got.box);', U('shot-driver')),
    ('c2-blocked', 'app/shot-driver.js', "if (!(await within(canShow(got.box), end - now()))) return miss('blocked');", '', U('shot-driver')),
    ('c2-foreign', 'app/shot-driver.js', "if (win.__dcForeign) return miss('localhost');", '', U('shot-driver')),
    ('c2-flaky', 'app/shot-driver.js', "if (flaky(job.resources, resources)) return miss('flaky');", '', U('shot-driver')),
    ('c2-differ', 'app/shot-driver.js', "if (!(await changed(job.prior, shot.full))) return miss('same');", '', U('shot-driver')),
    ('c2-real-time', 'app/shot-driver.js', 'now: () => win.__dcNow(),', 'now: () => Date.now(),', U('shot-driver')),
    ('c2-awake', 'app/shot-driver.js', 'win.requestAnimationFrame(frame);\n  const timer', 'const timer', U('shot-driver')),
    ('c2-drv-top', 'app/shot-driver.js', 'if (win.parent === win) return Promise.resolve();', '', U('shot-driver')),
    ('c2-drv-origin', 'app/shot-driver.js', ' || e.origin !== shell', '', U('shot-driver')),
    ('c2-drv-source', 'app/shot-driver.js', 'e.source !== win.parent || ', '', U('shot-driver')),
    ('c2-drv-once', 'app/shot-driver.js', 'taken = true; ', '', U('shot-driver')),
    ('c2-drv-ready', 'app/shot-driver.js', "return ready().then(() => win.parent.postMessage({ dc: 'ready' }, shell), () => {});", "win.parent.postMessage({ dc: 'ready' }, shell);\n  return ready().catch(() => {});", U('shot-driver')),
    ('c2-offscreen', 'app/shot-guard.js', "kinds.set(this, 'offscreen');", '', U('shot-guard')),
    ('c2-remark', 'app/shot-driver.js', "const got = job.side === 'before' ? marks(aimed) : aimed;", 'const got = aimed;', U('shot-driver')),
    ('c2-remark-level', 'app/shot-driver.js', 'level: r.level - base', 'level: r.level', U('shot-driver')),
    ('c2-anchor-wait', 'app/shot-driver.js', "if (now() >= loaded + RECHECK_MS) return miss('anchor');", "return miss('anchor');", U('shot-driver')),
    ('c2-name-back', 'app/shot-guard.js', "w.addEventListener('pagehide', function () { w.name = named; });", '', U('shot-guard')),
    ('c2-changed-under', 'app/shot-driver.js', 'if (win.__dcChanged !== since) {', 'if (false) {', U('shot-driver')),
    ('c2-held', 'app/shot-guard.js', 'if (held !== null && html() !== held) mark(); ', '', U('shot-guard')),
    ('c2-room-foreign', 'app/shot-room.js', 'if (!(await ours(win))) return false;', 'await ours(win);', U('shot-room')),
    ('c2-room-mark', 'app/shot-room.js', '(await done(win.indexedDB.open(ROOM_MARK))).close();', ';', U('shot-room')),
    ('c2-room-spare', 'app/shot-room.js', 'if (db.name !== ROOM_MARK) ', '', U('shot-room')),
    ('c2-room-says', 'app/shot-room.js', 'reply = { ok: false, foreign: true };', 'reply = { ok: false };', U('shot-room')),
    ('c2-root-inert', 'app/shot-guard.js', 'if (root) root.inert = true;', '', U('shot-guard')),
    ('c2-root-modal', 'app/shot-guard.js', 'this.inert = true; return show.apply', 'return show.apply', U('shot-guard')),
    ('c2-room-files', 'app/shot-room.js', "for (const name of await names(dir)) await dir.removeEntry(name, { recursive: true });", '', U('shot-room')),
    ('c2-room-files-foreign', 'app/shot-room.js', " || (await names(await files(win))).length", '', U('shot-room')),
    ('c2-looked', 'app/shot-driver.js', 'if (looks === 1) looked();', ';', U('shot-driver')),
    ('c2-looked-post', 'app/shot-driver.js', "win.parent.postMessage({ dc: 'looked', nonce: e.data.nonce }, shell)", 'undefined', U('shot-driver')),
    ('c2-focus', 'app/shot-guard.js', 'w.focus = function () {};', '', U('shot-guard')),
    ('c2-trusted', 'app/shot-driver.js', 'if (!e.isTrusted) return;', '', U('shot-driver')),
    ('c2-outer', 'app/shot-guard.js', "w.document.documentElement ? w.document.documentElement.outerHTML : ''", "w.document.body ? w.document.body.innerHTML : ''", U('shot-guard')),
    ('c2-awake-start', 'app/shot-driver.js', 'const awake = keepAwake(win);', 'const awake = () => {};', U('shot-driver')),
    ('c2-awake-stop', 'app/shot-driver.js', '    awake();\n', '', U('shot-driver')),
    ('c2-awake-timer', 'app/shot-driver.js', 'on = false; win.clearInterval(timer);', 'on = false;', U('shot-driver')),
    ('c2-awake-loop', 'app/shot-driver.js', 'on = false; win.clearInterval(timer);', 'win.clearInterval(timer);', U('shot-driver')),
    ('c2-frame-src', 'app/serve.py', '+ "; frame-src \'none\'; object-src \'none\'")', '+ "; object-src \'none\'")', P('test_agent_http')),
    ('c2-object-src', 'app/serve.py', '+ "; frame-src \'none\'; object-src \'none\'")', '+ "; frame-src \'none\'")', P('test_agent_http')),
    ('c2-bare', 'app/turn-shot.js', "q.set('bare', '1');", '', U('turn-shot')),
    ('c2-shot-flag', 'app/turn-shot.js', "q.set('shot', '1');", '', U('turn-shot')),
    ('c2-host', 'app/turn-shot.js', "q.delete('host');", '', U('turn-shot')),
    ('c2-task-address', 'app/turn-shot.js', '`/t/${encodeURIComponent(task)}/commented?', '`/commented?', U('turn-shot')),
    ('c2-stamp-before', 'app/turn-shot.js', "if (want !== null && first !== want) return { never: 'stamp' };", '', U('turn-shot')),
    ('c2-never', 'app/turn-shot.js', 'if (got.miss) return NEVER.includes(got.miss) ? { never: got.miss } : { miss: true };', 'if (got.miss) return { miss: true };', U('turn-shot')),
    ('c2-fails', 'app/turn-shot.js', 'if (e.fails >= TRIES) drop(e); else save();', 'save();', U('turn-shot')),
    ('c2-unchanged-it', 'app/turn-shot.js', '|| end === start) return drop(e);', '|| false) return drop(e);', U('turn-shot')),
    ('c2-hidden-tab', 'app/turn-shot.js', 'if (busy || !entries.length || !visible()) return;', 'if (busy || !entries.length) return;', U('turn-shot')),
    ('c2-hopeless', 'app/turn-shot.js', 'if (HOPELESS.includes(err?.code)) drop(e); else fail(e); }', 'fail(e); }', U('turn-shot')),
    ('c2-pins-inside', 'app/turn-shot.js', 'pins: e.before.inside', 'pins: e.total', U('turn-shot')),
    ('c2-pair', 'app/turn-shot.js', 'seed: seed(), ', '', U('turn-shot')),
    ('c2-second', 'app/turn-shot.js', 'at: Math.floor(now() / 1000) * 1000,', 'at: now(),', U('turn-shot')),
    ('c2-state', 'app/turn-shot.js', "for (const k of ['it', 'page', 'host', 'bare', 'shot', 'ch']) q.delete(k);", '', U('turn-shot')),
    ('c2-old', 'app/turn-shot.js', 'if (now() - e.at > MAX_AGE_MS || (space() !== null && e.space !== space())) { drop(e); continue; }', '', U('turn-shot')),
    ('c2-space', 'app/turn-shot.js', ' || (space() !== null && e.space !== space())', '', U('turn-shot')),
    ('c2-snap-once', 'app/turn-shot.js', 'const { local, session, cookie } = e.snapshot;', 'const { local, session, cookie } = takeSnapshot(page()?.win);', U('turn-shot')),
    ('c2-snap-size', 'app/turn-shot.js', 'return size + cookie.length > SNAPSHOT_MAX ? null', 'return false ? null', U('turn-shot')),
    ('c2-life-stamp', 'app/turn-shot.js', 'const first = await within(stamp(e), life);', 'const first = await stamp(e);', U('turn-shot')),
    ('c2-no-twin', 'app/turn-shot.js', 'const p = frames.can() ? page() : null;', 'const p = page();', U('turn-shot')),
    ('c2-wire-code', 'app/shot-wire.js', 'return NEVER.includes(data.code) || RETRY.includes(data.code) ? { miss: data.code } : bad;', 'return { miss: data.code };', U('shot-wire')),
    ('c2-wire-kind', 'app/shot-wire.js', "!data.full.startsWith('data:image/jpeg;base64,') || ", '', U('shot-wire')),
    ('c2-wire-size', 'app/shot-wire.js', '!str(data.full, FULL_MAX) || ', "typeof data.full !== 'string' || ", U('shot-wire')),
    ('c2-wire-box', 'app/shot-wire.js', ' && b[k] >= 0', '', U('shot-wire')),
    ('c2-wire-after', 'app/shot-wire.js', "if (side !== 'before') return out;", '', U('shot-wire')),
    ('c2-twin', 'app/turn-shot-frames.js', "(win.location.hostname === 'localhost' ? `http://127.0.0.1:${win.location.port}` : '')", "`http://127.0.0.1:${win.location.port}`", U('turn-shot-frames')),
    ('c2-lock', 'app/turn-shot-frames.js', 'return await locks.request(LOCK, { signal: win.AbortSignal.timeout(lockMs) }, async () => {', 'return await (async (job) => job())(async () => {', U('turn-shot-frames')),
    ('c2-fill-ok', 'app/turn-shot-frames.js', "if (reply.ok !== true) throw new Error(reply.foreign === true ? 'foreign' : 'room');", '', U('turn-shot-frames')),
    ('c2-msg-source', 'app/turn-shot-frames.js', 'e.source !== el.contentWindow || ', '', U('turn-shot-frames')),
    ('c2-msg-origin', 'app/turn-shot-frames.js', ' || e.origin !== origin', '', U('turn-shot-frames')),
    ('c2-left', 'app/turn-shot-frames.js', "if (loads > 1) { left = true; waiting?.reject(new Error('gone')); }", '', U('turn-shot-frames')),
    ('c2-close', 'app/turn-shot-frames.js', '      el.remove();\n', '', U('turn-shot-frames')),
    ('c2-decode', 'app/turn-shot-frames.js', "return out.full && !(await decodes(out.full)) ? { miss: 'capture' } : out;", 'return out;', U('turn-shot-frames')),
    ('c2-hidden', 'app/turn-shot-frames.js', 'filter:opacity(0);', 'visibility:hidden;', U('turn-shot-frames')),
    ('c2-sandbox', 'app/turn-shot-frames.js', "'allow-scripts allow-same-origin'", "'allow-scripts allow-same-origin allow-modals'", U('turn-shot-frames')),
    ('c2-inert', 'app/turn-shot-frames.js', "el.setAttribute('inert', '');", '', U('turn-shot-frames')),
    ('c2-send', 'app/agent-mode.js', '          shot?.sent(reply?.turn, at.chat);\n', '', U('turn-wiring')),
    ('c2-retry-pin', 'app/agent-mode.js', 'name === "retry" ? [...st.batch.pending, data.pin] : st.batch.pending', 'st.batch.pending', U('turn-wiring')),
    ('c2-tick', 'app/app.js', 'setInterval(() => { turnShot.tick(); }, STAMP_EVERY_MS);', '', U('turn-wiring')),
    ('c2-overview', 'app/app.js', "if (mode === 'canvas' || homeOpen || !picked || !currentTaskId) return null;", 'if (!picked) return null;', U('turn-wiring')),
    ('c2-stamp-task', 'app/app.js', '`/t/${encodeURIComponent(e.task)}/api/it-stamp?it=', '`/api/it-stamp?it=', U('turn-wiring')),
    ('c2-option', 'app/app.js', '\n    turnShot,\n', '\n', U('turn-wiring')),
    ('c2-space-wire', 'app/app.js', 'space: () => spaceNow()?.id ?? null,', '', U('turn-wiring')),
    ('c2-frames-wire', 'app/app.js', 'frames: createShotFrames({ win: window }),', 'frames: { can: () => false },', U('turn-wiring')),
    ('c2-share-held', 'commenter/src/comment-layer.js', 'holdEndless(document);', '', C('shot-wiring')),
    ('c2-stuck-screen', 'app/turn-picture.js', ' && n.getBoundingClientRect().height < win.innerHeight) return true;', ') return true;', U('turn-picture')),
    ('c2-share-order', 'commenter/src/comment-layer.js', 'try { still.apply(doc); } catch (e) { /* збій заморозки не губить знімок, що вдався б і так */ }\n        try { normalizeClone(doc, root, toRgba); } catch (e) { /* те саме для нормалізації */ }', 'try { normalizeClone(doc, root, toRgba); } catch (e) { /* те саме для нормалізації */ }\n        try { still.apply(doc); } catch (e) { /* збій заморозки не губить знімок, що вдався б і так */ }', C('shot-wiring')),
    ('c2-share-marks', 'commenter/src/comment-layer.js', 'if (walked) still.undo();', '', C('shot-wiring')),
    ('c2-share-late', 'commenter/src/comment-layer.js', 'if (walked) still.undo();', 'still.undo();', C('shot-wiring')),
    ('c2-share-end', 'commenter/src/comment-layer.js', '} finally { still.undo(); }\n    },', '} finally {}\n    },', C('shot-wiring')),
    ('c2-share-dark', 'commenter/src/comment-layer.js', 'toRgba, prefersDark);', 'toRgba, false);', C('shot-wiring')),
    ('c2-region-hold', 'commenter/src/comment-layer.js', 'try { holdEndless(document); } catch (e)', 'try { } catch (e)', C('shot-wiring')),
    ('c2-region-skip', 'commenter/src/comment-layer.js', " || n.hasAttribute('data-canvas-inspector')),", '),', C('shot-wiring')),
    ('c2-hold-time', 'commenter/src/shot-page.js', 'a.currentTime = HELD_MS; ', '', C('shot-page')),
    ('c2-hold-pause', 'commenter/src/shot-page.js', 'a.pause(); ', '', C('shot-page')),
    ('c2-hold-script', 'commenter/src/shot-page.js', ' else a.finish();', '', C('shot-page')),
    ('c2-hold-css', 'commenter/src/shot-page.js', '(css || a.timeline', '(a.timeline', C('shot-page')),
    ('c2-hold-scroll', 'commenter/src/shot-page.js', 'a.timeline !== doc.timeline || a.playState', 'a.playState', C('shot-page')),
    ('c2-hold-paused', 'commenter/src/shot-page.js', " || a.playState === 'paused')) continue;", ')) continue;', C('shot-page')),
    ('c2-lv-capture', 'app/shot-driver.js', 'try { return await win.CommentLayer._captureRegion(box); }', "try { return { miss: 'x' }; }", L('agent-turn-picture', '1: картка')),
    ('c2-lv-anchor', 'app/turn-picture.js', "at.y + rel.dy", "before.box.y", L('agent-turn-picture', '6: блок')),
    ('c2-lv-late', 'app/shot-driver.js', 'if (last !== null && !(await changed(last, shot.full))) {', 'if (true) {', L('agent-turn-picture', '4: сторінка')),
    ('c2-lv-seed', 'app/shot-guard.js', 'w.Math.random = function () {', 'w.Math.unused = function () {', L('agent-turn-picture', '8: жива сторінка (shuffle)')),
    ('c2-lv-push', 'app/shot-guard.js', 'if (H && H.replaceState) H.pushState = H.replaceState;', '', L('agent-turn-picture', '7: прихована')),
    ('c2-lv-storage', 'app/shot-room.js', 'for (const [k, v] of local) win.localStorage.setItem(k, v);', '', L('agent-turn-picture', '14: прихований')),
    ('c2-lv-state', 'app/turn-shot.js', 'const { local, session, cookie } = e.snapshot;', 'const { local, session, cookie } = takeSnapshot(page()?.win);', L('agent-turn-picture', '11: те, що')),
    ('c2-lv-twin', 'app/turn-shot-frames.js', 'http://127.0.0.1:${win.location.port}', 'http://localhost:${win.location.port}', L('agent-turn-picture', '7: прихована')),
    ('c2-lv-foreign', 'app/shot-driver.js', "if (win.__dcForeign) return miss('localhost');", '', L('agent-turn-picture', '12: сторінка')),
    ('c2-wire-mark', 'app/shot-wire.js', "c?.mark && typeof c.mark === 'object' ? { mark: c.mark } : null", 'c', U('shot-wire')),
    ('c2-wire-plain', 'app/shot-wire.js', 'chain: JSON.parse(text)', 'chain: data.chain', U('shot-wire')),
    ('c2-share-repair', 'commenter/src/comment-layer.js', 'return repairClone(doc, root, { scale: options.scale, area }).catch(', 'return Promise.resolve().catch(', C('shot-wiring', 'shot-repair')),
    ('c2-marks-why', 'app/turn-shot.js', '(why ? { never: why } : takeBefore(spec))', 'takeBefore(spec)', U('turn-shot')),
    ('c2-area', 'commenter/src/comment-layer.js', '{ scale: options.scale, area }', '{ scale: options.scale }', C('shot-wiring')),
    ('c2-foreign-miss', 'app/turn-shot-frames.js', "return { miss: e?.message === 'foreign' ? 'foreign' : 'room' };", "return { miss: 'room' };", U('turn-shot-frames')),
    ('c2-foreign-never', 'app/shot-wire.js', "'gone', 'foreign', 'focus'];", "'gone', 'focus'];", U('turn-shot-frames')),
    ('c2-disown', 'app/turn-shot-frames.js', "if (win.location.hostname === '127.0.0.1') win.indexedDB?.deleteDatabase(ROOM_MARK);", '', U('turn-shot-frames')),
    ('c2-marks-first', 'app/turn-picture.js', 'await turn();                                             //', 'if (chains.length) await turn();                          //', U('turn-picture')),
    ('c2-lv-wipe-foreign', 'app/shot-room.js', 'if (!(await ours(win))) return false;', 'await ours(win);', L('agent-turn-picture', '15: без')),
    ('c2-stamp-after', 'app/turn-shot.js', "if ((await (seen || within(stamp(e), life))) !== first) return { never: 'stamp' };", '', U('turn-shot')),
    ('c2-stamp-look', 'app/turn-shot.js', 'looked: () => { seen ||= within(stamp(e), life).catch(() => null); } }, life);', 'looked: () => {} }, life);', U('turn-shot')),
    ('c2-before-once', 'app/turn-shot.js', 'if (r.never || r.miss) return drop(e);', 'if (r.never) return drop(e);\n      if (r.miss) return fail(e);', U('turn-shot')),
    ('c2-queue-moved', 'app/turn-shot.js', 'if (start !== e.stamp || end === undefined', 'if (start === undefined || end === undefined', U('turn-shot')),
    ('c2-befores', 'app/turn-shot.js', 'if (befores) return; ', '', U('turn-shot')),
    ('c2-held-total', 'app/turn-shot.js', 'held.total += list.length; ', '', U('turn-shot')),
    ('c2-moved', 'app/turn-shot.js', 'if (chat) held.chat = chat; ', '', U('turn-shot')),
    ('c2-cancelled', 'app/turn-shot.js', 'const e = entries.find((x) => x.turn === turn);\n    if (e) drop(e);', '', U('turn-shot')),
    ('c2-call-journal', 'app/turn-shot.js', 'const said = await within(turnStamps(e), call);', 'const said = await turnStamps(e);', U('turn-shot')),
    ('c2-call-data', 'app/turn-shot.js', 'const prior = await within(pictureData(e), call);', 'const prior = await pictureData(e);', U('turn-shot')),
    ('c2-cancel-hook', 'app/agent-mode.js', 'turnShot?.cancelled(mine.id);', '', U('turn-wiring')),
    ('c2-wipe', 'app/turn-shot-frames.js', '          await wipe();\n', '', U('turn-shot-frames')),
    ('c2-msg-nonce', 'app/turn-shot-frames.js', "return (d?.dc === 'shot' || d?.dc === 'miss') && d.nonce === id;", "return d?.dc === 'shot' || d?.dc === 'miss';", U('turn-shot-frames')),
    ('c2-looked-call', 'app/turn-shot-frames.js', 'looked?.(); return false; }', 'return false; }', U('turn-shot-frames')),
    ('c2-note-set', 'app/turn-shot-frames.js', '        note(true);\n', '', U('turn-shot-frames')),
    ('c2-note-keep', 'app/turn-shot-frames.js', "(e) => { if (e?.message === 'foreign') note(false); }", '() => note(false)', U('turn-shot-frames')),
    ('c2-note-start', 'app/turn-shot-frames.js', 'if (left && twin()) locks.request(LOCK, {}, wipe).catch(() => {});', '', U('turn-shot-frames')),
    ('c2-lv-inert', 'app/shot-guard.js', 'if (root) root.inert = true;', '', L('agent-turn-picture', '16: прихована сторінка з focus')),
    ('c2-lv-look', 'app/turn-shot.js', 'looked: () => { seen ||= within(stamp(e), life).catch(() => null); } }, life);', 'looked: () => {} }, life);', L('agent-turn-picture', '17: короткий')),
    ('c2-room-first', 'app/turn-shot-frames.js', "try { await room(snapshot, left()); } catch (e) { return { miss: e?.message === 'foreign' ? 'foreign' : 'room' }; }", 'try { await room(snapshot, left()); } catch { /* далі */ }', U('turn-shot-frames')),
    ('c2-after-waits', 'app/turn-shot.js', "if (e.end === null && !taking.has(e.turn)) await learn(e);", "if (e.end === null) await learn(e);", U('turn-shot')),
    ('c2-late-before', 'app/agent_hub.py', "if any(ev.get('type') == 'picture' and ev.get('turn') == turn for ev in", "if any(ev.get('turn') == turn for ev in", P('test_agent_pictures')),
    ('c2-before-after-row', 'app/agent_hub.py', "                    raise HubError('stale')\n                agent_pictures.save(task_dir, before, raw)", "                    pass\n                agent_pictures.save(task_dir, before, raw)", P('test_agent_pictures')),
    ('c2-awaiting', 'app/agent_hub.py', "                    self._awaiting.append(turn)\n", "                    pass\n", P('test_agent_pictures')),
    ('c2-net-off', 'app/turn-shot-frames.js', 'if (watched) stop = watchFocus(', 'if (false) stop = watchFocus(', U('turn-shot-frames')),
    ('c2-net-hidden', 'app/turn-shot-frames.js', 'if (cur === hidden) return true;', 'if (cur === hidden) return false;', U('turn-shot-frames')),
    ('c2-net-body', 'app/turn-shot-frames.js', 'if (held.frame) return nowhere && inner(held.el) === held.doc;', 'if (held.frame) return false;', U('turn-shot-frames')),
    ('c2-net-reload', 'app/turn-shot-frames.js', 'return nowhere && inner(held.el) === held.doc;', 'return nowhere;', U('turn-shot-frames')),
    ('c2-net-into', 'app/turn-shot-frames.js', "return !nowhere && cur.tagName === 'IFRAME';", 'return false;', U('turn-shot-frames')),
    ('c2-net-certain', 'app/turn-shot-frames.js', "return !nowhere && cur.tagName === 'IFRAME';", 'return !nowhere && cur !== held.el;', U('turn-shot-frames')),
    ('c2-net-gesture', 'app/turn-shot-frames.js', 'now() - gesture <= GESTURE_MS', 'false', U('turn-shot-frames')),
    ('c2-net-typing', 'app/turn-shot-frames.js', "|| e.metaKey || e.ctrlKey || e.altKey;", "|| e.type === 'keydown';", U('turn-shot-frames')),
    ('c2-net-repaint', 'app/turn-shot-frames.js', '!held || !held.el.isConnected || now()', '!held || now()', U('turn-shot-frames')),
    ('c2-net-forget', 'app/turn-shot-frames.js', "else held = null;  ", "else void 0;  ", U('turn-shot-frames')),
    ('c2-net-front', 'app/turn-shot-frames.js', 'if (!document.hasFocus()) return;', '', U('turn-shot-frames')),
    ('c2-net-back', 'app/turn-shot-frames.js', '      restore();\n      lost();', '      lost();', U('turn-shot-frames')),
    ('c2-net-inner', 'app/turn-shot-frames.js', 'held.at?.focus?.({ preventScroll: true });', '', U('turn-shot-frames')),
    ('c2-net-shadow', 'app/turn-shot-frames.js', 'while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;', '', U('turn-shot-frames')),
    ('c2-net-listen', 'app/turn-shot-frames.js', '  const check = () => {\n    listen();\n', '  listen();\n  const check = () => {\n', U('turn-shot-frames')),
    ('c2-net-page', 'app/turn-shot-frames.js', "if (stolen.has(pageOf(path))) return { miss: 'focus' };", '', U('turn-shot-frames')),
    ('c2-net-never', 'app/shot-wire.js', "'foreign', 'focus'];", "'foreign'];", U('turn-shot', 'shot-wire')),
    ('c2-lv-net', 'app/turn-shot-frames.js', 'if (watched) stop = watchFocus(', 'if (false) stop = watchFocus(', L('agent-turn-picture', '19: крадій (вкладена рамка з полем), набір у поле оболонки')),
    ('c2-lv-net-reload', 'app/turn-shot-frames.js', 'return nowhere && inner(held.el) === held.doc;', 'return !nowhere || held.el !== cur;', L('agent-turn-picture', '20: власні переходи')),
    ('c2-under', 'app/agent-chat-model.js', "chat.rows.splice(end + 1, 0, row);", "chat.rows.push(row);", U('turn-card')),
    ('c2-replace', 'app/agent-chat-model.js', "if (old >= 0) chat.rows.splice(old, 1, row); else", "if (false) chat.rows.splice(old, 1, row); else", U('turn-card')),
    ('c2-repaint', 'app/agent-chat-model.js', ', "compacted", "picture"]);', ', "compacted"]);', U('turn-card')),
    ('c2-render', 'app/agent-views.js', '    case "picture": return pictureHTML(row, tr);\n', "", U('turn-card')),
    ('c2-url', 'app/turn-card.js', "NAME_RE.test(name)\n  ?", "name\n  ?", U('turn-card')),
    ('c2-title', 'app/turn-card.js', "row.pins > 1 && row.pins >= row.total", "row.pins > 1", U('turn-card')),
    ('c2-after-first', 'app/turn-card.js', "value: 'after', items:", "value: 'before', items:", U('turn-card')),
    ('c2-side', 'app/turn-card.js', "if (sides.get(turn) === 'before') {", "if (false) {", U('turn-card')),
    ('c2-gone', 'app/turn-card.js', "card.hidden = true;", "", U('turn-card')),
    ('c2-guard', 'app/app.js', " || r.kind === 'picture').map(idOf);", ").map(idOf);", U('agent-card-guard')),
    ('c2-lv-attach', 'app/app.js', "  attachPictures(el, agmSides, agmShotView());\n", "", L('agent-turn-picture', '1: картка')),
    ('c2-url-task', 'app/turn-card.js', "`/t/${encodeURIComponent(task)}/api/local-shots/${name}`", "`/api/local-shots/${name}`", U('turn-card')),
    ('c2-show-page', 'app/app.js', "if (mode === 'canvas' || picked !== row.it || pickedPage !== row.page || stateToHash(pickedState) !== stateToHash(state)) {", 'if (false) {', U('turn-card')),
    ('c2-show-state', 'app/app.js', 'st: stateToHash(state), h: null', 'st: null, h: null', U('turn-card')),
    ('c2-gone-memory', 'app/turn-card.js', 'if (yes) gone.add(turn);', '', U('turn-card')),
    ('c2-gone-404', 'app/turn-card.js', 'r.status === 404', '!r.ok', U('turn-card')),
    ('c2-gone-net', 'app/turn-card.js', 'r.status === 404, () => false', 'r.status === 404, () => true', U('turn-card')),
    ('c2-hidden-css', 'app/agent-mode.css', '.agc-shot[hidden],.agc-shot [hidden]{display:none}', '.agc-shot[hidden]{display:none}', U('turn-card')),
    ('c2-narrow-grid', 'app/agent-mode.css', 'grid-template-columns:minmax(0,1fr);', '', U('turn-card')),
    ('c2-narrow-head', 'app/agent-mode.css', '.agc-shot__h{display:flex;flex-wrap:wrap;', '.agc-shot__h{display:flex;', U('turn-card')),
    ('c2-off-badge', 'app/turn-card.js', "if (off) off.hidden = !!open && open.it === card.dataset.it && open.page === card.dataset.page;", '', U('turn-card')),
    ('c2-zoom-none', 'app/turn-card.js', 'if (pic) pic.disabled = !zoom;', '', U('turn-card')),
    ('c2-pic-label', 'app/turn-card.js', ' aria-label="${esc(title)}">`', '>`', U('turn-card')),
    ('c2-focus-turn', 'app/app.js', 'return `.agc-shot[data-turn="${q(shot.dataset.turn)}"] ', 'return `.agc-shot ', U('turn-card')),
    ('c2-port-low', 'tests/live/agent-turn-picture.test.mjs', 'const CARD_PORT_BASE = 17100;', 'const CARD_PORT_BASE = 59300;', U('live-ports')),
    ('c2-lv-badge', 'app/agent-mode.css', '.agc-shot[hidden],.agc-shot [hidden]{display:none}', '.agc-shot[hidden]{display:none}', L('agent-turn-picture', '25: бейдж')),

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
    env = {k: v for k, v in os.environ.items() if k != 'DEAI_HOME'}      # заданий `DEAI_HOME` без причини червонить test_legacy_comments
    env.update(HOME=home, PYTHONDONTWRITEBYTECODE='1')                           # жодна мутація не торкається справжніх ~/.deai і ~/.claude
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
