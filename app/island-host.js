/**
 * Острівець застосунку: DOM-обгортка над `islandHTML` / `setIslandAgent` (спека компонентів 8.1). Будується РАЗ при старті;
 * далі міняється лише на місці — жива область не перестворюється, інакше оголошувалась би щоразу. Інструменти (`island.js`)
 * живуть у `#isl-tools` усередині `.ds-island__tools`. Дії делегації `#hud` (`data-act="agent"` / `"agentcap"`) ставить сама
 * ДС з моделі (`agent.attrs`, `agent.add.attrs`, острівець 2c).
 */
import { attachIsland, islandHTML, setIslandAgent } from "./ds-island.js";
import { mountMarks } from "./agent-mark.js";
import { liftOf, narrowOf } from "./island-fit.js";

const TOOLS = '<div id="isl-tools" class="isl-tools"></div>';

/** Побудувати острівець у `host` (порожній `.island`). `agent` — модель `islandAgentModel`. */
export function mountIsland(host, agent, { measure = true } = {}) {
  host.innerHTML = islandHTML({ agent, toolsHTML: TOOLS, chips: agent.chips, chipsLabel: agent.chipsLabel });
  mountMarks(host);
  attachIsland(host.querySelector(".ds-island"));
  host.__islandKey = staticKey(agent);
  if (measure) host.__fit?.measure();   // `.ds-island` новий — `data-narrow` на ньому треба поставити знову (перебудова за мовою міряє сама, наприкінці)
}

/** Ключ статичних частин капсули: їх `setIslandAgent` не оновлює (резерв ширини, назва групи, підказки, «+», назва лічильника), тож зміна мови вимагає перебудови. */
export const staticKey = (agent) => JSON.stringify([agent.name, agent.add?.label ?? null, Object.values(agent.words), !!agent.shimmer]);

/** Перебудувати острівець, якщо змінилась мова (статичні частини застаріли). Вузол інструментів лишається ТИМ САМИМ, лише
 *  переїжджає в нову розмітку: на нього тримає посилання `app.js` (так само відкрита секція над острівцем зі своїм вмістом: композер не губить фокус і чернетку). Повертає `true`, якщо перебудовано. */
export function remountIfLangChanged(host, agent) {
  const key = staticKey(agent);
  if (host.__islandKey === undefined || host.__islandKey === key) { host.__islandKey = key; return false; }
  const tools = host.querySelector("#isl-tools");
  const cards = host.querySelector("#isl-cards");   // картки запитів агента стоять у `.island` поза `.ds-island`: `mountIsland` перезаписує весь вміст
  const live = host.querySelector("#isl-cards-live");   // жива область карток: створена раз, мусить пережити перебудову разом із ними
  const menu = host.querySelector("#isl-cmt-menu");   // постійний вузол меню «Коментарі» стоїть поруч із рядком інструментів і теж переїжджає
  const isl0 = host.querySelector(".ds-island");
  const top = isl0?.querySelector(":scope > .ds-island__top"), topOpen = !!top && isl0.getAttribute("data-top") === "open";   // секція над острівцем (композер) переживає зміну мови, лише коли стоїть відкритою
  mountIsland(host, { ...agent, intro: false }, { measure: false });
  if (tools) host.querySelector("#isl-tools")?.replaceWith(tools);
  if (tools && menu) tools.after(menu);
  if (live) host.append(live);
  if (cards) host.append(cards);
  if (topOpen) { const isl = host.querySelector(".ds-island"); isl?.prepend(top); isl?.setAttribute("data-top", "open"); }
  host.__fit?.measure();   // F-10: секція, картки, жива область і меню вже на місці — підйом і висота верхньої секції міряються за ними, а не за порожнім острівцем
  return true;
}

/** Змінити стан на місці. Повертає масив анімацій `setIslandAgent`. */
export function updateIsland(host, agent, env) {
  if (remountIfLangChanged(host, agent)) return [];
  const out = setIslandAgent(host.querySelector(".ds-island"), agent, env);
  host.__fit?.measure();   // слово стану й торець міняють ширину й висоту: підйом тостів і вузькість — за новими розмірами
  return out;
}

/**
 * Стежить за розмірами острівця (B2b, Task 5): ставить `data-narrow` на `.ds-island` (слово спокою згортається першим), `--island-lift` на `<html>` (на скільки тости й плашки
 * піднято над картками й відкритим композером) і `--island-top-h` (висота верхньої секції — у короткому вікні нею обмежується висота карток). Усе середовище (`win`, `doc`, `observe`)
 * приходить параметрами: у Node перевіряється на підробках, у застосунку — справжні. Повертає `{ measure, stop }`; `host.__fit` читають `mountIsland` і `updateIsland`.
 */
