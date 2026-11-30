/**
 * Палітра ⌘K дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): поле — `role="combobox"`, список — `listbox`,
 * обраний рядок — `aria-activedescendant` (фокус лишається в полі). Підсвітка — тло обраного рядка, без руху: за курсором
 * і від стрілок вона стрибає (спека, 5.3: М1, М3).
 * Список малює окрема чиста `paletteListHTML`: на кожну літеру перемальовується лише він, поле (і курсор у ньому) —
 * ні. Дані й фільтр — у викликача (`shell-palette.js` лишає свої `filterActions`); тут лише розмітка й клавіші.
 * Esc палітра не перехоплює: її закриває діалог-хазяїн, і він же повертає фокус.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { kbdHTML } from "./ds-tag.js";

const optId = (id, n) => `${id}-opt-${n}`;

/** Список палітри: групи з заголовками, рядки 36; порожньо — `emptyText`. */
export function paletteListHTML({ id = "", groups = [], cursor = 0, emptyText = "" } = {}) {
  let n = 0;
  const body = groups.filter((g) => g.items.length).map((g, gi) => `<div class="ds-pal__group" role="group" aria-labelledby="${esc(id)}-g${gi}">`
    + `<div class="ds-pal__head" id="${esc(id)}-g${gi}">${esc(g.label)}</div>`
    + g.items.map((it) => {
      const i = n++;
      return `<div class="ds-pal__item" role="option" id="${optId(esc(id), i)}" aria-selected="${i === cursor}" data-id="${esc(it.id)}">`
        + (it.icon ? ico(it.icon, 16) : "")
        + `<span class="ds-pal__label">${esc(it.label)}</span>`
        + (it.hint ? `<span class="ds-pal__hint">${esc(it.hint)}</span>` : "")
        + (it.kbd ? kbdHTML(it.kbd) : "")
        + "</div>";
    }).join("") + "</div>").join("");
  return n ? body : `<div class="ds-pal__empty">${esc(emptyText)}</div>`;
}

/** Палітра цілком: рядок запиту 52 + список. `label` — доступна назва поля й списку. */
export function paletteHTML({ id = "", label = "", query = "", placeholder = "", groups = [], cursor = 0, emptyText = "", attrs = "" } = {}) {
  if (!id) throw new Error("palette needs an id");
  if (!label) throw new Error("palette needs a label (aria-label)");
  const count = groups.reduce((s, g) => s + g.items.length, 0);
  return `<div class="ds-pal"${attrs ? ` ${attrs}` : ""}><label class="ds-pal__query">${ico("search", 16)}`
    + `<input class="ds-pal__input" type="text" role="combobox" aria-expanded="true" aria-controls="${esc(id)}-list" aria-autocomplete="list"`
    + ` aria-label="${esc(label)}"${count ? ` aria-activedescendant="${optId(esc(id), cursor)}"` : ""}`
    + ` value="${esc(query)}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"></label>`
    + `<div class="ds-pal__list" id="${esc(id)}-list" role="listbox" aria-label="${esc(label)}">${paletteListHTML({ id, groups, cursor, emptyText })}</div></div>`;
}

/** Наступний рядок за клавішею: ↓ ↑ — по колу; інше — `null` (Home / End лишаються полю вводу). */
export function palMove(count, cursor, key) {
  if (!count) return null;
  if (key === "ArrowDown") return (cursor + 1) % count;
  if (key === "ArrowUp") return (cursor - 1 + count) % count;
  return null;
}

/**
 * Оживити палітру. `groups` — усі дані; `filter(query, groups)` → групи для показу (за замовчуванням — усі);
 * `onRun(id)` — Enter або клік по рядку. Повертає `{ refresh, destroy }`.
 */
export function attachPalette(root, { groups = [], filter = (q, gs) => gs, emptyText = "", onRun = () => {} } = {}) {
  const input = root.querySelector(".ds-pal__input");
  const list = root.querySelector(".ds-pal__list");
  const id = list.id.replace(/-list$/, "");
  const opts = () => [...list.querySelectorAll('[role="option"]')];
  let cursor = Math.max(0, opts().findIndex((o) => o.getAttribute("aria-selected") === "true"));
  const setCursor = (i) => {
    const all = opts();
    if (!all[i]) return;
    all.forEach((o, k) => o.setAttribute("aria-selected", String(k === i)));
    cursor = i;
    input.setAttribute("aria-activedescendant", all[i].id);
    all[i].scrollIntoView?.({ block: "nearest" });
  };
  const refresh = () => {
    cursor = 0;
    list.innerHTML = paletteListHTML({ id, groups: filter(input.value, groups), cursor, emptyText });
    const first = opts()[0];
    if (first) input.setAttribute("aria-activedescendant", first.id);
    else input.removeAttribute("aria-activedescendant");
  };
  const run = () => {
    const o = opts()[cursor];
    if (o) onRun(o.dataset.id);
  };
  const onKey = (e) => {
    if (e.key === "Enter") { e.preventDefault(); run(); return; }
    const next = palMove(opts().length, cursor, e.key);
    if (next == null) return;
    e.preventDefault();
    setCursor(next);
  };
  const onMove = (e) => {
    const i = opts().indexOf(e.target.closest?.('[role="option"]'));
    if (i >= 0 && i !== cursor) setCursor(i);
  };
  const onClick = (e) => {
    const i = opts().indexOf(e.target.closest?.('[role="option"]'));
    if (i < 0) return;
    setCursor(i);
    run();
  };
  input.addEventListener("input", refresh);
  input.addEventListener("keydown", onKey);
  list.addEventListener("pointermove", onMove);
  list.addEventListener("click", onClick);
  return {
    refresh,
    destroy() {
      input.removeEventListener("input", refresh);
      input.removeEventListener("keydown", onKey);
      list.removeEventListener("pointermove", onMove);
      list.removeEventListener("click", onClick);
    },
  };
}
