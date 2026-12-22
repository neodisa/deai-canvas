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
  const c = run([{ type: "commands", commands: [{ name: "compact", description: "d" }, { name: "x", hint: "usage" }, { name: "y", hint: 5 }, { nope: 1 }] }, { type: "closed", reason: "task-moved" }]);
  assert.deepEqual(c.commands, [{ name: "compact", description: "d", hint: "" }, { name: "x", description: "", hint: "usage" }, { name: "y", description: "", hint: "" }], "B3a: `hint` — ключ підказки з сервера; не рядок — порожній");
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
  assert.deepEqual(partsFor("usage"), ["composer"], "B3a: ліміт плану живе в примітці композера");
  for (const t of ["title", "commands", "plan", "closed", "nope", undefined, "constructor"]) assert.deepEqual(partsFor(t), [], String(t));       // `title` A2 не шле: рядка для нього нема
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

// H-1: відкрита картка дозволу чи питання стоїть у кінці, хоч би що прийшло першим — рядок чату (`pending`), історія, жива подія, `reset` чи `history reload`.
const PERM = { type: "permission", request: "r1", tool: "Write", what: "edit", target: "a.css", options: ["allow_once", "reject_once"] };
const ASK = { type: "ask", request: "q1", questions: [{ key: "q", label: "Яку?", options: [{ value: "A", label: "A" }], multi: false }] };
const HISTORY = [{ type: "user", text: "перше" }, { type: "text", id: "m1", text: "відповідь" }, { type: "turn", phase: "end", id: "t1" }, { type: "user", text: "write it" }, { type: "tool", id: "w", kind: "edit", title: "Write a.css", status: "in_progress" }];
const kinds = (c) => c.rows.map((r) => r.kind);

test("H-1: картка з рядка чату, посіяна ДО історії, стоїть після всього, що принесла історія, і одна", () => {
  const c = newChat();
  seedPending(c, [PERM]);
  for (const ev of [...HISTORY, PERM]) applyEvent(c, ev);
  assert.deepEqual(kinds(c), ["user", "text", "turnEnd", "user", "tool", "permission"]);
});

test("H-1: дві відкриті картки лишаються в кінці в порядку появи; відповіджена лишається там, де була", () => {
  const c = run([{ type: "user", text: "u" }, PERM, ASK, { type: "text", id: "m1", text: "далі" }, { type: "text", id: "m1", text: " ще" }]);
  assert.deepEqual(kinds(c), ["user", "text", "permission", "ask"]);
  assert.equal(c.rows[1].text, "далі ще", "шматки одного повідомлення зливаються й під карткою");
  applyEvent(c, { type: "permission.done", request: "r1", outcome: "allow_once" });
  applyEvent(c, { type: "tool", id: "w", kind: "edit", title: "Write", status: "completed" });
  assert.deepEqual(kinds(c), ["user", "text", "permission", "tool", "ask"], "відповіджена картка не їде в кінець, відкрита — лишається останньою");
});

test("H-1: картка «в дорозі» (натиснута, ще без підсумку) лишається в кінці", () => {
  const c = run([{ type: "user", text: "u" }, PERM]);
  markAnswering(c, "permission", "r1");
  applyEvent(c, { type: "text", id: "m1", text: "x" });
  assert.deepEqual(kinds(c), ["user", "text", "permission"]);
});

test("H-1: `history reload` і `reset` — і знову картка з рядка чату: у кінці, один раз", () => {
  for (const drop of [{ type: "history", phase: "reload" }, { type: "reset" }]) {
    const c = run([...HISTORY, PERM]);
    applyEvent(c, drop);
    seedPending(c, [PERM]);
    for (const ev of HISTORY) applyEvent(c, ev);
    applyEvent(c, PERM);
    assert.equal(kinds(c).at(-1), "permission", drop.type);
    assert.equal(kinds(c).filter((k) => k === "permission").length, 1, drop.type);
  }
});

test("H-1: один збій — один алерт і тоді, коли після рядка помилки стоїть відкрита картка", () => {
  const c = run([PERM, { type: "error", kind: "auth", text: "" }, { type: "turn", phase: "end", id: "t", error: "auth" }]);
  assert.equal(c.rows.find((r) => r.kind === "turnEnd").dup, true);
});

test("дві відкриті картки: відповіли на другу — перша не лишається посеред чату, а стоїть у кінці, поки чекає", () => {
  const c = newChat(), order = () => c.rows.map((r) => (r.request ? `${r.request}:${r.answered ?? "open"}` : r.kind)).join(" ");
  const card = (request) => applyEvent(c, { type: "permission", request, title: "x", options: [] });
  applyEvent(c, { type: "text", id: "m1", text: "a" }); card("r1"); card("r2"); card("r3");
  applyEvent(c, { type: "permission.done", request: "r2", outcome: "allow_once" });
  assert.equal(order(), "text r2:allow_once r1:open r3:open");
  applyEvent(c, { type: "tool", id: "t1", kind: "edit", title: "x", status: "completed", locations: [] });
  assert.equal(order(), "text r2:allow_once tool r1:open r3:open");
  applyEvent(c, { type: "permission.done", request: "r1", outcome: "reject_once" });
  assert.equal(order(), "text r2:allow_once tool r1:reject_once r3:open");
  applyEvent(c, { type: "permission.done", request: "r1", outcome: "reject_once" });
  assert.equal(order(), "text r2:allow_once tool r1:reject_once r3:open", "повторна звістка нічого не рухає");
});
