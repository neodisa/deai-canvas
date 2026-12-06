/**
 * «Перший запуск» (0.33.0): чисті функції станів — ні DOM, ні мережі, ні `t()`. Повертають ІМЕНА ключів словника й дані;
 * розмітку робить `first-run.js` (і `shell-panel.js`, `connections-view.js`, `bar-model.js` для своїх місць).
 */

/** Блок «Кадри» за `shots` з `GET /api/setup`: `{lineKey, whyKey, command}` — знімати нема чим; `null` — можна (ok,
    unknown, ще не питали). `no-playwright` і `no-browser` лікує одна й та сама команда, тож і текст один. */
export function shotsBlock(setupShots) {
  const st = setupShots?.state;
  if (st === "no-playwright" || st === "no-browser") {
    return { lineKey: "frShotsNoBrowser", whyKey: "frShotsNoBrowserWhy", command: setupShots.command || "" };
  }
  if (st === "no-node") return { lineKey: "frShotsNoNode", whyKey: "frShotsNoNodeWhy", command: "" };
  return null;
}

const AGENT_STATES = ["ok", "missing", "old", "stale", "shared", "unreadable", "elsewhere"];

/** Рядки агентів розділу AGENTS.md за `agents` з `GET /api/agents-md` (план В підключення агентів):
    `[{id, name, state, files, icon, tone, word, button}]` у порядку відповіді — він не залежить від станів, тож рядок не «стрибає»
    після натискання. `tone` — `null` (не підключено: нейтральна крапка, це не помилка) | `"ok"` | `"warn"`; `word` — `null` (`ok`) чи
    `{key, file}` слова стану під назвою; `button` — `null | "connect" | "update" | "disconnect"`. `unreadable` і `elsewhere` кнопка не
    лікує: «Відключити» в них є, лише коли наш запис уже є (`ours`). Рядок з невідомим станом чи без `id`/`name` — пропуск. */
export function agentRows(agents) {
  if (!Array.isArray(agents)) return [];
  return agents.filter((a) => a && typeof a.id === "string" && typeof a.name === "string" && AGENT_STATES.includes(a.state)).map((a) => {
    const files = Array.isArray(a.files) ? a.files.filter((f) => typeof f === "string") : [];
    const file = typeof a.word_file === "string" ? a.word_file : "";
    const row = (icon, tone, word, button) => ({ id: a.id, name: a.name, state: a.state, files, icon, tone, word, button });
    const off = a.ours === true ? "disconnect" : null;
    switch (a.state) {
      case "ok": return row("check", "ok", null, "disconnect");
      case "missing": return row("dot", null, { key: "frAgentMissing", file }, "connect");
      case "old": case "stale": return row("warn", "warn", { key: "frAgentNeedsUpdate", file }, "update");
      case "shared": return row("warn", "warn", { key: "frAgentShared", file }, "disconnect");
      case "unreadable": return row("warn", "warn", { key: "frAgentUnreadable", file }, off);
      default: return row("warn", "warn", { key: "frAgentElsewhere", file }, off);
    }
  });
}

/** Ключ тосту після дії рядка агента за відповіддю `POST /api/agents-md {agent, connect}`: збій (`agentError`, чи відповідь без
    `state` — старий сервер) — `frAgentFailed`; інакше за кнопкою, яку натиснули. */
export function agentToastKey(data, button) {
  if (!data || data.agentError || typeof data.state !== "string") return "frAgentFailed";
  if (button === "disconnect") return "frAgentDisconnected";
  return button === "update" ? "frAgentUpdated" : "frAgentConnected";
}

/** «Інший агент» → «Скопіювати налаштування»: сервер `deai` для списку серверів MCP будь-якого клієнта (Cline, Goose, …). `""` —
    шляху сервера чи простору нема (старий сервер). */
export function otherAgentConfig(mcpPath, space) {
  if (typeof mcpPath !== "string" || !mcpPath || typeof space !== "string" || !space) return "";
  return JSON.stringify({ mcpServers: { deai: { command: "python3", args: [mcpPath, "--space", space] } } }, null, 2);
}

/** Шлях для shell: прості символи — як є, інакше в одинарних лапках (`'` → `'\''`). */
export const shq = (s) => (/^[A-Za-z0-9_@%+=:,./~-]+$/.test(s) ? s : `'${String(s).replace(/'/g, "'\\''")}'`);

/** «Запуск агента»: `cd <тека простору> && claude` із шляху AGENTS.md; `""` — шляху нема. */
export function runCommand(agentsPath) {
  if (typeof agentsPath !== "string" || !agentsPath) return "";
  const i = agentsPath.lastIndexOf("/");
  const dir = i > 0 ? agentsPath.slice(0, i) : "/";
  return `cd ${shq(dir)} && claude`;
}

/** Рядок пароля на картці модуля: увімкнений, наявний постачальник ролі `publish` з налаштуванням `password` типу `secret`.
    `{state: "set"|"unset"|"unknown"}` або `null`. */
export function pwLine(e) {
  if (!e || e.enabled !== true || e.status === "missing" || !Array.isArray(e.roles) || !e.roles.includes("publish")) return null;
  const f = (Array.isArray(e.settings) ? e.settings : []).find((s) => s?.key === "password" && s.type === "secret");
  if (!f) return null;
  return { state: f.set === true ? "set" : f.set === false ? "unset" : "unknown" };
}

/** Пункт «Пароль превʼю» меню публікації: поле простору `publish_password` (`true|false|null`); поля нема — пункту нема. */
export function pwItem(space) {
  if (!space || !Object.prototype.hasOwnProperty.call(space, "publish_password")) return null;
  const v = space.publish_password;
  return { state: v === true ? "set" : v === false ? "unset" : "unknown" };
}

/** Стан пароля → ключ словника. */
export const PW_STATE_KEY = { set: "frPwSet", unset: "frPwUnset", unknown: "frPwUnknown" };
