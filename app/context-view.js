/**
 * Розділ «Контекст» у «Налаштуваннях» (D1): чисті рядки розмітки — ні DOM, ні мережі. Частини перемальовуються окремо
 * (`data-ctx="head|alerts|status|main|list"`), щоб поле інструкцій і меню скілів лишались тими самими вузлами, поки людина пише.
 * Кнопки — `data-th="ctx"` + `data-v` (+ `data-id` — номер рядка), поводження — `context-settings.js`. Усе з диска й від людини
 * екранується.
 */
import { searchListHTML, searchMenuHTML } from "./ds-menu.js";
import { buttonHTML } from "./ds-button.js";
import { badgeHTML } from "./ds-tag.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { getLang, t } from "./i18n.js";

/** Від скількох токенів оцінка стає попередженням. */
export const TOKENS_WARN = 20000;
/** Від скількох токенів тека названа винною, коли весь контекст уже великий. */
export const FOLDER_WARN = TOKENS_WARN / 2;

const num = (n) => {
  const s = (n / 1000).toFixed(1);
  return getLang() === "uk" ? s.replace(".", ",") : s;
};
export const tokensText = (n) => t("ctxTokens", num(n));

const ERRORS = {
  "path-missing": "ctxErrMissing", "path-dup": "ctxErrDup", "path-in-space": "ctxErrInSpace", "space-in-path": "ctxErrSpaceIn",
  "path-too-broad": "ctxErrBroad", "path-not-absolute": "ctxErrAbsolute", "path-not-dir": "ctxErrNotDir", "path-system": "ctxErrSystem",
  "path-unreadable": "ctxErrUnreadable", "path-timeout": "ctxErrTimeout", "path-bad-chars": "ctxErrChars", "too-many": "ctxErrMany", "too-many-skills": "ctxErrManySkills",
  "bad-skill": "ctxErrSkill", "bad-pipeline": "ctxErrSkill",     // пайплайном позначають скіл, якого вже прибрали в іншому вікні
};
export const errorText = (code, max) => (ERRORS[code] ? t(ERRORS[code], max) : t("ctxErrSave"));

/** Стан теки (крім `ok`) → ключ слова. Коди відмов повторної перевірки — одне «не передається». */
const STATES = { missing: "ctxGone", unreadable: "ctxUnreadable", timeout: "ctxTimeout", moved: "ctxMoved" };
export const stateWord = (state) => t(STATES[state] ?? "ctxRefused");

/** Крапка в навігації: є тека, яку не передати, чи скіл, якого нема. */
export const ctxBroken = (data) => !!data?.folders && (data.folders.some((f) => f.state !== "ok") || data.skills.some((s) => s.found !== true));

const sourceText = (from, data) => {
  if (from === "user") return t("ctxMine");
  if (from.startsWith("plugin:")) return t("ctxPlugin", from.slice(7));
  return data?.folders?.find((f) => f.path === from)?.name ?? from.split("/").pop();
};

const btn = (v, label, { id = null, cls = "ctl ctl--out", icon = "", disabled = false, extra = "" } = {}) =>
  `<button type="button" class="${cls}" data-th="ctx" data-v="${v}"${id === null ? "" : ` data-id="${esc(id)}"`}${disabled ? " disabled" : ""}${extra}>`
  + `${icon ? ico(icon) : ""}${esc(label)}</button>`;
const xBtn = (v, id, label) => `<button type="button" class="icob" data-th="ctx" data-v="${v}" data-id="${esc(id)}" aria-label="${esc(label)}" title="${esc(label)}">${ico("x", 15)}</button>`;
const h2 = (title, meta = "") => `<div class="ctx-h"><h2 class="sub">${esc(title)}</h2>${meta}</div>`;
const dsBtn = (v, label, { kind = "line", icon = null, disabled = false, id = null, pressed = null } = {}) =>
  buttonHTML({ label, icon, kind, size: "sm", disabled, pressed, attrs: `data-th="ctx" data-v="${v}"${id === null ? "" : ` data-id="${esc(id)}"`}` });
