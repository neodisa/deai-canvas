/* Чип «Контекст» (план D2): окремий рядок одразу під шапкою панелі агента (в обох способах), крапка, поповер «що агент знає про
   простір» і їхні дані. Розмітка чиста; мережу й «зараз» дає викликач. Шляхів тут нема: сервер віддає лише назви. */
import { buttonHTML } from "./ds-button.js";
import { stateWord, tokensText } from "./context-view.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { getLang, t } from "./i18n.js";

export const CHIP_MIN_MS = 15000;   // читання обходить теки на диску: не частіше, ніж треба

/** Значок стану рядка; `unknown` — «зараз не відомо», не «нема»; `idle` — ще не було й дизайнерові нема чого робити. */
const ICONS = { ok: "check", warn: "warn", unknown: "clock", idle: "clock" };
const list = (x) => (Array.isArray(x) ? x : []);
const num = (x) => (Number.isFinite(x) ? x : 0);
const row = (state, name, note = "") => ({ state, name, note });

/** Коли сесія дістала контекст (`at` — секунди): сьогодні — година, інакше дата. */
function sentAt(at, now) {
  const when = new Date(at * 1000), locale = getLang() === "en" ? "en-GB" : "uk-UA";
  return when.toDateString() === new Date(now).toDateString()
    ? t("chipSentAt", when.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" }))
    : t("chipSentOn", when.toLocaleDateString(locale, { day: "2-digit", month: "2-digit" }));
}

/** Чи дійшов контекст до агента: перші рядки поповера, окремою групою (`top`). */
function handed(d, now) {
  const top = (state, name, note) => ({ ...row(state, name, note), top: true });
  if (d.way === "inside") return d.pending ? [top("warn", t("chipNext"))] : [];
  if (!d.sent) return [top("idle", t("chipNotSent"))];
  if (d.sent.changed) return [top("warn", t("chipStale"))];
  return [top("ok", t("chipSent"), sentAt(d.sent.at, now))];
}

/** Рядки поповера: `{state, name, note, top?}`. Крапка на чипі жовта, коли хоч один — `warn`. */
export function chipRows(d, { now = Date.now() } = {}) {
  if (!d || d.has !== true) return [];
  if (d.unread) return [row("warn", t("chipUnread"))];
  const rows = handed(d, now);
  if (d.instructions === true) rows.push(row("ok", t("ctxNotes"), "AGENTS.md"));
  else if (d.instructions === "unknown") rows.push(row("unknown", t("ctxNotes"), t("chipUnknown")));
  for (const f of list(d.folders)) {
    if (f.state !== "ok") { rows.push(row("warn", String(f.name), stateWord(f.state))); continue; }
    const has = [f.claudeMd ? "CLAUDE.md" : "", num(f.skills) ? t("ctxSkillsN", f.skills) : ""].filter(Boolean);
    rows.push(row("ok", String(f.name), has.join(" · ")));
  }
  const pipe = d.pipeline;
  if (pipe) {
    if (pipe.found === false) rows.push(row("warn", t("chipPipeline"), t("ctxNotFound")));
    else if (pipe.found === true) rows.push(row("ok", t("chipPipeline"), String(pipe.name)));
    else rows.push(row("unknown", t("chipPipeline"), `${pipe.name} · ${t("chipUnknown")}`));
  }
  const skills = list(d.skills);
  if (skills.length) {
    const found = skills.filter((s) => s.found === true).length;
    const gone = skills.filter((s) => s.found === false).length;
    if (gone) rows.push(row("warn", t("ctxSkills"), t("chipOf", found, skills.length)));
    else if (found < skills.length) rows.push(row("unknown", t("ctxSkills"), t("chipUnknown")));
    else rows.push(row("ok", t("ctxSkills"), t("chipOf", found, skills.length)));
  }
  const cut = d.cut || {};
  const lost = [num(cut.folders) ? t("ctxCutFolders", cut.folders) : "", num(cut.skills) ? t("ctxCutSkills", cut.skills) : ""].filter(Boolean);
  if (lost.length) rows.push(row("warn", t("chipCut"), lost.join(", ")));
  return rows;
}

export const chipWarns = (d) => chipRows(d).some((r) => r.state === "warn");

/** Чип; контексту нема — нічого. */
export function chipHTML(d, popId) {
  if (!d || d.has !== true) return "";
  const warn = chipWarns(d);
  return `<button class="ds-chip ag-ctx" type="button" data-agm-act="context" popovertarget="${esc(popId)}" aria-haspopup="dialog"`
    + ` aria-label="${esc(t(warn ? "chipLabelWarn" : "chipLabel"))}">${ico("layers", 14)}<span class="ds-chip__label">${esc(t("chipTitle"))}</span>`
    + `<span class="ag-ctx__dot" data-tone="${warn ? "warn" : "ok"}" aria-hidden="true"></span></button>`;
}

const rowHTML = (r) => `<li class="ag-ctxrow" data-state="${r.state}">${ico(ICONS[r.state], 14)}`
  + `<span class="ag-ctxrow__n" title="${esc(r.name)}">${esc(r.name)}</span><span class="ag-ctxrow__v">${esc(r.note)}</span></li>`;

/** Вміст поповера. */
export function chipPopHTML(d, opts) {
  if (!d || d.has !== true) return "";
  const rows = chipRows(d, opts);
  const group = (items, cls) => (items.length ? `<ul class="ag-ctxpop__l${cls}">${items.map(rowHTML).join("")}</ul>` : "");
  const size = num(d.tokens) > 0 ? `<span>${esc(tokensText(d.tokens))}</span>` : "";
  return `<div class="ag-ctxpop__h"><b>${esc(t("chipTitle"))}</b>${size}</div>`
    + group(rows.filter((r) => r.top), " ag-ctxpop__l--top") + group(rows.filter((r) => !r.top), "")
    + `<div class="ag-ctxpop__f">${buttonHTML({ label: t("chipSetup"), icon: "gear", kind: "line", size: "sm", attrs: "data-ctx-set" })}</div>`;
}

/**
 * Дані чипа. `read(task, chat)` — запит `GET context`; `sync(scope)` — кличе оболонка на кожну перемальовку й тік:
 * `{key, task, chat, way, turn}`; `null` — панелі нема. Читає заново, коли змінився ключ, розмова, спосіб чи стан ходу, і не
 * частіше ніж раз на `CHIP_MIN_MS` інакше. Відповідь чужого ключа не приймається; збій лишає показане.
 */
export function createContextChip({ read, onChange = () => {}, now = () => Date.now(), minMs = CHIP_MIN_MS }) {
  let data = null, key = "", sig = "", at = -Infinity, seq = 0;
  async function load(scope) {
    const mine = ++seq;
    let got;
    try { got = await read(scope.task, scope.chat || ""); } catch (e) { return; }
    if (mine !== seq || !got || typeof got !== "object") return;
    const next = got.has === true ? got : null;
    if (JSON.stringify(next) === JSON.stringify(data)) return;
    data = next;
    onChange();
  }
  return {
    get data() { return data; },
    /** Чиї дані тримає чип: оболонка не показує їх під контролером іншої задачі. */
    get key() { return key; },
    /** Наступний `sync` читає заново (дизайнер відкрив поповер). */
    stale() { at = -Infinity; },
    sync(scope) {
      if (!scope) return Promise.resolve();
      if (scope.key !== key) { key = scope.key; sig = ""; at = -Infinity; seq++; if (data) { data = null; onChange(); } }
      const next = JSON.stringify([scope.chat, scope.way, scope.turn]);
      if (next === sig && now() - at < minMs) return Promise.resolve();
      sig = next;
      at = now();
      return load(scope);
    },
  };
}
