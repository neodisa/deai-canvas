# ICONS.md — the Deai Canvas icon set

The rules every icon in Deai Canvas follows: the shell, the design system, the inspector, the flow tree and the commenter. A new icon is drawn by these rules. It is added as an object in `bin/icons-set.mjs` and given a name in `APP_NAMES` (or `COMMENTER_NAMES`). Then `node bin/icons.mjs` writes `app/icons.js` and `commenter/src/icons.js`, and `tests/icons-set.test.mjs` checks both files. The set has 85 objects and 92 drawings (8 of them rotated or mirrored from another).

## Origin

The owner asked on 25.11.2026 for one premium, consistent set in place of the four the app had grown. On 02.12.2026 they picked style **B · Fine** from three candidates drawn in a real piece of the shell. Each candidate value comes from the product:

- **Line:** the 400-weight stem of 13 px Deai Inter (1.14 px), the weight of tree labels.
- **Corners:** from the 32 px controls (6 px, 19 %).
- **Tone:** one tone, because the UI is flat with one tone and one accent.

## Rules (viewBox units; one unit = one display px at 16)

- **Canvas.** `0 0 16 16`.
  - Outer edges of keyshapes sit on whole pixels, so a line's centreline sits at edge + 0.625.
  - Straight lines that stand alone (shafts, stems, bars) sit on k + 0.625, so one edge lands on a whole pixel at 1×. `C0 = 7.625` is their centre line.
- **Live area.**
  - Squares are 12 (outer 2…14).
  - Wide shapes are 12 × 10 (folder: 2…14 × 3…13).
  - Tall shapes are 10 × 12 (page: 3…13 × 2…14).
  - Wide flat objects (flow frames, ruler) are 14 × 8 (1…15 × 4…12).
  - Circles are optically larger. A ring has an outer diameter of 13. The search ring is 10, plus the handle to the corner.
- **Weight.** 1.25, the same on every icon.
- **Ends and corners.**
  - Caps and joins are round.
  - Corner radius on the centreline is 2 on containers and 0.75 on small turns (tab steps, folds, teeth).
  - A corner never takes more than half its shorter side.
- **Line quality.** Exact geometry, with no wobble.
- **Tone.** One tone, `currentColor` only.
- **Body.**
  - The object's outline is one closed path with no `fill` attribute, so a CSS `fill` on the icon tints it.
  - Open lines set `fill="none"`.
  - Holes in a body are a second subpath with `fill-rule="evenodd"`.
- **Solid parts.** Dots, the stop square and the start disc set `fill="currentColor" stroke="none"`. They are drawn by their exact edges, not by a centreline.
- **Selected state.** `fill: color-mix(in oklch, currentColor 22%, transparent)` on the icon, so the body tints and lines and dots stay as they are. In `app/ds.css` the share is `--_tint`.
- **Negative space.** A gap is at least 1.33 (1 display px at 12 px), and 1.75 where there is room.
- **Detail.** At most three parts besides the body. No letters, except `text`, where the T is the convention.
- **Modifiers.** A modifier cuts a gap of 1.25 out of the base around it.
  - Plus: a 6 × 6 box in the bottom-right corner (9…15).
  - Slash: runs from top-left to bottom-right.
  - Dot: solid, radius 2, at (12, 4).
- **Overlap.** When one object sits behind another (copy, layers, iteration), the back object's lines stop short of the front one by the gap.
- **Signature.** The comment is the pin's bubble: round, with the bottom-left corner sharp (radius 0.75 there, 5 elsewhere). The glyph and the team pin on the page are one shape. The agent's pin is not this bubble: it is the Deai logo's silhouette (see Decisions).

## Pipeline

`bin/icons-set.mjs` is the source. It takes points, lines, arcs by centre and angle, and curves, and builds every icon from three kinds of path:

- `body`: closed and fillable;
- `parts`: open lines;
- `solid`: filled, with no stroke.

Modifier gaps come from `cut`: the base is sampled, points within the gap are dropped, and the rest are simplified back into lines (Ramer–Douglas–Peucker, ε 0.012). The module has no dependencies and writes nothing. `bin/icons.mjs` writes the files, and `bin/icons.mjs --check` only compares them.

## Sizes

Icons are shown at 16 (most), 14, 13 (inspector), 12, 15 (flow edit), 18 and 20. All are within 1.5× of 16, so one drawing at 16 serves every size and nothing has a second drawing. Gaps are tested at 12.

Changed with the set: the flow tree's chevron went from its own 10 px drawing to the set's chevron at 14. That is the size the design-system tree row uses, in the same 14 px box.

## Shared parts (centreline coordinates, e = 0.625)

- **Page.** `[[3+e,14−e],[3+e,2+e],[13−e−3.5,2+e],[13−e,2+e+3.5],[13−e,14−e]]`, radii `[R,R,RS,RS,R]`. The fold is `[[13−e−3.5,2+e],[13−e−3.5,2+e+3.5],[13−e,2+e+3.5]]`, open, with radius RS at the bend.
- **Folder.** `[[2+e,13−e],[2+e,3+e],[6.25,3+e],[7.75,5+e],[14−e,5+e],[14−e,13−e]]`, radii `[R,R,RS,RS,R,R]`.
- **Bubble.** A square 2…14 outer, radii `[5,5,5,0.75]` (top-left, top-right, bottom-right, bottom-left).
- **Eye.** Two quadratic curves from 1.625 to 14.375 on y 8, with control points at y 1.25 and 14.75. The pupil's centreline radius is 1.875.
- **Plus.** The crossing is on C0 and the arms are 4.5 long.
- **Arrow.** The shaft runs on C0 from 2 + e to 14 − e, with a head of 4.25 at ±45°. The other directions rotate it about `[C0, C0]`.

