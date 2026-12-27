// Розмітка режиму агента («Тут»): вкладки способу (у шапці панелі), смуга статусів, середовище, чат (повідомлення, «Працює…», «Деталі», результати
// по пінах, картки дозволів і питань, мовчання, збій), композер і рядок черги. Чиста: лише рядки HTML зі збірників ДС (`ds-button`, `ds-menu`,
// `ds-segment`, `ds-tag`, `ds-reply`) і `t()`; ні DOM, ні мережі. Вихід агента — ненадійний текст: усе йде через `esc` чи `renderText`.
// Дії кнопок — `data-agm-act`; клік, клавіші й меню прив'язує `app.js`. Класи — `agc-*` (`agm*` уже займає переглядач AGENTS.md).
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { buttonHTML } from "./ds-button.js";
import { menuHTML } from "./ds-menu.js";
import { segmentHTML } from "./ds-segment.js";
import { badgeHTML, itemChipHTML } from "./ds-tag.js";
import { promptHTML } from "./ds-prompt.js";
import { agentRowHTML } from "./first-run.js";
import { composerChipsHTML, composerNoteHTML, composerShellHTML } from "./ds-composer.js";
import { screenChipHTML } from "./screen-chip.js";
import { islandSendModel } from "./island-agent.js";
import { bubbleHTML } from "./ds-bubble.js";
import { replyFieldHTML } from "./ds-reply.js";
import { renderText } from "./agent-render.js";
import { activity, shownOf, bridgeDenied, crashed, groupRows, isOpenCard, queueKey, queueWhy, resultKey } from "./agent-chat-model.js";
import { hooksPartHTML, skillsPartHTML } from "./agent-behaviour-view.js";
import { limitNote } from "./limit-note.js";
import { ringHTML } from "./agent-ring.js";
import { pictureHTML } from "./turn-card.js";
import { teamRequestHTML } from "./agent-team-cards.js";

/** Команда входу, яку картка середовища показує й копіює (фіксований текст, не дані). */
export const LOGIN_CMD = "claude auth login";
/** Режими, які композер пропонує: UI-режими `agent_policy` (`UI_MODES`: manual, acceptEdits, plan, auto). `bypassPermissions` не пропонуємо ніколи. */
export const UI_MODES = Object.freeze(["manual", "acceptEdits", "plan", "auto"]);
const MODE_KEYS = Object.freeze({ manual: "agmModeManual", acceptEdits: "agmModeAcceptEdits", plan: "agmModePlan", auto: "agmModeAuto" });
const MODE_ICONS = Object.freeze({ manual: "help", acceptEdits: "pencil", plan: "doc", auto: "bolt" });
/** Чотири псевдоніми `--model`, коли переліку від `claude` нема. Без версій: версію знає лише він, і краще без неї, ніж хибна. */
export const MODELS = Object.freeze([{ value: "opus", name: "Opus" }, { value: "fable", name: "Fable" }, { value: "sonnet", name: "Sonnet" }, { value: "haiku", name: "Haiku" }]);
/** Значення `--effort` зі спеки; «default» маршрут `config` не приймає (значення — рядок), тож його не пропонуємо. */
export const EFFORTS = Object.freeze(["low", "medium", "high", "xhigh", "max"]);
const EFFORT_KEYS = Object.freeze({ low: "agmEffLow", medium: "agmEffMedium", high: "agmEffHigh", xhigh: "agmEffXhigh", max: "agmEffMax" });
const BUTTON_KINDS = Object.freeze({ allow_once: "agmAllowOnce", allow_always: "agmAllowAlways", reject_once: "agmReject" });
/** Усі види `error.kind` потоку: A1 `ERROR_KINDS` (`auth`, `limit`, `billing`, `process`, `protocol`, `gone`) і `task-missing` з A2. Текст помилки не друкується для жодного. */
const ERROR_KEYS = Object.freeze({ auth: "agmErrAuth", limit: "agmErrLimit", billing: "agmErrBilling", process: "agmErrProcess", gone: "agmErrGone", protocol: "agmErrProtocol", "task-missing": "agmErrTaskMissing" });
/** Власна властивість мапи чи запасне значення: `k in MAP` і `MAP[k]` пускають імена з прототипу (`constructor`), а `t()` на невідомому ключі кидає виняток — один дивний рядок з даних валив би весь чат. */
const own = (map, key, fallback) => (typeof key === "string" && Object.hasOwn(map, key) ? map[key] : fallback);
/** Назва інструмента, що виглядає як внутрішня (`mcp__сервер__дія`, `сервер.дія`, `сервер-дія`): людині показуємо слово дії. */
const RAW_TITLE = /^mcp__|^\w+(?:[.-]\w+)+$/;
const rawTitle = (t) => RAW_TITLE.test(String(t || "").trim());
/** Коди відмов маршрутів A2 → ключі рядків (сирий код дизайнерові не показуємо). Решта кодів (`bad-*`, `foreign-origin`, `body-too-large`) — «Не вдалося виконати дію». */
const ROUTE_ERRORS = Object.freeze({
  busy: "agmErrBusy", cancelled: "agmErrCancelled", updating: "agmErrUpdating", limit: "agmErrSlots", empty: "agmErrEmpty", "no-chat": "agmErrNoChat", "not-found": "agmErrNoChat", "runtime-not-ready": "agmErrNotReady",
  process: "agmErrProcess", auth: "agmErrAuth", "task-missing": "agmErrTaskMissing", "ambiguous-task": "agmErrAmbiguousTask", "answer-incomplete": "agmErrIncomplete", "ui-token": "agmErrToken",
  "bad-hooks": "agbSaveFailed", "bad-skill": "agbSaveFailed", "skills-full": "agbSkillsFull",
  "context-count": "agmErrContextCount", "context-total": "agmErrContextBig", "context-element": "agmErrContextBig", "bad-context": "agmErrContextBad",
  "team-one-at-a-time": "agkErrTeamOne", "team-outside": "agkErrTeamOutside", "team-unavailable": "agkErrTeamDown", "no-card": "agkErrNoCard", "pin-unsaved": "agkErrUnsaved", "bad-card": "agkErrNoCard", "way-changed": "agkErrWay", "pins-unreadable": "agkErrPins", "cards-unreadable": "agkErrMarks", "cards-unwritable": "agkErrMarks",
  "pick-count": "agmErrContextCount", "pick-total": "agmErrContextBig", "message-too-large": "agmErrTooLarge",
  "note-too-long": "agkErrNoteLong", "card-busy": "agkErrBusy",
});
const ACT_KEYS = Object.freeze({ read: "agmActRead", edit: "agmActEdit", delete: "agmActDelete", move: "agmActMove", search: "agmActSearch", execute: "agmActExecute", fetch: "agmActFetch", think: "agmActThink" });
/** Стан рантайму A1 → ключ рядка (лише те, що вміє стрім-рантайм: ні вузла, ні адаптера, ні встановлення). */
const RUNTIME_KEYS = Object.freeze({ ready: "agmRtReady", "no-claude": "agmRtNoClaude", error: "agmRtBadClaude", "not-logged-in": "agmRtNotLoggedIn" });
const arr = (x) => (Array.isArray(x) ? x : []);
/** Номер піна для бульбашки: ціле ≥ 1, інакше — бульбашка без номера (лише силует агента). */
const num = (n) => (Number.isInteger(Number(n)) && Number(n) >= 1 ? Number(n) : null);
const bubble = (n, tone = "ink") => bubbleHTML({ n: num(n), tone, agent: true });
/** Назва розмови в банері й черзі: обрізається за кодовими точками (емодзі не рветься навпіл). */
const name40 = (s) => { const x = Array.from(String(s || "").replace(/\s+/g, " ").trim()); return x.length > 40 ? x.slice(0, 39).join("") + "…" : x.join(""); };
const short = (s, n) => { const x = String(s || "").replace(/\s+/g, " ").trim(); return x.length > n ? x.slice(0, n - 1) + "…" : x; };

