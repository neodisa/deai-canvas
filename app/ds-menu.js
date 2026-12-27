/**
 * Меню дизайн-системи Visual v2 (спека компонентів, 3.1 і 4): `popover="auto"` (верхній шар, легке закриття), патерн
 * WAI-ARIA APG «menu button». Будівник `menuHTML` — чистий; клавіші — чисті `triggerKey` і `menuKey`; `attachMenu`
 * зв'язує кнопку з меню. Вимкнений пункт отримує фокус (щоб прочитати причину `why`), але не виконується. Причина —
 * властивість пункту, а не окремий рядок: так зчитувач читає її разом із пунктом.
 */
import { esc } from "./esc.js";
import { ico } from "./icons.js";
import { placeEl, PLACE_PAD } from "./ds-place.js";

export const MENU_TYPES = Object.freeze(["item", "check", "radio", "header", "sep"]);
export const MENU_SIDES = Object.freeze(["above", "below"]);
const ITEMS = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';

function itemHTML(it) {
  const type = it.type ?? "item";
  if (!MENU_TYPES.includes(type)) throw new RangeError(`menu item type: ${type}`);
  if (type === "sep") return '<div class="ds-menu__sep" role="separator"></div>';
  if (type === "header") return `<div class="ds-menu__head" role="presentation">${esc(it.label)}</div>`;
  const radio = type === "radio", check = type === "check" || radio;
  return `<button type="button" role="${radio ? "menuitemradio" : check ? "menuitemcheckbox" : "menuitem"}" class="ds-menu__item${it.danger ? " ds-menu__item--danger" : ""}" tabindex="-1"`
    + (check ? ` aria-checked="${it.checked ? "true" : "false"}"` : "")
    + (radio && it.group != null ? ` data-group="${esc(it.group)}"` : "")
    + (it.disabled ? ' aria-disabled="true"' : "")
    + (it.attrs ? ` ${it.attrs}` : "") + ">"
    + (check ? `<span class="ds-menu__check">${ico("check", 16)}</span>` : "")
    + (it.icon ? ico(it.icon, 16) : "")
    + `<span class="ds-menu__label">${esc(it.label)}${it.why ? `<span class="ds-menu__why">${esc(it.why)}</span>` : ""}</span>`
    + (it.kbd ? `<kbd class="ds-menu__kbd">${esc(it.kbd)}</kbd>` : "")
    + "</button>";
}

/** Меню. `id` потрібен для `aria-controls` кнопки; `label` стає `aria-label`. `side` — звідки відкривати (`above` / `below`): острівець внизу вікна
 *  відкриває меню над собою; без нього — під кнопкою (`place` сам переносить угору, коли внизу нема місця). Пункти `radio` ділять вибір у межах
 *  `group` (без нього — одна група на все меню): вибраний один, позначка — та сама, що в `check`. */
export function menuHTML({ id = "", label = "", items = [], attrs = "", side = null } = {}) {
  if (!id) throw new Error("menu needs an id (aria-controls)");
  if (!label) throw new Error("menu needs a label (aria-label)");
  if (side != null && !MENU_SIDES.includes(side)) throw new RangeError(`menu side: ${side}`);
  return `<div class="ds-menu" id="${esc(id)}" popover="auto" role="menu" aria-label="${esc(label)}"${side ? ` data-side="${side}"` : ""}${attrs ? ` ${attrs}` : ""}>`
    + items.map(itemHTML).join("") + "</div>";
}

/** Вибір у групі `radio`: `list` — `[{ radio, group }]` пунктів меню, `picked` — індекс вибраного. Повертає `aria-checked` кожного: `true` — вибраний,
 *  `false` — решта його групи (`group` однаковий, без `group` — одна група на все меню), `null` — не радіо або чужа група (не чіпати). Чиста. */
export function radioChecks(list, picked) {
  const group = list[picked].group;
  return list.map((it, i) => (it.radio && it.group === group ? i === picked : null));
}

/** Клавіша на кнопці меню: Enter / Space / ↓ — відкрити на першому пункті, ↑ — на останньому; інше — `null`. */
export function triggerKey(key, count) {
  if (!count) return null;
  if (key === "Enter" || key === " " || key === "ArrowDown") return 0;
  if (key === "ArrowUp") return count - 1;
  return null;
}

