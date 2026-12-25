// Картки режиму агента: коментар для агента — рядок зі своїм шляхом до нього. Модель з'єднує два джерела за id піна: секції панелі (`panelModel`: піни,
// командні, правки флоу, тюнер) і пачку сервера (`batch`: живі ходи, позначки віддачі, чи хтось слухає). Чистий: ні DOM, ні мережі.
const arr = (x) => (Array.isArray(x) ? x : []);

/** Ключ картки в маршрутах `cards/*`. */
export const cardKey = (pinId) => `local:${pinId}`;

/** Імʼя тримача для людини; внутрішній номер MCP-сервера (`mcp-…`) дизайнерові нічого не каже. */
const holderName = (who) => (/^mcp-[0-9a-f]+$/.test(String(who || "")) ? "" : String(who || ""));

/** Хто слухає: сервер шле рядок стану або `{state, who}`; імʼя — лише те, що прийшло (`""` — невідоме, не вгадуємо). */
export const listenerOf = (x) => ({ state: typeof x === "string" ? x : typeof x?.state === "string" ? x.state : "nobody", who: holderName(x?.who) });

const agentReplies = (item) => arr(item.thread).filter((m) => m && m.who === "agent").length;

/** Групи переліку в порядку показу. */
export const GROUPS = Object.freeze(["waiting", "work", "open", "flow", "team"]);
const OF_STATE = Object.freeze({ ask: "waiting", waiting: "waiting", working: "work", queued: "work", taken: "work", open: "open", unheard: "open", gone: "open" });

function pinRow(item, { turns, pending, handed, listener, asking }) {
  const mine = turns.filter((t) => t && arr(t.pins).includes(item.id));
  const turn = mine.find((t) => t.state === "running") || mine[0] || null;
  const base = { send: false, cancel: false, askChat: null, who: "", inChat: pending.includes(item.id), key: cardKey(item.id) };
  if (turn) {
    const card = turn.card === base.key;
    const state = turn.state !== "running" ? "queued" : asking?.has(turn.chat) ? "ask" : "working";
    return { ...base, state, cancel: card, askChat: state === "ask" ? turn.chat : null };
  }
  if (item.state === "done" || item.state === "withdrawn") return { ...base, state: "done" };
  const mark = handed.find((h) => h && h.card === base.key);
  if (mark && !mark.taken) return { ...base, state: listener === "nobody" ? "unheard" : "queued", cancel: true };
  if (mark && !(agentReplies(item) > (mark.taken.replies | 0))) {
    return mark.gone ? { ...base, state: "gone", send: true, cancel: true } : { ...base, state: "taken", cancel: true, who: holderName(mark.who === undefined ? mark.taken.by?.who : mark.who), since: Number(mark.taken.at) || 0 };
  }
  /* Агент відповів на віддану картку: поки позначка є, картку хтось тримає — і її можна забрати. */
  const cancel = !!mark;
  if (item.state === "awaiting") return { ...base, state: "waiting", cancel };
  return { ...base, state: "open", send: true, cancel };
}

/** Рядок без ключа картки (правка флоу, тюнер, командний коментар): стан — з самого елемента, «↑» нема. */
const plainRow = (item) => ({ send: false, cancel: false, askChat: null, who: "", inChat: false, key: null,
  state: item.state === "done" || item.state === "withdrawn" ? "done" : item.state === "awaiting" ? "waiting" : item.state === "working" ? "working" : "plain" });

/**
 * `sections` — `{awaiting, queue, done}` моделі панелі; `batch` — відповідь `GET batch`; `asking` — чати з відкритим запитом; `recent` — ключі рядків, що
 * закрились, відколи складку «Готові» востаннє чіпали. → `{groups: [{id, rows: [{item, state, send, cancel, …}]}], done, sendKeys, count}`.
 * `sendKeys` — ключі рядків із «↑» у порядку показу («Віддати всі · N»); `count` — усе поза «Готові».
 */
export function cardsModel({ sections, batch = {}, asking = null, recent = null }) {
  const ctx = { turns: arr(batch.turns).filter((t) => t && typeof t === "object"), pending: arr(batch.pending), handed: arr(batch.handed).filter((h) => h && typeof h === "object"),
    listener: listenerOf(batch.listener).state, asking };
  const rows = [...arr(sections.awaiting), ...arr(sections.queue), ...arr(sections.done)].map((item) => ({ item, ...(item.source === "pin" ? pinRow(item, ctx) : plainRow(item)) }));
  /* Піни в групі — за номером: у цьому порядку їх і віддає «Віддати всі». */
  rows.sort((a, b) => (a.item.source === "pin" && b.item.source === "pin" ? (a.item.n ?? 0) - (b.item.n ?? 0) : 0));
  const groupOf = (r) => (r.state === "plain" ? (r.item.source === "team" ? "team" : "flow") : OF_STATE[r.state]);
  const groups = GROUPS.map((id) => ({ id, rows: rows.filter((r) => r.state !== "done" && groupOf(r) === id) })).filter((g) => g.rows.length);
  const done = rows.filter((r) => r.state === "done").map((r) => ({ ...r, recent: recent?.has(r.item.key) === true }));
  return { groups, done, sendKeys: groups.flatMap((g) => g.rows).filter((r) => r.send).map((r) => r.key), count: rows.length - done.length };
}

/** Число на пілюлі: картки, що чекають на дизайнера, і чати з відкритим запитом; запит, який уже видно на картці, вдруге не лічиться. */
export function waitingCount(model, asking) {
  const waiting = model.groups.find((g) => g.id === "waiting")?.rows ?? [];
  return waiting.length + [...asking].filter((c) => !waiting.some((r) => r.askChat === c)).length;
}

const SAY = Object.freeze({ ask: "agkSayWaiting", waiting: "agkSayWaiting", done: "agkSayDone", queued: "agkQueued", working: "agkWorking" });
/**
 * Зміни стану карток словами для читача екрана. `before` — `Map` ключ → стан з минулого разу (`null` — перший показ: нічого не кажемо).
 * → `{states, lines}`; кажемо лише про стани, які дизайнер бачить як подію (не кожен крок агента).
 */
export function cardChanges(before, model, t) {
  const rows = [...model.groups.flatMap((g) => g.rows), ...model.done];
  const states = new Map(rows.map((r) => [r.item.key, r.state]));
  const lines = !before ? [] : rows.filter((r) => before.has(r.item.key) && before.get(r.item.key) !== r.state && Object.hasOwn(SAY, r.state) && Number.isInteger(r.item.n))
    .map((r) => t("agkSay", r.item.n, t(SAY[r.state])));
  return { states, lines };
}