/** Підпис помилки дії: код сервера → рядок i18n (сирий код дизайнерові не показуємо). */
/** Відмова злиття: коли в черзі вже лежать елементи, причина — разом із ними; код несе їх число (`context-count+3`). */
const QUEUED_ERRORS = Object.freeze({ "context-count": "agmErrContextCountQueued", "context-total": "agmErrContextBigQueued" });
export const errorText = (code) => {
  const held = /^(context-count|context-total)\+(\d+)$/.exec(String(code));
  return held ? tr(QUEUED_ERRORS[held[1]], Number(held[2])) : tr(own(ROUTE_ERRORS, code, "agmErrGeneric"));
};
/** Рядок помилки дії під чатом (екранований: мапа рядків статична, але лапка в майбутньому англійському рядку не мусить зникати). */
export const errorLineHTML = (code) => `<div class="agc-turn agc-turn--err" role="alert">${esc(errorText(code))}</div>`;

/**
 * Картка «Середовище» зі знімка A1 `{state, ready, claude, auth, reason?, seam?}` + A2 `busy`: claude не знайдено / не запускається (на Windows — `reason: 'platform'`, без кнопок),
 * вхід (є / нема з командою й копіюванням / не перевірено — `auth.state: unknown` НЕ «не увійшли») і рядок зайнятості. Шов `seam` тексту не має: лише `data-seam`.
 */
export function runtimeRowHTML(snap) {
  const s = snap && typeof snap === "object" ? snap : {};
  const state = typeof s.state === "string" && Object.hasOwn(RUNTIME_KEYS, s.state) ? s.state : "unknown";
  const platform = state === "error" && s.reason === "platform";
  const auth = s.auth && typeof s.auth.state === "string" ? s.auth.state : "unknown";
  const loggedOut = state === "not-logged-in" || (state === "ready" && auth === "logged-out");
  const key = platform ? "agmRtPlatform" : own(RUNTIME_KEYS, state, "agmRtUnknown");
  const act = (loggedOut ? buttonHTML({ label: tr("agmRtCopyCmd"), kind: "primary", size: "sm", attrs: 'data-agm-act="rt-copy"' }) : "")
    + (platform ? "" : buttonHTML({ label: tr("agmRtRecheck"), kind: "line", size: "sm", attrs: 'data-agm-act="rt-recheck"' }));
  const version = s.claude && typeof s.claude.version === "string" ? s.claude.version : "";
  const detail = loggedOut ? `<span class="agc-rt__why">${esc(tr("agmRtLoginHow"))} <code class="agc-code">${esc(LOGIN_CMD)}</code></span>`
    : state === "ready" ? `${version ? `<span class="agc-rt__ver">${esc(short(version, 40))}</span>` : ""}<span class="agc-rt__why">${esc(tr(auth === "logged-in" ? "agmRtLoggedIn" : "agmRtAuthUnknown"))}</span>` : "";
  const busy = Number.isInteger(s.busy) && s.busy > 0 ? `<span class="agc-rt__busy">${esc(tr("agmRtBusy", s.busy))}</span>` : "";
  return `<div class="agc-rt" data-state="${esc(state)}"${s.seam === true ? ' data-seam="1"' : ""}><span class="agc-rt__name">${esc(tr("agmRtTitle"))}</span>`
    + `<span class="agc-rt__state" role="status">${esc(tr(loggedOut && state === "ready" ? "agmRtNotLoggedIn" : key))}</span>${detail}${busy}<span class="agc-rt__acts">${act}</span></div>`;
}

/** Початкове читання (чати, пачка) не вдалося, і це триває: один рядок помилки й «Перевірити знову» (повторює читання). */
export function loadFailedHTML(code) {
  return `<div class="agc-card agc-card--crash" role="alert"><div class="agc-card__head">${esc(errorText(code))}</div>`
    + `<div class="agc-card__acts">${buttonHTML({ label: tr("agmRtRecheck"), kind: "line", size: "sm", attrs: 'data-agm-act="rt-recheck"' })}</div></div>`;
}

/** Вкладки способу «Тут» / «Зовні» (у шапці панелі, перед пошуком). «Тут» можна обрати в будь-якому стані середовища: вибір запамʼятовується, а замість чату стоїть картка середовища. */
export function waysHTML({ way = "outside" } = {}) {
  return segmentHTML({
    label: tr("agmWaysLabel"), size: "sm", value: way,
    items: [
      { value: "inside", icon: "wayin", tip: tr("agmWayInside") },
      { value: "outside", icon: "wayout", tip: tr("agmWayOutside") },
    ],
    attrs: 'data-agm="ways"',
  });
}

/** Дві вкладки режиму «Тут»: «Картки · N» і «Чат»; N — рядки поза «Готові» (нуль не показується). */
export function statusHTML({ tab = "cards", counts = {} } = {}) {
  return segmentHTML({
    label: tr("agmTabsLabel"), size: "sm", value: tab,
    items: [
      { value: "cards", label: tr("agmTabCards"), badge: counts.count | 0 },
      { value: "chat", label: tr("agmTabChat") },
    ],
    full: true,
    attrs: 'data-agm="tabs"',
  });
}

const oneLine = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** Пункти меню моделі: перелік `claude` (`{value, id, name, about, efforts}`), а без нього — псевдоніми. Усе з переліку — чужі рядки: екранує меню. */
function modelList(models) {
  const list = arr(models?.list).filter((m) => m && typeof m.value === "string" && m.value)
    .map((m) => ({ value: m.value, id: typeof m.id === "string" ? m.id : null, name: oneLine(m.name) || m.value, about: oneLine(m.about), efforts: Array.isArray(m.efforts) ? m.efforts : null }));
  return list.length ? list : MODELS.map((m) => ({ ...m, id: null, about: "", efforts: null }));
}
/** Назва з `{id, name}` того, хто відповів; нема — `""`. */
const answeredName = (a) => oneLine(a?.name);

/* `named` — доступна назва, коли самого підпису замало («Режим: Авто»). Відкладене на наступний хід у текст кнопки не йде (не влазить і нічого не каже обрізаним):
   кнопка показує вже нове значення, а пояснення — у підказці й назві. */
function triggerHTML(id, label, later, extra = "", icon = null, named = null, note = "", whole = "") {
  const after = (s) => (later ? `${s} · ${tr("agmAfterTurn")}` : s);
  const also = (s) => [s ? after(s) : "", note].filter(Boolean).join(". ");      // `note` — друге речення підказки (хто відповів); `whole` — назва цілою, коли на кнопці обрізана
  const aria = also(named ?? (later || note || whole ? whole || label : ""));
  const tip = also((icon && named) || later || whole ? whole || label : "");     // кнопка зі значком і назвою може лишитися без слова (вузька панель під час ходу): назва — в підказці
  return buttonHTML({ label, icon, kind: "ghost", size: "sm", attrs: `data-agm-menu="${esc(id)}" popovertarget="agc-menu-${esc(id)}"`
    + `${tip ? ` data-tip="${esc(tip)}"` : ""}${aria ? ` aria-label="${esc(aria)}"` : ""}${extra ? ` ${extra}` : ""}` });
}

/** Що вибрано на кнопках режиму й моделі — і що їде з ходом чи карткою: одне значення на обидва. `later` — позначка «з наступного ходу».
 *  Чужий режим показуємо як «Питати»; рівня, якого вибрана модель не має, нема ні в меню, ні в запиті. */
export function shownChoice(config, models = null) {
  const mode = shownOf(config, "mode"), model = shownOf(config, "model"), effort = shownOf(config, "effort");
  if (mode.value != null && !UI_MODES.includes(mode.value)) mode.value = "manual";
  const list = modelList(models);
  /* Модель не вибрана — рівні рядка `default`, коли перелік його має: те саме правило, що `level()` сервера. Вибрана поза переліком — усі рівні. */
  const ruled = model.value ? list.find((m) => m.value === model.value) ?? list.find((m) => m.id === model.value) : list.find((m) => m.value === "default" || m.id === "default");
  if (ruled?.efforts && !ruled.efforts.includes(effort.value)) effort.value = null;
  return { mode, model, effort };
}
/** Те саме для запиту: лише вибране. */
export const sentChoice = (config, models = null) => Object.fromEntries(Object.entries(shownChoice(config, models)).map(([k, x]) => [k, x.value]).filter(([, x]) => typeof x === "string" && x));