const count = (n, max, id = "") => (n >= max - 2 ? `<span class="ctx-tk"${id ? ` id="${id}"` : ""}>${n} / ${max}</span>` : "");

/** Оцінка в голові сторінки; порожній контекст — нічого. */
export function headHTML(v) {
  const n = v.data?.tokens ?? 0;
  return `<span class="ctx-tok${n >= TOKENS_WARN ? " ctx-tok--warn" : ""}" data-ctx="head"${n ? "" : " hidden"}>${n ? esc(tokensText(n)) : ""}</span>`;
}

/** Слова рядків тривоги: файл налаштувань не записано, агент отримає не все, дію не прийнято. За ними ж контролер вирішує, чи
    замінювати рядок: замінений `role="alert"` зчитувач оголошує знову. */
export function alertLines(v) {
  const d = v.data;
  const lines = [];
  const FILE = { shared: "ctxShared", unreadable: "ctxBroken", elsewhere: "ctxElsewhere", changed: "ctxChanged", unwritten: "ctxUnwritten", "not-connected": "ctxNotConnected", left: "ctxLeft", exposed: "ctxExposed" };
  /* Стан, якого ця сторінка не знає (сервер новіший за неї), теж не мовчить. */
  if (FILE[d?.settings]) lines.push(t(FILE[d.settings]));
  if (d?.settings && !FILE[d.settings] && d.settings !== "ok" && d.settings !== "none") lines.push(t("ctxFileUnknown"));
  const c = d?.cut;
  if (c && (c.folders || c.skills)) {
    const parts = [c.folders && t("ctxCutFolders", c.folders), c.skills && t("ctxCutSkills", c.skills)].filter(Boolean);
    lines.push(t("ctxCut", parts.join(", ")));
  }
  if (v.err) lines.push(errorText(v.err.code, v.err.max));
  return lines;
}

/** Те, що людина мусить знати. */
export function alertsHTML(v) {
  /* Claude Code не підключено — перший рядок про це, і з нього є дорога туди, де його підключають. */
  const way = ["not-connected", "left"].includes(v.data?.settings) ? dsBtn("connect", t("frAgentConnect")) : "";
  return `<div data-ctx="alerts">${alertLines(v).map((x, i) => `<div class="note" role="alert">${ico("warn", 16)}<p>${esc(x)}</p>${i ? "" : way}</div>`).join("")}</div>`;
}

/** Коди, для яких поле «Інструкції» має власні слова (чому лише читання чи чому не збереглось). */
const OWN_WORDS = {
  "too-big": "ctxOwnBig", newer: "ctxOwnNewer", unreadable: "ctxOwnUnreadable", unwritable: "ctxOwnUnwritable",
  "not-utf8": "ctxOwnEncoding", marker: "ctxOwnMarker", "not-kept": "ctxOwnKept",
};
export const ownText = (code) => t(OWN_WORDS[code] ?? "ctxSaveFailed");
/** Коди великого тексту при ЗБЕРЕЖЕННІ: поле лишається редагованим, тож «лише читання» тут — неправда. */
const SAVE_BIG = ["too-big", "body-too-large"];

const saveState = (v) => (v.ins?.readonly ? "readonly" : v.notesState);
export const statusClass = (v) => `ctx-st${["failed", "readonly", "conflict"].includes(saveState(v)) ? " ctx-st--warn" : ""}`;

/** Слова стану збереження: вміст вузла `role="status"`, який стоїть увесь час, — міняється лише текст у ньому. */
export function statusWordHTML(v) {
  const state = saveState(v);
  if (state === "saving") return `<span class="ctx-spin" aria-hidden="true"></span>${esc(t("ctxSaving"))}`;
  if (state === "saved") return `${ico("check", 14)}${esc(t("ctxSaved"))}`;
  if (state === "failed") return `${ico("warn", 14)}${esc(SAVE_BIG.includes(v.saveErr) ? t("ctxSaveBig") : ownText(v.saveErr))}`;
  if (state === "readonly") return `${ico("warn", 14)}${esc(OWN_WORDS[v.ins.readonly] ? ownText(v.ins.readonly) : t("ctxReadonly"))}`;
  if (state === "conflict") return `${ico("warn", 14)}${esc(t("ctxConflict"))}`;
  return "";
}

