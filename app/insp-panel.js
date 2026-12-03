/**
 * Панель властивостей інспектора (етап Г, 0.29.0): модель на вході, рядок HTML на виході. ЧИСТИЙ модуль — ні DOM,
 * ні слухачів, ні звернення до макета (охоронець `tests/shell-inspect.test.mjs`, `PANEL_SOURCES`). Модель збирає
 * `app/insp-model.js`; проводку (`data-act` → дія) робить `app.js` тією ж делегацією на `#insp-panel`, що й раніше.
 *
 * ⛔ Жодних підписів-пояснень (правило власника, спека Р3): ні рядка клавіш, ні підказок під полями, ні речень про
 * вирок. Походження значення — у `title` ПОЛЯ (один титул на поле, не на внутрішній `input`: титул на вкладеному
 * контролі накрив би титул поля рівно там, де водять мишею).
 *
 * ⚠️ Класи — ПОВНІ літерали в кожній гілці, стан — `data-*`: охоронець css-guards читає атрибут class регекспом по сирцю.
 *
 * ⚠️ `readonly` (0.32.0, превʼю): другий аргумент `panelHTML(m, { readonly: true })` — та сама розмітка, але значення текстом
 * (`.insp-ro`), чип токена лишається, а редагування немає ні в якому вигляді: ні полів вводу/списків (`input`/`select`),
 * ні `data-act` на значеннях, скрабу (`data-scrub`), «до токена», «+» заливки/обведення й перемикача сторін; вирівнювання
 * й напрям — вимкнені кнопки без `data-act`. Без опції вихід — байт у байт той, що був (`tests/insp-panel-default.test.mjs`).
 *
 * Адреса поля для всіх, хто дивиться ззовні: `data-prop` (ПЕРША властивість) і `data-props` (усі, через пробіл) —
 * і на обгортці `.insp-f`, і на `input`. Ключ відновлення фокуса в `paintInsp` — пара `data-act` + `data-prop`.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { t } from "./i18n.js";

const HEX6 = /^#[0-9a-fA-F]{6}$/;
/* Підписи полів-іконки — набір ядра (`icons.js`, ICONS.md), 13 px. */
const GLYPH = {
  padX: ico("padx", 13), padY: ico("pady", 13), marX: ico("marx", 13), marY: ico("mary", 13), radius: ico("radius", 13),
  strokeW: ico("strokew", 13), lh: ico("lineh", 13), ls: ico("letters", 13), sides: ico("sides", 13),
};
const ARROW = { row: ico("ango", 13), column: ico("down", 13) };

/** Підпис поля: іконка або літера. Тягнеться вліво-вправо («скраб») — `data-scrub` = властивості. */
function labelHTML(f, ro) {
  const inner = f.lab && f.lab.i && GLYPH[f.lab.i] ? GLYPH[f.lab.i] : esc((f.lab && f.lab.t) || "");
  if (ro) return `<span class="insp-fl" title="${esc(f.name)}">${inner}</span>`;
  return `<span class="insp-fl" data-scrub="${esc(f.props.join(" "))}" title="${esc(f.name)}">${inner}</span>`;
}

/** Імʼя токена без `--` (чип і кнопка читаються коротко; повне — в `data-token`/`title`). */
const short = (name) => String(name || "").replace(/^--/, "");

/** Хвіст поля: чип токена (за вироком) і кнопка «до ДС». Таблиця — у спеці, розділ «Поле». */
function tailHTML(f, ro) {
  let chip = "";
  if (f.token && (f.verdict === "off-ds" || f.verdict === "overridden")) {
    chip = `<span class="insp-tok" data-off title="${esc(f.token)}">${esc(f.token)}</span>`;
  } else if (f.token && f.verdict === "token") {
    chip = `<span class="insp-tok" title="${esc(f.token)}">${esc(f.token)}</span>`;
  }
  const snap = !ro && f.snap && f.snap.token && f.snap.value != null
    ? `<button type="button" class="insp-snap" data-act="inspsnap" data-prop="${esc(f.props[0])}"`
      + ` data-props="${esc(f.props.join(" "))}" data-token="${esc(f.snap.token)}" data-val="${esc(f.snap.value)}"`
      + ` title="${esc(t("inspSnapTo", f.snap.token))}" aria-label="${esc(t("inspSnapTo", f.snap.token))}"`
      + `>${esc(short(f.snap.token))}</button>`
    : "";
  return chip + snap;
}