/**
 * Клавіша у відкритому меню. `labels` — підписи пунктів, по яких ходить фокус (вимкнені — теж), `disabled` — їхні
 * прапорці, `index` — пункт у фокусі. Повертає `{ focus }`, `{ run }`, `{ close: "esc" | "tab" }` або `null`.
 * ↑ ↓ — по колу; Home / End; літера — наступний пункт, що з неї починається.
 */
export function menuKey({ labels = [], disabled = [], index = 0 }, key) {
  const n = labels.length;
  if (key === "Escape") return { close: "esc" };
  if (key === "Tab") return { close: "tab" };
  if (!n) return null;
  switch (key) {
    case "ArrowDown": return { focus: (index + 1) % n };
    case "ArrowUp": return { focus: (index - 1 + n) % n };
    case "Home": return { focus: 0 };
    case "End": return { focus: n - 1 };
    case "Enter": case " ": return disabled[index] ? null : { run: index };
    default: break;
  }
  if (key.length !== 1 || !key.trim()) return null;
  const k = key.toLocaleLowerCase();
  for (let s = 1; s <= n; s += 1) {
    const i = (index + s) % n;
    if (labels[i].toLocaleLowerCase().startsWith(k)) return { focus: i };
  }
  return null;
}

/**
 * Оживити меню: `trigger` — `<button>`, `menu` — елемент із `menuHTML`. Кнопка стає invoker-ом поповера
 * (`popovertarget`): клік і легке закриття веде браузер. `onSelect({ item, value, checked })` — після вибору пункту;
 * `value` — `data-value` пункту; `checked` — `true`/`false` для `check`, `true` для вибраного `radio`, `null` для решти. Повертає `{ open(index), close(), destroy() }`.
 */
export function attachMenu(trigger, menu, { onSelect = () => {} } = {}) {
  const items = () => [...menu.querySelectorAll(ITEMS)];
  const isOpen = () => menu.matches(":popover-open");
  const labelOf = (b) => b.querySelector(".ds-menu__label")?.firstChild?.textContent ?? "";
  let pending = 0;
  trigger.setAttribute("popovertarget", menu.id);
  trigger.setAttribute("aria-haspopup", "menu");
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-expanded", "false");
  const open = (index = 0) => {
    pending = index;
    if (isOpen()) items()[index]?.focus();
    else menu.showPopover();
  };
  const close = (refocus) => {
    if (isOpen()) menu.hidePopover();
    if (refocus) trigger.focus();
  };
  const run = (b) => {
    if (b.getAttribute("aria-disabled") === "true") return;
    let checked = null;
    if (b.getAttribute("role") === "menuitemcheckbox") {
      checked = b.getAttribute("aria-checked") !== "true";
      b.setAttribute("aria-checked", String(checked));
    } else if (b.getAttribute("role") === "menuitemradio") {
      const list = items();
      radioChecks(list.map((o) => ({ radio: o.getAttribute("role") === "menuitemradio", group: o.dataset.group })), list.indexOf(b))
        .forEach((v, i) => { if (v !== null) list[i].setAttribute("aria-checked", String(v)); });
      checked = true;
    }
    close(true);
    onSelect({ item: b, value: b.dataset.value ?? null, checked });
  };
  /* `beforetoggle` — синхронно, тож `aria-expanded` не відстає від стану ні на мить; `toggle` (асинхронний) — коли меню
     вже видно і його можна поміряти. */
  const onBefore = (e) => trigger.setAttribute("aria-expanded", String(e.newState === "open"));
  const onToggle = (e) => {
    if (e.newState !== "open") return;
    placeEl(menu, trigger, { side: menu.getAttribute("data-side") ?? undefined });
    items()[pending]?.focus();
    pending = 0;
  };
  const onTriggerKey = (e) => {
    if (e.key === "Enter" || e.key === " ") return;   // клік кнопки — invoker поповера
    const i = triggerKey(e.key, items().length);
    if (i == null) return;
    e.preventDefault();
    open(i);
  };
  const onMenuKey = (e) => {
    const list = items();
    const r = menuKey({ labels: list.map(labelOf), disabled: list.map((b) => b.getAttribute("aria-disabled") === "true"),
      index: list.indexOf(menu.ownerDocument.activeElement) }, e.key);
    if (!r) return;
    if (r.close === "tab") { close(false); return; }
    e.preventDefault();
    if ("focus" in r) list[r.focus].focus();
    else if ("run" in r) run(list[r.run]);
    else close(true);
  };
  const onClick = (e) => {
    const b = e.target.closest?.(ITEMS);
    if (b && menu.contains(b)) run(b);
  };
  const onMove = (e) => {
    const b = e.target.closest?.(ITEMS);
    if (b && menu.contains(b) && b !== menu.ownerDocument.activeElement) b.focus({ preventScroll: true });
  };
  menu.addEventListener("beforetoggle", onBefore);
  menu.addEventListener("toggle", onToggle);
  menu.addEventListener("keydown", onMenuKey);
  menu.addEventListener("click", onClick);
  menu.addEventListener("pointermove", onMove);
  trigger.addEventListener("keydown", onTriggerKey);
  return {
    open,
    close: () => close(false),
    destroy() {
      menu.removeEventListener("beforetoggle", onBefore);
      menu.removeEventListener("toggle", onToggle);
      menu.removeEventListener("keydown", onMenuKey);
      menu.removeEventListener("click", onClick);
      menu.removeEventListener("pointermove", onMove);
      trigger.removeEventListener("keydown", onTriggerKey);
      trigger.removeAttribute("popovertarget");
    },
  };
}

