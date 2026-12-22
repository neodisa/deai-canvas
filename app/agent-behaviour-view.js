// «Хуки» і «Скіли» у розділі «Режим агента» налаштувань (A5, спека A3a): терміни Claude Code, без власних понять. Чиста розмітка: лише рядки HTML зі збірників
// дизайн-системи (`ds-segment`, `ds-field`, `ds-tag`) і `t()`; ні DOM, ні мережі. Усе, що прийшло з машини дизайнера (команди хуків, імена й описи скілів), —
// дані: екранується. Дії — `data-agb-*`; клік, пошук і сегмент прив'язує `app.js`. Класи — `agb-*`.
import { t as tr } from "./i18n.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { segmentHTML } from "./ds-segment.js";
import { badgeHTML } from "./ds-tag.js";
import { fieldHTML } from "./ds-field.js";
import { buttonHTML } from "./ds-button.js";

const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (typeof x === "string" ? x : "");

/** Фаза частин: `ready` (є відповідь сервера), `failed` (перше читання не вдалось), інакше `loading`. `b` — `{data, failed, q}` із `app.js`. */
export const phase = (b) => (b && b.data && typeof b.data === "object" ? "ready" : b && b.failed ? "failed" : "loading");

/** Рядок налаштувань у розмітці `.set-row` решти розділів. */
const row = (title, lead, ctl, attrs = "") => `<div class="set-row"${attrs}><div class="set-row-l"><span class="set-row-t">${title}</span>`
  + `${lead ? `<span class="set-row-s">${lead}</span>` : ""}</div>${ctl}</div>`;

/** Рядок стану, коли відповіді ще нема чи вона не прийшла: ніколи не порожньо; після збою — «Повторити». Не `.set-row`: рядок середовища (A4) шукають за `.set-row[data-state]`. */
function stateRowHTML(b) {
  const failed = phase(b) === "failed";
  const text = esc(tr(failed ? "agbFailed" : "agbLoading"));
  const btn = failed ? buttonHTML({ label: tr("agmRetry"), kind: "line", size: "sm", attrs: 'data-th="agb" data-v="retry"' }) : "";
  return `<div class="set-rows"><div class="agb-state" data-agb-state="${failed ? "failed" : "loading"}"><span class="agb-state-t" role="status">${text}</span>${btn}</div></div>`;
}

/** Порожній список: один приглушений рядок словами канваса («Нічого не знайдено»), а не тиша, що схожа на збій. Не оголошується сам: `role`, що приходить разом із розміткою, мовчить; пошук оголошує стала область `#agb-live`. */
const emptyRowHTML = () => `<div class="set-rows"><div class="agb-state" data-agb-state="empty"><span class="agb-state-t">${esc(tr("filterNone"))}</span></div></div>`;

const SRC_KEYS = Object.freeze({ user: "agbSrcUser", project: "agbSrcSpace", local: "agbSrcSpace" });

/** Рядки «Усі»: хуки, що знайдено (подія, за потреби «Канвас», команда, звідки), потім плагіни з хуками (події, id). Лише читання: кнопок нема. */
export function hookRowsHTML(found) {
  const f = found && typeof found === "object" ? found : {};
  const hooks = arr(f.hooks).filter((h) => h && typeof h === "object").map((h) => {
    const canvas = h.canvas === true
      ? `<span data-tip="${esc(tr("agbCanvasTip"))}" tabindex="0" role="note" aria-label="${esc(`${tr("agbCanvas")}. ${tr("agbCanvasTip")}`)}">${badgeHTML({ text: tr("agbCanvas"), tone: "accent", size: "sm" })}</span>` : "";
    const src = Object.hasOwn(SRC_KEYS, h.source) ? SRC_KEYS[h.source] : "agbSrcSpace";
    return row(`<span class="agb-ev">${badgeHTML({ text: str(h.event), size: "sm" })}${canvas}</span>`, `<span class="agb-mono">${esc(str(h.command))}</span>`,
      `<span class="set-row-v">${esc(tr(src))}</span>`);
  });
  const plugins = arr(f.plugins).filter((p) => p && typeof p === "object").map((p) => row(
    `<span class="agb-ev">${arr(p.events).map((e) => badgeHTML({ text: str(e), size: "sm" })).join("")}</span>`, `<span class="agb-mono">${esc(str(p.id))}</span>`,
    `<span class="set-row-v">${esc(tr("agbSrcPlugin"))}</span>`));
  return hooks.concat(plugins).join("");
}

