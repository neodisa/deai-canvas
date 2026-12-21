/**
 * Острівець застосунку: DOM-обгортка над `islandHTML` / `setIslandAgent` (спека компонентів 8.1). Будується РАЗ при старті;
 * далі міняється лише на місці — жива область не перестворюється, інакше оголошувалась би щоразу. Інструменти (`island.js`)
 * живуть у `#isl-tools` усередині `.ds-island__tools`. Дії делегації `#hud` (`data-act="agent"` / `"agentcap"`) ставить сама
 * ДС з моделі (`agent.attrs`, `agent.add.attrs`, острівець 2c).
 */
import { attachIsland, islandHTML, setIslandAgent } from "./ds-island.js";
import { mountMarks } from "./agent-mark.js";

const TOOLS = '<div id="isl-tools" class="isl-tools"></div>';

/** Побудувати острівець у `host` (порожній `.island`). `agent` — модель `islandAgentModel`. */
export function mountIsland(host, agent) {
  host.innerHTML = islandHTML({ agent, toolsHTML: TOOLS, chips: agent.chips, chipsLabel: agent.chipsLabel });
  mountMarks(host);
  attachIsland(host.querySelector(".ds-island"));
  host.__islandKey = staticKey(agent);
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
  mountIsland(host, { ...agent, intro: false });
  if (tools) host.querySelector("#isl-tools")?.replaceWith(tools);
  if (tools && menu) tools.after(menu);
  if (live) host.append(live);
  if (cards) host.append(cards);
  if (topOpen) { const isl = host.querySelector(".ds-island"); isl?.prepend(top); isl?.setAttribute("data-top", "open"); }
  return true;
}

/** Змінити стан на місці. Повертає масив анімацій `setIslandAgent`. */
export function updateIsland(host, agent, env) {
  if (remountIfLangChanged(host, agent)) return [];
  return setIslandAgent(host.querySelector(".ds-island"), agent, env);
}