/** Поле в режимі «лише перегляд»: підпис без скрабу, значення текстом, чип токена. Список (`weight`) — підпис вибраного пункту. */
function readonlyFieldHTML(f, wrap, title) {
  let text = f.value;
  if (f.kind === "weight") {
    const o = (f.options || []).find((x) => String(x.value) === String(f.value));
    text = o ? o.label : f.value;
  } else if (f.mixed && !String(f.value || "")) {
    text = t("inspMixed");
  }
  const head = f.kind === "color"
    ? `<span class="insp-sw"${HEX6.test(f.swatch || "") ? ` style="background:${f.swatch}"` : ""}></span>`
    : (f.kind === "ro" || f.kind === "weight" ? "" : labelHTML(f, true));
  return `<div class="insp-f" ${wrap} data-ro${title}>${head}<span class="insp-ro">${esc(text)}</span>${tailHTML(f, true)}</div>`;
}

/** Одне поле. Стан — атрибутами обгортки (`data-off`, `data-tuned`, `data-miss`, `data-mixed`, `data-verdict`). */
function fieldHTML(f, ro = false) {
  if (!f) return "";
  const first = esc(f.props[0]);
  const all = esc(f.props.join(" "));
  let wrap = `data-prop="${first}" data-props="${all}" data-verdict="${esc(f.verdict)}"`;
  if (f.off) wrap += " data-off";
  if (f.changed) wrap += " data-tuned";
  if (f.miss) wrap += " data-miss";
  if (f.mixed) wrap += " data-mixed";
  const title = f.title ? ` title="${esc(f.title)}"` : "";
  if (ro) return readonlyFieldHTML(f, wrap, title);
  if (f.kind === "ro") {
    return `<div class="insp-f" ${wrap} data-ro${title}><span class="insp-ro">${esc(f.value)}</span></div>`;
  }
  if (f.kind === "weight") {
    const opts = (f.options || []).map((o) => `<option value="${esc(o.value)}"`
      + `${String(o.value) === String(f.value) ? " selected" : ""}>${esc(o.label)}</option>`).join("");
    return `<div class="insp-f" ${wrap}${title}><select class="insp-fi" data-act="insptune" data-prop="${first}"`
      + ` data-props="${all}" data-unit="" aria-label="${esc(f.name)}">${opts}</select>${tailHTML(f)}</div>`;
  }
  if (f.kind === "color") {
    const sw = HEX6.test(f.swatch || "") ? ` style="background:${f.swatch}"` : "";
    return `<div class="insp-f" ${wrap}${title}><span class="insp-sw"${sw}></span>`
      + `<input class="insp-fi" data-act="insptunecolor" data-prop="${first}" data-props="${all}"`
      + ` value="${esc(f.value)}" aria-label="${esc(f.name)}" autocomplete="off" spellcheck="false">${tailHTML(f)}</div>`;
  }
  const min = f.min == null ? "" : ` data-min="${esc(f.min)}"`;
  const base = f.base == null ? "" : ` data-base="${esc(f.base)}"`;
  const delta = f.delta ? ` data-delta="${esc(f.delta)}"` : "";
  const ph = f.mixed ? ` placeholder="${esc(t("inspMixed"))}"` : "";
  return `<div class="insp-f" ${wrap}${title}>${labelHTML(f)}`
    + `<input class="insp-fi" data-act="insptune" data-prop="${first}" data-props="${all}"`
    + ` data-step="${esc(Number(f.step) || 1)}" data-unit="${esc(f.unit || "")}"${min}${base}${delta}`
    + ` value="${esc(f.value)}"${ph} aria-label="${esc(f.name)}" inputmode="decimal" autocomplete="off" spellcheck="false">`
    + `${tailHTML(f)}</div>`;
}

const row = (ro, ...fields) => `<div class="insp-row">${fields.map((f) => fieldHTML(f, ro)).join("")}</div>`;
const row1 = (ro, field) => `<div class="insp-row insp-row--1">${fieldHTML(field, ro)}</div>`;

/** Розділ. `extra` — кнопка в шапці (`+`, перемикач сторін). Порожнє тіло — розділ лише з шапкою (заливка без поля). */
function sec(key, head, body, extra = "") {
  return `<section class="insp-sec" data-sec="${key}"><div class="insp-sh">${esc(head)}${extra}</div>${body}</section>`;
}

function pathHTML(m) {
  const items = (m.path && m.path.items) || [];
  const more = m.path && m.path.more ? `<span class="insp-ps">…</span>` : "";
  const btns = items.map((p) => `<button type="button" class="insp-pb" data-act="inspcrumb" data-val="${esc(p.idx)}">`
    + `${esc(p.name)}</button><span class="insp-ps">›</span>`).join("");
  return `<div class="insp-path">${more}${btns}</div>`;
}

function elHTML(m) {
  const off = m.offDs > 0
    ? `<button type="button" class="insp-off" data-act="inspnextoff">${esc(t("inspOffCount", m.offDs))}</button>` : "";
  return `<div class="insp-el"><span class="insp-name" title="${esc(m.name)}">${esc(m.name)}</span>${off}</div>`;
}