/** Кнопки поруч зі словами: «Повторити», вибір після зовнішньої зміни, дорога до файла. */
export function statusActsHTML(v) {
  const state = saveState(v);
  let out = "";
  /* Понад 64 КБ той самий текст не запишеться і вдруге: кнопки нема, подальший набір зберігає сам. */
  if (state === "failed" && !SAVE_BIG.includes(v.saveErr)) out = dsBtn("notes-retry", t("retry"), { icon: "refresh" });
  else if (state === "conflict") out = dsBtn("notes-take", t("ctxTakeFile")) + dsBtn("notes-keep", t("ctxKeepMine"));
  if (state !== "conflict") out += dsBtn("open-agents", "AGENTS.md", { kind: "ghost", icon: "doc" });
  return `<span class="ctx-acts" data-ctx="acts">${out}</span>`;
}

/** Праворуч від «Інструкції»: що зі збереженням і дорога до файла. */
export function statusHTML(v) {
  return `<div class="ctx-meta" data-ctx="status"><span class="${statusClass(v)}" role="status" data-ctx="word">${statusWordHTML(v)}</span>${statusActsHTML(v)}</div>`;
}

function pathRow(v, value) {
  const a = v.adding;
  const err = a.err ? `<span class="ctx-err" id="ctx-path-err" role="alert">${esc(errorText(a.err, a.max))}</span>` : "";
  return `<div class="set-row ctx-add ctx-add--in"><span class="fr-ic">${ico("folderplus", 16)}</span><div class="set-row-l">`
    + `<input class="ctx-input ctx-path" id="ctx-path" type="text" value="${esc(value)}" placeholder="~/" spellcheck="false" autocomplete="off"`
    + ` aria-label="${esc(t("ctxPathLabel"))}"${a.err ? ' aria-invalid="true" aria-describedby="ctx-path-err"' : ""}>${err}</div>`
    + `<div class="set-row-a">${dsBtn("folder-save", t("ctxAdd"), { kind: "primary", disabled: !!(a.busy || a.err) })}${dsBtn("folder-cancel", t("ctxCancel"))}</div></div>`;
}

function folderRow(v, f, i) {
  if (v.adding.open && v.adding.move === f.path) return pathRow(v, v.adding.path);
  const ok = f.state === "ok";
  const rest = ok ? [f.claudeMd ? "CLAUDE.md" : t("ctxNoClaudeMd"), f.skills ? t(f.skillsCut ? "ctxSkillsFirst" : "ctxSkillsN", f.skills) : ""].filter(Boolean)
    : [stateWord(f.state)];
  return `<div class="set-row"><span class="fr-ic${ok ? "" : " fr-ic--warn"}">${ico(ok ? "folder" : "warn", 16)}</span>`
    + `<div class="set-row-l"><span class="set-row-t">${esc(f.name)}</span><span class="set-row-s ctx-sub"><span class="ctx-short" title="${esc(f.path)}">${esc(f.short)}</span><span class="ctx-rest">${esc(rest.map((x) => ` · ${x}`).join(""))}</span></span></div>`
    + (ok && f.tokens ? `<span class="ctx-tk${v.data.tokens >= TOKENS_WARN && f.tokens >= FOLDER_WARN ? " ctx-tk--warn" : ""}">${esc(t("ctxTk", num(f.tokens)))}</span>` : "")
    + (ok ? "" : `<div class="set-row-a">${btn("folder-move", t("ctxMove"), { id: i })}</div>`)
    + xBtn("folder-remove", i, t("ctxRemove", f.name)) + "</div>";
}

