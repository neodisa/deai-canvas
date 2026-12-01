# Frame templates + island runway — implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans`. Steps use checkbox (`- [ ]`) syntax. Tasks run in order; each is TDD: failing test, FAIL, code, PASS, mutation proof, commit.

**Goal:** Replace the working-view width segment and the free-width field with one compact "Шаблони" dropdown. It holds three editable built-ins (Десктоп авто × авто, Планшет 768 × 1024, Мобайл 375 × 812) plus the user's own templates. The frame gets an exact W × H, a quiet label, scale-to-fit, and a static island runway under the stage. "Огляд" and "Флоу" use the same template list, widths only. Approved by the owner on 01.12.2026 (remark: "make the UI less crooked").

**Architecture:**
- All logic is pure and lives in `app/viewport.js`, unit-tested with `node --test`: templates, validation, storage parse/serialize, migration of `dc-viewport`, device-by-width, label text, scale/geometry, overview widths.
- `app/bar-model.js` and `app/shell-bar.js` only describe and draw the dropdown; `app/shell-palette.js` lists one ⌘K entry per template.
- `app/app.js` holds state, persistence and the DOM side. It never reloads the iframe: a template change is style only (CSS variables on `body`).
- All new CSS is gated by `body.dc-tpl`. The public preview shell (`ext-shell.js`) loads the same `styles.css`, so ungated rules would silently change it.

**Tech Stack:** vanilla ES modules, `app/serve.py` (unchanged), CSS on `--ds-*` tokens for everything the ratchet counts, `node --test`, Playwright chromium (live), Python unittest (regression only).

**Behaviour reference:** `git diff 230f7c0 proto/frames` (7 files, about +213/−68). It is prototype quality. Do not copy it blindly; see D-9 for what is deliberately different.

**Base:** branch `feat/frame-templates` at 230f7c0.

---

## Controller amendments (01.12.2026) — override the tasks below

These win over any conflicting step later in this plan.

1. **No helper captions in the UI** (owner rule: no hints or explanatory text he did not ask for).
   - Drop `vpCanvasNote` and the `.dd-note` row in the Огляд/Флоу menu entirely. In T8, assert its ABSENCE instead.
   - `vpTplHint` ("Enter — зберегти · Esc — скасувати") must not render as visible text. It may only be the editor's `aria-description`/`title`.
   - Validation errors and the clamp toast stay: they are feedback, not hints.
2. **Open question 1 (Overview widths)** is decided: follow "same list" literally. Editing a built-in's width moves Огляд to that width, and auto-shoot takes the new shots. Old shots stay on disk.
3. **Open question 2 (fill mode, two scrollbars)** is decided: keep the approved behaviour. Show it in the T14 screenshots.
4. **Open question 3 (runway against the real island)**: as written. Report any mismatch; do not change the numbers. Batch 2b's `--ds-h-island` (36) and `--ds-h-island-chips` (40) are now defined, so if 2b is merged into the base before execution, the fallbacks simply resolve to the tokens.
5. **Base.** Before T1, merge the then-current `feat/visual-v2-int` into this branch (`git merge`, never rebase) so the work sits on top of batch 2b.

---

## Rules for every task

1. **Commit command** (Ukrainian subject, no `git add -A`). Untracked new files are first added by explicit path with `git add <path>`.
   ```bash
   git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "<uk subject>" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>
   ```
2. **Unit:** `node --test tests/*.test.mjs`. A single file: `node --test tests/<file>`.
3. **Live: one file per command, under the lock.** Never ports 8765 or 4317. New live files use their own `portBase` (64500, 64600, 64700; the highest used today is 64300).
   ```bash
   until mkdir /tmp/deai-live.lock 2>/dev/null; do sleep 10; done; H=$(mktemp -d); HOME="$H" node --test --import ./tests/live/_env.mjs tests/live/<file>; rc=$?; rmdir /tmp/deai-live.lock; exit $rc
   ```
4. **Python:** `python3 -B -m unittest discover -s tests` (about 21 minutes) runs once, in T15. Earlier, only: `python3 -B -m unittest discover -s tests -p 'test_comments_role.py'`.
5. **Mutation proof.** Every new guard gets a step: break one line, see the named test go red, `git diff` to confirm only that line is broken, revert, see green. Never commit a mutation.
6. **Public repo.** No local paths, no real names, no absolute paths in code, docs or test output. Screenshots are not committed.
7. **Do not touch** `CHANGELOG.md`, `VERSION`, `app/serve.py`, `bin/*`, `commenter/*`, `app/ext-shell.js`, `app/ext-bar.js`.
8. **Strings.** No Cyrillic string literals in code (`tests/i18n-literals.test.mjs`). All UI text goes through `t()` in `app/i18n.js`, UK+EN pairs. User data (template names) goes through `labelArgs`/`esc`, never a key.
9. **Tooltips use `data-tip`, never `title`** (`app/tooltip.js`: two tooltips at once otherwise).
10. If a "Find" anchor is not found exactly once, stop and report; do not guess.

---

## Decisions (recorded here so reviewers can challenge them)

- **D-1 Storage.**
  - `dc-frames` = `{b, own}`. `b` holds only the fields of a built-in that differ from its default (`name?`, `w?`, `h?`; `null` = авто). `own` is `[{id, name, w, h}]`.
  - The active size stays in `dc-viewport` (W, existing key and format) plus new `dc-viewport-h` (H; `''` = авто). The active template is derived by size match, never stored. This keeps one source of truth, as the old code did.
- **D-2 Migration (one time).** `dc-viewport` present and `dc-viewport-h` absent:
  - W equals a built-in's width: adopt that built-in's H (stored 375 becomes Мобайл 375 × 812; 768 becomes Планшет 768 × 1024).
  - Custom W (e.g. 640): keep W, H = авто, no template is auto-created and no row is marked. "＋ Новий шаблон" is prefilled with the current size, so one click saves it.
  - The migrated pair is written back immediately, so later edits of a built-in cannot silently resize the frame on the next reload.
- **D-3 No seed template.** The prototype seeded an "iPhone 15" own template. The owner approved three built-ins only, so the seed is dropped. An unreadable `dc-frames` yields an empty store.
- **D-4 Validation.**
  - Limits: W 240–3840, H 240–4000, name ≤ 24 code points.
  - Empty W/H = авто. Out of range is clamped and a toast says so. A non-number keeps the editor open with `aria-invalid` and a visible error. The prototype silently turned "abc" into авто.
  - Empty name: error for own/new; for a built-in it means "default name".
- **D-5 Scale rule.** `scale = min(1, (stageW − 2·12) / W)`, floored to 3 decimals, only when W is set. The frame is `transform: scale(s)` with `transform-origin: 0 0`, `margin-left` centring and a negative `margin-bottom` that collapses the layout box. The iframe document keeps W CSS px (a live test asserts it). Vertical overflow is never scaled; tall frames scroll.
- **D-6 Geometry decision rule (T6 records it in the test header).**
  - Code that runs inside the iframe uses iframe CSS px, and the browser maps pointer events through the transform. Nothing to fix there (commenter pins, hover outline, compose form, inspector overlay, page-agent marks, "В Figma" capture).
  - A shell consumer that measures `#frame` or the stage and hands a length to iframe code must divide by the scale: `innerInset(px, scale)`. A shell consumer that draws over iframe content must multiply by the scale and add the frame origin. There is none today.
  - If a consumer cannot be fixed by one scalar, that case switches to horizontal scroll at 100% (`frameGeometry` returns scale 1); it is never special-cased.
- **D-7 Runway.**
  - `:root{--island-runway:calc(var(--ds-h-island,36px) + var(--ds-h-island-chips,40px) + 2*var(--ds-g-5,12px))}` = 100 px. `--ds-g-5` is the existing 12 px token. Keep the fallbacks; batch 2b delivers the island tokens.
  - It is static: the stage has `padding-bottom: var(--island-runway)` always. "Done" chips appear in the same reserved strip, nothing moves.
  - Fill mode (H = авто): frame visual height = `stage.clientHeight − 24` (label), so total content equals the stage and the scroll range is exactly the runway.
  - `scrollbar-gutter: stable` on the gated stage prevents a width/scale feedback loop when a vertical scrollbar appears or disappears.
- **D-8 Dropdown is a first-class control.**
  - It has no `view-extra` class, and the `vp` model entry has `tier: 0`, so it is never hidden or moved to "⋯" (D-12 for the model). `.view-more` renders only when something really overflows (the Flow export).
  - It renders in all three modes (the model entry exists in all of them, as today); the DOM is `.ddhost.vp-dd[data-seg="vp"][data-on=<id>]`.
- **D-9 Differences from the prototype (deliberate).**
  - No seed template (D-3).
  - Editing actions keep the menu open without a close/reopen flicker (`TPL_KEEP` set).
  - Editor fields reuse `.it-ren-in`; no new input look.
  - No empty "⋯" menu in Макет.
  - `--cv-vph` has no unset fallback (the prototype broke the preview shell); everything is gated by `body.dc-tpl`.
  - Palette has no dual path (the old `act:"vp"` entries are gone).
  - Own ids are `t<N>`, not `Date.now()`.
  - Draft values live in app state, not in the DOM.
- **D-10 Overview/Flow (item 7).**
  - One list for all modes. In `mode === 'canvas'` (Огляд and Флоу share `canvasW`) the dropdown lists `canvasTemplates(list)`: widths only, Desktop auto is 1280, rows with the same width are merged (first wins), no ✎/✕/＋, plus a note "Кожна ширина — окремий набір знімків; нову знімає автозйомка".
  - Shot keys stay `frameKey(key, w)`; `bin/shoot.mjs` is untouched (it already accepts any 240–3840 width).
  - The cost is stated in the note. Switching to a width with no shots triggers auto-shoot (`maybeAutoShoot`), unchanged.
  - A stored `dc-canvas-viewport` is accepted if it matches any template's canvas width (was: any of the 3 presets).
- **D-11 Preview shell is out of scope.** `ext-bar.js`/`ext-shell.js` keep their own `vp` segment and `--cv-vpw` handling. Because they share `styles.css`, every new rule is gated by `body.dc-tpl` (added only by `app.js`), and `tests/frames-css.test.mjs` plus `tests/live/ext-shell.test.mjs` prove the preview is unchanged.
- **D-12 Tests changed on purpose** (each in its own commit with the reason): five `legacy-golden` bar markups, palette goldens, `tests/_ds-ratchet.json`, `bar-model`/`shell-bar`/`tiers-css` unit tests about `vp` tier and `view-extra`, live `viewport`, `shell`, `shell-bar`, `bar-centre`, `shell-palette`, `overview-viewports`, `flow-mode`, `comment-goto`, `figma`.

---

## File map

| File | Action | Responsibility |
|---|---|---|
| `app/viewport.js` | modify | all pure frame-template logic (T1–T4) |
| `tests/frames-model.test.mjs` | create | unit tests of that logic |
| `tests/viewport.test.mjs` | modify | `PRESETS` now carry `h` |
| `app/styles.css` | modify | gated stage/frame/label CSS (T5); menu CSS; remove `.vpw`/`.view-extra` (T8) |
| `tests/frames-css.test.mjs` | create | CSS guards: gating, runway formula, dropdown never hidden |
| `tests/live/frame-scale.test.mjs` | create | audit of shell geometry at scale < 1 (T6) |
| `app/app.js` | modify | state, persistence, `applyViewport`, label, `tpl*` actions, editor, palette state, inset fix |
| `app/bar-model.js` | modify | `vp` entry: dropdown, `tier: 0`, `editable` |
| `app/shell-bar.js` | modify | `.vp-dd` markup, menu rows, inline editor |
| `app/shell-palette.js` | modify | one entry per template |
| `app/i18n.js` | modify | UK+EN keys |
| `tests/bar-model.test.mjs`, `tests/shell-bar.test.mjs`, `tests/tiers-css.test.mjs`, `tests/shell-palette.test.mjs` | modify | new contract |
| `tests/fixtures/legacy-golden/*` | regenerate | 5 bar html and 3 palette json goldens (own commits) |
| `tests/_ds-ratchet.json` | re-snapshot | own commit |
| `tests/live/_vp.mjs` | create | helpers `vpBtn`, `openVpMenu`, `pickTemplate`, `createTemplate`, `activeTpl` |
| `tests/live/viewport.test.mjs` | rewrite | dropdown, scale-to-fit, runway, no reload |
| `tests/live/frames-menu.test.mjs` | create | menu CRUD, limits, ⌘K, overview list, visibility at all widths |
| `tests/live/frames-polish.test.mjs` | create | geometry and focus criteria (T14) |
| other live tests | modify | `[data-act="vp"]` becomes `pickTemplate` (list in T13) |

Dependencies: T1→T2→T3→T4→T5→T6→T7→T8→T9→T10→T11→T12→T13→T14→T15. Between T8 and T9 the golden and ratchet tests are red by design; do not push between them.

---

## T1 — pure model: height, device by width, label text

**Files:** modify `app/viewport.js`, `tests/viewport.test.mjs`; create `tests/frames-model.test.mjs`.

- [ ] **Step 1: failing tests.** Create `tests/frames-model.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import { setLang } from "../app/i18n.js";
import {
  MAX_H, MIN_H, PRESETS, frameDevice, labelText, parseHeight, sizeText,
} from "../app/viewport.js";

setLang("uk");

test("вбудовані шаблони: десктоп авто×авто, планшет 768×1024, мобайл 375×812", () => {
  assert.deepEqual(PRESETS.map((p) => [p.id, p.w, p.h]),
    [["desktop", null, null], ["tablet", 768, 1024], ["mobile", 375, 812]]);
});

test("висота: межі 240–4000, затиск, порожнє, не число, хвіст px", () => {
  assert.equal(MIN_H, 240);
  assert.equal(MAX_H, 4000);
  assert.deepEqual(parseHeight("812"), { ok: true, h: 812, clamped: false });
  assert.deepEqual(parseHeight(" 812 px "), { ok: true, h: 812, clamped: false });
  assert.deepEqual(parseHeight("239"), { ok: true, h: 240, clamped: true });
  assert.deepEqual(parseHeight("4001"), { ok: true, h: 4000, clamped: true });
  assert.deepEqual(parseHeight(""), { ok: false, reason: "empty" });
  assert.deepEqual(parseHeight("висока"), { ok: false, reason: "nan" });
});

test("пристрій за шириною: ≤480 мобайл, ≤1024 планшет, інакше й авто — десктоп", () => {
  const got = [null, undefined, 240, 375, 480, 481, 768, 1024, 1025, 3840].map(frameDevice);
  assert.deepEqual(got, ["desktop", "desktop", "mobile", "mobile", "mobile", "tablet", "tablet", "tablet", "desktop", "desktop"]);
});

test("розмір текстом: авто, лише ширина (полотно)", () => {
  assert.equal(sizeText(375, 812, "авто"), "375 × 812");
  assert.equal(sizeText(null, null, "авто"), "авто × авто");
  assert.equal(sizeText(null, 600, "авто"), "авто × 600");
  assert.equal(sizeText(375, 812, "авто", true), "375");
  assert.equal(sizeText(null, null, "авто", true), "авто");
});

test("підпис кадру: «назва · W × H», відсоток лише коли менше 100", () => {
  const o = { name: "Мобайл", w: 375, h: 812, auto: "авто" };
  assert.equal(labelText(o), "Мобайл · 375 × 812");
  assert.equal(labelText({ ...o, pct: 49 }), "Мобайл · 375 × 812 · 49%");
  assert.equal(labelText({ ...o, pct: 100 }), "Мобайл · 375 × 812");
  assert.equal(labelText({ ...o, name: "" }), "375 × 812");
  assert.equal(labelText({ ...o, widthOnly: true }), "Мобайл · 375");
});
```

In `tests/viewport.test.mjs`, the existing `PRESETS.map((p) => p.w)` test stays unchanged (still `[null, 768, 375]`).

- [ ] **Step 2: run, expect FAIL** (`MAX_H` etc. are not exported).
  Run `node --test tests/frames-model.test.mjs`. Expected: failures (SyntaxError "does not provide an export named …").

- [ ] **Step 3: implement.** In `app/viewport.js`:

(a) Add `h` to the three `PRESETS` entries: `{ id: 'desktop', w: null, h: null, …}`, `{ id: 'tablet', w: 768, h: 1024, …}`, `{ id: 'mobile', w: 375, h: 812, …}`. Keep the getters and the existing 375 comment.

(b) Replace the body of `parseWidth` (keep its doc comment and the clamping comment) with a shared parser:

```js
/** Найменша й найбільша висота кадру: вужче/нижче 240 живих екранів нема, понад 4000 — не перегляд, а промах по клавіатурі. */
export const MIN_H = 240;
export const MAX_H = 4000;

/* Спільний розбір розміру: межі різні, правило одне (хвіст px, дробове округлюється, затиск замість відмови). */
function parseDim(raw, min, max) {
  if (raw === null || raw === undefined) return { ok: false, reason: 'empty' };
  const s = String(raw).trim().replace(/\s*px$/i, '').trim();
  if (!s) return { ok: false, reason: 'empty' };
  if (!NUM_RE.test(s)) return { ok: false, reason: 'nan' };
  const n = Math.round(Number(s));
  if (n < min) return { ok: true, n: min, clamped: true };
  if (n > max) return { ok: true, n: max, clamped: true };
  return { ok: true, n, clamped: false };
}

/** @returns {{ok:true,w:number,clamped:boolean}|{ok:false,reason:'empty'|'nan'}} */
export function parseWidth(raw) {
  const r = parseDim(raw, MIN_W, MAX_W);
  return r.ok ? { ok: true, w: r.n, clamped: r.clamped } : r;
}
/** @returns {{ok:true,h:number,clamped:boolean}|{ok:false,reason:'empty'|'nan'}} */
export function parseHeight(raw) {
  const r = parseDim(raw, MIN_H, MAX_H);
  return r.ok ? { ok: true, h: r.n, clamped: r.clamped } : r;
}
```

