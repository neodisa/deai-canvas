/**
 * Інструменти острівця внизу робочої зони (0.25.0 / 0.26.0): коментарі (обидва види) | інспектор (лише «Макет» —
 * він працює по живому DOM, у «Огляді» кадри — знімки) | баг/ідея останнім. Сегмент стану Claude — окремий вузол `#claude-hud` (`role="status"`,
 * його веде `paintClaude` в `app.js`), бо жива область не сміє містити кнопок.
 * Дії — ті самі `BAR_ACTIONS` (`comments`, `inspector`, `feedback`): делегація з `#hud` в `app.js`.
 */
import { esc } from "./esc.js";
import { ICONS, ico } from "./icons.js";
import { t } from "./i18n.js";
import { agentMarkSlot } from "./agent-mark.js";
import { keyHint } from "./key-hint.js";

/** Режим коментатора → іконка (форми ті самі, що в його власній смужці). Невідомий режим кнопки не отримує. */
const MODE_ICON = { element: "element", text: "text", multi: "layers", area: "area" };

/** Кнопка «Коментарі»: нові від команди (амбер, `isl-count--new`) важливіші за «відкритих усього» — число одне, не два. */
function commentsBtn({ commentsOn, commentsCount, commentsNew }, tipKey = "cmtKey") {
  const n = commentsNew > 0
    ? `<span class="isl-count isl-count--new" aria-hidden="true">${commentsNew > 99 ? "99+" : commentsNew}</span>`
    : commentsCount > 0
      ? `<span class="isl-count" aria-hidden="true">${commentsCount > 99 ? "99+" : commentsCount}</span>` : "";
  const label = commentsNew > 0 ? t("cmtIslandNew", commentsNew) : t("cmtIsland", commentsCount);
  return `<button class="isl-btn${commentsOn ? " isl-btn--on" : ""}" data-act="comments" aria-pressed="${commentsOn}"`
    + ` aria-label="${esc(label)}" title="${esc(t(tipKey))}">${ico("comment")}${n}</button>`;
}

/** Кнопка «Запитати агента · G» (flow-2c: П Т-В21): інструмент піна агента. `.isl-btn--on` + `aria-pressed`, поки G озброєно. */
function askBtn(gArmed) {
  const tip = esc(t("ptAskTip"));
  return `<button class="isl-btn${gArmed ? " isl-btn--on" : ""}" data-act="askagent" aria-pressed="${!!gArmed}"`
    + ` aria-label="${tip}" title="${tip}">${ico("ask")}</button>`;
}

function inspectorBtn(inspectorOn) {
  return `<button class="isl-btn${inspectorOn ? " isl-btn--on" : ""}" data-act="inspector" aria-pressed="${inspectorOn}"`
    + ` aria-label="${esc(t("inspector"))}" title="${esc(t("inspectorKey"))}">${ico("inspect")}</button>`;
}

/** Кнопка інструмента модуля (api 2): назва й іконка — з маніфесту (екрануються); невідома іконка → `puzzle`, ніколи не кидає. */
function modToolBtn(x, on) {
  const label = String(x?.label ?? "");
  const tip = esc(x?.letter ? `${label} (${x.letter})` : label);
  const icon = typeof x?.icon === "string" && Object.hasOwn(ICONS, x.icon) ? x.icon : "puzzle";
  return `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="modtool" data-val="${esc(x?.key)}" aria-pressed="${on}"`
    + ` aria-label="${esc(label)}" title="${tip}">${ico(icon)}</button>`;
}

/**
 * Пігулка «Агент» (flow-2b: Т-Б16): марка 22 (слот із ключем `island` — годинник анімації переживає перемальовку рядка), назва панелі й один бейдж:
 * бурштиновий `.ap-q` = очікують відповіді; немає таких — нейтральний `.ap-n` = відкриті (нові + в роботі + очікують); 0 — бейджа нема. Червона крапка
 * `.ap-w` — у поточному флоу є недоручені перевірки полотна. Числа — з `summaryOf` (`flow-edits-view.js`), сюди приходять готовими.
 */
function agentBtn({ on = false, open = 0, awaiting = 0, markState = "idle", red = false } = {}) {
  const tip = esc(t("agTitle"));
  const badge = awaiting > 0 ? `<span class="ap-q">${awaiting}</span>` : open > 0 ? `<span class="ap-n">${open}</span>` : "";
  return `<button class="isl-btn isl-agent${on ? " on isl-btn--on" : ""}" data-act="agent" aria-pressed="${!!on}" aria-label="${tip}" data-tip="${tip}">`
    + `${agentMarkSlot(markState, 22, "island")}<span class="ap-t">${tip}</span>${badge}${red ? '<span class="ap-w"></span>' : ""}</button>`;
}

