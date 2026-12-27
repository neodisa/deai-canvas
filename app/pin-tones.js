/**
 * Тони пінів «Тут» (B2b, Task 4) — ЧИСТА функція з пачки агента: які піни зараз у пачці (порожній контур), у роботі (чорнило з живою крапкою), зроблені в останньому ході
 * (приглушені з галочкою, доки не піде наступна відправка). Четвертий тон — бурштин «агент чекає відповіді» — лишається там, де був (`paintPinStates`: відкритий коментар,
 * що в гілці має останню відповідь агента). Оболонка передає результат в `CommentLayer.setPinState`; коментатор знає лише списки id.
 * Порядок за силою: у роботі > пачка > зроблено (один пін не буває двома тонами); бурштин сильніший за всі (рішення в `_tonePin` коментатора).
 */
import { isTeamKey } from "./agent-team-cards.js";

const arr = (x) => (Array.isArray(x) ? x : []);
const ids = (x) => arr(x).filter((i) => typeof i === "string" && i);
const LIVE_WORK = "running";
const LIVE_WAIT = "queued";
/** Ходи, чиї піни «зроблені» й видно: лише останній хід задачі, і лише коли він завершився (`done`, `partial`). Наступна відправка додає новий хід — і галочки зникають. */
const SHOWN_DONE = new Set(["done", "partial"]);

/** `pending` — id пінів пачки, ще не відправлених; `turns` — ходи пачки (`{ state, pins, results }`), старі перші (від сервера приходять лише живі, у черзі й що йдуть); `last` — останній завершений хід (від сервера він окремо). Повертає `{ batch, work, done }` — масиви id без повторів. */
export function pinTones(input) {
  const { pending = [], turns = [], last: lastDone = null, local = [] } = input && typeof input === "object" ? input : {};   // пачка ще не прийшла (`null`) — порожній результат
  /* Хід картки команди фарбує лише її пін: місцевий із тим самим id (`local`) його тонів не дістає. */
  const mine = new Set(ids(local));
  const pinsOf = (t) => ids(t.pins).filter((id) => !(isTeamKey(t.card) && mine.has(id)));
  const list = arr(turns).filter((t) => t && typeof t === "object");
  const work = new Set(list.filter((t) => t.state === LIVE_WORK).flatMap(pinsOf));
  const batch = new Set([...ids(pending), ...list.filter((t) => t.state === LIVE_WAIT).flatMap(pinsOf)]);
  for (const id of work) batch.delete(id);
  const last = list.at(-1) ?? lastDone;   // сервер віддає в `turns` лише ЖИВІ ходи, а завершений — в `last`: живий хід (він у `turns`) галочок не лишає
  const done = new Set();
  if (last && SHOWN_DONE.has(last.state)) {
    const res = last.results && typeof last.results === "object" ? last.results : {};
    for (const id of pinsOf(last)) if (Object.hasOwn(res, id) && res[id] === "done" && !work.has(id) && !batch.has(id)) done.add(id);
  }
  return { batch: [...batch], work: [...work], done: [...done] };
}