(c) Append at the end of the file:

```js
/* ── frames: розмір кадру ─────────────────────────────────────────────────── */
/** Іконка пристрою за шириною: ≤480 мобайл, ≤1024 планшет, інакше й «авто» (null) — десктоп. */
export function frameDevice(w) {
  return w === null || w === undefined ? 'desktop' : w <= 480 ? 'mobile' : w <= 1024 ? 'tablet' : 'desktop';
}

/** «W × H»; `auto` — слово для null (передає викликач: модуль не знає мови). `widthOnly` — лише ширина (полотно «Огляду»). */
export function sizeText(w, h, auto, widthOnly = false) {
  return widthOnly ? String(w ?? auto) : `${w ?? auto} × ${h ?? auto}`;
}

/** Підпис кадру й підказка кнопки: «назва · W × H» (+ « · NN%» лише коли кадр стиснуто). */
export function labelText({ name = '', w, h, auto, widthOnly = false, pct = null }) {
  const size = sizeText(w, h, auto, widthOnly);
  return `${name ? `${name} · ` : ''}${size}${pct !== null && pct < 100 ? ` · ${pct}%` : ''}`;
}
```

- [ ] **Step 4: run, expect PASS.** `node --test tests/frames-model.test.mjs tests/viewport.test.mjs`. Expected: all pass (existing `parseWidth` tests are unchanged).

- [ ] **Step 5: mutation proofs.**
  - In `frameDevice` change `<= 480` to `< 480`: test "пристрій за шириною" is red at 480.
  - In `parseDim` swap the `min`/`max` branches: "висота: межі" is red.
  - Revert both; `git diff` shows only the intended change.

- [ ] **Step 6: commit.**
  ```bash
  git add tests/frames-model.test.mjs
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(frames): модель розміру кадру — висота, пристрій за шириною, підпис «назва · W × H»" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/viewport.js tests/frames-model.test.mjs
  ```

---

## T2 — pure model: template store, validation, save/reset/delete

**Files:** modify `app/viewport.js`, `tests/frames-model.test.mjs`.

- [ ] **Step 1: failing tests.** Append to `tests/frames-model.test.mjs` (and extend the import list with the new names):

```js
import {
  NAME_MAX, NEW_ID, activeTemplateId, defaultTemplates, emptyStore, newTemplateId, parseTemplates,
  removeOwn, resetBuiltin, resolveTemplates, saveTemplate, serializeTemplates, validateDraft,
} from "../app/viewport.js";

test("порожнє, зіпсоване й чуже сховище — порожній набір (зерна нема)", () => {
  for (const raw of [null, "", "не json", "null", "[]", "42", '{"b":1,"own":"x"}']) {
    assert.deepEqual(parseTemplates(raw), emptyStore(), String(raw));
  }
});

test("розбір відкидає непридатне: чужі id, межі, порожня назва, дублі, відсутні w/h", () => {
  const raw = JSON.stringify({
    b: { tablet: { w: 800, bogus: 1 }, foo: { w: 400 }, mobile: { w: 99999, name: "" } },
    own: [
      { id: "t1", name: "Вузький", w: 320, h: null },
      { id: "t1", name: "Дубль", w: 500, h: 500 },
      { id: "tablet", name: "Чужий id", w: 500, h: 500 },
      { id: "t2", name: "", w: 500, h: 500 },
      { id: "t3", name: "Без h", w: 500 },
      { id: "t4", name: "Завеликий", w: 5000, h: null },
      { id: "t5", name: "x".repeat(25), w: 500, h: 500 },
    ],
  });
  assert.deepEqual(parseTemplates(raw), {
    b: { tablet: { w: 800 } },
    own: [{ id: "t1", name: "Вузький", w: 320, h: null }],
  });
});

test("збереження: круг без втрат, у `b` лише відмінне від типового", () => {
  const store = { b: { tablet: { name: "iPad", w: 820 } }, own: [{ id: "t1", name: "Мій", w: 640, h: null }] };
  assert.equal(serializeTemplates(store), '{"b":{"tablet":{"name":"iPad","w":820}},"own":[{"id":"t1","name":"Мій","w":640,"h":null}]}');
  assert.deepEqual(parseTemplates(serializeTemplates(store)), store);
  // значення, що збігаються з типовими, у файл не потрапляють
  const noise = { b: { tablet: { name: "Планшет", w: 768, h: 1024 } }, own: [] };
  assert.equal(serializeTemplates(noise), '{"b":{},"own":[]}');
});

test("повний перелік: вбудовані з правками, потім власні; edited — відмінність від типового", () => {
  const list = resolveTemplates({ b: { tablet: { name: "iPad", w: 820 } }, own: [{ id: "t1", name: "Мій", w: 640, h: null }] });
  assert.deepEqual(list.map((f) => [f.id, f.name, f.w, f.h, f.builtin, f.edited]), [
    ["desktop", "Десктоп", null, null, true, false],
    ["tablet", "iPad", 820, 1024, true, true],
    ["mobile", "Мобайл", 375, 812, true, false],
    ["t1", "Мій", 640, null, false, false],
  ]);
  assert.deepEqual(defaultTemplates().map((f) => f.id), ["desktop", "tablet", "mobile"]);
});

test("активний шаблон — перший зі збігом розміру; власний двійник вбудованого його не краде", () => {
  const list = resolveTemplates({ b: {}, own: [{ id: "t1", name: "Двійник", w: 768, h: 1024 }] });
  assert.equal(activeTemplateId(list, 768, 1024), "tablet");
  assert.equal(activeTemplateId(list, 768, null), null);
  assert.equal(activeTemplateId(list, null, null), "desktop");
});

test("перевірка чернетки: межі, затиск, порожнє = авто, не число = помилка поля", () => {
  const ok = validateDraft({ name: "  Планшет Pro ", w: "820", h: "1180" });
  assert.deepEqual(ok, { ok: true, value: { name: "Планшет Pro", w: 820, h: 1180 }, clamped: false });
  assert.deepEqual(validateDraft({ name: "A", w: "", h: "  " }).value, { name: "A", w: null, h: null });
  const c = validateDraft({ name: "A", w: "10", h: "9999" });
  assert.deepEqual([c.value.w, c.value.h, c.clamped], [240, 4000, true]);
  assert.deepEqual(validateDraft({ name: "A", w: "abc", h: "100" }), { ok: false, errors: { w: "nan" } });
  assert.deepEqual(validateDraft({ name: "A", w: 375, h: 812 }).value, { name: "A", w: 375, h: 812 }, "числа з префілу теж проходять");
});

test("назва: порожня — помилка для власного, для вбудованого — «типова»; до 24 символів", () => {
  assert.deepEqual(validateDraft({ name: " ", w: "", h: "" }), { ok: false, errors: { name: "empty" } });
  assert.equal(validateDraft({ name: "", w: "", h: "" }, { builtin: true }).ok, true);
  assert.equal(NAME_MAX, 24);
  assert.equal(validateDraft({ name: "a".repeat(24), w: "", h: "" }).ok, true);
  assert.deepEqual(validateDraft({ name: "a".repeat(25), w: "", h: "" }), { ok: false, errors: { name: "long" } });
  assert.equal(validateDraft({ name: "😀".repeat(24), w: "", h: "" }).ok, true, "межа — у символах, не в UTF-16");
});

test("збереження шаблону: новий, вбудований (лише відмінне), власний; вхід не мутує", () => {
  const e = emptyStore();
  const a = saveTemplate(e, NEW_ID, { name: "Мій", w: 640, h: null });
  assert.equal(a.id, "t1");
  assert.deepEqual(a.store.own, [{ id: "t1", name: "Мій", w: 640, h: null }]);
  assert.deepEqual(e, emptyStore());
  const b = saveTemplate(a.store, "tablet", { name: "Планшет", w: 800, h: 1024 });
  assert.deepEqual(b.store.b, { tablet: { w: 800 } }, "назва й висота збігаються з типовими — не зберігаємо");
  const c = saveTemplate(b.store, "tablet", { name: "Планшет", w: 768, h: 1024 });
  assert.deepEqual(c.store.b, {}, "повернув типове — запис зник");
  const d = saveTemplate(c.store, "tablet", { name: "iPad", w: 768, h: 1024 });
  assert.deepEqual(d.store.b, { tablet: { name: "iPad" } });
  assert.deepEqual(saveTemplate(d.store, "tablet", { name: "", w: 768, h: 1024 }).store.b, {}, "порожня назва вбудованого = типова");
  const f = saveTemplate(a.store, "t1", { name: "Новий", w: 700, h: 900 });
  assert.deepEqual(f.store.own, [{ id: "t1", name: "Новий", w: 700, h: 900 }]);
  assert.equal(saveTemplate(a.store, "нема", { name: "x", w: 1, h: 1 }).id, null);
});

test("скинути вбудований, видалити власний, нові id не повторюють наявні", () => {
  const s = { b: { tablet: { w: 800 }, mobile: { name: "M" } }, own: [{ id: "t1", name: "a", w: null, h: null }, { id: "t5", name: "b", w: null, h: null }, { id: "custom", name: "c", w: null, h: null }] };
  assert.deepEqual(resetBuiltin(s, "tablet").b, { mobile: { name: "M" } });
  assert.deepEqual(removeOwn(s, "t1").own.map((f) => f.id), ["t5", "custom"]);
  assert.equal(newTemplateId(s), "t6");
  assert.equal(newTemplateId(emptyStore()), "t1");
});
```

- [ ] **Step 2: run, expect FAIL** (missing exports). `node --test tests/frames-model.test.mjs`.

- [ ] **Step 3: implement.** Append to `app/viewport.js`:

```js
/* ── frames: шаблони розміру (вбудовані, що редагуються, + власні) ─────────────
   Сховище `{b:{id:{name?,w?,h?}}, own:[{id,name,w,h}]}`. У `b` лише ВІДМІННЕ від типового (ключ є = перекрито),
   `null` — «авто». Усі операції чисті й повертають НОВИЙ стан: DOM-шар лише кладе його у змінну й сховище. */
export const NAME_MAX = 24;
export const NEW_ID = 'new';
export const FRAMES_KEY = 'dc-frames';
export const VP_W_KEY = 'dc-viewport';
export const VP_H_KEY = 'dc-viewport-h';

const BUILTIN_IDS = PRESETS.map((p) => p.id);
const cleanName = (s) => (typeof s === 'string' ? s.trim() : '');
const nameOk = (s) => { const n = cleanName(s); return n.length > 0 && [...n].length <= NAME_MAX; };
const dimOk = (v, min, max) => v === null || (Number.isInteger(v) && v >= min && v <= max);

export const emptyStore = () => ({ b: {}, own: [] });

/** Сховище з рядка. Усе незрозуміле — порожній набір: інструмент не падає через рядок, який хтось правив руками. */
export function parseTemplates(raw) {
  const store = emptyStore();
  let a;
  try { a = JSON.parse(raw); } catch (e) { return store; }
  if (!a || typeof a !== 'object' || Array.isArray(a)) return store;
  if (a.b && typeof a.b === 'object' && !Array.isArray(a.b)) {
    for (const id of BUILTIN_IDS) {
      const o = a.b[id];
      if (!o || typeof o !== 'object') continue;
      const e = {};
      if (nameOk(o.name)) e.name = cleanName(o.name);
      if ('w' in o && dimOk(o.w, MIN_W, MAX_W)) e.w = o.w;
      if ('h' in o && dimOk(o.h, MIN_H, MAX_H)) e.h = o.h;
      if (Object.keys(e).length) store.b[id] = e;
    }
  }
  if (Array.isArray(a.own)) {
    const seen = new Set(BUILTIN_IDS);
    for (const f of a.own) {
      if (!f || typeof f.id !== 'string' || !f.id || seen.has(f.id)) continue;
      if (!nameOk(f.name) || !dimOk(f.w, MIN_W, MAX_W) || !dimOk(f.h, MIN_H, MAX_H)) continue;
      seen.add(f.id);
      store.own.push({ id: f.id, name: cleanName(f.name), w: f.w, h: f.h });
    }
  }
  return store;
}

/** Що покласти в сховище: лише відмінне від типового. */
export function serializeTemplates(store) {
  const b = {};
  for (const p of PRESETS) {
    const o = store.b[p.id];
    if (!o) continue;
    const e = {};
    if (o.name !== undefined && o.name !== p.label) e.name = o.name;
    if ('w' in o && o.w !== p.w) e.w = o.w;
    if ('h' in o && o.h !== p.h) e.h = o.h;
    if (Object.keys(e).length) b[p.id] = e;
  }
  return JSON.stringify({ b, own: store.own.map(({ id, name, w, h }) => ({ id, name, w, h })) });
}

/** Повний перелік: вбудовані (з правками) + власні. `edited` — вбудований відрізняється від типового. */
export function resolveTemplates(store) {
  const built = PRESETS.map((p) => {
    const o = store.b[p.id] || {};
    const name = o.name ?? p.label;
    const w = 'w' in o ? o.w : p.w;
    const h = 'h' in o ? o.h : p.h;
    return { id: p.id, builtin: true, name, w, h, edited: name !== p.label || w !== p.w || h !== p.h };
  });
  return [...built, ...store.own.map((f) => ({ ...f, builtin: false, edited: false }))];
}
export const defaultTemplates = () => resolveTemplates(emptyStore());

/** Шаблон, чий розмір збігається з поточним; перший зі збігом (вбудовані йдуть першими). */
export const activeTemplateId = (list, w, h) => list.find((f) => f.w === w && f.h === h)?.id ?? null;

/**
 * Перевірка чернетки редактора `{name, w, h}` (w/h — сирі рядки або числа).
 * Порожнє w/h = «авто»; число поза межами затискається (`clamped`); нечисло — помилка ПОЛЯ (редактор лишається відкритим).
 * Назва: порожня — помилка для власного, для вбудованого це «типова назва».
 */
export function validateDraft(draft, { builtin = false } = {}) {
  const errors = {};
  const name = cleanName(draft.name);
  if (!name) { if (!builtin) errors.name = 'empty'; } else if ([...name].length > NAME_MAX) errors.name = 'long';
  let clamped = false;
  const dim = (key, raw, parse) => {
    if (raw === null || raw === undefined || String(raw).trim() === '') return null;
    const r = parse(raw);
    if (!r.ok) { errors[key] = r.reason; return null; }
    if (r.clamped) clamped = true;
    return key === 'w' ? r.w : r.h;
  };
  const w = dim('w', draft.w, parseWidth);
  const h = dim('h', draft.h, parseHeight);
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { name, w, h }, clamped };
}

/** Наступний вільний `t<N>` (максимум + 1: id видаленого не повторюється, поки живі старші). */
export function newTemplateId(store) {
  const nums = store.own.map((f) => /^t(\d+)$/.exec(f.id)).filter(Boolean).map((m) => Number(m[1]));
  return `t${Math.max(0, ...nums) + 1}`;
}

/** Зберегти шаблон `id` (`NEW_ID` — створити). → `{store, id}`; невідомий id → `{store, id:null}`. */
export function saveTemplate(store, id, { name, w, h }) {
  const next = { b: { ...store.b }, own: store.own.map((f) => ({ ...f })) };
  if (id === NEW_ID) {
    const nid = newTemplateId(store);
    next.own.push({ id: nid, name, w, h });
    return { store: next, id: nid };
  }
  const p = PRESETS.find((x) => x.id === id);
  if (p) {
    const e = {};
    if (name && name !== p.label) e.name = name;
    if (w !== p.w) e.w = w;
    if (h !== p.h) e.h = h;
    if (Object.keys(e).length) next.b[id] = e; else delete next.b[id];
    return { store: next, id };
  }
  const o = next.own.find((f) => f.id === id);
  if (!o) return { store, id: null };
  o.name = name; o.w = w; o.h = h;
  return { store: next, id };
}

/** «Скинути» вбудований до типового. */
export function resetBuiltin(store, id) {
  const b = { ...store.b };
  delete b[id];
  return { b, own: store.own };
}
/** ✕ власний. */
export const removeOwn = (store, id) => ({ b: store.b, own: store.own.filter((f) => f.id !== id) });
```

- [ ] **Step 4: run, expect PASS.** `node --test tests/frames-model.test.mjs`.

- [ ] **Step 5: mutation proofs.**
  - In `saveTemplate` drop the `if (name && name !== p.label)` condition (always store name): "збереження шаблону" is red.
  - In `parseTemplates` drop `seen.has(f.id)` for own ids: "розбір відкидає непридатне" is red.
  - In `validateDraft` use `.length` instead of `[...name].length`: "назва … до 24 символів" is red on the emoji case.
  - Revert all.

- [ ] **Step 6: commit.** `feat(frames): шаблони розміру — сховище dc-frames, перевірка чернетки, збереження, скидання, видалення` (paths: `app/viewport.js tests/frames-model.test.mjs`).

---

## T3 — pure model: migration of `dc-viewport`, canvas (Огляд/Флоу) templates

**Files:** modify `app/viewport.js`, `tests/frames-model.test.mjs`.

- [ ] **Step 1: failing tests.** Append (extend imports with `CANVAS_W, activeCanvasId, canvasTemplates, readActiveSize, storeHeight`):