export function foldersHTML(v) {
  const d = v.data;
  const max = d.limits.folders;
  const full = d.folders.length >= max;
  const add = v.adding.open && !v.adding.move ? pathRow(v, v.adding.path)
    : `<div class="set-row ctx-add">${btn("folder-open", t("ctxAddFolder"), { icon: "plus", disabled: full })}</div>`;
  return `${h2(t("ctxFolders"), count(d.folders.length, max))}<div class="set-rows">${d.folders.map((f, i) => folderRow(v, f, i)).join("")}${add}</div>`;
}

/** Рядки меню після пошуку: `[{g, i, s, group}]` — ті самі номери, що в `data-id`. */
export function pickRows(picker) {
  const q = picker.q.trim().toLowerCase();
  const out = [];
  (picker.groups ?? []).forEach((group, g) => group.skills.forEach((s, i) => {
    if (!q || `${s.name} ${s.desc}`.toLowerCase().includes(q)) out.push({ g, i, s, group });
  }));
  return out;
}

/** Рядки меню «Додати скіл»: ще шукаємо, збій, групи з позначками, «нічого», «не всі відповіли». */
export function listHTML(v) {
  const p = v.picker;
  let groups = [];
  const notes = [];
  const full = !!v.data && v.data.skills.length >= v.data.limits.skills;
  if (p.failed) notes.push(t("ctxLoadFailed"));
  else if (!p.groups) notes.push(t("ctxSearching"));
  else {
    let cur = null, n = -1;
    for (const r of pickRows(p)) {
      n += 1;
      if (r.group !== cur?.group) {
        const title = r.group.id === "user" ? t("ctxMine") : r.group.id === "plugins" ? t("ctxPlugins") : r.group.title;
        cur = { group: r.group, title, items: [] };
        groups.push(cur);
      }
      const checked = v.data.skills.some((s) => s.name === r.s.name && s.from === r.s.from);
      cur.items.push({ label: r.s.name, why: r.s.desc, checked, disabled: full && !checked,
        attrs: `data-th="ctx" data-v="pick" data-id="${r.g}:${r.i}"` });
    }
    groups = groups.map((g) => ({ title: `${g.title} · ${g.items.length}${g.group.cut ? "+" : ""}`, items: g.items }));
    if (n < 0) notes.push(t("ctxNoSkills"));
    if (p.slow) notes.push(t("ctxSlow", p.slow));
    if (p.slowSkills?.length) notes.push(t("ctxSlowSkills", p.slowSkills.map((id) => t(id === "user" ? "ctxMine" : "ctxPlugins")).join(", ")));
  }
  const retry = p.failed ? `<div class="ctx-add">${dsBtn("pick-open", t("retry"))}</div>` : "";   // Tab із поля веде сюди
  /* Межа — над списком: під двадцятьма рядками її не видно. */
  const limit = full ? `<div class="ds-menu__head" role="status">${esc(t("ctxErrMany", v.data.limits.skills))}</div>` : "";
  return `<div data-ctx="list" role="presentation">${limit}${searchListHTML({ id: "ctx-opt", groups, active: p.active ?? 0, notes })}${retry}</div>`;
}

/** Поповер «Додати скіл»; закрите — порожня ніша, щоб контролер мав куди його поставити. */
export function menuPartHTML(v) {
  const p = v.picker;
  return `<div data-ctx="menu">${p.open ? searchMenuHTML({ id: "ctx-menu", label: t("ctxSkills"), inputId: "ctx-q", placeholder: t("ctxSearch"), value: p.q, listHTML: listHTML(v) }) : ""}</div>`;
}