/** Інструменти створення на полотні «Флоу» (Т-Б21e, D8): V «Вибір» · S «Екран» · D «Рішення» · A «Перехід». Іконка в кнопці; назва з клавішею — `title`/`aria-label`. */
const FLOW_TOOLS = [["select", "fxToolSelect", ico("fxselect")], ["screen", "fxToolScreen", ico("fxscreen")], ["decision", "fxToolDecision", ico("fxdecision")], ["transition", "fxToolTransition", ico("fxtransition")]];
function flowToolBtns(tool, locked = false) {
  return FLOW_TOOLS.map(([id, key, icon]) => {
    const on = tool === id, tip = esc(t(key));
    return `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="fxtool" data-val="${id}" aria-pressed="${on}"${locked ? " disabled" : ""} aria-label="${tip}" title="${tip}">`
      + `${icon}</button>`;
  }).join("");
}
/** ↶ / ↷ (Т-Б17a): дії, не перемикачі; `disabled`, коли стек порожній. Те саме, що ⌘Z / ⇧⌘Z. */
function flowUndoBtns({ canUndo = false, canRedo = false, locked = false } = {}, mac) {
  const u = esc(keyHint(t("agUndo"), mac)), r = esc(keyHint(t("agRedo"), mac));
  return `<button class="isl-btn" data-act="undo"${canUndo && !locked ? "" : " disabled"} aria-label="${u}" title="${u}">${ico("undo")}</button>`
    + `<button class="isl-btn" data-act="redo"${canRedo && !locked ? "" : " disabled"} aria-label="${r}" title="${r}">${ico("redo")}</button>`;
}

/** «Сховати інтерфейс» — лише в превʼю (0.32.0): чистий перегляд макета, підказка з акордом. */
function cleanBtn() {
  const tip = esc(t("islandCleanKey"));
  return `<button class="isl-btn" data-act="clean" aria-label="${esc(t("islandClean"))}" title="${tip}">${ico("clean")}</button>`;
}

/** Набори кнопок превʼю — у порядку й під ключами, відомими лише сюди (`bug`/AI у превʼю нема за визначенням). */
export const PREVIEW_TOOLS = ["cmt", "insp", "clean"];

/**
 * `tools` (0.32.0): явний набір для ЗОВНІШНЬОГО превʼю — `['cmt', 'insp', 'clean']` (невідоме ігнорується). Без нього — набір
 * Deai, як і було (коментарі | інспектор | баг), байт у байт. Роздільник — лише між «коментарі+інспектор» і «сховати».
 */
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, gArmed = false, tools = null, modTools = [], flow = false, flowEdit = null, agent = {}, mac } = {}) {
  if (Array.isArray(tools)) {
    const want = PREVIEW_TOOLS.filter((k) => tools.includes(k));
    const head = want.filter((k) => k !== "clean").map((k) => (k === "cmt"
      ? commentsBtn({ commentsOn, commentsCount, commentsNew }) : inspectorBtn(inspectorOn)));
    const tail = want.includes("clean") ? [cleanBtn()] : [];
    return head.join("") + (head.length && tail.length ? '<span class="isl-sep" aria-hidden="true"></span>' : "") + tail.join("");
  }
  const parts = [];
  if (screen === "task") {
    parts.push(agentBtn(agent), '<span class="isl-sep" aria-hidden="true"></span>');   // пігулка агента — першою, у всіх видах (Т-Б16)
    /* «Флоу» з редагуванням (Т-Б17a): інструменти V S D A одразу після пігулки; `flowEdit` дає лише полотно, де правка дозволена. */
    const fe = flow === true && flowEdit && typeof flowEdit === "object" ? flowEdit : null;
    if (fe) parts.push(flowToolBtns(fe.tool, !!fe.locked), '<span class="isl-sep" aria-hidden="true"></span>');
    /* C — лише з командним каналом (DВ4); G — завжди. Порядок DВ11: інструменти створення | C G | ↶ ↷ (число на C — відкриті командні, їх рахує `teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "ptCommentTip"));   // превʼю лишає `cmtKey` («Коментарі · C»): його кнопка — панель, не інструмент
    parts.push(askBtn(gArmed));
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
       На «Огляді» режим один — кнопок режимів нема за будь-яких даних інструмента. */
    const known = (commentsOn || gArmed) && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
      ? commentTool.modes.filter((m) => typeof m === "string" && Object.hasOwn(MODE_ICON, m)) : [];
    if (known.length > 1) {
      const modes = known;
      parts.push('<span class="isl-sep" aria-hidden="true"></span>');
      parts.push(`<div class="isl-modes" role="group" aria-label="${esc(t("islModes"))}">`
        + modes.map((m) => {
          const on = commentTool.mode === m;
          const tip = esc(t(`islMode_${m}`));
          return `<button class="isl-btn${on ? " isl-btn--on" : ""}" data-act="cmtmode" data-val="${esc(m)}" aria-pressed="${on}"`
            + ` aria-label="${tip}" title="${tip}">${ico(MODE_ICON[m])}</button>`;
        }).join("") + "</div>");
      if (commentTool.canFreeze) {
        const tip = esc(t("islFreeze"));
        parts.push(`<button class="isl-btn isl-freeze${commentTool.freeze ? " isl-freeze--on" : ""}" data-act="cmtfreeze"`
          + ` aria-pressed="${!!commentTool.freeze}" aria-label="${tip}" title="${tip}">${ico("freeze")}</button>`);
      }
      parts.push('<span class="isl-sep" aria-hidden="true"></span>');
    }
    if (mode === "layout") {
      parts.push(inspectorBtn(inspectorOn));
      if (Array.isArray(modTools)) for (const x of modTools) parts.push(modToolBtn(x, !!x?.on));
    }
    if (fe) parts.push('<span class="isl-sep" aria-hidden="true"></span>', flowUndoBtns(fe, mac));   // ⌘Z ⇧⌘Z — останніми перед багом
    parts.push('<span class="isl-sep" aria-hidden="true"></span>');
  }
  const fb = esc(t("fbIsland"));
  parts.push(`<button class="isl-btn" data-act="feedback" aria-label="${fb}" title="${fb}">${ico("bug")}</button>`);
  return parts.join("");
}
