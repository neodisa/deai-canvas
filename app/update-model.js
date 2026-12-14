/**
 * Чиста модель оновлення інструмента (0.23.0): пігулка в смузі, довідка до кодів відмов, крок опиту після рестарту, розбір
 * «Що нового». Ні DOM, ні fetch, ні `t()` — лише дані й ІМЕНА ключів словника (як `bar-model.js`); текст складає `update-view.js`.
 *
 * Контракт сервера (`app/updater.py`): `GET /api/update` → `{current, latest, available, checked_at, state, reason, blocked,
 * remote_host, boot, last_update, restart_failed}`. `state` і `checked_at` — `null` до першої перевірки: це «ще не перевіряли», а не
 * помилка (пігулки немає, ручна перевірка в ⌘K працює). `boot` — випадковий id ПРОЦЕСУ сервера: рестарт видно саме по ньому.
 */

/** Скільки чекаємо новий процес після `202` (рестарт ~0,5 с + запуск Python), мс. */
export const RESTART_DEADLINE_MS = 60000;
/** Крок опиту `GET /api/update` після `202`, мс. */
export const RESTART_POLL_MS = 1000;
/** Фоновий опит стану оновлення, мс. Сервер сам питає remote раз на 6 год; тут лише знімаємо його результат. */
export const UPDATE_POLL_MS = 30 * 60 * 1000;

/**
 * Пігулка в смузі: `null` або `{version, labelKey, restart}`. Лише коли оновлення Є (`available`) І остання перевірка вдала
 * (`state === "ok"`): `offline`/`error`/`disabled`/`no-git` і `null` (ще не перевіряли) мовчать — пігулка, що веде в діалог, у
 * якому «Оновити» однаково впаде, була б шумом. Виняток — `restart_failed`: оновлення вже на диску, а процес лишився старий;
 * людині треба перезапустити канвас, і без пігулки цього діалогу ніде не знайти (`available` тоді вже `false` — диск нової версії).
 */
export function pillModel(update) {
  const u = update && typeof update === "object" ? update : null;
  if (!u) return null;
  if (u.restart_failed === true) {
    return { version: typeof u.current === "string" ? u.current : "", labelKey: "upPillRestart", restart: true };
  }
  if (u.available !== true || u.state !== "ok" || typeof u.latest !== "string" || !u.latest) return null;
  return { version: u.latest, labelKey: "upPill", restart: false };
}

/** Версія, яку безпечно підставити в команду для копіювання: лише `X.Y.Z` (сервер уже перевірив тег, але команда — це вже виконуване). */
const SEMVER = /^\d+\.\d+\.\d+$/;

/** Усі коди, що їх віддають `apply`/`notes` і `blocked` статусу (`updater.py`); для кожного є ключ `upCode_<код>` у словнику. */
export const KNOWN_CODES = [
  "not-git", "dirty", "detached", "worktree", "busy", "isolated", "diverged", "tag-conflict", "tag-missing", "tag-mismatch",
  "fetch-rejected", "offline", "disabled", "bad-remote", "no-remote", "rolled-back", "rollback-failed", "merge-failed",
  "nothing-to-update", "error",
];

/** Причини, з яких `GET /api/update-notes` не дав опису (`updater.notes`). Невідома причина → `error`. */
export const NOTES_REASONS = [
  "busy", "offline", "disabled", "no-update", "no-git", "fetch-rejected", "tag-missing", "tag-conflict", "no-changelog", "error",
  "bad-remote", "no-remote",
];

/**
 * Оновлення стоїть, бо працюють агенти режиму «Тут». Сервер каже лише `busy` (датчик знає причину, оновлювач — ні), тому діалог питає легке `GET /api/agent/runtime?busy=1`
 * (`{busy, tasks, idleUpdate}`: без проби `claude` і входу) і підміняє код сам. Це код ДІАЛОГУ, не контракту сервера: у `KNOWN_CODES` його нема.
 */
export const AGENTS_CODE = "agents";
export const effectiveBlocked = (blocked, agentsAreBusy) => (blocked === "busy" && agentsAreBusy === true ? AGENTS_CODE : blocked);
/** Агенти працюють: у легкому читанні `busy` (ходи й черга) — додатне число. */
export const agentsBusy = (light) => !!light && Number.isInteger(light.busy) && light.busy > 0;
/** У скількох задачах працюють агенти (для «Агенти працюють у N задачах»); не менше однієї: хід є, а список може бути порожнім. */
export const agentTasks = (light) => Math.max(1, Array.isArray(light && light.tasks) ? light.tasks.length : 0);