/** Оновити пункти ВІДКРИТОГО меню з `html` (розмітка, в якій є те саме меню, намальоване наново), не закриваючи його. Пункт із тим самим `data-config` і `data-value`
 *  лишається тим самим вузлом, а вузол у фокусі не переставляється — переставляються інші довкола нього; рядок під рукою лишається на місці, доки меню
 *  вміщується у вікні. Пункт у фокусі зник — фокус на вибраний. `attachMenu` читає пункти щоразу наново, тож більше нічого не треба. */
export function patchMenu(menu, html) {
  const doc = menu.ownerDocument;
  const parsed = doc.createElement("template");
  parsed.innerHTML = html;
  const fresh = parsed.content.querySelector(`[id="${menu.id}"]`);
  if (!fresh || menu.innerHTML === fresh.innerHTML) return;
  const held = menu.contains(doc.activeElement) ? doc.activeElement : null;
  const was = held ? held.getBoundingClientRect().top : 0;
  const keyOf = (el) => (el.dataset.value === undefined ? null : `${el.dataset.config ?? ""}\n${el.dataset.value}`);
  const old = new Map([...menu.children].filter((el) => keyOf(el) !== null).map((el) => [keyOf(el), el]));
  const next = [...fresh.children].map((el) => {
    const same = old.get(keyOf(el));
    if (!same) return el;
    for (const { name } of [...same.attributes]) if (!el.hasAttribute(name)) same.removeAttribute(name);
    for (const { name, value } of [...el.attributes]) same.setAttribute(name, value);
    same.innerHTML = el.innerHTML;
    return same;
  });
  for (const el of [...menu.children]) if (!next.includes(el)) el.remove();
  const at = next.indexOf(held);
  if (at < 0) {                                          // тримати під рукою нічого: меню ставимо наново біля його кнопки, уже з новою висотою
    menu.append(...next);
    menu.style.maxHeight = "";
    const anchor = doc.querySelector(`[popovertarget="${menu.id}"]`);
    if (anchor) placeEl(menu, anchor, { side: menu.getAttribute("data-side") ?? undefined });
    if (held) (menu.querySelector('[aria-checked="true"]') ?? menu.querySelector(ITEMS))?.focus({ preventScroll: true });
    return;
  }
  for (const el of next.slice(0, at)) menu.insertBefore(el, held);
  held.after(...next.slice(at + 1));
  menu.style.maxHeight = "";
  const vh = doc.defaultView.innerHeight, moved = held.getBoundingClientRect().top - was;
  const top = Math.max(PLACE_PAD, parseFloat(menu.style.top) - moved);
  menu.style.top = `${Math.round(top)}px`;
  if (top + menu.offsetHeight > vh - PLACE_PAD) menu.style.maxHeight = `${Math.round(vh - PLACE_PAD - top)}px`;    // нижче вікна меню не росте: решта гортається
  menu.scrollTop += held.getBoundingClientRect().top - was;
}

