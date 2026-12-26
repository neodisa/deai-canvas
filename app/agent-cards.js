// Картки режиму агента: коментар для агента — рядок зі своїм шляхом до нього. Модель з'єднує два джерела за id піна: секції панелі (`panelModel`: піни,
// командні, правки флоу, тюнер) і перелік карток сервера (`GET cards`: стан кожної картки вже виведений там). Чистий: ні DOM, ні мережі.
const arr = (x) => (Array.isArray(x) ? x : []);

/** Ключ картки в маршрутах `cards/*`. */
export const cardKey = (pinId) => `local:${pinId}`;

/** Імʼя тримача для людини; внутрішній номер MCP-сервера (`mcp-…`) дизайнерові нічого не каже. */
const holderName = (who) => (/^mcp-[0-9a-f]+$/.test(String(who || "")) ? "" : String(who || ""));

/** Хто слухає: сервер шле рядок стану або `{state, who}`; імʼя — лише те, що прийшло (`""` — невідоме, не вгадуємо). */
export const listenerOf = (x) => ({ state: typeof x === "string" ? x : typeof x?.state === "string" ? x.state : "nobody", who: holderName(x?.who) });

/** Групи переліку в порядку показу. */
export const GROUPS = Object.freeze(["waiting", "work", "open", "flow", "team"]);
const OF_STATE = Object.freeze({ said: "waiting", missed: "waiting", ask: "waiting", waiting: "waiting", working: "work", queued: "work", taken: "work", open: "open", returned: "open", unheard: "open", gone: "open" });

/** Стан рядка піна з картки сервера `c` (`agent_cards.state_of`); картки ще нема у відповіді — пін відкритий. */
function pinRow(item, { cards, pending, listener, held }) {
  const key = cardKey(item.id), c = cards.get(key) || null;
  const base = { key, send: false, cancel: false, askChat: null, ask: null, who: "", since: 0, inChat: pending.includes(item.id), chat: c?.chat || null,
    reason: "", resetsAt: null, wait: "", step: null, picture: c?.picture || null, unread: c?.unheard === true, unsent: typeof c?.unsent === "string" ? c.unsent : "", next: typeof c?.next === "string" ? c.next : "", words: typeof c?.words === "string" ? c.words : "" };
  /* На готовий рядок саме відповідають (пін уже відкрито, картку ще не віддано): рядок стоїть як був — без стрибка через «Відкриті». */
  if (held?.has(key)) return { ...base, state: "done", fresh: true, picture: held.get(key) };
  const mine = c?.via !== "chat";                                  // хід чату з цим піном картка не знімає
  if (c?.state === "queued") return { ...base, state: "queued", cancel: mine, wait: c.wait || "" };
  if (c?.state === "working" && c.by !== "outside") return { ...base, state: "working", cancel: mine, step: c.step || null };
  if (c?.state === "waiting" && c.on === "words") return { ...base, state: "said", send: true };   // агент відповів словами й коментар не закрив: відповідь іде розмові картки
  if (c?.state === "waiting" && c.on !== "reply") return { ...base, state: "ask", cancel: mine, ask: c.request || null, askChat: c.request?.chat || null, who: holderName(c.who) };
  if (c?.state === "done" && base.unsent) return { ...base, state: "missed", send: true };   // агент закрив пін, не почувши останніх слів: чекає на дизайнера
  if (item.state === "done" || item.state === "withdrawn") return { ...base, state: "done" };
  if (c?.state === "handed") return { ...base, state: listener === "nobody" ? "unheard" : "queued", cancel: true };
  if (c?.state === "working") {
    const held = { ...base, cancel: true, who: holderName(c.who), since: Number(c.since) || 0 };
    return c.gone ? { ...held, state: "gone", send: true } : { ...held, state: "taken" };
  }
  if (c?.state === "waiting") return { ...base, state: "waiting", cancel: "who" in c, who: holderName(c.who) };   // поле `who` є лише в картки, яку хтось тримає
  if (item.state === "awaiting") return { ...base, state: "waiting" };                                            // файл пінів новіший за відповідь переліку
  if (c?.state === "returned") return { ...base, state: "returned", send: true, reason: c.reason || "" };
  return { ...base, state: "open", send: true, reason: c?.state === "open" ? c.reason || "" : "", resetsAt: c?.resetsAt ?? null };
}

/** Рядок без ключа картки (правка флоу, тюнер, командний коментар): стан — з самого елемента, «↑» нема. */
const plainRow = (item) => ({ send: false, cancel: false, askChat: null, ask: null, who: "", inChat: false, key: null, picture: null,
  state: item.state === "done" || item.state === "withdrawn" ? "done" : item.state === "awaiting" ? "waiting" : item.state === "working" ? "working" : "plain" });

/**
 * `sections` — `{awaiting, queue, done}` моделі панелі; `cards` — картки з відповіді `GET cards`; `pending` — піни в чипі чату; `listener` — чи хтось чекає
 * на віддані картки; `recent` — ключі рядків, що закрились, відколи складку «Готові» востаннє чіпали. → `{groups: [{id, rows: [{item, state, send, cancel, …}]}],
 * done, sendKeys, count}`. `sendKeys` — ключі рядків «Відкритих» із «↑» у порядку показу («Віддати всі · N»; картка, що чекає на дизайнера, іде лише своєю «↑»); `count` — усе поза «Готові».
 */
export function cardsModel({ sections, cards = [], pending = [], listener = "nobody", recent = null, held = null }) {
  const ctx = { cards: new Map(arr(cards).filter((c) => c && typeof c === "object").map((c) => [c.card, c])), pending: arr(pending), listener: listenerOf(listener).state, held };
  const rows = [...arr(sections.awaiting), ...arr(sections.queue), ...arr(sections.done)].map((item) => ({ item, ...(item.source === "pin" ? pinRow(item, ctx) : plainRow(item)) }));
  /* Піни в групі — за номером: у цьому порядку їх і віддає «Віддати всі». */
  rows.sort((a, b) => (a.item.source === "pin" && b.item.source === "pin" ? (a.item.n ?? 0) - (b.item.n ?? 0) : 0));
  const groupOf = (r) => (r.state === "plain" ? (r.item.source === "team" ? "team" : "flow") : OF_STATE[r.state]);
  const groups = GROUPS.map((id) => ({ id, rows: rows.filter((r) => r.state !== "done" && groupOf(r) === id) })).filter((g) => g.rows.length);
  const done = rows.filter((r) => r.state === "done").map((r) => ({ ...r, recent: r.fresh === true || recent?.has(r.item.key) === true }));
  return { groups, done, sendKeys: (groups.find((g) => g.id === "open")?.rows ?? []).filter((r) => r.send).map((r) => r.key), count: rows.length - done.length };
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