## Decisions

- **B over A and C (owner, 02.12.2026).** Known cost: on a 1× screen, a 1.25 line in `--ds-fg-3` on the dark panel goes soft. Keep 1.25 for every icon and don't thicken single icons. A heavier set is a rule change for the whole set.
- **B3a icons (20.12.2026).** `pick`, `way-inside` and `way-outside` were drawn by these rules and looked at in a render sheet beside `external`, `agent`, `element`, `select` and `dock-*`.
  - `pick` (app name `pick`): the element frame (10 × 10, radius 2) with the pointer's gap cut out of it by `cut` (1.25 + half the line), and the pointer as a closed body. It means "choose an element on the page". It is not `select` (the plain cursor) and not `inspect` (the crosshair).
  - `way-inside` (`wayin`): the window frame (12 × 10) with a solid dot, radius 1.75, at the centre. The agent is inside the canvas window.
  - `way-outside` (`wayout`): the `external` frame and arrow with a solid dot, radius 1.25, at (5.5, 10.5). The agent is in its own window, outside. They replace `agent` and `ext` in the panel's way switch; those two names stay for their other uses.
  - `dock-panel` and `dock-island` were already in the set from B2a; the render sheet confirmed them, so they were not redrawn.
- **Names are an API, so none of them disappears.**
  - Who uses them: code calls icons by name (`ico('…')`, `KIND_ICON`, `ROLE_ICONS`), and so do module manifests (`docs/modules/authoring.md`: an unknown name is refused).
  - Every name from before the set stays and points to an object: `iter` → iteration, `ango` → arrow-right, `globe` → language, `pin` → comment (our pin is the bubble), `redo` → undo mirrored.
  - New names follow the validator's pattern `[a-z][a-zA-Z0-9]*`.
- **Marks are not icons.** The Figma logo keeps its official drawing. The commenter's agent mark is the Deai logo itself: the outline and the frame's window from `app/logo.js`, filled, on its grid of 283. The commenter keeps a copy in `commenter/src/logo-pin.js`, and `tests/logo-pin.test.mjs` checks the copy against `app/logo.js`. The set's `agent` is the shell's icon for the agent panel.
- **The agent's pin is the logo's silhouette, not an icon in a bubble (owner, 03.12.2026).** Every "icon inside a round pin" option was rejected, the earlier frame-eye-hand mark included.
  - Shape: the number sits inside the logo outline. Every agent pin on the page has a number, in channels with no team too, and it matches the pin's row in the Agent panel. The logo with its window filled in paper is only for a DS bubble with no number (an Agent row without a pin number).
  - Size: height 24 (30 on a phone). Width 24, plus a quarter of the height for each extra digit; only the right half stretches.
  - Anchor: the tail tip (76.98 of 283 from the left, at the bottom) stands on the comment point.
  - Rings: paper 1.5 outside the fill. When selected, paper 2 plus a ring in the pin's tone.
  - Elsewhere: the DS bubble draws the same shape at 20 (`bubbleHTML({ agent: true })`). In the pin form's header, the mark is the logo at 16.
  - Team pins keep the round bubble.
- **Grid is drawn as 2 × 2.** It is the connections' "dashboard" role. A 3 × 3 table was a blot at 1×.
- **Ruler is drawn even with no caller in the app,** because the name is API.
- **Symbols carry no `fill`.** "No fill" is an attribute on the outer `<svg>` that `ico()` and `icoInline()` write.
  - Why: a `fill` on the symbol would stop the selected-state CSS from reaching the body. A presentation attribute on the outer `<svg>` gives way to that CSS.
  - Why not one CSS rule: it would miss pages without `ds.css`, such as the preview shell and SVG exports of flows.
  - Code that builds its own `<svg>` around `<use href="#i-…">` sets `fill="none"` on that `<svg>` or calls `ico()`; otherwise the body fills solid. `tests/icons-hand-use.test.mjs` checks every script in `app/` except `vendor/` and `icons.js` itself. Modules never do this: a manifest names the icon and the core draws it with `ico()`.
- **The tint reaches the element's own icon only** (a direct child: `.ds-row[aria-current="page"]>.ico` and the same for the checked segment and the pressed button). A current row also holds its chevron and its action buttons, and they stay as they are. The DS builders put the state icon as a direct child; a live gallery test checks both sides.
- **The tint uses `color-mix`, not `fill-opacity`.** `fill-opacity` is inherited, so it would fade the solid dots too (ask, agent, bot, warn, help, keyboard, end, dot, stroke-width).
- **Fixes after the first full sheet.**
  - Gear has 6 teeth (8 turned to mush at 1×).
  - Hand has three fingers and a thumb (four left gaps of 1.0).
  - Freeze has an open centre and short ticks.
  - Stop is a 6 × 6 solid.
  - Iteration is a stack of versions (two equal cards read as copy).
  - Language is a globe (a letter doesn't translate).
- **Flow kinds.**
  - `screen`: a frame with a header and one content line.
  - `state`: a frame with the dot modifier.
  - `loose`: a frame broken at its top-right corner.
  - `data`: a cylinder.
  - `start`: a solid disc.
  - `end`: a ring with a dot.
  - Dashes were dropped: they break up at 16 px. Because the cut opens the outline, `state` and `loose` have no body and don't tint.
- **One set everywhere.** The inspector's and the flow tree's own drawings went into the set. The commenter keeps its own copy (it imports nothing from the app), generated from the set and checked by a test.

## Neighbors

Render a new icon beside `folder`, `search` and `comment`.
