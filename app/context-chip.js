/* Чип «Контекст» (план D2): окремий рядок одразу під шапкою панелі агента (в обох способах), крапка, поповер «що агент знає про
   простір» і їхні дані. Розмітка чиста; мережу й «зараз» дає викликач. Шляхів тут нема: сервер віддає лише назви. */
import { buttonHTML } from "./ds-button.js";
import { PLACE_GAP, PLACE_PAD } from "./ds-place.js";
import { stateWord, tokensText } from "./context-view.js";
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { getLang, t } from "./i18n.js";

export const CHIP_MIN_MS = 15000;   // читання обходить теки на диску: не частіше, ніж треба

/** Значок стану рядка; `unknown` — «зараз не відомо», не «нема»; `idle` — ще не було й дизайнерові нема чого робити. */
const ICONS = { ok: "check", warn: "warn", unknown: "clock", idle: "clock" };
const list = (x) => (Array.isArray(x) ? x : []);
const num = (x) => (Number.isFinite(x) ? x : 0);
/** `keep` — кінець нотатки, який не ріжеться (слово стану): стискається лише те, що перед ним. */
const row = (state, name, note = "", keep = "") => ({ state, name, note, ...(keep ? { keep } : {}) });
/** Рядок зі словом стану; `of` — назва перед ним. */
const said = (state, name, word, of = "") => (of ? row(state, name, `${of} · ${word}`, ` · ${word}`) : row(state, name, word, word));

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
  if (d.way === "inside") return d.pending ? [top("idle", t("chipNext"))] : [];
  if (!d.way) return [];   // спосіб щойно змінили, а нового читання ще нема: стверджувати нема чого
  if (!d.sent) return [top("idle", t("chipNotSent"))];
  if (d.sent.changed) return [top("warn", t("chipStale"))];
  return [top("ok", t("chipSent"), sentAt(d.sent.at, now))];
}

