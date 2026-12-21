/**
 * Меню групи «Коментарі» в острівці: ПОСТІЙНИЙ вузол. Рядок інструментів (`#isl-tools`) переписується `innerHTML`-ом на кожну зміну
 * (`writeKeepFocus` в `app.js`), тож меню всередині нього знищувалось би разом із тригером. Тут меню — один вузол, що живе, поки живий острівець;
 * переписується лише тригер, і меню зв'язується з новим тригером наново (`bind`). Пункти оновлюються НА МІСЦІ: відкрите меню не губить фокус,
 * коли стан режиму чи заморозки прийшов із шару. Структура пунктів змінилась (інший вид, інша мова) — меню спершу закривається, потім
 * перебудовується. Модуль без `window`: документ, будівник вузла й `attachMenu` приходять параметрами, тож його перевіряє `node --test` на підробках;
 * справжній DOM і відкриття перевіряє живий тест. Модель (`islandMenuModel`, `island.js`) — чиста.
 */
import { attachMenu, menuHTML } from "./ds-menu.js";

const ITEM = '[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';
/** Відбиток СТРУКТУРИ пунктів (без стану `checked`): його зміна означає перебудову, зміна стану — лише `aria-checked`. */
const shapeOf = (m) => JSON.stringify([m.label, m.items.map((i) => [i.type, i.label, i.group ?? null, i.attrs ?? "", i.kbd ?? ""])]);
/** Вузол меню з моделі: розмітка `menuHTML` ДС, відкривається над острівцем. */
export const buildMenu = (doc) => (model) => {
  const box = doc.createElement("div");
  box.innerHTML = menuHTML({ id: model.id, label: model.label, items: model.items, side: "above" });
  return box.firstElementChild;
};

/**
 * `mount(el)` — куди покласти вузол меню (лише раз); `onPick({ kind, value, checked })` — вибір пункту (`data-cmt` пункту — вид, `data-value` — значення).
 * Повертає `{ sync(model), bind(trigger), close(), node() }`: `sync` — модель `islandMenuModel`; `bind` — новий тригер (або `null`).
 */
export function createCmtMenu({ doc, mount, onPick, build = buildMenu(doc), attach = attachMenu }) {
  let el = null, handle = null, trigger = null, shape = "";
  const open = () => !!el && el.matches(":popover-open");
  const detach = () => { handle?.destroy(); handle = null; trigger = null; };
  return {
    sync(model) {
      if (!model.show) { if (open()) el.hidePopover(); return; }
      if (!el) { el = build(model); mount(el); shape = shapeOf(model); }
      else if (shapeOf(model) !== shape) {
        if (open()) el.hidePopover();
        el.setAttribute("aria-label", model.label);
        el.replaceChildren(...build(model).childNodes);
        shape = shapeOf(model);
      }
      const rows = [...el.querySelectorAll(ITEM)];
      model.items.filter((i) => i.type !== "sep" && i.type !== "header").forEach((i, n) => {
        if (i.checked != null && rows[n] && rows[n].getAttribute("aria-checked") !== String(!!i.checked)) rows[n].setAttribute("aria-checked", String(!!i.checked));
      });
    },
    /** Новий тригер після переписування рядка: старий вузол уже мертвий, його слухачі разом із ним. Той самий вузол — нічого. */
    bind(next) {
      if (next === trigger) return;
      detach();
      if (!next || !el) return;
      trigger = next;
      handle = attach(next, el, { onSelect: ({ item, value, checked }) => onPick({ kind: item.dataset.cmt ?? "", value, checked }) });
      if (open()) next.setAttribute("aria-expanded", "true");   // меню відкрите, а тригер новий: його стан не збивається
    },
    close() { if (open()) el.hidePopover(); },
    node: () => el,
  };
}
