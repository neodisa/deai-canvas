# Agent Mode, Stage A3: UI (chat, composer, ways, runtime row, asks) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make «Тут» visible and usable: the panel head with the ways «Тут / Зовні», the runtime row, the chat (messages, tool lines, permission and question cards, turn summaries), the docked composer with menus built from the adapter's own config options, the queue row, the pin batch counter, the background-ask toast and tab dot, Ukrainian and English strings, live tests against the fake agent, and the 0.44.0 release gate with the hand checklist against the real adapter.

**Architecture:** Browser ES modules, no build step, no new dependency. Everything that can be pure is pure and tested with `node --test`: `agent-chat-model.js` (event stream to rows), `agent-render.js` (agent text to safe HTML), `agent-client.js` (UI token, one retry after `ui-token`, SSE), `agent-views.js` (HTML strings from the design-system builders), `agent-mode.js` (the controller: state, actions, no DOM). `app.js` only mounts the controller output into the existing agent panel and forwards clicks. The agent's output is untrusted text: it reaches the DOM only through `esc` or `renderText`, never as markup.

**Tech Stack:** Vanilla JS modules, `node --test`, Playwright (already a dev dependency) for the live suite, the existing design-system builders (`ds-button`, `ds-menu`, `ds-segment`) and tokens. No new npm dependency.

**Source of truth:** `docs/superpowers/specs/2026-12-07-agent-mode-design.md`, sections A7, A9, A10 and the UI parts of A5/A6/A8a. **Requires:** plans A1 and A2 merged on the branch. Out of scope (stage B, one line each): the island card and Dock badge for asks, the `Origin 403` backlog item, the reply-pin chip.

**Honesty note for the executor.** Tasks 1–6 are validated: their code and tests were run green and every mutation row of Appendix A was run killed on a copy of the repository. Tasks 7–9 (`app.js` wiring, the background asks, the live tests) could NOT be run by the plan author, because they need a browser and the real `app.js` structure: they give exact anchors found in the real file and the code to add, but the executor must expect small adaptations and must treat the live tests of Task 9 as the proof.

---

## Shared rules (all three stage A plans)

1. **Branch and tree.** Work on `feat/agent-mode` (based on 0.43.1) in its worktree. All paths below are repo-relative. This repository is PUBLIC: never write an absolute local path, a user name, a host name or an email address into code, tests, fixtures, comments or commit messages.
2. **Commit form (exact).** Only your own paths, never `git add -A` or `git add .`, never `git stash`, never push. A new file needs `git add -- <path>` first. The message ends with the trailer, given as a second `-m`:
   `git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "…" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- <paths>`
3. **Strictness: FULL.** Every guard, policy check and limit gets a mutation step: a one-fragment mutation (table in this plan's Appendix A, run with `python3 -B`) must turn a named test red. The mutation script lives OUTSIDE the repo (`$MUT`). A surviving mutation means a missing test, never a weaker mutation.
4. **Dedicated reviewer.** Tasks marked **Dedicated reviewer: yes** touch processes, permissions, the token guard, SSE, the slot queue or the background-shell reaping. After the commit of such a task a second agent reviews that task's diff alone, and the plan does not move on until the findings are fixed.
5. **Test isolation.** Tests never touch ports 8765 or 4317, the real `~/.deai`, `~/.claude` settings, `~/deai-*`, `~/Liga` or `~/.gitconfig`. They use temp dirs, a throwaway `HOME` and `DEAI_HOME` (the `ptest` helper of Task 0), no network, no real `claude`, no real adapter. Run Python tests with `python3 -B` (a stale `.pyc` hides a mutation).
6. **Language.** Plans and specs in English. Code comments in Ukrainian, like the rest of `app/`. UI strings (plan A3) go through `t()` in `app/i18n.js`.
7. **Reference recordings.** The controller provides the path to the step-0 recordings of the real adapter for reference. They are read-only guidance for the shapes in spec §4a. Never copy a recording into the repo.

## File map (plan A3)

| File | Responsibility |
|---|---|
| `app/agent-chat-model.js` | Pure: event stream to rows, open asks, queue/result keys, `canSend`, `notWaiting`, `asksByTask` |
| `app/agent-render.js` | Pure: agent text to safe HTML (escape first, then fenced blocks, inline code, `**bold**`, links as text) |
| `app/agent-client.js` | Pure (injected `fetch`/`EventSource`): UI token header, one retry after `ui-token`, task and machine URLs, SSE with token in the query |
| `app/agent-views.js` | Pure: runtime row, ways segment, config menus, composer, queue row, permission and question cards, messages |
| `app/agent-mode.js` | Pure controller: state, actions to routes, SSE events to the chat model, `html()` |
| `app/agent-mode.css` | Token-only styles for the markup above |
| `app/i18n.js` (modify) | `agm*` keys, uk and en |
| `app/index.html` (modify) | Link `agent-mode.css` after `styles.css` |
| `app/app.js` (modify) | Mount point in the agent panel, delegated clicks, way tabs, asks polling, tab dots, toast |
| `app/app-settings-view.js` (modify) | The runtime row in the settings |
| `tests/agent-*.test.mjs` | One node test file per module (+ the css guard) |
| `tests/live/agent-mode.test.mjs` | Live: one turn, a permission card, a question, the queue, the ways, the token reload |
| `package.json`, `CHANGELOG.md`, `app/whats-new.json`, `README.md` (modify) | Release |

---

## Tasks


### Task 0: Pre-flight

**Files:**
- Check: `git, previous plan merged, full baseline`
- Out of repo: `$MUT/mutate.py (Appendix A)`

- [ ] **Step 1: Confirm branch, clean tree, the previous plan is in**

```bash
git rev-parse --abbrev-ref HEAD
git status --porcelain
grep '"version"' package.json
BASE="$(git rev-parse HEAD)"; echo "$BASE"
```

Expected: `feat/agent-mode`; empty status (untracked files outside your plan are fine, tracked changes are not); `"version": "0.43.1"` (the release task of plan A3 bumps it); a commit SHA, kept as `$BASE` for the hygiene scan of the gate. Plans A1 and A2 must already be committed: `ls app/agent_hub.py app/agent_routes.py tests/test_agent_http.py` lists all three.

- [ ] **Step 2: Baseline: the whole suite is green BEFORE any change**

```bash
python3 -B -m unittest discover -s tests 2>&1 | tail -4
python3 -B -m unittest discover -s bin -p 'test_*.py' 2>&1 | tail -3
python3 -B -m unittest discover -s app -p 'test_*.py' 2>&1 | tail -3
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: every Python run ends with `OK`; node shows `# fail 0`. Write the counts down. A red baseline stops the plan: report it to the controller.

- [ ] **Step 3: Node tests are green before any change**

```bash
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail 0`. Note `# tests` as the node baseline.

- [ ] **Step 4: Create the mutation script outside the repo**

Copy the script of **Appendix A** to a directory outside the repository:

```bash
MUT="$(mktemp -d)"
# write Appendix A to "$MUT/mutate.py"
python3 -B -c "import ast,sys; ast.parse(open(sys.argv[1]).read())" "$MUT/mutate.py" && echo syntax-ok
```

Expected: `syntax-ok`.

- [ ] **Step 5: Define the isolated test helper (re-define it in every new shell)**

```bash
ptest() { HOME="$(mktemp -d)" DEAI_HOME="$(mktemp -d)" python3 -B -m unittest "$@"; }
```

Every `ptest tests.test_x` below runs with a throwaway `HOME` and `DEAI_HOME`.


### Task 1: Chat model and safe text renderer

The chat model turns the server event stream (spec A6: `user`, `text`, `thought`, `tool`, `permission`, `ask`, `*.done`, `turn`, `state`, `error`, `config`, `usage`, `title`, `silent`, `reset`) into plain rows. It holds no UI strings, only keys. The renderer is the only way agent text becomes markup: it escapes EVERYTHING first, then re-introduces a tiny safe subset. A link never becomes an anchor (an agent must not plant a clickable link in the canvas); it is shown as `label (url)`.

**Files:**
- Create: `app/agent-chat-model.js`
- Create: `app/agent-render.js`
- Test: `tests/agent-chat-model.test.mjs`
- Test: `tests/agent-render.test.mjs`

- [ ] **Step 1: Write the failing chat-model test**

Create `tests/agent-chat-model.test.mjs`:

```javascript
// Модель чату агента: злиття шматків, картки інструментів, запити, підсумки ходу.
import assert from "node:assert/strict";
import test from "node:test";
import { newChat, applyEvent, openAsks, queueKey, resultKey, resultCounts, canSend, notWaiting, asksByTask } from "../app/agent-chat-model.js";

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
  const c = run([{ type: "tool", id: "x", kind: "read", title: "Read", status: "pending" }, { type: "tool", id: "x", kind: "read", title: "Read a", status: "completed" }]);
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

test("done без картки не падає", () => {
  assert.doesNotThrow(() => run([{ type: "ask.done", request: "nope" }]));
});

test("кінець ходу несе результати; start відкриває хід", () => {
  const c = run([{ type: "turn", phase: "start" }]);
  assert.equal(c.turnOpen, true);
  applyEvent(c, { type: "turn", phase: "end", state: "partial", results: { "c-1": "done", "c-2": "back" } });
  assert.equal(c.turnOpen, false);
  assert.deepEqual(resultCounts(c.rows.at(-1).results), { done: 1, question: 0, back: 1, deleted: 0 });
});

test("reset чистить усе, state і config запамʼятовуються", () => {
  const c = run([{ type: "text", id: "m", text: "x" }, { type: "state", state: "running" }, { type: "config", options: [{ id: "model" }], held: { model: "opus" } }]);
  assert.equal(c.state, "running");
  assert.equal(c.config.held.model, "opus");
  applyEvent(c, { type: "reset" });
  assert.equal(c.rows.length, 0);
  assert.equal(c.state, "closed");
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

test("результати пінів мають свої ключі", () => {
  assert.equal(resultKey("back"), "agmResBack");
  assert.equal(resultKey("x"), null);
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
```

- [ ] **Step 2: Write the failing renderer test**

Create `tests/agent-render.test.mjs`:

````javascript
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
  assert.equal(renderText("a\nb\n\nc"), '<p class="agm-p">a<br>b</p><p class="agm-p">c</p>');
});

test("маркований і нумерований списки", () => {
  assert.equal(renderText("- one\n- two"), '<ul class="agm-list"><li>one</li><li>two</li></ul>');
  assert.equal(renderText("1. one\n2) two"), '<ol class="agm-list"><li>one</li><li>two</li></ol>');
});

test("змішаний блок із дефісами й рядком без дефіса — абзац, не список", () => {
  assert.match(renderText("- one\ntwo"), /^<p class="agm-p">/);
});

test("рядковий код екранується і не розбирається далі", () => {
  assert.equal(renderText("use `<b>x</b>` now"), '<p class="agm-p">use <code class="agm-code">&lt;b&gt;x&lt;/b&gt;</code> now</p>');
});

test("блок коду зберігає вміст і не розбирає розмітку всередині", () => {
  assert.equal(renderText("```js\nlet a = '<i>';\n```"), `<pre class="agm-pre"><code>let a = '&lt;i&gt;';</code></pre>`);
});

test("посилання — лише текстом: ні <a>, ні href", () => {
  const out = renderText("see [docs](https://example.com/x?a=1&b=2) now");
  assert.equal(out, '<p class="agm-p">see docs (https://example.com/x?a=1&amp;b=2) now</p>');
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
  assert.match(out, /^<p class="agm-p">before<\/p><pre/);
  assert.match(out, /<\/pre><p class="agm-p">after<\/p>$/);
});
````

- [ ] **Step 3: Run them and watch them fail**

Run:

```bash
node --test tests/agent-chat-model.test.mjs tests/agent-render.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|Cannot find"
```

Expected: `Cannot find module` for both modules, `# fail 2`.

- [ ] **Step 4: Implement the chat model**

Create `app/agent-chat-model.js`:

```javascript
// Модель чату агента: потік подій сервера → список рядків для розмітки. Чиста: ні DOM, ні мережі. Рядків UI тут нема (лише ключі для `t()`).
// Події: text|thought{id,text} · user{text,turn?,replay?} · tool{id,kind,title,status,fold,tail} · permission|ask{request,…} · permission.done|ask.done{request}
//       · turn{phase:'start'|'end'} · state{state} · error{kind,text} · config{options,held} · usage · title · silent · reset.
const arr = (x) => (Array.isArray(x) ? x : []);

export const newChat = () => ({ rows: [], byId: new Map(), state: "closed", usage: null, config: null, title: "", open: new Set(), turnOpen: false });

/** Накопичити подію в стані чату (мутує й повертає `chat`). `reset` — чистий аркуш: клієнт відстав за кільце й перечитує потік із нуля. */
export function applyEvent(chat, ev) {
  if (!ev || typeof ev !== "object") return chat;
  const push = (row) => { chat.rows.push(row); return row; };
  switch (ev.type) {
    case "reset": return Object.assign(chat, newChat());
    case "user": push({ kind: "user", text: String(ev.text || ""), pins: arr(ev.pins), replay: !!ev.replay }); break;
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
    case "permission": case "ask": chat.byId.set(ev.type + ":" + ev.request, push(Object.assign({ kind: ev.type, answered: null }, ev))); break;
    case "permission.done": case "ask.done": {
      const row = chat.byId.get(ev.type.split(".")[0] + ":" + ev.request);
      if (row) row.answered = ev.outcome || "done";
      break;
    }
    case "turn": chat.turnOpen = ev.phase === "start"; if (ev.phase === "end") push({ kind: "turnEnd", state: ev.state || null, error: ev.error || null, cancelled: !!ev.cancelled, results: ev.results || {} }); break;
    case "state": chat.state = String(ev.state || ""); break;
    case "error": push({ kind: "error", errKind: String(ev.kind || ""), text: String(ev.text || "") }); break;
    case "config": chat.config = { options: arr(ev.options), held: ev.held || {} }; break;
    case "usage": chat.usage = { used: ev.used, size: ev.size, rate: ev.rate || null }; break;
    case "title": chat.title = String(ev.title || ""); break;
    case "silent": push({ kind: "silent", minutes: ev.minutes | 0 }); break;
    default: break;
  }
  return chat;
}

/** Відкриті запити до дизайнера в цьому чаті (картки без відповіді). */
export const openAsks = (chat) => chat.rows.filter((r) => (r.kind === "permission" || r.kind === "ask") && r.answered === null);

/** Ключ підпису рядка черги: чому хід ще не стартував. */
export const queueKey = (turn) => (!turn || turn.state !== "queued" ? null : turn.reason === "task" ? "agmQueueTask" : "agmQueueSlot");

/** Ключ підпису результату піна (`done|question|back|deleted`). */
export const resultKey = (r) => ({ done: "agmResDone", question: "agmResQuestion", back: "agmResBack", deleted: "agmResDeleted" })[r] || null;

/** Підсумок ходу для рядка під чатом: скільки пінів у якому результаті. */
export function resultCounts(results) {
  const out = { done: 0, question: 0, back: 0, deleted: 0 };
  for (const v of Object.values(results || {})) if (v in out) out[v] += 1;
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
```

