// Клієнт режиму агента: запити з токеном UI, маршрути задачі `/t/<задача>/api/agent/…` і SSE через `EventSource` (заголовків він не вміє — токен іде в рядку запиту).
// Рестарт канваса міняє токен, а новий токен дає лише НАВІГАЦІЯ: скрипт сторінки його з `/app/` не дістає (`fetch` — режим `cors`, оболонка без токена). Тому після
// `403 ui-token` клієнт нічого не повторює, а один раз кличе `onStale` (застосунок показує тост «Оновити сторінку»); автоматично сторінку не перезавантажуємо — у полі може бути текст.
// Чистий: `fetch`, `EventSource`, документ і джерело токена приходять ззовні (`createClient`), тому ні DOM, ні мережі на імпорті.

export class AgentError extends Error {
  constructor(status, code, body) { super(code || `http-${status}`); this.status = status; this.code = code || null; this.body = body || null; }
}

export const BACKOFF_BASE_MS = 1000;
export const BACKOFF_MAX_MS = 30000;
export const MAX_RECONNECTS = 8;
/** Потік, що пів хвилини лежить у прихованій вкладці, закривається (браузер дає лише 6 зʼєднань на адресу на всі вкладки); видимою вкладка відкриває його знову. */
export const HIDDEN_PARK_MS = 30000;
/** Типи подій, на які `EventSource` має слухачів: кадр типу, якого тут нема, браузер мовчки губить (перевіряє тест проти джерел сервера). */
export const EVENT_TYPES = ["user", "text", "thought", "tool", "permission", "ask", "permission.done", "ask.done", "turn", "state", "error", "config", "usage", "commands", "plan", "silent", "closed", "history", "reset", "compacted", "picture"];   // `title` A2 не шле (назву чату дає хаб рядком чату)

export function createClient({ fetchFn, EventSourceCtor, readToken, onStale = () => {}, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (h) => clearTimeout(h), doc = typeof document !== "undefined" ? document : null }) {
  const token = readToken();
  let stale = false;

  async function once(method, url, body) {
    const headers = { "X-Deai-UI": token || "" };
    if (method === "POST") headers["Content-Type"] = "application/json";
    const res = await fetchFn(url, { method, headers, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    return { res, data };
  }

  async function call(method, url, body) {
    const { res, data } = await once(method, url, body);
    if (res.status === 403 && data && data.error === "ui-token") {
      /* канвас перезапустили: токен тепер інший, а новий дістає лише навігація. Повтор запиту нічого б не дав, тож його нема: один раз повідомляємо застосунку. */
      if (!stale) { stale = true; try { onStale(); } catch { /* тост не мусить валити запит */ } }
      throw new AgentError(res.status, "ui-token", data);
    }
    if (!res.ok || (data && data.ok === false)) throw new AgentError(res.status, data && (data.code === "ambiguous-task" ? data.code : data.error), data);   // відмови простору несуть код окремо, а в `error` — речення
    if (data === null) throw new AgentError(res.status, "bad-body", null);   // кожен маршрут агента відповідає JSON: порожня чи не-JSON відповідь 200 — це збій, не успіх
    return data;
  }

  const taskUrl = (task, path) => `/t/${encodeURIComponent(task)}/api/agent/${path}`;
  const machineUrl = (path) => `/api/agent/${path}`;

  return {
    taskGet: (task, path) => call("GET", taskUrl(task, path)),
    taskPost: (task, path, body) => call("POST", taskUrl(task, path), body),
    machineGet: (path) => call("GET", machineUrl(path)),
    machinePost: (path, body) => call("POST", machineUrl(path), body),
    /**
     * Потік подій чату. `onEvent(ev)` на кожну подію. `EventSource`, що закрився назавжди (`readyState 2`), відкривається знову (1, 2, 4… до 30 с, не більше
     * `MAX_RECONNECTS` спроб підряд), але СПЕРШУ легке читання `runtime?busy=1`: відмова `ui-token` означає застарілий токен — тоді повторів нема, лише подія
     * `{type: "stale"}` (картка збою тут була б брехнею: агент живий). Новий потік повторює кільце з нуля (`Last-Event-ID` новому `EventSource` задати не можна),
     * тому перед ним іде локальне `reset` — модель чату чиста. Не вдалося — подія `state: error`. Вкладка, прихована довше `HIDDEN_PARK_MS`, потік закриває
     * і відкриває знову, коли знову видима (так само з локальним `reset`: оболонка перечитує пачку й острівець). → `close()`.
     */
    stream(task, chat, onEvent) {
      let es = null, closed = false, tries = 0, timer = null, parked = false, hiddenTimer = null, gen = 0;   // gen — покоління: паркування робить застарілим пробне читання, що ще летить
      const emit = (ev) => { try { onEvent(ev); } catch { /* зіпсований кадр не валить потік */ } };
      const open = () => {
        es = new EventSourceCtor(`${taskUrl(task, "events")}?chat=${encodeURIComponent(chat)}&token=${encodeURIComponent(token || "")}`);
        for (const type of EVENT_TYPES) {
          es.addEventListener(type, (m) => { tries = 0; try { emit(JSON.parse(m.data)); } catch { /* зіпсований кадр */ } });
        }
        es.onerror = () => {
          if (closed || es.readyState !== 2) return;             // 0 = браузер перепідключається сам, із `Last-Event-ID`
          es.close();
          retry();
        };
      };
      const retry = () => {
        if (closed) return;
        if (tries >= MAX_RECONNECTS) { emit({ type: "state", state: "error", local: true }); return; }   // `local`: не подія сервера — потік здався
        const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** tries);
        tries += 1;
        const my = gen;
        timer = setTimer(async () => {
          timer = null;
          if (closed) return;
          try { await call("GET", machineUrl("runtime?busy=1")); } catch (e) {
            if (e && e.code === "ui-token") { if (!closed) emit({ type: "stale" }); return; }   // токен застарів: нове з'єднання знову дістало б 403, лише перезавантаження сторінки допоможе
            /* канвас ще не піднявся: спробуємо далі */
          }
          if (closed || my !== gen) return;   // поки летіло пробне читання, вкладку припаркували (і, може, вже відкрили знову): цей повтор застарів
          emit({ type: "reset", local: true });
          open();
        }, delay);
      };
      const hidden = () => !!(doc && doc.hidden);
      const park = () => {
        hiddenTimer = null;
        if (closed || parked || !hidden()) return;
        parked = true;
        gen += 1;
        if (timer != null) { clearTimer(timer); timer = null; }
        if (es) { es.close(); es = null; }
      };
      const onVisibility = () => {
        if (closed) return;
        if (hidden()) { if (hiddenTimer == null && !parked) hiddenTimer = setTimer(park, HIDDEN_PARK_MS); return; }
        if (hiddenTimer != null) { clearTimer(hiddenTimer); hiddenTimer = null; }
        if (parked) { parked = false; tries = 0; emit({ type: "reset", local: true }); open(); }
      };
      if (doc) doc.addEventListener("visibilitychange", onVisibility);
      open();
      if (hidden()) onVisibility();
      return () => {
        closed = true;
        if (doc) doc.removeEventListener("visibilitychange", onVisibility);
        if (timer != null) clearTimer(timer);
        if (hiddenTimer != null) clearTimer(hiddenTimer);
        if (es) es.close();
      };
    },
  };
}
