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
}

/** Змінити стан на місці. Повертає масив анімацій `setIslandAgent`. */
export function updateIsland(host, agent, env) {
  const anims = setIslandAgent(host.querySelector(".ds-island"), agent, env);
  bridge(host);
  return anims;
}