- [ ] **Step 5: Implement the renderer**

Create `app/agent-render.js`:

````javascript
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
    out += links(raw.slice(i, tick)) + `<code class="agm-code">${esc(raw.slice(tick + 1, end))}</code>`;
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
  return `<pre class="agm-pre"><code>${esc(m ? m[1] : block.replace(/^```|```$/g, ""))}</code></pre>`;
}

function paragraphs(md) {
  return md.split(/\n{2,}/).map((chunk) => {
    const lines = chunk.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) return "";
    const bullet = lines.every((l) => /^\s*[-*]\s+\S/.test(l));
    const numbered = lines.every((l) => /^\s*\d+[.)]\s+\S/.test(l));
    if (bullet || numbered) {
      const tag = bullet ? "ul" : "ol";
      return `<${tag} class="agm-list">` + lines.map((l) => `<li>${inline(l.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ""))}</li>`).join("") + `</${tag}>`;
    }
    return `<p class="agm-p">${lines.map(inline).join("<br>")}</p>`;
  }).join("");
}
````

- [ ] **Step 6: Run them green**

Run:

```bash
node --test tests/agent-chat-model.test.mjs tests/agent-render.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 24`, `# pass 24`, `# fail 0`.

- [ ] **Step 7: Mutation proof (escaping, anchors, the model rules)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" render-text-unescaped render-inline-code-unescaped render-link-becomes-anchor render-block-unescaped ui-text-not-merged ui-tool-duplicates ui-ask-never-closes ui-send-ignores-runtime ui-batch-pin-counts-waiting
```

Expected: every line starts with `killed`:

```text
killed      render-text-unescaped
killed      render-inline-code-unescaped
killed      render-link-becomes-anchor
killed      render-block-unescaped
killed      ui-text-not-merged
killed      ui-tool-duplicates
killed      ui-ask-never-closes
killed      ui-send-ignores-runtime
killed      ui-batch-pin-counts-waiting
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. The runner gives every mutation a throwaway `HOME` and `DEAI_HOME` and ends with an orphan check: an `ORPHAN` line is a process a mutated run left alive; kill it by PID (never by pattern) and fix the test that let it live. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 8: Commit**

```bash
git add -- app/agent-chat-model.js app/agent-render.js tests/agent-chat-model.test.mjs tests/agent-render.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): chat model and safe text renderer" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-chat-model.js app/agent-render.js tests/agent-chat-model.test.mjs tests/agent-render.test.mjs
```


### Task 2: Client: UI token, one retry, SSE

> **Dedicated reviewer: yes** (UI-token handling and SSE URL). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

Every request carries `X-Deai-UI`. A `403 ui-token` means the canvas was restarted (a new token lives in a fresh `/app/` shell; the service worker never caches the network): the client re-reads the token through the injected `reloadToken` and retries ONCE, never in a loop. `EventSource` cannot set headers, so the stream URL carries `chat` and `token` in the query. Task routes use `/t/<task>/api/agent/…`, machine routes `/api/agent/…`.

**Files:**
- Create: `app/agent-client.js`
- Test: `tests/agent-client.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `tests/agent-client.test.mjs`:

```javascript
// Клієнт режиму агента: токен у заголовку, одне повторення після `ui-token`, шляхи задачі й машини, потік SSE.
import assert from "node:assert/strict";
import test from "node:test";
import { createClient, tokenFromHTML, AgentError } from "../app/agent-client.js";

const reply = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

function rig(responses, token = "tok-1") {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url, init }); return responses.shift(); };
  let reloads = 0;
  const client = createClient({ fetchFn, EventSourceCtor: FakeES, readToken: () => token, reloadToken: async () => { reloads += 1; return "tok-2"; } });
  return { client, calls, reloads: () => reloads };
}

class FakeES {
  static last = null;
  constructor(url) { this.url = url; this.handlers = {}; this.closed = false; FakeES.last = this; }
  addEventListener(t, f) { this.handlers[t] = f; }
  close() { this.closed = true; }
}

test("токен береться з мета-тега оболонки", () => {
  assert.equal(tokenFromHTML('<head><meta name="deai-ui" content="abc_123-x"></head>'), "abc_123-x");
  assert.equal(tokenFromHTML("<head></head>"), null);
  assert.equal(tokenFromHTML(undefined), null);
});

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

test("ui-token: токен перечитується один раз і запит повторюється з новим", async () => {
  const { client, calls, reloads } = rig([reply(403, { ok: false, error: "ui-token" }), reply(200, { ok: true, v: 1 })]);
  const d = await client.machineGet("runtime");
  assert.equal(d.v, 1);
  assert.equal(reloads(), 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].init.headers["X-Deai-UI"], "tok-2");
});

test("ui-token двічі поспіль — помилка, а не нескінченне повторення", async () => {
  const { client, calls } = rig([reply(403, { ok: false, error: "ui-token" }), reply(403, { ok: false, error: "ui-token" })]);
  await assert.rejects(() => client.machineGet("runtime"), (e) => e instanceof AgentError && e.code === "ui-token");
  assert.equal(calls.length, 2);
});