/** Картка, віддана з переліку (не з її розмови): суворіший із двох режимів — той, що в підвалі, і той, що показує її власна розмова (`own`, нема
 *  розмови — нема). Одна функція на все, що шле з переліку, і на слово в рядку картки: два читання тут — це тиха «План» → «Правки». */
const MODE_ORDER = Object.freeze(["plan", "manual", "acceptEdits", "auto"]);   // від суворого до вільного
export const listMode = (footer, own) => (footer && MODE_ORDER.includes(own) && MODE_ORDER.indexOf(own) < MODE_ORDER.indexOf(footer) ? own : footer);
export const modeName = (mode) => (MODE_KEYS[mode] ? tr(MODE_KEYS[mode]) : "");

/** Меню моделі. На кнопці — назва того, що ВИБРАНО (хто відповів — лише в підказці: це інше); усередині секції «Модель» і «Зусилля», галочки з події `config`.
 *  `models` — перелік із `chats` / `cards`; вибране поза переліком — ще один позначений пункт. Рівні — лише ті, що має вибрана модель; збережений, якого вона не
 *  має, показаний вибраним і вдруге не пропонується. Швидкого режиму нема (A2 його не шле). */
export function modelMenuHTML(config, { models = null, answered = null } = {}) {
  if (!config || typeof config !== "object") return "";
  const { model, effort } = shownChoice(config, models);
  const list = modelList(models);
  let chosen = list.find((m) => m.value === model.value) ?? list.find((m) => model.value && m.id === model.value) ?? null;
  if (!chosen && model.value) {
    const name = MODELS.find((m) => m.value === model.value)?.name ?? ((answered?.id === model.value && answeredName(answered)) || String(model.value));
    list.push(chosen = { value: String(model.value), id: null, name, about: "", efforts: null });
  }
  const items = [{ type: "header", label: tr("agmSecModel") }];
  for (const m of list) items.push({ type: "check", label: m.name, checked: m === chosen, attrs: `data-agm-act="config" data-config="model" data-value="${esc(m.value)}"${m.about ? ` data-tip="${esc(m.about)}"` : ""}` });
  /* Модель не вибрана (`chosen` нема лише тоді) — рівні рядка `default`, коли перелік його має: те саме правило, що `level()` сервера. */
  const ruled = chosen ?? list.find((m) => m.value === "default" || m.id === "default");
  const offers = (v) => !ruled?.efforts || ruled.efforts.includes(v);
  const levels = EFFORTS.filter(offers);                 // чого модель не має, того нема й у меню: вибране раніше — це вже типове
  if (levels.length) items.push({ type: "sep" }, { type: "header", label: tr("agmSecEffort") });
  for (const v of levels) items.push({ type: "check", label: tr(EFFORT_KEYS[v]), checked: v === effort.value, attrs: `data-agm-act="config" data-config="effort" data-value="${esc(v)}"` });
  const full = chosen ? chosen.name : tr("agmModelMenu");
  const name = short(full, 24);
  const who = answeredName(answered);
  return triggerHTML("model", name, model.later || effort.later, "", null, null, who ? tr("agmAnsweredBy", who) : "", name === full ? "" : full)
    + menuHTML({ id: "agc-menu-model", label: tr("agmModelMenu"), items, attrs: "data-scroll" });
}

/** Меню режиму: «Питати / Правки / План / Авто» (підписи наші); значень поза `UI_MODES` не пропонуємо ніколи, чужий поточний показуємо як «Питати». */
export function modeMenuHTML(config) {
  if (!config || typeof config !== "object") return "";
  const { mode } = shownChoice(config);
  const shown = mode.value;     // чату ще нема (`null`): режиму не вигадуємо — кнопка називає меню, галочок нема
  const items = UI_MODES.map((v) => ({ type: "check", label: tr(MODE_KEYS[v]), icon: MODE_ICONS[v], checked: v === shown, attrs: `data-agm-act="config" data-config="mode" data-value="${esc(v)}"` }));
  const name = shown ? tr(MODE_KEYS[shown]) : tr("agmModeMenu");
  /* «Авто» (дозволи не питаються) лишає на кнопці постійну тиху позначку: `data-agm-mode="auto"` малює крапку зі стилю, а `aria-label` називає режим словами. */
  return triggerHTML("mode", name, mode.later, `data-agm-mode="${esc(shown ?? "")}"`, shown ? MODE_ICONS[shown] : null, `${tr("agmModeMenu")}: ${name}`)
    + menuHTML({ id: "agc-menu-mode", label: tr("agmModeMenu"), items });
}

/** Чипи пачки: номер — бульбашка агента в чипі, далі початок тексту; × знімає пін із пачки. `pins` — `[{id, n, text}]` (пін береться з джерела `agent-sources`).
 *  Лише чипи, без обгортки: групу з назвою дає `composerShellHTML`. Поки знімок коментарів не знає піна, номера нема — чип без бульбашки. */
export function chipsHTML(pins) {
  return arr(pins).map((p) => {
    const text = short(p.text, 24) || "\u2026";
    const n = num(p.n);
    return itemChipHTML({ label: text, pin: n || null, agent: true, removeLabel: `${tr("agmBatchRemove")}: ${n ? `#${n} ` : ""}${text}`,
      removeAttrs: `data-agm-act="batch-remove" data-pin="${esc(p.id)}"` });
  }).join("");
}

/**
 * Композер: чипи пачки, поле ДС (`replyFieldHTML`: його власний підвал сховано стилем, бо «Відправити» живе в рядку нижче й відправляє й без тексту, коли в пачці є піни),
 * меню моделі й режиму з налаштувань адаптера, «Відправити» з числом пачки ВСЕРЕДИНІ («↑ N») і, поки хід іде, «Стоп» ПОРУЧ: відправка тоді ставить наступну
 * пачку в чергу. Блок черги стоїть над полем, зростаючи з ним в одну форму. У порожньому полі — «Напишіть агенту», а назва для читача —
 * `aria-label` (`replyFieldHTML` бере її з `placeholder`, тож видиму підказку підставляємо після побудови).
 */
/** Кнопки місця (у рядку під полем перед «↑»; у картці «Зовні» — в її шапці): над острівцем — «У панель» і «Згорнути», в панелі — «В острівець» (лише там, де острівцевий композер можливий). */
export function placeButtonsHTML({ place = "panel", canIsland = false } = {}) {
  const b = (label, icon, attrs) => buttonHTML({ label, icon, iconOnly: true, kind: "ghost", size: "sm", attrs });   // лише значок: назва — у тултіпі й для читача
  if (place === "island") return b(tr("agmToPanel"), "dockpanel", 'data-agm-act="place" data-place="panel"') + b(tr("agmCollapse"), "chevdown", 'data-agm-act="collapse"');
  return canIsland ? b(tr("agmToIsland"), "dockisland", 'data-agm-act="place" data-place="island"') : "";
}

/** Розмітка списку (`role=listbox`); `id` — основа для `aria-controls` / `aria-activedescendant`; `active` — індекс. Опис — лише коли подія його принесла. Назви екрануються. */
export function slashMenuHTML({ items = [], active = 0, id = "agc-slash", label = "" } = {}) {
  if (!items.length) return "";
  return `<div class="agc-slash" id="${esc(id)}" role="listbox" aria-label="${esc(label)}">`
    + items.map((it, i) => `<div class="agc-slash__o" id="${esc(id)}-${i}" role="option" aria-selected="${i === active ? "true" : "false"}" data-slash="${esc(it.name)}">`
      + `<span class="agc-slash__n">/${esc(it.name)}</span>${it.description ? `<span class="agc-slash__d">${esc(it.description)}</span>` : ""}</div>`).join("")
    + "</div>";
}

