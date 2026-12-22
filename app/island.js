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
import { CMT_ENTRY, teamItem } from "./cmt-entry.js";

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
/** Назва режиму або заморозки без опису: у рядку словника «Назва — опис». Опис іде в `aria-description`, на екрані його нема. */
function splitDash(text) {
  const s = String(text ?? ""), i = s.indexOf(" — ");
  return i < 0 ? { name: s, help: "" } : { name: s.slice(0, i), help: s.slice(i + 3) };
}
/** Один пункт меню: назва на екрані, опис — лише для читача екрана (нового підпису нікому не показуємо). */
const menuRow = (type, key, extra) => {
  const { name, help } = splitDash(t(key));
  return { type, label: name, attrs: `${extra}${help ? ` aria-description="${esc(help)}"` : ""}` };
};

/** `id` постійного вузла меню «Коментарі» (`island-cmt-menu.js`): тригер у рядку інструментів переписується на кожну зміну, меню — ні. */
export const CMT_MENU_ID = "isl-cmt-menu";

/**
 * Меню групи «Коментарі» — чиста модель, з якої беруться і розмітка тригера (`islandToolsHTML`), і пункти постійного вузла меню.
 * Показується, поки коментарі відкриті АБО приціл ввімкнено (рішення C4), і лише коли в ньому є що вибрати: радіо режимів (їх > 1;
 * на «Огляді» режим один), заморозка сторінки (`canFreeze`). Крапка на тригері — коли сторінку НЕ заморожено (замороження — типове);
 * її текст іде в назву кнопки: колір не єдиний носій. Невідомі режими відкидаються (лише власні ключі `MODE_ICON`).
 */
export function islandMenuModel({ screen = "task", mode = "layout", aim = false, commentsOn = false, commentTool = null, team = false, teamCount = 0, entry = CMT_ENTRY } = {}) {
  const on = screen === "task" && (aim || commentsOn);
  const modes = on && mode !== "overview" && commentTool && Array.isArray(commentTool.modes)
    ? commentTool.modes.filter((m) => typeof m === "string" && Object.hasOwn(MODE_ICON, m)) : [];
  const items = [];
  if (modes.length > 1) for (const m of modes) items.push({ ...menuRow("radio", `islMode_${m}`, `data-cmt="mode" data-value="${m}"`), group: "mode", checked: commentTool.mode === m });
  if (on && mode !== "overview" && commentTool?.canFreeze) items.push({ ...menuRow("check", "islFreeze", 'data-cmt="freeze"'), checked: !!commentTool.freeze });
  /* Список команди (5a): окремий пункт під роздільником; без режимів (на «Огляді») лишається єдиним — інакше людині до списку не дістатись. */
  const ti = on ? teamItem({ variant: entry, team, count: teamCount, label: t("islMenuTeam") }) : null;
  if (ti) { if (items.length) items.push({ type: "sep" }); items.push(ti); }
  const icon = commentTool && Object.hasOwn(MODE_ICON, commentTool.mode) ? MODE_ICON[commentTool.mode] : "comment";
  const dot = on && commentTool?.canFreeze && !commentTool.freeze ? t("islNotFrozen") : "";
  return { show: on && items.length > 0, id: CMT_MENU_ID, label: t("islModes"), items, icon, dot };
}
const menuTriggerOf = (m) => (m.show ? islMenuTriggerHTML({ label: m.label, icon: m.icon, controls: m.id, dot: m.dot }) : "");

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

/**
 * Кнопка групи «Коментарі» в оболонці (B2b, Task 2): клік = клавіша C (приціл), тож вона НАТИСНУТА, поки приціл показано (`aimShown()`), а не поки відкрита панель.
 * Є на кожній задачі, також без командного каналу (там приціл — на агента). Число відкритих командних тут не стоїть — воно в меню (5a); лишається лише
 * бурштинове «нових від команди», бо його пропуск мовчки ховав би відповіді. Підказка — «Коментарі · C» (клавіша читається з `aria-keyshortcuts`).
 */
function aimBtn({ aim, commentsNew, team, commentsCount }) {
  const n = commentsNew > 0 ? `<span class="isl-count isl-count--new" aria-hidden="true">${commentsNew > 99 ? "99+" : commentsNew}</span>` : "";
  const label = !team ? t("cmtTitle") : commentsNew > 0 ? t("cmtIslandNew", commentsNew) : t("cmtIsland", commentsCount);
  return `<button class="isl-btn" data-act="cmtaim" aria-pressed="${!!aim}" aria-label="${esc(nameFor(true, label))}" ${tipFor(true, t("cmtKey"))}>${ico("comment")}${n}</button>`;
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
export function islandToolsHTML({ screen = "task", mode = "layout", inspectorOn = false, commentsOn = false, commentsCount = 0, commentsNew = 0, commentTool = null, team = true, aim = false, entry = CMT_ENTRY, tools = null, modTools = [], flow = false, flowEdit = null } = {}) {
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
    /* Група «Коментарі» + меню режимів — одна група без роздільника (рішення 07.12): кнопка (з командним каналом, DВ4; 0.42: лише панель) і тригер меню,
       який є лише поки коментарі відкриті або приціл ввімкнено (C4). Сам список лежить у постійному вузлі `island-cmt-menu.js`, а не в цьому рядку:
       рядок переписується на кожну зміну й знищив би відкрите меню. Число — відкриті командні (`teamOpenCount`); превʼю лишає `cmtKey` («Коментарі · C»). */
    const menu = islandMenuModel({ screen, mode, aim, commentsOn, commentTool, team: team !== false, teamCount: commentsCount, entry });
    const group = aimBtn({ aim, commentsNew: team !== false ? commentsNew : 0, team: team !== false, commentsCount }) + menuTriggerOf(menu);
    if (group) parts.push(islGroupHTML({ label: t("cmtTitle"), innerHTML: group }));
    if (group && mode === "layout") parts.push('<span class="isl-sep" aria-hidden="true"></span>');   // роздільник стоїть між групою й інспектором; без інспектора (на «Огляді») його дає той, що перед «Баг / ідея»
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