/* ───── Меню з пошуком ─────
 * Перелік із вибором кількох і полем пошуку згори: фокус лишається в полі (`aria-activedescendant`), стрілки ходять по пунктах, Enter
 * перемикає, Esc і Tab закривають. Пункти — `role="option"`, вибраний — `aria-selected`. Список перемальовується окремо від поля й
 * поповера (`searchListHTML`), тож меню під час набору живе. */

/** Клавіша в полі пошуку: `count` пунктів, `index` — активний. → `{focus}` / `{run}` / `{close: "esc" | "tab"}` / `null`. */
export function searchKey({ count = 0, index = 0 } = {}, key) {
  if (key === "Escape") return { close: "esc" };
  if (key === "Tab") return { close: "tab" };
  if (!count) return null;
  if (key === "ArrowDown") return { focus: (index + 1) % count };
  if (key === "ArrowUp") return { focus: (index - 1 + count) % count };
  if (key === "Enter") return { run: index };
  return null;
}

/** Рядки списку: `groups` — `[{title, items: [{label, why, checked, disabled, attrs}]}]`; `active` — номер активного пункту поспіль по всіх
 *  групах; `notes` — рядки під списком (порожньо, ще шукаємо). `attrs` — довірена розмітка викликача. */
export function searchListHTML({ id = "", groups = [], active = 0, notes = [] } = {}) {
  if (!id) throw new Error("search list needs an id");
  let n = -1;
  return groups.map((g, i) => (i ? '<div class="ds-menu__sep" role="separator"></div>' : "")
    + `<div class="ds-menu__head" role="presentation">${esc(g.title)}</div>`
    + g.items.map((it) => {
      n += 1;
      return `<button type="button" role="option" id="${esc(id)}-${n}" class="ds-menu__item" tabindex="-1" aria-selected="${it.checked ? "true" : "false"}"`
        + `${n === active ? " data-active" : ""}${it.disabled ? ' aria-disabled="true"' : ""}${it.attrs ? ` ${it.attrs}` : ""}><span class="ds-menu__check">${ico("check", 16)}</span>`
        + `<span class="ds-menu__label">${esc(it.label)}${it.why ? `<span class="ds-menu__why">${esc(it.why)}</span>` : ""}</span></button>`;
    }).join("")).join("")
    + notes.map((x) => `<div class="ds-menu__head" role="status">${esc(x)}</div>`).join("");
}

/** Поповер із полем пошуку й списком `listHTML` (рядки `searchListHTML`). `inputId` — для фокуса; `attrs` — на поле. */
export function searchMenuHTML({ id = "", label = "", inputId = "", placeholder = "", value = "", listHTML = "", attrs = "", popover = true } = {}) {
  if (!id || !inputId) throw new Error("search menu needs an id and an inputId");
  if (!label) throw new Error("search menu needs a label (aria-label)");
  return `<div class="ds-menu ds-menu--search" id="${esc(id)}"${popover ? ' popover="auto"' : ""} role="dialog" aria-label="${esc(label)}">`
    + `<div class="ds-field ds-menu__search">${ico("search", 16)}<input class="ds-field__input" id="${esc(inputId)}" type="search" value="${esc(value)}"`
    + ` placeholder="${esc(placeholder)}" role="combobox" aria-expanded="true" aria-label="${esc(placeholder)}" aria-controls="${esc(id)}-list" autocomplete="off" spellcheck="false"${attrs ? ` ${attrs}` : ""}></div>`
    + `<div class="ds-menu__list" id="${esc(id)}-list" role="listbox" aria-multiselectable="true" aria-label="${esc(label)}">${listHTML}</div></div>`;
}