/** Рядки поповера: `{state, name, note, keep?, top?}`. */
export function chipRows(d, { now = Date.now() } = {}) {
  if (!d || d.has !== true) return [];
  if (d.unread) return [row("warn", t("chipUnread"))];
  const rows = handed(d, now);
  if (d.instructions === true) rows.push(row("ok", t("ctxNotes"), "AGENTS.md"));
  else if (d.instructions === "unknown") rows.push(said("unknown", t("ctxNotes"), t("chipUnknown")));
  for (const f of list(d.folders)) {
    if (f.state !== "ok") { rows.push(said("warn", String(f.name), stateWord(f.state))); continue; }
    const has = [f.claudeMd ? "CLAUDE.md" : "", num(f.skills) ? t("ctxSkillsN", f.skills) : ""].filter(Boolean);
    rows.push(row("ok", String(f.name), has.join(" · ")));
  }
  const pipe = d.pipeline;
  if (pipe) {
    if (pipe.found === false) rows.push(said("warn", t("chipPipeline"), t("ctxNotFound")));
    else if (pipe.found === true) rows.push(row("ok", t("chipPipeline"), String(pipe.name)));
    else rows.push(said("unknown", t("chipPipeline"), t("chipUnknown"), String(pipe.name)));
  }
  const skills = list(d.skills);
  if (skills.length) {
    const found = skills.filter((s) => s.found === true).length;
    const gone = skills.filter((s) => s.found === false).length;
    if (gone) rows.push(row("warn", t("ctxSkills"), t("chipOf", found, skills.length)));
    else if (found < skills.length) rows.push(said("unknown", t("ctxSkills"), t("chipUnknown")));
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
  const rows = chipRows(d), warn = rows.some((r) => r.state === "warn");
  const tone = warn ? "warn" : rows.some((r) => r.state === "unknown") ? "idle" : "ok";   // зелене каже «все гаразд»: не відомо — не кажемо
  return `<button class="ds-chip ag-ctx" type="button" data-agm-act="context" popovertarget="${esc(popId)}" aria-haspopup="dialog"`
    + ` aria-label="${esc(t(warn ? "chipLabelWarn" : "chipLabel"))}">${ico("layers", 14)}<span class="ds-chip__label">${esc(t("chipTitle"))}</span>`
    + `<span class="ag-ctx__dot" data-tone="${tone}" aria-hidden="true"></span></button>`;
}

function valueHTML({ note, keep = "" }) {
  const cut = note.slice(0, note.length - keep.length);
  return (cut ? `<span class="ag-ctxrow__cut">${esc(cut)}</span>` : "") + (keep ? `<span class="ag-ctxrow__keep">${esc(keep)}</span>` : "");
}

const rowHTML = (r) => `<li class="ag-ctxrow" data-state="${r.state}">${ico(ICONS[r.state], 14)}`
  + `<span class="ag-ctxrow__n">${esc(r.name)}</span><span class="ag-ctxrow__v">${valueHTML(r)}</span></li>`;

const clipped = (el) => !!el && el.scrollWidth > el.clientWidth;

/** Підказка з повним текстом — лише обрізаному; міряється після того, як поповер став на місце. */
function titleCut(pop) {
  for (const el of pop.querySelectorAll(".ag-ctxrow__n")) if (clipped(el)) el.title = el.textContent;
  for (const el of pop.querySelectorAll(".ag-ctxrow__v")) if (clipped(el) || clipped(el.querySelector(".ag-ctxrow__cut"))) el.title = el.textContent;
}

/** Перелік, що справді прокручується, стає зупинкою клавіатури з назвою. Повертає, чи прокручується. */
function scrollable(list) {
  if (!list || list.scrollHeight <= list.clientHeight) return false;
  for (const [k, v] of [["tabindex", "0"], ["role", "group"], ["aria-label", t("chipList")]]) list.setAttribute(k, v);
  return true;
}

/** Вміст поповера. */
export function chipPopHTML(d, opts) {
  if (!d || d.has !== true) return "";
  const rows = chipRows(d, opts);
  const group = (items, id, cls) => (items.length ? `<ul id="${id}" class="ag-ctxpop__l${cls}">${items.map(rowHTML).join("")}</ul>` : "");
  const size = num(d.tokens) > 0 ? `<span>${esc(tokensText(d.tokens))}</span>` : "";
  return `<div class="ag-ctxpop__h"><b>${esc(t("chipTitle"))}</b>${size}</div>`
    + `<div class="ag-ctxpop__b">${group(rows.filter((r) => r.top), "ag-ctxpop-top", " ag-ctxpop__l--top")}${group(rows.filter((r) => !r.top), "ag-ctxpop-list", "")}</div>`
    + `<div class="ag-ctxpop__f">${buttonHTML({ label: t("chipSetup"), icon: "gear", kind: "line", size: "sm", attrs: "data-ctx-set" })}</div>`;
}

/** Межі одного читання — з контролера панелі; контролера нема — читати нема про що. */
export function chipScope(agm, task) {
  if (!agm) return null;
  return { key: agm.key, task, chat: agm.state.chatId || "", way: agm.way(),
    turn: [agm.state.chat.turnOpen, ...agm.state.batch.turns.map((x) => x.state)].join() };
}

/**
 * Дані чипа. `get(task, path)` — запит до агента; `sync(scope)` — на кожну перемальовку й тік. Читає заново, коли змінився ключ,
 * розмова, спосіб чи стан ходу, і не частіше ніж раз на `CHIP_MIN_MS` інакше. Поки `visible()` каже, що дивитись нікому, не
 * читає, а перше читання після цього йде одразу. Інша розмова одразу гасить «зміниться з наступного ходу»: то слова попередньої.
 * Інший спосіб гасить усе, що належало способу (`way`, `pending`, `sent`); рядки простору лишаються.
 * Відповідь чужого ключа чи розмови не приймається; збій лишає показане.
 */
export function createContextChip({ get, onChange = () => {}, visible = () => true, now = () => Date.now(), minMs = CHIP_MIN_MS }) {
  let data = null, key = "", chat = "", way = "", sig = "", at = -Infinity, seq = 0;
  async function load(scope) {
    const mine = ++seq;
    let got;
    try { got = await get(scope.task, `context?chat=${encodeURIComponent(scope.chat)}`); } catch (e) { return; }
    if (mine !== seq || !got || typeof got !== "object") return;
    const next = got.has === true ? got : null;
    if (JSON.stringify(next) === JSON.stringify(data)) return;
    data = next;
    onChange();
  }
  return {
    get data() { return data; },
    get key() { return key; },
    /** Дані лише тій задачі, чиї вони: до першого читання нової — порожньо. */
    dataFor: (k) => (k === key ? data : null),
    /** Наступний `sync` читає заново. */
    stale() { at = -Infinity; },
    sync(scope) {
      if (!scope) return Promise.resolve();
      if (scope.key !== key) {
        key = scope.key; chat = scope.chat; way = scope.way; sig = ""; at = -Infinity; seq++;
        if (data) { data = null; onChange(); }
      } else {
        if (scope.chat !== chat) {
          chat = scope.chat; seq++;
          if (data?.pending) { data = { ...data, pending: false }; onChange(); }
        }
        if (scope.way !== way) {
          way = scope.way; seq++;
          if (data?.way) { data = { ...data, way: null, pending: false, sent: null }; onChange(); }
        }
      }
      if (!visible()) { at = -Infinity; return Promise.resolve(); }
      const next = JSON.stringify([scope.chat, scope.way, scope.turn]);
      if (next === sig && now() - at < minMs) return Promise.resolve();
      sig = next;
      at = now();
      return load(scope);
    },
  };
}

/**
 * Чип і поповер у сторінці. Оболонка дає вузли й живі джерела (`agm()`, `task()`, `open()` — чи відкрита панель), а кличе лише
 * `html()` (чип для шапки), `sync()` і `leave()` (панель закрили чи контролер знято). Перемальовку шапки робить `repaint`,
 * перехід у налаштування — `onSetup`, місце поповера — `place`.
 */
export function createChipView({ get, agm, task, open, doc, pop, panel, cards, place, repaint, onSetup }) {
  const chip = createContextChip({ get, visible: () => open() && !doc.hidden, onChange: () => { repaint(); paint(); } });
  const data = () => chip.dataFor(agm()?.key);
  const button = () => cards.querySelector('[data-agm-act="context"]');
  const setup = () => pop.querySelector("[data-ctx-set]");
  const sync = () => chip.sync(chipScope(agm(), task()));
  let held = false, leaving = false;   // фокус був у поповері, коли той закривався; `leaving` — закрито переходом, фокус піде туди

  /** Вміст відкритого поповера й його місце; показувати нема чого чи нема від чого — закривається. */
  function paint() {
    pop.setAttribute("aria-label", t("chipLabel"));
    if (!pop.matches(":popover-open")) return;
    const d = data(), btn = d && button();
    if (!btn) { pop.hidePopover(); return; }
    const at = doc.activeElement, focused = pop.contains(at), old = pop.querySelector(".ag-ctxpop__b");
    const onList = focused && at === old, scrolled = old?.scrollTop || 0;
    const html = chipPopHTML(d);
    pop.innerHTML = html;
    pop.setAttribute("aria-describedby", [...html.matchAll(/<ul id="([^"]+)"/g)].map((m) => m[1]).join(" "));
    const box = panel.getBoundingClientRect(), from = btn.getBoundingClientRect();
    pop.style.width = `${Math.round(box.right - from.left - (from.left - box.left))}px`;   // праве поле — як ліве
    pop.style.maxHeight = `${Math.round(box.bottom - from.bottom - PLACE_GAP - PLACE_PAD)}px`;   // лише вниз: чип не накриває
    place(pop, btn, { side: "below" });
    titleCut(pop);
    const list = pop.querySelector(".ag-ctxpop__b"), scrolls = scrollable(list);
    if (scrolls) list.scrollTop = scrolled;
    if (focused) (onList && scrolls ? list : setup())?.focus({ preventScroll: true });
  }
  pop.addEventListener("beforetoggle", (e) => { if (e.newState === "closed") held = !leaving && pop.contains(doc.activeElement); });
  pop.addEventListener("toggle", (e) => {
    if (e.newState === "open") { chip.stale(); sync(); paint(); setup()?.focus({ preventScroll: true }); return; }
    const a = doc.activeElement;
    if (held && (!a || a === doc.body || pop.contains(a))) (button() || panel.querySelector(".ag-top button"))?.focus({ preventScroll: true });   // чипа вже нема — шапка
    held = false;
  });
  pop.addEventListener("click", (e) => {
    if (!e.target.closest("[data-ctx-set]")) return;
    leaving = true;
    pop.hidePopover();
    leaving = false;
    onSetup();
  });
  doc.addEventListener("visibilitychange", () => { sync(); });

  return {
    sync,
    /** Чип — про розмову: поки відкрито їх перелік чи чати ще не прочитані, його нема. */
    html() {
      const m = agm();
      return m && m.loaded() && !m.historyOpen() ? chipHTML(data(), pop.id) : "";
    },
    leave() {
      if (pop.matches(":popover-open")) pop.hidePopover();
      chip.stale();
    },
  };
}