function skillRow(v, s, i) {
  const pipe = v.data.pipeline?.name === s.name && v.data.pipeline?.from === s.from;
  const ok = s.found === true;
  const sub = [sourceText(s.from, v.data), ok ? "" : t(s.found === null ? "ctxTimeout" : "ctxNotFound")].filter(Boolean).join(" · ");
  const word = t(pipe ? "ctxUnPipe" : "ctxMakePipe");
  const act = ok || pipe     // імʼя кнопки — з назвою скіла: однакові «Зробити пайплайном» на слух не розрізнити
    ? `<div class="set-row-a ctx-mk">${buttonHTML({ label: word, kind: "ghost", size: "sm", pressed: pipe,
      attrs: `data-th="ctx" data-v="pipe" data-id="${i}" aria-label="${esc(t("ctxPipeName", word, s.name))}"` })}</div>` : "";
  return `<div class="set-row ctx-sk"><span class="fr-ic${ok ? "" : " fr-ic--warn"}">${ico(!ok ? "warn" : pipe ? "flow" : "code", 16)}</span>`
    + `<div class="set-row-l"><span class="set-row-t">${esc(s.name)}${pipe ? ` ${badgeHTML({ text: t("ctxPipeBadge"), tone: "accent", size: "sm" })}` : ""}</span><span class="set-row-s">${esc(sub)}</span></div>`
    + act + xBtn("skill-remove", i, t("ctxRemove", s.name)) + "</div>";
}

const addSkill = (v) => btn("pick-open", t("ctxAddSkill"), { icon: "plus", disabled: v.data.skills.length >= v.data.limits.skills, extra: ' aria-haspopup="dialog"' });

export function skillsHTML(v) {
  const d = v.data;
  return `${h2(t("ctxSkills"), count(d.skills.length, d.limits.skills))}<div class="set-rows">${d.skills.map((s, i) => skillRow(v, s, i)).join("")}<div class="set-row ctx-add">${addSkill(v)}</div></div>`;
}

/** Нема ще нічого: один рядок із двома дорогами. */
function emptyHTML(v) {
  return oneRow(t("ctxFindTitle"), t("ctxFindSub"),
    btn("find", t("ctxFind"), { cls: "ctl ctl--pri", icon: "search" }) + btn("folder-open", t("ctxAddFolder"), { icon: "plus" }));
}

const oneRow = (title, sub, actions) => `${h2(t("ctxBoth"))}<div class="set-rows"><div class="set-row ctx-empty"><span class="fr-ic">${ico("search", 16)}</span>`
  + `<div class="set-row-l"><span class="set-row-t">${esc(title)}</span>${sub ? `<span class="set-row-s">${esc(sub)}</span>` : ""}</div>`
  + `<div class="set-row-a">${actions}</div></div></div>`;

/* ── «Знайти контекст» ───────────────────────────────────────────────────── */

/** Скільки днів тому в теці працювали — словами. */
function whenText(days) {
  if (days === 0) return t("ctxToday");
  if (days === 1) return t("ctxYesterday");
  const [n, unit] = days < 7 ? [days, "day"] : days < 60 ? [Math.floor(days / 7), "week"] : days < 365 ? [Math.floor(days / 30), "month"] : [Math.floor(days / 365), "year"];
  return new Intl.RelativeTimeFormat(getLang(), { numeric: "always" }).format(-n, unit);
}
const folderWhy = (f) => (f.why === "agents" ? t("ctxNamedIn", "AGENTS.md") : f.days === null ? "" : whenText(f.days));
const skillWhy = (s) => (s.why.kind === "agents" ? t("ctxNamedIn", "AGENTS.md") : s.why.kind === "claude" ? t("ctxNamedIn", `${s.why.folder}/CLAUDE.md`)
  : s.why.kind === "folder" ? t("ctxFromFolder", s.why.folder) : "");

/** Тека серед пропонованих, з якої скіл `s` (її ще нема в контексті); інакше −1. */
export const ownerRow = (r, s) => r.folders.findIndex((f) => f.path === s.from);

/** Чи рядок `key` (`f:N`, `s:N`) уже в контексті (додало інше вікно чи попереднє додавання): тоді його в переліку нема. */
export function held(v, key) {
  const [kind, i] = key.split(":");
  const row = v.find.r[kind === "f" ? "folders" : "skills"][Number(i)];
  return kind === "f" ? v.data.folders.some((f) => f.path === row.path) : v.data.skills.some((s) => s.name === row.name && s.from === row.from);
}
/* Нові рядки з їхніми номерами: номери не зсуваються, тож позначки й фокус лишаються на своїх. */
const fresh = (v, kind) => v.find.r[kind === "f" ? "folders" : "skills"].map((row, i) => [row, `${kind}:${i}`]).filter(([, key]) => !held(v, key));

