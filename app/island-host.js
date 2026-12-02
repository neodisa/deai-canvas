/**
 * Острівець застосунку: DOM-обгортка над `islandHTML` / `setIslandAgent` (спека компонентів 8.1). Будується РАЗ при старті;
 * далі міняється лише на місці — жива область не перестворюється, інакше оголошувалась би щоразу. Інструменти (`island.js`)
 * живуть у `#isl-tools` усередині `.ds-island__tools`.
 *
 * Міст до делегації `#hud` (`data-act` → `BAR_ACTIONS`): ds-island не дає `data-*` на пігулці й «+», тож їх ставимо тут,
 * після кожної вставки й оновлення (ідемпотентно). Це тимчасово — див. «Needs from DS» у плані хвилі 4.
 */
import { islandHTML, setIslandAgent } from "./ds-island.js";
import { mountMarks } from "./agent-mark.js";

const TOOLS = '<div id="isl-tools" class="isl-tools"></div>';

function bridge(host) {
  host.querySelector('[data-island="agent"]')?.setAttribute("data-act", "agent");
  host.querySelector('[data-island="add"]')?.setAttribute("data-act", "askagent");
}

/** Побудувати острівець у `host` (порожній `.island`). `agent` — модель `islandAgentModel`. */
export function mountIsland(host, agent) {
  host.innerHTML = islandHTML({ agent, toolsHTML: TOOLS, chips: agent.chips, chipsLabel: agent.chipsLabel });
  mountMarks(host);
  bridge(host);
  host.__islandKey = staticKey(agent);
}

/** Ключ статичних частин капсули: їх `setIslandAgent` не оновлює (резерв ширини, назва групи, підказки, «+»), тож зміна мови вимагає перебудови. */
const staticKey = (agent) => JSON.stringify([agent.name, agent.add?.label ?? null, Object.values(agent.words)]);

/** Перебудувати острівець, якщо змінилась мова (статичні частини застаріли). Вузол інструментів лишається ТИМ САМИМ, лише
 *  переїжджає в нову розмітку: на нього тримає посилання `app.js`. Повертає `true`, якщо перебудовано. */
export function remountIfLangChanged(host, agent) {
  const key = staticKey(agent);
  if (host.__islandKey === undefined || host.__islandKey === key) { host.__islandKey = key; return false; }
  const tools = host.querySelector("#isl-tools");
  mountIsland(host, { ...agent, intro: false });
  if (tools) host.querySelector("#isl-tools")?.replaceWith(tools);
  return true;
}

/** Змінити стан на місці. Повертає масив анімацій `setIslandAgent`. */
export function updateIsland(host, agent, env) {
  if (remountIfLangChanged(host, agent)) return [];
  const anims = setIslandAgent(host.querySelector(".ds-island"), agent, env);
  bridge(host);
  return anims;
}
