// Вибрані елементи, що чекають відправки (B3b), — на задачу, як чернетка тексту: переживають переїзд композера, перемикання задач і перезавантаження вкладки
// (`sessionStorage`). Знімок тут лежить цілим: без нього чип після перезавантаження нема з чим відправити.
import { addContext } from "./pick-snapshot.js";

export const CONTEXT_PREFIX = "dc-agm-context:";
const itemOk = (x) => !!x && typeof x === "object" && ["selector", "label", "page", "html"].every((k) => typeof x[k] === "string");

export function createContextStore({ storage = null } = {}) {
  const mem = new Map();
  const get = (key) => {
    if (!mem.has(key)) {
      let list = [];
      try { const raw = JSON.parse(storage?.getItem(CONTEXT_PREFIX + key) || "[]"); if (Array.isArray(raw)) list = raw.filter(itemOk); } catch (e) { list = []; }
      mem.set(key, list);
    }
    return mem.get(key);
  };
  const set = (key, list) => {
    mem.set(key, list);
    try { if (list.length) storage?.setItem(CONTEXT_PREFIX + key, JSON.stringify(list)); else storage?.removeItem(CONTEXT_PREFIX + key); } catch (e) { /* без сховища — лише памʼять вкладки */ }
  };
  return {
    get,
    /** → код відмови чи `null`. */
    add(key, item) { const r = addContext(get(key), item); if (!r.error) set(key, r.list); return r.error; },
    remove(key, index) { set(key, get(key).filter((_, i) => i !== index)); },
    /** Прийняте сервером зникає; вибране за час запиту лишається (порівняння за самим обʼєктом). */
    sent(key, items) { set(key, get(key).filter((x) => !items.includes(x))); },
    /** Те, що повернулось зі знятого ходу: спереду, свіжіше (вже вибране) перемагає. Без стелі: понад межу відправка відмовить названо й нічого не змінить,
     *  а тут щось викинути можна було б лише мовчки. */
    restore(key, items) {
      const now = get(key);
      const back = (Array.isArray(items) ? items : []).filter((x) => itemOk(x) && !now.some((y) => y.page === x.page && y.selector === x.selector));
      set(key, [...back, ...now]);
    },
    drop(key) { set(key, []); },
  };
}