/** Частина «Хуки»: заголовок із сегментом «Вимкнені | Усі» в голові; в «Усі» — те, що запуститься. Поки відповіді нема — заголовок і рядок стану. */
export function hooksPartHTML(b) {
  const ph = phase(b);
  const head = (right) => `<div class="th-head agb-head"><h2 class="sub">${esc(tr("agbHooks"))}</h2>${right}</div>`;
  if (ph !== "ready") return `<section class="agb-part" data-agb="hooks">${head("")}${stateRowHTML(b)}</section>`;
  const on = b.data.hooks === "all" ? "all" : "off";
  const seg = segmentHTML({ label: tr("agbHooks"), value: on, attrs: 'data-agb-seg="hooks"',
    items: [{ value: "off", label: tr("agbHooksOff") }, { value: "all", label: tr("agbHooksAll") }] });
  const rows = on === "all" ? hookRowsHTML(b.data.found) : null;                       // `null`: «Вимкнені», рядка нема; `""`: «Усі», а показати нічого
  const list = rows === null ? "" : rows ? `<div class="set-rows">${rows}</div>` : emptyRowHTML();
  return `<section class="agb-part" data-agb="hooks">${head(seg)}${list}</section>`;
}

/** Скіли для списку: фільтр за назвою й описом (без регістру), увімкнені — нагорі, далі ваші перед плагінами, далі за назвою. Вхід не змінюється (`filter` дає копію). */
export function orderedSkills(found, on, q = "") {
  const have = new Set(arr(on));
  const needle = str(q).trim().toLowerCase();
  const list = arr(found).filter((s) => s && typeof s === "object" && str(s.name)
    && (!needle || s.name.toLowerCase().includes(needle) || str(s.desc).toLowerCase().includes(needle)));
  const user = (s) => (s.source === "user" ? 0 : 1);
  return list.sort((a, b) => (have.has(b.name) - have.has(a.name)) || (user(a) - user(b)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** Нове значення списку після кліку по скілу: є — прибрати, нема — дописати. */
export const toggleSkill = (on, name) => (arr(on).includes(name) ? arr(on).filter((n) => n !== name) : [...arr(on), name]);

/** Підпис джерела скіла: «Ваш» чи «Плагін …». */
const skillSrc = (src) => (str(src).startsWith("plugin:") ? tr("agbSkillPlugin", src.slice(7)) : tr("agbSkillOwn"));

/** Рядки списку скілів: назва, опис, джерело й кнопка-прапорець (`role="checkbox"` у кнопці-іконці DS із позначкою `.chk`). */
export function skillRowsHTML(b) {
  const on = new Set(arr(b.data.skills));
  return orderedSkills(b.data.found && b.data.found.skills, b.data.skills, b.q).map((s) => {
    const has = on.has(s.name);
    const check = `<button type="button" role="checkbox" aria-checked="${has}" aria-label="${esc(s.name)}" data-th="agb" data-v="skill" data-agb-skill="${esc(s.name)}"`
      + ` class="ds-btn ds-btn--ghost ds-btn--sm ds-btn--icon"><span class="chk${has ? " chk--on" : ""}">${ico("check", 12)}</span></button>`;
    return row(esc(s.name), esc(str(s.desc)), `<span class="set-row-v">${esc(skillSrc(s.source))}</span>${check}`);
  }).join("");
}

/** Вміст `#agb-skills`: рамка зі списком; нема що показати (порожній пошук, нічого не встановлено) — рядок «Нічого не знайдено». Пошук міняє лише його. */
export function skillListHTML(b) {
  const rows = skillRowsHTML(b);
  return rows ? `<div class="set-rows">${rows}</div>` : emptyRowHTML();
}

/** Частина «Скіли»: заголовок із числом увімкнених і полем пошуку в голові, під ним список. Поки відповіді нема — порожньо (рядок стану в частині «Хуки»). */
export function skillsPartHTML(b) {
  if (phase(b) !== "ready") return '<section class="agb-part" data-agb="skills"></section>';
  const n = arr(b.data.skills).length;
  const count = n ? ` ${badgeHTML({ text: String(n), tone: "accent", size: "sm" })}` : "";
  const search = fieldHTML({ label: tr("agbSkillsSearch"), icon: "search", value: str(b.q), attrs: 'id="agb-q" data-agb-q' });
  return `<section class="agb-part" data-agb="skills"><div class="th-head agb-head"><h2 class="sub">${esc(tr("agbSkills"))}${count}</h2>${search}</div>`
    + `<span id="agb-live" class="agb-live" aria-live="polite"></span><div id="agb-skills">${skillListHTML(b)}</div></section>`;
}

/** Підпис змін, від яких частина перемальовується: те саме — без перемальовки. */
export const behaviourSig = (b) => JSON.stringify(phase(b) === "ready"
  ? [b.data.hooks, b.data.skills, b.data.found] : [phase(b)]);