/**
 * Картка «агент у вашому вікні» («Зовні», O5): стоїть ЗАМІСТЬ композера — над острівцем чи внизу панелі; поля й відправки нема. Зверху стан (крапка + слова) і кнопки місця
 * (ті самі, що в композера); підключено — рядок «перейдіть у вікно агента й скажіть» і готова фраза з «Скопіювати»; не підключено — рядки агентів із «Підключити» (ті самі
 * `agentRowHTML`, що в діалозі «Підключити агента до простору») і НІЯКОЇ фрази; унизу — що чекає й що в роботі: над острівцем чипи без «×», у панелі рядки «в роботі / чекає».
 * `m` — `ownCardModel`; сирих даних тут нема: назви елементів екрануються, дії кнопок — `data-agm-act` (місце) і `data-th="ag"` (підключення), їх веде `app.js`.
 */
const OWN_ICON = Object.freeze({ team: "comment", flow: "flowedit" });
export function ownCardHTML(m) {
  const connected = m.state === "connected";
  const dot = `<div class="agc-own__status"><span class="agc-own__dot" aria-hidden="true"></span><span>${esc(!connected ? tr("agOwnMissing") : tr(m.listener === "listening" ? "agOwnListening" : "agOwnConnected", m.name))}</span></div>`;
  const head = `<div class="agc-own__head">${dot}<div class="agc-own__top">${placeButtonsHTML({ place: m.place, canIsland: m.canIsland })}</div></div>`;
  let body = "";
  if (m.listener === "listening" || m.listener === "busy") body = "";   // агент уже чекає на картки: фраза не потрібна
  else if (connected) body = `<p class="agc-own__line">${esc(tr("agOwnLine"))}</p>${promptHTML({ text: tr("agOwnPrompt"), copyLabel: tr("agOwnCopy"), copiedLabel: tr("agOwnCopied"), attrs: 'data-own="prompt"' })}`;
  else if (m.rows.length) body = `<p class="agc-own__line">${esc(tr("agOwnConnect"))}</p><div class="set-rows fr-run agc-own__rows">${m.rows.map((r) => agentRowHTML(r, m.busy)).join("")}</div>`;
  let list = "";
  if (m.items.length) {
    const work = m.items.filter((i) => i.working).length;
    const name = esc(tr("agOwnWaitLabel", m.items.length - work, work));
    if (m.place === "island") {
      list = `<div class="agc-own__chips" role="group" aria-label="${name}">${m.items.map((i) => itemChipHTML({ label: i.label, pin: i.n, icon: i.n ? null : OWN_ICON[i.source] ?? "comment", agent: true, live: i.working && i.n != null })).join("")}</div>`;
    } else {
      list = `<ul class="agc-own__list" aria-label="${name}">${m.items.map((i) => `<li class="agc-own__item">${bubbleHTML({ n: i.n, agent: true, live: i.working })}<span class="agc-own__t">${esc(i.label)}</span>`
        + `${badgeHTML({ text: tr(i.working ? "agOwnWork" : "agOwnWait"), size: "sm" })}</li>`).join("")}</ul>`;
    }
  }
  return `<section class="agc-own" role="group" aria-label="${esc(tr("agOwnLabel"))}" data-own="${m.state}" data-place="${m.place}">${head}${body}${list}</section>`;
}

/**
 * Примітка композера: збій відправки (тон застереження, `role="alert"`) і рядок про ліміт плану (B3a). Коли збій — саме «ліміт», а рядок про ліміт є, лишається ВІН (і з `role=alert`, бо несе свіжий збій відправки): він каже вікно й час скидання,
 * а збій каже те саме без них. Рядок про ліміт — не тривога (`role` не ставимо): він стоїть, поки ліміт діє, а не з'являється раптом.
 */
function noteHTML(error, limit) {
  if (error === "limit" && limit && limit.tone === "warn") return composerNoteHTML({ text: limit.text, tone: "warn", alert: true });   // це свіжий збій відправки: тривога лишається, текст — точніший
  const err = error ? composerNoteHTML({ text: errorText(error), tone: "warn", alert: true }) : "";
  return err + (limit ? composerNoteHTML({ text: limit.text, tone: limit.tone }) : "");
}

/**
 * Шматки композера (B2a): кожен малюється окремо (`paintComposerParts`), поле — лише при першій побудові (воно НЕ шматок). `error` — код збою відправки:
 * він живе в рядку-примітці композера (в обох місцях), а не лише в чаті панелі, якого над острівцем не видно; сирий код не показується ніколи.
 * → `{ queue, chipsHTML, chips, top, note, left, right, field, text }` (`chips` — група з назвою, `chipsHTML` — чипи без групи для будівника).
 */
/** Чипи вибраних на макеті елементів (B3b): назва, у підказці — вона ж повністю й позначка про скорочення (селектор — лише агентові); ✕ прибирає з повідомлення. */
export function contextChipsHTML(items) {
  return arr(items).map((x, i) => itemChipHTML({ label: short(x.label, 28) || "\u2026", icon: "pick",
    attrs: `data-tip="${esc(x.trimmed ? `${x.label} · ${tr("agmContextTrimmed")}` : x.label)}"`,
    removeLabel: `${tr("agmContextRemove")}: ${short(x.label, 28)}`, removeAttrs: `data-agm-act="context-remove" data-i="${i}"` })).join("");
}
/** Елементи в рядку черги чи відправленому повідомленні: значок і назва, так само скромно, як піни. */
const contextRows = (items, cls) => arr(items).map((x) => `<div class="${cls}">${ico("pick", 14)}<span class="${cls}__t">${esc(x.label || x.selector || "")}</span></div>`).join("");

export function composerParts({ config = null, pins = [], text = "", ready = false, running = false, queued = null, queuedPins = [], queuedMore = [], externalWorking = false, place = "panel", canIsland = false, error = "", rate = null, now = Date.now(), command = false, context = [], pick = null, other = null, queuedElsewhere = 0, usage = null, ownOff = false, quietQueue = false, canShrink = undefined, card = null, screen = null, models = null, answered = null } = {}) {
  const n = arr(pins).length;
  const m = islandSendModel({ ready, pending: n, external: externalWorking, draft: text, t: tr });
  const label = tr("agmInputLabel");
  const field = replyFieldHTML({ id: "agc", value: text, placeholder: label, sendLabel: tr("agmSend"), cancelLabel: tr("agmStop"), open: true, attrs: 'data-agm="field"' })
    .replace(` placeholder="${esc(label)}"`, ` placeholder="${esc(tr("agmInputPh"))}"`);
  const ring = config ? ringHTML({ usage, config, ownOff, canShrink }) : "";
  const menus = config ? modeMenuHTML(config) + modelMenuHTML(config, { models, answered }) : "";
  const stop = running ? buttonHTML({ label: tr("agmStop"), icon: "stop", iconOnly: true, kind: "line", size: "sm", attrs: 'data-agm-act="cancel"' }) : "";
  /* Команда йде сама: пачка не їде з нею, тож числа на кнопці нема, а назва й підказка це кажуть. */
  const send = command
    ? buttonHTML({ label: tr("agmSendCommand"), icon: "up", iconOnly: true, kind: ready ? "primary" : "ghost", size: "sm", disabled: !ready, attrs: 'data-agm-act="send"' })
    : buttonHTML({ label: m.label, icon: m.icon, iconOnly: true, kind: m.kind, size: "sm", disabled: m.disabled, attrs: 'data-agm-act="send"' });
  const screenChip = command || card ? "" : screenChipHTML(screen);
  const chips = screenChip + chipsHTML(pins) + contextChipsHTML(context);
  const place_ = card ? "" : placeButtonsHTML({ place, canIsland });
  const sendCard = card ? buttonHTML({ label: tr("agmSend"), icon: "up", iconOnly: true, kind: text.trim() || card.again ? "primary" : "ghost", size: "sm", disabled: !text.trim() && !card.again, attrs: 'data-agm-act="send"' }) : "";
  const held = arr(queued?.context).length;
  if (held && Object.hasOwn(QUEUED_ERRORS, error)) error = `${error}+${held}`;
  return { queue: elsewhereHTML(other) + queueRowHTML(quietQueue ? null : queued, queuedPins, queuedMore, { elsewhere: queuedElsewhere }), chipsHTML: chips, chips: composerChipsHTML(chips, tr(screenChip ? "agmChipsAll" : "agmChipsLabel")), top: "",
    note: noteHTML(error, limitNote({ rate, now, t: tr })), placeholder: card ? (card.team ? tr("agkTeamNote") : tr("agkReplyOn", card.n)) : tr("agmInputPh"), left: (pick ? buttonHTML({ label: tr("agmPick"), icon: "pick", iconOnly: true, kind: "ghost", size: "sm", pressed: !!pick.on, disabled: !pick.can, attrs: 'data-agm-act="pick"' }) : "") + ring + menus,
    right: stop + place_ + (sendCard || send), field, text };
}