```js
const L0 = resolveTemplates(emptyStore());

test("міграція dc-viewport: ширина вбудованого бере його висоту, своя ширина лишає авто, ‘desktop’ — авто×авто", () => {
  assert.deepEqual(readActiveSize("375", null, L0), { w: 375, h: 812 });
  assert.deepEqual(readActiveSize("768", null, L0), { w: 768, h: 1024 });
  assert.deepEqual(readActiveSize("desktop", null, L0), { w: null, h: null });
  assert.deepEqual(readActiveSize(null, null, L0), { w: null, h: null });
  assert.deepEqual(readActiveSize("640", null, L0), { w: 640, h: null });
  assert.deepEqual(readActiveSize("сміття", null, L0), { w: null, h: null });
});

test("міграція бачить ВІДРЕДАГОВАНИЙ вбудований, а наявна висота (навіть порожня) мігрувати не дає", () => {
  const edited = resolveTemplates({ b: { mobile: { w: 390, h: 844 } }, own: [] });
  assert.deepEqual(readActiveSize("390", null, edited), { w: 390, h: 844 });
  assert.deepEqual(readActiveSize("375", "", L0), { w: 375, h: null }, "порожній рядок — явне «авто»");
  assert.deepEqual(readActiveSize("375", "900", L0), { w: 375, h: 900 });
  assert.deepEqual(readActiveSize("375", "50", L0), { w: 375, h: 240 }, "висота проходить той самий затиск");
  assert.deepEqual(readActiveSize("375", "x", L0), { w: 375, h: null });
  assert.equal(storeHeight(null), "");
  assert.equal(storeHeight(812), "812");
});

test("шаблони полотна: ширини, десктоп = 1280, дублі ширин зливаються (перший виграє), висоти нема", () => {
  const list = resolveTemplates({ b: {}, own: [
    { id: "t1", name: "Двійник мобайла", w: 375, h: 700 },
    { id: "t2", name: "iPhone", w: 390, h: 844 },
    { id: "t3", name: "Ширший за десктоп", w: 1280, h: null },
  ] });
  const c = canvasTemplates(list);
  assert.deepEqual(c.map((f) => [f.id, f.w, f.h]), [["desktop", CANVAS_W, null], ["tablet", 768, null], ["mobile", 375, null], ["t2", 390, null]]);
  assert.equal(canvasTemplates(resolveTemplates({ b: { desktop: { w: 1440 } }, own: [] }))[0].w, 1440);
  assert.equal(activeCanvasId(c, 1280), "desktop");
  assert.equal(activeCanvasId(c, 390), "t2");
  assert.equal(activeCanvasId(c, 999), null);
});
```

- [ ] **Step 2: run, expect FAIL.**

- [ ] **Step 3: implement.** Append to `app/viewport.js`:

```js
/** Висота в сховище: «авто» — порожній рядок (явне значення, на відміну від відсутнього ключа). */
export const storeHeight = (h) => (h === null ? '' : String(h));

/**
 * Активний розмір зі сховища. `rawH === null` — міграція зі старого формату (був лише `dc-viewport`): ширина вбудованого
 * шаблону бере його висоту, своя ширина лишає «авто». Вже записана висота (навіть порожня) мігрувати не дає.
 * @returns {{w:number|null,h:number|null}}
 */
export function readActiveSize(rawW, rawH, list) {
  const w = readStored(rawW);
  if (rawH === null || rawH === undefined) {
    const hit = list.find((f) => f.builtin && f.w === w);
    return { w, h: hit ? hit.h : null };
  }
  const r = parseHeight(rawH);
  return { w, h: r.ok ? r.h : null };
}

/** Ширина шаблону на полотні: «авто» — типова ширина зʼємки. */
export const canvasWidthOf = (f) => f.w ?? CANVAS_W;

/**
 * Той самий перелік для «Огляду» й «Флоу»: лише ширини (кадр знімається у фіксованій ширині, висоти нема), «авто» = `CANVAS_W`,
 * однакові ширини зливаються — перший виграє (вбудовані ідуть першими). Кожна нова ширина — окремий набір знімків.
 */
export function canvasTemplates(list) {
  const seen = new Set();
  const out = [];
  for (const f of list) {
    const w = canvasWidthOf(f);
    if (seen.has(w)) continue;
    seen.add(w);
    out.push({ id: f.id, name: f.name, builtin: f.builtin, edited: f.edited, w, h: null });
  }
  return out;
}
export const activeCanvasId = (list, w) => list.find((f) => f.w === w)?.id ?? null;

/** Другий рядок пункту меню: «W × H» у «Макеті», лише ширина на полотні. */
export const rowSize = (f, canvas, auto) => sizeText(f.w, f.h, auto, canvas);
```

(`CANVAS_W` is declared earlier in the file; function declarations are called later, so order is fine.)

- [ ] **Step 4: PASS.** `node --test tests/frames-model.test.mjs`.

- [ ] **Step 5: mutation proofs.** In `readActiveSize` remove the `rawH === null` migration branch: "міграція dc-viewport" is red. In `canvasTemplates` remove the `seen` check: "шаблони полотна" is red. Revert.

- [ ] **Step 6: commit.** `feat(frames): міграція dc-viewport, шаблони «Огляду» й «Флоу» за шириною`.

---

## T4 — pure model: frame geometry, scale, inner inset

**Files:** modify `app/viewport.js`, `tests/frames-model.test.mjs`.

- [ ] **Step 1: failing tests.** Append (imports `FRAME_GUTTER, LABEL_H, frameGeometry, innerInset`):

```js
test("геометрія: десктоп авто×авто не «зафіксований»", () => {
  assert.deepEqual(frameGeometry({ w: null, h: null, stageW: 1000, stageH: 800 }), { fixed: false });
});

test("геометрія: точний W×H, що влазить, — без масштабу й без зсуву (центрує CSS)", () => {
  assert.deepEqual(frameGeometry({ w: 375, h: 812, stageW: 1000, stageH: 800 }),
    { fixed: true, width: 375, height: 812, scale: 1, left: null, marginBottom: 0, pct: null });
});

test("геометрія: H = авто — вся висота сцени мінус підпис; W = авто — вся ширина", () => {
  assert.equal(frameGeometry({ w: 375, h: null, stageW: 1000, stageH: 800 }).height, 800 - LABEL_H);
  const full = frameGeometry({ w: null, h: 600, stageW: 1000, stageH: 800 });
  assert.deepEqual([full.width, full.scale, full.left], [null, 1, null]);
});

test("геометрія: ширший за сцену — масштаб «вписати» з відступом по краях, розкладка стискається", () => {
  const g = frameGeometry({ w: 2000, h: null, stageW: 1000, stageH: 800 });
  assert.equal(g.scale, 0.488);                                   // (1000 − 2·12) / 2000
  assert.ok(2000 * g.scale <= 1000 - 2 * FRAME_GUTTER, "візуальна ширина не виходить за відступи");
  assert.equal(g.left, 12);
  assert.equal(g.pct, 49);
  assert.equal(g.height, Math.round((800 - LABEL_H) / 0.488), "авто-висота ділиться на масштаб, щоб заповнити сцену візуально");
  assert.equal(g.marginBottom, Math.round(g.height * g.scale) - g.height, "негативне нижнє поле збирає розкладку");
  assert.ok(Math.abs(g.height * g.scale - (800 - LABEL_H)) < 1);
});

test("геометрія: фіксована висота при масштабі; масштаб округлюється ВНИЗ (не вилазить за відступи); сцена прихована — масштабу нема", () => {
  const g = frameGeometry({ w: 1500, h: 900, stageW: 1000, stageH: 700 });
  assert.equal(g.height, 900);
  assert.equal(g.scale, 0.650);
  assert.ok(1500 * g.scale <= 976);
  const hidden = frameGeometry({ w: 2000, h: 900, stageW: 0, stageH: 0 });
  assert.deepEqual([hidden.scale, hidden.left, hidden.marginBottom, hidden.pct], [1, null, 0, null]);
});

test("відступ під острівець для коду всередині рамки ділиться на масштаб", () => {
  assert.equal(innerInset(58, 1), 58);
  assert.equal(innerInset(58, 0.5), 116);
  assert.equal(innerInset(0, 0.5), 0);
  assert.equal(innerInset(58, 0), 58, "нульовий/зламаний масштаб не ділить");
  assert.equal(innerInset(58, 1.5), 58);
});
```

- [ ] **Step 2: FAIL.**

- [ ] **Step 3: implement.** Append to `app/viewport.js`:

```js
/* ── frames: геометрія кадру в сцені ─────────────────────────────────────────
   Правило масштабу (рішення D-6): рамка ширша за сцену НЕ дає горизонтальної прокрутки, а стискається `transform: scale`.
   Документ усередині iframe лишається у W CSS px — масштабується лише його образ. Той, хто міряє `#frame` ззовні і несе число
   ВСЕРЕДИНУ iframe, мусить поділити на масштаб (`innerInset`). Код усередині iframe нічого не ділить: браузер сам переводить
   вказівник крізь transform. */
/** Відступ від краю сцени до кадру, px з кожного боку (так лягає масштаб «вписати»). */
export const FRAME_GUTTER = 12;
/** Висота підпису над кадром, px. Мусить дорівнювати `--ds-h-1` (`.cv-flabel` у styles.css; живий тест звіряє). */
export const LABEL_H = 24;
const MIN_SCALE = 0.1;

/**
 * Розкладка кадру `w × h` (null = «авто») у сцені `stageW × stageH` (clientWidth/Height).
 * `height` — висота розкладки (до масштабу): для «авто» це висота, що ВІЗУАЛЬНО заповнює сцену під підписом.
 * `left` — зсув зліва в px, коли кадр стиснуто (інакше `null`: центрує `margin:auto`); `marginBottom` ≤ 0 збирає розкладку.
 */
export function frameGeometry({ w, h, stageW, stageH }) {
  if (w === null && h === null) return { fixed: false };
  const sw = stageW > 0 ? stageW : 0;
  let scale = 1;
  if (w !== null && sw > 0) {
    const s = (sw - 2 * FRAME_GUTTER) / w;
    if (s < 1) scale = Math.max(MIN_SCALE, Math.floor(s * 1000) / 1000);
  }
  const fill = Math.max(0, (stageH > 0 ? stageH : 0) - LABEL_H);
  const height = h === null ? Math.round(fill / scale) : h;
  const shrunk = scale < 1;
  return {
    fixed: true,
    width: w,
    height,
    scale,
    left: shrunk ? Math.max(0, Math.round((sw - w * scale) / 2)) : null,
    marginBottom: shrunk ? Math.round(height * scale) - height : 0,
    pct: shrunk ? Math.round(scale * 100) : null,
  };
}

/** Довжину, виміряну в px ОБОЛОНКИ, — у px документа рамки (там `window.innerHeight` рахується в CSS px без масштабу). */
export function innerInset(px, scale) {
  return scale > 0 && scale < 1 ? Math.round(px / scale) : px;
}
```

- [ ] **Step 4: PASS.** `node --test tests/frames-model.test.mjs`.

- [ ] **Step 5: mutation proofs.** Change `Math.floor(s * 1000)` to `Math.ceil`: "ширший за сцену" and "масштаб округлюється ВНИЗ" go red. Change `marginBottom` to `0`: "ширший за сцену" red. Remove the `/ scale` in `height` for `h === null`: red. Revert.

- [ ] **Step 6: commit.** `feat(frames): геометрія кадру — масштаб «вписати», зазор, підпис із відсотком, переклад відступу в px рамки`.

---

## T5 — CSS contract: runway, frame, label (gated by `body.dc-tpl`) and CSS guards

**Files:** modify `app/styles.css`; create `tests/frames-css.test.mjs`.

- [ ] **Step 1: failing guard test.** Create `tests/frames-css.test.mjs`:

```js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/* Публічне превʼю (`ext-shell.js`) вантажить той самий styles.css, але шаблонів кадру не знає: кожне нове правило сцени/кадру
   мусить жити під `body.dc-tpl` (клас ставить лише app.js), інакше превʼю тихо зміниться (D-11). */
