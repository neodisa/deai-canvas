// Модель чату агента: потік подій сервера → список рядків для розмітки. Чиста: ні DOM, ні мережі. Рядків UI тут нема (лише ключі для `t()`).
// Події (A2): text|thought{id,text} · user{text,turn,pins,replay?} · tool{id,kind,title,status:in_progress|completed|failed|stopped,fold,tail} · plan · permission|ask{request,…}
//       · permission.done|ask.done{request,outcome} · turn{phase:'start'|'end',id,state,error,results,usage,cost,denials,contextWindow} · state{state} · error{kind,text}
//       · config{sessionId,model,mode,effort,held,pending,tools} · usage{used,size,cost,rate} · commands · silent · closed{reason} · history{phase:'reload'} · reset.
// `history reload` хаб кладе перед повтором власного журналу Deai (відкриття закритого чату): показана історія скидається, повтор (`replay:true`) іде за ним. `reset` — кадр потоку:
// клієнт відстав за кільце, і ВСЕ кільце йде за ним, тож чат перебудовується з нуля. Події `title` у стрімі нема, `think`/`switch_mode` теж, статусу `pending` у інструмента нема.
const arr = (x) => (Array.isArray(x) ? x : []);

export const newChat = () => ({ rows: [], byId: new Map(), closedReq: new Set(), state: "closed", usage: null, config: null, commands: [], closedReason: null, open: new Set(), turnOpen: false, pendingError: null, gap: false, gone: false, stateSeen: false });
const obj = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});

/** Картка дозволу чи питання без підсумку (зокрема «в дорозі»: натиснута, відповіді ще нема). */
export const isOpenCard = (r) => (r.kind === "permission" || r.kind === "ask") && (r.answered === null || r.answered === "pending");