test("чужа відмова (foreign-origin) не повторюється", async () => {
  const { client, calls, reloads } = rig([reply(403, { ok: false, error: "foreign-origin" })]);
  await assert.rejects(() => client.machineGet("runtime"), (e) => e.status === 403 && e.code === "foreign-origin");
  assert.equal(calls.length, 1);
  assert.equal(reloads(), 0);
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
  es.handlers.text({ data: "{зіпсовано" });                      // не падає
  assert.deepEqual(got.map((e) => e.type), ["text", "reset"]);
  close();
  assert.equal(es.closed, true);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
node --test tests/agent-client.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|Cannot find"
```

Expected: `Cannot find module`, `# fail 1`.

- [ ] **Step 3: Implement the client**

Create `app/agent-client.js`:

```javascript
// Клієнт режиму агента: запити з токеном UI, одне повторення після `ui-token` (рестарт канваса міняє токен, а service worker мережу не кешує),
// маршрути задачі `/t/<задача>/api/agent/…` і SSE через `EventSource` (заголовків він не вміє — токен іде в рядку запиту).
// Чистий: `fetch`, `EventSource` і джерело токена приходять ззовні (`createClient`), тому ні DOM, ні мережі на імпорті.
export const TOKEN_RE = /<meta\s+name="deai-ui"\s+content="([^"]+)"/;

/** Токен із HTML оболонки `/app/` чи `null`. */
export const tokenFromHTML = (html) => (TOKEN_RE.exec(String(html || "")) || [null, null])[1];

export class AgentError extends Error {
  constructor(status, code, body) { super(code || `http-${status}`); this.status = status; this.code = code || null; this.body = body || null; }
}

export function createClient({ fetchFn, EventSourceCtor, readToken, reloadToken }) {
  let token = readToken();

  async function once(method, url, body) {
    const headers = { "X-Deai-UI": token || "" };
    if (method === "POST") headers["Content-Type"] = "application/json";
    const res = await fetchFn(url, { method, headers, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { res, data };
  }

  async function call(method, url, body) {
    let { res, data } = await once(method, url, body);
    if (res.status === 403 && data && data.error === "ui-token") {
      token = (await reloadToken()) || token;                    // канвас перезапустили: новий токен лежить у свіжій оболонці
      ({ res, data } = await once(method, url, body));
    }
    if (!res.ok || (data && data.ok === false)) throw new AgentError(res.status, data && data.error, data);
    return data;
  }

  const taskUrl = (task, path) => `/t/${encodeURIComponent(task)}/api/agent/${path}`;
  const machineUrl = (path) => `/api/agent/${path}`;

  return {
    taskGet: (task, path) => call("GET", taskUrl(task, path)),
    taskPost: (task, path, body) => call("POST", taskUrl(task, path), body),
    machineGet: (path) => call("GET", machineUrl(path)),
    machinePost: (path, body) => call("POST", machineUrl(path), body),
    /** Потік подій чату. `onEvent(ev)` на кожну подію, `reset` — клієнт відстав за кільце: перечитати стан. → `close()`. */
    stream(task, chat, onEvent) {
      const q = `chat=${encodeURIComponent(chat)}&token=${encodeURIComponent(token || "")}`;
      const es = new EventSourceCtor(`${taskUrl(task, "events")}?${q}`);
      const types = ["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "config", "usage", "title", "commands", "plan", "silent", "closed", "reset"];
      for (const type of types) {
        es.addEventListener(type, (m) => { try { onEvent(JSON.parse(m.data)); } catch { /* зіпсований кадр не валить потік */ } });
      }
      return () => es.close();
    },
    token: () => token,
  };
}
```

- [ ] **Step 4: Run it green**

Run:

```bash
node --test tests/agent-client.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 8`, `# fail 0`.

- [ ] **Step 5: Mutation proof (token header, the single retry, the stream token)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" client-token-not-sent client-retries-forever client-never-retries client-stream-no-token
```

Expected: every line starts with `killed`:

```text
killed      client-token-not-sent
killed      client-retries-forever
killed      client-never-retries
killed      client-stream-no-token
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. The runner gives every mutation a throwaway `HOME` and `DEAI_HOME` and ends with an orphan check: an `ORPHAN` line is a process a mutated run left alive; kill it by PID (never by pattern) and fix the test that let it live. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-client.js tests/agent-client.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): client with UI token, one retry and SSE" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-client.js tests/agent-client.test.mjs
```


### Task 3: Strings (uk and en)

Every visible string goes through `t()`. The repo guards require key parity between `uk` and `en` and forbid Cyrillic literals in modules, so the strings come first and the views then use only keys. Function-valued keys take a count (`agmBatchCount`, result counts).

**Files:**
- Modify: `app/i18n.js`

- [ ] **Step 1: Add the Ukrainian keys**

In `app/i18n.js`, find the line below (it occurs exactly once, in the `uk` table):

```javascript
  agTitle: 'Агент',
```

and replace it with:

```javascript
  agTitle: 'Агент',
  /* agent-mode: розмітка «Тут» (agent-views.js) */
  agmWaysLabel: 'Спосіб роботи',
  agmWayInside: 'Тут: агент працює в канвасі',
  agmWayOutside: 'Зовні: вікно вашого агента',
  agmWayNotReady: 'не готово',
  agmRtTitle: 'Агент у канвасі',
  agmRtReady: 'Готово',
  agmRtNoNode: 'Потрібен Node.js 22 або новіший',
  agmRtOldNode: 'Node.js застарий: потрібна версія 22 або новіша',
  agmRtAdapterMissing: 'Адаптер не встановлено',
  agmRtInstalling: 'Встановлюю адаптер…',
  agmRtInstallFailed: 'Не вдалося встановити адаптер',
  agmRtNoClaude: 'Не знайдено Claude Code',
  agmRtNotLoggedIn: 'Claude Code: увійдіть у свій акаунт',
  agmRtUnknown: 'Стан невідомий',
  agmRtInstall: 'Встановити',
  agmRtRecheck: 'Перевірити знову',
  agmAfterTurn: 'після ходу',
  agmInputLabel: 'Повідомлення агенту',
  agmInputPh: 'Що зробити? Піни з пачки підуть разом із текстом',
  agmSend: 'Відправити',
  agmStop: 'Стоп',
  agmBatchCount: (n) => `Пачка: ${n}`,
  agmExternalWarn: 'У цій задачі вже працює агент у вашому вікні',
  agmQueueSlot: 'Чекає вільного місця: вже працюють три агенти',
  agmQueueTask: 'Чекає: у цій задачі агент ще працює',
  agmQueueCancel: 'Зняти з черги',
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
  agmDenied: 'Відхилено',
  agmAllowed: 'Дозволено',
  agmAskAccept: 'Відповісти',
  agmAskDecline: 'Пропустити',
  agmAskCustom: 'Своя відповідь',
  agmAnswered: 'Відповідь надіслано',
  agmSkipped: 'Пропущено',
  agmThought: 'Роздуми',
  agmToolStopped: 'зупинено',
  agmTurnDone: 'Готово',
  agmTurnStopped: 'Зупинено',
  agmSilent: (m) => `Агент мовчить уже ${m} хв`,
  agmResDone: (n) => `${n} закрито`,
  agmResQuestion: (n) => `${n} чекає вашої відповіді`,
  agmResBack: (n) => `${n} повернуто в пачку`,
  agmResDeleted: (n) => `${n} видалено`,
  agmErrAuth: 'Claude Code не авторизований: увійдіть у свій акаунт',
  agmErrLimit: 'Ліміт використання вичерпано',
  agmErrBilling: 'Проблема з оплатою акаунта Claude',
  agmErrProcess: 'Агент зупинився',
  agmErrGone: 'Розмову не знайдено: Claude Code її не пам’ятає',
  agmErrProtocol: 'Помилка зв’язку з агентом',  agmAskElsewhere: (task) => `Агент чекає у задачі «${task}»`,
```

- [ ] **Step 2: Add the English keys**

In the `en` table, find (exactly once):

```javascript
  agTitle: 'Agent',
```

and replace it with:

```javascript
  agTitle: 'Agent',
  /* agent-mode: markup of «Inside» (agent-views.js) */
  agmWaysLabel: 'Way of working',
  agmWayInside: 'Inside: the agent works in the canvas',
  agmWayOutside: 'Outside: your own agent window',
  agmWayNotReady: 'not ready',
  agmRtTitle: 'Agent in the canvas',
  agmRtReady: 'Ready',
  agmRtNoNode: 'Node.js 22 or newer is needed',
  agmRtOldNode: 'Node.js is too old: version 22 or newer is needed',
  agmRtAdapterMissing: 'The adapter is not installed',
  agmRtInstalling: 'Installing the adapter…',
  agmRtInstallFailed: 'Could not install the adapter',
  agmRtNoClaude: 'Claude Code was not found',
  agmRtNotLoggedIn: 'Claude Code: sign in to your account',
  agmRtUnknown: 'State unknown',
  agmRtInstall: 'Install',
  agmRtRecheck: 'Check again',
  agmAfterTurn: 'after the turn',
  agmInputLabel: 'Message to the agent',
  agmInputPh: 'What to do? The pins of the batch go with your text',
  agmSend: 'Send',
  agmStop: 'Stop',
  agmBatchCount: (n) => `Batch: ${n}`,
  agmExternalWarn: 'An agent is already working in your own window on this task',
  agmQueueSlot: 'Waiting for a free slot: three agents are already working',
  agmQueueTask: 'Waiting: an agent is still working on this task',
  agmQueueCancel: 'Remove from the queue',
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
  agmDenied: 'Rejected',
  agmAllowed: 'Allowed',
  agmAskAccept: 'Answer',
  agmAskDecline: 'Skip',
  agmAskCustom: 'Your own answer',
  agmAnswered: 'Answer sent',
  agmSkipped: 'Skipped',
  agmThought: 'Thinking',
  agmToolStopped: 'stopped',
  agmTurnDone: 'Done',
  agmTurnStopped: 'Stopped',
  agmSilent: (m) => `The agent has been silent for ${m} min`,
  agmResDone: (n) => `${n} closed`,
  agmResQuestion: (n) => `${n} waiting for your answer`,
  agmResBack: (n) => `${n} back in the batch`,
  agmResDeleted: (n) => `${n} deleted`,
  agmErrAuth: 'Claude Code is not signed in: sign in to your account',
  agmErrLimit: 'The usage limit is reached',
  agmErrBilling: 'There is a billing problem with the Claude account',
  agmErrProcess: 'The agent stopped',
  agmErrGone: 'The conversation was not found: Claude Code does not remember it',
  agmErrProtocol: 'Communication error with the agent',  agmAskElsewhere: (task) => `An agent is waiting in task «${task}»`,
```

- [ ] **Step 3: The i18n guards stay green**

Run:

```bash
node --test tests/i18n*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail 0` (key parity between uk and en, no Cyrillic literal outside `i18n.js`).

- [ ] **Step 4: Commit**

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): uk/en strings for agent mode" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/i18n.js
```


### Task 4: Views: runtime row, ways, composer, cards

> **Dedicated reviewer: yes** (permission and question cards (what the designer is shown and which buttons exist)). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

Pure HTML strings from the design-system builders. Rules enforced by tests: `bypassPermissions` is never offered even if the adapter lists it; a permission card shows only the buttons the adapter actually offered (`allow_once`, `allow_always`, `reject_once`); «Тут» is disabled with a visible reason while the runtime is not ready; a folded service tool is not shown; every agent-provided string is escaped; while a turn runs the primary button is «Стоп»; a permission card whose command was cut (`truncated`) shows the whole command (`full`, escaped) under an expander and does NOT offer «Завжди для цього» (`allow_always`). Button actions are `data-agm-act`; `app.js` binds the clicks (Task 7). A class name must not contain the word `pin` (repo guard `principle6`): the chips are `agm-ref`.

**Files:**
- Create: `app/agent-views.js`
- Test: `tests/agent-views.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `tests/agent-views.test.mjs`:

```javascript
// Розмітка режиму агента: екранування, режими без bypass, кнопки дозволів лише за запропонованими видами, композер, черга, середовище.
import assert from "node:assert/strict";
import test from "node:test";
import { setLang } from "../app/i18n.js";
import {
  UI_MODES, runtimeRowHTML, waysHTML, configMenuHTML, composerHTML, queueRowHTML, permissionCardHTML, askCardHTML, turnSummaryHTML, messageHTML, chatHTML,
} from "../app/agent-views.js";

setLang("en");
const EVIL = '<img src=x onerror=alert(1)>"\'';
const clean = (html) => { assert.doesNotMatch(html, /<img/i); return html; };

test("середовище: готово — лише «перевірити знову»; без адаптера — ще й «встановити»", () => {
  const ok = runtimeRowHTML({ state: "ready", adapter: { version: "0.115.0" } });
  assert.match(ok, /Ready/);
  assert.match(ok, /0\.115\.0/);
  assert.match(ok, /data-agm-act="rt-recheck"/);
  assert.doesNotMatch(ok, /rt-install/);
  const miss = runtimeRowHTML({ state: "missing" });
  assert.match(miss, /rt-install/);
  assert.match(miss, /rt-recheck/);
});

test("середовище: під час встановлення кнопок нема; невідомий стан не падає", () => {
  const busy = runtimeRowHTML({ state: "installing" });
  assert.doesNotMatch(busy, /data-agm-act/);
  assert.match(runtimeRowHTML(null), /State unknown/);
  assert.match(runtimeRowHTML({ state: EVIL }), /State unknown/);
  clean(runtimeRowHTML({ state: EVIL }));
});

test("вкладки способу: «Тут» вимкнено без готового середовища", () => {
  const off = waysHTML({ way: "outside", ready: false });
  assert.match(off, /data-value="inside"[^>]*disabled/);
  assert.match(off, /aria-checked="true"[^>]*data-value="outside"|data-value="outside"[^>]*aria-checked="true"/);
  const on = waysHTML({ way: "inside", ready: true });
  assert.doesNotMatch(on, /data-value="inside"[^>]*disabled/);
});

test("меню налаштування береться з варіантів адаптера, поточне позначено", () => {
  const html = configMenuHTML({ id: "model", name: "Model", currentValue: "opus", options: [{ value: "default", name: "Default" }, { value: "opus", name: "Opus 5.5" }] });
  assert.match(html, /Opus 5\.5/);
  assert.match(html, /data-config="model" data-value="default"/);
  assert.match(html, /aria-checked="true"[^>]*data-config="model" data-value="opus"|data-config="model" data-value="opus"[^>]*aria-checked="true"/);
});

test("режим: bypassPermissions не пропонується, навіть коли адаптер його віддав", () => {
  const html = configMenuHTML({ id: "mode", name: "Mode", currentValue: "auto", options: [{ value: "default" }, { value: "acceptEdits" }, { value: "plan" }, { value: "auto" }, { value: "bypassPermissions", name: "Bypass" }] });
  assert.doesNotMatch(html, /bypass/i);
  for (const m of UI_MODES) assert.match(html, new RegExp(`data-value="${m}"`));
});

test("налаштування, змінене під час ходу, позначене «після ходу» й показує нове значення", () => {
  const html = configMenuHTML({ id: "model", currentValue: "default", options: [{ value: "default", name: "Default" }, { value: "opus", name: "Opus" }] }, { model: "opus" });
  assert.match(html, /Opus · after the turn/);
});

test("налаштування без варіантів не малюється", () => {
  assert.equal(configMenuHTML({ id: "fast", options: [] }), "");
  assert.equal(configMenuHTML({ id: "mode", options: [{ value: "bypassPermissions" }] }), "");
});

test("композер: відправка вимкнена без середовища, без пінів і тексту; ввімкнена з пачкою", () => {
  assert.match(composerHTML({ ready: false, pending: 2 }), /data-agm-act="send"[^>]*disabled|disabled[^>]*data-agm-act="send"/);
  assert.match(composerHTML({ ready: true }), /data-agm-act="send"[^>]*disabled|disabled[^>]*data-agm-act="send"/);
  assert.doesNotMatch(composerHTML({ ready: true, pending: 1 }), /disabled[^>]*data-agm-act="send"|data-agm-act="send"[^>]*disabled/);
  assert.doesNotMatch(composerHTML({ ready: true, text: "go" }), /data-agm-act="send"[^>]*disabled/);
});

test("композер: під час ходу замість «Відправити» — «Стоп»", () => {
  const html = composerHTML({ ready: true, running: true });
  assert.match(html, /data-agm-act="cancel"/);
  assert.doesNotMatch(html, /data-agm-act="send"/);
});

test("композер: лічильник пачки, текст екранований, попередження про зовнішнього агента", () => {
  const html = composerHTML({ ready: true, pending: 3, text: EVIL, externalWorking: true });
  clean(html);
  assert.match(html, /Batch: 3/);
  assert.match(html, /already working in your own window/);
});

test("композер: налаштування йдуть у порядку model, effort, fast, mode", () => {
  const config = { options: [{ id: "mode", currentValue: "auto", options: [{ value: "auto" }] }, { id: "model", currentValue: "m", options: [{ value: "m" }] }, { id: "other", currentValue: "x", options: [{ value: "x" }] }], held: {} };
  const html = composerHTML({ ready: true, config });
  assert.ok(html.indexOf('data-agm-menu="model"') < html.indexOf('data-agm-menu="mode"'));
  assert.doesNotMatch(html, /data-agm-menu="other"/);
});

test("рядок черги: причина слот/задача і «×»; не в черзі — нічого", () => {
  assert.match(queueRowHTML({ state: "queued", reason: "slot" }), /three agents are already working/);
  assert.match(queueRowHTML({ state: "queued", reason: "task" }), /still working on this task/);
  assert.match(queueRowHTML({ state: "queued", reason: "task" }), /data-agm-act="queue-cancel"/);
  assert.equal(queueRowHTML({ state: "running" }), "");
});

test("картка дозволу: кнопки лише за видами запиту, у відповіді — вид, не імʼя", () => {
  const row = { request: "r1", what: "run", target: EVIL, tool: null, outside: false, options: [{ optionId: "x", kind: "allow_once" }, { optionId: "y", kind: "reject_once" }, { optionId: "z", kind: "weird" }] };
  const html = clean(permissionCardHTML(row));
  assert.match(html, /data-option="allow_once"/);
  assert.match(html, /data-option="reject_once"/);
  assert.doesNotMatch(html, /allow_always|weird/);
  assert.match(html, /data-request="r1"/);
});

test("картка дозволу: обрізана команда — повний текст під розкривачем (екранований) і без «завжди»", () => {
  const full = "echo " + "x".repeat(300) + " && rm -rf <build>";
  const row = { request: "r2", what: "run", target: full.slice(0, 200), truncated: true, full, outside: false,
    options: [{ optionId: "a", kind: "allow_once" }, { optionId: "b", kind: "allow_always" }, { optionId: "c", kind: "reject_once" }] };
  const html = permissionCardHTML(row);
  assert.match(html, /<details class="agm-card__full"><summary>Show the full command<\/summary>/);
  assert.match(html, /rm -rf &lt;build&gt;/);
  assert.doesNotMatch(html, /rm -rf <build>/);
  assert.doesNotMatch(html, /data-option="allow_always"/);
  assert.match(html, /data-option="allow_once"/);
  const short = permissionCardHTML(Object.assign({}, row, { truncated: false, full: "ls" }));
  assert.doesNotMatch(short, /agm-card__full/);
  assert.match(short, /data-option="allow_always"/);
  assert.doesNotMatch(permissionCardHTML(Object.assign({}, row, { full: undefined })), /agm-card__full/);
});

test("картка дозволу: поза задачею — застереження; відповідь замінює кнопки", () => {
  assert.match(permissionCardHTML({ request: "r", what: "edit", target: "/x", outside: true, options: [] }), /Outside this task/);
  const done = permissionCardHTML({ request: "r", what: "edit", target: "a", options: [{ kind: "allow_once" }], answered: "allow_once" });
  assert.match(done, /Allowed/);
  assert.doesNotMatch(done, /data-agm-act="perm"/);
  assert.match(permissionCardHTML({ request: "r", what: "edit", target: "a", options: [], answered: "cancelled" }), /Rejected/);
});

test("картка питання: варіанти, багатовибір, власна відповідь, екранування", () => {
  const row = { request: "q1", message: EVIL, questions: [
    { key: "color", label: EVIL, options: [{ value: "r", label: "Red" }, { value: "b", label: EVIL }], multi: false, custom: true },
    { key: "tags", label: "Tags", options: [{ value: "a", label: "A" }], multi: true, custom: false }] };
  const html = clean(askCardHTML(row));
  assert.match(html, /type="radio" name="agm-q-0" data-key="color" value="r"/);
  assert.match(html, /type="checkbox" name="agm-q-1" data-key="tags" value="a"/);
  assert.match(html, /data-key="color_custom"/);
  assert.doesNotMatch(html, /data-key="tags_custom"/);
  assert.match(html, /data-agm-act="ask-accept" data-request="q1"/);
});

test("картка питання з відповіддю — без кнопок", () => {
  const html = askCardHTML({ request: "q", questions: [], answered: "accept" });
  assert.match(html, /Answer sent/);
  assert.doesNotMatch(html, /ask-accept/);
});

test("підсумок ходу: лічильники результатів, помилка, зупинка", () => {
  assert.match(turnSummaryHTML({ results: { a: "done", b: "back", c: "back" } }), /1 closed.*2 back in the batch/);
  assert.match(turnSummaryHTML({ results: {} }), /Done/);
  assert.match(turnSummaryHTML({ error: "limit" }), /usage limit/);
  assert.match(turnSummaryHTML({ cancelled: true, results: {} }), /Stopped/);
});

test("повідомлення: текст агента проходить рендерер, користувача — екранування", () => {
  assert.match(messageHTML({ kind: "text", text: "- a\n- b" }), /<ul class="agm-list">/);
  clean(messageHTML({ kind: "text", text: EVIL }));
  clean(messageHTML({ kind: "user", text: EVIL, pins: [{ n: EVIL, text: EVIL }] }));
  clean(messageHTML({ kind: "thought", text: EVIL }));
});

test("службовий інструмент не показується, зупинений позначений, назва екранована", () => {
  assert.equal(messageHTML({ kind: "tool", fold: true, title: "ToolSearch" }), null);
  assert.match(messageHTML({ kind: "tool", status: "stopped", title: "Bash", tool: "execute" }), /stopped/);
  clean(messageHTML({ kind: "tool", status: "completed", title: EVIL, tool: EVIL }));
});

test("помилки мапляться на підписи; невідомий вид — загальний", () => {
  assert.match(messageHTML({ kind: "error", errKind: "auth", text: "" }), /not signed in/);
  assert.match(messageHTML({ kind: "error", errKind: "nope", text: "x" }), /Communication error/);
  clean(messageHTML({ kind: "error", errKind: "process", text: EVIL }));
});

test("chatHTML пропускає null і невідомі рядки", () => {
  const html = chatHTML([{ kind: "tool", fold: true }, { kind: "text", text: "hi" }, { kind: "???" }]);
  assert.equal(html, '<div class="agm-msg agm-msg--agent"><p class="agm-p">hi</p></div>');
});
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
node --test tests/agent-views.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|Cannot find"
```

Expected: `Cannot find module`, `# fail 1`.

- [ ] **Step 3: Implement the views**

Create `app/agent-views.js`:

```javascript
// Розмітка режиму агента («Тут»): рядок середовища, вкладки способу, чат (повідомлення, картки дозволів і питань), композер, рядок черги.
// Чиста: лише рядки HTML зі збірників ДС (`ds-button`, `ds-menu`, `ds-segment`) і `t()`; ні DOM, ні мережі. Вихід агента — ненадійний текст:
// усе йде через `esc` чи `renderText` (рішення 11). Дії кнопок — `data-agm-act`, решту (клік, Enter) прив'язує `app.js`.
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { buttonHTML } from "./ds-button.js";
import { menuHTML } from "./ds-menu.js";
import { segmentHTML } from "./ds-segment.js";
import { renderText } from "./agent-render.js";
import { canSend, queueKey, resultCounts, resultKey } from "./agent-chat-model.js";

/** Режими, які композер пропонує (`bypassPermissions` не пропонуємо ніколи, навіть коли адаптер його віддав). */
export const UI_MODES = Object.freeze(["default", "acceptEdits", "plan", "auto"]);
export const CONFIG_IDS = Object.freeze(["model", "effort", "fast", "mode"]);
const BUTTON_KINDS = Object.freeze({ allow_once: "agmAllowOnce", allow_always: "agmAllowAlways", reject_once: "agmReject" });
const ERROR_KEYS = Object.freeze({ auth: "agmErrAuth", limit: "agmErrLimit", billing: "agmErrBilling", process: "agmErrProcess", gone: "agmErrGone", protocol: "agmErrProtocol" });
const RUNTIME_KEYS = Object.freeze({
  ready: "agmRtReady", "no-node": "agmRtNoNode", "old-node": "agmRtOldNode", missing: "agmRtAdapterMissing", installing: "agmRtInstalling",
  failed: "agmRtInstallFailed", "no-claude": "agmRtNoClaude", "not-logged-in": "agmRtNotLoggedIn",
});
const arr = (x) => (Array.isArray(x) ? x : []);

/** Рядок «Середовище» у налаштуваннях: стан простою мовою й дія (поставити/оновити адаптер, перевірити знову). */
export function runtimeRowHTML(snap) {
  const state = snap && typeof snap.state === "string" ? snap.state : "unknown";
  const key = RUNTIME_KEYS[state] || "agmRtUnknown";
  const install = state === "missing" || state === "failed";
  const busy = state === "installing";
  const act = (install ? buttonHTML({ label: tr("agmRtInstall"), kind: "primary", size: "sm", attrs: 'data-agm-act="rt-install"' }) : "")
    + (busy ? "" : buttonHTML({ label: tr("agmRtRecheck"), kind: "line", size: "sm", attrs: 'data-agm-act="rt-recheck"' }));
  const detail = state === "ready" && snap.adapter && snap.adapter.version ? `<span class="agm-rt__ver">${esc(snap.adapter.version)}</span>` : "";
  return `<div class="agm-rt" data-state="${esc(state)}"><span class="agm-rt__name">${esc(tr("agmRtTitle"))}</span>`
    + `<span class="agm-rt__state" role="status">${esc(tr(key))}</span>${detail}${act}</div>`;
}

/** Вкладки способу «Тут» / «Зовні»: сегмент із іконками й підказками. «Тут» вимкнено, поки середовище не готове. */
export function waysHTML({ way = "outside", ready = false } = {}) {
  return segmentHTML({
    label: tr("agmWaysLabel"), size: "sm", value: way,
    items: [
      { value: "inside", icon: "agent", tip: tr("agmWayInside"), disabled: !ready, why: ready ? "" : tr("agmWayNotReady") },
      { value: "outside", icon: "ext", tip: tr("agmWayOutside") },
    ],
    attrs: 'data-agm="ways"',
  });
}

function optionLabel(o) { return o && (o.name || o.value) ? String(o.name || o.value) : ""; }

/** Меню одного налаштування: пункти з варіантів адаптера; режим — лише з `UI_MODES`. Змінене під час ходу — «після ходу». */
export function configMenuHTML(opt, held = {}) {
  const items = arr(opt.options).filter((o) => opt.id !== "mode" || UI_MODES.includes(o.value));
  if (!items.length) return "";
  const cur = Object.prototype.hasOwnProperty.call(held, opt.id) ? held[opt.id] : opt.currentValue;
  const curItem = items.find((o) => o.value === cur);
  const menuId = `agm-menu-${opt.id}`;
  const trigger = buttonHTML({ label: `${optionLabel(curItem) || String(cur ?? "")}${opt.id in held ? ` · ${tr("agmAfterTurn")}` : ""}`, kind: "ghost", size: "xs", attrs: `data-agm-menu="${esc(opt.id)}" popovertarget="${menuId}"` });
  const menu = menuHTML({
    id: menuId, label: String(opt.name || opt.id),
    items: items.map((o) => ({ type: "check", label: optionLabel(o), checked: o.value === cur, attrs: `data-agm-act="config" data-config="${esc(opt.id)}" data-value="${esc(o.value)}"` })),
  });
  return trigger + menu;
}

/** Композер: поле, налаштування з адаптера, «Відправити»/«Стоп», лічильник пачки; без готового середовища відправка вимкнена. */
export function composerHTML({ config = null, pending = 0, text = "", ready = false, running = false, queuedTurn = false, externalWorking = false } = {}) {
  const opts = arr(config && config.options).filter((o) => CONFIG_IDS.includes(o.id)).sort((a, b) => CONFIG_IDS.indexOf(a.id) - CONFIG_IDS.indexOf(b.id));
  const menus = opts.map((o) => configMenuHTML(o, (config && config.held) || {})).join("");
  const can = canSend({ pending, text, ready, queuedTurn });
  const send = running
    ? buttonHTML({ label: tr("agmStop"), icon: "stop", kind: "danger", attrs: 'data-agm-act="cancel"' })
    : buttonHTML({ label: tr("agmSend"), kind: "primary", disabled: !can, attrs: `data-agm-act="send"${externalWorking ? ` title="${esc(tr("agmExternalWarn"))}"` : ""}` });
  const batch = pending ? `<span class="agm-batch" data-agm="batch">${esc(tr("agmBatchCount", pending))}</span>` : "";
  return `<div class="agm-composer" data-agm="composer">`
    + `<textarea class="agm-input" data-agm="input" rows="2" aria-label="${esc(tr("agmInputLabel"))}" placeholder="${esc(tr("agmInputPh"))}">${esc(text)}</textarea>`
    + `<div class="agm-bar">${menus}${batch}<span class="agm-bar__sp"></span>${send}</div></div>`;
}

/** Рядок черги: чому хід ще не стартував, і «×» (піни повертаються в пачку, текст — дизайнерові). */
export function queueRowHTML(turn) {
  const key = queueKey(turn);
  if (!key) return "";
  return `<div class="agm-queue" role="status"><span>${esc(tr(key))}</span>`
    + buttonHTML({ label: tr("agmQueueCancel"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="queue-cancel"' }) + `</div>`;
}

/** Картка дозволу: що саме агент хоче зробити (ціль — текстом), поза межами задачі — застереження; кнопки лише з видів, які запит запропонував. */
export function permissionCardHTML(row) {
  const long = row.truncated === true && typeof row.full === "string";          // команду обрізано в рядку цілі: людина бачить її всю, а «завжди» не пропонуємо
  const kinds = arr(row.options).map((o) => o && o.kind).filter((k) => k in BUTTON_KINDS && !(long && k === "allow_always"));
  const what = { edit: "agmWhatEdit", run: "agmWhatRun", open: "agmWhatOpen", read: "agmWhatRead", search: "agmWhatSearch" }[row.what] || "agmWhatOther";
  const buttons = row.answered ? `<span class="agm-card__done">${esc(tr(row.answered === "reject_once" || row.answered === "cancelled" ? "agmDenied" : "agmAllowed"))}</span>`
    : kinds.map((k) => buttonHTML({ label: tr(BUTTON_KINDS[k]), kind: k === "allow_once" ? "primary" : k === "reject_once" ? "line" : "ghost", size: "sm",
      attrs: `data-agm-act="perm" data-request="${esc(row.request)}" data-option="${esc(k)}"` })).join("");
  return `<div class="agm-card agm-card--perm" data-request="${esc(row.request)}"><div class="agm-card__head">${esc(tr(what))}</div>`
    + `<code class="agm-card__target">${esc(row.target || "")}</code>`
    + (long ? `<details class="agm-card__full"><summary>${esc(tr("agmShowFull"))}</summary><code class="agm-card__target">${esc(row.full)}</code></details>` : "")
    + (row.outside ? `<div class="agm-card__warn">${esc(tr("agmOutside"))}</div>` : "")
    + (row.tool ? `<div class="agm-card__tool">${esc(row.tool)}</div>` : "")
    + `<div class="agm-card__acts">${buttons}</div></div>`;
}

/** Картка питання (`elicitation`, форма): варіанти як є, власна відповідь, «Відповісти»/«Пропустити». Значення з варіантів, інших не вигадуємо. */
export function askCardHTML(row) {
  const qs = arr(row.questions).map((q, i) => {
    const type = q.multi ? "checkbox" : "radio";
    const opts = arr(q.options).map((o) => `<label class="agm-opt"><input type="${type}" name="agm-q-${i}" data-key="${esc(q.key)}" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join("");
    const custom = q.custom ? `<input class="agm-custom" type="text" data-key="${esc(q.key)}_custom" maxlength="500" aria-label="${esc(tr("agmAskCustom"))}" placeholder="${esc(tr("agmAskCustom"))}">` : "";
    return `<fieldset class="agm-q" data-key="${esc(q.key)}" data-multi="${q.multi ? "1" : "0"}"><legend>${esc(q.label)}</legend>${opts}${custom}</fieldset>`;
  }).join("");
  const acts = row.answered ? `<span class="agm-card__done">${esc(tr(row.answered === "accept" ? "agmAnswered" : "agmSkipped"))}</span>`
    : buttonHTML({ label: tr("agmAskAccept"), kind: "primary", size: "sm", attrs: `data-agm-act="ask-accept" data-request="${esc(row.request)}"` })
      + buttonHTML({ label: tr("agmAskDecline"), kind: "line", size: "sm", attrs: `data-agm-act="ask-decline" data-request="${esc(row.request)}"` });
  return `<div class="agm-card agm-card--ask" data-request="${esc(row.request)}">${row.message ? `<div class="agm-card__head">${esc(row.message)}</div>` : ""}${qs}<div class="agm-card__acts">${acts}</div></div>`;
}

