/**
 * Інструменти острівця внизу робочої зони (0.25.0 / 0.26.0): коментарі (обидва види) | інспектор (лише «Макет» —
 * він працює по живому DOM, у «Огляді» кадри — знімки) | баг/ідея останнім. Капсула «Агент» і стан Claude живуть в `ds-island`
 * (`island-host.js`); тут — лише інструменти.
 * Дії — ті самі `BAR_ACTIONS` (`comments`, `inspector`, `feedback`): делегація з `#hud` в `app.js`.
 */
import { esc } from "./esc.js";
import { ICONS, ico } from "./icons.js";
import { t } from "./i18n.js";
import { ariaKeys } from "./key-hint.js";

/** Режим коментатора → іконка (форми ті самі, що в його власній смужці). Невідомий режим кнопки не отримує. */
const MODE_ICON = { element: "element", text: "text", multi: "layers", area: "area" };

/**
 * Підказка кнопки: у рядку словника «Назва · K» (або «Назва (K)») — назва й клавіша; третя частина («Інспектор · I · Alt — відстані …»)
 * — довідка. Підказка ДС показує назву з клавішею ДС (`data-tip` + `data-tip-kbd`), а довідка йде в `aria-description`: нічого не
 * губиться мовчки, лише довгий рядок більше не висить на наведенні. Клавіша — не більше трьох знаків (шість у дужках).
 */
export function splitTip(text) {
  const s = String(text ?? "");
  const m = /^(.+?) · (\S{1,3})(?: · (.+))?$/u.exec(s);
  if (m) return { name: m[1], kbd: m[2], help: m[3] ?? "" };
  const p = /^(.+?) \((\S{1,6})\)$/u.exec(s);
  if (p) return { name: p[1], kbd: p[2], help: "" };
  return { name: s, kbd: "", help: "" };
}
const tipAttrs = ({ name, kbd, help }) => `data-tip="${esc(name)}"${kbd ? ` data-tip-kbd="${esc(kbd)}"` : ""}${ariaKeys(kbd) ? ` aria-keyshortcuts="${ariaKeys(kbd)}"` : ""}`
  + `${help ? ` aria-description="${esc(help)}"` : ""}`;
/** Оболонка Deai (`ds`) — підказка ДС (`mountTooltips` на острівці); превʼю — рідний `title`: DS-підказок там нема. */
const tipFor = (ds, text) => (ds ? tipAttrs(splitTip(text)) : `title="${esc(text)}"`);

/**
 * Група «Коментарі» + меню режимів (рішення 07.12: одна група без роздільника; меню — одна кнопка-тригер замість чотирьох режимів і заморозки).
 * B1 дає лише розмітку й стилі (`ds.css`), у `islandToolsHTML` їх вмикає B2. Назва тригера несе точку «сторінку не заморожено» текстом (`dot`):
 * колір не єдиний носій (М11); підказка ДС — без неї. Сам список — `menuHTML` ДС (`radio` для режимів, `check` для заморозки), відкривається над острівцем.
 */
export function islGroupHTML({ label, innerHTML }) {
  return `<div class="isl-group" role="group" aria-label="${esc(label)}">${innerHTML}</div>`;
}
export function islMenuTriggerHTML({ label, icon, controls, expanded = false, dot = "" }) {
  return `<button class="isl-btn isl-menu" data-act="cmtmenu" aria-haspopup="menu" aria-expanded="${!!expanded}" aria-controls="${esc(controls)}"`
    + ` aria-label="${esc(dot ? `${label}, ${dot}` : label)}" data-tip="${esc(label)}">${ico(icon)}${ico("chevdown", 12)}`
    + `${dot ? '<span class="isl-menu__dot" aria-hidden="true"></span>' : ""}</button>`;
}
/** Назва кнопки (`aria-label`): оболонка з клавішею, яку читає `aria-keyshortcuts`, — назва без клавіші (інакше читач скаже її двічі); без `aria-keyshortcuts` (кирилиця, превʼю) — рядок як був. */
const nameFor = (ds, text) => { const p = splitTip(text); return ds && ariaKeys(p.kbd) ? p.name : String(text ?? ""); };

/** Кнопка «Коментарі»: нові від команди (амбер, `isl-count--new`) важливіші за «відкритих усього» — число одне, не два. */
function commentsBtn({ commentsOn, commentsCount, commentsNew }, tipKey = "cmtKey", ds = false) {
  const n = commentsNew > 0
    ? `<span class="isl-count isl-count--new" aria-hidden="true">${commentsNew > 99 ? "99+" : commentsNew}</span>`
    : commentsCount > 0
      ? `<span class="isl-count" aria-hidden="true">${commentsCount > 99 ? "99+" : commentsCount}</span>` : "";
  const label = commentsNew > 0 ? t("cmtIslandNew", commentsNew) : t("cmtIsland", commentsCount);
  return `<button class="isl-btn" data-act="comments" aria-pressed="${commentsOn}"`
    + ` aria-label="${esc(label)}" ${tipFor(ds, t(tipKey))}>${ico("comment")}${n}</button>`;
}

function inspectorBtn(inspectorOn, ds = false) {
  return `<button class="isl-btn" data-act="inspector" aria-pressed="${inspectorOn}"`
    + ` aria-label="${esc(t("inspector"))}" ${tipFor(ds, t("inspectorKey"))}>${ico("inspect")}</button>`;
}

