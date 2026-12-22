// Рядок про ліміт плану в композері (B3a, T5): чиста модель. Вхід — `chat.usage.rate` = `{status, resetsAt, type}` із події `usage` (її шле `agent_events.rate_limit_event`:
// `status` — `allowed` | `allowed_warning` | `rejected` | `exceeded`; `resetsAt` — секунди епохи; `type` — `five_hour` | `seven_day`). Рядок називає вікно й час скидання; ВІДСОТКА
// нема ніколи (агент його не віддає, а вигадувати його не можна). Він є лише там, де щось змінює: «майже вичерпано» (тихий тон) і «вичерпано» (тон застереження).
// Коли час скидання вже минув, а нової події не було, рядка нема: ліміт уже знято, а стара подія не має казати зворотного.
const OUT = new Set(["rejected", "exceeded"]);
/** Секунди епохи до 2286 року менші за це число; більше — це мілісекунди (так час приходить із деяких версій `claude`). */
const MS_FROM = 1e11;
const pad = (n) => String(n).padStart(2, "0");
const WINDOWS = Object.freeze({ five_hour: "agLimitPlan", seven_day: "agLimitWeek" });

/** `rate` — `{status, resetsAt, type}` | null; `now` — мс; `t` — `(key, ...args) => string`. → `{ tone: "quiet" | "warn", text }` | `null`. */
export function limitNote({ rate = null, now = Date.now(), t } = {}) {
  if (!rate || typeof rate !== "object" || typeof t !== "function") return null;
  const out = OUT.has(rate.status);
  if (!out && rate.status !== "allowed_warning") return null;
  const at = Number.isFinite(rate.resetsAt) && rate.resetsAt > 0 ? new Date(rate.resetsAt > MS_FROM ? rate.resetsAt : rate.resetsAt * 1000) : null;   // секунди; значення більше 1e11 — уже мілісекунди
  if (at && at.getTime() <= now) return null;                           // скидання вже було: ліміт знято
  const key = Object.hasOwn(WINDOWS, rate.type) ? WINDOWS[rate.type] : "agLimitPlan";
  let line = `${t(key)} ${t(out ? "agLimitOut" : "agLimitNear")}`;
  if (at) {
    const today = at.toDateString() === new Date(now).toDateString();
    line += ` · ${today ? t("agLimitResetAt", `${pad(at.getHours())}:${pad(at.getMinutes())}`) : t("agLimitResetOn", `${pad(at.getDate())}.${pad(at.getMonth() + 1)}`)}`;
  }
  return { tone: out ? "warn" : "quiet", text: line };
}