/** Підсумок ходу під чатом: скільки пінів закрито, чекає відповіді, повернулося в пачку, зникло. */
export function turnSummaryHTML(row) {
  if (row.error) return `<div class="agm-turn agm-turn--err">${esc(tr(ERROR_KEYS[row.error] || "agmErrProtocol"))}</div>`;
  if (row.cancelled) return `<div class="agm-turn">${esc(tr("agmTurnStopped"))}</div>`;
  const c = resultCounts(row.results);
  const parts = ["done", "question", "back", "deleted"].filter((k) => c[k]).map((k) => `<span class="agm-res agm-res--${k}">${esc(tr(resultKey(k), c[k]))}</span>`);
  return `<div class="agm-turn">${parts.join("") || esc(tr("agmTurnDone"))}</div>`;
}

/** Рядок чату за видом рядка моделі (`agent-chat-model.js`). `null` — рядок не показується (згорнутий службовий інструмент). */
export function messageHTML(row) {
  switch (row.kind) {
    case "user": return `<div class="agm-msg agm-msg--user">${row.text ? `<div class="agm-user">${esc(row.text)}</div>` : ""}${row.pins && row.pins.length ? `<div class="agm-refs">${row.pins.map((p) => `<span class="agm-ref" title="${esc(p.text || "")}">#${esc(p.n ?? "?")}</span>`).join("")}</div>` : ""}</div>`;
    case "text": return `<div class="agm-msg agm-msg--agent">${renderText(row.text)}</div>`;
    case "thought": return `<details class="agm-msg agm-msg--thought"><summary>${esc(tr("agmThought"))}</summary>${renderText(row.text)}</details>`;
    case "tool": return row.fold ? null : `<div class="agm-tool" data-status="${esc(row.status || "")}"><span class="agm-tool__kind">${esc(row.tool || "")}</span><span class="agm-tool__title">${esc(row.title || "")}</span>${row.status === "stopped" ? `<span class="agm-tool__stop">${esc(tr("agmToolStopped"))}</span>` : ""}</div>`;
    case "permission": return permissionCardHTML(row);
    case "ask": return askCardHTML(row);
    case "turnEnd": return turnSummaryHTML(row);
    case "error": return `<div class="agm-turn agm-turn--err" role="alert">${esc(tr(ERROR_KEYS[row.errKind] || "agmErrProtocol"))}${row.text ? `<span class="agm-turn__why">${esc(row.text)}</span>` : ""}</div>`;
    case "silent": return `<div class="agm-turn">${esc(tr("agmSilent", row.minutes))}</div>`;
    default: return null;
  }
}