/** Накопичити подію в стані чату (мутує й повертає `chat`). `reset` — чистий аркуш: клієнт відстав за кільце й перечитує потік із нуля. */
export function applyEvent(chat, ev) {
  if (!ev || typeof ev !== "object") return chat;
  /* Відкрита картка стоїть у кінці: вона чекає на дизайнера, а рядок чату (`pending`) сіє її ще до історії. Усе інше лягає ПЕРЕД відкритими картками; відповіджена лишається там, де була. */
  const tail = () => { let i = chat.rows.length; while (i && isOpenCard(chat.rows[i - 1])) i -= 1; return i; };
  const lastRow = () => chat.rows[tail() - 1];
  const push = (row) => { chat.rows.splice(isOpenCard(row) ? chat.rows.length : tail(), 0, row); return row; };
  switch (ev.type) {
    case "reset": return Object.assign(chat, newChat(), { gap: true, config: chat.config });   // налаштування лишаються: старе `config` могло випасти з кільця
    case "history": {
      // повтор історії: рядки, відкриті запити й невдача ходу — про старий показ; стан, налаштування й лічильник лишаються
      if (ev.phase === "reload") Object.assign(chat, { rows: [], byId: new Map(), turnOpen: false, pendingError: null });
      break;
    }
    case "user": push({ kind: "user", text: String(ev.text || ""), pins: arr(ev.pins), replay: !!ev.replay, turn: ev.turn || null, ...(typeof ev.command === "string" ? { command: ev.command } : {}), ...(Array.isArray(ev.context) ? { context: ev.context } : {}), ...(Array.isArray(ev.replies) ? { replies: ev.replies, rest: String(ev.rest || "") } : {}) }); break;
    case "compacted": push({ kind: "compacted" }); if (chat.usage) chat.usage = { ...chat.usage, used: null }; break;
    case "text": case "thought": {
      const last = lastRow();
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
    case "permission": case "ask": {
      if (chat.byId.has(ev.type + ":" + ev.request)) break;          // подія потоку й рядок `pending` чату — одна картка; закриту `.done` не відкриваємо знову
      chat.byId.set(ev.type + ":" + ev.request, push(Object.assign({ kind: ev.type, answered: null }, ev)));
      break;
    }
    case "permission.done": case "ask.done": {
      const row = chat.byId.get(ev.type.split(".")[0] + ":" + ev.request);
      if (row) {
        // відповіджена стає ПЕРЕД рештою відкритих: інакше перша з двох, коли відповіли на другу, лишилась би посеред чату
        if (isOpenCard(row)) { const at = tail(); chat.rows.splice(chat.rows.indexOf(row), 1); chat.rows.splice(at, 0, row); }
        row.answered = ev.outcome || "done";
      }
      chat.closedReq.add(String(ev.request));                    // `.done` без картки (запит без живого ходу A2 відхиляє мовчки) рядка не створює, але запит закритий: застарілий `pending` його не відкриє
      break;
    }
    case "turn":
      chat.turnOpen = ev.phase === "start";
      if (ev.phase === "end") {
        if (ev.model) chat.answered = ev.model;                  // хто відповів; хід без відповіді попереднього не стирає
        // одна невдача — один рядок: помилка, що прийшла під час ходу, іде в підсумок ходу, а не окремою карткою
        const had = chat.pendingError;
        const err = ev.error ? (had || { errKind: String(ev.error), text: "" }) : null;
        chat.pendingError = null;
        // Збій ДО ходу (немає `turn start`): окремий рядок `error` уже стоїть в історії (для `gone` — з «Видалити»), а підсумок ходу приходить з тим самим видом помилки.
        // Підсумок позначаємо `dup` і не малюємо: один збій — ОДИН алерт.
        const last = lastRow();
        const dup = !!(err && !had && last && last.kind === "error" && last.errKind === err.errKind);
        // `usage`, `cost`, `denials`, `contextWindow` — про хід: зберігаємо (їх читає A4), нічого не малюємо
        push({ kind: "turnEnd", dup, state: ev.state || null, error: err, cancelled: !!ev.cancelled, results: ev.results || {}, turn: ev.id || null,
          usage: ev.usage || null, cost: ev.cost || null, denials: arr(ev.denials), contextWindow: ev.contextWindow || null });
      }
      break;
    case "state": chat.stateSeen = true; chat.state = String(ev.state || ""); chat.closedReason = null; if (chat.state !== "error") chat.gone = false; break;
    case "error": {
      const e = { errKind: String(ev.kind || ""), text: String(ev.text || "") };
      if (e.errKind === "protocol") break;                       // окрема помилка протоколу не фатальна й нічого не малює (контролер пише `console.warn`); хід, що нею закінчився, несе власний `error` у `turn`
      // Помилка з повтору журналу — ІСТОРІЯ: вона не робить розмову `gone` і не ставить чат у живий збій (повтор приходить і для давно вирішених невдач).
      if (e.errKind === "gone" && !ev.replay) chat.gone = true;   // розмову вже не відкрити (транскрипт зник): «Перезапустити» не допоможе, лише «Видалити»
      if (chat.turnOpen) chat.pendingError = e;                 // піде в підсумок ходу
      else push(Object.assign({ kind: "error", replay: !!ev.replay }, e));
      break;
    }
    // Налаштування чату (A2: без `options`, без швидкого режиму). `held` — відкладене до наступного ходу, `pending` — запитане й ще не застосоване; `tools` інтерфейсу не потрібні.
    case "config":
      if (chat.usage && chat.config && (ev.model || null) !== chat.config.model) chat.usage = { ...chat.usage, size: null };      // інша модель — інший розмір вікна
      chat.config = { sessionId: ev.sessionId || null, model: ev.model || null, mode: ev.mode || null, effort: ev.effort || null, ...(ev.autoCompact ? { autoCompact: ev.autoCompact } : {}), held: obj(ev.held), pending: obj(ev.pending) };
      break;
    case "usage": chat.usage = { used: ev.used ?? chat.usage?.used ?? null, size: ev.size ?? chat.usage?.size ?? null, cost: ev.cost || null, rate: ev.rate || null }; break;
    case "commands": chat.commands = arr(ev.commands).filter((c) => c && typeof c.name === "string").map((c) => ({ name: c.name, description: String(c.description || ""), hint: typeof c.hint === "string" ? c.hint : "" })); break;
    case "closed": chat.stateSeen = true; chat.state = "closed"; chat.closedReason = String(ev.reason || "closed"); break;     // `task-moved` — тихе перевідкриття (рядка в чаті нема)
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
  }
  return chat;
}

/**
 * Які частини панелі міняє подія SSE: `chat` (історія), `composer` (кнопки, меню, пачка). Подія, що нічого не малює (`title`, `commands`, `plan`),
 * не перемальовує нічого: інакше кожна з них стирала б недообрану картку питання (радіо, свій текст).
 */
const CHAT_EVENTS = new Set(["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "silent", "history", "reset", "compacted", "picture"]);
const COMPOSER_EVENTS = new Set(["turn", "state", "config", "reset", "history", "user", "usage", "compacted"]);   // `usage` — рядок про ліміт плану (B3a) і кільце контексту; `compacted` — кільце
export const partsFor = (type) => [...(CHAT_EVENTS.has(type) ? ["chat"] : []), ...(COMPOSER_EVENTS.has(type) ? ["composer"] : [])];

/** Показане значення налаштування: відкладене під час ходу (`held`) → чекає наступного запуску (`pending`) → застосоване. Позначка «з наступного ходу» —
 *  лише для `held`: у спокої вибране й так діє з першого ж повідомлення. */
export function shownOf(config, key) {
  const cfg = config || {};
  const held = cfg.held && typeof cfg.held === "object" ? cfg.held[key] : null;
  const pend = cfg.pending && typeof cfg.pending === "object" ? cfg.pending[key] : null;
  const cur = cfg[key] ?? null;
  const value = held ?? pend ?? cur;
  return { value, later: held != null };
}

/** Відновити відкриті картки з рядка чату (`pending`: поля події + `request` і `type`) — після перезавантаження вкладки, `reset` і `history reload`. Ідемпотентно. */
export function seedPending(chat, pending) {
  for (const p of arr(pending)) {
    if (!p || (p.type !== "permission" && p.type !== "ask") || typeof p.request !== "string" || chat.closedReq.has(p.request)) continue;
    applyEvent(chat, Object.assign({}, p));
  }
  return chat;
}

/** Картка запиту «в дорозі»: кнопки зникають одразу (другий клік не шле другий запит), підсумок прийде подією `.done`; `on: false` повертає картку, коли запит не вдався. */
export function markAnswering(chat, type, request, on = true) {
  const row = chat.byId.get(type + ":" + request);
  if (!row) return false;
  if (on) { if (row.answered !== null) return false; row.answered = "pending"; }
  else if (row.answered === "pending") row.answered = null;
  return true;
}

/** Відкриті запити до дизайнера в цьому чаті (картки без відповіді). */
export const openAsks = (chat) => chat.rows.filter((r) => (r.kind === "permission" || r.kind === "ask") && r.answered === null);

/** Ключ підпису рядка черги: чому хід ще не стартував. */
export const queueKey = (turn) => (!turn || turn.state !== "queued" ? null : turn.reason === "task" ? "agmQueueTask" : "agmQueueSlot");

/** Назва чату в підписі черги: не довша за 40 знаків, без зайвих пробілів. */
const shortTitle = (s) => { const x = String(s || "").replace(/\s+/g, " ").trim(); return x.length > 40 ? `${x.slice(0, 39)}…` : x; };
/** Текст причини, чому хід ще не стартував (`t` — словник): місце, задача або «в чаті X агент ще працює»; без ходу в черзі — `""`. Один для рядка черги й підказки торця. */
export function queueWhy(turn, t) {
  const key = queueKey(turn);
  if (!key) return "";
  const wf = turn.waitingFor && typeof turn.waitingFor === "object" ? turn.waitingFor : null;
  return key === "agmQueueTask" && wf ? t("agmQueueTaskChat", shortTitle(wf.title) || t("agmHistUntitled")) : t(key);
}

/** Ключ підпису результату піна (`done|question|back|deleted`). */
const RESULT_KEYS = Object.freeze({ done: "agmResDone", question: "agmResQuestion", back: "agmResBack", deleted: "agmResDeleted" });
export const resultKey = (r) => (Object.hasOwn(RESULT_KEYS, r) ? RESULT_KEYS[r] : null);        // `constructor` і подібні — не результат (прототип не годиться)

/** Підсумок ходу для рядка під чатом: скільки пінів у якому результаті. */
export function resultCounts(results) {
  const out = { done: 0, question: 0, back: 0, deleted: 0 };
  for (const v of Object.values(results || {})) if (Object.hasOwn(out, v)) out[v] += 1;
  return out;
}

/** Чи можна відправити: є що слати, рантайм готовий. */
export const canSend = ({ pending = 0, text = "", ready = false, queuedTurn = false }) => !!ready && (pending > 0 || String(text).trim() !== "" || queuedTurn);

/** Піни, що не мають лічитися «очікує агента», коли вони в пачці/ході (щоб Dock-бейдж не брехав). */
export const notWaiting = (pinId, batch) => !!batch && (arr(batch.pending).includes(pinId) || arr(batch.turns).some((t) => !String(t.card || "").startsWith("team:") && arr(t.pins).includes(pinId)));   // хід картки команди про місцевий пін того самого id нічого не каже

/** Відкриті запити на всій машині → крапка вкладки задачі та тост фонової задачі. */
export function asksByTask(asks, current) {
  const by = new Map();
  for (const a of arr(asks)) { const k = a.space + "/" + a.task; by.set(k, (by.get(k) || 0) + 1); }
  const cur = current ? current.space + "/" + current.task : null;
  return { dots: [...by.keys()].filter((k) => k !== cur), total: arr(asks).length };
}

/** Скинути картку «Агент мовчить» («Чекати далі»): рядок лишається в історії, кнопки зникають. */
export function dismissSilent(chat) {
  for (const r of chat.rows) if (r.kind === "silent") r.dismissed = true;
  return chat;
}

/** Що агент робить просто зараз: останній інструмент без завершення → `{kind, title, where}`; інакше `null`. */
export function activity(chat) {
  for (let i = chat.rows.length - 1; i >= 0; i--) {
    const r = chat.rows[i];
    if (r.kind === "user" || r.kind === "turnEnd") return null;
    if (r.kind === "tool" && r.status === "in_progress") return { kind: r.tool || "other", title: r.title || "", where: arr(r.locations)[0] || "" };
  }
  return null;
}

/** Рядки чату → блоки показу: службові рядки (інструменти й роздуми) між видимими об'єднуються в один блок «Деталі». */
export function groupRows(rows) {
  const out = [];
  for (const r of arr(rows)) {
    if (r.kind === "tool" || r.kind === "thought") {
      const last = out[out.length - 1];
      if (last && last.kind === "details") last.rows.push(r);
      else out.push({ kind: "details", rows: [r], key: "d" + out.length });
    } else out.push(r);
  }
  return out;
}

/** Текст відмови моста дозволів (`DENY_TEXT` у `bin/deai-permission-mcp.py`): міст не зміг спитати дизайнера, і Claude Code повертає його як помилку інструмента. Хвіст результату (`tail` події `tool`) його несе. */
export const BRIDGE_DENIED_TEXT = "Deai could not ask the designer";
export const bridgeDenied = (row) => !!row && row.kind === "tool" && row.status === "failed" && String(row.tail || "").includes(BRIDGE_DENIED_TEXT);

/** Чат у помилці процесу (адаптер упав) — картка «Перезапустити». Розмова, якої вже нема (`gone`), перезапуску не має: рядок помилки пропонує «Видалити». */
export const crashed = (chat) => chat.state === "error" && !chat.gone;

/** Результати пінів останнього відправленого ходу: `[{id, n, text, result}]` за рядком `user` і `results` кінця ходу. */
export function pinResults(userRow, results) {
  return arr(userRow && userRow.pins).map((p) => ({ id: p.id, n: p.n, text: p.text || "", result: (results || {})[p.id] || null }));
}

/**
 * Тост про запити у ФОНОВИХ задачах: `{fresh, seen}`. `fresh` — запити не з поточної задачі, яких ще не показували (`seen` — ключі минулого виклику; `current` `null` — нічого не виключається);
 * `seen` — ключі, що лишились у списку (запит, що зник, забувається). Ключ — простір/задача/запит: ідентифікатори задач повторюються між просторами.
 */
export function askToasts(asks, current, seen) {
  const cur = current ? `${current.space}/${current.task}` : null;
  const now = new Set();
  const fresh = [];
  for (const a of arr(asks)) {
    if (!a || typeof a !== "object") continue;
    if (`${a.space}/${a.task}` === cur && (current.chat == null || a.chat === current.chat)) continue;   // картка видна лише для чату, який показує панель: запит іншого чату тієї ж задачі тосту потребує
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