export function watchIsland(host, { cards = null, onShift = null, win = globalThis.window, doc = globalThis.document, observe = globalThis.ResizeObserver } = {}) {
  host.__fit?.stop();   // другий виклик на тому ж хості: перший стежник зупиняється (інакше лишились би два спостерігачі й два слухачі)
  let narrow = false, lift = -1, topH = -1, cardsTop = null;
  const measure = () => {
    const isl = host.querySelector?.(".ds-island");
    const width = host.parentElement?.clientWidth || win.innerWidth;
    narrow = narrowOf(width, narrow);   // вузькість за шириною вікна — з гістерезисом
    /* Слово спокою згортається ще й коли вміст острівця не вміщається (довга назва групи, інструмент модуля на 700 px): міряємо із ПОКАЗАНИМ словом (атрибут знято), далі ставимо остаточний стан тим самим синхронним кроком — між знімком і постановкою кадру нема, миготіння нема. Стану за переповненням не тримаємо: щоразу виміряно наново. */
    let shown = narrow;
    if (isl) {
      /* Атрибут пишемо лише коли він справді міняється: вузьке за шириною вікна — вмістом не міряємо (слово й так згорнуте), вільне й без переповнення — не чіпаємо. Знімаємо для виміру лише коли він стояв ЧЕРЕЗ переповнення. */
      const has = isl.hasAttribute("data-narrow");
      if (narrow) { if (!has) isl.setAttribute("data-narrow", ""); }
      else {
        if (has) isl.removeAttribute("data-narrow");
        shown = isl.scrollWidth > isl.clientWidth;
        if (shown) isl.setAttribute("data-narrow", "");
      }
    }
    const r = host.getBoundingClientRect();
    const c = cards && cards.childElementCount > 0 ? cards.getBoundingClientRect() : null;
    /* Картки зсунулись без зміни набору (Esc закрив композер під курсором, зміна вікна, згортання слова): картка, що прийшла під нерухомий курсор, не клікається, поки триває утримання (`onShift` ставить його в оболонці). Поява й зникнення карток сюди не належать: їх тримає зміна набору. */
    const ct = c && c.height > 0 ? Math.round(c.top) : null;
    if (ct !== null && cardsTop !== null && ct !== cardsTop && typeof onShift === "function") onShift();
    cardsTop = ct;
    const chipsEl = isl?.querySelector?.(":scope > .ds-island__chips");
    const chipsH = chipsEl ? Math.round(chipsEl.getBoundingClientRect().height) : 0;   // рядок чипів тост піднімає сам (`--ds-h-island-chips` у styles.css): тут його не рахуємо вдруге
    const next = liftOf({ vh: win.innerHeight, islandTop: r.top + chipsH, islandHeight: r.height, cardsTop: c && c.height > 0 ? c.top + chipsH : null });   // F-12: картки над ВСІМ хостом, чипи вже в ньому; CSS тостів додає чипи сам — тут їх нема вдруге
    if (next !== lift) { lift = next; doc.documentElement.style.setProperty("--island-lift", `${next}px`); }
    const top = isl?.querySelector?.(":scope > .ds-island__top");
    const h = top ? Math.round(top.getBoundingClientRect().height) : 0;
    if (h !== topH) { topH = h; doc.documentElement.style.setProperty("--island-top-h", `${h}px`); }
  };
  const ro = typeof observe === "function" ? new observe(measure) : null;
  for (const el of [host, host.parentElement, cards]) if (el && ro) ro.observe(el);
  win.addEventListener("resize", measure);
  /** Нова база зсуву БЕЗ утримання: рядок «Дайте відповідь…» додається чи знімається всередині картки й міняє її висоту; це не зсув під курсор, і «вибрав варіант → Відповісти» протягом півсекунди не мусить тихо губитись. */
  const rebase = () => { const c = cards?.childElementCount > 0 ? cards.getBoundingClientRect() : null; cardsTop = c && c.height > 0 ? Math.round(c.top) : null; };
  host.__fit = { measure, rebase, stop() {
    ro?.disconnect(); win.removeEventListener("resize", measure);
    for (const v of ["--island-lift", "--island-top-h"]) doc.documentElement.style.removeProperty?.(v);   // острівця не стежимо — підйому й висоти верхньої секції нема
    if (host.__fit === fit) delete host.__fit;
  } };
  const fit = host.__fit;
  measure();
  return host.__fit;
}