/** Весь чат: рядки по порядку, службові згорнуті пропущено. */
export const chatHTML = (rows) => arr(rows).map(messageHTML).filter((h) => h != null).join("");
```

- [ ] **Step 4: Run it green**

Run:

```bash
node --test tests/agent-views.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 22`, `# fail 0`.

- [ ] **Step 5: Mutation proof (bypass, unrequested buttons, disabled «Тут», escaping, folded tools, Stop, the full-command expander)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" views-bypass-offered views-perm-offers-unrequested views-inside-always-enabled views-ask-label-unescaped views-folded-tool-shown views-user-text-unescaped views-send-while-running views-truncated-offers-always views-full-unescaped views-truncated-no-expander
```

Expected: every line starts with `killed`:

```text
killed      views-bypass-offered
killed      views-perm-offers-unrequested
killed      views-inside-always-enabled
killed      views-ask-label-unescaped
killed      views-folded-tool-shown
killed      views-user-text-unescaped
killed      views-send-while-running
killed      views-truncated-offers-always
killed      views-full-unescaped
killed      views-truncated-no-expander
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. The runner gives every mutation a throwaway `HOME` and `DEAI_HOME` and ends with an orphan check: an `ORPHAN` line is a process a mutated run left alive; kill it by PID (never by pattern) and fix the test that let it live. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-views.js tests/agent-views.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): views for the runtime row, ways, composer and cards" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-views.js tests/agent-views.test.mjs
```


### Task 5: Styles on tokens only

Every `agm-*` class used by the views must have a rule, and the rules may use only design-system tokens (no colour, font-size, radius, shadow or duration literal). The link is added after `styles.css`.

**Files:**
- Create: `app/agent-mode.css`
- Modify: `app/index.html`
- Test: `tests/agent-mode-css.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `tests/agent-mode-css.test.mjs`:

```javascript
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
  for (const m of read(f).matchAll(/class="([^"$]*)/g)) for (const c of m[1].split(/\s+/)) if (c.startsWith("agm-")) used.add(c);
  for (const m of read(f).matchAll(/agm-res--\$\{|agm-res--(\w+)/g)) if (m[1]) used.add("agm-res--" + m[1]);
}
used.add("agm-res--done"); used.add("agm-res--question"); used.add("agm-res--back"); used.add("agm-res--deleted");

test("кожен клас agm-* з розмітки має правило в agent-mode.css", () => {
  const missing = [...used].filter((c) => !css.includes("." + c));
  assert.deepEqual(missing, []);
});

test("правила не вживають літералів: лише var(--ds-*), 0, 1px і 2px", () => {
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, "hex-колір");
  assert.doesNotMatch(body, /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/, "кольорова функція");
  assert.doesNotMatch(body, /[^\w-](?:[3-9]|\d{2,})\.?\d*px\b/, "піксельний літерал, крім 1px і 2px");
  assert.doesNotMatch(body, /\d\.?\d*m?s\b(?![\w-])/, "тривалість");
  assert.doesNotMatch(body, /box-shadow|z-index|transition|animation/, "тіні, z-index і рух не потрібні цій розмітці");
});

test("оболонка підключає файл", () => {
  assert.match(read("app/index.html"), /<link rel="stylesheet" href="agent-mode\.css">/);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
node --test tests/agent-mode-css.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|ENOENT"
```

Expected: `ENOENT` for `agent-mode.css`, `# fail`.

- [ ] **Step 3: Write the stylesheet**

Create `app/agent-mode.css`:

```css
/* Режим агента «Тут» (agent-views.js): лише токени ДС, жодних літералів кольору, кегля, радіуса, тіні й тривалості. */
.agm-rt{display:flex;align-items:center;gap:var(--ds-g-3);padding:var(--ds-g-3) 0}
.agm-rt__name{color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agm-rt__state{color:var(--ds-fg-2);font-size:var(--ds-fs-3);flex:1}
.agm-rt[data-state="ready"] .agm-rt__state{color:var(--ds-ok)}
.agm-rt__ver{color:var(--ds-fg-3);font-family:var(--ds-mono);font-size:var(--ds-fs-2)}

.agm-composer{display:flex;flex-direction:column;gap:var(--ds-g-2);padding:var(--ds-g-3);border-top:1px solid var(--ds-line-1);background:var(--ds-bg-panel)}
.agm-input{width:100%;resize:none;box-sizing:border-box;padding:var(--ds-g-3);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-2);background:var(--ds-bg-raised);color:var(--ds-fg-1);font:inherit;font-size:var(--ds-fs-3);line-height:var(--ds-lh-3)}
.agm-input:focus-visible{outline:2px solid var(--ds-focus);outline-offset:1px}
.agm-bar{display:flex;align-items:center;gap:var(--ds-g-2);flex-wrap:wrap}
.agm-bar__sp{flex:1}
.agm-batch{color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agm-queue{display:flex;align-items:center;justify-content:space-between;gap:var(--ds-g-3);padding:var(--ds-g-2) var(--ds-g-3);color:var(--ds-fg-2);font-size:var(--ds-fs-2);background:var(--ds-bg-sunken);border-radius:var(--ds-r-2)}

.agm-msg{padding:var(--ds-g-2) var(--ds-g-3);color:var(--ds-fg-1);font-size:var(--ds-fs-3);line-height:var(--ds-lh-3);overflow-wrap:anywhere}
.agm-msg--user{display:flex;flex-direction:column;gap:var(--ds-g-2);align-items:flex-end}
.agm-user{max-width:85%;padding:var(--ds-g-2) var(--ds-g-3);border-radius:var(--ds-r-2);background:var(--ds-bg-raised);white-space:pre-wrap}
.agm-refs{display:flex;gap:var(--ds-g-1);flex-wrap:wrap}
.agm-ref{padding:0 var(--ds-g-2);border-radius:var(--ds-r-1);background:var(--ds-bg-sunken);color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agm-msg--thought{color:var(--ds-fg-3)}
.agm-msg--thought summary{cursor:pointer;font-size:var(--ds-fs-2)}
.agm-p{margin:0 0 var(--ds-g-3)}
.agm-list{margin:0 0 var(--ds-g-3);padding-left:var(--ds-g-6)}
.agm-code{padding:0 var(--ds-g-1);border-radius:var(--ds-r-1);background:var(--ds-bg-sunken);font-family:var(--ds-mono);font-size:var(--ds-fs-2)}
.agm-pre{margin:0 0 var(--ds-g-3);padding:var(--ds-g-3);overflow:auto;border-radius:var(--ds-r-2);background:var(--ds-bg-sunken);font-family:var(--ds-mono);font-size:var(--ds-fs-2)}
.agm-tool{display:flex;gap:var(--ds-g-3);padding:var(--ds-g-1) var(--ds-g-3);color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agm-tool__kind{font-family:var(--ds-mono)}
.agm-tool__title{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agm-tool[data-status="failed"] .agm-tool__title{color:var(--ds-fg-2)}
.agm-tool__stop{color:var(--ds-fg-2)}

.agm-card{display:flex;flex-direction:column;gap:var(--ds-g-3);margin:var(--ds-g-2) var(--ds-g-3);padding:var(--ds-g-3);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-2);background:var(--ds-bg-raised)}
.agm-card__head{color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agm-card__target{padding:var(--ds-g-2);border-radius:var(--ds-r-1);background:var(--ds-bg-sunken);font-family:var(--ds-mono);font-size:var(--ds-fs-2);overflow-wrap:anywhere}
.agm-card__full{color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agm-card__warn{color:var(--ds-fg-1);font-size:var(--ds-fs-2)}
.agm-card__tool{color:var(--ds-fg-3);font-size:var(--ds-fs-2)}
.agm-card__acts{display:flex;gap:var(--ds-g-2);flex-wrap:wrap}
.agm-card__done{color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agm-q{margin:0;padding:0;border:0;display:flex;flex-direction:column;gap:var(--ds-g-2)}
.agm-q legend{padding:0;color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agm-opt{display:flex;align-items:center;gap:var(--ds-g-2);color:var(--ds-fg-1);font-size:var(--ds-fs-3)}
.agm-custom{padding:var(--ds-g-2) var(--ds-g-3);border:1px solid var(--ds-line-2);border-radius:var(--ds-r-1);background:var(--ds-bg-base);color:var(--ds-fg-1);font:inherit}

.agm-turn{display:flex;gap:var(--ds-g-3);flex-wrap:wrap;margin:var(--ds-g-2) var(--ds-g-3);color:var(--ds-fg-2);font-size:var(--ds-fs-2)}
.agm-turn--err{color:var(--ds-fg-1)}
.agm-turn__why{color:var(--ds-fg-3)}
.agm-res--question{color:var(--ds-fg-1)}
.agm-msg--agent{max-width:100%}
.agm-card--perm{border-inline-start:2px solid var(--ds-accent)}
.agm-card--ask{border-inline-start:2px solid var(--ds-pick)}
.agm-res--done{color:var(--ds-ok)}
.agm-res--back,.agm-res--deleted{color:var(--ds-fg-3)}
```

- [ ] **Step 4: Link it**

In `app/index.html`, find (exactly once):

```html
<link rel="stylesheet" href="styles.css">
```

and replace it with:

```html
<link rel="stylesheet" href="styles.css">
<link rel="stylesheet" href="agent-mode.css">
```

- [ ] **Step 5: Run it green, with the DS guards**

Run:

```bash
node --test tests/agent-mode-css.test.mjs tests/ds*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail 0` (the css test has 3 tests).

- [ ] **Step 6: Mutation proof (literals, missing rules, the link)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" css-literal-color css-rule-missing css-not-linked
```

Expected: every line starts with `killed`:

```text
killed      css-literal-color
killed      css-rule-missing
killed      css-not-linked
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. The runner gives every mutation a throwaway `HOME` and `DEAI_HOME` and ends with an orphan check: an `ORPHAN` line is a process a mutated run left alive; kill it by PID (never by pattern) and fix the test that let it live. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 7: Commit**

```bash
git add -- app/agent-mode.css tests/agent-mode-css.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): token-only styles for agent mode" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-mode.css app/index.html tests/agent-mode-css.test.mjs
```


### Task 6: Controller: state, actions, events

> **Dedicated reviewer: yes** (stream lifecycle and permission/answer routes). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

The controller is the only stateful piece and has no DOM: `createAgentMode({client, task, onChange})`. `init()` reads runtime, chats (with the way) and the batch, and opens the event stream only when the way is «Тут», the runtime is ready and a chat exists. `act(name, data)` maps button actions to routes (`send` creates a chat when none exists, `perm`, `ask-accept`/`ask-decline`, `config`, `cancel`, `queue-cancel`, `batch-add`/`batch-remove`, `rt-install`/`rt-recheck`, `way`). A server error becomes a visible code in the panel, never an exception. A `turn` or `reset` event re-reads the batch. Switching the way to «Зовні» closes the stream. `dispose()` closes it.

**Files:**
- Create: `app/agent-mode.js`
- Test: `tests/agent-mode.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `tests/agent-mode.test.mjs`:

```javascript
// Контролер режиму агента проти підробного клієнта: потік дій і подій без DOM та мережі.
import test from "node:test";
import assert from "node:assert/strict";
import { createAgentMode } from "../app/agent-mode.js";

