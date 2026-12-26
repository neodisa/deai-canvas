// app/outside-model.js
/**
 * «Зовні» і все, що не «Тут» (B3a, O1–O3, O6, C9): ЯКЕ число показує нейтральний торець пігулки (`agent.count`) і чи показує його взагалі. Одна чиста функція —
 * на неї дивляться «Зовні» на сторінці задачі, «Флоу», «Огляд» і «Дім» (там агентного режиму нема, але панель правок лишається): число не розходиться між екранами.
 * Ні DOM, ні мережі, ні `t`.
 *
 * Правила. `inside` («Тут», `agm.way() === 'inside'`) — число, як було до B3a (`awaiting`, інакше `open`): «Тут» не змінюється для дизайнера, що «Зовні» не відкриває.
 * Інакше: число — коментарі агента, що ЧЕКАЮТЬ (`fresh`: відкриті, нікому не віддані); ті, що в роботі, ті, на які агент відповів, і ті, що в пачці, не лічаться;
 * у «Зовні» на сторінці задачі пакет тюнера не лічиться й на картку не йде (агенту у вікні його не віддає жоден інструмент), а «Флоу», «Огляд» і «Дім» лічать усі рядки панелі; «коментарів» у назві — лише коли всі пораховані є коментарями; нуль — торця нема; поки картка «агент у вашому вікні» чи панель відкриті (`open`) — торця теж нема: число видно в чипах картки чи в рядках панелі.
 */
import { listenerOf } from "./agent-cards.js";
import { agentRows } from "./setup-model.js";

const num = (x) => { const n = Number(x); return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0; };   // ціле ≥ 0; ∞, NaN, сміття — 0

/**
 * `sum` — `summaryOfSources` (`open`, `awaiting`, `fresh`, `working`); `inside` — спосіб «Тут» на сторінці задачі; `open` — агент відкритий де завгодно (картка над острівцем, панель).
 * → `{ count, key }`: число для `islandAgentModel` (0 — торця нема) і ключ назви пігулки: «Тут» і екрани без агентного режиму (Флоу, Огляд, Дім: там число — правки флоу, не коментарі) лишають старий нейтральний `islCountWaiting` («чекають: N»); `islCountOutside` («N коментарів чекають») — лише на сторінці задачі зі способом «Зовні» (`outside`).
 */
export function outsideModel({ sum = {}, inside = false, outside = false, open = false } = {}) {
  if (inside) return { count: num(sum.awaiting) > 0 ? num(sum.awaiting) : num(sum.open), key: "islCountWaiting" };
  if (!outside) return { count: open ? 0 : num(sum.fresh), key: "islCountWaiting" };   // «Флоу», «Огляд», «Дім»: пігулка = рядки панелі (C9)
  return { count: open ? 0 : num(num(sum.fresh) - num(sum.freshTuner)), key: num(sum.freshOther) === 0 ? "islCountOutside" : "islCountWaiting" };
}

/* ───────── картка «агент у вашому вікні» (O5): що в ній показати. Розмітку будує `ownCardHTML` (`agent-views.js`). ───────── */
/** Скільки елементів черги картка малює (захист розмітки; більше відкритих елементів агента не буває на практиці). */
export const OWN_ITEMS_MAX = 100;
/** Стани картки, у яких вона віддана агентові у вікні дизайнера. */
const HANDED = new Set(["queued", "unheard", "taken", "gone"]);
/** Назва агента, чий хук Deai ставить у `.claude/settings.local.json` (`claude_hook.py`): коли хук `ok`, саме цей агент підключений. */
const HOOK_AGENT = "Claude Code";
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
/** Назви всіх підключених агентів у порядку рядків: рядок `ok` чи `shared` (`agent_clients.py`), а Claude Code — ще й за станом хука (навіть коли його рядка нема). */
function connectedNames(hook, agents) {
  const rows = (Array.isArray(agents) ? agents : []).filter((a) => a && typeof a.name === "string" && a.name);
  const names = rows.filter((a) => a.state === "ok" || a.state === "shared" || (a.id === "claude" && hook === "ok")).map((a) => a.name);
  if (hook === "ok" && !rows.some((a) => a.id === "claude")) names.unshift(HOOK_AGENT);
  return names;
}

/**
 * `hook` — `hook.state` з `GET /api/agents-md` (`ok`, `missing`, `stale`, `elsewhere`, `unreadable`, `null` — ще не читали); `agents` — `agents` тієї ж відповіді (рядки «Підключити»);
 * `queue` — `sections.queue` панелі (елементи `new` і `working`); `place` — `island` | `panel`; `canIsland` — «В острівець» є в панелі; `busy` — запис підключення в польоті.
 * Підключення — хук `ok` або будь-який рядок агента `ok` / `shared`; інакше (і коли ще не читали) — ні, і картка тоді не каже нічого про підключення, якого нема. `name` — усі підключені.
 * → `{ state: "connected" | "missing", name, rows, items, place, canIsland, busy }`; `rows` — рядки агентів лише коли не підключено; `items` — що чекає й що в роботі.
 */
export function ownCardModel({ hook = null, agents = null, queue = [], cards = null, listener = "nobody", place = "island", canIsland = false, busy = false } = {}) {
  const names = connectedNames(hook, agents);
  const heard = listenerOf(listener);
  const listens = heard.state === "listening" || heard.state === "busy" ? heard.state : "nobody";   // агент, що чекає чи спитає знову, — підключений, хоч би що казали конфіги
  const connected = names.length > 0 || listens !== "nobody";
  /* Є картки: піни — лише віддані агентові (решта чекає «↑» у переліку), а в панелі картка переліку не повторює зовсім. */
  const handed = new Map((cards ? cards.groups.flatMap((g) => g.rows) : []).filter((r) => HANDED.has(r.state)).map((r) => [r.item.key, r.state]));
  const waits = (it) => (!cards ? it.state === "working" || (it.state === "new" && it.inBatch !== true) : it.source === "pin" ? handed.has(it.key) : it.state === "working" || it.state === "new");
  const source = cards && place === "panel" ? [] : Array.isArray(queue) ? queue : [];
  const items = source.filter((it) => it && it.source !== "tuner" && waits(it)).slice(0, OWN_ITEMS_MAX).map((it, i) => {
    const n = it.source === "pin" && Number.isInteger(it.n) && it.n >= 1 ? it.n : null;
    return { key: oneLine(it.key) || `item-${i}`, label: oneLine(it.title) || (n ? `#${n}` : oneLine(it.where)) || "—", n, source: String(it.source ?? ""), working: it.state === "working" || handed.get(it.key) === "taken" };
  });
  return { state: connected ? "connected" : "missing", listener: listens, name: listens === "nobody" ? names.join(", ") : heard.who, rows: connected ? [] : agentRows(agents), items,
    place: place === "panel" ? "panel" : "island", canIsland: canIsland === true, busy: busy === true };
}