/** Скільки чекати, поки агенти закінчать, перш ніж облишити («Оновити, коли закінчать», діалог уже закрито): 30 хвилин. */
export const IDLE_WAIT_MS = 30 * 60 * 1000;
/**
 * Крок опиту після «Оновити, коли закінчать» чи «Зупинити й оновити». `ctx = {prevBoot, startedAt, now, limit?}` (`limit` — стеля очікування, типово 30 хв; у відкритому діалозі — `RESTART_DEADLINE_MS`);
 * `o` — що вийшло з `GET /api/update`: `{ok:false}` (сервер лежить: рестарт саме йде) або `{ok:true, boot, restart_failed}`; `idle` — `idleUpdate` з легкого `GET /api/agent/runtime?busy=1` (стан застосування,
 * який веде СЕРВЕР: `none|waiting|applying|restarting|manual-restart|failed` + `code`) чи `null`. → `{step}`:
 * `reload` (новий процес), `refused` (+ `code`: застосування відмовило), `manual` (оновлення на диску, перезапуск вручну: `manual-restart` і `failed` з кодом `restart-failed`), `give-up` (стеля), `wait`.
 * Стан `manual-restart` — єдина відповідь сервера на `update-when-idle` у цьому стані (`{ok, waiting:false}` без решти), тож «перезапустіть вручну» каже інтерфейс.
 */
export function idleStep(ctx, o, idle) {
  const resp = o && o.ok === true ? o : null;
  const known = typeof ctx.prevBoot === "string" && ctx.prevBoot !== "";      // без відомого boot «новий процес» не вгадуємо
  if (known && resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) return { step: "reload" };
  if (known && resp && resp.boot === ctx.prevBoot && resp.restart_failed === true) return { step: "manual" };
  const st = idle && typeof idle === "object" ? idle.state : null;
  if (st === "failed") return idle.code === "restart-failed" ? { step: "manual" } : { step: "refused", code: typeof idle.code === "string" && idle.code ? idle.code : "error" };
  if (st === "manual-restart") return { step: "manual" };
  if (ctx.now - ctx.startedAt > (ctx.limit ?? IDLE_WAIT_MS)) return { step: "give-up" };
  return { step: "wait" };
}
/** Що зараз робить застосування за `idleUpdate`: `applying` («Оновлюю…»), `restarting` («канвас перезапускається») чи `waiting` (все інше: агенти ще працюють, застосування не почалось). */
export const idlePhase = (idle) => (idle && typeof idle === "object" && (idle.state === "applying" || idle.state === "restarting") ? idle.state : "waiting");
/** Оновлення вже пішло далі за «чекає» (застосовується, перезапуск, ручний перезапуск, перезапуск не вдався): діалог не пропонує жодної дії, повторне «Зупинити й оновити» нічого не дасть. */
export const idleBlocksActions = (idle) => !!idle && typeof idle === "object" && (idle.state === "applying" || idle.state === "restarting" || idle.state === "manual-restart" || (idle.state === "failed" && idle.code === "restart-failed"));
/**
 * Довідка до відмови ВІДКЛАДЕНОГО оновлення (`idleUpdate.code`, `409 {code}` маршрутів `update-when-idle` і `update-stop`): відомий код — своє речення (як `blockedHelp`, з командою для `dirty` і `diverged`),
 * решта (`no-git`, код наступного релізу, порожнє) — ОДНЕ загальне `upIdleFailed` БЕЗ коду: сирий код дизайнерові не показуємо. `{key, code?, command?}`.
 */
export const idleFailHelp = (code, latest) => (KNOWN_CODES.includes(code) ? blockedHelp(code, latest) : { key: "upIdleFailed" });

/** Ключ словника для коду відмови. Невідомий код — `upCode_generic` (там сам код іде аргументом). */
export const codeKey = (code) => (KNOWN_CODES.includes(code) ? `upCode_${code.replace(/-/g, "_")}` : "upCode_generic");

/**
 * Довідка до коду: `{key, command?, code}`. `command` — ШАБЛОН без шляхів, який можна скопіювати: `git stash` (чисте дерево),
 * `git merge v<latest>` (розійшлась гілка). Решта кодів — лише порада текстом. Без валідної `latest` команда з версією не дається.
 */
export function blockedHelp(code, latest) {
  const c = typeof code === "string" ? code : "";
  if (c === AGENTS_CODE) return { key: "upAgents_why", code: AGENTS_CODE };
  const out = { key: codeKey(c), code: KNOWN_CODES.includes(c) ? c : String(c || "error").slice(0, 40) };
  if (c === "dirty") out.command = "git stash";
  else if (c === "diverged" && typeof latest === "string" && SEMVER.test(latest)) out.command = `git merge v${latest}`;
  return out;
}

/** Код із тіла відповіді `apply`: `{ok:false, code}`; частина відмов (403) лише `{error}` — це «error». Без тіла — `error`. */
export function codeOfBody(body) {
  if (body && typeof body.code === "string" && body.code) return body.code;
  return "error";
}