function fake({ ready = true, way = "inside", chats = { current: "c1" }, failOn = null } = {}) {
  const calls = [];
  let streamCb = null;
  let stopped = 0;
  const client = {
    machineGet: async (p) => { calls.push(["mget", p]); return { ready, state: ready ? "ready" : "missing" }; },
    machinePost: async (p, b) => { calls.push(["mpost", p, b]); if (p === "way") return { way: b.way }; return {}; },
    taskGet: async (t, p) => { calls.push(["get", p]); return p === "chats" ? { chats: [], current: chats.current, way } : { pending: ["p1"], turns: [] }; },
    taskPost: async (t, p, b) => { calls.push(["post", p, b]); if (failOn === p) { const e = new Error("x"); e.code = "busy"; throw e; } return p === "chat" ? { chat: "c9" } : {}; },
    stream: (t, c, cb) => { calls.push(["stream", c]); streamCb = cb; return () => { stopped += 1; }; },
  };
  return { client, calls, emit: (ev) => streamCb(ev), stopped: () => stopped };
}

test("init: reads runtime, way, chat and batch, then opens the stream only when inside and ready", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  assert.equal(c.state.way, "inside");
  assert.equal(c.pendingCount(), 1);
  assert.ok(f.calls.some((x) => x[0] === "stream" && x[1] === "c1"));
  const g = fake({ ready: false });
  const d = createAgentMode({ client: g.client, task: "a" });
  await d.init();
  assert.ok(!g.calls.some((x) => x[0] === "stream"), "no stream while the environment is not ready");
  assert.match(d.html(), /agm-rt/);
});

test("send: creates a chat when none, posts text, clears the field", async () => {
  const f = fake({ chats: { current: null } });
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  c.setText("do it");
  await c.act("send");
  assert.deepEqual(f.calls.filter((x) => x[0] === "post").map((x) => x[1]), ["chat", "send"]);
  assert.deepEqual(f.calls.find((x) => x[1] === "send")[2], { text: "do it", chat: "c9" });
  assert.equal(c.state.text, "");
});

test("events fill the chat; an open ask is counted; the card is answered through the right route", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  f.emit({ type: "permission", request: "r1", options: [{ kind: "allow_once" }], what: "run", target: "ls" });
  assert.equal(c.asks(), 1);
  await c.act("perm", { request: "r1", option: "allow_once" });
  assert.deepEqual(f.calls.find((x) => x[1] === "permission")[2], { chat: "c1", request: "r1", option: "allow_once" });
  await c.act("ask-decline", { request: "r2" });
  assert.deepEqual(f.calls.find((x) => x[1] === "answer")[2], { chat: "c1", request: "r2", action: "decline" });
});

test("a server error shows a code in the panel instead of throwing", async () => {
  const f = fake({ failOn: "send" });
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  c.setText("x");
  await c.act("send");
  assert.equal(c.state.error, "busy");
  assert.match(c.html(), /role="alert">busy</);
});

test("switching the way to outside closes the stream; to inside reopens it", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  await c.act("way", { space: "s", value: "outside" });
  assert.equal(f.stopped(), 1);
  assert.equal(c.state.way, "outside");
  await c.act("way", { space: "s", value: "inside" });
  assert.equal(f.calls.filter((x) => x[0] === "stream").length, 2);
});

test("a turn event re-reads the batch; the batch pins are not «waiting»", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  const before = f.calls.filter((x) => x[1] === "batch").length;
  f.emit({ type: "turn", phase: "end", results: {} });
  await new Promise((r) => setTimeout(r, 5));
  assert.ok(f.calls.filter((x) => x[1] === "batch").length > before);
  assert.equal(c.inBatch("p1"), true);
  assert.equal(c.inBatch("zz"), false);
});

test("dispose closes the stream", async () => {
  const f = fake();
  const c = createAgentMode({ client: f.client, task: "a" });
  await c.init();
  c.dispose();
  assert.equal(f.stopped(), 1);
});
```

- [ ] **Step 2: Run it and watch it fail**

Run:

```bash
node --test tests/agent-mode.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|Cannot find"
```

Expected: `Cannot find module`, `# fail 1`.

- [ ] **Step 3: Implement the controller**

Create `app/agent-mode.js`:

```javascript
// Контролер режиму агента («Тут»): тримає стан (середовище, спосіб, чат, пачка, текст композера), ходить у сервер через клієнт
// і віддає розмітку панелі. Чистий: ні DOM, ні `window`; клієнт і планувальник приходять ззовні, тому весь потік перевіряється у node.
// `app.js` лише вставляє `html()` у панель, передає кліки (`act`) і шле події SSE (`onEvent`). Вихід агента — ненадійний текст, його
// екранує розмітка (`agent-views.js`), не контролер.
import { newChat, applyEvent, openAsks, notWaiting } from "./agent-chat-model.js";
import { runtimeRowHTML, waysHTML, composerHTML, queueRowHTML, chatHTML } from "./agent-views.js";

export function createAgentMode({ client, task, onChange = () => {} }) {
  const st = { runtime: null, way: "outside", chatId: null, chat: newChat(), batch: { pending: [], turns: [] }, text: "", error: null, stop: null, external: false };
  const ready = () => !!(st.runtime && st.runtime.ready);
  const changed = () => { try { onChange(); } catch { /* перемальовка не валить контролер */ } };
  const guard = async (fn) => { try { st.error = null; return await fn(); } catch (e) { st.error = (e && e.code) || "error"; changed(); return null; } };

  async function loadBatch() {
    const b = await client.taskGet(task, "batch");
    st.batch = { pending: b.pending || [], turns: b.turns || [] };
  }
  function openStream() {
    if (st.stop) st.stop();
    st.chat = newChat();
    st.stop = st.chatId ? client.stream(task, st.chatId, (ev) => controller.onEvent(ev)) : null;
  }

  const controller = {
    state: st,
    async init() {
      await guard(async () => {
        st.runtime = await client.machineGet("runtime");
        const c = await client.taskGet(task, "chats");
        st.way = c.way || "outside";
        st.chatId = c.current || null;
        await loadBatch();
        if (st.way === "inside" && ready() && st.chatId) openStream();
      });
      changed();
    },
    /** Событие SSE → модель чата. `reset` перечитує пачку: хід міг закінчитися, поки клієнт відставав. */
    onEvent(ev) {
      applyEvent(st.chat, ev);
      if (ev && (ev.type === "turn" || ev.type === "reset")) loadBatch().then(changed, () => {});
      changed();
    },
    dispose() { if (st.stop) st.stop(); st.stop = null; },
    pendingCount: () => st.batch.pending.length,
    asks: () => openAsks(st.chat).length,
    inBatch: (pinId) => notWaiting(pinId, st.batch),
    setText(v) { st.text = String(v || ""); },
    html() {
      const running = st.chat.turnOpen;
      const queued = st.batch.turns.find((t) => t.state === "queued") || null;
      return `<div class="agm" data-way="${st.way}">`
        + `<div class="agm-head">${waysHTML({ way: st.way, ready: ready() })}</div>`
        + (ready() ? "" : runtimeRowHTML(st.runtime))
        + (st.way === "inside" ? `<div class="agm-chat" data-agm="chat">${chatHTML(st.chat.rows)}</div>${queued ? queueRowHTML(queued) : ""}`
          + composerHTML({ config: st.chat.config, pending: st.batch.pending.length, text: st.text, ready: ready(), running, queuedTurn: !!queued, externalWorking: st.external }) : "")
        + (st.error ? `<div class="agm-turn agm-turn--err" role="alert">${st.error.replace(/[^a-z0-9-]/gi, "")}</div>` : "")
        + `</div>`;
    },
    /** Дія кнопки (`data-agm-act`) → запит. `data` — `dataset` елемента плюс зібрані відповіді форми питання. */
    async act(name, data = {}) {
      await guard(async () => {
        switch (name) {
          case "way": {
            const r = await client.machinePost("way", { space: data.space, way: data.value });
            st.way = r.way;
            await loadBatch();
            if (st.way === "inside" && ready() && st.chatId) openStream(); else if (st.stop) { st.stop(); st.stop = null; }
            break;
          }
          case "send": {
            if (!st.chatId) st.chatId = (await client.taskPost(task, "chat", { action: "new" })).chat;
            if (!st.stop) openStream();
            const text = st.text;
            st.text = "";
            await client.taskPost(task, "send", { text, chat: st.chatId });
            await loadBatch();
            break;
          }
          case "cancel": await client.taskPost(task, "cancel", {}); break;
          case "queue-cancel": await client.taskPost(task, "queue", { cancel: true }); await loadBatch(); break;
          case "perm": await client.taskPost(task, "permission", { chat: st.chatId, request: data.request, option: data.option }); break;
          case "ask-accept": await client.taskPost(task, "answer", { chat: st.chatId, request: data.request, action: "accept", answers: data.answers || {} }); break;
          case "ask-decline": await client.taskPost(task, "answer", { chat: st.chatId, request: data.request, action: "decline" }); break;
          case "config": await client.taskPost(task, "config", { chat: st.chatId, configId: data.config, value: data.value }); break;
          case "batch-add": await client.taskPost(task, "batch", { add: data.ids || [] }); await loadBatch(); break;
          case "batch-remove": await client.taskPost(task, "batch", { remove: data.ids || [] }); await loadBatch(); break;
          case "rt-install": st.runtime = await client.machineGet("runtime"); await client.machinePost("runtime/install", {}); st.runtime = await client.machineGet("runtime?fresh=1"); break;
          case "rt-recheck": st.runtime = await client.machineGet("runtime?fresh=1"); break;
          default: break;
        }
      });
      changed();
    },
  };
  return controller;
}
```

- [ ] **Step 4: Run it green**

Run:

```bash
node --test tests/agent-mode.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# tests 7`, `# fail 0`.

- [ ] **Step 5: Mutation proof (stream conditions, chat creation, error visibility, lifecycle, routes)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" mode-streams-while-not-ready mode-send-skips-chat-create mode-text-not-cleared mode-error-swallowed mode-way-keeps-stream mode-turn-no-reload mode-dispose-leaks mode-perm-wrong-field
```

Expected: every line starts with `killed`:

```text
killed      mode-streams-while-not-ready
killed      mode-send-skips-chat-create
killed      mode-text-not-cleared
killed      mode-error-swallowed
killed      mode-way-keeps-stream
killed      mode-turn-no-reload
killed      mode-dispose-leaks
killed      mode-perm-wrong-field
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. The runner gives every mutation a throwaway `HOME` and `DEAI_HOME` and ends with an orphan check: an `ORPHAN` line is a process a mutated run left alive; kill it by PID (never by pattern) and fix the test that let it live. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 6: Commit**

```bash
git add -- app/agent-mode.js tests/agent-mode.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): agent mode controller" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/agent-mode.js tests/agent-mode.test.mjs
```


### Task 7: Mount into the agent panel (`app.js`, settings)

> **Dedicated reviewer: yes** (delegated click handling: only `data-agm-act` elements, answers read from the card, no markup from agent text). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

NOT validated by the plan author (needs the real `app.js` and a browser); the anchors below were read from the real file. The existing panel `#agent-panel` (`agentEl`) keeps showing the agent feed for «Зовні». For «Тут» a host element is appended to it and filled with `agm.html()`. `renderAgentPanel(agentEl, …)` rewrites the panel children, so the host is re-created after every `paintAgent` render. A textarea survives a re-render only if its text and caret are saved first: the controller keeps `text` (`setText` on every `input`), and the render step restores focus and caret.

**Files:**
- Modify: `app/app.js`
- Modify: `app/app-settings-view.js`

- [ ] **Step 1: Import and create the client and the per-task controller**

In `app/app.js` add next to the other imports (near `import { agentMarkSlot, … } from './agent-mark.js';`):

```javascript
import { createClient as createAgentClient, tokenFromHTML } from './agent-client.js';
import { createAgentMode } from './agent-mode.js';
import { asksByTask } from './agent-chat-model.js';
import { attachSegment } from './ds-segment.js';
```

and, right after `const agentUi = newUiState();` (line `195`):

```javascript
/* Режим агента «Тут» (A3): клієнт із токеном UI й контролер поточної задачі. Контролер живе, поки відкрита ця задача. */
const agmClient = createAgentClient({
  fetchFn: (u, o) => fetch(u, o),
  EventSourceCtor: EventSource,
  readToken: () => document.querySelector('meta[name="deai-ui"]')?.content || null,
  reloadToken: async () => tokenFromHTML(await (await fetch('/app/', { cache: 'no-store' })).text()),
});
let agm = null;
let agmKey = null;
```

- [ ] **Step 2: Ensure, paint and dispose the controller**

Add these functions after `paintAgent` (it ends with `agentSeenOpen();` and `}`):

```javascript
/** Контролер поточної задачі: нова задача чи простір — старий закриває потік, новий читає стан. */
function agmEnsure() {
  const key = `${spaceNow()?.id ?? ''}/${currentTaskId ?? ''}`;
  if (!currentTaskId) return null;
  if (agm && agmKey === key) return agm;
  agm?.dispose();
  agmKey = key;
  agm = createAgentMode({ client: agmClient, task: currentTaskId, onChange: () => agmPaint() });
  agm.init();
  return agm;
}
/** Вставити розмітку «Тут» у панель. Текст і каретка поля переживають перемальовку. */
function agmPaint() {
  if (!agentOpen || !agm) return;
  let host = agentEl.querySelector('.agm-host');
  if (!host) { host = document.createElement('div'); host.className = 'agm-host'; agentEl.appendChild(host); }
  const old = host.querySelector('[data-agm="input"]');
  const keep = old && document.activeElement === old ? { s: old.selectionStart, e: old.selectionEnd } : null;
  host.innerHTML = agm.html();
  const seg = host.querySelector('[data-agm="ways"]');
  if (seg) attachSegment(seg, { onChange: (value) => agm.act('way', { space: spaceNow()?.id ?? '', value }) });
  const inp = host.querySelector('[data-agm="input"]');
  if (inp && keep) { inp.focus(); inp.setSelectionRange(keep.s, keep.e); }
  host.querySelector('[data-agm="chat"]')?.scrollTo({ top: 1e9 });
  agentEl.classList.toggle('agm-inside', agm.state.way === 'inside');
}
```