/** Слова для вузла стану (`data-ctx="said"`): він стоїть завжди, тож зчитувач оголошує кожну зміну. */
export function saidText(v) {
  const f = v.find;
  /* Після «Додати вибране» знайденого вже нема, а що саме додано, сказати треба. */
  if (!f) return v.added ? t("ctxAdded", t("ctxFoundN", v.added.folders, v.added.skills)) : "";
  if (f.busy) return t("ctxAdding");
  if (f.state === "searching") return t("ctxFinding");
  if (f.state === "failed") return t("ctxLoadFailed");
  const [folders, skills] = [fresh(v, "f").length, fresh(v, "s").length];
  return folders || skills ? `${t("ctxFound")}: ${t("ctxFoundN", folders, skills)}` : `${nothingText(v)}, ${t("ctxSeen", f.r.seen)}`;
}
const nothingText = (v) => t(v.data.folders.length || v.data.skills.length ? "ctxNothingNew" : "ctxNothing");

/** Скільки тек і скілів буде після «Додати вибране». */
export function taken(v) {
  const sel = v.find.sel;
  const kinds = [...sel].map((k) => k.split(":")[0]);
  return { folders: v.data.folders.length + kinds.filter((k) => k === "f").length, skills: v.data.skills.length + kinds.filter((k) => k === "s").length };
}

/** Чи можна відмітити рядок: є місце (скілу з ще не відміченої теки — і для неї). */
export function canTick(v, key) {
  if (v.find.sel.has(key)) return true;
  const n = taken(v);
  const [kind, i] = key.split(":");
  if (kind === "f") return n.folders < v.data.limits.folders;
  if (n.skills >= v.data.limits.skills) return false;
  const own = ownerRow(v.find.r, v.find.r.skills[Number(i)]);
  return own < 0 || held(v, `f:${own}`) || v.find.sel.has(`f:${own}`) || n.folders < v.data.limits.folders;
}

/* Позначка з рядком. Рядок цілком — ціль для миші (`data-v="row"`); назва позначки — імʼя й другий рядок, решта — її опис. */
function foundRow(v, key, { icon, name, subCls = "", sub, why, weight = "", badge = "" }) {
  const id = `ctx-${key.replace(":", "")}`;
  const bad = v.find.refused[key];
  const off = !!v.find.busy || !canTick(v, key);
  /* Рядок без місця описаний числом у назві групи: скілу теки, якій нема місця, — числом тек. */
  const over = !v.find.busy && off && (key[0] === "f" || taken(v).skills < v.data.limits.skills ? "ctx-max-f" : "ctx-max-s");
  const about = [bad && `${id}-e`, why && `${id}-why`, weight && `${id}-w`, over].filter(Boolean).join(" ");
  return `<div class="set-row ctx-found${off ? " ctx-found--off" : ""}" data-th="ctx" data-v="row" data-id="${key}">`
    + `<input type="checkbox" class="ctx-box" id="${id}" data-th="ctx" data-v="tick" data-id="${key}"${v.find.sel.has(key) ? " checked" : ""}${off ? " disabled" : ""}`
    + ` aria-labelledby="${id}-n ${id}-s"${about ? ` aria-describedby="${about}"` : ""}>`
    + `<span class="fr-ic${bad ? " fr-ic--warn" : ""}">${ico(bad ? "warn" : icon, 16)}</span>`
    + `<div class="set-row-l"><span class="set-row-t" id="${id}-n">${esc(name)}${badge}</span><span class="set-row-s${subCls}" id="${id}-s">${sub}</span>`
    + `${bad ? `<span class="ctx-err" id="${id}-e">${esc(errorText(bad, v.data.limits.folders))}</span>` : ""}</div>`
    + (why ? `<span class="ctx-tk" id="${id}-why">${esc(why)}</span>` : "") + (weight ? `<span class="ctx-tk" id="${id}-w">${esc(weight)}</span>` : "") + "</div>";
}

