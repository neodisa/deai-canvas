/**
 * Чернетки композера: ОДИН власник і одне правило. Чистий модуль (сховище, годинник і таймер подаються аргументами, `window` йому невідомий);
 * його кличе контролер (`agent-mode.js`), малювальник — ніколи: чернетка не залежить від того, чи був кадр.
 *
 * Правило: текст, що ВІДПРАВЛЯЄТЬСЯ, зникає з памʼяті ТА зі сховища в мить `sendStart`, до запиту. Тому в жоден момент (закриття до наступного кадру,
 * зміна задачі посеред відправки, скид із порожнім полем, перезавантаження) надісланий текст не повертається з `sessionStorage` і не йде вдруге.
 *   set(key, text, own)   текст поля (правка). `own` — текст СВОЄЇ відправки в дорозі (контролер знає лише її): з початку тексту знімається саме він, і в чернетку
 *                         потрапляє лише дописане після нього. Чужі відправки в дорозі (знятого контролера тієї ж задачі) поле не стосуються.
 *   sendStart(key, text)  відправка починається: чернетка зникає тут і тепер (памʼять, сховище, відкладений запис); текст стає «у дорозі».
 *   sent(key, text)       ця відправка вдалась: знімається ЛИШЕ її «у дорозі» (відповідь на першу не знімає охорони з другої); чернетка лишається тим, що дописано.
 *   abort(key, text)      ця відправка не вдалась (контролер живий чи знятий): знімається ЛИШЕ її «у дорозі»; зливання — `sendFailed`, або поле контролера, що живий.
 *   sendFailed(key, text) відправка не вдалась, а живого контролера цієї задачі нема: втрачений текст зливається З ПОЧАТКУ, дописане — за ним (ЛИШЕ злиття, «у дорозі» знімає `abort`).
 *   get(key)              поточна чернетка (памʼять, далі сховище).
 *   flush({ keepFlying }) відкладені записи — у сховище (`pagehide`, скид контролера, перед відправкою). `keepFlying` (сторінка йде): туди ж текст відправок у дорозі, перед дописаним.
 *   drop(key)             задачу видалено: чернетки нема ніде.
 * Запис у сховище відкладений на `wait` мс (кожна правка не б'є по сховищу); збій сховища мовчки (текст лишається в полі); текст до `DRAFT_MAX` знаків,
 * довший живе лише в памʼяті. Дубль вкладки несе власну копію `sessionStorage`: дві вкладки з однією задачею мають кожна свою чернетку.
 */
export const DRAFT_PREFIX = "dc-agm-draft:";
export const DRAFT_MAX = 20000;
export const DRAFT_WAIT_MS = 300;

const keyOf = (key) => `${DRAFT_PREFIX}${String(key)}`;
const clean = (s) => String(s ?? "");

/**
 * Текст поля без відправленого шматка: поле = [повернутий із зупиненої черги чи втрачений текст] + відправлюване + дописане, тож відправлюване стоїть НЕ обовʼязково
 * на початку. Знімається його перше входження разом із пробілами, що за ним; нема входження — текст як є.
 */
export function withoutSent(text, sent) {
  const t = clean(text), own = clean(sent);
  const i = own === "" ? -1 : t.indexOf(own);
  if (i < 0) return t;
  const before = t.slice(0, i), after = t.slice(i + own.length).replace(/^\s+/, "");
  return after === "" ? before.replace(/\s+$/, "") : before + after;
}

export function createDrafts({ storage = null, wait = DRAFT_WAIT_MS, setTimer = (f, ms) => setTimeout(f, ms), clearTimer = (h) => clearTimeout(h) } = {}) {
  const mem = new Map();        // ключ → чернетка (авторитет, поки сторінка жива)
  const inflight = new Map();   // ключ → тексти, що відправляються (відправок однієї задачі в дорозі може бути кілька: знятого контролера й нового)
  const pending = new Set();    // ключі, чий запис у сховище відкладено
  let timer = null;

  const store = (key, text) => {
    if (!storage) return;
    try {
      if (text.trim() === "" || text.length > DRAFT_MAX) storage.removeItem(keyOf(key));
      else storage.setItem(keyOf(key), text);
    } catch { /* без сховища чернетка лишається лише в полі */ }
  };
  const settle = (key) => { pending.delete(key); store(key, mem.get(key) ?? ""); };
  const flush = ({ keepFlying = false } = {}) => {
    if (timer !== null) { clearTimer(timer); timer = null; }
    for (const key of [...pending]) settle(key);
    if (!keepFlying) return;
    for (const [key, texts] of inflight) {       // сторінка йде, відправка могла не дійти до сервера: у сховище — відправлюване ПЕРЕД дописаним (найгірше — видимий дубль, не втрата)
      const lost = texts.join("\n"), now = mem.get(key) ?? "";
      store(key, now.trim() === "" ? lost : lost.trim() === "" ? now : `${lost}\n${now}`);
    }
  };
  const later = (key) => {
    pending.add(key);
    if (timer === null) timer = setTimer(() => { timer = null; flush(); }, wait);
  };
  const flying = (key, text) => (inflight.get(key) ?? []).includes(text);
  const release = (key, text) => {            // знімає одну своя «у дорозі»; чужі лишаються
    const l = inflight.get(key); if (!l) return;
    const i = l.indexOf(text); if (i >= 0) l.splice(i, 1);
    if (l.length === 0) inflight.delete(key);
  };
  const rest = (key, text, own) => (own && own !== "" && flying(key, own) ? withoutSent(text, own) : text);   // поле = відправлюване + дописане: чернеткою стає дописане

  return {
    set(key, text, own = "") {
      const v = rest(key, clean(text), own);
      mem.set(key, v);
      later(key);
    },
    sendStart(key, text) {
      const t = clean(text);
      if (t.trim() === "") return;
      inflight.set(key, [...(inflight.get(key) ?? []), t]);
      mem.set(key, rest(key, mem.get(key) ?? t, t));   // відправлюване виходить із чернетки; дописане вже набране лишається
      settle(key);                                   // зі сховища — одразу, до запиту
    },
    sent(key, text) { release(key, clean(text)); later(key); },
    sendFailed(key, text) {
      const lost = clean(text);
      const now = mem.get(key) ?? this.get(key);
      const merged = now.trim() === "" ? lost : lost.trim() === "" ? now : `${lost}\n${now}`;
      mem.set(key, merged);
      settle(key);
      return merged;
    },
    abort(key, text) { release(key, clean(text)); },
    get(key) {
      if (mem.has(key)) return mem.get(key);
      if (!storage) return "";
      try { const v = storage.getItem(keyOf(key)); return typeof v === "string" ? v : ""; } catch { return ""; }
    },
    flush,
    drop(key) { mem.delete(key); inflight.delete(key); pending.delete(key); try { storage?.removeItem(keyOf(key)); } catch { /* нічого */ } },
  };
}