In `paintAgent`, call `agmEnsure(); agmPaint();` as its last line (after `agentSeenOpen();`), and in `closeAgent` call `agm?.dispose(); agm = null; agmKey = null;` before `agentEl.hidden = true;`.

- [ ] **Step 3: Delegated clicks and typing**

After `bindAgentPanel(agentEl, …)` (line `3538`) add:

```javascript
/* «Тут»: делеговані кліки лише по елементах із `data-agm-act`; відповіді форми питання читаються з картки, а не з тексту агента. */
const agmAnswers = (card) => {
  const out = {};
  for (const fs of card.querySelectorAll('fieldset[data-key]')) {
    const key = fs.dataset.key;
    const vals = [...fs.querySelectorAll('input:checked')].map((i) => i.value);
    const custom = fs.querySelector('.agm-custom')?.value.trim();
    if (custom) vals.push(custom);
    out[key] = fs.dataset.multi === '1' ? vals : (vals[0] ?? '');
  }
  return out;
};
agentEl.addEventListener('click', (e) => {
  const el = e.target.closest('[data-agm-act]');
  if (!el || !agm || !agentEl.contains(el)) return;
  const act = el.dataset.agmAct;
  const data = { ...el.dataset };
  if (act === 'ask-accept') data.answers = agmAnswers(el.closest('.agm-card'));
  agm.act(act, data);
});
agentEl.addEventListener('input', (e) => { if (e.target.matches?.('[data-agm="input"]')) agm?.setText(e.target.value); });
agentEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.matches?.('[data-agm="input"]')) { e.preventDefault(); agm?.act('send'); }
});
```

Menus of the composer: the existing `ds-menu` builder expects `attachMenu` after render; call it in `agmPaint` for every `[data-agm-menu]` trigger the same way `app.js` does for its other menus (grep `attachMenu(` for the pattern) and map a chosen item to `agm.act('config', {config, value})` through the item's own `data-agm-act="config"` attributes.

- [ ] **Step 4: Runtime row in the settings**

In `app/app-settings-view.js`, find the function that builds the settings sections (grep `agentsOffer` or the section that lists the connected agents) and add one row built by `runtimeRowHTML(agm?.state.runtime)` imported from `./agent-views.js`. `rt-install` and `rt-recheck` use the same delegated handler as above (the settings dialog must therefore be inside an element the handler watches, or get its own copy of the three lines). While the dialog is open call `agm.act('rt-recheck')` once on open so the row is fresh.

- [ ] **Step 5: Smoke by hand (no automated proof yet)**

Start a throwaway canvas on a free port with the fake agent (the command of plan A2 Task 9, Step 3), open the printed URL in a browser, open the agent panel: expected, the way segment with «Тут» and «Зовні»; with the fake agent the runtime is ready, so «Тут» is enabled; type text, press «Відправити»: the answer of the fake scenario appears as a message. Kill the server by PID.

- [ ] **Step 6: The repo node suite stays green**

Run:

```bash
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail 0`. A red guard (`principle6`, i18n literals, DS tokens) is fixed in the new code.

- [ ] **Step 7: Commit**

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): mount agent mode into the agent panel and settings" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js app/app-settings-view.js
```


### Task 8: Background asks: tab dot and toast

> **Dedicated reviewer: yes** (what counts as a background ask; the toast must not leak the question text). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

NOT validated by the plan author. A permission or question that waits in a task the designer is NOT looking at must not stay silent. The server already lists them (`GET /api/agent/asks` returns `{asks: [{space, task, request, kind}]}`). `asksByTask(asks, current)` (Task 1) returns `{dots, total}` where `dots` are the `space/task` keys of OTHER tasks. The dot reuses the «agent waits» state the tab already knows; the toast says only that an agent waits in a named task, never the request text (it can contain paths). The island card and the Dock badge for asks are stage B hooks: do nothing here.

**Files:**
- Modify: `app/app.js`
- Test: `tests/agent-chat-model.test.mjs`

- [ ] **Step 1: Poll the asks with the existing status timer**

In `pollClaudeAll` (line `9211` region, the function that fills `claudeAll`) add, after `claudeAll = next;` is decided and before `paintTabs()`:

```javascript
  try {
    const a = await agmClient.machineGet('asks');
    const now = asksByTask(a.asks, { space: spaceNow()?.id ?? '', task: currentTaskId });
    agmAskTasks = new Set(now.dots);
    for (const k of now.dots) if (!agmToasted.has(k)) { agmToasted.add(k); toast(t('agmAskElsewhere', k.split('/')[1])); }
    for (const k of [...agmToasted]) if (!agmAskTasks.has(k)) agmToasted.delete(k);
  } catch (e) { /* без токена чи рантайму асків нема: вкладки живуть як жили */ }