/** Назви композера й поля зараз: група — `agmComposerLabel`, поле — `agmInputLabel` (мова змінилась — `relabelComposer` ставить їх на місці). */
export const composerLabels = () => ({ label: tr("agmComposerLabel"), fieldLabel: tr("agmInputLabel"), placeholder: tr("agmInputPh") });
/** Голова відкритої картки: назад, номер (тон — як у рядку переліку) і перші слова коментаря. */
export function cardHeadHTML({ n, text = "", tone = "ink", live = false } = {}) {
  const pin = Number.isInteger(n) && n >= 1 ? bubbleHTML({ n, tone, agent: true, live }) : "";
  return `<div class="agc-cardhead">${buttonHTML({ label: tr("agkBack"), icon: "chevleft", iconOnly: true, kind: "ghost", size: "sm", attrs: 'data-agm-act="card-close"' })}${pin}<span class="agc-cardhead__t" data-tip="${esc(short(text, 200))}">${esc(text)}</span></div>`;
}
/** Слова дизайнера у відкритій картці — темна бульбашка праворуч, без номера: це ж ця картка. */
export const ownWordsHTML = (text) => (text ? `<div class="agc-msg agc-msg--user"><div class="agc-user">${esc(text)}</div></div>` : "");
const WHY_KEYS = Object.freeze({ stopped: "agkWhyStopped", failed: "agkWhyFailed", restart: "agkWhyRestart", limit: "agkWhyLimit", auth: "agkWhyAuth", billing: "agkWhyBilling", "no-answer": "agkWhyNoAnswer" });
const pad2 = (n) => String(n).padStart(2, "0");
/** Рядки під карткою: чому повернулась, які слова ще не дійшли (піде само чи чекає «↑», з ×) і чи прочитав агент відповідь. `drop` — атрибути кнопки ×. */
export function cardNotesHTML({ reason = "", resetsAt = null, next = "", unsent = "", unread = false } = {}, { drop = "" } = {}) {
  const why = own(WHY_KEYS, reason, null);
  const at = why && Number.isFinite(resetsAt) && resetsAt > 0 ? new Date(resetsAt * 1000) : null;
  const kept = [["agkNext", next], ["agkUnsent", unsent]].filter(([, v]) => typeof v === "string" && v !== "").map(([k, v]) => `<div class="agc-kept"><span class="agc-kept__t" data-tip="${esc(short(v, 280))}"><b>${esc(tr(k))}</b> ${esc(v)}</span>`
    + buttonHTML({ label: tr("agkDrop"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: drop }) + `</div>`).join("");
  return (why ? `<div class="agc-why">${esc(tr(why))}${at ? ` · ${esc(tr("agkResets", `${pad2(at.getHours())}:${pad2(at.getMinutes())}`))}` : ""}</div>` : "") + kept
    + (unread && !kept ? `<div class="agc-why">${esc(tr("agkUnread"))}</div>` : "");
}
/** Дозволи «Завжди», які памʼятає сервер: скільки їх і кнопка «Забрати». */
export const alwaysHTML = (n, attrs) => (n > 0 ? `<div class="agc-always"><span>${esc(tr("agkAlways", n))}</span><button class="ag-lnk" type="button" ${attrs}>${esc(tr("agkForget"))}</button></div>` : "");
/** Скільки дозволів у зведенні сервера `{tools, commands}`. */
export const alwaysCount = (a) => arr(a?.tools).length + (Number(a?.commands) || 0);
/** Репліки, які лежать у самому коментарі: дизайнера — його бульбашкою, агента — його текстом, чужі — з іменем. */
export const threadHTML = (thread) => arr(thread).map((m) => (m.who === "me" ? ownWordsHTML(m.text)
  : `<div class="agc-msg agc-msg--agent">${m.who === "other" ? `<b>${esc(m.name)}</b> ` : ""}${esc(m.text)}</div>`)).join("");
/**
 * Чи читається нитка коментаря всередині ходів розмови картки. Так — коли хоч один хід поніс репліку з id, або коли ходи нового запису, а всі репліки людей
 * мають id (перший хід ще нічого не ніс, і питання агента стоїть після нього). Старий журнал, репліки без id і картка без ходів — нитка вгорі.
 */
export function threadInTurns(rows, thread) {
  const turns = arr(rows).filter((r) => r.kind === "user" && r.replies);
  return turns.some((r) => r.replies.length) || (turns.length > 0 && arr(thread).every((m) => m.who === "agent" || m.id));
}
/** Картка, за яку агент ще не брався. */
export const cardEmptyHTML = () => `<div class="agc-cardempty">${esc(tr("agkEmpty"))}</div>`;
/** Рядок очікування: що зараз іде чи чекає; `action` — кнопка праворуч. */
export const waitRowHTML = (icon, text, action = "") => `<div class="agc-wait">${ico(icon, 14)}<span data-tip="${esc(text)}">${esc(text)}</span>${action}</div>`;
/** Композер повністю (перша побудова): ті самі шматки, що далі малюються по одному. */
export function composerHTML(opts = {}) {
  const p = composerParts(opts);
  return `<div class="agc-cwrap"><div class="agc-queue-slot" data-cp="queue">${p.queue}</div>`
    + composerShellHTML({ chipsHTML: p.chipsHTML, chipsLabel: tr("agmChipsLabel"), headHTML: p.top, noteHTML: p.note, fieldHTML: p.field, leftHTML: p.left, rightHTML: p.right,
      label: tr("agmComposerLabel"), attrs: 'data-agm="composer"' }) + "</div>";
}

/**
 * Блок черги над композером (v5): «Наступна пачка · N» (хід чекає, поки йде попередній) з × і рядки пінів (номер і текст), або причина, чому хід ще не
 * стартував. `queuedPins` — `[{id, n, text}]` пінів цього ходу з довідника.
 */
export function queueRowHTML(turn, pins = [], more = [], { elsewhere = 0 } = {}) {
  const key = queueKey(turn);
  /* Свого ходу в черзі нема, а чужі є: лише число, без ×. */
  if (!key) return elsewhere > 0 ? `<div class="agc-queue"><div class="agc-queue__more">${esc(tr("agmQueueElsewhere", elsewhere))}</div></div>` : "";
  const n = arr(turn.pins).length;
  const head = n > 0 ? `<span class="agc-queue__n">${esc(tr("agmQueueNext", n))}</span>` : "";
  const why = queueWhy(turn, tr);                                                                    // хід чекає (слот, задача або інший чат у цій задачі): причина — одна для рядка й для підказки торця
  const rows = turn.command ? `<div class="agc-q-row"><span class="agc-q-row__t">${esc(short(turn.text, 80))}</span></div>`   // черга з командою: що саме чекає, бо пінів у неї нема
    : arr(pins).map((p) => `<div class="agc-q-row">${bubble(p.n)}<span class="agc-q-row__t">${esc(short(p.text, 80))}</span></div>`).join("") + contextRows(turn.context, "agc-q-row");
  const rest = arr(more).length ? `<span class="agc-queue__more" data-tip="${esc(arr(more).map((x) => short(x, 40) || "\u2026").join(" \u00b7 "))}">${esc(tr("agmQueueMore", arr(more).length))}</span>` : "";   // × знімає показаний, тоді видно наступний
  /* Коли чекають і інші розмови, рахунок один і стоїть окремим рядком: два числа поряд читалися б як одне й те саме. */
  const tip = arr(more).length ? ` data-tip="${esc(arr(more).map((x) => short(x, 40) || "\u2026").join(" \u00b7 "))}"` : "";
  const line = elsewhere > 0 ? `<div class="agc-queue__more"${tip}>${esc(arr(more).length ? tr("agmQueueBoth", arr(more).length, elsewhere) : tr("agmQueueElsewhere", elsewhere))}</div>` : "";
  return `<div class="agc-queue" role="group" aria-label="${esc(n > 0 ? tr("agmQueueNext", n) : why)}"><div class="agc-queue__h">${head}<span class="agc-queue__why">${esc(why)}</span>${elsewhere > 0 ? "" : rest}`
    + buttonHTML({ label: tr("agmQueueCancel"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: 'data-agm-act="queue-cancel"' }) + `</div>${rows}${line}</div>`;
}

/** Інша розмова цієї задачі чекає на дизайнера: її картка дозволу чи питання — там, тож звідси одна кнопка туди. `other` — `{chat, title}`. */
export function elsewhereHTML(other) {
  if (!other) return "";
  return `<div class="agc-elsewhere" role="status"><span class="agc-elsewhere__t">${esc(tr(other.card ? "agmElsewhereCard" : "agmElsewhere", name40(other.title) || tr("agmHistUntitled")))}</span>`
    + buttonHTML({ label: tr("agmElsewhereOpen"), kind: "line", size: "sm", attrs: `data-agm-act="chat-open" data-chat="${esc(other.chat)}"` }) + "</div>";
}

/** Кнопка картки несе розмову, для якої картку намальовано: натиск із неї йде тільки туди (R-1). */
const ofConversation = (id) => (id ? ` data-conversation="${esc(id)}"` : "");

/** Картка дозволу: що саме агент хоче зробити, поза межами задачі — застереження; кнопки лише з видів, які запит запропонував. */
export function permissionCardHTML(row, conversation = null) {
  /* Слова команді: малюємо `team.ids` і `team.text` цілими, а не `target`/`full` (ті ріжуться); «Завжди» тут нема. */
  const team = row.team && Array.isArray(row.team.ids) && typeof row.team.text === "string" ? row.team : null;
  const long = row.truncated === true && typeof row.full === "string";          // ціль обрізано в рядку картки: людина бачить усе під розгортанням
  /* «Завжди для цього» — кожен виклик цього інструмента. Його нема для виходу з плану (A1 `NEVER_ALWAYS`) і коли людина не бачить виклику цілком (обрізано чи довше за ліміт). `options` — рядки видів (A1 `describe`). */
  const noAlways = row.tool === "ExitPlanMode" || long || row.overflow === true || !!team;
  const kinds = arr(row.options).map((o) => (o && typeof o === "object" ? o.kind : o)).filter((k) => typeof k === "string" && Object.hasOwn(BUTTON_KINDS, k) && !(noAlways && k === "allow_always"));
  /* Вікно розрізняє, що запамʼятає «Завжди» (`agent_policy.keyed_by_name`): правки, читання, відкриття й інструменти MCP — за назвою; усе інше — лише точно цей самий виклик. */
  const exact = row.what === "run" || (row.what === "other" && !row.server);
  const always = exact ? "agmAllowSame" : "agmAllowAlways";
  const what = own({ edit: "agmWhatEdit", run: "agmWhatRun", open: "agmWhatOpen", read: "agmWhatRead", search: "agmWhatSearch" }, row.what, "agmWhatOther");
  /* Відповідь вже в дорозі (`pending`): кнопок нема, підсумок покаже подія `.done`; другий клік не шле другий запит. */
  /* Запит написати команді: лише разовий дозвіл і відмова, а поки не видно всіх коментарів — сама відмова. */
  /* Місця кнопок не міняються: поки ціль не видно, «Дозволити» стоїть на своєму вимкнена й показує на рядок, що каже чому. */
  const why = team ? `agc-why-${`${conversation || ""}-${row.request}`.replace(/[^\w-]/g, "_")}` : "";
  const request = team ? teamRequestHTML(team, { tool: row.tool, answered: !!row.answered, request: row.request, why }) : null;
  const offered = !team ? kinds : kinds.filter((k) => k === "reject_once" || k === "allow_once");
  const buttons = row.answered === "pending" ? ""
    : row.answered ? `<span class="agc-card__done">${esc(tr(row.answered === "reject_once" || row.answered === "cancelled" ? "agmDenied" : "agmAllowed"))}</span>`
    : offered.map((k) => {
      const full = tr(k === "allow_always" ? always : BUTTON_KINDS[k]);
      const cut = k === "allow_always";                   // три кнопки в один ряд: коротке слово, повне — у підказці й для читача екрана
      const gate = team && k === "allow_once";
      const shut = gate && request.blind;
      return buttonHTML({ label: cut ? tr("agmAlwaysShort") : full, kind: k === "allow_once" ? "primary" : k === "reject_once" ? "line" : "ghost", size: "sm", disabled: shut,
        attrs: `data-agm-act="perm" data-request="${esc(row.request)}" data-option="${esc(k)}"${ofConversation(conversation)}${cut ? ` data-tip="${esc(full)}" aria-label="${esc(full)}"` : ""}`
          + (shut ? ` aria-describedby="${esc(why)}"` : gate && request.since ? ` data-since="${request.since}"` : "") });
    }).join("");
  if (team) return `<div class="agc-card agc-card--perm agc-card--team" data-request="${esc(row.request)}">${request.html}<div class="agc-card__acts">${buttons}</div></div>`;
  return `<div class="agc-card agc-card--perm" data-request="${esc(row.request)}"><div class="agc-card__head">${esc(tr(what))}</div>`
    + `<code class="agc-card__target">${esc(row.target || "")}</code>`
    + (long ? `<details class="agc-card__full"><summary>${esc(tr(row.what === "other" ? "agmShowAll" : "agmShowFull"))}</summary><code class="agc-card__target">${esc(row.full)}</code></details>` : "")
    + (row.outside ? `<div class="agc-card__warn">${esc(tr("agmOutside"))}</div>` : "")
    + `<div class="agc-card__acts">${buttons}</div></div>`;
}

/** Картка питання (`elicitation`, форма): варіанти як є, власна відповідь окремим полем, «Відповісти»/«Пропустити». */
export function askCardHTML(row, conversation = null, { group = "" } = {}) {
  const qs = arr(row.questions).map((q, i) => {
    const type = q.multi ? "checkbox" : "radio";
    /* Ім'я групи радіо несе id запиту: відповіджена картка лишається в чаті, і спільне імʼя з'єднало б радіо двох карток в одну групу (вибір в одній скидав би іншу). */
    const opts = arr(q.options).map((o) => `<label class="agc-opt"><input type="${type}" name="agc-q-${esc(group)}${esc(row.request)}-${i}" value="${esc(o.value)}"><span>${esc(o.label)}</span></label>`).join("");
    const custom = q.custom ? `<input class="agc-custom" type="text" maxlength="500" placeholder="${esc(tr("agmAskCustom"))}" aria-label="${esc(tr("agmAskCustom"))}">` : "";
    return `<fieldset class="agc-q" data-key="${esc(q.key)}" data-multi="${q.multi ? "1" : "0"}"><legend>${esc(q.label)}</legend>${opts}${custom}</fieldset>`;
  }).join("");
  const acts = row.answered === "pending" ? "" : row.answered ? `<span class="agc-card__done">${esc(tr(row.answered === "accept" ? "agmAnswered" : "agmSkipped"))}</span>`
    : buttonHTML({ label: tr("agmAskAccept"), kind: "primary", size: "sm", attrs: `data-agm-act="ask-accept" data-request="${esc(row.request)}"${ofConversation(conversation)}` })
      + buttonHTML({ label: tr("agmAskDecline"), kind: "line", size: "sm", attrs: `data-agm-act="ask-decline" data-request="${esc(row.request)}"${ofConversation(conversation)}` });
  return `<div class="agc-card agc-card--ask" data-request="${esc(row.request)}"${ofConversation(conversation)}>${row.message ? `<div class="agc-card__head">${esc(row.message)}</div>` : ""}${qs}<div class="agc-card__acts">${acts}</div></div>`;
}

const baseName = (p) => p.split("/").filter(Boolean).pop() || p;
/** Над чим саме дія: файл (довгий шлях — лише імʼя), команда чи запит; назви інструмента тут нема ніколи. `full` — для підказки. */
function stepOf({ kind, title = "", where = "" }) {
  if (kind === "read" || kind === "edit" || kind === "delete" || kind === "move") return { text: where.length > 24 ? baseName(where) : where, full: where };
  const said = rawTitle(title) ? "" : String(title);
  if (kind === "execute") return { text: said, full: said };
  if (kind === "search" || kind === "fetch") { const q = said.replace(/^(?:Grep|Glob|Fetch|Search)\s*/, ""); return { text: q, full: q }; }
  return { text: where.length > 24 ? baseName(where) : where, full: where };
}
/** «Працює…» з мерехтінням (одне над словом і трьома крапками, як в острівці) і поточною дією (останній незавершений інструмент): що саме й де. */
export function workingHTML(act) {
  const key = act ? own(ACT_KEYS, act.kind, "agmActOther") : "";
  const { text, full } = act ? stepOf(act) : {};
  const what = act && (text || key !== "agmActOther") ? `${tr(key)}${text ? `: ${short(text, 60)}` : ""}` : "";   // інструмент без свого імені сказав би «Працює» вдруге
  return `<div class="agc-work" role="status"><span class="agc-work__t">${esc(tr("agmWorking"))}</span>`
    + (what ? `<span class="agc-work__what"${full && full !== text ? ` data-tip="${esc(full)}"` : ""}>${esc(what)}</span>` : "") + `</div>`;
}

/** Хід-команда «стиснути» йде: замість «Працює…» — слова про стиснення (той самий блиск). */
export function compactingHTML() {
  return `<div class="agc-work" role="status"><span class="agc-work__t">${esc(tr("agmCompacting"))}</span></div>`;
}

/** Межа стиснення розмови (ручного чи самого `claude`): лінія з підписом, як у прототипі v5. */
export function compactedHTML() {
  return `<div class="agc-sep" role="separator" aria-label="${esc(tr("agmCompacted"))}"><span>${esc(tr("agmCompacted"))}</span></div>`;
}

/** Блок «Деталі · N»: службові рядки ходу (інструменти — назва дії; внутрішні назви `mcp__…` і `сервер.дія` замінює слово дії; роздуми). Згорнутий; службові інструменти пропущено. */
export function detailsHTML(rows) {
  const items = arr(rows).filter((r) => !(r.kind === "tool" && r.fold));
  if (!items.length) return "";
  const body = items.map((r) => r.kind === "thought" ? `<div class="agc-thought">${renderText(r.text)}</div>`
    : `<div class="agc-tool" data-status="${esc(r.status || "")}"><span class="agc-tool__title">${esc(rawTitle(r.title) || !r.title ? tr(own(ACT_KEYS, r.tool, "agmActOther")) : r.title)}</span>${r.status === "stopped" ? `<span class="agc-tool__stop">${esc(tr("agmToolStopped"))}</span>` : ""}</div>`).join("");
  return `<details class="agc-details"><summary>${esc(tr("agmDetails", items.length))}</summary>${body}</details>`;
}

/** Кінець ходу: помилка (одним рядком), «зупинено» або результати по пінах останнього повідомлення з «Повторити» для повернених у пачку. */
export function turnEndHTML(row, userRow) {
  /* Тексту помилки адаптера (`error.text`) не показуємо ніколи: імена винятків і внутрішні коди — не для дизайнера. Речення стоїть за видом помилки. */
  if (row.error) return `<div class="agc-turn agc-turn--err" role="alert">${esc(tr(own(ERROR_KEYS, row.error.errKind, "agmErrProtocol")))}</div>`;
  if (row.cancelled) return `<div class="agc-turn">${esc(tr("agmTurnStopped"))}</div>`;
  const pins = arr(userRow && userRow.pins);
  if (!pins.length) return `<div class="agc-turn">${esc(tr("agmTurnDone"))}</div>`;
  const li = pins.map((p) => {
    const r = (row.results || {})[p.id] || null;
    const key = resultKey(r);
    const again = r === "back" ? buttonHTML({ label: tr("agmRetry"), kind: "ghost", size: "xs", attrs: `data-agm-act="retry" data-pin="${esc(p.id)}"` }) : "";
    return `<li class="agc-res${r ? ` agc-res--${esc(r)}` : ""}">${bubble(p.n, r === "question" ? "ask" : "ink")}<span class="agc-res__t">${esc(short(p.text, 80))}</span>`
      + `<span class="agc-res__s">${key ? esc(tr(key)) : ""}</span>${again}</li>`;
  }).join("");
  return `<ul class="agc-results">${li}</ul>`;
}

/** Картка «Агент мовчить N хв»: «Зупинити» або «Чекати далі» (після відповіді кнопки зникають). */
export function silentCardHTML(row) {
  const acts = row.dismissed ? "" : `<div class="agc-card__acts">${buttonHTML({ label: tr("agmSilentStop"), kind: "line", size: "sm", attrs: 'data-agm-act="cancel"' })}`
    + `${buttonHTML({ label: tr("agmSilentWait"), kind: "ghost", size: "sm", attrs: 'data-agm-act="silent-wait"' })}</div>`;
  return `<div class="agc-card agc-card--silent"><div class="agc-card__head">${esc(tr("agmSilent", row.minutes))}</div>${acts}</div>`;
}

/** Картка збою процесу агента з «Перезапустити» (історію чату Claude Code підніме сам). */
export function crashCardHTML() {
  return `<div class="agc-card agc-card--crash" role="alert"><div class="agc-card__head">${esc(tr("agmCrash"))}</div>`
    + `<div class="agc-card__acts">${buttonHTML({ label: tr("agmRestart"), kind: "primary", size: "sm", attrs: 'data-agm-act="restart"' })}</div></div>`;
}

/** Повідомлення чату за видом рядка моделі; `ctx.userRow` — останнє повідомлення дизайнера (для результатів пінів). */
export function messageHTML(row, ctx = {}) {
  switch (row.kind) {
    case "user": { let heard = "";
    if (ctx.own) {                                               // розмова картки: лише нові слова; сам коментар уже стоїть першим
      const rest = arr(row.pins).filter((p) => p.id !== ctx.own);
      /* Репліки, які поніс хід, стоять тут, на своєму місці в розмові (`ctx.heard`). */
      if (row.replies) {
        heard = row.replies.map((r) => (ctx.heard ? ctx.heard(r) : threadHTML([{ who: "me", text: r.text }]))).join("");
        row = { ...row, text: row.rest };
      }
      if (!rest.length && !arr(row.context).length) return heard + ownWordsHTML(row.text);
      row = { ...row, pins: rest };
    }
    return heard + `<div class="agc-msg agc-msg--user">${row.text ? `<div class="agc-user">${esc(row.text)}</div>` : ""}${row.context && row.context.length
      ? `<div class="agc-ub">${contextRows(row.context, "agc-ubr")}</div>` : ""}${row.pins && row.pins.length
      ? `<div class="agc-ub">${row.pins.map((p) => `<div class="agc-ubr">${bubble(p.n)}<span class="agc-ubr__t">${esc(p.text || "")}</span>`
        + `${ctx.edited && ctx.edited.has(p.id) ? `<span class="agc-ubr__edit">${esc(tr("agmPinEdited"))}</span>` : ""}</div>`).join("")}</div>` : ""}</div>`; }
    case "text": return `<div class="agc-msg agc-msg--agent">${renderText(row.text)}</div>`;
    case "permission": return permissionCardHTML(row, ctx.conversation);
    case "ask": return askCardHTML(row, ctx.conversation);
    case "turnEnd": return row.dup ? "" : turnEndHTML(row, ctx.userRow);
    case "error":
      if (row.errKind === "protocol") return "";                                   // окрема помилка протоколу не завершила хід: нічого не показуємо (контролер пише `console.warn`)
      return `<div class="agc-turn agc-turn--err" role="alert">${esc(tr(own(ERROR_KEYS, row.errKind, "agmErrProtocol")))}`
      + `${row.errKind === "gone" && !row.replay ? buttonHTML({ label: tr("agmDelete"), kind: "line", size: "sm", attrs: 'data-agm-act="chat-delete-ask"' }) : ""}</div>`;
    case "silent": return silentCardHTML(row);
    case "picture": return pictureHTML(row, tr);
    case "compacted": return compactedHTML();
    default: return "";
  }
}

/**
 * Весь чат: блоки по порядку (службові рядки злито в «Деталі»), «Працює…» поки хід іде, картка збою наприкінці. `edited` — id пінів, текст яких змінили
 * після відправки: їхній рядок у повідомленні ходу, що йде, каже «змінено після відправки» (агент тримає старий текст).
 */
export function chatHTML(chat, { edited = [], conversation = null, results = true, own = null, pictureTurn = null, thread = null } = {}) {   // `results: false` — розмова картки: «повернуто в пачку» й «Повторити» там ні до чого, стан каже сама картка
  let userRow = null;
  /* Нитка виводиться в своєму порядку й кожне повідомлення раз: перед реплікою, яку поніс хід, — усе, що стоїть у нитці раніше й ще не виведене; решта — в кінці. */
  const list = arr(thread), at = new Map(list.map((m, i) => [m.id, i]).filter(([id]) => id)), said = new Set();
  let next = 0;
  const through = (end) => { const part = list.slice(next, end); next = Math.max(next, end); return threadHTML(part); };
  const heard = (r) => {
    if (said.has(r.id)) return "";                                                  // ту саму репліку несе й наступний хід
    said.add(r.id);
    return at.has(r.id) ? through(at.get(r.id) + 1) : threadHTML([{ who: "me", text: r.text }]);   // прибрана з коментаря — те, що поніс хід
  };
  const lastUser = [...chat.rows].reverse().find((r) => r.kind === "user");
  const mark = chat.turnOpen && edited.length ? new Set(edited) : null;
  const crash = crashed(chat);
  // Збій процесу ДО ходу: останній рядок — окремий `error process`, а картка збою (з «Перезапустити») каже те саме. Лишаємо ОДИН алерт — картку збою, бо вона несе дію.
  // (`gone` не має картки збою: там лишається окремий рядок із «Видалити»; інші види помилок картку не замінюють.)
  const tail = [...chat.rows].reverse().find((r) => !(r.kind === "turnEnd" && r.dup));
  const absorbed = crash && tail && tail.kind === "error" && tail.errKind === "process" ? tail : null;
  let deniedShown = false;                                                         // один рядок «міст не зміг спитати» на хід: після блоку «Деталі», де стоїть відмова
  const blocks = groupRows(chat.rows);
  const out = blocks.map((b) => {
    if (b === absorbed) return "";
    if (b.kind === "details") {
      const denied = !deniedShown && b.rows.some(bridgeDenied);
      if (denied) deniedShown = true;
      return detailsHTML(b.rows) + (denied ? `<div class="agc-turn agc-turn--err" role="alert">${esc(tr("agmBridgeDenied"))}</div>` : "");
    }
    if (b.kind === "user") { userRow = b; deniedShown = false; }
    if (pictureTurn !== null && b.kind === "picture" && b.turn !== pictureTurn) return "";   // картка показує лише картинку останньої зміни
    if (!results && b.kind === "turnEnd" && !b.error && !b.cancelled) return "";
    return messageHTML(b, { userRow, edited: b === lastUser ? mark : null, conversation, own, heard });
  });
  /* Найновіше з нитки — в кінці, але запит ходу, що чекає відповіді, лишається останнім над полем. */
  const ask = blocks.findIndex((b, i) => i > blocks.indexOf(lastUser) && isOpenCard(b));
  out.splice(ask < 0 ? out.length : ask, 0, through(list.length));
  /* Запит чи питання без відповіді — агент не працює, а чекає (острівець у цю мить каже «Чекає»): рядка «Працює…» тоді нема. */
  if (chat.turnOpen && !chat.rows.some((r) => isOpenCard(r))) out.push(lastUser && lastUser.command === "shrink" ? compactingHTML() : workingHTML(activity(chat)));
  if (crash) out.push(crashCardHTML());
  return out.join("");
}

/** Повідомлення «Чату», що чекають, поки агент робить картку: бульбашка в розмові, під нею «у черзі»; × — на останньому (його й знімає черга). */
export function queuedHTML(turns) {
  return arr(turns).map((t, i) => messageHTML({ kind: "user", text: t.text, pins: t.pins, context: t.context })
    + `<div class="agc-queued">${badgeHTML({ text: tr("agkQueued"), size: "sm" })}`
    + (i === turns.length - 1 ? buttonHTML({ label: tr("agmQueueCancel"), icon: "x", iconOnly: true, kind: "ghost", size: "xs", attrs: `data-agm-act="queue-cancel" data-tip="${esc(tr("agmQueueCancel"))}"` }) : "")
    + `</div>`).join("");
}

/** Тихе попередження про версію `claude` (A1: `warning` `newer`/`older` у знімку лише коли `claude` знайдено й запускається): рядок під карткою, без кнопок і без червоного, відправку не чіпає (спека: «новіша версія — тихе попередження на рядку середовища»). Версії — зі знімка, екрановані; чужого значення `warning` не показуємо. */
function rtWarnHTML(snap, state) {
  const key = snap && state === "ready" ? ({ newer: "agmRtWarnNewer", older: "agmRtWarnOlder" })[snap.warning] : null;
  if (!key) return "";
  const v = typeof snap.claude?.version === "string" ? snap.claude.version : "";
  const tested = typeof snap.claude?.tested === "string" ? snap.claude.tested : "";
  return `<div class="agc-rt__warn" role="note">${esc(tr(key, v, tested))}</div>`;
}

/**
 * Рядок середовища в налаштуваннях (рівень МАШИНИ: налаштування відкриваються на «Домі», де контролера задачі нема). ТА САМА картка, що в панелі (`runtimeRowHTML`: стани A1, вхід, «Скопіювати команду» і
 * «Перевірити знову» з `data-agm-act`), лише в оболонці `.set-rows` / `.set-row` решти розділів, тож тексти, дії й читання `auth.state: unknown` («не перевірено») збігаються з панеллю за побудовою. `snap` ще немає —
 * рядок «Перевіряю…» без кнопок; читання не вдалось (`failed`) — картка в стані «невідомо» з «Перевірити знову». Стан від сервера — дані: невідомий (і імена з прототипу) читається «невідомо» в `runtimeRowHTML`.
 */
export function settingsAgentHTML(snap, { failed = false } = {}) {
  const row = (state, inner) => `<div class="set-rows"><div class="set-row" data-state="${esc(state)}">${inner}${rtWarnHTML(snap, state)}</div></div>`;
  if (!snap || typeof snap !== "object") {
    return failed ? row("failed", runtimeRowHTML(null)) : row("loading", `<span class="agc-rt__state" role="status">${esc(tr("agmRtChecking"))}</span>`);
  }
  const state = typeof snap.state === "string" && Object.hasOwn(RUNTIME_KEYS, snap.state) ? snap.state : "unknown";
  return row(state, runtimeRowHTML(snap));
}

/**
 * Частини розділу «Режим агента» згори вниз; кожна — функція `(v) => HTML` над видом сторінки налаштувань. Перша — рядок середовища (воно одне на машину). Частини для простору
 * («Хуки», «Скіли», спека A3a) йдуть наступними елементами списку нижче: нова частина — новий елемент цього списку, рядок середовища не міняється.
 */
export const AGENT_SECTION_PARTS = [(v) => settingsAgentHTML(v.runtime, { failed: v.runtimeFailed === true }),
  (v) => hooksPartHTML(v.behaviour), (v) => skillsPartHTML(v.behaviour)];
export const agentSectionHTML = (v) => AGENT_SECTION_PARTS.map((part) => part(v || {})).join("");