/** Кнопка інструмента модуля (api 2): назва й іконка — з маніфесту (екрануються); невідома іконка → `puzzle`, ніколи не кидає. */
function modToolBtn(x, on) {
  const label = String(x?.label ?? "");
  const tip = tipAttrs({ name: label, kbd: x?.letter ? String(x.letter) : "", help: "" });
  const icon = typeof x?.icon === "string" && Object.hasOwn(ICONS, x.icon) ? x.icon : "puzzle";
  return `<button class="isl-btn" data-act="modtool" data-val="${esc(x?.key)}" aria-pressed="${on}"`
    + ` aria-label="${esc(label)}" ${tip}>${ico(icon)}</button>`;
}

/** Інструменти полотна «Флоу» (Т-Б21e, D8; Г3, DГ6): «Вказівник» V · «Рука» H | «Екран» S · «Рішення» D · «Перехід» A. `null` — роздільник між навігацією
 *  й створенням (прототип v8 P15). Іконка в кнопці; назва з клавішею — `title`/`aria-label`. */
const FLOW_TOOLS = [["select", "fxToolSelect", ico("fxselect")], ["hand", "fgToolHand", ico("hand")], null,
  ["screen", "fxToolScreen", ico("fxscreen")], ["decision", "fxToolDecision", ico("fxdecision")], ["transition", "fxToolTransition", ico("fxtransition")]];
function flowToolBtns(tool, locked = false) {
  return FLOW_TOOLS.map((x) => {
    if (x === null) return '<span class="isl-sep" aria-hidden="true"></span>';
    const [id, key, icon] = x, on = tool === id, tip = esc(nameFor(true, t(key)));
    return `<button class="isl-btn" data-act="fxtool" data-val="${id}" aria-pressed="${on}"${locked ? ' aria-disabled="true"' : ""} aria-label="${tip}" ${tipFor(true, t(key))}>`
      + `${icon}</button>`;
  }).join("");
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
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, aim = false, tools = null, modTools = [], flow = false, flowEdit = null } = {}) {
  if (Array.isArray(tools)) {
    const want = PREVIEW_TOOLS.filter((k) => tools.includes(k));
    const head = want.filter((k) => k !== "clean").map((k) => (k === "cmt"
      ? commentsBtn({ commentsOn, commentsCount, commentsNew }) : inspectorBtn(inspectorOn)));
    const tail = want.includes("clean") ? [cleanBtn()] : [];
    return head.join("") + (head.length && tail.length ? '<span class="isl-sep" aria-hidden="true"></span>' : "") + tail.join("");
  }
  const parts = [];
  if (screen === "task") {
    /* «Флоу» з редагуванням (Т-Б17a): інструменти V H | S D A — першими (капсулу «Агент» і роздільник після неї дає ds-island); `flowEdit` дає лише полотно, де правка дозволена. */
    const fe = flow === true && flowEdit && typeof flowEdit === "object" ? flowEdit : null;
    if (fe) parts.push(flowToolBtns(fe.tool, !!fe.locked), '<span class="isl-sep" aria-hidden="true"></span>');
    /* «Коментарі» — лише з командним каналом (DВ4) і лише панель (0.42): приціл дають C, G і пігулка «Агент». Число — відкриті командні (`teamOpenCount`). */
    if (team !== false) parts.push(commentsBtn({ commentsOn, commentsCount, commentsNew }, "cmtTitle", true));   // превʼю лишає `cmtKey` («Коментарі · C»): там C — та сама панель
    /* Фільтр ПЕРШИМ (лише власні ключі MODE_ICON — не `constructor`/`__proto__`), потім потрібно > 1 відомого режиму.
       На «Огляді» режим один — кнопок режимів нема за будь-яких даних інструмента. */
    const known = aim && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
      ? commentTool.modes.filter((m) => typeof m === "string" && Object.hasOwn(MODE_ICON, m)) : [];
    if (known.length > 1) {
      const modes = known;
      parts.push('<span class="isl-sep" aria-hidden="true"></span>');
      parts.push(`<div class="isl-modes" role="group" aria-label="${esc(t("islModes"))}">`
        + modes.map((m) => {
          const on = commentTool.mode === m;
          const tip = esc(nameFor(true, t(`islMode_${m}`)));
          return `<button class="isl-btn" data-act="cmtmode" data-val="${esc(m)}" aria-pressed="${on}"`
            + ` aria-label="${tip}" ${tipFor(true, t(`islMode_${m}`))}>${ico(MODE_ICON[m])}</button>`;
        }).join("") + "</div>");
      if (commentTool.canFreeze) {
        const tip = esc(nameFor(true, t("islFreeze")));
        parts.push(`<button class="isl-btn isl-freeze${commentTool.freeze ? " isl-freeze--on" : ""}" data-act="cmtfreeze"`
          + ` aria-pressed="${!!commentTool.freeze}" aria-label="${tip}" ${tipFor(true, t("islFreeze"))}>${ico("freeze")}</button>`);
      }
      parts.push('<span class="isl-sep" aria-hidden="true"></span>');
    }
    if (mode === "layout") {
      parts.push(inspectorBtn(inspectorOn, true));
      if (Array.isArray(modTools)) for (const x of modTools) parts.push(modToolBtn(x, !!x?.on));
    }
    parts.push('<span class="isl-sep" aria-hidden="true"></span>');
  }
  const fb = esc(nameFor(true, t("fbIsland")));
  parts.push(`<button class="isl-btn" data-act="feedback" aria-label="${fb}" ${tipFor(true, t("fbIsland"))}>${ico("bug")}</button>`);
  return parts.join("");
}