```

Declare `let agmAskTasks = new Set(); const agmToasted = new Set();` next to `let claudeBadge = null;`. The i18n key `agmAskElsewhere` is `(task) => …` in both languages (it is part of the Task 3 block). The tab dot: in `paintTabs`, where the tab dot is decided from `claudeOf(claudeAll, …)` (grep `claudeOf(`), treat a task whose key is in `agmAskTasks` as `waiting`.

- [ ] **Step 2: Prove the pure part**

The pure rule is already tested (`asksByTask` in `tests/agent-chat-model.test.mjs`: the current task never produces a dot, two asks in one other task give ONE dot, `total` counts every ask). Run:

```bash
node --test tests/agent-chat-model.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `# fail 0`.

- [ ] **Step 3: Mutation proof (the current task never gets a dot)**

From the repo root:

```bash
python3 -B "$MUT/mutate.py" ui-asks-include-current
```

Expected: every line starts with `killed`:

```text
killed      ui-asks-include-current
```

`SURVIVED` means the guard is fictional: write the missing test, never weaken the mutation. `BAD-ANCHOR` means the code drifted from the plan: fix the anchor in `$MUT/mutate.py`. The runner gives every mutation a throwaway `HOME` and `DEAI_HOME` and ends with an orphan check: an `ORPHAN` line is a process a mutated run left alive; kill it by PID (never by pattern) and fix the test that let it live. Afterwards `git diff --stat` must show only your own work (the runner restores files).

- [ ] **Step 4: Commit**

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "feat(agent-ui): background asks show a tab dot and a toast" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- app/app.js
```


### Task 9: Live tests against the fake agent

> **Dedicated reviewer: yes** (test isolation: the seam is honoured only in an isolated run, no real claude). After the task commit, a second agent reviews the diff of this task only, before the next task starts.

NOT validated by the plan author (no Playwright in the authoring copy). The live fixture `startServer(dir, {portBase, env})` already isolates `HOME`/`DEAI_HOME`; pass the fake agent through `env.DEAI_AGENT_ADAPTER_CMD` (the seam is honoured only when the run is isolated, see plan A1 Task 7). Pick a `PORT_BASE` band nobody uses: `40000` was free at the time of writing; `tests/live-ports.test.mjs` fails on a clash, run it first.

**Files:**
- Create: `tests/live/agent-mode.test.mjs`

- [ ] **Step 1: Write the live test**

Create `tests/live/agent-mode.test.mjs`:

```javascript
/**
 * Режим агента «Тут» (A3) проти підробного ACP-агента: жодного справжнього `claude`, жодного адаптера, жодної мережі.
 *   A хід: текст у композері → «Відправити» → у чаті відповідь сценарію `turn_text`;
 *   B дозвіл: сценарій `permission` → картка лише з наданих кнопок → «Дозволити» → картка закрита;
 *   C питання: сценарій `question` → картка → «Відповісти» → хід іде далі;
 *   D спосіб: «Зовні» ховає чат і закриває потік, «Тут» повертає;
 *   E токен: після підміни токена в метатезі запит не падає (клієнт перечитує оболонку).
 */
import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { chromium } from "playwright";
import { startServer, taskFixture } from "./fixture.mjs";

const PORT_BASE = 40000;
const FAKE = (scenario) => JSON.stringify(["python3", "-B", path.join(process.cwd(), "tests/fixtures/acp/fake_agent.py"),
  path.join(process.cwd(), "tests/fixtures/acp/scenarios", `${scenario}.ndjson`)]);
const PAGE = (id) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>${id}</h1></body></html>`;

async function boot(t, off, scenario) {
  const { dir } = taskFixture({ html: PAGE, pages: ["holovna"] });
  const { child, url } = await startServer(dir, { portBase: PORT_BASE + off, env: { DEAI_AGENT_ADAPTER_CMD: FAKE(scenario) } });
  t.after(() => child.kill());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(url);
  await page.waitForSelector("#hud");
  return { page, url };
}

async function openInside(page) {
  await page.evaluate(() => document.querySelector('#hud [data-act="agent"]')?.click());
  await page.waitForSelector('#agent-panel [data-agm="ways"]');
  await page.click('#agent-panel [data-agm="ways"] [data-value="inside"]');
  await page.waitForSelector('#agent-panel [data-agm="composer"]');
}

test("A: a turn shows the scripted answer", async (t) => {
  const { page } = await boot(t, 0, "turn_text");
  await openInside(page);
  await page.fill('#agent-panel [data-agm="input"]', "do it");
  await page.click('#agent-panel [data-agm-act="send"]');
  await page.waitForSelector("#agent-panel .agm-msg--agent", { timeout: 15000 });
  assert.ok((await page.textContent("#agent-panel .agm-msg--agent")).length > 0);
});

test("B: a permission card offers only the adapter's buttons and closes after the answer", async (t) => {
  const { page } = await boot(t, 100, "permission");
  await openInside(page);
  await page.fill('#agent-panel [data-agm="input"]', "run it");
  await page.click('#agent-panel [data-agm-act="send"]');
  await page.waitForSelector("#agent-panel .agm-card--perm", { timeout: 15000 });
  const acts = await page.$$eval("#agent-panel .agm-card--perm [data-agm-act]", (els) => els.map((e) => e.dataset.option));
  assert.ok(acts.every((o) => ["allow_once", "allow_always", "reject_once"].includes(o)), acts.join());
  await page.click('#agent-panel .agm-card--perm [data-option="allow_once"]');
  await page.waitForSelector("#agent-panel .agm-card--perm .agm-card__done", { timeout: 15000 });
});

test("C: a question card is answered", async (t) => {
  const { page } = await boot(t, 200, "question");
  await openInside(page);
  await page.fill('#agent-panel [data-agm="input"]', "ask me");
  await page.click('#agent-panel [data-agm-act="send"]');
  await page.waitForSelector("#agent-panel .agm-card--ask", { timeout: 15000 });
  await page.click('#agent-panel .agm-card--ask input[type="radio"]');
  await page.click('#agent-panel .agm-card--ask [data-agm-act="ask-accept"]');
  await page.waitForSelector("#agent-panel .agm-card--ask .agm-card__done", { timeout: 15000 });
});

test("D: the way «Зовні» hides the chat, «Тут» brings it back", async (t) => {
  const { page } = await boot(t, 300, "turn_text");
  await openInside(page);
  await page.click('#agent-panel [data-agm="ways"] [data-value="outside"]');
  await page.waitForSelector('#agent-panel [data-agm="composer"]', { state: "detached" });
  await page.click('#agent-panel [data-agm="ways"] [data-value="inside"]');
  await page.waitForSelector('#agent-panel [data-agm="composer"]');
});

test("E: a stale UI token is replaced from a fresh shell and the request succeeds", async (t) => {
  const { page } = await boot(t, 400, "turn_text");
  await openInside(page);
  await page.evaluate(() => { document.querySelector('meta[name="deai-ui"]').content = "stale"; });
  await page.fill('#agent-panel [data-agm="input"]', "again");
  await page.click('#agent-panel [data-agm-act="send"]');
  await page.waitForSelector("#agent-panel .agm-msg--agent", { timeout: 15000 });
});
```

If a selector differs from the real DOM (the island button, the panel id), fix the TEST to the real DOM; if behaviour differs, fix the code.

- [ ] **Step 2: Run the port guard and the new live file**

Run:

```bash
node --test tests/live-ports.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
node --test --import ./tests/live/_env.mjs tests/live/agent-mode.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)|^not ok"
```

Expected: `# fail 0` for the guard; five passing live tests (A to E). A `not ok` here is a real finding about the wiring of Task 7: fix the wiring, not the assertion.

- [ ] **Step 3: A leftover process check**

Run:

```bash
ps -axo pid,ppid,command | grep -E "fake_agent" | grep -v grep || echo none
```

Expected: `none` (the fixture kills the canvas, the canvas reaps the agent).

- [ ] **Step 4: Commit**

```bash
git add -- tests/live/agent-mode.test.mjs
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "test(agent-ui): live tests for agent mode against the fake agent" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tests/live/agent-mode.test.mjs
```


### Task 10: Release 0.44.0: gates, hand checklist, notes

Stage A ends here. The release is NOT done until three gates pass in this order: the full unit suite, the full live suite, and the hand checklist with the REAL adapter (spec A9). The controller provides the verified licence of the adapter package for the README line; do not guess it. The controller also performs the manual lockfile step of plan A1 Task 8 before the checklist.

**Files:**
- Modify: `package.json`
- Modify: `CHANGELOG.md`
- Modify: `app/whats-new.json`
- Modify: `README.md`
- Check: `full unit suite, live suite, hand checklist`

- [ ] **Step 1: Gate 1: the full unit suite**

```bash
npm test 2>&1 | tail -15
```

Expected: every runner ends green; counts = baseline + the new tests of plans A1, A2 and A3. A red repo guard is fixed in the code.

- [ ] **Step 2: Gate 2: the full live suite**

```bash
npm run test:live 2>&1 | grep -E "^# (tests|pass|fail)|^not ok"
```

Expected: `# fail 0`. A flaky file is rerun alone once; a second failure is a real bug.

- [ ] **Step 3: Gate 3: the hand checklist with the real adapter (spec A9)**

On a real machine, with the pinned adapter installed through the settings row «Встановити», signed in to Claude Code, in a throwaway space and task. Tick each line:

```text
[ ] Runtime row says «Готово»; with node removed from PATH it says «Потрібен Node.js 22…»
[ ] Way «Тут»: send «hello»; the answer streams; the turn summary appears
[ ] Two pins in the batch: «Відправити» sends both; per-pin result lines appear; the pins are answered in the canvas
[ ] A command the agent wants to run: a permission card with only the offered buttons; «Відхилити» is respected
[ ] A question from the agent: the card shows the options; the answer reaches the agent
[ ] «Стоп» during a turn stops it within a few seconds; a background shell started by the agent is gone afterwards (ps)
[ ] Four tasks at once: three run, the fourth shows «Чекає вільного місця» and starts when a slot frees
[ ] Restart the canvas: the chat history loads; a stale page recovers its token without a manual reload
[ ] «Оновити, коли агенти закінчать» waits for the turn, then updates
[ ] Way «Зовні»: the pins go back to the open list; an external agent works as before
[ ] A pin with a screenshot is sent and the agent reads the image: no permission card appears for it
[ ] A personal user hook (add a harmless one that writes a file) does NOT fire inside a canvas chat
[ ] The agent logs under the data directory contain no account email
[ ] A bogus `ANTHROPIC_API_KEY` exported in the canvas environment does not turn the runtime row green (the login probe runs in the clean environment)
[ ] A long command (over 200 characters) shows the expander with the whole command and no «Завжди для цього»
[ ] No file outside the task directory changed; no stray process after closing the canvas
```

A failed line is a bug against stage A: stop the release, fix it with a test first.

- [ ] **Step 4: Bump the version**

In `package.json` change `"version": "0.43.1"` to `"version": "0.44.0"`. In `README.md` change the Beta line `Version 0.43.1 (07.12.2026)` to `Version 0.44.0 (DD.MM.YYYY)` with the real release date (DD.MM.YYYY).

- [ ] **Step 5: Changelog**

Add this entry at the top of `CHANGELOG.md` (below the header, above `## [0.43.1]`), with the real date:

```markdown
## [0.44.0] — DD.MM.YYYY

«Тут»: the canvas runs your own Claude Code for you, in the panel.

### Додано
- **Agent mode «Тут».** A chat in the agent panel runs the designer's own Claude Code through the Agent Client Protocol. Pins go into a batch and are sent in one turn; the answer streams in; per-pin results are written back. The ways «Тут» and «Зовні» are chosen per space.
- **Permission and question cards.** Nothing runs without a visible card; only the deai tools are allowed silently.
- **Composer menus from the adapter's own options** (model, effort, fast, mode). `bypassPermissions` is never offered.
- **Queue.** Three agents at most across the machine, one turn per task; the rest wait with a visible reason.
- **«Оновити, коли агенти закінчать»** defers an update while agents work.
- **Background asks.** A permission or question in another task shows a tab dot and a toast.

### Виправлено
- `reply` and `resolve` in the MCP tools now name the pin by its full id.
```

- [ ] **Step 6: What is new card (uk and en)**

Add an entry for `"0.44.0"` to `app/whats-new.json`, as the first key, in the same shape as the existing ones (`date`, then `uk` and `en`, each with `lead` and `groups` of `{kind, items: [{t, d}]}`). Both languages carry the same items:

```json
"0.44.0": {
  "date": "DD.MM.YYYY",
  "uk": { "lead": "Агент працює просто в канвасі.", "groups": [ { "kind": "new", "items": [
    { "t": "Режим «Тут».", "d": "Чат у панелі агента запускає ваш Claude Code. Піни йдуть пачкою, відповіді повертаються до кожного піна." },
    { "t": "Картки дозволів і питань.", "d": "Нічого не виконується без картки; кнопки лише ті, що запропонував агент." }
  ] } ] },
  "en": { "lead": "The agent works right inside the canvas.", "groups": [ { "kind": "new", "items": [
    { "t": "«Inside» mode.", "d": "A chat in the agent panel runs your own Claude Code. Pins go in one batch and each pin gets its own answer." },
    { "t": "Permission and question cards.", "d": "Nothing runs without a card; the buttons are only those the agent offered." }
  ] } ] }
},
```

The guard that compares `whats-new.json` with `CHANGELOG.md` and `package.json` must stay green.

- [ ] **Step 7: README: third-party licence line**

In `README.md`, in the License section next to the line about `commenter/`, add one line naming the adapter package `@agentclientprotocol/claude-agent-acp` and its licence AS PROVIDED BY THE CONTROLLER after reading the package's own licence file. It is installed on the designer's machine and is not bundled in this repository. If the controller has not given the licence yet, stop here.

- [ ] **Step 8: Final run of the release guards**

```bash
python3 -B -m unittest discover -s tests 2>&1 | tail -4
node --test tests/*.test.mjs 2>&1 | grep -E "^# (tests|pass|fail)"
```

Expected: `OK`, `# fail 0`.

- [ ] **Step 9: Commit**

```bash
git -c user.name=neodisa -c user.email=neodisa@users.noreply.github.com commit -m "chore(release): 0.44.0 agent mode «Тут» (stage A)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- package.json CHANGELOG.md app/whats-new.json README.md
```

- [ ] **Step 10: Hand the result back**

Report to the controller: the three gate results with counts, the hand checklist ticked or the failed lines, and anything of Tasks 7–9 that needed adaptation. The controller tags and pushes; this plan never pushes.


---

## Appendix A: mutation script (outside the repo)

Save as `$MUT/mutate.py`. Rows are `name: (file, exact fragment, replacement, test command)`.

````python
"""Mutation runner (kept OUTSIDE the repo): `python3 -B "$MUT/mutate.py" <name>... | all`, run from the repo root.
Each mutation replaces ONE fragment, runs the named test command, expects it to go RED, and always restores the file.
killed = good. SURVIVED = the guard is fictional: add a test, never weaken the mutation. BAD-ANCHOR = the code drifted: fix the anchor."""
import os
import shutil
import subprocess
import sys
import tempfile

MUTATIONS = {
    'render-text-unescaped': ('app/agent-render.js', 'return esc(raw).replace(', 'return raw.replace(', ['node', '--test', 'tests/agent-render.test.mjs']),
    'render-inline-code-unescaped': ('app/agent-render.js', '<code class="agm-code">${esc(raw.slice(tick + 1, end))}</code>', '<code class="agm-code">${raw.slice(tick + 1, end)}</code>', ['node', '--test', 'tests/agent-render.test.mjs']),
    'render-link-becomes-anchor': ('app/agent-render.js', '=> `${label} (${url})`', '=> `<a href="${url}">${label}</a>`', ['node', '--test', 'tests/agent-render.test.mjs']),
    'render-block-unescaped': ('app/agent-render.js', '<pre class="agm-pre"><code>${esc(m ? m[1] : block.replace(/^```|```$/g, ""))}</code></pre>', '<pre class="agm-pre"><code>${m ? m[1] : block}</code></pre>', ['node', '--test', 'tests/agent-render.test.mjs']),
    'ui-text-not-merged': ('app/agent-chat-model.js', 'last.id === ev.id && ev.id', 'false', ['node', '--test', 'tests/agent-chat-model.test.mjs']),
    'ui-tool-duplicates': ('app/agent-chat-model.js', 'if (row) Object.assign', 'if (false) Object.assign', ['node', '--test', 'tests/agent-chat-model.test.mjs']),
    'ui-ask-never-closes': ('app/agent-chat-model.js', 'if (row) row.answered', 'if (false) row.answered', ['node', '--test', 'tests/agent-chat-model.test.mjs']),
    'ui-send-ignores-runtime': ('app/agent-chat-model.js', '!!ready && (', 'true && (', ['node', '--test', 'tests/agent-chat-model.test.mjs']),
    'ui-batch-pin-counts-waiting': ('app/agent-chat-model.js', 'arr(batch.pending).includes(pinId) ||', '', ['node', '--test', 'tests/agent-chat-model.test.mjs']),
    'ui-asks-include-current': ('app/agent-chat-model.js', '.filter((k) => k !== cur)', '.filter(() => true)', ['node', '--test', 'tests/agent-chat-model.test.mjs']),
    'client-token-not-sent': ('app/agent-client.js', 'const headers = { "X-Deai-UI": token || "" };', 'const headers = {};', ['node', '--test', 'tests/agent-client.test.mjs']),
    'client-retries-forever': ('app/agent-client.js', 'let { res, data } = await once(method, url, body);\n    if (res.status === 403', 'let { res, data } = await once(method, url, body);\n    while (res.status === 403', ['node', '--test', 'tests/agent-client.test.mjs']),
    'client-never-retries': ('app/agent-client.js', 'if (res.status === 403 && data && data.error === "ui-token") {', 'if (false) {', ['node', '--test', 'tests/agent-client.test.mjs']),
    'client-stream-no-token': ('app/agent-client.js', '&token=${encodeURIComponent(token || "")}', '', ['node', '--test', 'tests/agent-client.test.mjs']),
    'views-bypass-offered': ('app/agent-views.js', 'opt.id !== "mode" || UI_MODES.includes(o.value)', 'true', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-perm-offers-unrequested': ('app/agent-views.js', 'const kinds = arr(row.options).map((o) => o && o.kind).filter((k) => k in BUTTON_KINDS);', 'const kinds = ["allow_once", "allow_always", "reject_once"];', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-inside-always-enabled': ('app/agent-views.js', 'disabled: !ready, why:', 'disabled: false, why:', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-ask-label-unescaped': ('app/agent-views.js', '<legend>${esc(q.label)}</legend>', '<legend>${q.label}</legend>', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-folded-tool-shown': ('app/agent-views.js', 'return row.fold ? null :', 'return false ? null :', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-user-text-unescaped': ('app/agent-views.js', '<div class="agm-user">${esc(row.text)}</div>', '<div class="agm-user">${row.text}</div>', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-send-while-running': ('app/agent-views.js', 'const send = running\n', 'const send = false\n', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-truncated-offers-always': ('app/agent-views.js', ' && !(long && k === "allow_always"));', ');', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-full-unescaped': ('app/agent-views.js', '${esc(row.full)}', '${row.full}', ['node', '--test', 'tests/agent-views.test.mjs']),
    'views-truncated-no-expander': ('app/agent-views.js', 'const long = row.truncated === true && typeof row.full === "string";', 'const long = false;', ['node', '--test', 'tests/agent-views.test.mjs']),
    'css-literal-color': ('app/agent-mode.css', '.agm-rt__ver{color:var(--ds-fg-3)', '.agm-rt__ver{color:#0a0', ['node', '--test', 'tests/agent-mode-css.test.mjs']),
    'css-rule-missing': ('app/agent-mode.css', '.agm-queue{', '.agm-queu{', ['node', '--test', 'tests/agent-mode-css.test.mjs']),
    'css-not-linked': ('app/index.html', '<link rel="stylesheet" href="agent-mode.css">', '', ['node', '--test', 'tests/agent-mode-css.test.mjs']),
    'mode-streams-while-not-ready': ('app/agent-mode.js', 'if (st.way === "inside" && ready() && st.chatId) openStream();\n      });', 'if (st.chatId) openStream();\n      });', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-send-skips-chat-create': ('app/agent-mode.js', 'if (!st.chatId) st.chatId = ', 'if (false) st.chatId = ', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-text-not-cleared': ('app/agent-mode.js', 'st.text = "";\n            await client.taskPost(task, "send"', 'await client.taskPost(task, "send"', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-error-swallowed': ('app/agent-mode.js', 'st.error = (e && e.code) || "error";', 'st.error = null;', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-way-keeps-stream': ('app/agent-mode.js', 'else if (st.stop) { st.stop(); st.stop = null; }', 'else {}', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-turn-no-reload': ('app/agent-mode.js', 'ev.type === "turn" || ev.type === "reset"', 'ev.type === "reset"', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-dispose-leaks': ('app/agent-mode.js', 'dispose() { if (st.stop) st.stop(); st.stop = null; },', 'dispose() {},', ['node', '--test', 'tests/agent-mode.test.mjs']),
    'mode-perm-wrong-field': ('app/agent-mode.js', 'option: data.option }', 'option: data.request }', ['node', '--test', 'tests/agent-mode.test.mjs']),
}


def run_one(name):
    path, old, new, cmd = MUTATIONS[name]
    src = open(path, encoding='utf-8').read()
    if src.count(old) != 1:
        return 'BAD-ANCHOR'
    open(path, 'w', encoding='utf-8').write(src.replace(old, new))
    env = dict(os.environ, HOME=tempfile.mkdtemp(prefix='mut-home-'), DEAI_HOME=tempfile.mkdtemp(prefix='mut-deai-'))     # жодна мутація не торкається справжнього дому
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=90, env=env)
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
````