function rowsHTML(v) {
  const { r } = v.find;
  const folders = fresh(v, "f").map(([f, key]) => foundRow(v, key, {
    icon: "folder", name: f.name, why: folderWhy(f), weight: f.tokens ? t("ctxTk", num(f.tokens)) : "",
    /* Обрізається лише шлях: чи є `CLAUDE.md` і скільки скілів, видно завжди. */
    subCls: " ctx-sub",
    sub: `<span class="ctx-short" title="${esc(f.path)}">${esc(f.short)}</span><span class="ctx-rest">`
      + `${esc([f.claudeMd ? "CLAUDE.md" : "", f.skills ? t("ctxSkillsN", f.skills) : ""].filter(Boolean).map((x) => ` · ${x}`).join(""))}</span>`,
  })).join("");
  const skills = fresh(v, "s").map(([s, key]) => {
    const pipe = !v.data.pipeline && r.pipeline?.name === s.name && r.pipeline?.from === s.from;
    const source = s.from === "user" ? t("ctxMine") : s.from.startsWith("plugin:") ? t("ctxPluginOne") : s.from.split("/").pop();
    return foundRow(v, key, { icon: pipe ? "flow" : "code", name: s.name, sub: esc(source), why: skillWhy(s),
      badge: pipe ? ` ${badgeHTML({ text: t("ctxPipeBadge"), tone: "accent", size: "sm" })}` : "" });
  }).join("");
  const n = taken(v);
  const group = (title, rows, kind, have, max) => (rows ? `<h3 class="ctx-grp"><span>${esc(title)}</span>${count(have, max, `ctx-max-${kind}`)}</h3>${rows}` : "");
  return `<div data-ctx="rows">${group(t("ctxFolders"), folders, "f", n.folders, v.data.limits.folders)}${group(t("ctxSkills"), skills, "s", n.skills, v.data.limits.skills)}</div>`;
}

/** «+ ≈ 4,0 тис. токенів»: вага відмічених тек. */
export function sumText(v) {
  const n = v.find.r.folders.reduce((all, f, i) => all + (v.find.sel.has(`f:${i}`) ? f.tokens : 0), 0);
  return n ? `+ ${tokensText(n)}` : "";
}

function addButtonHTML(v) {
  const n = v.find?.sel?.size ?? 0;
  const busy = !!v.find?.busy;
  /* Поки додаємо, кнопка лишається у фокусі (`aria-disabled`, не `disabled`); друге натискання відкидає контролер. */
  return `<span data-ctx="addbtn">${btn("add-picked", busy ? t("ctxAdding") : t("ctxAddPicked", n), { cls: "ctl ctl--pri", disabled: !n && !busy, extra: busy ? ' aria-disabled="true"' : "" })}</span>`;
}