/** Причина без опису для рядка в діалозі: відомий клас, або `error`. */
export const notesReasonClass = (reason) => (NOTES_REASONS.includes(reason) ? reason : "error");

/**
 * Один крок опиту після `202`. `ctx = {prevBoot, target, startedAt, now}`; `o` — що вийшло з `GET /api/update`:
 * `{ok:false}` (мережа/не JSON — сервер ще лежить) або `{ok:true, boot, current, restart_failed}`.
 *   - `restart_failed` у ТОМУ Ж процесі → `manual` (сервер сам визнав, що `execv` не вдався);
 *   - новий процес (`boot` змінився) із цільовою версією → `done`; із іншою → `fail` (відкат);
 *   - старий процес (той самий `boot`) бачить нову версію на диску вже після merge — це НЕ рестарт, чекаємо далі;
 *   - дедлайн → `fail`.
 */
export function restartStep(ctx, o) {
  const resp = o && o.ok === true ? o : null;
  if (resp && resp.boot === ctx.prevBoot && resp.restart_failed === true) return "manual";
  if (resp && typeof resp.boot === "string" && resp.boot !== ctx.prevBoot) {
    return resp.current === ctx.target ? "done" : "fail";
  }
  if (ctx.now - ctx.startedAt > RESTART_DEADLINE_MS) return "fail";
  return "wait";
}

/**
 * Тіло розділу CHANGELOG (звичайний текст) → блоки `{kind: "h" | "li" | "p", text}`. Рядок `### X` — заголовок, `- X`/`* X` — пункт,
 * рядок з відступом одразу під пунктом — продовження ТОГО Ж пункту (склеюється пробілом; порожній рядок чи заголовок
 * продовження обривають), решта непорожнє — абзац. ⛔ `text` — СИРИЙ текст (він може містити `<`/`>`): у розмітку він потрапляє лише через `esc` у
 * `update-view.js`; тут нічого не екранується й нічого не розбирається як HTML.
 */
export function bodyToBlocks(body) {
  const out = [];
  let open = false; // true — попередній непорожній рядок був пунктом (або його продовженням): відступлений рядок далі — його частина
  for (const raw of String(body ?? "").split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) { open = false; continue; }
    let m;
    if ((m = /^#{2,6}\s+(.*)$/.exec(line))) { out.push({ kind: "h", text: m[1] }); open = false; }
    else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) { out.push({ kind: "li", text: m[1] }); open = true; }
    else if (open && /^\s/.test(line)) out[out.length - 1].text += ` ${line.trim()}`; // продовження пункту (CHANGELOG переносить рядки з відступом)
    else { out.push({ kind: "p", text: line.trim() }); open = false; }
  }
  return out;
}

/** Розділи `[{version, date, body}]` з сервера → `[{version, date, blocks}]`; усе, що не рядок, відкидається. */
export function notesToBlocks(sections) {
  if (!Array.isArray(sections)) return [];
  return sections
    .filter((s) => s && typeof s === "object")
    .map((s) => ({
      version: String(s.version ?? ""),
      date: String(s.date ?? ""),
      blocks: bodyToBlocks(s.body),
    }));
}

/**
 * Цикл очікування нового процесу після `202`. Усе зовнішнє — шви: `fetchOnce()` → `{ok, boot, current, restart_failed}` (мережева помилка =
 * `{ok:false}`), `sleep(ms)`, `now()`. Кроки ПОСЛІДОВНІ (наступний `fetchOnce` лише після відповіді попереднього), тож накладок нема.
 * Повертає `done` | `fail` | `manual` (`restartStep`).
 */
export async function waitRestart({ fetchOnce, sleep, now, prevBoot, target, startedAt }) {
  for (;;) {
    await sleep(RESTART_POLL_MS);
    const step = restartStep({ prevBoot, target, startedAt, now: now() }, await fetchOnce());
    if (step !== "wait") return step;
  }
}

/** `boot` процесу ПЕРЕД `POST apply` зі свіжої відповіді; `null`, якщо свіжої нема — тоді запит НЕ шлемо: застарілий `boot` дав би
 *  хибне `done` (старий процес із новою версією на диску, але іншим `boot`, ніж ми памʼятаємо). */
export const bootBefore = (fresh) => (fresh && typeof fresh.boot === "string" && fresh.boot ? fresh.boot : null);

/** Скільки поспіль невдалих опитів скидають стан оновлення (одна крапка мережі не прибирає пігулку). */
export const UPDATE_MISS_LIMIT = 3;

/** Наступний стан після опиту: `{info, misses}`. Вдалий — береться; невдалий — лишається останній добрий, доки не набралось
 *  `UPDATE_MISS_LIMIT` промахів поспіль. */
export function nextUpdateInfo(prev, next, misses) {
  if (next) return { info: next, misses: 0 };
  const m = misses + 1;
  return { info: m >= UPDATE_MISS_LIMIT ? null : prev, misses: m };
}