function edgesSec(m) {
  const e = m.edges;
  if (!e) return "";
  return sec("edges", t("inspPEdges"), `<div class="insp-edges"><span class="insp-e-t">${esc(e.top)}</span>`
    + `<span class="insp-e-l">${esc(e.left)}</span><span class="insp-e-box">${esc(e.parent)}</span>`
    + `<span class="insp-e-r">${esc(e.right)}</span><span class="insp-e-b">${esc(e.bottom)}</span></div>`);
}

function layoutSec(m, ro) {
  const l = m.layout;
  if (!l) return "";
  if (l.kind === "grid") return sec("layout", t("inspPAuto"), row1(ro, l.gap));
  const names = [[t("inspAlLeft"), t("inspAlCenter"), t("inspAlRight")], [t("inspAlTop"), t("inspAlMiddle"), t("inspAlBottom")]];
  let cells = "";
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      cells += `<button type="button" class="insp-cell"${ro ? " disabled" : ` data-act="inspalign" data-val="${c},${r}"`}`
        + ` data-dir="${esc(l.dir)}" aria-pressed="${c === l.ax && r === l.ay}"`
        + ` aria-label="${esc(t("inspAlignCell", names[0][c], names[1][r]))}"></button>`;
    }
  }
  const dir = (id, label) => `<button type="button" class="insp-dir"${ro ? " disabled" : ` data-act="inspdir" data-val="${id}"`}`
    + ` aria-pressed="${l.dir === id}" aria-label="${esc(label)}">${ARROW[id]}</button>`;
  return sec("layout", t("inspPAuto"), `<div class="insp-al"><div class="insp-align">${cells}</div>`
    + `<div class="insp-al-side"><div class="insp-dirs">${dir("row", t("inspDirRow"))}${dir("column", t("inspDirCol"))}</div>`
    + `${fieldHTML(l.gap, ro)}</div></div>`);
}

function spacingSec(m, ro) {
  const s = m.spacing;
  const toggle = ro ? "" : `<button type="button" class="insp-ib" data-act="inspsides" aria-pressed="${!!s.sides}"`
    + `${s.forced ? " disabled" : ""} aria-label="${esc(t("inspSides"))}" title="${esc(t("inspSides"))}">${GLYPH.sides}</button>`;
  const body = s.sides && s.pad && s.mar
    ? row(ro, s.pad.top, s.pad.right) + row(ro, s.pad.bottom, s.pad.left) + row(ro, s.mar.top, s.mar.right) + row(ro, s.mar.bottom, s.mar.left)
    : row(ro, s.padX, s.padY) + row(ro, s.marX, s.marY);
  return sec("spacing", t("inspPSpacing"), body, toggle);
}

const addBtn = (kind, add, label) => `<button type="button" class="insp-ib" data-act="inspadd" data-val="${kind}"`
  + ` data-color="${esc(add.value)}" data-token="${esc(add.token)}" aria-label="${esc(label)}" title="${esc(label)}">`
  + `${ico("plus", 14)}</button>`;

function fillSec(m, ro) {
  return m.fill
    ? sec("fill", t("inspPFill"), row1(ro, m.fill))
    : sec("fill", t("inspPFill"), "", ro ? "" : addBtn("fill", m.fillAdd, t("inspAddFill")));
}

function strokeSec(m, ro) {
  const add = m.stroke || ro ? "" : addBtn("stroke", m.strokeAdd, t("inspAddStroke"));
  const body = (m.stroke ? row1(ro, m.stroke.color) : "")
    + row(ro, ...(m.stroke ? [m.stroke.width] : []), m.radius);
  return sec("stroke", t("inspPStroke"), body, add);
}

function textSec(m, ro) {
  const x = m.text;
  if (!x) return "";
  const family = `<div class="insp-row insp-row--1"><div class="insp-f" data-prop="font-family" data-props="font-family"`
    + ` data-ro title="${esc(x.family)}"><span class="insp-ro">${esc(x.family)}</span></div></div>`;
  return sec("text", t("inspPText"), family + row(ro, x.weight, x.size) + row(ro, x.lh, x.ls) + (x.color ? row1(ro, x.color) : ""));
}

/** Модель → HTML тіла панелі (шлях, елемент, розділи). Немає моделі — `''`: шапку й підвал додає `inspectHTML`. */
export function panelHTML(m, { readonly = false } = {}) {
  if (!m) return "";
  const ro = !!readonly;
  return pathHTML(m) + elHTML(m)
    + sec("size", t("inspPSize"), row(ro, m.size.w, m.size.h))
    + edgesSec(m) + layoutSec(m, ro) + spacingSec(m, ro) + fillSec(m, ro) + strokeSec(m, ro) + textSec(m, ro);
}
