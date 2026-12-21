// Зміна мови не губить відкриту секцію над острівцем (S6): `remountIfLangChanged` несе з собою `.ds-island__top` (там композер) так само, як вузол інструментів.
// Справжній DOM у Node нема; поведінка наживо — `tests/live/agent-island-composer.test.mjs`. Тут — що проводка саме така і що несеться лише відкрита, не та, що ще їде.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = readFileSync(new URL("../app/island-host.js", import.meta.url), "utf8");
const body = src.slice(src.indexOf("export function remountIfLangChanged"), src.indexOf("/** Змінити стан на місці"));

test("перебудова острівця: секцію бере ДО розмітки й кладе назад ПІСЛЯ, з `data-top=\"open\"`; лише коли вона відкрита", () => {
  assert.match(body, /const top = isl0\?\.querySelector\(":scope > \.ds-island__top"\), topOpen = !!top && isl0\.getAttribute\("data-top"\) === "open";/);
  assert.ok(body.indexOf("topOpen =") < body.indexOf("mountIsland(host"), "секцію беремо до перебудови");
  assert.match(body, /if \(topOpen\) \{ const isl = host\.querySelector\("\.ds-island"\); isl\?\.prepend\(top\); isl\?\.setAttribute\("data-top", "open"\); \}/);
  assert.ok(body.indexOf("mountIsland(host") < body.indexOf("if (topOpen)"), "кладемо після");
  assert.match(body, /host\.querySelector\("#isl-tools"\)\?\.replaceWith\(tools\)/, "вузол інструментів — як було");
});