function findHTML(v) {
  const f = v.find;
  const cancel = btn("find-cancel", t("ctxCancel"), { disabled: !!f.busy });     // зміна вже в дорозі: скасувати її нема чим
  if (f.state === "searching") {
    return `${h2(t("ctxBoth"), `<div class="ctx-meta">${cancel}</div>`)}<div class="set-rows" aria-busy="true">`
      + `<div class="set-row"><span class="ctx-spin ctx-spin--lg" aria-hidden="true"></span><span class="set-row-t">${esc(t("ctxFinding"))}</span></div>`
      + '<div class="set-row ctx-skel" aria-hidden="true"><span class="fr-ic"></span><div class="set-row-l"><i></i><i></i></div></div>'.repeat(3) + "</div>";
  }
  if (f.state === "failed") return oneRow(t("ctxLoadFailed"), "", btn("find", t("retry"), { icon: "refresh" }) + cancel);
  const { r } = f;
  const slow = r.slow ? t("ctxSlow", r.slow) : "";
  const [folders, skills] = [fresh(v, "f").length, fresh(v, "s").length];
  if (!folders && !skills) {
    const any = v.data.folders.length || v.data.skills.length;
    const again = btn("find", t("ctxFindAgain"), { icon: "refresh" });
    const byHand = btn("folder-open", t("ctxAddFolder"), { icon: "plus" }) + addSkill(v);
    return oneRow(nothingText(v), [t("ctxSeen", r.seen), slow].filter(Boolean).join(" · "),
      any ? cancel + again : byHand + again);
  }
  const refused = Object.keys(f.refused).length ? `<div class="note" role="alert">${ico("warn", 16)}<p>${esc(t("ctxRefusedRows"))}</p></div>` : "";
  return `<div class="ctx-h"><h2 class="sub" id="ctx-found-h">${esc(t("ctxFound"))}</h2><div class="ctx-meta"><span class="ctx-tk">${esc(t("ctxFoundN", folders, skills))}</span></div></div>`
    + `${refused}<div class="set-rows" role="group" aria-labelledby="ctx-found-h">${rowsHTML(v)}`
    + `${slow ? `<div class="set-row"><span class="set-row-s">${esc(slow)}</span></div>` : ""}`
    + `<div class="set-row ctx-foot"><span class="ctx-tk set-row-l" role="status" data-ctx="sum">${esc(sumText(v))}</span><div class="set-row-a">${cancel}${addButtonHTML(v)}</div></div></div>`;
}

/** «Знайти контекст» у голові сторінки: лише коли є що доповнювати й пошук не відкритий. */
export function findButtonHTML(v) {
  const on = v.data && !v.find && (v.data.folders.length || v.data.skills.length);
  return `<span data-ctx="findbtn">${on ? btn("find", t("ctxFind"), { icon: "search" }) : ""}</span>`;
}

const isEmpty = (v) => !v.data.folders.length && !v.data.skills.length && !v.adding.open && !v.picker.open;
const listsHTML = (v) => (isEmpty(v) ? emptyHTML(v) : foldersHTML(v) + skillsHTML(v));

/** Теки й скіли. */
export function mainHTML(v) {
  return `<div data-ctx="main">${v.find ? findHTML(v) : listsHTML(v)}</div>`;
}

/** Тіло розділу (під `h1`). */
export function contextBodyHTML(v) {
  if (v?.failed) {
    if (v.failed.code === "no-folder") return `<p class="agm-empty">${esc(t("agNoFolder"))}</p>`;
    return `<div class="cn-err" role="alert">${ico("warn")}<span>${esc(t("ctxLoadFailed"))}</span>${btn("reload", t("retry"), { icon: "refresh" })}</div>`;
  }
  if (!v?.data) return `<p class="cn-loading" role="status">${esc(t("ctxLoading"))}</p>`;
  const ro = !!v.ins?.readonly;
  return alertsHTML(v)
    + `<div class="ctx-h"><h2 class="sub" id="ctx-notes-h">${esc(t("ctxNotes"))}</h2>${statusHTML(v)}</div>`
    + `<div class="set-rows ctx-notes"><textarea id="ctx-notes" class="ctx-ta" data-space="${esc(v.space ?? "")}" rows="5" aria-labelledby="ctx-notes-h" placeholder="${esc(t("ctxNotesPh"))}"${ro ? " readonly" : ""}>\n${esc(v.draft ?? "")}</textarea></div>`
    + (ro ? `<p class="ctx-file">${esc(v.ins.path)}</p>` : "")
    + `<span class="ctx-live" role="status" data-ctx="said">${esc(saidText(v))}</span>` + mainHTML(v) + menuPartHTML(v);
}

/** Одна частина за назвою — нею контролер перемальовує лише змінене. */
export const PARTS = { head: headHTML, alerts: alertsHTML, status: statusHTML, acts: statusActsHTML, main: mainHTML, menu: menuPartHTML, list: listHTML, findbtn: findButtonHTML, rows: rowsHTML, addbtn: addButtonHTML };