const css = readFileSync(new URL("../app/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const norm = (s) => s.replace(/\s+/g, " ").trim();

test("правила з --cv-vph/--cv-vps/--cv-vpl/--cv-vpmb і --island-runway — лише під body.dc-tpl (крім :root)", () => {
  const bad = rules.filter((r) => /--cv-vp(h|s|l|mb)|--island-runway/.test(r.body) && r.sel !== ":root" && !r.sel.startsWith("body.dc-tpl"));
  assert.deepEqual(bad.map((r) => r.sel), []);
});

test("базове .cv-stage без злітної смуги: превʼю лишилось як було", () => {
  const stage = rules.find((r) => r.sel === ".cv-stage");
  assert.ok(stage, ".cv-stage не знайдено");
  assert.doesNotMatch(stage.body, /padding-bottom|overflow-y:\s*auto/);
});

test("злітна смуга — рівно формула власника: острівець + чипи + 2 проміжки, із запасними значеннями токенів", () => {
  const root = rules.find((r) => r.sel === ":root" && r.body.includes("--island-runway"));
  assert.ok(root, "--island-runway не оголошено на :root");
  assert.equal(norm(root.body), "--island-runway:calc(var(--ds-h-island,36px) + var(--ds-h-island-chips,40px) + 2*var(--ds-g-5,12px))");
  assert.equal(css.match(/--island-runway\s*:/g).length, 1, "смуга статична: одне оголошення, жодних станових перевизначень");
});

test("сцена під body.dc-tpl: статична смуга, прокрутка по вертикалі, стабільний жолоб", () => {
  const st = rules.find((r) => r.sel === "body.dc-tpl .cv-stage");
  assert.ok(st);
  assert.match(st.body, /padding-bottom:\s*var\(--island-runway\)/);
  assert.match(st.body, /overflow-y:\s*auto/);
  assert.match(st.body, /scrollbar-gutter:\s*stable/);
  assert.ok(rules.some((r) => r.sel === "body.dc-tpl .cv-frame" && /height:\s*calc\(100% \+ var\(--island-runway\)\)/.test(r.body)), "заповнення теж має смугу");
});

test("кадр під масштабом: transform scale з початком у лівому верхньому куті", () => {
  const fr = rules.find((r) => r.sel === "body.dc-tpl.vp-fixed .cv-frame");
  assert.ok(fr);
  assert.match(fr.body, /transform:\s*scale\(var\(--cv-vps,1\)\)/);
  assert.match(fr.body, /transform-origin:\s*0 0/);
  assert.match(fr.body, /margin-bottom:\s*var\(--cv-vpmb/);
});

test("дропдаун шаблонів ніколи не ховається контейнерним запитом", () => {
  assert.deepEqual(rules.filter((r) => /\.vp-dd/.test(r.sel) && /display:\s*none/.test(r.body)).map((r) => r.sel), []);
});
```

- [ ] **Step 2: FAIL** (`node --test tests/frames-css.test.mjs`: the rules are absent).

- [ ] **Step 3: implement.** In `app/styles.css`, right after the existing `body.vp-fixed .cv-frame{…}` rule (leave that rule byte-for-byte, so the ratchet's shadow literal count is unchanged), insert:

```css
/* ── frames: злітна смуга й шаблони кадру. УСЕ під `body.dc-tpl` (клас ставить app.js): превʼю (`ext-shell.js`) цього шару не має. ── */
/* Смуга під острівцем: рядок острівця + рядок чипів «готово» + 2 проміжки. СТАТИЧНА: чипи зʼявляються в уже зарезервованому місці,
   нічого не стрибає. Токени висот прийдуть із партії 2b — запасні значення лишаємо. */
:root{--island-runway:calc(var(--ds-h-island,36px) + var(--ds-h-island-chips,40px) + 2*var(--ds-g-5,12px))}
body.dc-tpl .cv-stage{box-sizing:border-box;padding-bottom:var(--island-runway);overflow-y:auto;scrollbar-gutter:stable}
body.dc-tpl .cv-frame{height:calc(100% + var(--island-runway))}
/* Кадр заданого розміру: ширина/висота/масштаб/зсув приходять змінними з `applyViewport`. Масштаб не міняє розкладку, тож лівий зсув
   і від'ємне нижнє поле компенсують його (формули — `frameGeometry`, app/viewport.js). */
body.dc-tpl.vp-fixed .cv-frame{width:var(--cv-vpw);height:var(--cv-vph);margin:0 auto 0 var(--cv-vpl,auto);margin-bottom:var(--cv-vpmb,0px);
  transform:scale(var(--cv-vps,1));transform-origin:0 0}
/* Тихий підпис над кадром: висота = LABEL_H (24 = --ds-h-1), не перехоплює вказівник, не вилазить за сцену. */
.cv-flabel{display:none;box-sizing:border-box;height:var(--ds-h-1);padding:0 var(--ds-g-5);line-height:var(--ds-h-1);text-align:center;
  font-size:var(--ds-fs-2);font-variant-numeric:tabular-nums;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  pointer-events:none;user-select:none}
body.dc-tpl.vp-fixed .cv-flabel{display:block}
```

- [ ] **Step 4: PASS.** `node --test tests/frames-css.test.mjs tests/ds-ratchet.test.mjs tests/css-guards.test.mjs`. Expected: all pass; the ratchet is unchanged because only tokens are used for the counted classes.

- [ ] **Step 5: mutation proofs.**
  - Remove `body.dc-tpl ` from the `.cv-stage` rule: tests 1 and 4 go red.
  - Put `padding-bottom:var(--island-runway)` into the plain `.cv-stage` rule: test 2 is red.
  - Change `2*var(--ds-g-5,12px)` to `24px`: test 3 is red.
  - Revert.

- [ ] **Step 6: commit.** `feat(frames): CSS кадру — статична злітна смуга, масштаб кадру, підпис; усе під body.dc-tpl (превʼю не чіпаємо)`.

---

## T6 — Audit of shell geometry at scale < 1, live tests, fix

This is the "audit first" task. It needs only the CSS contract (T5) and `frameGeometry` (T4): the test drives the same CSS variables the app will set, so it does not depend on the later wiring. The audit result is recorded as the test file header.

**Files:** create `tests/live/frame-scale.test.mjs`; modify `app/app.js` (one line).

- [ ] **Step 1: the audit (read-only).** Run:
  ```bash
  grep -n "getBoundingClientRect" app/app.js | grep -n "frame"
  grep -n "frame\.\(contentWindow\|contentDocument\|getBoundingClientRect\)" app/app.js
  grep -n "frameElement\|window.parent" app/serve.py commenter/src/comment-layer.js app/vendor/inspector.js
  ```
  Expected findings. Record them in the file header (Step 2):

  | Consumer | Where the geometry lives | Verdict at scale < 1 |
  |---|---|---|
  | Commenter: hover outline (`.cl-hl` on the element), pin, compose form | inside the iframe (inner CSS px); pointer events are mapped through the transform by the browser | unaffected; asserted (tests A, B) |
  | Inspector overlay (`.o-hov`, selection, rulers in `app/vendor/inspector.js`) | inside the iframe | unaffected; asserted (test C) |
  | Agent pin G (commenter armed by `g`), page-agent marks (`app/page-agent.js`, `win`/`doc` of the iframe) | inside the iframe | unaffected; G outline asserted in test A |
  | "В Figma" capture (`app/figma-capture.js`) | runs in the iframe window; the document keeps W CSS px | unaffected; the document width is asserted in test D |
  | `/api/shoot`, `/api/shots` | server-side headless browser with its own `--vp` | unaffected |
  | Flow badges, Overview pins, flow view | canvas modes; `#stage` is hidden | unaffected |
  | `window.__dcIslandInset` (`app/app.js`, about line 1262) → commenter `bottomInset` | shell px (`frame.getBoundingClientRect()` and the island) handed to iframe code that treats it as iframe px | DEFECT: must be divided by the scale (rule D-6) |

- [ ] **Step 2: write the live test (it must fail on the defect).** Create `tests/live/frame-scale.test.mjs`. The first comment block is the audit table above plus the rule D-6 text.

```js
/**
 * Геометрія оболонки при масштабі кадру < 1 (frame templates, T6). Аудит і правило — див. план
 * `docs/superpowers/plans/2026-12-01-frame-templates.md`, розділ T6. Коротко:
 *   · код УСЕРЕДИНІ iframe (коментатор, інспектор, page-agent, «В Figma») міряє внутрішні CSS px, браузер сам
 *     переводить вказівник крізь transform — тут лише доводимо це живцем;
 *   · оболонка, що міряє `#frame` і несе довжину ВСЕРЕДИНУ (`__dcIslandInset`), мусить ділити на масштаб.
 * Стан масштабу задаємо тими самими CSS-змінними, що ставить `applyViewport` (через `frameGeometry`), тож тест не залежить
 * від проводки й лишається чинним після неї.
 *
 * Мапа «перевірка → запобіжник» (мутація — прибери охорону, подивись, чи червоніє):
 *   A (пін і підсвітка G)   — відображення вказівника крізь transform. Мутація: у gated-правилі `.cv-frame` прибрати `transform`
 *                             → масштаб у змінній є, а образ не стиснуто: клік по обчисленій точці влучає повз `#target`, червоно.
 *   B (форма над острівцем) — `__dcIslandInset`: `innerInset(...)`. Мутація: повернути `islandInsetOver(...)` без ділення → форма
 *                             заходить під острівець, червоно.
 *   C (підсвітка інспектора) — те саме відображення для оверлея інспектора.
 *   D (документ у W px)     — iframe не перераховує розкладку під масштаб (`contentWindow.innerWidth === W`).
 *   E (злітна смуга)        — padding-bottom сцени й діапазон прокрутки в режимі заповнення; низ кадру над острівцем.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { chromium } from "playwright";

import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 64500;
const VIEW = { width: 1400, height: 900 };

const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;font:16px system-ui}
#target{position:absolute;left:300px;top:120px;width:260px;height:90px;background:#cde}
#low{position:fixed;left:20%;bottom:20px;width:160px;height:40px;background:#fdd}
</style></head><body><h1>${id}</h1><div id="target">target</div><div id="low">low</div></body></html>`;

async function open(browser, url) {
  const page = await browser.newPage({ viewport: VIEW });
  await page.goto(`${url}/app/`);
  await page.waitForFunction(() => {
    const f = document.getElementById("frame");
    return f && f.contentDocument && f.contentDocument.getElementById("target") && f.contentWindow.CommentLayer?._inited;
  }, null, { timeout: 20000 });
  return page;
}

/** Ставить ті самі змінні, що `applyViewport`: геометрію дає справжній `frameGeometry`. */
async function emulate(page, w, h) {
  return page.evaluate(async ({ w, h }) => {
    const { frameGeometry } = await import("/app/viewport.js");
    const st = document.getElementById("stage");
    const g = frameGeometry({ w, h, stageW: st.clientWidth, stageH: st.clientHeight });
    const b = document.body;
    b.classList.add("dc-tpl");
    b.classList.toggle("vp-fixed", g.fixed);
    b.style.setProperty("--cv-vpw", g.width === null ? "100%" : `${g.width}px`);
    b.style.setProperty("--cv-vph", `${g.height}px`);
    b.style.setProperty("--cv-vps", String(g.scale));
    b.style.setProperty("--cv-vpl", g.left === null ? "auto" : `${g.left}px`);
    b.style.setProperty("--cv-vpmb", `${g.marginBottom}px`);
    return g;
  }, { w, h });
}

/** Внутрішній прямокутник елемента рамки → екранні координати оболонки (масштаб і початок кадру). */
const screenRect = (page, sel) => page.evaluate((s) => {
  const f = document.getElementById("frame");
  const fr = f.getBoundingClientRect();
  const k = fr.width / f.offsetWidth;
  const r = f.contentDocument.querySelector(s).getBoundingClientRect();
  return { x: fr.left + r.left * k, y: fr.top + r.top * k, w: r.width * k, h: r.height * k, k };
}, sel);
const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

test("геометрія оболонки при масштабі < 1", async (t) => {
  const { dir } = taskFixture({ html: PAGE });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test("A. пін під G: підсвітка й форма стають біля елемента, по якому клікнули на екрані", async () => {
    const page = await open(browser, url);
    const g = await emulate(page, 2000, null);
    assert.ok(g.scale < 1 && g.scale > 0.3, `масштаб ${g.scale}`);
    await page.keyboard.press("g");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.CommentLayer.commentMode === true);
    const c = center(await screenRect(page, "#target"));
    await page.mouse.move(c.x, c.y);
    await page.frameLocator("#frame").locator("#target.cl-hl").waitFor({ timeout: 5000 });   // підсвітка влучила саме в #target
    await page.mouse.down(); await page.mouse.up();
    await page.frameLocator("#frame").locator(".compose").waitFor();
    const m = await page.evaluate(() => {
      const d = document.getElementById("frame").contentDocument;
      const tr = d.getElementById("target").getBoundingClientRect();
      const cr = d.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose").getBoundingClientRect();
      return { tl: tr.left, cl: cr.left };
    });
    assert.ok(Math.abs(m.cl - m.tl) <= 2, `форма не біля елемента: ліво ${m.cl} проти ${m.tl}`);
    await page.close();
  });

  await t.test("B. форма піна біля низу не заходить під острівець", async () => {
    const page = await open(browser, url);
    await emulate(page, 2000, null);
    await page.keyboard.press("g");
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.CommentLayer.commentMode === true);
    const c = center(await screenRect(page, "#low"));
    await page.mouse.move(c.x, c.y);
    await page.mouse.down(); await page.mouse.up();
    await page.frameLocator("#frame").locator(".compose").waitFor();
    const m = await page.evaluate(() => {
      const f = document.getElementById("frame");
      const fr = f.getBoundingClientRect();
      const k = fr.width / f.offsetWidth;
      const cr = f.contentDocument.querySelector("[data-comment-layer]").shadowRoot.querySelector(".compose").getBoundingClientRect();
      return { composeBottom: fr.top + cr.bottom * k, islandTop: document.querySelector("#hud .island").getBoundingClientRect().top, k };
    });
    assert.ok(m.k < 1);
    assert.ok(m.composeBottom <= m.islandTop + 1, `форма під острівцем: низ ${m.composeBottom.toFixed(1)} проти верху острівця ${m.islandTop.toFixed(1)}`);
    await page.close();
  });

  await t.test("C. підсвітка інспектора лягає на елемент під вказівником", async () => {
    const page = await open(browser, url);
    await emulate(page, 2000, null);
    await page.waitForFunction(() => !!document.getElementById("frame").contentWindow.CanvasInspector);
    await page.click('#hud [data-act="inspector"]');
    await page.waitForFunction(() => document.getElementById("frame").contentWindow.CanvasInspector.on === true);
    const r = await screenRect(page, "#target");
    const c = center(r);
    await page.mouse.move(c.x - 3, c.y - 3);
    await page.mouse.move(c.x, c.y);
    await page.waitForFunction(() => {
      const h = document.getElementById("frame").contentDocument.querySelector("[data-canvas-inspector]")?.shadowRoot?.querySelector(".o-hov");
      return !!h && !h.classList.contains("hidden");
    }, null, { timeout: 5000 });
    const o = await page.evaluate(() => {
      const f = document.getElementById("frame");
      const fr = f.getBoundingClientRect();
      const k = fr.width / f.offsetWidth;
      const h = f.contentDocument.querySelector("[data-canvas-inspector]").shadowRoot.querySelector(".o-hov").getBoundingClientRect();
      return { x: fr.left + h.left * k, y: fr.top + h.top * k, w: h.width * k, h: h.height * k };
    });
    for (const k of ["x", "y", "w", "h"]) assert.ok(Math.abs(o[k] - r[k]) <= 3, `підсвітка ${k}: ${o[k].toFixed(1)} проти ${r[k].toFixed(1)}`);
    await page.close();
  });

  await t.test("D. документ усередині кадру лишається у W CSS px", async () => {
    const page = await open(browser, url);
    const g = await emulate(page, 2000, null);
    assert.ok(g.scale < 1);
    assert.equal(await page.evaluate(() => document.getElementById("frame").contentWindow.innerWidth), 2000);
    await page.close();
  });

  await t.test("E. злітна смуга: діапазон прокрутки в заповненні = 100 px, внизу кадр над острівцем", async () => {
    const page = await open(browser, url);
    await emulate(page, 1000, null);          // заповнення по висоті, без стиснення
    const m = await page.evaluate(() => {
      const st = document.getElementById("stage");
      const cs = getComputedStyle(st);
      st.scrollTop = st.scrollHeight;
      const fr = document.getElementById("frame").getBoundingClientRect();
      return { pad: cs.paddingBottom, range: st.scrollHeight - st.clientHeight, frameBottom: fr.bottom, islandTop: document.querySelector("#hud .island").getBoundingClientRect().top };
    });
    assert.equal(m.pad, "100px", "36 + 40 + 2·12 за запасними значеннями токенів");
    assert.equal(m.range, 100, "прокрутка рівно на смугу");
    /* Якщо тут не виходить на кілька px, НЕ чіпайте 12/36/40: це число власника, а справжні висоти острівця дасть партія 2b. Зупиніться й повідомте. */
    assert.ok(m.frameBottom <= m.islandTop - 40, `низ кадру ${m.frameBottom} має бути вище острівця ${m.islandTop} мінус рядок чипів (40)`);
    await page.close();
  });
});
```

- [ ] **Step 3: run, expect B FAIL, others PASS.** Run the live command for `frame-scale.test.mjs`. Expected: tests A, C, D, E pass; B fails with "форма під острівцем". If A, C, D or E fail, the audit found another shell-side defect: apply D-6 (divide or multiply by the scale, one scalar), add its row to the header table, then continue.

- [ ] **Step 4: fix.** In `app/app.js`:

  - Add `innerInset` to the `./viewport.js` import (see T7 for the full import line; add it now).
  - Find (exactly once):
  ```js
  window.__dcIslandInset = () => islandInsetOver(frame.getBoundingClientRect());
  ```
  - Replace with (keep the literal prefix `window.__dcIslandInset = `: `tests/test_comments_role.py` pins it):
  ```js
  /* Рамка може бути стиснута `transform: scale` (шаблони кадру): відступ міряється в px оболонки, а коментатор рахує його в px
     свого документа — ділимо на масштаб (правило D-6 плану frame-templates). Масштаб читаємо з єдиного джерела — змінної стилю. */
  const frameScaleNow = () => { const s = parseFloat(document.body.style.getPropertyValue('--cv-vps')); return s > 0 && s < 1 ? s : 1; };
  window.__dcIslandInset = () => innerInset(islandInsetOver(frame.getBoundingClientRect()), frameScaleNow());
  ```

- [ ] **Step 5: PASS.**
  - Live `frame-scale.test.mjs` passes fully.
  - `python3 -B -m unittest discover -s tests -p 'test_comments_role.py'` passes.
  - `node --test tests/js-parses.test.mjs` passes.

- [ ] **Step 6: mutation proof.** Replace the new `__dcIslandInset` line with `islandInsetOver(frame.getBoundingClientRect())` (no division): B is red again. Revert.

- [ ] **Step 7: commit.**
  ```bash
  git add tests/live/frame-scale.test.mjs
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "fix(frames): відступ під острівець ділиться на масштаб кадру; живі тести геометрії оболонки при масштабі < 1" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/live/frame-scale.test.mjs
  ```

---

## T7 — `app.js`: state, persistence, `applyViewport` (no iframe reload), label

**Files:** modify `app/app.js`.

- [ ] **Step 1: the guard already exists.** `tests/live/viewport.test.mjs` test B (the marker survives viewport changes) guards "no reload". Keep it as is until T13 rewrites it for the dropdown. Right now it still passes because the old segment still exists; re-run it at the end of this task.

- [ ] **Step 2: imports.** Replace the import block (exactly once):
  ```js
  import {
    CANVAS_PRESETS, CANVAS_W, MAX_W, MIN_W, PRESETS, activePreset, frameKey, parseWidth,
    readStored, splitFrameKey, storeValue,
  } from './viewport.js';
  ```
  with:
  ```js
  import {
    CANVAS_PRESETS, CANVAS_W, FRAMES_KEY, MAX_H, MAX_W, MIN_H, MIN_W, NEW_ID, VP_H_KEY, VP_W_KEY,
    activeCanvasId, activeTemplateId, canvasTemplates, emptyStore, frameDevice, frameGeometry, frameKey, innerInset, labelText,
    parseTemplates, readActiveSize, readStored, removeOwn, resetBuiltin, resolveTemplates, saveTemplate, serializeTemplates,
    splitFrameKey, storeHeight, storeValue, validateDraft,
  } from './viewport.js';
  ```
  (Unused names are fine until T8/T10 use them; if a linter complains, trim then. `CANVAS_PRESETS`/`PRESETS`/`parseWidth`/`activePreset` are no longer imported: the old code that used them is replaced in T8. If `grep -n "CANVAS_PRESETS\|PRESETS\|activePreset\|parseWidth" app/app.js` still finds uses after T8, re-add only what is used.)

- [ ] **Step 3: label element and gate class.** After `const stage = document.getElementById('stage');` insert:
  ```js
  /* frames: клас-ворота для CSS шаблонів кадру (превʼю `ext-shell.js` його не ставить — його кадр лишається як був) і тихий підпис над кадром. */
  document.body.classList.add('dc-tpl');
  const frameLabelEl = document.createElement('div');
  frameLabelEl.className = 'cv-flabel';
  frameLabelEl.setAttribute('aria-hidden', 'true');
  stage.insertBefore(frameLabelEl, document.getElementById('frame'));
  ```

- [ ] **Step 4: state.** Replace the single line (exactly once)
  ```js
  let vpWidth = (() => { try { return readStored(localStorage.getItem('dc-viewport')); } catch (e) { return null; } })();
  ```
  with:
  ```js
  /* Шаблони розміру кадру (`dc-frames`, на цій машині, на користувача) і активний розмір (`dc-viewport` = W, `dc-viewport-h` = H).
     Активний шаблон не зберігається: він виводиться зі збігу розміру (`activeTemplateId`) — одна величина, а не два стани. */
  let tplStore = (() => { try { return parseTemplates(localStorage.getItem(FRAMES_KEY)); } catch (e) { return emptyStore(); } })();
  const templates = () => resolveTemplates(tplStore);
  const persistTemplates = () => { try { localStorage.setItem(FRAMES_KEY, serializeTemplates(tplStore)); } catch (e) { /* без сховища шаблони живуть до перезавантаження */ } };
  /** Редаговане: `{id, name, w, h, err}` — чернетка (сирі рядки) рядка меню або нового шаблону (`NEW_ID`); `null` — не редагуємо. */
  let tplEdit = null;
  let { w: vpWidth, h: vpHeight } = (() => {
    try {
      const rawW = localStorage.getItem(VP_W_KEY);
      const rawH = localStorage.getItem(VP_H_KEY);
      const size = readActiveSize(rawW, rawH, templates());
      /* Міграція разова: записуємо пару одразу, щоб пізніша правка вбудованого не змінила кадр після перезавантаження. */
      if (rawH === null && rawW !== null) { localStorage.setItem(VP_W_KEY, storeValue(size.w)); localStorage.setItem(VP_H_KEY, storeHeight(size.h)); }
      return size;
    } catch (e) { return { w: null, h: null }; }
  })();
  const activeTemplate = () => templates().find((f) => f.id === activeTemplateId(templates(), vpWidth, vpHeight)) || null;
  ```

- [ ] **Step 5: canvas guard.** In the `canvasW` initialiser replace (exactly once)
  `return CANVAS_PRESETS.some((p) => p.w === stored) ? stored : CANVAS_W;`
  with
  `return canvasTemplates(templates()).some((f) => f.w === stored) ? stored : CANVAS_W;`

- [ ] **Step 6: `applyViewport`, `setViewport`; remove `syncViewportBar`.** Replace the three functions `applyViewport`, `syncViewportBar`, `setViewport` (keep their long doc comments about "no `render()`"; they stay true) with:

  ```js
  const FRAME_VARS = ['--cv-vpw', '--cv-vph', '--cv-vps', '--cv-vpl', '--cv-vpmb'];
  function applyViewport() {
    const b = document.body;
    const g = frameGeometry({ w: vpWidth, h: vpHeight, stageW: stage.clientWidth, stageH: stage.clientHeight });
    b.classList.toggle('vp-fixed', g.fixed);
    if (!g.fixed) {
      FRAME_VARS.forEach((k) => b.style.removeProperty(k));
      frameLabelEl.textContent = '';
      return;
    }
    b.style.setProperty('--cv-vpw', g.width === null ? '100%' : `${g.width}px`);
    b.style.setProperty('--cv-vph', `${g.height}px`);
    b.style.setProperty('--cv-vps', String(g.scale));
    b.style.setProperty('--cv-vpl', g.left === null ? 'auto' : `${g.left}px`);
    b.style.setProperty('--cv-vpmb', `${g.marginBottom}px`);
    const f = activeTemplate();
    frameLabelEl.textContent = labelText({ name: f ? f.name : '', w: vpWidth, h: vpHeight, auto: t('vpAuto'), pct: g.pct });
  }
  /* Сцена міняє розмір (вікно, панелі) — масштаб і заповнення перераховуємо; а прихована сцена («Огляд») дає 0×0 і не псує стан. */
  let stageSeen = '';
  new ResizeObserver(() => {
    const k = `${stage.clientWidth}x${stage.clientHeight}`;
    if (k === stageSeen) return;
    stageSeen = k;
    if (vpWidth !== null || vpHeight !== null) applyViewport();
  }).observe(stage);

  function setViewport(w, h) {
    vpWidth = w;
    vpHeight = h;
    try { localStorage.setItem(VP_W_KEY, storeValue(w)); localStorage.setItem(VP_H_KEY, storeHeight(h)); } catch (e) {}
    applyViewport();
    paintBar();   // кнопка шаблонів: іконка, підказка й відмітка активного рядка. НЕ `render()`: iframe не чіпаємо
  }
  ```
  In `switchLang` add `applyViewport();` right after `paintBar(); paintClaude(); renderPanel(); paintInsp(); paintCanvasChrome();` (the label has localised words). Update the stale comment that mentions `syncViewportBar()` for `vpw` (near `ensureOverlayEl`) to refer to "the palette input" only.

  Until T8 the old bar still calls `setViewport(p.w)` with one argument: `h` becomes `undefined`, which breaks `storeHeight`. Temporarily change the old `BAR_ACTIONS.vp` call to `setViewport(p.w, p.h)`; T8 deletes it.

- [ ] **Step 7: run.** `node --test tests/js-parses.test.mjs`. Live `viewport.test.mjs`: tests B, C and E still pass (preset buttons still exist); test A's custom-width part and test D fail, which is expected: the free-width field is not in the DOM any more once T8 lands. For now they pass because the old bar still renders the field and `setViewport(r.w)` sets `h` to undefined. Add `, null` to that one call in `settleViewportInput` and the `input` handler for this commit. Test D now scales instead of scrolling: it is rewritten in T13; do not commit a rewritten D here, and expect only D red.

- [ ] **Step 8: mutation proof (guard B "no reload").** Append `render();` as the last line of `setViewport`: live `viewport.test.mjs` B is red (the marker disappears). Revert.

- [ ] **Step 9: commit.** `feat(frames): оболонка — шаблони й активний розмір кадру, масштаб і підпис без перезавантаження iframe (app.js)`.

---

## T8 — Bar: model, markup, i18n, CSS, select action (unit-tested)

**Files:** modify `app/bar-model.js`, `app/shell-bar.js`, `app/i18n.js`, `app/styles.css`, `app/app.js`, `tests/bar-model.test.mjs`, `tests/shell-bar.test.mjs`, `tests/tiers-css.test.mjs`.

- [ ] **Step 1: failing unit tests.**

  `tests/bar-model.test.mjs`:
  - Replace the assertion block at about lines 50–54 (`vp` exists in every mode, and `showCustom` per mode) with:
  ```js
      assert.ok(m.zone2.some((x) => x.id === "vp"), `${mode}: контрол шаблонів є в усіх трьох режимах`);
    }
    const vpOf = (mode) => barModel({ ...base, mode }).zone2.find((x) => x.id === "vp");
    assert.equal(vpOf("layout").editable, true, "шаблони редагуються лише в «Макеті»");
    assert.equal(vpOf("flow").editable, false);
    assert.equal(vpOf("overview").editable, false);
  ```
  - Replace the test "рівно на порозі ярусу контрол уже в «⋯»…" (about lines 138–152) with:
  ```js
  test("контрол шаблонів не має ярусу: на жодній ширині не переїжджає в «⋯»", () => {
    for (const mode of ["flow", "layout", "overview"]) {
      const m = barModel({ ...base, mode });
      for (const w of [0, 640, 1060, 1061, 1180, 1300, 2400]) {
        assert.ok(visibleAt(m.zone2, w).map((x) => x.id).includes("vp"), `${mode}@${w}: контрол шаблонів зник зі смуги`);
        assert.ok(!overflowAt(m.zone2, w).map((x) => x.id).includes("vp"), `${mode}@${w}: контрол шаблонів у «⋯»`);
      }
    }
  });
  ```
  - Replace "довільна ширина полотна доступна лише в «Макеті»" (about lines 213–219) with:
  ```js
  test("модель віддає шаблони, активний, редактор, іконку й підказку як є", () => {
    const tpls = [{ id: "mobile", name: "Мобайл", w: 375, h: 812, builtin: true }];
    const c = barModel({ ...base, tpls, tplOn: "mobile", tplEdit: { id: "mobile" }, tplIcon: "mobile", tplTip: "Мобайл · 375 × 812" }).zone2.find((x) => x.id === "vp");
    assert.deepEqual([c.tpls, c.tplOn, c.tplEdit, c.tplIcon, c.tplTip], [tpls, "mobile", { id: "mobile" }, "mobile", "Мобайл · 375 × 812"]);
    const bare = barModel(base).zone2.find((x) => x.id === "vp");
    assert.deepEqual([bare.tpls, bare.tplOn, bare.tplEdit, bare.tplIcon, bare.tplTip], [[], "", null, "desktop", ""]);
  });
  ```

  `tests/shell-bar.test.mjs`:
  - Add a fixture constant and tests after the "сегмент режиму" test:
  ```js
  const TPLS = [
    { id: "desktop", name: "Десктоп", w: null, h: null, builtin: true },
    { id: "tablet", name: "Планшет", w: 768, h: 1024, builtin: true },
    { id: "mobile", name: "Мобайл", w: 375, h: 812, builtin: true },
    { id: "t1", name: "Мій <b>", w: 640, h: null, builtin: false },
  ];
  const tplState = (o = {}) => ({ tpls: TPLS, tplOn: "mobile", tplIcon: "mobile", tplTip: "Мобайл · 375 × 812", ...o });

  test("шаблони: один контрол — іконка пристрою й шеврон; підказка data-tip; без поля ширини, без view-extra, без «⋯»", () => {
    setLang("uk");
    for (const mode of ["flow", "layout", "overview"]) {
      const h = html({ mode, ...tplState() });
      assert.match(h, /<div class="ddhost vp-dd" data-seg="vp" data-on="mobile">/, mode);
      assert.match(h, /<button class="ctl" data-dd="vp" aria-haspopup="true" aria-expanded="false" data-tip="Мобайл · 375 × 812" aria-label="Мобайл · 375 × 812">/, mode);
      assert.doesNotMatch(h, /class="vpw"|data-act="vpw"|view-extra|view-more|data-act="vp"/, mode);
      assert.doesNotMatch(h, /title="Мобайл/, "підказка лише data-tip");
      assert.doesNotMatch(h, /W × H|class="dd dd--tpl"/, "закритий");
    }
  });

  test("меню «Шаблони» (Макет): вбудовані, роздільник, власні з ✎ і ✕, активний відмічено, ＋ останнім", () => {
    setLang("uk");
    const h = html({ mode: "layout", openDd: "vp", ...tplState() });
    assert.match(h, /<div class="dd-head">Шаблони<\/div>/);
    const ids = [...h.matchAll(/class="it-row tpl-row" data-tpl="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(ids, ["desktop", "tablet", "mobile", "t1"]);
    assert.match(h, /data-act="tpl" data-val="mobile" aria-current="true"/);
    assert.equal((h.match(/aria-current="true"/g) || []).length, 1);
    assert.match(h, /<span class="dd-sub">авто × авто<\/span>/);
    assert.match(h, /<span class="dd-sub">768 × 1024<\/span>/);
    assert.match(h, /<span class="dd-sub">640 × авто<\/span>/);
    assert.equal((h.match(/data-act="tpledit"/g) || []).length, 4, "✎ у кожного рядка");
    assert.deepEqual([...h.matchAll(/data-act="tpldel" data-val="([^"]+)"/g)].map((m) => m[1]), ["t1"], "✕ лише у власного");
    assert.ok(h.indexOf('class="dd-sep"') < h.indexOf('data-tpl="t1"'), "роздільник перед власними");
    assert.ok(h.lastIndexOf('data-act="tplnew"') > h.indexOf('data-tpl="t1"'), "«＋ Новий шаблон» останнім");
    assert.match(h, /Мій &lt;b&gt;/, "назва — дані користувача, екранується");
  });

  test("меню: рядок — контейнер із сусідніми кнопками, вкладених кнопок нема", () => {
    setLang("uk");
    const h = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: { id: "tablet", name: "Планшет", w: "768", h: "1024", err: {} } }) });
    const doc = h.replace(/<button[^>]*>[\s\S]*?<\/button>/g, "<b/>");
    assert.doesNotMatch(doc, /<button/, "кнопка всередині кнопки");
    for (const m of h.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)) assert.doesNotMatch(m[1], /<button/);
  });

  test("редактор у рядку: назва, W, H на сітці .dd (іконка + колонка), «Скинути» лише у вбудованого, помилка видима", () => {
    setLang("uk");
    const e = { id: "tablet", name: "Планшет", w: "768", h: "1024", err: {} };
    const h = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: e }) });
    assert.match(h, /<div class="tpl-ed" data-id="tablet">/);
    assert.match(h, /class="it-ren-in tpl-in tpl-n" data-f="name"[^>]*maxlength="24"[^>]*value="Планшет"/);
    assert.match(h, /data-f="w"[^>]*value="768"/);
    assert.match(h, /data-f="h"[^>]*value="1024"/);
    assert.match(h, /data-act="tplreset" data-val="tablet">Скинути</);
    assert.doesNotMatch(h, /data-tpl="tablet"/, "рядок замінено редактором");
    assert.match(h, /Enter — зберегти · Esc — скасувати/);
    const own = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: { id: "t1", name: "Мій", w: "640", h: "", err: { w: "nan" } } }) });
    assert.doesNotMatch(own, /data-act="tplreset"/);
    assert.match(own, /data-f="w"[^>]*aria-invalid="true"/);
    assert.match(own, /<div class="tpl-err" role="alert">Розмір — це число пікселів/);
    const fresh = html({ mode: "layout", openDd: "vp", ...tplState({ tplEdit: { id: "new", name: "", w: "375", h: "812", err: {} } }) });
    assert.match(fresh, /<div class="tpl-ed" data-id="new">/);
    assert.doesNotMatch(fresh, /data-act="tplnew"/, "поки набирають, пункт «＋» замінений редактором");
  });

  test("полотно (Огляд, Флоу): лише ширини, без ✎ ✕ ＋ і без редактора, з приміткою про знімки", () => {
    setLang("uk");
    const tpls = [{ id: "desktop", name: "Десктоп", w: 1280, h: null, builtin: true }, { id: "mobile", name: "Мобайл", w: 375, h: null, builtin: true }];
    for (const mode of ["overview", "flow"]) {
      const h = html({ mode, openDd: "vp", ...tplState({ tpls, tplOn: "desktop", tplIcon: "desktop", tplEdit: { id: "mobile" } }) });
      assert.match(h, /<span class="dd-sub">1280<\/span>/);
      assert.match(h, /<span class="dd-sub">375<\/span>/);
      assert.doesNotMatch(h, /data-act="tpledit"|data-act="tpldel"|data-act="tplnew"|tpl-ed/, mode);
      assert.match(h, /<div class="dd-note">Кожна ширина — окремий набір знімків/);
    }
  });

  test("«⋯» є лише коли є що в нього класти (експорт Флоу); у «Макеті» порожнього меню нема", () => {
    assert.doesNotMatch(html({ mode: "layout", ...tplState() }), /view-more/);
    assert.match(html({ mode: "flow", flowExport: true, ...tplState() }), /view-more/);
    assert.match(html({ mode: "flow", flowExport: true, ...tplState() }), /exp-extra/);
  });
  ```
  - Replace the old "сегмент режиму…" assertion `assert.ok(h.includes('data-seg="vp"'), …)` — it stays valid as is (the dropdown host carries `data-seg="vp"`); leave it.
  - Replace the test "яруси зашиваються класами lbl-mode / lbl-gl / view-extra / view-more" with:
  ```js
  test("яруси зашиваються класами lbl-mode / lbl-gl / exp-extra / view-more (view-extra більше не існує)", () => {
    const h = html({ mode: "flow", flowExport: true, ...tplState() });
    for (const cls of ["lbl-mode", "lbl-gl", "exp-extra", "view-more"]) assert.match(h, new RegExp(cls), `немає класу ${cls}`);
    assert.doesNotMatch(h, /view-extra/);
  });
  ```
  `tests/tiers-css.test.mjs`: delete the `["view", ".view-extra{"]` entry from the loop list (keep `.exp-extra{`).

- [ ] **Step 2: FAIL.** `node --test tests/bar-model.test.mjs tests/shell-bar.test.mjs tests/tiers-css.test.mjs`.

- [ ] **Step 3: `app/bar-model.js`.** Replace the `zone2.push({ id: "vp", … })` block (the one with `showCustom`) with:
  ```js
  /* Шаблони розміру кадру (frames): ОДИН контрол у всіх режимах, без ярусу (`tier: 0`, як у сегмента режиму) — не ховається й не
     переїжджає в «⋯». `editable` — лише «Макет»: на полотні кожна ширина це окремий набір знімків, там список лише читається.
     Список, активний, чернетку редактора, іконку й підказку рахує `app.js` (`barState`): модель описує склад смуги, а не шаблони. */
  zone2.push({
    id: "vp", tier: 0,
    editable: s.mode === "layout",
    tpls: s.tpls || [], tplOn: s.tplOn || "", tplEdit: s.tplEdit || null,
    tplIcon: s.tplIcon || "desktop", tplTip: s.tplTip || "",
  });
  ```
  and fix the explanatory comment at the `TIERS` doc line ("Решта зони 2 (`vp`, «⋯»)…") to say that `vp` has no tier.

- [ ] **Step 4: `app/shell-bar.js`.** Import (`NAME_MAX` for the error text):
  ```js
  import { NAME_MAX, NEW_ID, frameDevice, rowSize } from "./viewport.js";
  ```
  Replace `function vpSeg(model) {…}` (the whole function) and `zone2xHTML` with the code below. Update the comment above `ddMore`: it now lists only the export; `vp` is not an overflow control.

  ```js
  /* ── зона 2: шаблони розміру кадру ─────────────────────────────────────────
     Один контрол `.ctl`: іконка пристрою за шириною й шеврон; підказка «назва · W × H» — `data-tip` (не `title`).
     Меню — на сітці `.dd`: колонка іконки (16) + колонка тексту. Рядок — КОНТЕЙНЕР `.it-row` із СУСІДНІМИ кнопками (вибір,
     ✎, ✕), вкладених кнопок нема. Редактор замінює рядок на місці (як поле назви ітерації). */
  const TPL_ERR_KEY = { empty: "vpTplErrName", long: "vpTplErrLong", nan: "vpTplErrNan" };

  function tplField(f, value, label, err, extra = "") {
    const cls = f === "name" ? "tpl-n" : f === "w" ? "tpl-w" : "tpl-h";
    return `<input class="it-ren-in tpl-in ${cls}" data-f="${f}" type="text" ${extra} value="${esc(value)}"`
      + ` placeholder="${esc(f === "name" ? t("vpTplName") : t("vpAuto"))}" aria-label="${esc(label)}"`
      + `${err ? ' aria-invalid="true"' : ""} autocomplete="off" spellcheck="false">`;
  }

  function tplEditor(e, builtin, device) {
    const errs = e.err || {};
    const code = errs.name || errs.w || errs.h;
    const reset = builtin
      ? `<button class="tpl-btn" data-act="tplreset" data-val="${esc(e.id)}">${esc(t("vpTplReset"))}</button>` : "";
    return `<div class="tpl-ed" data-id="${esc(e.id)}">${ico(device)}<div class="tpl-ed-f">
      ${tplField("name", e.name, t("vpTplName"), errs.name, `maxlength="${NAME_MAX}"`)}
      <div class="tpl-sz">${tplField("w", e.w, t("vpTplW"), errs.w, 'inputmode="numeric" maxlength="7"')}<span class="tpl-x" aria-hidden="true">×</span>${tplField("h", e.h, t("vpTplH"), errs.h, 'inputmode="numeric" maxlength="7"')}<span class="tpl-sp"></span>${reset}</div>
      ${code ? `<div class="tpl-err" role="alert">${esc(t(TPL_ERR_KEY[code], NAME_MAX))}</div>` : ""}
      <div class="tpl-hint">${esc(t("vpTplHint"))}</div></div></div>`;
  }

  function tplRow(x, c, canvas) {
    const on = x.id === c.tplOn;
    const acts = canvas ? "" : `<span class="tpl-acts">`
      + `<button class="it-more" data-act="tpledit" data-val="${esc(x.id)}" data-tip="${esc(t("vpTplEdit", x.name))}" aria-label="${esc(t("vpTplEdit", x.name))}">${ico("pencil", 14)}</button>`
      + (x.builtin ? "" : `<button class="it-more" data-act="tpldel" data-val="${esc(x.id)}" data-tip="${esc(t("vpTplDel", x.name))}" aria-label="${esc(t("vpTplDel", x.name))}">${ico("x", 14)}</button>`)
      + `</span>`;
    return `<div class="it-row tpl-row" data-tpl="${esc(x.id)}"><button class="dd-item${on ? " dd-item--on" : ""}" data-act="tpl" data-val="${esc(x.id)}"${on ? ' aria-current="true"' : ""}>`
      + `${ico(frameDevice(x.w))}<span class="dd-body"><span class="dd-t">${esc(x.name)}</span><span class="dd-sub">${esc(rowSize(x, canvas, t("vpAuto")))}</span></span></button>${acts}</div>`;
  }

  function ddTemplates(c) {
    const canvas = !c.editable;
    const rows = c.tpls.map((x) => (!canvas && c.tplEdit?.id === x.id ? tplEditor(c.tplEdit, x.builtin, frameDevice(x.w)) : tplRow(x, c, canvas)));
    const firstOwn = c.tpls.findIndex((x) => !x.builtin);
    if (firstOwn > 0) rows.splice(firstOwn, 0, '<div class="dd-sep"></div>');
    const foot = canvas
      ? `<div class="dd-note">${esc(t("vpCanvasNote"))}</div>`
      : `<div class="dd-sep"></div>${c.tplEdit?.id === NEW_ID ? tplEditor(c.tplEdit, false, c.tplIcon) : ddItem({ act: "tplnew", icon: "plus", title: t("vpTplNew") })}`;
    return `<div class="dd dd--tpl"><div class="dd-head">${esc(t("vpTpl"))}</div>${rows.join("")}${foot}</div>`;
  }

  function vpDd(model, openDd) {
    const c = model.zone2.find((x) => x.id === "vp");
    if (!c) return "";
    const open = openDd === "vp";
    return `<div class="ddhost vp-dd" data-seg="vp" data-on="${esc(c.tplOn)}">
      <button class="ctl" data-dd="vp" aria-haspopup="true" aria-expanded="${open}" data-tip="${esc(c.tplTip)}" aria-label="${esc(c.tplTip)}">${ico(c.tplIcon)}${ico("chevdown", 14, "ico caret")}</button>
      ${open ? ddTemplates(c) : ""}</div>`;
  }
  ```
  `zone2xHTML` becomes:
  ```js
  function zone2xHTML(model, state, openDd) {
    const moreOpen = openDd === "more" || openDd === "exportx";
    /* «⋯» малюємо, лише коли в ньому є що показати (експорт «Флоу»): порожнє меню «Вигляд» у «Макеті» — зайвий контрол. */
    const hasMore = model.zone2.some((x) => x.tier === TIERS.view);
    const more = hasMore ? `<div class="ddhost view-more">
      <button class="ctl ctl--icon" data-dd="more" aria-expanded="${moreOpen}"
        title="${esc(t("view"))}">${ico("dots")}</button>
      ${moreOpen ? ddMore(model, { ...state, openDd }) : ""}
    </div>` : "";
    return `<div class="zone-2x">${vpDd(model, openDd)}${more}</div>`;
  }
  ```
  Do not drop the `${moreOpen ? ddMore(...)}` branch.

- [ ] **Step 5: i18n.** In `app/i18n.js`, UK dict: replace the line `vpCustom: 'своя ширина, px',` with the block below. In the EN dict replace `vpCustom: 'custom width, px',` with the EN block. Then delete `toastWidthNotNumber` and `toastWidthClamped` in both dicts once `grep -rn "toastWidth\|vpCustom" app tests` finds no other users.

  UK:
  ```js
  vpTpl: 'Шаблони',
  vpTplNew: 'Новий шаблон',
  vpTplReset: 'Скинути',
  vpTplEdit: (name) => `Змінити «${name}»`,
  vpTplDel: (name) => `Видалити «${name}»`,
  vpTplName: 'Назва',
  vpTplW: 'Ширина, px',
  vpTplH: 'Висота, px',
  vpTplHint: 'Enter — зберегти · Esc — скасувати',
  vpTplErrName: 'Дайте шаблону назву',
  vpTplErrLong: (n) => `Назва — до ${n} символів`,
  vpTplErrNan: 'Розмір — це число пікселів (порожньо = авто)',
  vpTplPal: (name, size) => `Шаблон: ${name} · ${size}`,
  toastTplClamped: (wMin, wMax, hMin, hMax) => `Розмір поза межами — взяв найближчий (ширина ${wMin}–${wMax}, висота ${hMin}–${hMax})`,
  vpCanvasNote: 'Кожна ширина — окремий набір знімків; нову знімає автозйомка',
  ```
  EN:
  ```js
  vpTpl: 'Templates',
  vpTplNew: 'New template',
  vpTplReset: 'Reset',
  vpTplEdit: (name) => `Edit “${name}”`,
  vpTplDel: (name) => `Delete “${name}”`,
  vpTplName: 'Name',
  vpTplW: 'Width, px',
  vpTplH: 'Height, px',
  vpTplHint: 'Enter to save · Esc to cancel',
  vpTplErrName: 'Give the template a name',
  vpTplErrLong: (n) => `Name: up to ${n} characters`,
  vpTplErrNan: 'Size is a number of pixels (empty = auto)',
  vpTplPal: (name, size) => `Template: ${name} · ${size}`,
  toastTplClamped: (wMin, wMax, hMin, hMax) => `Size out of range — used the nearest (width ${wMin}–${wMax}, height ${hMin}–${hMax})`,
  vpCanvasNote: 'Each width is its own set of shots; auto-shoot captures a new one',
  ```

- [ ] **Step 6: CSS.** In `app/styles.css`:
  1. Delete the four `.vpw…` rules (`.vpw{…}`, `.vpw::-webkit-outer-spin-button,…`, `.vpw::placeholder`, `.vpw:focus`).
  2. In `@container (max-width:1060px){ … }` delete the line `.view-extra{display:none}`; keep `.view-more{display:inline-flex}`.
  3. Append at the very end of the file (counted classes use tokens only: font-size `--ds-fs-*`, radius `var(--r-sm)`/`--ds-r-*`, no literal colours, shadows, durations or z-index):

  ```css

  /* ── frames: меню «Шаблони». Сітка `.dd`: іконка 16 + проміжок 9 + текст (як у `.dd-item`); поля — наявний `.it-ren-in`. ── */
  .dd--tpl{width:288px;max-width:288px}
  .tpl-row>.dd-item{padding-right:calc(2*var(--h-sm) + 14px)}
  .tpl-acts{position:absolute;right:5px;top:50%;transform:translateY(-50%);display:flex;align-items:center;gap:2px}
  .tpl-acts .it-more{position:static;transform:none}
  .tpl-row:hover .it-more,.tpl-row:focus-within .it-more{opacity:1}
  .tpl-ed{display:grid;grid-template-columns:16px minmax(0,1fr);column-gap:9px;align-items:start;padding:6px 10px;border-radius:var(--r-sm);background:var(--s3)}
  .tpl-ed>.ico{margin-top:6px;color:var(--mid)}
  .tpl-ed-f{display:flex;flex-direction:column;gap:6px;min-width:0}
  .tpl-sz{display:flex;align-items:center;gap:6px}
  .tpl-n{width:100%}
  .tpl-w,.tpl-h{flex:none;width:64px;text-align:center;font-variant-numeric:tabular-nums}
  .tpl-x{flex:none;color:var(--dim)}
  .tpl-sp{flex:1}
  .tpl-in[aria-invalid=true]{border-color:var(--bad)}
  .tpl-btn{flex:none;height:var(--h-xs);padding:0 8px;border:0;border-radius:var(--ds-r-2);background:none;color:var(--mid);
    font:inherit;font-size:var(--ds-fs-2);cursor:pointer;display:inline-flex;align-items:center}
  .tpl-btn:hover{color:var(--hi);background:var(--s4)}
  .tpl-btn:focus-visible{outline:2px solid var(--sel);outline-offset:-2px}
  .tpl-err{font-size:var(--ds-fs-2);color:var(--bad)}
  .tpl-hint{font-size:var(--ds-fs-1);color:var(--dim)}
  ```

- [ ] **Step 7: `app/app.js` wiring (select-only; editing comes in T10).**
  - `barState()`: replace
    `: activePreset(vpWidth);` (the tail of `const vp = canvas ? (CANVAS_PRESETS… ) : activePreset(vpWidth);`) by deleting the whole `const vp = …;` statement, and replace `vp, vpw: vpWidth === null ? '' : String(vpWidth),` with the fields below, computed before the `return {`:
  ```js
  const tplList = canvas ? canvasTemplates(templates()) : templates();
  const sizeW = canvas ? canvasW : vpWidth;
  const tplOn = (canvas ? activeCanvasId(tplList, canvasW) : activeTemplateId(tplList, vpWidth, vpHeight)) || '';
  const tplCur = tplList.find((f) => f.id === tplOn) || null;
  ```
  ```js
      tpls: tplList, tplOn, tplEdit: canvas ? null : tplEdit,
      tplIcon: frameDevice(sizeW),
      tplTip: labelText({ name: tplCur ? tplCur.name : '', w: sizeW, h: canvas ? null : vpHeight, auto: t('vpAuto'), widthOnly: canvas }),
  ```
  - `BAR_ACTIONS`: delete the `vp:` action and its comment block's code (keep the explanatory comment, now above `tpl`), and add:
  ```js
    /* Шаблон — це розмір. Гілка ПО ВИДУ несуща: у робочому виді розмір лягає у стиль рамки й коштує нуль (без `render()`, iframe
       не перезавантажується), у «Огляді»/«Флоу» ширина міняє ключі кадрів (`frameKey`) і може запустити зʼємку. */
    tpl: (val) => {
      if (mode === 'canvas') {
        const f = canvasTemplates(templates()).find((x) => x.id === val);
        if (f) setCanvasViewport(f.w);
        return;
      }
      const f = templates().find((x) => x.id === val);
      if (f) setViewport(f.w, f.h);
    },
  ```
  - Delete the old `bar` `input` / `focusout` / `keydown` handlers for `data-act="vpw"` and `settleViewportInput` (the block from `/* ── смуга: своя ширина макета` through the closing `});` of its `keydown` listener). The editor listeners arrive in T10.
  - Revert the temporary `setViewport(p.w, p.h)` hack from T7 (it disappeared with `BAR_ACTIONS.vp`).
  - Remove now-unused imports (`CANVAS_PRESETS`, `PRESETS`, `activePreset`, `parseWidth`, `MIN_W`/`MAX_W` unless T10 uses them: it does, keep).
  - Add to `paletteState()` next to `modTools: …,`: `templates: st.tpls,` (used in T11).
  - In `paintBar()`, after `if (openDd !== 'iter') iterGone = false;` add `if (openDd !== 'vp') tplEdit = null;   // редактор шаблону живе лише у відкритому меню`.

- [ ] **Step 8: PASS.** `node --test tests/*.test.mjs`. Expected red, by design (fixed in T9): `legacy-golden` (5 bar markups and the palette goldens only if T11 touched them: not yet), `ds-ratchet` "знімок не відстає" (font-size one lower). Everything else must pass: `bar-model`, `shell-bar`, `tiers-css`, `frames-css`, `i18n*`, `css-guards`, `js-parses`, `shell-palette`. If anything else is red, fix it before the commit.

- [ ] **Step 9: mutation proofs.**
  - In the `vp` model entry set `tier: TIERS.view`: "контрол шаблонів не має ярусу" is red.
  - In `vpDd` add `view-extra` to the host class: "один контрол…" is red.
  - In `tplRow` render the delete button for built-ins too: the "✕ лише у власного" assertion is red.
  - Nest the actions inside the main button (move `${acts}` before `</button>`): "вкладених кнопок нема" is red.
  - Revert all.

- [ ] **Step 10: commit.** `feat(frames): смуга — один дропдаун «Шаблони» замість сегмента й поля ширини (модель, розмітка, i18n, CSS)`. Paths: the 8 files above. The golden and ratchet tests are red until T9; do not push.

---

## T9 — Deliberate golden and ratchet updates (own commits, with the reason)

**Files:** `tests/fixtures/legacy-golden/bar-*.html` (5 files), `tests/_ds-ratchet.json`.

- [ ] **Step 1: confirm the red set.** `node --test tests/legacy-golden.test.mjs` fails on exactly the 5 tests named "ЛІГА: розмітка смуги «closed|pub-published|pub-fresh|pub-teams-muted|gl-behind» — байт у байт як до модулів". The three palette tests pass (palette changes in T11). Anything else red is a bug in T8.

- [ ] **Step 2: prove the change is only the vp zone.** The goldens exist to protect the LIGA publish/GitLab bar, so a change must be limited to the width control and the now-absent "⋯". Run (it only reads):
  ```bash
  for n in closed pub-published pub-fresh pub-teams-muted gl-behind; do
    node -e '
      const { execSync } = require("node:child_process");
      const f = `tests/fixtures/legacy-golden/bar-'$n'.html`;
      const old = execSync(`git show HEAD:${f}`).toString();
      const cur = require("node:fs").readFileSync(f, "utf8");
      const strip = (s) => s.replace(/<div class="seg seg--icons view-extra"[\s\S]*?<\/div>/, "").replace(/<div class="ddhost view-more">[\s\S]*?<\/div>\s*<\/div>/, "");
      console.log("'$n'", strip(old).length > 0);
    '
  done
  ```
  Simpler and acceptable: regenerate (Step 3), then run `git diff --word-diff=porcelain tests/fixtures/legacy-golden/ | grep '^[+-][^+-]'` and confirm the only removed text belongs to `seg seg--icons view-extra`, `view-more`, the `vpw` input, and the only added text is `ddhost vp-dd …</button>`. Any other changed byte (publish split-button, GitLab, crumbs, Teams) means T8 touched something it must not: stop and fix T8.

- [ ] **Step 3: regenerate and review.**
  ```bash
  UPDATE_GOLDEN=1 node --test tests/legacy-golden.test.mjs
  git diff --stat tests/fixtures/legacy-golden/
  node --test tests/legacy-golden.test.mjs
  ```
  Expected: 5 `bar-*.html` modified, the `palette-*.json` files untouched, the second run green.

- [ ] **Step 4: commit goldens (own commit).**
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(golden): еталони смуги ЛІГА — сегмент ширин і поле «своя ширина» замінено дропдауном шаблонів (свідомо, шаблони кадру)" -m "Змінилась лише зона 2x: прибрано сегмент ширин, поле ширини й порожній «⋯», з'явився дропдаун шаблонів. Публікація, GitLab, Teams, крошки — побайтно ті самі (перевірено word-diff)." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/legacy-golden/bar-closed.html tests/fixtures/legacy-golden/bar-pub-published.html tests/fixtures/legacy-golden/bar-pub-fresh.html tests/fixtures/legacy-golden/bar-pub-teams-muted.html tests/fixtures/legacy-golden/bar-gl-behind.html
  ```

- [ ] **Step 5: ratchet, the repo's way.** The `.vpw` rules had one `font-size` literal, so the count fell and "знімок не відстає" is red.
  ```bash
  node --test tests/ds-ratchet.test.mjs 2>&1 | grep -E "font-size|було|у знімку"      # expect: font-size: у знімку 319, насправді 318 — and nothing else
  UPDATE_DS_RATCHET=1 node --test tests/ds-ratchet.test.mjs
  git diff tests/_ds-ratchet.json                                                    # expect exactly: "font-size": 319 -> 318
  node --test tests/ds-ratchet.test.mjs
  ```
  If any other class moved, or `font-size` is not exactly 318, a literal slipped into the new CSS: fix the CSS (use `--ds-*`), do not re-snapshot.

- [ ] **Step 6: mutation proof of the ratchet's teeth.** Temporarily add `.zz{font-size:13px}` at the end of `styles.css`: "храповик: літералів не більше" is red. Remove it; green.

- [ ] **Step 7: commit.**
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(ds): знімок храповика — font-size 319 → 318 після видалення .vpw (поле ширини замінено шаблонами кадру)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/_ds-ratchet.json
  ```
  Now `node --test tests/*.test.mjs` is fully green again.

---

## T10 — Template actions: apply, edit inline, new, delete, reset

**Files:** modify `app/app.js`.

- [ ] **Step 1: write the live tests first** (they are part of T13's `tests/live/frames-menu.test.mjs`; create that file now with the flows below, run, expect FAIL, implement, expect PASS). First create the helper `tests/live/_vp.mjs`:

  ```js
  /* Хелпери живих тестів дропдауна шаблонів. Файл НЕ `*.test.mjs` навмисно (як `fixture.mjs`). */
  export const vpBtn = (page) => page.locator("#bar .vp-dd > .ctl");
  export const activeTpl = (page) => page.locator("#bar .vp-dd").getAttribute("data-on");

  export async function openVpMenu(page) {
    if ((await vpBtn(page).getAttribute("aria-expanded")) !== "true") await vpBtn(page).click();
    await page.locator("#bar .dd--tpl").waitFor();
  }
  /** Обрати шаблон за id (вбудовані: desktop | tablet | mobile; власні: t1, t2…) — у будь-якому режимі. */
  export async function pickTemplate(page, id) {
    await openVpMenu(page);
    await page.locator(`#bar .dd--tpl [data-act="tpl"][data-val="${id}"]`).click();
  }
  /** Створити власний шаблон через «＋ Новий шаблон»: повертає id нового. Меню по завершенні закрите. */
  export async function createTemplate(page, { name, w = "", h = "" }) {
    await openVpMenu(page);
    await page.locator('#bar .dd--tpl [data-act="tplnew"]').click();
    const ed = page.locator("#bar .tpl-ed");
    await ed.locator('[data-f="name"]').fill(name);
    await ed.locator('[data-f="w"]').fill(String(w));
    await ed.locator('[data-f="h"]').fill(String(h));
    await ed.locator('[data-f="name"]').press("Enter");
    await ed.waitFor({ state: "detached" });
    const id = await activeTpl(page);
    await page.keyboard.press("Escape");
    await page.locator("#bar .dd--tpl").waitFor({ state: "detached" });
    return id;
  }
  ```

  Then create `tests/live/frames-menu.test.mjs` (`PORT_BASE = 64600`, same fixture pattern as `viewport.test.mjs`: `taskFixture({ html: PAGE })`, `startServer`, one `chromium`, per-subtest `page`, `VIEW = {1400, 900}`; page waits `vpBtn(page).waitFor()`). Subtests, each with the stated assertions:

  - **M1 create/apply/persist.** `createTemplate(page, {name:"Вузький", w:640, h:900})` returns `t1`. Frame inner width is 640 (`frame.contentWindow.innerWidth`), `activeTpl === "t1"`. `localStorage["dc-frames"]` parses to `{b:{}, own:[{id:"t1",name:"Вузький",w:640,h:900}]}`, `dc-viewport` is `"640"`, `dc-viewport-h` is `"900"`. After `page.reload()` the inner width is 640 and the row `t1` has `aria-current="true"`.
  - **M2 limits.** Create with W `100`, H `9999`: the editor closes, the row text is `240 × 4000`, and a toast with the clamp text appears. Create with W `abc`: the editor stays open, `[data-f="w"]` has `aria-invalid="true"`, `.tpl-err` is visible with the "число пікселів" text, and nothing new is stored. Create with an empty name: `.tpl-err` shows the name error and focus is on `[data-f="name"]`. The name input has `maxlength="24"`.
  - **M3 edit active/inactive, no reload.** Put a marker `frame.contentWindow.__alive = 1`. Pick `tablet`; open the menu, click `tpledit` on `tablet`, set W `800`, Enter: the inner width becomes 800, the marker is still there, the row reads `800 × 1024`, `dc-frames.b.tablet` is `{w:800}`. Edit `mobile` (inactive) to name `iPhone SE`: the frame width does not change.
  - **M4 reset.** `tplreset` on `tablet` while active: the width returns to 768, `dc-frames.b` has no `tablet`, the marker is still there.
  - **M5 delete.** `createTemplate` then ✕ (`tpldel`) on it: the row is gone from the menu and from storage; the frame keeps its size (the size stays applied, nothing is marked active).
  - **M6 Esc and Enter semantics.** Open the editor, type a name, press Esc in the field: the editor closes, the menu stays open, focus is on that row's ✎ (`data-act="tpledit"`), the stored template is unchanged. A second Esc closes the menu.
  - **M7 no nested buttons and tooltips.** In the open menu: `document.querySelectorAll("#bar .dd--tpl button button").length === 0`; every `[data-act="tpledit"]` and `[data-act="tpldel"]` has `data-tip` and no `title`.
  - **M8 visible at every width.** For widths `[1024, 1100, 1180, 1300, 1440, 1920]`: `vpBtn(page)` is visible (`offsetParent !== null`, width > 0) and clickable (open and close the menu), and `#bar .view-more` is absent in Макет.
  - **M9 ⌘K.** `Control+k`, fill `#palq` with `мобайл`: exactly one `.pal-it` whose text is `Шаблон: Мобайл · 375 × 812`; Enter applies it (inner width 375, `activeTpl === "mobile"`, palette closed). With an own template `Вузький` the palette also lists `Шаблон: Вузький · 640 × 900`.
  - **M10 Overview list.** Create `t1` (640×900) in Макет, switch to Огляд: the menu lists `desktop`, `tablet`, `mobile`, `t1` with sub text `1280`, `768`, `375`, `640`; `[data-act="tpledit"], [data-act="tpldel"], [data-act="tplnew"], .tpl-ed` are all absent; `.dd-note` is present. A template with the same width as a built-in (create `Двійник` 375×700) does not add a row. Click `t1`: `localStorage["dc-canvas-viewport"] === "640"` and `#canvas` cards are 640 wide (reuse the `cardWidths` idea from `overview-viewports.test.mjs`).

- [ ] **Step 2: run, expect FAIL** (the actions do not exist yet).

- [ ] **Step 3: implement in `app/app.js`.**

  State/helpers (next to `templates()` from T7):
  ```js
  /** Дії меню, що лишають його ВІДКРИТИМ (редагування на місці): обробляються до загального «закрити дропдаун». */
  const TPL_KEEP = new Set(['tpledit', 'tplnew', 'tpldel', 'tplreset']);
  const sizeStr = (v) => (v === null || v === undefined ? '' : String(v));
  const focusTplField = (f) => {
    const el = bar.querySelector(`.tpl-ed [data-f="${f}"]`);
    if (!el) return;
    el.focus({ preventScroll: true });
    try { el.select(); } catch (e) { /* без виділення */ }
  };
  const focusTplRow = (id) => bar.querySelector(`.tpl-row[data-tpl="${CSS.escape(id)}"] .dd-item`)?.focus({ preventScroll: true });
  function tplCancel() {
    const id = tplEdit?.id;
    tplEdit = null;
    paintBar();
    if (id) bar.querySelector(`.tpl-row[data-tpl="${CSS.escape(id)}"] [data-act="tpledit"]`)?.focus({ preventScroll: true });
  }
  /** Enter у редакторі: перевірка → збереження → застосування (лише якщо редагували активний чи створили новий). */
  function tplSave() {
    const e = tplEdit;
    if (!e) return;
    const list = templates();
    const cur = list.find((x) => x.id === e.id);
    const r = validateDraft(e, { builtin: !!cur?.builtin });
    if (!r.ok) {
      e.err = r.errors;
      paintBar();
      focusTplField(['name', 'w', 'h'].find((k) => r.errors[k]));
      return;
    }
    const wasActive = e.id !== NEW_ID && activeTemplateId(list, vpWidth, vpHeight) === e.id;
    const { store, id } = saveTemplate(tplStore, e.id, r.value);
    tplStore = store;
    persistTemplates();
    tplEdit = null;
    openDd = 'vp';
    if (r.clamped) toast(t('toastTplClamped', MIN_W, MAX_W, MIN_H, MAX_H));
    if (wasActive || e.id === NEW_ID) setViewport(r.value.w, r.value.h);
    else { paintBar(); applyViewport(); }   // підпис кадру міг змінити назву, якщо правка збіглась з поточним розміром
    if (id) focusTplRow(id);
  }
  ```

  Actions (inside `BAR_ACTIONS`, after `tpl`):
  ```js
    tpledit: (val) => {
      const f = templates().find((x) => x.id === val);
      if (!f) return;
      tplEdit = { id: f.id, name: f.name, w: sizeStr(f.w), h: sizeStr(f.h), err: {} };
      openDd = 'vp'; paintBar(); focusTplField('name');
    },
    tplnew: () => {
      tplEdit = { id: NEW_ID, name: '', w: sizeStr(vpWidth), h: sizeStr(vpHeight), err: {} };   // розмір — з поточного
      openDd = 'vp'; paintBar(); focusTplField('name');
    },
    tpldel: (val) => {
      tplStore = removeOwn(tplStore, val);
      persistTemplates();
      tplEdit = null; openDd = 'vp';
      paintBar(); applyViewport();   // розмір кадру лишається; підпис більше не має назви
      bar.querySelector('.dd--tpl .dd-item')?.focus({ preventScroll: true });
    },
    tplreset: (val) => {
      const was = activeTemplateId(templates(), vpWidth, vpHeight) === val;
      tplStore = resetBuiltin(tplStore, val);
      persistTemplates();
      tplEdit = null; openDd = 'vp';
      const f = templates().find((x) => x.id === val);
      if (was && f) setViewport(f.w, f.h); else { paintBar(); applyViewport(); }
      focusTplRow(val);
    },
  ```

  Click delegate: immediately before `const hadOpenDd = !!openDd;` insert
  ```js
    if (TPL_KEEP.has(act)) { BAR_ACTIONS[act](el.dataset.val, el, ev); return; }
  ```
  Editor input and keyboard (replace where the old `vpw` listeners were):
  ```js
  /* ── редактор шаблону: чернетка живе в `tplEdit` (а не в DOM), тож перемальовка смуги нічого не стирає ── */
  bar.addEventListener('input', (ev) => {
    const el = ev.target.closest?.('.tpl-ed [data-f]');
    if (!el || !tplEdit) return;
    tplEdit[el.dataset.f] = el.value;
    if (tplEdit.err?.[el.dataset.f]) { delete tplEdit.err[el.dataset.f]; el.removeAttribute('aria-invalid'); }
    if (!Object.keys(tplEdit.err || {}).length) el.closest('.tpl-ed')?.querySelector('.tpl-err')?.remove();
  });
  bar.addEventListener('keydown', (ev) => {
    if (ev.isComposing || !ev.target.closest?.('.tpl-ed')) return;
    if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); tplSave(); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); tplCancel(); }   // лише редактор; меню лишається
  });
  ```
  `paintBar()`: keep focus and caret inside the editor across repaints. Before `const st = barState();` insert:
  ```js
  const a0 = document.activeElement;
  const tplFoc = a0 && a0.dataset && a0.dataset.f && bar.contains(a0) && a0.closest('.tpl-ed')
    ? { f: a0.dataset.f, a: a0.selectionStart, b: a0.selectionEnd } : null;
  ```
  and after the `try { bar.innerHTML = … } finally { … }` line:
  ```js
  if (tplFoc) {
    const i = bar.querySelector(`.tpl-ed [data-f="${tplFoc.f}"]`);
    if (i) { i.focus({ preventScroll: true }); try { i.setSelectionRange(tplFoc.a, tplFoc.b); } catch { /* поле без виділення */ } }
  }
  ```
  Esc on the whole menu returns focus to the trigger: in the document-level `keydown` handler change
  `const wasSpaces = openDd === 'space';` to also read `const wasVp = openDd === 'vp';` and after `if (wasSpaces) focusChip();` add `if (wasVp) bar.querySelector('.vp-dd > .ctl')?.focus({ preventScroll: true });`.

- [ ] **Step 4: PASS.** Live `frames-menu.test.mjs` (M1–M8, M10 now; M9 needs T11). `node --test tests/*.test.mjs` stays green.

- [ ] **Step 5: mutation proofs (each: break, see the named subtest red, revert).**
  - Delete `TPL_KEEP` handling (let the generic path close the menu): M3 fails (the editor flow loses the menu); M6 fails.
  - In `tplSave` drop the `if (!r.ok)` branch (save anyway): M2 fails ("abc" is stored).
  - Make `tplreset` not call `setViewport` for the active template: M4 fails (the width stays 800).
  - Store the draft in the DOM only (skip the `input` listener) and trigger a repaint: M2 fails, because the typed value is lost on repaint.

- [ ] **Step 6: commit.**
  ```bash
  git add tests/live/_vp.mjs tests/live/frames-menu.test.mjs
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(frames): дії шаблонів у смузі — застосувати, змінити на місці, новий, видалити, скинути; живі тести меню" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js tests/live/_vp.mjs tests/live/frames-menu.test.mjs
  ```

---

## T11 — ⌘K: one entry per template

**Files:** modify `app/shell-palette.js`, `tests/shell-palette.test.mjs`, regenerate `tests/fixtures/legacy-golden/palette-*.json`.

- [ ] **Step 1: failing tests.** Append to `tests/shell-palette.test.mjs`:
  ```js
  test("шаблони кадру: по записі на кожен, «Шаблон: назва · W × H», id вбудованих лишились vp-*, власні vp-tpl-*", () => {
    setLang("uk");
    const templates = [
      { id: "desktop", name: "Десктоп", w: null, h: null, builtin: true },
      { id: "mobile", name: "Мобайл", w: 375, h: 812, builtin: true },
      { id: "t1", name: "Вузький <i>", w: 640, h: null, builtin: false },
    ];
    const acts = paletteActions(S({ mode: "layout", templates })).filter((a) => a.act === "tpl");
    assert.deepEqual(acts.map((a) => [a.id, a.val, a.labelKey, a.labelArgs, a.icon]), [
      ["vp-desktop", "desktop", "vpTplPal", ["Десктоп", "авто × авто"], "desktop"],
      ["vp-mobile", "mobile", "vpTplPal", ["Мобайл", "375 × 812"], "mobile"],
      ["vp-tpl-t1", "t1", "vpTplPal", ["Вузький <i>", "640 × авто"], "tablet"],
    ]);
    assert.equal(t(acts[1].labelKey, ...acts[1].labelArgs), "Шаблон: Мобайл · 375 × 812");
    const canvas = paletteActions(S({ mode: "overview", templates: [{ id: "mobile", name: "Мобайл", w: 375, h: null, builtin: true }] })).filter((a) => a.act === "tpl");
    assert.deepEqual(canvas[0].labelArgs, ["Мобайл", "375"], "на полотні лише ширина");
    assert.equal(paletteActions(S({ mode: "layout" })).filter((a) => a.act === "tpl").length, 3, "без переліку — три вбудовані за замовчуванням");
    assert.ok(!paletteActions(S({ mode: "layout" })).some((a) => a.act === "vp"), "старих записів act:vp нема");
  });
  ```
  (`S` and `t`/`setLang` are already imported/defined in that file; add the imports if `t`/`setLang` are not yet imported there.)

- [ ] **Step 2: FAIL.**

- [ ] **Step 3: implement.** In `app/shell-palette.js` add `import { defaultTemplates, frameDevice, rowSize } from "./viewport.js";` and replace the three `out.push({ id: "vp-desktop" … "vp-mobile" … })` lines with:
  ```js
  /* Шаблони розміру кадру: по записі на кожен (вбудовані зберігають id `vp-*`, власні — `vp-tpl-<id>`). Перелік дає `app.js`
     (у «Макеті» — повний, на полотні — лише ширини, `canvasTemplates`); без нього — три вбудовані типові. Назва — дані користувача,
     тож підпис — `labelKey` + `labelArgs`, а не склеєний рядок. */
  for (const f of s.templates ?? defaultTemplates()) {
    out.push({
      id: f.builtin ? `vp-${f.id}` : `vp-tpl-${f.id}`, group: "gView", labelKey: "vpTplPal",
      labelArgs: [f.name, rowSize(f, s.mode !== "layout", t("vpAuto"))],
      icon: frameDevice(f.w), act: "tpl", val: f.id,
    });
  }
  ```
  (`s` is the state variable used in that function; if the function names it differently, use that name.)

- [ ] **Step 4: PASS the new test; expect the 3 palette golden tests red** (`act:"vp"` → `act:"tpl"`, label changed).

- [ ] **Step 5: regenerate palette goldens deliberately.**
  ```bash
  UPDATE_GOLDEN=1 node --test tests/legacy-golden.test.mjs
  git diff tests/fixtures/legacy-golden/
  ```
  Review: in each `palette-*.json` the only changed entries are the three `vp-*` ones (new `labelKey: "vpTplPal"`, `labelArgs`, `act: "tpl"`); order and every other action unchanged. The `bar-*.html` files must show no diff now (already committed in T9). Then `node --test tests/legacy-golden.test.mjs` is green.

- [ ] **Step 6: mutation proof.** Make the loop push `act: "vp"`: the new unit test is red. Revert.

- [ ] **Step 7: commit (code), then goldens (own commit).**
  ```bash
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(frames): ⌘K — по запису на кожен шаблон («Шаблон: назва · W × H»)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/shell-palette.js tests/shell-palette.test.mjs
  git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(golden): еталони палітри ЛІГА — три записи ширин замінено записами шаблонів (свідомо, шаблони кадру)" -m "Змінились лише vp-desktop/vp-tablet/vp-mobile: act vp → tpl, підпис «Шаблон: назва · W × H»; решта дій і порядок — ті самі." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/fixtures/legacy-golden/palette-behind.json tests/fixtures/legacy-golden/palette-off.json tests/fixtures/legacy-golden/palette-sync-unpublished.json
  ```

---

## T12 — Overview/Flow: persistence and cost wiring

**Files:** modify `app/app.js` only if a gap shows up; tests in `tests/live/overview-viewports.test.mjs` (T13).

The behaviour is already wired: `barState` (canvas list), `BAR_ACTIONS.tpl` (canvas branch), the `canvasW` guard (T7) and the palette (T11). This task is verification plus two explicit guards.

- [ ] **Step 1: unit guard for the canvas guard.** `tests/frames-model.test.mjs` already pins `canvasTemplates`/`activeCanvasId`. Add one more test documenting the stored-width rule:
  ```js
  test("збережена ширина полотна приймається, якщо збігається з шириною будь-якого шаблону (власні теж)", () => {
    const list = canvasTemplates(resolveTemplates({ b: {}, own: [{ id: "t1", name: "iPhone", w: 390, h: 844 }] }));
    const accepts = (stored) => list.some((f) => f.w === stored);
    assert.equal(accepts(390), true);
    assert.equal(accepts(375), true);
    assert.equal(accepts(391), false, "випадкове число не стає шириною полотна");
  });
  ```
  Run `node --test tests/frames-model.test.mjs`: it passes (it documents the rule `app.js` uses).

- [ ] **Step 2: verify the cost behaviour is unchanged.** `bin/shoot.mjs` and `/api/shoot` are untouched. Run the live `autoshoot.test.mjs` and `overview-viewports.test.mjs` files (rewritten in T13) and `canvas.test.mjs`: auto-shoot still fires on a width switch and returns on already-shot widths without a run.

- [ ] **Step 3: commit** the unit test: `test(frames): правило збереженої ширини полотна — збіг із шириною будь-якого шаблону`.

---

## T13 — Live tests: rewrite for the dropdown, plus the scale and runway tests on the real wiring

**Files:** rewrite `tests/live/viewport.test.mjs`; modify `tests/live/shell.test.mjs`, `shell-bar.test.mjs`, `bar-centre.test.mjs`, `shell-palette.test.mjs`, `overview-viewports.test.mjs`, `flow-mode.test.mjs`, `comment-goto.test.mjs`, `figma.test.mjs`. `ext-shell.test.mjs` is NOT touched (the preview keeps its segment): it is the proof that the preview is unchanged.

Find every `input.vpw` and `[data-act="vp"]` user:
```bash
grep -rn 'vpw\|\[data-act="vp"\]' tests/live/*.mjs | grep -v "^tests/live/ext-shell"
```

- [ ] **Step 1: `tests/live/viewport.test.mjs`.** Keep the PAGE fixture, `inner()` helper and the mutation-map header, and update the header text for the new tests. Rewrite the helpers and tests:

  ```js
  import { activeTpl, createTemplate, openVpMenu, pickTemplate, vpBtn } from "./_vp.mjs";

  async function iteration(browser, url, { init } = {}) {
    const page = await browser.newPage({ viewport: VIEW });
    if (init) await page.addInitScript(init);
    await page.goto(`${url}/app/`);
    await vpBtn(page).waitFor();
    await page.waitForFunction(() => {
      const f = document.getElementById("frame");
      return f && f.contentDocument && f.contentDocument.getElementById("box");
    });
    return page;
  }
  ```
  - **A (preset reaches the media query).** As before with `pickTemplate(page, "tablet" | "mobile")`; after Mobile assert `activeTpl === "mobile"` and the frame height is 812 (`document.getElementById("frame").offsetHeight`). Then `createTemplate(page, {name:"Вузький", w:640})`: `(await inner(page)).width === 640`, and exactly one `[aria-current="true"]` row exists when the menu is opened.
  - **B (no reload).** Marker in `contentWindow.__alive`; `pickTemplate` mobile → tablet; `createTemplate` 500; open the menu, ✎ on the active template, W `520`, Enter; then `tplreset`/delete one. The marker survives all of it, and the final width is as set. Mutation (header): append `render()` to `setViewport` → red.
  - **C (the stage does not cover Огляд).** As before, but with the dropdown: from mobile switch to Огляд; the stage's `display` is `none`, the centre element is not in the stage, `vpBtn` exists, and after `openVpMenu` the list has three `[data-act="tpl"]` rows and `[data-act="tpledit"]` count is 0 (replaces the old `segments === 3` / `freeWidthField === false`).
  - **D (a frame wider than the stage is scaled, not scrolled).** Replaces old test D. Page created with `init: () => { localStorage.setItem("dc-viewport", "2000"); localStorage.setItem("dc-viewport-h", ""); }`. Assert: `stage.scrollWidth <= stage.clientWidth`; frame left edge `>= stageLeft + 11` and right edge `<= stageRight − 11` (the 12 px gutter within rounding); `contentWindow.innerWidth === 2000`; `.cv-flabel` text matches `/^2000 × авто · \d+%$/`; the label's computed height equals 24 and `label.scrollWidth <= label.clientWidth`. Mutation: remove `transform` from the gated frame rule → red (overflow).
  - **E (choice survives reload, and the legacy value migrates).**
    - Pick mobile, reload: inner width 375, `activeTpl === "mobile"`, `localStorage["dc-viewport-h"] === "812"`.
    - New page with `init: () => { localStorage.clear(); localStorage.setItem("dc-viewport", "768"); }`: inner width 768, `activeTpl === "tablet"`, `dc-viewport-h === "1024"` (migrated and written back).
    - New page with `dc-viewport = "640"` only: width 640, `activeTpl === ""`, `dc-viewport-h === ""`; open the menu and click "＋ Новий шаблон": the editor opens prefilled with W `640` and H empty.
    - Corrupt `dc-frames` (`"{"`) with `dc-viewport = "375"`: the app boots with three built-ins, no throw (collect `pageerror`).
  - **F (runway).**
    - Fill mode (desktop): `stage.scrollHeight − stage.clientHeight === 100`; `getComputedStyle(stage).paddingBottom === "100px"`.
    - After `stage.scrollTop = stage.scrollHeight`: `frame.bottom <= island.top − 40`. If that fails by a few px, do not change 12/36/40; stop and report (the island tokens arrive with batch 2b).
    - Static: `padding-bottom` is `100px` before and after toggling an island state (`#hud .island` gets class `claude-island--working`) — no jump.
    - With `--ds-h-island:40px; --ds-h-island-chips:44px` set on `:root`: `padding-bottom === "108px"` (the tokens are picked up when they land).
    - Fixed 375 × 812 template: scrolled to the bottom, the frame bottom is also `<= island.top − 40`.
    Mutation: remove `padding-bottom` from the gated stage rule → the range is 0, red.
  - **G (the preview shell is unchanged).** Nothing here; covered by the unmodified `ext-shell.test.mjs` (T15).

- [ ] **Step 2: other live files.** Mechanical replacements; keep every assertion's intent.
  - `overview-viewports.test.mjs`: `switchTo(page, preset)` becomes `await pickTemplate(page, preset)`; the two direct `.locator('[data-act="vp"][data-val="mobile"|"tablet"]').click()` calls become `pickTemplate`. Update the comment that says "сегмент" to "дропдаун".
  - `flow-mode.test.mjs` (≈1722, ≈1738) and `comment-goto.test.mjs` (≈61), `figma.test.mjs` (≈136): `page.locator(…data-act="vp"…).click()` becomes `await pickTemplate(page, "<id>")`. Import `pickTemplate` from `./_vp.mjs`.
  - `shell-palette.test.mjs` (≈171, ≈192): replace `page.locator('#bar [data-act="vp"][data-val="tablet"]').getAttribute("aria-pressed")` with `activeTpl(page)`, expecting `""`/`"desktop"` before and `"tablet"` after (note: initial `activeTpl` is `desktop`, so the "before" assertion is `notEqual(…, "tablet")`). The palette query `планшет` still yields exactly one `.pal-it`.
  - `shell.test.mjs` test 5: replace "рівно один із двох (.view-extra / .view-more)" with: "контрол шаблонів видимий на кожній комбінації мова × режим × ширина" — assert `#bar .vp-dd > .ctl` is visible (`offsetParent !== null`, `width >= 28`), `.view-extra` does not exist anywhere, and `.view-more` is visible only when `.exp-extra`'s container query hides it (flow with export); in Макет/Огляд `.view-more` does not exist. Update the header entry 5 and entry 4's mention of `vp`/`view-extra`. Mutation: add `view-extra` to `.vp-dd` in `shell-bar.js` → red at 1024.
  - `shell-bar.test.mjs`: the test "керування виглядом переїжджає у «⋯», а не зникає" becomes "контрол шаблонів видимий і живий на 1440 і на 1024, «⋯» нема": at 1440 and 1024 `vpBtn` is visible, `#bar .view-more` count 0 in Макет; click opens `.dd--tpl` and it has at least 3 `[data-act="tpl"]`. Remove the stale `vpw` comments (lines ≈75–88 and the `INPUT` skip comment, ≈212). The loop that presses every control now includes `[data-dd="vp"]` (it opens the menu): keep it, and add the menu rows to `DANGEROUS`-free coverage by also clicking `[data-act="tpl"][data-val="mobile"]` once after the loop.
  - `bar-centre.test.mjs`: the selector `#bar [data-seg="vp"] .ico` still matches (the host carries `data-seg="vp"`); no change expected. Re-run; if the 14 px icon check trips on the caret, the caret is 14 px by design (`ico("chevdown", 14)`), so the check `< 14` stays valid.

- [ ] **Step 3: run every touched live file, one per command** (command from the rules). Expected: all pass.

- [ ] **Step 4: mutation proofs** (each: break, see the named subtest red, revert):
  - `setViewport` + `render()` → viewport B red.
  - `transform:scale(...)` removed from the gated rule → viewport D red and `frame-scale` A red.
  - `padding-bottom` removed → viewport F red.
  - `vp-dd` gets `view-extra` → `shell` 5 and `shell-bar` "переїжджає" red at 1024.
  - `migration` branch removed in `readActiveSize` → viewport E red.

- [ ] **Step 5: commit.** `test(frames): живі тести під дропдаун шаблонів — масштаб, злітна смуга, міграція, «Огляд»; viewport/shell/bar/palette/overview/flow/figma/comment-goto`. Paths: all files touched in this task (list them explicitly).

---

## T14 — UI polish (the "crooked UI" remark), with concrete criteria and screenshots

**Files:** modify `app/styles.css`, `app/shell-bar.js` if a criterion fails; create `tests/live/frames-polish.test.mjs` (`PORT_BASE = 64700`).

The polish criteria are executable. Write the test first; whatever fails is what is "crooked". The fixture is `taskFixture({html: PAGE})`; the page is `1440 × 900` for P1–P6 and re-run at `1100 × 800` for P1, P4, P5.

- [ ] **Step 1: write the failing criteria as live subtests.** Create an own template `Мій шаблон` (24-char name variant: `ДвадцятьЧотириСимволиЮа`), open the menu, and measure in the page with `getBoundingClientRect` (centre = `top + height/2`):

  | # | Criterion | Assertion |
  |---|---|---|
  | P1 | Menu rows align on the `.dd` grid (icon column, text column) | In every `.tpl-row .dd-item`: icon `left` equal across rows (±0.5), `.dd-t` `left` equal across rows (±0.5). With the editor open: the editor's icon `left` equals the row icon `left` (±0.5) and its name input `left` equals the row `.dd-t` `left` (±1), so fields align with the row text. The menu head's `left` text inset equals the row padding (10 px) |
  | P2 | Editor fields use the existing input style and height | `getComputedStyle` of `.tpl-in` vs the shared tokens: `height` equals `getComputedStyle(documentElement).getPropertyValue("--h-sm")` (28 px); `border-radius`, `border-top-color`, `background-color`, `font-size` equal those of a probe element with class `it-ren-in` appended to `#bar` for the measurement; W and H are the same width (64) and the same height as the name input |
  | P3 | "Скинути" and ✕ are quiet and on the same baseline | In the built-in editor: "Скинути" centre-y equals the W input centre-y (±1) and it has no border and a transparent background at rest. In an own row: ✎ and ✕ centre-y equal the row main button centre-y (±1) and their `opacity` is 0 when the row is neither hovered, focused nor active, 1 on hover and on focus-within |
  | P4 | The frame label is never clipped or covered | At 1440 and 1100 with a long name (24 chars) and a scaled frame (W 2000): label `scrollWidth <= clientWidth` or `text-overflow: ellipsis` applies; label rect is inside the stage rect; frame top equals label bottom (±0.5); the label height is 24 |
  | P5 | The label never sits above an open menu | With the menu open at both viewports, if the label rect intersects the menu rect, `document.elementFromPoint` at the centre of the intersection is inside `.dd--tpl` (the opaque menu wins); the label has `pointer-events: none` |
  | P6 | Keyboard focus order | Starting on the trigger, `Tab` visits, in order: `tpl:desktop`, `tpledit:desktop`, `tpl:tablet`, `tpledit:tablet`, `tpl:mobile`, `tpledit:mobile`, `tpl:t1`, `tpledit:t1`, `tpldel:t1`, `tplnew`. Each focused `.it-more` is visible (`opacity` 1) while focused. In the editor: `name → w → h → tplreset` (built-in) and `name → w → h` (own). Esc in the editor returns focus to that row's ✎; a second Esc closes the menu and focuses the trigger; Enter on the name field saves |
  | P7 | No overflow of the menu | `.dd--tpl` is fully inside the viewport (`left >= 0`, `right <= innerWidth`, `bottom <= innerHeight`) at 1100 × 800 with the editor open, or scrolls internally (`max-height` from `.dd`) |

  Screenshots for the owner (not committed): the test writes PNGs only when `FRAMES_SHOTS` is set to a writable directory: `FRAMES_SHOTS=<dir> node --test …` (the lock command with the env var added). Capture, at `1440 × 900` and `1100 × 800` each: (1) menu closed with the Мобайл frame, (2) menu open, (3) editor open on a built-in with an error shown, (4) scaled wide frame with the `NN%` label, (5) fill mode scrolled to the bottom showing the runway above the island. `page.screenshot({ path: path.join(process.env.FRAMES_SHOTS, "<n>-<w>x<h>.png") })` guarded by `if (process.env.FRAMES_SHOTS)`.

- [ ] **Step 2: run, expect failures; fix the CSS/markup until green.** Likely fixes (apply only what a failing assertion points at, tokens only):
  - Row actions: if ✎/✕ overflow the row padding, adjust `.tpl-row>.dd-item{padding-right}` (it is `2·--h-sm + 14`).
  - Editor icon offset: `.tpl-ed>.ico{margin-top}` must centre the icon on the name input (28 − 16)/2 = 6.
  - "Скинути" baseline: `.tpl-sz{align-items:center}` and `.tpl-btn{height:var(--h-xs)}` (24) inside a 28 px row.
  - Label: `.cv-flabel` already has ellipsis; if it overlaps the menu opaque-ness is from `.dd{background:var(--s1)}`: do not add z-index tricks; the bar's `--z-bar` already stacks above the stage.
  - Do not introduce literals for font-size, radius, shadow, colour, duration or z-index: `node --test tests/ds-ratchet.test.mjs` must stay green with no snapshot change.

- [ ] **Step 3: PASS** `frames-polish.test.mjs`; run `ds-ratchet`, `css-guards`, `frames-css`.

- [ ] **Step 4: mutation proofs.** Change `.tpl-ed` `column-gap` from 9px to 12px: P1 red. Change `.tpl-ed>.ico{margin-top}` to 0: P1 red. Remove `.tpl-acts .it-more{position:static}`: P3 red. Remove `pointer-events:none` from `.cv-flabel`: P5 red. Revert all.

- [ ] **Step 5: commit.** `fix(frames): вирівнювання меню «Шаблони» — сітка .dd, поля як .it-ren-in, «Скинути»/✕ на одній лінії, підпис кадру не обрізається; жива перевірка геометрії й порядку фокусу`. Hand the screenshot directory (outside the repo) to the controller for owner review.

---

## T15 — Full verification and hand-over

- [ ] **Unit:** `node --test tests/*.test.mjs` and `node --test commenter/test/*.test.mjs` and `node tests/inspector-core.test.mjs`. Expected: all green, no snapshot or golden changes pending (`git status` clean).
- [ ] **Live, one file per command** (the lock command), all green: `viewport`, `frames-menu`, `frame-scale`, `frames-polish`, `shell`, `shell-bar`, `shell-palette`, `bar-centre`, `bar-narrow`, `overview-viewports`, `autoshoot`, `canvas`, `flow-mode`, `comment-goto`, `figma`, `pin-tools`, `commenter-host`, `inspector`, `inspector-panel`, `frame-nav-commenter`, `frame-links`, `preview-inspector`, `preview-comments`, **`ext-shell`** (proof the public preview is unchanged: its width-switch test must pass untouched).
- [ ] **Python:** `python3 -B -m unittest discover -s tests` (about 21 minutes), once.
- [ ] **Preview shell proof.** `git diff 230f7c0 -- app/ext-shell.js app/ext-bar.js app/serve.py bin commenter CHANGELOG.md VERSION` is empty.
- [ ] **Public-repo hygiene.** `grep -rn "/Users/\|/home/" app tests docs/superpowers/plans/2026-12-01-frame-templates.md` shows nothing new; no names in code or docs.
- [ ] **Controller checklist.** Branch tip is green; five bar goldens, three palette goldens and the ratchet each have their own commit with a reason; screenshots delivered out of band; CHANGELOG and VERSION are the controller's at release.

---

## Out of scope

- **Public preview shell** `app/ext-bar.js` (its own `vp` segment) and `app/ext-shell.js`: unchanged by design (D-11). They keep three presets and `--cv-vpw`. If the owner later wants templates in the preview, that is a separate feature (it needs the template store shipped to a public, per-viewer context).
- Cross-tab sync of `dc-frames` (`storage` event); import/export of templates; per-page or per-task templates.
- Delete confirmation for ✕ (cheap to recreate); a rotate/swap W↔H button; device pixel ratio or touch emulation.
- Keyboard shortcuts for templates (⌘K only); roving ArrowUp/Down inside the menu (Tab order is specified and tested).
- Any change to `bin/shoot.mjs`, `app/serve.py`, the commenter bundle, `CHANGELOG`, `VERSION`.
- Island/chips design-system tokens (`--ds-h-island*`): batch 2b; the fallbacks stay.
- Adding new own widths from the Overview menu (own templates are created in Макет only, because each Overview width is a set of shots).

## Open questions

1. **Overview built-ins and edited widths (decision needed).** Overview uses the same list, so editing a built-in's width (say Мобайл 375 → 390) moves Overview to 390 and needs fresh shots; the old `@375` shots stay on disk unused. Should Overview's three built-ins stay pinned to 1280 / 768 / 375 regardless of edits, with only own templates adding widths? The plan follows the owner's "same list" literally.
2. **Fill mode shows two vertical scrollbars on systems with classic scrollbars** (stage scroll over the runway, plus the page's own scroll inside the iframe). This is the approved prototype behaviour and the spec ("fill mode gets the same runway"); the alternative is shortening the fill frame by the runway (no stage scroll, but the frame is 100 px shorter than today). Keep as approved unless the owner says otherwise after seeing the screenshots.
3. **The runway total (100 px) against the real island.** The numbers 36 + 40 + 2·12 are the owner's; the T6/T13 assertion checks the frame bottom against the real island top minus the 40 px chips row. If the real island is taller than 36 px, the assertion fails by a few px; the plan says to report it rather than change the numbers, since the real heights arrive with batch 2b.

---

## Self-check (done by the author)

- Spec coverage:
  1. Top bar: no W × H numbers, one `.ctl` with device icon and chevron, tooltip "name · W × H" — T8.
  2. Menu: built-ins, own templates with ✕, ✎ inline editor, "＋ Новий шаблон", limits, no nested buttons — T2, T8, T10, T14.
  3. Storage and migration — T2, T3, T7, T13 E.
  4. ⌘K — T11.
  5. Frame, label, scale, no iframe reload — T4, T5, T7, T13.
  6. Runway with fallbacks and static behaviour — T5, T13 F.
  7. Overview decision (D-10) — T3, T8, T12, T13.
  8. Preview shell stated out of scope and proven unchanged — D-11, T15.
- Traps:
  - goldens and ratchet in own commits — T9, T11;
  - `input.vpw` live tests rewritten — T13;
  - scaled-geometry audit first, with a recorded rule — T6;
  - no reload — T7 guard B;
  - the dropdown visible at all widths — T8, T13 M8;
  - static runway — T5, T13 F.
- One thing found beyond the brief: `styles.css` is shared with the public preview, so every new rule is gated by `body.dc-tpl` and guarded by `tests/frames-css.test.mjs`.

### Critical Files for Implementation
- app/viewport.js
- app/app.js
- app/shell-bar.js
- app/bar-model.js
- app/styles.css